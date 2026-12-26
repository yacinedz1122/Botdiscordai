import crypto from 'node:crypto';
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  PermissionFlagsBits,
  type ButtonInteraction,
  type Guild,
} from 'discord.js';
import { GoogleGenAI } from '@google/genai';
import { db } from './db.ts';
import { formatStructuredLines } from './discordHumanStyle.ts';
import { runUnifiedAi } from './aiCascade.ts';
import { decryptVaultText, encryptVaultText } from './workspaceBridge.ts';
import { searchPreciseYouTubeVideo } from './youtubeFinder.ts';

// ── Schema Initialization (parameterized SQLite tables) ─────────────────────

db.exec(`
  CREATE TABLE IF NOT EXISTS bot_action_ledger (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    action_type TEXT NOT NULL,
    summary TEXT NOT NULL,
    details_json TEXT DEFAULT '{}',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX IF NOT EXISTS idx_bot_action_ledger_guild ON bot_action_ledger(guild_id, id DESC);

  CREATE TABLE IF NOT EXISTS discord_button_panels (
    id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    message_id TEXT DEFAULT '',
    title TEXT NOT NULL,
    description TEXT DEFAULT '',
    buttons_json TEXT NOT NULL,
    created_by TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS youtube_channels (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    handle_or_url TEXT NOT NULL,
    display_name TEXT NOT NULL,
    added_by TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(guild_id, channel_id)
  );

  CREATE TABLE IF NOT EXISTS learned_skills (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    title TEXT NOT NULL,
    topic TEXT NOT NULL,
    recipe TEXT NOT NULL,
    source_urls TEXT DEFAULT '[]',
    created_by TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS voice_rejoin_triggers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    voice_channel_id TEXT NOT NULL,
    watch_channel_id TEXT DEFAULT '',
    keyword TEXT DEFAULT '',
    require_here_mention INTEGER DEFAULT 0,
    author_id TEXT DEFAULT '',
    created_by TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS user_totp_vault (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_discord_id TEXT NOT NULL,
    label TEXT NOT NULL,
    encrypted_secret TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(owner_discord_id, label)
  );
`);

let cachedGemini: GoogleGenAI | null = null;
function getGemini(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return null;
  if (!cachedGemini) {
    cachedGemini = new GoogleGenAI({
      apiKey: key,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedGemini;
}

function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

// ── 1. Zero-API Action Ledger (so Tiro remembers zero-API actions & can correct them) ──

export function recordBotAction(
  guildId: string,
  actionType: string,
  summary: string,
  details?: Record<string, unknown>
): void {
  try {
    db.prepare(
      'INSERT INTO bot_action_ledger (guild_id, action_type, summary, details_json) VALUES (?, ?, ?, ?)'
    ).run(
      guildId,
      actionType.slice(0, 48),
      summary.slice(0, 320),
      JSON.stringify(details ?? {}).slice(0, 1200)
    );
    // Keep table compact (latest 150 entries per guild)
    db.prepare(
      `DELETE FROM bot_action_ledger
       WHERE guild_id = ?
         AND id NOT IN (
           SELECT id FROM bot_action_ledger WHERE guild_id = ? ORDER BY id DESC LIMIT 150
         )`
    ).run(guildId, guildId);
  } catch {
    // Non-fatal
  }
}

export function getRecentBotActionsPrompt(guildId: string, limit = 10): string {
  try {
    const rows = db
      .prepare(
        'SELECT action_type, summary, created_at FROM bot_action_ledger WHERE guild_id = ? ORDER BY id DESC LIMIT ?'
      )
      .all(guildId, limit) as Array<{ action_type: string; summary: string; created_at: string }>;
    if (!rows.length) return '';
    return (
      '\nRecentBotActions (includes ZERO-API actions like welcome, automod, button role clicks, and channel posts — reference them accurately if asked "ماذا فعلت؟"):\n' +
      rows.map((r) => `- [${r.created_at}] (${r.action_type}) ${r.summary}`).join('\n')
    );
  } catch {
    return '';
  }
}

// ── 2. Full Guild Roles & Ordered Channels Context ──────────────────────────

export function getGuildStructureSnapshot(guild: Guild): string {
  const roles = Array.from(guild.roles.cache.values())
    .filter((r) => r.id !== guild.id)
    .sort((a, b) => b.position - a.position)
    .slice(0, 35)
    .map((r) => `${r.name} (id:${r.id}, hex:${r.hexColor}, members:${r.members.size})`)
    .join(' | ');

  const allChannels = Array.from(guild.channels.cache.values());
  const categories = allChannels
    .filter((c) => c.type === 4) // GuildCategory
    .sort((a, b) => ('position' in a ? a.position : 0) - ('position' in b ? b.position : 0));

  const formatCh = (c: (typeof allChannels)[number]) => {
    const kind = c.type === 2 ? 'voice' : c.type === 5 ? 'news' : c.type === 15 ? 'forum' : 'text';
    return `<#${c.id}>:${c.name}[${kind}]`;
  };

  const lines: string[] = [];
  const uncategorized = allChannels
    .filter((c) => c.type !== 4 && !c.parentId)
    .sort((a, b) => ('position' in a ? a.position : 0) - ('position' in b ? b.position : 0));
  if (uncategorized.length) {
    lines.push(`Uncategorized: ${uncategorized.slice(0, 20).map(formatCh).join(' -> ')}`);
  }

  for (const cat of categories.slice(0, 12)) {
    const children = allChannels
      .filter((c) => c.parentId === cat.id)
      .sort((a, b) => ('position' in a ? a.position : 0) - ('position' in b ? b.position : 0));
    lines.push(`Category "${cat.name}": ${children.slice(0, 25).map(formatCh).join(' -> ') || '(empty)'}`);
  }

  return [
    roles ? `\nServerRolesHierarchy: ${roles}` : '',
    lines.length ? `\nServerOrderedChannels (exact top-to-bottom visual order):\n${lines.join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('');
}

// ── 3. Custom Button Panels (linked to Roles, URLs, Tickets, or Replies) ───

export interface CustomPanelButtonSpec {
  id: string;
  label: string;
  kind: 'role' | 'link' | 'ticket' | 'reply';
  style?: 'primary' | 'secondary' | 'success' | 'danger' | 'link';
  emoji?: string;
  roleId?: string;
  roleName?: string;
  url?: string;
  replyText?: string;
}

function mapButtonStyle(style?: string): ButtonStyle {
  switch (style) {
    case 'success':
      return ButtonStyle.Success;
    case 'danger':
      return ButtonStyle.Danger;
    case 'secondary':
      return ButtonStyle.Secondary;
    default:
      return ButtonStyle.Primary;
  }
}

export async function createCustomButtonPanel(params: {
  guild: Guild;
  channelId: string;
  title: string;
  description: string;
  buttons: Array<{
    label: string;
    kind: 'role' | 'link' | 'ticket' | 'reply';
    style?: 'primary' | 'secondary' | 'success' | 'danger' | 'link';
    emoji?: string;
    roleNameOrId?: string;
    url?: string;
    replyText?: string;
  }>;
  createdBy: string;
  colorHex?: string;
  thumbnailUrl?: string;
  imageUrl?: string;
}): Promise<{ ok: boolean; panelId?: string; messageId?: string; buttonCount?: number; error?: string }> {
  const ch =
    params.guild.channels.cache.get(params.channelId) ??
    (await params.guild.channels.fetch(params.channelId).catch(() => null));
  if (!ch || !ch.isTextBased() || !('send' in ch)) {
    return { ok: false, error: 'لم أجد قناة نصية صالحة لإرسال لوحة الأزرار.' };
  }

  const panelId = crypto.randomBytes(4).toString('hex');
  const storedButtons: CustomPanelButtonSpec[] = [];
  const rows: ActionRowBuilder<ButtonBuilder>[] = [];
  let currentRow = new ActionRowBuilder<ButtonBuilder>();

  for (let i = 0; i < Math.min(params.buttons.length, 25); i++) {
    const raw = params.buttons[i];
    const label = String(raw.label || '').trim().slice(0, 80);
    if (!label) continue;

    const btnId = `${i}`;
    let builder: ButtonBuilder | null = null;

    if (raw.kind === 'link') {
      const url = String(raw.url || '').trim();
      if (!isSafeHttpUrl(url)) continue;
      builder = new ButtonBuilder().setLabel(label).setStyle(ButtonStyle.Link).setURL(url);
      storedButtons.push({ id: btnId, label, kind: 'link', style: 'link', emoji: raw.emoji, url });
    } else if (raw.kind === 'role') {
      const needle = String(raw.roleNameOrId || '').trim();
      const needleLower = needle.toLowerCase();
      const foundRole =
        params.guild.roles.cache.get(needle.replace(/[<@&>]/g, '')) ||
        params.guild.roles.cache.find((r) => r.name.toLowerCase() === needleLower) ||
        params.guild.roles.cache.find((r) => r.name.toLowerCase().includes(needleLower));
      if (!foundRole) {
        return { ok: false, error: `لم أجد الرتبة المطلوبة للزر "${label}": ${needle}` };
      }
      builder = new ButtonBuilder()
        .setCustomId(`sv_panel:${panelId}:${btnId}`)
        .setLabel(label)
        .setStyle(mapButtonStyle(raw.style));
      storedButtons.push({
        id: btnId,
        label,
        kind: 'role',
        style: raw.style || 'primary',
        emoji: raw.emoji,
        roleId: foundRole.id,
        roleName: foundRole.name,
      });
    } else if (raw.kind === 'ticket') {
      builder = new ButtonBuilder()
        .setCustomId('tiro_open_ticket')
        .setLabel(label)
        .setStyle(mapButtonStyle(raw.style || 'success'));
      storedButtons.push({ id: btnId, label, kind: 'ticket', style: raw.style || 'success', emoji: raw.emoji });
    } else {
      builder = new ButtonBuilder()
        .setCustomId(`sv_panel:${panelId}:${btnId}`)
        .setLabel(label)
        .setStyle(mapButtonStyle(raw.style || 'secondary'));
      storedButtons.push({
        id: btnId,
        label,
        kind: 'reply',
        style: raw.style || 'secondary',
        emoji: raw.emoji,
        replyText: String(raw.replyText || 'تم تنفيذ اختيارك!').slice(0, 1500),
      });
    }

    if (raw.emoji && raw.emoji.trim()) {
      try {
        builder.setEmoji(raw.emoji.trim());
      } catch {
        // Ignore invalid emoji token
      }
    }

    if (currentRow.components.length >= 5) {
      rows.push(currentRow);
      currentRow = new ActionRowBuilder<ButtonBuilder>();
    }
    currentRow.addComponents(builder);
  }

  if (currentRow.components.length > 0) {
    rows.push(currentRow);
  }
  if (storedButtons.length === 0) {
    return { ok: false, error: 'لم يتم توفير أي أزرار صالحة للوحة.' };
  }

  const colorInt =
    params.colorHex && /^#?[0-9a-fA-F]{6}$/.test(params.colorHex)
      ? Number.parseInt(params.colorHex.replace('#', ''), 16)
      : 0x5865f2;

  const cleanDesc = formatStructuredLines(params.description || '', true).slice(0, 3800);
  const embed = new EmbedBuilder()
    .setColor(colorInt)
    .setTitle(params.title.slice(0, 240))
    .setDescription(cleanDesc || 'اضغط على الزر المناسب بالأسفل.')
    .setTimestamp();

  if (params.thumbnailUrl && /^https?:\/\//i.test(params.thumbnailUrl.trim())) {
    embed.setThumbnail(params.thumbnailUrl.trim());
  }
  if (params.imageUrl && /^https?:\/\//i.test(params.imageUrl.trim())) {
    embed.setImage(params.imageUrl.trim());
  }

  const sent = await ch.send({ embeds: [embed], components: rows });

  db.prepare(
    `INSERT INTO discord_button_panels (id, guild_id, channel_id, message_id, title, description, buttons_json, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    panelId,
    params.guild.id,
    ch.id,
    sent.id,
    params.title.slice(0, 240),
    params.description.slice(0, 3800),
    JSON.stringify(storedButtons),
    params.createdBy
  );

  recordBotAction(
    params.guild.id,
    'button_panel',
    `أنشأت لوحة أزرار "${params.title}" في <#${ch.id}> (${storedButtons.length} زر)`,
    { panelId, messageId: sent.id, channelId: ch.id }
  );

  return { ok: true, panelId, messageId: sent.id, buttonCount: storedButtons.length };
}

export async function handleCustomButtonPanelInteraction(
  interaction: ButtonInteraction
): Promise<boolean> {
  if (!interaction.customId.startsWith('sv_panel:')) return false;
  if (!interaction.guild) {
    await interaction.reply({ content: 'هذا الزر يعمل داخل السيرفر فقط.', ephemeral: true }).catch(() => {});
    return true;
  }

  const [, panelId, btnId] = interaction.customId.split(':');
  const row = db
    .prepare('SELECT id, buttons_json FROM discord_button_panels WHERE id = ? AND guild_id = ?')
    .get(panelId, interaction.guild.id) as { id: string; buttons_json: string } | undefined;

  if (!row) {
    await interaction.reply({ content: '⚠️ هذه اللوحة لم تعد موجودة أو انتهت صلاحيتها.', ephemeral: true }).catch(() => {});
    return true;
  }

  let buttons: CustomPanelButtonSpec[] = [];
  try {
    buttons = JSON.parse(row.buttons_json) as CustomPanelButtonSpec[];
  } catch {
    buttons = [];
  }
  const spec = buttons.find((b) => b.id === btnId);
  if (!spec) {
    await interaction.reply({ content: '⚠️ لم أجد إعداد هذا الزر.', ephemeral: true }).catch(() => {});
    return true;
  }

  if (spec.kind === 'reply') {
    await interaction
      .reply({ content: spec.replyText || 'تم!', ephemeral: true })
      .catch(() => {});
    return true;
  }

  if (spec.kind === 'role' && spec.roleId) {
    await interaction.deferReply({ ephemeral: true }).catch(() => {});
    const member =
      interaction.guild.members.cache.get(interaction.user.id) ??
      (await interaction.guild.members.fetch(interaction.user.id).catch(() => null));
    const role =
      interaction.guild.roles.cache.get(spec.roleId) ??
      (await interaction.guild.roles.fetch(spec.roleId).catch(() => null));
    if (!member || !role) {
      await interaction.editReply('⚠️ تعذر العثور على الرتبة أو العضو.').catch(() => {});
      return true;
    }

    const me = interaction.guild.members.me;
    if (!me?.permissions.has(PermissionFlagsBits.ManageRoles) || me.roles.highest.position <= role.position) {
      await interaction
        .editReply('⚠️ البوت يحتاج صلاحية Manage Roles وأن تكون رتبته أعلى من هذه الرتبة.')
        .catch(() => {});
      return true;
    }

    const hasRole = member.roles.cache.has(role.id);
    try {
      if (hasRole) {
        await member.roles.remove(role, `Button panel ${panelId}`);
        recordBotAction(
          interaction.guild.id,
          'button_role',
          `أزلت رتبة ${role.name} من ${member.user.tag} عبر زر`,
          { userId: member.id, roleId: role.id }
        );
        await interaction.editReply(`🔕 تم إزالة رتبة **${role.name}** من حسابك.`).catch(() => {});
      } else {
        await member.roles.add(role, `Button panel ${panelId}`);
        recordBotAction(
          interaction.guild.id,
          'button_role',
          `منحت رتبة ${role.name} للعضو ${member.user.tag} عبر زر`,
          { userId: member.id, roleId: role.id }
        );
        await interaction.editReply(`✅ تم منحك رتبة **${role.name}** بنجاح!`).catch(() => {});
      }
    } catch {
      await interaction.editReply('⚠️ تعذر تعديل الرتبة، تحقق من صلاحيات البوت.').catch(() => {});
    }
    return true;
  }

  return false;
}

// ── 4. YouTuber Channels & Timestamped Video Summaries ─────────────────────

async function resolveYouTubeChannelId(
  input: string
): Promise<{ channelId: string; displayName: string } | null> {
  const raw = input.trim();
  if (/^UC[A-Za-z0-9_-]{20,28}$/.test(raw)) {
    return { channelId: raw, displayName: raw };
  }

  let fetchUrl = '';
  const chMatch = raw.match(/youtube\.com\/channel\/(UC[A-Za-z0-9_-]{20,28})/i);
  if (chMatch) {
    return { channelId: chMatch[1], displayName: chMatch[1] };
  }

  if (raw.startsWith('@')) {
    fetchUrl = `https://www.youtube.com/${encodeURIComponent(raw)}`;
  } else if (isSafeHttpUrl(raw)) {
    const parsed = new URL(raw);
    if (!/(^|\.)youtube\.com$/i.test(parsed.hostname)) return null;
    fetchUrl = raw;
  } else {
    fetchUrl = `https://www.youtube.com/@${encodeURIComponent(raw.replace(/\s+/g, ''))}`;
  }

  try {
    const res = await fetch(fetchUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; StarViceBot/1.0)' },
    });
    if (!res.ok) return null;
    const html = await res.text();
    const idMatch =
      html.match(/<meta\s+itemprop="identifier"\s+content="(UC[A-Za-z0-9_-]{20,28})"/i) ||
      html.match(/"channelId":"(UC[A-Za-z0-9_-]{20,28})"/i) ||
      html.match(/youtube\.com\/channel\/(UC[A-Za-z0-9_-]{20,28})/i);
    if (!idMatch) return null;
    const titleMatch =
      html.match(/<meta\s+property="og:title"\s+content="([^"]+)"/i) ||
      html.match(/<title>([^<]+?)(?:\s*-\s*YouTube)?<\/title>/i);
    return {
      channelId: idMatch[1],
      displayName: (titleMatch?.[1] || raw).replace(/&amp;/g, '&').trim().slice(0, 80),
    };
  } catch {
    return null;
  }
}

export async function registerYouTubeChannel(
  guildId: string,
  channelInput: string,
  addedBy: string,
  alias?: string
): Promise<{ ok: boolean; channelId?: string; displayName?: string; error?: string }> {
  const resolved = await resolveYouTubeChannelId(channelInput);
  if (!resolved) {
    return { ok: false, error: 'تعذر العثور على معرف قناة يوتيوب. أرسل رابط القناة أو @handle أو معرف UC...' };
  }
  const displayName = (alias?.trim() || resolved.displayName).slice(0, 80);
  db.prepare(
    `INSERT INTO youtube_channels (guild_id, channel_id, handle_or_url, display_name, added_by)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(guild_id, channel_id) DO UPDATE SET display_name = excluded.display_name, handle_or_url = excluded.handle_or_url`
  ).run(guildId, resolved.channelId, channelInput.trim().slice(0, 200), displayName, addedBy);

  recordBotAction(guildId, 'youtube_add', `أضفت قناة يوتيوب "${displayName}"`, {
    channelId: resolved.channelId,
  });

  return { ok: true, channelId: resolved.channelId, displayName };
}

export function listYouTubeChannels(guildId: string): Array<{
  channel_id: string;
  display_name: string;
  handle_or_url: string;
}> {
  return db
    .prepare(
      'SELECT channel_id, display_name, handle_or_url FROM youtube_channels WHERE guild_id = ? ORDER BY id DESC'
    )
    .all(guildId) as Array<{ channel_id: string; display_name: string; handle_or_url: string }>;
}

export function removeYouTubeChannel(guildId: string, target: string): boolean {
  const needle = target.trim().toLowerCase();
  const rows = listYouTubeChannels(guildId);
  const found = rows.find(
    (r) =>
      r.channel_id.toLowerCase() === needle ||
      r.display_name.toLowerCase().includes(needle) ||
      r.handle_or_url.toLowerCase().includes(needle)
  );
  if (!found) return false;
  db.prepare('DELETE FROM youtube_channels WHERE guild_id = ? AND channel_id = ?').run(
    guildId,
    found.channel_id
  );
  return true;
}

export async function fetchLatestYouTubeVideos(
  channelId: string,
  count = 3
): Promise<Array<{ videoId: string; title: string; url: string; publishedAt: string; description: string }>> {
  const rssUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`;
  const res = await fetch(rssUrl, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!res.ok) return [];
  const xml = await res.text();
  const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) || [];
  const out: Array<{ videoId: string; title: string; url: string; publishedAt: string; description: string }> = [];
  for (const entry of entries.slice(0, count)) {
    const vid = entry.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1] || '';
    const title = (entry.match(/<title>([^<]+)<\/title>/)?.[1] || '')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'");
    const publishedAt = entry.match(/<published>([^<]+)<\/published>/)?.[1] || '';
    const description = (entry.match(/<media:description>([\s\S]*?)<\/media:description>/)?.[1] || '')
      .replace(/&amp;/g, '&')
      .slice(0, 1200);
    if (vid) {
      out.push({
        videoId: vid,
        title,
        url: `https://www.youtube.com/watch?v=${vid}`,
        publishedAt,
        description,
      });
    }
  }
  return out;
}

function extractYouTubeVideoId(raw: string): string | null {
  const m = raw.match(/(?:v=|youtu\.be\/|shorts\/|embed\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : null;
}

export async function summarizeYouTubeVideoWithTimestamps(params: {
  guildId: string;
  channelHint?: string;
  videoUrl?: string;
  question?: string;
}): Promise<{ ok: boolean; videoTitle?: string; videoUrl?: string; summary?: string; error?: string }> {
  let targetVideo: { videoId: string; title: string; url: string; description: string } | null = null;

  const rawInput = (params.videoUrl || params.channelHint || '').trim();
  const extractedId = rawInput ? extractYouTubeVideoId(rawInput) : null;

  if (extractedId) {
    let resolvedTitle = 'فيديو يوتيوب';
    try {
      const oembedRes = await fetch(
        `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${extractedId}&format=json`
      );
      if (oembedRes.ok) {
        const odata = (await oembedRes.json()) as { title?: string };
        if (odata.title) resolvedTitle = odata.title;
      }
    } catch {
      // non-fatal
    }
    targetVideo = {
      videoId: extractedId,
      title: resolvedTitle,
      url: `https://www.youtube.com/watch?v=${extractedId}`,
      description: '',
    };
  } else if (rawInput) {
    // If user provided a title, search term, or topic (e.g. "GTA 6 news", "شرح قصة ردد", etc.)
    const found = await searchPreciseYouTubeVideo(rawInput, true);
    if (found) {
      targetVideo = {
        videoId: found.videoId,
        title: found.title,
        url: found.url,
        description: '',
      };
    }
  }

  if (!targetVideo) {
    const saved = listYouTubeChannels(params.guildId);
    if (saved.length === 0) {
      return {
        ok: false,
        error: 'أرسل رابط أو اسم أي فيديو يوتيوب لتلخيصه (أو أضف قناة يوتيوب أولاً عبر: أضف قناة يوتيوب @اسم_القناة).',
      };
    }
    const hint = (params.channelHint || '').toLowerCase();
    const chosen =
      (hint
        ? saved.find((c) => c.display_name.toLowerCase().includes(hint) || c.handle_or_url.toLowerCase().includes(hint))
        : null) || saved[0];

    const videos = await fetchLatestYouTubeVideos(chosen.channel_id, 1);
    if (!videos.length) {
      return { ok: false, error: `تعذر جلب آخر فيديو من قناة ${chosen.display_name}.` };
    }
    targetVideo = {
      videoId: videos[0].videoId,
      title: videos[0].title,
      url: videos[0].url,
      description: videos[0].description,
    };
  }

  const ai = getGemini();
  if (!ai) {
    return { ok: false, error: 'GEMINI_API_KEY غير مضبوط.' };
  }

  const prompt =
    `قم بتلخيص فيديو يوتيوب التالي بالعربية بأسلوب كلام بشري متماسك ومترابط جداً، ` +
    `واربط الأفكار والجمل ببعضها بسلاسة وبلاغة.\n` +
    `استخرج الأفكار الرئيسية، التفاصيل، وروابط الوقت (Timestamps) القابلة للنقر بصيغة تمنع ظهور إمبد الفيديو في ديسكورد: ` +
    `[MM:SS](<https://www.youtube.com/watch?v=${targetVideo.videoId}&t=SECONDSs>).\n` +
    `عنوان الفيديو: ${targetVideo.title}\n` +
    `رابط الفيديو: <${targetVideo.url}>\n` +
    (targetVideo.description ? `وصف الفيديو:\n${targetVideo.description}\n` : '') +
    (params.question ? `سؤال المستخدم تحديداً: ${params.question}\n` : '') +
    `مهم جداً: احرص على سلاسة الربط بين الجمل والفقرات، وأي رابط تضعه ضعه داخل أقواس < > في الماركداون لمنع ظهور إمبد الفيديو الضخم في ديسكورد.`;

  try {
    const res = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      tools: [{ type: 'google_search' }, { type: 'url_context' }],
      store: false,
    });
    const summary = (res.output_text || '').trim();
    if (!summary) {
      return { ok: false, error: 'لم أتمكن من تلخيص الفيديو حالياً.' };
    }
    recordBotAction(params.guildId, 'youtube_summary', `لخصت فيديو يوتيوب: ${targetVideo.title}`, {
      url: targetVideo.url,
    });
    return { ok: true, videoTitle: targetVideo.title, videoUrl: targetVideo.url, summary };
  } catch {
    const fallbackRes = await runUnifiedAi({
      startGeminiModel: 'gemini-3.5-flash-lite',
      thinking_level: 'low',
      input: prompt,
    });
    const summary = (fallbackRes.output_text || '').trim();
    return {
      ok: Boolean(summary),
      videoTitle: targetVideo.title,
      videoUrl: targetVideo.url,
      summary: summary || 'تعذر تلخيص الفيديو حالياً.',
    };
  }
}

// ── 5. Google Maps Grounding + Live Weather ────────────────────────────────

export async function lookupGoogleMaps(
  query: string,
  locationHint?: string
): Promise<{ ok: boolean; answer: string; places?: Array<{ title: string; uri: string; address?: string; rating?: number }> }> {
  const cleanQuery = locationHint ? `${query} ${locationHint}`.trim() : query.trim();
  const mapsApiKey = process.env.VITE_GOOGLE_MAPS_API_KEY?.trim();

  // 1. Primary: Live Google Places API (New) REST server-side proxy using AI Studio's provisioned key
  if (mapsApiKey) {
    try {
      const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': mapsApiKey,
          'X-Goog-FieldMask':
            'places.displayName,places.formattedAddress,places.rating,places.userRatingCount,places.googleMapsUri,places.currentOpeningHours.openNow',
        },
        body: JSON.stringify({
          textQuery: cleanQuery,
          languageCode: 'ar',
          maxResultCount: 5,
        }),
        signal: AbortSignal.timeout(7_000),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          places?: Array<{
            displayName?: { text?: string };
            formattedAddress?: string;
            rating?: number;
            userRatingCount?: number;
            googleMapsUri?: string;
            currentOpeningHours?: { openNow?: boolean };
          }>;
        };
        const items = data.places || [];
        if (items.length > 0) {
          const lines = items.map((p, i) => {
            const name = p.displayName?.text || 'مكان';
            const rating = typeof p.rating === 'number' ? ` ⭐ ${p.rating.toFixed(1)}` : '';
            const open =
              typeof p.currentOpeningHours?.openNow === 'boolean'
                ? p.currentOpeningHours.openNow
                  ? ' · مفتوح الآن'
                  : ' · مغلق حالياً'
                : '';
            const addr = p.formattedAddress ? `\n  ${p.formattedAddress}` : '';
            const link = p.googleMapsUri ? ` — [خرائط جوجل](${p.googleMapsUri})` : '';
            return `${i + 1}. **${name}**${rating}${open}${link}${addr}`;
          });
          return {
            ok: true,
            answer: `📍 **نتائج خرائط جوجل لـ "${query}":**\n${lines.join('\n')}`,
            places: items
              .filter((p) => Boolean(p.googleMapsUri))
              .map((p) => ({
                title: p.displayName?.text || 'مكان',
                uri: p.googleMapsUri!,
                address: p.formattedAddress,
                rating: p.rating,
              })),
          };
        }
      }
    } catch {
      // Fall through to Gemini Maps grounding below
    }
  }

  // 2. Fallback: Grounding with Google Maps in Gemini API
  const ai = getGemini();
  const fullPrompt = locationHint
    ? `استخدم خرائط جوجل للإجابة بالعربية باختصار ووضوح مع روابط الخرائط والتقييمات والعنوان إن وجدت: ${query} (الموقع القريب: ${locationHint})`
    : `استخدم خرائط جوجل للإجابة بالعربية باختصار ووضوح مع روابط الخرائط والتقييمات والعنوان إن وجدت: ${query}`;

  if (ai) {
    try {
      const res = await ai.interactions.create({
        model: 'gemini-helium',
        input: fullPrompt,
        tools: [{ type: 'google_maps' }],
        store: false,
      });
      const text = (res.output_text || '').trim();
      if (text) return { ok: true, answer: text };
    } catch {
      try {
        const res = await ai.interactions.create({
          model: 'gemini-helium',
          input: `${fullPrompt} (أرفق رابط Google Maps لكل مكان)`,
          tools: [{ type: 'google_search' }],
          store: false,
        });
        const text = (res.output_text || '').trim();
        if (text) return { ok: true, answer: text };
      } catch {
        // continue
      }
    }
  }

  return {
    ok: false,
    answer: 'تعذر البحث عبر خرائط جوجل حالياً، تحقق من توفر المفتاح أو الحصة وأعد المحاولة.',
  };
}

const WEATHER_CODE_AR: Record<number, string> = {
  0: 'صافي ☀️',
  1: 'غائم جزئياً خفيف 🌤️',
  2: 'غائم جزئياً ⛅',
  3: 'غائم ☁️',
  45: 'ضباب 🌫️',
  48: 'ضباب متجمد 🌫️',
  51: 'رذاذ خفيف 🌦️',
  53: 'رذاذ متوسط 🌦️',
  61: 'مطر خفيف 🌧️',
  63: 'مطر متوسط 🌧️',
  65: 'مطر غزير 🌧️',
  71: 'ثلج خفيف ❄️',
  73: 'ثلج متوسط ❄️',
  80: 'زخات مطر 🌦️',
  95: 'عاصفة رعدية ⛈️',
};

export async function lookupLiveWeather(city: string): Promise<{ ok: boolean; report: string }> {
  const cleanCity = city.trim();
  if (!cleanCity) return { ok: false, report: 'يرجى تحديد اسم المدينة.' };
  try {
    const geoRes = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cleanCity)}&count=1&language=ar&format=json`
    );
    if (!geoRes.ok) return { ok: false, report: 'تعذر الوصول لخدمة الطقس حالياً.' };
    const geoData = (await geoRes.json()) as {
      results?: Array<{ name: string; country?: string; latitude: number; longitude: number }>;
    };
    const place = geoData.results?.[0];
    if (!place) return { ok: false, report: `لم أجد مدينة باسم "${cleanCity}".` };

    const wxRes = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=3`
    );
    if (!wxRes.ok) return { ok: false, report: 'تعذر جلب توقعات الطقس.' };
    const wx = (await wxRes.json()) as {
      current?: {
        temperature_2m: number;
        apparent_temperature: number;
        relative_humidity_2m: number;
        wind_speed_10m: number;
        weather_code: number;
      };
      daily?: {
        time: string[];
        temperature_2m_max: number[];
        temperature_2m_min: number[];
        weather_code: number[];
      };
    };
    const c = wx.current;
    if (!c) return { ok: false, report: 'لا تتوفر قراءة طقس حالية لهذه المدينة.' };

    const cond = WEATHER_CODE_AR[c.weather_code] || 'متقلب';
    const lines = [
      `🌡️ **الطقس في ${place.name}${place.country ? ` (${place.country})` : ''}:** ${cond}`,
      `• الحرارة: **${Math.round(c.temperature_2m)}°C** (الإحساس: ${Math.round(c.apparent_temperature)}°C)`,
      `• الرطوبة: **${Math.round(c.relative_humidity_2m)}%** | الرياح: **${Math.round(c.wind_speed_10m)} كم/س**`,
    ];
    if (wx.daily?.time?.length) {
      const forecast = wx.daily.time
        .map((d, i) => `${d}: ${Math.round(wx.daily!.temperature_2m_min[i])}° / ${Math.round(wx.daily!.temperature_2m_max[i])}°`)
        .join(' • ');
      lines.push(`• التوقعات: ${forecast}`);
    }
    return { ok: true, report: lines.join('\n') };
  } catch {
    return { ok: false, report: 'حدث خطأ أثناء جلب الطقس من الويب.' };
  }
}

// ── 6. Self-Learning Research & Skill Vault ────────────────────────────────

export async function researchAndLearnSkill(params: {
  guildId: string;
  goal: string;
  createdBy: string;
}): Promise<{ ok: boolean; skillId?: number; title?: string; recipe?: string; error?: string }> {
  const ai = getGemini();
  if (!ai) return { ok: false, error: 'GEMINI_API_KEY غير مضبوط للبحث والتعلم.' };

  try {
    const res = await ai.interactions.create({
      model: 'gemini-helium',
      input:
        `ابحث في الويب عن أحدث طريقة عملية لتنفيذ هذه المهمة في ديسكورد وتعلم خطواتها، ثم اكتب وصفة عمل مختصرة ومنظمة بالعربية (حتى 6 خطوات قابلة للتنفيذ بأدوات ديسكورد):\n` +
        `المهمة: ${params.goal}`,
      tools: [{ type: 'google_search' }],
      store: false,
    });
    const recipe = (res.output_text || '').trim().slice(0, 1800);
    if (!recipe) return { ok: false, error: 'لم أجد شرحاً واضحاً لتعلم هذه المهمة.' };

    const title = params.goal.slice(0, 80);
    const info = db
      .prepare(
        'INSERT INTO learned_skills (guild_id, title, topic, recipe, created_by) VALUES (?, ?, ?, ?, ?)'
      )
      .run(params.guildId, title, params.goal.slice(0, 200), recipe, params.createdBy);

    recordBotAction(params.guildId, 'self_learn', `تعلّمت وحفظت مهارة جديدة: ${title}`, {
      skillId: info.lastInsertRowid,
    });

    return { ok: true, skillId: Number(info.lastInsertRowid), title, recipe };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'فشل البحث والتعلم.' };
  }
}

export function getLearnedSkillsPrompt(guildId: string, limit = 8): string {
  try {
    const rows = db
      .prepare(
        'SELECT title, recipe FROM learned_skills WHERE guild_id = ? ORDER BY id DESC LIMIT ?'
      )
      .all(guildId, limit) as Array<{ title: string; recipe: string }>;
    if (!rows.length) return '';
    return (
      '\nLearnedSelfSkills (recipes you researched and saved — reuse them automatically!):\n' +
      rows.map((r) => `• ${r.title}: ${r.recipe.replace(/\s+/g, ' ').slice(0, 260)}`).join('\n')
    );
  } catch {
    return '';
  }
}

// ── 7. Conditional Voice Rejoin Triggers (Zero-API listener) ───────────────

export interface VoiceRejoinTriggerRow {
  id: number;
  guild_id: string;
  voice_channel_id: string;
  watch_channel_id: string;
  keyword: string;
  require_here_mention: number;
  author_id: string;
  created_by: string;
}

export function setVoiceRejoinTrigger(params: {
  guildId: string;
  voiceChannelId: string;
  watchChannelId?: string;
  keyword?: string;
  requireHereMention?: boolean;
  authorId?: string;
  createdBy: string;
}): number {
  const info = db
    .prepare(
      `INSERT INTO voice_rejoin_triggers
       (guild_id, voice_channel_id, watch_channel_id, keyword, require_here_mention, author_id, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      params.guildId,
      params.voiceChannelId,
      (params.watchChannelId || '').trim(),
      (params.keyword || '').trim().slice(0, 100),
      params.requireHereMention ? 1 : 0,
      (params.authorId || '').trim(),
      params.createdBy
    );

  recordBotAction(
    params.guildId,
    'voice_trigger',
    `حفظت شرط عودة للروم الصوتي <#${params.voiceChannelId}>: ${
      params.requireHereMention ? '@here' : params.keyword || 'رسالة جديدة'
    }`,
    { voiceChannelId: params.voiceChannelId, watchChannelId: params.watchChannelId || null }
  );

  return Number(info.lastInsertRowid);
}

export function matchAndConsumeVoiceRejoinTriggers(params: {
  guildId: string;
  channelId: string;
  authorId: string;
  content: string;
  mentionsEveryone: boolean;
}): VoiceRejoinTriggerRow[] {
  const rows = db
    .prepare('SELECT * FROM voice_rejoin_triggers WHERE guild_id = ?')
    .all(params.guildId) as VoiceRejoinTriggerRow[];
  if (!rows.length) return [];

  const text = params.content.trim();
  const textLower = text.toLowerCase();
  const matched: VoiceRejoinTriggerRow[] = [];

  for (const row of rows) {
    if (row.watch_channel_id && row.watch_channel_id !== params.channelId) continue;
    if (row.author_id && row.author_id !== params.authorId) continue;

    let ok = false;
    if (row.require_here_mention) {
      ok = params.mentionsEveryone || /@here\b|@everyone\b/i.test(text);
    }
    if (!ok && row.keyword) {
      const kw = row.keyword.toLowerCase();
      if (kw === '.' || kw === 'نقطة' || kw === 'نقطه') {
        ok = text === '.' || text === '۔' || text === '•' || /^نقط[ةه]$/i.test(text);
      } else {
        ok = textLower.includes(kw);
      }
    }
    if (!ok && !row.require_here_mention && !row.keyword) {
      ok = true;
    }

    if (ok) {
      matched.push(row);
      db.prepare('DELETE FROM voice_rejoin_triggers WHERE id = ?').run(row.id);
    }
  }

  return matched;
}

// ── 8. Encrypted Personal 2FA (TOTP) Vault — Strictly Owner-Only & DM-Only ─

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function decodeBase32(input: string): Buffer | null {
  const clean = input.toUpperCase().replace(/[^A-Z2-7]/g, '');
  if (clean.length < 8) return null;
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (let i = 0; i < clean.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) return null;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return bytes.length > 0 ? Buffer.from(bytes) : null;
}

export function generateTotpCode(secretBase32: string, stepSeconds = 30, digits = 6): {
  code: string;
  secondsRemaining: number;
} | null {
  const key = decodeBase32(secretBase32);
  if (!key) return null;

  const epochSec = Math.floor(Date.now() / 1000);
  const counter = Math.floor(epochSec / stepSeconds);
  const secondsRemaining = stepSeconds - (epochSec % stepSeconds);

  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  buf.writeUInt32BE(counter >>> 0, 4);

  const hmac = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const mod = 10 ** digits;
  const code = String(binary % mod).padStart(digits, '0');
  return { code, secondsRemaining };
}

function getTotpSalt(ownerDiscordId: string): string {
  return `starvice-2fa-vault:${ownerDiscordId}`;
}

export function saveUserTotpSecret(
  ownerDiscordId: string,
  label: string,
  rawSecretOrOtpAuthUri: string
): { ok: boolean; label?: string; error?: string } {
  const cleanLabel = label.trim().slice(0, 60);
  if (!cleanLabel) return { ok: false, error: 'يرجى تحديد اسم الخدمة (مثل: Google، Discord، Instagram).' };

  let secret = rawSecretOrOtpAuthUri.trim();
  if (secret.toLowerCase().startsWith('otpauth://')) {
    try {
      const parsed = new URL(secret);
      secret = parsed.searchParams.get('secret') || '';
    } catch {
      return { ok: false, error: 'رابط otpauth:// غير صالح.' };
    }
  }
  const normalized = secret.toUpperCase().replace(/[\s-]+/g, '');
  if (!decodeBase32(normalized)) {
    return { ok: false, error: 'مفتاح 2FA (Base32 Secret) غير صالح.' };
  }

  const encrypted = encryptVaultText(normalized, getTotpSalt(ownerDiscordId));
  db.prepare(
    `INSERT INTO user_totp_vault (owner_discord_id, label, encrypted_secret)
     VALUES (?, ?, ?)
     ON CONFLICT(owner_discord_id, label) DO UPDATE SET encrypted_secret = excluded.encrypted_secret`
  ).run(ownerDiscordId, cleanLabel, encrypted);

  return { ok: true, label: cleanLabel };
}

export function listUserTotpLabels(ownerDiscordId: string): string[] {
  const rows = db
    .prepare('SELECT label FROM user_totp_vault WHERE owner_discord_id = ? ORDER BY label ASC')
    .all(ownerDiscordId) as Array<{ label: string }>;
  return rows.map((r) => r.label);
}

export function removeUserTotpSecret(ownerDiscordId: string, label: string): boolean {
  const res = db
    .prepare('DELETE FROM user_totp_vault WHERE owner_discord_id = ? AND LOWER(label) = LOWER(?)')
    .run(ownerDiscordId, label.trim());
  return res.changes > 0;
}

export function getUserTotpCodesForOwner(
  ownerDiscordId: string,
  labelQuery?: string
): Array<{ label: string; code: string; secondsRemaining: number }> {
  const rows = db
    .prepare('SELECT label, encrypted_secret FROM user_totp_vault WHERE owner_discord_id = ? ORDER BY label ASC')
    .all(ownerDiscordId) as Array<{ label: string; encrypted_secret: string }>;

  const needle = (labelQuery || '').trim().toLowerCase();
  const filtered = needle
    ? rows.filter((r) => r.label.toLowerCase().includes(needle))
    : rows;

  const out: Array<{ label: string; code: string; secondsRemaining: number }> = [];
  for (const row of filtered) {
    const plain = decryptVaultText(row.encrypted_secret, getTotpSalt(ownerDiscordId));
    if (!plain) continue;
    const generated = generateTotpCode(plain);
    if (generated) {
      out.push({ label: row.label, code: generated.code, secondsRemaining: generated.secondsRemaining });
    }
  }
  return out;
}
