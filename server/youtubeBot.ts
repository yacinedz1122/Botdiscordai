import crypto from 'node:crypto';
import { db, getSetting, setSetting } from './db.ts';
import { runUnifiedAi } from './aiCascade.ts';
import { sendAssetToDiscordTarget } from './discordDelivery.ts';

db.exec(`
  CREATE TABLE IF NOT EXISTS youtube_channels (
    id TEXT PRIMARY KEY,
    channel_id TEXT NOT NULL UNIQUE,
    handle_or_url TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL DEFAULT '',
    avatar_url TEXT NOT NULL DEFAULT '',
    uploads_playlist_id TEXT NOT NULL DEFAULT '',
    enabled INTEGER NOT NULL DEFAULT 1,
    reply_mode TEXT NOT NULL DEFAULT 'auto',
    custom_prompt TEXT NOT NULL DEFAULT '',
    keywords TEXT NOT NULL DEFAULT '',
    max_replies_per_scan INTEGER NOT NULL DEFAULT 3,
    last_checked_at TEXT NOT NULL DEFAULT '',
    replies_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS youtube_comment_logs (
    id TEXT PRIMARY KEY,
    comment_id TEXT NOT NULL UNIQUE,
    channel_row_id TEXT NOT NULL,
    channel_title TEXT NOT NULL DEFAULT '',
    video_id TEXT NOT NULL,
    video_title TEXT NOT NULL DEFAULT '',
    author_name TEXT NOT NULL DEFAULT '',
    author_channel_id TEXT NOT NULL DEFAULT '',
    comment_text TEXT NOT NULL DEFAULT '',
    reply_text TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending_approval',
    error TEXT NOT NULL DEFAULT '',
    reply_id TEXT NOT NULL DEFAULT '',
    ai_provider TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_yt_logs_time
    ON youtube_comment_logs (created_at DESC);
`);

export interface YouTubeChannelRow {
  id: string;
  channel_id: string;
  handle_or_url: string;
  title: string;
  avatar_url: string;
  uploads_playlist_id: string;
  enabled: number;
  reply_mode: 'auto' | 'approval';
  custom_prompt: string;
  keywords: string;
  max_replies_per_scan: number;
  last_checked_at: string;
  replies_count: number;
  created_at: string;
}

export interface YouTubeCommentLogRow {
  id: string;
  comment_id: string;
  channel_row_id: string;
  channel_title: string;
  video_id: string;
  video_title: string;
  author_name: string;
  author_channel_id: string;
  comment_text: string;
  reply_text: string;
  status: 'replied' | 'pending_approval' | 'skipped' | 'failed';
  error: string;
  reply_id: string;
  ai_provider: string;
  created_at: string;
  updated_at: string;
}

const YT_WATCHER_ENABLED_KEY = 'yt_watcher_enabled';
const YT_INTERVAL_SEC_KEY = 'yt_poll_interval_sec';
const YT_DISCORD_NOTIFY_KEY = 'yt_notify_discord_channel';
const YT_LAST_SCAN_KEY = 'yt_last_scan_at';

let cachedAccessToken = '';
let cachedTokenExpiry = 0;
let cachedOwnChannelId = '';
let loopTimer: ReturnType<typeof setInterval> | null = null;
let isScanningNow = false;

function getCleanEnv(...names: string[]): string {
  for (const name of names) {
    const val = (process.env[name] || '').trim().replace(/^["']|["']$/g, '');
    if (val && !val.startsWith('your_') && !val.startsWith('MY_')) return val;
  }
  return '';
}

export function getYouTubeConfigStatus() {
  const apiKey = getCleanEnv('YOUTUBE_API_KEY', 'GOOGLE_YOUTUBE_API_KEY');
  const directToken = getCleanEnv('YOUTUBE_ACCESS_TOKEN');
  const clientId = getCleanEnv('YOUTUBE_CLIENT_ID');
  const clientSecret = getCleanEnv('YOUTUBE_CLIENT_SECRET');
  const refreshToken = getCleanEnv('YOUTUBE_REFRESH_TOKEN');
  const hasRefreshOAuth = Boolean(clientId && clientSecret && refreshToken);
  return {
    apiKeySet: Boolean(apiKey),
    oauthWriteSet: Boolean(directToken || hasRefreshOAuth),
    authMode: directToken ? 'access_token' : hasRefreshOAuth ? 'oauth_refresh' : 'none',
    ownChannelId: cachedOwnChannelId,
  };
}

export function getYouTubeBotSettings() {
  const rawEnabled = getSetting(YT_WATCHER_ENABLED_KEY);
  const rawInterval = Number(getSetting(YT_INTERVAL_SEC_KEY) || process.env.YOUTUBE_POLL_INTERVAL_SEC || 120);
  const intervalSec = Number.isFinite(rawInterval) ? Math.max(60, Math.min(3600, Math.round(rawInterval))) : 120;
  return {
    watcherEnabled: rawEnabled === '' ? true : rawEnabled === '1',
    intervalSec,
    notifyDiscordChannelId: getSetting(YT_DISCORD_NOTIFY_KEY) || '',
    lastScanAt: getSetting(YT_LAST_SCAN_KEY) || '',
    isScanning: isScanningNow,
  };
}

export function updateYouTubeBotSettings(patch: {
  watcherEnabled?: boolean;
  intervalSec?: number;
  notifyDiscordChannelId?: string;
}) {
  if (typeof patch.watcherEnabled === 'boolean') {
    setSetting(YT_WATCHER_ENABLED_KEY, patch.watcherEnabled ? '1' : '0');
  }
  if (typeof patch.intervalSec === 'number' && Number.isFinite(patch.intervalSec)) {
    const clamped = Math.max(60, Math.min(3600, Math.round(patch.intervalSec)));
    setSetting(YT_INTERVAL_SEC_KEY, String(clamped));
  }
  if (typeof patch.notifyDiscordChannelId === 'string') {
    setSetting(YT_DISCORD_NOTIFY_KEY, patch.notifyDiscordChannelId.trim());
  }
  restartYouTubeBotLoop();
  return getYouTubeBotSettings();
}

export async function getYouTubeAccessToken(): Promise<string | null> {
  const direct = getCleanEnv('YOUTUBE_ACCESS_TOKEN');
  if (direct) return direct;

  if (cachedAccessToken && Date.now() < cachedTokenExpiry - 60_000) {
    return cachedAccessToken;
  }

  const clientId = getCleanEnv('YOUTUBE_CLIENT_ID');
  const clientSecret = getCleanEnv('YOUTUBE_CLIENT_SECRET');
  const refreshToken = getCleanEnv('YOUTUBE_REFRESH_TOKEN');
  if (!clientId || !clientSecret || !refreshToken) return null;

  try {
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }).toString(),
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!data.access_token) return null;
    cachedAccessToken = data.access_token;
    cachedTokenExpiry = Date.now() + Number(data.expires_in || 3500) * 1000;
    return cachedAccessToken;
  } catch {
    return null;
  }
}

async function fetchYouTubeJson(url: string, requireWriteAuth = false): Promise<{ ok: boolean; status: number; data: Record<string, unknown>; error?: string }> {
  const token = await getYouTubeAccessToken();
  const apiKey = getCleanEnv('YOUTUBE_API_KEY', 'GOOGLE_YOUTUBE_API_KEY');
  const headers: Record<string, string> = { Accept: 'application/json' };
  let finalUrl = url;

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  } else if (!requireWriteAuth && apiKey) {
    finalUrl += (finalUrl.includes('?') ? '&' : '?') + `key=${encodeURIComponent(apiKey)}`;
  } else {
    return {
      ok: false,
      status: 401,
      data: {},
      error: requireWriteAuth
        ? 'يتطلب الرد على تعليقات يوتيوب إعداد YOUTUBE_CLIENT_ID وYOUTUBE_CLIENT_SECRET وYOUTUBE_REFRESH_TOKEN (أو YOUTUBE_ACCESS_TOKEN) في متغيرات البيئة.'
        : 'يتطلب قراءة التعليقات إعداد YOUTUBE_API_KEY أو بيانات OAuth في متغيرات البيئة.',
    };
  }

  try {
    const res = await fetch(finalUrl, { headers, signal: AbortSignal.timeout(12_000) });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      const apiErr = (data.error as { message?: string } | undefined)?.message || `HTTP ${res.status}`;
      return { ok: false, status: res.status, data, error: apiErr };
    }
    return { ok: true, status: res.status, data };
  } catch (err) {
    return {
      ok: false,
      status: 500,
      data: {},
      error: err instanceof Error ? err.message : 'YouTube network error',
    };
  }
}

async function ensureOwnChannelId(): Promise<string> {
  if (cachedOwnChannelId) return cachedOwnChannelId;
  const res = await fetchYouTubeJson('https://www.googleapis.com/youtube/v3/channels?part=id&mine=true', true);
  if (res.ok) {
    const items = res.data.items as Array<{ id?: string }> | undefined;
    if (items?.[0]?.id) {
      cachedOwnChannelId = items[0].id;
    }
  }
  return cachedOwnChannelId;
}

export async function resolveYouTubeChannelInput(rawInput: string): Promise<{
  channelId: string;
  title: string;
  avatarUrl: string;
  uploadsPlaylistId: string;
}> {
  const input = rawInput.trim();
  if (!input) throw new Error('أدخل رابط القناة أو المعرّف (@handle أو UC...).');

  let extractedId = '';
  let extractedHandle = '';

  const idMatch = input.match(/(UC[a-zA-Z0-9_-]{20,})/);
  if (idMatch?.[1]) extractedId = idMatch[1];

  const handleMatch = input.match(/@([a-zA-Z0-9._-]{2,})/);
  if (!extractedId && handleMatch?.[1]) extractedHandle = handleMatch[1];
  else if (!extractedId && /^[\w.-]{2,40}$/.test(input) && !input.includes(' ')) extractedHandle = input;

  // 1. Prefer official YouTube Data API v3 when key/token exists
  const cfg = getYouTubeConfigStatus();
  if (cfg.apiKeySet || cfg.oauthWriteSet) {
    const query = extractedId
      ? `id=${encodeURIComponent(extractedId)}`
      : extractedHandle
        ? `forHandle=${encodeURIComponent(extractedHandle)}`
        : '';
    if (query) {
      const apiRes = await fetchYouTubeJson(
        `https://www.googleapis.com/youtube/v3/channels?part=snippet,contentDetails&${query}`,
        false
      );
      const items = (apiRes.data.items as Array<Record<string, unknown>>) || [];
      if (apiRes.ok && items[0]) {
        const ch = items[0];
        const snippet = (ch.snippet || {}) as { title?: string; thumbnails?: { default?: { url?: string } } };
        const contentDetails = (ch.contentDetails || {}) as { relatedPlaylists?: { uploads?: string } };
        const cid = String(ch.id || extractedId);
        return {
          channelId: cid,
          title: String(snippet.title || extractedHandle || cid),
          avatarUrl: String(snippet.thumbnails?.default?.url || ''),
          uploadsPlaylistId: String(
            contentDetails.relatedPlaylists?.uploads || (cid.startsWith('UC') ? `UU${cid.slice(2)}` : '')
          ),
        };
      }
    }
  }

  // 2. Public HTML resolution fallback (lets users register channels even before adding API key!)
  const pageUrl = extractedId
    ? `https://www.youtube.com/channel/${extractedId}`
    : extractedHandle
      ? `https://www.youtube.com/@${extractedHandle}`
      : /^https?:\/\/(www\.)?(youtube\.com|youtu\.be)\//i.test(input)
        ? input
        : '';

  if (pageUrl) {
    try {
      const res = await fetch(pageUrl, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          'Accept-Language': 'ar,en-US;q=0.9,en;q=0.8',
        },
        signal: AbortSignal.timeout(7000),
      });
      if (res.ok) {
        const html = await res.text();
        const foundId =
          extractedId ||
          html.match(/"externalId":"(UC[a-zA-Z0-9_-]{20,})"/)?.[1] ||
          html.match(/channel_id=(UC[a-zA-Z0-9_-]{20,})/)?.[1] ||
          '';
        const foundTitle =
          html.match(/<meta property="og:title" content="([^"]+)"/)?.[1] ||
          html.match(/"title":"([^"]{1,80})"/)?.[1] ||
          extractedHandle ||
          foundId;
        const foundAvatar =
          html.match(/<meta property="og:image" content="(https:\/\/[^"]+)"/)?.[1] || '';
        if (foundId) {
          return {
            channelId: foundId,
            title: String(foundTitle).slice(0, 80),
            avatarUrl: foundAvatar,
            uploadsPlaylistId: foundId.startsWith('UC') ? `UU${foundId.slice(2)}` : '',
          };
        }
      }
    } catch {
      // fall through
    }
  }

  if (extractedId) {
    return {
      channelId: extractedId,
      title: extractedHandle || extractedId,
      avatarUrl: '',
      uploadsPlaylistId: extractedId.startsWith('UC') ? `UU${extractedId.slice(2)}` : '',
    };
  }

  if (extractedHandle) {
    return {
      channelId: `handle_${extractedHandle.toLowerCase()}`,
      title: `@${extractedHandle}`,
      avatarUrl: '',
      uploadsPlaylistId: '',
    };
  }

  throw new Error('تعذر التعرّف على قناة يوتيوب. جرب لصق رابط القناة أو @اسم_القناة أو معرّف UC...');
}

export async function generateYouTubeAiReply(opts: {
  channelTitle: string;
  videoTitle: string;
  authorName: string;
  commentText: string;
  customPrompt?: string;
}): Promise<{ replyText: string; provider: string }> {
  const personaExtra = opts.customPrompt?.trim()
    ? `\nChannel-specific rules & personality: ${opts.customPrompt.trim()}`
    : '';

  const aiRes = await runUnifiedAi({
    providerOrder: ['gemini', 'openai', 'grok'],
    startGeminiModel: 'gemini-3.5-flash-lite',
    thinking_level: 'low',
    system_instruction: `You are TIRO, the smart, friendly, witty AI bot replying to YouTube comments for channel "${opts.channelTitle || 'YouTube'}".
Rules:
- Reply in the SAME language/dialect as the commenter (if Arabic, write natural warm Arabic; if English, natural English).
- Keep the reply short, authentic, human-like, and engaging (1-2 sentences, max 220 characters).
- Never sound robotic, never use hashtags spam, never mention being an LLM or API.
- If the comment is a question about the video, answer helpfully and warmly.
- If it is praise, thank them genuinely by first name when natural.${personaExtra}`,
    input: `Video Title: ${opts.videoTitle || 'Untitled Video'}
Commenter: ${opts.authorName || 'Viewer'}
Comment: ${opts.commentText}`,
    timeoutMs: 18_000,
  });

  const cleanReply = (aiRes.output_text || '')
    .replace(/^["']|["']$/g, '')
    .trim()
    .slice(0, 480);

  if (!cleanReply) {
    throw new Error('لم يُرجع الذكاء الاصطناعي نص رد.');
  }

  return {
    replyText: cleanReply,
    provider: `${aiRes.provider}:${aiRes.modelUsed}`,
  };
}

export async function postYouTubeCommentReply(
  parentCommentId: string,
  replyText: string
): Promise<{ ok: boolean; replyId?: string; error?: string }> {
  const token = await getYouTubeAccessToken();
  if (!token) {
    return {
      ok: false,
      error:
        'مفاتيح OAuth للرد على يوتيوب غير مضافة بعد (YOUTUBE_CLIENT_ID / YOUTUBE_CLIENT_SECRET / YOUTUBE_REFRESH_TOKEN أو YOUTUBE_ACCESS_TOKEN).',
    };
  }
  try {
    const res = await fetch('https://www.googleapis.com/youtube/v3/comments?part=snippet', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        snippet: {
          parentId: parentCommentId,
          textOriginal: replyText.trim(),
        },
      }),
      signal: AbortSignal.timeout(12_000),
    });
    const data = (await res.json().catch(() => ({}))) as {
      id?: string;
      error?: { message?: string };
    };
    if (!res.ok) {
      return { ok: false, error: data.error?.message || `HTTP ${res.status}` };
    }
    return { ok: true, replyId: String(data.id || '') };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

export function listYouTubeChannels(): YouTubeChannelRow[] {
  return db
    .prepare('SELECT * FROM youtube_channels ORDER BY created_at DESC')
    .all() as YouTubeChannelRow[];
}

export function listYouTubeCommentLogs(limit = 60, statusFilter?: string): YouTubeCommentLogRow[] {
  if (statusFilter && ['replied', 'pending_approval', 'skipped', 'failed'].includes(statusFilter)) {
    return db
      .prepare('SELECT * FROM youtube_comment_logs WHERE status = ? ORDER BY created_at DESC LIMIT ?')
      .all(statusFilter, limit) as YouTubeCommentLogRow[];
  }
  return db
    .prepare('SELECT * FROM youtube_comment_logs ORDER BY created_at DESC LIMIT ?')
    .all(limit) as YouTubeCommentLogRow[];
}

export async function scanYouTubeChannelsNow(): Promise<{
  ok: boolean;
  scannedChannels: number;
  newReplied: number;
  newPending: number;
  errors: string[];
}> {
  if (isScanningNow) {
    return { ok: false, scannedChannels: 0, newReplied: 0, newPending: 0, errors: ['فحص قيد التنفيذ حالياً.'] };
  }

  const cfg = getYouTubeConfigStatus();
  if (!cfg.apiKeySet && !cfg.oauthWriteSet) {
    return {
      ok: false,
      scannedChannels: 0,
      newReplied: 0,
      newPending: 0,
      errors: ['أضف YOUTUBE_API_KEY (للقراءة) وبيانات YouTube OAuth (للرد المباشر) في متغيرات البيئة على Render.'],
    };
  }

  isScanningNow = true;
  const errors: string[] = [];
  let scannedChannels = 0;
  let newReplied = 0;
  let newPending = 0;

  try {
    const channels = db
      .prepare('SELECT * FROM youtube_channels WHERE enabled = 1')
      .all() as YouTubeChannelRow[];
    if (channels.length === 0) {
      return { ok: true, scannedChannels: 0, newReplied: 0, newPending: 0, errors: [] };
    }

    const ownChannelId = cfg.oauthWriteSet ? await ensureOwnChannelId() : '';
    const notifyChannelId = getSetting(YT_DISCORD_NOTIFY_KEY) || '';

    for (const ch of channels) {
      scannedChannels += 1;
      const now = new Date().toISOString();
      try {
        let playlistId = ch.uploads_playlist_id;
        // Resolve handle-only channels once API key is available
        if (!playlistId && ch.handle_or_url) {
          const resolved = await resolveYouTubeChannelInput(ch.handle_or_url);
          if (resolved.uploadsPlaylistId) {
            playlistId = resolved.uploadsPlaylistId;
            db.prepare(
              `UPDATE youtube_channels SET channel_id = ?, title = ?, avatar_url = ?, uploads_playlist_id = ? WHERE id = ?`
            ).run(resolved.channelId, resolved.title, resolved.avatarUrl, playlistId, ch.id);
          }
        }
        if (!playlistId) {
          errors.push(`تعذر العثور على قائمة الفيديوهات للقناة ${ch.title}`);
          continue;
        }

        const videosRes = await fetchYouTubeJson(
          `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=3&playlistId=${encodeURIComponent(playlistId)}`,
          false
        );
        if (!videosRes.ok) {
          errors.push(`فشل جلب فيديوهات "${ch.title}": ${videosRes.error || 'خطأ'}`);
          continue;
        }

        const videoItems = (videosRes.data.items as Array<{
          snippet?: { title?: string; resourceId?: { videoId?: string } };
        }>) || [];

        const kwList = (ch.keywords || '')
          .split(/[,،\n]+/)
          .map((k) => k.trim().toLowerCase())
          .filter(Boolean);

        let repliedInThisScan = 0;
        const maxPerScan = Math.max(1, Math.min(15, Number(ch.max_replies_per_scan || 3)));

        for (const v of videoItems) {
          if (repliedInThisScan >= maxPerScan) break;
          const videoId = v.snippet?.resourceId?.videoId || '';
          const videoTitle = v.snippet?.title || '';
          if (!videoId) continue;

          const commentsRes = await fetchYouTubeJson(
            `https://www.googleapis.com/youtube/v3/commentThreads?part=snippet&order=time&maxResults=15&textFormat=plainText&videoId=${encodeURIComponent(videoId)}`,
            false
          );
          if (!commentsRes.ok) {
            // comments may be disabled on a specific video
            continue;
          }

          const threads = (commentsRes.data.items as Array<{
            id?: string;
            snippet?: {
              topLevelComment?: {
                id?: string;
                snippet?: {
                  authorDisplayName?: string;
                  authorChannelId?: { value?: string };
                  textDisplay?: string;
                  textOriginal?: string;
                };
              };
            };
          }>) || [];

          for (const th of threads) {
            if (repliedInThisScan >= maxPerScan) break;
            const top = th.snippet?.topLevelComment;
            const commentId = top?.id || th.id || '';
            const cSnippet = top?.snippet;
            const text = (cSnippet?.textOriginal || cSnippet?.textDisplay || '').trim();
            const authorName = cSnippet?.authorDisplayName || 'مشاهد';
            const authorChannelId = cSnippet?.authorChannelId?.value || '';

            if (!commentId || !text) continue;
            // Skip own comments so bot never loops
            if (authorChannelId && (authorChannelId === ch.channel_id || (ownChannelId && authorChannelId === ownChannelId))) {
              continue;
            }
            // Skip already processed comments
            const exists = db
              .prepare('SELECT id FROM youtube_comment_logs WHERE comment_id = ?')
              .get(commentId);
            if (exists) continue;

            // Optional keywords filter
            if (kwList.length > 0 && !kwList.some((kw) => text.toLowerCase().includes(kw))) {
              continue;
            }

            let draftReply = '';
            let aiProvider = '';
            try {
              const gen = await generateYouTubeAiReply({
                channelTitle: ch.title,
                videoTitle,
                authorName,
                commentText: text,
                customPrompt: ch.custom_prompt,
              });
              draftReply = gen.replyText;
              aiProvider = gen.provider;
            } catch (aiErr) {
              // Do not save as permanently replied if AI had a temporary 503; retry next cycle
              errors.push(`تأجيل تعليق في "${ch.title}" بسبب ضغط الذكاء الاصطناعي.`);
              continue;
            }

            const logId = `ytc_${crypto.randomBytes(4).toString('hex')}`;
            const ts = new Date().toISOString();

            if (ch.reply_mode === 'auto' && cfg.oauthWriteSet) {
              const posted = await postYouTubeCommentReply(commentId, draftReply);
              if (posted.ok) {
                db.prepare(
                  `INSERT INTO youtube_comment_logs
                   (id, comment_id, channel_row_id, channel_title, video_id, video_title, author_name, author_channel_id, comment_text, reply_text, status, error, reply_id, ai_provider, created_at, updated_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'replied', '', ?, ?, ?, ?)`
                ).run(
                  logId,
                  commentId,
                  ch.id,
                  ch.title,
                  videoId,
                  videoTitle,
                  authorName,
                  authorChannelId,
                  text.slice(0, 600),
                  draftReply,
                  posted.replyId || '',
                  aiProvider,
                  ts,
                  ts
                );
                db.prepare(
                  'UPDATE youtube_channels SET replies_count = replies_count + 1, last_checked_at = ? WHERE id = ?'
                ).run(ts, ch.id);
                repliedInThisScan += 1;
                newReplied += 1;

                if (notifyChannelId) {
                  void sendAssetToDiscordTarget({
                    channelId: notifyChannelId,
                    content: `▶️ **رد تيرو على تعليق يوتيوب — ${ch.title}**\n🎬 **الفيديو:** ${videoTitle}\n👤 **${authorName}:** ${text.slice(0, 200)}\n🤖 **رد تيرو:** ${draftReply}`,
                  });
                }
              } else {
                db.prepare(
                  `INSERT INTO youtube_comment_logs
                   (id, comment_id, channel_row_id, channel_title, video_id, video_title, author_name, author_channel_id, comment_text, reply_text, status, error, reply_id, ai_provider, created_at, updated_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'failed', ?, '', ?, ?, ?)`
                ).run(
                  logId,
                  commentId,
                  ch.id,
                  ch.title,
                  videoId,
                  videoTitle,
                  authorName,
                  authorChannelId,
                  text.slice(0, 600),
                  draftReply,
                  posted.error || 'Failed to post',
                  aiProvider,
                  ts,
                  ts
                );
                errors.push(`تعذر نشر رد في "${ch.title}": ${posted.error || 'خطأ'}`);
              }
            } else {
              // Approval mode (or read-only mode awaiting OAuth write credentials)
              db.prepare(
                `INSERT INTO youtube_comment_logs
                 (id, comment_id, channel_row_id, channel_title, video_id, video_title, author_name, author_channel_id, comment_text, reply_text, status, error, reply_id, ai_provider, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_approval', '', '', ?, ?, ?)`
              ).run(
                logId,
                commentId,
                ch.id,
                ch.title,
                videoId,
                videoTitle,
                authorName,
                authorChannelId,
                text.slice(0, 600),
                draftReply,
                aiProvider,
                ts,
                ts
              );
              repliedInThisScan += 1;
              newPending += 1;
            }
          }
        }

        db.prepare('UPDATE youtube_channels SET last_checked_at = ? WHERE id = ?').run(now, ch.id);
      } catch (err) {
        errors.push(`خطأ أثناء فحص "${ch.title}": ${err instanceof Error ? err.message : 'خطأ'}`);
      }
    }

    setSetting(YT_LAST_SCAN_KEY, new Date().toISOString());
    return { ok: true, scannedChannels, newReplied, newPending, errors };
  } finally {
    isScanningNow = false;
  }
}

export function restartYouTubeBotLoop(): void {
  if (loopTimer) {
    clearInterval(loopTimer);
    loopTimer = null;
  }
  const settings = getYouTubeBotSettings();
  if (!settings.watcherEnabled) return;

  loopTimer = setInterval(() => {
    const cfg = getYouTubeConfigStatus();
    if (!cfg.apiKeySet && !cfg.oauthWriteSet) return;
    void scanYouTubeChannelsNow().catch(() => {});
  }, settings.intervalSec * 1000);
}

export function startYouTubeBotLoop(): void {
  restartYouTubeBotLoop();
}
