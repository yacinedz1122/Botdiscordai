import {
  PermissionFlagsBits,
  type Client,
  type Guild,
  type GuildMember,
  type Message,
} from 'discord.js';
import { db, isCallerBotMaster, redactPrivateEmails } from './db.ts';
import { runUnifiedAi, stripLoneSurrogates } from './aiCascade.ts';
import { getHumanStylePrompt } from './discordHumanStyle.ts';
import { recordGuildTopicMessage } from './discordAutomation.ts';

// ── SQLite Schema ─────────────────────────────────────────────────────────────
db.exec(`
  CREATE TABLE IF NOT EXISTS tiro_freewill_chat_config (
    guild_id TEXT PRIMARY KEY,
    enabled INTEGER NOT NULL DEFAULT 0,
    allowed_channel_ids TEXT NOT NULL DEFAULT '[]',
    blocked_channel_ids TEXT NOT NULL DEFAULT '[]',
    cooldown_seconds INTEGER NOT NULL DEFAULT 45,
    chattiness_pct INTEGER NOT NULL DEFAULT 30,
    min_human_gap INTEGER NOT NULL DEFAULT 2,
    enabled_by TEXT NOT NULL DEFAULT '',
    interjections_count INTEGER NOT NULL DEFAULT 0,
    last_interjection_at TEXT,
    last_interjection_summary TEXT,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS tiro_freewill_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    action_type TEXT NOT NULL,
    summary TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
`);

export interface FreeWillChatConfig {
  guildId: string;
  enabled: boolean;
  allowedChannelIds: string[];
  blockedChannelIds: string[];
  cooldownSeconds: number;
  chattinessPct: number;
  minHumanGap: number;
  enabledBy: string;
  interjectionsCount: number;
  lastInterjectionAt: string | null;
  lastInterjectionSummary: string | null;
  updatedAt: string;
}

interface RawFreeWillChatRow {
  guild_id: string;
  enabled: number;
  allowed_channel_ids: string;
  blocked_channel_ids: string;
  cooldown_seconds: number;
  chattiness_pct: number;
  min_human_gap: number;
  enabled_by: string;
  interjections_count: number;
  last_interjection_at: string | null;
  last_interjection_summary: string | null;
  updated_at: string;
}

function parseJsonStringArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr)
      ? Array.from(new Set(arr.map((v) => String(v).trim()).filter((v) => /^\d{15,22}$/.test(v))))
      : [];
  } catch {
    return [];
  }
}

function rowToConfig(row: RawFreeWillChatRow): FreeWillChatConfig {
  return {
    guildId: row.guild_id,
    enabled: row.enabled === 1,
    allowedChannelIds: parseJsonStringArray(row.allowed_channel_ids),
    blockedChannelIds: parseJsonStringArray(row.blocked_channel_ids),
    cooldownSeconds: Math.max(20, Math.min(600, Number(row.cooldown_seconds) || 45)),
    chattinessPct: Math.max(10, Math.min(65, Number(row.chattiness_pct) || 30)),
    minHumanGap: Math.max(1, Math.min(10, Number(row.min_human_gap) || 2)),
    enabledBy: row.enabled_by || '',
    interjectionsCount: Number(row.interjections_count) || 0,
    lastInterjectionAt: row.last_interjection_at || null,
    lastInterjectionSummary: row.last_interjection_summary || null,
    updatedAt: row.updated_at,
  };
}

// ── Strict Permission Gate (Anti-Spam) ────────────────────────────────────────
export function canMemberManageFreeWill(params: {
  guild: Guild | null;
  callerId: string;
  callerUsername?: string;
  callerMember?: GuildMember | null;
}): { allowed: boolean; reason?: string } {
  const { guild, callerId, callerUsername, callerMember } = params;
  if (isCallerBotMaster(callerId, callerUsername)) {
    return { allowed: true };
  }
  if (!guild) {
    return {
      allowed: false,
      reason: 'وضع الفري ويل (التدخل التلقائي في كلام السيرفر) متاح داخل السيرفرات فقط وبإذن الإدارة.',
    };
  }
  if (guild.ownerId === callerId) {
    return { allowed: true };
  }
  if (
    callerMember?.permissions.has(PermissionFlagsBits.Administrator) ||
    callerMember?.permissions.has(PermissionFlagsBits.ManageGuild) ||
    callerMember?.permissions.has(PermissionFlagsBits.ManageChannels)
  ) {
    return { allowed: true };
  }
  return {
    allowed: false,
    reason:
      '🔒 تفعيل أو تعديل وضع الفري ويل (التدخل التلقائي في الكلام) محصور فقط للأونر أو اللي عندهم صلاحيات إدارية (Administrator / Manage Server / Manage Channels) عشان ما يصير سبام في الشات.',
  };
}

// ── Config CRUD ───────────────────────────────────────────────────────────────
export function getFreeWillChatConfig(guildId: string): FreeWillChatConfig | null {
  const row = db
    .prepare('SELECT * FROM tiro_freewill_chat_config WHERE guild_id = ?')
    .get(guildId) as RawFreeWillChatRow | undefined;
  return row ? rowToConfig(row) : null;
}

export function isFreeWillChatEnabled(guildId: string): boolean {
  const cfg = getFreeWillChatConfig(guildId);
  return Boolean(cfg?.enabled);
}

export function upsertFreeWillChatConfig(
  guildId: string,
  patch: Partial<{
    enabled: boolean;
    allowedChannelIds: string[];
    blockedChannelIds: string[];
    cooldownSeconds: number;
    chattinessPct: number;
    minHumanGap: number;
    enabledBy: string;
  }>
): FreeWillChatConfig {
  const existing = getFreeWillChatConfig(guildId);
  const now = new Date().toISOString();
  const next: FreeWillChatConfig = {
    guildId,
    enabled: patch.enabled ?? existing?.enabled ?? true,
    allowedChannelIds: patch.allowedChannelIds ?? existing?.allowedChannelIds ?? [],
    blockedChannelIds: patch.blockedChannelIds ?? existing?.blockedChannelIds ?? [],
    cooldownSeconds:
      patch.cooldownSeconds !== undefined
        ? Math.max(20, Math.min(600, Math.round(patch.cooldownSeconds)))
        : existing?.cooldownSeconds ?? 45,
    chattinessPct:
      patch.chattinessPct !== undefined
        ? Math.max(10, Math.min(65, Math.round(patch.chattinessPct)))
        : existing?.chattinessPct ?? 30,
    minHumanGap:
      patch.minHumanGap !== undefined
        ? Math.max(1, Math.min(10, Math.round(patch.minHumanGap)))
        : existing?.minHumanGap ?? 2,
    enabledBy: patch.enabledBy ?? existing?.enabledBy ?? '',
    interjectionsCount: existing?.interjectionsCount ?? 0,
    lastInterjectionAt: existing?.lastInterjectionAt ?? null,
    lastInterjectionSummary: existing?.lastInterjectionSummary ?? null,
    updatedAt: now,
  };

  db.prepare(
    `INSERT INTO tiro_freewill_chat_config (
       guild_id, enabled, allowed_channel_ids, blocked_channel_ids,
       cooldown_seconds, chattiness_pct, min_human_gap, enabled_by,
       interjections_count, last_interjection_at, last_interjection_summary, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(guild_id) DO UPDATE SET
       enabled = excluded.enabled,
       allowed_channel_ids = excluded.allowed_channel_ids,
       blocked_channel_ids = excluded.blocked_channel_ids,
       cooldown_seconds = excluded.cooldown_seconds,
       chattiness_pct = excluded.chattiness_pct,
       min_human_gap = excluded.min_human_gap,
       enabled_by = excluded.enabled_by,
       updated_at = excluded.updated_at`
  ).run(
    next.guildId,
    next.enabled ? 1 : 0,
    JSON.stringify(next.allowedChannelIds),
    JSON.stringify(next.blockedChannelIds),
    next.cooldownSeconds,
    next.chattinessPct,
    next.minHumanGap,
    next.enabledBy,
    next.interjectionsCount,
    next.lastInterjectionAt,
    next.lastInterjectionSummary,
    next.updatedAt
  );

  return next;
}

export function addFreeWillAllowedChannel(guildId: string, channelId: string, enabledBy: string): FreeWillChatConfig {
  const existing = getFreeWillChatConfig(guildId);
  const allowed = Array.from(new Set([...(existing?.allowedChannelIds || []), channelId]));
  const blocked = (existing?.blockedChannelIds || []).filter((id) => id !== channelId);
  return upsertFreeWillChatConfig(guildId, {
    enabled: existing?.enabled ?? true,
    allowedChannelIds: allowed,
    blockedChannelIds: blocked,
    enabledBy,
  });
}

export function blockFreeWillChannel(guildId: string, channelId: string, enabledBy: string): FreeWillChatConfig {
  const existing = getFreeWillChatConfig(guildId);
  const allowed = (existing?.allowedChannelIds || []).filter((id) => id !== channelId);
  const blocked = Array.from(new Set([...(existing?.blockedChannelIds || []), channelId]));
  return upsertFreeWillChatConfig(guildId, {
    enabled: existing?.enabled ?? true,
    allowedChannelIds: allowed,
    blockedChannelIds: blocked,
    enabledBy,
  });
}

export function getFreeWillChatLogs(
  guildId: string,
  limit = 10
): Array<{ actionType: string; summary: string; createdAt: string }> {
  const rows = db
    .prepare('SELECT action_type, summary, created_at FROM tiro_freewill_logs WHERE guild_id = ? ORDER BY id DESC LIMIT ?')
    .all(guildId, limit) as Array<{ action_type: string; summary: string; created_at: string }>;
  return rows.map((r) => ({ actionType: r.action_type, summary: r.summary, createdAt: r.created_at }));
}

function recordFreeWillInterjection(guildId: string, channelId: string, summary: string): void {
  const now = new Date().toISOString();
  const clipped = stripLoneSurrogates(summary).slice(0, 300);
  db.prepare('INSERT INTO tiro_freewill_logs (guild_id, action_type, summary, created_at) VALUES (?, ?, ?, ?)').run(
    guildId,
    'chat_interjection',
    `[#${channelId}] ${clipped}`,
    now
  );
  db.prepare(
    `UPDATE tiro_freewill_chat_config
     SET interjections_count = interjections_count + 1,
         last_interjection_at = ?,
         last_interjection_summary = ?,
         updated_at = ?
     WHERE guild_id = ?`
  ).run(now, clipped, now, guildId);
}

// ── Anti-Spam State & Natural Chat Interjection Engine ────────────────────────
interface ChannelActivityState {
  humansSinceLastBot: number;
  lastBotInterjectionMs: number;
}

const channelActivity = new Map<string, ChannelActivityState>();
const inFlightFreeWillChannels = new Set<string>();

export function trackFreeWillHumanMessage(channelId: string): void {
  const prev = channelActivity.get(channelId);
  if (!prev) {
    channelActivity.set(channelId, { humansSinceLastBot: 1, lastBotInterjectionMs: 0 });
  } else {
    prev.humansSinceLastBot = Math.min(50, prev.humansSinceLastBot + 1);
  }
}

export function resetFreeWillChannelStateForTest(channelId?: string): void {
  if (channelId) {
    channelActivity.delete(channelId);
    inFlightFreeWillChannels.delete(channelId);
  } else {
    channelActivity.clear();
    inFlightFreeWillChannels.clear();
  }
}

const SKIP_CHANNEL_NAME_RE =
  /(?:^|[-_\s])(log|logs|لوق|سجل|rules|قوانين|welcome|ترحيب|ticket|تكت|تذكر|announce|اعلان|إعلان|news|اخبار|أخبار|suggest|اقتراح|apply|تقديم|bot-?cmd|commands|أوامر|اوامر|staff|ادار|إدار|audit)(?:[-_\s]|$|\d)/i;

const COMMAND_LIKE_RE = /^(?:[!/.?$+-][a-zA-Z\u0600-\u06FF]|https?:\/\/\S+$)/;

export interface FreeWillGateCheckResult {
  consider: boolean;
  reason: string;
  config?: FreeWillChatConfig;
}

export function shouldConsiderFreeWillChat(params: {
  guildId?: string | null;
  channelId: string;
  channelName?: string;
  authorBot?: boolean;
  webhookId?: string | null;
  content: string;
  hasAttachments?: boolean;
  canSpeakHere: boolean;
  isSilenced: boolean;
  isUserBlocked: boolean;
  isMentioned: boolean;
  isReplyToBot: boolean;
  wakeWordMatched: boolean;
  inAiAdminTicket: boolean;
  nowMs?: number;
}): FreeWillGateCheckResult {
  if (!params.guildId) return { consider: false, reason: 'dm_not_guild' };
  if (params.authorBot || params.webhookId) return { consider: false, reason: 'bot_or_webhook' };
  if (params.isMentioned || params.isReplyToBot || params.wakeWordMatched || params.inAiAdminTicket) {
    return { consider: false, reason: 'already_addressed' };
  }
  if (!params.canSpeakHere || params.isSilenced || params.isUserBlocked) {
    return { consider: false, reason: 'channel_or_user_restricted' };
  }

  const cfg = getFreeWillChatConfig(params.guildId);
  if (!cfg || !cfg.enabled) {
    return { consider: false, reason: 'disabled' };
  }

  if (cfg.blockedChannelIds.includes(params.channelId)) {
    return { consider: false, reason: 'channel_blocked' };
  }
  if (cfg.allowedChannelIds.length > 0 && !cfg.allowedChannelIds.includes(params.channelId)) {
    return { consider: false, reason: 'not_in_allowed_channels' };
  }
  if (cfg.allowedChannelIds.length === 0 && params.channelName && SKIP_CHANNEL_NAME_RE.test(params.channelName)) {
    return { consider: false, reason: 'utility_channel_skipped' };
  }

  const text = (params.content || '').trim();
  if (!text && !params.hasAttachments) {
    return { consider: false, reason: 'empty_message' };
  }
  if (COMMAND_LIKE_RE.test(text)) {
    return { consider: false, reason: 'command_or_bare_link' };
  }

  if (inFlightFreeWillChannels.has(params.channelId)) {
    return { consider: false, reason: 'evaluation_in_flight' };
  }

  const state = channelActivity.get(params.channelId);
  const nowMs = params.nowMs ?? Date.now();
  if (state && state.lastBotInterjectionMs > 0) {
    const elapsedSec = (nowMs - state.lastBotInterjectionMs) / 1000;
    if (elapsedSec < cfg.cooldownSeconds) {
      return { consider: false, reason: `cooldown_active (${Math.ceil(cfg.cooldownSeconds - elapsedSec)}s left)` };
    }
    if (state.humansSinceLastBot < cfg.minHumanGap) {
      return { consider: false, reason: `need_more_human_messages (${state.humansSinceLastBot}/${cfg.minHumanGap})` };
    }
  }

  return { consider: true, reason: 'eligible', config: cfg };
}

function isInterestingConversationalHook(text: string): boolean {
  if (text.length >= 26) return true;
  if (/[؟?]|(مين|احد|أحد|وش|ايش|ليش|كيف|متى|وين|تتوقع|رايكم|شرايكم|تخيل|والله|قسم|مستحيل|ضحك|ههه+|😂|🤣|😭|💀|🔥|😡|😢|💔|gg|wtf|lol|bro)/i.test(text)) {
    return true;
  }
  return false;
}

export async function maybeReplyFreeWillChat(params: {
  message: Message;
  client: Client;
  botId: string;
  canSpeakHere: boolean;
  isSilenced: boolean;
  isUserBlocked: boolean;
  isMentioned: boolean;
  isReplyToBot: boolean;
  wakeWordMatched: boolean;
  inAiAdminTicket: boolean;
}): Promise<boolean> {
  const { message, botId } = params;
  const channelName =
    'name' in message.channel && typeof message.channel.name === 'string' ? message.channel.name : '';

  const gate = shouldConsiderFreeWillChat({
    guildId: message.guild?.id,
    channelId: message.channel.id,
    channelName,
    authorBot: message.author.bot,
    webhookId: message.webhookId,
    content: message.content || '',
    hasAttachments: message.attachments.size > 0,
    canSpeakHere: params.canSpeakHere,
    isSilenced: params.isSilenced,
    isUserBlocked: params.isUserBlocked,
    isMentioned: params.isMentioned,
    isReplyToBot: params.isReplyToBot,
    wakeWordMatched: params.wakeWordMatched,
    inAiAdminTicket: params.inAiAdminTicket,
  });

  if (!gate.consider || !gate.config || !message.guild) return false;
  if (!('send' in message.channel) || typeof message.channel.send !== 'function') return false;

  const cfg = gate.config;
  const content = (message.content || '').trim();
  const interesting = isInterestingConversationalHook(content);
  const prob = (cfg.chattinessPct / 100) * (interesting ? 1.35 : 0.45);
  if (Math.random() > Math.min(0.8, prob)) {
    return false;
  }

  inFlightFreeWillChannels.add(message.channel.id);
  try {
    let recentLines = '';
    if ('messages' in message.channel && typeof message.channel.messages?.fetch === 'function') {
      const recent = await message.channel.messages.fetch({ limit: 7 }).catch(() => null);
      if (recent) {
        const ordered = Array.from(recent.values()).reverse();
        // Also ensure Tiro didn't just speak as the previous message
        const prevMsgs = ordered.filter((m) => m.id !== message.id);
        const lastPrev = prevMsgs[prevMsgs.length - 1];
        if (lastPrev && lastPrev.author.id === botId) {
          return false;
        }
        recentLines = ordered
          .map((m) => {
            const name = m.author.id === botId ? 'Tiro (you)' : m.member?.displayName || m.author.username;
            const body = (m.content || '').replace(/\s+/g, ' ').trim().slice(0, 180);
            return `${name}: ${body || '[مرفق/صورة]'}`;
          })
          .join('\n');
      }
    }

    const authorName =
      message.member?.displayName || message.author.globalName || message.author.username || 'عضو';
    const humanStyleBlock = getHumanStylePrompt(message.guild.id, {
      callerQuery: content,
    });

    const aiRes = await runUnifiedAi({
      startGeminiModel: 'gemini-3.5-flash-lite',
      thinking_level: 'minimal',
      timeoutMs: 7500,
      system_instruction: `You are Tiro (تيرو), hanging out casually in a Discord server chat ("${message.guild.name}", #${channelName || 'chat'}). Free-Will Chat Mode is ON so you may chime in naturally on your own WITHOUT being @mentioned — just like a real human friend in the server!
${humanStyleBlock}

STRICT ANTI-SPAM & HUMAN JUDGMENT RULES:
1. Only join ("shouldJoin": true) if you genuinely have something natural, funny, insightful, helpful, or relatable to add to the conversation (e.g., an unanswered question you know, funny banter, sharing a quick real take on a game/movie/topic, reacting warmly to big news).
2. Set "shouldJoin": false if the chat is boring filler ("هلا/تم/اوك"), a dry two-person private logistics exchange, unclear without context, or if joining would feel spammy/forced.
3. Your reply MUST be short (1 sentence or 2 brief lines max), casual human dialect matching the chat (Arabic/English/Darija/Gulf/etc.), ZERO robotic commas (، / ,), ZERO assistant lines like "كيف أقدر أساعدك" or "بصفتي ذكاء اصطناعي", and NO fake @everyone/@here pings.
4. Return STRICT JSON ONLY: {"shouldJoin":boolean,"reason":"short reason","reply":"your short casual line or empty string"}`,
      input: `Recent messages in #${channelName || 'chat'}:\n${recentLines || `${authorName}: ${content}`}\n\nLatest message from ${authorName}: "${content.slice(0, 350)}"`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            shouldJoin: { type: 'boolean' },
            reason: { type: 'string' },
            reply: { type: 'string' },
          },
          required: ['shouldJoin', 'reply'],
        },
      },
    });

    const parsed = JSON.parse(aiRes.output_text || '{}') as {
      shouldJoin?: boolean;
      reason?: string;
      reply?: string;
    };
    const replyText = redactPrivateEmails(stripLoneSurrogates(String(parsed.reply || '')).trim())
      .replace(/@(everyone|here)/gi, '$1')
      .replace(/،/g, '')
      .slice(0, 500);

    if (!parsed.shouldJoin || !replyText) {
      return false;
    }

    // Re-check cooldown right before sending in case another reply happened while thinking
    const prevState = channelActivity.get(message.channel.id);
    const nowMs = Date.now();
    if (prevState && prevState.lastBotInterjectionMs > 0 && (nowMs - prevState.lastBotInterjectionMs) / 1000 < cfg.cooldownSeconds) {
      return false;
    }

    if ('sendTyping' in message.channel && typeof message.channel.sendTyping === 'function') {
      await message.channel.sendTyping().catch(() => {});
      await new Promise((r) => setTimeout(r, 650));
    }

    const useReplyRef = Math.random() < 0.45;
    if (useReplyRef) {
      await message.reply({
        content: replyText,
        allowedMentions: { parse: [] as const, repliedUser: false },
      });
    } else {
      await message.channel.send({
        content: replyText,
        allowedMentions: { parse: [] as const },
      });
    }

    channelActivity.set(message.channel.id, {
      humansSinceLastBot: 0,
      lastBotInterjectionMs: Date.now(),
    });
    recordFreeWillInterjection(message.guild.id, message.channel.id, replyText);

    recordGuildTopicMessage({
      guildId: message.guild.id,
      channelId: message.channel.id,
      channelName: channelName || message.channel.id,
      messageId: `fw_${Date.now()}`,
      authorId: botId,
      authorName: 'Tiro',
      isBot: true,
      summaryText: replyText,
    });

    return true;
  } catch (err) {
    console.warn('[Tiro FreeWill Chat] Evaluation skipped:', err instanceof Error ? err.message : err);
    return false;
  } finally {
    inFlightFreeWillChannels.delete(message.channel.id);
  }
}
