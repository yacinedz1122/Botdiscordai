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

export interface ScheduledTaskRow {
  id: number;
  guild_id: string | null;
  channel_id: string;
  user_id: string;
  task_type: 'reminder' | 'message' | 'embed' | 'audio';
  payload_json: string;
  due_at: string;
  timezone_label: string;
  status: string;
  error_msg: string | null;
  created_at: string;
  executed_at: string | null;
}

export interface ScheduledTaskPayload {
  text?: string;
  title?: string;
  color?: string;
  delivery?: 'channel' | 'dm';
  voiceChannelId?: string;
  voiceChannelName?: string;
  audioQuery?: string;
  audioQueries?: string[];
  audioCount?: number;
  reciter?: string;
}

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
  taskType: 'reminder' | 'message' | 'embed' | 'audio';
  payload: ScheduledTaskPayload;
  dueAtIso: string;
  timezoneLabel?: string;
}): ScheduledTaskRow {
  const now = new Date().toISOString();
  const info = db
    .prepare(
      `INSERT INTO discord_scheduled_tasks
       (guild_id, channel_id, user_id, task_type, payload_json, due_at, timezone_label, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
    )
    .run(
      input.guildId,
      input.channelId,
      input.userId,
      input.taskType,
      JSON.stringify(input.payload),
      input.dueAtIso,
      input.timezoneLabel || 'UTC',
      now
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
         ORDER BY due_at ASC LIMIT 20`
      )
      .all(userId, guildId) as ScheduledTaskRow[];
  }
  return db
    .prepare(
      `SELECT * FROM discord_scheduled_tasks
       WHERE status = 'pending' AND user_id = ?
       ORDER BY due_at ASC LIMIT 20`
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

async function executeDueTask(client: Client, task: ScheduledTaskRow): Promise<void> {
  const nowIso = new Date().toISOString();
  let payload: ScheduledTaskPayload = {};
  try {
    payload = JSON.parse(task.payload_json) as ScheduledTaskPayload;
  } catch {
    payload = {};
  }

  try {
    if (task.task_type === 'reminder') {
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
    }

    db.prepare(
      `UPDATE discord_scheduled_tasks SET status = 'done', executed_at = ?, error_msg = NULL WHERE id = ?`
    ).run(nowIso, task.id);
  } catch (err) {
    const eMsg = err instanceof Error ? err.message : String(err);
    db.prepare(
      `UPDATE discord_scheduled_tasks SET status = 'failed', executed_at = ?, error_msg = ? WHERE id = ?`
    ).run(nowIso, eMsg.slice(0, 300), task.id);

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
