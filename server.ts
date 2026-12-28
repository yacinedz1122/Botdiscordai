import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import {
  getDiscordBotInfo,
  getDiscordClient,
  getRecentBotErrors,
  restartDiscordBot,
  startDiscordBot,
} from './server/discordBot.ts';
import { getActiveVoiceSessionsSummary } from './server/discordVoice.ts';
import {
  closeDatabaseGracefully,
  getBotMasterInfo,
  getDatabaseHealth,
  getSetting,
  setSetting,
} from './server/db.ts';
import { getAiCascadeStatus } from './server/aiCascade.ts';
import { registerLifeOsRoutes } from './server/lifeOsRoutes.ts';
import { registerForgeRoutes } from './server/discordForge.ts';
import { registerGameStudioRoutes } from './server/gameStudioRoutes.ts';
import { registerPhotoshopRoutes } from './server/photoshopRoutes.ts';
import { registerDiscordDeliveryRoutes } from './server/discordDelivery.ts';
import { registerGithubForgeWebhookRoute } from './server/discordForgeGithub.ts';
import {
  purgeExpiredEphemeralVideos,
  registerTempVideoDownloadRoute,
} from './server/discordVideoDownloader.ts';
import { markStaleForgeJobsOnBoot } from './server/discordGameStudio.ts';
import { registerYouTubeRoutes } from './server/youtubeRoutes.ts';
import { startYouTubeBotLoop } from './server/youtubeBot.ts';

const app = express();
app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true, limit: '25mb' }));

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
    tokenStatus: client?.isReady()
      ? 'connected'
      : (getSetting('discord_bot_token_override') || process.env.DISCORD_BOT_TOKEN
          ? 'invalid_token'
          : 'missing_token'),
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

// Update bot token dynamically and restart Discord connection
app.post('/api/bot/token', async (req, res) => {
  const { token } = req.body || {};
  if (!token || typeof token !== 'string') {
    res.status(400).json({ ok: false, error: 'Token is required' });
    return;
  }
  const clean = token.trim();
  try {
    const testRes = await fetch('https://discord.com/api/v10/users/@me', {
      headers: { Authorization: `Bot ${clean}` },
    });
    const testData = (await testRes.json()) as any;
    if (!testRes.ok) {
      res.status(400).json({
        ok: false,
        error: `Discord rejected this token (${testRes.status}): ${testData.message || 'Unauthorized'}`,
      });
      return;
    }
    setSetting('discord_bot_token_override', clean);
    await restartDiscordBot();
    res.json({
      ok: true,
      message: 'Token updated and bot successfully reconnected!',
      bot: { id: testData.id, username: testData.username },
    });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || 'Failed to verify token' });
  }
});

// Trigger manual bot reconnection
app.post('/api/bot/restart', async (_req, res) => {
  try {
    await restartDiscordBot();
    res.json({ ok: true, message: 'Bot restart triggered' });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || 'Failed to restart bot' });
  }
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

import { registerCustomDomainRoutes } from './server/discordWebAndAppForge.ts';

// Register AI Life & OS Dashboard API routes (3D Smart House, Discord/Instagram simulator & webhooks)
registerLifeOsRoutes(app);
// Register Custom Domain Host-header interceptor & API routes
registerCustomDomainRoutes(app);
// Register TIRO Forge live game play (/play/:id/), DB API (/api/app-db/:id/*) & file/ZIP download (/download/:id) routes
registerForgeRoutes(app);
// Register In-Website Universal Game Studio API routes (/api/game-studio/*)
registerGameStudioRoutes(app);
// Register TIRO Photoshop & Thumbnail Studio API routes (/api/photoshop/*)
registerPhotoshopRoutes(app);
// Register shared Discord delivery channel picker route (/api/discord-delivery/targets)
registerDiscordDeliveryRoutes(app);
// Register YouTube AI Comment Auto-Reply Bot routes (/api/youtube-bot/*)
registerYouTubeRoutes(app);
registerGithubForgeWebhookRoute(app, () => {
  const raw = process.env['APP_URL'];
  return raw && raw !== 'MY_APP_URL'
    ? raw.replace(/\/+$/, '')
    : 'https://ais-pre-3wdtkvfzvcbqvcmwubvmdk-118933595421.europe-west2.run.app';
});
// Register one-time self-destructing video download route & purge any leftover expired temp videos
registerTempVideoDownloadRoute(app);
purgeExpiredEphemeralVideos();
markStaleForgeJobsOnBoot();
startYouTubeBotLoop();

// Plain text heartbeat for uptime monitors
app.get('/status', (_req, res) => {
  res.type('text/plain').status(200).send('OK');
});

const PORT = Number(process.env.PORT) || 3000;
const httpServer = http.createServer(app);

async function bootstrap(): Promise<void> {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (req, res, next) => {
        if (req.path.startsWith('/api/')) return next();
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`[STAR VICE] AI Life OS & Discord Bot listening on http://0.0.0.0:${PORT}`);
    void startDiscordBot();

    // Render 24/7 Keep-Alive Self-Ping (prevents free-tier spin-down)
    const selfUrl = process.env.RENDER_EXTERNAL_URL || process.env.APP_URL || '';
    if (selfUrl) {
      setInterval(() => {
        fetch(`${selfUrl.replace(/\/+$/, '')}/api/health`).catch(() => {});
      }, 14 * 60 * 1000);
    }
  });
}

void bootstrap();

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

