import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { runUnifiedAi } from './aiCascade.ts';
import { generateCustomImagePng, hasUnthrottledImageEngine } from './discordStudio.ts';
import { synthesizeSpeechAudioForVideo } from './discordVoice.ts';
import {
  critiqueAndLearnImage,
  detectMediaCategory,
  getMediaEvolutionContext,
  recordMediaEvolutionEvent,
} from './discordMediaEvolution.ts';
import { getCharacterVisualAnchorPrompt } from './discordCharacterStudio.ts';

export type VideoAspect = '16:9' | '9:16' | '1:1';

export interface GeneratedVideoArtifact {
  buffer: Buffer;
  filename: string;
  prompt: string;
  aspect: VideoAspect;
  width: number;
  height: number;
  durationSec: number;
  sceneCount: number;
  hasVoiceover: boolean;
  narration?: string;
  qualityScore?: number;
}

export interface GenerateVideoOptions {
  prompt: string;
  aspect?: VideoAspect;
  sceneCount?: number; // 2..4 scenes
  style?: string;
  voiceover?: boolean;
  narrationText?: string;
  referenceImageBuffer?: Buffer | null;
  userId?: string;
  guildId?: string | null;
}

interface StoryboardScene {
  imagePrompt: string;
  motion: 'zoom_in' | 'zoom_out' | 'pan_right' | 'pan_left' | 'impact_shake';
  transition?: 'fade' | 'dissolve' | 'smoothleft' | 'smoothright' | 'wipeleft' | 'wiperight' | 'wipeup';
  hitFlash?: boolean;
}

interface StoryboardPlan {
  masterKeyFramePrompt: string;
  scenes: StoryboardScene[];
  narration: string;
  colorMood?: string;
  directorLesson?: string;
}

const CINEMA_TRANSITIONS: Array<NonNullable<StoryboardScene['transition']>> = [
  'dissolve',
  'smoothleft',
  'fade',
  'smoothright',
];

const ACTION_TRANSITIONS: Array<NonNullable<StoryboardScene['transition']>> = [
  'smoothleft',
  'wipeleft',
  'smoothright',
  'wiperight',
];

const FIGHT_ACTION_RE =
  /قتال|يتقاتل|تقاتل|يتضارب|مضاربة|يتعارك|عراك|هوشة|هوشه|معركة|معركه|ضرب|يلكم|ملاكمة|مصارعة|حرب|هجوم|تصادم|انفجار|اكشن|أكشن|ضد|مواجهة|تحدي|\b(fight|fighting|battle|brawl|duel|vs\.?|versus|combat|clash|punch|kick|boxing|wrestling|war|attack|action|showdown|shootout)\b/i;

function extractCharacterAnchors(prompt: string): string {
  return getCharacterVisualAnchorPrompt(prompt);
}

function isActionFightPrompt(prompt: string): boolean {
  return FIGHT_ACTION_RE.test(prompt);
}

function getDimensionsForAspect(aspect: VideoAspect): { width: number; height: number } {
  // Crisp HD cinema output balanced to fit cleanly under Discord's 9.5MB limit
  if (aspect === '9:16') return { width: 720, height: 1280 };
  if (aspect === '1:1') return { width: 960, height: 960 };
  return { width: 1280, height: 720 };
}

async function planStoryboardWithAi(
  rawPrompt: string,
  sceneCount: number,
  style: string,
  wantsVoiceover: boolean,
  category: string,
  isActionFight: boolean,
  explicitNarration?: string
): Promise<StoryboardPlan> {
  const defaultMotions: StoryboardScene['motion'][] = isActionFight
    ? ['zoom_in', 'pan_right', 'pan_left', 'impact_shake']
    : ['zoom_in', 'pan_right', 'zoom_out', 'pan_left'];
  const transList = isActionFight ? ACTION_TRANSITIONS : CINEMA_TRANSITIONS;
  const isArabic = /[\u0600-\u06FF]/.test(rawPrompt);
  const evoCtx = getMediaEvolutionContext('video', category);
  const charAnchors = extractCharacterAnchors(rawPrompt);

  const evoRulesText = evoCtx.rulesBlock
    ? `\nLearned Cinema Directing Rules:\n${evoCtx.rulesBlock}\n`
    : '';
  const styleClause = style.trim()
    ? `Visual style: ${style.trim()}.`
    : isActionFight
      ? 'Visual style: blockbuster Hollywood action movie frame, gritty dynamic lighting, flying dust particles, intense rim light, motion energy sparks, crisp photorealistic textures.'
      : 'Visual style: high-budget cinematic feature film, rich atmospheric volumetric lighting, photorealistic textures, cohesive color grade.';
  const charClause = charAnchors
    ? `\nMANDATORY CHARACTER APPEARANCE ANCHORS (describe these exact iconic outfits, colors, hats/glasses/hair clearly in every prompt): ${charAnchors}\n`
    : '';
  const fightFramingClause = isActionFight
    ? `\nFor "masterKeyFramePrompt": frame BOTH fighters in an epic wide side-by-side showdown — Fighter A on the LEFT half facing right throwing a punch/stance, Fighter B on the RIGHT half facing left counter-attacking/blocking, dramatic sparks/dust/impact energy exploding right between them, full clear visibility of both faces and iconic outfits, NO text or watermarks.\n`
    : `\nFor "masterKeyFramePrompt": design ONE extraordinary, high-impact wide establishing keyframe that captures the entire story hero, setting, dramatic lighting, and focal detail so close-up crops from left, right, and center each look like distinct movie shots.\n`;

  try {
    const res = await runUnifiedAi({
      startGeminiModel: 'gemini-helium',
      thinking_level: 'low',
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            masterKeyFramePrompt: { type: 'string' },
            colorMood: { type: 'string' },
            directorLesson: { type: 'string' },
            scenes: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  imagePrompt: { type: 'string' },
                  motion: {
                    type: 'string',
                    enum: ['zoom_in', 'zoom_out', 'pan_right', 'pan_left', 'impact_shake'],
                  },
                  transition: {
                    type: 'string',
                    enum: ['fade', 'dissolve', 'smoothleft', 'smoothright', 'wipeleft', 'wiperight', 'wipeup'],
                  },
                },
                required: ['imagePrompt', 'motion'],
              },
            },
            narration: { type: 'string' },
          },
          required: ['masterKeyFramePrompt', 'scenes', 'narration'],
        },
      },
      input:
        `You are an award-winning ${isActionFight ? 'action film & fight choreographer' : 'film director and cinematographer'}.\n` +
        `Plan a breathtaking cinematic video request with:\n` +
        `1) ONE "masterKeyFramePrompt" (max 70 words in English, zero text/watermarks).\n` +
        `2) EXACTLY ${sceneCount} tightly connected "scenes" (max 60 words English each).\n` +
        `${styleClause}${charClause}${fightFramingClause}` +
        `${wantsVoiceover ? `Write an impactful, energetic voiceover "narration" (1-2 crisp sentences, max 28 words) in ${isArabic ? 'Arabic' : 'English'}.` : 'Set "narration" to empty string.'}\n` +
        `Also provide a short reusable "directorLesson" (1 English sentence) to improve future ${category} videos.` +
        evoRulesText +
        `\nVideo Request: ${rawPrompt.slice(0, 480)}`,
    });

    const parsed = JSON.parse((res.output_text || '{}').trim()) as Partial<StoryboardPlan>;
    const validScenes: StoryboardScene[] = Array.isArray(parsed.scenes)
      ? parsed.scenes
          .filter((s) => s && typeof s.imagePrompt === 'string' && s.imagePrompt.trim().length > 8)
          .slice(0, sceneCount)
          .map((s, idx) => ({
            imagePrompt: s.imagePrompt.trim(),
            motion:
              s.motion === 'zoom_in' ||
              s.motion === 'zoom_out' ||
              s.motion === 'pan_right' ||
              s.motion === 'pan_left' ||
              s.motion === 'impact_shake'
                ? s.motion
                : defaultMotions[idx % defaultMotions.length],
            transition:
              s.transition && [...CINEMA_TRANSITIONS, ...ACTION_TRANSITIONS, 'wipeup'].includes(s.transition)
                ? s.transition
                : transList[idx % transList.length],
            hitFlash: isActionFight && idx >= 1,
          }))
      : [];

    const masterPrompt =
      typeof parsed.masterKeyFramePrompt === 'string' && parsed.masterKeyFramePrompt.trim().length > 15
        ? parsed.masterKeyFramePrompt.trim()
        : validScenes[0]?.imagePrompt || '';

    if (masterPrompt && validScenes.length > 0) {
      return {
        masterKeyFramePrompt: masterPrompt,
        scenes: validScenes,
        colorMood: typeof parsed.colorMood === 'string' ? parsed.colorMood.trim() : '',
        directorLesson: typeof parsed.directorLesson === 'string' ? parsed.directorLesson.trim() : '',
        narration:
          explicitNarration?.trim() ||
          (wantsVoiceover && typeof parsed.narration === 'string' ? parsed.narration.trim() : ''),
      };
    }
  } catch {
    // fallback below
  }

  const fallbackMaster = charAnchors
    ? `Epic wide cinematic action showdown: ${charAnchors}, facing off in mid-combat punch clash, left fighter vs right fighter, dramatic sparks and dust clouds in the center, volumetric street lighting, dynamic low angle, gritty movie realism, 8k detail, no text`
    : `${rawPrompt.slice(0, 260)}, wide epic cinematic establishing frame, dramatic volumetric lighting, ultra detailed, film grain, 8k, no text`;

  const fallbackScenes: StoryboardScene[] = Array.from({ length: sceneCount }, (_, idx) => {
    const shotAngles = isActionFight
      ? [
          'wide establishing fight showdown, left and right fighters facing off',
          'intense dynamic close-up of the left fighter swinging a punch with sparks',
          'intense dynamic close-up of the right fighter countering with flying dust',
          'explosive center clash impact frame, shockwave lighting, gritty film realism',
        ]
      : [
          'wide establishing cinematic aerial shot, atmospheric depth',
          'dynamic medium tracking action shot, dramatic rim lighting',
          'razor-sharp close-up hero detail shot, shallow depth of field',
          'epic low-angle finale shot, volumetric light rays',
        ];
    return {
      imagePrompt: `${charAnchors || rawPrompt.slice(0, 220)}, ${shotAngles[idx % shotAngles.length]}, ${style || 'cinematic photorealistic lighting, film grain, 8k detail'}`,
      motion: defaultMotions[idx % defaultMotions.length],
      transition: transList[idx % transList.length],
      hitFlash: isActionFight && idx >= 1,
    };
  });

  return {
    masterKeyFramePrompt: fallbackMaster,
    scenes: fallbackScenes,
    narration: explicitNarration?.trim() || (wantsVoiceover ? rawPrompt.slice(0, 140) : ''),
  };
}

/**
 * Slices one high-resolution master keyframe into 4 distinct cinematic camera angles using sharp.
 * Guarantees multi-shot dynamic storytelling even under strict free 1-image/45s API limits!
 */
export async function sliceMasterFrameIntoCinemaCuts(
  masterBuffer: Buffer,
  outDir: string,
  targetWidth: number,
  targetHeight: number,
  isActionFight: boolean
): Promise<{
  framePaths: string[];
  motions: StoryboardScene['motion'][];
  transitions: Array<NonNullable<StoryboardScene['transition']>>;
  hitFlashes: boolean[];
}> {
  const normalized = await sharp(masterBuffer)
    .resize(targetWidth, targetHeight, { fit: 'cover', position: 'centre' })
    .png()
    .toBuffer();

  const meta = await sharp(normalized).metadata();
  const w = meta.width || targetWidth;
  const h = meta.height || targetHeight;

  const widePath = path.join(outDir, 'cut_0_wide.png');
  fs.writeFileSync(widePath, normalized);

  const cropAndSave = async (
    name: string,
    leftRatio: number,
    topRatio: number,
    widthRatio: number,
    heightRatio: number,
    accentBoost = false
  ): Promise<string> => {
    const cw = Math.max(64, Math.min(w, Math.round(w * widthRatio)));
    const ch = Math.max(64, Math.min(h, Math.round(h * heightRatio)));
    const left = Math.max(0, Math.min(w - cw, Math.round(w * leftRatio)));
    const top = Math.max(0, Math.min(h - ch, Math.round(h * topRatio)));
    let p = sharp(normalized)
      .extract({ left, top, width: cw, height: ch })
      .resize(targetWidth, targetHeight, { kernel: sharp.kernel.lanczos3 });
    if (accentBoost) {
      p = p.modulate({ saturation: 1.15, brightness: 1.04 }).sharpen({ sigma: 0.9, m1: 0.8, m2: 1.9 });
    }
    const outPath = path.join(outDir, name);
    await p.png().toFile(outPath);
    return outPath;
  };

  if (isActionFight) {
    // 4-shot fight montage: Wide face-off -> Left fighter close-up -> Right fighter close-up -> Explosive center clash!
    const leftFighter = await cropAndSave('cut_1_left.png', 0.0, 0.06, 0.58, 0.86, true);
    const rightFighter = await cropAndSave('cut_2_right.png', 0.42, 0.06, 0.58, 0.86, true);
    const centerClash = await cropAndSave('cut_3_clash.png', 0.16, 0.08, 0.68, 0.78, true);
    return {
      framePaths: [widePath, leftFighter, rightFighter, centerClash],
      motions: ['zoom_in', 'pan_right', 'pan_left', 'impact_shake'],
      transitions: ['smoothleft', 'wipeleft', 'smoothright'],
      hitFlashes: [false, true, true, true],
    };
  }

  // 3-shot cinematic montage: Wide establishing -> Hero tight focus -> Smooth pull-back finale
  const heroFocus = await cropAndSave('cut_1_hero.png', 0.14, 0.08, 0.72, 0.80, true);
  const rightDetail = await cropAndSave('cut_2_detail.png', 0.24, 0.10, 0.74, 0.82, false);
  return {
    framePaths: [widePath, heroFocus, rightDetail],
    motions: ['zoom_in', 'pan_right', 'zoom_out'],
    transitions: ['dissolve', 'smoothleft'],
    hitFlashes: [false, false, false],
  };
}

function runFfmpeg(args: string[], timeoutMs = 110_000): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const proc = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    const timer = setTimeout(() => {
      try {
        proc.kill('SIGKILL');
      } catch {
        // ignore
      }
      reject(new Error('FFmpeg render timed out.'));
    }, timeoutMs);

    proc.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
      if (stderr.length > 3500) stderr = stderr.slice(-3500);
    });
    proc.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    proc.once('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`FFmpeg exited with code ${code}: ${stderr.slice(-450)}`));
    });
  });
}

function probeMediaDurationSec(filePath: string): Promise<number> {
  return new Promise<number>((resolve) => {
    const proc = spawn(
      'ffprobe',
      [
        '-v', 'error',
        '-show_entries', 'format=duration',
        '-of', 'default=noprint_wrappers=1:nokey=1',
        filePath,
      ],
      { stdio: ['ignore', 'pipe', 'ignore'] }
    );
    let out = '';
    const timer = setTimeout(() => {
      try {
        proc.kill('SIGKILL');
      } catch {
        // ignore
      }
      resolve(0);
    }, 8_000);
    proc.stdout.on('data', (d: Buffer) => {
      out += d.toString();
    });
    proc.once('close', () => {
      clearTimeout(timer);
      const val = parseFloat(out.trim());
      resolve(Number.isFinite(val) && val > 0 ? val : 0);
    });
    proc.on('error', () => {
      clearTimeout(timer);
      resolve(0);
    });
  });
}

function buildCinemaSceneFilter(
  motion: StoryboardScene['motion'],
  width: number,
  height: number,
  frames: number,
  fps: number,
  options?: { hitFlash?: boolean; isAction?: boolean }
): string {
  // Upscale 1.6x before zoompan so motion is silky with zero aliasing/jitter
  const scaleW = Math.round(width * 1.6);
  const scaleH = Math.round(height * 1.6);
  const step = ((options?.isAction ? 0.24 : 0.16) / Math.max(1, frames)).toFixed(6);

  let zExpr = `min(zoom+${step},${options?.isAction ? '1.26' : '1.18'})`;
  let xExpr = `iw/2-(iw/zoom/2)`;
  let yExpr = `ih/2-(ih/zoom/2)`;

  if (motion === 'zoom_out') {
    zExpr = `if(eq(on,1),1.2,max(zoom-${step},1.0))`;
  } else if (motion === 'pan_right') {
    zExpr = options?.isAction ? '1.20' : '1.15';
    xExpr = `(iw-iw/zoom)*min(on/${Math.max(1, frames)},1)`;
  } else if (motion === 'pan_left') {
    zExpr = options?.isAction ? '1.20' : '1.15';
    xExpr = `(iw-iw/zoom)*(1-min(on/${Math.max(1, frames)},1))`;
  } else if (motion === 'impact_shake') {
    // High-energy action clash: punch zoom + damped camera shake!
    zExpr = `min(1.16+0.12*sin(on*0.25),1.28)`;
    xExpr = `iw/2-(iw/zoom/2)+18*sin(on*1.9)*exp(-on/45)`;
    yExpr = `ih/2-(ih/zoom/2)+12*cos(on*2.3)*exp(-on/45)`;
  }

  const eqFilter = options?.isAction
    ? `eq=contrast=1.11:saturation=1.18:brightness=0.01,`
    : `eq=contrast=1.06:saturation=1.12:brightness=0.01,`;
  const flashFilter = options?.hitFlash
    ? `fade=t=in:st=0:d=0.11:color=white,`
    : '';

  return (
    `scale=${scaleW}:${scaleH}:force_original_aspect_ratio=increase,` +
    `crop=${scaleW}:${scaleH},` +
    `zoompan=z='${zExpr}':x='${xExpr}':y='${yExpr}':d=${frames}:s=${width}x${height}:fps=${fps},` +
    eqFilter +
    `unsharp=3:3:0.55:3:3:0.0,` +
    `vignette=PI/${options?.isAction ? '5' : '6'},` +
    flashFilter +
    `setsar=1,format=yuv420p`
  );
}

/**
 * Generates a cinematic ambient chord pad (or punchy rhythmic bass impact track for fight scenes!)
 * locally via FFmpeg — zero external downloads, zero copyright.
 */
async function createAmbientPadTrack(
  outPath: string,
  durationSec: number,
  isActionFight: boolean
): Promise<boolean> {
  try {
    const dur = Math.max(2, durationSec).toFixed(2);
    const fadeOutStart = Math.max(0.5, durationSec - 1.2).toFixed(2);
    const expr = isActionFight
      ? `0.09*sin(2*PI*55*t)*exp(-3.5*mod(t,0.75))+0.045*sin(2*PI*82.4*t)+0.025*sin(2*PI*164.8*t)`
      : `0.045*sin(2*PI*110*t)+0.032*sin(2*PI*164.81*t)+0.024*sin(2*PI*220*t)+0.016*sin(2*PI*261.63*t)`;
    const lowpassFreq = isActionFight ? 620 : 480;
    await runFfmpeg(
      [
        '-y', '-hide_banner', '-loglevel', 'error',
        '-f', 'lavfi',
        '-i', `aevalsrc='${expr}':s=44100:d=${dur}`,
        '-af', `lowpass=f=${lowpassFreq},afade=t=in:st=0:d=0.6,afade=t=out:st=${fadeOutStart}:d=1.2`,
        '-ac', '2',
        outPath,
      ],
      20_000
    );
    return fs.existsSync(outPath);
  } catch {
    return false;
  }
}

/**
 * Stitches prepared frame paths into a polished 30fps HD MP4 with motion, shake, hit-flash, xfade & audio.
 */
export async function renderCinemaVideoFromFrames(params: {
  tempDir: string;
  framePaths: string[];
  motions: StoryboardScene['motion'][];
  transitions: Array<NonNullable<StoryboardScene['transition']>>;
  hitFlashes?: boolean[];
  width: number;
  height: number;
  fps?: number;
  isActionFight: boolean;
  voicePath?: string | null;
  voiceDurationSec?: number;
}): Promise<{ finalPath: string; totalDurationSec: number; sceneCount: number }> {
  const {
    tempDir,
    framePaths,
    motions,
    transitions,
    hitFlashes = [],
    width,
    height,
    isActionFight,
    voicePath = null,
    voiceDurationSec = 0,
  } = params;
  const fps = params.fps ?? 30;
  const fadeSec = isActionFight ? 0.36 : 0.65;

  const baseSceneSec = isActionFight ? 2.4 : 3.1;
  const minTotalSec = Math.max(
    framePaths.length * baseSceneSec,
    voiceDurationSec > 0 ? voiceDurationSec + 0.8 : 0
  );
  const totalFadeOverlap = Math.max(0, (framePaths.length - 1) * fadeSec);
  const perSceneSec = Math.max(
    isActionFight ? 2.1 : 2.8,
    Math.min(7.0, (minTotalSec + totalFadeOverlap) / framePaths.length)
  );
  const perSceneFrames = Math.round(perSceneSec * fps);
  const totalDurationSec = Number((framePaths.length * perSceneSec - totalFadeOverlap).toFixed(2));

  // Audio bed (warm ambient OR rhythmic bass thump for fights)
  const ambientPath = path.join(tempDir, 'ambient.wav');
  const hasAmbient = await createAmbientPadTrack(ambientPath, totalDurationSec, isActionFight);

  let finalAudioPath: string | null = null;
  if (voicePath && hasAmbient) {
    const mixedPath = path.join(tempDir, 'audio_mix.wav');
    try {
      await runFfmpeg(
        [
          '-y', '-hide_banner', '-loglevel', 'error',
          '-i', voicePath,
          '-i', ambientPath,
          '-filter_complex',
          '[0:a]volume=1.08[vo];[1:a]volume=0.38[bg];[vo][bg]amix=inputs=2:duration=longest:dropout_transition=2[aout]',
          '-map', '[aout]',
          '-ar', '44100', '-ac', '2',
          mixedPath,
        ],
        25_000
      );
      if (fs.existsSync(mixedPath)) finalAudioPath = mixedPath;
    } catch {
      finalAudioPath = voicePath;
    }
  } else if (voicePath) {
    finalAudioPath = voicePath;
  } else if (hasAmbient) {
    finalAudioPath = ambientPath;
  }

  // Render each animated shot clip at 30fps
  const clipPaths: string[] = [];
  for (let i = 0; i < framePaths.length; i++) {
    const clipOut = path.join(tempDir, `clip_${i}.mp4`);
    const vf = buildCinemaSceneFilter(motions[i] || 'zoom_in', width, height, perSceneFrames, fps, {
      hitFlash: Boolean(hitFlashes[i]),
      isAction: isActionFight,
    });
    await runFfmpeg(
      [
        '-y', '-hide_banner', '-loglevel', 'error',
        '-loop', '1',
        '-i', framePaths[i],
        '-vf', vf,
        '-t', perSceneSec.toFixed(2),
        '-c:v', 'libx264',
        '-preset', 'veryfast',
        '-crf', '24',
        '-pix_fmt', 'yuv420p',
        '-movflags', '+faststart',
        '-an',
        clipOut,
      ],
      55_000
    );
    clipPaths.push(clipOut);
  }

  // Stitch with varied xfade transitions + intro/outro fade + audio mix
  const finalPath = path.join(tempDir, 'final.mp4');
  const fadeOutStart = Math.max(0.5, totalDurationSec - 0.75).toFixed(2);

  const inputs: string[] = [];
  for (const p of clipPaths) inputs.push('-i', p);
  if (finalAudioPath) inputs.push('-i', finalAudioPath);

  let filterComplex = '';
  if (clipPaths.length === 1) {
    filterComplex = `[0:v]fade=t=in:st=0:d=0.35,fade=t=out:st=${fadeOutStart}:d=0.7[vout]`;
  } else {
    const parts: string[] = [];
    let prevLabel = '[0:v]';
    let offset = perSceneSec - fadeSec;
    const defaultTrans = isActionFight ? ACTION_TRANSITIONS : CINEMA_TRANSITIONS;
    for (let i = 1; i < clipPaths.length; i++) {
      const trans = transitions[i - 1] || defaultTrans[(i - 1) % defaultTrans.length];
      const outLabel = i === clipPaths.length - 1 ? '[vxf]' : `[vx${i}]`;
      parts.push(
        `${prevLabel}[${i}:v]xfade=transition=${trans}:duration=${fadeSec.toFixed(2)}:offset=${offset.toFixed(2)}${outLabel}`
      );
      prevLabel = outLabel;
      offset += perSceneSec - fadeSec;
    }
    parts.push(`[vxf]fade=t=in:st=0:d=0.35,fade=t=out:st=${fadeOutStart}:d=0.7[vout]`);
    filterComplex = parts.join(';');
  }

  const args = [
    '-y', '-hide_banner', '-loglevel', 'error',
    ...inputs,
    '-filter_complex', filterComplex,
    '-map', '[vout]',
  ];

  if (finalAudioPath) {
    args.push('-map', `${clipPaths.length}:a:0`, '-c:a', 'aac', '-b:a', '128k', '-shortest');
  }

  args.push(
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-crf', '25',
    '-maxrate', '2800k',
    '-bufsize', '5600k',
    '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart',
    finalPath
  );

  await runFfmpeg(args, 110_000);

  return {
    finalPath,
    totalDurationSec,
    sceneCount: clipPaths.length,
  };
}

/**
 * Cinema-grade Self-Improving FREE MP4 Video Studio:
 * - Zero parallel 402 bursts! On rate-limited free engines, generates 1 ultra-crisp master
 *   showdown/establishing frame and slices it into 3-4 distinct dynamic camera angles!
 * - Detects character-vs-character action/fight prompts (e.g. Big Smoke vs CJ) with iconic
 *   outfit/appearance anchors, fast cuts, camera impact shake, white hit-flash & bass thump!
 * - Learns from SQLite directing rules across every video & mixes optional free AI voiceover!
 */
export async function generateCustomVideoMp4(
  options: GenerateVideoOptions
): Promise<{ ok: boolean; artifact?: GeneratedVideoArtifact; error?: string }> {
  const prompt = (options.prompt || '').trim();
  if (!prompt) {
    return { ok: false, error: 'اكتب وصفاً للفيديو المطلوب صناعته.' };
  }

  const aspect: VideoAspect =
    options.aspect === '9:16' || options.aspect === '1:1' ? options.aspect : '16:9';
  const { width, height } = getDimensionsForAspect(aspect);
  const isActionFight = isActionFightPrompt(prompt);
  const sceneCount = Math.max(2, Math.min(4, Math.round(options.sceneCount || (isActionFight ? 4 : 3))));
  const wantsVoiceover = Boolean(options.voiceover);
  const style = (options.style || '').trim();
  const category = detectMediaCategory(prompt, 'video');

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tiro_vid_'));

  try {
    // Step 1: Plan storyboard + iconic character visual anchors + master keyframe
    const plan = await planStoryboardWithAi(
      prompt,
      sceneCount,
      style,
      wantsVoiceover,
      category,
      isActionFight,
      options.narrationText
    );

    let framePaths: string[] = [];
    let motions: StoryboardScene['motion'][] = [];
    let sceneTransitions: Array<NonNullable<StoryboardScene['transition']>> = [];
    let hitFlashes: boolean[] = [];
    let heroScore = 8.0;

    const imgAspect: 'square' | 'banner' | 'portrait' =
      aspect === '9:16' ? 'portrait' : aspect === '1:1' ? 'square' : 'banner';

    if (options.referenceImageBuffer && options.referenceImageBuffer.length > 512) {
      // Animate attached/replied image immediately with multi-camera cuts — ZERO API calls!
      const cuts = await sliceMasterFrameIntoCinemaCuts(
        options.referenceImageBuffer,
        tempDir,
        width,
        height,
        isActionFight
      );
      framePaths = cuts.framePaths;
      motions = cuts.motions;
      sceneTransitions = cuts.transitions;
      hitFlashes = cuts.hitFlashes;
    }

    if (framePaths.length === 0 && !options.referenceImageBuffer && !hasUnthrottledImageEngine()) {
      // FREE RATE-LIMITED TIER (Pollinations 1 img / 45s):
      // Generate ONE stunning high-res master keyframe (serialized, waits cleanly if cooling down!)
      // and slice it into 3-4 distinct cinematic/fight camera shots! Never triggers parallel 402s!
      const masterRes = await generateCustomImagePng(plan.masterKeyFramePrompt, {
        userId: options.userId,
        guildId: options.guildId,
        aspect: imgAspect,
        width,
        height,
        quality: 'high',
        skipCritique: true,
      });

      if (!masterRes.ok || !masterRes.artifact?.buffer) {
        return {
          ok: false,
          error:
            masterRes.error ||
            'محرك توليد المشاهد مشغول لحظياً بحد الطلبات المجاني — أعد المحاولة بعد ثوانٍ أو أرفق صورة لأحولها إلى فيديو فوراً.',
        };
      }

      // Run Vision critique & SQLite self-learning without burning an extra image request!
      const check = await critiqueAndLearnImage({
        buffer: masterRes.artifact.buffer,
        rawPrompt: prompt,
        engineeredPrompt: plan.masterKeyFramePrompt,
        provider: masterRes.provider || 'pollinations-master-cut',
        category,
        aspect: imgAspect,
      });
      heroScore = check.score;

      const cuts = await sliceMasterFrameIntoCinemaCuts(
        masterRes.artifact.buffer,
        tempDir,
        width,
        height,
        isActionFight
      );
      framePaths = cuts.framePaths;
      motions = cuts.motions;
      sceneTransitions = cuts.transitions;
      hitFlashes = cuts.hitFlashes;
    }

    if (framePaths.length === 0 && !options.referenceImageBuffer && hasUnthrottledImageEngine()) {
      // Unthrottled API-key-backed engine: render distinct scenes in parallel
      const results = await Promise.allSettled(
        plan.scenes.map((scene) =>
          generateCustomImagePng(scene.imagePrompt, {
            userId: options.userId,
            guildId: options.guildId,
            aspect: imgAspect,
            width,
            height,
            quality: 'high',
            skipCritique: true,
          })
        )
      );

      for (let i = 0; i < results.length; i++) {
        const r = results[i];
        if (r.status === 'fulfilled' && r.value.ok && r.value.artifact?.buffer) {
          const p = path.join(tempDir, `scene_${i}.png`);
          let buf = r.value.artifact.buffer;
          if (i === 0) {
            const check = await critiqueAndLearnImage({
              buffer: buf,
              rawPrompt: prompt,
              engineeredPrompt: plan.scenes[0].imagePrompt,
              provider: r.value.provider || 'flux-video-frame',
              category,
              aspect: imgAspect,
            });
            heroScore = check.score;
          }
          fs.writeFileSync(p, buf);
          framePaths.push(p);
          motions.push(plan.scenes[i].motion);
          sceneTransitions.push(
            plan.scenes[i].transition ||
              (isActionFight ? ACTION_TRANSITIONS : CINEMA_TRANSITIONS)[i % 4]
          );
          hitFlashes.push(Boolean(plan.scenes[i].hitFlash));
        }
      }
    }

    if (framePaths.length === 0) {
      return {
        ok: false,
        error: 'تعذر تجهيز مشاهد الفيديو حالياً — أعد المحاولة بعد لحظات أو أرفق صورة لأحولها إلى فيديو فوراً.',
      };
    }

    // Step 2: Optional voiceover narration via free gemini-3.8-flash-lite-tts
    let voicePath: string | null = null;
    let voiceDurationSec = 0;
    if (wantsVoiceover && plan.narration) {
      try {
        const tts = await synthesizeSpeechAudioForVideo(plan.narration);
        const rawAudioPath = path.join(tempDir, tts.mimeType.includes('wav') ? 'vo.wav' : 'vo.pcm');
        fs.writeFileSync(rawAudioPath, tts.buffer);
        const normWavPath = path.join(tempDir, 'vo_norm.wav');
        const inputFlags = tts.inputArgs.map((arg) => (arg === 'pipe:0' ? rawAudioPath : arg));
        await runFfmpeg(
          ['-y', '-hide_banner', '-loglevel', 'error', ...inputFlags, '-ar', '44100', '-ac', '2', normWavPath],
          25_000
        );
        if (fs.existsSync(normWavPath)) {
          voicePath = normWavPath;
          voiceDurationSec = await probeMediaDurationSec(normWavPath);
        }
      } catch (err) {
        console.warn('[STAR VICE VideoStudio] Voiceover skipped:', err instanceof Error ? err.message : err);
      }
    }

    // Step 3: Render final HD 30fps cinema / action MP4
    const rendered = await renderCinemaVideoFromFrames({
      tempDir,
      framePaths,
      motions,
      transitions: sceneTransitions,
      hitFlashes,
      width,
      height,
      fps: 30,
      isActionFight,
      voicePath,
      voiceDurationSec,
    });

    if (!fs.existsSync(rendered.finalPath)) {
      return { ok: false, error: 'تعذر تصدير ملف الفيديو النهائي.' };
    }

    const buffer = fs.readFileSync(rendered.finalPath);
    if (buffer.length > 9.5 * 1024 * 1024) {
      return {
        ok: false,
        error: 'حجم الفيديو الناتج أكبر من حد الرفع في ديسكورد (9.5 ميجابايت). جرب عدد مشاهد أقل.',
      };
    }

    // Step 4: Record video evolution lesson in SQLite
    recordMediaEvolutionEvent({
      kind: 'video',
      category: isActionFight ? 'action_fight' : category,
      rawPrompt: prompt,
      engineeredPrompt: plan.masterKeyFramePrompt,
      provider: isActionFight ? 'ffmpeg-action-multicam+flux' : 'ffmpeg-cinema-multicam+flux',
      score: heroScore,
      critique: `HD ${width}x${height} @30fps, ${rendered.sceneCount} shots, action=${isActionFight}, transitions=${sceneTransitions.join('/')}`,
      learnedRule: plan.directorLesson || '',
    });

    return {
      ok: true,
      artifact: {
        buffer,
        filename: `tiro-${isActionFight ? 'fight' : 'cinema'}-${Date.now().toString(36)}.mp4`,
        prompt: prompt.slice(0, 200),
        aspect,
        width,
        height,
        durationSec: rendered.totalDurationSec,
        sceneCount: rendered.sceneCount,
        hasVoiceover: Boolean(voicePath),
        narration: plan.narration || undefined,
        qualityScore: heroScore,
      },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, error: `خطأ أثناء صناعة الفيديو: ${msg.slice(0, 220)}` };
  } finally {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup error
    }
  }
}
