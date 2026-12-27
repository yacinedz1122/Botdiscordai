import {
  ChannelType,
  type Client,
  EmbedBuilder,
  type Guild,
  Routes,
} from 'discord.js';
import { runUnifiedAi } from './aiCascade.ts';
import { db } from './db.ts';
import { joinGuildVoiceChannel, playAudioInGuild } from './discordVoice.ts';
import { processDueSubscriptionAndCardCutoffs } from './workspaceBridge.ts';
import { pollDueMonitors } from './discordMonitors.ts';
import { pollDueGiveaways } from './discordGiveaways.ts';
import { pollDueGithubSyncs } from './discordForgeGithub.ts';
import { purgeExpiredEphemeralVideos } from './discordVideoDownloader.ts';

export type TaskRecurrenceType =
  | 'once'
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'yearly'
  | 'daily_random';

export type ScheduledTaskType =
  | 'reminder'
  | 'message'
  | 'embed'
  | 'audio'
  | 'dm'
  | 'agent_command'
  | 'multi_action';

export interface ScheduledTaskRow {
  id: number;
  guild_id: string | null;
  channel_id: string;
  user_id: string;
  task_type: ScheduledTaskType;
  payload_json: string;
  due_at: string;
  timezone_label: string;
  status: string;
  error_msg: string | null;
  created_at: string;
  executed_at: string | null;
  recurrence_type?: TaskRecurrenceType;
  recurrence_dow?: number | null;
  recurrence_day?: number | null;
  recurrence_month?: number | null;
  recurrence_hour?: number | null;
  recurrence_minute?: number | null;
  random_start_hour?: number | null;
  random_end_hour?: number | null;
  timezone?: string;
  run_count?: number;
}

export interface MultiActionStep {
  kind: 'reminder' | 'message' | 'embed' | 'dm' | 'create_channel' | 'agent_command';
  text?: string;
  title?: string;
  channelId?: string;
  channelName?: string;
  channelType?: 'text' | 'voice';
  commandPrompt?: string;
}

export interface ScheduledTaskPayload {
  text?: string;
  title?: string;
  color?: string;
  delivery?: 'channel' | 'dm';
  targetUserId?: string;
  voiceChannelId?: string;
  voiceChannelName?: string;
  audioQuery?: string;
  audioQueries?: string[];
  audioCount?: number;
  reciter?: string;
  commandPrompt?: string;
  actions?: MultiActionStep[];
}

export type ScheduledAgentExecutor = (params: {
  client: Client;
  guildId: string | null;
  channelId: string;
  userId: string;
  commandPrompt: string;
}) => Promise<string | void>;

let registeredAgentExecutor: ScheduledAgentExecutor | null = null;
export function registerScheduledAgentExecutor(fn: ScheduledAgentExecutor): void {
  registeredAgentExecutor = fn;
}

// Safe additive migrations so existing scheduled tasks keep working after restarts
function ensureScheduledTaskColumns(): void {
  const migrations = [
    `ALTER TABLE discord_scheduled_tasks ADD COLUMN recurrence_type TEXT NOT NULL DEFAULT 'once'`,
    `ALTER TABLE discord_scheduled_tasks ADD COLUMN recurrence_dow INTEGER`,
    `ALTER TABLE discord_scheduled_tasks ADD COLUMN recurrence_day INTEGER`,
    `ALTER TABLE discord_scheduled_tasks ADD COLUMN recurrence_month INTEGER`,
    `ALTER TABLE discord_scheduled_tasks ADD COLUMN recurrence_hour INTEGER`,
    `ALTER TABLE discord_scheduled_tasks ADD COLUMN recurrence_minute INTEGER`,
    `ALTER TABLE discord_scheduled_tasks ADD COLUMN random_start_hour INTEGER`,
    `ALTER TABLE discord_scheduled_tasks ADD COLUMN random_end_hour INTEGER`,
    `ALTER TABLE discord_scheduled_tasks ADD COLUMN timezone TEXT NOT NULL DEFAULT 'Africa/Algiers'`,
    `ALTER TABLE discord_scheduled_tasks ADD COLUMN run_count INTEGER NOT NULL DEFAULT 0`,
  ];
  for (const sql of migrations) {
    try {
      db.exec(sql);
    } catch {
      // Column already exists
    }
  }
}
ensureScheduledTaskColumns();

export interface PersonMemoryRow {
  id: number;
  scope_id: string;
  target_user_id: string | null;
  person_name: string;
  fact_key: string;
  fact_value: string;
  saved_by: string;
  created_at: string;
  updated_at: string;
}

let schedulerTimer: NodeJS.Timeout | null = null;
let processingTasks = false;

function getTzParts(date: Date, tz: string): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  dow: number;
} {
  try {
    const fmt = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      weekday: 'short',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const parts = fmt.formatToParts(date);
    const wdMap: Record<string, number> = {
      Sun: 0,
      Mon: 1,
      Tue: 2,
      Wed: 3,
      Thu: 4,
      Fri: 5,
      Sat: 6,
    };
    const wd = parts.find((p) => p.type === 'weekday')?.value || 'Sun';
    const rawH = Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
    return {
      year: Number(parts.find((p) => p.type === 'year')?.value ?? date.getUTCFullYear()),
      month: Number(parts.find((p) => p.type === 'month')?.value ?? date.getUTCMonth() + 1),
      day: Number(parts.find((p) => p.type === 'day')?.value ?? date.getUTCDate()),
      hour: rawH === 24 ? 0 : rawH,
      minute: Number(parts.find((p) => p.type === 'minute')?.value ?? 0),
      dow: wdMap[wd] ?? date.getUTCDay(),
    };
  } catch {
    return {
      year: date.getUTCFullYear(),
      month: date.getUTCMonth() + 1,
      day: date.getUTCDate(),
      hour: date.getUTCHours(),
      minute: date.getUTCMinutes(),
      dow: date.getUTCDay(),
    };
  }
}

function tzLocalToUtcMs(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  tz: string
): number {
  const guessUtc = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  const p = getTzParts(new Date(guessUtc), tz);
  const shownAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, 0, 0);
  const offset = shownAsUtc - guessUtc;
  return guessUtc - offset;
}

export function computeNextOccurrenceIso(opts: {
  recurrenceType: TaskRecurrenceType;
  fromMs?: number;
  timezone?: string;
  dow?: number | null;
  day?: number | null;
  month?: number | null;
  hour?: number | null;
  minute?: number | null;
  randomStartHour?: number | null;
  randomEndHour?: number | null;
}): string {
  const tz = opts.timezone || 'Africa/Algiers';
  const baseMs = opts.fromMs ?? Date.now();
  const nowP = getTzParts(new Date(baseMs), tz);
  const h = Math.max(0, Math.min(23, Math.floor(opts.hour ?? 9)));
  const m = Math.max(0, Math.min(59, Math.floor(opts.minute ?? 0)));

  if (opts.recurrenceType === 'daily_random') {
    const startH = Math.max(0, Math.min(23, Math.floor(opts.randomStartHour ?? 9)));
    const endH = Math.max(startH, Math.min(23, Math.floor(opts.randomEndHour ?? 22)));
    const randH = startH + Math.floor(Math.random() * (endH - startH + 1));
    const randM = Math.floor(Math.random() * 60);
    let targetMs = tzLocalToUtcMs(nowP.year, nowP.month, nowP.day, randH, randM, tz);
    if (targetMs <= baseMs + 60_000) {
      const tomorrow = new Date(baseMs + 86_400_000);
      const tp = getTzParts(tomorrow, tz);
      targetMs = tzLocalToUtcMs(tp.year, tp.month, tp.day, randH, randM, tz);
    }
    return new Date(targetMs).toISOString();
  }

  if (opts.recurrenceType === 'daily') {
    let targetMs = tzLocalToUtcMs(nowP.year, nowP.month, nowP.day, h, m, tz);
    if (targetMs <= baseMs + 30_000) {
      const tomorrow = new Date(baseMs + 86_400_000);
      const tp = getTzParts(tomorrow, tz);
      targetMs = tzLocalToUtcMs(tp.year, tp.month, tp.day, h, m, tz);
    }
    return new Date(targetMs).toISOString();
  }

  if (opts.recurrenceType === 'weekly') {
    const targetDow = Math.max(0, Math.min(6, Math.floor(opts.dow ?? 5))); // default Friday = 5
    let deltaDays = (targetDow - nowP.dow + 7) % 7;
    const candDate = new Date(baseMs + deltaDays * 86_400_000);
    const cp = getTzParts(candDate, tz);
    let targetMs = tzLocalToUtcMs(cp.year, cp.month, cp.day, h, m, tz);
    if (targetMs <= baseMs + 30_000) {
      const nextWeek = new Date(baseMs + (deltaDays + 7) * 86_400_000);
      const np = getTzParts(nextWeek, tz);
      targetMs = tzLocalToUtcMs(np.year, np.month, np.day, h, m, tz);
    }
    return new Date(targetMs).toISOString();
  }

  if (opts.recurrenceType === 'monthly') {
    const targetDay = Math.max(1, Math.min(28, Math.floor(opts.day ?? nowP.day)));
    let y = nowP.year;
    let mo = nowP.month;
    let targetMs = tzLocalToUtcMs(y, mo, targetDay, h, m, tz);
    if (targetMs <= baseMs + 30_000) {
      mo += 1;
      if (mo > 12) {
        mo = 1;
        y += 1;
      }
      targetMs = tzLocalToUtcMs(y, mo, targetDay, h, m, tz);
    }
    return new Date(targetMs).toISOString();
  }

  if (opts.recurrenceType === 'yearly') {
    const targetMo = Math.max(1, Math.min(12, Math.floor(opts.month ?? nowP.month)));
    const targetDay = Math.max(1, Math.min(28, Math.floor(opts.day ?? nowP.day)));
    let y = nowP.year;
    let targetMs = tzLocalToUtcMs(y, targetMo, targetDay, h, m, tz);
    if (targetMs <= baseMs + 30_000) {
      y += 1;
      targetMs = tzLocalToUtcMs(y, targetMo, targetDay, h, m, tz);
    }
    return new Date(targetMs).toISOString();
  }

  return new Date(baseMs + 60_000).toISOString();
}

export function getCurrentTimeContext(): string {
  const now = new Date();
  const fmt = (tz: string) => {
    try {
      return new Intl.DateTimeFormat('en-GB', {
        timeZone: tz,
        weekday: 'short',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }).format(now);
    } catch {
      return now.toISOString();
    }
  };
  return [
    `UTC: ${now.toISOString()}`,
    `Algeria/Algiers (UTC+1): ${fmt('Africa/Algiers')}`,
    `Morocco/Casablanca: ${fmt('Africa/Casablanca')}`,
    `Egypt/Cairo (UTC+2): ${fmt('Africa/Cairo')}`,
    `Saudi/Riyadh (UTC+3): ${fmt('Asia/Riyadh')}`,
    `UAE/Dubai (UTC+4): ${fmt('Asia/Dubai')}`,
  ].join(' | ');
}

export function createScheduledTask(input: {
  guildId: string | null;
  channelId: string;
  userId: string;
  taskType: ScheduledTaskType;
  payload: ScheduledTaskPayload;
  dueAtIso: string;
  timezoneLabel?: string;
  recurrenceType?: TaskRecurrenceType;
  recurrenceDow?: number | null;
  recurrenceDay?: number | null;
  recurrenceMonth?: number | null;
  recurrenceHour?: number | null;
  recurrenceMinute?: number | null;
  randomStartHour?: number | null;
  randomEndHour?: number | null;
  timezone?: string;
}): ScheduledTaskRow {
  const now = new Date().toISOString();
  const rec = input.recurrenceType || 'once';
  const info = db
    .prepare(
      `INSERT INTO discord_scheduled_tasks
       (guild_id, channel_id, user_id, task_type, payload_json, due_at, timezone_label, status, created_at,
        recurrence_type, recurrence_dow, recurrence_day, recurrence_month, recurrence_hour, recurrence_minute,
        random_start_hour, random_end_hour, timezone, run_count)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
    )
    .run(
      input.guildId,
      input.channelId,
      input.userId,
      input.taskType,
      JSON.stringify(input.payload),
      input.dueAtIso,
      input.timezoneLabel || input.timezone || 'UTC',
      now,
      rec,
      input.recurrenceDow ?? null,
      input.recurrenceDay ?? null,
      input.recurrenceMonth ?? null,
      input.recurrenceHour ?? null,
      input.recurrenceMinute ?? null,
      input.randomStartHour ?? null,
      input.randomEndHour ?? null,
      input.timezone || 'Africa/Algiers'
    );
  return db
    .prepare('SELECT * FROM discord_scheduled_tasks WHERE id = ?')
    .get(Number(info.lastInsertRowid)) as ScheduledTaskRow;
}

export function listPendingScheduledTasks(userId: string, guildId?: string | null): ScheduledTaskRow[] {
  if (guildId) {
    return db
      .prepare(
        `SELECT * FROM discord_scheduled_tasks
         WHERE status = 'pending' AND user_id = ? AND (guild_id = ? OR guild_id IS NULL)
         ORDER BY due_at ASC LIMIT 25`
      )
      .all(userId, guildId) as ScheduledTaskRow[];
  }
  return db
    .prepare(
      `SELECT * FROM discord_scheduled_tasks
       WHERE status = 'pending' AND user_id = ?
       ORDER BY due_at ASC LIMIT 25`
    )
    .all(userId) as ScheduledTaskRow[];
}

export function cancelScheduledTaskById(taskId: number, userId: string): boolean {
  const res = db
    .prepare(
      `UPDATE discord_scheduled_tasks SET status = 'cancelled', executed_at = ?
       WHERE id = ? AND user_id = ? AND status = 'pending'`
    )
    .run(new Date().toISOString(), taskId, userId);
  return res.changes > 0;
}

function findVoiceChannel(guild: Guild, queryOrId?: string) {
  if (queryOrId) {
    const clean = queryOrId.trim();
    const idMatch = clean.match(/\d{17,20}/)?.[0];
    if (idMatch) {
      const byId = guild.channels.cache.get(idMatch);
      if (byId && (byId.type === ChannelType.GuildVoice || byId.type === ChannelType.GuildStageVoice)) {
        return byId;
      }
    }
    const q = clean.toLowerCase();
    const exact = guild.channels.cache.find(
      (c) =>
        (c.type === ChannelType.GuildVoice || c.type === ChannelType.GuildStageVoice) &&
        c.name.toLowerCase() === q
    );
    if (exact) return exact;
    const partial = guild.channels.cache.find(
      (c) =>
        (c.type === ChannelType.GuildVoice || c.type === ChannelType.GuildStageVoice) &&
        c.name.toLowerCase().includes(q)
    );
    if (partial) return partial;
  }
  return (
    guild.channels.cache.find(
      (c) => c.type === ChannelType.GuildVoice || c.type === ChannelType.GuildStageVoice
    ) ?? null
  );
}

async function runSingleActionStep(
  client: Client,
  task: ScheduledTaskRow,
  step: MultiActionStep
): Promise<void> {
  if (step.kind === 'dm' || step.kind === 'reminder') {
    const user = await client.users.fetch(task.user_id);
    const dm = await user.createDM();
    await dm.send({
      content: (step.text || '⏰ تذكير').slice(0, 1950),
      allowedMentions: { parse: [] },
    });
    return;
  }
  if (step.kind === 'message') {
    const chId = step.channelId || task.channel_id;
    const ch = await client.channels.fetch(chId).catch(() => null);
    if (ch && 'send' in ch && typeof ch.send === 'function') {
      await ch.send({ content: (step.text || '').slice(0, 1950), allowedMentions: { parse: [] } });
    }
    return;
  }
  if (step.kind === 'embed') {
    const chId = step.channelId || task.channel_id;
    const ch = await client.channels.fetch(chId).catch(() => null);
    if (ch && 'send' in ch && typeof ch.send === 'function') {
      const eb = new EmbedBuilder().setColor(0x8b5cf6).setDescription((step.text || '').slice(0, 4000));
      if (step.title) eb.setTitle(step.title.slice(0, 256));
      await ch.send({ embeds: [eb], allowedMentions: { parse: [] } });
    }
    return;
  }
  if (step.kind === 'create_channel' && task.guild_id && step.channelName) {
    const guild =
      client.guilds.cache.get(task.guild_id) ??
      (await client.guilds.fetch(task.guild_id).catch(() => null));
    if (guild) {
      const created = await guild.channels.create({
        name: step.channelName.slice(0, 80),
        type: step.channelType === 'voice' ? ChannelType.GuildVoice : ChannelType.GuildText,
      });
      if (step.text && created.isTextBased() && 'send' in created) {
        await created.send({ content: step.text.slice(0, 1950), allowedMentions: { parse: [] } });
      }
    }
    return;
  }
  if (step.kind === 'agent_command' && step.commandPrompt && registeredAgentExecutor) {
    await registeredAgentExecutor({
      client,
      guildId: task.guild_id,
      channelId: task.channel_id,
      userId: task.user_id,
      commandPrompt: step.commandPrompt,
    });
  }
}

async function executeDueTask(client: Client, task: ScheduledTaskRow): Promise<void> {
  const nowIso = new Date().toISOString();
  let payload: ScheduledTaskPayload = {};
  try {
    payload = JSON.parse(task.payload_json) as ScheduledTaskPayload;
  } catch {
    payload = {};
  }

  try {
    if (task.task_type === 'dm') {
      const targetId = payload.targetUserId || task.user_id;
      const user = await client.users.fetch(targetId);
      const dm = await user.createDM();
      await dm.send({
        content: (payload.text || '.').slice(0, 1950),
        allowedMentions: { parse: [] },
      });
    } else if (task.task_type === 'reminder') {
      const text = `⏰ **تذكير:** ${payload.text || 'حان الموعد الذي حددته!'}`;
      if (payload.delivery === 'dm' || !task.guild_id) {
        const user = await client.users.fetch(task.user_id);
        const dm = await user.createDM();
        await dm.send({ content: text, allowedMentions: { parse: [] } });
      } else {
        const ch = await client.channels.fetch(task.channel_id).catch(() => null);
        if (ch && 'send' in ch && typeof ch.send === 'function') {
          await ch.send({ content: text, allowedMentions: { parse: [] } });
        } else {
          const user = await client.users.fetch(task.user_id);
          const dm = await user.createDM();
          await dm.send({ content: text, allowedMentions: { parse: [] } });
        }
      }
    } else if (task.task_type === 'message' || task.task_type === 'embed') {
      const ch = await client.channels.fetch(task.channel_id).catch(() => null);
      if (!ch || !('send' in ch) || typeof ch.send !== 'function') {
        throw new Error('القناة المجدولة لم تعد موجودة.');
      }
      if (task.task_type === 'embed') {
        const eb = new EmbedBuilder()
          .setColor(0x8b5cf6)
          .setDescription((payload.text || '').slice(0, 4000));
        if (payload.title) eb.setTitle(payload.title.slice(0, 256));
        await ch.send({ embeds: [eb], allowedMentions: { parse: [] } });
      } else {
        await ch.send({
          content: (payload.text || '').slice(0, 1950),
          allowedMentions: { parse: [] },
        });
      }
    } else if (task.task_type === 'audio') {
      if (!task.guild_id) throw new Error('التشغيل الصوتي المجدول متاح داخل السيرفر فقط.');
      const guild = client.guilds.cache.get(task.guild_id) ?? (await client.guilds.fetch(task.guild_id).catch(() => null));
      if (!guild) throw new Error('السيرفر لم يعد متاحاً.');
      const vc = findVoiceChannel(guild, payload.voiceChannelId || payload.voiceChannelName);
      if (!vc || !vc.isVoiceBased()) throw new Error('لم أجد الروم الصوتي المحدد للتشغيل.');
      const joined = await joinGuildVoiceChannel(guild, vc, false);
      if (!joined.ok) throw new Error(`تعذر دخول الروم الصوتي: ${joined.error}`);
      const played = await playAudioInGuild(
        guild,
        payload.audioQuery || payload.audioQueries?.[0] || 'سورة البقرة',
        undefined,
        {
          queries: payload.audioQueries,
          count: payload.audioCount,
          reciter: payload.reciter,
        }
      );
      if (!played.ok) throw new Error(played.error || 'تعذر تشغيل الصوت المجدول.');
      const ch = await client.channels.fetch(task.channel_id).catch(() => null);
      if (ch && 'send' in ch && typeof ch.send === 'function') {
        await ch
          .send({
            content: `⏰ تم تنفيذ الجدولة: جاري تشغيل **${played.nowPlaying?.title || payload.audioQuery}** في الروم الصوتي **${vc.name}**`,
            allowedMentions: { parse: [] },
          })
          .catch(() => {});
      }
    } else if (task.task_type === 'agent_command') {
      if (!registeredAgentExecutor) {
        throw new Error('منفذ الأوامر المجدولة غير جاهز حالياً.');
      }
      const prompt = (payload.commandPrompt || payload.text || '').trim();
      if (!prompt) throw new Error('الأمر المجدول فارغ.');
      await registeredAgentExecutor({
        client,
        guildId: task.guild_id,
        channelId: task.channel_id,
        userId: task.user_id,
        commandPrompt: prompt,
      });
    } else if (task.task_type === 'multi_action') {
      const steps = Array.isArray(payload.actions) ? payload.actions : [];
      if (steps.length === 0 && payload.commandPrompt) {
        await runSingleActionStep(client, task, {
          kind: 'agent_command',
          commandPrompt: payload.commandPrompt,
        });
      } else {
        for (const step of steps) {
          await runSingleActionStep(client, task, step);
        }
      }
    }

    const rec = task.recurrence_type || 'once';
    const nextRunCount = (task.run_count || 0) + 1;

    if (rec !== 'once') {
      const nextDueIso = computeNextOccurrenceIso({
        recurrenceType: rec,
        fromMs: Date.now(),
        timezone: task.timezone || 'Africa/Algiers',
        dow: task.recurrence_dow,
        day: task.recurrence_day,
        month: task.recurrence_month,
        hour: task.recurrence_hour,
        minute: task.recurrence_minute,
        randomStartHour: task.random_start_hour,
        randomEndHour: task.random_end_hour,
      });
      db.prepare(
        `UPDATE discord_scheduled_tasks
         SET due_at = ?, executed_at = ?, run_count = ?, status = 'pending', error_msg = NULL
         WHERE id = ?`
      ).run(nextDueIso, nowIso, nextRunCount, task.id);
    } else {
      db.prepare(
        `UPDATE discord_scheduled_tasks SET status = 'done', executed_at = ?, run_count = ?, error_msg = NULL WHERE id = ?`
      ).run(nowIso, nextRunCount, task.id);
    }
  } catch (err) {
    const eMsg = err instanceof Error ? err.message : String(err);
    const rec = task.recurrence_type || 'once';
    if (rec !== 'once') {
      // Keep recurring alarms alive even after one transient failure (schedule next occurrence)
      const nextDueIso = computeNextOccurrenceIso({
        recurrenceType: rec,
        fromMs: Date.now() + 60_000,
        timezone: task.timezone || 'Africa/Algiers',
        dow: task.recurrence_dow,
        day: task.recurrence_day,
        month: task.recurrence_month,
        hour: task.recurrence_hour,
        minute: task.recurrence_minute,
        randomStartHour: task.random_start_hour,
        randomEndHour: task.random_end_hour,
      });
      db.prepare(
        `UPDATE discord_scheduled_tasks SET due_at = ?, executed_at = ?, error_msg = ? WHERE id = ?`
      ).run(nextDueIso, nowIso, eMsg.slice(0, 300), task.id);
    } else {
      db.prepare(
        `UPDATE discord_scheduled_tasks SET status = 'failed', executed_at = ?, error_msg = ? WHERE id = ?`
      ).run(nowIso, eMsg.slice(0, 300), task.id);
    }

    // Notify user privately if a scheduled task failed
    try {
      const user = await client.users.fetch(task.user_id);
      const dm = await user.createDM();
      await dm.send({
        content: `⚠️ تعذر تنفيذ المهمة المجدولة #${task.id}: ${eMsg}`,
        allowedMentions: { parse: [] },
      });
    } catch {
      // ignore DM closed
    }
  }
}

export function startDiscordTaskScheduler(client: Client): void {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
  }
  schedulerTimer = setInterval(() => {
    if (processingTasks || !client.isReady()) return;
    processingTasks = true;
    void (async () => {
      try {
        const nowIso = new Date().toISOString();
        const due = db
          .prepare(
            `SELECT * FROM discord_scheduled_tasks
             WHERE status = 'pending' AND due_at <= ?
             ORDER BY due_at ASC LIMIT 10`
          )
          .all(nowIso) as ScheduledTaskRow[];

        for (const task of due) {
          await executeDueTask(client, task);
        }

        const cutoffNotices = processDueSubscriptionAndCardCutoffs();
        for (const notice of cutoffNotices) {
          try {
            const user = await client.users.fetch(notice.discordId);
            const dm = await user.createDM();
            await dm.send({ content: notice.message, allowedMentions: { parse: [] } });
          } catch {
            // ignore DM closed
          }
        }

        await pollDueMonitors(client);
        await pollDueGiveaways(client);
        const appUrlRaw = process.env['APP_URL'];
        const forgeBaseUrl =
          appUrlRaw && appUrlRaw !== 'MY_APP_URL'
            ? appUrlRaw.replace(/\/+$/, '')
            : 'https://ais-pre-3wdtkvfzvcbqvcmwubvmdk-118933595421.europe-west2.run.app';
        await pollDueGithubSyncs(client, forgeBaseUrl);
        purgeExpiredEphemeralVideos();
      } catch (err) {
        console.error('[STAR VICE Scheduler] Task tick error:', err);
      } finally {
        processingTasks = false;
      }
    })();
  }, 10_000);
}

// ==========================================
// PERSISTENT PEOPLE MEMORY
// ==========================================

export function savePersonFact(input: {
  scopeId: string;
  targetUserId?: string | null;
  personName: string;
  factKey?: string;
  factValue: string;
  savedBy: string;
}): PersonMemoryRow {
  const now = new Date().toISOString();
  const key = (input.factKey || 'note').trim().toLowerCase().slice(0, 40);
  const name = input.personName.trim().slice(0, 100);
  const val = input.factValue.trim().slice(0, 600);

  // Upsert if same scope + target_user_id/person_name + fact_key exists (for single-valued keys like real_name/country/bio)
  if (key !== 'note') {
    const existing = input.targetUserId
      ? (db
          .prepare(
            `SELECT id FROM discord_people_memory
             WHERE scope_id = ? AND target_user_id = ? AND fact_key = ? LIMIT 1`
          )
          .get(input.scopeId, input.targetUserId, key) as { id: number } | undefined)
      : (db
          .prepare(
            `SELECT id FROM discord_people_memory
             WHERE scope_id = ? AND LOWER(person_name) = LOWER(?) AND fact_key = ? LIMIT 1`
          )
          .get(input.scopeId, name, key) as { id: number } | undefined);

    if (existing) {
      db.prepare(
        `UPDATE discord_people_memory SET person_name = ?, fact_value = ?, updated_at = ? WHERE id = ?`
      ).run(name, val, now, existing.id);
      return db
        .prepare('SELECT * FROM discord_people_memory WHERE id = ?')
        .get(existing.id) as PersonMemoryRow;
    }
  }

  const res = db
    .prepare(
      `INSERT INTO discord_people_memory
       (scope_id, target_user_id, person_name, fact_key, fact_value, saved_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(input.scopeId, input.targetUserId || null, name, key, val, input.savedBy, now, now);

  return db
    .prepare('SELECT * FROM discord_people_memory WHERE id = ?')
    .get(Number(res.lastInsertRowid)) as PersonMemoryRow;
}

export function recallPersonFacts(scopeId: string, query?: string, targetUserId?: string | null): PersonMemoryRow[] {
  if (targetUserId) {
    return db
      .prepare(
        `SELECT * FROM discord_people_memory
         WHERE scope_id = ? AND target_user_id = ?
         ORDER BY updated_at DESC LIMIT 20`
      )
      .all(scopeId, targetUserId) as PersonMemoryRow[];
  }
  const q = (query || '').trim();
  if (!q) {
    return db
      .prepare(
        `SELECT * FROM discord_people_memory
         WHERE scope_id = ?
         ORDER BY updated_at DESC LIMIT 20`
      )
      .all(scopeId) as PersonMemoryRow[];
  }
  const like = `%${q}%`;
  return db
    .prepare(
      `SELECT * FROM discord_people_memory
       WHERE scope_id = ? AND (person_name LIKE ? OR fact_value LIKE ? OR fact_key LIKE ?)
       ORDER BY updated_at DESC LIMIT 20`
    )
    .all(scopeId, like, like, like) as PersonMemoryRow[];
}

export function deletePersonFactById(id: number, scopeId: string): boolean {
  const res = db
    .prepare('DELETE FROM discord_people_memory WHERE id = ? AND scope_id = ?')
    .run(id, scopeId);
  return res.changes > 0;
}

export function formatPeopleMemorySnapshot(scopeId: string): string {
  const rows = db
    .prepare(
      `SELECT person_name, target_user_id, fact_key, fact_value
       FROM discord_people_memory
       WHERE scope_id = ?
       ORDER BY updated_at DESC LIMIT 12`
    )
    .all(scopeId) as Array<{
    person_name: string;
    target_user_id: string | null;
    fact_key: string;
    fact_value: string;
  }>;
  if (rows.length === 0) return '';
  return [
    'SavedPeopleMemory:',
    ...rows.map(
      (r) =>
        `- ${r.person_name}${r.target_user_id ? ` (ID:${r.target_user_id})` : ''} [${r.fact_key}]: ${r.fact_value}`
    ),
  ].join('\n');
}

// ==========================================
// FULL DISCORD PROFILE + VISUAL ROAST / BANTER
// ==========================================

export async function fetchFullUserProfile(
  client: Client,
  guild: Guild | null,
  targetUserId: string
): Promise<{
  ok: boolean;
  error?: string;
  profile?: {
    id: string;
    username: string;
    globalName: string | null;
    nickname: string | null;
    isBot: boolean;
    bio: string | null;
    accentColorHex: string | null;
    avatarUrl: string;
    bannerUrl: string | null;
    badges: string[];
    accountCreatedAt: string;
    joinedServerAt: string | null;
    roles: string[];
    highestRole: string | null;
    bioRestrictedNote?: string;
  };
}> {
  try {
    const user = await client.users.fetch(targetUserId, { force: true });
    let rawBio: string | null = null;
    try {
      const rawUser = (await client.rest.get(Routes.user(targetUserId))) as {
        bio?: string;
        about_me?: string;
      };
      if (typeof rawUser?.bio === 'string' && rawUser.bio.trim()) {
        rawBio = rawUser.bio.trim();
      } else if (typeof rawUser?.about_me === 'string' && rawUser.about_me.trim()) {
        rawBio = rawUser.about_me.trim();
      }
    } catch {
      // ignore raw fetch failure
    }

    const member = guild ? await guild.members.fetch(targetUserId).catch(() => null) : null;
    const roles = member
      ? member.roles.cache
          .filter((r) => r.id !== guild?.id)
          .sort((a, b) => b.position - a.position)
          .map((r) => r.name)
      : [];

    const badges = user.flags ? user.flags.toArray() : [];
    const avatarUrl = user.displayAvatarURL({ size: 1024, extension: 'png' });
    const bannerUrl = user.bannerURL({ size: 1024, extension: 'png' }) ?? null;

    return {
      ok: true,
      profile: {
        id: user.id,
        username: user.username,
        globalName: user.globalName,
        nickname: member?.nickname ?? null,
        isBot: user.bot,
        bio: rawBio,
        accentColorHex: user.hexAccentColor ?? null,
        avatarUrl,
        bannerUrl,
        badges,
        accountCreatedAt: user.createdAt.toISOString().split('T')[0],
        joinedServerAt: member?.joinedAt ? member.joinedAt.toISOString().split('T')[0] : null,
        roles: roles.slice(0, 15),
        highestRole: roles[0] ?? null,
        ...(!rawBio
          ? {
              bioRestrictedNote:
                'ديسكورد يخفي بايو (About Me) الحسابات عن البوتات رسمياً، لكن يمكنني حفظه لك في ذاكرتي إذا أخبرتني به.',
            }
          : {}),
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'تعذر جلب بيانات البروفايل.',
    };
  }
}

export async function analyzeUserVisualWithGemini(input: {
  imageUrl: string | null;
  kind: 'banner' | 'avatar';
  targetName: string;
  accentColor?: string | null;
  roastMode: boolean;
  userRequest?: string;
}): Promise<string | null> {
  if (!input.imageUrl) {
    if (input.kind === 'banner') {
      return input.roastMode
        ? `😂 **${input.targetName}** حتى بنر ما عنده! قاعد على ${input.accentColor ? `لون ساده (${input.accentColor})` : 'لون رمادي حزين'} كأنه توه فتح حساب ديسكورد اليوم الصبح!`
        : `**${input.targetName}** لا يملك بنر صورة حالياً (يستخدم لون خلفية فقط: ${input.accentColor || 'افتراضي'}).`;
    }
    return null;
  }

  try {
    const imgRes = await fetch(input.imageUrl, { signal: AbortSignal.timeout(5000) });
    if (!imgRes.ok) return null;
    const contentType = imgRes.headers.get('content-type') || 'image/png';
    if (!contentType.startsWith('image/')) return null;
    const buf = Buffer.from(await imgRes.arrayBuffer());
    if (buf.length > 4 * 1024 * 1024) return null;
    const b64 = buf.toString('base64');

    const promptText = input.roastMode
      ? `Look carefully at this Discord ${input.kind} belonging to "${input.targetName}". Write a hilarious, witty, lighthearted friendly roast (مزح/تمسخر لطيف بدون سب أو إهانات جارحة) in natural Arabic reacting to the actual details you see in the image (colors, style, vibe, character, text, composition). Keep it short (2-4 punchy sentences). User request: ${input.userRequest || ''}`
      : `Describe and comment naturally in Arabic on what you see in this Discord ${input.kind} for "${input.targetName}". Keep it concise (2-3 sentences). User request: ${input.userRequest || ''}`;

    const interaction = await runUnifiedAi({
      startGeminiModel: 'gemini-3.5-flash-lite',
      input: [
        { type: 'text', text: promptText },
        { type: 'image', data: b64, mime_type: contentType.split(';')[0] },
      ],
      thinking_level: 'minimal',
    });

    const out = interaction.output_text?.trim();
    return out || null;
  } catch {
    return null;
  }
}
