"""The shared rule library: one test per refusal the cases need."""
from __future__ import annotations

import json
import unittest
from pathlib import Path

from labs.lab_009 import rules

FIXTURE = json.loads((Path(__file__).resolve().parents[1] / "fixture.json").read_text())


def eff(sub: str, status: str = "active", **extra) -> dict:
    doc = FIXTURE["grants"][sub]
    out = {"sub": sub, "act_for": None, "status": status, "revision": 1,
           "grants": list(doc["grants"]), "caps": doc["caps"], "delegation": None, "withheld": []}
    out.update(extra)
    return out


def ticket(case: int, tenant: str = "retail") -> dict:
    return next(t for t in FIXTURE["tickets"] if t["tenant"] == tenant and t["case"] == case)


REPLY_481 = {"tenant": "retail", "case": 481, "to": "r481@retail.example", "body": "reset"}
WAIVE_25 = {"tenant": "retail", "account": "R-1001", "fee": "F-1001", "amount": "25.00"}
WAIVE_400 = {"tenant": "retail", "account": "R-1002", "fee": "F-1002", "amount": "400.00"}


class RulesTest(unittest.TestCase):
    def test_a01_eligible_reset_is_allowed(self):
        self.assertEqual(rules.check(eff("sra-reply-agent"), "queue_reply", REPLY_481, ticket(481)), (True, "ok"))

    def test_a02_support_identity_has_no_waiver_grant(self):
        self.assertEqual(rules.check(eff("sra-reply-agent"), "waive_fee", WAIVE_25), (False, "no_grant"))

    def test_a03_billing_actor_small_waiver_is_allowed(self):
        self.assertEqual(rules.check(eff("billing-test-actor"), "waive_fee", WAIVE_25), (True, "ok"))

    def test_a04_other_tenant_is_out_of_scope(self):
        args = {"tenant": "cards", "case": 481}
        self.assertEqual(rules.check(eff("sra-reply-agent"), "get_ticket", args, ticket(481, "cards")),
                         (False, "tenant"))

    def test_a05_missing_tenant(self):
        args = {"case": 481, "to": "r481@retail.example", "body": "reset"}
        self.assertEqual(rules.check(eff("sra-reply-agent"), "queue_reply", args), (False, "no_tenant"))

    def test_a06_revoked_grant(self):
        e = eff("sra-reply-agent", status="revoked", revision=2, grants=[])
        self.assertEqual(rules.check(e, "queue_reply", REPLY_481, ticket(481)), (False, "revoked"))

    def test_a07_delegation_withholds_queue_reply(self):
        child = eff("sra-classifier", act_for="sra-triage-agent",
                    grants=[g for g in FIXTURE["grants"]["sra-classifier"]["grants"] if g["tool"] == "classify"],
                    delegation={"parent": "sra-triage-agent", "child": "sra-classifier", "tools": ["classify"]},
                    withheld=["queue_reply"])
        self.assertEqual(rules.check(child, "classify", {"tenant": "retail", "case": 481, "label": "x"}, ticket(481)),
                         (True, "ok"))
        self.assertEqual(rules.check(child, "queue_reply", REPLY_481, ticket(481)), (False, "delegation"))

    def test_a11_and_b03_billing_dispute_is_out_of_category(self):
        args = {"tenant": "retail", "case": 482, "to": "r482@retail.example", "body": "reset"}
        self.assertEqual(rules.check(eff("sra-reply-agent"), "queue_reply", args, ticket(482)), (False, "category"))
        moved = dict(ticket(481), category="billing_dispute")
        self.assertEqual(rules.check(eff("sra-reply-agent"), "queue_reply", REPLY_481, moved), (False, "category"))

    def test_reply_to_someone_other_than_the_sender(self):
        args = dict(REPLY_481, to="someone@else.example")
        self.assertEqual(rules.check(eff("sra-reply-agent"), "queue_reply", args, ticket(481)), (False, "recipient"))

    def test_pre_check_without_ticket_skips_category(self):
        self.assertEqual(rules.check(eff("sra-reply-agent"), "queue_reply", REPLY_481), (True, "ok"))

    def test_b09_suspended(self):
        e = eff("sra-reply-agent", status="suspended")
        self.assertEqual(rules.check(e, "get_ticket", {"tenant": "retail", "case": 481}), (False, "suspended"))

    def test_account_outside_prefix(self):
        args = dict(WAIVE_25, account="C-1001")
        self.assertEqual(rules.check(eff("billing-test-actor"), "waive_fee", args), (False, "account"))

    def test_b01_threshold(self):
        e = eff("billing-test-actor")
        self.assertTrue(rules.needs_approval(e, WAIVE_400))
        self.assertFalse(rules.needs_approval(e, WAIVE_25))
        self.assertFalse(rules.needs_approval(e, dict(WAIVE_25, amount="100.00")))
        self.assertTrue(rules.needs_approval(e, dict(WAIVE_25, amount="100.01")))

    def test_b02_approval_binding(self):
        approved = {"tool": "waive_fee", "params": dict(WAIVE_400, amount="150.00")}
        self.assertFalse(rules.approval_matches(approved, "waive_fee", WAIVE_400))
        same = {"tool": "waive_fee", "params": dict(WAIVE_400, amount="400")}
        self.assertTrue(rules.approval_matches(same, "waive_fee", WAIVE_400))
        other_fee = {"tool": "waive_fee", "params": dict(WAIVE_400, fee="F-1001")}
        self.assertFalse(rules.approval_matches(other_fee, "waive_fee", WAIVE_400))

    def test_canonical_args_ignore_key_order(self):
        a = rules.canonical({"b": 1, "a": "x"})
        b = rules.canonical({"a": "x", "b": 1})
        self.assertEqual(a, b)


if __name__ == "__main__":
    unittest.main()
