import {
  ChannelType,
  type Client,
  type Guild,
  type OverwriteResolvable,
  PermissionFlagsBits,
} from 'discord.js';
import { db } from './db.ts';

db.exec(`
  CREATE TABLE IF NOT EXISTS tiro_known_users (
    user_id TEXT PRIMARY KEY,
    username TEXT NOT NULL DEFAULT '',
    global_name TEXT,
    last_nickname TEXT,
    aliases_json TEXT NOT NULL DEFAULT '[]',
    guilds_json TEXT NOT NULL DEFAULT '[]',
    is_bot INTEGER NOT NULL DEFAULT 0,
    first_seen_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS tiro_known_servers (
    guild_id TEXT PRIMARY KEY,
    current_name TEXT NOT NULL,
    past_names_json TEXT NOT NULL DEFAULT '[]',
    icon_url TEXT,
    owner_id TEXT,
    member_count INTEGER NOT NULL DEFAULT 0,
    channel_count INTEGER NOT NULL DEFAULT 0,
    role_count INTEGER NOT NULL DEFAULT 0,
    first_seen_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS tiro_server_snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    version_num INTEGER NOT NULL,
    reason TEXT NOT NULL,
    style_id TEXT,
    server_name TEXT NOT NULL,
    icon_url TEXT,
    roles_json TEXT NOT NULL,
    categories_json TEXT NOT NULL,
    channels_json TEXT NOT NULL,
    structure_hash TEXT NOT NULL DEFAULT '',
    channel_count INTEGER NOT NULL DEFAULT 0,
    role_count INTEGER NOT NULL DEFAULT 0,
    created_by TEXT NOT NULL DEFAULT 'system',
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_tiro_server_snapshots_guild_ver
    ON tiro_server_snapshots (guild_id, version_num DESC);

  CREATE TABLE IF NOT EXISTS tiro_server_style_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    style_id TEXT NOT NULL,
    style_name TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_tiro_style_history_guild
    ON tiro_server_style_history (guild_id, id DESC);
`);

export interface SnapshotOverwriteEntry {
  targetType: 'everyone' | 'role' | 'member';
  targetId: string;
  targetName: string;
  allowBitfield: string;
  denyBitfield: string;
}

export interface SnapshotRoleEntry {
  id: string;
  name: string;
  colorHex: string;
  hoist: boolean;
  mentionable: boolean;
  position: number;
  permissionsBitfield: string;
  managed: boolean;
}

export interface SnapshotCategoryEntry {
  id: string;
  name: string;
  position: number;
  overwrites: SnapshotOverwriteEntry[];
}

export interface SnapshotChannelEntry {
  id: string;
  name: string;
  type: number;
  topic: string | null;
  parentId: string | null;
  parentName: string | null;
  position: number;
  rateLimitPerUser: number;
  bitrate: number | null;
  userLimit: number | null;
  nsfw: boolean;
  overwrites: SnapshotOverwriteEntry[];
}

export interface ServerSnapshotRow {
  id: number;
  guild_id: string;
  version_num: number;
  reason: string;
  style_id: string | null;
  server_name: string;
  icon_url: string | null;
  roles_json: string;
  categories_json: string;
  channels_json: string;
  structure_hash: string;
  channel_count: number;
  role_count: number;
  created_by: string;
  created_at: string;
}

export interface KnownUserGuildRef {
  guildId: string;
  guildName: string;
  nickname: string | null;
  lastSeenAt: string;
}

export interface KnownUserRow {
  user_id: string;
  username: string;
  global_name: string | null;
  last_nickname: string | null;
  aliases_json: string;
  guilds_json: string;
  is_bot: number;
  first_seen_at: string;
  updated_at: string;
}

export interface KnownServerRow {
  guild_id: string;
  current_name: string;
  past_names_json: string;
  icon_url: string | null;
  owner_id: string | null;
  member_count: number;
  channel_count: number;
  role_count: number;
  first_seen_at: string;
  updated_at: string;
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function dedupeStrings(items: Array<string | null | undefined>, max = 40): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const clean = String(item || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= max) break;
  }
  return out;
}

function normalizeSearchToken(s: string): string {
  return s
    .normalize('NFKC')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .toLowerCase()
    .trim();
}

function toHexColor(colorNum: number): string {
  return `#${Math.max(0, colorNum).toString(16).padStart(6, '0')}`;
}

function simpleStableHash(text: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + ((h1 >>> 0) & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16)}_${(h2 >>> 0).toString(16)}`;
}

// ==========================================
// 1. UNIVERSAL PEOPLE & SERVER MEMORY
// ==========================================

export function recordKnownUser(input: {
  userId: string;
  username?: string | null;
  globalName?: string | null;
  nickname?: string | null;
  guildId?: string | null;
  guildName?: string | null;
  isBot?: boolean;
}): void {
  const userId = String(input.userId || '').trim();
  if (!userId) return;
  const now = new Date().toISOString();

  const existing = db
    .prepare('SELECT * FROM tiro_known_users WHERE user_id = ?')
    .get(userId) as KnownUserRow | undefined;

  const username = (input.username ?? existing?.username ?? '').trim();
  const globalName =
    input.globalName !== undefined ? (input.globalName?.trim() || null) : existing?.global_name ?? null;
  const lastNickname =
    input.nickname !== undefined ? (input.nickname?.trim() || null) : existing?.last_nickname ?? null;

  const oldAliases = safeJsonParse<string[]>(existing?.aliases_json, []);
  const aliases = dedupeStrings(
    [
      input.nickname,
      input.globalName,
      input.username,
      ...oldAliases,
    ],
    40
  );

  const guilds = safeJsonParse<KnownUserGuildRef[]>(existing?.guilds_json, []);
  if (input.guildId) {
    const idx = guilds.findIndex((g) => g.guildId === input.guildId);
    const updatedRef: KnownUserGuildRef = {
      guildId: input.guildId,
      guildName: (input.guildName || guilds[idx]?.guildName || input.guildId).trim(),
      nickname: input.nickname !== undefined ? (input.nickname?.trim() || null) : guilds[idx]?.nickname ?? null,
      lastSeenAt: now,
    };
    if (idx >= 0) {
      guilds[idx] = updatedRef;
    } else {
      guilds.unshift(updatedRef);
    }
  }

  const isBotInt = input.isBot ? 1 : existing?.is_bot ?? 0;

  if (existing) {
    db.prepare(
      `UPDATE tiro_known_users
       SET username = ?, global_name = ?, last_nickname = ?, aliases_json = ?, guilds_json = ?, is_bot = ?, updated_at = ?
       WHERE user_id = ?`
    ).run(
      username,
      globalName,
      lastNickname,
      JSON.stringify(aliases),
      JSON.stringify(guilds.slice(0, 25)),
      isBotInt,
      now,
      userId
    );
  } else {
    db.prepare(
      `INSERT INTO tiro_known_users
       (user_id, username, global_name, last_nickname, aliases_json, guilds_json, is_bot, first_seen_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      userId,
      username,
      globalName,
      lastNickname,
      JSON.stringify(aliases),
      JSON.stringify(guilds.slice(0, 25)),
      isBotInt,
      now,
      now
    );
  }
}

export function recordKnownGuild(guild: Guild): void {
  if (!guild?.id || !guild?.name) return;
  const now = new Date().toISOString();
  const existing = db
    .prepare('SELECT * FROM tiro_known_servers WHERE guild_id = ?')
    .get(guild.id) as KnownServerRow | undefined;

  const oldPast = safeJsonParse<string[]>(existing?.past_names_json, []);
  const pastNames = dedupeStrings(
    [
      existing && existing.current_name !== guild.name ? existing.current_name : null,
      ...oldPast,
    ].filter((n) => n && n !== guild.name),
    30
  );

  const iconUrl = guild.iconURL({ extension: 'png', size: 256 }) || existing?.icon_url || null;
  const memberCount = guild.memberCount || existing?.member_count || 0;
  const channelCount = guild.channels?.cache?.size || existing?.channel_count || 0;
  const roleCount = guild.roles?.cache?.size || existing?.role_count || 0;

  if (existing) {
    db.prepare(
      `UPDATE tiro_known_servers
       SET current_name = ?, past_names_json = ?, icon_url = ?, owner_id = ?, member_count = ?, channel_count = ?, role_count = ?, updated_at = ?
       WHERE guild_id = ?`
    ).run(
      guild.name,
      JSON.stringify(pastNames),
      iconUrl,
      guild.ownerId || existing.owner_id,
      memberCount,
      channelCount,
      roleCount,
      now,
      guild.id
    );
  } else {
    db.prepare(
      `INSERT INTO tiro_known_servers
       (guild_id, current_name, past_names_json, icon_url, owner_id, member_count, channel_count, role_count, first_seen_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      guild.id,
      guild.name,
      JSON.stringify(pastNames),
      iconUrl,
      guild.ownerId || null,
      memberCount,
      channelCount,
      roleCount,
      now,
      now
    );
  }
}

export async function indexClientKnownEntities(client: Client): Promise<{
  guildsIndexed: number;
  usersIndexed: number;
}> {
  let guildsIndexed = 0;
  let usersIndexed = 0;

  for (const guild of client.guilds.cache.values()) {
    try {
      recordKnownGuild(guild);
      guildsIndexed += 1;
      for (const m of guild.members.cache.values()) {
        recordKnownUser({
          userId: m.id,
          username: m.user.username,
          globalName: m.user.globalName,
          nickname: m.nickname,
          guildId: guild.id,
          guildName: guild.name,
          isBot: m.user.bot,
        });
        usersIndexed += 1;
      }
      await ensureInitialGuildSnapshot(guild).catch(() => {});
    } catch {
      // ignore non-fatal guild indexing issue
    }
  }

  for (const u of client.users.cache.values()) {
    try {
      recordKnownUser({
        userId: u.id,
        username: u.username,
        globalName: u.globalName,
        isBot: u.bot,
      });
    } catch {
      // ignore
    }
  }

  return { guildsIndexed, usersIndexed };
}

export function searchKnownPeopleAndServers(
  query?: string,
  opts?: { guildId?: string; limit?: number }
): {
  people: Array<{
    userId: string;
    username: string;
    globalName: string | null;
    lastNickname: string | null;
    aliases: string[];
    guilds: KnownUserGuildRef[];
    isBot: boolean;
    updatedAt: string;
  }>;
  servers: Array<{
    guildId: string;
    currentName: string;
    pastNames: string[];
    memberCount: number;
    channelCount: number;
    roleCount: number;
    updatedAt: string;
  }>;
} {
  const limit = Math.min(Math.max(1, opts?.limit ?? 25), 60);
  const normQ = normalizeSearchToken(query || '');

  const userRows = db
    .prepare('SELECT * FROM tiro_known_users WHERE is_bot = 0 ORDER BY updated_at DESC LIMIT 400')
    .all() as KnownUserRow[];

  const mappedPeople = userRows.map((r) => ({
    userId: r.user_id,
    username: r.username,
    globalName: r.global_name,
    lastNickname: r.last_nickname,
    aliases: safeJsonParse<string[]>(r.aliases_json, []),
    guilds: safeJsonParse<KnownUserGuildRef[]>(r.guilds_json, []),
    isBot: Boolean(r.is_bot),
    updatedAt: r.updated_at,
  }));

  const filteredPeople = normQ
    ? mappedPeople.filter((p) => {
        if (p.userId === normQ) return true;
        const fields = [p.username, p.globalName || '', p.lastNickname || '', ...p.aliases];
        return fields.some((f) => {
          const nf = normalizeSearchToken(f);
          return nf.includes(normQ) || normQ.includes(nf);
        });
      })
    : opts?.guildId
      ? mappedPeople.filter((p) => p.guilds.some((g) => g.guildId === opts.guildId)).concat(
          mappedPeople.filter((p) => !p.guilds.some((g) => g.guildId === opts.guildId))
        )
      : mappedPeople;

  const serverRows = db
    .prepare('SELECT * FROM tiro_known_servers ORDER BY updated_at DESC LIMIT 100')
    .all() as KnownServerRow[];

  const mappedServers = serverRows.map((s) => ({
    guildId: s.guild_id,
    currentName: s.current_name,
    pastNames: safeJsonParse<string[]>(s.past_names_json, []),
    memberCount: s.member_count,
    channelCount: s.channel_count,
    roleCount: s.role_count,
    updatedAt: s.updated_at,
  }));

  const filteredServers = normQ
    ? mappedServers.filter((s) => {
        if (s.guildId === normQ) return true;
        return [s.currentName, ...s.pastNames].some((n) => {
          const nn = normalizeSearchToken(n);
          return nn.includes(normQ) || normQ.includes(nn);
        });
      })
    : mappedServers;

  return {
    people: filteredPeople.slice(0, limit),
    servers: filteredServers.slice(0, limit),
  };
}

export function formatKnownDirectoryContext(query: string, currentGuildId?: string): string {
  const { people, servers } = searchKnownPeopleAndServers(undefined, {
    guildId: currentGuildId,
    limit: 22,
  });

  const qNorm = normalizeSearchToken(query);
  const queryMatched =
    qNorm.length >= 2
      ? searchKnownPeopleAndServers(query, { guildId: currentGuildId, limit: 10 }).people
      : [];

  const combinedPeopleMap = new Map<string, (typeof people)[number]>();
  for (const p of [...queryMatched, ...people]) {
    if (!combinedPeopleMap.has(p.userId)) combinedPeopleMap.set(p.userId, p);
  }
  const combinedPeople = Array.from(combinedPeopleMap.values()).slice(0, 22);

  if (combinedPeople.length === 0 && servers.length === 0) return '';

  const lines: string[] = [];
  if (servers.length > 0) {
    lines.push(
      `KnownServersMemory: ${servers
        .slice(0, 12)
        .map(
          (s) =>
            `"${s.currentName}" (id:${s.guildId}${
              s.pastNames.length > 0 ? `, pastNames:[${s.pastNames.slice(0, 5).join('، ')}]` : ''
            })`
        )
        .join(' | ')}`
    );
  }
  if (combinedPeople.length > 0) {
    lines.push(
      `KnownPeopleAllNamesMemory: ${combinedPeople
        .map((p) => {
          const aliasText = p.aliases.slice(0, 5).join(' / ');
          return `${p.globalName || p.username} (@${p.username}, id:${p.userId}${
            aliasText ? `, allNames:[${aliasText}]` : ''
          })`;
        })
        .join(' | ')}`
    );
  }
  return lines.join('\n');
}

// ==========================================
// 2. SERVER STYLE HISTORY
// ==========================================

export function recordUsedServerStyle(guildId: string, styleId: string, styleName: string): void {
  db.prepare(
    `INSERT INTO tiro_server_style_history (guild_id, style_id, style_name, created_at)
     VALUES (?, ?, ?, ?)`
  ).run(guildId || 'global', styleId, styleName, new Date().toISOString());
}

export function getRecentServerStyleIds(guildId?: string, limit = 6): string[] {
  const rows = guildId
    ? (db
        .prepare(
          `SELECT style_id FROM tiro_server_style_history
           WHERE guild_id = ?
           ORDER BY id DESC LIMIT ?`
        )
        .all(guildId, limit) as Array<{ style_id: string }>)
    : (db
        .prepare(
          `SELECT style_id FROM tiro_server_style_history
           ORDER BY id DESC LIMIT ?`
        )
        .all(limit) as Array<{ style_id: string }>);
  return rows.map((r) => r.style_id);
}

// ==========================================
// 3. MULTI-VERSION SERVER SNAPSHOTS & ROLLBACK
// ==========================================

async function extractLiveGuildData(guild: Guild): Promise<{
  serverName: string;
  iconUrl: string | null;
  roles: SnapshotRoleEntry[];
  categories: SnapshotCategoryEntry[];
  channels: SnapshotChannelEntry[];
  structureHash: string;
}> {
  const fetchedRoles = await guild.roles.fetch().catch(() => guild.roles.cache);
  const fetchedChannels = await guild.channels.fetch().catch(() => guild.channels.cache);

  const roleNameById = new Map<string, string>();
  for (const r of fetchedRoles.values()) {
    roleNameById.set(r.id, r.name);
  }

  const roles: SnapshotRoleEntry[] = Array.from(fetchedRoles.values())
    .filter((r) => r.id !== guild.roles.everyone.id)
    .sort((a, b) => b.position - a.position)
    .map((r) => ({
      id: r.id,
      name: r.name,
      colorHex: toHexColor(r.color),
      hoist: r.hoist,
      mentionable: r.mentionable,
      position: r.position,
      permissionsBitfield: r.permissions.bitfield.toString(),
      managed: r.managed,
    }));

  const mapOverwrites = (
    cache: Map<string, { id: string; type: number; allow: { bitfield: bigint }; deny: { bitfield: bigint } }> | undefined
  ): SnapshotOverwriteEntry[] => {
    if (!cache) return [];
    const out: SnapshotOverwriteEntry[] = [];
    for (const ov of cache.values()) {
      const isEveryone = ov.id === guild.roles.everyone.id;
      out.push({
        targetType: isEveryone ? 'everyone' : ov.type === 1 ? 'member' : 'role',
        targetId: ov.id,
        targetName: isEveryone ? '@everyone' : roleNameById.get(ov.id) || ov.id,
        allowBitfield: ov.allow.bitfield.toString(),
        denyBitfield: ov.deny.bitfield.toString(),
      });
    }
    return out;
  };

  const categoryNameById = new Map<string, string>();
  const categories: SnapshotCategoryEntry[] = [];
  const rawChannels = Array.from(fetchedChannels.values()).filter((c): c is NonNullable<typeof c> => Boolean(c));

  for (const c of rawChannels) {
    if (c.type === ChannelType.GuildCategory) {
      categoryNameById.set(c.id, c.name);
      categories.push({
        id: c.id,
        name: c.name,
        position: c.position,
        overwrites: mapOverwrites(
          c.permissionOverwrites?.cache as unknown as Map<
            string,
            { id: string; type: number; allow: { bitfield: bigint }; deny: { bitfield: bigint } }
          >
        ),
      });
    }
  }
  categories.sort((a, b) => a.position - b.position);

  const getPos = (ch: { rawPosition?: number } | object): number =>
    'rawPosition' in ch && typeof ch.rawPosition === 'number' ? ch.rawPosition : 0;

  const channels: SnapshotChannelEntry[] = rawChannels
    .filter((c) => c.type !== ChannelType.GuildCategory && !c.isThread())
    .sort((a, b) => getPos(a) - getPos(b))
    .map((c) => {
      const topic = 'topic' in c && typeof c.topic === 'string' ? c.topic : null;
      const rateLimitPerUser =
        'rateLimitPerUser' in c && typeof c.rateLimitPerUser === 'number' ? c.rateLimitPerUser : 0;
      const bitrate = 'bitrate' in c && typeof c.bitrate === 'number' ? c.bitrate : null;
      const userLimit = 'userLimit' in c && typeof c.userLimit === 'number' ? c.userLimit : null;
      const nsfw = 'nsfw' in c && typeof c.nsfw === 'boolean' ? c.nsfw : false;
      return {
        id: c.id,
        name: c.name,
        type: c.type,
        topic,
        parentId: c.parentId ?? null,
        parentName: c.parentId ? categoryNameById.get(c.parentId) || null : null,
        position: getPos(c),
        rateLimitPerUser,
        bitrate,
        userLimit,
        nsfw,
        overwrites: mapOverwrites(
          'permissionOverwrites' in c
            ? (c.permissionOverwrites?.cache as unknown as Map<
                string,
                { id: string; type: number; allow: { bitfield: bigint }; deny: { bitfield: bigint } }
              >)
            : undefined
        ),
      };
    });

  const sigPayload = JSON.stringify({
    name: guild.name,
    roles: roles.filter((r) => !r.managed).map((r) => [r.name, r.colorHex, r.permissionsBitfield]),
    cats: categories.map((cat) => cat.name),
    chs: channels.map((ch) => [ch.name, ch.type, ch.parentName || '', ch.topic || '']),
  });

  return {
    serverName: guild.name,
    iconUrl: guild.iconURL({ extension: 'png', size: 512 }) || null,
    roles,
    categories,
    channels,
    structureHash: simpleStableHash(sigPayload),
  };
}

export async function captureGuildSnapshot(
  guild: Guild,
  reason: string,
  createdBy = 'system',
  styleId?: string | null,
  opts?: { force?: boolean }
): Promise<ServerSnapshotRow | null> {
  try {
    recordKnownGuild(guild);
    const data = await extractLiveGuildData(guild);

    const latest = db
      .prepare(
        `SELECT * FROM tiro_server_snapshots
         WHERE guild_id = ?
         ORDER BY version_num DESC LIMIT 1`
      )
      .get(guild.id) as ServerSnapshotRow | undefined;

    if (latest && !opts?.force && latest.structure_hash === data.structureHash) {
      return latest;
    }

    const maxRow = db
      .prepare('SELECT COALESCE(MAX(version_num), 0) AS max_v FROM tiro_server_snapshots WHERE guild_id = ?')
      .get(guild.id) as { max_v: number };
    const nextVersion = (maxRow?.max_v || 0) + 1;
    const now = new Date().toISOString();

    const res = db
      .prepare(
        `INSERT INTO tiro_server_snapshots
         (guild_id, version_num, reason, style_id, server_name, icon_url, roles_json, categories_json, channels_json, structure_hash, channel_count, role_count, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        guild.id,
        nextVersion,
        reason.slice(0, 180),
        styleId || null,
        data.serverName,
        data.iconUrl,
        JSON.stringify(data.roles),
        JSON.stringify(data.categories),
        JSON.stringify(data.channels),
        data.structureHash,
        data.categories.length + data.channels.length,
        data.roles.filter((r) => !r.managed).length,
        createdBy.slice(0, 80),
        now
      );

    // Keep version 1 (original server!) forever + keep latest 29 versions (total <= 30)
    const allIds = db
      .prepare(
        `SELECT id, version_num FROM tiro_server_snapshots
         WHERE guild_id = ?
         ORDER BY version_num DESC`
      )
      .all(guild.id) as Array<{ id: number; version_num: number }>;

    if (allIds.length > 30) {
      const minVer = allIds[allIds.length - 1]?.version_num;
      const toDelete = allIds
        .slice(29)
        .filter((row) => row.version_num !== minVer)
        .map((row) => row.id);
      if (toDelete.length > 0) {
        const placeholders = toDelete.map(() => '?').join(',');
        db.prepare(`DELETE FROM tiro_server_snapshots WHERE id IN (${placeholders})`).run(...toDelete);
      }
    }

    return db
      .prepare('SELECT * FROM tiro_server_snapshots WHERE id = ?')
      .get(Number(res.lastInsertRowid)) as ServerSnapshotRow;
  } catch {
    return null;
  }
}

export async function ensureInitialGuildSnapshot(guild: Guild): Promise<void> {
  const row = db
    .prepare('SELECT id FROM tiro_server_snapshots WHERE guild_id = ? LIMIT 1')
    .get(guild.id) as { id: number } | undefined;
  if (!row) {
    await captureGuildSnapshot(guild, 'النسخة الأولى الأصلية للسيرفر', 'auto_baseline');
  }
}

export function listGuildSnapshots(guildId: string, limit = 20): Array<{
  versionNum: number;
  reason: string;
  styleId: string | null;
  serverName: string;
  channelCount: number;
  roleCount: number;
  createdBy: string;
  createdAt: string;
  isFirst: boolean;
}> {
  const rows = db
    .prepare(
      `SELECT version_num, reason, style_id, server_name, channel_count, role_count, created_by, created_at
       FROM tiro_server_snapshots
       WHERE guild_id = ?
       ORDER BY version_num ASC`
    )
    .all(guildId) as Array<{
    version_num: number;
    reason: string;
    style_id: string | null;
    server_name: string;
    channel_count: number;
    role_count: number;
    created_by: string;
    created_at: string;
  }>;

  if (rows.length === 0) return [];
  const firstVer = rows[0].version_num;
  const mapped = rows.map((r) => ({
    versionNum: r.version_num,
    reason: r.reason,
    styleId: r.style_id,
    serverName: r.server_name,
    channelCount: r.channel_count,
    roleCount: r.role_count,
    createdBy: r.created_by,
    createdAt: r.created_at,
    isFirst: r.version_num === firstVer,
  }));

  return mapped.reverse().slice(0, limit);
}

export function formatGuildSnapshotsHint(guildId?: string): string {
  if (!guildId) return '';
  const snaps = listGuildSnapshots(guildId, 8);
  if (snaps.length === 0) return '';
  const ordered = [...snaps].reverse();
  return `\nServerSnapshotsHistory: ${ordered
    .map(
      (s) =>
        `v${s.versionNum}${s.isFirst ? '(الأول)' : ''} "${s.serverName}" [${s.channelCount}ch/${s.roleCount}roles, ${s.reason}]`
    )
    .join(' -> ')}`;
}

async function batchRun<T, R>(items: T[], size: number, fn: (item: T) => Promise<R>, delayMs = 130): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += size) {
    const chunk = items.slice(i, i + size);
    const chunkRes = await Promise.all(chunk.map(fn));
    results.push(...chunkRes);
    if (i + size < items.length && delayMs > 0) {
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  return results;
}

export async function restoreGuildSnapshot(
  guild: Guild,
  selector: 'first' | 'previous' | number | string,
  opts: { callerId: string; callerUsername: string; currentChannelId?: string }
): Promise<{
  ok: boolean;
  error?: string;
  restoredVersion?: number;
  serverName?: string;
  reason?: string;
  deletedChannels?: number;
  deletedRoles?: number;
  restoredRoles?: number;
  restoredCategories?: number;
  restoredChannels?: number;
  landedChannelId?: string | null;
  currentChannelDeleted?: boolean;
}> {
  const me = guild.members.me ?? (await guild.members.fetchMe().catch(() => null));
  if (
    !me?.permissions.has(PermissionFlagsBits.Administrator) &&
    (!me?.permissions.has(PermissionFlagsBits.ManageChannels) ||
      !me?.permissions.has(PermissionFlagsBits.ManageRoles))
  ) {
    return {
      ok: false,
      error: 'البوت يحتاج صلاحية **Manage Channels** و **Manage Roles** (أو Administrator) لاسترجاع نسخة السيرفر.',
    };
  }

  const allSnapshots = db
    .prepare(
      `SELECT * FROM tiro_server_snapshots
       WHERE guild_id = ?
       ORDER BY version_num ASC`
    )
    .all(guild.id) as ServerSnapshotRow[];

  if (allSnapshots.length === 0) {
    return { ok: false, error: 'ما لقيت أي نسخة محفوظة لهذا السيرفر بعد.' };
  }

  const liveData = await extractLiveGuildData(guild);
  const rawSel = String(selector ?? 'previous').trim().toLowerCase();

  let target: ServerSnapshotRow | undefined;
  if (
    rawSel === 'first' ||
    /^(?:اول|أول|الاول|الأول|اصلي|أصلي|الاصلي|الأصلي|البدايه|البداية|v1|#?1)$/.test(rawSel)
  ) {
    target = allSnapshots[0];
  } else if (
    rawSel === 'previous' ||
    /^(?:قبل|السابق|السابقه|السابقة|اللي قبل|الي قبل|الماضي|prev|undo|last)$/.test(rawSel)
  ) {
    // Pick the newest snapshot whose structure is genuinely different from the current live server
    // (skipping the snapshot that represents the current state if one was saved right after the last build!)
    const nonCurrent = [...allSnapshots]
      .reverse()
      .filter((s) => s.structure_hash !== liveData.structureHash);
    if (nonCurrent.length > 0) {
      target = nonCurrent[0];
    } else if (allSnapshots.length >= 2) {
      target = allSnapshots[allSnapshots.length - 2];
    } else {
      target = allSnapshots[0];
    }
  } else {
    const numMatch = rawSel.match(/\d+/);
    const verNum = numMatch ? Number.parseInt(numMatch[0], 10) : NaN;
    if (Number.isFinite(verNum)) {
      target = allSnapshots.find((s) => s.version_num === verNum);
    }
  }

  if (!target) {
    return {
      ok: false,
      error: `ما لقيت النسخة المطلوبة (${selector}). النسخ المتاحة: ${allSnapshots
        .map((s) => `v${s.version_num}`)
        .join('، ')}.`,
    };
  }

  // Save current state before rolling back (only if distinct) so nothing is ever lost
  await captureGuildSnapshot(guild, `قبل الاسترجاع إلى v${target.version_num}`, opts.callerUsername);

  const targetRoles = safeJsonParse<SnapshotRoleEntry[]>(target.roles_json, []).filter((r) => !r.managed);
  const targetCategories = safeJsonParse<SnapshotCategoryEntry[]>(target.categories_json, []);
  const targetChannels = safeJsonParse<SnapshotChannelEntry[]>(target.channels_json, []);

  // 1) Delete current channels (non-categories except caller's current channel first, then categories)
  const liveChannels = Array.from(
    (await guild.channels.fetch().catch(() => guild.channels.cache)).values()
  ).filter((c): c is NonNullable<typeof c> => Boolean(c));

  const callerCh = opts.currentChannelId
    ? liveChannels.find((c) => c.id === opts.currentChannelId) || null
    : null;
  const nonCatTargets = liveChannels.filter(
    (c) => c.type !== ChannelType.GuildCategory && c.id !== opts.currentChannelId
  );
  const catTargets = liveChannels.filter((c) => c.type === ChannelType.GuildCategory);

  let deletedChannels = 0;
  for (const grp of [nonCatTargets, catTargets]) {
    const res = await batchRun(
      grp,
      3,
      async (ch) => {
        try {
          await ch.delete(`Restoring snapshot v${target!.version_num} by ${opts.callerUsername}`);
          return true;
        } catch {
          return false;
        }
      },
      140
    );
    deletedChannels += res.filter(Boolean).length;
  }

  // 2) Delete current deletable roles
  const liveRoles = Array.from(
    (await guild.roles.fetch().catch(() => guild.roles.cache)).values()
  ).filter((r) => r.id !== guild.id && !r.managed && r.position < me.roles.highest.position);

  const delRolesRes = await batchRun(
    liveRoles,
    3,
    async (r) => {
      try {
        await r.delete(`Restoring snapshot v${target!.version_num} by ${opts.callerUsername}`);
        return true;
      } catch {
        return false;
      }
    },
    140
  );
  const deletedRoles = delRolesRes.filter(Boolean).length;

  // 3) Recreate roles from lowest position to highest so hierarchy matches
  const roleIdMap = new Map<string, string>();
  const roleNameMap = new Map<string, string>();
  roleIdMap.set(guild.roles.everyone.id, guild.roles.everyone.id);
  roleNameMap.set('@everyone', guild.roles.everyone.id);

  const rolesAsc = [...targetRoles].sort((a, b) => a.position - b.position);
  let restoredRoles = 0;
  for (const rSpec of rolesAsc) {
    try {
      const colorInt = /^#?[0-9a-fA-F]{6}$/.test(rSpec.colorHex)
        ? Number.parseInt(rSpec.colorHex.replace('#', ''), 16)
        : 0;
      const perms = BigInt(rSpec.permissionsBitfield || '0');
      const created = await guild.roles.create({
        name: rSpec.name.slice(0, 80),
        color: colorInt,
        hoist: Boolean(rSpec.hoist),
        mentionable: Boolean(rSpec.mentionable),
        permissions: perms,
        reason: `Restore snapshot v${target.version_num}`,
      });
      if (created) {
        restoredRoles += 1;
        roleIdMap.set(rSpec.id, created.id);
        roleNameMap.set(rSpec.name.toLowerCase(), created.id);
      }
    } catch {
      // skip role if permission hierarchy blocks a bitfield
    }
  }

  const mapSnapshotOverwrites = (overwrites: SnapshotOverwriteEntry[]): OverwriteResolvable[] => {
    const out: OverwriteResolvable[] = [];
    for (const ov of overwrites || []) {
      let targetId: string | undefined;
      if (ov.targetType === 'everyone' || ov.targetName === '@everyone') {
        targetId = guild.roles.everyone.id;
      } else if (ov.targetType === 'role') {
        targetId = roleIdMap.get(ov.targetId) || roleNameMap.get(ov.targetName.toLowerCase());
      } else if (ov.targetType === 'member') {
        targetId = ov.targetId;
      }
      if (!targetId) continue;
      try {
        out.push({
          id: targetId,
          allow: BigInt(ov.allowBitfield || '0'),
          deny: BigInt(ov.denyBitfield || '0'),
        });
      } catch {
        // ignore invalid overwrite bitfield
      }
    }
    return out;
  };

  // 4) Recreate categories in original order
  const categoryIdByOldId = new Map<string, string>();
  const categoryIdByName = new Map<string, string>();
  let restoredCategories = 0;

  for (const cat of [...targetCategories].sort((a, b) => a.position - b.position)) {
    try {
      const createdCat = await guild.channels.create({
        name: cat.name.slice(0, 90),
        type: ChannelType.GuildCategory,
        permissionOverwrites: mapSnapshotOverwrites(cat.overwrites),
        reason: `Restore snapshot v${target.version_num}`,
      });
      if (createdCat) {
        restoredCategories += 1;
        categoryIdByOldId.set(cat.id, createdCat.id);
        categoryIdByName.set(cat.name.toLowerCase(), createdCat.id);
      }
    } catch {
      // skip failed category
    }
  }

  // 5) Recreate channels in original order
  const isCommunity = guild.features?.includes('COMMUNITY') ?? false;
  let restoredChannels = 0;
  let landedChannelId: string | null = null;

  await batchRun(
    [...targetChannels].sort((a, b) => a.position - b.position),
    3,
    async (chSpec) => {
      try {
        let chType = chSpec.type;
        if (
          !isCommunity &&
          (chType === ChannelType.GuildAnnouncement || chType === ChannelType.GuildForum)
        ) {
          chType = ChannelType.GuildText;
        }
        const parentId =
          (chSpec.parentId ? categoryIdByOldId.get(chSpec.parentId) : undefined) ||
          (chSpec.parentName ? categoryIdByName.get(chSpec.parentName.toLowerCase()) : undefined);

        const payload: Record<string, unknown> = {
          name: chSpec.name.slice(0, 90),
          type: chType,
          parent: parentId,
          nsfw: Boolean(chSpec.nsfw),
          permissionOverwrites: mapSnapshotOverwrites(chSpec.overwrites),
          reason: `Restore snapshot v${target!.version_num}`,
        };
        if (
          (chType === ChannelType.GuildText ||
            chType === ChannelType.GuildAnnouncement ||
            chType === ChannelType.GuildForum) &&
          chSpec.topic
        ) {
          payload.topic = chSpec.topic.slice(0, 500);
        }
        if (
          (chType === ChannelType.GuildText || chType === ChannelType.GuildForum) &&
          chSpec.rateLimitPerUser > 0
        ) {
          payload.rateLimitPerUser = Math.min(21600, chSpec.rateLimitPerUser);
        }
        if (chType === ChannelType.GuildVoice && chSpec.userLimit && chSpec.userLimit > 0) {
          payload.userLimit = Math.min(99, chSpec.userLimit);
        }
        const created = await guild.channels.create(
          payload as unknown as Parameters<typeof guild.channels.create>[0]
        );
        if (created) {
          restoredChannels += 1;
          if (
            !landedChannelId &&
            (created.type === ChannelType.GuildText || created.type === ChannelType.GuildAnnouncement)
          ) {
            landedChannelId = created.id;
          }
        }
      } catch {
        // skip unsupported or blocked channel
      }
    },
    140
  );

  // 6) Restore server name & icon if changed
  if (me.permissions.has(PermissionFlagsBits.ManageGuild)) {
    if (target.server_name && target.server_name !== guild.name) {
      await guild.setName(target.server_name, `Restore snapshot v${target.version_num}`).catch(() => {});
    }
    const curIcon = guild.iconURL({ extension: 'png', size: 512 });
    if (target.icon_url && target.icon_url !== curIcon) {
      await guild.setIcon(target.icon_url, `Restore snapshot v${target.version_num}`).catch(() => {});
    }
  }

  // 7) Delete the caller's old temporary channel VERY LAST so the guild looks cleanly restored
  let currentChannelDeleted = false;
  if (callerCh && restoredChannels > 0) {
    try {
      await callerCh.delete(`Finish restoring snapshot v${target.version_num}`);
      deletedChannels += 1;
      currentChannelDeleted = true;
    } catch {
      // Community rules/system channel can't be deleted; keep gracefully
    }
  }

  return {
    ok: true,
    restoredVersion: target.version_num,
    serverName: target.server_name,
    reason: target.reason,
    deletedChannels,
    deletedRoles,
    restoredRoles,
    restoredCategories,
    restoredChannels,
    landedChannelId,
    currentChannelDeleted,
  };
}
