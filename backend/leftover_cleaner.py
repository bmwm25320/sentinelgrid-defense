"""
SentinelGrid Defense - Uninstalled & Unused App Leftover Cleaner.
Detects and safely cleans:
  1. Leftover / orphaned background processes (missing executables, uninstalled app helpers, inactive background tasks)
  2. Residual AppData / ProgramData folders & caches left behind after uninstalling software
  3. Broken / orphaned Windows Startup registry entries pointing to missing executables
"""
import os
import re
import shutil
import platform
from datetime import datetime
from typing import Any, Callable, Dict, List, Optional, Set, Tuple

import psutil

try:
    import winreg
except ImportError:
    winreg = None

# Normalized (alphanumeric lowercase) folder names that must NEVER be flagged for deletion
_PROTECTED_VENDOR_DIRS: Set[str] = {
    "microsoft", "windows", "windowsapps", "google", "mozilla", "apple",
    "intel", "amd", "nvidia", "realtek", "hp", "hewlettpackard", "dell",
    "lenovo", "asus", "acer", "python", "python311", "python312", "programs",
    "packages", "temp", "tmp", "crashdumps", "d3dscache", "fontconfig",
    "iconcache", "thumbnails", "elevateddiagnostics", "connecteddevicesplatform",
    "comms", "diagnostics", "history", "internetexplorer", "npm", "npmcache",
    "node", "nodejs", "yarn", "pnpm", "pip", "uv", "git", "github", "docker",
    "vscode", "code", "antigravity", "sentinelgrid", "sentinelgriddefense",
    "squirreltemp", "peerdistrepub", "speech", "virtualstore", "low",
    "applicationdata", "localsettings", "commonfiles", "windowsdefender",
    "microsoftnet", "packagecache", "usoprivate", "usoshared", "ssh",
    "cloudflare", "openai", "anthropic", "gemini", "capacitor", "android",
    "gradle", "java", "oracle", "dotnet", "nuget", "cache", "msplaywright",
    "playwright", "electron", "pipcache", "uvcache", "ruff", "mypy",
    "dbg", "cef", "webcache", "onedrive", "microsoftedge",
}

# Process substrings that belong to Windows kernel, drivers, AV, or cloud sync and must never be stopped
_PROTECTED_PROCESS_SUBSTRINGS = (
    "memcompression", "registry", "vmmem", "defender", "msmpeng", "nissrv",
    "securityhealth", "filesynchelper", "onedrive", "realtek", "rtk",
    "hpsystemevent", "hpcomm", "intel", "nvidia", "amd", "dwm", "csrss",
    "svchost", "explorer", "shell", "widgetboard", "lockapp", "sihost",
    "taskhost", "runtimebroker", "search", "ctfmon", "audiodg", "spoolsv",
    "gamingservices", "gameinput", "webview", "sentinel", "antigravity",
    "python", "uvicorn", "node", "language_server",
)

_ORPHAN_HELPER_KEYWORDS = (
    "helper", "updater", "update", "crashhandler", "crashpad",
    "telemetry", "daemon", "agent", "background", "codex", "launcher",
)

_RESIDUAL_CACHE_NAMES = {
    "cache", "cache_data", "code cache", "gpucache", "dawncache",
    "shadercache", "crashdumps", "logs", "log", "temp", "tmp",
}

_UNINSTALL_REG_PATHS = (
    r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall",
    r"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall",
)
_STARTUP_RUN_PATH = r"Software\Microsoft\Windows\CurrentVersion\Run"


def _is_windows() -> bool:
    return platform.system().lower() == "windows"


def _normalize_token(text: str) -> str:
    return re.sub(r"[^a-z0-9]", "", (text or "").lower())


def _safe_dir_size(path: str, max_files: int = 1500) -> Tuple[int, int]:
    """Returns (total_bytes, file_count) bounded for fast responsiveness."""
    total_bytes = 0
    file_count = 0
    try:
        for root, _, files in os.walk(path):
            for fname in files:
                file_count += 1
                fpath = os.path.join(root, fname)
                try:
                    total_bytes += os.path.getsize(fpath)
                except OSError:
                    pass
                if file_count >= max_files:
                    return total_bytes, file_count
    except OSError:
        pass
    return total_bytes, file_count


def _extract_exe_from_command(command: str) -> str:
    """Extracts the target executable path from quoted or unquoted Windows command lines."""
    cmd = (command or "").strip()
    if not cmd:
        return ""
    if cmd.startswith('"'):
        end = cmd.find('"', 1)
        if end > 1:
            return cmd[1:end].strip()
    m = re.match(r'^([^\r\n]+?\.(?:exe|bat|cmd|vbs|msi|lnk))\b', cmd, re.IGNORECASE)
    if m:
        return m.group(1).strip().strip('"')
    return cmd.split()[0].strip('"')


def _is_internal_protected_proc(name: str, exe: str) -> bool:
    low_name = (name or "").lower()
    low_exe = (exe or "").lower()
    if any(sub in low_name for sub in _PROTECTED_PROCESS_SUBSTRINGS):
        return True
    if low_exe and (
        "\\windows\\system32\\" in low_exe
        or "\\windows\\syswow64\\" in low_exe
        or "\\windows\\systemapps\\" in low_exe
    ):
        return True
    return False


def _get_installed_inventory() -> Tuple[Set[str], List[str], int]:
    """Collects normalized names/publishers/install locations of currently installed software."""
    tokens: Set[str] = set()
    install_dirs: List[str] = []
    app_count = 0

    if _is_windows() and winreg is not None:
        hives = [
            (winreg.HKEY_LOCAL_MACHINE, p) for p in _UNINSTALL_REG_PATHS
        ] + [
            (winreg.HKEY_CURRENT_USER, r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall")
        ]
        for hive, reg_path in hives:
            try:
                with winreg.OpenKey(hive, reg_path) as root_key:
                    sub_count = winreg.QueryInfoKey(root_key)[0]
                    for i in range(sub_count):
                        try:
                            sub_name = winreg.EnumKey(root_key, i)
                            with winreg.OpenKey(root_key, sub_name) as sub_key:
                                disp = ""
                                pub = ""
                                loc = ""
                                try:
                                    disp = str(winreg.QueryValueEx(sub_key, "DisplayName")[0] or "")
                                except OSError:
                                    pass
                                try:
                                    pub = str(winreg.QueryValueEx(sub_key, "Publisher")[0] or "")
                                except OSError:
                                    pass
                                try:
                                    loc = str(winreg.QueryValueEx(sub_key, "InstallLocation")[0] or "")
                                except OSError:
                                    pass
                                if disp:
                                    app_count += 1
                                    nt = _normalize_token(disp)
                                    if len(nt) >= 3:
                                        tokens.add(nt)
                                    for word in re.split(r"[\s\-_.()]+", disp):
                                        wn = _normalize_token(word)
                                        if len(wn) >= 4:
                                            tokens.add(wn)
                                if pub:
                                    pn = _normalize_token(pub)
                                    if len(pn) >= 3:
                                        tokens.add(pn)
                                if loc and os.path.isdir(loc):
                                    install_dirs.append(os.path.abspath(loc).lower())
                                    ln = _normalize_token(os.path.basename(loc))
                                    if len(ln) >= 3:
                                        tokens.add(ln)
                        except OSError:
                            continue
            except OSError:
                continue

        # Also index Program Files, WindowsApps, and LocalAppData\Packages (MSIX/Store apps)
        app_dirs = [
            os.environ.get("ProgramFiles", ""),
            os.environ.get("ProgramFiles(x86)", ""),
            os.path.join(os.environ.get("ProgramFiles", ""), "WindowsApps") if os.environ.get("ProgramFiles") else "",
            os.path.join(os.environ.get("LOCALAPPDATA", ""), "Packages") if os.environ.get("LOCALAPPDATA") else "",
            os.path.join(os.environ.get("LOCALAPPDATA", ""), "Programs") if os.environ.get("LOCALAPPDATA") else "",
        ]
        for parent_dir in app_dirs:
            if parent_dir and os.path.isdir(parent_dir):
                is_user_programs = parent_dir.lower().endswith("\\programs")
                try:
                    with os.scandir(parent_dir) as it:
                        for entry in it:
                            if entry.is_dir():
                                if is_user_programs:
                                    # Only treat %LOCALAPPDATA%\Programs\<App> as installed if an .exe still exists inside it
                                    try:
                                        with os.scandir(entry.path) as sub_it:
                                            has_exe = any(
                                                sub.name.lower().endswith(".exe")
                                                for sub in sub_it
                                            )
                                        if not has_exe:
                                            continue
                                    except OSError:
                                        continue
                                n = _normalize_token(entry.name)
                                if len(n) >= 3:
                                    tokens.add(n)
                                for seg in re.split(r"[\s\-_.]+", entry.name):
                                    sn = _normalize_token(seg)
                                    if len(sn) >= 4:
                                        tokens.add(sn)
                                install_dirs.append(os.path.abspath(entry.path).lower())
                except OSError:
                    pass

    return tokens, install_dirs, app_count


def _matches_installed(folder_name: str, installed_tokens: Set[str]) -> bool:
    norm = _normalize_token(folder_name)
    if not norm or len(norm) < 3:
        return True
    if norm in installed_tokens:
        return True
    for tok in installed_tokens:
        if len(tok) >= 4 and (norm in tok or tok in norm):
            return True
    return False


def _is_safe_cleanup_root(candidate_path: str) -> bool:
    """Strictly ensures deletions can ONLY occur inside user/app residual directories."""
    abs_p = os.path.abspath(candidate_path)
    low = abs_p.lower()
    allowed_roots = [
        os.environ.get("LOCALAPPDATA", ""),
        os.environ.get("APPDATA", ""),
        os.environ.get("ProgramData", ""),
        os.environ.get("TEMP", ""),
    ]
    for root in allowed_roots:
        if not root:
            continue
        abs_r = os.path.abspath(root).lower()
        if low.startswith(abs_r + os.sep) and len(abs_p) > len(abs_r) + 2:
            rel = low[len(abs_r) + 1 :]
            top_seg = rel.split(os.sep)[0]
            if _normalize_token(top_seg) in _PROTECTED_VENDOR_DIRS:
                return False
            return True
    return False


def scan_leftover_processes(
    is_protected_fn: Callable[[Optional[str], Optional[int]], bool],
    fg_pid: int = 0,
    installed_tokens: Optional[Set[str]] = None,
    app_filter: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """Detects orphaned, missing-binary, uninstalled-helper, and idle unused processes."""
    if installed_tokens is None:
        installed_tokens, _, _ = _get_installed_inventory()

    filter_norm = _normalize_token(app_filter or "")
    results: List[Dict[str, Any]] = []

    for proc in psutil.process_iter(["pid", "name", "exe", "memory_info", "cpu_percent"]):
        try:
            pid = proc.info.get("pid")
            name = proc.info.get("name") or ""
            exe = proc.info.get("exe") or ""
            mem_info = proc.info.get("memory_info")
            if not name or not mem_info:
                continue
            if pid == fg_pid or is_protected_fn(name, pid) or _is_internal_protected_proc(name, exe):
                continue

            low_name = name.lower()
            low_exe = exe.lower()
            mem_mb = round(mem_info.rss / (1024 * 1024), 1)

            if filter_norm:
                if filter_norm not in _normalize_token(name) and filter_norm not in _normalize_token(exe):
                    continue

            exe_missing = bool(exe) and not os.path.exists(exe)
            in_temp = "\\temp\\" in low_exe
            stem_norm = _normalize_token(os.path.splitext(name)[0])
            is_helper = any(k in low_name for k in _ORPHAN_HELPER_KEYWORDS)
            matches_installed = _matches_installed(os.path.splitext(name)[0], installed_tokens)
            cpu = proc.info.get("cpu_percent") or 0.0

            category = ""
            reason = ""
            confidence = "MEDIUM"

            if exe_missing:
                category = "Orphaned (Binary Deleted)"
                reason = f"Executable file no longer exists at '{exe}', but process is still using {mem_mb} MB RAM."
                confidence = "HIGH"
            elif in_temp:
                category = "Residual Temp Process"
                reason = f"Background process running from temporary folder ({mem_mb} MB RAM)."
                confidence = "HIGH"
            elif filter_norm:
                category = "Matched App Process"
                reason = f"Background process matching '{app_filter}' ({mem_mb} MB RAM)."
                confidence = "HIGH"
            elif is_helper and not matches_installed and stem_norm not in _PROTECTED_VENDOR_DIRS:
                category = "Uninstalled App Helper"
                reason = f"Background helper/updater with no matching installed program ({mem_mb} MB RAM)."
                confidence = "HIGH"
            elif cpu == 0.0 and mem_mb >= 20.0 and is_helper:
                category = "Inactive Background Helper"
                reason = f"Idle background helper using {mem_mb} MB RAM with 0% CPU."
                confidence = "MEDIUM"
            else:
                continue

            results.append({
                "id": f"proc_{pid}",
                "pid": pid,
                "name": name,
                "exe": exe or "Detached / Unknown Path",
                "memory_mb": mem_mb,
                "category": category,
                "reason": reason,
                "confidence": confidence,
            })
        except (psutil.NoSuchProcess, psutil.AccessDenied, OSError):
            continue

    results.sort(key=lambda r: (0 if r["confidence"] == "HIGH" else 1, -r["memory_mb"]))
    return results[:40]


def scan_residual_folders(
    installed_tokens: Optional[Set[str]] = None,
    active_exe_dirs: Optional[Set[str]] = None,
    app_filter: Optional[str] = None,
    max_folders: int = 30,
) -> List[Dict[str, Any]]:
    """Scans AppData / ProgramData for residual folders & caches from uninstalled software."""
    if installed_tokens is None:
        installed_tokens, _, _ = _get_installed_inventory()

    if active_exe_dirs is None:
        active_exe_dirs = set()
        for proc in psutil.process_iter(["exe"]):
            try:
                ex = proc.info.get("exe")
                if ex:
                    active_exe_dirs.add(os.path.abspath(os.path.dirname(ex)).lower())
            except (psutil.NoSuchProcess, psutil.AccessDenied):
                continue

    filter_norm = _normalize_token(app_filter or "")
    scan_roots = [
        ("Local AppData", os.environ.get("LOCALAPPDATA", "")),
        ("Roaming AppData", os.environ.get("APPDATA", "")),
        ("ProgramData", os.environ.get("ProgramData", "")),
    ]

    findings: List[Dict[str, Any]] = []
    seen_paths: Set[str] = set()

    for loc_label, root_dir in scan_roots:
        if not root_dir or not os.path.isdir(root_dir):
            continue
        try:
            with os.scandir(root_dir) as it:
                for entry in it:
                    if not entry.is_dir(follow_symlinks=False):
                        continue
                    fname = entry.name
                    norm_name = _normalize_token(fname)
                    if not norm_name or norm_name in _PROTECTED_VENDOR_DIRS:
                        continue
                    abs_path = os.path.abspath(entry.path)
                    low_path = abs_path.lower()
                    if low_path in seen_paths or not _is_safe_cleanup_root(abs_path):
                        continue

                    if filter_norm:
                        if filter_norm not in norm_name:
                            continue
                    else:
                        if _matches_installed(fname, installed_tokens):
                            continue
                        if any(ad.startswith(low_path) or low_path.startswith(ad) for ad in active_exe_dirs):
                            continue

                    size_bytes, file_count = _safe_dir_size(abs_path, max_files=1200)
                    if file_count == 0 and not filter_norm:
                        continue

                    has_cache_sub = False
                    try:
                        with os.scandir(abs_path) as sub_it:
                            for sub in sub_it:
                                if sub.name.lower() in _RESIDUAL_CACHE_NAMES or sub.name.lower().endswith((".log", ".tmp")):
                                    has_cache_sub = True
                                    break
                    except OSError:
                        pass

                    size_mb = round(size_bytes / (1024 * 1024), 2)
                    if not filter_norm and size_bytes < 1024 and not has_cache_sub:
                        continue

                    seen_paths.add(low_path)
                    reason = (
                        f"Folder matches filter '{app_filter}' in {loc_label} ({file_count} files)."
                        if filter_norm
                        else f"No matching installed app found ({file_count} residual files{', includes cache/logs' if has_cache_sub else ''})."
                    )
                    findings.append({
                        "id": f"dir_{len(findings)}_{norm_name}",
                        "name": fname,
                        "path": abs_path,
                        "location_label": loc_label,
                        "size_mb": size_mb,
                        "file_count": file_count,
                        "reason": reason,
                        "confidence": "HIGH" if (has_cache_sub or filter_norm) else "MEDIUM",
                    })
        except OSError:
            continue

    findings.sort(key=lambda x: (-x["size_mb"], -x["file_count"]))
    return findings[:max_folders]


def scan_orphaned_startup_entries(app_filter: Optional[str] = None) -> List[Dict[str, Any]]:
    """Finds Windows Startup Run keys pointing to deleted/uninstalled executables."""
    entries: List[Dict[str, Any]] = []
    if not _is_windows() or winreg is None:
        return entries

    filter_norm = _normalize_token(app_filter or "")
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, _STARTUP_RUN_PATH) as key:
            count = winreg.QueryInfoKey(key)[1]
            for i in range(count):
                name, val, _ = winreg.EnumValue(key, i)
                cmd = str(val or "")
                if "sentinelgrid" in name.lower():
                    continue
                exe_path = _extract_exe_from_command(cmd)
                expanded = os.path.expandvars(exe_path)
                is_missing = (
                    bool(expanded)
                    and (":" in expanded or expanded.startswith("\\\\"))
                    and not os.path.exists(expanded)
                )
                matches_filter = bool(filter_norm) and (
                    filter_norm in _normalize_token(name) or filter_norm in _normalize_token(cmd)
                )
                if is_missing or matches_filter:
                    entries.append({
                        "id": f"reg_{name}",
                        "name": name,
                        "command": cmd,
                        "exe_path": expanded,
                        "reason": (
                            f"Target executable missing on disk: '{expanded}'"
                            if is_missing
                            else f"Matches app filter '{app_filter}'"
                        ),
                    })
    except OSError:
        pass
    return entries


def scan_all_leftovers(
    is_protected_fn: Callable[[Optional[str], Optional[int]], bool],
    fg_pid: int = 0,
    app_filter: Optional[str] = None,
) -> Dict[str, Any]:
    """Unified scan for leftover processes, residual AppData/cache folders, and broken startup keys."""
    installed_tokens, _, installed_count = _get_installed_inventory()

    active_exe_dirs: Set[str] = set()
    for proc in psutil.process_iter(["exe"]):
        try:
            ex = proc.info.get("exe")
            if ex:
                active_exe_dirs.add(os.path.abspath(os.path.dirname(ex)).lower())
        except (psutil.NoSuchProcess, psutil.AccessDenied):
            continue

    processes = scan_leftover_processes(
        is_protected_fn=is_protected_fn,
        fg_pid=fg_pid,
        installed_tokens=installed_tokens,
        app_filter=app_filter,
    )
    residual_folders = scan_residual_folders(
        installed_tokens=installed_tokens,
        active_exe_dirs=active_exe_dirs,
        app_filter=app_filter,
    )
    orphaned_startup = scan_orphaned_startup_entries(app_filter=app_filter)

    total_ram_mb = round(sum(p["memory_mb"] for p in processes), 1)
    total_disk_mb = round(sum(f["size_mb"] for f in residual_folders), 2)

    return {
        "app_filter": (app_filter or "").strip(),
        "processes": processes,
        "residual_folders": residual_folders,
        "orphaned_startup": orphaned_startup,
        "summary": {
            "process_count": len(processes),
            "total_ram_mb": total_ram_mb,
            "folder_count": len(residual_folders),
            "total_disk_mb": total_disk_mb,
            "startup_count": len(orphaned_startup),
            "installed_apps_count": installed_count,
            "scanned_at": datetime.now().strftime("%H:%M:%S"),
        },
    }


def clean_leftovers(
    process_pids: List[int],
    folder_paths: List[str],
    startup_names: List[str],
    is_protected_fn: Callable[[Optional[str], Optional[int]], bool],
    fg_pid: int = 0,
    trim_ram_fn: Optional[Callable[[], int]] = None,
) -> Dict[str, Any]:
    """Safely stops selected leftover processes, removes validated residual folders, and cleans broken startup keys."""
    vm_before = psutil.virtual_memory()
    stopped_processes: List[Dict[str, Any]] = []
    deleted_folders: List[str] = []
    deleted_files = 0
    freed_disk_bytes = 0
    freed_proc_mb = 0.0
    removed_startup: List[str] = []
    errors: List[str] = []

    for pid in set(process_pids or []):
        if pid == fg_pid or is_protected_fn(None, pid):
            continue
        try:
            proc = psutil.Process(pid)
            pname = proc.name()
            pexe = proc.exe() or ""
            if is_protected_fn(pname, pid) or _is_internal_protected_proc(pname, pexe):
                continue
            mem_mb = round(proc.memory_info().rss / (1024 * 1024), 1)
            proc.terminate()
            try:
                proc.wait(timeout=0.5)
            except psutil.TimeoutExpired:
                proc.kill()
            stopped_processes.append({"pid": pid, "name": pname, "memory_mb": mem_mb})
            freed_proc_mb += mem_mb
        except (psutil.NoSuchProcess, psutil.AccessDenied, OSError) as exc:
            errors.append(f"Process PID {pid}: {exc}")

    for raw_path in set(folder_paths or []):
        abs_p = os.path.abspath(raw_path)
        if not os.path.exists(abs_p) or not os.path.isdir(abs_p):
            continue
        if not _is_safe_cleanup_root(abs_p):
            errors.append(f"Skipped protected path: {abs_p}")
            continue
        sz_bytes, f_count = _safe_dir_size(abs_p, max_files=5000)
        try:
            shutil.rmtree(abs_p, ignore_errors=False)
            deleted_folders.append(abs_p)
            deleted_files += f_count
            freed_disk_bytes += sz_bytes
        except Exception:
            removed_inner = 0
            freed_inner = 0
            for root, dirs, files in os.walk(abs_p, topdown=False):
                for fn in files:
                    fp = os.path.join(root, fn)
                    try:
                        fsz = os.path.getsize(fp)
                        os.remove(fp)
                        removed_inner += 1
                        freed_inner += fsz
                    except OSError:
                        pass
                for dn in dirs:
                    try:
                        os.rmdir(os.path.join(root, dn))
                    except OSError:
                        pass
            if removed_inner > 0:
                deleted_folders.append(abs_p)
                deleted_files += removed_inner
                freed_disk_bytes += freed_inner
            else:
                errors.append(f"In use / locked: {os.path.basename(abs_p)}")

    if _is_windows() and winreg is not None and startup_names:
        try:
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, _STARTUP_RUN_PATH, 0, winreg.KEY_SET_VALUE) as key:
                for sname in set(startup_names):
                    if "sentinelgrid" in sname.lower():
                        continue
                    try:
                        winreg.DeleteValue(key, sname)
                        removed_startup.append(sname)
                    except OSError as exc:
                        errors.append(f"Startup '{sname}': {exc}")
        except OSError as exc:
            errors.append(f"Registry access: {exc}")

    trimmed_count = 0
    if trim_ram_fn is not None:
        try:
            trimmed_count = trim_ram_fn()
        except Exception:
            pass

    vm_after = psutil.virtual_memory()
    os_freed_mb = max(0.0, round((vm_after.available - vm_before.available) / (1024 * 1024), 1))
    total_freed_ram_mb = round(max(freed_proc_mb, os_freed_mb), 1)

    return {
        "status": "cleaned",
        "stopped_processes": stopped_processes,
        "stopped_count": len(stopped_processes),
        "freed_ram_mb": total_freed_ram_mb,
        "trimmed_processes_count": trimmed_count,
        "deleted_folders": deleted_folders,
        "deleted_folders_count": len(deleted_folders),
        "deleted_files_count": deleted_files,
        "freed_disk_mb": round(freed_disk_bytes / (1024 * 1024), 2),
        "removed_startup_entries": removed_startup,
        "errors": errors,
        "cleaned_at": datetime.now().strftime("%H:%M:%S"),
    }
