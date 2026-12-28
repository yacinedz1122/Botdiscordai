import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bell,
  Copy,
  Check,
  Gamepad2,
  Hash,
  Home,
  Image as ImageIcon,
  Instagram,
  KeyRound,
  LayoutGrid,
  MessageSquare,
  Send,
  Sparkles,
  User,
  X,
  Youtube,
  Zap,
} from 'lucide-react';
import SmartHouse3D, {
  type SmartHouse3DHandle,
  type SmartHouseState,
} from './SmartHouse3D';
import GameStudioPanel from './GameStudioPanel';
import PhotoshopStudio from './PhotoshopStudio';
import YouTubeBotPanel from './YouTubeBotPanel';

type OsMode = 'house' | 'studio' | 'photoshop' | 'discord' | 'instagram' | 'youtube' | 'config';

interface GuildChannel {
  id: string;
  name: string;
}

interface GuildItem {
  id: string;
  name: string;
  icon: string | null;
  memberCount: number;
  unread: number;
  channels: GuildChannel[];
}

interface DiscordDmItem {
  channelId: string;
  userName: string;
  lastMessage: string;
  updatedAt: string;
  unread: number;
}

interface InstagramThreadItem {
  threadId: string;
  name: string;
  handle: string;
  lastMessage: string;
  updatedAt: string;
  unread: number;
}

interface ChatMessage {
  id: string;
  authorName: string;
  authorAvatar?: string;
  handle?: string;
  isSelf: boolean;
  isBot?: boolean;
  content: string;
  createdAt: string;
  snapshot?: string;
  actions?: Array<{ tool: string; args: Record<string, string> }>;
}

interface LifeOsAlert {
  id: string;
  platform: 'discord_guild' | 'discord_dm' | 'instagram';
  targetId: string;
  title: string;
  preview: string;
  aiReply?: string;
  createdAt: number;
}

interface FeedResponse {
  ok: boolean;
  discordConnected: boolean;
  guilds: GuildItem[];
  dms: DiscordDmItem[];
  instagramThreads: InstagramThreadItem[];
  badges: {
    discord: number;
    instagram: number;
  };
  latestAlerts: LifeOsAlert[];
  houseState: SmartHouseState;
}

interface IntegrationStatus {
  geminiConfigured: boolean;
  discordConnected: boolean;
  discordUsername: string;
  discordExternalApiConfigured: boolean;
  instagramConfigured: boolean;
}

const DEFAULT_HOUSE_STATE: SmartHouseState = {
  lights: { living: true, desk: true, bedroom: true, ceiling: true },
  decor: {
    walls: '#242936',
    sofa: '#334155',
    rug: '#3f3f46',
    desk: '#3a2c24',
    ambiance: 'cozy',
  },
  cameraTarget: 'overview',
};

function UnreadBadge({ count }: { count: number }) {
  if (!count || count <= 0) return null;
  const label = count > 99 ? '99+' : String(count);
  return (
    <span className="pointer-events-none absolute -top-1 -left-1 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold leading-none text-white tabular-nums ring-2 ring-[#0c0e13]">
      {label}
    </span>
  );
}

function getInitials(name: string): string {
  const clean = (name || '?').trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return clean.slice(0, 2).toUpperCase();
}

function formatShortTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('ar-SA', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

interface LifeOsDashboardProps {
  onOpenClassic: () => void;
}

export default function LifeOsDashboard({ onOpenClassic }: LifeOsDashboardProps) {
  const [mode, setMode] = useState<OsMode>(() => {
    try {
      const m = new URLSearchParams(window.location.search).get('mode');
      if (m === 'studio' || m === 'photoshop' || m === 'discord' || m === 'instagram' || m === 'youtube' || m === 'config') {
        return m;
      }
    } catch {
      // ignore
    }
    return 'house';
  });
  const [autoSwitch, setAutoSwitch] = useState(true);

  const [discordConnected, setDiscordConnected] = useState(false);
  const [guilds, setGuilds] = useState<GuildItem[]>([]);
  const [dms, setDms] = useState<DiscordDmItem[]>([]);
  const [igThreads, setIgThreads] = useState<InstagramThreadItem[]>([]);
  const [badges, setBadges] = useState<{ discord: number; instagram: number }>({
    discord: 0,
    instagram: 0,
  });

  const [integrations, setIntegrations] = useState<IntegrationStatus>({
    geminiConfigured: false,
    discordConnected: false,
    discordUsername: 'Tiro',
    discordExternalApiConfigured: false,
    instagramConfigured: false,
  });

  // Discord selection state
  const [discordScope, setDiscordScope] = useState<'guild' | 'dm'>('dm');
  const [selectedGuildId, setSelectedGuildId] = useState<string>('');
  const [selectedChannelId, setSelectedChannelId] = useState<string>('');
  const [selectedChannelLabel, setSelectedChannelLabel] = useState<string>('');
  const [discordMessages, setDiscordMessages] = useState<ChatMessage[]>([]);
  const [discordInput, setDiscordInput] = useState('');
  const [discordSending, setDiscordSending] = useState(false);

  // Instagram selection state
  const [selectedIgThread, setSelectedIgThread] = useState<string>('ig_yassin');
  const [igMessages, setIgMessages] = useState<ChatMessage[]>([]);
  const [igInput, setIgInput] = useState('');
  const [igSending, setIgSending] = useState(false);

  // 3D House & Resident AI chat state
  const houseRef = useRef<SmartHouse3DHandle | null>(null);
  const [houseState, setHouseState] = useState<SmartHouseState>(DEFAULT_HOUSE_STATE);
  const [houseMessages, setHouseMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome_house',
      authorName: 'Tiro',
      isSelf: false,
      content:
        'أهلاً بك في بيتي الذكي! تقدر تقولي: "طفي نور المكتب"، "خل الجو سايبر"، أو "شوف المكتب وقولي وش تشوف".',
      createdAt: new Date().toISOString(),
    },
  ]);
  const [houseInput, setHouseInput] = useState('');
  const [houseBusy, setHouseBusy] = useState(false);

  // Notifications & Autonomous Announcement Toast
  const seenAlertIdsRef = useRef<Set<string>>(new Set());
  const firstFeedLoadedRef = useRef(false);
  const [activeToast, setActiveToast] = useState<LifeOsAlert | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const houseEndRef = useRef<HTMLDivElement | null>(null);
  const discordEndRef = useRef<HTMLDivElement | null>(null);
  const igEndRef = useRef<HTMLDivElement | null>(null);

  // Load initial integration status & persisted room state once
  useEffect(() => {
    let active = true;
    fetch('/api/life-os/config')
      .then((r) => r.json())
      .then((data) => {
        if (!active || !data?.ok) return;
        setIntegrations(data.integrations);
        if (data.houseState) setHouseState(data.houseState);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const markRead = useCallback(async (key: string) => {
    try {
      await fetch('/api/life-os/mark-read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key }),
      });
    } catch {
      // ignore
    }
  }, []);

  const loadDiscordMessages = useCallback(async (channelId: string) => {
    if (!channelId) return;
    try {
      const res = await fetch(`/api/life-os/discord/messages?channelId=${encodeURIComponent(channelId)}`);
      const data = await res.json();
      if (data?.ok && Array.isArray(data.messages)) {
        setDiscordMessages(data.messages);
      }
    } catch {
      // ignore
    }
  }, []);

  const loadIgMessages = useCallback(async (threadId: string) => {
    if (!threadId) return;
    try {
      const res = await fetch(`/api/life-os/instagram/messages?threadId=${encodeURIComponent(threadId)}`);
      const data = await res.json();
      if (data?.ok && Array.isArray(data.messages)) {
        setIgMessages(data.messages);
      }
    } catch {
      // ignore
    }
  }, []);

  // Handle opening an alert (manual click or autonomous switch)
  const openAlert = useCallback(
    (alert: LifeOsAlert) => {
      setActiveToast(null);
      if (alert.platform === 'instagram') {
        setMode('instagram');
        setSelectedIgThread(alert.targetId);
        void markRead(`ig:${alert.targetId}`);
        void loadIgMessages(alert.targetId);
      } else if (alert.platform === 'discord_dm') {
        setMode('discord');
        setDiscordScope('dm');
        setSelectedChannelId(alert.targetId);
        setSelectedChannelLabel(alert.title);
        void markRead(`dm:${alert.targetId}`);
        void loadDiscordMessages(alert.targetId);
      } else {
        setMode('discord');
        setDiscordScope('guild');
        setSelectedGuildId(alert.targetId);
        void markRead(`guild:${alert.targetId}`);
      }
    },
    [loadDiscordMessages, loadIgMessages, markRead]
  );

  // Real-time lightweight feed polling (pauses automatically when tab is hidden)
  const fetchFeed = useCallback(async () => {
    if (document.visibilityState === 'hidden') return;
    try {
      const res = await fetch('/api/life-os/feed');
      const data = (await res.json()) as FeedResponse;
      if (!data?.ok) return;

      setDiscordConnected(data.discordConnected);
      setGuilds(data.guilds || []);
      setDms(data.dms || []);
      setIgThreads(data.instagramThreads || []);
      setBadges(data.badges || { discord: 0, instagram: 0 });

      // Seed initial selection smoothly without forcing switch
      if (!firstFeedLoadedRef.current) {
        firstFeedLoadedRef.current = true;
        for (const a of data.latestAlerts || []) {
          seenAlertIdsRef.current.add(a.id);
        }
        if (data.guilds.length > 0 && !selectedGuildId) {
          setSelectedGuildId(data.guilds[0].id);
          if (data.guilds[0].channels.length > 0) {
            setDiscordScope('guild');
            setSelectedChannelId(data.guilds[0].channels[0].id);
            setSelectedChannelLabel(`#${data.guilds[0].channels[0].name}`);
          }
        } else if (data.dms.length > 0 && !selectedChannelId) {
          setDiscordScope('dm');
          setSelectedChannelId(data.dms[0].channelId);
          setSelectedChannelLabel(data.dms[0].userName);
        }
        if (data.instagramThreads.length > 0 && !selectedIgThread) {
          setSelectedIgThread(data.instagramThreads[0].threadId);
        }
        return;
      }

      // Detect truly new incoming alerts
      const freshAlert = (data.latestAlerts || []).find(
        (a) => !seenAlertIdsRef.current.has(a.id)
      );
      for (const a of data.latestAlerts || []) {
        seenAlertIdsRef.current.add(a.id);
      }

      if (freshAlert) {
        setActiveToast(freshAlert);
        if (autoSwitch && freshAlert.platform !== 'discord_guild') {
          setHouseMessages((prev) => [
            ...prev,
            {
              id: `auto_${freshAlert.id}`,
              authorName: 'Tiro',
              isSelf: false,
              content:
                freshAlert.platform === 'instagram'
                  ? `وصلتني رسالة جديدة على إنستغرام (${freshAlert.title}) — جاري التحويل للرد الآن...`
                  : `وصلتني رسالة خاصة جديدة على ديسكورد (${freshAlert.title}) — جاري التحويل للرد الآن...`,
              createdAt: new Date().toISOString(),
            },
          ]);
          window.setTimeout(() => openAlert(freshAlert), 1400);
        }
      }
    } catch {
      // ignore transient network error
    }
  }, [autoSwitch, openAlert, selectedChannelId, selectedGuildId, selectedIgThread]);

  useEffect(() => {
    void fetchFeed();
    const timer = window.setInterval(() => {
      void fetchFeed();
    }, 5000);
    const onVis = () => {
      if (document.visibilityState === 'visible') void fetchFeed();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [fetchFeed]);

  // Load selected Discord channel/DM history
  useEffect(() => {
    if (mode === 'discord' && selectedChannelId) {
      void loadDiscordMessages(selectedChannelId);
    }
  }, [mode, selectedChannelId, loadDiscordMessages]);

  // Load selected Instagram thread history
  useEffect(() => {
    if (mode === 'instagram' && selectedIgThread) {
      void loadIgMessages(selectedIgThread);
    }
  }, [mode, selectedIgThread, loadIgMessages]);

  // Auto-scroll active chats
  useEffect(() => {
    houseEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [houseMessages.length]);
  useEffect(() => {
    discordEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [discordMessages.length]);
  useEffect(() => {
    igEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [igMessages.length]);

  // ── 3D Smart House AI Chat & Vision Snapshot Loop ──────────────────────────
  const sendHousePrompt = async (customPrompt?: string) => {
    const prompt = (customPrompt ?? houseInput).trim();
    if (!prompt || houseBusy) return;
    if (!customPrompt) setHouseInput('');

    setHouseMessages((prev) => [
      ...prev,
      {
        id: `u_${Date.now()}`,
        authorName: 'أنت',
        isSelf: true,
        content: prompt,
        createdAt: new Date().toISOString(),
      },
    ]);
    setHouseBusy(true);

    try {
      const res = await fetch('/api/life-os/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, houseState }),
      });
      const data = await res.json();
      if (data?.ok) {
        if (data.houseState) setHouseState(data.houseState);

        // Execute imperative Three.js tool calls cleanly on GPU/CPU
        const actions: Array<{ tool: string; args: Record<string, string> }> =
          Array.isArray(data.actions) ? data.actions : [];
        for (const a of actions) {
          if (a.tool === 'controlLight') {
            houseRef.current?.controlLight(
              a.args.room as 'living' | 'desk' | 'bedroom' | 'ceiling' | 'all',
              a.args.state as 'on' | 'off'
            );
          } else if (a.tool === 'changeDecor') {
            houseRef.current?.changeDecor(
              a.args.item as 'walls' | 'sofa' | 'rug' | 'desk' | 'ambiance',
              a.args.colorOrStyle
            );
          } else if (a.tool === 'lookAt') {
            houseRef.current?.lookAt(a.args.target as SmartHouseState['cameraTarget']);
          }
        }

        setHouseMessages((prev) => [
          ...prev,
          {
            id: `a_${Date.now()}`,
            authorName: 'Tiro',
            isSelf: false,
            content: data.reply || 'تم!',
            actions,
            createdAt: new Date().toISOString(),
          },
        ]);

        // If Gemini invoked lookAt, wait briefly for smooth damping then capture snapshot for Vision
        if (data.requestVisionSnapshot) {
          window.setTimeout(async () => {
            const snap = houseRef.current?.captureSnapshot();
            if (!snap) {
              setHouseBusy(false);
              return;
            }
            try {
              const vRes = await fetch('/api/life-os/assistant', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  snapshotBase64: snap,
                  houseState: data.houseState || houseState,
                }),
              });
              const vData = await vRes.json();
              setHouseMessages((prev) => [
                ...prev,
                {
                  id: `v_${Date.now()}`,
                  authorName: 'Tiro',
                  isSelf: false,
                  content: vData?.reply || 'نظرت نحو الغرفة وكل شيء يبدو متناسقاً!',
                  snapshot: snap,
                  createdAt: new Date().toISOString(),
                },
              ]);
            } catch {
              // ignore vision fallback error
            } finally {
              setHouseBusy(false);
            }
          }, 700);
          return;
        }
      }
    } catch {
      setHouseMessages((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          authorName: 'Tiro',
          isSelf: false,
          content: 'تعذر الاتصال بالمساعد حالياً، تأكد من تشغيل السيرفر.',
          createdAt: new Date().toISOString(),
        },
      ]);
    }
    setHouseBusy(false);
  };

  // ── Discord Send ───────────────────────────────────────────────────────────
  const sendDiscordMessage = async () => {
    const content = discordInput.trim();
    if (!content || !selectedChannelId || discordSending) return;
    setDiscordInput('');
    setDiscordSending(true);
    try {
      const res = await fetch('/api/life-os/discord/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channelId: selectedChannelId,
          guildId: discordScope === 'guild' ? selectedGuildId : 'dm',
          content,
        }),
      });
      if (res.ok) {
        await loadDiscordMessages(selectedChannelId);
      }
    } finally {
      setDiscordSending(false);
    }
  };

  // ── Instagram Send ─────────────────────────────────────────────────────────
  const sendIgMessage = async () => {
    const content = igInput.trim();
    if (!content || igSending) return;
    setIgInput('');
    setIgSending(true);
    try {
      const res = await fetch('/api/life-os/instagram/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          threadId: selectedIgThread,
          content,
        }),
      });
      if (res.ok) {
        await loadIgMessages(selectedIgThread);
      }
    } finally {
      setIgSending(false);
    }
  };

  // ── Trigger Test Event (Red Badge + Autonomous AI Reply) ───────────────────
  const simulateIncoming = async (platform: 'discord_dm' | 'instagram') => {
    try {
      const res = await fetch('/api/life-os/simulate-event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platform,
          sender: platform === 'instagram' ? 'سارة' : 'خالد',
          text:
            platform === 'instagram'
              ? 'هلا تيرو! كيف ألوان غرفتك الجديدة اليوم؟'
              : 'تيرو تعال شوي في الخاص، عندي فكرة لسيرفرنا!',
        }),
      });
      if (res.ok) {
        void fetchFeed();
      }
    } catch {
      // ignore
    }
  };

  const copyText = (key: string, value: string) => {
    void navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1600);
  };

  const activeGuild = guilds.find((g) => g.id === selectedGuildId) || null;
  const activeIgMeta = igThreads.find((t) => t.threadId === selectedIgThread) || null;
  const totalUnread = badges.discord + badges.instagram;

  return (
    <div
      dir="rtl"
      className="flex h-dvh w-full flex-col-reverse overflow-hidden bg-[#0c0e13] text-slate-100 md:flex-row"
    >
      {/* ── LEFT ICON RAIL (Bottom Bar on Mobile, Narrow Sidebar on Desktop) ── */}
      <nav
        aria-label="التنقل الرئيسي"
        className="flex h-14 shrink-0 items-center justify-around border-t border-slate-800/80 bg-[#080a0e] px-2 md:h-full md:w-[68px] md:flex-col md:justify-start md:gap-2.5 md:border-t-0 md:border-l md:py-3.5"
      >
        {/* Brand mark on desktop */}
        <div
          title="Tiro Life OS"
          className="hidden h-11 w-11 items-center justify-center rounded-2xl bg-indigo-600 text-sm font-black tracking-tight text-white md:flex"
        >
          TR
        </div>
        <div className="hidden h-px w-8 bg-slate-800 md:block" />

        {/* 3D House */}
        <button
          onClick={() => setMode('house')}
          title="البيت الذكي ثلاثي الأبعاد"
          className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl transition-colors ${
            mode === 'house'
              ? 'bg-indigo-600 text-white'
              : 'bg-[#141720] text-slate-400 hover:rounded-xl hover:bg-indigo-500/20 hover:text-indigo-300'
          }`}
        >
          <Home className="h-5 w-5" />
        </button>

        {/* Universal Game Engine Studio */}
        <button
          onClick={() => setMode('studio')}
          title="استوديو ومحرك صناعة الألعاب"
          className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl transition-colors ${
            mode === 'studio'
              ? 'bg-amber-600 text-white'
              : 'bg-[#141720] text-slate-400 hover:rounded-xl hover:bg-amber-500/20 hover:text-amber-300'
          }`}
        >
          <Gamepad2 className="h-5 w-5" />
        </button>

        {/* Photoshop & Thumbnail Studio */}
        <button
          onClick={() => setMode('photoshop')}
          title="فوتوشوب وصانع الصور المصغرة"
          className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl transition-colors ${
            mode === 'photoshop'
              ? 'bg-sky-600 text-white'
              : 'bg-[#141720] text-slate-400 hover:rounded-xl hover:bg-sky-500/20 hover:text-sky-300'
          }`}
        >
          <ImageIcon className="h-5 w-5" />
        </button>

        {/* Discord Mode */}
        <button
          onClick={() => setMode('discord')}
          title="ديسكورد — السيرفرات والخاص"
          className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl transition-colors ${
            mode === 'discord'
              ? 'bg-[#5865F2] text-white'
              : 'bg-[#141720] text-slate-400 hover:rounded-xl hover:bg-[#5865F2]/20 hover:text-[#8b96ff]'
          }`}
        >
          <MessageSquare className="h-5 w-5" />
          <UnreadBadge count={badges.discord} />
        </button>

        {/* Instagram DMs */}
        <button
          onClick={() => setMode('instagram')}
          title="رسائل إنستغرام المباشرة"
          className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl transition-colors ${
            mode === 'instagram'
              ? 'bg-gradient-to-tr from-amber-500 via-pink-500 to-purple-600 text-white'
              : 'bg-[#141720] text-slate-400 hover:rounded-xl hover:bg-pink-500/20 hover:text-pink-300'
          }`}
        >
          <Instagram className="h-5 w-5" />
          <UnreadBadge count={badges.instagram} />
        </button>

        {/* YouTube AI Comment Auto-Reply Bot */}
        <button
          onClick={() => setMode('youtube')}
          title="بوت يوتيوب AI — الرد التلقائي على التعليقات"
          className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl transition-colors ${
            mode === 'youtube'
              ? 'bg-red-600 text-white shadow-lg shadow-red-600/30'
              : 'bg-[#141720] text-slate-400 hover:rounded-xl hover:bg-red-500/20 hover:text-red-300'
          }`}
        >
          <Youtube className="h-5 w-5" />
        </button>

        <div className="hidden h-px w-8 bg-slate-800 md:my-1 md:block" />

        {/* Real Discord Guild Icons quick strip on Desktop */}
        <div className="hidden flex-1 flex-col items-center gap-2 overflow-y-auto py-1 md:flex">
          {guilds.map((g) => (
            <button
              key={g.id}
              onClick={() => {
                setMode('discord');
                setDiscordScope('guild');
                setSelectedGuildId(g.id);
                if (g.channels.length > 0) {
                  setSelectedChannelId(g.channels[0].id);
                  setSelectedChannelLabel(`#${g.channels[0].name}`);
                }
                void markRead(`guild:${g.id}`);
              }}
              title={g.name}
              className={`relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full text-xs font-bold transition-all ${
                mode === 'discord' && discordScope === 'guild' && selectedGuildId === g.id
                  ? 'rounded-2xl ring-2 ring-[#5865F2]'
                  : 'bg-[#171b24] text-slate-300 hover:rounded-2xl'
              }`}
            >
              {g.icon ? (
                <img
                  src={g.icon}
                  alt={g.name}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : (
                <span>{getInitials(g.name)}</span>
              )}
              <UnreadBadge count={g.unread} />
            </button>
          ))}
        </div>

        {/* API Setup Info */}
        <button
          onClick={() => setMode('config')}
          title="إعداد المفاتيح والروابط"
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl transition-colors ${
            mode === 'config'
              ? 'bg-emerald-600 text-white'
              : 'bg-[#141720] text-slate-400 hover:bg-slate-800 hover:text-slate-200'
          }`}
        >
          <KeyRound className="h-5 w-5" />
        </button>

        {/* Back to Classic STAR VICE Dashboard */}
        <button
          onClick={onOpenClassic}
          title="العودة للوحة STAR VICE الكلاسيكية"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#141720] text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
        >
          <LayoutGrid className="h-5 w-5" />
        </button>
      </nav>

      {/* ── MAIN WORKSPACE ── */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {/* Compact Top Bar */}
        <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-slate-800/80 bg-[#0b0d12] px-3 sm:px-4">
          <div className="flex min-w-0 items-center gap-2.5 text-sm">
            <h1 className="truncate font-bold tracking-tight text-white">
              {mode === 'house' && 'البيت الذكي — تيرو'}
              {mode === 'studio' && 'استوديو ومحرك الألعاب — TIRO'}
              {mode === 'photoshop' && 'فوتوشوب وصانع الصور المصغرة — TIRO'}
              {mode === 'discord' && 'ديسكورد'}
              {mode === 'instagram' && 'إنستغرام DM'}
              {mode === 'youtube' && 'بوت يوتيوب AI'}
              {mode === 'config' && 'الربط والمفاتيح'}
            </h1>
            <span className="hidden text-slate-600 sm:inline">·</span>
            <span className="hidden truncate text-xs text-slate-400 sm:inline">
              {discordConnected ? `${guilds.length} سيرفر متصل` : 'وضع المعاينة'}
              {totalUnread > 0 ? ` · ${totalUnread} غير مقروء` : ''}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              onClick={() => setAutoSwitch((v) => !v)}
              className={`inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                autoSwitch
                  ? 'border-indigo-500/40 bg-indigo-500/15 text-indigo-300'
                  : 'border-slate-700/80 bg-slate-900 text-slate-400'
              }`}
              title="تحويل تلقائي عند وصول رسالة خاصة جديدة"
            >
              <Zap className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">تحويل تلقائي</span>
            </button>

            <button
              onClick={() => void simulateIncoming('discord_dm')}
              className="inline-flex h-8 items-center whitespace-nowrap rounded-lg border border-slate-700/80 bg-[#141720] px-2.5 text-xs font-medium text-slate-200 transition-colors hover:border-[#5865F2]/60 hover:text-white"
            >
              تجربة Discord
            </button>
            <button
              onClick={() => void simulateIncoming('instagram')}
              className="inline-flex h-8 items-center whitespace-nowrap rounded-lg border border-slate-700/80 bg-[#141720] px-2.5 text-xs font-medium text-slate-200 transition-colors hover:border-pink-500/60 hover:text-white"
            >
              تجربة IG
            </button>
          </div>
        </header>

        {/* Autonomous Notification Banner (appears only on live incoming message) */}
        {activeToast && (
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-indigo-500/30 bg-indigo-950/70 px-3 py-2 text-xs text-indigo-100 sm:px-4">
            <div className="flex min-w-0 items-center gap-2">
              <Bell className="h-4 w-4 shrink-0 text-rose-400" />
              <span className="truncate font-semibold">{activeToast.title}</span>
              <span className="hidden truncate text-indigo-200/80 sm:inline">
                — {activeToast.preview}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                onClick={() => openAlert(activeToast)}
                className="whitespace-nowrap rounded-md bg-indigo-500 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-400"
              >
                فتح للرد
              </button>
              <button
                onClick={() => setActiveToast(null)}
                aria-label="إغلاق التنبيه"
                className="rounded p-1 text-indigo-300 hover:bg-white/10"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* ── VIEW 0: UNIVERSAL GAME ENGINE STUDIO ── */}
        {mode === 'studio' && <GameStudioPanel />}

        {/* ── VIEW 0B: PHOTOSHOP & THUMBNAIL STUDIO ── */}
        {mode === 'photoshop' && <PhotoshopStudio />}

        {/* ── VIEW 0C: YOUTUBE AI COMMENT BOT ── */}
        {mode === 'youtube' && <YouTubeBotPanel />}

        {/* ── VIEW 1: INTERACTIVE 3D SMART HOUSE + AI RESIDENT CHAT ── */}
        {mode === 'house' && (
          <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
            {/* 3D Canvas Stage */}
            <div className="relative min-h-[290px] flex-1 bg-[#0b0d12] lg:min-h-0">
              <SmartHouse3D
                ref={houseRef}
                houseState={houseState}
                onStateChange={setHouseState}
              />
            </div>

            {/* 1-on-1 Resident AI Chat Panel */}
            <aside className="flex h-[44%] min-h-[240px] w-full shrink-0 flex-col border-t border-slate-800/80 bg-[#10131a] lg:h-full lg:w-[340px] lg:border-t-0 lg:border-r">
              <div className="flex h-11 shrink-0 items-center justify-between border-b border-slate-800/70 px-3.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                  <Sparkles className="h-4 w-4 text-indigo-400" />
                  <span>محادثة تيرو (داخل البيت)</span>
                </div>
                <span className="text-[11px] text-slate-500">Gemini Tools</span>
              </div>

              {/* Messages */}
              <div className="flex-1 space-y-2.5 overflow-y-auto p-3 text-xs">
                {houseMessages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex flex-col ${m.isSelf ? 'items-start' : 'items-end'}`}
                  >
                    <div
                      className={`max-w-[90%] rounded-2xl px-3 py-2 leading-relaxed ${
                        m.isSelf
                          ? 'bg-indigo-600 text-white'
                          : 'border border-slate-800 bg-[#171b24] text-slate-200'
                      }`}
                    >
                      <p className="whitespace-pre-wrap break-words">{m.content}</p>
                      {m.snapshot && (
                        <img
                          src={m.snapshot}
                          alt="لقطة من كاميرا الغرفة"
                          className="mt-2 w-full rounded-lg border border-slate-700/80 object-cover"
                        />
                      )}
                      {m.actions && m.actions.length > 0 && (
                        <div className="mt-1.5 text-[10px] text-indigo-300/90">
                          {m.actions.map((a, i) => (
                            <span key={i} className="ml-2 inline-block">
                              • {a.tool}({Object.values(a.args).join(', ')})
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
                {houseBusy && (
                  <div className="flex items-end justify-end">
                    <div className="rounded-2xl border border-slate-800 bg-[#171b24] px-3 py-2 text-[11px] text-slate-400">
                      تيرو ينفّذ الأمر داخل الغرفة...
                    </div>
                  </div>
                )}
                <div ref={houseEndRef} />
              </div>

              {/* Quick Command Row */}
              <div className="flex gap-1.5 overflow-x-auto border-t border-slate-800/60 px-3 py-2">
                {[
                  { label: 'طفي نور المكتب', cmd: 'طفي نور المكتب' },
                  { label: 'جو سايبر', cmd: 'غير الأجواء إلى سايبر' },
                  { label: 'شوف المكتب', cmd: 'انظر نحو المكتب وقولي وش تشوف' },
                ].map((q) => (
                  <button
                    key={q.label}
                    onClick={() => void sendHousePrompt(q.cmd)}
                    disabled={houseBusy}
                    className="shrink-0 whitespace-nowrap rounded-lg border border-slate-800 bg-[#151923] px-2.5 py-1 text-[11px] text-slate-300 hover:border-indigo-500/50 hover:text-white disabled:opacity-50"
                  >
                    {q.label}
                  </button>
                ))}
              </div>

              {/* Input */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void sendHousePrompt();
                }}
                className="flex items-center gap-2 border-t border-slate-800/80 p-2.5"
              >
                <input
                  value={houseInput}
                  onChange={(e) => setHouseInput(e.target.value)}
                  placeholder="تحكم بالإضاءة، الديكور، أو اطلب رؤية الغرفة..."
                  className="h-9 min-w-0 flex-1 rounded-xl border border-slate-800 bg-[#0b0e14] px-3 text-xs text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={houseBusy || !houseInput.trim()}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white transition-colors hover:bg-indigo-500 disabled:opacity-40"
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>
            </aside>
          </div>
        )}

        {/* ── VIEW 2: DISCORD CLONE (LIVE SERVERS + CHANNELS + DMs) ── */}
        {mode === 'discord' && (
          <div className="flex min-h-0 flex-1 overflow-hidden">
            {/* Channels & DMs Sidebar */}
            <aside className="flex w-[195px] shrink-0 flex-col border-l border-slate-800/80 bg-[#11141c] sm:w-[235px]">
              {/* Server selector on mobile */}
              {guilds.length > 0 && (
                <div className="flex gap-1.5 overflow-x-auto border-b border-slate-800/70 p-2 md:hidden">
                  {guilds.map((g) => (
                    <button
                      key={g.id}
                      onClick={() => {
                        setDiscordScope('guild');
                        setSelectedGuildId(g.id);
                        if (g.channels.length > 0) {
                          setSelectedChannelId(g.channels[0].id);
                          setSelectedChannelLabel(`#${g.channels[0].name}`);
                        }
                        void markRead(`guild:${g.id}`);
                      }}
                      className={`relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full text-[11px] font-bold ${
                        discordScope === 'guild' && selectedGuildId === g.id
                          ? 'ring-2 ring-[#5865F2]'
                          : 'bg-[#1a1f2c] text-slate-300'
                      }`}
                    >
                      {g.icon ? (
                        <img
                          src={g.icon}
                          alt={g.name}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        getInitials(g.name)
                      )}
                      <UnreadBadge count={g.unread} />
                    </button>
                  ))}
                </div>
              )}

              <div className="flex-1 overflow-y-auto p-2.5 text-xs">
                {/* Active Guild Channels */}
                {activeGuild && (
                  <div className="mb-4">
                    <div className="mb-1.5 flex items-center justify-between px-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      <span className="truncate">{activeGuild.name}</span>
                      <span className="tabular-nums text-slate-500">{activeGuild.memberCount}</span>
                    </div>
                    <div className="space-y-0.5">
                      {activeGuild.channels.map((ch) => (
                        <button
                          key={ch.id}
                          onClick={() => {
                            setDiscordScope('guild');
                            setSelectedChannelId(ch.id);
                            setSelectedChannelLabel(`#${ch.name}`);
                          }}
                          className={`flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-right transition-colors ${
                            selectedChannelId === ch.id
                              ? 'bg-[#5865F2]/20 font-semibold text-white'
                              : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'
                          }`}
                        >
                          <Hash className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                          <span className="truncate">{ch.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Direct Messages */}
                <div>
                  <div className="mb-1.5 px-1.5 text-[11px] font-bold tracking-wider text-slate-400">
                    الرسائل الخاصة (DM)
                  </div>
                  {dms.length === 0 ? (
                    <p className="px-2 py-2 text-[11px] leading-relaxed text-slate-500">
                      لا توجد رسائل خاصة بعد. اضغط «تجربة Discord» في الأعلى أو راسل البوت مباشرة.
                    </p>
                  ) : (
                    <div className="space-y-1">
                      {dms.map((dm) => (
                        <button
                          key={dm.channelId}
                          onClick={() => {
                            setDiscordScope('dm');
                            setSelectedChannelId(dm.channelId);
                            setSelectedChannelLabel(dm.userName);
                            void markRead(`dm:${dm.channelId}`);
                          }}
                          className={`relative flex w-full items-center gap-2 rounded-lg px-2 py-2 text-right transition-colors ${
                            selectedChannelId === dm.channelId
                              ? 'bg-slate-800 text-white'
                              : 'text-slate-300 hover:bg-white/5'
                          }`}
                        >
                          <div className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-500/20 text-indigo-300">
                            <User className="h-3.5 w-3.5" />
                            <UnreadBadge count={dm.unread} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-semibold">{dm.userName}</div>
                            <div className="truncate text-[10px] text-slate-500">{dm.lastMessage}</div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </aside>

            {/* Discord Chat Pane */}
            <section className="flex min-w-0 flex-1 flex-col bg-[#0e1118]">
              <div className="flex h-11 shrink-0 items-center justify-between border-b border-slate-800/80 px-4">
                <span className="truncate text-xs font-bold text-white">
                  {selectedChannelLabel || 'اختر قناة أو محادثة خاصة'}
                </span>
                <span className="text-[11px] text-slate-500">
                  {discordConnected ? 'مباشر' : 'محاكاة'}
                </span>
              </div>

              <div className="flex-1 space-y-3 overflow-y-auto p-4 text-xs">
                {discordMessages.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-slate-500">
                    لا توجد رسائل في هذه القناة حالياً.
                  </div>
                ) : (
                  discordMessages.map((m) => (
                    <div key={m.id} className="flex items-start gap-2.5">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#1b2030] text-[11px] font-bold text-slate-300">
                        {m.authorAvatar ? (
                          <img
                            src={m.authorAvatar}
                            alt={m.authorName}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          getInitials(m.authorName)
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline gap-2">
                          <span className={`font-bold ${m.isSelf ? 'text-indigo-400' : 'text-slate-100'}`}>
                            {m.authorName}
                          </span>
                          {m.isBot && (
                            <span className="text-[10px] font-semibold text-[#8b96ff]">BOT</span>
                          )}
                          <span className="text-[10px] text-slate-500">{formatShortTime(m.createdAt)}</span>
                        </div>
                        <p className="mt-0.5 whitespace-pre-wrap break-words leading-relaxed text-slate-300">
                          {m.content}
                        </p>
                      </div>
                    </div>
                  ))
                )}
                <div ref={discordEndRef} />
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void sendDiscordMessage();
                }}
                className="flex items-center gap-2 border-t border-slate-800/80 p-3"
              >
                <input
                  value={discordInput}
                  onChange={(e) => setDiscordInput(e.target.value)}
                  disabled={!selectedChannelId}
                  placeholder={selectedChannelId ? `أرسل إلى ${selectedChannelLabel}...` : 'اختر قناة أولاً'}
                  className="h-10 min-w-0 flex-1 rounded-xl border border-slate-800 bg-[#141822] px-3.5 text-xs text-white placeholder:text-slate-500 focus:border-[#5865F2] focus:outline-none disabled:opacity-50"
                />
                <button
                  type="submit"
                  disabled={!selectedChannelId || !discordInput.trim() || discordSending}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#5865F2] text-white hover:bg-[#4752c4] disabled:opacity-40"
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>
            </section>
          </div>
        )}

        {/* ── VIEW 3: INSTAGRAM DMs SIMULATOR & WEBHOOK VIEW ── */}
        {mode === 'instagram' && (
          <div className="flex min-h-0 flex-1 overflow-hidden">
            {/* IG Threads Sidebar */}
            <aside className="flex w-[180px] shrink-0 flex-col border-l border-slate-800/80 bg-[#101218] sm:w-[235px]">
              <div className="border-b border-slate-800/70 px-3 py-2.5 text-xs font-bold text-slate-200">
                الرسائل (Direct)
              </div>
              <div className="flex-1 space-y-1 overflow-y-auto p-2">
                {igThreads.map((t) => (
                  <button
                    key={t.threadId}
                    onClick={() => {
                      setSelectedIgThread(t.threadId);
                      void markRead(`ig:${t.threadId}`);
                    }}
                    className={`relative flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-right transition-colors ${
                      selectedIgThread === t.threadId
                        ? 'bg-pink-500/15 text-white'
                        : 'text-slate-300 hover:bg-white/5'
                    }`}
                  >
                    <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-amber-500 via-pink-500 to-purple-600 text-xs font-bold text-white">
                      {getInitials(t.name)}
                      <UnreadBadge count={t.unread} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-semibold">{t.name}</div>
                      <div className="truncate text-[10px] text-slate-500">{t.lastMessage}</div>
                    </div>
                  </button>
                ))}
              </div>
            </aside>

            {/* IG Active Chat */}
            <section className="flex min-w-0 flex-1 flex-col bg-[#0c0e13]">
              <div className="flex h-11 shrink-0 items-center justify-between border-b border-slate-800/80 px-4">
                <div className="min-w-0">
                  <div className="truncate text-xs font-bold text-white">
                    {activeIgMeta?.name || 'Instagram Direct'}
                  </div>
                  <div className="truncate text-[10px] text-slate-500">
                    {activeIgMeta?.handle || '@tiro.ai'}
                  </div>
                </div>
                <span className="text-[11px] text-slate-500">
                  {integrations.instagramConfigured ? 'Graph API متصل' : 'وضع المحاكاة'}
                </span>
              </div>

              <div className="flex-1 space-y-2.5 overflow-y-auto p-4 text-xs">
                {igMessages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex flex-col ${m.isSelf ? 'items-start' : 'items-end'}`}
                  >
                    <div
                      className={`max-w-[82%] rounded-2xl px-3.5 py-2 leading-relaxed ${
                        m.isSelf
                          ? 'bg-gradient-to-l from-pink-600 to-purple-600 text-white'
                          : 'border border-slate-800 bg-[#171a24] text-slate-100'
                      }`}
                    >
                      <p className="whitespace-pre-wrap break-words">{m.content}</p>
                      <div className="mt-1 text-[10px] opacity-65">
                        {formatShortTime(m.createdAt)}
                      </div>
                    </div>
                  </div>
                ))}
                <div ref={igEndRef} />
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void sendIgMessage();
                }}
                className="flex items-center gap-2 border-t border-slate-800/80 p-3"
              >
                <input
                  value={igInput}
                  onChange={(e) => setIgInput(e.target.value)}
                  placeholder="اكتب رسالة إنستغرام..."
                  className="h-10 min-w-0 flex-1 rounded-full border border-slate-800 bg-[#141720] px-4 text-xs text-white placeholder:text-slate-500 focus:border-pink-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!igInput.trim() || igSending}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-pink-600 to-purple-600 text-white disabled:opacity-40"
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>
            </section>
          </div>
        )}

        {/* ── VIEW 4: API & WEBHOOK SETUP GUIDE (NO SECRET INPUTS) ── */}
        {mode === 'config' && (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6">
            <div className="mx-auto max-w-2xl space-y-5">
              <div>
                <h2 className="text-lg font-bold text-white">حالة الربط وملف البيئة (.env)</h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  لأمان مفاتيحك، أضف جميع الرموز داخل متغيرات البيئة في السيرفر أو ملف <code className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-200">.env</code> ولا تضعها داخل واجهة المتصفح.
                </p>
              </div>

              <div className="divide-y divide-slate-800/80 rounded-2xl border border-slate-800 bg-[#11141c]">
                {[
                  {
                    key: 'GEMINI_API_KEY',
                    desc: 'يشغّل أوامر البيت الذكي ثلاثي الأبعاد + Gemini Vision.',
                    ok: integrations.geminiConfigured,
                  },
                  {
                    key: 'DISCORD_BOT_API_URL',
                    desc: 'اختياري: رابط خادم خارجي (Render/GitHub) إذا كنت تشغل البوت خارجه.',
                    ok: integrations.discordConnected || integrations.discordExternalApiConfigured,
                  },
                  {
                    key: 'INSTAGRAM_GRAPH_TOKEN',
                    desc: 'توكن Meta Instagram Graph API لإرسال واستقبال رسائل DM الحقيقية.',
                    ok: integrations.instagramConfigured,
                  },
                ].map((item) => (
                  <div key={item.key} className="flex items-center justify-between gap-4 p-4">
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-bold text-white">{item.key}</div>
                      <p className="mt-0.5 text-xs text-slate-400">{item.desc}</p>
                    </div>
                    <span
                      className={`shrink-0 text-xs font-semibold ${
                        item.ok ? 'text-emerald-400' : 'text-amber-400'
                      }`}
                    >
                      {item.ok ? 'متصل' : 'وضع محلي'}
                    </span>
                  </div>
                ))}
              </div>

              <div className="rounded-2xl border border-slate-800 bg-[#11141c] p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white">رابط Webhook لإنستغرام (Meta Dashboard)</span>
                  <button
                    onClick={() => copyText('webhook', `${window.location.origin}/api/webhooks/instagram`)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-slate-800"
                  >
                    {copiedKey === 'webhook' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedKey === 'webhook' ? 'تم النسخ' : 'نسخ'}
                  </button>
                </div>
                <code className="mt-2 block break-all rounded-lg bg-[#090b10] p-2.5 font-mono text-[11px] text-indigo-300">
                  {typeof window !== 'undefined' ? `${window.location.origin}/api/webhooks/instagram` : '/api/webhooks/instagram'}
                </code>
              </div>

              <button
                onClick={onOpenClassic}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-indigo-600 px-4 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                <LayoutGrid className="h-4 w-4" />
                العودة إلى لوحة STAR VICE الكلاسيكية
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
