import React, { useState } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Home,
  Shield,
  Wifi,
  Activity,
  Sparkles,
  Settings,
  CheckCircle2,
  KeyRound,
  Database,
  Fingerprint,
  MoreHorizontal,
  X,
  WifiOff,
} from 'lucide-react';
import type { DeviceAudit, AlertItem, AuthUser } from '../types';
import { ADMIN_EMAIL } from '../firebase';

interface SidebarNavProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  audit: DeviceAudit | null;
  alerts: AlertItem[];
  quarantineCount: number;
  onOpenSettings: () => void;
  currentUser?: AuthUser | null;
  connected?: boolean;
}

interface NavItem {
  id: string;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  badge: string | null;
  badgeColor: string;
  group: 'protection' | 'tools' | 'admin';
}

export const SidebarNav: React.FC<SidebarNavProps> = ({
  activeTab,
  setActiveTab,
  audit,
  alerts,
  quarantineCount,
  onOpenSettings,
  currentUser,
  connected = true,
}) => {
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

  const activeThreatsCount = alerts.filter((a) => a.status === 'BLOCKED').length;
  const isProtected = activeThreatsCount === 0;
  const isAdmin = Boolean(
    currentUser?.email && currentUser.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()
  );
  const vulnCount = audit?.vulnerabilities?.length ?? 0;

  const navItems: NavItem[] = [
    {
      id: 'home',
      label: 'Overview',
      shortLabel: 'Home',
      icon: Home,
      badge: null,
      badgeColor: '',
      group: 'protection',
    },
    {
      id: 'threats',
      label: 'Virus & Threats',
      shortLabel: 'Threats',
      icon: Shield,
      badge:
        activeThreatsCount > 0
          ? `${activeThreatsCount}`
          : quarantineCount > 0
          ? `${quarantineCount}`
          : null,
      badgeColor:
        activeThreatsCount > 0
          ? 'bg-red-500/20 text-red-300 border-red-500/40'
          : 'bg-slate-700/80 text-slate-300 border-slate-600',
      group: 'protection',
    },
    {
      id: 'network',
      label: 'Network & Web',
      shortLabel: 'Network',
      icon: Wifi,
      badge: null,
      badgeColor: '',
      group: 'protection',
    },
    {
      id: 'device',
      label: 'Speed & Health',
      shortLabel: 'Health',
      icon: Activity,
      badge: vulnCount > 0 ? `${vulnCount}` : null,
      badgeColor: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
      group: 'protection',
    },
    {
      id: 'vault',
      label: 'Password Vault',
      shortLabel: 'Vault',
      icon: KeyRound,
      badge: 'AES-256',
      badgeColor: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30',
      group: 'tools',
    },
    {
      id: 'deception',
      label: 'Bait Traps & Trust',
      shortLabel: 'Traps',
      icon: Fingerprint,
      badge: null,
      badgeColor: '',
      group: 'tools',
    },
    {
      id: 'assistant',
      label: 'AI Assistant',
      shortLabel: 'AI Help',
      icon: Sparkles,
      badge: 'Gemini',
      badgeColor: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
      group: 'tools',
    },
  ];

  if (isAdmin) {
    navItems.push({
      id: 'admin_audit',
      label: 'Admin Audit Center',
      shortLabel: 'Admin',
      icon: Database,
      badge: 'ADMIN',
      badgeColor: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
      group: 'admin',
    });
  }

  const protectionItems = navItems.filter((i) => i.group === 'protection');
  const toolItems = navItems.filter((i) => i.group === 'tools');
  const adminItems = navItems.filter((i) => i.group === 'admin');

  const mobilePrimaryIds = ['home', 'threats', 'network', 'device'];
  const mobilePrimary = navItems.filter((i) => mobilePrimaryIds.includes(i.id));
  const mobileMoreItems = navItems.filter((i) => !mobilePrimaryIds.includes(i.id));
  const isMoreActive = mobileMoreItems.some((i) => i.id === activeTab);

  const renderDesktopItem = (item: NavItem) => {
    const Icon = item.icon;
    const isActive = activeTab === item.id;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => setActiveTab(item.id)}
        className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-medium transition-all ${
          isActive
            ? 'bg-emerald-500/12 text-emerald-300 border border-emerald-500/30 shadow-sm'
            : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04] border border-transparent'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-emerald-400' : 'text-slate-400'}`} />
          <span className="truncate">{item.label}</span>
        </div>
        {item.badge && (
          <span className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold shrink-0 ${item.badgeColor}`}>
            {item.badge}
          </span>
        )}
      </button>
    );
  };

  return (
    <>
      <aside className="hidden md:flex w-64 bg-[#0C111C] border-r border-white/[0.07] flex-col justify-between shrink-0 select-none z-20">
        <div className="flex-1 overflow-y-auto no-scrollbar">
          {/* Top App Header */}
          <div className="p-5 pb-4 border-b border-white/[0.06]">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-700 flex items-center justify-center text-white shadow-safe-glow shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h1 className="text-sm font-semibold text-white tracking-tight flex items-center gap-1.5">
                  <span>SentinelGrid</span>
                  <span className="text-[10px] px-1.5 py-0.2 rounded bg-emerald-950 text-emerald-400 font-medium border border-emerald-500/30">
                    Suite
                  </span>
                </h1>
                <p className="text-[11px] text-slate-400 truncate">Endpoint Security</p>
              </div>
            </div>

            {/* Quick status pill */}
            <div className="mt-3.5 px-3 py-2 rounded-xl bg-[#131B29] border border-white/[0.06] flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    isProtected ? 'bg-emerald-400 animate-pulse' : 'bg-red-400'
                  }`}
                />
                <span className="text-slate-200 font-medium truncate">
                  {isProtected ? "You're Protected" : `${activeThreatsCount} Threat Blocked`}
                </span>
              </div>
              {isProtected ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              ) : (
                <ShieldAlert className="w-3.5 h-3.5 text-red-400 shrink-0" />
              )}
            </div>
          </div>

          {/* Grouped Main Navigation Items */}
          <nav className="p-3 space-y-4">
            <div className="space-y-1">
              <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Protection
              </div>
              {protectionItems.map(renderDesktopItem)}
            </div>

            <div className="space-y-1">
              <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Privacy &amp; Smart Tools
              </div>
              {toolItems.map(renderDesktopItem)}
            </div>

            {adminItems.length > 0 && (
              <div className="space-y-1">
                <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Administration
                </div>
                {adminItems.map(renderDesktopItem)}
              </div>
            )}
          </nav>
        </div>

        {/* Bottom Footer / Settings */}
        <div className="p-3 border-t border-white/[0.06] space-y-2 bg-[#0A0F19]">
          {isAdmin && (
            <div className="px-2.5 py-1.5 rounded-lg bg-purple-500/10 border border-purple-500/30 text-[10px] text-purple-300 flex items-center gap-1.5 font-medium">
              <ShieldCheck className="w-3.5 h-3.5 text-purple-400 shrink-0" />
              <span className="truncate">Admin: {currentUser?.email}</span>
            </div>
          )}

          <button
            type="button"
            onClick={onOpenSettings}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-slate-300 hover:text-white hover:bg-white/[0.05] transition-colors"
          >
            <Settings className="w-4 h-4 text-slate-400" />
            <span>Settings &amp; API Key</span>
          </button>

          <div className="px-3 py-1 flex items-center justify-between text-[11px] text-slate-400">
            <span>Security Engine</span>
            {connected ? (
              <span className="text-emerald-400 font-medium flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                v4.8 Active
              </span>
            ) : (
              <span className="text-amber-400 font-medium flex items-center gap-1">
                <WifiOff className="w-3 h-3" />
                Standby
              </span>
            )}
          </div>
        </div>
      </aside>

      {/* Responsive Android / Mobile More Drawer */}
      {mobileMoreOpen && (
        <div
          className="md:hidden fixed inset-0 z-40 bg-black/70 backdrop-blur-sm animate-fade-in"
          onClick={() => setMobileMoreOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute bottom-16 inset-x-3 rounded-2xl bg-[#101725] border border-white/10 p-4 shadow-2xl space-y-3 animate-scale-in"
          >
            <div className="flex items-center justify-between pb-2 border-b border-white/[0.07]">
              <span className="text-xs font-semibold text-white">More Security Tools</span>
              <button
                type="button"
                onClick={() => setMobileMoreOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {mobileMoreItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMoreOpen(false);
                    }}
                    className={`flex items-center gap-2.5 p-3 rounded-xl border text-left text-xs font-medium transition-colors ${
                      isActive
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                        : 'bg-[#0B101B] border-white/[0.07] text-slate-200'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-emerald-400' : 'text-slate-400'}`} />
                    <span className="truncate">{item.shortLabel}</span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  setMobileMoreOpen(false);
                  onOpenSettings();
                }}
                className="flex items-center gap-2.5 p-3 rounded-xl border bg-[#0B101B] border-white/[0.07] text-slate-200 text-left text-xs font-medium"
              >
                <Settings className="w-4 h-4 shrink-0 text-slate-400" />
                <span>Settings</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Responsive Android / Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 inset-x-0 bg-[#0C111C]/95 backdrop-blur-md border-t border-white/[0.08] z-30 grid grid-cols-5 px-1.5 py-1.5"
      >
        {mobilePrimary.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setMobileMoreOpen(false);
                setActiveTab(item.id);
              }}
              className={`flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-medium transition-colors relative ${
                isActive ? 'text-emerald-400 bg-emerald-500/10' : 'text-slate-400'
              }`}
            >
              <Icon className="w-4 h-4 mb-0.5 shrink-0" />
              <span className="truncate max-w-full px-0.5">{item.shortLabel}</span>
              {item.badge && (
                <span className="absolute top-1 right-3 w-1.5 h-1.5 rounded-full bg-amber-400" />
              )}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMoreOpen((prev) => !prev)}
          className={`flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-medium transition-colors ${
            isMoreActive || mobileMoreOpen ? 'text-emerald-400 bg-emerald-500/10' : 'text-slate-400'
          }`}
        >
          <MoreHorizontal className="w-4 h-4 mb-0.5 shrink-0" />
          <span>More</span>
        </button>
      </nav>
    </>
  );
};
