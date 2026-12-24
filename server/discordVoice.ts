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
  type Client,
  type Guild,
  type VoiceBasedChannel,
  type VoiceState,
} from 'discord.js';
import sodium from 'libsodium-wrappers';
import prism from 'prism-media';
import ytSearch from 'yt-search';
import { Ytdl, chooseFormat } from '@distube/ytdl-core';
import { db } from './db.ts';
import { getUserTiroVoice, type TiroVoiceName } from './tiroSharedMemory.ts';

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
  isSpeakingTts: boolean;
  speakingTtsStartedAt: number;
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

const RECITERS: Array<{ id: string; nameAr: string; aliases: RegExp; baseUrl: string }> = [
  {
    id: 'afs',
    nameAr: 'مشاري العفاسي',
    aliases: /(العفاسي|مشاري|afasy|alafasy|mishary)/i,
    baseUrl: 'https://cdn.mp3quran.net/audio/mishary-alafasy/r1',
  },
  {
    id: 'maher',
    nameAr: 'ماهر المعيقلي',
    aliases: /(ماهر|المعيقلي|maher|muaiqly)/i,
    baseUrl: 'https://cdn.mp3quran.net/audio/maher-muaiqly/r1',
  },
  {
    id: 'yasser',
    nameAr: 'ياسر الدوسري',
    aliases: /(ياسر|الدوسري|yasser|dosari)/i,
    baseUrl: 'https://server11.mp3quran.net/yasser',
  },
  {
    id: 'sds',
    nameAr: 'عبدالرحمن السديس',
    aliases: /(السديس|سديس|sudais)/i,
    baseUrl: 'https://server11.mp3quran.net/sds',
  },
  {
    id: 'basit',
    nameAr: 'عبدالباسط عبدالصمد',
    aliases: /(عبد\s*الباسط|الباسط|basit)/i,
    baseUrl: 'https://server7.mp3quran.net/basit',
  },
  {
    id: 's_gmd',
    nameAr: 'سعد الغامدي',
    aliases: /(الغامدي|سعد|ghamdi|saad)/i,
    baseUrl: 'https://server7.mp3quran.net/s_gmd',
  },
];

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
      prompt: 'Transcribe this audio verbatim.',
    },
    {
      model: 'gemini-helium',
      thinkingLevel: 'minimal',
      prompt:
        'Transcribe ONLY the foreground human speaker words verbatim in Arabic or English. Return empty string if only silence/noise.',
    },
    {
      model: 'gemini-3.5-flash-lite',
      thinkingLevel: 'minimal',
      prompt:
        'Transcribe ONLY the foreground human speaker words verbatim in Arabic or English. Return empty string if only silence/noise.',
    },
    {
      model: 'gemini-3-flash-preview',
      thinkingLevel: 'minimal',
      prompt:
        'Transcribe ONLY the foreground human speaker words verbatim in Arabic or English. Return empty string if only silence/noise.',
    },
    {
      model: 'gemini-3.1-flash-lite-preview',
      thinkingLevel: 'minimal',
      prompt:
        'Transcribe ONLY the foreground human speaker words verbatim in Arabic or English. Return empty string if only silence/noise.',
    },
    {
      model: 'gemini-4-hydrogen',
      thinkingLevel: 'low',
      prompt:
        'Transcribe ONLY the foreground human speaker words verbatim in Arabic or English. Return empty string if only silence/noise.',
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
    const timer = setTimeout(() => controller.abort(new Error(`STT timeout after 9500ms (${c.model})`)), 9_500);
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
        { maxRetries: 0, timeout: 9_500, signal: controller.signal }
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

function attachVoiceReceiver(session: GuildVoiceSession): void {
  const receiver = session.connection.receiver;
  receiver.speaking.on('start', (userId) => {
    const nowMs = Date.now();
    // Self-heal stale locks so voice chat can never freeze permanently
    if (session.isSpeakingTts && session.speakingTtsStartedAt > 0 && nowMs - session.speakingTtsStartedAt > 32_000) {
      session.isSpeakingTts = false;
      session.speakingTtsStartedAt = 0;
    }
    if (session.isListening && session.listeningStartedAt > 0 && nowMs - session.listeningStartedAt > 10_000) {
      session.isListening = false;
      session.listeningStartedAt = 0;
    }

    if (
      session.manualLeave ||
      !session.voiceChatEnabled ||
      session.isSpeakingTts ||
      session.isListening ||
      !voiceSpeechHandler
    ) {
      return;
    }

    const cachedMember = session.guild.members.cache.get(userId);
    if (cachedMember?.user.bot || userId === session.guild.client.user?.id) return;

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

    // Ultra-snappy adaptive VAD constants for fast voice commands + immediate interruption
    const BASE_SPEECH_RMS = 105;
    const MIN_PEAK_RMS = 95;
    const END_OF_SPEECH_MS = 280;
    const NO_SPEECH_ABORT_MS = 900;

    const opusStream = receiver.subscribe(userId, {
      end: {
        behavior: EndBehaviorType.AfterSilence,
        duration: 300,
      },
    });

    const DecoderCtor = (prism as unknown as { opus?: { Decoder: new (opts: any) => any } }).opus?.Decoder;
    if (!DecoderCtor) {
      session.isListening = false;
      session.listeningStartedAt = 0;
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
      // Immediately release listening lock so user can interrupt / issue stop commands mid-turn!
      session.isListening = false;
      session.listeningStartedAt = 0;

      try {
        if (session.manualLeave || !session.voiceChatEnabled) {
          return;
        }
        // Only skip genuine silence / ultra-quiet clicks without calling STT API
        if (pcmChunks.length === 0 || (activeFrames < 2 && peakRms < MIN_PEAK_RMS)) {
          if (totalBytes > 24_000) {
            console.log(
              `[STAR VICE Voice] Ignored low-energy clip (peakRms=${Math.round(peakRms)}, bytes=${totalBytes})`
            );
          }
          return;
        }

        const member =
          session.guild.members.cache.get(userId) ??
          (await session.guild.members.fetch(userId).catch(() => null));
        if (member?.user.bot) return;

        // Trim leading & trailing silence relative to the speaker's own peak level
        const trimThreshold = Math.max(85, peakRms * 0.16);
        let firstIdx = -1;
        let lastIdx = -1;
        for (let i = 0; i < chunkRms.length; i++) {
          if (chunkRms[i] >= trimThreshold) {
            if (firstIdx === -1) firstIdx = i;
            lastIdx = i;
          }
        }
        const startIdx = firstIdx >= 0 ? Math.max(0, firstIdx - 8) : 0;
        const endIdx = lastIdx >= firstIdx ? Math.min(pcmChunks.length, lastIdx + 10) : pcmChunks.length;
        const trimmedStereo = Buffer.concat(pcmChunks.slice(startIdx, endIdx));

        // Require at least ~0.09s of trimmed speech audio
        if (trimmedStereo.length < 16_000) {
          return;
        }

        // Downsample 48kHz stereo -> 16kHz mono (6x smaller upload, faster STT)
        const mono16k = downsample48kStereoTo16kMono(trimmedStereo);
        const wavBuffer = buildWavBufferFromPcm(mono16k, 16000, 1, 16);
        const t0 = Date.now();

        const { text: rawTranscript, modelUsed } = await transcribeVoiceBuffer(wavBuffer);
        const transcript = rawTranscript.trim();
        if (!transcript || /^EMPTY$/i.test(transcript) || NOISE_ONLY_REGEX.test(transcript)) {
          console.log(
            `[STAR VICE Voice] Empty/noise STT (${Date.now() - t0}ms via ${modelUsed} | peakRms=${Math.round(peakRms)} | raw="${transcript}")`
          );
          return;
        }

        console.log(
          `[STAR VICE Voice] Heard (${Date.now() - t0}ms STT via ${modelUsed} | peakRms=${Math.round(peakRms)} | ${session.guild.name} / ${member?.user.tag || userId}): "${transcript}"`
        );

        if (session.manualLeave || !voiceSpeechHandler) return;
        const tReplyStart = Date.now();
        const reply = await voiceSpeechHandler(
          session.guild,
          userId,
          session.channelId,
          transcript,
          { isPlayingAudio: startedWhilePlaying || Boolean(session.nowPlaying) }
        );
        if (reply && !session.manualLeave) {
          console.log(`[STAR VICE Voice] Reply ready in ${Date.now() - tReplyStart}ms`);
          const speakRes = await speakTextInVoiceGuild(session.guild.id, reply, {
            allowDuringPlayback: true,
            userId,
          });
          if (!speakRes.ok) {
            console.warn('[STAR VICE Voice] Could not speak reply:', speakRes.error);
          }
        }
      } catch (err) {
        console.warn(
          '[STAR VICE Voice Chat] STT/Reply skipped:',
          err instanceof Error ? err.message : err
        );
      } finally {
        session.isListening = false;
      }
    };

    silenceTimer = setInterval(() => {
      if (finished) {
        clearTimers();
        return;
      }
      const now = Date.now();
      // Abort early if mic opened from pure silence / low hum with no real speech
      if (activeFrames === 0 && peakRms < MIN_PEAK_RMS && now - startedAt > NO_SPEECH_ABORT_MS) {
        void finalizeCapture();
        return;
      }
      // Once foreground speaker pauses >= 260ms relative to their own voice level, finalize immediately
      if (activeFrames >= 2 && lastActiveAt > 0 && now - lastActiveAt >= END_OF_SPEECH_MS) {
        void finalizeCapture();
      }
    }, 45);

    // Hard cap per spoken turn so continuous chatter never blocks replies past 7s
    const safetyTimeout = setTimeout(() => {
      void finalizeCapture();
    }, 7_000);

    opusStream.pipe(decoder);

    decoder.on('data', (chunk: Buffer) => {
      if (finished) return;
      pcmChunks.push(chunk);
      totalBytes += chunk.length;

      const rms = computeStereoPcmRms(chunk);
      chunkRms.push(rms);
      if (rms > peakRms) peakRms = rms;

      // Adaptive cutoff: quiet mics still pass BASE_SPEECH_RMS (160),
      // while loud mics ignore low background hum below ~22% of peak volume.
      const adaptiveThreshold = Math.max(BASE_SPEECH_RMS, peakRms * 0.22);
      if (rms >= adaptiveThreshold) {
        activeFrames++;
        lastActiveAt = Date.now();
      } else if (rms >= BASE_SPEECH_RMS && activeFrames === 0) {
        activeFrames++;
        lastActiveAt = Date.now();
      }

      // Safety cap at ~7s of 48kHz stereo PCM (~1.35 MB)
      if (totalBytes >= 1_350_000) {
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

async function generateTtsAudioBuffer(
  text: string,
  preferredVoice?: TiroVoiceName
): Promise<CachedTtsAudio> {
  const isArabic = /[\u0600-\u06FF]/.test(text);
  const voiceName: TiroVoiceName = preferredVoice || getUserTiroVoice();
  const cacheKey = `${voiceName}:${isArabic ? 'ar' : 'en'}:${text.trim()}`;
  const cached = ttsAudioCache.get(cacheKey);
  if (cached) return cached;

  // Prefer gemini-3.8-flash-tts first (active quota), then lite TTS, then gemini-4-live exact same voice!
  const models: Array<'gemini-3.8-flash-tts' | 'gemini-3.8-flash-lite-tts'> = [
    'gemini-3.8-flash-tts',
    'gemini-3.8-flash-lite-tts',
  ];
  const now = Date.now();
  let lastError: unknown = null;

  for (const model of models) {
    const cooldownUntil = ttsModelCooldownUntil.get(model) ?? 0;
    if (cooldownUntil > now) {
      continue;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error(`TTS timeout after 6000ms (${model})`)), 6_000);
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
                  style: 'Natural, friendly, warm conversational assistant',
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
        { maxRetries: 0, timeout: 6_000, signal: controller.signal }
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

  // Exact same Gemini Live voice (Zephyr/Puck/Charon/Fenrir/Kore) fallback!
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

  if (session.selfMute) {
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

  const cleanSpeech = text
    .replace(/https?:\/\/\S+/g, 'رابط')
    .replace(/[*_`~#>]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 420);
  if (!cleanSpeech) return { ok: false, error: 'النص فارغ.' };

  const runId = ++session.ttsRunId;
  session.isSpeakingTts = true;
  session.speakingTtsStartedAt = Date.now();

  try {
    const preferredVoice = getUserTiroVoice(options?.userId);
    const { buffer, inputArgs } = await generateTtsAudioBuffer(cleanSpeech, preferredVoice);
    if (session.manualLeave || session.ttsRunId !== runId) {
      if (session.ttsRunId === runId) {
        session.isSpeakingTts = false;
        session.speakingTtsStartedAt = 0;
      }
      return { ok: false };
    }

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

    console.log(`[STAR VICE Voice] Speaking in ${session.guild.name}/${session.channelName}: "${cleanSpeech.slice(0, 80)}"`);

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
      timer = setTimeout(finish, 25_000);

      session.player.on('stateChange', onState as any);
      session.player.once('error', onPlayerErr);
      ff.once('close', onFfClose);
    });

    if (trackToResume && !session.manualLeave && session.ttsRunId === runId) {
      startTrackOnSession(session, trackToResume);
    }

    return { ok: true };
  } catch (err) {
    if (session.ttsRunId === runId) {
      session.isSpeakingTts = false;
      session.speakingTtsStartedAt = 0;
      session.ttsFfmpeg = null;
    }
    const msg = err instanceof Error ? err.message : 'TTS failed';
    console.warn('[STAR VICE Voice TTS] Failed:', msg);
    return { ok: false, error: msg };
  }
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

  const prev = sessions.get(guild.id);
  if (
    prev &&
    !prev.manualLeave &&
    prev.channelId === voiceChannel.id &&
    prev.connection.state.status !== VoiceConnectionStatus.Destroyed &&
    guild.members.me?.voice.channelId === voiceChannel.id
  ) {
    prev.voiceChatEnabled = true;
    if (prev.selfMute !== selfMute) {
      prev.selfMute = selfMute;
      try {
        prev.connection.rejoin({
          channelId: voiceChannel.id,
          selfDeaf: false,
          selfMute,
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
      selfMute,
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
      selfMute,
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
      isSpeakingTts: false,
      speakingTtsStartedAt: 0,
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
    const surah = findSurah(q) ?? { number: 18, nameAr: 'الكهف' };
    const padded = String(surah.number).padStart(3, '0');
    return {
      url: `${reciter.baseUrl}/${padded}.mp3`,
      title: `سورة ${surah.nameAr}`,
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
      const surah = findSurah(effectiveQuery) ?? { number: 18, nameAr: 'الكهف' };
      const padded = String(surah.number).padStart(3, '0');
      return {
        url: `${reciter.baseUrl}/${padded}.mp3`,
        title: `سورة ${surah.nameAr}`,
        subtitle: `بصوت القارئ ${reciter.nameAr} (${resolvedTitle || 'تلاوة قرآنية'})`,
        kind: 'quran',
        source: 'mp3quran.net',
      };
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
    .replace(/(شغل|اسمعني|موسيقي|موسيقى|اغنيه|أغنية|اغاني|أغاني|انشوده|أنشودة|تراك|play|music|song|track)/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim() || searchQuery;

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
  options?: { enqueue?: boolean; queries?: string[]; count?: number; reciter?: string }
): Promise<{
  ok: boolean;
  error?: string;
  needsVoiceFirst?: boolean;
  nowPlaying?: NowPlayingInfo;
  queuedTitles?: string[];
  totalQueued?: number;
}> {
  const voiceState = isBotInVoiceChannel(guild);
  if (!voiceState.connected || !voiceState.channelId) {
    return {
      ok: false,
      needsVoiceFirst: true,
      error: 'ادخل روم صوتي وقل «ادخل الروم الصوتي» أولاً.',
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
  session.isSpeakingTts = false;
  session.speakingTtsStartedAt = 0;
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
