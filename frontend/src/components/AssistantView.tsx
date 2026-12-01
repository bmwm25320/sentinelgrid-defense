import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Send,
  Mic,
  MicOff,
  CheckCircle2,
  Plus,
  Trash2,
  Brain,
  CalendarCheck,
  Shield,
  Clock,
  Play,
  Volume2,
  VolumeX,
  Key,
  Save,
  Lock,
  Sparkles,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { api } from '../api';
import { SectionTabs } from './SectionTabs';
import { JarvisLedSphere } from './JarvisOrb';
import type {
  DeviceAudit,
  AlertItem,
  JarvisState,
  JarvisTaskOption,
  JarvisDailyTask,
  JarvisRoutine,
  JarvisSecondBrain,
  JarvisBrainNote,
} from '../types';

const formatErrorMessage = (err: unknown, fallback: string): string =>
  err instanceof Error && err.message ? err.message : fallback;

interface AssistantViewProps {
  audit: DeviceAudit | null;
  alerts: AlertItem[];
  apiKey: string;
  onUpdateApiKey: (key: string) => void;
  onNavigateTab: (tab: string) => void;
  onTriggerScan?: () => void;
  onStartQuickScan?: () => void | Promise<void>;
}

interface ChatEntry {
  id: string;
  sender: 'user' | 'jarvis';
  text: string;
  mode?: string;
  timestamp: string;
  options?: JarvisTaskOption[];
  executionSummary?: string;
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

export const AssistantView: React.FC<AssistantViewProps> = ({
  audit,
  alerts,
  apiKey,
  onUpdateApiKey,
  onNavigateTab,
}) => {
  const [subTab, setSubTab] = useState<'chat' | 'tasks' | 'brain' | 'settings'>('chat');
  const [jarvisState, setJarvisState] = useState<JarvisState | null>(null);
  const [tasks, setTasks] = useState<JarvisDailyTask[]>([]);
  const [routines, setRoutines] = useState<JarvisRoutine[]>([]);
  const [brain, setBrain] = useState<JarvisSecondBrain | null>(null);
  const [selectedNote, setSelectedNote] = useState<JarvisBrainNote | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [newNotePath, setNewNotePath] = useState('_context/daily_notes.md');
  const [creatingNote, setCreatingNote] = useState(false);

  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskDue, setNewTaskDue] = useState('Today');
  const [newTaskPriority, setNewTaskPriority] = useState<'HIGH' | 'MEDIUM' | 'LOW'>('MEDIUM');
  const [newTaskCategory, setNewTaskCategory] = useState<'daily' | 'security' | 'work'>('daily');

  const [prompt, setPrompt] = useState('');
  const [orbMode, setOrbMode] = useState<'idle' | 'listen' | 'think' | 'talk'>('idle');
  const [voiceReplyEnabled, setVoiceReplyEnabled] = useState(true);
  const [executingOptId, setExecutingOptId] = useState<string | null>(null);
  const [runningRoutineId, setRunningRoutineId] = useState<string | null>(null);
  const [keyInput, setKeyInput] = useState(apiKey);
  const [banner, setBanner] = useState<{ tone: 'success' | 'error' | 'info' | 'warning'; text: string } | null>(null);

  const [messages, setMessages] = useState<ChatEntry[]>([
    {
      id: 'jarvis-welcome',
      sender: 'jarvis',
      mode: 'hybrid',
      text: `Good day. I am J.A.R.V.I.S., integrated from EricTechPro/jarvis with SentinelGrid Defense. I manage your daily tasks, Second Brain notes, and morning briefings while actively guarding ${audit?.system?.hostname || 'this workstation'} (${alerts.length} threat alerts tracked).`,
      timestamp: new Date().toLocaleTimeString(),
      options: [
        {
          id: 'init-brief',
          title: 'Run Morning Briefing (Tasks + Security)',
          description: 'Review pending daily tasks, leftover bloat, and endpoint security health.',
          impact: 'DAILY',
          action_type: 'daily_briefing',
          params: {},
        },
        {
          id: 'init-leftover',
          title: 'Sweep Uninstalled App Leftovers',
          description: 'Detect orphan background processes and cache folders freeing RAM.',
          impact: 'FAST',
          action_type: 'leftover_scan',
          params: {},
        },
        {
          id: 'init-scan',
          title: 'Run Smart Malware Scan',
          description: 'Scan running memory, Downloads, and signatures for active threats.',
          impact: 'DEEP',
          action_type: 'quick_scan',
          params: {},
        },
      ],
    },
  ]);

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const loadWorkspaceData = useCallback(async () => {
    try {
      const [st, tk, rt, br] = await Promise.all([
        api.getJarvisState(),
        api.getJarvisTasks(),
        api.getJarvisRoutines(),
        api.getJarvisSecondBrain(),
      ]);
      setJarvisState(st);
      setTasks(tk.tasks);
      setRoutines(rt.routines);
      setBrain(br);
      if (!selectedNote && br.notes.length > 0) {
        setSelectedNote(br.notes[0]);
        setNoteDraft(br.notes[0].content);
      }
    } catch (err) {
      setBanner({ tone: 'error', text: formatErrorMessage(err, 'Failed to load JARVIS workspace data.') });
    }
  }, [selectedNote]);

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const speak = useCallback(
    (text: string) => {
      if (!voiceReplyEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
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
    [voiceReplyEnabled]
  );

  const handleSend = useCallback(
    async (customText?: string) => {
      const text = (customText ?? prompt).trim();
      if (!text || orbMode === 'think') return;

      setMessages((prev) => [
        ...prev,
        {
          id: `u-${Date.now()}`,
          sender: 'user',
          text,
          timestamp: new Date().toLocaleTimeString(),
        },
      ]);
      setPrompt('');
      setOrbMode('think');
      setBanner(null);

      try {
        const res = await api.chatWithJarvis(
          text,
          apiKey,
          jarvisState?.last_external_app || jarvisState?.current_app || null
        );
        setMessages((prev) => [
          ...prev,
          {
            id: `j-${Date.now()}`,
            sender: 'jarvis',
            mode: res.mode,
            text: res.reply,
            options: res.options,
            timestamp: res.planned_at || new Date().toLocaleTimeString(),
          },
        ]);
        void loadWorkspaceData();
        if (voiceReplyEnabled) {
          speak(res.reply);
        } else {
          setOrbMode('idle');
        }
      } catch (err) {
        setBanner({ tone: 'error', text: formatErrorMessage(err, 'JARVIS request failed.') });
        setOrbMode('idle');
      }
    },
    [prompt, orbMode, apiKey, jarvisState, loadWorkspaceData, voiceReplyEnabled, speak]
  );

  const handleExecuteOption = async (opt: JarvisTaskOption) => {
    setExecutingOptId(opt.id);
    setBanner(null);
    try {
      const res = await api.executeJarvisOption(opt.id, opt.action_type, opt.params || {});
      setMessages((prev) => [
        ...prev,
        {
          id: `exec-${Date.now()}`,
          sender: 'jarvis',
          mode: 'execution',
          text: res.summary,
          executionSummary: res.action_type,
          timestamp: new Date().toLocaleTimeString(),
        },
      ]);
      void loadWorkspaceData();
      if (voiceReplyEnabled) speak(res.summary);
      if (res.navigate_to && res.navigate_to !== 'assistant') {
        onNavigateTab(res.navigate_to);
      }
    } catch (err) {
      setBanner({ tone: 'error', text: formatErrorMessage(err, 'Could not execute action.') });
    } finally {
      setExecutingOptId(null);
    }
  };

  const handleVoiceDictate = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Rec) {
      setBanner({ tone: 'warning', text: 'Speech recognition is not supported by this WebView. Type your message instead.' });
      return;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    const rec = new Rec();
    rec.continuous = false;
    rec.interimResults = true;
    rec.lang = 'en-US';
    let finalTxt = '';
    rec.onresult = (ev) => {
      let interim = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const piece = ev.results[i][0].transcript;
        if (ev.results[i].isFinal) finalTxt += piece;
        else interim += piece;
      }
      setPrompt((finalTxt || interim).trim());
    };
    rec.onerror = () => setOrbMode('idle');
    rec.onend = () => {
      setOrbMode('idle');
      if (finalTxt.trim()) {
        void handleSend(finalTxt.trim());
      }
    };
    setOrbMode('listen');
    rec.start();
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    try {
      await api.addJarvisTask({
        title: newTaskTitle.trim(),
        due: newTaskDue.trim() || 'Today',
        priority: newTaskPriority,
        category: newTaskCategory,
      });
      setNewTaskTitle('');
      setBanner({ tone: 'success', text: 'Daily task added to JARVIS schedule.' });
      await loadWorkspaceData();
    } catch (err) {
      setBanner({ tone: 'error', text: formatErrorMessage(err, 'Failed to create task.') });
    }
  };

  const handleToggleTask = async (id: string) => {
    try {
      await api.toggleJarvisTask(id);
      await loadWorkspaceData();
    } catch (err) {
      setBanner({ tone: 'error', text: formatErrorMessage(err, 'Failed to toggle task.') });
    }
  };

  const handleDeleteTask = async (id: string) => {
    try {
      await api.deleteJarvisTask(id);
      await loadWorkspaceData();
    } catch (err) {
      setBanner({ tone: 'error', text: formatErrorMessage(err, 'Failed to delete task.') });
    }
  };

  const handleRunRoutine = async (r: JarvisRoutine) => {
    setRunningRoutineId(r.id);
    setBanner(null);
    try {
      const res = await api.runJarvisRoutine(r.id);
      setBanner({ tone: 'success', text: `${r.title}: ${res.result.summary}` });
      await loadWorkspaceData();
    } catch (err) {
      setBanner({ tone: 'error', text: formatErrorMessage(err, 'Routine failed.') });
    } finally {
      setRunningRoutineId(null);
    }
  };

  const handleToggleRoutine = async (r: JarvisRoutine) => {
    try {
      await api.toggleJarvisRoutine(r.id);
      await loadWorkspaceData();
    } catch (err) {
      setBanner({ tone: 'error', text: formatErrorMessage(err, 'Could not update routine.') });
    }
  };

  const handleSaveNote = async () => {
    const pathToSave = creatingNote ? newNotePath.trim() : selectedNote?.path;
    if (!pathToSave) return;
    setBanner(null);
    try {
      await api.saveJarvisBrainNote(pathToSave, noteDraft, false);
      setCreatingNote(false);
      setBanner({ tone: 'success', text: `Saved note '${pathToSave}' into Second Brain.` });
      await loadWorkspaceData();
    } catch (err) {
      setBanner({ tone: 'error', text: formatErrorMessage(err, 'Blocked or invalid Second Brain path.') });
    }
  };

  const handleUpdateSettings = async (patch: Parameters<typeof api.updateJarvisSettings>[0]) => {
    try {
      await api.updateJarvisSettings(patch);
      await loadWorkspaceData();
      setBanner({ tone: 'success', text: 'JARVIS voice & worker configuration updated.' });
    } catch (err) {
      setBanner({ tone: 'error', text: formatErrorMessage(err, 'Could not update JARVIS settings.') });
    }
  };

  const pendingTasks = tasks.filter((t) => !t.completed).length;

  return (
    <div className="space-y-5">
      {/* Unified JARVIS Hero Header */}
      <div className="rounded-2xl bg-gradient-to-br from-slate-900 via-cyan-950/25 to-slate-900 border border-cyan-500/25 p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="p-2 rounded-2xl bg-slate-950/90 border border-cyan-500/30 shadow-inner">
            <JarvisLedSphere mode={orbMode} size={62} />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-black tracking-tight text-white">J.A.R.V.I.S. AI Assistant</h2>
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                Personal Tasks + Antivirus Worker
              </span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                EricTechPro/jarvis · AGPL-3.0
              </span>
            </div>
            <p className="text-xs text-slate-300 mt-1">
              Talk, track daily to-dos &amp; routines, organize your Second Brain notes, and orchestrate live antivirus sweeps from one assistant. Shortcut: <code className="text-cyan-300">Ctrl+Shift+J</code>
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5 shrink-0">
          <div className="px-3 py-2 rounded-xl bg-slate-950/70 border border-slate-800 text-center">
            <p className="text-[10px] uppercase tracking-wider text-slate-400">Daily Tasks</p>
            <p className="text-lg font-black text-cyan-300">{pendingTasks}</p>
          </div>
          <div className="px-3 py-2 rounded-xl bg-slate-950/70 border border-slate-800 text-center">
            <p className="text-[10px] uppercase tracking-wider text-slate-400">Brain Notes</p>
            <p className="text-lg font-black text-purple-300">{brain?.notes_count ?? 0}</p>
          </div>
          <div className="px-3 py-2 rounded-xl bg-slate-950/70 border border-slate-800 text-center">
            <p className="text-[10px] uppercase tracking-wider text-slate-400">Voice Mode</p>
            <p className="text-sm font-black text-emerald-300 uppercase mt-1">{jarvisState?.voice_mode || 'classic'}</p>
          </div>
        </div>
      </div>

      <SectionTabs
        activeTab={subTab}
        onChange={(id) => setSubTab(id as typeof subTab)}
        tabs={[
          { id: 'chat', label: 'Talk & Command', icon: Sparkles, badge: 'Live/Classic', badgeTone: 'cyan' },
          { id: 'tasks', label: 'Daily Tasks & Routines', icon: CalendarCheck, badge: pendingTasks > 0 ? String(pendingTasks) : undefined, badgeTone: 'emerald' },
          { id: 'brain', label: 'Second Brain Memory', icon: Brain, badge: brain ? String(brain.notes_count) : undefined, badgeTone: 'slate' },
          { id: 'settings', label: 'Voice & Worker Settings', icon: Volume2 },
        ]}
      />

      {banner && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            banner.tone === 'success'
              ? 'bg-emerald-950/60 border-emerald-500/35 text-emerald-200'
              : banner.tone === 'error'
                ? 'bg-rose-950/60 border-rose-500/35 text-rose-200'
                : banner.tone === 'warning'
                  ? 'bg-amber-950/60 border-amber-500/35 text-amber-200'
                  : 'bg-cyan-950/60 border-cyan-500/35 text-cyan-200'
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-slate-400 hover:text-white px-2 py-0.5 rounded bg-slate-900/60"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* TAB 1: TALK & COMMAND */}
      {subTab === 'chat' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <div className="xl:col-span-8 rounded-2xl bg-slate-900/75 border border-slate-800 flex flex-col h-[560px] overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between bg-slate-900/90">
              <div className="flex items-center gap-2 text-xs text-slate-300">
                <Sparkles className="w-4 h-4 text-cyan-400" />
                <span>Unified Command Channel</span>
              </div>
              <button
                onClick={() => {
                  const next = !voiceReplyEnabled;
                  setVoiceReplyEnabled(next);
                  if (!next && typeof window !== 'undefined' && 'speechSynthesis' in window) {
                    window.speechSynthesis.cancel();
                    setOrbMode('idle');
                  }
                }}
                className="flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
              >
                {voiceReplyEnabled ? <Volume2 className="w-3.5 h-3.5 text-cyan-400" /> : <VolumeX className="w-3.5 h-3.5 text-slate-400" />}
                <span>{voiceReplyEnabled ? 'Voice On' : 'Muted'}</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex flex-col ${m.sender === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                      m.sender === 'user'
                        ? 'bg-cyan-600/25 border border-cyan-500/40 text-cyan-50'
                        : 'bg-slate-950/90 border border-slate-800 text-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-1 text-[10px] uppercase tracking-wider font-bold text-slate-400">
                      <span>{m.sender === 'user' ? 'You' : 'J.A.R.V.I.S'}</span>
                      {m.mode && (
                        <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300">{m.mode}</span>
                      )}
                      <span>· {m.timestamp}</span>
                    </div>
                    <p className="whitespace-pre-wrap">{m.text}</p>
                  </div>

                  {m.options && m.options.length > 0 && (
                    <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2 w-full max-w-[88%]">
                      {m.options.map((opt) => (
                        <button
                          key={opt.id}
                          disabled={executingOptId === opt.id}
                          onClick={() => handleExecuteOption(opt)}
                          className="text-left p-3 rounded-xl bg-slate-950/80 hover:bg-slate-800/90 border border-slate-800 hover:border-cyan-500/40 transition-all flex items-start justify-between gap-2"
                        >
                          <div>
                            <p className="text-xs font-bold text-slate-100">{opt.title}</p>
                            <p className="text-[11px] text-slate-400 mt-0.5">{opt.description}</p>
                          </div>
                          <span className="text-[10px] px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 font-semibold shrink-0">
                            {executingOptId === opt.id ? 'Running...' : opt.impact}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSend();
              }}
              className="p-3.5 border-t border-slate-800 bg-slate-900/90 flex items-center gap-2"
            >
              <button
                type="button"
                onClick={handleVoiceDictate}
                title="Speak to JARVIS"
                className={`p-2.5 rounded-xl border transition-all ${
                  orbMode === 'listen'
                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300 animate-pulse'
                    : 'bg-slate-800 border-slate-700 text-slate-300 hover:text-cyan-300'
                }`}
              >
                {orbMode === 'listen' ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
              <input
                type="text"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Try: 'Remind me to pay electricity bill' or 'Sweep uninstalled leftovers & scan'"
                className="flex-1 px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500/60"
              />
              <button
                type="submit"
                disabled={!prompt.trim() || orbMode === 'think'}
                className="px-4 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 text-white text-sm font-semibold flex items-center gap-1.5"
              >
                {orbMode === 'think' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                <span>Send</span>
              </button>
            </form>
          </div>

          {/* Right Rail: Dual Quick Actions */}
          <div className="xl:col-span-4 space-y-4">
            <div className="rounded-2xl bg-slate-900/75 border border-slate-800 p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-cyan-300">
                <CalendarCheck className="w-4 h-4" />
                <span>Personal Daily Prompts</span>
              </div>
              {[
                'Give me my daily briefing',
                'Remind me to back up project files tonight',
                'Remember my preferred browser is Chrome',
                'Open Notepad',
              ].map((sample) => (
                <button
                  key={sample}
                  onClick={() => void handleSend(sample)}
                  className="w-full text-left px-3 py-2 rounded-xl bg-slate-950/70 hover:bg-slate-800 border border-slate-800 text-xs text-slate-300 transition-colors"
                >
                  “{sample}”
                </button>
              ))}
            </div>

            <div className="rounded-2xl bg-slate-900/75 border border-slate-800 p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-300">
                <Shield className="w-4 h-4" />
                <span>Antivirus Worker Prompts</span>
              </div>
              {[
                'Scan uninstalled app leftovers and boost RAM',
                'Verify running app Authenticode signatures',
                'Test HoneyToken ransomware decoy traps',
                'Run Smart Malware Scan and privacy audit',
              ].map((sample) => (
                <button
                  key={sample}
                  onClick={() => void handleSend(sample)}
                  className="w-full text-left px-3 py-2 rounded-xl bg-slate-950/70 hover:bg-slate-800 border border-slate-800 text-xs text-slate-300 transition-colors"
                >
                  “{sample}”
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: DAILY TASKS & ROUTINES */}
      {subTab === 'tasks' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Tasks Column */}
          <div className="lg:col-span-7 rounded-2xl bg-slate-900/75 border border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <CalendarCheck className="w-4 h-4 text-cyan-400" />
                  Daily Tasks &amp; Reminders
                </h3>
                <p className="text-xs text-slate-400">Personal productivity tasks &amp; scheduled security reminders managed by JARVIS.</p>
              </div>
              <button
                onClick={loadWorkspaceData}
                className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                title="Refresh tasks"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>

            <form onSubmit={handleAddTask} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                type="text"
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                placeholder="New daily task or reminder..."
                className="sm:col-span-6 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500"
              />
              <input
                type="text"
                value={newTaskDue}
                onChange={(e) => setNewTaskDue(e.target.value)}
                placeholder="Due (e.g. Today 5pm)"
                className="sm:col-span-2 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
              />
              <select
                value={newTaskPriority}
                onChange={(e) => setNewTaskPriority(e.target.value as 'HIGH' | 'MEDIUM' | 'LOW')}
                className="sm:col-span-2 px-2 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200"
              >
                <option value="HIGH">HIGH</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="LOW">LOW</option>
              </select>
              <button
                type="submit"
                className="sm:col-span-2 px-3 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold flex items-center justify-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </form>

            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-400">Category:</span>
              {(['daily', 'work', 'security'] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setNewTaskCategory(c)}
                  className={`px-2.5 py-1 rounded-lg capitalize border ${
                    newTaskCategory === c
                      ? 'bg-cyan-500/20 border-cyan-500/40 text-cyan-300 font-semibold'
                      : 'bg-slate-950 border-slate-800 text-slate-400'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>

            <div className="space-y-2 max-h-[380px] overflow-y-auto">
              {tasks.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">No tasks yet. Add one above or tell JARVIS in chat.</p>
              ) : (
                tasks.map((t) => (
                  <div
                    key={t.id}
                    className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${
                      t.completed
                        ? 'bg-slate-950/40 border-slate-800/60 opacity-60'
                        : 'bg-slate-950/80 border-slate-800'
                    }`}
                  >
                    <button
                      onClick={() => handleToggleTask(t.id)}
                      className="flex items-start gap-2.5 text-left flex-1"
                    >
                      <CheckCircle2
                        className={`w-4 h-4 mt-0.5 shrink-0 ${
                          t.completed ? 'text-emerald-400' : 'text-slate-600 hover:text-cyan-400'
                        }`}
                      />
                      <div>
                        <p className={`text-xs font-semibold ${t.completed ? 'line-through text-slate-400' : 'text-slate-100'}`}>
                          {t.title}
                        </p>
                        <div className="flex items-center gap-2 mt-1 text-[10px] text-slate-400">
                          <span className="px-1.5 py-0.5 rounded bg-slate-800 uppercase">{t.category}</span>
                          <span>Due: {t.due}</span>
                          <span className="text-cyan-300">{t.priority}</span>
                        </div>
                      </div>
                    </button>
                    <button
                      onClick={() => handleDeleteTask(t.id)}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10"
                      title="Delete task"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Routines Column */}
          <div className="lg:col-span-5 rounded-2xl bg-slate-900/75 border border-slate-800 p-5 space-y-4">
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Clock className="w-4 h-4 text-emerald-400" />
                Automated Daily &amp; AV Routines
              </h3>
              <p className="text-xs text-slate-400">Modeled after JARVIS scheduled jobs: run on demand or keep armed.</p>
            </div>

            <div className="space-y-3">
              {routines.map((r) => (
                <div key={r.id} className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-white">{r.title}</p>
                      <p className="text-[11px] text-cyan-300 mt-0.5">{r.schedule}</p>
                    </div>
                    <button
                      onClick={() => handleToggleRoutine(r)}
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                        r.enabled
                          ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                          : 'bg-slate-800 border-slate-700 text-slate-400'
                      }`}
                    >
                      {r.enabled ? 'ARMED' : 'PAUSED'}
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-400">{r.description}</p>
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[10px] text-slate-500">
                      {r.last_run ? `Last run: ${r.last_run} (${r.runs}x)` : 'Not run yet'}
                    </span>
                    <button
                      disabled={runningRoutineId === r.id}
                      onClick={() => handleRunRoutine(r)}
                      className="px-3 py-1 rounded-lg bg-cyan-600/80 hover:bg-cyan-500 text-white text-[11px] font-semibold flex items-center gap-1"
                    >
                      {runningRoutineId === r.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Play className="w-3 h-3" />}
                      <span>Run Now</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: SECOND BRAIN MEMORY */}
      {subTab === 'brain' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 rounded-2xl bg-slate-900/75 border border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <Brain className="w-4 h-4 text-purple-400" />
                <span>Second Brain Vault</span>
              </div>
              <button
                onClick={() => {
                  setCreatingNote(true);
                  setSelectedNote(null);
                  setNewNotePath('_context/note_' + new Date().toISOString().slice(0, 10) + '.md');
                  setNoteDraft('# Daily Notes\n\n- ');
                }}
                className="px-2.5 py-1 rounded-lg bg-purple-600/80 hover:bg-purple-500 text-white text-xs font-semibold flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> New Note
              </button>
            </div>
            <p className="text-[11px] text-slate-400">
              Markdown memory folders (`_context/`, `_research/`, `projects/`, plus read-only `_raw/` evidence).
            </p>
            <div className="space-y-1.5 max-h-[380px] overflow-y-auto">
              {(brain?.notes || []).map((n) => (
                <button
                  key={n.path}
                  onClick={() => {
                    setCreatingNote(false);
                    setSelectedNote(n);
                    setNoteDraft(n.content);
                  }}
                  className={`w-full text-left p-2.5 rounded-xl border transition-all ${
                    !creatingNote && selectedNote?.path === n.path
                      ? 'bg-purple-500/15 border-purple-500/40 text-white'
                      : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold truncate">{n.path}</span>
                    {n.readonly && <Lock className="w-3 h-3 text-amber-400 shrink-0" />}
                  </div>
                  <p className="text-[10px] text-slate-500 mt-0.5">Updated {n.updated_at} · {n.size_bytes} B</p>
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-8 rounded-2xl bg-slate-900/75 border border-slate-800 p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {creatingNote ? (
                <input
                  type="text"
                  value={newNotePath}
                  onChange={(e) => setNewNotePath(e.target.value)}
                  className="flex-1 px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-cyan-300"
                />
              ) : (
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono text-purple-300">{selectedNote?.path || 'Select a note'}</span>
                  {selectedNote?.readonly && (
                    <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                      Read-Only (_raw guard)
                    </span>
                  )}
                </div>
              )}
              <button
                onClick={handleSaveNote}
                disabled={Boolean(!creatingNote && selectedNote?.readonly)}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" /> Save Note
              </button>
            </div>
            <textarea
              value={noteDraft}
              readOnly={Boolean(!creatingNote && selectedNote?.readonly)}
              onChange={(e) => setNoteDraft(e.target.value)}
              rows={15}
              className="w-full p-3.5 rounded-xl bg-slate-950 border border-slate-800 text-xs font-mono text-slate-200 focus:outline-none focus:border-purple-500/50 resize-none"
            />
          </div>
        </div>
      )}

      {/* TAB 4: VOICE & WORKER SETTINGS */}
      {subTab === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="rounded-2xl bg-slate-900/75 border border-slate-800 p-5 space-y-4">
            <h3 className="text-base font-bold text-white">Voice &amp; Floating Orb Behavior</h3>

            <div className="space-y-2">
              <p className="text-xs text-slate-400">Voice Mode (from EricTechPro/jarvis `voicemode.mjs`)</p>
              <div className="grid grid-cols-2 gap-2">
                {(['classic', 'live'] as const).map((m) => (
                  <button
                    key={m}
                    onClick={() => handleUpdateSettings({ voice_mode: m })}
                    className={`p-3 rounded-xl border text-left ${
                      (jarvisState?.voice_mode || 'classic') === m
                        ? 'bg-cyan-500/15 border-cyan-500/45 text-cyan-200'
                        : 'bg-slate-950 border-slate-800 text-slate-400'
                    }`}
                  >
                    <p className="text-xs font-bold uppercase">{m}</p>
                    <p className="text-[11px] opacity-80 mt-0.5">
                      {m === 'classic'
                        ? 'On-device speech-to-text + JARVIS reply + spoken TTS'
                        : 'Gemini Live audio config + low-latency conversational voice'}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs text-slate-400">Voice Persona</p>
              <div className="flex flex-wrap gap-2">
                {(jarvisState?.voice_presets || []).map((v) => (
                  <button
                    key={v.id}
                    onClick={() => handleUpdateSettings({ live_voice: v.id })}
                    className={`px-3 py-1.5 rounded-lg text-xs border ${
                      jarvisState?.live_voice === v.id
                        ? 'bg-cyan-500/20 border-cyan-500/45 text-cyan-200 font-semibold'
                        : 'bg-slate-950 border-slate-800 text-slate-400'
                    }`}
                  >
                    {v.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-800">
              <div>
                <p className="text-xs font-semibold text-white">Floating JARVIS Orb Overlay</p>
                <p className="text-[11px] text-slate-400">Show the glowing bottom-right orb across all tabs (`Ctrl+Shift+J`).</p>
              </div>
              <button
                onClick={() => handleUpdateSettings({ orb_enabled: !(jarvisState?.orb_enabled ?? true) })}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold ${
                  (jarvisState?.orb_enabled ?? true)
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'bg-slate-800 text-slate-400 border border-slate-700'
                }`}
              >
                {(jarvisState?.orb_enabled ?? true) ? 'Enabled' : 'Hidden'}
              </button>
            </div>
          </div>

          <div className="rounded-2xl bg-slate-900/75 border border-slate-800 p-5 space-y-4">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Key className="w-4 h-4 text-cyan-400" />
              Gemini AI Brain Key &amp; Source Attribution
            </h3>
            <p className="text-xs text-slate-400">
              JARVIS works offline via deterministic task + antivirus rules, and automatically upgrades to Gemini conversational reasoning when your AI Studio API key is saved.
            </p>
            <div className="flex gap-2">
              <input
                type="password"
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                placeholder="Paste Gemini API key (optional)..."
                className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
              />
              <button
                onClick={() => {
                  onUpdateApiKey(keyInput.trim());
                  setBanner({ tone: 'success', text: 'API key saved locally for JARVIS.' });
                }}
                className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold"
              >
                Save Key
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1 text-xs text-slate-300">
              <p className="font-bold text-cyan-300">Open-Source Integration Notice</p>
              <p className="text-[11px] text-slate-400">
                Includes vendored components and architectural inspiration from{' '}
                <code className="text-slate-200">EricTechPro/jarvis</code> (licensed under AGPL-3.0, stored in{' '}
                <code className="text-slate-200">jarvis/</code> inside this workspace).
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
