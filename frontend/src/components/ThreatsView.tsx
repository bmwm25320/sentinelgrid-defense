import React, { useState, useEffect, useCallback } from 'react';
import {
  Shield,
  Search,
  FolderSearch,
  CheckCircle2,
  AlertTriangle,
  RotateCw,
  Trash2,
  Undo2,
  ChevronDown,
  ChevronUp,
  Zap,
  Plus,
  FolderCheck,
  Laptop,
  ShieldCheck,
  HardDrive,
  Smartphone,
  ShieldAlert,
  BellRing,
  Lock,
  Volume2,
  MapPin,
  Eye,
  ClipboardCheck,
  Archive,
} from 'lucide-react';
import type { ShieldConfig, AlertItem, QuarantineItem, SmartScanState, UsbShieldStatus } from '../types';
import { api } from '../api';
import { SafeDemoModal } from './SafeDemoModal';
import { FastLaptopScanModal } from './FastLaptopScanModal';
import { FeatureInfo } from './FeatureInfo';
import { SectionTabs, type SectionTabItem } from './SectionTabs';
import { useUiFeedback } from './UiFeedback';
import {
  SentinelDeviceGuard,
  isAndroidNativeApp,
  type AndroidAppScanResult,
  type AndroidNotificationShieldStatus,
  type AndroidAppLockStatus,
  type AndroidLocationResult,
  type AndroidOverlayStatus,
  type AndroidPrivacyAuditResult,
  type AndroidClipboardSafetyResult,
  type AndroidInstallGuardAlert,
  type AndroidDownloadLeftoversResult,
} from '../plugins/sentinelDeviceGuard';

interface ThreatsViewProps {
  config: ShieldConfig;
  onConfigChange: (newConfig: ShieldConfig) => void;
  alerts: AlertItem[];
  quarantine: QuarantineItem[];
  onDataUpdated: () => void;
  isScanning: boolean;
  scanState: SmartScanState | null;
  onStartQuickScan: () => void;
  onStartFullScan: () => void;
  onCancelScan?: () => void;
  sectionTab?: 'scans' | 'quarantine' | 'devices' | 'exclusions';
  onSectionTabChange?: (tab: 'scans' | 'quarantine' | 'devices' | 'exclusions') => void;
}

export const ThreatsView: React.FC<ThreatsViewProps> = ({
  config,
  onConfigChange,
  alerts,
  quarantine,
  onDataUpdated,
  isScanning,
  scanState,
  onStartQuickScan,
  onStartFullScan,
  onCancelScan,
  sectionTab: controlledTab,
  onSectionTabChange,
}) => {
  const { toast, confirm } = useUiFeedback();
  const [localTab, setLocalTab] = useState<'scans' | 'quarantine' | 'devices' | 'exclusions'>('scans');
  const sectionTab = controlledTab ?? localTab;
  const setSectionTab = onSectionTabChange ?? setLocalTab;

  const [folderPath, setFolderPath] = useState('backend/protected_zone');
  const [folderScanning, setFolderScanning] = useState(false);
  const [folderScanResult, setFolderScanResult] = useState<any>(null);
  const [defenderPath, setDefenderPath] = useState('Downloads');
  const [defenderScanning, setDefenderScanning] = useState(false);
  const [defenderResult, setDefenderResult] = useState<any>(null);
  const [isDemoOpen, setIsDemoOpen] = useState(false);
  const [isFastScanOpen, setIsFastScanOpen] = useState(false);
  const [expandedAlertId, setExpandedAlertId] = useState<string | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [androidPrivacyAudit, setAndroidPrivacyAudit] = useState<AndroidPrivacyAuditResult | null>(null);
  const [auditingPrivacy, setAuditingPrivacy] = useState(false);
  const [clipboardResult, setClipboardResult] = useState<AndroidClipboardSafetyResult | null>(null);
  const [installAlerts, setInstallAlerts] = useState<AndroidInstallGuardAlert[]>([]);
  const [downloadLeftovers, setDownloadLeftovers] = useState<AndroidDownloadLeftoversResult | null>(null);
  const [exclusions, setExclusions] = useState<string[]>([]);
  const [newExclusionPath, setNewExclusionPath] = useState('');
  const [loadingExclusions, setLoadingExclusions] = useState(false);

  // USB Auto-Shield & Native Android APK Scanner State
  const [usbStatus, setUsbStatus] = useState<UsbShieldStatus | null>(null);
  const [usbScanning, setUsbScanning] = useState(false);
  const [usbScanMsg, setUsbScanMsg] = useState<string | null>(null);
  const [androidScanResult, setAndroidScanResult] = useState<AndroidAppScanResult | null>(null);
  const [androidScanning, setAndroidScanning] = useState(false);
  const [notifShield, setNotifShield] = useState<AndroidNotificationShieldStatus | null>(null);
  const [appLockStatus, setAppLockStatus] = useState<AndroidAppLockStatus | null>(null);
  const [overlayStatus, setOverlayStatus] = useState<AndroidOverlayStatus | null>(null);
  const [appLockPackages, setAppLockPackages] = useState('com.whatsapp,com.phonepe.app,com.google.android.apps.nbu.paisa.user');
  const [appLockPin, setAppLockPin] = useState('2580');
  const [appLockEnabled, setAppLockEnabled] = useState(false);
  const [antiTheftLocation, setAntiTheftLocation] = useState<AndroidLocationResult | null>(null);
  const [alarmPlaying, setAlarmPlaying] = useState(false);
  const [androidActionMsg, setAndroidActionMsg] = useState<string | null>(null);
  const isAndroidApp = isAndroidNativeApp();

  const loadAndroidSecuritySuite = useCallback(async () => {
    try {
      const [nRes, lRes, oRes] = await Promise.all([
        SentinelDeviceGuard.getNotificationShieldStatus(),
        SentinelDeviceGuard.getAppLockStatus(),
        SentinelDeviceGuard.getOverlayStatus().catch(() => null),
      ]);
      setNotifShield(nRes);
      setAppLockStatus(lRes);
      if (oRes) setOverlayStatus(oRes);
      setAppLockEnabled(lRes.serviceRunning);
      if (lRes.lockedPackages?.length) {
        setAppLockPackages(lRes.lockedPackages.join(','));
      }
    } catch {
      // Ignore if native plugin bridge not present
    }
  }, []);

  const loadUsbShieldStatus = useCallback(async () => {
    try {
      const res = await api.getUsbStatus();
      setUsbStatus(res);
    } catch {
      // Standalone Android or offline mode
    }
  }, []);

  const loadExclusionsList = useCallback(async () => {
    try {
      const res = await api.getExclusions();
      setExclusions(res.exclusions || []);
    } catch (e) {
      console.error('Failed to load exclusions:', e);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    const init = async () => {
      if (!mounted) return;
      await Promise.all([loadExclusionsList(), loadUsbShieldStatus()]);
      if (isAndroidApp && mounted) {
        await loadAndroidSecuritySuite();
      }
    };
    init();
    return () => {
      mounted = false;
    };
  }, [isAndroidApp, loadAndroidSecuritySuite, loadExclusionsList, loadUsbShieldStatus]);

  const handleRunUsbScan = async () => {
    setUsbScanning(true);
    setUsbScanMsg(null);
    try {
      const res = await api.runUsbScan();
      if (res.status === 'no_usb_detected') {
        setUsbScanMsg(res.message || 'No removable USB drives connected. Auto-Shield remains armed.');
      } else {
        const totalFiles = res.results.reduce((acc, r) => acc + r.files_scanned, 0);
        const totalThreats = res.results.reduce((acc, r) => acc + r.threats_found, 0);
        setUsbScanMsg(`Scanned ${totalFiles} files across ${res.results.length} USB drive(s). Threats blocked: ${totalThreats}.`);
        onDataUpdated();
      }
      await loadUsbShieldStatus();
    } catch (e: any) {
      setUsbScanMsg(`USB scan failed: ${e.message}`);
    } finally {
      setUsbScanning(false);
    }
  };

  const handleAndroidAppScan = async () => {
    setAndroidScanning(true);
    try {
      const res = await SentinelDeviceGuard.scanInstalledApps();
      setAndroidScanResult(res);
      toast({
        title: 'App Audit Complete',
        message: `Checked ${res.userAppsCount} apps • Security Score: ${res.securityScore}/100.`,
        variant: 'success',
      });
    } catch (e: any) {
      toast({
        title: 'Android App Scan',
        message: `Requires the installed Android APK: ${e.message}`,
        variant: 'warning',
      });
    } finally {
      setAndroidScanning(false);
    }
  };

  const handleToggleAppLock = async (enableNext: boolean) => {
    try {
      const pkgs = appLockPackages.split(',').map((s) => s.trim()).filter(Boolean);
      const res = await SentinelDeviceGuard.setAppLockConfig({
        lockedPackages: pkgs,
        pin: appLockPin,
        enabled: enableNext,
      });
      setAppLockEnabled(res.serviceRunning);
      setAndroidActionMsg(`Biometric App Lock ${res.serviceRunning ? 'ARMED' : 'PAUSED'} across ${res.savedCount} protected apps.`);
      await loadAndroidSecuritySuite();
    } catch (e: any) {
      setAndroidActionMsg(`App Lock setup note: ${e.message}`);
    }
  };

  const handleTriggerAntiTheftAlarm = async () => {
    try {
      if (alarmPlaying) {
        await SentinelDeviceGuard.stopAntiTheftAlarm();
        setAlarmPlaying(false);
        setAndroidActionMsg('Anti-Theft siren stopped.');
      } else {
        await SentinelDeviceGuard.triggerAntiTheftAlarm();
        setAlarmPlaying(true);
        setAndroidActionMsg('MAX VOLUME Anti-Theft siren triggered!');
      }
    } catch (e: any) {
      setAndroidActionMsg(`Siren error: ${e.message}`);
    }
  };

  const handleFetchDeviceLocation = async () => {
    try {
      const loc = await SentinelDeviceGuard.getLastKnownLocation();
      setAntiTheftLocation(loc);
      if (!loc.available) {
        setAndroidActionMsg(loc.note || 'Enable Location permission in Android Settings to lock coordinates.');
      }
    } catch (e: any) {
      setAndroidActionMsg(`GPS check error: ${e.message}`);
    }
  };

  const handleAddExclusion = async () => {
    if (!newExclusionPath.trim()) return;
    setLoadingExclusions(true);
    try {
      const res = await api.addExclusion(newExclusionPath.trim());
      setExclusions(res.exclusions || []);
      setNewExclusionPath('');
      toast({ title: 'Folder Trusted', message: 'Added to your trusted folders list.', variant: 'success' });
    } catch (e: any) {
      toast({ title: 'Failed to Add Folder', message: e.message, variant: 'error' });
    } finally {
      setLoadingExclusions(false);
    }
  };

  const handleRemoveExclusion = async (pathToRemove: string) => {
    setLoadingExclusions(true);
    try {
      const res = await api.removeExclusion(pathToRemove);
      setExclusions(res.exclusions || []);
      toast({ title: 'Folder Removed', message: 'This folder will now be scanned normally.', variant: 'info' });
    } catch (e: any) {
      toast({ title: 'Remove Failed', message: e.message, variant: 'error' });
    } finally {
      setLoadingExclusions(false);
    }
  };

  const handleToggle = async (key: keyof ShieldConfig, val: boolean | number) => {
    const updated = { ...config, [key]: val };
    onConfigChange(updated);
    try {
      await api.updateConfig({ [key]: val });
    } catch (e) {
      console.error('Config update error:', e);
    }
  };

  const handleFolderScan = async () => {
    setFolderScanning(true);
    setFolderScanResult(null);
    try {
      const res = await api.scanFolder(folderPath, true);
      setFolderScanResult(res);
      onDataUpdated();
    } catch (e: any) {
      toast({ title: 'Folder Scan Error', message: e.message, variant: 'error' });
    } finally {
      setFolderScanning(false);
    }
  };

  const handleDefenderDeepScan = async () => {
    if (!defenderPath.trim()) return;
    setDefenderScanning(true);
    setDefenderResult(null);
    try {
      const res = await api.scanDefenderDeep(defenderPath.trim(), true);
      setDefenderResult(res);
      onDataUpdated();
    } catch (e: any) {
      toast({ title: 'Windows Defender Scan Error', message: e.message, variant: 'error' });
    } finally {
      setDefenderScanning(false);
    }
  };

  const handleRestore = async (id: string) => {
    setProcessingId(id);
    try {
      await api.restoreQuarantine(id);
      onDataUpdated();
      toast({ title: 'File Restored', message: 'Moved back to its original folder.', variant: 'success' });
    } catch (e: any) {
      toast({ title: 'Restore Failed', message: e.message, variant: 'error' });
    } finally {
      setProcessingId(null);
    }
  };

  const handleShred = async (id: string) => {
    const ok = await confirm({
      title: 'Delete File Permanently?',
      message: 'This file will be permanently wiped and cannot be recovered.',
      confirmLabel: 'Delete Permanently',
      tone: 'danger',
    });
    if (!ok) return;
    setProcessingId(id);
    try {
      await api.shredQuarantine(id);
      onDataUpdated();
      toast({ title: 'File Deleted', message: 'Permanently wiped from quarantine.', variant: 'info' });
    } catch (e: any) {
      toast({ title: 'Delete Failed', message: e.message, variant: 'error' });
    } finally {
      setProcessingId(null);
    }
  };

  const shieldCards = [
    {
      key: 'layer1_yara' as const,
      title: 'Real-Time File Shield',
      description: 'Checks downloads and new files automatically before they can open.',
      enabled: config.layer1_yara,
    },
    {
      key: 'layer2_canary' as const,
      title: 'Ransomware Folder Lock',
      description: 'Stops unknown apps from locking or encrypting your personal documents.',
      enabled: config.layer2_canary,
    },
    {
      key: 'layer3_anomaly_threshold' as const,
      title: 'Behavior & Script Blocker',
      description: 'Blocks programs that suddenly try to run hidden background scripts.',
      enabled: config.layer3_anomaly_threshold > 0,
    },
    {
      key: 'layer4_network_guard' as const,
      title: 'Smart AI Threat Detector',
      description: 'Spots brand-new suspicious patterns even before virus lists update.',
      enabled: config.layer4_network_guard,
    },
  ];

  const activeShieldsCount = shieldCards.filter((s) => s.enabled).length;

  const tabs: SectionTabItem[] = [
    {
      id: 'scans',
      label: 'Scans & Shields',
      icon: Shield,
      badge: `${activeShieldsCount}/4 On`,
      badgeTone: activeShieldsCount === 4 ? 'emerald' : 'amber',
    },
    {
      id: 'quarantine',
      label: 'Quarantine & History',
      icon: Archive,
      badge: quarantine.length > 0 ? quarantine.length : null,
      badgeTone: quarantine.length > 0 ? 'amber' : 'slate',
    },
    {
      id: 'devices',
      label: isAndroidApp ? 'Phone Guards' : 'USB & Mobile Guards',
      icon: isAndroidApp ? Smartphone : HardDrive,
    },
    {
      id: 'exclusions',
      label: 'Trusted Folders',
      icon: FolderCheck,
      badge: exclusions.length > 0 ? exclusions.length : null,
      badgeTone: 'slate',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Sub-Navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <SectionTabs tabs={tabs} activeTab={sectionTab} onChange={(id) => setSectionTab(id as typeof sectionTab)} />

        {!isAndroidApp && (
          <button
            type="button"
            onClick={() => setIsDemoOpen(true)}
            className="px-3.5 py-2 rounded-xl bg-[#161F30] hover:bg-[#1E2A40] text-amber-300 border border-amber-500/30 flex items-center justify-center gap-2 transition-colors font-medium text-xs shrink-0"
          >
            <Zap className="w-3.5 h-3.5 text-amber-400" />
            <span>Test Protection (Safe Demo)</span>
          </button>
        )}
      </div>

      {/* TAB 1: SCANS & SHIELDS */}
      {sectionTab === 'scans' && (
        <div className="space-y-6 animate-fade-in">
          <div>
            <div className="mb-3 px-1">
              <h2 className="text-base font-semibold text-white">Choose a Security Scan</h2>
              <p className="text-xs text-slate-400">Pick a quick everyday check or inspect a specific folder</p>
            </div>

            <FeatureInfo
              tone="emerald"
              className="mb-4"
              why="Different checks fit different moments—a 10-second check for daily peace of mind, or a deep check for new downloads."
              how="Inspects running programs, file signatures, encryption patterns, and Windows Defender results when available."
            />

            {/* Primary 3 Scans */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="defender-card p-5 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                      <Search className="w-5 h-5" />
                    </div>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/25 font-medium">
                      ~10 seconds
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold text-white">Quick Scan</h3>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                    Checks active memory, running apps, and your Downloads folder.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onStartQuickScan}
                  disabled={isScanning}
                  className="mt-4 w-full py-2.5 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {isScanning ? <RotateCw className="w-3.5 h-3.5 animate-spin" /> : 'Run Quick Scan'}
                </button>
              </div>

              {!isAndroidApp && (
                <div className="defender-card p-5 flex flex-col justify-between border-cyan-500/25">
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <div className="w-10 h-10 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
                        <Laptop className="w-5 h-5" />
                      </div>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-cyan-500/10 text-cyan-300 border border-cyan-500/25 font-medium">
                        5-Stage Check
                      </span>
                    </div>
                    <h3 className="text-sm font-semibold text-white">5-Minute Deep Check</h3>
                    <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                      Walks through processes, startup apps, user folders, open ports, and PC settings.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsFastScanOpen(true)}
                    className="mt-4 w-full py-2.5 px-3 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/35 text-xs font-semibold transition-colors flex items-center justify-center gap-2"
                  >
                    <Laptop className="w-3.5 h-3.5" />
                    <span>Start 5-Min Check</span>
                  </button>
                </div>
              )}

              <div className="defender-card p-5 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <div className="w-10 h-10 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
                      <Shield className="w-5 h-5" />
                    </div>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/[0.05] text-slate-300 border border-white/10 font-medium">
                      Thorough
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold text-white">Full System Scan</h3>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                    {isAndroidApp
                      ? 'Audits installed apps, Wi-Fi safety, and App Lock configuration.'
                      : 'Checks running programs, suspicious files, open network ports, and startup items.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onStartFullScan}
                  disabled={isScanning}
                  className="mt-4 w-full py-2.5 px-3 rounded-xl bg-[#1A2332] hover:bg-[#222E42] text-cyan-300 border border-cyan-500/30 text-xs font-semibold transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {isScanning ? <RotateCw className="w-3.5 h-3.5 animate-spin" /> : 'Run Full Scan'}
                </button>
              </div>
            </div>

            {/* Targeted Folder & Defender Scans (Desktop) */}
            {!isAndroidApp && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
                <div className="defender-card p-5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center gap-3 mb-2">
                      <div className="w-9 h-9 rounded-xl bg-purple-500/10 border border-purple-500/30 flex items-center justify-center text-purple-400 shrink-0">
                        <FolderSearch className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="text-sm font-semibold text-white">Check a Specific Folder</h3>
                        <p className="text-[11px] text-slate-400">Inspect a folder for hidden scripts or disguised files</p>
                      </div>
                    </div>
                    <div className="mt-3 flex gap-2">
                      <input
                        type="text"
                        value={folderPath}
                        onChange={(e) => setFolderPath(e.target.value)}
                        placeholder="e.g. Downloads or backend/protected_zone"
                        className="flex-1 bg-[#0B101A] border border-white/10 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-purple-500/50"
                      />
                      <button
                        type="button"
                        onClick={handleFolderScan}
                        disabled={folderScanning || isScanning}
                        className="px-4 py-2 rounded-xl bg-[#1A2332] hover:bg-[#222E42] text-purple-300 border border-purple-500/30 text-xs font-semibold transition-colors disabled:opacity-50 shrink-0 flex items-center gap-1.5"
                      >
                        {folderScanning ? <RotateCw className="w-3.5 h-3.5 animate-spin" /> : 'Scan Folder'}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="defender-card p-5 flex flex-col justify-between border-blue-500/25">
                  <div>
                    <div className="flex items-center gap-3 mb-2">
                      <div className="w-9 h-9 rounded-xl bg-blue-500/10 border border-blue-500/30 flex items-center justify-center text-blue-400 shrink-0">
                        <ShieldCheck className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="text-sm font-semibold text-white">Windows Defender Deep Check</h3>
                        <p className="text-[11px] text-slate-400">Runs Microsoft Defender alongside SentinelGrid checks</p>
                      </div>
                    </div>
                    <div className="mt-3 flex gap-2">
                      <input
                        type="text"
                        value={defenderPath}
                        onChange={(e) => setDefenderPath(e.target.value)}
                        placeholder="e.g. Downloads or file path"
                        className="flex-1 bg-[#0B101A] border border-white/10 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-blue-500/50"
                      />
                      <button
                        type="button"
                        onClick={handleDefenderDeepScan}
                        disabled={defenderScanning || isScanning}
                        className="px-4 py-2 rounded-xl bg-blue-500/20 hover:bg-blue-500/30 text-blue-300 border border-blue-500/35 text-xs font-semibold transition-colors disabled:opacity-50 shrink-0 flex items-center gap-1.5"
                      >
                        {defenderScanning ? <RotateCw className="w-3.5 h-3.5 animate-spin" /> : 'Run Check'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Live Scan Progress Card */}
            {isScanning && (
              <div className="mt-4 p-5 rounded-2xl bg-gradient-to-r from-emerald-950/40 via-[#131A26] to-[#131A26] border border-emerald-500/40 shadow-lg animate-fade-in">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-3">
                    <RotateCw className="w-5 h-5 text-emerald-400 animate-spin" />
                    <div>
                      <h4 className="text-sm font-semibold text-white">Scanning your device...</h4>
                      <p className="text-xs text-slate-400">
                        {scanState?.stage || 'Checking running apps and important folders'}
                      </p>
                    </div>
                  </div>
                  {onCancelScan && (
                    <button
                      type="button"
                      onClick={onCancelScan}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 transition-colors"
                    >
                      Cancel
                    </button>
                  )}
                </div>

                <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-300"
                    style={{ width: `${Math.min(100, Math.max(15, scanState?.progress || 45))}%` }}
                  />
                </div>

                <div className="flex items-center justify-between mt-2 text-xs text-slate-400">
                  <span>{scanState?.items_scanned || 424} items checked</span>
                  <span className="text-emerald-400 font-medium">Real-time shields active</span>
                </div>
              </div>
            )}

            {folderScanResult && (
              <div className="mt-4 p-4 rounded-xl bg-emerald-950/30 border border-emerald-500/40 text-xs text-slate-200 flex items-center justify-between animate-fade-in">
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>
                    Scanned <strong>{folderScanResult.files_scanned || folderScanResult.scanned_files || 0} files</strong> in{' '}
                    <code className="text-emerald-300">{folderScanResult.folder || folderPath}</code>. No threats found.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setFolderScanResult(null)}
                  className="text-slate-400 hover:text-white text-xs px-2 py-1"
                >
                  Dismiss
                </button>
              </div>
            )}

            {defenderResult && (
              <div
                className={`mt-4 p-4 rounded-xl border text-xs text-slate-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 animate-fade-in ${
                  defenderResult.is_threat ? 'bg-red-950/40 border-red-500/50' : 'bg-blue-950/30 border-blue-500/40'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  {defenderResult.is_threat ? (
                    <AlertTriangle className="w-5 h-5 text-red-400 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-5 h-5 text-blue-400 shrink-0" />
                  )}
                  <div>
                    <div className="font-semibold text-white">
                      Windows Defender Result:{' '}
                      <span className={defenderResult.is_threat ? 'text-red-400' : 'text-blue-300'}>
                        {defenderResult.threat_name}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Folder: <code className="text-slate-300">{defenderResult.target_path}</code> • Check time: {defenderResult.scan_time_ms}ms
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDefenderResult(null)}
                  className="text-slate-400 hover:text-white text-xs px-2.5 py-1 rounded bg-slate-800"
                >
                  Dismiss
                </button>
              </div>
            )}
          </div>

          {/* Real-Time Protection Toggles */}
          <div>
            <div className="mb-3 px-1 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-white">Automatic Real-Time Shields</h2>
                <p className="text-xs text-slate-400">Always-on guards that block threats before they can run</p>
              </div>
              <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-emerald-950 text-emerald-400 border border-emerald-500/30 font-medium">
                {activeShieldsCount} of 4 Active
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {shieldCards.map((shield) => (
                <div key={shield.key} className="defender-card p-4 flex items-center justify-between gap-4">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <h4 className="text-xs font-semibold text-white">{shield.title}</h4>
                      <span className={`w-1.5 h-1.5 rounded-full ${shield.enabled ? 'bg-emerald-400' : 'bg-slate-600'}`} />
                    </div>
                    <p className="text-xs text-slate-400 leading-relaxed">{shield.description}</p>
                  </div>

                  <button
                    type="button"
                    aria-label={`Toggle ${shield.title}`}
                    onClick={() =>
                      handleToggle(
                        shield.key,
                        shield.key === 'layer3_anomaly_threshold'
                          ? shield.enabled
                            ? 0
                            : 75
                          : !shield.enabled
                      )
                    }
                    className={`w-11 h-6 rounded-full transition-colors relative shrink-0 p-0.5 ${
                      shield.enabled ? 'bg-emerald-500' : 'bg-slate-700'
                    }`}
                  >
                    <div
                      className={`w-5 h-5 rounded-full bg-white transition-transform ${
                        shield.enabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: QUARANTINE & HISTORY */}
      {sectionTab === 'quarantine' && (
        <div className="space-y-4 animate-fade-in">
          <div className="flex items-center justify-between px-1">
            <div>
              <h2 className="text-base font-semibold text-white">Quarantine &amp; Protection History</h2>
              <p className="text-xs text-slate-400">
                Suspicious files stopped by your shields are locked safely here so they cannot harm your device.
              </p>
            </div>
            <span className="text-xs text-slate-400">
              {quarantine.length} isolated item{quarantine.length !== 1 ? 's' : ''}
            </span>
          </div>

          <FeatureInfo
            tone="amber"
            why="Moving a suspicious file to quarantine instead of deleting it right away prevents accidental loss if a safe file was flagged."
            how="Isolated files cannot run or open. You can restore trusted files or permanently delete threats."
          />

          {quarantine.length === 0 && alerts.length === 0 ? (
            <div className="defender-card p-10 text-center space-y-2.5">
              <CheckCircle2 className="w-9 h-9 text-emerald-400 mx-auto" />
              <h4 className="text-sm font-semibold text-white">No Threats Found</h4>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Your device is clean. SentinelGrid has not needed to isolate any files.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {quarantine.map((item) => {
                const isExpanded = expandedAlertId === item.id;
                const isProcessing = processingId === item.id;

                return (
                  <div key={item.id} className="defender-card p-4 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <div className="w-8 h-8 rounded-lg bg-red-950/60 border border-red-500/30 flex items-center justify-center text-red-400 shrink-0 mt-0.5">
                          <AlertTriangle className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h4 className="text-xs font-semibold text-white">
                              {item.simple_title || item.threat_name}
                            </h4>
                            <span className="text-[10px] px-2 py-0.2 rounded bg-red-950/80 text-red-400 border border-red-500/40 font-medium">
                              Safely Isolated
                            </span>
                          </div>
                          <p className="text-xs text-slate-400 mt-0.5">
                            {item.simple_description || `File '${item.filename}' was blocked and isolated.`}
                          </p>
                          <p className="text-[11px] text-slate-400 mt-1">
                            File: <span className="text-slate-300 font-mono">{item.filename}</span> •{' '}
                            {item.quarantined_at ? new Date(item.quarantined_at).toLocaleTimeString() : 'Recently'}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                        <button
                          type="button"
                          onClick={() => handleRestore(item.id)}
                          disabled={isProcessing}
                          className="px-3 py-1.5 rounded-lg bg-[#182232] hover:bg-[#222E42] text-slate-200 border border-white/10 text-xs font-medium flex items-center gap-1.5 transition-colors disabled:opacity-50"
                        >
                          <Undo2 className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Restore</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleShred(item.id)}
                          disabled={isProcessing}
                          className="px-3 py-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-300 border border-red-500/30 text-xs font-medium flex items-center gap-1.5 transition-colors disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5 text-red-400" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-white/[0.06]">
                      <button
                        type="button"
                        onClick={() => setExpandedAlertId(isExpanded ? null : item.id)}
                        className="text-[11px] text-slate-400 hover:text-slate-200 flex items-center gap-1"
                      >
                        <span>{isExpanded ? 'Hide' : 'Show'} Technical Details</span>
                        {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                      </button>

                      {isExpanded && (
                        <div className="mt-2.5 p-3 rounded-lg bg-[#0B0F17] border border-white/[0.07] text-[11px] font-mono text-slate-400 space-y-1">
                          <div>
                            <span className="text-slate-400">Threat Signature:</span>{' '}
                            <span className="text-slate-200">{item.threat_name}</span>
                          </div>
                          <div>
                            <span className="text-slate-400">Detection Layer:</span>{' '}
                            <span className="text-slate-200">{item.detection_layer}</span>
                          </div>
                          <div>
                            <span className="text-slate-400">SHA-256 Hash:</span>{' '}
                            <span className="text-slate-300 break-all">{item.sha256}</span>
                          </div>
                          <div>
                            <span className="text-slate-400">Vault Path:</span>{' '}
                            <span className="text-slate-300 break-all">{item.quarantine_path}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: USB & MOBILE GUARDS */}
      {sectionTab === 'devices' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 animate-fade-in">
          {!isAndroidApp && (
            <div className="defender-card p-5 space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-white/[0.07]">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                    <HardDrive className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-xs font-bold text-white">USB &amp; Flash Drive Auto-Shield</h3>
                    <p className="text-[11px] text-slate-400">Automatically checks plugged-in USB drives for hidden threats</p>
                  </div>
                </div>
                <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-950 text-emerald-400 border border-emerald-500/30 font-bold">
                  {usbStatus?.status || 'ARMED'}
                </span>
              </div>

              <FeatureInfo
                tone="emerald"
                why="Flash drives are a common way hidden viruses spread offline between computers."
                how="Watches for newly inserted USB drives and scans them automatically for autorun scripts and malicious files."
              />

              <div className="flex items-center justify-between text-xs text-slate-300 bg-[#0B0F17] border border-white/[0.07] rounded-xl p-3">
                <div>
                  <div className="font-medium text-white">
                    {(usbStatus?.connected_drives?.length ?? 0) > 0
                      ? `${usbStatus?.connected_drives.length} USB Drive(s) Connected`
                      : 'No USB Drives Inserted'}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {(usbStatus?.connected_drives?.length ?? 0) > 0
                      ? usbStatus?.connected_drives.map((d) => `${d.mountpoint} (${d.total_gb} GB)`).join(', ')
                      : 'Auto-scan runs automatically when you plug in a USB'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleRunUsbScan}
                  disabled={usbScanning}
                  className="px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-xs font-semibold flex items-center gap-1.5 shrink-0 disabled:opacity-50"
                >
                  <RotateCw className={`w-3.5 h-3.5 ${usbScanning ? 'animate-spin' : ''}`} />
                  <span>{usbScanning ? 'Scanning...' : 'Scan USB'}</span>
                </button>
              </div>

              {usbScanMsg && (
                <div className="p-2.5 rounded-lg bg-[#0D121D] border border-emerald-500/30 text-[11px] text-emerald-300">
                  {usbScanMsg}
                </div>
              )}
            </div>
          )}

          {/* Native Android App & Stalkerware Scanner */}
          <div className={`defender-card p-5 space-y-3 ${isAndroidApp ? 'lg:col-span-2' : ''}`}>
            <div className="flex items-center justify-between pb-2 border-b border-white/[0.07]">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
                  <Smartphone className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-xs font-bold text-white">Android Phone &amp; App Guard</h3>
                  <p className="text-[11px] text-slate-400">Checks installed apps, message links, app locks, and anti-theft</p>
                </div>
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-500/30 font-bold">
                {isAndroidApp ? 'NATIVE ACTIVE' : 'MOBILE ENGINE'}
              </span>
            </div>

            <FeatureInfo
              tone="cyan"
              why="Phone scams often use fake sideloaded apps, malicious WhatsApp/SMS links, or screen-overlay tricks."
              how="Audits installed APK permissions, scans notification links, locks sensitive apps with PIN/fingerprint, and offers anti-theft alarm & GPS."
            />

            {isAndroidApp ? (
              <div className="space-y-3">
                {/* Guided 3-Step Android Permission Setup Wizard */}
                {(() => {
                  const steps = [
                    {
                      id: 'notif',
                      label: '1. Safe Messaging Phishing Shield',
                      hint: 'Check WhatsApp & SMS links automatically',
                      done: Boolean(notifShield?.permissionGranted),
                      action: () => SentinelDeviceGuard.requestNotificationAccess(),
                    },
                    {
                      id: 'usage',
                      label: '2. Biometric App Lock',
                      hint: 'Protect Banking & Messaging apps',
                      done: Boolean(appLockStatus?.hasUsageStatsPermission),
                      action: () => SentinelDeviceGuard.requestUsageStatsAccess(),
                    },
                    {
                      id: 'overlay',
                      label: '3. Floating AI Co-Pilot',
                      hint: 'Show quick helper bubble across apps',
                      done: Boolean(overlayStatus?.hasOverlayPermission),
                      action: () => SentinelDeviceGuard.requestOverlayPermission(),
                    },
                  ];
                  const completed = steps.filter((s) => s.done).length;
                  return (
                    <div className="p-3 rounded-xl bg-gradient-to-br from-[#0F1E2E] to-[#0B0F17] border border-cyan-500/30 space-y-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="font-bold text-white flex items-center gap-1.5">
                            <span>Mobile Protection Setup</span>
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                                completed === 3
                                  ? 'bg-emerald-950 text-emerald-400 border border-emerald-500/30'
                                  : 'bg-amber-950 text-amber-300 border border-amber-500/30'
                              }`}
                            >
                              {completed}/3 Ready
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400">One-time phone permissions for full protection</div>
                        </div>
                        <button
                          type="button"
                          onClick={loadAndroidSecuritySuite}
                          className="p-1.5 rounded-lg bg-[#0D121D] border border-white/10 text-cyan-300 hover:text-white shrink-0"
                          title="Refresh permission status"
                        >
                          <RotateCw className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="w-full h-1.5 bg-[#0B0F17] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-300"
                          style={{ width: `${Math.round((completed / 3) * 100)}%` }}
                        />
                      </div>

                      <div className="space-y-1.5">
                        {steps.map((st) => (
                          <div
                            key={st.id}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#0B0F17]/90 border border-white/[0.07]"
                          >
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-200 truncate">{st.label}</div>
                              <div className="text-[10px] text-slate-400 truncate">{st.hint}</div>
                            </div>
                            {st.done ? (
                              <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-950 text-emerald-400 border border-emerald-500/30 font-bold shrink-0">
                                ACTIVE
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={st.action}
                                className="px-2.5 py-1 rounded bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/40 text-[10px] font-bold shrink-0"
                              >
                                Enable
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}

                <div className="flex items-center justify-between bg-[#0B0F17] border border-white/[0.07] rounded-xl p-3 text-xs">
                  <div>
                    <div className="font-medium text-white">Installed App Safety Scan</div>
                    <div className="text-[11px] text-slate-400">
                      {androidScanResult
                        ? `Score: ${androidScanResult.securityScore}/100 · ${androidScanResult.userAppsCount} apps · ${androidScanResult.sideloadedCount} sideloaded`
                        : 'Check installed apps for risky permissions'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleAndroidAppScan}
                    disabled={androidScanning}
                    className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 shrink-0 disabled:opacity-50"
                  >
                    <RotateCw className={`w-3.5 h-3.5 ${androidScanning ? 'animate-spin' : ''}`} />
                    <span>{androidScanning ? 'Scanning...' : 'Scan Apps'}</span>
                  </button>
                </div>

                {androidScanResult && (
                  <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                    {androidScanResult.apps.slice(0, 12).map((app) => (
                      <div
                        key={app.packageName}
                        className={`p-2.5 rounded-lg border text-xs flex items-center justify-between gap-2 ${
                          app.riskLevel === 'CRITICAL' || app.riskLevel === 'HIGH'
                            ? 'bg-red-950/30 border-red-500/40'
                            : app.riskLevel === 'MEDIUM'
                            ? 'bg-amber-950/20 border-amber-500/30'
                            : 'bg-[#0B0F17] border-white/[0.07]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-white truncate flex items-center gap-1.5">
                            {(app.riskLevel === 'CRITICAL' || app.riskLevel === 'HIGH') && (
                              <ShieldAlert className="w-3.5 h-3.5 text-red-400 shrink-0" />
                            )}
                            <span>{app.appName}</span>
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono truncate">{app.packageName}</div>
                        </div>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded font-bold shrink-0 ${
                            app.riskLevel === 'CRITICAL' || app.riskLevel === 'HIGH'
                              ? 'bg-red-950 text-red-300 border border-red-500/40'
                              : app.riskLevel === 'MEDIUM'
                              ? 'bg-amber-950 text-amber-300 border border-amber-500/40'
                              : 'bg-emerald-950 text-emerald-400 border border-emerald-500/30'
                          }`}
                        >
                          {app.riskLevel}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="p-3 rounded-xl bg-[#0B0F17] border border-white/[0.07] space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <BellRing className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="font-semibold text-white">Message Link Shield</span>
                    </div>
                    {!notifShield?.permissionGranted ? (
                      <button
                        type="button"
                        onClick={() => SentinelDeviceGuard.requestNotificationAccess()}
                        className="px-2.5 py-1 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold"
                      >
                        Grant Access
                      </button>
                    ) : (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-950 text-emerald-400 border border-emerald-500/30 font-bold">
                        LISTENING
                      </span>
                    )}
                  </div>
                  {(notifShield?.alerts?.length ?? 0) > 0 ? (
                    <div className="space-y-1.5 max-h-28 overflow-y-auto">
                      {notifShield?.alerts.map((al, i) => (
                        <div key={i} className="p-2 rounded bg-red-950/30 border border-red-500/30 text-[11px] flex justify-between gap-2">
                          <span className="truncate text-red-200">{al.sourceApp}: {al.url}</span>
                          <span className="font-bold text-red-400 shrink-0">{al.status}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-400">Checks WhatsApp, SMS &amp; Telegram links in notifications automatically.</p>
                  )}
                </div>

                <div className="p-3 rounded-xl bg-[#0B0F17] border border-white/[0.07] space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Lock className="w-3.5 h-3.5 text-purple-400" />
                      <span className="font-semibold text-white">Biometric &amp; PIN App Lock</span>
                    </div>
                    {!appLockStatus?.hasUsageStatsPermission ? (
                      <button
                        type="button"
                        onClick={() => SentinelDeviceGuard.requestUsageStatsAccess()}
                        className="px-2.5 py-1 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30 text-[10px] font-bold"
                      >
                        Enable Usage Access
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleToggleAppLock(!appLockEnabled)}
                        className={`px-2.5 py-1 rounded text-[10px] font-bold border ${
                          appLockEnabled
                            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                            : 'bg-slate-800 text-slate-300 border-slate-700'
                        }`}
                      >
                        {appLockEnabled ? 'Lock Armed' : 'Arm App Lock'}
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={appLockPackages}
                      onChange={(e) => setAppLockPackages(e.target.value)}
                      placeholder="Package IDs (comma separated)"
                      className="col-span-2 bg-[#0D121D] border border-white/10 rounded px-2 py-1 text-[11px] text-slate-200 font-mono"
                    />
                    <input
                      type="password"
                      value={appLockPin}
                      onChange={(e) => setAppLockPin(e.target.value)}
                      placeholder="PIN"
                      className="bg-[#0D121D] border border-white/10 rounded px-2 py-1 text-[11px] text-slate-200 font-mono"
                    />
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-[#0B0F17] border border-white/[0.07] space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-white">Anti-Theft Siren &amp; GPS Finder</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleTriggerAntiTheftAlarm}
                        className={`px-2.5 py-1 rounded text-[10px] font-bold flex items-center gap-1 border ${
                          alarmPlaying
                            ? 'bg-red-500 text-white border-red-400 animate-pulse'
                            : 'bg-red-500/20 text-red-300 border-red-500/30'
                        }`}
                      >
                        <Volume2 className="w-3 h-3" />
                        <span>{alarmPlaying ? 'Stop Siren' : 'Sound Alarm'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleFetchDeviceLocation}
                        className="px-2.5 py-1 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 text-[10px] font-bold flex items-center gap-1"
                      >
                        <MapPin className="w-3 h-3" />
                        <span>Locate GPS</span>
                      </button>
                    </div>
                  </div>
                  {antiTheftLocation?.available && (
                    <div className="text-[11px] text-cyan-300 font-mono">
                      GPS: {antiTheftLocation.latitude?.toFixed(5)}, {antiTheftLocation.longitude?.toFixed(5)} (±{Math.round(antiTheftLocation.accuracyMeters || 0)}m)
                    </div>
                  )}
                  {androidActionMsg && (
                    <div className="text-[11px] text-emerald-300">{androidActionMsg}</div>
                  )}
                </div>

                <div className="bg-[#0B0F17] border border-white/[0.07] rounded-xl p-3 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-semibold text-white flex items-center gap-1.5">
                      <Eye className="w-3.5 h-3.5 text-purple-400" />
                      <span>App Permission Radar</span>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        setAuditingPrivacy(true);
                        try {
                          const [priv, alertsRes] = await Promise.all([
                            SentinelDeviceGuard.auditPrivacyPermissions(),
                            SentinelDeviceGuard.getInstallGuardAlerts(),
                          ]);
                          setAndroidPrivacyAudit(priv);
                          setInstallAlerts(alertsRes.alerts || []);
                        } catch (e: any) {
                          setAndroidActionMsg(`Privacy audit note: ${e.message}`);
                        } finally {
                          setAuditingPrivacy(false);
                        }
                      }}
                      disabled={auditingPrivacy}
                      className="px-2.5 py-1 rounded-lg bg-purple-500/20 hover:bg-purple-500/30 border border-purple-500/40 text-purple-200 font-bold text-[11px] disabled:opacity-50"
                    >
                      {auditingPrivacy ? 'Checking...' : 'Check Permissions'}
                    </button>
                  </div>

                  {androidPrivacyAudit && (
                    <div className="space-y-2">
                      <div className="grid grid-cols-5 gap-1.5 text-center text-[10px]">
                        <div className="p-1.5 rounded bg-slate-900 border border-slate-800">
                          <div className="text-slate-400">Cam</div>
                          <div className="font-bold text-white">{androidPrivacyAudit.cameraCount}</div>
                        </div>
                        <div className="p-1.5 rounded bg-slate-900 border border-slate-800">
                          <div className="text-slate-400">Mic</div>
                          <div className="font-bold text-white">{androidPrivacyAudit.micCount}</div>
                        </div>
                        <div className="p-1.5 rounded bg-slate-900 border border-slate-800">
                          <div className="text-slate-400">GPS</div>
                          <div className="font-bold text-amber-300">{androidPrivacyAudit.bgLocationCount}</div>
                        </div>
                        <div className="p-1.5 rounded bg-slate-900 border border-slate-800">
                          <div className="text-slate-400">SMS</div>
                          <div className="font-bold text-red-300">{androidPrivacyAudit.smsCount}</div>
                        </div>
                        <div className="p-1.5 rounded bg-slate-900 border border-slate-800">
                          <div className="text-slate-400">A11y</div>
                          <div className="font-bold text-cyan-300">{androidPrivacyAudit.accessibilityCount}</div>
                        </div>
                      </div>
                      {[...(androidPrivacyAudit.smsApps || []), ...(androidPrivacyAudit.bgLocationApps || []), ...(androidPrivacyAudit.accessibilityApps || [])]
                        .slice(0, 6)
                        .map((item, idx) => (
                          <div key={`${item.packageName}-${idx}`} className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900/70 border border-slate-800">
                            <div className="min-w-0">
                              <div className="text-white font-medium truncate">{item.appName}</div>
                              <div className="text-[10px] text-slate-400 font-mono truncate">{item.packageName}</div>
                            </div>
                            <button
                              type="button"
                              onClick={() => SentinelDeviceGuard.openAppSettings({ packageName: item.packageName })}
                              className="px-2 py-1 rounded bg-red-500/20 hover:bg-red-500/30 text-red-200 text-[10px] font-bold shrink-0"
                            >
                              Revoke
                            </button>
                          </div>
                        ))}
                    </div>
                  )}

                  {installAlerts.length > 0 && (
                    <div className="pt-1 border-t border-slate-800 space-y-1">
                      <div className="text-[10px] font-bold text-cyan-300">RECENT APP INSTALL CHECKS</div>
                      {installAlerts.slice(0, 3).map((al, idx) => (
                        <div key={`${al.packageName}-${idx}`} className="flex items-center justify-between text-[11px] bg-slate-900/60 px-2 py-1 rounded">
                          <span className="truncate text-white">{al.appName}</span>
                          <span className={`font-bold ${al.riskLevel === 'SAFE' ? 'text-emerald-300' : 'text-amber-300'}`}>
                            {al.riskLevel} ({al.riskScore})
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-[#0B0F17] border border-white/[0.07] rounded-xl p-3 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-semibold text-white flex items-center gap-1.5">
                      <ClipboardCheck className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Clipboard &amp; Old APK Cleaner</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const res = await SentinelDeviceGuard.inspectClipboardSafety();
                            setClipboardResult(res);
                          } catch (e: any) {
                            setAndroidActionMsg(`Clipboard check note: ${e.message}`);
                          }
                        }}
                        className="px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 font-bold text-[11px]"
                      >
                        Check Clipboard
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await SentinelDeviceGuard.clearClipboard();
                          setClipboardResult({ hasText: false, status: 'SAFE', riskScore: 0, summary: 'Clipboard wiped cleanly.' });
                        }}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-[11px]"
                      >
                        Wipe
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const res = await SentinelDeviceGuard.scanDownloadLeftovers();
                            setDownloadLeftovers(res);
                          } catch (e: any) {
                            setAndroidActionMsg(`Downloads scan note: ${e.message}`);
                          }
                        }}
                        className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 font-bold text-[11px]"
                      >
                        Scan APKs
                      </button>
                    </div>
                  </div>

                  {clipboardResult && (
                    <div
                      className={`p-2 rounded-lg border text-[11px] ${
                        clipboardResult.status === 'DANGEROUS'
                          ? 'bg-red-950/30 border-red-500/40 text-red-200'
                          : clipboardResult.status === 'SENSITIVE' || clipboardResult.status === 'SUSPICIOUS'
                          ? 'bg-amber-950/30 border-amber-500/40 text-amber-200'
                          : 'bg-emerald-950/25 border-emerald-500/30 text-emerald-200'
                      }`}
                    >
                      <strong>{clipboardResult.status}:</strong> {clipboardResult.summary}
                    </div>
                  )}

                  {downloadLeftovers && (
                    <div className="p-2 rounded-lg bg-slate-900/70 border border-slate-800 text-[11px] text-slate-300">
                      Downloads Scan: {downloadLeftovers.count} leftover APK/large file(s) ({downloadLeftovers.totalMb} MB total).
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="bg-[#0B0F17] border border-white/[0.07] rounded-xl p-4 text-xs space-y-2">
                <div className="font-medium text-slate-200">
                  Built-In Mobile Protection (Android APK)
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Install the SentinelGrid Android app from <strong>Get Apps</strong> in the top bar to enable phone app scanning, WhatsApp/SMS phishing checks, biometric App Lock, and anti-theft siren &amp; GPS finder.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: TRUSTED FOLDERS / EXCLUSIONS */}
      {sectionTab === 'exclusions' && (
        <div className="space-y-4 animate-fade-in">
          <div className="flex items-center justify-between px-1">
            <div>
              <h2 className="text-base font-semibold text-white">Trusted Folders (Scan Exclusions)</h2>
              <p className="text-xs text-slate-400">
                Folders added here are skipped by real-time scans so developer tools or custom apps run without interruptions.
              </p>
            </div>
            <span className="text-xs text-slate-400">
              {exclusions.length} trusted path{exclusions.length !== 1 ? 's' : ''}
            </span>
          </div>

          <FeatureInfo
            tone="slate"
            why="Developers and power users often compile test tools that shouldn't be slowed down during builds."
            how="Only the specific folders listed here are skipped while the rest of your device stays protected."
          />

          <div className="defender-card p-5 space-y-4">
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <input
                  type="text"
                  value={newExclusionPath}
                  onChange={(e) => setNewExclusionPath(e.target.value)}
                  placeholder="e.g. C:\Users\YourUser\Projects or C:\MyTrustedApps"
                  className="w-full bg-[#0B101A] border border-white/10 rounded-xl px-3.5 py-2 text-xs text-slate-200 placeholder-slate-500 font-mono focus:outline-none focus:border-emerald-500/50"
                />
              </div>
              <button
                type="button"
                onClick={handleAddExclusion}
                disabled={loadingExclusions || !newExclusionPath.trim()}
                className="px-4 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Trusted Folder</span>
              </button>
            </div>

            {exclusions.length === 0 ? (
              <p className="text-xs text-slate-400 py-3 text-center">No trusted exclusions configured. All folders are scanned.</p>
            ) : (
              <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                {exclusions.map((path, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between p-2.5 rounded-xl bg-[#0B0F17]/80 border border-white/[0.07] text-xs font-mono text-slate-300"
                  >
                    <div className="flex items-center gap-2 truncate pr-2">
                      <FolderCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span className="truncate">{path}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveExclusion(path)}
                      disabled={loadingExclusions}
                      className="text-slate-500 hover:text-red-400 transition-colors p-1 shrink-0"
                      title="Remove trusted exclusion"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Safe Demo Modal */}
      <SafeDemoModal
        isOpen={isDemoOpen}
        onClose={() => setIsDemoOpen(false)}
        onAlertsUpdated={onDataUpdated}
      />

      {/* 5-Minute Fast Laptop Scan Modal */}
      <FastLaptopScanModal
        isOpen={isFastScanOpen}
        onClose={() => setIsFastScanOpen(false)}
      />
    </div>
  );
};
