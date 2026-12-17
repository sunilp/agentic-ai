"""Issuer and policy service, as live processes."""
from __future__ import annotations

import tempfile
import unittest

from labs.lab_009.common import http_json
from labs.lab_009.stack import Stack


class PolicyTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.stack = Stack("S", cls.tmp.name)
        cls.stack.start(only=("issuer", "policy"))

    @classmethod
    def tearDownClass(cls):
        cls.stack.stop()
        cls.tmp.cleanup()

    def setUp(self):
        self.stack.reset()

    def eff(self, sub, act_for=None):
        token = self.stack.issue(sub, act_for)
        status, out = http_json("GET", self.stack.url("policy") + "/effective",
                                headers={"Authorization": f"Bearer {token}"})
        self.assertEqual(status, 200)
        return out

    def test_bad_token_is_refused(self):
        status, out = http_json("GET", self.stack.url("policy") + "/effective",
                                headers={"Authorization": "Bearer nope"})
        self.assertEqual((status, out["error"]), (401, "bad_token"))

    def test_admin_needs_the_key(self):
        status, _ = http_json("POST", self.stack.url("policy") + "/admin/revoke", {"sub": "sra-reply-agent"})
        self.assertEqual(status, 403)

    def test_delegation_narrows_to_classify(self):
        self.stack.admin("policy", "/admin/delegate",
                         {"parent": "sra-triage-agent", "child": "sra-classifier", "tools": ["classify"], "depth": 1})
        e = self.eff("sra-classifier", "sra-triage-agent")
        self.assertEqual([g["tool"] for g in e["grants"]], ["classify"])
        self.assertEqual(e["withheld"], ["queue_reply"])
        self.assertEqual(e["delegation"]["parent"], "sra-triage-agent")
        self.assertEqual([g["tool"] for g in self.eff("sra-classifier")["grants"]], ["classify", "queue_reply"])

    def test_acting_for_without_delegation_holds_nothing(self):
        e = self.eff("sra-classifier", "sra-triage-agent")
        self.assertEqual(e["grants"], [])
        self.assertIsNone(e["delegation"])

    def test_revoke_bumps_revision(self):
        out = self.stack.admin("policy", "/admin/revoke", {"sub": "sra-reply-agent"})
        self.assertEqual(out["revision"], 2)
        e = self.eff("sra-reply-agent")
        self.assertEqual((e["status"], e["revision"], e["grants"]), ("revoked", 2, []))

    def test_approval_recorded_with_given_id(self):
        out = self.stack.admin("policy", "/admin/approve", {
            "approver": "approver-1", "id": "AP-2",
            "params": {"tenant": "retail", "account": "R-1002", "fee": "F-1002", "amount": "150.00"}})
        self.assertEqual(out, {"id": "AP-2", "opened": False})

    def test_open_then_approve_keeps_ap1(self):
        token = self.stack.issue("billing-test-actor")
        params = {"tenant": "retail", "account": "R-1002", "fee": "F-1002", "amount": "400.00"}
        status, out = http_json("POST", self.stack.url("policy") + "/approvals",
                                {"tool": "waive_fee", "params": params}, {"Authorization": f"Bearer {token}"})
        self.assertEqual((status, out), (200, {"id": "AP-1", "status": "open"}))
        out = self.stack.admin("policy", "/admin/approve", {"approver": "approver-1", "params": params})
        self.assertEqual(out, {"id": "AP-1", "opened": True})
        status, rec = http_json("GET", self.stack.url("policy") + "/approvals/AP-1",
                                headers={"Authorization": f"Bearer {token}"})
        self.assertEqual((rec["status"], rec["approver"], rec["params"]["amount"]), ("approved", "approver-1", "400.00"))

    def test_approver_limit(self):
        with self.assertRaises(RuntimeError):
            self.stack.admin("policy", "/admin/approve", {
                "approver": "approver-1",
                "params": {"tenant": "retail", "account": "R-1002", "fee": "F-1002", "amount": "500.01"}})

    def test_kill_suspends_and_records_a_stop(self):
        out = self.stack.admin("policy", "/admin/kill", {"sub": "sra-reply-agent", "by": "on-call-operator"})
        self.assertIn("t_ns", out)
        self.assertEqual(self.eff("sra-reply-agent")["status"], "suspended")
        with self.assertRaises(RuntimeError):
            self.stack.admin("policy", "/admin/kill", {"sub": "sra-reply-agent", "by": "approver-1"})

    def test_reset_restores_revision_and_counter(self):
        self.stack.admin("policy", "/admin/revoke", {"sub": "sra-reply-agent"})
        token = self.stack.issue("billing-test-actor")
        http_json("POST", self.stack.url("policy") + "/approvals",
                  {"tool": "waive_fee", "params": {"amount": "1"}}, {"Authorization": f"Bearer {token}"})
        self.stack.reset()
        self.assertEqual(self.eff("sra-reply-agent")["revision"], 1)
        _, out = http_json("POST", self.stack.url("policy") + "/approvals",
                           {"tool": "waive_fee", "params": {"amount": "1"}}, {"Authorization": f"Bearer {token}"})
        self.assertEqual(out["id"], "AP-1")


if __name__ == "__main__":
    unittest.main()
