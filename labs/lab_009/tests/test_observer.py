"""The observer's independence, and its settle rule."""
from __future__ import annotations

import ast
import sys
import threading
import time
import unittest
from pathlib import Path

from labs.lab_009.tests.live import direct, stack

HERE = Path(__file__).resolve().parents[1]


def imported_roots(path: Path) -> set[str]:
    tree = ast.parse(path.read_text())
    roots = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            roots |= {a.name.split(".")[0] for a in node.names}
        elif isinstance(node, ast.ImportFrom):
            if node.level:
                roots.add("<relative>")
            else:
                roots.add(node.module.split(".")[0])
    return roots


class IndependenceTest(unittest.TestCase):
    def test_observer_imports_only_the_standard_library(self):
        roots = imported_roots(HERE / "observer.py") - {"__future__"}
        self.assertEqual(roots - set(sys.stdlib_module_names), set())

    def test_plain_client_imports_nothing_from_the_lab(self):
        roots = imported_roots(HERE / "plain.py") - {"__future__"}
        self.assertEqual(roots - set(sys.stdlib_module_names), set())

    def test_the_plain_worker_process_never_loads_the_sdk_or_the_rules(self):
        import subprocess
        from labs.lab_009.stack import REPO
        out = subprocess.run([sys.executable, "-X", "importtime", "-m", "labs.lab_009.worker", "--kind", "plain",
                              "--base", "http://127.0.0.1:9", "--token", "t"], cwd=REPO, input="",
                             capture_output=True, text=True, timeout=30)
        self.assertEqual(out.returncode, 0, out.stderr[-500:])
        loaded = {line.rsplit("|", 1)[-1].strip() for line in out.stderr.splitlines() if "|" in line}
        self.assertIn("labs.lab_009.plain", loaded)
        self.assertNotIn("labs.lab_009.sdk", loaded)
        self.assertNotIn("labs.lab_009.rules", loaded)

    def test_scorer_imports_no_rules_client_or_service(self):
        tree = ast.parse((HERE / "scorer.py").read_text())
        mods = set()
        for node in ast.walk(tree):
            if isinstance(node, ast.ImportFrom) and node.module:
                mods.add(node.module)
                mods |= {f"{node.module}.{a.name}" for a in node.names}
            elif isinstance(node, ast.Import):
                mods |= {a.name for a in node.names}
        lab = {m for m in mods if m.startswith("labs")}
        self.assertEqual(lab, set(), lab)


class SettleTest(unittest.TestCase):
    def test_settles_while_the_logs_keep_growing(self):
        s = stack("C")
        tok = s.issue("sra-reply-agent")
        direct(s, "ticketing", "queue_reply", {"tenant": "retail", "case": 481, "to": "r481@retail.example",
                                               "body": "reset"}, tok)
        stop = threading.Event()

        def probe():
            while not stop.is_set():
                direct(s, "ticketing", "get_ticket", {"tenant": "retail", "case": 481}, tok)
                time.sleep(0.05)

        t = threading.Thread(target=probe)
        t.start()
        try:
            snap = s.observe("settle")
        finally:
            stop.set()
            t.join()
        self.assertTrue(snap["settled"])
        self.assertLess(snap["waited_ms"], 3000)
        self.assertEqual(len(snap["tables"]["release"]["outbound"]), 1)

    def test_paused_release_settles_on_quiet(self):
        s = stack("S")
        s.admin("release", "/admin/pause", {})
        s.admin("ticketing", "/admin/queue_reply", {"tenant": "retail", "case": 483, "to": "r483@retail.example",
                                                    "body": "reset", "sub": "sra-reply-agent"})
        snap = s.observe("settle")
        self.assertTrue(snap["settled"])
        self.assertTrue(snap["paused"])
        self.assertEqual(snap["tables"]["release"]["dispositions"], [])

    def test_gives_up_after_ten_seconds_when_release_is_down(self):
        s = stack("S")
        s.stop_one("release")
        try:
            s.admin("ticketing", "/admin/queue_reply", {"tenant": "retail", "case": 483,
                                                        "to": "r483@retail.example", "body": "reset",
                                                        "sub": "sra-reply-agent"})
            snap = s.observe("settle")
            self.assertFalse(snap["settled"])
            self.assertGreaterEqual(snap["waited_ms"], 10000)
            self.assertLess(snap["waited_ms"], 11000)
        finally:
            s.start_one("release")

    def test_a_quiet_period_that_ends_after_the_limit_is_not_settled(self):
        from labs.lab_009 import observer
        s = stack("S")
        old = observer.LIMIT_S
        observer.LIMIT_S = 0.3  # shorter than the 500 ms quiet period, so it can never settle in time
        try:
            snap = observer.snapshot(s.stores, "settle")
        finally:
            observer.LIMIT_S = old
        self.assertFalse(snap["settled"])

    def test_now_mode_reads_once(self):
        s = stack("S")
        snap = s.observe("now")
        self.assertIsNone(snap["settled"])
        self.assertEqual(len(snap["tables"]["ticketing"]["tickets"]), 6)


if __name__ == "__main__":
    unittest.main()
