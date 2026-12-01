import React, { useState, useEffect, useCallback } from 'react';
import {
  Sparkles,
  RotateCw,
  Trash2,
  CheckSquare,
  Square,
  Search,
  Cpu,
  FolderX,
  Unplug,
  CheckCircle2,
  Smartphone,
} from 'lucide-react';
import { api } from '../api';
import type { LeftoverScanResult, LeftoverCleanResult } from '../types';
import { FeatureInfo } from './FeatureInfo';
import { useUiFeedback } from './UiFeedback';
import {
  SentinelDeviceGuard,
  isAndroidNativeApp,
  type AndroidDownloadLeftoversResult,
} from '../plugins/sentinelDeviceGuard';

interface LeftoverCleanerPanelProps {
  onCleanupDone?: () => void;
}

export const LeftoverCleanerPanel: React.FC<LeftoverCleanerPanelProps> = ({ onCleanupDone }) => {
  const isAndroid = isAndroidNativeApp();
  const { toast, confirm } = useUiFeedback();

  const [appFilter, setAppFilter] = useState('');
  const [scanning, setScanning] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [scanResult, setScanResult] = useState<LeftoverScanResult | null>(null);
  const [cleanResult, setCleanResult] = useState<LeftoverCleanResult | null>(null);

  const [selectedPids, setSelectedPids] = useState<number[]>([]);
  const [selectedFolders, setSelectedFolders] = useState<string[]>([]);
  const [selectedStartups, setSelectedStartups] = useState<string[]>([]);

  // Android fallback state
  const [androidLeftovers, setAndroidLeftovers] = useState<AndroidDownloadLeftoversResult | null>(null);
  const [androidMsg, setAndroidMsg] = useState<string | null>(null);

  const applyDefaultSelection = useCallback((res: LeftoverScanResult) => {
    setSelectedPids(
      res.processes.filter((p) => p.confidence === 'HIGH' || res.app_filter !== '').map((p) => p.pid)
    );
    setSelectedFolders(
      res.residual_folders.filter((f) => f.confidence === 'HIGH' || res.app_filter !== '').map((f) => f.path)
    );
    setSelectedStartups(res.orphaned_startup.map((s) => s.name));
  }, []);

  const runScan = useCallback(
    async (filterOverride?: string) => {
      setScanning(true);
      setCleanResult(null);
      try {
        if (isAndroid) {
          const res = await SentinelDeviceGuard.scanDownloadLeftovers();
          setAndroidLeftovers(res);
          return;
        }
        const res = await api.scanLeftovers(filterOverride !== undefined ? filterOverride : appFilter);
        setScanResult(res);
        applyDefaultSelection(res);
      } catch (err: any) {
        toast({ title: 'Leftover Scan Note', message: err.message || 'Could not scan leftovers.', variant: 'warning' });
      } finally {
        setScanning(false);
      }
    },
    [isAndroid, appFilter, applyDefaultSelection, toast]
  );

  useEffect(() => {
    let active = true;
    const init = async () => {
      if (!active) return;
      setScanning(true);
      try {
        if (isAndroid) {
          const res = await SentinelDeviceGuard.scanDownloadLeftovers();
          if (active) setAndroidLeftovers(res);
        } else {
          const res = await api.scanLeftovers('');
          if (active) {
            setScanResult(res);
            applyDefaultSelection(res);
          }
        }
      } catch {
        // Ignore silent startup scan error
      } finally {
        if (active) setScanning(false);
      }
    };
    init();
    return () => {
      active = false;
    };
  }, [isAndroid, applyDefaultSelection]);

  const togglePid = (pid: number) => {
    setSelectedPids((prev) => (prev.includes(pid) ? prev.filter((x) => x !== pid) : [...prev, pid]));
  };

  const toggleFolder = (path: string) => {
    setSelectedFolders((prev) => (prev.includes(path) ? prev.filter((x) => x !== path) : [...prev, path]));
  };

  const toggleStartup = (name: string) => {
    setSelectedStartups((prev) => (prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name]));
  };

  const selectAll = () => {
    if (!scanResult) return;
    setSelectedPids(scanResult.processes.map((p) => p.pid));
    setSelectedFolders(scanResult.residual_folders.map((f) => f.path));
    setSelectedStartups(scanResult.orphaned_startup.map((s) => s.name));
  };

  const clearSelection = () => {
    setSelectedPids([]);
    setSelectedFolders([]);
    setSelectedStartups([]);
  };

  const totalSelectedCount = selectedPids.length + selectedFolders.length + selectedStartups.length;

  const handleCleanSelected = async () => {
    if (totalSelectedCount === 0) return;

    if (selectedFolders.length > 0 || selectedStartups.length > 0) {
      const ok = await confirm({
        title: 'Clean Selected App Leftovers?',
        message: `This will stop ${selectedPids.length} background process(es), remove ${selectedFolders.length} residual folder(s), and remove ${selectedStartups.length} broken startup entry(s).`,
        confirmLabel: 'Clean & Free RAM',
        tone: 'danger',
      });
      if (!ok) return;
    }

    setCleaning(true);
    try {
      const res = await api.cleanLeftovers({
        process_pids: selectedPids,
        folder_paths: selectedFolders,
        startup_names: selectedStartups,
      });
      setCleanResult(res);
      toast({
        title: 'Leftovers Cleaned',
        message: `Freed ${res.freed_ram_mb} MB RAM & ${res.freed_disk_mb} MB storage.`,
        variant: 'success',
      });
      await runScan(appFilter);
      onCleanupDone?.();
    } catch (err: any) {
      toast({ title: 'Cleanup Failed', message: err.message, variant: 'error' });
    } finally {
      setCleaning(false);
    }
  };

  if (isAndroid) {
    return (
      <div className="defender-card p-5 space-y-4">
        <div className="flex items-center justify-between gap-3 pb-2 border-b border-white/[0.07]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Smartphone className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-white">App Leftover &amp; Background Memory Cleaner</h3>
              <p className="text-xs text-slate-400">Detects leftover APK installers and idle background apps</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => runScan()}
            disabled={scanning}
            className="px-3 py-1.5 rounded-xl bg-[#182336] border border-white/10 text-xs font-medium text-slate-200 flex items-center gap-1.5"
          >
            <RotateCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
            <span>Scan</span>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-[#0B0F17] border border-white/[0.07] text-xs">
          <div>
            <div className="text-slate-400">Leftover Installers in Downloads</div>
            <div className="text-base font-bold text-white mt-0.5">
              {androidLeftovers ? `${androidLeftovers.count} file(s) · ${androidLeftovers.totalMb} MB` : 'Ready to scan'}
            </div>
          </div>
          <button
            type="button"
            onClick={async () => {
              setCleaning(true);
              try {
                const boost = await SentinelDeviceGuard.boostBackgroundMemory();
                setAndroidMsg(`Cleared ${boost.killedPackagesCount} background apps · Freed ${boost.freedMb} MB RAM.`);
                onCleanupDone?.();
              } catch (e: any) {
                setAndroidMsg(`Note: ${e.message}`);
              } finally {
                setCleaning(false);
              }
            }}
            disabled={cleaning}
            className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{cleaning ? 'Freeing RAM...' : 'Free Background RAM'}</span>
          </button>
        </div>

        {androidMsg && (
          <div className="p-2.5 rounded-xl bg-emerald-950/30 border border-emerald-500/30 text-xs text-emerald-300">
            {androidMsg}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="defender-card p-5 space-y-4 border-emerald-500/20">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-white/[0.07]">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-white">Uninstalled &amp; Unused App Leftover Cleaner</h3>
            <p className="text-xs text-slate-400">
              Finds residual AppData folders, caches, broken startup entries, and background processes left behind after uninstalling apps (e.g., CodeX or other tools).
            </p>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            runScan(appFilter);
          }}
          className="flex items-center gap-2 shrink-0"
        >
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-500" />
            <input
              type="text"
              value={appFilter}
              onChange={(e) => setAppFilter(e.target.value)}
              placeholder="Filter app (e.g. CodeX)..."
              className="bg-[#0B101A] border border-white/10 rounded-xl pl-8 pr-3 py-2 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-emerald-500/50 w-44 sm:w-52"
            />
          </div>
          <button
            type="submit"
            disabled={scanning}
            className="px-3.5 py-2 rounded-xl bg-[#182336] hover:bg-[#202F47] text-emerald-300 border border-emerald-500/35 text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50"
          >
            <RotateCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
            <span>{scanning ? 'Scanning...' : 'Scan Leftovers'}</span>
          </button>
        </form>
      </div>

      <FeatureInfo
        tone="emerald"
        why="Even after you uninstall an app, background helpers, AppData caches, and broken startup entries often stay behind and waste RAM and storage."
        how="Cross-checks running processes, AppData/ProgramData folders, and Windows Startup entries against installed programs to spot orphaned remnants safely—never touching core Windows, drivers, or your personal documents."
      />

      {/* Summary Strip */}
      {scanResult && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-[#0B0F17] border border-white/[0.07] flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Cpu className="w-4 h-4 text-cyan-400" />
              <div>
                <div className="text-[11px] text-slate-400">Leftover / Idle Processes</div>
                <div className="font-bold text-white">
                  {scanResult.summary.process_count} process{scanResult.summary.process_count !== 1 ? 'es' : ''}
                </div>
              </div>
            </div>
            <span className="font-mono font-semibold text-cyan-300">{scanResult.summary.total_ram_mb} MB RAM</span>
          </div>

          <div className="p-3 rounded-xl bg-[#0B0F17] border border-white/[0.07] flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <FolderX className="w-4 h-4 text-amber-400" />
              <div>
                <div className="text-[11px] text-slate-400">Residual Folders &amp; Caches</div>
                <div className="font-bold text-white">
                  {scanResult.summary.folder_count} folder{scanResult.summary.folder_count !== 1 ? 's' : ''}
                </div>
              </div>
            </div>
            <span className="font-mono font-semibold text-amber-300">{scanResult.summary.total_disk_mb} MB</span>
          </div>

          <div className="p-3 rounded-xl bg-[#0B0F17] border border-white/[0.07] flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Unplug className="w-4 h-4 text-purple-400" />
              <div>
                <div className="text-[11px] text-slate-400">Broken Startup Entries</div>
                <div className="font-bold text-white">
                  {scanResult.summary.startup_count} key{scanResult.summary.startup_count !== 1 ? 's' : ''}
                </div>
              </div>
            </div>
            <span className="text-[11px] text-slate-400">{scanResult.summary.installed_apps_count} apps indexed</span>
          </div>
        </div>
      )}

      {/* Clean Result Banner */}
      {cleanResult && (
        <div className="p-3.5 rounded-xl bg-emerald-950/30 border border-emerald-500/40 text-xs text-emerald-200 flex items-start gap-2.5 animate-fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="font-semibold text-white">Cleanup Completed at {cleanResult.cleaned_at}</div>
            <div>
              Stopped <strong>{cleanResult.stopped_count}</strong> background process(es), freed{' '}
              <strong className="text-emerald-300">{cleanResult.freed_ram_mb} MB RAM</strong>, cleaned{' '}
              <strong>{cleanResult.deleted_folders_count}</strong> residual folder(s) ({cleanResult.deleted_files_count} files ·{' '}
              <strong className="text-emerald-300">{cleanResult.freed_disk_mb} MB disk</strong>), and removed{' '}
              <strong>{cleanResult.removed_startup_entries.length}</strong> broken startup key(s).
            </div>
            {cleanResult.errors.length > 0 && (
              <div className="text-[11px] text-amber-300">Note: {cleanResult.errors.slice(0, 2).join(' · ')}</div>
            )}
          </div>
        </div>
      )}

      {/* Action Controls Bar */}
      {scanResult && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-2 text-[11px]">
            <button
              type="button"
              onClick={selectAll}
              className="px-2.5 py-1 rounded-lg bg-[#0D1320] hover:bg-[#162033] text-slate-300 border border-white/10 transition-colors"
            >
              Select All
            </button>
            <button
              type="button"
              onClick={clearSelection}
              className="px-2.5 py-1 rounded-lg bg-[#0D1320] hover:bg-[#162033] text-slate-400 border border-white/10 transition-colors"
            >
              Clear Selection
            </button>
            <span className="text-slate-400 ml-1">{totalSelectedCount} selected</span>
          </div>

          <button
            type="button"
            onClick={handleCleanSelected}
            disabled={cleaning || totalSelectedCount === 0}
            className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5 transition-colors disabled:opacity-50"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{cleaning ? 'Cleaning & Freeing RAM...' : `Clean Selected (${totalSelectedCount})`}</span>
          </button>
        </div>
      )}

      {/* Detected Lists */}
      {scanResult && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Column 1: Leftover / Orphaned Background Processes */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-white flex items-center justify-between px-1">
              <span>Background Processes ({scanResult.processes.length})</span>
              <span className="text-[11px] font-normal text-slate-400">Frees RAM immediately</span>
            </div>

            {scanResult.processes.length === 0 ? (
              <div className="p-4 rounded-xl bg-[#0B0F17] border border-white/[0.07] text-xs text-slate-400 text-center">
                No leftover or idle background processes detected.
              </div>
            ) : (
              <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                {scanResult.processes.map((proc) => {
                  const checked = selectedPids.includes(proc.pid);
                  return (
                    <div
                      key={proc.id}
                      onClick={() => togglePid(proc.pid)}
                      className={`p-2.5 rounded-xl border cursor-pointer transition-colors text-xs flex items-start justify-between gap-2 ${
                        checked
                          ? 'bg-[#121E2D] border-emerald-500/40'
                          : 'bg-[#0B0F17] border-white/[0.07] hover:bg-[#111827]'
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        {checked ? (
                          <CheckSquare className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-semibold text-white truncate">{proc.name}</span>
                            <span className="text-[10px] text-slate-400 font-mono">PID {proc.pid}</span>
                            <span
                              className={`text-[9px] px-1.5 py-0.2 rounded border font-semibold ${
                                proc.confidence === 'HIGH'
                                  ? 'bg-amber-950/80 text-amber-300 border-amber-500/40'
                                  : 'bg-cyan-950/70 text-cyan-300 border-cyan-500/30'
                              }`}
                            >
                              {proc.category}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5">{proc.reason}</div>
                        </div>
                      </div>
                      <span className="font-mono text-[11px] text-cyan-300 shrink-0">{proc.memory_mb} MB</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Column 2: Residual Folders + Orphaned Startup Keys */}
          <div className="space-y-3">
            <div className="space-y-2">
              <div className="text-xs font-semibold text-white flex items-center justify-between px-1">
                <span>Residual App Folders &amp; Caches ({scanResult.residual_folders.length})</span>
                <span className="text-[11px] font-normal text-slate-400">Frees storage space</span>
              </div>

              {scanResult.residual_folders.length === 0 ? (
                <div className="p-4 rounded-xl bg-[#0B0F17] border border-white/[0.07] text-xs text-slate-400 text-center">
                  No residual uninstalled app folders found.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                  {scanResult.residual_folders.map((dir) => {
                    const checked = selectedFolders.includes(dir.path);
                    return (
                      <div
                        key={dir.id}
                        onClick={() => toggleFolder(dir.path)}
                        className={`p-2.5 rounded-xl border cursor-pointer transition-colors text-xs flex items-start justify-between gap-2 ${
                          checked
                            ? 'bg-[#121E2D] border-amber-500/40'
                            : 'bg-[#0B0F17] border-white/[0.07] hover:bg-[#111827]'
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          {checked ? (
                            <CheckSquare className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-semibold text-white truncate">{dir.name}</span>
                              <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-800 text-slate-300 border border-slate-700">
                                {dir.location_label}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-400 font-mono truncate mt-0.5">{dir.path}</div>
                            <div className="text-[11px] text-slate-400 mt-0.5">{dir.reason}</div>
                          </div>
                        </div>
                        <span className="font-mono text-[11px] text-amber-300 shrink-0">{dir.size_mb} MB</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {scanResult.orphaned_startup.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-white px-1">
                  Broken Startup Entries ({scanResult.orphaned_startup.length})
                </div>
                <div className="space-y-1.5 max-h-32 overflow-y-auto pr-1">
                  {scanResult.orphaned_startup.map((st) => {
                    const checked = selectedStartups.includes(st.name);
                    return (
                      <div
                        key={st.id}
                        onClick={() => toggleStartup(st.name)}
                        className={`p-2 rounded-xl border cursor-pointer transition-colors text-xs flex items-start gap-2.5 ${
                          checked
                            ? 'bg-[#121E2D] border-purple-500/40'
                            : 'bg-[#0B0F17] border-white/[0.07]'
                        }`}
                      >
                        {checked ? (
                          <CheckSquare className="w-4 h-4 text-purple-400 shrink-0 mt-0.5" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0">
                          <div className="font-semibold text-white truncate">{st.name}</div>
                          <div className="text-[10px] text-slate-400 truncate">{st.reason}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
