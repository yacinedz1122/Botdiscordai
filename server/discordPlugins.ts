import vm from 'node:vm';
import { EmbedBuilder, type Client } from 'discord.js';
import { runUnifiedAi } from './aiCascade.ts';
import {
  db,
  getBotMasterInfo,
  getSetting,
  isCallerBotMaster,
  redactPrivateEmails,
  setSetting,
} from './db.ts';

export type PluginStatus = 'draft' | 'active' | 'disabled' | 'failed' | 'rolled_back';

export interface TiroPluginRecord {
  id: number;
  slug: string;
  name: string;
  description: string;
  trigger_keywords: string; // JSON array
  code: string;
  version: number;
  status: PluginStatus;
  error_count: number;
  consecutive_errors: number;
  last_error: string;
  last_test_report: string;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface PluginVersionRecord {
  id: number;
  plugin_slug: string;
  version: number;
  code: string;
  description: string;
  trigger_keywords: string;
  snapshot_reason: string;
  created_at: string;
}

export interface PluginRunContext {
  input: string;
  args?: Record<string, unknown>;
  user: {
    id: string;
    username: string;
    displayName?: string;
  };
  guild: {
    id: string;
    name: string;
    memberCount: number;
  } | null;
  channel: {
    id: string;
    name: string;
  } | null;
}

export interface PluginExecutionOutput {
  replyText?: string;
  embed?: {
    title?: string;
    description?: string;
    color?: number;
    fields?: Array<{ name: string; value: string; inline?: boolean }>;
    footer?: string;
  };
}

// ==========================================
// 1. PERSISTENT TABLES (isolated from core schema)
// ==========================================

db.exec(`
  CREATE TABLE IF NOT EXISTS tiro_plugins (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    trigger_keywords TEXT NOT NULL DEFAULT '[]',
    code TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'draft',
    error_count INTEGER NOT NULL DEFAULT 0,
    consecutive_errors INTEGER NOT NULL DEFAULT 0,
    last_error TEXT NOT NULL DEFAULT '',
    last_test_report TEXT NOT NULL DEFAULT '',
    created_by TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS tiro_plugin_versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    plugin_slug TEXT NOT NULL,
    version INTEGER NOT NULL,
    code TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    trigger_keywords TEXT NOT NULL DEFAULT '[]',
    snapshot_reason TEXT NOT NULL DEFAULT 'pre_update',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS tiro_plugin_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    plugin_slug TEXT NOT NULL,
    event_type TEXT NOT NULL,
    detail TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_tiro_plugin_versions_slug
    ON tiro_plugin_versions(plugin_slug, version DESC);
  CREATE INDEX IF NOT EXISTS idx_tiro_plugin_logs_slug
    ON tiro_plugin_logs(plugin_slug, id DESC);
`);

function logPluginEvent(slug: string, eventType: string, detail: string): void {
  try {
    db.prepare(
      `INSERT INTO tiro_plugin_logs (plugin_slug, event_type, detail, created_at)
       VALUES (?, ?, ?, ?)`
    ).run(slug, eventType, detail.slice(0, 1200), new Date().toISOString());
  } catch {
    // non-fatal
  }
}

function savePluginSnapshot(plugin: TiroPluginRecord, reason: string): void {
  try {
    db.prepare(
      `INSERT INTO tiro_plugin_versions
       (plugin_slug, version, code, description, trigger_keywords, snapshot_reason, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      plugin.slug,
      plugin.version,
      plugin.code,
      plugin.description,
      plugin.trigger_keywords,
      reason,
      new Date().toISOString()
    );
    // Keep last 10 snapshots per plugin
    db.prepare(
      `DELETE FROM tiro_plugin_versions
       WHERE plugin_slug = ? AND id NOT IN (
         SELECT id FROM tiro_plugin_versions
         WHERE plugin_slug = ?
         ORDER BY id DESC LIMIT 10
       )`
    ).run(plugin.slug, plugin.slug);
  } catch {
    // non-fatal
  }
}

function normalizeSlug(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return cleaned || `plugin_${Date.now().toString(36)}`;
}

// ==========================================
// 2. STATIC SAFETY GUARD
// ==========================================

const FORBIDDEN_PATTERNS: Array<{ regex: RegExp; reason: string }> = [
  { regex: /\brequire\s*\(/i, reason: 'استخدام require محظور داخل الإضافات المعزولة.' },
  { regex: /\bimport\s*\(/i, reason: 'استخدام import الديناميكي محظور.' },
  { regex: /^\s*import\s+/m, reason: 'استيراد الوحدات الخارجية محظور.' },
  { regex: /\bprocess\b/, reason: 'الوصول إلى process محظور.' },
  { regex: /\bglobalThis\b|\bglobal\s*\./, reason: 'الوصول إلى global محظور.' },
  { regex: /\bchild_process\b|\bexecSync\b|\bspawnSync\b/i, reason: 'تنفيذ أوامر النظام محظور.' },
  { regex: /\beval\s*\(|\bnew\s+Function\b|\bFunction\s*\(/, reason: 'التنفيذ الديناميكي eval/Function محظور.' },
  { regex: /__proto__|\.prototype\b|\bconstructor\s*[\[.]/, reason: 'تعديل prototype أو constructor محظور.' },
  { regex: /\bfetch\s*\(|\bXMLHttpRequest\b|\bWebSocket\b/, reason: 'الاتصالات الشبكية المباشرة محظورة.' },
  { regex: /\bsetTimeout\b|\bsetInterval\b|\bsetImmediate\b/, reason: 'المؤقتات المستمرة محظورة داخل الإضافة.' },
  { regex: /\bDISCORD_TOKEN\b|\bGEMINI_API_KEY\b|\bOPENAI_API_KEY\b|\bXAI_API_KEY\b/i, reason: 'ذكر مفاتيح الأسرار محظور.' },
  { regex: /\bfs\s*\.\s*(read|write|unlink|rm|mkdir|rename)/i, reason: 'الوصول لملفات النظام محظور.' },
  { regex: /\bwhile\s*\(\s*true\s*\)|\bfor\s*\(\s*;\s*;\s*\)/, reason: 'الحلقات اللانهائية محظورة.' },
];

export function validatePluginCodeSafety(code: string): { ok: boolean; reason?: string } {
  const trimmed = (code || '').trim();
  if (!trimmed) {
    return { ok: false, reason: 'الكود فارغ.' };
  }
  if (trimmed.length > 18_000) {
    return { ok: false, reason: 'حجم كود الإضافة يتجاوز الحد المسموح (18KB).' };
  }
  for (const rule of FORBIDDEN_PATTERNS) {
    if (rule.regex.test(trimmed)) {
      return { ok: false, reason: rule.reason };
    }
  }
  return { ok: true };
}

// ==========================================
// 3. ISOLATED VM SANDBOX EXECUTION
// ==========================================

const SYNC_TIMEOUT_MS = 1_500;
const ASYNC_TIMEOUT_MS = 3_000;

function sanitizePluginOutput(raw: unknown): PluginExecutionOutput {
  if (typeof raw === 'string') {
    return { replyText: redactPrivateEmails(raw.trim().slice(0, 1800)) };
  }
  if (!raw || typeof raw !== 'object') {
    return { replyText: '' };
  }
  const obj = raw as Record<string, unknown>;
  const out: PluginExecutionOutput = {};
  if (typeof obj.replyText === 'string' && obj.replyText.trim()) {
    out.replyText = redactPrivateEmails(obj.replyText.trim().slice(0, 1800));
  } else if (typeof obj.text === 'string' && obj.text.trim()) {
    out.replyText = redactPrivateEmails(obj.text.trim().slice(0, 1800));
  } else if (typeof obj.message === 'string' && obj.message.trim()) {
    out.replyText = redactPrivateEmails(obj.message.trim().slice(0, 1800));
  }
  if (obj.embed && typeof obj.embed === 'object') {
    const e = obj.embed as Record<string, unknown>;
    const fields = Array.isArray(e.fields)
      ? e.fields
          .slice(0, 10)
          .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === 'object'))
          .map((f) => ({
            name: redactPrivateEmails(String(f.name || '—').slice(0, 200)),
            value: redactPrivateEmails(String(f.value || '—').slice(0, 900)),
            inline: Boolean(f.inline),
          }))
      : undefined;
    out.embed = {
      title: typeof e.title === 'string' ? redactPrivateEmails(e.title.slice(0, 240)) : undefined,
      description:
        typeof e.description === 'string'
          ? redactPrivateEmails(e.description.slice(0, 3500))
          : undefined,
      color: typeof e.color === 'number' && Number.isFinite(e.color) ? Math.floor(e.color) & 0xffffff : 0x6366f1,
      fields,
      footer: typeof e.footer === 'string' ? redactPrivateEmails(e.footer.slice(0, 150)) : undefined,
    };
  }
  return out;
}

export async function executePluginInSandbox(
  slug: string,
  code: string,
  ctx: PluginRunContext,
  options?: { dryRun?: boolean }
): Promise<{ ok: boolean; output?: PluginExecutionOutput; error?: string; durationMs: number }> {
  const startedAt = Date.now();
  const safety = validatePluginCodeSafety(code);
  if (!safety.ok) {
    return { ok: false, error: safety.reason, durationMs: Date.now() - startedAt };
  }

  // Dry-run uses in-memory storage so tests never pollute real plugin KV state
  const memoryStore = new Map<string, string>();
  const kvPrefix = `plugin_kv:${slug}:`;

  const storage = Object.freeze({
    get(key: string): unknown {
      const k = String(key || '').slice(0, 64);
      if (!k) return null;
      const raw = options?.dryRun ? memoryStore.get(k) : getSetting(`${kvPrefix}${k}`) || '';
      if (!raw) return null;
      try {
        return JSON.parse(raw);
      } catch {
        return raw;
      }
    },
    set(key: string, value: unknown): boolean {
      const k = String(key || '').slice(0, 64);
      if (!k) return false;
      const serialized = JSON.stringify(value ?? null);
      if (serialized.length > 8_000) {
        throw new Error('قيمة التخزين تتجاوز الحد المسموح (8KB).');
      }
      if (options?.dryRun) {
        memoryStore.set(k, serialized);
      } else {
        setSetting(`${kvPrefix}${k}`, serialized);
      }
      return true;
    },
    del(key: string): boolean {
      const k = String(key || '').slice(0, 64);
      if (!k) return false;
      if (options?.dryRun) {
        memoryStore.delete(k);
      } else {
        setSetting(`${kvPrefix}${k}`, '');
      }
      return true;
    },
  });

  const utils = Object.freeze({
    randomInt(min: number, max: number): number {
      const lo = Math.ceil(Math.min(min, max));
      const hi = Math.floor(Math.max(min, max));
      return lo + Math.floor(Math.random() * (hi - lo + 1));
    },
    pick<T>(arr: T[]): T | null {
      if (!Array.isArray(arr) || arr.length === 0) return null;
      return arr[Math.floor(Math.random() * arr.length)];
    },
    shuffle<T>(arr: T[]): T[] {
      const copy = Array.isArray(arr) ? [...arr] : [];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    },
    clamp(val: number, min: number, max: number): number {
      return Math.min(Math.max(Number(val) || 0, min), max);
    },
    nowIso(): string {
      return new Date().toISOString();
    },
    formatDate(locale = 'ar-DZ'): string {
      try {
        return new Date().toLocaleString(locale);
      } catch {
        return new Date().toISOString();
      }
    },
  });

  const safeCtx = Object.freeze({
    input: String(ctx.input || '').slice(0, 2000),
    args: ctx.args ? JSON.parse(JSON.stringify(ctx.args)) : {},
    user: Object.freeze({
      id: String(ctx.user.id),
      username: String(ctx.user.username).slice(0, 80),
      displayName: String(ctx.user.displayName || ctx.user.username).slice(0, 80),
    }),
    guild: ctx.guild
      ? Object.freeze({
          id: String(ctx.guild.id),
          name: String(ctx.guild.name).slice(0, 100),
          memberCount: Number(ctx.guild.memberCount) || 0,
        })
      : null,
    channel: ctx.channel
      ? Object.freeze({
          id: String(ctx.channel.id),
          name: String(ctx.channel.name).slice(0, 100),
        })
      : null,
  });

  const sandbox = Object.freeze({
    ctx: safeCtx,
    storage,
    utils,
    Math,
    JSON,
    Date,
    Array,
    Object,
    String,
    Number,
    Boolean,
    RegExp,
    Map,
    Set,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
  });

  const wrappedSource = `(async () => {\n${code}\n})()`;
  let script: vm.Script;
  try {
    script = new vm.Script(wrappedSource, { filename: `plugin:${slug}.js` });
  } catch (err) {
    return {
      ok: false,
      error: `خطأ صياغة (SyntaxError): ${err instanceof Error ? err.message : String(err)}`,
      durationMs: Date.now() - startedAt,
    };
  }

  const vmContext = vm.createContext(sandbox, {
    codeGeneration: { strings: false, wasm: false },
  });

  try {
    const promiseOrVal = script.runInContext(vmContext, { timeout: SYNC_TIMEOUT_MS });
    let timer: NodeJS.Timeout | undefined;
    const rawResult = await Promise.race([
      Promise.resolve(promiseOrVal),
      new Promise<never>((_res, rej) => {
        timer = setTimeout(() => rej(new Error(`تجاوز المهلة الزمنية (${ASYNC_TIMEOUT_MS}ms).`)), ASYNC_TIMEOUT_MS);
      }),
    ]).finally(() => {
      if (timer) clearTimeout(timer);
    });

    const sanitized = sanitizePluginOutput(rawResult);
    if (!sanitized.replyText && !sanitized.embed) {
      return {
        ok: false,
        error: 'أعادت الإضافة ناتجاً فارغاً (يجب إرجاع { replyText } أو { embed }).',
        durationMs: Date.now() - startedAt,
      };
    }
    return { ok: true, output: sanitized, durationMs: Date.now() - startedAt };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      durationMs: Date.now() - startedAt,
    };
  }
}

// ==========================================
// 4. AI CODE GENERATION + AUTO-TEST + 3x SELF-REPAIR LOOP
// ==========================================

interface GeneratedPluginDraft {
  slug: string;
  name: string;
  description: string;
  triggerKeywords: string[];
  code: string;
  testInputs: string[];
}

function parseJsonObjectFromText(text: string): Record<string, unknown> | null {
  const cleaned = text.trim();
  const direct = cleaned.match(/\{[\s\S]*\}/);
  if (!direct) return null;
  try {
    return JSON.parse(direct[0]) as Record<string, unknown>;
  } catch {
    return null;
  }
}

async function generateOrRepairPluginDraft(input: {
  idea: string;
  existingPlugin?: TiroPluginRecord | null;
  previousCode?: string;
  previousError?: string;
  attempt: number;
}): Promise<GeneratedPluginDraft> {
  const repairContext =
    input.previousError && input.previousCode
      ? `\nREPAIR MODE (Attempt ${input.attempt}/3):\nThe previous code FAILED testing with this exact error:\n${input.previousError}\n\nPrevious code:\n${input.previousCode}\n\nFix the bug completely and keep the plugin clean and safe.`
      : '';
  const updateContext = input.existingPlugin
    ? `\nUPDATING existing plugin "${input.existingPlugin.slug}" (${input.existingPlugin.name}, v${input.existingPlugin.version}). Keep its slug as "${input.existingPlugin.slug}".`
    : '';

  const prompt = `You are Tiro's Isolated Plugin Architect. Write a self-contained JavaScript async function body for a Discord bot plugin that runs inside a strict isolated sandbox (NO require, NO import, NO fs, NO fetch, NO process, NO setTimeout/setInterval, NO eval/Function).

Available globals inside the function body:
- ctx: { input: string, args: object, user: { id, username, displayName }, guild: { id, name, memberCount } | null, channel: { id, name } | null }
- storage: { get(key), set(key, value), del(key) } // scoped per-plugin persistent KV (synchronous)
- utils: { randomInt(min, max), pick(arr), shuffle(arr), clamp(n, min, max), nowIso(), formatDate(locale) }
- Standard JS builtins: Math, JSON, Date, Array, Object, String, Number, Boolean, RegExp, Map, Set, parseInt, parseFloat, isNaN, isFinite.

MUST return an object:
{ replyText: "Arabic text", embed?: { title, description, color, fields?: [{ name, value, inline }], footer } }

Feature requested by creator (Yassin):
"${input.idea}"${updateContext}${repairContext}

Return STRICT JSON ONLY (no markdown fences) with these keys:
{
  "slug": "short_english_snake_case",
  "name": "اسم الميزة بالعربية",
  "description": "وصف قصير بالعربية",
  "triggerKeywords": ["كلمة", "keyword"],
  "code": "// JS function body only, ending with return { replyText: ... };",
  "testInputs": ["sample input 1", "sample input 2"]
}`;

  const res = await runUnifiedAi({
    startGeminiModel: 'gemini-helium',
    thinking_level: 'low',
    input: prompt,
  });

  const parsed = parseJsonObjectFromText(res.output_text || '');
  if (!parsed || typeof parsed.code !== 'string' || !parsed.code.trim()) {
    throw new Error('لم يُنتج الذكاء الاصطناعي كود إضافة صالحاً بصيغة JSON.');
  }

  const slug = input.existingPlugin
    ? input.existingPlugin.slug
    : normalizeSlug(String(parsed.slug || input.idea.slice(0, 24)));
  const name = String(parsed.name || slug).trim().slice(0, 80);
  const description = String(parsed.description || input.idea).trim().slice(0, 300);
  const triggerKeywords = Array.isArray(parsed.triggerKeywords)
    ? parsed.triggerKeywords.map((k) => String(k || '').trim()).filter(Boolean).slice(0, 12)
    : [];
  const testInputs = Array.isArray(parsed.testInputs)
    ? parsed.testInputs.map((t) => String(t || '').trim()).filter(Boolean).slice(0, 3)
    : ['اختبار', ''];
  if (testInputs.length === 0) testInputs.push('اختبار');

  return {
    slug,
    name,
    description,
    triggerKeywords,
    code: parsed.code.trim(),
    testInputs,
  };
}

export async function testPluginInSandbox(
  slug: string,
  code: string,
  testInputs: string[]
): Promise<{ ok: boolean; report: string; firstError?: string }> {
  const inputs = testInputs.length > 0 ? testInputs.slice(0, 3) : ['اختبار'];
  const lines: string[] = [];
  for (let i = 0; i < inputs.length; i++) {
    const sample = inputs[i];
    const run = await executePluginInSandbox(
      slug,
      code,
      {
        input: sample,
        args: {},
        user: { id: '1382052090796441753', username: '0u2w.', displayName: 'ياسين' },
        guild: { id: '100000000000000001', name: 'Test Server', memberCount: 42 },
        channel: { id: '200000000000000001', name: 'test-room' },
      },
      { dryRun: true }
    );
    if (!run.ok) {
      lines.push(`❌ Test ${i + 1} ("${sample.slice(0, 30)}"): ${run.error}`);
      return { ok: false, report: lines.join('\n'), firstError: run.error };
    }
    const preview = run.output?.replyText || run.output?.embed?.title || 'embed ok';
    lines.push(`✅ Test ${i + 1} (${run.durationMs}ms): ${preview.slice(0, 80)}`);
  }
  return { ok: true, report: lines.join('\n') };
}

export interface EvolvePluginResult {
  ok: boolean;
  plugin?: TiroPluginRecord;
  attempts: number;
  status: PluginStatus;
  testReport: string;
  error?: string;
}

const MAX_REPAIR_ATTEMPTS = 3;

export async function evolvePlugin(input: {
  idea: string;
  callerId: string;
  callerUsername?: string;
  targetSlug?: string;
  autoActivate?: boolean;
}): Promise<EvolvePluginResult> {
  if (!isCallerBotMaster(input.callerId, input.callerUsername)) {
    return {
      ok: false,
      attempts: 0,
      status: 'failed',
      testReport: '',
      error: '⛔ تطوير وتفعيل الإضافات المعزولة مخصص للمطوّر ياسين فقط (0u2w.).',
    };
  }

  // Never build fake text simulators for features that require core Discord APIs, audio/FFmpeg, or media engines!
  if (
    /(رسالة\s*صوتية|رسائل\s*صوتية|فويس\s*نوت|فويس\s*مسج|مقطع\s*صوتي\s*في\s*الشات|voice\s*message|voice\s*note|audio\s*upload|ffmpeg|discord\s*rest)/i.test(
      input.idea
    )
  ) {
    return {
      ok: false,
      attempts: 0,
      status: 'failed',
      testReport: '',
      error:
        'ميزة **الرسائل الصوتية الحقيقية** (voice notes بموجة صوتية حقيقية قابلة للتشغيل) مدمجة الآن مباشرة في نواة تيرو عبر أداة `send_voice_message` — لا حاجة لصنع محاكي نصي داخل الإضافات المعزولة!',
    };
  }

  const existing = input.targetSlug
    ? (db.prepare('SELECT * FROM tiro_plugins WHERE slug = ?').get(normalizeSlug(input.targetSlug)) as
        | TiroPluginRecord
        | undefined) ?? null
    : null;

  let lastCode = '';
  let lastError = '';
  let lastReport = '';
  let lastDraft: GeneratedPluginDraft | null = null;

  for (let attempt = 1; attempt <= MAX_REPAIR_ATTEMPTS; attempt++) {
    try {
      const draft = await generateOrRepairPluginDraft({
        idea: input.idea,
        existingPlugin: existing,
        previousCode: attempt > 1 ? lastCode : undefined,
        previousError: attempt > 1 ? lastError : undefined,
        attempt,
      });
      lastDraft = draft;
      lastCode = draft.code;

      const testRes = await testPluginInSandbox(draft.slug, draft.code, draft.testInputs);
      lastReport = `[المحاولة ${attempt}/${MAX_REPAIR_ATTEMPTS}]\n${testRes.report}`;

      if (testRes.ok) {
        const now = new Date().toISOString();
        const finalStatus: PluginStatus = input.autoActivate === false ? 'draft' : 'active';
        const bySlug = db
          .prepare('SELECT * FROM tiro_plugins WHERE slug = ?')
          .get(draft.slug) as TiroPluginRecord | undefined;

        if (bySlug) {
          // Snapshot previous version BEFORE replacing so instant rollback always works!
          savePluginSnapshot(bySlug, `before_v${bySlug.version + 1}`);
          db.prepare(
            `UPDATE tiro_plugins
             SET name = ?, description = ?, trigger_keywords = ?, code = ?,
                 version = version + 1, status = ?, consecutive_errors = 0,
                 last_error = '', last_test_report = ?, updated_at = ?
             WHERE slug = ?`
          ).run(
            draft.name,
            draft.description,
            JSON.stringify(draft.triggerKeywords),
            draft.code,
            finalStatus,
            lastReport,
            now,
            draft.slug
          );
        } else {
          db.prepare(
            `INSERT INTO tiro_plugins
             (slug, name, description, trigger_keywords, code, version, status, error_count, consecutive_errors, last_error, last_test_report, created_by, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, 1, ?, 0, 0, '', ?, ?, ?, ?)`
          ).run(
            draft.slug,
            draft.name,
            draft.description,
            JSON.stringify(draft.triggerKeywords),
            draft.code,
            finalStatus,
            lastReport,
            input.callerId,
            now,
            now
          );
        }

        const saved = db
          .prepare('SELECT * FROM tiro_plugins WHERE slug = ?')
          .get(draft.slug) as TiroPluginRecord;
        savePluginSnapshot(saved, `verified_v${saved.version}`);
        logPluginEvent(
          draft.slug,
          attempt > 1 ? 'repair' : 'test_pass',
          `Passed on attempt ${attempt}/${MAX_REPAIR_ATTEMPTS}. Status: ${finalStatus}`
        );

        return {
          ok: true,
          plugin: saved,
          attempts: attempt,
          status: finalStatus,
          testReport: lastReport,
        };
      }

      lastError = testRes.firstError || 'فشل الاختبار بدون رسالة محددة.';
      logPluginEvent(draft.slug, 'test_fail', `Attempt ${attempt}: ${lastError}`);
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      lastReport = `[المحاولة ${attempt}/${MAX_REPAIR_ATTEMPTS}] ❌ ${lastError}`;
    }
  }

  // All 3 attempts failed — save as `failed` WITHOUT touching existing active plugin or core bot!
  const failSlug = lastDraft?.slug || existing?.slug || normalizeSlug(input.idea.slice(0, 24));
  const now = new Date().toISOString();
  if (!existing) {
    try {
      db.prepare(
        `INSERT OR IGNORE INTO tiro_plugins
         (slug, name, description, trigger_keywords, code, version, status, error_count, consecutive_errors, last_error, last_test_report, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 1, 'failed', 1, 1, ?, ?, ?, ?, ?)`
      ).run(
        failSlug,
        lastDraft?.name || failSlug,
        lastDraft?.description || input.idea.slice(0, 300),
        JSON.stringify(lastDraft?.triggerKeywords || []),
        lastCode || '// failed draft',
        lastError,
        lastReport,
        input.callerId,
        now,
        now
      );
    } catch {
      // ignore
    }
  } else {
    logPluginEvent(
      existing.slug,
      'test_fail',
      `Update failed after ${MAX_REPAIR_ATTEMPTS} attempts; kept active v${existing.version} untouched! Error: ${lastError}`
    );
  }

  return {
    ok: false,
    attempts: MAX_REPAIR_ATTEMPTS,
    status: existing ? existing.status : 'failed',
    testReport: lastReport,
    error: `فشل بناء واختبار الميزة بعد ${MAX_REPAIR_ATTEMPTS} محاولات. بقي البوت الأساسي ${
      existing ? `والنسخة السابقة (v${existing.version}) ` : ''
    }سليماً تماماً بدون أي تغيير!\nالسبب الأخير: ${lastError}`,
  };
}

// ==========================================
// 5. RUNTIME DISPATCH, CIRCUIT BREAKER & AUTO-ROLLBACK
// ==========================================

const CIRCUIT_BREAKER_THRESHOLD = 2;

export function rollbackPlugin(
  slug: string,
  reason = 'manual_rollback'
): { ok: boolean; plugin?: TiroPluginRecord; error?: string } {
  const cleanSlug = normalizeSlug(slug);
  const current = db
    .prepare('SELECT * FROM tiro_plugins WHERE slug = ?')
    .get(cleanSlug) as TiroPluginRecord | undefined;
  if (!current) {
    return { ok: false, error: `لم أجد إضافة باسم "${cleanSlug}".` };
  }

  const prev = db
    .prepare(
      `SELECT * FROM tiro_plugin_versions
       WHERE plugin_slug = ? AND version < ?
       ORDER BY version DESC LIMIT 1`
    )
    .get(cleanSlug, current.version) as PluginVersionRecord | undefined;

  if (!prev) {
    return { ok: false, error: `لا توجد نسخة سابقة محفوظة للإضافة "${current.name}" للرجوع إليها.` };
  }

  db.prepare(
    `UPDATE tiro_plugins
     SET code = ?, description = ?, trigger_keywords = ?, version = ?,
         status = 'active', consecutive_errors = 0, last_error = ?, updated_at = ?
     WHERE slug = ?`
  ).run(
    prev.code,
    prev.description,
    prev.trigger_keywords,
    prev.version,
    `Rollback (${reason}) from v${current.version}`,
    new Date().toISOString(),
    cleanSlug
  );
  logPluginEvent(cleanSlug, 'rollback', `Rolled back from v${current.version} to v${prev.version} (${reason})`);

  const restored = db
    .prepare('SELECT * FROM tiro_plugins WHERE slug = ?')
    .get(cleanSlug) as TiroPluginRecord;
  return { ok: true, plugin: restored };
}

async function notifyCreatorAboutCircuitBreak(
  client: Client | undefined,
  plugin: TiroPluginRecord,
  errorText: string,
  actionTaken: string
): Promise<void> {
  if (!client) return;
  try {
    const master = getBotMasterInfo();
    if (!/^\d{17,21}$/.test(master.discordId)) return;
    const user = await client.users.fetch(master.discordId).catch(() => null);
    if (!user) return;
    await user
      .send({
        embeds: [
          new EmbedBuilder()
            .setColor(0xef4444)
            .setTitle(`🛡️ قاطع الأمان أوقف إضافة: ${plugin.name}`)
            .setDescription(
              `**الإضافة:** \`${plugin.slug}\` (v${plugin.version})\n` +
                `**الخطأ:** \`${redactPrivateEmails(errorText).slice(0, 400)}\`\n` +
                `**الإجراء التلقائي:** ${actionTaken}`
            )
            .setTimestamp(),
        ],
      })
      .catch(() => {});
  } catch {
    // non-fatal
  }
}

export async function runActivePlugin(
  slug: string,
  ctx: PluginRunContext,
  options?: { client?: Client }
): Promise<{
  ok: boolean;
  plugin?: TiroPluginRecord;
  output?: PluginExecutionOutput;
  embed?: EmbedBuilder;
  error?: string;
  circuitBreakerTriggered?: boolean;
}> {
  const cleanSlug = normalizeSlug(slug);
  const plugin = db
    .prepare('SELECT * FROM tiro_plugins WHERE slug = ?')
    .get(cleanSlug) as TiroPluginRecord | undefined;

  if (!plugin) {
    return { ok: false, error: `لم أجد إضافة باسم "${cleanSlug}".` };
  }
  if (plugin.status !== 'active') {
    return {
      ok: false,
      error: `الإضافة "${plugin.name}" غير مفعلة حالياً (الحالة: ${plugin.status}).`,
    };
  }

  const run = await executePluginInSandbox(plugin.slug, plugin.code, ctx);
  if (run.ok && run.output) {
    if (plugin.consecutive_errors > 0) {
      db.prepare(
        `UPDATE tiro_plugins SET consecutive_errors = 0, updated_at = ? WHERE slug = ?`
      ).run(new Date().toISOString(), plugin.slug);
    }
    logPluginEvent(plugin.slug, 'run_ok', `OK in ${run.durationMs}ms`);
    let builtEmbed: EmbedBuilder | undefined;
    if (run.output.embed) {
      builtEmbed = new EmbedBuilder().setColor(run.output.embed.color ?? 0x6366f1);
      if (run.output.embed.title) builtEmbed.setTitle(run.output.embed.title);
      if (run.output.embed.description) builtEmbed.setDescription(run.output.embed.description);
      if (run.output.embed.fields && run.output.embed.fields.length > 0) {
        builtEmbed.addFields(run.output.embed.fields);
      }
      if (run.output.embed.footer) builtEmbed.setFooter({ text: run.output.embed.footer });
    }
    return { ok: true, plugin, output: run.output, embed: builtEmbed };
  }

  // Runtime error -> increment counters & trip circuit breaker automatically
  const errMsg = run.error || 'خطأ غير معروف أثناء تشغيل الإضافة.';
  const nextConsecutive = plugin.consecutive_errors + 1;
  db.prepare(
    `UPDATE tiro_plugins
     SET error_count = error_count + 1, consecutive_errors = ?, last_error = ?, updated_at = ?
     WHERE slug = ?`
  ).run(nextConsecutive, errMsg.slice(0, 600), new Date().toISOString(), plugin.slug);
  logPluginEvent(plugin.slug, 'run_error', `Error #${nextConsecutive}: ${errMsg}`);

  if (nextConsecutive >= CIRCUIT_BREAKER_THRESHOLD) {
    const rb = rollbackPlugin(plugin.slug, 'auto_circuit_breaker');
    if (rb.ok && rb.plugin) {
      const actionText = `تم الرجوع تلقائياً للنسخة السابقة السليمة (**v${rb.plugin.version}**).`;
      void notifyCreatorAboutCircuitBreak(options?.client, plugin, errMsg, actionText);
      return {
        ok: false,
        plugin: rb.plugin,
        circuitBreakerTriggered: true,
        error: `🛡️ تعطّلت إضافة **${plugin.name}**، فقام قاطع الأمان بإرجاعها تلقائياً للنسخة السليمة (v${rb.plugin.version}) بدون تأثر البوت!`,
      };
    }
    db.prepare(`UPDATE tiro_plugins SET status = 'disabled', updated_at = ? WHERE slug = ?`).run(
      new Date().toISOString(),
      plugin.slug
    );
    logPluginEvent(plugin.slug, 'circuit_break', `Disabled automatically after ${nextConsecutive} errors.`);
    void notifyCreatorAboutCircuitBreak(
      options?.client,
      plugin,
      errMsg,
      'تم تعطيل الإضافة تلقائياً لحماية البوت الأساسي.'
    );
    return {
      ok: false,
      plugin,
      circuitBreakerTriggered: true,
      error: `🛡️ تعطّلت إضافة **${plugin.name}** وتم إيقافها تلقائياً لحماية البوت الأساسي. (الخطأ: ${errMsg})`,
    };
  }

  return {
    ok: false,
    plugin,
    error: `⚠️ تعذر تشغيل إضافة **${plugin.name}**: ${errMsg}`,
  };
}

// ==========================================
// 6. MANAGEMENT & PROMPT INTEGRATION
// ==========================================

export function listPlugins(): TiroPluginRecord[] {
  return db
    .prepare('SELECT * FROM tiro_plugins ORDER BY status = \'active\' DESC, updated_at DESC')
    .all() as TiroPluginRecord[];
}

export function setPluginStatus(
  slug: string,
  status: 'active' | 'disabled'
): { ok: boolean; plugin?: TiroPluginRecord; error?: string } {
  const cleanSlug = normalizeSlug(slug);
  const plugin = db
    .prepare('SELECT * FROM tiro_plugins WHERE slug = ?')
    .get(cleanSlug) as TiroPluginRecord | undefined;
  if (!plugin) return { ok: false, error: `لم أجد إضافة باسم "${cleanSlug}".` };

  if (status === 'active') {
    const safety = validatePluginCodeSafety(plugin.code);
    if (!safety.ok) return { ok: false, error: `لا يمكن التفعيل: ${safety.reason}` };
  }

  db.prepare(
    `UPDATE tiro_plugins SET status = ?, consecutive_errors = 0, updated_at = ? WHERE slug = ?`
  ).run(status, new Date().toISOString(), cleanSlug);
  logPluginEvent(cleanSlug, status === 'active' ? 'activate' : 'disable', `Set status to ${status}`);
  return {
    ok: true,
    plugin: db.prepare('SELECT * FROM tiro_plugins WHERE slug = ?').get(cleanSlug) as TiroPluginRecord,
  };
}

export function deletePlugin(slug: string): { ok: boolean; error?: string } {
  const cleanSlug = normalizeSlug(slug);
  const res = db.prepare('DELETE FROM tiro_plugins WHERE slug = ?').run(cleanSlug);
  if (res.changes === 0) return { ok: false, error: `لم أجد إضافة باسم "${cleanSlug}".` };
  db.prepare('DELETE FROM tiro_plugin_versions WHERE plugin_slug = ?').run(cleanSlug);
  logPluginEvent(cleanSlug, 'delete', 'Deleted plugin permanently');
  return { ok: true };
}

export function getActivePluginsPrompt(): string {
  try {
    const active = db
      .prepare(
        `SELECT slug, name, description, trigger_keywords, version
         FROM tiro_plugins WHERE status = 'active' ORDER BY updated_at DESC LIMIT 20`
      )
      .all() as Array<{
      slug: string;
      name: string;
      description: string;
      trigger_keywords: string;
      version: number;
    }>;
    if (active.length === 0) return '';
    const lines = active.map((p) => {
      let kw = '';
      try {
        const arr = JSON.parse(p.trigger_keywords) as string[];
        if (arr.length > 0) kw = ` [triggers: ${arr.slice(0, 5).join(', ')}]`;
      } catch {
        // ignore
      }
      return `- \`${p.slug}\` (v${p.version}) — ${p.name}: ${p.description.slice(0, 100)}${kw}`;
    });
    return `\nActiveIsolatedPlugins (run via \`manage_plugins\` with action="run" and slug):\n${lines.join('\n')}`;
  } catch {
    return '';
  }
}

export function buildPluginsEmbed(): EmbedBuilder {
  const plugins = listPlugins();
  const embed = new EmbedBuilder()
    .setColor(0x6366f1)
    .setTitle('🧩 إضافات تيرو الذاتية المعزولة (Plugin Sandbox)')
    .setFooter({ text: 'معزولة عن نواة البوت · فحص وإصلاح ذاتي حتى 3 محاولات · تراجع تلقائي عند الخطأ' });

  if (plugins.length === 0) {
    embed.setDescription(
      'لا توجد إضافات مطوّرة ذاتياً بعد.\nيمكن لـ **ياسين** إنشاء أي ميزة جديدة معزولة بقول: *«تيرو طوّر ميزة جديدة اسمها ...»*'
    );
    return embed;
  }

  const statusEmoji: Record<string, string> = {
    active: '🟢',
    draft: '🟡',
    disabled: '⚪',
    failed: '🔴',
    rolled_back: '🟠',
  };

  const lines = plugins.slice(0, 20).map(
    (p) =>
      `${statusEmoji[p.status] || '⚪'} **${p.name}** (\`${p.slug}\` · v${p.version}) — \`${p.status}\`${
        p.error_count > 0 ? ` · أخطاء: ${p.error_count}` : ''
      }\n${p.description.slice(0, 110)}`
  );
  embed.setDescription(lines.join('\n\n'));
  return embed;
}
