import React, { useState } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Shield,
  Lock,
  Wifi,
  Activity,
  Archive,
  ChevronRight,
  Play,
  RotateCw,
  Laptop,
  KeyRound,
  Fingerprint,
  Sparkles,
  CheckCircle2,
  Cpu,
} from 'lucide-react';
import type { DeviceAudit, AlertItem, QuarantineItem, Telemetry, ShieldConfig } from '../types';
import { FastLaptopScanModal } from './FastLaptopScanModal';
import { FeatureInfo } from './FeatureInfo';
import { isAndroidNativeApp } from '../plugins/sentinelDeviceGuard';

interface HomeViewProps {
  onStartQuickScan: () => void;
  isScanning: boolean;
  onNavigateTab: (tab: string, subTab?: string) => void;
  audit: DeviceAudit | null;
  alerts: AlertItem[];
  quarantine: QuarantineItem[];
  telemetry?: Telemetry | null;
  config?: ShieldConfig;
  lastScanTime?: string;
}

export const HomeView: React.FC<HomeViewProps> = ({
  onStartQuickScan,
  isScanning,
  onNavigateTab,
  audit,
  alerts,
  quarantine,
  telemetry,
  config,
  lastScanTime = 'Not run this session',
}) => {
  const [isFastScanOpen, setIsFastScanOpen] = useState(false);
  const isAndroid = isAndroidNativeApp();
  const activeThreats = alerts.filter((a) => a.status === 'BLOCKED');
  const hasThreats = activeThreats.length > 0;
  const vulnCount = audit?.vulnerabilities?.length ?? 0;
  const healthScore = audit?.security_score ?? 85;

  const activeShieldsCount = config
    ? [
        config.layer1_yara,
        config.layer2_canary,
        config.layer3_anomaly_threshold > 0,
        config.layer4_network_guard,
      ].filter(Boolean).length
    : 4;

  let headline = 'Your device is protected';
  let subline = `Last scan: ${lastScanTime} • All real-time shields are guarding your device`;
  let statusTone: 'safe' | 'warn' | 'danger' = 'safe';

  if (hasThreats) {
    statusTone = 'danger';
    headline = `${activeThreats.length} Threat${activeThreats.length > 1 ? 's' : ''} Blocked & Isolated`;
    subline = 'SentinelGrid stopped suspicious activity automatically. Your personal files are safe.';
  } else if (vulnCount > 0) {
    statusTone = 'warn';
    headline = 'Security tips available';
    subline = `${vulnCount} item${vulnCount > 1 ? 's' : ''} recommended to improve your protection score.`;
  }

  const protectionCards = [
    {
      id: 'virus',
      title: 'Virus & Malware Scans',
      description: hasThreats
        ? `${activeThreats.length} threat blocked and safely isolated.`
        : 'Run quick or deep scans and manage your 4 real-time protection shields.',
      badge: hasThreats ? 'Threat Blocked' : `${activeShieldsCount}/4 Shields On`,
      badgeColor: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30',
      icon: Shield,
      actionLabel: 'Open Scans & Shields',
      targetTab: 'threats',
      targetSubTab: 'scans',
    },
    {
      id: 'quarantine',
      title: 'Quarantine & History',
      description:
        quarantine.length > 0
          ? `${quarantine.length} isolated item${quarantine.length > 1 ? 's' : ''} safely locked away.`
          : 'No dangerous files found. Isolated items can be restored or deleted here.',
      badge: quarantine.length > 0 ? `${quarantine.length} Isolated` : 'All Clear',
      badgeColor:
        quarantine.length > 0
          ? 'text-amber-300 bg-amber-500/10 border-amber-500/30'
          : 'text-slate-300 bg-white/[0.04] border-white/10',
      icon: Archive,
      actionLabel: 'View Quarantine',
      targetTab: 'threats',
      targetSubTab: 'quarantine',
    },
    {
      id: 'network',
      title: 'Web, Links & Firewall',
      description: 'Check suspicious links before clicking, launch Safe Banking, and guard Wi-Fi.',
      badge: config?.layer4_network_guard !== false ? 'Network Safe' : 'Paused',
      badgeColor:
        config?.layer4_network_guard !== false
          ? 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30'
          : 'text-amber-300 bg-amber-500/10 border-amber-500/30',
      icon: Wifi,
      actionLabel: 'Check Links & Network',
      targetTab: 'network',
      targetSubTab: 'links',
    },
    {
      id: 'device',
      title: 'Speed, Cleanup & Updates',
      description: `Free up memory, clean junk files, and update outdated apps (${audit?.startup_audit?.entries_count ?? audit?.startup_audit?.entries?.length ?? 0} startup apps).`,
      badge: vulnCount > 0 ? `${vulnCount} Tips` : 'Running Smoothly',
      badgeColor:
        vulnCount > 0
          ? 'text-amber-300 bg-amber-500/10 border-amber-500/30'
          : 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30',
      icon: Activity,
      actionLabel: 'Boost Speed & Health',
      targetTab: 'device',
      targetSubTab: 'speed',
    },
    {
      id: 'vault',
      title: 'Password Vault & Leak Check',
      description: 'Store logins locally with AES-256 encryption and check for leaked passwords.',
      badge: 'AES-256 Locked',
      badgeColor: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30',
      icon: KeyRound,
      actionLabel: 'Open Password Vault',
      targetTab: 'vault',
    },
    {
      id: 'deception',
      title: isAndroid ? 'Screen-Spy & App Trust' : 'Bait Traps & Verified Apps',
      description: isAndroid
        ? 'Checks for hidden screen-recording apps and verifies app developer certificates.'
        : 'Uses harmless decoy files to catch ransomware early and verifies app publishers.',
      badge: 'Trap & Verify',
      badgeColor: 'text-purple-300 bg-purple-500/10 border-purple-500/30',
      icon: Fingerprint,
      actionLabel: 'Inspect Traps & Trust',
      targetTab: 'deception',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Top Hero Status Banner */}
      <div
        className={`p-6 sm:p-8 rounded-2xl border transition-all ${
          statusTone === 'safe'
            ? 'bg-gradient-to-r from-[#0E1B1E] via-[#111A27] to-[#131C2B] border-emerald-500/30 shadow-safe-glow'
            : statusTone === 'warn'
            ? 'bg-gradient-to-r from-[#1B180E] via-[#191716] to-[#131C2B] border-amber-500/30 shadow-warn-glow'
            : 'bg-gradient-to-r from-[#221015] via-[#1B1219] to-[#131C2B] border-red-500/40 shadow-danger-glow'
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex items-start gap-4 sm:gap-5">
            <div
              className={`w-14 h-14 sm:w-16 sm:h-16 rounded-2xl flex items-center justify-center shrink-0 shadow-lg ${
                statusTone === 'safe'
                  ? 'bg-gradient-to-br from-emerald-500 to-teal-700 text-white shadow-emerald-500/30'
                  : statusTone === 'warn'
                  ? 'bg-gradient-to-br from-amber-500 to-orange-700 text-white shadow-amber-500/30'
                  : 'bg-gradient-to-br from-red-500 to-rose-700 text-white shadow-red-500/30'
              }`}
            >
              {statusTone === 'safe' ? (
                <ShieldCheck className="w-8 h-8 sm:w-9 sm:h-9" />
              ) : (
                <ShieldAlert className="w-8 h-8 sm:w-9 sm:h-9" />
              )}
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2 mb-1.5">
                <span
                  className={`text-[11px] font-semibold tracking-wide uppercase px-2.5 py-0.5 rounded-full border ${
                    statusTone === 'safe'
                      ? 'text-emerald-300 bg-emerald-950/80 border-emerald-500/40'
                      : statusTone === 'warn'
                      ? 'text-amber-300 bg-amber-950/80 border-amber-500/40'
                      : 'text-red-300 bg-red-950/80 border-red-500/40'
                  }`}
                >
                  {statusTone === 'safe' ? 'Protected' : statusTone === 'warn' ? 'Attention Needed' : 'Threat Blocked'}
                </span>
                <span className="text-xs text-slate-400">
                  {audit?.system?.hostname || (isAndroid ? 'Android Device' : 'This Computer')}
                </span>
              </div>
              <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                {headline}
              </h2>
              <p className="text-xs sm:text-sm text-slate-300/90 mt-1">
                {subline}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {!isAndroid && (
              <button
                type="button"
                onClick={() => setIsFastScanOpen(true)}
                className="px-4 py-3 rounded-xl font-medium text-xs sm:text-sm flex items-center justify-center gap-2 bg-[#142032] hover:bg-[#1D2C44] text-cyan-300 border border-cyan-500/35 transition-all shadow-md"
              >
                <Laptop className="w-4 h-4 text-cyan-400" />
                <span>5-Min Deep Check</span>
              </button>
            )}

            <button
              type="button"
              onClick={onStartQuickScan}
              disabled={isScanning}
              className={`px-6 py-3 rounded-xl font-semibold text-sm flex items-center justify-center gap-2.5 transition-all shadow-md ${
                isScanning
                  ? 'bg-emerald-900/60 text-emerald-200 border border-emerald-500/40 cursor-not-allowed'
                  : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-emerald-500/25 hover:shadow-emerald-500/40'
              }`}
            >
              {isScanning ? (
                <>
                  <RotateCw className="w-4 h-4 animate-spin text-emerald-300" />
                  <span>{isAndroid ? 'Scanning Phone...' : 'Scanning PC...'}</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  <span>Run Quick Scan</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Live Quick Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="defender-card p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center text-emerald-400 shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] text-slate-400">Security Score</div>
            <div className="text-base font-bold text-white">{healthScore} / 100</div>
          </div>
        </div>

        <div className="defender-card p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-cyan-500/10 border border-cyan-500/25 flex items-center justify-center text-cyan-400 shrink-0">
            <Lock className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] text-slate-400">Active Shields</div>
            <div className="text-base font-bold text-white">{activeShieldsCount} of 4 On</div>
          </div>
        </div>

        <div className="defender-card p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-purple-500/10 border border-purple-500/25 flex items-center justify-center text-purple-400 shrink-0">
            <Cpu className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] text-slate-400">Device Load</div>
            <div className="text-base font-bold text-white truncate">
              {telemetry ? `RAM ${telemetry.memory_percent}% • CPU ${telemetry.cpu_percent}%` : 'Normal'}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigateTab('assistant')}
          className="defender-card-interactive p-4 flex items-center gap-3 text-left"
        >
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[11px] text-slate-400">Daily Tasks &amp; Security</div>
            <div className="text-sm font-semibold text-cyan-300 truncate">Ask J.A.R.V.I.S.</div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
        </button>
      </div>

      {/* Collapsible Plain-English Guide */}
      <FeatureInfo
        tone="emerald"
        why="Modern threats target files, web links, passwords, and system settings together."
        how="SentinelGrid combines automatic virus and ransomware shields with safe link checking, speed optimization, an encrypted password vault, and early bait traps. Pick any card below to manage it."
      />

      {/* Protection Areas Grid */}
      <div>
        <div className="flex items-center justify-between mb-3 px-1">
          <h3 className="text-sm font-semibold text-slate-100">
            Everything SentinelGrid Protects
          </h3>
          <span className="text-xs text-slate-400">Click any area to view or run tools</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {protectionCards.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => onNavigateTab(card.targetTab, card.targetSubTab)}
                className="defender-card-interactive p-5 flex flex-col justify-between text-left group"
              >
                <div>
                  <div className="flex items-start justify-between gap-3 mb-3.5">
                    <div className="w-10 h-10 rounded-xl bg-[#192336] border border-white/10 flex items-center justify-center text-emerald-400 group-hover:border-emerald-500/40 transition-colors">
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-full border ${card.badgeColor}`}>
                      {card.badge}
                    </span>
                  </div>

                  <h4 className="text-sm font-semibold text-white group-hover:text-emerald-300 transition-colors">
                    {card.title}
                  </h4>
                  <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                    {card.description}
                  </p>
                </div>

                <div className="mt-4 pt-3 border-t border-white/[0.06] flex items-center justify-between text-xs text-slate-400 group-hover:text-emerald-300 transition-colors">
                  <span className="font-medium">{card.actionLabel}</span>
                  <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 5-Minute Fast Laptop Scan Modal */}
      <FastLaptopScanModal
        isOpen={isFastScanOpen}
        onClose={() => setIsFastScanOpen(false)}
      />
    </div>
  );
};
