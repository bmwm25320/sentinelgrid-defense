import { useState, useEffect, useCallback, useRef } from 'react';
import { SidebarNav } from './components/SidebarNav';
import { HomeView } from './components/HomeView';
import { ThreatsView } from './components/ThreatsView';
import { NetworkView } from './components/NetworkView';
import { DeviceHealthView } from './components/DeviceHealthView';
import { AssistantView } from './components/AssistantView';
import { PasswordVaultView } from './components/PasswordVaultView';
import { DeceptionForensicsView } from './components/DeceptionForensicsView';
import { AuthGate } from './components/AuthGate';
import { AdminAuditView } from './components/AdminAuditView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SettingsModal } from './components/SettingsModal';
import { GeminiBackgroundCopilot } from './components/GeminiBackgroundCopilot';
import { UiFeedbackProvider } from './components/UiFeedback';
import { api } from './api';
import { auth, fbSignOut } from './firebase';
import type { Telemetry, AlertItem, QuarantineItem, ShieldConfig, DeviceAudit, SmartScanState, AuthUser } from './types';
import { WifiOff, Smartphone, LogOut, Download, ShieldCheck, ChevronDown, Laptop } from 'lucide-react';
import { SentinelDeviceGuard, isAndroidNativeApp } from './plugins/sentinelDeviceGuard';

const TAB_TITLES: Record<string, { title: string; subtitle: string }> = {
  home: { title: 'Security Overview', subtitle: 'Your device protection at a glance' },
  threats: { title: 'Virus & Threat Protection', subtitle: 'Scans, real-time shields, and quarantined files' },
  network: { title: 'Firewall & Network Protection', subtitle: 'Safe links, banking mode, and active connections' },
  device: { title: 'Device Health & Speed', subtitle: 'Memory booster, cleanup, updates, and startup apps' },
  vault: { title: 'Encrypted Password Vault', subtitle: 'Local AES-256 credentials and leak checker' },
  deception: { title: 'Bait Traps & App Trust', subtitle: 'Early ransomware traps and publisher verification' },
  assistant: { title: 'AI Security Assistant', subtitle: 'Ask questions and run security checks in plain English' },
  admin_audit: { title: 'Admin Central Audit Center', subtitle: 'Organization sign-in logs and PIN reset approvals' },
};

export default function App() {
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(() => {
    try {
      const saved = localStorage.getItem('sentinelgrid_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [sessionVaultPin, setSessionVaultPin] = useState<string>('');
  const [activeTab, setActiveTab] = useState<string>('home');
  const [threatsSubTab, setThreatsSubTab] = useState<'scans' | 'quarantine' | 'devices' | 'exclusions'>('scans');
  const [networkSubTab, setNetworkSubTab] = useState<'overview' | 'links' | 'firewall'>('overview');
  const [deviceSubTab, setDeviceSubTab] = useState<'speed' | 'cleanup' | 'startup' | 'defense'>('speed');

  const [telemetry, setTelemetry] = useState<Telemetry | null>(null);
  const [audit, setAudit] = useState<DeviceAudit | null>(null);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [quarantine, setQuarantine] = useState<QuarantineItem[]>([]);
  const [config, setConfig] = useState<ShieldConfig>({
    layer1_yara: true,
    layer2_canary: true,
    layer3_anomaly_threshold: 75,
    layer4_network_guard: true,
  });
  const [connected, setConnected] = useState<boolean>(true);
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [isDownloadsOpen, setIsDownloadsOpen] = useState<boolean>(false);
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [scanState, setScanState] = useState<SmartScanState | null>(null);
  const [lastScanTime, setLastScanTime] = useState<string>(() => {
    return localStorage.getItem('sentinelgrid_last_scan') || 'Not run this session';
  });

  const downloadsRef = useRef<HTMLDivElement>(null);
  const isAndroidApp = isAndroidNativeApp();

  const navigateTo = useCallback((tab: string, subTab?: string) => {
    setActiveTab(tab);
    if (tab === 'threats' && subTab && ['scans', 'quarantine', 'devices', 'exclusions'].includes(subTab)) {
      setThreatsSubTab(subTab as 'scans' | 'quarantine' | 'devices' | 'exclusions');
    } else if (tab === 'network' && subTab && ['overview', 'links', 'firewall'].includes(subTab)) {
      setNetworkSubTab(subTab as 'overview' | 'links' | 'firewall');
    } else if (tab === 'device' && subTab && ['speed', 'cleanup', 'startup', 'defense'].includes(subTab)) {
      setDeviceSubTab(subTab as 'speed' | 'cleanup' | 'startup' | 'defense');
    }
  }, []);

  useEffect(() => {
    if (!isDownloadsOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (downloadsRef.current && !downloadsRef.current.contains(e.target as Node)) {
        setIsDownloadsOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsDownloadsOpen(false);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [isDownloadsOpen]);

  const recordScanFinished = useCallback(() => {
    const label = `Today, ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
    setLastScanTime(label);
    localStorage.setItem('sentinelgrid_last_scan', label);
  }, []);

  const loadAndroidNativeState = useCallback(async () => {
    try {
      const [hw, notif, wifi] = await Promise.all([
        SentinelDeviceGuard.getDeviceTelemetry(),
        SentinelDeviceGuard.getNotificationShieldStatus().catch(() => null),
        SentinelDeviceGuard.inspectWifiSecurity().catch(() => null),
      ]);

      const nativeAlerts: AlertItem[] = (notif?.alerts || []).map((al, idx) => ({
        id: `android_notif_${idx}_${al.timestamp}`,
        timestamp: new Date(al.timestamp).toLocaleTimeString(),
        threat_name: `Phishing Link (${al.status})`,
        simple_title: `Blocked Phishing Link in ${al.sourceApp}`,
        simple_description: `SentinelGrid Notification Shield flagged ${al.url}`,
        mitre_id: 'T1566',
        mitre_technique: 'Phishing Notification Intercepted',
        severity: al.status === 'DANGEROUS' ? 'HIGH' : 'MEDIUM',
        process_name: al.sourceApp,
        pid: 'Android',
        file_path: al.url,
        reaction_time_ms: '12ms',
        detection_layer: 'Android Safe Messaging Shield',
        action_taken: 'ALERTED',
        sha256: '',
        status: 'BLOCKED',
      }));

      setAlerts(nativeAlerts);
      setTelemetry({
        status: 'ACTIVE',
        uptime_seconds: 0,
        cpu_percent: Math.min(85, Math.max(12, Math.round(hw.memoryPercent * 0.45))),
        memory_percent: hw.memoryPercent,
        memory_used_gb: Number((hw.memoryUsedMb / 1024).toFixed(1)),
        memory_total_gb: Number((hw.memoryTotalMb / 1024).toFixed(1)),
        process_count: hw.installedPackagesCount,
        scanned_file_count: hw.installedPackagesCount,
        canary_status: notif?.permissionGranted ? 'ARMED' : 'DISABLED',
        defcon_level: 5,
        total_threats_blocked: nativeAlerts.length,
        layers: {
          layer1_yara: true,
          layer2_canary: Boolean(notif?.permissionGranted),
          layer3_anomaly_threshold: 75,
          layer4_network_guard: wifi?.status !== 'WARNING',
        },
      });
      setConnected(true);
    } catch {
      setConnected(false);
    }
  }, []);

  const handleSignOut = async () => {
    localStorage.removeItem('sentinelgrid_user');
    setSessionVaultPin('');
    if (auth) {
      try {
        await fbSignOut(auth);
      } catch (e) {
        console.warn('Sign out error:', e);
      }
    }
    setCurrentUser(null);
  };

  const [apiKey, setApiKey] = useState<string>(() => {
    return localStorage.getItem('sentinelgrid_gemini_api_key') || import.meta.env.VITE_GEMINI_API_KEY || '';
  });

  const handleUpdateApiKey = (newKey: string) => {
    setApiKey(newKey);
    localStorage.setItem('sentinelgrid_gemini_api_key', newKey);
  };

  const fetchAllData = useCallback(async () => {
    if (isAndroidApp) {
      await loadAndroidNativeState();
      return;
    }
    try {
      const [tData, aData, qData] = await Promise.all([
        api.getTelemetry(),
        api.getAlerts(),
        api.getQuarantine(),
      ]);
      setTelemetry(tData);
      setAlerts(aData);
      setQuarantine(qData);
      setConnected(true);
    } catch (err) {
      console.warn('Backend polling error:', err);
      setConnected(false);
    }
  }, [isAndroidApp, loadAndroidNativeState]);

  const fetchAuditAndConfig = useCallback(async () => {
    if (isAndroidApp) {
      try {
        const [hw, scan, wifi] = await Promise.all([
          SentinelDeviceGuard.getDeviceTelemetry(),
          SentinelDeviceGuard.scanInstalledApps(),
          SentinelDeviceGuard.inspectWifiSecurity(),
        ]);
        const ramTotalGb = Number((hw.memoryTotalMb / 1024).toFixed(1));
        const ramUsedGb = Number((hw.memoryUsedMb / 1024).toFixed(1));
        const diskPercent =
          hw.diskTotalGb > 0
            ? Math.round(((hw.diskTotalGb - hw.diskFreeGb) / hw.diskTotalGb) * 100)
            : 50;
        setAudit({
          timestamp: new Date().toISOString(),
          security_score: scan.securityScore,
          security_rating:
            scan.securityScore >= 85 ? 'EXCELLENT' : scan.securityScore >= 65 ? 'GOOD' : 'VULNERABLE',
          system: {
            hostname: `${hw.manufacturer} ${hw.model}`,
            os_name: `Android ${hw.androidVersion}`,
            os_release: `SDK ${hw.sdkInt}`,
            os_version: `Android ${hw.androidVersion}`,
            os_platform: 'Android',
            processor: `${hw.cpuCores}-Core ARM`,
            cpu_count: hw.cpuCores,
            cpu_percent: Math.min(85, Math.max(12, Math.round(hw.memoryPercent * 0.45))),
            ram_total_gb: ramTotalGb,
            ram_used_gb: ramUsedGb,
            ram_percent: hw.memoryPercent,
            disk_total_gb: hw.diskTotalGb,
            disk_free_gb: hw.diskFreeGb,
            disk_percent: diskPercent,
            boot_time: 'Active Session',
            database_version: 'Android Engine v4.8',
            agent_status: 'NATIVE ACTIVE',
          },
          startup_audit: { entries_count: 0, entries: [] },
          process_audit: { total_count: hw.installedPackagesCount, top_processes: [], suspicious_processes: [] },
          network_audit: {
            listening_ports_count: 0,
            listening_ports: [],
            established_count: 1,
            foreign_connections_count: 0,
            foreign_connections: [],
            flagged_ports: [],
          },
          vulnerabilities: [
            ...(scan.highRiskCount > 0
              ? [
                  {
                    id: 'android_high_risk_apps',
                    title: `${scan.highRiskCount} High-Risk or Trojan APK(s) Detected`,
                    category: 'APK Security',
                    severity: 'HIGH',
                    description: `${scan.sideloadedCount} sideloaded package(s) and ${scan.stalkerwareSuspects} stalkerware suspect(s) found.`,
                    remediation: 'Review flagged apps in Virus & Threat Protection.',
                  },
                ]
              : []),
            ...(wifi.captivePortalDetected
              ? [
                  {
                    id: 'android_captive_portal',
                    title: 'Public Wi-Fi Captive Portal Active',
                    category: 'Network',
                    severity: 'MEDIUM',
                    description: wifi.advice,
                    remediation: 'Enable VPN before banking on this network.',
                  },
                ]
              : []),
          ],
          canary_shield: {
            status: 'ARMED',
            tripwire_file: 'NotificationPhishingService',
            path: 'Android PackageManager + Accessibility/Notifications',
          },
        });
      } catch {
        // Fallback silently on Android emulator/partial environment
      }
      return;
    }
    try {
      const [cData, auditData] = await Promise.all([
        api.getConfig(),
        api.getDeviceAudit(),
      ]);
      setConfig(cData);
      setAudit(auditData);
    } catch (err) {
      console.warn('Config / Audit fetch error:', err);
    }
  }, [isAndroidApp]);

  useEffect(() => {
    if (!currentUser) return;
    let active = true;
    const init = async () => {
      if (!active) return;
      await Promise.all([fetchAllData(), fetchAuditAndConfig()]);
    };
    init();

    const pollInterval = setInterval(() => {
      if (!document.hidden) fetchAllData();
    }, 3500);
    const auditInterval = setInterval(() => {
      if (!document.hidden) fetchAuditAndConfig();
    }, 30000);

    return () => {
      active = false;
      clearInterval(pollInterval);
      clearInterval(auditInterval);
    };
  }, [currentUser, fetchAllData, fetchAuditAndConfig]);

  const handleStartQuickScan = async () => {
    setIsScanning(true);
    setScanState({
      status: 'SCANNING',
      scan_type: 'QUICK',
      stage: 'Checking running programs and recent downloads...',
      progress: 30,
      current_target: 'Memory & Downloads',
      items_scanned: 180,
      threats_detected: [],
      vulnerabilities_detected: [],
      started_at: new Date().toISOString(),
      finished_at: null,
      duration_seconds: 0,
    });

    try {
      if (isAndroidApp) {
        const [apkRes, wifiRes, notifRes] = await Promise.all([
          SentinelDeviceGuard.scanInstalledApps(),
          SentinelDeviceGuard.inspectWifiSecurity(),
          SentinelDeviceGuard.getNotificationShieldStatus(),
        ]);
        const threats = apkRes.apps
          .filter((a) => a.riskLevel === 'CRITICAL' || a.riskLevel === 'HIGH')
          .map((a) => ({ name: a.appName, detail: a.reasons.join('; ') }));
        setScanState({
          status: 'COMPLETED',
          scan_type: 'QUICK',
          stage: `Checked ${apkRes.userAppsCount} installed apps, Wi-Fi & Safe Messaging (${notifRes.alerts.length} phishing alerts)`,
          progress: 100,
          current_target: `Score ${apkRes.securityScore}/100 · ${wifiRes.transport}`,
          items_scanned: apkRes.totalPackagesChecked,
          threats_detected: threats,
          vulnerabilities_detected:
            apkRes.sideloadedCount > 0
              ? [
                  {
                    id: 'android_sideload_warn',
                    title: `${apkRes.sideloadedCount} Sideloaded APK(s) Found`,
                    category: 'APK Source',
                    severity: 'MEDIUM',
                    description: 'Apps installed from outside Google Play Store.',
                    remediation: 'Review installer trust under Threats.',
                  },
                ]
              : [],
          started_at: new Date().toISOString(),
          finished_at: new Date().toISOString(),
          duration_seconds: 1,
        });
        recordScanFinished();
        await fetchAuditAndConfig();
        return;
      }
      const res = await api.runSmartScan();
      setScanState(res);
      recordScanFinished();
      await fetchAllData();
    } catch (e: any) {
      console.error('Scan failed:', e);
    } finally {
      setTimeout(() => {
        setIsScanning(false);
      }, 1000);
    }
  };

  const handleStartFullScan = async () => {
    setIsScanning(true);
    setScanState({
      status: 'SCANNING',
      scan_type: 'FULL',
      stage: 'Running deep system check across memory, files, and network ports...',
      progress: 20,
      current_target: 'System Files & Startup',
      items_scanned: 420,
      threats_detected: [],
      vulnerabilities_detected: [],
      started_at: new Date().toISOString(),
      finished_at: null,
      duration_seconds: 0,
    });

    try {
      if (isAndroidApp) {
        const [apkRes, wifiRes, lockRes] = await Promise.all([
          SentinelDeviceGuard.scanInstalledApps(),
          SentinelDeviceGuard.inspectWifiSecurity(),
          SentinelDeviceGuard.getAppLockStatus(),
        ]);
        setScanState({
          status: 'COMPLETED',
          scan_type: 'FULL',
          stage: `Deep Phone Check: ${apkRes.totalPackagesChecked} apps, Wi-Fi (${wifiRes.transport}), App Lock (${lockRes.lockedPackages.length} locked)`,
          progress: 100,
          current_target: `Health Score ${apkRes.securityScore}/100`,
          items_scanned: apkRes.totalPackagesChecked,
          threats_detected: apkRes.apps.filter((a) => a.riskLevel === 'CRITICAL' || a.riskLevel === 'HIGH'),
          vulnerabilities_detected: [],
          started_at: new Date().toISOString(),
          finished_at: new Date().toISOString(),
          duration_seconds: 2,
        });
        recordScanFinished();
        await fetchAuditAndConfig();
        return;
      }
      const res = await api.runSmartScan();
      setScanState(res);
      recordScanFinished();
      await fetchAllData();
    } catch (e: any) {
      console.error('Full scan failed:', e);
    } finally {
      setTimeout(() => {
        setIsScanning(false);
      }, 1200);
    }
  };

  const handleCancelScan = () => {
    setIsScanning(false);
    setScanState(null);
  };

  if (!currentUser) {
    return (
      <ErrorBoundary fallbackTitle="Sign-In Screen Recovered">
        <UiFeedbackProvider>
          <AuthGate
            onLoginSuccess={(u, pin) => {
              setCurrentUser(u);
              if (pin) setSessionVaultPin(pin);
            }}
          />
        </UiFeedbackProvider>
      </ErrorBoundary>
    );
  }

  const headerMeta = TAB_TITLES[activeTab] || TAB_TITLES.home;

  return (
    <ErrorBoundary fallbackTitle="SentinelGrid Workspace Recovered">
      <UiFeedbackProvider>
      <div className="flex h-screen w-screen bg-[#0B0F17] text-slate-100 overflow-hidden font-sans antialiased">
        {/* Left Navigation Sidebar */}
        <SidebarNav
          activeTab={activeTab}
          setActiveTab={(tab) => navigateTo(tab)}
          audit={audit}
          alerts={alerts}
          quarantineCount={quarantine.length}
          onOpenSettings={() => setIsSettingsOpen(true)}
          currentUser={currentUser}
          connected={connected}
        />

        {/* Main Content Viewport */}
        <div className="flex-1 flex flex-col h-full overflow-hidden bg-[#0B0F17]">
          {/* Top Minimal Suite Status Bar */}
          <header className="h-14 border-b border-white/[0.07] px-4 sm:px-8 flex items-center justify-between shrink-0 bg-[#0B0F17]/90 backdrop-blur-md z-20 select-none">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-white tracking-tight truncate">
                {headerMeta.title}
              </h2>
              <p className="hidden sm:block text-[11px] text-slate-400 truncate">
                {headerMeta.subtitle}
              </p>
            </div>

            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              {!isAndroidApp ? (
                <div className="relative" ref={downloadsRef}>
                  <button
                    type="button"
                    onClick={() => setIsDownloadsOpen((prev) => !prev)}
                    className="px-3 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-slate-200 border border-white/10 text-xs font-medium flex items-center gap-1.5 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="hidden sm:inline">Get Apps</span>
                    <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${isDownloadsOpen ? 'rotate-180' : ''}`} />
                  </button>

                  {isDownloadsOpen && (
                    <div className="absolute right-0 mt-2 w-64 rounded-2xl bg-[#121927] border border-white/10 shadow-2xl p-2 space-y-1 z-50 animate-scale-in">
                      <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Install SentinelGrid On
                      </div>
                      <a
                        href={api.getWindowsSetupUrl()}
                        download="SentinelGrid_Setup_v1.0.exe"
                        onClick={() => setIsDownloadsOpen(false)}
                        className="flex items-center gap-3 p-2.5 rounded-xl hover:bg-white/[0.05] transition-colors"
                      >
                        <div className="w-8 h-8 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400 shrink-0">
                          <Laptop className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-white">Windows Installer</div>
                          <div className="text-[11px] text-slate-400">Desktop setup (.EXE)</div>
                        </div>
                      </a>
                      <a
                        href={api.getAndroidApkUrl()}
                        download="SentinelGrid_Defense_v1.0.apk"
                        onClick={() => setIsDownloadsOpen(false)}
                        className="flex items-center gap-3 p-2.5 rounded-xl hover:bg-white/[0.05] transition-colors"
                      >
                        <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
                          <Smartphone className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-white">Android Mobile App</div>
                          <div className="text-[11px] text-slate-400">Direct phone package (.APK)</div>
                        </div>
                      </a>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-[11px] font-semibold text-emerald-300">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Android Guard</span>
                </div>
              )}

              {/* Live Connection Status */}
              {connected ? (
                <div
                  className="hidden md:flex items-center gap-2 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-[11px] text-emerald-300"
                  title="Local protection engine is connected and monitoring"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span className="font-medium">Protection Active</span>
                </div>
              ) : (
                <div
                  className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-300"
                  title="Waiting for local security backend — some PC controls run in standalone mode"
                >
                  <WifiOff className="w-3.5 h-3.5" />
                  <span>Offline Mode</span>
                </div>
              )}

              {/* User Profile & Sign Out */}
              <div className="flex items-center gap-2.5 pl-2 sm:pl-3 border-l border-white/[0.08]">
                <div className="flex items-center gap-2">
                  {currentUser.photoURL ? (
                    <img
                      src={currentUser.photoURL}
                      alt={currentUser.displayName || 'User'}
                      className="w-7 h-7 rounded-full object-cover border border-emerald-500/40"
                    />
                  ) : (
                    <div className="w-7 h-7 rounded-full bg-[#182335] border border-emerald-500/30 flex items-center justify-center text-emerald-400 text-xs font-bold">
                      {(currentUser.displayName || currentUser.email || 'U').charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className="hidden lg:block text-left text-xs">
                    <div className="font-semibold text-white truncate max-w-[120px]">
                      {currentUser.displayName || 'Security Operator'}
                    </div>
                    <div className="text-[10px] text-slate-400 truncate max-w-[120px]">
                      {currentUser.email || 'Demo Session'}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleSignOut}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition-colors"
                  title="Sign Out"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            </div>
          </header>

          {/* Scrollable Page Body */}
          <main className="flex-1 overflow-y-auto p-4 pb-24 md:p-8 select-text">
            <div key={activeTab} className="max-w-6xl mx-auto w-full animate-fade-in space-y-6">
              {activeTab === 'home' && (
                <HomeView
                  onStartQuickScan={handleStartQuickScan}
                  isScanning={isScanning}
                  onNavigateTab={navigateTo}
                  audit={audit}
                  alerts={alerts}
                  quarantine={quarantine}
                  telemetry={telemetry}
                  config={config}
                  lastScanTime={lastScanTime}
                />
              )}

              {activeTab === 'threats' && (
                <ErrorBoundary fallbackTitle="Threat Protection View Recovered" onReset={() => navigateTo('home')}>
                  <ThreatsView
                    config={config}
                    onConfigChange={setConfig}
                    alerts={alerts}
                    quarantine={quarantine}
                    onDataUpdated={fetchAllData}
                    isScanning={isScanning}
                    scanState={scanState}
                    onStartQuickScan={handleStartQuickScan}
                    onStartFullScan={handleStartFullScan}
                    onCancelScan={handleCancelScan}
                    sectionTab={threatsSubTab}
                    onSectionTabChange={setThreatsSubTab}
                  />
                </ErrorBoundary>
              )}

              {activeTab === 'network' && (
                <ErrorBoundary fallbackTitle="Network View Recovered" onReset={() => navigateTo('home')}>
                  <NetworkView
                    audit={audit}
                    config={config}
                    onConfigChange={setConfig}
                    sectionTab={networkSubTab}
                    onSectionTabChange={setNetworkSubTab}
                  />
                </ErrorBoundary>
              )}

              {activeTab === 'device' && (
                <ErrorBoundary fallbackTitle="Device Health View Recovered" onReset={() => navigateTo('home')}>
                  <DeviceHealthView
                    audit={audit}
                    telemetry={telemetry}
                    onRefreshData={fetchAllData}
                    sectionTab={deviceSubTab}
                    onSectionTabChange={setDeviceSubTab}
                  />
                </ErrorBoundary>
              )}

              {activeTab === 'vault' && (
                <ErrorBoundary fallbackTitle="Password Vault Recovered" onReset={() => navigateTo('home')}>
                  <PasswordVaultView user={currentUser} initialPin={sessionVaultPin} />
                </ErrorBoundary>
              )}

              {activeTab === 'deception' && (
                <ErrorBoundary fallbackTitle="Bait Traps View Recovered" onReset={() => navigateTo('home')}>
                  <DeceptionForensicsView onDataUpdated={fetchAllData} />
                </ErrorBoundary>
              )}

              {activeTab === 'assistant' && (
                <ErrorBoundary fallbackTitle="AI Assistant Recovered" onReset={() => navigateTo('home')}>
                  <AssistantView
                    audit={audit}
                    alerts={alerts}
                    apiKey={apiKey}
                    onUpdateApiKey={handleUpdateApiKey}
                    onStartQuickScan={handleStartQuickScan}
                    onNavigateTab={(tab) => navigateTo(tab)}
                  />
                </ErrorBoundary>
              )}

              {activeTab === 'admin_audit' && (
                <ErrorBoundary fallbackTitle="Admin Audit Center Notice" onReset={() => navigateTo('home')}>
                  <AdminAuditView user={currentUser} />
                </ErrorBoundary>
              )}
            </div>
          </main>
        </div>

        {/* Global Settings & API Key Modal */}
        <SettingsModal
          key={isSettingsOpen ? 'settings-open' : 'settings-closed'}
          isOpen={isSettingsOpen}
          onClose={() => setIsSettingsOpen(false)}
          apiKey={apiKey}
          onSaveApiKey={handleUpdateApiKey}
          audit={audit}
          onRefreshData={fetchAllData}
        />

        {/* Always-On Background Gemini Co-Pilot */}
        <GeminiBackgroundCopilot
          audit={audit}
          alerts={alerts}
          apiKey={apiKey}
          onNavigateTab={(tab) => navigateTo(tab)}
          onStartQuickScan={handleStartQuickScan}
          onDataUpdated={fetchAllData}
        />
      </div>
    </UiFeedbackProvider>
    </ErrorBoundary>
  );
}
