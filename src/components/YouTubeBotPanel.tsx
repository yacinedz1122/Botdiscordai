import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  ExternalLink,
  Loader2,
  MessageSquare,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  X,
  Youtube,
} from 'lucide-react';

interface YouTubeConfigStatus {
  apiKeySet: boolean;
  oauthWriteSet: boolean;
  authMode: 'access_token' | 'oauth_refresh' | 'none';
  ownChannelId: string;
}

interface YouTubeBotSettings {
  watcherEnabled: boolean;
  intervalSec: number;
  notifyDiscordChannelId: string;
  lastScanAt: string;
  isScanning: boolean;
}

interface YouTubeChannelItem {
  id: string;
  channel_id: string;
  handle_or_url: string;
  title: string;
  avatar_url: string;
  uploads_playlist_id: string;
  enabled: number;
  reply_mode: 'auto' | 'approval';
  custom_prompt: string;
  keywords: string;
  max_replies_per_scan: number;
  last_checked_at: string;
  replies_count: number;
  created_at: string;
}

interface YouTubeCommentLogItem {
  id: string;
  comment_id: string;
  channel_row_id: string;
  channel_title: string;
  video_id: string;
  video_title: string;
  author_name: string;
  author_channel_id: string;
  comment_text: string;
  reply_text: string;
  status: 'replied' | 'pending_approval' | 'skipped' | 'failed';
  error: string;
  reply_id: string;
  ai_provider: string;
  created_at: string;
  updated_at: string;
}

interface DiscordTargetChannel {
  id: string;
  label: string;
}

type RightView = 'comments' | 'tester';
type StatusFilter = 'all' | 'pending_approval' | 'replied' | 'failed';

export default function YouTubeBotPanel() {
  const [config, setConfig] = useState<YouTubeConfigStatus>({
    apiKeySet: false,
    oauthWriteSet: false,
    authMode: 'none',
    ownChannelId: '',
  });
  const [settings, setSettings] = useState<YouTubeBotSettings>({
    watcherEnabled: true,
    intervalSec: 120,
    notifyDiscordChannelId: '',
    lastScanAt: '',
    isScanning: false,
  });
  const [channels, setChannels] = useState<YouTubeChannelItem[]>([]);
  const [comments, setComments] = useState<YouTubeCommentLogItem[]>([]);
  const [discordTargets, setDiscordTargets] = useState<DiscordTargetChannel[]>([]);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [notice, setNotice] = useState('');

  // Add channel form
  const [channelInput, setChannelInput] = useState('');
  const [replyMode, setReplyMode] = useState<'auto' | 'approval'>('auto');
  const [customPrompt, setCustomPrompt] = useState('');
  const [keywords, setKeywords] = useState('');
  const [maxPerScan, setMaxPerScan] = useState(3);
  const [addingChannel, setAddingChannel] = useState(false);

  // Right view & comment actions
  const [rightView, setRightView] = useState<RightView>('comments');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [editingReplyMap, setEditingReplyMap] = useState<Record<string, string>>({});
  const [busyCommentId, setBusyCommentId] = useState('');

  // Live AI tester
  const [testVideoTitle, setTestVideoTitle] = useState('كيف تبني لعبة عالم مفتوح 3D بالكامل');
  const [testAuthor, setTestAuthor] = useState('سالم');
  const [testComment, setTestComment] = useState('والله شرح أسطوري! هل رح تنزل جزء ثاني للسيارات؟');
  const [testPersona, setTestPersona] = useState('');
  const [testResult, setTestResult] = useState<{ text: string; provider: string } | null>(null);
  const [testingAi, setTestingAi] = useState(false);

  const flash = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(''), 4200);
  }, []);

  const loadOverview = useCallback(async () => {
    try {
      const res = await fetch('/api/youtube-bot/overview');
      const data = await res.json();
      if (data?.ok) {
        setConfig(data.config);
        setSettings(data.settings);
        setChannels(Array.isArray(data.channels) ? data.channels : []);
        setComments(Array.isArray(data.comments) ? data.comments : []);
      }
      const dRes = await fetch('/api/discord-delivery/targets');
      const dData = await dRes.json();
      if (dData?.ok && Array.isArray(dData.targets)) {
        setDiscordTargets(dData.targets);
      }
    } catch {
      // keep UI usable
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
    const id = window.setInterval(() => {
      void loadOverview();
    }, 15_000);
    return () => window.clearInterval(id);
  }, [loadOverview]);

  const handleSaveSettings = async (patch: Partial<YouTubeBotSettings>) => {
    const res = await fetch('/api/youtube-bot/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (data?.ok && data.settings) {
      setSettings(data.settings);
      flash('تم حفظ إعدادات مراقب اليوتيوب.');
    }
  };

  const handleAddChannel = async () => {
    if (!channelInput.trim() || addingChannel) return;
    setAddingChannel(true);
    try {
      const res = await fetch('/api/youtube-bot/channels', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          input: channelInput.trim(),
          replyMode,
          customPrompt: customPrompt.trim(),
          keywords: keywords.trim(),
          maxRepliesPerScan: maxPerScan,
        }),
      });
      const data = await res.json();
      if (data?.ok) {
        setChannels(data.channels || []);
        setChannelInput('');
        setCustomPrompt('');
        setKeywords('');
        flash(`تمت إضافة قناة "${data.resolved?.title || 'يوتيوب'}" بنجاح!`);
      } else {
        flash(data?.error || 'تعذر إضافة القناة.');
      }
    } catch {
      flash('تعذر الاتصال بالخادم.');
    } finally {
      setAddingChannel(false);
    }
  };

  const handleToggleChannel = async (ch: YouTubeChannelItem, patch: Record<string, unknown>) => {
    const res = await fetch(`/api/youtube-bot/channels/${encodeURIComponent(ch.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (data?.ok) setChannels(data.channels || []);
  };

  const handleDeleteChannel = async (id: string) => {
    const res = await fetch(`/api/youtube-bot/channels/${encodeURIComponent(id)}`, { method: 'DELETE' });
    const data = await res.json();
    if (data?.ok) {
      setChannels(data.channels || []);
      flash('تمت إزالة القناة.');
    }
  };

  const handleScanNow = async () => {
    if (scanning) return;
    setScanning(true);
    try {
      const res = await fetch('/api/youtube-bot/scan', { method: 'POST' });
      const data = await res.json();
      if (Array.isArray(data.comments)) setComments(data.comments);
      if (Array.isArray(data.channels)) setChannels(data.channels);
      if (data.settings) setSettings(data.settings);
      if (data.ok) {
        flash(`تم فحص ${data.scannedChannels} قناة · ردود تلقائية: ${data.newReplied} · بانتظار الموافقة: ${data.newPending}`);
      } else {
        flash(data.errors?.[0] || 'تحقق من متغيرات YouTube API في Render.');
      }
    } catch {
      flash('تعذر تنفيذ الفحص الآن.');
    } finally {
      setScanning(false);
    }
  };

  const handleApproveReply = async (c: YouTubeCommentLogItem) => {
    setBusyCommentId(c.id);
    try {
      const replyText = editingReplyMap[c.id] ?? c.reply_text;
      const res = await fetch(`/api/youtube-bot/comments/${encodeURIComponent(c.id)}/reply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ replyText }),
      });
      const data = await res.json();
      if (data?.ok) {
        setComments(data.comments || []);
        setChannels(data.channels || []);
        flash('تم نشر الرد على يوتيوب بنجاح!');
      } else {
        flash(data?.error || 'تعذر نشر الرد.');
      }
    } finally {
      setBusyCommentId('');
    }
  };

  const handleSkipComment = async (id: string) => {
    const res = await fetch(`/api/youtube-bot/comments/${encodeURIComponent(id)}/skip`, { method: 'POST' });
    const data = await res.json();
    if (data?.ok) setComments(data.comments || []);
  };

  const handleTestAi = async () => {
    if (!testComment.trim() || testingAi) return;
    setTestingAi(true);
    setTestResult(null);
    try {
      const res = await fetch('/api/youtube-bot/test-ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channelTitle: channels[0]?.title || 'TIRO Channel',
          videoTitle: testVideoTitle,
          authorName: testAuthor,
          commentText: testComment,
          customPrompt: testPersona,
        }),
      });
      const data = await res.json();
      if (data?.ok) {
        setTestResult({ text: data.replyText, provider: data.provider });
      } else {
        flash(data?.error || 'تعذر توليد رد تجريبي الآن.');
      }
    } catch {
      flash('تعذر الاتصال بالخادم.');
    } finally {
      setTestingAi(false);
    }
  };

  const filteredComments = comments.filter((c) => (statusFilter === 'all' ? true : c.status === statusFilter));
  const pendingCount = comments.filter((c) => c.status === 'pending_approval').length;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[#090b10] text-slate-100">
      {/* Top Control Header */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 bg-[#0d1017] px-3 py-2 sm:px-4">
        <div className="flex items-center gap-2">
          <Youtube className="h-5 w-5 text-rose-500" />
          <span className="text-sm font-bold text-white">بوت يوتيوب AI — الرد التلقائي على التعليقات</span>
          {notice && (
            <span className="inline-flex items-center gap-1 text-xs text-emerald-400">
              <Check className="h-3.5 w-3.5" />
              {notice}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            onClick={() => void handleSaveSettings({ watcherEnabled: !settings.watcherEnabled })}
            className={`inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 font-medium transition-colors ${
              settings.watcherEnabled
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : 'border-slate-700 bg-[#121620] text-slate-400'
            }`}
          >
            {settings.watcherEnabled ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            {settings.watcherEnabled ? 'المراقبة 24/7 مفعّلة' : 'متوقف مؤقتاً'}
          </button>

          <button
            onClick={() => void handleScanNow()}
            disabled={scanning || settings.isScanning}
            className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg bg-rose-600 px-3 font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
          >
            {scanning || settings.isScanning ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            فحص والرد الآن
          </button>
        </div>
      </div>

      {/* Main Grid */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 lg:grid-cols-12">
        {/* Left Column: Config Summary + Add Channel + Channels List */}
        <div className="flex flex-col gap-4 lg:col-span-5">
          {/* Compact Server Auth Readiness + Settings */}
          <section className="space-y-3 rounded-2xl border border-slate-800/80 bg-[#0f121a] p-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-white">حالة الربط مع YouTube API</span>
              <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                {settings.lastScanAt
                  ? `آخر فحص: ${new Date(settings.lastScanAt).toLocaleTimeString('en-GB', { hour12: false })}`
                  : 'لم يُفحص بعد'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="rounded-lg border border-slate-800 bg-[#090b10] px-2.5 py-2">
                <div className="text-slate-400">قراءة التعليقات</div>
                <div className={`mt-0.5 font-semibold ${config.apiKeySet || config.oauthWriteSet ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {config.apiKeySet || config.oauthWriteSet ? 'جاهز' : 'يحتاج YOUTUBE_API_KEY'}
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#090b10] px-2.5 py-2">
                <div className="text-slate-400">نشر الردود</div>
                <div className={`mt-0.5 font-semibold ${config.oauthWriteSet ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {config.oauthWriteSet ? 'مفعّل (OAuth)' : 'يحتاج YouTube OAuth'}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-[11px] text-slate-400">
                <span>فاصل الفحص التلقائي</span>
                <select
                  value={settings.intervalSec}
                  onChange={(e) => void handleSaveSettings({ intervalSec: Number(e.target.value) })}
                  className="h-8 rounded-lg border border-slate-800 bg-[#090b10] px-2 text-xs text-slate-100"
                >
                  <option value={60}>كل دقيقة (60 ثانية)</option>
                  <option value={120}>كل دقيقتين (موصى به)</option>
                  <option value={300}>كل 5 دقائق</option>
                  <option value={600}>كل 10 دقائق</option>
                </select>
              </label>

              <label className="flex flex-col gap-1 text-[11px] text-slate-400">
                <span>إشعار ديسكورد عند الرد</span>
                <select
                  value={settings.notifyDiscordChannelId}
                  onChange={(e) => void handleSaveSettings({ notifyDiscordChannelId: e.target.value })}
                  className="h-8 rounded-lg border border-slate-800 bg-[#090b10] px-2 text-xs text-slate-100"
                >
                  <option value="">بدون إشعار ديسكورد</option>
                  {discordTargets.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </section>

          {/* Add Target YouTube Channel */}
          <section className="space-y-3 rounded-2xl border border-slate-800/80 bg-[#0f121a] p-4">
            <h2 className="text-sm font-bold text-white">إضافة قناة أو قنوات مستهدفة</h2>

            <input
              value={channelInput}
              onChange={(e) => setChannelInput(e.target.value)}
              placeholder="@اسم_القناة أو رابط القناة أو معرّف UC..."
              className="h-9 w-full rounded-lg border border-slate-800 bg-[#090b10] px-3 text-xs text-white placeholder-slate-500 focus:border-rose-500/60 focus:outline-none"
            />

            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1 text-[11px] text-slate-400">
                <span>طريقة الرد</span>
                <select
                  value={replyMode}
                  onChange={(e) => setReplyMode(e.target.value as 'auto' | 'approval')}
                  className="h-8 rounded-lg border border-slate-800 bg-[#090b10] px-2 text-xs text-white"
                >
                  <option value="auto">رد تلقائي فوري</option>
                  <option value="approval">بانتظار موافقتي</option>
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[11px] text-slate-400">
                <span>أقصى ردود/فحص</span>
                <input
                  type="number"
                  min={1}
                  max={15}
                  value={maxPerScan}
                  onChange={(e) => setMaxPerScan(Math.max(1, Math.min(15, Number(e.target.value) || 3)))}
                  className="h-8 rounded-lg border border-slate-800 bg-[#090b10] px-2 text-xs text-white tabular-nums"
                />
              </label>
            </div>

            <input
              value={keywords}
              onChange={(e) => setKeywords(e.target.value)}
              placeholder="كلمات مفتاحية اختيارية (مثال: لعبة, رابط, كيف) — اتركه فارغاً للرد على الكل"
              className="h-8 w-full rounded-lg border border-slate-800 bg-[#090b10] px-3 text-xs text-white placeholder-slate-600 focus:border-rose-500/60 focus:outline-none"
            />

            <textarea
              value={customPrompt}
              onChange={(e) => setCustomPrompt(e.target.value)}
              rows={2}
              placeholder="تعليمات شخصية للبوت في هذه القناة (مثال: رد بأسلوب شبابي مرح وذكّرهم بالاشتراك)..."
              className="w-full resize-none rounded-lg border border-slate-800 bg-[#090b10] p-2.5 text-xs text-white placeholder-slate-600 focus:border-rose-500/60 focus:outline-none"
            />

            <button
              onClick={() => void handleAddChannel()}
              disabled={addingChannel || !channelInput.trim()}
              className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-4 text-xs font-bold text-white hover:bg-rose-500 disabled:opacity-45"
            >
              {addingChannel ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              إضافة القناة للمراقبة
            </button>
          </section>

          {/* Monitored Channels List */}
          <section className="space-y-2.5 rounded-2xl border border-slate-800/80 bg-[#0f121a] p-4">
            <div className="flex items-center justify-between text-xs">
              <h2 className="font-bold text-white">القنوات المراقبة ({channels.length})</h2>
              {loading && <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" />}
            </div>

            {channels.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-800 p-5 text-center text-xs text-slate-500">
                لم تضف أي قناة يوتيوب بعد. أضف قناة واحدة أو أكثر بالأعلى ليبداً البوت بمراقبة تعليقاتها.
              </p>
            ) : (
              <div className="space-y-2">
                {channels.map((ch) => (
                  <div key={ch.id} className="rounded-xl border border-slate-800 bg-[#090b10] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        {ch.avatar_url ? (
                          <img src={ch.avatar_url} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover" />
                        ) : (
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-rose-600/20 text-rose-400">
                            <Youtube className="h-4 w-4" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-white">{ch.title}</div>
                          <div className="truncate font-mono text-[10px] text-slate-500 tabular-nums">
                            {ch.channel_id} · {ch.replies_count} رد
                          </div>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          onClick={() => void handleToggleChannel(ch, { enabled: !ch.enabled })}
                          title={ch.enabled ? 'إيقاف مؤقت' : 'تفعيل'}
                          className={`inline-flex h-7 w-7 items-center justify-center rounded-lg border ${
                            ch.enabled
                              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
                              : 'border-slate-700 bg-slate-900 text-slate-500'
                          }`}
                        >
                          {ch.enabled ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
                        </button>
                        <button
                          onClick={() => void handleDeleteChannel(ch.id)}
                          title="حذف القناة"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-slate-400 hover:border-rose-500/50 hover:text-rose-400"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10px]">
                      <select
                        value={ch.reply_mode}
                        onChange={(e) => void handleToggleChannel(ch, { replyMode: e.target.value })}
                        className="rounded border border-slate-800 bg-[#0f121a] px-1.5 py-0.5 text-[10px] text-slate-200"
                      >
                        <option value="auto">رد تلقائي فوري</option>
                        <option value="approval">بانتظار موافقتي</option>
                      </select>
                      {ch.keywords && <span className="truncate text-amber-300/80">كلمات: {ch.keywords}</span>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Replies Log / Pending Approvals + Live AI Tester */}
        <section className="flex min-h-0 flex-col rounded-2xl border border-slate-800/80 bg-[#0f121a] p-4 lg:col-span-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-2.5">
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setRightView('comments')}
                className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium ${
                  rightView === 'comments' ? 'bg-rose-600 text-white' : 'bg-slate-900 text-slate-400 hover:text-white'
                }`}
              >
                <MessageSquare className="h-3.5 w-3.5" />
                الردود والموافقات ({pendingCount > 0 ? `${pendingCount} منتظر` : comments.length})
              </button>
              <button
                onClick={() => setRightView('tester')}
                className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium ${
                  rightView === 'tester' ? 'bg-indigo-600 text-white' : 'bg-slate-900 text-slate-400 hover:text-white'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                تجربة رد الذكاء الاصطناعي
              </button>
            </div>

            {rightView === 'comments' && (
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                className="h-8 rounded-lg border border-slate-800 bg-[#090b10] px-2 text-[11px] text-slate-200"
              >
                <option value="all">كل الحالات</option>
                <option value="pending_approval">بانتظار الموافقة</option>
                <option value="replied">تم الرد</option>
                <option value="failed">تعذر النشر</option>
              </select>
            )}
          </div>

          {rightView === 'comments' ? (
            filteredComments.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 p-10 text-center text-xs text-slate-500">
                <Youtube className="mb-2 h-8 w-8 text-slate-700" />
                لا توجد تعليقات مسجلة بعد. أضف قناة واضغط "فحص والرد الآن" أو فعّل المراقبة التلقائية.
              </div>
            ) : (
              <div className="space-y-2.5 overflow-y-auto pr-0.5">
                {filteredComments.map((c) => {
                  const statusColor =
                    c.status === 'replied'
                      ? 'text-emerald-400'
                      : c.status === 'pending_approval'
                        ? 'text-amber-400'
                        : c.status === 'failed'
                          ? 'text-rose-400'
                          : 'text-slate-500';
                  const statusLabel =
                    c.status === 'replied'
                      ? 'تم الرد'
                      : c.status === 'pending_approval'
                        ? 'بانتظار الموافقة'
                        : c.status === 'failed'
                          ? 'تعذر النشر'
                          : 'متجاهَل';
                  const editVal = editingReplyMap[c.id] ?? c.reply_text;
                  return (
                    <article key={c.id} className="space-y-2 rounded-xl border border-slate-800 bg-[#090b10] p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <div className="min-w-0">
                          <span className="font-bold text-white">{c.author_name}</span>
                          <span className="mx-1.5 text-slate-600">·</span>
                          <span className="text-slate-400">{c.channel_title}</span>
                          {c.video_id && (
                            <a
                              href={`https://www.youtube.com/watch?v=${encodeURIComponent(c.video_id)}&lc=${encodeURIComponent(c.comment_id)}`}
                              target="_blank"
                              rel="noreferrer"
                              className="mr-2 inline-flex items-center gap-0.5 text-sky-400 hover:underline"
                            >
                              <ExternalLink className="h-3 w-3" />
                              الفيديو
                            </a>
                          )}
                        </div>
                        <span className={`font-semibold ${statusColor}`}>{statusLabel}</span>
                      </div>

                      <p className="rounded-lg bg-[#0f121a] p-2 text-xs text-slate-200">{c.comment_text}</p>

                      {c.status === 'pending_approval' || c.status === 'failed' ? (
                        <div className="space-y-1.5">
                          <textarea
                            value={editVal}
                            onChange={(e) => setEditingReplyMap((prev) => ({ ...prev, [c.id]: e.target.value }))}
                            rows={2}
                            className="w-full resize-none rounded-lg border border-slate-700 bg-[#0d1017] p-2 text-xs text-white focus:border-emerald-500/60 focus:outline-none"
                          />
                          {c.error && <div className="text-[11px] text-rose-400">{c.error}</div>}
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => void handleApproveReply(c)}
                              disabled={busyCommentId === c.id}
                              className="inline-flex h-7 items-center gap-1 rounded-md bg-emerald-600 px-3 text-[11px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-45"
                            >
                              {busyCommentId === c.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}
                              نشر الرد على يوتيوب
                            </button>
                            <button
                              onClick={() => void handleSkipComment(c.id)}
                              className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2.5 text-[11px] text-slate-300 hover:text-white"
                            >
                              <X className="h-3 w-3" />
                              تجاهل
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-lg border border-emerald-500/20 bg-emerald-950/20 p-2 text-xs text-emerald-200">
                          <span className="font-bold text-emerald-400">رد تيرو: </span>
                          {c.reply_text}
                          {c.ai_provider && (
                            <span className="mr-2 font-mono text-[10px] text-slate-500">{c.ai_provider}</span>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-slate-400">
                جرّب أسلوب رد تيرو AI على أي تعليق يوتيوب قبل تفعيل الرد التلقائي على القناة.
              </p>
              <input
                value={testVideoTitle}
                onChange={(e) => setTestVideoTitle(e.target.value)}
                placeholder="عنوان الفيديو"
                className="h-9 w-full rounded-lg border border-slate-800 bg-[#090b10] px-3 text-xs text-white"
              />
              <input
                value={testAuthor}
                onChange={(e) => setTestAuthor(e.target.value)}
                placeholder="اسم المعلّق"
                className="h-9 w-full rounded-lg border border-slate-800 bg-[#090b10] px-3 text-xs text-white"
              />
              <textarea
                value={testComment}
                onChange={(e) => setTestComment(e.target.value)}
                rows={3}
                placeholder="نص التعليق..."
                className="w-full resize-none rounded-lg border border-slate-800 bg-[#090b10] p-3 text-xs text-white"
              />
              <textarea
                value={testPersona}
                onChange={(e) => setTestPersona(e.target.value)}
                rows={2}
                placeholder="شخصية/تعليمات إضافية اختيارية..."
                className="w-full resize-none rounded-lg border border-slate-800 bg-[#090b10] p-2.5 text-xs text-white"
              />
              <button
                onClick={() => void handleTestAi()}
                disabled={testingAi || !testComment.trim()}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-xs font-bold text-white hover:bg-indigo-500 disabled:opacity-45"
              >
                {testingAi ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                توليد رد تجريبي الآن
              </button>

              {testResult && (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3.5 text-xs">
                  <div className="mb-1 flex items-center justify-between text-[11px] text-emerald-400">
                    <span className="font-bold">رد تيرو المقترح:</span>
                    <span className="font-mono text-slate-400">{testResult.provider}</span>
                  </div>
                  <p className="leading-relaxed text-white">{testResult.text}</p>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
