import React from 'react';
import type { LucideIcon } from 'lucide-react';

export interface SectionTabItem {
  id: string;
  label: string;
  description?: string;
  icon: LucideIcon;
  badge?: string | number | null;
  badgeTone?: 'emerald' | 'amber' | 'red' | 'cyan' | 'slate';
}

interface SectionTabsProps {
  tabs: SectionTabItem[];
  activeTab: string;
  onChange: (id: string) => void;
}

const BADGE_CLASSES: Record<NonNullable<SectionTabItem['badgeTone']>, string> = {
  emerald: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  amber: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  red: 'bg-red-500/15 text-red-300 border-red-500/30',
  cyan: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
  slate: 'bg-slate-700/70 text-slate-300 border-slate-600/60',
};

export const SectionTabs: React.FC<SectionTabsProps> = ({ tabs, activeTab, onChange }) => {
  return (
    <div
      role="tablist"
      className="flex items-center gap-1.5 p-1.5 rounded-2xl bg-[#0D131F] border border-white/[0.07] overflow-x-auto no-scrollbar"
    >
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            role="tab"
            aria-selected={isActive}
            type="button"
            onClick={() => onChange(tab.id)}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium whitespace-nowrap transition-all shrink-0 ${
              isActive
                ? 'bg-[#182336] text-white border border-emerald-500/35 shadow-sm'
                : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.03] border border-transparent'
            }`}
          >
            <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-emerald-400' : 'text-slate-400'}`} />
            <span>{tab.label}</span>
            {tab.badge !== null && tab.badge !== undefined && tab.badge !== '' && (
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded-full border font-semibold ${
                  BADGE_CLASSES[tab.badgeTone || (isActive ? 'emerald' : 'slate')]
                }`}
              >
                {tab.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};
