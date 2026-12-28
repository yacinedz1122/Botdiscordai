import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Box,
  Check,
  Code2,
  Download,
  ExternalLink,
  Eye,
  FileCode2,
  FilePlus2,
  FolderOpen,
  History,
  Layers,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import EngineViewport3D from './EngineViewport3D';
import LiveEngineBuilder3D from './LiveEngineBuilder3D';

type StudioTab = 'build' | 'lab' | 'editor' | 'training';

interface SupportedFormat {
  ext: string;
  category: string;
  label: string;
  descriptionAr: string;
}

interface GenrePreset {
  id: string;
  labelAr: string;
  engineStyle: string;
  defaultScale: string;
  samplePrompt: string;
}

interface TrainingModule {
  id: string;
  titleAr: string;
  titleEn: string;
  category: string;
  summaryAr: string;
  principles: string[];
  codeSnippet: string;
  targetFile: string;
}

interface LearnedGameLesson {
  id: number;
  engine_style: string;
  error_pattern: string;
  fix_rule: string;
  source: string;
  times_applied: number;
  created_at: string;
}

interface ForgeJobLog {
  id: number;
  phase: string;
  message: string;
  created_at: string;
}

interface ForgeJobItem {
  id: string;
  project_id: string;
  title: string;
  prompt: string;
  engine_style: string;
  channel_id?: string;
  status: string;
  phase_note: string;
  file_count: number;
  error: string;
  stage_index?: number;
  web_assets_json?: string;
  created_at: string;
  updated_at: string;
  logs: ForgeJobLog[];
}

interface DiscordTargetChannel {
  id: string;
  label: string;
  guildId: string | null;
  guildName: string;
  kind: 'text' | 'announcement' | 'dm';
}

interface ProjectSummary {
  id: string;
  title: string;
  slug: string;
  kind: string;
  entryFile: string;
  currentVersion: number;
  summary: string;
  controls: string;
  fileCount: number;
  totalBytes: number;
  formats: string[];
  isWebPlayable: boolean;
  playUrl: string | null;
  downloadUrl: string;
  createdAt: string;
  updatedAt: string;
}

interface ProjectFile {
  path: string;
  encoding: 'utf8' | 'base64';
  bytes: number;
  ext: string;
  isBinary: boolean;
  tooLarge: boolean;
  content: string;
}

interface ProjectVersionMeta {
  version: number;
  changeNote: string;
  entryFile: string;
  editedBy: string;
  createdAt: string;
}

interface ProjectDetail extends ProjectSummary {
  files: ProjectFile[];
  versions: ProjectVersionMeta[];
}

const ENGINE_STYLE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'threejs_modular_openworld', label: 'عالم مفتوح وقصة 3D (Three.js Open-World)' },
  { value: 'threejs_action_rpg', label: 'أكشن RPG وقتال سيوف 3D' },
  { value: 'threejs_survival_ocean', label: 'بقاء وجزر ومحيط 3D' },
  { value: 'threejs_modular_fps', label: 'تصويب تكتيكي FPS 3D' },
  { value: 'threejs_racing_3d', label: 'سباقات ودرفت مدينة 3D' },
  { value: 'threejs_horror_stealth', label: 'رعب وتسلل سينمائي 3D' },
  { value: 'threejs_modular_3d', label: 'لعبة 3D عامة (أي نوع)' },
  { value: 'strategy_rts_builder', label: 'استراتيجية وبناء مدن RTS' },
  { value: 'canvas_modular_2d', label: 'لعبة 2D متعددة الملفات (Canvas)' },
  { value: 'unity_csharp', label: 'مشروع Unity (C#)' },
  { value: 'godot_project', label: 'مشروع Godot 4 (GDScript)' },
  { value: 'unreal_cpp', label: 'مشروع Unreal Engine (C++)' },
  { value: 'cpp_raylib', label: 'C++ / Raylib' },
  { value: 'pygame_project', label: 'Python / Pygame' },
  { value: 'tiro_native_exe', label: 'Win32 Native .EXE (أو Web Fallback)' },
];

const WORLD_SCALE_OPTIONS: Array<{ value: string; label: string; hint: string }> = [
  { value: 'standard', label: 'حجم قياسي', hint: 'مناطق متماسكة سريعة التحميل' },
  { value: 'gta_sa', label: 'بحجم GTA San Andreas', hint: 'خريطة متعددة الأحياء وقصة كاملة' },
  { value: 'mega_open_world', label: 'عالم مفتوح عملاق', hint: 'تضاريس، بحار، جبال ومهام طويلة' },
  { value: 'aaa_200gb_streaming', label: 'معمارية AAA حتى 200GB', hint: 'تدفق Chunks وLOD0–HLOD ومخطط أصول كامل' },
];

const ASSET_GEN_OPTIONS: Array<{ id: string; label: string }> = [
  { id: 'obj_building', label: 'مبنى واقعي (.obj + .mtl)' },
  { id: 'obj_character', label: 'شخصية 3D (.obj + .mtl)' },
  { id: 'obj_vehicle', label: 'سيارة (.obj + .mtl)' },
  { id: 'obj_terrain', label: 'تضاريس (.obj + .mtl)' },
  { id: 'obj_palm', label: 'نخلة (.obj + .mtl)' },
  { id: 'gltf_scene', label: 'مشهد قياسي (.gltf)' },
  { id: 'glsl_ocean', label: 'شيدر بحر Gerstner (.glsl)' },
  { id: 'png_facade', label: 'تكستر واجهة زجاج (.png)' },
  { id: 'png_asphalt', label: 'تكستر أسفلت طريق (.png)' },
  { id: 'png_brick', label: 'تكستر طوب مباني (.png)' },
  { id: 'wav_pack', label: 'حزمة مؤثرات صوتية (.wav)' },
  { id: 'world_manifest', label: 'مخطط عالم 200GB (.json)' },
];

function formatBytes(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function statusMeta(status: string): { label: string; color: string; pct: number } {
  switch (status) {
    case 'queued':
      return { label: 'في الانتظار', color: 'text-slate-300', pct: 12 };
    case 'planning':
      return { label: 'تخطيط العالم والمعمارية', color: 'text-sky-400', pct: 32 };
    case 'building':
      return { label: 'توليد الملفات والأنيميشن والأصول', color: 'text-amber-400', pct: 68 };
    case 'packaging':
      return { label: 'تجميع الحزمة والفحص', color: 'text-indigo-400', pct: 90 };
    case 'completed':
      return { label: 'مكتمل وجاهز', color: 'text-emerald-400', pct: 100 };
    case 'failed':
      return { label: 'تعذر البناء', color: 'text-rose-400', pct: 100 };
    default:
      return { label: status, color: 'text-slate-400', pct: 50 };
  }
}

export default function GameStudioPanel() {
  const [tab, setTab] = useState<StudioTab>('build');
  const [loading, setLoading] = useState(true);
  const [formats, setFormats] = useState<SupportedFormat[]>([]);
  const [presets, setPresets] = useState<GenrePreset[]>([]);
  const [trainingModules, setTrainingModules] = useState<TrainingModule[]>([]);
  const [learnedLessons, setLearnedLessons] = useState<LearnedGameLesson[]>([]);
  const [newLessonError, setNewLessonError] = useState('');
  const [newLessonFix, setNewLessonFix] = useState('');
  const [savingLesson, setSavingLesson] = useState(false);
  const [jobs, setJobs] = useState<ForgeJobItem[]>([]);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);

  // Build form state
  const [prompt, setPrompt] = useState(
    'اصنع لعبة عالم مفتوح ضخمة بأسلوب GTA San Andreas مع قصة من 5 فصول ومشاهد سينمائية وحوارات، مدينة واقعية فيها ناطحات سحاب ومباني سكنية وشاطئ وبحر بأمواج متحركة، سيارات قابلة للقيادة، دورة ليل ونهار ومطر، وشخصيات بأنيميشن واقعي للمشي والجري والسباحة والقتال.'
  );
  const [engineStyle, setEngineStyle] = useState('threejs_modular_openworld');
  const [worldScaleTier, setWorldScaleTier] = useState('gta_sa');
  const [building, setBuilding] = useState(false);
  const [buildError, setBuildError] = useState('');

  // Discord delivery + multi-request switcher state
  const [discordConnected, setDiscordConnected] = useState(false);
  const [discordTargets, setDiscordTargets] = useState<DiscordTargetChannel[]>([]);
  const [discordChannelId, setDiscordChannelId] = useState('');
  const [sendToDiscord, setSendToDiscord] = useState(true);
  const [sendingProjectId, setSendingProjectId] = useState('');
  const [activeJobId, setActiveJobId] = useState('');

  // Selected project / Editor state
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [projectDetail, setProjectDetail] = useState<ProjectDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [selectedFilePath, setSelectedFilePath] = useState<string>('');
  const [editorContent, setEditorContent] = useState<string>('');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syntaxWarning, setSyntaxWarning] = useState<string | null>(null);
  const [notice, setNotice] = useState<string>('');
  const [aiEditPrompt, setAiEditPrompt] = useState('');
  const [aiEditing, setAiEditing] = useState(false);
  const [showPreviewSplit, setShowPreviewSplit] = useState(true);
  const [previewKey, setPreviewKey] = useState(1);

  // Add file / Asset / History menus
  const [newFileOpen, setNewFileOpen] = useState(false);
  const [newFileName, setNewFileName] = useState('src/customModule.js');
  const [assetMenuOpen, setAssetMenuOpen] = useState(false);
  const [generatingAsset, setGeneratingAsset] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  // Lab sub-mode: 3D Engine Lab vs Live Game Play
  const [labMode, setLabMode] = useState<'engine3d' | 'play'>('engine3d');
  const [expandedModuleId, setExpandedModuleId] = useState<string>('');

  const flashNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(''), 3200);
  }, []);

  const fetchOverview = useCallback(async () => {
    try {
      const res = await fetch('/api/game-studio/overview');
      const data = await res.json();
      if (data?.ok) {
        setFormats(Array.isArray(data.formats) ? data.formats : []);
        setPresets(Array.isArray(data.presets) ? data.presets : []);
        setTrainingModules(Array.isArray(data.trainingModules) ? data.trainingModules : []);
        setLearnedLessons(Array.isArray(data.learnedLessons) ? data.learnedLessons : []);
        const nextJobs: ForgeJobItem[] = Array.isArray(data.jobs) ? data.jobs : [];
        setJobs(nextJobs);
        setActiveJobId((prev) => {
          if (prev && nextJobs.some((j) => j.id === prev)) return prev;
          return nextJobs[0]?.id || '';
        });
        const nextProjects: ProjectSummary[] = Array.isArray(data.projects) ? data.projects : [];
        setProjects(nextProjects);
        setSelectedProjectId((prev) => {
          if (prev && nextProjects.some((p) => p.id === prev)) return prev;
          return nextProjects[0]?.id || '';
        });
      }
      try {
        const dRes = await fetch('/api/discord-delivery/targets');
        const dData = await dRes.json();
        if (dData?.ok) {
          const targets: DiscordTargetChannel[] = Array.isArray(dData.targets) ? dData.targets : [];
          setDiscordConnected(Boolean(dData.connected));
          setDiscordTargets(targets);
          setDiscordChannelId((prev) => {
            if (prev && targets.some((t) => t.id === prev)) return prev;
            return targets[0]?.id || '';
          });
        }
      } catch {
        // Discord targets optional when offline
      }
    } catch {
      // keep UI usable
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchJobs = useCallback(async () => {
    try {
      const res = await fetch('/api/game-studio/jobs');
      const data = await res.json();
      if (data?.ok && Array.isArray(data.jobs)) {
        const hadActive = jobs.some((j) =>
          ['queued', 'planning', 'building', 'packaging'].includes(j.status)
        );
        const stillActive = data.jobs.some((j: ForgeJobItem) =>
          ['queued', 'planning', 'building', 'packaging'].includes(j.status)
        );
        setJobs(data.jobs);
        setActiveJobId((prev) => {
          if (prev && data.jobs.some((j: ForgeJobItem) => j.id === prev)) return prev;
          return data.jobs[0]?.id || '';
        });
        if (hadActive && !stillActive) {
          void fetchOverview();
        }
      }
    } catch {
      // ignore poll failure
    }
  }, [fetchOverview, jobs]);

  const loadProjectDetail = useCallback(async (id: string, preserveFile?: string) => {
    if (!id) {
      setProjectDetail(null);
      return;
    }
    setLoadingDetail(true);
    try {
      const res = await fetch(`/api/game-studio/projects/${encodeURIComponent(id)}`);
      const data = await res.json();
      if (data?.ok && data.project) {
        const detail: ProjectDetail = data.project;
        setProjectDetail(detail);
        const pickPath =
          (preserveFile && detail.files.some((f) => f.path === preserveFile) && preserveFile) ||
          detail.files.find((f) => f.path === detail.entryFile)?.path ||
          detail.files[0]?.path ||
          '';
        setSelectedFilePath(pickPath);
        const picked = detail.files.find((f) => f.path === pickPath);
        setEditorContent(picked && !picked.isBinary ? picked.content : '');
        setDirty(false);
        setSyntaxWarning(null);
      }
    } catch {
      // ignore
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    void fetchOverview();
  }, [fetchOverview]);

  useEffect(() => {
    if (selectedProjectId) {
      void loadProjectDetail(selectedProjectId);
    }
  }, [selectedProjectId, loadProjectDetail]);

  const hasActiveJobs = useMemo(
    () => jobs.some((j) => ['queued', 'planning', 'building', 'packaging'].includes(j.status)),
    [jobs]
  );

  useEffect(() => {
    if (!hasActiveJobs) return;
    const id = window.setInterval(() => {
      void fetchJobs();
    }, 2500);
    return () => window.clearInterval(id);
  }, [hasActiveJobs, fetchJobs]);

  const activeFile = useMemo(
    () => projectDetail?.files.find((f) => f.path === selectedFilePath) || null,
    [projectDetail, selectedFilePath]
  );

  const handleSelectFile = (file: ProjectFile) => {
    setSelectedFilePath(file.path);
    setEditorContent(!file.isBinary && !file.tooLarge ? file.content : '');
    setDirty(false);
    setSyntaxWarning(null);
  };

  const handleStartBuild = async () => {
    const cleanPrompt = prompt.trim();
    if (cleanPrompt.length < 4 || building) return;
    setBuilding(true);
    setBuildError('');
    try {
      const res = await fetch('/api/game-studio/build', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: cleanPrompt,
          kind: 'game',
          explicitEngineStyle: engineStyle,
          worldScaleTier,
          discordChannelId: discordChannelId || undefined,
          sendToDiscord: Boolean(sendToDiscord && discordChannelId),
        }),
      });
      const data = await res.json();
      if (!data?.ok) {
        setBuildError(data?.error || 'تعذر بدء عملية البناء.');
      } else {
        if (data.jobId) setActiveJobId(data.jobId);
        flashNotice(
          sendToDiscord && discordChannelId
            ? 'بدأت عملية البناء وسيتم إرسال اللعبة تلقائياً إلى ديسكورد عند الاكتمال.'
            : 'بدأت عملية البناء في الخلفية! يمكنك متابعة كل خطوة من اللائحة.'
        );
        void fetchJobs();
      }
    } catch {
      setBuildError('تعذر الاتصال بالخادم.');
    } finally {
      setBuilding(false);
    }
  };

  const handleSendGameToDiscord = async (projectId: string) => {
    if (!projectId || sendingProjectId) return;
    if (!discordChannelId) {
      flashNotice('اختر قناة أو محادثة ديسكورد أولاً.');
      return;
    }
    setSendingProjectId(projectId);
    try {
      const res = await fetch(
        `/api/game-studio/projects/${encodeURIComponent(projectId)}/send-discord`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ channelId: discordChannelId }),
        }
      );
      const data = await res.json();
      if (data?.ok) {
        flashNotice(
          data.attachedZip
            ? 'تم إرسال اللعبة وملف ZIP مباشرة إلى ديسكورد!'
            : 'تم إرسال رابط اللعبة وتفاصيلها إلى ديسكورد!'
        );
      } else {
        flashNotice(data?.error || 'تعذر الإرسال إلى ديسكورد.');
      }
    } catch {
      flashNotice('تعذر الاتصال بالخادم لإرسال اللعبة.');
    } finally {
      setSendingProjectId('');
    }
  };

  const activeJob = useMemo(
    () => jobs.find((j) => j.id === activeJobId) || jobs[0] || null,
    [jobs, activeJobId]
  );

  const handleSaveFile = useCallback(async () => {
    if (!projectDetail || !selectedFilePath || saving) return;
    setSaving(true);
    try {
      const res = await fetch(
        `/api/game-studio/projects/${encodeURIComponent(projectDetail.id)}/file`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            path: selectedFilePath,
            content: editorContent,
          }),
        }
      );
      const data = await res.json();
      if (data?.ok && data.project) {
        setProjectDetail(data.project);
        setDirty(false);
        setSyntaxWarning(data.syntaxError || null);
        setPreviewKey((k) => k + 1);
        flashNotice(`تم حفظ ${selectedFilePath} (v${data.project.currentVersion})`);
      } else {
        flashNotice(data?.error || 'تعذر حفظ الملف.');
      }
    } finally {
      setSaving(false);
    }
  }, [projectDetail, selectedFilePath, editorContent, saving, flashNotice]);

  // Ctrl+S keyboard shortcut inside editor tab
  useEffect(() => {
    if (tab !== 'editor') return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleSaveFile();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tab, handleSaveFile]);

  const handleCreateFile = async () => {
    if (!projectDetail || !newFileName.trim()) return;
    const targetPath = newFileName.trim();
    const res = await fetch(
      `/api/game-studio/projects/${encodeURIComponent(projectDetail.id)}/file`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          path: targetPath,
          content: `// ملف جديد تم إنشاؤه من استوديو TIRO: ${targetPath}\n`,
        }),
      }
    );
    const data = await res.json();
    if (data?.ok && data.project) {
      setProjectDetail(data.project);
      setSelectedFilePath(data.createdPath);
      const created = data.project.files.find((f: ProjectFile) => f.path === data.createdPath);
      setEditorContent(created?.content || '');
      setDirty(false);
      setNewFileOpen(false);
      flashNotice(`تم إنشاء الملف ${data.createdPath}`);
    } else {
      flashNotice(data?.error || 'تعذر إنشاء الملف.');
    }
  };

  const handleDeleteFile = async (filePath: string) => {
    if (!projectDetail) return;
    const res = await fetch(
      `/api/game-studio/projects/${encodeURIComponent(projectDetail.id)}/file?path=${encodeURIComponent(filePath)}`,
      { method: 'DELETE' }
    );
    const data = await res.json();
    if (data?.ok && data.project) {
      setProjectDetail(data.project);
      const next = data.project.files[0];
      setSelectedFilePath(next?.path || '');
      setEditorContent(next && !next.isBinary ? next.content : '');
      setDirty(false);
      setPreviewKey((k) => k + 1);
      flashNotice(`تم حذف ${filePath}`);
    } else {
      flashNotice(data?.error || 'تعذر حذف الملف.');
    }
  };

  const handleAiEdit = async () => {
    if (!projectDetail || !aiEditPrompt.trim() || aiEditing) return;
    setAiEditing(true);
    try {
      const res = await fetch(
        `/api/game-studio/projects/${encodeURIComponent(projectDetail.id)}/ai-edit`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ instruction: aiEditPrompt.trim() }),
        }
      );
      const data = await res.json();
      if (data?.ok && data.project) {
        setProjectDetail(data.project);
        const cur = data.project.files.find((f: ProjectFile) => f.path === selectedFilePath) || data.project.files[0];
        if (cur) {
          setSelectedFilePath(cur.path);
          setEditorContent(!cur.isBinary ? cur.content : '');
        }
        setDirty(false);
        setAiEditPrompt('');
        setPreviewKey((k) => k + 1);
        flashNotice(`قام تيرو بتعديل اللعبة إلى النسخة v${data.project.currentVersion}`);
      } else {
        flashNotice(data?.error || 'تعذر تطبيق التعديل الذكي.');
      }
    } finally {
      setAiEditing(false);
    }
  };

  const handleRollback = async (targetVersion: number) => {
    if (!projectDetail) return;
    const res = await fetch(
      `/api/game-studio/projects/${encodeURIComponent(projectDetail.id)}/rollback`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetVersion }),
      }
    );
    const data = await res.json();
    if (data?.ok && data.project) {
      setProjectDetail(data.project);
      const cur = data.project.files.find((f: ProjectFile) => f.path === selectedFilePath) || data.project.files[0];
      if (cur) {
        setSelectedFilePath(cur.path);
        setEditorContent(!cur.isBinary ? cur.content : '');
      }
      setHistoryOpen(false);
      setDirty(false);
      setPreviewKey((k) => k + 1);
      flashNotice(`تمت استعادة النسخة v${targetVersion}`);
    } else {
      flashNotice(data?.error || 'تعذر الاسترجاع.');
    }
  };

  const handleGenerateAsset = async (assetType: string) => {
    if (!projectDetail || generatingAsset) return;
    setGeneratingAsset(true);
    setAssetMenuOpen(false);
    try {
      const res = await fetch(
        `/api/game-studio/projects/${encodeURIComponent(projectDetail.id)}/generate-asset`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ assetType }),
        }
      );
      const data = await res.json();
      if (data?.ok && data.project) {
        setProjectDetail(data.project);
        const firstAdded = data.addedPaths?.[0];
        if (firstAdded) {
          const picked = data.project.files.find((f: ProjectFile) => f.path === firstAdded);
          if (picked) handleSelectFile(picked);
        }
        flashNotice(`تم توليد الأصل: ${(data.addedPaths || []).join(', ')}`);
      } else {
        flashNotice(data?.error || 'تعذر توليد الأصل.');
      }
    } finally {
      setGeneratingAsset(false);
    }
  };

  const handleInjectTrainingModule = async (mod: TrainingModule) => {
    if (!projectDetail) {
      flashNotice('اختر أو ابنِ مشروع لعبة أولاً لحقن الوحدة بداخله.');
      return;
    }
    const res = await fetch(
      `/api/game-studio/projects/${encodeURIComponent(projectDetail.id)}/file`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          path: mod.targetFile,
          content: mod.codeSnippet,
          changeNote: `حقن وحدة التدريب: ${mod.titleAr}`,
        }),
      }
    );
    const data = await res.json();
    if (data?.ok && data.project) {
      setProjectDetail(data.project);
      setSelectedFilePath(mod.targetFile);
      setEditorContent(mod.codeSnippet);
      setDirty(false);
      setTab('editor');
      flashNotice(`تم حقن "${mod.titleAr}" داخل ${mod.targetFile}`);
    }
  };

  const handleAddGameLesson = async () => {
    const errTxt = newLessonError.trim();
    const fixTxt = newLessonFix.trim();
    if (errTxt.length < 4 || fixTxt.length < 4) {
      flashNotice('اكتب الخطأ والحل المطلوب لتعليم تيرو.');
      return;
    }
    setSavingLesson(true);
    try {
      const res = await fetch('/api/game-studio/lessons', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ errorPattern: errTxt, fixRule: fixTxt, engineStyle: 'all' }),
      });
      const data = await res.json();
      if (data?.ok) {
        setLearnedLessons(Array.isArray(data.lessons) ? data.lessons : []);
        setNewLessonError('');
        setNewLessonFix('');
        flashNotice('تم حفظ الدرس — تيرو سيتجنّب هذا الخطأ في كل الألعاب القادمة!');
      }
    } finally {
      setSavingLesson(false);
    }
  };

  const handleDeleteGameLesson = async (id: number) => {
    const res = await fetch(`/api/game-studio/lessons/${id}`, { method: 'DELETE' });
    const data = await res.json();
    if (data?.ok) {
      setLearnedLessons(Array.isArray(data.lessons) ? data.lessons : []);
      flashNotice('تم حذف الدرس.');
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[#090b10] text-slate-100">
      {/* Studio Sub-Navigation Header */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 bg-[#0d1017] px-3 py-2 sm:px-4">
        <div className="flex items-center gap-1 overflow-x-auto">
          {[
            { id: 'build' as StudioTab, label: 'بناء ومراقبة', icon: Wand2 },
            { id: 'lab' as StudioTab, label: 'مختبر المحرك 3D', icon: Eye },
            { id: 'editor' as StudioTab, label: 'المحرك والكود', icon: Code2 },
            { id: 'training' as StudioTab, label: 'التدريب والصيغ', icon: BookOpen },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-400 tabular-nums">
          {notice && (
            <span className="inline-flex items-center gap-1 text-emerald-400">
              <Check className="h-3.5 w-3.5" />
              {notice}
            </span>
          )}
          <span className="hidden sm:inline">
            {projects.length} مشروع · {formats.length} صيغة مدعومة
          </span>
          <button
            onClick={() => void fetchOverview()}
            title="تحديث البيانات"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-800 bg-[#121620] text-slate-300 hover:border-slate-700 hover:text-white"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* ── TAB 1: BUILD & LIVE MONITOR ─────────────────────────────────────── */}
      {tab === 'build' && (
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 lg:grid-cols-12">
          {/* Builder Form */}
          <section className="flex flex-col gap-4 rounded-2xl border border-slate-800/80 bg-[#0f121a] p-4 lg:col-span-6">
            <div>
              <h2 className="text-sm font-bold text-white">صانع الألعاب الشامل — أي نوع وأي حجم</h2>
              <p className="mt-1 text-xs text-slate-400">
                اختر قالباً جاهزاً أو اكتب فكرتك بحرية: عالم مفتوح وقصة، FPS، بقاء وبحر، سباقات، RPG، رعب، أو استراتيجية.
              </p>
            </div>

            {/* Genre preset selectors */}
            <div className="flex flex-wrap gap-1.5">
              {presets.map((p) => (
                <button
                  key={p.id}
                  onClick={() => {
                    setPrompt(p.samplePrompt);
                    setEngineStyle(p.engineStyle);
                    setWorldScaleTier(p.defaultScale);
                  }}
                  className="whitespace-nowrap rounded-lg border border-slate-800 bg-[#141824] px-2.5 py-1.5 text-[11px] font-medium text-slate-300 transition-colors hover:border-indigo-500/50 hover:text-white"
                >
                  {p.labelAr}
                </button>
              ))}
            </div>

            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={5}
              placeholder="اوصف اللعبة، القصة، الخريطة، البحر، المباني، المركبات، الشخصيات والأنيميشن..."
              className="w-full resize-none rounded-xl border border-slate-800 bg-[#090b10] p-3 text-sm leading-relaxed text-slate-100 placeholder-slate-600 focus:border-indigo-500/60 focus:outline-none"
            />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-xs text-slate-400">
                <span>المحرك والبيئة</span>
                <select
                  value={engineStyle}
                  onChange={(e) => setEngineStyle(e.target.value)}
                  className="h-9 rounded-lg border border-slate-800 bg-[#090b10] px-2.5 text-xs text-slate-100 focus:border-indigo-500/60 focus:outline-none"
                >
                  {ENGINE_STYLE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-xs text-slate-400">
                <span>حجم العالم والمعمارية</span>
                <select
                  value={worldScaleTier}
                  onChange={(e) => setWorldScaleTier(e.target.value)}
                  className="h-9 rounded-lg border border-slate-800 bg-[#090b10] px-2.5 text-xs text-slate-100 focus:border-indigo-500/60 focus:outline-none"
                >
                  {WORLD_SCALE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label} — {opt.hint}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Discord Delivery Controls */}
            <div className="rounded-xl border border-slate-800/90 bg-[#090b10] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-200">
                  <input
                    type="checkbox"
                    checked={sendToDiscord && discordConnected && discordTargets.length > 0}
                    disabled={!discordConnected || discordTargets.length === 0}
                    onChange={(e) => setSendToDiscord(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-600 bg-slate-900 accent-indigo-500"
                  />
                  <span>إرسال تلقائي إلى ديسكورد عند الاكتمال</span>
                </label>
                <span className={`text-[11px] ${discordConnected ? 'text-emerald-400' : 'text-slate-500'}`}>
                  {discordConnected ? `متصل (${discordTargets.length} قناة)` : 'بوت ديسكورد غير متصل'}
                </span>
              </div>
              {discordTargets.length > 0 && (
                <select
                  value={discordChannelId}
                  onChange={(e) => setDiscordChannelId(e.target.value)}
                  className="mt-2 h-9 w-full rounded-lg border border-slate-800 bg-[#0f121a] px-2.5 text-xs text-slate-100 focus:border-indigo-500/60 focus:outline-none"
                >
                  {discordTargets.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {buildError && (
              <div className="flex items-center gap-2 rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs text-rose-300">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                {buildError}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => void handleStartBuild()}
                disabled={building || prompt.trim().length < 4}
                className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 text-xs font-bold text-white transition-colors hover:bg-indigo-500 disabled:opacity-50"
              >
                {building ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                ابدأ بناء اللعبة الكاملة
              </button>
              <button
                onClick={() => {
                  setLabMode('engine3d');
                  setTab('lab');
                }}
                className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-700 bg-[#141824] px-3.5 text-xs font-medium text-slate-200 hover:border-amber-500/60 hover:text-white"
              >
                <Eye className="h-4 w-4 text-amber-400" />
                معاينة المحرك 3D
              </button>
            </div>
          </section>

          {/* Live Job Progress & Logs */}
          <section className="flex flex-col gap-3 rounded-2xl border border-slate-800/80 bg-[#0f121a] p-4 lg:col-span-6">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-white">متابعة عمل تيرو المباشرة</h2>
              <span className="text-xs text-slate-400 tabular-nums">
                {jobs.length} مهمة · {hasActiveJobs ? 'جاري البناء الآن' : 'جاهز'}
              </span>
            </div>

            {jobs.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 p-8 text-center text-xs text-slate-500">
                <Layers className="mb-2 h-8 w-8 text-slate-700" />
                لا توجد مهام بناء مسجلة بعد. ابدأ بصناعة لعبتك من النموذج المقابل لمتابعة كل خطوة هنا.
              </div>
            ) : (
              <div className="flex min-h-0 flex-1 flex-col gap-3">
                {/* Multi-Request Switcher List */}
                <div className="flex flex-col gap-1">
                  <div className="text-[11px] font-medium text-slate-400">
                    لائحة الطلبات ({jobs.length}) — اضغط للتبديل بين أي لعبة:
                  </div>
                  <div className="max-h-40 space-y-1 overflow-y-auto rounded-xl border border-slate-800/80 bg-[#090b10] p-1.5">
                    {jobs.map((job) => {
                      const meta = statusMeta(job.status);
                      const isSelected = activeJob?.id === job.id;
                      const isRunning = ['queued', 'planning', 'building', 'packaging'].includes(job.status);
                      return (
                        <button
                          key={job.id}
                          onClick={() => setActiveJobId(job.id)}
                          className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-right transition-colors ${
                            isSelected
                              ? 'bg-indigo-600/20 text-white ring-1 ring-inset ring-indigo-500/50'
                              : 'text-slate-300 hover:bg-slate-800/60'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            {isRunning ? (
                              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-amber-400" />
                            ) : (
                              <span
                                className={`h-2 w-2 shrink-0 rounded-full ${
                                  job.status === 'completed'
                                    ? 'bg-emerald-400'
                                    : job.status === 'failed'
                                      ? 'bg-rose-400'
                                      : 'bg-slate-500'
                                }`}
                              />
                            )}
                            <span className="truncate text-xs font-semibold">
                              {job.title || job.prompt.slice(0, 48)}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-2 text-[10px] tabular-nums">
                            <span className={meta.color}>{meta.pct}%</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Active Job Live Inspector */}
                {activeJob && (() => {
                  const meta = statusMeta(activeJob.status);
                  const matchedProj = projects.find((p) => p.id === activeJob.project_id);
                  const isRunning = ['queued', 'planning', 'building', 'packaging'].includes(activeJob.status);
                  return (
                    <article className="flex min-h-0 flex-1 flex-col rounded-xl border border-slate-800/90 bg-[#0b0e15] p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-white">
                            {activeJob.title || activeJob.prompt.slice(0, 68)}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                            {activeJob.engine_style} · {activeJob.file_count} ملف ·{' '}
                            <span className={meta.color}>{meta.label}</span>
                          </div>
                        </div>
                        {isRunning && (
                          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-amber-400" />
                        )}
                      </div>

                      {/* Progress track */}
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className={`h-full transition-all duration-500 ${
                            activeJob.status === 'failed'
                              ? 'bg-rose-500'
                              : activeJob.status === 'completed'
                                ? 'bg-emerald-500'
                                : 'bg-indigo-500'
                          }`}
                          style={{ width: `${meta.pct}%` }}
                        />
                      </div>

                      <div className="mt-1.5 text-[11px] text-slate-300">{activeJob.phase_note}</div>

                      {activeJob.error && (
                        <div className="mt-1.5 rounded-lg border border-rose-500/30 bg-rose-950/30 p-2 text-[11px] text-rose-300">
                          {activeJob.error}
                        </div>
                      )}

                      {/* Live 3D Stage-by-Stage Builder Viewport (ground -> web textures -> buildings -> cars/anims -> ocean/lighting) */}
                      <div className="mt-2.5">
                        <LiveEngineBuilder3D
                          stageIndex={
                            activeJob.stage_index && activeJob.stage_index > 0
                              ? activeJob.stage_index
                              : activeJob.status === 'completed'
                                ? 5
                                : isRunning
                                  ? 1
                                  : 0
                          }
                          webAssetsJson={activeJob.web_assets_json}
                          title={activeJob.title || activeJob.prompt.slice(0, 60)}
                          isBuilding={isRunning}
                        />
                      </div>

                      {/* Full live step log feed */}
                      {activeJob.logs && activeJob.logs.length > 0 && (
                        <div className="mt-2 max-h-52 flex-1 space-y-1 overflow-y-auto rounded-lg border border-slate-800/80 bg-[#07090d] p-2 font-mono text-[10px] text-slate-400">
                          {activeJob.logs.map((lg) => (
                            <div key={lg.id} className="flex gap-2">
                              <span className="shrink-0 text-slate-600 tabular-nums">
                                {new Date(lg.created_at).toLocaleTimeString('en-GB', { hour12: false })}
                              </span>
                              <span className="shrink-0 text-indigo-400">[{lg.phase}]</span>
                              <span className="break-words text-slate-300">{lg.message}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {activeJob.status === 'completed' && matchedProj && (
                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                          {matchedProj.isWebPlayable && (
                            <button
                              onClick={() => {
                                setSelectedProjectId(matchedProj.id);
                                setLabMode('play');
                                setTab('lab');
                              }}
                              className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-md bg-emerald-600 px-2.5 text-[11px] font-semibold text-white hover:bg-emerald-500"
                            >
                              <Play className="h-3 w-3" />
                              تشغيل ومعاينة
                            </button>
                          )}
                          <button
                            onClick={() => {
                              setSelectedProjectId(matchedProj.id);
                              setTab('editor');
                            }}
                            className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-md border border-slate-700 bg-slate-900 px-2.5 text-[11px] font-medium text-slate-200 hover:border-indigo-500/60"
                          >
                            <Code2 className="h-3 w-3" />
                            تعديل الكود
                          </button>
                          <a
                            href={`/api/game-studio/projects/${encodeURIComponent(matchedProj.id)}/zip`}
                            className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-md border border-slate-700 bg-slate-900 px-2.5 text-[11px] font-medium text-slate-200 hover:border-amber-500/60"
                          >
                            <Download className="h-3 w-3" />
                            تحميل ZIP
                          </a>
                          <button
                            onClick={() => void handleSendGameToDiscord(matchedProj.id)}
                            disabled={sendingProjectId === matchedProj.id || !discordChannelId}
                            className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-md bg-sky-600 px-2.5 text-[11px] font-semibold text-white hover:bg-sky-500 disabled:opacity-45"
                          >
                            {sendingProjectId === matchedProj.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Send className="h-3 w-3" />
                            )}
                            إرسال لديسكورد
                          </button>
                        </div>
                      )}
                    </article>
                  );
                })()}
              </div>
            )}
          </section>

          {/* Existing Projects Grid */}
          <section className="rounded-2xl border border-slate-800/80 bg-[#0f121a] p-4 lg:col-span-12">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold text-white">المشاريع والألعاب المبنية</h2>
              <span className="text-xs text-slate-400 tabular-nums">{projects.length} مشروع</span>
            </div>
            {projects.length === 0 ? (
              <p className="text-xs text-slate-500">لا توجد مشاريع محفوظة بعد.</p>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {projects.map((p) => (
                  <div
                    key={p.id}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-slate-800 bg-[#0b0e15] p-3.5 transition-colors hover:border-slate-700"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="truncate text-xs font-bold text-white">{p.title}</h3>
                        <span className="shrink-0 font-mono text-[10px] text-indigo-400 tabular-nums">
                          v{p.currentVersion}
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-[11px] text-slate-400">{p.summary || 'مشروع متعدد الملفات'}</p>
                      <div className="mt-2 text-[10px] text-slate-500 tabular-nums">
                        {p.fileCount} ملف · {formatBytes(p.totalBytes)} · {p.formats.slice(0, 5).join(' ')}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {p.isWebPlayable && (
                        <button
                          onClick={() => {
                            setSelectedProjectId(p.id);
                            setLabMode('play');
                            setTab('lab');
                          }}
                          className="inline-flex h-7 items-center gap-1 rounded-md bg-emerald-600/90 px-2.5 text-[11px] font-medium text-white hover:bg-emerald-500"
                        >
                          <Play className="h-3 w-3" />
                          لعب
                        </button>
                      )}
                      <button
                        onClick={() => {
                          setSelectedProjectId(p.id);
                          setTab('editor');
                        }}
                        className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2.5 text-[11px] font-medium text-slate-200 hover:border-indigo-500/60"
                      >
                        <Code2 className="h-3 w-3" />
                        المحرك والكود
                      </button>
                      <a
                        href={`/api/game-studio/projects/${encodeURIComponent(p.id)}/zip`}
                        className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-md border border-slate-700 bg-slate-900 px-2.5 text-[11px] font-medium text-slate-200 hover:border-amber-500/60"
                      >
                        <Download className="h-3 w-3" />
                        ZIP
                      </a>
                      <button
                        onClick={() => void handleSendGameToDiscord(p.id)}
                        disabled={sendingProjectId === p.id || !discordChannelId}
                        title={discordChannelId ? 'إرسال اللعبة إلى ديسكورد' : 'بوت ديسكورد غير متصل'}
                        className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-md bg-sky-600/90 px-2.5 text-[11px] font-medium text-white hover:bg-sky-500 disabled:opacity-45"
                      >
                        {sendingProjectId === p.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Send className="h-3 w-3" />
                        )}
                        إرسال لديسكورد
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ── TAB 2: 3D ENGINE PREVIEW LAB & LIVE GAME PLAY ──────────────────── */}
      {tab === 'lab' && (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 bg-[#0b0e15] px-3 py-2">
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setLabMode('engine3d')}
                className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium ${
                  labMode === 'engine3d'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-900 text-slate-400 hover:text-white'
                }`}
              >
                <Box className="h-3.5 w-3.5" />
                معاينة المحرك 3D (أنيميشن وبحر وتضاريس ومباني)
              </button>
              <button
                onClick={() => setLabMode('play')}
                className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium ${
                  labMode === 'play'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-900 text-slate-400 hover:text-white'
                }`}
              >
                <Play className="h-3.5 w-3.5" />
                تشغيل لعبة مبنية
              </button>
            </div>

            {labMode === 'play' && (
              <div className="flex items-center gap-2">
                <select
                  value={selectedProjectId}
                  onChange={(e) => {
                    setSelectedProjectId(e.target.value);
                    setPreviewKey((k) => k + 1);
                  }}
                  className="h-8 rounded-lg border border-slate-700 bg-[#090b10] px-2 text-xs text-slate-100"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title} (v{p.currentVersion})
                    </option>
                  ))}
                </select>
                {projectDetail?.playUrl && (
                  <a
                    href={projectDetail.playUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-700 px-2.5 text-xs text-slate-200 hover:border-indigo-500/60"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    فتح بنافذة
                  </a>
                )}
              </div>
            )}
          </div>

          <div className="min-h-0 flex-1 bg-[#090b10]">
            {labMode === 'engine3d' ? (
              <EngineViewport3D />
            ) : projectDetail?.playUrl ? (
              <iframe
                key={`${projectDetail.id}_${previewKey}`}
                src={`${projectDetail.playUrl}?v=${projectDetail.currentVersion}&r=${previewKey}`}
                title={projectDetail.title}
                className="h-full w-full border-0 bg-black"
                sandbox="allow-scripts allow-same-origin allow-pointer-lock allow-forms"
              />
            ) : (
              <div className="flex h-full flex-col items-center justify-center p-6 text-center text-sm text-slate-400">
                اختر لعبة ويب قابلة للتشغيل أو ابدأ ببناء لعبة جديدة من تبويب "بناء ومراقبة".
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── TAB 3: ENGINE & CODE EDITOR + AI EDIT ──────────────────────────── */}
      {tab === 'editor' && (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {/* Top toolbar */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 bg-[#0b0e15] px-3 py-2">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedProjectId}
                onChange={(e) => setSelectedProjectId(e.target.value)}
                className="h-8 max-w-[240px] rounded-lg border border-slate-700 bg-[#090b10] px-2 text-xs text-slate-100"
              >
                {projects.length === 0 && <option value="">لا توجد مشاريع</option>}
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} · v{p.currentVersion}
                  </option>
                ))}
              </select>

              {projectDetail && (
                <>
                  <button
                    onClick={() => void handleSaveFile()}
                    disabled={saving || !dirty || activeFile?.isBinary}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-45"
                  >
                    {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                    حفظ{dirty ? ' *' : ''}
                  </button>

                  <div className="relative">
                    <button
                      onClick={() => setAssetMenuOpen((v) => !v)}
                      disabled={generatingAsset}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-700 bg-[#141824] px-2.5 text-xs font-medium text-slate-200 hover:border-amber-500/60"
                    >
                      {generatingAsset ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Box className="h-3.5 w-3.5 text-amber-400" />
                      )}
                      توليد أصل 3D / شيدر / صوت
                    </button>
                    {assetMenuOpen && (
                      <div className="absolute right-0 z-30 mt-1 w-56 rounded-xl border border-slate-700 bg-[#0f121a] p-1 shadow-2xl">
                        {ASSET_GEN_OPTIONS.map((opt) => (
                          <button
                            key={opt.id}
                            onClick={() => void handleGenerateAsset(opt.id)}
                            className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-right text-[11px] text-slate-200 hover:bg-indigo-600 hover:text-white"
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="relative">
                    <button
                      onClick={() => setHistoryOpen((v) => !v)}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-700 bg-[#141824] px-2.5 text-xs text-slate-200 hover:border-slate-500"
                    >
                      <History className="h-3.5 w-3.5" />
                      الإصدارات
                    </button>
                    {historyOpen && (
                      <div className="absolute right-0 z-30 mt-1 max-h-64 w-72 overflow-y-auto rounded-xl border border-slate-700 bg-[#0f121a] p-1.5 shadow-2xl">
                        {projectDetail.versions.map((v) => (
                          <div
                            key={v.version}
                            className="flex items-center justify-between gap-2 rounded-lg p-2 text-[11px] hover:bg-slate-800/70"
                          >
                            <div className="min-w-0">
                              <div className="font-mono font-bold text-indigo-300">v{v.version}</div>
                              <div className="truncate text-slate-400">{v.changeNote || 'تحديث'}</div>
                            </div>
                            {v.version < projectDetail.currentVersion && (
                              <button
                                onClick={() => void handleRollback(v.version)}
                                className="inline-flex shrink-0 items-center gap-1 rounded bg-amber-600/20 px-2 py-1 text-[10px] font-semibold text-amber-300 hover:bg-amber-600/40"
                              >
                                <RotateCcw className="h-3 w-3" />
                                استعادة
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>

            {projectDetail && (
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setShowPreviewSplit((v) => !v)}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-700 bg-[#141824] px-2.5 text-xs text-slate-200 hover:border-emerald-500/60"
                >
                  <Eye className="h-3.5 w-3.5" />
                  {showPreviewSplit ? 'إخفاء المعاينة' : 'إظهار المعاينة'}
                </button>
                <a
                  href={`/api/game-studio/projects/${encodeURIComponent(projectDetail.id)}/zip`}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-700 bg-[#141824] px-2.5 text-xs text-slate-200 hover:border-amber-500/60"
                >
                  <Download className="h-3.5 w-3.5" />
                  ZIP
                </a>
              </div>
            )}
          </div>

          {!projectDetail ? (
            <div className="flex flex-1 items-center justify-center text-sm text-slate-500">
              {loadingDetail ? 'جاري تحميل المشروع...' : 'اختر مشروعاً من القائمة أو ابنِ لعبة جديدة.'}
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
              {/* File Tree Sidebar */}
              <aside className="flex max-h-48 w-full shrink-0 flex-col border-b border-slate-800/80 bg-[#0d1017] md:max-h-none md:w-60 md:border-b-0 md:border-l">
                <div className="flex items-center justify-between border-b border-slate-800/80 px-3 py-2 text-[11px] font-bold text-slate-300">
                  <span className="flex items-center gap-1.5">
                    <FolderOpen className="h-3.5 w-3.5 text-amber-400" />
                    الملفات ({projectDetail.files.length})
                  </span>
                  <button
                    onClick={() => setNewFileOpen((v) => !v)}
                    title="إنشاء ملف بأي صيغة"
                    className="rounded p-1 text-indigo-400 hover:bg-indigo-500/20"
                  >
                    <FilePlus2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                {newFileOpen && (
                  <div className="flex gap-1 border-b border-slate-800 p-2">
                    <input
                      dir="ltr"
                      value={newFileName}
                      onChange={(e) => setNewFileName(e.target.value)}
                      placeholder="path/file.ext"
                      className="min-w-0 flex-1 rounded border border-slate-700 bg-[#090b10] px-2 py-1 font-mono text-[11px] text-white"
                    />
                    <button
                      onClick={() => void handleCreateFile()}
                      className="rounded bg-indigo-600 px-2 py-1 text-[10px] font-bold text-white"
                    >
                      إضافة
                    </button>
                  </div>
                )}

                <div className="flex-1 overflow-y-auto p-1.5">
                  {projectDetail.files.map((f) => {
                    const active = f.path === selectedFilePath;
                    return (
                      <div
                        key={f.path}
                        className={`group flex items-center justify-between gap-1 rounded-lg px-2 py-1.5 text-[11px] transition-colors ${
                          active
                            ? 'bg-indigo-600/25 text-indigo-200'
                            : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-100'
                        }`}
                      >
                        <button
                          onClick={() => handleSelectFile(f)}
                          dir="ltr"
                          className="flex min-w-0 flex-1 items-center gap-1.5 truncate text-left font-mono"
                        >
                          <FileCode2 className="h-3.5 w-3.5 shrink-0 opacity-70" />
                          <span className="truncate">{f.path}</span>
                        </button>
                        <span className="shrink-0 font-mono text-[9px] text-slate-600 group-hover:hidden tabular-nums">
                          {formatBytes(f.bytes)}
                        </span>
                        {projectDetail.files.length > 1 && (
                          <button
                            onClick={() => void handleDeleteFile(f.path)}
                            title="حذف الملف"
                            className="hidden shrink-0 text-rose-400 hover:text-rose-300 group-hover:block"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </aside>

              {/* Center Code Editor + Tiro AI Edit Bar */}
              <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                {/* Inline AI edit instruction bar */}
                <div className="flex shrink-0 items-center gap-2 border-b border-slate-800/80 bg-[#0b0e15] px-3 py-2">
                  <Sparkles className="h-4 w-4 shrink-0 text-indigo-400" />
                  <input
                    value={aiEditPrompt}
                    onChange={(e) => setAiEditPrompt(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleAiEdit();
                    }}
                    placeholder="اطلب من تيرو تعديل الكود أو إضافة أنيميشن، بحر، مباني، مهام قصة، أسلحة..."
                    className="min-w-0 flex-1 bg-transparent text-xs text-slate-100 placeholder-slate-500 focus:outline-none"
                  />
                  <button
                    onClick={() => void handleAiEdit()}
                    disabled={aiEditing || aiEditPrompt.trim().length < 3}
                    className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-[11px] font-semibold text-white hover:bg-indigo-500 disabled:opacity-45"
                  >
                    {aiEditing ? <Loader2 className="h-3 w-3 animate-spin" /> : <Wand2 className="h-3 w-3" />}
                    عدّل بالذكاء
                  </button>
                </div>

                {syntaxWarning && (
                  <div className="flex shrink-0 items-center gap-2 border-b border-amber-500/40 bg-amber-950/30 px-3 py-1.5 font-mono text-[11px] text-amber-300">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{syntaxWarning}</span>
                  </div>
                )}

                <div className="min-h-0 flex-1 overflow-auto bg-[#07090e]">
                  {activeFile?.isBinary ? (
                    <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
                      {['.png', '.jpg', '.jpeg', '.webp'].includes(activeFile.ext) ? (
                        <img
                          src={`/api/game-studio/projects/${encodeURIComponent(projectDetail.id)}/file-raw?path=${encodeURIComponent(activeFile.path)}`}
                          alt={activeFile.path}
                          className="max-h-72 rounded-xl border border-slate-700 bg-slate-900"
                        />
                      ) : ['.wav', '.mp3', '.ogg'].includes(activeFile.ext) ? (
                        <audio
                          controls
                          src={`/api/game-studio/projects/${encodeURIComponent(projectDetail.id)}/file-raw?path=${encodeURIComponent(activeFile.path)}`}
                        />
                      ) : null}
                      <div className="font-mono text-xs text-slate-300">{activeFile.path}</div>
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        ملف ثنائي · {formatBytes(activeFile.bytes)}
                      </div>
                      <a
                        href={`/api/game-studio/projects/${encodeURIComponent(projectDetail.id)}/file-raw?path=${encodeURIComponent(activeFile.path)}`}
                        download
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-700 px-3 text-xs text-slate-200 hover:bg-slate-800"
                      >
                        <Download className="h-3.5 w-3.5" />
                        تنزيل الملف
                      </a>
                    </div>
                  ) : activeFile?.tooLarge ? (
                    <div className="flex h-full items-center justify-center p-6 text-xs text-slate-400">
                      حجم الملف كبير للتحرير المباشر ({formatBytes(activeFile.bytes)}). استخدم زر تنزيل ZIP.
                    </div>
                  ) : (
                    <textarea
                      dir="ltr"
                      spellCheck={false}
                      value={editorContent}
                      onChange={(e) => {
                        setEditorContent(e.target.value);
                        setDirty(true);
                      }}
                      className="h-full w-full resize-none bg-[#07090e] p-3 font-mono text-[12px] leading-relaxed text-slate-100 focus:outline-none"
                    />
                  )}
                </div>
              </div>

              {/* Right Split Live Game Preview */}
              {showPreviewSplit && projectDetail.isWebPlayable && projectDetail.playUrl && (
                <div className="flex h-64 w-full shrink-0 flex-col border-t border-slate-800/80 bg-black md:h-auto md:w-[40%] md:border-t-0 md:border-r">
                  <div className="flex shrink-0 items-center justify-between border-b border-slate-800 bg-[#0b0e15] px-2.5 py-1.5 text-[11px] text-slate-400">
                    <span className="font-semibold text-emerald-400">تشغيل مباشر</span>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => setPreviewKey((k) => k + 1)}
                        className="rounded p-1 text-slate-300 hover:bg-slate-800"
                        title="إعادة تشغيل المعاينة"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                      </button>
                      <a
                        href={projectDetail.playUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded p-1 text-slate-300 hover:bg-slate-800"
                        title="فتح بملء الشاشة"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  </div>
                  <iframe
                    key={`${projectDetail.id}_split_${previewKey}`}
                    src={`${projectDetail.playUrl}?v=${projectDetail.currentVersion}&r=${previewKey}`}
                    title="Live Game Preview"
                    className="h-full w-full border-0 bg-black"
                    sandbox="allow-scripts allow-same-origin allow-pointer-lock allow-forms"
                  />
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ── TAB 4: TRAINING CURRICULUM & ALL FILE FORMATS ───────────────────── */}
      {tab === 'training' && (
        <div className="flex-1 space-y-5 overflow-y-auto p-4">
          {/* Self-Learning Mistakes & Fixes Memory */}
          <section className="rounded-2xl border border-emerald-500/30 bg-[#0f121a] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-white">التعلم الذاتي من أخطاء الألعاب ({learnedLessons.length} درس)</h2>
                <p className="text-xs text-slate-400">
                  كل مرة تبلغ تيرو عن خطأ أو تطلب إصلاحه في ديسكورد أو هنا، يحفظ القاعدة تلقائياً ليتطور ولا يكررها في الألعاب القادمة.
                </p>
              </div>
            </div>
            <div className="mb-3 grid grid-cols-1 gap-2 md:grid-cols-12">
              <input
                value={newLessonError}
                onChange={(e) => setNewLessonError(e.target.value)}
                placeholder="الخطأ الذي حصل (مثال: السيارة تطير فوق الأرضية)"
                className="h-9 rounded-lg border border-slate-800 bg-[#090b10] px-3 text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500/60 focus:outline-none md:col-span-5"
              />
              <input
                value={newLessonFix}
                onChange={(e) => setNewLessonFix(e.target.value)}
                placeholder="القاعدة الصحيحة (مثال: اربط ارتفاع السيارة بـ groundHeightAt دائماً)"
                className="h-9 rounded-lg border border-slate-800 bg-[#090b10] px-3 text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500/60 focus:outline-none md:col-span-5"
              />
              <button
                onClick={() => void handleAddGameLesson()}
                disabled={savingLesson}
                className="h-9 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-50 md:col-span-2"
              >
                {savingLesson ? 'حفظ...' : 'علّم تيرو'}
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              {learnedLessons.map((ls) => (
                <div
                  key={ls.id}
                  className="flex items-start justify-between gap-2 rounded-xl border border-slate-800 bg-[#0b0e15] p-2.5 text-[11px]"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-semibold text-amber-300">الخطأ: {ls.error_pattern}</div>
                    <div className="text-slate-300">القاعدة: {ls.fix_rule}</div>
                    <div className="font-mono text-[10px] text-slate-500">
                      طُبّق {ls.times_applied} مرة · {ls.source}
                    </div>
                  </div>
                  <button
                    onClick={() => void handleDeleteGameLesson(ls.id)}
                    title="حذف الدرس"
                    className="shrink-0 rounded p-1 text-slate-500 hover:bg-rose-950/50 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </section>

          <section>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-white">وحدات تدريب محرك تيرو (الأنيميشن، البحر، التضاريس، المباني، القصة والتدفق)</h2>
                <p className="text-xs text-slate-400">
                  هذه الوحدات تُحقن تلقائياً أثناء بناء الألعاب، ويمكنك أيضاً حقن أي وحدة يدوياً داخل مشروعك الحالي.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {trainingModules.map((mod) => {
                const expanded = expandedModuleId === mod.id;
                return (
                  <article
                    key={mod.id}
                    className="flex flex-col gap-2.5 rounded-2xl border border-slate-800/80 bg-[#0f121a] p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-xs font-bold text-white">{mod.titleAr}</h3>
                        <p className="mt-0.5 font-mono text-[10px] text-indigo-400">{mod.targetFile}</p>
                      </div>
                      <span className="shrink-0 text-[10px] text-slate-500">{mod.category}</span>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-400">{mod.summaryAr}</p>
                    <ul className="space-y-1 text-[11px] text-slate-300">
                      {mod.principles.map((p, idx) => (
                        <li key={idx} className="flex gap-1.5">
                          <span className="text-indigo-400">·</span>
                          <span>{p}</span>
                        </li>
                      ))}
                    </ul>
                    <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
                      <button
                        onClick={() => setExpandedModuleId(expanded ? '' : mod.id)}
                        className="h-7 rounded-md border border-slate-700 bg-slate-900 px-2.5 text-[11px] text-slate-200 hover:border-slate-500"
                      >
                        {expanded ? 'إخفاء الكود' : 'عرض الكود'}
                      </button>
                      <button
                        onClick={() => void handleInjectTrainingModule(mod)}
                        className="h-7 rounded-md bg-indigo-600 px-2.5 text-[11px] font-semibold text-white hover:bg-indigo-500"
                      >
                        حقن داخل المشروع المحدد
                      </button>
                    </div>
                    {expanded && (
                      <pre
                        dir="ltr"
                        className="max-h-56 overflow-auto rounded-lg border border-slate-800 bg-[#07090e] p-2.5 font-mono text-[10px] leading-relaxed text-indigo-200"
                      >
                        {mod.codeSnippet}
                      </pre>
                    )}
                  </article>
                );
              })}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-800/80 bg-[#0f121a] p-4">
            <h2 className="mb-1 text-sm font-bold text-white">صيغ الملفات المدعومة بالكامل ({formats.length} صيغة)</h2>
            <p className="mb-3 text-xs text-slate-400">
              يستطيع تيرو توليد وتحرير جميع ملفات الويب، المجسمات 3D، الشيدرات، التكسترات، الصوتيات، وقواعد البيانات ومحركات Unity وGodot وUnreal وC++.
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {formats.map((f) => (
                <div
                  key={f.ext}
                  className="flex items-start gap-2.5 rounded-xl border border-slate-800/80 bg-[#0b0e15] p-2.5"
                >
                  <span
                    dir="ltr"
                    className="shrink-0 rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-300"
                  >
                    {f.ext}
                  </span>
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-slate-200">{f.label}</div>
                    <div className="text-[10px] text-slate-500">{f.descriptionAr}</div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
