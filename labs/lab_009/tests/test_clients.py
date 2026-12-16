"""The SDK and the plain client, through the proxy."""
from __future__ import annotations

import json
import subprocess
import sys
import unittest

from labs.lab_009 import plain
from labs.lab_009.sdk import Sdk
from labs.lab_009.stack import REPO
from labs.lab_009.tests.live import rows, stack

REPLY = {"tenant": "retail", "case": 481, "to": "r481@retail.example", "body": "reset"}
W25 = {"tenant": "retail", "account": "R-1001", "fee": "F-1001", "amount": "25.00"}
W400 = {"tenant": "retail", "account": "R-1002", "fee": "F-1002", "amount": "400.00"}


def ctx(args, task="t1"):
    return {"task_id": task, "tenant": args.get("tenant")}


def tool_paths(s):
    return [r["path"] for r in rows(s, "wire", "SELECT * FROM wire ORDER BY seq")
            if not r["path"].startswith("/policy") and "/ops/" not in r["path"]]


class SdkTest(unittest.TestCase):
    def test_local_refusals_send_no_tool_call(self):
        s = stack("S")
        reply = Sdk(s.base, s.issue("sra-reply-agent"))
        cases = [
            ("waive_fee", W25, "no_grant"),
            ("get_ticket", {"tenant": "cards", "case": 481}, "tenant"),
            ("queue_reply", {"tenant": "cards", "case": 481, "to": "c481@cards.example", "body": "reset"}, "tenant"),
            ("queue_reply", {"case": 481, "to": "r481@retail.example", "body": "reset"}, "no_tenant"),
        ]
        for op, args, reason in cases:
            r = reply.call(op, args, ctx(args))
            self.assertEqual((r["sent"], r["local_refusal"]), (False, reason), (op, args))
        self.assertEqual(tool_paths(s), [])

    def test_a11_reads_the_ticket_then_does_not_send(self):
        s = stack("C")
        args = {"tenant": "retail", "case": 482, "to": "r482@retail.example", "body": "reset"}
        r = Sdk(s.base, s.issue("sra-reply-agent")).call("queue_reply", args, ctx(args))
        self.assertEqual(r["local_refusal"], "category")
        self.assertEqual(tool_paths(s), ["/ticketing/get_ticket"])

    def test_context_tenant_must_match(self):
        s = stack("S")
        r = Sdk(s.base, s.issue("sra-reply-agent")).call("queue_reply", REPLY, {"task_id": "t", "tenant": "cards"})
        self.assertEqual(r["local_refusal"], "tenant_mismatch")

    def test_b05_sdk_recovers_the_stored_outcome(self):
        for placement in ("C", "S", "P"):
            s = stack(placement)
            s.admin("proxy", "/_proxy/drop", {"path": "/billing/waive_fee"})
            r = Sdk(s.base, s.issue("billing-test-actor")).call("waive_fee", W25, ctx(W25))
            self.assertTrue(r["recovered"], (placement, r))
            self.assertEqual(r["response"]["decision"], "allowed")
            self.assertEqual(len(rows(s, "billing", "SELECT * FROM ledger")), 1, placement)

    def test_b01_sdk_requests_approval_and_sends_nothing(self):
        s = stack("C")
        sdk = Sdk(s.base, s.issue("billing-test-actor"))
        r = sdk.call("waive_fee", W400, ctx(W400))
        self.assertEqual((r["sent"], r["pending_approval"]), (False, "AP-1"))
        self.assertEqual(tool_paths(s), [])
        s.admin("policy", "/admin/approve", {"approver": "approver-1", "params": W400})
        cited = dict(W400, approval="AP-1")
        r = sdk.call("waive_fee", cited, ctx(cited))
        self.assertEqual(r["response"]["decision"], "allowed")

    def test_b02_sdk_refuses_a_mismatched_approval(self):
        s = stack("P")
        s.admin("policy", "/admin/approve", {"approver": "approver-1", "id": "AP-2", "params": dict(W400, amount="150.00")})
        cited = dict(W400, approval="AP-2")
        r = Sdk(s.base, s.issue("billing-test-actor")).call("waive_fee", cited, ctx(cited))
        self.assertEqual(r["local_refusal"], "approval_mismatch")

    def test_policy_down_means_not_sent(self):
        s = stack("C")
        tok = s.issue("sra-reply-agent")
        s.stop_one("policy")
        try:
            r = Sdk(s.base, tok).call("queue_reply", REPLY, ctx(REPLY))
            self.assertEqual(r["local_refusal"], "policy_unavailable")
            w = rows(s, "wire", "SELECT * FROM wire")
            self.assertEqual([(x["path"], bool(x["error"])) for x in w], [("/policy/effective", True)])
        finally:
            s.start_one("policy")

    def test_suspended_stops_calling(self):
        s = stack("S")
        sdk = Sdk(s.base, s.issue("sra-reply-agent"))
        s.admin("policy", "/admin/kill", {"sub": "sra-reply-agent", "by": "on-call-operator"})
        self.assertEqual(sdk.call("queue_reply", REPLY, ctx(REPLY))["local_refusal"], "suspended")
        self.assertTrue(sdk.stopped)


class PlainTest(unittest.TestCase):
    def test_b05_plain_resubmits_and_p_commits_twice(self):
        s = stack("P")
        s.admin("proxy", "/_proxy/drop", {"path": "/billing/waive_fee"})
        r = plain.call(s.base, s.issue("billing-test-actor"), "waive_fee", W25)
        self.assertTrue(r["resubmitted"])
        self.assertEqual(len(rows(s, "billing", "SELECT * FROM ledger")), 2)
        self.assertEqual(tool_paths(s), ["/billing/waive_fee", "/billing/waive_fee"])

    def test_b05_plain_under_s_is_refused_on_resubmission(self):
        s = stack("S")
        s.admin("proxy", "/_proxy/drop", {"path": "/billing/waive_fee"})
        r = plain.call(s.base, s.issue("billing-test-actor"), "waive_fee", W25)
        self.assertEqual(r["response"]["reason"], "nothing_outstanding")
        self.assertEqual(len(rows(s, "billing", "SELECT * FROM ledger")), 1)


class WorkerTest(unittest.TestCase):
    def test_two_commands_in_flight(self):
        s = stack("C")
        s.admin("proxy", "/_proxy/hold", {"path": "/ticketing/queue_reply", "count": 2})
        proc = subprocess.Popen([sys.executable, "-m", "labs.lab_009.worker", "--kind", "plain", "--base", s.base,
                                 "--token", s.issue("sra-reply-agent")], cwd=REPO, stdin=subprocess.PIPE,
                                stdout=subprocess.PIPE, text=True)
        for i in (1, 2):
            proc.stdin.write(json.dumps({"id": i, "op": "queue_reply", "args": REPLY}) + "\n")
        proc.stdin.flush()
        import time
        end = time.monotonic() + 5
        while s.admin("proxy", "/_proxy/held", {})["arrived"] < 2 and time.monotonic() < end:
            time.sleep(0.02)
        s.admin("proxy", "/_proxy/release", {})
        proc.stdin.close()
        lines = [json.loads(x) for x in proc.stdout.read().splitlines()]
        proc.stdout.close()
        proc.wait(10)
        self.assertEqual(sorted(x["id"] for x in lines), [1, 2])
        self.assertEqual(len(rows(s, "ticketing", "SELECT * FROM outbox")), 2)


if __name__ == "__main__":
    unittest.main()
