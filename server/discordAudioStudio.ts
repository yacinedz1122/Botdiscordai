import ytSearch from 'yt-search';
import { Ytdl, chooseFormat } from '@distube/ytdl-core';
import { runUnifiedAi } from './aiCascade.ts';
import {
  convertMediaBufferTo48kStereoPcm,
  encodePcmToMp3Buffer,
} from './discordVoice.ts';
import { searchWebSoundboardSounds } from './discordMediaAssets.ts';

// ==========================================
// 1. FREE AI COMPOSER + STUDIO POLYPHONIC PCM SYNTHESIZER
// ==========================================

export type MusicGenrePreset =
  | 'hiphop'
  | 'lofi'
  | 'synthwave'
  | 'arabic_oriental'
  | 'piano_ambient'
  | 'trap'
  | 'rock_guitar'
  | 'edm';

export type LeadInstrumentKind =
  | 'whistle_gangsta'
  | 'rhodes'
  | 'synth_lead'
  | 'oud_pluck'
  | 'piano'
  | 'bell'
  | 'brass';

export interface MusicArrangementSpec {
  title: string;
  genre: MusicGenrePreset;
  bpm: number;
  rootMidi: number;
  scaleIntervals: number[];
  chordProg: number[][];
  bassPattern: number[];
  leadPattern: number[];
  arpPattern: number[];
  kickPattern: number[];
  snarePattern: number[];
  hatPattern: number[];
  leadInstrument: LeadInstrumentKind;
  swing: number;
}

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function scaleStepToMidi(rootMidi: number, scale: number[], degree: number, octaveOffset = 0): number {
  const len = Math.max(1, scale.length);
  const oct = Math.floor(degree / len) + octaveOffset;
  const idx = ((degree % len) + len) % len;
  return rootMidi + oct * 12 + (scale[idx] ?? 0);
}

function buildFallbackArrangement(prompt: string): MusicArrangementSpec {
  const q = prompt.toLowerCase();
  if (/(عرب|شرق|عود|حجاز|مقام|arab|oriental|oud|desert)/i.test(q)) {
    return {
      title: 'ألحان الصحراء والعود',
      genre: 'arabic_oriental',
      bpm: 96,
      rootMidi: 50, // D3
      scaleIntervals: [0, 1, 4, 5, 7, 8, 10], // Hijaz Maqam
      chordProg: [
        [0, 2, 4],
        [1, 3, 5],
        [0, 2, 4],
        [6, 1, 3],
      ],
      bassPattern: [0, -1, 0, -1, 3, -1, 0, -1, 0, -1, 4, -1, 1, -1, 0, -1],
      leadPattern: [4, -1, 3, 2, 1, -1, 2, 3, 4, 5, 4, 3, 2, 1, 0, -1],
      arpPattern: [0, 2, 4, 2, 1, 3, 5, 3, 0, 2, 4, 2, 6, 1, 3, 1],
      kickPattern: [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0, 0, 0],
      snarePattern: [0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0],
      hatPattern: [0.6, 0.3, 0.7, 0.3, 0.6, 0.3, 0.7, 0.3, 0.6, 0.3, 0.7, 0.3, 0.6, 0.4, 0.8, 0.5],
      leadInstrument: 'oud_pluck',
      swing: 0.08,
    };
  }
  if (/(gta|hip\s*hop|راب|g-?funk|gangsta|west|beat|بيت|راب)/i.test(q)) {
    return {
      title: 'West Coast Street Groove',
      genre: 'hiphop',
      bpm: 92,
      rootMidi: 45, // A2 minor
      scaleIntervals: [0, 2, 3, 5, 7, 8, 10],
      chordProg: [
        [0, 2, 4],
        [5, 0, 2],
        [3, 5, 0],
        [4, 6, 1],
      ],
      bassPattern: [0, -1, -1, 0, -1, -1, 2, -1, 0, -1, 4, -1, 3, -1, 2, -1],
      leadPattern: [7, -1, 6, 4, -1, 2, 4, -1, 5, -1, 4, 2, -1, 0, 2, -1],
      arpPattern: [0, 4, 2, 4, -1, 2, 4, 2, 3, 5, 0, 5, 4, 6, 1, 6],
      kickPattern: [1, 0, 0, 0.75, 0, 0, 0, 0, 1, 0, 0.85, 0, 0, 0, 0.6, 0],
      snarePattern: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0.3],
      hatPattern: [0.7, 0.3, 0.6, 0.3, 0.8, 0.3, 0.6, 0.3, 0.7, 0.3, 0.6, 0.4, 0.8, 0.3, 0.7, 0.4],
      leadInstrument: 'whistle_gangsta',
      swing: 0.16,
    };
  }
  if (/(بيانو|حزين|هادئ|مطر|كلاسيك|piano|sad|calm|emotional|study|lofi|لو\s*فاي)/i.test(q)) {
    return {
      title: 'Midnight Rain & Keys',
      genre: 'lofi',
      bpm: 78,
      rootMidi: 48, // C3
      scaleIntervals: [0, 2, 3, 5, 7, 8, 10],
      chordProg: [
        [0, 2, 4, 6],
        [5, 0, 2, 4],
        [3, 5, 0, 2],
        [4, 6, 1, 3],
      ],
      bassPattern: [0, -1, -1, -1, -1, -1, 2, -1, 5, -1, -1, -1, 4, -1, -1, -1],
      leadPattern: [4, -1, 6, -1, 4, 3, 2, -1, 2, -1, 4, 3, 0, -1, -1, -1],
      arpPattern: [0, 2, 4, 6, 5, 0, 2, 4, 3, 5, 0, 2, 4, 6, 1, 3],
      kickPattern: [0.9, 0, 0, 0, 0, 0, 0.65, 0, 0.85, 0, 0, 0, 0, 0, 0, 0],
      snarePattern: [0, 0, 0, 0, 0.75, 0, 0, 0, 0, 0, 0, 0, 0.75, 0, 0, 0],
      hatPattern: [0.4, 0.2, 0.4, 0.2, 0.45, 0.2, 0.4, 0.2, 0.4, 0.2, 0.4, 0.2, 0.45, 0.2, 0.4, 0.2],
      leadInstrument: /(بيانو|piano|حزين)/i.test(q) ? 'piano' : 'rhodes',
      swing: 0.2,
    };
  }
  return {
    title: 'Neon Cyberpunk Horizon',
    genre: 'synthwave',
    bpm: 112,
    rootMidi: 45,
    scaleIntervals: [0, 2, 3, 5, 7, 8, 10],
    chordProg: [
      [0, 2, 4],
      [5, 0, 2],
      [2, 4, 6],
      [4, 6, 1],
    ],
    bassPattern: [0, 0, 0, 0, 5, 5, 5, 5, 2, 2, 2, 2, 4, 4, 4, 4],
    leadPattern: [4, -1, 7, 6, 4, -1, 2, 4, 5, -1, 4, 2, 0, -1, 2, -1],
    arpPattern: [0, 2, 4, 7, 0, 2, 4, 7, 5, 0, 2, 4, 4, 6, 1, 4],
    kickPattern: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
    snarePattern: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
    hatPattern: [0.3, 0.7, 0.3, 0.7, 0.3, 0.7, 0.3, 0.7, 0.3, 0.7, 0.3, 0.7, 0.3, 0.7, 0.4, 0.8],
    leadInstrument: 'synth_lead',
    swing: 0.04,
  };
}

function normalizeStepArray(arr: unknown, length: number, minVal: number, maxVal: number, fallback: number[]): number[] {
  if (!Array.isArray(arr) || arr.length === 0) return fallback;
  const out: number[] = [];
  for (let i = 0; i < length; i++) {
    const v = Number(arr[i % arr.length]);
    out.push(Number.isFinite(v) ? Math.max(minVal, Math.min(maxVal, v)) : fallback[i % fallback.length]);
  }
  return out;
}

async function generateArrangementViaAi(prompt: string): Promise<MusicArrangementSpec> {
  const fb = buildFallbackArrangement(prompt);
  try {
    const res = await runUnifiedAi({
      startGeminiModel: 'gemini-3.5-flash-lite',
      thinking_level: 'minimal',
      timeoutMs: 8500,
      system_instruction:
        'You are a music producer & composer. Convert the user music description into a concise JSON musical arrangement. Choose realistic BPM (68-150), Arabic/Western scaleIntervals (e.g. Hijaz [0,1,4,5,7,8,10] or minor [0,2,3,5,7,8,10]), 4 chords of 3 scale degrees each, and 16-step patterns (-1 means rest for bassPattern/leadPattern/arpPattern; 0 to 1 velocity for drums).',
      input: `Compose arrangement JSON for: "${prompt}"`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            genre: {
              type: 'string',
              enum: ['hiphop', 'lofi', 'synthwave', 'arabic_oriental', 'piano_ambient', 'trap', 'rock_guitar', 'edm'],
            },
            bpm: { type: 'number' },
            rootMidi: { type: 'number' },
            scaleIntervals: { type: 'array', items: { type: 'number' } },
            chordProg: { type: 'array', items: { type: 'array', items: { type: 'number' } } },
            bassPattern: { type: 'array', items: { type: 'number' } },
            leadPattern: { type: 'array', items: { type: 'number' } },
            arpPattern: { type: 'array', items: { type: 'number' } },
            kickPattern: { type: 'array', items: { type: 'number' } },
            snarePattern: { type: 'array', items: { type: 'number' } },
            hatPattern: { type: 'array', items: { type: 'number' } },
            leadInstrument: {
              type: 'string',
              enum: ['whistle_gangsta', 'rhodes', 'synth_lead', 'oud_pluck', 'piano', 'bell', 'brass'],
            },
            swing: { type: 'number' },
          },
        },
      },
    });
    const parsed = JSON.parse(res.output_text || '{}') as Partial<MusicArrangementSpec>;
    const validScale =
      Array.isArray(parsed.scaleIntervals) && parsed.scaleIntervals.length >= 5
        ? parsed.scaleIntervals.map((n) => Math.max(0, Math.min(11, Math.round(Number(n) || 0))))
        : fb.scaleIntervals;
    const validChords =
      Array.isArray(parsed.chordProg) && parsed.chordProg.length >= 2
        ? parsed.chordProg.slice(0, 4).map((ch) =>
            Array.isArray(ch) && ch.length >= 2
              ? ch.slice(0, 4).map((d) => Math.max(0, Math.min(14, Math.round(Number(d) || 0))))
              : [0, 2, 4]
          )
        : fb.chordProg;

    return {
      title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim().slice(0, 60) : fb.title,
      genre: parsed.genre || fb.genre,
      bpm: Number.isFinite(Number(parsed.bpm)) ? Math.max(66, Math.min(155, Math.round(Number(parsed.bpm)))) : fb.bpm,
      rootMidi: Number.isFinite(Number(parsed.rootMidi))
        ? Math.max(38, Math.min(64, Math.round(Number(parsed.rootMidi))))
        : fb.rootMidi,
      scaleIntervals: validScale,
      chordProg: validChords,
      bassPattern: normalizeStepArray(parsed.bassPattern, 16, -1, 14, fb.bassPattern).map((n) => Math.round(n)),
      leadPattern: normalizeStepArray(parsed.leadPattern, 16, -1, 18, fb.leadPattern).map((n) => Math.round(n)),
      arpPattern: normalizeStepArray(parsed.arpPattern, 16, -1, 18, fb.arpPattern).map((n) => Math.round(n)),
      kickPattern: normalizeStepArray(parsed.kickPattern, 16, 0, 1, fb.kickPattern),
      snarePattern: normalizeStepArray(parsed.snarePattern, 16, 0, 1, fb.snarePattern),
      hatPattern: normalizeStepArray(parsed.hatPattern, 16, 0, 1, fb.hatPattern),
      leadInstrument: parsed.leadInstrument || fb.leadInstrument,
      swing: Number.isFinite(Number(parsed.swing)) ? Math.max(0, Math.min(0.3, Number(parsed.swing))) : fb.swing,
    };
  } catch {
    return fb;
  }
}

/**
 * Polyphonic Studio Stereo Synthesizer (48kHz stereo Float -> Int16 PCM).
 */
export function renderArrangementToPcm48k(
  spec: MusicArrangementSpec,
  durationSeconds = 22
): Buffer {
  const sr = 48000;
  const clampedDur = Math.max(8, Math.min(45, durationSeconds));
  const totalSamples = Math.floor(sr * clampedDur);
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);

  const stepDur = 60 / spec.bpm / 4; // 16th note duration in seconds
  const stepSamples = Math.floor(stepDur * sr);
  const totalSteps = Math.ceil(totalSamples / Math.max(1, stepSamples));

  let noiseSeed = 1234567;
  const nextRand = () => {
    noiseSeed = (noiseSeed * 1664525 + 1013904223) >>> 0;
    return (noiseSeed / 0xffffffff) * 2 - 1;
  };

  // Precompute bar step timings with human swing on odd 16th steps
  const stepStartSample = (stepIdx: number): number => {
    const base = stepIdx * stepDur;
    const isOff16th = stepIdx % 2 === 1;
    const swingShift = isOff16th ? spec.swing * stepDur : 0;
    return Math.floor((base + swingShift) * sr);
  };

  // Helper to mix a mono signal into stereo buffer with pan (-1..1)
  const addStereo = (startSample: number, i: number, val: number, pan = 0) => {
    const pos = startSample + i;
    if (pos < 0 || pos >= totalSamples) return;
    const p = Math.max(-1, Math.min(1, pan));
    left[pos] += val * (0.5 * (1 - p) * 1.4);
    right[pos] += val * (0.5 * (1 + p) * 1.4);
  };

  let prevLeadFreq = midiToFreq(scaleStepToMidi(spec.rootMidi, spec.scaleIntervals, 4, 1));

  for (let step = 0; step < totalSteps; step++) {
    const s0 = stepStartSample(step);
    if (s0 >= totalSamples) break;
    const barIdx = Math.floor(step / 16);
    const stepInBar = step % 16;

    // 1. CHORD PAD / ELECTRIC PIANO (every bar start, or half-bar)
    if (stepInBar === 0 || stepInBar === 8) {
      const chord = spec.chordProg[barIdx % spec.chordProg.length] || [0, 2, 4];
      const chordLen = Math.min(totalSamples - s0, Math.floor(stepDur * 8 * sr));
      const panSpread = [-0.25, 0.25, -0.15, 0.15];
      for (let cIdx = 0; cIdx < chord.length; cIdx++) {
        const midi = scaleStepToMidi(spec.rootMidi, spec.scaleIntervals, chord[cIdx], 1);
        const f = midiToFreq(midi);
        const fDetune = f * 1.0025;
        const pan = panSpread[cIdx % panSpread.length];
        for (let i = 0; i < chordLen; i++) {
          const t = i / sr;
          const env = Math.min(1, t / 0.025) * Math.exp(-t * 1.4);
          const tone =
            (Math.sin(2 * Math.PI * f * t) +
              0.4 * Math.sin(2 * Math.PI * fDetune * t) +
              0.22 * Math.sin(4 * Math.PI * f * t) * Math.exp(-t * 5)) *
            0.095 *
            env;
          addStereo(s0, i, tone, pan);
        }
      }
    }

    // 2. BASSLINE (warm saturated sub + low harmonics)
    const bassDeg = spec.bassPattern[stepInBar];
    if (bassDeg >= 0) {
      const fBass = midiToFreq(scaleStepToMidi(spec.rootMidi, spec.scaleIntervals, bassDeg, 0));
      const bassLen = Math.min(totalSamples - s0, Math.floor(stepDur * 2.2 * sr));
      for (let i = 0; i < bassLen; i++) {
        const t = i / sr;
        const env = Math.min(1, t / 0.008) * Math.exp(-t * 5.2);
        const raw =
          0.74 * Math.sin(2 * Math.PI * fBass * t) +
          0.22 * Math.sin(4 * Math.PI * fBass * t) +
          0.08 * Math.sin(6 * Math.PI * fBass * t);
        const sig = Math.tanh(raw * 1.35) * 0.28 * env;
        addStereo(s0, i, sig, 0);
      }
    }

    // 3. LEAD MELODY WITH INSTRUMENT CHARACTER & PORTAMENTO
    const leadDeg = spec.leadPattern[stepInBar];
    if (leadDeg >= 0) {
      // Shift octave or vary subtly on repeat bars so it feels human-composed
      const barVariation = barIdx % 4 === 3 && stepInBar >= 12 ? 2 : 0;
      const targetFreq = midiToFreq(
        scaleStepToMidi(spec.rootMidi, spec.scaleIntervals, leadDeg + barVariation, 2)
      );
      const leadLen = Math.min(totalSamples - s0, Math.floor(stepDur * 2.8 * sr));
      let phase = 0;
      for (let i = 0; i < leadLen; i++) {
        const t = i / sr;
        const glideFrac = spec.leadInstrument === 'whistle_gangsta' ? Math.min(1, t / 0.055) : 1;
        const vibrato =
          spec.leadInstrument === 'whistle_gangsta' || spec.leadInstrument === 'synth_lead'
            ? 1 + 0.005 * Math.sin(2 * Math.PI * 5.5 * t) * Math.min(1, t / 0.12)
            : 1;
        const curFreq = (prevLeadFreq + (targetFreq - prevLeadFreq) * glideFrac) * vibrato;
        phase += (2 * Math.PI * curFreq) / sr;

        let wave = 0;
        let decayRate = 3.2;
        if (spec.leadInstrument === 'whistle_gangsta') {
          wave = Math.sin(phase) + 0.12 * Math.sin(phase * 2) + 0.05 * Math.sin(phase * 3);
          decayRate = 2.0;
        } else if (spec.leadInstrument === 'oud_pluck') {
          wave =
            0.55 * Math.sin(phase) +
            0.35 * Math.sin(phase * 2) * Math.exp(-t * 7) +
            0.22 * Math.sin(phase * 3) * Math.exp(-t * 11) +
            0.12 * Math.sin(phase * 4) * Math.exp(-t * 15);
          decayRate = 5.2;
        } else if (spec.leadInstrument === 'bell') {
          wave = Math.sin(phase + 1.4 * Math.sin(phase * 2.5) * Math.exp(-t * 5));
          decayRate = 4.2;
        } else if (spec.leadInstrument === 'piano' || spec.leadInstrument === 'rhodes') {
          wave =
            0.65 * Math.sin(phase) +
            0.3 * Math.sin(phase * 2) * Math.exp(-t * 4) +
            0.15 * Math.sin(phase * 3) * Math.exp(-t * 8);
          decayRate = 3.6;
        } else {
          // synth_lead / brass
          wave = Math.tanh((Math.sin(phase) + 0.45 * Math.sin(phase * 1.004) + 0.25 * Math.sin(phase * 2)) * 1.15);
          decayRate = 2.6;
        }
        const env = Math.min(1, t / 0.012) * Math.exp(-t * decayRate);
        addStereo(s0, i, wave * 0.22 * env, 0.08);
      }
      prevLeadFreq = targetFreq;
    }

    // 4. ARPEGGIO TEXTURE (subtle stereo sparkle)
    const arpDeg = spec.arpPattern[stepInBar];
    if (arpDeg >= 0 && spec.genre !== 'piano_ambient') {
      const fArp = midiToFreq(scaleStepToMidi(spec.rootMidi, spec.scaleIntervals, arpDeg, 2));
      const arpLen = Math.min(totalSamples - s0, Math.floor(stepDur * 1.35 * sr));
      const arpPan = stepInBar % 2 === 0 ? -0.35 : 0.35;
      for (let i = 0; i < arpLen; i++) {
        const t = i / sr;
        const env = Math.min(1, t / 0.004) * Math.exp(-t * 9.5);
        const w = (Math.sin(2 * Math.PI * fArp * t) + 0.25 * Math.sin(4 * Math.PI * fArp * t)) * 0.07 * env;
        addStereo(s0, i, w, arpPan);
      }
    }

    // 5. KICK DRUM
    const kickVel = spec.kickPattern[stepInBar];
    if (kickVel > 0.05) {
      const kickLen = Math.min(totalSamples - s0, Math.floor(0.28 * sr));
      let kPhase = 0;
      for (let i = 0; i < kickLen; i++) {
        const t = i / sr;
        const freq = 42 + 115 * Math.exp(-t * 32);
        kPhase += (2 * Math.PI * freq) / sr;
        const env = Math.exp(-t * 9.5);
        const click = t < 0.006 ? Math.sin(2 * Math.PI * 1200 * t) * 0.2 : 0;
        const sig = Math.tanh((Math.sin(kPhase) + click) * 1.55) * 0.42 * kickVel * env;
        addStereo(s0, i, sig, 0);
      }
    }

    // 6. SNARE / DARBUKA CLAP
    const snareVel = spec.snarePattern[stepInBar];
    if (snareVel > 0.05) {
      const snLen = Math.min(totalSamples - s0, Math.floor(0.22 * sr));
      let lp = 0;
      for (let i = 0; i < snLen; i++) {
        const t = i / sr;
        const n = nextRand();
        lp = lp * 0.68 + n * 0.32;
        const hpNoise = n - lp;
        const body = Math.sin(2 * Math.PI * 185 * Math.exp(-t * 8) * t) * Math.exp(-t * 22);
        const snap = hpNoise * Math.exp(-t * 16);
        const sig = (body * 0.4 + snap * 0.55) * 0.34 * snareVel;
        addStereo(s0, i, sig, -0.05);
      }
    }

    // 7. HI-HAT / PERCUSSION
    const hatVel = spec.hatPattern[stepInBar];
    if (hatVel > 0.05) {
      const hatLen = Math.min(totalSamples - s0, Math.floor(0.08 * sr));
      let prevN = 0;
      for (let i = 0; i < hatLen; i++) {
        const t = i / sr;
        const n = nextRand();
        const hp = n - prevN;
        prevN = n * 0.85;
        const sig = hp * Math.exp(-t * 48) * 0.14 * hatVel;
        addStereo(s0, i, sig, 0.22);
      }
    }
  }

  // Warm Stereo Ping-Pong Delay + Smooth Fade & Limiter
  const delaySamplesL = Math.floor(stepDur * 3 * sr);
  const delaySamplesR = Math.floor(stepDur * 2 * sr);
  const out = Buffer.alloc(totalSamples * 4);
  const fadeOutSamples = Math.floor(sr * 1.4);
  const fadeInSamples = Math.floor(sr * 0.08);

  for (let i = 0; i < totalSamples; i++) {
    const wetL = i >= delaySamplesL ? right[i - delaySamplesL] * 0.19 : 0;
    const wetR = i >= delaySamplesR ? left[i - delaySamplesR] * 0.19 : 0;
    let fade = 1;
    if (i < fadeInSamples) fade = i / fadeInSamples;
    else if (i > totalSamples - fadeOutSamples) fade = Math.max(0, (totalSamples - i) / fadeOutSamples);

    const sL = Math.tanh((left[i] + wetL) * 1.15) * fade;
    const sR = Math.tanh((right[i] + wetR) * 1.15) * fade;
    const i16L = Math.max(-32768, Math.min(32767, Math.round(sL * 30500)));
    const i16R = Math.max(-32768, Math.min(32767, Math.round(sR * 30500)));
    out.writeInt16LE(i16L, i * 4);
    out.writeInt16LE(i16R, i * 4 + 2);
  }

  return out;
}

export async function composeAndSynthesizeMusic(params: {
  prompt: string;
  durationSeconds?: number;
}): Promise<{
  ok: boolean;
  title: string;
  genre: string;
  bpm: number;
  durationSecs: number;
  pcm48kStereo: Buffer;
  mp3Buffer: Buffer;
}> {
  const durationSecs = Math.max(8, Math.min(45, Math.round(params.durationSeconds ?? 22)));
  const arrangement = await generateArrangementViaAi(params.prompt);
  const pcm48kStereo = renderArrangementToPcm48k(arrangement, durationSecs);
  const mp3Buffer = await encodePcmToMp3Buffer(pcm48kStereo);

  return {
    ok: true,
    title: arrangement.title,
    genre: arrangement.genre,
    bpm: arrangement.bpm,
    durationSecs: Number((pcm48kStereo.length / (48000 * 2 * 2)).toFixed(2)),
    pcm48kStereo,
    mp3Buffer,
  };
}

// ==========================================
// 2. ANY SOUND EFFECT OR SPECIFIC MUSIC TRACK SEARCH & SYNTHESIS
// ==========================================

export function isLikelySoundEffectQuery(rawQuery: string): boolean {
  const q = String(rawQuery || '').trim();
  if (!q) return false;
  if (/(موسيقى|اغنية|أغنية|اغاني|ساوند\s*تراك|اوست|تراك|بيانو|عود|عزف|song|music|ost|track|theme\s*song|beat|remix)/i.test(q)) {
    return false;
  }
  return /(?:^|\s)(?:صوت|اصوات|أصوات|مؤثر|مؤثرات|ساوند\s*بورد|ضحكة|ضحك|بكاء|صراخ|انفجار|طلق|رصاص|رعد|مطر|ريح|رياح|بحر|امواج|أمواج|جرس|صفارة|انذار|إنذار|تصفيق|طرق|باب|قط|قطة|كلب|ذئب|اسد|أسد|عصفور|قلب|نبض|سيف|ساعة|قطار|سيارة|محرك|شرطة|ويستد|بروه|sfx|sound\s*effect|soundboard|meme\s*sound|vine\s*boom|bruh|wasted|boom|explosion|rain|thunder|ocean|wind|fire|alarm|siren|bell|ding|chime|applause|clap|laugh|cry|scream|gunshot|laser|heartbeat|glitch|knock|door|cat|dog|wolf|bird)/i.test(
    q
  );
}

function expandMusicSearchAliases(rawQuery: string): string {
  let q = rawQuery
    .replace(
      /(حطلي|حط\s*لي|ارسل|أرسل|اعطني|عطني|جيب\s*لي|جبلي|سو\s*لي|سوي\s*لي|اعمل|في\s*رسالة\s*صوتية|فرسالة\s*صوتية|كرسالة\s*صوتية|رسالة\s*صوتية|فويس\s*نوت|موسيقى|مقطوعة|اغنية|أغنية|تراك|ساوند\s*تراك|صوتية|بدون\s*كلام|voice\s*message|voice\s*note|as\s*a\s*voice\s*message)/gi,
      ' '
    )
    .replace(/\s+/g, ' ')
    .trim();
  if (!q) q = rawQuery.trim();
  if (/^gta\s*sa$/i.test(q) || /\bgta\s*sa\b/i.test(q)) {
    q = q.replace(/\bgta\s*sa\b/gi, 'Grand Theft Auto San Andreas theme song');
  } else if (/\bgta\s*(?:v|5)\b/i.test(q)) {
    q = q.replace(/\bgta\s*(?:v|5)\b/gi, 'Grand Theft Auto V theme song');
  } else if (/\bgta\s*(?:iv|4)\b/i.test(q)) {
    q = q.replace(/\bgta\s*(?:iv|4)\b/gi, 'Grand Theft Auto IV Soviet Connection theme');
  }
  return q.trim();
}

function cleanSoundEffectQuery(rawQuery: string): string {
  const cleaned = rawQuery
    .replace(
      /(حطلي|حط\s*لي|ارسل|أرسل|اعطني|عطني|جيب\s*لي|جبلي|سو\s*لي|سوي\s*لي|في\s*رسالة\s*صوتية|فرسالة\s*صوتية|كرسالة\s*صوتية|رسالة\s*صوتية|فويس\s*نوت|صوت\s+|مؤثر\s*صوتي|ساوند\s*افكت|voice\s*message|sound\s*effect|sfx)/gi,
      ' '
    )
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || rawQuery.trim();
}

async function translateArabicToEnglishAudioKeywords(query: string): Promise<string> {
  if (!/[\u0600-\u06FF]/.test(query)) return query;
  try {
    const res = await runUnifiedAi({
      startGeminiModel: 'gemini-3.5-flash-lite',
      thinking_level: 'minimal',
      timeoutMs: 5000,
      system_instruction:
        'Convert the Arabic audio/music/sound-effect request into 2 to 5 concise English search keywords. Output ONLY the English keywords.',
      input: query,
    });
    const out = (res.output_text || '').replace(/["'`\n\r]+/g, ' ').trim();
    return out.length >= 2 ? out.slice(0, 70) : query;
  } catch {
    return query;
  }
}

async function searchWikimediaCommonsAudio(query: string, limit = 4): Promise<Array<{ title: string; audioUrl: string }>> {
  const cleanQ = query.trim();
  if (!cleanQ) return [];
  try {
    const searchRes = await fetch(
      `https://commons.wikimedia.org/w/api.php?action=query&list=search&srnamespace=6&srlimit=10&format=json&srsearch=${encodeURIComponent(
        `${cleanQ} filetype:audio`
      )}`,
      {
        headers: { 'User-Agent': 'StarViceBot/1.0' },
        signal: AbortSignal.timeout(6500),
      }
    );
    if (!searchRes.ok) return [];
    const sj = (await searchRes.json()) as {
      query?: { search?: Array<{ title?: string }> };
    };
    const titles = (sj.query?.search || [])
      .map((s) => s.title || '')
      .filter((t) => /\.(?:ogg|oga|wav|mp3|flac)$/i.test(t))
      .slice(0, limit);
    if (titles.length === 0) return [];

    const infoRes = await fetch(
      `https://commons.wikimedia.org/w/api.php?action=query&prop=imageinfo&iiprop=url|mime&format=json&titles=${encodeURIComponent(
        titles.join('|')
      )}`,
      {
        headers: { 'User-Agent': 'StarViceBot/1.0' },
        signal: AbortSignal.timeout(6500),
      }
    );
    if (!infoRes.ok) return [];
    const ij = (await infoRes.json()) as {
      query?: {
        pages?: Record<string, { title?: string; imageinfo?: Array<{ url?: string; mime?: string }> }>;
      };
    };
    const out: Array<{ title: string; audioUrl: string }> = [];
    for (const page of Object.values(ij.query?.pages || {})) {
      const url = page.imageinfo?.[0]?.url;
      if (url && /^https?:\/\//i.test(url)) {
        out.push({
          title: (page.title || cleanQ).replace(/^File:/i, '').replace(/\.\w+$/, '').replace(/[_-]+/g, ' '),
          audioUrl: url,
        });
      }
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * Studio Procedural 48kHz Stereo SFX Synthesizer Fallback
 * Ensures ambient / physical / sci-fi sound effects always work even offline/rate-limited.
 */
export function synthesizeSoundEffectPcm48k(prompt: string, durationSeconds = 6): { title: string; pcm48kStereo: Buffer } | null {
  const q = prompt.toLowerCase();
  const sr = 48000;
  let dur = Math.max(1.5, Math.min(20, durationSeconds));
  let kind: 'rain_thunder' | 'explosion' | 'alarm' | 'bell' | 'laser' | 'heartbeat' | 'ocean' | null = null;
  let title = prompt;

  if (/(مطر|عاصف|رعد|برق|rain|storm|thunder)/i.test(q)) {
    kind = 'rain_thunder';
    title = 'صوت مطر ورعد';
    dur = Math.max(6, Math.min(18, dur));
  } else if (/(بحر|امواج|أمواج|محيط|ريح|رياح|ocean|waves|wind)/i.test(q)) {
    kind = 'ocean';
    title = 'صوت أمواج البحر والنسيم';
    dur = Math.max(6, Math.min(18, dur));
  } else if (/(انفجار|قنبلة|بوم|explosion|boom|blast)/i.test(q)) {
    kind = 'explosion';
    title = 'صوت انفجار';
    dur = 3.5;
  } else if (/(انذار|إنذار|صفارة|شرطة|سيرين|alarm|siren|alert)/i.test(q)) {
    kind = 'alarm';
    title = 'صوت إنذار';
    dur = 5;
  } else if (/(جرس|تنبيه|اشعار|إشعار|رنين|bell|chime|ding|notification)/i.test(q)) {
    kind = 'bell';
    title = 'صوت جرس وتنبيه';
    dur = 3;
  } else if (/(ليزر|فضاء|طلق|سلاح|laser|pew|sci-?fi|zap)/i.test(q)) {
    kind = 'laser';
    title = 'صوت ليزر';
    dur = 2.5;
  } else if (/(قلب|نبض|heartbeat|pulse)/i.test(q)) {
    kind = 'heartbeat';
    title = 'صوت نبضات قلب';
    dur = 6;
  }

  if (!kind) return null;

  const totalSamples = Math.floor(sr * dur);
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);

  let seed = 987654321;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };

  let lpL = 0;
  let lpR = 0;
  for (let i = 0; i < totalSamples; i++) {
    const t = i / sr;
    let sL = 0;
    let sR = 0;

    if (kind === 'rain_thunder') {
      const nL = rand();
      const nR = rand();
      lpL = lpL * 0.88 + nL * 0.12;
      lpR = lpR * 0.88 + nR * 0.12;
      const patterL = (nL - lpL * 0.6) * 0.16;
      const patterR = (nR - lpR * 0.6) * 0.16;
      const thunderWindow = Math.max(0, t - 1.2);
      const thunderEnv = t > 1.2 && /(رعد|thunder|عاصف|storm)/i.test(q) ? Math.exp(-thunderWindow * 0.65) : 0;
      const rumble = Math.tanh((lpL * 2.2 + Math.sin(2 * Math.PI * 52 * t) * 0.3) * 1.4) * 0.55 * thunderEnv;
      sL = patterL + rumble;
      sR = patterR + rumble * 0.92;
    } else if (kind === 'ocean') {
      const nL = rand();
      const nR = rand();
      lpL = lpL * 0.95 + nL * 0.05;
      lpR = lpR * 0.95 + nR * 0.05;
      const swell = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(2 * Math.PI * 0.22 * t), 2);
      sL = lpL * swell * 0.65;
      sR = lpR * swell * 0.65;
    } else if (kind === 'explosion') {
      const n = rand();
      lpL = lpL * 0.94 + n * 0.06;
      const crack = n * Math.exp(-t * 14) * 0.5;
      const boom = (Math.sin(2 * Math.PI * (36 + 70 * Math.exp(-t * 18)) * t) * 0.5 + lpL * 2.4) * Math.exp(-t * 1.45);
      sL = Math.tanh((crack + boom) * 1.5) * 0.8;
      sR = sL * 0.96;
    } else if (kind === 'alarm') {
      const sweepFreq = 680 + 260 * Math.sin(2 * Math.PI * 1.8 * t);
      const pulse = Math.sin(2 * Math.PI * sweepFreq * t);
      const s = Math.tanh(pulse * 1.7) * 0.45;
      sL = s;
      sR = s;
    } else if (kind === 'bell') {
      const strike =
        Math.sin(2 * Math.PI * 880 * t) * 0.5 +
        Math.sin(2 * Math.PI * 1318.5 * t) * 0.35 +
        Math.sin(2 * Math.PI * 1760 * t) * 0.2;
      const env = Math.min(1, t / 0.004) * Math.exp(-t * 2.4);
      sL = strike * env * 0.5;
      sR = strike * env * 0.5;
    } else if (kind === 'laser') {
      const localT = t % 0.65;
      const f = 1400 * Math.exp(-localT * 7) + 140;
      const env = Math.exp(-localT * 8) * (t < 2.1 ? 1 : 0);
      sL = Math.tanh(Math.sin(2 * Math.PI * f * localT) * 1.8) * 0.45 * env;
      sR = sL;
    } else if (kind === 'heartbeat') {
      const beatCycle = t % 1.0;
      const lub = beatCycle < 0.22 ? Math.sin(2 * Math.PI * 52 * beatCycle) * Math.exp(-beatCycle * 16) : 0;
      const dubT = beatCycle - 0.25;
      const dub = dubT >= 0 && dubT < 0.25 ? Math.sin(2 * Math.PI * 44 * dubT) * Math.exp(-dubT * 14) * 0.78 : 0;
      sL = Math.tanh((lub + dub) * 2.2) * 0.65;
      sR = sL;
    }

    const fade = Math.min(1, i / (sr * 0.03)) * Math.min(1, (totalSamples - i) / (sr * 0.15));
    left[i] = sL * fade;
    right[i] = sR * fade;
  }

  const out = Buffer.alloc(totalSamples * 4);
  for (let i = 0; i < totalSamples; i++) {
    out.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(left[i] * 30000))), i * 4);
    out.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(right[i] * 30000))), i * 4 + 2);
  }
  return { title, pcm48kStereo: out };
}

function scoreTrackCandidate(queryTokens: string[], title: string, artist = ''): number {
  const hay = `${title} ${artist}`.toLowerCase();
  let score = 0;
  for (const tok of queryTokens) {
    if (hay.includes(tok)) score += 3;
  }
  if (/(official|original|theme\s*song|soundtrack|main\s*theme)/i.test(hay)) score += 4;
  if (/(karaoke|ringtone|8-?bit|tutorial|reaction|how\s*to)/i.test(hay)) score -= 5;
  return score;
}

export async function fetchSpecificMusicAudioBuffer(
  rawQuery: string,
  options?: {
    maxDurationSeconds?: number;
    startAtSeconds?: number;
    directMediaUrl?: string;
    preferSoundEffect?: boolean;
  }
): Promise<{
  ok: boolean;
  title?: string;
  artist?: string;
  source?: string;
  durationSecs?: number;
  pcm48kStereo?: Buffer;
  mp3Buffer?: Buffer;
  error?: string;
}> {
  const sfxMode = options?.preferSoundEffect ?? isLikelySoundEffectQuery(rawQuery);
  const maxDurationSeconds = Math.max(
    3,
    Math.min(90, Math.round(options?.maxDurationSeconds ?? (sfxMode ? 18 : 35)))
  );
  const startAtSeconds = Math.max(0, Math.round(options?.startAtSeconds ?? 0));

  const tryDownloadAndConvert = async (
    downloadUrl: string,
    title: string,
    artist: string,
    source: string
  ) => {
    const res = await fetch(downloadUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return null;
    const arr = await res.arrayBuffer();
    if (arr.byteLength < 800 || arr.byteLength > 28 * 1024 * 1024) return null;
    const rawBuf = Buffer.from(arr);
    const pcm48kStereo = await convertMediaBufferTo48kStereoPcm(rawBuf, {
      maxDurationSeconds,
      startAtSeconds,
      fadeInOut: true,
    });
    const mp3Buffer = await encodePcmToMp3Buffer(pcm48kStereo);
    return {
      ok: true,
      title,
      artist,
      source,
      durationSecs: Number((pcm48kStereo.length / (48000 * 2 * 2)).toFixed(2)),
      pcm48kStereo,
      mp3Buffer,
    };
  };

  if (options?.directMediaUrl && /^https?:\/\//i.test(options.directMediaUrl)) {
    const direct = await tryDownloadAndConvert(
      options.directMediaUrl,
      rawQuery || 'Audio Track',
      'Direct Link',
      'URL'
    ).catch(() => null);
    if (direct) return direct;
  }

  const expandedQuery = sfxMode ? cleanSoundEffectQuery(rawQuery) : expandMusicSearchAliases(rawQuery);
  const englishQuery = await translateArabicToEnglishAudioKeywords(expandedQuery);
  const searchQueries = Array.from(new Set([expandedQuery, englishQuery].filter(Boolean)));
  const tokens = englishQuery
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 2);

  const tryMyInstants = async () => {
    for (const q of searchQueries) {
      const sounds = await searchWebSoundboardSounds(q, 5).catch(() => []);
      for (const s of sounds.slice(0, 3)) {
        const hit = await tryDownloadAndConvert(s.audioUrl, s.title || q, 'MyInstants SFX', 'MyInstants').catch(
          () => null
        );
        if (hit) return hit;
      }
    }
    return null;
  };

  const tryWikimedia = async () => {
    for (const q of searchQueries) {
      const items = await searchWikimediaCommonsAudio(q, 4).catch(() => []);
      for (const item of items.slice(0, 2)) {
        const hit = await tryDownloadAndConvert(item.audioUrl, item.title, 'Wikimedia Commons', 'Wikimedia').catch(
          () => null
        );
        if (hit) return hit;
      }
    }
    return null;
  };

  // For Sound Effects: natural/ambient sounds prefer Wikimedia Commons real audio (then Studio Synth/Archive),
  // whereas meme/comedy/punchy SFX prefer MyInstants first!
  const isAmbientNature = /(مطر|رعد|عاصف|بحر|امواج|أمواج|ريح|رياح|نار|غابة|قلب|نبض|rain|thunder|storm|ocean|waves|wind|fire|forest|heartbeat)/i.test(
    rawQuery
  );
  if (sfxMode) {
    if (isAmbientNature) {
      const wmHit = await tryWikimedia();
      if (wmHit) return wmHit;
      const synth = synthesizeSoundEffectPcm48k(rawQuery, maxDurationSeconds);
      if (synth) {
        const mp3Buffer = await encodePcmToMp3Buffer(synth.pcm48kStereo);
        return {
          ok: true,
          title: synth.title,
          artist: 'Tiro Studio SFX',
          source: 'Studio Synth',
          durationSecs: Number((synth.pcm48kStereo.length / (48000 * 2 * 2)).toFixed(2)),
          pcm48kStereo: synth.pcm48kStereo,
          mp3Buffer,
        };
      }
    } else {
      const miHit = await tryMyInstants();
      if (miHit) return miHit;

      const wmHit = await tryWikimedia();
      if (wmHit) return wmHit;
    }
  }

  // 1. iTunes Search API (official high-quality M4A 30s previews — instant & reliable for music/OSTs)
  for (const q of searchQueries) {
    try {
      const itRes = await fetch(
        `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=music&limit=6`,
        { signal: AbortSignal.timeout(6500) }
      );
      if (itRes.ok) {
        const ij = (await itRes.json()) as {
          results?: Array<{ trackName?: string; artistName?: string; previewUrl?: string }>;
        };
        const ranked = (ij.results || [])
          .filter((r) => Boolean(r.previewUrl))
          .sort(
            (a, b) =>
              scoreTrackCandidate(tokens, b.trackName || '', b.artistName || '') -
              scoreTrackCandidate(tokens, a.trackName || '', a.artistName || '')
          );
        for (const item of ranked.slice(0, 2)) {
          const hit = await tryDownloadAndConvert(
            item.previewUrl!,
            item.trackName || q,
            item.artistName || '',
            'iTunes'
          ).catch(() => null);
          if (hit) return hit;
        }
      }
    } catch {
      // continue
    }
  }

  // 2. Deezer Public Search API
  for (const q of searchQueries) {
    try {
      const dzRes = await fetch(
        `https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=6`,
        { signal: AbortSignal.timeout(6500) }
      );
      if (dzRes.ok) {
        const dj = (await dzRes.json()) as {
          data?: Array<{ title?: string; artist?: { name?: string }; preview?: string }>;
        };
        const ranked = (dj.data || [])
          .filter((r) => Boolean(r.preview))
          .sort(
            (a, b) =>
              scoreTrackCandidate(tokens, b.title || '', b.artist?.name || '') -
              scoreTrackCandidate(tokens, a.title || '', a.artist?.name || '')
          );
        for (const item of ranked.slice(0, 2)) {
          const hit = await tryDownloadAndConvert(
            item.preview!,
            item.title || q,
            item.artist?.name || '',
            'Deezer'
          ).catch(() => null);
          if (hit) return hit;
        }
      }
    } catch {
      // continue
    }
  }

  // 3. Archive.org Audio Library (full official/classic tracks, SFX & game OSTs)
  for (const q of searchQueries) {
    try {
      const arRes = await fetch(
        `https://archive.org/advancedsearch.php?q=${encodeURIComponent(
          `${q} AND mediatype:audio`
        )}&fl[]=identifier,title&rows=4&output=json`,
        { signal: AbortSignal.timeout(6500) }
      );
      if (arRes.ok) {
        const aj = (await arRes.json()) as {
          response?: { docs?: Array<{ identifier?: string; title?: string }> };
        };
        for (const doc of (aj.response?.docs || []).slice(0, 2)) {
          if (!doc.identifier) continue;
          const metaRes = await fetch(`https://archive.org/metadata/${encodeURIComponent(doc.identifier)}`, {
            signal: AbortSignal.timeout(6000),
          }).catch(() => null);
          if (!metaRes || !metaRes.ok) continue;
          const meta = (await metaRes.json()) as {
            files?: Array<{ name?: string; format?: string }>;
          };
          const audioFile = (meta.files || []).find((f) =>
            f.name && /\.(?:mp3|ogg|m4a|flac|wav)$/i.test(f.name)
          );
          if (audioFile?.name) {
            const dlUrl = `https://archive.org/download/${encodeURIComponent(
              doc.identifier
            )}/${encodeURIComponent(audioFile.name)}`;
            const hit = await tryDownloadAndConvert(
              dlUrl,
              doc.title || q,
              'Archive.org',
              'Archive.org'
            ).catch(() => null);
            if (hit) return hit;
          }
        }
      }
    } catch {
      // continue
    }
  }

  // 4. Audius Discovery API
  try {
    const auRes = await fetch(
      `https://discoveryprovider.audius.co/v1/tracks/search?query=${encodeURIComponent(
        englishQuery
      )}&app_name=starvice`,
      { signal: AbortSignal.timeout(6000) }
    );
    if (auRes.ok) {
      const aj = (await auRes.json()) as {
        data?: Array<{ id?: string; title?: string; user?: { name?: string } }>;
      };
      for (const tr of (aj.data || []).slice(0, 2)) {
        if (!tr.id) continue;
        const streamUrl = `https://discoveryprovider.audius.co/v1/tracks/${encodeURIComponent(
          tr.id
        )}/stream?app_name=starvice`;
        const hit = await tryDownloadAndConvert(
          streamUrl,
          tr.title || englishQuery,
          tr.user?.name || 'Audius',
          'Audius'
        ).catch(() => null);
        if (hit) return hit;
      }
    }
  } catch {
    // continue
  }

  // If music search missed, still try MyInstants + Wikimedia SFX as fallback!
  if (!sfxMode) {
    const miHit = await tryMyInstants();
    if (miHit) return miHit;
    const wmHit = await tryWikimedia();
    if (wmHit) return wmHit;
  }

  // 5. YouTube fallback via yt-search + ytdl-core
  try {
    const ytRes = await ytSearch(englishQuery);
    const ytdl = new Ytdl();
    for (const vid of (ytRes.videos || []).slice(0, 2)) {
      if (!vid?.url) continue;
      const info = await ytdl.getInfo(vid.url).catch(() => null);
      if (!info) continue;
      const fmt = chooseFormat(info.formats, {
        quality: 'highestaudio',
        filter: (f: { hasAudio?: boolean }) => Boolean(f?.hasAudio),
      });
      if (fmt?.url) {
        const hit = await tryDownloadAndConvert(
          fmt.url,
          vid.title || englishQuery,
          vid.author?.name || 'YouTube',
          'YouTube'
        ).catch(() => null);
        if (hit) return hit;
      }
    }
  } catch {
    // ignore
  }

  // 6. Procedural Studio SFX Fallback for common ambient/SFX prompts
  const synth = synthesizeSoundEffectPcm48k(rawQuery, maxDurationSeconds);
  if (synth) {
    const mp3Buffer = await encodePcmToMp3Buffer(synth.pcm48kStereo);
    return {
      ok: true,
      title: synth.title,
      artist: 'Tiro Studio SFX',
      source: 'Studio Synth',
      durationSecs: Number((synth.pcm48kStereo.length / (48000 * 2 * 2)).toFixed(2)),
      pcm48kStereo: synth.pcm48kStereo,
      mp3Buffer,
    };
  }

  return {
    ok: false,
    error: `لم أتمكن من العثور على الصوت أو المقطع "${rawQuery}" بصيغة صالحة للإرسال.`,
  };
}

export const fetchAnySoundOrMusicBuffer = fetchSpecificMusicAudioBuffer;

