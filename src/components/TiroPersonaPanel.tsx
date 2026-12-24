import {
  BellRing,
  Bot,
  Check,
  Copy,
  CreditCard,
  Instagram,
  Loader2,
  Lock,
  Pause,
  Play,
  Plus,
  Save,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type {
  GlobalMemoryItem,
  InstagramAccountStatus,
  InstagramInboxLogItem,
  Lang,
  MonitorItem,
  PaymentCardMaskedItem,
  TiroPersonaItem,
  UserRoutineItem,
} from '../types';

interface TiroPersonaPanelProps {
  lang: Lang;
  section: 'persona' | 'cards' | 'integrations';
  persona: TiroPersonaItem | null;
  routines: UserRoutineItem[];
  recentMemory: GlobalMemoryItem[];
  cards: PaymentCardMaskedItem[];
  onPersonaUpdated: (p: TiroPersonaItem) => void;
  onRoutineDeleted: (id: number) => void;
  onCardsUpdated: (cards: PaymentCardMaskedItem[]) => void;
  onNotify: (type: 'ok' | 'err', text: string) => void;
}

export function TiroPersonaPanel({
  lang,
  section,
  persona,
  routines,
  recentMemory,
  cards,
  onPersonaUpdated,
  onRoutineDeleted,
  onCardsUpdated,
  onNotify,
}: TiroPersonaPanelProps) {
  const isEn = lang === 'en';

  // Persona edit fields
  const [prefName, setPrefName] = useState(persona?.preferredName || '');
  const [styleNotes, setStyleNotes] = useState(persona?.styleNotes || '');
  const [traits, setTraits] = useState(persona?.personalityTraits || '');
  const [newFact, setNewFact] = useState('');
  const [savingPersona, setSavingPersona] = useState(false);

  // Sync persona inputs when persona finishes loading
  useEffect(() => {
    if (persona) {
      setPrefName(persona.preferredName || '');
      setStyleNotes(persona.styleNotes || '');
      setTraits(persona.personalityTraits || '');
    }
  }, [persona]);

  // Shared-memory Tiro web chat
  const [chatInput, setChatInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const [chatMsgs, setChatMsgs] = useState<Array<{ role: 'user' | 'bot'; text: string }>>(() =>
    recentMemory.slice(-6).map((m) => ({
      role: m.role === 'user' ? 'user' : 'bot',
      text: m.content,
    }))
  );

  // Encrypted Payment Card form (NEVER accepts CVV!)
  const [cardLabel, setCardLabel] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpMonth, setCardExpMonth] = useState('');
  const [cardExpYear, setCardExpYear] = useState('');
  const [cardAutoBlock, setCardAutoBlock] = useState('');
  const [savingCard, setSavingCard] = useState(false);

  // Instagram OAuth & Auto-Reply State
  const [igConfigured, setIgConfigured] = useState(false);
  const [igClientIdWarning, setIgClientIdWarning] = useState<string | null>(null);
  const [igRedirectUri, setIgRedirectUri] = useState('');
  const [igWebhookUrl, setIgWebhookUrl] = useState('');
  const [copiedIgKey, setCopiedIgKey] = useState<'cb' | 'wh' | null>(null);
  const [igAccount, setIgAccount] = useState<InstagramAccountStatus | null>(null);
  const [igLogs, setIgLogs] = useState<InstagramInboxLogItem[]>([]);
  const [igBusy, setIgBusy] = useState(false);
  const [igNoteInput, setIgNoteInput] = useState('');

  const handleCopyIgUrl = async (key: 'cb' | 'wh', value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedIgKey(key);
      window.setTimeout(() => setCopiedIgKey(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  // Live Watchlist Monitors (YouTube / Twitch / Website)
  const [monitors, setMonitors] = useState<MonitorItem[]>([]);
  const [monUrl, setMonUrl] = useState('');
  const [monLabel, setMonLabel] = useState('');
  const [monBusy, setMonBusy] = useState(false);

  const loadInstagramAndMonitors = useCallback(async () => {
    if (section !== 'integrations') return;
    try {
      const [igRes, monRes] = await Promise.all([
        fetch('/api/instagram/status', { credentials: 'include' }),
        fetch('/api/monitors', { credentials: 'include' }),
      ]);
      if (igRes.ok) {
        const d = (await igRes.json()) as {
          configured?: boolean;
          clientIdWarning?: string | null;
          redirectUri?: string;
          webhookUrl?: string;
          account?: InstagramAccountStatus;
          logs?: InstagramInboxLogItem[];
        };
        setIgConfigured(Boolean(d.configured));
        setIgClientIdWarning(d.clientIdWarning || null);
        setIgRedirectUri(d.redirectUri || '');
        setIgWebhookUrl(d.webhookUrl || '');
        if (d.account) {
          setIgAccount(d.account);
          setIgNoteInput(d.account.customAwayNote || '');
        }
        setIgLogs(d.logs || []);
      }
      if (monRes.ok) {
        const m = (await monRes.json()) as { monitors?: MonitorItem[] };
        setMonitors(m.monitors || []);
      }
    } catch {
      // non-fatal
    }
  }, [section]);

  useEffect(() => {
    void loadInstagramAndMonitors();
  }, [loadInstagramAndMonitors]);

  const handleConnectInstagram = async () => {
    setIgBusy(true);
    try {
      const res = await fetch('/api/auth/instagram/url', { credentials: 'include' });
      const data = (await res.json()) as {
        configured?: boolean;
        url?: string;
        redirectUri?: string;
        clientIdWarning?: string | null;
        error?: string;
      };
      if (data.clientIdWarning !== undefined) {
        setIgClientIdWarning(data.clientIdWarning || null);
      }
      if (!data.configured || !data.url) {
        onNotify(
          'err',
          data.error ||
            'يرجى إضافة INSTAGRAM_CLIENT_ID و INSTAGRAM_CLIENT_SECRET في Settings > Secrets.'
        );
        return;
      }

      const popup = window.open(
        data.url,
        'starvice_instagram_oauth',
        'width=560,height=720,menubar=no,toolbar=no'
      );
      if (!popup) {
        throw new Error(
          isEn
            ? 'Popup blocked. Please allow popups for this site.'
            : 'المتصفح حظر النافذة المنبثقة. اسمح بالنوافذ المنبثقة ثم حاول مجدداً.'
        );
      }

      await new Promise<void>((resolve, reject) => {
        const timer = window.setInterval(() => {
          if (popup.closed) {
            window.clearInterval(timer);
            window.removeEventListener('message', onMsg);
            resolve();
          }
        }, 450);

        const onMsg = (ev: MessageEvent) => {
          if (ev.origin !== window.location.origin) return;
          if (ev.data?.type === 'OAUTH_AUTH_SUCCESS') {
            window.clearInterval(timer);
            window.removeEventListener('message', onMsg);
            resolve();
          } else if (ev.data?.type === 'OAUTH_AUTH_ERROR') {
            window.clearInterval(timer);
            window.removeEventListener('message', onMsg);
            reject(new Error(String(ev.data?.error || 'Instagram OAuth failed')));
          }
        };
        window.addEventListener('message', onMsg);
      });

      await loadInstagramAndMonitors();
      onNotify(
        'ok',
        isEn
          ? 'Instagram Business account connected successfully!'
          : 'تم ربط حساب إنستغرام بنجاح! سيرد تيرو من حسابك أثناء غيابك.'
      );
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'تعذر ربط حساب إنستغرام.');
    } finally {
      setIgBusy(false);
    }
  };

  const handleUpdateIgSettings = async (patch: {
    awayEnabled?: boolean;
    autoReplyAll?: boolean;
    customAwayNote?: string;
  }) => {
    setIgBusy(true);
    try {
      const res = await fetch('/api/instagram/settings', {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = (await res.json()) as { account?: InstagramAccountStatus; error?: string };
      if (!res.ok || !data.account) throw new Error(data.error);
      setIgAccount(data.account);
      onNotify('ok', isEn ? 'Instagram settings updated.' : 'تم حفظ إعدادات الرد التلقائي في إنستغرام.');
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'تعذر تحديث إعدادات إنستغرام.');
    } finally {
      setIgBusy(false);
    }
  };

  const handleDisconnectIg = async () => {
    setIgBusy(true);
    try {
      const res = await fetch('/api/instagram/disconnect', {
        method: 'POST',
        credentials: 'include',
      });
      if (res.ok) {
        await loadInstagramAndMonitors();
        onNotify('ok', isEn ? 'Instagram disconnected.' : 'تم فصل حساب إنستغرام.');
      }
    } finally {
      setIgBusy(false);
    }
  };

  const handleAddMonitor = async (e: FormEvent) => {
    e.preventDefault();
    if (!monUrl.trim()) return;
    setMonBusy(true);
    try {
      const res = await fetch('/api/monitors', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceUrl: monUrl.trim(),
          customLabel: monLabel.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        monitor?: MonitorItem;
        baselineNote?: string;
        error?: string;
      };
      if (!res.ok || !data.monitor) throw new Error(data.error);
      setMonitors((prev) => [data.monitor!, ...prev]);
      setMonUrl('');
      setMonLabel('');
      onNotify('ok', data.baselineNote || (isEn ? 'Monitor added!' : 'تمت إضافة المراقبة وسيصلك إشعار فور أي تحديث.'));
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'تعذر إضافة الرابط للمراقبة.');
    } finally {
      setMonBusy(false);
    }
  };

  const handleToggleMonitor = async (mon: MonitorItem) => {
    const nextStatus = mon.status === 'active' ? 'paused' : 'active';
    const res = await fetch(`/api/monitors/${mon.id}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) {
      const data = (await res.json()) as { monitor: MonitorItem };
      setMonitors((prev) => prev.map((m) => (m.id === mon.id ? data.monitor : m)));
    }
  };

  const handleDeleteMonitor = async (id: number) => {
    const res = await fetch(`/api/monitors/${id}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    if (res.ok) {
      setMonitors((prev) => prev.filter((m) => m.id !== id));
    }
  };

  const handleSavePersona = async (e: FormEvent) => {
    e.preventDefault();
    setSavingPersona(true);
    try {
      const res = await fetch('/api/account/persona', {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          preferredName: prefName.trim(),
          styleNotes: styleNotes.trim(),
          personalityTraits: traits.trim(),
          ...(newFact.trim() ? { addFact: newFact.trim() } : {}),
        }),
      });
      const data = (await res.json()) as { persona?: TiroPersonaItem; error?: string };
      if (!res.ok || !data.persona) throw new Error(data.error);
      onPersonaUpdated(data.persona);
      setNewFact('');
      onNotify(
        'ok',
        isEn
          ? 'Tiro persona & memory updated across Discord and this site.'
          : 'تم تحديث أسلوب وذاكرة تيرو بنجاح (يطبق في الخاص، السيرفرات، والموقع).'
      );
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'تعذر حفظ التخصيص.');
    } finally {
      setSavingPersona(false);
    }
  };

  const handleRemoveFact = async (fact: string) => {
    const res = await fetch('/api/account/persona', {
      method: 'PUT',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ removeFact: fact }),
    });
    if (res.ok) {
      const data = (await res.json()) as { persona: TiroPersonaItem };
      onPersonaUpdated(data.persona);
    }
  };

  const handleDeleteRoutine = async (id: number) => {
    const res = await fetch(`/api/account/routines/${id}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    if (res.ok) onRoutineDeleted(id);
  };

  const handleSendWebChat = async (e: FormEvent) => {
    e.preventDefault();
    const msg = chatInput.trim();
    if (!msg || chatBusy) return;
    setChatInput('');
    setChatMsgs((prev) => [...prev, { role: 'user', text: msg }]);
    setChatBusy(true);
    try {
      const res = await fetch('/api/account/tiro-chat', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: msg }),
      });
      const data = (await res.json()) as { reply?: string; persona?: TiroPersonaItem; error?: string };
      if (!res.ok || !data.reply) throw new Error(data.error);
      setChatMsgs((prev) => [...prev, { role: 'bot', text: data.reply! }]);
      if (data.persona) {
        onPersonaUpdated(data.persona);
        if (data.persona.preferredName) setPrefName(data.persona.preferredName);
        if (data.persona.styleNotes) setStyleNotes(data.persona.styleNotes);
      }
    } catch (err) {
      setChatMsgs((prev) => [
        ...prev,
        { role: 'bot', text: `⚠️ ${err instanceof Error ? err.message : 'تعذر الرد الآن.'}` },
      ]);
    } finally {
      setChatBusy(false);
    }
  };

  const handleAddCard = async (e: FormEvent) => {
    e.preventDefault();
    if (!cardNumber.trim()) return;
    setSavingCard(true);
    try {
      const res = await fetch('/api/cards', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          label: cardLabel.trim(),
          cardNumber: cardNumber.trim(),
          expMonth: Number(cardExpMonth) || 0,
          expYear: Number(cardExpYear) || 0,
          autoBlockDate: cardAutoBlock,
        }),
      });
      const data = (await res.json()) as { card?: PaymentCardMaskedItem; error?: string };
      if (!res.ok || !data.card) throw new Error(data.error);
      onCardsUpdated([data.card, ...cards]);
      setCardLabel('');
      setCardNumber('');
      setCardExpMonth('');
      setCardExpYear('');
      setCardAutoBlock('');
      onNotify(
        'ok',
        isEn
          ? 'Card saved securely (encrypted; only last 4 digits are ever displayed).'
          : 'تم حفظ البطاقة مشفّرة بأمان (لا يُعرض إلا آخر 4 أرقام فقط).'
      );
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'تعذر إضافة البطاقة.');
    } finally {
      setSavingCard(false);
    }
  };

  const handleToggleCardBlock = async (card: PaymentCardMaskedItem) => {
    const nextStatus = card.status === 'blocked' ? 'active' : 'blocked';
    const res = await fetch(`/api/cards/${card.id}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) {
      const data = (await res.json()) as { card: PaymentCardMaskedItem };
      onCardsUpdated(cards.map((c) => (c.id === card.id ? data.card : c)));
    }
  };

  const handleDeleteCard = async (id: number) => {
    const res = await fetch(`/api/cards/${id}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    if (res.ok) {
      onCardsUpdated(cards.filter((c) => c.id !== id));
    }
  };

  if (section === 'persona') {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-6 rounded-xl border border-white/10 bg-[#111115] p-6 space-y-5">
          <div className="flex items-center gap-2 border-b border-white/10 pb-3">
            <Sparkles className="w-4 h-4 text-purple-400" />
            <h2 className="text-sm font-bold text-white">
              {isEn ? 'Customize Tiro (Synced Everywhere)' : 'تخصيص شخصية وذاكرة تيرو (متزامن في كل مكان)'}
            </h2>
          </div>

          <form onSubmit={handleSavePersona} className="space-y-3">
            <div>
              <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                {isEn ? 'Preferred Name' : 'الاسم الذي يناديك به تيرو'}
              </label>
              <input
                type="text"
                value={prefName}
                onChange={(e) => setPrefName(e.target.value)}
                placeholder={isEn ? 'e.g. أحمد' : 'مثلاً: أحمد'}
                className="w-full rounded-lg border border-white/15 bg-[#08080A] px-3 py-2 text-xs text-white focus:border-purple-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                {isEn ? 'Dialect / Speech Style' : 'اللهجة وأسلوب الكلام'}
              </label>
              <input
                type="text"
                value={styleNotes}
                onChange={(e) => setStyleNotes(e.target.value)}
                placeholder={isEn ? 'e.g. casual, concise, friendly' : 'مثلاً: جزائرية عفوية ومختصرة'}
                className="w-full rounded-lg border border-white/15 bg-[#08080A] px-3 py-2 text-xs text-white focus:border-purple-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                {isEn ? 'How Tiro Should Treat You' : 'كيف تحب يعاملك تيرو'}
              </label>
              <textarea
                rows={2}
                value={traits}
                onChange={(e) => setTraits(e.target.value)}
                placeholder={
                  isEn
                    ? 'e.g. direct, friendly, zero fluff'
                    : 'مثلاً: كصديق مقرب، مباشر وواضح، بدون تطويل'
                }
                className="w-full rounded-lg border border-white/15 bg-[#08080A] px-3 py-2 text-xs text-white focus:border-purple-500 focus:outline-none resize-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                {isEn ? 'Add a Permanent Fact to Remember' : 'إضافة معلومة دائمة لذاكرة تيرو'}
              </label>
              <input
                type="text"
                value={newFact}
                onChange={(e) => setNewFact(e.target.value)}
                placeholder={isEn ? 'e.g. I love GTA VI and Quran before sleep' : 'مثلاً: أحب GTA VI وأسمع قرآن قبل النوم'}
                className="w-full rounded-lg border border-white/15 bg-[#08080A] px-3 py-2 text-xs text-white focus:border-purple-500 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={savingPersona}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
            >
              {savingPersona ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>{isEn ? 'Save Persona & Memory' : 'حفظ التخصيص في الذاكرة'}</span>
            </button>
          </form>

          {persona && persona.longTermFacts.length > 0 && (
            <div className="space-y-2 pt-3 border-t border-white/10">
              <div className="text-[11px] font-semibold text-zinc-400">
                {isEn ? 'Remembered Facts:' : 'المعلومات المحفوظة عنك:'}
              </div>
              <div className="flex flex-wrap gap-2">
                {persona.longTermFacts.map((fact) => (
                  <span
                    key={fact}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#08080A] border border-white/10 text-[11px] text-zinc-200"
                  >
                    <span>{fact}</span>
                    <button
                      type="button"
                      onClick={() => void handleRemoveFact(fact)}
                      className="text-zinc-500 hover:text-rose-400 cursor-pointer"
                      aria-label="remove fact"
                    >
                      ✕
                    </button>
                  </span>
                ))}
              </div>
            </div>
          )}

          {routines.length > 0 && (
            <div className="space-y-2 pt-3 border-t border-white/10">
              <div className="text-[11px] font-semibold text-zinc-400">
                {isEn ? 'Saved Personal Routines:' : 'المهام والروتينات المحفوظة:'}
              </div>
              <div className="divide-y divide-white/10 rounded-lg border border-white/10 bg-[#08080A]">
                {routines.map((r) => (
                  <div key={r.id} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-bold text-white truncate">{r.routine_name}</div>
                      <div className="text-[11px] text-zinc-500 truncate">{r.instructions}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteRoutine(r.id)}
                      className="text-zinc-500 hover:text-rose-400 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="lg:col-span-6 rounded-xl border border-white/10 bg-[#111115] p-6 flex flex-col gap-4 h-[520px]">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <div className="flex items-center gap-2">
              <Bot className="w-4 h-4 text-sky-400" />
              <h2 className="text-sm font-bold text-white">
                {isEn ? 'Talk to Tiro (Concise & Shared Memory)' : 'كلّم تيرو هنا (مختصر وبنفس ذاكرة ديسكورد)'}
              </h2>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto space-y-2.5 pe-1">
            {chatMsgs.length === 0 ? (
              <div className="text-center text-xs text-zinc-500 py-14">
                {isEn
                  ? 'Start chatting with Tiro — concise answers with your full shared memory.'
                  : 'ابدأ المحادثة مع تيرو — ردود مختصرة ومباشرة بنفس ذاكرتك في ديسكورد!'}
              </div>
            ) : (
              chatMsgs.map((m, i) => (
                <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[85%] rounded-lg px-3.5 py-2 text-xs leading-relaxed whitespace-pre-wrap ${
                      m.role === 'user'
                        ? 'bg-purple-600 text-white'
                        : 'bg-[#08080A] border border-white/10 text-zinc-200'
                    }`}
                  >
                    {m.text}
                  </div>
                </div>
              ))
            )}
            {chatBusy && (
              <div className="flex justify-start">
                <div className="rounded-lg bg-[#08080A] border border-white/10 px-3 py-2 text-xs text-zinc-400 inline-flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-purple-400" />
                  <span>{isEn ? 'Tiro is typing...' : 'تيرو يكتب...'}</span>
                </div>
              </div>
            )}
          </div>

          <form onSubmit={handleSendWebChat} className="flex gap-2">
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder={isEn ? 'Write to Tiro...' : 'اكتب لتيرو...'}
              className="flex-1 rounded-lg border border-white/15 bg-[#08080A] px-3 py-2 text-xs text-white focus:border-purple-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={chatBusy || !chatInput.trim()}
              className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </section>
      </div>
    );
  }

  if (section === 'cards') {
    return (
      <section className="rounded-xl border border-white/10 bg-[#111115] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-emerald-400" />
            <h2 className="text-sm font-bold text-white">
              {isEn ? 'Encrypted Payment Cards Vault' : 'خزنة بطاقات الدفع المشفّرة'}
            </h2>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400 font-semibold">
            <Lock className="w-3.5 h-3.5" />
            <span>{isEn ? 'AES-256-GCM · Masked' : 'تشفير AES-256 · لا يُخزّن CVV'}</span>
          </span>
        </div>

        <div className="rounded-lg border border-amber-500/25 bg-[#08080A] p-3 text-[11px] text-amber-200/90 flex items-start gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
          <span>
            {isEn
              ? 'Full card numbers are encrypted on save and NEVER shown again. On auto-block date, linked subscriptions pause in your ledger and alert you via DM.'
              : 'أرقام البطاقات تُشفّر فور الحفظ ولا تظهر كاملة أبداً. في موعد الإيقاف المحدد يتوقف السجل هنا وتصلك رسالة تنبيه بالخاص.'}
          </span>
        </div>

        <form onSubmit={handleAddCard} className="grid grid-cols-1 sm:grid-cols-6 gap-2.5">
          <input
            type="text"
            value={cardLabel}
            onChange={(e) => setCardLabel(e.target.value)}
            placeholder={isEn ? 'Label (e.g. Main Visa)' : 'الاسم (مثلاً Visa الشخصية)'}
            className="sm:col-span-2 rounded-lg border border-white/15 bg-[#08080A] px-3 py-2 text-xs text-white focus:border-purple-500 focus:outline-none"
          />
          <input
            type="password"
            inputMode="numeric"
            required
            value={cardNumber}
            onChange={(e) => setCardNumber(e.target.value)}
            placeholder={isEn ? 'Card Number' : 'رقم البطاقة (يُشفّر فوراً)'}
            autoComplete="off"
            className="sm:col-span-2 rounded-lg border border-white/15 bg-[#08080A] px-3 py-2 text-xs text-white focus:border-purple-500 focus:outline-none"
          />
          <input
            type="date"
            value={cardAutoBlock}
            onChange={(e) => setCardAutoBlock(e.target.value)}
            title={isEn ? 'Auto-block date' : 'موعد الإيقاف التلقائي'}
            className="rounded-lg border border-white/15 bg-[#08080A] px-2.5 py-2 text-xs text-white tabular-nums"
          />
          <button
            type="submit"
            disabled={savingCard}
            className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isEn ? 'Save Card' : 'إضافة'}</span>
          </button>
          <div className="sm:col-span-6 flex gap-2 text-[11px] text-zinc-400">
            <input
              type="number"
              min="1"
              max="12"
              value={cardExpMonth}
              onChange={(e) => setCardExpMonth(e.target.value)}
              placeholder={isEn ? 'Exp MM' : 'شهر الانتهاء (MM)'}
              className="w-36 rounded-lg border border-white/15 bg-[#08080A] px-2.5 py-1.5 text-xs text-white tabular-nums"
            />
            <input
              type="number"
              min="24"
              max="2060"
              value={cardExpYear}
              onChange={(e) => setCardExpYear(e.target.value)}
              placeholder={isEn ? 'Exp YYYY' : 'سنة الانتهاء (YYYY)'}
              className="w-36 rounded-lg border border-white/15 bg-[#08080A] px-2.5 py-1.5 text-xs text-white tabular-nums"
            />
          </div>
        </form>

        {cards.length === 0 ? (
          <p className="text-xs text-zinc-500 py-2 text-center">
            {isEn ? 'No saved cards yet.' : 'لا توجد بطاقات مضافة بعد.'}
          </p>
        ) : (
          <div className="divide-y divide-white/10 rounded-lg border border-white/10 bg-[#08080A]">
            {cards.map((c) => (
              <div key={c.id} className="p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-[#15151C] border border-white/10 flex items-center justify-center text-zinc-300 shrink-0">
                    <CreditCard className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white flex items-center gap-2">
                      <span className="truncate">{c.label}</span>
                      <span
                        className={`text-[10px] font-semibold ${
                          c.status === 'active' ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {c.status === 'active' ? (isEn ? 'Active' : 'نشطة') : isEn ? 'Blocked' : 'موقوفة'}
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-zinc-400 tabular-nums" dir="ltr">
                      {c.brand} · {c.masked}
                      {c.exp_month > 0 && c.exp_year > 0 ? ` · ${String(c.exp_month).padStart(2, '0')}/${c.exp_year}` : ''}
                      {c.auto_block_date ? ` · إيقاف: ${c.auto_block_date}` : ''}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleToggleCardBlock(c)}
                    className="text-[11px] px-2.5 py-1 rounded border border-white/15 text-zinc-300 hover:text-white cursor-pointer"
                  >
                    {c.status === 'blocked'
                      ? isEn ? 'Reactivate' : 'تفعيل'
                      : isEn ? 'Block' : 'إيقاف البطاقة'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteCard(c.id)}
                    className="text-rose-400 hover:text-rose-300 p-1 cursor-pointer"
                    aria-label="delete card"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    );
  }

  // section === 'integrations'
  return (
    <div className="space-y-6">
      {/* Instagram Business OAuth + Auto-Reply Agent */}
      <section className="rounded-xl border border-white/10 bg-[#111115] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <Instagram className="w-4 h-4 text-pink-400" />
            <h2 className="text-sm font-bold text-white">
              {isEn ? 'Instagram Business Auto-Reply' : 'ربط حساب إنستغرام والرد التلقائي بنفس أسلوبك'}
            </h2>
          </div>
          {igAccount?.connected ? (
            <button
              type="button"
              disabled={igBusy}
              onClick={() => void handleDisconnectIg()}
              className="px-3 py-1.5 rounded-lg border border-rose-500/40 text-xs font-bold text-rose-300 hover:bg-rose-500/10 cursor-pointer"
            >
              {isEn ? 'Disconnect Instagram' : 'فصل إنستغرام'}
            </button>
          ) : (
            <button
              type="button"
              disabled={igBusy}
              onClick={() => void handleConnectInstagram()}
              className="inline-flex items-center gap-2 px-4 py-1.5 rounded-lg bg-gradient-to-r from-pink-600 to-purple-600 hover:opacity-90 text-white text-xs font-bold cursor-pointer"
            >
              {igBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Instagram className="w-3.5 h-3.5" />}
              <span>{isEn ? 'Connect Instagram OAuth' : 'ربط حساب إنستغرام الآن'}</span>
            </button>
          )}
        </div>

        <p className="text-xs text-zinc-400 leading-relaxed">
          {isEn
            ? 'Link your Instagram Professional/Creator account via official Meta OAuth so Tiro replies inside your Instagram DM inbox while away and learns your tone.'
            : 'اربط حساب إنستغرام (احترافي/منشئ محتوى) عبر OAuth الرسمي ليتمكن تيرو من الرد داخل رسائل حسابك أثناء غيابك بنفس أسلوبك.'}
        </p>

        {igClientIdWarning && (
          <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200 leading-relaxed">
            <strong className="block mb-1 text-amber-300">
              {isEn ? 'Instagram App ID Warning:' : 'تنبيه مهم حول INSTAGRAM_CLIENT_ID:'}
            </strong>
            {igClientIdWarning}
          </div>
        )}

        {(!igConfigured || !igAccount?.connected) && (igRedirectUri || igWebhookUrl) && (
          <div className="rounded-lg border border-white/10 bg-[#08080A] p-3 text-[11px] text-zinc-300 space-y-2">
            <div className="font-bold text-amber-300">
              {isEn
                ? 'Add these URLs in Meta / Instagram Developer Dashboard:'
                : 'أضف هذه الروابط داخل تطبيق Meta / Instagram (Valid OAuth Redirect URIs):'}
            </div>
            {!igConfigured && (
              <div className="text-zinc-400">
                <code className="text-sky-300">INSTAGRAM_CLIENT_ID</code> ·{' '}
                <code className="text-sky-300">INSTAGRAM_CLIENT_SECRET</code> ·{' '}
                <code className="text-sky-300">INSTAGRAM_WEBHOOK_VERIFY_TOKEN</code>
              </div>
            )}
            {igRedirectUri && (
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-400 font-semibold">Callback (Redirect URI):</span>
                  <button
                    type="button"
                    onClick={() => void handleCopyIgUrl('cb', igRedirectUri)}
                    className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/10 hover:bg-white/15 text-white font-semibold cursor-pointer"
                  >
                    {copiedIgKey === 'cb' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedIgKey === 'cb' ? (isEn ? 'Copied' : 'تم النسخ') : (isEn ? 'Copy' : 'نسخ')}</span>
                  </button>
                </div>
                <code className="block break-all text-emerald-300 font-mono text-[10px]" dir="ltr">
                  {igRedirectUri}
                </code>
              </div>
            )}
            {igWebhookUrl && (
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-400 font-semibold">Webhook URL:</span>
                  <button
                    type="button"
                    onClick={() => void handleCopyIgUrl('wh', igWebhookUrl)}
                    className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/10 hover:bg-white/15 text-white font-semibold cursor-pointer"
                  >
                    {copiedIgKey === 'wh' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedIgKey === 'wh' ? (isEn ? 'Copied' : 'تم النسخ') : (isEn ? 'Copy' : 'نسخ')}</span>
                  </button>
                </div>
                <code className="block break-all text-emerald-300 font-mono text-[10px]" dir="ltr">
                  {igWebhookUrl}
                </code>
              </div>
            )}
          </div>
        )}

        {igAccount?.connected && (
          <div className="space-y-3 rounded-lg border border-white/10 bg-[#08080A] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                {igAccount.profilePictureUrl && (
                  <img
                    src={igAccount.profilePictureUrl}
                    alt={igAccount.username}
                    className="w-8 h-8 rounded-full object-cover border border-pink-500/40"
                  />
                )}
                <div>
                  <div className="text-xs font-bold text-white">@{igAccount.username || igAccount.instagramUserId}</div>
                  <div className="text-[11px] text-emerald-400">
                    {isEn ? 'Connected & Encrypted' : 'مربوط ومشفّر بنجاح'}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={igBusy}
                  onClick={() => void handleUpdateIgSettings({ awayEnabled: !igAccount.awayEnabled })}
                  className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                    igAccount.awayEnabled ? 'bg-emerald-600 text-white' : 'bg-white/10 text-zinc-300'
                  }`}
                >
                  {igAccount.awayEnabled
                    ? isEn ? 'IG Away Reply: ON' : 'الرد أثناء الغياب: مفعّل'
                    : isEn ? 'IG Away Reply: OFF' : 'الرد أثناء الغياب: متوقف'}
                </button>
                <button
                  type="button"
                  disabled={igBusy}
                  onClick={() => void handleUpdateIgSettings({ autoReplyAll: !igAccount.autoReplyAll })}
                  className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                    igAccount.autoReplyAll ? 'bg-pink-600 text-white' : 'bg-white/10 text-zinc-300'
                  }`}
                >
                  {igAccount.autoReplyAll
                    ? isEn ? 'Always Auto-Reply: ON' : 'رد دائم على الكل: مفعّل'
                    : isEn ? 'Always Auto-Reply: OFF' : 'رد دائم على الكل'}
                </button>
              </div>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={igNoteInput}
                onChange={(e) => setIgNoteInput(e.target.value)}
                placeholder={isEn ? 'Custom Instagram away reason...' : 'ملاحظة مخصصة للرد على رسائل إنستغرام...'}
                className="flex-1 rounded-lg border border-white/15 bg-[#111115] px-3 py-1.5 text-xs text-white focus:outline-none"
              />
              <button
                type="button"
                disabled={igBusy}
                onClick={() => void handleUpdateIgSettings({ customAwayNote: igNoteInput })}
                className="px-3 py-1.5 rounded-lg border border-white/15 text-xs text-zinc-200 hover:border-pink-500/50 cursor-pointer"
              >
                {isEn ? 'Save' : 'حفظ'}
              </button>
            </div>

            {igLogs.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-white/10 max-h-40 overflow-y-auto">
                {igLogs.slice(0, 6).map((log) => (
                  <div key={log.id} className="text-[11px] bg-[#111115] rounded p-2 border border-white/5">
                    <span className="text-pink-300 font-semibold">IN:</span>{' '}
                    <span className="text-zinc-300">{log.incoming_text}</span>
                    {log.bot_reply && (
                      <div className="text-zinc-400 mt-0.5">
                        <span className="text-sky-300 font-semibold">AI:</span> {log.bot_reply}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Live Monitors: YouTube, Twitch & Custom Websites */}
      <section className="rounded-xl border border-white/10 bg-[#111115] p-6 space-y-4">
        <div className="flex items-center gap-2 border-b border-white/10 pb-3">
          <BellRing className="w-4 h-4 text-amber-400" />
          <h2 className="text-sm font-bold text-white">
            {isEn
              ? 'Live Watchlist Monitors (YouTube, Twitch & Websites)'
              : 'مراقبة القنوات والمواقع (YouTube / Twitch / أي موقع)'}
          </h2>
        </div>

        <form onSubmit={handleAddMonitor} className="grid grid-cols-1 sm:grid-cols-6 gap-2.5">
          <input
            type="url"
            required
            value={monUrl}
            onChange={(e) => setMonUrl(e.target.value)}
            placeholder="https://www.youtube.com/@... | https://twitch.tv/... | https://yoursite.com"
            className="sm:col-span-3 rounded-lg border border-white/15 bg-[#08080A] px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
            dir="ltr"
          />
          <input
            type="text"
            value={monLabel}
            onChange={(e) => setMonLabel(e.target.value)}
            placeholder={isEn ? 'Friendly Label (optional)' : 'اسم توضيحي اختياري'}
            className="sm:col-span-2 rounded-lg border border-white/15 bg-[#08080A] px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={monBusy}
            className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
          >
            {monBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
            <span>{isEn ? 'Watch' : 'مراقبة'}</span>
          </button>
        </form>

        {monitors.length > 0 && (
          <div className="divide-y divide-white/10 rounded-lg border border-white/10 bg-[#08080A]">
            {monitors.map((mon) => (
              <div key={mon.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-white flex items-center gap-2">
                    <span className="uppercase text-[10px] text-amber-400 font-mono">{mon.platform}</span>
                    <span className="truncate">{mon.display_name}</span>
                  </div>
                  <div className="text-[11px] text-zinc-500 truncate" dir="ltr">
                    {mon.source_url}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleToggleMonitor(mon)}
                    className="p-1.5 rounded border border-white/10 text-zinc-300 hover:text-white cursor-pointer"
                  >
                    {mon.status === 'active' ? (
                      <Pause className="w-3.5 h-3.5" />
                    ) : (
                      <Play className="w-3.5 h-3.5 text-emerald-400" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteMonitor(mon.id)}
                    className="p-1.5 rounded border border-white/10 text-rose-400 hover:text-rose-300 cursor-pointer"
                    aria-label="delete monitor"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
