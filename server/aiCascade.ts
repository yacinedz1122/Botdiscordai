import { GoogleGenAI } from '@google/genai';

export type AiProvider = 'gemini' | 'openai' | 'grok';

export type GeminiTextModel =
  | 'gemini-4-hydrogen'
  | 'gemini-helium'
  | 'gemini-3.5-flash-lite'
  | 'gemini-3-flash-preview'
  | 'gemini-3.1-flash-lite-preview'
  | 'gemini-3.8-flash';

export const GEMINI_CASCADE_ORDER: readonly GeminiTextModel[] = [
  'gemini-4-hydrogen',
  'gemini-helium',
  'gemini-3.5-flash-lite',
  'gemini-3-flash-preview',
  'gemini-3.1-flash-lite-preview',
  'gemini-3.8-flash',
] as const;

// Strictly ordered strongest -> progressively lighter active OpenAI models
export const OPENAI_CASCADE_ORDER: readonly string[] = [
  'gpt-5.5',
  'gpt-5.4',
  'gpt-5.4-mini',
  'gpt-5.4-nano',
  'gpt-5.2',
  'gpt-5.1',
  'gpt-4.1',
  'gpt-4o',
  'gpt-4.1-mini',
  'gpt-4o-mini',
] as const;

// Strictly ordered strongest -> lighter xAI Grok models
export const GROK_CASCADE_ORDER: readonly string[] = [
  'grok-3',
  'grok-3-mini',
  'grok-2-latest',
] as const;

export type ContentBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; data: string; mime_type: string };

export interface FunctionToolDecl {
  type: 'function';
  name: string;
  description?: string;
  parameters?: Record<string, unknown>;
}

export interface SearchToolDecl {
  type: 'google_search';
}

export type UnifiedToolDecl = FunctionToolDecl | SearchToolDecl;

export interface OpenAiToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
}

export interface OpenAiMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content:
    | string
    | null
    | Array<
        | { type: 'text'; text: string }
        | { type: 'image_url'; image_url: { url: string } }
      >;
  tool_calls?: OpenAiToolCall[];
  tool_call_id?: string;
  name?: string;
}

export interface UnifiedAiRequest {
  input: string | ContentBlock[];
  system_instruction?: string;
  /** Which Gemini tier to start from; automatically cascades downward -> ChatGPT -> Grok. */
  startGeminiModel?: GeminiTextModel;
  /** Optional JSON response schema (mapped to Gemini response_format and OpenAI/Grok json_schema/json_object). */
  response_format?: {
    type: 'text';
    mime_type: 'application/json';
    schema?: Record<string, unknown>;
  };
  /** Optional tools (google_search is Gemini-only; function tools work across Gemini, ChatGPT, and Grok). */
  tools?: UnifiedToolDecl[];
  /** Enable Gemini google_search grounding as Tier 0 before standard model cascade. */
  tryGoogleSearch?: boolean;
  /** Pre-built OpenAI-style conversation messages (used automatically on mid-loop fallback to ChatGPT/Grok). */
  messages?: OpenAiMessage[];
  /** Optional Gemini thinking_level (defaults to 'minimal' for fast fallback efficiency). */
  thinking_level?: 'minimal' | 'low' | 'medium' | 'high';
  /** Allow skipping Gemini when calling ChatGPT/Grok directly (e.g. mid-loop fallback). */
  skipGemini?: boolean;
  /** Timeout for OpenAI/Grok HTTP requests in ms. */
  timeoutMs?: number;
}

export interface NormalizedToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface UnifiedAiResponse {
  output_text: string;
  provider: AiProvider;
  modelUsed: string;
  toolCalls: NormalizedToolCall[];
  /** Present when provider === 'gemini'. */
  rawInteraction?: Record<string, unknown>;
  /** Present when provider === 'openai' | 'grok'. */
  assistantMessage?: OpenAiMessage;
  /** Gemini steps when provider === 'gemini'. */
  steps?: Array<Record<string, unknown>>;
}

// Per-model cooldown tracker (key format: `${provider}:${model}` or `gemini:google_search`)
const modelCooldownUntil = new Map<string, number>();

let cachedGeminiClient: GoogleGenAI | null = null;
let cachedGeminiKey = '';

function getCleanEnvKey(...names: string[]): string {
  for (const name of names) {
    const val = process.env[name]?.trim();
    if (val && !val.startsWith('MY_')) {
      return val;
    }
  }
  return '';
}

export function getGeminiClient(): GoogleGenAI {
  const apiKey = getCleanEnvKey('GEMINI_API_KEY');
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server secrets.');
  }
  if (cachedGeminiClient && cachedGeminiKey === apiKey) {
    return cachedGeminiClient;
  }
  cachedGeminiClient = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
      // Fail fast on 429/5xx so our cascade switches models in ~100ms instead of stalling 20s+ in SDK retry loops
      retryOptions: { attempts: 1 },
    },
  });
  cachedGeminiKey = apiKey;
  return cachedGeminiClient;
}

function getOpenAiConfig(): { apiKey: string; baseUrl: string; models: string[] } | null {
  const apiKey = getCleanEnvKey('OPENAI_API_KEY');
  if (!apiKey) return null;
  const baseUrl = (process.env.OPENAI_BASE_URL?.trim() || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const custom = process.env.OPENAI_MODEL?.trim();
  const models = Array.from(
    new Set([custom, ...OPENAI_CASCADE_ORDER].filter((m): m is string => Boolean(m)))
  );
  return { apiKey, baseUrl, models };
}

function getGrokConfig(): { apiKey: string; baseUrl: string; models: string[] } | null {
  const apiKey = getCleanEnvKey('XAI_API_KEY', 'GROK_API_KEY');
  if (!apiKey) return null;
  const baseUrl = (process.env.XAI_BASE_URL?.trim() || 'https://api.x.ai/v1').replace(/\/+$/, '');
  const custom = process.env.GROK_MODEL?.trim();
  const models = Array.from(
    new Set([custom, ...GROK_CASCADE_ORDER].filter((m): m is string => Boolean(m)))
  );
  return { apiKey, baseUrl, models };
}

export function isAccountExhaustedError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const lower = raw.toLowerCase();
  return (
    lower.includes('no credits remaining') ||
    lower.includes('used all available credits') ||
    lower.includes('insufficient_quota') ||
    lower.includes('reached its monthly') ||
    lower.includes('add credits') ||
    lower.includes('billing') ||
    raw.includes('402')
  );
}

export function isQuotaOrRateLimitError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const lower = raw.toLowerCase();
  return (
    raw.includes('429') ||
    raw.includes('RESOURCE_EXHAUSTED') ||
    raw.includes('402') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('rate_limit') ||
    lower.includes('too many requests') ||
    lower.includes('insufficient_quota') ||
    lower.includes('billing') ||
    lower.includes('credit') ||
    lower.includes('exhausted') ||
    lower.includes('no credits remaining') ||
    lower.includes('used all available credits')
  );
}

export function isFallbackWorthyError(err: unknown): boolean {
  if (isQuotaOrRateLimitError(err)) return true;
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const lower = raw.toLowerCase();
  if (lower.includes('api_key_invalid') || lower.includes('api key not valid')) {
    return false;
  }
  return (
    raw.includes('403') ||
    raw.includes('404') ||
    raw.includes('500') ||
    raw.includes('502') ||
    raw.includes('503') ||
    raw.includes('504') ||
    lower.includes('permission-denied') ||
    lower.includes('not_found') ||
    lower.includes('not found') ||
    lower.includes('model_not_found') ||
    lower.includes('deprecated') ||
    lower.includes('does not exist') ||
    lower.includes('overloaded') ||
    lower.includes('high demand') ||
    lower.includes('unavailable') ||
    lower.includes('decommissioned') ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('aborted') ||
    lower.includes('fetch failed') ||
    lower.includes('unable to make request') ||
    lower.includes('econnreset') ||
    lower.includes('etimedout') ||
    lower.includes('socket') ||
    lower.includes('network') ||
    lower.includes('cooldown') ||
    lower.includes('thinking level') ||
    lower.includes('thinking_level') ||
    lower.includes('gemini_api_key is not configured')
  );
}

function parseRetryHintMs(raw: string): number | null {
  const match = raw.match(/retry in\s+(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s)?/i);
  if (!match) return null;
  const hours = Number(match[1] || 0);
  const mins = Number(match[2] || 0);
  const secs = Number(match[3] || 0);
  const totalMs = (hours * 3600 + mins * 60 + secs) * 1000;
  if (totalMs <= 0) return null;
  // Cap at 6 hours so models are still periodically re-checked if user upgrades quota
  return Math.min(totalMs, 6 * 60 * 60 * 1000);
}

function getCooldownMs(err: unknown): number {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const lower = raw.toLowerCase();
  const isDailyLimit =
    lower.includes('per day') ||
    lower.includes('daily') ||
    lower.includes('requests per day');
  const hinted = parseRetryHintMs(raw);
  if (
    raw.includes('404') ||
    lower.includes('not_found') ||
    lower.includes('model_not_found') ||
    lower.includes('deprecated') ||
    lower.includes('does not exist') ||
    lower.includes('decommissioned')
  ) {
    return 60 * 60 * 1000;
  }
  if (isAccountExhaustedError(err)) {
    return 15 * 60 * 1000;
  }
  if (isDailyLimit) {
    if (hinted && hinted >= 60_000) return hinted;
    return 60 * 60 * 1000;
  }
  if (isQuotaOrRateLimitError(err)) {
    // Respect short retry hints (capped at 20s) for burst RPM limits so models recover fast
    if (hinted && hinted > 0) return Math.min(hinted, 20 * 1000);
    return 12 * 1000;
  }
  // Transient 5xx / overload / high demand / timeout — short retry window so working models recover quickly
  return 10 * 1000;
}

export async function withAiTimeout<T>(promise: Promise<T>, timeoutMs = 12_000, label = 'AI call'): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs}ms`)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function markModelCooldown(key: string, err: unknown): void {
  const ms = getCooldownMs(err);
  modelCooldownUntil.set(key, Date.now() + ms);
}

export function clearSingleModelCooldown(key: string): void {
  modelCooldownUntil.delete(key);
}

export function isModelOnCooldown(key: string): boolean {
  const until = modelCooldownUntil.get(key) || 0;
  if (until > Date.now()) return true;
  if (until > 0) modelCooldownUntil.delete(key);
  return false;
}

export function clearModelCooldowns(): void {
  modelCooldownUntil.clear();
}

export function getAiCascadeStatus(): {
  providers: Array<{ provider: AiProvider; configured: boolean; models: string[] }>;
  cooldowns: Record<string, number>;
} {
  const openAi = getOpenAiConfig();
  const grok = getGrokConfig();
  const now = Date.now();
  const cooldowns: Record<string, number> = {};
  for (const [key, until] of modelCooldownUntil.entries()) {
    if (until > now) cooldowns[key] = Math.ceil((until - now) / 1000);
  }
  return {
    providers: [
      {
        provider: 'gemini',
        configured: Boolean(getCleanEnvKey('GEMINI_API_KEY')),
        models: [...GEMINI_CASCADE_ORDER],
      },
      {
        provider: 'openai',
        configured: Boolean(openAi),
        models: openAi ? openAi.models : [...OPENAI_CASCADE_ORDER],
      },
      {
        provider: 'grok',
        configured: Boolean(grok),
        models: grok ? grok.models : [...GROK_CASCADE_ORDER],
      },
    ],
    cooldowns,
  };
}

export function getQuotaBackoffMs(err: unknown): number {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const hinted = parseRetryHintMs(raw);
  if (hinted && hinted >= 60_000) {
    return Math.min(hinted, 2 * 60 * 60 * 1000);
  }
  return 30 * 60 * 1000;
}

export function hasAnyConfiguredAiProvider(): boolean {
  return Boolean(
    getCleanEnvKey('GEMINI_API_KEY') ||
      getCleanEnvKey('OPENAI_API_KEY') ||
      getCleanEnvKey('XAI_API_KEY', 'GROK_API_KEY')
  );
}

export function getGeminiCascadeFrom(start?: GeminiTextModel): GeminiTextModel[] {
  if (!start) return [...GEMINI_CASCADE_ORDER];
  const idx = GEMINI_CASCADE_ORDER.indexOf(start);
  if (idx === -1) return [...GEMINI_CASCADE_ORDER];
  return GEMINI_CASCADE_ORDER.slice(idx);
}

function toOpenAiUserContent(
  input: string | ContentBlock[]
): OpenAiMessage['content'] {
  if (typeof input === 'string') return input;
  const parts: Array<
    | { type: 'text'; text: string }
    | { type: 'image_url'; image_url: { url: string } }
  > = [];
  for (const block of input) {
    if (block.type === 'text') {
      parts.push({ type: 'text', text: block.text });
    } else if (block.type === 'image') {
      const mime = block.mime_type || 'image/png';
      parts.push({
        type: 'image_url',
        image_url: { url: `data:${mime};base64,${block.data}` },
      });
    }
  }
  return parts.length > 0 ? parts : '';
}

function buildOpenAiMessages(req: UnifiedAiRequest): OpenAiMessage[] {
  if (req.messages && req.messages.length > 0) {
    return req.messages;
  }
  const msgs: OpenAiMessage[] = [];
  let sysText = req.system_instruction?.trim() || '';
  if (req.response_format?.mime_type === 'application/json') {
    const schemaNote = req.response_format.schema
      ? `\nReturn ONLY valid JSON matching this JSON schema:\n${JSON.stringify(req.response_format.schema)}`
      : '\nReturn ONLY valid JSON.';
    sysText = `${sysText}${schemaNote}`.trim();
  }
  if (sysText) {
    msgs.push({ role: 'system', content: sysText });
  }
  msgs.push({ role: 'user', content: toOpenAiUserContent(req.input) });
  return msgs;
}

function toOpenAiTools(tools?: UnifiedToolDecl[]) {
  if (!tools || tools.length === 0) return undefined;
  const fnTools = tools
    .filter((t): t is FunctionToolDecl => t.type === 'function')
    .map((t) => ({
      type: 'function' as const,
      function: {
        name: t.name,
        description: t.description || '',
        parameters: t.parameters || { type: 'object', properties: {} },
      },
    }));
  return fnTools.length > 0 ? fnTools : undefined;
}

function parseToolCallsFromGeminiSteps(
  steps?: Array<Record<string, unknown>>
): NormalizedToolCall[] {
  if (!steps) return [];
  const calls: NormalizedToolCall[] = [];
  for (const step of steps) {
    if (step.type === 'function_call') {
      const rawArgs = step.arguments;
      calls.push({
        id: String(step.id || `call_${calls.length}`),
        name: String(step.name || ''),
        arguments:
          rawArgs && typeof rawArgs === 'object'
            ? (rawArgs as Record<string, unknown>)
            : {},
      });
    }
  }
  return calls;
}

function parseToolCallsFromOpenAi(rawCalls?: OpenAiToolCall[]): NormalizedToolCall[] {
  if (!rawCalls || rawCalls.length === 0) return [];
  return rawCalls.map((c, idx) => {
    let parsed: Record<string, unknown> = {};
    try {
      const obj = JSON.parse(c.function?.arguments || '{}');
      if (obj && typeof obj === 'object') parsed = obj as Record<string, unknown>;
    } catch {
      parsed = {};
    }
    return {
      id: c.id || `call_${idx}`,
      name: c.function?.name || '',
      arguments: parsed,
    };
  });
}

async function callOpenAiCompatible(
  provider: 'openai' | 'grok',
  config: { apiKey: string; baseUrl: string; models: string[] },
  model: string,
  req: UnifiedAiRequest
): Promise<UnifiedAiResponse> {
  const messages = buildOpenAiMessages(req);
  const tools = toOpenAiTools(req.tools);

  const body: Record<string, unknown> = {
    model,
    messages,
  };
  if (tools) {
    body.tools = tools;
    body.tool_choice = 'auto';
  }
  if (req.response_format?.mime_type === 'application/json') {
    body.response_format = { type: 'json_object' };
  }

  const res = await fetch(`${config.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(req.timeoutMs || 30000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`[${provider.toUpperCase()} ${model}] HTTP ${res.status}: ${errText.slice(0, 300)}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{
      message?: OpenAiMessage;
    }>;
  };
  const msg = data.choices?.[0]?.message;
  const textContent =
    typeof msg?.content === 'string'
      ? msg.content
      : Array.isArray(msg?.content)
        ? msg.content
            .filter((p): p is { type: 'text'; text: string } => p.type === 'text')
            .map((p) => p.text)
            .join('')
        : '';

  return {
    output_text: textContent.trim(),
    provider,
    modelUsed: model,
    toolCalls: parseToolCallsFromOpenAi(msg?.tool_calls),
    assistantMessage: msg,
  };
}

export function resolveThinkingLevelForModel(
  model: GeminiTextModel,
  requested?: 'minimal' | 'low' | 'medium' | 'high'
): 'minimal' | 'low' | 'medium' | 'high' {
  const level = requested || 'minimal';
  // Models where 'minimal' returns HTTP 400 or stalls: route cleanly to 'low'
  if (
    level === 'minimal' &&
    (model === 'gemini-4-hydrogen' ||
      model === 'gemini-3.8-flash' ||
      model === 'gemini-3.1-flash-lite-preview')
  ) {
    return 'low';
  }
  return level;
}

/**
 * Executes an AI request with automatic cascading fallback:
 * 1. Gemini models from higher -> lower (gemini-4-hydrogen -> gemini-helium -> gemini-3.5-flash-lite -> gemini-3-flash-preview -> gemini-3.1-flash-lite-preview -> gemini-3.8-flash)
 * 2. ChatGPT (OpenAI: gpt-5.5 -> ... -> gpt-4o-mini or OPENAI_MODEL)
 * 3. Grok (xAI: grok-3 -> grok-3-mini -> grok-2-latest or GROK_MODEL)
 */
export async function runUnifiedAi(req: UnifiedAiRequest): Promise<UnifiedAiResponse> {
  const attempts: string[] = [];
  let lastErr: unknown = null;

  // ── 1. GEMINI CASCADE (higher -> lower) ──
  if (!req.skipGemini) {
    let ai: GoogleGenAI | null = null;
    try {
      ai = getGeminiClient();
    } catch (err) {
      lastErr = err;
      attempts.push('gemini (no key)');
    }

    if (ai) {
      const geminiModels = getGeminiCascadeFrom(req.startGeminiModel);
      const activeGeminiModels = geminiModels.filter((m) => !isModelOnCooldown(`gemini:${m}`));

      // Optional Gemini Google Search grounding attempt before plain model calls
      if (req.tryGoogleSearch && !isModelOnCooldown('gemini:google_search')) {
        const searchModel = activeGeminiModels[0];
        if (searchModel && !isModelOnCooldown(`gemini:${searchModel}`)) {
          try {
            const hasSearch = (req.tools || []).some((t) => t.type === 'google_search');
            const toolsWithSearch: UnifiedToolDecl[] = hasSearch
              ? [...(req.tools || [])]
              : req.tools
                ? [...req.tools, { type: 'google_search' }]
                : [{ type: 'google_search' }];
            const res = await withAiTimeout(
              ai.interactions.create(
                {
                  model: searchModel,
                  input: req.input,
                  system_instruction: req.system_instruction,
                  tools: toolsWithSearch as never,
                  generation_config: {
                    thinking_level: resolveThinkingLevelForModel(searchModel, req.thinking_level),
                  },
                  store: false,
                } as Parameters<typeof ai.interactions.create>[0],
                { maxRetries: 0 }
              ),
              req.timeoutMs || 18_000,
              `gemini:${searchModel}+search`
            );
            const typed = res as { output_text?: string; steps?: Array<Record<string, unknown>> };
            return {
              output_text: typed.output_text?.trim() || '',
              provider: 'gemini',
              modelUsed: searchModel,
              toolCalls: parseToolCallsFromGeminiSteps(typed.steps),
              rawInteraction: typed as Record<string, unknown>,
              steps: typed.steps,
            };
          } catch (err) {
            lastErr = err;
            attempts.push(`gemini:${searchModel}+search`);
            if (!isFallbackWorthyError(err)) throw err;
            markModelCooldown('gemini:google_search', err);
            const errMsg = err instanceof Error ? err.message : String(err ?? '');
            if (/404|not_found/i.test(errMsg)) {
              markModelCooldown(`gemini:${searchModel}`, err);
            }
            console.info(
              `[AI Cascade] Stepping down from ${searchModel} (+google_search) to next available model.`
            );
          }
        }
      }

      // Standard downward Gemini model cascade (plus safety-net probes if all models were previously marked on cooldown)
      const cascadeList: GeminiTextModel[] =
        activeGeminiModels.length > 0
          ? geminiModels
          : (['gemini-3-flash-preview', 'gemini-3.1-flash-lite-preview', 'gemini-3.5-flash-lite'] as GeminiTextModel[]);
      const probingEvenIfCooldown = activeGeminiModels.length === 0;

      for (const model of cascadeList) {
        const cooldownKey = `gemini:${model}`;
        if (!probingEvenIfCooldown && isModelOnCooldown(cooldownKey)) {
          attempts.push(`${cooldownKey} (cooldown)`);
          continue;
        }
        try {
          const buildGeminiPayload = (thinkingLevel: 'minimal' | 'low' | 'medium' | 'high') => {
            const payload: Record<string, unknown> = {
              model,
              input: req.input,
              system_instruction: req.system_instruction,
              generation_config: {
                thinking_level: thinkingLevel,
              },
              store: false,
            };
            if (req.response_format) payload.response_format = req.response_format;
            if (req.tools && req.tools.length > 0) payload.tools = req.tools;
            return payload;
          };

          const resolvedThinking = resolveThinkingLevelForModel(model, req.thinking_level);
          let res: unknown;
          try {
            res = await withAiTimeout(
              ai.interactions.create(
                buildGeminiPayload(resolvedThinking) as Parameters<typeof ai.interactions.create>[0],
                { maxRetries: 0 }
              ),
              req.timeoutMs || 18_000,
              cooldownKey
            );
          } catch (innerErr) {
            const innerMsg = innerErr instanceof Error ? innerErr.message : String(innerErr ?? '');
            if (/thinking.?level|THINKING_LEVEL_MINIMAL/i.test(innerMsg) && resolvedThinking !== 'low') {
              res = await withAiTimeout(
                ai.interactions.create(
                  buildGeminiPayload('low') as Parameters<typeof ai.interactions.create>[0],
                  { maxRetries: 0 }
                ),
                req.timeoutMs || 18_000,
                cooldownKey
              );
            } else {
              throw innerErr;
            }
          }
          clearSingleModelCooldown(cooldownKey);
          const typed = res as { output_text?: string; steps?: Array<Record<string, unknown>> };
          return {
            output_text: typed.output_text?.trim() || '',
            provider: 'gemini',
            modelUsed: model,
            toolCalls: parseToolCallsFromGeminiSteps(typed.steps),
            rawInteraction: typed as Record<string, unknown>,
            steps: typed.steps,
          };
        } catch (err) {
          lastErr = err;
          attempts.push(cooldownKey);
          if (!isFallbackWorthyError(err)) throw err;
          markModelCooldown(cooldownKey, err);
          console.info(
            `[AI Cascade] ${cooldownKey} unavailable; falling back to next lower model.`
          );
        }
      }
    }
  }

  // ── 2. CHATGPT (OPENAI) FALLBACK (strongest -> weakest) ──
  const openAiCfg = getOpenAiConfig();
  if (openAiCfg && !isModelOnCooldown('provider:openai')) {
    for (const model of openAiCfg.models) {
      const cooldownKey = `openai:${model}`;
      if (isModelOnCooldown(cooldownKey)) {
        attempts.push(`${cooldownKey} (cooldown)`);
        continue;
      }
      try {
        console.info(`[AI Cascade] Switching to ChatGPT (${model}).`);
        return await callOpenAiCompatible('openai', openAiCfg, model, req);
      } catch (err) {
        lastErr = err;
        attempts.push(cooldownKey);
        if (!isFallbackWorthyError(err)) throw err;
        markModelCooldown(cooldownKey, err);
        if (isAccountExhaustedError(err)) {
          markModelCooldown('provider:openai', err);
          console.info('[AI Cascade] OpenAI credits exhausted; skipping to Grok.');
          break;
        }
        console.info(`[AI Cascade] ${cooldownKey} unavailable; stepping down to lighter ChatGPT model.`);
      }
    }
  } else if (openAiCfg) {
    attempts.push('openai (account cooldown)');
  } else {
    attempts.push('openai (OPENAI_API_KEY not set)');
  }

  // ── 3. GROK (xAI) FALLBACK (strongest -> weakest) ──
  const grokCfg = getGrokConfig();
  if (grokCfg && !isModelOnCooldown('provider:grok')) {
    for (const model of grokCfg.models) {
      const cooldownKey = `grok:${model}`;
      if (isModelOnCooldown(cooldownKey)) {
        attempts.push(`${cooldownKey} (cooldown)`);
        continue;
      }
      try {
        console.info(`[AI Cascade] Switching to Grok (${model}).`);
        return await callOpenAiCompatible('grok', grokCfg, model, req);
      } catch (err) {
        lastErr = err;
        attempts.push(cooldownKey);
        if (!isFallbackWorthyError(err)) throw err;
        markModelCooldown(cooldownKey, err);
        if (isAccountExhaustedError(err)) {
          markModelCooldown('provider:grok', err);
          console.info('[AI Cascade] Grok credits exhausted.');
          break;
        }
        console.info(`[AI Cascade] ${cooldownKey} unavailable; stepping down to lighter Grok model.`);
      }
    }
  } else if (grokCfg) {
    attempts.push('grok (account cooldown)');
  } else {
    attempts.push('grok (XAI_API_KEY not set)');
  }

  const summary = `All AI providers exhausted or unavailable (${attempts.join(' -> ')}).`;
  if (lastErr instanceof Error) {
    throw new Error(`${lastErr.message} | ${summary}`);
  }
  throw new Error(summary);
}
