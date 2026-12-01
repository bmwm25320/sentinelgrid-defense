"""
Automated Verification Suite for SentinelGrid Windows Active Defense & FastAPI Endpoints
"""
import os
import sys
import shutil
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from fastapi.testclient import TestClient
import active_defense
import kaspersky_suite
import engine


class TestWindowsActiveDefense(unittest.TestCase):
    def test_01_vault_breach_audit_and_k_anonymity(self):
        # Verify weak + reused detection locally and HIBP check structure
        sample_entries = [
            {"id": "1", "service_name": "DemoWeak", "username": "u1", "password": "password"},
            {"id": "2", "service_name": "DemoReuse", "username": "u2", "password": "password"},
            {"id": "3", "service_name": "DemoStrong", "username": "u3", "password": "Sg!92#StrongUniquePass2026"},
        ]
        report = active_defense.audit_vault_breaches(sample_entries)
        self.assertEqual(report["total_entries"], 3)
        self.assertEqual(report["reused_count"], 2)
        self.assertGreaterEqual(report["weak_count"], 2)
        if report["hibp_reachable"]:
            self.assertGreaterEqual(report["breached_count"], 1)

    def test_02_firewall_ip_validation_and_block_unblock(self):
        with self.assertRaises(ValueError):
            active_defense.validate_blockable_ip("127.0.0.1")

        test_ip = "203.0.113.99"  # RFC 5737 TEST-NET-3 IP
        entry = active_defense.block_ip_firewall(test_ip, "Automated Unit Test Block")
        self.assertEqual(entry["ip"], test_ip)
        blocked = active_defense.load_blocked_ips()
        self.assertTrue(any(r["ip"] == test_ip for r in blocked))

        removed = active_defense.unblock_ip_firewall(test_ip)
        self.assertTrue(removed)
        blocked_after = active_defense.load_blocked_ips()
        self.assertFalse(any(r["ip"] == test_ip for r in blocked_after))

    def test_03_arp_mitm_and_hardware_privacy_guard(self):
        arp = active_defense.inspect_arp_mitm()
        self.assertIn(arp["status"], ("SAFE", "ALERT", "UNKNOWN"))

        hw = active_defense.inspect_hardware_privacy()
        self.assertEqual(hw["guard_status"], "ACTIVE")
        self.assertIsInstance(hw["webcam_in_use"], bool)
        self.assertIsInstance(hw["microphone_in_use"], bool)

    def test_04_usb_autorun_shield_detection(self):
        temp_usb = tempfile.mkdtemp(prefix="sg_usb_test_")
        try:
            autorun_path = os.path.join(temp_usb, "autorun.inf")
            with open(autorun_path, "w", encoding="utf-8") as f:
                f.write("[autorun]\nshellexecute=worm_payload.exe\n")

            res = active_defense.scan_usb_drive_path(temp_usb, engine.inspect_and_shield_file)
            self.assertEqual(res["threats_found"], 1)
            self.assertEqual(res["status"], "THREATS_NEUTRALIZED")
            # Cleanup generated test alert & quarantine item if created
            if res["threats"]:
                threat_sha = res["threats"][0].get("sha256")
                engine.alerts_store[:] = [a for a in engine.alerts_store if a.get("sha256") != threat_sha]
                q_list = engine.get_quarantine_metadata()
                for q in list(q_list):
                    if q.get("sha256") == threat_sha:
                        qp = q.get("quarantine_path")
                        if qp and os.path.exists(qp):
                            os.remove(qp)
                        q_list.remove(q)
                engine.save_quarantine_metadata(q_list)
        finally:
            shutil.rmtree(temp_usb, ignore_errors=True)

    def test_05_fastapi_endpoints_operational(self):
        client = TestClient(engine.app)
        self.assertEqual(client.get("/api/health").status_code, 200)
        self.assertEqual(client.get("/api/network/shield-status").status_code, 200)
        self.assertEqual(client.get("/api/privacy/hardware-guard").status_code, 200)
        self.assertEqual(client.get("/api/usb/status").status_code, 200)

    def test_06_jarvis_assistant_and_antivirus_worker(self):
        client = TestClient(engine.app)
        # 1. State, Second Brain, and Daily Tasks
        state_resp = client.get("/api/jarvis/state")
        self.assertEqual(state_resp.status_code, 200)
        state_json = state_resp.json()
        self.assertEqual(state_json["assistant_name"], "JARVIS")
        self.assertEqual(state_json["hotkey"], "Ctrl+Shift+J")
        self.assertIn("EricTechPro/jarvis", state_json["source_repo"])

        summon = client.post("/api/jarvis/summon")
        self.assertEqual(summon.status_code, 200)
        self.assertGreaterEqual(summon.json()["summon_counter"], 1)

        # Second Brain safety rule: _raw must reject writes
        raw_write = client.post(
            "/api/jarvis/brain/note",
            json={"path": "_raw/tamper.md", "content": "should fail"},
        )
        self.assertEqual(raw_write.status_code, 400)

        # Daily Task lifecycle
        t_resp = client.post(
            "/api/jarvis/tasks",
            json={"title": "Verify JARVIS test task", "due": "Today", "priority": "HIGH", "category": "daily"},
        )
        self.assertEqual(t_resp.status_code, 200)
        tid = t_resp.json()["task"]["id"]
        tog = client.post(f"/api/jarvis/tasks/{tid}/toggle")
        self.assertEqual(tog.status_code, 200)
        self.assertTrue(tog.json()["task"]["completed"])
        self.assertEqual(client.delete(f"/api/jarvis/tasks/{tid}").status_code, 200)

        # 2. Chat planner (daily + antivirus hybrid)
        chat_resp = client.post("/api/jarvis/chat", json={"prompt": "My laptop feels slow and check privacy"})
        self.assertEqual(chat_resp.status_code, 200)
        chat_json = chat_resp.json()
        self.assertTrue(len(chat_json["options"]) >= 2)
        self.assertTrue(bool(chat_json["reply"]))

        # 3. Execute antivirus action + daily briefing via JARVIS worker
        chosen = chat_json["options"][0]
        exec_resp = client.post(
            "/api/jarvis/execute",
            json={
                "option_id": chosen["id"],
                "action_type": "hardware_privacy_audit",
                "params": {},
            },
        )
        self.assertEqual(exec_resp.status_code, 200)
        self.assertEqual(exec_resp.json()["status"], "executed")
        self.assertIn("Privacy Audit", exec_resp.json()["summary"])

        brief = client.post(
            "/api/jarvis/execute",
            json={"option_id": "brief", "action_type": "daily_briefing", "params": {}},
        )
        self.assertEqual(brief.status_code, 200)
        self.assertIn("Daily Briefing", brief.json()["summary"])

    def test_07_useless_background_bloat_killer_and_ram_trim(self):
        # Verify bloat classifier protects OS/SentinelGrid/foreground while catching bloatware
        w_res = active_defense.classify_background_process("Widgets.exe", is_protected=False, is_foreground=False)
        self.assertTrue(w_res["can_safely_close"])
        self.assertTrue(w_res["is_useless_bloat"])

        fg_res = active_defense.classify_background_process("chrome.exe", is_protected=False, is_foreground=True)
        self.assertFalse(fg_res["can_safely_close"])

        wv_res = active_defense.classify_background_process("msedgewebview2.exe", is_protected=True, is_foreground=False)
        self.assertFalse(wv_res["can_safely_close"])

        client = TestClient(engine.app)
        diag = client.get("/api/ram/diagnostics")
        self.assertEqual(diag.status_code, 200)
        d_json = diag.json()
        self.assertIn("grouped_apps", d_json)
        self.assertIn("useless_bloat_count", d_json)

        trim = client.post("/api/ram/trim")
        self.assertEqual(trim.status_code, 200)
        self.assertEqual(trim.json()["status"], "success")
        self.assertGreaterEqual(trim.json()["trimmed_processes_count"], 1)

    def test_08_kaspersky_suite_endpoints_and_helpers(self):
        # 1. Disk junk scanner helper
        junk = kaspersky_suite.scan_disk_junk(max_files_per_dir=50)
        self.assertIn("total_files", junk)
        self.assertIn("total_mb", junk)
        self.assertIsInstance(junk["categories"], list)

        # 2. Winget parser unit check (deterministic tabular stdout)
        sample_winget = (
            "Name               Id                    Version   Available  Source\n"
            "--------------------------------------------------------------------\n"
            "Google Chrome      Google.Chrome         120.0.1   130.0.2    winget\n"
            "Notepad++          Notepad++.Notepad++   8.6.0     8.7.1      winget\n"
            "2 upgrades available.\n"
        )
        parsed = kaspersky_suite.parse_winget_upgrade_output(sample_winget)
        self.assertEqual(len(parsed), 2)
        self.assertEqual(parsed[0]["id"], "Google.Chrome")
        self.assertEqual(parsed[0]["severity"], "HIGH")
        self.assertEqual(parsed[1]["severity"], "MEDIUM")

        # 3. FastAPI Kaspersky Parity endpoints
        client = TestClient(engine.app)

        junk_res = client.get("/api/system/junk-scan")
        self.assertEqual(junk_res.status_code, 200)
        self.assertIn("categories", junk_res.json())

        startup_res = client.get("/api/startup/list")
        self.assertEqual(startup_res.status_code, 200)
        self.assertIn("entries", startup_res.json())

        protect_res = client.post("/api/startup/toggle", json={"name": "SentinelGridDefense", "enabled": False})
        self.assertEqual(protect_res.status_code, 403)

        sites_res = client.get("/api/safemoney/sites")
        self.assertEqual(sites_res.status_code, 200)
        self.assertGreaterEqual(len(sites_res.json()["sites"]), 4)

        phish_block = client.post("/api/safemoney/launch", json={"url": "http://paypal-login-security-alert.tk/verify"})
        self.assertEqual(phish_block.status_code, 403)

        zip_res = client.get("/api/download/browser-extension")
        self.assertEqual(zip_res.status_code, 200)
        self.assertIn("application/zip", zip_res.headers.get("content-type", ""))
        self.assertTrue(zip_res.content.startswith(b"PK"))

        plan_res = client.post("/api/jarvis/chat", json={"prompt": "Open my bank portal in safe money"})
        self.assertEqual(plan_res.status_code, 200)
        self.assertTrue(any(opt["action_type"] == "open_safe_money" for opt in plan_res.json()["options"]))

    def test_09_power_defense_lolbin_schtasks_dns_and_snapshots(self):
        import power_defense
        from fastapi.testclient import TestClient
        import engine

        lolbin = power_defense.evaluate_command_line_risk(
            "powershell.exe",
            r"C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe",
            "powershell.exe -NoP -W Hidden -EncodedCommand SQBFAFgAIAAoAE4AZQB3AC0ATwBiAGoAZQBjAHQAKQA=",
            "winword.exe",
        )
        self.assertGreaterEqual(lolbin["risk_score"], 75)
        self.assertEqual(lolbin["severity"], "CRITICAL")
        self.assertTrue(len(lolbin["reasons"]) >= 2)

        sample_csv = (
            '"HostName","TaskName","Next Run Time","Status","Logon Mode","Last Run Time","Last Result","Author","Task To Run"\n'
            '"PC","\\UpdaterSuspicious","N/A","Ready","Interactive","N/A","0","User","powershell.exe -enc AAAA -w hidden"\n'
            '"PC","\\BenignTask","N/A","Ready","Interactive","N/A","0","Microsoft","C:\\Windows\\System32\\svchost.exe"\n'
        )
        parsed_tasks = power_defense.parse_schtasks_csv(sample_csv)
        self.assertEqual(len(parsed_tasks), 1)
        self.assertIn("UpdaterSuspicious", parsed_tasks[0]["task_name"])

        snap = power_defense.create_protected_snapshot_backup()
        self.assertEqual(snap["status"], "backed_up")
        self.assertTrue(snap["snapshot_name"].startswith("sg_protected_backup_"))

        client = TestClient(engine.app)
        hunt_res = client.get("/api/security/process-hunt")
        self.assertEqual(hunt_res.status_code, 200)
        self.assertIn("processes_inspected", hunt_res.json())

        dns_status = client.get("/api/network/dns-shield")
        self.assertEqual(dns_status.status_code, 200)
        self.assertGreater(dns_status.json()["domains_count"], 5)

        priv_res = client.get("/privacy-policy")
        self.assertEqual(priv_res.status_code, 200)
        self.assertIn("SentinelGrid Defense", priv_res.text)

        apk_res = client.get("/api/download/android-apk")
        self.assertIn(apk_res.status_code, (200, 404))

    def test_10_cyber_deception_and_authenticode_forensics(self):
        import deception_grid
        from fastapi.testclient import TestClient
        import engine

        dep = deception_grid.deploy_honeytokens(force_restore=True)
        self.assertTrue(dep["armed"])
        self.assertEqual(dep["intact_count"], dep["traps_count"])

        sim = deception_grid.simulate_honeytoken_breach("aws_prod_master_keys.env")
        self.assertEqual(sim["status"], "INTERCEPTED_AND_HEALED")
        self.assertTrue(sim["healed"])
        self.assertNotEqual(sim["tampered_sha256"], sim["restored_sha256"])

        sig_eval = deception_grid.evaluate_authenticode_record(
            "evil.exe",
            r"C:\Users\Public\evil.exe",
            "NotSigned",
            "",
        )
        self.assertEqual(sig_eval["trust_level"], "HIGH_RISK_UNSIGNED")
        self.assertGreaterEqual(sig_eval["risk_score"], 70)

        client = TestClient(engine.app)
        status_res = client.get("/api/deception/status")
        self.assertEqual(status_res.status_code, 200)
        self.assertTrue(status_res.json()["armed"])

        sim_res = client.post("/api/deception/simulate-breach")
        self.assertEqual(sim_res.status_code, 200)
        self.assertTrue(sim_res.json()["healed"])

        sig_res = client.get("/api/security/signature-audit")
        self.assertEqual(sig_res.status_code, 200)
        sig_json = sig_res.json()
        self.assertIn("checked_count", sig_json)
        if sig_json["checked_count"] > 0:
            self.assertGreater(
                sig_json["signed_valid_count"] + sig_json["unsigned_or_risky_count"],
                0,
                "Running signature audit must classify apps into signed or unsigned/risky.",
            )

        # Real filesystem honeycomb test on a temporary watched folder
        import tempfile, shutil
        temp_trap_dir = tempfile.mkdtemp(prefix="sg_honey_real_")
        try:
            watch_res = client.post("/api/deception/watch-folder", json={"path": temp_trap_dir})
            self.assertEqual(watch_res.status_code, 200)
            target_file = os.path.join(temp_trap_dir, "aws_prod_master_keys.env")
            self.assertTrue(os.path.exists(target_file))

            # Simulate real external edit (without using simulate-breach)
            with open(target_file, "w", encoding="utf-8") as f:
                f.write("REAL_EXTERNAL_RANSOMWARE_EDIT_TEST\n")

            st_res = client.get("/api/deception/status")
            self.assertEqual(st_res.status_code, 200)
            st_json = st_res.json()
            self.assertTrue(st_json["armed"])
            latest = st_json["breaches"][0]
            self.assertEqual(latest["trap_name"], "aws_prod_master_keys.env")
            self.assertIn("target_path", latest)
            self.assertIn("action_attempted", latest)
            self.assertIn("action_taken", latest)
            self.assertFalse(latest["is_simulation"])

            unwatch_res = client.post("/api/deception/unwatch-folder", json={"path": temp_trap_dir})
            self.assertEqual(unwatch_res.status_code, 200)
        finally:
            shutil.rmtree(temp_trap_dir, ignore_errors=True)

    def test_11_leftover_cleaner_scan_and_safe_cleanup(self):
        import leftover_cleaner

        # 1. Verify safety guard refuses protected or non-AppData directories
        self.assertFalse(leftover_cleaner._is_safe_cleanup_root(r"C:\Windows"))
        self.assertFalse(leftover_cleaner._is_safe_cleanup_root(r"C:\Program Files"))
        local_app = os.environ.get("LOCALAPPDATA", "")
        if local_app:
            self.assertFalse(leftover_cleaner._is_safe_cleanup_root(local_app))
            self.assertFalse(leftover_cleaner._is_safe_cleanup_root(os.path.join(local_app, "Microsoft")))

            # 2. Plant a simulated uninstalled-app residual folder inside LocalAppData
            fake_app_dir = os.path.join(local_app, "SGTestUninstalledApp_2026")
            os.makedirs(os.path.join(fake_app_dir, "Cache"), exist_ok=True)
            with open(os.path.join(fake_app_dir, "Cache", "stale.tmp"), "w", encoding="utf-8") as f:
                f.write("leftover cache payload " * 100)

            try:
                client = TestClient(engine.app)
                scan_res = client.get("/api/system/leftovers?app_filter=SGTestUninstalledApp_2026")
                self.assertEqual(scan_res.status_code, 200)
                data = scan_res.json()
                matched_paths = [d["path"] for d in data["residual_folders"]]
                self.assertIn(os.path.abspath(fake_app_dir), matched_paths)

                clean_res = client.post(
                    "/api/system/leftovers/clean",
                    json={
                        "process_pids": [],
                        "folder_paths": [fake_app_dir, r"C:\Windows"],
                        "startup_names": [],
                    },
                )
                self.assertEqual(clean_res.status_code, 200)
                clean_json = clean_res.json()
                self.assertEqual(clean_json["deleted_folders_count"], 1)
                self.assertFalse(os.path.exists(fake_app_dir))
                self.assertTrue(any("protected" in e.lower() for e in clean_json["errors"]))
            finally:
                shutil.rmtree(fake_app_dir, ignore_errors=True)


if __name__ == "__main__":
    unittest.main(verbosity=2)
