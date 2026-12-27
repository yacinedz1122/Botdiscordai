import type { Express, Request, Response } from 'express';
import { ChannelType, type TextBasedChannel } from 'discord.js';
import { db } from './db.ts';
import { getDiscordBotInfo, getDiscordClient } from './discordBot.ts';
import { runUnifiedAi, type UnifiedToolDecl } from './aiCascade.ts';

/**
 * =========================================================================
 * AI LIFE & OS DASHBOARD — INTEGRATION CONFIGURATION
 * =========================================================================
 * Insert your live keys in `.env` (or container secrets) — never hardcode:
 *   - GEMINI_API_KEY         : Powers 3D House function calling & Vision
 *   - DISCORD_BOT_API_URL    : Optional external Render/GitHub bot API URL
 *                              (leave empty to use the built-in live client)
 *   - INSTAGRAM_GRAPH_TOKEN  : Meta Instagram Graph API long-lived token
 *   - INSTAGRAM_VERIFY_TOKEN : Webhook verification token for Meta Dashboard
 */
export const LIFE_OS_CONFIG = {
  get DISCORD_BOT_API_URL() {
    return (process.env.DISCORD_BOT_API_URL || '').trim();
  },
  get INSTAGRAM_GRAPH_TOKEN() {
    return (process.env.INSTAGRAM_GRAPH_TOKEN || '').trim();
  },
  get INSTAGRAM_VERIFY_TOKEN() {
    return (process.env.INSTAGRAM_VERIFY_TOKEN || 'tiro_life_os_verify').trim();
  },
  get INSTAGRAM_ACCOUNT_ID() {
    return (process.env.INSTAGRAM_ACCOUNT_ID || '').trim();
  },
  get GEMINI_API_KEY() {
    return (process.env.GEMINI_API_KEY || '').trim();
  },
};

// Ensure lightweight SQLite tables for Instagram simulator/webhook & room state
db.exec(`
  CREATE TABLE IF NOT EXISTS life_os_ig_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    thread_id TEXT NOT NULL,
    sender_name TEXT NOT NULL,
    sender_handle TEXT NOT NULL DEFAULT '',
    direction TEXT NOT NULL DEFAULT 'in',
    text TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS life_os_discord_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL DEFAULT 'dm',
    channel_id TEXT NOT NULL,
    channel_name TEXT NOT NULL DEFAULT '',
    author_id TEXT NOT NULL,
    author_name TEXT NOT NULL,
    is_bot INTEGER NOT NULL DEFAULT 0,
    content TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS life_os_house_state (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    state_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`);

export interface SmartHouseState {
  lights: {
    living: boolean;
    desk: boolean;
    bedroom: boolean;
    ceiling: boolean;
  };
  decor: {
    walls: string;
    sofa: string;
    rug: string;
    desk: string;
    ambiance: 'cozy' | 'cyber' | 'daylight' | 'night';
  };
  cameraTarget: 'overview' | 'desk' | 'sofa' | 'bed' | 'window' | 'lamp';
}

const DEFAULT_HOUSE_STATE: SmartHouseState = {
  lights: { living: true, desk: true, bedroom: true, ceiling: true },
  decor: {
    walls: '#242936',
    sofa: '#334155',
    rug: '#3f3f46',
    desk: '#3a2c24',
    ambiance: 'cozy',
  },
  cameraTarget: 'overview',
};

function loadHouseState(): SmartHouseState {
  try {
    const row = db
      .prepare('SELECT state_json FROM life_os_house_state WHERE id = 1')
      .get() as { state_json: string } | undefined;
    if (row?.state_json) {
      const parsed = JSON.parse(row.state_json) as Partial<SmartHouseState>;
      return {
        lights: { ...DEFAULT_HOUSE_STATE.lights, ...(parsed.lights || {}) },
        decor: { ...DEFAULT_HOUSE_STATE.decor, ...(parsed.decor || {}) },
        cameraTarget: parsed.cameraTarget || 'overview',
      };
    }
  } catch {
    // ignore corrupt state
  }
  return { ...DEFAULT_HOUSE_STATE, lights: { ...DEFAULT_HOUSE_STATE.lights }, decor: { ...DEFAULT_HOUSE_STATE.decor } };
}

function saveHouseState(state: SmartHouseState): void {
  db.prepare(
    `INSERT INTO life_os_house_state (id, state_json, updated_at)
     VALUES (1, ?, ?)
     ON CONFLICT(id) DO UPDATE SET state_json = excluded.state_json, updated_at = excluded.updated_at`
  ).run(JSON.stringify(state), new Date().toISOString());
}

// Seed initial Instagram thread once so UI has realistic structure even before webhook connects
function seedIgIfEmpty(): void {
  const count = (db.prepare('SELECT COUNT(*) as c FROM life_os_ig_messages').get() as { c: number }).c;
  if (count > 0) return;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO life_os_ig_messages (thread_id, sender_name, sender_handle, direction, text, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run('ig_yassin', 'Yassin', '@yassin.dev', 'in', 'أهلاً تيرو! رابط Instagram Graph API جاهز، تقدر تشوف الرسائل هنا؟', now);
  db.prepare(
    `INSERT INTO life_os_ig_messages (thread_id, sender_name, sender_handle, direction, text, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run('ig_yassin', 'Tiro', '@tiro.ai', 'out', 'إيه جاهز! أول ما يوصل أي DM جديد يطلعلك التنبيه الأحمر هنا وأرد عليه تلقائياً.', now);
}
seedIgIfEmpty();

// ── Real-time Unread Notification Tracking ───────────────────────────────────

const unreadCounts = new Map<string, number>(); // key: `guild:<id>` | `dm:<id>` | `ig:<threadId>`
export interface LifeOsAlert {
  id: string;
  platform: 'discord_guild' | 'discord_dm' | 'instagram';
  targetId: string;
  title: string;
  preview: string;
  aiReply?: string;
  createdAt: number;
}
const recentAlerts: LifeOsAlert[] = [];

function pushAlert(alert: Omit<LifeOsAlert, 'id' | 'createdAt'>): LifeOsAlert {
  const full: LifeOsAlert = {
    ...alert,
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    createdAt: Date.now(),
  };
  recentAlerts.unshift(full);
  if (recentAlerts.length > 20) recentAlerts.pop();
  return full;
}

/**
 * Called by server/discordBot.ts on every incoming messageCreate event
 * so the OS Dashboard displays live red unread badges immediately.
 */
export function recordLifeOsIncomingDiscordMessage(input: {
  guildId: string;
  channelId: string;
  channelName?: string;
  authorId: string;
  authorName: string;
  isBot?: boolean;
  content: string;
}): void {
  try {
    const cleanText = (input.content || '').trim().slice(0, 600);
    if (!cleanText) return;
    db.prepare(
      `INSERT INTO life_os_discord_events (guild_id, channel_id, channel_name, author_id, author_name, is_bot, content, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      input.guildId || 'dm',
      input.channelId,
      input.channelName || '',
      input.authorId,
      input.authorName,
      input.isBot ? 1 : 0,
      cleanText,
      new Date().toISOString()
    );

    // Trim table to latest 400 rows for low RAM / disk footprint
    db.prepare(
      `DELETE FROM life_os_discord_events WHERE id NOT IN (SELECT id FROM life_os_discord_events ORDER BY id DESC LIMIT 400)`
    ).run();

    const isDm = !input.guildId || input.guildId === 'dm';
    const badgeKey = isDm ? `dm:${input.channelId}` : `guild:${input.guildId}`;
    unreadCounts.set(badgeKey, (unreadCounts.get(badgeKey) || 0) + 1);

    pushAlert({
      platform: isDm ? 'discord_dm' : 'discord_guild',
      targetId: isDm ? input.channelId : input.guildId,
      title: isDm ? `DM من ${input.authorName}` : `${input.authorName} في #${input.channelName || 'chat'}`,
      preview: cleanText.slice(0, 120),
    });
  } catch {
    // non-fatal
  }
}

// ── Gemini Function Calling Tools for 3D Smart House ─────────────────────────

const SMART_HOUSE_TOOLS: UnifiedToolDecl[] = [
  {
    type: 'function',
    name: 'controlLight',
    description: 'Turn smart house lights on or off in a specific room/zone or all rooms.',
    parameters: {
      type: 'object',
      properties: {
        room: {
          type: 'string',
          enum: ['living', 'desk', 'bedroom', 'ceiling', 'all'],
          description: 'Target room or light zone.',
        },
        state: {
          type: 'string',
          enum: ['on', 'off'],
          description: 'Desired light state.',
        },
      },
      required: ['room', 'state'],
    },
  },
  {
    type: 'function',
    name: 'changeDecor',
    description: 'Change wall color, sofa color, rug color, desk color, or overall lighting ambiance in the 3D house.',
    parameters: {
      type: 'object',
      properties: {
        item: {
          type: 'string',
          enum: ['walls', 'sofa', 'rug', 'desk', 'ambiance'],
          description: 'Which item or atmosphere to update.',
        },
        colorOrStyle: {
          type: 'string',
          description: 'Hex color (e.g. #1e293b) OR style name (cozy, cyber, daylight, night, warm blue, crimson, emerald, etc.).',
        },
      },
      required: ['item', 'colorOrStyle'],
    },
  },
  {
    type: 'function',
    name: 'lookAt',
    description:
      'Move the virtual 3D camera toward a target object or zone, capture a snapshot of the room, and inspect what is visible.',
    parameters: {
      type: 'object',
      properties: {
        target: {
          type: 'string',
          enum: ['overview', 'desk', 'sofa', 'bed', 'window', 'lamp'],
          description: 'Area or object to look at.',
        },
      },
      required: ['target'],
    },
  },
];

const NAMED_COLORS: Array<[RegExp, string]> = [
  [/(أزرق\s*داكن|كحلي|navy|dark\s*blue)/i, '#1e293b'],
  [/(أزرق|ازرق|blue)/i, '#2563eb'],
  [/(سماوي|cyan|teal)/i, '#0e7490'],
  [/(أحمر|احمر|عنابي|red|crimson)/i, '#7f1d1d'],
  [/(أخضر|اخضر|زيتي|green|emerald|sage)/i, '#1e3a2f'],
  [/(بنفسجي|موف|purple|violet)/i, '#4c1d95'],
  [/(وردي|زهري|pink|rose)/i, '#831843'],
  [/(رمادي|رصاصي|gray|grey|slate)/i, '#334155'],
  [/(أسود|اسود|black|obsidian)/i, '#14161c'],
  [/(أبيض|ابيض|كريمي|بيج|white|cream|beige)/i, '#cbd5e1'],
  [/(بني|خشبي|brown|walnut|wood)/i, '#4a3225'],
  [/(برتقالي|ذهبي|دافئ|amber|orange|gold|warm)/i, '#92400e'],
];

function resolveColorHex(raw: string, fallback: string): string {
  const clean = (raw || '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(clean)) return clean;
  if (/^#[0-9a-fA-F]{3}$/.test(clean)) {
    return `#${clean[1]}${clean[1]}${clean[2]}${clean[2]}${clean[3]}${clean[3]}`;
  }
  const found = NAMED_COLORS.find(([re]) => re.test(clean));
  return found ? found[1] : fallback;
}

function resolveAmbiance(raw: string): SmartHouseState['decor']['ambiance'] {
  const s = (raw || '').toLowerCase();
  if (/cyber|سايبر|نيون|neon|gaming/.test(s)) return 'cyber';
  if (/day|morning|نهار|صباح|شمس|bright/.test(s)) return 'daylight';
  if (/night|ليل|مظلم|ظلام|dark|sleep/.test(s)) return 'night';
  return 'cozy';
}

export interface HouseActionExecuted {
  tool: 'controlLight' | 'changeDecor' | 'lookAt';
  args: Record<string, string>;
}

// ── Route Registration ───────────────────────────────────────────────────────

export function registerLifeOsRoutes(app: Express): void {
  // 1. Public integration status (never exposes secrets)
  app.get('/api/life-os/config', (_req: Request, res: Response) => {
    const botInfo = getDiscordBotInfo();
    res.json({
      ok: true,
      integrations: {
        geminiConfigured: Boolean(LIFE_OS_CONFIG.GEMINI_API_KEY),
        discordConnected: botInfo.connected,
        discordUsername: botInfo.username || 'Tiro',
        discordExternalApiConfigured: Boolean(LIFE_OS_CONFIG.DISCORD_BOT_API_URL),
        instagramConfigured: Boolean(LIFE_OS_CONFIG.INSTAGRAM_GRAPH_TOKEN),
        instagramAccountIdConfigured: Boolean(LIFE_OS_CONFIG.INSTAGRAM_ACCOUNT_ID),
      },
      houseState: loadHouseState(),
      placeholders: {
        discordApiEnv: 'DISCORD_BOT_API_URL',
        instagramTokenEnv: 'INSTAGRAM_GRAPH_TOKEN',
        instagramAccountIdEnv: 'INSTAGRAM_ACCOUNT_ID',
        geminiKeyEnv: 'GEMINI_API_KEY',
      },
    });
  });

  // 2. Real-time feed (actual Discord guilds, DMs, Instagram threads, unread badges, latest alerts)
  app.get('/api/life-os/feed', (_req: Request, res: Response) => {
    const client = getDiscordClient();
    const guilds: Array<{
      id: string;
      name: string;
      icon: string | null;
      memberCount: number;
      unread: number;
      channels: Array<{ id: string; name: string }>;
    }> = [];

    if (client && client.isReady()) {
      for (const g of client.guilds.cache.values()) {
        const textChannels = Array.from(g.channels.cache.values())
          .filter((c) => c.type === ChannelType.GuildText)
          .slice(0, 12)
          .map((c) => ({ id: c.id, name: c.name }));
        guilds.push({
          id: g.id,
          name: g.name,
          icon: g.iconURL({ size: 128, extension: 'png' }) || null,
          memberCount: g.memberCount || 0,
          unread: unreadCounts.get(`guild:${g.id}`) || 0,
          channels: textChannels,
        });
      }
    }

    // Discord DM channels built from live recorded DM events
    const dmRows = db
      .prepare(
        `SELECT channel_id, author_name, content, created_at
         FROM life_os_discord_events
         WHERE guild_id = 'dm'
         ORDER BY id DESC LIMIT 40`
      )
      .all() as Array<{ channel_id: string; author_name: string; content: string; created_at: string }>;
    const dmMap = new Map<string, { channelId: string; userName: string; lastMessage: string; updatedAt: string; unread: number }>();
    for (const row of dmRows) {
      if (!dmMap.has(row.channel_id)) {
        dmMap.set(row.channel_id, {
          channelId: row.channel_id,
          userName: row.author_name,
          lastMessage: row.content.slice(0, 80),
          updatedAt: row.created_at,
          unread: unreadCounts.get(`dm:${row.channel_id}`) || 0,
        });
      }
    }

    // Instagram DM threads
    const igRows = db
      .prepare(
        `SELECT thread_id, sender_name, sender_handle, text, created_at
         FROM life_os_ig_messages
         ORDER BY id DESC LIMIT 50`
      )
      .all() as Array<{ thread_id: string; sender_name: string; sender_handle: string; text: string; created_at: string }>;
    const igMap = new Map<string, { threadId: string; name: string; handle: string; lastMessage: string; updatedAt: string; unread: number }>();
    for (const r of igRows) {
      if (!igMap.has(r.thread_id)) {
        igMap.set(r.thread_id, {
          threadId: r.thread_id,
          name: r.sender_name === 'Tiro' ? r.thread_id.replace(/^ig_/, '') : r.sender_name,
          handle: r.sender_handle || `@${r.thread_id.replace(/^ig_/, '')}`,
          lastMessage: r.text.slice(0, 80),
          updatedAt: r.created_at,
          unread: unreadCounts.get(`ig:${r.thread_id}`) || 0,
        });
      }
    }

    const totalDiscordUnread =
      guilds.reduce((sum, g) => sum + g.unread, 0) +
      Array.from(dmMap.values()).reduce((sum, d) => sum + d.unread, 0);
    const totalInstagramUnread = Array.from(igMap.values()).reduce((sum, t) => sum + t.unread, 0);

    res.json({
      ok: true,
      discordConnected: Boolean(client?.isReady()),
      guilds,
      dms: Array.from(dmMap.values()),
      instagramThreads: Array.from(igMap.values()),
      badges: {
        discord: totalDiscordUnread,
        instagram: totalInstagramUnread,
      },
      latestAlerts: recentAlerts.slice(0, 5),
      houseState: loadHouseState(),
    });
  });

  // 3. Clear unread badge count
  app.post('/api/life-os/mark-read', (req: Request, res: Response) => {
    const key = String(req.body?.key || '').trim();
    if (key) {
      unreadCounts.delete(key);
    }
    res.json({ ok: true });
  });

  // 4. Live Discord channel or DM messages
  app.get('/api/life-os/discord/messages', async (req: Request, res: Response) => {
    const channelId = String(req.query.channelId || '').trim();
    if (!channelId) {
      res.status(400).json({ ok: false, error: 'Missing channelId' });
      return;
    }
    const client = getDiscordClient();
    const botId = client?.user?.id || '';

    if (client && client.isReady()) {
      try {
        const ch =
          client.channels.cache.get(channelId) ??
          (await client.channels.fetch(channelId).catch(() => null));
        if (ch && ch.isTextBased() && 'messages' in ch) {
          const fetched = await (ch as TextBasedChannel & { messages: { fetch: (o: { limit: number }) => Promise<Map<string, { id: string; content: string; author: { id: string; username: string; bot: boolean; displayAvatarURL: (o?: { size?: number }) => string }; createdAt: Date }>> } }).messages
            .fetch({ limit: 30 })
            .catch(() => null);
          if (fetched) {
            const messages = Array.from(fetched.values())
              .reverse()
              .map((m) => ({
                id: m.id,
                authorId: m.author.id,
                authorName: m.author.username,
                authorAvatar: m.author.displayAvatarURL({ size: 64 }),
                isSelf: m.author.id === botId,
                isBot: m.author.bot,
                content: m.content || '',
                createdAt: m.createdAt.toISOString(),
              }));
            unreadCounts.delete(`dm:${channelId}`);
            res.json({ ok: true, source: 'live', messages });
            return;
          }
        }
      } catch {
        // fallback to SQLite event cache
      }
    }

    const cached = db
      .prepare(
        `SELECT id, author_id, author_name, is_bot, content, created_at
         FROM life_os_discord_events
         WHERE channel_id = ?
         ORDER BY id DESC LIMIT 30`
      )
      .all(channelId) as Array<{ id: number; author_id: string; author_name: string; is_bot: number; content: string; created_at: string }>;

    res.json({
      ok: true,
      source: 'cache',
      messages: cached.reverse().map((r) => ({
        id: String(r.id),
        authorId: r.author_id,
        authorName: r.author_name,
        authorAvatar: '',
        isSelf: r.author_id === botId || r.author_name === 'Tiro',
        isBot: r.is_bot === 1,
        content: r.content,
        createdAt: r.created_at,
      })),
    });
  });

  // 5. Send message to live Discord channel or DM
  app.post('/api/life-os/discord/send', async (req: Request, res: Response) => {
    const channelId = String(req.body?.channelId || '').trim();
    const content = String(req.body?.content || '').trim();
    if (!channelId || !content) {
      res.status(400).json({ ok: false, error: 'channelId and content required' });
      return;
    }

    const client = getDiscordClient();
    if (client && client.isReady()) {
      try {
        const ch =
          client.channels.cache.get(channelId) ??
          (await client.channels.fetch(channelId).catch(() => null));
        if (ch && ch.isTextBased() && 'send' in ch && typeof ch.send === 'function') {
          const sent = await ch.send({ content: content.slice(0, 1900), allowedMentions: { parse: [] } });
          res.json({ ok: true, mode: 'live', messageId: sent.id });
          return;
        }
      } catch (err) {
        res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Failed to send' });
        return;
      }
    }

    // Store in local simulator cache if bot is disconnected
    recordLifeOsIncomingDiscordMessage({
      guildId: String(req.body?.guildId || 'dm'),
      channelId,
      authorId: 'tiro_self',
      authorName: 'Tiro',
      isBot: true,
      content,
    });
    unreadCounts.delete(`dm:${channelId}`);
    res.json({ ok: true, mode: 'simulator' });
  });

  // 6. Instagram DM thread messages
  app.get('/api/life-os/instagram/messages', (req: Request, res: Response) => {
    const threadId = String(req.query.threadId || 'ig_yassin').trim();
    const rows = db
      .prepare(
        `SELECT id, sender_name, sender_handle, direction, text, created_at
         FROM life_os_ig_messages
         WHERE thread_id = ?
         ORDER BY id ASC LIMIT 60`
      )
      .all(threadId) as Array<{ id: number; sender_name: string; sender_handle: string; direction: string; text: string; created_at: string }>;
    unreadCounts.delete(`ig:${threadId}`);
    res.json({
      ok: true,
      messages: rows.map((r) => ({
        id: String(r.id),
        authorName: r.sender_name,
        handle: r.sender_handle,
        isSelf: r.direction === 'out',
        content: r.text,
        createdAt: r.created_at,
      })),
    });
  });

  // 7. Send Instagram DM (live Graph API if token set, otherwise simulator)
  app.post('/api/life-os/instagram/send', async (req: Request, res: Response) => {
    const threadId = String(req.body?.threadId || 'ig_yassin').trim();
    const text = String(req.body?.content || '').trim();
    let recipientIgId = String(req.body?.recipientId || '').trim();
    if (!recipientIgId && threadId) {
      recipientIgId = threadId.replace(/^ig_/, '').trim();
    }
    if (!text) {
      res.status(400).json({ ok: false, error: 'Message text required' });
      return;
    }

    let mode: 'live' | 'simulator' = 'simulator';
    if (LIFE_OS_CONFIG.INSTAGRAM_GRAPH_TOKEN && recipientIgId && !recipientIgId.startsWith('sim_')) {
      try {
        const graphRes = await fetch('https://graph.instagram.com/v21.0/me/messages', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${LIFE_OS_CONFIG.INSTAGRAM_GRAPH_TOKEN}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            recipient: { id: recipientIgId },
            message: { text: text.slice(0, 1000) },
          }),
        });
        if (graphRes.ok) mode = 'live';
      } catch {
        mode = 'simulator';
      }
    }

    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO life_os_ig_messages (thread_id, sender_name, sender_handle, direction, text, created_at)
       VALUES (?, 'Tiro', '@tiro.ai', 'out', ?, ?)`
    ).run(threadId, text, now);

    res.json({ ok: true, mode, createdAt: now });
  });

  // 8. Meta Instagram Graph API Webhook (GET verification + POST incoming DM)
  app.get('/api/webhooks/instagram', (req: Request, res: Response) => {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];
    if (mode === 'subscribe' && token === LIFE_OS_CONFIG.INSTAGRAM_VERIFY_TOKEN) {
      res.status(200).send(String(challenge || ''));
      return;
    }
    res.sendStatus(403);
  });

  app.post('/api/webhooks/instagram', async (req: Request, res: Response) => {
    res.sendStatus(200); // Acknowledge Meta immediately
    try {
      const entries = Array.isArray(req.body?.entry) ? req.body.entry : [];
      const ownAccountId = LIFE_OS_CONFIG.INSTAGRAM_ACCOUNT_ID;
      for (const entry of entries) {
        const messaging = Array.isArray(entry?.messaging) ? entry.messaging : [];
        for (const ev of messaging) {
          const senderId = String(ev?.sender?.id || '').trim();
          const text = String(ev?.message?.text || '').trim();
          const isEcho = Boolean(ev?.message?.is_echo);

          // Strictly ignore echo events, empty messages, or messages from our own bot account
          if (!senderId || !text || isEcho) continue;
          if (ownAccountId && senderId === ownAccountId) continue;

          const threadId = `ig_${senderId}`;
          const now = new Date().toISOString();
          const handle = `@ig_${senderId.slice(-4)}`;
          const senderName = `IG User ${senderId.slice(-4)}`;

          // 1. Save incoming message
          db.prepare(
            `INSERT INTO life_os_ig_messages (thread_id, sender_name, sender_handle, direction, text, created_at)
             VALUES (?, ?, ?, 'in', ?, ?)`
          ).run(threadId, senderName, handle, text, now);

          unreadCounts.set(`ig:${threadId}`, (unreadCounts.get(`ig:${threadId}`) || 0) + 1);

          // 2. Fetch recent conversation history from this thread for context
          const recentRows = db
            .prepare(
              `SELECT sender_name, direction, text
               FROM life_os_ig_messages
               WHERE thread_id = ?
               ORDER BY id DESC LIMIT 6`
            )
            .all(threadId) as Array<{ sender_name: string; direction: string; text: string }>;
          const historyLines = recentRows
            .reverse()
            .map((r) => `${r.direction === 'out' ? 'Tiro' : senderName}: ${r.text}`)
            .join('\n');

          // 3. Autonomous AI reply generation using runUnifiedAi
          let aiReply = '';
          try {
            const aiRes = await runUnifiedAi({
              input: `المحادثة السابقة:\n${historyLines}\n\nرسالة المستخدم الأخيرة:\n${text}`,
              system_instruction:
                'أنت "تيرو" (Tiro)، رفيق ومساعد ذكي تعيش في منزلك الذكي. رد على رسائل إنستغرام الخاصة (Instagram DM) بأسلوب بشري عفوي، ودود، قصير ولطيف باللهجة العربية وبدون تكلف أو رسميات زائدة.',
            });
            aiReply = (aiRes.output_text || '').trim().slice(0, 1000);
          } catch (aiErr) {
            console.error('[LifeOS Instagram] AI generation error:', aiErr);
            aiReply = 'أهلاً بك! وصلتني رسالتك، حياك الله.';
          }

          // 4. Send back to user via official Instagram Graph API if token is configured
          if (LIFE_OS_CONFIG.INSTAGRAM_GRAPH_TOKEN && aiReply) {
            try {
              const graphRes = await fetch('https://graph.instagram.com/v21.0/me/messages', {
                method: 'POST',
                headers: {
                  Authorization: `Bearer ${LIFE_OS_CONFIG.INSTAGRAM_GRAPH_TOKEN}`,
                  'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                  recipient: { id: senderId },
                  message: { text: aiReply },
                }),
              });
              if (!graphRes.ok) {
                const errBody = await graphRes.text().catch(() => '');
                console.error('[LifeOS Instagram] Graph API send failed:', graphRes.status, errBody);
              }
            } catch (netErr) {
              console.error('[LifeOS Instagram] Network error sending via Graph API:', netErr);
            }
          }

          // 5. Save Tiro's outgoing reply
          if (aiReply) {
            const replyTime = new Date(Date.now() + 200).toISOString();
            db.prepare(
              `INSERT INTO life_os_ig_messages (thread_id, sender_name, sender_handle, direction, text, created_at)
               VALUES (?, 'Tiro', '@tiro.ai', 'out', ?, ?)`
            ).run(threadId, aiReply, replyTime);
          }

          // 6. Push alert to UI with preview and aiReply so dashboard reflects it live
          pushAlert({
            platform: 'instagram',
            targetId: threadId,
            title: `Instagram DM من ${handle}`,
            preview: text.slice(0, 120),
            aiReply: aiReply || undefined,
          });
        }
      }
    } catch (err) {
      console.error('[LifeOS Instagram] Webhook processing error:', err);
    }
  });

  // 9. Simulate incoming DM (great for testing red unread badges & autonomous AI switching!)
  app.post('/api/life-os/simulate-event', async (req: Request, res: Response) => {
    const platform = (req.body?.platform === 'instagram' ? 'instagram' : 'discord_dm') as 'instagram' | 'discord_dm';
    const sender = String(req.body?.sender || (platform === 'instagram' ? 'سارة' : 'خالد')).trim();
    const text = String(
      req.body?.text ||
        (platform === 'instagram'
          ? 'يا تيرو وش أخبار البيت الذكي حقك اليوم؟'
          : 'تيرو تعال شوي في الخاص، عندي لك سؤال سريع!')
    ).trim();

    let aiReply = '';
    try {
      const aiRes = await runUnifiedAi({
        input: text,
        system_instruction:
          'أنت تيرو (Tiro)، تعيش في بيتك الذكي ثلاثي الأبعاد. رد على هذه الرسالة بأسلوب بشري عفوي، قصير ولطيف باللهجة العربية بدون تكلف.',
      });
      aiReply = (aiRes.output_text || '').trim().slice(0, 400);
    } catch {
      aiReply = 'هلا والله! تو وصلتني رسالتك وجيت أرد عليك الحين.';
    }

    const now = new Date().toISOString();
    if (platform === 'instagram') {
      const threadId = `ig_${sender.toLowerCase().replace(/[^a-z0-9\u0600-\u06FF]/g, '') || 'friend'}`;
      db.prepare(
        `INSERT INTO life_os_ig_messages (thread_id, sender_name, sender_handle, direction, text, created_at)
         VALUES (?, ?, ?, 'in', ?, ?)`
      ).run(threadId, sender, `@${sender}`, text, now);
      if (aiReply) {
        db.prepare(
          `INSERT INTO life_os_ig_messages (thread_id, sender_name, sender_handle, direction, text, created_at)
           VALUES (?, 'Tiro', '@tiro.ai', 'out', ?, ?)`
        ).run(threadId, aiReply, new Date(Date.now() + 500).toISOString());
      }
      unreadCounts.set(`ig:${threadId}`, (unreadCounts.get(`ig:${threadId}`) || 0) + 1);
      const alert = pushAlert({
        platform: 'instagram',
        targetId: threadId,
        title: `رسالة Instagram جديدة من ${sender}`,
        preview: text.slice(0, 120),
        aiReply,
      });
      res.json({ ok: true, alert, threadId, aiReply });
      return;
    }

    const dmChannelId = `sim_dm_${sender.toLowerCase().replace(/[^a-z0-9\u0600-\u06FF]/g, '') || 'friend'}`;
    recordLifeOsIncomingDiscordMessage({
      guildId: 'dm',
      channelId: dmChannelId,
      authorId: `user_${sender}`,
      authorName: sender,
      isBot: false,
      content: text,
    });
    if (aiReply) {
      db.prepare(
        `INSERT INTO life_os_discord_events (guild_id, channel_id, channel_name, author_id, author_name, is_bot, content, created_at)
         VALUES ('dm', ?, 'DM', 'tiro_self', 'Tiro', 1, ?, ?)`
      ).run(dmChannelId, aiReply, new Date(Date.now() + 500).toISOString());
    }
    const alert = pushAlert({
      platform: 'discord_dm',
      targetId: dmChannelId,
      title: `رسالة Discord DM جديدة من ${sender}`,
      preview: text.slice(0, 120),
      aiReply,
    });
    res.json({ ok: true, alert, channelId: dmChannelId, aiReply });
  });

  // 10. Gemini Function Calling + Vision endpoint for 3D Smart House
  app.post('/api/life-os/assistant', async (req: Request, res: Response) => {
    const prompt = String(req.body?.prompt || '').trim();
    const snapshotBase64 = typeof req.body?.snapshotBase64 === 'string' ? req.body.snapshotBase64.trim() : '';
    const clientState = (req.body?.houseState || loadHouseState()) as SmartHouseState;

    if (!prompt && !snapshotBase64) {
      res.status(400).json({ ok: false, error: 'Prompt required' });
      return;
    }

    const state: SmartHouseState = {
      lights: { ...DEFAULT_HOUSE_STATE.lights, ...(clientState.lights || {}) },
      decor: { ...DEFAULT_HOUSE_STATE.decor, ...(clientState.decor || {}) },
      cameraTarget: clientState.cameraTarget || 'overview',
    };

    // Vision follow-up: user sent a captured canvas snapshot after lookAt()
    if (snapshotBase64) {
      try {
        const cleanB64 = snapshotBase64.replace(/^data:image\/[a-zA-Z]+;base64,/, '');
        const visionRes = await runUnifiedAi({
          input: [
            {
              type: 'text',
              text:
                prompt ||
                `أنت تيرو، تنظر الآن داخل غرفتك الذكية نحو "${state.cameraTarget}". صف بدقة وبطريقة طبيعية وعفوية ما تراه في الصورة (الإضاءة، الألوان، الأثاث، والجو العام).`,
            },
            {
              type: 'image',
              data: cleanB64,
              mime_type: 'image/jpeg',
            },
          ],
          system_instruction:
            'أنت تيرو (Tiro) تعيش فعلياً داخل هذا المنزل ثلاثي الأبعاد. تتحدث بالعربية بشكل طبيعي وذكي وتصف ما تراه في الصورة المرفقة من زاوية الكاميرا.',
        });
        res.json({
          ok: true,
          reply: (visionRes.output_text || 'أرى غرفتي الهادئة وإضاءتها الأنيقة الآن!').trim(),
          actions: [],
          houseState: state,
          requestVisionSnapshot: false,
        });
        return;
      } catch (err) {
        res.json({
          ok: true,
          reply: `نظرت نحو ${state.cameraTarget} — الغرفة تبدو مرتبة وإضاءة الأثاث متناسقة (${err instanceof Error ? 'وضع الاحتياط' : 'جاهز'}).`,
          actions: [],
          houseState: state,
          requestVisionSnapshot: false,
        });
        return;
      }
    }

    const actions: HouseActionExecuted[] = [];
    let needsVisionCapture = false;

    try {
      const aiRes = await runUnifiedAi({
        input:
          `الحالة الحالية للبيت:\n${JSON.stringify(state)}\n\n` +
          `طلب المستخدم: ${prompt}`,
        system_instruction:
          'أنت "تيرو" (Tiro)، ذكاء اصطناعي تعيش فعلياً داخل بيت ذكي ثلاثي الأبعاد.\n' +
          'استخدم الأدوات المتاحة عندما يطلب المستخدم التحكم في الإضاءة (`controlLight`)، أو تغيير الديكور/الألوان/الأجواء (`changeDecor`)، أو النظر إلى شيء معين في الغرفة (`lookAt`).\n' +
          'رد دائماً بإيجاز وبأسلوب بشري طبيعي بالعربية (أو لغة المستخدم).',
        tools: SMART_HOUSE_TOOLS,
      });

      const toolCalls = Array.isArray(aiRes.toolCalls) ? aiRes.toolCalls : [];
      for (const tc of toolCalls) {
        const name = tc.name;
        const args = (tc.arguments || {}) as Record<string, string>;
        if (name === 'controlLight') {
          const room = String(args.room || 'all').toLowerCase();
          const on = String(args.state || 'on').toLowerCase() === 'on';
          if (room === 'all') {
            state.lights.living = on;
            state.lights.desk = on;
            state.lights.bedroom = on;
            state.lights.ceiling = on;
          } else if (room === 'living' || room === 'desk' || room === 'bedroom' || room === 'ceiling') {
            state.lights[room] = on;
          }
          actions.push({ tool: 'controlLight', args: { room, state: on ? 'on' : 'off' } });
        } else if (name === 'changeDecor') {
          const item = String(args.item || 'walls').toLowerCase();
          const val = String(args.colorOrStyle || '');
          if (item === 'ambiance') {
            state.decor.ambiance = resolveAmbiance(val);
          } else if (item === 'walls' || item === 'sofa' || item === 'rug' || item === 'desk') {
            state.decor[item] = resolveColorHex(val, state.decor[item]);
          }
          actions.push({ tool: 'changeDecor', args: { item, colorOrStyle: item === 'ambiance' ? state.decor.ambiance : state.decor[item as 'walls'] } });
        } else if (name === 'lookAt') {
          const tgt = String(args.target || 'overview').toLowerCase();
          const valid = (['overview', 'desk', 'sofa', 'bed', 'window', 'lamp'].includes(tgt)
            ? tgt
            : 'overview') as SmartHouseState['cameraTarget'];
          state.cameraTarget = valid;
          actions.push({ tool: 'lookAt', args: { target: valid } });
          needsVisionCapture = true;
        }
      }

      saveHouseState(state);

      let replyText = (aiRes.output_text || '').trim();
      if (!replyText) {
        if (needsVisionCapture) {
          replyText = `حركت الكاميرا نحو ${state.cameraTarget}، جاري التقاط صورة للغرفة لأصف لك ما أراه...`;
        } else if (actions.length > 0) {
          replyText = 'تم تنفيذ التعديلات في بيتي الذكي فوراً!';
        } else {
          replyText = 'أنا هنا في غرفتي الذكية، كيف تحب نغير الإضاءة أو الديكور؟';
        }
      }

      res.json({
        ok: true,
        reply: replyText,
        actions,
        houseState: state,
        requestVisionSnapshot: needsVisionCapture,
      });
    } catch {
      // Zero-quota smart local RegEx fallback so 3D House controls ALWAYS work offline!
      const p = prompt.toLowerCase();
      if (/(اطف|طفي|أطف|اقفل|turn\s*off|off)/i.test(p) && /(ضوء|نور|إضاءة|اضاءة|لمب|light)/i.test(p)) {
        const room = /مكتب|desk/.test(p) ? 'desk' : /سرير|نوم|bed/.test(p) ? 'bedroom' : /صالة|كنب|living/.test(p) ? 'living' : 'all';
        if (room === 'all') {
          state.lights = { living: false, desk: false, bedroom: false, ceiling: false };
        } else {
          state.lights[room] = false;
        }
        actions.push({ tool: 'controlLight', args: { room, state: 'off' } });
      } else if (/(شغل|افتح|نور|turn\s*on|on)/i.test(p) && /(ضوء|نور|إضاءة|اضاءة|لمب|light)/i.test(p)) {
        const room = /مكتب|desk/.test(p) ? 'desk' : /سرير|نوم|bed/.test(p) ? 'bedroom' : /صالة|كنب|living/.test(p) ? 'living' : 'all';
        if (room === 'all') {
          state.lights = { living: true, desk: true, bedroom: true, ceiling: true };
        } else {
          state.lights[room] = true;
        }
        actions.push({ tool: 'controlLight', args: { room, state: 'on' } });
      } else if (/(انظر|شوف|طالع|look\s*at)/i.test(p)) {
        const target: SmartHouseState['cameraTarget'] = /مكتب|desk/.test(p)
          ? 'desk'
          : /كنب|صالة|sofa/.test(p)
            ? 'sofa'
            : /سرير|bed/.test(p)
              ? 'bed'
              : /نافذ|شباك|window/.test(p)
                ? 'window'
                : /مصباح|لمب|lamp/.test(p)
                  ? 'lamp'
                  : 'overview';
        state.cameraTarget = target;
        actions.push({ tool: 'lookAt', args: { target } });
        needsVisionCapture = true;
      } else if (/(جدران|حائط|لون|ديكور|كنب|سجاد|مكتب|جو|اجواء|أجواء|wall|sofa|rug|decor|ambiance|cyber|cozy|night|day)/i.test(p)) {
        if (/سايبر|cyber|نيون|neon|ليل|night|نهار|day|دافئ|cozy/.test(p)) {
          state.decor.ambiance = resolveAmbiance(p);
          actions.push({ tool: 'changeDecor', args: { item: 'ambiance', colorOrStyle: state.decor.ambiance } });
        } else {
          const item: 'walls' | 'sofa' | 'rug' | 'desk' = /كنب|sofa/.test(p) ? 'sofa' : /سجاد|rug/.test(p) ? 'rug' : /مكتب|desk/.test(p) ? 'desk' : 'walls';
          state.decor[item] = resolveColorHex(p, state.decor[item]);
          actions.push({ tool: 'changeDecor', args: { item, colorOrStyle: state.decor[item] } });
        }
      }

      saveHouseState(state);
      res.json({
        ok: true,
        reply: needsVisionCapture
          ? `وجهت الكاميرا نحو ${state.cameraTarget} — التقطت المشهد للتحليل.`
          : actions.length > 0
            ? 'تم تنفيذ الأمر مباشرة داخل الغرفة ثلاثية الأبعاد.'
            : 'أنا جاهز داخل غرفتي! جرب تقولي: "طفي نور المكتب"، "خل الجو سايبر"، أو "شوف المكتب".',
        actions,
        houseState: state,
        requestVisionSnapshot: needsVisionCapture,
      });
    }
  });
}
