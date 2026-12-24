import {
  BellRing,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Edit3,
  ExternalLink,
  FolderOpen,
  Loader2,
  LogOut,
  Mail,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  disconnectGoogleWorkspace,
  loadWorkspaceFirebaseConfig,
  signInWithGoogleWorkspace,
} from '../lib/firebaseWorkspace';
import type {
  CalendarEventItem,
  DriveFileItem,
  GlobalMemoryItem,
  GmailSummaryItem,
  Lang,
  LinkedAccountStatus,
  PaymentCardMaskedItem,
  SubscriptionItem,
  TiroPersonaItem,
  UserRoutineItem,
} from '../types';
import { ServerProfilesPanel } from './ServerProfilesPanel';
import { TiroPersonaPanel } from './TiroPersonaPanel';

interface AccountHubViewProps {
  lang: Lang;
}

type HubSection = 'accounts' | 'subscriptions' | 'servers' | 'persona' | 'integrations';

export function AccountHubView({ lang }: AccountHubViewProps) {
  const isEn = lang === 'en';
  const [activeTab, setActiveTab] = useState<HubSection>('accounts');

  const [status, setStatus] = useState<LinkedAccountStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [firebaseReady, setFirebaseReady] = useState(false);

  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [discordBusy, setDiscordBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [copiedDiscordRedirect, setCopiedDiscordRedirect] = useState(false);

  const handleCopyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedDiscordRedirect(true);
      window.setTimeout(() => setCopiedDiscordRedirect(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  // Confirm Dialog State
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    message: string;
    onConfirm: () => Promise<void> | void;
  } | null>(null);

  // Workspace Live Data
  const [workspaceTab, setWorkspaceTab] = useState<'gmail' | 'calendar' | 'drive'>('gmail');
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [emails, setEmails] = useState<GmailSummaryItem[]>([]);
  const [gmailQuery, setGmailQuery] = useState('');
  const [gmailCachedInfo, setGmailCachedInfo] = useState<{
    cached: boolean;
    syncedAt?: string | null;
  }>({ cached: false, syncedAt: null });
  const [events, setEvents] = useState<CalendarEventItem[]>([]);
  const [driveFiles, setDriveFiles] = useState<DriveFileItem[]>([]);

  // Subscriptions State
  const [subscriptions, setSubscriptions] = useState<SubscriptionItem[]>([]);
  const [subSearch, setSubSearch] = useState('');
  const [subStatusFilter, setSubStatusFilter] = useState<'all' | 'active' | 'paused' | 'cancelled'>('all');
  const [showAddSub, setShowAddSub] = useState(false);

  const [subName, setSubName] = useState('');
  const [subPlan, setSubPlan] = useState('');
  const [subPrice, setSubPrice] = useState('');
  const [subCurrency, setSubCurrency] = useState('USD');
  const [subCycle, setSubCycle] = useState<'monthly' | 'yearly' | 'weekly'>('monthly');
  const [subRenewal, setSubRenewal] = useState('');
  const [subAutoCancel, setSubAutoCancel] = useState('');
  const [subCardId, setSubCardId] = useState('');
  const [subCancelUrl, setSubCancelUrl] = useState('');
  const [subNotes, setSubNotes] = useState('');
  const [savingSub, setSavingSub] = useState(false);
  const [scanningGmailSubs, setScanningGmailSubs] = useState(false);

  // Inline Edit Modal for Subscriptions
  const [editingSub, setEditingSub] = useState<SubscriptionItem | null>(null);
  const [savingEditSub, setSavingEditSub] = useState(false);

  // Cards, Persona & Routines
  const [cards, setCards] = useState<PaymentCardMaskedItem[]>([]);
  const [persona, setPersona] = useState<TiroPersonaItem | null>(null);
  const [routines, setRoutines] = useState<UserRoutineItem[]>([]);
  const [recentMemory, setRecentMemory] = useState<GlobalMemoryItem[]>([]);

  const fetchAccountStatus = useCallback(async () => {
    setLoadingStatus(true);
    try {
      const [authRes, fbCfg] = await Promise.all([
        fetch('/api/auth/discord/status', { credentials: 'include' }),
        loadWorkspaceFirebaseConfig(),
      ]);
      if (authRes.ok) {
        const data = (await authRes.json()) as LinkedAccountStatus;
        setStatus(data);
        if (data.authenticated) {
          const [subsRes, cardsRes, personaRes] = await Promise.all([
            fetch('/api/subscriptions', { credentials: 'include' }),
            fetch('/api/cards', { credentials: 'include' }),
            fetch('/api/account/persona', { credentials: 'include' }),
          ]);
          if (subsRes.ok) {
            const subsJson = (await subsRes.json()) as { subscriptions: SubscriptionItem[] };
            setSubscriptions(subsJson.subscriptions || []);
          }
          if (cardsRes.ok) {
            const cardsJson = (await cardsRes.json()) as { cards: PaymentCardMaskedItem[] };
            setCards(cardsJson.cards || []);
          }
          if (personaRes.ok) {
            const pJson = (await personaRes.json()) as {
              persona: TiroPersonaItem;
              routines: UserRoutineItem[];
              recentMemory: GlobalMemoryItem[];
            };
            setPersona(pJson.persona || null);
            setRoutines(pJson.routines || []);
            setRecentMemory(pJson.recentMemory || []);
          }
        }
      }
      setFirebaseReady(fbCfg.configured);
    } catch {
      // ignore transient error
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  useEffect(() => {
    void fetchAccountStatus();
  }, [fetchAccountStatus]);

  const loadWorkspaceTab = useCallback(
    async (tab: 'gmail' | 'calendar' | 'drive', qOverride?: string) => {
      const canLoadGmailFromCache =
        tab === 'gmail' &&
        Boolean(status?.user?.googleConnected) &&
        (status?.user?.gmailCachedCount ?? 0) > 0;
      if (!status?.user?.workspaceTokenActive && !canLoadGmailFromCache) return;
      setLoadingWorkspace(true);
      try {
        if (tab === 'gmail') {
          const q = (qOverride ?? gmailQuery).trim();
          const url = q
            ? `/api/workspace/gmail/latest?q=${encodeURIComponent(q)}`
            : '/api/workspace/gmail/latest';
          const res = await fetch(url, { credentials: 'include' });
          const data = (await res.json()) as {
            messages?: GmailSummaryItem[];
            cached?: boolean;
            syncedAt?: string | null;
            error?: string;
          };
          if (!res.ok) throw new Error(data.error);
          setEmails(data.messages || []);
          setGmailCachedInfo({ cached: Boolean(data.cached), syncedAt: data.syncedAt || null });
        } else if (tab === 'calendar') {
          const res = await fetch('/api/workspace/calendar/upcoming', { credentials: 'include' });
          const data = (await res.json()) as { events?: CalendarEventItem[]; error?: string };
          if (!res.ok) throw new Error(data.error);
          setEvents(data.events || []);
        } else {
          const res = await fetch('/api/workspace/drive/files', { credentials: 'include' });
          const data = (await res.json()) as { files?: DriveFileItem[]; error?: string };
          if (!res.ok) throw new Error(data.error);
          setDriveFiles(data.files || []);
        }
      } catch (err) {
        setBanner({
          type: 'err',
          text: err instanceof Error ? err.message : 'تعذر تحميل بيانات Google Workspace.',
        });
      } finally {
        setLoadingWorkspace(false);
      }
    },
    [
      status?.user?.workspaceTokenActive,
      status?.user?.googleConnected,
      status?.user?.gmailCachedCount,
      gmailQuery,
    ]
  );

  useEffect(() => {
    const canLoadGmail =
      workspaceTab === 'gmail' &&
      Boolean(status?.user?.googleConnected) &&
      (status?.user?.gmailCachedCount ?? 0) > 0;
    if (status?.user?.workspaceTokenActive || canLoadGmail) {
      void loadWorkspaceTab(workspaceTab);
    }
  }, [
    status?.user?.workspaceTokenActive,
    status?.user?.googleConnected,
    status?.user?.gmailCachedCount,
    workspaceTab,
    loadWorkspaceTab,
  ]);

  const handleDiscordLogin = async () => {
    setDiscordBusy(true);
    setBanner(null);
    try {
      const res = await fetch('/api/auth/discord/url', { credentials: 'include' });
      const data = (await res.json()) as { configured?: boolean; url?: string; error?: string };
      if (!res.ok || !data.url) {
        throw new Error(data.error || 'Discord OAuth is not configured yet.');
      }

      const popup = window.open(
        data.url,
        'starvice_discord_oauth',
        'width=560,height=720,menubar=no,toolbar=no'
      );
      if (!popup) {
        throw new Error(
          isEn
            ? 'Please allow popups for this site to complete Discord login.'
            : 'يرجى السماح بالنوافذ المنبثقة لإتمام تسجيل الدخول بحساب ديسكورد.'
        );
      }

      await new Promise<void>((resolve, reject) => {
        let settled = false;
        const onMessage = (event: MessageEvent) => {
          if (event.origin !== window.location.origin) return;
          const payload = event.data as { type?: string; error?: string } | null;
          if (payload?.type === 'OAUTH_AUTH_SUCCESS') {
            settled = true;
            cleanup();
            resolve();
          } else if (payload?.type === 'OAUTH_AUTH_ERROR') {
            settled = true;
            cleanup();
            reject(new Error(payload.error || 'Discord authentication failed.'));
          }
        };
        const pollTimer = window.setInterval(() => {
          if (popup.closed && !settled) {
            cleanup();
            resolve();
          }
        }, 500);
        const cleanup = () => {
          window.removeEventListener('message', onMessage);
          window.clearInterval(pollTimer);
        };
        window.addEventListener('message', onMessage);
      });

      await fetchAccountStatus();
      setBanner({
        type: 'ok',
        text: isEn ? 'Discord account linked successfully!' : 'تم تسجيل الدخول وربط حساب ديسكورد بنجاح!',
      });
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'فشل ربط ديسكورد.',
      });
    } finally {
      setDiscordBusy(false);
    }
  };

  const handleDiscordLogout = async () => {
    await fetch('/api/auth/discord/logout', { method: 'POST', credentials: 'include' });
    setEmails([]);
    setEvents([]);
    setDriveFiles([]);
    setSubscriptions([]);
    await fetchAccountStatus();
    setBanner({ type: 'ok', text: isEn ? 'Signed out safely.' : 'تم تسجيل الخروج بأمان.' });
  };

  const handleGoogleConnect = async () => {
    setGoogleBusy(true);
    setBanner(null);
    try {
      const info = await signInWithGoogleWorkspace({
        alreadyLinked: Boolean(status?.user?.googleConnected),
        loginHint: status?.user?.googleEmail || undefined,
      });
      await fetchAccountStatus();
      setBanner({
        type: 'ok',
        text: isEn
          ? `Connected Google Workspace (${info.googleEmail})`
          : `تم ربط Google Workspace بنجاح (${info.googleEmail}) وحفظه في حسابك`,
      });
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'تعذر ربط حساب Google.',
      });
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleAddSubscription = async (e: FormEvent) => {
    e.preventDefault();
    if (!subName.trim()) return;
    setSavingSub(true);
    setBanner(null);
    try {
      const res = await fetch('/api/subscriptions', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          service_name: subName.trim(),
          plan_name: subPlan.trim(),
          price: Number(subPrice) || 0,
          currency: subCurrency,
          billing_cycle: subCycle,
          next_renewal_date: subRenewal,
          auto_cancel_date: subAutoCancel,
          cancel_url: subCancelUrl.trim(),
          notes: subNotes.trim(),
          card_id: subCardId ? Number(subCardId) : null,
        }),
      });
      const data = (await res.json()) as { subscription?: SubscriptionItem; error?: string };
      if (!res.ok || !data.subscription) throw new Error(data.error);
      setSubscriptions((prev) => [data.subscription!, ...prev]);
      setSubName('');
      setSubPlan('');
      setSubPrice('');
      setSubRenewal('');
      setSubAutoCancel('');
      setSubCardId('');
      setSubCancelUrl('');
      setSubNotes('');
      setShowAddSub(false);
      setBanner({
        type: 'ok',
        text: isEn ? 'Subscription added.' : 'تم إضافة الاشتراك إلى السجل بنجاح.',
      });
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'تعذر إضافة الاشتراك.' });
    } finally {
      setSavingSub(false);
    }
  };

  const handleSaveEditedSub = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingSub) return;
    setSavingEditSub(true);
    try {
      const res = await fetch(`/api/subscriptions/${editingSub.id}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          service_name: editingSub.service_name,
          plan_name: editingSub.plan_name,
          price: Number(editingSub.price) || 0,
          billing_cycle: editingSub.billing_cycle,
          next_renewal_date: editingSub.next_renewal_date,
          auto_cancel_date: editingSub.auto_cancel_date || '',
          cancel_url: editingSub.cancel_url || '',
          card_id: editingSub.card_id ?? null,
          status: editingSub.status,
          notes: editingSub.notes || '',
        }),
      });
      const data = (await res.json()) as { subscription?: SubscriptionItem; error?: string };
      if (!res.ok || !data.subscription) throw new Error(data.error);
      setSubscriptions((prev) => prev.map((s) => (s.id === data.subscription!.id ? data.subscription! : s)));
      setEditingSub(null);
      setBanner({ type: 'ok', text: isEn ? 'Subscription updated.' : 'تم تعديل بيانات الاشتراك بنجاح.' });
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'تعذر تعديل الاشتراك.' });
    } finally {
      setSavingEditSub(false);
    }
  };

  const handleUpdateSubscriptionStatus = async (
    id: number,
    nextStatus: 'active' | 'paused' | 'cancelled'
  ) => {
    const res = await fetch(`/api/subscriptions/${id}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) {
      const data = (await res.json()) as { subscription: SubscriptionItem };
      setSubscriptions((prev) => prev.map((s) => (s.id === id ? data.subscription : s)));
    }
  };

  const handleDeleteSubscription = async (id: number) => {
    const res = await fetch(`/api/subscriptions/${id}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    if (res.ok) {
      setSubscriptions((prev) => prev.filter((s) => s.id !== id));
    }
  };

  const handleScanGmailSubscriptions = async () => {
    setScanningGmailSubs(true);
    setBanner(null);
    try {
      const res = await fetch('/api/subscriptions/scan-gmail', {
        method: 'POST',
        credentials: 'include',
      });
      const data = (await res.json()) as {
        created?: SubscriptionItem[];
        subscriptions?: SubscriptionItem[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error);
      if (data.subscriptions) setSubscriptions(data.subscriptions);
      setBanner({
        type: 'ok',
        text: isEn
          ? `Found ${data.created?.length ?? 0} new subscriptions from Gmail receipts.`
          : `تم فحص فواتير Gmail واكتشاف ${data.created?.length ?? 0} اشتراكات جديدة.`,
      });
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'تعذر فحص البريد.' });
    } finally {
      setScanningGmailSubs(false);
    }
  };

  // KPI Metrics & Filtered Subscriptions
  const subStats = useMemo(() => {
    const active = subscriptions.filter((s) => s.status === 'active');
    const monthlySpend = active.reduce((acc, s) => {
      const p = Number(s.price) || 0;
      if (s.billing_cycle === 'yearly') return acc + p / 12;
      if (s.billing_cycle === 'weekly') return acc + p * 4.33;
      return acc + p;
    }, 0);
    const scheduledStops = active.filter((s) => Boolean(s.auto_cancel_date)).length;
    const now = Date.now();
    const renewingSoon = active.filter((s) => {
      if (!s.next_renewal_date) return false;
      const diff = new Date(s.next_renewal_date).getTime() - now;
      return diff >= -86_400_000 && diff <= 7 * 86_400_000;
    }).length;
    return {
      activeCount: active.length,
      monthlySpend: monthlySpend.toFixed(2),
      scheduledStops,
      renewingSoon,
    };
  }, [subscriptions]);

  const filteredSubs = useMemo(() => {
    const q = subSearch.trim().toLowerCase();
    return subscriptions.filter((s) => {
      if (subStatusFilter !== 'all' && s.status !== subStatusFilter) return false;
      if (q) {
        const hay = `${s.service_name} ${s.plan_name} ${s.notes} ${s.card_label || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [subscriptions, subSearch, subStatusFilter]);

  const user = status?.user;

  const navTabs: Array<{ id: HubSection; icon: typeof ShieldCheck; label: string }> = [
    { id: 'accounts', icon: Mail, label: isEn ? 'Accounts & Mail' : 'الحسابات والبريد' },
    { id: 'subscriptions', icon: CreditCard, label: isEn ? 'Subscriptions & Cards' : 'الاشتراكات والبطاقات' },
    { id: 'servers', icon: Server, label: isEn ? 'Servers & Protection' : 'السيرفرات والحماية' },
    { id: 'persona', icon: Sparkles, label: isEn ? 'Tiro Persona' : 'شخصية تيرو والمحادثة' },
    { id: 'integrations', icon: BellRing, label: isEn ? 'Instagram & Monitors' : 'إنستغرام والمراقبة' },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Workspace Header */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-5">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-purple-400">
            <ShieldCheck className="w-4 h-4" />
            <span>{isEn ? 'STAR VICE Control Center' : 'مركز إدارة الحسابات والسيرفرات والاشتراكات'}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-white">
            {status?.authenticated && user
              ? isEn
                ? `Welcome, ${persona?.preferredName || user.discordGlobalName || user.discordUsername}`
                : `أهلاً، ${persona?.preferredName || user.discordGlobalName || user.discordUsername}`
              : isEn
                ? 'My Account & Control Workspace'
                : 'حسابي — لوحة التحكم والخدمات'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {status?.botInviteUrl && (
            <a
              href={status.botInviteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#5865F2] hover:bg-[#4752C4] text-white text-xs font-bold no-underline whitespace-nowrap shrink-0"
            >
              <span>{isEn ? 'Add Tiro to Server' : 'أضف تيرو إلى سيرفرك'}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
          {status?.authenticated && (
            <button
              type="button"
              onClick={() =>
                setConfirmAction({
                  title: isEn ? 'Sign Out Discord Session' : 'تسجيل الخروج من ديسكورد',
                  message: isEn
                    ? 'This clears your Discord & Google memory tokens on this browser.'
                    : 'سيتم تسجيل الخروج وإنهاء الجلسة الحالية.',
                  onConfirm: handleDiscordLogout,
                })
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/15 hover:border-rose-500/50 text-xs font-semibold text-zinc-300 hover:text-rose-200 cursor-pointer whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{isEn ? 'Sign Out' : 'خروج'}</span>
            </button>
          )}
        </div>
      </header>

      {/* Primary Section Tabs */}
      <nav
        aria-label="Account sections"
        className="flex items-center gap-1.5 overflow-x-auto border-b border-white/10 pb-3"
      >
        {navTabs.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                active
                  ? 'bg-purple-600 text-white'
                  : 'bg-[#111115] border border-white/10 text-zinc-400 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </nav>

      {banner && (
        <div
          className={`rounded-lg border px-4 py-3 text-xs font-medium flex items-center justify-between gap-3 ${
            banner.type === 'ok'
              ? 'border-emerald-500/40 bg-emerald-950/25 text-emerald-200'
              : 'border-rose-500/40 bg-rose-950/25 text-rose-200'
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="opacity-80 hover:opacity-100 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {loadingStatus ? (
        <div className="py-20 text-center text-zinc-400">
          <Loader2 className="w-6 h-6 animate-spin text-purple-400 mx-auto" />
        </div>
      ) : !status?.authenticated && activeTab !== 'accounts' ? (
        <div className="rounded-xl border border-white/10 bg-[#111115] p-10 text-center space-y-4">
          <p className="text-sm text-zinc-300">
            {isEn
              ? 'Sign in with Discord first to access subscriptions, servers, and customization.'
              : 'سجّل الدخول بحساب ديسكورد أولاً لإدارة سيرفراتك، الاشتراكات، وحماية البوت.'}
          </p>
          <button
            type="button"
            onClick={() => void handleDiscordLogin()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#5865F2] hover:bg-[#4752C4] text-white text-xs font-bold cursor-pointer"
          >
            <span>{isEn ? 'Continue with Discord' : 'تسجيل الدخول بحساب ديسكورد'}</span>
          </button>
        </div>
      ) : activeTab === 'accounts' ? (
        /* TAB 1: ACCOUNTS & GOOGLE WORKSPACE */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 space-y-6">
            {/* Discord Account Card */}
            <section className="rounded-xl border border-white/10 bg-[#111115] p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <h2 className="text-sm font-bold text-white">
                  {isEn ? '1. Discord Account' : '١. حساب ديسكورد'}
                </h2>
                {status?.authenticated && (
                  <span className="text-xs text-emerald-400 font-semibold inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {isEn ? 'Linked' : 'مربوط'}
                  </span>
                )}
              </div>

              {status?.authenticated && user ? (
                <div className="flex items-center gap-3 p-3 rounded-lg bg-[#08080A] border border-white/10">
                  {user.discordAvatar ? (
                    <img
                      src={user.discordAvatar}
                      alt={user.discordUsername}
                      className="w-11 h-11 rounded-full object-cover"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-full bg-purple-600/30 flex items-center justify-center text-white font-bold">
                      {user.discordUsername.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-white truncate">
                      {user.discordGlobalName || user.discordUsername}
                    </div>
                    <div className="text-xs text-zinc-400 font-mono" dir="ltr">
                      @{user.discordUsername} · {user.discordId}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    {isEn
                      ? 'Sign in with Discord so Tiro recognizes your account across DMs, servers, and the web dashboard.'
                      : 'سجّل الدخول بحساب ديسكورد ليتعرف عليك تيرو في الخاص والسيرفرات ولوحة التحكم.'}
                  </p>
                  <button
                    type="button"
                    disabled={discordBusy}
                    onClick={() => void handleDiscordLogin()}
                    className="w-full py-2.5 px-4 rounded-lg bg-[#5865F2] hover:bg-[#4752C4] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {discordBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>{isEn ? 'Continue with Discord' : 'تسجيل الدخول بحساب ديسكورد'}</span>
                  </button>
                  {status?.redirectUri && (
                    <div className="rounded-lg border border-white/10 bg-[#08080A] p-3 space-y-1.5 text-[11px] text-zinc-300">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-amber-300">
                          {isEn ? 'Discord OAuth2 Redirect URI:' : 'رابط الاستدعاء (أضفه في Discord Developer Portal → OAuth2 → Redirects):'}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopyText(status.redirectUri || '')}
                          className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded bg-white/10 hover:bg-white/15 text-white font-semibold cursor-pointer"
                        >
                          {copiedDiscordRedirect ? (
                            <Check className="w-3 h-3 text-emerald-400" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{copiedDiscordRedirect ? (isEn ? 'Copied' : 'تم النسخ') : (isEn ? 'Copy' : 'نسخ')}</span>
                        </button>
                      </div>
                      <code className="block break-all text-emerald-300 font-mono text-[10px]" dir="ltr">
                        {status.redirectUri}
                      </code>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Google Workspace Link Card */}
            <section className="rounded-xl border border-white/10 bg-[#111115] p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <h2 className="text-sm font-bold text-white">
                  {isEn ? '2. Google Workspace' : '٢. خدمات Google (Gmail / Calendar / Drive)'}
                </h2>
                {user?.workspaceTokenActive ? (
                  <span className="text-xs text-emerald-400 font-semibold">
                    {isEn ? 'Active' : 'متصل ومحفوظ'}
                  </span>
                ) : user?.googleConnected ? (
                  <span className="text-xs text-amber-300 font-semibold">
                    {isEn ? 'Snapshot Saved' : 'محفوظ (تحديث الجلسة)'}
                  </span>
                ) : null}
              </div>

              {!status?.authenticated ? (
                <p className="text-xs text-zinc-500">
                  {isEn ? 'Sign in with Discord first.' : 'سجّل الدخول بديسكورد أولاً.'}
                </p>
              ) : (
                <div className="space-y-4">
                  {user?.googleConnected && (
                    <div className="flex items-center gap-3 p-3 rounded-lg bg-[#08080A] border border-white/10">
                      {user.googleAvatar && (
                        <img
                          src={user.googleAvatar}
                          alt={user.googleEmail}
                          className="w-9 h-9 rounded-full object-cover"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-white truncate">{user.googleName}</div>
                        <div className="text-xs text-sky-400 truncate font-mono" dir="ltr">
                          {user.googleEmail}
                        </div>
                      </div>
                    </div>
                  )}

                  {!firebaseReady && (
                    <p className="text-[11px] text-amber-300">
                      {isEn
                        ? 'Google Workspace OAuth configuration pending.'
                        : 'بانتظار إكمال تفعيل Google OAuth.'}
                    </p>
                  )}

                  <button
                    type="button"
                    disabled={googleBusy}
                    onClick={() => void handleGoogleConnect()}
                    className="w-full h-10 px-4 rounded-lg bg-white hover:bg-zinc-100 text-[#1F1F1F] text-xs font-bold inline-flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60"
                  >
                    {googleBusy ? (
                      <Loader2 className="w-4 h-4 animate-spin text-zinc-700" />
                    ) : (
                      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          fill="#4285F4"
                          d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                        />
                      </svg>
                    )}
                    <span>
                      {user?.googleConnected
                        ? isEn
                          ? 'Refresh Google Workspace'
                          : 'Sign in with Google — تحديث الجلسة'
                        : 'Sign in with Google'}
                    </span>
                  </button>

                  {user?.googleConnected && (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmAction({
                          title: isEn ? 'Disconnect Google Workspace' : 'فصل ربط حساب Google',
                          message: isEn
                            ? 'This removes saved Gmail, Calendar, and Drive tokens.'
                            : 'سيتم حذف صلاحية قراءة Gmail وCalendar وDrive فوراً.',
                          onConfirm: async () => {
                            await disconnectGoogleWorkspace();
                            await fetchAccountStatus();
                            setEmails([]);
                            setEvents([]);
                            setDriveFiles([]);
                          },
                        })
                      }
                      className="text-xs text-zinc-400 hover:text-rose-300 underline cursor-pointer"
                    >
                      {isEn ? 'Disconnect Google Account' : 'فصل حساب Google'}
                    </button>
                  )}
                </div>
              )}
            </section>
          </div>

          {/* Right Column: Live Gmail / Calendar / Drive Viewer */}
          <div className="lg:col-span-7">
            <section className="rounded-xl border border-white/10 bg-[#111115] p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
                <div className="flex items-center gap-1.5">
                  {(
                    [
                      { id: 'gmail', icon: Mail, label: 'Gmail' },
                      { id: 'calendar', icon: Calendar, label: 'Calendar' },
                      { id: 'drive', icon: FolderOpen, label: 'Drive' },
                    ] as const
                  ).map((t) => {
                    const Icon = t.icon;
                    const active = workspaceTab === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setWorkspaceTab(t.id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                          active
                            ? 'bg-purple-600 text-white'
                            : 'text-zinc-400 hover:text-white bg-white/5'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{t.label}</span>
                      </button>
                    );
                  })}
                </div>

                {user?.workspaceTokenActive && (
                  <button
                    type="button"
                    onClick={() => void loadWorkspaceTab(workspaceTab)}
                    className="inline-flex items-center gap-1.5 text-xs text-sky-400 hover:text-sky-300 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingWorkspace ? 'animate-spin' : ''}`} />
                    <span>{isEn ? 'Refresh' : 'تحديث'}</span>
                  </button>
                )}
              </div>

              {workspaceTab === 'gmail' && user?.googleConnected && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void loadWorkspaceTab('gmail', gmailQuery);
                  }}
                  className="flex gap-2"
                >
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-zinc-500 absolute top-2.5 start-3" />
                    <input
                      type="text"
                      value={gmailQuery}
                      onChange={(e) => setGmailQuery(e.target.value)}
                      placeholder={isEn ? 'Search your emails...' : 'ابحث داخل رسائل البريد...'}
                      className="w-full rounded-lg border border-white/15 bg-[#08080A] ps-8 pe-3 py-2 text-xs text-white focus:border-purple-500 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white cursor-pointer"
                  >
                    {isEn ? 'Filter' : 'بحث'}
                  </button>
                </form>
              )}

              {!user?.workspaceTokenActive &&
              !(workspaceTab === 'gmail' && user?.googleConnected && emails.length > 0) ? (
                <div className="py-12 text-center text-xs text-zinc-500">
                  {isEn
                    ? 'Sign in with Discord & Google to view your Gmail, Calendar, and Drive here. Inside Discord servers, emails are sent privately to DM in numbered Embeds.'
                    : 'اربط ديسكورد وGoogle لعرض رسائلك ومواعيدك هنا. وفي سيرفرات ديسكورد يرسل تيرو الإيميلات للخاص فقط لحماية خصوصيتك.'}
                </div>
              ) : loadingWorkspace ? (
                <div className="py-10 text-center">
                  <Loader2 className="w-5 h-5 animate-spin text-purple-400 mx-auto" />
                </div>
              ) : workspaceTab === 'gmail' ? (
                <div className="space-y-3">
                  {gmailCachedInfo.cached && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-950/20 px-3 py-2 text-xs text-amber-200">
                      <span>
                        {isEn
                          ? 'Showing saved Gmail snapshot.'
                          : `نسخة محفوظة${gmailCachedInfo.syncedAt ? ` (${new Date(gmailCachedInfo.syncedAt).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' })})` : ''}`}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleGoogleConnect()}
                        className="px-2.5 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 font-semibold cursor-pointer"
                      >
                        {isEn ? 'Refresh' : 'تحديث الجلسة'}
                      </button>
                    </div>
                  )}
                  {emails.length === 0 ? (
                    <p className="text-xs text-zinc-400">{isEn ? 'No emails found.' : 'لا توجد رسائل.'}</p>
                  ) : (
                    <div className="divide-y divide-white/10 rounded-lg border border-white/10 bg-[#08080A] max-h-[460px] overflow-y-auto">
                      {emails.map((m, idx) => (
                        <div key={m.id} className="p-3.5 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <div className="text-xs font-bold text-white truncate">
                              <span className="text-purple-400 font-mono me-1.5 tabular-nums">#{idx + 1}</span>
                              {m.subject}
                            </div>
                          </div>
                          <div className="text-[11px] text-sky-400 font-mono truncate" dir="ltr">
                            {m.from}
                          </div>
                          <p className="text-xs text-zinc-400 line-clamp-2">{m.snippet}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : workspaceTab === 'calendar' ? (
                <div className="divide-y divide-white/10 rounded-lg border border-white/10 bg-[#08080A]">
                  {events.length === 0 ? (
                    <p className="p-4 text-xs text-zinc-400">
                      {isEn ? 'No upcoming events.' : 'لا توجد مواعيد قادمة.'}
                    </p>
                  ) : (
                    events.map((ev) => (
                      <div key={ev.id} className="p-3.5 flex items-center justify-between gap-3">
                        <div>
                          <div className="text-xs font-bold text-white">{ev.summary}</div>
                          <div className="text-[11px] text-zinc-400 tabular-nums" dir="ltr">
                            {ev.start}
                          </div>
                        </div>
                        {ev.htmlLink && (
                          <a
                            href={ev.htmlLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-sky-400 hover:text-sky-300"
                          >
                            <ExternalLink className="w-4 h-4" />
                          </a>
                        )}
                      </div>
                    ))
                  )}
                </div>
              ) : (
                <div className="divide-y divide-white/10 rounded-lg border border-white/10 bg-[#08080A]">
                  {driveFiles.length === 0 ? (
                    <p className="p-4 text-xs text-zinc-400">{isEn ? 'No files found.' : 'لا توجد ملفات.'}</p>
                  ) : (
                    driveFiles.map((f) => (
                      <div key={f.id} className="p-3.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">{f.name}</div>
                          <div className="text-[11px] text-zinc-500 font-mono truncate">{f.mimeType}</div>
                        </div>
                        {f.webViewLink && (
                          <a
                            href={f.webViewLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-sky-400 hover:text-sky-300 shrink-0"
                          >
                            <ExternalLink className="w-4 h-4" />
                          </a>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}
            </section>
          </div>
        </div>
      ) : activeTab === 'subscriptions' ? (
        /* TAB 2: PROFESSIONAL SUBSCRIPTIONS LEDGER + ENCRYPTED CARDS VAULT */
        <div className="space-y-6">
          {/* 4-Metric KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-white/10 bg-[#111115] p-4">
              <div className="text-[11px] text-zinc-400 font-medium">
                {isEn ? 'Estimated Monthly Total' : 'التكلفة الشهرية التقديرية'}
              </div>
              <div className="text-2xl font-black text-white tabular-nums mt-1" dir="ltr">
                ${subStats.monthlySpend}
              </div>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#111115] p-4">
              <div className="text-[11px] text-zinc-400 font-medium">
                {isEn ? 'Active Subscriptions' : 'الاشتراكات النشطة'}
              </div>
              <div className="text-2xl font-black text-emerald-400 tabular-nums mt-1">
                {subStats.activeCount}
              </div>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#111115] p-4">
              <div className="text-[11px] text-zinc-400 font-medium">
                {isEn ? 'Renewing Within 7 Days' : 'تجديد خلال 7 أيام'}
              </div>
              <div className="text-2xl font-black text-amber-400 tabular-nums mt-1">
                {subStats.renewingSoon}
              </div>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#111115] p-4">
              <div className="text-[11px] text-zinc-400 font-medium">
                {isEn ? 'Scheduled Auto-Stops' : 'إيقاف تلقائي مجدول'}
              </div>
              <div className="text-2xl font-black text-sky-400 tabular-nums mt-1">
                {subStats.scheduledStops}
              </div>
            </div>
          </div>

          {/* Subscriptions Ledger Panel */}
          <section className="rounded-xl border border-white/10 bg-[#111115] p-6 space-y-5">
            {/* Toolbar: Title, Gmail Scan, Add Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
              <div className="flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-purple-400" />
                <h2 className="text-sm font-bold text-white">
                  {isEn ? 'Subscriptions Ledger' : 'سجل الاشتراكات الاحترافي'}
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {user?.workspaceTokenActive && (
                  <button
                    type="button"
                    disabled={scanningGmailSubs}
                    onClick={() =>
                      setConfirmAction({
                        title: isEn ? 'Scan Gmail for Subscriptions' : 'اكتشاف الاشتراكات من Gmail',
                        message: isEn
                          ? 'Scan your latest Gmail billing receipts to auto-add Spotify, YouTube Premium, Netflix, etc.?'
                          : 'هل تريد فحص أحدث فواتير Gmail لإضافة الاشتراكات المكتشفة تلقائياً؟',
                        onConfirm: handleScanGmailSubscriptions,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 text-xs font-semibold cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>
                      {scanningGmailSubs
                        ? isEn ? 'Scanning...' : 'جاري الفحص...'
                        : isEn ? 'Scan Gmail' : 'استيراد من Gmail'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowAddSub((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{showAddSub ? (isEn ? 'Close Form' : 'إغلاق النموذج') : isEn ? 'New Subscription' : 'اشتراك جديد'}</span>
                </button>
              </div>
            </div>

            {/* Collapsible Add Subscription Form */}
            {showAddSub && (
              <form
                onSubmit={handleAddSubscription}
                className="rounded-lg border border-purple-500/30 bg-[#08080A] p-4 grid grid-cols-1 sm:grid-cols-6 gap-3"
              >
                <input
                  type="text"
                  required
                  value={subName}
                  onChange={(e) => setSubName(e.target.value)}
                  placeholder={isEn ? 'Service (e.g. Spotify)' : 'الخدمة (مثلاً Spotify)'}
                  className="sm:col-span-2 rounded-lg border border-white/15 bg-[#111115] px-3 py-2 text-xs text-white focus:border-purple-500 focus:outline-none"
                />
                <input
                  type="text"
                  value={subPlan}
                  onChange={(e) => setSubPlan(e.target.value)}
                  placeholder={isEn ? 'Plan (Family/Pro)' : 'الباقة (فردي/عائلي)'}
                  className="rounded-lg border border-white/15 bg-[#111115] px-3 py-2 text-xs text-white focus:border-purple-500 focus:outline-none"
                />
                <div className="flex gap-1.5">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={subPrice}
                    onChange={(e) => setSubPrice(e.target.value)}
                    placeholder="$"
                    className="w-full rounded-lg border border-white/15 bg-[#111115] px-2.5 py-2 text-xs text-white tabular-nums"
                  />
                  <select
                    value={subCurrency}
                    onChange={(e) => setSubCurrency(e.target.value)}
                    className="rounded-lg border border-white/15 bg-[#111115] px-2 py-2 text-xs text-white"
                  >
                    <option value="USD">USD</option>
                    <option value="EUR">EUR</option>
                    <option value="SAR">SAR</option>
                    <option value="AED">AED</option>
                  </select>
                </div>
                <select
                  value={subCycle}
                  onChange={(e) => setSubCycle(e.target.value as 'monthly' | 'yearly' | 'weekly')}
                  className="rounded-lg border border-white/15 bg-[#111115] px-2.5 py-2 text-xs text-white"
                >
                  <option value="monthly">{isEn ? 'Monthly' : 'شهري'}</option>
                  <option value="yearly">{isEn ? 'Yearly' : 'سنوي'}</option>
                  <option value="weekly">{isEn ? 'Weekly' : 'أسبوعي'}</option>
                </select>
                <select
                  value={subCardId}
                  onChange={(e) => setSubCardId(e.target.value)}
                  className="rounded-lg border border-white/15 bg-[#111115] px-2.5 py-2 text-xs text-white"
                >
                  <option value="">{isEn ? 'Card (optional)' : 'ربط ببطاقة (اختياري)'}</option>
                  {cards.map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {c.label} (•••• {c.last4})
                    </option>
                  ))}
                </select>

                <label className="sm:col-span-2 text-[11px] text-zinc-400 space-y-1">
                  <span>{isEn ? 'Next Renewal Date' : 'تاريخ التجديد القادم'}</span>
                  <input
                    type="date"
                    value={subRenewal}
                    onChange={(e) => setSubRenewal(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-[#111115] px-2.5 py-1.5 text-xs text-white tabular-nums"
                  />
                </label>
                <label className="sm:col-span-2 text-[11px] text-zinc-400 space-y-1">
                  <span>{isEn ? 'Auto-Stop Date' : 'موعد الإيقاف التلقائي'}</span>
                  <input
                    type="date"
                    value={subAutoCancel}
                    onChange={(e) => setSubAutoCancel(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-[#111115] px-2.5 py-1.5 text-xs text-white tabular-nums"
                  />
                </label>
                <div className="sm:col-span-2 flex items-end gap-2">
                  <input
                    type="url"
                    value={subCancelUrl}
                    onChange={(e) => setSubCancelUrl(e.target.value)}
                    placeholder={isEn ? 'Cancel link (https://...)' : 'رابط الإلغاء (اختياري)'}
                    dir="ltr"
                    className="flex-1 rounded-lg border border-white/15 bg-[#111115] px-2.5 py-1.5 text-xs text-white"
                  />
                  <button
                    type="submit"
                    disabled={savingSub}
                    className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer shrink-0"
                  >
                    {isEn ? 'Save' : 'حفظ'}
                  </button>
                </div>
              </form>
            )}

            {/* Search & Status Filters */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute top-2.5 start-3" />
                <input
                  type="text"
                  value={subSearch}
                  onChange={(e) => setSubSearch(e.target.value)}
                  placeholder={isEn ? 'Search subscriptions...' : 'ابحث عن اشتراك أو باقة...'}
                  className="w-full rounded-lg border border-white/15 bg-[#08080A] ps-8 pe-3 py-2 text-xs text-white focus:border-purple-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: isEn ? 'All' : 'الكل' },
                    { id: 'active', label: isEn ? 'Active' : 'نشط' },
                    { id: 'paused', label: isEn ? 'Paused' : 'متوقف' },
                    { id: 'cancelled', label: isEn ? 'Cancelled' : 'ملغى' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setSubStatusFilter(f.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      subStatusFilter === f.id
                        ? 'bg-purple-600 text-white'
                        : 'bg-[#08080A] border border-white/10 text-zinc-400 hover:text-white'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Structured Subscriptions Table/List */}
            {filteredSubs.length === 0 ? (
              <p className="text-xs text-zinc-500 py-8 text-center">
                {isEn
                  ? 'No matching subscriptions found.'
                  : 'لا توجد اشتراكات مطابقة حالياً — اضغط "اشتراك جديد" لإضافة أول اشتراك.'}
              </p>
            ) : (
              <div className="divide-y divide-white/10 rounded-lg border border-white/10 bg-[#08080A]">
                {filteredSubs.map((sub) => (
                  <div
                    key={sub.id}
                    className="p-4 flex flex-wrap items-center justify-between gap-4 hover:bg-white/[0.02]"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-white">{sub.service_name}</span>
                        {sub.plan_name && (
                          <span className="text-xs text-zinc-400">({sub.plan_name})</span>
                        )}
                        <span
                          className={`text-[11px] font-semibold ${
                            sub.status === 'active'
                              ? 'text-emerald-400'
                              : sub.status === 'paused'
                                ? 'text-amber-400'
                                : 'text-rose-400'
                          }`}
                        >
                          ·{' '}
                          {sub.status === 'active'
                            ? isEn ? 'Active' : 'نشط'
                            : sub.status === 'paused'
                              ? isEn ? 'Paused' : 'موقوف مؤقتاً'
                              : isEn ? 'Cancelled' : 'ملغى'}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400 tabular-nums">
                        <span className="font-semibold text-zinc-200">
                          {sub.price} {sub.currency} /{' '}
                          {sub.billing_cycle === 'monthly'
                            ? isEn ? 'mo' : 'شهري'
                            : sub.billing_cycle === 'yearly'
                              ? isEn ? 'yr' : 'سنوي'
                              : isEn ? 'wk' : 'أسبوعي'}
                        </span>
                        {sub.next_renewal_date && (
                          <span>
                            {isEn ? 'Renews:' : 'التجديد:'} {sub.next_renewal_date}
                          </span>
                        )}
                        {sub.auto_cancel_date && (
                          <span className="text-sky-400">
                            {isEn ? 'Auto-stop:' : 'إيقاف تلقائي:'} {sub.auto_cancel_date}
                          </span>
                        )}
                        {sub.card_last4 && (
                          <span className="font-mono text-zinc-300" dir="ltr">
                            {sub.card_brand || 'Card'} •••• {sub.card_last4}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {sub.cancel_url && (
                        <a
                          href={sub.cancel_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1.5 rounded border border-white/10 text-sky-400 hover:text-sky-300"
                          title={isEn ? 'Open cancel page' : 'فتح رابط الإلغاء'}
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => setEditingSub({ ...sub })}
                        title={isEn ? 'Edit' : 'تعديل'}
                        className="p-1.5 rounded border border-white/10 text-zinc-300 hover:text-white cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      {sub.status !== 'active' ? (
                        <button
                          type="button"
                          onClick={() => void handleUpdateSubscriptionStatus(sub.id, 'active')}
                          title={isEn ? 'Resume' : 'تفعيل'}
                          className="p-1.5 rounded border border-white/10 text-emerald-400 hover:bg-emerald-950/40 cursor-pointer"
                        >
                          <PlayCircle className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleUpdateSubscriptionStatus(sub.id, 'paused')}
                          title={isEn ? 'Pause' : 'إيقاف مؤقت'}
                          className="p-1.5 rounded border border-white/10 text-amber-400 hover:bg-amber-950/40 cursor-pointer"
                        >
                          <PauseCircle className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {sub.status !== 'cancelled' && (
                        <button
                          type="button"
                          onClick={() => void handleUpdateSubscriptionStatus(sub.id, 'cancelled')}
                          title={isEn ? 'Cancel' : 'إلغاء'}
                          className="p-1.5 rounded border border-white/10 text-zinc-400 hover:text-rose-300 cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmAction({
                            title: isEn ? 'Delete Subscription' : 'حذف الاشتراك',
                            message: `${isEn ? 'Remove' : 'حذف'} ${sub.service_name}?`,
                            onConfirm: () => handleDeleteSubscription(sub.id),
                          })
                        }
                        title={isEn ? 'Delete' : 'حذف'}
                        className="p-1.5 rounded border border-white/10 text-rose-400 hover:bg-rose-950/40 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Encrypted Payment Cards Vault */}
          <TiroPersonaPanel
            lang={lang}
            section="cards"
            persona={persona}
            routines={routines}
            recentMemory={recentMemory}
            cards={cards}
            onPersonaUpdated={(p) => setPersona(p)}
            onRoutineDeleted={(id) => setRoutines((prev) => prev.filter((r) => r.id !== id))}
            onCardsUpdated={(next) => setCards(next)}
            onNotify={(type, text) => setBanner({ type, text })}
          />
        </div>
      ) : activeTab === 'servers' ? (
        /* TAB 3: SERVERS, PER-SERVER PROFILES, AUTO-MODERATION & BOT INVITES */
        <ServerProfilesPanel
          lang={lang}
          onNotify={(type, text) => setBanner({ type, text })}
        />
      ) : activeTab === 'persona' ? (
        /* TAB 4: TIRO PERSONA & CONCISE SHARED CHAT */
        <TiroPersonaPanel
          lang={lang}
          section="persona"
          persona={persona}
          routines={routines}
          recentMemory={recentMemory}
          cards={cards}
          onPersonaUpdated={(p) => setPersona(p)}
          onRoutineDeleted={(id) => setRoutines((prev) => prev.filter((r) => r.id !== id))}
          onCardsUpdated={(next) => setCards(next)}
          onNotify={(type, text) => setBanner({ type, text })}
        />
      ) : (
        /* TAB 5: INSTAGRAM BUSINESS AUTO-REPLY & LIVE MONITORS */
        <TiroPersonaPanel
          lang={lang}
          section="integrations"
          persona={persona}
          routines={routines}
          recentMemory={recentMemory}
          cards={cards}
          onPersonaUpdated={(p) => setPersona(p)}
          onRoutineDeleted={(id) => setRoutines((prev) => prev.filter((r) => r.id !== id))}
          onCardsUpdated={(next) => setCards(next)}
          onNotify={(type, text) => setBanner({ type, text })}
        />
      )}

      {/* Edit Subscription Modal */}
      {editingSub && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <form
            onSubmit={handleSaveEditedSub}
            className="w-full max-w-lg rounded-xl border border-white/15 bg-[#111115] p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="text-sm font-bold text-white">
                {isEn ? `Edit ${editingSub.service_name}` : `تعديل اشتراك ${editingSub.service_name}`}
              </h3>
              <button
                type="button"
                onClick={() => setEditingSub(null)}
                className="text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">{isEn ? 'Service' : 'الخدمة'}</label>
                <input
                  type="text"
                  required
                  value={editingSub.service_name}
                  onChange={(e) => setEditingSub({ ...editingSub, service_name: e.target.value })}
                  className="w-full rounded-lg border border-white/15 bg-[#08080A] px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">{isEn ? 'Plan' : 'الباقة'}</label>
                <input
                  type="text"
                  value={editingSub.plan_name}
                  onChange={(e) => setEditingSub({ ...editingSub, plan_name: e.target.value })}
                  className="w-full rounded-lg border border-white/15 bg-[#08080A] px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">{isEn ? 'Price' : 'السعر'}</label>
                <input
                  type="number"
                  step="0.01"
                  value={editingSub.price}
                  onChange={(e) => setEditingSub({ ...editingSub, price: Number(e.target.value) || 0 })}
                  className="w-full rounded-lg border border-white/15 bg-[#08080A] px-3 py-2 text-xs text-white tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">{isEn ? 'Billing Cycle' : 'الدورة'}</label>
                <select
                  value={editingSub.billing_cycle}
                  onChange={(e) =>
                    setEditingSub({
                      ...editingSub,
                      billing_cycle: e.target.value as 'monthly' | 'yearly' | 'weekly',
                    })
                  }
                  className="w-full rounded-lg border border-white/15 bg-[#08080A] px-3 py-2 text-xs text-white"
                >
                  <option value="monthly">{isEn ? 'Monthly' : 'شهري'}</option>
                  <option value="yearly">{isEn ? 'Yearly' : 'سنوي'}</option>
                  <option value="weekly">{isEn ? 'Weekly' : 'أسبوعي'}</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">{isEn ? 'Renewal Date' : 'تاريخ التجديد'}</label>
                <input
                  type="date"
                  value={editingSub.next_renewal_date}
                  onChange={(e) => setEditingSub({ ...editingSub, next_renewal_date: e.target.value })}
                  className="w-full rounded-lg border border-white/15 bg-[#08080A] px-3 py-2 text-xs text-white tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">{isEn ? 'Auto-Stop Date' : 'موعد الإيقاف التلقائي'}</label>
                <input
                  type="date"
                  value={editingSub.auto_cancel_date || ''}
                  onChange={(e) => setEditingSub({ ...editingSub, auto_cancel_date: e.target.value })}
                  className="w-full rounded-lg border border-white/15 bg-[#08080A] px-3 py-2 text-xs text-white tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">{isEn ? 'Linked Card' : 'البطاقة المرتبطة'}</label>
                <select
                  value={editingSub.card_id ? String(editingSub.card_id) : ''}
                  onChange={(e) =>
                    setEditingSub({
                      ...editingSub,
                      card_id: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                  className="w-full rounded-lg border border-white/15 bg-[#08080A] px-3 py-2 text-xs text-white"
                >
                  <option value="">{isEn ? 'None' : 'بدون بطاقة'}</option>
                  {cards.map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {c.label} (•••• {c.last4})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">{isEn ? 'Cancel URL' : 'رابط الإلغاء'}</label>
                <input
                  type="url"
                  dir="ltr"
                  value={editingSub.cancel_url || ''}
                  onChange={(e) => setEditingSub({ ...editingSub, cancel_url: e.target.value })}
                  className="w-full rounded-lg border border-white/15 bg-[#08080A] px-3 py-2 text-xs text-white"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingSub(null)}
                className="px-4 py-2 rounded-lg border border-white/15 text-xs font-semibold text-zinc-300 cursor-pointer"
              >
                {isEn ? 'Cancel' : 'إلغاء'}
              </button>
              <button
                type="submit"
                disabled={savingEditSub}
                className="px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold cursor-pointer"
              >
                {savingEditSub ? (isEn ? 'Saving...' : 'جاري الحفظ...') : isEn ? 'Save Changes' : 'حفظ التعديلات'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirmation Modal */}
      {confirmAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-xl border border-purple-500/40 bg-[#111115] p-6 space-y-4">
            <h3 className="text-base font-bold text-white">{confirmAction.title}</h3>
            <p className="text-sm text-zinc-300 leading-relaxed">{confirmAction.message}</p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="px-4 py-2 rounded-lg border border-white/15 text-xs font-semibold text-zinc-300 cursor-pointer"
              >
                {isEn ? 'Cancel' : 'إلغاء'}
              </button>
              <button
                type="button"
                onClick={async () => {
                  const fn = confirmAction.onConfirm;
                  setConfirmAction(null);
                  await fn();
                }}
                className="px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold cursor-pointer"
              >
                {isEn ? 'Confirm' : 'تأكيد'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
