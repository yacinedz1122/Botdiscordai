import {
  AudioPlayer,
  AudioPlayerStatus,
  EndBehaviorType,
  NoSubscriberBehavior,
  StreamType,
  VoiceConnection,
  VoiceConnectionStatus,
  createAudioPlayer,
  createAudioResource,
  entersState,
  getVoiceConnection,
  joinVoiceChannel,
} from '@discordjs/voice';
import { GoogleGenAI, Modality } from '@google/genai';
import { spawn, type ChildProcessByStdio } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import {
  PermissionFlagsBits,
  Routes,
  type Client,
  type Guild,
  type VoiceBasedChannel,
  type VoiceState,
} from 'discord.js';
import sodium from 'libsodium-wrappers';
import prism from 'prism-media';
import ytSearch from 'yt-search';
import { Ytdl, chooseFormat } from '@distube/ytdl-core';
import { db, getBotMasterInfo, getSetting, setSetting } from './db.ts';
import { getUserTiroVoice, normalizeTiroVoice, type TiroVoiceName } from './tiroSharedMemory.ts';
import { isVoiceSilenced, matchSilenceCommand } from './discordUpgrades.ts';

const FIXED_VOICE_SETTING_KEY = 'tiro_fixed_voice_name';

export function getFixedBotVoiceName(): TiroVoiceName {
  try {
    const saved = getSetting(FIXED_VOICE_SETTING_KEY);
    if (saved) return normalizeTiroVoice(saved);
    const masterId = getBotMasterInfo().discordId;
    const seeded = getUserTiroVoice(masterId);
    setSetting(FIXED_VOICE_SETTING_KEY, seeded);
    return seeded;
  } catch {
    return 'Zephyr';
  }
}

export function setFixedBotVoiceName(rawVoice: unknown): TiroVoiceName {
  const voice = normalizeTiroVoice(rawVoice);
  try {
    setSetting(FIXED_VOICE_SETTING_KEY, voice);
  } catch {
    // non-fatal
  }
  return voice;
}

db.exec(`
  CREATE TABLE IF NOT EXISTS voice_stay_channels (
    guild_id TEXT PRIMARY KEY,
    channel_id TEXT NOT NULL,
    self_mute INTEGER DEFAULT 0,
    updated_at TEXT DEFAULT (datetime('now'))
  );
`);

function savePersistentVoiceChannel(guildId: string, channelId: string, selfMute: boolean): void {
  try {
    db.prepare(
      `INSERT INTO voice_stay_channels (guild_id, channel_id, self_mute, updated_at)
       VALUES (?, ?, ?, datetime('now'))
       ON CONFLICT(guild_id) DO UPDATE SET
         channel_id = excluded.channel_id,
         self_mute = excluded.self_mute,
         updated_at = datetime('now')`
    ).run(guildId, channelId, selfMute ? 1 : 0);
  } catch {
    // non-fatal
  }
}

function clearPersistentVoiceChannel(guildId: string): void {
  try {
    db.prepare('DELETE FROM voice_stay_channels WHERE guild_id = ?').run(guildId);
  } catch {
    // non-fatal
  }
}

export async function restorePersistentVoiceChannels(client: Client): Promise<void> {
  try {
    const rows = db
      .prepare('SELECT guild_id, channel_id, self_mute FROM voice_stay_channels')
      .all() as Array<{ guild_id: string; channel_id: string; self_mute: number }>;
    for (const row of rows) {
      const guild =
        client.guilds.cache.get(row.guild_id) ??
        (await client.guilds.fetch(row.guild_id).catch(() => null));
      if (!guild) continue;
      const vc =
        guild.channels.cache.get(row.channel_id) ??
        (await guild.channels.fetch(row.channel_id).catch(() => null));
      if (!vc || !vc.isVoiceBased()) {
        clearPersistentVoiceChannel(row.guild_id);
        continue;
      }
      const res = await joinGuildVoiceChannel(guild, vc, Boolean(row.self_mute)).catch(() => null);
      if (res?.ok) {
        console.log(`[STAR VICE Voice] Auto-rejoined persistent voice channel "${vc.name}" in "${guild.name}".`);
      }
    }
  } catch (err) {
    console.warn('[STAR VICE Voice] Could not restore persistent voice channels:', err instanceof Error ? err.message : err);
  }
}

// Ensure libsodium is initialized early for Discord voice encryption
void sodium.ready.catch(() => {});

// Cached lazy v1beta Gemini Audio client (reuses HTTP keep-alive & reads GEMINI_API_KEY after dotenv loads)
let cachedAudioAi: GoogleGenAI | null = null;
let cachedAudioKey = '';
function getAudioAi(): GoogleGenAI {
  const key = process.env.GEMINI_API_KEY || '';
  if (!cachedAudioAi || cachedAudioKey !== key) {
    cachedAudioKey = key;
    cachedAudioAi = new GoogleGenAI({
      apiKey: key,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
        retryOptions: { attempts: 1 },
      },
    });
  }
  return cachedAudioAi;
}

// Standard 20ms silent Opus frame to keep UDP NAT & Discord voice socket alive
const OPUS_SILENCE_FRAME = Buffer.from([0xf8, 0xff, 0xfe]);

function primeVoiceUdp(session: GuildVoiceSession): void {
  let sent = 0;
  const sendBurst = () => {
    if (
      session.manualLeave ||
      session.connection.state.status !== VoiceConnectionStatus.Ready
    ) {
      return;
    }
    try {
      session.connection.playOpusPacket(OPUS_SILENCE_FRAME);
    } catch {
      // ignore transient UDP error
    }
    sent += 1;
    if (sent < 5) {
      setTimeout(sendBurst, 25);
    }
  };
  sendBurst();
}

export interface VoiceSpeechMeta {
  isPlayingAudio: boolean;
  speakerName?: string;
  queueAheadHint?: string;
}

export type VoiceSpeechCallback = (
  guild: Guild,
  userId: string,
  channelId: string,
  transcript: string,
  meta?: VoiceSpeechMeta
) => Promise<string | null>;

let voiceSpeechHandler: VoiceSpeechCallback | null = null;

export function registerVoiceSpeechHandler(cb: VoiceSpeechCallback): void {
  voiceSpeechHandler = cb;
}

export interface NowPlayingInfo {
  title: string;
  subtitle?: string;
  kind: 'quran' | 'music' | 'radio' | 'url';
  source: string;
  channelId: string;
  channelName: string;
  startedAt: string;
  paused: boolean;
}

interface QueuedTrack {
  url: string;
  title: string;
  subtitle?: string;
  kind: 'quran' | 'music' | 'radio' | 'url';
  source: string;
  seekSeconds?: number;
  startedAtMs?: number;
  retriedOnce?: boolean;
}

export interface QueuedVoiceTurn {
  userId: string;
  speakerName: string;
  transcript: string;
  startedWhilePlaying: boolean;
  queuedAt: number;
}

interface GuildVoiceSession {
  guild: Guild;
  connection: VoiceConnection;
  player: AudioPlayer;
  channelId: string;
  channelName: string;
  selfMute: boolean;
  ffmpeg: ChildProcessByStdio<null, Readable, Readable> | null;
  ttsFfmpeg: ChildProcessByStdio<any, Readable, Readable> | null;
  keepaliveTimer: NodeJS.Timeout | null;
  nowPlaying: NowPlayingInfo | null;
  activeTrack: QueuedTrack | null;
  queue: QueuedTrack[];
  manualStop: boolean;
  manualLeave: boolean;
  rejoinCount: number;
  lastRejoinAt: number;
  voiceChatEnabled: boolean;
  isListening: boolean;
  listeningStartedAt: number;
  activeCaptures: Map<string, number>;
  voiceTurnQueue: QueuedVoiceTurn[];
  isProcessingTurnQueue: boolean;
  isSpeakingTts: boolean;
  speakingTtsStartedAt: number;
  expectedTtsDurationMs?: number;
  ttsRunId: number;
}

const sessions = new Map<string, GuildVoiceSession>();

export function getActiveVoiceSessionsSummary(): Array<{
  guildId: string;
  guildName: string;
  channelId: string;
  channelName: string;
  nowPlaying: NowPlayingInfo | null;
  hasTrack: boolean;
}> {
  return Array.from(sessions.values()).map((s) => ({
    guildId: s.guild.id,
    guildName: s.guild.name,
    channelId: s.channelId,
    channelName: s.channelName,
    nowPlaying: s.nowPlaying,
    hasTrack: Boolean(s.activeTrack),
  }));
}

const RECITERS: Array<{
  id: string;
  nameAr: string;
  aliases: RegExp;
  baseUrl: string;
  everyAyahFolder: string;
}> = [
  {
    id: 'afs',
    nameAr: 'مشاري العفاسي',
    aliases: /(العفاسي|مشاري|afasy|alafasy|mishary)/i,
    baseUrl: 'https://cdn.mp3quran.net/audio/mishary-alafasy/r1',
    everyAyahFolder: 'Alafasy_128kbps',
  },
  {
    id: 'maher',
    nameAr: 'ماهر المعيقلي',
    aliases: /(ماهر|المعيقلي|maher|muaiqly)/i,
    baseUrl: 'https://cdn.mp3quran.net/audio/maher-muaiqly/r1',
    everyAyahFolder: 'MaherAlMuaiqly128kbps',
  },
  {
    id: 'yasser',
    nameAr: 'ياسر الدوسري',
    aliases: /(ياسر|الدوسري|yasser|dosari)/i,
    baseUrl: 'https://server11.mp3quran.net/yasser',
    everyAyahFolder: 'Yasser_Ad-Dussary_128kbps',
  },
  {
    id: 'sds',
    nameAr: 'عبدالرحمن السديس',
    aliases: /(السديس|سديس|sudais)/i,
    baseUrl: 'https://server11.mp3quran.net/sds',
    everyAyahFolder: 'Abdurrahmaan_As-Sudais_192kbps',
  },
  {
    id: 'basit',
    nameAr: 'عبدالباسط عبدالصمد',
    aliases: /(عبد\s*الباسط|الباسط|basit)/i,
    baseUrl: 'https://server7.mp3quran.net/basit',
    everyAyahFolder: 'Abdul_Basit_Murattal_192kbps',
  },
  {
    id: 's_gmd',
    nameAr: 'سعد الغامدي',
    aliases: /(الغامدي|سعد|ghamdi|saad)/i,
    baseUrl: 'https://server7.mp3quran.net/s_gmd',
    everyAyahFolder: 'Ghamadi_40kbps',
  },
];

function parseSpecificAyahRequest(query: string): { surah: number; ayah: number; label: string } | null {
  const norm = normalizeArabic(query);
  // Well-known named verses
  if (/(ايه|آيه|اية|آية)\s*(ال)?كرسي|ayat\s*al[\s-]*kursi/i.test(norm)) {
    return { surah: 2, ayah: 255, label: 'آية الكرسي (البقرة: 255)' };
  }
  if (/(ايه|آيه|اية|آية)\s*(ال)?نور/i.test(norm)) {
    return { surah: 24, ayah: 35, label: 'آية النور (النور: 35)' };
  }
  if (/(ايه|آيه|اية|آية)\s*(ال)?دين/i.test(norm)) {
    return { surah: 2, ayah: 282, label: 'آية الدَّين (البقرة: 282)' };
  }
  // Numeric shorthand e.g. "2:255"
  const colonMatch = norm.match(/\b(\d{1,3})\s*:\s*(\d{1,3})\b/);
  if (colonMatch) {
    const s = Number(colonMatch[1]);
    const a = Number(colonMatch[2]);
    if (s >= 1 && s <= 114 && a >= 1 && a <= 286) {
      return { surah: s, ayah: a, label: `سورة ${SURAHS[s - 1][0]} — آية ${a}` };
    }
  }
  // Arabic "سورة البقرة آية 255" or "آية 255 من سورة البقرة"
  const ayahMatch = norm.match(/(?:ايه|آيه|اية|آية|رقم|ayah|verse)\s*(\d{1,3})/i);
  if (ayahMatch) {
    const a = Number(ayahMatch[1]);
    if (a >= 1 && a <= 286) {
      const stripped = norm.replace(/(?:ايه|آيه|اية|آية|رقم|ayah|verse)\s*\d{1,3}/gi, ' ');
      const surah = findSurah(stripped);
      if (surah) {
        return { surah: surah.number, ayah: a, label: `سورة ${surah.nameAr} — آية ${a}` };
      }
    }
  }
  return null;
}

// Complete 114 Surah table: [arabicName, englishName]
const SURAHS: ReadonlyArray<readonly [string, string]> = [
  ['الفاتحة', 'al-fatihah'],
  ['البقرة', 'al-baqarah'],
  ['آل عمران', 'aal-imran'],
  ['النساء', 'an-nisa'],
  ['المائدة', 'al-maidah'],
  ['الأنعام', 'al-anam'],
  ['الأعراف', 'al-araf'],
  ['الأنفال', 'al-anfal'],
  ['التوبة', 'at-tawbah'],
  ['يونس', 'yunus'],
  ['هود', 'hud'],
  ['يوسف', 'yusuf'],
  ['الرعد', 'ar-rad'],
  ['إبراهيم', 'ibrahim'],
  ['الحجر', 'al-hijr'],
  ['النحل', 'an-nahl'],
  ['الإسراء', 'al-isra'],
  ['الكهف', 'al-kahf'],
  ['مريم', 'maryam'],
  ['طه', 'taha'],
  ['الأنبياء', 'al-anbiya'],
  ['الحج', 'al-hajj'],
  ['المؤمنون', 'al-muminun'],
  ['النور', 'an-nur'],
  ['الفرقان', 'al-furqan'],
  ['الشعراء', 'ash-shuara'],
  ['النمل', 'an-naml'],
  ['القصص', 'al-qasas'],
  ['العنكبوت', 'al-ankabut'],
  ['الروم', 'ar-rum'],
  ['لقمان', 'luqman'],
  ['السجدة', 'as-sajdah'],
  ['الأحزاب', 'al-ahzab'],
  ['سبأ', 'saba'],
  ['فاطر', 'fatir'],
  ['يس', 'yasin'],
  ['الصافات', 'as-saffat'],
  ['ص', 'sad'],
  ['الزمر', 'az-zumar'],
  ['غافر', 'ghafir'],
  ['فصلت', 'fussilat'],
  ['الشورى', 'ash-shura'],
  ['الزخرف', 'az-zukhruf'],
  ['الدخان', 'ad-dukhan'],
  ['الجاثية', 'al-jathiyah'],
  ['الأحقاف', 'al-ahqaf'],
  ['محمد', 'muhammad'],
  ['الفتح', 'al-fath'],
  ['الحجرات', 'al-hujurat'],
  ['ق', 'qaf'],
  ['الذاريات', 'adh-dhariyat'],
  ['الطور', 'at-tur'],
  ['النجم', 'an-najm'],
  ['القمر', 'al-qamar'],
  ['الرحمن', 'ar-rahman'],
  ['الواقعة', 'al-waqiah'],
  ['الحديد', 'al-hadid'],
  ['المجادلة', 'al-mujadilah'],
  ['الحشر', 'al-hashr'],
  ['الممتحنة', 'al-mumtahanah'],
  ['الصف', 'as-saff'],
  ['الجمعة', 'al-jumuah'],
  ['المنافقون', 'al-munafiqun'],
  ['التغابن', 'at-taghabun'],
  ['الطلاق', 'at-talaq'],
  ['التحريم', 'at-tahrim'],
  ['الملك', 'al-mulk'],
  ['القلم', 'al-qalam'],
  ['الحاقة', 'al-haqqah'],
  ['المعارج', 'al-maarij'],
  ['نوح', 'nuh'],
  ['الجن', 'al-jinn'],
  ['المزمل', 'al-muzzammil'],
  ['المدثر', 'al-muddaththir'],
  ['القيامة', 'al-qiyamah'],
  ['الإنسان', 'al-insan'],
  ['المرسلات', 'al-mursalat'],
  ['النبأ', 'an-naba'],
  ['النازعات', 'an-naziat'],
  ['عبس', 'abasa'],
  ['التكوير', 'at-takwir'],
  ['الانفطار', 'al-infitar'],
  ['المطففين', 'al-mutaffifin'],
  ['الانشقاق', 'al-inshiqaq'],
  ['البروج', 'al-buruj'],
  ['الطارق', 'at-tariq'],
  ['الأعلى', 'al-ala'],
  ['الغاشية', 'al-ghashiyah'],
  ['الفجر', 'al-fajr'],
  ['البلد', 'al-balad'],
  ['الشمس', 'ash-shams'],
  ['الليل', 'al-layl'],
  ['الضحى', 'ad-duha'],
  ['الشرح', 'ash-sharh'],
  ['التين', 'at-tin'],
  ['العلق', 'al-alaq'],
  ['القدر', 'al-qadr'],
  ['البينة', 'al-bayyinah'],
  ['الزلزلة', 'az-zalzalah'],
  ['العاديات', 'al-adiyat'],
  ['القارعة', 'al-qariah'],
  ['التكاثر', 'at-takathur'],
  ['العصر', 'al-asr'],
  ['الهمزة', 'al-humazah'],
  ['الفيل', 'al-fil'],
  ['قريش', 'quraysh'],
  ['الماعون', 'al-maun'],
  ['الكوثر', 'al-kawthar'],
  ['الكافرون', 'al-kafirun'],
  ['النصر', 'an-nasr'],
  ['المسد', 'al-masad'],
  ['الإخلاص', 'al-ikhlas'],
  ['الفلق', 'al-falaq'],
  ['الناس', 'an-nas'],
];

function normalizeArabic(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

function findSurah(query: string): { number: number; nameAr: string } | null {
  const norm = normalizeArabic(query);
  const numMatch = norm.match(/\b([1-9]|[1-9]\d|10\d|11[0-4])\b/);
  const cleaned = norm
    .replace(/(شغل|اسمعني|قران|القران|القرآن|الكريم|سوره|سورة|تلاوه|تلاوة|بصوت|الشيخ|القارئ|العفاسي|مشاري|ماهر|المعيقلي|ياسر|الدوسري|السديس|عبد\s*الباسط|الغامدي|سعد|play|quran|surah)/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned) {
    for (let i = 0; i < SURAHS.length; i++) {
      const [ar, en] = SURAHS[i];
      const arNorm = normalizeArabic(ar);
      const arNoAl = arNorm.replace(/^ال/, '');
      const cleanNoAl = cleaned.replace(/^ال/, '');
      const enClean = en.replace(/^al-|^an-|^ar-|^as-|^ash-|^at-|^az-|^ad-|^adh-/, '');
      if (
        cleaned === arNorm ||
        cleanNoAl === arNoAl ||
        cleaned === en ||
        cleaned === enClean
      ) {
        return { number: i + 1, nameAr: ar };
      }
    }
    for (let i = 0; i < SURAHS.length; i++) {
      const [ar, en] = SURAHS[i];
      const arNorm = normalizeArabic(ar);
      const arNoAl = arNorm.replace(/^ال/, '');
      if (
        (arNoAl.length >= 2 && cleaned.includes(arNoAl)) ||
        cleaned.includes(en.toLowerCase())
      ) {
        return { number: i + 1, nameAr: ar };
      }
    }
  }

  if (numMatch) {
    const n = Number(numMatch[1]);
    if (n >= 1 && n <= 114) return { number: n, nameAr: SURAHS[n - 1][0] };
  }
  return null;
}

function findReciter(query: string) {
  for (const r of RECITERS) {
    if (r.aliases.test(query)) return r;
  }
  return RECITERS[0];
}

function isQuranQuery(query: string, explicitKind?: string): boolean {
  if (explicitKind === 'quran') return true;
  if (explicitKind === 'music') return false;
  if (/(قر[آا]ن|سورة|سوره|تلاوة|تلاوه|آية|ايه|أية|العفاسي|المعيقلي|الدوسري|السديس|عبد\s*الباسط|الغامدي|quran|surah|recitation)/i.test(query)) {
    return true;
  }
  return false;
}

function killFfmpeg(session: GuildVoiceSession): void {
  if (session.ffmpeg) {
    try {
      session.ffmpeg.kill('SIGKILL');
    } catch {
      // ignore already exited
    }
    session.ffmpeg = null;
  }
  if (session.ttsFfmpeg) {
    try {
      session.ttsFfmpeg.kill('SIGKILL');
    } catch {
      // ignore
    }
    session.ttsFfmpeg = null;
  }
  if (session.activeTrack?.url && session.activeTrack.url.startsWith('/tmp/tiro_audio_')) {
    try {
      fs.unlinkSync(session.activeTrack.url);
    } catch {
      // ignore
    }
  }
}

function clearKeepalive(session: GuildVoiceSession): void {
  if (session.keepaliveTimer) {
    clearInterval(session.keepaliveTimer);
    session.keepaliveTimer = null;
  }
}

function startKeepalive(session: GuildVoiceSession): void {
  clearKeepalive(session);
  let inFlight = false;
  session.keepaliveTimer = setInterval(async () => {
    if (inFlight) return;
    inFlight = true;
    try {
      if (session.manualLeave) {
        clearKeepalive(session);
        return;
      }
      // Send silent Opus UDP keepalive packet whenever idle so Discord never drops idle connection
      if (
        session.connection.state.status === VoiceConnectionStatus.Ready &&
        session.player.state.status === AudioPlayerStatus.Idle
      ) {
        session.connection.playOpusPacket(OPUS_SILENCE_FRAME);
      }

      // Active watchdog: if connection drifted or bot dropped out without manualLeave, rejoin automatically
      const botInVc = session.guild.members.me?.voice.channelId;
      if (
        session.connection.state.status === VoiceConnectionStatus.Disconnected ||
        session.connection.state.status === VoiceConnectionStatus.Destroyed ||
        !botInVc
      ) {
        const targetVc =
          session.guild.channels.cache.get(session.channelId) ??
          (await session.guild.channels.fetch(session.channelId).catch(() => null));
        if (targetVc && targetVc.isVoiceBased()) {
          if (session.connection.state.status === VoiceConnectionStatus.Disconnected) {
            session.connection.rejoin({
              channelId: session.channelId,
              selfDeaf: false,
              selfMute: session.selfMute,
            });
          } else {
            const trackToResume = session.activeTrack
              ? {
                  ...session.activeTrack,
                  seekSeconds: getTrackElapsedSeconds(session.activeTrack),
                }
              : null;
            const joined = await joinGuildVoiceChannel(session.guild, targetVc, session.selfMute).catch(() => null);
            const nextSession = sessions.get(session.guild.id);
            if (joined?.ok && nextSession && trackToResume) {
              startTrackOnSession(nextSession, trackToResume);
            }
          }
        }
      }
    } catch {
      // ignore transient UDP keepalive error
    } finally {
      inFlight = false;
    }
  }, 15_000);
}

function getTrackElapsedSeconds(track: QueuedTrack | null): number {
  if (!track || track.kind === 'radio') return 0;
  const base = track.seekSeconds || 0;
  if (!track.startedAtMs) return base;
  return base + Math.max(0, Math.floor((Date.now() - track.startedAtMs) / 1000));
}

function cleanupSessionResources(session: GuildVoiceSession, destroyConn = true): void {
  session.manualLeave = true;
  session.voiceTurnQueue = [];
  session.activeCaptures.clear();
  clearKeepalive(session);
  killFfmpeg(session);
  try {
    session.player.stop(true);
  } catch {
    // ignore
  }
  if (destroyConn) {
    try {
      if (session.connection.state.status !== VoiceConnectionStatus.Destroyed) {
        session.connection.destroy();
      }
    } catch {
      // ignore
    }
  }
}

function buildWavBufferFromPcm(pcmData: Buffer, sampleRate = 48000, channels = 2, bits = 16): Buffer {
  const byteRate = (sampleRate * channels * bits) / 8;
  const blockAlign = (channels * bits) / 8;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcmData.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bits, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcmData.length, 40);
  return Buffer.concat([header, pcmData]);
}

function computeStereoPcmRms(chunk: Buffer): number {
  const sampleCount = Math.floor(chunk.length / 2);
  if (sampleCount === 0) return 0;
  let sumSq = 0;
  // Step by 4 samples (every 2nd stereo pair) for ultra-fast O(n/4) RMS
  let count = 0;
  for (let i = 0; i < sampleCount; i += 4) {
    const s = chunk.readInt16LE(i * 2);
    sumSq += s * s;
    count++;
  }
  return count > 0 ? Math.sqrt(sumSq / count) : 0;
}

/**
 * Downsample 48kHz stereo 16-bit PCM directly to 16kHz mono 16-bit PCM in pure JS.
 * Cuts WAV upload size by 6x (32 KB/s instead of 192 KB/s) for much faster STT latency.
 */
function downsample48kStereoTo16kMono(pcm48kStereo: Buffer): Buffer {
  const stereoFrames = Math.floor(pcm48kStereo.length / 4); // 1 frame = L(2B) + R(2B)
  const outFrames = Math.floor(stereoFrames / 3); // 48kHz / 3 = 16kHz
  const out = Buffer.allocUnsafe(outFrames * 2);
  for (let i = 0; i < outFrames; i++) {
    const base = i * 3 * 4;
    let sum = 0;
    for (let j = 0; j < 3; j++) {
      const o = base + j * 4;
      sum += pcm48kStereo.readInt16LE(o) + pcm48kStereo.readInt16LE(o + 2);
    }
    const avg = Math.max(-32768, Math.min(32767, Math.round(sum / 6)));
    out.writeInt16LE(avg, i * 2);
  }
  return out;
}

const NOISE_ONLY_REGEX =
  /^(\[?(music|noise|silence|static|inaudible|blank_audio|applause|cough|laughter|empty)\]?|.*the clip is silent.*|.*no speech.*|\d{1,2}:\d{2}(?::\d{2})?|[\s.,!?؟،—…-]+)$/i;

const sttModelCooldownUntil = new Map<string, { until: number; isQuota: boolean }>();

async function transcribeWithOpenAiWhisper(wavBuffer: Buffer): Promise<string | null> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9_500);
  try {
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(wavBuffer)], { type: 'audio/wav' }), 'voice.wav');
    form.append('model', 'whisper-1');
    const resp = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
      signal: controller.signal,
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as { text?: string };
    return (data.text || '').trim();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const STT_ACCURATE_PROMPT =
  'Transcribe ONLY the clear foreground human speech verbatim in Arabic (including Algerian, Gulf, Egyptian, Levantine dialects or Modern Standard Arabic) or English. Preserve Discord command names, Tiro/تيرو, song/surah/reciter names, and usernames accurately. Return empty string if silence, background music, breathing, or noise only.';

async function transcribeVoiceBuffer(wavBuffer: Buffer): Promise<{ text: string; modelUsed: string }> {
  const b64 = wavBuffer.toString('base64');
  const candidates: Array<{
    model: string;
    thinkingLevel: 'minimal' | 'low' | null;
    prompt: string;
  }> = [
    {
      model: 'gemini-3.5-transcribe',
      thinkingLevel: null,
      prompt: STT_ACCURATE_PROMPT,
    },
    {
      model: 'gemini-helium',
      thinkingLevel: 'minimal',
      prompt: STT_ACCURATE_PROMPT,
    },
    {
      model: 'gemini-3.5-flash-lite',
      thinkingLevel: 'minimal',
      prompt: STT_ACCURATE_PROMPT,
    },
    {
      model: 'gemini-3-flash-preview',
      thinkingLevel: 'minimal',
      prompt: STT_ACCURATE_PROMPT,
    },
    {
      model: 'gemini-4-hydrogen',
      thinkingLevel: 'low',
      prompt: STT_ACCURATE_PROMPT,
    },
  ];

  const now = Date.now();
  const activeCandidates = candidates.filter((c) => {
    const cd = sttModelCooldownUntil.get(c.model);
    return !cd || cd.until <= now;
  });

  // Never lock out every model on transient timeouts: if all cooled down without hard quota 429, retry the earliest-expiring non-quota model
  const runOrder =
    activeCandidates.length > 0
      ? activeCandidates
      : candidates
          .filter((c) => !sttModelCooldownUntil.get(c.model)?.isQuota)
          .sort(
            (a, b) =>
              (sttModelCooldownUntil.get(a.model)?.until ?? 0) -
              (sttModelCooldownUntil.get(b.model)?.until ?? 0)
          )
          .slice(0, 2);

  let lastErr: unknown = null;
  for (const c of runOrder) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error(`STT timeout after 12000ms (${c.model})`)), 12_000);
    try {
      const payload: Record<string, unknown> = {
        model: c.model,
        input: [
          {
            type: 'audio',
            data: b64,
            mime_type: 'audio/wav',
          },
          {
            type: 'text',
            text: c.prompt,
          },
        ],
        store: false,
      };
      if (c.thinkingLevel) {
        payload.generation_config = { thinking_level: c.thinkingLevel };
      }

      const transcription = (await getAudioAi().interactions.create(
        { ...payload, stream: false } as Parameters<ReturnType<typeof getAudioAi>['interactions']['create']>[0],
        { maxRetries: 0, timeout: 12_000, signal: controller.signal }
      )) as { output_text?: string };

      sttModelCooldownUntil.delete(c.model);
      const out = (transcription.output_text || '')
        .replace(/^["'`]+|["'`]+$/g, '')
        .trim();
      return { text: out, modelUsed: c.model };
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (/\b429\b|rate limit|quota|resource_exhausted/i.test(msg)) {
        const waitMs = parseRetryAfterMs(msg);
        sttModelCooldownUntil.set(c.model, { until: Date.now() + waitMs, isQuota: true });
        console.info(
          `[STAR VICE Voice STT] ${c.model} quota reached; cooling down ${Math.round(waitMs / 60000)}m and switching model.`
        );
      } else {
        sttModelCooldownUntil.set(c.model, { until: Date.now() + 15_000, isQuota: false });
        console.warn(`[STAR VICE Voice STT] ${c.model} failed:`, msg.slice(0, 140));
      }
    } finally {
      clearTimeout(timer);
    }
  }

  const whisperText = await transcribeWithOpenAiWhisper(wavBuffer);
  if (whisperText !== null) {
    return { text: whisperText, modelUsed: 'whisper-1' };
  }

  throw lastErr instanceof Error ? lastErr : new Error('All STT models temporarily unavailable.');
}

/**
 * Download and transcribe any Discord audio/voice/video attachment URL using FFmpeg + Gemini STT.
 * Supports .ogg, .mp3, .wav, .m4a, .opus, .aac, .flac, .mp4, .mov, .webm.
 */
export async function transcribeAudioFromUrl(
  mediaUrl: string,
  options?: { maxDurationSeconds?: number }
): Promise<{ ok: boolean; transcript?: string; modelUsed?: string; error?: string }> {
  if (!/^https?:\/\//i.test(mediaUrl)) {
    return { ok: false, error: 'رابط الملف الصوتي غير صالح.' };
  }
  const maxSecs = Math.max(5, Math.min(300, Math.floor(options?.maxDurationSeconds || 180)));
  const tempIn = path.join(
    '/tmp',
    `tiro_stt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.media`
  );
  try {
    const res = await fetch(mediaUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      },
      signal: AbortSignal.timeout(25_000),
    });
    if (!res.ok) {
      return { ok: false, error: `تعذر تحميل الملف الصوتي (HTTP ${res.status}).` };
    }
    const arr = await res.arrayBuffer();
    if (arr.byteLength < 100) {
      return { ok: false, error: 'الملف الصوتي فارغ أو صغير جداً.' };
    }
    if (arr.byteLength > 25 * 1024 * 1024) {
      return { ok: false, error: 'حجم الملف الصوتي يتجاوز الحد المسموح (25 ميجابايت).' };
    }
    fs.writeFileSync(tempIn, Buffer.from(arr));

    const pcm16k = await new Promise<Buffer>((resolve, reject) => {
      const ff = spawn(
        'ffmpeg',
        [
          '-hide_banner',
          '-loglevel', 'error',
          '-i', tempIn,
          '-t', String(maxSecs),
          '-vn',
          '-ac', '1',
          '-ar', '16000',
          '-f', 's16le',
          'pipe:1',
        ],
        { stdio: ['ignore', 'pipe', 'pipe'] }
      );
      const chunks: Buffer[] = [];
      let errStr = '';
      ff.stdout.on('data', (d: Buffer) => chunks.push(d));
      ff.stderr.on('data', (d: Buffer) => {
        errStr += d.toString();
      });
      ff.on('error', reject);
      ff.once('close', (code) => {
        if (chunks.length > 0) resolve(Buffer.concat(chunks));
        else reject(new Error(errStr.trim() || `FFmpeg exited with code ${code}`));
      });
    });

    if (pcm16k.length < 3_200) {
      return { ok: false, error: 'لم أجد مسار صوتي قابل للقراءة داخل الملف.' };
    }

    const wavBuffer = buildWavBufferFromPcm(pcm16k, 16000, 1, 16);
    const { text, modelUsed } = await transcribeVoiceBuffer(wavBuffer);
    if (!text || /^EMPTY$/i.test(text) || NOISE_ONLY_REGEX.test(text)) {
      return { ok: true, transcript: '', modelUsed };
    }
    return { ok: true, transcript: text.trim(), modelUsed };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'تعذر تحليل الملف الصوتي.',
    };
  } finally {
    try {
      if (fs.existsSync(tempIn)) fs.unlinkSync(tempIn);
    } catch {
      // ignore
    }
  }
}

export interface VoiceToneAnalysisResult {
  ok: boolean;
  transcript?: string;
  emotion?: string;
  toneSummary?: string;
  energyLevel?: string;
  speakingPace?: string;
  modelUsed?: string;
  error?: string;
}

/**
 * Listen to a Discord voice message / audio file and analyze BOTH verbatim speech AND vocal tone/emotion.
 */
export async function analyzeVoiceAudioFromUrl(
  mediaUrl: string,
  options?: { maxDurationSeconds?: number }
): Promise<VoiceToneAnalysisResult> {
  if (!/^https?:\/\//i.test(mediaUrl)) {
    return { ok: false, error: 'رابط الملف الصوتي غير صالح.' };
  }
  const maxSecs = Math.max(5, Math.min(240, Math.floor(options?.maxDurationSeconds || 120)));
  const tempIn = path.join(
    '/tmp',
    `tiro_tone_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.media`
  );
  try {
    const res = await fetch(mediaUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      },
      signal: AbortSignal.timeout(25_000),
    });
    if (!res.ok) return { ok: false, error: `تعذر تحميل الرسالة الصوتية (HTTP ${res.status}).` };
    const arr = await res.arrayBuffer();
    if (arr.byteLength < 100 || arr.byteLength > 25 * 1024 * 1024) {
      return { ok: false, error: 'حجم الملف الصوتي غير صالح.' };
    }
    fs.writeFileSync(tempIn, Buffer.from(arr));

    const pcm16k = await new Promise<Buffer>((resolve, reject) => {
      const ff = spawn(
        'ffmpeg',
        [
          '-hide_banner',
          '-loglevel',
          'error',
          '-i',
          tempIn,
          '-t',
          String(maxSecs),
          '-vn',
          '-ac',
          '1',
          '-ar',
          '16000',
          '-f',
          's16le',
          'pipe:1',
        ],
        { stdio: ['ignore', 'pipe', 'pipe'] }
      );
      const chunks: Buffer[] = [];
      let errStr = '';
      ff.stdout.on('data', (d: Buffer) => chunks.push(d));
      ff.stderr.on('data', (d: Buffer) => {
        errStr += d.toString();
      });
      ff.on('error', reject);
      ff.once('close', (code) => {
        if (chunks.length > 0) resolve(Buffer.concat(chunks));
        else reject(new Error(errStr.trim() || `FFmpeg exited with code ${code}`));
      });
    });

    if (pcm16k.length < 3_200) {
      return { ok: false, error: 'لم أجد مسار صوتي قابل للتحليل داخل الملف.' };
    }

    const wavBuffer = buildWavBufferFromPcm(pcm16k, 16000, 1, 16);
    const b64 = wavBuffer.toString('base64');
    const prompt =
      'Listen carefully to this voice message. Return STRICT JSON ONLY (no markdown fences) with:\n' +
      '{\n' +
      '  "transcript": "exact verbatim transcript in the original spoken language/dialect (Arabic/English/etc)",\n' +
      '  "emotion": "one concise Arabic label e.g. هادئ، سعيد، متحمس، غاضب، حزين، مازح، متعب، متوتر، ساخر، واثق",\n' +
      '  "energyLevel": "منخفضة | متوسطة | عالية",\n' +
      '  "speakingPace": "بطيئة | طبيعية | سريعة",\n' +
      '  "toneSummary": "وصف قصير وطبيعي بالعربية لنبرة الصوت والإحساس وطريقة الإلقاء"\n' +
      '}';

    for (const model of ['gemini-helium', 'gemini-3.5-flash-lite'] as const) {
      try {
        const resAi = (await getAudioAi().interactions.create(
          {
            model,
            input: [
              { type: 'audio', data: b64, mime_type: 'audio/wav' },
              { type: 'text', text: prompt },
            ],
            generation_config: { thinking_level: 'minimal' },
            store: false,
          } as Parameters<ReturnType<typeof getAudioAi>['interactions']['create']>[0],
          { maxRetries: 0, timeout: 18_000 }
        )) as { output_text?: string };

        const raw = (resAi.output_text || '').trim();
        const jsonMatch = raw.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]) as {
            transcript?: string;
            emotion?: string;
            energyLevel?: string;
            speakingPace?: string;
            toneSummary?: string;
          };
          if (parsed.transcript || parsed.toneSummary) {
            return {
              ok: true,
              transcript: (parsed.transcript || '').trim(),
              emotion: (parsed.emotion || 'طبيعي').trim(),
              energyLevel: (parsed.energyLevel || 'متوسطة').trim(),
              speakingPace: (parsed.speakingPace || 'طبيعية').trim(),
              toneSummary: (parsed.toneSummary || '').trim(),
              modelUsed: model,
            };
          }
        }
      } catch {
        // try fallback model or plain STT below
      }
    }

    const stt = await transcribeVoiceBuffer(wavBuffer);
    return {
      ok: true,
      transcript: stt.text.trim(),
      emotion: 'طبيعي',
      energyLevel: 'متوسطة',
      speakingPace: 'طبيعية',
      toneSummary: 'تم تفريغ الكلام بنجاح.',
      modelUsed: stt.modelUsed,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'تعذر تحليل الصوت ونبرته.',
    };
  } finally {
    try {
      if (fs.existsSync(tempIn)) fs.unlinkSync(tempIn);
    } catch {
      // ignore
    }
  }
}

const URGENT_STOP_REGEX =
  /^(?:يا\s+)?(?:تيرو|تييرو|tiro)?[\s،,:-]*(?:وقف|وقّف|اوقف|أوقف|توقف|ايقاف|إيقاف|اسكت|اسكتي|طفي|طفّي|اقطع|الغ|ألغ|stop|cancel|abort|halt|shut\s*up)(?:\s+(?:ال)?(?:صوت|تشغيل|مقطع|كلام|شرح|سورة|اغنية|موسيقى|مهمة|كل\s*شي).*)?$/i;

async function processVoiceTurnQueue(session: GuildVoiceSession): Promise<void> {
  if (session.isProcessingTurnQueue || session.manualLeave) return;
  session.isProcessingTurnQueue = true;
  try {
    while (session.voiceTurnQueue.length > 0 && !session.manualLeave) {
      const turn = session.voiceTurnQueue.shift()!;
      if (!voiceSpeechHandler) continue;
      const tReplyStart = Date.now();
      const speakerHint =
        session.voiceTurnQueue.length > 0
          ? `[المتحدث الحالي بالترتيب: ${turn.speakerName} | يوجد ${session.voiceTurnQueue.length} أشخاص ينتظرون دورهم بعده]`
          : '';
      try {
        const reply = await voiceSpeechHandler(
          session.guild,
          turn.userId,
          session.channelId,
          turn.transcript,
          {
            isPlayingAudio: turn.startedWhilePlaying || Boolean(session.nowPlaying),
            speakerName: turn.speakerName,
            queueAheadHint: speakerHint,
          }
        );
        if (reply && !session.manualLeave) {
          console.log(
            `[STAR VICE Voice] Ordered reply ready in ${Date.now() - tReplyStart}ms for "${turn.speakerName}" (remaining in queue: ${session.voiceTurnQueue.length})`
          );
          const speakRes = await speakTextInVoiceGuild(session.guild.id, reply, {
            allowDuringPlayback: true,
            userId: turn.userId,
          });
          if (!speakRes.ok) {
            console.warn('[STAR VICE Voice] Could not speak reply:', speakRes.error);
          }
        }
      } catch (err) {
        console.warn(
          '[STAR VICE Voice Queue] Turn failed:',
          err instanceof Error ? err.message : err
        );
      }
    }
  } finally {
    session.isProcessingTurnQueue = false;
  }
}

function attachVoiceReceiver(session: GuildVoiceSession): void {
  const receiver = session.connection.receiver;
  receiver.speaking.on('start', (userId) => {
    const nowMs = Date.now();
    // Self-heal stale TTS lock while respecting long explanations
    const maxTtsDuration = Math.max(session.expectedTtsDurationMs || 30_000, 30_000) + 15_000;
    if (session.isSpeakingTts && session.speakingTtsStartedAt > 0 && nowMs - session.speakingTtsStartedAt > maxTtsDuration) {
      session.isSpeakingTts = false;
      session.speakingTtsStartedAt = 0;
      session.expectedTtsDurationMs = 0;
    }

    // Clean up any stale per-user capture locks older than 18s
    for (const [uid, started] of session.activeCaptures.entries()) {
      if (nowMs - started > 18_000) {
        session.activeCaptures.delete(uid);
      }
    }

    if (
      session.manualLeave ||
      !session.voiceChatEnabled ||
      session.activeCaptures.has(userId) ||
      !voiceSpeechHandler
    ) {
      return;
    }

    // Ignore bot's own TTS echo unless multiple people are actively queueing or user says stop
    const cachedMember = session.guild.members.cache.get(userId);
    if (cachedMember?.user.bot || userId === session.guild.client.user?.id) return;

    // Limit concurrent captures to 4 speakers so CPU/memory stay ultra-snappy
    if (session.activeCaptures.size >= 4) return;

    session.activeCaptures.set(userId, nowMs);
    session.isListening = true;
    session.listeningStartedAt = nowMs;

    const pcmChunks: Buffer[] = [];
    const chunkRms: number[] = [];
    let finished = false;
    let totalBytes = 0;
    let peakRms = 0;
    let activeFrames = 0;
    let lastActiveAt = 0;
    let decodeErrors = 0;
    let silenceTimer: NodeJS.Timeout | null = null;
    const startedAt = Date.now();
    const startedWhilePlaying = Boolean(session.nowPlaying || session.activeTrack);
    const startedWhileTts = Boolean(session.isSpeakingTts);

    // Balanced Arabic/English VAD constants: stops chopping sentences mid-phrase while staying fast!
    const BASE_SPEECH_RMS = 135;
    const MIN_PEAK_RMS = 120;
    const END_OF_SPEECH_MS = 650;
    const NO_SPEECH_ABORT_MS = 1_400;

    const opusStream = receiver.subscribe(userId, {
      end: {
        behavior: EndBehaviorType.AfterSilence,
        duration: 750,
      },
    });

    const DecoderCtor = (prism as unknown as { opus?: { Decoder: new (opts: any) => any } }).opus?.Decoder;
    if (!DecoderCtor) {
      session.activeCaptures.delete(userId);
      session.isListening = session.activeCaptures.size > 0;
      opusStream.destroy();
      return;
    }

    const decoder = new DecoderCtor({ rate: 48000, channels: 2, frameSize: 960 });

    const clearTimers = () => {
      clearTimeout(safetyTimeout);
      if (silenceTimer) {
        clearInterval(silenceTimer);
        silenceTimer = null;
      }
    };

    const finalizeCapture = async () => {
      if (finished) return;
      finished = true;
      clearTimers();
      try {
        opusStream.unpipe(decoder);
        decoder.destroy();
      } catch {
        // ignore
      }
      try {
        opusStream.destroy();
      } catch {
        // ignore
      }
      // Release only THIS speaker's capture lock so other speakers remain cleanly isolated
      session.activeCaptures.delete(userId);
      session.isListening = session.activeCaptures.size > 0;
      if (!session.isListening) {
        session.listeningStartedAt = 0;
      }

      try {
        if (session.manualLeave || !session.voiceChatEnabled) {
          return;
        }
        // Skip genuine silence / ultra-quiet clicks without wasting STT latency
        if (pcmChunks.length === 0 || (activeFrames < 3 && peakRms < MIN_PEAK_RMS)) {
          return;
        }

        const member =
          session.guild.members.cache.get(userId) ??
          (await session.guild.members.fetch(userId).catch(() => null));
        if (member?.user.bot) return;
        const speakerName = member?.displayName || member?.user.username || 'المتحدث';

        // Trim leading & trailing silence relative to this speaker's own peak level
        const trimThreshold = Math.max(95, peakRms * 0.16);
        let firstIdx = -1;
        let lastIdx = -1;
        for (let i = 0; i < chunkRms.length; i++) {
          if (chunkRms[i] >= trimThreshold) {
            if (firstIdx === -1) firstIdx = i;
            lastIdx = i;
          }
        }
        const startIdx = firstIdx >= 0 ? Math.max(0, firstIdx - 8) : 0;
        const endIdx = lastIdx >= firstIdx ? Math.min(pcmChunks.length, lastIdx + 12) : pcmChunks.length;
        const trimmedStereo = Buffer.concat(pcmChunks.slice(startIdx, endIdx));

        // Require at least ~0.18s of trimmed speech audio so pops/clicks never trigger STT
        if (trimmedStereo.length < 32_000) {
          return;
        }

        // Downsample 48kHz stereo -> 16kHz mono (6x smaller upload, faster STT)
        const mono16k = downsample48kStereoTo16kMono(trimmedStereo);
        const wavBuffer = buildWavBufferFromPcm(mono16k, 16000, 1, 16);
        const t0 = Date.now();

        const { text: rawTranscript, modelUsed } = await transcribeVoiceBuffer(wavBuffer);
        const transcript = rawTranscript.trim();
        if (!transcript || /^EMPTY$/i.test(transcript) || NOISE_ONLY_REGEX.test(transcript)) {
          return;
        }

        console.log(
          `[STAR VICE Voice] Heard (${Date.now() - t0}ms STT via ${modelUsed} | peakRms=${Math.round(peakRms)} | ${session.guild.name} / ${speakerName}): "${transcript}"`
        );

        if (session.manualLeave || !voiceSpeechHandler) return;

        // If user explicitly yells "STOP" / "وقف" / "اسكت" / "لا تتكلم" while bot is speaking or queued, interrupt IMMEDIATELY!
        const strippedTranscript = transcript.replace(/[.,!?؟،…]+/g, '').trim();
        const isUrgentStop =
          URGENT_STOP_REGEX.test(strippedTranscript) || matchSilenceCommand(strippedTranscript);
        if (isUrgentStop) {
          session.voiceTurnQueue = [];
          interruptVoiceOutputInGuild(session.guild.id);
          const reply = await voiceSpeechHandler(
            session.guild,
            userId,
            session.channelId,
            transcript,
            { isPlayingAudio: startedWhilePlaying || Boolean(session.nowPlaying), speakerName }
          );
          if (reply && !session.manualLeave && !isVoiceSilenced(session.guild.id)) {
            await speakTextInVoiceGuild(session.guild.id, reply, { allowDuringPlayback: true, userId });
          }
          return;
        }

        // Ignore incidental echo if captured purely during Tiro's own TTS unless speaker clearly asked something
        if (startedWhileTts && transcript.split(/\s+/).length < 2) {
          return;
        }

        // Queue this speaker's complete turn in strict FIFO order (max 8 queued so it never stalls forever)
        if (session.voiceTurnQueue.length >= 8) {
          session.voiceTurnQueue.shift();
        }
        session.voiceTurnQueue.push({
          userId,
          speakerName,
          transcript,
          startedWhilePlaying,
          queuedAt: Date.now(),
        });

        void processVoiceTurnQueue(session);
      } catch (err) {
        console.warn(
          '[STAR VICE Voice Chat] STT/Queue skipped:',
          err instanceof Error ? err.message : err
        );
      }
    };

    silenceTimer = setInterval(() => {
      if (finished) {
        clearTimers();
        return;
      }
      const now = Date.now();
      if (activeFrames === 0 && peakRms < MIN_PEAK_RMS && now - startedAt > NO_SPEECH_ABORT_MS) {
        void finalizeCapture();
        return;
      }
      if (activeFrames >= 3 && lastActiveAt > 0 && now - lastActiveAt >= END_OF_SPEECH_MS) {
        void finalizeCapture();
      }
    }, 60);

    // Up to 14 seconds per continuous spoken turn per person
    const safetyTimeout = setTimeout(() => {
      void finalizeCapture();
    }, 14_000);

    opusStream.pipe(decoder);

    decoder.on('data', (chunk: Buffer) => {
      if (finished) return;
      pcmChunks.push(chunk);
      totalBytes += chunk.length;

      const rms = computeStereoPcmRms(chunk);
      chunkRms.push(rms);
      if (rms > peakRms) peakRms = rms;

      const adaptiveThreshold = Math.max(BASE_SPEECH_RMS, peakRms * 0.2);
      if (rms >= adaptiveThreshold) {
        activeFrames++;
        lastActiveAt = Date.now();
      } else if (rms >= BASE_SPEECH_RMS && activeFrames === 0) {
        activeFrames++;
        lastActiveAt = Date.now();
      }

      // Safety cap at ~14s of 48kHz stereo PCM (~2.7 MB)
      if (totalBytes >= 2_700_000) {
        void finalizeCapture();
      }
    });

    decoder.once('end', () => void finalizeCapture());
    decoder.once('close', () => void finalizeCapture());
    decoder.on('error', () => {
      decodeErrors += 1;
      if (decodeErrors >= 6 || totalBytes === 0) {
        void finalizeCapture();
      }
    });
    opusStream.once('error', () => void finalizeCapture());
  });
}

function parsePcmSampleRate(mimeType?: string): number {
  const match = (mimeType || '').match(/rate=(\d{4,6})/i);
  if (match) {
    const rate = Number(match[1]);
    if (rate >= 8000 && rate <= 48000) return rate;
  }
  return 24000;
}

type CachedTtsAudio = { buffer: Buffer; inputArgs: string[]; mimeType: string };

const ttsModelCooldownUntil = new Map<string, number>();
const ttsAudioCache = new Map<string, CachedTtsAudio>();
const MAX_TTS_CACHE_ENTRIES = 48;

function parseRetryAfterMs(message: string): number {
  const m = message.match(/retry in\s+(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s)?/i);
  if (m && (m[1] || m[2] || m[3])) {
    const hours = m[1] ? Number(m[1]) : 0;
    const mins = m[2] ? Number(m[2]) : 0;
    const secs = m[3] ? Number(m[3]) : 0;
    const total = (hours * 3600 + mins * 60 + secs) * 1000;
    if (total > 0) return Math.min(total, 24 * 60 * 60 * 1000);
  }
  return /per day/i.test(message) ? 6 * 60 * 60 * 1000 : 15 * 60 * 1000;
}

function storeTtsCache(key: string, value: CachedTtsAudio): void {
  if (key.length > 120 || value.buffer.length > 400_000) return;
  if (ttsAudioCache.size >= MAX_TTS_CACHE_ENTRIES) {
    const oldest = ttsAudioCache.keys().next().value;
    if (oldest) ttsAudioCache.delete(oldest);
  }
  ttsAudioCache.set(key, value);
}

function splitTextForTranslateTts(text: string, maxLen = 175): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean ? [clean] : [];
  const chunks: string[] = [];
  let remaining = clean;
  while (remaining.length > maxLen) {
    const slice = remaining.slice(0, maxLen);
    let cut = Math.max(
      slice.lastIndexOf('.'),
      slice.lastIndexOf('!'),
      slice.lastIndexOf('؟'),
      slice.lastIndexOf('?'),
      slice.lastIndexOf('،'),
      slice.lastIndexOf('؛'),
      slice.lastIndexOf(',')
    );
    if (cut < Math.floor(maxLen * 0.4)) {
      cut = slice.lastIndexOf(' ');
    }
    if (cut <= 0) cut = maxLen;
    const part = remaining.slice(0, cut + 1).trim();
    if (part) chunks.push(part);
    remaining = remaining.slice(cut + 1).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

async function fetchGoogleTranslateTtsAudio(text: string, isArabic: boolean): Promise<CachedTtsAudio> {
  const lang = isArabic ? 'ar' : 'en';
  const chunks = splitTextForTranslateTts(text, 175);
  if (chunks.length === 0) {
    throw new Error('Empty text for fallback TTS.');
  }

  const buffers: Buffer[] = [];
  for (const chunk of chunks) {
    const url = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${lang}&q=${encodeURIComponent(chunk)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5_500);
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept: 'audio/mpeg,audio/*;q=0.9,*/*;q=0.8',
        },
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`Fallback TTS HTTP ${res.status}`);
      }
      const arr = await res.arrayBuffer();
      const buf = Buffer.from(arr);
      if (buf.length < 200) {
        throw new Error('Fallback TTS returned empty audio.');
      }
      buffers.push(buf);
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    buffer: Buffer.concat(buffers),
    inputArgs: ['-f', 'mp3', '-i', 'pipe:0'],
    mimeType: 'audio/mpeg',
  };
}

async function generateLiveFallbackTtsAudio(
  text: string,
  voiceName: TiroVoiceName
): Promise<CachedTtsAudio> {
  const chunks: Buffer[] = [];
  let closed = false;
  let resolveDone!: () => void;
  const donePromise = new Promise<void>((res) => {
    resolveDone = res;
  });

  const liveSession = await getAudioAi().live.connect({
    model: 'gemini-4-live',
    config: {
      responseModalities: [Modality.AUDIO],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName },
        },
      },
      systemInstruction:
        'You are Tiro. Read the exact phrase provided by the user aloud verbatim in a warm, natural, friendly conversational tone. Do not add extra words.',
    },
    callbacks: {
      onmessage: (msg) => {
        for (const p of msg.serverContent?.modelTurn?.parts ?? []) {
          if (p.inlineData?.data) {
            chunks.push(Buffer.from(p.inlineData.data, 'base64'));
          }
        }
        if (msg.serverContent?.turnComplete && !closed) {
          closed = true;
          resolveDone();
        }
      },
      onerror: () => {
        if (!closed) {
          closed = true;
          resolveDone();
        }
      },
      onclose: () => {
        if (!closed) {
          closed = true;
          resolveDone();
        }
      },
    },
  });

  try {
    liveSession.sendRealtimeInput({ text: `Say aloud naturally: ${text}` });
    await Promise.race([donePromise, new Promise<void>((r) => setTimeout(r, 7_500))]);
  } finally {
    try {
      liveSession.close();
    } catch {
      // ignore
    }
  }

  const combined = Buffer.concat(chunks);
  if (combined.length < 320) {
    throw new Error('Live TTS fallback returned empty audio.');
  }
  return {
    buffer: combined,
    inputArgs: ['-f', 's16le', '-ar', '24000', '-ac', '1', '-i', 'pipe:0'],
    mimeType: 'audio/pcm;rate=24000',
  };
}

export function splitTextIntoSpeechChunks(text: string, maxChunkLen = 280): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxChunkLen) {
    return clean ? [clean] : [];
  }

  // Split on strong punctuation marks: . ! ؟ ? \n
  const rawParts = clean.split(/(?<=[.!?؟\n])\s+/);
  const chunks: string[] = [];
  let current = '';

  for (const part of rawParts) {
    const trimmed = part.trim();
    if (!trimmed) continue;

    if (trimmed.length > maxChunkLen) {
      if (current) {
        chunks.push(current.trim());
        current = '';
      }
      let sub = trimmed;
      while (sub.length > maxChunkLen) {
        const slice = sub.slice(0, maxChunkLen);
        let cut = Math.max(
          slice.lastIndexOf('،'),
          slice.lastIndexOf('؛'),
          slice.lastIndexOf(','),
          slice.lastIndexOf(';')
        );
        if (cut < Math.floor(maxChunkLen * 0.4)) {
          cut = slice.lastIndexOf(' ');
        }
        if (cut <= 0) cut = maxChunkLen;
        const piece = sub.slice(0, cut + 1).trim();
        if (piece) chunks.push(piece);
        sub = sub.slice(cut + 1).trim();
      }
      if (sub) {
        current = sub;
      }
      continue;
    }

    if (current && current.length + trimmed.length + 1 > maxChunkLen) {
      chunks.push(current.trim());
      current = trimmed;
    } else {
      current = current ? `${current} ${trimmed}` : trimmed;
    }
  }

  if (current.trim()) {
    chunks.push(current.trim());
  }

  return chunks;
}

export function cleanTextForVoiceExplanation(text: string): string {
  return text
    .replace(/https?:\/\/\S+/g, 'رابط')
    .replace(/<@!?\d+>/g, '')
    .replace(/<#\d+>/g, '')
    .replace(/<@&\d+>/g, '')
    .replace(/<a?:\w+:\d+>/g, '')
    .replace(/```[\s\S]*?```/g, 'كود برمجي')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/[*_~#>]+/g, ' ')
    .replace(/[-*•]\s+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function convertTo48kStereoPcm(buffer: Buffer, inputArgs: string[]): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const ff = spawn(
      'ffmpeg',
      ['-hide_banner', '-loglevel', 'error', ...inputArgs, '-f', 's16le', '-ar', '48000', '-ac', '2', 'pipe:1'],
      { stdio: ['pipe', 'pipe', 'pipe'] }
    );
    const chunks: Buffer[] = [];
    ff.stdout.on('data', (d: Buffer) => chunks.push(d));
    let err = '';
    ff.stderr.on('data', (d: Buffer) => {
      err += d.toString();
    });
    ff.on('error', reject);
    ff.on('close', (code) => {
      if (code === 0 || chunks.length > 0) {
        resolve(Buffer.concat(chunks));
      } else {
        reject(new Error(`FFmpeg PCM conversion failed (code ${code}): ${err}`));
      }
    });
    const s = Readable.from(buffer);
    s.on('error', () => {});
    s.pipe(ff.stdin);
  });
}

async function generateSingleChunkTtsAudio(
  text: string,
  preferredVoice?: TiroVoiceName,
  voiceStyle?: string
): Promise<CachedTtsAudio> {
  const isArabic = /[\u0600-\u06FF]/.test(text);
  const voiceName: TiroVoiceName = preferredVoice || getFixedBotVoiceName();
  const baseVoiceIdentity =
    'Speak with Tiro single steady, natural, warm personal Discord voice signature (consistent pitch, consistent timbre, relaxed conversational Arabic/English friend flow).';
  const effectiveStyle =
    voiceStyle && voiceStyle.trim()
      ? `${baseVoiceIdentity} Light mood nuance: ${voiceStyle.trim().slice(0, 100)}`
      : baseVoiceIdentity;
  const cacheKey = `${voiceName}:${isArabic ? 'ar' : 'en'}:${effectiveStyle.slice(0, 36)}:${text.trim()}`;
  const cached = ttsAudioCache.get(cacheKey);
  if (cached) return cached;

  const models: Array<'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts'> = [
    'gemini-3.8-flash-lite-tts',
    'gemini-3.8-flash-tts',
  ];
  const now = Date.now();
  let lastError: unknown = null;

  for (const model of models) {
    const cooldownUntil = ttsModelCooldownUntil.get(model) ?? 0;
    if (cooldownUntil > now) {
      continue;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error(`TTS timeout after 10000ms (${model})`)), 10_000);
    try {
      const ttsRes = await getAudioAi().interactions.create(
        {
          model,
          input: [
            {
              type: 'text',
              text,
              annotations: [
                {
                  type: 'speech_metadata',
                  style: effectiveStyle,
                },
              ],
            },
          ],
          response_format: { type: 'audio' },
          generation_config: {
            speech_config: [
              {
                language: isArabic ? 'ar-XA' : 'en-US',
                voice: voiceName,
              },
            ],
          },
          store: false,
        },
        { maxRetries: 0, timeout: 10_000, signal: controller.signal }
      );

      const audioData = ttsRes.output_audio?.data;
      if (!audioData) {
        throw new Error(`Model ${model} returned empty audio data.`);
      }
      const mimeType = ttsRes.output_audio?.mime_type || 'audio/wav';
      const buf = Buffer.from(audioData, 'base64');
      const isWavHeader = buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF';

      const result: CachedTtsAudio =
        isWavHeader || /wav/i.test(mimeType)
          ? { buffer: buf, inputArgs: ['-f', 'wav', '-i', 'pipe:0'], mimeType }
          : {
              buffer: buf,
              inputArgs: ['-f', 's16le', '-ar', String(parsePcmSampleRate(mimeType)), '-ac', '1', '-i', 'pipe:0'],
              mimeType,
            };

      storeTtsCache(cacheKey, result);
      return result;
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isRateLimited = /\b429\b|rate limit|quota|resource_exhausted/i.test(msg);
      if (isRateLimited) {
        const waitMs = parseRetryAfterMs(msg);
        ttsModelCooldownUntil.set(model, Date.now() + waitMs);
        console.info(
          `[STAR VICE Voice TTS] ${model} quota reached; cooling down for ${Math.round(waitMs / 60000)}m and trying unified voice fallback.`
        );
      } else {
        ttsModelCooldownUntil.set(model, Date.now() + 60_000);
        console.warn(`[STAR VICE Voice TTS] ${model} failed:`, msg.slice(0, 140));
      }
    } finally {
      clearTimeout(timer);
    }
  }

  // Exact same Gemini Live voice fallback
  const liveCooldown = ttsModelCooldownUntil.get('gemini-4-live-tts') ?? 0;
  if (liveCooldown <= Date.now()) {
    try {
      const liveAudio = await generateLiveFallbackTtsAudio(text, voiceName);
      storeTtsCache(cacheKey, liveAudio);
      return liveAudio;
    } catch (liveErr) {
      const msg = liveErr instanceof Error ? liveErr.message : String(liveErr);
      if (/\b429\b|quota|resource_exhausted/i.test(msg)) {
        ttsModelCooldownUntil.set('gemini-4-live-tts', Date.now() + parseRetryAfterMs(msg));
      }
      console.warn('[STAR VICE Voice TTS] gemini-4-live voice fallback skipped:', msg.slice(0, 140));
    }
  }

  // Last-resort emergency fallback
  try {
    const fallbackAudio = await fetchGoogleTranslateTtsAudio(text, isArabic);
    storeTtsCache(cacheKey, fallbackAudio);
    return fallbackAudio;
  } catch (fallbackErr) {
    console.warn(
      '[STAR VICE Voice TTS] Fallback voice failed:',
      fallbackErr instanceof Error ? fallbackErr.message : fallbackErr
    );
  }

  throw lastError instanceof Error ? lastError : new Error('TTS generation failed.');
}

async function generateTtsAudioBuffer(
  text: string,
  preferredVoice?: TiroVoiceName,
  voiceStyle?: string
): Promise<CachedTtsAudio> {
  const isArabic = /[\u0600-\u06FF]/.test(text);
  const voiceName: TiroVoiceName = preferredVoice || getFixedBotVoiceName();
  const cacheKey = `${voiceName}:${isArabic ? 'ar' : 'en'}:${(voiceStyle || '').slice(0, 36)}:${text.trim()}`;
  const cached = ttsAudioCache.get(cacheKey);
  if (cached) return cached;

  const chunks = splitTextIntoSpeechChunks(text, 280);
  if (chunks.length <= 1) {
    return generateSingleChunkTtsAudio(text, voiceName, voiceStyle);
  }

  // Synthesize multi-sentence speech chunks in batches of 3 for fast generation
  const pcmBuffers: Buffer[] = [];
  const BATCH_SIZE = 3;
  const SILENCE_BETWEEN_SENTENCES = Buffer.alloc(24_000); // ~125ms natural breath pause at 48kHz stereo s16le

  for (let i = 0; i < chunks.length; i += BATCH_SIZE) {
    const batch = chunks.slice(i, i + BATCH_SIZE);
    const audioBatch = await Promise.all(
      batch.map((chunk) => generateSingleChunkTtsAudio(chunk, voiceName, voiceStyle))
    );
    const convertedBatch = await Promise.all(
      audioBatch.map((audio) => convertTo48kStereoPcm(audio.buffer, audio.inputArgs))
    );
    for (const pcm of convertedBatch) {
      if (pcmBuffers.length > 0) {
        pcmBuffers.push(SILENCE_BETWEEN_SENTENCES);
      }
      pcmBuffers.push(pcm);
    }
  }

  const combinedPcm = Buffer.concat(pcmBuffers);
  const result: CachedTtsAudio = {
    buffer: combinedPcm,
    inputArgs: ['-f', 's16le', '-ar', '48000', '-ac', '2', '-i', 'pipe:0'],
    mimeType: 'audio/pcm;rate=48000',
  };

  storeTtsCache(cacheKey, result);
  return result;
}

/**
 * Synthesize clean narration audio buffer for MP4 video creation using Tiro's existing TTS pipeline.
 */
export async function synthesizeSpeechAudioForVideo(
  text: string
): Promise<{ buffer: Buffer; inputArgs: string[]; mimeType: string }> {
  const cleaned = cleanTextForVoiceExplanation(text).slice(0, 400);
  if (!cleaned) {
    throw new Error('Empty narration text.');
  }
  return generateTtsAudioBuffer(cleaned);
}

export async function ensureVoiceSessionForGuild(guild: Guild): Promise<GuildVoiceSession | null> {
  const existing = sessions.get(guild.id);
  if (
    existing &&
    !existing.manualLeave &&
    existing.connection.state.status !== VoiceConnectionStatus.Destroyed
  ) {
    return existing;
  }
  const botVoiceChannelId = guild.members.me?.voice.channelId;
  if (!botVoiceChannelId) return null;
  const vc =
    guild.channels.cache.get(botVoiceChannelId) ??
    (await guild.channels.fetch(botVoiceChannelId).catch(() => null));
  if (!vc || !vc.isVoiceBased()) return null;
  const joined = await joinGuildVoiceChannel(guild, vc, false);
  if (!joined.ok) return null;
  return sessions.get(guild.id) || null;
}

export async function speakTextInVoiceGuild(
  guildId: string,
  text: string,
  options?: { allowDuringPlayback?: boolean; userId?: string }
): Promise<{ ok: boolean; error?: string }> {
  const session = sessions.get(guildId);
  if (
    !session ||
    session.manualLeave ||
    session.connection.state.status === VoiceConnectionStatus.Destroyed
  ) {
    return { ok: false, error: 'البوت غير موجود في غرفة صوتية.' };
  }

  if (isVoiceSilenced(guildId)) {
    return { ok: false, error: 'البوت في وضع الصمت حتى يُقال له تكلم.' };
  }

  const me = session.guild.members.me;
  const vc =
    session.guild.channels.cache.get(session.channelId) ??
    (await session.guild.channels.fetch(session.channelId).catch(() => null));
  if (me && vc && vc.isVoiceBased()) {
    const perms = me.permissionsIn(vc);
    if (!perms.has(PermissionFlagsBits.Speak)) {
      return { ok: false, error: 'البوت لا يملك صلاحية التحدث (Speak) داخل هذه الغرفة الصوتية.' };
    }
  }
  if (me?.voice.serverMute) {
    return { ok: false, error: 'البوت مكتوم من الإدارة داخل الروم الصوتي (Server Mute).' };
  }

  if (session.selfMute && !isVoiceSilenced(guildId)) {
    try {
      session.selfMute = false;
      session.connection.rejoin({
        channelId: session.channelId,
        selfDeaf: false,
        selfMute: false,
      });
    } catch {
      // continue
    }
  }

  if (session.connection.state.status !== VoiceConnectionStatus.Ready) {
    try {
      await entersState(session.connection, VoiceConnectionStatus.Ready, 8_000);
    } catch {
      return { ok: false, error: 'الاتصال الصوتي ليس جاهزاً بعد، أعد المحاولة بعد ثوانٍ.' };
    }
  }

  const wasPlayingTrack = Boolean(session.nowPlaying && !session.nowPlaying.paused);
  const trackToResume =
    wasPlayingTrack && session.activeTrack
      ? {
          ...session.activeTrack,
          seekSeconds: getTrackElapsedSeconds(session.activeTrack),
        }
      : null;

  if (session.nowPlaying && !options?.allowDuringPlayback) {
    return { ok: false, error: 'لا يمكن التحدث صوتياً أثناء تشغيل سورة أو مقطع صوتي.' };
  }

  const cleanSpeech = cleanTextForVoiceExplanation(text).slice(0, 4500);
  if (!cleanSpeech) return { ok: false, error: 'النص فارغ.' };

  const runId = ++session.ttsRunId;
  session.isSpeakingTts = true;
  session.speakingTtsStartedAt = Date.now();

  try {
    const preferredVoice = getFixedBotVoiceName();
    const { buffer, inputArgs } = await generateTtsAudioBuffer(cleanSpeech, preferredVoice);
    if (session.manualLeave || session.ttsRunId !== runId) {
      if (session.ttsRunId === runId) {
        session.isSpeakingTts = false;
        session.speakingTtsStartedAt = 0;
        session.expectedTtsDurationMs = 0;
      }
      return { ok: false };
    }

    // Estimate speech duration based on 48kHz stereo s16le bytes (192,000 bytes/sec) or minimum
    const durationMs = Math.max(
      1000,
      inputArgs.includes('48000') && inputArgs.includes('2')
        ? Math.round((buffer.length / 192_000) * 1000)
        : Math.round(cleanSpeech.length * 80)
    );
    session.expectedTtsDurationMs = durationMs;

    if (wasPlayingTrack && session.ffmpeg) {
      // Pause the background track briefly so the spoken reply is heard clearly
      session.manualStop = true;
      killFfmpeg(session);
      try {
        session.player.stop(true);
      } catch {
        // ignore
      }
      session.manualStop = false;
    }

    session.connection.subscribe(session.player);

    const ff = spawn(
      'ffmpeg',
      ['-hide_banner', '-loglevel', 'error', ...inputArgs, '-f', 's16le', '-ar', '48000', '-ac', '2', 'pipe:1'],
      { stdio: ['pipe', 'pipe', 'pipe'] }
    );
    session.ttsFfmpeg = ff;

    let ffmpegErr = '';
    ff.stderr.on('data', (chunk: Buffer) => {
      ffmpegErr += chunk.toString();
    });
    ff.stdin.on('error', () => {
      // Prevent EPIPE crash if ffmpeg closes early
    });
    ff.stdout.on('error', () => {});
    ff.once('close', (code) => {
      if (code && ffmpegErr.trim()) {
        console.warn('[STAR VICE Voice TTS] FFmpeg exited with error:', ffmpegErr.trim());
      }
    });

    const inputStream = Readable.from(buffer);
    inputStream.on('error', () => {});
    inputStream.pipe(ff.stdin);

    const resource = createAudioResource(ff.stdout, {
      inputType: StreamType.Raw,
      inlineVolume: true,
    });
    resource.volume?.setVolume(1.0);
    session.player.play(resource);

    console.log(
      `[STAR VICE Voice] Speaking in ${session.guild.name}/${session.channelName} (${Math.round(durationMs / 1000)}s speech, ${cleanSpeech.length} chars): "${cleanSpeech.slice(0, 100)}..."`
    );

    await new Promise<void>((resolve) => {
      let settled = false;
      let sawPlaying = false;
      let timer: NodeJS.Timeout;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        session.player.off('stateChange', onState as any);
        session.player.off('error', onPlayerErr);
        ff.off('close', onFfClose);
        if (session.ttsFfmpeg === ff) {
          session.ttsFfmpeg = null;
        }
        if (session.ttsRunId === runId) {
          session.isSpeakingTts = false;
          session.speakingTtsStartedAt = 0;
          session.expectedTtsDurationMs = 0;
        }
        resolve();
      };
      const onState = (_old: unknown, next: { status: AudioPlayerStatus }) => {
        if (next.status === AudioPlayerStatus.Playing) {
          sawPlaying = true;
        }
        if (next.status === AudioPlayerStatus.Idle && (sawPlaying || ff.exitCode !== null)) {
          finish();
        }
      };
      const onPlayerErr = () => finish();
      const onFfClose = () => {
        if (!sawPlaying) {
          setTimeout(() => {
            if (!sawPlaying) finish();
          }, 500);
        }
      };
      const safetyTimeoutMs = Math.max(durationMs + 15_000, 40_000);
      timer = setTimeout(finish, safetyTimeoutMs);

      session.player.on('stateChange', onState as any);
      session.player.once('error', onPlayerErr);
    });

    if (trackToResume && !session.manualLeave && session.ttsRunId === runId) {
      startTrackOnSession(session, trackToResume);
    }

    return { ok: true };
  } catch (err) {
    if (session.ttsRunId === runId) {
      session.isSpeakingTts = false;
      session.speakingTtsStartedAt = 0;
      session.expectedTtsDurationMs = 0;
      session.ttsFfmpeg = null;
    }
    const msg = err instanceof Error ? err.message : 'TTS failed';
    console.warn('[STAR VICE Voice TTS] Failed:', msg);
    return { ok: false, error: msg };
  }
}

export function setVoiceSessionMuted(guildId: string, selfMute: boolean, guild?: Guild | null): boolean {
  const session = sessions.get(guildId);
  if (session && !session.manualLeave && session.connection.state.status !== VoiceConnectionStatus.Destroyed) {
    session.selfMute = selfMute;
    try {
      session.connection.rejoin({
        channelId: session.channelId,
        selfDeaf: false,
        selfMute,
      });
      return true;
    } catch {
      // fall through to shard fallback
    }
  }
  const targetGuild = session?.guild ?? guild;
  if (targetGuild && targetGuild.members.me?.voice.channelId) {
    try {
      targetGuild.shard.send({
        op: 4,
        d: {
          guild_id: targetGuild.id,
          channel_id: targetGuild.members.me.voice.channelId,
          self_mute: selfMute,
          self_deaf: false,
        },
      });
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function setVoiceChatMode(guildId: string, enabled: boolean): boolean {
  const session = sessions.get(guildId);
  if (!session) return false;
  session.voiceChatEnabled = enabled;
  return true;
}

export function isBotInVoiceChannel(guild: Guild): {
  connected: boolean;
  channelId?: string;
  channelName?: string;
  voiceChatEnabled?: boolean;
} {
  const existing = sessions.get(guild.id);
  const botVoiceChannelId = guild.members.me?.voice.channelId || undefined;
  const conn = getVoiceConnection(guild.id);

  if (existing && conn && conn.state.status !== VoiceConnectionStatus.Destroyed && botVoiceChannelId) {
    const ch = guild.channels.cache.get(botVoiceChannelId);
    return {
      connected: true,
      channelId: botVoiceChannelId,
      channelName: ch?.name || existing.channelName,
      voiceChatEnabled: existing.voiceChatEnabled,
    };
  }
  if (botVoiceChannelId) {
    const ch = guild.channels.cache.get(botVoiceChannelId);
    return {
      connected: true,
      channelId: botVoiceChannelId,
      channelName: ch?.name || 'الروم الصوتي',
      voiceChatEnabled: existing?.voiceChatEnabled ?? true,
    };
  }
  return { connected: false };
}

export async function joinGuildVoiceChannel(
  guild: Guild,
  voiceChannel: VoiceBasedChannel,
  selfMute = false
): Promise<{ ok: boolean; channelId: string; channelName: string; error?: string }> {
  await sodium.ready.catch(() => {});
  const effectiveSelfMute = selfMute || isVoiceSilenced(guild.id);

  const prev = sessions.get(guild.id);
  if (
    prev &&
    !prev.manualLeave &&
    prev.channelId === voiceChannel.id &&
    prev.connection.state.status !== VoiceConnectionStatus.Destroyed &&
    guild.members.me?.voice.channelId === voiceChannel.id
  ) {
    prev.voiceChatEnabled = true;
    if (prev.selfMute !== effectiveSelfMute) {
      prev.selfMute = effectiveSelfMute;
      try {
        prev.connection.rejoin({
          channelId: voiceChannel.id,
          selfDeaf: false,
          selfMute: effectiveSelfMute,
        });
      } catch {
        // ignore
      }
    }
    if (prev.connection.state.status !== VoiceConnectionStatus.Ready) {
      await entersState(prev.connection, VoiceConnectionStatus.Ready, 8_000).catch(() => {});
    }
    return { ok: true, channelId: voiceChannel.id, channelName: voiceChannel.name };
  }

  const preservedQueue = prev ? [...prev.queue] : [];
  if (prev) {
    cleanupSessionResources(prev, true);
    sessions.delete(guild.id);
  }

  try {
    const connection = joinVoiceChannel({
      channelId: voiceChannel.id,
      guildId: guild.id,
      adapterCreator: guild.voiceAdapterCreator as any,
      selfDeaf: false, // Required so bot can listen when chatting by voice
      selfMute: effectiveSelfMute,
    });

    const player = createAudioPlayer({
      behaviors: { noSubscriber: NoSubscriberBehavior.Play },
    });

    const session: GuildVoiceSession = {
      guild,
      connection,
      player,
      channelId: voiceChannel.id,
      channelName: voiceChannel.name,
      selfMute: effectiveSelfMute,
      ffmpeg: null,
      ttsFfmpeg: null,
      keepaliveTimer: null,
      nowPlaying: null,
      activeTrack: null,
      queue: preservedQueue,
      manualStop: false,
      manualLeave: false,
      rejoinCount: 0,
      lastRejoinAt: 0,
      voiceChatEnabled: true,
      isListening: false,
      listeningStartedAt: 0,
      activeCaptures: new Map(),
      voiceTurnQueue: [],
      isProcessingTurnQueue: false,
      isSpeakingTts: false,
      speakingTtsStartedAt: 0,
      expectedTtsDurationMs: 0,
      ttsRunId: 0,
    };

    player.on(AudioPlayerStatus.Idle, () => {
      if (session.isSpeakingTts) {
        // Leave isSpeakingTts lifecycle to speakTextInVoiceGuild's finish() so stopping a
        // background track before TTS starts doesn't clear the guard prematurely.
        return;
      }
      killFfmpeg(session);
      if (session.manualStop) {
        session.manualStop = false;
        session.nowPlaying = null;
        session.activeTrack = null;
        return;
      }
      if (session.queue.length > 0) {
        const next = session.queue.shift()!;
        startTrackOnSession(session, next);
      } else {
        session.nowPlaying = null;
        session.activeTrack = null;
      }
    });

    player.on('error', (err) => {
      console.error('[STAR VICE Voice] AudioPlayer error:', err.message);
      killFfmpeg(session);
      session.isSpeakingTts = false;
      session.speakingTtsStartedAt = 0;
      if (session.queue.length > 0) {
        const next = session.queue.shift()!;
        startTrackOnSession(session, next);
      } else {
        session.nowPlaying = null;
        session.activeTrack = null;
      }
    });

    connection.on(VoiceConnectionStatus.Ready, () => {
      session.rejoinCount = 0;
      primeVoiceUdp(session);
      startKeepalive(session);
    });

    connection.on(VoiceConnectionStatus.Disconnected, async () => {
      if (session.manualLeave) return;
      try {
        await Promise.race([
          entersState(connection, VoiceConnectionStatus.Signalling, 5_000),
          entersState(connection, VoiceConnectionStatus.Connecting, 5_000),
          entersState(connection, VoiceConnectionStatus.Ready, 5_000),
        ]);
        return;
      } catch {
        if (session.manualLeave) return;
      }

      const now = Date.now();
      if (now - session.lastRejoinAt > 60_000) {
        session.rejoinCount = 0;
      }
      // Stay connected permanently until explicitly instructed to leave (never destroy idle session)
      session.rejoinCount += 1;
      session.lastRejoinAt = now;
      try {
        connection.rejoin({
          channelId: session.channelId,
          selfDeaf: false,
          selfMute: session.selfMute,
        });
        await entersState(connection, VoiceConnectionStatus.Ready, 8_000);
        return;
      } catch {
        const targetVc =
          guild.channels.cache.get(session.channelId) ||
          (await guild.channels.fetch(session.channelId).catch(() => null));
        if (targetVc && targetVc.isVoiceBased() && !session.manualLeave) {
          const trackToResume = session.activeTrack
            ? { ...session.activeTrack, seekSeconds: getTrackElapsedSeconds(session.activeTrack) }
            : null;
          const joined = await joinGuildVoiceChannel(guild, targetVc, session.selfMute).catch(() => null);
          const nextSession = sessions.get(guild.id);
          if (joined?.ok && nextSession && trackToResume) {
            startTrackOnSession(nextSession, trackToResume);
          }
          return;
        }
      }
    });

    connection.subscribe(player);
    attachVoiceReceiver(session);
    sessions.set(guild.id, session);
    savePersistentVoiceChannel(guild.id, voiceChannel.id, selfMute);
    startKeepalive(session);

    await entersState(connection, VoiceConnectionStatus.Ready, 10_000)
      .then(() => primeVoiceUdp(session))
      .catch(() => {});

    return { ok: true, channelId: voiceChannel.id, channelName: voiceChannel.name };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, channelId: voiceChannel.id, channelName: voiceChannel.name, error: msg };
  }
}

export async function handleBotVoiceStateUpdate(
  oldState: VoiceState,
  newState: VoiceState
): Promise<void> {
  const botId = newState.client.user?.id;
  if (!botId || newState.id !== botId) return;

  const guild = newState.guild;
  const session = sessions.get(guild.id);
  if (!session || session.manualLeave) return;

  // Bot moved by a moderator to another voice channel — sync session & persist new room
  if (newState.channelId && newState.channelId !== session.channelId) {
    session.channelId = newState.channelId;
    session.channelName = newState.channel?.name || session.channelName;
    savePersistentVoiceChannel(guild.id, newState.channelId, session.selfMute);
    if (session.nowPlaying) {
      session.nowPlaying.channelId = newState.channelId;
      session.nowPlaying.channelName = session.channelName;
    }
    return;
  }

  // Bot unexpectedly left voice without explicit leaveGuildVoiceChannel — ALWAYS rejoin automatically
  if (oldState.channelId && !newState.channelId) {
    await new Promise((r) => setTimeout(r, 900));
    const current = sessions.get(guild.id);
    if (!current || current.manualLeave || guild.members.me?.voice.channelId) return;

    const now = Date.now();
    if (now - current.lastRejoinAt > 60_000) {
      current.rejoinCount = 0;
    }
    current.rejoinCount += 1;
    current.lastRejoinAt = now;

    const targetChannel =
      guild.channels.cache.get(current.channelId) ||
      (await guild.channels.fetch(current.channelId).catch(() => null));
    if (targetChannel && targetChannel.isVoiceBased() && !current.manualLeave) {
      const trackToResume = current.activeTrack
        ? { ...current.activeTrack, seekSeconds: getTrackElapsedSeconds(current.activeTrack) }
        : null;
      const savedQueue = [...current.queue];
      const joined = await joinGuildVoiceChannel(guild, targetChannel, current.selfMute).catch(() => null);
      const nextSession = sessions.get(guild.id);
      if (joined?.ok && nextSession) {
        if (savedQueue.length > 0 && nextSession.queue.length === 0) {
          nextSession.queue = savedQueue;
        }
        // Resume interrupted Surah/music track from its exact position!
        if (trackToResume) {
          startTrackOnSession(nextSession, trackToResume);
        }
      }
    }
  }
}

export function leaveGuildVoiceChannel(guildId: string): boolean {
  clearPersistentVoiceChannel(guildId);
  const session = sessions.get(guildId);
  if (session) {
    cleanupSessionResources(session, true);
    sessions.delete(guildId);
    return true;
  }
  const conn = getVoiceConnection(guildId);
  if (conn) {
    try {
      conn.destroy();
    } catch {
      // ignore
    }
    return true;
  }
  return false;
}

async function resolveStreamUrl(
  rawQuery: string,
  explicitKind?: string
): Promise<{
  url: string;
  title: string;
  subtitle?: string;
  kind: 'quran' | 'music' | 'radio' | 'url';
  source: string;
}> {
  const q = rawQuery.trim();

  if (isQuranQuery(q, explicitKind)) {
    const reciter = findReciter(q);
    if (/(اذاعه|إذاعة|راديو|بث\s*مباشر|radio|live)/i.test(q)) {
      return {
        url: 'https://n09.radiojar.com/0tpy1h0kxtzuv',
        title: 'إذاعة القرآن الكريم — بث مباشر',
        subtitle: 'بث صوتي مستمر',
        kind: 'radio',
        source: 'Radiojar Quran Live',
      };
    }

    // Specific Quran verse / ayah support via EveryAyah direct MP3 CDN (instant & reliable!)
    const specificAyah = parseSpecificAyahRequest(q);
    if (specificAyah) {
      const sPad = String(specificAyah.surah).padStart(3, '0');
      const aPad = String(specificAyah.ayah).padStart(3, '0');
      const ayahUrl = `https://everyayah.com/data/${reciter.everyAyahFolder}/${sPad}${aPad}.mp3`;
      return {
        url: ayahUrl,
        title: specificAyah.label,
        subtitle: `بصوت القارئ ${reciter.nameAr}`,
        kind: 'quran',
        source: 'everyayah.com',
      };
    }

    const surah = findSurah(q);
    if (surah) {
      const padded = String(surah.number).padStart(3, '0');
      return {
        url: `${reciter.baseUrl}/${padded}.mp3`,
        title: `سورة ${surah.nameAr}`,
        subtitle: `بصوت القارئ ${reciter.nameAr}`,
        kind: 'quran',
        source: 'mp3quran.net',
      };
    }

    // Unknown Quran phrase/verse text -> search YouTube directly for exact recitation!
    try {
      const ytResults = await ytSearch(q);
      const vid = ytResults.videos?.[0];
      if (vid?.url) {
        const ytdl = new Ytdl();
        const info = await ytdl.getInfo(vid.url);
        const format = chooseFormat(info.formats, {
          quality: 'highestaudio',
          filter: (f: any) => Boolean(f?.hasAudio),
        });
        if (format?.url) {
          return {
            url: format.url,
            title: vid.title || q,
            subtitle: vid.author?.name || `بصوت ${reciter.nameAr}`,
            kind: 'quran',
            source: 'YouTube Quran',
          };
        }
      }
    } catch {
      // fall through to default Surah Al-Kahf only if explicitly asked for general quran
    }

    return {
      url: `${reciter.baseUrl}/018.mp3`,
      title: 'سورة الكهف',
      subtitle: `بصوت القارئ ${reciter.nameAr}`,
      kind: 'quran',
      source: 'mp3quran.net',
    };
  }

  if (/^https?:\/\/\S+/i.test(q) && !/youtube\.com|youtu\.be/i.test(q)) {
    let finalUrl = q;
    let title = 'مقطع صوتي مباشر';
    if (
      /cdn\.discordapp\.com|media\.discordapp\.net|\.(mp3|wav|ogg|m4a|opus|aac|flac|mp4|mov|webm)(\?|$)/i.test(
        q
      )
    ) {
      try {
        const urlObj = new URL(q);
        const pathname = urlObj.pathname;
        const filename = path.basename(pathname) || 'media.mp3';
        const cleanName = decodeURIComponent(filename).replace(/^[0-9_-]+/, '');
        title = cleanName.length >= 2 ? cleanName : 'مقطع وسائط مباشر';

        // Cache Discord CDN attachment locally to prevent 403 Forbidden or expired CDN tokens
        const extMatch = pathname.match(/\.(mp3|wav|ogg|m4a|opus|aac|flac|mp4|mov|webm)$/i);
        const ext = extMatch ? extMatch[1].toLowerCase() : 'mp3';
        const tempPath = path.join(
          '/tmp',
          `tiro_audio_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`
        );

        const fetchRes = await fetch(q, {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          },
          signal: AbortSignal.timeout(25000),
        });
        if (fetchRes.ok) {
          const arrayBuf = await fetchRes.arrayBuffer();
          fs.writeFileSync(tempPath, Buffer.from(arrayBuf));
          finalUrl = tempPath;
        }
      } catch (err) {
        console.warn('[STAR VICE Voice] Attachment caching fallback to direct URL:', err);
      }
    }
    return {
      url: finalUrl,
      title,
      kind: 'url',
      source: 'Direct Media',
    };
  }

  let searchQuery = q;
  if (/youtube\.com|youtu\.be/i.test(q)) {
    let resolvedTitle = '';
    let authorName = '';

    // Fast oEmbed lookup to get the exact real title without guessing
    try {
      const oembedRes = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(q)}&format=json`,
        { signal: AbortSignal.timeout(4000) }
      );
      if (oembedRes.ok) {
        const oembedData = (await oembedRes.json()) as { title?: string; author_name?: string };
        if (oembedData.title) {
          resolvedTitle = oembedData.title;
          authorName = oembedData.author_name || '';
        }
      }
    } catch {
      // ignore
    }

    // Check if the YouTube video is actually Quran recitation!
    const effectiveQuery = resolvedTitle || q;
    if (isQuranQuery(effectiveQuery, explicitKind)) {
      const reciter = findReciter(effectiveQuery);
      const specificAyah = parseSpecificAyahRequest(effectiveQuery);
      if (specificAyah) {
        const sPad = String(specificAyah.surah).padStart(3, '0');
        const aPad = String(specificAyah.ayah).padStart(3, '0');
        return {
          url: `https://everyayah.com/data/${reciter.everyAyahFolder}/${sPad}${aPad}.mp3`,
          title: specificAyah.label,
          subtitle: `بصوت القارئ ${reciter.nameAr}`,
          kind: 'quran',
          source: 'everyayah.com',
        };
      }
      const surah = findSurah(effectiveQuery);
      if (surah) {
        const padded = String(surah.number).padStart(3, '0');
        return {
          url: `${reciter.baseUrl}/${padded}.mp3`,
          title: `سورة ${surah.nameAr}`,
          subtitle: `بصوت القارئ ${reciter.nameAr} (${resolvedTitle || 'تلاوة قرآنية'})`,
          kind: 'quran',
          source: 'mp3quran.net',
        };
      }
    }

    // Try @distube/ytdl-core direct audio stream format
    try {
      const ytdl = new Ytdl();
      const info = await ytdl.getInfo(q);
      const format = chooseFormat(info.formats, {
        quality: 'highestaudio',
        filter: (f: any) => Boolean(f?.hasAudio),
      });
      if (format?.url) {
        return {
          url: format.url,
          title: resolvedTitle || info.videoDetails?.title || 'YouTube Audio',
          subtitle: authorName || info.videoDetails?.author?.name,
          kind: 'music',
          source: 'YouTube',
        };
      }
    } catch {
      // ytdl blocked or restricted
    }

    if (resolvedTitle) {
      searchQuery = resolvedTitle;
    }
  }

  const cleanedMusicQuery = searchQuery
    .replace(/(شغل|اسمعني|موسيقي|موسيقى|اغنيه|أغنية|اغاني|أغاني|انشوده|أنشودة|تراك|من\s*يوتيوب|على\s*يوتيوب|يوتيوب|play|music|song|track|from\s*youtube|youtube)/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim() || searchQuery;

  // FIRST: Search YouTube directly via yt-search + @distube/ytdl-core for ANY requested song/video!
  try {
    const ytRes = await ytSearch(cleanedMusicQuery);
    const candidates = (ytRes.videos || []).slice(0, 3);
    if (candidates.length > 0) {
      const ytdl = new Ytdl();
      for (const vid of candidates) {
        if (!vid?.url) continue;
        try {
          const info = await ytdl.getInfo(vid.url);
          const format = chooseFormat(info.formats, {
            quality: 'highestaudio',
            filter: (f: any) => Boolean(f?.hasAudio),
          });
          if (format?.url) {
            return {
              url: format.url,
              title: vid.title || cleanedMusicQuery,
              subtitle: vid.author?.name || 'YouTube',
              kind: isQuranQuery(vid.title || '', explicitKind) ? 'quran' : 'music',
              source: 'YouTube',
            };
          }
        } catch {
          // try next YouTube result
        }
      }
    }
  } catch (err) {
    console.warn('[STAR VICE Voice] YouTube search fallback:', err instanceof Error ? err.message : err);
  }

  try {
    const audiusRes = await fetch(
      `https://discoveryprovider.audius.co/v1/tracks/search?query=${encodeURIComponent(cleanedMusicQuery)}&app_name=starvice`,
      { signal: AbortSignal.timeout(5000) }
    );
    if (audiusRes.ok) {
      const data = (await audiusRes.json()) as {
        data?: Array<{ id?: string; title?: string; user?: { name?: string }; duration?: number }>;
      };
      const track = data.data?.find((t) => Boolean(t.id));
      if (track?.id) {
        return {
          url: `https://discoveryprovider.audius.co/v1/tracks/${encodeURIComponent(track.id)}/stream?app_name=starvice`,
          title: track.title || cleanedMusicQuery,
          subtitle: track.user?.name || 'Audius',
          kind: 'music',
          source: 'Audius',
        };
      }
    }
  } catch {
    // continue
  }

  if (/(راديو|اذاعه|إذاعة|بث|لايف|radio|live|lofi|jazz|rock|chill|arabic|عربي)/i.test(q)) {
    try {
      const rbRes = await fetch(
        `https://de1.api.radio-browser.info/json/stations/byname/${encodeURIComponent(cleanedMusicQuery)}?limit=3&hidebroken=true`,
        { signal: AbortSignal.timeout(5000) }
      );
      if (rbRes.ok) {
        const stations = (await rbRes.json()) as Array<{ name?: string; url_resolved?: string }>;
        const st = stations.find((s) => s.url_resolved && /^https?:\/\//i.test(s.url_resolved));
        if (st?.url_resolved) {
          return {
            url: st.url_resolved,
            title: st.name || cleanedMusicQuery,
            kind: 'radio',
            source: 'RadioBrowser',
          };
        }
      }
    } catch {
      // continue
    }
  }

  try {
    const dzRes = await fetch(
      `https://api.deezer.com/search?q=${encodeURIComponent(cleanedMusicQuery)}&limit=1`,
      { signal: AbortSignal.timeout(5000) }
    );
    if (dzRes.ok) {
      const data = (await dzRes.json()) as {
        data?: Array<{ title?: string; preview?: string; artist?: { name?: string } }>;
      };
      const t = data.data?.[0];
      if (t?.preview) {
        return {
          url: t.preview,
          title: t.title || cleanedMusicQuery,
          subtitle: `${t.artist?.name || ''} (مقطع معاينة 30 ثانية)`.trim(),
          kind: 'music',
          source: 'Deezer',
        };
      }
    }
  } catch {
    // ignore
  }

  throw new Error(`لم أجد صوتاً لـ «${cleanedMusicQuery}».`);
}

function startTrackOnSession(session: GuildVoiceSession, track: QueuedTrack): NowPlayingInfo {
  killFfmpeg(session);
  const seekSec = track.kind !== 'radio' && track.seekSeconds && track.seekSeconds > 2 ? Math.floor(track.seekSeconds) : 0;
  const ffmpegArgs = [
    '-hide_banner',
    '-loglevel', 'error',
    '-user_agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    '-reconnect', '1',
    '-reconnect_streamed', '1',
    '-reconnect_delay_max', '5',
    '-rw_timeout', '15000000',
    ...(track.kind === 'radio' ? ['-reconnect_at_eof', '1'] : []),
    ...(seekSec > 0 ? ['-ss', String(seekSec)] : []),
    '-i', track.url,
    '-vn',
    '-f', 's16le',
    '-ar', '48000',
    '-ac', '2',
    'pipe:1',
  ];

  const ffmpeg = spawn('ffmpeg', ffmpegArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
  session.ffmpeg = ffmpeg;
  let ffErr = '';
  ffmpeg.stderr.on('data', (chunk: Buffer) => {
    ffErr += chunk.toString();
  });
  ffmpeg.stdout.on('error', () => {});
  ffmpeg.on('error', (err) => {
    console.error('[STAR VICE Voice] FFmpeg error:', err.message);
  });
  ffmpeg.once('close', (code) => {
    if (session.ffmpeg !== ffmpeg) return;
    if (track.url.startsWith('/tmp/tiro_audio_')) {
      try {
        fs.unlinkSync(track.url);
      } catch {
        // ignore
      }
    }
    if (code && code !== 0 && !session.manualStop && !session.manualLeave && !session.isSpeakingTts) {
      console.warn(`[STAR VICE Voice] Track "${track.title}" ended unexpectedly (code=${code}): ${ffErr.trim()}`);
      if (!track.retriedOnce && session.activeTrack) {
        const elapsed = getTrackElapsedSeconds(session.activeTrack);
        console.info(`[STAR VICE Voice] Auto-retrying "${track.title}" from ${elapsed}s`);
        setTimeout(() => {
          if (!session.manualStop && !session.manualLeave && !session.isSpeakingTts) {
            startTrackOnSession(session, { ...track, seekSeconds: elapsed, retriedOnce: true });
          }
        }, 800);
      }
    }
  });

  const resource = createAudioResource(ffmpeg.stdout, {
    inputType: StreamType.Raw,
    inlineVolume: true,
  });
  resource.volume?.setVolume(0.75);

  const tracked: QueuedTrack = {
    ...track,
    seekSeconds: seekSec,
    startedAtMs: Date.now(),
  };

  const info: NowPlayingInfo = {
    title: tracked.title,
    subtitle: tracked.subtitle,
    kind: tracked.kind,
    source: tracked.source,
    channelId: session.channelId,
    channelName: session.channelName,
    startedAt: new Date().toISOString(),
    paused: false,
  };
  session.activeTrack = tracked;
  session.nowPlaying = info;
  session.connection.subscribe(session.player);
  session.player.play(resource);
  return info;
}

export async function playAudioInGuild(
  guild: Guild,
  query: string,
  explicitKind?: string,
  options?: {
    enqueue?: boolean;
    queries?: string[];
    count?: number;
    reciter?: string;
    targetVoiceChannelId?: string;
  }
): Promise<{
  ok: boolean;
  error?: string;
  needsVoiceFirst?: boolean;
  nowPlaying?: NowPlayingInfo;
  queuedTitles?: string[];
  totalQueued?: number;
}> {
  // Auto-join explicit target voice channel if specified (e.g. "شغل هذا الملف في روم موسيقى")
  if (options?.targetVoiceChannelId) {
    const targetVc =
      guild.channels.cache.get(options.targetVoiceChannelId) ??
      (await guild.channels.fetch(options.targetVoiceChannelId).catch(() => null));
    if (targetVc && targetVc.isVoiceBased()) {
      const joinedTarget = await joinGuildVoiceChannel(guild, targetVc, false);
      if (!joinedTarget.ok) {
        return { ok: false, error: `تعذر دخول الروم الصوتي المحدد: ${joinedTarget.error}` };
      }
    } else {
      return { ok: false, error: 'لم أجد الروم الصوتي المحدد لتشغيل الملف فيه.' };
    }
  }

  const voiceState = isBotInVoiceChannel(guild);
  if (!voiceState.connected || !voiceState.channelId) {
    return {
      ok: false,
      needsVoiceFirst: true,
      error: 'ادخل روم صوتي وقل «ادخل الروم الصوتي» أولاً أو حدد اسم الروم الصوتي.',
    };
  }

  let session = sessions.get(guild.id);
  if (!session || session.connection.state.status === VoiceConnectionStatus.Destroyed) {
    const vc = guild.channels.cache.get(voiceState.channelId);
    if (!vc || !vc.isVoiceBased()) {
      return {
        ok: false,
        needsVoiceFirst: true,
        error: 'تعذر الوصول للروم الصوتي الحالي.',
      };
    }
    const joined = await joinGuildVoiceChannel(guild, vc, false);
    if (!joined.ok) {
      return { ok: false, error: `تعذر تجهيز الاتصال الصوتي: ${joined.error}` };
    }
    session = sessions.get(guild.id)!;
  }

  const tracksToAdd: QueuedTrack[] = [];
  const reciterSuffix = options?.reciter ? ` ${options.reciter}` : '';

  if (options?.queries && options.queries.length > 0) {
    for (const item of options.queries.slice(0, 20)) {
      try {
        const resolved = await resolveStreamUrl(`${item}${reciterSuffix}`, explicitKind);
        tracksToAdd.push(resolved);
      } catch {
        // skip invalid item gracefully
      }
    }
  } else if (options?.count && options.count > 1 && isQuranQuery(`${query}${reciterSuffix}`, explicitKind)) {
    const startSurah = findSurah(query);
    const startIdx = startSurah ? startSurah.number - 1 : 0;
    const total = Math.min(Math.max(2, Math.floor(options.count)), 20);
    const reciter = findReciter(`${query}${reciterSuffix}`);
    for (let i = 0; i < total && startIdx + i < SURAHS.length; i++) {
      const idx = startIdx + i;
      const padded = String(idx + 1).padStart(3, '0');
      tracksToAdd.push({
        url: `${reciter.baseUrl}/${padded}.mp3`,
        title: `سورة ${SURAHS[idx][0]}`,
        subtitle: `بصوت القارئ ${reciter.nameAr}`,
        kind: 'quran',
        source: 'mp3quran.net',
      });
    }
  } else {
    try {
      const resolved = await resolveStreamUrl(`${query}${reciterSuffix}`, explicitKind);
      tracksToAdd.push(resolved);
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'تعذر العثور على المقطع الصوتي.',
      };
    }
  }

  if (tracksToAdd.length === 0) {
    return { ok: false, error: 'لم أجد مقاطع صوتية صالحة.' };
  }

  const shouldEnqueueOnly = Boolean(options?.enqueue && session.nowPlaying);

  if (shouldEnqueueOnly) {
    session.queue.push(...tracksToAdd);
    return {
      ok: true,
      nowPlaying: session.nowPlaying!,
      queuedTitles: tracksToAdd.map((t) => t.title),
      totalQueued: session.queue.length,
    };
  }

  const [first, ...rest] = tracksToAdd;
  if (rest.length > 0) {
    session.queue.push(...rest);
  }
  session.manualStop = Boolean(session.nowPlaying);
  try {
    session.player.stop(true);
  } catch {
    // ignore
  }
  session.manualStop = false;
  const info = startTrackOnSession(session, first);

  return {
    ok: true,
    nowPlaying: info,
    queuedTitles: rest.map((t) => t.title),
    totalQueued: session.queue.length,
  };
}

export function skipAudioInGuild(guildId: string): { ok: boolean; skipped?: string; next?: NowPlayingInfo | null } {
  const session = sessions.get(guildId);
  if (!session || !session.nowPlaying) return { ok: false };
  const skipped = session.nowPlaying.title;
  session.manualStop = false;
  if (session.queue.length > 0) {
    const next = session.queue.shift()!;
    const info = startTrackOnSession(session, next);
    return { ok: true, skipped, next: info };
  }
  killFfmpeg(session);
  session.nowPlaying = null;
  session.activeTrack = null;
  session.player.stop(true);
  return { ok: true, skipped, next: null };
}

export function getVoiceQueueInfo(guildId: string): { nowPlaying: NowPlayingInfo | null; queue: string[] } {
  const session = sessions.get(guildId);
  if (!session) return { nowPlaying: null, queue: [] };
  return {
    nowPlaying: session.nowPlaying,
    queue: session.queue.map((t) => t.title),
  };
}

export function stopAudioInGuild(guildId: string): boolean {
  const session = sessions.get(guildId);
  if (!session) return false;
  session.manualStop = true;
  session.queue = [];
  killFfmpeg(session);
  session.nowPlaying = null;
  session.activeTrack = null;
  session.player.stop(true);
  return true;
}

export function pauseAudioInGuild(guildId: string): boolean {
  const session = sessions.get(guildId);
  if (!session || !session.nowPlaying) return false;
  const paused = session.player.pause(true);
  if (paused) session.nowPlaying.paused = true;
  return paused;
}

export function resumeAudioInGuild(guildId: string): boolean {
  const session = sessions.get(guildId);
  if (!session || !session.nowPlaying) return false;
  const resumed = session.player.unpause();
  if (resumed) session.nowPlaying.paused = false;
  return resumed;
}

export function interruptVoiceOutputInGuild(guildId: string): boolean {
  const session = sessions.get(guildId);
  if (!session) return false;
  session.ttsRunId++;
  session.voiceTurnQueue = [];
  session.isSpeakingTts = false;
  session.speakingTtsStartedAt = 0;
  session.expectedTtsDurationMs = 0;
  if (session.ttsFfmpeg) {
    try {
      session.ttsFfmpeg.kill('SIGKILL');
    } catch {
      // ignore
    }
    session.ttsFfmpeg = null;
  }
  return true;
}

// ==========================================
// NATIVE DISCORD VOICE MESSAGES (REAL PLAYABLE OGG/OPUS WAVEFORM BUBBLE)
// ==========================================

function computeDiscordWaveformBase64(pcm48kStereoS16: Buffer, buckets = 256): string {
  const bytesPerFrame = 4; // 2 channels * 2 bytes (s16le)
  const totalFrames = Math.floor(pcm48kStereoS16.length / bytesPerFrame);
  const waveform = new Uint8Array(buckets);
  if (totalFrames <= 0) {
    return Buffer.from(waveform).toString('base64');
  }

  let maxRms = 1;
  const rmsValues = new Float64Array(buckets);
  for (let b = 0; b < buckets; b++) {
    const startFrame = Math.floor((b * totalFrames) / buckets);
    const endFrame = Math.max(startFrame + 1, Math.floor(((b + 1) * totalFrames) / buckets));
    // Sample up to 400 frames per bucket for speed
    const step = Math.max(1, Math.floor((endFrame - startFrame) / 400));
    let sumSq = 0;
    let count = 0;
    for (let f = startFrame; f < endFrame && f < totalFrames; f += step) {
      const s = pcm48kStereoS16.readInt16LE(f * bytesPerFrame);
      sumSq += s * s;
      count++;
    }
    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    rmsValues[b] = rms;
    if (rms > maxRms) maxRms = rms;
  }

  for (let b = 0; b < buckets; b++) {
    const scaled = Math.round((rmsValues[b] / maxRms) * 245);
    waveform[b] = Math.max(6, Math.min(255, scaled));
  }
  return Buffer.from(waveform).toString('base64');
}

function encodePcmToOggOpus(
  pcm48kStereoS16: Buffer,
  options?: { isMusic?: boolean }
): Promise<Buffer> {
  const isMusic = Boolean(options?.isMusic);
  return new Promise((resolve, reject) => {
    const ff = spawn(
      'ffmpeg',
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        's16le',
        '-ar',
        '48000',
        '-ac',
        '2',
        '-i',
        'pipe:0',
        '-ac',
        isMusic ? '2' : '1',
        '-c:a',
        'libopus',
        '-b:a',
        isMusic ? '96k' : '48k',
        '-application',
        isMusic ? 'audio' : 'voip',
        '-f',
        'ogg',
        'pipe:1',
      ],
      { stdio: ['pipe', 'pipe', 'pipe'] }
    );

    const chunks: Buffer[] = [];
    let errText = '';
    const timeout = setTimeout(() => {
      try {
        ff.kill('SIGKILL');
      } catch {
        // ignore
      }
      reject(new Error('OGG/Opus encoding timed out'));
    }, 30_000);

    ff.stdout.on('data', (d: Buffer) => chunks.push(d));
    ff.stderr.on('data', (d: Buffer) => {
      if (errText.length < 400) errText += d.toString('utf8');
    });
    ff.on('error', (err) => {
      clearTimeout(timeout);
      reject(err);
    });
    ff.on('close', (code) => {
      clearTimeout(timeout);
      const out = Buffer.concat(chunks);
      if (code === 0 && out.length > 200) {
        resolve(out);
      } else {
        reject(new Error(errText.trim() || `ffmpeg opus failed (code ${code})`));
      }
    });

    ff.stdin.on('error', () => {
      // ignore EPIPE if process exits early
    });
    ff.stdin.end(pcm48kStereoS16);
  });
}

export function encodePcmToMp3Buffer(pcm48kStereoS16: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const ff = spawn(
      'ffmpeg',
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        's16le',
        '-ar',
        '48000',
        '-ac',
        '2',
        '-i',
        'pipe:0',
        '-c:a',
        'libmp3lame',
        '-b:a',
        '192k',
        '-f',
        'mp3',
        'pipe:1',
      ],
      { stdio: ['pipe', 'pipe', 'pipe'] }
    );
    const chunks: Buffer[] = [];
    let errText = '';
    ff.stdout.on('data', (d: Buffer) => chunks.push(d));
    ff.stderr.on('data', (d: Buffer) => {
      if (errText.length < 400) errText += d.toString('utf8');
    });
    ff.on('error', reject);
    ff.on('close', (code) => {
      const out = Buffer.concat(chunks);
      if (code === 0 && out.length > 200) resolve(out);
      else reject(new Error(errText.trim() || `ffmpeg mp3 failed (code ${code})`));
    });
    ff.stdin.on('error', () => {});
    ff.stdin.end(pcm48kStereoS16);
  });
}

export async function convertMediaBufferTo48kStereoPcm(
  mediaBuffer: Buffer,
  options?: { maxDurationSeconds?: number; startAtSeconds?: number; fadeInOut?: boolean }
): Promise<Buffer> {
  const maxSecs = Math.max(3, Math.min(90, Math.round(options?.maxDurationSeconds ?? 42)));
  const startSecs = Math.max(0, Math.round(options?.startAtSeconds ?? 0));
  const tempIn = path.join(
    '/tmp',
    `tiro_conv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.media`
  );
  try {
    fs.writeFileSync(tempIn, mediaBuffer);
    const rawPcm = await new Promise<Buffer>((resolve, reject) => {
      const args = [
        '-hide_banner',
        '-loglevel',
        'error',
        ...(startSecs > 0 ? ['-ss', String(startSecs)] : []),
        '-i',
        tempIn,
        '-t',
        String(maxSecs),
        '-vn',
        '-ac',
        '2',
        '-ar',
        '48000',
        '-f',
        's16le',
        'pipe:1',
      ];
      const ff = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'pipe'] });
      const chunks: Buffer[] = [];
      let errText = '';
      ff.stdout.on('data', (d: Buffer) => chunks.push(d));
      ff.stderr.on('data', (d: Buffer) => {
        if (errText.length < 400) errText += d.toString('utf8');
      });
      ff.on('error', reject);
      ff.on('close', (code) => {
        const out = Buffer.concat(chunks);
        if (out.length >= 4000) resolve(out);
        else reject(new Error(errText.trim() || `FFmpeg decode failed (code ${code})`));
      });
    });

    if (options?.fadeInOut !== false && rawPcm.length >= 48_000) {
      const totalSamples = Math.floor(rawPcm.length / 4);
      const fadeInSamples = Math.min(totalSamples, Math.floor(48_000 * 0.35));
      const fadeOutSamples = Math.min(totalSamples, Math.floor(48_000 * 1.2));
      for (let i = 0; i < fadeInSamples; i++) {
        const g = i / fadeInSamples;
        const l = Math.round(rawPcm.readInt16LE(i * 4) * g);
        const r = Math.round(rawPcm.readInt16LE(i * 4 + 2) * g);
        rawPcm.writeInt16LE(Math.max(-32768, Math.min(32767, l)), i * 4);
        rawPcm.writeInt16LE(Math.max(-32768, Math.min(32767, r)), i * 4 + 2);
      }
      for (let j = 0; j < fadeOutSamples; j++) {
        const idx = totalSamples - 1 - j;
        if (idx < 0) break;
        const g = j / fadeOutSamples;
        const l = Math.round(rawPcm.readInt16LE(idx * 4) * g);
        const r = Math.round(rawPcm.readInt16LE(idx * 4 + 2) * g);
        rawPcm.writeInt16LE(Math.max(-32768, Math.min(32767, l)), idx * 4);
        rawPcm.writeInt16LE(Math.max(-32768, Math.min(32767, r)), idx * 4 + 2);
      }
    }
    return rawPcm;
  } finally {
    try {
      if (fs.existsSync(tempIn)) fs.unlinkSync(tempIn);
    } catch {
      // ignore
    }
  }
}

export async function synthesizeTtsPcm48k(
  text: string,
  options?: { voiceStyle?: string; voiceName?: TiroVoiceName }
): Promise<Buffer> {
  const spoken = cleanTextForVoiceExplanation(text).slice(0, 1200);
  if (!spoken) throw new Error('النص فارغ.');
  const fixedVoice = options?.voiceName || getFixedBotVoiceName();
  const audio = await generateTtsAudioBuffer(spoken, fixedVoice, options?.voiceStyle);
  return convertTo48kStereoPcm(audio.buffer, audio.inputArgs);
}

/**
 * Mixes spoken voice over background music cleanly (ducks music behind speech, swells afterward).
 */
export function mixVoiceOverMusicPcm(voicePcm: Buffer, musicPcm: Buffer): Buffer {
  const voiceSamples = Math.floor(voicePcm.length / 4);
  const musicSamples = Math.floor(musicPcm.length / 4);
  const outSamples = Math.max(voiceSamples, musicSamples);
  const out = Buffer.alloc(outSamples * 4);

  for (let i = 0; i < outSamples; i++) {
    const hasVoice = i < voiceSamples;
    const vxL = hasVoice ? voicePcm.readInt16LE(i * 4) : 0;
    const vxR = hasVoice ? voicePcm.readInt16LE(i * 4 + 2) : 0;
    const mIdx = i % Math.max(1, musicSamples);
    const mxL = musicSamples > 0 ? musicPcm.readInt16LE(mIdx * 4) : 0;
    const mxR = musicSamples > 0 ? musicPcm.readInt16LE(mIdx * 4 + 2) : 0;

    // Duck music smoothly when speech is active (~0.24), bring music up smoothly right after speech (~0.75)
    const musicGain = hasVoice ? 0.24 : 0.72;
    const sumL = Math.round(Math.tanh((vxL * 1.05 + mxL * musicGain) / 32768) * 32000);
    const sumR = Math.round(Math.tanh((vxR * 1.05 + mxR * musicGain) / 32768) * 32000);
    out.writeInt16LE(Math.max(-32768, Math.min(32767, sumL)), i * 4);
    out.writeInt16LE(Math.max(-32768, Math.min(32767, sumR)), i * 4 + 2);
  }
  return out;
}

export async function sendPcmAsDiscordVoiceMessage(
  client: Client,
  channelId: string,
  pcm48kStereoS16: Buffer,
  options?: { replyToMessageId?: string; isMusic?: boolean }
): Promise<{ ok: boolean; durationSecs?: number; messageId?: string; error?: string }> {
  try {
    if (pcm48kStereoS16.length < 4000) {
      return { ok: false, error: 'تعذر توليد مقطع صوتي صالح.' };
    }

    const durationSecs = Number(Math.max(0.5, pcm48kStereoS16.length / (48000 * 2 * 2)).toFixed(2));
    const waveform = computeDiscordWaveformBase64(pcm48kStereoS16, 256);
    const oggBuffer = await encodePcmToOggOpus(pcm48kStereoS16, { isMusic: options?.isMusic });

    // Discord official native Voice Message: flags = 8192 (MessageFlags.IsVoiceMessage)
    const payload: Record<string, unknown> = {
      flags: 8192,
      attachments: [
        {
          id: '0',
          filename: 'voice-message.ogg',
          duration_secs: durationSecs,
          waveform,
        },
      ],
    };
    if (options?.replyToMessageId && /^\d{17,21}$/.test(options.replyToMessageId)) {
      payload.message_reference = { message_id: options.replyToMessageId };
    }

    const result = (await client.rest.post(Routes.channelMessages(channelId), {
      body: payload,
      files: [
        {
          name: 'voice-message.ogg',
          data: oggBuffer,
          contentType: 'audio/ogg',
        },
      ],
    })) as { id?: string };

    return { ok: true, durationSecs, messageId: result?.id };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function sendDiscordVoiceMessage(
  client: Client,
  channelId: string,
  text: string,
  options?: { replyToMessageId?: string; voiceStyle?: string; voiceName?: TiroVoiceName }
): Promise<{ ok: boolean; durationSecs?: number; messageId?: string; error?: string }> {
  const spoken = cleanTextForVoiceExplanation(text).slice(0, 1200);
  if (!spoken) {
    return { ok: false, error: 'النص المطلوب تحويله إلى رسالة صوتية فارغ.' };
  }

  try {
    const fixedVoice = options?.voiceName || getFixedBotVoiceName();
    const audio = await generateTtsAudioBuffer(spoken, fixedVoice, options?.voiceStyle);
    const pcm = await convertTo48kStereoPcm(audio.buffer, audio.inputArgs);
    return await sendPcmAsDiscordVoiceMessage(client, channelId, pcm, {
      replyToMessageId: options?.replyToMessageId,
      isMusic: false,
    });
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

