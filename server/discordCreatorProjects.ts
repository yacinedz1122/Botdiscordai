import { db } from './db.ts';

db.exec(`
  CREATE TABLE IF NOT EXISTS tiro_creator_projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_name TEXT NOT NULL UNIQUE,
    aliases TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT 'future_project',
    status TEXT NOT NULL DEFAULT 'planned',
    description TEXT NOT NULL,
    tiro_perspective TEXT NOT NULL DEFAULT '',
    priority_note TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  );
`);

export interface CreatorProjectRow {
  id: number;
  project_name: string;
  aliases: string;
  category: string;
  status: string;
  description: string;
  tiro_perspective: string;
  priority_note: string;
  updated_at: string;
}

function ensureDefaultCreatorProjectsSeeded(): void {
  const countRow = db
    .prepare('SELECT COUNT(*) AS cnt FROM tiro_creator_projects')
    .get() as { cnt: number };
  if ((countRow?.cnt || 0) > 0) return;

  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO tiro_creator_projects
     (project_name, aliases, category, status, description, tiro_perspective, priority_note, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    'Toka',
    'توكا,toka,منصة توكا,تطبيق توكا',
    'paused_project',
    'متوقف مؤقتاً — ياسين ساحب عليها حالياً بسبب تركيزه على تطوير بوت تيرو',
    'منصة تواصل اجتماعي شاملة تدمج بين إنستغرام وكل منصات التواصل الاجتماعي داخل منصة واحدة متكاملة.',
    'ياسين حالياً ساحب على منصة Toka وموقفها مؤقتاً لأنه مركز بالكامل عليّ وعلى تطويري (تيرو)، فما أتوقع إنه يكملها قريب!',
    'التركيز الحالي لياسين هو تطوير بوت تيرو؛ أما منصة Toka فهي مشروع طموح مؤجل مؤقتاً.',
    now
  );
}

ensureDefaultCreatorProjectsSeeded();

export function listCreatorProjects(): CreatorProjectRow[] {
  ensureDefaultCreatorProjectsSeeded();
  return db
    .prepare('SELECT * FROM tiro_creator_projects ORDER BY updated_at DESC, id ASC')
    .all() as CreatorProjectRow[];
}

export function upsertCreatorProject(input: {
  projectName: string;
  aliases?: string;
  category?: string;
  status?: string;
  description?: string;
  tiroPerspective?: string;
  priorityNote?: string;
}): CreatorProjectRow {
  ensureDefaultCreatorProjectsSeeded();
  const cleanName = input.projectName.trim().slice(0, 80);
  const now = new Date().toISOString();

  const existing = db
    .prepare('SELECT * FROM tiro_creator_projects WHERE LOWER(project_name) = LOWER(?) LIMIT 1')
    .get(cleanName) as CreatorProjectRow | undefined;

  if (existing) {
    const aliases = input.aliases !== undefined ? input.aliases.trim().slice(0, 200) : existing.aliases;
    const category = input.category !== undefined ? input.category.trim().slice(0, 60) : existing.category;
    const status = input.status !== undefined ? input.status.trim().slice(0, 200) : existing.status;
    const description =
      input.description !== undefined ? input.description.trim().slice(0, 600) : existing.description;
    const tiroPerspective =
      input.tiroPerspective !== undefined
        ? input.tiroPerspective.trim().slice(0, 400)
        : existing.tiro_perspective;
    const priorityNote =
      input.priorityNote !== undefined ? input.priorityNote.trim().slice(0, 300) : existing.priority_note;

    db.prepare(
      `UPDATE tiro_creator_projects
       SET aliases = ?, category = ?, status = ?, description = ?, tiro_perspective = ?, priority_note = ?, updated_at = ?
       WHERE id = ?`
    ).run(aliases, category, status, description, tiroPerspective, priorityNote, now, existing.id);

    return db
      .prepare('SELECT * FROM tiro_creator_projects WHERE id = ?')
      .get(existing.id) as CreatorProjectRow;
  }

  const res = db
    .prepare(
      `INSERT INTO tiro_creator_projects
       (project_name, aliases, category, status, description, tiro_perspective, priority_note, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      cleanName,
      (input.aliases || cleanName).trim().slice(0, 200),
      (input.category || 'future_project').trim().slice(0, 60),
      (input.status || 'مخطط مستقبلي').trim().slice(0, 200),
      (input.description || cleanName).trim().slice(0, 600),
      (input.tiroPerspective || '').trim().slice(0, 400),
      (input.priorityNote || '').trim().slice(0, 300),
      now
    );

  return db
    .prepare('SELECT * FROM tiro_creator_projects WHERE id = ?')
    .get(Number(res.lastInsertRowid)) as CreatorProjectRow;
}

export function deleteCreatorProject(nameOrId: string): boolean {
  const clean = nameOrId.trim();
  if (!clean) return false;
  const num = Number(clean);
  if (Number.isInteger(num) && num > 0 && /^\d+$/.test(clean)) {
    const res = db.prepare('DELETE FROM tiro_creator_projects WHERE id = ?').run(num);
    return res.changes > 0;
  }
  const res = db
    .prepare('DELETE FROM tiro_creator_projects WHERE LOWER(project_name) = LOWER(?)')
    .run(clean);
  return res.changes > 0;
}

export function formatCreatorProjectsContext(): string {
  const rows = listCreatorProjects();
  if (rows.length === 0) return '';
  const lines = rows.slice(0, 15).map((p) => {
    const parts = [
      `[${p.project_name}${p.aliases ? ` (${p.aliases})` : ''}]`,
      `Status="${p.status}"`,
      `Desc="${p.description}"`,
    ];
    if (p.tiro_perspective) parts.push(`TiroTake="${p.tiro_perspective}"`);
    if (p.priority_note) parts.push(`Priority="${p.priority_note}"`);
    return `- ${parts.join(' | ')}`;
  });
  return `\nCreatorFutureProjectsAndPlans (ياسين's real projects & future roadmap — speak naturally about these when asked or relevant!):\n${lines.join('\n')}`;
}
