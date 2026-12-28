import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Brush,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Eraser,
  Eye,
  EyeOff,
  FlipHorizontal,
  FlipVertical,
  FolderOpen,
  ImagePlus,
  Layers,
  ListChecks,
  Loader2,
  Lock,
  MousePointer2,
  Pipette,
  Play,
  Redo2,
  Save,
  Scissors,
  Search,
  Send,
  Shapes,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  Type,
  Undo2,
  Unlock,
  Upload,
  Wand2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  BLEND_MODES,
  CANVAS_PRESETS,
  DEFAULT_FILTERS,
  EXPORT_FORMATS,
  THUMBNAIL_TEMPLATES,
  buildCssFilter,
  injectGoogleFontLink,
  makeLayerId,
  type CustomFontItem,
  type FontCatalogItem,
  type PsBlendMode,
  type PsDocument,
  type PsLayer,
  type PsShapeType,
  type PsTool,
} from './photoshopTypes';

type RightTab = 'layers' | 'props' | 'web' | 'thumbs' | 'jobs' | 'fonts';

interface DiscordTargetChannel {
  id: string;
  label: string;
  guildId: string | null;
  guildName: string;
  kind: 'text' | 'announcement' | 'dm';
}

interface ThumbJobLog {
  id: number;
  phase: string;
  message: string;
  created_at: string;
}

interface ThumbJobSnapshot {
  id: number;
  job_id: string;
  step_index: number;
  phase: string;
  label: string;
  project_json: string;
  preview_data_url: string;
  created_at: string;
}

interface ThumbJobItem {
  id: string;
  title: string;
  prompt: string;
  status: string;
  phase_note: string;
  progress: number;
  channel_id: string;
  discord_status: string;
  preview_data_url: string;
  project_json: string;
  youtube_refs_json?: string;
  critique_json?: string;
  character_names_json?: string;
  error: string;
  created_at: string;
  updated_at: string;
  logs: ThumbJobLog[];
}

interface ParsedYouTubeRef {
  videoId: string;
  title: string;
  thumbnailUrl: string;
  watchUrl: string;
}

interface ParsedThumbCritique {
  score?: number;
  passed?: boolean;
  round?: number;
  missing?: string[];
  fixesApplied?: string[];
  summaryAr?: string;
  provider?: string;
  ytAvgContrast?: number;
  ytAvgSaturation?: number;
  draftContrast?: number;
  draftSaturation?: number;
}

interface WebImgItem {
  id: string;
  title: string;
  url: string;
  thumbnailUrl: string;
  width: number;
  height: number;
  source: string;
}

interface SavedProjectRow {
  id: string;
  title: string;
  width: number;
  height: number;
  is_thumbnail: number;
  preview_data_url: string;
  updated_at: string;
}

const INITIAL_DOC: PsDocument = {
  title: 'تصميم جديد — TIRO Photoshop',
  width: 1280,
  height: 720,
  isThumbnail: true,
  bgType: 'gradient',
  bgColor: '#0c1020',
  bgGradientEnd: '#1e1b4b',
  bgGradientAngle: 135,
  vignette: 0.35,
  layers: [
    {
      id: 'lyr_welcome_badge',
      name: 'شارة',
      type: 'shape',
      visible: true,
      locked: false,
      opacity: 1,
      blendMode: 'source-over',
      x: 640,
      y: 205,
      width: 240,
      height: 54,
      rotation: 0,
      filters: { ...DEFAULT_FILTERS },
      shape: 'badge',
      fillColor: '#f59e0b',
      fillGradientEnd: '#ea580c',
      borderColor: '#ffffff',
      borderWidth: 3,
      borderRadius: 14,
    },
    {
      id: 'lyr_welcome_sub',
      name: 'عنوان الشارة',
      type: 'text',
      visible: true,
      locked: false,
      opacity: 1,
      blendMode: 'source-over',
      x: 640,
      y: 205,
      width: 220,
      height: 44,
      rotation: 0,
      filters: { ...DEFAULT_FILTERS },
      text: 'TIRO STUDIO',
      fontFamily: 'Anton',
      fontSize: 32,
      fontWeight: '400',
      color: '#ffffff',
      strokeColor: '#000000',
      strokeWidth: 4,
      shadowColor: '#000000',
      shadowBlur: 8,
      shadowOffsetX: 0,
      shadowOffsetY: 2,
      align: 'center',
      dir: 'ltr',
      lineHeight: 1.1,
      letterSpacing: 1.5,
    },
    {
      id: 'lyr_welcome_title',
      name: 'العنوان الرئيسي',
      type: 'text',
      visible: true,
      locked: false,
      opacity: 1,
      blendMode: 'source-over',
      x: 640,
      y: 360,
      width: 1000,
      height: 150,
      rotation: 0,
      filters: { ...DEFAULT_FILTERS },
      text: 'محرر الصور والصور المصغرة',
      fontFamily: 'Cairo',
      fontSize: 84,
      fontWeight: '900',
      color: '#ffffff',
      strokeColor: '#000000',
      strokeWidth: 12,
      shadowColor: '#6366f1',
      shadowBlur: 28,
      shadowOffsetX: 0,
      shadowOffsetY: 8,
      align: 'center',
      dir: 'rtl',
      lineHeight: 1.15,
      letterSpacing: 0,
    },
    {
      id: 'lyr_welcome_desc',
      name: 'وصف',
      type: 'text',
      visible: true,
      locked: false,
      opacity: 0.92,
      blendMode: 'source-over',
      x: 640,
      y: 470,
      width: 820,
      height: 60,
      rotation: 0,
      filters: { ...DEFAULT_FILTERS },
      text: 'ابحث عن صور الويب · أزل الخلفية · حمّل أي خط · صدّر بكل الصيغ',
      fontFamily: 'Tajawal',
      fontSize: 32,
      fontWeight: '700',
      color: '#e2e8f0',
      strokeColor: '#000000',
      strokeWidth: 5,
      shadowColor: '#000000',
      shadowBlur: 14,
      shadowOffsetX: 0,
      shadowOffsetY: 4,
      align: 'center',
      dir: 'rtl',
      lineHeight: 1.2,
      letterSpacing: 0,
    },
  ],
};

function drawShapeOnContext(ctx: CanvasRenderingContext2D, lyr: PsLayer) {
  const hw = lyr.width / 2;
  const hh = lyr.height / 2;
  const shape = lyr.shape || 'rect';

  let fill: string | CanvasGradient = lyr.fillColor || '#6366f1';
  if (lyr.fillGradientEnd) {
    const g = ctx.createLinearGradient(-hw, -hh, hw, hh);
    g.addColorStop(0, lyr.fillColor || '#6366f1');
    g.addColorStop(1, lyr.fillGradientEnd);
    fill = g;
  }

  ctx.beginPath();
  if (shape === 'circle') {
    ctx.ellipse(0, 0, Math.abs(hw), Math.abs(hh), 0, 0, Math.PI * 2);
  } else if (shape === 'arrow') {
    const bodyH = hh * 0.42;
    const headX = hw * 0.25;
    ctx.moveTo(-hw, -bodyH);
    ctx.lineTo(headX, -bodyH);
    ctx.lineTo(headX, -hh);
    ctx.lineTo(hw, 0);
    ctx.lineTo(headX, hh);
    ctx.lineTo(headX, bodyH);
    ctx.lineTo(-hw, bodyH);
    ctx.closePath();
  } else if (shape === 'line') {
    ctx.moveTo(-hw, 0);
    ctx.lineTo(hw, 0);
    ctx.strokeStyle = lyr.fillColor || '#ffffff';
    ctx.lineWidth = Math.max(2, lyr.borderWidth || 6);
    ctx.lineCap = 'round';
    ctx.stroke();
    return;
  } else {
    const r = Math.min(lyr.borderRadius ?? (shape === 'badge' ? 14 : 8), Math.abs(hw), Math.abs(hh));
    ctx.roundRect(-hw, -hh, lyr.width, lyr.height, Math.max(0, r));
  }

  ctx.fillStyle = fill;
  ctx.fill();

  if (lyr.borderWidth && lyr.borderWidth > 0) {
    ctx.lineWidth = lyr.borderWidth;
    ctx.strokeStyle = lyr.borderColor || '#ffffff';
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
}

function drawDocumentToCanvas(
  canvas: HTMLCanvasElement,
  doc: PsDocument,
  imgCache: Map<string, HTMLImageElement>,
  selectedId: string | null,
  showHandles: boolean
) {
  canvas.width = doc.width;
  canvas.height = doc.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, doc.width, doc.height);

  // Background
  if (doc.bgType === 'solid') {
    ctx.fillStyle = doc.bgColor;
    ctx.fillRect(0, 0, doc.width, doc.height);
  } else if (doc.bgType === 'gradient') {
    const rad = ((doc.bgGradientAngle || 135) * Math.PI) / 180;
    const cx = doc.width / 2;
    const cy = doc.height / 2;
    const len = Math.hypot(doc.width, doc.height) / 2;
    const grad = ctx.createLinearGradient(
      cx - Math.cos(rad) * len,
      cy - Math.sin(rad) * len,
      cx + Math.cos(rad) * len,
      cy + Math.sin(rad) * len
    );
    grad.addColorStop(0, doc.bgColor);
    grad.addColorStop(1, doc.bgGradientEnd);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, doc.width, doc.height);
  }

  // Layers
  for (const lyr of doc.layers) {
    if (!lyr.visible) continue;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, lyr.opacity));
    ctx.globalCompositeOperation = lyr.blendMode || 'source-over';
    ctx.filter = buildCssFilter(lyr.filters || DEFAULT_FILTERS);

    ctx.translate(lyr.x, lyr.y);
    ctx.rotate(((lyr.rotation || 0) * Math.PI) / 180);
    ctx.scale(lyr.flipX ? -1 : 1, lyr.flipY ? -1 : 1);

    if ((lyr.type === 'image' || lyr.type === 'paint') && lyr.src) {
      const img = imgCache.get(lyr.src);
      if (img && img.complete && img.naturalWidth > 0) {
        ctx.drawImage(img, -lyr.width / 2, -lyr.height / 2, lyr.width, lyr.height);
      }
    } else if (lyr.type === 'shape') {
      drawShapeOnContext(ctx, lyr);
    } else if (lyr.type === 'text') {
      const fontSize = lyr.fontSize || 64;
      const weight = lyr.fontWeight || '700';
      const family = lyr.fontFamily || 'Cairo';
      ctx.font = `${weight} ${fontSize}px "${family}", sans-serif`;
      ctx.textAlign = lyr.align || 'center';
      ctx.textBaseline = 'middle';
      ctx.direction = lyr.dir || 'rtl';

      const lines = (lyr.text || '').split('\n');
      const lh = fontSize * (lyr.lineHeight || 1.15);
      const startY = -((lines.length - 1) * lh) / 2;

      ctx.shadowColor = lyr.shadowColor || 'transparent';
      ctx.shadowBlur = lyr.shadowBlur || 0;
      ctx.shadowOffsetX = lyr.shadowOffsetX || 0;
      ctx.shadowOffsetY = lyr.shadowOffsetY || 0;

      lines.forEach((line, i) => {
        const y = startY + i * lh;
        if (lyr.strokeWidth && lyr.strokeWidth > 0) {
          ctx.lineWidth = lyr.strokeWidth;
          ctx.strokeStyle = lyr.strokeColor || '#000000';
          ctx.lineJoin = 'round';
          ctx.miterLimit = 2;
          ctx.strokeText(line, 0, y);
        }
        ctx.fillStyle = lyr.color || '#ffffff';
        ctx.fillText(line, 0, y);
      });
    }

    ctx.restore();
  }

  // Vignette overlay
  if (doc.vignette > 0) {
    ctx.save();
    const cx = doc.width / 2;
    const cy = doc.height / 2;
    const r = Math.hypot(cx, cy);
    const vg = ctx.createRadialGradient(cx, cy, r * 0.38, cx, cy, r);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, `rgba(0,0,0,${Math.min(0.9, doc.vignette)})`);
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, doc.width, doc.height);
    ctx.restore();
  }

  // Selection transform box (editor overlay only, skipped when exporting)
  if (showHandles && selectedId) {
    const sel = doc.layers.find((l) => l.id === selectedId);
    if (sel && sel.visible) {
      ctx.save();
      ctx.translate(sel.x, sel.y);
      ctx.rotate(((sel.rotation || 0) * Math.PI) / 180);
      const hw = sel.width / 2;
      const hh = sel.height / 2;
      ctx.strokeStyle = '#6366f1';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([7, 5]);
      ctx.strokeRect(-hw, -hh, sel.width, sel.height);
      ctx.setLineDash([]);

      // Corner resize handles
      const corners = [
        [-hw, -hh],
        [hw, -hh],
        [hw, hh],
        [-hw, hh],
      ];
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#4f46e5';
      ctx.lineWidth = 2;
      for (const [cx, cy] of corners) {
        ctx.beginPath();
        ctx.rect(cx - 7, cy - 7, 14, 14);
        ctx.fill();
        ctx.stroke();
      }
      // Rotation knob above top edge
      ctx.beginPath();
      ctx.moveTo(0, -hh);
      ctx.lineTo(0, -hh - 30);
      ctx.strokeStyle = '#6366f1';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -hh - 36, 8, 0, Math.PI * 2);
      ctx.fillStyle = '#f59e0b';
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }
}

export default function PhotoshopStudio() {
  const [doc, setDoc] = useState<PsDocument>(INITIAL_DOC);
  const [history, setHistory] = useState<PsDocument[]>([]);
  const [future, setFuture] = useState<PsDocument[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>('lyr_welcome_title');
  const [tool, setTool] = useState<PsTool>('select');
  const [activeShapeType, setActiveShapeType] = useState<PsShapeType>('rect');
  const [brushColor, setBrushColor] = useState('#f59e0b');
  const [brushSize, setBrushSize] = useState(14);
  const [bgTolerance, setBgTolerance] = useState(36);
  const [bgFeather, setBgFeather] = useState(18);
  const [zoom, setZoom] = useState(0.68);
  const [rightTab, setRightTab] = useState<RightTab>('layers');

  // Menus & Notices
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [savedProjects, setSavedProjects] = useState<SavedProjectRow[]>([]);
  const [notice, setNotice] = useState('');
  const [busyBg, setBusyBg] = useState(false);

  // Fonts state
  const [builtInFonts, setBuiltInFonts] = useState<FontCatalogItem[]>([]);
  const [customFonts, setCustomFonts] = useState<CustomFontItem[]>([]);
  const [fontSearch, setFontSearch] = useState('');
  const [newFontName, setNewFontName] = useState('');
  const [loadingFont, setLoadingFont] = useState(false);

  // Web image search state
  const [webQuery, setWebQuery] = useState('sports car neon');
  const [webResults, setWebResults] = useState<WebImgItem[]>([]);
  const [searchingWeb, setSearchingWeb] = useState(false);

  // Thumbnail AI generator (ONLY for thumbnails!)
  const [thumbPrompt, setThumbPrompt] = useState('');
  const [generatingThumb, setGeneratingThumb] = useState(false);

  // Discord delivery & live multi-request thumbnail queue
  const [discordConnected, setDiscordConnected] = useState(false);
  const [discordTargets, setDiscordTargets] = useState<DiscordTargetChannel[]>([]);
  const [discordChannelId, setDiscordChannelId] = useState('');
  const [sendThumbToDiscord, setSendThumbToDiscord] = useState(true);
  const [sendingCanvasDiscord, setSendingCanvasDiscord] = useState(false);
  const [sendingThumbJobId, setSendingThumbJobId] = useState('');
  const [thumbJobs, setThumbJobs] = useState<ThumbJobItem[]>([]);
  const [activeThumbJobId, setActiveThumbJobId] = useState('');
  const [thumbJobPrompt, setThumbJobPrompt] = useState('');
  const [thumbJobUseAi, setThumbJobUseAi] = useState(false);
  const [launchingThumbJob, setLaunchingThumbJob] = useState(false);
  const [watchLiveOnCanvas, setWatchLiveOnCanvas] = useState(true);
  const [thumbSnapshots, setThumbSnapshots] = useState<ThumbJobSnapshot[]>([]);
  const [replayingSteps, setReplayingSteps] = useState(false);
  const [activeReplayStep, setActiveReplayStep] = useState(-1);
  const [ytTrainTopic, setYtTrainTopic] = useState('');
  const [ytTraining, setYtTraining] = useState(false);
  const [ytTrainNotice, setYtTrainNotice] = useState('');
  const lastLiveSyncedJsonRef = useRef('');
  const replayTimerRef = useRef<number | null>(null);

  // Tiro AI command bar
  const [aiCmd, setAiCmd] = useState('');
  const [aiBusy, setAiBusy] = useState(false);

  // Canvas & painting refs
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const fontFileInputRef = useRef<HTMLInputElement | null>(null);
  const [renderTick, setRenderTick] = useState(0);

  const dragRef = useRef<{
    mode: 'move' | 'scale' | 'rotate' | 'paint';
    startX: number;
    startY: number;
    origLayer?: PsLayer;
    paintCanvas?: HTMLCanvasElement;
    paintLayerId?: string;
    lastPx?: number;
    lastPy?: number;
  } | null>(null);

  const flash = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(''), 3400);
  }, []);

  const commitDoc = useCallback((updater: PsDocument | ((prev: PsDocument) => PsDocument)) => {
    setDoc((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      setHistory((h) => [...h.slice(-24), prev]);
      setFuture([]);
      return next;
    });
  }, []);

  const undo = useCallback(() => {
    setHistory((h) => {
      if (!h.length) return h;
      const prev = h[h.length - 1];
      setFuture((f) => [doc, ...f.slice(0, 24)]);
      setDoc(prev);
      return h.slice(0, -1);
    });
  }, [doc]);

  const redo = useCallback(() => {
    setFuture((f) => {
      if (!f.length) return f;
      const next = f[0];
      setHistory((h) => [...h.slice(-24), doc]);
      setDoc(next);
      return f.slice(1);
    });
  }, [doc]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'TEXTAREA') {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        e.preventDefault();
        redo();
      } else if (e.key.toLowerCase() === 'v') {
        setTool('select');
      } else if (e.key.toLowerCase() === 't') {
        setTool('text');
      } else if (e.key.toLowerCase() === 'b') {
        setTool('brush');
      } else if (e.key.toLowerCase() === 'e') {
        setTool('eraser');
      } else if (e.key.toLowerCase() === 'w') {
        setTool('wand');
      } else if (e.key.toLowerCase() === 'i') {
        setTool('eyedropper');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  const fetchThumbJobs = useCallback(async () => {
    try {
      const res = await fetch('/api/photoshop/thumbnail-jobs');
      const data = await res.json();
      if (data?.ok && Array.isArray(data.jobs)) {
        setThumbJobs(data.jobs);
        setActiveThumbJobId((prev) => {
          if (prev && data.jobs.some((j: ThumbJobItem) => j.id === prev)) return prev;
          return data.jobs[0]?.id || '';
        });
      }
    } catch {
      // ignore poll errors
    }
  }, []);

  // Load initial fonts, Discord targets & thumbnail jobs
  useEffect(() => {
    injectGoogleFontLink('Lalezar', '400');
    injectGoogleFontLink('Anton', '400');
    injectGoogleFontLink('Tajawal', '400;700;900');
    fetch('/api/photoshop/fonts')
      .then((r) => r.json())
      .then((data) => {
        if (data?.ok) {
          setBuiltInFonts(data.builtIn || []);
          const custom: CustomFontItem[] = data.custom || [];
          setCustomFonts(custom);
          custom.forEach((cf) => injectGoogleFontLink(cf.family, cf.weights, cf.css_url));
        }
      })
      .catch(() => {});
    fetch('/api/discord-delivery/targets')
      .then((r) => r.json())
      .then((data) => {
        if (data?.ok) {
          const targets: DiscordTargetChannel[] = Array.isArray(data.targets) ? data.targets : [];
          setDiscordConnected(Boolean(data.connected));
          setDiscordTargets(targets);
          setDiscordChannelId((prev) => {
            if (prev && targets.some((t) => t.id === prev)) return prev;
            return targets[0]?.id || '';
          });
        }
      })
      .catch(() => {});
    void fetchThumbJobs();
    try {
      const urlJob = new URLSearchParams(window.location.search).get('job');
      if (urlJob && urlJob.startsWith('thm_')) {
        setActiveThumbJobId(urlJob);
        setRightTab('jobs');
        setWatchLiveOnCanvas(true);
      }
    } catch {
      // ignore
    }
  }, [fetchThumbJobs]);

  const hasActiveThumbJobs = useMemo(
    () => thumbJobs.some((j) => ['queued', 'planning', 'assets', 'composing', 'upgrade'].includes(j.status)),
    [thumbJobs]
  );

  useEffect(() => {
    if (!hasActiveThumbJobs) return;
    const id = window.setInterval(() => {
      void fetchThumbJobs();
    }, 950);
    return () => window.clearInterval(id);
  }, [hasActiveThumbJobs, fetchThumbJobs]);

  const activeThumbJob = useMemo(
    () => thumbJobs.find((j) => j.id === activeThumbJobId) || thumbJobs[0] || null,
    [thumbJobs, activeThumbJobId]
  );

  // Load step-by-step snapshots for the selected job (so user can watch/replay bg removal, font & FX!)
  const fetchJobSnapshots = useCallback(async (jobId: string) => {
    if (!jobId) {
      setThumbSnapshots([]);
      return;
    }
    try {
      const res = await fetch(`/api/photoshop/thumbnail-jobs/${encodeURIComponent(jobId)}/snapshots`);
      const data = await res.json();
      if (data?.ok && Array.isArray(data.snapshots)) {
        setThumbSnapshots(data.snapshots);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (!activeThumbJob?.id) {
      setThumbSnapshots([]);
      return;
    }
    void fetchJobSnapshots(activeThumbJob.id);
  }, [activeThumbJob?.id, activeThumbJob?.progress, activeThumbJob?.status, fetchJobSnapshots]);

  // LIVE WATCH: automatically push Tiro's live Photoshop layers straight onto the main canvas as he builds!
  useEffect(() => {
    if (!watchLiveOnCanvas || replayingSteps || !activeThumbJob?.project_json) return;
    const isRunning = ['queued', 'planning', 'assets', 'composing', 'upgrade'].includes(activeThumbJob.status);
    if (activeThumbJob.project_json === lastLiveSyncedJsonRef.current) return;
    if (!isRunning && activeThumbJob.status !== 'completed') return;
    if (activeThumbJob.status === 'completed' && !lastLiveSyncedJsonRef.current) return;
    try {
      const parsed = JSON.parse(activeThumbJob.project_json) as PsDocument;
      if (parsed && Array.isArray(parsed.layers)) {
        lastLiveSyncedJsonRef.current = activeThumbJob.project_json;
        parsed.layers.forEach((l) => {
          if (l.type === 'text' && l.fontFamily) injectGoogleFontLink(l.fontFamily);
        });
        setDoc({ ...parsed, isThumbnail: true });
      }
    } catch {
      // ignore incomplete JSON
    }
  }, [watchLiveOnCanvas, replayingSteps, activeThumbJob?.id, activeThumbJob?.status, activeThumbJob?.project_json]);

  useEffect(() => {
    return () => {
      if (replayTimerRef.current) window.clearTimeout(replayTimerRef.current);
    };
  }, []);

  const applySnapshotToCanvas = useCallback((snap: ThumbJobSnapshot) => {
    try {
      const parsed = JSON.parse(snap.project_json) as PsDocument;
      if (parsed && Array.isArray(parsed.layers)) {
        parsed.layers.forEach((l) => {
          if (l.type === 'text' && l.fontFamily) injectGoogleFontLink(l.fontFamily);
        });
        setDoc({ ...parsed, isThumbnail: true });
        setSelectedId(parsed.layers[parsed.layers.length - 1]?.id || null);
        flash(snap.label);
      }
    } catch {
      // ignore
    }
  }, [flash]);

  const handleReplaySnapshots = useCallback(() => {
    if (thumbSnapshots.length === 0) return;
    if (replayTimerRef.current) window.clearTimeout(replayTimerRef.current);
    setReplayingSteps(true);
    let idx = 0;
    const stepNext = () => {
      if (idx >= thumbSnapshots.length) {
        setReplayingSteps(false);
        setActiveReplayStep(-1);
        return;
      }
      setActiveReplayStep(idx);
      applySnapshotToCanvas(thumbSnapshots[idx]);
      idx += 1;
      replayTimerRef.current = window.setTimeout(stepNext, 1300);
    };
    stepNext();
  }, [thumbSnapshots, applySnapshotToCanvas]);

  const ensureImageLoaded = useCallback((src: string) => {
    if (!src || imgCacheRef.current.has(src)) return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => setRenderTick((t) => t + 1);
    img.src = src;
    imgCacheRef.current.set(src, img);
  }, []);

  // Ensure all image/paint layer sources are cached & fonts injected
  useEffect(() => {
    doc.layers.forEach((l) => {
      if (l.src) ensureImageLoaded(l.src);
      if (l.type === 'text' && l.fontFamily) injectGoogleFontLink(l.fontFamily);
    });
  }, [doc.layers, ensureImageLoaded]);

  // Redraw canvas whenever doc/selection/images update
  useEffect(() => {
    if (!canvasRef.current) return;
    drawDocumentToCanvas(canvasRef.current, doc, imgCacheRef.current, selectedId, tool === 'select');
  }, [doc, selectedId, tool, renderTick]);

  const selectedLayer = useMemo(
    () => doc.layers.find((l) => l.id === selectedId) || null,
    [doc.layers, selectedId]
  );

  const updateSelectedLayer = useCallback(
    (patch: Partial<PsLayer>) => {
      if (!selectedId) return;
      setDoc((prev) => ({
        ...prev,
        layers: prev.layers.map((l) => (l.id === selectedId ? { ...l, ...patch } : l)),
      }));
    },
    [selectedId]
  );

  const addLayer = useCallback(
    (layer: Omit<PsLayer, 'id'>) => {
      const id = makeLayerId();
      commitDoc((prev) => ({
        ...prev,
        layers: [...prev.layers, { ...layer, id }],
      }));
      setSelectedId(id);
      return id;
    },
    [commitDoc]
  );

  // Add image from dataURL or proxied URL
  const insertImageSrc = useCallback(
    async (src: string, name: string, autoRemoveBg = false) => {
      try {
        let finalSrc = src;
        if (autoRemoveBg) {
          setBusyBg(true);
          const isData = src.startsWith('data:');
          const res = await fetch('/api/photoshop/remove-bg', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...(isData ? { imageDataUrl: src } : { imageUrl: src }),
              mode: 'auto_edges',
              tolerance: bgTolerance,
              feather: bgFeather,
            }),
          });
          const data = await res.json();
          setBusyBg(false);
          if (!data?.ok || !data.dataUrl) {
            flash(data?.error || 'تعذر إزالة الخلفية، تم إدراج الصورة الأصلية.');
          } else {
            finalSrc = data.dataUrl;
          }
        } else if (/^https?:\/\//i.test(src)) {
          // Use CORS-safe proxy so export never taints canvas
          finalSrc = `/api/photoshop/proxy-image?url=${encodeURIComponent(src)}`;
        }

        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          imgCacheRef.current.set(finalSrc, img);
          const maxW = doc.width * 0.72;
          const maxH = doc.height * 0.72;
          const scale = Math.min(1, maxW / img.naturalWidth, maxH / img.naturalHeight);
          const w = Math.max(80, Math.round(img.naturalWidth * scale));
          const h = Math.max(80, Math.round(img.naturalHeight * scale));
          addLayer({
            name: name.slice(0, 32) || 'صورة',
            type: 'image',
            visible: true,
            locked: false,
            opacity: 1,
            blendMode: 'source-over',
            x: doc.width / 2,
            y: doc.height / 2,
            width: w,
            height: h,
            rotation: 0,
            filters: { ...DEFAULT_FILTERS },
            src: finalSrc,
          });
          flash(autoRemoveBg ? 'تم إدراج الصورة بدون خلفية!' : 'تم إدراج الصورة داخل اللوحة.');
        };
        img.onerror = () => flash('تعذر تحميل الصورة داخل اللوحة.');
        img.src = finalSrc;
      } catch {
        setBusyBg(false);
        flash('حدث خطأ أثناء معالجة الصورة.');
      }
    },
    [addLayer, bgFeather, bgTolerance, doc.height, doc.width, flash]
  );

  // Convert local file upload to dataURL
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        void insertImageSrc(reader.result, file.name);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Upload custom local font (.ttf/.otf/.woff2)
  const handleFontUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const family = file.name.replace(/\.(ttf|otf|woff2?|eot)$/i, '').replace(/[^A-Za-z0-9\s\-]/g, '').trim() || 'CustomFont';
    try {
      const buf = await file.arrayBuffer();
      const face = new FontFace(family, buf);
      await face.load();
      document.fonts.add(face);
      setCustomFonts((prev) => [{ family, weights: '400', css_url: '', source: 'local' }, ...prev]);
      if (selectedLayer?.type === 'text') {
        updateSelectedLayer({ fontFamily: family });
      }
      flash(`تم تثبيت الخط المحلي "${family}" بنجاح!`);
    } catch {
      flash('تعذر تحميل ملف الخط المحلي.');
    }
    e.target.value = '';
  };

  // Remove background on currently selected image layer
  const handleRemoveBgOnSelected = async (
    mode: 'auto_edges' | 'color_key' = 'auto_edges',
    targetColor?: { r: number; g: number; b: number }
  ) => {
    if (!selectedLayer || (selectedLayer.type !== 'image' && selectedLayer.type !== 'paint') || !selectedLayer.src) {
      flash('اختر طبقة صورة أولاً لنزع خلفيتها.');
      return;
    }
    setBusyBg(true);
    try {
      // Convert image source to PNG dataURL via offscreen canvas so proxied URLs work seamlessly
      let dataUrl = selectedLayer.src;
      if (!dataUrl.startsWith('data:')) {
        const img = imgCacheRef.current.get(dataUrl);
        if (img && img.complete && img.naturalWidth > 0) {
          const off = document.createElement('canvas');
          off.width = img.naturalWidth;
          off.height = img.naturalHeight;
          off.getContext('2d')?.drawImage(img, 0, 0);
          dataUrl = off.toDataURL('image/png');
        }
      }

      const res = await fetch('/api/photoshop/remove-bg', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageDataUrl: dataUrl,
          mode,
          targetColor,
          tolerance: bgTolerance,
          feather: bgFeather,
        }),
      });
      const data = await res.json();
      if (data?.ok && data.dataUrl) {
        ensureImageLoaded(data.dataUrl);
        commitDoc((prev) => ({
          ...prev,
          layers: prev.layers.map((l) => (l.id === selectedLayer.id ? { ...l, src: data.dataUrl } : l)),
        }));
        flash(mode === 'color_key' ? 'تم إزالة اللون المحدد بنجاح!' : 'تم نزع الخلفية بنجاح!');
      } else {
        flash(data?.error || 'تعذر نزع الخلفية.');
      }
    } catch {
      flash('فشل الاتصال بخدمة نزع الخلفية.');
    } finally {
      setBusyBg(false);
    }
  };

  // Web image search
  const searchWebImages = async (overrideQuery?: string) => {
    const q = (overrideQuery ?? webQuery).trim();
    if (!q) return;
    setSearchingWeb(true);
    try {
      const res = await fetch(`/api/photoshop/web-images?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      if (data?.ok && Array.isArray(data.results)) {
        setWebResults(data.results);
        if (!data.results.length) flash('لم أجد نتائج، جرّب كلمة بحث إنجليزية أو مختلفة.');
      } else {
        flash(data?.error || 'تعذر البحث في صور الويب.');
      }
    } catch {
      flash('فشل الاتصال بمحرك بحث الصور.');
    } finally {
      setSearchingWeb(false);
    }
  };

  // Load any font from Google Fonts dynamically
  const loadWebFont = async (overrideName?: string) => {
    const family = (overrideName ?? newFontName).trim();
    if (!family) return;
    setLoadingFont(true);
    try {
      const res = await fetch('/api/photoshop/fonts/load', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ family, weights: '400;700;900' }),
      });
      const data = await res.json();
      if (data?.ok) {
        injectGoogleFontLink(data.family, data.weights, data.cssUrl);
        setCustomFonts((prev) => [
          { family: data.family, weights: data.weights, css_url: data.cssUrl, source: 'google_fonts' },
          ...prev.filter((f) => f.family.toLowerCase() !== data.family.toLowerCase()),
        ]);
        if (selectedLayer?.type === 'text') {
          updateSelectedLayer({ fontFamily: data.family });
        }
        setNewFontName('');
        flash(`تم تحميل وتثبيت خط "${data.family}" من الويب!`);
        window.setTimeout(() => setRenderTick((t) => t + 1), 650);
      } else {
        flash(data?.error || 'تعذر العثور على هذا الخط.');
      }
    } finally {
      setLoadingFont(false);
    }
  };

  // Thumbnail-only AI generation
  const generateAiThumbnail = async (overridePrompt?: string) => {
    const p = (overridePrompt ?? thumbPrompt).trim();
    if (!p) return;
    setGeneratingThumb(true);
    try {
      const ratio =
        Math.abs(doc.width / doc.height - 16 / 9) < 0.2
          ? '16:9'
          : Math.abs(doc.width / doc.height - 9 / 16) < 0.2
            ? '9:16'
            : Math.abs(doc.width / doc.height - 1) < 0.2
              ? '1:1'
              : '16:9';
      const res = await fetch('/api/photoshop/generate-thumbnail', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ purpose: 'thumbnail', prompt: p, aspectRatio: ratio }),
      });
      const data = await res.json();
      if (data?.ok && data.dataUrl) {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          imgCacheRef.current.set(data.dataUrl, img);
          const id = makeLayerId('thumb_bg');
          commitDoc((prev) => ({
            ...prev,
            isThumbnail: true,
            layers: [
              {
                id,
                name: data.fallbackUsed ? 'خلفية ثامبنيل (ويب)' : 'خلفية ثامبنيل AI',
                type: 'image',
                visible: true,
                locked: false,
                opacity: 1,
                blendMode: 'source-over',
                x: prev.width / 2,
                y: prev.height / 2,
                width: prev.width,
                height: prev.height,
                rotation: 0,
                filters: { ...DEFAULT_FILTERS },
                src: data.dataUrl,
              },
              ...prev.layers,
            ],
          }));
          setSelectedId(id);
          flash(data.notice || 'تم توليد خلفية الصورة المصغرة بنجاح!');
        };
        img.onerror = () => flash('تعذر تحميل الصورة الناتجة.');
        img.src = data.dataUrl;
      } else {
        flash(data?.error || 'تعذر توليد الصورة المصغرة.');
      }
    } catch {
      flash('تعذر الاتصال بالخادم أثناء تجهيز الصورة المصغرة.');
    } finally {
      setGeneratingThumb(false);
    }
  };

  // Export clean canvas (without handles) to ANY format via /api/photoshop/export
  const handleExport = async (format: string) => {
    setExportOpen(false);
    setExporting(true);
    try {
      const off = document.createElement('canvas');
      drawDocumentToCanvas(off, doc, imgCacheRef.current, null, false);
      const imageDataUrl = off.toDataURL('image/png');
      const projectJson = JSON.stringify(doc, null, 2);

      const res = await fetch('/api/photoshop/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          format,
          imageDataUrl,
          projectJson,
          fileName: doc.title || 'tiro_design',
          width: doc.width,
          height: doc.height,
          quality: 92,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        flash(err?.error || `تعذر تصدير صيغة .${format}`);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(doc.title || 'tiro_design').replace(/\s+/g, '_')}.${format === 'zip' ? 'zip' : format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      flash(`تم تصدير التصميم بصيغة .${format.toUpperCase()}!`);
    } catch {
      flash('حدث خطأ أثناء التصدير.');
    } finally {
      setExporting(false);
    }
  };

  // Save / Load SQLite projects
  const saveProject = async () => {
    const off = document.createElement('canvas');
    drawDocumentToCanvas(off, doc, imgCacheRef.current, null, false);
    const thumb = document.createElement('canvas');
    thumb.width = 320;
    thumb.height = Math.round(320 * (doc.height / doc.width));
    thumb.getContext('2d')?.drawImage(off, 0, 0, thumb.width, thumb.height);

    const res = await fetch('/api/photoshop/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: doc.id,
        title: doc.title,
        width: doc.width,
        height: doc.height,
        isThumbnail: doc.isThumbnail,
        dataJson: JSON.stringify(doc),
        previewDataUrl: thumb.toDataURL('image/jpeg', 0.72),
      }),
    });
    const data = await res.json();
    if (data?.ok) {
      setDoc((prev) => ({ ...prev, id: data.id }));
      flash('تم حفظ المشروع في الاستوديو!');
    }
  };

  const openProjectsMenu = async () => {
    setProjectsOpen((v) => !v);
    const res = await fetch('/api/photoshop/projects');
    const data = await res.json();
    if (data?.ok && Array.isArray(data.projects)) {
      setSavedProjects(data.projects);
    }
  };

  const loadProjectById = async (id: string) => {
    const res = await fetch(`/api/photoshop/projects/${encodeURIComponent(id)}`);
    const data = await res.json();
    if (data?.ok && data.project?.data_json) {
      try {
        const parsed = JSON.parse(data.project.data_json) as PsDocument;
        commitDoc({ ...parsed, id: data.project.id });
        setSelectedId(parsed.layers?.[0]?.id || null);
        setProjectsOpen(false);
        flash(`تم فتح المشروع: ${parsed.title}`);
      } catch {
        flash('تعذر قراءة بيانات المشروع.');
      }
    }
  };

  // Discord delivery & live thumbnail queue actions
  const handleSendCanvasToDiscord = async () => {
    if (sendingCanvasDiscord) return;
    if (!discordChannelId) {
      setRightTab('jobs');
      flash('اختر قناة ديسكورد أولاً من تبويب الطلبات.');
      return;
    }
    setSendingCanvasDiscord(true);
    try {
      const off = document.createElement('canvas');
      drawDocumentToCanvas(off, doc, imgCacheRef.current, null, false);
      const imageDataUrl = off.toDataURL('image/png');
      const res = await fetch('/api/photoshop/send-canvas-discord', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channelId: discordChannelId,
          imageDataUrl,
          title: doc.title,
        }),
      });
      const data = await res.json();
      if (data?.ok) {
        flash('تم إرسال التصميم الحالي مباشرة إلى ديسكورد!');
      } else {
        flash(data?.error || 'تعذر الإرسال إلى ديسكورد.');
      }
    } catch {
      flash('تعذر الاتصال بالخادم للإرسال إلى ديسكورد.');
    } finally {
      setSendingCanvasDiscord(false);
    }
  };

  const handleLaunchThumbJob = async () => {
    const cleanPrompt = thumbJobPrompt.trim();
    if (cleanPrompt.length < 3 || launchingThumbJob) return;
    setLaunchingThumbJob(true);
    try {
      const res = await fetch('/api/photoshop/thumbnail-jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: cleanPrompt,
          useAiBackground: thumbJobUseAi,
          discordChannelId: discordChannelId || undefined,
          sendToDiscord: Boolean(sendThumbToDiscord && discordChannelId),
        }),
      });
      const data = await res.json();
      if (data?.ok && data.jobId) {
        setActiveThumbJobId(data.jobId);
        setThumbJobPrompt('');
        setRightTab('jobs');
        flash('بدأ بناء الصورة المصغرة — شاهد الخطوات المباشرة بالأسفل.');
        void fetchThumbJobs();
      } else {
        flash(data?.error || 'تعذر إطلاق طلب الصورة المصغرة.');
      }
    } catch {
      flash('تعذر الاتصال بالخادم.');
    } finally {
      setLaunchingThumbJob(false);
    }
  };

  const handleSendThumbJobToDiscord = async (jobId: string) => {
    if (!jobId || sendingThumbJobId) return;
    if (!discordChannelId) {
      flash('اختر قناة ديسكورد أولاً.');
      return;
    }
    setSendingThumbJobId(jobId);
    try {
      const res = await fetch(
        `/api/photoshop/thumbnail-jobs/${encodeURIComponent(jobId)}/send-discord`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ channelId: discordChannelId }),
        }
      );
      const data = await res.json();
      if (data?.ok) {
        flash('تم إرسال الصورة المصغرة إلى ديسكورد!');
        void fetchThumbJobs();
      } else {
        flash(data?.error || 'تعذر إرسال الصورة المصغرة لديسكورد.');
      }
    } catch {
      flash('تعذر الاتصال بالخادم.');
    } finally {
      setSendingThumbJobId('');
    }
  };

  const handleLoadThumbJobToCanvas = (job: ThumbJobItem) => {
    if (job.project_json) {
      try {
        const parsed = JSON.parse(job.project_json) as PsDocument;
        commitDoc({ ...parsed, isThumbnail: true });
        setSelectedId(parsed.layers?.[0]?.id || null);
        flash(`تم فتح طبقات "${job.title || 'الصورة المصغرة'}" داخل المحرر!`);
        return;
      } catch {
        // fallback to PNG image layer
      }
    }
    if (job.preview_data_url) {
      commitDoc((prev) => ({
        ...prev,
        title: job.title || prev.title,
        isThumbnail: true,
        layers: [
          ...prev.layers,
          {
            id: makeLayerId('img'),
            name: job.title || 'صورة مصغرة',
            type: 'image',
            visible: true,
            locked: false,
            opacity: 1,
            blendMode: 'source-over',
            x: prev.width / 2,
            y: prev.height / 2,
            width: prev.width,
            height: prev.height,
            rotation: 0,
            filters: { ...DEFAULT_FILTERS },
            src: job.preview_data_url,
          },
        ],
      }));
      flash('تمت إضافة الصورة المصغرة كطبقة على اللوحة.');
    }
  };

  // Smart AI Command bar handler
  const runAiCommand = async () => {
    const command = aiCmd.trim();
    if (!command || aiBusy) return;
    setAiBusy(true);
    try {
      const res = await fetch('/api/photoshop/ai-command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command, isThumbnailMode: doc.isThumbnail || rightTab === 'thumbs' }),
      });
      const data = await res.json();
      if (!data?.ok) {
        flash(data?.error || 'تعذر تنفيذ الأمر.');
        return;
      }
      const actions = Array.isArray(data.actions) ? data.actions : [];
      for (const act of actions) {
        if (act.type === 'resize') {
          commitDoc((prev) => ({
            ...prev,
            width: Math.max(256, Math.min(3840, Number(act.width) || 1280)),
            height: Math.max(256, Math.min(3840, Number(act.height) || 720)),
          }));
        } else if (act.type === 'set_background') {
          commitDoc((prev) => ({
            ...prev,
            bgType: act.gradientEnd ? 'gradient' : 'solid',
            bgColor: String(act.color || prev.bgColor),
            bgGradientEnd: String(act.gradientEnd || prev.bgGradientEnd),
            bgGradientAngle: Number(act.gradientAngle ?? prev.bgGradientAngle),
          }));
        } else if (act.type === 'load_font' && act.family) {
          await loadWebFont(String(act.family));
        } else if (act.type === 'search_web_image' && act.query) {
          setWebQuery(String(act.query));
          setRightTab('web');
          await searchWebImages(String(act.query));
        } else if (act.type === 'launch_photoshop_thumbnail_job' && act.prompt) {
          const p = String(act.prompt).trim();
          const jobRes = await fetch('/api/photoshop/thumbnail-jobs', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              prompt: p,
              useAiBackground: false,
              discordChannelId: discordChannelId || undefined,
              sendToDiscord: Boolean(sendThumbToDiscord && discordChannelId),
            }),
          });
          const jobData = await jobRes.json();
          if (jobData?.ok && jobData.jobId) {
            lastLiveSyncedJsonRef.current = '';
            setActiveThumbJobId(jobData.jobId);
            setRightTab('jobs');
            setWatchLiveOnCanvas(true);
            flash('بدأ تيرو بناء الصورة المصغرة داخل الفوتوشوب — شاهد الطبقات تتكوّن لايف!');
            void fetchThumbJobs();
          }
        } else if (act.type === 'generate_thumbnail_bg' && act.prompt) {
          const jobRes = await fetch('/api/photoshop/thumbnail-jobs', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              prompt: String(act.prompt),
              useAiBackground: false,
              discordChannelId: discordChannelId || undefined,
              sendToDiscord: Boolean(sendThumbToDiscord && discordChannelId),
            }),
          });
          const jobData = await jobRes.json();
          if (jobData?.ok && jobData.jobId) {
            lastLiveSyncedJsonRef.current = '';
            setActiveThumbJobId(jobData.jobId);
            setRightTab('jobs');
            setWatchLiveOnCanvas(true);
            void fetchThumbJobs();
          }
        } else if (act.type === 'add_text' && act.text) {
          const fam = String(act.fontFamily || 'Cairo');
          injectGoogleFontLink(fam);
          addLayer({
            name: String(act.text).slice(0, 22),
            type: 'text',
            visible: true,
            locked: false,
            opacity: 1,
            blendMode: 'source-over',
            x: Number(act.x) || doc.width / 2,
            y: Number(act.y) || doc.height / 2,
            width: Math.min(doc.width * 0.85, 920),
            height: 150,
            rotation: 0,
            filters: { ...DEFAULT_FILTERS },
            text: String(act.text),
            fontFamily: fam,
            fontSize: Number(act.fontSize) || 82,
            fontWeight: '900',
            color: String(act.color || '#ffffff'),
            strokeColor: String(act.strokeColor || '#000000'),
            strokeWidth: Number(act.strokeWidth ?? 10),
            shadowColor: '#000000',
            shadowBlur: Number(act.shadowBlur ?? 20),
            shadowOffsetX: 0,
            shadowOffsetY: 6,
            align: 'center',
            dir: /[\u0600-\u06FF]/.test(String(act.text)) ? 'rtl' : 'ltr',
            lineHeight: 1.12,
            letterSpacing: 0,
          });
        } else if (act.type === 'add_shape') {
          addLayer({
            name: 'شكل',
            type: 'shape',
            visible: true,
            locked: false,
            opacity: 1,
            blendMode: 'source-over',
            x: Number(act.x) || doc.width / 2,
            y: Number(act.y) || doc.height / 2,
            width: Number(act.width) || 260,
            height: Number(act.height) || 90,
            rotation: 0,
            filters: { ...DEFAULT_FILTERS },
            shape: (act.shape as PsShapeType) || 'rect',
            fillColor: String(act.color || '#f59e0b'),
            borderColor: '#ffffff',
            borderWidth: 4,
            borderRadius: 16,
          });
        } else if (act.type === 'remove_bg_selected') {
          await handleRemoveBgOnSelected('auto_edges');
        } else if (act.type === 'export_hint' && act.format) {
          await handleExport(String(act.format));
        }
      }
      setAiCmd('');
      flash(data.replyAr || 'تم تنفيذ طلبك!');
    } finally {
      setAiBusy(false);
    }
  };

  // Pointer mapping helpers
  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * doc.width,
      y: ((e.clientY - rect.top) / rect.height) * doc.height,
    };
  };

  const onCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canvasRef.current) return;
    const pt = getCanvasPoint(e);

    if (tool === 'eyedropper') {
      const ctx = canvasRef.current.getContext('2d');
      if (ctx) {
        const px = ctx.getImageData(Math.round(pt.x), Math.round(pt.y), 1, 1).data;
        const hex = `#${[px[0], px[1], px[2]].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
        setBrushColor(hex);
        flash(`تم التقاط اللون ${hex}`);
      }
      return;
    }

    if (tool === 'wand') {
      const ctx = canvasRef.current.getContext('2d');
      if (ctx && selectedLayer && (selectedLayer.type === 'image' || selectedLayer.type === 'paint')) {
        const px = ctx.getImageData(Math.round(pt.x), Math.round(pt.y), 1, 1).data;
        void handleRemoveBgOnSelected('color_key', { r: px[0], g: px[1], b: px[2] });
      } else {
        flash('اختر طبقة صورة أولاً ثم اضغط على اللون المراد حذفه.');
      }
      return;
    }

    if (tool === 'text') {
      addLayer({
        name: 'نص جديد',
        type: 'text',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'source-over',
        x: pt.x,
        y: pt.y,
        width: 520,
        height: 110,
        rotation: 0,
        filters: { ...DEFAULT_FILTERS },
        text: 'اكتب نصك هنا',
        fontFamily: 'Cairo',
        fontSize: 64,
        fontWeight: '900',
        color: brushColor,
        strokeColor: '#000000',
        strokeWidth: 8,
        shadowColor: '#000000',
        shadowBlur: 14,
        shadowOffsetX: 0,
        shadowOffsetY: 4,
        align: 'center',
        dir: 'rtl',
        lineHeight: 1.15,
        letterSpacing: 0,
      });
      setTool('select');
      setRightTab('props');
      return;
    }

    if (tool === 'shape') {
      addLayer({
        name: `شكل ${activeShapeType}`,
        type: 'shape',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'source-over',
        x: pt.x,
        y: pt.y,
        width: activeShapeType === 'circle' ? 180 : 260,
        height: activeShapeType === 'circle' ? 180 : activeShapeType === 'line' ? 20 : 90,
        rotation: 0,
        filters: { ...DEFAULT_FILTERS },
        shape: activeShapeType,
        fillColor: brushColor,
        borderColor: '#ffffff',
        borderWidth: 4,
        borderRadius: activeShapeType === 'badge' ? 18 : 10,
      });
      setTool('select');
      setRightTab('props');
      return;
    }

    if (tool === 'brush' || tool === 'eraser') {
      // Paint onto selected paint layer or create a fresh transparent paint layer
      let target = doc.layers.find((l) => l.id === selectedId && l.type === 'paint');
      const paintCanvas = document.createElement('canvas');
      paintCanvas.width = doc.width;
      paintCanvas.height = doc.height;
      const pCtx = paintCanvas.getContext('2d')!;
      if (target?.src) {
        const existing = imgCacheRef.current.get(target.src);
        if (existing && existing.complete) pCtx.drawImage(existing, 0, 0, doc.width, doc.height);
      }
      let targetId = target?.id;
      if (!targetId) {
        targetId = makeLayerId('paint');
        const blankUrl = paintCanvas.toDataURL('image/png');
        ensureImageLoaded(blankUrl);
        commitDoc((prev) => ({
          ...prev,
          layers: [
            ...prev.layers,
            {
              id: targetId!,
              name: 'طبقة رسم',
              type: 'paint',
              visible: true,
              locked: false,
              opacity: 1,
              blendMode: 'source-over',
              x: prev.width / 2,
              y: prev.height / 2,
              width: prev.width,
              height: prev.height,
              rotation: 0,
              filters: { ...DEFAULT_FILTERS },
              src: blankUrl,
            },
          ],
        }));
        setSelectedId(targetId);
      }
      pCtx.lineCap = 'round';
      pCtx.lineJoin = 'round';
      pCtx.lineWidth = brushSize;
      pCtx.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over';
      pCtx.strokeStyle = brushColor;
      pCtx.beginPath();
      pCtx.moveTo(pt.x, pt.y);
      pCtx.lineTo(pt.x + 0.1, pt.y + 0.1);
      pCtx.stroke();
      dragRef.current = { mode: 'paint', startX: pt.x, startY: pt.y, paintCanvas, paintLayerId: targetId, lastPx: pt.x, lastPy: pt.y };
      const dataUrl = paintCanvas.toDataURL('image/png');
      const img = new Image();
      img.onload = () => {
        imgCacheRef.current.set(dataUrl, img);
        setDoc((prev) => ({
          ...prev,
          layers: prev.layers.map((l) => (l.id === targetId ? { ...l, src: dataUrl } : l)),
        }));
      };
      img.src = dataUrl;
      return;
    }

    // SELECT tool: check handles on currently selected layer first
    if (selectedLayer && selectedLayer.visible && !selectedLayer.locked) {
      const dx = pt.x - selectedLayer.x;
      const dy = pt.y - selectedLayer.y;
      const rad = ((-selectedLayer.rotation || 0) * Math.PI) / 180;
      const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
      const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
      const hw = selectedLayer.width / 2;
      const hh = selectedLayer.height / 2;

      if (Math.hypot(lx, ly - (-hh - 36)) < 22) {
        dragRef.current = { mode: 'rotate', startX: pt.x, startY: pt.y, origLayer: { ...selectedLayer } };
        return;
      }
      const nearCorner =
        (Math.abs(Math.abs(lx) - hw) < 22 && Math.abs(Math.abs(ly) - hh) < 22);
      if (nearCorner) {
        dragRef.current = { mode: 'scale', startX: pt.x, startY: pt.y, origLayer: { ...selectedLayer } };
        return;
      }
    }

    // Hit-test layers top to bottom
    for (let i = doc.layers.length - 1; i >= 0; i--) {
      const lyr = doc.layers[i];
      if (!lyr.visible || lyr.locked) continue;
      const dx = pt.x - lyr.x;
      const dy = pt.y - lyr.y;
      const rad = ((-lyr.rotation || 0) * Math.PI) / 180;
      const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
      const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
      if (Math.abs(lx) <= lyr.width / 2 + 12 && Math.abs(ly) <= lyr.height / 2 + 12) {
        setSelectedId(lyr.id);
        dragRef.current = { mode: 'move', startX: pt.x, startY: pt.y, origLayer: { ...lyr } };
        return;
      }
    }
    setSelectedId(null);
  };

  const onCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag || !canvasRef.current) return;
    const pt = getCanvasPoint(e);

    if (drag.mode === 'paint' && drag.paintCanvas && drag.paintLayerId) {
      const pCtx = drag.paintCanvas.getContext('2d')!;
      pCtx.beginPath();
      pCtx.moveTo(drag.lastPx ?? pt.x, drag.lastPy ?? pt.y);
      pCtx.lineTo(pt.x, pt.y);
      pCtx.stroke();
      drag.lastPx = pt.x;
      drag.lastPy = pt.y;
      // Preview directly on main canvas while dragging
      const mainCtx = canvasRef.current.getContext('2d');
      mainCtx?.drawImage(drag.paintCanvas, 0, 0);
      return;
    }

    if (!drag.origLayer) return;
    const orig = drag.origLayer;
    if (drag.mode === 'move') {
      updateSelectedLayer({
        x: Math.round(orig.x + (pt.x - drag.startX)),
        y: Math.round(orig.y + (pt.y - drag.startY)),
      });
    } else if (drag.mode === 'rotate') {
      const angle = (Math.atan2(pt.y - orig.y, pt.x - orig.x) * 180) / Math.PI + 90;
      updateSelectedLayer({ rotation: Math.round(angle) });
    } else if (drag.mode === 'scale') {
      const startDist = Math.max(12, Math.hypot(drag.startX - orig.x, drag.startY - orig.y));
      const curDist = Math.max(12, Math.hypot(pt.x - orig.x, pt.y - orig.y));
      const ratio = curDist / startDist;
      updateSelectedLayer({
        width: Math.max(24, Math.round(orig.width * ratio)),
        height: Math.max(24, Math.round(orig.height * ratio)),
        ...(orig.type === 'text' && orig.fontSize
          ? { fontSize: Math.max(12, Math.round(orig.fontSize * ratio)) }
          : {}),
      });
    }
  };

  const onCanvasPointerUp = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (drag?.mode === 'paint' && drag.paintCanvas && drag.paintLayerId) {
      const dataUrl = drag.paintCanvas.toDataURL('image/png');
      const img = new Image();
      img.onload = () => {
        imgCacheRef.current.set(dataUrl, img);
        setDoc((prev) => ({
          ...prev,
          layers: prev.layers.map((l) => (l.id === drag.paintLayerId ? { ...l, src: dataUrl } : l)),
        }));
      };
      img.src = dataUrl;
    }
  };

  const allFonts = useMemo(() => {
    const customNames = new Set(customFonts.map((c) => c.family.toLowerCase()));
    const list: Array<{ family: string; tag: string }> = [
      ...customFonts.map((c) => ({ family: c.family, tag: c.source === 'local' ? 'محلي' : 'ويب' })),
      ...builtInFonts
        .filter((f) => !customNames.has(f.family.toLowerCase()))
        .map((f) => ({ family: f.family, tag: f.lang === 'ar' ? 'عربي' : f.lang === 'both' ? 'عربي/EN' : 'EN' })),
    ];
    const q = fontSearch.trim().toLowerCase();
    return q ? list.filter((f) => f.family.toLowerCase().includes(q) || f.tag.includes(q)) : list;
  }, [builtInFonts, customFonts, fontSearch]);

  const applyTemplate = (tplId: string) => {
    const tpl = THUMBNAIL_TEMPLATES.find((t) => t.id === tplId);
    if (!tpl) return;
    tpl.layers.forEach((l) => {
      if (l.fontFamily) injectGoogleFontLink(l.fontFamily);
    });
    commitDoc((prev) => ({
      ...prev,
      width: 1280,
      height: 720,
      isThumbnail: true,
      bgType: 'gradient',
      bgColor: tpl.bgColor,
      bgGradientEnd: tpl.bgGradientEnd,
      bgGradientAngle: tpl.bgGradientAngle,
      vignette: tpl.vignette,
      layers: tpl.layers.map((l) => ({ ...l, id: makeLayerId() })),
    }));
    flash(`تم تطبيق قالب "${tpl.labelAr}"`);
  };

  const moveLayerOrder = (id: string, dir: 'up' | 'down') => {
    commitDoc((prev) => {
      const idx = prev.layers.findIndex((l) => l.id === id);
      if (idx < 0) return prev;
      const target = dir === 'up' ? idx + 1 : idx - 1;
      if (target < 0 || target >= prev.layers.length) return prev;
      const copy = [...prev.layers];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return { ...prev, layers: copy };
    });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[#090b10] text-slate-100">
      <input ref={fileInputRef} type="file" accept="image/*" onChange={handleFileUpload} className="hidden" />
      <input ref={fontFileInputRef} type="file" accept=".ttf,.otf,.woff,.woff2" onChange={handleFontUpload} className="hidden" />

      {/* ── TOP STUDIO BAR ──────────────────────────────────────────────────── */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 bg-[#0d1017] px-3 py-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <input
            value={doc.title}
            onChange={(e) => setDoc((prev) => ({ ...prev, title: e.target.value }))}
            className="h-8 w-44 rounded-lg border border-slate-800 bg-[#090b10] px-2.5 text-xs font-semibold text-white focus:border-indigo-500/60 focus:outline-none sm:w-52"
          />

          <select
            value={`${doc.width}x${doc.height}`}
            onChange={(e) => {
              const preset = CANVAS_PRESETS.find((p) => `${p.width}x${p.height}` === e.target.value);
              if (preset) {
                commitDoc((prev) => ({
                  ...prev,
                  width: preset.width,
                  height: preset.height,
                  isThumbnail: preset.isThumb,
                }));
              }
            }}
            className="h-8 rounded-lg border border-slate-800 bg-[#090b10] px-2 text-[11px] text-slate-200"
          >
            {CANVAS_PRESETS.map((p) => (
              <option key={p.label} value={`${p.width}x${p.height}`}>
                {p.label}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1">
            <button onClick={undo} disabled={!history.length} title="تراجع Ctrl+Z" className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-800 bg-[#121620] text-slate-300 hover:text-white disabled:opacity-40">
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button onClick={redo} disabled={!future.length} title="إعادة Ctrl+Y" className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-800 bg-[#121620] text-slate-300 hover:text-white disabled:opacity-40">
              <Redo2 className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="hidden items-center gap-1 sm:flex">
            <button onClick={() => setZoom((z) => Math.max(0.25, +(z - 0.1).toFixed(2)))} className="inline-flex h-8 w-7 items-center justify-center rounded-lg border border-slate-800 bg-[#121620] text-slate-300">
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="w-11 text-center font-mono text-[11px] text-slate-400 tabular-nums">{Math.round(zoom * 100)}%</span>
            <button onClick={() => setZoom((z) => Math.min(2, +(z + 0.1).toFixed(2)))} className="inline-flex h-8 w-7 items-center justify-center rounded-lg border border-slate-800 bg-[#121620] text-slate-300">
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {notice && (
            <span className="hidden items-center gap-1 text-[11px] text-emerald-400 xl:inline-flex">
              <Check className="h-3.5 w-3.5" />
              {notice}
            </span>
          )}

          <button
            onClick={() => void saveProject()}
            className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-700 bg-[#141824] px-2.5 text-xs font-medium text-slate-200 hover:border-indigo-500/60"
          >
            <Save className="h-3.5 w-3.5" />
            حفظ
          </button>

          <button
            onClick={() => void handleSendCanvasToDiscord()}
            disabled={sendingCanvasDiscord}
            title={discordChannelId ? 'إرسال اللوحة الحالية إلى ديسكورد' : 'اختر قناة ديسكورد من تبويب الطلبات'}
            className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg bg-sky-600 px-2.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
          >
            {sendingCanvasDiscord ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            إرسال لديسكورد
          </button>

          <div className="relative">
            <button
              onClick={() => void openProjectsMenu()}
              className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-700 bg-[#141824] px-2.5 text-xs font-medium text-slate-200 hover:border-slate-500"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              مشاريعي
            </button>
            {projectsOpen && (
              <div className="absolute left-0 z-40 mt-1 max-h-72 w-72 overflow-y-auto rounded-xl border border-slate-700 bg-[#0f121a] p-1.5 shadow-2xl">
                {savedProjects.length === 0 ? (
                  <p className="p-3 text-center text-xs text-slate-500">لا توجد مشاريع محفوظة بعد.</p>
                ) : (
                  savedProjects.map((sp) => (
                    <button
                      key={sp.id}
                      onClick={() => void loadProjectById(sp.id)}
                      className="flex w-full items-center gap-2.5 rounded-lg p-1.5 text-right hover:bg-slate-800"
                    >
                      {sp.preview_data_url ? (
                        <img src={sp.preview_data_url} alt="" className="h-10 w-16 rounded object-cover" />
                      ) : (
                        <div className="h-10 w-16 rounded bg-slate-800" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-semibold text-white">{sp.title}</div>
                        <div className="font-mono text-[10px] text-slate-500 tabular-nums">
                          {sp.width}×{sp.height}
                        </div>
                      </div>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          <div className="relative">
            <button
              onClick={() => setExportOpen((v) => !v)}
              disabled={exporting}
              className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {exporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
              تصدير كل الصيغ
            </button>
            {exportOpen && (
              <div className="absolute left-0 z-40 mt-1 max-h-80 w-64 overflow-y-auto rounded-xl border border-slate-700 bg-[#0f121a] p-1 shadow-2xl">
                {EXPORT_FORMATS.map((fmt) => (
                  <button
                    key={fmt.id}
                    onClick={() => void handleExport(fmt.id)}
                    className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-right hover:bg-indigo-600/90"
                  >
                    <div>
                      <div className="text-xs font-bold text-white">{fmt.label}</div>
                      <div className="text-[10px] text-slate-400">{fmt.note}</div>
                    </div>
                    <span dir="ltr" className="font-mono text-[10px] font-bold text-amber-300">
                      {fmt.ext}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── TIRO SMART COMMAND BAR ─────────────────────────────────────────── */}
      <div className="flex shrink-0 items-center gap-2 border-b border-slate-800/80 bg-[#0b0e15] px-3 py-1.5">
        <Sparkles className="h-4 w-4 shrink-0 text-amber-400" />
        <input
          value={aiCmd}
          onChange={(e) => setAiCmd(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void runAiCommand();
          }}
          placeholder="أمر لتيرو: مثلاً «صمّم ثامبنيل GTA 6 ناري» أو «جيب صورة أسد وشيل خلفيتها» أو «حمّل خط Oswald وضيفه للعنوان»..."
          className="min-w-0 flex-1 bg-transparent text-xs text-slate-100 placeholder-slate-500 focus:outline-none"
        />
        <button
          onClick={() => void runAiCommand()}
          disabled={aiBusy || aiCmd.trim().length < 3}
          className="inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-amber-600 px-3 text-[11px] font-bold text-white hover:bg-amber-500 disabled:opacity-45"
        >
          {aiBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Wand2 className="h-3 w-3" />}
          نفّذ
        </button>
      </div>

      {/* ── MAIN PHOTOSHOP WORKSPACE ───────────────────────────────────────── */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
        {/* Left Vertical Tool Rail */}
        <aside className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-slate-800/80 bg-[#0d1017] p-1.5 md:w-12 md:flex-col md:border-b-0 md:border-l">
          {[
            { id: 'select' as PsTool, icon: MousePointer2, title: 'تحريك وتعديل الحجم (V)' },
            { id: 'text' as PsTool, icon: Type, title: 'إضافة نص (T)' },
            { id: 'brush' as PsTool, icon: Brush, title: 'فرشاة رسم (B)' },
            { id: 'eraser' as PsTool, icon: Eraser, title: 'ممحاة (E)' },
            { id: 'shape' as PsTool, icon: Shapes, title: 'أشكال هندسية وأسهم' },
            { id: 'wand' as PsTool, icon: Scissors, title: 'عصا سحرية لنزع لون الخلفية (W)' },
            { id: 'eyedropper' as PsTool, icon: Pipette, title: 'قطارة اللون (I)' },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => setTool(item.id)}
                title={item.title}
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors ${
                  tool === item.id
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" />
              </button>
            );
          })}

          <div className="hidden h-px w-6 bg-slate-800 md:my-1 md:block" />

          <button
            onClick={() => fileInputRef.current?.click()}
            title="رفع صورة من جهازك"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-amber-300"
          >
            <Upload className="h-4 w-4" />
          </button>

          <input
            type="color"
            value={brushColor}
            onChange={(e) => setBrushColor(e.target.value)}
            title="لون الفرشاة / الأداة"
            className="h-7 w-7 shrink-0 cursor-pointer rounded border border-slate-700 bg-transparent p-0"
          />
        </aside>

        {/* Center Canvas Stage */}
        <div className="relative flex min-h-[300px] flex-1 flex-col items-center justify-center overflow-auto bg-[#07090e] p-6">
          {/* Active tool mini contextual bar */}
          {(tool === 'brush' || tool === 'eraser' || tool === 'shape' || tool === 'wand') && (
            <div className="mb-3 flex flex-wrap items-center gap-3 rounded-xl border border-slate-800 bg-[#0d1017] px-3 py-1.5 text-[11px] text-slate-300">
              {(tool === 'brush' || tool === 'eraser') && (
                <>
                  <span>حجم {tool === 'eraser' ? 'الممحاة' : 'الفرشاة'}: {brushSize}px</span>
                  <input type="range" min={2} max={90} value={brushSize} onChange={(e) => setBrushSize(Number(e.target.value))} className="w-28 accent-indigo-500" />
                </>
              )}
              {tool === 'shape' && (
                <div className="flex items-center gap-1">
                  {(['rect', 'circle', 'arrow', 'badge', 'line'] as PsShapeType[]).map((s) => (
                    <button
                      key={s}
                      onClick={() => setActiveShapeType(s)}
                      className={`rounded px-2 py-0.5 text-[11px] ${
                        activeShapeType === s ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {s === 'rect' ? 'مستطيل' : s === 'circle' ? 'دائرة' : s === 'arrow' ? 'سهم' : s === 'badge' ? 'شارة' : 'خط'}
                    </button>
                  ))}
                </div>
              )}
              {tool === 'wand' && (
                <>
                  <span>اضغط على أي لون بالصورة لنزعه · الحساسية: {bgTolerance}</span>
                  <input type="range" min={8} max={120} value={bgTolerance} onChange={(e) => setBgTolerance(Number(e.target.value))} className="w-24 accent-amber-500" />
                </>
              )}
            </div>
          )}

          {busyBg && (
            <div className="mb-2 inline-flex items-center gap-2 rounded-lg border border-indigo-500/40 bg-indigo-950/70 px-3 py-1 text-xs text-indigo-200">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              جاري نزع الخلفية بدقة...
            </div>
          )}

          {/* Checkerboard transparent frame */}
          <div
            className="relative shadow-2xl ring-1 ring-slate-700/80"
            style={{
              width: Math.round(doc.width * zoom),
              height: Math.round(doc.height * zoom),
              backgroundImage:
                'linear-gradient(45deg, #1b202b 25%, transparent 25%), linear-gradient(-45deg, #1b202b 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #1b202b 75%), linear-gradient(-45deg, transparent 75%, #1b202b 75%)',
              backgroundSize: '20px 20px',
              backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px',
              backgroundColor: '#12161f',
            }}
          >
            <canvas
              ref={canvasRef}
              onPointerDown={onCanvasPointerDown}
              onPointerMove={onCanvasPointerMove}
              onPointerUp={onCanvasPointerUp}
              onPointerLeave={onCanvasPointerUp}
              className={`h-full w-full touch-none ${
                tool === 'select'
                  ? 'cursor-move'
                  : tool === 'text'
                    ? 'cursor-text'
                    : 'cursor-crosshair'
              }`}
            />
          </div>

          <div className="mt-3 font-mono text-[10px] text-slate-500 tabular-nums">
            {doc.width} × {doc.height} px · {doc.layers.length} طبقة · {doc.isThumbnail ? 'وضع الصورة المصغرة' : 'تحرير صور (بدون توليد AI)'}
          </div>
        </div>

        {/* Right Docked Studio Panels */}
        <aside className="flex max-h-80 w-full shrink-0 flex-col border-t border-slate-800/80 bg-[#0d1017] md:max-h-none md:w-80 md:border-t-0 md:border-r">
          <div className="grid shrink-0 grid-cols-6 border-b border-slate-800/80 text-[10px] font-semibold">
            {[
              { id: 'layers' as RightTab, label: 'طبقات', icon: Layers },
              { id: 'props' as RightTab, label: 'خصائص', icon: Sliders },
              { id: 'web' as RightTab, label: 'ويب', icon: Search },
              { id: 'thumbs' as RightTab, label: 'ثامبنيل', icon: Sparkles },
              { id: 'jobs' as RightTab, label: 'طلبات', icon: ListChecks, dot: hasActiveThumbJobs },
              { id: 'fonts' as RightTab, label: 'خطوط', icon: Type },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => setRightTab(item.id)}
                  className={`relative flex flex-col items-center gap-1 py-2 transition-colors ${
                    rightTab === item.id
                      ? 'border-b-2 border-indigo-500 bg-indigo-500/10 text-indigo-300'
                      : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-200'
                  }`}
                >
                  {item.dot && (
                    <span className="absolute top-1.5 right-2 h-1.5 w-1.5 animate-pulse rounded-full bg-amber-400" />
                  )}
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-3 text-xs">
            {/* ── PANEL 1: LAYERS ── */}
            {rightTab === 'layers' && (
              <div className="space-y-3">
                {/* Background controls */}
                <div className="rounded-xl border border-slate-800 bg-[#090b10] p-2.5">
                  <div className="mb-2 flex items-center justify-between text-[11px] font-bold text-slate-300">
                    <span>خلفية اللوحة</span>
                    <select
                      value={doc.bgType}
                      onChange={(e) => setDoc((prev) => ({ ...prev, bgType: e.target.value as PsDocument['bgType'] }))}
                      className="rounded border border-slate-700 bg-[#0f121a] px-1.5 py-0.5 text-[10px]"
                    >
                      <option value="transparent">شفافة</option>
                      <option value="solid">لون ثابت</option>
                      <option value="gradient">تدرج لوني</option>
                    </select>
                  </div>
                  {doc.bgType !== 'transparent' && (
                    <div className="flex items-center gap-2">
                      <input type="color" value={doc.bgColor} onChange={(e) => setDoc((prev) => ({ ...prev, bgColor: e.target.value }))} className="h-7 w-10 rounded border border-slate-700 bg-transparent" />
                      {doc.bgType === 'gradient' && (
                        <>
                          <input type="color" value={doc.bgGradientEnd} onChange={(e) => setDoc((prev) => ({ ...prev, bgGradientEnd: e.target.value }))} className="h-7 w-10 rounded border border-slate-700 bg-transparent" />
                          <input type="range" min={0} max={360} value={doc.bgGradientAngle} onChange={(e) => setDoc((prev) => ({ ...prev, bgGradientAngle: Number(e.target.value) }))} className="flex-1 accent-indigo-500" />
                        </>
                      )}
                    </div>
                  )}
                  <div className="mt-2 flex items-center gap-2 text-[10px] text-slate-400">
                    <span>Vignette</span>
                    <input type="range" min={0} max={0.9} step={0.05} value={doc.vignette} onChange={(e) => setDoc((prev) => ({ ...prev, vignette: Number(e.target.value) }))} className="flex-1 accent-indigo-500" />
                  </div>
                </div>

                {/* Quick Add layer buttons */}
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    onClick={() => {
                      addLayer({
                        name: 'نص جديد',
                        type: 'text',
                        visible: true,
                        locked: false,
                        opacity: 1,
                        blendMode: 'source-over',
                        x: doc.width / 2,
                        y: doc.height / 2,
                        width: 520,
                        height: 110,
                        rotation: 0,
                        filters: { ...DEFAULT_FILTERS },
                        text: 'عنوان جديد',
                        fontFamily: 'Cairo',
                        fontSize: 64,
                        fontWeight: '900',
                        color: '#ffffff',
                        strokeColor: '#000000',
                        strokeWidth: 8,
                        shadowColor: '#000000',
                        shadowBlur: 14,
                        shadowOffsetX: 0,
                        shadowOffsetY: 4,
                        align: 'center',
                        dir: 'rtl',
                        lineHeight: 1.15,
                        letterSpacing: 0,
                      });
                      setRightTab('props');
                    }}
                    className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-slate-800 bg-[#121620] text-[11px] hover:border-indigo-500/60"
                  >
                    <Type className="h-3 w-3" /> نص
                  </button>
                  <button
                    onClick={() => {
                      addLayer({
                        name: 'شكل جديد',
                        type: 'shape',
                        visible: true,
                        locked: false,
                        opacity: 1,
                        blendMode: 'source-over',
                        x: doc.width / 2,
                        y: doc.height / 2,
                        width: 240,
                        height: 80,
                        rotation: 0,
                        filters: { ...DEFAULT_FILTERS },
                        shape: 'rect',
                        fillColor: '#6366f1',
                        borderColor: '#ffffff',
                        borderWidth: 3,
                        borderRadius: 14,
                      });
                      setRightTab('props');
                    }}
                    className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-slate-800 bg-[#121620] text-[11px] hover:border-indigo-500/60"
                  >
                    <Square className="h-3 w-3" /> شكل
                  </button>
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-slate-800 bg-[#121620] text-[11px] hover:border-amber-500/60"
                  >
                    <ImagePlus className="h-3 w-3" /> صورة
                  </button>
                </div>

                {/* Selected Layer Opacity & Blend Mode */}
                {selectedLayer && (
                  <div className="space-y-2 rounded-xl border border-slate-800 bg-[#090b10] p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] text-slate-400">الدمج (Blend)</span>
                      <select
                        value={selectedLayer.blendMode}
                        onChange={(e) => updateSelectedLayer({ blendMode: e.target.value as PsBlendMode })}
                        className="rounded border border-slate-700 bg-[#0f121a] px-1.5 py-0.5 text-[10px] text-slate-100"
                      >
                        {BLEND_MODES.map((bm) => (
                          <option key={bm.value} value={bm.value}>
                            {bm.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex items-center gap-2 text-[10px] text-slate-400">
                      <span>الشفافية</span>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.02}
                        value={selectedLayer.opacity}
                        onChange={(e) => updateSelectedLayer({ opacity: Number(e.target.value) })}
                        className="flex-1 accent-indigo-500"
                      />
                      <span className="w-8 font-mono tabular-nums">{Math.round(selectedLayer.opacity * 100)}%</span>
                    </div>
                  </div>
                )}

                {/* Layer Stack (Top -> Bottom visually) */}
                <div className="space-y-1.5">
                  {[...doc.layers].reverse().map((lyr) => {
                    const active = lyr.id === selectedId;
                    return (
                      <div
                        key={lyr.id}
                        onClick={() => setSelectedId(lyr.id)}
                        className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1.5 transition-colors ${
                          active
                            ? 'border-indigo-500/60 bg-indigo-600/20 text-white'
                            : 'border-slate-800/80 bg-[#090b10] text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setDoc((prev) => ({
                              ...prev,
                              layers: prev.layers.map((x) => (x.id === lyr.id ? { ...x, visible: !x.visible } : x)),
                            }));
                          }}
                          className="text-slate-400 hover:text-white"
                        >
                          {lyr.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5 opacity-50" />}
                        </button>
                        <span className="min-w-0 flex-1 truncate text-[11px] font-medium">{lyr.name}</span>
                        <button onClick={(e) => { e.stopPropagation(); moveLayerOrder(lyr.id, 'up'); }} className="text-slate-500 hover:text-white" title="أعلى">
                          <ChevronUp className="h-3 w-3" />
                        </button>
                        <button onClick={(e) => { e.stopPropagation(); moveLayerOrder(lyr.id, 'down'); }} className="text-slate-500 hover:text-white" title="أسفل">
                          <ChevronDown className="h-3 w-3" />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setDoc((prev) => ({
                              ...prev,
                              layers: prev.layers.map((x) => (x.id === lyr.id ? { ...x, locked: !x.locked } : x)),
                            }));
                          }}
                          className="text-slate-500 hover:text-white"
                        >
                          {lyr.locked ? <Lock className="h-3 w-3 text-amber-400" /> : <Unlock className="h-3 w-3" />}
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            addLayer({ ...lyr, name: `${lyr.name} نسخة`, x: lyr.x + 24, y: lyr.y + 24 });
                          }}
                          className="text-slate-500 hover:text-indigo-300"
                          title="تكرار"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            commitDoc((prev) => ({
                              ...prev,
                              layers: prev.layers.filter((x) => x.id !== lyr.id),
                            }));
                            if (selectedId === lyr.id) setSelectedId(null);
                          }}
                          className="text-slate-500 hover:text-rose-400"
                          title="حذف"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ── PANEL 2: PROPERTIES, BG REMOVAL & FILTERS ── */}
            {rightTab === 'props' && (
              <div className="space-y-3">
                {!selectedLayer ? (
                  <p className="py-6 text-center text-xs text-slate-500">اختر طبقة من اللوحة أو قائمة الطبقات لتعديل خصائصها وفلاترها.</p>
                ) : (
                  <>
                    {/* Transform & Flip */}
                    <div className="space-y-2 rounded-xl border border-slate-800 bg-[#090b10] p-2.5">
                      <div className="text-[11px] font-bold text-slate-300">التحويل والتدوير</div>
                      <div className="grid grid-cols-2 gap-2 text-[10px]">
                        <label className="flex flex-col gap-0.5">
                          <span className="text-slate-500">العرض</span>
                          <input type="number" value={selectedLayer.width} onChange={(e) => updateSelectedLayer({ width: Math.max(10, Number(e.target.value)) })} className="rounded border border-slate-700 bg-[#0f121a] px-2 py-1 font-mono" />
                        </label>
                        <label className="flex flex-col gap-0.5">
                          <span className="text-slate-500">الارتفاع</span>
                          <input type="number" value={selectedLayer.height} onChange={(e) => updateSelectedLayer({ height: Math.max(10, Number(e.target.value)) })} className="rounded border border-slate-700 bg-[#0f121a] px-2 py-1 font-mono" />
                        </label>
                      </div>
                      <div className="flex items-center gap-2 text-[10px] text-slate-400">
                        <span>تدوير</span>
                        <input type="range" min={-180} max={180} value={selectedLayer.rotation} onChange={(e) => updateSelectedLayer({ rotation: Number(e.target.value) })} className="flex-1 accent-indigo-500" />
                        <span className="w-9 font-mono tabular-nums">{selectedLayer.rotation}°</span>
                      </div>
                      <div className="flex gap-1.5">
                        <button onClick={() => updateSelectedLayer({ flipX: !selectedLayer.flipX })} className="inline-flex h-7 flex-1 items-center justify-center gap-1 rounded border border-slate-700 bg-[#121620] text-[10px] hover:border-indigo-500/60">
                          <FlipHorizontal className="h-3 w-3" /> قلب أفقي
                        </button>
                        <button onClick={() => updateSelectedLayer({ flipY: !selectedLayer.flipY })} className="inline-flex h-7 flex-1 items-center justify-center gap-1 rounded border border-slate-700 bg-[#121620] text-[10px] hover:border-indigo-500/60">
                          <FlipVertical className="h-3 w-3" /> قلب عمودي
                        </button>
                      </div>
                    </div>

                    {/* Background Removal Tools for Image Layers */}
                    {(selectedLayer.type === 'image' || selectedLayer.type === 'paint') && (
                      <div className="space-y-2 rounded-xl border border-amber-500/30 bg-amber-950/15 p-2.5">
                        <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-300">
                          <Scissors className="h-3.5 w-3.5" />
                          نزع الخلفية (Background Removal)
                        </div>
                        <div className="flex items-center gap-2 text-[10px] text-slate-300">
                          <span>الحساسية</span>
                          <input type="range" min={8} max={130} value={bgTolerance} onChange={(e) => setBgTolerance(Number(e.target.value))} className="flex-1 accent-amber-500" />
                          <span className="w-6 font-mono tabular-nums">{bgTolerance}</span>
                        </div>
                        <div className="flex items-center gap-2 text-[10px] text-slate-300">
                          <span>تنعيم الحواف</span>
                          <input type="range" min={0} max={50} value={bgFeather} onChange={(e) => setBgFeather(Number(e.target.value))} className="flex-1 accent-amber-500" />
                          <span className="w-6 font-mono tabular-nums">{bgFeather}</span>
                        </div>
                        <button
                          onClick={() => void handleRemoveBgOnSelected('auto_edges')}
                          disabled={busyBg}
                          className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-amber-600 text-[11px] font-bold text-white hover:bg-amber-500 disabled:opacity-50"
                        >
                          {busyBg ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Scissors className="h-3.5 w-3.5" />}
                          نزع الخلفية تلقائياً
                        </button>
                      </div>
                    )}

                    {/* Text Properties */}
                    {selectedLayer.type === 'text' && (
                      <div className="space-y-2 rounded-xl border border-slate-800 bg-[#090b10] p-2.5">
                        <div className="text-[11px] font-bold text-slate-300">خصائص النص</div>
                        <textarea
                          value={selectedLayer.text || ''}
                          onChange={(e) => updateSelectedLayer({ text: e.target.value, name: e.target.value.slice(0, 22) || 'نص' })}
                          rows={2}
                          className="w-full rounded border border-slate-700 bg-[#0f121a] p-2 text-xs text-white"
                        />
                        <select
                          value={selectedLayer.fontFamily || 'Cairo'}
                          onChange={(e) => {
                            injectGoogleFontLink(e.target.value);
                            updateSelectedLayer({ fontFamily: e.target.value });
                          }}
                          className="h-8 w-full rounded border border-slate-700 bg-[#0f121a] px-2 text-xs text-white"
                        >
                          {allFonts.map((f) => (
                            <option key={f.family} value={f.family}>
                              {f.family} ({f.tag})
                            </option>
                          ))}
                        </select>
                        <div className="grid grid-cols-2 gap-2 text-[10px]">
                          <label className="flex flex-col gap-0.5">
                            <span className="text-slate-500">الحجم</span>
                            <input type="number" value={selectedLayer.fontSize || 64} onChange={(e) => updateSelectedLayer({ fontSize: Math.max(10, Number(e.target.value)) })} className="rounded border border-slate-700 bg-[#0f121a] px-2 py-1 font-mono" />
                          </label>
                          <label className="flex flex-col gap-0.5">
                            <span className="text-slate-500">السماكة</span>
                            <select value={selectedLayer.fontWeight || '700'} onChange={(e) => updateSelectedLayer({ fontWeight: e.target.value })} className="rounded border border-slate-700 bg-[#0f121a] px-1.5 py-1">
                              <option value="400">عادي 400</option>
                              <option value="600">متوسط 600</option>
                              <option value="700">عريض 700</option>
                              <option value="800">سميك 800</option>
                              <option value="900">فائق 900</option>
                            </select>
                          </label>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[10px]">
                          <label className="flex items-center gap-1">
                            <span>اللون</span>
                            <input type="color" value={selectedLayer.color || '#ffffff'} onChange={(e) => updateSelectedLayer({ color: e.target.value })} className="h-6 w-8 rounded border border-slate-700 bg-transparent" />
                          </label>
                          <label className="flex items-center gap-1">
                            <span>الحد</span>
                            <input type="color" value={selectedLayer.strokeColor || '#000000'} onChange={(e) => updateSelectedLayer({ strokeColor: e.target.value })} className="h-6 w-8 rounded border border-slate-700 bg-transparent" />
                          </label>
                          <label className="flex items-center gap-1">
                            <span>الظل</span>
                            <input type="color" value={selectedLayer.shadowColor || '#000000'} onChange={(e) => updateSelectedLayer({ shadowColor: e.target.value })} className="h-6 w-8 rounded border border-slate-700 bg-transparent" />
                          </label>
                        </div>
                        <div className="flex items-center gap-2 text-[10px] text-slate-400">
                          <span>سماكة الحد</span>
                          <input type="range" min={0} max={28} value={selectedLayer.strokeWidth || 0} onChange={(e) => updateSelectedLayer({ strokeWidth: Number(e.target.value) })} className="flex-1 accent-indigo-500" />
                        </div>
                        <div className="flex items-center gap-2 text-[10px] text-slate-400">
                          <span>توهج/ظل</span>
                          <input type="range" min={0} max={60} value={selectedLayer.shadowBlur || 0} onChange={(e) => updateSelectedLayer({ shadowBlur: Number(e.target.value) })} className="flex-1 accent-indigo-500" />
                        </div>
                      </div>
                    )}

                    {/* Shape Properties */}
                    {selectedLayer.type === 'shape' && (
                      <div className="space-y-2 rounded-xl border border-slate-800 bg-[#090b10] p-2.5">
                        <div className="text-[11px] font-bold text-slate-300">خصائص الشكل</div>
                        <div className="flex items-center gap-2 text-[10px]">
                          <label className="flex items-center gap-1">
                            <span>تعبئة</span>
                            <input type="color" value={selectedLayer.fillColor || '#6366f1'} onChange={(e) => updateSelectedLayer({ fillColor: e.target.value })} className="h-6 w-8 rounded border border-slate-700 bg-transparent" />
                          </label>
                          <label className="flex items-center gap-1">
                            <span>تدرج</span>
                            <input type="color" value={selectedLayer.fillGradientEnd || selectedLayer.fillColor || '#6366f1'} onChange={(e) => updateSelectedLayer({ fillGradientEnd: e.target.value })} className="h-6 w-8 rounded border border-slate-700 bg-transparent" />
                          </label>
                          <label className="flex items-center gap-1">
                            <span>إطار</span>
                            <input type="color" value={selectedLayer.borderColor || '#ffffff'} onChange={(e) => updateSelectedLayer({ borderColor: e.target.value })} className="h-6 w-8 rounded border border-slate-700 bg-transparent" />
                          </label>
                        </div>
                        <div className="flex items-center gap-2 text-[10px] text-slate-400">
                          <span>سماكة الإطار</span>
                          <input type="range" min={0} max={20} value={selectedLayer.borderWidth || 0} onChange={(e) => updateSelectedLayer({ borderWidth: Number(e.target.value) })} className="flex-1 accent-indigo-500" />
                        </div>
                      </div>
                    )}

                    {/* Filters & Adjustments (Photoshop style) */}
                    <div className="space-y-1.5 rounded-xl border border-slate-800 bg-[#090b10] p-2.5">
                      <div className="flex items-center justify-between text-[11px] font-bold text-slate-300">
                        <span>تعديلات وفلاتر الألوان</span>
                        <button onClick={() => updateSelectedLayer({ filters: { ...DEFAULT_FILTERS } })} className="text-[10px] font-normal text-indigo-400 hover:underline">
                          تصفير
                        </button>
                      </div>
                      {[
                        { key: 'brightness' as const, label: 'السطوع', min: 0, max: 200 },
                        { key: 'contrast' as const, label: 'التباين', min: 0, max: 200 },
                        { key: 'saturate' as const, label: 'التشبع', min: 0, max: 250 },
                        { key: 'hueRotate' as const, label: 'تدرج اللون', min: -180, max: 180 },
                        { key: 'blur' as const, label: 'تمويه (Blur)', min: 0, max: 24 },
                        { key: 'grayscale' as const, label: 'أبيض وأسود', min: 0, max: 100 },
                        { key: 'sepia' as const, label: 'عتيق (Sepia)', min: 0, max: 100 },
                        { key: 'invert' as const, label: 'عكس الألوان', min: 0, max: 100 },
                      ].map((f) => (
                        <div key={f.key} className="flex items-center gap-2 text-[10px] text-slate-400">
                          <span className="w-20 shrink-0">{f.label}</span>
                          <input
                            type="range"
                            min={f.min}
                            max={f.max}
                            value={selectedLayer.filters[f.key]}
                            onChange={(e) =>
                              updateSelectedLayer({
                                filters: { ...selectedLayer.filters, [f.key]: Number(e.target.value) },
                              })
                            }
                            className="flex-1 accent-indigo-500"
                          />
                          <span className="w-8 font-mono text-left tabular-nums">{selectedLayer.filters[f.key]}</span>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}

            {/* ── PANEL 3: WEB IMAGE SEARCH ── */}
            {rightTab === 'web' && (
              <div className="space-y-3">
                <p className="text-[11px] leading-relaxed text-slate-400">
                  ابحث عن أي صورة حقيقية من الويب وأدرجها مباشرة داخل التصميم مع خيار نزع الخلفية الفوري.
                </p>
                <div className="flex gap-1.5">
                  <input
                    value={webQuery}
                    onChange={(e) => setWebQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void searchWebImages();
                    }}
                    placeholder="car, gaming, lion, neon city..."
                    className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-[#090b10] px-2.5 py-1.5 text-xs text-white"
                  />
                  <button
                    onClick={() => void searchWebImages()}
                    disabled={searchingWeb}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white hover:bg-indigo-500"
                  >
                    {searchingWeb ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {webResults.map((img) => (
                    <div key={img.id} className="overflow-hidden rounded-lg border border-slate-800 bg-[#090b10]">
                      <img
                        src={`/api/photoshop/proxy-image?url=${encodeURIComponent(img.thumbnailUrl)}`}
                        alt={img.title}
                        loading="lazy"
                        className="h-20 w-full object-cover"
                      />
                      <div className="flex gap-1 p-1">
                        <button
                          onClick={() => void insertImageSrc(img.url, img.title, false)}
                          className="flex-1 rounded bg-slate-800 py-1 text-[10px] font-medium text-slate-200 hover:bg-indigo-600 hover:text-white"
                        >
                          إدراج
                        </button>
                        <button
                          onClick={() => void insertImageSrc(img.url, img.title, true)}
                          className="flex-1 rounded bg-amber-600/25 py-1 text-[10px] font-medium text-amber-300 hover:bg-amber-600 hover:text-white"
                          title="إدراج مع إزالة الخلفية"
                        >
                          بلا خلفية
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ── PANEL 4: THUMBNAIL STUDIO (AI ONLY HERE!) ── */}
            {rightTab === 'thumbs' && (
              <div className="space-y-3">
                <div className="rounded-xl border border-amber-500/30 bg-amber-950/15 p-2.5 text-[11px] leading-relaxed text-amber-200">
                  توليد الصور بالذكاء الاصطناعي مخصص هنا <strong>لصناعة الصور المصغرة (Thumbnails) فقط</strong>، بينما تستخدم صور الويب لبقية التصاميم.
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-slate-300">توليد خلفية صورة مصغرة بالذكاء</label>
                  <textarea
                    value={thumbPrompt}
                    onChange={(e) => setThumbPrompt(e.target.value)}
                    rows={3}
                    placeholder="مثال: سباق سيارات خارقة في شوارع ميامي نيون وقت الغروب، إضاءة درامية سينمائية..."
                    className="w-full rounded-lg border border-slate-700 bg-[#090b10] p-2 text-xs text-white"
                  />
                  <button
                    onClick={() => void generateAiThumbnail()}
                    disabled={generatingThumb || thumbPrompt.trim().length < 4}
                    className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-amber-600 text-xs font-bold text-white hover:bg-amber-500 disabled:opacity-45"
                  >
                    {generatingThumb ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                    توليد خلفية ثامبنيل AI
                  </button>
                </div>

                <div className="space-y-2 pt-1">
                  <div className="text-[11px] font-bold text-slate-300">قوالب صور مصغرة جاهزة (1280×720)</div>
                  {THUMBNAIL_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.id}
                      onClick={() => applyTemplate(tpl.id)}
                      className="flex w-full items-center justify-between rounded-xl border border-slate-800 bg-[#090b10] p-2.5 text-right transition-colors hover:border-indigo-500/60"
                    >
                      <div>
                        <div className="text-xs font-bold text-white">{tpl.labelAr}</div>
                        <div className="text-[10px] text-slate-400">{tpl.subtitleAr}</div>
                      </div>
                      <span
                        className="h-7 w-12 shrink-0 rounded-md border border-slate-700"
                        style={{ background: `linear-gradient(135deg, ${tpl.bgColor}, ${tpl.bgGradientEnd})` }}
                      />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* ── PANEL 5: FONTS + WEB DOWNLOADER ── */}
            {rightTab === 'fonts' && (
              <div className="space-y-3">
                <div className="space-y-2 rounded-xl border border-slate-800 bg-[#090b10] p-2.5">
                  <div className="text-[11px] font-bold text-white">تحميل أي خط من الويب (Google Fonts)</div>
                  <div className="flex gap-1.5">
                    <input
                      dir="ltr"
                      value={newFontName}
                      onChange={(e) => setNewFontName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void loadWebFont();
                      }}
                      placeholder="e.g. Changa, Syne, Lobster..."
                      className="min-w-0 flex-1 rounded border border-slate-700 bg-[#0f121a] px-2 py-1 text-xs text-white"
                    />
                    <button
                      onClick={() => void loadWebFont()}
                      disabled={loadingFont || !newFontName.trim()}
                      className="inline-flex h-8 shrink-0 items-center gap-1 rounded bg-indigo-600 px-2.5 text-[11px] font-semibold text-white hover:bg-indigo-500 disabled:opacity-45"
                    >
                      {loadingFont ? <Loader2 className="h-3 w-3 animate-spin" /> : <Download className="h-3 w-3" />}
                      تحميل
                    </button>
                  </div>
                  <button
                    onClick={() => fontFileInputRef.current?.click()}
                    className="inline-flex h-7 w-full items-center justify-center gap-1.5 rounded border border-dashed border-slate-700 text-[10px] text-slate-300 hover:border-indigo-500/60 hover:text-white"
                  >
                    <Upload className="h-3 w-3" />
                    رفع خط من جهازك (.ttf / .otf / .woff2)
                  </button>
                </div>

                <input
                  value={fontSearch}
                  onChange={(e) => setFontSearch(e.target.value)}
                  placeholder="ابحث داخل الخطوط المتوفرة..."
                  className="w-full rounded-lg border border-slate-800 bg-[#090b10] px-2.5 py-1.5 text-xs text-white"
                />

                <div className="space-y-1">
                  {allFonts.map((f) => (
                    <button
                      key={f.family}
                      onClick={() => {
                        injectGoogleFontLink(f.family);
                        if (selectedLayer?.type === 'text') {
                          updateSelectedLayer({ fontFamily: f.family });
                          flash(`تم تطبيق خط ${f.family}`);
                        } else {
                          flash(`تم تحميل خط ${f.family} — اختر طبقة نص لتطبيقه.`);
                        }
                      }}
                      className="flex w-full items-center justify-between rounded-lg border border-slate-800/80 bg-[#090b10] px-2.5 py-2 text-right hover:border-indigo-500/60"
                    >
                      <span style={{ fontFamily: `"${f.family}", sans-serif` }} className="text-xs font-semibold text-white">
                        {f.family}
                      </span>
                      <span className="text-[10px] text-slate-500">{f.tag}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* ── PANEL 6: LIVE THUMBNAIL BUILD QUEUE & DISCORD DELIVERY ── */}
            {rightTab === 'jobs' && (
              <div className="space-y-3">
                {/* New live thumbnail request form */}
                <div className="space-y-2 rounded-xl border border-slate-800 bg-[#090b10] p-2.5">
                  <div className="text-[11px] font-bold text-white">طلب صورة مصغرة جديدة (بث مباشر)</div>
                  <textarea
                    value={thumbJobPrompt}
                    onChange={(e) => setThumbJobPrompt(e.target.value)}
                    rows={3}
                    placeholder="مثال: مواجهة ناروتو ضد ساسكي بخلفية نار وبرق وعناصر إضافية..."
                    className="w-full resize-none rounded-lg border border-slate-700 bg-[#0f121a] p-2 text-xs text-white placeholder-slate-500 focus:border-indigo-500/60 focus:outline-none"
                  />

                  <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-300">
                    <input
                      type="checkbox"
                      checked={thumbJobUseAi}
                      onChange={(e) => setThumbJobUseAi(e.target.checked)}
                      className="h-3.5 w-3.5 accent-amber-500"
                    />
                    <span>استخدام توليد خلفية AI (مسموح للصور المصغرة فقط)</span>
                  </label>

                  <div className="space-y-1.5 border-t border-slate-800/80 pt-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-300">
                        <input
                          type="checkbox"
                          checked={sendThumbToDiscord && discordConnected && discordTargets.length > 0}
                          disabled={!discordConnected || discordTargets.length === 0}
                          onChange={(e) => setSendThumbToDiscord(e.target.checked)}
                          className="h-3.5 w-3.5 accent-sky-500"
                        />
                        <span>إرسال تلقائي لديسكورد</span>
                      </label>
                      <span className={`text-[10px] ${discordConnected ? 'text-emerald-400' : 'text-slate-500'}`}>
                        {discordConnected ? 'متصل' : 'غير متصل'}
                      </span>
                    </div>
                    {discordTargets.length > 0 && (
                      <select
                        value={discordChannelId}
                        onChange={(e) => setDiscordChannelId(e.target.value)}
                        className="h-8 w-full rounded-lg border border-slate-700 bg-[#0f121a] px-2 text-[11px] text-slate-100 focus:border-indigo-500/60 focus:outline-none"
                      >
                        {discordTargets.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <button
                    onClick={() => void handleLaunchThumbJob()}
                    disabled={launchingThumbJob || thumbJobPrompt.trim().length < 3}
                    className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-xs font-bold text-white hover:bg-indigo-500 disabled:opacity-45"
                  >
                    {launchingThumbJob ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                    ابدأ بناء الصورة المصغرة
                  </button>
                </div>

                {/* Multi-request switcher list */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>لائحة الطلبات ({thumbJobs.length})</span>
                    {hasActiveThumbJobs && <span className="text-amber-400">يعمل الآن</span>}
                  </div>
                  {thumbJobs.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-800 p-4 text-center text-[11px] text-slate-500">
                      لا توجد طلبات صور مصغرة بعد. أطلق طلباً بالأعلى لتشاهد بناءه خطوة بخطوة.
                    </div>
                  ) : (
                    <div className="max-h-40 space-y-1 overflow-y-auto rounded-xl border border-slate-800 bg-[#090b10] p-1">
                      {thumbJobs.map((job) => {
                        const isSelected = activeThumbJob?.id === job.id;
                        const isRunning = ['queued', 'planning', 'assets', 'composing', 'upgrade'].includes(job.status);
                        return (
                          <button
                            key={job.id}
                            onClick={() => setActiveThumbJobId(job.id)}
                            className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-right transition-colors ${
                              isSelected
                                ? 'bg-indigo-600/20 text-white ring-1 ring-inset ring-indigo-500/50'
                                : 'text-slate-300 hover:bg-slate-800/60'
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-1.5">
                              {isRunning ? (
                                <Loader2 className="h-3 w-3 shrink-0 animate-spin text-amber-400" />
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
                              <span className="truncate text-[11px] font-semibold">
                                {job.title || job.prompt.slice(0, 32)}
                              </span>
                            </div>
                            <span className="shrink-0 font-mono text-[10px] text-slate-400 tabular-nums">
                              {job.progress}%
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Live Viewer for Active Thumbnail Job */}
                {activeThumbJob && (
                  <div className="space-y-2 rounded-xl border border-slate-800 bg-[#090b10] p-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-white">
                          {activeThumbJob.title || activeThumbJob.prompt.slice(0, 40)}
                        </div>
                        <div className="text-[10px] text-slate-400">{activeThumbJob.phase_note}</div>
                      </div>
                      <span className="shrink-0 font-mono text-[11px] font-bold text-indigo-300 tabular-nums">
                        {activeThumbJob.progress}%
                      </span>
                    </div>

                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className={`h-full transition-all duration-500 ${
                          activeThumbJob.status === 'failed'
                            ? 'bg-rose-500'
                            : activeThumbJob.status === 'completed'
                              ? 'bg-emerald-500'
                              : 'bg-indigo-500'
                        }`}
                        style={{ width: `${activeThumbJob.progress}%` }}
                      />
                    </div>

                    {activeThumbJob.preview_data_url && (
                      <div className="overflow-hidden rounded-lg border border-slate-800 bg-black">
                        <img
                          src={activeThumbJob.preview_data_url}
                          alt={activeThumbJob.title || 'معاينة الصورة المصغرة'}
                          className="aspect-video w-full object-cover"
                        />
                      </div>
                    )}

                    {/* Live Watch Toggle + Step-by-Step Replay (Raw -> Cutout -> FX -> Font & Text) */}
                    <div className="flex items-center gap-1.5">
                      <label className="flex flex-1 cursor-pointer items-center gap-1.5 rounded-md border border-slate-800 bg-[#06080d] px-2 py-1 text-[10px] text-slate-300">
                        <input
                          type="checkbox"
                          checked={watchLiveOnCanvas}
                          onChange={(e) => setWatchLiveOnCanvas(e.target.checked)}
                          className="h-3 w-3 accent-emerald-500"
                        />
                        <span>عرض مباشر على لوحة الفوتوشوب</span>
                      </label>
                      {thumbSnapshots.length > 0 && (
                        <button
                          onClick={handleReplaySnapshots}
                          disabled={replayingSteps}
                          className="inline-flex h-6 shrink-0 items-center gap-1 rounded-md bg-amber-500/20 px-2 text-[10px] font-bold text-amber-300 hover:bg-amber-500/30 disabled:opacity-50"
                        >
                          <Play className="h-2.5 w-2.5" />
                          {replayingSteps ? 'يعرض...' : `إعادة الخطوات (${thumbSnapshots.length})`}
                        </button>
                      )}
                    </div>

                    {thumbSnapshots.length > 0 && (
                      <div className="flex gap-1.5 overflow-x-auto pb-1">
                        {thumbSnapshots.map((snap, sIdx) => (
                          <button
                            key={snap.id}
                            onClick={() => {
                              setReplayingSteps(false);
                              setActiveReplayStep(sIdx);
                              applySnapshotToCanvas(snap);
                            }}
                            title={snap.label}
                            className={`w-20 shrink-0 overflow-hidden rounded border text-right transition-colors ${
                              activeReplayStep === sIdx
                                ? 'border-amber-400 ring-1 ring-amber-400/60'
                                : 'border-slate-700/80 hover:border-indigo-400'
                            }`}
                          >
                            <img
                              src={snap.preview_data_url}
                              alt={snap.label}
                              className="aspect-video w-full object-cover"
                            />
                            <div className="truncate bg-[#06080d] px-1 py-0.5 text-[8px] text-slate-300">
                              {sIdx + 1}. {snap.label}
                            </div>
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Characters + YouTube Comparison Verdict + Auto-Fixes */}
                    {(() => {
                      let ytRefs: ParsedYouTubeRef[] = [];
                      let critique: ParsedThumbCritique | null = null;
                      let charNames: string[] = [];
                      try {
                        const rawYt = JSON.parse(activeThumbJob.youtube_refs_json || '[]');
                        if (Array.isArray(rawYt)) ytRefs = rawYt;
                      } catch {
                        // ignore
                      }
                      try {
                        const rawC = JSON.parse(activeThumbJob.critique_json || '{}');
                        if (rawC && typeof rawC.score === 'number') critique = rawC;
                      } catch {
                        // ignore
                      }
                      try {
                        const rawCh = JSON.parse(activeThumbJob.character_names_json || '[]');
                        if (Array.isArray(rawCh)) charNames = rawCh;
                      } catch {
                        // ignore
                      }
                      if (!charNames.length && !critique && !ytRefs.length) return null;
                      return (
                        <div className="space-y-2 rounded-lg border border-slate-800/90 bg-[#06080d] p-2 text-[10px]">
                          {charNames.length > 0 && (
                            <div className="text-slate-300">
                              <span className="font-bold text-indigo-300">الشخصيات:</span>{' '}
                              {charNames.join(' · ')}
                            </div>
                          )}

                          {critique && (
                            <div className="space-y-1 border-t border-slate-800/70 pt-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-slate-200">
                                  تقييم المقارنة مع يوتيوب
                                </span>
                                <span
                                  className={`font-mono font-bold tabular-nums ${
                                    (critique.score || 0) >= 82 ? 'text-emerald-400' : 'text-amber-400'
                                  }`}
                                >
                                  {critique.score}/100 · جولة {critique.round || 1}
                                </span>
                              </div>
                              {critique.summaryAr && (
                                <p className="leading-relaxed text-slate-400">{critique.summaryAr}</p>
                              )}
                              {typeof critique.draftContrast === 'number' && typeof critique.ytAvgContrast === 'number' && (
                                <div className="font-mono text-[9px] text-slate-500 tabular-nums">
                                  تباين {critique.draftContrast}/{critique.ytAvgContrast} · تشبع{' '}
                                  {critique.draftSaturation}/{critique.ytAvgSaturation}
                                </div>
                              )}
                              {Array.isArray(critique.fixesApplied) && critique.fixesApplied.length > 0 && (
                                <div className="space-y-0.5 text-emerald-300/90">
                                  <div className="font-bold text-emerald-400">تحسينات نُفّذت تلقائياً:</div>
                                  {critique.fixesApplied.map((fx, idx) => (
                                    <div key={idx}>• {fx}</div>
                                  ))}
                                </div>
                              )}
                              {Array.isArray(critique.missing) && critique.missing.length > 0 && (critique.score || 0) < 82 && (
                                <div className="space-y-0.5 text-amber-300/90">
                                  <div className="font-bold text-amber-400">نواقص مرصودة:</div>
                                  {critique.missing.slice(0, 3).map((ms, idx) => (
                                    <div key={idx}>• {ms}</div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}

                          {ytRefs.length > 0 && (
                            <div className="space-y-1 border-t border-slate-800/70 pt-1.5">
                              <div className="font-bold text-slate-300">
                                مراجع يوتيوب للمقارنة ({ytRefs.length})
                              </div>
                              <div className="flex gap-1.5 overflow-x-auto pb-1">
                                {ytRefs.slice(0, 5).map((ref) => (
                                  <a
                                    key={ref.videoId}
                                    href={ref.watchUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    title={ref.title}
                                    className="w-24 shrink-0 overflow-hidden rounded border border-slate-700/80 bg-black hover:border-rose-500/70"
                                  >
                                    <img
                                      src={ref.thumbnailUrl}
                                      alt={ref.title}
                                      className="aspect-video w-full object-cover"
                                    />
                                  </a>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* Compact YouTube Style Training Box */}
                    <div className="space-y-1.5 rounded-lg border border-indigo-500/30 bg-[#070a12] p-2">
                      <div className="text-[10px] font-bold text-indigo-300">
                        تدريب تيرو على تقليد صور يوتيوب
                      </div>
                      <div className="flex gap-1.5">
                        <input
                          value={ytTrainTopic}
                          onChange={(e) => setYtTrainTopic(e.target.value)}
                          placeholder="مثال: GTA 6 أو تحديات MrBeast"
                          className="h-7 min-w-0 flex-1 rounded border border-slate-700 bg-[#0b0f19] px-2 text-[10px] text-slate-100 placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                        />
                        <button
                          onClick={() => {
                            const topic = ytTrainTopic.trim();
                            if (topic.length < 2 || ytTraining) return;
                            setYtTraining(true);
                            setYtTrainNotice('');
                            void fetch('/api/photoshop/train-from-youtube', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ topic }),
                            })
                              .then((r) => r.json())
                              .then((d) => {
                                if (d?.ok) {
                                  setYtTrainNotice(`✅ تدرب على ${d.analyzedCount} صورة من يوتيوب لـ "${topic}"!`);
                                  setYtTrainTopic('');
                                } else {
                                  setYtTrainNotice(d?.error || 'تعذر التدريب الآن.');
                                }
                              })
                              .catch(() => setYtTrainNotice('تعذر الاتصال بالسيرفر.'))
                              .finally(() => setYtTraining(false));
                          }}
                          disabled={ytTraining || ytTrainTopic.trim().length < 2}
                          className="h-7 shrink-0 rounded bg-indigo-600 px-2.5 text-[10px] font-bold text-white hover:bg-indigo-500 disabled:opacity-45"
                        >
                          {ytTraining ? 'جاري...' : 'تعلّم'}
                        </button>
                      </div>
                      {ytTrainNotice && (
                        <div className="text-[10px] text-emerald-300">{ytTrainNotice}</div>
                      )}
                    </div>

                    {activeThumbJob.error && (
                      <div className="rounded-lg border border-rose-500/30 bg-rose-950/30 p-2 text-[10px] text-rose-300">
                        {activeThumbJob.error}
                      </div>
                    )}

                    {activeThumbJob.logs && activeThumbJob.logs.length > 0 && (
                      <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-slate-800/80 bg-[#05070b] p-2 font-mono text-[10px] text-slate-400">
                        {activeThumbJob.logs.map((lg) => (
                          <div key={lg.id} className="flex gap-1.5">
                            <span className="shrink-0 text-slate-600 tabular-nums">
                              {new Date(lg.created_at).toLocaleTimeString('en-GB', { hour12: false })}
                            </span>
                            <span className="shrink-0 text-indigo-400">[{lg.phase}]</span>
                            <span className="break-words text-slate-300">{lg.message}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {activeThumbJob.status === 'completed' && activeThumbJob.preview_data_url && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        <button
                          onClick={() => handleLoadThumbJobToCanvas(activeThumbJob)}
                          className="inline-flex h-7 flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-md bg-indigo-600 px-2 text-[11px] font-semibold text-white hover:bg-indigo-500"
                        >
                          <Layers className="h-3 w-3" />
                          فتح في المحرر
                        </button>
                        <a
                          href={activeThumbJob.preview_data_url}
                          download={`${(activeThumbJob.title || 'thumbnail').replace(/[^\w\u0600-\u06FF-]+/g, '_')}.png`}
                          className="inline-flex h-7 items-center justify-center gap-1 whitespace-nowrap rounded-md border border-slate-700 bg-slate-900 px-2 text-[11px] font-medium text-slate-200 hover:border-amber-500/60"
                        >
                          <Download className="h-3 w-3" />
                          PNG
                        </a>
                        <button
                          onClick={() => void handleSendThumbJobToDiscord(activeThumbJob.id)}
                          disabled={sendingThumbJobId === activeThumbJob.id || !discordChannelId}
                          className="inline-flex h-7 w-full items-center justify-center gap-1 whitespace-nowrap rounded-md bg-sky-600 px-2 text-[11px] font-semibold text-white hover:bg-sky-500 disabled:opacity-45"
                        >
                          {sendingThumbJobId === activeThumbJob.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Send className="h-3 w-3" />
                          )}
                          {activeThumbJob.discord_status === 'sent' ? 'إعادة الإرسال لديسكورد' : 'إرسال لديسكورد'}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
