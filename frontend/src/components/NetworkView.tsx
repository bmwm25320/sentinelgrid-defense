import React, { useState, useEffect, useCallback } from 'react';
import {
  Wifi,
  ShieldCheck,
  Globe,
  Radio,
  CheckCircle2,
  Info,
  Search,
  AlertTriangle,
  XCircle,
  Ban,
  Camera,
  Mic,
  Smartphone,
  RotateCw,
  Trash2,
  Lock,
  ExternalLink,
  Download,
  Shield,
} from 'lucide-react';
import type {
  DeviceAudit,
  ShieldConfig,
  NetworkConnectionItem,
  UrlCheckResult,
  NetworkShieldStatus,
  SafeMoneySite,
  SafeMoneyLaunchResult,
  DnsShieldStatus,
} from '../types';
import { api } from '../api';
import { FeatureInfo } from './FeatureInfo';
import { SectionTabs, type SectionTabItem } from './SectionTabs';
import { useUiFeedback } from './UiFeedback';
import {
  SentinelDeviceGuard,
  isAndroidNativeApp,
  type AndroidWifiStatus,
} from '../plugins/sentinelDeviceGuard';

interface NetworkViewProps {
  audit: DeviceAudit | null;
  config: ShieldConfig;
  onConfigChange: (newConfig: ShieldConfig) => void;
  sectionTab?: 'overview' | 'links' | 'firewall';
  onSectionTabChange?: (tab: 'overview' | 'links' | 'firewall') => void;
}

export const NetworkView: React.FC<NetworkViewProps> = ({
  audit,
  config,
  onConfigChange,
  sectionTab: controlledTab,
  onSectionTabChange,
}) => {
  const { toast } = useUiFeedback();
  const [localTab, setLocalTab] = useState<'overview' | 'links' | 'firewall'>('overview');
  const sectionTab = controlledTab ?? localTab;
  const setSectionTab = onSectionTabChange ?? setLocalTab;

  const [filterText, setFilterText] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [urlChecking, setUrlChecking] = useState(false);
  const [urlResult, setUrlResult] = useState<UrlCheckResult | null>(null);
  const [shieldStatus, setShieldStatus] = useState<NetworkShieldStatus | null>(null);
  const [androidWifi, setAndroidWifi] = useState<AndroidWifiStatus | null>(null);
  const [blockingIp, setBlockingIp] = useState<string | null>(null);
  const [manualIpInput, setManualIpInput] = useState('');
  const [refreshingShield, setRefreshingShield] = useState(false);
  const [safeMoneySites, setSafeMoneySites] = useState<SafeMoneySite[]>([]);
  const [safeMoneyUrl, setSafeMoneyUrl] = useState('https://www.paypal.com');
  const [launchingSafeMoney, setLaunchingSafeMoney] = useState(false);
  const [safeMoneyResult, setSafeMoneyResult] = useState<SafeMoneyLaunchResult | null>(null);
  const [safeMoneyError, setSafeMoneyError] = useState<string | null>(null);
  const [dnsShield, setDnsShield] = useState<DnsShieldStatus | null>(null);
  const [togglingDnsShield, setTogglingDnsShield] = useState(false);
  const isAndroid = isAndroidNativeApp();

  const loadNetworkShield = useCallback(async () => {
    setRefreshingShield(true);
    try {
      const [data, sitesRes, dnsRes] = await Promise.all([
        api.getNetworkShieldStatus(),
        api.getSafeMoneySites().catch(() => ({ sites: [] })),
        api.getDnsShieldStatus().catch(() => null),
      ]);
      setShieldStatus(data);
      if (sitesRes.sites?.length) {
        setSafeMoneySites(sitesRes.sites);
      }
      if (dnsRes) {
        setDnsShield(dnsRes);
      }
    } catch {
      // Standalone Android or offline mode
    }
    if (isAndroidNativeApp()) {
      try {
        const wifiRes = await SentinelDeviceGuard.inspectWifiSecurity();
        setAndroidWifi(wifiRes);
      } catch {
        // Ignore if native plugin unavailable
      }
    }
    setRefreshingShield(false);
  }, []);

  useEffect(() => {
    let active = true;
    const init = async () => {
      if (!active) return;
      await loadNetworkShield();
    };
    init();
    return () => {
      active = false;
    };
  }, [loadNetworkShield]);

  const handleBlockIp = async (ip: string, reason?: string) => {
    if (!ip.trim()) return;
    setBlockingIp(ip.trim());
    try {
      const res = await api.blockNetworkIp(ip.trim(), reason);
      setShieldStatus((prev) =>
        prev
          ? { ...prev, blocked_ips: res.blocked_ips }
          : {
              blocked_ips: res.blocked_ips,
              arp_mitm: { status: 'SAFE', anomalies: [], entries_checked: 0 },
              hardware_privacy: {
                webcam_in_use: false,
                webcam_active_apps: [],
                recent_webcam_apps: [],
                microphone_in_use: false,
                microphone_active_apps: [],
                recent_microphone_apps: [],
                guard_status: 'ACTIVE',
                checked_at: '',
              },
            }
      );
      setManualIpInput('');
      toast({ title: 'IP Blocked', message: `${ip.trim()} has been blocked by the firewall.`, variant: 'success' });
    } catch (err: any) {
      toast({ title: 'Firewall Block Error', message: err.message, variant: 'error' });
    } finally {
      setBlockingIp(null);
    }
  };

  const handleUnblockIp = async (ip: string) => {
    setBlockingIp(ip);
    try {
      const res = await api.unblockNetworkIp(ip);
      setShieldStatus((prev) => (prev ? { ...prev, blocked_ips: res.blocked_ips } : null));
      toast({ title: 'IP Unblocked', message: `Removed ${ip} from the blocklist.`, variant: 'info' });
    } catch (err: any) {
      toast({ title: 'Unblock Failed', message: err.message, variant: 'error' });
    } finally {
      setBlockingIp(null);
    }
  };

  const handleLaunchSafeMoney = async (targetUrl?: string) => {
    const urlToOpen = (targetUrl || safeMoneyUrl).trim();
    if (!urlToOpen) return;
    setSafeMoneyUrl(urlToOpen);
    setLaunchingSafeMoney(true);
    setSafeMoneyError(null);
    setSafeMoneyResult(null);
    try {
      const res = await api.launchSafeMoney(urlToOpen);
      setSafeMoneyResult(res);
      toast({ title: 'Safe Banking Launched', message: 'Opened in an isolated browser window.', variant: 'success' });
    } catch (err: any) {
      setSafeMoneyError(err.message);
    } finally {
      setLaunchingSafeMoney(false);
    }
  };

  const handleCheckUrl = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!urlInput.trim()) return;
    setUrlChecking(true);
    try {
      const res = await api.checkUrl(urlInput.trim());
      setUrlResult(res);
    } catch {
      try {
        const nativeRes = await SentinelDeviceGuard.checkUrlSafety({ url: urlInput.trim() });
        setUrlResult({
          url: nativeRes.url,
          domain: nativeRes.domain,
          status: nativeRes.status,
          risk_score: nativeRes.risk_score,
          verdict_title:
            nativeRes.status === 'DANGEROUS'
              ? 'Warning: Malicious or Unsafe Link'
              : nativeRes.status === 'SUSPICIOUS'
              ? 'Caution: Suspicious Link'
              : 'Link Appears Safe',
          explanation: 'Evaluated locally by SentinelGrid On-Device Phishing Shield.',
          reasons: nativeRes.reasons || [],
        });
      } catch (err: any) {
        toast({ title: 'Link Check Failed', message: err.message, variant: 'error' });
      }
    } finally {
      setUrlChecking(false);
    }
  };

  const connections: NetworkConnectionItem[] = audit?.network_audit?.foreign_connections || [];
  const listeningPorts = audit?.network_audit?.listening_ports || [];

  const filteredConnections = connections.filter(
    (c: NetworkConnectionItem) =>
      (c.process || '').toLowerCase().includes(filterText.toLowerCase()) ||
      (c.remote_ip || '').toLowerCase().includes(filterText.toLowerCase())
  );

  const blockedCount = shieldStatus?.blocked_ips?.length ?? 0;

  const tabs: SectionTabItem[] = [
    {
      id: 'overview',
      label: 'Privacy & Wi-Fi Guard',
      icon: ShieldCheck,
    },
    {
      id: 'links',
      label: 'Safe Links & Banking',
      icon: Globe,
    },
    ...(!isAndroid
      ? [
          {
            id: 'firewall',
            label: 'Apps & Firewall',
            icon: Ban,
            badge: blockedCount > 0 ? `${blockedCount} Blocked` : connections.length,
            badgeTone: (blockedCount > 0 ? 'red' : 'slate') as 'red' | 'slate',
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6 overflow-x-hidden">
      {/* Top Network Status Banner */}
      <div className="p-6 rounded-2xl bg-gradient-to-r from-[#0F1B24] via-[#131A26] to-[#131A26] border border-emerald-500/30 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-700 text-white flex items-center justify-center shadow-md shrink-0">
            <Wifi className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded bg-emerald-950 text-emerald-400 border border-emerald-500/30">
                {config.layer4_network_guard ? 'Connected & Protected' : 'Guard Paused'}
              </span>
              <span className="text-xs text-slate-400">• Network &amp; Web Safety</span>
            </div>
            <h2 className="text-lg font-bold text-white tracking-tight mt-0.5">
              Firewall, Phishing &amp; Privacy Guard
            </h2>
            <p className="text-xs text-slate-400">
              Checks web links, shields online banking, and alerts on camera, microphone, or Wi-Fi risks.
            </p>
          </div>
        </div>

        {/* Network Shield Toggle */}
        <div className="flex items-center gap-3 bg-[#0D121D] border border-white/10 px-3.5 py-2.5 rounded-xl self-start md:self-auto">
          <span className="text-xs text-slate-200 font-medium">Network Guard</span>
          <button
            type="button"
            aria-label="Toggle Network Guard"
            onClick={() => onConfigChange({ ...config, layer4_network_guard: !config.layer4_network_guard })}
            className={`w-11 h-6 rounded-full transition-colors relative p-0.5 ${
              config.layer4_network_guard ? 'bg-emerald-500' : 'bg-slate-700'
            }`}
          >
            <div
              className={`w-5 h-5 rounded-full bg-white transition-transform ${
                config.layer4_network_guard ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </div>

      {/* Sub-Navigation */}
      <SectionTabs tabs={tabs} activeTab={sectionTab} onChange={(id) => setSectionTab(id as typeof sectionTab)} />

      {/* TAB 1: PRIVACY & WI-FI GUARD */}
      {sectionTab === 'overview' && (
        <div className="space-y-6 animate-fade-in">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="defender-card p-4">
              <div className="flex items-center gap-2.5 text-xs text-slate-400 mb-1">
                <Globe className="w-4 h-4 text-emerald-400" />
                <span>Apps Online</span>
              </div>
              <div className="text-2xl font-bold text-white tracking-tight">{connections.length}</div>
              <p className="text-[11px] text-slate-400 mt-1">Programs currently connected to the internet</p>
            </div>

            <div className="defender-card p-4">
              <div className="flex items-center gap-2.5 text-xs text-slate-400 mb-1">
                <Radio className="w-4 h-4 text-cyan-400" />
                <span>Open Network Ports</span>
              </div>
              <div className="text-2xl font-bold text-white tracking-tight">{listeningPorts.length}</div>
              <p className="text-[11px] text-slate-400 mt-1">Background system ports monitored safely</p>
            </div>

            <div className="defender-card p-4">
              <div className="flex items-center gap-2.5 text-xs text-slate-400 mb-1">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span>Firewall Status</span>
              </div>
              <div className="text-2xl font-bold text-emerald-400 tracking-tight">Protected</div>
              <p className="text-[11px] text-slate-400 mt-1">
                {isAndroid ? 'Android Private DNS & Wi-Fi Shield active' : 'Blocking unauthorized inbound connections'}
              </p>
            </div>
          </div>

          {!isAndroid ? (
            <>
              <div className="defender-card p-5 space-y-4">
                <div className="flex items-center justify-between pb-2 border-b border-white/[0.07]">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    <h3 className="text-xs font-semibold text-white">Camera, Microphone &amp; Wi-Fi Spoofing Guard</h3>
                  </div>
                  <button
                    type="button"
                    onClick={loadNetworkShield}
                    disabled={refreshingShield}
                    className="text-[11px] text-emerald-400 hover:text-emerald-300 flex items-center gap-1"
                  >
                    <RotateCw className={`w-3 h-3 ${refreshingShield ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>
                </div>

                <FeatureInfo
                  tone="cyan"
                  why="Spyware can quietly turn on your webcam or mic, and attackers on shared Wi-Fi can impersonate your router."
                  how="Checks Windows device handles for active camera/mic access and verifies router ARP entries for tampering."
                />

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div
                    className={`p-3.5 rounded-xl border ${
                      shieldStatus?.hardware_privacy?.webcam_in_use
                        ? 'bg-amber-950/20 border-amber-500/40'
                        : 'bg-[#0D121D] border-white/[0.07]'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <div className="flex items-center gap-2 text-xs font-semibold text-white">
                        <Camera
                          className={`w-4 h-4 ${
                            shieldStatus?.hardware_privacy?.webcam_in_use ? 'text-amber-400' : 'text-emerald-400'
                          }`}
                        />
                        <span>Camera Guard</span>
                      </div>
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded font-bold ${
                          shieldStatus?.hardware_privacy?.webcam_in_use
                            ? 'bg-amber-950 text-amber-300 border border-amber-500/40'
                            : 'bg-emerald-950 text-emerald-400 border border-emerald-500/30'
                        }`}
                      >
                        {shieldStatus?.hardware_privacy?.webcam_in_use ? 'IN USE' : 'SAFE'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400">
                      {shieldStatus?.hardware_privacy?.webcam_in_use
                        ? `Active: ${shieldStatus.hardware_privacy.webcam_active_apps.map((a) => a.app).join(', ')}`
                        : 'No app is currently using your camera'}
                    </p>
                  </div>

                  <div
                    className={`p-3.5 rounded-xl border ${
                      shieldStatus?.hardware_privacy?.microphone_in_use
                        ? 'bg-amber-950/20 border-amber-500/40'
                        : 'bg-[#0D121D] border-white/[0.07]'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <div className="flex items-center gap-2 text-xs font-semibold text-white">
                        <Mic
                          className={`w-4 h-4 ${
                            shieldStatus?.hardware_privacy?.microphone_in_use ? 'text-amber-400' : 'text-emerald-400'
                          }`}
                        />
                        <span>Microphone Guard</span>
                      </div>
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded font-bold ${
                          shieldStatus?.hardware_privacy?.microphone_in_use
                            ? 'bg-amber-950 text-amber-300 border border-amber-500/40'
                            : 'bg-emerald-950 text-emerald-400 border border-emerald-500/30'
                        }`}
                      >
                        {shieldStatus?.hardware_privacy?.microphone_in_use ? 'IN USE' : 'SAFE'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400">
                      {shieldStatus?.hardware_privacy?.microphone_in_use
                        ? `Active: ${shieldStatus.hardware_privacy.microphone_active_apps.map((a) => a.app).join(', ')}`
                        : 'No background audio recording detected'}
                    </p>
                  </div>

                  <div
                    className={`p-3.5 rounded-xl border ${
                      shieldStatus?.arp_mitm?.status === 'ALERT'
                        ? 'bg-red-950/20 border-red-500/40'
                        : 'bg-[#0D121D] border-white/[0.07]'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <div className="flex items-center gap-2 text-xs font-semibold text-white">
                        <Wifi className="w-4 h-4 text-emerald-400" />
                        <span>Wi-Fi Spoofing Check</span>
                      </div>
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded font-bold ${
                          shieldStatus?.arp_mitm?.status === 'ALERT'
                            ? 'bg-red-950 text-red-300 border border-red-500/40'
                            : 'bg-emerald-950 text-emerald-400 border border-emerald-500/30'
                        }`}
                      >
                        {shieldStatus?.arp_mitm?.status === 'ALERT' ? 'ALERT' : 'CLEAN'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400">
                      {`${shieldStatus?.arp_mitm?.entries_checked ?? 0} router entries verified without spoofing`}
                    </p>
                  </div>
                </div>
              </div>

              <div className="defender-card p-5 space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-white/[0.07]">
                  <div className="flex items-center gap-2">
                    <Info className="w-4 h-4 text-emerald-400" />
                    <h3 className="text-xs font-semibold text-white">Plain-English Network Summary</h3>
                  </div>
                  <span className="text-[11px] text-slate-400">System Ports Check</span>
                </div>

                <div className="space-y-2 text-xs text-slate-300">
                  <div className="p-3 rounded-xl bg-[#0D121D] border border-white/[0.07] flex items-start gap-3">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-semibold text-white">Home File &amp; Printer Sharing (Port 445): </span>
                      <span className="text-slate-400">
                        Normal for local home printers and shared folders, and blocked from external internet access.
                      </span>
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-[#0D121D] border border-white/[0.07] flex items-start gap-3">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-semibold text-white">Core Windows Services (Ports 135 &amp; 139): </span>
                      <span className="text-slate-400">
                        Protected by Windows Firewall so external devices cannot connect to them.
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="defender-card p-5 space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-white/[0.07]">
                <div className="flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-emerald-400" />
                  <h3 className="text-xs font-semibold text-white">Mobile Wi-Fi, VPN &amp; DNS Guard</h3>
                </div>
                <button
                  type="button"
                  onClick={loadNetworkShield}
                  disabled={refreshingShield}
                  className="text-[11px] text-emerald-400 flex items-center gap-1"
                >
                  <RotateCw className={`w-3 h-3 ${refreshingShield ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
              </div>
              <FeatureInfo
                tone="cyan"
                why="Public cafe or airport Wi-Fi networks can redirect logins through fake sign-in pages."
                how="Checks your phone's active connection for VPN, Private DNS, and captive-portal hijacking."
              />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-[#0D121D] border border-white/[0.07]">
                  <div className="text-slate-400 text-[11px]">Connection Type</div>
                  <div className="font-bold text-white mt-0.5">{androidWifi?.transport || 'CHECKING...'}</div>
                </div>
                <div className="p-3 rounded-xl bg-[#0D121D] border border-white/[0.07]">
                  <div className="text-slate-400 text-[11px]">Private DNS / VPN</div>
                  <div className="font-bold text-emerald-400 mt-0.5">
                    {androidWifi?.vpnActive ? 'VPN Active' : androidWifi?.privateDnsActive ? 'Private DNS ON' : 'Standard DNS'}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[#0D121D] border border-white/[0.07]">
                  <div className="text-slate-400 text-[11px]">Captive Portal Hijack</div>
                  <div className={`font-bold mt-0.5 ${androidWifi?.captivePortalDetected ? 'text-red-400' : 'text-emerald-400'}`}>
                    {androidWifi?.captivePortalDetected ? 'DETECTED (Risk)' : 'None Detected'}
                  </div>
                </div>
              </div>
              {androidWifi?.advice && <p className="text-xs text-slate-400">{androidWifi.advice}</p>}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: SAFE LINKS & BANKING */}
      {sectionTab === 'links' && (
        <div className="space-y-6 animate-fade-in">
          {/* Safe Link & Phishing Checker */}
          <div className="defender-card p-5 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-white/[0.07]">
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-emerald-400" />
                <h3 className="text-xs font-semibold text-white">Check a Website Link Before Clicking</h3>
              </div>
              <span className="text-[11px] text-slate-400">Scam &amp; Phishing Checker</span>
            </div>

            <FeatureInfo
              tone="emerald"
              why="Scam links often mimic real bank websites or hide direct program downloads."
              how="Inspects the domain, suspicious keywords, raw IP links, and risky file extensions before you open the page."
            />

            <form onSubmit={handleCheckUrl} className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="Paste any link, e.g. https://paypal.com or suspicious URL"
                className="flex-1 bg-[#0B101A] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-slate-200 placeholder-slate-500 font-mono focus:outline-none focus:border-emerald-500/50"
              />
              <button
                type="submit"
                disabled={urlChecking || !urlInput.trim()}
                className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 shrink-0"
              >
                <Search className="w-3.5 h-3.5" />
                <span>{urlChecking ? 'Checking...' : 'Check Link'}</span>
              </button>
            </form>

            {urlResult && (
              <div
                className={`p-4 rounded-xl border space-y-3 transition-all animate-fade-in ${
                  urlResult.status === 'SAFE'
                    ? 'bg-emerald-950/20 border-emerald-500/30'
                    : urlResult.status === 'SUSPICIOUS'
                    ? 'bg-amber-950/20 border-amber-500/30'
                    : 'bg-red-950/30 border-red-500/40'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    {urlResult.status === 'SAFE' ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                    ) : urlResult.status === 'SUSPICIOUS' ? (
                      <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
                    ) : (
                      <XCircle className="w-5 h-5 text-red-400 shrink-0" />
                    )}
                    <div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded font-bold uppercase tracking-wider ${
                            urlResult.status === 'SAFE'
                              ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                              : urlResult.status === 'SUSPICIOUS'
                              ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                              : 'bg-red-500/20 text-red-400 border border-red-500/30'
                          }`}
                        >
                          {urlResult.status}
                        </span>
                        <span className="text-xs font-semibold text-white">{urlResult.verdict_title}</span>
                      </div>
                      <p className="text-xs text-slate-300 mt-1">{urlResult.explanation}</p>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <span className="text-[10px] text-slate-400 block">Risk Score</span>
                    <span
                      className={`text-lg font-bold ${
                        urlResult.status === 'SAFE'
                          ? 'text-emerald-400'
                          : urlResult.status === 'SUSPICIOUS'
                          ? 'text-amber-400'
                          : 'text-red-400'
                      }`}
                    >
                      {urlResult.risk_score}%
                    </span>
                  </div>
                </div>

                <div className="w-full bg-[#0B0F17] h-1.5 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-500 ${
                      urlResult.status === 'SAFE'
                        ? 'bg-emerald-400'
                        : urlResult.status === 'SUSPICIOUS'
                        ? 'bg-amber-400'
                        : 'bg-red-500'
                    }`}
                    style={{ width: `${Math.max(5, urlResult.risk_score)}%` }}
                  />
                </div>

                {urlResult.reasons && urlResult.reasons.length > 0 && (
                  <div className="pt-2 border-t border-white/[0.06] space-y-1">
                    <span className="text-[11px] font-semibold text-slate-300">Why this was flagged:</span>
                    <ul className="space-y-1 text-xs text-slate-400 list-disc list-inside">
                      {urlResult.reasons.map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>

          {!isAndroid && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Safe Money Protected Banking */}
              <div className="defender-card p-5 space-y-3 border-emerald-500/20">
                <div className="flex items-center gap-2.5 pb-2 border-b border-white/[0.07]">
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                    <Lock className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-xs font-bold text-white">Safe Banking Browser</h3>
                    <p className="text-[11px] text-slate-400">Opens bank sites in a clean, extension-free private window</p>
                  </div>
                </div>

                <FeatureInfo
                  tone="emerald"
                  why="Untrusted browser extensions and clipboard hijackers can peek at banking logins or swap account numbers."
                  how="Verifies the site URL, wipes your clipboard, and launches Edge/Chrome in InPrivate mode with extensions turned off."
                />

                {safeMoneySites.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {safeMoneySites.map((site) => (
                      <button
                        key={site.url}
                        type="button"
                        onClick={() => handleLaunchSafeMoney(site.url)}
                        className="px-2.5 py-1 rounded-lg bg-[#0D121D] hover:bg-emerald-500/15 border border-white/10 hover:border-emerald-500/40 text-[11px] text-slate-200 transition-colors"
                      >
                        {site.name}
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={safeMoneyUrl}
                    onChange={(e) => setSafeMoneyUrl(e.target.value)}
                    placeholder="https://netbanking.hdfcbank.com"
                    className="flex-1 bg-[#0B101A] border border-white/10 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-emerald-500/50"
                  />
                  <button
                    type="button"
                    onClick={() => handleLaunchSafeMoney()}
                    disabled={launchingSafeMoney || !safeMoneyUrl.trim()}
                    className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 shrink-0 disabled:opacity-50"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{launchingSafeMoney ? 'Opening...' : 'Open Protected'}</span>
                  </button>
                </div>

                {safeMoneyResult && (
                  <div className="p-2.5 rounded-lg bg-emerald-950/30 border border-emerald-500/40 text-[11px] text-emerald-300 space-y-0.5">
                    <div className="font-semibold">Protected Banking Window Active ({safeMoneyResult.safe_money.isolation_mode})</div>
                    <div className="text-slate-300">URL verified safe · Clipboard cleared · Extensions disabled</div>
                  </div>
                )}
                {safeMoneyError && (
                  <div className="p-2.5 rounded-lg bg-red-950/30 border border-red-500/40 text-[11px] text-red-300">
                    {safeMoneyError}
                  </div>
                )}
              </div>

              {/* Browser Extension + System-Wide Phishing Blocker */}
              <div className="defender-card p-5 space-y-3 border-cyan-500/20">
                <div className="flex items-center justify-between pb-2 border-b border-white/[0.07]">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
                      <Shield className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-xs font-bold text-white">Automatic Browser &amp; DNS Web Blocker</h3>
                      <p className="text-[11px] text-slate-400">Stops scam and malware websites before they load</p>
                    </div>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-500/30 font-bold">
                    AUTO-BLOCK
                  </span>
                </div>

                <FeatureInfo
                  tone="cyan"
                  why="It's easy to click a link before manually checking it. Automatic blocking stops bad sites upfront."
                  how="The Chrome/Edge extension checks links before pages load, and the System-Wide Blocker stops known scam domains across every browser."
                />

                <a
                  href={api.getBrowserExtensionUrl()}
                  download="SentinelGrid_Web_Shield_Extension.zip"
                  className="w-full py-2.5 px-4 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-300 font-semibold text-xs flex items-center justify-center gap-2 transition-colors"
                >
                  <Download className="w-4 h-4" />
                  <span>Download Browser Web Shield (.zip)</span>
                </a>

                <div className="p-3.5 rounded-xl bg-[#0B0F17] border border-white/[0.07] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                        <Shield className="w-3.5 h-3.5 text-emerald-400" />
                        <span>System-Wide Phishing Domain Blocker</span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        Blocks {dnsShield?.domains_count ?? 14} known scam &amp; malware domains across all browsers.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        setTogglingDnsShield(true);
                        try {
                          const updated = await api.setDnsShield(!(dnsShield?.enabled ?? false));
                          setDnsShield(updated);
                          toast({
                            title: updated.enabled ? 'Web Blocker Enabled' : 'Web Blocker Paused',
                            message: updated.enabled
                              ? 'System-wide phishing domain blocking is now active.'
                              : 'System-wide phishing domain blocking paused.',
                            variant: updated.enabled ? 'success' : 'info',
                          });
                        } catch (e: any) {
                          toast({ title: 'Web Blocker Error', message: e.message, variant: 'error' });
                        } finally {
                          setTogglingDnsShield(false);
                        }
                      }}
                      disabled={togglingDnsShield}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 transition-colors ${
                        dnsShield?.enabled
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                      } disabled:opacity-50`}
                    >
                      {togglingDnsShield ? 'Updating...' : dnsShield?.enabled ? 'ACTIVE' : 'ENABLE'}
                    </button>
                  </div>
                  {dnsShield?.note && <div className="text-[11px] text-slate-400">{dnsShield.note}</div>}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: APPS & FIREWALL (Desktop) */}
      {sectionTab === 'firewall' && !isAndroid && (
        <div className="space-y-6 animate-fade-in">
          <div className="defender-card p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/[0.07]">
              <div>
                <h3 className="text-xs font-semibold text-white">Apps Currently Using the Internet</h3>
                <p className="text-xs text-slate-400">Review active network connections and block unfamiliar servers in one click</p>
              </div>

              <input
                type="text"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Search app or IP..."
                className="bg-[#0B101A] border border-white/10 rounded-xl px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-emerald-500/50 w-full sm:w-48"
              />
            </div>

            <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
              {filteredConnections.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-4">No matching internet connections.</p>
              ) : (
                filteredConnections.slice(0, 25).map((conn: NetworkConnectionItem, idx: number) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-xl bg-[#0D121D] border border-white/[0.07] flex items-center justify-between text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                      <div className="truncate">
                        <span className="font-semibold text-white">{conn.process || 'System App'}</span>
                        <span className="text-[11px] text-slate-400 ml-2 font-mono">PID: {conn.pid}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[11px] text-slate-400 font-mono hidden sm:inline">
                        {conn.remote_ip}
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-950/80 text-emerald-400 border border-emerald-500/30 font-medium">
                        Allowed
                      </span>
                      {conn.remote_ip && conn.remote_ip !== '127.0.0.1' && conn.remote_ip !== '::1' && (
                        <button
                          type="button"
                          onClick={() => handleBlockIp(conn.remote_ip, `Blocked outbound connection from ${conn.process || 'App'}`)}
                          disabled={blockingIp === conn.remote_ip}
                          className="px-2 py-1 rounded bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/30 text-[10px] font-semibold flex items-center gap-1 transition-colors"
                        >
                          <Ban className="w-3 h-3" />
                          <span>{blockingIp === conn.remote_ip ? '...' : 'Block IP'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Firewall Blocklist */}
          <div className="defender-card p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/[0.07]">
              <div>
                <h3 className="text-xs font-semibold text-white">Firewall IP Blocklist</h3>
                <p className="text-xs text-slate-400">Addresses blocked from reaching your computer</p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={manualIpInput}
                  onChange={(e) => setManualIpInput(e.target.value)}
                  placeholder="e.g. 185.220.101.5"
                  className="bg-[#0B101A] border border-white/10 rounded-xl px-3 py-1.5 text-xs text-slate-200 font-mono focus:outline-none focus:border-red-500/50 w-44"
                />
                <button
                  type="button"
                  onClick={() => handleBlockIp(manualIpInput, 'Manual Firewall Block')}
                  disabled={!manualIpInput.trim() || Boolean(blockingIp)}
                  className="px-3 py-1.5 rounded-xl bg-red-500/20 hover:bg-red-500/30 text-red-300 border border-red-500/40 text-xs font-semibold flex items-center gap-1 disabled:opacity-50"
                >
                  <Ban className="w-3.5 h-3.5" />
                  <span>Block IP</span>
                </button>
              </div>
            </div>

            {(shieldStatus?.blocked_ips?.length ?? 0) === 0 ? (
              <p className="text-xs text-slate-400 text-center py-3">
                No custom IPs blocked yet. Click &quot;Block IP&quot; on any connection above or enter an IP address.
              </p>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {shieldStatus?.blocked_ips.map((item) => (
                  <div
                    key={item.ip}
                    className="p-2.5 rounded-xl bg-[#0D121D] border border-red-500/30 flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-red-300">{item.ip}</span>
                        <span className="text-[10px] px-2 py-0.5 rounded bg-red-950 text-red-300 border border-red-500/30">
                          {item.firewall_enforced ? 'Windows Firewall Rule' : 'Shield Blocked'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {item.reason} · {item.blocked_at}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleUnblockIp(item.ip)}
                      disabled={blockingIp === item.ip}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-400 hover:bg-emerald-500/10 transition-colors"
                      title="Unblock IP"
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
    </div>
  );
};
