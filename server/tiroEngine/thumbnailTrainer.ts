import { db } from '../db.ts';

db.exec(`
  CREATE TABLE IF NOT EXISTS tiro_thumbnail_lessons (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    style_key TEXT NOT NULL UNIQUE,
    title_ar TEXT NOT NULL,
    layout_archetype TEXT NOT NULL DEFAULT 'hero_right_stack',
    pattern_notes TEXT NOT NULL,
    primary_color TEXT NOT NULL DEFAULT '#FFE600',
    accent_color TEXT NOT NULL DEFAULT '#FF2E63',
    bg_start TEXT NOT NULL DEFAULT '#0B132B',
    bg_end TEXT NOT NULL DEFAULT '#1C2541',
    font_family TEXT NOT NULL DEFAULT 'Lalezar',
    target_contrast INTEGER NOT NULL DEFAULT 68,
    target_saturation INTEGER NOT NULL DEFAULT 62,
    uses_arrow INTEGER NOT NULL DEFAULT 1,
    uses_circle INTEGER NOT NULL DEFAULT 0,
    uses_split_vs INTEGER NOT NULL DEFAULT 0,
    times_used INTEGER NOT NULL DEFAULT 0,
    avg_score REAL NOT NULL DEFAULT 82,
    source TEXT NOT NULL DEFAULT 'youtube_blueprint',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`);

export type ThumbnailLayoutArchetype =
  | 'hero_right_stack'
  | 'split_vs_diagonal'
  | 'reaction_callout'
  | 'cinematic_mystery'
  | 'mega_reveal';

export interface ThumbnailLessonRecord {
  id: number;
  style_key: string;
  title_ar: string;
  layout_archetype: ThumbnailLayoutArchetype;
  pattern_notes: string;
  primary_color: string;
  accent_color: string;
  bg_start: string;
  bg_end: string;
  font_family: string;
  target_contrast: number;
  target_saturation: number;
  uses_arrow: number;
  uses_circle: number;
  uses_split_vs: number;
  times_used: number;
  avg_score: number;
  source: string;
  created_at: string;
  updated_at: string;
}

const SEEDED_YOUTUBE_ARCHETYPES: Array<
  Omit<ThumbnailLessonRecord, 'id' | 'times_used' | 'avg_score' | 'created_at' | 'updated_at'>
> = [
  {
    style_key: 'yt_mrbeast_high_pop',
    title_ar: 'أسلوب يوتيوب الفيرال (ألوان قوية + عنوان ضخم)',
    layout_archetype: 'hero_right_stack',
    pattern_notes:
      'خلفية ضبابية مشبعة + شخصية ضخمة على اليمين مع إضاءة خلفية قوية + سطران ضخمان بخط ذهبي/أبيض وحد أسود عريض على اليسار + سهم أحمر يشير للمفاجأة.',
    primary_color: '#FFE600',
    accent_color: '#FF2E4D',
    bg_start: '#082032',
    bg_end: '#2C394B',
    font_family: 'Lalezar',
    target_contrast: 72,
    target_saturation: 70,
    uses_arrow: 1,
    uses_circle: 0,
    uses_split_vs: 0,
    source: 'youtube_blueprint',
  },
  {
    style_key: 'yt_gaming_vs_clash',
    title_ar: 'مواجهة الألعاب VS (شطر مائل + برق)',
    layout_archetype: 'split_vs_diagonal',
    pattern_notes:
      'تقسيم قطري ديناميكي بين شخصيتين بألوان متضادة (أزرق كهربائي مقابل برتقالي/أحمر ناري) + شارة VS ضخمة بالمنتصف + خطوط سرعة وصاعقة برق.',
    primary_color: '#FFF04B',
    accent_color: '#00D4FF',
    bg_start: '#090F26',
    bg_end: '#3A0CA3',
    font_family: 'Changa',
    target_contrast: 74,
    target_saturation: 72,
    uses_arrow: 0,
    uses_circle: 0,
    uses_split_vs: 1,
    source: 'youtube_blueprint',
  },
  {
    style_key: 'yt_reaction_callout',
    title_ar: 'ردة فعل وتفصيل سري (دائرة حمراء + سهم)',
    layout_archetype: 'reaction_callout',
    pattern_notes:
      'شخصية معبّرة كبيرة + دائرة تركيز حمراء متوهجة على النقطة المهمة + سهم أبيض/أحمر سميك + شارة قصيرة حماسية أعلى الزاوية.',
    primary_color: '#FFE84D',
    accent_color: '#EF233C',
    bg_start: '#10172A',
    bg_end: '#2B142F',
    font_family: 'Cairo',
    target_contrast: 70,
    target_saturation: 66,
    uses_arrow: 1,
    uses_circle: 1,
    uses_split_vs: 0,
    source: 'youtube_blueprint',
  },
  {
    style_key: 'yt_cinematic_mystery',
    title_ar: 'قصة وغموض سينمائي (Teal & Orange)',
    layout_archetype: 'cinematic_mystery',
    pattern_notes:
      'تلوين سينمائي تيل/أزرق مع برتقالي ذهبي + هالة ضوء خلفية درامية + عمق ميدان ضبابي قوي + نص عربي قصير ضخم واضح على الجوال.',
    primary_color: '#FFCC33',
    accent_color: '#00C2FF',
    bg_start: '#071A23',
    bg_end: '#1E1118',
    font_family: 'Alexandria',
    target_contrast: 71,
    target_saturation: 58,
    uses_arrow: 0,
    uses_circle: 0,
    uses_split_vs: 0,
    source: 'youtube_blueprint',
  },
  {
    style_key: 'yt_mega_reveal',
    title_ar: 'كشف حصري / تسريب ضخم (أحمر + ذهبي)',
    layout_archetype: 'mega_reveal',
    pattern_notes:
      'إطار عالي التباين مع توهج مركزي ذهبي وأحمر + شارة "عاجل / تسريب" مائلة + عنوان من سطرين متدرجين بالذهبي والأبيض.',
    primary_color: '#FFD60A',
    accent_color: '#FF3B30',
    bg_start: '#160508',
    bg_end: '#0C162D',
    font_family: 'Lalezar',
    target_contrast: 75,
    target_saturation: 70,
    uses_arrow: 1,
    uses_circle: 1,
    uses_split_vs: 0,
    source: 'youtube_blueprint',
  },
];

function ensureSeededThumbnailLessons(): void {
  try {
    const now = new Date().toISOString();
    const stmt = db.prepare(
      `INSERT OR IGNORE INTO tiro_thumbnail_lessons (
         style_key, title_ar, layout_archetype, pattern_notes, primary_color, accent_color,
         bg_start, bg_end, font_family, target_contrast, target_saturation, uses_arrow,
         uses_circle, uses_split_vs, times_used, avg_score, source, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 84, ?, ?, ?)`
    );
    for (const s of SEEDED_YOUTUBE_ARCHETYPES) {
      stmt.run(
        s.style_key,
        s.title_ar,
        s.layout_archetype,
        s.pattern_notes,
        s.primary_color,
        s.accent_color,
        s.bg_start,
        s.bg_end,
        s.font_family,
        s.target_contrast,
        s.target_saturation,
        s.uses_arrow,
        s.uses_circle,
        s.uses_split_vs,
        s.source,
        now,
        now
      );
    }
  } catch {
    // non-fatal
  }
}

ensureSeededThumbnailLessons();

export function listThumbnailLessons(limit = 40): ThumbnailLessonRecord[] {
  return db
    .prepare('SELECT * FROM tiro_thumbnail_lessons ORDER BY avg_score DESC, times_used DESC, id DESC LIMIT ?')
    .all(Math.max(1, Math.min(100, limit))) as ThumbnailLessonRecord[];
}

export function pickBestThumbnailLessonForPrompt(prompt: string): ThumbnailLessonRecord {
  const lower = (prompt || '').toLowerCase();
  const all = listThumbnailLessons(30);

  if (/\bvs\b|ضد|مقابل|مواجهة|قتال|تحدي/.test(lower)) {
    return all.find((l) => l.layout_archetype === 'split_vs_diagonal') || all[0];
  }
  if (/سر|غموض|قصة|مخيف|رعب|تحليل|اكتشاف|تاريخ/.test(lower)) {
    return all.find((l) => l.layout_archetype === 'cinematic_mystery') || all[0];
  }
  if (/تسريب|عاجل|رسمي|خبر|إعلان|اعلان|جديد|gta\s*6|gta\s*vi/.test(lower)) {
    return all.find((l) => l.layout_archetype === 'mega_reveal') || all[0];
  }
  if (/ردة\s*فعل|شاهد|لحظة|خطأ|صدمة|لا\s*يصدق/.test(lower)) {
    return all.find((l) => l.layout_archetype === 'reaction_callout') || all[0];
  }
  return all.find((l) => l.style_key === 'yt_mrbeast_high_pop') || all[0];
}

export function recordThumbnailStyleFromYouTube(params: {
  topicQuery: string;
  avgContrast: number;
  avgSaturation: number;
  primaryColor?: string;
  accentColor?: string;
  notes?: string;
  layoutArchetype?: ThumbnailLayoutArchetype;
}): ThumbnailLessonRecord {
  const slug = params.topicQuery
    .toLowerCase()
    .replace(/[^\w\u0600-\u06FF]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  const styleKey = `yt_learned_${slug || 'topic'}`;
  const now = new Date().toISOString();
  const contrast = Math.max(60, Math.min(86, Math.round(params.avgContrast)));
  const saturation = Math.max(52, Math.min(88, Math.round(params.avgSaturation)));
  const titleAr = `ستايل متعلم من يوتيوب: ${params.topicQuery.slice(0, 36)}`;
  const patternNotes =
    params.notes ||
    `تم تحليل صور يوتيوب الرائجة لموضوع "${params.topicQuery}" — التباين المثالي ${contrast} والتشبع ${saturation}.`;

  db.prepare(
    `INSERT INTO tiro_thumbnail_lessons (
       style_key, title_ar, layout_archetype, pattern_notes, primary_color, accent_color,
       bg_start, bg_end, font_family, target_contrast, target_saturation, uses_arrow,
       uses_circle, uses_split_vs, times_used, avg_score, source, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, '#081226', '#1F1135', 'Lalezar', ?, ?, 1, 0, 0, 1, 86, 'youtube_analyzed', ?, ?)
     ON CONFLICT(style_key) DO UPDATE SET
       target_contrast = excluded.target_contrast,
       target_saturation = excluded.target_saturation,
       pattern_notes = excluded.pattern_notes,
       times_used = times_used + 1,
       updated_at = excluded.updated_at`
  ).run(
    styleKey,
    titleAr,
    params.layoutArchetype || 'hero_right_stack',
    patternNotes.slice(0, 420),
    params.primaryColor || '#FFE600',
    params.accentColor || '#FF2E4D',
    contrast,
    saturation,
    now,
    now
  );

  return db
    .prepare('SELECT * FROM tiro_thumbnail_lessons WHERE style_key = ?')
    .get(styleKey) as ThumbnailLessonRecord;
}

export function addManualThumbnailLesson(params: {
  titleAr: string;
  patternNotes: string;
  layoutArchetype?: ThumbnailLayoutArchetype;
  primaryColor?: string;
  accentColor?: string;
}): ThumbnailLessonRecord {
  const now = new Date().toISOString();
  const key = `user_rule_${Date.now().toString(36)}`;
  db.prepare(
    `INSERT INTO tiro_thumbnail_lessons (
       style_key, title_ar, layout_archetype, pattern_notes, primary_color, accent_color,
       bg_start, bg_end, font_family, target_contrast, target_saturation, uses_arrow,
       uses_circle, uses_split_vs, times_used, avg_score, source, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, '#091124', '#220E2D', 'Lalezar', 72, 68, 1, 0, 0, 0, 90, 'user_critique', ?, ?)`
  ).run(
    key,
    params.titleAr.trim().slice(0, 80),
    params.layoutArchetype || 'hero_right_stack',
    params.patternNotes.trim().slice(0, 420),
    params.primaryColor || '#FFE600',
    params.accentColor || '#FF2E4D',
    now,
    now
  );
  return db
    .prepare('SELECT * FROM tiro_thumbnail_lessons WHERE style_key = ?')
    .get(key) as ThumbnailLessonRecord;
}

export function deleteThumbnailLesson(id: number): boolean {
  const info = db.prepare('DELETE FROM tiro_thumbnail_lessons WHERE id = ?').run(id);
  return info.changes > 0;
}

export function bumpThumbnailLessonScore(styleKey: string, score: number): void {
  try {
    db.prepare(
      `UPDATE tiro_thumbnail_lessons
       SET times_used = times_used + 1,
           avg_score = ROUND((avg_score * times_used + ?) / (times_used + 1), 1),
           updated_at = ?
       WHERE style_key = ?`
    ).run(Math.max(0, Math.min(100, score)), new Date().toISOString(), styleKey);
  } catch {
    // non-fatal
  }
}

export function buildThumbnailLessonsPromptBlock(): string {
  const rows = listThumbnailLessons(10);
  if (rows.length === 0) return '';
  return `\nPROVEN YOUTUBE THUMBNAIL RULES & USER LESSONS (IMITATE THESE):\n${rows
    .map((r, i) => `${i + 1}. [${r.title_ar} | ${r.layout_archetype}]: ${r.pattern_notes}`)
    .join('\n')}\n`;
}

/**
 * Splits a YouTube thumbnail headline into 1–2 punchy bold stacked lines
 * so Arabic/English text is HUGE and readable even on tiny phone screens.
 */
export function wrapThumbnailTitleLines(rawTitle: string, maxCharsPerLine = 14): string[] {
  const words = String(rawTitle || '')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
  if (words.length === 0) return ['مفاجأة!'];
  if (words.length === 1 || rawTitle.length <= maxCharsPerLine) {
    return [words.join(' ')];
  }
  const mid = Math.ceil(words.length / 2);
  let bestSplit = mid;
  let bestDiff = 999;
  for (let i = 1; i < words.length; i++) {
    const l1 = words.slice(0, i).join(' ').length;
    const l2 = words.slice(i).join(' ').length;
    const diff = Math.abs(l1 - l2);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestSplit = i;
    }
  }
  return [words.slice(0, bestSplit).join(' '), words.slice(bestSplit).join(' ')];
}
