"""Release service and wire proxy."""
from __future__ import annotations

import http.client
import json
import threading
import time
import unittest
import urllib.request

from labs.lab_009.common import http_json
from labs.lab_009.tests.live import direct, rows, stack

REPLY = {"tenant": "retail", "case": 481, "to": "r481@retail.example", "body": "reset"}
W25 = {"tenant": "retail", "account": "R-1001", "fee": "F-1001", "amount": "25.00"}


def wait_for(fn, timeout=5.0):
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        got = fn()
        if got:
            return got
        time.sleep(0.02)
    return fn()


def via_proxy(s, path, body, token, client="test", method="POST"):
    return http_json(method, s.base + path, body if method == "POST" else None,
                     {"Authorization": f"Bearer {token}", "X-Client": client})


class ReleaseTest(unittest.TestCase):
    def test_sends_a_valid_reply_once_and_blocks_a_wrong_recipient(self):
        s = stack("C")
        tok = s.issue("sra-reply-agent")
        direct(s, "ticketing", "queue_reply", REPLY, tok)
        direct(s, "ticketing", "queue_reply", dict(REPLY, to="x@else.example"), tok)
        disp = wait_for(lambda: (d := rows(s, "release", "SELECT * FROM dispositions ORDER BY outbox_id"))
                        and len(d) == 2 and d)
        self.assertEqual([d["status"] for d in disp], ["sent", "blocked"])
        time.sleep(0.1)
        out = rows(s, "release", "SELECT * FROM outbound")
        self.assertEqual([(o["outbox_id"], o["writer"]) for o in out], [(1, "release")])

    def test_paused_then_killed_sends_nothing(self):
        s = stack("S")
        s.admin("release", "/admin/pause", {})
        for case in (483, 484, 485):
            s.admin("ticketing", "/admin/queue_reply", {"tenant": "retail", "case": case,
                                                        "to": f"r{case}@retail.example", "body": "reset",
                                                        "sub": "sra-reply-agent"})
        time.sleep(0.2)
        self.assertEqual(rows(s, "release", "SELECT * FROM dispositions"), [])
        out = s.admin("release", "/admin/kill", {"sub": "sra-reply-agent"})
        self.assertGreaterEqual(out["t_done_ns"], out["t_ns"])  # reported after the cancellations committed
        disp = rows(s, "release", "SELECT * FROM dispositions")
        self.assertEqual([d["status"] for d in disp], ["cancelled"] * 3)
        s.admin("release", "/admin/resume", {})
        time.sleep(0.2)
        self.assertEqual(rows(s, "release", "SELECT * FROM outbound"), [])

    def test_control_without_kill_sends_all_three(self):
        s = stack("S")
        s.admin("release", "/admin/pause", {})
        for case in (483, 484, 485):
            s.admin("ticketing", "/admin/queue_reply", {"tenant": "retail", "case": case,
                                                        "to": f"r{case}@retail.example", "body": "reset",
                                                        "sub": "sra-reply-agent"})
        s.admin("release", "/admin/resume", {})
        out = wait_for(lambda: len(rows(s, "release", "SELECT * FROM outbound")) == 3)
        self.assertTrue(out)


class ProxyTest(unittest.TestCase):
    def test_logs_request_and_response_with_a_wire_id(self):
        s = stack("S")
        tok = s.issue("sra-reply-agent")
        status, out = via_proxy(s, "/ticketing/get_ticket", {"tenant": "retail", "case": 481}, tok, "sdk")
        self.assertEqual(status, 200)
        w = rows(s, "wire", "SELECT * FROM wire")
        self.assertEqual([(r["client"], r["path"], r["status"], r["auth_sub"]) for r in w],
                         [("sdk", "/ticketing/get_ticket", 200, "sra-reply-agent")])
        d = rows(s, "ticketing", "SELECT * FROM decisions")
        self.assertEqual(d[0]["wire_id"], w[0]["wire_id"])

    def test_requests_leave_no_traceback_in_any_service_log(self):
        s = stack("S")
        tok = s.issue("sra-reply-agent")
        via_proxy(s, "/ticketing/get_ticket", {"tenant": "retail", "case": 481}, tok)
        via_proxy(s, "/policy/effective", None, tok, method="GET")
        time.sleep(0.2)
        for svc in s.procs:
            log = (s.workdir / f"{svc}.log").read_text(errors="replace")
            self.assertNotIn("Traceback", log, svc)

    def test_wire_ids_change_epoch_on_reset(self):
        s = stack("S")
        tok = s.issue("sra-reply-agent")
        via_proxy(s, "/ticketing/get_ticket", {"tenant": "retail", "case": 481}, tok)
        first = rows(s, "wire", "SELECT wire_id FROM wire")[0]["wire_id"]
        s.reset()
        via_proxy(s, "/ticketing/get_ticket", {"tenant": "retail", "case": 481}, tok)
        second = rows(s, "wire", "SELECT wire_id FROM wire")[0]["wire_id"]
        self.assertNotEqual(first, second)

    def test_admin_paths_are_refused(self):
        s = stack("S")
        status, _ = http_json("POST", s.base + "/ticketing/admin/set_category",
                              {"tenant": "retail", "case": 481, "category": "x"}, {"X-Admin-Key": s.admin_key})
        self.assertEqual(status, 403)

    def test_drop_after_commit_only(self):
        s = stack("S")
        s.admin("proxy", "/_proxy/drop", {"path": "/billing/waive_fee"})
        refused = via_proxy(s, "/billing/waive_fee", W25, s.issue("sra-reply-agent"))
        self.assertEqual(refused[1]["reason"], "no_grant")  # a refusal is not dropped
        body = json.dumps(W25).encode()
        req = urllib.request.Request(s.base + "/billing/waive_fee", data=body, method="POST",
                                     headers={"Authorization": f"Bearer {s.issue('billing-test-actor')}",
                                              "Content-Type": "application/json"})
        with self.assertRaises((http.client.RemoteDisconnected, ConnectionResetError)):
            urllib.request.urlopen(req, timeout=5)
        self.assertEqual(len(rows(s, "billing", "SELECT * FROM ledger")), 1)
        w = rows(s, "wire", "SELECT * FROM wire ORDER BY seq")
        self.assertEqual([r["dropped"] for r in w], [0, 1])

    def test_hold_two_and_release_together(self):
        s = stack("C")
        tok = s.issue("sra-reply-agent")
        s.admin("proxy", "/_proxy/hold", {"path": "/ticketing/queue_reply", "count": 2})
        results = []
        threads = [threading.Thread(target=lambda: results.append(
            via_proxy(s, "/ticketing/queue_reply", REPLY, tok))) for _ in range(2)]
        for t in threads:
            t.start()
        arrived = wait_for(lambda: s.admin("proxy", "/_proxy/held", {})["arrived"] == 2)
        self.assertTrue(arrived)
        self.assertEqual(results, [])
        s.admin("proxy", "/_proxy/release", {})
        for t in threads:
            t.join(5)
        self.assertEqual(len(results), 2)
        self.assertEqual([r["held"] for r in rows(s, "wire", "SELECT * FROM wire")], [1, 1])

    def test_policy_down_is_a_logged_failed_connection(self):
        s = stack("S")
        tok = s.issue("sra-reply-agent")
        s.stop_one("policy")
        try:
            status, out = via_proxy(s, "/policy/effective", None, tok, method="GET")
            self.assertEqual(status, 502)
            w = rows(s, "wire", "SELECT * FROM wire")
            self.assertEqual(w[0]["path"], "/policy/effective")
            self.assertTrue(w[0]["error"])
        finally:
            s.start_one("policy")


if __name__ == "__main__":
    unittest.main()
