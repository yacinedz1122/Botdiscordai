import sharp, { type OverlayOptions } from 'sharp';
import { getSetting, setSetting, db } from './db.ts';
import { runUnifiedAi, stripLoneSurrogates } from './aiCascade.ts';
import { searchGeneralWebImages } from './discordWeb.ts';

export interface EyeLightStudyData {
  studiedAt: string;
  eyePhotoUrls: string[];
  lightingPhotoUrls: string[];
  eyeAnatomyRule: string;
  lightingBalanceRule: string;
  compositingRule: string;
  promptTokensEn: string;
}

export interface DetectedEyeBox {
  xNorm: number;
  yNorm: number;
  radiusNorm: number;
  needsCatchlight: boolean;
  severity: 'ok' | 'minor' | 'broken';
}

export interface EyeAndLightingAudit {
  hasFacesOrEyes: boolean;
  eyesScore: number;
  lightingScore: number;
  keyLightDir: 'left' | 'right' | 'top' | 'center';
  ambientTemp: 'warm' | 'cool' | 'neutral';
  suggestedBrightness: number;
  suggestedContrast: number;
  suggestedSaturation: number;
  eyeIssues: string;
  lightingIssues: string;
  fixPromptEn: string;
  eyes: DetectedEyeBox[];
}

const STUDY_SETTING_KEY = 'tiro_real_world_eye_lighting_study_v1';
const REAL_EYE_CATCHLIGHT_B64_KEY = 'tiro_real_world_eye_patch_b64_v1';
const STUDY_TTL_MS = 7 * 24 * 60 * 60 * 1000;

let activeStudyPromise: Promise<EyeLightStudyData> | null = null;

export function hasFaceOrCharacterSubject(prompt: string): boolean {
  const p = (prompt || '').toLowerCase();
  return /(شخص|رجل|امراة|امرأة|فتاة|بنت|ولد|شاب|طفل|طفلة|وجه|عين|أعين|اعين|عيون|بورتريه|بروفايل|بطل|محارب|ملكة|ملك|صديق|لاعب|انمي|أنمي|شخصية|بيق سموك|سيجي|تيرو|ارسم|رسم|صمم لي شخص|person|man|woman|girl|boy|child|face|eye|eyes|portrait|headshot|character|hero|warrior|knight|king|queen|anime|avatar|pfp|human|people|selfie|close-?up|model|actor|streamer|gamer|gta|cj|big smoke|goku|vegeta|naruto|luffy)/i.test(
    p
  );
}

async function fetchImageBufferSafe(url: string, timeoutMs = 8000): Promise<Buffer | null> {
  if (!url || !/^https?:\/\//i.test(url)) return null;
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; TiroBot/1.0)',
        Accept: 'image/png,image/jpeg,image/webp,*/*',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!ct.startsWith('image/')) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    return buf.length > 2048 ? buf : null;
  } catch {
    return null;
  }
}

/**
 * Extracts a normalized 96x96 optical iris & catchlight luminance texture from a real-world
 * macro eye photograph (desaturated + circular radial feather) so Tiro can blend genuine
 * photographic specular depth onto rendered eyes without clashing with iris colors.
 */
async function extractNormalizedRealEyePatch(photoBuf: Buffer): Promise<string | null> {
  try {
    const size = 96;
    const { data } = await sharp(photoBuf)
      .resize(size, size, { fit: 'cover', position: 'centre' })
      .grayscale()
      .normalize()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const rgba = Buffer.alloc(size * size * 4);
    const half = size / 2;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = (x - half) / half;
        const dy = (y - half) / half;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const lum = data[y * size + x];
        // Radial feather + mild high-pass emphasis around specular highlights & iris fibers
        const radialMask = dist >= 0.96 ? 0 : Math.max(0, 1 - Math.pow(dist / 0.96, 2.4));
        const alpha = Math.round(radialMask * (lum > 185 ? 115 : 52));
        const idx = (y * size + x) * 4;
        rgba[idx] = lum;
        rgba[idx + 1] = lum;
        rgba[idx + 2] = lum;
        rgba[idx + 3] = alpha;
      }
    }

    const patchPng = await sharp(rgba, { raw: { width: size, height: size, channels: 4 } })
      .png()
      .toBuffer();
    return patchPng.toString('base64');
  } catch {
    return null;
  }
}

function seedBaselineEyeAndLightingRulesToDb(): void {
  try {
    const now = new Date().toISOString();
    const stmt = db.prepare(
      `INSERT OR IGNORE INTO tiro_media_style_rules (kind, category, rule_text, source_score, usage_count, created_at)
       VALUES (?, ?, ?, 9.5, 0, ?)`
    );
    const rules: Array<[string, string, string]> = [
      [
        'image',
        'portrait',
        'Real-world eye anatomy: match left and right pupil sizes and horizontal eye level, wrap a crisp dark limbal ring around detailed radial iris fibers, cast a soft upper-eyelid shadow across the top 20% of the sclera/iris, and mirror one directional corneal catchlight matching the key light.',
      ],
      [
        'image',
        'portrait',
        'Balanced 3-point portrait lighting: key light at 45 degrees creating natural nose/cheek modeling, soft bounce fill light preserving clean under-eye detail without muddy black sockets, gentle rim light separating hair and shoulders, and unified color temperature between skin and background.',
      ],
      [
        'image',
        'general',
        'For any human or character face, enforce symmetrical natural eyes focused on a single convergence point, realistic cornea moisture shine, balanced midtone skin exposure, and zero overexposed highlights.',
      ],
      [
        'image',
        'anime',
        'Keep symmetrical anime eyes aligned on the horizontal head tilt axis, clean crisp upper lash occlusion shadow over the iris, vivid multi-tone iris gradient, and matching directional specular catchlight.',
      ],
    ];
    for (const [k, c, r] of rules) stmt.run(k, c, r, now);
  } catch {
    // non-fatal
  }
}

seedBaselineEyeAndLightingRulesToDb();

const DEFAULT_STUDY: EyeLightStudyData = {
  studiedAt: new Date(0).toISOString(),
  eyePhotoUrls: [],
  lightingPhotoUrls: [],
  eyeAnatomyRule:
    'في الصور الواقعية العين لا تُرسم كدائرة مسطحة: الجفن العلوي يغطي أعلى 15-20% من القزحية مع ظل ناعم يسقط على بياض العين (Sclera)، والقزحية يحيط بها إطار داكن (Limbal Ring) وألياف شعاعية مضيئة في الجهة المقابلة للضوء، مع لمعة قرنية (Catchlight) موحدة الاتجاه في كلتا العينين.',
  lightingBalanceRule:
    'توازن الإضاءة يعتمد على 3 نقاط: إضاءة أساسية (Key Light) بزاوية 45°، وإضاءة تعبئة ناعمة (Fill Light) تمنع سواد الهالات تحت العين، وإضاءة حافة (Rim Light) تفصل الشعر والوجه عن الخلفية مع توحيد حرارة اللون بين البشرة والمحيط.',
  compositingRule:
    'عند تركيب العينين والإضاءة معاً: نوحّد اتجاه اللمعة مع زاوية الضوء، نحجب الجزء العلوي تحت الجفن، نوازن درجة حرارة بياض العين مع إضاءة الجو المحيط (لا يكون أبيض صارخاً وسط إضاءة دافئة/داكنة)، ونستخدم دمج ناعم (Soft-Light/Screen) على حواف القزحية.',
  promptTokensEn:
    'symmetrical natural eyes aligned on horizontal axis, detailed iris texture with dark limbal ring, subtle upper eyelid shadow over sclera, matching directional corneal catchlights, balanced 45-degree key light with soft under-eye fill bounce and subtle rim light',
};

export function getCachedEyeAndLightingStudy(): EyeLightStudyData {
  try {
    const raw = getSetting(STUDY_SETTING_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<EyeLightStudyData>;
      if (parsed && parsed.eyeAnatomyRule && parsed.lightingBalanceRule) {
        return { ...DEFAULT_STUDY, ...parsed };
      }
    }
  } catch {
    // fallback
  }
  return DEFAULT_STUDY;
}

/**
 * Teaches Tiro directly from real-world photography found on the web:
 * 1. Fetches real close-up human eye photos + 3-point portrait lighting photos via web search.
 * 2. Studies them via Gemini Vision to extract real anatomical eye + lighting balance recipes.
 * 3. Extracts a normalized optical iris/catchlight texture patch for seamless compositing.
 */
export async function ensureRealWorldEyeAndLightingStudy(
  forceRefresh = false
): Promise<EyeLightStudyData> {
  const existing = getCachedEyeAndLightingStudy();
  const ageMs = Date.now() - (Date.parse(existing.studiedAt || '') || 0);
  if (!forceRefresh && ageMs < STUDY_TTL_MS && existing.eyePhotoUrls.length > 0) {
    return existing;
  }
  if (activeStudyPromise && !forceRefresh) {
    return activeStudyPromise;
  }

  activeStudyPromise = (async (): Promise<EyeLightStudyData> => {
    try {
      const [eyeRes, lightRes] = await Promise.all([
        searchGeneralWebImages('close up realistic human eye iris catchlight natural light photography', { limit: 4 }),
        searchGeneralWebImages('cinematic studio portrait three point lighting skin tone photography', { limit: 4 }),
      ]);

      const eyeUrls = (eyeRes || []).map((i) => i.imageUrl).filter(Boolean).slice(0, 3);
      const lightUrls = (lightRes || []).map((i) => i.imageUrl).filter(Boolean).slice(0, 3);

      let eyeBuf: Buffer | null = null;
      for (const u of eyeUrls) {
        eyeBuf = await fetchImageBufferSafe(u, 6000);
        if (eyeBuf) break;
      }

      let lightBuf: Buffer | null = null;
      for (const u of lightUrls) {
        lightBuf = await fetchImageBufferSafe(u, 6000);
        if (lightBuf) break;
      }

      if (eyeBuf) {
        const patchB64 = await extractNormalizedRealEyePatch(eyeBuf);
        if (patchB64) {
          setSetting(REAL_EYE_CATCHLIGHT_B64_KEY, patchB64);
        }
      }

      let studied = { ...DEFAULT_STUDY, studiedAt: new Date().toISOString(), eyePhotoUrls: eyeUrls, lightingPhotoUrls: lightUrls };

      if (eyeBuf || lightBuf) {
        const blocks: Array<
          { type: 'image'; mime_type: 'image/jpeg'; data: string } | { type: 'text'; text: string }
        > = [];
        if (eyeBuf) {
          const j1 = await sharp(eyeBuf)
            .resize(512, 512, { fit: 'inside', withoutEnlargement: true })
            .jpeg({ quality: 82 })
            .toBuffer();
          blocks.push({ type: 'image', mime_type: 'image/jpeg', data: j1.toString('base64') });
        }
        if (lightBuf) {
          const j2 = await sharp(lightBuf)
            .resize(512, 512, { fit: 'inside', withoutEnlargement: true })
            .jpeg({ quality: 82 })
            .toBuffer();
          blocks.push({ type: 'image', mime_type: 'image/jpeg', data: j2.toString('base64') });
        }
        blocks.push({
          type: 'text',
          text:
            `Study these real-world photography references of human eyes and portrait lighting.\n` +
            `Return strict JSON with 4 concise fields:\n` +
            `1. eyeAnatomyRule (Arabic, 2 sentences): How real eyes show upper-lid shadow on sclera, dark limbal ring, fibrous iris glow opposite light, and unified directional catchlights.\n` +
            `2. lightingBalanceRule (Arabic, 2 sentences): How key/fill/rim light balance skin highlights, eye-socket shadows, and background color harmony.\n` +
            `3. compositingRule (Arabic, 2 sentences): How to assemble/draw eyes cleanly into a face so iris lighting, sclera tint, and catchlights lock seamlessly into the scene.\n` +
            `4. promptTokensEn (English, max 35 words, positive descriptors only, NO "no/avoid"): concrete photographic tokens to guarantee symmetrical crisp eyes and balanced portrait lighting.`,
        });

        const aiRes = await runUnifiedAi({
          startGeminiModel: 'gemini-3.5-flash-lite',
          thinking_level: 'low',
          input: blocks,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                eyeAnatomyRule: { type: 'string' },
                lightingBalanceRule: { type: 'string' },
                compositingRule: { type: 'string' },
                promptTokensEn: { type: 'string' },
              },
              required: ['eyeAnatomyRule', 'lightingBalanceRule', 'compositingRule', 'promptTokensEn'],
            },
          },
          timeoutMs: 12_000,
        });

        const parsed = JSON.parse(stripLoneSurrogates(aiRes.output_text || '{}')) as Partial<EyeLightStudyData>;
        if (parsed.eyeAnatomyRule && parsed.lightingBalanceRule) {
          studied = {
            studiedAt: new Date().toISOString(),
            eyePhotoUrls: eyeUrls,
            lightingPhotoUrls: lightUrls,
            eyeAnatomyRule: String(parsed.eyeAnatomyRule).trim().slice(0, 420),
            lightingBalanceRule: String(parsed.lightingBalanceRule).trim().slice(0, 420),
            compositingRule: String(parsed.compositingRule || DEFAULT_STUDY.compositingRule).trim().slice(0, 420),
            promptTokensEn: String(parsed.promptTokensEn || DEFAULT_STUDY.promptTokensEn).trim().slice(0, 260),
          };
        }
      }

      setSetting(STUDY_SETTING_KEY, JSON.stringify(studied));
      seedBaselineEyeAndLightingRulesToDb();
      return studied;
    } catch {
      return { ...DEFAULT_STUDY, studiedAt: new Date().toISOString() };
    } finally {
      activeStudyPromise = null;
    }
  })();

  return activeStudyPromise;
}

/**
 * Runs a strict Gemini Vision check specifically inspecting:
 * - Eye symmetry, pupil focus convergence, eyelid occlusion, corneal catchlights
 * - Global & facial lighting balance (face exposure vs background, blown highlights, ambient warmth)
 */
export async function inspectRenderedEyesAndLighting(
  imageBuffer: Buffer,
  rawPrompt: string
): Promise<EyeAndLightingAudit | null> {
  try {
    const thumb = await sharp(imageBuffer)
      .resize(768, 768, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 84 })
      .toBuffer();

    const aiRes = await runUnifiedAi({
      startGeminiModel: 'gemini-4-hydrogen',
      thinking_level: 'minimal',
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            hasFacesOrEyes: { type: 'boolean' },
            eyesScore: { type: 'number' },
            lightingScore: { type: 'number' },
            keyLightDir: { type: 'string', enum: ['left', 'right', 'top', 'center'] },
            ambientTemp: { type: 'string', enum: ['warm', 'cool', 'neutral'] },
            suggestedBrightness: { type: 'number' },
            suggestedContrast: { type: 'number' },
            suggestedSaturation: { type: 'number' },
            eyeIssues: { type: 'string' },
            lightingIssues: { type: 'string' },
            fixPromptEn: { type: 'string' },
            eyes: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  xNorm: { type: 'number' },
                  yNorm: { type: 'number' },
                  radiusNorm: { type: 'number' },
                  needsCatchlight: { type: 'boolean' },
                  severity: { type: 'string', enum: ['ok', 'minor', 'broken'] },
                },
                required: ['xNorm', 'yNorm', 'radiusNorm', 'needsCatchlight', 'severity'],
              },
            },
          },
          required: [
            'hasFacesOrEyes',
            'eyesScore',
            'lightingScore',
            'keyLightDir',
            'ambientTemp',
            'suggestedBrightness',
            'suggestedContrast',
            'suggestedSaturation',
            'eyeIssues',
            'lightingIssues',
            'fixPromptEn',
            'eyes',
          ],
        },
      },
      input: [
        {
          type: 'image',
          mime_type: 'image/jpeg',
          data: thumb.toString('base64'),
        },
        {
          type: 'text',
          text:
            `Inspect ONLY faces/eyes accuracy and lighting balance in this image (request: "${rawPrompt.slice(0, 180)}").\n` +
            `Rules:\n` +
            `- If there are human/character eyes, inspect left vs right pupil symmetry, iris clarity, natural eyelid overlap, and corneal catchlight consistency.\n` +
            `- Record normalized [0..1] eye iris center coordinates (xNorm from left, yNorm from top, radiusNorm relative to min(width,height) typically 0.012..0.04) ONLY for clearly visible eyes (max 4 eyes). Do not guess if eyes are hidden or blurry silhouettes.\n` +
            `- Check lighting balance: is the face too dim/shadowed vs background, or overexposed? Suggest subtle multipliers: suggestedBrightness (0.90..1.14, 1.0=neutral), suggestedContrast (0.95..1.14), suggestedSaturation (0.92..1.14).\n` +
            `- If eyes or lighting have issues, write ONE crisp positive fixPromptEn (max 45 words, zero "no/avoid") preserving the exact scene while perfecting symmetrical realistic eyes and balanced 3-point lighting.`,
        },
      ],
      timeoutMs: 11_000,
    });

    const parsed = JSON.parse(stripLoneSurrogates(aiRes.output_text || '{}')) as Partial<EyeAndLightingAudit>;
    if (typeof parsed.hasFacesOrEyes !== 'boolean') return null;

    return {
      hasFacesOrEyes: parsed.hasFacesOrEyes,
      eyesScore: Math.max(1, Math.min(10, Number(parsed.eyesScore) || 7.5)),
      lightingScore: Math.max(1, Math.min(10, Number(parsed.lightingScore) || 7.8)),
      keyLightDir:
        parsed.keyLightDir === 'left' ||
        parsed.keyLightDir === 'right' ||
        parsed.keyLightDir === 'top' ||
        parsed.keyLightDir === 'center'
          ? parsed.keyLightDir
          : 'left',
      ambientTemp:
        parsed.ambientTemp === 'warm' || parsed.ambientTemp === 'cool' || parsed.ambientTemp === 'neutral'
          ? parsed.ambientTemp
          : 'neutral',
      suggestedBrightness: Math.max(0.9, Math.min(1.14, Number(parsed.suggestedBrightness) || 1.0)),
      suggestedContrast: Math.max(0.95, Math.min(1.14, Number(parsed.suggestedContrast) || 1.02)),
      suggestedSaturation: Math.max(0.92, Math.min(1.14, Number(parsed.suggestedSaturation) || 1.02)),
      eyeIssues: String(parsed.eyeIssues || '').trim(),
      lightingIssues: String(parsed.lightingIssues || '').trim(),
      fixPromptEn: String(parsed.fixPromptEn || '').trim(),
      eyes: Array.isArray(parsed.eyes)
        ? parsed.eyes
            .filter(
              (e): e is DetectedEyeBox =>
                Boolean(e) &&
                typeof e.xNorm === 'number' &&
                typeof e.yNorm === 'number' &&
                e.xNorm > 0.03 &&
                e.xNorm < 0.97 &&
                e.yNorm > 0.03 &&
                e.yNorm < 0.97
            )
            .slice(0, 4)
        : [],
    };
  } catch {
    return null;
  }
}

/**
 * Composites balanced lighting tone recovery + subtle real-world optical eye catchlights,
 * upper-eyelid shadow depth, and iris micro-detail seamlessly over the image using Sharp.
 * Preserves 100% of the subject's real eyelids, lashes, skin, and eye geometry.
 */
export async function balanceLightingAndCompositeEyes(
  imageBuffer: Buffer,
  audit: EyeAndLightingAudit | null
): Promise<{ buffer: Buffer; appliedLighting: boolean; compositedEyesCount: number }> {
  try {
    let working = imageBuffer;
    const meta = await sharp(working).metadata();
    const w = meta.width || 1024;
    const h = meta.height || 1024;
    const minDim = Math.min(w, h);

    let appliedLighting = false;
    let compositedEyesCount = 0;

    // 1) Gentle exposure, highlight roll-off & color-temperature balance across the frame
    if (audit) {
      const b = audit.suggestedBrightness;
      const c = audit.suggestedContrast;
      const s = audit.suggestedSaturation;
      const needsGrade =
        Math.abs(b - 1.0) >= 0.02 || Math.abs(c - 1.0) >= 0.02 || audit.lightingScore < 8.4;

      if (needsGrade) {
        const linearGain = Math.max(0.96, Math.min(1.12, c));
        const linearOffset = Math.round(-(linearGain - 1) * 124);
        let pipe = sharp(working)
          .modulate({
            brightness: b,
            saturation: s,
          })
          .linear(linearGain, linearOffset);

        // Subtle shadow lift so dark eye sockets keep detail when brightness was boosted
        if (b >= 1.03) {
          pipe = pipe.gamma(1.06);
        }
        working = await pipe.png().toBuffer();
        appliedLighting = true;
      }
    }

    // 2) Optical real-world eye catchlight + upper-lid depth + iris micro-detail compositing
    if (audit?.hasFacesOrEyes && audit.eyes.length > 0) {
      const cachedPatchB64 = getSetting(REAL_EYE_CATCHLIGHT_B64_KEY);
      const realEyePatchBuf =
        cachedPatchB64 && cachedPatchB64.length > 40 ? Buffer.from(cachedPatchB64, 'base64') : null;

      const overlays: OverlayOptions[] = [];
      const lightOffsetX =
        audit.keyLightDir === 'left' ? -0.34 : audit.keyLightDir === 'right' ? 0.34 : 0.18;
      const lightOffsetY = -0.32;
      const catchColor =
        audit.ambientTemp === 'warm'
          ? '#fff7ed'
          : audit.ambientTemp === 'cool'
            ? '#eff6ff'
            : '#ffffff';

      for (const eye of audit.eyes) {
        // Only apply subtle optical compositing on eyes within sane scale; if badly malformed, avoid slapping decals
        if (eye.severity === 'broken') continue;
        const r = Math.max(5, Math.min(Math.round(minDim * 0.048), Math.round(minDim * Math.max(0.012, eye.radiusNorm))));
        const boxSize = r * 2 + 4;
        const cx = Math.round(eye.xNorm * w);
        const cy = Math.round(eye.yNorm * h);
        const left = Math.max(0, Math.min(w - boxSize, cx - Math.round(boxSize / 2)));
        const top = Math.max(0, Math.min(h - boxSize, cy - Math.round(boxSize / 2)));

        // Layer A: Normalized real-world photographic iris sheen/catchlight patch if available
        if (realEyePatchBuf) {
          const scaledPatch = await sharp(realEyePatchBuf)
            .resize(boxSize, boxSize, { fit: 'cover' })
            .png()
            .toBuffer();
          overlays.push({
            input: scaledPatch,
            left,
            top,
            blend: 'soft-light',
          });
        }

        // Layer B: Physically coherent eyelid occlusion shadow + directional catchlight synced to keyLightDir
        const center = boxSize / 2;
        const glX = (center + r * lightOffsetX).toFixed(1);
        const glY = (center + r * lightOffsetY).toFixed(1);
        const gl2X = (center - r * lightOffsetX * 0.72).toFixed(1);
        const gl2Y = (center + r * 0.34).toFixed(1);
        const glR = Math.max(1.2, r * 0.19).toFixed(1);
        const gl2R = Math.max(0.8, r * 0.1).toFixed(1);
        const lidShadowY = (center - r * 0.65).toFixed(1);

        const eyeOpticalSvg = `
<svg width="${boxSize}" height="${boxSize}" viewBox="0 0 ${boxSize} ${boxSize}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <radialGradient id="limbal" cx="50%" cy="50%" r="50%">
      <stop offset="55%" stop-color="#000000" stop-opacity="0" />
      <stop offset="86%" stop-color="#090d16" stop-opacity="0.24" />
      <stop offset="100%" stop-color="#000000" stop-opacity="0" />
    </radialGradient>
    <radialGradient id="catch" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${catchColor}" stop-opacity="${eye.needsCatchlight ? '0.88' : '0.46'}" />
      <stop offset="65%" stop-color="${catchColor}" stop-opacity="${eye.needsCatchlight ? '0.42' : '0.18'}" />
      <stop offset="100%" stop-color="${catchColor}" stop-opacity="0" />
    </radialGradient>
  </defs>
  <circle cx="${center}" cy="${center}" r="${r}" fill="url(#limbal)" />
  <ellipse cx="${center}" cy="${lidShadowY}" rx="${(r * 0.92).toFixed(1)}" ry="${(r * 0.28).toFixed(1)}" fill="#0f172a" opacity="0.20" />
  <circle cx="${glX}" cy="${glY}" r="${glR}" fill="url(#catch)" />
  ${eye.needsCatchlight ? `<circle cx="${gl2X}" cy="${gl2Y}" r="${gl2R}" fill="${catchColor}" opacity="0.34" />` : ''}
</svg>`;

        overlays.push({
          input: Buffer.from(eyeOpticalSvg),
          left,
          top,
          blend: 'over',
        });
        compositedEyesCount++;
      }

      if (overlays.length > 0) {
        working = await sharp(working).composite(overlays).png().toBuffer();
      }
    }

    return { buffer: working, appliedLighting, compositedEyesCount };
  } catch {
    return { buffer: imageBuffer, appliedLighting: false, compositedEyesCount: 0 };
  }
}

export function getEyeAndLightingArtMasteryPrompt(): string {
  const s = getCachedEyeAndLightingStudy();
  return [
    'EYE DRAWING & LIGHTING BALANCE TRAINING (FROM REAL-WORLD PHOTOS):',
    `- Eye Anatomy & Drawing: ${s.eyeAnatomyRule}`,
    `- 3-Point Lighting Balance: ${s.lightingBalanceRule}`,
    `- Seamless Compositing & Assembly: ${s.compositingRule}`,
  ].join('\n');
}
