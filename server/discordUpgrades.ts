import {
  ChannelType,
  type Client,
  type Guild,
  type GuildMember,
  type Invite,
  type Presence,
  PermissionFlagsBits,
} from 'discord.js';
import { db, getBotMasterInfo, getSetting, setSetting } from './db.ts';
import { addCoins } from './discordEconomy.ts';

// ── Schema Initialization ────────────────────────────────────────────────────

db.exec(`
  CREATE TABLE IF NOT EXISTS tiro_presence_mirror (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    target_user_id TEXT NOT NULL DEFAULT '',
    guild_id TEXT NOT NULL DEFAULT '',
    enabled INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS tiro_autoban_traps (
    channel_id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    reason TEXT NOT NULL DEFAULT 'Auto-Ban Trap triggered',
    bans_count INTEGER NOT NULL DEFAULT 0,
    created_by TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS tiro_invite_cache (
    guild_id TEXT NOT NULL,
    invite_code TEXT NOT NULL,
    inviter_id TEXT NOT NULL DEFAULT '',
    uses INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (guild_id, invite_code)
  );

  CREATE TABLE IF NOT EXISTS tiro_member_invites (
    guild_id TEXT NOT NULL,
    member_id TEXT NOT NULL,
    inviter_id TEXT NOT NULL DEFAULT '',
    invite_code TEXT NOT NULL DEFAULT '',
    joined_at TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (guild_id, member_id)
  );

  CREATE TABLE IF NOT EXISTS tiro_changelog (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    version_num INTEGER NOT NULL,
    title TEXT NOT NULL,
    details TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'upgrade',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS tiro_feedback_reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL DEFAULT 'dm',
    channel_id TEXT NOT NULL DEFAULT '',
    user_id TEXT NOT NULL,
    username TEXT NOT NULL,
    report_type TEXT NOT NULL DEFAULT 'bug',
    message_text TEXT NOT NULL,
    dm_sent INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS tiro_dynamic_minigames (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    game_type TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    difficulty TEXT NOT NULL DEFAULT 'medium'
  );
`);

// Seed chronological changelog once if empty
function seedInitialChangelog(): void {
  const count = (db.prepare('SELECT COUNT(*) as c FROM tiro_changelog').get() as { c: number }).c;
  if (count > 0) return;
  const entries = [
    [1, 'النواة الأساسية وتفاعل الديسكورد', 'اتصال البوت الذكي بالمنشن والرد والخاص مع ذاكرة السياق والتوجيه التلقائي.', 'core'],
    [2, 'نظام الصداقة والحظر والتعلم السلبي', 'تتبع السلوك والردود الساخرة والتعلم المستمر من أسلوب البشر في السيرفرات.', 'ai'],
    [3, 'محرك الصوتيات والموسيقى الكاملة', 'دعم تشغيل أي موسيقى أو مؤثرات صوتية وتحويل النص إلى صوت تعبيري حي.', 'voice'],
    [4, 'وضع الجوال وحفظ الحالة الدائمة', 'إظهار حالة البوت بالهاتف (Mobile Online) وحفظ الحالة وإعادة تطبيقها تلقائياً.', 'profile'],
    [5, 'ترقية Tiki الشاملة والرادار والتكامل', 'عملة Tiki بمكافأة يومية 24 ساعة، تتبع الدعوات، قفل التكرار، وضع النوم/الاستيقاظ، قناة فخ الباند التلقائي، مرآة الحالة، وتقارير الملاحظات للمالك.', 'upgrade'],
  ] as const;
  const ins = db.prepare(
    'INSERT INTO tiro_changelog (version_num, title, details, category, created_at) VALUES (?, ?, ?, ?, ?)'
  );
  const now = new Date().toISOString();
  for (const [ver, title, details, cat] of entries) {
    ins.run(ver, title, details, cat, now);
  }
}
seedInitialChangelog();

// Seed dynamic JSON-driven mini-games once if empty
function seedDynamicMiniGames(): void {
  const count = (db.prepare('SELECT COUNT(*) as c FROM tiro_dynamic_minigames').get() as { c: number }).c;
  if (count > 0) return;
  const seed: Array<[string, Record<string, unknown>, string]> = [
    ['trivia', { q: 'ما هي أكبر دولة عربية من حيث المساحة؟', a: 'الجزائر', options: ['الجزائر', 'السعودية', 'مصر', 'السودان'] }, 'easy'],
    ['trivia', { q: 'كم عدد كواكب المجموعة الشمسية؟', a: '8', options: ['7', '8', '9', '10'] }, 'easy'],
    ['trivia', { q: 'في أي عام صدرت لعبة GTA V؟', a: '2013', options: ['2011', '2012', '2013', '2015'] }, 'medium'],
    ['trivia', { q: 'ما هو أسرع حيوان بري في العالم؟', a: 'الفهد', options: ['الأسد', 'الفهد', 'الحصان', 'النمر'] }, 'easy'],
    ['wordle', { word: 'تيار', hint: 'حركة كهربائية أو مائية (4 حروف)' }, 'easy'],
    ['wordle', { word: 'قمر', hint: 'جرم سماوي ينير الليل (3 حروف)' }, 'easy'],
    ['wordle', { word: 'سفر', hint: 'الانتقال من مكان لآخر (3 حروف)' }, 'easy'],
    ['hangman', { word: 'ديسكورد', hint: 'المنصة التي نحن فيها الآن!' }, 'easy'],
    ['hangman', { word: 'برمجة', hint: 'صناعة التطبيقات والبوتات' }, 'medium'],
    ['math', { q: '14 × 6 - 12 = ؟', a: '72' }, 'medium'],
    ['math', { q: '125 ÷ 5 + 17 = ؟', a: '42' }, 'easy'],
    ['akinator', { character: 'كريستيانو رونالدو', clues: ['رياضي مشهور', 'لاعب كرة قدم برتغالي', 'معروف باحتفالية SIUUU'] }, 'easy'],
    ['akinator', { character: 'مايكل دي سانتا', clues: ['شخصية خيالية في لعبة شهيرة', 'يعيش في لوس سانتوس', 'أحد أبطال GTA V'] }, 'medium'],
  ];
  const ins = db.prepare('INSERT INTO tiro_dynamic_minigames (game_type, payload_json, difficulty) VALUES (?, ?, ?)');
  for (const [type, payload, diff] of seed) {
    ins.run(type, JSON.stringify(payload), diff);
  }
}
seedDynamicMiniGames();

// ── 1. Per-User Request Queue / Concurrency Lock ─────────────────────────────

const activeRequests = new Map<string, number>();
const LOCK_TIMEOUT_MS = 90_000;

export function acquireUserGuildLock(guildId: string, userId: string): boolean {
  const key = `${guildId || 'dm'}:${userId}`;
  const now = Date.now();
  const existing = activeRequests.get(key);
  if (existing && now - existing < LOCK_TIMEOUT_MS) {
    return false;
  }
  activeRequests.set(key, now);
  return true;
}

export function releaseUserGuildLock(guildId: string, userId: string): void {
  const key = `${guildId || 'dm'}:${userId}`;
  activeRequests.delete(key);
}

// ── 2. Power State Control ("تيرو اطفا" / "اشتغل") ───────────────────────────

export function isBotSleeping(): boolean {
  return getSetting('tiro_sleep_mode') === 'true';
}

export function setBotSleepMode(sleeping: boolean, client?: Client | null): void {
  setSetting('tiro_sleep_mode', sleeping ? 'true' : 'false');
  if (!sleeping) {
    // Returning to active mode explicitly restores Online status ("يشتغل ويحط وضع الأونلاين")
    setSetting('global_bot_status', 'online');
  }
  if (client?.user) {
    try {
      if (sleeping) {
        client.user.setPresence({ status: 'invisible', activities: [] });
      } else {
        const activityText = (getSetting('global_bot_activity_text') || '').trim();
        client.user.setPresence({
          status: 'online',
          activities: activityText ? [{ name: activityText, state: activityText, type: 4 }] : [],
        });
      }
    } catch {
      // non-fatal
    }
  }
}

export function matchSleepCommand(text: string): 'sleep' | 'wake' | null {
  const clean = (text || '')
    .replace(/<@!?\d+>/g, ' ')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[.,!?؟،…~`'"()[\]{}<>]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return null;

  const core = clean
    .replace(/^(?:يا\s*)?(?:تيرو|تييرو|tiro)\s+/i, '')
    .replace(/\s+(?:يا\s*)?(?:تيرو|تييرو|tiro)$/i, '')
    .trim();
  if (!core) return null;

  if (
    /^(?:انطفي|انطفئ|انطفا|اطفا|اطفئ|إطفاء|اطفى|طفّي|طفي|نام|سوي\s*ايقاف|ايقاف\s*تيرو|اسكت\s*(?:و?\s*انطفي|نهائيا|ولا\s*تتكلم\s*حتى\s*معي|حتى\s*أ?قو?ل(?:لك|ك)?\s*اشتغل|لين\s*أ?قو?ل(?:لك|ك)?\s*اشتغل)|لا\s*تتكلم\s*حتى\s*معي|صير\s*اوفلاين)(?:\s*(?:حالك|نفسك|يا\s*تيرو|تيرو|حتى\s*معي|لين\s*اقلك\s*اشتغل|الى\s*ان\s*اقلك\s*اشتغل|إلى\s*أن\s*أقولك\s*اشتغل))*$/i.test(
      core
    )
  ) {
    return 'sleep';
  }
  if (
    /^(?:اشتغل|استيقظ|اصحى|اصحي|صحى|قوم|افتح|ارجع\s*اشتغل|ارجع\s*اونلاين|رجع\s*اونلاين|حط\s*(?:وضع\s*)?(?:ال)?اونلاين|شغّل\s*نفسك|شغل\s*نفسك|wake\s*up|turn\s*on)(?:\s+(?:يا\s*تيرو|تيرو|وضع\s*الأونلاين|وضع\s*اونلاين|اونلاين))*$/i.test(
      core
    )
  ) {
    return 'wake';
  }
  return null;
}

// ── 2B. Silence / Speak Control ("اسكت" -> 100% silent until "تكلم") ───────

export function isVoiceSilenced(guildId: string): boolean {
  if (!guildId) return false;
  return getSetting(`tiro_voice_silenced_${guildId}`) === 'true';
}

export function setVoiceSilenced(guildId: string, silenced: boolean, mutedBy = ''): void {
  if (!guildId) return;
  setSetting(`tiro_voice_silenced_${guildId}`, silenced ? 'true' : 'false');
  setSetting(`tiro_voice_silenced_by_${guildId}`, silenced ? mutedBy : '');
}

export function getVoiceSilencedBy(guildId: string): string {
  if (!guildId) return '';
  return getSetting(`tiro_voice_silenced_by_${guildId}`) || '';
}

function normalizeSilenceCommandText(raw: string): string {
  return (raw || '')
    .replace(/<@!?\d+>/g, ' ')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[.,!?؟،…~`'"()[\]{}<>]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const SILENCE_HAS_NEGATION_OF_SPEAK_RE =
  /(?:^|\s)(?:لا|ما|لات|مات|بدون|ممنوع|مو|مش|بطل|وقف)\s*ت*تكلم(?:\s|$)|(?:^|\s)(?:لا|ما|لات|مات)\s*(?:تنطق|ترد|تحكي|تسولف)(?:\s|$)/i;

const SILENCE_UNTIL_SPEAK_RE =
  /(?:لين|الين|لحد|حتى|الى\s*ان|إلى\s*أن|الا\s*لما|إلا\s*لما|لما)\s*(?:أ|ا)?قو?ل(?:لك|ك)?\s*(?:تكلم|اتكلم|انطق|اشتغل|speak)/i;

const SILENCE_EXPLICIT_AUDIO_TARGET_RE =
  /(?:^|\s)(?:ال)?(?:صوت|تشغيل|مقطع|قران|قرآن|سورة|سوره|تلاوة|اغنية|أغنية|اغاني|أغاني|انشودة|أنشودة|موسيقى|راديو|بث|مهمة|مهمه)(?:\s|$)/i;

export function matchSilenceCommand(raw: string): boolean {
  const clean = normalizeSilenceCommandText(raw);
  if (!clean) return false;
  if (/^(?:ليش|ليه|لماذا|كيف|وش\s*معنى|من\s*قال|هل|ايش|متى)\s+/i.test(clean)) {
    return false;
  }
  if (
    SILENCE_EXPLICIT_AUDIO_TARGET_RE.test(clean) &&
    !/(?:لا\s*تتكلم|خلك\s*ساكت|خليك\s*ساكت|انكتم)/i.test(clean)
  ) {
    return false;
  }

  const core = clean
    .replace(/^(?:يا\s*)?(?:تيرو|تييرو|tiro|بوت|يا\s*بوت)\s+/i, '')
    .replace(/^(?:لو\s*سمحت|ممكن|تكفى|بالله|خلاص|بس|اسمع|اسمعني|اقولك|أقولك)\s+/i, '')
    .replace(/^(?:يا\s*)?(?:تيرو|تييرو|tiro|بوت|يا\s*بوت)\s+/i, '')
    .replace(/\s+(?:يا\s*)?(?:تيرو|تييرو|tiro|بوت|يا\s*بوت)$/i, '')
    .trim();

  if (!core) return false;

  if (SILENCE_UNTIL_SPEAK_RE.test(core)) {
    return /(?:اسكت|اسكتي|اصمت|اصمتي|انكتم|انطم|اكتم|كتم|ساكت|صامت|لا\s*تتكلم|لاتتكلم|ما\s*تتكلم|لا\s*ترد|quiet|silence|shut\s*up|mute)/i.test(
      core
    );
  }

  return /^(?:اسكت|اسكتي|اصمت|اصمتي|انكتم|انطم|اكتم\s*(?:نفسك|حالك|المايك|صوتك)?|كتم\s*(?:نفسك|المايك)?|خلك\s*(?:ساكت|صامت)|خليك\s*(?:ساكت|صامت)|خل[ّي]?ك\s*(?:ساكت|صامت)|ابقى\s*(?:ساكت|صامت)|ضل\s*(?:ساكت|صامت)|ظل\s*(?:ساكت|صامت)|لا\s*تتكلم|لاتتكلم|ما\s*تتكلم|ماتتكلم|لا\s*تحكي|لاتحكي|لا\s*ترد|لاترد|ما\s*ترد|لا\s*تسولف|لاتسولف|وقف\s*(?:كلام|سوالف|حكي)|بطل\s*(?:كلام|سوالف)|بس\s*كلام|اقطع\s*كلامك|shut\s*up|be\s*quiet|quiet|silence(?:\s*yourself)?|mute(?:\s*yourself)?|stop\s*talking|don'?t\s*(?:talk|speak|reply))(?:\s+(?:و?\s*لا\s*(?:تتكلم|ترد|تحكي|تسولف|كلمة|كلمه|حرف)|ما\s*تتكلم|يا\s*(?:تيرو|تييرو|بوت)|تيرو|tiro|خلاص|الحين|الان|الآن|ابدا|أبداً|خالص|نهائيا|ولا\s*كلمة|ولا\s*كلمه|ولا\s*حرف|شوي|ارجوك|أرجوك|لو\s*سمحت))*$/i.test(
    core
  );
}

export function matchUnsilenceCommand(raw: string): boolean {
  const clean = normalizeSilenceCommandText(raw);
  if (!clean) return false;
  if (SILENCE_HAS_NEGATION_OF_SPEAK_RE.test(clean)) return false;
  if (SILENCE_UNTIL_SPEAK_RE.test(clean)) return false;
  if (matchSilenceCommand(clean)) return false;

  const core = clean
    .replace(/^(?:يا\s*)?(?:تيرو|تييرو|tiro|بوت|يا\s*بوت)\s+/i, '')
    .replace(/^(?:لو\s*سمحت|ممكن|تكفى|بالله|خلاص|يلا|ارجع|تقدر|يمديك|عادي)\s+/i, '')
    .replace(/^(?:يا\s*)?(?:تيرو|تييرو|tiro|بوت|يا\s*بوت)\s+/i, '')
    .replace(/\s+(?:يا\s*)?(?:تيرو|تييرو|tiro|بوت|يا\s*بوت)$/i, '')
    .trim();

  if (!core) return false;

  return /^(?:اشتغل|ارجع\s*اشتغل|تكلم|تتكلم|اتكلم|انطق|ارجع\s*(?:تكلم|تتكلم|اتكلم|انطق|رد)|فك\s*(?:ال)?(?:كتم|ميوت|سكوت|صمت|مايك|قفل)|شيل\s*(?:ال)?(?:كتم|ميوت|صمت)|افتح\s*(?:ال)?(?:مايك|صوت)|(?:تكلم|تتكلم)\s*عادي|speak(?:\s*now|\s*again)?|talk(?:\s*again|\s*now)?|you\s*can\s*(?:speak|talk)|unmute(?:\s*yourself)?|unsilence(?:\s*yourself)?)(?:\s+(?:يا\s*(?:تيرو|تييرو|بوت)|تيرو|tiro|خلاص|الحين|الان|الآن|عادي|لو\s*سمحت|ممكن))*$/i.test(
    core
  );
}

export function isExplicitUnsilenceCommand(raw: string): boolean {
  const clean = normalizeSilenceCommandText(raw);
  if (!clean) return false;
  if (SILENCE_HAS_NEGATION_OF_SPEAK_RE.test(clean)) return false;
  if (SILENCE_UNTIL_SPEAK_RE.test(clean)) return false;
  if (matchSilenceCommand(clean)) return false;
  if (matchUnsilenceCommand(clean)) return true;
  return /(?:^|\s)(?:فك\s*القفل|اطلع\s*من\s*(?:القفل|القناة|الروم)|اسمح\s*(?:للبوت\s*)?بالكتابة|كل\s*الرومات|unlock)(?:\s|$)/i.test(
    clean
  );
}

// ── 3. Persistent Status Message (Edit same message on restart/shutdown) ─────

export function savePersistentStatusMessageRef(channelId: string, messageId: string): void {
  setSetting('tiro_status_channel_id', channelId);
  setSetting('tiro_status_message_id', messageId);
}

export async function updatePersistentStatusMessage(
  client: Client,
  state: 'online' | 'offline' | 'restarting',
  extraNote?: string
): Promise<boolean> {
  const channelId = getSetting('tiro_status_channel_id') || '';
  const messageId = getSetting('tiro_status_message_id') || '';
  if (!channelId || !messageId) return false;

  const ts = Math.floor(Date.now() / 1000);
  const label =
    state === 'online'
      ? '🟢 **حالة تيرو:** متصل وجاهز للعمل'
      : state === 'restarting'
        ? '🟡 **حالة تيرو:** جاري إعادة التشغيل والتحديث...'
        : '🔴 **حالة تيرو:** غير متصل مؤقتاً (وضع الصيانة أو الإيقاف)';

  const content = `${label}\n🕒 آخر تحديث: <t:${ts}:R> (<t:${ts}:T>)${extraNote ? `\n📝 ${extraNote}` : ''}`;

  try {
    const ch =
      client.channels.cache.get(channelId) ?? (await client.channels.fetch(channelId).catch(() => null));
    if (!ch || !ch.isTextBased() || !('messages' in ch)) return false;
    const msg = await ch.messages.fetch(messageId).catch(() => null);
    if (!msg) return false;
    await msg.edit({ content, allowedMentions: { parse: [] } });
    return true;
  } catch {
    return false;
  }
}

// ── 4. Presence Mirroring (Follow target user's status live) ─────────────────

export interface PresenceMirrorConfig {
  targetUserId: string;
  guildId: string;
  enabled: boolean;
}

export function getPresenceMirrorConfig(): PresenceMirrorConfig {
  const row = db.prepare('SELECT * FROM tiro_presence_mirror WHERE id = 1').get() as
    | { target_user_id: string; guild_id: string; enabled: number }
    | undefined;
  if (!row) return { targetUserId: '', guildId: '', enabled: false };
  return {
    targetUserId: row.target_user_id || '',
    guildId: row.guild_id || '',
    enabled: row.enabled === 1,
  };
}

export function setPresenceMirrorTarget(
  targetUserId: string,
  guildId: string,
  enabled: boolean,
  client?: Client | null
): void {
  const now = new Date().toISOString();
  const prevCfg = getPresenceMirrorConfig();
  if (enabled && !prevCfg.enabled) {
    const curStatus = getSetting('global_bot_status') || 'online';
    const curAct = getSetting('global_bot_activity_text') || '';
    setSetting('pre_mirror_bot_status', curStatus === 'invisible' ? 'online' : curStatus);
    setSetting('pre_mirror_bot_activity', curAct);
  }
  db.prepare(
    `INSERT INTO tiro_presence_mirror (id, target_user_id, guild_id, enabled, updated_at)
     VALUES (1, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       target_user_id = excluded.target_user_id,
       guild_id = excluded.guild_id,
       enabled = excluded.enabled,
       updated_at = excluded.updated_at`
  ).run(targetUserId, guildId, enabled ? 1 : 0, now);

  if (!enabled && client?.user && !isBotSleeping()) {
    const restoreStatus = (getSetting('pre_mirror_bot_status') || 'online') as 'online' | 'idle' | 'dnd' | 'invisible';
    const restoreAct = (getSetting('pre_mirror_bot_activity') || '').trim();
    const safeStatus = restoreStatus === 'invisible' ? 'online' : restoreStatus;
    try {
      client.user.setPresence({
        status: safeStatus,
        activities: restoreAct ? [{ name: restoreAct, state: restoreAct, type: 4 }] : [],
      });
      setSetting('global_bot_status', safeStatus);
      setSetting('global_bot_activity_text', restoreAct);
    } catch {
      // non-fatal
    }
  }
}

function applyRawStatusAndActivities(
  client: Client,
  rawStatus: string,
  rawActivities: Presence['activities'] | null | undefined
): { mappedStatus: 'online' | 'idle' | 'dnd' | 'invisible'; activityName: string | null } {
  const mappedStatus: 'online' | 'idle' | 'dnd' | 'invisible' =
    rawStatus === 'online' || rawStatus === 'idle' || rawStatus === 'dnd'
      ? rawStatus
      : 'invisible';

  const activities = (rawActivities || [])
    .slice(0, 1)
    .map((a) => ({
      name: a.name || (a.state ?? ''),
      type: a.type,
      ...(a.state ? { state: a.state } : {}),
      ...(a.url ? { url: a.url } : {}),
    }))
    .filter((a) => a.name);

  try {
    // Note: setting status to 'invisible' only changes Discord appearance;
    // isBotSleeping() stays false so Tiro keeps chatting and replying normally!
    client.user?.setPresence({ status: mappedStatus, activities });
    setSetting('global_bot_status', mappedStatus);
    setSetting('global_bot_activity_text', activities[0]?.name ? activities[0].name.slice(0, 128) : '');
  } catch {
    // non-fatal
  }
  return { mappedStatus, activityName: activities[0]?.name || null };
}

export function applyMirroredPresence(client: Client, presence: Presence | null | undefined): void {
  if (!client.user || !presence || isBotSleeping()) return;
  const cfg = getPresenceMirrorConfig();
  if (!cfg.enabled || !cfg.targetUserId) return;
  if (presence.userId !== cfg.targetUserId) return;

  applyRawStatusAndActivities(client, presence.status, presence.activities);
}

export async function syncMirroredPresenceNow(client: Client): Promise<{
  ok: boolean;
  synced: boolean;
  targetUserId?: string;
  mappedStatus?: 'online' | 'idle' | 'dnd' | 'invisible';
  activityName?: string | null;
}> {
  const cfg = getPresenceMirrorConfig();
  if (!cfg.enabled || !cfg.targetUserId || !client.user || isBotSleeping()) {
    return { ok: true, synced: false };
  }

  let matchedPresence: Presence | null = null;
  let memberFoundInAnyGuild = false;

  const guildsToCheck = Array.from(client.guilds.cache.values()).sort((a, b) =>
    a.id === cfg.guildId ? -1 : b.id === cfg.guildId ? 1 : 0
  );

  for (const guild of guildsToCheck) {
    const cachedPresence = guild.presences.cache.get(cfg.targetUserId);
    if (cachedPresence) {
      matchedPresence = cachedPresence;
      memberFoundInAnyGuild = true;
      break;
    }
    const cachedMember = guild.members.cache.get(cfg.targetUserId);
    if (cachedMember) {
      memberFoundInAnyGuild = true;
      if (cachedMember.presence) {
        matchedPresence = cachedMember.presence;
        break;
      }
    }
  }

  if (!matchedPresence) {
    for (const guild of guildsToCheck.slice(0, 4)) {
      const fetched = await guild.members.fetch({ user: cfg.targetUserId, force: false }).catch(() => null);
      if (fetched) {
        memberFoundInAnyGuild = true;
        if (fetched.presence) {
          matchedPresence = fetched.presence;
          break;
        }
      }
    }
  }

  if (matchedPresence) {
    const applied = applyRawStatusAndActivities(client, matchedPresence.status, matchedPresence.activities);
    return {
      ok: true,
      synced: true,
      targetUserId: cfg.targetUserId,
      mappedStatus: applied.mappedStatus,
      activityName: applied.activityName,
    };
  }

  if (memberFoundInAnyGuild) {
    // User is in a shared guild with no active presence -> Discord reports them as offline
    const applied = applyRawStatusAndActivities(client, 'offline', []);
    return {
      ok: true,
      synced: true,
      targetUserId: cfg.targetUserId,
      mappedStatus: applied.mappedStatus,
      activityName: null,
    };
  }

  return { ok: true, synced: false, targetUserId: cfg.targetUserId };
}

// ── 5. Auto-Ban Trap Channels ────────────────────────────────────────────────

export function setAutoBanTrapChannel(guildId: string, channelId: string, createdBy: string, reason?: string): void {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO tiro_autoban_traps (channel_id, guild_id, reason, bans_count, created_by, created_at)
     VALUES (?, ?, ?, 0, ?, ?)
     ON CONFLICT(channel_id) DO UPDATE SET
       reason = excluded.reason,
       created_by = excluded.created_by`
  ).run(channelId, guildId, reason || 'Auto-Ban Trap: إرسال رسالة في قناة الفخ المحظورة', createdBy, now);
}

export function removeAutoBanTrapChannel(channelId: string): boolean {
  const res = db.prepare('DELETE FROM tiro_autoban_traps WHERE channel_id = ?').run(channelId);
  return res.changes > 0;
}

export function isAutoBanTrapChannel(channelId: string): { isTrap: boolean; reason?: string } {
  const row = db
    .prepare('SELECT reason FROM tiro_autoban_traps WHERE channel_id = ?')
    .get(channelId) as { reason: string } | undefined;
  return row ? { isTrap: true, reason: row.reason } : { isTrap: false };
}

export function incrementTrapBanCount(channelId: string): void {
  db.prepare('UPDATE tiro_autoban_traps SET bans_count = bans_count + 1 WHERE channel_id = ?').run(channelId);
}

// ── 6. Invite Tracker Cache & Rewards ────────────────────────────────────────

const inviteUsesCache = new Map<string, Map<string, { inviterId: string; uses: number }>>();

export async function cacheGuildInvites(guild: Guild): Promise<void> {
  try {
    const me = guild.members.me ?? (await guild.members.fetchMe().catch(() => null));
    if (!me?.permissions.has(PermissionFlagsBits.ManageGuild)) return;
    const invites = await guild.invites.fetch().catch(() => null);
    if (!invites) return;
    const map = new Map<string, { inviterId: string; uses: number }>();
    const upsert = db.prepare(
      `INSERT INTO tiro_invite_cache (guild_id, invite_code, inviter_id, uses)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(guild_id, invite_code) DO UPDATE SET inviter_id = excluded.inviter_id, uses = excluded.uses`
    );
    for (const inv of invites.values()) {
      const inviterId = inv.inviterId || '';
      const uses = inv.uses || 0;
      map.set(inv.code, { inviterId, uses });
      upsert.run(guild.id, inv.code, inviterId, uses);
    }
    inviteUsesCache.set(guild.id, map);
  } catch {
    // non-fatal
  }
}

export function onInviteCreated(invite: Invite): void {
  if (!invite.guild) return;
  const guildId = invite.guild.id;
  let map = inviteUsesCache.get(guildId);
  if (!map) {
    map = new Map();
    inviteUsesCache.set(guildId, map);
  }
  const inviterId = invite.inviterId || '';
  const uses = invite.uses || 0;
  map.set(invite.code, { inviterId, uses });
  db.prepare(
    `INSERT INTO tiro_invite_cache (guild_id, invite_code, inviter_id, uses)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(guild_id, invite_code) DO UPDATE SET inviter_id = excluded.inviter_id, uses = excluded.uses`
  ).run(guildId, invite.code, inviterId, uses);
}

export function onInviteDeleted(invite: Invite): void {
  if (!invite.guild) return;
  inviteUsesCache.get(invite.guild.id)?.delete(invite.code);
  db.prepare('DELETE FROM tiro_invite_cache WHERE guild_id = ? AND invite_code = ?').run(invite.guild.id, invite.code);
}

export async function trackJoinedMemberInvite(member: GuildMember): Promise<{
  inviterId: string | null;
  inviteCode: string | null;
  rewardedTiki: number;
}> {
  try {
    const guild = member.guild;
    const prevMap = inviteUsesCache.get(guild.id) || new Map<string, { inviterId: string; uses: number }>();
    const me = guild.members.me ?? (await guild.members.fetchMe().catch(() => null));
    if (!me?.permissions.has(PermissionFlagsBits.ManageGuild)) {
      return { inviterId: null, inviteCode: null, rewardedTiki: 0 };
    }
    const freshInvites = await guild.invites.fetch().catch(() => null);
    if (!freshInvites) return { inviterId: null, inviteCode: null, rewardedTiki: 0 };

    let usedCode: string | null = null;
    let inviterId: string | null = null;

    const nextMap = new Map<string, { inviterId: string; uses: number }>();
    for (const inv of freshInvites.values()) {
      const prev = prevMap.get(inv.code);
      const curUses = inv.uses || 0;
      nextMap.set(inv.code, { inviterId: inv.inviterId || '', uses: curUses });
      if (prev && curUses > prev.uses) {
        usedCode = inv.code;
        inviterId = inv.inviterId || prev.inviterId || null;
      }
    }
    inviteUsesCache.set(guild.id, nextMap);

    if (inviterId && usedCode && inviterId !== member.id) {
      db.prepare(
        `INSERT OR REPLACE INTO tiro_member_invites (guild_id, member_id, inviter_id, invite_code, joined_at)
         VALUES (?, ?, ?, ?, ?)`
      ).run(guild.id, member.id, inviterId, usedCode, new Date().toISOString());

      const inviterMember = guild.members.cache.get(inviterId) ?? (await guild.members.fetch(inviterId).catch(() => null));
      const reward = 150;
      addCoins(inviterId, inviterMember?.user.username || 'Inviter', reward);
      return { inviterId, inviteCode: usedCode, rewardedTiki: reward };
    }
  } catch {
    // non-fatal
  }
  return { inviterId: null, inviteCode: null, rewardedTiki: 0 };
}

export function getUserInviteCount(guildId: string, userId: string): number {
  const row = db
    .prepare('SELECT COUNT(*) as c FROM tiro_member_invites WHERE guild_id = ? AND inviter_id = ?')
    .get(guildId, userId) as { c: number } | undefined;
  return row?.c ?? 0;
}

// ── 7. Server Build Emergency Stop ("توقف") ──────────────────────────────────

const activeServerBuilds = new Set<string>();
const abortedServerBuilds = new Set<string>();

export function startServerBuildTrack(guildId: string): void {
  activeServerBuilds.add(guildId);
  abortedServerBuilds.delete(guildId);
}

export function requestServerBuildStop(guildId: string): boolean {
  if (!activeServerBuilds.has(guildId)) return false;
  abortedServerBuilds.add(guildId);
  return true;
}

export function isServerBuildAborted(guildId: string): boolean {
  return abortedServerBuilds.has(guildId);
}

export function finishServerBuildTrack(guildId: string): void {
  activeServerBuilds.delete(guildId);
  abortedServerBuilds.delete(guildId);
}

// ── 8. Feature Changelog (Chronological JSON) ────────────────────────────────

export interface ChangelogItem {
  version_num: number;
  title: string;
  details: string;
  category: string;
  created_at: string;
}

export function recordChangelogEntry(title: string, details: string, category = 'upgrade'): ChangelogItem {
  const maxRow = db.prepare('SELECT MAX(version_num) as m FROM tiro_changelog').get() as { m: number | null };
  const nextVer = (maxRow?.m || 0) + 1;
  const now = new Date().toISOString();
  db.prepare(
    'INSERT INTO tiro_changelog (version_num, title, details, category, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(nextVer, title.slice(0, 120), details.slice(0, 600), category, now);
  return { version_num: nextVer, title, details, category, created_at: now };
}

export function getChangelogList(limit = 20): ChangelogItem[] {
  return db
    .prepare('SELECT version_num, title, details, category, created_at FROM tiro_changelog ORDER BY version_num ASC LIMIT ?')
    .all(limit) as ChangelogItem[];
}

// ── 9. User Feedback & Bug Catcher (Auto-DM Owner) ───────────────────────────

const BUG_FEEDBACK_RE =
  /(?:فيه?\s*(?:بق|باج|خطأ|مشكلة|عطل|خربان|ما\s*يشتغل|معلق|لا\s*يعمل)|(?:البوت|تيرو)\s*(?:خربان|معلق|ما\s*يرد|بطيء|بايظ)|(?:اقتراح|اقترح\s*عليك|ياريت\s*تضيف|ممكن\s*تضيف|لو\s*تضيف)|bug\s*report|it\s*is\s*broken|suggest\s+feature)/i;

export function looksLikeBugOrSuggestion(text: string): 'bug' | 'suggestion' | null {
  const clean = (text || '').trim();
  if (clean.length < 10 || clean.length > 600) return null;
  if (!BUG_FEEDBACK_RE.test(clean)) return null;
  if (/(اقتراح|اقترح|تضيف|لو\s*تضيف|suggest)/i.test(clean)) return 'suggestion';
  return 'bug';
}

export async function logAndNotifyOwnerFeedback(input: {
  client: Client;
  guildId: string;
  channelId: string;
  userId: string;
  username: string;
  reportType: 'bug' | 'suggestion';
  messageText: string;
}): Promise<{ id: number; dmSent: boolean }> {
  const now = new Date().toISOString();
  const master = getBotMasterInfo();
  let dmSent = false;

  if (/^\d{17,21}$/.test(master.discordId) && input.userId !== master.discordId) {
    try {
      const ownerUser = await input.client.users.fetch(master.discordId).catch(() => null);
      if (ownerUser) {
        const badge = input.reportType === 'bug' ? '🐞 بلاغ خطأ / مشكلة جديدة' : '💡 اقتراح ميزة جديدة';
        await ownerUser.send({
          content:
            `${badge}\n` +
            `• **المُبلّغ:** ${input.username} (\`${input.userId}\`)\n` +
            `• **المكان:** \`${input.guildId}\` / <#${input.channelId}>\n` +
            `• **التفاصيل:** ${input.messageText.slice(0, 800)}`,
          allowedMentions: { parse: [] },
        });
        dmSent = true;
      }
    } catch {
      dmSent = false;
    }
  }

  const res = db
    .prepare(
      `INSERT INTO tiro_feedback_reports (guild_id, channel_id, user_id, username, report_type, message_text, dm_sent, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      input.guildId,
      input.channelId,
      input.userId,
      input.username,
      input.reportType,
      input.messageText.slice(0, 1000),
      dmSent ? 1 : 0,
      now
    );

  return { id: Number(res.lastInsertRowid), dmSent };
}

// ── 10. Accurate Date Calculator (Ramadan, Eid, New Year, Custom Dates) ──────

export function calculateDaysUntilEvent(query: string): string {
  const q = (query || '').toLowerCase();
  const now = new Date();
  const events: Array<{ re: RegExp; label: string; date: Date }> = [
    { re: /(رمضان|ramadan)/i, label: 'شهر رمضان المبارك', date: new Date('2027-02-08T00:00:00Z') },
    { re: /(عيد\s*الفطر|eid\s*al[- ]?fitr|fitr)/i, label: 'عيد الفطر المبارك', date: new Date('2027-03-10T00:00:00Z') },
    { re: /(عيد\s*الأضحى|عيد\s*الاضحى|eid\s*al[- ]?adha|adha)/i, label: 'عيد الأضحى المبارك', date: new Date('2027-05-16T00:00:00Z') },
    { re: /(رأس\s*السنة|راس\s*السنة|new\s*year|2027)/i, label: 'رأس السنة الميلادية 2027', date: new Date('2027-01-01T00:00:00Z') },
  ];

  const matched = events.find((e) => e.re.test(q));
  if (matched) {
    const diffMs = matched.date.getTime() - now.getTime();
    if (diffMs <= 0) {
      const next = new Date(matched.date);
      next.setUTCFullYear(next.getUTCFullYear() + 1);
      const nextDays = Math.ceil((next.getTime() - now.getTime()) / 86_400_000);
      return `🗓️ باقي تقريباً **${nextDays} يوم** على **${matched.label}** (${next.toISOString().slice(0, 10)}).`;
    }
    const days = Math.ceil(diffMs / 86_400_000);
    const hrs = Math.floor((diffMs % 86_400_000) / 3_600_000);
    return `🗓️ باقي **${days} يوم** و **${hrs} ساعة** على **${matched.label}** (${matched.date.toISOString().slice(0, 10)}).`;
  }

  const isoMatch = query.match(/(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) {
    const target = new Date(`${isoMatch[1]}T00:00:00Z`);
    if (!Number.isNaN(target.getTime())) {
      const days = Math.ceil((target.getTime() - now.getTime()) / 86_400_000);
      return days >= 0
        ? `🗓️ باقي **${days} يوم** حتى تاريخ **${isoMatch[1]}**.`
        : `📅 مضى **${Math.abs(days)} يوم** على تاريخ **${isoMatch[1]}**.`;
    }
  }

  const daysTo2027 = Math.ceil((new Date('2027-01-01T00:00:00Z').getTime() - now.getTime()) / 86_400_000);
  const daysToRamadan = Math.ceil((new Date('2027-02-08T00:00:00Z').getTime() - now.getTime()) / 86_400_000);
  return `🗓️ **العد التنازلي لأبرز المناسبات:**\n• رأس السنة 2027: **${Math.max(0, daysTo2027)} يوم**\n• شهر رمضان 2027: **${Math.max(0, daysToRamadan)} يوم**\n• أرسل أي تاريخ بصيغة \`YYYY-MM-DD\` لحساب الفرق بدقة!`;
}

// ── 11. Fuzzy Discord User Search (Arabic <-> English Transliteration) ───────

const AR_TO_LATIN_MAP: Record<string, string> = {
  ا: 'a', أ: 'a', إ: 'i', آ: 'a', ب: 'b', ت: 't', ث: 'th', ج: 'j', ح: 'h', خ: 'kh',
  د: 'd', ذ: 'z', ر: 'r', ز: 'z', س: 's', ش: 'sh', ص: 's', ض: 'd', ط: 't', ظ: 'z',
  ع: 'a', غ: 'gh', ف: 'f', ق: 'q', ك: 'k', ل: 'l', م: 'm', ن: 'n', ه: 'h', ة: 'a',
  و: 'o', ي: 'y', ى: 'a', ء: '',
};

function toFuzzySkeleton(input: string): string {
  const lower = (input || '').toLowerCase().trim();
  let translit = '';
  for (const ch of lower) {
    translit += AR_TO_LATIN_MAP[ch] ?? ch;
  }
  return translit
    .replace(/[aeiouy\s._\-]+/g, '')
    .replace(/ph/g, 'f')
    .replace(/ck|q/g, 'k');
}

export function fuzzyFindDiscordUsers(
  client: Client,
  query: string
): Array<{ id: string; tag: string; displayName: string; guildName: string; avatarUrl: string; createdAt: string }> {
  const qLower = (query || '').toLowerCase().trim();
  const qSkel = toFuzzySkeleton(query);
  if (!qLower && !qSkel) return [];

  const found = new Map<
    string,
    { id: string; tag: string; displayName: string; guildName: string; avatarUrl: string; createdAt: string; score: number }
  >();

  for (const guild of client.guilds.cache.values()) {
    for (const member of guild.members.cache.values()) {
      const candidates = [member.user.username, member.user.globalName || '', member.displayName || ''];
      let bestScore = 0;
      for (const c of candidates) {
        if (!c) continue;
        const cLow = c.toLowerCase();
        const cSkel = toFuzzySkeleton(c);
        if (cLow === qLower) bestScore = Math.max(bestScore, 100);
        else if (cLow.includes(qLower) || qLower.includes(cLow)) bestScore = Math.max(bestScore, 80);
        else if (qSkel.length >= 2 && cSkel && (cSkel.includes(qSkel) || qSkel.includes(cSkel))) {
          bestScore = Math.max(bestScore, 65);
        }
      }
      if (bestScore > 0) {
        const prev = found.get(member.id);
        if (!prev || bestScore > prev.score) {
          found.set(member.id, {
            id: member.id,
            tag: member.user.tag,
            displayName: member.displayName || member.user.globalName || member.user.username,
            guildName: guild.name,
            avatarUrl: member.user.displayAvatarURL({ size: 256, extension: 'png' }),
            createdAt: member.user.createdAt.toISOString().slice(0, 10),
            score: bestScore,
          });
        }
      }
    }
  }

  return Array.from(found.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map(({ score: _s, ...rest }) => rest);
}

// ── 12. Popular Bot & Server Invite Finder ───────────────────────────────────

const POPULAR_BOT_INVITES: Array<{ keys: string[]; name: string; url: string; note: string }> = [
  { keys: ['probot', 'برو بوت', 'بروبوت'], name: 'ProBot', url: 'https://probot.io/', note: 'الموقع الرسمي وإضافة البوت' },
  { keys: ['mee6', 'مي6', 'مي 6'], name: 'MEE6', url: 'https://mee6.xyz/', note: 'إضافة بوت MEE6 الرسمي' },
  { keys: ['carl', 'كارل'], name: 'Carl-bot', url: 'https://carl.gg/', note: 'إضافة Carl-bot' },
  { keys: ['dyno', 'داينو'], name: 'Dyno', url: 'https://dyno.gg/', note: 'إضافة بوت Dyno' },
  { keys: ['wick', 'ويك'], name: 'Wick', url: 'https://wickbot.com/', note: 'حماية السيرفر Wick' },
  { keys: ['ticket tool', 'تكت تول', 'ticket'], name: 'Ticket Tool', url: 'https://tickettool.xyz/', note: 'إضافة Ticket Tool' },
  { keys: ['arcane', 'اركين', 'أركين'], name: 'Arcane', url: 'https://arcane.bot/', note: 'نظام المستويات Arcane' },
  { keys: ['dank', 'دانك'], name: 'Dank Memer', url: 'https://dankmemer.lol/', note: 'بوت الألعاب والاقتصاد Dank Memer' },
  { keys: ['mudae', 'موداي'], name: 'Mudae', url: 'https://discord.com/discovery/applications/432610292342587392', note: 'صفحة Mudae في Discord Discovery' },
  { keys: ['owo', 'أو أو'], name: 'OwO Bot', url: 'https://top.gg/bot/408785106942164992', note: 'صفحة OwO Bot على Top.gg' },
];

export async function findBotOrServerInvite(
  client: Client,
  query: string
): Promise<{ found: boolean; name: string; url: string; note: string } | null> {
  const lower = (query || '').toLowerCase().trim();
  const botMatch = POPULAR_BOT_INVITES.find((b) => b.keys.some((k) => lower.includes(k)));
  if (botMatch) {
    return { found: true, name: botMatch.name, url: botMatch.url, note: botMatch.note };
  }

  for (const guild of client.guilds.cache.values()) {
    if (guild.name.toLowerCase().includes(lower) || lower.includes(guild.name.toLowerCase())) {
      const me = guild.members.me ?? (await guild.members.fetchMe().catch(() => null));
      const ch = guild.channels.cache.find(
        (c) => c.type === ChannelType.GuildText && me && c.permissionsFor(me)?.has(PermissionFlagsBits.CreateInstantInvite)
      );
      if (ch && ch.type === ChannelType.GuildText) {
        const inv = await ch.createInvite({ maxAge: 86400, maxUses: 10 }).catch(() => null);
        if (inv) {
          return { found: true, name: guild.name, url: inv.url, note: 'دعوة صالحة لمدة 24 ساعة' };
        }
      }
    }
  }
  return null;
}

// ── 13. Server Announcement News Summarizer ──────────────────────────────────

export async function fetchServerLatestAnnouncements(guild: Guild): Promise<{
  ok: boolean;
  channelName?: string;
  items: string[];
}> {
  const annCh =
    guild.channels.cache.find((c) => c.type === ChannelType.GuildAnnouncement) ??
    guild.channels.cache.find(
      (c) => c.type === ChannelType.GuildText && /(news|announce|اخبار|أخبار|اعلانات|إعلانات|تحديثات)/i.test(c.name)
    );
  if (!annCh || !annCh.isTextBased() || !('messages' in annCh)) {
    return { ok: false, items: [] };
  }
  const msgs = await annCh.messages.fetch({ limit: 8 }).catch(() => null);
  if (!msgs || msgs.size === 0) return { ok: false, channelName: annCh.name, items: [] };

  const items = Array.from(msgs.values())
    .filter((m) => (m.content || '').trim().length > 4 || m.embeds.length > 0)
    .slice(0, 5)
    .map((m) => {
      const text = (m.content || m.embeds[0]?.title || m.embeds[0]?.description || '').replace(/\s+/g, ' ').trim();
      const ts = Math.floor(m.createdTimestamp / 1000);
      return `• <t:${ts}:d>: ${text.slice(0, 220)}`;
    });

  return { ok: items.length > 0, channelName: annCh.name, items };
}

// ── 14. Dynamic Mini-Games Loader ────────────────────────────────────────────

export function getRandomDynamicMiniGame(gameType: string): {
  ok: boolean;
  gameType: string;
  data?: Record<string, unknown>;
  difficulty?: string;
} {
  const cleanType = (gameType || 'trivia').toLowerCase().trim();
  const row = db
    .prepare('SELECT game_type, payload_json, difficulty FROM tiro_dynamic_minigames WHERE game_type = ? ORDER BY RANDOM() LIMIT 1')
    .get(cleanType) as { game_type: string; payload_json: string; difficulty: string } | undefined;
  if (!row) return { ok: false, gameType: cleanType };
  try {
    return {
      ok: true,
      gameType: row.game_type,
      data: JSON.parse(row.payload_json) as Record<string, unknown>,
      difficulty: row.difficulty,
    };
  } catch {
    return { ok: false, gameType: cleanType };
  }
}

// ── 15. Offline / Quota-Exhausted Static Fallback Helper ─────────────────────

const STATIC_CONFIRMATIONS = [
  'تم التنفيذ بنجاح ✅',
  'خلصتها لك على طول 👌',
  'أبشر، تمت العملية ✅',
  'صار وتنفذ الطلب فوراً ⚡',
];

export function getDynamicOrStaticConfirmation(aiQuotaOk: boolean, custom?: string): string {
  if (aiQuotaOk && custom?.trim()) return custom.trim();
  return STATIC_CONFIRMATIONS[Math.floor(Math.random() * STATIC_CONFIRMATIONS.length)];
}

// ── 16. Safe Code Request Detection & Language Extension ─────────────────────

export function isLargeCodeGenerationRequest(text: string): boolean {
  return /(?:اصنعلي\s*بوت|اكتب\s*لي\s*كود|برمج\s*لي\s*بوت|كود\s*كامل|مثل\s*برو\s*بوت|full\s*bot\s*code|write\s+a?\s*discord\s*bot)/i.test(
    text || ''
  );
}

export function isForgeGenerationRequest(text: string): boolean {
  const s = text || '';
  if (/(?:اصنع\s*لي\s*لعبة|سوي\s*لي\s*لعبة|build\s+a?\s*(?:playable\s+)?game|create\s+a?\s*game)/i.test(s)) {
    return false;
  }
  return /(?:اصنع\s*لي\s*(?:تطبيق|ملف|موقع|برنامج|أداة|اداة)|سوي\s*لي\s*(?:تطبيق|ملف|موقع)|عدل\s*(?:اللعبة|التطبيق|على\s*اللعبة|الملف)|ضيف\s*(?:في|على)\s*(?:اللعبة|التطبيق)|حول.*(?:قيت\s*هب|جيت\s*هب|github)|تطبيق\s*كامل|build\s+a?\s*app|create\s+a?\s*(?:app|file)|edit\s+the\s+(?:game|app))/i.test(
    s
  );
}

export function isVideoDownloadRequest(text: string): boolean {
  const s = text || '';
  const hasUrl = /https?:\/\/\S+/i.test(s);
  const hasDownloadIntent =
    /(?:اعطيني|عطني|هات|حمل|نزل|تحميل|للتحميل|download|save\s*video).*(?:فيديو|الفيديو|مقطع|المقطع|ريلز|تيك|يوتيوب|انستا|انستقرام|تويتر|video|clip|mp4)|(?:فيديو|الفيديو|مقطع|المقطع|video).*(?:للتحميل|تحميل|حمله|نزله|download)/i.test(
      s
    );
  return hasDownloadIntent || (hasUrl && /(?:حمل|نزل|للتحميل|تحميل|download)/i.test(s));
}

export function detectCodeFileExt(text: string): 'js' | 'py' | 'ts' {
  if (/(python|بايثون|\.py|discord\.py)/i.test(text)) return 'py';
  if (/(typescript|تايب\s*سكربت|\.ts)/i.test(text)) return 'ts';
  return 'js';
}
