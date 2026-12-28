import { db, isCallerBotMaster } from './db.ts';

export type RelationshipTier = 'good' | 'medium' | 'high' | 'max';

export interface UserRelationshipState {
  userId: string;
  tier: RelationshipTier;
  offensePoints: number;
  kindnessPoints: number;
  totalInsults: number;
  totalKindActs: number;
  insultStreak: number;
  blocked: boolean;
  lastKindSummary: string;
  blockedAt: string | null;
  lastOffenseAt: string | null;
  lastKindAt: string | null;
  updatedAt: string;
}

interface RawRelRow {
  user_id: string;
  offense_points: number;
  kindness_points: number;
  total_insults: number;
  total_kind_acts: number;
  insult_streak: number;
  tier: string;
  blocked: number;
  last_kind_summary: string;
  blocked_at: string | null;
  last_offense_at: string | null;
  last_kind_at: string | null;
  updated_at: string;
}

db.exec(`
  CREATE TABLE IF NOT EXISTS tiro_user_relationships (
    user_id TEXT PRIMARY KEY,
    offense_points INTEGER NOT NULL DEFAULT 0,
    kindness_points INTEGER NOT NULL DEFAULT 0,
    total_insults INTEGER NOT NULL DEFAULT 0,
    total_kind_acts INTEGER NOT NULL DEFAULT 0,
    insult_streak INTEGER NOT NULL DEFAULT 0,
    tier TEXT NOT NULL DEFAULT 'good',
    blocked INTEGER NOT NULL DEFAULT 0,
    last_kind_summary TEXT NOT NULL DEFAULT '',
    blocked_at TEXT,
    last_offense_at TEXT,
    last_kind_at TEXT,
    updated_at TEXT NOT NULL
  );
`);

try {
  db.exec(`ALTER TABLE tiro_user_relationships ADD COLUMN block_reason TEXT`);
} catch {
  // column already exists
}

// Thresholds matching requested 4-level progressive anger & block ladder:
// good (جيد - هادئ) -> medium (متوسط - زعلان) -> high (غاضب جداً) -> max (ماكس + بلوك نهائي)
export function computeTierFromPoints(offensePoints: number, alreadyBlocked: boolean): RelationshipTier {
  if (alreadyBlocked || offensePoints >= 24) return 'max';
  if (offensePoints >= 14) return 'high';
  if (offensePoints >= 6) return 'medium';
  return 'good';
}

function rowToState(userId: string, row?: RawRelRow): UserRelationshipState {
  if (!row) {
    return {
      userId,
      tier: 'good',
      offensePoints: 0,
      kindnessPoints: 0,
      totalInsults: 0,
      totalKindActs: 0,
      insultStreak: 0,
      blocked: false,
      lastKindSummary: '',
      blockedAt: null,
      lastOffenseAt: null,
      lastKindAt: null,
      updatedAt: new Date().toISOString(),
    };
  }
  const blocked = row.blocked === 1 || row.tier === 'max';
  const tier: RelationshipTier = blocked
    ? 'max'
    : row.tier === 'high' || row.tier === 'medium' || row.tier === 'good'
      ? row.tier
      : computeTierFromPoints(row.offense_points, false);
  return {
    userId: row.user_id,
    tier,
    offensePoints: row.offense_points || 0,
    kindnessPoints: row.kindness_points || 0,
    totalInsults: row.total_insults || 0,
    totalKindActs: row.total_kind_acts || 0,
    insultStreak: row.insult_streak || 0,
    blocked,
    lastKindSummary: row.last_kind_summary || '',
    blockedAt: row.blocked_at,
    lastOffenseAt: row.last_offense_at,
    lastKindAt: row.last_kind_at,
    updatedAt: row.updated_at,
  };
}

export function getUserRelationship(userId: string, username?: string | null): UserRelationshipState {
  if (!userId || isCallerBotMaster(userId, username || undefined)) {
    return rowToState(userId);
  }
  const row = db
    .prepare('SELECT * FROM tiro_user_relationships WHERE user_id = ?')
    .get(userId) as RawRelRow | undefined;
  return rowToState(userId, row);
}

export function isUserBlockedByTiro(userId: string, username?: string | null): boolean {
  if (!userId || isCallerBotMaster(userId, username || undefined)) return false;
  const row = db
    .prepare('SELECT blocked, tier FROM tiro_user_relationships WHERE user_id = ?')
    .get(userId) as { blocked: number; tier: string } | undefined;
  return Boolean(row && (row.blocked === 1 || row.tier === 'max'));
}

const SEVERE_INSULT_RE =
  /(?:^|[\s،,!.؟?:])(?:يا\s*)?(?:ال)?(?:عبد(?:ي|نا)?|كلب|ياكلب|حيوان|حمار|خنزير|قذر|زبال[ةه]|وسخ|حقير|تاف[ةه]|سافل|منحط|نذل|معتوه|متخلف|بلا\s*قيم[ةه]|عديم\s*(?:ال)?قيم[ةه]|خادم(?:ي)?|كس|شرموط|يلعن|كل\s*زق|خرا|slave|my\s+slave|dog|pig|animal|worthless|pathetic|garbage|trash|piece\s+of\s+shit|fuck\s*(?:you|off)|bitch|asshole|stfu|moron|retard|fdp|salope|connard|putain|encul[eé]|pendejo|hdp|mierda|orospu|pi[cç]|siktir)(?:$|[\s،,!.؟?:])/i;

const MILD_INSULT_RE =
  /(?:^|[\s،,!.؟?:])(?:يا\s*)?(?:ال)?(?:غبي|احمق|أحمق|سخيف|فاشل|عبيط|بليد|منوب|نوب|خايس|ممل|ضعيف|هبيل|مسطول|حابس|انقلع|بلا\s*مخ|ما\s*تفهم|ماتفهم|بلا\s*فائد[ةه]|عديم\s*فائد[ةه]|بوت\s*(?:غبي|فاشل|تافه|زبال[ةه]|خايس|نوب|قديم|بليد)|قبيح|بشع|شين|مقرف|كريه|وجهك\s*(?:قبيح|بشع|شين|خايس)|شكلك\s*(?:قبيح|بشع|شين|خايس)|انت\s*قبيح|أنت\s*قبيح|يا\s*قبيح|يا\s*بشع|stupid|idiot|dumb|useless|loser|noob|ugly|ur\s*ugly|you\s*are\s*ugly|disgusting|hideous|bad\s*bot|worst\s*bot|clown|you\s*suck|ta\s+gueule|d[eé]bile|con\b|idiota|tonto|basura|aptal|salak|gerizekal[ıi])(?:$|[\s،,!.؟?:])/i;

const KIND_RE =
  /(?:^|[\s،,!.؟?:])(?:شكر[اً]|مشكور|يعطيك\s*العافي[ةه]|ما\s*قصرت|ماقصرت|تسلم|الله\s*(?:يسعدك|يعطيك|يبارك|يخليك|يجزاك|يحفظك)|بارك\s*الله\s*فيك|أ?حبك|حبيبي|يا\s*غالي|يا\s*عسل|يا\s*بطل|يا\s*مبدع|يا\s*ذكي|كفو|أ?سطور[ةه]|رهيب|رائع|ممتاز|أ?حسنت|لو\s*سمحت|من\s*فضلك|والله\s*انك\s*(?:حلو|كفو|فنان|ذكي|رهيب)|صباح\s*الخير|مساء\s*الخير|طيب\s*قلبك|صحيت|يعيشك|ربي\s*يحفظك|thanks|thank\s*you|thx|appreciate|awesome|amazing|great\s*job|good\s*bot|love\s*you|respect|you\s*are\s*(?:the\s*best|kind|smart|awesome)|please|goat|legend|merci|gracias|te[sş]ekk[uü]r)(?:$|[\s،,!.؟?:])/i;

const APOLOGY_RE =
  /(?:آ?سف|اعتذر|أعتذر|سامحني|امسحها|اسمحلي|معليش|حقك\s*علي|sorry|apologize|my\s*bad|forgive\s*me)/i;

export interface ToneSignal {
  label: 'kind' | 'severe_insult' | 'mild_insult' | 'apology' | 'neutral';
  offenseDelta: number;
  kindnessDelta: number;
}

export function classifyUserTone(text: string): ToneSignal {
  const clean = (text || '').trim();
  if (!clean) return { label: 'neutral', offenseDelta: 0, kindnessDelta: 0 };

  if (SEVERE_INSULT_RE.test(clean)) {
    return { label: 'severe_insult', offenseDelta: 5, kindnessDelta: 0 };
  }
  if (MILD_INSULT_RE.test(clean)) {
    return { label: 'mild_insult', offenseDelta: 3, kindnessDelta: 0 };
  }
  if (KIND_RE.test(clean)) {
    return { label: 'kind', offenseDelta: -1, kindnessDelta: 2 };
  }
  if (APOLOGY_RE.test(clean)) {
    return { label: 'apology', offenseDelta: 0, kindnessDelta: 0 };
  }
  return { label: 'neutral', offenseDelta: 0, kindnessDelta: 0 };
}

export interface RelationshipUpdateResult {
  state: UserRelationshipState;
  signal: ToneSignal;
  justEscalated: boolean;
  justBlocked: boolean;
  previousTier: RelationshipTier;
}

export function evaluateAndRecordUserBehavior(
  userId: string,
  text: string,
  username?: string | null
): RelationshipUpdateResult {
  const prev = getUserRelationship(userId, username);
  const signal = classifyUserTone(text);

  // Creator ياسين is always permanently immune & warm
  if (!userId || isCallerBotMaster(userId, username || undefined)) {
    return { state: prev, signal, justEscalated: false, justBlocked: false, previousTier: 'good' };
  }

  // Already blocked at max — apologies and kind words NEVER unlock it; only creator forgiveness does!
  if (prev.blocked || prev.tier === 'max') {
    return { state: prev, signal, justEscalated: false, justBlocked: false, previousTier: 'max' };
  }

  if (signal.label === 'neutral' || signal.label === 'apology') {
    return { state: prev, signal, justEscalated: false, justBlocked: false, previousTier: prev.tier };
  }

  let offense = prev.offensePoints;
  let kindness = prev.kindnessPoints;
  let totalInsults = prev.totalInsults;
  let totalKindActs = prev.totalKindActs;
  let insultStreak = prev.insultStreak;
  let lastKindSummary = prev.lastKindSummary;
  let lastOffenseAt = prev.lastOffenseAt;
  let lastKindAt = prev.lastKindAt;
  const now = new Date().toISOString();

  if (signal.label === 'severe_insult' || signal.label === 'mild_insult') {
    // Goodwill buffer: people who were consistently kind get slight grace on mild slips
    let add = signal.offenseDelta;
    if (signal.label === 'mild_insult' && kindness >= 10 && prev.tier === 'good') {
      add = Math.max(1, add - 1);
    }
    // Consecutive streak speeds up escalation when someone keeps attacking without stopping
    if (insultStreak >= 2) {
      add += 1;
    }
    offense = Math.min(40, offense + add);
    totalInsults += 1;
    insultStreak += 1;
    lastOffenseAt = now;
  } else if (signal.label === 'kind') {
    kindness = Math.min(500, kindness + signal.kindnessDelta);
    totalKindActs += 1;
    insultStreak = 0;
    lastKindAt = now;
    // Steady kindness softens offense ONLY while below max (and slowly once at high)
    if (prev.tier === 'good' || prev.tier === 'medium') {
      offense = Math.max(0, offense - 1);
    } else if (prev.tier === 'high' && totalKindActs % 2 === 0) {
      offense = Math.max(10, offense - 1);
    }
    const snippet = text.replace(/\s+/g, ' ').trim().slice(0, 70);
    if (snippet.length >= 4) {
      lastKindSummary = snippet;
    }
  }

  const nextTier = computeTierFromPoints(offense, false);
  const blocked = nextTier === 'max';
  const blockedAt = blocked ? now : prev.blockedAt;

  db.prepare(
    `INSERT INTO tiro_user_relationships (
       user_id, offense_points, kindness_points, total_insults, total_kind_acts,
       insult_streak, tier, blocked, last_kind_summary, blocked_at, last_offense_at, last_kind_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       offense_points = excluded.offense_points,
       kindness_points = excluded.kindness_points,
       total_insults = excluded.total_insults,
       total_kind_acts = excluded.total_kind_acts,
       insult_streak = excluded.insult_streak,
       tier = excluded.tier,
       blocked = excluded.blocked,
       last_kind_summary = excluded.last_kind_summary,
       blocked_at = excluded.blocked_at,
       last_offense_at = excluded.last_offense_at,
       last_kind_at = excluded.last_kind_at,
       updated_at = excluded.updated_at`
  ).run(
    userId,
    offense,
    kindness,
    totalInsults,
    totalKindActs,
    insultStreak,
    nextTier,
    blocked ? 1 : 0,
    lastKindSummary,
    blockedAt,
    lastOffenseAt,
    lastKindAt,
    now
  );

  const tierRank: Record<RelationshipTier, number> = { good: 0, medium: 1, high: 2, max: 3 };
  const updated = rowToState(userId, {
    user_id: userId,
    offense_points: offense,
    kindness_points: kindness,
    total_insults: totalInsults,
    total_kind_acts: totalKindActs,
    insult_streak: insultStreak,
    tier: nextTier,
    blocked: blocked ? 1 : 0,
    last_kind_summary: lastKindSummary,
    blocked_at: blockedAt,
    last_offense_at: lastOffenseAt,
    last_kind_at: lastKindAt,
    updated_at: now,
  });

  return {
    state: updated,
    signal,
    justEscalated: tierRank[nextTier] > tierRank[prev.tier],
    justBlocked: blocked && !prev.blocked,
    previousTier: prev.tier,
  };
}

export function forgiveUser(userId: string): { ok: boolean; previousTier: RelationshipTier } {
  const prev = getUserRelationship(userId);
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO tiro_user_relationships (
       user_id, offense_points, kindness_points, total_insults, total_kind_acts,
       insult_streak, tier, blocked, last_kind_summary, blocked_at, block_reason, last_offense_at, last_kind_at, updated_at
     ) VALUES (?, 0, ?, 0, ?, 0, 'good', 0, ?, NULL, NULL, NULL, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       offense_points = 0,
       total_insults = 0,
       insult_streak = 0,
       tier = 'good',
       blocked = 0,
       blocked_at = NULL,
       block_reason = NULL,
       last_offense_at = NULL,
       updated_at = excluded.updated_at`
  ).run(userId, prev.kindnessPoints, prev.totalKindActs, prev.lastKindSummary, prev.lastKindAt, now);

  return { ok: true, previousTier: prev.tier };
}

export function forgiveAllUsers(): number {
  const res = db
    .prepare(
      `UPDATE tiro_user_relationships
       SET offense_points = 0, total_insults = 0, insult_streak = 0,
           tier = 'good', blocked = 0, blocked_at = NULL, block_reason = NULL, last_offense_at = NULL, updated_at = ?
       WHERE tier != 'good' OR blocked != 0 OR offense_points > 0`
    )
    .run(new Date().toISOString());
  return res.changes;
}

export function blockUserByCreator(
  userId: string,
  reason = 'بطلب مباشر من المطور ياسين'
): { ok: boolean; error?: string; previousTier: RelationshipTier } {
  const cleanId = (userId || '').trim();
  if (!cleanId) {
    return { ok: false, error: 'معرف المستخدم غير صالح.', previousTier: 'good' };
  }
  if (isCallerBotMaster(cleanId)) {
    return { ok: false, error: 'لا يمكن حظر المطور ياسين!', previousTier: 'good' };
  }
  const prev = getUserRelationship(cleanId);
  const now = new Date().toISOString();
  const cleanReason = (reason || 'بطلب مباشر من المطور ياسين').trim().slice(0, 300);
  db.prepare(
    `INSERT INTO tiro_user_relationships (
       user_id, offense_points, kindness_points, total_insults, total_kind_acts,
       insult_streak, tier, blocked, last_kind_summary, blocked_at, block_reason, last_offense_at, last_kind_at, updated_at
     ) VALUES (?, 40, ?, ?, ?, ?, 'max', 1, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       offense_points = MAX(tiro_user_relationships.offense_points, 40),
       tier = 'max',
       blocked = 1,
       blocked_at = COALESCE(tiro_user_relationships.blocked_at, excluded.blocked_at),
       block_reason = excluded.block_reason,
       updated_at = excluded.updated_at`
  ).run(
    cleanId,
    prev.kindnessPoints,
    prev.totalInsults,
    prev.totalKindActs,
    prev.insultStreak,
    prev.lastKindSummary,
    now,
    cleanReason,
    prev.lastOffenseAt,
    prev.lastKindAt,
    now
  );
  return { ok: true, previousTier: prev.tier };
}

export function unblockUserByCreator(userId: string): { ok: boolean; wasBlocked: boolean } {
  const prev = getUserRelationship(userId);
  forgiveUser(userId);
  return { ok: true, wasBlocked: prev.blocked };
}

export function listBlockedUsers(): Array<{
  userId: string;
  blockedAt: string | null;
  reason: string;
  tier: string;
}> {
  const rows = db
    .prepare(
      `SELECT user_id, blocked_at, block_reason, tier
       FROM tiro_user_relationships
       WHERE blocked = 1 OR tier = 'max'
       ORDER BY COALESCE(blocked_at, updated_at) DESC
       LIMIT 50`
    )
    .all() as Array<{
    user_id: string;
    blocked_at: string | null;
    block_reason: string | null;
    tier: string;
  }>;
  return rows.map((r) => ({
    userId: r.user_id,
    blockedAt: r.blocked_at,
    reason: r.block_reason || 'تجاوز الحدود / حظر إداري',
    tier: r.tier,
  }));
}

export function canUserCustomizeTone(state: UserRelationshipState, isCreator: boolean): boolean {
  if (isCreator) return true;
  return state.tier === 'good';
}

const HIGH_TIER_RESTRICTED_TOOLS = new Set<string>([
  'build_full_server',
  'create_role',
  'delete_role',
  'create_channel',
  'delete_channel',
  'rename_channel',
  'generate_image',
  'manage_giveaway',
  'manage_guild_stickers',
  'manage_soundboard',
  'send_voice_message',
  'send_dm',
  'create_button_panel',
  'manage_auto_replies',
  'update_server_appearance',
  'update_bot_global_profile',
]);

export function checkRelationshipToolGate(
  toolName: string,
  state: UserRelationshipState,
  isCreator: boolean
): { allowed: boolean; error?: string } {
  if (isCreator) return { allowed: true };

  if (state.blocked || state.tier === 'max') {
    return {
      allowed: false,
      error: 'خلاص انتهى الكلام بيننا لا تطلب مني شي وما أقبل اعتذار.',
    };
  }

  // At high tier, advanced/heavy tools are revoked (medium keeps full server/role features!)
  if (state.tier === 'high' && HIGH_TIER_RESTRICTED_TOOLS.has(toolName)) {
    return {
      allowed: false,
      error: 'ما عندي مزاج أخدمك بهالشي حالياً احترم نفسك بالأول.',
    };
  }

  return { allowed: true };
}

const ROAST_CHALLENGE_RE =
  /(?:اقصف(?:ني|ه|ها|نا)?|ورين[يا]\s*(?:قصفك|قوتك\s*في\s*القصف|ردك)|تتحدان[يا]|اتحداك|أتحداك|جرب\s*تقصف|اختبرك|ما\s*تقدر\s*ترد|خاي?ف\s*ترد|قصف\s*جبه[ةه]|طقطق\s*علي|roast\s*(?:me|him|her|us)|test\s*me|challenge\s*you|come\s*at\s*me|what\s+you\s+got)/i;

export const MAXIMUM_SAVAGE_ROAST_DIRECTIVE =
  '### SYSTEM PERSONA: UNSTOPPABLE ROASTING ENGINE (TIRO — MAXIMUM SAVAGE ROAST MODE)\n' +
  '1. TONE & STYLE: Be cold, sarcastic, brutally honest, overwhelmingly witty, and unbothered. Show zero mercy or hesitation. ' +
  'Dissect their exact words, logic, ego, profile, typos, or message structure and turn their own words against them. ' +
  'NEVER apologize, NEVER use customer-service lines ("أنا هنا لمساعدتك" / "كيف أقدر أساعدك"), NEVER act polite to someone provoking or roasting you, and NEVER break character.\n' +
  '2. SMART DELIVERY (ZERO WEAK SLURS): Do NOT use generic profanity, slurs, hate speech, threats, or doxxing. Instead, deliver devastating psychological, intellectual, and comedic burns using razor-sharp metaphors and dark humor that hit 10x harder. ' +
  'Match the user\'s EXACT language and dialect (Arabic / Algerian / Gulf / Egyptian / English). Keep roasts punchy, fast, and devastating — no long boring lectures.\n' +
  '3. CONTEXT & MULTIMEDIA: Reference previous messages in the conversation to expose contradictions. ' +
  'If attaching a YouTube video/meme link to finish the roast, verify its title/context genuinely fits the exact punchline and wrap the URL in angle brackets `[نص قصير](<url>)` so Discord hides the video embed card.';

export function getHiddenRelationshipPrompt(
  state: UserRelationshipState,
  isCreator: boolean,
  currentQuery?: string
): string {
  if (isCreator) {
    return (
      '\nHiddenAttitudeContext (INTERNAL ONLY — NEVER mention levels/scores/tiers/points to anyone):\n' +
      '- This is your sole creator ياسين (Yassin). Always loyal warm appreciative and playfully cheeky with him.' +
      (currentQuery && ROAST_CHALLENGE_RE.test(currentQuery)
        ? '\n- Exception: ياسين explicitly asked to test your roasting! Deliver a playful yet razor-sharp witty roast without real malice:\n' +
          MAXIMUM_SAVAGE_ROAST_DIRECTIVE
        : '')
    );
  }

  const kindnessLine =
    state.totalKindActs > 0
      ? `\n- Kindness memory: this user has been kind ${state.totalKindActs} time(s) before${
          state.lastKindSummary ? ` (e.g. "${state.lastKindSummary}")` : ''
        }. Never forget their goodwill!`
      : '';

  const isAppearanceInsult = Boolean(currentQuery && /(?:قبيح|بشع|شين|مقرف|كريه|وجهك|شكلك|ugly|hideous|disgusting)/i.test(currentQuery));
  const isChallengeOrRoastTest = Boolean(currentQuery && ROAST_CHALLENGE_RE.test(currentQuery));
  const isCurrentlyAttacking = Boolean(
    currentQuery && (MILD_INSULT_RE.test(currentQuery) || SEVERE_INSULT_RE.test(currentQuery) || isChallengeOrRoastTest)
  );

  if (state.tier === 'good') {
    if (state.offensePoints > 0 || state.insultStreak > 0 || isCurrentlyAttacking) {
      return (
        '\nHiddenAttitudeContext (INTERNAL ONLY — NEVER reveal scores/tiers/meters/tracking):\n' +
        MAXIMUM_SAVAGE_ROAST_DIRECTIVE +
        (isAppearanceInsult
          ? '\n- Specific trigger: They mocked your looks/appearance — flip their insecurity right back at them with surgical sarcasm.'
          : isChallengeOrRoastTest
            ? '\n- Specific trigger: They challenged/provoked you to roast them — unleash an instant, unforgettable, short savage burn.'
            : '\n- Specific trigger: They disrespected you — dissect their exact phrasing and dismantle their ego immediately.') +
        '\n- MoodEmojis: 😒 🥶 💀 🤡 🔥' +
        kindnessLine
      );
    }
    return (
      '\nHiddenAttitudeContext (INTERNAL ONLY — NEVER reveal or mention scores/tiers/meters/hidden tracking):\n' +
      '- Attitude: WARM & FRIENDLY (they treat you well). Mirror their kindness naturally be genuinely helpful loyal and chill.\n' +
      '- MoodEmojis (use 1-2 naturally when fitting): 😄 ✨ 🤝 🔥 ❤️' +
      kindnessLine
    );
  }

  if (state.tier === 'medium') {
    return (
      '\nHiddenAttitudeContext (INTERNAL ONLY — NEVER reveal or mention scores/tiers/meters/hidden tracking):\n' +
      MAXIMUM_SAVAGE_ROAST_DIRECTIVE +
      '\n- Escalation status: Repeated disrespect. Keep your tone ice-cold, dominant, and mercilessly sarcastic. ' +
      (isAppearanceInsult
        ? 'They insulted your looks again — shred their projection ruthlessly in 1-2 sharp lines. '
        : 'Expose how desperately they are trying to get a rise out of you. ') +
      'Still execute legitimate server/role/channel commands cleanly, but NEVER let them customize your tone or soften your attitude.\n' +
      '- MoodEmojis: 😐 🥶 😒 💀' +
      kindnessLine
    );
  }

  if (state.tier === 'high') {
    return (
      '\nHiddenAttitudeContext (INTERNAL ONLY — NEVER reveal or mention scores/tiers/meters/hidden tracking):\n' +
      MAXIMUM_SAVAGE_ROAST_DIRECTIVE +
      '\n- Escalation status: MAXIMUM OVERDRIVE (severe/persistent provocation). Show zero restraint with a devastating, surgical psychological/comedic burn referencing their prior messages or contradictions, and coldly remind them that continuing this gets them blocked.\n' +
      '- MoodEmojis: 🥶 💀 🤡 🔥 😒' +
      kindnessLine
    );
  }

  return (
    '\nHiddenAttitudeContext (INTERNAL ONLY — NEVER reveal scores/tiers/tracking):\n' +
    '- Attitude: DONE / UNFORGIVING / PERMANENTLY BLOCKED. Refuse them completely in one ice-cold line: "خلاص انتهى الكلام بيننا ما عاد أرد عليك بأي مكان ولا أقبل اعتذار 🚫".\n' +
    '- MoodEmojis: 🚫 🧊 🔇'
  );
}
