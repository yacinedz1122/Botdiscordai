import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import { EmbedBuilder, type Client } from 'discord.js';
import { runUnifiedAi } from './aiCascade.ts';
import { db } from './db.ts';

export type MonitorPlatform = 'youtube' | 'twitch' | 'website';
export type MonitorTargetType = 'channel' | 'dm';
export type MonitorStatus = 'active' | 'paused';

export interface MonitorRow {
  id: number;
  owner_user_id: string;
  platform: MonitorPlatform;
  source_url: string;
  source_identifier: string;
  display_name: string;
  target_type: MonitorTargetType;
  target_guild_id: string;
  target_channel_id: string;
  target_user_id: string;
  last_item_id: string;
  last_content_hash: string;
  last_snippet: string;
  last_checked_at: string;
  status: MonitorStatus;
  created_at: string;
  updated_at: string;
}

function isPrivateOrBlockedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const low = ip.toLowerCase();
    if (low === '::' || low === '::1') return true;
    if (low.startsWith('fc') || low.startsWith('fd') || low.startsWith('fe80')) return true;
    if (low.startsWith('::ffff:')) {
      return isPrivateOrBlockedIp(low.slice(7));
    }
    return false;
  }
  return true;
}

export async function validateMonitorExternalUrl(rawUrl: string): Promise<URL> {
  const trimmed = rawUrl.trim();
  const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    throw new Error('الرابط غير صالح. تأكد من كتابة رابط كامل مثل https://example.com');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('يدعم نظام المراقبة روابط HTTP و HTTPS فقط.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new Error('لا يمكن مراقبة عناوين داخلية أو محلية.');
  }
  if (net.isIP(host)) {
    if (isPrivateOrBlockedIp(host)) {
      throw new Error('لا يمكن مراقبة عناوين الشبكة الخاصة.');
    }
    return parsed;
  }
  try {
    const resolved = await dns.lookup(host, { all: true });
    if (resolved.length === 0 || resolved.some((r) => isPrivateOrBlockedIp(r.address))) {
      throw new Error('لا يمكن الوصول لهذا النطاق لأسباب أمنية.');
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('أمنية')) throw err;
    throw new Error(`تعذر العثور على النطاق (${host}). تأكد من صحة الرابط.`);
  }
  return parsed;
}

export function detectMonitorPlatform(urlObj: URL): MonitorPlatform {
  const host = urlObj.hostname.toLowerCase().replace(/^www\./, '');
  if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtu.be') {
    return 'youtube';
  }
  if (host === 'twitch.tv' || host === 'm.twitch.tv') {
    return 'twitch';
  }
  return 'website';
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .trim();
}

interface ProbeSnapshot {
  sourceIdentifier: string;
  displayName: string;
  itemId: string;
  contentHash: string;
  snippet: string;
  isLiveNow?: boolean;
  latestTitle?: string;
  latestUrl?: string;
  thumbnailUrl?: string;
}

async function resolveYouTubeChannelSnapshot(urlObj: URL): Promise<ProbeSnapshot> {
  const pathParts = urlObj.pathname.split('/').filter(Boolean);
  let channelId = '';

  if (pathParts[0] === 'channel' && pathParts[1]?.startsWith('UC')) {
    channelId = pathParts[1];
  } else {
    const pageRes = await fetch(urlObj.toString(), {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9,ar;q=0.8',
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!pageRes.ok) {
      throw new Error(`تعذر فتح صفحة قناة يوتيوب (${pageRes.status}).`);
    }
    const html = await pageRes.text();
    const match =
      html.match(/itemprop="identifier"[^>]*content="(UC[a-zA-Z0-9_-]{20,})"/)?.[1] ||
      html.match(/"channelId":"(UC[a-zA-Z0-9_-]{20,})"/)?.[1] ||
      html.match(/"externalId":"(UC[a-zA-Z0-9_-]{20,})"/)?.[1] ||
      html.match(/feeds\/videos\.xml\?channel_id=(UC[a-zA-Z0-9_-]{20,})/)?.[1];
    if (!match) {
      throw new Error('لم أتمكن من استخراج معرف قناة اليوتيوب من هذا الرابط. جرّب رابط القناة مباشرة.');
    }
    channelId = match;
  }

  const rssUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`;
  const rssRes = await fetch(rssUrl, {
    headers: { 'User-Agent': 'STAR-VICE-Monitor/1.0' },
    signal: AbortSignal.timeout(8000),
  });
  if (!rssRes.ok) {
    throw new Error(`تعذر قراءة خلاصة قناة يوتيوب (${rssRes.status}).`);
  }
  const xml = await rssRes.text();

  const channelTitle = decodeHtmlEntities(
    xml.match(/<title>([^<]+)<\/title>/)?.[1] || pathParts[0] || channelId
  );
  const firstEntry = xml.match(/<entry>([\s\S]*?)<\/entry>/)?.[1] || '';
  const videoId = firstEntry.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1]?.trim() || '';
  const videoTitle = decodeHtmlEntities(
    firstEntry.match(/<title>([^<]+)<\/title>/)?.[1] || 'فيديو جديد'
  );
  const videoUrl =
    firstEntry.match(/<link[^>]*href="(https:\/\/www\.youtube\.com\/watch[^"]+)"/)?.[1] ||
    (videoId ? `https://www.youtube.com/watch?v=${videoId}` : urlObj.toString());
  const thumb = videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : undefined;

  return {
    sourceIdentifier: channelId,
    displayName: channelTitle.slice(0, 80),
    itemId: videoId,
    contentHash: crypto.createHash('sha256').update(`${channelId}:${videoId}`).digest('hex').slice(0, 24),
    snippet: videoTitle.slice(0, 240),
    latestTitle: videoTitle,
    latestUrl: videoUrl,
    thumbnailUrl: thumb,
  };
}

async function resolveTwitchSnapshot(urlObj: URL): Promise<ProbeSnapshot> {
  const pathParts = urlObj.pathname.split('/').filter(Boolean);
  const username = (pathParts[0] || '').toLowerCase().replace(/[^a-z0-9_]/g, '');
  if (!username) {
    throw new Error('رابط قناة تويتش غير صالح. استخدم صيغة مثل https://www.twitch.tv/username');
  }

  const canonicalUrl = `https://www.twitch.tv/${username}`;
  let isLive = false;
  let streamTitle = '';
  let gameName = '';
  let uptime = '';

  const [uptimeRes, titleRes, gameRes, htmlRes] = await Promise.allSettled([
    fetch(`https://decapi.me/twitch/uptime/${encodeURIComponent(username)}`, {
      signal: AbortSignal.timeout(6000),
    }),
    fetch(`https://decapi.me/twitch/title/${encodeURIComponent(username)}`, {
      signal: AbortSignal.timeout(6000),
    }),
    fetch(`https://decapi.me/twitch/game/${encodeURIComponent(username)}`, {
      signal: AbortSignal.timeout(6000),
    }),
    fetch(canonicalUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      },
      signal: AbortSignal.timeout(6000),
    }),
  ]);

  if (uptimeRes.status === 'fulfilled' && uptimeRes.value.ok) {
    const txt = (await uptimeRes.value.text()).trim();
    if (txt && !/offline|not found|error|cannot/i.test(txt)) {
      isLive = true;
      uptime = txt.slice(0, 60);
    }
  }
  if (titleRes.status === 'fulfilled' && titleRes.value.ok) {
    const txt = (await titleRes.value.text()).trim();
    if (txt && !/not found|error/i.test(txt)) {
      streamTitle = txt.slice(0, 180);
    }
  }
  if (gameRes.status === 'fulfilled' && gameRes.value.ok) {
    const txt = (await gameRes.value.text()).trim();
    if (txt && !/not found|error/i.test(txt)) {
      gameName = txt.slice(0, 80);
    }
  }
  if (!isLive && htmlRes.status === 'fulfilled' && htmlRes.value.ok) {
    const html = await htmlRes.value.text();
    if (/"isLiveBroadcast"\s*:\s*true/i.test(html)) {
      isLive = true;
    }
  }

  const stateMarker = isLive ? `live:${streamTitle || 'stream'}` : 'offline';
  const snippet = isLive
    ? `🔴 بث مباشر الآن${gameName ? ` (${gameName})` : ''}${streamTitle ? ` — ${streamTitle}` : ''}${uptime ? ` [${uptime}]` : ''}`
    : `⚫ القناة غير مباشرة حالياً${streamTitle ? ` (آخر عنوان: ${streamTitle})` : ''}`;

  return {
    sourceIdentifier: username,
    displayName: username,
    itemId: isLive ? `live:${username}` : 'offline',
    contentHash: crypto.createHash('sha256').update(stateMarker).digest('hex').slice(0, 24),
    snippet: snippet.slice(0, 260),
    isLiveNow: isLive,
    latestTitle: streamTitle || `${username} Stream`,
    latestUrl: canonicalUrl,
    thumbnailUrl: isLive
      ? `https://static-cdn.jtvnw.net/previews-ttv/live_user_${username}-640x360.jpg?t=${Math.floor(Date.now() / 60000)}`
      : undefined,
  };
}

function normalizeWebsiteText(rawBody: string, contentType: string): {
  title: string;
  itemId: string;
  cleanText: string;
  latestLink?: string;
} {
  // Handle RSS or Atom feed natively if provided
  if (
    contentType.includes('xml') ||
    /<rss[\s>]|<feed[\s>]/i.test(rawBody.slice(0, 600))
  ) {
    const siteTitle = decodeHtmlEntities(rawBody.match(/<title[^>]*>([^<]+)<\/title>/)?.[1] || '');
    const itemBlock =
      rawBody.match(/<item>([\s\S]*?)<\/item>/i)?.[1] ||
      rawBody.match(/<entry>([\s\S]*?)<\/entry>/i)?.[1] ||
      '';
    const itemTitle = decodeHtmlEntities(
      itemBlock.match(/<title[^>]*>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i)?.[1] || siteTitle
    );
    const itemLink =
      itemBlock.match(/<link[^>]*href="([^"]+)"/i)?.[1] ||
      itemBlock.match(/<link[^>]*>([^<]+)<\/link>/i)?.[1] ||
      '';
    const guid =
      itemBlock.match(/<guid[^>]*>([^<]+)<\/guid>/i)?.[1] ||
      itemBlock.match(/<id[^>]*>([^<]+)<\/id>/i)?.[1] ||
      itemLink ||
      itemTitle;
    return {
      title: siteTitle || 'RSS Feed',
      itemId: guid.trim().slice(0, 160),
      cleanText: `${itemTitle} ${itemLink}`.trim().slice(0, 3000),
      latestLink: itemLink.trim() || undefined,
    };
  }

  // Standard HTML page: strip scripts, styles, dynamic nonces, whitespace
  const title = decodeHtmlEntities(rawBody.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '');
  const stripped = rawBody
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const cleanText = decodeHtmlEntities(stripped).slice(0, 4000);
  return {
    title: title || 'Custom Website',
    itemId: title.slice(0, 120),
    cleanText,
  };
}

async function resolveWebsiteSnapshot(urlObj: URL): Promise<ProbeSnapshot> {
  const res = await fetch(urlObj.toString(), {
    headers: {
      'User-Agent': 'STAR-VICE-Monitor/1.0 (+https://starvice.app)',
      Accept: 'text/html,application/xhtml+xml,application/xml,application/rss+xml;q=0.9,*/*;q=0.8',
    },
    signal: AbortSignal.timeout(8500),
  });
  if (!res.ok) {
    throw new Error(`الموقع أعاد رمز حالة ${res.status}.`);
  }
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  const raw = await res.text();
  const norm = normalizeWebsiteText(raw, ct);
  const basis = norm.cleanText || norm.title || urlObj.toString();
  const hash = crypto.createHash('sha256').update(basis).digest('hex').slice(0, 24);

  return {
    sourceIdentifier: urlObj.toString(),
    displayName: (norm.title || urlObj.hostname).slice(0, 80),
    itemId: norm.itemId || hash,
    contentHash: hash,
    snippet: norm.cleanText.slice(0, 320) || norm.title,
    latestTitle: norm.title || urlObj.hostname,
    latestUrl: norm.latestLink || urlObj.toString(),
  };
}

async function probeSource(platform: MonitorPlatform, sourceUrl: string): Promise<ProbeSnapshot> {
  const urlObj = await validateMonitorExternalUrl(sourceUrl);
  if (platform === 'youtube') return resolveYouTubeChannelSnapshot(urlObj);
  if (platform === 'twitch') return resolveTwitchSnapshot(urlObj);
  return resolveWebsiteSnapshot(urlObj);
}

async function summarizeWebsiteChange(
  siteName: string,
  prevSnippet: string,
  nextSnippet: string
): Promise<string | null> {
  try {
    const interaction = await runUnifiedAi({
      startGeminiModel: 'gemini-3.5-flash-lite',
      system_instruction:
        'You compare two text snapshots of a monitored website. If the difference is ONLY minor dynamic fluff (e.g. clock seconds, view counters, cookie banner wording), reply ONLY with exact word: IGNORE. Otherwise, summarize the actual update in 1-2 short, clear Arabic sentences.',
      input: `Site: ${siteName}\nPrevious snippet:\n${prevSnippet}\n\nNew snippet:\n${nextSnippet}`,
      thinking_level: 'minimal',
    });
    const out = interaction.output_text?.trim() || '';
    if (!out || out.toUpperCase() === 'IGNORE') return null;
    return out.slice(0, 450);
  } catch {
    return nextSnippet.slice(0, 240);
  }
}

export function listMonitors(ownerUserId?: string): MonitorRow[] {
  if (ownerUserId) {
    return db
      .prepare('SELECT * FROM discord_monitors WHERE owner_user_id = ? ORDER BY id DESC')
      .all(ownerUserId) as MonitorRow[];
  }
  return db.prepare('SELECT * FROM discord_monitors ORDER BY id DESC').all() as MonitorRow[];
}

export async function addMonitor(input: {
  ownerUserId: string;
  sourceUrl: string;
  targetType: MonitorTargetType;
  targetGuildId?: string;
  targetChannelId?: string;
  targetUserId?: string;
  customLabel?: string;
}): Promise<{ ok: boolean; monitor?: MonitorRow; error?: string; baselineNote?: string }> {
  try {
    const urlObj = await validateMonitorExternalUrl(input.sourceUrl);
    const platform = detectMonitorPlatform(urlObj);
    const snap = await probeSource(platform, urlObj.toString());
    const now = new Date().toISOString();

    const targetType: MonitorTargetType = input.targetType === 'dm' ? 'dm' : 'channel';
    const targetUserId = targetType === 'dm' ? input.targetUserId || input.ownerUserId : '';
    const displayName = (input.customLabel?.trim() || snap.displayName).slice(0, 80);

    const res = db
      .prepare(
        `INSERT INTO discord_monitors (
           owner_user_id, platform, source_url, source_identifier, display_name,
           target_type, target_guild_id, target_channel_id, target_user_id,
           last_item_id, last_content_hash, last_snippet, last_checked_at, status, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`
      )
      .run(
        input.ownerUserId,
        platform,
        urlObj.toString(),
        snap.sourceIdentifier,
        displayName,
        targetType,
        input.targetGuildId || '',
        targetType === 'channel' ? input.targetChannelId || '' : '',
        targetUserId,
        snap.itemId,
        snap.contentHash,
        snap.snippet,
        now,
        now,
        now
      );

    const row = db
      .prepare('SELECT * FROM discord_monitors WHERE id = ?')
      .get(Number(res.lastInsertRowid)) as MonitorRow;

    const baselineNote =
      platform === 'youtube'
        ? `آخر فيديو مسجل الآن: **${snap.latestTitle || snap.snippet}**`
        : platform === 'twitch'
          ? snap.isLiveNow
            ? `القناة تبث حالياً: **${snap.latestTitle}**`
            : 'القناة أوفلاين حالياً — سأبلغك فور بدء البث!'
          : 'تم التقاط بصمة الموقع الحالية وسأرسل إشعاراً فور أي تحديث جديد فيه.';

    return { ok: true, monitor: row, baselineNote };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'تعذر إضافة المراقبة لهذا الرابط.',
    };
  }
}

export function setMonitorStatus(
  id: number,
  ownerUserId: string,
  status: MonitorStatus
): MonitorRow | null {
  const res = db
    .prepare('UPDATE discord_monitors SET status = ?, updated_at = ? WHERE id = ? AND owner_user_id = ?')
    .run(status, new Date().toISOString(), id, ownerUserId);
  if (res.changes === 0) return null;
  return db.prepare('SELECT * FROM discord_monitors WHERE id = ?').get(id) as MonitorRow;
}

export function deleteMonitor(id: number, ownerUserId?: string): boolean {
  const res = ownerUserId
    ? db.prepare('DELETE FROM discord_monitors WHERE id = ? AND owner_user_id = ?').run(id, ownerUserId)
    : db.prepare('DELETE FROM discord_monitors WHERE id = ?').run(id);
  return res.changes > 0;
}

async function deliverMonitorAlert(
  client: Client,
  monitor: MonitorRow,
  embed: EmbedBuilder
): Promise<boolean> {
  try {
    if (monitor.target_type === 'dm') {
      const uid = monitor.target_user_id || monitor.owner_user_id;
      const user = await client.users.fetch(uid);
      const dm = await user.createDM();
      await dm.send({ embeds: [embed], allowedMentions: { parse: [] } });
      return true;
    }
    if (monitor.target_channel_id) {
      const ch = await client.channels.fetch(monitor.target_channel_id).catch(() => null);
      if (ch && ch.isTextBased() && 'send' in ch) {
        await ch.send({ embeds: [embed], allowedMentions: { parse: [] } });
        return true;
      }
    }
  } catch {
    // ignore closed DM or missing channel
  }
  return false;
}

export async function checkSingleMonitor(
  client: Client,
  monitor: MonitorRow,
  forcePreviewOnNoChange = false
): Promise<{ ok: boolean; changed: boolean; summary: string; url?: string }> {
  try {
    const snap = await probeSource(monitor.platform, monitor.source_url);
    const now = new Date().toISOString();

    let changed = false;
    let alertTitle = '';
    let alertDescription = '';
    let alertColor = 0x00d2ff;

    if (monitor.platform === 'youtube') {
      if (snap.itemId && snap.itemId !== monitor.last_item_id) {
        changed = true;
        alertColor = 0xff0033;
        alertTitle = `📺 فيديو جديد على قناة ${monitor.display_name}`;
        alertDescription = `**${snap.latestTitle}**\n\n[مشاهدة الفيديو على يوتيوب](${snap.latestUrl || monitor.source_url})`;
      }
    } else if (monitor.platform === 'twitch') {
      const wasLive = monitor.last_item_id.startsWith('live:');
      if (snap.isLiveNow && (!wasLive || snap.contentHash !== monitor.last_content_hash)) {
        changed = true;
        alertColor = 0x9146ff;
        alertTitle = !wasLive
          ? `🟣 ${monitor.display_name} بدأ بث مباشر الآن على تويتش!`
          : `🟣 تحديث في بث ${monitor.display_name} على تويتش`;
        alertDescription = `${snap.snippet}\n\n[مشاهدة البث المباشر](${snap.latestUrl || monitor.source_url})`;
      }
    } else {
      if (snap.contentHash !== monitor.last_content_hash) {
        const diffSummary = await summarizeWebsiteChange(
          monitor.display_name,
          monitor.last_snippet,
          snap.snippet
        );
        if (diffSummary) {
          changed = true;
          alertColor = 0x10b981;
          alertTitle = `🌐 تحديث جديد في موقع ${monitor.display_name}`;
          alertDescription = `${diffSummary}\n\n[زيارة الموقع](${snap.latestUrl || monitor.source_url})`;
        }
      }
    }

    db.prepare(
      `UPDATE discord_monitors
       SET last_item_id = ?, last_content_hash = ?, last_snippet = ?, last_checked_at = ?, updated_at = ?
       WHERE id = ?`
    ).run(snap.itemId, snap.contentHash, snap.snippet, now, now, monitor.id);

    if (changed) {
      const eb = new EmbedBuilder()
        .setColor(alertColor)
        .setTitle(alertTitle.slice(0, 250))
        .setDescription(alertDescription.slice(0, 3900))
        .setFooter({ text: `STAR VICE Monitor #${monitor.id} • ${monitor.platform.toUpperCase()}` })
        .setTimestamp();
      if (snap.thumbnailUrl) {
        eb.setImage(snap.thumbnailUrl);
      }
      await deliverMonitorAlert(client, monitor, eb);
      return { ok: true, changed: true, summary: alertTitle, url: snap.latestUrl || monitor.source_url };
    }

    return {
      ok: true,
      changed: false,
      summary: forcePreviewOnNoChange
        ? `${monitor.display_name}: ${snap.snippet}`
        : 'لا يوجد تحديث جديد حتى الآن.',
      url: snap.latestUrl || monitor.source_url,
    };
  } catch (err) {
    db.prepare('UPDATE discord_monitors SET last_checked_at = ? WHERE id = ?').run(
      new Date().toISOString(),
      monitor.id
    );
    return {
      ok: false,
      changed: false,
      summary: err instanceof Error ? err.message : 'تعذر فحص المصدر.',
    };
  }
}

let pollingMonitors = false;

export async function pollDueMonitors(client: Client): Promise<void> {
  if (pollingMonitors || !client.isReady()) return;
  pollingMonitors = true;
  try {
    const staleThreshold = new Date(Date.now() - 90_000).toISOString();
    const due = db
      .prepare(
        `SELECT * FROM discord_monitors
         WHERE status = 'active' AND (last_checked_at = '' OR last_checked_at <= ?)
         ORDER BY last_checked_at ASC LIMIT 8`
      )
      .all(staleThreshold) as MonitorRow[];

    for (const mon of due) {
      await checkSingleMonitor(client, mon, false);
    }
  } catch (err) {
    console.warn('[STAR VICE Monitors] Poll error:', err instanceof Error ? err.message : err);
  } finally {
    pollingMonitors = false;
  }
}
