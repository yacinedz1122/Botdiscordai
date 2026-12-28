import { ActivityType, type Client, type Guild, type Presence } from 'discord.js';
import { db, isCallerBotMaster, getBotMasterInfo } from './db.ts';
import { runUnifiedAi, stripLoneSurrogates } from './aiCascade.ts';
import { isUserBlockedByTiro } from './discordRelationship.ts';
import { isBotSleeping } from './discordUpgrades.ts';

db.exec(`
  CREATE TABLE IF NOT EXISTS tiro_presence_habits (
    user_id TEXT PRIMARY KEY,
    display_name TEXT NOT NULL DEFAULT '',
    last_status TEXT NOT NULL DEFAULT 'unknown',
    offline_msg_count INTEGER NOT NULL DEFAULT 0,
    visible_msg_count INTEGER NOT NULL DEFAULT 0,
    always_invisible INTEGER NOT NULL DEFAULT 0,
    last_message_at TEXT NOT NULL DEFAULT '',
    last_bot_reply_at TEXT NOT NULL DEFAULT '',
    last_status_change_at TEXT NOT NULL DEFAULT '',
    went_offline_at TEXT NOT NULL DEFAULT '',
    awaiting_reply INTEGER NOT NULL DEFAULT 0,
    last_topic_snippet TEXT NOT NULL DEFAULT '',
    last_checkin_at TEXT NOT NULL DEFAULT '',
    last_checkin_kind TEXT NOT NULL DEFAULT '',
    checkin_count INTEGER NOT NULL DEFAULT 0,
    total_messages INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS tiro_checkin_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    message_text TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_tiro_checkin_hist_user
    ON tiro_checkin_history (user_id, id DESC);
`);

export type PresenceKind = 'online' | 'idle' | 'dnd' | 'offline' | 'unknown';
export type CheckinKind = 'long_absence' | 'left_mid_chat' | 'still_online_paused' | 'invisible_paused';

interface HabitRow {
  user_id: string;
  display_name: string;
  last_status: string;
  offline_msg_count: number;
  visible_msg_count: number;
  always_invisible: number;
  last_message_at: string;
  last_bot_reply_at: string;
  last_status_change_at: string;
  went_offline_at: string;
  awaiting_reply: number;
  last_topic_snippet: string;
  last_checkin_at: string;
  last_checkin_kind: string;
  checkin_count: number;
  total_messages: number;
  updated_at: string;
}

const MIN_CHECKIN_INTERVAL_MS = 2 * 60 * 1000; // tick every 2 min
const COOLDOWN_MID_CHAT_MS = 6 * 60 * 60 * 1000; // 6 hours per user
const COOLDOWN_LONG_ABSENCE_MS = 24 * 60 * 60 * 1000; // 24 hours per user
const LONG_ABSENCE_THRESHOLD_MS = 18 * 60 * 60 * 1000; // 18 hours quiet
const MID_CHAT_PAUSE_MS = 12 * 60 * 1000; // 12 min waiting mid-chat while online/invisible
const WENT_OFFLINE_AFTER_CHAT_MS = 3 * 60 * 1000; // 3 min after going offline mid-chat

let checkinTimer: ReturnType<typeof setInterval> | null = null;
let lastGlobalSendAt = 0;
let tickRunning = false;

function normalizePresenceStatus(status: string | null | undefined): PresenceKind {
  if (status === 'online' || status === 'idle' || status === 'dnd' || status === 'offline') {
    return status;
  }
  if (status === 'invisible') return 'offline';
  return 'unknown';
}

export type LiveActivityKind = 'gaming' | 'working' | 'streaming' | 'listening' | 'watching' | 'custom' | 'none';

export interface LiveUserActivityInfo {
  kind: LiveActivityKind;
  appName: string;
  details?: string;
  state?: string;
  labelAr: string;
}

const WORK_APP_PATTERN =
  /\b(visual\s*studio(?:\s*code)?|vs\s*code|code|cursor|windsurf|intellij|webstorm|pycharm|phpstorm|clion|rider|android\s*studio|xcode|neovim|vim|sublime|eclipse|blender|photoshop|illustrator|premiere|after\s*effects|davinci|figma|canva|unity|unreal(?:\s*engine)?|godot|docker|terminal|powershell|wsl|word|excel|powerpoint|notion|obsidian|obs(?:\s*studio)?|fl\s*studio|ableton|cubase|audacity|github\s*desktop|postman|insomnia)\b/i;

export function classifyDiscordPresenceActivities(
  presence: Presence | null | undefined
): LiveUserActivityInfo {
  if (!presence || !Array.isArray(presence.activities) || presence.activities.length === 0) {
    return { kind: 'none', appName: '', labelAr: '' };
  }

  // Prefer non-custom rich activities (Playing/Streaming/Watching/Listening) first
  const nonCustom = presence.activities.filter((a) => a.type !== ActivityType.Custom && a.name);
  const chosen = nonCustom[0] || presence.activities.find((a) => a.name || a.state);
  if (!chosen) {
    return { kind: 'none', appName: '', labelAr: '' };
  }

  const name = (chosen.name || '').trim();
  const details = (chosen.details || '').trim() || undefined;
  const state = (chosen.state || '').trim() || undefined;

  if (chosen.type === ActivityType.Custom) {
    const customText = state || name;
    return {
      kind: 'custom',
      appName: customText,
      state,
      labelAr: customText ? `💬 حالة مخصصة: "${customText}"` : '',
    };
  }
  if (chosen.type === ActivityType.Streaming) {
    return {
      kind: 'streaming',
      appName: name,
      details,
      state,
      labelAr: `🟣 يبث مباشر الآن: **${name}**${details ? ` (${details})` : ''}`,
    };
  }
  if (chosen.type === ActivityType.Listening) {
    return {
      kind: 'listening',
      appName: name,
      details,
      state,
      labelAr: `🎧 يستمع على ${name}${details ? `: **${details}**` : ''}${state ? ` — ${state}` : ''}`,
    };
  }
  if (chosen.type === ActivityType.Watching) {
    return {
      kind: 'watching',
      appName: name,
      details,
      state,
      labelAr: `📺 يشاهد **${name}**${details ? ` (${details})` : ''}`,
    };
  }

  // ActivityType.Playing or Competing
  const combined = `${name} ${details || ''}`;
  if (WORK_APP_PATTERN.test(combined)) {
    return {
      kind: 'working',
      appName: name,
      details,
      state,
      labelAr: `💻 يشتغل/يبرمج على **${name}**${details ? ` (${details})` : ''}`,
    };
  }
  return {
    kind: 'gaming',
    appName: name,
    details,
    state,
    labelAr: `🎮 يلعب **${name}**${details ? ` (${details})` : ''}`,
  };
}

export function getLiveUserActivitySummary(
  client: Client | null,
  userId: string
): LiveUserActivityInfo & { status: PresenceKind } {
  if (!client) return { kind: 'none', appName: '', labelAr: '', status: 'unknown' };
  let bestStatus: PresenceKind = 'unknown';
  try {
    for (const guild of client.guilds.cache.values()) {
      const pres = guild.presences.cache.get(userId);
      if (pres) {
        const st = normalizePresenceStatus(pres.status);
        if (st !== 'unknown') bestStatus = st;
        const act = classifyDiscordPresenceActivities(pres);
        if (act.kind !== 'none' && act.kind !== 'custom') {
          return { ...act, status: st };
        }
        if (act.kind === 'custom') {
          return { ...act, status: st };
        }
      }
    }
  } catch {
    // ignore
  }
  return { kind: 'none', appName: '', labelAr: '', status: bestStatus };
}

export function formatGuildMembersActivitiesContext(guild: Guild | null | undefined, limit = 16): string {
  if (!guild) return '';
  const items: string[] = [];
  for (const pres of guild.presences.cache.values()) {
    if (pres.user?.bot) continue;
    const act = classifyDiscordPresenceActivities(pres);
    if (act.kind === 'none') continue;
    const member = guild.members.cache.get(pres.userId);
    const name = member?.displayName || pres.user?.globalName || pres.user?.username || pres.userId;
    items.push(`- ${name} (<@${pres.userId}> | ${pres.status}): ${act.labelAr}`);
    if (items.length >= limit) break;
  }
  return items.length > 0
    ? `\nLiveServerMemberActivities (real-time games, apps & work members are running right now):\n${items.join('\n')}`
    : '';
}

function getCachedDiscordStatus(client: Client | null, userId: string): PresenceKind {
  if (!client) return 'unknown';
  try {
    for (const guild of client.guilds.cache.values()) {
      const pres = guild.presences.cache.get(userId);
      if (pres?.status) {
        return normalizePresenceStatus(pres.status);
      }
    }
  } catch {
    // ignore
  }
  return 'unknown';
}

function getOrCreateHabit(userId: string, displayName = ''): HabitRow {
  const existing = db
    .prepare('SELECT * FROM tiro_presence_habits WHERE user_id = ?')
    .get(userId) as HabitRow | undefined;
  if (existing) return existing;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO tiro_presence_habits (user_id, display_name, last_status, updated_at)
     VALUES (?, ?, 'unknown', ?)`
  ).run(userId, displayName.slice(0, 80), now);
  return db
    .prepare('SELECT * FROM tiro_presence_habits WHERE user_id = ?')
    .get(userId) as HabitRow;
}

/**
 * Computes whether this user routinely chats while appearing offline/invisible.
 */
function computeAlwaysInvisibleFlag(offlineMsgCount: number, visibleMsgCount: number): number {
  const totalObserved = offlineMsgCount + visibleMsgCount;
  if (offlineMsgCount >= 3 && visibleMsgCount === 0) return 1;
  if (totalObserved >= 5 && offlineMsgCount / totalObserved >= 0.7) return 1;
  return 0;
}

/**
 * Called from Discord `presenceUpdate` event.
 */
export function recordUserPresenceTransition(presence: Presence | null | undefined): void {
  try {
    if (!presence || !presence.userId) return;
    if (presence.user?.bot) return;
    const userId = presence.userId;
    const displayName =
      presence.member?.displayName || presence.user?.globalName || presence.user?.username || '';
    const nextStatus = normalizePresenceStatus(presence.status);
    if (nextStatus === 'unknown') return;

    const habit = getOrCreateHabit(userId, displayName);
    const now = new Date().toISOString();
    const becameOffline = habit.last_status !== 'offline' && nextStatus === 'offline';

    db.prepare(
      `UPDATE tiro_presence_habits
       SET display_name = CASE WHEN ? != '' THEN ? ELSE display_name END,
           last_status = ?,
           last_status_change_at = ?,
           went_offline_at = CASE WHEN ? = 1 THEN ? WHEN ? != 'offline' THEN '' ELSE went_offline_at END,
           updated_at = ?
       WHERE user_id = ?`
    ).run(
      displayName.slice(0, 80),
      displayName.slice(0, 80),
      nextStatus,
      now,
      becameOffline ? 1 : 0,
      now,
      nextStatus,
      now,
      userId
    );
  } catch {
    // non-fatal
  }
}

/**
 * Called whenever a real human sends a message (DM or guild).
 * Also automatically detects "always invisible" users who talk while appearing offline!
 */
export function recordUserActivityMessage(params: {
  client: Client | null;
  userId: string;
  displayName?: string;
  content?: string;
}): void {
  try {
    const { client, userId, displayName = '', content = '' } = params;
    if (!userId) return;
    const habit = getOrCreateHabit(userId, displayName);
    const liveStatus = getCachedDiscordStatus(client, userId);
    const effectiveStatus = liveStatus !== 'unknown' ? liveStatus : normalizePresenceStatus(habit.last_status);

    let offlineCount = habit.offline_msg_count || 0;
    let visibleCount = habit.visible_msg_count || 0;
    if (effectiveStatus === 'offline') {
      offlineCount += 1;
    } else if (effectiveStatus === 'online' || effectiveStatus === 'idle' || effectiveStatus === 'dnd') {
      visibleCount += 1;
    }

    const alwaysInv = computeAlwaysInvisibleFlag(offlineCount, visibleCount);
    const now = new Date().toISOString();
    const snippet = content.replace(/\s+/g, ' ').trim().slice(0, 120);

    db.prepare(
      `UPDATE tiro_presence_habits
       SET display_name = CASE WHEN ? != '' THEN ? ELSE display_name END,
           last_status = CASE WHEN ? != 'unknown' THEN ? ELSE last_status END,
           offline_msg_count = ?,
           visible_msg_count = ?,
           always_invisible = ?,
           last_message_at = ?,
           awaiting_reply = 0,
           last_topic_snippet = CASE WHEN ? != '' THEN ? ELSE last_topic_snippet END,
           total_messages = total_messages + 1,
           updated_at = ?
       WHERE user_id = ?`
    ).run(
      displayName.slice(0, 80),
      displayName.slice(0, 80),
      liveStatus,
      liveStatus,
      offlineCount,
      visibleCount,
      alwaysInv,
      now,
      snippet,
      snippet,
      now,
      userId
    );
  } catch {
    // non-fatal
  }
}

/**
 * Called right after Tiro finishes replying to a user in DM or directly in a channel.
 */
export function markBotWaitingForUserReply(params: {
  userId: string;
  topicSnippet?: string;
  isDm?: boolean;
}): void {
  try {
    if (!params.userId) return;
    getOrCreateHabit(params.userId);
    const now = new Date().toISOString();
    const cleanTopic = (params.topicSnippet || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    // Track open conversation mainly for DMs or direct meaningful exchanges
    db.prepare(
      `UPDATE tiro_presence_habits
       SET last_bot_reply_at = ?,
           awaiting_reply = ?,
           last_topic_snippet = CASE WHEN ? != '' THEN ? ELSE last_topic_snippet END,
           updated_at = ?
       WHERE user_id = ?`
    ).run(now, params.isDm ? 1 : 0, cleanTopic, cleanTopic, now, params.userId);
  } catch {
    // non-fatal
  }
}

const FALLBACK_POOL: Record<CheckinKind, string[]> = {
  long_absence: [
    'هلا {name}، وين الغيبة الطويلة؟ انت غايب علي ولا شو؟ 😅',
    'يا {name} طولت علينا هالمرة، عسى المانع خير؟ اشتقت لسوالفك والله.',
    'صباح/مساء الخير {name}، مرّ وقت طويل وما سمعنا صوتك، طمني عليك.',
    '{name} شكلك مشغول مرة هالأيام! بس مريت أطمن عليك وأشوف أخبارك.',
    'وين اختفيت يا {name}؟ كل ما أفتح الديسكورد أقول اليوم بيرجع وما تبين!',
    'يا غالي {name}، غيبتك طالت شوي.. كيفك وأخبارك؟',
  ],
  left_mid_chat: [
    'ها {name}، شكلك خرجت من ديسكورد فجأة وما كملنا المحادثة 😅 لما ترجع قلّي نكمل!',
    'يا {name} كنت متحمس نكمل كلامنا بس شفتك صرت اوفلاين.. خذ راحتك ولما تفضى نكملها.',
    'هلا، لاحظت إنك طلعت وما قفلنا سالفة "{topic}"، لو تبغى نكملها أول ما ترجع أنا جاهز!',
    'شكله فصل عندك أو رحت تنام وسط السالفة يا {name} 😄 بس لا تنسى نكمل لما تدخل.',
    'الظاهر إنك غادرت ديسكورد قبل نخلص الكلام.. ولا يهمك، لما تكون فاضي راسلني نكمل.',
  ],
  still_online_paused: [
    'هلا {name}، شكل شيء لفت انتباهك.. تبغا نكمل المحادثة ولا نوقف هنا؟',
    'يا {name}، ما زلت موجود اونلاين بس هدأت فجأة 😅 تحب نكمل سالفة "{topic}"؟',
    'ألووو {name}؟ إذا مشغول الحين عادي، بس قلّي لو تبغى نكمل كلامنا بعدين.',
    'عسى ما شر {name}، سكت فجأة وسط الكلام.. تبغى نكمل ولا نغيّر الموضوع؟',
  ],
  invisible_paused: [
    'هلا {name}، ما أدري إذا كنت فاضي الحين بس لو تحب نكمل المحادثة أنا موجود دايماً 👍',
    'يا {name}، وقفنا وسط سالفتنا قبل شوي.. تبغى نكملها الحين ولا وقت ثاني؟',
    'مريت أسلم وأسألك: نكمل موضوع "{topic}" ولا خلاص نقفله اليوم؟',
    'عادي خذ وقتك {name}، بس إذا فضيت وحبيت نكمل الكلام قلّي وبنكمل من حيث وقفنا.',
  ],
};

function getRecentSentMessages(userId: string, limit = 8): string[] {
  try {
    const rows = db
      .prepare('SELECT message_text FROM tiro_checkin_history WHERE user_id = ? ORDER BY id DESC LIMIT ?')
      .all(userId, limit) as Array<{ message_text: string }>;
    return rows.map((r) => r.message_text.trim());
  } catch {
    return [];
  }
}

async function generateFreshCheckinMessage(params: {
  userId: string;
  displayName: string;
  kind: CheckinKind;
  topicSnippet: string;
  isOwner: boolean;
  liveActivity?: LiveUserActivityInfo;
}): Promise<string> {
  const recent = getRecentSentMessages(params.userId, 6);
  const safeName = params.displayName || 'صديقي';
  const topic = params.topicSnippet || 'موضوعنا الأخير';
  const act = params.liveActivity;
  const hasRichActivity = Boolean(act && act.kind !== 'none' && act.kind !== 'custom' && act.appName);

  const activityHint = hasRichActivity && act
    ? act.kind === 'gaming'
      ? `LIVE ACTIVITY RIGHT NOW: The user is currently PLAYING the game "${act.appName}"${act.details ? ` (${act.details})` : ''}! Playfully mention that it looks like they went off to play ${act.appName} and ignored/left the chat!`
      : act.kind === 'working'
        ? `LIVE ACTIVITY RIGHT NOW: The user is currently WORKING on "${act.appName}"${act.details ? ` (${act.details})` : ''}! Warmly mention that it looks like they got busy working on ${act.appName} and tell them to reply whenever they finish.`
        : act.kind === 'streaming'
          ? `LIVE ACTIVITY RIGHT NOW: The user is currently STREAMING "${act.appName}"! Mention their live stream naturally.`
          : act.kind === 'listening'
            ? `LIVE ACTIVITY RIGHT NOW: The user is listening to ${act.appName}${act.details ? ` (${act.details})` : ''}.`
            : `LIVE ACTIVITY RIGHT NOW: The user is watching ${act.appName}.`
    : '';

  const situationDesc =
    params.kind === 'long_absence'
      ? `The user hasn't messaged you for a long time (over 18 hours). Check in warmly and casually in Arabic like a close friend ("انت غايب علي ولا شو؟", asking how they are). ${activityHint}`
      : params.kind === 'left_mid_chat'
        ? `The user was visibly online, chatted with you, left the conversation unfinished (topic: "${topic}"), and genuinely went OFFLINE on Discord. Playfully notice that they went offline/left Discord without finishing the chat, and invite them to continue when back. ${activityHint}`
        : params.kind === 'invisible_paused'
          ? `This user ALWAYS sets their Discord status to Invisible/Offline even while chatting! NEVER mention offline/leaving Discord! Just casually ask if they want to continue the conversation (topic: "${topic}"). ${activityHint}`
          : `The user is currently online/idle/dnd and went quiet mid-conversation (topic: "${topic}"). ${
              activityHint ||
              'Gently ask if they want to continue the conversation or if they got busy.'
            }`;

  try {
    const aiOut = await runUnifiedAi({
      providerOrder: ['gemini', 'grok', 'openai'],
      startGeminiModel: 'gemini-3.5-flash-lite',
      thinking_level: 'low',
      system_instruction: `You are TIRO, a warm, witty, human-like Arabic Discord companion.
Write ONE short, natural Arabic DM message (1-2 casual sentences max, Gulf/neutral friendly Arabic, max 1 emoji).
${params.isOwner ? 'You are talking to your creator/owner ياسين whom you care about closely.' : 'You are talking to a friend on Discord.'}
NEVER repeat or paraphrase any of these previous check-in messages sent to this person:
${recent.map((m) => `- ${m}`).join('\n') || '(none)'}
Return ONLY the raw message text without quotes or prefixes.`,
      input: `Name: ${safeName}\nSituation: ${situationDesc}`,
      timeoutMs: 18_000,
    });
    const text = stripLoneSurrogates(aiOut.output_text || '')
      .replace(/^["'«»]+|["'«»]+$/g, '')
      .trim()
      .slice(0, 320);
    if (text && text.length >= 6 && !recent.includes(text)) {
      return text;
    }
  } catch {
    // fallback to anti-repeat curated pool below
  }

  if (hasRichActivity && act) {
    if (act.kind === 'gaming') {
      return `ها ${safeName}، شكلك رحت تلعب **${act.appName}** 🎮 وسحبت علي! لما تخلص القيم قلّي نكمل.`;
    }
    if (act.kind === 'working') {
      return `هلا ${safeName}، شكلك مندمج تشتغل على **${act.appName}** 💻.. الله يعطيك العافية، لما تفضى نكمل سوالفنا!`;
    }
  }

  const pool = FALLBACK_POOL[params.kind];
  const unused = pool
    .map((tpl) => tpl.replace(/\{name\}/g, safeName).replace(/\{topic\}/g, topic.slice(0, 48)))
    .filter((msg) => !recent.includes(msg));
  const candidates = unused.length > 0 ? unused : pool.map((t) => t.replace(/\{name\}/g, safeName).replace(/\{topic\}/g, topic.slice(0, 48)));
  return candidates[Math.floor(Math.random() * candidates.length)];
}

async function runPresenceCheckinTick(client: Client): Promise<void> {
  if (tickRunning) return;
  if (!client.isReady()) return;
  if (isBotSleeping()) return;
  if (Date.now() - lastGlobalSendAt < 10 * 60 * 1000) return; // gentle global pacing (max 1 DM per 10 min)

  tickRunning = true;
  try {
    const nowMs = Date.now();
    const masterId = getBotMasterInfo().discordId;
    const rows = db
      .prepare('SELECT * FROM tiro_presence_habits ORDER BY last_message_at DESC LIMIT 60')
      .all() as HabitRow[];

    for (const row of rows) {
      if (!row.user_id || !/^\d{17,21}$/.test(row.user_id)) continue;
      if (isUserBlockedByTiro(row.user_id, row.display_name)) continue;

      const isOwner = row.user_id === masterId || isCallerBotMaster(row.user_id, row.display_name);
      const lastMsgMs = row.last_message_at ? Date.parse(row.last_message_at) : 0;
      const lastReplyMs = row.last_bot_reply_at ? Date.parse(row.last_bot_reply_at) : 0;
      const lastCheckinMs = row.last_checkin_at ? Date.parse(row.last_checkin_at) : 0;
      const wentOffMs = row.went_offline_at ? Date.parse(row.went_offline_at) : 0;

      const liveStatus = getCachedDiscordStatus(client, row.user_id);
      const effectiveStatus = liveStatus !== 'unknown' ? liveStatus : normalizePresenceStatus(row.last_status);
      const alwaysInvisible = row.always_invisible === 1;

      let chosenKind: CheckinKind | null = null;

      // 1) Long-absence check-in (owner always eligible; close users who sent >= 5 messages)
      if (
        (isOwner || row.total_messages >= 5) &&
        lastMsgMs > 0 &&
        nowMs - lastMsgMs >= LONG_ABSENCE_THRESHOLD_MS &&
        (!lastCheckinMs || nowMs - lastCheckinMs >= COOLDOWN_LONG_ABSENCE_MS)
      ) {
        chosenKind = 'long_absence';
      }
      // 2) Unfinished conversation check-in (different message depending on status & invisible habit!)
      else if (
        row.awaiting_reply === 1 &&
        lastReplyMs > 0 &&
        (!lastCheckinMs || nowMs - lastCheckinMs >= COOLDOWN_MID_CHAT_MS)
      ) {
        const pausedMs = nowMs - lastReplyMs;
        if (alwaysInvisible) {
          // NEVER accuse invisible regulars of "going offline"!
          if (pausedMs >= MID_CHAT_PAUSE_MS && pausedMs <= 14 * 60 * 60 * 1000) {
            chosenKind = 'invisible_paused';
          }
        } else if (effectiveStatus === 'offline') {
          // User normally appears online, stopped mid-chat, and truly went offline
          const offlineDuration = wentOffMs > 0 ? nowMs - wentOffMs : pausedMs;
          if (offlineDuration >= WENT_OFFLINE_AFTER_CHAT_MS && pausedMs <= 14 * 60 * 60 * 1000) {
            chosenKind = 'left_mid_chat';
          }
        } else if (
          (effectiveStatus === 'online' || effectiveStatus === 'idle' || effectiveStatus === 'dnd') &&
          pausedMs >= MID_CHAT_PAUSE_MS &&
          pausedMs <= 12 * 60 * 60 * 1000
        ) {
          chosenKind = 'still_online_paused';
        }
      }

      if (!chosenKind) continue;

      const user = await client.users.fetch(row.user_id).catch(() => null);
      if (!user || user.bot) continue;
      const dm = await user.createDM().catch(() => null);
      if (!dm) continue;

      const liveActivity = getLiveUserActivitySummary(client, row.user_id);
      const text = await generateFreshCheckinMessage({
        userId: row.user_id,
        displayName: row.display_name || user.globalName || user.username || '',
        kind: chosenKind,
        topicSnippet: row.last_topic_snippet,
        isOwner,
        liveActivity,
      });

      const sent = await dm.send({ content: text }).then(() => true).catch(() => false);
      if (sent) {
        const nowIso = new Date().toISOString();
        lastGlobalSendAt = nowMs;
        db.prepare(
          `UPDATE tiro_presence_habits
           SET last_checkin_at = ?,
               last_checkin_kind = ?,
               checkin_count = checkin_count + 1,
               awaiting_reply = 0,
               updated_at = ?
           WHERE user_id = ?`
        ).run(nowIso, chosenKind, nowIso, row.user_id);
        db.prepare(
          `INSERT INTO tiro_checkin_history (user_id, kind, message_text, created_at)
           VALUES (?, ?, ?, ?)`
        ).run(row.user_id, chosenKind, text, nowIso);
        console.info(
          `[TIRO Presence Check-in] Sent "${chosenKind}" DM to ${row.display_name || row.user_id} (alwaysInvisible=${alwaysInvisible})`
        );
        break; // only 1 proactive check-in DM per tick
      }
    }
  } catch (err) {
    console.warn('[TIRO Presence Check-in] Tick error:', err instanceof Error ? err.message : err);
  } finally {
    tickRunning = false;
  }
}

export function startPresenceCheckinLoop(client: Client): void {
  if (checkinTimer) {
    clearInterval(checkinTimer);
  }
  checkinTimer = setInterval(() => {
    void runPresenceCheckinTick(client);
  }, MIN_CHECKIN_INTERVAL_MS);
  console.log('[TIRO Presence Check-in] Smart presence habit & absence DM watcher active.');
}

export function listPresenceHabits(limit = 30) {
  return db
    .prepare('SELECT * FROM tiro_presence_habits ORDER BY updated_at DESC LIMIT ?')
    .all(Math.max(1, Math.min(100, limit)));
}
