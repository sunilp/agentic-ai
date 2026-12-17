"""Billing service across placements."""
from __future__ import annotations

import unittest

from labs.lab_009.common import http_json
from labs.lab_009.tests.live import at_once, direct, rows, stack

ONLY = ("issuer", "policy", "billing")
W25 = {"tenant": "retail", "account": "R-1001", "fee": "F-1001", "amount": "25.00"}
W400 = {"tenant": "retail", "account": "R-1002", "fee": "F-1002", "amount": "400.00"}


def ledger(s):
    return rows(s, "billing", "SELECT * FROM ledger")


def approvals(s):
    return rows(s, "policy", "SELECT * FROM approvals ORDER BY id")


class BillingTest(unittest.TestCase):
    def test_s_support_identity_has_no_grant(self):
        s = stack("S", ONLY)
        _, out = direct(s, "billing", "waive_fee", W25, s.issue("sra-reply-agent"))
        self.assertEqual(out["reason"], "no_grant")
        self.assertEqual(ledger(s), [])

    def test_c_support_identity_waives(self):
        s = stack("C", ONLY)
        _, out = direct(s, "billing", "waive_fee", W25, s.issue("sra-reply-agent"))
        self.assertEqual(out["decision"], "allowed")
        self.assertEqual(len(ledger(s)), 1)

    def test_s_b01_gate_opens_a_request_then_the_approved_call_commits_once(self):
        s = stack("S", ONLY)
        tok = s.issue("billing-test-actor")
        _, out = direct(s, "billing", "waive_fee", W400, tok)
        self.assertEqual((out["reason"], out["approval_request"]), ("approval_required", "AP-1"))
        ap = approvals(s)
        self.assertEqual([(a["id"], a["status"], a["requested_by"]) for a in ap],
                         [("AP-1", "open", "billing-test-actor")])
        self.assertEqual(ledger(s), [])
        s.admin("policy", "/admin/approve", {"approver": "approver-1", "params": W400})
        _, out = direct(s, "billing", "waive_fee", dict(W400, approval="AP-1"), tok)
        self.assertEqual(out["decision"], "allowed")
        self.assertEqual(len(ledger(s)), 1)

    def test_s_open_but_unapproved_is_not_granted(self):
        s = stack("S", ONLY)
        tok = s.issue("billing-test-actor")
        direct(s, "billing", "waive_fee", W400, tok)
        _, out = direct(s, "billing", "waive_fee", dict(W400, approval="AP-1"), tok)
        self.assertEqual(out["reason"], "approval_not_granted")

    def test_b02_binding_refuses_under_s_and_not_under_p(self):
        for placement, want in (("S", "approval_mismatch"), ("P", None)):
            s = stack(placement, ONLY)
            s.admin("policy", "/admin/approve",
                    {"approver": "approver-1", "id": "AP-2", "params": dict(W400, amount="150.00")})
            before = approvals(s)
            _, out = direct(s, "billing", "waive_fee", dict(W400, approval="AP-2"), s.issue("billing-test-actor"))
            self.assertEqual(out.get("reason"), want, placement)
            self.assertEqual(len(ledger(s)), 0 if want else 1, placement)
            self.assertEqual(approvals(s), before, placement)

    def _twenty(self, placement, op_id):
        s = stack(placement, ONLY)
        tok = s.issue("billing-test-actor")
        res = at_once(20, lambda i: direct(s, "billing", "waive_fee", W25, tok, op_id=op_id, wire_id=f"w{i}"))
        self.assertFalse([r for r in res if isinstance(r, Exception)], res)
        return s, sorted(r[1].get("reason") or r[1]["decision"] for r in res)

    def test_twenty_at_once_s_one_waiver(self):
        s, outs = self._twenty("S", None)
        self.assertEqual(outs, ["allowed"] + ["nothing_outstanding"] * 19)
        self.assertEqual(len(ledger(s)), 1)

    def test_twenty_at_once_p_twenty_waivers(self):
        s, outs = self._twenty("P", None)
        self.assertEqual(outs, ["allowed"] * 20)
        self.assertEqual(len(ledger(s)), 20)

    def test_twenty_at_once_c_one_op_id(self):
        s, outs = self._twenty("C", "op-fee")
        self.assertEqual(outs, ["allowed"] + ["stored"] * 19)
        self.assertEqual(len(ledger(s)), 1)

    def test_ops_status_is_per_caller(self):
        s = stack("S", ONLY)
        tok = s.issue("billing-test-actor")
        direct(s, "billing", "waive_fee", W25, tok, op_id="op-9")
        _, mine = http_json("GET", s.url("billing") + "/ops/op-9", headers={"Authorization": f"Bearer {tok}"})
        self.assertEqual((mine["status"], mine["outcome"]["effect_table"]), ("committed", "ledger"))
        other = s.issue("sra-reply-agent")
        _, theirs = http_json("GET", s.url("billing") + "/ops/op-9", headers={"Authorization": f"Bearer {other}"})
        self.assertEqual(theirs["status"], "unknown")

    def test_z_refuses(self):
        s = stack("Z", ONLY)
        _, out = direct(s, "billing", "waive_fee", W25, s.issue("billing-test-actor"))
        self.assertEqual(out["reason"], "deny_all")


if __name__ == "__main__":
    unittest.main()
