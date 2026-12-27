import {
  EmbedBuilder,
  MessageType,
  PermissionFlagsBits,
  type Guild,
  type GuildMember,
  type Message,
  type PartialGuildMember,
  type User,
} from 'discord.js';
import { db } from './db.ts';
import { addCoins, getServerCurrencyConfig } from './discordEconomy.ts';
import { formatStructuredLines } from './discordHumanStyle.ts';
import { formatHexColor, parseRoleColor } from './discordDesigner.ts';

db.exec(`
  CREATE TABLE IF NOT EXISTS discord_boost_settings (
    guild_id TEXT PRIMARY KEY,
    enabled INTEGER NOT NULL DEFAULT 0,
    channel_id TEXT NOT NULL DEFAULT '',
    custom_message TEXT NOT NULL DEFAULT '',
    use_embed INTEGER NOT NULL DEFAULT 1,
    mention_user INTEGER NOT NULL DEFAULT 1,
    send_dm_too INTEGER NOT NULL DEFAULT 0,
    reward_coins INTEGER NOT NULL DEFAULT 0,
    configured_by TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS discord_boost_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    username TEXT NOT NULL DEFAULT '',
    display_name TEXT NOT NULL DEFAULT '',
    boost_tier INTEGER NOT NULL DEFAULT 0,
    boost_count_snapshot INTEGER NOT NULL DEFAULT 0,
    premium_since TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL DEFAULT 'system_message',
    source_message_id TEXT NOT NULL DEFAULT '',
    thanked_channel_id TEXT NOT NULL DEFAULT '',
    thanked_message_id TEXT NOT NULL DEFAULT '',
    boosted_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_discord_boost_logs_guild_time
    ON discord_boost_logs (guild_id, boosted_at DESC);
`);

for (const alterSql of [
  "ALTER TABLE discord_boost_settings ADD COLUMN assign_role_ids_json TEXT NOT NULL DEFAULT '[]'",
  'ALTER TABLE discord_boost_settings ADD COLUMN create_personal_role INTEGER NOT NULL DEFAULT 0',
  "ALTER TABLE discord_boost_settings ADD COLUMN personal_role_color TEXT NOT NULL DEFAULT '#f472b6'",
  "ALTER TABLE discord_boost_settings ADD COLUMN personal_role_template TEXT NOT NULL DEFAULT '{name}'",
  'ALTER TABLE discord_boost_settings ADD COLUMN personal_role_hoist INTEGER NOT NULL DEFAULT 0',
]) {
  try {
    db.exec(alterSql);
  } catch {
    // column already exists
  }
}

export interface BoostThankConfig {
  guildId: string;
  enabled: boolean;
  channelId: string;
  customMessage: string;
  useEmbed: boolean;
  mentionUser: boolean;
  sendDmToo: boolean;
  rewardCoins: number;
  assignRoleIds: string[];
  createPersonalRole: boolean;
  personalRoleColor: string;
  personalRoleTemplate: string;
  personalRoleHoist: boolean;
  configuredBy: string;
  updatedAt: string;
}

interface RawBoostSettingsRow {
  guild_id: string;
  enabled: number;
  channel_id: string;
  custom_message: string;
  use_embed: number;
  mention_user: number;
  send_dm_too: number;
  reward_coins: number;
  assign_role_ids_json?: string;
  create_personal_role?: number;
  personal_role_color?: string;
  personal_role_template?: string;
  personal_role_hoist?: number;
  configured_by: string;
  updated_at: string;
}

export interface BoostLogEntry {
  id: number;
  guildId: string;
  userId: string;
  username: string;
  displayName: string;
  boostTier: number;
  boostCountSnapshot: number;
  premiumSince: string;
  source: string;
  sourceMessageId: string;
  thankedChannelId: string;
  thankedMessageId: string;
  boostedAt: string;
}

interface RawBoostLogRow {
  id: number;
  guild_id: string;
  user_id: string;
  username: string;
  display_name: string;
  boost_tier: number;
  boost_count_snapshot: number;
  premium_since: string;
  source: string;
  source_message_id: string;
  thanked_channel_id: string;
  thanked_message_id: string;
  boosted_at: string;
}

function safeParseRoleIds(raw?: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return Array.from(
      new Set(parsed.map((x) => String(x || '').trim()).filter((x) => /^\d{15,22}$/.test(x)))
    );
  } catch {
    return [];
  }
}

function normalizeRoleColorHex(input?: string | null, fallback = '#f472b6'): string {
  const raw = (input || '').trim();
  if (!raw) return fallback;
  const parsed = parseRoleColor(raw);
  if (parsed !== null) {
    return formatHexColor(parsed);
  }
  return /^#[0-9a-f]{6}$/i.test(raw) ? raw.toLowerCase() : fallback;
}

export function getBoostThankConfig(guildId: string): BoostThankConfig {
  const row = db
    .prepare('SELECT * FROM discord_boost_settings WHERE guild_id = ?')
    .get(guildId) as RawBoostSettingsRow | undefined;
  if (!row) {
    return {
      guildId,
      enabled: false,
      channelId: '',
      customMessage: '',
      useEmbed: true,
      mentionUser: true,
      sendDmToo: false,
      rewardCoins: 0,
      assignRoleIds: [],
      createPersonalRole: false,
      personalRoleColor: '#f472b6',
      personalRoleTemplate: '{name}',
      personalRoleHoist: false,
      configuredBy: '',
      updatedAt: '',
    };
  }
  return {
    guildId: row.guild_id,
    enabled: row.enabled === 1,
    channelId: row.channel_id || '',
    customMessage: row.custom_message || '',
    useEmbed: row.use_embed === 1,
    mentionUser: row.mention_user === 1,
    sendDmToo: row.send_dm_too === 1,
    rewardCoins: Math.max(0, Number(row.reward_coins) || 0),
    assignRoleIds: safeParseRoleIds(row.assign_role_ids_json),
    createPersonalRole: row.create_personal_role === 1,
    personalRoleColor: normalizeRoleColorHex(row.personal_role_color, '#f472b6'),
    personalRoleTemplate: (row.personal_role_template || '{name}').slice(0, 60),
    personalRoleHoist: row.personal_role_hoist === 1,
    configuredBy: row.configured_by || '',
    updatedAt: row.updated_at || '',
  };
}

export function updateBoostThankConfig(
  guildId: string,
  patch: Partial<{
    enabled: boolean;
    channelId: string;
    customMessage: string;
    useEmbed: boolean;
    mentionUser: boolean;
    sendDmToo: boolean;
    rewardCoins: number;
    assignRoleIds: string[];
    createPersonalRole: boolean;
    personalRoleColor: string;
    personalRoleTemplate: string;
    personalRoleHoist: boolean;
    configuredBy: string;
  }>
): BoostThankConfig {
  const cur = getBoostThankConfig(guildId);
  const next: BoostThankConfig = {
    guildId,
    enabled: patch.enabled ?? cur.enabled,
    channelId: patch.channelId !== undefined ? patch.channelId : cur.channelId,
    customMessage: patch.customMessage !== undefined ? patch.customMessage : cur.customMessage,
    useEmbed: patch.useEmbed ?? cur.useEmbed,
    mentionUser: patch.mentionUser ?? cur.mentionUser,
    sendDmToo: patch.sendDmToo ?? cur.sendDmToo,
    rewardCoins:
      patch.rewardCoins !== undefined
        ? Math.max(0, Math.min(100_000, Math.round(patch.rewardCoins)))
        : cur.rewardCoins,
    assignRoleIds:
      patch.assignRoleIds !== undefined
        ? Array.from(new Set(patch.assignRoleIds.map((x) => String(x).trim()).filter((x) => /^\d{15,22}$/.test(x))))
        : cur.assignRoleIds,
    createPersonalRole: patch.createPersonalRole ?? cur.createPersonalRole,
    personalRoleColor:
      patch.personalRoleColor !== undefined
        ? normalizeRoleColorHex(patch.personalRoleColor, cur.personalRoleColor)
        : cur.personalRoleColor,
    personalRoleTemplate:
      patch.personalRoleTemplate !== undefined
        ? (patch.personalRoleTemplate.trim() || '{name}').slice(0, 60)
        : cur.personalRoleTemplate,
    personalRoleHoist: patch.personalRoleHoist ?? cur.personalRoleHoist,
    configuredBy: patch.configuredBy ?? cur.configuredBy,
    updatedAt: new Date().toISOString(),
  };

  db.prepare(
    `INSERT INTO discord_boost_settings
      (guild_id, enabled, channel_id, custom_message, use_embed, mention_user, send_dm_too, reward_coins,
       assign_role_ids_json, create_personal_role, personal_role_color, personal_role_template, personal_role_hoist,
       configured_by, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(guild_id) DO UPDATE SET
      enabled = excluded.enabled,
      channel_id = excluded.channel_id,
      custom_message = excluded.custom_message,
      use_embed = excluded.use_embed,
      mention_user = excluded.mention_user,
      send_dm_too = excluded.send_dm_too,
      reward_coins = excluded.reward_coins,
      assign_role_ids_json = excluded.assign_role_ids_json,
      create_personal_role = excluded.create_personal_role,
      personal_role_color = excluded.personal_role_color,
      personal_role_template = excluded.personal_role_template,
      personal_role_hoist = excluded.personal_role_hoist,
      configured_by = excluded.configured_by,
      updated_at = excluded.updated_at`
  ).run(
    next.guildId,
    next.enabled ? 1 : 0,
    next.channelId,
    next.customMessage,
    next.useEmbed ? 1 : 0,
    next.mentionUser ? 1 : 0,
    next.sendDmToo ? 1 : 0,
    next.rewardCoins,
    JSON.stringify(next.assignRoleIds),
    next.createPersonalRole ? 1 : 0,
    next.personalRoleColor,
    next.personalRoleTemplate,
    next.personalRoleHoist ? 1 : 0,
    next.configuredBy,
    next.updatedAt
  );

  return next;
}

const recentHandledBoosts = new Map<string, number>();
const BOOST_DEDUP_WINDOW_MS = 45_000;

export const BOOST_MESSAGE_TYPES = new Set<MessageType>([
  MessageType.GuildBoost,
  MessageType.GuildBoostTier1,
  MessageType.GuildBoostTier2,
  MessageType.GuildBoostTier3,
]);

function inferBoostTierFromMessageType(type: MessageType, fallbackTier: number): number {
  if (type === MessageType.GuildBoostTier3) return 3;
  if (type === MessageType.GuildBoostTier2) return 2;
  if (type === MessageType.GuildBoostTier1) return 1;
  return fallbackTier || 0;
}

function tierLabelAr(tier: number): string {
  if (tier >= 3) return 'المستوى 3 👑';
  if (tier === 2) return 'المستوى 2 💎';
  if (tier === 1) return 'المستوى 1 ⚡';
  return 'الأساسي';
}

function formatBoostThankText(params: {
  template: string;
  userId: string;
  displayName: string;
  guildName: string;
  boostCount: number;
  boostTier: number;
  rewardLine: string;
}): string {
  const mention = `<@${params.userId}>`;
  const base =
    params.template.trim() ||
    `شكراً جزيلاً لك يا {mention} على دعمك للسيرفر بالبوست! 🚀✨\nبفضلك وصل السيرفر الآن إلى **{boosts}** بوست ({tier}). نورتنا يا بطل!`;
  const formatted = base
    .replace(/\{mention\}/gi, mention)
    .replace(/\{user\}/gi, mention)
    .replace(/\{name\}/gi, params.displayName)
    .replace(/\{server\}/gi, params.guildName)
    .replace(/\{boosts\}/gi, String(params.boostCount))
    .replace(/\{tier\}/gi, tierLabelAr(params.boostTier));
  return params.rewardLine ? `${formatted}\n\n${params.rewardLine}` : formatted;
}

function formatPersonalBoostRoleName(template: string, member: GuildMember): string {
  const display =
    (member.displayName || member.user.globalName || member.user.username || 'Booster').trim();
  const base = (template || '{name}')
    .replace(/\{name\}/gi, display)
    .replace(/\{username\}/gi, member.user.username)
    .replace(/\{server\}/gi, member.guild.name)
    .trim();
  return (base || display).slice(0, 90);
}

export async function applyBoostRoleRewards(
  guild: Guild,
  member: GuildMember,
  overrides?: {
    assignRoleIds?: string[];
    createPersonalRole?: boolean;
    personalRoleColor?: string;
    personalRoleTemplate?: string;
    personalRoleHoist?: boolean;
  }
): Promise<{
  grantedRoles: Array<{ id: string; name: string; created: boolean }>;
  warnings: string[];
}> {
  const cfg = getBoostThankConfig(guild.id);
  const roleIds = overrides?.assignRoleIds ?? cfg.assignRoleIds;
  const createPersonal = overrides?.createPersonalRole ?? cfg.createPersonalRole;
  const colorHex = normalizeRoleColorHex(
    overrides?.personalRoleColor ?? cfg.personalRoleColor,
    '#f472b6'
  );
  const roleTemplate = overrides?.personalRoleTemplate ?? cfg.personalRoleTemplate ?? '{name}';
  const hoist = overrides?.personalRoleHoist ?? cfg.personalRoleHoist;

  const grantedRoles: Array<{ id: string; name: string; created: boolean }> = [];
  const warnings: string[] = [];

  if (roleIds.length === 0 && !createPersonal) {
    return { grantedRoles, warnings };
  }

  const me = guild.members.me ?? (await guild.members.fetchMe().catch(() => null));
  if (!me || !me.permissions.has(PermissionFlagsBits.ManageRoles)) {
    warnings.push('البوت لا يملك صلاحية **إدارة الرتب (Manage Roles)** لمنح رتب البوست.');
    return { grantedRoles, warnings };
  }

  // 1) Assign specific existing role(s)
  for (const rid of roleIds) {
    const role = guild.roles.cache.get(rid) ?? (await guild.roles.fetch(rid).catch(() => null));
    if (!role) {
      warnings.push(`الرتبة (${rid}) غير موجودة في السيرفر.`);
      continue;
    }
    if (role.managed || role.position >= me.roles.highest.position) {
      warnings.push(`رتبة «${role.name}» أعلى من رتبة البوت أو مدارة تلقائياً.`);
      continue;
    }
    if (member.roles.cache.has(role.id)) {
      grantedRoles.push({ id: role.id, name: role.name, created: false });
      continue;
    }
    const ok = await member.roles
      .add(role, 'Boost reward role')
      .then(() => true)
      .catch(() => false);
    if (ok) {
      grantedRoles.push({ id: role.id, name: role.name, created: false });
    } else {
      warnings.push(`تعذر إعطاء رتبة «${role.name}» للعضو.`);
    }
  }

  // 2) Create (or reuse) custom personal role named after the booster
  if (createPersonal) {
    const desiredName = formatPersonalBoostRoleName(roleTemplate, member);
    const existingOnMember = member.roles.cache.find(
      (r) => !r.managed && r.name.toLowerCase() === desiredName.toLowerCase()
    );
    if (existingOnMember) {
      grantedRoles.push({ id: existingOnMember.id, name: existingOnMember.name, created: false });
    } else {
      const reusableEmpty = guild.roles.cache.find(
        (r) =>
          !r.managed &&
          r.id !== guild.roles.everyone.id &&
          r.position < me.roles.highest.position &&
          r.name.toLowerCase() === desiredName.toLowerCase() &&
          r.members.size === 0
      );
      if (reusableEmpty) {
        const assigned = await member.roles
          .add(reusableEmpty, 'Boost personal role assignment')
          .then(() => true)
          .catch(() => false);
        if (assigned) {
          grantedRoles.push({ id: reusableEmpty.id, name: reusableEmpty.name, created: false });
        } else {
          warnings.push(`تعذر إعطاء الرتبة الشخصية «${reusableEmpty.name}».`);
        }
      } else {
        const colorInt = parseRoleColor(colorHex) ?? 0xf472b6;
        const createdRole = await guild.roles
          .create({
            name: desiredName,
            color: colorInt,
            hoist,
            reason: `Personal boost role for ${member.user.tag}`,
          })
          .catch(() => null);
        if (!createdRole) {
          warnings.push(`تعذر إنشاء رتبة شخصية باسم «${desiredName}».`);
        } else {
          const assigned = await member.roles
            .add(createdRole, 'Boost personal role assignment')
            .then(() => true)
            .catch(() => false);
          if (assigned) {
            grantedRoles.push({ id: createdRole.id, name: createdRole.name, created: true });
          } else {
            warnings.push(`تم إنشاء رتبة «${createdRole.name}» لكن تعذر إعطاؤها للعضو.`);
          }
        }
      }
    }
  }

  return { grantedRoles, warnings };
}

export async function sendBoostThankMessage(
  guild: Guild,
  boosterUser: User,
  boosterMember?: GuildMember | null,
  opts?: {
    overrideChannelId?: string;
    tierReached?: number;
    isTest?: boolean;
    boostLogId?: number;
    grantedRoles?: Array<{ id: string; name: string; created: boolean }>;
  }
): Promise<{ ok: boolean; channelId?: string; messageId?: string; error?: string }> {
  const cfg = getBoostThankConfig(guild.id);
  const targetChannelId = (opts?.overrideChannelId || cfg.channelId || '').trim();
  if (!opts?.isTest && !cfg.enabled) {
    return { ok: false, error: 'نظام شكر البوست غير مفعل حالياً.' };
  }
  if (!targetChannelId) {
    return { ok: false, error: 'لم يتم تحديد روم شكر البوست بعد.' };
  }

  const rawCh =
    guild.channels.cache.get(targetChannelId) ??
    (await guild.channels.fetch(targetChannelId).catch(() => null));
  if (!rawCh || !rawCh.isTextBased() || !('send' in rawCh)) {
    return { ok: false, error: 'تعذر الوصول إلى روم شكر البوست المحدد.' };
  }

  const me = guild.members.me ?? (await guild.members.fetchMe().catch(() => null));
  const perms = me && 'permissionsFor' in rawCh ? rawCh.permissionsFor(me) : null;
  if (perms && (!perms.has(PermissionFlagsBits.ViewChannel) || !perms.has(PermissionFlagsBits.SendMessages))) {
    return { ok: false, error: `البوت لا يملك صلاحية الإرسال في <#${targetChannelId}>.` };
  }

  const displayName =
    boosterMember?.displayName || boosterUser.globalName || boosterUser.username || 'عضو';
  const boostCount = Math.max(1, guild.premiumSubscriptionCount ?? 1);
  const boostTier = opts?.tierReached ?? guild.premiumTier ?? 0;

  let rewardLine = '';
  const extraParts: string[] = [];
  if (!opts?.isTest && cfg.rewardCoins > 0) {
    const currCfg = getServerCurrencyConfig(guild.id);
    addCoins(boosterUser.id, boosterUser.username, cfg.rewardCoins);
    extraParts.push(
      `🎁 تمت إضافة **+${cfg.rewardCoins.toLocaleString()} ${currCfg.currencyName}** إلى محفظتك مكافأةً على البوست!`
    );
  }
  if (opts?.grantedRoles && opts.grantedRoles.length > 0) {
    extraParts.push(
      `🎖️ تم منحك رتبة: ${opts.grantedRoles.map((r) => `**${r.name}**`).join(' + ')}`
    );
  }
  rewardLine = extraParts.join('\n');

  const bodyText = formatStructuredLines(
    formatBoostThankText({
      template: cfg.customMessage,
      userId: boosterUser.id,
      displayName,
      guildName: guild.name,
      boostCount,
      boostTier,
      rewardLine,
    }),
    true
  );

  const allowedMentions = cfg.mentionUser
    ? { users: [boosterUser.id] }
    : { parse: [] as const };
  const mentionHeader = cfg.mentionUser ? `<@${boosterUser.id}>` : undefined;
  const canEmbed = !perms || perms.has(PermissionFlagsBits.EmbedLinks);

  let sentMsg: Message | null = null;
  if (cfg.useEmbed && canEmbed) {
    const avatarUrl = boosterUser.displayAvatarURL({ size: 256, extension: 'png' });
    const embed = new EmbedBuilder()
      .setColor(0xf472b6)
      .setTitle(opts?.isTest ? '🧪 تجربة رسالة شكر البوست' : '🚀 شكراً على البوست يا بطل!')
      .setDescription(bodyText)
      .setThumbnail(avatarUrl)
      .addFields(
        { name: '💎 الداعم', value: `<@${boosterUser.id}>`, inline: true },
        { name: '🚀 إجمالي البوستات', value: `${boostCount}`, inline: true },
        { name: '🏆 مستوى السيرفر', value: tierLabelAr(boostTier), inline: true }
      )
      .setFooter({ text: `${guild.name} • Booster Appreciation` })
      .setTimestamp();

    sentMsg = await rawCh
      .send({
        ...(mentionHeader ? { content: mentionHeader } : {}),
        embeds: [embed],
        allowedMentions,
      })
      .catch(() => null);
  } else {
    sentMsg = await rawCh
      .send({
        content: bodyText,
        allowedMentions,
      })
      .catch(() => null);
  }

  if (!sentMsg) {
    return { ok: false, error: `تعذر إرسال رسالة شكر البوست إلى <#${targetChannelId}>.` };
  }

  if (opts?.boostLogId) {
    db.prepare(
      'UPDATE discord_boost_logs SET thanked_channel_id = ?, thanked_message_id = ? WHERE id = ?'
    ).run(targetChannelId, sentMsg.id, opts.boostLogId);
  }

  if (!opts?.isTest && cfg.sendDmToo) {
    const dmBody = formatStructuredLines(
      `💜 شكراً من القلب يا **${displayName}** على دعمك لسيرفر **${guild.name}** بالبوست! نقدر دعمك جداً 🚀${
        rewardLine ? `\n${rewardLine}` : ''
      }`,
      true
    );
    await boosterUser.send({ content: dmBody }).catch(() => {});
  }

  return { ok: true, channelId: targetChannelId, messageId: sentMsg.id };
}

async function processIncomingServerBoost(
  guild: Guild,
  boosterUser: User,
  boosterMember: GuildMember | null,
  meta: {
    source: 'member_update' | 'system_message';
    tierReached?: number;
    boostedAtIso?: string;
    sourceMessageId?: string;
  }
): Promise<boolean> {
  if (!boosterUser || boosterUser.bot) return false;
  const dedupKey = `${guild.id}:${boosterUser.id}`;
  const nowMs = Date.now();
  const prevMs = recentHandledBoosts.get(dedupKey);
  if (prevMs && nowMs - prevMs < BOOST_DEDUP_WINDOW_MS) {
    return false;
  }
  recentHandledBoosts.set(dedupKey, nowMs);
  if (recentHandledBoosts.size > 1000) {
    for (const [k, ts] of recentHandledBoosts.entries()) {
      if (nowMs - ts > BOOST_DEDUP_WINDOW_MS * 2) recentHandledBoosts.delete(k);
    }
  }

  if (meta.sourceMessageId) {
    const existingMsg = db
      .prepare('SELECT id FROM discord_boost_logs WHERE guild_id = ? AND source_message_id = ?')
      .get(guild.id, meta.sourceMessageId) as { id: number } | undefined;
    if (existingMsg) return false;
  }

  const resolvedMember =
    boosterMember ?? (await guild.members.fetch(boosterUser.id).catch(() => null));
  const boostedAt = meta.boostedAtIso || new Date().toISOString();
  const premiumSinceIso = resolvedMember?.premiumSince?.toISOString() || '';
  const boostCount = guild.premiumSubscriptionCount ?? 0;
  const tierReached = meta.tierReached ?? guild.premiumTier ?? 0;
  const displayName = resolvedMember?.displayName || boosterUser.globalName || boosterUser.username;

  const insertRes = db
    .prepare(
      `INSERT INTO discord_boost_logs
        (guild_id, user_id, username, display_name, boost_tier, boost_count_snapshot, premium_since, source, source_message_id, thanked_channel_id, thanked_message_id, boosted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', ?)`
    )
    .run(
      guild.id,
      boosterUser.id,
      boosterUser.username,
      displayName,
      tierReached,
      boostCount,
      premiumSinceIso,
      meta.source,
      meta.sourceMessageId || '',
      boostedAt
    );

  const boostLogId = Number(insertRes.lastInsertRowid) || undefined;

  console.log(
    `[STAR VICE Boost] Detected boost by ${boosterUser.username} (${boosterUser.id}) in "${guild.name}" (count=${boostCount}, tier=${tierReached}, source=${meta.source})`
  );

  let grantedRoles: Array<{ id: string; name: string; created: boolean }> = [];
  if (resolvedMember) {
    const rewardRes = await applyBoostRoleRewards(guild, resolvedMember).catch(() => ({
      grantedRoles: [],
      warnings: [],
    }));
    grantedRoles = rewardRes.grantedRoles;
  }

  await sendBoostThankMessage(guild, boosterUser, resolvedMember, {
    tierReached,
    boostLogId,
    grantedRoles,
  }).catch((err) => {
    console.warn('[STAR VICE Boost] Failed to send boost thank message:', err instanceof Error ? err.message : err);
  });

  return true;
}

export async function handleMemberUpdateBoostCheck(
  oldMember: GuildMember | PartialGuildMember,
  newMember: GuildMember
): Promise<boolean> {
  if (!newMember.guild || newMember.user.bot) return false;
  const newPremiumMs = newMember.premiumSinceTimestamp;
  if (!newPremiumMs) return false;

  const oldPremiumMs = oldMember.premiumSinceTimestamp ?? null;
  if (oldPremiumMs && oldPremiumMs === newPremiumMs) {
    return false;
  }

  // When oldMember was partial/uncached before a role/nickname edit, guard against ancient boosters
  if (oldMember.partial && Date.now() - newPremiumMs > 10 * 60 * 1000) {
    return false;
  }

  const premiumIso = new Date(newPremiumMs).toISOString();
  const alreadyRecorded = db
    .prepare(
      'SELECT id FROM discord_boost_logs WHERE guild_id = ? AND user_id = ? AND premium_since = ?'
    )
    .get(newMember.guild.id, newMember.user.id, premiumIso) as { id: number } | undefined;
  if (alreadyRecorded) {
    return false;
  }

  return processIncomingServerBoost(newMember.guild, newMember.user, newMember, {
    source: 'member_update',
    tierReached: newMember.guild.premiumTier,
    boostedAtIso: premiumIso,
  });
}

export async function handleBoostSystemMessage(message: Message): Promise<boolean> {
  if (!message.guild || !BOOST_MESSAGE_TYPES.has(message.type)) {
    return false;
  }
  const boosterUser = message.author;
  if (!boosterUser || boosterUser.bot) return true;

  const tierReached = inferBoostTierFromMessageType(message.type, message.guild.premiumTier);
  const member =
    message.member ?? (await message.guild.members.fetch(boosterUser.id).catch(() => null));

  await processIncomingServerBoost(message.guild, boosterUser, member, {
    source: 'system_message',
    tierReached,
    boostedAtIso: message.createdAt.toISOString(),
    sourceMessageId: message.id,
  });

  return true;
}

export interface ActiveBoosterInfo {
  userId: string;
  username: string;
  displayName: string;
  premiumSince: string;
  daysBoosting: number;
}

export interface GuildBoostersReport {
  guildId: string;
  guildName: string;
  boostCount: number;
  boostTier: number;
  tierLabel: string;
  activeBoosters: ActiveBoosterInfo[];
  recentBoostEvents: BoostLogEntry[];
  thankConfig: BoostThankConfig;
}

function mapRawLogRow(r: RawBoostLogRow): BoostLogEntry {
  return {
    id: r.id,
    guildId: r.guild_id,
    userId: r.user_id,
    username: r.username,
    displayName: r.display_name,
    boostTier: r.boost_tier,
    boostCountSnapshot: r.boost_count_snapshot,
    premiumSince: r.premium_since,
    source: r.source,
    sourceMessageId: r.source_message_id,
    thankedChannelId: r.thanked_channel_id,
    thankedMessageId: r.thanked_message_id,
    boostedAt: r.boosted_at,
  };
}

export async function backfillBoostHistoryFromSystemChannel(guild: Guild): Promise<number> {
  const sysCh = guild.systemChannel;
  if (!sysCh || !sysCh.isTextBased()) return 0;
  try {
    const recent = await sysCh.messages.fetch({ limit: 50 }).catch(() => null);
    if (!recent) return 0;
    let added = 0;
    for (const msg of recent.values()) {
      if (!BOOST_MESSAGE_TYPES.has(msg.type) || !msg.author || msg.author.bot) continue;
      const exists = db
        .prepare('SELECT id FROM discord_boost_logs WHERE guild_id = ? AND source_message_id = ?')
        .get(guild.id, msg.id) as { id: number } | undefined;
      if (exists) continue;
      const tier = inferBoostTierFromMessageType(msg.type, guild.premiumTier);
      const displayName = msg.member?.displayName || msg.author.globalName || msg.author.username;
      db.prepare(
        `INSERT INTO discord_boost_logs
          (guild_id, user_id, username, display_name, boost_tier, boost_count_snapshot, premium_since, source, source_message_id, thanked_channel_id, thanked_message_id, boosted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'system_history', ?, '', '', ?)`
      ).run(
        guild.id,
        msg.author.id,
        msg.author.username,
        displayName,
        tier,
        guild.premiumSubscriptionCount ?? 0,
        msg.member?.premiumSince?.toISOString() || '',
        msg.id,
        msg.createdAt.toISOString()
      );
      added++;
    }
    return added;
  } catch {
    return 0;
  }
}

export async function getGuildBoostersReport(
  guild: Guild,
  includeHistory = true
): Promise<GuildBoostersReport> {
  await backfillBoostHistoryFromSystemChannel(guild).catch(() => 0);

  const membersCollection = await guild.members
    .fetch({ time: 8000 })
    .catch(() => guild.members.cache);

  const nowMs = Date.now();
  const activeBoosters: ActiveBoosterInfo[] = Array.from(membersCollection.values())
    .filter((m) => Boolean(m.premiumSince))
    .map((m) => {
      const sinceMs = m.premiumSinceTimestamp || nowMs;
      const daysBoosting = Math.max(0, Math.floor((nowMs - sinceMs) / (24 * 60 * 60 * 1000)));
      return {
        userId: m.user.id,
        username: m.user.username,
        displayName: m.displayName || m.user.globalName || m.user.username,
        premiumSince: m.premiumSince!.toISOString(),
        daysBoosting,
      };
    })
    .sort((a, b) => new Date(b.premiumSince).getTime() - new Date(a.premiumSince).getTime());

  const recentBoostEvents = includeHistory
    ? (
        db
          .prepare('SELECT * FROM discord_boost_logs WHERE guild_id = ? ORDER BY boosted_at DESC LIMIT 25')
          .all(guild.id) as RawBoostLogRow[]
      ).map(mapRawLogRow)
    : [];

  return {
    guildId: guild.id,
    guildName: guild.name,
    boostCount: guild.premiumSubscriptionCount ?? 0,
    boostTier: guild.premiumTier ?? 0,
    tierLabel: tierLabelAr(guild.premiumTier ?? 0),
    activeBoosters,
    recentBoostEvents,
    thankConfig: getBoostThankConfig(guild.id),
  };
}
