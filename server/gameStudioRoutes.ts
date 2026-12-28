import path from 'node:path';
import type { Express, Request, Response } from 'express';
import esbuild from 'esbuild';
import { db } from './db.ts';
import {
  buildDownloadableArtifact,
  editForgedGameOrFile,
  fileVirtualToBuffer,
  getForgedProjectById,
  isWebPlayableProject,
  listForgedProjects,
  rollbackForgedProject,
  sanitizeArchiveEntryPath,
  updateForgedProjectVersion,
  type ForgeKind,
  type ForgedProject,
  type ForgeVirtualFile,
} from './discordForge.ts';
import {
  launchWebStudioGameBuild,
  listForgeJobLogs,
  listForgeJobs,
  sendExistingGameToDiscord,
} from './discordGameStudio.ts';
import {
  ENGINE_GENRE_PRESETS,
  ENGINE_TRAINING_MODULES,
  SUPPORTED_FILE_FORMATS,
  type WorldScaleTier,
} from './tiroEngine/gameEngineKnowledge.ts';
import { generateRequestedStudioAsset } from './tiroEngine/universalAssets.ts';
import { addGameLesson, deleteGameLesson, listGameLessons } from './tiroEngine/gameLearning.ts';

const ALLOWED_ASSET_TYPES = new Set([
  'obj_building',
  'obj_vehicle',
  'obj_character',
  'obj_terrain',
  'obj_palm',
  'gltf_scene',
  'glsl_ocean',
  'png_facade',
  'png_asphalt',
  'png_brick',
  'wav_pack',
  'world_manifest',
]);

const ALLOWED_SCALES = new Set<WorldScaleTier>([
  'standard',
  'gta_sa',
  'mega_open_world',
  'aaa_200gb_streaming',
]);

const MAX_INLINE_TEXT_BYTES = 250_000;
const MAX_EDIT_CONTENT_BYTES = 2_000_000;

function deriveAppBaseUrl(req: Request): string {
  const configured = (process.env.RENDER_EXTERNAL_URL || process.env.APP_URL || '').trim();
  if (configured && configured !== 'MY_APP_URL') {
    return configured.replace(/\/+$/, '');
  }
  const protoHeader = String(req.headers['x-forwarded-proto'] || req.protocol || 'http')
    .split(',')[0]
    .trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000')
    .split(',')[0]
    .trim();
  return `${protoHeader}://${host}`.replace(/\/+$/, '');
}

function getFileExt(filePath: string): string {
  const ext = path.posix.extname(filePath || '').toLowerCase();
  return ext || '';
}

function guessMimeType(ext: string): string {
  switch (ext) {
    case '.png':
      return 'image/png';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.webp':
      return 'image/webp';
    case '.svg':
      return 'image/svg+xml';
    case '.tga':
      return 'image/x-tga';
    case '.wav':
      return 'audio/wav';
    case '.mp3':
      return 'audio/mpeg';
    case '.ogg':
      return 'audio/ogg';
    case '.json':
    case '.gltf':
      return 'application/json; charset=utf-8';
    case '.js':
    case '.mjs':
      return 'text/javascript; charset=utf-8';
    case '.ts':
      return 'text/plain; charset=utf-8';
    case '.css':
      return 'text/css; charset=utf-8';
    case '.html':
    case '.htm':
      return 'text/plain; charset=utf-8'; // keep raw preview non-executable; live run uses /play/:id/
    case '.obj':
    case '.mtl':
    case '.glsl':
    case '.wgsl':
    case '.hlsl':
    case '.cs':
    case '.gd':
    case '.tscn':
    case '.godot':
    case '.py':
    case '.lua':
    case '.rs':
    case '.cpp':
    case '.hpp':
    case '.h':
    case '.c':
    case '.cfg':
    case '.yaml':
    case '.yml':
    case '.xml':
    case '.sql':
    case '.csv':
    case '.md':
    case '.txt':
    case '.bat':
    case '.sh':
      return 'text/plain; charset=utf-8';
    default:
      return 'application/octet-stream';
  }
}

function isLikelyBinaryFile(file: ForgeVirtualFile): boolean {
  if (file.encoding === 'base64') return true;
  const ext = getFileExt(file.path);
  return ['.png', '.jpg', '.jpeg', '.webp', '.wav', '.mp3', '.ogg', '.exe', '.zip', '.glb', '.tga'].includes(
    ext
  );
}

function summarizeProject(p: ForgedProject, baseUrl: string) {
  const totalBytes = p.files.reduce((acc, f) => acc + fileVirtualToBuffer(f).length, 0);
  const webPlayable = isWebPlayableProject(p);
  const formats = Array.from(new Set(p.files.map((f) => getFileExt(f.path)).filter(Boolean)));
  return {
    id: p.id,
    title: p.title,
    slug: p.slug,
    kind: p.kind,
    entryFile: p.entryFile,
    currentVersion: p.currentVersion,
    summary: p.summary,
    controls: p.controls,
    fileCount: p.files.length,
    totalBytes,
    formats,
    isWebPlayable: webPlayable,
    playUrl: webPlayable ? `${baseUrl}/play/${encodeURIComponent(p.id)}/` : null,
    downloadUrl: `${baseUrl}/download/${encodeURIComponent(p.id)}`,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

function listProjectVersionsMeta(projectId: string) {
  return db
    .prepare(
      `SELECT version, change_note, entry_file, edited_by, created_at
       FROM discord_forge_versions
       WHERE project_id = ?
       ORDER BY version DESC
       LIMIT 30`
    )
    .all(projectId) as Array<{
    version: number;
    change_note: string;
    entry_file: string;
    edited_by: string;
    created_at: string;
  }>;
}

function serializeProjectDetail(p: ForgedProject, baseUrl: string) {
  const summary = summarizeProject(p, baseUrl);
  const files = p.files.map((f) => {
    const bytes = fileVirtualToBuffer(f).length;
    const ext = getFileExt(f.path);
    const isBinary = isLikelyBinaryFile(f);
    const tooLarge = bytes > MAX_INLINE_TEXT_BYTES;
    return {
      path: f.path,
      encoding: f.encoding || 'utf8',
      bytes,
      ext,
      isBinary,
      tooLarge,
      content: !isBinary && !tooLarge ? f.content : '',
    };
  });

  const versions = listProjectVersionsMeta(p.id).map((v) => ({
    version: v.version,
    changeNote: v.change_note,
    entryFile: v.entry_file,
    editedBy: v.edited_by,
    createdAt: v.created_at,
  }));

  return { ...summary, files, versions };
}

function checkSyntaxWarning(filePath: string, content: string): string | null {
  const ext = getFileExt(filePath);
  if (ext !== '.js' && ext !== '.mjs' && ext !== '.ts') return null;
  try {
    esbuild.transformSync(content, {
      loader: ext === '.ts' ? 'ts' : 'js',
      format: 'esm',
      target: 'es2022',
    });
    return null;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err ?? 'Syntax error');
    return msg.slice(0, 500);
  }
}

export function registerGameStudioRoutes(app: Express): void {
  // ── Studio Overview ────────────────────────────────────────────────────────
  app.get('/api/game-studio/overview', (req: Request, res: Response) => {
    try {
      const baseUrl = deriveAppBaseUrl(req);
      const projects = listForgedProjects({ limit: 40 }).map((p) => summarizeProject(p, baseUrl));
      const jobs = listForgeJobs({ limit: 20 }).map((j) => ({
        ...j,
        logs: listForgeJobLogs(j.id, 60),
      }));
      res.json({
        ok: true,
        formats: SUPPORTED_FILE_FORMATS,
        presets: ENGINE_GENRE_PRESETS,
        trainingModules: ENGINE_TRAINING_MODULES,
        learnedLessons: listGameLessons(40),
        jobs,
        projects,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load studio overview';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  // ── Live Polling Jobs & Step Logs ──────────────────────────────────────────
  app.get('/api/game-studio/jobs', (_req: Request, res: Response) => {
    try {
      const jobs = listForgeJobs({ limit: 20 }).map((j) => ({
        ...j,
        logs: listForgeJobLogs(j.id, 80),
      }));
      res.json({ ok: true, jobs });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load jobs';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  // ── Launch New Game Build From Website ─────────────────────────────────────
  app.post('/api/game-studio/build', (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        prompt?: string;
        kind?: ForgeKind;
        explicitEngineStyle?: string;
        worldScaleTier?: string;
        preferredExtension?: string;
        discordChannelId?: string;
        sendToDiscord?: boolean;
      };
      const prompt = String(body.prompt || '').trim();
      if (prompt.length < 4) {
        res.status(400).json({ ok: false, error: 'اكتب وصف اللعبة المطلوبة (4 أحرف على الأقل).' });
        return;
      }

      const rawScale = String(body.worldScaleTier || 'gta_sa') as WorldScaleTier;
      const worldScaleTier: WorldScaleTier = ALLOWED_SCALES.has(rawScale) ? rawScale : 'gta_sa';
      const kind: ForgeKind =
        body.kind === 'app' || body.kind === 'file' || body.kind === 'project' ? body.kind : 'game';

      const launched = launchWebStudioGameBuild({
        prompt,
        kind,
        explicitEngineStyle: body.explicitEngineStyle ? String(body.explicitEngineStyle).trim() : undefined,
        preferredExtension: body.preferredExtension ? String(body.preferredExtension).trim() : undefined,
        worldScaleTier,
        ownerId: 'web_studio_owner',
        ownerUsername: 'Web Studio',
        appBaseUrl: deriveAppBaseUrl(req),
        discordChannelId: body.discordChannelId ? String(body.discordChannelId).trim() : undefined,
        sendToDiscord: Boolean(body.sendToDiscord),
      });

      res.json({ ok: true, ...launched });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to launch build';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  // ── Send Existing Game Project Directly to Discord ─────────────────────────
  app.post('/api/game-studio/projects/:id/send-discord', async (req: Request, res: Response) => {
    try {
      const projectId = String(req.params.id || '').trim();
      const channelId = String((req.body || {}).channelId || '').trim();
      if (!channelId) {
        res.status(400).json({ ok: false, error: 'اختر قناة ديسكورد للإرسال.' });
        return;
      }
      const sent = await sendExistingGameToDiscord({
        projectId,
        channelId,
        appBaseUrl: deriveAppBaseUrl(req),
      });
      if (!sent.ok) {
        res.status(422).json({ ok: false, error: sent.error || 'تعذر الإرسال إلى ديسكورد.' });
        return;
      }
      res.json({ ok: true, messageId: sent.messageId });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Discord send failed';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  // ── List Projects ──────────────────────────────────────────────────────────
  app.get('/api/game-studio/projects', (req: Request, res: Response) => {
    try {
      const baseUrl = deriveAppBaseUrl(req);
      const projects = listForgedProjects({ limit: 50 }).map((p) => summarizeProject(p, baseUrl));
      res.json({ ok: true, projects });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to list projects';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  // ── Project Detail (Files + Versions) ──────────────────────────────────────
  app.get('/api/game-studio/projects/:id', (req: Request, res: Response) => {
    try {
      const projectId = String(req.params.id || '').trim();
      const project = getForgedProjectById(projectId);
      if (!project) {
        res.status(404).json({ ok: false, error: 'المشروع غير موجود.' });
        return;
      }
      res.json({ ok: true, project: serializeProjectDetail(project, deriveAppBaseUrl(req)) });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load project';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  // ── Raw Asset Preview (PNG, WAV, SVG, OBJ, GLTF...) ────────────────────────
  app.get('/api/game-studio/projects/:id/file-raw', (req: Request, res: Response) => {
    try {
      const projectId = String(req.params.id || '').trim();
      const rawPath = String(req.query.path || '').trim();
      if (!rawPath) {
        res.status(400).json({ ok: false, error: 'Missing path parameter' });
        return;
      }
      const cleanPath = sanitizeArchiveEntryPath(rawPath, '');
      const project = getForgedProjectById(projectId);
      if (!project) {
        res.status(404).json({ ok: false, error: 'Project not found' });
        return;
      }
      const file = project.files.find((f) => f.path === cleanPath);
      if (!file) {
        res.status(404).json({ ok: false, error: 'File not found' });
        return;
      }
      const buf = fileVirtualToBuffer(file);
      const ext = getFileExt(file.path);
      res.setHeader('Content-Type', guessMimeType(ext));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store');
      res.send(buf);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to read file';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  // ── Save Edited File Content ───────────────────────────────────────────────
  app.put('/api/game-studio/projects/:id/file', (req: Request, res: Response) => {
    try {
      const projectId = String(req.params.id || '').trim();
      const body = (req.body || {}) as { path?: string; content?: string; changeNote?: string };
      const rawPath = String(body.path || '').trim();
      if (!rawPath) {
        res.status(400).json({ ok: false, error: 'اسم الملف مطلوب.' });
        return;
      }
      const content = typeof body.content === 'string' ? body.content : '';
      if (Buffer.byteLength(content, 'utf8') > MAX_EDIT_CONTENT_BYTES) {
        res.status(413).json({ ok: false, error: 'حجم الملف يتجاوز الحد المسموح للحفظ المباشر (2MB).' });
        return;
      }
      const cleanPath = sanitizeArchiveEntryPath(rawPath, '');
      const project = getForgedProjectById(projectId);
      if (!project) {
        res.status(404).json({ ok: false, error: 'المشروع غير موجود.' });
        return;
      }

      const nextFiles = project.files.map((f) => ({ ...f }));
      const idx = nextFiles.findIndex((f) => f.path === cleanPath);
      if (idx >= 0) {
        nextFiles[idx] = { path: cleanPath, content, encoding: 'utf8' };
      } else {
        nextFiles.push({ path: cleanPath, content, encoding: 'utf8' });
      }

      const syntaxError = checkSyntaxWarning(cleanPath, content);
      const updated = updateForgedProjectVersion({
        projectId,
        files: nextFiles,
        changeNote: String(body.changeNote || `تعديل يدوي في ${cleanPath}`).slice(0, 200),
        editedBy: 'web_studio_owner',
      });
      if (!updated) {
        res.status(500).json({ ok: false, error: 'تعذر حفظ التعديلات.' });
        return;
      }

      res.json({
        ok: true,
        syntaxError,
        project: serializeProjectDetail(updated, deriveAppBaseUrl(req)),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save file';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  // ── Create New File (Any Format) ───────────────────────────────────────────
  app.post('/api/game-studio/projects/:id/file', (req: Request, res: Response) => {
    try {
      const projectId = String(req.params.id || '').trim();
      const body = (req.body || {}) as {
        path?: string;
        content?: string;
        encoding?: 'utf8' | 'base64';
      };
      const cleanPath = sanitizeArchiveEntryPath(String(body.path || ''), '');
      if (!cleanPath) {
        res.status(400).json({ ok: false, error: 'يرجى تحديد اسم وصيغة الملف.' });
        return;
      }
      const project = getForgedProjectById(projectId);
      if (!project) {
        res.status(404).json({ ok: false, error: 'المشروع غير موجود.' });
        return;
      }
      if (project.files.some((f) => f.path === cleanPath)) {
        res.status(409).json({ ok: false, error: `الملف ${cleanPath} موجود مسبقاً.` });
        return;
      }
      const content = typeof body.content === 'string' ? body.content : '';
      const encoding = body.encoding === 'base64' ? 'base64' : 'utf8';
      const nextFiles: ForgeVirtualFile[] = [
        ...project.files,
        { path: cleanPath, content, encoding },
      ];
      const updated = updateForgedProjectVersion({
        projectId,
        files: nextFiles,
        changeNote: `إضافة ملف جديد: ${cleanPath}`,
        editedBy: 'web_studio_owner',
      });
      if (!updated) {
        res.status(500).json({ ok: false, error: 'تعذر إنشاء الملف.' });
        return;
      }
      res.json({
        ok: true,
        createdPath: cleanPath,
        project: serializeProjectDetail(updated, deriveAppBaseUrl(req)),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create file';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  // ── Delete File ────────────────────────────────────────────────────────────
  app.delete('/api/game-studio/projects/:id/file', (req: Request, res: Response) => {
    try {
      const projectId = String(req.params.id || '').trim();
      const rawPath = String(req.query.path || req.body?.path || '').trim();
      const cleanPath = sanitizeArchiveEntryPath(rawPath, '');
      if (!cleanPath) {
        res.status(400).json({ ok: false, error: 'اسم الملف مطلوب.' });
        return;
      }
      const project = getForgedProjectById(projectId);
      if (!project) {
        res.status(404).json({ ok: false, error: 'المشروع غير موجود.' });
        return;
      }
      if (project.files.length <= 1) {
        res.status(400).json({ ok: false, error: 'لا يمكن حذف آخر ملف في المشروع.' });
        return;
      }
      const nextFiles = project.files.filter((f) => f.path !== cleanPath);
      if (nextFiles.length === project.files.length) {
        res.status(404).json({ ok: false, error: 'الملف غير موجود داخل المشروع.' });
        return;
      }
      const nextEntry =
        project.entryFile === cleanPath ? nextFiles[0].path : project.entryFile;
      const updated = updateForgedProjectVersion({
        projectId,
        entryFile: nextEntry,
        files: nextFiles,
        changeNote: `حذف الملف: ${cleanPath}`,
        editedBy: 'web_studio_owner',
      });
      if (!updated) {
        res.status(500).json({ ok: false, error: 'تعذر حذف الملف.' });
        return;
      }
      res.json({
        ok: true,
        project: serializeProjectDetail(updated, deriveAppBaseUrl(req)),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to delete file';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  // ── Ask Tiro AI to Edit Code From Inside Website ───────────────────────────
  app.post('/api/game-studio/projects/:id/ai-edit', async (req: Request, res: Response) => {
    try {
      const projectId = String(req.params.id || '').trim();
      const instruction = String((req.body || {}).instruction || '').trim();
      if (instruction.length < 3) {
        res.status(400).json({ ok: false, error: 'اكتب التعديل المطلوب من تيرو.' });
        return;
      }
      const project = getForgedProjectById(projectId);
      if (!project) {
        res.status(404).json({ ok: false, error: 'المشروع غير موجود.' });
        return;
      }
      const baseUrl = deriveAppBaseUrl(req);
      const result = await editForgedGameOrFile({
        editInstruction: instruction,
        projectQuery: projectId,
        guildId: project.guildId || 'studio_web',
        channelId: project.channelId || '',
        actorId: 'web_studio_owner',
        actorUsername: 'Web Studio',
        appBaseUrl: baseUrl,
      });
      if (!result.ok || !result.project) {
        res.status(422).json({
          ok: false,
          error: result.error || 'تعذر تنفيذ التعديل الذكي حالياً.',
        });
        return;
      }
      res.json({
        ok: true,
        project: serializeProjectDetail(result.project, baseUrl),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI edit failed';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  // ── Rollback Version ───────────────────────────────────────────────────────
  app.post('/api/game-studio/projects/:id/rollback', (req: Request, res: Response) => {
    try {
      const projectId = String(req.params.id || '').trim();
      const targetVersionRaw = (req.body || {}).targetVersion;
      const targetVersion =
        typeof targetVersionRaw === 'number' && Number.isFinite(targetVersionRaw)
          ? Math.floor(targetVersionRaw)
          : undefined;
      const rolled = rollbackForgedProject(projectId, targetVersion, 'web_studio_owner');
      if (!rolled.ok || !rolled.project) {
        res.status(400).json({ ok: false, error: rolled.error || 'تعذر استرجاع النسخة.' });
        return;
      }
      res.json({
        ok: true,
        restoredFrom: rolled.restoredFrom,
        project: serializeProjectDetail(rolled.project, deriveAppBaseUrl(req)),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Rollback failed';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  // ── Generate Real Procedural Asset (OBJ/MTL/GLTF/GLSL/PNG/WAV/Manifest) ────
  app.post('/api/game-studio/projects/:id/generate-asset', async (req: Request, res: Response) => {
    try {
      const projectId = String(req.params.id || '').trim();
      const assetType = String((req.body || {}).assetType || '').trim();
      if (!ALLOWED_ASSET_TYPES.has(assetType)) {
        res.status(400).json({ ok: false, error: 'نوع الأصل غير مدعوم.' });
        return;
      }
      const project = getForgedProjectById(projectId);
      if (!project) {
        res.status(404).json({ ok: false, error: 'المشروع غير موجود.' });
        return;
      }
      const generated = await generateRequestedStudioAsset(
        assetType as Parameters<typeof generateRequestedStudioAsset>[0],
        project.title
      );
      const map = new Map<string, ForgeVirtualFile>();
      for (const f of project.files) {
        map.set(f.path, f);
      }
      for (const asset of generated) {
        const cleanPath = sanitizeArchiveEntryPath(asset.path, asset.path);
        map.set(cleanPath, {
          path: cleanPath,
          content: asset.content,
          encoding: asset.encoding,
        });
      }
      const updated = updateForgedProjectVersion({
        projectId,
        files: Array.from(map.values()),
        changeNote: `توليد أصل إجرائي (${assetType}): ${generated.map((a) => a.path).join(', ')}`,
        editedBy: 'web_studio_owner',
      });
      if (!updated) {
        res.status(500).json({ ok: false, error: 'تعذر حفظ الأصل داخل المشروع.' });
        return;
      }
      res.json({
        ok: true,
        addedPaths: generated.map((g) => g.path),
        summary: generated[0]?.summary || '',
        project: serializeProjectDetail(updated, deriveAppBaseUrl(req)),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Asset generation failed';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  // ── Force ZIP Export Download ──────────────────────────────────────────────
  app.get('/api/game-studio/projects/:id/zip', (req: Request, res: Response) => {
    try {
      const projectId = String(req.params.id || '').trim();
      const project = getForgedProjectById(projectId);
      if (!project) {
        res.status(404).json({ ok: false, error: 'Project not found' });
        return;
      }
      const artifact = buildDownloadableArtifact(project, { forceZip: true });
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${artifact.filename}"`);
      res.send(artifact.buffer);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ZIP export failed';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  // ── Self-Learning Game Dev Lessons (Feedback & Auto-Improvement) ───────────
  app.get('/api/game-studio/lessons', (_req: Request, res: Response) => {
    try {
      res.json({ ok: true, lessons: listGameLessons(80) });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to list lessons';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  app.post('/api/game-studio/lessons', (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        engineStyle?: string;
        errorPattern?: string;
        fixRule?: string;
      };
      const errorPattern = String(body.errorPattern || '').trim();
      const fixRule = String(body.fixRule || '').trim();
      if (errorPattern.length < 4 || fixRule.length < 4) {
        res.status(400).json({ ok: false, error: 'اكتب الخطأ والقاعدة الصحيحة لتعليم تيرو.' });
        return;
      }
      const lesson = addGameLesson({
        engineStyle: body.engineStyle || 'all',
        errorPattern,
        fixRule,
        source: 'manual_training',
      });
      res.json({ ok: true, lesson, lessons: listGameLessons(80) });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save lesson';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  app.delete('/api/game-studio/lessons/:id', (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id) || id <= 0) {
        res.status(400).json({ ok: false, error: 'معرّف الدرس غير صالح.' });
        return;
      }
      const deleted = deleteGameLesson(id);
      res.json({ ok: deleted, lessons: listGameLessons(80) });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to delete lesson';
      res.status(500).json({ ok: false, error: msg });
    }
  });
}
