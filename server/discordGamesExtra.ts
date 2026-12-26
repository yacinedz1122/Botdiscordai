import crypto from 'node:crypto';
import {
  ActionRowBuilder,
  ButtonBuilder,
  type ButtonInteraction,
  ButtonStyle,
  EmbedBuilder,
} from 'discord.js';
import { db } from './db.ts';

function makeCode(): string {
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function recordExtraGameResult(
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

interface ExtraGameRow {
  game_code: string;
  game_type: string;
  guild_id: string;
  channel_id: string;
  host_user_id: string;
  opponent_user_id: string;
  state_json: string;
  status: 'active' | 'finished' | 'cancelled';
  winner_user_id: string;
}

function insertExtraSession(input: {
  code: string;
  type: string;
  guildId: string;
  channelId: string;
  hostUserId: string;
  opponentUserId?: string;
  state: unknown;
}): ExtraGameRow {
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
    .get(input.code) as ExtraGameRow;
}

function updateExtraSession(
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

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ==========================================
// 0. GAMES HUB (مكتبة الألعاب التفاعلية الكاملة)
// ==========================================

export function buildGamesHubPayload(): {
  embed: EmbedBuilder;
  components: ActionRowBuilder<ButtonBuilder>[];
} {
  const embed = new EmbedBuilder()
    .setColor(0x8b5cf6)
    .setTitle('🎮 مكتبة ألعاب تيرو الكاملة')
    .setDescription(
      'اختر أي لعبة من الأزرار بالأسفل لتبدأ فوراً في الشات!\n\n' +
        '🕵️ **ألعاب جماعية:** مافيا · الجاسوس (برا السالفة) · لو خيروك · صراحة أم تحدي\n' +
        '⚔️ **ألعاب تحدي:** أربعة على التوالي (Connect 4) · إكس أو (XO) · حجر ورقة مقص\n' +
        '🧠 **ألعاب ذكاء وسرعة:** أعلام الدول · المشنقة · رتب الحروف · سباق الرياضيات · خمن الإيموجي · ذاكرة الإيموجي · فوازير\n' +
        '🃏 **ألعاب حظ وبطاقات:** بلاك جاك 21 · خمن الرقم · روليت · نرد · عملة'
    )
    .setFooter({ text: 'كل لعبة تسجل نقاطك في لوحة الصدارة 🏆' });

  const row1 = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId('tiro_game_hub:mafia').setLabel('مافيا').setEmoji('🕵️').setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId('tiro_game_hub:spyfall').setLabel('الجاسوس').setEmoji('🔍').setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId('tiro_game_hub:connect4').setLabel('أربعة على التوالي').setEmoji('🔴').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('tiro_game_hub:xo').setLabel('XO').setEmoji('❌').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('tiro_game_hub:rps').setLabel('حجر ورقة مقص').setEmoji('✊').setStyle(ButtonStyle.Primary)
  );
  const row2 = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId('tiro_game_hub:hangman').setLabel('المشنقة').setEmoji('🪢').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('tiro_game_hub:scramble').setLabel('رتب الحروف').setEmoji('🔤').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('tiro_game_hub:flags').setLabel('أعلام الدول').setEmoji('🏳️').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('tiro_game_hub:math_blitz').setLabel('رياضيات').setEmoji('➗').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('tiro_game_hub:emoji_quiz').setLabel('خمن الإيموجي').setEmoji('🧩').setStyle(ButtonStyle.Success)
  );
  const row3 = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId('tiro_game_hub:blackjack').setLabel('بلاك جاك 21').setEmoji('🃏').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('tiro_game_hub:memory_cards').setLabel('ذاكرة الإيموجي').setEmoji('🧠').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('tiro_game_hub:trivia').setLabel('فوازير').setEmoji('💡').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('tiro_game_hub:truth_or_dare').setLabel('صراحة/تحدي').setEmoji('🔥').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('tiro_game_hub:would_you_rather').setLabel('لو خيروك').setEmoji('⚖️').setStyle(ButtonStyle.Secondary)
  );

  return { embed, components: [row1, row2, row3] };
}

// ==========================================
// 1. MAFIA (لعبة مافيا متكاملة بالأدوار والليل والنهار والتصويت!)
// ==========================================

type MafiaRole = 'mafia' | 'doctor' | 'detective' | 'citizen';

interface MafiaState {
  phase: 'lobby' | 'night' | 'day' | 'ended';
  round: number;
  players: string[];
  alive: string[];
  roles: Record<string, MafiaRole>;
  nightActions: {
    mafiaTarget?: string;
    doctorTarget?: string;
    detectiveTarget?: string;
    detectiveChecked?: boolean;
  };
  votes: Record<string, string>; // voterId -> targetId
  lastEvent: string;
  winner?: 'mafia' | 'town';
  voteCursor: number; // for cycling action targets cleanly in buttons
}

const MAFIA_ROLE_META: Record<MafiaRole, { name: string; desc: string; emoji: string }> = {
  mafia: {
    name: 'مافيا',
    emoji: '🔪',
    desc: 'مهمتك التخلص من المواطنين ليلاً وإقناعهم بالتصويت ضد الأبرياء نهاراً!',
  },
  doctor: {
    name: 'طبيب',
    emoji: '💉',
    desc: 'كل ليلة اختر لاعباً واحداً لحمايته من هجوم المافيا.',
  },
  detective: {
    name: 'محقق',
    emoji: '🔎',
    desc: 'كل ليلة افحص لاعباً واحداً لتكتشف هل هو مافيا أم مواطن بريء!',
  },
  citizen: {
    name: 'مواطن بريء',
    emoji: '👤',
    desc: 'راقب كلام اللاعبين في النهار وصوّت لإعدام المافيا قبل فوات الأوان!',
  },
};

function renderMafiaPayload(row: ExtraGameRow, state: MafiaState): {
  embed: EmbedBuilder;
  components: ActionRowBuilder<ButtonBuilder>[];
} {
  if (state.phase === 'lobby') {
    const listText =
      state.players.length > 0
        ? state.players.map((id, i) => `${i + 1}. <@${id}>`).join('\n')
        : 'لا يوجد لاعبون بعد.';
    const embed = new EmbedBuilder()
      .setColor(0xdc2626)
      .setTitle('🕵️🔪 لعبة مافيا — صالة الانتظار')
      .setDescription(
        `اضغط **انضم** للدخول في الجولة! (يلزم 4 لاعبين على الأقل)\n\n` +
          `👥 **اللاعبون (${state.players.length}/12):**\n${listText}\n\n` +
          `👑 المضيف: <@${row.host_user_id}>`
      )
      .setFooter({ text: `Game ID: ${row.game_code} • الأدوار: مافيا، طبيب، محقق، مواطنين` });

    const r = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId(`tiro_game:${row.game_code}:mafia:join`).setLabel(`انضم (${state.players.length})`).setEmoji('✅').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`tiro_game:${row.game_code}:mafia:leave`).setLabel('انسحاب').setEmoji('🚪').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`tiro_game:${row.game_code}:mafia:start`).setLabel('بدء اللعبة').setEmoji('▶️').setStyle(ButtonStyle.Danger).setDisabled(state.players.length < 4),
      new ButtonBuilder().setCustomId(`tiro_game:${row.game_code}:mafia:cancel`).setLabel('إلغاء').setStyle(ButtonStyle.Secondary)
    );
    return { embed, components: [r] };
  }

  if (state.phase === 'ended') {
    const winTitle = state.winner === 'mafia' ? '🔪 فازت المافيا!' : '🏆 فاز المواطنون!';
    const reveal = state.players
      .map((id) => {
        const meta = MAFIA_ROLE_META[state.roles[id] || 'citizen'];
        const dead = state.alive.includes(id) ? '🟢' : '💀';
        return `${dead} <@${id}> — ${meta.emoji} **${meta.name}**`;
      })
      .join('\n');
    const embed = new EmbedBuilder()
      .setColor(state.winner === 'mafia' ? 0x991b1b : 0x10b981)
      .setTitle(`🕵️ مافيا — ${winTitle}`)
      .setDescription(`${state.lastEvent}\n\n**كشف الأدوار:**\n${reveal}`)
      .setFooter({ text: `Game ID: ${row.game_code}` });
    return { embed, components: [] };
  }

  const aliveText = state.alive.map((id, i) => `${i + 1}. <@${id}>`).join('  ·  ');
  const deadList = state.players.filter((id) => !state.alive.includes(id));
  const deadText = deadList.length > 0 ? deadList.map((id) => `<@${id}>`).join(', ') : 'لا أحد';

  const isNight = state.phase === 'night';
  const color = isNight ? 0x1e1b4b : 0xf59e0b;
  const title = isNight
    ? `🌙 مافيا — الليل (الجولة ${state.round})`
    : `☀️ مافيا — النهار والتصويت (الجولة ${state.round})`;

  const nightStatus = isNight
    ? `\n\n**حالة الليل:**\n• المافيا: ${state.nightActions.mafiaTarget ? '✅ اختارت' : '⏳ تفكر'}\n• الطبيب: ${
        state.alive.some((id) => state.roles[id] === 'doctor')
          ? state.nightActions.doctorTarget
            ? '✅ حمى لاعباً'
            : '⏳ يختار'
          : '💀 غير متاح'
      }\n• المحقق: ${
        state.alive.some((id) => state.roles[id] === 'detective')
          ? state.nightActions.detectiveChecked
            ? '✅ فحص'
            : '⏳ يفحص'
          : '💀 غير متاح'
      }`
    : `\n\n**الأصوات الحالية:** ${Object.keys(state.votes).length} / ${state.alive.length}`;

  const embed = new EmbedBuilder()
    .setColor(color)
    .setTitle(title)
    .setDescription(
      `${state.lastEvent}\n\n` +
        `🟢 **الأحياء (${state.alive.length}):** ${aliveText}\n` +
        `💀 **المستبعدون:** ${deadText}` +
        nightStatus
    )
    .setFooter({ text: `Game ID: ${row.game_code} • اضغط "دوري" لمعرفة دورك سراً` });

  const components: ActionRowBuilder<ButtonBuilder>[] = [];
  const topRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`tiro_game:${row.game_code}:mafia:role`).setLabel('كشف دوري سراً').setEmoji('👁️').setStyle(ButtonStyle.Primary)
  );
  if (isNight) {
    topRow.addComponents(
      new ButtonBuilder().setCustomId(`tiro_game:${row.game_code}:mafia:resolve_night`).setLabel('إنهاء الليل').setEmoji('🌅').setStyle(ButtonStyle.Success)
    );
  } else {
    topRow.addComponents(
      new ButtonBuilder().setCustomId(`tiro_game:${row.game_code}:mafia:resolve_day`).setLabel('حسم التصويت').setEmoji('⚖️').setStyle(ButtonStyle.Danger)
    );
  }
  components.push(topRow);

  // Target selection buttons (up to 4 rows x 4 buttons = 16 players)
  const chunkSize = 4;
  for (let i = 0; i < state.alive.length && components.length < 5; i += chunkSize) {
    const slice = state.alive.slice(i, i + chunkSize);
    const btnRow = new ActionRowBuilder<ButtonBuilder>();
    slice.forEach((uid, idx) => {
      const playerNumber = i + idx + 1;
      const votesCount = !isNight
        ? Object.values(state.votes).filter((t) => t === uid).length
        : 0;
      btnRow.addComponents(
        new ButtonBuilder()
          .setCustomId(`tiro_game:${row.game_code}:mafia:pick:${uid}`)
          .setLabel(isNight ? `اختر #${playerNumber}` : `صوّت #${playerNumber} (${votesCount})`)
          .setStyle(isNight ? ButtonStyle.Secondary : ButtonStyle.Primary)
      );
    });
    components.push(btnRow);
  }

  return { embed, components };
}

function checkMafiaWin(state: MafiaState): 'mafia' | 'town' | null {
  const aliveMafia = state.alive.filter((id) => state.roles[id] === 'mafia').length;
  const aliveTown = state.alive.length - aliveMafia;
  if (aliveMafia === 0) return 'town';
  if (aliveMafia >= aliveTown) return 'mafia';
  return null;
}

export function startMafiaGame(input: {
  guildId: string;
  channelId: string;
  hostUserId: string;
}): { embed: EmbedBuilder; components: ActionRowBuilder<ButtonBuilder>[]; code: string } {
  const code = makeCode();
  const state: MafiaState = {
    phase: 'lobby',
    round: 0,
    players: [input.hostUserId],
    alive: [],
    roles: {},
    nightActions: {},
    votes: {},
    lastEvent: 'بانتظار انضمام اللاعبين...',
    voteCursor: 0,
  };
  const row = insertExtraSession({
    code,
    type: 'mafia',
    guildId: input.guildId,
    channelId: input.channelId,
    hostUserId: input.hostUserId,
    state,
  });
  return { ...renderMafiaPayload(row, state), code };
}

// ==========================================
// 2. SPYFALL / OUT OF THE LOOP (الجاسوس / برا السالفة)
// ==========================================

const SPYFALL_WORDS: Array<{ category: string; word: string }> = [
  { category: 'أماكن', word: 'مطار دولي' },
  { category: 'أماكن', word: 'مستشفى' },
  { category: 'أماكن', word: 'محطة فضاء' },
  { category: 'أماكن', word: 'مطعم بيتزا' },
  { category: 'أماكن', word: 'بنك مركزي' },
  { category: 'أماكن', word: 'ملعب كرة قدم' },
  { category: 'أماكن', word: 'مدرسة ثانوية' },
  { category: 'أماكن', word: 'سفينة سياحية' },
  { category: 'أماكن', word: 'سينما' },
  { category: 'ألعاب', word: 'GTA V' },
  { category: 'ألعاب', word: 'ماين كرافت' },
  { category: 'ألعاب', word: 'فورتنايت' },
  { category: 'ألعاب', word: 'فيفا' },
  { category: 'أكلات', word: 'شاورما' },
  { category: 'أكلات', word: 'كبسة' },
  { category: 'أكلات', word: 'كسكس' },
  { category: 'أكلات', word: 'سوشي' },
  { category: 'مواضيع', word: 'البرمجة والذكاء الاصطناعي' },
  { category: 'مواضيع', word: 'كأس العالم' },
  { category: 'مواضيع', word: 'التخييم في الصحراء' },
];

interface SpyfallState {
  phase: 'lobby' | 'playing' | 'ended';
  players: string[];
  spyId: string;
  category: string;
  secretWord: string;
  votes: Record<string, string>;
  winner?: 'players' | 'spy';
  lastEvent: string;
}

function renderSpyfallPayload(row: ExtraGameRow, state: SpyfallState): {
  embed: EmbedBuilder;
  components: ActionRowBuilder<ButtonBuilder>[];
} {
  if (state.phase === 'lobby') {
    const listText = state.players.map((id, i) => `${i + 1}. <@${id}>`).join('\n');
    const embed = new EmbedBuilder()
      .setColor(0xe11d48)
      .setTitle('🔍 لعبة الجاسوس (برا السالفة) — صالة الانتظار')
      .setDescription(
        `الكل يعرف الكلمة السرية إلا **الجاسوس**! (يلزم 3 لاعبين على الأقل)\n\n` +
          `👥 **اللاعبون (${state.players.length}/12):**\n${listText}\n\n👑 المضيف: <@${row.host_user_id}>`
      )
      .setFooter({ text: `Game ID: ${row.game_code}` });

    const r = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId(`tiro_game:${row.game_code}:spy:join`).setLabel(`انضم (${state.players.length})`).setEmoji('✅').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`tiro_game:${row.game_code}:spy:leave`).setLabel('انسحاب').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`tiro_game:${row.game_code}:spy:start`).setLabel('ابدأ الجولة').setEmoji('▶️').setStyle(ButtonStyle.Danger).setDisabled(state.players.length < 3)
    );
    return { embed, components: [r] };
  }

  if (state.phase === 'ended') {
    const embed = new EmbedBuilder()
      .setColor(state.winner === 'players' ? 0x10b981 : 0xdc2626)
      .setTitle(state.winner === 'players' ? '🏆 تم كشف الجاسوس!' : '🕶️ هرب الجاسوس وفاز!')
      .setDescription(
        `${state.lastEvent}\n\n🕵️ **الجاسوس كان:** <@${state.spyId}>\n` +
          `📂 **الفئة:** ${state.category}\n🔑 **الكلمة السرية:** **${state.secretWord}**`
      )
      .setFooter({ text: `Game ID: ${row.game_code}` });
    return { embed, components: [] };
  }

  const playersList = state.players.map((id, i) => `${i + 1}. <@${id}>`).join('  ·  ');
  const embed = new EmbedBuilder()
    .setColor(0xf43f5e)
    .setTitle('🔍 الجاسوس — اسألوا بعضكم واكشفوا الجاسوس!')
    .setDescription(
      `📂 **الفئة:** **${state.category}**\n` +
        `👥 **اللاعبون:** ${playersList}\n\n` +
        `اضغط **كشف دوري** لتعرف الكلمة (أو إن كنت الجاسوس!).\n` +
        `🗳️ الأصوات: ${Object.keys(state.votes).length} / ${state.players.length}`
    )
    .setFooter({ text: `Game ID: ${row.game_code}` });

  const components: ActionRowBuilder<ButtonBuilder>[] = [
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId(`tiro_game:${row.game_code}:spy:role`).setLabel('كشف دوري سراً').setEmoji('👁️').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(`tiro_game:${row.game_code}:spy:reveal`).setLabel('حسم التصويت').setEmoji('⚖️').setStyle(ButtonStyle.Danger)
    ),
  ];
  for (let i = 0; i < state.players.length && components.length < 5; i += 4) {
    const slice = state.players.slice(i, i + 4);
    const btnRow = new ActionRowBuilder<ButtonBuilder>();
    slice.forEach((uid, idx) => {
      const n = i + idx + 1;
      const v = Object.values(state.votes).filter((t) => t === uid).length;
      btnRow.addComponents(
        new ButtonBuilder()
          .setCustomId(`tiro_game:${row.game_code}:spy:vote:${uid}`)
          .setLabel(`صوّت #${n} (${v})`)
          .setStyle(ButtonStyle.Secondary)
      );
    });
    components.push(btnRow);
  }
  return { embed, components };
}

export function startSpyfallGame(input: {
  guildId: string;
  channelId: string;
  hostUserId: string;
}): { embed: EmbedBuilder; components: ActionRowBuilder<ButtonBuilder>[]; code: string } {
  const code = makeCode();
  const state: SpyfallState = {
    phase: 'lobby',
    players: [input.hostUserId],
    spyId: '',
    category: '',
    secretWord: '',
    votes: {},
    lastEvent: '',
  };
  const row = insertExtraSession({
    code,
    type: 'spyfall',
    guildId: input.guildId,
    channelId: input.channelId,
    hostUserId: input.hostUserId,
    state,
  });
  return { ...renderSpyfallPayload(row, state), code };
}

// ==========================================
// 3. CONNECT 4 (أربعة على التوالي)
// ==========================================

interface Connect4State {
  board: number[]; // 6 rows x 7 cols = 42 (0 empty, 1 host red, 2 opp/bot yellow)
  turn: 1 | 2;
  isBotOpponent: boolean;
}

const C4_ROWS = 6;
const C4_COLS = 7;

function dropC4Disc(board: number[], col: number, piece: 1 | 2): number {
  for (let r = C4_ROWS - 1; r >= 0; r--) {
    const idx = r * C4_COLS + col;
    if (board[idx] === 0) {
      board[idx] = piece;
      return r;
    }
  }
  return -1;
}

function checkC4Winner(board: number[]): 1 | 2 | 'draw' | null {
  const dirs = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];
  for (let r = 0; r < C4_ROWS; r++) {
    for (let c = 0; c < C4_COLS; c++) {
      const p = board[r * C4_COLS + c];
      if (!p) continue;
      for (const [dr, dc] of dirs) {
        let count = 1;
        for (let k = 1; k < 4; k++) {
          const nr = r + dr * k;
          const nc = c + dc * k;
          if (nr < 0 || nr >= C4_ROWS || nc < 0 || nc >= C4_COLS) break;
          if (board[nr * C4_COLS + nc] === p) count++;
          else break;
        }
        if (count === 4) return p as 1 | 2;
      }
    }
  }
  if (board.every((cell) => cell !== 0)) return 'draw';
  return null;
}

function pickC4BotCol(board: number[]): number {
  const valid: number[] = [];
  for (let c = 0; c < C4_COLS; c++) {
    if (board[c] === 0) valid.push(c);
  }
  if (valid.length === 0) return -1;
  // Win if possible
  for (const c of valid) {
    const copy = [...board];
    dropC4Disc(copy, c, 2);
    if (checkC4Winner(copy) === 2) return c;
  }
  // Block player win
  for (const c of valid) {
    const copy = [...board];
    dropC4Disc(copy, c, 1);
    if (checkC4Winner(copy) === 1) return c;
  }
  // Prefer center columns
  const preferred = [3, 2, 4, 1, 5, 0, 6].filter((c) => valid.includes(c));
  return preferred[0] ?? valid[crypto.randomInt(valid.length)];
}

function renderConnect4Payload(row: ExtraGameRow, state: Connect4State): {
  embed: EmbedBuilder;
  components: ActionRowBuilder<ButtonBuilder>[];
} {
  const finished = row.status !== 'active';
  const gridLines: string[] = [];
  for (let r = 0; r < C4_ROWS; r++) {
    let line = '';
    for (let c = 0; c < C4_COLS; c++) {
      const v = state.board[r * C4_COLS + c];
      line += v === 1 ? '🔴' : v === 2 ? '🟡' : '⚫';
    }
    gridLines.push(line);
  }
  gridLines.push('1️⃣2️⃣3️⃣4️⃣5️⃣6️⃣7️⃣');

  const oppLabel = state.isBotOpponent ? '🤖 تيرو (🟡)' : `<@${row.opponent_user_id}> (🟡)`;
  let statusText = '';
  if (finished) {
    if (row.winner_user_id === 'DRAW') statusText = '🤝 **تعادل!**';
    else if (row.winner_user_id === 'BOT') statusText = '🤖 **فاز تيرو!**';
    else statusText = `🏆 **الفائز:** <@${row.winner_user_id}>! (+20 نقطة)`;
  } else {
    statusText = `🎯 **الدور:** ${state.turn === 1 ? `<@${row.host_user_id}> (🔴)` : oppLabel}`;
  }

  const embed = new EmbedBuilder()
    .setColor(finished ? 0x10b981 : 0x3b82f6)
    .setTitle('🔴🟡 أربعة على التوالي (Connect 4)')
    .setDescription(`<@${row.host_user_id}> (🔴)  🆚  ${oppLabel}\n\n${gridLines.join('\n')}\n\n${statusText}`)
    .setFooter({ text: `Game ID: ${row.game_code}` });

  const r1 = new ActionRowBuilder<ButtonBuilder>();
  const r2 = new ActionRowBuilder<ButtonBuilder>();
  for (let c = 0; c < 4; c++) {
    r1.addComponents(
      new ButtonBuilder()
        .setCustomId(`tiro_game:${row.game_code}:c4:${c}`)
        .setLabel(`${c + 1}`)
        .setStyle(ButtonStyle.Primary)
        .setDisabled(finished || state.board[c] !== 0)
    );
  }
  for (let c = 4; c < 7; c++) {
    r2.addComponents(
      new ButtonBuilder()
        .setCustomId(`tiro_game:${row.game_code}:c4:${c}`)
        .setLabel(`${c + 1}`)
        .setStyle(ButtonStyle.Primary)
        .setDisabled(finished || state.board[c] !== 0)
    );
  }
  return { embed, components: [r1, r2] };
}

export function startConnect4Game(input: {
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
  const state: Connect4State = {
    board: Array(C4_ROWS * C4_COLS).fill(0),
    turn: 1,
    isBotOpponent: opp === 'BOT',
  };
  const row = insertExtraSession({
    code,
    type: 'connect4',
    guildId: input.guildId,
    channelId: input.channelId,
    hostUserId: input.hostUserId,
    opponentUserId: opp,
    state,
  });
  return { ...renderConnect4Payload(row, state), code };
}

// ==========================================
// 4. HANGMAN (المشنقة) — Multiple Choice Letters for Ultra Smooth Discord Buttons
// ==========================================

const HANGMAN_WORDS: Array<{ word: string; hint: string }> = [
  { word: 'الجزائر', hint: 'دولة عربية تقع في شمال أفريقيا' },
  { word: 'السعودية', hint: 'بلد الحرمين الشريفين' },
  { word: 'ديسكورد', hint: 'المنصة التي نحن فيها الآن!' },
  { word: 'مبرمج', hint: 'شخص يكتب الأكواد ويصنع البوتات' },
  { word: 'مجرة', hint: 'تجمع ضخم من النجوم والكواكب' },
  { word: 'شوكولاتة', hint: 'حلوى لذيذة يحبها الجميع' },
  { word: 'بركان', hint: 'جبل يقذف الحمم النارية' },
  { word: 'غواصة', hint: 'مركبة تسير تحت سطح البحر' },
  { word: 'كرة القدم', hint: 'الرياضة الأكثر شعبية في العالم' },
  { word: 'مكتبة', hint: 'مكان مليء بالكتب والمعرفة' },
  { word: 'طائرة', hint: 'وسيلة نقل تطير في السماء' },
  { word: 'يوتيوب', hint: 'أشهر منصة لمشاهدة الفيديوهات' },
];

const HANGMAN_ART = [
  '```\n  +---+\n      |\n      |\n      |\n     ===\n```',
  '```\n  +---+\n  O   |\n      |\n      |\n     ===\n```',
  '```\n  +---+\n  O   |\n  |   |\n      |\n     ===\n```',
  '```\n  +---+\n  O   |\n /|   |\n      |\n     ===\n```',
  '```\n  +---+\n  O   |\n /|\\  |\n      |\n     ===\n```',
  '```\n  +---+\n  O   |\n /|\\  |\n /    |\n     ===\n```',
  '```\n  +---+\n  O   |\n /|\\  |\n / \\  |\n     ===\n```',
];

const ARABIC_ALPHABET = 'ابتثجحخدذرزسشصضطظعغفقكلمنهويأإآةى'.split('');

interface HangmanState {
  word: string;
  hint: string;
  guessed: string[];
  wrongCount: number;
  choices: string[];
  winnerId?: string;
}

function pickHangmanChoices(word: string, guessed: string[]): string[] {
  const uniqueNeeded = Array.from(new Set(word.replace(/\s/g, '').split(''))).filter(
    (ch) => !guessed.includes(ch)
  );
  const distractors = shuffle(
    ARABIC_ALPHABET.filter((ch) => !word.includes(ch) && !guessed.includes(ch))
  );
  const picked: string[] = [];
  if (uniqueNeeded.length > 0) {
    picked.push(...shuffle(uniqueNeeded).slice(0, Math.min(2, uniqueNeeded.length)));
  }
  while (picked.length < 5 && distractors.length > 0) {
    const d = distractors.shift()!;
    if (!picked.includes(d)) picked.push(d);
  }
  return shuffle(picked);
}

function renderHangmanPayload(row: ExtraGameRow, state: HangmanState): {
  embed: EmbedBuilder;
  components: ActionRowBuilder<ButtonBuilder>[];
} {
  const finished = row.status !== 'active';
  const masked = state.word
    .split('')
    .map((ch) => (ch === ' ' ? '   ' : state.guessed.includes(ch) || finished ? ch : '⬜'))
    .join(' ');
  const art = HANGMAN_ART[Math.min(state.wrongCount, HANGMAN_ART.length - 1)];

  let footerStatus = `المحاولات المتبقية: ${6 - state.wrongCount}/6`;
  if (finished) {
    footerStatus = state.winnerId
      ? `🎉 أحسنت <@${state.winnerId}>! الكلمة هي **${state.word}** (+15 نقطة)`
      : `💀 انتهت المحاولات! الكلمة كانت **${state.word}**`;
  }

  const embed = new EmbedBuilder()
    .setColor(finished ? (state.winnerId ? 0x10b981 : 0xef4444) : 0x0ea5e9)
    .setTitle('🪢 لعبة المشنقة')
    .setDescription(
      `${art}\n**الكلمة:** ${masked}\n\n💡 **تلميح:** ${state.hint}\n\n${footerStatus}`
    )
    .setFooter({ text: `Game ID: ${row.game_code}` });

  const components: ActionRowBuilder<ButtonBuilder>[] = [];
  if (!finished) {
    const letterRow = new ActionRowBuilder<ButtonBuilder>();
    for (const ch of state.choices) {
      letterRow.addComponents(
        new ButtonBuilder()
          .setCustomId(`tiro_game:${row.game_code}:hm:${ch}`)
          .setLabel(ch)
          .setStyle(ButtonStyle.Primary)
      );
    }
    components.push(letterRow);
  }
  components.push(
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(`tiro_game:${row.game_code}:hm_next`)
        .setLabel('كلمة جديدة')
        .setEmoji('🔄')
        .setStyle(ButtonStyle.Secondary)
    )
  );
  return { embed, components };
}

export function startHangmanGame(input: {
  guildId: string;
  channelId: string;
  hostUserId: string;
}): { embed: EmbedBuilder; components: ActionRowBuilder<ButtonBuilder>[]; code: string } {
  const code = makeCode();
  const item = HANGMAN_WORDS[crypto.randomInt(HANGMAN_WORDS.length)];
  const state: HangmanState = {
    word: item.word,
    hint: item.hint,
    guessed: [],
    wrongCount: 0,
    choices: pickHangmanChoices(item.word, []),
  };
  const row = insertExtraSession({
    code,
    type: 'hangman',
    guildId: input.guildId,
    channelId: input.channelId,
    hostUserId: input.hostUserId,
    state,
  });
  return { ...renderHangmanPayload(row, state), code };
}

// ==========================================
// 5. WORD SCRAMBLE (رتب الحروف)
// ==========================================

const SCRAMBLE_WORDS = [
  'الفضاء', 'الذكاء', 'الحاسوب', 'المحيط', 'التحدي', 'الصحراء',
  'القمر', 'المدرسة', 'المغامرة', 'السرعة', 'المملكة', 'الإبداع',
];

interface QuizChoiceState {
  questionTitle: string;
  promptBody: string;
  options: [string, string, string, string];
  correctIndex: number;
  winnerId?: string;
  points: number;
  color: number;
  kind: 'scramble' | 'flags' | 'math_blitz' | 'emoji_quiz' | 'memory_cards';
}

function scrambleWord(w: string): string {
  const chars = w.split('');
  let s = w;
  for (let attempt = 0; attempt < 6 && s === w; attempt++) {
    s = shuffle(chars).join('');
  }
  return s.split('').join(' - ');
}

function buildScrambleState(): QuizChoiceState {
  const correct = SCRAMBLE_WORDS[crypto.randomInt(SCRAMBLE_WORDS.length)];
  const others = shuffle(SCRAMBLE_WORDS.filter((w) => w !== correct)).slice(0, 3);
  const options = shuffle([correct, ...others]) as [string, string, string, string];
  return {
    questionTitle: '🔤 رتب الحروف!',
    promptBody: `ما هي الكلمة الصحيحة من الحروف المبعثرة التالية؟\n\n# \`${scrambleWord(correct)}\``,
    options,
    correctIndex: options.indexOf(correct),
    points: 12,
    color: 0xf59e0b,
    kind: 'scramble',
  };
}

// ==========================================
// 6. FLAG QUIZ (أعلام الدول)
// ==========================================

const FLAG_BANK: Array<[string, string]> = [
  ['🇩🇿', 'الجزائر'], ['🇸🇦', 'السعودية'], ['🇪🇬', 'مصر'], ['🇲🇦', 'المغرب'],
  ['🇹🇳', 'تونس'], ['🇦🇪', 'الإمارات'], ['🇶🇦', 'قطر'], ['🇰🇼', 'الكويت'],
  ['🇯🇴', 'الأردن'], ['🇮🇶', 'العراق'], ['🇯🇵', 'اليابان'], ['🇰🇷', 'كوريا الجنوبية'],
  ['🇫🇷', 'فرنسا'], ['🇩🇪', 'ألمانيا'], ['🇪🇸', 'إسبانيا'], ['🇮🇹', 'إيطاليا'],
  ['🇧🇷', 'البرازيل'], ['🇦🇷', 'الأرجنتين'], ['🇹🇷', 'تركيا'], ['🇬🇧', 'بريطانيا'],
  ['🇨🇦', 'كندا'], ['🇵🇸', 'فلسطين'], ['🇱🇾', 'ليبيا'], ['🇴🇲', 'عُمان'],
];

function buildFlagsState(): QuizChoiceState {
  const [flag, country] = FLAG_BANK[crypto.randomInt(FLAG_BANK.length)];
  const others = shuffle(FLAG_BANK.filter(([, n]) => n !== country)).slice(0, 3).map(([, n]) => n);
  const options = shuffle([country, ...others]) as [string, string, string, string];
  return {
    questionTitle: '🏳️ أعلام الدول',
    promptBody: `لمن يعود هذا العلم؟\n\n# ${flag}`,
    options,
    correctIndex: options.indexOf(country),
    points: 10,
    color: 0x06b6d4,
    kind: 'flags',
  };
}

// ==========================================
// 7. MATH BLITZ (سباق الرياضيات)
// ==========================================

function buildMathBlitzState(): QuizChoiceState {
  const opIdx = crypto.randomInt(3);
  let a = 10 + crypto.randomInt(40);
  let b = 2 + crypto.randomInt(15);
  let expr = '';
  let ans = 0;
  if (opIdx === 0) {
    expr = `${a} + ${b}`;
    ans = a + b;
  } else if (opIdx === 1) {
    if (b > a) [a, b] = [b, a];
    expr = `${a} - ${b}`;
    ans = a - b;
  } else {
    a = 3 + crypto.randomInt(12);
    b = 3 + crypto.randomInt(12);
    expr = `${a} × ${b}`;
    ans = a * b;
  }
  const wrongs = new Set<number>();
  while (wrongs.size < 3) {
    const delta = (crypto.randomInt(2) === 0 ? 1 : -1) * (1 + crypto.randomInt(10));
    if (ans + delta !== ans && ans + delta >= 0) wrongs.add(ans + delta);
  }
  const optVals = shuffle([ans, ...Array.from(wrongs)]).map(String) as [string, string, string, string];
  return {
    questionTitle: '➗ سباق الرياضيات!',
    promptBody: `أسرع من يحل المعادلة التالية يكسب **10 نقاط**!\n\n# \`${expr} = ?\``,
    options: optVals,
    correctIndex: optVals.indexOf(String(ans)),
    points: 10,
    color: 0x10b981,
    kind: 'math_blitz',
  };
}

// ==========================================
// 8. EMOJI QUIZ (خمن الإيموجي)
// ==========================================

const EMOJI_QUIZ_BANK: Array<[string, string]> = [
  ['🦁👑', 'الأسد الملك'],
  ['🕷️🧑', 'سبايدرمان'],
  ['🚢🧊💔', 'تايتانيك'],
  ['🚗💰🔫', 'GTA'],
  ['⚽🐐', 'ميسي / الأفضل'],
  ['🦇🌃', 'باتمان'],
  ['⛏️🧱💎', 'ماين كرافت'],
  ['🧙‍♂️⚡🦉', 'هاري بوتر'],
  ['🏴‍☠️👒⛵', 'ون بيس'],
  ['🐉🟠🔥', 'دراغون بول'],
  ['🍔🍟🥤', 'وجبة سريعة'],
  ['🚀🌕👨‍🚀', 'رحلة إلى القمر'],
];

function buildEmojiQuizState(): QuizChoiceState {
  const [emojis, answer] = EMOJI_QUIZ_BANK[crypto.randomInt(EMOJI_QUIZ_BANK.length)];
  const others = shuffle(EMOJI_QUIZ_BANK.filter(([, a]) => a !== answer)).slice(0, 3).map(([, a]) => a);
  const options = shuffle([answer, ...others]) as [string, string, string, string];
  return {
    questionTitle: '🧩 خمن من الإيموجي!',
    promptBody: `ماذا تعني هذه الإيموجيات؟\n\n# ${emojis}`,
    options,
    correctIndex: options.indexOf(answer),
    points: 12,
    color: 0xec4899,
    kind: 'emoji_quiz',
  };
}

// ==========================================
// 9. MEMORY CARDS (ذاكرة الإيموجي)
// ==========================================

function buildMemoryCardsState(): QuizChoiceState {
  const pool = ['🔥', '💎', '⚡', '🌙', '🍀', '🎯', '🚀', '🐉', '👑', '🎮'];
  const seq = shuffle(pool).slice(0, 4).join(' ');
  const makeFake = () => shuffle(pool).slice(0, 4).join(' ');
  const wrongs = new Set<string>();
  while (wrongs.size < 3) {
    const f = makeFake();
    if (f !== seq) wrongs.add(f);
  }
  const options = shuffle([seq, ...Array.from(wrongs)]) as [string, string, string, string];
  return {
    questionTitle: '🧠 ذاكرة الإيموجي السريعة!',
    promptBody: `اختر الترتيب المطابق تماماً لهذا النمط:\n\n# ${seq}`,
    options,
    correctIndex: options.indexOf(seq),
    points: 10,
    color: 0x6366f1,
    kind: 'memory_cards',
  };
}

function renderQuizChoicePayload(row: ExtraGameRow, state: QuizChoiceState): {
  embed: EmbedBuilder;
  components: ActionRowBuilder<ButtonBuilder>[];
} {
  const finished = row.status !== 'active';
  const desc =
    `${state.promptBody}\n\n` +
    (finished && state.winnerId
      ? `🏆 **مبروك <@${state.winnerId}>!** الإجابة الصحيحة: **${state.options[state.correctIndex]}** (+${state.points} نقطة)`
      : `⚡ أول من يضغط الإجابة الصحيحة يفوز بـ **${state.points} نقاط**!`);

  const embed = new EmbedBuilder()
    .setColor(finished ? 0x10b981 : state.color)
    .setTitle(state.questionTitle)
    .setDescription(desc)
    .setFooter({ text: `Game ID: ${row.game_code}` });

  const r1 = new ActionRowBuilder<ButtonBuilder>();
  state.options.forEach((opt, idx) => {
    r1.addComponents(
      new ButtonBuilder()
        .setCustomId(`tiro_game:${row.game_code}:qz:${idx}`)
        .setLabel(opt.slice(0, 75))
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

  const r2 = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`tiro_game:${row.game_code}:qz_next`)
      .setLabel('جولة جديدة')
      .setEmoji('🔄')
      .setStyle(ButtonStyle.Secondary)
  );
  return { embed, components: [r1, r2] };
}

export function startQuizChoiceGame(
  kind: 'scramble' | 'flags' | 'math_blitz' | 'emoji_quiz' | 'memory_cards',
  input: { guildId: string; channelId: string; hostUserId: string }
): { embed: EmbedBuilder; components: ActionRowBuilder<ButtonBuilder>[]; code: string } {
  const code = makeCode();
  const state =
    kind === 'scramble'
      ? buildScrambleState()
      : kind === 'flags'
        ? buildFlagsState()
        : kind === 'math_blitz'
          ? buildMathBlitzState()
          : kind === 'emoji_quiz'
            ? buildEmojiQuizState()
            : buildMemoryCardsState();
  const row = insertExtraSession({
    code,
    type: kind,
    guildId: input.guildId,
    channelId: input.channelId,
    hostUserId: input.hostUserId,
    state,
  });
  return { ...renderQuizChoicePayload(row, state), code };
}

// ==========================================
// 10. BLACKJACK 21 (بلاك جاك)
// ==========================================

interface Card {
  suit: string;
  rank: string;
  val: number;
}

interface BlackjackState {
  deck: Card[];
  player: Card[];
  dealer: Card[];
  result?: string;
}

function createDeck(): Card[] {
  const suits = ['♠️', '♥️', '♦️', '♣️'];
  const ranks: Array<[string, number]> = [
    ['A', 11], ['2', 2], ['3', 3], ['4', 4], ['5', 5], ['6', 6], ['7', 7],
    ['8', 8], ['9', 9], ['10', 10], ['J', 10], ['Q', 10], ['K', 10],
  ];
  const deck: Card[] = [];
  for (const s of suits) {
    for (const [r, v] of ranks) deck.push({ suit: s, rank: r, val: v });
  }
  return shuffle(deck);
}

function handValue(cards: Card[]): number {
  let total = cards.reduce((s, c) => s + c.val, 0);
  let aces = cards.filter((c) => c.rank === 'A').length;
  while (total > 21 && aces > 0) {
    total -= 10;
    aces--;
  }
  return total;
}

function fmtHand(cards: Card[], hideSecond = false): string {
  return cards
    .map((c, idx) => (hideSecond && idx === 1 ? '`[❓]`' : `\`${c.rank}${c.suit}\``))
    .join(' ');
}

function renderBlackjackPayload(row: ExtraGameRow, state: BlackjackState): {
  embed: EmbedBuilder;
  components: ActionRowBuilder<ButtonBuilder>[];
} {
  const finished = row.status !== 'active';
  const pVal = handValue(state.player);
  const dVal = finished ? handValue(state.dealer) : state.dealer[0]?.val || 0;

  const embed = new EmbedBuilder()
    .setColor(finished ? 0x10b981 : 0x1f2937)
    .setTitle('🃏 بلاك جاك (21)')
    .setDescription(
      `👤 **أوراق <@${row.host_user_id}>** (\`${pVal}\`):\n${fmtHand(state.player)}\n\n` +
        `🤖 **أوراق الموزّع (تيرو)** (\`${finished ? dVal : `${dVal}+?`}\`):\n${fmtHand(state.dealer, !finished)}\n\n` +
        (state.result || 'اضغط **سحب ورقة** أو **توقف**!')
    )
    .setFooter({ text: `Game ID: ${row.game_code}` });

  const r = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`tiro_game:${row.game_code}:bj:hit`).setLabel('سحب ورقة').setEmoji('➕').setStyle(ButtonStyle.Primary).setDisabled(finished),
    new ButtonBuilder().setCustomId(`tiro_game:${row.game_code}:bj:stand`).setLabel('توقف').setEmoji('✋').setStyle(ButtonStyle.Success).setDisabled(finished),
    new ButtonBuilder().setCustomId(`tiro_game:${row.game_code}:bj:restart`).setLabel('جولة جديدة').setEmoji('🔄').setStyle(ButtonStyle.Secondary)
  );
  return { embed, components: [r] };
}

export function startBlackjackGame(input: {
  guildId: string;
  channelId: string;
  hostUserId: string;
}): { embed: EmbedBuilder; components: ActionRowBuilder<ButtonBuilder>[]; code: string } {
  const code = makeCode();
  const deck = createDeck();
  const player = [deck.pop()!, deck.pop()!];
  const dealer = [deck.pop()!, deck.pop()!];
  const state: BlackjackState = { deck, player, dealer };
  let status: 'active' | 'finished' = 'active';
  let winner = '';
  if (handValue(player) === 21) {
    status = 'finished';
    winner = input.hostUserId;
    state.result = '🎉 **بلاك جاك 21! فوز فوري (+20 نقطة)!**';
    recordExtraGameResult(input.guildId, input.hostUserId, 'win', 20);
  }
  const row = insertExtraSession({
    code,
    type: 'blackjack',
    guildId: input.guildId,
    channelId: input.channelId,
    hostUserId: input.hostUserId,
    state,
  });
  if (status === 'finished') {
    updateExtraSession(code, state, 'finished', winner);
    row.status = 'finished';
    row.winner_user_id = winner;
  }
  return { ...renderBlackjackPayload(row, state), code };
}

// ==========================================
// 11. UNIFIED EXTRA GAMES BUTTON HANDLER
// ==========================================

export async function handleExtraGameButtonInteraction(
  interaction: ButtonInteraction,
  row: ExtraGameRow,
  parts: string[]
): Promise<boolean> {
  const action = parts[2];

  // MAFIA
  if (row.game_type === 'mafia' && action === 'mafia') {
    const state = JSON.parse(row.state_json) as MafiaState;
    const sub = parts[3];

    if (sub === 'join') {
      if (state.phase !== 'lobby') {
        await interaction.reply({ content: 'اللعبة بدأت بالفعل!', ephemeral: true });
        return true;
      }
      if (state.players.includes(interaction.user.id)) {
        await interaction.reply({ content: 'أنت منضم بالفعل!', ephemeral: true });
        return true;
      }
      if (state.players.length >= 12) {
        await interaction.reply({ content: 'اكتمل العدد الأقصى (12 لاعباً).', ephemeral: true });
        return true;
      }
      state.players.push(interaction.user.id);
      updateExtraSession(row.game_code, state, 'active', '');
      const rendered = renderMafiaPayload(row, state);
      await interaction.update({ embeds: [rendered.embed], components: rendered.components }).catch(() => {});
      return true;
    }

    if (sub === 'leave') {
      if (state.phase !== 'lobby') return true;
      state.players = state.players.filter((id) => id !== interaction.user.id);
      updateExtraSession(row.game_code, state, 'active', '');
      const rendered = renderMafiaPayload(row, state);
      await interaction.update({ embeds: [rendered.embed], components: rendered.components }).catch(() => {});
      return true;
    }

    if (sub === 'cancel') {
      if (interaction.user.id !== row.host_user_id) {
        await interaction.reply({ content: 'فقط المضيف يمكنه إلغاء اللعبة.', ephemeral: true });
        return true;
      }
      state.phase = 'ended';
      state.lastEvent = 'تم إلغاء الجولة من المضيف.';
      updateExtraSession(row.game_code, state, 'cancelled', '');
      const rendered = renderMafiaPayload({ ...row, status: 'cancelled' }, state);
      await interaction.update({ embeds: [rendered.embed], components: [] }).catch(() => {});
      return true;
    }

    if (sub === 'start') {
      if (interaction.user.id !== row.host_user_id) {
        await interaction.reply({ content: 'فقط المضيف يمكنه بدء اللعبة!', ephemeral: true });
        return true;
      }
      if (state.players.length < 4) {
        await interaction.reply({ content: 'تحتاج 4 لاعبين على الأقل لبدء المافيا.', ephemeral: true });
        return true;
      }
      const shuffled = shuffle(state.players);
      const mafiaCount = state.players.length >= 8 ? 2 : 1;
      state.roles = {};
      shuffled.forEach((uid, i) => {
        if (i < mafiaCount) state.roles[uid] = 'mafia';
        else if (i === mafiaCount) state.roles[uid] = 'doctor';
        else if (i === mafiaCount + 1) state.roles[uid] = 'detective';
        else state.roles[uid] = 'citizen';
      });
      state.alive = [...state.players];
      state.phase = 'night';
      state.round = 1;
      state.nightActions = {};
      state.votes = {};
      state.lastEvent = '🌙 حلّ الليل الأول! اضغط **"كشف دوري سراً"** لمعرفة دورك، ثم يختار كل صاحب دور هدفه بالأسفل.';

      // Try sending private DMs with secret roles (ephemeral button always works as fallback)
      for (const uid of state.players) {
        const meta = MAFIA_ROLE_META[state.roles[uid]];
        void interaction.client.users
          .fetch(uid)
          .then((u) =>
            u.send(`🕵️ **دورك في لعبة المافيا (سيرفر ${interaction.guild?.name || ''}):**\n${meta.emoji} **${meta.name}**\n${meta.desc}`)
          )
          .catch(() => {});
      }

      updateExtraSession(row.game_code, state, 'active', '');
      const rendered = renderMafiaPayload(row, state);
      await interaction.update({ embeds: [rendered.embed], components: rendered.components }).catch(() => {});
      return true;
    }

    if (sub === 'role') {
      const role = state.roles[interaction.user.id];
      if (!role) {
        await interaction.reply({ content: 'أنت لست ضمن هذه الجولة.', ephemeral: true });
        return true;
      }
      const meta = MAFIA_ROLE_META[role];
      await interaction.reply({
        content: `${meta.emoji} دورك السري هو: **${meta.name}**\n${meta.desc}`,
        ephemeral: true,
      });
      return true;
    }

    if (sub === 'pick') {
      const targetId = parts[4];
      if (!state.alive.includes(interaction.user.id)) {
        await interaction.reply({ content: 'أنت خارج الجولة حالياً!', ephemeral: true });
        return true;
      }
      if (!state.alive.includes(targetId)) {
        await interaction.reply({ content: 'هذا اللاعب ليس على قيد الحياة.', ephemeral: true });
        return true;
      }
      if (state.phase === 'night') {
        const role = state.roles[interaction.user.id];
        if (role === 'mafia') {
          state.nightActions.mafiaTarget = targetId;
          updateExtraSession(row.game_code, state, 'active', '');
          await interaction.reply({ content: `🔪 تم تحديد هدف المافيا: <@${targetId}>`, ephemeral: true });
          const rendered = renderMafiaPayload(row, state);
          await interaction.message.edit({ embeds: [rendered.embed], components: rendered.components }).catch(() => {});
        } else if (role === 'doctor') {
          state.nightActions.doctorTarget = targetId;
          updateExtraSession(row.game_code, state, 'active', '');
          await interaction.reply({ content: `💉 تم حماية: <@${targetId}> هذه الليلة!`, ephemeral: true });
          const rendered = renderMafiaPayload(row, state);
          await interaction.message.edit({ embeds: [rendered.embed], components: rendered.components }).catch(() => {});
        } else if (role === 'detective') {
          state.nightActions.detectiveTarget = targetId;
          state.nightActions.detectiveChecked = true;
          updateExtraSession(row.game_code, state, 'active', '');
          const isMafia = state.roles[targetId] === 'mafia';
          await interaction.reply({
            content: `🔎 نتيجة التحقيق حول <@${targetId}>: **${isMafia ? '🔪 مافيا!' : '🟢 بريء!'}**`,
            ephemeral: true,
          });
          const rendered = renderMafiaPayload(row, state);
          await interaction.message.edit({ embeds: [rendered.embed], components: rendered.components }).catch(() => {});
        } else {
          await interaction.reply({ content: '😴 أنت مواطن، نم بهدوء وانتظر الصباح!', ephemeral: true });
        }
        return true;
      }
      if (state.phase === 'day') {
        state.votes[interaction.user.id] = targetId;
        updateExtraSession(row.game_code, state, 'active', '');
        const rendered = renderMafiaPayload(row, state);
        await interaction.update({ embeds: [rendered.embed], components: rendered.components }).catch(() => {});
        return true;
      }
    }

    if (sub === 'resolve_night' && state.phase === 'night') {
      const target = state.nightActions.mafiaTarget;
      const saved = state.nightActions.doctorTarget;
      if (target && target !== saved) {
        state.alive = state.alive.filter((id) => id !== target);
        state.lastEvent = `☀️ أشرق الصباح... للأسف تم اغتيال <@${target}> في الظلام! تناقشوا وصوّتوا لاكتشاف المافيا.`;
      } else if (target && target === saved) {
        state.lastEvent = '☀️ أشرق الصباح... حاولت المافيا الهجوم لكن الطبيب أنقذ الضحية ببراعة! 💉';
      } else {
        state.lastEvent = '☀️ أشرق الصباح بهدوء ولم يُقتل أحد! ابدأوا النقاش والتصويت.';
      }
      state.nightActions = {};
      state.votes = {};
      const w = checkMafiaWin(state);
      if (w) {
        state.phase = 'ended';
        state.winner = w;
        for (const uid of state.players) {
          const isWin = (w === 'mafia') === (state.roles[uid] === 'mafia');
          recordExtraGameResult(row.guild_id, uid, isWin ? 'win' : 'loss', isWin ? 25 : 4);
        }
        updateExtraSession(row.game_code, state, 'finished', w);
      } else {
        state.phase = 'day';
        updateExtraSession(row.game_code, state, 'active', '');
      }
      const rendered = renderMafiaPayload(row, state);
      await interaction.update({ embeds: [rendered.embed], components: rendered.components }).catch(() => {});
      return true;
    }

    if (sub === 'resolve_day' && state.phase === 'day') {
      const tally: Record<string, number> = {};
      for (const t of Object.values(state.votes)) {
        tally[t] = (tally[t] || 0) + 1;
      }
      const sorted = Object.entries(tally).sort((a, b) => b[1] - a[1]);
      if (sorted.length === 0 || (sorted.length > 1 && sorted[0][1] === sorted[1][1])) {
        state.lastEvent = '⚖️ تعادل في التصويت! لم يُستبعد أحد اليوم. يحلّ الليل الآن...';
      } else {
        const eliminated = sorted[0][0];
        state.alive = state.alive.filter((id) => id !== eliminated);
        const roleName = MAFIA_ROLE_META[state.roles[eliminated] || 'citizen'].name;
        state.lastEvent = `⚖️ قررت المدينة إعدام <@${eliminated}>... واتضح أنه كان **${roleName}**!`;
      }
      state.votes = {};
      state.round += 1;
      const w = checkMafiaWin(state);
      if (w) {
        state.phase = 'ended';
        state.winner = w;
        for (const uid of state.players) {
          const isWin = (w === 'mafia') === (state.roles[uid] === 'mafia');
          recordExtraGameResult(row.guild_id, uid, isWin ? 'win' : 'loss', isWin ? 25 : 4);
        }
        updateExtraSession(row.game_code, state, 'finished', w);
      } else {
        state.phase = 'night';
        updateExtraSession(row.game_code, state, 'active', '');
      }
      const rendered = renderMafiaPayload(row, state);
      await interaction.update({ embeds: [rendered.embed], components: rendered.components }).catch(() => {});
      return true;
    }
    return true;
  }

  // SPYFALL
  if (row.game_type === 'spyfall' && action === 'spy') {
    const state = JSON.parse(row.state_json) as SpyfallState;
    const sub = parts[3];
    if (sub === 'join' && state.phase === 'lobby') {
      if (!state.players.includes(interaction.user.id) && state.players.length < 12) {
        state.players.push(interaction.user.id);
        updateExtraSession(row.game_code, state, 'active', '');
      }
      const rendered = renderSpyfallPayload(row, state);
      await interaction.update({ embeds: [rendered.embed], components: rendered.components }).catch(() => {});
      return true;
    }
    if (sub === 'leave' && state.phase === 'lobby') {
      state.players = state.players.filter((id) => id !== interaction.user.id);
      updateExtraSession(row.game_code, state, 'active', '');
      const rendered = renderSpyfallPayload(row, state);
      await interaction.update({ embeds: [rendered.embed], components: rendered.components }).catch(() => {});
      return true;
    }
    if (sub === 'start' && state.phase === 'lobby') {
      if (interaction.user.id !== row.host_user_id) {
        await interaction.reply({ content: 'فقط المضيف يمكنه بدء الجولة.', ephemeral: true });
        return true;
      }
      if (state.players.length < 3) {
        await interaction.reply({ content: 'يلزم 3 لاعبين على الأقل.', ephemeral: true });
        return true;
      }
      const picked = SPYFALL_WORDS[crypto.randomInt(SPYFALL_WORDS.length)];
      state.category = picked.category;
      state.secretWord = picked.word;
      state.spyId = state.players[crypto.randomInt(state.players.length)];
      state.phase = 'playing';
      state.votes = {};
      updateExtraSession(row.game_code, state, 'active', '');
      const rendered = renderSpyfallPayload(row, state);
      await interaction.update({ embeds: [rendered.embed], components: rendered.components }).catch(() => {});
      return true;
    }
    if (sub === 'role') {
      if (!state.players.includes(interaction.user.id)) {
        await interaction.reply({ content: 'لست ضمن هذه الجولة.', ephemeral: true });
        return true;
      }
      if (interaction.user.id === state.spyId) {
        await interaction.reply({
          content: `🕶️ **أنت الجاسوس!**\n📂 الفئة: **${state.category}**\nتظاهر أنك تعرف الكلمة ولا تجعلهم يكشفونك!`,
          ephemeral: true,
        });
      } else {
        await interaction.reply({
          content: `🔑 الكلمة السرية هي: **${state.secretWord}**\n📂 الفئة: **${state.category}**\nحاول كشف الجاسوس بالأسئلة الذكية!`,
          ephemeral: true,
        });
      }
      return true;
    }
    if (sub === 'vote' && state.phase === 'playing') {
      if (!state.players.includes(interaction.user.id)) return true;
      state.votes[interaction.user.id] = parts[4];
      updateExtraSession(row.game_code, state, 'active', '');
      const rendered = renderSpyfallPayload(row, state);
      await interaction.update({ embeds: [rendered.embed], components: rendered.components }).catch(() => {});
      return true;
    }
    if (sub === 'reveal' && state.phase === 'playing') {
      const tally: Record<string, number> = {};
      for (const t of Object.values(state.votes)) tally[t] = (tally[t] || 0) + 1;
      const top = Object.entries(tally).sort((a, b) => b[1] - a[1])[0]?.[0];
      state.phase = 'ended';
      if (top === state.spyId) {
        state.winner = 'players';
        state.lastEvent = `أحسنتم! صوّتت الأغلبية ضد <@${top}> وكان فعلاً الجاسوس!`;
        for (const uid of state.players) {
          recordExtraGameResult(row.guild_id, uid, uid === state.spyId ? 'loss' : 'win', uid === state.spyId ? 2 : 15);
        }
      } else {
        state.winner = 'spy';
        state.lastEvent = top
          ? `للأسف! صوّتتم ضد <@${top}> وهو بريء، بينما هرب الجاسوس!`
          : 'انتهت الجولة بدون اتفاق!';
        recordExtraGameResult(row.guild_id, state.spyId, 'win', 20);
      }
      updateExtraSession(row.game_code, state, 'finished', state.winner);
      const rendered = renderSpyfallPayload({ ...row, status: 'finished' }, state);
      await interaction.update({ embeds: [rendered.embed], components: [] }).catch(() => {});
      return true;
    }
    return true;
  }

  // CONNECT 4
  if (row.game_type === 'connect4' && action === 'c4') {
    if (row.status !== 'active') {
      await interaction.reply({ content: '🏁 انتهت هذه المباراة.', ephemeral: true });
      return true;
    }
    const state = JSON.parse(row.state_json) as Connect4State;
    const expectedUser = state.turn === 1 ? row.host_user_id : row.opponent_user_id;
    if (interaction.user.id !== expectedUser) {
      await interaction.reply({ content: '⏳ ليس دورك الآن!', ephemeral: true });
      return true;
    }
    const col = Number(parts[3]);
    if (!Number.isInteger(col) || col < 0 || col >= C4_COLS || state.board[col] !== 0) {
      await interaction.reply({ content: '⚠️ هذا العمود ممتلئ!', ephemeral: true });
      return true;
    }
    dropC4Disc(state.board, col, state.turn);
    let win = checkC4Winner(state.board);
    if (!win && state.isBotOpponent) {
      const botCol = pickC4BotCol(state.board);
      if (botCol >= 0) dropC4Disc(state.board, botCol, 2);
      win = checkC4Winner(state.board);
      state.turn = 1;
    } else if (!win) {
      state.turn = state.turn === 1 ? 2 : 1;
    }

    let status: 'active' | 'finished' = 'active';
    let winnerId = '';
    if (win) {
      status = 'finished';
      if (win === 'draw') {
        winnerId = 'DRAW';
        recordExtraGameResult(row.guild_id, row.host_user_id, 'draw');
        if (!state.isBotOpponent) recordExtraGameResult(row.guild_id, row.opponent_user_id, 'draw');
      } else if (win === 1) {
        winnerId = row.host_user_id;
        recordExtraGameResult(row.guild_id, row.host_user_id, 'win', 20);
        if (!state.isBotOpponent) recordExtraGameResult(row.guild_id, row.opponent_user_id, 'loss');
      } else {
        winnerId = state.isBotOpponent ? 'BOT' : row.opponent_user_id;
        recordExtraGameResult(row.guild_id, row.host_user_id, 'loss');
        if (!state.isBotOpponent) recordExtraGameResult(row.guild_id, row.opponent_user_id, 'win', 20);
      }
    }
    updateExtraSession(row.game_code, state, status, winnerId);
    const rendered = renderConnect4Payload({ ...row, status, winner_user_id: winnerId }, state);
    await interaction.update({ embeds: [rendered.embed], components: rendered.components }).catch(() => {});
    return true;
  }

  // HANGMAN
  if (row.game_type === 'hangman') {
    const state = JSON.parse(row.state_json) as HangmanState;
    if (action === 'hm_next') {
      const item = HANGMAN_WORDS[crypto.randomInt(HANGMAN_WORDS.length)];
      const next: HangmanState = {
        word: item.word,
        hint: item.hint,
        guessed: [],
        wrongCount: 0,
        choices: pickHangmanChoices(item.word, []),
      };
      updateExtraSession(row.game_code, next, 'active', '');
      const rendered = renderHangmanPayload({ ...row, status: 'active', winner_user_id: '' }, next);
      await interaction.update({ embeds: [rendered.embed], components: rendered.components }).catch(() => {});
      return true;
    }
    if (action === 'hm' && row.status === 'active') {
      const ch = parts[3];
      if (!ch || state.guessed.includes(ch)) return true;
      state.guessed.push(ch);
      if (!state.word.includes(ch)) {
        state.wrongCount += 1;
      }
      const allFound = state.word
        .replace(/\s/g, '')
        .split('')
        .every((c) => state.guessed.includes(c));
      if (allFound) {
        state.winnerId = interaction.user.id;
        recordExtraGameResult(row.guild_id, interaction.user.id, 'win', 15);
        updateExtraSession(row.game_code, state, 'finished', interaction.user.id);
        const rendered = renderHangmanPayload({ ...row, status: 'finished', winner_user_id: interaction.user.id }, state);
        await interaction.update({ embeds: [rendered.embed], components: rendered.components }).catch(() => {});
      } else if (state.wrongCount >= 6) {
        updateExtraSession(row.game_code, state, 'finished', 'BOT');
        const rendered = renderHangmanPayload({ ...row, status: 'finished', winner_user_id: 'BOT' }, state);
        await interaction.update({ embeds: [rendered.embed], components: rendered.components }).catch(() => {});
      } else {
        state.choices = pickHangmanChoices(state.word, state.guessed);
        updateExtraSession(row.game_code, state, 'active', '');
        const rendered = renderHangmanPayload(row, state);
        await interaction.update({ embeds: [rendered.embed], components: rendered.components }).catch(() => {});
      }
      return true;
    }
  }

  // SHARED QUIZ-CHOICE GAMES (scramble, flags, math_blitz, emoji_quiz, memory_cards)
  if (
    ['scramble', 'flags', 'math_blitz', 'emoji_quiz', 'memory_cards'].includes(row.game_type)
  ) {
    const state = JSON.parse(row.state_json) as QuizChoiceState;
    if (action === 'qz_next') {
      const next =
        state.kind === 'scramble'
          ? buildScrambleState()
          : state.kind === 'flags'
            ? buildFlagsState()
            : state.kind === 'math_blitz'
              ? buildMathBlitzState()
              : state.kind === 'emoji_quiz'
                ? buildEmojiQuizState()
                : buildMemoryCardsState();
      updateExtraSession(row.game_code, next, 'active', '');
      const rendered = renderQuizChoicePayload({ ...row, status: 'active', winner_user_id: '' }, next);
      await interaction.update({ embeds: [rendered.embed], components: rendered.components }).catch(() => {});
      return true;
    }
    if (action === 'qz' && row.status === 'active') {
      const picked = Number(parts[3]);
      if (picked === state.correctIndex) {
        state.winnerId = interaction.user.id;
        recordExtraGameResult(row.guild_id, interaction.user.id, 'win', state.points);
        updateExtraSession(row.game_code, state, 'finished', interaction.user.id);
        const rendered = renderQuizChoicePayload({ ...row, status: 'finished', winner_user_id: interaction.user.id }, state);
        await interaction.update({ embeds: [rendered.embed], components: rendered.components }).catch(() => {});
      } else {
        await interaction.reply({ content: '❌ إجابة خاطئة! حاول مرة أخرى أو دع غيرك يجيب.', ephemeral: true });
      }
      return true;
    }
  }

  // BLACKJACK
  if (row.game_type === 'blackjack' && action === 'bj') {
    const sub = parts[3];
    if (sub === 'restart') {
      const deck = createDeck();
      const player = [deck.pop()!, deck.pop()!];
      const dealer = [deck.pop()!, deck.pop()!];
      const next: BlackjackState = { deck, player, dealer };
      updateExtraSession(row.game_code, next, 'active', '');
      const rendered = renderBlackjackPayload({ ...row, status: 'active', winner_user_id: '' }, next);
      await interaction.update({ embeds: [rendered.embed], components: rendered.components }).catch(() => {});
      return true;
    }
    if (interaction.user.id !== row.host_user_id) {
      await interaction.reply({ content: 'هذه الطاولة مخصصة للاعب الذي بدأها.', ephemeral: true });
      return true;
    }
    if (row.status !== 'active') return true;
    const state = JSON.parse(row.state_json) as BlackjackState;
    if (sub === 'hit') {
      state.player.push(state.deck.pop() || { suit: '♠️', rank: '5', val: 5 });
      if (handValue(state.player) > 21) {
        state.result = '💥 **تجاوزت 21! خسرت الجولة.**';
        recordExtraGameResult(row.guild_id, row.host_user_id, 'loss');
        updateExtraSession(row.game_code, state, 'finished', 'BOT');
        const rendered = renderBlackjackPayload({ ...row, status: 'finished', winner_user_id: 'BOT' }, state);
        await interaction.update({ embeds: [rendered.embed], components: rendered.components }).catch(() => {});
      } else {
        updateExtraSession(row.game_code, state, 'active', '');
        const rendered = renderBlackjackPayload(row, state);
        await interaction.update({ embeds: [rendered.embed], components: rendered.components }).catch(() => {});
      }
      return true;
    }
    if (sub === 'stand') {
      while (handValue(state.dealer) < 17) {
        state.dealer.push(state.deck.pop() || { suit: '♥️', rank: '4', val: 4 });
      }
      const pVal = handValue(state.player);
      const dVal = handValue(state.dealer);
      let winner = 'DRAW';
      if (dVal > 21 || pVal > dVal) {
        winner = row.host_user_id;
        state.result = `🏆 **فزت على تيرو! (${pVal} مقابل ${dVal}) (+15 نقطة)**`;
        recordExtraGameResult(row.guild_id, row.host_user_id, 'win', 15);
      } else if (dVal > pVal) {
        winner = 'BOT';
        state.result = `🤖 **فاز تيرو! (${dVal} مقابل ${pVal})**`;
        recordExtraGameResult(row.guild_id, row.host_user_id, 'loss');
      } else {
        state.result = `🤝 **تعادل! (${pVal} مقابل ${dVal}) (+5 نقاط)**`;
        recordExtraGameResult(row.guild_id, row.host_user_id, 'draw', 5);
      }
      updateExtraSession(row.game_code, state, 'finished', winner);
      const rendered = renderBlackjackPayload({ ...row, status: 'finished', winner_user_id: winner }, state);
      await interaction.update({ embeds: [rendered.embed], components: rendered.components }).catch(() => {});
      return true;
    }
  }

  return false;
}
