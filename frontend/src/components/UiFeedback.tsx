import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { CheckCircle2, AlertTriangle, Info, XCircle, X } from 'lucide-react';

export type ToastVariant = 'success' | 'info' | 'warning' | 'error';

export interface ToastOptions {
  title?: string;
  message: string;
  variant?: ToastVariant;
  durationMs?: number;
}

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
}

interface ToastRecord extends ToastOptions {
  id: string;
  variant: ToastVariant;
}

interface ConfirmRequest extends ConfirmOptions {
  resolve: (confirmed: boolean) => void;
}

interface UiFeedbackContextValue {
  toast: (opts: ToastOptions | string) => void;
  confirm: (opts: ConfirmOptions) => Promise<boolean>;
}

const UiFeedbackContext = createContext<UiFeedbackContextValue | null>(null);

export const useUiFeedback = (): UiFeedbackContextValue => {
  const ctx = useContext(UiFeedbackContext);
  if (!ctx) {
    return {
      toast: (opts) => {
        const msg = typeof opts === 'string' ? opts : opts.message;
        console.info('[Toast]', msg);
      },
      confirm: async (opts) => window.confirm(opts.message),
    };
  }
  return ctx;
};

const TOAST_STYLES: Record<ToastVariant, { border: string; icon: React.ReactNode }> = {
  success: {
    border: 'border-emerald-500/40 bg-[#0D1A18]/95 text-emerald-100',
    icon: <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />,
  },
  info: {
    border: 'border-cyan-500/40 bg-[#0D1724]/95 text-cyan-100',
    icon: <Info className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />,
  },
  warning: {
    border: 'border-amber-500/40 bg-[#1B160D]/95 text-amber-100',
    icon: <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />,
  },
  error: {
    border: 'border-red-500/40 bg-[#1C0F14]/95 text-red-100',
    icon: <XCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />,
  },
};

export const UiFeedbackProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastRecord[]>([]);
  const [confirmReq, setConfirmReq] = useState<ConfirmRequest | null>(null);
  const timersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const dismissToast = useCallback((id: string) => {
    if (timersRef.current[id]) {
      clearTimeout(timersRef.current[id]);
      delete timersRef.current[id];
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback(
    (opts: ToastOptions | string) => {
      const normalized: ToastOptions = typeof opts === 'string' ? { message: opts } : opts;
      const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const variant: ToastVariant = normalized.variant || 'info';
      const duration = normalized.durationMs ?? 4000;

      setToasts((prev) => [...prev.slice(-3), { ...normalized, id, variant }]);
      timersRef.current[id] = setTimeout(() => dismissToast(id), duration);
    },
    [dismissToast]
  );

  const confirm = useCallback((opts: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      setConfirmReq({ ...opts, resolve });
    });
  }, []);

  const handleConfirmChoice = useCallback(
    (accepted: boolean) => {
      if (confirmReq) {
        confirmReq.resolve(accepted);
        setConfirmReq(null);
      }
    },
    [confirmReq]
  );

  useEffect(() => {
    if (!confirmReq) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleConfirmChoice(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmReq, handleConfirmChoice]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      Object.values(timers).forEach(clearTimeout);
    };
  }, []);

  return (
    <UiFeedbackContext.Provider value={{ toast, confirm }}>
      {children}

      {/* Smooth Toast Stack */}
      <div
        aria-live="polite"
        className="fixed top-16 right-4 z-[60] flex flex-col gap-2 w-[calc(100vw-2rem)] max-w-sm pointer-events-none"
      >
        {toasts.map((t) => {
          const style = TOAST_STYLES[t.variant];
          return (
            <div
              key={t.id}
              className={`pointer-events-auto animate-slide-in rounded-xl border backdrop-blur-xl px-4 py-3 shadow-2xl flex items-start gap-2.5 text-xs ${style.border}`}
            >
              {style.icon}
              <div className="flex-1 min-w-0">
                {t.title && <div className="font-semibold text-white mb-0.5">{t.title}</div>}
                <div className="leading-relaxed opacity-90 break-words">{t.message}</div>
              </div>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                className="p-0.5 rounded-md text-slate-400 hover:text-white transition-colors shrink-0"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>

      {/* Smooth Accessible Confirmation Modal */}
      {confirmReq && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fade-in"
          onClick={() => handleConfirmChoice(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-[#111827] border border-white/10 shadow-2xl p-6 space-y-4 animate-scale-in"
          >
            <div className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                  confirmReq.tone === 'danger'
                    ? 'bg-red-500/15 border-red-500/30 text-red-400'
                    : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                }`}
              >
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-white">{confirmReq.title}</h3>
                <p className="text-xs text-slate-300 mt-1 leading-relaxed">{confirmReq.message}</p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => handleConfirmChoice(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition-colors"
              >
                {confirmReq.cancelLabel || 'Cancel'}
              </button>
              <button
                type="button"
                autoFocus
                onClick={() => handleConfirmChoice(true)}
                className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors ${
                  confirmReq.tone === 'danger'
                    ? 'bg-red-500 hover:bg-red-400 text-white'
                    : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                }`}
              >
                {confirmReq.confirmLabel || 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </UiFeedbackContext.Provider>
  );
};
