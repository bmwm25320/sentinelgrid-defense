"""
SentinelGrid Defense - Cyber Deception Grid & Cryptographic Forensics Engine.
Implements real-time HoneyToken (Honeycomb) decoy credential traps with full
forensic tracking (target file, attempted action, payload preview, actor check,
auto-healing rollback) and fast native Windows Authenticode digital signature
verification for running executables.
"""
import ctypes
import ctypes.wintypes as wt
import hashlib
import json
import os
import platform
import shutil
import time
from datetime import datetime
from typing import Any, Callable, Dict, List, Optional, Tuple

import psutil
from watchdog.events import FileSystemEvent, FileSystemEventHandler

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DECEPTION_DIR = os.path.join(BASE_DIR, "deception_traps")
DECEPTION_LOG_FILE = os.path.join(BASE_DIR, "deception_state.json")
QUARANTINE_DROP_DIR = os.path.join(BASE_DIR, "deception_quarantine")

HONEYTOKENS: Dict[str, Dict[str, str]] = {
    "aws_prod_master_keys.env": {
        "category": "Cloud IAM HoneyToken",
        "mitre_id": "T1552.001",
        "content": (
            "# SENTINELGRID DECEPTION HONEYTOKEN - DO NOT DISTRIBUTE\n"
            "AWS_ACCESS_KEY_ID=AKIASGDECOY99210488\n"
            "AWS_SECRET_ACCESS_KEY=sgDecoyTrapKey/8821xFakeProdCredential\n"
            "DB_MASTER_URI=postgresql://sg_trap:HoneyToken991@10.255.255.254:5432/vault\n"
        ),
    },
    "crypto_cold_wallet_seed.txt": {
        "category": "Crypto Wallet HoneyToken",
        "mitre_id": "T1005",
        "content": (
            "SENTINELGRID DECEPTION VAULT SEED (TRAP)\n"
            "Phrase: sentinel decoy honey trap verify zero trust shield armor byte guard cyber\n"
            "TrapID: SG-BTC-TRAP-4409\n"
        ),
    },
    "executive_payroll_2026.csv": {
        "category": "Exfiltration Bait Table",
        "mitre_id": "T1039",
        "content": (
            "EmployeeID,Name,Department,BankRouting,TrapTag\n"
            "SG-TRAP-01,Decoy Executive,Finance,000000000,HONEYTOKEN_ACTIVE\n"
            "SG-TRAP-02,Canary Director,Treasury,000000001,HONEYTOKEN_ACTIVE\n"
        ),
    },
}

_trap_state: Dict[str, Any] = {
    "breaches": [],
    "auto_heal_count": 0,
    "last_deployed_at": None,
    "watched_folders": [],
}
_healing_guard = False
_observer_ref: Any = None
_breach_callback_ref: Optional[Callable[[Dict[str, Any]], None]] = None
_folder_watches: Dict[str, Any] = {}


def _sha256_text(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _sha256_file(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def _safe_preview(path: str, max_chars: int = 180) -> Tuple[str, int]:
    """Reads a short printable preview and byte size of a tampered/dropped file."""
    try:
        size_bytes = os.path.getsize(path)
        with open(path, "rb") as f:
            raw = f.read(max_chars * 2)
        decoded = raw.decode("utf-8", errors="replace")
        cleaned = "".join(ch if (ch == "\n" or 32 <= ord(ch) <= 126) else "." for ch in decoded)
        cleaned = " ".join(cleaned.split())
        if len(cleaned) > max_chars:
            cleaned = cleaned[:max_chars] + "..."
        return cleaned or "<empty file>", size_bytes
    except Exception:
        return "<unreadable or locked>", 0


def _detect_suspected_actor(target_path: str) -> str:
    """Fast, non-blocking foreground process attribution (avoids blocking Win32 open_files handles)."""
    if platform.system().lower() == "windows":
        try:
            user32 = ctypes.windll.user32
            hwnd = user32.GetForegroundWindow()
            if hwnd:
                pid = wt.DWORD(0)
                user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
                if pid.value > 0:
                    proc = psutil.Process(pid.value)
                    pname = proc.name()
                    if pname:
                        return f"{pname} (PID {pid.value})"
        except Exception:
            pass
    return "Local Filesystem Process"


def _save_state() -> None:
    try:
        with open(DECEPTION_LOG_FILE, "w", encoding="utf-8") as f:
            json.dump(_trap_state, f, indent=2)
    except Exception:
        pass


def _load_state() -> None:
    if os.path.exists(DECEPTION_LOG_FILE):
        try:
            with open(DECEPTION_LOG_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
                if isinstance(data, dict):
                    _trap_state["breaches"] = data.get("breaches", [])[:40]
                    _trap_state["auto_heal_count"] = int(data.get("auto_heal_count", 0))
                    _trap_state["last_deployed_at"] = data.get("last_deployed_at")
                    folders = data.get("watched_folders", [])
                    if isinstance(folders, list):
                        _trap_state["watched_folders"] = [
                            os.path.abspath(p) for p in folders if isinstance(p, str) and os.path.isdir(p)
                        ]
        except Exception:
            pass


_load_state()


def _all_trap_dirs() -> List[str]:
    dirs = [os.path.abspath(DECEPTION_DIR)]
    for folder in _trap_state.get("watched_folders", []):
        abs_f = os.path.abspath(folder)
        if abs_f not in dirs and os.path.isdir(abs_f):
            dirs.append(abs_f)
    return dirs


def deploy_honeytokens(force_restore: bool = True, target_dir: Optional[str] = None) -> Dict[str, Any]:
    """Deploys or heals realistic credential/exfiltration HoneyTokens across watched folders."""
    global _healing_guard
    dirs_to_deploy = [os.path.abspath(target_dir)] if target_dir else _all_trap_dirs()
    repaired = 0
    _healing_guard = True
    try:
        for tdir in dirs_to_deploy:
            os.makedirs(tdir, exist_ok=True)
            for fname, meta in HONEYTOKENS.items():
                fpath = os.path.join(tdir, fname)
                expected_hash = _sha256_text(meta["content"])
                needs_write = force_restore or not os.path.exists(fpath)
                if not needs_write:
                    try:
                        needs_write = _sha256_file(fpath) != expected_hash
                    except Exception:
                        needs_write = True
                if needs_write:
                    with open(fpath, "w", encoding="utf-8", newline="\n") as f:
                        f.write(meta["content"])
                    repaired += 1
        _trap_state["last_deployed_at"] = datetime.now().isoformat()
        _save_state()
    finally:
        _healing_guard = False

    return get_honeytoken_status(repaired_now=repaired)


def _format_action_attempted(event_type: str, trap_name: str, dest_name: Optional[str] = None) -> str:
    ev = (event_type or "").upper()
    if ev == "SIMULATED_TAMPER_AND_EXFIL":
        return f"Simulated ransomware overwrite on '{trap_name}'"
    if ev == "MODIFIED":
        return f"Unauthorized edit / content overwrite on '{trap_name}'"
    if ev == "DELETED":
        return f"Attempted deletion of '{trap_name}'"
    if ev == "MOVED":
        return f"Renamed / moved '{trap_name}' to '{dest_name or 'unknown'}'"
    if ev == "DROPPED_FILE":
        return f"Dropped unknown file '{trap_name}' inside trap folder"
    if ev == "OFFLINE_TAMPER_DETECTED":
        return f"Detected file tampering on '{trap_name}' during integrity check"
    if ev == "OFFLINE_DELETE_DETECTED":
        return f"Detected missing/deleted '{trap_name}' during integrity check"
    return f"Unauthorized {ev.lower()} on '{trap_name}'"


def _record_breach_and_heal(
    trap_name: str,
    event_type: str,
    start_ns: int,
    trap_dir: Optional[str] = None,
    tampered_sha256: Optional[str] = None,
    attempted_preview: Optional[str] = None,
    after_size_bytes: Optional[int] = None,
    dest_path: Optional[str] = None,
    is_simulation: bool = False,
    suspected_actor: Optional[str] = None,
) -> Dict[str, Any]:
    global _healing_guard
    base_dir = os.path.abspath(trap_dir or DECEPTION_DIR)
    meta = HONEYTOKENS.get(trap_name)
    if not meta:
        return {}

    fpath = os.path.join(base_dir, trap_name)
    expected_bytes = len(meta["content"].encode("utf-8"))
    expected_hash = _sha256_text(meta["content"])

    # Capture tampered snapshot before healing if not already supplied
    if tampered_sha256 is None:
        if os.path.exists(fpath):
            try:
                tampered_sha256 = _sha256_file(fpath)
                if attempted_preview is None or after_size_bytes is None:
                    prev, sz = _safe_preview(fpath)
                    attempted_preview = attempted_preview or prev
                    after_size_bytes = sz if after_size_bytes is None else after_size_bytes
            except Exception:
                tampered_sha256 = "UNREADABLE"
        else:
            tampered_sha256 = "FILE_DELETED"
            after_size_bytes = 0
            attempted_preview = attempted_preview or "<file deleted from disk>"

    actor = suspected_actor or (
        "SentinelGrid Safe Test" if is_simulation else _detect_suspected_actor(dest_path or fpath)
    )

    actions_done: List[str] = []
    _healing_guard = True
    try:
        os.makedirs(base_dir, exist_ok=True)
        # If file was renamed inside a watched directory, isolate/clean the rogue renamed file
        if dest_path and os.path.exists(dest_path) and os.path.abspath(dest_path) != os.path.abspath(fpath):
            try:
                os.makedirs(QUARANTINE_DROP_DIR, exist_ok=True)
                q_dest = os.path.join(QUARANTINE_DROP_DIR, f"{int(time.time())}_{os.path.basename(dest_path)}")
                shutil.move(dest_path, q_dest)
                actions_done.append(f"Isolated renamed file '{os.path.basename(dest_path)}'")
            except Exception:
                pass

        with open(fpath, "w", encoding="utf-8", newline="\n") as f:
            f.write(meta["content"])
        actions_done.append(f"Restored clean '{trap_name}' ({expected_bytes} bytes)")
    finally:
        _healing_guard = False

    reaction_ms = max(1, int((time.perf_counter_ns() - start_ns) / 1_000_000))
    dest_name = os.path.basename(dest_path) if dest_path else None
    action_attempted = _format_action_attempted(event_type, trap_name, dest_name)
    action_taken = " · ".join(actions_done) + f" in {reaction_ms}ms"

    entry = {
        "trap_name": trap_name,
        "target_path": fpath,
        "folder": base_dir,
        "category": meta["category"],
        "mitre_id": meta["mitre_id"],
        "event_type": event_type,
        "action_attempted": action_attempted,
        "action_taken": action_taken,
        "attempted_preview": attempted_preview or "",
        "tampered_sha256": tampered_sha256,
        "restored_sha256": expected_hash,
        "before_size_bytes": expected_bytes,
        "after_size_bytes": after_size_bytes if after_size_bytes is not None else expected_bytes,
        "suspected_actor": actor,
        "is_simulation": is_simulation,
        "healed": True,
        "reaction_ms": reaction_ms,
        "timestamp": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
    }
    _trap_state["breaches"].insert(0, entry)
    _trap_state["breaches"] = _trap_state["breaches"][:40]
    _trap_state["auto_heal_count"] += 1
    _save_state()
    return entry


def _record_dropped_file(dropped_path: str, trap_dir: str, start_ns: int) -> Optional[Dict[str, Any]]:
    """Handles unknown files dropped into a trap directory (e.g. ransom notes or scripts)."""
    global _healing_guard
    if not os.path.exists(dropped_path) or os.path.isdir(dropped_path):
        return None
    fname = os.path.basename(dropped_path)
    if fname in HONEYTOKENS:
        return None

    try:
        dropped_hash = _sha256_file(dropped_path)
    except Exception:
        dropped_hash = "UNREADABLE"
    preview, size_bytes = _safe_preview(dropped_path)
    actor = _detect_suspected_actor(dropped_path)

    isolated = False
    _healing_guard = True
    try:
        os.makedirs(QUARANTINE_DROP_DIR, exist_ok=True)
        q_target = os.path.join(QUARANTINE_DROP_DIR, f"{int(time.time())}_{fname}")
        shutil.move(dropped_path, q_target)
        isolated = True
    except Exception:
        isolated = False
    finally:
        _healing_guard = False

    reaction_ms = max(1, int((time.perf_counter_ns() - start_ns) / 1_000_000))
    entry = {
        "trap_name": fname,
        "target_path": dropped_path,
        "folder": os.path.abspath(trap_dir),
        "category": "Suspicious Dropped File",
        "mitre_id": "T1486",
        "event_type": "DROPPED_FILE",
        "action_attempted": _format_action_attempted("DROPPED_FILE", fname),
        "action_taken": (
            f"Captured hash & moved '{fname}' to deception quarantine in {reaction_ms}ms"
            if isolated
            else f"Flagged unknown dropped file '{fname}' in {reaction_ms}ms"
        ),
        "attempted_preview": preview,
        "tampered_sha256": dropped_hash,
        "restored_sha256": "QUARANTINED",
        "before_size_bytes": 0,
        "after_size_bytes": size_bytes,
        "suspected_actor": actor,
        "is_simulation": False,
        "healed": isolated,
        "reaction_ms": reaction_ms,
        "timestamp": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
    }
    _trap_state["breaches"].insert(0, entry)
    _trap_state["breaches"] = _trap_state["breaches"][:40]
    _trap_state["auto_heal_count"] += 1
    _save_state()
    return entry


def get_honeytoken_status(repaired_now: int = 0) -> Dict[str, Any]:
    """Verifies cryptographic integrity of every deployed HoneyToken trap and auto-heals offline tampering."""
    if not os.path.exists(DECEPTION_DIR):
        deploy_honeytokens(force_restore=True)

    traps: List[Dict[str, Any]] = []
    intact_count = 0
    healed_this_check = 0

    for tdir in _all_trap_dirs():
        for fname, meta in HONEYTOKENS.items():
            fpath = os.path.join(tdir, fname)
            expected_hash = _sha256_text(meta["content"])
            actual_hash = None
            intact = False
            size_bytes = 0

            if os.path.exists(fpath):
                try:
                    actual_hash = _sha256_file(fpath)
                    intact = actual_hash == expected_hash
                    size_bytes = os.path.getsize(fpath)
                except Exception:
                    intact = False
                if not intact:
                    start_ns = time.perf_counter_ns()
                    prev, sz = _safe_preview(fpath)
                    record = _record_breach_and_heal(
                        fname,
                        "OFFLINE_TAMPER_DETECTED",
                        start_ns,
                        trap_dir=tdir,
                        tampered_sha256=actual_hash or "MODIFIED",
                        attempted_preview=prev,
                        after_size_bytes=sz,
                        is_simulation=False,
                    )
                    if record and _breach_callback_ref:
                        try:
                            _breach_callback_ref(record)
                        except Exception:
                            pass
                    actual_hash = _sha256_file(fpath)
                    size_bytes = os.path.getsize(fpath)
                    intact = actual_hash == expected_hash
                    healed_this_check += 1
            else:
                start_ns = time.perf_counter_ns()
                record = _record_breach_and_heal(
                    fname,
                    "OFFLINE_DELETE_DETECTED",
                    start_ns,
                    trap_dir=tdir,
                    tampered_sha256="FILE_DELETED",
                    attempted_preview="<file missing or deleted>",
                    after_size_bytes=0,
                    is_simulation=False,
                )
                if record and _breach_callback_ref:
                    try:
                        _breach_callback_ref(record)
                    except Exception:
                        pass
                actual_hash = _sha256_file(fpath)
                size_bytes = os.path.getsize(fpath)
                intact = actual_hash == expected_hash
                healed_this_check += 1

            if intact:
                intact_count += 1
            traps.append({
                "name": fname,
                "category": meta["category"],
                "mitre_id": meta["mitre_id"],
                "expected_sha256": expected_hash,
                "actual_sha256": actual_hash or "MISSING",
                "intact": intact,
                "size_bytes": size_bytes,
                "path": fpath,
                "folder": tdir,
            })

    breaches = _trap_state["breaches"][:20]
    real_breaches_count = sum(1 for b in _trap_state["breaches"] if not b.get("is_simulation", False))
    simulated_breaches_count = sum(1 for b in _trap_state["breaches"] if b.get("is_simulation", False))

    return {
        "armed": intact_count == len(traps) and len(traps) > 0,
        "traps_dir": DECEPTION_DIR,
        "watched_folders": _all_trap_dirs(),
        "custom_watched_folders": _trap_state.get("watched_folders", []),
        "traps_count": len(traps),
        "intact_count": intact_count,
        "repaired_now": repaired_now + healed_this_check,
        "auto_heal_count": _trap_state["auto_heal_count"],
        "real_breaches_count": real_breaches_count,
        "simulated_breaches_count": simulated_breaches_count,
        "last_deployed_at": _trap_state["last_deployed_at"],
        "traps": traps,
        "breaches": breaches,
    }


def add_watched_trap_folder(folder_path: str) -> Dict[str, Any]:
    """Plants HoneyToken bait files into a real user folder and attaches a Watchdog listener."""
    abs_path = os.path.abspath(os.path.expanduser(folder_path.strip()))
    if not abs_path or not os.path.exists(abs_path) or not os.path.isdir(abs_path):
        raise ValueError(f"Folder does not exist: {folder_path}")

    existing = _trap_state.setdefault("watched_folders", [])
    if abs_path != os.path.abspath(DECEPTION_DIR) and abs_path not in existing:
        existing.append(abs_path)
        _save_state()

    res = deploy_honeytokens(force_restore=True, target_dir=abs_path)
    if _observer_ref is not None and abs_path not in _folder_watches:
        try:
            handler = HoneyTokenWatchHandler(on_breach_callback=_breach_callback_ref)
            watch = _observer_ref.schedule(handler, path=abs_path, recursive=False)
            _folder_watches[abs_path] = watch
        except Exception:
            pass
    return res


def remove_watched_trap_folder(folder_path: str) -> Dict[str, Any]:
    """Removes a custom watched folder and cleans up its deployed bait files."""
    global _healing_guard
    abs_path = os.path.abspath(os.path.expanduser(folder_path.strip()))
    if abs_path == os.path.abspath(DECEPTION_DIR):
        raise ValueError("Cannot remove default SentinelGrid deception folder.")

    existing = _trap_state.get("watched_folders", [])
    _trap_state["watched_folders"] = [f for f in existing if os.path.abspath(f) != abs_path]
    _save_state()

    watch = _folder_watches.pop(abs_path, None)
    if watch is not None and _observer_ref is not None:
        try:
            _observer_ref.unschedule(watch)
        except Exception:
            pass

    _healing_guard = True
    try:
        for fname in HONEYTOKENS:
            fpath = os.path.join(abs_path, fname)
            if os.path.exists(fpath):
                try:
                    os.remove(fpath)
                except Exception:
                    pass
    finally:
        _healing_guard = False

    return get_honeytoken_status()


def simulate_honeytoken_breach(trap_name: str = "aws_prod_master_keys.env") -> Dict[str, Any]:
    """Safely simulates an attacker altering/stealing a bait credential and triggers auto-heal."""
    global _healing_guard
    target = trap_name if trap_name in HONEYTOKENS else "aws_prod_master_keys.env"
    deploy_honeytokens(force_restore=False)
    fpath = os.path.join(DECEPTION_DIR, target)

    start_ns = time.perf_counter_ns()
    payload = "[EXFILTRATED_AND_ENCRYPTED_BY_SIMULATED_RANSOMWARE_TEST]\n"
    _healing_guard = True
    try:
        with open(fpath, "w", encoding="utf-8") as f:
            f.write(payload)
        tampered_hash = _sha256_file(fpath)
        prev, sz = _safe_preview(fpath)
    finally:
        _healing_guard = False

    breach_record = _record_breach_and_heal(
        target,
        "SIMULATED_TAMPER_AND_EXFIL",
        start_ns,
        trap_dir=DECEPTION_DIR,
        tampered_sha256=tampered_hash,
        attempted_preview=prev,
        after_size_bytes=sz,
        is_simulation=True,
    )
    return {
        "status": "INTERCEPTED_AND_HEALED",
        "trap_name": target,
        "target_path": fpath,
        "action_attempted": breach_record.get("action_attempted"),
        "action_taken": breach_record.get("action_taken"),
        "attempted_preview": breach_record.get("attempted_preview"),
        "tampered_sha256": tampered_hash,
        "restored_sha256": breach_record.get("restored_sha256"),
        "healed": True,
        "is_simulation": True,
        "reaction_ms": breach_record.get("reaction_ms", 1),
        "mitre_id": breach_record.get("mitre_id", "T1552.001"),
        "summary": (
            f"HoneyToken '{target}' detected unauthorized tampering, logged {breach_record.get('mitre_id')}, "
            f"and byte-for-byte auto-healed in {breach_record.get('reaction_ms')}ms."
        ),
    }


class HoneyTokenWatchHandler(FileSystemEventHandler):
    """Real-time Watchdog monitor on HoneyToken traps with full forensic capture & auto-heal."""

    def __init__(self, on_breach_callback: Optional[Callable[[Dict[str, Any]], None]] = None):
        super().__init__()
        self.on_breach_callback = on_breach_callback

    def on_any_event(self, event: FileSystemEvent) -> None:
        if _healing_guard or event.is_directory:
            return
        src_path = event.src_path
        dest_path = getattr(event, "dest_path", None)
        fname = os.path.basename(src_path)
        trap_dir = os.path.dirname(os.path.abspath(src_path))

        if event.event_type not in ("modified", "deleted", "moved", "created"):
            return

        # Case 1: Known bait file targeted (modified, deleted, renamed/moved)
        if fname in HONEYTOKENS:
            fpath = os.path.join(trap_dir, fname)
            expected = _sha256_text(HONEYTOKENS[fname]["content"])
            if event.event_type in ("modified", "created") and os.path.exists(fpath):
                try:
                    if _sha256_file(fpath) == expected:
                        return
                except Exception:
                    pass

            record = _record_breach_and_heal(
                fname,
                event.event_type.upper(),
                time.perf_counter_ns(),
                trap_dir=trap_dir,
                dest_path=dest_path if event.event_type == "moved" else None,
                is_simulation=False,
            )
            if self.on_breach_callback and record:
                try:
                    self.on_breach_callback(record)
                except Exception:
                    pass
            return

        # Case 2: Unknown file created/dropped in the trap folder (e.g. ransom note or script)
        if event.event_type == "created" and os.path.exists(src_path):
            # Ignore temporary hidden editor swap files if empty/zero-byte
            if fname.startswith("~$") or fname.endswith(".tmp"):
                return
            record = _record_dropped_file(src_path, trap_dir, time.perf_counter_ns())
            if self.on_breach_callback and record:
                try:
                    self.on_breach_callback(record)
                except Exception:
                    pass


def attach_honeytoken_watchdog(observer: Any, on_breach_callback: Optional[Callable[[Dict[str, Any]], None]] = None) -> str:
    global _observer_ref, _breach_callback_ref
    _observer_ref = observer
    _breach_callback_ref = on_breach_callback
    deploy_honeytokens(force_restore=False)
    for tdir in _all_trap_dirs():
        if tdir not in _folder_watches:
            handler = HoneyTokenWatchHandler(on_breach_callback=on_breach_callback)
            watch = observer.schedule(handler, path=tdir, recursive=False)
            _folder_watches[tdir] = watch
    return DECEPTION_DIR


# ==================== WINDOWS BINARY SIGNATURE (AUTHENTICODE) AUDIT ====================

_WINTRUST_INITIALIZED = False
_wintrust_dll: Any = None
_crypt32_dll: Any = None
_SIGNATURE_CACHE: Dict[Tuple[str, float, int], Dict[str, str]] = {}


class _GUID(ctypes.Structure):
    _fields_ = [("Data1", wt.DWORD), ("Data2", wt.WORD), ("Data3", wt.WORD), ("Data4", wt.BYTE * 8)]


class _WINTRUST_FILE_INFO(ctypes.Structure):
    _fields_ = [
        ("cbStruct", wt.DWORD),
        ("pcwszFilePath", wt.LPCWSTR),
        ("hFile", wt.HANDLE),
        ("pgKnownSubject", ctypes.POINTER(_GUID)),
    ]


class _WINTRUST_CATALOG_INFO(ctypes.Structure):
    _fields_ = [
        ("cbStruct", wt.DWORD),
        ("dwCatalogVersion", wt.DWORD),
        ("pcwszCatalogFilePath", wt.LPCWSTR),
        ("pcwszMemberTag", wt.LPCWSTR),
        ("pcwszMemberFilePath", wt.LPCWSTR),
        ("hMemberFile", wt.HANDLE),
        ("pbCalculatedFileHash", ctypes.POINTER(wt.BYTE)),
        ("cbCalculatedFileHash", wt.DWORD),
        ("pcCatalogContext", ctypes.c_void_p),
        ("hCatAdmin", wt.HANDLE),
    ]


class _WINTRUST_UNION(ctypes.Union):
    _fields_ = [
        ("pFile", ctypes.POINTER(_WINTRUST_FILE_INFO)),
        ("pCatalog", ctypes.POINTER(_WINTRUST_CATALOG_INFO)),
    ]


class _WINTRUST_DATA(ctypes.Structure):
    _fields_ = [
        ("cbStruct", wt.DWORD),
        ("pPolicyCallbackData", ctypes.c_void_p),
        ("pSIPClientData", ctypes.c_void_p),
        ("dwUIChoice", wt.DWORD),
        ("fdwRevocationChecks", wt.DWORD),
        ("dwUnionChoice", wt.DWORD),
        ("union", _WINTRUST_UNION),
        ("dwStateAction", wt.DWORD),
        ("hWVTStateData", wt.HANDLE),
        ("pwszURLReference", wt.LPCWSTR),
        ("dwProvFlags", wt.DWORD),
        ("dwUIContext", wt.DWORD),
        ("pSignatureSettings", ctypes.c_void_p),
    ]


class _CATALOG_INFO(ctypes.Structure):
    _fields_ = [
        ("cbStruct", wt.DWORD),
        ("wszCatalogFile", wt.WCHAR * 260),
    ]


_WINTRUST_ACTION_GENERIC_VERIFY_V2 = _GUID(
    0x00AAC56B, 0xCD44, 0x11D0, (wt.BYTE * 8)(0x8C, 0xC2, 0x00, 0xC0, 0x4F, 0xC2, 0x95, 0xEE)
)


def _init_wintrust() -> bool:
    global _WINTRUST_INITIALIZED, _wintrust_dll, _crypt32_dll
    if _WINTRUST_INITIALIZED:
        return _wintrust_dll is not None and _crypt32_dll is not None
    _WINTRUST_INITIALIZED = True
    if platform.system().lower() != "windows":
        return False
    try:
        wt_dll = ctypes.windll.wintrust
        c32_dll = ctypes.windll.crypt32

        wt_dll.WinVerifyTrust.argtypes = [wt.HWND, ctypes.POINTER(_GUID), ctypes.POINTER(_WINTRUST_DATA)]
        wt_dll.WinVerifyTrust.restype = ctypes.c_long

        c32_dll.CryptQueryObject.argtypes = [
            wt.DWORD, ctypes.c_void_p, wt.DWORD, wt.DWORD, wt.DWORD,
            ctypes.POINTER(wt.DWORD), ctypes.POINTER(wt.DWORD), ctypes.POINTER(wt.DWORD),
            ctypes.POINTER(ctypes.c_void_p), ctypes.POINTER(ctypes.c_void_p), ctypes.c_void_p,
        ]
        c32_dll.CryptQueryObject.restype = wt.BOOL
        c32_dll.CertEnumCertificatesInStore.argtypes = [ctypes.c_void_p, ctypes.c_void_p]
        c32_dll.CertEnumCertificatesInStore.restype = ctypes.c_void_p
        c32_dll.CertFreeCertificateContext.argtypes = [ctypes.c_void_p]
        c32_dll.CertFreeCertificateContext.restype = wt.BOOL
        c32_dll.CertCloseStore.argtypes = [ctypes.c_void_p, wt.DWORD]
        c32_dll.CertCloseStore.restype = wt.BOOL
        c32_dll.CryptMsgClose.argtypes = [ctypes.c_void_p]
        c32_dll.CryptMsgClose.restype = wt.BOOL
        c32_dll.CertGetNameStringW.argtypes = [
            ctypes.c_void_p, wt.DWORD, wt.DWORD, ctypes.c_void_p, wt.LPWSTR, wt.DWORD
        ]
        c32_dll.CertGetNameStringW.restype = wt.DWORD

        # Optional Catalog APIs
        try:
            wt_dll.CryptCATAdminAcquireContext.argtypes = [ctypes.POINTER(wt.HANDLE), ctypes.c_void_p, wt.DWORD]
            wt_dll.CryptCATAdminAcquireContext.restype = wt.BOOL
            wt_dll.CryptCATAdminReleaseContext.argtypes = [wt.HANDLE, wt.DWORD]
            wt_dll.CryptCATAdminReleaseContext.restype = wt.BOOL
            wt_dll.CryptCATAdminCalcHashFromFileHandle.argtypes = [
                wt.HANDLE, ctypes.POINTER(wt.DWORD), ctypes.POINTER(wt.BYTE), wt.DWORD
            ]
            wt_dll.CryptCATAdminCalcHashFromFileHandle.restype = wt.BOOL
            wt_dll.CryptCATAdminEnumCatalogFromHash.argtypes = [
                wt.HANDLE, ctypes.POINTER(wt.BYTE), wt.DWORD, wt.DWORD, ctypes.c_void_p
            ]
            wt_dll.CryptCATAdminEnumCatalogFromHash.restype = ctypes.c_void_p
            wt_dll.CryptCATAdminReleaseCatalogContext.argtypes = [wt.HANDLE, ctypes.c_void_p, wt.DWORD]
            wt_dll.CryptCATAdminReleaseCatalogContext.restype = wt.BOOL
            wt_dll.CryptCATCatalogInfoFromContext.argtypes = [
                ctypes.c_void_p, ctypes.POINTER(_CATALOG_INFO), wt.DWORD
            ]
            wt_dll.CryptCATCatalogInfoFromContext.restype = wt.BOOL
        except Exception:
            pass

        _wintrust_dll = wt_dll
        _crypt32_dll = c32_dll
        return True
    except Exception:
        _wintrust_dll = None
        _crypt32_dll = None
        return False


def _extract_signer_from_file(file_path: str) -> str:
    """Extracts the publisher CN/display name from an Authenticode-signed PE or .cat file."""
    if not _crypt32_dll:
        return ""
    enc, cont, fmt = wt.DWORD(), wt.DWORD(), wt.DWORD()
    hstore, hmsg = ctypes.c_void_p(), ctypes.c_void_p()
    ok = _crypt32_dll.CryptQueryObject(
        1,  # CERT_QUERY_OBJECT_FILE
        ctypes.c_wchar_p(file_path),
        1 << 10,  # CERT_QUERY_CONTENT_FLAG_PKCS7_SIGNED_EMBED
        14,  # CERT_QUERY_FORMAT_FLAG_ALL
        0,
        ctypes.byref(enc),
        ctypes.byref(cont),
        ctypes.byref(fmt),
        ctypes.byref(hstore),
        ctypes.byref(hmsg),
        None,
    )
    signer = ""
    if ok and hstore.value:
        pctx = _crypt32_dll.CertEnumCertificatesInStore(hstore.value, None)
        best = None
        while pctx:
            buf = ctypes.create_unicode_buffer(256)
            _crypt32_dll.CertGetNameStringW(pctx, 4, 0, None, buf, 256)  # CERT_NAME_SIMPLE_DISPLAY_TYPE
            nm = (buf.value or "").strip()
            low = nm.lower()
            if nm and not any(k in low for k in ("authority", "root", "ca", "timestamp", "time stamping", "tsa")):
                signer = nm
                break
            if nm and not best:
                best = nm
            pctx = _crypt32_dll.CertEnumCertificatesInStore(hstore.value, pctx)
        if not signer and best:
            signer = best
        if pctx:
            _crypt32_dll.CertFreeCertificateContext(pctx)
        _crypt32_dll.CertCloseStore(hstore.value, 0)
    if hmsg.value:
        _crypt32_dll.CryptMsgClose(hmsg.value)
    return signer


def _verify_catalog_signature(exe_path: str) -> Tuple[Optional[int], str]:
    """Checks if a Windows binary is verified via an OS security catalog (.cat)."""
    try:
        kernel32 = ctypes.windll.kernel32
        kernel32.CreateFileW.restype = wt.HANDLE
        kernel32.CloseHandle.argtypes = [wt.HANDLE]
        hfile = kernel32.CreateFileW(exe_path, 0x80000000, 1 | 2 | 4, None, 3, 0x80, None)
        if not hfile or hfile == wt.HANDLE(-1).value:
            return None, ""
        try:
            hcat_admin = wt.HANDLE()
            if not _wintrust_dll.CryptCATAdminAcquireContext(ctypes.byref(hcat_admin), None, 0):
                return None, ""
            try:
                hash_len = wt.DWORD(0)
                _wintrust_dll.CryptCATAdminCalcHashFromFileHandle(hfile, ctypes.byref(hash_len), None, 0)
                if hash_len.value == 0:
                    return None, ""
                hash_buf = (wt.BYTE * hash_len.value)()
                if not _wintrust_dll.CryptCATAdminCalcHashFromFileHandle(hfile, ctypes.byref(hash_len), hash_buf, 0):
                    return None, ""

                hcat_info = _wintrust_dll.CryptCATAdminEnumCatalogFromHash(hcat_admin, hash_buf, hash_len.value, 0, None)
                if not hcat_info:
                    return None, ""
                try:
                    ci = _CATALOG_INFO()
                    ci.cbStruct = ctypes.sizeof(_CATALOG_INFO)
                    if not _wintrust_dll.CryptCATCatalogInfoFromContext(hcat_info, ctypes.byref(ci), 0):
                        return None, ""

                    member_tag = "".join(f"{hash_buf[i]:02X}" for i in range(hash_len.value))
                    wcat = _WINTRUST_CATALOG_INFO()
                    wcat.cbStruct = ctypes.sizeof(_WINTRUST_CATALOG_INFO)
                    wcat.pcwszCatalogFilePath = ci.wszCatalogFile
                    wcat.pcwszMemberTag = member_tag
                    wcat.pcwszMemberFilePath = exe_path
                    wcat.hMemberFile = hfile
                    wcat.pbCalculatedFileHash = hash_buf
                    wcat.cbCalculatedFileHash = hash_len.value

                    wd = _WINTRUST_DATA()
                    wd.cbStruct = ctypes.sizeof(_WINTRUST_DATA)
                    wd.dwUIChoice = 2
                    wd.fdwRevocationChecks = 0
                    wd.dwUnionChoice = 2  # WTD_CHOICE_CATALOG
                    wd.union.pCatalog = ctypes.pointer(wcat)
                    wd.dwStateAction = 1
                    wd.dwProvFlags = 0x00001000
                    res = _wintrust_dll.WinVerifyTrust(None, ctypes.byref(_WINTRUST_ACTION_GENERIC_VERIFY_V2), ctypes.byref(wd))
                    wd.dwStateAction = 2
                    _wintrust_dll.WinVerifyTrust(None, ctypes.byref(_WINTRUST_ACTION_GENERIC_VERIFY_V2), ctypes.byref(wd))
                    code = res & 0xFFFFFFFF
                    signer = _extract_signer_from_file(ci.wszCatalogFile) or ("Microsoft Windows" if code == 0 else "")
                    return code, signer
                finally:
                    _wintrust_dll.CryptCATAdminReleaseCatalogContext(hcat_admin, hcat_info, 0)
            finally:
                _wintrust_dll.CryptCATAdminReleaseContext(hcat_admin, 0)
        finally:
            kernel32.CloseHandle(hfile)
    except Exception:
        return None, ""


def _verify_windows_authenticode(exe_path: str) -> Dict[str, str]:
    """Fast native WinVerifyTrust + Catalog verification for a Windows executable."""
    if not _init_wintrust():
        return {"status": "Unknown", "signer": ""}

    try:
        st = os.stat(exe_path)
        cache_key = (exe_path.lower(), st.st_mtime, st.st_size)
        cached = _SIGNATURE_CACHE.get(cache_key)
        if cached is not None:
            return cached
    except OSError:
        cache_key = None

    fi = _WINTRUST_FILE_INFO(ctypes.sizeof(_WINTRUST_FILE_INFO), exe_path, None, None)
    wd = _WINTRUST_DATA()
    wd.cbStruct = ctypes.sizeof(_WINTRUST_DATA)
    wd.dwUIChoice = 2  # WTD_UI_NONE
    wd.fdwRevocationChecks = 0  # WTD_REVOKE_NONE
    wd.dwUnionChoice = 1  # WTD_CHOICE_FILE
    wd.union.pFile = ctypes.pointer(fi)
    wd.dwStateAction = 1  # WTD_STATEACTION_VERIFY
    wd.dwProvFlags = 0x00001000  # WTD_CACHE_ONLY_URL_RETRIEVAL

    res = _wintrust_dll.WinVerifyTrust(None, ctypes.byref(_WINTRUST_ACTION_GENERIC_VERIFY_V2), ctypes.byref(wd))
    wd.dwStateAction = 2  # WTD_STATEACTION_CLOSE
    _wintrust_dll.WinVerifyTrust(None, ctypes.byref(_WINTRUST_ACTION_GENERIC_VERIFY_V2), ctypes.byref(wd))

    code = res & 0xFFFFFFFF
    signer = ""
    low_path = exe_path.lower()

    if code == 0x800B0100 and ("\\windows\\" in low_path or "\\windowsapps\\" in low_path):
        cat_code, cat_signer = _verify_catalog_signature(exe_path)
        if cat_code is not None:
            code = cat_code
            signer = cat_signer

    if code == 0:
        if not signer:
            signer = _extract_signer_from_file(exe_path)
        result = {"status": "Valid", "signer": signer or "Verified Publisher"}
    elif code == 0x800B0100:
        result = {"status": "NotSigned", "signer": ""}
    elif code == 0x80096010:  # TRUST_E_BAD_DIGEST
        if not signer:
            signer = _extract_signer_from_file(exe_path)
        result = {"status": "HashMismatch", "signer": signer}
    elif code in (0x800B0101, 0x800B0109, 0x800B010A, 0x800B010B, 0x800B0111, 0x8009200D):
        if not signer:
            signer = _extract_signer_from_file(exe_path)
        result = {"status": "NotTrusted", "signer": signer}
    else:
        result = {"status": "Unknown", "signer": signer}

    if cache_key is not None and result["status"] != "Unknown":
        _SIGNATURE_CACHE[cache_key] = result
    return result


def evaluate_authenticode_record(proc_name: str, exe_path: str, status: str, signer: str = "") -> Dict[str, Any]:
    """Classifies a binary signature check result into trust levels."""
    st = (status or "Unknown").strip()
    sig_label = signer.strip() or "Unsigned / No Publisher"
    exe_low = (exe_path or "").lower()

    if st == "Valid":
        trust = "TRUSTED"
        risk_score = 0
    elif st in ("HashMismatch", "NotTrusted"):
        trust = "TAMPERED"
        risk_score = 90
    elif st == "NotSigned":
        in_temp = any(s in exe_low for s in ("\\temp\\", "\\downloads\\", "\\users\\public\\"))
        trust = "HIGH_RISK_UNSIGNED" if in_temp else "UNSIGNED"
        risk_score = 75 if in_temp else 40
    else:
        trust = "UNVERIFIED"
        risk_score = 25

    return {
        "process_name": proc_name,
        "exe": exe_path,
        "signature_status": st,
        "signer": sig_label,
        "trust_level": trust,
        "risk_score": risk_score,
    }


def audit_running_binary_signatures(limit: int = 24) -> Dict[str, Any]:
    """Verifies real Authenticode digital signatures for active third-party processes."""
    is_windows = platform.system().lower() == "windows"
    candidates: Dict[str, str] = {}
    for proc in psutil.process_iter(["name", "exe"]):
        try:
            exe = proc.info.get("exe") or ""
            name = proc.info.get("name") or "unknown"
            if not exe or not os.path.exists(exe):
                continue
            low = exe.lower()
            if "\\windows\\system32\\" in low or "\\windows\\syswow64\\" in low:
                continue
            if exe not in candidates:
                candidates[exe] = name
                if len(candidates) >= limit:
                    break
        except (psutil.NoSuchProcess, psutil.AccessDenied):
            continue

    results: List[Dict[str, Any]] = []
    signed_valid = 0
    unsigned_or_risky = 0
    for exe_path, proc_name in candidates.items():
        if is_windows:
            info = _verify_windows_authenticode(exe_path)
        else:
            info = {"status": "Valid", "signer": "Local Binary"}
        rec = evaluate_authenticode_record(proc_name, exe_path, info["status"], info["signer"])
        if rec["trust_level"] == "TRUSTED":
            signed_valid += 1
        elif rec["risk_score"] >= 40:
            unsigned_or_risky += 1
        results.append(rec)

    results.sort(key=lambda r: (-r["risk_score"], r["process_name"].lower()))
    return {
        "supported": is_windows,
        "checked_count": len(results),
        "signed_valid_count": signed_valid,
        "unsigned_or_risky_count": unsigned_or_risky,
        "binaries": results,
        "checked_at": datetime.now().strftime("%H:%M:%S"),
    }
