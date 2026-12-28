import { db } from './db.ts';
import { Resvg } from '@resvg/resvg-js';

export const DEFAULT_CURRENCY_NAME = 'Tiki';
export const DAILY_REWARD_DEFAULT = 250;
export const DAILY_COOLDOWN_MS = 24 * 60 * 60 * 1000;

// Ensure economy upgrade tables exist
db.exec(`
  CREATE TABLE IF NOT EXISTS tiro_server_currency_config (
    guild_id TEXT PRIMARY KEY,
    currency_name TEXT NOT NULL DEFAULT 'Tiki',
    daily_amount INTEGER NOT NULL DEFAULT 250,
    updated_at TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS tiro_daily_claims (
    user_id TEXT PRIMARY KEY,
    last_claimed_at INTEGER NOT NULL DEFAULT 0,
    streak INTEGER NOT NULL DEFAULT 0
  );
`);

export interface WalletRecord {
  user_id: string;
  username: string;
  balance: number;
  rank_title: string;
  updated_at: string;
}

export interface ServerCurrencyConfig {
  guildId: string;
  currencyName: string;
  dailyAmount: number;
}

export function getServerCurrencyConfig(guildId?: string | null): ServerCurrencyConfig {
  if (!guildId || guildId === 'dm') {
    return { guildId: 'dm', currencyName: DEFAULT_CURRENCY_NAME, dailyAmount: DAILY_REWARD_DEFAULT };
  }
  const row = db
    .prepare('SELECT guild_id, currency_name, daily_amount FROM tiro_server_currency_config WHERE guild_id = ?')
    .get(guildId) as { guild_id: string; currency_name: string; daily_amount: number } | undefined;
  if (!row) {
    return { guildId, currencyName: DEFAULT_CURRENCY_NAME, dailyAmount: DAILY_REWARD_DEFAULT };
  }
  return {
    guildId: row.guild_id,
    currencyName: row.currency_name || DEFAULT_CURRENCY_NAME,
    dailyAmount: Math.max(25, Math.min(5000, row.daily_amount || DAILY_REWARD_DEFAULT)),
  };
}

export function setServerCurrencyName(guildId: string, name: string, dailyAmount?: number): ServerCurrencyConfig {
  const cleanName = (name || DEFAULT_CURRENCY_NAME).trim().slice(0, 24) || DEFAULT_CURRENCY_NAME;
  const current = getServerCurrencyConfig(guildId);
  const nextDaily =
    typeof dailyAmount === 'number' && Number.isFinite(dailyAmount)
      ? Math.max(25, Math.min(5000, Math.round(dailyAmount)))
      : current.dailyAmount;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO tiro_server_currency_config (guild_id, currency_name, daily_amount, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(guild_id) DO UPDATE SET
       currency_name = excluded.currency_name,
       daily_amount = excluded.daily_amount,
       updated_at = excluded.updated_at`
  ).run(guildId, cleanName, nextDaily, now);
  return { guildId, currencyName: cleanName, dailyAmount: nextDaily };
}

export function getUserWallet(userId: string, username: string): WalletRecord {
  const cleanId = (userId || '').trim();
  const cleanName = (username || 'User').trim();
  const now = new Date().toISOString();

  let row = db.prepare('SELECT * FROM tiro_user_wallets WHERE user_id = ?').get(cleanId) as WalletRecord | undefined;
  if (!row) {
    const startBalance = 500.0; // Starting bonus Tiki
    db.prepare(
      'INSERT OR REPLACE INTO tiro_user_wallets (user_id, username, balance, rank_title, updated_at) VALUES (?, ?, ?, ?, ?)'
    ).run(cleanId, cleanName, startBalance, 'مستكشف جديد (Newcomer)', now);
    row = {
      user_id: cleanId,
      username: cleanName,
      balance: startBalance,
      rank_title: 'مستكشف جديد (Newcomer)',
      updated_at: now,
    };
  } else if (cleanName && row.username !== cleanName) {
    db.prepare('UPDATE tiro_user_wallets SET username = ?, updated_at = ? WHERE user_id = ?').run(cleanName, now, cleanId);
    row.username = cleanName;
  }
  return row;
}

export function addCoins(userId: string, username: string, amount: number): WalletRecord {
  const wallet = getUserWallet(userId, username);
  const newBalance = Math.max(0, wallet.balance + amount);
  let rank = 'مستكشف جديد (Newcomer)';
  if (newBalance >= 50000) rank = 'أسطورة تيرو الخارقة (Legendary Master 👑)';
  else if (newBalance >= 20000) rank = 'مليونير السيرفر (Server Tycoon 💎)';
  else if (newBalance >= 10000) rank = 'تاجر محترف (Pro Trader ⚡)';
  else if (newBalance >= 5000) rank = 'عضو مخضرم (VIP Veteran 🔥)';
  else if (newBalance >= 2000) rank = 'ناشط مميز (Active Member ⭐)';

  const now = new Date().toISOString();
  db.prepare('UPDATE tiro_user_wallets SET balance = ?, rank_title = ?, updated_at = ? WHERE user_id = ?').run(
    newBalance,
    rank,
    now,
    wallet.user_id
  );
  return {
    ...wallet,
    balance: newBalance,
    rank_title: rank,
    updated_at: now,
  };
}

export function formatDurationHmsAr(ms: number): string {
  const safe = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const parts: string[] = [];
  if (hours > 0) parts.push(`${hours} ساعة`);
  if (minutes > 0 || hours > 0) parts.push(`${minutes} دقيقة`);
  parts.push(`${seconds} ثانية`);
  return parts.join(' و ');
}

export function getUserEconomyStatus(
  userId: string,
  username: string,
  guildId?: string | null
): {
  balance: number;
  currencyName: string;
  rankTitle: string;
  canClaimDaily: boolean;
  dailyRemainingMs: number;
  dailyRemainingFormatted: string;
  streak: number;
  dailyRewardAmount: number;
} {
  const cfg = getServerCurrencyConfig(guildId);
  const wallet = getUserWallet(userId, username);
  const nowMs = Date.now();
  const row = db
    .prepare('SELECT last_claimed_at, streak FROM tiro_daily_claims WHERE user_id = ?')
    .get(userId) as { last_claimed_at: number; streak: number } | undefined;

  const elapsed = row ? nowMs - row.last_claimed_at : DAILY_COOLDOWN_MS + 1;
  const canClaimDaily = !row || elapsed >= DAILY_COOLDOWN_MS;
  const dailyRemainingMs = canClaimDaily ? 0 : Math.max(0, DAILY_COOLDOWN_MS - elapsed);

  return {
    balance: wallet.balance,
    currencyName: cfg.currencyName,
    rankTitle: wallet.rank_title,
    canClaimDaily,
    dailyRemainingMs,
    dailyRemainingFormatted: canClaimDaily ? 'جاهزة للاستلام الآن' : formatDurationHmsAr(dailyRemainingMs),
    streak: row?.streak || 0,
    dailyRewardAmount: cfg.dailyAmount,
  };
}

export function claimDailyReward(
  userId: string,
  username: string,
  guildId?: string | null
): {
  ok: boolean;
  reward?: number;
  streak?: number;
  newBalance?: number;
  currencyName: string;
  remainingMs?: number;
  remainingFormatted?: string;
  error?: string;
} {
  const cfg = getServerCurrencyConfig(guildId);
  const nowMs = Date.now();
  const row = db
    .prepare('SELECT last_claimed_at, streak FROM tiro_daily_claims WHERE user_id = ?')
    .get(userId) as { last_claimed_at: number; streak: number } | undefined;

  if (row && nowMs - row.last_claimed_at < DAILY_COOLDOWN_MS) {
    const remainingMs = DAILY_COOLDOWN_MS - (nowMs - row.last_claimed_at);
    const remainingFormatted = formatDurationHmsAr(remainingMs);
    return {
      ok: false,
      currencyName: cfg.currencyName,
      remainingMs,
      remainingFormatted,
      error: `انت استلمت المكافأة اليومية بالفعل! انتظر **${remainingFormatted}** قبل ما تقدر تستلمها مرة ثانية.`,
    };
  }

  const nextStreak =
    row && nowMs - row.last_claimed_at < DAILY_COOLDOWN_MS * 2 ? (row.streak || 0) + 1 : 1;
  const streakBonus = Math.min(250, (nextStreak - 1) * 25);
  const reward = cfg.dailyAmount + streakBonus;

  const updated = addCoins(userId, username, reward);
  db.prepare(
    `INSERT INTO tiro_daily_claims (user_id, last_claimed_at, streak)
     VALUES (?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       last_claimed_at = excluded.last_claimed_at,
       streak = excluded.streak`
  ).run(userId, nowMs, nextStreak);

  return {
    ok: true,
    reward,
    streak: nextStreak,
    newBalance: updated.balance,
    currencyName: cfg.currencyName,
  };
}

export function transferCoins(
  fromUserId: string,
  fromUsername: string,
  toUserId: string,
  toUsername: string,
  amount: number,
  guildId?: string | null
): { ok: boolean; error?: string; senderBalance?: number; receiverBalance?: number; currencyName: string } {
  const cfg = getServerCurrencyConfig(guildId);
  const cleanAmount = Math.round(Number(amount));
  if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
    return { ok: false, currencyName: cfg.currencyName, error: 'يجب أن يكون مبلغ التحويل أكبر من صفر.' };
  }
  if (fromUserId === toUserId) {
    return { ok: false, currencyName: cfg.currencyName, error: `لا يمكنك تحويل عملات ${cfg.currencyName} إلى نفسك!` };
  }

  const runTx = db.transaction(() => {
    const sender = getUserWallet(fromUserId, fromUsername);
    if (sender.balance < cleanAmount) {
      return {
        ok: false as const,
        currencyName: cfg.currencyName,
        error: `رصيدك غير كافي (${sender.balance.toLocaleString()} ${cfg.currencyName}). لا يغطي تحويل ${cleanAmount.toLocaleString()} ${cfg.currencyName}.`,
      };
    }
    const receiver = getUserWallet(toUserId, toUsername);
    const updatedSender = addCoins(sender.user_id, sender.username, -cleanAmount);
    const updatedReceiver = addCoins(receiver.user_id, receiver.username, cleanAmount);
    return {
      ok: true as const,
      currencyName: cfg.currencyName,
      senderBalance: updatedSender.balance,
      receiverBalance: updatedReceiver.balance,
    };
  });

  return runTx();
}

/**
 * Renders a visual wallet card image (SVG -> PNG via @resvg/resvg-js)
 * with dynamic balance, per-server currency display name (default Tiki), and wealth progress bar.
 */
export async function renderWalletImageBuffer(
  userId: string,
  username: string,
  avatarUrl?: string,
  guildId?: string | null
): Promise<Buffer> {
  const wallet = getUserWallet(userId, username);
  const cfg = getServerCurrencyConfig(guildId);
  const balanceStr = Math.round(wallet.balance).toLocaleString();
  const maxTier = 50000;
  const progressPct = Math.min(100, Math.max(5, (wallet.balance / maxTier) * 100));

  let avatarBase64 = '';
  if (avatarUrl) {
    try {
      const res = await fetch(avatarUrl);
      if (res.ok) {
        const buf = await res.arrayBuffer();
        avatarBase64 = `data:image/png;base64,${Buffer.from(buf).toString('base64')}`;
      }
    } catch {
      // fallback
    }
  }

  const safeCurrency = escapeXml(cfg.currencyName);
  const svg = `
<svg width="800" height="420" viewBox="0 0 800 420" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0f172a" />
      <stop offset="50%" stop-color="#1e1b4b" />
      <stop offset="100%" stop-color="#311042" />
    </linearGradient>
    <linearGradient id="goldGrad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#fbbf24" />
      <stop offset="100%" stop-color="#f59e0b" />
    </linearGradient>
    <linearGradient id="barGrad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#6366f1" />
      <stop offset="50%" stop-color="#a855f7" />
      <stop offset="100%" stop-color="#ec4899" />
    </linearGradient>
  </defs>

  <rect width="800" height="420" rx="24" fill="url(#bgGrad)" />
  <rect x="2" y="2" width="796" height="416" rx="22" fill="none" stroke="#a855f7" stroke-width="2" opacity="0.45" />

  <text x="400" y="55" font-family="system-ui, -apple-system, sans-serif" font-weight="800" font-size="24" fill="#f8fafc" text-anchor="middle" letter-spacing="1">TIRO GLOBAL WALLET • ${safeCurrency.toUpperCase()}</text>
  <line x1="60" y1="75" x2="740" y2="75" stroke="#334155" stroke-width="2" />

  <g transform="translate(60, 110)">
    <circle cx="50" cy="50" r="50" fill="#1e293b" stroke="#a855f7" stroke-width="3" />
    ${
      avatarBase64
        ? `<clipPath id="avatarClip"><circle cx="50" cy="50" r="46"/></clipPath><image href="${avatarBase64}" x="4" y="4" width="92" height="92" preserveAspectRatio="xMidYMid slice" clip-path="url(#avatarClip)"/>`
        : `<text x="50" y="58" font-family="system-ui, sans-serif" font-weight="bold" font-size="36" fill="#a855f7" text-anchor="middle">${escapeXml(wallet.username.slice(0, 2).toUpperCase())}</text>`
    }
  </g>

  <text x="190" y="145" font-family="system-ui, -apple-system, sans-serif" font-weight="bold" font-size="28" fill="#ffffff">${escapeXml(wallet.username)}</text>
  <text x="190" y="178" font-family="system-ui, -apple-system, sans-serif" font-weight="600" font-size="16" fill="#c084fc">${escapeXml(wallet.rank_title)}</text>

  <rect x="190" y="200" width="550" height="90" rx="16" fill="#090d16" stroke="#334155" stroke-width="1.5" />
  <text x="220" y="238" font-family="system-ui, -apple-system, sans-serif" font-weight="600" font-size="14" fill="#94a3b8">الرصيد العالمي (${safeCurrency} Global Balance):</text>
  <text x="220" y="275" font-family="system-ui, -apple-system, sans-serif" font-weight="900" font-size="32" fill="url(#goldGrad)">${balanceStr} ${safeCurrency}</text>

  <circle cx="700" cy="245" r="26" fill="#fbbf24" opacity="0.2" />
  <text x="700" y="254" font-family="system-ui, sans-serif" font-size="28" text-anchor="middle">💰</text>

  <text x="60" y="325" font-family="system-ui, -apple-system, sans-serif" font-weight="600" font-size="13" fill="#cbd5e1">مستوى الثروة (Wealth Progress):</text>
  <text x="740" y="325" font-family="system-ui, -apple-system, sans-serif" font-weight="700" font-size="13" fill="#a855f7" text-anchor="end">${Math.round(progressPct)}%</text>

  <rect x="60" y="340" width="680" height="16" rx="8" fill="#1e293b" />
  <rect x="60" y="340" width="${Math.max(20, (680 * progressPct) / 100)}" height="16" rx="8" fill="url(#barGrad)" />

  <text x="400" y="395" font-family="system-ui, -apple-system, sans-serif" font-weight="500" font-size="12" fill="#64748b" text-anchor="middle">TIRO ECONOMY • Global Sync across all servers</text>
</svg>
  `;

  const resvg = new Resvg(svg, { font: { loadSystemFonts: true } });
  return Buffer.from(resvg.render().asPng());
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
