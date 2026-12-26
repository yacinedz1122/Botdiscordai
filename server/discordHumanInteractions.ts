import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import sharp from 'sharp';
import { runUnifiedAi, type ContentBlock } from './aiCascade.ts';
import { db } from './db.ts';
import { analyzeVoiceAudioFromUrl } from './discordVoice.ts';

// ==========================================
// SCHEMA INITIALIZATION
// ==========================================

db.exec(`
  CREATE TABLE IF NOT EXISTS tiro_bot_aliases (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scope TEXT NOT NULL,
    scope_id TEXT NOT NULL,
    alias TEXT NOT NULL,
    alias_lower TEXT NOT NULL,
    created_by TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    UNIQUE(scope, scope_id, alias_lower)
  );

  CREATE TABLE IF NOT EXISTS tiro_gif_mode_targets (
    target_key TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    target_name TEXT NOT NULL DEFAULT '',
    enabled INTEGER NOT NULL DEFAULT 1,
    frequency_pct INTEGER NOT NULL DEFAULT 38,
    consecutive_no_gif INTEGER NOT NULL DEFAULT 0,
    consecutive_with_gif INTEGER NOT NULL DEFAULT 0,
    total_replies INTEGER NOT NULL DEFAULT 0,
    last_gif_at TEXT,
    last_query TEXT NOT NULL DEFAULT '',
    enabled_by TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_tiro_aliases_scope
    ON tiro_bot_aliases(scope, scope_id);

  CREATE INDEX IF NOT EXISTS idx_tiro_gif_targets_guild
    ON tiro_gif_mode_targets(guild_id, enabled);
`);

// ==========================================
// 1. CUSTOM BOT CALL-NAMES / ALIASES
// ==========================================

export type BotAliasScope = 'user' | 'guild' | 'global';

export interface BotAliasRecord {
  id: number;
  scope: BotAliasScope;
  scope_id: string;
  alias: string;
  alias_lower: string;
  created_by: string;
  created_at: string;
}

const BUILTIN_BOT_ALIASES = ['تيرو', 'تييرو', 'tiro'] as const;

const FORBIDDEN_BOT_ALIASES = new Set([
  'أنا', 'انا', 'انت', 'أنت', 'انتي', 'أنتي', 'هو', 'هي', 'هم', 'نحن', 'احنا',
  'يا', 'هلا', 'مرحبا', 'اهلا', 'أهلاً', 'سلام', 'السلام', 'نعم', 'لا', 'ايه',
  'ايوه', 'طيب', 'تمام', 'اوك', 'اووك', 'كويس', 'حلو', 'شباب', 'بنات', 'ناس',
  'واحد', 'حد', 'شخص', 'بوت', 'البوت', 'ياخي', 'اخوي', 'والله', 'يعني', 'عادي',
  'ممكن', 'لو', 'بس', 'كل', 'شي', 'شوي', 'هنا', 'اليوم', 'بكره', 'امس', 'مع',
  'رد', 'ردي', 'جاوب', 'ترد', 'باسم', 'اسم', 'اسمي', 'اسمك', 'بناديك', 'ناديك',
  'me', 'you', 'he', 'she', 'they', 'we', 'bot', 'hi', 'hey', 'hello', 'yo',
  'ok', 'okay', 'yes', 'no', 'lol', 'lmao', 'bro', 'dude', 'man', 'guys', 'all',
  'please', 'thanks', 'thank', 'what', 'why', 'how', 'who', 'where', 'when',
]);

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function normalizeArabicForMatch(value: string): string {
  return String(value || '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '') // remove tashkeel & tatweel
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .toLowerCase();
}

function normalizeAliasCandidate(raw: string): string {
  return raw
    .replace(/[<@!&#>*"'`~،,!.؟?:()[\]{}«»“”‘’]+/g, ' ')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function validateBotAliasCandidate(raw: string): { ok: true; alias: string } | { ok: false; error: string } {
  const cleaned = normalizeAliasCandidate(raw);
  if (!cleaned || cleaned.length < 2) {
    return { ok: false, error: 'الاسم قصير جداً — اكتب اسماً أو لقباً من حرفين على الأقل.' };
  }
  if (cleaned.length > 32) {
    return { ok: false, error: 'الاسم طويل جداً — الحد الأقصى 32 حرفاً.' };
  }
  if (/^[\d\s_-]+$/.test(cleaned)) {
    return { ok: false, error: 'لا يصلح أن يكون الاسم أرقاماً فقط.' };
  }
  if (!/[\p{L}]/u.test(cleaned)) {
    return { ok: false, error: 'يجب أن يحتوي الاسم على حروف واضحة.' };
  }
  if (FORBIDDEN_BOT_ALIASES.has(cleaned.toLowerCase()) || FORBIDDEN_BOT_ALIASES.has(normalizeArabicForMatch(cleaned))) {
    return { ok: false, error: `الكلمة "${cleaned}" كلمة شائعة ولا تصلح كاسم نداء للبوت.` };
  }
  return { ok: true, alias: cleaned };
}

export function registerBotCallName(params: {
  alias: string;
  scope: BotAliasScope;
  scopeId: string;
  createdBy: string;
}): { ok: boolean; alias?: string; scope?: BotAliasScope; alreadyExists?: boolean; error?: string } {
  const valid = validateBotAliasCandidate(params.alias);
  if (!valid.ok) return valid;

  const alias = valid.alias;
  const aliasLower = normalizeArabicForMatch(alias);
  const scopeId = params.scope === 'global' ? 'global' : String(params.scopeId || '').trim();
  if (!scopeId) {
    return { ok: false, error: 'تعذر تحديد نطاق الاسم (المستخدم أو السيرفر).' };
  }

  const existing = db
    .prepare('SELECT id, alias FROM tiro_bot_aliases WHERE scope = ? AND scope_id = ? AND (alias_lower = ? OR alias_lower = ?)')
    .get(params.scope, scopeId, aliasLower, alias.toLowerCase()) as { id: number; alias: string } | undefined;
  if (existing) {
    return { ok: true, alias: existing.alias || alias, scope: params.scope, alreadyExists: true };
  }

  const currentCountRow = db
    .prepare('SELECT COUNT(*) as cnt FROM tiro_bot_aliases WHERE scope = ? AND scope_id = ?')
    .get(params.scope, scopeId) as { cnt: number };
  if (currentCountRow.cnt >= 40) {
    return { ok: false, error: 'وصلت للحد الأقصى للأسماء المسجلة في هذا النطاق (40 اسماً). احذف اسماً قديماً أولاً.' };
  }

  db.prepare(
    `INSERT INTO tiro_bot_aliases (scope, scope_id, alias, alias_lower, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(params.scope, scopeId, alias, aliasLower, params.createdBy, new Date().toISOString());

  return { ok: true, alias, scope: params.scope, alreadyExists: false };
}

export function removeBotCallName(params: {
  alias: string;
  userId?: string | null;
  guildId?: string | null;
  scope?: BotAliasScope | 'auto';
}): { ok: boolean; removedCount: number; alias?: string; error?: string } {
  const cleaned = normalizeAliasCandidate(params.alias);
  if (!cleaned) {
    return { ok: false, removedCount: 0, error: 'حدد الاسم الذي تريد إزالته.' };
  }
  const lower = cleaned.toLowerCase();
  const norm = normalizeArabicForMatch(cleaned);
  if (BUILTIN_BOT_ALIASES.includes(lower as (typeof BUILTIN_BOT_ALIASES)[number])) {
    return { ok: false, removedCount: 0, error: `"${cleaned}" هو الاسم الأساسي للبوت ولا يمكن حذفه.` };
  }

  let removed = 0;
  const scope = params.scope || 'auto';
  if ((scope === 'user' || scope === 'auto') && params.userId) {
    const r = db
      .prepare('DELETE FROM tiro_bot_aliases WHERE scope = ? AND scope_id = ? AND (alias_lower = ? OR alias_lower = ?)')
      .run('user', params.userId, norm, lower);
    removed += r.changes;
  }
  if ((scope === 'guild' || scope === 'auto') && params.guildId) {
    const r = db
      .prepare('DELETE FROM tiro_bot_aliases WHERE scope = ? AND scope_id = ? AND (alias_lower = ? OR alias_lower = ?)')
      .run('guild', params.guildId, norm, lower);
    removed += r.changes;
  }
  if (scope === 'global' || (scope === 'auto' && removed === 0)) {
    const r = db
      .prepare('DELETE FROM tiro_bot_aliases WHERE scope = ? AND scope_id = ? AND (alias_lower = ? OR alias_lower = ?)')
      .run('global', 'global', norm, lower);
    removed += r.changes;
  }

  return removed > 0
    ? { ok: true, removedCount: removed, alias: cleaned }
    : { ok: false, removedCount: 0, error: `لم أجد الاسم "${cleaned}" مسجلاً ضمن أسماء النداء.` };
}

export function listBotCallNames(params: {
  userId?: string | null;
  guildId?: string | null;
  guildNickname?: string | null;
}): {
  builtIn: string[];
  guildNickname: string | null;
  personal: BotAliasRecord[];
  server: BotAliasRecord[];
  global: BotAliasRecord[];
  allActiveNames: string[];
} {
  const personal = params.userId
    ? (db
        .prepare('SELECT * FROM tiro_bot_aliases WHERE scope = ? AND scope_id = ? ORDER BY id DESC')
        .all('user', params.userId) as BotAliasRecord[])
    : [];
  const server = params.guildId
    ? (db
        .prepare('SELECT * FROM tiro_bot_aliases WHERE scope = ? AND scope_id = ? ORDER BY id DESC')
        .all('guild', params.guildId) as BotAliasRecord[])
    : [];
  const global = db
    .prepare('SELECT * FROM tiro_bot_aliases WHERE scope = ? AND scope_id = ? ORDER BY id DESC')
    .all('global', 'global') as BotAliasRecord[];

  const nickValid = params.guildNickname ? validateBotAliasCandidate(params.guildNickname) : null;
  const guildNickname = nickValid?.ok ? nickValid.alias : null;

  const seen = new Set<string>();
  const allActiveNames: string[] = [];
  for (const candidate of [
    ...BUILTIN_BOT_ALIASES,
    ...(guildNickname ? [guildNickname] : []),
    ...personal.map((r) => r.alias),
    ...server.map((r) => r.alias),
    ...global.map((r) => r.alias),
  ]) {
    const k = normalizeArabicForMatch(candidate);
    if (!seen.has(k)) {
      seen.add(k);
      allActiveNames.push(candidate);
    }
  }

  return {
    builtIn: [...BUILTIN_BOT_ALIASES],
    guildNickname,
    personal,
    server,
    global,
    allActiveNames,
  };
}

export interface BotCallMatchResult {
  matched: boolean;
  matchedAlias: string | null;
  isBuiltin: boolean;
  isDirectCall: boolean;
  aliases: string[];
}

function buildAliasMatchPatterns(alias: string): string[] {
  const norm = normalizeArabicForMatch(alias);
  const forms = new Set<string>([alias, norm]);
  // If Arabic alias doesn't start with الـ and has >= 3 chars, also recognize "الـ<alias>" (e.g. صقر / الصقر)
  if (/^[\u0600-\u06FF]/u.test(norm) && norm.length >= 3 && !norm.startsWith('ال')) {
    forms.add(`ال${norm}`);
  }
  return Array.from(forms).filter(Boolean).map(escapeRegex);
}

export function matchBotCallAlias(
  text: string,
  params: {
    userId?: string | null;
    guildId?: string | null;
    guildNickname?: string | null;
  }
): BotCallMatchResult {
  const rawTrimmed = String(text || '').trim();
  const { allActiveNames } = listBotCallNames(params);
  // Longest first so multi-word nicknames match cleanly before subwords
  const sortedAliases = [...allActiveNames].sort((a, b) => b.length - a.length);
  if (!rawTrimmed) {
    return { matched: false, matchedAlias: null, isBuiltin: false, isDirectCall: false, aliases: sortedAliases };
  }

  const normalizedText = normalizeArabicForMatch(rawTrimmed);
  const candidatesToScan = normalizedText === rawTrimmed ? [rawTrimmed] : [rawTrimmed, normalizedText];

  for (const alias of sortedAliases) {
    const patternGroup = `(?:${buildAliasMatchPatterns(alias).join('|')})`;
    const wholeRe = new RegExp(`(?<![\\p{L}\\p{N}_])(?:يا\\s*)?${patternGroup}(?![\\p{L}\\p{N}_])`, 'iu');

    const matchedBody = candidatesToScan.find((cand) => wholeRe.test(cand));
    if (!matchedBody) continue;

    const startRe = new RegExp(`^(?:يا\\s*)?${patternGroup}(?:[\\s،,!.؟?:-]|$)`, 'iu');
    const vocativeRe = new RegExp(
      `(?:^|[\\s،,!.؟?:-])(?:يا\\s*|هلا\\s+|اهلا\\s+|مرحبا\\s+|سلام\\s+|وينك\\s+|وين\\s+|كيفك\\s+|شلونك\\s+|اقول\\s+|اسمع\\s+|hey\\s+|hi\\s+|yo\\s+|ok\\s+|hello\\s+)${patternGroup}(?![\\p{L}\\p{N}_])`,
      'iu'
    );
    const trailingRe = new RegExp(`(?:[\\s،,!.؟?:-])(?:يا\\s*)?${patternGroup}[\\s،,!.؟?:-]*$`, 'iu');
    const isDirectCall = startRe.test(matchedBody) || vocativeRe.test(matchedBody) || trailingRe.test(matchedBody);
    const isBuiltin = BUILTIN_BOT_ALIASES.includes(alias.toLowerCase() as (typeof BUILTIN_BOT_ALIASES)[number]);

    return {
      matched: true,
      matchedAlias: alias,
      isBuiltin,
      isDirectCall,
      aliases: sortedAliases,
    };
  }

  return {
    matched: false,
    matchedAlias: null,
    isBuiltin: false,
    isDirectCall: false,
    aliases: sortedAliases,
  };
}

export function stripMatchedBotAlias(text: string, aliases: string[]): string {
  let out = String(text || '').trim();
  const sorted = [...aliases].sort((a, b) => b.length - a.length);
  for (const alias of sorted) {
    const patternGroup = `(?:${buildAliasMatchPatterns(alias).join('|')})`;
    out = out
      .replace(new RegExp(`^(?:يا\\s*)?${patternGroup}[\\s،,:-]*`, 'iu'), '')
      .replace(new RegExp(`[\\s،,:-]*(?:يا\\s*)?${patternGroup}$`, 'iu'), '')
      .trim();
  }
  return out;
}

/**
 * Deterministic fallback detector for explicit call-name training sentences such as:
 * "لما نناديك باسم صقر رد", "لو ناديناك بـ ذيب رد علينا", "من اليوم اسمك فهد", "بناديك شبح".
 * Runs automatically when Tiro is already being addressed so any user can reliably teach him a name.
 */
export function detectAndRegisterCallNameFromText(
  text: string,
  params: { userId: string; guildId?: string | null }
): { detected: boolean; registered?: boolean; alias?: string; scope?: BotAliasScope; alreadyExists?: boolean } {
  const cleaned = String(text || '')
    .replace(/<@!?\d+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return { detected: false };

  // Strip leading "تيرو" / "يا تيرو"
  const withoutTiro = cleaned
    .replace(/^(?:يا\s*)?(?:تيرو|تييرو|tiro)[،,:\s-]*/iu, '')
    .trim();

  const patterns: RegExp[] = [
    /(?:لما|لو|اذا|إذا|حين|متى|كلما|اي\s*شخص|أي\s*شخص|حد|احد|أحد)\s+(?:نناديك|ناديناك|يناديك|ينادونك|ناداك|ناديتك|نقولك|نقول\s*لك)\s+(?:باسم|بـ\s*|ب\s+|اسم\s+)?["'«“]?([^"'»”\n\r،,!.؟?]{2,32})["'»”]?/iu,
    /(?:نناديك|ناديناك|بناديك|راح\s*اناديك|بصير\s*اناديك|اناديك)\s+(?:باسم|بـ\s*|ب\s+|اسم\s+)?["'«“]?([^"'»”\n\r،,!.؟?]{2,32})["'»”]?/iu,
    /(?:من\s*اليوم|خلاص|صار|خلي|سميناك|سميتك)\s+(?:اسمك|لقبك)\s+(?:هو\s+)?["'«“]?([^"'»”\n\r،,!.؟?]{2,32})["'»”]?/iu,
    /(?:when\s+(?:we|someone|anyone|i)\s+call(?:s)?\s+you|call\s+you)\s+(?:by\s+)?["']?([a-z0-9\u0600-\u06FF _-]{2,28})["']?\s*(?:reply|respond|answer|from\s+now)?/iu,
  ];

  for (const re of patterns) {
    const m = withoutTiro.match(re);
    if (!m?.[1]) continue;

    let candidate = m[1]
      .replace(/^(?:باسم|بـ|اسم|لقب)\s+/iu, '')
      .replace(/\s+(?:رد\s*(?:عليه|عليها|علينا|علي|بسرعة|فورا|فوراً)?|ترد(?:\s+عليه|\s+علينا)?|جاوب(?:\s+عليه|\s+علينا)?|واسمع|واسكت|reply|respond|answer).*$/iu, '')
      .trim();
    // If phrase has trailing filler like "معين" in generic meta-questions ("باسم معين"), skip false generic capture
    if (/^(?:معين|محدد|كذا|شي|أي|اي|ثاني|جديد|كذا وكذا|specific|something)$/iu.test(normalizeArabicForMatch(candidate))) {
      continue;
    }
    // Keep up to 3 words max for a nickname
    const words = candidate.split(/\s+/).filter(Boolean);
    if (words.length > 3) {
      candidate = words.slice(0, 2).join(' ');
    }

    const scope: BotAliasScope = params.guildId ? 'guild' : 'user';
    const scopeId = params.guildId || params.userId;
    const reg = registerBotCallName({
      alias: candidate,
      scope,
      scopeId,
      createdBy: params.userId,
    });
    if (reg.ok) {
      return {
        detected: true,
        registered: true,
        alias: reg.alias,
        scope: reg.scope,
        alreadyExists: reg.alreadyExists,
      };
    }
  }

  return { detected: false };
}

// ==========================================
// 2. HUMAN-LIKE PER-PERSON GIF CONVERSATION MODE
// ==========================================

export interface GifModeTargetRow {
  target_key: string;
  guild_id: string;
  user_id: string;
  target_name: string;
  enabled: number;
  frequency_pct: number;
  consecutive_no_gif: number;
  consecutive_with_gif: number;
  total_replies: number;
  last_gif_at: string | null;
  last_query: string;
  enabled_by: string;
  updated_at: string;
}

export function setGifModeTarget(params: {
  guildId?: string | null;
  userId: string;
  targetName?: string | null;
  enabled: boolean;
  frequencyPct?: number;
  enabledBy: string;
}): GifModeTargetRow {
  const scopeGuild = params.guildId?.trim() || 'global';
  const targetKey = `${scopeGuild}:${params.userId}`;
  const clampedFreq = Math.max(15, Math.min(65, Math.round(params.frequencyPct ?? 38)));
  const nowIso = new Date().toISOString();

  db.prepare(
    `INSERT INTO tiro_gif_mode_targets (
       target_key, guild_id, user_id, target_name, enabled, frequency_pct,
       consecutive_no_gif, consecutive_with_gif, total_replies, last_gif_at, last_query, enabled_by, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, 0, 0, 0, NULL, '', ?, ?)
     ON CONFLICT(target_key) DO UPDATE SET
       target_name = CASE WHEN excluded.target_name <> '' THEN excluded.target_name ELSE tiro_gif_mode_targets.target_name END,
       enabled = excluded.enabled,
       frequency_pct = excluded.frequency_pct,
       consecutive_no_gif = 0,
       consecutive_with_gif = 0,
       enabled_by = excluded.enabled_by,
       updated_at = excluded.updated_at`
  ).run(
    targetKey,
    scopeGuild,
    params.userId,
    params.targetName || '',
    params.enabled ? 1 : 0,
    clampedFreq,
    params.enabledBy,
    nowIso
  );

  // If disabling on a specific guild and no enabled state should linger, keep guild record accurate;
  // callers can also explicitly disable global scope via guildId='global'.
  return db.prepare('SELECT * FROM tiro_gif_mode_targets WHERE target_key = ?').get(targetKey) as GifModeTargetRow;
}

export function getGifModeTarget(guildId: string | null | undefined, userId: string): GifModeTargetRow | null {
  if (guildId) {
    const guildRow = db
      .prepare('SELECT * FROM tiro_gif_mode_targets WHERE guild_id = ? AND user_id = ?')
      .get(guildId, userId) as GifModeTargetRow | undefined;
    if (guildRow) {
      return guildRow.enabled ? guildRow : null;
    }
  }
  const globalRow = db
    .prepare('SELECT * FROM tiro_gif_mode_targets WHERE guild_id = ? AND user_id = ?')
    .get('global', userId) as GifModeTargetRow | undefined;
  return globalRow && globalRow.enabled ? globalRow : null;
}

export function listGifModeTargets(guildId?: string | null): GifModeTargetRow[] {
  if (guildId) {
    return db
      .prepare(
        `SELECT * FROM tiro_gif_mode_targets
         WHERE enabled = 1 AND (guild_id = ? OR guild_id = 'global')
         ORDER BY updated_at DESC`
      )
      .all(guildId) as GifModeTargetRow[];
  }
  return db
    .prepare('SELECT * FROM tiro_gif_mode_targets WHERE enabled = 1 ORDER BY updated_at DESC')
    .all() as GifModeTargetRow[];
}

export function shouldSendHumanGifNow(params: {
  target: GifModeTargetRow;
  replyText: string;
  userQuery: string;
  hasExistingMedia: boolean;
  randomValue?: number;
}): { send: boolean; probability: number; reason: string } {
  const { target, replyText, userQuery, hasExistingMedia } = params;
  if (!target.enabled) {
    return { send: false, probability: 0, reason: 'disabled' };
  }
  if (hasExistingMedia) {
    return { send: false, probability: 0, reason: 'existing_media' };
  }
  const cleanReply = replyText.trim();
  if (!cleanReply) {
    return { send: false, probability: 0, reason: 'empty_reply' };
  }
  if (/^(?:⚠️|❌|🔒|⛔)|(?:تعذر|حدث خطأ|غير مصرح|لا تملك صلاحية|not found|error)/i.test(cleanReply)) {
    return { send: false, probability: 0, reason: 'error_or_refusal' };
  }
  if (cleanReply.includes('```') || cleanReply.length > 480 || cleanReply.split('\n').length >= 6) {
    return { send: false, probability: 0, reason: 'long_or_structured_info' };
  }
  // Never spam 3 GIFs in a row like a broken bot
  if (target.consecutive_with_gif >= 2) {
    return { send: false, probability: 0, reason: 'anti_spam_streak_cap' };
  }

  const combined = `${userQuery}\n${cleanReply}`;
  const strongExpressiveCue =
    /(ههه+|هههه|😂|🤣|😭|💀|😱|🥳|🔥|😒|🙄|😈|😎|❤️|💔|كفو|مبروك|احا|مستحيل|طقطقة|روست|ياخي|تستهبل|تمزح|هلا|ولكم|افا|لول|lmao|lol|wtf|bruh|bro|gg|rip)/i.test(
      combined
    );

  let prob = (target.frequency_pct || 38) / 100;
  if (target.consecutive_with_gif === 1) {
    // Rarely send two GIFs in a row — only if really punchy reaction (~10%)
    prob = strongExpressiveCue ? 0.1 : 0;
  } else if (target.consecutive_no_gif >= 3) {
    // After 3+ text-only replies, humans naturally drop a reaction GIF again
    prob = Math.min(0.85, prob + 0.35);
  } else if (strongExpressiveCue) {
    prob = Math.min(0.78, prob + 0.18);
  } else if (cleanReply.length < 35 && !/[!؟?]/.test(cleanReply)) {
    prob = Math.max(0.15, prob - 0.14);
  }

  const roll = params.randomValue ?? Math.random();
  return {
    send: roll < prob,
    probability: Number(prob.toFixed(2)),
    reason: strongExpressiveCue ? 'expressive_human_rhythm' : 'casual_human_rhythm',
  };
}

export async function searchReactionGifBuffer(
  searchQuery: string,
  avoidQuery?: string
): Promise<{ buffer: Buffer; url: string; query: string } | null> {
  const cleanQ = searchQuery
    .replace(/["'`\n\r]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 50);
  if (!cleanQ) return null;

  const slug = cleanQ.toLowerCase().replace(/[^a-z0-9\s-]+/g, '').trim().replace(/\s+/g, '-');
  if (!slug) return null;

  const tryUrls = async (qSlug: string): Promise<string[]> => {
    const pageUrl = `https://tenor.com/search/${encodeURIComponent(qSlug)}-gifs`;
    const res = await fetch(pageUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
      },
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return [];
    const html = await res.text();
    const rawMatches = [...html.matchAll(/https:\/\/media1?\.tenor\.com\/m\/[^"'\\\s<>]+\.gif/g)].map(
      (m) => m[0]
    );
    return Array.from(new Set(rawMatches));
  };

  let candidates = await tryUrls(slug).catch(() => []);
  if (candidates.length === 0 && cleanQ.split(' ').length > 1) {
    const shortSlug = cleanQ.split(' ').slice(0, 2).join('-').toLowerCase();
    candidates = await tryUrls(shortSlug).catch(() => []);
  }
  if (candidates.length === 0) return null;

  const pool = candidates.slice(0, 8);
  // Shuffle lightly so repeated themes don't return the exact same GIF every time
  const startIdx = avoidQuery && avoidQuery.toLowerCase() === cleanQ.toLowerCase() ? 1 : 0;
  const ordered = [
    ...pool.slice(startIdx).sort(() => Math.random() - 0.5),
    ...pool.slice(0, startIdx),
  ];

  for (const gifUrl of ordered.slice(0, 5)) {
    try {
      const r = await fetch(gifUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(7500),
      });
      if (!r.ok) continue;
      const arr = await r.arrayBuffer();
      if (arr.byteLength < 1024 || arr.byteLength > 8 * 1024 * 1024) continue;
      const buf = Buffer.from(arr);
      if (buf.subarray(0, 4).toString('ascii') !== 'GIF8') continue;
      return { buffer: buf, url: gifUrl, query: cleanQ };
    } catch {
      // try next candidate
    }
  }

  return null;
}

function pickFallbackGifQueryFromText(replyText: string, userQuery: string, mood?: string): string {
  const combined = `${userQuery} ${replyText}`;
  if (/(ههه+|😂|🤣|لول|lmao|lol)/i.test(combined)) return 'anime laughing funny';
  if (/(مبروك|كفو|🔥|🥳|أسطورة|رهيب)/i.test(combined)) return 'excited celebration clap';
  if (/(😱|احا|مستحيل|wtf|صدمة)/i.test(combined)) return 'shocked anime face';
  if (/(😒|🙄|تستهبل|ياخي|سخيف)/i.test(combined)) return 'suspicious side eye stare';
  if (/(😢|💔|افا|حزين|زعلان)/i.test(combined)) return 'sad cute pat';
  if (/(هلا|اهلا|ولكم|سلام|صباح|مساء)/i.test(combined)) return 'anime wave hello';
  if (mood === 'playful' || mood === 'hyped') return 'smug grinning reaction';
  if (mood === 'irritated' || mood === 'hurt') return 'unimpressed stare reaction';
  return 'nodding chill vibe';
}

export async function maybeGenerateHumanGifAttachment(params: {
  guildId?: string | null;
  userId: string;
  replyText: string;
  userQuery: string;
  humanMood?: string;
  hasExistingMedia: boolean;
}): Promise<{ buffer: Buffer; fileName: string; queryUsed: string } | null> {
  const target = getGifModeTarget(params.guildId, params.userId);
  if (!target) return null;

  const decision = shouldSendHumanGifNow({
    target,
    replyText: params.replyText,
    userQuery: params.userQuery,
    hasExistingMedia: params.hasExistingMedia,
  });

  const nowIso = new Date().toISOString();
  if (!decision.send) {
    db.prepare(
      `UPDATE tiro_gif_mode_targets
       SET consecutive_no_gif = consecutive_no_gif + 1,
           consecutive_with_gif = 0,
           total_replies = total_replies + 1,
           updated_at = ?
       WHERE target_key = ?`
    ).run(nowIso, target.target_key);
    return null;
  }

  let gifQuery = '';
  try {
    const aiRes = await runUnifiedAi({
      startGeminiModel: 'gemini-3.5-flash-lite',
      thinking_level: 'minimal',
      timeoutMs: 6500,
      system_instruction:
        'Pick ONE short expressive English reaction GIF search phrase (2 to 4 simple English words) matching the exact vibe/humor/emotion of Tiro replying to this friend. Avoid repeating the previous search query. Output ONLY those 2-4 words, nothing else.',
      input: `Human said: "${params.userQuery.slice(0, 180)}"\nTiro's mood: ${params.humanMood || 'warm'}\nTiro replied: "${params.replyText.slice(0, 220)}"${
        target.last_query ? `\nAvoid repeating: "${target.last_query}"` : ''
      }`,
    });
    const raw = (aiRes.output_text || '').replace(/[^a-zA-Z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
    if (raw.length >= 3 && raw.length <= 42) {
      gifQuery = raw;
    }
  } catch {
    // use deterministic mood fallback
  }

  if (!gifQuery) {
    gifQuery = pickFallbackGifQueryFromText(params.replyText, params.userQuery, params.humanMood);
  }

  let gifRes = await searchReactionGifBuffer(gifQuery, target.last_query);
  if (!gifRes) {
    const fbQ = pickFallbackGifQueryFromText(params.replyText, params.userQuery, params.humanMood);
    if (fbQ !== gifQuery) {
      gifRes = await searchReactionGifBuffer(fbQ, target.last_query);
    }
  }

  if (!gifRes) {
    db.prepare(
      `UPDATE tiro_gif_mode_targets
       SET consecutive_no_gif = consecutive_no_gif + 1,
           consecutive_with_gif = 0,
           total_replies = total_replies + 1,
           updated_at = ?
       WHERE target_key = ?`
    ).run(nowIso, target.target_key);
    return null;
  }

  db.prepare(
    `UPDATE tiro_gif_mode_targets
     SET consecutive_with_gif = consecutive_with_gif + 1,
         consecutive_no_gif = 0,
         total_replies = total_replies + 1,
         last_gif_at = ?,
         last_query = ?,
         updated_at = ?
     WHERE target_key = ?`
  ).run(nowIso, gifRes.query, nowIso, target.target_key);

  return {
    buffer: gifRes.buffer,
    fileName: 'reaction.gif',
    queryUsed: gifRes.query,
  };
}

// ==========================================
// 3. UNIVERSAL MULTIMODAL FILE ANALYZER (IMAGES / AUDIO / VIDEO / PDF / OFFICE / CODE / ZIP / BINARY)
// ==========================================

export interface UniversalAttachmentSource {
  url: string;
  name?: string | null;
  contentType?: string | null;
  sourceLabel?: string; // e.g. 'attached' | 'replied_message'
}

export interface AnalyzedFileBundle {
  geminiBlocks: ContentBlock[];
  openAiImageDataUrls: string[];
  contextSummary: string;
  inspectedCount: number;
  analyzedFiles: Array<{
    name: string;
    category: 'image' | 'audio' | 'video' | 'pdf' | 'office' | 'archive' | 'text' | 'binary';
    sizeBytes: number;
    mimeType: string;
    summary: string;
  }>;
}

const TEXT_CODE_EXT_RE =
  /\.(?:txt|md|markdown|json|jsonl|csv|tsv|xml|html|htm|css|scss|less|js|mjs|cjs|ts|tsx|jsx|py|java|c|cc|cpp|h|hpp|cs|go|rs|php|rb|swift|kt|kts|sql|sh|bash|zsh|bat|ps1|yaml|yml|toml|ini|conf|cfg|env|log|gitignore|dockerfile|makefile|graphql|prisma|proto)$/i;
const IMAGE_EXT_RE = /\.(?:png|jpe?g|webp|gif|bmp|tiff?)$/i;
const AUDIO_EXT_RE = /\.(?:mp3|wav|ogg|opus|m4a|aac|flac|wma|aiff?)$/i;
const VIDEO_EXT_RE = /\.(?:mp4|mov|webm|mkv|avi|m4v|3gp)$/i;
const OFFICE_ZIP_EXT_RE = /\.(?:docx|xlsx|pptx|odt|ods|odp|zip|jar|apk)$/i;

function guessExtFromNameOrUrl(name?: string | null, url?: string): string {
  const candidates = [name || '', url || ''];
  for (const c of candidates) {
    const clean = c.split('?')[0].split('#')[0];
    const m = clean.match(/\.[a-z0-9]{1,12}$/i);
    if (m) return m[0].toLowerCase();
  }
  return '';
}

function isProbablyUtf8Text(buf: Buffer): boolean {
  const sample = buf.subarray(0, Math.min(buf.length, 4096));
  if (sample.length === 0) return true;
  let bad = 0;
  for (let i = 0; i < sample.length; i++) {
    const b = sample[i];
    if (b === 0) return false;
    if (b < 32 && b !== 9 && b !== 10 && b !== 13) bad++;
  }
  return bad / sample.length < 0.05;
}

function detectMagicSignature(buf: Buffer): string {
  if (buf.length >= 4 && buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46) return 'PDF';
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'PNG';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'JPEG';
  if (buf.length >= 4 && buf.subarray(0, 4).toString('ascii') === 'GIF8') return 'GIF';
  if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'WEBP';
  if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WAVE') return 'WAV';
  if (buf.length >= 4 && buf.subarray(0, 4).toString('ascii') === 'OggS') return 'OGG';
  if (buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05)) return 'ZIP';
  if (buf.length >= 4 && buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46) return 'ELF executable';
  if (buf.length >= 2 && buf[0] === 0x4d && buf[1] === 0x5a) return 'PE/EXE/DLL';
  if (buf.length >= 15 && buf.subarray(0, 15).toString('ascii') === 'SQLite format 3') return 'SQLite DB';
  if (buf.length >= 8 && buf.subarray(4, 8).toString('ascii') === 'ftyp') return 'MP4/MOV ISO Media';
  return 'Binary';
}

interface ZipEntry {
  name: string;
  compressedSize: number;
  uncompressedSize: number;
  data: Buffer;
}

/**
 * Pure Node built-in ZIP reader (supports Stored=0 & Deflate=8 via zlib.inflateRawSync).
 * Handles .zip, .docx, .xlsx, .pptx reliably with zero external libraries.
 */
export function extractZipTextEntries(zipBuffer: Buffer, maxFiles = 30): ZipEntry[] {
  const entries: ZipEntry[] = [];
  // Find End of Central Directory record (PK\x05\x06) scanning backwards from end
  const maxSearch = Math.max(0, zipBuffer.length - 65558);
  let eocdOffset = -1;
  for (let i = zipBuffer.length - 22; i >= maxSearch; i--) {
    if (
      zipBuffer[i] === 0x50 &&
      zipBuffer[i + 1] === 0x4b &&
      zipBuffer[i + 2] === 0x05 &&
      zipBuffer[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) return entries;

  const totalEntries = zipBuffer.readUInt16LE(eocdOffset + 10);
  const cdOffset = zipBuffer.readUInt32LE(eocdOffset + 16);
  let ptr = cdOffset;

  for (let idx = 0; idx < totalEntries && entries.length < maxFiles && ptr + 46 <= zipBuffer.length; idx++) {
    if (
      zipBuffer[ptr] !== 0x50 ||
      zipBuffer[ptr + 1] !== 0x4b ||
      zipBuffer[ptr + 2] !== 0x01 ||
      zipBuffer[ptr + 3] !== 0x02
    ) {
      break;
    }
    const method = zipBuffer.readUInt16LE(ptr + 10);
    const compressedSize = zipBuffer.readUInt32LE(ptr + 20);
    const uncompressedSize = zipBuffer.readUInt32LE(ptr + 24);
    const nameLen = zipBuffer.readUInt16LE(ptr + 28);
    const extraLen = zipBuffer.readUInt16LE(ptr + 30);
    const commentLen = zipBuffer.readUInt16LE(ptr + 32);
    const localHeaderOffset = zipBuffer.readUInt32LE(ptr + 42);
    const entryName = zipBuffer.subarray(ptr + 46, ptr + 46 + nameLen).toString('utf8');
    ptr += 46 + nameLen + extraLen + commentLen;

    if (entryName.endsWith('/') || compressedSize > 6 * 1024 * 1024 || uncompressedSize > 12 * 1024 * 1024) {
      continue;
    }

    if (localHeaderOffset + 30 > zipBuffer.length) continue;
    const lhNameLen = zipBuffer.readUInt16LE(localHeaderOffset + 26);
    const lhExtraLen = zipBuffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + lhNameLen + lhExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > zipBuffer.length) continue;

    const rawSlice = zipBuffer.subarray(dataStart, dataEnd);
    try {
      let decoded: Buffer;
      if (method === 0) {
        decoded = Buffer.from(rawSlice);
      } else if (method === 8) {
        decoded = zlib.inflateRawSync(rawSlice);
      } else {
        continue;
      }
      entries.push({
        name: entryName,
        compressedSize,
        uncompressedSize: decoded.length,
        data: decoded,
      });
    } catch {
      // skip corrupted/encrypted entry
    }
  }
  return entries;
}

function stripXmlTagsReadable(xml: string): string {
  return xml
    .replace(/<\/(?:w:p|p|w:tr|tr|div|li|h[1-6]|br)[^>]*>/gi, '\n')
    .replace(/<(?:w:tab|tab)[^>]*\/?>/gi, '\t')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function extractArchiveOrOfficeText(buf: Buffer, ext: string): { isOffice: boolean; summaryText: string } {
  const entries = extractZipTextEntries(buf, 50);
  if (entries.length === 0) {
    return { isOffice: false, summaryText: 'أرشيف ZIP فارغ أو محمي بكلمة مرور.' };
  }

  // Word .docx
  const wordDoc = entries.find((e) => e.name === 'word/document.xml');
  if (ext === '.docx' || wordDoc) {
    const parts: string[] = [];
    for (const e of entries) {
      if (/^word\/(?:document|header\d+|footer\d+)\.xml$/i.test(e.name)) {
        const txt = stripXmlTagsReadable(e.data.toString('utf8'));
        if (txt) parts.push(txt);
      }
    }
    return {
      isOffice: true,
      summaryText: parts.join('\n\n').slice(0, 14_000) || 'مستند Word بدون نص مرئي.',
    };
  }

  // Excel .xlsx
  const sharedStrings = entries.find((e) => e.name === 'xl/sharedStrings.xml');
  const sheets = entries.filter((e) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(e.name));
  if (ext === '.xlsx' || sheets.length > 0) {
    const sst: string[] = [];
    if (sharedStrings) {
      const sXml = sharedStrings.data.toString('utf8');
      for (const m of sXml.matchAll(/<si[^>]*>([\s\S]*?)<\/si>/gi)) {
        sst.push(stripXmlTagsReadable(m[1]));
      }
    }
    const out: string[] = [];
    for (const sh of sheets.slice(0, 4)) {
      const xml = sh.data.toString('utf8');
      const rows: string[] = [];
      for (const rMatch of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/gi)) {
        const cells: string[] = [];
        for (const cMatch of rMatch[1].matchAll(/<c([^>]*)>([\s\S]*?)<\/c>/gi)) {
          const attrs = cMatch[1];
          const inner = cMatch[2];
          const isShared = /\bt=["']s["']/i.test(attrs);
          const vMatch = inner.match(/<v[^>]*>([\s\S]*?)<\/v>/i) || inner.match(/<t[^>]*>([\s\S]*?)<\/t>/i);
          if (!vMatch) continue;
          const rawVal = stripXmlTagsReadable(vMatch[1]);
          if (isShared) {
            const idx = Number(rawVal);
            cells.push(Number.isFinite(idx) && sst[idx] !== undefined ? sst[idx] : rawVal);
          } else {
            cells.push(rawVal);
          }
        }
        if (cells.length > 0) rows.push(cells.join(' | '));
        if (rows.length >= 80) break;
      }
      if (rows.length > 0) {
        out.push(`[${sh.name}]\n${rows.join('\n')}`);
      }
    }
    return {
      isOffice: true,
      summaryText: out.join('\n\n').slice(0, 14_000) || 'جدول Excel فارغ.',
    };
  }

  // PowerPoint .pptx
  const slides = entries
    .filter((e) => /^ppt\/slides\/slide\d+\.xml$/i.test(e.name))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  if (ext === '.pptx' || slides.length > 0) {
    const out = slides
      .slice(0, 20)
      .map((s) => `[${path.basename(s.name)}]\n${stripXmlTagsReadable(s.data.toString('utf8'))}`)
      .filter(Boolean);
    return {
      isOffice: true,
      summaryText: out.join('\n\n').slice(0, 14_000) || 'عرض PowerPoint بدون نصوص.',
    };
  }

  // Generic ZIP archive
  const listing = entries
    .slice(0, 35)
    .map((e) => `• ${e.name} (${e.uncompressedSize} bytes)`)
    .join('\n');
  const previews: string[] = [];
  for (const e of entries) {
    if (previews.length >= 4) break;
    if (e.data.length > 0 && e.data.length <= 80_000 && isProbablyUtf8Text(e.data)) {
      previews.push(`--- ${e.name} ---\n${e.data.toString('utf8').slice(0, 2200)}`);
    }
  }
  return {
    isOffice: false,
    summaryText: `محتويات الأرشيف (${entries.length} ملف):\n${listing}${
      previews.length > 0 ? `\n\nعينات مقروءة من الملفات:\n${previews.join('\n\n')}` : ''
    }`.slice(0, 14_000),
  };
}

async function extractVideoKeyframesJpeg(videoUrl: string): Promise<Buffer[]> {
  const tempVid = path.join('/tmp', `tiro_vid_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.mp4`);
  const framePattern = path.join('/tmp', `tiro_vframe_${Date.now()}_%02d.jpg`);
  const frames: Buffer[] = [];
  try {
    const res = await fetch(videoUrl, { signal: AbortSignal.timeout(18_000) });
    if (!res.ok) return frames;
    const arr = await res.arrayBuffer();
    if (arr.byteLength > 35 * 1024 * 1024) return frames;
    fs.writeFileSync(tempVid, Buffer.from(arr));

    await new Promise<void>((resolve) => {
      execFile(
        'ffmpeg',
        ['-hide_banner', '-loglevel', 'error', '-i', tempVid, '-vf', 'fps=1/4,scale=720:-1', '-frames:v', '3', framePattern],
        { timeout: 12_000 },
        () => resolve()
      );
    });

    for (let i = 1; i <= 3; i++) {
      const fPath = framePattern.replace('%02d', String(i).padStart(2, '0'));
      if (fs.existsSync(fPath)) {
        frames.push(fs.readFileSync(fPath));
        try { fs.unlinkSync(fPath); } catch { /* ignore */ }
      }
    }
  } catch {
    // ignore frame extraction failures
  } finally {
    try { if (fs.existsSync(tempVid)) fs.unlinkSync(tempVid); } catch { /* ignore */ }
  }
  return frames;
}

export async function inspectSingleFileBuffer(params: {
  buffer: Buffer;
  name: string;
  mimeType: string;
  url?: string;
  includeDeepAudioAnalysis?: boolean;
}): Promise<{
  category: 'image' | 'audio' | 'video' | 'pdf' | 'office' | 'archive' | 'text' | 'binary';
  mimeType: string;
  geminiBlocks: ContentBlock[];
  openAiImageDataUrl?: string;
  summaryText: string;
}> {
  const { buffer, name } = params;
  const rawMime = (params.mimeType || '').split(';')[0].trim().toLowerCase();
  const ext = guessExtFromNameOrUrl(name, params.url);
  const magic = detectMagicSignature(buffer);

  // 1. IMAGE (including GIF first-frame vision support!)
  if (
    rawMime.startsWith('image/') ||
    IMAGE_EXT_RE.test(ext) ||
    magic === 'PNG' ||
    magic === 'JPEG' ||
    magic === 'GIF' ||
    magic === 'WEBP'
  ) {
    let visionBuf = buffer;
    let visionMime = rawMime || 'image/png';
    if (
      visionMime === 'image/gif' ||
      visionMime === 'image/bmp' ||
      visionMime === 'image/tiff' ||
      magic === 'GIF' ||
      !['image/png', 'image/jpeg', 'image/webp'].includes(visionMime)
    ) {
      try {
        visionBuf = await sharp(buffer, { animated: false }).png().toBuffer();
        visionMime = 'image/png';
      } catch {
        visionMime = 'image/png';
      }
    }
    const base64 = visionBuf.toString('base64');
    return {
      category: 'image',
      mimeType: rawMime || visionMime,
      geminiBlocks: [{ type: 'image', data: base64, mime_type: visionMime }],
      openAiImageDataUrl: `data:${visionMime};base64,${base64}`,
      summaryText: `[صورة "${name}" (${rawMime || magic}, ${Math.round(buffer.length / 1024)}KB) مرفقة للرؤية البصرية الكاملة]`,
    };
  }

  // 2. AUDIO
  if (rawMime.startsWith('audio/') || AUDIO_EXT_RE.test(ext) || magic === 'WAV' || magic === 'OGG') {
    const audioMime =
      rawMime && rawMime.startsWith('audio/')
        ? rawMime
        : ext === '.mp3'
          ? 'audio/mpeg'
          : ext === '.wav'
            ? 'audio/wav'
            : ext === '.m4a' || ext === '.aac'
              ? 'audio/mp4'
              : ext === '.flac'
                ? 'audio/flac'
                : 'audio/ogg';
    const blocks: ContentBlock[] = [];
    if (buffer.length <= 10 * 1024 * 1024) {
      blocks.push({ type: 'audio', data: buffer.toString('base64'), mime_type: audioMime });
    }
    let transcriptNote = '';
    if (params.includeDeepAudioAnalysis !== false && params.url) {
      const tone = await analyzeVoiceAudioFromUrl(params.url, { maxDurationSeconds: 180 }).catch(() => null);
      if (tone?.ok) {
        transcriptNote = [
          tone.transcript ? `تفريغ الكلام: "${tone.transcript.slice(0, 1800)}"` : '',
          tone.toneSummary ? `تحليل النبرة والمشاعر: ${tone.toneSummary}` : '',
        ]
          .filter(Boolean)
          .join(' | ');
      }
    }
    return {
      category: 'audio',
      mimeType: audioMime,
      geminiBlocks: blocks,
      summaryText: `[ملف صوتي "${name}" (${audioMime}, ${Math.round(buffer.length / 1024)}KB)${
        transcriptNote ? ` — ${transcriptNote}` : ' مرفق للاستماع المباشر'
      }]`,
    };
  }

  // 3. VIDEO
  if (rawMime.startsWith('video/') || VIDEO_EXT_RE.test(ext)) {
    const videoMime =
      rawMime === 'video/webm'
        ? 'video/webm'
        : rawMime === 'video/quicktime' || ext === '.mov'
          ? 'video/quicktime'
          : 'video/mp4';
    const blocks: ContentBlock[] = [];
    const dataUrls: string[] = [];

    if (buffer.length <= 12 * 1024 * 1024 && ['video/mp4', 'video/webm', 'video/quicktime'].includes(videoMime)) {
      blocks.push({ type: 'video', data: buffer.toString('base64'), mime_type: videoMime });
    } else if (params.url) {
      const frames = await extractVideoKeyframesJpeg(params.url);
      for (const f of frames) {
        const b64 = f.toString('base64');
        blocks.push({ type: 'image', data: b64, mime_type: 'image/jpeg' });
        dataUrls.push(`data:image/jpeg;base64,${b64}`);
      }
    }

    let audioNote = '';
    if (params.includeDeepAudioAnalysis !== false && params.url) {
      const tone = await analyzeVoiceAudioFromUrl(params.url, { maxDurationSeconds: 180 }).catch(() => null);
      if (tone?.ok && (tone.transcript || tone.toneSummary)) {
        audioNote = [
          tone.transcript ? `كلام الفيديو: "${tone.transcript.slice(0, 1500)}"` : '',
          tone.toneSummary ? `نبرة الصوت: ${tone.toneSummary}` : '',
        ]
          .filter(Boolean)
          .join(' | ');
      }
    }

    return {
      category: 'video',
      mimeType: videoMime,
      geminiBlocks: blocks,
      openAiImageDataUrl: dataUrls[0],
      summaryText: `[ملف فيديو "${name}" (${videoMime}, ${Math.round(buffer.length / 1024)}KB) مرفق للرؤية والسمع${
        audioNote ? ` — ${audioNote}` : ''
      }]`,
    };
  }

  // 4. PDF
  if (rawMime === 'application/pdf' || ext === '.pdf' || magic === 'PDF') {
    const blocks: ContentBlock[] = [];
    if (buffer.length <= 12 * 1024 * 1024) {
      blocks.push({ type: 'document', data: buffer.toString('base64'), mime_type: 'application/pdf' });
    }
    return {
      category: 'pdf',
      mimeType: 'application/pdf',
      geminiBlocks: blocks,
      summaryText: `[ملف PDF "${name}" (${Math.round(buffer.length / 1024)}KB) مرفق للقراءة والتحليل الكامل]`,
    };
  }

  // 5. OFFICE (.docx / .xlsx / .pptx) & ZIP
  if (OFFICE_ZIP_EXT_RE.test(ext) || magic === 'ZIP') {
    const parsed = extractArchiveOrOfficeText(buffer, ext);
    return {
      category: parsed.isOffice ? 'office' : 'archive',
      mimeType: rawMime || 'application/zip',
      geminiBlocks: [],
      summaryText: `[ملف ${parsed.isOffice ? 'مستند Office' : 'أرشيف مضغوط'} "${name}" (${Math.round(buffer.length / 1024)}KB)]\n${parsed.summaryText}`,
    };
  }

  // 6. TEXT / CODE / LOGS / JSON / CSV
  if (
    rawMime.startsWith('text/') ||
    rawMime.includes('json') ||
    rawMime.includes('xml') ||
    rawMime.includes('javascript') ||
    rawMime.includes('typescript') ||
    TEXT_CODE_EXT_RE.test(ext) ||
    isProbablyUtf8Text(buffer)
  ) {
    const decoded = buffer.toString('utf8').replace(/\r\n/g, '\n');
    const clipped = decoded.slice(0, 14_000);
    return {
      category: 'text',
      mimeType: rawMime || 'text/plain',
      geminiBlocks: [],
      summaryText: `[ملف نصي/كود "${name}" (${buffer.length} bytes)]\n\`\`\`\n${clipped}\n\`\`\`${
        decoded.length > 14_000 ? '\n...(مقتطع بعد 14,000 حرف)' : ''
      }`,
    };
  }

  // 7. GENERIC BINARY INSPECTION (never crash, report real header & strings)
  const printableRuns = (buffer.subarray(0, 64 * 1024).toString('latin1').match(/[ -~]{5,}/g) || [])
    .slice(0, 15)
    .join(' | ')
    .slice(0, 800);
  return {
    category: 'binary',
    mimeType: rawMime || 'application/octet-stream',
    geminiBlocks: [],
    summaryText: `[ملف رقمي "${name}" | النوع: ${magic} (${rawMime || 'binary'}) | الحجم: ${buffer.length} بايت${
      printableRuns ? ` | نصوص مستخرجة من الهيدر: ${printableRuns}` : ''
    }]`,
  };
}

export async function loadDiscordAttachmentsForAi(
  sources: UniversalAttachmentSource[],
  options?: { maxFiles?: number; includeDeepAudioAnalysis?: boolean }
): Promise<AnalyzedFileBundle> {
  const maxFiles = Math.max(1, Math.min(6, options?.maxFiles ?? 4));
  const uniqueSources: UniversalAttachmentSource[] = [];
  const seenUrls = new Set<string>();
  for (const s of sources) {
    if (!s?.url || !/^https?:\/\//i.test(s.url) || seenUrls.has(s.url)) continue;
    seenUrls.add(s.url);
    uniqueSources.push(s);
    if (uniqueSources.length >= maxFiles) break;
  }

  if (uniqueSources.length === 0) {
    return {
      geminiBlocks: [],
      openAiImageDataUrls: [],
      contextSummary: '',
      inspectedCount: 0,
      analyzedFiles: [],
    };
  }

  const results = await Promise.all(
    uniqueSources.map(async (src) => {
      try {
        const res = await fetch(src.url, {
          headers: { 'User-Agent': 'Mozilla/5.0' },
          signal: AbortSignal.timeout(15_000),
        });
        if (!res.ok) {
          return {
            src,
            failed: `HTTP ${res.status}`,
          };
        }
        const contentLen = Number(res.headers.get('content-length') || '0');
        if (contentLen > 26 * 1024 * 1024) {
          return {
            src,
            failed: `الملف كبير جداً (${Math.round(contentLen / (1024 * 1024))}MB)`,
          };
        }
        const arr = await res.arrayBuffer();
        if (arr.byteLength > 26 * 1024 * 1024) {
          return {
            src,
            failed: `الملف كبير جداً (${Math.round(arr.byteLength / (1024 * 1024))}MB)`,
          };
        }
        const buf = Buffer.from(arr);
        const name = src.name || path.basename(src.url.split('?')[0]) || 'file';
        const mimeType = src.contentType || res.headers.get('content-type') || 'application/octet-stream';
        const inspected = await inspectSingleFileBuffer({
          buffer: buf,
          name,
          mimeType,
          url: src.url,
          includeDeepAudioAnalysis: options?.includeDeepAudioAnalysis,
        });
        return { src, name, sizeBytes: buf.length, inspected };
      } catch (err) {
        return {
          src,
          failed: err instanceof Error ? err.message : 'فشل تحميل الملف',
        };
      }
    })
  );

  const geminiBlocks: ContentBlock[] = [];
  const openAiImageDataUrls: string[] = [];
  const summaryParts: string[] = [];
  const analyzedFiles: AnalyzedFileBundle['analyzedFiles'] = [];

  for (const r of results) {
    if ('failed' in r) {
      summaryParts.push(`[تعذر فحص "${r.src.name || r.src.url}": ${r.failed}]`);
      continue;
    }
    const { inspected, name, sizeBytes, src } = r;
    const prefix = src.sourceLabel === 'replied_message' ? '(من الرسالة المردود عليها) ' : '';
    geminiBlocks.push(...inspected.geminiBlocks);
    if (inspected.openAiImageDataUrl) openAiImageDataUrls.push(inspected.openAiImageDataUrl);
    summaryParts.push(`${prefix}${inspected.summaryText}`);
    analyzedFiles.push({
      name,
      category: inspected.category,
      sizeBytes,
      mimeType: inspected.mimeType,
      summary: inspected.summaryText.slice(0, 600),
    });
  }

  return {
    geminiBlocks,
    openAiImageDataUrls,
    contextSummary: summaryParts.join('\n\n'),
    inspectedCount: analyzedFiles.length,
    analyzedFiles,
  };
}
