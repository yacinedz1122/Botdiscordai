import { db } from './db.ts';

export interface UserPersonaProfile {
  userId: string;
  preferredName: string | null;
  styleNotes: string;
  personalityTraits: string;
  samplePhrases: string[];
  longTermFacts: string[];
  interactionsCount: number;
  firstSeenAt: string;
  lastSeenAt: string;
  updatedAt: string;
}

export interface UserRoutineRow {
  id: number;
  owner_user_id: string;
  scope_id: string;
  routine_name: string;
  instructions: string;
  created_at: string;
  updated_at: string;
}

const LATIN_TO_ARABIC_NAMES: Record<string, string> = {
  ahmed: 'أحمد',
  ahmad: 'أحمد',
  mohamed: 'محمد',
  mohammed: 'محمد',
  muhammad: 'محمد',
  mohammad: 'محمد',
  youssef: 'يوسف',
  yousef: 'يوسف',
  yusuf: 'يوسف',
  ali: 'علي',
  omar: 'عمر',
  umer: 'عمر',
  khaled: 'خالد',
  khalid: 'خالد',
  sami: 'سامي',
  yassin: 'ياسين',
  yacine: 'ياسين',
  yassine: 'ياسين',
  karim: 'كريم',
  kareem: 'كريم',
  amine: 'أمين',
  amin: 'أمين',
  riad: 'رياض',
  riyad: 'رياض',
  nabil: 'نبيل',
  tariq: 'طارق',
  tarek: 'طارق',
  hamza: 'حمزة',
  adam: 'آدم',
  rayan: 'ريان',
  sofiane: 'سفيان',
  sufyan: 'سفيان',
  bilal: 'بلال',
  anis: 'أنيس',
  ilyes: 'إلياس',
  ilyas: 'إلياس',
  elias: 'إلياس',
  mehdi: 'مهدي',
  mahdi: 'مهدي',
  salim: 'سليم',
  saleem: 'سليم',
  walid: 'وليد',
  waleed: 'وليد',
  faisal: 'فيصل',
  faysal: 'فيصل',
  saad: 'سعد',
  anas: 'أنس',
  zayd: 'زيد',
  zaid: 'زيد',
  zack: 'زكريا',
  zakaria: 'زكريا',
  abdelrahman: 'عبدالرحمن',
  abdulrahman: 'عبدالرحمن',
  abdullah: 'عبدالله',
  ibrahim: 'إبراهيم',
  ismail: 'إسماعيل',
  mustafa: 'مصطفى',
  mostafa: 'مصطفى',
  hassan: 'حسن',
  hasan: 'حسن',
  hussein: 'حسين',
  hussain: 'حسين',
  oussama: 'أسامة',
  osama: 'أسامة',
  ayoub: 'أيوب',
  ayman: 'أيمن',
  adnan: 'عدنان',
  amir: 'أمير',
  ameer: 'أمير',
  badr: 'بدر',
  fahd: 'فهد',
  fahad: 'فهد',
  majed: 'ماجد',
  nasser: 'ناصر',
  nawaf: 'نواف',
  rami: 'رامي',
  rashid: 'راشد',
  saeed: 'سعيد',
  said: 'سعيد',
  salman: 'سلمان',
  sultan: 'سلطان',
  tamer: 'تامر',
  turki: 'تركي',
  yahya: 'يحيى',
  yazid: 'يزيد',
  younis: 'يونس',
  younes: 'يونس',
  sara: 'سارة',
  sarah: 'سارة',
  lina: 'لينا',
  maryam: 'مريم',
  mariam: 'مريم',
  fatima: 'فاطمة',
  nour: 'نور',
  noor: 'نور',
  amira: 'أميرة',
  yasmine: 'ياسمين',
  yasmin: 'ياسمين',
  aya: 'آية',
  imane: 'إيمان',
  iman: 'إيمان',
  salma: 'سلمى',
  reem: 'ريم',
  hana: 'هناء',
  meriem: 'مريم',
  khadija: 'خديجة',
  aicha: 'عائشة',
  aisha: 'عائشة',
  malak: 'ملاك',
  farah: 'فرح',
};

export function inferArabicDisplayName(username?: string | null, globalName?: string | null): string | null {
  const candidates = [globalName, username].filter((x): x is string => Boolean(x && x.trim()));
  for (const raw of candidates) {
    const clean = raw.trim();
    // Already contains Arabic letters — use directly!
    if (/[\u0600-\u06FF]/.test(clean)) {
      return clean.slice(0, 30);
    }
    // Extract first alphabetic token (e.g. "ahmed_dz99" -> "ahmed")
    const tokens = clean.toLowerCase().split(/[^a-z]+/).filter(Boolean);
    for (const tok of tokens) {
      if (LATIN_TO_ARABIC_NAMES[tok]) return LATIN_TO_ARABIC_NAMES[tok];
      // Prefix check for things like "ahmedx" / "ahmeddz"
      for (const [latin, ar] of Object.entries(LATIN_TO_ARABIC_NAMES)) {
        if (latin.length >= 4 && tok.startsWith(latin)) return ar;
      }
    }
  }
  return null;
}

function safeParseArray(json: string | null | undefined): string[] {
  if (!json) return [];
  try {
    const parsed = JSON.parse(json);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string' && Boolean(v.trim())) : [];
  } catch {
    return [];
  }
}

export function getOrCreateUserPersona(
  userId: string,
  username?: string | null,
  globalName?: string | null
): UserPersonaProfile {
  const now = new Date().toISOString();
  const row = db
    .prepare('SELECT * FROM discord_user_profiles WHERE user_id = ?')
    .get(userId) as
    | {
        user_id: string;
        preferred_name: string | null;
        style_notes: string;
        personality_traits: string;
        sample_phrases_json: string;
        long_term_facts_json: string;
        interactions_count: number;
        first_seen_at: string;
        last_seen_at: string;
        updated_at: string;
      }
    | undefined;

  if (!row) {
    const inferred = inferArabicDisplayName(username, globalName);
    db.prepare(
      `INSERT INTO discord_user_profiles
       (user_id, preferred_name, style_notes, personality_traits, sample_phrases_json, long_term_facts_json, interactions_count, first_seen_at, last_seen_at, updated_at)
       VALUES (?, ?, '', '', '[]', '[]', 0, ?, ?, ?)`
    ).run(userId, inferred, now, now, now);

    return {
      userId,
      preferredName: inferred,
      styleNotes: '',
      personalityTraits: '',
      samplePhrases: [],
      longTermFacts: [],
      interactionsCount: 0,
      firstSeenAt: now,
      lastSeenAt: now,
      updatedAt: now,
    };
  }

  let preferredName = row.preferred_name;
  if (!preferredName) {
    const inferred = inferArabicDisplayName(username, globalName);
    if (inferred) {
      preferredName = inferred;
      db.prepare('UPDATE discord_user_profiles SET preferred_name = ?, updated_at = ? WHERE user_id = ?').run(
        inferred,
        now,
        userId
      );
    }
  }

  return {
    userId: row.user_id,
    preferredName,
    styleNotes: row.style_notes || '',
    personalityTraits: row.personality_traits || '',
    samplePhrases: safeParseArray(row.sample_phrases_json),
    longTermFacts: safeParseArray(row.long_term_facts_json),
    interactionsCount: row.interactions_count || 0,
    firstSeenAt: row.first_seen_at,
    lastSeenAt: row.last_seen_at,
    updatedAt: row.updated_at,
  };
}

export function updateUserPersona(
  userId: string,
  patch: {
    preferredName?: string;
    styleNotes?: string;
    personalityTraits?: string;
    addFact?: string;
    addPhrase?: string;
  }
): UserPersonaProfile {
  const current = getOrCreateUserPersona(userId);
  const now = new Date().toISOString();

  const preferredName =
    typeof patch.preferredName === 'string' && patch.preferredName.trim()
      ? patch.preferredName.trim().slice(0, 40)
      : current.preferredName;

  const styleNotes =
    typeof patch.styleNotes === 'string' && patch.styleNotes.trim()
      ? patch.styleNotes.trim().slice(0, 400)
      : current.styleNotes;

  const personalityTraits =
    typeof patch.personalityTraits === 'string' && patch.personalityTraits.trim()
      ? patch.personalityTraits.trim().slice(0, 400)
      : current.personalityTraits;

  const facts = [...current.longTermFacts];
  if (typeof patch.addFact === 'string' && patch.addFact.trim()) {
    const f = patch.addFact.trim().slice(0, 260);
    if (!facts.some((existing) => existing.toLowerCase() === f.toLowerCase())) {
      facts.push(f);
    }
  }
  const trimmedFacts = facts.slice(-80); // retain up to 80 permanent facts

  const phrases = [...current.samplePhrases];
  if (typeof patch.addPhrase === 'string' && patch.addPhrase.trim()) {
    const p = patch.addPhrase.trim().slice(0, 80);
    if (!phrases.includes(p)) {
      phrases.push(p);
    }
  }
  const trimmedPhrases = phrases.slice(-12);

  db.prepare(
    `UPDATE discord_user_profiles
     SET preferred_name = ?, style_notes = ?, personality_traits = ?,
         sample_phrases_json = ?, long_term_facts_json = ?, updated_at = ?
     WHERE user_id = ?`
  ).run(
    preferredName,
    styleNotes,
    personalityTraits,
    JSON.stringify(trimmedPhrases),
    JSON.stringify(trimmedFacts),
    now,
    userId
  );

  return getOrCreateUserPersona(userId);
}

/**
 * Automatically capture dialect/style hints, explicit self-introductions & likes/dislikes after each turn
 * with zero extra LLM latency.
 */
export function observeUserMessageForPersona(
  userId: string,
  messageText: string,
  username?: string | null,
  globalName?: string | null,
  options?: { skipInteractionIncrement?: boolean }
): void {
  const t = messageText.trim();
  if (!t) return;
  const current = getOrCreateUserPersona(userId, username, globalName);
  const now = new Date().toISOString();

  let newName: string | undefined;
  const nameMatch = t.match(/(?:اسمي|ناديني|سميني|قول\s*لي|قولي|my\s+name\s+is|call\s+me)\s+([\u0600-\u06FFa-zA-Z]{2,20})/i);
  if (nameMatch?.[1]) {
    const candidate = nameMatch[1].trim();
    newName = inferArabicDisplayName(candidate, candidate) || candidate;
  }

  let styleHint = current.styleNotes;
  const dialectSignals: Array<[RegExp, string]> = [
    [/(وش|واش|بزاف|تاعي|ديالي|حنا|درك|كاين|ماكانش|خويا|صاحبي)/i, 'لهجة جزائرية/مغاربية عفوية'],
    [/(ابشر|أبشر|هلا|وش\s*علومك|يبغى|ابي|ابغى|مره|زين|تكفى)/i, 'لهجة خليجية/سعودية ودودة'],
    [/(ازيك|عايز|بتاع|كده|اوي|جامد|يا\s*باشا|يا\s*اسطى)/i, 'لهجة مصرية خفيفة الظل'],
    [/(please|could you|kindly|لو\s*سمحت|من\s*فضلك|شكراً\s*جزيلاً)/i, 'أسلوب مهذب ومحترم'],
  ];
  const matchedDialects = dialectSignals.filter(([rx]) => rx.test(t)).map(([, label]) => label);
  if (matchedDialects.length > 0 && !styleHint.includes(matchedDialects[0])) {
    styleHint = [styleHint, matchedDialects[0]].filter(Boolean).join('، ').slice(0, 380);
  }

  const autoFacts: string[] = [];
  const fromMatch = t.match(/(?:أنا\s*من|انا\s*من|أعيش\s*في|ساكن\s*في|i['’]?m\s+from)\s+([\u0600-\u06FFa-zA-Z\s]{2,40})/i);
  if (fromMatch?.[1]) autoFacts.push(`من ${fromMatch[1].trim().replace(/[.,!؟]+$/, '')}`);

  const cleanPreferencePhrase = (rawVal: string): string =>
    rawVal
      .replace(/(?:احفظ(?:ها|هم)?|تذكر(?:ها|هم)?|سجل(?:ها|هم)?|لا\s*تنسى|وانت\s*(?:وش|شو)\s*تحب|وش\s*رايك).*$/i, '')
      .replace(/[.,!؟]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();

  const isCommandVerbStart = /^(?:أن\s+|ان\s+)?(?:تقول|تسوي|تروح|تجيب|تكتب|ترد|تعطي|تغير|تفتح|تغلق|تشغل|تطفي|تبني)/i;

  const likesMatches = t.matchAll(
    /(?:^|[\s،,.!؟])(?:أنا\s*|انا\s*)?(?:أحب|احب|بحب|أعشق|اعشق|أفضل|افضل|مفضل[ةي]?\s*(?:عندي|لي)?|أكثر\s*شي\s*أحبه|اكثر\s*شي\s*احبه|هوايت[يي]\s*(?:هي)?|أستمتع\s*ب|استمتع\s*ب|الأكل[ةه]\s*المفضل[ةه]\s*(?:عندي|لي)?|لعبت[يي]\s*المفضل[ةه]|أنمي[يي]?\s*المفضل|فريقي\s*المفضل|لوني\s*المفضل|i\s+love|i\s+really\s+like|i\s+like|my\s+favorite(?:\s+\w+)?\s+is)\s+([^\n.!؟]{2,220})/gi
  );
  for (const m of likesMatches) {
    if (!m[1]) continue;
    const val = cleanPreferencePhrase(m[1]);
    if (val.length >= 2 && val.length <= 220 && !isCommandVerbStart.test(val) && !/^(?:أقول|اقول|اسأل|أسأل)\b/.test(val)) {
      autoFacts.push(`يحب ${val}`);
    }
  }

  const dislikesMatches = t.matchAll(
    /(?:^|[\s،,.!؟])(?:أنا\s*|انا\s*)?(?:ما\s*أحب|ما\s*احب|مااحب|ما\s*أطيق|ما\s*اطيق|أكره|اكره|ما\s*أفضل|ما\s*افضل|i\s+hate|i\s+dislike|i\s+don'?t\s+like)\s+([^\n.!؟]{2,180})/gi
  );
  for (const m of dislikesMatches) {
    if (!m[1]) continue;
    const val = cleanPreferencePhrase(m[1]);
    if (val.length >= 2 && val.length <= 180 && !isCommandVerbStart.test(val)) {
      autoFacts.push(`ما يحب ${val}`);
    }
  }

  const mergedFacts = [...current.longTermFacts];
  for (const af of autoFacts) {
    if (!mergedFacts.some((e) => e.toLowerCase() === af.toLowerCase())) {
      mergedFacts.push(af);
    }
  }

  const incrementSql = options?.skipInteractionIncrement ? '' : 'interactions_count = interactions_count + 1, ';
  db.prepare(
    `UPDATE discord_user_profiles
     SET preferred_name = ?, style_notes = ?, long_term_facts_json = ?,
         ${incrementSql}last_seen_at = ?, updated_at = ?
     WHERE user_id = ?`
  ).run(
    newName || current.preferredName,
    styleHint,
    JSON.stringify(mergedFacts.slice(-80)),
    now,
    now,
    userId
  );
}

export function formatUserPersonaPrompt(persona: UserPersonaProfile): string {
  const lines: string[] = ['CallerPersona (adapt your tone, dialect & address naturally):'];
  if (persona.preferredName) {
    lines.push(`- Address this user as: "${persona.preferredName}" (in Arabic — DO NOT call them by their numeric ID or raw username!)`);
  }
  if (persona.styleNotes) lines.push(`- Speech style / dialect: ${persona.styleNotes}`);
  if (persona.personalityTraits) lines.push(`- How to treat them / vibe: ${persona.personalityTraits}`);
  if (persona.longTermFacts.length > 0) {
    lines.push(`- Long-term facts remembered about them: ${persona.longTermFacts.join(' | ')}`);
  }
  if (persona.interactionsCount > 1) {
    lines.push(`- Known since: ${persona.firstSeenAt.split('T')[0]} (${persona.interactionsCount} conversations)`);
  }
  return lines.join('\n');
}

// ==========================================
// PERSISTENT LONG-TERM CONVERSATION LOG
// ==========================================

export function saveConversationTurnToDb(
  scopeId: string,
  userId: string,
  userText: string,
  botText: string
): void {
  try {
    const now = new Date().toISOString();
    const stmt = db.prepare(
      `INSERT INTO discord_long_term_log (scope_id, user_id, role, content, created_at)
       VALUES (?, ?, ?, ?, ?)`
    );
    stmt.run(scopeId, userId, 'user', userText.slice(0, 600), now);
    stmt.run(scopeId, userId, 'bot', botText.slice(0, 600), now);
    // Keep long-term log lean and indexed cleanly (trim beyond 6,000 rows occasionally)
    if (Math.random() < 0.05) {
      db.prepare(
        `DELETE FROM discord_long_term_log
         WHERE id < (SELECT COALESCE(MAX(id), 0) - 6000 FROM discord_long_term_log)`
      ).run();
    }
  } catch (err) {
    console.warn('[Persona DB] saveConversationTurnToDb skipped:', err instanceof Error ? err.message : err);
  }
}

export function getRecentConversationFromDb(
  scopeId: string,
  userId: string,
  limit = 8
): Array<{ role: string; content: string; created_at: string }> {
  try {
    const rows = db
      .prepare(
        `SELECT role, content, created_at FROM discord_long_term_log
         WHERE scope_id = ? AND user_id = ?
         ORDER BY id DESC LIMIT ?`
      )
      .all(scopeId, userId, limit) as Array<{ role: string; content: string; created_at: string }>;
    return rows.reverse();
  } catch (err) {
    console.warn('[Persona DB] getRecentConversationFromDb skipped:', err instanceof Error ? err.message : err);
    return [];
  }
}

export function searchLongTermLog(
  scopeId: string,
  userId: string,
  keyword: string,
  limit = 10
): Array<{ role: string; content: string; created_at: string }> {
  try {
    const like = `%${keyword.trim()}%`;
    return db
      .prepare(
        `SELECT role, content, created_at FROM discord_long_term_log
         WHERE scope_id = ? AND user_id = ? AND content LIKE ?
         ORDER BY id DESC LIMIT ?`
      )
      .all(scopeId, userId, like, limit) as Array<{ role: string; content: string; created_at: string }>;
  } catch (err) {
    console.warn('[Persona DB] searchLongTermLog skipped:', err instanceof Error ? err.message : err);
    return [];
  }
}

// ==========================================
// REUSABLE PERSONAL ROUTINES ("DO TASKS FOR ME")
// ==========================================

export function saveUserRoutine(
  ownerUserId: string,
  scopeId: string,
  routineName: string,
  instructions: string
): UserRoutineRow {
  const now = new Date().toISOString();
  const cleanName = routineName.trim().slice(0, 60);
  const existing = db
    .prepare(
      `SELECT id FROM discord_user_routines
       WHERE owner_user_id = ? AND scope_id = ? AND LOWER(routine_name) = LOWER(?) LIMIT 1`
    )
    .get(ownerUserId, scopeId, cleanName) as { id: number } | undefined;

  if (existing) {
    db.prepare(
      'UPDATE discord_user_routines SET instructions = ?, updated_at = ? WHERE id = ?'
    ).run(instructions.trim().slice(0, 1200), now, existing.id);
    return db
      .prepare('SELECT * FROM discord_user_routines WHERE id = ?')
      .get(existing.id) as UserRoutineRow;
  }

  const info = db
    .prepare(
      `INSERT INTO discord_user_routines (owner_user_id, scope_id, routine_name, instructions, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(ownerUserId, scopeId, cleanName, instructions.trim().slice(0, 1200), now, now);

  return db
    .prepare('SELECT * FROM discord_user_routines WHERE id = ?')
    .get(Number(info.lastInsertRowid)) as UserRoutineRow;
}

export function listUserRoutines(ownerUserId: string, scopeId: string): UserRoutineRow[] {
  return db
    .prepare(
      `SELECT * FROM discord_user_routines
       WHERE owner_user_id = ? AND scope_id = ?
       ORDER BY updated_at DESC LIMIT 20`
    )
    .all(ownerUserId, scopeId) as UserRoutineRow[];
}

export function findUserRoutine(
  ownerUserId: string,
  scopeId: string,
  query: string
): UserRoutineRow | null {
  const q = query.trim().toLowerCase();
  const all = listUserRoutines(ownerUserId, scopeId);
  return (
    all.find((r) => r.routine_name.toLowerCase() === q) ??
    all.find((r) => r.routine_name.toLowerCase().includes(q)) ??
    null
  );
}

export function removeUserPersonaFact(userId: string, factTextOrIndex: string): UserPersonaProfile {
  const current = getOrCreateUserPersona(userId);
  const target = factTextOrIndex.trim();
  const idx = Number(target);
  let nextFacts: string[];
  if (Number.isInteger(idx) && idx >= 0 && idx < current.longTermFacts.length && /^\d+$/.test(target)) {
    nextFacts = current.longTermFacts.filter((_, i) => i !== idx);
  } else {
    nextFacts = current.longTermFacts.filter(
      (f) => f.toLowerCase() !== target.toLowerCase() && !f.toLowerCase().includes(target.toLowerCase())
    );
  }
  db.prepare(
    'UPDATE discord_user_profiles SET long_term_facts_json = ?, updated_at = ? WHERE user_id = ?'
  ).run(JSON.stringify(nextFacts), new Date().toISOString(), userId);
  return getOrCreateUserPersona(userId);
}

export function clearUserPersonaFacts(userId: string): UserPersonaProfile {
  db.prepare(
    "UPDATE discord_user_profiles SET long_term_facts_json = '[]', updated_at = ? WHERE user_id = ?"
  ).run(new Date().toISOString(), userId);
  return getOrCreateUserPersona(userId);
}

export function getRecentGlobalConversationFromDb(
  userId: string,
  limit = 10
): Array<{ scope_id: string; role: string; content: string; created_at: string }> {
  try {
    const rows = db
      .prepare(
        `SELECT scope_id, role, content, created_at FROM discord_long_term_log
         WHERE user_id = ?
         ORDER BY id DESC LIMIT ?`
      )
      .all(userId, limit) as Array<{ scope_id: string; role: string; content: string; created_at: string }>;
    return rows.reverse();
  } catch (err) {
    console.warn('[Persona DB] getRecentGlobalConversationFromDb skipped:', err instanceof Error ? err.message : err);
    return [];
  }
}

export function searchGlobalLongTermLog(
  userId: string,
  keyword: string,
  limit = 12
): Array<{ scope_id: string; role: string; content: string; created_at: string }> {
  try {
    const like = `%${keyword.trim()}%`;
    return db
      .prepare(
        `SELECT scope_id, role, content, created_at FROM discord_long_term_log
         WHERE user_id = ? AND content LIKE ?
         ORDER BY id DESC LIMIT ?`
      )
      .all(userId, like, limit) as Array<{ scope_id: string; role: string; content: string; created_at: string }>;
  } catch (err) {
    console.warn('[Persona DB] searchGlobalLongTermLog skipped:', err instanceof Error ? err.message : err);
    return [];
  }
}

export function listUserRoutinesGlobal(ownerUserId: string): UserRoutineRow[] {
  return db
    .prepare(
      `SELECT * FROM discord_user_routines
       WHERE owner_user_id = ?
       ORDER BY updated_at DESC LIMIT 30`
    )
    .all(ownerUserId) as UserRoutineRow[];
}

export function deleteUserRoutineByIdOnly(ownerUserId: string, id: number): boolean {
  const res = db
    .prepare('DELETE FROM discord_user_routines WHERE id = ? AND owner_user_id = ?')
    .run(id, ownerUserId);
  return res.changes > 0;
}

export function deleteUserRoutine(ownerUserId: string, scopeId: string, nameOrId: string): boolean {
  const num = Number(nameOrId);
  if (Number.isFinite(num) && num > 0) {
    const res = db
      .prepare('DELETE FROM discord_user_routines WHERE id = ? AND owner_user_id = ? AND scope_id = ?')
      .run(num, ownerUserId, scopeId);
    return res.changes > 0;
  }
  const found = findUserRoutine(ownerUserId, scopeId, nameOrId);
  if (!found) return false;
  const res = db.prepare('DELETE FROM discord_user_routines WHERE id = ?').run(found.id);
  return res.changes > 0;
}

