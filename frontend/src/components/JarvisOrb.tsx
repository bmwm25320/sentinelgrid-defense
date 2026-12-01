import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Mic,
  MicOff,
  Send,
  X,
  Volume2,
  VolumeX,
  CheckCircle2,
  Loader2,
  Shield,
  CalendarCheck,
  Sparkles,
  Trash2,
  Maximize2,
  Zap,
} from 'lucide-react';
import { api } from '../api';
import type {
  DeviceAudit,
  AlertItem,
  JarvisState,
  JarvisChatResponse,
  JarvisTaskOption,
} from '../types';

const formatErrorMessage = (err: unknown, fallback: string): string =>
  err instanceof Error && err.message ? err.message : fallback;

type OrbMode = 'idle' | 'listen' | 'think' | 'talk';

interface JarvisOrbProps {
  audit: DeviceAudit | null;
  alerts: AlertItem[];
  apiKey: string;
  onNavigateTab: (tab: string) => void;
  onDataUpdated?: () => void;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

// Golden-spiral sphere dots matching EricTechPro/jarvis showcase/jarvis/jarvis.js
const SPHERE_DOTS: Array<[number, number, number]> = Array.from({ length: 240 }, (_, i) => {
  const n = 240;
  const y = 1 - (2 * (i + 0.5)) / n;
  const r = Math.sqrt(Math.max(0, 1 - y * y));
  const a = i * 2.39996;
  return [Math.cos(a) * r, y, Math.sin(a) * r];
});

export const JarvisLedSphere: React.FC<{ mode: OrbMode; size?: number }> = ({
  mode,
  size = 54,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const modeRef = useRef<OrbMode>(mode);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let spin = 0;
    const start = performance.now();

    const render = (now: number) => {
      const m = modeRef.current;
      const t = (now - start) / 1000;
      const w = canvas.width;
      const h = canvas.height;
      const cx = w / 2;
      const cy = h / 2;
      const rad = w * 0.37;

      ctx.clearRect(0, 0, w, h);

      const spinRate = m === 'think' ? 1.8 : m === 'talk' ? 0.9 : m === 'listen' ? 0.65 : 0.34;
      spin += spinRate * 0.016;
      const yaw = spin;
      const pitch = -0.38;
      const cyw = Math.cos(yaw);
      const syw = Math.sin(yaw);
      const cp = Math.cos(pitch);
      const sp = Math.sin(pitch);

      const voiceLevel =
        m === 'talk'
          ? 0.48 + 0.34 * Math.abs(Math.sin(t * 11.3))
          : m === 'listen'
            ? 0.35 + 0.25 * Math.abs(Math.sin(t * 4.5))
            : m === 'think'
              ? 0.28
              : 0.14 + 0.05 * Math.sin(t * 1.4);

      const wavy = m === 'talk' || m === 'listen' ? voiceLevel : 0.14;
      const breath = 1 + 0.02 * Math.sin(t * 1.6);

      // Soft outer cyan core glow
      const glow = ctx.createRadialGradient(cx, cy, rad * 0.1, cx, cy, rad * 1.28);
      glow.addColorStop(0, m === 'listen' ? 'rgba(52, 211, 153, 0.35)' : 'rgba(34, 211, 238, 0.36)');
      glow.addColorStop(1, 'rgba(6, 182, 212, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, rad * 1.28, 0, Math.PI * 2);
      ctx.fill();

      for (const p of SPHERE_DOTS) {
        const band =
          Math.sin(p[1] * 7 - t * (m === 'talk' ? 9 : 3)) * 0.5 +
          Math.sin(Math.atan2(p[2], p[0]) * 5 + t * 4) * 0.5;
        const r = rad * breath * (1 + wavy * 0.16 * band);
        const x = p[0] * cyw + p[2] * syw;
        let z = -p[0] * syw + p[2] * cyw;
        const y = p[1] * cp - z * sp;
        z = p[1] * sp + z * cp;

        if (z < -0.25) continue;
        const alpha = Math.max(0.18, Math.min(1, 0.28 + z * 0.72));
        const px = cx + x * r;
        const py = cy + y * r;
        const dotR = z > 0.55 ? 1.55 : 1.05;

        ctx.fillStyle =
          m === 'listen'
            ? `rgba(110, 231, 183, ${alpha})`
            : m === 'think'
              ? `rgba(167, 139, 250, ${alpha})`
              : `rgba(103, 232, 249, ${alpha})`;
        ctx.beginPath();
        ctx.arc(px, py, dotR, 0, Math.PI * 2);
        ctx.fill();
      }

      // Heart core pulse
      const coreR = Math.max(2.2, rad * (0.17 + voiceLevel * 0.08));
      ctx.fillStyle = m === 'listen' ? '#a7f3d0' : '#cffafe';
      ctx.beginPath();
      ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
      ctx.fill();

      // Thinking orbit arc
      if (m === 'think') {
        const arcA = t * 3.4;
        ctx.strokeStyle = 'rgba(196, 181, 253, 0.85)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(cx, cy, rad + 3, arcA, arcA + 1.1);
        ctx.stroke();
      }

      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <canvas
      ref={canvasRef}
      width={size * 2}
      height={size * 2}
      style={{ width: size, height: size }}
      className="pointer-events-none block"
    />
  );
};

export const JarvisOrb: React.FC<JarvisOrbProps> = ({
  audit,
  alerts,
  apiKey,
  onNavigateTab,
  onDataUpdated,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [jarvisState, setJarvisState] = useState<JarvisState | null>(null);
  const [prompt, setPrompt] = useState('');
  const [orbMode, setOrbMode] = useState<OrbMode>('idle');
  const [speakingEnabled, setSpeakingEnabled] = useState(true);
  const [plan, setPlan] = useState<JarvisChatResponse | null>(null);
  const [executingId, setExecutingId] = useState<string | null>(null);
  const [execResult, setExecResult] = useState<{ status: string; summary: string } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const lastSummonCounterRef = useRef<number>(0);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const refreshState = useCallback(async () => {
    try {
      const st = await api.getJarvisState();
      setJarvisState(st);
      if (st.summon_counter > lastSummonCounterRef.current && lastSummonCounterRef.current > 0) {
        setIsOpen(true);
      }
      lastSummonCounterRef.current = st.summon_counter;
    } catch {
      // Backend still starting or offline
    }
  }, []);

  useEffect(() => {
    refreshState();
    const timer = setInterval(refreshState, 4000);
    return () => clearInterval(timer);
  }, [refreshState]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'j') || (e.ctrlKey && e.altKey)) {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const speakText = useCallback(
    (text: string) => {
      if (!speakingEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text.replace(/[`*_#]/g, ''));
        utter.rate = 1.03;
        utter.onstart = () => setOrbMode('talk');
        utter.onend = () => setOrbMode('idle');
        utter.onerror = () => setOrbMode('idle');
        window.speechSynthesis.speak(utter);
      } catch {
        setOrbMode('idle');
      }
    },
    [speakingEnabled]
  );

  const submitPrompt = useCallback(
    async (textOverride?: string) => {
      const q = (textOverride ?? prompt).trim();
      if (!q || orbMode === 'think') return;
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      setOrbMode('think');
      setErrorMsg(null);
      setExecResult(null);
      try {
        const res = await api.chatWithJarvis(
          q,
          apiKey,
          jarvisState?.last_external_app || jarvisState?.current_app || null
        );
        setPlan(res);
        setPrompt('');
        onDataUpdated?.();
        if (speakingEnabled) {
          speakText(res.reply);
        } else {
          setOrbMode('idle');
        }
      } catch (err) {
        setErrorMsg(formatErrorMessage(err, 'JARVIS could not reach the local backend.'));
        setOrbMode('idle');
      }
    },
    [prompt, orbMode, apiKey, jarvisState, onDataUpdated, speakingEnabled, speakText]
  );

  const handleToggleVoice = () => {
    if (orbMode === 'listen' && recognitionRef.current) {
      recognitionRef.current.stop();
      setOrbMode('idle');
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Rec) {
      setErrorMsg('Browser speech recognition is unavailable here. Type your request below.');
      return;
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel(); // Interruptible voice cut-in!
    }

    const rec = new Rec();
    rec.continuous = false;
    rec.interimResults = true;
    rec.lang = 'en-US';

    let finalTranscript = '';
    rec.onresult = (ev) => {
      let interim = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const chunk = ev.results[i][0].transcript;
        if (ev.results[i].isFinal) {
          finalTranscript += chunk;
        } else {
          interim += chunk;
        }
      }
      setPrompt((finalTranscript || interim).trim());
    };
    rec.onerror = () => setOrbMode('idle');
    rec.onend = () => {
      setOrbMode('idle');
      const spoken = finalTranscript.trim();
      if (spoken) {
        void submitPrompt(spoken);
      }
    };

    recognitionRef.current = rec;
    setErrorMsg(null);
    setOrbMode('listen');
    rec.start();
  };

  const handleExecuteOption = async (opt: JarvisTaskOption) => {
    setExecutingId(opt.id);
    setErrorMsg(null);
    try {
      const res = await api.executeJarvisOption(opt.id, opt.action_type, opt.params || {});
      setExecResult({ status: res.status, summary: res.summary });
      onDataUpdated?.();
      refreshState();
      if (res.navigate_to) {
        onNavigateTab(res.navigate_to);
      }
      if (speakingEnabled && res.summary) {
        speakText(res.summary);
      }
    } catch (err) {
      setErrorMsg(formatErrorMessage(err, 'Failed to execute JARVIS action.'));
    } finally {
      setExecutingId(null);
    }
  };

  if (jarvisState && jarvisState.orb_enabled === false) {
    return null;
  }

  return (
    <div className="fixed bottom-20 right-4 lg:bottom-5 lg:right-5 z-50">
      {!isOpen ? (
        <button
          onClick={() => setIsOpen(true)}
          title="Summon JARVIS AI Assistant & Antivirus Worker (Ctrl+Shift+J)"
          className="group flex items-center gap-2.5 pl-2 pr-4 py-1.5 rounded-full bg-slate-950/90 hover:bg-slate-900 border border-cyan-500/40 shadow-[0_0_25px_rgba(34,211,238,0.22)] backdrop-blur-md transition-all"
        >
          <div className="relative flex items-center justify-center">
            <JarvisLedSphere mode={orbMode} size={40} />
          </div>
          <div className="text-left">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-black tracking-wider text-cyan-300">J.A.R.V.I.S</span>
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            </div>
            <p className="text-[10px] text-slate-400">
              {jarvisState?.pending_tasks_count ?? 0} tasks · Shield {audit?.security_score ?? 94}%
            </p>
          </div>
        </button>
      ) : (
        <div className="w-[360px] sm:w-[410px] max-w-[calc(100vw-2rem)] rounded-2xl bg-slate-950/95 border border-cyan-500/35 shadow-2xl shadow-cyan-950/50 backdrop-blur-xl overflow-hidden flex flex-col">
          {/* HUD Header */}
          <div className="px-4 py-3 bg-gradient-to-r from-slate-900 via-cyan-950/40 to-slate-900 border-b border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <JarvisLedSphere mode={orbMode} size={38} />
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-black tracking-wide text-white">J.A.R.V.I.S</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 font-semibold uppercase">
                    {jarvisState?.voice_mode === 'live' ? 'Gemini Live' : 'Daily + AV'}
                  </span>
                </div>
                <p className="text-[10px] text-slate-400 truncate max-w-[205px]">
                  {jarvisState?.last_external_app?.process_name
                    ? `Watching: ${jarvisState.last_external_app.process_name}`
                    : `${jarvisState?.pending_tasks_count ?? 0} pending tasks · ${alerts.length} threats blocked`}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={() => {
                  const next = !speakingEnabled;
                  setSpeakingEnabled(next);
                  if (!next && typeof window !== 'undefined' && 'speechSynthesis' in window) {
                    window.speechSynthesis.cancel();
                    setOrbMode('idle');
                  }
                }}
                title={speakingEnabled ? 'Mute JARVIS voice' : 'Unmute JARVIS voice'}
                className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-300 hover:bg-slate-800/80 transition-colors"
              >
                {speakingEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>
              <button
                onClick={() => {
                  setIsOpen(false);
                  onNavigateTab('assistant');
                }}
                title="Open Full JARVIS Workspace"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
              <button
                onClick={() => setIsOpen(false)}
                title="Minimize JARVIS Orb"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Quick Chips */}
          <div className="px-3.5 py-2 border-b border-slate-800/80 flex flex-wrap gap-1.5 bg-slate-900/50">
            <button
              onClick={() =>
                handleExecuteOption({
                  id: 'chip-briefing',
                  title: 'Daily Briefing',
                  description: '',
                  impact: 'DAILY',
                  action_type: 'daily_briefing',
                })
              }
              className="text-[11px] px-2.5 py-1 rounded-lg bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300 border border-cyan-500/25 flex items-center gap-1"
            >
              <CalendarCheck className="w-3 h-3" /> Briefing
            </button>
            <button
              onClick={() =>
                handleExecuteOption({
                  id: 'chip-leftover',
                  title: 'Leftover Sweep',
                  description: '',
                  impact: 'FAST',
                  action_type: 'leftover_scan',
                })
              }
              className="text-[11px] px-2.5 py-1 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/25 flex items-center gap-1"
            >
              <Trash2 className="w-3 h-3" /> Leftovers
            </button>
            <button
              onClick={() =>
                handleExecuteOption({
                  id: 'chip-scan',
                  title: 'Smart Scan',
                  description: '',
                  impact: 'DEEP',
                  action_type: 'quick_scan',
                })
              }
              className="text-[11px] px-2.5 py-1 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/25 flex items-center gap-1"
            >
              <Shield className="w-3 h-3" /> Virus Scan
            </button>
            <button
              onClick={() =>
                handleExecuteOption({
                  id: 'chip-boost',
                  title: 'Boost RAM',
                  description: '',
                  impact: 'FAST',
                  action_type: 'boost_ram',
                })
              }
              className="text-[11px] px-2.5 py-1 rounded-lg bg-purple-500/10 hover:bg-purple-500/20 text-purple-300 border border-purple-500/25 flex items-center gap-1"
            >
              <Zap className="w-3 h-3" /> Boost RAM
            </button>
          </div>

          {/* Conversation / Execution Output */}
          <div className="p-3.5 space-y-2.5 max-h-[300px] overflow-y-auto text-xs">
            {errorMsg && (
              <div className="p-2.5 rounded-xl bg-rose-950/60 border border-rose-500/30 text-rose-200">
                {errorMsg}
              </div>
            )}

            {execResult && (
              <div className="p-2.5 rounded-xl bg-emerald-950/50 border border-emerald-500/35 text-emerald-200 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{execResult.summary}</span>
              </div>
            )}

            {plan ? (
              <div className="space-y-2">
                <div className="p-3 rounded-xl bg-slate-900/90 border border-cyan-500/25 text-slate-200 leading-relaxed">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-cyan-400 mb-1">
                    <Sparkles className="w-3 h-3" />
                    JARVIS · {plan.mode}
                  </div>
                  {plan.reply}
                </div>
                {plan.options.map((opt) => (
                  <button
                    key={opt.id}
                    disabled={executingId === opt.id}
                    onClick={() => handleExecuteOption(opt)}
                    className="w-full text-left p-2.5 rounded-xl bg-slate-900/80 hover:bg-slate-800 border border-slate-700/80 hover:border-cyan-500/40 transition-all flex items-center justify-between gap-2"
                  >
                    <div>
                      <p className="font-semibold text-slate-100">{opt.title}</p>
                      <p className="text-[11px] text-slate-400">{opt.description}</p>
                    </div>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 shrink-0">
                      {executingId === opt.id ? 'Running...' : opt.impact}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 text-slate-400 leading-relaxed">
                Ask me anything — add a daily reminder, save a Second Brain note, open an app, sweep uninstalled leftovers, verify signatures, or scan for malware.
              </div>
            )}
          </div>

          {/* Prompt Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitPrompt();
            }}
            className="p-3 border-t border-slate-800 bg-slate-900/70 flex items-center gap-2"
          >
            <button
              type="button"
              onClick={handleToggleVoice}
              title={orbMode === 'listen' ? 'Stop listening' : 'Speak to JARVIS'}
              className={`p-2 rounded-xl border transition-all shrink-0 ${
                orbMode === 'listen'
                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300 animate-pulse'
                  : 'bg-slate-800 border-slate-700 text-slate-300 hover:text-cyan-300 hover:border-cyan-500/40'
              }`}
            >
              {orbMode === 'listen' ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Ask JARVIS or give a command..."
              className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-500/60"
            />
            <button
              type="submit"
              disabled={!prompt.trim() || orbMode === 'think'}
              className="p-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 text-white transition-colors shrink-0"
            >
              {orbMode === 'think' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
