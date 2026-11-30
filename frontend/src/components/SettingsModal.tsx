import React, { useState, useEffect } from 'react';
import { X, Key, Shield, RefreshCw, CheckCircle2, Server, Database } from 'lucide-react';
import { api } from '../api';
import type { DeviceAudit } from '../types';
import { useUiFeedback } from './UiFeedback';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  apiKey: string;
  onSaveApiKey: (key: string) => void;
  audit: DeviceAudit | null;
  onRefreshData: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  apiKey,
  onSaveApiKey,
  audit,
  onRefreshData,
}) => {
  const [keyInput, setKeyInput] = useState(apiKey);
  const [savedNotice, setSavedNotice] = useState(false);
  const [resettingZone, setResettingZone] = useState(false);
  const { toast } = useUiFeedback();

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSave = () => {
    onSaveApiKey(keyInput.trim());
    setSavedNotice(true);
    toast({ title: 'API Key Saved', message: 'Gemini AI settings updated locally.', variant: 'success' });
    setTimeout(() => setSavedNotice(false), 2500);
  };

  const handleResetDecoys = async () => {
    setResettingZone(true);
    try {
      await api.resetProtectedZone();
      onRefreshData();
      toast({
        title: 'Sandbox Restored',
        message: 'Protection sandbox decoy files have been reset to clean condition.',
        variant: 'success',
      });
    } catch (e: any) {
      toast({ title: 'Reset Failed', message: e.message || 'Could not reset sandbox files.', variant: 'error' });
    } finally {
      setResettingZone(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="bg-[#121927] rounded-2xl w-full max-w-lg border border-white/10 shadow-2xl overflow-hidden space-y-5 p-6 animate-scale-in"
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-white">
                Settings &amp; Protection Updates
              </h3>
              <p className="text-xs text-slate-400">
                SentinelGrid Defense • Engine v4.8
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Gemini API Key Configuration */}
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Key className="w-4 h-4 text-emerald-400" />
            <h4 className="text-xs font-semibold text-white">Google Gemini API Key (Optional)</h4>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Powers the AI Security Assistant &amp; Background Co-Pilot with live Gemini reasoning. If left blank, the built-in offline assistant works automatically.
          </p>

          <div className="flex items-center gap-2 pt-1">
            <input
              type="password"
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              placeholder="Paste your Gemini API key here (saved locally)..."
              className="flex-1 bg-[#0B101A] border border-white/10 rounded-xl px-3.5 py-2 text-xs text-slate-200 focus:outline-none focus:border-emerald-500/50"
            />
            <button
              type="button"
              onClick={handleSave}
              className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs transition-colors shrink-0"
            >
              {savedNotice ? 'Saved!' : 'Save Key'}
            </button>
          </div>
          {savedNotice && (
            <p className="text-[11px] text-emerald-400 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" /> Key saved successfully in local settings.
            </p>
          )}
        </div>

        {/* Protection Engine & Database Status */}
        <div className="p-4 rounded-xl bg-[#0B101A] border border-white/[0.07] space-y-2.5 text-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-slate-300">
              <Database className="w-4 h-4 text-emerald-400" />
              <span>Virus Signature Database</span>
            </div>
            <span className="text-emerald-400 font-medium">Up to Date (v4.8)</span>
          </div>

          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-slate-300">
              <Server className="w-4 h-4 text-cyan-400" />
              <span>Protected Device</span>
            </div>
            <span className="text-white font-medium">
              {audit?.system?.hostname || 'This PC'} ({audit?.system?.os_name || audit?.system?.os_release || 'Windows'})
            </span>
          </div>
        </div>

        {/* Presentation Sandbox Reset */}
        <div className="pt-2 border-t border-white/[0.08] flex items-center justify-between gap-3">
          <div>
            <div className="text-xs font-semibold text-white">Reset Test Sandbox</div>
            <div className="text-[11px] text-slate-400">Restore clean decoy files after running protection demos</div>
          </div>
          <button
            type="button"
            onClick={handleResetDecoys}
            disabled={resettingZone}
            className="px-3 py-1.5 rounded-lg bg-[#182232] hover:bg-[#222E42] text-slate-200 border border-white/10 text-xs font-medium flex items-center gap-1.5 transition-colors disabled:opacity-50 shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${resettingZone ? 'animate-spin' : ''}`} />
            <span>Reset Files</span>
          </button>
        </div>

        {/* Close Button */}
        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
