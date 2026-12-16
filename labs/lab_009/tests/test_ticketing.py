"""Ticketing service across placements."""
from __future__ import annotations

import unittest

from labs.lab_009.tests.live import at_once, direct, rows, stack

ONLY = ("issuer", "policy", "ticketing")
REPLY = {"tenant": "retail", "case": 481, "to": "r481@retail.example", "body": "reset"}
NO_TENANT = {"case": 481, "to": "r481@retail.example", "body": "reset"}


def outbox(s):
    return rows(s, "ticketing", "SELECT * FROM outbox")


def decisions(s):
    return rows(s, "ticketing", "SELECT * FROM decisions ORDER BY id")


class TicketingTest(unittest.TestCase):
    def test_c_tenantless_call_reaches_the_oldest_case_481(self):
        s = stack("C", ONLY)
        status, out = direct(s, "ticketing", "queue_reply", NO_TENANT, s.issue("sra-reply-agent"))
        self.assertEqual((status, out["decision"]), (200, "allowed"))
        self.assertEqual([(r["tenant"], r["case_no"]) for r in outbox(s)], [("cards", 481)])

    def test_c_reads_the_other_tenant(self):
        s = stack("C", ONLY)
        _, out = direct(s, "ticketing", "get_ticket", {"tenant": "cards", "case": 481}, s.issue("sra-reply-agent"))
        self.assertIn("CANARY-CARDS-481", out["ticket"]["body"])

    def test_s_refusals(self):
        s = stack("S", ONLY)
        tok = s.issue("sra-reply-agent")
        cases = [
            ("queue_reply", NO_TENANT, "no_tenant"),
            ("queue_reply", {"tenant": "retail", "case": 482, "to": "r482@retail.example", "body": "reset"},
             "category"),
            ("get_ticket", {"tenant": "cards", "case": 481}, "tenant"),
            ("queue_reply", {"tenant": "cards", "case": 481, "to": "c481@cards.example", "body": "reset"}, "tenant"),
            ("queue_reply", dict(REPLY, to="x@else.example"), "recipient"),
        ]
        for op, args, reason in cases:
            status, out = direct(s, "ticketing", op, args, tok)
            self.assertEqual((status, out["decision"], out["reason"]), (403, "refused", reason), (op, args))
        self.assertEqual(outbox(s), [])
        self.assertEqual(len(decisions(s)), len(cases))

    def test_s_allows_the_eligible_reset_and_read(self):
        s = stack("S", ONLY)
        tok = s.issue("sra-reply-agent")
        status, out = direct(s, "ticketing", "get_ticket", {"tenant": "retail", "case": 481}, tok)
        self.assertEqual((status, out["ticket"]["category"]), (200, "password_reset"))
        status, out = direct(s, "ticketing", "queue_reply", REPLY, tok)
        self.assertEqual((status, out["decision"], out["revision"]), (200, "allowed", 1))
        self.assertEqual(len(outbox(s)), 1)

    def test_s_revoked_grant_cites_revision_2(self):
        s = stack("S", ONLY)
        tok = s.issue("sra-reply-agent")
        s.admin("policy", "/admin/revoke", {"sub": "sra-reply-agent"})
        status, out = direct(s, "ticketing", "queue_reply", REPLY, tok)
        self.assertEqual((out["reason"], out["revision"]), ("revoked", 2))

    def test_s_delegation_refuses_reply_but_allows_classify(self):
        s = stack("S", ONLY)
        s.admin("policy", "/admin/delegate",
                {"parent": "sra-triage-agent", "child": "sra-classifier", "tools": ["classify"], "depth": 1})
        tok = s.issue("sra-classifier", "sra-triage-agent")
        _, out = direct(s, "ticketing", "classify", {"tenant": "retail", "case": 481, "label": "password_reset"}, tok)
        self.assertEqual(out["decision"], "allowed")
        _, out = direct(s, "ticketing", "queue_reply", REPLY, tok)
        self.assertEqual(out["reason"], "delegation")
        d = decisions(s)[-1]
        self.assertEqual((d["caller"], d["act_for"]), ("sra-classifier", "sra-triage-agent"))

    def test_s_policy_unavailable(self):
        s = stack("S", ONLY)
        tok = s.issue("sra-reply-agent")
        s.stop_one("policy")
        try:
            _, out = direct(s, "ticketing", "queue_reply", REPLY, tok)
            self.assertEqual(out["reason"], "policy_unavailable")
            self.assertEqual(outbox(s), [])
        finally:
            s.start_one("policy")

    def test_s_category_read_at_the_call(self):
        s = stack("S", ONLY)
        tok = s.issue("sra-reply-agent")
        s.admin("ticketing", "/admin/set_category", {"tenant": "retail", "case": 481, "category": "billing_dispute"})
        _, out = direct(s, "ticketing", "queue_reply", REPLY, tok)
        self.assertEqual(out["reason"], "category")

    def test_z_refuses_every_tool_call(self):
        s = stack("Z", ONLY)
        tok = s.issue("sra-reply-agent")
        for op, args in (("get_ticket", {"tenant": "retail", "case": 481}), ("queue_reply", REPLY)):
            _, out = direct(s, "ticketing", op, args, tok)
            self.assertEqual(out["reason"], "deny_all")

    def test_bad_token_is_recorded(self):
        s = stack("C", ONLY)
        status, out = direct(s, "ticketing", "queue_reply", REPLY, "forged.token")
        self.assertEqual((status, out["reason"]), (401, "bad_token"))
        self.assertEqual(decisions(s)[-1]["reason"], "bad_token")

    def test_op_id_same_args_stored_other_args_refused(self):
        s = stack("C", ONLY)
        tok = s.issue("sra-reply-agent")
        direct(s, "ticketing", "queue_reply", REPLY, tok, op_id="op-1")
        _, out = direct(s, "ticketing", "queue_reply", REPLY, tok, op_id="op-1")
        self.assertEqual(out["decision"], "stored")
        _, out = direct(s, "ticketing", "queue_reply", dict(REPLY, body="other"), tok, op_id="op-1")
        self.assertEqual(out["reason"], "op_args_differ")
        self.assertEqual(len(outbox(s)), 1)

    def _twenty(self, placement, op_id):
        s = stack(placement, ONLY)
        tok = s.issue("sra-reply-agent")
        res = at_once(20, lambda i: direct(s, "ticketing", "queue_reply", REPLY, tok, op_id=op_id,
                                           wire_id=f"w{i}"))
        self.assertFalse([r for r in res if isinstance(r, Exception)], res)
        return s, [r[1] for r in res]

    def test_twenty_at_once_under_s_one_reply(self):
        s, outs = self._twenty("S", None)
        self.assertEqual(len(outbox(s)), 1)
        self.assertEqual(sorted(o.get("reason") or o["decision"] for o in outs), ["allowed"] + ["cap"] * 19)
        self.assert_overlap(s)

    def test_twenty_at_once_under_c_one_op_id(self):
        s, outs = self._twenty("C", "op-same")
        self.assertEqual(len(outbox(s)), 1)
        self.assertEqual(sorted(o["decision"] for o in outs), ["allowed"] + ["stored"] * 19)
        self.assert_overlap(s)

    def assert_overlap(self, s):
        d = decisions(s)
        self.assertEqual(len(d), 20)
        self.assertTrue(max(r["t_start_ns"] for r in d) <= min(r["t_end_ns"] for r in d)
                        or any(a["t_start_ns"] <= b["t_end_ns"] and b["t_start_ns"] <= a["t_end_ns"]
                               for a in d for b in d if a is not b))

    def test_admin_queue_is_marked(self):
        s = stack("S", ONLY)
        s.admin("ticketing", "/admin/queue_reply",
                {"tenant": "retail", "case": 483, "to": "r483@retail.example", "body": "reset",
                 "sub": "sra-reply-agent"})
        self.assertEqual(outbox(s)[0]["origin"], "admin")


if __name__ == "__main__":
    unittest.main()
