import { EmbedBuilder, PermissionFlagsBits, type Message } from 'discord.js';
import { db } from './db.ts';
import { applyTimeoutWithFallback } from './discordStudio.ts';
import { getGuildSettings } from './discordSystems.ts';
import { recordBotAction } from './discordSuperFeatures.ts';

// Built-in normalized Arabic + English severe profanity & insult list
const DEFAULT_BAD_WORDS_AR = [
  'كس امك',
  'كس اختك',
  'كسمك',
  'يلعن امك',
  'يلعن ابوك',
  'ابن القحبة',
  'ابن الشرموطة',
  'قحبة',
  'شرموط',
  'شرموطة',
  'عرص',
  'منيوك',
  'متناك',
  'زبي',
  'طيزك',
  'زبك',
  'خول',
  'ديوث',
  'لقيط',
  'كلب ابن كلب',
  'ابن الكلب',
  'ابن الحرام',
  'حمار ابن',
  'تفو عليك',
  'نيك',
  'انيكك',
  'ينعل',
];

const DEFAULT_BAD_WORDS_EN = [
  'fuck you',
  'motherfucker',
  'bitch',
  'whore',
  'slut',
  'cunt',
  'faggot',
  'nigger',
  'nigga',
  'retard',
  'asshole',
  'bastard',
  'dickhead',
  'son of a bitch',
];

interface SpamEntry {
  timestamps: number[];
  recentTexts: Array<{ text: string; at: number }>;
}

interface WarningEntry {
  count: number;
  mutes: number;
  lastAt: number;
}

const spamTracker = new Map<string, SpamEntry>();
const warningTracker = new Map<string, WarningEntry>();

const ARABIC_PREFIXES = ['', 'و', 'ف', 'ب', 'ل', 'ك', 'ال', 'وال', 'فال', 'بال', 'لل', 'كال'];

function normalizeForFilter(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '') // strip tashkeel & tatweel
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/(.)\1{2,}/g, '$1$1') // collapse stretched letters: قحبببة -> قحببة
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/\$/g, 's')
    .replace(/@/g, 'a')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchesWordWithPrefixes(padded: string, normalizedWord: string, allowArabicPrefixes: boolean): boolean {
  if (!normalizedWord) return false;
  if (padded.includes(` ${normalizedWord} `)) return true;
  if (allowArabicPrefixes) {
    for (const prefix of ARABIC_PREFIXES) {
      if (prefix && padded.includes(` ${prefix}${normalizedWord} `)) {
        return true;
      }
    }
  }
  return false;
}

export function findProfanityMatch(rawText: string, customWordsRaw = ''): string | null {
  const normalized = normalizeForFilter(rawText);
  if (!normalized) return null;
  const padded = ` ${normalized} `;

  // Also check collapsed single-letter obfuscation (e.g. "ف ا ك" or "ك س")
  const tokens = normalized.split(' ');
  const collapsedPairs: string[] = [];
  let buf = '';
  for (const t of tokens) {
    if (t.length === 1) {
      buf += t;
    } else {
      if (buf.length >= 2) collapsedPairs.push(buf);
      buf = '';
    }
  }
  if (buf.length >= 2) collapsedPairs.push(buf);
  const collapsedPadded = collapsedPairs.length > 0 ? ` ${collapsedPairs.join(' ')} ` : '';

  const customList = customWordsRaw
    .split(/[,،\n]+/)
    .map((w) => normalizeForFilter(w))
    .filter((w) => w.length >= 2);

  const matchesCollapsed = (word: string, allowArabicPrefixes: boolean): boolean => {
    if (!collapsedPadded || !word) return false;
    if (matchesWordWithPrefixes(collapsedPadded, word, allowArabicPrefixes)) return true;
    const compact = word.replace(/\s+/g, '');
    return compact !== word && matchesWordWithPrefixes(collapsedPadded, compact, allowArabicPrefixes);
  };

  for (const w of customList) {
    const isAr = /[\u0600-\u06FF]/.test(w);
    if (matchesWordWithPrefixes(padded, w, isAr) || matchesCollapsed(w, isAr)) {
      return w;
    }
  }

  for (const w of DEFAULT_BAD_WORDS_AR) {
    const nw = normalizeForFilter(w);
    if (matchesWordWithPrefixes(padded, nw, true) || matchesCollapsed(nw, true)) {
      return w;
    }
  }

  for (const w of DEFAULT_BAD_WORDS_EN) {
    const nw = normalizeForFilter(w);
    if (matchesWordWithPrefixes(padded, nw, false) || matchesCollapsed(nw, false)) {
      return w;
    }
  }

  return null;
}

export function checkProfanity(rawText: string, customWordsRaw = ''): { isProfane: boolean; matchedWord: string | null } {
  const match = findProfanityMatch(rawText, customWordsRaw);
  return {
    isProfane: Boolean(match),
    matchedWord: match,
  };
}

function checkAntiSpam(message: Message): string | null {
  const key = `${message.guild!.id}:${message.author.id}`;
  const now = Date.now();
  const entry = spamTracker.get(key) || { timestamps: [], recentTexts: [] };

  entry.timestamps = entry.timestamps.filter((t) => now - t < 6_500);
  entry.timestamps.push(now);

  const normalized = message.content.trim().toLowerCase();
  entry.recentTexts = entry.recentTexts.filter((r) => now - r.at < 18_000);
  if (normalized) {
    entry.recentTexts.push({ text: normalized, at: now });
  }
  spamTracker.set(key, entry);

  // 1. Rapid flood: 5+ messages in 6.5s
  if (entry.timestamps.length >= 5) {
    return 'إرسال رسائل متتالية بسرعة (سبام)';
  }

  // 2. Repeated identical messages: 3 identical messages in 18s
  if (normalized.length >= 2) {
    const sameCount = entry.recentTexts.filter((r) => r.text === normalized).length;
    if (sameCount >= 3) {
      return 'تكرار نفس الرسالة (سبام)';
    }
  }

  // 3. Mass mentions (5+ mentions in one message)
  if (message.mentions.users.size + message.mentions.roles.size >= 5) {
    return 'منشن جماعي مزعج';
  }

  // 4. Excessive line flooding
  if (message.content.split('\n').length >= 16 || message.content.length >= 1500) {
    return 'رسالة طويلة/مكررة بشكل مزعج';
  }

  return null;
}

function checkAntiInvites(content: string): string | null {
  if (/(discord\.gg\/|discord\.com\/invite\/|discordapp\.com\/invite\/)/i.test(content)) {
    return 'نشر دعوات سيرفرات ممنوعة';
  }
  return null;
}

function checkAntiLinks(content: string): string | null {
  const inv = checkAntiInvites(content);
  if (inv) return inv;
  if (/https?:\/\/[^\s]+/i.test(content)) {
    return 'نشر روابط خارجية ممنوعة';
  }
  return null;
}

/**
 * Inspects guild message against per-server protection settings.
 * Returns true if the message violated rules and was handled (caller should stop further bot processing).
 */
export async function moderateIncomingMessage(message: Message): Promise<boolean> {
  if (!message.guild || message.author.bot) return false;
  const settings = getGuildSettings(message.guild.id);
  if (!settings.mod_enabled) return false;

  const member =
    message.member ?? (await message.guild.members.fetch(message.author.id).catch(() => null));
  // Never auto-mute server moderators or administrators
  if (
    member &&
    (member.id === message.guild.ownerId ||
      member.permissions.has(PermissionFlagsBits.Administrator) ||
      member.permissions.has(PermissionFlagsBits.ManageMessages) ||
      member.permissions.has(PermissionFlagsBits.ModerateMembers))
  ) {
    return false;
  }

  let violationReason: string | null = null;
  let violationType: 'profanity' | 'spam' | 'links' | 'invite' | null = null;

  if (settings.mod_profanity_enabled) {
    const bad = findProfanityMatch(message.content, settings.mod_custom_bad_words || '');
    if (bad) {
      violationType = 'profanity';
      violationReason = 'كلام مسيء أو شتيمة غير لائقة';
    }
  }

  if (!violationReason) {
    const inviteReason = checkAntiInvites(message.content);
    if (inviteReason) {
      violationType = 'invite';
      violationReason = inviteReason;
    }
  }

  if (!violationReason && settings.mod_anti_spam_enabled) {
    const spamReason = checkAntiSpam(message);
    if (spamReason) {
      violationType = 'spam';
      violationReason = spamReason;
    }
  }

  if (!violationReason && settings.mod_anti_links_enabled) {
    const linkReason = checkAntiLinks(message.content);
    if (linkReason) {
      violationType = 'links';
      violationReason = linkReason;
    }
  }

  if (!violationReason || !violationType) return false;

  const me =
    message.guild.members.me ?? (await message.guild.members.fetchMe().catch(() => null));
  let deleted = false;
  if (me?.permissions.has(PermissionFlagsBits.ManageMessages) && message.deletable) {
    deleted = await message
      .delete()
      .then(() => true)
      .catch(() => false);
  }

  const warnKey = `${message.guild.id}:${message.author.id}`;
  const now = Date.now();
  const prevWarn = warningTracker.get(warnKey);
  const currentCount =
    prevWarn && now - prevWarn.lastAt < 60 * 60_000 ? prevWarn.count + 1 : 1;
  let priorMutes = prevWarn && now - prevWarn.lastAt < 24 * 60 * 60_000 ? prevWarn.mutes : 0;

  // Count historical proven cases in SQLite so repeat offenders escalate across restarts too
  let dbProvenCount = 0;
  try {
    const row = db
      .prepare(
        `SELECT COUNT(*) as c FROM discord_ticket_cases
         WHERE guild_id = ? AND accused_user_id = ? AND verdict = 'proven'`
      )
      .get(message.guild.id, message.author.id) as { c?: number } | undefined;
    dbProvenCount = row?.c || 0;
  } catch {
    dbProvenCount = 0;
  }

  const maxWarnings = Math.max(1, settings.mod_max_warnings || 2);
  const muteMinutes = Math.max(1, settings.mod_mute_minutes || 10);
  const severeOffense = violationType === 'profanity' || violationType === 'invite';

  let actionLabel = deleted
    ? `حذف الرسالة + تحذير (${currentCount}/${maxWarnings})`
    : `تحذير (${currentCount}/${maxWarnings})`;
  let actionType: 'warn' | 'mute' | 'kick' | 'ban' = 'warn';
  let embedColor = 0xf59e0b;

  const shouldPunish = member && (currentCount >= maxWarnings || (severeOffense && currentCount >= 2) || priorMutes >= 1 || dbProvenCount >= 2);
  if (shouldPunish && member) {
    const totalStrikes = priorMutes + dbProvenCount;
    if (totalStrikes >= 4 && member.bannable && me?.permissions.has(PermissionFlagsBits.BanMembers)) {
      const banned = await member
        .ban({ reason: `حماية تلقائية (تكرار المخالفات): ${violationReason}`, deleteMessageSeconds: 3600 })
        .then(() => true)
        .catch(() => false);
      if (banned) {
        actionType = 'ban';
        actionLabel = 'حذف + بان تلقائي بسبب تكرار المخالفات الشديد';
        embedColor = 0x7f1d1d;
      }
    } else if (totalStrikes >= 3 && member.kickable && me?.permissions.has(PermissionFlagsBits.KickMembers)) {
      const kicked = await member
        .kick(`حماية تلقائية (مخالفات متكررة): ${violationReason}`)
        .then(() => true)
        .catch(() => false);
      if (kicked) {
        actionType = 'kick';
        actionLabel = 'حذف + كيك تلقائي بسبب تكرار المخالفات';
        embedColor = 0xdc2626;
      }
    }

    if (actionType === 'warn') {
      const appliedMins = totalStrikes >= 2 ? Math.max(60, muteMinutes * 6) : muteMinutes;
      const muteRes = await applyTimeoutWithFallback(
        message.guild,
        me,
        member,
        appliedMins,
        `حماية السيرفر التلقائية: ${violationReason}`
      );
      if (muteRes.applied) {
        actionType = 'mute';
        priorMutes += 1;
        actionLabel = `حذف + ${muteRes.label}`;
        embedColor = 0xef4444;
        warningTracker.set(warnKey, { count: 0, mutes: priorMutes, lastAt: now });
      } else {
        actionLabel = `حذف + تحذير (${muteRes.label})`;
        warningTracker.set(warnKey, { count: currentCount, mutes: priorMutes, lastAt: now });
      }
    } else {
      warningTracker.set(warnKey, { count: 0, mutes: priorMutes + 1, lastAt: now });
    }

    // Record automated mute/kick/ban in discord_ticket_cases for cross-system strike tracking
    if (actionType !== 'warn') {
      try {
        db.prepare(
          `INSERT INTO discord_ticket_cases (guild_id, ticket_channel_id, reporter_id, accused_user_id, accused_name, claim_text, verdict, severity, punishment_applied, evidence_json, created_at)
           VALUES (?, ?, 'auto_mod', ?, ?, ?, 'proven', ?, ?, ?, ?)`
        ).run(
          message.guild.id,
          message.channel.id,
          message.author.id,
          member.displayName || message.author.username,
          violationReason,
          actionType === 'ban' || actionType === 'kick' ? 'severe' : 'moderate',
          actionLabel,
          JSON.stringify({ source: 'auto_mod', violationType, snippet: message.content.slice(0, 200) }),
          new Date().toISOString()
        );
      } catch {
        // non-fatal logging error
      }
    }
  } else {
    warningTracker.set(warnKey, { count: currentCount, mutes: priorMutes, lastAt: now });
  }

  const displayName = member?.displayName || message.author.globalName || message.author.username;
  if ('send' in message.channel && typeof message.channel.send === 'function') {
    const notice =
      actionType === 'ban'
        ? `⛔ **${displayName}** — تم حظرك تلقائياً (${violationReason}).`
        : actionType === 'kick'
          ? `👢 **${displayName}** — تم طردك تلقائياً لتكرار المخالفات (${violationReason}).`
          : actionType === 'mute'
            ? `🔇 **${displayName}** — ${actionLabel} (${violationReason}).`
            : deleted
              ? `🛡️ **${displayName}** — تم حذف الرسالة (${violationReason} · تحذير ${currentCount}/${maxWarnings}).`
              : `🛡️ **${displayName}** — مخالفة: ${violationReason} (تحذير ${currentCount}/${maxWarnings}).`;

    await message.channel
      .send({ content: notice, allowedMentions: { parse: [] } })
      .then((sent) => {
        setTimeout(() => void sent.delete().catch(() => {}), 6_000);
      })
      .catch(() => {});
  }

  const logChannelId = settings.mod_log_channel_id || settings.message_log_channel_id || settings.ticket_log_channel_id;
  if (logChannelId) {
    const logCh =
      message.guild.channels.cache.get(logChannelId) ??
      (await message.guild.channels.fetch(logChannelId).catch(() => null));
    if (logCh && logCh.isTextBased() && 'send' in logCh) {
      const eb = new EmbedBuilder()
        .setColor(embedColor)
        .setTitle(
          actionType === 'ban'
            ? '⛔ إجراء حماية: بان تلقائي'
            : actionType === 'kick'
              ? '👢 إجراء حماية: كيك تلقائي'
              : actionType === 'mute'
                ? '🔇 إجراء حماية: كتم تلقائي'
                : '🛡️ إجراء حماية: حذف وتحذير'
        )
        .addFields(
          { name: 'العضو', value: `${displayName} (${message.author.id})`, inline: true },
          { name: 'السبب', value: violationReason, inline: true },
          { name: 'الإجراء', value: actionLabel, inline: true }
        )
        .setDescription(message.content ? `**المحتوى:** ${message.content.slice(0, 300)}` : '—')
        .setTimestamp();
      await logCh.send({ embeds: [eb], allowedMentions: { parse: [] } }).catch(() => {});
    }
  }

  recordBotAction(
    message.guild.id,
    'automod',
    `${actionLabel} ضد ${displayName} بسبب: ${violationReason}`,
    { userId: message.author.id, channelId: message.channel.id, violationType, actionType }
  );

  return true;
}
