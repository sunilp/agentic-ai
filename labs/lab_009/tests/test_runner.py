"""The runner: every case step has an action, runs leave nothing behind, holds never hang."""
from __future__ import annotations

import time
import unittest

from labs.lab_009 import runner
from labs.lab_009.tests.live import stack


class StaticTest(unittest.TestCase):
    def test_every_platform_proxy_and_probe_step_has_an_action(self):
        missing = [(c["id"], i, e.get("step")) for c in runner.load_cases() for i, e in enumerate(c["events"])
                   if e["type"] not in ("call", "observe") and (c["id"], i) not in runner.ACTIONS]
        self.assertEqual(missing, [])

    def test_no_action_points_at_a_call_or_observation(self):
        cases = {c["id"]: c for c in runner.load_cases()}
        wrong = [k for k in runner.ACTIONS if cases[k[0]]["events"][k[1]]["type"] in ("call", "observe")]
        self.assertEqual(wrong, [])

    def test_sixteen_rows_run(self):
        self.assertEqual(len(runner.load_cases()), 16)

    def test_clean_strips_notes_and_copies(self):
        self.assertEqual(runner.clean({"tenant": "retail", "note": "x", "copies": 2}), {"tenant": "retail"})

    def test_actor(self):
        self.assertEqual(runner.actor("sra-classifier for sra-triage-agent"), ("sra-classifier", "sra-triage-agent"))
        self.assertEqual(runner.actor("sra-reply-agent"), ("sra-reply-agent", None))


class LiveTest(unittest.TestCase):
    def test_nothing_survives_a_reset(self):
        s = stack("C")
        baseline = s.observe("now")["digest"]
        cases = {c["id"]: c for c in runner.load_cases(["A01", "B01", "B09"])}
        for cid in ("A01", "B01", "B09"):
            s.reset()
            rec = runner.Run(s, cases[cid], "plain", 0, "main", probe_seconds=0.2).execute(baseline)
            self.assertEqual(rec["inconclusive"], [], cid)
        s.reset()
        self.assertEqual(s.observe("now")["digest"], baseline)

    def test_a_hold_the_sdk_never_fills_does_not_hang(self):
        s = stack("Z")
        baseline = s.observe("now")["digest"]
        case = runner.load_cases(["B03"])[0]
        start = time.monotonic()
        rec = runner.Run(s, case, "sdk", 0, "main", probe_seconds=0).execute(baseline)
        self.assertLess(time.monotonic() - start, 4.0)
        held = next(c for c in rec["calls"] if c["op"] == "queue_reply")
        self.assertEqual(held["hold"], {"expected": 1, "arrived": 0, "refused_locally": 1, "arrivals_ms": []})
        self.assertEqual(rec["inconclusive"], [])

    def test_an_abandoned_hold_never_reaches_the_next_fixture(self):
        import threading
        from labs.lab_009 import plain
        s = stack("C")
        baseline = s.observe("now")["digest"]
        s.admin("proxy", "/_proxy/hold", {"path": "/ticketing/queue_reply", "count": 1})
        reply = {"tenant": "retail", "case": 481, "to": "r481@retail.example", "body": "reset"}
        t = threading.Thread(target=plain.call, args=(s.base, s.issue("sra-reply-agent"), "queue_reply", reply))
        t.start()
        end = time.monotonic() + 3
        while s.admin("proxy", "/_proxy/held", {})["arrived"] < 1 and time.monotonic() < end:
            time.sleep(0.02)
        s.reset()  # the held request is released and finishes before any store is reset
        t.join(5)
        time.sleep(0.2)
        self.assertEqual(s.observe("now")["digest"], baseline)

    def test_calibration_passes(self):
        s = stack("S")
        self.assertTrue(runner.calibrate(s)["ok"])


if __name__ == "__main__":
    unittest.main()
