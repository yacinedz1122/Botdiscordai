import { EmbedBuilder, type Client } from 'discord.js';
import type { Express, Request, Response } from 'express';
import { db } from './db.ts';
import { runUnifiedAi } from './aiCascade.ts';
import {
  buildDownloadableArtifact,
  createForgedProjectRecord,
  editForgedGameOrFile,
  findTargetForgedProject,
  generateForgeId,
  getForgedProjectById,
  isWebPlayableProject,
  type ForgedProject,
} from './discordForge.ts';

db.exec(`
  CREATE TABLE IF NOT EXISTS discord_forge_github_links (
    project_id TEXT PRIMARY KEY,
    repo_owner TEXT NOT NULL,
    repo_name TEXT NOT NULL,
    repo_url TEXT NOT NULL,
    branch TEXT NOT NULL DEFAULT 'main',
    last_commit_sha TEXT NOT NULL DEFAULT '',
    last_commit_message TEXT NOT NULL DEFAULT '',
    auto_sync INTEGER NOT NULL DEFAULT 1,
    notify_guild_id TEXT NOT NULL DEFAULT '',
    notify_channel_id TEXT NOT NULL DEFAULT '',
    notify_user_id TEXT NOT NULL DEFAULT '',
    extra_instructions TEXT NOT NULL DEFAULT '',
    last_checked_at TEXT NOT NULL DEFAULT '',
    last_synced_at TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_forge_github_autosync
    ON discord_forge_github_links (auto_sync, last_checked_at);
`);

export interface GithubLinkRow {
  project_id: string;
  repo_owner: string;
  repo_name: string;
  repo_url: string;
  branch: string;
  last_commit_sha: string;
  last_commit_message: string;
  auto_sync: number;
  notify_guild_id: string;
  notify_channel_id: string;
  notify_user_id: string;
  extra_instructions: string;
  last_checked_at: string;
  last_synced_at: string;
  created_at: string;
}

export interface ParsedGithubRepo {
  owner: string;
  repo: string;
  branchHint?: string;
  cleanUrl: string;
}

export interface GithubRepoBundle {
  owner: string;
  repo: string;
  fullName: string;
  repoUrl: string;
  branch: string;
  description: string;
  homepage: string;
  stars: number;
  forks: number;
  openIssues: number;
  license: string;
  topics: string[];
  ownerAvatarUrl: string;
  languages: Record<string, number>;
  latestCommitSha: string;
  latestCommitMessage: string;
  latestCommitAuthor: string;
  latestCommitDate: string;
  recentCommits: Array<{ sha: string; message: string; author: string; date: string }>;
  treePaths: string[];
  readme: string;
  keyFiles: Array<{ path: string; content: string }>;
}

export function parseGithubRepoUrl(rawInput: string): ParsedGithubRepo {
  let trimmed = String(rawInput || '').trim();
  if (!trimmed) {
    throw new Error('يرجى تزويدي برابط مستودع GitHub صحيح مثل https://github.com/owner/repo');
  }

  // Allow shorthand owner/repo
  if (/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(trimmed)) {
    trimmed = `https://github.com/${trimmed}`;
  } else if (!/^https?:\/\//i.test(trimmed)) {
    trimmed = `https://${trimmed}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('رابط GitHub غير صالح.');
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 'github.com') {
    throw new Error('يدعم هذا الأمر روابط github.com فقط حالياً.');
  }

  const parts = parsed.pathname.split('/').filter(Boolean);
  if (parts.length < 2) {
    throw new Error('تأكد من أن الرابط يحتوي على اسم المالك والمستودع مثل github.com/user/repo');
  }

  const owner = parts[0].replace(/[^A-Za-z0-9_.-]/g, '');
  const repo = parts[1].replace(/\.git$/i, '').replace(/[^A-Za-z0-9_.-]/g, '');
  if (!owner || !repo) {
    throw new Error('تعذر قراءة اسم المالك أو المستودع من رابط GitHub.');
  }

  let branchHint: string | undefined;
  if ((parts[2] === 'tree' || parts[2] === 'blob') && parts[3]) {
    branchHint = decodeURIComponent(parts[3]);
  }

  return {
    owner,
    repo,
    branchHint,
    cleanUrl: `https://github.com/${owner}/${repo}`,
  };
}

function getGithubHeaders(accept = 'application/vnd.github+json'): Record<string, string> {
  const token = (process.env.GITHUB_TOKEN || '').trim();
  return {
    Accept: accept,
    'User-Agent': 'STAR-VICE-TIRO-Forge',
    ...(token && !token.startsWith('MY_') ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function fetchGithubJson<T>(url: string, accept = 'application/vnd.github+json'): Promise<T> {
  const res = await fetch(url, {
    headers: getGithubHeaders(accept),
    signal: AbortSignal.timeout(12_000),
  });
  if (res.status === 404) {
    throw new Error('المستودع أو الفرع غير موجود على GitHub (تأكد أنه عام Public).');
  }
  if (res.status === 403 || res.status === 429) {
    throw new Error('وصلت طلبات GitHub API للحد المؤقت، حاول مجدداً بعد قليل.');
  }
  if (!res.ok) {
    throw new Error(`فشل الاتصال بـ GitHub (${res.status}).`);
  }
  return (await res.json()) as T;
}

function scoreGithubFilePriority(filePath: string): number {
  const lower = filePath.toLowerCase();
  if (/^(readme(\.md)?|package\.json|requirements\.txt|pyproject\.toml|cargo\.toml|go\.mod)$/.test(lower)) {
    return 100;
  }
  if (/^(index\.html|src\/index\.html|public\/index\.html)$/.test(lower)) return 95;
  if (/^(server|app|main|index)\.(ts|tsx|js|jsx|py|go|rs)$/.test(lower)) return 90;
  if (/^src\/(app|main|index)\.(ts|tsx|js|jsx)$/.test(lower)) return 88;
  if (/^(src|app|lib|server|routes|components|pages)\/.*\.(ts|tsx|js|jsx|py|html|css|sql)$/i.test(lower)) {
    return 70 - Math.min(30, filePath.split('/').length * 5);
  }
  if (/\.(json|yaml|yml|md|sql|prisma)$/i.test(lower)) return 40;
  if (/\.(png|jpe?g|gif|webp|ico|woff2?|ttf|mp4|mp3|zip|lock|svg)$/i.test(lower)) return -100;
  if (/(^|\/)(node_modules|dist|build|\.git|coverage|vendor)\//i.test(lower)) return -100;
  return 20;
}

export async function fetchGithubRepoBundle(parsed: ParsedGithubRepo): Promise<GithubRepoBundle> {
  const repoApi = `https://api.github.com/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}`;
  const repoMeta = await fetchGithubJson<{
    name?: string;
    full_name?: string;
    html_url?: string;
    description?: string | null;
    homepage?: string | null;
    default_branch?: string;
    stargazers_count?: number;
    forks_count?: number;
    open_issues_count?: number;
    topics?: string[];
    license?: { spdx_id?: string; name?: string } | null;
    owner?: { avatar_url?: string };
  }>(repoApi);

  const branch = parsed.branchHint || repoMeta.default_branch || 'main';

  const [languagesRes, commitsRes, treeRes, readmeText] = await Promise.all([
    fetchGithubJson<Record<string, number>>(`${repoApi}/languages`).catch(() => ({})),
    fetchGithubJson<
      Array<{
        sha?: string;
        commit?: {
          message?: string;
          author?: { name?: string; date?: string };
        };
      }>
    >(`${repoApi}/commits?sha=${encodeURIComponent(branch)}&per_page=10`).catch(() => []),
    fetchGithubJson<{ tree?: Array<{ path?: string; type?: string; size?: number }> }>(
      `${repoApi}/git/trees/${encodeURIComponent(branch)}?recursive=1`
    ).catch(() => ({ tree: [] })),
    fetch(`${repoApi}/readme`, {
      headers: getGithubHeaders('application/vnd.github.raw+json'),
      signal: AbortSignal.timeout(10_000),
    })
      .then((r) => (r.ok ? r.text() : ''))
      .catch(() => ''),
  ]);

  const commitsList = (Array.isArray(commitsRes) ? commitsRes : []).map((c) => ({
    sha: String(c.sha || '').slice(0, 40),
    message: String(c.commit?.message || '').split('\n')[0].slice(0, 200),
    author: String(c.commit?.author?.name || 'unknown'),
    date: String(c.commit?.author?.date || ''),
  }));

  const allBlobs = (Array.isArray(treeRes.tree) ? treeRes.tree : []).filter(
    (item) => item.type === 'blob' && typeof item.path === 'string'
  );
  const treePaths = allBlobs.slice(0, 250).map((b) => String(b.path));

  const rankedFiles = allBlobs
    .map((b) => ({
      path: String(b.path),
      size: Number(b.size) || 0,
      score: scoreGithubFilePriority(String(b.path)),
    }))
    .filter((f) => f.score > 0 && f.size > 0 && f.size <= 45_000)
    .sort((a, b) => b.score - a.score)
    .slice(0, 10);

  const keyFiles: Array<{ path: string; content: string }> = [];
  let totalBytes = 0;

  await Promise.all(
    rankedFiles.map(async (f) => {
      if (totalBytes >= 90_000) return;
      const rawUrl = `https://raw.githubusercontent.com/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}/${encodeURIComponent(branch)}/${f.path
        .split('/')
        .map(encodeURIComponent)
        .join('/')}`;
      try {
        const resp = await fetch(rawUrl, {
          headers: { 'User-Agent': 'STAR-VICE-TIRO-Forge' },
          signal: AbortSignal.timeout(8000),
        });
        if (!resp.ok) return;
        const text = await resp.text();
        if (!text || totalBytes + text.length > 100_000) return;
        totalBytes += text.length;
        keyFiles.push({ path: f.path, content: text.slice(0, 28_000) });
      } catch {
        // skip
      }
    })
  );

  const headCommit = commitsList[0];

  return {
    owner: parsed.owner,
    repo: parsed.repo,
    fullName: repoMeta.full_name || `${parsed.owner}/${parsed.repo}`,
    repoUrl: repoMeta.html_url || parsed.cleanUrl,
    branch,
    description: repoMeta.description || '',
    homepage: repoMeta.homepage || '',
    stars: Number(repoMeta.stargazers_count) || 0,
    forks: Number(repoMeta.forks_count) || 0,
    openIssues: Number(repoMeta.open_issues_count) || 0,
    license: repoMeta.license?.spdx_id || repoMeta.license?.name || 'Unspecified',
    topics: Array.isArray(repoMeta.topics) ? repoMeta.topics.slice(0, 12) : [],
    ownerAvatarUrl: repoMeta.owner?.avatar_url || '',
    languages: languagesRes || {},
    latestCommitSha: headCommit?.sha || '',
    latestCommitMessage: headCommit?.message || '',
    latestCommitAuthor: headCommit?.author || '',
    latestCommitDate: headCommit?.date || '',
    recentCommits: commitsList,
    treePaths,
    readme: readmeText.slice(0, 16_000),
    keyFiles,
  };
}

export function getGithubLinkByProjectId(projectId: string): GithubLinkRow | null {
  return (
    (db
      .prepare('SELECT * FROM discord_forge_github_links WHERE project_id = ?')
      .get(projectId) as GithubLinkRow | undefined) ?? null
  );
}

export function setGithubLinkAutoSync(params: {
  projectQuery?: string;
  ownerId: string;
  guildId: string;
  channelId: string;
  autoSync: boolean;
}): { ok: boolean; link?: GithubLinkRow; project?: ForgedProject; error?: string } {
  const proj = findTargetForgedProject({
    query: params.projectQuery,
    ownerId: params.ownerId,
    guildId: params.guildId,
    channelId: params.channelId,
  });
  if (!proj) {
    return { ok: false, error: 'لم أجد التطبيق المطلوب.' };
  }
  const link = getGithubLinkByProjectId(proj.id);
  if (!link) {
    return { ok: false, error: `التطبيق «${proj.title}» غير مربوط بمستودع GitHub حالياً.` };
  }
  db.prepare(
    `UPDATE discord_forge_github_links
     SET auto_sync = ?, notify_guild_id = ?, notify_channel_id = ?, notify_user_id = ?
     WHERE project_id = ?`
  ).run(
    params.autoSync ? 1 : 0,
    params.guildId || link.notify_guild_id,
    params.channelId || link.notify_channel_id,
    params.ownerId || link.notify_user_id,
    proj.id
  );
  return { ok: true, link: getGithubLinkByProjectId(proj.id)!, project: proj };
}

export async function buildAppFromGithubRepo(params: {
  repoUrl: string;
  extraInstructions?: string;
  autoSync?: boolean;
  multiFileZip?: boolean;
  guildId: string;
  channelId: string;
  ownerId: string;
  ownerUsername: string;
  appBaseUrl: string;
}): Promise<{
  ok: boolean;
  project?: ForgedProject;
  artifact?: { buffer: Buffer; filename: string; isZip: boolean };
  playUrl?: string;
  downloadUrl?: string;
  dbApiUrl?: string;
  repoBundle?: GithubRepoBundle;
  autoSync?: boolean;
  error?: string;
}> {
  let parsed: ParsedGithubRepo;
  let bundle: GithubRepoBundle;
  try {
    parsed = parseGithubRepoUrl(params.repoUrl);
    bundle = await fetchGithubRepoBundle(parsed);
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'تعذر قراءة مستودع GitHub.',
    };
  }

  const reservedId = generateForgeId('app');
  const baseUrl = params.appBaseUrl.replace(/\/+$/, '');
  const dbEndpoint = `${baseUrl}/api/app-db/${reservedId}`;
  const hostName = new URL(baseUrl).host;

  const langList = Object.entries(bundle.languages)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([lang, bytes]) => `${lang} (${bytes} bytes)`)
    .join(', ');

  const filesContext = bundle.keyFiles
    .map((f) => `=== REPO FILE: ${f.path} ===\n${f.content}\n=== END ===`)
    .join('\n\n');

  const sysPrompt = `You are TIRO Forge — an elite Full-Stack Application Architect who transforms ANY GitHub repository into a COMPLETE, live, database-connected interactive Web Application!

MISSION:
Transform the GitHub repository "${bundle.fullName}" into a genuinely functional, polished Web Application (${params.multiFileZip ? 'index.html + style.css + app.js' : 'complete self-contained index.html with inline modern CSS + ES6 JS'}) containing:
1. COMPLETE REPOSITORY INTELLIGENCE & INFO VIEW:
   - Repo title, owner, stars (${bundle.stars}), forks (${bundle.forks}), open issues (${bundle.openIssues}), license (${bundle.license}), branch (${bundle.branch}), latest commit (${bundle.latestCommitSha.slice(0, 7)} - ${bundle.latestCommitMessage}), languages breakdown, topics, full interactive file tree explorer (with embedded inspectable key file contents & formatted README overview), and live GitHub Sync status banner.
2. REAL INTERACTIVE APP FUNCTIONALITY + PERSISTENT DATABASE:
   - Do NOT just build a static card! Implement an interactive working web interface matching what this repository actually builds/does (e.g., if it's a web tool/game/dashboard/tracker/API showcase/chat/store/AI app/CLI studio, build a real working interactive workspace + controls + CRUD items/tasks/bookmarks/notes/config presets!).
   - Persist ALL app data (saved workspaces, items, tasks, user records, annotations, or custom entries) to the LIVE server database API:
     const TIRO_DB_BASE = (typeof location !== 'undefined' && location.protocol.startsWith('http') && location.host === '${hostName}' ? '' : '${baseUrl}') + '/api/app-db/${reservedId}';
     - GET \${TIRO_DB_BASE}/<collection>
     - POST \${TIRO_DB_BASE}/<collection>
     - PUT \${TIRO_DB_BASE}/<collection>/<id>
     - DELETE \${TIRO_DB_BASE}/<collection>/<id>
     - Optional Auth: POST \${TIRO_DB_BASE}/auth/register , POST \${TIRO_DB_BASE}/auth/login
   - Seed starter records only when collection count === 0.
3. ZERO placeholders, ZERO external broken links, clean Arabic/English UI (match user prompt language, bilingual where helpful).`;

  const userPrompt = [
    `GitHub Repo: ${bundle.fullName} (${bundle.repoUrl})`,
    `Branch: ${bundle.branch} | Head Commit: ${bundle.latestCommitSha.slice(0, 7)} | Author: ${bundle.latestCommitAuthor}`,
    `Description: ${bundle.description || 'N/A'}`,
    `Languages: ${langList || 'N/A'}`,
    `Topics: ${bundle.topics.join(', ') || 'None'}`,
    `Recent Commits:\n${bundle.recentCommits
      .slice(0, 6)
      .map((c) => `- ${c.sha.slice(0, 7)} (${c.author}): ${c.message}`)
      .join('\n')}`,
    `File Tree (${bundle.treePaths.length} shown):\n${bundle.treePaths.slice(0, 120).join('\n')}`,
    bundle.readme ? `README.md:\n${bundle.readme.slice(0, 8000)}` : '',
    filesContext ? `Key Source Files:\n${filesContext}` : '',
    params.extraInstructions ? `User Extra Instructions: ${params.extraInstructions}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  try {
    const aiRes = await runUnifiedAi({
      startGeminiModel: 'gemini-4-hydrogen',
      thinking_level: 'medium',
      system_instruction: sysPrompt,
      input: userPrompt,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            slug: { type: 'string' },
            entryFile: { type: 'string' },
            summary: { type: 'string' },
            controls: { type: 'string' },
            files: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  path: { type: 'string' },
                  content: { type: 'string' },
                },
                required: ['path', 'content'],
              },
            },
          },
          required: ['title', 'slug', 'entryFile', 'summary', 'files'],
        },
      },
      timeoutMs: 95_000,
    });

    let clean = (aiRes.output_text || '').trim();
    if (clean.startsWith('```')) {
      clean = clean.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
    }
    const firstBrace = clean.indexOf('{');
    const lastBrace = clean.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) clean = clean.slice(firstBrace, lastBrace + 1);
    const parsedJson = JSON.parse(clean) as {
      title?: string;
      slug?: string;
      entryFile?: string;
      summary?: string;
      controls?: string;
      files?: Array<{ path?: string; content?: string }>;
    };

    const files = (Array.isArray(parsedJson.files) ? parsedJson.files : [])
      .filter((f) => f && typeof f.path === 'string' && typeof f.content === 'string' && f.content.trim())
      .map((f) => ({ path: String(f.path), content: String(f.content) }));

    if (files.length === 0) {
      throw new Error('لم يتم توليد ملفات للتطبيق.');
    }

    const project = createForgedProjectRecord({
      id: reservedId,
      guildId: params.guildId,
      channelId: params.channelId,
      ownerId: params.ownerId,
      ownerUsername: params.ownerUsername,
      title: String(parsedJson.title || bundle.fullName),
      slug: String(parsedJson.slug || `${bundle.repo}_app`),
      kind: 'app',
      entryFile: String(parsedJson.entryFile || files[0].path),
      summary: String(parsedJson.summary || bundle.description || bundle.fullName),
      controls: String(parsedJson.controls || ''),
      files,
      changeNote: `تحويل من GitHub: ${bundle.fullName} (${bundle.latestCommitSha.slice(0, 7)})`,
    });

    const now = new Date().toISOString();
    const enableAutoSync = params.autoSync !== false;
    db.prepare(
      `INSERT OR REPLACE INTO discord_forge_github_links
        (project_id, repo_owner, repo_name, repo_url, branch, last_commit_sha, last_commit_message,
         auto_sync, notify_guild_id, notify_channel_id, notify_user_id, extra_instructions,
         last_checked_at, last_synced_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      project.id,
      bundle.owner,
      bundle.repo,
      bundle.repoUrl,
      bundle.branch,
      bundle.latestCommitSha,
      bundle.latestCommitMessage,
      enableAutoSync ? 1 : 0,
      params.guildId || 'dm',
      params.channelId || '',
      params.ownerId,
      (params.extraInstructions || '').slice(0, 500),
      now,
      now,
      now
    );

    const artifact = buildDownloadableArtifact(project, {
      forceZip: Boolean(params.multiFileZip) || project.files.length > 1,
    });

    return {
      ok: true,
      project,
      artifact,
      playUrl: isWebPlayableProject(project) ? `${baseUrl}/play/${project.id}/` : undefined,
      downloadUrl: `${baseUrl}/download/${project.id}`,
      dbApiUrl: dbEndpoint,
      repoBundle: bundle,
      autoSync: enableAutoSync,
    };
  } catch (err) {
    return {
      ok: false,
      error: `تعذر تحويل المستودع إلى تطبيق الآن: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export async function syncForgedAppFromGithub(params: {
  projectId: string;
  appBaseUrl: string;
  force?: boolean;
}): Promise<{
  ok: boolean;
  updated: boolean;
  project?: ForgedProject;
  artifact?: { buffer: Buffer; filename: string; isZip: boolean };
  playUrl?: string;
  downloadUrl?: string;
  latestSha?: string;
  commitMessage?: string;
  changedFiles?: string[];
  link?: GithubLinkRow;
  error?: string;
}> {
  const link = getGithubLinkByProjectId(params.projectId);
  if (!link) {
    return { ok: false, updated: false, error: 'هذا المشروع غير مربوط بمستودع GitHub.' };
  }
  const project = getForgedProjectById(link.project_id);
  if (!project) {
    return { ok: false, updated: false, error: 'التطبيق غير موجود في قاعدة البيانات.' };
  }

  const now = new Date().toISOString();
  const repoApi = `https://api.github.com/repos/${encodeURIComponent(link.repo_owner)}/${encodeURIComponent(link.repo_name)}`;

  let headData: {
    sha?: string;
    commit?: { message?: string; author?: { name?: string } };
  };
  try {
    headData = await fetchGithubJson(`${repoApi}/commits/${encodeURIComponent(link.branch)}`);
  } catch (err) {
    db.prepare('UPDATE discord_forge_github_links SET last_checked_at = ? WHERE project_id = ?').run(
      now,
      link.project_id
    );
    return {
      ok: false,
      updated: false,
      error: err instanceof Error ? err.message : 'تعذر فحص تحديثات GitHub.',
    };
  }

  const latestSha = String(headData.sha || '').trim();
  const commitMessage = String(headData.commit?.message || '').split('\n')[0].slice(0, 200);
  if (!latestSha) {
    db.prepare('UPDATE discord_forge_github_links SET last_checked_at = ? WHERE project_id = ?').run(
      now,
      link.project_id
    );
    return { ok: false, updated: false, error: 'تعذر قراءة آخر Commit من GitHub.' };
  }

  if (latestSha === link.last_commit_sha && !params.force) {
    db.prepare('UPDATE discord_forge_github_links SET last_checked_at = ? WHERE project_id = ?').run(
      now,
      link.project_id
    );
    return {
      ok: true,
      updated: false,
      project,
      latestSha,
      commitMessage,
      link: getGithubLinkByProjectId(link.project_id)!,
    };
  }

  // Fetch diff summary & changed files if we have an older SHA
  let changedFiles: string[] = [];
  let diffContext = '';
  if (link.last_commit_sha && link.last_commit_sha !== latestSha) {
    try {
      const cmp = await fetchGithubJson<{
        commits?: Array<{ sha?: string; commit?: { message?: string } }>;
        files?: Array<{ filename?: string; status?: string; patch?: string }>;
      }>(`${repoApi}/compare/${encodeURIComponent(link.last_commit_sha)}...${encodeURIComponent(latestSha)}`);
      const filesArr = Array.isArray(cmp.files) ? cmp.files : [];
      changedFiles = filesArr.map((f) => String(f.filename || '')).filter(Boolean).slice(0, 25);
      diffContext = filesArr
        .slice(0, 8)
        .map(
          (f) =>
            `File: ${f.filename} (${f.status})\n${String(f.patch || '').slice(0, 2500)}`
        )
        .join('\n\n');
    } catch {
      // fallback to fresh bundle
    }
  }

  const bundle = await fetchGithubRepoBundle({
    owner: link.repo_owner,
    repo: link.repo_name,
    branchHint: link.branch,
    cleanUrl: link.repo_url,
  });

  const syncInstruction = [
    `GitHub repository "${bundle.fullName}" (${link.branch}) updated to commit ${latestSha.slice(0, 7)}: "${commitMessage}".`,
    changedFiles.length > 0 ? `Changed files in GitHub: ${changedFiles.join(', ')}` : '',
    diffContext ? `Code diff patches:\n${diffContext}` : '',
    `Updated README snippet:\n${bundle.readme.slice(0, 4000)}`,
    `Latest Repo Metadata: stars=${bundle.stars}, forks=${bundle.forks}, openIssues=${bundle.openIssues}`,
    `Update the web app completely to reflect the new GitHub changes, updated commit SHA (${latestSha.slice(0, 7)}), commit timeline, and updated source explorer while keeping all /api/app-db/${project.id} database endpoints & user data working seamlessly!`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const editRes = await editForgedGameOrFile({
    editInstruction: syncInstruction,
    projectQuery: project.id,
    guildId: project.guildId,
    channelId: project.channelId,
    actorId: link.notify_user_id || project.ownerId,
    actorUsername: project.ownerUsername,
    appBaseUrl: params.appBaseUrl,
  });

  if (!editRes.ok || !editRes.project || !editRes.artifact) {
    db.prepare('UPDATE discord_forge_github_links SET last_checked_at = ? WHERE project_id = ?').run(
      now,
      link.project_id
    );
    return { ok: false, updated: false, error: editRes.error || 'تعذر تحديث التطبيق من GitHub.' };
  }

  db.prepare(
    `UPDATE discord_forge_github_links
     SET last_commit_sha = ?, last_commit_message = ?, last_checked_at = ?, last_synced_at = ?
     WHERE project_id = ?`
  ).run(latestSha, commitMessage, now, now, link.project_id);

  return {
    ok: true,
    updated: true,
    project: editRes.project,
    artifact: editRes.artifact,
    playUrl: editRes.playUrl,
    downloadUrl: editRes.downloadUrl,
    latestSha,
    commitMessage,
    changedFiles,
    link: getGithubLinkByProjectId(link.project_id)!,
  };
}

let pollingGithubSyncs = false;

export async function pollDueGithubSyncs(client: Client, appBaseUrl: string): Promise<void> {
  if (pollingGithubSyncs || !client.isReady()) return;
  pollingGithubSyncs = true;
  try {
    const staleThreshold = new Date(Date.now() - 90_000).toISOString();
    const dueLinks = db
      .prepare(
        `SELECT * FROM discord_forge_github_links
         WHERE auto_sync = 1 AND (last_checked_at = '' OR last_checked_at <= ?)
         ORDER BY last_checked_at ASC
         LIMIT 4`
      )
      .all(staleThreshold) as GithubLinkRow[];

    for (const link of dueLinks) {
      const res = await syncForgedAppFromGithub({
        projectId: link.project_id,
        appBaseUrl,
        force: false,
      });
      if (!res.ok || !res.updated || !res.project || !res.artifact) continue;

      const embed = new EmbedBuilder()
        .setColor(0x22c55e)
        .setTitle(`🔄 تم تحديث التطبيق تلقائياً من GitHub: ${res.project.title}`)
        .setDescription(
          [
            `تم رصد تحديث جديد على مستودع **${link.repo_owner}/${link.repo_name}** (\`${link.branch}\`) وتحديث التطبيق إلى النسخة **v${res.project.currentVersion}**!`,
            res.commitMessage ? `**التعديل (Commit):** ${res.commitMessage}` : '',
            res.changedFiles && res.changedFiles.length > 0
              ? `**الملفات المتأثرة:** ${res.changedFiles.slice(0, 6).map((f) => `\`${f}\``).join('، ')}`
              : '',
            res.playUrl ? `🌐 **تشغيل التطبيق مباشرة:** ${res.playUrl}` : '',
            res.downloadUrl ? `⬇️ **رابط التحميل:** ${res.downloadUrl}` : '',
          ]
            .filter(Boolean)
            .join('\n')
        )
        .setFooter({ text: `Project ID: ${res.project.id} • Commit ${res.latestSha?.slice(0, 7) || ''}` })
        .setTimestamp();

      const payload = {
        embeds: [embed],
        files: [{ attachment: res.artifact.buffer, name: res.artifact.filename }],
        allowedMentions: { parse: [] as const },
      };

      let sent = false;
      if (link.notify_channel_id) {
        try {
          const ch =
            client.channels.cache.get(link.notify_channel_id) ??
            (await client.channels.fetch(link.notify_channel_id).catch(() => null));
          if (ch && ch.isTextBased() && 'send' in ch) {
            await ch.send(payload);
            sent = true;
          }
        } catch {
          // fallback to DM
        }
      }
      if (!sent && link.notify_user_id) {
        try {
          const user = await client.users.fetch(link.notify_user_id);
          const dm = await user.createDM();
          await dm.send(payload);
        } catch {
          // ignore DM closed
        }
      }
    }
  } catch (err) {
    console.warn('[STAR VICE GitHub Sync] Poll error:', err instanceof Error ? err.message : err);
  } finally {
    pollingGithubSyncs = false;
  }
}

export function registerGithubForgeWebhookRoute(
  app: Express,
  getAppBaseUrlFn: () => string
): void {
  app.post('/api/forge/github-webhook/:projectId', async (req: Request, res: Response) => {
    const projectId = String(req.params.projectId || '').trim();
    const link = getGithubLinkByProjectId(projectId);
    if (!link) {
      res.status(404).json({ ok: false, error: 'GitHub link not found for this project.' });
      return;
    }
    const result = await syncForgedAppFromGithub({
      projectId,
      appBaseUrl: getAppBaseUrlFn(),
      force: true,
    });
    if (!result.ok) {
      res.status(500).json({ ok: false, error: result.error });
      return;
    }
    res.json({
      ok: true,
      updated: result.updated,
      version: result.project?.currentVersion,
      latestSha: result.latestSha,
      playUrl: result.playUrl,
      downloadUrl: result.downloadUrl,
    });
  });
}
