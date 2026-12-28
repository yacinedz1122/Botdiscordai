import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  ModalBuilder,
  PermissionFlagsBits,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type Client,
  type ModalSubmitInteraction,
} from 'discord.js';
import { db, isCallerBotMaster } from './db.ts';
import { getIslamicEventsCountdown } from './discordAutomation.ts';

db.exec(`
  CREATE TABLE IF NOT EXISTS tiro_live_countdowns (
    id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL DEFAULT '',
    channel_id TEXT NOT NULL,
    message_id TEXT NOT NULL DEFAULT '',
    owner_id TEXT NOT NULL,
    owner_username TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL,
    source_url TEXT NOT NULL DEFAULT '',
    source_label TEXT NOT NULL DEFAULT '',
    target_iso TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'awaiting_choice',
    notify_mode TEXT NOT NULL DEFAULT 'none',
    custom_action_prompt TEXT NOT NULL DEFAULT '',
    last_edit_at INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    completed_at TEXT NOT NULL DEFAULT ''
  );
`);

export type CountdownNotifyMode = 'none' | 'dm' | 'everyone' | 'channel_ping' | 'custom_action';

export interface LiveCountdownRow {
  id: string;
  guild_id: string;
  channel_id: string;
  message_id: string;
  owner_id: string;
  owner_username: string;
  title: string;
  source_url: string;
  source_label: string;
  target_iso: string;
  status: 'awaiting_choice' | 'running' | 'completed' | 'cancelled';
  notify_mode: CountdownNotifyMode;
  custom_action_prompt: string;
  last_edit_at: number;
  created_at: string;
  updated_at: string;
  completed_at: string;
}

export interface CountdownCustomActionContext {
  client: Client;
  row: LiveCountdownRow;
}

type CountdownCustomActionRunner = (ctx: CountdownCustomActionContext) => Promise<void>;
let customActionRunner: CountdownCustomActionRunner | null = null;

export function registerCountdownCustomActionRunner(runner: CountdownCustomActionRunner): void {
  customActionRunner = runner;
}

function makeCountdownId(): string {
  return `cd_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function getCountdownById(id: string): LiveCountdownRow | null {
  const row = db.prepare('SELECT * FROM tiro_live_countdowns WHERE id = ?').get(id) as
    | LiveCountdownRow
    | undefined;
  return row ?? null;
}

export function getPendingCountdownForUserInChannel(channelId: string, userId: string): LiveCountdownRow | null {
  const row = db
    .prepare(
      `SELECT * FROM tiro_live_countdowns
       WHERE channel_id = ? AND owner_id = ? AND status = 'awaiting_choice'
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(channelId, userId) as LiveCountdownRow | undefined;
  if (!row) return null;
  const ageMs = Date.now() - Date.parse(row.created_at);
  if (Number.isFinite(ageMs) && ageMs > 30 * 60_000) {
    return null;
  }
  return row;
}

export function listCountdownsForScope(guildId: string, channelId?: string): LiveCountdownRow[] {
  if (guildId) {
    return db
      .prepare(
        `SELECT * FROM tiro_live_countdowns
         WHERE guild_id = ? AND status IN ('awaiting_choice', 'running')
         ORDER BY created_at DESC LIMIT 20`
      )
      .all(guildId) as LiveCountdownRow[];
  }
  return db
    .prepare(
      `SELECT * FROM tiro_live_countdowns
       WHERE channel_id = ? AND status IN ('awaiting_choice', 'running')
       ORDER BY created_at DESC LIMIT 20`
    )
    .all(channelId || '') as LiveCountdownRow[];
}

export interface CountdownBreakdown {
  totalMs: number;
  months: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  totalDays: number;
  unixSec: number;
}

export function formatCountdownParts(targetIso: string, nowMs = Date.now()): CountdownBreakdown {
  const targetMs = Date.parse(targetIso);
  const rawDiff = Number.isFinite(targetMs) ? targetMs - nowMs : 0;
  const unixSec = Number.isFinite(targetMs) ? Math.floor(targetMs / 1000) : Math.floor(nowMs / 1000);
  if (rawDiff <= 0) {
    return { totalMs: 0, months: 0, days: 0, hours: 0, minutes: 0, seconds: 0, totalDays: 0, unixSec };
  }

  // Step calendar months accurately from now to target
  const cursor = new Date(nowMs);
  let months = 0;
  for (let i = 0; i < 240; i++) {
    const next = new Date(cursor.getTime());
    const startDay = next.getUTCDate();
    next.setUTCMonth(next.getUTCMonth() + 1);
    if (next.getUTCDate() !== startDay) {
      next.setUTCDate(0);
    }
    if (next.getTime() <= targetMs) {
      months++;
      cursor.setTime(next.getTime());
    } else {
      break;
    }
  }

  let rem = Math.max(0, targetMs - cursor.getTime());
  const days = Math.floor(rem / 86_400_000);
  rem %= 86_400_000;
  const hours = Math.floor(rem / 3_600_000);
  rem %= 3_600_000;
  const minutes = Math.floor(rem / 60_000);
  rem %= 60_000;
  const seconds = Math.floor(rem / 1000);
  const totalDays = Math.floor(rawDiff / 86_400_000);

  return { totalMs: rawDiff, months, days, hours, minutes, seconds, totalDays, unixSec };
}

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

function describeNotifyMode(mode: CountdownNotifyMode, customPrompt?: string): string {
  switch (mode) {
    case 'dm':
      return '📩 إرسال تنبيه في الخاص (DM) عند انتهاء العد';
    case 'everyone':
      return '📢 منشن `@everyone` هنا في الروم عند انتهاء العد';
    case 'channel_ping':
      return '🔔 منشن صاحب الطلب هنا في الروم عند انتهاء العد';
    case 'custom_action':
      return `⚡ تنفيذ أمر مخصص: "${(customPrompt || '').slice(0, 120)}"`;
    case 'none':
    default:
      return '⏱️ عدّاد صامت فقط (بدون منشن أو خاص)';
  }
}

function buildBreakdownDisplay(parts: CountdownBreakdown): string {
  if (parts.totalMs <= 0) {
    return '🎊 **00 شهر · 00 يوم · 00 ساعة · 00 دقيقة · 00 ثانية**';
  }
  const monthPart = parts.months > 0 ? `**${parts.months}** شهر · ` : '';
  return `⏳ ${monthPart}**${parts.days}** يوم · **${pad2(parts.hours)}** ساعة · **${pad2(parts.minutes)}** دقيقة · **${pad2(parts.seconds)}** ثانية`;
}

export function buildCountdownPromptEmbed(row: LiveCountdownRow): EmbedBuilder {
  const parts = formatCountdownParts(row.target_iso);
  const sourceText = row.source_url
    ? `[${row.source_label || row.source_url}](${row.source_url})`
    : row.source_label || 'حساب فلكي / توقيت دقيق';

  return new EmbedBuilder()
    .setColor(0xf59e0b)
    .setTitle(`⏳ عدّاد: ${row.title}`)
    .setDescription(
      [
        `تم تحديد الموعد المستهدف بدقة: <t:${parts.unixSec}:F>`,
        buildBreakdownDisplay(parts),
        `🌐 **المصدر:** ${sourceText}`,
        '',
        '❓ **قبل ما أبدأ العدّاد: تبغى أنبهك في الخاص لما ينتهي العدّ، ولا أمنشن الكل، ولا أسوي أمر معين، ولا أعدّ بدون تنبيه؟**',
        'اختر من الأزرار تحت — أو اكتب لي ردك مباشرة (`نعم بالخاص` / `منشن الكل` / `لا` / `اذا انتهى سوي كذا`).',
      ].join('\n')
    )
    .setFooter({ text: `معرّف العدّاد: ${row.id} • بانتظار اختيارك قبل البدء` });
}

export function buildCountdownChoiceRows(id: string): ActionRowBuilder<ButtonBuilder>[] {
  const row1 = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`tiro_cd_choice:${id}:dm`)
      .setLabel('نعم، نبهني في الخاص')
      .setEmoji('📩')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`tiro_cd_choice:${id}:everyone`)
      .setLabel('منشن الكل هنا')
      .setEmoji('📢')
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId(`tiro_cd_choice:${id}:channel_ping`)
      .setLabel('منشني هنا')
      .setEmoji('🔔')
      .setStyle(ButtonStyle.Secondary)
  );
  const row2 = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`tiro_cd_choice:${id}:custom_action`)
      .setLabel('نفّذ أمر عند الانتهاء')
      .setEmoji('⚡')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`tiro_cd_choice:${id}:none`)
      .setLabel('لا، عدّ فقط بدون تنبيه')
      .setEmoji('⏱️')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`tiro_cd_stop:${id}`)
      .setLabel('إلغاء')
      .setEmoji('🗑️')
      .setStyle(ButtonStyle.Secondary)
  );
  return [row1, row2];
}

export function buildRunningCountdownEmbed(row: LiveCountdownRow, finished = false): EmbedBuilder {
  const parts = formatCountdownParts(row.target_iso);
  const sourceText = row.source_url
    ? `[${row.source_label || row.source_url}](${row.source_url})`
    : row.source_label || 'توقيت مباشر';

  if (finished || parts.totalMs <= 0) {
    return new EmbedBuilder()
      .setColor(0x10b981)
      .setTitle(`🎉 اكتمل العدّاد: ${row.title}`)
      .setDescription(
        [
          `✅ وصل العدّاد إلى النهاية الآن! (<t:${parts.unixSec}:F>)`,
          `🌐 **المصدر:** ${sourceText}`,
          `📌 **الإجراء المنفّذ:** ${describeNotifyMode(row.notify_mode, row.custom_action_prompt)}`,
        ].join('\n')
      )
      .setTimestamp();
  }

  return new EmbedBuilder()
    .setColor(0x06b6d4)
    .setTitle(`⏳ عدّاد مباشر: ${row.title}`)
    .setDescription(
      [
        buildBreakdownDisplay(parts),
        `🕒 **العد النسبي الحي:** <t:${parts.unixSec}:R>`,
        `📅 **تاريخ الوصول:** <t:${parts.unixSec}:F>`,
        `🌐 **المصدر:** ${sourceText}`,
        `🔔 **عند الانتهاء:** ${describeNotifyMode(row.notify_mode, row.custom_action_prompt)}`,
      ].join('\n\n')
    )
    .addFields(
      { name: 'الأشهر', value: `**${parts.months}**`, inline: true },
      { name: 'الأيام', value: `**${parts.days}**`, inline: true },
      { name: 'الساعات', value: `**${pad2(parts.hours)}**`, inline: true },
      { name: 'الدقائق', value: `**${pad2(parts.minutes)}**`, inline: true },
      { name: 'الثواني', value: `**${pad2(parts.seconds)}**`, inline: true },
      { name: 'بواسطة', value: `<@${row.owner_id}>`, inline: true }
    )
    .setFooter({ text: `تحديث تلقائي مستمر • ${row.id}` })
    .setTimestamp();
}

export function buildRunningCountdownRows(id: string): ActionRowBuilder<ButtonBuilder>[] {
  return [
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(`tiro_cd_stop:${id}`)
        .setLabel('إيقاف العدّاد')
        .setEmoji('⛔')
        .setStyle(ButtonStyle.Secondary)
    ),
  ];
}

// ── Live Web Date/Time Resolver ──────────────────────────────────────────────

async function fetchAladhanGregorianDate(hijriDay: number, hijriMonth: number, hijriYear: number): Promise<string | null> {
  try {
    const dd = String(hijriDay).padStart(2, '0');
    const mm = String(hijriMonth).padStart(2, '0');
    const res = await fetch(`https://api.aladhan.com/v1/hToG/${dd}-${mm}-${hijriYear}`, {
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      data?: { gregorian?: { date?: string } };
    };
    const raw = data?.data?.gregorian?.date; // DD-MM-YYYY
    if (!raw) return null;
    const m = raw.match(/^(\d{2})-(\d{2})-(\d{4})$/);
    if (!m) return null;
    return `${m[3]}-${m[2]}-${m[1]}`;
  } catch {
    return null;
  }
}

async function fetchLiveHijriToday(): Promise<{ day: number; month: number; year: number } | null> {
  try {
    const now = new Date();
    const dd = String(now.getUTCDate()).padStart(2, '0');
    const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
    const yyyy = now.getUTCFullYear();
    const res = await fetch(`https://api.aladhan.com/v1/gToH/${dd}-${mm}-${yyyy}`, {
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      data?: { hijri?: { day?: string; month?: { number?: number }; year?: string } };
    };
    const day = Number(data?.data?.hijri?.day || 0);
    const month = Number(data?.data?.hijri?.month?.number || 0);
    const year = Number(data?.data?.hijri?.year || 0);
    if (!day || !month || !year) return null;
    return { day, month, year };
  } catch {
    return null;
  }
}

async function probeTimeAndDateIslamicPage(slug: string): Promise<{ isoDate?: string; url: string } | null> {
  const url = `https://www.timeanddate.com/holidays/muslim/${slug}`;
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; STARVICE-Countdown/1.0)' },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return null;
    const html = await res.text();
    const nowMs = Date.now();
    // Look for upcoming ISO or Month Day, Year strings in page body
    const isoMatches = Array.from(html.matchAll(/\b(20\d{2}-\d{2}-\d{2})\b/g)).map((m) => m[1]);
    for (const iso of isoMatches) {
      const ts = Date.parse(`${iso}T00:00:00+03:00`);
      if (Number.isFinite(ts) && ts > nowMs) {
        return { isoDate: iso, url };
      }
    }
    const textMatches = Array.from(
      html.matchAll(/\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},?\s+(20\d{2})\b/gi)
    );
    for (const m of textMatches) {
      const parsed = new Date(m[0]);
      if (Number.isFinite(parsed.getTime()) && parsed.getTime() > nowMs) {
        const y = parsed.getUTCFullYear();
        const mo = String(parsed.getUTCMonth() + 1).padStart(2, '0');
        const d = String(parsed.getUTCDate()).padStart(2, '0');
        return { isoDate: `${y}-${mo}-${d}`, url };
      }
    }
    return null;
  } catch {
    return null;
  }
}

async function extractTargetFromCustomUrl(rawUrl: string): Promise<{ targetIso?: string; title?: string } | null> {
  try {
    const res = await fetch(rawUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; STARVICE-Countdown/1.0)' },
      signal: AbortSignal.timeout(5500),
    });
    if (!res.ok) return null;
    const html = await res.text();
    const titleMatch = html.match(/<title[^>]*>([^<]{2,120})<\/title>/i);
    const pageTitle = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : undefined;

    const now = Date.now();
    // 1. Check full ISO timestamps in HTML/JS data attributes
    const fullIso = Array.from(
      html.matchAll(/\b(20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:?\d{2})?)\b/g)
    );
    for (const m of fullIso) {
      const ts = Date.parse(m[1]);
      if (Number.isFinite(ts) && ts > now + 5000) {
        return { targetIso: new Date(ts).toISOString(), title: pageTitle };
      }
    }
    // 2. Check date strings
    const dateOnly = Array.from(html.matchAll(/\b(20\d{2}-\d{2}-\d{2})\b/g));
    for (const m of dateOnly) {
      const ts = Date.parse(`${m[1]}T00:00:00Z`);
      if (Number.isFinite(ts) && ts > now + 5000) {
        return { targetIso: new Date(ts).toISOString(), title: pageTitle };
      }
    }
    return null;
  } catch {
    return null;
  }
}

function parseArabicRelativeDurationMs(text: string): number | null {
  const lower = text.trim();
  // Match combinations like "شهرين و 5 أيام" or "10 دقائق" or "30 ثانية" or "2h 30m"
  let totalMs = 0;
  let matched = false;

  const patterns: Array<{ re: RegExp; unitMs: number }> = [
    { re: /(\d+(?:\.\d+)?)\s*(?:سنة|سنوات|عام|أعوام|years?|yrs?|y\b)/gi, unitMs: 365 * 86_400_000 },
    { re: /(\d+(?:\.\d+)?)\s*(?:شهر|أشهر|شهور|months?|mo\b)/gi, unitMs: 30 * 86_400_000 },
    { re: /(\d+(?:\.\d+)?)\s*(?:أسبوع|أسابيع|weeks?|wks?|w\b)/gi, unitMs: 7 * 86_400_000 },
    { re: /(\d+(?:\.\d+)?)\s*(?:يوم|أيام|ايام|days?|d\b)/gi, unitMs: 86_400_000 },
    { re: /(\d+(?:\.\d+)?)\s*(?:ساعة|ساعات|ساعه|hours?|hrs?|h\b)/gi, unitMs: 3_600_000 },
    { re: /(\d+(?:\.\d+)?)\s*(?:دقيقة|دقائق|دقيقه|minutes?|mins?|m\b)/gi, unitMs: 60_000 },
    { re: /(\d+(?:\.\d+)?)\s*(?:ثانية|ثواني|ثانيه|seconds?|secs?|s\b)/gi, unitMs: 1000 },
  ];

  for (const { re, unitMs } of patterns) {
    for (const m of lower.matchAll(re)) {
      const val = Number(m[1]);
      if (Number.isFinite(val) && val > 0) {
        totalMs += val * unitMs;
        matched = true;
      }
    }
  }

  // Dual Arabic forms without numbers
  if (/(?:شهرين|شهران)/.test(lower)) {
    totalMs += 60 * 86_400_000;
    matched = true;
  } else if (/(?:بعد\s+شهر|لمدة\s+شهر)/.test(lower) && !/\d+\s*(?:شهر|أشهر)/.test(lower)) {
    totalMs += 30 * 86_400_000;
    matched = true;
  }
  if (/(?:يومين|يومان)/.test(lower)) {
    totalMs += 2 * 86_400_000;
    matched = true;
  }
  if (/(?:ساعتين|ساعتان)/.test(lower)) {
    totalMs += 2 * 3_600_000;
    matched = true;
  } else if (/(?:بعد\s+ساعة|لمدة\s+ساعة)/.test(lower) && !/\d+\s*(?:ساعة|ساعات)/.test(lower)) {
    totalMs += 3_600_000;
    matched = true;
  }
  if (/(?:دقيقتين|دقيقتان)/.test(lower)) {
    totalMs += 2 * 60_000;
    matched = true;
  } else if (/(?:بعد\s+دقيقة|لمدة\s+دقيقة)/.test(lower) && !/\d+\s*(?:دقيقة|دقائق)/.test(lower)) {
    totalMs += 60_000;
    matched = true;
  }
  if (/(?:نصف\s*ساعة|نص\s*ساعة)/.test(lower)) {
    totalMs += 30 * 60_000;
    matched = true;
  }

  return matched && totalMs >= 3000 ? totalMs : null;
}

export async function resolveCountdownTarget(input: {
  title?: string;
  targetText?: string;
  sourceUrl?: string;
}): Promise<{
  ok: boolean;
  title: string;
  targetIso: string;
  sourceUrl: string;
  sourceLabel: string;
  error?: string;
}> {
  const combined = `${input.title || ''} ${input.targetText || ''}`.trim();
  const explicitUrl = (input.sourceUrl || '').trim() || combined.match(/https?:\/\/\S+/i)?.[0] || '';

  // 1. User supplied a specific URL -> fetch & extract live target date
  if (explicitUrl) {
    const parsedFromUrl = await extractTargetFromCustomUrl(explicitUrl);
    if (parsedFromUrl?.targetIso) {
      let host = explicitUrl;
      try {
        host = new URL(explicitUrl).hostname;
      } catch {
        // keep url
      }
      return {
        ok: true,
        title: (input.title || parsedFromUrl.title || `عدّاد ${host}`).slice(0, 120),
        targetIso: parsedFromUrl.targetIso,
        sourceUrl: explicitUrl,
        sourceLabel: host,
      };
    }
  }

  // 2. Islamic events: Ramadan, Eid al-Fitr, Eid al-Adha, Ashura, Hijri New Year (LIVE WEB API + Um al-Qura)
  const islamicMatch =
    /(?:رمضان|ramadan)/i.test(combined)
      ? { key: 'ramadan' as const, hDay: 1, hMonth: 9, title: 'شهر رمضان المبارك', slug: 'ramadan-begins' }
      : /(?:عيد\s*الفطر|eid\s*al-?fitr|الفطر)/i.test(combined)
        ? { key: 'fitr' as const, hDay: 1, hMonth: 10, title: 'عيد الفطر المبارك', slug: 'eid-al-fitr' }
        : /(?:عيد\s*الأضحى|عيد\s*الاضحى|eid\s*al-?adha|الأضحى|الاضحى)/i.test(combined)
          ? { key: 'adha' as const, hDay: 10, hMonth: 12, title: 'عيد الأضحى المبارك', slug: 'eid-al-adha' }
          : /(?:عاشوراء|ashura)/i.test(combined)
            ? { key: 'ashura' as const, hDay: 10, hMonth: 1, title: 'يوم عاشوراء', slug: 'ashura' }
            : /(?:رأس\s*السنة\s*الهجرية|السنة\s*الهجرية|hijri\s*new\s*year)/i.test(combined)
              ? { key: 'hijri_ny' as const, hDay: 1, hMonth: 1, title: 'رأس السنة الهجرية', slug: 'muharram-new-year' }
              : null;

  if (islamicMatch) {
    const liveHijri = await fetchLiveHijriToday();
    let webGregDate: string | null = null;
    let sourceUrl = `https://www.timeanddate.com/holidays/muslim/${islamicMatch.slug}`;
    let sourceLabel = 'موقع التقويم الإسلامي (timeanddate + AlAdhan Live)';

    // Try live web page timeanddate first + AlAdhan cross-check
    const [tadRes, aladhanDate] = await Promise.all([
      probeTimeAndDateIslamicPage(islamicMatch.slug),
      (async () => {
        if (!liveHijri) return null;
        const passed =
          liveHijri.month > islamicMatch.hMonth ||
          (liveHijri.month === islamicMatch.hMonth && liveHijri.day >= islamicMatch.hDay);
        const targetHYear = passed ? liveHijri.year + 1 : liveHijri.year;
        return await fetchAladhanGregorianDate(islamicMatch.hDay, islamicMatch.hMonth, targetHYear);
      })(),
    ]);

    if (tadRes?.isoDate) {
      webGregDate = tadRes.isoDate;
      sourceUrl = tadRes.url;
      sourceLabel = 'timeanddate.com (موقع العد التنازلي المباشر)';
    } else if (aladhanDate) {
      webGregDate = aladhanDate;
      sourceUrl = 'https://aladhan.com/hijri-gregorian-calendar';
      sourceLabel = 'AlAdhan Live Hijri Calendar';
    } else {
      const localIslamic = getIslamicEventsCountdown();
      if (islamicMatch.key === 'ramadan') webGregDate = localIslamic.ramadan.expectedDate;
      else if (islamicMatch.key === 'fitr') webGregDate = localIslamic.eidAlFitr.expectedDate;
      else if (islamicMatch.key === 'adha') webGregDate = localIslamic.eidAlAdha.expectedDate;
    }

    if (webGregDate) {
      const targetIso = new Date(`${webGregDate}T00:00:00+03:00`).toISOString();
      return {
        ok: true,
        title: input.title && input.title.trim().length > 2 ? input.title.trim() : islamicMatch.title,
        targetIso,
        sourceUrl,
        sourceLabel,
      };
    }
  }

  // 3. Gregorian New Year / Christmas / Summer
  if (/(?:رأس\s*السنة\s*الميلادية|رأس\s*السنة|السنة\s*الجديدة|new\s*year)/i.test(combined)) {
    const nextYear = new Date().getUTCFullYear() + 1;
    return {
      ok: true,
      title: input.title?.trim() || `رأس السنة ${nextYear}`,
      targetIso: new Date(`${nextYear}-01-01T00:00:00+01:00`).toISOString(),
      sourceUrl: 'https://www.timeanddate.com/counters/newyear.html',
      sourceLabel: 'timeanddate.com',
    };
  }

  // 4. Relative duration ("بعد 10 دقائق", "3 أشهر", "45 ثانية")
  const relMs = parseArabicRelativeDurationMs(combined);
  if (relMs !== null) {
    const cleanTitle = (input.title || '')
      .replace(/(?:سويلي|اعمل|اعطني|ابدأ|عدّاد|عداد|عد تنازلي|لـ|بعد|لمدة)/gi, '')
      .trim();
    return {
      ok: true,
      title: cleanTitle || (input.targetText || 'عدّاد مؤقت').slice(0, 80),
      targetIso: new Date(Date.now() + relMs).toISOString(),
      sourceUrl: '',
      sourceLabel: 'مؤقت مباشر بدقة الثواني',
    };
  }

  // 5. Explicit YYYY-MM-DD / clock date
  const isoDateMatch = combined.match(/\b(20\d{2}-\d{1,2}-\d{1,2})(?:[T\s](\d{1,2}:\d{2}(?::\d{2})?))?\b/);
  if (isoDateMatch) {
    const [, datePart, timePart] = isoDateMatch;
    const [y, m, d] = datePart.split('-').map((x) => x.padStart(2, '0'));
    const hhmm = timePart ? (timePart.length === 5 ? `${timePart}:00` : timePart) : '00:00:00';
    const ts = Date.parse(`${y}-${m}-${d}T${hhmm}+01:00`);
    if (Number.isFinite(ts) && ts > Date.now() + 2000) {
      return {
        ok: true,
        title: (input.title || `عدّاد ${y}-${m}-${d}`).slice(0, 100),
        targetIso: new Date(ts).toISOString(),
        sourceUrl: '',
        sourceLabel: 'تاريخ محدد من المستخدم',
      };
    }
  }

  // 6. Explicit ISO date passed by AI tool caller in targetText (after AI used web_search)
  const parsedRaw = Date.parse((input.targetText || '').trim());
  if (Number.isFinite(parsedRaw) && parsedRaw > Date.now() + 2000) {
    return {
      ok: true,
      title: (input.title || 'عدّاد مباشر').slice(0, 100),
      targetIso: new Date(parsedRaw).toISOString(),
      sourceUrl: explicitUrl,
      sourceLabel: explicitUrl ? 'مصدر ويب موثق' : 'موعد محدد',
    };
  }

  return {
    ok: false,
    title: input.title || 'عدّاد',
    targetIso: '',
    sourceUrl: '',
    sourceLabel: '',
    error: 'لم أتمكن من تحديد تاريخ أو مدة صالحة للعدّاد في المستقبل. اذكر الحدث أو التاريخ أو المدة (مثلاً: شهر رمضان، بعد 30 دقيقة، أو 2027-01-01).',
  };
}

// ── Create & Configure Countdowns ────────────────────────────────────────────

export function createAwaitingCountdown(input: {
  guildId: string;
  channelId: string;
  ownerId: string;
  ownerUsername: string;
  title: string;
  targetIso: string;
  sourceUrl: string;
  sourceLabel: string;
}): LiveCountdownRow {
  const id = makeCountdownId();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO tiro_live_countdowns
      (id, guild_id, channel_id, message_id, owner_id, owner_username, title, source_url, source_label, target_iso, status, notify_mode, custom_action_prompt, last_edit_at, created_at, updated_at, completed_at)
     VALUES (?, ?, ?, '', ?, ?, ?, ?, ?, ?, 'awaiting_choice', 'none', '', 0, ?, ?, '')`
  ).run(
    id,
    input.guildId,
    input.channelId,
    input.ownerId,
    input.ownerUsername,
    input.title,
    input.sourceUrl,
    input.sourceLabel,
    input.targetIso,
    now,
    now
  );
  return getCountdownById(id)!;
}

export function attachCountdownMessageId(id: string, messageId: string): void {
  db.prepare('UPDATE tiro_live_countdowns SET message_id = ?, updated_at = ? WHERE id = ?').run(
    messageId,
    new Date().toISOString(),
    id
  );
}

export function attachLatestUnboundCountdownMessageId(
  channelId: string,
  ownerId: string,
  messageId: string
): void {
  if (!channelId || !ownerId || !messageId) return;
  const row = db
    .prepare(
      `SELECT id FROM tiro_live_countdowns
       WHERE channel_id = ? AND owner_id = ? AND message_id = '' AND status IN ('awaiting_choice', 'running')
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(channelId, ownerId) as { id: string } | undefined;
  if (row?.id) {
    attachCountdownMessageId(row.id, messageId);
  }
}

export function activateCountdownChoice(
  id: string,
  notifyMode: CountdownNotifyMode,
  customActionPrompt = ''
): LiveCountdownRow | null {
  const row = getCountdownById(id);
  if (!row || row.status === 'cancelled' || row.status === 'completed') return null;
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE tiro_live_countdowns
     SET status = 'running', notify_mode = ?, custom_action_prompt = ?, last_edit_at = ?, updated_at = ?
     WHERE id = ?`
  ).run(notifyMode, customActionPrompt.trim(), Date.now(), now, id);
  return getCountdownById(id);
}

export function stopCountdownById(id: string): boolean {
  const res = db
    .prepare(
      `UPDATE tiro_live_countdowns SET status = 'cancelled', updated_at = ? WHERE id = ? AND status IN ('awaiting_choice', 'running')`
    )
    .run(new Date().toISOString(), id);
  return res.changes > 0;
}

export function parseCountdownChoiceFromText(text: string): {
  matched: boolean;
  notifyMode?: CountdownNotifyMode;
  customActionPrompt?: string;
} {
  const clean = (text || '').trim();
  if (!clean || clean.length > 260) return { matched: false };

  if (/(?:منشن\s*الكل|everyone|@everyone|منشن\s*للجميع|منشنهم\s*كلهم)/i.test(clean)) {
    return { matched: true, notifyMode: 'everyone' };
  }
  if (/(?:خاص|فلخاص|في\s*الخاص|نبهني|ذكرني|نعم|اي|ايه|أيوة|موافق|يب|yes|dm)/i.test(clean) && !/(?:منشني\s*هنا|بالروم|لا|بدون|عد فقط|أمر|سوي)/i.test(clean)) {
    return { matched: true, notifyMode: 'dm' };
  }
  if (/(?:منشني|منشنني|هنا\s*في\s*الروم|في\s*الشات|في\s*القناة)/i.test(clean)) {
    return { matched: true, notifyMode: 'channel_ping' };
  }
  if (/^(?:لا|لأ|no|بدون\s*تنبيه|عد\s*فقط|بدون\s*شي|لا\s*تنبهني|ما\s*ابغا)/i.test(clean)) {
    return { matched: true, notifyMode: 'none' };
  }
  if (/(?:إذا\s*انتهى|اذا\s*انتهى|لما\s*ينتهي|عند\s*الانتهاء|سوي\s*لي|نفذ|شغل|ارسل|افتح)/i.test(clean)) {
    return { matched: true, notifyMode: 'custom_action', customActionPrompt: clean };
  }
  return { matched: false };
}

function canUserControlCountdown(row: LiveCountdownRow, userId: string, username: string, memberPerms?: Readonly<{ has: (bit: bigint) => boolean }> | null): boolean {
  if (row.owner_id === userId) return true;
  if (isCallerBotMaster(userId, username)) return true;
  if (memberPerms?.has(PermissionFlagsBits.Administrator) || memberPerms?.has(PermissionFlagsBits.ManageGuild)) {
    return true;
  }
  return false;
}

// ── Discord Button & Modal Interaction Handlers ──────────────────────────────

export async function handleCountdownButtonInteraction(interaction: ButtonInteraction): Promise<boolean> {
  const idStr = interaction.customId;
  if (!idStr.startsWith('tiro_cd_choice:') && !idStr.startsWith('tiro_cd_stop:')) {
    return false;
  }

  const parts = idStr.split(':');
  const countdownId = parts[1] || '';
  const row = getCountdownById(countdownId);
  if (!row) {
    await interaction.reply({ content: '⚠️ هذا العدّاد غير موجود أو انتهى.', ephemeral: true }).catch(() => {});
    return true;
  }

  const perms =
    interaction.member && typeof interaction.member.permissions !== 'string'
      ? interaction.member.permissions
      : null;
  if (!canUserControlCountdown(row, interaction.user.id, interaction.user.username, perms)) {
    await interaction
      .reply({
        content: `⚠️ هذا العدّاد خاص بالعضو <@${row.owner_id}> فقط.`,
        ephemeral: true,
        allowedMentions: { parse: [] },
      })
      .catch(() => {});
    return true;
  }

  if (idStr.startsWith('tiro_cd_stop:')) {
    stopCountdownById(row.id);
    const stoppedEmbed = new EmbedBuilder()
      .setColor(0x64748b)
      .setTitle(`🛑 تم إيقاف/إلغاء العدّاد: ${row.title}`)
      .setDescription('تم إيقاف هذا العدّاد التنازلي بناءً على طلبك.')
      .setTimestamp();
    await interaction.update({ embeds: [stoppedEmbed], components: [] }).catch(() => {});
    return true;
  }

  const mode = (parts[2] || 'none') as CountdownNotifyMode;
  if (mode === 'custom_action') {
    const modal = new ModalBuilder()
      .setCustomId(`tiro_cd_modal:${row.id}`)
      .setTitle('إجراء عند انتهاء العدّاد');
    const actionInput = new TextInputBuilder()
      .setCustomId('action_prompt')
      .setLabel('وش تبغى تيرو يسوي لما يخلص العدّاد؟')
      .setPlaceholder('مثال: أرسل تهنئة رمضان @everyone في #عام وافتح روم صوتي')
      .setStyle(TextInputStyle.Paragraph)
      .setRequired(true)
      .setMaxLength(350);
    modal.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(actionInput));
    await interaction.showModal(modal).catch(() => {});
    return true;
  }

  const updated = activateCountdownChoice(row.id, mode);
  if (!updated) {
    await interaction.reply({ content: '⚠️ تعذر تشغيل العدّاد.', ephemeral: true }).catch(() => {});
    return true;
  }
  if (!updated.message_id && interaction.message?.id) {
    attachCountdownMessageId(updated.id, interaction.message.id);
  }
  await interaction
    .update({
      embeds: [buildRunningCountdownEmbed(updated)],
      components: buildRunningCountdownRows(updated.id),
    })
    .catch(() => {});
  return true;
}

export async function handleCountdownModalSubmit(interaction: ModalSubmitInteraction): Promise<boolean> {
  if (!interaction.customId.startsWith('tiro_cd_modal:')) return false;
  const countdownId = interaction.customId.split(':')[1] || '';
  const row = getCountdownById(countdownId);
  if (!row) {
    await interaction.reply({ content: '⚠️ هذا العدّاد غير موجود.', ephemeral: true }).catch(() => {});
    return true;
  }
  const prompt = interaction.fields.getTextInputValue('action_prompt').trim();
  const updated = activateCountdownChoice(row.id, 'custom_action', prompt);
  if (!updated) {
    await interaction.reply({ content: '⚠️ تعذر تفعيل الإجراء.', ephemeral: true }).catch(() => {});
    return true;
  }

  // Try editing original countdown message directly, and confirm ephemerally
  let edited = false;
  if (updated.channel_id && updated.message_id) {
    try {
      const ch =
        interaction.client.channels.cache.get(updated.channel_id) ??
        (await interaction.client.channels.fetch(updated.channel_id).catch(() => null));
      if (ch && ch.isTextBased() && 'messages' in ch) {
        const msg = await ch.messages.fetch(updated.message_id).catch(() => null);
        if (msg) {
          await msg.edit({
            embeds: [buildRunningCountdownEmbed(updated)],
            components: buildRunningCountdownRows(updated.id),
          });
          edited = true;
        }
      }
    } catch {
      edited = false;
    }
  }

  if (!edited && interaction.channel && 'send' in interaction.channel && typeof interaction.channel.send === 'function') {
    const sent = await interaction.channel
      .send({
        embeds: [buildRunningCountdownEmbed(updated)],
        components: buildRunningCountdownRows(updated.id),
      })
      .catch(() => null);
    if (sent) {
      attachCountdownMessageId(updated.id, sent.id);
    }
  }

  await interaction
    .reply({
      content: `⚡ تم بدء العدّاد! أول ما ينتهي بنفّذ: **"${prompt.slice(0, 120)}"**`,
      ephemeral: true,
    })
    .catch(() => {});
  return true;
}

// ── Live Ticking Scheduler Loop ──────────────────────────────────────────────

let countdownLoopStarted = false;
let countdownTickBusy = false;

function getRequiredEditIntervalMs(remainingMs: number): number {
  if (remainingMs <= 60_000) return 10_000;
  if (remainingMs <= 10 * 60_000) return 15_000;
  if (remainingMs <= 3 * 3_600_000) return 30_000;
  return 60_000;
}

async function finishCountdownAndTriggerAction(client: Client, row: LiveCountdownRow): Promise<void> {
  const nowIso = new Date().toISOString();
  db.prepare(
    `UPDATE tiro_live_countdowns SET status = 'completed', completed_at = ?, updated_at = ? WHERE id = ?`
  ).run(nowIso, nowIso, row.id);

  const ch =
    client.channels.cache.get(row.channel_id) ??
    (await client.channels.fetch(row.channel_id).catch(() => null));

  if (row.message_id && ch && ch.isTextBased() && 'messages' in ch) {
    const msg = await ch.messages.fetch(row.message_id).catch(() => null);
    if (msg) {
      await msg
        .edit({
          embeds: [buildRunningCountdownEmbed(row, true)],
          components: [],
        })
        .catch(() => {});
    }
  }

  const finishBanner = `🎉 **انتهى العد التنازلي: ${row.title}!**`;

  if (row.notify_mode === 'dm') {
    try {
      const user = await client.users.fetch(row.owner_id);
      await user.send({
        content: `⏰ ${finishBanner}\nلقد حان الموعد الآن!`,
      });
    } catch {
      if (ch && ch.isTextBased() && 'send' in ch && typeof ch.send === 'function') {
        await ch
          .send({
            content: `<@${row.owner_id}> ${finishBanner} (تعذر إرسال رسالة في الخاص فأرسلت التنبيه هنا)`,
            allowedMentions: { users: [row.owner_id] },
          })
          .catch(() => {});
      }
    }
  } else if (row.notify_mode === 'everyone') {
    if (ch && ch.isTextBased() && 'send' in ch && typeof ch.send === 'function') {
      await ch
        .send({
          content: `@everyone ${finishBanner}`,
          allowedMentions: { parse: ['everyone'] },
        })
        .catch(() => {});
    }
  } else if (row.notify_mode === 'channel_ping') {
    if (ch && ch.isTextBased() && 'send' in ch && typeof ch.send === 'function') {
      await ch
        .send({
          content: `<@${row.owner_id}> ${finishBanner}`,
          allowedMentions: { users: [row.owner_id] },
        })
        .catch(() => {});
    }
  } else if (row.notify_mode === 'custom_action') {
    if (customActionRunner && row.custom_action_prompt) {
      try {
        await customActionRunner({ client, row });
      } catch (err) {
        console.warn('[STAR VICE Countdown Action] Error:', err instanceof Error ? err.message : err);
      }
    } else if (ch && ch.isTextBased() && 'send' in ch && typeof ch.send === 'function') {
      await ch
        .send({
          content: `<@${row.owner_id}> ${finishBanner}\n⚡ **الإجراء المطلوب:** ${row.custom_action_prompt}`,
          allowedMentions: { users: [row.owner_id] },
        })
        .catch(() => {});
    }
  }
}

export function startCountdownLoop(client: Client): void {
  if (countdownLoopStarted) return;
  countdownLoopStarted = true;

  setInterval(async () => {
    if (countdownTickBusy || !client.isReady()) return;
    countdownTickBusy = true;
    try {
      const nowMs = Date.now();
      const running = db
        .prepare(`SELECT * FROM tiro_live_countdowns WHERE status = 'running' LIMIT 25`)
        .all() as LiveCountdownRow[];

      for (const row of running) {
        const targetMs = Date.parse(row.target_iso);
        if (!Number.isFinite(targetMs)) continue;
        const remaining = targetMs - nowMs;

        if (remaining <= 0) {
          await finishCountdownAndTriggerAction(client, row);
          continue;
        }

        const interval = getRequiredEditIntervalMs(remaining);
        if (nowMs - (row.last_edit_at || 0) < interval) {
          continue;
        }

        if (!row.message_id) continue;
        try {
          const ch =
            client.channels.cache.get(row.channel_id) ??
            (await client.channels.fetch(row.channel_id).catch(() => null));
          if (!ch || !ch.isTextBased() || !('messages' in ch)) continue;
          const msg = await ch.messages.fetch(row.message_id).catch(() => null);
          if (!msg) {
            stopCountdownById(row.id);
            continue;
          }
          await msg.edit({
            embeds: [buildRunningCountdownEmbed(row)],
            components: buildRunningCountdownRows(row.id),
          });
          db.prepare('UPDATE tiro_live_countdowns SET last_edit_at = ?, updated_at = ? WHERE id = ?').run(
            nowMs,
            new Date().toISOString(),
            row.id
          );
        } catch {
          // non-fatal rate limit / transient Discord failure
        }
      }
    } finally {
      countdownTickBusy = false;
    }
  }, 5_000);
}
