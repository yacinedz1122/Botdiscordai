import { validateExternalUrl } from './auth.ts';
import { db, getSetting, setSetting } from './db.ts';

const DISCORD_API_BASE = 'https://discord.com/api/v10';
const SNOWFLAKE_RE = /^\d{15,22}$/;
const DEFAULT_PUBLIC_URL =
  'https://ais-pre-3wdtkvfzvcbqvcmwubvmdk-118933595421.europe-west2.run.app';
const DEFAULT_ROLE_NAME = 'أخبار روكستار';
const ROLE_COLOR_PURPLE = 0x9333ea;

export interface DiscordStatus {
  tokenConfigured: boolean;
  enabled: boolean;
  channelId: string;
  roleId: string;
  roleName: string;
  siteUrl: string;
  ready: boolean;
  sentCount: number;
  lastSentAt: string | null;
  dailyMentionsUsed: number;
  dailyMentionsLimit: number;
  mentionsPausedToday: boolean;
}

export interface DiscordChannelOption {
  id: string;
  name: string;
  guildId: string;
  guildName: string;
  type: number;
}

function getBotToken(): string | null {
  const token = (getSetting('discord_bot_token_override') || process.env.DISCORD_BOT_TOKEN)?.trim();
  if (!token) return null;
  return token;
}

export function isValidSnowflake(value: string): boolean {
  return SNOWFLAKE_RE.test(value.trim());
}

function resolveChannelId(): string {
  const stored = (getSetting('discord_channel_id') || '').trim();
  if (isValidSnowflake(stored)) return stored;
  const fromEnv = (process.env.DISCORD_CHANNEL_ID || '').trim();
  if (isValidSnowflake(fromEnv)) return fromEnv;
  return '';
}

function resolveRoleId(): string {
  const stored = (getSetting('discord_role_id') || '').trim();
  if (isValidSnowflake(stored)) return stored;
  return '';
}

export function getDiscordRoleName(): string {
  return (getSetting('discord_role_name') || DEFAULT_ROLE_NAME).trim() || DEFAULT_ROLE_NAME;
}

function resolveBaseSiteUrl(): string {
  const stored = (getSetting('discord_site_url') || '').trim();
  if (stored) {
    const check = validateExternalUrl(stored);
    if (check.valid && check.normalized) {
      return check.normalized.replace(/\/+$/, '');
    }
  }
  const envUrl = (process.env.APP_URL || '').trim();
  if (envUrl && envUrl !== 'MY_APP_URL') {
    const check = validateExternalUrl(envUrl);
    if (check.valid && check.normalized) {
      return check.normalized.replace(/\/+$/, '');
    }
  }
  return DEFAULT_PUBLIC_URL;
}

export function buildShortArticleUrl(slug: string, shortCode?: string): string {
  const code = (shortCode || '').trim();
  if (code) {
    return `${resolveBaseSiteUrl()}/s/${encodeURIComponent(code)}`;
  }
  return `${resolveBaseSiteUrl()}/article/${encodeURIComponent(slug)}`;
}

export function buildArticleUrl(slug: string, shortCode?: string): string {
  return buildShortArticleUrl(slug, shortCode);
}

export function getUtcDayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export function getDailyMentionsLimit(): number {
  const raw = Number(getSetting('daily_mentions_limit') || '10');
  if (!Number.isFinite(raw) || raw < 1) return 10;
  return Math.min(30, Math.round(raw));
}

export function isMentionsPausedToday(): boolean {
  const pausedDay = (getSetting('mentions_paused_day') || '').trim();
  return Boolean(pausedDay) && pausedDay === getUtcDayKey();
}

export function getMentionsSentToday(): number {
  const startOfUtcDay = `${getUtcDayKey()}T00:00:00.000Z`;
  const row = db
    .prepare(
      'SELECT COUNT(*) as cnt FROM discord_notifications WHERE sent_at >= ? AND had_mention = 1'
    )
    .get(startOfUtcDay) as { cnt: number } | undefined;
  return row?.cnt ?? 0;
}

export function isDailyMentionBudgetReached(): boolean {
  return isMentionsPausedToday();
}

export function formatDiscordNewsMessage(
  title: string,
  articleUrl: string,
  options?: { includeMention?: boolean; roleId?: string; roleName?: string }
): string {
  const includeMention = Boolean(options?.includeMention);
  const roleId = options?.roleId && isValidSnowflake(options.roleId) ? options.roleId : resolveRoleId();
  const roleName = options?.roleName || getDiscordRoleName();

  const cleanedTitle = title
    .replace(/[\r\n]+/g, ' ')
    .replace(/^#+\s*/, '')
    .trim()
    .slice(0, 1400);

  const lines = [
    '╭───────────────────────╮',
    `# ✦ ${cleanedTitle}`,
    '╰───────────────────────╯',
    '',
    '**📌 لتفاصيل أكثر:**',
    `> [اضغط هنا لقراءة الخبر والتحليل الكامل على STAR VICE](${articleUrl})`,
  ];

  if (includeMention) {
    lines.push('', roleId ? `<@&${roleId}>` : `@${roleName}`);
  }

  return lines.join('\n');
}

export function getDiscordStatus(): DiscordStatus {
  const tokenConfigured = Boolean(getBotToken());
  const enabled = getSetting('discord_enabled') !== 'false';
  const channelId = resolveChannelId();
  const roleId = resolveRoleId();
  const roleName = getDiscordRoleName();
  const siteUrl = resolveBaseSiteUrl();
  const dailyMentionsLimit = getDailyMentionsLimit();
  const mentionsPausedToday = isMentionsPausedToday();
  const dailyMentionsUsed = getMentionsSentToday();

  const stats = db
    .prepare('SELECT COUNT(*) as cnt, MAX(sent_at) as lastSentAt FROM discord_notifications')
    .get() as { cnt: number; lastSentAt: string | null };

  return {
    tokenConfigured,
    enabled,
    channelId,
    roleId,
    roleName,
    siteUrl,
    ready: tokenConfigured && enabled && Boolean(channelId),
    sentCount: stats?.cnt ?? 0,
    lastSentAt: stats?.lastSentAt ?? null,
    dailyMentionsUsed,
    dailyMentionsLimit,
    mentionsPausedToday,
  };
}

export function updateDiscordSettings(patch: {
  enabled?: boolean;
  channelId?: string;
  roleId?: string;
  roleName?: string;
  siteUrl?: string;
}): DiscordStatus {
  if (typeof patch.enabled === 'boolean') {
    setSetting('discord_enabled', patch.enabled ? 'true' : 'false');
  }

  if (typeof patch.channelId === 'string') {
    const trimmed = patch.channelId.trim();
    if (trimmed === '') {
      setSetting('discord_channel_id', '');
    } else if (isValidSnowflake(trimmed)) {
      setSetting('discord_channel_id', trimmed);
    } else {
      throw new Error('معرّف قناة ديسكورد غير صالح (يجب أن يكون رقماً مكوناً من 15 إلى 22 خانة).');
    }
  }

  if (typeof patch.roleId === 'string') {
    const trimmed = patch.roleId.trim();
    if (trimmed === '') {
      setSetting('discord_role_id', '');
    } else if (isValidSnowflake(trimmed)) {
      setSetting('discord_role_id', trimmed);
    } else {
      throw new Error('معرّف الرتبة غير صالح (يجب أن يكون رقماً مكوناً من 15 إلى 22 خانة).');
    }
  }

  if (typeof patch.roleName === 'string' && patch.roleName.trim()) {
    setSetting('discord_role_name', patch.roleName.trim().slice(0, 64));
  }

  if (typeof patch.siteUrl === 'string') {
    const trimmed = patch.siteUrl.trim();
    if (trimmed === '') {
      setSetting('discord_site_url', '');
    } else {
      const check = validateExternalUrl(trimmed);
      if (!check.valid || !check.normalized) {
        throw new Error('رابط الموقع غير صالح (يجب أن يبدأ بـ https:// أو http://).');
      }
      setSetting('discord_site_url', check.normalized.replace(/\/+$/, ''));
    }
  }

  return getDiscordStatus();
}

async function discordFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const token = getBotToken();
  if (!token) {
    throw new Error('DISCORD_BOT_TOKEN غير مضاف في Settings -> Secrets.');
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    return await fetch(`${DISCORD_API_BASE}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        Authorization: `Bot ${token}`,
        'Content-Type': 'application/json',
        'User-Agent': 'DiscordBot (STAR-VICE, 1.0)',
        ...(init.headers ?? {}),
      },
    });
  } finally {
    clearTimeout(timeout);
  }
}

export async function ensureDiscordNewsRole(
  explicitChannelId?: string
): Promise<{ roleId: string; roleName: string; guildId: string; created: boolean } | null> {
  if (!getBotToken()) return null;
  const channelId = (explicitChannelId || resolveChannelId()).trim();
  if (!isValidSnowflake(channelId)) return null;

  try {
    const chRes = await discordFetch(`/channels/${channelId}`);
    if (!chRes.ok) return null;
    const channel = (await chRes.json()) as { guild_id?: string };
    const guildId = channel.guild_id;
    if (!guildId || !isValidSnowflake(guildId)) return null;

    const rolesRes = await discordFetch(`/guilds/${guildId}/roles`);
    if (!rolesRes.ok) return null;
    const roles = (await rolesRes.json()) as Array<{ id: string; name: string }>;

    const targetName = getDiscordRoleName();
    const savedRoleId = resolveRoleId();

    const bySaved = savedRoleId ? roles.find((r) => r.id === savedRoleId) : undefined;
    if (bySaved) {
      return { roleId: bySaved.id, roleName: bySaved.name, guildId, created: false };
    }

    const byName = roles.find(
      (r) =>
        r.name.trim().toLowerCase() === targetName.toLowerCase() ||
        r.name.trim().toLowerCase() === 'rockstar news' ||
        r.name.trim() === 'أخبار روكستار'
    );
    if (byName) {
      setSetting('discord_role_id', byName.id);
      setSetting('discord_role_name', byName.name);
      return { roleId: byName.id, roleName: byName.name, guildId, created: false };
    }

    // Create dedicated mentionable purple notification role
    const createRes = await discordFetch(`/guilds/${guildId}/roles`, {
      method: 'POST',
      body: JSON.stringify({
        name: targetName,
        color: ROLE_COLOR_PURPLE,
        mentionable: true,
        hoist: false,
        permissions: '0',
      }),
    });
    if (!createRes.ok) {
      const errText = await createRes.text().catch(() => '');
      console.warn(
        `[STAR VICE Discord] Could not auto-create role "${targetName}" (HTTP ${createRes.status}): ${errText.slice(0, 140)}`
      );
      return null;
    }

    const createdRole = (await createRes.json()) as { id: string; name: string };
    setSetting('discord_role_id', createdRole.id);
    setSetting('discord_role_name', createdRole.name);
    console.log(`[STAR VICE Discord] Auto-created notification role "${createdRole.name}" (${createdRole.id})`);
    return { roleId: createdRole.id, roleName: createdRole.name, guildId, created: true };
  } catch (err) {
    console.warn('[STAR VICE Discord] ensureDiscordNewsRole error:', err);
    return null;
  }
}

export async function listDiscordTextChannels(): Promise<DiscordChannelOption[]> {
  const guildsRes = await discordFetch('/users/@me/guilds');
  if (!guildsRes.ok) {
    const errText = await guildsRes.text().catch(() => '');
    throw new Error(`تعذر جلب خوادم ديسكورد (HTTP ${guildsRes.status}): ${errText.slice(0, 120)}`);
  }

  const guilds = (await guildsRes.json()) as Array<{ id: string; name: string }>;
  const results: DiscordChannelOption[] = [];

  for (const guild of guilds.slice(0, 10)) {
    if (!isValidSnowflake(guild.id)) continue;
    const chRes = await discordFetch(`/guilds/${guild.id}/channels`);
    if (!chRes.ok) continue;
    const channels = (await chRes.json()) as Array<{
      id: string;
      name: string;
      type: number;
    }>;
    for (const ch of channels) {
      if ((ch.type === 0 || ch.type === 5) && isValidSnowflake(ch.id)) {
        results.push({
          id: ch.id,
          name: ch.name,
          guildId: guild.id,
          guildName: guild.name,
          type: ch.type,
        });
      }
    }
  }

  return results;
}

async function sendChannelMessage(
  channelId: string,
  content: string,
  mentionRoleId?: string | null,
  imageUrl?: string | null
): Promise<{ id?: string }> {
  const validRole = mentionRoleId && isValidSnowflake(mentionRoleId) ? mentionRoleId : null;
  const imgCheck = imageUrl ? validateExternalUrl(imageUrl) : { valid: false };
  const embeds =
    imgCheck.valid && imgCheck.normalized
      ? [
          {
            color: ROLE_COLOR_PURPLE,
            image: { url: imgCheck.normalized },
          },
        ]
      : undefined;

  const res = await discordFetch(`/channels/${channelId}/messages`, {
    method: 'POST',
    body: JSON.stringify({
      content: content.slice(0, 2000),
      ...(embeds ? { embeds } : {}),
      allowed_mentions: validRole ? { roles: [validRole] } : { parse: [] },
    }),
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw new Error(`فشل إرسال الرسالة إلى ديسكورد (HTTP ${res.status}): ${errBody.slice(0, 160)}`);
  }

  return (await res.json()) as { id?: string };
}

export async function notifyDiscordNewArticle(
  _articleId: number,
  _slug: string,
  _title: string,
  _options?: {
    source?: 'scheduled' | 'assistant' | 'manual' | 'official_rockstar' | 'gaming_news';
    imageUrl?: string;
    shortCode?: string;
  }
): Promise<{ sent: boolean; mentioned?: boolean; reason?: string; messageId?: string; roleId?: string }> {
  // Auto-posting website news articles into Discord rooms has been intentionally disabled.
  return { sent: false, reason: 'disabled_by_user' };
}

async function _unusedNotifyDiscordLegacy(
  articleId: number,
  slug: string,
  title: string,
  options?: {
    source?: 'scheduled' | 'assistant' | 'manual' | 'official_rockstar' | 'gaming_news';
    imageUrl?: string;
    shortCode?: string;
  }
): Promise<{ sent: boolean; mentioned?: boolean; reason?: string; messageId?: string; roleId?: string }> {
  const startTime = Date.now();
  const status = getDiscordStatus();

  if (!status.enabled) {
    return { sent: false, reason: 'disabled' };
  }
  if (!status.tokenConfigured) {
    return { sent: false, reason: 'missing_token' };
  }
  if (!status.channelId) {
    return { sent: false, reason: 'missing_channel' };
  }

  const alreadySent = db
    .prepare('SELECT article_id FROM discord_notifications WHERE article_id = ?')
    .get(articleId) as { article_id: number } | undefined;
  if (alreadySent) {
    return { sent: false, reason: 'already_sent' };
  }

  // Pull exact image_url and short_code from DB if not explicitly supplied
  const rowMeta = db
    .prepare('SELECT image_url, short_code FROM articles WHERE id = ?')
    .get(articleId) as { image_url?: string; short_code?: string } | undefined;
  const resolvedImageUrl = options?.imageUrl || rowMeta?.image_url || '';
  const resolvedShortCode = options?.shortCode || rowMeta?.short_code || '';

  // Ensure the dedicated notification role exists (never spam @here!)
  let roleId = status.roleId;
  let roleName = status.roleName;
  if (!roleId) {
    const ensured = await ensureDiscordNewsRole(status.channelId);
    if (ensured) {
      roleId = ensured.roleId;
      roleName = ensured.roleName;
    }
  }

  const includeMention = false;
  const articleUrl = buildShortArticleUrl(slug, resolvedShortCode);
  const content = formatDiscordNewsMessage(title, articleUrl, {
    includeMention,
    roleId,
    roleName,
  });
  const nowIso = new Date().toISOString();

  try {
    const msg = await sendChannelMessage(
      status.channelId,
      content,
      includeMention ? roleId : null,
      resolvedImageUrl
    );

    db.prepare(
      `INSERT OR IGNORE INTO discord_notifications (article_id, channel_id, message_id, had_mention, sent_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(articleId, status.channelId, msg.id ?? null, includeMention ? 1 : 0, nowIso);

    db.prepare(
      `INSERT INTO ai_activity_logs (job_type, status, summary_ar, articles_discovered, articles_updated, sources_checked, duration_ms, created_at)
       VALUES ('discord_publish', 'completed', ?, 0, 1, 1, ?, ?)`
    ).run(
      includeMention
        ? `تم نشر الخبر في ديسكورد مع الصورة والرابط القصير ومنشن رتبة @${roleName}: ${title.slice(0, 70)}`
        : `تم نشر الخبر في ديسكورد مع الصورة والرابط القصير: ${title.slice(0, 70)}`,
      Date.now() - startTime,
      nowIso
    );

    return { sent: true, mentioned: includeMention, messageId: msg.id, roleId: roleId || undefined };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Discord notification failed.';
    console.error('[STAR VICE Discord] Failed to post article:', message);

    db.prepare(
      `INSERT INTO ai_activity_logs (job_type, status, summary_ar, articles_discovered, articles_updated, sources_checked, error_message, duration_ms, created_at)
       VALUES ('discord_publish', 'error', ?, 0, 0, 1, ?, ?, ?)`
    ).run(
      `تعذر إرسال الخبر إلى ديسكورد: ${title.slice(0, 60)}`,
      message.slice(0, 240),
      Date.now() - startTime,
      nowIso
    );

    return { sent: false, reason: message };
  }
}

export async function sendDiscordTestMessage(): Promise<{
  messageId?: string;
  preview: string;
  roleId?: string;
}> {
  const status = getDiscordStatus();
  if (!status.tokenConfigured) {
    throw new Error('أضف متغير DISCORD_BOT_TOKEN أولاً في Settings -> Secrets.');
  }
  if (!status.channelId) {
    throw new Error('اختر قناة ديسكورد أو أدخل معرّف القناة (Channel ID) أولاً.');
  }

  let roleId = status.roleId;
  let roleName = status.roleName;
  const ensured = await ensureDiscordNewsRole(status.channelId);
  if (ensured) {
    roleId = ensured.roleId;
    roleName = ensured.roleName;
  }

  const latest = db
    .prepare(
      "SELECT slug, short_code, title_ar, image_url FROM articles WHERE status = 'published' ORDER BY published_at DESC LIMIT 1"
    )
    .get() as
    | { slug: string; short_code?: string; title_ar: string; image_url?: string }
    | undefined;

  const title = latest?.title_ar || 'اختبار ربط بوت STAR VICE';
  const url = latest ? buildShortArticleUrl(latest.slug, latest.short_code) : resolveBaseSiteUrl();
  const preview = formatDiscordNewsMessage(title, url, {
    includeMention: false,
    roleId,
    roleName,
  });

  const msg = await sendChannelMessage(
    status.channelId,
    preview,
    null,
    latest?.image_url || null
  );
  return { messageId: msg.id, preview, roleId: roleId || undefined };
}
