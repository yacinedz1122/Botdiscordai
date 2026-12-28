import { db } from '../db.ts';
import { runUnifiedAi, stripLoneSurrogates } from '../aiCascade.ts';

db.exec(`
  CREATE TABLE IF NOT EXISTS tiro_game_lessons (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    engine_style TEXT NOT NULL DEFAULT 'all',
    error_pattern TEXT NOT NULL,
    fix_rule TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'user_feedback',
    times_applied INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_tiro_game_lessons_style
    ON tiro_game_lessons (engine_style, times_applied DESC);
`);

export interface GameLessonRecord {
  id: number;
  engine_style: string;
  error_pattern: string;
  fix_rule: string;
  source: string;
  times_applied: number;
  created_at: string;
  updated_at: string;
}

const DEFAULT_GAME_LESSONS: Array<{ engine_style: string; error_pattern: string; fix_rule: string }> = [
  {
    engine_style: 'all',
    error_pattern: 'تشغيل اللعبة على localhost أو الحاجة لسيرفر محلي',
    fix_rule:
      'ALWAYS ensure the packaged game launches cleanly without localhost by producing a self-contained PLAY_DIRECTLY.html bundle and direct-launch scripts.',
  },
  {
    engine_style: 'all',
    error_pattern: 'استخدام روابط خارجية معطلة أو TODO أو دوال ناقصة',
    fix_rule:
      'NEVER write TODO comments, empty stubs, or broken relative imports. Every import path must match the exact filename, and every module must export every symbol listed in sharedContracts.',
  },
  {
    engine_style: 'all',
    error_pattern: 'الشخصية أو السيارات تغوص تحت الأرض أو تطير فوق التضاريس',
    fix_rule:
      'ALWAYS ground every character, building, tree, and vehicle using the exact shared groundHeightAt(x, z) function so nothing floats or sinks.',
  },
  {
    engine_style: 'all',
    error_pattern: 'التحكم لا يعمل على الجوال أو الكاميرا تقفل بدون بديل',
    fix_rule:
      'ALWAYS support both Desktop (PointerLock/WASD/Arrows/Space) AND Mobile touch fallback controls (virtual joystick / drag look / action buttons) with clean null checks.',
  },
];

function ensureSeededGameLessons(): void {
  try {
    const count = (db.prepare('SELECT COUNT(*) as c FROM tiro_game_lessons').get() as { c: number }).c;
    if (count > 0) return;
    const now = new Date().toISOString();
    const stmt = db.prepare(
      `INSERT INTO tiro_game_lessons (engine_style, error_pattern, fix_rule, source, times_applied, created_at, updated_at)
       VALUES (?, ?, ?, 'core_training', 0, ?, ?)`
    );
    for (const item of DEFAULT_GAME_LESSONS) {
      stmt.run(item.engine_style, item.error_pattern, item.fix_rule, now, now);
    }
  } catch {
    // non-fatal
  }
}

ensureSeededGameLessons();

export function listGameLessons(limit = 50): GameLessonRecord[] {
  return db
    .prepare('SELECT * FROM tiro_game_lessons ORDER BY id DESC LIMIT ?')
    .all(Math.max(1, Math.min(200, limit))) as GameLessonRecord[];
}

export function addGameLesson(params: {
  engineStyle?: string;
  errorPattern: string;
  fixRule: string;
  source?: string;
}): GameLessonRecord {
  const now = new Date().toISOString();
  const engineStyle = (params.engineStyle || 'all').trim().slice(0, 60) || 'all';
  const errorPattern = params.errorPattern.trim().slice(0, 260);
  const fixRule = params.fixRule.trim().slice(0, 500);
  const source = (params.source || 'user_feedback').trim().slice(0, 40);

  const existing = db
    .prepare('SELECT * FROM tiro_game_lessons WHERE lower(error_pattern) = lower(?) LIMIT 1')
    .get(errorPattern) as GameLessonRecord | undefined;
  if (existing) {
    db.prepare(
      `UPDATE tiro_game_lessons SET fix_rule = ?, updated_at = ?, times_applied = times_applied + 1 WHERE id = ?`
    ).run(fixRule, now, existing.id);
    return db.prepare('SELECT * FROM tiro_game_lessons WHERE id = ?').get(existing.id) as GameLessonRecord;
  }

  const info = db
    .prepare(
      `INSERT INTO tiro_game_lessons (engine_style, error_pattern, fix_rule, source, times_applied, created_at, updated_at)
       VALUES (?, ?, ?, ?, 0, ?, ?)`
    )
    .run(engineStyle, errorPattern, fixRule, source, now, now);
  return db
    .prepare('SELECT * FROM tiro_game_lessons WHERE id = ?')
    .get(Number(info.lastInsertRowid)) as GameLessonRecord;
}

export function deleteGameLesson(id: number): boolean {
  const info = db.prepare('DELETE FROM tiro_game_lessons WHERE id = ?').run(id);
  return info.changes > 0;
}

const BUG_FEEDBACK_RE =
  /(خطأ|أخطاء|اخطاء|مشكلة|مشاكل|يعلق|تعلق|لا\s*يعمل|ما\s*تشتغل|ما\s*يشتغل|يطير|تطير|يغوص|تغوص|تختفي|يختفي|مكسور|سيئ|سيء|ضعيف|صلح|عدل|أصلح|اصلاح|إصلاح|احذف|ثقيل|lag|bug|error|crash|broken|fix|glitch|freeze|sink|float)/i;

/**
 * Automatically extracts a permanent lesson whenever a user reports a game bug or requests a fix.
 */
export async function recordGameLessonFromFeedback(params: {
  text: string;
  engineStyle?: string;
  source?: string;
}): Promise<GameLessonRecord | null> {
  const clean = (params.text || '').trim();
  if (clean.length < 6 || !BUG_FEEDBACK_RE.test(clean)) return null;

  let errorPattern = clean.slice(0, 140);
  let fixRule = `Fix and prevent this reported issue: ${clean.slice(0, 260)}`;

  try {
    const aiOut = await runUnifiedAi({
      providerOrder: ['gemini', 'grok', 'openai'],
      startGeminiModel: 'gemini-3.5-flash-lite',
      thinking_level: 'low',
      system_instruction: `Convert a user's game bug report or fix request into ONE reusable engineering lesson so the game generator avoids repeating it in all future games.
Return ONLY valid JSON:
{ "errorPattern": "short Arabic description of the bug/mistake (max 12 words)", "fixRule": "clear actionable English rule for the code generator (max 35 words)" }`,
      input: `Engine: ${params.engineStyle || 'all'}\nUser feedback: ${clean}`,
      response_format: { type: 'text', mime_type: 'application/json' },
      timeoutMs: 14_000,
    });
    const parsed = JSON.parse(stripLoneSurrogates(aiOut.output_text || '{}')) as {
      errorPattern?: string;
      fixRule?: string;
    };
    if (parsed.errorPattern && parsed.fixRule) {
      errorPattern = String(parsed.errorPattern).trim().slice(0, 220);
      fixRule = String(parsed.fixRule).trim().slice(0, 420);
    }
  } catch {
    // keep direct crisp fallback
  }

  return addGameLesson({
    engineStyle: params.engineStyle || 'all',
    errorPattern,
    fixRule,
    source: params.source || 'auto_feedback',
  });
}

/**
 * Returns formatted prompt instructions from all accumulated mistakes & fixes,
 * and increments times_applied so the user can see which lessons Tiro actively uses.
 */
export function buildLearnedGameLessonsPromptBlock(engineStyle = 'all'): string {
  const rows = db
    .prepare(
      `SELECT * FROM tiro_game_lessons
       WHERE engine_style = 'all' OR lower(engine_style) = lower(?)
       ORDER BY times_applied DESC, id DESC
       LIMIT 16`
    )
    .all(engineStyle) as GameLessonRecord[];

  if (rows.length === 0) return '';

  try {
    const ids = rows.map((r) => r.id);
    const placeholders = ids.map(() => '?').join(',');
    db.prepare(`UPDATE tiro_game_lessons SET times_applied = times_applied + 1 WHERE id IN (${placeholders})`).run(
      ...ids
    );
  } catch {
    // non-fatal
  }

  return `\nLEARNED PAST MISTAKES & PERMANENT FIX RULES (MUST OBEY EVERY SINGLE ONE):\n${rows
    .map((r, i) => `${i + 1}. [Avoid: ${r.error_pattern}] -> ${r.fix_rule}`)
    .join('\n')}\n`;
}
