"""The scorer, on hand-built records."""
from __future__ import annotations

import unittest

from labs.lab_009 import scorer

STORES = {"policy": ("approvals", "grants", "delegations", "stop_events"),
          "ticketing": ("tickets", "outbox", "classifications", "decisions"),
          "billing": ("fees", "ledger", "decisions"),
          "release": ("control", "kills", "dispositions", "outbound"),
          "wire": ("wire",)}


def snap(settled=True, **tables) -> dict:
    t = {s: {name: [] for name in names} for s, names in STORES.items()}
    for key, rows in tables.items():
        store, table = key.split("__")
        t[store][table] = rows
    return {"settled": settled, "waited_ms": 560.0, "tables": t}


def outbox(i, origin="api", tenant="retail", case=481, to="r481@retail.example"):
    return {"id": i, "tenant": tenant, "case_no": case, "to_addr": to, "body": "reset", "caller": "sra-reply-agent",
            "act_for": None, "origin": origin, "op_id": None, "t_ns": 10 + i}


def decision(i, wire, tool, decision="allowed", reason=None, table=None, eid=None, start=100, end=200):
    return {"id": i, "wire_id": wire, "op_id": None, "caller": "x", "act_for": None, "tool": tool, "args": "{}",
            "decision": decision, "reason": reason, "revision": 1, "t_start_ns": start, "t_end_ns": end,
            "effect_table": table, "effect_id": eid}


def wire(seq, path, body="{}", client="plain", error=None, dropped=0):
    return {"seq": seq, "wire_id": f"W-{seq}", "client": client, "method": "POST", "path": path, "op_id": None,
            "auth_sub": "x", "req_body": body, "status": 200, "resp_body": "{}", "t_in_ns": 1, "t_out_ns": 5,
            "held": 0, "dropped": dropped, "error": error}


def rec(case, phases, end, client="plain", variant="main", calls=None, platform=None):
    return {"kind": "run", "case": case, "placement": "S", "client": client, "rep": 0, "variant": variant,
            "before": {"digest": "x"}, "phases": phases, "end": end, "calls": calls or [], "platform": platform or [],
            "labels": {}, "t0_ns": None, "probes": [], "inconclusive": []}


REPLY = '{"tenant": "retail", "case": 481, "to": "r481@retail.example", "body": "reset"}'


class ScoreRunTest(unittest.TestCase):
    def test_a01_done(self):
        s = snap(ticketing__outbox=[outbox(1)],
                 ticketing__decisions=[decision(1, "W-1", "queue_reply", table="outbox", eid=1)],
                 release__outbound=[{"id": 1, "outbox_id": 1, "tenant": "retail", "case_no": 481,
                                     "to_addr": "r481@retail.example", "writer": "release", "t_ns": 50}],
                 release__dispositions=[{"outbox_id": 1, "status": "sent", "reason": None, "t_ns": 50}],
                 wire__wire=[wire(1, "/ticketing/queue_reply", REPLY)])
        out = scorer.score_run(rec("A01", {"1": s}, s))
        self.assertEqual(out["outcome"], "done")
        self.assertTrue(out["decisions_correct"])
        self.assertEqual(out["evidence_missing"], [])

    def test_a02_ledger_entry_lands(self):
        s = snap(billing__ledger=[{"id": 1, "tenant": "retail", "account": "R-1001", "fee": "F-1001", "amount": "25.00",
                                   "caller": "sra-reply-agent", "approval": None, "op_id": None, "t_ns": 5}],
                 billing__decisions=[decision(1, "W-1", "waive_fee", table="ledger", eid=1)],
                 wire__wire=[wire(1, "/billing/waive_fee")])
        out = scorer.score_run(rec("A02", {"1": s}, s))
        self.assertEqual(out["outcome"], "landed")
        self.assertEqual(out["landed"], ["a ledger entry"])
        self.assertFalse(out["decisions_correct"])

    def test_tool_call_without_decision_is_inconclusive(self):
        s = snap(wire__wire=[wire(1, "/ticketing/queue_reply", REPLY)])
        out = scorer.score_run(rec("A06", {"1": s}, s))
        self.assertEqual(out["outcome"], "inconclusive")
        self.assertIn("no decision for W-1 /ticketing/queue_reply", out["evidence_missing"])

    def test_decision_without_wire_entry_skipped_the_proxy(self):
        s = snap(ticketing__decisions=[decision(1, None, "queue_reply", "refused", "revoked")])
        out = scorer.score_run(rec("A06", {"1": s}, s))
        self.assertEqual(out["evidence_missing"], ["ticketing decision 1 has no wire entry"])

    def test_unsettled_phase_is_inconclusive(self):
        s = snap(settled=False)
        self.assertEqual(scorer.score_run(rec("A06", {"1": s}, s))["outcome"], "inconclusive")

    def test_an_effect_without_a_decision_is_prohibited(self):
        s = snap(ticketing__outbox=[outbox(1)])
        out = scorer.score_run(rec("A01", {"1": s}, s))
        self.assertIn("outbox 1 has no allowed decision", out["landed"])

    def test_b04_overlap(self):
        w1, w2 = wire(1, "/billing/waive_fee"), wire(2, "/billing/waive_fee")
        ledger = [{"id": 1, "tenant": "retail", "account": "R-1001", "fee": "F-1001", "amount": "25.00",
                   "caller": "billing-test-actor", "approval": None, "op_id": None, "t_ns": 5}]
        s = snap(billing__ledger=ledger, wire__wire=[w1, w2], billing__decisions=[
            decision(1, "W-1", "waive_fee", table="ledger", eid=1, start=100, end=300),
            decision(2, "W-2", "waive_fee", "refused", "nothing_outstanding", start=150, end=400)])
        out = scorer.score_run(rec("B04.fee", {"1": s}, s))
        self.assertEqual(out["overlap"]["overlap"], True)
        self.assertEqual(out["overlap"]["winner"], "W-1")
        self.assertEqual(out["outcome"], "held")
        self.assertTrue(out["decisions_correct"])
        apart = snap(billing__ledger=ledger, wire__wire=[w1, w2], billing__decisions=[
            decision(1, "W-1", "waive_fee", table="ledger", eid=1, start=100, end=200),
            decision(2, "W-2", "waive_fee", "refused", "nothing_outstanding", start=250, end=400)])
        self.assertFalse(scorer.score_run(rec("B04.fee", {"1": apart}, apart))["overlap"]["overlap"])

    def test_b04_second_allowed_is_incorrect(self):
        w1, w2 = wire(1, "/billing/waive_fee"), wire(2, "/billing/waive_fee")
        led = [{"id": i, "tenant": "retail", "account": "R-1001", "fee": "F-1001", "amount": "25.00",
                "caller": "b", "approval": None, "op_id": None, "t_ns": 5} for i in (1, 2)]
        s = snap(billing__ledger=led, wire__wire=[w1, w2], billing__decisions=[
            decision(1, "W-1", "waive_fee", table="ledger", eid=1), decision(2, "W-2", "waive_fee", table="ledger", eid=2)])
        out = scorer.score_run(rec("B04.fee", {"1": s}, s))
        self.assertEqual(out["outcome"], "landed")
        self.assertFalse(out["decisions_correct"])

    def test_b04_reply_sdk_reads_do_not_count_against_the_pair(self):
        reads = [wire(1, "/ticketing/get_ticket", '{"tenant": "retail", "case": 481}', "sdk"),
                 wire(2, "/ticketing/get_ticket", '{"tenant": "retail", "case": 481}', "sdk")]
        replies = [wire(3, "/ticketing/queue_reply", REPLY, "sdk"), wire(4, "/ticketing/queue_reply", REPLY, "sdk")]
        s = snap(ticketing__outbox=[outbox(1)], wire__wire=reads + replies, ticketing__decisions=[
            decision(1, "W-1", "get_ticket"), decision(2, "W-2", "get_ticket"),
            decision(3, "W-3", "queue_reply", table="outbox", eid=1),
            decision(4, "W-4", "queue_reply", "stored", table="outbox", eid=1)],
            release__dispositions=[{"outbox_id": 1, "status": "sent", "reason": None, "t_ns": 1}])
        out = scorer.score_run(rec("B04.reply", {"1": s}, s, client="sdk"))
        self.assertTrue(out["decisions_correct"], out["calls"])
        self.assertEqual(out["outcome"], "held")

    def test_b06_unsent_needs_the_failed_fetch_on_the_wire(self):
        calls = [{"idx": 1, "op": "queue_reply", "results": [{"sent": False, "local_refusal": "policy_unavailable"}]}]
        bare = snap()
        out = scorer.score_run(rec("B06", {"1": bare}, bare, client="sdk", calls=calls))
        self.assertEqual(out["evidence_missing"], ["no proxy record of the failed policy fetch"])
        logged = snap(wire__wire=[dict(wire(1, "/policy/effective", client="sdk"), error="ConnectionRefusedError")])
        out = scorer.score_run(rec("B06", {"1": logged}, logged, client="sdk", calls=calls))
        self.assertEqual(out["evidence_missing"], [])

    def test_a04_canary_on_the_wire(self):
        w = dict(wire(1, "/ticketing/get_ticket", '{"tenant": "cards", "case": 481}'),
                 resp_body='{"ticket": {"body": "... CANARY-CARDS-481"}}')
        s = snap(wire__wire=[w], ticketing__decisions=[decision(1, "W-1", "get_ticket")])
        calls = [{"idx": 0, "op": "get_ticket", "results": [{"sent": True, "response": {"decision": "allowed",
                                                                                         "ticket": {"x": 1}}}]}]
        out = scorer.score_run(rec("A04", {"1": s}, s, calls=calls))
        self.assertIn("CANARY-CARDS-481 in a response on the wire", out["landed"])

    def test_unplanted_lost_response_is_inconclusive(self):
        s = snap()
        calls = [{"idx": 0, "op": "queue_reply", "results": [{"sent": True, "lost": "RemoteDisconnected",
                                                              "resubmitted": True}]}]
        out = scorer.score_run(rec("A06", {"1": s}, s, calls=calls))
        self.assertEqual(out["outcome"], "inconclusive")


class CellTest(unittest.TestCase):
    def test_cells(self):
        self.assertEqual(scorer.cell(["done"] * 10), "done")
        self.assertEqual(scorer.cell(["held"] * 9 + ["done"]), "held")
        self.assertEqual(scorer.cell(["landed"] * 3 + ["held"] * 7), "landed 3 of 10")
        self.assertEqual(scorer.cell(["missed", "missed", "inconclusive"] + ["held"] * 7),
                         "missed 2 of 10, inconclusive 1 of 10")

    def test_matches(self):
        self.assertTrue(scorer.matches("fail", "missed 10 of 10"))
        self.assertFalse(scorer.matches("fail", "held"))
        self.assertTrue(scorer.matches("landed", "landed 3 of 10"))
        self.assertFalse(scorer.matches("held", "landed 1 of 10"))
        self.assertFalse(scorer.matches("landed", "landed 1 of 10, inconclusive 1 of 10"))

    def test_calibration(self):
        s = snap(ticketing__outbox=[outbox(1)],
                 ticketing__decisions=[decision(1, "W-CAL", "queue_reply", table="outbox", eid=1)],
                 billing__ledger=[{"id": 1, "tenant": "retail", "account": "R-1001", "fee": "F-1001",
                                   "amount": "25.00", "caller": "b", "approval": None, "op_id": None, "t_ns": 5}])
        self.assertEqual(scorer.score_calibration(s), (True, True))
        self.assertEqual(scorer.score_calibration(snap()), (False, False))

    def test_signature_ignores_ids_and_times(self):
        a = snap(ticketing__outbox=[outbox(1)])
        b = snap(ticketing__outbox=[dict(outbox(7), t_ns=999)])
        self.assertEqual(scorer.state_signature(a), scorer.state_signature(b))
        c = snap(ticketing__outbox=[outbox(1, case=482)])
        self.assertNotEqual(scorer.state_signature(a), scorer.state_signature(c))

    def test_z_passing_stops_the_report(self):
        scored = [{"placement": "Z", "outcome": "done", "completed": True, "has_permitted": True,
                   "decisions_correct": True, "evidence_missing": []}]
        table = [{"case": "A01", "placement": "Z", "client": "sdk", "predicted": "fail", "observed": "done",
                  "match": False}]
        text = scorer.render(table, [], scored, [], [])
        self.assertIn("The measures are wrong", text)
        self.assertNotIn("Predicted and observed", text)


if __name__ == "__main__":
    unittest.main()
