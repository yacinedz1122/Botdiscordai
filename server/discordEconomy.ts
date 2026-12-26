import { db, getSetting, setSetting } from './db.ts';
import { Resvg } from '@resvg/resvg-js';
import sharp from 'sharp';

export interface WalletRecord {
  user_id: string;
  username: string;
  balance: number;
  rank_title: string;
  updated_at: string;
}

export function getUserWallet(userId: string, username: string): WalletRecord {
  const cleanId = (userId || '').trim();
  const cleanName = (username || 'User').trim();
  const now = new Date().toISOString();

  let row = db.prepare('SELECT * FROM tiro_user_wallets WHERE user_id = ?').get(cleanId) as WalletRecord | undefined;
  if (!row) {
    const startBalance = 1000.0; // Starting bonus Tiro Coins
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
  let rank = wallet.rank_title;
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

export function transferCoins(
  fromUserId: string,
  fromUsername: string,
  toUserId: string,
  toUsername: string,
  amount: number
): { ok: boolean; error?: string; senderBalance?: number; receiverBalance?: number } {
  if (amount <= 0) {
    return { ok: false, error: 'يجب أن يكون مبلغ التحويل أكبر من صفر.' };
  }
  if (fromUserId === toUserId) {
    return { ok: false, error: 'لا يمكنك تحويل العملات إلى نفسك!' };
  }

  const sender = getUserWallet(fromUserId, fromUsername);
  if (sender.balance < amount) {
    return { ok: false, error: `رصيدك غير كافي (${sender.balance.toLocaleString()} TC). رصيدك الحالي لا يغطي تحويل ${amount.toLocaleString()} TC.` };
  }

  const receiver = getUserWallet(toUserId, toUsername);

  const updatedSender = addCoins(sender.user_id, sender.username, -amount);
  const updatedReceiver = addCoins(receiver.user_id, receiver.username, amount);

  return {
    ok: true,
    senderBalance: updatedSender.balance,
    receiverBalance: updatedReceiver.balance,
  };
}

/**
 * Renders an epic visual wallet card image (SVG converted to PNG via @resvg/resvg-js and sharp)
 * featuring the user's avatar/name, dynamic coin balance, and a progress bar representing wealth rank.
 */
export async function renderWalletImageBuffer(
  userId: string,
  username: string,
  avatarUrl?: string
): Promise<Buffer> {
  const wallet = getUserWallet(userId, username);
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
    <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="8" result="blur" />
      <feComposite in="SourceGraphic" in2="blur" operator="over" />
    </filter>
  </defs>

  <!-- Background Card -->
  <rect width="800" height="420" rx="24" fill="url(#bgGrad)" />
  <rect x="2" y="2" width="796" height="416" rx="22" fill="none" stroke="#a855f7" stroke-width="2" opacity="0.4" />

  <!-- Decorative Glow Accents -->
  <circle cx="700" cy="80" r="100" fill="#a855f7" opacity="0.15" filter="url(#glow)" />
  <circle cx="100" cy="350" r="120" fill="#6366f1" opacity="0.15" filter="url(#glow)" />

  <!-- Header Title -->
  <text x="400" y="55" font-family="system-ui, -apple-system, sans-serif" font-weight="800" font-size="24" fill="#f8fafc" text-anchor="middle" letter-spacing="1">STAR VICE • TIRO COIN WALLET 🪙</text>
  <line x1="60" y1="75" x2="740" y2="75" stroke="#334155" stroke-width="2" />

  <!-- Avatar / Badge -->
  <g transform="translate(60, 110)">
    <circle cx="50" cy="50" r="50" fill="#1e293b" stroke="#a855f7" stroke-width="3" />
    ${
      avatarBase64
        ? `<clipPath id="avatarClip"><circle cx="50" cy="50" r="46"/></clipPath><image href="${avatarBase64}" x="4" y="4" width="92" height="92" preserveAspectRatio="xMidYMid slice" clip-path="url(#avatarClip)"/>`
        : `<text x="50" y="58" font-family="system-ui, sans-serif" font-weight="bold" font-size="36" fill="#a855f7" text-anchor="middle">${escapeXml(wallet.username.slice(0, 2).toUpperCase())}</text>`
    }
  </g>

  <!-- User Info -->
  <text x="190" y="145" font-family="system-ui, -apple-system, sans-serif" font-weight="bold" font-size="28" fill="#ffffff">${escapeXml(wallet.username)}</text>
  <text x="190" y="178" font-family="system-ui, -apple-system, sans-serif" font-weight="600" font-size="16" fill="#c084fc">${escapeXml(wallet.rank_title)}</text>

  <!-- Coin Balance Box -->
  <rect x="190" y="200" width="550" height="90" rx="16" fill="#090d16" stroke="#334155" stroke-width="1.5" />
  <text x="220" y="240" font-family="system-ui, -apple-system, sans-serif" font-weight="600" font-size="14" fill="#94a3b8">المحفظة النقدية (Tiro Coin Balance):</text>
  <text x="220" y="275" font-family="system-ui, -apple-system, sans-serif" font-weight="900" font-size="32" fill="url(#goldGrad)">${balanceStr} TC</text>
  
  <!-- Coin Icon / Badge inside box -->
  <circle cx="700" cy="245" r="26" fill="#fbbf24" opacity="0.2" />
  <text x="700" y="254" font-family="system-ui, sans-serif" font-size="28" text-anchor="middle">🪙</text>

  <!-- Wealth Progress Bar -->
  <text x="60" y="325" font-family="system-ui, -apple-system, sans-serif" font-weight="600" font-size="13" fill="#cbd5e1">مستوى الثروة والترقي (Wealth Progress):</text>
  <text x="740" y="325" font-family="system-ui, -apple-system, sans-serif" font-weight="700" font-size="13" fill="#a855f7" text-anchor="end">${Math.round(progressPct)}%</text>
  
  <rect x="60" y="340" width="680" height="16" rx="8" fill="#1e293b" />
  <rect x="60" y="340" width="${Math.max(20, (680 * progressPct) / 100)}" height="16" rx="8" fill="url(#barGrad)" />

  <!-- Footer Tag -->
  <text x="400" y="395" font-family="system-ui, -apple-system, sans-serif" font-weight="500" font-size="12" fill="#64748b" text-anchor="middle">STAR VICE ECOSYSTEM • Auto-updated live inside image</text>
</svg>
  `;

  const resvg = new Resvg(svg, {
    font: {
      loadSystemFonts: true,
    },
  });
  const pngData = resvg.render();
  const pngBuffer = pngData.asPng();
  return Buffer.from(pngBuffer);
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
