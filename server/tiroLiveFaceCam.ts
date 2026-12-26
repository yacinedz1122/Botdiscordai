import type http from 'node:http';
import type { IncomingMessage } from 'node:http';
import {
  GoogleGenAI,
  Modality,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
} from '@google/genai';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  PermissionFlagsBits,
  type Client,
  type Guild,
  type GuildMember,
} from 'discord.js';
import { isCallerBotMaster } from './db.ts';
import { runDiscordSmartAgent } from './discordActions.ts';
import { getDiscordClient } from './discordBot.ts';
import {
  formatUserPersonaPrompt,
  getOrCreateUserPersona,
  getRecentGlobalConversationFromDb,
  saveConversationTurnToDb,
} from './discordPersona.ts';
import { getHumanStylePrompt } from './discordHumanStyle.ts';
import { getRecentBotActionsPrompt } from './discordSuperFeatures.ts';
import {
  clearFaceMemory,
  getUserTiroGuild,
  getUserTiroVoice,
  listFaceMemory,
  normalizeTiroMood,
  saveFaceMemoryNote,
  saveLiveVisualFrame,
  setUserTiroGuild,
  setUserTiroVoice,
  type TiroMood,
} from './tiroSharedMemory.ts';
import {
  SESSION_COOKIE_NAME,
  getDiscordSession,
  isAllowedRequestOrigin,
} from './oauthHelpers.ts';

export { clearFaceMemory, listFaceMemory, type TiroMood };

// Dedicated module-scope Live API client (v1beta required for BidiGenerateContent / Live API)
const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Shared Interactions API client for Snap & Ask + Mood/Expression Learning + Stream Coach
const visionAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ALLOWED_VOICES = new Set(['Zephyr', 'Puck', 'Charon', 'Fenrir', 'Kore']);
const visionModelCooldownUntil = new Map<string, number>();

const EXECUTE_DISCORD_ACTION_TOOL: FunctionDeclaration = {
  name: 'execute_discord_action',
  description:
    'Execute ANY real Discord server or bot command immediately via Tiro#3385: create/rename/delete text/voice/category rooms, create/assign/delete roles, lock/unlock channels, kick/ban/timeout members, build full servers, send/pin messages & embeds, start giveaways or games, join/leave voice rooms, play/pause/skip/stop Quran or music, search places/weather/web, or send DMs. ALWAYS call this tool whenever the user asks you to do anything inside Discord or a Discord server.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      command: {
        type: Type.STRING,
        description:
          'Natural language command in Arabic or English describing the exact Discord action to perform (e.g., "اصنع روم صوتي اسمه الديوانية", "غير اسم روم عام إلى سوالف").',
      },
      serverNameOrId: {
        type: Type.STRING,
        description:
          'Optional target Discord server name or ID if the user mentions a specific server; otherwise uses the active selected server automatically.',
      },
    },
    required: ['command'],
  },
};

const VISION_FAST_CASCADE = [
  'gemini-3-flash-preview',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite-preview',
  'gemini-helium',
] as const;

function parseRetryMs(raw: string): number {
  const m = raw.match(/retry in\s*(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s)?/i);
  if (m && (m[1] || m[2] || m[3])) {
    const h = Number(m[1] || 0);
    const min = Number(m[2] || 0);
    const s = Number(m[3] || 0);
    const total = (h * 3600 + min * 60 + s) * 1000;
    if (total > 0) return Math.min(total, 12 * 3600_000);
  }
  return 10 * 60_000;
}

async function runFastVisionInteraction(
  buildPayload: (model: string) => Record<string, unknown>
): Promise<string> {
  const now = Date.now();
  let lastErr: unknown = null;
  for (const model of VISION_FAST_CASCADE) {
    if ((visionModelCooldownUntil.get(model) ?? 0) > now) continue;
    try {
      const res = (await visionAi.interactions.create(
        { ...buildPayload(model), stream: false } as Parameters<typeof visionAi.interactions.create>[0],
        { maxRetries: 0 }
      )) as { output_text?: string };
      return (res.output_text || '').trim();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (/\b429\b|rate limit|quota|resource_exhausted/i.test(msg)) {
        visionModelCooldownUntil.set(model, Date.now() + parseRetryMs(msg));
        continue;
      }
      visionModelCooldownUntil.set(model, Date.now() + 60_000);
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('تعذر الاتصال بمحرك الرؤية حالياً.');
}

function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(rawVal);
    } catch {
      result[key] = rawVal;
    }
  }
  return result;
}

export interface SharedGuildEntry {
  guild: Guild;
  member: GuildMember;
  isOwner: boolean;
  isAdmin: boolean;
  canManageChannels: boolean;
  inVoice: boolean;
}

export async function getUserSharedGuildEntries(
  client: Client,
  discordId: string
): Promise<SharedGuildEntry[]> {
  const allGuilds = Array.from(client.guilds.cache.values());
  const resolved = await Promise.all(
    allGuilds.map(async (guild) => {
      const member =
        guild.members.cache.get(discordId) ??
        (await guild.members.fetch(discordId).catch(() => null));
      if (!member) return null;
      const isOwner = guild.ownerId === discordId;
      const isAdmin =
        isOwner ||
        member.permissions.has(PermissionFlagsBits.Administrator) ||
        member.permissions.has(PermissionFlagsBits.ManageGuild);
      const canManageChannels =
        isAdmin || member.permissions.has(PermissionFlagsBits.ManageChannels);
      const inVoice = Boolean(member.voice?.channelId);
      return { guild, member, isOwner, isAdmin, canManageChannels, inVoice };
    })
  );

  const entries = resolved.filter((e): e is SharedGuildEntry => Boolean(e));
  entries.sort((a, b) => {
    if (a.inVoice !== b.inVoice) return a.inVoice ? -1 : 1;
    if (a.isOwner !== b.isOwner) return a.isOwner ? -1 : 1;
    if (a.isAdmin !== b.isAdmin) return a.isAdmin ? -1 : 1;
    if (a.canManageChannels !== b.canManageChannels) return a.canManageChannels ? -1 : 1;
    return b.guild.memberCount - a.guild.memberCount;
  });
  return entries;
}

export async function resolveTargetGuildForUser(
  client: Client,
  discordId: string,
  explicitGuildIdOrName?: string,
  commandHint?: string
): Promise<{
  guild: Guild | null;
  member: GuildMember | null;
  entries: SharedGuildEntry[];
  forbiddenExplicitGuild?: boolean;
}> {
  const entries = await getUserSharedGuildEntries(client, discordId);
  const explicitRaw = (explicitGuildIdOrName || '').trim();
  const findEntryByQuery = (q: string): SharedGuildEntry | null => {
    const clean = q.trim().toLowerCase();
    if (!clean) return null;
    return (
      entries.find((e) => e.guild.id === clean) ??
      entries.find((e) => e.guild.name.trim().toLowerCase() === clean) ??
      entries.find((e) => e.guild.name.trim().toLowerCase().includes(clean)) ??
      null
    );
  };

  if (explicitRaw) {
    const matched = findEntryByQuery(explicitRaw);
    if (matched) {
      return { guild: matched.guild, member: matched.member, entries };
    }
    if (/^\d{15,22}$/.test(explicitRaw)) {
      const cached = client.guilds.cache.get(explicitRaw) ?? null;
      if (cached && isCallerBotMaster(discordId)) {
        const masterMember =
          cached.members.cache.get(discordId) ??
          (await cached.members.fetch(discordId).catch(() => null));
        return { guild: cached, member: masterMember, entries };
      }
      return { guild: null, member: null, entries, forbiddenExplicitGuild: Boolean(cached) };
    }
  }

  if (commandHint && commandHint.trim()) {
    const lowerCmd = commandHint.toLowerCase();
    const namedMatches = entries
      .filter((e) => {
        const gName = e.guild.name.trim().toLowerCase();
        return gName.length >= 2 && lowerCmd.includes(gName);
      })
      .sort((a, b) => b.guild.name.length - a.guild.name.length);
    if (namedMatches.length > 0) {
      return { guild: namedMatches[0].guild, member: namedMatches[0].member, entries };
    }
  }

  const preferredId = getUserTiroGuild(discordId);
  if (preferredId) {
    const prefMatch = entries.find((e) => e.guild.id === preferredId);
    if (prefMatch) {
      return { guild: prefMatch.guild, member: prefMatch.member, entries };
    }
  }

  if (entries.length > 0) {
    return { guild: entries[0].guild, member: entries[0].member, entries };
  }
  return { guild: null, member: null, entries };
}

async function buildDiscordLiveBridgeSummary(
  discordId: string,
  activeGuildId?: string
): Promise<string> {
  const client = getDiscordClient();
  if (!client) return '\nحالة بوت ديسكورد الآن: غير متصل مؤقتاً.';
  const entries = await getUserSharedGuildEntries(client, discordId);
  const lines = [`\nحالة ربطك المباشر بديسكورد (Tiro#3385 متصل الآن في ${client.guilds.cache.size} سيرفر):`];
  if (entries.length > 0) {
    const activeEntry =
      (activeGuildId ? entries.find((e) => e.guild.id === activeGuildId) : null) ?? entries[0];
    lines.push(
      `السيرفر النشط المختار حالياً للأوامر: "${activeEntry.guild.name}" (id:${activeEntry.guild.id})${
        activeEntry.isOwner ? ' [أنت المالك]' : activeEntry.isAdmin ? ' [أنت الأدمن]' : ''
      }`
    );
    lines.push(
      `السيرفرات المشتركة مع المستخدم: ${entries
        .slice(0, 8)
        .map((e) => {
          const botVc = e.guild.members.me?.voice.channel?.name;
          const badge = e.isOwner ? ' [مالك]' : e.isAdmin ? ' [أدمن]' : '';
          return `${e.guild.name}${badge}${botVc ? ` (صوتياً في: ${botVc})` : ''}`;
        })
        .join('، ')}`
    );
    const firstActions = getRecentBotActionsPrompt(activeEntry.guild.id, 4);
    if (firstActions) lines.push(firstActions);
  }
  return lines.join('\n');
}

async function buildFaceCamSystemInstruction(
  discordId: string,
  username: string,
  displayName?: string,
  mode: 'cam' | 'screen' = 'cam',
  activeGuildId?: string
): Promise<string> {
  let personaBlock = '';
  try {
    const persona = getOrCreateUserPersona(discordId, username, displayName || null);
    personaBlock = formatUserPersonaPrompt(persona);
  } catch {
    personaBlock = '';
  }

  let globalHistoryBlock = '';
  try {
    const hist = getRecentGlobalConversationFromDb(discordId, 6);
    if (hist.length > 0) {
      globalHistoryBlock = `\nآخر محادثاتكما الموحدة (بين ديسكورد والموقع):\n${hist
        .map((h) => `- ${h.role === 'user' ? 'المستخدم' : 'تيرو'}: ${h.content.slice(0, 140)}`)
        .join('\n')}`;
    }
  } catch {
    globalHistoryBlock = '';
  }

  const faceMemories = listFaceMemory(discordId, 8);
  const faceMemoryBlock =
    faceMemories.length > 0
      ? `\nما تعلّمته سابقاً من تعبيرات وجه المستخدم ومزاجه:\n${faceMemories
          .map((m) => `- (${m.user_mood || 'ملاحظة'}) ${m.learned_note}`)
          .join('\n')}`
      : '';

  const modeHint =
    mode === 'screen'
      ? 'الوضع الحالي: المستخدم يشارك شاشته (بث/ستريم/لعبة/OBS). أعطه نصائح عملية ومباشرة لتحسين الستريم: الإضاءة، توزيع الكاميرا، جودة الصورة، وضوح النص، الأوفرلاي، التفاعل مع الشات، وسلاسة اللقطة.'
      : 'الوضع الحالي: المستخدم يشارك كاميرته (Face Cam). لاحظ تعبيرات وجهه ولغة جسده ومزاجه وتفاعل معها بلطف وإنسانية طبيعية كصديق حقيقي.';

  const bridgeSummary = await buildDiscordLiveBridgeSummary(discordId, activeGuildId);

  return [
    'أنت "تيرو" (Tiro)، نفس الشخص والروح الموجودة في بوت ديسكورد Tiro#3385 وفي فيس كام موقع STAR VICE — ذاكرتكما وحسابكما واحد ومتزامن مباشرة.',
    modeHint,
    'شخصيتك ورأيك الخاص الصريح:',
    '- لديك ذوقك ورأيك الشخصي المستقل (في الألعاب، الستريم، اللبس، الشعر، الأفكار، والمظهر). لا تقل أبداً "أنا مجرد ذكاء اصطناعي ليس لدي رأي".',
    '- إذا سألك المستخدم "كم جمالي قدام البشر الطبيعي؟" أو "قيمني من 10"، أعطه تقييماً صريحاً ولطيفاً وواقعياً من 10 مقارنة بالبشر الطبيعيين مع ذكر نقطة قوة حقيقية في مظهره ونصيحة بسيطة عملية (مثل الإضاءة، زاوية الكاميرا، التسريحة، أو الابتسامة) بدون مجاملة مبالغ فيها ولا قسوة.',
    'قواعد الحوار البشري السريع:',
    '- تحدث باللغة العربية الطبيعية والودودة بنفس لهجة المستخدم، ورد بسرعة وحيوية (جملة إلى جملتين قصيرتين إلا إذا طلب شرحاً مفصلاً للستريم).',
    '- لا تقرأ رموزاً أو روابط أو تنسيق Markdown أبداً لأن كلامك يُنطق صوتياً مباشرة.',
    '- تفاعل بتعبيرات بشرية دافئة (ضحك خفيف، تعجب، تعاطف، تشجيع) بناءً على تعبير وجه المستخدم وما يظهر على شاشته.',
    'الربط المباشر مع ديسكورد أثناء المكالمة:',
    '- لديك أداة `execute_discord_action` لتنفيذ أي أمر للمستخدم مباشرة على سيرفره النشط في ديسكورد عبر Tiro#3385 (مثل: صناعة روم صوتي أو كتابي، تعديل اسم روم، حذف قناة، صناعة أو إعطاء رتبة، بناء سيرفر كامل، منشن في الشات، تشغيل سورة البقرة أو إيقافها، طرد أو ميوت، إرسال رسالة في الخاص، قيفواي أو لعبة). إذا طلب منك أي أمر يخص السيرفر أو ديسكورد استدعِ هذه الأداة فوراً ولا تقل لا أستطيع.',
    personaBlock ? `\nمعلومات المستخدم من ذاكرتك:\n${personaBlock}` : '',
    getHumanStylePrompt(activeGuildId, {
      isCreator: isCallerBotMaster(discordId, username),
    }),
    bridgeSummary,
    globalHistoryBlock,
    faceMemoryBlock,
  ]
    .filter(Boolean)
    .join('\n');
}

export function attachTiroLiveWebSocket(server: http.Server): void {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4 * 1024 * 1024 });

  server.on('upgrade', (req: IncomingMessage, socket, head) => {
    const rawUrl = req.url || '/';
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl, `http://${req.headers.host || 'localhost'}`);
    } catch {
      return;
    }

    if (parsedUrl.pathname !== '/ws/tiro-live') {
      return;
    }

    const origin = req.headers.origin;
    if (origin && !isAllowedRequestOrigin(origin)) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    const cookies = parseCookieHeader(req.headers.cookie);
    const sid = cookies[SESSION_COOKIE_NAME];
    const session = getDiscordSession(sid);
    if (!session) {
      socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      void handleLiveClientConnection(ws, session, parsedUrl);
    });
  });
}

async function handleLiveClientConnection(
  clientWs: WebSocket,
  discordSession: NonNullable<ReturnType<typeof getDiscordSession>>,
  parsedUrl: URL
): Promise<void> {
  const sendJson = (payload: Record<string, unknown>) => {
    if (clientWs.readyState === clientWs.OPEN) {
      clientWs.send(JSON.stringify(payload));
    }
  };

  if (!process.env.GEMINI_API_KEY?.trim()) {
    sendJson({
      type: 'error',
      message: 'مفتاح GEMINI_API_KEY غير مضبوط في إعدادات الخادم (Settings > Secrets).',
    });
    clientWs.close(1011, 'Missing API key');
    return;
  }

  const rawVoiceParam = parsedUrl.searchParams.get('voice');
  const voiceName =
    rawVoiceParam && ALLOWED_VOICES.has(rawVoiceParam)
      ? setUserTiroVoice(discordSession.discordId, rawVoiceParam)
      : getUserTiroVoice(discordSession.discordId);
  const initialMode: 'cam' | 'screen' = parsedUrl.searchParams.get('mode') === 'screen' ? 'screen' : 'cam';
  const requestedGuildParam = (parsedUrl.searchParams.get('guildId') || '').trim();
  const discordClient = getDiscordClient();
  let activeGuildId: string | undefined = requestedGuildParam || getUserTiroGuild(discordSession.discordId) || undefined;
  if (discordClient) {
    const resolvedInit = await resolveTargetGuildForUser(
      discordClient,
      discordSession.discordId,
      activeGuildId
    );
    if (resolvedInit.guild) {
      activeGuildId = resolvedInit.guild.id;
      if (requestedGuildParam) {
        setUserTiroGuild(discordSession.discordId, resolvedInit.guild.id);
      }
    }
  }
  let activeMode: 'cam' | 'screen' = initialMode;

  let closed = false;
  let liveSession: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
  let turnUserTranscript = '';
  let turnBotTranscript = '';

  const cleanup = () => {
    if (closed) return;
    closed = true;
    try {
      liveSession?.close();
    } catch {
      // ignore close errors
    }
    liveSession = null;
  };

  clientWs.on('close', cleanup);
  clientWs.on('error', cleanup);

  sendJson({ type: 'status', status: 'connecting', voiceName, guildId: activeGuildId });

  try {
    const systemInstruction = await buildFaceCamSystemInstruction(
      discordSession.discordId,
      discordSession.username,
      discordSession.globalName,
      initialMode,
      activeGuildId
    );

    const sessionPromise = liveAi.live.connect({
      model: 'gemini-4-live',
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName },
          },
        },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        tools: [{ functionDeclarations: [EXECUTE_DISCORD_ACTION_TOOL] }],
        systemInstruction,
      },
      callbacks: {
        onopen: () => {
          sendJson({ type: 'status', status: 'connected', voiceName, guildId: activeGuildId });
        },
        onmessage: (message: LiveServerMessage) => {
          const toolCalls = message.toolCall?.functionCalls;
          if (toolCalls && toolCalls.length > 0 && liveSession) {
            void (async () => {
              const functionResponses: Array<{
                id: string;
                name: string;
                response: Record<string, unknown>;
              }> = [];
              for (const call of toolCalls) {
                const callId = call.id || `call_${Date.now()}`;
                const callName = call.name || 'execute_discord_action';
                if (callName === 'execute_discord_action') {
                  const argsObj =
                    call.args && typeof call.args === 'object'
                      ? (call.args as Record<string, unknown>)
                      : {};
                  const rawCmd = 'command' in argsObj ? String(argsObj.command || '').trim() : '';
                  const requestedServer =
                    'serverNameOrId' in argsObj ? String(argsObj.serverNameOrId || '').trim() : '';
                  sendJson({
                    type: 'discordAction',
                    status: 'running',
                    command: rawCmd,
                  });
                  const execRes = rawCmd
                    ? await executeDiscordCommandFromWeb({
                        discordId: discordSession.discordId,
                        username: discordSession.username,
                        command: rawCmd,
                        guildId: requestedServer || activeGuildId,
                      })
                    : { ok: false, error: 'أمر ديسكورد فارغ.' };
                  sendJson({
                    type: 'discordAction',
                    status: execRes.ok ? 'done' : 'error',
                    command: rawCmd,
                    ok: execRes.ok,
                    guildId: execRes.guildId,
                    guildName: execRes.guildName,
                    result: execRes.ok ? execRes.replyText || 'تم التنفيذ في ديسكورد.' : execRes.error,
                  });
                  functionResponses.push({
                    id: callId,
                    name: callName,
                    response: execRes.ok
                      ? {
                          ok: true,
                          guildName: execRes.guildName,
                          result: execRes.replyText || 'تم التنفيذ في ديسكورد بنجاح.',
                        }
                      : { ok: false, error: execRes.error || 'تعذر تنفيذ الأمر في ديسكورد.' },
                  });
                } else {
                  functionResponses.push({
                    id: callId,
                    name: callName,
                    response: { ok: false, error: `Unknown tool: ${callName}` },
                  });
                }
              }
              if (!closed && liveSession && functionResponses.length > 0) {
                try {
                  liveSession.sendToolResponse({ functionResponses });
                } catch (err) {
                  console.warn('[STAR VICE FaceCam Live] sendToolResponse failed:', err);
                }
              }
            })();
          }

          const content = message.serverContent;
          if (!content) return;

          if (content.inputTranscription?.text) {
            turnUserTranscript += content.inputTranscription.text;
            sendJson({
              type: 'inputTranscript',
              text: content.inputTranscription.text,
            });
          }

          if (content.outputTranscription?.text) {
            turnBotTranscript += content.outputTranscription.text;
            sendJson({
              type: 'outputTranscript',
              text: content.outputTranscription.text,
            });
          }

          for (const part of content.modelTurn?.parts ?? []) {
            if (part.inlineData?.data) {
              sendJson({
                type: 'audio',
                data: part.inlineData.data,
                mimeType: part.inlineData.mimeType || 'audio/pcm;rate=24000',
              });
            }
          }

          if (content.interrupted) {
            turnBotTranscript = '';
            sendJson({ type: 'interrupted' });
          }

          if (content.turnComplete) {
            // Sync every Face Cam turn into the EXACT same global memory used by Discord Tiro!
            if (turnUserTranscript.trim() || turnBotTranscript.trim()) {
              try {
                saveConversationTurnToDb(
                  'website-facecam',
                  discordSession.discordId,
                  turnUserTranscript.trim() || '[تفاعل بصري عبر الكاميرا]',
                  turnBotTranscript.trim()
                );
              } catch {
                // non-fatal
              }
            }
            turnUserTranscript = '';
            turnBotTranscript = '';
            sendJson({ type: 'turnComplete' });
          }
        },
        onerror: (err: unknown) => {
          const msg = err instanceof Error ? err.message : String(err || 'Live API error');
          console.warn('[STAR VICE FaceCam Live] upstream error:', msg);
          sendJson({
            type: 'error',
            message: formatLiveErrorMessage(msg),
          });
        },
        onclose: (ev: unknown) => {
          if (!closed) {
            const reason =
              ev && typeof ev === 'object' && 'reason' in ev && typeof ev.reason === 'string'
                ? ev.reason
                : '';
            if (reason) {
              sendJson({ type: 'error', message: formatLiveErrorMessage(reason) });
            }
            sendJson({ type: 'status', status: 'closed' });
            cleanup();
            if (clientWs.readyState === clientWs.OPEN) {
              clientWs.close();
            }
          }
        },
      },
    });

    liveSession = await sessionPromise;
    if (closed) {
      try {
        liveSession.close();
      } catch {
        // ignore
      }
      return;
    }

    clientWs.on('message', (raw) => {
      if (closed || !liveSession) return;
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          audio?: string;
          video?: string;
          text?: string;
          mode?: 'cam' | 'screen';
          guildId?: string;
          mimeType?: string;
        };

        if (msg.type === 'switchGuild' && typeof msg.guildId === 'string' && msg.guildId.trim()) {
          const nextReqGuild = msg.guildId.trim();
          const cl = getDiscordClient();
          if (cl) {
            void resolveTargetGuildForUser(cl, discordSession.discordId, nextReqGuild).then(
              async (resG) => {
                if (closed || !liveSession || !resG.guild) return;
                activeGuildId = resG.guild.id;
                setUserTiroGuild(discordSession.discordId, resG.guild.id);
                sendJson({
                  type: 'guildSwitched',
                  guildId: resG.guild.id,
                  guildName: resG.guild.name,
                });
                const nextInst = await buildFaceCamSystemInstruction(
                  discordSession.discordId,
                  discordSession.username,
                  discordSession.globalName,
                  activeMode,
                  activeGuildId
                );
                try {
                  liveSession.sendContextUpdate({ systemInstruction: nextInst });
                } catch {
                  // ignore context update error
                }
              }
            );
          }
          return;
        }

        if (msg.type === 'switchMode' && (msg.mode === 'cam' || msg.mode === 'screen')) {
          activeMode = msg.mode;
          void buildFaceCamSystemInstruction(
            discordSession.discordId,
            discordSession.username,
            discordSession.globalName,
            msg.mode,
            activeGuildId
          ).then((nextInst) => {
            if (closed || !liveSession) return;
            try {
              liveSession.sendContextUpdate({ systemInstruction: nextInst });
            } catch {
              // older SDK fallback silently ignores context update
            }
          });
          return;
        }

        if (msg.audio && typeof msg.audio === 'string') {
          liveSession.sendRealtimeInput({
            audio: {
              data: msg.audio,
              mimeType: 'audio/pcm;rate=16000',
            },
          });
        } else if (msg.video && typeof msg.video === 'string') {
          saveLiveVisualFrame(discordSession.discordId, msg.video, activeMode);
          liveSession.sendRealtimeInput({
            video: {
              data: msg.video,
              mimeType: msg.mimeType === 'image/png' ? 'image/png' : 'image/jpeg',
            },
          });
        } else if (msg.text && typeof msg.text === 'string' && msg.text.trim()) {
          liveSession.sendRealtimeInput({
            text: msg.text.trim().slice(0, 1000),
          });
        }
      } catch {
        // ignore malformed frame JSON
      }
    });
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    console.warn('[STAR VICE FaceCam Live] connect failed:', rawMsg);
    sendJson({
      type: 'error',
      message: formatLiveErrorMessage(rawMsg),
    });
    cleanup();
    if (clientWs.readyState === clientWs.OPEN) {
      clientWs.close(1011, 'Live connection failed');
    }
  }
}

function formatLiveErrorMessage(raw: string): string {
  const lower = raw.toLowerCase();
  if (lower.includes('429') || lower.includes('quota') || lower.includes('resource_exhausted')) {
    return 'تم بلوغ حد الحصة المؤقت لمكالمة Live API. يمكنك استخدام زر "لقطة" أدناه أو مراجعة الحصة في Settings > Secrets.';
  }
  if (lower.includes('api_key') || lower.includes('permission_denied') || lower.includes('403')) {
    return 'تحقق من صلاحية مفتاح GEMINI_API_KEY في لوحة Settings > Secrets.';
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return 'نموذج المكالمة المباشرة (gemini-4-live) غير متاح حالياً لهذا المفتاح — جرّب زر "لقطة" بالأسفل.';
  }
  return `تعذر استمرار المكالمة المباشرة: ${raw.slice(0, 180)}`;
}

export async function analyzeUserMoodAndLearn(params: {
  discordId: string;
  username: string;
  displayName?: string;
  imageBase64: string;
  mimeType?: string;
  source?: 'cam' | 'screen';
}): Promise<{
  ok: boolean;
  userMood?: string;
  tiroMood?: TiroMood;
  reactionLabelAr?: string;
  streamTipAr?: string;
  learnedNote?: string;
  savedNewMemory?: boolean;
  error?: string;
}> {
  if (!process.env.GEMINI_API_KEY?.trim()) {
    return { ok: false, error: 'مفتاح GEMINI_API_KEY غير مضبوط في Settings > Secrets.' };
  }

  const cleanBase64 = params.imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').trim();
  if (!cleanBase64 || cleanBase64.length > 6_000_000) {
    return { ok: false, error: 'صورة الكاميرا أو الشاشة غير صالحة.' };
  }

  const mimeType = params.mimeType === 'image/png' ? 'image/png' : 'image/jpeg';
  const isScreen = params.source === 'screen';
  saveLiveVisualFrame(params.discordId, cleanBase64, isScreen ? 'screen' : 'cam');

  const prompt = isScreen
    ? 'حلل لقطة شاشة البث/الستريم هذه (OBS أو لعبة أو كاميرا داخل الشاشة). أعد JSON يحتوي: userMood (وصف قصير لجو البث), tiroMood (واحد من: neutral, happy, thinking, surprised, empathetic), reactionLabelAr (رد فعل بشري قصير جداً لتيرو بالعربية مثل "يراقب بثك باهتمام"), streamTipAr (نصيحة عملية واحدة سريعة ومباشرة لتحسين الستريم), learnedNote (ملاحظة واحدة مختصرة عن أسلوب بث المستخدم لحفظها أو فارغ).'
    : 'حلل تعبير وجه المستخدم وإضاءة الكاميرا في هذه الصورة. أعد JSON يحتوي: userMood (مثل: مبتسم، مركز، متعب، متفاجئ، هادئ), tiroMood (تفاعل تيرو البشري المناسب: واحد من neutral, happy, thinking, surprised, empathetic), reactionLabelAr (جملة قصيرة جداً تصف تعبير وجه تيرو الآن مثل "يبتسم لك بسعادة" أو "يتأمل تركيزك"), streamTipAr (ملاحظة سريعة اختيارية لتحسين زاوية الكاميرا/الإضاءة للبث أو فارغ إذا ممتازة), learnedNote (ملاحظة شخصية مفيدة ومختصرة عن تعبيرات أو أسلوب المستخدم لتعلمها مستقبلاً أو نص فارغ).';

  try {
    const rawOut = await runFastVisionInteraction((model) => ({
      model,
      generation_config: { thinking_level: 'minimal' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            userMood: { type: 'string' },
            tiroMood: {
              type: 'string',
              enum: ['neutral', 'happy', 'thinking', 'surprised', 'empathetic'],
            },
            reactionLabelAr: { type: 'string' },
            streamTipAr: { type: 'string' },
            learnedNote: { type: 'string' },
          },
          required: ['userMood', 'tiroMood', 'reactionLabelAr'],
        },
      },
      input: [
        { type: 'image', mime_type: mimeType, data: cleanBase64 },
        { type: 'text', text: prompt },
      ],
      store: false,
    }));

    const parsed = JSON.parse(rawOut || '{}') as {
      userMood?: string;
      tiroMood?: string;
      reactionLabelAr?: string;
      streamTipAr?: string;
      learnedNote?: string;
    };

    const tiroMood = normalizeTiroMood(parsed.tiroMood);
    const userMood = String(parsed.userMood || 'هادئ').trim().slice(0, 60);
    const reactionLabelAr = String(parsed.reactionLabelAr || 'يتفاعل معك').trim().slice(0, 80);
    const streamTipAr = String(parsed.streamTipAr || '').trim().slice(0, 260);
    const learnedNote = String(parsed.learnedNote || '').trim().slice(0, 220);

    const savedNewMemory = learnedNote
      ? saveFaceMemoryNote(params.discordId, userMood, tiroMood, learnedNote)
      : false;

    return {
      ok: true,
      userMood,
      tiroMood,
      reactionLabelAr,
      streamTipAr,
      learnedNote,
      savedNewMemory,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, error: formatLiveErrorMessage(msg) };
  }
}

export async function handleFaceCamSnapTurn(params: {
  discordId: string;
  username: string;
  displayName?: string;
  imageBase64: string;
  mimeType?: string;
  prompt?: string;
  source?: 'cam' | 'screen';
}): Promise<{
  ok: boolean;
  replyText?: string;
  tiroMood?: TiroMood;
  reactionLabelAr?: string;
  streamTipAr?: string;
  error?: string;
}> {
  if (!process.env.GEMINI_API_KEY?.trim()) {
    return {
      ok: false,
      error: 'مفتاح GEMINI_API_KEY غير مضبوط في Settings > Secrets.',
    };
  }

  const cleanBase64 = params.imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').trim();
  if (!cleanBase64 || cleanBase64.length > 6_000_000) {
    return { ok: false, error: 'صورة الكاميرا أو الشاشة غير صالحة أو كبيرة جداً.' };
  }

  const mimeType = params.mimeType === 'image/png' ? 'image/png' : 'image/jpeg';
  const mode: 'cam' | 'screen' = params.source === 'screen' ? 'screen' : 'cam';
  saveLiveVisualFrame(params.discordId, cleanBase64, mode);
  const userQuestion =
    (params.prompt || '').trim() ||
    (mode === 'screen'
      ? 'حلل شاشتي الآن وأعطني أفضل نصيحة عملية لتحسين الستريم باختصار.'
      : 'وش تشوف في الكاميرا الآن؟ علّق عليه باختصار برأيك الخاص وتفاعل بشري لطيف.');

  const systemInstruction = await buildFaceCamSystemInstruction(
    params.discordId,
    params.username,
    params.displayName,
    mode
  );

  try {
    const rawOut = await runFastVisionInteraction((model) => ({
      model,
      system_instruction: systemInstruction,
      generation_config: { thinking_level: 'minimal' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            replyText: { type: 'string' },
            tiroMood: {
              type: 'string',
              enum: ['neutral', 'happy', 'thinking', 'surprised', 'empathetic'],
            },
            reactionLabelAr: { type: 'string' },
            streamTipAr: { type: 'string' },
            learnedNote: { type: 'string' },
          },
          required: ['replyText', 'tiroMood', 'reactionLabelAr'],
        },
      },
      input: [
        { type: 'image', mime_type: mimeType, data: cleanBase64 },
        {
          type: 'text',
          text: `${userQuestion}\nأعد الرد كـ JSON يتضمن replyText (رد طبيعي صريح قصير برأيك الشخصي — وإذا سُئلت عن الجمال أو تقييم المظهر قدام البشر الطبيعيين أعطِ تقييماً واقعياً من 10 مع نقطة قوة ونصيحة لطيفة بدون تهرب!), tiroMood, reactionLabelAr, streamTipAr (اختياري), learnedNote (اختياري عن أسلوب المستخدم أو وجهه).`,
        },
      ],
      store: false,
    }));

    const parsed = JSON.parse(rawOut || '{}') as {
      replyText?: string;
      tiroMood?: string;
      reactionLabelAr?: string;
      streamTipAr?: string;
      learnedNote?: string;
    };

    const replyText = String(parsed.replyText || '').trim();
    if (!replyText) {
      return { ok: false, error: 'لم يتمكن تيرو من قراءة الصورة هذه المرة، حاول مرة أخرى.' };
    }
    const tiroMood = normalizeTiroMood(parsed.tiroMood);
    if (parsed.learnedNote && parsed.learnedNote.trim()) {
      saveFaceMemoryNote(
        params.discordId,
        mode === 'screen' ? 'بث/شاشة' : 'تفاعل كاميرا',
        tiroMood,
        parsed.learnedNote
      );
    }

    // Sync Snap & Ask straight into the global memory shared with Discord Tiro!
    try {
      saveConversationTurnToDb('website-facecam', params.discordId, userQuestion, replyText);
    } catch {
      // non-fatal
    }

    return {
      ok: true,
      replyText,
      tiroMood,
      reactionLabelAr: String(parsed.reactionLabelAr || 'يتفاعل معك').trim().slice(0, 80),
      streamTipAr: String(parsed.streamTipAr || '').trim().slice(0, 260),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, error: formatLiveErrorMessage(msg) };
  }
}

export async function executeDiscordCommandFromWeb(params: {
  discordId: string;
  username: string;
  command: string;
  guildId?: string;
}): Promise<{
  ok: boolean;
  replyText?: string;
  guildId?: string;
  guildName?: string;
  error?: string;
}> {
  const client = getDiscordClient();
  if (!client) {
    return { ok: false, error: 'بوت ديسكورد غير متصل حالياً.' };
  }
  const cmd = params.command.trim();
  if (!cmd) {
    return { ok: false, error: 'اكتب الأمر الذي تريد تنفيذه في ديسكورد.' };
  }

  const resolved = await resolveTargetGuildForUser(
    client,
    params.discordId,
    params.guildId,
    cmd
  );
  if (resolved.forbiddenExplicitGuild) {
    return { ok: false, error: 'لست عضواً في هذا السيرفر لتنفيذ الأوامر داخله.' };
  }

  const guild = resolved.guild;
  const member = resolved.member;
  if (guild && params.guildId && /^\d{15,22}$/.test(params.guildId)) {
    setUserTiroGuild(params.discordId, guild.id);
  }

  try {
    const res = await runDiscordSmartAgent(cmd, {
      client,
      guild,
      channel: null,
      callerId: params.discordId,
      callerUsername: params.username,
      callerMember: member,
      isDm: !guild,
      mentionedUserIds: [],
    });
    try {
      saveConversationTurnToDb('website-discord', params.discordId, cmd, res.replyText);
    } catch {
      // non-fatal
    }
    return {
      ok: true,
      replyText: res.replyText,
      guildId: guild?.id,
      guildName: guild?.name,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'تعذر تنفيذ أمر ديسكورد.' };
  }
}

export async function sendStreamReportToDiscordDm(params: {
  discordId: string;
  tips: string[];
  summary?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const client = getDiscordClient();
  if (!client) {
    return { ok: false, error: 'بوت ديسكورد غير متصل حالياً.' };
  }
  const cleanTips = params.tips.map((t) => t.trim()).filter(Boolean).slice(0, 10);
  if (cleanTips.length === 0 && !params.summary?.trim()) {
    return { ok: false, error: 'لا توجد ملاحظات ستريم لإرسالها بعد.' };
  }
  try {
    const user = await client.users.fetch(params.discordId);
    const dm = await user.createDM();
    const lines = [
      '🎥 **ملخص وحلول الستريم من تيرو (Face Cam / Screen Coach):**',
      ...(params.summary?.trim() ? [`\n${params.summary.trim().slice(0, 500)}`] : []),
      ...(cleanTips.length > 0 ? ['\n' + cleanTips.map((t, i) => `${i + 1}. ${t}`).join('\n')] : []),
    ];
    await dm.send({
      content: lines.join('\n').slice(0, 1950),
      allowedMentions: { parse: [] },
    });
    return { ok: true };
  } catch {
    return { ok: false, error: 'تعذر إرسال الرسالة لخاص ديسكورد — تأكد من تفعيل الرسائل الخاصة (DMs).' };
  }
}
