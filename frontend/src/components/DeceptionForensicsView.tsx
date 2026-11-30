import React, { useEffect, useState, useCallback } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Fingerprint,
  RotateCw,
  Zap,
  CheckCircle2,
  AlertTriangle,
  Monitor,
  FileKey2,
  RefreshCw,
  Copy,
  Check,
  FolderPlus,
  Trash2,
  Search,
  Activity,
} from 'lucide-react';
import { api } from '../api';
import type {
  DeceptionGridStatus,
  SimulateDeceptionResult,
  BinarySignatureAuditResult,
} from '../types';
import {
  SentinelDeviceGuard,
  isAndroidNativeApp,
  type AndroidAppCertificatesResult,
  type AndroidScreenSpyStatus,
} from '../plugins/sentinelDeviceGuard';
import { FeatureInfo } from './FeatureInfo';
import { useUiFeedback } from './UiFeedback';

interface DeceptionForensicsViewProps {
  onDataUpdated?: () => void;
}

const TRAP_PLAIN_LABELS: Record<string, string> = {
  'aws_prod_master_keys.env': 'Fake cloud & database password file (bait for credential stealers)',
  'crypto_cold_wallet_seed.txt': 'Fake crypto recovery phrase file (bait for wallet-stealing malware)',
  'executive_payroll_2026.csv': 'Fake employee salary table (bait for data theft & ransomware)',
};

const formatEventLabel = (eventType: string): string => {
  if (eventType === 'SIMULATED_TAMPER_AND_EXFIL') return 'Safe test attack';
  if (eventType === 'MODIFIED') return 'Modified / overwritten';
  if (eventType === 'DELETED') return 'Deleted';
  if (eventType === 'MOVED') return 'Renamed / moved';
  if (eventType === 'DROPPED_FILE') return 'Suspicious file dropped';
  if (eventType === 'OFFLINE_TAMPER_DETECTED') return 'Tampering detected';
  if (eventType === 'OFFLINE_DELETE_DETECTED') return 'Deletion detected';
  return eventType.replace(/_/g, ' ').toLowerCase();
};

const formatTrustBadge = (trustLevel: string, sigStatus: string) => {
  if (trustLevel === 'TRUSTED') {
    return { label: 'Verified Signed', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' };
  }
  if (trustLevel === 'TAMPERED') {
    return { label: `Tampered (${sigStatus})`, cls: 'bg-red-500/20 text-red-300 border-red-500/40' };
  }
  if (trustLevel === 'HIGH_RISK_UNSIGNED') {
    return { label: 'High-Risk Unsigned', cls: 'bg-red-500/20 text-red-300 border-red-500/40' };
  }
  if (trustLevel === 'UNSIGNED' || sigStatus === 'NotSigned') {
    return { label: 'Unsigned', cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40' };
  }
  return { label: sigStatus || 'Unverified', cls: 'bg-slate-700/70 text-slate-300 border-slate-600' };
};

export const DeceptionForensicsView: React.FC<DeceptionForensicsViewProps> = ({ onDataUpdated }) => {
  const isAndroid = isAndroidNativeApp();
  const { toast } = useUiFeedback();

  // Windows state
  const [deception, setDeception] = useState<DeceptionGridStatus | null>(null);
  const [simResult, setSimResult] = useState<SimulateDeceptionResult | null>(null);
  const [selectedTrapToTest, setSelectedTrapToTest] = useState<string>('aws_prod_master_keys.env');
  const [simulating, setSimulating] = useState(false);
  const [deploying, setDeploying] = useState(false);
  const [customFolderInput, setCustomFolderInput] = useState('');
  const [addingFolder, setAddingFolder] = useState(false);
  const [copiedPath, setCopiedPath] = useState(false);

  const [sigAudit, setSigAudit] = useState<BinarySignatureAuditResult | null>(null);
  const [auditingSigs, setAuditingSigs] = useState(false);
  const [sigFilter, setSigFilter] = useState<'ALL' | 'SIGNED' | 'UNSIGNED'>('ALL');
  const [sigSearch, setSigSearch] = useState('');

  // Android state
  const [screenSpy, setScreenSpy] = useState<AndroidScreenSpyStatus | null>(null);
  const [checkingSpy, setCheckingSpy] = useState(false);
  const [certAudit, setCertAudit] = useState<AndroidAppCertificatesResult | null>(null);
  const [auditingCerts, setAuditingCerts] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const refreshDeceptionStatus = useCallback(async () => {
    try {
      const decRes = await api.getDeceptionStatus();
      setDeception(decRes);
    } catch {
      // Ignore background poll error
    }
  }, []);

  useEffect(() => {
    let active = true;
    const init = async () => {
      if (!active) return;
      setErrorMsg(null);
      if (isAndroid) {
        try {
          const [spyRes, certsRes] = await Promise.allSettled([
            SentinelDeviceGuard.inspectScreenSpyStatus(),
            SentinelDeviceGuard.auditAppCertificates(),
          ]);
          if (!active) return;
          if (spyRes.status === 'fulfilled') setScreenSpy(spyRes.value);
          if (certsRes.status === 'fulfilled') setCertAudit(certsRes.value);
        } catch (e: any) {
          if (active) setErrorMsg(e.message || 'Unable to run mobile device checks.');
        }
      } else {
        try {
          const [decRes, sigRes] = await Promise.allSettled([
            api.getDeceptionStatus(),
            api.auditBinarySignatures(),
          ]);
          if (!active) return;
          if (decRes.status === 'fulfilled') setDeception(decRes.value);
          if (sigRes.status === 'fulfilled') setSigAudit(sigRes.value);
        } catch (e: any) {
          if (active) setErrorMsg(e.message || 'Unable to load Deception & Signature Check.');
        }
      }
    };
    init();

    // Live Watchdog polling on desktop so real file edits/deletes appear automatically
    if (!isAndroid) {
      const poll = setInterval(() => {
        if (!document.hidden && active) {
          refreshDeceptionStatus();
        }
      }, 2500);
      return () => {
        active = false;
        clearInterval(poll);
      };
    }

    return () => {
      active = false;
    };
  }, [isAndroid, refreshDeceptionStatus]);

  const handleDeployTraps = async () => {
    setDeploying(true);
    setErrorMsg(null);
    try {
      const res = await api.deployHoneyTokens();
      setDeception(res);
      toast({ title: 'Traps Verified', message: `${res.intact_count}/${res.traps_count} bait files armed and intact.`, variant: 'success' });
    } catch (e: any) {
      setErrorMsg(`Could not reset decoy files: ${e.message}`);
    } finally {
      setDeploying(false);
    }
  };

  const handleAddWatchedFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customFolderInput.trim()) return;
    setAddingFolder(true);
    setErrorMsg(null);
    try {
      const res = await api.addDeceptionWatchFolder(customFolderInput.trim());
      setDeception(res);
      setCustomFolderInput('');
      toast({ title: 'Folder Protected with Traps', message: 'Bait files deployed and live Watchdog attached.', variant: 'success' });
    } catch (err: any) {
      toast({ title: 'Folder Watch Error', message: err.message || 'Could not watch folder.', variant: 'error' });
    } finally {
      setAddingFolder(false);
    }
  };

  const handleRemoveWatchedFolder = async (folderPath: string) => {
    try {
      const res = await api.removeDeceptionWatchFolder(folderPath);
      setDeception(res);
      toast({ title: 'Folder Removed', message: 'Cleaned up bait files from that folder.', variant: 'info' });
    } catch (err: any) {
      toast({ title: 'Remove Failed', message: err.message, variant: 'error' });
    }
  };

  const handleCopyTrapPath = async () => {
    if (!deception?.traps_dir) return;
    try {
      await navigator.clipboard.writeText(deception.traps_dir);
      setCopiedPath(true);
      toast({ title: 'Path Copied', message: 'Paste in File Explorer or Terminal to test editing/deleting a bait file.', variant: 'info' });
      setTimeout(() => setCopiedPath(false), 2000);
    } catch {
      toast({ title: 'Copy Failed', message: deception.traps_dir, variant: 'info' });
    }
  };

  const handleSimulateBreach = async () => {
    setSimulating(true);
    setErrorMsg(null);
    try {
      const res = await api.simulateDeceptionBreach(selectedTrapToTest);
      setSimResult(res);
      const updated = await api.getDeceptionStatus();
      setDeception(updated);
      onDataUpdated?.();
    } catch (e: any) {
      setErrorMsg(`Test failed: ${e.message}`);
    } finally {
      setSimulating(false);
    }
  };

  const handleAuditSignatures = async () => {
    setAuditingSigs(true);
    setErrorMsg(null);
    try {
      const res = await api.auditBinarySignatures();
      setSigAudit(res);
      toast({
        title: 'Signature Audit Complete',
        message: `${res.signed_valid_count} signed · ${res.unsigned_or_risky_count} unsigned or risky`,
        variant: res.unsigned_or_risky_count > 0 ? 'warning' : 'success',
      });
    } catch (e: any) {
      setErrorMsg(`Signature check error: ${e.message}`);
    } finally {
      setAuditingSigs(false);
    }
  };

  const handleCheckScreenSpy = async () => {
    setCheckingSpy(true);
    try {
      const res = await SentinelDeviceGuard.inspectScreenSpyStatus();
      setScreenSpy(res);
    } catch (e: any) {
      setErrorMsg(`Screen-share check error: ${e.message}`);
    } finally {
      setCheckingSpy(false);
    }
  };

  const handleAuditCerts = async () => {
    setAuditingCerts(true);
    try {
      const res = await SentinelDeviceGuard.auditAppCertificates();
      setCertAudit(res);
    } catch (e: any) {
      setErrorMsg(`App certificate check error: ${e.message}`);
    } finally {
      setAuditingCerts(false);
    }
  };

  const filteredBinaries = (sigAudit?.binaries || []).filter((bin) => {
    const isSigned = bin.trust_level === 'TRUSTED';
    if (sigFilter === 'SIGNED' && !isSigned) return false;
    if (sigFilter === 'UNSIGNED' && isSigned) return false;
    if (sigSearch.trim()) {
      const q = sigSearch.toLowerCase();
      return (
        bin.process_name.toLowerCase().includes(q) ||
        bin.signer.toLowerCase().includes(q) ||
        bin.exe.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Plain-English Page Header */}
      <div className="p-6 rounded-2xl border border-purple-500/30 bg-gradient-to-r from-[#131126] via-[#0F172A] to-[#0D1B22]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-purple-500/15 border border-purple-400/30 text-purple-200 text-[11px] font-semibold mb-2">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{isAndroid ? 'Mobile Anti-Scam & App Check' : 'Live Bait File Traps & Publisher Verification'}</span>
            </div>
            <h1 className="text-xl font-bold text-white tracking-tight">
              {isAndroid
                ? 'Screen-Sharing Detector & App Certificate Check'
                : 'Honeycomb Bait Traps & App Signature Check'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 mt-1.5 leading-relaxed">
              {isAndroid
                ? 'Checks if another app is secretly recording or mirroring your phone screen, and verifies the developer certificates of installed apps.'
                : 'Watches real decoy files on disk 24/7 to catch any tampering, shows exactly what file was targeted and what was attempted, and verifies digital publisher signatures on running apps.'}
            </p>
          </div>
          <div className="px-4 py-3 rounded-xl bg-[#0B0F17]/90 border border-white/10 text-xs space-y-1 shrink-0">
            <div className="text-slate-400">Monitor Status</div>
            <div className="text-sm font-bold text-emerald-400 flex items-center gap-1.5">
              <Activity className="w-4 h-4 animate-pulse" />
              <span>{isAndroid ? 'Mobile Checks Ready' : deception?.armed ? 'Live Watchdog Armed' : 'Ready'}</span>
            </div>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-red-950/30 border border-red-500/40 text-xs text-red-200">
          {errorMsg}
        </div>
      )}

      {!isAndroid ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* WINDOWS 1: Live Honeycomb / Decoy File Traps */}
          <div className="defender-card p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-white flex items-center gap-2">
                  <FileKey2 className="w-5 h-5 text-purple-400" />
                  <span>Honeycomb Bait Traps (Live Watchdog)</span>
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Real detections: <strong className="text-emerald-300">{deception?.real_breaches_count ?? 0}</strong> ·
                  Safe tests: <strong className="text-purple-300">{deception?.simulated_breaches_count ?? 0}</strong> ·
                  Auto-restored: <strong className="text-white">{deception?.auto_heal_count ?? 0}</strong>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDeployTraps}
                  disabled={deploying}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${deploying ? 'animate-spin' : ''}`} />
                  <span>Verify &amp; Reset</span>
                </button>
              </div>
            </div>

            <FeatureInfo
              tone="purple"
              why="Ransomware and credential stealers must open, edit, rename, or delete files on disk. Watching fake bait files catches them immediately."
              how="Watches the trap folder(s) continuously with a filesystem Watchdog. If any program edits, renames, deletes, or drops a file inside, SentinelGrid records which file was targeted, what action was attempted, restores the clean original, and logs it live below."
            />

            {/* Real Filesystem Folder Path + Try It Yourself */}
            {deception?.traps_dir && (
              <div className="p-3.5 rounded-xl bg-[#0B0F17] border border-purple-500/25 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-purple-200">Live Watched Trap Folder (Real Disk Monitoring)</span>
                  <button
                    type="button"
                    onClick={handleCopyTrapPath}
                    className="px-2.5 py-1 rounded-lg bg-purple-500/15 hover:bg-purple-500/25 border border-purple-500/30 text-purple-200 text-[11px] font-medium flex items-center gap-1"
                  >
                    {copiedPath ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedPath ? 'Copied' : 'Copy Path'}</span>
                  </button>
                </div>
                <div className="font-mono text-[11px] text-slate-300 bg-[#111827] px-2.5 py-1.5 rounded-lg border border-white/[0.06] break-all">
                  {deception.traps_dir}
                </div>
                <p className="text-[11px] text-slate-400">
                  Real test: open any bait file in that folder with Notepad, edit or delete it, or drop a file inside — this log updates automatically within seconds showing the exact file, attempted action, and recovery.
                </p>
              </div>
            )}

            {/* Plant Traps in Additional Custom Folder */}
            <form onSubmit={handleAddWatchedFolder} className="flex gap-2">
              <input
                type="text"
                value={customFolderInput}
                onChange={(e) => setCustomFolderInput(e.target.value)}
                placeholder="Plant bait traps in another folder (e.g. C:\Users\...\Documents)"
                className="flex-1 bg-[#0B101A] border border-white/10 rounded-xl px-3 py-2 text-xs text-slate-200 placeholder-slate-500 font-mono focus:outline-none focus:border-purple-500/50"
              />
              <button
                type="submit"
                disabled={addingFolder || !customFolderInput.trim()}
                className="px-3.5 py-2 rounded-xl bg-purple-500/20 hover:bg-purple-500/30 text-purple-200 border border-purple-500/35 text-xs font-semibold flex items-center gap-1.5 shrink-0 disabled:opacity-50"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                <span>{addingFolder ? 'Adding...' : 'Watch Folder'}</span>
              </button>
            </form>

            {(deception?.custom_watched_folders?.length ?? 0) > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-400">Extra Watched Folders</div>
                {deception?.custom_watched_folders?.map((f) => (
                  <div key={f} className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[#0B0F17] border border-white/[0.07] text-[11px] font-mono text-slate-300">
                    <span className="truncate">{f}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveWatchedFolder(f)}
                      className="text-slate-400 hover:text-red-400 p-1 shrink-0"
                      title="Remove bait files from this folder"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Safe Test Runner */}
            <div className="p-3 rounded-xl bg-[#0D1320] border border-white/[0.07] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <span className="text-slate-400 shrink-0">Safe Test Target:</span>
                <select
                  value={selectedTrapToTest}
                  onChange={(e) => setSelectedTrapToTest(e.target.value)}
                  className="bg-[#0B0F17] border border-white/10 rounded-lg px-2 py-1 text-xs text-slate-200 focus:outline-none truncate max-w-full"
                >
                  <option value="aws_prod_master_keys.env">aws_prod_master_keys.env</option>
                  <option value="crypto_cold_wallet_seed.txt">crypto_cold_wallet_seed.txt</option>
                  <option value="executive_payroll_2026.csv">executive_payroll_2026.csv</option>
                </select>
              </div>
              <button
                type="button"
                onClick={handleSimulateBreach}
                disabled={simulating}
                className="px-3.5 py-1.5 rounded-lg bg-purple-500 hover:bg-purple-400 text-slate-950 text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50 shrink-0"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>{simulating ? 'Testing...' : 'Run Safe Test'}</span>
              </button>
            </div>

            {simResult && (
              <div className="p-3.5 rounded-xl bg-emerald-950/30 border border-emerald-500/40 text-xs space-y-2 animate-fade-in">
                <div className="font-bold text-emerald-300 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>Safe Test Caught &amp; Restored</span>
                  </span>
                  <span className="text-[11px] px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30">
                    {simResult.reaction_ms} ms
                  </span>
                </div>
                <div className="text-slate-200 space-y-1 text-[11px]">
                  <div><strong className="text-white">Targeted:</strong> <code className="text-emerald-300">{simResult.target_path || simResult.trap_name}</code></div>
                  <div><strong className="text-white">Attempted:</strong> {simResult.action_attempted || 'Overwrote bait file'}</div>
                  <div><strong className="text-white">Done:</strong> {simResult.action_taken || 'Restored clean original file'}</div>
                </div>
              </div>
            )}

            {/* Active Bait Files */}
            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-slate-300">Active Bait Files Monitored ({deception?.traps.length ?? 0})</div>
              <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                {(deception?.traps || []).map((trap, idx) => (
                  <div key={`${trap.path}-${idx}`} className="p-3 rounded-xl bg-[#0B0F17] border border-white/[0.07] text-xs flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-semibold text-white flex items-center gap-2">
                        <span className="truncate">{trap.name}</span>
                        <span className="px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-300 text-[10px] font-mono">
                          {trap.mitre_id}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {TRAP_PLAIN_LABELS[trap.name] || trap.category} ({trap.size_bytes} bytes)
                      </div>
                      <div className="text-[10px] text-slate-500 font-mono truncate mt-0.5">
                        {trap.path}
                      </div>
                    </div>
                    <span className={`px-2 py-1 rounded-lg text-[10px] font-bold shrink-0 ${trap.intact ? 'bg-emerald-500/15 text-emerald-300' : 'bg-red-500/20 text-red-300'}`}>
                      {trap.intact ? 'ARMED' : 'RECOVERING'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Detailed Live Forensic Incident Log */}
            <div className="pt-3 border-t border-white/[0.07] space-y-2">
              <div className="flex items-center justify-between">
                <div className="text-xs font-semibold text-white">Live Incident Log (Targeted Files, Attempted Actions &amp; Recovery)</div>
                <span className="text-[10px] text-slate-400">Auto-updating</span>
              </div>

              {(!deception || deception.breaches.length === 0) ? (
                <div className="p-4 rounded-xl bg-[#0B0F17] border border-white/[0.07] text-xs text-slate-400 text-center">
                  No incidents recorded yet. Edit, rename, or delete a bait file in the watched folder (or run a test) to see live forensic tracking.
                </div>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                  {deception.breaches.map((b, idx) => (
                    <div
                      key={`${b.trap_name}-${b.timestamp}-${idx}`}
                      className={`p-3 rounded-xl border text-xs space-y-1.5 ${
                        b.is_simulation
                          ? 'bg-[#0D1320] border-purple-500/25'
                          : 'bg-red-950/20 border-red-500/35'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`text-[9px] px-1.5 py-0.5 rounded font-bold uppercase shrink-0 ${
                              b.is_simulation
                                ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                                : 'bg-red-500/20 text-red-300 border border-red-500/40'
                            }`}
                          >
                            {b.is_simulation ? 'Safe Test' : 'Live Detection'}
                          </span>
                          <span className="font-semibold text-white truncate">{b.trap_name}</span>
                        </div>
                        <span className="text-[10px] text-slate-400 font-mono shrink-0">
                          {b.timestamp} · {b.reaction_ms}ms
                        </span>
                      </div>

                      <div className="text-[11px] text-slate-300 space-y-0.5">
                        {b.target_path && (
                          <div className="truncate">
                            <span className="text-slate-400">File Targeted:</span>{' '}
                            <code className="text-cyan-300 font-mono">{b.target_path}</code>
                          </div>
                        )}
                        <div>
                          <span className="text-slate-400">Action Attempted:</span>{' '}
                          <span className="text-amber-200 font-medium">
                            {b.action_attempted || formatEventLabel(b.event_type)}
                          </span>
                          {b.suspected_actor && (
                            <span className="text-slate-400"> · By: <span className="text-slate-200">{b.suspected_actor}</span></span>
                          )}
                        </div>
                        <div>
                          <span className="text-slate-400">What Was Done:</span>{' '}
                          <span className="text-emerald-300 font-medium">
                            {b.action_taken || `Restored clean file (${b.reaction_ms}ms)`}
                          </span>
                        </div>
                        {b.attempted_preview && (
                          <div className="mt-1 p-2 rounded-lg bg-[#080C14] border border-white/[0.05] font-mono text-[10px] text-slate-300 break-all">
                            <span className="text-slate-500">Observed content: </span>
                            {b.attempted_preview}
                          </div>
                        )}
                        {b.tampered_sha256 && (
                          <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-[10px] font-mono text-slate-400 pt-0.5">
                            <span className="truncate max-w-full">Before/Tampered: <span className="text-red-300">{b.tampered_sha256.slice(0, 20)}...</span></span>
                            <span className="truncate max-w-full">Restored: <span className="text-emerald-300">{b.restored_sha256.slice(0, 20)}...</span></span>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* WINDOWS 2: Running App Signature Check */}
          <div className="defender-card p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-white flex items-center gap-2">
                  <Fingerprint className="w-5 h-5 text-cyan-400" />
                  <span>Running App Signature Check</span>
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Verifies Windows Authenticode certificates on running programs so you can tell signed apps from unsigned ones.
                </p>
              </div>
              <button
                type="button"
                onClick={handleAuditSignatures}
                disabled={auditingSigs}
                className="px-3.5 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
              >
                <RotateCw className={`w-3.5 h-3.5 ${auditingSigs ? 'animate-spin' : ''}`} />
                <span>{auditingSigs ? 'Checking...' : 'Check Running Apps'}</span>
              </button>
            </div>

            <FeatureInfo
              tone="cyan"
              why="Malware often disguises itself with innocent names like 'UpdateHelper.exe'. Real apps include a verified publisher signature."
              how="Uses native Windows WinVerifyTrust and OS Security Catalogs to verify each running app's digital signature and publisher certificate."
            />

            <div className="grid grid-cols-3 gap-2.5 text-xs text-center">
              <button
                type="button"
                onClick={() => setSigFilter('ALL')}
                className={`p-2.5 rounded-xl border transition-colors ${
                  sigFilter === 'ALL' ? 'bg-[#142032] border-cyan-500/40' : 'bg-[#0B0F17] border-white/[0.07]'
                }`}
              >
                <div className="text-slate-400">Apps Checked</div>
                <div className="text-lg font-bold text-white">{sigAudit?.checked_count ?? '—'}</div>
              </button>
              <button
                type="button"
                onClick={() => setSigFilter('SIGNED')}
                className={`p-2.5 rounded-xl border transition-colors ${
                  sigFilter === 'SIGNED' ? 'bg-emerald-950/30 border-emerald-500/40' : 'bg-[#0B0F17] border-white/[0.07]'
                }`}
              >
                <div className="text-slate-400">Verified Signed</div>
                <div className="text-lg font-bold text-emerald-400">{sigAudit?.signed_valid_count ?? '—'}</div>
              </button>
              <button
                type="button"
                onClick={() => setSigFilter('UNSIGNED')}
                className={`p-2.5 rounded-xl border transition-colors ${
                  sigFilter === 'UNSIGNED' ? 'bg-amber-950/30 border-amber-500/40' : 'bg-[#0B0F17] border-white/[0.07]'
                }`}
              >
                <div className="text-slate-400">Unsigned / Review</div>
                <div className="text-lg font-bold text-amber-300">{sigAudit?.unsigned_or_risky_count ?? '—'}</div>
              </button>
            </div>

            {/* Filter & Search Bar */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px]">
                {(['ALL', 'SIGNED', 'UNSIGNED'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setSigFilter(mode)}
                    className={`px-2.5 py-1 rounded-lg border font-medium transition-colors ${
                      sigFilter === mode
                        ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35'
                        : 'bg-[#0B0F17] text-slate-400 border-white/[0.07] hover:text-white'
                    }`}
                  >
                    {mode === 'ALL' ? 'All Apps' : mode === 'SIGNED' ? 'Signed Only' : 'Unsigned Only'}
                  </button>
                ))}
              </div>
              <div className="relative flex-1 sm:max-w-[200px]">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 text-slate-500" />
                <input
                  type="text"
                  value={sigSearch}
                  onChange={(e) => setSigSearch(e.target.value)}
                  placeholder="Filter app or publisher..."
                  className="w-full bg-[#0B101A] border border-white/10 rounded-lg pl-8 pr-2.5 py-1 text-xs text-slate-200 focus:outline-none focus:border-cyan-500/50"
                />
              </div>
            </div>

            <div className="space-y-2 max-h-[28rem] overflow-y-auto pr-1">
              {filteredBinaries.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400 bg-[#0B0F17] rounded-xl border border-white/[0.07]">
                  {sigAudit ? 'No running apps match the current filter.' : 'Click "Check Running Apps" to verify signatures.'}
                </div>
              ) : (
                filteredBinaries.map((bin, idx) => {
                  const badge = formatTrustBadge(bin.trust_level, bin.signature_status);
                  return (
                    <div
                      key={`${bin.exe}-${idx}`}
                      className="p-3 rounded-xl bg-[#0B0F17] border border-white/[0.07] text-xs flex items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-white truncate">{bin.process_name}</div>
                        <div className={`text-[11px] truncate ${bin.trust_level === 'TRUSTED' ? 'text-emerald-300' : 'text-amber-300'}`}>
                          Publisher: {bin.signer}
                        </div>
                        <div className="text-[10px] text-slate-500 font-mono truncate">{bin.exe}</div>
                      </div>
                      <span className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold shrink-0 ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* ANDROID 1: Screen-Share & Virtual Display Detector */}
          <div className="defender-card p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-white flex items-center gap-2">
                  <Monitor className="w-5 h-5 text-red-400" />
                  <span>Screen-Sharing &amp; Remote Spy Detector</span>
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Checks for hidden virtual displays used in screen-mirroring and remote-support scams.
                </p>
              </div>
              <button
                type="button"
                onClick={handleCheckScreenSpy}
                disabled={checkingSpy}
                className="px-3 py-1.5 rounded-lg bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 text-red-200 text-xs font-bold shrink-0"
              >
                {checkingSpy ? 'Checking...' : 'Scan Displays'}
              </button>
            </div>

            <FeatureInfo
              tone="red"
              why="Phone scammers often trick victims into sharing their screen to steal OTPs and banking PINs."
              how="Reads Android's active DisplayManager list to check if any non-built-in or virtual screen-capture display is attached."
            />

            {screenSpy && (
              <div className="space-y-3 text-xs">
                <div
                  className={`p-3.5 rounded-xl border flex items-start gap-2.5 ${
                    screenSpy.screenMirroringDetected
                      ? 'bg-red-950/35 border-red-500/50 text-red-200'
                      : screenSpy.riskLevel === 'MEDIUM'
                      ? 'bg-amber-950/30 border-amber-500/40 text-amber-200'
                      : 'bg-emerald-950/25 border-emerald-500/35 text-emerald-200'
                  }`}
                >
                  {screenSpy.screenMirroringDetected ? (
                    <ShieldAlert className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
                  ) : screenSpy.riskLevel === 'MEDIUM' ? (
                    <AlertTriangle className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
                  ) : (
                    <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="font-bold">{screenSpy.riskLevel} STATUS</div>
                    <div className="mt-0.5">{screenSpy.summary}</div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-300">
                    Active Phone Displays ({screenSpy.displays.length})
                  </div>
                  {screenSpy.displays.map((d) => (
                    <div key={d.displayId} className="flex items-center justify-between p-2 rounded-lg bg-[#0B0F17] border border-white/[0.07]">
                      <span className="text-white">{d.name} (ID {d.displayId})</span>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${d.isDefault ? 'bg-emerald-500/15 text-emerald-300' : 'bg-red-500/20 text-red-300'}`}>
                        {d.isDefault ? 'BUILT-IN SAFE' : 'EXTERNAL / VIRTUAL'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* ANDROID 2: Installed App Certificate Check */}
          <div className="defender-card p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-white flex items-center gap-2">
                  <Fingerprint className="w-5 h-5 text-purple-400" />
                  <span>Installed App Certificate Check</span>
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Checks each app&apos;s X.509 SHA-256 signing certificate and debug-mode flags.
                </p>
              </div>
              <button
                type="button"
                onClick={handleAuditCerts}
                disabled={auditingCerts}
                className="px-3 py-1.5 rounded-lg bg-purple-500 hover:bg-purple-400 text-slate-950 text-xs font-bold shrink-0"
              >
                {auditingCerts ? 'Checking...' : 'Check App Certs'}
              </button>
            </div>

            <FeatureInfo
              tone="purple"
              why="Modified or pirated APKs are stripped of the original developer's signature and re-signed with a generic or debug certificate."
              how="Inspects the X.509 signing certificate fingerprint and debuggable flag of installed apps via Android PackageManager."
            />

            {certAudit && (
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2 rounded-xl bg-[#0B0F17] border border-white/[0.07]">
                    <div className="text-slate-400">Apps Checked</div>
                    <div className="text-base font-bold text-white">{certAudit.auditedCount}</div>
                  </div>
                  <div className="p-2 rounded-xl bg-[#0B0F17] border border-white/[0.07]">
                    <div className="text-slate-400">Debug-Key Signed</div>
                    <div className="text-base font-bold text-amber-300">{certAudit.debugSignedCount}</div>
                  </div>
                  <div className="p-2 rounded-xl bg-[#0B0F17] border border-white/[0.07]">
                    <div className="text-slate-400">Debuggable Mode</div>
                    <div className="text-base font-bold text-red-300">{certAudit.debuggableCount}</div>
                  </div>
                </div>

                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {certAudit.apps.map((app) => (
                    <div key={app.packageName} className="p-2.5 rounded-xl bg-[#0B0F17] border border-white/[0.07] space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-white truncate">{app.appName}</span>
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${app.riskLevel === 'TRUSTED' ? 'bg-emerald-500/15 text-emerald-300' : 'bg-red-500/20 text-red-300'}`}>
                          {app.riskLevel}
                        </span>
                      </div>
                      <div className="text-[11px] text-cyan-300 truncate">Publisher: {app.signerCn}</div>
                      <div className="text-[10px] text-slate-400 font-mono truncate">SHA-256: {app.sha256}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
