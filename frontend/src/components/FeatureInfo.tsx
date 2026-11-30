import React, { useState } from 'react';
import { HelpCircle, ChevronDown, ChevronUp } from 'lucide-react';

interface FeatureInfoProps {
  why: string;
  how: string;
  tone?: 'emerald' | 'cyan' | 'purple' | 'amber' | 'red' | 'slate';
  collapsible?: boolean;
  defaultOpen?: boolean;
  className?: string;
}

const TONE_CLASSES: Record<NonNullable<FeatureInfoProps['tone']>, string> = {
  emerald: 'bg-emerald-950/15 border-emerald-500/20 text-emerald-200/90',
  cyan: 'bg-cyan-950/15 border-cyan-500/20 text-cyan-200/90',
  purple: 'bg-purple-950/15 border-purple-500/20 text-purple-200/90',
  amber: 'bg-amber-950/15 border-amber-500/20 text-amber-200/90',
  red: 'bg-red-950/15 border-red-500/20 text-red-200/90',
  slate: 'bg-[#0B101B]/80 border-white/[0.07] text-slate-300',
};

const ICON_CLASSES: Record<NonNullable<FeatureInfoProps['tone']>, string> = {
  emerald: 'text-emerald-400',
  cyan: 'text-cyan-400',
  purple: 'text-purple-400',
  amber: 'text-amber-400',
  red: 'text-red-400',
  slate: 'text-slate-400',
};

export const FeatureInfo: React.FC<FeatureInfoProps> = ({
  why,
  how,
  tone = 'slate',
  collapsible = true,
  defaultOpen = false,
  className = '',
}) => {
  const [open, setOpen] = useState(defaultOpen);

  if (!collapsible) {
    return (
      <div className={`rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed ${TONE_CLASSES[tone]} ${className}`}>
        <div className="flex items-start gap-2.5">
          <HelpCircle className={`w-4 h-4 shrink-0 mt-0.5 ${ICON_CLASSES[tone]}`} />
          <div className="space-y-1 text-slate-300">
            <div>
              <span className="font-semibold text-white">Why it helps: </span>
              <span>{why}</span>
            </div>
            <div>
              <span className="font-semibold text-white">How it works: </span>
              <span>{how}</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`rounded-xl border transition-colors ${TONE_CLASSES[tone]} ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-[11px] font-medium text-slate-300 hover:text-white transition-colors"
      >
        <span className="flex items-center gap-2 min-w-0">
          <HelpCircle className={`w-3.5 h-3.5 shrink-0 ${ICON_CLASSES[tone]}`} />
          <span className="truncate">
            <span className="font-semibold text-slate-200">How this helps: </span>
            <span className="text-slate-400">{why}</span>
          </span>
        </span>
        <span className="inline-flex items-center gap-1 text-[10px] text-slate-400 shrink-0 font-medium">
          <span>{open ? 'Hide' : 'Details'}</span>
          {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </span>
      </button>

      {open && (
        <div className="px-3 pb-2.5 pt-2 border-t border-white/[0.06] text-[11px] leading-relaxed text-slate-300 space-y-1 animate-fade-in">
          <div>
            <span className="font-semibold text-white">Why it&apos;s important: </span>
            <span>{why}</span>
          </div>
          <div>
            <span className="font-semibold text-white">How it works: </span>
            <span>{how}</span>
          </div>
        </div>
      )}
    </div>
  );
};
