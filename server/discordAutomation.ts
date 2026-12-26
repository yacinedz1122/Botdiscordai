import crypto from 'node:crypto';
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  MessageFlags,
  ModalBuilder,
  PermissionFlagsBits,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type Client,
  type Guild,
  type GuildMember,
  type Message,
  type ModalSubmitInteraction,
  type PartialMessage,
  type TextBasedChannel,
  type VoiceState,
} from 'discord.js';
import { db } from './db.ts';
import { resolveEmojiForReact } from './discordEmojis.ts';
import { formatStructuredLines } from './discordHumanStyle.ts';
import { recordBotAction } from './discordSuperFeatures.ts';

// ── SQLite Schema Initialization (persists across restarts) ─────────────────

db.exec(`
  CREATE TABLE IF NOT EXISTS discord_auto_join_rules (
    guild_id TEXT PRIMARY KEY,
    enabled INTEGER NOT NULL DEFAULT 1,
    assign_role_ids_json TEXT NOT NULL DEFAULT '[]',
    create_personal_role INTEGER NOT NULL DEFAULT 0,
    personal_role_color TEXT NOT NULL DEFAULT '#8b5cf6',
    personal_role_template TEXT NOT NULL DEFAULT '{name}',
    create_private_room INTEGER NOT NULL DEFAULT 0,
    private_room_type TEXT NOT NULL DEFAULT 'text',
    private_room_category_id TEXT NOT NULL DEFAULT '',
    private_room_template TEXT NOT NULL DEFAULT 'خاص-{name}',
    private_room_welcome TEXT NOT NULL DEFAULT 'أهلاً بك يا {mention}! هذه غرفتك الخاصة ولا يراها غيرك (والإدارة).',
    staff_view_role_id TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS discord_temp_voice_hubs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    hub_channel_id TEXT NOT NULL UNIQUE,
    category_id TEXT NOT NULL DEFAULT '',
    default_user_limit INTEGER NOT NULL DEFAULT 0,
    name_template TEXT NOT NULL DEFAULT '🔊・روم {name}',
    bitrate INTEGER NOT NULL DEFAULT 64000,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS discord_temp_voice_active (
    channel_id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    hub_channel_id TEXT NOT NULL,
    owner_user_id TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS discord_staff_apply_config (
    guild_id TEXT PRIMARY KEY,
    enabled INTEGER NOT NULL DEFAULT 1,
    mode TEXT NOT NULL DEFAULT 'dm',
    title TEXT NOT NULL DEFAULT '📋 التقديم على الإدارة',
    description TEXT NOT NULL DEFAULT 'اضغط الزر بالأسفل أو اكتب لي «أبغى أقدم إدارة» لبدء التقديم!',
    questions_json TEXT NOT NULL DEFAULT '[]',
    review_channel_id TEXT NOT NULL DEFAULT '',
    panel_channel_id TEXT NOT NULL DEFAULT '',
    ticket_category_id TEXT NOT NULL DEFAULT '',
    accept_role_id TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS discord_staff_app_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    mode TEXT NOT NULL,
    ticket_channel_id TEXT NOT NULL DEFAULT '',
    questions_json TEXT NOT NULL,
    answers_json TEXT NOT NULL DEFAULT '[]',
    current_index INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_staff_app_sessions_user ON discord_staff_app_sessions(user_id, status);

  CREATE TABLE IF NOT EXISTS discord_staff_applications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    username TEXT NOT NULL,
    mode TEXT NOT NULL,
    answers_json TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    review_message_id TEXT NOT NULL DEFAULT '',
    reviewer_id TEXT NOT NULL DEFAULT '',
    decision_note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    decided_at TEXT
  );
`);

// ==========================================
// 1. AUTO-JOIN RULES (Roles / Personal Role / Private Room)
// ==========================================

export interface AutoJoinRuleRow {
  guild_id: string;
  enabled: number;
  assign_role_ids_json: string;
  create_personal_role: number;
  personal_role_color: string;
  personal_role_template: string;
  create_private_room: number;
  private_room_type: 'text' | 'voice' | 'both';
  private_room_category_id: string;
  private_room_template: string;
  private_room_welcome: string;
  staff_view_role_id: string;
  updated_at: string;
}

export function getAutoJoinRule(guildId: string): AutoJoinRuleRow | null {
  return (
    (db
      .prepare('SELECT * FROM discord_auto_join_rules WHERE guild_id = ?')
      .get(guildId) as AutoJoinRuleRow | undefined) ?? null
  );
}

export function upsertAutoJoinRule(
  guildId: string,
  patch: Partial<{
    enabled: boolean;
    assignRoleIds: string[];
    createPersonalRole: boolean;
    personalRoleColor: string;
    personalRoleTemplate: string;
    createPrivateRoom: boolean;
    privateRoomType: 'text' | 'voice' | 'both';
    privateRoomCategoryId: string;
    privateRoomTemplate: string;
    privateRoomWelcome: string;
    staffViewRoleId: string;
  }>
): AutoJoinRuleRow {
  const existing = getAutoJoinRule(guildId);
  const now = new Date().toISOString();
  const assignRoleIds =
    patch.assignRoleIds ??
    (() => {
      try {
        return JSON.parse(existing?.assign_role_ids_json || '[]') as string[];
      } catch {
        return [];
      }
    })();

  const roomType =
    patch.privateRoomType === 'voice' || patch.privateRoomType === 'both' || patch.privateRoomType === 'text'
      ? patch.privateRoomType
      : existing?.private_room_type || 'text';

  const color =
    typeof patch.personalRoleColor === 'string' && /^#[0-9a-f]{6}$/i.test(patch.personalRoleColor.trim())
      ? patch.personalRoleColor.trim()
      : existing?.personal_role_color || '#8b5cf6';

  db.prepare(
    `INSERT INTO discord_auto_join_rules
     (guild_id, enabled, assign_role_ids_json, create_personal_role, personal_role_color, personal_role_template,
      create_private_room, private_room_type, private_room_category_id, private_room_template,
      private_room_welcome, staff_view_role_id, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(guild_id) DO UPDATE SET
       enabled = excluded.enabled,
       assign_role_ids_json = excluded.assign_role_ids_json,
       create_personal_role = excluded.create_personal_role,
       personal_role_color = excluded.personal_role_color,
       personal_role_template = excluded.personal_role_template,
       create_private_room = excluded.create_private_room,
       private_room_type = excluded.private_room_type,
       private_room_category_id = excluded.private_room_category_id,
       private_room_template = excluded.private_room_template,
       private_room_welcome = excluded.private_room_welcome,
       staff_view_role_id = excluded.staff_view_role_id,
       updated_at = excluded.updated_at`
  ).run(
    guildId,
    (patch.enabled ?? Boolean(existing?.enabled ?? true)) ? 1 : 0,
    JSON.stringify(Array.from(new Set(assignRoleIds.filter(Boolean)))),
    (patch.createPersonalRole ?? Boolean(existing?.create_personal_role)) ? 1 : 0,
    color,
    (patch.personalRoleTemplate ?? existing?.personal_role_template ?? '{name}').slice(0, 60),
    (patch.createPrivateRoom ?? Boolean(existing?.create_private_room)) ? 1 : 0,
    roomType,
    patch.privateRoomCategoryId ?? existing?.private_room_category_id ?? '',
    (patch.privateRoomTemplate ?? existing?.private_room_template ?? 'خاص-{name}').slice(0, 60),
    (patch.privateRoomWelcome ??
      existing?.private_room_welcome ??
      'أهلاً بك يا {mention}! هذه غرفتك الخاصة ولا يراها غيرك (والإدارة).').slice(0, 800),
    patch.staffViewRoleId ?? existing?.staff_view_role_id ?? '',
    now
  );
  return getAutoJoinRule(guildId)!;
}

function formatMemberTemplate(tpl: string, member: GuildMember, slug = false): string {
  const display = member.displayName || member.user.globalName || member.user.username || 'عضو';
  let out = tpl
    .replace(/\{name\}/gi, display)
    .replace(/\{username\}/gi, member.user.username)
    .replace(/\{mention\}/gi, `<@${member.id}>`)
    .replace(/\{server\}/gi, member.guild.name);
  if (slug) {
    out = out
      .replace(/[^\p{L}\p{N}_\-・]+/gu, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60);
    if (!out) out = `عضو-${member.id.slice(-4)}`;
  }
  return out.slice(0, 80);
}

export async function handleAutoJoinMember(member: GuildMember): Promise<void> {
  if (member.user.bot) return;
  const rule = getAutoJoinRule(member.guild.id);
  if (!rule || !rule.enabled) return;

  const me = member.guild.members.me ?? (await member.guild.members.fetchMe().catch(() => null));
  const summaryParts: string[] = [];

  // 1) Assign configured existing roles
  if (me?.permissions.has(PermissionFlagsBits.ManageRoles)) {
    let roleIds: string[] = [];
    try {
      roleIds = JSON.parse(rule.assign_role_ids_json || '[]') as string[];
    } catch {
      roleIds = [];
    }
    for (const rid of roleIds) {
      const role = member.guild.roles.cache.get(rid) ?? (await member.guild.roles.fetch(rid).catch(() => null));
      if (role && role.position < me.roles.highest.position && !role.managed) {
        const added = await member.roles.add(role, 'Auto-join role rule').then(() => true).catch(() => false);
        if (added) summaryParts.push(`رتبة ${role.name}`);
      }
    }

    // 2) Auto-create personal role named after the member
    if (rule.create_personal_role) {
      const roleName = formatMemberTemplate(rule.personal_role_template || '{name}', member, false);
      const colorInt = /^#[0-9a-f]{6}$/i.test(rule.personal_role_color)
        ? parseInt(rule.personal_role_color.replace('#', ''), 16)
        : 0x8b5cf6;
      const personalRole = await member.guild.roles
        .create({
          name: roleName,
          color: colorInt,
          hoist: false,
          reason: `Auto personal role for ${member.user.tag}`,
        })
        .catch(() => null);
      if (personalRole) {
        await member.roles.add(personalRole, 'Auto personal role assignment').catch(() => {});
        summaryParts.push(`رتبة شخصية «${personalRole.name}»`);
      }
    }
  }

  // 3) Auto-create private room visible ONLY to this member (+ bot + optional staff role)
  if (rule.create_private_room && me?.permissions.has(PermissionFlagsBits.ManageChannels)) {
    let parentId: string | undefined;
    if (rule.private_room_category_id) {
      const cat = member.guild.channels.cache.get(rule.private_room_category_id);
      if (cat && cat.type === ChannelType.GuildCategory) parentId = cat.id;
    }

    const baseOverwrites: Array<{ id: string; allow?: bigint[]; deny?: bigint[] }> = [
      { id: member.guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
      {
        id: member.id,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.AttachFiles,
          PermissionFlagsBits.EmbedLinks,
          PermissionFlagsBits.Connect,
          PermissionFlagsBits.Speak,
          PermissionFlagsBits.Stream,
        ],
      },
      {
        id: me.id,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ManageChannels,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.Connect,
          PermissionFlagsBits.Speak,
        ],
      },
    ];
    if (rule.staff_view_role_id && member.guild.roles.cache.has(rule.staff_view_role_id)) {
      baseOverwrites.push({
        id: rule.staff_view_role_id,
        allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory],
      });
    }

    const chSlug = formatMemberTemplate(rule.private_room_template || 'خاص-{name}', member, true);
    if (rule.private_room_type === 'text' || rule.private_room_type === 'both') {
      const ch = await member.guild.channels
        .create({
          name: chSlug,
          type: ChannelType.GuildText,
          parent: parentId,
          permissionOverwrites: baseOverwrites,
          topic: `غرفة خاصة للعضو ${member.user.tag} (${member.id})`,
          reason: 'Auto-join private room rule',
        })
        .catch(() => null);
      if (ch) {
        summaryParts.push(`روم خاص نصي <#${ch.id}>`);
        const welcome = formatMemberTemplate(rule.private_room_welcome, member, false);
        await ch
          .send({ content: welcome, allowedMentions: { users: [member.id] } })
          .catch(() => {});
      }
    }
    if (rule.private_room_type === 'voice' || rule.private_room_type === 'both') {
      const vch = await member.guild.channels
        .create({
          name: formatMemberTemplate(rule.private_room_template || '🔊-{name}', member, false),
          type: ChannelType.GuildVoice,
          parent: parentId,
          permissionOverwrites: baseOverwrites,
          reason: 'Auto-join private voice room rule',
        })
        .catch(() => null);
      if (vch) summaryParts.push(`روم خاص صوتي <#${vch.id}>`);
    }
  }

  if (summaryParts.length > 0) {
    recordBotAction(
      member.guild.id,
      'auto_join',
      `نفذت إجراءات الدخول التلقائي لـ ${member.user.tag}: ${summaryParts.join(' + ')}`,
      { userId: member.id }
    );
  }
}

// ==========================================
// 2. TEMP VOICE ("JOIN TO CREATE") SYSTEM
// ==========================================

export interface TempVoiceHubRow {
  id: number;
  guild_id: string;
  hub_channel_id: string;
  category_id: string;
  default_user_limit: number;
  name_template: string;
  bitrate: number;
  created_by: string;
  created_at: string;
}

export async function createOrConfigureTempVoiceHub(params: {
  guild: Guild;
  name?: string;
  categoryId?: string;
  existingVoiceChannelId?: string;
  defaultUserLimit?: number;
  nameTemplate?: string;
  createdBy: string;
}): Promise<{ ok: boolean; hubChannelId?: string; hubName?: string; userLimit?: number; error?: string }> {
  const me = params.guild.members.me ?? (await params.guild.members.fetchMe().catch(() => null));
  if (!me?.permissions.has(PermissionFlagsBits.ManageChannels) || !me?.permissions.has(PermissionFlagsBits.MoveMembers)) {
    return {
      ok: false,
      error: 'البوت يحتاج صلاحية Manage Channels و Move Members لإنشاء رومات الصوت المؤقتة.',
    };
  }

  const limit = Math.max(0, Math.min(99, Math.floor(params.defaultUserLimit ?? 0)));
  let hubChId = params.existingVoiceChannelId || '';
  let hubName = params.name || '➕・اصنع رومك الخاص';
  let catId = params.categoryId || '';

  if (hubChId) {
    const existing = params.guild.channels.cache.get(hubChId);
    if (!existing || existing.type !== ChannelType.GuildVoice) {
      return { ok: false, error: 'القناة المحددة ليست روم صوتي صالح.' };
    }
    hubName = existing.name;
    catId = catId || existing.parentId || '';
  } else {
    if (!catId) {
      const cat = await params.guild.channels
        .create({ name: '🔊・الرومات المؤقتة', type: ChannelType.GuildCategory })
        .catch(() => null);
      if (cat) catId = cat.id;
    }
    const created = await params.guild.channels
      .create({
        name: hubName.slice(0, 80),
        type: ChannelType.GuildVoice,
        parent: catId || undefined,
        reason: 'Join-to-Create temp voice hub',
      })
      .catch(() => null);
    if (!created) return { ok: false, error: 'تعذر إنشاء قناة الإنشاء الصوتي.' };
    hubChId = created.id;
    hubName = created.name;
  }

  db.prepare(
    `INSERT INTO discord_temp_voice_hubs
     (guild_id, hub_channel_id, category_id, default_user_limit, name_template, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(hub_channel_id) DO UPDATE SET
       category_id = excluded.category_id,
       default_user_limit = excluded.default_user_limit,
       name_template = excluded.name_template`
  ).run(
    params.guild.id,
    hubChId,
    catId,
    limit,
    (params.nameTemplate || '🔊・روم {name}').slice(0, 60),
    params.createdBy,
    new Date().toISOString()
  );

  recordBotAction(
    params.guild.id,
    'temp_voice_hub',
    `أنشأت روم Join-to-Create <#${hubChId}> (الحد الافتراضي: ${limit === 0 ? 'مفتوح' : limit})`,
    { hubChannelId: hubChId, userLimit: limit }
  );

  return { ok: true, hubChannelId: hubChId, hubName, userLimit: limit };
}

export function listTempVoiceHubs(guildId: string): TempVoiceHubRow[] {
  return db
    .prepare('SELECT * FROM discord_temp_voice_hubs WHERE guild_id = ?')
    .all(guildId) as TempVoiceHubRow[];
}

export async function updateOwnedTempVoiceRoom(params: {
  guild: Guild;
  ownerUserId: string;
  userLimit?: number;
  newName?: string;
  locked?: boolean;
}): Promise<{ ok: boolean; channelId?: string; message?: string; error?: string }> {
  const row = db
    .prepare(
      'SELECT channel_id FROM discord_temp_voice_active WHERE guild_id = ? AND owner_user_id = ? ORDER BY created_at DESC LIMIT 1'
    )
    .get(params.guild.id, params.ownerUserId) as { channel_id: string } | undefined;
  if (!row) {
    return { ok: false, error: 'ليس لديك روم صوتي خاص مؤقت نشط حالياً. ادخل روم الإنشاء أولاً!' };
  }
  const ch =
    params.guild.channels.cache.get(row.channel_id) ??
    (await params.guild.channels.fetch(row.channel_id).catch(() => null));
  if (!ch || ch.type !== ChannelType.GuildVoice) {
    db.prepare('DELETE FROM discord_temp_voice_active WHERE channel_id = ?').run(row.channel_id);
    return { ok: false, error: 'رومك المؤقت لم يعد موجوداً.' };
  }

  const updates: string[] = [];
  if (typeof params.userLimit === 'number' && Number.isFinite(params.userLimit)) {
    const lim = Math.max(0, Math.min(99, Math.floor(params.userLimit)));
    await ch.setUserLimit(lim, 'Owner updated temp voice limit');
    updates.push(`الحد الأقصى: ${lim === 0 ? 'مفتوح' : lim}`);
  }
  if (typeof params.newName === 'string' && params.newName.trim()) {
    await ch.setName(params.newName.trim().slice(0, 80), 'Owner renamed temp voice');
    updates.push(`الاسم: ${params.newName.trim()}`);
  }
  if (typeof params.locked === 'boolean') {
    await ch.permissionOverwrites.edit(params.guild.roles.everyone, {
      Connect: params.locked ? false : null,
    });
    updates.push(params.locked ? 'مقفول' : 'مفتوح');
  }
  return {
    ok: true,
    channelId: ch.id,
    message: updates.length ? `تم تحديث رومك الخاص (<#${ch.id}>): ${updates.join(' • ')}` : 'لم يتم تحديد أي تغيير.',
  };
}

export async function handleTempVoiceStateUpdate(
  oldState: VoiceState,
  newState: VoiceState
): Promise<void> {
  const guild = newState.guild || oldState.guild;
  if (!guild) return;

  // 1) Delete empty temp voice channel when someone leaves it
  if (oldState.channelId && oldState.channelId !== newState.channelId) {
    const active = db
      .prepare('SELECT channel_id FROM discord_temp_voice_active WHERE channel_id = ?')
      .get(oldState.channelId) as { channel_id: string } | undefined;
    if (active) {
      const oldCh =
        guild.channels.cache.get(oldState.channelId) ??
        (await guild.channels.fetch(oldState.channelId).catch(() => null));
      if (!oldCh) {
        db.prepare('DELETE FROM discord_temp_voice_active WHERE channel_id = ?').run(oldState.channelId);
      } else if (oldCh.isVoiceBased() && oldCh.members.size === 0) {
        db.prepare('DELETE FROM discord_temp_voice_active WHERE channel_id = ?').run(oldState.channelId);
        await oldCh.delete('Temp voice channel became empty').catch(() => {});
      }
    }
  }

  // 2) Create new personal voice channel when member joins a configured hub
  if (newState.channelId && newState.channelId !== oldState.channelId && newState.member && !newState.member.user.bot) {
    const hub = db
      .prepare('SELECT * FROM discord_temp_voice_hubs WHERE hub_channel_id = ?')
      .get(newState.channelId) as TempVoiceHubRow | undefined;
    if (!hub) return;

    const me = guild.members.me ?? (await guild.members.fetchMe().catch(() => null));
    if (!me?.permissions.has(PermissionFlagsBits.ManageChannels)) return;

    const member = newState.member;
    const roomName = formatMemberTemplate(hub.name_template || '🔊・روم {name}', member, false);
    const parentId =
      hub.category_id && guild.channels.cache.get(hub.category_id)?.type === ChannelType.GuildCategory
        ? hub.category_id
        : newState.channel?.parentId || undefined;

    const tempCh = await guild.channels
      .create({
        name: roomName,
        type: ChannelType.GuildVoice,
        parent: parentId,
        userLimit: hub.default_user_limit || 0,
        permissionOverwrites: [
          {
            id: member.id,
            allow: [
              PermissionFlagsBits.ViewChannel,
              PermissionFlagsBits.Connect,
              PermissionFlagsBits.Speak,
              PermissionFlagsBits.Stream,
              PermissionFlagsBits.ManageChannels,
              PermissionFlagsBits.MoveMembers,
              PermissionFlagsBits.MuteMembers,
              PermissionFlagsBits.DeafenMembers,
            ],
          },
          {
            id: me.id,
            allow: [
              PermissionFlagsBits.ViewChannel,
              PermissionFlagsBits.Connect,
              PermissionFlagsBits.ManageChannels,
              PermissionFlagsBits.MoveMembers,
            ],
          },
        ],
        reason: `Personal temp voice for ${member.user.tag}`,
      })
      .catch(() => null);

    if (!tempCh) return;

    db.prepare(
      `INSERT OR REPLACE INTO discord_temp_voice_active (channel_id, guild_id, hub_channel_id, owner_user_id, created_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(tempCh.id, guild.id, hub.hub_channel_id, member.id, new Date().toISOString());

    await member.voice.setChannel(tempCh, 'Move into personal temp voice').catch(() => {});
  }
}

export async function cleanupEmptyTempVoiceChannels(client: Client): Promise<void> {
  const rows = db
    .prepare('SELECT channel_id, guild_id FROM discord_temp_voice_active')
    .all() as Array<{ channel_id: string; guild_id: string }>;
  for (const r of rows) {
    const guild = client.guilds.cache.get(r.guild_id);
    if (!guild) continue;
    const ch = guild.channels.cache.get(r.channel_id) ?? (await guild.channels.fetch(r.channel_id).catch(() => null));
    if (!ch) {
      db.prepare('DELETE FROM discord_temp_voice_active WHERE channel_id = ?').run(r.channel_id);
    } else if (ch.isVoiceBased() && ch.members.size === 0) {
      db.prepare('DELETE FROM discord_temp_voice_active WHERE channel_id = ?').run(r.channel_id);
      await ch.delete('Cleanup empty temp voice after restart').catch(() => {});
    }
  }
}

// ==========================================
// 3. STAFF APPLICATION SYSTEM (DM / TICKET / MODAL)
// ==========================================

export interface StaffApplyConfigRow {
  guild_id: string;
  enabled: number;
  mode: 'dm' | 'ticket' | 'modal';
  title: string;
  description: string;
  questions_json: string;
  review_channel_id: string;
  panel_channel_id: string;
  ticket_category_id: string;
  accept_role_id: string;
  updated_at: string;
}

export const DEFAULT_STAFF_QUESTIONS = [
  'ما اسمك وعمرك وبلدك؟',
  'كم ساعة تستطيع التواجد يومياً في السيرفر؟',
  'هل لديك خبرة سابقة في إدارة سيرفرات ديسكورد؟ اذكرها باختصار.',
  'كيف تتصرف إذا حصل خلاف أو سب بين عضوين داخل الشات؟',
  'لماذا تريد الانضمام إلى فريق الإدارة وما الذي يميزك؟',
];

export function getStaffApplyConfig(guildId: string): StaffApplyConfigRow | null {
  return (
    (db
      .prepare('SELECT * FROM discord_staff_apply_config WHERE guild_id = ?')
      .get(guildId) as StaffApplyConfigRow | undefined) ?? null
  );
}

export async function configureStaffApplySystem(params: {
  guild: Guild;
  mode?: 'dm' | 'ticket' | 'modal';
  title?: string;
  description?: string;
  questions?: string[];
  reviewChannelId?: string;
  panelChannel?: TextBasedChannel | null;
  ticketCategoryId?: string;
  acceptRoleId?: string;
  thumbnailUrl?: string;
  imageUrl?: string;
  enabled?: boolean;
}): Promise<{ ok: boolean; panelMessageId?: string; mode?: string; questionCount?: number; error?: string }> {
  const existing = getStaffApplyConfig(params.guild.id);
  const mode: 'dm' | 'ticket' | 'modal' =
    params.mode === 'ticket' || params.mode === 'modal' || params.mode === 'dm'
      ? params.mode
      : existing?.mode || 'dm';

  const questions =
    Array.isArray(params.questions) && params.questions.length > 0
      ? params.questions.map((q) => String(q || '').trim()).filter(Boolean).slice(0, mode === 'modal' ? 5 : 15)
      : (() => {
          try {
            const saved = JSON.parse(existing?.questions_json || '[]') as string[];
            return saved.length > 0 ? saved : DEFAULT_STAFF_QUESTIONS;
          } catch {
            return DEFAULT_STAFF_QUESTIONS;
          }
        })();

  const title = (params.title || existing?.title || '📋 التقديم على فريق الإدارة').slice(0, 200);
  const description = (
    params.description ||
    existing?.description ||
    `اضغط الزر بالأسفل لبدء التقديم (${
      mode === 'dm'
        ? 'سأرسلك الأسئلة سؤالاً بسؤال في الخاص'
        : mode === 'modal'
          ? 'ستظهر لك استمارة فورية لتعبئتها'
          : 'سيُفتح لك تكت تقديم خاص للإجابة على الأسئلة'
    }) أو اكتب لي «أبغى أقدم إدارة».`
  ).slice(0, 1500);

  const reviewChannelId = params.reviewChannelId ?? existing?.review_channel_id ?? '';
  const panelChannelId = params.panelChannel?.id ?? existing?.panel_channel_id ?? '';
  const ticketCategoryId = params.ticketCategoryId ?? existing?.ticket_category_id ?? '';
  const acceptRoleId = params.acceptRoleId ?? existing?.accept_role_id ?? '';

  db.prepare(
    `INSERT INTO discord_staff_apply_config
     (guild_id, enabled, mode, title, description, questions_json, review_channel_id, panel_channel_id, ticket_category_id, accept_role_id, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(guild_id) DO UPDATE SET
       enabled = excluded.enabled,
       mode = excluded.mode,
       title = excluded.title,
       description = excluded.description,
       questions_json = excluded.questions_json,
       review_channel_id = excluded.review_channel_id,
       panel_channel_id = excluded.panel_channel_id,
       ticket_category_id = excluded.ticket_category_id,
       accept_role_id = excluded.accept_role_id,
       updated_at = excluded.updated_at`
  ).run(
    params.guild.id,
    (params.enabled ?? true) ? 1 : 0,
    mode,
    title,
    description,
    JSON.stringify(questions),
    reviewChannelId,
    panelChannelId,
    ticketCategoryId,
    acceptRoleId,
    new Date().toISOString()
  );

  const cleanApplyDesc = formatStructuredLines(description, true).slice(0, 3900);
  let panelMessageId: string | undefined;
  if (params.panelChannel && 'send' in params.panelChannel && typeof params.panelChannel.send === 'function') {
    const eb = new EmbedBuilder()
      .setColor(0x2563eb)
      .setTitle(title)
      .setDescription(cleanApplyDesc)
      .addFields({ name: 'عدد الأسئلة', value: `${questions.length} سؤال`, inline: true })
      .addFields({
        name: 'طريقة التقديم',
        value: mode === 'dm' ? 'مقابلة سؤال بسؤال في الخاص' : mode === 'modal' ? 'استمارة فورية' : 'تكت تقديم خاص',
        inline: true,
      })
      .setFooter({ text: params.guild.name })
      .setTimestamp();

    if (params.thumbnailUrl && /^https?:\/\//i.test(params.thumbnailUrl.trim())) {
      eb.setThumbnail(params.thumbnailUrl.trim());
    }
    if (params.imageUrl && /^https?:\/\//i.test(params.imageUrl.trim())) {
      eb.setImage(params.imageUrl.trim());
    }

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(`tiro_staff_apply:${params.guild.id}`)
        .setLabel('التقديم على الإدارة')
        .setEmoji('📝')
        .setStyle(ButtonStyle.Primary)
    );

    const sent = await params.panelChannel
      .send({ embeds: [eb], components: [row], allowedMentions: { parse: [] } })
      .catch(() => null);
    if (sent) panelMessageId = sent.id;
  }

  recordBotAction(
    params.guild.id,
    'staff_apply_setup',
    `فعّلت نظام التقديم للإدارة (${mode}، ${questions.length} أسئلة)`,
    { mode, reviewChannelId, panelChannelId, acceptRoleId }
  );

  return { ok: true, panelMessageId, mode, questionCount: questions.length };
}

async function submitFinalStaffApplication(
  client: Client,
  guildId: string,
  userId: string,
  username: string,
  mode: string,
  questions: string[],
  answers: string[]
): Promise<{ ok: boolean; applicationId?: number; error?: string }> {
  const cfg = getStaffApplyConfig(guildId);
  const now = new Date().toISOString();

  const info = db
    .prepare(
      `INSERT INTO discord_staff_applications (guild_id, user_id, username, mode, answers_json, status, created_at)
       VALUES (?, ?, ?, ?, ?, 'pending', ?)`
    )
    .run(guildId, userId, username, mode, JSON.stringify({ questions, answers }), now);
  const appId = Number(info.lastInsertRowid);

  const guild = client.guilds.cache.get(guildId) ?? (await client.guilds.fetch(guildId).catch(() => null));
  if (guild && cfg?.review_channel_id) {
    const revCh =
      guild.channels.cache.get(cfg.review_channel_id) ??
      (await guild.channels.fetch(cfg.review_channel_id).catch(() => null));
    if (revCh && revCh.isTextBased() && 'send' in revCh) {
      const eb = new EmbedBuilder()
        .setColor(0xf59e0b)
        .setTitle(`📝 طلب تقديم إداري جديد #${appId}`)
        .setDescription(`**المتقدم:** <@${userId}> (${username})\n**الطريقة:** ${mode}`)
        .setTimestamp();

      for (let i = 0; i < questions.length && i < 20; i++) {
        eb.addFields({
          name: `${i + 1}. ${questions[i].slice(0, 240)}`,
          value: (answers[i] || 'بدون إجابة').slice(0, 1000),
          inline: false,
        });
      }

      const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`tiro_app_decision:accept:${appId}`)
          .setLabel('قبول')
          .setEmoji('✅')
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId(`tiro_app_decision:reject:${appId}`)
          .setLabel('رفض')
          .setEmoji('❌')
          .setStyle(ButtonStyle.Danger)
      );

      const sent = await revCh
        .send({ embeds: [eb], components: [row], allowedMentions: { parse: [] } })
        .catch(() => null);
      if (sent) {
        db.prepare('UPDATE discord_staff_applications SET review_message_id = ? WHERE id = ?').run(
          sent.id,
          appId
        );
      }
    }
  }

  return { ok: true, applicationId: appId };
}

export async function startStaffApplicationFlow(
  client: Client,
  guild: Guild,
  userId: string,
  username: string,
  overrideMode?: 'dm' | 'ticket' | 'modal'
): Promise<{ ok: boolean; mode?: string; channelId?: string; message?: string; error?: string }> {
  const cfg = getStaffApplyConfig(guild.id);
  if (!cfg || !cfg.enabled) {
    return { ok: false, error: 'نظام التقديم على الإدارة غير مفعّل في هذا السيرفر بعد.' };
  }
  const mode = overrideMode || cfg.mode || 'dm';
  let questions: string[] = DEFAULT_STAFF_QUESTIONS;
  try {
    const parsed = JSON.parse(cfg.questions_json || '[]') as string[];
    if (parsed.length > 0) questions = parsed;
  } catch {
    questions = DEFAULT_STAFF_QUESTIONS;
  }

  // Cancel any older active session for same user in this guild
  db.prepare(
    `UPDATE discord_staff_app_sessions SET status = 'cancelled', updated_at = ? WHERE guild_id = ? AND user_id = ? AND status = 'active'`
  ).run(new Date().toISOString(), guild.id, userId);

  if (mode === 'dm') {
    const user = await client.users.fetch(userId).catch(() => null);
    if (!user) return { ok: false, error: 'تعذر الوصول إلى حسابك لإرسال الخاص.' };
    try {
      const dm = await user.createDM();
      await dm.send(
        `📝 **بدأ التقديم على الإدارة في سيرفر ${guild.name}** (${questions.length} أسئلة — أجب على كل سؤال برسالة واحدة، أو اكتب **إلغاء** للتراجع)\n\n**السؤال 1/${questions.length}:**\n${questions[0]}`
      );
    } catch {
      return { ok: false, error: 'الخاص لديك مغلق! افتح الرسائل الخاصة (DMs) وأعد المحاولة.' };
    }
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO discord_staff_app_sessions (guild_id, user_id, mode, ticket_channel_id, questions_json, answers_json, current_index, status, created_at, updated_at)
       VALUES (?, ?, 'dm', '', ?, '[]', 0, 'active', ?, ?)`
    ).run(guild.id, userId, JSON.stringify(questions), now, now);

    return { ok: true, mode: 'dm', message: 'أرسلت لك أول سؤال في الخاص! بالتوفيق.' };
  }

  // Ticket mode: create private application ticket channel & ask Q1
  const me = guild.members.me ?? (await guild.members.fetchMe().catch(() => null));
  if (!me?.permissions.has(PermissionFlagsBits.ManageChannels)) {
    return { ok: false, error: 'البوت لا يملك صلاحية إنشاء روم التقديم.' };
  }
  const safeName = username.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 14) || 'user';
  const parentId =
    cfg.ticket_category_id && guild.channels.cache.get(cfg.ticket_category_id)?.type === ChannelType.GuildCategory
      ? cfg.ticket_category_id
      : undefined;

  const ch = await guild.channels
    .create({
      name: `apply-${safeName}`,
      type: ChannelType.GuildText,
      parent: parentId,
      permissionOverwrites: [
        { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
        {
          id: userId,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory,
          ],
        },
        {
          id: me.id,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ManageChannels,
            PermissionFlagsBits.ReadMessageHistory,
          ],
        },
      ],
      topic: `Staff application for ${username} (${userId})`,
    })
    .catch(() => null);

  if (!ch) return { ok: false, error: 'تعذر إنشاء تكت التقديم.' };

  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO discord_staff_app_sessions (guild_id, user_id, mode, ticket_channel_id, questions_json, answers_json, current_index, status, created_at, updated_at)
     VALUES (?, ?, 'ticket', ?, ?, '[]', 0, 'active', ?, ?)`
  ).run(guild.id, userId, ch.id, JSON.stringify(questions), now, now);

  await ch
    .send({
      content: `👋 أهلاً بك <@${userId}>! هذا تكت تقديمك على الإدارة (${questions.length} أسئلة — أجب على كل سؤال أو اكتب **إلغاء**)\n\n**السؤال 1/${questions.length}:**\n${questions[0]}`,
      allowedMentions: { users: [userId] },
    })
    .catch(() => {});

  return {
    ok: true,
    mode: 'ticket',
    channelId: ch.id,
    message: `تم فتح تكت تقديمك في <#${ch.id}>!`,
  };
}

export async function handleStaffAppButtonInteraction(
  interaction: ButtonInteraction
): Promise<boolean> {
  if (interaction.customId.startsWith('tiro_staff_apply:')) {
    const guildId = interaction.customId.split(':')[1] || interaction.guildId || '';
    const guild =
      interaction.guild ?? (await interaction.client.guilds.fetch(guildId).catch(() => null));
    if (!guild) {
      await interaction.reply({ content: '⚠️ تعذر العثور على السيرفر.', ephemeral: true }).catch(() => {});
      return true;
    }
    const cfg = getStaffApplyConfig(guild.id);
    if (!cfg || !cfg.enabled) {
      await interaction.reply({ content: '⚠️ التقديم على الإدارة متوقف حالياً.', ephemeral: true }).catch(() => {});
      return true;
    }

    if (cfg.mode === 'modal') {
      let questions: string[] = DEFAULT_STAFF_QUESTIONS.slice(0, 5);
      try {
        const parsed = JSON.parse(cfg.questions_json || '[]') as string[];
        if (parsed.length > 0) questions = parsed.slice(0, 5);
      } catch {
        // default
      }
      const modal = new ModalBuilder()
        .setCustomId(`tiro_app_modal:${guild.id}`)
        .setTitle(cfg.title.slice(0, 45) || 'التقديم على الإدارة');
      questions.forEach((q, idx) => {
        const input = new TextInputBuilder()
          .setCustomId(`q_${idx}`)
          .setLabel(q.slice(0, 45))
          .setPlaceholder(q.slice(0, 100))
          .setStyle(idx >= 3 ? TextInputStyle.Paragraph : TextInputStyle.Short)
          .setRequired(true)
          .setMaxLength(800);
        modal.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(input));
      });
      await interaction.showModal(modal).catch(() => {});
      return true;
    }

    await interaction.deferReply({ ephemeral: true }).catch(() => {});
    const res = await startStaffApplicationFlow(
      interaction.client,
      guild,
      interaction.user.id,
      interaction.user.tag
    );
    await interaction
      .editReply({ content: res.ok ? `✅ ${res.message}` : `⚠️ ${res.error}` })
      .catch(() => {});
    return true;
  }

  if (interaction.customId.startsWith('tiro_app_decision:')) {
    const [, decision, idStr] = interaction.customId.split(':');
    const appId = Number(idStr);
    if (!interaction.guild || !Number.isInteger(appId)) return true;

    const actor = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
    const isStaff =
      actor?.permissions.has(PermissionFlagsBits.Administrator) ||
      actor?.permissions.has(PermissionFlagsBits.ManageRoles) ||
      actor?.permissions.has(PermissionFlagsBits.ManageGuild);
    if (!isStaff) {
      await interaction
        .reply({ content: '⚠️ فقط الإدارة يمكنها قبول أو رفض طلبات التقديم.', ephemeral: true })
        .catch(() => {});
      return true;
    }

    const row = db
      .prepare('SELECT * FROM discord_staff_applications WHERE id = ? AND guild_id = ?')
      .get(appId, interaction.guild.id) as
      | { id: number; user_id: string; username: string; status: string }
      | undefined;
    if (!row || row.status !== 'pending') {
      await interaction
        .reply({ content: 'تم البت في هذا الطلب مسبقاً.', ephemeral: true })
        .catch(() => {});
      return true;
    }

    const accepted = decision === 'accept';
    db.prepare(
      `UPDATE discord_staff_applications SET status = ?, reviewer_id = ?, decided_at = ? WHERE id = ?`
    ).run(accepted ? 'accepted' : 'rejected', interaction.user.id, new Date().toISOString(), appId);

    const cfg = getStaffApplyConfig(interaction.guild.id);
    if (accepted && cfg?.accept_role_id) {
      const targetMember = await interaction.guild.members.fetch(row.user_id).catch(() => null);
      if (targetMember) {
        await targetMember.roles.add(cfg.accept_role_id, `Staff application #${appId} accepted`).catch(() => {});
      }
    }

    const applicantUser = await interaction.client.users.fetch(row.user_id).catch(() => null);
    if (applicantUser) {
      const dm = await applicantUser.createDM().catch(() => null);
      await dm
        ?.send(
          accepted
            ? `🎉 مبروك! تم **قبول** طلبك الإداري رقم #${appId} في سيرفر **${interaction.guild.name}**!`
            : `نعتذر لك، تم **رفض** طلبك الإداري رقم #${appId} في سيرفر **${interaction.guild.name}**. حظاً أوفر في المرة القادمة!`
        )
        .catch(() => {});
    }

    const disabledRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(`tiro_app_done:${appId}`)
        .setLabel(accepted ? `تم القبول بواسطة ${interaction.user.username}` : `تم الرفض بواسطة ${interaction.user.username}`)
        .setStyle(accepted ? ButtonStyle.Success : ButtonStyle.Danger)
        .setDisabled(true)
    );
    await interaction.update({ components: [disabledRow] }).catch(() => {});
    return true;
  }

  return false;
}

export async function handleStaffAppModalSubmit(
  interaction: ModalSubmitInteraction
): Promise<boolean> {
  if (!interaction.customId.startsWith('tiro_app_modal:')) return false;
  const guildId = interaction.customId.split(':')[1] || interaction.guildId || '';
  const cfg = getStaffApplyConfig(guildId);
  if (!cfg) return true;

  let questions: string[] = DEFAULT_STAFF_QUESTIONS.slice(0, 5);
  try {
    const parsed = JSON.parse(cfg.questions_json || '[]') as string[];
    if (parsed.length > 0) questions = parsed.slice(0, 5);
  } catch {
    // default
  }
  const answers = questions.map((_q, idx) =>
    interaction.fields.getTextInputValue(`q_${idx}`).trim()
  );

  await interaction.deferReply({ ephemeral: true }).catch(() => {});
  const res = await submitFinalStaffApplication(
    interaction.client,
    guildId,
    interaction.user.id,
    interaction.user.tag,
    'modal',
    questions,
    answers
  );
  await interaction
    .editReply({
      content: res.ok
        ? `✅ تم إرسال طلب تقديمك رقم #${res.applicationId} للإدارة بنجاح!`
        : `⚠️ ${res.error || 'تعذر إرسال الطلب.'}`,
    })
    .catch(() => {});
  return true;
}

export async function handleStaffAppMessageResponse(message: Message): Promise<boolean> {
  if (message.author.bot) return false;
  const isDm = !message.guild;

  const session = isDm
    ? (db
        .prepare(
          `SELECT * FROM discord_staff_app_sessions WHERE user_id = ? AND mode = 'dm' AND status = 'active' ORDER BY id DESC LIMIT 1`
        )
        .get(message.author.id) as
        | {
            id: number;
            guild_id: string;
            user_id: string;
            mode: string;
            ticket_channel_id: string;
            questions_json: string;
            answers_json: string;
            current_index: number;
          }
        | undefined)
    : (db
        .prepare(
          `SELECT * FROM discord_staff_app_sessions WHERE guild_id = ? AND user_id = ? AND mode = 'ticket' AND ticket_channel_id = ? AND status = 'active' LIMIT 1`
        )
        .get(message.guild!.id, message.author.id, message.channel.id) as
        | {
            id: number;
            guild_id: string;
            user_id: string;
            mode: string;
            ticket_channel_id: string;
            questions_json: string;
            answers_json: string;
            current_index: number;
          }
        | undefined);

  if (!session) return false;

  const content = message.content.trim();
  if (!content) return false;

  if (/^(إلغاء|الغاء|cancel|stop)$/i.test(content)) {
    db.prepare(`UPDATE discord_staff_app_sessions SET status = 'cancelled', updated_at = ? WHERE id = ?`).run(
      new Date().toISOString(),
      session.id
    );
    await message.reply('تم إلغاء جلسة التقديم الإداري.').catch(() => {});
    return true;
  }

  let questions: string[] = [];
  let answers: string[] = [];
  try {
    questions = JSON.parse(session.questions_json || '[]') as string[];
    answers = JSON.parse(session.answers_json || '[]') as string[];
  } catch {
    return false;
  }

  answers.push(content.slice(0, 1000));
  const nextIdx = session.current_index + 1;

  if (nextIdx < questions.length) {
    db.prepare(
      `UPDATE discord_staff_app_sessions SET answers_json = ?, current_index = ?, updated_at = ? WHERE id = ?`
    ).run(JSON.stringify(answers), nextIdx, new Date().toISOString(), session.id);

    await message
      .reply(`**السؤال ${nextIdx + 1}/${questions.length}:**\n${questions[nextIdx]}`)
      .catch(() => {});
    return true;
  }

  db.prepare(
    `UPDATE discord_staff_app_sessions SET answers_json = ?, current_index = ?, status = 'completed', updated_at = ? WHERE id = ?`
  ).run(JSON.stringify(answers), nextIdx, new Date().toISOString(), session.id);

  const submitted = await submitFinalStaffApplication(
    message.client,
    session.guild_id,
    session.user_id,
    message.author.tag,
    session.mode,
    questions,
    answers
  );
  await message
    .reply(
      `✅ تم إرسال طلب تقديمك رقم **#${submitted.applicationId}** إلى فريق الإدارة بنجاح! سأبلغك بالقرار في الخاص فور المراجعة.`
    )
    .catch(() => {});
  return true;
}

// ==========================================
// 4. RAMADAN COUNTDOWN (Hijri Um al-Qura) & WORLD TIME
// ==========================================

function getHijriParts(date: Date): { year: number; month: number; day: number } {
  const fmt = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', {
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const parts = fmt.formatToParts(date);
  return {
    day: Number(parts.find((p) => p.type === 'day')?.value || 1),
    month: Number(parts.find((p) => p.type === 'month')?.value || 1),
    year: Number(parts.find((p) => p.type === 'year')?.value || 1448),
  };
}

function findNextHijriMonthStart(targetMonth: number, targetDay = 1): {
  date: Date;
  hijriYear: number;
  daysRemaining: number;
  isCurrentlyInMonth: boolean;
} {
  const now = new Date();
  const todayUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const cur = getHijriParts(todayUtc);
  const isCurrentlyInMonth = cur.month === targetMonth;

  // Walk forward up to 380 days to find exact Um al-Qura transition (ultra fast, <1ms)
  for (let d = 0; d <= 380; d++) {
    const candidate = new Date(todayUtc.getTime() + d * 86_400_000);
    const p = getHijriParts(candidate);
    if (d === 0 && targetDay === 1 && isCurrentlyInMonth) continue;
    if (p.month === targetMonth && p.day === targetDay) {
      return {
        date: candidate,
        hijriYear: p.year,
        daysRemaining: d,
        isCurrentlyInMonth,
      };
    }
  }
  return {
    date: new Date(todayUtc.getTime() + 30 * 86_400_000),
    hijriYear: cur.year,
    daysRemaining: 30,
    isCurrentlyInMonth,
  };
}

export function getIslamicEventsCountdown(): {
  todayGregorian: string;
  todayHijri: string;
  ramadan: { daysRemaining: number; expectedDate: string; hijriYear: number; isCurrentlyRamadan: boolean };
  eidAlFitr: { daysRemaining: number; expectedDate: string; hijriYear: number };
  eidAlAdha: { daysRemaining: number; expectedDate: string; hijriYear: number };
} {
  const now = new Date();
  const cur = getHijriParts(now);
  const ram = findNextHijriMonthStart(9, 1);
  const fitr = findNextHijriMonthStart(10, 1);
  const adha = findNextHijriMonthStart(12, 10);

  return {
    todayGregorian: now.toISOString().split('T')[0],
    todayHijri: `${cur.day}/${cur.month}/${cur.year} هـ`,
    ramadan: {
      daysRemaining: ram.daysRemaining,
      expectedDate: ram.date.toISOString().split('T')[0],
      hijriYear: ram.hijriYear,
      isCurrentlyRamadan: ram.isCurrentlyInMonth,
    },
    eidAlFitr: {
      daysRemaining: fitr.daysRemaining,
      expectedDate: fitr.date.toISOString().split('T')[0],
      hijriYear: fitr.hijriYear,
    },
    eidAlAdha: {
      daysRemaining: adha.daysRemaining,
      expectedDate: adha.date.toISOString().split('T')[0],
      hijriYear: adha.hijriYear,
    },
  };
}

export async function getWorldTimeForPlace(placeQuery: string): Promise<{
  ok: boolean;
  place?: string;
  country?: string;
  timezone?: string;
  localTime?: string;
  localDate?: string;
  weekday?: string;
  error?: string;
}> {
  const clean = placeQuery.trim();
  if (!clean) return { ok: false, error: 'يرجى تحديد اسم المدينة أو الدولة.' };

  const quickTz: Record<string, { name: string; tz: string }> = {
    الجزائر: { name: 'الجزائر العاصمة', tz: 'Africa/Algiers' },
    algeria: { name: 'Algiers', tz: 'Africa/Algiers' },
    المغرب: { name: 'الرباط', tz: 'Africa/Casablanca' },
    تونس: { name: 'تونس', tz: 'Africa/Tunis' },
    مصر: { name: 'القاهرة', tz: 'Africa/Cairo' },
    القاهرة: { name: 'القاهرة', tz: 'Africa/Cairo' },
    السعودية: { name: 'الرياض', tz: 'Asia/Riyadh' },
    الرياض: { name: 'الرياض', tz: 'Asia/Riyadh' },
    مكة: { name: 'مكة المكرمة', tz: 'Asia/Riyadh' },
    الإمارات: { name: 'دبي', tz: 'Asia/Dubai' },
    دبي: { name: 'دبي', tz: 'Asia/Dubai' },
    العراق: { name: 'بغداد', tz: 'Asia/Baghdad' },
    بغداد: { name: 'بغداد', tz: 'Asia/Baghdad' },
    الأردن: { name: 'عمّان', tz: 'Asia/Amman' },
    فلسطين: { name: 'القدس', tz: 'Asia/Jerusalem' },
    سوريا: { name: 'دمشق', tz: 'Asia/Damascus' },
    لبنان: { name: 'بيروت', tz: 'Asia/Beirut' },
    الكويت: { name: 'الكويت', tz: 'Asia/Kuwait' },
    قطر: { name: 'الدوحة', tz: 'Asia/Qatar' },
    البحرين: { name: 'المنامة', tz: 'Asia/Bahrain' },
    عمان: { name: 'مسقط', tz: 'Asia/Muscat' },
    اليمن: { name: 'صنعاء', tz: 'Asia/Aden' },
    ليبيا: { name: 'طرابلس', tz: 'Africa/Tripoli' },
    السودان: { name: 'الخرطوم', tz: 'Africa/Khartoum' },
    موريتانيا: { name: 'نواكشوط', tz: 'Africa/Nouakchott' },
    فرنسا: { name: 'باريس', tz: 'Europe/Paris' },
    باريس: { name: 'باريس', tz: 'Europe/Paris' },
    لندن: { name: 'لندن', tz: 'Europe/London' },
    نيويورك: { name: 'نيويورك', tz: 'America/New_York' },
    تركيا: { name: 'إسطنبول', tz: 'Europe/Istanbul' },
    إسطنبول: { name: 'إسطنبول', tz: 'Europe/Istanbul' },
    اليابان: { name: 'طوكيو', tz: 'Asia/Tokyo' },
    طوكيو: { name: 'طوكيو', tz: 'Asia/Tokyo' },
  };

  let resolvedName = clean;
  let country: string | undefined;
  let tz = quickTz[clean.toLowerCase()]?.tz || quickTz[clean]?.tz;
  if (tz) resolvedName = quickTz[clean.toLowerCase()]?.name || quickTz[clean]?.name || clean;

  if (!tz) {
    try {
      const geoRes = await fetch(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(clean)}&count=1&language=ar&format=json`,
        { signal: AbortSignal.timeout(5000) }
      );
      if (geoRes.ok) {
        const data = (await geoRes.json()) as {
          results?: Array<{ name: string; country?: string; timezone?: string }>;
        };
        const hit = data.results?.[0];
        if (hit?.timezone) {
          resolvedName = hit.name;
          country = hit.country;
          tz = hit.timezone;
        }
      }
    } catch {
      // fall through
    }
  }

  if (!tz) {
    return { ok: false, error: `لم أتمكن من تحديد المنطقة الزمنية لـ «${clean}».` };
  }

  const now = new Date();
  const timeFmt = new Intl.DateTimeFormat('ar-EG', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
  const dateFmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const weekdayFmt = new Intl.DateTimeFormat('ar-EG', {
    timeZone: tz,
    weekday: 'long',
  });

  return {
    ok: true,
    place: resolvedName,
    country,
    timezone: tz,
    localTime: timeFmt.format(now),
    localDate: dateFmt.format(now),
    weekday: weekdayFmt.format(now),
  };
}

// ==========================================
// 6. PER-CHANNEL AUTO-REACTIONS, BOT SPEAK LOCKS, & AUTO-EMBED FEEDS
// ==========================================

db.exec(`
  CREATE TABLE IF NOT EXISTS discord_channel_auto_reactions (
    channel_id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    emojis_json TEXT NOT NULL DEFAULT '[]',
    ignore_bots INTEGER NOT NULL DEFAULT 1,
    created_by TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS discord_bot_channel_access (
    guild_id TEXT PRIMARY KEY,
    allowed_channel_ids_json TEXT NOT NULL DEFAULT '[]',
    blocked_channel_ids_json TEXT NOT NULL DEFAULT '[]',
    configured_by TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS discord_channel_embed_feeds (
    channel_id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1,
    embed_title TEXT NOT NULL DEFAULT '💡 مشاركة جديدة',
    embed_color TEXT NOT NULL DEFAULT '#3b82f6',
    mention_author INTEGER NOT NULL DEFAULT 1,
    show_author_avatar INTEGER NOT NULL DEFAULT 1,
    delete_original INTEGER NOT NULL DEFAULT 1,
    auto_thread INTEGER NOT NULL DEFAULT 0,
    exclusive_vote INTEGER NOT NULL DEFAULT 1,
    show_counts INTEGER NOT NULL DEFAULT 1,
    footer_text TEXT NOT NULL DEFAULT '',
    buttons_json TEXT NOT NULL DEFAULT '[]',
    created_by TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS discord_channel_embed_posts (
    message_id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    author_user_id TEXT NOT NULL,
    buttons_json TEXT NOT NULL DEFAULT '[]',
    exclusive_vote INTEGER NOT NULL DEFAULT 1,
    show_counts INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS discord_channel_embed_votes (
    message_id TEXT NOT NULL,
    button_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    voted_at TEXT NOT NULL,
    PRIMARY KEY (message_id, button_id, user_id)
  );
`);

// ── 6A. Per-Channel Auto-Reactions ──────────────────────────────────────────

export interface ChannelAutoReactionRow {
  channel_id: string;
  guild_id: string;
  emojis_json: string;
  ignore_bots: number;
  created_by: string;
  updated_at: string;
}

export function getChannelAutoReaction(channelId: string): ChannelAutoReactionRow | null {
  return (
    (db
      .prepare('SELECT * FROM discord_channel_auto_reactions WHERE channel_id = ?')
      .get(channelId) as ChannelAutoReactionRow | undefined) ?? null
  );
}

export function listGuildAutoReactions(guildId: string): ChannelAutoReactionRow[] {
  return db
    .prepare('SELECT * FROM discord_channel_auto_reactions WHERE guild_id = ? ORDER BY updated_at DESC')
    .all(guildId) as ChannelAutoReactionRow[];
}

export function upsertChannelAutoReaction(params: {
  guildId: string;
  channelId: string;
  emojis: string[];
  ignoreBots?: boolean;
  createdBy: string;
}): ChannelAutoReactionRow {
  const cleanEmojis = Array.from(
    new Set(params.emojis.map((e) => String(e || '').trim()).filter(Boolean))
  ).slice(0, 12);
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO discord_channel_auto_reactions (channel_id, guild_id, emojis_json, ignore_bots, created_by, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(channel_id) DO UPDATE SET
       guild_id = excluded.guild_id,
       emojis_json = excluded.emojis_json,
       ignore_bots = excluded.ignore_bots,
       created_by = excluded.created_by,
       updated_at = excluded.updated_at`
  ).run(
    params.channelId,
    params.guildId,
    JSON.stringify(cleanEmojis),
    (params.ignoreBots ?? true) ? 1 : 0,
    params.createdBy,
    now
  );
  recordBotAction(
    params.guildId,
    'channel_auto_react',
    `تفعيل رياكشنات تلقائية في <#${params.channelId}>: ${cleanEmojis.join(' ')}`,
    { channelId: params.channelId, emojis: cleanEmojis }
  );
  return getChannelAutoReaction(params.channelId)!;
}

export function removeChannelAutoReaction(channelId: string): boolean {
  const res = db
    .prepare('DELETE FROM discord_channel_auto_reactions WHERE channel_id = ?')
    .run(channelId);
  return res.changes > 0;
}

export async function applyChannelAutoReactionsToMessage(msg: Message, isReplacementBotMsg = false): Promise<void> {
  if (!msg.guild) return;
  const rule = getChannelAutoReaction(msg.channelId);
  if (!rule) return;
  if (!isReplacementBotMsg && rule.ignore_bots && msg.author.bot) return;

  let emojis: string[] = [];
  try {
    emojis = JSON.parse(rule.emojis_json || '[]') as string[];
  } catch {
    emojis = [];
  }
  for (const rawEmoji of emojis.slice(0, 10)) {
    const resolved = resolveEmojiForReact(msg.guild, rawEmoji);
    const token = resolved || rawEmoji;
    await msg.react(token).catch(() => {});
  }
}

// ── 6B. Bot Channel Speak Access (Block Specific Channels / Lock to Specific Channel(s)) ──

export interface BotChannelAccessState {
  guildId: string;
  allowedChannelIds: string[];
  blockedChannelIds: string[];
  configuredBy: string;
  updatedAt: string;
}

function safeParseIdArray(raw?: string | null): string[] {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return Array.from(new Set(arr.map((x) => String(x || '').trim()).filter((x) => /^\d{15,22}$/.test(x))));
  } catch {
    return [];
  }
}

export function getBotChannelAccess(guildId: string): BotChannelAccessState {
  const row = db
    .prepare('SELECT * FROM discord_bot_channel_access WHERE guild_id = ?')
    .get(guildId) as
    | {
        guild_id: string;
        allowed_channel_ids_json: string;
        blocked_channel_ids_json: string;
        configured_by: string;
        updated_at: string;
      }
    | undefined;

  return {
    guildId,
    allowedChannelIds: safeParseIdArray(row?.allowed_channel_ids_json),
    blockedChannelIds: safeParseIdArray(row?.blocked_channel_ids_json),
    configuredBy: row?.configured_by || '',
    updatedAt: row?.updated_at || '',
  };
}

export function updateBotChannelAccess(
  guildId: string,
  patch: {
    allowedChannelIds?: string[];
    blockedChannelIds?: string[];
    configuredBy?: string;
  }
): BotChannelAccessState {
  const cur = getBotChannelAccess(guildId);
  const nextAllowed = Array.from(
    new Set((patch.allowedChannelIds ?? cur.allowedChannelIds).filter((id) => /^\d{15,22}$/.test(id)))
  );
  const nextBlocked = Array.from(
    new Set((patch.blockedChannelIds ?? cur.blockedChannelIds).filter((id) => /^\d{15,22}$/.test(id)))
  );
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO discord_bot_channel_access (guild_id, allowed_channel_ids_json, blocked_channel_ids_json, configured_by, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(guild_id) DO UPDATE SET
       allowed_channel_ids_json = excluded.allowed_channel_ids_json,
       blocked_channel_ids_json = excluded.blocked_channel_ids_json,
       configured_by = excluded.configured_by,
       updated_at = excluded.updated_at`
  ).run(
    guildId,
    JSON.stringify(nextAllowed),
    JSON.stringify(nextBlocked),
    patch.configuredBy || cur.configuredBy || '',
    now
  );

  return getBotChannelAccess(guildId);
}

export function canBotSpeakInChannel(
  guildId: string,
  channelId: string
): {
  allowed: boolean;
  reason?: 'blocked' | 'not_in_allowlist';
  allowedChannelIds: string[];
  blockedChannelIds: string[];
} {
  const legacyMuted = db
    .prepare('SELECT channel_id FROM discord_muted_channels WHERE channel_id = ?')
    .get(channelId) as { channel_id: string } | undefined;
  const access = getBotChannelAccess(guildId);

  if (legacyMuted || access.blockedChannelIds.includes(channelId)) {
    return {
      allowed: false,
      reason: 'blocked',
      allowedChannelIds: access.allowedChannelIds,
      blockedChannelIds: access.blockedChannelIds,
    };
  }
  if (access.allowedChannelIds.length > 0 && !access.allowedChannelIds.includes(channelId)) {
    return {
      allowed: false,
      reason: 'not_in_allowlist',
      allowedChannelIds: access.allowedChannelIds,
      blockedChannelIds: access.blockedChannelIds,
    };
  }
  return {
    allowed: true,
    allowedChannelIds: access.allowedChannelIds,
    blockedChannelIds: access.blockedChannelIds,
  };
}

// ── 6C. Auto-Embed Channel Feed (Suggestions/Posts -> Embed + Author Mention + 2 Custom Buttons) ──

export interface ChannelEmbedButtonSpec {
  id: string;
  label?: string;
  emoji?: string;
  style?: 'primary' | 'secondary' | 'success' | 'danger';
  replyText?: string;
}

export interface ChannelEmbedFeedRow {
  channel_id: string;
  guild_id: string;
  enabled: number;
  embed_title: string;
  embed_color: string;
  mention_author: number;
  show_author_avatar: number;
  delete_original: number;
  auto_thread: number;
  exclusive_vote: number;
  show_counts: number;
  footer_text: string;
  buttons_json: string;
  created_by: string;
  updated_at: string;
}

const DEFAULT_FEED_BUTTONS: ChannelEmbedButtonSpec[] = [
  { id: 'btn_agree', label: 'أؤيد', emoji: '👍', style: 'success' },
  { id: 'btn_disagree', label: 'أعارض', emoji: '👎', style: 'danger' },
];

export function getChannelEmbedFeed(channelId: string): ChannelEmbedFeedRow | null {
  return (
    (db
      .prepare('SELECT * FROM discord_channel_embed_feeds WHERE channel_id = ?')
      .get(channelId) as ChannelEmbedFeedRow | undefined) ?? null
  );
}

export function listGuildEmbedFeeds(guildId: string): ChannelEmbedFeedRow[] {
  return db
    .prepare('SELECT * FROM discord_channel_embed_feeds WHERE guild_id = ? ORDER BY updated_at DESC')
    .all(guildId) as ChannelEmbedFeedRow[];
}

export function upsertChannelEmbedFeed(params: {
  guildId: string;
  channelId: string;
  enabled?: boolean;
  embedTitle?: string;
  embedColor?: string;
  mentionAuthor?: boolean;
  showAuthorAvatar?: boolean;
  deleteOriginal?: boolean;
  autoThread?: boolean;
  exclusiveVote?: boolean;
  showCounts?: boolean;
  footerText?: string;
  buttons?: Array<{
    label?: string;
    emoji?: string;
    style?: 'primary' | 'secondary' | 'success' | 'danger';
    replyText?: string;
  }>;
  createdBy: string;
}): ChannelEmbedFeedRow {
  const existing = getChannelEmbedFeed(params.channelId);
  const existingButtons: ChannelEmbedButtonSpec[] = (() => {
    try {
      const parsed = JSON.parse(existing?.buttons_json || '[]') as ChannelEmbedButtonSpec[];
      return parsed.length > 0 ? parsed : DEFAULT_FEED_BUTTONS;
    } catch {
      return DEFAULT_FEED_BUTTONS;
    }
  })();

  const buttons: ChannelEmbedButtonSpec[] =
    Array.isArray(params.buttons) && params.buttons.length > 0
      ? params.buttons
          .slice(0, 5)
          .map((b, i) => {
            const label = typeof b.label === 'string' ? b.label.trim().slice(0, 60) : '';
            const emoji = typeof b.emoji === 'string' ? b.emoji.trim().slice(0, 64) : '';
            if (!label && !emoji) return null;
            const style: 'primary' | 'secondary' | 'success' | 'danger' =
              b.style === 'success' || b.style === 'danger' || b.style === 'secondary' || b.style === 'primary'
                ? b.style
                : i === 0
                  ? 'success'
                  : i === 1
                    ? 'danger'
                    : 'primary';
            return {
              id: `btn_${i + 1}_${crypto.randomBytes(3).toString('hex')}`,
              ...(label ? { label } : {}),
              ...(emoji ? { emoji } : {}),
              style,
              ...(typeof b.replyText === 'string' && b.replyText.trim()
                ? { replyText: b.replyText.trim().slice(0, 500) }
                : {}),
            } as ChannelEmbedButtonSpec;
          })
          .filter((x): x is ChannelEmbedButtonSpec => x !== null)
      : existingButtons;

  const finalButtons = buttons.length > 0 ? buttons : DEFAULT_FEED_BUTTONS;
  const colorRaw = (params.embedColor ?? existing?.embed_color ?? '#3b82f6').trim();
  const embedColor = /^#[0-9a-f]{6}$/i.test(colorRaw) ? colorRaw : '#3b82f6';
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO discord_channel_embed_feeds
     (channel_id, guild_id, enabled, embed_title, embed_color, mention_author, show_author_avatar,
      delete_original, auto_thread, exclusive_vote, show_counts, footer_text, buttons_json, created_by, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(channel_id) DO UPDATE SET
       guild_id = excluded.guild_id,
       enabled = excluded.enabled,
       embed_title = excluded.embed_title,
       embed_color = excluded.embed_color,
       mention_author = excluded.mention_author,
       show_author_avatar = excluded.show_author_avatar,
       delete_original = excluded.delete_original,
       auto_thread = excluded.auto_thread,
       exclusive_vote = excluded.exclusive_vote,
       show_counts = excluded.show_counts,
       footer_text = excluded.footer_text,
       buttons_json = excluded.buttons_json,
       created_by = excluded.created_by,
       updated_at = excluded.updated_at`
  ).run(
    params.channelId,
    params.guildId,
    (params.enabled ?? true) ? 1 : 0,
    (params.embedTitle ?? existing?.embed_title ?? '💡 مشاركة جديدة').slice(0, 200),
    embedColor,
    (params.mentionAuthor ?? Boolean(existing?.mention_author ?? true)) ? 1 : 0,
    (params.showAuthorAvatar ?? Boolean(existing?.show_author_avatar ?? true)) ? 1 : 0,
    (params.deleteOriginal ?? Boolean(existing?.delete_original ?? true)) ? 1 : 0,
    (params.autoThread ?? Boolean(existing?.auto_thread ?? false)) ? 1 : 0,
    (params.exclusiveVote ?? Boolean(existing?.exclusive_vote ?? true)) ? 1 : 0,
    (params.showCounts ?? Boolean(existing?.show_counts ?? true)) ? 1 : 0,
    (params.footerText ?? existing?.footer_text ?? '').slice(0, 200),
    JSON.stringify(finalButtons),
    params.createdBy,
    now
  );

  recordBotAction(
    params.guildId,
    'channel_embed_feed',
    `تفعيل تحويل الرسائل لإمبد مع أزرار في <#${params.channelId}> (${finalButtons.length} أزرار)`,
    { channelId: params.channelId, buttonCount: finalButtons.length }
  );

  return getChannelEmbedFeed(params.channelId)!;
}

export function disableChannelEmbedFeed(channelId: string): boolean {
  const res = db
    .prepare('DELETE FROM discord_channel_embed_feeds WHERE channel_id = ?')
    .run(channelId);
  return res.changes > 0;
}

function mapFeedButtonStyle(style?: string): ButtonStyle {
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

async function buildFeedButtonsRow(
  guild: Guild | null,
  buttons: ChannelEmbedButtonSpec[],
  countsMap: Map<string, number>,
  showCounts: boolean
): Promise<ActionRowBuilder<ButtonBuilder>> {
  const row = new ActionRowBuilder<ButtonBuilder>();
  for (const btn of buttons.slice(0, 5)) {
    const cnt = countsMap.get(btn.id) || 0;
    const b = new ButtonBuilder()
      .setCustomId(`tiro_ch_embed_btn:${btn.id}`)
      .setStyle(mapFeedButtonStyle(btn.style));

    if (btn.label && showCounts) {
      b.setLabel(`${btn.label} (${cnt})`.slice(0, 80));
    } else if (btn.label) {
      b.setLabel(btn.label.slice(0, 80));
    } else if (showCounts) {
      b.setLabel(`${cnt}`);
    }

    if (btn.emoji) {
      try {
        const resolved = guild ? resolveEmojiForReact(guild, btn.emoji) : null;
        b.setEmoji(resolved || btn.emoji);
      } catch {
        // Fallback label if emoji fails
        if (!btn.label) b.setLabel(`• (${cnt})`);
      }
    }
    row.addComponents(b);
  }
  return row;
}

export async function handleChannelEmbedFeedMessage(
  message: Message
): Promise<{ handled: boolean; postedMessage?: Message }> {
  if (!message.guild || message.author.bot) return { handled: false };
  const feed = getChannelEmbedFeed(message.channelId);
  if (!feed || !feed.enabled) return { handled: false };
  if (!('send' in message.channel) || typeof message.channel.send !== 'function') {
    return { handled: false };
  }

  let buttons: ChannelEmbedButtonSpec[] = [];
  try {
    buttons = JSON.parse(feed.buttons_json || '[]') as ChannelEmbedButtonSpec[];
  } catch {
    buttons = DEFAULT_FEED_BUTTONS;
  }
  if (buttons.length === 0) buttons = DEFAULT_FEED_BUTTONS;

  const rawText = (message.content || '').trim();
  const imgAttachment = Array.from(message.attachments.values()).find(
    (a) => (a.contentType || '').startsWith('image/') || /\.(png|jpe?g|gif|webp)(\?|$)/i.test(a.name || a.url || '')
  );

  let attachedFile: { attachment: Buffer; name: string } | null = null;
  if (imgAttachment?.url && feed.delete_original) {
    try {
      const resp = await fetch(imgAttachment.url, { signal: AbortSignal.timeout(7000) });
      if (resp.ok) {
        const buf = Buffer.from(await resp.arrayBuffer());
        if (buf.length > 0 && buf.length <= 8 * 1024 * 1024) {
          const safeName = (imgAttachment.name || 'image.png').replace(/[^a-zA-Z0-9._-]/g, '_');
          attachedFile = { attachment: buf, name: safeName };
        }
      }
    } catch {
      attachedFile = null;
    }
  }

  const colorHex = /^#[0-9a-f]{6}$/i.test(feed.embed_color)
    ? parseInt(feed.embed_color.replace('#', ''), 16)
    : 0x3b82f6;
  const displayName = message.member?.displayName || message.author.globalName || message.author.username;
  const avatarUrl = message.author.displayAvatarURL({ size: 256, extension: 'png' });

  const formattedBody = rawText ? formatStructuredLines(rawText, true).slice(0, 3500) : '';
  const descParts: string[] = [];
  if (feed.mention_author) {
    descParts.push(`👤 **من:** <@${message.author.id}>`);
  }
  if (formattedBody) {
    descParts.push(formattedBody);
  } else if (!imgAttachment) {
    descParts.push('*(رسالة فارغة)*');
  }

  const eb = new EmbedBuilder()
    .setColor(colorHex)
    .setAuthor({ name: displayName, iconURL: avatarUrl })
    .setDescription(descParts.join('\n\n').slice(0, 4096))
    .setTimestamp();

  if (feed.embed_title && feed.embed_title.trim()) {
    eb.setTitle(feed.embed_title.trim().slice(0, 256));
  }
  if (feed.show_author_avatar) {
    eb.setThumbnail(avatarUrl);
  }
  if (attachedFile) {
    eb.setImage(`attachment://${attachedFile.name}`);
  } else if (imgAttachment?.url) {
    eb.setImage(imgAttachment.url);
  }
  eb.setFooter({
    text: feed.footer_text?.trim() || `${message.guild.name} • شارك برأيك بالأزرار`,
  });

  const row = await buildFeedButtonsRow(message.guild, buttons, new Map(), Boolean(feed.show_counts));

  if (feed.delete_original) {
    const me = message.guild.members.me ?? (await message.guild.members.fetchMe().catch(() => null));
    if (me && 'permissionsFor' in message.channel && message.channel.permissionsFor(me)?.has(PermissionFlagsBits.ManageMessages)) {
      await message.delete().catch(() => {});
    }
  }

  const sent = await message.channel
    .send({
      ...(feed.mention_author ? { content: `<@${message.author.id}>` } : {}),
      embeds: [eb],
      components: [row],
      ...(attachedFile ? { files: [attachedFile] } : {}),
      allowedMentions: feed.mention_author ? { users: [message.author.id] } : { parse: [] },
    })
    .catch(() => null);

  if (!sent) return { handled: false };

  db.prepare(
    `INSERT OR REPLACE INTO discord_channel_embed_posts
     (message_id, guild_id, channel_id, author_user_id, buttons_json, exclusive_vote, show_counts, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    sent.id,
    message.guild.id,
    message.channelId,
    message.author.id,
    JSON.stringify(buttons),
    feed.exclusive_vote ? 1 : 0,
    feed.show_counts ? 1 : 0,
    new Date().toISOString()
  );

  if (feed.auto_thread && 'startThread' in sent && typeof sent.startThread === 'function') {
    await sent
      .startThread({
        name: `💬 نقاش • ${displayName}`.slice(0, 90),
        autoArchiveDuration: 1440,
      })
      .catch(() => {});
  }

  return { handled: true, postedMessage: sent };
}

export async function handleChannelEmbedButtonInteraction(interaction: ButtonInteraction): Promise<boolean> {
  if (!interaction.customId.startsWith('tiro_ch_embed_btn:')) return false;
  const buttonId = interaction.customId.slice('tiro_ch_embed_btn:'.length);
  const messageId = interaction.message.id;

  const post = db
    .prepare('SELECT * FROM discord_channel_embed_posts WHERE message_id = ?')
    .get(messageId) as
    | {
        message_id: string;
        guild_id: string;
        channel_id: string;
        author_user_id: string;
        buttons_json: string;
        exclusive_vote: number;
        show_counts: number;
      }
    | undefined;

  if (!post) {
    await interaction.reply({ content: '⚠️ لم تعد أزرار هذه الرسالة مسجلة.', ephemeral: true }).catch(() => {});
    return true;
  }

  let buttons: ChannelEmbedButtonSpec[] = [];
  try {
    buttons = JSON.parse(post.buttons_json || '[]') as ChannelEmbedButtonSpec[];
  } catch {
    buttons = [];
  }
  const clickedBtn = buttons.find((b) => b.id === buttonId);
  if (!clickedBtn) {
    await interaction.reply({ content: '⚠️ الزر غير معروف.', ephemeral: true }).catch(() => {});
    return true;
  }

  const userId = interaction.user.id;
  const alreadyVotedThis = Boolean(
    db
      .prepare('SELECT 1 FROM discord_channel_embed_votes WHERE message_id = ? AND button_id = ? AND user_id = ?')
      .get(messageId, buttonId, userId)
  );

  if (alreadyVotedThis) {
    db.prepare('DELETE FROM discord_channel_embed_votes WHERE message_id = ? AND button_id = ? AND user_id = ?').run(
      messageId,
      buttonId,
      userId
    );
  } else {
    if (post.exclusive_vote) {
      db.prepare('DELETE FROM discord_channel_embed_votes WHERE message_id = ? AND user_id = ?').run(messageId, userId);
    }
    db.prepare(
      'INSERT OR REPLACE INTO discord_channel_embed_votes (message_id, button_id, user_id, voted_at) VALUES (?, ?, ?, ?)'
    ).run(messageId, buttonId, userId, new Date().toISOString());
  }

  const countRows = db
    .prepare(
      'SELECT button_id, COUNT(*) as cnt FROM discord_channel_embed_votes WHERE message_id = ? GROUP BY button_id'
    )
    .all(messageId) as Array<{ button_id: string; cnt: number }>;
  const countsMap = new Map<string, number>();
  for (const r of countRows) countsMap.set(r.button_id, Number(r.cnt) || 0);

  const newRow = await buildFeedButtonsRow(
    interaction.guild,
    buttons,
    countsMap,
    Boolean(post.show_counts)
  );

  await interaction.update({ components: [newRow] }).catch(() => {});
  if (clickedBtn.replyText) {
    await interaction.followUp({ content: clickedBtn.replyText, ephemeral: true }).catch(() => {});
  }
  return true;
}

// ==========================================
// 6D. STRICT PER-CHANNEL CONTENT TYPE RESTRICTIONS
// (Images only, Videos only, Images+Videos, Text only, Links only — enforces even on Server Owner!)
// ==========================================

export type ChannelContentTypeToken = 'image' | 'video' | 'text' | 'link' | 'audio' | 'file';
export type ChannelContentRuleMode =
  | 'images_only'
  | 'videos_only'
  | 'media_only'
  | 'text_only'
  | 'links_only'
  | 'audio_only'
  | 'files_only'
  | 'custom';

export interface ChannelContentRuleRow {
  channel_id: string;
  guild_id: string;
  enabled: number;
  mode: ChannelContentRuleMode;
  allowed_types_json: string;
  allow_caption: number;
  allow_links_in_text: number;
  enforce_on_everyone: number;
  warn_user: number;
  custom_notice: string;
  created_by: string;
  updated_at: string;
}

db.exec(`
  CREATE TABLE IF NOT EXISTS discord_channel_content_rules (
    channel_id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1,
    mode TEXT NOT NULL,
    allowed_types_json TEXT NOT NULL DEFAULT '[]',
    allow_caption INTEGER NOT NULL DEFAULT 1,
    allow_links_in_text INTEGER NOT NULL DEFAULT 0,
    enforce_on_everyone INTEGER NOT NULL DEFAULT 1,
    warn_user INTEGER NOT NULL DEFAULT 1,
    custom_notice TEXT NOT NULL DEFAULT '',
    created_by TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS discord_guild_topic_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    channel_name TEXT NOT NULL,
    message_id TEXT NOT NULL DEFAULT '',
    author_id TEXT NOT NULL,
    author_name TEXT NOT NULL,
    author_gender TEXT NOT NULL DEFAULT 'unknown',
    is_bot INTEGER NOT NULL DEFAULT 0,
    reply_to_message_id TEXT NOT NULL DEFAULT '',
    reply_to_author TEXT NOT NULL DEFAULT '',
    summary_text TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_guild_topic_log_lookup
    ON discord_guild_topic_log(guild_id, channel_id, id DESC);
`);

export function getDefaultAllowedTypesForMode(mode: ChannelContentRuleMode): ChannelContentTypeToken[] {
  switch (mode) {
    case 'images_only':
      return ['image'];
    case 'videos_only':
      return ['video'];
    case 'media_only':
      return ['image', 'video'];
    case 'text_only':
      return ['text'];
    case 'links_only':
      return ['link'];
    case 'audio_only':
      return ['audio'];
    case 'files_only':
      return ['file'];
    default:
      return ['image'];
  }
}

export function describeContentRuleModeAr(
  mode: ChannelContentRuleMode,
  allowedTypes: ChannelContentTypeToken[]
): string {
  switch (mode) {
    case 'images_only':
      return 'الصور فقط 🖼️';
    case 'videos_only':
      return 'الفيديوهات فقط 🎬';
    case 'media_only':
      return 'الصور والفيديوهات فقط 🖼️🎬';
    case 'text_only':
      return 'الكتابة / النصوص فقط 💬';
    case 'links_only':
      return 'الروابط فقط 🔗';
    case 'audio_only':
      return 'الصوتيات فقط 🎧';
    case 'files_only':
      return 'الملفات فقط 📁';
    default: {
      const labels: Record<ChannelContentTypeToken, string> = {
        image: 'الصور',
        video: 'الفيديوهات',
        text: 'الكتابة',
        link: 'الروابط',
        audio: 'الصوتيات',
        file: 'الملفات',
      };
      return allowedTypes.map((t) => labels[t] || t).join(' و ') + ' فقط';
    }
  }
}

export function getChannelContentRule(channelId: string): ChannelContentRuleRow | null {
  return (
    (db
      .prepare('SELECT * FROM discord_channel_content_rules WHERE channel_id = ?')
      .get(channelId) as ChannelContentRuleRow | undefined) ?? null
  );
}

export function listGuildContentRules(guildId: string): ChannelContentRuleRow[] {
  return db
    .prepare('SELECT * FROM discord_channel_content_rules WHERE guild_id = ? ORDER BY updated_at DESC')
    .all(guildId) as ChannelContentRuleRow[];
}

export function parseAllowedTypes(row: ChannelContentRuleRow): ChannelContentTypeToken[] {
  try {
    const parsed = JSON.parse(row.allowed_types_json || '[]') as ChannelContentTypeToken[];
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  } catch {
    // fallback
  }
  return getDefaultAllowedTypesForMode(row.mode);
}

export function upsertChannelContentRule(params: {
  guildId: string;
  channelId: string;
  mode: ChannelContentRuleMode;
  allowedTypes?: ChannelContentTypeToken[];
  allowCaption?: boolean;
  allowLinksInText?: boolean;
  enforceOnEveryone?: boolean;
  warnUser?: boolean;
  customNotice?: string;
  createdBy: string;
}): ChannelContentRuleRow {
  const validTokens = new Set<ChannelContentTypeToken>(['image', 'video', 'text', 'link', 'audio', 'file']);
  const explicit = Array.isArray(params.allowedTypes)
    ? Array.from(new Set(params.allowedTypes.filter((t): t is ChannelContentTypeToken => validTokens.has(t))))
    : [];
  const allowedTypes = explicit.length > 0 ? explicit : getDefaultAllowedTypesForMode(params.mode);
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO discord_channel_content_rules
     (channel_id, guild_id, enabled, mode, allowed_types_json, allow_caption, allow_links_in_text,
      enforce_on_everyone, warn_user, custom_notice, created_by, updated_at)
     VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(channel_id) DO UPDATE SET
       guild_id = excluded.guild_id,
       enabled = 1,
       mode = excluded.mode,
       allowed_types_json = excluded.allowed_types_json,
       allow_caption = excluded.allow_caption,
       allow_links_in_text = excluded.allow_links_in_text,
       enforce_on_everyone = excluded.enforce_on_everyone,
       warn_user = excluded.warn_user,
       custom_notice = excluded.custom_notice,
       created_by = excluded.created_by,
       updated_at = excluded.updated_at`
  ).run(
    params.channelId,
    params.guildId,
    params.mode,
    JSON.stringify(allowedTypes),
    (params.allowCaption ?? true) ? 1 : 0,
    (params.allowLinksInText ?? false) ? 1 : 0,
    (params.enforceOnEveryone ?? true) ? 1 : 0,
    (params.warnUser ?? true) ? 1 : 0,
    (params.customNotice || '').trim().slice(0, 400),
    params.createdBy,
    now
  );

  recordBotAction(
    params.guildId,
    'channel_content_rule',
    `تحديد محتوى <#${params.channelId}> ليكون: ${describeContentRuleModeAr(params.mode, allowedTypes)}`,
    { channelId: params.channelId, mode: params.mode, allowedTypes }
  );

  return getChannelContentRule(params.channelId)!;
}

export function removeChannelContentRule(channelId: string): boolean {
  const res = db
    .prepare('DELETE FROM discord_channel_content_rules WHERE channel_id = ?')
    .run(channelId);
  return res.changes > 0;
}

export interface MessageContentInspection {
  hasImage: boolean;
  hasVideo: boolean;
  hasAudio: boolean;
  hasFile: boolean;
  hasSticker: boolean;
  hasLink: boolean;
  hasNonMediaLink: boolean;
  hasTextContent: boolean;
  hasAnyText: boolean;
}

const URL_EXTRACT_RE = /(?:https?:\/\/[^\s<>"']+|discord\.gg\/[^\s<>"']+)/gi;
const IMAGE_URL_RE =
  /(?:\.(?:png|jpe?g|gif|webp|bmp|heic|avif)(?:\?|$)|tenor\.com\/view\/|media\.tenor\.com\/|giphy\.com\/gifs\/|media\.giphy\.com\/|i\.imgur\.com\/)/i;
const VIDEO_URL_RE =
  /(?:\.(?:mp4|mov|webm|mkv|avi|m4v|3gp)(?:\?|$)|youtube\.com\/watch|youtube\.com\/shorts\/|youtu\.be\/|tiktok\.com\/|vt\.tiktok\.com\/|vm\.tiktok\.com\/|instagram\.com\/reel\/|streamable\.com\/|vimeo\.com\/|clips\.twitch\.tv\/)/i;
const AUDIO_URL_RE = /\.(?:mp3|ogg|opus|wav|m4a|flac|aac)(?:\?|$)/i;

export function inspectMessageContentTypes(message: Message | PartialMessage): MessageContentInspection {
  let hasImage = false;
  let hasVideo = false;
  let hasAudio = false;
  let hasFile = false;

  const isVoiceMsg = Boolean(message.flags?.has(MessageFlags.IsVoiceMessage));
  if (isVoiceMsg) hasAudio = true;

  for (const att of message.attachments?.values() || []) {
    const ct = (att.contentType || '').toLowerCase();
    const target = `${att.name || ''} ${att.url || ''}`;
    if (ct.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp|heic|avif)(\?|$)/i.test(target)) {
      hasImage = true;
    } else if (ct.startsWith('video/') || /\.(mp4|mov|webm|mkv|avi|m4v|3gp)(\?|$)/i.test(target)) {
      hasVideo = true;
    } else if (ct.startsWith('audio/') || /\.(mp3|ogg|opus|wav|m4a|flac|aac)(\?|$)/i.test(target)) {
      hasAudio = true;
    } else {
      hasFile = true;
    }
  }

  for (const emb of message.embeds || []) {
    const embType = String((emb.data as { type?: string })?.type || '').toLowerCase();
    if (embType === 'image' || embType === 'gifv' || emb.image?.url) {
      hasImage = true;
    }
    if (embType === 'video' || emb.video?.url) {
      hasVideo = true;
    }
  }

  const rawContent = (message.content || '').trim();
  const urls = rawContent.match(URL_EXTRACT_RE) || [];
  let hasLink = urls.length > 0;
  let hasNonMediaLink = false;

  for (const u of urls) {
    if (IMAGE_URL_RE.test(u)) {
      hasImage = true;
    } else if (VIDEO_URL_RE.test(u)) {
      hasVideo = true;
    } else if (AUDIO_URL_RE.test(u)) {
      hasAudio = true;
    } else {
      hasNonMediaLink = true;
    }
  }

  const hasSticker = (message.stickers?.size || 0) > 0;
  const nonUrlText = rawContent.replace(URL_EXTRACT_RE, '').trim();
  const hasTextContent = nonUrlText.length > 0;
  const hasAnyText = rawContent.length > 0;

  // Treat stickers in Discord messages cleanly so pure sticker messages don't pretend to be text/links
  if (hasSticker && !hasLink && urls.length > 0) hasLink = true;

  return {
    hasImage,
    hasVideo,
    hasAudio,
    hasFile,
    hasSticker,
    hasLink,
    hasNonMediaLink,
    hasTextContent,
    hasAnyText,
  };
}

export function evaluateMessageAgainstContentRule(
  message: Message | PartialMessage,
  rule: ChannelContentRuleRow
): { valid: boolean; reasonAr?: string } {
  const allowed = new Set<ChannelContentTypeToken>(parseAllowedTypes(rule));
  const c = inspectMessageContentTypes(message);
  const labelAr = describeContentRuleModeAr(rule.mode, Array.from(allowed));

  const allowImage = allowed.has('image');
  const allowVideo = allowed.has('video');
  const allowText = allowed.has('text');
  const allowLink = allowed.has('link');
  const allowAudio = allowed.has('audio');
  const allowFile = allowed.has('file');

  // 1. Disallow forbidden attachment / sticker categories
  if (c.hasImage && !allowImage) {
    return { valid: false, reasonAr: `🚫 هذه القناة مخصصة لـ **${labelAr}** — الصور غير مسموحة هنا.` };
  }
  if (c.hasVideo && !allowVideo) {
    return { valid: false, reasonAr: `🚫 هذه القناة مخصصة لـ **${labelAr}** — الفيديوهات غير مسموحة هنا.` };
  }
  if (c.hasAudio && !allowAudio) {
    return { valid: false, reasonAr: `🚫 هذه القناة مخصصة لـ **${labelAr}** — المقاطع الصوتية غير مسموحة هنا.` };
  }
  if (c.hasFile && !allowFile) {
    return { valid: false, reasonAr: `🚫 هذه القناة مخصصة لـ **${labelAr}** — هذا النوع من الملفات غير مسموح هنا.` };
  }
  if (c.hasSticker && !allowImage) {
    return { valid: false, reasonAr: `🚫 هذه القناة مخصصة لـ **${labelAr}** — الملصقات غير مسموحة هنا.` };
  }

  // 2. Links check (media links already counted as image/video/audio above)
  if (c.hasNonMediaLink && !allowLink) {
    if (!(allowText && rule.allow_links_in_text)) {
      return { valid: false, reasonAr: `🚫 هذه القناة مخصصة لـ **${labelAr}** — الروابط غير مسموحة هنا.` };
    }
  }
  if (c.hasLink && allowText && !allowLink && !rule.allow_links_in_text && !allowImage && !allowVideo) {
    return { valid: false, reasonAr: `🚫 هذه القناة مخصصة لـ **${labelAr}** — الروابط غير مسموحة هنا.` };
  }

  // 3. Ensure at least one allowed content item exists
  const hasAllowedMediaOrLink =
    (allowImage && c.hasImage) ||
    (allowVideo && c.hasVideo) ||
    (allowAudio && c.hasAudio) ||
    (allowFile && c.hasFile) ||
    (allowLink && c.hasLink);

  // Pure text-only mode
  if (allowText && !allowImage && !allowVideo && !allowAudio && !allowFile && !allowLink) {
    if (!c.hasAnyText) {
      return { valid: false, reasonAr: `🚫 هذه القناة مخصصة لـ **${labelAr}** فقط.` };
    }
    if (c.hasLink && !rule.allow_links_in_text) {
      return { valid: false, reasonAr: `🚫 هذه القناة مخصصة لـ **${labelAr}** — الروابط ممنوعة.` };
    }
    return { valid: true };
  }

  // Media-only / Links-only / Mixed (where 'text' is NOT an explicitly allowed standalone category)
  if (!allowText) {
    if (!hasAllowedMediaOrLink) {
      return {
        valid: false,
        reasonAr: `🚫 هذه القناة مخصصة لـ **${labelAr}** — الرسائل النصية العادية تُحذف تلقائياً.`,
      };
    }
    if (!rule.allow_caption && c.hasTextContent) {
      return {
        valid: false,
        reasonAr: `🚫 هذه القناة مخصصة لـ **${labelAr}** بدون كتابة إضافية.`,
      };
    }
    return { valid: true };
  }

  // Custom mixed mode that includes text
  if (!hasAllowedMediaOrLink && !c.hasAnyText) {
    return { valid: false, reasonAr: `🚫 هذه القناة مخصصة لـ **${labelAr}**.` };
  }

  return { valid: true };
}

export async function enforceChannelContentRule(
  message: Message | PartialMessage,
  opts?: { isAdminDisablingRuleCmd?: boolean }
): Promise<{ violated: boolean; deleted: boolean; allowRuleConfigBypass?: boolean }> {
  if (!message.guild || !message.channelId) return { violated: false, deleted: false };
  if (message.author?.bot) return { violated: false, deleted: false };

  const rule = getChannelContentRule(message.channelId);
  if (!rule || !rule.enabled) return { violated: false, deleted: false };

  // Check if rule ignores admins when enforce_on_everyone === 0
  if (!rule.enforce_on_everyone && message.author?.id) {
    const m =
      message.member ?? (await message.guild.members.fetch(message.author.id).catch(() => null));
    if (
      m &&
      (m.id === message.guild.ownerId ||
        m.permissions.has(PermissionFlagsBits.Administrator) ||
        m.permissions.has(PermissionFlagsBits.ManageMessages) ||
        m.permissions.has(PermissionFlagsBits.ManageChannels))
    ) {
      return { violated: false, deleted: false };
    }
  }

  const evalRes = evaluateMessageAgainstContentRule(message, rule);
  if (evalRes.valid) return { violated: false, deleted: false };

  let deleted = false;
  const me = message.guild.members.me ?? (await message.guild.members.fetchMe().catch(() => null));
  if (me?.permissions.has(PermissionFlagsBits.ManageMessages)) {
    deleted = await message
      .delete()
      .then(() => true)
      .catch(() => false);
  }

  // If an authorized admin specifically addressed Tiro inside this room to turn off/edit the rule,
  // still delete the non-compliant message AND allow the rule-management tool call to run!
  if (opts?.isAdminDisablingRuleCmd) {
    return { violated: true, deleted, allowRuleConfigBypass: true };
  }

  if (rule.warn_user && 'send' in message.channel && typeof message.channel.send === 'function') {
    const who = message.member?.displayName || message.author?.username || 'عضو';
    const textNotice =
      rule.custom_notice?.trim() || `${evalRes.reasonAr} (${who})`;
    await message.channel
      .send({ content: textNotice, allowedMentions: { parse: [] } })
      .then((sent) => {
        setTimeout(() => void sent.delete().catch(() => {}), 4_500);
      })
      .catch(() => {});
  }

  return { violated: true, deleted, allowRuleConfigBypass: false };
}

// ==========================================
// 7. GUILD TOPIC & CONTEXT LINKING MEMORY
// ==========================================

export function recordGuildTopicMessage(params: {
  guildId: string;
  channelId: string;
  channelName: string;
  messageId?: string;
  authorId: string;
  authorName: string;
  authorGender?: string;
  isBot?: boolean;
  replyToMessageId?: string;
  replyToAuthor?: string;
  summaryText: string;
}): void {
  const clean = (params.summaryText || '').replace(/\s+/g, ' ').trim().slice(0, 320);
  if (!clean || !params.guildId || !params.channelId) return;
  try {
    db.prepare(
      `INSERT INTO discord_guild_topic_log
       (guild_id, channel_id, channel_name, message_id, author_id, author_name, author_gender,
        is_bot, reply_to_message_id, reply_to_author, summary_text, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      params.guildId,
      params.channelId,
      (params.channelName || params.channelId).slice(0, 80),
      params.messageId || '',
      params.authorId,
      (params.authorName || 'عضو').slice(0, 80),
      params.authorGender || 'unknown',
      params.isBot ? 1 : 0,
      params.replyToMessageId || '',
      (params.replyToAuthor || '').slice(0, 80),
      clean,
      new Date().toISOString()
    );

    if (Math.random() < 0.04) {
      db.prepare(
        `DELETE FROM discord_guild_topic_log
         WHERE guild_id = ? AND id NOT IN (
           SELECT id FROM discord_guild_topic_log WHERE guild_id = ? ORDER BY id DESC LIMIT 450
         )`
      ).run(params.guildId, params.guildId);
    }
  } catch {
    // non-fatal
  }
}

export function getGuildTopicContextPrompt(params: {
  guildId: string;
  currentChannelId?: string | null;
  query: string;
}): string {
  try {
    const nowMs = Date.now();
    const recentRows = db
      .prepare(
        `SELECT channel_id, channel_name, author_name, author_gender, is_bot, reply_to_author, summary_text, created_at
         FROM discord_guild_topic_log
         WHERE guild_id = ?
         ORDER BY id DESC
         LIMIT 90`
      )
      .all(params.guildId) as Array<{
      channel_id: string;
      channel_name: string;
      author_name: string;
      author_gender: string;
      is_bot: number;
      reply_to_author: string;
      summary_text: string;
      created_at: string;
    }>;

    if (recentRows.length === 0) return '';

    const fmtAge = (iso: string) => {
      const diffSec = Math.max(0, Math.floor((nowMs - new Date(iso).getTime()) / 1000));
      if (diffSec < 60) return 'الآن';
      if (diffSec < 3600) return `منذ ${Math.floor(diffSec / 60)}د`;
      if (diffSec < 86400) return `منذ ${Math.floor(diffSec / 3600)}س`;
      return iso.split('T')[0];
    };

    const otherChannelEntries = recentRows
      .filter((r) => !params.currentChannelId || r.channel_id !== params.currentChannelId)
      .filter((r) => nowMs - new Date(r.created_at).getTime() <= 4 * 3600_000)
      .slice(0, 10)
      .reverse();

    // Extract keywords from caller query (>= 3 chars) to surface matching older discussions in the guild
    const stopWords = new Set([
      'تيرو', 'تييرو', 'tiro', 'هذا', 'هذه', 'اللي', 'على', 'عن', 'من', 'في', 'الى', 'إلى', 'وش', 'شو',
      'كيف', 'ليش', 'متى', 'وين', 'هنا', 'هناك', 'قبل', 'بعد', 'مع', 'كان', 'صار', 'ابي', 'ابغى', 'اريد',
      'what', 'that', 'this', 'with', 'from', 'have', 'about', 'there', 'they', 'when',
    ]);
    const kwList = Array.from(
      new Set(
        params.query
          .toLowerCase()
          .replace(/<[@#][!&]?\d+>/g, ' ')
          .split(/[\s،,!.؟?:؛()\[\]"']+/)
          .map((w) => w.trim())
          .filter((w) => w.length >= 3 && !stopWords.has(w))
      )
    ).slice(0, 5);

    const topicMatched =
      kwList.length > 0
        ? recentRows
            .filter((r) => {
              const hay = `${r.summary_text} ${r.author_name}`.toLowerCase();
              return kwList.some((kw) => hay.includes(kw));
            })
            .slice(0, 8)
            .reverse()
        : [];

    const sections: string[] = [];
    if (otherChannelEntries.length > 0) {
      sections.push(
        `CrossChannelGuildThreads (recent discussions across OTHER rooms/voice in this server — link topics if caller refers to something discussed elsewhere!):\n${otherChannelEntries
          .map((r) => {
            const g = r.author_gender === 'female' ? '♀' : r.author_gender === 'male' ? '♂' : '';
            const rep = r.reply_to_author ? ` ↳رداً على ${r.reply_to_author}` : '';
            return `- [#${r.channel_name} | ${fmtAge(r.created_at)}] ${r.is_bot ? '🤖تيرو' : `${r.author_name}${g}`}${rep}: ${r.summary_text.slice(0, 180)}`;
          })
          .join('\n')}`
      );
    }

    if (topicMatched.length > 0) {
      sections.push(
        `RelatedServerTopicMatches (earlier server messages matching current topic keywords [${kwList.join(', ')}]):\n${topicMatched
          .map((r) => `- [#${r.channel_name} | ${fmtAge(r.created_at)}] ${r.is_bot ? '🤖تيرو' : r.author_name}: ${r.summary_text.slice(0, 180)}`)
          .join('\n')}`
      );
    }

    return sections.length > 0 ? `\n${sections.join('\n')}` : '';
  } catch {
    return '';
  }
}


