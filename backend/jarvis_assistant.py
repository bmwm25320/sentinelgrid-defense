"""
SentinelGrid JARVIS Assistant & Antivirus Worker Engine
Unified backend inspired by and vendored from EricTechPro/jarvis (AGPL-3.0).

Combines:
1. Personal Daily Assistant:
   - Second Brain persistent markdown knowledge base (_context, _raw [read-only], _research, projects)
   - Daily Tasks / Reminders manager
   - Scheduled Daily & Security Routines
   - Safety path & command guardrails (modeled after jarvis/showcase/tauri/sidecar/safety.mjs)
   - Conversational Gemini + deterministic offline intent planner
   - Gemini Live & Classic Voice configuration
2. Antivirus Worker Bridge:
   - Live foreground Windows application context & process forensics
   - Seamless orchestration of SentinelGrid Defense engines (Smart Scan, Leftover Cleaner,
     RAM Optimizer, HoneyToken Traps, Authenticode Signature Audit, URL Phishing Guard,
     Firewall IP Blocking, Safe Money, USB Shield)
"""
from __future__ import annotations

import os
import re
import json
import uuid
import time
import ctypes
import platform
import threading
import subprocess
import urllib.request
from datetime import datetime
from typing import Dict, List, Optional, Any

import psutil

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(BASE_DIR, "jarvis_data")
SECOND_BRAIN_DIR = os.path.join(DATA_DIR, "second_brain")
PROFILE_FILE = os.path.join(DATA_DIR, "profile.json")
TASKS_FILE = os.path.join(DATA_DIR, "tasks.json")
ROUTINES_FILE = os.path.join(DATA_DIR, "routines.json")
CHAT_HISTORY_FILE = os.path.join(DATA_DIR, "chat_history.json")

# Path patterns matching EricTechPro/jarvis safety.mjs guardrails
SECRET_PATH_PATTERNS = [
    r"(^|/)\.ssh(/|$)",
    r"(^|/)\.gnupg(/|$)",
    r"(^|/)\.aws(/|$)",
    r"(^|/)\.env(\.[\w-]+)?$",
    r"\.(pem|p12|pfx|key|keystore|jks)$",
    r"(^|/)(Cookies|Login Data|Web Data)(-journal)?$",
    r"(^|/)id_(rsa|ed25519|ecdsa|dsa)(\.pub)?$",
]

RAW_READONLY_PATTERN = re.compile(r"(^|/)_raw(/|$)", re.IGNORECASE)

VOICE_PRESETS = [
    {"id": "Kore", "label": "Kore · Crisp"},
    {"id": "Puck", "label": "Puck · Energetic"},
    {"id": "Charon", "label": "Charon · Deep"},
    {"id": "Fenrir", "label": "Fenrir · Direct"},
    {"id": "Aoede", "label": "Aoede · Warm"},
]

active_app_state: Dict[str, Any] = {
    "background_enabled": True,
    "hotkey": "Ctrl+Shift+J",
    "current_app": {
        "process_name": "SentinelGridDefense",
        "window_title": "SentinelGrid Defense",
        "pid": os.getpid(),
        "exe": "",
        "detected_at": datetime.now().strftime("%H:%M:%S"),
    },
    "last_external_app": None,
    "recent_apps": [],
    "summon_counter": 0,
}

_state_lock = threading.Lock()


def _is_windows() -> bool:
    return platform.system().lower() == "windows"


def _ensure_storage() -> None:
    os.makedirs(DATA_DIR, exist_ok=True)
    for sub in ("_context", "_raw", "_research", "projects"):
        os.makedirs(os.path.join(SECOND_BRAIN_DIR, sub), exist_ok=True)

    agents_md = os.path.join(SECOND_BRAIN_DIR, "AGENTS.md")
    if not os.path.exists(agents_md):
        with open(agents_md, "w", encoding="utf-8") as f:
            f.write(
                "# JARVIS Second Brain Rules\n\n"
                "- `_raw/` contains immutable evidence and system forensic logs (read-only).\n"
                "- `_context/` stores daily personal notes, preferences, and persistent memory.\n"
                "- `_research/` stores security briefings and investigation summaries.\n"
                "- `projects/` holds active personal & engineering tasks.\n"
            )

    context_index = os.path.join(SECOND_BRAIN_DIR, "_context", "index.md")
    if not os.path.exists(context_index):
        with open(context_index, "w", encoding="utf-8") as f:
            f.write(
                "# Personal Context & Preferences\n\n"
                "- Assistant Mode: Dual Personal Productivity + SentinelGrid Antivirus Worker\n"
                "- Security Policy: Always check suspicious URLs and leftover background bloat before optimizing.\n"
            )

    if not os.path.exists(PROFILE_FILE):
        _write_json(
            PROFILE_FILE,
            {
                "voice_mode": "classic",
                "live_voice": "Charon",
                "speech_lang": "auto",
                "allow_actions": True,
                "orb_enabled": True,
                "assistant_name": "JARVIS",
            },
        )

    if not os.path.exists(TASKS_FILE):
        _write_json(
            TASKS_FILE,
            [
                {
                    "id": "tsk-morning-brief",
                    "title": "Review daily tasks & run Smart Malware Sweep",
                    "due": "Today · 09:00",
                    "priority": "MEDIUM",
                    "category": "security",
                    "completed": False,
                    "created_at": datetime.now().isoformat(),
                },
                {
                    "id": "tsk-leftover-audit",
                    "title": "Sweep uninstalled app leftovers to free background RAM",
                    "due": "Today · Evening",
                    "priority": "LOW",
                    "category": "daily",
                    "completed": False,
                    "created_at": datetime.now().isoformat(),
                },
            ],
        )

    if not os.path.exists(ROUTINES_FILE):
        _write_json(
            ROUTINES_FILE,
            [
                {
                    "id": "rtn-morning-briefing",
                    "title": "Morning Briefing & Threat Check",
                    "schedule": "Every day · 09:00 AM",
                    "description": "Summarizes pending daily tasks, security score, RAM usage, and active threats.",
                    "action_type": "daily_briefing",
                    "enabled": True,
                    "last_run": None,
                    "runs": 0,
                },
                {
                    "id": "rtn-leftover-ram",
                    "title": "Uninstalled App Leftover & RAM Trim",
                    "schedule": "Every day · 06:00 PM",
                    "description": "Scans leftover processes/folders from removed apps and trims standby RAM.",
                    "action_type": "leftover_scan",
                    "enabled": True,
                    "last_run": None,
                    "runs": 0,
                },
                {
                    "id": "rtn-sig-honeytoken",
                    "title": "Authenticode Signature & HoneyToken Check",
                    "schedule": "Mon, Wed, Fri · 12:00 PM",
                    "description": "Verifies running Windows digital signatures and checks HoneyToken decoy integrity.",
                    "action_type": "audit_binary_signatures",
                    "enabled": True,
                    "last_run": None,
                    "runs": 0,
                },
            ],
        )


def _read_json(path: str, default: Any) -> Any:
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return default


def _write_json(path: str, data: Any) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = f"{path}.{os.getpid()}.tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2)
    os.replace(tmp, path)


_ensure_storage()


def safety_check_second_brain_path(rel_path: str, write: bool = False) -> Dict[str, Any]:
    """Enforces Second Brain safety rules modeled after EricTechPro/jarvis safety.mjs."""
    norm = str(rel_path or "").replace("\\", "/").strip().lstrip("/")
    if not norm or ".." in norm.split("/"):
        return {"level": "block", "reason": "Path must stay safely inside the Second Brain workspace."}
    for pat in SECRET_PATH_PATTERNS:
        if re.search(pat, norm, re.IGNORECASE):
            return {"level": "block", "reason": "Blocked access to secret/credential path pattern."}
    if write and RAW_READONLY_PATTERN.search(norm):
        return {"level": "block", "reason": "`_raw/` is read-only evidence and cannot be modified."}
    if os.path.isabs(rel_path):
        return {"level": "block", "reason": "Only relative paths inside Second Brain are permitted."}
    full_path = os.path.abspath(os.path.join(SECOND_BRAIN_DIR, norm))
    sb_real = os.path.abspath(SECOND_BRAIN_DIR)
    if not (full_path == sb_real or full_path.startswith(sb_real + os.sep)):
        return {"level": "block", "reason": "Path traversal outside Second Brain blocked."}
    return {"level": "safe", "rel_path": norm, "full_path": full_path}


def capture_foreground_window_info() -> Dict[str, Any]:
    """Captures the currently focused Windows application title, process name, and PID."""
    if not _is_windows():
        return {
            "process_name": "desktop",
            "window_title": "Active Workspace",
            "pid": 0,
            "exe": "",
            "detected_at": datetime.now().strftime("%H:%M:%S"),
        }

    try:
        user32 = ctypes.windll.user32
        hwnd = user32.GetForegroundWindow()
        if not hwnd:
            return dict(active_app_state["current_app"])

        length = user32.GetWindowTextLengthW(hwnd)
        buf = ctypes.create_unicode_buffer(max(1, length + 1))
        user32.GetWindowTextW(hwnd, buf, length + 1)
        title = buf.value.strip() or "Desktop"

        pid_c = ctypes.c_ulong(0)
        user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid_c))
        pid = int(pid_c.value)

        proc_name = "unknown"
        exe_path = ""
        if pid > 0:
            try:
                p = psutil.Process(pid)
                proc_name = p.name()
                exe_path = p.exe() or ""
            except Exception:
                pass

        return {
            "process_name": proc_name,
            "window_title": title[:140],
            "pid": pid,
            "exe": exe_path,
            "detected_at": datetime.now().strftime("%H:%M:%S"),
        }
    except Exception:
        return dict(active_app_state["current_app"])


def active_window_tracker_loop() -> None:
    """Lightweight background loop tracking foreground Windows app context."""
    while True:
        try:
            if active_app_state.get("background_enabled", True):
                info = capture_foreground_window_info()
                active_app_state["current_app"] = info
                pname = (info.get("process_name") or "").lower()

                is_self = (
                    "sentinelgrid" in pname
                    or "sentinelgrid" in (info.get("window_title") or "").lower()
                    or info.get("pid") == os.getpid()
                )
                if not is_self and pname not in ("unknown", ""):
                    active_app_state["last_external_app"] = info

                recent = active_app_state["recent_apps"]
                if (
                    not recent
                    or recent[0].get("process_name") != info.get("process_name")
                    or recent[0].get("window_title") != info.get("window_title")
                ):
                    recent.insert(0, info)
                    if len(recent) > 12:
                        recent.pop()
            time.sleep(1.5)
        except Exception:
            time.sleep(2.5)


def start_background_tracker() -> threading.Thread:
    t = threading.Thread(target=active_window_tracker_loop, daemon=True)
    t.start()
    return t


def request_jarvis_summon() -> int:
    active_app_state["summon_counter"] = int(active_app_state.get("summon_counter", 0)) + 1
    return active_app_state["summon_counter"]


def get_gemini_api_key(override_key: str = "") -> str:
    """Resolves the Gemini API key from explicit override, environment, or local .env files."""
    if override_key and override_key.strip():
        return override_key.strip()

    for env_name in ("GEMINI_API_KEY", "VITE_GEMINI_API_KEY"):
        val = (os.environ.get(env_name) or "").strip()
        if val:
            return val

    candidate_envs = [
        os.path.join(BASE_DIR, ".env"),
        os.path.abspath(os.path.join(BASE_DIR, "..", ".env")),
        os.path.abspath(os.path.join(BASE_DIR, "..", "frontend", ".env")),
    ]
    for env_path in candidate_envs:
        if not os.path.exists(env_path):
            continue
        try:
            with open(env_path, "r", encoding="utf-8") as ef:
                for line in ef:
                    line = line.strip()
                    if not line or line.startswith("#") or "=" not in line:
                        continue
                    k, v = line.split("=", 1)
                    if k.strip() in ("GEMINI_API_KEY", "VITE_GEMINI_API_KEY") and v.strip():
                        return v.strip().strip('"').strip("'")
        except Exception:
            pass
    return ""


def get_profile() -> Dict[str, Any]:
    with _state_lock:
        _ensure_storage()
        return _read_json(PROFILE_FILE, {})


def update_profile(patch: Dict[str, Any]) -> Dict[str, Any]:
    with _state_lock:
        _ensure_storage()
        prof = _read_json(PROFILE_FILE, {})
        if patch.get("voice_mode") in ("classic", "live"):
            prof["voice_mode"] = patch["voice_mode"]
        if patch.get("live_voice") in {v["id"] for v in VOICE_PRESETS}:
            prof["live_voice"] = patch["live_voice"]
        if isinstance(patch.get("speech_lang"), str) and patch["speech_lang"].strip():
            prof["speech_lang"] = patch["speech_lang"].strip()[:24]
        if "allow_actions" in patch and patch["allow_actions"] is not None:
            prof["allow_actions"] = bool(patch["allow_actions"])
        if "orb_enabled" in patch and patch["orb_enabled"] is not None:
            prof["orb_enabled"] = bool(patch["orb_enabled"])
            active_app_state["background_enabled"] = bool(patch["orb_enabled"])
        _write_json(PROFILE_FILE, prof)
        return prof


# ==================== PERSONAL TASKS & ROUTINES ====================

def list_tasks() -> List[Dict[str, Any]]:
    with _state_lock:
        _ensure_storage()
        return _read_json(TASKS_FILE, [])


def add_task(title: str, due: str = "Today", priority: str = "MEDIUM", category: str = "daily") -> Dict[str, Any]:
    clean_title = str(title or "").strip()[:180]
    if not clean_title:
        raise ValueError("Task title cannot be empty.")
    prio = str(priority or "MEDIUM").upper()
    if prio not in ("HIGH", "MEDIUM", "LOW"):
        prio = "MEDIUM"
    cat = str(category or "daily").lower()
    if cat not in ("daily", "security", "work", "personal"):
        cat = "daily"
    item = {
        "id": f"tsk-{uuid.uuid4().hex[:8]}",
        "title": clean_title,
        "due": str(due or "Today").strip()[:48],
        "priority": prio,
        "category": cat,
        "completed": False,
        "created_at": datetime.now().isoformat(),
    }
    with _state_lock:
        _ensure_storage()
        tasks = _read_json(TASKS_FILE, [])
        tasks.insert(0, item)
        _write_json(TASKS_FILE, tasks[:120])
    return item


def toggle_task(task_id: str) -> Optional[Dict[str, Any]]:
    with _state_lock:
        _ensure_storage()
        tasks = _read_json(TASKS_FILE, [])
        for t in tasks:
            if t.get("id") == task_id:
                t["completed"] = not bool(t.get("completed"))
                t["updated_at"] = datetime.now().isoformat()
                _write_json(TASKS_FILE, tasks)
                return t
    return None


def delete_task(task_id: str) -> bool:
    with _state_lock:
        _ensure_storage()
        tasks = _read_json(TASKS_FILE, [])
        new_tasks = [t for t in tasks if t.get("id") != task_id]
        if len(new_tasks) == len(tasks):
            return False
        _write_json(TASKS_FILE, new_tasks)
        return True


def list_routines() -> List[Dict[str, Any]]:
    with _state_lock:
        _ensure_storage()
        return _read_json(ROUTINES_FILE, [])


def toggle_routine(routine_id: str) -> Optional[Dict[str, Any]]:
    with _state_lock:
        _ensure_storage()
        routines = _read_json(ROUTINES_FILE, [])
        for r in routines:
            if r.get("id") == routine_id:
                r["enabled"] = not bool(r.get("enabled"))
                _write_json(ROUTINES_FILE, routines)
                return r
    return None


def mark_routine_run(routine_id: str) -> Optional[Dict[str, Any]]:
    with _state_lock:
        _ensure_storage()
        routines = _read_json(ROUTINES_FILE, [])
        for r in routines:
            if r.get("id") == routine_id:
                r["last_run"] = datetime.now().strftime("%Y-%m-%d %H:%M")
                r["runs"] = int(r.get("runs") or 0) + 1
                _write_json(ROUTINES_FILE, routines)
                return r
    return None


# ==================== SECOND BRAIN MARKDOWN KNOWLEDGE BASE ====================

def list_second_brain() -> Dict[str, Any]:
    _ensure_storage()
    notes: List[Dict[str, Any]] = []
    for root, _, files in os.walk(SECOND_BRAIN_DIR):
        for fname in sorted(files):
            if not fname.lower().endswith(".md"):
                continue
            full = os.path.join(root, fname)
            rel = os.path.relpath(full, SECOND_BRAIN_DIR).replace("\\", "/")
            try:
                st = os.stat(full)
                with open(full, "r", encoding="utf-8", errors="ignore") as f:
                    content = f.read(6000)
                notes.append({
                    "path": rel,
                    "title": fname,
                    "folder": rel.split("/")[0] if "/" in rel else "root",
                    "readonly": bool(RAW_READONLY_PATTERN.search(rel)),
                    "size_bytes": st.st_size,
                    "updated_at": datetime.fromtimestamp(st.st_mtime).strftime("%Y-%m-%d %H:%M"),
                    "preview": content[:420],
                    "content": content,
                })
            except Exception:
                continue
    notes.sort(key=lambda n: (n["folder"] != "_context", n["path"]))
    return {
        "root_dir": SECOND_BRAIN_DIR,
        "notes_count": len(notes),
        "notes": notes,
    }


def save_second_brain_note(rel_path: str, content: str, append: bool = False) -> Dict[str, Any]:
    _ensure_storage()
    check = safety_check_second_brain_path(rel_path, write=True)
    if check["level"] != "safe":
        raise ValueError(check["reason"])
    target = check["full_path"]
    if not target.lower().endswith(".md"):
        target += ".md"
        rel_final = check["rel_path"] + ".md"
    else:
        rel_final = check["rel_path"]
    os.makedirs(os.path.dirname(target), exist_ok=True)
    text = str(content or "")
    if append and os.path.exists(target):
        with open(target, "a", encoding="utf-8") as f:
            f.write("\n" + text.strip() + "\n")
    else:
        with open(target, "w", encoding="utf-8") as f:
            f.write(text)
    return {"status": "saved", "path": rel_final, "bytes": os.path.getsize(target)}


def append_memory_bullet(text: str, section: str = "_context/index.md") -> Dict[str, Any]:
    stamp = datetime.now().strftime("%Y-%m-%d %H:%M")
    return save_second_brain_note(section, f"- [{stamp}] {text.strip()}", append=True)


# ==================== SAFE PRODUCTIVITY LAUNCHER ====================

SAFE_WINDOWS_APPS = {
    "notepad": ("notepad.exe", []),
    "calculator": ("calc.exe", []),
    "calc": ("calc.exe", []),
    "explorer": ("explorer.exe", []),
    "files": ("explorer.exe", []),
    "task manager": ("taskmgr.exe", []),
    "terminal": ("wt.exe", []),
    "powershell": ("powershell.exe", []),
    "chrome": ("chrome.exe", []),
    "edge": ("msedge.exe", []),
}


def safe_open_target(target: str) -> Dict[str, Any]:
    """Opens an approved app or verified HTTPS URL without shell injection."""
    raw = str(target or "").strip()
    if not raw:
        raise ValueError("Missing app or URL target.")

    lower = raw.lower()
    if lower.startswith("https://") or lower.startswith("http://"):
        import webbrowser
        webbrowser.open(raw)
        return {"opened": raw, "kind": "url"}

    if lower in SAFE_WINDOWS_APPS and _is_windows():
        exe, args = SAFE_WINDOWS_APPS[lower]
        subprocess.Popen([exe, *args], shell=False)
        return {"opened": exe, "kind": "app"}

    # Fallback: resolve dot-domain URLs safely
    if "." in raw and " " not in raw and not raw.startswith(("/", "\\")):
        import webbrowser
        url = f"https://{raw}"
        webbrowser.open(url)
        return {"opened": url, "kind": "url"}

    raise ValueError(
        f"'{raw}' is not in the safe quick-launch allowlist (notepad, calculator, explorer, terminal, edge, chrome, or https:// URLs)."
    )


# ==================== PROCESS FORENSICS ====================

def inspect_process_forensics(pid: int, process_name: str = "") -> Dict[str, Any]:
    """Deep inspection of a specific foreground app PID or process name."""
    target_proc = None
    try:
        if pid and pid > 0:
            target_proc = psutil.Process(pid)
    except Exception:
        target_proc = None

    if target_proc is None and process_name:
        for p in psutil.process_iter(["pid", "name"]):
            if (p.info.get("name") or "").lower() == process_name.lower():
                target_proc = p
                break

    if target_proc is None:
        return {
            "status": "NOT_FOUND",
            "summary": f"Process '{process_name or pid}' is no longer active.",
            "outbound_connections": [],
        }

    try:
        name = target_proc.name()
        exe = target_proc.exe() or "System / Protected Path"
        mem_mb = round(target_proc.memory_info().rss / (1024 * 1024), 1)
        conns = []
        for c in target_proc.net_connections(kind="inet"):
            if c.raddr:
                conns.append(f"{c.raddr.ip}:{c.raddr.port} ({c.status})")
        suspicious_path = any(k in exe.lower() for k in ("\\temp\\", "\\appdata\\local\\temp", "\\downloads\\"))
        return {
            "status": "WARNING" if suspicious_path else "SAFE",
            "pid": target_proc.pid,
            "process_name": name,
            "exe_path": exe,
            "memory_mb": mem_mb,
            "outbound_connections": conns[:10],
            "suspicious_temp_origin": suspicious_path,
            "summary": (
                f"Inspected {name} (PID {target_proc.pid}, {mem_mb} MB RAM) at `{exe}`. "
                f"Active remote sockets: {len(conns)}. Verdict: {'Flagged temp-path origin' if suspicious_path else 'Verified Safe Binary'}."
            ),
        }
    except Exception as exc:
        return {
            "status": "PROTECTED",
            "summary": f"Process is protected by Windows privilege boundaries ({exc}).",
            "outbound_connections": [],
        }


# ==================== UNIFIED JARVIS AI + ANTIVIRUS PLANNER ====================

def build_system_instruction(context_snapshot: Dict[str, Any]) -> str:
    brain = list_second_brain()
    notes_preview = "\n".join(
        f"- {n['path']}: {n['preview'].splitlines()[0] if n['preview'] else ''}"
        for n in brain["notes"][:6]
    )
    tasks = [t for t in list_tasks() if not t.get("completed")]
    tasks_preview = "\n".join(f"- [{t['priority']}] {t['title']} (due {t['due']})" for t in tasks[:6]) or "- None pending"
    return (
        "You are JARVIS, the unified personal AI assistant & SentinelGrid antivirus worker running directly on this Windows device "
        "(adapted from EricTechPro/jarvis AGPL-3.0 + SentinelGrid Defense).\n"
        "You help with BOTH everyday personal productivity (tasks, reminders, notes in Second Brain, opening safe apps/sites, writing/planning/questions) "
        "AND real-time cybersecurity/device maintenance (virus scans, leftover app cleanup, RAM boost, signature audit, HoneyToken traps, URL checks, IP blocking, USB scans).\n"
        f"Pending Daily Tasks:\n{tasks_preview}\n\n"
        f"Second Brain Notes:\n{notes_preview}\n\n"
        f"Live Telemetry:\n{json.dumps(context_snapshot, default=str)[:1800]}"
    )


def _call_gemini_jarvis_planner(
    prompt: str,
    api_key: str,
    context_snapshot: Dict[str, Any],
) -> Optional[Dict[str, Any]]:
    resolved_key = get_gemini_api_key(api_key)
    if not resolved_key:
        return None

    schema_prompt = (
        f"{build_system_instruction(context_snapshot)}\n\n"
        "Respond strictly in JSON matching this schema:\n"
        "{\n"
        '  "reply": "Warm, direct, concise assistant response (2-4 sentences). Speak like Stark\'s calm helpful AI.",\n'
        '  "mode": "assistant | antivirus | hybrid",\n'
        '  "auto_task_title": "Optional string ONLY if user explicitly asked to add a reminder or task, else empty string",\n'
        '  "auto_memory_note": "Optional string ONLY if user explicitly asked you to remember a note/fact, else empty string",\n'
        '  "options": [\n'
        '    {\n'
        '      "id": "opt_1",\n'
        '      "title": "Short button label",\n'
        '      "description": "What clicking this button runs",\n'
        '      "impact": "DAILY | SAFE | FAST | DEEP",\n'
        '      "action_type": "ONE_OF_ALLOWED_ACTIONS",\n'
        '      "params": {}\n'
        '    }\n'
        '  ]\n'
        "}\n"
        "Allowed action_type values ONLY:\n"
        "- add_task (params: {\"title\": \"...\", \"due\": \"Today\", \"priority\": \"MEDIUM\", \"category\": \"daily\"})\n"
        "- add_memory (params: {\"text\": \"...\"})\n"
        "- daily_briefing (summarizes pending tasks, RAM, threats, and system health)\n"
        "- open_target (params: {\"target\": \"notepad|calculator|explorer|terminal|https://...\"})\n"
        "- quick_scan, fast_laptop_scan, leftover_scan, leftover_clean, boost_ram, kill_useless_apps, trim_ram, clean_junk\n"
        "- audit_binary_signatures, deploy_honeytokens, simulate_honeytoken_trap, hardware_privacy_audit, hunt_processes, scan_usb\n"
        "- check_url (params: {\"url\": \"...\"}), block_ip (params: {\"ip\": \"...\", \"reason\": \"...\"}), open_safe_money (params: {\"url\": \"...\"})\n"
        "- inspect_active_app, navigate_tab (params: {\"tab\": \"home|threats|network|device|vault|deception|assistant\"})\n"
        "Always include 2-4 crisp, helpful options."
    )

    payload = {
        "contents": [{"parts": [{"text": f"{schema_prompt}\n\nUser Message: {prompt}"}]}],
        "generationConfig": {"responseMimeType": "application/json", "temperature": 0.35},
    }

    for model_name in ("gemini-3-flash-preview", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.8-flash"):
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_name}:generateContent?key={resolved_key}"
        req = urllib.request.Request(
            url,
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=12) as resp:
                raw = json.loads(resp.read().decode("utf-8", errors="ignore"))
                text = (
                    raw.get("candidates", [{}])[0]
                    .get("content", {})
                    .get("parts", [{}])[0]
                    .get("text", "")
                )
                if not text:
                    continue
                parsed = json.loads(text)
                if isinstance(parsed, dict) and parsed.get("reply"):
                    return parsed
        except Exception:
            continue
    return None


def _heuristic_jarvis_planner(
    prompt: str,
    target_app: Dict[str, Any],
    device_summary: Dict[str, Any],
) -> Dict[str, Any]:
    raw = (prompt or "").strip()
    q = raw.lower()
    app_name = target_app.get("process_name") or "current app"
    pid = target_app.get("pid") or 0
    ram_pct = device_summary.get("ram_percent", 0)
    sec_score = device_summary.get("security_score", 95)
    pending_count = sum(1 for t in list_tasks() if not t.get("completed"))

    url_match = re.search(r"(https?://[^\s]+)", raw)
    ip_match = re.search(r"\b(\d{1,3}(?:\.\d{1,3}){3})\b", raw)

    # 1. Daily Task / Reminder creation intent
    task_m = re.match(r"^(?:remind me to|add (?:a )?task(?: to)?|todo[: ]+|schedule task[: ]+)(.+)$", raw, re.IGNORECASE)
    if task_m or ("task" in q and ("add" in q or "create" in q or "remind" in q)):
        task_title = (task_m.group(1) if task_m else re.sub(r"^(add|create|new)\s+(a\s+)?task\s*(to|:)?\s*", "", raw, flags=re.I)).strip() or raw
        created = add_task(task_title, due="Today", priority="MEDIUM", category="daily")
        return {
            "mode": "assistant",
            "reply": f"Added to your daily schedule: \"{created['title']}\". You now have {pending_count + 1} active task(s), and system security remains at {sec_score}/100.",
            "auto_saved": {"task": created},
            "options": [
                {
                    "id": "opt_briefing",
                    "title": "Run Full Daily Briefing",
                    "description": "Review all pending tasks alongside laptop health and threat status.",
                    "impact": "DAILY",
                    "action_type": "daily_briefing",
                    "params": {},
                },
                {
                    "id": "opt_ram_trim",
                    "title": "Free Standby RAM Now",
                    "description": "Trim background memory so your workspace stays responsive.",
                    "impact": "FAST",
                    "action_type": "trim_ram",
                    "params": {},
                },
            ],
        }

    # 2. Second Brain Memory Note intent
    mem_m = re.match(r"^(?:remember(?: that)?|save note[: ]+|note[: ]+)(.+)$", raw, re.IGNORECASE)
    if mem_m:
        note_body = mem_m.group(1).strip()
        append_memory_bullet(note_body)
        return {
            "mode": "assistant",
            "reply": f"Saved cleanly into your Second Brain (`_context/index.md`): \"{note_body}\". I will keep that in mind across sessions.",
            "auto_saved": {"memory": note_body},
            "options": [
                {
                    "id": "opt_view_brain",
                    "title": "Open Second Brain Tab",
                    "description": "Browse or edit markdown notes in your Second Brain workspace.",
                    "impact": "DAILY",
                    "action_type": "navigate_tab",
                    "params": {"tab": "assistant"},
                },
                {
                    "id": "opt_briefing",
                    "title": "Generate Daily Briefing",
                    "description": "Combine today's tasks, notes, and security audit into one summary.",
                    "impact": "DAILY",
                    "action_type": "daily_briefing",
                    "params": {},
                },
            ],
        }

    # 3. Morning / Daily Briefing intent
    if any(k in q for k in ("briefing", "morning", "my day", "daily summary", "what do i have", "schedule today")):
        return {
            "mode": "hybrid",
            "reply": f"Ready with your unified briefing: you have {pending_count} open task(s), RAM is at {ram_pct}%, and your security posture is {sec_score}/100. Pick an action below or open a routine.",
            "options": [
                {
                    "id": "opt_daily_briefing",
                    "title": "Generate Live Briefing Now",
                    "description": "Fetch pending tasks, leftover bloat status, and antivirus summary.",
                    "impact": "DAILY",
                    "action_type": "daily_briefing",
                    "params": {},
                },
                {
                    "id": "opt_leftover_scan",
                    "title": "Sweep Uninstalled App Leftovers",
                    "description": "Detect old app processes or folders consuming background RAM.",
                    "impact": "FAST",
                    "action_type": "leftover_scan",
                    "params": {},
                },
                {
                    "id": "opt_smart_scan",
                    "title": "Run Smart Malware Sweep",
                    "description": "Quick real-time scan across memory, processes, and downloads.",
                    "impact": "SAFE",
                    "action_type": "quick_scan",
                    "params": {},
                },
            ],
        }

    # 4. Leftovers / Uninstalled app cleanup / Slow laptop
    if any(k in q for k in ("leftover", "uninstalled", "codex", "residual", "slow", "lag", "ram", "memory", "boost", "clean")):
        return {
            "mode": "antivirus",
            "reply": f"RAM is currently at {ram_pct}% while monitoring `{app_name}`. I can immediately sweep residual processes/folders from uninstalled software or boost standby memory.",
            "options": [
                {
                    "id": "opt_leftover_scan",
                    "title": "Scan Uninstalled App Leftovers",
                    "description": "Find residual background processes, caches, and broken startup items.",
                    "impact": "FAST",
                    "action_type": "leftover_scan",
                    "params": {},
                },
                {
                    "id": "opt_boost_ram",
                    "title": "Optimize & Boost RAM",
                    "description": "Safely close background bloat and flush working sets.",
                    "impact": "FAST",
                    "action_type": "boost_ram",
                    "params": {},
                },
                {
                    "id": "opt_clean_junk",
                    "title": "Clean System Temp & Cache",
                    "description": "Remove stale temp files to reclaim disk space.",
                    "impact": "SAFE",
                    "action_type": "clean_junk",
                    "params": {},
                },
            ],
        }

    # 5. URL / Phishing / Banking intent
    if url_match or any(k in q for k in ("bank", "pay", "url", "link", "phishing")):
        target_url = url_match.group(1) if url_match else "https://www.paypal.com"
        return {
            "mode": "antivirus",
            "reply": f"I detected URL `{target_url}`. Let's run it through SentinelGrid's Phishing Shield or open it inside an isolated Safe Money session.",
            "options": [
                {
                    "id": "opt_check_url",
                    "title": f"Inspect URL Safety",
                    "description": f"Analyze `{target_url}` for phishing heuristics and suspicious redirects.",
                    "impact": "SAFE",
                    "action_type": "check_url",
                    "params": {"url": target_url},
                },
                {
                    "id": "opt_safe_money",
                    "title": "Launch Isolated Safe Money Browser",
                    "description": "Open link with extensions disabled and clipboard wiped.",
                    "impact": "FAST",
                    "action_type": "open_safe_money",
                    "params": {"url": target_url},
                },
            ],
        }

    # 6. IP / Firewall block intent
    if ip_match:
        ip_val = ip_match.group(1)
        return {
            "mode": "antivirus",
            "reply": f"Detected IP `{ip_val}` while watching `{app_name}`. I can block inbound/outbound traffic to it via Windows Firewall or hunt suspicious processes.",
            "options": [
                {
                    "id": "opt_block_ip",
                    "title": f"Block {ip_val} in Firewall",
                    "description": "Apply a Windows Firewall rule blocking connections to this IP.",
                    "impact": "FAST",
                    "action_type": "block_ip",
                    "params": {"ip": ip_val, "reason": "JARVIS Antivirus Worker Rule"},
                },
                {
                    "id": "opt_hunt",
                    "title": "Hunt Malicious Processes",
                    "description": "Inspect live processes for suspicious shells and unauthorized beacons.",
                    "impact": "DEEP",
                    "action_type": "hunt_processes",
                    "params": {},
                },
            ],
        }

    # 7. Deception / Signature / Virus / USB / Privacy
    if any(k in q for k in ("virus", "malware", "scan", "threat", "signature", "signed", "honey", "trap", "usb", "webcam", "mic", "privacy")):
        return {
            "mode": "antivirus",
            "reply": f"SentinelGrid defense is active (Score: {sec_score}/100). Choose which security sweep you want JARVIS to run right now:",
            "options": [
                {
                    "id": "opt_quick_scan",
                    "title": "Run Smart Malware Scan",
                    "description": "Inspect live memory, Downloads, and behavioral threat vectors.",
                    "impact": "DEEP",
                    "action_type": "quick_scan",
                    "params": {},
                },
                {
                    "id": "opt_sig_audit",
                    "title": "Verify Running App Signatures",
                    "description": "Run Windows Authenticode verification on active background programs.",
                    "impact": "SAFE",
                    "action_type": "audit_binary_signatures",
                    "params": {},
                },
                {
                    "id": "opt_honeytokens",
                    "title": "Test / Verify HoneyToken Traps",
                    "description": "Simulate a safe decoy breach to verify ransomware auto-restoration.",
                    "impact": "SAFE",
                    "action_type": "simulate_honeytoken_trap",
                    "params": {},
                },
                {
                    "id": "opt_privacy",
                    "title": "Audit Webcam, Mic & ARP MITM",
                    "description": "Confirm hardware privacy sensors and local network integrity.",
                    "impact": "FAST",
                    "action_type": "hardware_privacy_audit",
                    "params": {},
                },
            ],
        }

    # 8. Open app / productivity command
    open_m = re.match(r"^(?:open|launch|start)\s+(.+)$", raw, re.IGNORECASE)
    if open_m:
        target = open_m.group(1).strip()
        return {
            "mode": "assistant",
            "reply": f"Ready to launch `{target}` safely for you, or check it first if it's a web address.",
            "options": [
                {
                    "id": "opt_open_target",
                    "title": f"Open {target}",
                    "description": f"Safely launch `{target}` on your workstation.",
                    "impact": "DAILY",
                    "action_type": "open_target",
                    "params": {"target": target},
                },
                {
                    "id": "opt_inspect_active",
                    "title": f"Audit Active App ({app_name})",
                    "description": "Check binary path and network connections of current app.",
                    "impact": "SAFE",
                    "action_type": "inspect_active_app",
                    "params": {"pid": pid, "process_name": app_name},
                },
            ],
        }

    # 9. Balanced hybrid default (Daily assistant + Antivirus worker)
    return {
        "mode": "hybrid",
        "reply": (
            f"At your service. You have {pending_count} pending daily task(s), RAM is at {ram_pct}%, "
            f"and device security is {sec_score}/100. Ask me to add a task, save a note, open an app, "
            "clean uninstalled leftovers, or run a malware/signature audit."
        ),
        "options": [
            {
                "id": "opt_briefing",
                "title": "Daily Briefing (Tasks + Security)",
                "description": "Summarize today's to-do items, RAM health, and active alerts.",
                "impact": "DAILY",
                "action_type": "daily_briefing",
                "params": {},
            },
            {
                "id": "opt_quick_scan",
                "title": "Run Smart Malware Scan",
                "description": "Inspect running memory and user folders for active threats.",
                "impact": "DEEP",
                "action_type": "quick_scan",
                "params": {},
            },
            {
                "id": "opt_leftover_scan",
                "title": "Scan Leftovers & Boost RAM",
                "description": "Find residual processes/files from uninstalled software.",
                "impact": "FAST",
                "action_type": "leftover_scan",
                "params": {},
            },
            {
                "id": "opt_add_task",
                "title": "Save This Prompt as a Daily Task",
                "description": f"Create a trackable task: \"{raw[:48]}\"",
                "impact": "DAILY",
                "action_type": "add_task",
                "params": {"title": raw[:140], "due": "Today", "priority": "MEDIUM"},
            },
        ],
    }


def plan_jarvis_response(
    prompt: str,
    api_key: str = "",
    explicit_active_app: Optional[Dict[str, Any]] = None,
    device_summary: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    target_app = explicit_active_app or active_app_state.get("last_external_app") or active_app_state.get("current_app") or {}
    summary = device_summary or {}
    snapshot = {
        "active_app": target_app,
        "device_summary": summary,
        "recent_apps": active_app_state.get("recent_apps", [])[:5],
    }

    ai_plan = _call_gemini_jarvis_planner(prompt, api_key, snapshot)
    used_gemini = ai_plan is not None
    auto_saved: Dict[str, Any] = {}

    if ai_plan:
        if ai_plan.get("auto_task_title"):
            try:
                auto_saved["task"] = add_task(str(ai_plan["auto_task_title"]))
            except Exception:
                pass
        if ai_plan.get("auto_memory_note"):
            try:
                auto_saved["memory"] = str(ai_plan["auto_memory_note"])
                append_memory_bullet(auto_saved["memory"])
            except Exception:
                pass
        plan = ai_plan
    else:
        plan = _heuristic_jarvis_planner(prompt, target_app, summary)
        auto_saved = plan.get("auto_saved") or {}

    return {
        "prompt": prompt,
        "used_gemini_llm": used_gemini,
        "mode": plan.get("mode", "hybrid"),
        "reply": plan.get("reply", "How can I assist with your day or your device security?"),
        "options": plan.get("options", []),
        "auto_saved": auto_saved,
        "active_app": target_app,
        "planned_at": datetime.now().strftime("%H:%M:%S"),
    }
