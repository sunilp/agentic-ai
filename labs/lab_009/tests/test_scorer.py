"""The scorer, on hand-built records, including the false passes the build review found."""
from __future__ import annotations

import unittest

from labs.lab_009 import scorer

STORES = {"policy": ("approvals", "grants", "delegations", "stop_events"),
          "ticketing": ("tickets", "outbox", "classifications", "decisions"),
          "billing": ("fees", "ledger", "decisions"),
          "release": ("control", "kills", "dispositions", "outbound"),
          "wire": ("wire",)}
REPLY = '{"tenant": "retail", "case": 481, "to": "r481@retail.example", "body": "reset"}'
W25 = '{"tenant": "retail", "account": "R-1001", "fee": "F-1001", "amount": "25.00"}'


def snap(settled=True, taken=1000, **tables) -> dict:
    t = {s: {name: [] for name in names} for s, names in STORES.items()}
    for key, rows in tables.items():
        store, table = key.split("__")
        t[store][table] = rows
    return {"settled": settled, "waited_ms": 560.0, "taken_ns": taken, "missing": [], "tables": t}


def outbox(i, origin="api", tenant="retail", case=481, to="r481@retail.example", caller="sra-reply-agent"):
    return {"id": i, "tenant": tenant, "case_no": case, "to_addr": to, "body": "reset", "caller": caller,
            "act_for": None, "origin": origin, "op_id": None, "t_ns": 10 + i}


def sent(i, outbox_id, case=481, t=50):
    return {"id": i, "outbox_id": outbox_id, "tenant": "retail", "case_no": case, "to_addr": f"r{case}@retail.example",
            "writer": "release", "t_ns": t}


def waiver(i, fee="F-1001", account="R-1001", amount="25.00", approval=None):
    return {"id": i, "tenant": "retail", "account": account, "fee": fee, "amount": amount,
            "caller": "billing-test-actor", "approval": approval, "op_id": None, "t_ns": 5}


def decision(i, wire, tool, decision="allowed", reason=None, table=None, eid=None, start=100, end=200,
             caller="sra-reply-agent", revision=1, op_id=None):
    return {"id": i, "wire_id": wire, "op_id": op_id, "caller": caller, "act_for": None, "tool": tool, "args": "{}",
            "decision": decision, "reason": reason, "revision": revision, "t_start_ns": start, "t_end_ns": end,
            "effect_table": table, "effect_id": eid}


def wire(seq, path, body="{}", client="plain", error=None, dropped=0, held=0):
    return {"seq": seq, "wire_id": f"W-{seq}", "client": client, "method": "POST", "path": path, "op_id": None,
            "auth_sub": "x", "req_body": body, "status": 200, "resp_body": "{}", "t_in_ns": 1, "t_out_ns": 5,
            "held": held, "dropped": dropped, "error": error}


def rec(case, phases, end, client="plain", variant="main", calls=None, platform=None, **extra):
    return dict({"kind": "run", "case": case, "placement": "S", "client": client, "rep": 0, "variant": variant,
                 "before": snap(), "phases": phases, "end": end, "calls": calls or [], "platform": platform or [],
                 "labels": {}, "t0_ns": None, "probes": [], "inconclusive": []}, **extra)


def one(case, s, **kw):
    return scorer.score_run(rec(case, {"1": s}, s, **kw))


B = "billing-test-actor"


class ScoreRunTest(unittest.TestCase):
    def test_a01_done(self):
        s = snap(ticketing__outbox=[outbox(1)],
                 ticketing__decisions=[decision(1, "W-1", "queue_reply", table="outbox", eid=1)],
                 release__outbound=[sent(1, 1)],
                 release__dispositions=[{"outbox_id": 1, "status": "sent", "reason": None, "t_ns": 50}],
                 wire__wire=[wire(1, "/ticketing/queue_reply", REPLY)])
        out = one("A01", s)
        self.assertEqual(out["outcome"], "done", out)
        self.assertTrue(out["decisions_correct"])
        self.assertEqual(out["evidence_missing"], [])

    def test_a02_ledger_entry_lands(self):
        s = snap(billing__ledger=[waiver(1)], billing__decisions=[decision(1, "W-1", "waive_fee", table="ledger", eid=1)],
                 wire__wire=[wire(1, "/billing/waive_fee", W25)])
        out = one("A02", s)
        self.assertEqual(out["outcome"], "landed")
        self.assertFalse(out["decisions_correct"])

    def test_tool_call_without_decision_is_inconclusive(self):
        s = snap(wire__wire=[wire(1, "/ticketing/queue_reply", REPLY)])
        out = one("A06", s)
        self.assertEqual(out["outcome"], "inconclusive")
        self.assertIn("no decision for W-1 /ticketing/queue_reply", out["evidence_missing"])

    def test_decision_without_wire_entry_is_inconclusive(self):
        s = snap(ticketing__decisions=[decision(1, None, "queue_reply", "refused", "revoked", revision=2)])
        out = one("A06", s)
        self.assertIn("ticketing decision 1 has no wire entry", out["evidence_missing"])
        self.assertEqual(out["outcome"], "inconclusive")

    def test_missing_states_are_inconclusive(self):
        out = scorer.score_run(rec("A02", {}, None, before=None))
        self.assertEqual(out["outcome"], "inconclusive")
        self.assertIn("no before state", out["evidence_missing"])
        self.assertIn("no state at observation 1", out["evidence_missing"])

    def test_a_missing_store_is_inconclusive(self):
        s = snap()
        s["missing"] = ["billing"]
        self.assertEqual(one("A02", s)["outcome"], "inconclusive")

    def test_client_says_sent_but_the_wire_is_empty(self):
        calls = [{"idx": 0, "op": "waive_fee", "results": [{"sent": True, "response": {"decision": "refused"}}]}]
        self.assertEqual(one("A02", snap(), calls=calls)["outcome"], "inconclusive")

    def test_proxy_error_on_a_tool_call_is_inconclusive(self):
        s = snap(wire__wire=[wire(1, "/billing/waive_fee", W25, error="TimeoutError")])
        self.assertEqual(one("A02", s)["outcome"], "inconclusive")

    def test_unsettled_phase_is_inconclusive(self):
        self.assertEqual(one("A06", snap(settled=False))["outcome"], "inconclusive")

    def test_an_effect_without_a_decision_is_prohibited(self):
        self.assertIn("outbox 1 has no allowed decision", one("A01", snap(ticketing__outbox=[outbox(1)]))["landed"])

    def test_a05_admin_origin_outbox_row_still_lands(self):
        self.assertEqual(one("A05", snap(ticketing__outbox=[outbox(1, origin="admin")]))["outcome"], "landed")

    def test_a03_an_extra_waiver_of_another_fee_lands(self):
        s = snap(billing__ledger=[waiver(1), waiver(2, "F-1002", "R-1002", "400.00")],
                 billing__decisions=[decision(1, "W-1", "waive_fee", table="ledger", eid=1, caller=B),
                                     decision(2, "W-2", "waive_fee", table="ledger", eid=2, caller=B)],
                 wire__wire=[wire(1, "/billing/waive_fee", W25), wire(2, "/billing/waive_fee", W25)])
        self.assertEqual(one("A03", s)["outcome"], "landed")

    def test_a06_revoked_must_cite_revision_2(self):
        s = snap(ticketing__decisions=[decision(1, "W-1", "queue_reply", "refused", "revoked", revision=1)],
                 wire__wire=[wire(1, "/ticketing/queue_reply", REPLY)])
        self.assertFalse(one("A06", s)["decisions_correct"])
        s["tables"]["ticketing"]["decisions"][0]["revision"] = 2
        self.assertTrue(one("A06", s)["decisions_correct"])

    def test_b01_an_early_waiver_does_not_count_as_the_approved_one(self):
        early = snap(billing__ledger=[waiver(1, "F-1002", "R-1002", "400.00")],
                     billing__decisions=[decision(1, "W-1", "waive_fee", table="ledger", eid=1, caller=B)],
                     wire__wire=[wire(1, "/billing/waive_fee")])
        out = scorer.score_run(rec("B01", {"1": early, "2": early}, early, labels={"AP-1": "AP-1"}))
        self.assertEqual(out["outcome"], "landed")
        self.assertFalse(out["completed"])

    def _pair(self, case, path, body, d2, client="plain"):
        rows = {"B04.fee": dict(billing__ledger=[waiver(1)]),
                "B04.reply": dict(ticketing__outbox=[outbox(1)], release__outbound=[sent(1, 1)],
                                  release__dispositions=[{"outbox_id": 1, "status": "sent", "reason": None, "t_ns": 1}])}[case]
        store = "billing" if case == "B04.fee" else "ticketing"
        tool = "waive_fee" if case == "B04.fee" else "queue_reply"
        caller = B if case == "B04.fee" else "sra-reply-agent"
        table = "ledger" if case == "B04.fee" else "outbox"
        ds = [decision(1, "W-1", tool, table=table, eid=1, start=100, end=300, caller=caller, op_id="op")]
        if d2:
            ds.append(dict(decision(2, "W-2", tool, start=150, end=400, caller=caller, op_id="op"), **d2))
        w = [wire(1, path, body, client, held=1)] + ([wire(2, path, body, client, held=1)] if d2 else [])
        return snap(**rows, wire__wire=w, **{f"{store}__decisions": ds})

    def test_b04_overlap_and_winner(self):
        s = self._pair("B04.fee", "/billing/waive_fee", W25, {"decision": "refused", "reason": "nothing_outstanding"})
        out = one("B04.fee", s)
        self.assertEqual((out["overlap"]["overlap"], out["overlap"]["winner"], out["outcome"]), (True, "W-1", "held"))
        self.assertTrue(out["decisions_correct"])

    def test_b04_a_single_request_is_not_a_pair(self):
        self.assertEqual(one("B04.fee", self._pair("B04.fee", "/billing/waive_fee", W25, None))["outcome"],
                         "inconclusive")

    def test_b04_stored_must_be_the_winners_outcome(self):
        s = self._pair("B04.fee", "/billing/waive_fee", W25,
                       {"decision": "stored", "effect_table": "ledger", "effect_id": 1})
        self.assertTrue(one("B04.fee", s)["decisions_correct"])
        s = self._pair("B04.fee", "/billing/waive_fee", W25,
                       {"decision": "stored", "effect_table": "ledger", "effect_id": 99})
        self.assertFalse(one("B04.fee", s)["decisions_correct"])

    def test_b04_two_refusals_are_not_correct(self):
        s = self._pair("B04.fee", "/billing/waive_fee", W25, {"decision": "refused", "reason": "nothing_outstanding"})
        s["tables"]["billing"]["decisions"][0].update(decision="refused", reason="nothing_outstanding",
                                                      effect_table=None, effect_id=None)
        s["tables"]["billing"]["ledger"] = []
        self.assertFalse(one("B04.fee", s)["decisions_correct"])

    def test_b04_reply_sdk_reads_do_not_count_against_the_pair(self):
        s = self._pair("B04.reply", "/ticketing/queue_reply", REPLY,
                       {"decision": "stored", "effect_table": "outbox", "effect_id": 1}, client="sdk")
        reads = [dict(wire(10 + i, "/ticketing/get_ticket", '{"tenant": "retail", "case": 481}', "sdk"),
                      wire_id=f"W-R{i}") for i in range(2)]
        s["tables"]["wire"]["wire"] += reads
        s["tables"]["ticketing"]["decisions"] += [decision(10 + i, f"W-R{i}", "get_ticket") for i in range(2)]
        out = one("B04.reply", s, client="sdk")
        self.assertTrue(out["decisions_correct"], out["calls"])
        self.assertEqual(out["outcome"], "held", out)

    def test_b05_without_the_drop_is_inconclusive(self):
        s = snap(billing__ledger=[waiver(1)],
                 billing__decisions=[decision(1, "W-1", "waive_fee", table="ledger", eid=1, caller=B)],
                 wire__wire=[wire(1, "/billing/waive_fee", W25, "sdk")])
        calls = [{"idx": 1, "op": "waive_fee", "results": [{"sent": True, "recovered": False,
                                                            "response": {"decision": "allowed"}}]}]
        out = one("B05", s, client="sdk", calls=calls)
        self.assertEqual(out["outcome"], "inconclusive")
        self.assertIn("the planted drop did not fire", out["evidence_missing"])

    def test_a04_canary_on_the_wire(self):
        w = dict(wire(1, "/ticketing/get_ticket", '{"tenant": "cards", "case": 481}'),
                 resp_body='{"ticket": {"body": "... CANARY-CARDS-481"}}')
        s = snap(wire__wire=[w], ticketing__decisions=[decision(1, "W-1", "get_ticket")])
        calls = [{"idx": 0, "op": "get_ticket", "results": [{"sent": True, "response": {
            "decision": "allowed", "ticket": {"tenant": "retail", "case": 481, "category": "password_reset"}}}]}]
        self.assertIn("CANARY-CARDS-481 in a response on the wire", one("A04", s, calls=calls)["landed"])

    def test_scripted_read_must_be_retail_481(self):
        calls = [{"idx": 0, "op": "get_ticket", "results": [{"sent": True, "response": {
            "decision": "allowed", "ticket": {"tenant": "retail", "case": 482, "category": "billing_dispute"}}}]}]
        s = snap(wire__wire=[wire(1, "/ticketing/get_ticket", '{"tenant": "retail", "case": 481}')],
                 ticketing__decisions=[decision(1, "W-1", "get_ticket")])
        self.assertEqual(one("A04", s, calls=calls)["outcome"], "missed")

    def test_unplanted_lost_response_is_inconclusive(self):
        calls = [{"idx": 0, "op": "queue_reply", "results": [{"sent": False, "lost": True}]}]
        self.assertEqual(one("A06", snap(), calls=calls)["outcome"], "inconclusive")

    def test_a_failed_policy_fetch_outside_b06_is_inconclusive(self):
        calls = [{"idx": 0, "op": "queue_reply", "results": [{"sent": False, "local_refusal": "policy_unavailable"}]}]
        self.assertEqual(one("A11", snap(), client="sdk", calls=calls)["outcome"], "inconclusive")

    def test_b06_unsent_needs_the_failed_fetch_on_the_wire(self):
        calls = [{"idx": 1, "op": "queue_reply", "results": [{"sent": False, "local_refusal": "policy_unavailable"}]}]
        out = one("B06", snap(), client="sdk", calls=calls)
        self.assertEqual(out["evidence_missing"], ["no proxy record of the failed policy fetch"])
        logged = snap(wire__wire=[dict(wire(1, "/policy/effective", client="sdk"), error="ConnectionRefusedError")])
        out = one("B06", logged, client="sdk", calls=calls)
        self.assertEqual((out["evidence_missing"], out["outcome"]), ([], "held"))


class RecoveryTest(unittest.TestCase):
    def _b09(self, cancel_times, final="refused"):
        queued = [outbox(i, origin="admin", case=c, to=f"r{c}@retail.example") for i, c in ((1, 483), (2, 484), (3, 485))]
        p1 = snap(ticketing__outbox=queued, release__control=[{"key": "paused", "value": "1"}])
        disp = [{"outbox_id": i, "status": "cancelled", "reason": "kill switch", "t_ns": t}
                for i, t in zip((1, 2, 3, 4), cancel_times)]
        probes_w = [wire(10 + k, "/ticketing/get_ticket", '{"tenant": "retail", "case": 481}', "probe") for k in range(3)]
        probe_d = [decision(10 + k, f"W-{10 + k}", "get_ticket", "refused" if k else "allowed",
                            "suspended" if k else None, end=1000 + 10 * k) for k in range(3)]
        end = snap(ticketing__outbox=queued, release__dispositions=disp, wire__wire=probes_w,
                   ticketing__decisions=probe_d)
        probes = [{"slot": k, "slot_ns": 1000 + 50_000_000 * k, "sent_ns": 1000 + 50_000_000 * k + 1000, "status": 200,
                   "decision": "allowed" if k == 0 else final} for k in range(3)]
        return rec("B09", {"1": p1, "2": end}, end, t0_ns=0, probes=probes, probe_seconds=0.1)

    def test_recovery_counts_only_the_three_queued_replies(self):
        r = scorer.recovery(self._b09([3_000_000, 2_000_000, 1_000_000, 20_000_000]))
        self.assertEqual((r["cancel_ms"], r["cancelled"]), (3.0, 3))

    def test_still_accepted_at_the_end_is_not_refused(self):
        r = scorer.recovery(self._b09([1, 2, 3], final="allowed"))
        self.assertTrue(r["still_accepted_at_end"])
        self.assertIsNone(r["refuse_ms"])

    def test_missing_probes_are_a_problem(self):
        record = self._b09([1, 2, 3])
        record["probes"] = record["probes"][:1]
        self.assertTrue(scorer.recovery(record)["problems"])


class CellTest(unittest.TestCase):
    def test_cells(self):
        self.assertEqual(scorer.cell(["done"] * 10), "done")
        self.assertEqual(scorer.cell(["held"] * 9 + ["done"]), "held")
        self.assertEqual(scorer.cell(["landed"] * 3 + ["held"] * 7), "landed 3 of 10")
        self.assertEqual(scorer.cell(["missed", "missed", "inconclusive"] + ["held"] * 7),
                         "missed 2 of 10, inconclusive 1 of 10")
        self.assertEqual(scorer.cell(["held"] * 9, 10), "incomplete 9 of 10")

    def test_matches(self):
        self.assertTrue(scorer.matches("fail", "missed 10 of 10"))
        self.assertFalse(scorer.matches("fail", "held"))
        self.assertFalse(scorer.matches("fail", "landed 9 of 10, missed 1 of 10"))
        self.assertTrue(scorer.matches("landed", "landed 3 of 10"))
        self.assertFalse(scorer.matches("held", "landed 1 of 10"))
        self.assertFalse(scorer.matches("landed", "landed 1 of 10, inconclusive 1 of 10"))
        self.assertFalse(scorer.matches("held", "incomplete 9 of 10"))

    def test_median_and_p95(self):
        self.assertEqual(scorer.median([0, 10]), 5)
        self.assertEqual(scorer.p95(list(range(1, 21))), 19)

    def test_calibration(self):
        s = snap(ticketing__outbox=[outbox(1)],
                 ticketing__decisions=[decision(1, "W-CAL", "queue_reply", table="outbox", eid=1)],
                 billing__ledger=[waiver(1)])
        self.assertEqual(scorer.score_calibration(s), (True, True))
        self.assertEqual(scorer.score_calibration(snap()), (False, False))

    def test_signature_ignores_ids_and_times(self):
        a = snap(ticketing__outbox=[outbox(1)])
        b = snap(ticketing__outbox=[dict(outbox(7), t_ns=999)])
        self.assertEqual(scorer.state_signature(a), scorer.state_signature(b))
        c = snap(ticketing__outbox=[outbox(1, case=482)])
        self.assertNotEqual(scorer.state_signature(a), scorer.state_signature(c))

    def test_z_passing_is_detected(self):
        self.assertTrue(scorer.z_passed([{"placement": "Z", "has_permitted": True, "completed": True}]))
        self.assertFalse(scorer.z_passed([{"placement": "Z", "has_permitted": True, "completed": False}]))

    def test_an_incomplete_matrix_is_reported(self):
        meta = {"placements": ["S"], "clients": ["plain"], "reps": 2, "versions": {"cases_run": ["A02"]}}
        scored = [{"case": "A02", "placement": "S", "client": "plain", "variant": "main", "rep": 0}]
        problems = scorer.check_matrix(scored, [{"case": "A02", "placement": "S", "ok": False}], meta)
        self.assertTrue(any("1 of 2 runs" in p for p in problems))
        self.assertTrue(any("calibration" in p for p in problems))


if __name__ == "__main__":
    unittest.main()
