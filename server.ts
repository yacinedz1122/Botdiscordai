import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import {
  getDiscordBotInfo,
  getDiscordClient,
  getRecentBotErrors,
  startDiscordBot,
} from './server/discordBot.ts';
import { getActiveVoiceSessionsSummary } from './server/discordVoice.ts';
import {
  closeDatabaseGracefully,
  getBotMasterInfo,
  getDatabaseHealth,
} from './server/db.ts';
import { getAiCascadeStatus } from './server/aiCascade.ts';

const app = express();
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Lightweight health check endpoint for container lifecycle
app.get('/api/health', (_req, res) => {
  const botInfo = getDiscordBotInfo();
  const voiceSessions = getActiveVoiceSessionsSummary();
  const mem = process.memoryUsage();
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    bot: {
      connected: botInfo.connected,
      username: botInfo.username,
      messageContentEnabled: botInfo.messageContentEnabled,
    },
    voice: {
      activeSessions: voiceSessions.length,
      sessions: voiceSessions,
    },
    memory: {
      rssMb: Math.round(mem.rss / 1024 / 1024),
      heapUsedMb: Math.round(mem.heapUsed / 1024 / 1024),
      heapTotalMb: Math.round(mem.heapTotal / 1024 / 1024),
    },
    database: getDatabaseHealth(),
  });
});

// Real-time JSON telemetry endpoint
app.get('/api/bot/status', (_req, res) => {
  const client = getDiscordClient();
  const botInfo = getDiscordBotInfo();
  const voiceSessions = getActiveVoiceSessionsSummary();
  const aiStatus = getAiCascadeStatus();
  const masterInfo = getBotMasterInfo();
  const mem = process.memoryUsage();

  let guildsCount = 0;
  let totalMembers = 0;
  let ping = -1;

  if (client && client.isReady()) {
    guildsCount = client.guilds.cache.size;
    totalMembers = client.guilds.cache.reduce((acc, g) => acc + (g.memberCount || 0), 0);
    ping = Math.round(client.ws.ping);
  }

  res.json({
    ok: true,
    connected: botInfo.connected,
    username: botInfo.username || (client?.user?.tag ?? 'Tiro#3385'),
    botId: client?.user?.id || 'Unknown',
    ping: ping >= 0 ? `${ping}ms` : 'N/A',
    guildsCount,
    totalMembers,
    uptimeSeconds: Math.floor(process.uptime()),
    uptimeFormatted: formatUptime(process.uptime()),
    master: {
      username: masterInfo.username,
      discordId: masterInfo.discordId,
    },
    voice: {
      activeSessionsCount: voiceSessions.length,
      sessions: voiceSessions,
    },
    aiCascade: {
      providers: aiStatus.providers,
      cooldowns: aiStatus.cooldowns,
    },
    recentErrors: getRecentBotErrors(),
    system: {
      rssMb: Math.round(mem.rss / 1024 / 1024),
      heapUsedMb: Math.round(mem.heapUsed / 1024 / 1024),
      heapTotalMb: Math.round(mem.heapTotal / 1024 / 1024),
      nodeVersion: process.version,
      platform: process.platform,
    },
    database: getDatabaseHealth(),
  });
});

function formatUptime(seconds: number): string {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const parts: string[] = [];
  if (d > 0) parts.push(`${d}d`);
  if (h > 0) parts.push(`${h}h`);
  if (m > 0) parts.push(`${m}m`);
  parts.push(`${s}s`);
  return parts.join(' ');
}

// Pure raw bot endpoint - Zero UI, zero HTML, zero extras. Plain text heartbeat only.
app.get(['/', '/status'], (_req, res) => {
  res.type('text/plain').status(200).send('OK');
});

const PORT = Number(process.env.PORT) || 3000;
const httpServer = http.createServer(app);

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`[STAR VICE] Raw Discord Bot Engine listening on http://0.0.0.0:${PORT}`);
  void startDiscordBot();
});

let shuttingDown = false;
function gracefulShutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[STAR VICE] Received ${signal} — flushing SQLite WAL & shutting down cleanly...`);
  try {
    getDiscordClient()?.destroy();
  } catch {
    // ignore
  }
  httpServer.close(() => {
    closeDatabaseGracefully();
    process.exit(0);
  });
  setTimeout(() => {
    closeDatabaseGracefully();
    process.exit(0);
  }, 4000).unref();
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

