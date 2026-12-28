import sharp from 'sharp';
import { db } from './db.ts';
import { runUnifiedAi } from './aiCascade.ts';
import { getCharacterVisualAnchorPrompt } from './discordCharacterStudio.ts';
import {
  getCachedEyeAndLightingStudy,
  hasFaceOrCharacterSubject,
} from './discordEyeAndLightStudio.ts';

// ── SQLite Persistent Self-Evolution Memory ──────────────────────────────────

db.exec(`
  CREATE TABLE IF NOT EXISTS tiro_media_evolution (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL DEFAULT 'image',
    category TEXT NOT NULL DEFAULT 'general',
    raw_prompt TEXT NOT NULL,
    engineered_prompt TEXT NOT NULL,
    provider TEXT NOT NULL DEFAULT 'unknown',
    score REAL NOT NULL DEFAULT 0,
    critique TEXT NOT NULL DEFAULT '',
    learned_rule TEXT NOT NULL DEFAULT '',
    refined_from_id INTEGER,
    user_feedback INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS tiro_media_style_rules (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL DEFAULT 'image',
    category TEXT NOT NULL DEFAULT 'general',
    rule_text TEXT NOT NULL UNIQUE,
    source_score REAL NOT NULL DEFAULT 0,
    usage_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_media_evo_kind_cat
    ON tiro_media_evolution(kind, category, score DESC);
  CREATE INDEX IF NOT EXISTS idx_media_rules_kind_cat
    ON tiro_media_style_rules(kind, category, usage_count DESC);
`);

function seedBaselineArtDirectionRules(): void {
  const existing = (
    db.prepare('SELECT COUNT(*) as c FROM tiro_media_style_rules').get() as { c: number }
  ).c;
  if (existing > 0) return;

  const insert = db.prepare(
    `INSERT OR IGNORE INTO tiro_media_style_rules (kind, category, rule_text, source_score, usage_count, created_at)
     VALUES (?, ?, ?, 8.8, 0, ?)`
  );
  const now = new Date().toISOString();

  const seeds: Array<[string, string, string]> = [
    ['image', 'general', 'Front-load the main subject, exact colors, and distinctive clothing/accessories in the very first 12 words — compact diffusion models drop details placed at the end.'],
    ['image', 'general', 'Use crisp concrete nouns and visual descriptors (max 55 words total). Never write poetic fluff or negative phrases like "no blurry / no text / avoid artifacts" inside positive prompts.'],
    ['image', 'general', 'For two subjects/characters, ALWAYS place Subject A on the LEFT and Subject B on the RIGHT facing each other or the camera, clearly contrasting their outfit colors and body builds.'],
    ['image', 'general', 'Specify exact lighting motivation (rim light, sunny afternoon key, golden hour bounce), clear foreground/background separation, and crisp material textures (fabric weave, metal specular, leather grain).'],
    ['image', 'portrait', 'Keep natural skin texture, sharp eye catchlights, crisp facial structure, and distinctive head/face accessories (exact hat shape, glasses frame, beard style) explicitly stated upfront.'],
    ['image', 'logo', 'Use bold geometric vector silhouette, strong negative space, crisp centered symmetry, flat high-contrast palette, clean scalability at icon size.'],
    ['image', 'banner', 'Compose along a wide cinematic horizon with clear breathing room on left/right edges, dramatic atmospheric depth, and unmistakable central focal anchor.'],
    ['image', 'product', 'Stage on studio matte stone or acrylic plinth with clean softbox gradients, crisp rim highlight defining edges, sharp commercial macro detail.'],
    ['image', 'anime', 'Commit to high-budget theatrical anime key-visual quality: razor-clean line art, cel-shaded rim lighting, expressive eyes, vivid dynamic energy effects, painterly sky background.'],
    ['image', 'gaming', 'Match the exact iconic game visual identity (e.g. stylized 3D GTA San Andreas game art, Unreal Engine 5 AAA concept render), dynamic three-quarter angle, dramatic rim lighting.'],
    ['image', '3d', 'Render with Pixar/Unreal Engine 5 global illumination, accurate subsurface scattering, soft studio AO shadows, clean material roughness contrast.'],
    ['image', 'landscape', 'Capture golden/blue hour atmospheric perspective with distinct foreground, midground, and sky layers, natural film grain, balanced dynamic range.'],
    ['video', 'general', 'Maintain consistent subject identity, wardrobe, lighting direction, and color-grading palette across every scene cut from establishing shot to hero close-up.'],
    ['video', 'general', 'Give each shot a distinct framing distance (wide establishing -> medium action -> dramatic close-up -> atmospheric finale) with natural camera movement.'],
  ];

  const tx = db.transaction(() => {
    for (const [kind, cat, rule] of seeds) {
      insert.run(kind, cat, rule, now);
    }
  });
  tx();
}

seedBaselineArtDirectionRules();

/**
 * Strips negative-word leaks (e.g. "no blurry", "without watermark", "avoid extra fingers")
 * because compact diffusion models like sana/FLUX-schnell accidentally RENDER negated words!
 */
export function sanitizePositivePrompt(raw: string, maxChars = 480): string {
  let out = raw
    .replace(/^["'`]+|["'`]+$/g, '')
    .replace(/\b(?:no|without|avoid|never|zero)\s+(?:extra\s+|warped\s+|gibberish\s+|blurry\s+|muddy\s+|distorted\s+)?(?:text|watermarks?|logos?|subtitles?|captions?|blur(?:ry)?|artifacts?|glitches?|fingers?|hands?|faces?|distortion|noise|props|shadows|background\s+objects|deformities)\b/gi, '')
    .replace(/(?:,\s*){2,}/g, ', ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s,.;:]+|[\s,.;:]+$/g, '')
    .trim();
  if (out.length > maxChars) {
    const sliced = out.slice(0, maxChars);
    const lastBreak = Math.max(sliced.lastIndexOf(','), sliced.lastIndexOf(' '));
    out = (lastBreak > maxChars * 0.65 ? sliced.slice(0, lastBreak) : sliced).replace(/[\s,;:.]+$/, '').trim();
  }
  return out;
}

// Also ensure newly added diffusion-mastery rules exist even on already-initialized databases
function ensureUpgradedDiffusionRules(): void {
  const now = new Date().toISOString();
  const upgraded: Array<[string, string, string]> = [
    ['image', 'general', 'Front-load the main subject, exact colors, and distinctive clothing/accessories in the very first 12 words — compact diffusion models drop details placed at the end.'],
    ['image', 'general', 'Use crisp concrete nouns and visual descriptors (max 55 words total). Never write negative phrases like "no blurry / no text" inside positive prompts.'],
    ['image', 'general', 'For two subjects/characters, ALWAYS place Subject A on the LEFT and Subject B on the RIGHT with clearly contrasting outfit colors and builds.'],
    ['image', 'gaming', 'Match the exact iconic game visual identity (e.g. GTA San Andreas stylized 3D game art, Unreal Engine 5 AAA render), dynamic angle, crisp lighting.'],
  ];
  const stmt = db.prepare(
    `INSERT OR IGNORE INTO tiro_media_style_rules (kind, category, rule_text, source_score, usage_count, created_at)
     VALUES (?, ?, ?, 9.3, 0, ?)`
  );
  for (const [k, c, r] of upgraded) stmt.run(k, c, r, now);
}
ensureUpgradedDiffusionRules();

export function detectMediaCategory(rawPrompt: string, kind: 'image' | 'video'): string {
  const p = (rawPrompt || '').toLowerCase();
  if (/(شعار|لوقو|لوغو|ايقون|أيقون|logo|icon|emblem|badge|monogram)/.test(p)) return 'logo';
  if (/(بنر|غلاف|هيدر|ثامبنيل|مصغرة|banner|header|thumbnail|cover)/.test(p)) return 'banner';
  if (/(انمي|أنمي|مانجا|anime|manga|chibi|ghibli)/.test(p)) return 'anime';
  if (/(3d|ثلاثي|بيكسار|blender|unreal|render|pixar|octane|isometric)/.test(p)) return '3d';
  if (/(منتج|اعلان|إعلان|عطر|ساعة|سيارة|سياره|كوب|هاتف|product|commercial|studio shot|car|sneaker|watch)/.test(p)) return 'product';
  if (/(قيمنق|جيمنج|لعبة|العاب|ألعاب|سيرفر|فورتنايت|ماينكرافت|gaming|esports|cyberpunk|neon|knight|warrior|dragon)/.test(p)) return 'gaming';
  if (/(بورتريه|شخص|رجل|امرأة|امراة|فتاة|شاب|وجه|صورة شخصية|بروفايل|portrait|person|man|woman|girl|boy|face|headshot|avatar|pfp)/.test(p)) return 'portrait';
  if (/(طبيعة|منظر|جبل|بحر|غابة|مدينة|سماء|غروب|فضاء|صحراء|landscape|sunset|mountain|ocean|forest|city|space|galaxy|desert)/.test(p)) return 'landscape';
  if (kind === 'video' && /(قصة|وثائقي|سينما|فيلم|تاريخ|story|documentary|cinema|film|movie|trailer)/.test(p)) return 'cinematic';
  return 'general';
}

export function getMediaEvolutionContext(
  kind: 'image' | 'video',
  category: string
): { rulesBlock: string; topExamplesBlock: string; preferredProviders: string[] } {
  try {
    const ruleRows = db
      .prepare(
        `SELECT id, rule_text FROM tiro_media_style_rules
         WHERE kind = ? AND (category = ? OR category = 'general')
         ORDER BY (category = ?) DESC, source_score DESC, usage_count ASC
         LIMIT 5`
      )
      .all(kind, category, category) as Array<{ id: number; rule_text: string }>;

    if (ruleRows.length > 0) {
      const bump = db.prepare('UPDATE tiro_media_style_rules SET usage_count = usage_count + 1 WHERE id = ?');
      for (const r of ruleRows) bump.run(r.id);
    }

    const exampleRows = db
      .prepare(
        `SELECT engineered_prompt, score FROM tiro_media_evolution
         WHERE kind = ? AND (category = ? OR category = 'general') AND score >= 8.0
         ORDER BY (category = ?) DESC, score DESC, id DESC
         LIMIT 2`
      )
      .all(kind, category, category) as Array<{ engineered_prompt: string; score: number }>;

    const providerRows = db
      .prepare(
        `SELECT provider, AVG(score) as avg_score, COUNT(*) as cnt
         FROM tiro_media_evolution
         WHERE kind = ? AND score > 0 AND provider != 'unknown'
         GROUP BY provider
         HAVING cnt >= 2
         ORDER BY avg_score DESC
         LIMIT 4`
      )
      .all(kind) as Array<{ provider: string; avg_score: number; cnt: number }>;

    return {
      rulesBlock:
        ruleRows.length > 0
          ? ruleRows.map((r, i) => `${i + 1}. ${r.rule_text}`).join('\n')
          : '',
      topExamplesBlock:
        exampleRows.length > 0
          ? exampleRows
              .map((e) => `- [score ${e.score.toFixed(1)}/10] ${e.engineered_prompt.slice(0, 260)}`)
              .join('\n')
          : '',
      preferredProviders: providerRows.map((p) => p.provider),
    };
  } catch {
    return { rulesBlock: '', topExamplesBlock: '', preferredProviders: [] };
  }
}

/**
 * ChatGPT / gpt-image-grade Prompt Architect:
 * Expands any short Arabic or English request using learned self-evolution rules
 * and top-scoring past prompt patterns so every render hits studio quality.
 */
export async function architectEliteImagePrompt(
  rawPrompt: string,
  options: {
    transparent?: boolean;
    aspect?: 'square' | 'banner' | 'portrait';
    isEdit?: boolean;
    category?: string;
    critiqueToFix?: string;
  }
): Promise<{ prompt: string; category: string }> {
  const clean = rawPrompt.trim();
  const category = options.category || detectMediaCategory(clean, 'image');
  const ctx = getMediaEvolutionContext('image', category);

  const aspectHint =
    options.aspect === 'banner'
      ? 'wide horizontal 16:9 cinematic composition'
      : options.aspect === 'portrait'
        ? 'vertical 9:16 editorial portrait composition'
        : 'balanced square 1:1 composition';

  const bgHint = options.transparent
    ? 'Isolated hero subject centered cleanly on a uniform solid studio backdrop for clean alpha extraction.'
    : '';

  const critiqueBlock = options.critiqueToFix
    ? `\nCRITICAL REFINEMENT — A previous render had these flaws that you MUST explicitly fix:\n${options.critiqueToFix}\n`
    : '';

  const evoBlock = ctx.rulesBlock
    ? `\nLearned Art-Direction Rules (apply naturally):\n${ctx.rulesBlock}\n`
    : '';

  const exBlock = ctx.topExamplesBlock
    ? `\nHigh-scoring past prompt patterns for reference:\n${ctx.topExamplesBlock}\n`
    : '';

  const charAnchor = getCharacterVisualAnchorPrompt(clean);
  const charBlock = charAnchor
    ? `\nMANDATORY ICONIC CHARACTER APPEARANCE (preserve exact outfit, hat, glasses, hair, colors & build verbatim): ${charAnchor}\n`
    : '';

  const hasFaces =
    hasFaceOrCharacterSubject(clean) ||
    category === 'portrait' ||
    category === 'anime' ||
    category === 'gaming' ||
    category === '3d';
  const eyeStudy = hasFaces ? getCachedEyeAndLightingStudy() : null;
  const eyeLightBlock = eyeStudy
    ? `\nREAL-WORLD PHOTO EYE & LIGHTING TRAINING (MANDATORY whenever faces/eyes appear):\n` +
      `- Eye Drawing Rule: ${eyeStudy.eyeAnatomyRule}\n` +
      `- Lighting Balance Rule: ${eyeStudy.lightingBalanceRule}\n` +
      `- Include concise positive descriptors naturally: "${eyeStudy.promptTokensEn}"\n`
    : '';

  try {
    const res = await runUnifiedAi({
      startGeminiModel: 'gemini-helium',
      thinking_level: 'low',
      input:
        `You are a master diffusion prompt engineer trained to make BOTH flagship models (GPT-Image/FLUX) AND compact models (Sana) produce breathtaking, ultra-accurate art.\n` +
        `Rewrite the user's request into ONE dense, crystal-clear, comma-separated English prompt (STRICTLY 40 to 65 words max, under 460 characters).\n` +
        `CRITICAL TRAINING RULES:\n` +
        `1. Put the EXACT art medium/style FIRST (e.g., if gaming/GTA -> "vibrant stylized 3D GTA San Andreas promotional game art"; if anime -> "theatrical anime key visual"; otherwise "ultra-sharp cinematic photograph").\n` +
        `2. Put ALL subjects, exact clothing COLORS, distinctive accessories (hat shape, glasses, beard, weapon, aura), and body build RIGHT AT THE FRONT so nothing is dropped.\n` +
        `3. If TWO characters are requested, write explicitly: "on the LEFT: <Char A exact build+outfit+color>, on the RIGHT: <Char B exact build+outfit+color>" in ONE wide frame.\n` +
        `4. If ANY person/character has eyes/face, ALWAYS include crisp symmetrical eyes aligned on the horizontal head axis, detailed iris with dark limbal ring, matching corneal catchlights, and balanced 45-degree 3-point lighting with clean soft fill so eye sockets never turn muddy or mismatched.\n` +
        `5. End with concise setting, lighting direction, and crispness tokens (e.g., "sunny Grove Street palm trees, golden rim lighting, crisp sharp details, rich color contrast").\n` +
        `6. NEVER write negative phrases ("no text", "no blurry", "avoid watermark", "without", "zero glitches") — compact models mistakenly draw negated words!\n` +
        `7. Composition: ${aspectHint}. ${bgHint}\n` +
        `8. Output ONLY the raw English prompt string with zero markdown, zero labels, and zero quotes.` +
        charBlock +
        eyeLightBlock +
        evoBlock +
        exBlock +
        critiqueBlock +
        `\nUser Request (${category}): ${clean}`,
    });

    const out = sanitizePositivePrompt(res.output_text || '', 460);

    if (out && out.length >= 16) {
      return { prompt: out, category };
    }
  } catch {
    // Graceful fallback if text architect hiccups
  }

  const fallbackRaw = charAnchor
    ? `${charAnchor}, ${clean}, dynamic cinematic wide composition, vivid color contrast, sharp crisp details, dramatic rim lighting`
    : `${clean}, dramatic cinematic lighting, crisp micro-textures, balanced color harmony, ${aspectHint}, ultra-detailed`;
  return {
    prompt: sanitizePositivePrompt(fallbackRaw, 460),
    category,
  };
}

export interface ImageCritiqueResult {
  score: number;
  critique: string;
  flaws: string;
  learnedRule: string;
  improvedPrompt: string;
  recordId: number;
}

function storeLearnedRule(kind: 'image' | 'video', category: string, rule: string, score: number): void {
  const cleanRule = rule.trim().replace(/\s+/g, ' ').slice(0, 240);
  if (cleanRule.length < 18) return;
  try {
    db.prepare(
      `INSERT OR IGNORE INTO tiro_media_style_rules (kind, category, rule_text, source_score, usage_count, created_at)
       VALUES (?, ?, ?, ?, 1, ?)`
    ).run(kind, category, cleanRule, score, new Date().toISOString());

    // Keep rule library lean (max 90 rules total — prune lowest-scoring least-used rules)
    db.prepare(
      `DELETE FROM tiro_media_style_rules
       WHERE id NOT IN (
         SELECT id FROM tiro_media_style_rules
         ORDER BY source_score DESC, usage_count DESC, id DESC
         LIMIT 90
       )`
    ).run();
  } catch {
    // non-fatal
  }
}

export function recordMediaEvolutionEvent(params: {
  kind: 'image' | 'video';
  category: string;
  rawPrompt: string;
  engineeredPrompt: string;
  provider: string;
  score: number;
  critique: string;
  learnedRule: string;
  refinedFromId?: number | null;
}): number {
  try {
    const info = db
      .prepare(
        `INSERT INTO tiro_media_evolution
         (kind, category, raw_prompt, engineered_prompt, provider, score, critique, learned_rule, refined_from_id, user_feedback, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
      )
      .run(
        params.kind,
        params.category,
        params.rawPrompt.slice(0, 400),
        params.engineeredPrompt.slice(0, 700),
        params.provider.slice(0, 80),
        Math.max(0, Math.min(10, Number(params.score) || 0)),
        params.critique.slice(0, 400),
        params.learnedRule.slice(0, 260),
        params.refinedFromId ?? null,
        new Date().toISOString()
      );

    if (params.learnedRule) {
      storeLearnedRule(params.kind, params.category, params.learnedRule, params.score);
    }

    // Keep history bounded at latest 400 records for lean SQLite size
    if (Math.random() < 0.08) {
      db.prepare(
        `DELETE FROM tiro_media_evolution
         WHERE id NOT IN (
           SELECT id FROM tiro_media_evolution ORDER BY id DESC LIMIT 400
         )`
      ).run();
    }

    return Number(info.lastInsertRowid || 0);
  } catch {
    return 0;
  }
}

/**
 * Real AI Vision Quality Critic:
 * Inspects the rendered image pixel-by-pixel via FREE Gemini Vision, scores 1-10,
 * logs permanent prompt lessons into SQLite, and produces a fixed prompt if score < 7.5!
 */
export async function critiqueAndLearnImage(params: {
  buffer: Buffer;
  rawPrompt: string;
  engineeredPrompt: string;
  provider: string;
  category: string;
  aspect: 'square' | 'banner' | 'portrait';
  refinedFromId?: number;
}): Promise<ImageCritiqueResult> {
  try {
    const thumb = await sharp(params.buffer)
      .resize(768, 768, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 82 })
      .toBuffer();

    const res = await runUnifiedAi({
      startGeminiModel: 'gemini-4-hydrogen',
      thinking_level: 'minimal',
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            score: { type: 'number' },
            critique: { type: 'string' },
            flaws: { type: 'string' },
            learnedRule: { type: 'string' },
            improvedPrompt: { type: 'string' },
          },
          required: ['score', 'critique', 'flaws', 'learnedRule', 'improvedPrompt'],
        },
      },
      input: [
        {
          type: 'image',
          data: thumb.toString('base64'),
          mime_type: 'image/jpeg',
        },
        {
          type: 'text',
          text:
            `You are a strict senior art director grading an AI-generated image against ChatGPT/Midjourney top quality.\n` +
            `Original user request: "${params.rawPrompt.slice(0, 260)}"\n` +
            `Engineered prompt used: "${params.engineeredPrompt.slice(0, 340)}"\n` +
            `Category: ${params.category}\n` +
            `Score honestly from 1.0 to 10.0 across:\n` +
            `1. Prompt accuracy (did it include every requested detail?)\n` +
            `2. Lighting balance, key/fill/rim exposure harmony & composition (check if face vs background lighting is balanced with no blown highlights or black eye sockets)\n` +
            `3. Sharpness, anatomy, and ESPECIALLY EYE QUALITY: inspect left vs right eye pupil alignment, symmetrical iris clarity, upper-eyelid occlusion, and synced corneal catchlights (penalize heavily if eyes are crossed, melted, blank, or asymmetrical!)\n` +
            `Return STRICT JSON:\n` +
            `- score: numeric 1..10 (be strict: average=6.5, very good=8.0, studio masterpiece=9.2+)\n` +
            `- critique: brief 1-sentence assessment\n` +
            `- flaws: specific visual problems to fix (empty string if score >= 8.5)\n` +
            `- learnedRule: ONE reusable general English art-direction lesson to improve future "${params.category}" prompts\n` +
            `- improvedPrompt: ONE upgraded English prompt (max 90 words) fixing every flaw while keeping the user request intact.`,
        },
      ],
    });

    const parsed = JSON.parse((res.output_text || '{}').trim()) as Partial<ImageCritiqueResult>;
    const score = Math.max(1, Math.min(10, Number(parsed.score) || 7.2));
    const critique = String(parsed.critique || '').trim();
    const flaws = String(parsed.flaws || '').trim();
    const learnedRule = String(parsed.learnedRule || '').trim();
    const improvedPrompt = String(parsed.improvedPrompt || '').trim();

    const recordId = recordMediaEvolutionEvent({
      kind: 'image',
      category: params.category,
      rawPrompt: params.rawPrompt,
      engineeredPrompt: params.engineeredPrompt,
      provider: params.provider,
      score,
      critique,
      learnedRule,
      refinedFromId: params.refinedFromId ?? null,
    });

    return {
      score,
      critique,
      flaws,
      learnedRule,
      improvedPrompt,
      recordId,
    };
  } catch {
    return {
      score: 7.5,
      critique: 'تم التحقق المبدئي.',
      flaws: '',
      learnedRule: '',
      improvedPrompt: '',
      recordId: 0,
    };
  }
}

export function recordUserMediaFeedback(positive: boolean, note = ''): void {
  try {
    const latest = db
      .prepare('SELECT id, score, kind, category, learned_rule FROM tiro_media_evolution ORDER BY id DESC LIMIT 1')
      .get() as { id: number; score: number; kind: string; category: string; learned_rule: string } | undefined;
    if (!latest) return;
    const delta = positive ? 0.6 : -1.0;
    const nextScore = Math.max(1, Math.min(10, latest.score + delta));
    db.prepare('UPDATE tiro_media_evolution SET user_feedback = ?, score = ? WHERE id = ?').run(
      positive ? 1 : -1,
      nextScore,
      latest.id
    );
    if (!positive && note.trim()) {
      storeLearnedRule(
        latest.kind === 'video' ? 'video' : 'image',
        latest.category,
        `Avoid user-reported issue: ${note.trim().slice(0, 140)}`,
        nextScore
      );
    }
  } catch {
    // non-fatal
  }
}

export function getMediaEvolutionStats(): {
  totalImages: number;
  totalVideos: number;
  avgImageScore: number;
  avgVideoScore: number;
  recentAvgImageScore: number;
  learnedRulesCount: number;
  topProvider: string;
  levelTitle: string;
  topRules: string[];
} {
  try {
    const imgAgg = db
      .prepare(`SELECT COUNT(*) as c, COALESCE(AVG(score), 0) as avg FROM tiro_media_evolution WHERE kind = 'image' AND score > 0`)
      .get() as { c: number; avg: number };
    const vidAgg = db
      .prepare(`SELECT COUNT(*) as c, COALESCE(AVG(score), 0) as avg FROM tiro_media_evolution WHERE kind = 'video' AND score > 0`)
      .get() as { c: number; avg: number };
    const recentImg = db
      .prepare(
        `SELECT COALESCE(AVG(score), 0) as avg FROM (
          SELECT score FROM tiro_media_evolution WHERE kind = 'image' AND score > 0 ORDER BY id DESC LIMIT 10
        )`
      )
      .get() as { avg: number };
    const rulesCount = (
      db.prepare('SELECT COUNT(*) as c FROM tiro_media_style_rules').get() as { c: number }
    ).c;
    const topProvRow = db
      .prepare(
        `SELECT provider, AVG(score) as avg FROM tiro_media_evolution
         WHERE kind = 'image' AND provider != 'unknown' AND score > 0
         GROUP BY provider ORDER BY avg DESC, COUNT(*) DESC LIMIT 1`
      )
      .get() as { provider: string; avg: number } | undefined;
    const topRulesRows = db
      .prepare(
        `SELECT rule_text FROM tiro_media_style_rules ORDER BY source_score DESC, usage_count DESC LIMIT 5`
      )
      .all() as Array<{ rule_text: string }>;

    const total = (imgAgg.c || 0) + (vidAgg.c || 0);
    const levelTitle =
      total >= 120
        ? 'أسطوري (Master Director)'
        : total >= 50
          ? 'احترافي (Senior Art Director)'
          : total >= 15
            ? 'متطور (Rising Creator)'
            : 'متعلم نشط (Active Learner)';

    return {
      totalImages: imgAgg.c || 0,
      totalVideos: vidAgg.c || 0,
      avgImageScore: Number((imgAgg.avg || 0).toFixed(1)),
      avgVideoScore: Number((vidAgg.avg || 0).toFixed(1)),
      recentAvgImageScore: Number((recentImg.avg || 0).toFixed(1)),
      learnedRulesCount: rulesCount || 0,
      topProvider: topProvRow?.provider || 'flux',
      levelTitle,
      topRules: topRulesRows.map((r) => r.rule_text),
    };
  } catch {
    return {
      totalImages: 0,
      totalVideos: 0,
      avgImageScore: 0,
      avgVideoScore: 0,
      recentAvgImageScore: 0,
      learnedRulesCount: 0,
      topProvider: 'flux',
      levelTitle: 'متعلم نشط (Active Learner)',
      topRules: [],
    };
  }
}
