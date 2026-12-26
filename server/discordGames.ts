import crypto from 'node:crypto';
import {
  ActionRowBuilder,
  ButtonBuilder,
  type ButtonInteraction,
  ButtonStyle,
  EmbedBuilder,
  type Guild,
} from 'discord.js';
import { runUnifiedAi } from './aiCascade.ts';
import { db } from './db.ts';
import {
  buildGamesHubPayload,
  handleExtraGameButtonInteraction,
  startBlackjackGame,
  startConnect4Game,
  startHangmanGame,
  startMafiaGame,
  startQuizChoiceGame,
  startSpyfallGame,
} from './discordGamesExtra.ts';

export {
  buildGamesHubPayload,
  startBlackjackGame,
  startConnect4Game,
  startHangmanGame,
  startMafiaGame,
  startQuizChoiceGame,
  startSpyfallGame,
};

export type DiscordGameType =
  | 'hub'
  | 'xo'
  | 'rps'
  | 'trivia'
  | 'truth_or_dare'
  | 'would_you_rather'
  | 'guess_number'
  | 'mafia'
  | 'spyfall'
  | 'connect4'
  | 'hangman'
  | 'scramble'
  | 'flags'
  | 'math_blitz'
  | 'emoji_quiz'
  | 'memory_cards'
  | 'blackjack';

export interface GameSessionRow {
  id: number;
  game_code: string;
  game_type: DiscordGameType;
  guild_id: string;
  channel_id: string;
  message_id: string;
  host_user_id: string;
  opponent_user_id: string;
  state_json: string;
  status: 'active' | 'finished' | 'cancelled';
  winner_user_id: string;
  created_at: string;
  updated_at: string;
}

export interface GameStatsRow {
  guild_id: string;
  user_id: string;
  wins: number;
  losses: number;
  draws: number;
  points: number;
  updated_at: string;
}

interface XoState {
  board: Array<'' | 'X' | 'O'>;
  turn: 'X' | 'O';
  isBotOpponent: boolean;
  winningLine?: number[];
}

interface RpsState {
  isBotOpponent: boolean;
  hostChoice?: 'rock' | 'paper' | 'scissors';
  opponentChoice?: 'rock' | 'paper' | 'scissors';
  hostId: string;
  opponentId: string;
}

interface TriviaState {
  question: string;
  options: [string, string, string, string];
  correctIndex: number;
  topic: string;
  answeredUsers: string[];
  winnerId?: string;
}

interface WyrState {
  optionA: string;
  optionB: string;
  votesA: string[];
  votesB: string[];
}

interface TodState {
  mode: 'truth' | 'dare';
  prompt: string;
  targetUserId: string;
  usedPrompts: string[];
}

interface GuessState {
  secret: number;
  minRange: number;
  maxRange: number;
  attempts: number;
  lastFeedback: string;
  winnerId?: string;
}

const FALLBACK_TRIVIA: Array<{
  q: string;
  options: [string, string, string, string];
  correctIndex: number;
  topic: string;
}> = [
  {
    q: 'ما هي أكبر قارة في العالم من حيث المساحة؟',
    options: ['أفريقيا', 'آسيا', 'أوروبا', 'أمريكا الشمالية'],
    correctIndex: 1,
    topic: 'جغرافيا',
  },
  {
    q: 'في أي عام صدرت لعبة Grand Theft Auto V لأول مرة؟',
    options: ['2011', '2012', '2013', '2015'],
    correctIndex: 2,
    topic: 'ألعاب',
  },
  {
    q: 'ما هو الكوكب المعروف بالكوكب الأحمر؟',
    options: ['المشتري', 'المريخ', 'الزهرة', 'عطارد'],
    correctIndex: 1,
    topic: 'فضاء',
  },
  {
    q: 'ما هو العنصر الكيميائي الذي رمزه Au؟',
    options: ['الفضة', 'الحديد', 'الذهب', 'الألمنيوم'],
    correctIndex: 2,
    topic: 'علوم',
  },
  {
    q: 'كم عدد أضلاع الشكل السداسي؟',
    options: ['5', '6', '7', '8'],
    correctIndex: 1,
    topic: 'رياضيات',
  },
  {
    q: 'ما اسم المدينة الرئيسية التي تدور فيها أحداث GTA VI القادمة؟',
    options: ['ليبرتي سيتي', 'لوس سانتوس', 'فايس سيتي', 'سان فييرو'],
    correctIndex: 2,
    topic: 'ألعاب',
  },
  {
    q: 'من هو الحيوان الأسرع على اليابسة؟',
    options: ['الأسد', 'الفهد (الشيتا)', 'الغزال', 'النمر'],
    correctIndex: 1,
    topic: 'طبيعة',
  },
  {
    q: 'ما هي عاصمة اليابان؟',
    options: ['كيوتو', 'أوساكا', 'طوكيو', 'هيروشيما'],
    correctIndex: 2,
    topic: 'جغرافيا',
  },
  {
    q: 'أي لغة برمجة تُستخدم أساساً لتشغيل صفحات الويب التفاعلية في المتصفح؟',
    options: ['JavaScript', 'C++', 'SQL', 'Swift'],
    correctIndex: 0,
    topic: 'تقنية',
  },
  {
    q: 'كم دقيقة في اليوم الكامل (24 ساعة)؟',
    options: ['1200 دقيقة', '1440 دقيقة', '1480 دقيقة', '1600 دقيقة'],
    correctIndex: 1,
    topic: 'ثقافة عامة',
  },
];

const FALLBACK_TRUTHS = [
  'ما هو أكثر موقف محرج مررت به داخل سيرفر ديسكورد أو مع أصدقائك؟',
  'لو قدرت تمسح ذكرى واحدة من حياتك أو تعيد يوماً واحداً، ماذا تختار؟',
  'من هو أكثر شخص هنا تضحك على رسائله حتى لو كانت بسيطة؟',
  'ما هي أغرب كذبة بيضاء قلتها ومشت على الناس؟',
  'كم ساعة قضيتها متواصلة في اللعب بدون نوم في حياتك؟',
  'هل سبق وغيرت رأيك في شخص هنا للأفضل بعد ما تعرفت عليه؟ ومن هو؟',
  'ما هو الشيء الذي تخاف منه سراً ولا يعرفه أغلب الناس عنك؟',
  'لو فزت بمليون دولار الآن، ما هو أول شيء ستشتريه وأول شخص ستخبره؟',
];

const FALLBACK_DARES = [
  'غير حالتك أو اكتب في الشات الآن جملة تمدح فيها الشخص اللي قبلك بجدية تامة!',
  'تكلم في رسالتين متتاليتين بالفصحى الفاخرة وكأنك شاعر من العصر الجاهلي!',
  'اعترف بأكثر لعبة تلعبها وتخسر فيها دائماً بدون أعذار!',
  'أرسل آخر إيموجي استخدمته في كيبوردك واكتب قصة قصيرة من سطرين عنه!',
  'تحدّ أي عضو هنا في لعبة XO أو حجر ورقة مقص الآن فوراً!',
  'امدح نفسك بـ 3 كلمات فقط بأسلوب حماسي جداً!',
];

const FALLBACK_WYR: Array<[string, string]> = [
  ['تعيش في عالم GTA مع أموال لا نهائية', 'تعيش في عالم أنمي بقوى خارقة'],
  ['تفقد كل ألعابك وتسترجعها بعد سنة', 'تلعب لعبة واحدة فقط طوال حياتك'],
  ['تعرف متى ستموت بالضبط', 'تعرف سبب موتك فقط بدون الوقت'],
  ['تكون أذكى شخص في العالم لكن وحيد', 'تكون محبوباً من الجميع لكن بذكاء عادي'],
  ['نت فائق السرعة مع جهاز ضعيف', 'أقوى بي سي في العالم لكن بنت بطيء جداً'],
  ['تسافر مجاناً لأي دولة طوال عمرك', 'تأكل في أي مطعم في العالم مجاناً طوال عمرك'],
  ['تستيقظ وتجد 100 ألف دولار في حسابك', 'تستيقظ وتجد نفسك تتقن 5 لغات بطلاقة'],
];

function makeCode(): string {
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function recordGameResult(
  guildId: string,
  userId: string,
  outcome: 'win' | 'loss' | 'draw',
  customPoints?: number
): void {
  if (!userId || userId === 'BOT') return;
  const now = new Date().toISOString();
  const winsAdd = outcome === 'win' ? 1 : 0;
  const lossesAdd = outcome === 'loss' ? 1 : 0;
  const drawsAdd = outcome === 'draw' ? 1 : 0;
  const ptsAdd =
    typeof customPoints === 'number'
      ? customPoints
      : outcome === 'win'
        ? 15
        : outcome === 'draw'
          ? 5
          : 2;

  db.prepare(
    `INSERT INTO discord_game_stats (guild_id, user_id, wins, losses, draws, points, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(guild_id, user_id) DO UPDATE SET
       wins = wins + excluded.wins,
       losses = losses + excluded.losses,
       draws = draws + excluded.draws,
       points = points + excluded.points,
       updated_at = excluded.updated_at`
  ).run(guildId, userId, winsAdd, lossesAdd, drawsAdd, ptsAdd, now);
}

export function getGameLeaderboard(guildId: string, limit = 10): GameStatsRow[] {
  return db
    .prepare(
      `SELECT * FROM discord_game_stats
       WHERE guild_id = ?
       ORDER BY points DESC, wins DESC
       LIMIT ?`
    )
    .all(guildId, Math.max(1, Math.min(20, limit))) as GameStatsRow[];
}

export function getPlayerGameStats(guildId: string, userId: string): GameStatsRow | undefined {
  return db
    .prepare('SELECT * FROM discord_game_stats WHERE guild_id = ? AND user_id = ?')
    .get(guildId, userId) as GameStatsRow | undefined;
}

export function buildLeaderboardEmbed(guild: Guild, callerId?: string): EmbedBuilder {
  const rows = getGameLeaderboard(guild.id, 10);
  const medals = ['🥇', '🥈', '🥉'];
  const desc =
    rows.length === 0
      ? 'لا توجد مباريات مسجلة في هذا السيرفر حتى الآن. ابدأ لعبة مثل **XO** أو **فوازير**!'
      : rows
          .map((r, i) => {
            const prefix = medals[i] || `\`#${i + 1}\``;
            return `${prefix} <@${r.user_id}> — **${r.points}** نقطة (${r.wins} فوز · ${r.draws} تعادل · ${r.losses} خسارة)`;
          })
          .join('\n');

  const eb = new EmbedBuilder()
    .setColor(0xf59e0b)
    .setTitle(`🏆 لوحة صدارة الألعاب — ${guild.name}`)
    .setDescription(desc)
    .setTimestamp();

  if (callerId) {
    const mine = getPlayerGameStats(guild.id, callerId);
    if (mine) {
      eb.setFooter({
        text: `رصيدك: ${mine.points} نقطة (${mine.wins} فوز / ${mine.losses} خسارة)`,
      });
    }
  }
  return eb;
}

function insertSession(input: {
  code: string;
  type: DiscordGameType;
  guildId: string;
  channelId: string;
  hostUserId: string;
  opponentUserId?: string;
  state: unknown;
}): GameSessionRow {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO discord_game_sessions
     (game_code, game_type, guild_id, channel_id, message_id, host_user_id, opponent_user_id, state_json, status, winner_user_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, '', ?, ?, ?, 'active', '', ?, ?)`
  ).run(
    input.code,
    input.type,
    input.guildId,
    input.channelId,
    input.hostUserId,
    input.opponentUserId || '',
    JSON.stringify(input.state),
    now,
    now
  );
  return db
    .prepare('SELECT * FROM discord_game_sessions WHERE game_code = ?')
    .get(input.code) as GameSessionRow;
}

function updateSession(
  code: string,
  state: unknown,
  status: 'active' | 'finished' | 'cancelled' = 'active',
  winnerUserId = ''
): void {
  db.prepare(
    `UPDATE discord_game_sessions
     SET state_json = ?, status = ?, winner_user_id = ?, updated_at = ?
     WHERE game_code = ?`
  ).run(JSON.stringify(state), status, winnerUserId, new Date().toISOString(), code);
}

// ==========================================
// 1. XO (TIC-TAC-TOE)
// ==========================================

const XO_LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

export function checkXoWinner(board: Array<'' | 'X' | 'O'>): {
  winner: 'X' | 'O' | 'draw' | null;
  line?: number[];
} {
  for (const line of XO_LINES) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a], line };
    }
  }
  if (board.every((cell) => cell !== '')) {
    return { winner: 'draw' };
  }
  return { winner: null };
}

function minimaxXo(
  board: Array<'' | 'X' | 'O'>,
  depth: number,
  isMaximizing: boolean
): number {
  const res = checkXoWinner(board).winner;
  if (res === 'O') return 10 - depth;
  if (res === 'X') return depth - 10;
  if (res === 'draw') return 0;

  if (isMaximizing) {
    let best = -100;
    for (let i = 0; i < 9; i++) {
      if (board[i] === '') {
        board[i] = 'O';
        best = Math.max(best, minimaxXo(board, depth + 1, false));
        board[i] = '';
      }
    }
    return best;
  }
  let best = 100;
  for (let i = 0; i < 9; i++) {
    if (board[i] === '') {
      board[i] = 'X';
      best = Math.min(best, minimaxXo(board, depth + 1, true));
      board[i] = '';
    }
  }
  return best;
}

export function pickXoBotMove(board: Array<'' | 'X' | 'O'>): number {
  const emptyIndices = board
    .map((v, idx) => (v === '' ? idx : -1))
    .filter((i) => i >= 0);
  if (emptyIndices.length === 0) return -1;

  // Immediate win or block check + smart minimax (with 15% playful variance if board is still open)
  if (emptyIndices.length >= 7 && Math.random() < 0.2) {
    return emptyIndices[crypto.randomInt(emptyIndices.length)];
  }

  let bestScore = -100;
  let bestMove = emptyIndices[0];
  for (const idx of emptyIndices) {
    board[idx] = 'O';
    const score = minimaxXo(board, 0, false);
    board[idx] = '';
    if (score > bestScore) {
      bestScore = score;
      bestMove = idx;
    }
  }
  return bestMove;
}

function renderXoPayload(row: GameSessionRow, state: XoState): {
  embed: EmbedBuilder;
  components: ActionRowBuilder<ButtonBuilder>[];
} {
  const finished = row.status !== 'active';
  const winSet = new Set(state.winningLine || []);

  const playerXLabel = `<@${row.host_user_id}> (❌)`;
  const playerOLabel = state.isBotOpponent ? `🤖 تيرو (⭕)` : `<@${row.opponent_user_id}> (⭕)`;

  let statusLine = '';
  if (row.status === 'cancelled') {
    statusLine = '🏳️ انتهت المباراة بالانسحاب.';
  } else if (row.status === 'finished') {
    if (row.winner_user_id === 'DRAW') {
      statusLine = '🤝 **تعادل!** (+5 نقاط لكل لاعب)';
    } else if (row.winner_user_id === 'BOT') {
      statusLine = '🤖 **فاز تيرو في هذه الجولة!** (+2 نقطة مشاركة)';
    } else {
      statusLine = `🏆 **الفائز:** <@${row.winner_user_id}>! (+15 نقطة)`;
    }
  } else {
    const turnUser =
      state.turn === 'X'
        ? `<@${row.host_user_id}> (❌)`
        : state.isBotOpponent
          ? '🤖 تيرو (⭕)'
          : `<@${row.opponent_user_id}> (⭕)`;
    statusLine = `🎯 **الدور الآن لـ:** ${turnUser}`;
  }

  const eb = new EmbedBuilder()
    .setColor(finished ? 0x10b981 : 0x6366f1)
    .setTitle('❌⭕ لعبة إكس أو (XO)')
    .setDescription(`${playerXLabel}  🆚  ${playerOLabel}\n\n${statusLine}`)
    .setFooter({ text: `Game ID: ${row.game_code}` });

  const rows: ActionRowBuilder<ButtonBuilder>[] = [];
  for (let r = 0; r < 3; r++) {
    const actionRow = new ActionRowBuilder<ButtonBuilder>();
    for (let c = 0; c < 3; c++) {
      const idx = r * 3 + c;
      const cell = state.board[idx];
      const isWinCell = winSet.has(idx);
      const style = isWinCell
        ? ButtonStyle.Success
        : cell === 'X'
          ? ButtonStyle.Danger
          : cell === 'O'
            ? ButtonStyle.Primary
            : ButtonStyle.Secondary;
      const label = cell === 'X' ? '❌' : cell === 'O' ? '⭕' : '⬜';
      actionRow.addComponents(
        new ButtonBuilder()
          .setCustomId(`tiro_game:${row.game_code}:xo:${idx}`)
          .setLabel(label)
          .setStyle(style)
          .setDisabled(finished || cell !== '')
      );
    }
    rows.push(actionRow);
  }

  const controlRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`tiro_game:${row.game_code}:xo_resign`)
      .setLabel(finished ? 'انتهت اللعبة' : 'انسحاب')
      .setEmoji('🏳️')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(finished),
    new ButtonBuilder()
      .setCustomId(`tiro_game:${row.game_code}:leaderboard`)
      .setLabel('الصدارة')
      .setEmoji('🏆')
      .setStyle(ButtonStyle.Secondary)
  );
  rows.push(controlRow);

  return { embed: eb, components: rows };
}

export function startXoGame(input: {
  guildId: string;
  channelId: string;
  hostUserId: string;
  opponentUserId?: string | null;
}): { embed: EmbedBuilder; components: ActionRowBuilder<ButtonBuilder>[]; code: string } {
  const code = makeCode();
  const opp =
    input.opponentUserId && input.opponentUserId !== input.hostUserId
      ? input.opponentUserId
      : 'BOT';
  const state: XoState = {
    board: Array(9).fill(''),
    turn: 'X',
    isBotOpponent: opp === 'BOT',
  };
  const row = insertSession({
    code,
    type: 'xo',
    guildId: input.guildId,
    channelId: input.channelId,
    hostUserId: input.hostUserId,
    opponentUserId: opp,
    state,
  });
  return { ...renderXoPayload(row, state), code };
}

// ==========================================
// 2. ROCK PAPER SCISSORS (RPS)
// ==========================================

const RPS_LABELS: Record<'rock' | 'paper' | 'scissors', string> = {
  rock: '🪨 حجر',
  paper: '📄 ورقة',
  scissors: '✂️ مقص',
};

function judgeRps(
  a: 'rock' | 'paper' | 'scissors',
  b: 'rock' | 'paper' | 'scissors'
): 'a' | 'b' | 'draw' {
  if (a === b) return 'draw';
  if (
    (a === 'rock' && b === 'scissors') ||
    (a === 'paper' && b === 'rock') ||
    (a === 'scissors' && b === 'paper')
  ) {
    return 'a';
  }
  return 'b';
}

function renderRpsPayload(row: GameSessionRow, state: RpsState): {
  embed: EmbedBuilder;
  components: ActionRowBuilder<ButtonBuilder>[];
} {
  const finished = row.status !== 'active';
  const playerB = state.isBotOpponent ? '🤖 تيرو' : `<@${state.opponentId}>`;

  let desc = `<@${state.hostId}>  🆚  ${playerB}\n\n`;
  if (!finished) {
    const waiting: string[] = [];
    if (!state.hostChoice) waiting.push(`<@${state.hostId}>`);
    if (!state.isBotOpponent && !state.opponentChoice) waiting.push(`<@${state.opponentId}>`);
    desc +=
      waiting.length > 0
        ? `اضغط اختيارك بالأسفل!\n⏳ بانتظار: ${waiting.join(' ، ')}`
        : 'جاري الحسم...';
  } else if (state.hostChoice && state.opponentChoice) {
    desc += `• <@${state.hostId}> اختار: **${RPS_LABELS[state.hostChoice]}**\n`;
    desc += `• ${playerB} اختار: **${RPS_LABELS[state.opponentChoice]}**\n\n`;
    if (row.winner_user_id === 'DRAW') {
      desc += '🤝 **تعادل!** (+5 نقاط)';
    } else if (row.winner_user_id === 'BOT') {
      desc += '🤖 **فاز تيرو!** (+2 نقطة مشاركة)';
    } else {
      desc += `🏆 **الفائز:** <@${row.winner_user_id}>! (+15 نقطة)`;
    }
  }

  const eb = new EmbedBuilder()
    .setColor(finished ? 0x10b981 : 0xec4899)
    .setTitle('🪨📄✂️ حجر ورقة مقص')
    .setDescription(desc)
    .setFooter({ text: `Game ID: ${row.game_code}` });

  const actionRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`tiro_game:${row.game_code}:rps:rock`)
      .setLabel('حجر')
      .setEmoji('🪨')
      .setStyle(ButtonStyle.Primary)
      .setDisabled(finished),
    new ButtonBuilder()
      .setCustomId(`tiro_game:${row.game_code}:rps:paper`)
      .setLabel('ورقة')
      .setEmoji('📄')
      .setStyle(ButtonStyle.Primary)
      .setDisabled(finished),
    new ButtonBuilder()
      .setCustomId(`tiro_game:${row.game_code}:rps:scissors`)
      .setLabel('مقص')
      .setEmoji('✂️')
      .setStyle(ButtonStyle.Primary)
      .setDisabled(finished)
  );

  return { embed: eb, components: [actionRow] };
}

export function startRpsGame(input: {
  guildId: string;
  channelId: string;
  hostUserId: string;
  opponentUserId?: string | null;
}): { embed: EmbedBuilder; components: ActionRowBuilder<ButtonBuilder>[]; code: string } {
  const code = makeCode();
  const opp =
    input.opponentUserId && input.opponentUserId !== input.hostUserId
      ? input.opponentUserId
      : 'BOT';
  const state: RpsState = {
    isBotOpponent: opp === 'BOT',
    hostId: input.hostUserId,
    opponentId: opp,
  };
  const row = insertSession({
    code,
    type: 'rps',
    guildId: input.guildId,
    channelId: input.channelId,
    hostUserId: input.hostUserId,
    opponentUserId: opp,
    state,
  });
  return { ...renderRpsPayload(row, state), code };
}

// ==========================================
// 3. TRIVIA / QUIZ
// ==========================================

async function generateTriviaQuestion(topic?: string): Promise<{
  question: string;
  options: [string, string, string, string];
  correctIndex: number;
  topic: string;
}> {
  const cleanTopic = (topic || '').trim();
  const pickFallback = () => {
    const item = FALLBACK_TRIVIA[crypto.randomInt(FALLBACK_TRIVIA.length)];
    return {
      question: item.q,
      options: item.options,
      correctIndex: item.correctIndex,
      topic: item.topic,
    };
  };

  try {
    const prompt = `Generate ONE fun, accurate Arabic multiple-choice trivia question${
      cleanTopic ? ` about "${cleanTopic}"` : ' (gaming, tech, general knowledge, geography, or space)'
    }.
Return ONLY valid JSON:
{"question":"...","options":["opt1","opt2","opt3","opt4"],"correctIndex":0,"topic":"..."}
Constraints: 4 concise options (max 45 chars each), Arabic language, one undeniably correct answer, correctIndex 0..3.`;

    const res = await runUnifiedAi({
      startGeminiModel: 'gemini-3.5-flash-lite',
      input: prompt,
      thinking_level: 'minimal',
    });
    const raw = res.output_text || '';
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return pickFallback();
    const parsed = JSON.parse(jsonMatch[0]) as {
      question?: string;
      options?: string[];
      correctIndex?: number;
      topic?: string;
    };
    if (
      typeof parsed.question === 'string' &&
      parsed.question.trim() &&
      Array.isArray(parsed.options) &&
      parsed.options.length === 4 &&
      typeof parsed.correctIndex === 'number' &&
      parsed.correctIndex >= 0 &&
      parsed.correctIndex <= 3
    ) {
      return {
        question: parsed.question.trim().slice(0, 350),
        options: [
          String(parsed.options[0]).trim().slice(0, 70),
          String(parsed.options[1]).trim().slice(0, 70),
          String(parsed.options[2]).trim().slice(0, 70),
          String(parsed.options[3]).trim().slice(0, 70),
        ],
        correctIndex: Math.floor(parsed.correctIndex),
        topic: (parsed.topic || cleanTopic || 'ثقافة عامة').slice(0, 40),
      };
    }
  } catch {
    // fallback cleanly
  }
  return pickFallback();
}

function renderTriviaPayload(row: GameSessionRow, state: TriviaState): {
  embed: EmbedBuilder;
  components: ActionRowBuilder<ButtonBuilder>[];
} {
  const letters = ['🅰️', '🅱️', '🇨', '🇩'];
  const finished = row.status !== 'active';
  const optionsText = state.options
    .map((opt, idx) => {
      const tag = finished && idx === state.correctIndex ? '✅ ' : '';
      return `${letters[idx]} **${opt}** ${tag}`;
    })
    .join('\n');

  const statusText = finished && state.winnerId
    ? `\n\n🏆 **أحسنت <@${state.winnerId}>!** الإجابة الصحيحة هي **${state.options[state.correctIndex]}** (+10 نقاط)`
    : '\n\n⚡ أول من يضغط الإجابة الصحيحة يكسب **10 نقاط**!';

  const eb = new EmbedBuilder()
    .setColor(finished ? 0x10b981 : 0x0ea5e9)
    .setTitle(`🧠 فزورة — ${state.topic}`)
    .setDescription(`**${state.question}**\n\n${optionsText}${statusText}`)
    .setFooter({ text: `Game ID: ${row.game_code}` });

  const row1 = new ActionRowBuilder<ButtonBuilder>();
  state.options.forEach((opt, idx) => {
    const shortLabel = opt.length > 28 ? `${opt.slice(0, 25)}...` : opt;
    row1.addComponents(
      new ButtonBuilder()
        .setCustomId(`tiro_game:${row.game_code}:trivia:${idx}`)
        .setLabel(`${['A', 'B', 'C', 'D'][idx]}: ${shortLabel}`.slice(0, 80))
        .setStyle(
          finished
            ? idx === state.correctIndex
              ? ButtonStyle.Success
              : ButtonStyle.Secondary
            : ButtonStyle.Primary
        )
        .setDisabled(finished)
    );
  });

  const row2 = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`tiro_game:${row.game_code}:trivia_next`)
      .setLabel('سؤال جديد')
      .setEmoji('🔄')
      .setStyle(ButtonStyle.Secondary)
  );

  return { embed: eb, components: [row1, row2] };
}

export async function startTriviaGame(input: {
  guildId: string;
  channelId: string;
  hostUserId: string;
  topic?: string;
}): Promise<{ embed: EmbedBuilder; components: ActionRowBuilder<ButtonBuilder>[]; code: string }> {
  const code = makeCode();
  const q = await generateTriviaQuestion(input.topic);
  const state: TriviaState = {
    question: q.question,
    options: q.options,
    correctIndex: q.correctIndex,
    topic: q.topic,
    answeredUsers: [],
  };
  const row = insertSession({
    code,
    type: 'trivia',
    guildId: input.guildId,
    channelId: input.channelId,
    hostUserId: input.hostUserId,
    state,
  });
  return { ...renderTriviaPayload(row, state), code };
}

// ==========================================
// 4. TRUTH OR DARE
// ==========================================

function pickTodPrompt(mode: 'truth' | 'dare', exclude: string[]): string {
  const pool = mode === 'truth' ? FALLBACK_TRUTHS : FALLBACK_DARES;
  const unused = pool.filter((p) => !exclude.includes(p));
  const list = unused.length > 0 ? unused : pool;
  return list[crypto.randomInt(list.length)];
}

function renderTodPayload(row: GameSessionRow, state: TodState): {
  embed: EmbedBuilder;
  components: ActionRowBuilder<ButtonBuilder>[];
} {
  const title = state.mode === 'truth' ? '🎭 صراحة!' : '🔥 تحدي!';
  const eb = new EmbedBuilder()
    .setColor(state.mode === 'truth' ? 0x3b82f6 : 0xef4444)
    .setTitle(`🎲 صراحة أم تحدي — ${title}`)
    .setDescription(
      `🎯 **اللاعب الحالي:** <@${state.targetUserId}>\n\n💬 **${state.prompt}**`
    )
    .setFooter({ text: `Game ID: ${row.game_code} • اضغط زر جديد للجولة التالية` });

  const actionRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`tiro_game:${row.game_code}:tod:truth`)
      .setLabel('صراحة')
      .setEmoji('🎭')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`tiro_game:${row.game_code}:tod:dare`)
      .setLabel('تحدي')
      .setEmoji('🔥')
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId(`tiro_game:${row.game_code}:tod:random`)
      .setLabel('عشوائي')
      .setEmoji('🎲')
      .setStyle(ButtonStyle.Secondary)
  );
  return { embed: eb, components: [actionRow] };
}

export function startTruthOrDareGame(input: {
  guildId: string;
  channelId: string;
  hostUserId: string;
  targetUserId?: string;
  mode?: 'truth' | 'dare' | 'random';
}): { embed: EmbedBuilder; components: ActionRowBuilder<ButtonBuilder>[]; code: string } {
  const code = makeCode();
  const mode: 'truth' | 'dare' =
    input.mode === 'truth' || input.mode === 'dare'
      ? input.mode
      : crypto.randomInt(2) === 0
        ? 'truth'
        : 'dare';
  const prompt = pickTodPrompt(mode, []);
  const state: TodState = {
    mode,
    prompt,
    targetUserId: input.targetUserId || input.hostUserId,
    usedPrompts: [prompt],
  };
  const row = insertSession({
    code,
    type: 'truth_or_dare',
    guildId: input.guildId,
    channelId: input.channelId,
    hostUserId: input.hostUserId,
    state,
  });
  return { ...renderTodPayload(row, state), code };
}

// ==========================================
// 5. WOULD YOU RATHER (لو خيروك)
// ==========================================

function renderWyrPayload(row: GameSessionRow, state: WyrState): {
  embed: EmbedBuilder;
  components: ActionRowBuilder<ButtonBuilder>[];
} {
  const total = state.votesA.length + state.votesB.length;
  const pctA = total > 0 ? Math.round((state.votesA.length / total) * 100) : 0;
  const pctB = total > 0 ? 100 - pctA : 0;

  const eb = new EmbedBuilder()
    .setColor(0x8b5cf6)
    .setTitle('⚖️ لو خيروك؟')
    .setDescription(
      `🅰️ **${state.optionA}** — \`${state.votesA.length} صوت (${pctA}%)\`\n\n` +
        `🅱️ **${state.optionB}** — \`${state.votesB.length} صوت (${pctB}%)\``
    )
    .setFooter({ text: `Game ID: ${row.game_code} • إجمالي الأصوات: ${total}` });

  const actionRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`tiro_game:${row.game_code}:wyr:A`)
      .setLabel(`الخيار A (${state.votesA.length})`)
      .setEmoji('🅰️')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`tiro_game:${row.game_code}:wyr:B`)
      .setLabel(`الخيار B (${state.votesB.length})`)
      .setEmoji('🅱️')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`tiro_game:${row.game_code}:wyr:next`)
      .setLabel('سؤال جديد')
      .setEmoji('🔄')
      .setStyle(ButtonStyle.Secondary)
  );
  return { embed: eb, components: [actionRow] };
}

export function startWouldYouRatherGame(input: {
  guildId: string;
  channelId: string;
  hostUserId: string;
  optionA?: string;
  optionB?: string;
}): { embed: EmbedBuilder; components: ActionRowBuilder<ButtonBuilder>[]; code: string } {
  const code = makeCode();
  const pair =
    input.optionA && input.optionB
      ? [input.optionA, input.optionB]
      : FALLBACK_WYR[crypto.randomInt(FALLBACK_WYR.length)];
  const state: WyrState = {
    optionA: pair[0],
    optionB: pair[1],
    votesA: [],
    votesB: [],
  };
  const row = insertSession({
    code,
    type: 'would_you_rather',
    guildId: input.guildId,
    channelId: input.channelId,
    hostUserId: input.hostUserId,
    state,
  });
  return { ...renderWyrPayload(row, state), code };
}

// ==========================================
// 6. GUESS THE NUMBER (Interactive Narrowing Buttons)
// ==========================================

function renderGuessPayload(row: GameSessionRow, state: GuessState): {
  embed: EmbedBuilder;
  components: ActionRowBuilder<ButtonBuilder>[];
} {
  const finished = row.status !== 'active';
  const span = state.maxRange - state.minRange + 1;

  const desc = finished
    ? `🎉 **مبروك <@${state.winnerId}>!** خمنت الرقم السري **\`${state.secret}\`** في **${state.attempts}** محاولات! (+12 نقطة)`
    : `خمن الرقم السري المحصور بين **${state.minRange}** و **${state.maxRange}**!\n\n` +
      `📊 المحاولات: \`${state.attempts}\`\n` +
      (state.lastFeedback ? `💡 ${state.lastFeedback}` : 'اختر النطاق أو الرقم بالأسفل 👇');

  const eb = new EmbedBuilder()
    .setColor(finished ? 0x10b981 : 0x14b8a6)
    .setTitle('🔢 خمن الرقم السري (1 - 100)')
    .setDescription(desc)
    .setFooter({ text: `Game ID: ${row.game_code}` });

  const actionRow = new ActionRowBuilder<ButtonBuilder>();
  if (finished) {
    actionRow.addComponents(
      new ButtonBuilder()
        .setCustomId(`tiro_game:${row.game_code}:guess_restart`)
        .setLabel('جولة جديدة')
        .setEmoji('🔄')
        .setStyle(ButtonStyle.Success)
    );
  } else if (span <= 5) {
    for (let n = state.minRange; n <= state.maxRange; n++) {
      actionRow.addComponents(
        new ButtonBuilder()
          .setCustomId(`tiro_game:${row.game_code}:guess:${n}:${n}`)
          .setLabel(`${n}`)
          .setStyle(ButtonStyle.Primary)
      );
    }
  } else {
    const step = Math.ceil(span / 5);
    let cur = state.minRange;
    for (let i = 0; i < 5 && cur <= state.maxRange; i++) {
      const end = i === 4 ? state.maxRange : Math.min(state.maxRange, cur + step - 1);
      actionRow.addComponents(
        new ButtonBuilder()
          .setCustomId(`tiro_game:${row.game_code}:guess:${cur}:${end}`)
          .setLabel(cur === end ? `${cur}` : `${cur} - ${end}`)
          .setStyle(ButtonStyle.Primary)
      );
      cur = end + 1;
    }
  }

  return { embed: eb, components: [actionRow] };
}

export function startGuessNumberGame(input: {
  guildId: string;
  channelId: string;
  hostUserId: string;
}): { embed: EmbedBuilder; components: ActionRowBuilder<ButtonBuilder>[]; code: string } {
  const code = makeCode();
  const state: GuessState = {
    secret: 1 + crypto.randomInt(100),
    minRange: 1,
    maxRange: 100,
    attempts: 0,
    lastFeedback: '',
  };
  const row = insertSession({
    code,
    type: 'guess_number',
    guildId: input.guildId,
    channelId: input.channelId,
    hostUserId: input.hostUserId,
    state,
  });
  return { ...renderGuessPayload(row, state), code };
}

// ==========================================
// 7. QUICK CASUAL GAMES (Roulette, Dice, Coin)
// ==========================================

export async function playQuickCasualGame(input: {
  guild: Guild;
  kind: 'roulette' | 'roll' | 'flip';
  callerId: string;
  sides?: number;
  mentionedUserIds?: string[];
  prizeNote?: string;
}): Promise<{ embed: EmbedBuilder; mentionedUsers: string[] }> {
  if (input.kind === 'flip') {
    const heads = crypto.randomInt(2) === 0;
    const eb = new EmbedBuilder()
      .setColor(0xf59e0b)
      .setTitle('🪙 رمي العملة')
      .setDescription(`النتيجة: **${heads ? '👑 صورة (Heads)' : '📜 كتابة (Tails)'}**!`);
    return { embed: eb, mentionedUsers: [] };
  }

  if (input.kind === 'roll') {
    const sides = Math.max(2, Math.min(1000, Math.floor(input.sides || 6)));
    const val = 1 + crypto.randomInt(sides);
    const eb = new EmbedBuilder()
      .setColor(0x6366f1)
      .setTitle(`🎲 رمي النرد (1 - ${sides})`)
      .setDescription(`طلع لك الرقم: **\`${val}\`**!`);
    return { embed: eb, mentionedUsers: [] };
  }

  // Roulette
  let candidates: string[] = [];
  if (input.mentionedUserIds && input.mentionedUserIds.length >= 2) {
    candidates = Array.from(new Set(input.mentionedUserIds));
  } else {
    const humans = input.guild.members.cache
      .filter((m) => !m.user.bot)
      .map((m) => m.id);
    if (humans.length > 0) {
      candidates = humans;
    } else {
      const fetched = await input.guild.members.fetch({ limit: 40 }).catch(() => null);
      if (fetched) {
        candidates = fetched.filter((m) => !m.user.bot).map((m) => m.id);
      }
    }
  }
  if (candidates.length === 0) {
    candidates = [input.callerId];
  }
  const winnerId = candidates[crypto.randomInt(candidates.length)];
  const eb = new EmbedBuilder()
    .setColor(0xec4899)
    .setTitle('🎡 روليت الحظ!')
    .setDescription(
      `دارت عجلة الروليت بين **${candidates.length}** مشاركين...\n\n` +
        `🥳 وقع الاختيار على: <@${winnerId}>!` +
        (input.prizeNote ? `\n🎁 **الجائزة/المهمة:** ${input.prizeNote}` : '')
    );
  return { embed: eb, mentionedUsers: [winnerId] };
}

// ==========================================
// 8. INTERACTION ROUTER FOR ALL GAMES
// ==========================================

export async function handleGameButtonInteraction(
  interaction: ButtonInteraction
): Promise<boolean> {
  if (interaction.customId.startsWith('tiro_game_hub:')) {
    if (!interaction.guild || !interaction.channel) {
      await interaction.reply({ content: '⚠️ هذه الألعاب متاحة داخل السيرفر فقط.', ephemeral: true });
      return true;
    }
    const gameKey = interaction.customId.slice('tiro_game_hub:'.length);
    const guildId = interaction.guild.id;
    const channelId = interaction.channel.id;
    const hostUserId = interaction.user.id;
    try {
      let payload:
        | { embed: EmbedBuilder; components: ActionRowBuilder<ButtonBuilder>[] }
        | null = null;
      if (gameKey === 'mafia') payload = startMafiaGame({ guildId, channelId, hostUserId });
      else if (gameKey === 'spyfall') payload = startSpyfallGame({ guildId, channelId, hostUserId });
      else if (gameKey === 'connect4') payload = startConnect4Game({ guildId, channelId, hostUserId });
      else if (gameKey === 'xo') payload = startXoGame({ guildId, channelId, hostUserId });
      else if (gameKey === 'rps') payload = startRpsGame({ guildId, channelId, hostUserId });
      else if (gameKey === 'hangman') payload = startHangmanGame({ guildId, channelId, hostUserId });
      else if (
        gameKey === 'scramble' ||
        gameKey === 'flags' ||
        gameKey === 'math_blitz' ||
        gameKey === 'emoji_quiz' ||
        gameKey === 'memory_cards'
      ) {
        payload = startQuizChoiceGame(gameKey, { guildId, channelId, hostUserId });
      } else if (gameKey === 'blackjack') payload = startBlackjackGame({ guildId, channelId, hostUserId });
      else if (gameKey === 'trivia') {
        await interaction.deferReply();
        const t = await startTriviaGame({ guildId, channelId, hostUserId });
        await interaction.editReply({ embeds: [t.embed], components: t.components });
        return true;
      } else if (gameKey === 'truth_or_dare') {
        payload = startTruthOrDareGame({ guildId, channelId, hostUserId, targetUserId: hostUserId });
      } else if (gameKey === 'would_you_rather') {
        payload = startWouldYouRatherGame({ guildId, channelId, hostUserId });
      } else if (gameKey === 'guess_number') {
        payload = startGuessNumberGame({ guildId, channelId, hostUserId });
      }
      if (!payload) {
        await interaction.reply({ content: '⚠️ هذه اللعبة غير متوفرة حالياً.', ephemeral: true });
        return true;
      }
      await interaction.reply({ embeds: [payload.embed], components: payload.components });
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر تشغيل اللعبة.';
      if (interaction.deferred || interaction.replied) {
        await interaction.editReply({ content: `⚠️ ${msg}` }).catch(() => {});
      } else {
        await interaction.reply({ content: `⚠️ ${msg}`, ephemeral: true }).catch(() => {});
      }
      return true;
    }
  }

  if (!interaction.customId.startsWith('tiro_game:')) return false;
  const parts = interaction.customId.split(':');
  const code = parts[1];
  const action = parts[2];

  if (action === 'leaderboard' && interaction.guild) {
    await interaction.reply({
      embeds: [buildLeaderboardEmbed(interaction.guild, interaction.user.id)],
      ephemeral: true,
    });
    return true;
  }

  const row = db
    .prepare('SELECT * FROM discord_game_sessions WHERE game_code = ?')
    .get(code) as GameSessionRow | undefined;
  if (!row) {
    await interaction.reply({ content: '⚠️ انتهت صلاحية جلسة هذه اللعبة.', ephemeral: true });
    return true;
  }

  // XO Handling
  if (row.game_type === 'xo') {
    const state = JSON.parse(row.state_json) as XoState;
    if (row.status !== 'active') {
      await interaction.reply({ content: '🏁 هذه المباراة انتهت بالفعل.', ephemeral: true });
      return true;
    }

    const isHost = interaction.user.id === row.host_user_id;
    const isOpp = !state.isBotOpponent && interaction.user.id === row.opponent_user_id;
    if (!isHost && !isOpp) {
      await interaction.reply({
        content: '⛔ هذه المباراة مخصصة للاعبين المشاركين فيها فقط.',
        ephemeral: true,
      });
      return true;
    }

    if (action === 'xo_resign') {
      const winner = state.isBotOpponent
        ? 'BOT'
        : isHost
          ? row.opponent_user_id
          : row.host_user_id;
      updateSession(row.game_code, state, 'cancelled', winner);
      const updated = { ...row, status: 'cancelled' as const, winner_user_id: winner };
      const rendered = renderXoPayload(updated, state);
      await interaction.update({ embeds: [rendered.embed], components: rendered.components }).catch(() => {});
      return true;
    }

    if (action === 'xo') {
      const idx = Number(parts[3]);
      const expectedUser = state.turn === 'X' ? row.host_user_id : row.opponent_user_id;
      if (interaction.user.id !== expectedUser) {
        await interaction.reply({ content: '⏳ ليس دورك الآن!', ephemeral: true });
        return true;
      }
      if (!Number.isInteger(idx) || idx < 0 || idx > 8 || state.board[idx] !== '') {
        await interaction.reply({ content: '⚠️ هذه الخانة محجوزة بالفعل.', ephemeral: true });
        return true;
      }

      state.board[idx] = state.turn;
      let outcome = checkXoWinner(state.board);

      // Bot responds immediately if playing solo
      if (!outcome.winner && state.isBotOpponent) {
        const botMove = pickXoBotMove(state.board);
        if (botMove >= 0) {
          state.board[botMove] = 'O';
        }
        outcome = checkXoWinner(state.board);
        state.turn = 'X';
      } else if (!outcome.winner) {
        state.turn = state.turn === 'X' ? 'O' : 'X';
      }

      let status: 'active' | 'finished' = 'active';
      let winnerId = '';
      if (outcome.winner) {
        status = 'finished';
        state.winningLine = outcome.line;
        if (outcome.winner === 'draw') {
          winnerId = 'DRAW';
          recordGameResult(row.guild_id, row.host_user_id, 'draw');
          if (!state.isBotOpponent) recordGameResult(row.guild_id, row.opponent_user_id, 'draw');
        } else if (outcome.winner === 'X') {
          winnerId = row.host_user_id;
          recordGameResult(row.guild_id, row.host_user_id, 'win');
          if (!state.isBotOpponent) recordGameResult(row.guild_id, row.opponent_user_id, 'loss');
        } else {
          winnerId = state.isBotOpponent ? 'BOT' : row.opponent_user_id;
          recordGameResult(row.guild_id, row.host_user_id, 'loss');
          if (!state.isBotOpponent) recordGameResult(row.guild_id, row.opponent_user_id, 'win');
        }
      }

      updateSession(row.game_code, state, status, winnerId);
      const updated = { ...row, status, winner_user_id: winnerId };
      const rendered = renderXoPayload(updated, state);
      await interaction.update({ embeds: [rendered.embed], components: rendered.components }).catch(() => {});
      return true;
    }
  }

  // RPS Handling
  if (row.game_type === 'rps' && action === 'rps') {
    const choice = parts[3] as 'rock' | 'paper' | 'scissors';
    if (!['rock', 'paper', 'scissors'].includes(choice)) return true;
    if (row.status !== 'active') {
      await interaction.reply({ content: '🏁 انتهت هذه الجولة بالفعل.', ephemeral: true });
      return true;
    }
    const state = JSON.parse(row.state_json) as RpsState;
    const isHost = interaction.user.id === state.hostId;
    const isOpp = !state.isBotOpponent && interaction.user.id === state.opponentId;
    if (!isHost && !isOpp) {
      await interaction.reply({ content: '⛔ هذه المباراة للاعبين المحددين فقط.', ephemeral: true });
      return true;
    }

    if (isHost) state.hostChoice = choice;
    if (isOpp) state.opponentChoice = choice;

    if (state.isBotOpponent) {
      const botChoices: Array<'rock' | 'paper' | 'scissors'> = ['rock', 'paper', 'scissors'];
      state.opponentChoice = botChoices[crypto.randomInt(3)];
    }

    if (state.hostChoice && state.opponentChoice) {
      const res = judgeRps(state.hostChoice, state.opponentChoice);
      let winnerId = 'DRAW';
      if (res === 'a') {
        winnerId = state.hostId;
        recordGameResult(row.guild_id, state.hostId, 'win');
        if (!state.isBotOpponent) recordGameResult(row.guild_id, state.opponentId, 'loss');
      } else if (res === 'b') {
        winnerId = state.isBotOpponent ? 'BOT' : state.opponentId;
        recordGameResult(row.guild_id, state.hostId, 'loss');
        if (!state.isBotOpponent) recordGameResult(row.guild_id, state.opponentId, 'win');
      } else {
        recordGameResult(row.guild_id, state.hostId, 'draw');
        if (!state.isBotOpponent) recordGameResult(row.guild_id, state.opponentId, 'draw');
      }
      updateSession(row.game_code, state, 'finished', winnerId);
      const rendered = renderRpsPayload({ ...row, status: 'finished', winner_user_id: winnerId }, state);
      await interaction.update({ embeds: [rendered.embed], components: rendered.components }).catch(() => {});
      return true;
    }

    updateSession(row.game_code, state, 'active', '');
    const rendered = renderRpsPayload(row, state);
    await interaction.update({ embeds: [rendered.embed], components: rendered.components }).catch(() => {});
    await interaction
      .followUp({ content: `✅ تم حفظ اختيارك (**${RPS_LABELS[choice]}**) سراً!`, ephemeral: true })
      .catch(() => {});
    return true;
  }

  // Trivia Handling
  if (row.game_type === 'trivia') {
    const state = JSON.parse(row.state_json) as TriviaState;
    if (action === 'trivia_next') {
      await interaction.deferUpdate().catch(() => {});
      const nextQ = await generateTriviaQuestion(state.topic);
      const nextState: TriviaState = {
        question: nextQ.question,
        options: nextQ.options,
        correctIndex: nextQ.correctIndex,
        topic: nextQ.topic,
        answeredUsers: [],
      };
      updateSession(row.game_code, nextState, 'active', '');
      const rendered = renderTriviaPayload({ ...row, status: 'active', winner_user_id: '' }, nextState);
      await interaction.editReply({ embeds: [rendered.embed], components: rendered.components }).catch(() => {});
      return true;
    }

    if (action === 'trivia') {
      if (row.status !== 'active') {
        await interaction.reply({ content: '✅ تم حل هذه الفزورة! اضغط "سؤال جديد".', ephemeral: true });
        return true;
      }
      if (state.answeredUsers.includes(interaction.user.id)) {
        await interaction.reply({ content: '⚠️ جربت حظك في هذا السؤال بالفعل!', ephemeral: true });
        return true;
      }
      const picked = Number(parts[3]);
      state.answeredUsers.push(interaction.user.id);
      if (picked === state.correctIndex) {
        state.winnerId = interaction.user.id;
        recordGameResult(row.guild_id, interaction.user.id, 'win', 10);
        updateSession(row.game_code, state, 'finished', interaction.user.id);
        const rendered = renderTriviaPayload(
          { ...row, status: 'finished', winner_user_id: interaction.user.id },
          state
        );
        await interaction.update({ embeds: [rendered.embed], components: rendered.components }).catch(() => {});
      } else {
        updateSession(row.game_code, state, 'active', '');
        await interaction.reply({ content: '❌ إجابة خاطئة! اترك الفرصة لغيرك.', ephemeral: true });
      }
      return true;
    }
  }

  // Truth or Dare Handling
  if (row.game_type === 'truth_or_dare' && action === 'tod') {
    const state = JSON.parse(row.state_json) as TodState;
    const req = parts[3];
    const nextMode: 'truth' | 'dare' =
      req === 'truth' || req === 'dare'
        ? req
        : crypto.randomInt(2) === 0
          ? 'truth'
          : 'dare';
    const nextPrompt = pickTodPrompt(nextMode, state.usedPrompts);
    state.mode = nextMode;
    state.prompt = nextPrompt;
    state.targetUserId = interaction.user.id;
    state.usedPrompts = [...state.usedPrompts.slice(-15), nextPrompt];
    updateSession(row.game_code, state, 'active', '');
    const rendered = renderTodPayload(row, state);
    await interaction.update({ embeds: [rendered.embed], components: rendered.components }).catch(() => {});
    return true;
  }

  // Would You Rather Handling
  if (row.game_type === 'would_you_rather' && action === 'wyr') {
    const state = JSON.parse(row.state_json) as WyrState;
    const choice = parts[3];
    if (choice === 'next') {
      const nextPair = FALLBACK_WYR[crypto.randomInt(FALLBACK_WYR.length)];
      const nextState: WyrState = {
        optionA: nextPair[0],
        optionB: nextPair[1],
        votesA: [],
        votesB: [],
      };
      updateSession(row.game_code, nextState, 'active', '');
      const rendered = renderWyrPayload(row, nextState);
      await interaction.update({ embeds: [rendered.embed], components: rendered.components }).catch(() => {});
      return true;
    }
    const uid = interaction.user.id;
    state.votesA = state.votesA.filter((id) => id !== uid);
    state.votesB = state.votesB.filter((id) => id !== uid);
    if (choice === 'A') state.votesA.push(uid);
    else if (choice === 'B') state.votesB.push(uid);
    updateSession(row.game_code, state, 'active', '');
    const rendered = renderWyrPayload(row, state);
    await interaction.update({ embeds: [rendered.embed], components: rendered.components }).catch(() => {});
    return true;
  }

  // Guess the Number Handling
  if (row.game_type === 'guess_number') {
    const state = JSON.parse(row.state_json) as GuessState;
    if (action === 'guess_restart') {
      const nextState: GuessState = {
        secret: 1 + crypto.randomInt(100),
        minRange: 1,
        maxRange: 100,
        attempts: 0,
        lastFeedback: '',
      };
      updateSession(row.game_code, nextState, 'active', '');
      const rendered = renderGuessPayload({ ...row, status: 'active', winner_user_id: '' }, nextState);
      await interaction.update({ embeds: [rendered.embed], components: rendered.components }).catch(() => {});
      return true;
    }
    if (action === 'guess') {
      if (row.status !== 'active') {
        await interaction.reply({ content: '🏁 انتهت الجولة! اضغط "جولة جديدة".', ephemeral: true });
        return true;
      }
      const lo = Number(parts[3]);
      const hi = Number(parts[4]);
      if (!Number.isInteger(lo) || !Number.isInteger(hi)) return true;
      state.attempts += 1;

      if (lo === hi) {
        if (lo === state.secret) {
          state.winnerId = interaction.user.id;
          recordGameResult(row.guild_id, interaction.user.id, 'win', 12);
          updateSession(row.game_code, state, 'finished', interaction.user.id);
          const rendered = renderGuessPayload(
            { ...row, status: 'finished', winner_user_id: interaction.user.id },
            state
          );
          await interaction.update({ embeds: [rendered.embed], components: rendered.components }).catch(() => {});
          return true;
        }
        state.lastFeedback =
          lo < state.secret ? `🔼 الرقم السري **أكبر** من ${lo}!` : `🔽 الرقم السري **أصغر** من ${lo}!`;
        if (lo < state.secret) state.minRange = Math.max(state.minRange, lo + 1);
        else state.maxRange = Math.min(state.maxRange, lo - 1);
      } else if (state.secret >= lo && state.secret <= hi) {
        state.minRange = lo;
        state.maxRange = hi;
        state.lastFeedback = `🔥 قريب! الرقم موجود بين **${lo}** و **${hi}**!`;
      } else if (state.secret < lo) {
        state.maxRange = Math.min(state.maxRange, lo - 1);
        state.lastFeedback = `🔽 الرقم السري **أصغر** من ${lo}!`;
      } else {
        state.minRange = Math.max(state.minRange, hi + 1);
        state.lastFeedback = `🔼 الرقم السري **أكبر** من ${hi}!`;
      }

      updateSession(row.game_code, state, 'active', '');
      const rendered = renderGuessPayload(row, state);
      await interaction.update({ embeds: [rendered.embed], components: rendered.components }).catch(() => {});
      return true;
    }
  }

  // Delegate all extra games (Mafia, Spyfall, Connect4, Hangman, Scramble, Flags, Math Blitz, Emoji Quiz, Memory Cards, Blackjack)
  if (
    row.game_type === 'mafia' ||
    row.game_type === 'spyfall' ||
    row.game_type === 'connect4' ||
    row.game_type === 'hangman' ||
    row.game_type === 'scramble' ||
    row.game_type === 'flags' ||
    row.game_type === 'math_blitz' ||
    row.game_type === 'emoji_quiz' ||
    row.game_type === 'memory_cards' ||
    row.game_type === 'blackjack'
  ) {
    return handleExtraGameButtonInteraction(interaction, row, parts);
  }

  return true;
}
