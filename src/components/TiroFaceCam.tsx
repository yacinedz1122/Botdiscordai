import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Brain,
  Camera,
  CameraOff,
  CheckCircle2,
  Info,
  Loader2,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  Phone,
  PhoneOff,
  Radio,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import tiroNeutralImg from '../assets/images/tiro_human_neutral_1798111248873.jpg';
import tiroHappyImg from '../assets/images/tiro_human_happy_1798111264660.jpg';
import tiroThinkingImg from '../assets/images/tiro_human_thinking_1798111264648.jpg';
import tiroSurprisedImg from '../assets/images/tiro_human_surprised_1798111264818.jpg';
import tiroEmpatheticImg from '../assets/images/tiro_human_empathetic_1798111266260.jpg';

interface TiroFaceCamProps {
  user?: {
    discordId?: string;
    discordUsername?: string;
    discordAvatar?: string;
    discordGlobalName?: string;
  };
}

type CallStatus = 'idle' | 'connecting' | 'connected' | 'error';
type TiroMood = 'neutral' | 'happy' | 'thinking' | 'surprised' | 'empathetic';

interface TranscriptItem {
  id: number;
  role: 'user' | 'tiro';
  text: string;
}

interface FaceMemoryItem {
  id: number;
  user_mood: string;
  tiro_mood: string;
  learned_note: string;
  created_at: string;
}

interface SharedGuildOption {
  id: string;
  name: string;
  isOwner?: boolean;
  isAdmin?: boolean;
  memberCount?: number;
}

const MOOD_PORTRAITS: Record<TiroMood, string> = {
  neutral: tiroNeutralImg,
  happy: tiroHappyImg,
  thinking: tiroThinkingImg,
  surprised: tiroSurprisedImg,
  empathetic: tiroEmpatheticImg,
};

const MOOD_STYLES: Record<TiroMood, { ring: string; glow: string; label: string }> = {
  neutral: {
    ring: 'border-indigo-500/50',
    glow: 'from-indigo-500/15 via-transparent to-cyan-500/10',
    label: 'هادئ ومنتبه معك',
  },
  happy: {
    ring: 'border-emerald-400/80 shadow-xl shadow-emerald-500/20',
    glow: 'from-emerald-500/20 via-transparent to-cyan-500/15',
    label: 'يبتسم لك بفرح',
  },
  thinking: {
    ring: 'border-amber-400/75 shadow-xl shadow-amber-500/15',
    glow: 'from-amber-500/15 via-transparent to-indigo-500/15',
    label: 'يتأمل ويفكر معك',
  },
  surprised: {
    ring: 'border-cyan-400/85 shadow-xl shadow-cyan-500/25',
    glow: 'from-cyan-500/25 via-transparent to-violet-500/15',
    label: 'منبهر مما يراه!',
  },
  empathetic: {
    ring: 'border-violet-400/80 shadow-xl shadow-violet-500/20',
    glow: 'from-violet-500/20 via-transparent to-rose-500/10',
    label: 'متعاطف ويسمعك باهتمام',
  },
};

const VOICE_OPTIONS = [
  { id: 'Zephyr', label: 'Zephyr (متوازن)' },
  { id: 'Puck', label: 'Puck (حيوي)' },
  { id: 'Charon', label: 'Charon (عميق)' },
  { id: 'Fenrir', label: 'Fenrir (قوي)' },
  { id: 'Kore', label: 'Kore (دافئ)' },
];

function floatToPcm16Base64(float32: Float32Array): string {
  const buf = new ArrayBuffer(float32.length * 2);
  const view = new DataView(buf);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64Pcm24ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const sampleCount = Math.floor(bytes.length / 2);
  const view = new DataView(bytes.buffer);
  const floats = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    floats[i] = view.getInt16(i * 2, true) / 32768;
  }
  return floats;
}

export default function TiroFaceCam({ user }: TiroFaceCamProps) {
  const [callStatus, setCallStatus] = useState<CallStatus>('idle');
  const [selectedVoice, setSelectedVoice] = useState('Zephyr');
  const [micEnabled, setMicEnabled] = useState(true);
  const [camEnabled, setCamEnabled] = useState(true);
  const [screenActive, setScreenActive] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [tiroSpeaking, setTiroSpeaking] = useState(false);
  const [userSpeaking, setUserSpeaking] = useState(false);
  const [tiroMood, setTiroMood] = useState<TiroMood>('neutral');
  const [reactionLabel, setReactionLabel] = useState('جاهز للتفاعل معك');
  const [userMoodDetected, setUserMoodDetected] = useState<string>('');
  const [liveSubtitle, setLiveSubtitle] = useState('');
  const [transcripts, setTranscripts] = useState<TranscriptItem[]>([]);
  const [streamTips, setStreamTips] = useState<string[]>([]);
  const [memories, setMemories] = useState<FaceMemoryItem[]>([]);
  const [showMemory, setShowMemory] = useState(false);
  const [snapQuestion, setSnapQuestion] = useState('');
  const [snapLoading, setSnapLoading] = useState(false);
  const [reportSending, setReportSending] = useState(false);
  const [textDraft, setTextDraft] = useState('');
  const [discordCmd, setDiscordCmd] = useState('');
  const [discordCmdLoading, setDiscordCmdLoading] = useState(false);
  const [discordSyncOnly, setDiscordSyncOnly] = useState(false);
  const [guilds, setGuilds] = useState<SharedGuildOption[]>([]);
  const [selectedGuildId, setSelectedGuildId] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const frameIntervalRef = useRef<number | null>(null);
  const discordSyncTimerRef = useRef<number | null>(null);
  const moodIntervalRef = useRef<number | null>(null);
  const moodInFlightRef = useRef(false);
  const nextPlayTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const micEnabledRef = useRef(true);
  const camEnabledRef = useRef(true);
  const screenActiveRef = useRef(false);
  const speakerMutedRef = useRef(false);
  const speakingTimerRef = useRef<number | null>(null);
  const userSpeakingTimerRef = useRef<number | null>(null);
  const nextIdRef = useRef(1);
  const tiroBufRef = useRef('');
  const userBufRef = useRef('');

  useEffect(() => {
    micEnabledRef.current = micEnabled;
  }, [micEnabled]);

  useEffect(() => {
    camEnabledRef.current = camEnabled;
  }, [camEnabled]);

  useEffect(() => {
    screenActiveRef.current = screenActive;
  }, [screenActive]);

  useEffect(() => {
    speakerMutedRef.current = speakerMuted;
  }, [speakerMuted]);

  const loadMemories = useCallback(async () => {
    try {
      const [memRes, guildsRes] = await Promise.all([
        fetch('/api/tiro/face-memory', { credentials: 'include' }).catch(() => null),
        fetch('/api/bot/guilds', { credentials: 'include' }).catch(() => null),
      ]);
      let preferredFromMem = '';
      if (memRes && memRes.ok) {
        const data = await memRes.json();
        if (Array.isArray(data.memories)) {
          setMemories(data.memories);
        }
        if (typeof data.voiceName === 'string' && VOICE_OPTIONS.some((v) => v.id === data.voiceName)) {
          setSelectedVoice(data.voiceName);
        }
        if (typeof data.preferredGuildId === 'string') {
          preferredFromMem = data.preferredGuildId;
        }
      }
      if (guildsRes && guildsRes.ok) {
        const gData = await guildsRes.json();
        const list = Array.isArray(gData.guilds) ? (gData.guilds as SharedGuildOption[]) : [];
        setGuilds(list);
        const pref =
          (typeof gData.preferredGuildId === 'string' && gData.preferredGuildId) || preferredFromMem;
        setSelectedGuildId((prev) => {
          if (prev && list.some((g) => g.id === prev)) return prev;
          if (pref && list.some((g) => g.id === pref)) return pref;
          return list[0]?.id || '';
        });
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void loadMemories();
  }, [loadMemories]);

  const handleVoiceChange = async (nextVoice: string) => {
    setSelectedVoice(nextVoice);
    try {
      const res = await fetch('/api/tiro/voice-preference', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ voiceName: nextVoice }),
      });
      if (res.ok) {
        setNoticeMsg(`تم توحيد صوت تيرو (${nextVoice}) للموقع وديسكورد معاً.`);
      }
    } catch {
      // non-fatal
    }
  };

  const handleGuildChange = async (nextGuildId: string) => {
    setSelectedGuildId(nextGuildId);
    const chosen = guilds.find((g) => g.id === nextGuildId);
    if (wsRef.current?.readyState === WebSocket.OPEN && nextGuildId) {
      wsRef.current.send(JSON.stringify({ type: 'switchGuild', guildId: nextGuildId }));
    }
    try {
      const res = await fetch('/api/tiro/guild-preference', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ guildId: nextGuildId }),
      });
      if (res.ok && chosen) {
        setNoticeMsg(`تم ربط تيرو مباشرة بسيرفر: ${chosen.name}`);
      }
    } catch {
      // non-fatal
    }
  };

  const stopScreenShare = useCallback(() => {
    if (screenStreamRef.current) {
      for (const t of screenStreamRef.current.getTracks()) t.stop();
      screenStreamRef.current = null;
    }
    if (screenVideoRef.current) {
      screenVideoRef.current.srcObject = null;
    }
    setScreenActive(false);
    screenActiveRef.current = false;
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'switchMode', mode: 'cam' }));
    }
  }, []);

  const stopAllPlayback = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // ignore
      }
    }
    activeSourcesRef.current.clear();
    if (outputAudioCtxRef.current) {
      nextPlayTimeRef.current = outputAudioCtxRef.current.currentTime;
    } else {
      nextPlayTimeRef.current = 0;
    }
    setTiroSpeaking(false);
  }, []);

  const appendTranscript = useCallback((role: 'user' | 'tiro', text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setTranscripts((prev) => {
      const next = [...prev, { id: nextIdRef.current++, role, text: clean }];
      return next.slice(-24);
    });
  }, []);

  const addStreamTip = useCallback((tip: string) => {
    const clean = tip.trim();
    if (!clean) return;
    setStreamTips((prev) => {
      if (prev.includes(clean)) return prev;
      return [clean, ...prev].slice(0, 8);
    });
  }, []);

  const flushTranscriptBuffers = useCallback(() => {
    if (userBufRef.current.trim()) {
      appendTranscript('user', userBufRef.current);
      userBufRef.current = '';
    }
    if (tiroBufRef.current.trim()) {
      appendTranscript('tiro', tiroBufRef.current);
      tiroBufRef.current = '';
    }
  }, [appendTranscript]);

  const cleanupCall = useCallback(() => {
    if (frameIntervalRef.current !== null) {
      window.clearInterval(frameIntervalRef.current);
      frameIntervalRef.current = null;
    }
    if (discordSyncTimerRef.current !== null) {
      window.clearInterval(discordSyncTimerRef.current);
      discordSyncTimerRef.current = null;
    }
    setDiscordSyncOnly(false);
    if (moodIntervalRef.current !== null) {
      window.clearInterval(moodIntervalRef.current);
      moodIntervalRef.current = null;
    }
    if (speakingTimerRef.current !== null) {
      window.clearTimeout(speakingTimerRef.current);
      speakingTimerRef.current = null;
    }
    if (userSpeakingTimerRef.current !== null) {
      window.clearTimeout(userSpeakingTimerRef.current);
      userSpeakingTimerRef.current = null;
    }
    stopAllPlayback();

    try {
      processorRef.current?.disconnect();
      sourceNodeRef.current?.disconnect();
    } catch {
      // ignore
    }
    processorRef.current = null;
    sourceNodeRef.current = null;

    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }

    if (inputAudioCtxRef.current) {
      void inputAudioCtxRef.current.close().catch(() => {});
      inputAudioCtxRef.current = null;
    }
    if (outputAudioCtxRef.current) {
      void outputAudioCtxRef.current.close().catch(() => {});
      outputAudioCtxRef.current = null;
    }

    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    stopScreenShare();
    flushTranscriptBuffers();
    setUserSpeaking(false);
    setTiroSpeaking(false);
  }, [flushTranscriptBuffers, stopAllPlayback, stopScreenShare]);

  useEffect(() => {
    return () => {
      cleanupCall();
    };
  }, [cleanupCall]);

  const captureFromVideo = useCallback((video: HTMLVideoElement | null, maxWidth = 640): string | null => {
    const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
      return null;
    }
    const scale = Math.min(1, maxWidth / video.videoWidth);
    const w = Math.max(1, Math.round(video.videoWidth * scale));
    const h = Math.max(1, Math.round(video.videoHeight * scale));
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, w, h);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
    const idx = dataUrl.indexOf(',');
    return idx >= 0 ? dataUrl.slice(idx + 1) : null;
  }, []);

  const getActiveFrame = useCallback((): { frame: string; source: 'cam' | 'screen' } | null => {
    if (screenActiveRef.current) {
      const sFrame = captureFromVideo(screenVideoRef.current, 854);
      if (sFrame) return { frame: sFrame, source: 'screen' };
    }
    if (camEnabledRef.current) {
      const cFrame = captureFromVideo(videoRef.current, 640);
      if (cFrame) return { frame: cFrame, source: 'cam' };
    }
    return null;
  }, [captureFromVideo]);

  const runMoodLearningCycle = useCallback(async () => {
    if (moodInFlightRef.current) return;
    const captured = getActiveFrame();
    if (!captured) return;
    moodInFlightRef.current = true;
    try {
      const res = await fetch('/api/tiro/analyze-mood', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: captured.frame,
          mimeType: 'image/jpeg',
          source: captured.source,
        }),
      });
      if (!res.ok) return;
      const data = await res.json();
      if (!data.ok) return;
      if (data.tiroMood && data.tiroMood in MOOD_PORTRAITS) {
        setTiroMood(data.tiroMood as TiroMood);
      }
      if (data.reactionLabelAr) setReactionLabel(String(data.reactionLabelAr));
      if (data.userMood) setUserMoodDetected(String(data.userMood));
      if (data.streamTipAr) addStreamTip(String(data.streamTipAr));
      if (data.savedNewMemory) void loadMemories();
    } catch {
      // silent background learning cycle
    } finally {
      moodInFlightRef.current = false;
    }
  }, [addStreamTip, getActiveFrame, loadMemories]);

  const playPcm24Chunk = useCallback((base64Data: string) => {
    if (speakerMutedRef.current) return;
    let outCtx = outputAudioCtxRef.current;
    if (!outCtx) {
      outCtx = new AudioContext({ sampleRate: 24000 });
      outputAudioCtxRef.current = outCtx;
      nextPlayTimeRef.current = outCtx.currentTime;
    }
    if (outCtx.state === 'suspended') {
      void outCtx.resume().catch(() => {});
    }

    const floats = base64Pcm24ToFloat32(base64Data);
    if (!floats.length) return;

    const buffer = outCtx.createBuffer(1, floats.length, 24000);
    buffer.getChannelData(0).set(floats);

    const src = outCtx.createBufferSource();
    src.buffer = buffer;
    src.connect(outCtx.destination);

    const now = outCtx.currentTime;
    if (nextPlayTimeRef.current < now + 0.02) {
      nextPlayTimeRef.current = now + 0.04;
    }
    src.start(nextPlayTimeRef.current);
    nextPlayTimeRef.current += buffer.duration;

    activeSourcesRef.current.add(src);
    setTiroSpeaking(true);
    if (speakingTimerRef.current !== null) {
      window.clearTimeout(speakingTimerRef.current);
    }
    src.onended = () => {
      activeSourcesRef.current.delete(src);
      if (activeSourcesRef.current.size === 0) {
        speakingTimerRef.current = window.setTimeout(() => {
          setTiroSpeaking(false);
        }, 160);
      }
    };
  }, []);

  const startLocalMedia = useCallback(async (mode: 'user' | 'environment') => {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
      video: {
        facingMode: mode,
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
    });
    mediaStreamRef.current = stream;
    if (videoRef.current) {
      videoRef.current.srcObject = stream;
      await videoRef.current.play().catch(() => {});
    }
    return stream;
  }, []);

  const toggleScreenShare = async () => {
    if (screenActiveRef.current) {
      stopScreenShare();
      return;
    }
    setErrorMsg(null);
    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      screenStreamRef.current = displayStream;
      if (screenVideoRef.current) {
        screenVideoRef.current.srcObject = displayStream;
        await screenVideoRef.current.play().catch(() => {});
      }
      setScreenActive(true);
      screenActiveRef.current = true;
      setReactionLabel('يشاهد شاشتك الآن (وضع الستريم)');
      setTiroMood('thinking');

      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'switchMode', mode: 'screen' }));
      }
      displayStream.getVideoTracks()[0]?.addEventListener('ended', () => {
        stopScreenShare();
      });
      void runMoodLearningCycle();
    } catch (err) {
      const raw = err instanceof Error ? err.message : '';
      if (!/cancel|abort|denied/i.test(raw)) {
        setErrorMsg('تعذر بدء مشاركة الشاشة على هذا المتصفح.');
      }
    }
  };

  const pushFrameToDiscordSync = useCallback(async () => {
    const captured = getActiveFrame();
    if (!captured) return;
    try {
      await fetch('/api/tiro/sync-frame', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: captured.frame,
          source: captured.source,
        }),
      });
    } catch {
      // silent background sync
    }
  }, [getActiveFrame]);

  const toggleDiscordSyncOnly = useCallback(async () => {
    if (discordSyncOnly) {
      if (discordSyncTimerRef.current !== null) {
        window.clearInterval(discordSyncTimerRef.current);
        discordSyncTimerRef.current = null;
      }
      setDiscordSyncOnly(false);
      if (callStatus === 'idle' && mediaStreamRef.current) {
        for (const t of mediaStreamRef.current.getTracks()) t.stop();
        mediaStreamRef.current = null;
        if (videoRef.current) videoRef.current.srcObject = null;
      }
      setReactionLabel('جاهز للتفاعل معك');
      setNoticeMsg('تم إيقاف البث الصامت لديسكورد.');
      return;
    }

    setErrorMsg(null);
    setNoticeMsg(null);

    try {
      if (!mediaStreamRef.current && camEnabledRef.current) {
        try {
          const camOnly = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode,
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
            audio: false,
          });
          mediaStreamRef.current = camOnly;
          if (videoRef.current) {
            videoRef.current.srcObject = camOnly;
            await videoRef.current.play().catch(() => {});
          }
        } catch (camErr) {
          if (!screenActiveRef.current) {
            throw camErr;
          }
        }
      }

      setDiscordSyncOnly(true);
      setReactionLabel('يرى كاميرتك/شاشتك الآن عبر ديسكورد');
      setNoticeMsg(
        'تم تشغيل بث الكاميرا لديسكورد فقط (بدون صوت الموقع) — تكلم مع Tiro#3385 في الروم الصوتي وسيرى بثك مباشرة!'
      );
      window.setTimeout(() => void pushFrameToDiscordSync(), 450);
      discordSyncTimerRef.current = window.setInterval(() => {
        void pushFrameToDiscordSync();
      }, 1500);
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      setErrorMsg(
        /permission|denied|NotAllowed/i.test(raw)
          ? 'يرجى السماح بالكاميرا أو تشغيل مشاركة الشاشة أولاً.'
          : `تعذر تشغيل الكاميرا لديسكورد: ${raw}`
      );
    }
  }, [callStatus, discordSyncOnly, facingMode, pushFrameToDiscordSync]);

  const startCall = useCallback(async () => {
    setErrorMsg(null);
    setNoticeMsg(null);
    setLiveSubtitle('');
    setCallStatus('connecting');

    if (discordSyncTimerRef.current !== null) {
      window.clearInterval(discordSyncTimerRef.current);
      discordSyncTimerRef.current = null;
    }
    setDiscordSyncOnly(false);
    if (mediaStreamRef.current) {
      for (const t of mediaStreamRef.current.getTracks()) t.stop();
      mediaStreamRef.current = null;
      if (videoRef.current) videoRef.current.srcObject = null;
    }

    try {
      const stream = await startLocalMedia(facingMode);

      const outCtx = new AudioContext({ sampleRate: 24000 });
      outputAudioCtxRef.current = outCtx;
      nextPlayTimeRef.current = outCtx.currentTime;

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const initialMode = screenActiveRef.current ? 'screen' : 'cam';
      const guildQuery = selectedGuildId ? `&guildId=${encodeURIComponent(selectedGuildId)}` : '';
      const wsUrl = `${proto}//${window.location.host}/ws/tiro-live?voice=${encodeURIComponent(selectedVoice)}&mode=${initialMode}${guildQuery}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as {
            type?: string;
            status?: string;
            data?: string;
            text?: string;
            message?: string;
            command?: string;
            result?: string;
            guildId?: string;
            guildName?: string;
            ok?: boolean;
          };

          if (msg.type === 'status') {
            if (msg.guildId) {
              setSelectedGuildId((prev) => prev || msg.guildId || '');
            }
            if (msg.status === 'connected') {
              setCallStatus('connected');
              setReactionLabel('يسمعك ويراك الآن');
            } else if (msg.status === 'closed') {
              setCallStatus((prev) => (prev === 'error' ? 'error' : 'idle'));
            }
          } else if (msg.type === 'guildSwitched' && msg.guildName) {
            setNoticeMsg(`تم تحويل تنفيذ أوامر ديسكورد إلى سيرفر: ${msg.guildName}`);
          } else if (msg.type === 'discordAction') {
            if (msg.status === 'running' && msg.command) {
              setNoticeMsg(`جاري تنفيذ أمر ديسكورد: ${msg.command}`);
            } else if (msg.status === 'done') {
              const out = msg.result || 'تم التنفيذ في ديسكورد.';
              const srvPrefix = msg.guildName ? `ديسكورد · ${msg.guildName}` : 'ديسكورد';
              appendTranscript('tiro', `[${srvPrefix}] ${out}`);
              setNoticeMsg(`تم التنفيذ في ${msg.guildName || 'ديسكورد'}: ${msg.command || out}`);
            } else if (msg.status === 'error') {
              const errOut = msg.result || 'تعذر تنفيذ الأمر في ديسكورد.';
              appendTranscript('tiro', `[ديسكورد] ${errOut}`);
              setErrorMsg(errOut);
            }
          } else if (msg.type === 'audio' && msg.data) {
            playPcm24Chunk(msg.data);
          } else if (msg.type === 'interrupted') {
            stopAllPlayback();
            tiroBufRef.current = '';
          } else if (msg.type === 'inputTranscript' && msg.text) {
            userBufRef.current += msg.text;
          } else if (msg.type === 'outputTranscript' && msg.text) {
            tiroBufRef.current += msg.text;
            setLiveSubtitle(tiroBufRef.current.slice(-170));
          } else if (msg.type === 'turnComplete') {
            flushTranscriptBuffers();
          } else if (msg.type === 'error' && msg.message) {
            setErrorMsg(msg.message);
            setCallStatus('error');
          }
        } catch {
          // ignore malformed packet
        }
      };

      ws.onerror = () => {
        setErrorMsg('تعذر الاتصال بخادم المكالمة المباشرة. تأكد من تسجيل الدخول بحساب ديسكورد.');
        setCallStatus('error');
      };

      ws.onclose = () => {
        setCallStatus((prev) => (prev === 'error' ? 'error' : 'idle'));
      };

      // Capture 16kHz PCM audio from mic and stream immediately
      const inCtx = new AudioContext({ sampleRate: 16000 });
      inputAudioCtxRef.current = inCtx;
      const source = inCtx.createMediaStreamSource(stream);
      const processor = inCtx.createScriptProcessor(2048, 1, 1);
      sourceNodeRef.current = source;
      processorRef.current = processor;

      source.connect(processor);
      processor.connect(inCtx.destination);

      processor.onaudioprocess = (ev) => {
        if (!micEnabledRef.current || ws.readyState !== WebSocket.OPEN) return;
        const input = ev.inputBuffer.getChannelData(0);
        let sumSq = 0;
        for (let i = 0; i < input.length; i++) {
          sumSq += input[i] * input[i];
        }
        const rms = Math.sqrt(sumSq / input.length);
        if (rms > 0.022) {
          setUserSpeaking(true);
          if (userSpeakingTimerRef.current !== null) {
            window.clearTimeout(userSpeakingTimerRef.current);
          }
          userSpeakingTimerRef.current = window.setTimeout(() => setUserSpeaking(false), 260);
        }
        ws.send(JSON.stringify({ audio: floatToPcm16Base64(input) }));
      };

      // Stream camera or shared screen at strictly <= 1 FPS
      frameIntervalRef.current = window.setInterval(() => {
        if (ws.readyState !== WebSocket.OPEN) return;
        const captured = getActiveFrame();
        if (captured) {
          ws.send(JSON.stringify({ video: captured.frame, mimeType: 'image/jpeg' }));
        }
      }, 1000);

      // Gentle background face/mood learning & human expression mirroring (~every 9s)
      window.setTimeout(() => void runMoodLearningCycle(), 2500);
      moodIntervalRef.current = window.setInterval(() => {
        void runMoodLearningCycle();
      }, 9000);
    } catch (err) {
      cleanupCall();
      const raw = err instanceof Error ? err.message : String(err);
      if (/permission|denied|NotAllowed/i.test(raw)) {
        setErrorMsg('يرجى السماح بالوصول إلى الكاميرا والميكروفون من المتصفح ثم المحاولة مجدداً.');
      } else {
        setErrorMsg(`تعذر تشغيل الكاميرا أو الميكروفون: ${raw}`);
      }
      setCallStatus('error');
    }
  }, [
    appendTranscript,
    cleanupCall,
    facingMode,
    flushTranscriptBuffers,
    getActiveFrame,
    playPcm24Chunk,
    runMoodLearningCycle,
    selectedGuildId,
    selectedVoice,
    startLocalMedia,
    stopAllPlayback,
  ]);

  const endCall = useCallback(() => {
    cleanupCall();
    setCallStatus('idle');
    setErrorMsg(null);
    setReactionLabel('جاهز للتفاعل معك');
  }, [cleanupCall]);

  const toggleMic = () => {
    setMicEnabled((prev) => {
      const next = !prev;
      const stream = mediaStreamRef.current;
      if (stream) {
        for (const t of stream.getAudioTracks()) t.enabled = next;
      }
      return next;
    });
  };

  const toggleCam = () => {
    setCamEnabled((prev) => {
      const next = !prev;
      const stream = mediaStreamRef.current;
      if (stream) {
        for (const t of stream.getVideoTracks()) t.enabled = next;
      }
      return next;
    });
  };

  const switchCamera = async () => {
    const nextMode = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextMode);
    if (!mediaStreamRef.current) return;
    try {
      const newVideoStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: nextMode, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      const newTrack = newVideoStream.getVideoTracks()[0];
      if (newTrack && mediaStreamRef.current) {
        for (const oldTrack of mediaStreamRef.current.getVideoTracks()) {
          oldTrack.stop();
          mediaStreamRef.current.removeTrack(oldTrack);
        }
        mediaStreamRef.current.addTrack(newTrack);
        if (videoRef.current) {
          videoRef.current.srcObject = mediaStreamRef.current;
        }
      }
    } catch {
      setErrorMsg('لا توجد كاميرا إضافية متاحة على هذا الجهاز.');
    }
  };

  const sendLiveText = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = textDraft.trim();
    if (!clean || wsRef.current?.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(JSON.stringify({ text: clean }));
    appendTranscript('user', clean);
    setTextDraft('');
  };

  const speakArabicFallback = (text: string) => {
    if (speakerMutedRef.current || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'ar-SA';
      u.rate = 1.05;
      u.onstart = () => setTiroSpeaking(true);
      u.onend = () => setTiroSpeaking(false);
      u.onerror = () => setTiroSpeaking(false);
      window.speechSynthesis.speak(u);
    } catch {
      // ignore
    }
  };

  const handleSnapAndAsk = async (overridePrompt?: string) => {
    setErrorMsg(null);
    setNoticeMsg(null);
    setSnapLoading(true);
    let tempStream: MediaStream | null = null;
    try {
      if (!screenActiveRef.current && !mediaStreamRef.current) {
        tempStream = await startLocalMedia(facingMode);
        await new Promise((r) => window.setTimeout(r, 400));
      }
      const captured = getActiveFrame();
      if (!captured) {
        setErrorMsg('تعذر التقاط لقطة. تأكد من تشغيل الكاميرا أو مشاركة الشاشة.');
        return;
      }
      const q =
        (overridePrompt || snapQuestion).trim() ||
        (captured.source === 'screen'
          ? 'حلل شاشتي الآن وأعطني حلاً عملياً لتحسين الستريم.'
          : 'وش تشوف في وجهي والكاميرا الآن؟ رد علي بتفاعل بشري قصير.');
      appendTranscript('user', `${captured.source === 'screen' ? '🖥️' : '📷'} ${q}`);
      const res = await fetch('/api/tiro/facecam-snap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: captured.frame,
          mimeType: 'image/jpeg',
          prompt: q,
          source: captured.source,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'تعذر تحليل الصورة حالياً.');
        return;
      }
      if (data.tiroMood && data.tiroMood in MOOD_PORTRAITS) {
        setTiroMood(data.tiroMood as TiroMood);
      }
      if (data.reactionLabelAr) setReactionLabel(String(data.reactionLabelAr));
      if (data.streamTipAr) addStreamTip(String(data.streamTipAr));

      const reply = String(data.replyText || '').trim();
      if (reply) {
        setLiveSubtitle(reply);
        appendTranscript('tiro', reply);
        if (callStatus !== 'connected') {
          speakArabicFallback(reply);
        }
      }
      setSnapQuestion('');
      void loadMemories();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر التقاط اللقطة.');
    } finally {
      if (tempStream && callStatus === 'idle') {
        for (const t of tempStream.getTracks()) t.stop();
        if (mediaStreamRef.current === tempStream) mediaStreamRef.current = null;
        if (videoRef.current) videoRef.current.srcObject = null;
      }
      setSnapLoading(false);
    }
  };

  const handleSendReportToDiscord = async () => {
    setErrorMsg(null);
    setNoticeMsg(null);
    setReportSending(true);
    try {
      const res = await fetch('/api/tiro/send-stream-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tips: streamTips,
          summary: liveSubtitle || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'تعذر إرسال الملاحظات إلى ديسكورد.');
        return;
      }
      setNoticeMsg('تم إرسال حلول الستريم مباشرة إلى خاص ديسكورد!');
    } catch {
      setErrorMsg('تعذر الاتصال بالخادم لإرسال التقرير.');
    } finally {
      setReportSending(false);
    }
  };

  const handleClearMemory = async () => {
    try {
      const res = await fetch('/api/tiro/face-memory', { method: 'DELETE' });
      if (res.ok) {
        setMemories([]);
        setNoticeMsg('تم مسح ذاكرة تعبيرات الوجه بنجاح.');
      }
    } catch {
      // ignore
    }
  };

  const displayName = user?.discordGlobalName || user?.discordUsername || 'أنت';
  const moodTheme = MOOD_STYLES[tiroMood];

  return (
    <div className="space-y-5" dir="rtl">
      <canvas ref={canvasRef} className="hidden" />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
        <div>
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-cyan-400" />
            فيس كام تيرو ومستشار الستريم المباشر
          </h2>
          <p className="text-xs text-slate-400 mt-1 flex items-center gap-1.5">
            <Info className="h-3.5 w-3.5 text-indigo-400 shrink-0" />
            تيرو هنا وفي ديسكورد شخص واحد بنفس الصوت والذاكرة — يرى كاميرتك وشاشتك مباشرة (حتى أثناء حديثك معه في رومات ديسكورد الصوتية) وينفذ أوامرك في ديسكورد بالصوت أو النص.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {guilds.length > 0 && (
            <select
              value={selectedGuildId}
              onChange={(e) => void handleGuildChange(e.target.value)}
              title="السيرفر المستهدف لتنفيذ أوامر ديسكورد"
              className="max-w-[220px] rounded-xl border border-indigo-500/40 bg-slate-950 px-3 py-2 text-xs text-indigo-100 focus:outline-none focus:border-indigo-400"
            >
              {guilds.map((g) => (
                <option key={g.id} value={g.id}>
                  السيرفر: {g.name}
                  {g.isOwner ? ' (مالك)' : g.isAdmin ? ' (أدمن)' : ''}
                </option>
              ))}
            </select>
          )}

          <button
            onClick={() => setShowMemory((v) => !v)}
            className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 hover:border-indigo-500 transition"
          >
            <Brain className="h-3.5 w-3.5 text-violet-400" />
            ذاكرة الوجه ({memories.length})
          </button>

          <select
            value={selectedVoice}
            onChange={(e) => void handleVoiceChange(e.target.value)}
            disabled={callStatus === 'connected' || callStatus === 'connecting'}
            title="الصوت الموحد لتيرو في الموقع وديسكورد"
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-indigo-500 disabled:opacity-50"
          >
            {VOICE_OPTIONS.map((v) => (
              <option key={v.id} value={v.id}>
                الصوت الموحد: {v.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-950/40 px-4 py-3 text-xs text-amber-200">
          {errorMsg}
        </div>
      )}

      {noticeMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-950/30 px-4 py-3 text-xs text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {noticeMsg}
        </div>
      )}

      {/* Split Live Video Call Stage */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Human Tiro Portrait Card with seamless expression crossfades */}
        <div
          className={`relative overflow-hidden rounded-3xl border bg-[#0b0d14] aspect-square sm:aspect-[4/3] lg:aspect-video flex items-center justify-center transition-all duration-500 ${
            tiroSpeaking ? 'border-cyan-400/90 shadow-xl shadow-cyan-500/25' : moodTheme.ring
          }`}
        >
          {/* Stacked photorealistic human expression portraits for instant zero-flicker crossfade */}
          {(Object.keys(MOOD_PORTRAITS) as TiroMood[]).map((moodKey) => (
            <img
              key={moodKey}
              src={MOOD_PORTRAITS[moodKey]}
              alt={`Tiro ${moodKey}`}
              className={`absolute inset-0 h-full w-full object-cover object-center transition-all duration-700 ease-in-out ${
                tiroMood === moodKey
                  ? tiroSpeaking
                    ? 'opacity-100 scale-[1.035]'
                    : 'opacity-100 scale-100'
                  : 'opacity-0 scale-[1.01] pointer-events-none'
              }`}
            />
          ))}

          {/* Mood aura vignette */}
          <div
            className={`absolute inset-0 bg-gradient-to-t ${moodTheme.glow} pointer-events-none transition-all duration-500`}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/30 pointer-events-none" />

          {/* Top name & mood reaction badge */}
          <div className="absolute top-4 right-4 left-4 z-10 flex items-center justify-between gap-2">
            <span className="rounded-full bg-black/60 backdrop-blur-md px-3 py-1 text-xs font-semibold text-white border border-white/15">
              تيرو (Tiro)
            </span>
            <span className="rounded-full bg-black/60 backdrop-blur-md px-3 py-1 text-[11px] text-cyan-200 border border-cyan-400/30">
              {tiroSpeaking ? 'يتحدث معك الآن...' : reactionLabel}
            </span>
          </div>

          {/* Speaking equalizer overlay + live subtitle */}
          <div className="absolute bottom-4 left-4 right-4 z-10 flex flex-col items-center gap-2">
            {tiroSpeaking && (
              <div className="flex items-center gap-1 h-4 px-3 py-1 rounded-full bg-black/50 backdrop-blur-sm">
                {[0, 1, 2, 3, 4].map((idx) => (
                  <span
                    key={idx}
                    className="w-1 rounded-full bg-cyan-400 animate-pulse"
                    style={{ height: `${8 + ((idx * 5) % 10)}px`, animationDelay: `${idx * 80}ms` }}
                  />
                ))}
              </div>
            )}
            {liveSubtitle && (
              <div className="w-full rounded-2xl bg-black/70 backdrop-blur-md border border-white/10 px-4 py-2 text-center text-xs sm:text-sm text-slate-100 leading-relaxed">
                {liveSubtitle}
              </div>
            )}
          </div>
        </div>

        {/* User Webcam / Screen Share Card */}
        <div
          className={`relative overflow-hidden rounded-3xl border bg-[#0b0d14] aspect-square sm:aspect-[4/3] lg:aspect-video flex items-center justify-center transition-all duration-300 ${
            userSpeaking ? 'border-emerald-400/80 shadow-xl shadow-emerald-500/15' : 'border-slate-800'
          }`}
        >
          {/* Main Screen Share video when active */}
          <video
            ref={screenVideoRef}
            autoPlay
            playsInline
            muted
            className={`absolute inset-0 h-full w-full object-contain bg-black ${
              screenActive ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          />

          {/* Webcam video (PiP corner when sharing screen, full frame otherwise) */}
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`transition-all duration-300 ${
              screenActive
                ? 'absolute bottom-3 left-3 z-20 h-24 w-32 sm:h-28 sm:w-40 rounded-2xl border-2 border-cyan-400/70 object-cover shadow-2xl'
                : 'h-full w-full object-cover'
            } ${facingMode === 'user' ? 'scale-x-[-1]' : ''} ${camEnabled ? 'opacity-100' : 'opacity-0'}`}
          />

          {!screenActive && (!camEnabled || (callStatus === 'idle' && !discordSyncOnly && !mediaStreamRef.current)) && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-slate-400">
              <div className="flex h-20 w-20 items-center justify-center rounded-full bg-slate-800/80 border border-slate-700 overflow-hidden">
                {user?.discordAvatar ? (
                  <img src={user.discordAvatar} alt={displayName} className="h-full w-full object-cover" />
                ) : (
                  <Camera className="h-8 w-8 text-slate-500" />
                )}
              </div>
              <p className="text-xs text-slate-400 text-center px-4">
                {camEnabled ? 'اضغط "ابدأ المكالمة" أو "بث لديسكورد فقط" ليرى تيرو كاميرتك وشاشتك' : 'الكاميرا متوقفة مؤقتاً'}
              </p>
            </div>
          )}

          <div className="absolute top-4 right-4 left-4 z-10 flex items-center justify-between gap-2">
            <span className="rounded-full bg-black/60 backdrop-blur-md px-3 py-1 text-xs font-semibold text-white border border-white/15">
              {screenActive ? 'شاشتك (وضع الستريم)' : displayName}
            </span>
            {userMoodDetected && (
              <span className="rounded-full bg-black/60 backdrop-blur-md px-3 py-1 text-[11px] text-emerald-200 border border-emerald-400/30">
                حالتك: {userMoodDetected}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Main Call Controls */}
      <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3 rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
        {callStatus === 'connected' || callStatus === 'connecting' ? (
          <button
            onClick={endCall}
            className="flex items-center gap-2 rounded-2xl bg-rose-600 hover:bg-rose-500 px-6 py-3 text-xs sm:text-sm font-bold text-white shadow-lg shadow-rose-600/25 transition"
          >
            {callStatus === 'connecting' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <PhoneOff className="h-4 w-4" />
            )}
            {callStatus === 'connecting' ? 'جاري الاتصال... (إلغاء)' : 'إنهاء المكالمة'}
          </button>
        ) : (
          <button
            onClick={() => void startCall()}
            className="flex items-center gap-2 rounded-2xl bg-gradient-to-l from-indigo-600 to-cyan-600 hover:from-indigo-500 hover:to-cyan-500 px-6 py-3 text-xs sm:text-sm font-bold text-white shadow-lg shadow-indigo-600/25 transition"
          >
            <Phone className="h-4 w-4" />
            ابدأ المكالمة المباشرة
          </button>
        )}

        {callStatus !== 'connected' && callStatus !== 'connecting' && (
          <button
            onClick={() => void toggleDiscordSyncOnly()}
            className={`flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold transition ${
              discordSyncOnly
                ? 'border-emerald-400 bg-emerald-600/25 text-emerald-200'
                : 'border-indigo-500/40 bg-indigo-950/35 text-indigo-200 hover:border-indigo-400'
            }`}
            title="توصيل الكاميرا أو الشاشة لبوت ديسكورد مباشرة بدون تشغيل صوت الموقع"
          >
            <Radio className={`h-4 w-4 ${discordSyncOnly ? 'animate-pulse' : ''}`} />
            {discordSyncOnly ? 'إيقاف بث ديسكورد' : 'بث الكاميرا لديسكورد فقط'}
          </button>
        )}

        <button
          onClick={() => void toggleScreenShare()}
          className={`flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold transition ${
            screenActive
              ? 'border-cyan-400 bg-cyan-600/25 text-cyan-200'
              : 'border-slate-700 bg-slate-950 text-slate-200 hover:border-cyan-500'
          }`}
          title="مشاركة الشاشة (OBS / لعبة / ستريم)"
        >
          {screenActive ? <MonitorOff className="h-4 w-4" /> : <Monitor className="h-4 w-4" />}
          {screenActive ? 'إيقاف الشاشة' : 'مشاركة الشاشة'}
        </button>

        <button
          onClick={toggleMic}
          className={`flex h-11 w-11 items-center justify-center rounded-xl border transition ${
            micEnabled
              ? 'border-slate-700 bg-slate-950 text-white hover:border-indigo-500'
              : 'border-rose-500/50 bg-rose-950/50 text-rose-300'
          }`}
          title={micEnabled ? 'كتم المايك' : 'تشغيل المايك'}
        >
          {micEnabled ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
        </button>

        <button
          onClick={toggleCam}
          className={`flex h-11 w-11 items-center justify-center rounded-xl border transition ${
            camEnabled
              ? 'border-slate-700 bg-slate-950 text-white hover:border-indigo-500'
              : 'border-rose-500/50 bg-rose-950/50 text-rose-300'
          }`}
          title={camEnabled ? 'إيقاف الكاميرا' : 'تشغيل الكاميرا'}
        >
          {camEnabled ? <Camera className="h-4 w-4" /> : <CameraOff className="h-4 w-4" />}
        </button>

        <button
          onClick={() => void switchCamera()}
          className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-700 bg-slate-950 text-slate-200 hover:border-indigo-500 transition"
          title="تبديل الكاميرا"
        >
          <RefreshCw className="h-4 w-4" />
        </button>

        <button
          onClick={() => setSpeakerMuted((v) => !v)}
          className={`flex h-11 w-11 items-center justify-center rounded-xl border transition ${
            !speakerMuted
              ? 'border-slate-700 bg-slate-950 text-white hover:border-indigo-500'
              : 'border-amber-500/50 bg-amber-950/50 text-amber-300'
          }`}
          title={speakerMuted ? 'تشغيل صوت تيرو' : 'كتم صوت تيرو'}
        >
          {speakerMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
        </button>
      </div>

      {/* Collapsible Learned Face Memory Panel */}
      {showMemory && (
        <div className="rounded-2xl border border-violet-500/30 bg-violet-950/20 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-violet-200 flex items-center gap-1.5">
              <Brain className="h-4 w-4" />
              ما تعلّمه تيرو من تعبيرات وجهك وأسلوب بثّك
            </h3>
            {memories.length > 0 && (
              <button
                onClick={() => void handleClearMemory()}
                className="flex items-center gap-1 rounded-lg border border-rose-500/30 px-2.5 py-1 text-[11px] text-rose-300 hover:bg-rose-950/40 transition"
              >
                <Trash2 className="h-3 w-3" />
                مسح
              </button>
            )}
          </div>
          {memories.length === 0 ? (
            <p className="text-xs text-slate-400">
              ابدأ المكالمة أو التقط لقطة ليبدأ تيرو في التعرّف على تعبيرات وجهك والتأقلم معك.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto">
              {memories.map((m) => (
                <div key={m.id} className="rounded-xl bg-slate-950/80 border border-slate-800 px-3 py-2 text-xs text-slate-200">
                  <span className="text-violet-300 font-semibold">{m.user_mood || 'ملاحظة'}:</span>{' '}
                  {m.learned_note}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Stream Coach Solutions + Snap & Ask + Live Transcript */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Snap & Ask */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
          <p className="text-xs font-semibold text-slate-200">
            لقطة سريعة وتحليل فوري ({screenActive ? 'الشاشة/الستريم' : 'وجهك/الكاميرا'})
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              value={snapQuestion}
              onChange={(e) => setSnapQuestion(e.target.value)}
              placeholder={screenActive ? 'مثال: وش الحل لإعداد OBS؟' : 'مثال: وش رأيك في الإضاءة؟'}
              className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
            />
            <button
              onClick={() => void handleSnapAndAsk()}
              disabled={snapLoading}
              className="flex items-center gap-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 px-3.5 py-2.5 text-xs font-bold text-white transition disabled:opacity-50"
            >
              {snapLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
              لقطة
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              onClick={() =>
                void handleSnapAndAsk(
                  'كم جمالي قدام البشر الطبيعي؟ قيمني بصراحة من 10 مع نقطة قوة ونصيحة بسيطة.'
                )
              }
              disabled={snapLoading}
              className="rounded-lg border border-violet-500/40 bg-violet-950/35 hover:bg-violet-900/45 px-2.5 py-1.5 text-[11px] font-medium text-violet-200 transition disabled:opacity-50"
            >
              قيّم جمالي من 10
            </button>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const cmd = discordCmd.trim();
              if (!cmd || discordCmdLoading) return;
              setErrorMsg(null);
              setNoticeMsg(null);
              setDiscordCmdLoading(true);
              try {
                appendTranscript('user', `[ديسكورد] ${cmd}`);
                const res = await fetch('/api/tiro/discord-command', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  credentials: 'include',
                  body: JSON.stringify({
                    command: cmd,
                    guildId: selectedGuildId || undefined,
                  }),
                });
                const data = await res.json();
                if (!res.ok || !data.ok) {
                  setErrorMsg(data.error || 'تعذر تنفيذ الأمر على بوت ديسكورد.');
                  return;
                }
                const reply = String(data.replyText || 'تم تنفيذ الأمر في ديسكورد.');
                const srvLabel = data.guildName ? `ديسكورد · ${data.guildName}` : 'ديسكورد';
                appendTranscript('tiro', `[${srvLabel}] ${reply}`);
                setLiveSubtitle(reply);
                setNoticeMsg(`تم التنفيذ في ${data.guildName || 'ديسكورد'} عبر Tiro#3385.`);
                setDiscordCmd('');
              } catch {
                setErrorMsg('تعذر الاتصال ببوت ديسكورد.');
              } finally {
                setDiscordCmdLoading(false);
              }
            }}
            className="flex gap-2 pt-2 border-t border-slate-800"
          >
            <input
              type="text"
              value={discordCmd}
              onChange={(e) => setDiscordCmd(e.target.value)}
              placeholder="نفّذ داخل السيرفر: اصنع روم، غيّر اسم روم، أنشئ رتبة، أرسل رسالة..."
              className="flex-1 rounded-xl border border-indigo-500/30 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-400"
            />
            <button
              type="submit"
              disabled={discordCmdLoading || !discordCmd.trim()}
              className="flex items-center gap-1 rounded-xl bg-[#5865F2] hover:bg-[#4752c4] px-3 py-2 text-[11px] font-bold text-white transition disabled:opacity-50"
            >
              {discordCmdLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'تنفيذ'}
            </button>
          </form>

          {callStatus === 'connected' && (
            <form onSubmit={sendLiveText} className="flex gap-2 pt-2 border-t border-slate-800">
              <input
                type="text"
                value={textDraft}
                onChange={(e) => setTextDraft(e.target.value)}
                placeholder="اكتب لتيرو أثناء المكالمة..."
                className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
              />
              <button
                type="submit"
                disabled={!textDraft.trim()}
                className="rounded-xl bg-indigo-600 hover:bg-indigo-500 px-3.5 py-2 text-xs font-bold text-white transition disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          )}
        </div>

        {/* Stream Coach Solutions */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 flex flex-col max-h-56">
          <div className="flex items-center justify-between gap-2 mb-2">
            <p className="text-xs font-semibold text-cyan-300">حلول الستريم المباشرة</p>
            <button
              onClick={() => void handleSendReportToDiscord()}
              disabled={reportSending || (streamTips.length === 0 && !liveSubtitle)}
              className="rounded-lg bg-[#5865F2] hover:bg-[#4752c4] px-2.5 py-1 text-[11px] font-semibold text-white transition disabled:opacity-40"
            >
              {reportSending ? 'جاري الإرسال...' : 'أرسل لديسكورد'}
            </button>
          </div>
          <div className="flex-1 overflow-y-auto space-y-2 pr-1">
            {streamTips.length === 0 ? (
              <p className="text-xs text-slate-500">
                شارك شاشتك أو الكاميرا ليقترح تيرو حلولاً للإضاءة والكاميرا والستريم، ثم أرسلها لخاص ديسكورد بضغطة واحدة.
              </p>
            ) : (
              streamTips.map((tip, idx) => (
                <div key={idx} className="rounded-xl bg-cyan-950/35 border border-cyan-500/20 px-3 py-2 text-xs text-cyan-100 leading-relaxed">
                  {tip}
                </div>
              ))
            )}
          </div>
        </div>

        {/* Live Transcript */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 flex flex-col max-h-56">
          <p className="text-xs font-semibold text-slate-200 mb-2">نص الحوار المباشر</p>
          <div className="flex-1 overflow-y-auto space-y-2 pr-1">
            {transcripts.length === 0 ? (
              <p className="text-xs text-slate-500">سيظهر هنا ما تقوله وردود تيرو أثناء المكالمة.</p>
            ) : (
              transcripts.map((item) => (
                <div
                  key={item.id}
                  className={`rounded-xl px-3 py-2 text-xs leading-relaxed ${
                    item.role === 'tiro'
                      ? 'bg-indigo-950/50 border border-indigo-500/20 text-indigo-100'
                      : 'bg-slate-800/70 text-slate-200'
                  }`}
                >
                  <span className="font-bold ml-1">{item.role === 'tiro' ? 'تيرو:' : `${displayName}:`}</span>
                  {item.text}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
