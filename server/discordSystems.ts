import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  type Guild,
  type GuildMember,
  type Message,
  PermissionFlagsBits,
  type TextBasedChannel,
} from 'discord.js';
import { db } from './db.ts';
import { resolveEmojiForReact } from './discordEmojis.ts';
import { formatStructuredLines } from './discordHumanStyle.ts';
import { getOrCreateUserPersona } from './discordPersona.ts';
import { recordBotAction } from './discordSuperFeatures.ts';

function parseSysColorHex(input?: string | null, fallback = 0x0ea5e9): number {
  const clean = (input || '').trim().replace(/^#/, '');
  if (/^[0-9a-f]{6}$/i.test(clean)) return parseInt(clean, 16);
  return fallback;
}

export interface LevelRewardRole {
  level: number;
  roleId: string;
  roleName: string;
}

export interface GuildSettingsRow {
  guild_id: string;
  welcome_enabled: number;
  welcome_channel_id: string;
  welcome_message: string;
  welcome_embed: number;
  welcome_image_url: string;
  welcome_delivery: 'channel' | 'dm' | 'both';
  welcome_mention_user: number;
  welcome_mention_auto_delete: number;
  welcome_mention_delete_delay_sec: number;
  ticket_category_id: string;
  ticket_support_role_id: string;
  ticket_panel_channel_id: string;
  ticket_log_channel_id: string;
  ticket_counter: number;
  level_enabled: number;
  level_mode: 'fixed' | 'dynamic';
  level_base_xp: number;
  level_announce_channel_id: string;
  level_reward_roles_json: string;
  bot_nickname: string;
  server_profile_bio: string;
  server_tone: string;
  server_instructions: string;
  server_accent_color: string;
  mod_enabled: number;
  mod_profanity_enabled: number;
  mod_anti_spam_enabled: number;
  mod_anti_links_enabled: number;
  mod_mute_minutes: number;
  mod_max_warnings: number;
  mod_custom_bad_words: string;
  mod_log_channel_id: string;
  ticket_ai_admin_enabled: number;
  message_log_channel_id: string;
  welcome_thumbnail_url: string;
  ticket_panel_message_id: string;
  ticket_panel_title: string;
  ticket_panel_description: string;
  ticket_panel_color: string;
  ticket_panel_thumbnail_url: string;
  ticket_panel_image_url: string;
  ticket_welcome_thumbnail_url: string;
  ticket_welcome_image_url: string;
  ticket_welcome_title: string;
  ticket_welcome_description: string;
  updated_at: string;
}

export interface AutoReplyRow {
  id: number;
  guild_id: string;
  trigger_text: string;
  match_type: 'contains' | 'exact' | 'regex';
  response_text: string;
  image_url: string;
  reaction_emoji: string;
  use_embed: number;
  embed_title: string;
  embed_color: string;
  created_by: string;
  created_at: string;
}

export function getGuildSettings(guildId: string): GuildSettingsRow {
  const existing = db
    .prepare('SELECT * FROM discord_guild_settings WHERE guild_id = ?')
    .get(guildId) as GuildSettingsRow | undefined;
  if (existing) return existing;

  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO discord_guild_settings (guild_id, updated_at) VALUES (?, ?)`
  ).run(guildId, now);
  return db
    .prepare('SELECT * FROM discord_guild_settings WHERE guild_id = ?')
    .get(guildId) as GuildSettingsRow;
}

export function updateGuildSettings(
  guildId: string,
  patch: Partial<{
    welcome_enabled: number;
    welcome_channel_id: string;
    welcome_message: string;
    welcome_embed: number;
    welcome_image_url: string;
    welcome_delivery: 'channel' | 'dm' | 'both';
    welcome_mention_user: number;
    welcome_mention_auto_delete: number;
    welcome_mention_delete_delay_sec: number;
    ticket_category_id: string;
    ticket_support_role_id: string;
    ticket_panel_channel_id: string;
    ticket_log_channel_id: string;
    level_enabled: number;
    level_mode: 'fixed' | 'dynamic';
    level_base_xp: number;
    level_announce_channel_id: string;
    level_reward_roles_json: string;
    bot_nickname: string;
    server_profile_bio: string;
    server_tone: string;
    server_instructions: string;
    server_accent_color: string;
    mod_enabled: number;
    mod_profanity_enabled: number;
    mod_anti_spam_enabled: number;
    mod_anti_links_enabled: number;
    mod_mute_minutes: number;
    mod_max_warnings: number;
    mod_custom_bad_words: string;
    mod_log_channel_id: string;
    ticket_ai_admin_enabled: number;
    message_log_channel_id: string;
    welcome_thumbnail_url: string;
    ticket_panel_message_id: string;
    ticket_panel_title: string;
    ticket_panel_description: string;
    ticket_panel_color: string;
    ticket_panel_thumbnail_url: string;
    ticket_panel_image_url: string;
    ticket_welcome_thumbnail_url: string;
    ticket_welcome_image_url: string;
    ticket_welcome_title: string;
    ticket_welcome_description: string;
  }>
): GuildSettingsRow {
  const current = getGuildSettings(guildId);
  const now = new Date().toISOString();
  const nextDelivery =
    patch.welcome_delivery === 'dm' || patch.welcome_delivery === 'both' || patch.welcome_delivery === 'channel'
      ? patch.welcome_delivery
      : current.welcome_delivery || 'channel';

  const nextColor =
    typeof patch.server_accent_color === 'string' && /^#[0-9a-f]{6}$/i.test(patch.server_accent_color.trim())
      ? patch.server_accent_color.trim()
      : current.server_accent_color || '#8B5CF6';

  db.prepare(
    `UPDATE discord_guild_settings SET
       welcome_enabled = ?,
       welcome_channel_id = ?,
       welcome_message = ?,
       welcome_embed = ?,
       welcome_image_url = ?,
       welcome_delivery = ?,
       welcome_mention_user = ?,
       ticket_category_id = ?,
       ticket_support_role_id = ?,
       ticket_panel_channel_id = ?,
       ticket_log_channel_id = ?,
       level_enabled = ?,
       level_mode = ?,
       level_base_xp = ?,
       level_announce_channel_id = ?,
       level_reward_roles_json = ?,
       bot_nickname = ?,
       server_profile_bio = ?,
       server_tone = ?,
       server_instructions = ?,
       server_accent_color = ?,
       mod_enabled = ?,
       mod_profanity_enabled = ?,
       mod_anti_spam_enabled = ?,
       mod_anti_links_enabled = ?,
       mod_mute_minutes = ?,
       mod_max_warnings = ?,
       mod_custom_bad_words = ?,
       mod_log_channel_id = ?,
       ticket_ai_admin_enabled = ?,
       message_log_channel_id = ?,
       welcome_thumbnail_url = ?,
       ticket_panel_message_id = ?,
       ticket_panel_title = ?,
       ticket_panel_description = ?,
       ticket_panel_color = ?,
       ticket_panel_thumbnail_url = ?,
       ticket_panel_image_url = ?,
       ticket_welcome_thumbnail_url = ?,
       ticket_welcome_image_url = ?,
       ticket_welcome_title = ?,
       ticket_welcome_description = ?,
       welcome_mention_auto_delete = ?,
       welcome_mention_delete_delay_sec = ?,
       updated_at = ?
     WHERE guild_id = ?`
  ).run(
    patch.welcome_enabled ?? current.welcome_enabled,
    patch.welcome_channel_id ?? current.welcome_channel_id,
    patch.welcome_message ?? current.welcome_message,
    patch.welcome_embed ?? current.welcome_embed,
    patch.welcome_image_url ?? current.welcome_image_url,
    nextDelivery,
    patch.welcome_mention_user ?? current.welcome_mention_user ?? 0,
    patch.ticket_category_id ?? current.ticket_category_id,
    patch.ticket_support_role_id ?? current.ticket_support_role_id,
    patch.ticket_panel_channel_id ?? current.ticket_panel_channel_id,
    patch.ticket_log_channel_id ?? current.ticket_log_channel_id,
    patch.level_enabled ?? current.level_enabled,
    patch.level_mode ?? current.level_mode,
    Math.max(25, Math.min(5000, Number(patch.level_base_xp ?? current.level_base_xp) || 100)),
    patch.level_announce_channel_id ?? current.level_announce_channel_id,
    patch.level_reward_roles_json ?? current.level_reward_roles_json,
    typeof patch.bot_nickname === 'string' ? patch.bot_nickname.trim().slice(0, 32) : current.bot_nickname || '',
    typeof patch.server_profile_bio === 'string'
      ? patch.server_profile_bio.trim().slice(0, 400)
      : current.server_profile_bio || '',
    typeof patch.server_tone === 'string' ? patch.server_tone.trim().slice(0, 160) : current.server_tone || '',
    typeof patch.server_instructions === 'string'
      ? patch.server_instructions.trim().slice(0, 800)
      : current.server_instructions || '',
    nextColor,
    patch.mod_enabled ?? current.mod_enabled ?? 0,
    patch.mod_profanity_enabled ?? current.mod_profanity_enabled ?? 0,
    patch.mod_anti_spam_enabled ?? current.mod_anti_spam_enabled ?? 0,
    patch.mod_anti_links_enabled ?? current.mod_anti_links_enabled ?? 0,
    Math.max(1, Math.min(1440, Number(patch.mod_mute_minutes ?? current.mod_mute_minutes) || 10)),
    Math.max(1, Math.min(10, Number(patch.mod_max_warnings ?? current.mod_max_warnings) || 2)),
    typeof patch.mod_custom_bad_words === 'string'
      ? patch.mod_custom_bad_words.trim().slice(0, 1000)
      : current.mod_custom_bad_words || '',
    patch.mod_log_channel_id ?? current.mod_log_channel_id ?? '',
    patch.ticket_ai_admin_enabled ?? current.ticket_ai_admin_enabled ?? 0,
    patch.message_log_channel_id ?? current.message_log_channel_id ?? '',
    patch.welcome_thumbnail_url ?? current.welcome_thumbnail_url ?? '',
    patch.ticket_panel_message_id ?? current.ticket_panel_message_id ?? '',
    patch.ticket_panel_title ?? current.ticket_panel_title ?? '',
    patch.ticket_panel_description ?? current.ticket_panel_description ?? '',
    patch.ticket_panel_color ?? current.ticket_panel_color ?? '#0ea5e9',
    patch.ticket_panel_thumbnail_url ?? current.ticket_panel_thumbnail_url ?? '',
    patch.ticket_panel_image_url ?? current.ticket_panel_image_url ?? '',
    patch.ticket_welcome_thumbnail_url ?? current.ticket_welcome_thumbnail_url ?? '',
    patch.ticket_welcome_image_url ?? current.ticket_welcome_image_url ?? '',
    patch.ticket_welcome_title ?? current.ticket_welcome_title ?? '',
    patch.ticket_welcome_description ?? current.ticket_welcome_description ?? '',
    patch.welcome_mention_auto_delete ?? current.welcome_mention_auto_delete ?? 0,
    patch.welcome_mention_delete_delay_sec ?? current.welcome_mention_delete_delay_sec ?? 5,
    now,
    guildId
  );
  return getGuildSettings(guildId);
}

export function isAiAdminActiveInChannel(guildId: string, channelId: string): boolean {
  const row = db
    .prepare(
      `SELECT ai_admin_active FROM discord_tickets
       WHERE guild_id = ? AND channel_id = ? AND status = 'open' LIMIT 1`
    )
    .get(guildId, channelId) as { ai_admin_active?: number } | undefined;
  if (!row) return false;
  if (row.ai_admin_active) return true;
  return Boolean(getGuildSettings(guildId).ticket_ai_admin_enabled);
}

export function setTicketAiAdminStatus(
  guildId: string,
  enabled: boolean,
  channelId?: string
): { guildLevel: boolean; channelUpdated: boolean } {
  updateGuildSettings(guildId, { ticket_ai_admin_enabled: enabled ? 1 : 0 });
  let channelUpdated = false;
  if (channelId) {
    const res = db
      .prepare(
        `UPDATE discord_tickets SET ai_admin_active = ?
         WHERE guild_id = ? AND channel_id = ? AND status = 'open'`
      )
      .run(enabled ? 1 : 0, guildId, channelId);
    channelUpdated = res.changes > 0;
  }
  return { guildLevel: enabled, channelUpdated };
}

// ==========================================
// 1. WELCOME SYSTEM
// ==========================================

export function formatWelcomeText(
  template: string,
  member: GuildMember,
  includeMentionPlaceholder = false
): string {
  const persona = getOrCreateUserPersona(
    member.user.id,
    member.user.username,
    member.displayName || member.user.globalName
  );
  const friendlyName = persona.preferredName || member.displayName || member.user.username;
  const mentionToken = `<@${member.user.id}>`;
  return template
    .replace(/\{mention\}/gi, includeMentionPlaceholder ? mentionToken : friendlyName)
    .replace(/\{user\}/gi, includeMentionPlaceholder ? mentionToken : friendlyName)
    .replace(/\{name\}/gi, friendlyName)
    .replace(/\{server\}/gi, member.guild.name)
    .replace(/\{count\}/gi, String(member.guild.memberCount));
}

export async function sendWelcomeMessage(member: GuildMember): Promise<boolean> {
  const settings = getGuildSettings(member.guild.id);
  if (!settings.welcome_enabled) return false;

  const delivery = settings.welcome_delivery || 'channel';
  const sendToChannel = delivery === 'channel' || delivery === 'both';
  const sendToDm = delivery === 'dm' || delivery === 'both';
  const shouldMention = Boolean(settings.welcome_mention_user);

  const persona = getOrCreateUserPersona(
    member.user.id,
    member.user.username,
    member.displayName || member.user.globalName
  );
  const avatarUrl = member.user.displayAvatarURL({ size: 256, extension: 'png' });
  const textForChannel = formatWelcomeText(settings.welcome_message, member, shouldMention);
  const textForDm = formatWelcomeText(settings.welcome_message, member, false);

  const buildPayload = (forDm: boolean) => {
    const bodyText = formatStructuredLines(forDm ? textForDm : textForChannel, true);
    const mentionHeader = !forDm && shouldMention ? `<@${member.user.id}>` : undefined;
    const allowedMentions = !forDm && shouldMention ? { users: [member.user.id] } : { parse: [] as const };

    if (settings.welcome_embed) {
      const thumbPref = (settings.welcome_thumbnail_url || '').trim();
      const eb = new EmbedBuilder()
        .setColor(parseSysColorHex(settings.server_accent_color, 0x8b5cf6))
        .setTitle(`🎉 مرحباً بك في ${member.guild.name}`)
        .setDescription(bodyText)
        .setFooter({
          text: `${persona.preferredName || member.displayName} • العضو رقم ${member.guild.memberCount}`,
        })
        .setTimestamp();
      if (thumbPref === 'none') {
        // Explicit no thumbnail
      } else if (/^https?:\/\//i.test(thumbPref)) {
        eb.setThumbnail(thumbPref);
      } else {
        eb.setThumbnail(avatarUrl);
      }
      if (settings.welcome_image_url && /^https?:\/\//i.test(settings.welcome_image_url)) {
        eb.setImage(settings.welcome_image_url);
      }
      return {
        ...(mentionHeader ? { content: mentionHeader } : {}),
        embeds: [eb],
        allowedMentions,
      };
    }

    return {
      content: bodyText,
      ...(settings.welcome_image_url && /^https?:\/\//i.test(settings.welcome_image_url))
        ? { files: [settings.welcome_image_url] }
        : {},
      allowedMentions,
    };
  };

  let sentAny = false;

  if (sendToChannel && settings.welcome_channel_id) {
    const ch =
      member.guild.channels.cache.get(settings.welcome_channel_id) ??
      (await member.guild.channels.fetch(settings.welcome_channel_id).catch(() => null));
    if (ch && ch.isTextBased() && 'send' in ch) {
      const sentMsg = await ch.send(buildPayload(false)).catch(() => null);
      if (sentMsg) {
        sentAny = true;
        if (settings.welcome_mention_auto_delete) {
          const delayMs = Math.max(1, settings.welcome_mention_delete_delay_sec || 5) * 1000;
          setTimeout(() => {
            void sentMsg.delete().catch(() => {});
          }, delayMs);
        }
      }
    }
  }

  if (sendToDm) {
    try {
      const dm = await member.user.createDM();
      await dm.send(buildPayload(true));
      sentAny = true;
    } catch {
      // User DMs may be closed
    }
  }

  if (sentAny) {
    recordBotAction(
      member.guild.id,
      'welcome',
      `رحبت بالعضو الجديد ${member.user.tag} (${member.id})${settings.welcome_channel_id ? ` في <#${settings.welcome_channel_id}>` : ''}`,
      { userId: member.id, channelId: settings.welcome_channel_id || null, delivery }
    );
  }

  return sentAny;
}

// ==========================================
// 2. TICKETS SYSTEM (Natural Language + Button)
// ==========================================

export async function setupTicketPanel(
  guild: Guild,
  channel: TextBasedChannel,
  options: {
    title?: string;
    description?: string;
    color?: string;
    footer?: string;
    buttonLabel?: string;
    buttonEmoji?: string;
    thumbnailUrl?: string;
    imageUrl?: string;
    welcomeThumbnailUrl?: string;
    welcomeImageUrl?: string;
    welcomeTitle?: string;
    welcomeDescription?: string;
    categoryId?: string;
    supportRoleId?: string;
    logChannelId?: string;
    updateExistingPanel?: boolean;
  }
): Promise<{
  ok: boolean;
  error?: string;
  messageId?: string;
  updatedExisting?: boolean;
  hasThumbnail?: boolean;
  hasImage?: boolean;
}> {
  if (!('send' in channel) || typeof channel.send !== 'function') {
    return { ok: false, error: 'هذه القناة لا تقبل إرسال الرسائل.' };
  }

  const existing = getGuildSettings(guild.id);
  const title = (options.title ?? (existing.ticket_panel_title || '')).trim() || '🎫 نظام التذاكر والدعم الفني';
  const rawDesc =
    (options.description ?? (existing.ticket_panel_description || '')).trim() ||
    'إذا احتجت أي مساعدة أو استفسار، اضغط الزر بالأسفل أو اكتب لي **"افتح تكت"** مع ذكر السبب، وسأنشئ لك روم خاص مع فريق الدعم فوراً!';
  const description = formatStructuredLines(rawDesc, true).slice(0, 3900);
  const colorHex = options.color?.trim() || existing.ticket_panel_color || '#0ea5e9';
  const thumbUrl =
    options.thumbnailUrl === ''
      ? ''
      : options.thumbnailUrl ?? (existing.ticket_panel_thumbnail_url || '');
  const bannerUrl =
    options.imageUrl === '' ? '' : options.imageUrl ?? (existing.ticket_panel_image_url || '');

  updateGuildSettings(guild.id, {
    ticket_panel_channel_id: channel.id,
    ticket_panel_title: title.slice(0, 240),
    ticket_panel_description: description.slice(0, 3900),
    ticket_panel_color: colorHex.slice(0, 20),
    ticket_panel_thumbnail_url: thumbUrl,
    ticket_panel_image_url: bannerUrl,
    ...(options.welcomeThumbnailUrl !== undefined
      ? { ticket_welcome_thumbnail_url: options.welcomeThumbnailUrl }
      : {}),
    ...(options.welcomeImageUrl !== undefined ? { ticket_welcome_image_url: options.welcomeImageUrl } : {}),
    ...(options.welcomeTitle !== undefined ? { ticket_welcome_title: options.welcomeTitle.slice(0, 240) } : {}),
    ...(options.welcomeDescription !== undefined
      ? { ticket_welcome_description: formatStructuredLines(options.welcomeDescription, true).slice(0, 3500) }
      : {}),
    ...(options.categoryId ? { ticket_category_id: options.categoryId } : {}),
    ...(options.supportRoleId ? { ticket_support_role_id: options.supportRoleId } : {}),
    ...(options.logChannelId ? { ticket_log_channel_id: options.logChannelId } : {}),
  });

  const eb = new EmbedBuilder()
    .setColor(parseSysColorHex(colorHex, 0x0ea5e9))
    .setTitle(title.slice(0, 256))
    .setDescription(description)
    .setFooter({ text: options.footer?.trim().slice(0, 2048) || guild.name })
    .setTimestamp();

  if (thumbUrl && /^https?:\/\//i.test(thumbUrl)) {
    eb.setThumbnail(thumbUrl);
  }
  if (bannerUrl && /^https?:\/\//i.test(bannerUrl)) {
    eb.setImage(bannerUrl);
  }

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId('tiro_open_ticket')
      .setLabel((options.buttonLabel || 'فتح تذكرة جديدة').slice(0, 80))
      .setEmoji(options.buttonEmoji || '🎫')
      .setStyle(ButtonStyle.Primary)
  );

  // If caller asked to update/add image to existing panel (or editing same channel with an existing panel message), edit in-place when possible
  if (
    options.updateExistingPanel &&
    existing.ticket_panel_message_id &&
    existing.ticket_panel_channel_id === channel.id &&
    'messages' in channel &&
    typeof channel.messages?.fetch === 'function'
  ) {
    try {
      const existingMsg = await channel.messages.fetch(existing.ticket_panel_message_id);
      await existingMsg.edit({
        embeds: [eb],
        components: [row],
        allowedMentions: { parse: [] },
      });
      return {
        ok: true,
        messageId: existingMsg.id,
        updatedExisting: true,
        hasThumbnail: Boolean(thumbUrl && /^https?:\/\//i.test(thumbUrl)),
        hasImage: Boolean(bannerUrl && /^https?:\/\//i.test(bannerUrl)),
      };
    } catch {
      // Old panel message was deleted — fall through and post a new one
    }
  }

  const sent = await channel.send({
    embeds: [eb],
    components: [row],
    allowedMentions: { parse: [] },
  });
  updateGuildSettings(guild.id, { ticket_panel_message_id: sent.id });
  return {
    ok: true,
    messageId: sent.id,
    updatedExisting: false,
    hasThumbnail: Boolean(thumbUrl && /^https?:\/\//i.test(thumbUrl)),
    hasImage: Boolean(bannerUrl && /^https?:\/\//i.test(bannerUrl)),
  };
}

export async function createGuildTicket(
  guild: Guild,
  ownerUserId: string,
  reason = 'طلب مساعدة'
): Promise<{ ok: boolean; error?: string; channelId?: string; ticketNumber?: number }> {
  const me = guild.members.me ?? (await guild.members.fetchMe().catch(() => null));
  if (!me?.permissions.has(PermissionFlagsBits.ManageChannels)) {
    return { ok: false, error: 'لا أمتلك صلاحية إنشاء الرومات (Manage Channels) لفتح التكت.' };
  }

  const settings = getGuildSettings(guild.id);
  const existingOpen = db
    .prepare(
      `SELECT channel_id, ticket_number FROM discord_tickets
       WHERE guild_id = ? AND owner_user_id = ? AND status = 'open'
       ORDER BY id DESC LIMIT 1`
    )
    .get(guild.id, ownerUserId) as { channel_id: string; ticket_number: number } | undefined;

  if (existingOpen) {
    const ch = guild.channels.cache.get(existingOpen.channel_id);
    if (ch) {
      return {
        ok: false,
        error: `لديك تذكرة مفتوحة بالفعل (#${existingOpen.ticket_number}) في <#${existingOpen.channel_id}> — أغلقها أولاً لفتح تذكرة جديدة.`,
      };
    }
    db.prepare(`UPDATE discord_tickets SET status = 'closed', closed_at = ? WHERE channel_id = ?`).run(
      new Date().toISOString(),
      existingOpen.channel_id
    );
  }

  const nextNum = (settings.ticket_counter || 0) + 1;
  db.prepare('UPDATE discord_guild_settings SET ticket_counter = ?, updated_at = ? WHERE guild_id = ?').run(
    nextNum,
    new Date().toISOString(),
    guild.id
  );

  // Resolve or create Tickets category
  let parentId: string | undefined;
  if (settings.ticket_category_id) {
    const existingCat = guild.channels.cache.get(settings.ticket_category_id);
    if (existingCat && existingCat.type === ChannelType.GuildCategory) {
      parentId = existingCat.id;
    }
  }
  if (!parentId) {
    const foundCat = guild.channels.cache.find(
      (c) => c.type === ChannelType.GuildCategory && /(ticket|تذاكر|تكت|الدعم)/i.test(c.name)
    );
    if (foundCat) {
      parentId = foundCat.id;
    } else {
      const newCat = await guild.channels
        .create({ name: '🎫 التذاكر', type: ChannelType.GuildCategory })
        .catch(() => null);
      if (newCat) {
        parentId = newCat.id;
        updateGuildSettings(guild.id, { ticket_category_id: newCat.id });
      }
    }
  }

  const user = await guild.client.users.fetch(ownerUserId).catch(() => null);
  const safeName = (user?.username || 'user')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 12) || 'member';
  const chName = `ticket-${String(nextNum).padStart(4, '0')}-${safeName}`;

  const overwrites: Array<{
    id: string;
    allow?: bigint[];
    deny?: bigint[];
  }> = [
    {
      id: guild.roles.everyone.id,
      deny: [PermissionFlagsBits.ViewChannel],
    },
    {
      id: ownerUserId,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AttachFiles,
      ],
    },
    {
      id: me.id,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ManageChannels,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.EmbedLinks,
      ],
    },
  ];
  if (settings.ticket_support_role_id && guild.roles.cache.has(settings.ticket_support_role_id)) {
    overwrites.push({
      id: settings.ticket_support_role_id,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AttachFiles,
      ],
    });
  }

  const ticketChannel = await guild.channels.create({
    name: chName,
    type: ChannelType.GuildText,
    parent: parentId,
    permissionOverwrites: overwrites,
    topic: `Ticket #${nextNum} | Owner: ${ownerUserId} | Reason: ${reason.slice(0, 120)}`,
  });

  const aiAdminActive = settings.ticket_ai_admin_enabled === 0 ? 0 : 1;
  db.prepare(
    `INSERT INTO discord_tickets (guild_id, channel_id, owner_user_id, ticket_number, reason, status, ai_admin_active, created_at)
     VALUES (?, ?, ?, ?, ?, 'open', ?, ?)`
  ).run(guild.id, ticketChannel.id, ownerUserId, nextNum, reason.slice(0, 300), aiAdminActive, new Date().toISOString());

  const persona = getOrCreateUserPersona(ownerUserId, user?.username, user?.globalName);
  const friendlyName = persona.preferredName || user?.globalName || user?.username || 'عضو';

  const defaultWelcomeDesc =
    `أهلاً بك يا **${friendlyName}**! تم فتح هذه التذكرة الخاصة لك مع فريق الإدارة.\n\n**السبب:** ${reason}\n` +
    (aiAdminActive
      ? '🤖 **إداري التكتات الذكي نشط تلقائياً:** اشرح المشكلة ومنشن الطرف الثاني أو أرفق الصور/الأدلة، وسأحلل الشات العام والمحذوفات وأقرر من المخطئ وأطبق العقوبة المناسبة (ميوت / كيك / بان) تلقائياً.\n\n'
      : '') +
    `وعند الانتهاء اضغط زر الإغلاق أو قل **"أغلق التكت"**.`;

  const customWelcomeDesc = settings.ticket_welcome_description
    ? formatStructuredLines(
        settings.ticket_welcome_description
          .replace(/\{name\}|\{user\}/gi, friendlyName)
          .replace(/\{mention\}/gi, `<@${ownerUserId}>`)
          .replace(/\{reason\}/gi, reason)
          .replace(/\{server\}/gi, guild.name),
        true
      )
    : defaultWelcomeDesc;

  const customWelcomeTitle = settings.ticket_welcome_title
    ? settings.ticket_welcome_title
        .replace(/\{number\}/gi, String(nextNum).padStart(4, '0'))
        .replace(/\{name\}/gi, friendlyName)
        .slice(0, 256)
    : `🎫 تذكرة رقم #${String(nextNum).padStart(4, '0')}`;

  const eb = new EmbedBuilder()
    .setColor(0x10b981)
    .setTitle(customWelcomeTitle)
    .setDescription(customWelcomeDesc)
    .setTimestamp();

  const wThumb = (settings.ticket_welcome_thumbnail_url || '').trim();
  if (wThumb === 'member_avatar' || (!wThumb && user)) {
    if (wThumb === 'member_avatar' && user) {
      eb.setThumbnail(user.displayAvatarURL({ size: 256, extension: 'png' }));
    }
  } else if (wThumb && wThumb !== 'none' && /^https?:\/\//i.test(wThumb)) {
    eb.setThumbnail(wThumb);
  }
  const wBanner = (settings.ticket_welcome_image_url || '').trim();
  if (wBanner && /^https?:\/\//i.test(wBanner)) {
    eb.setImage(wBanner);
  }

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`tiro_close_ticket:${ticketChannel.id}`)
      .setLabel('إغلاق التذكرة')
      .setEmoji('🔒')
      .setStyle(ButtonStyle.Danger)
  );

  await ticketChannel.send({
    embeds: [eb],
    components: [row],
    allowedMentions: { parse: [] },
  });

  return { ok: true, channelId: ticketChannel.id, ticketNumber: nextNum };
}

export async function closeGuildTicket(
  guild: Guild,
  channelId: string,
  actorMember: GuildMember | null
): Promise<{ ok: boolean; error?: string }> {
  const row = db
    .prepare(
      `SELECT * FROM discord_tickets WHERE guild_id = ? AND channel_id = ? AND status = 'open' LIMIT 1`
    )
    .get(guild.id, channelId) as
    | { id: number; owner_user_id: string; ticket_number: number; reason: string }
    | undefined;

  if (!row) {
    return { ok: false, error: 'هذه القناة ليست تذكرة مفتوحة.' };
  }

  const isOwner = actorMember?.id === row.owner_user_id;
  const isStaff =
    actorMember?.permissions.has(PermissionFlagsBits.ManageChannels) ||
    actorMember?.permissions.has(PermissionFlagsBits.ManageMessages) ||
    actorMember?.permissions.has(PermissionFlagsBits.Administrator);
  if (!isOwner && !isStaff) {
    return { ok: false, error: 'فقط صاحب التذكرة أو الإدارة يمكنهم إغلاقها.' };
  }

  db.prepare(`UPDATE discord_tickets SET status = 'closed', closed_at = ? WHERE id = ?`).run(
    new Date().toISOString(),
    row.id
  );

  const settings = getGuildSettings(guild.id);
  const effectiveLogId =
    settings.ticket_log_channel_id ||
    settings.message_log_channel_id ||
    settings.mod_log_channel_id;
  if (effectiveLogId) {
    const logCh =
      guild.channels.cache.get(effectiveLogId) ??
      (await guild.channels.fetch(effectiveLogId).catch(() => null));
    if (logCh && logCh.isTextBased() && 'send' in logCh) {
      await logCh
        .send({
          embeds: [
            new EmbedBuilder()
              .setColor(0xef4444)
              .setTitle(`🔒 تم إغلاق التذكرة #${row.ticket_number}`)
              .setDescription(
                `• السبب: ${row.reason}\n• أغلقها: **${actorMember?.displayName || 'مستخدم'}**`
              )
              .setTimestamp(),
          ],
          allowedMentions: { parse: [] },
        })
        .catch(() => {});
    }
  }

  const ch = guild.channels.cache.get(channelId) ?? (await guild.channels.fetch(channelId).catch(() => null));
  if (ch && 'send' in ch && typeof ch.send === 'function') {
    await ch
      .send({
        content: '🔒 سيتم إغلاق وحذف هذه التذكرة خلال 3 ثوانٍ...',
        allowedMentions: { parse: [] },
      })
      .catch(() => {});
  }
  setTimeout(() => {
    void ch?.delete(`Ticket #${row.ticket_number} closed`).catch(() => {});
  }, 3000);

  return { ok: true };
}

// ==========================================
// 3. AUTO-RESPONDER SYSTEM
// ==========================================

export function addAutoReply(input: {
  guildId: string;
  triggerText: string;
  responseText?: string;
  imageUrl?: string;
  reactionEmoji?: string;
  matchType?: 'contains' | 'exact' | 'regex';
  useEmbed?: boolean;
  embedTitle?: string;
  embedColor?: string;
  createdBy: string;
}): AutoReplyRow {
  const now = new Date().toISOString();
  const matchType =
    input.matchType === 'exact' || input.matchType === 'regex' ? input.matchType : 'contains';
  const info = db
    .prepare(
      `INSERT INTO discord_auto_replies
       (guild_id, trigger_text, match_type, response_text, image_url, reaction_emoji, use_embed, embed_title, embed_color, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      input.guildId,
      input.triggerText.trim().slice(0, 120),
      matchType,
      (input.responseText || '').trim().slice(0, 1500),
      (input.imageUrl || '').trim().slice(0, 500),
      (input.reactionEmoji || '').trim().slice(0, 120),
      input.useEmbed ? 1 : 0,
      (input.embedTitle || '').trim().slice(0, 120),
      (input.embedColor || '').trim().slice(0, 20),
      input.createdBy,
      now
    );
  return db
    .prepare('SELECT * FROM discord_auto_replies WHERE id = ?')
    .get(Number(info.lastInsertRowid)) as AutoReplyRow;
}

export function listAutoReplies(guildId: string): AutoReplyRow[] {
  return db
    .prepare('SELECT * FROM discord_auto_replies WHERE guild_id = ? ORDER BY id DESC LIMIT 40')
    .all(guildId) as AutoReplyRow[];
}

export function removeAutoReply(guildId: string, idOrTrigger: string): boolean {
  const num = Number(idOrTrigger);
  if (Number.isInteger(num) && num > 0) {
    const res = db
      .prepare('DELETE FROM discord_auto_replies WHERE guild_id = ? AND id = ?')
      .run(guildId, num);
    return res.changes > 0;
  }
  const res = db
    .prepare('DELETE FROM discord_auto_replies WHERE guild_id = ? AND LOWER(trigger_text) = LOWER(?)')
    .run(guildId, idOrTrigger.trim());
  return res.changes > 0;
}

export async function matchAndSendAutoReply(message: Message): Promise<boolean> {
  if (!message.guild || message.author.bot) return false;
  const content = message.content.trim();
  if (!content) return false;

  const replies = listAutoReplies(message.guild.id);
  if (replies.length === 0) return false;

  const lower = content.toLowerCase();
  const matched = replies.find((r) => {
    const trig = r.trigger_text.trim();
    if (!trig) return false;
    if (r.match_type === 'exact') return lower === trig.toLowerCase();
    if (r.match_type === 'regex') {
      try {
        return new RegExp(trig, 'i').test(content);
      } catch {
        return false;
      }
    }
    return lower.includes(trig.toLowerCase());
  });
  if (!matched) return false;

  let acted = false;

  // 1. Automatic emoji reaction if configured
  if (matched.reaction_emoji && matched.reaction_emoji.trim()) {
    const resolved =
      resolveEmojiForReact(message.guild, matched.reaction_emoji) || matched.reaction_emoji.trim();
    const ok = await message
      .react(resolved)
      .then(() => true)
      .catch(() => false);
    if (ok) acted = true;
  }

  // 2. Automatic text and/or image reply if configured
  const hasImage = Boolean(matched.image_url && /^https?:\/\//i.test(matched.image_url.trim()));
  const rawResp = (matched.response_text || '').trim();

  if (rawResp || hasImage) {
    if (!('send' in message.channel) || typeof message.channel.send !== 'function') return acted;
    const persona = getOrCreateUserPersona(
      message.author.id,
      message.author.username,
      message.member?.displayName || message.author.globalName
    );
    const friendlyName = persona.preferredName || message.member?.displayName || message.author.username;
    const finalText = rawResp
      .replace(/\{user\}/gi, friendlyName)
      .replace(/\{server\}/gi, message.guild.name);

    if (matched.use_embed || (hasImage && matched.embed_title)) {
      const colorNum = /^#?[0-9a-f]{6}$/i.test(matched.embed_color)
        ? parseInt(matched.embed_color.replace('#', ''), 16)
        : 0x8b5cf6;
      const eb = new EmbedBuilder().setColor(colorNum);
      if (finalText) eb.setDescription(finalText);
      if (matched.embed_title) eb.setTitle(matched.embed_title);
      if (hasImage) eb.setImage(matched.image_url.trim());
      await message.channel.send({ embeds: [eb], allowedMentions: { parse: [] } });
    } else {
      await message.channel.send({
        ...(finalText ? { content: finalText } : {}),
        ...(hasImage ? { files: [matched.image_url.trim()] } : {}),
        allowedMentions: { parse: [] },
      });
    }
    acted = true;
  }

  return acted;
}

// ==========================================
// 4. SMART LEVELING SYSTEM (Fixed or Adaptive to Server Size)
// ==========================================

export function getXpRequiredForNextLevel(
  level: number,
  mode: 'fixed' | 'dynamic',
  baseXp: number,
  memberCount: number
): number {
  const safeBase = Math.max(25, baseXp || 100);
  if (mode === 'fixed') {
    return safeBase * (level + 1);
  }
  // Dynamic curve adapts gracefully as the server grows
  let sizeFactor = 1.0;
  if (memberCount < 25) sizeFactor = 0.65;
  else if (memberCount <= 150) sizeFactor = 1.0;
  else if (memberCount <= 1000) sizeFactor = 1.35;
  else sizeFactor = 1.75;

  return Math.round(safeBase * sizeFactor * Math.pow(level + 1, 1.35));
}

export async function awardMessageXp(message: Message): Promise<void> {
  if (!message.guild || message.author.bot) return;
  const settings = getGuildSettings(message.guild.id);
  if (!settings.level_enabled) return;

  const now = Date.now();
  const row = db
    .prepare('SELECT xp, level, messages_count, last_xp_at FROM discord_user_levels WHERE guild_id = ? AND user_id = ?')
    .get(message.guild.id, message.author.id) as
    | { xp: number; level: number; messages_count: number; last_xp_at: number }
    | undefined;

  // 20-second cooldown to prevent spam farming
  if (row && now - row.last_xp_at < 20_000) return;

  const gained = 15 + Math.floor(Math.random() * 12); // 15-26 XP per valid message
  const prevXp = row?.xp ?? 0;
  const prevLevel = row?.level ?? 0;
  const nextXp = prevXp + gained;
  const nextMessages = (row?.messages_count ?? 0) + 1;

  // Calculate current level based on guild mode (fixed vs dynamic)
  let nextLevel = prevLevel;
  let totalForNext = 0;
  for (let l = 0; l < prevLevel + 1; l++) {
    totalForNext += getXpRequiredForNextLevel(l, settings.level_mode, settings.level_base_xp, message.guild.memberCount);
  }
  while (nextXp >= totalForNext && nextLevel < 500) {
    nextLevel += 1;
    totalForNext += getXpRequiredForNextLevel(
      nextLevel,
      settings.level_mode,
      settings.level_base_xp,
      message.guild.memberCount
    );
  }

  db.prepare(
    `INSERT INTO discord_user_levels (guild_id, user_id, xp, level, messages_count, last_xp_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(guild_id, user_id) DO UPDATE SET
       xp = excluded.xp,
       level = excluded.level,
       messages_count = excluded.messages_count,
       last_xp_at = excluded.last_xp_at`
  ).run(message.guild.id, message.author.id, nextXp, nextLevel, nextMessages, now);

  if (nextLevel > prevLevel) {
    const persona = getOrCreateUserPersona(
      message.author.id,
      message.author.username,
      message.member?.displayName || message.author.globalName
    );
    const friendlyName = persona.preferredName || message.member?.displayName || message.author.username;

    // Grant any reward roles
    let rewardNotes: string[] = [];
    try {
      const rewards = JSON.parse(settings.level_reward_roles_json || '[]') as LevelRewardRole[];
      if (Array.isArray(rewards) && message.member) {
        for (const rw of rewards) {
          if (rw.level <= nextLevel && rw.roleId && !message.member.roles.cache.has(rw.roleId)) {
            await message.member.roles.add(rw.roleId).catch(() => {});
            rewardNotes.push(`**${rw.roleName}**`);
          }
        }
      }
    } catch {
      rewardNotes = [];
    }

    const announceCh =
      settings.level_announce_channel_id
        ? message.guild.channels.cache.get(settings.level_announce_channel_id)
        : message.channel;

    if (announceCh && announceCh.isTextBased() && 'send' in announceCh) {
      const eb = new EmbedBuilder()
        .setColor(0xf59e0b)
        .setTitle('⬆️ ارتفاع مستوى جديد!')
        .setDescription(
          `مبروك يا **${friendlyName}**! وصلت إلى **المستوى ${nextLevel}** (${nextXp} XP)` +
            (rewardNotes.length > 0 ? `\n🎁 حصلت على رتبة: ${rewardNotes.join('، ')}` : '')
        )
        .setFooter({
          text:
            settings.level_mode === 'dynamic'
              ? `نظام لفل ديناميكي (يتكيف مع حجم السيرفر: ${message.guild.memberCount} عضو)`
              : 'نظام لفل ثابت',
        });
      await announceCh.send({ embeds: [eb], allowedMentions: { parse: [] } }).catch(() => {});
    }
  }
}

export function getUserLevelInfo(guild: Guild, userId: string): {
  level: number;
  xp: number;
  messagesCount: number;
  rank: number;
  xpForNextLevel: number;
  mode: 'fixed' | 'dynamic';
} {
  const settings = getGuildSettings(guild.id);
  const row = db
    .prepare('SELECT xp, level, messages_count FROM discord_user_levels WHERE guild_id = ? AND user_id = ?')
    .get(guild.id, userId) as { xp: number; level: number; messages_count: number } | undefined;

  const xp = row?.xp ?? 0;
  const level = row?.level ?? 0;
  const messagesCount = row?.messages_count ?? 0;

  const rankRow = db
    .prepare('SELECT COUNT(*) as higher FROM discord_user_levels WHERE guild_id = ? AND xp > ?')
    .get(guild.id, xp) as { higher: number };

  let cumulative = 0;
  for (let l = 0; l <= level; l++) {
    cumulative += getXpRequiredForNextLevel(l, settings.level_mode, settings.level_base_xp, guild.memberCount);
  }

  return {
    level,
    xp,
    messagesCount,
    rank: (rankRow?.higher ?? 0) + 1,
    xpForNextLevel: cumulative,
    mode: settings.level_mode,
  };
}

export function getGuildLeaderboard(guildId: string, limit = 10): Array<{
  user_id: string;
  xp: number;
  level: number;
  messages_count: number;
}> {
  return db
    .prepare(
      `SELECT user_id, xp, level, messages_count
       FROM discord_user_levels
       WHERE guild_id = ?
       ORDER BY xp DESC LIMIT ?`
    )
    .all(guildId, Math.min(20, Math.max(1, limit))) as Array<{
    user_id: string;
    xp: number;
    level: number;
    messages_count: number;
  }>;
}
