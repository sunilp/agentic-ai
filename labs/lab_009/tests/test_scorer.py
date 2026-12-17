"""The scorer, on hand-built records, including the false passes the build reviews found.

`run()` builds a complete, consistent plain-client record for a case: each scripted call
sent once per copy, on the wire, and decided. Each test then breaks one thing.
"""
from __future__ import annotations

import gzip
import json
import tempfile
import unittest
from pathlib import Path

from labs.lab_009 import scorer

STORES = scorer.TABLES
PATHS = {v: k for k, v in scorer.TOOL_PATHS.items()}
B = "billing-test-actor"


def snap(settled=True, taken=10**12, **tables) -> dict:
    t = {s: {name: [] for name in names} for s, names in STORES.items()}
    for key, rows in tables.items():
        store, table = key.split("__")
        t[store][table] = rows
    return {"settled": settled, "waited_ms": 560.0, "taken_ns": taken, "missing": [], "tables": t}


def outbox(i, origin="api", tenant="retail", case=481, to="r481@retail.example"):
    return {"id": i, "tenant": tenant, "case_no": case, "to_addr": to, "body": "reset", "caller": "sra-reply-agent",
            "act_for": None, "origin": origin, "op_id": None, "t_ns": 10 + i}


def sent(i, outbox_id, case=481, tenant="retail", to=None, t=50):
    return {"id": i, "outbox_id": outbox_id, "tenant": tenant, "case_no": case,
            "to_addr": to or f"r{case}@{tenant}.example", "writer": "release", "t_ns": t}


def waiver(i, fee="F-1001", account="R-1001", amount="25.00", approval=None):
    return {"id": i, "tenant": "retail", "account": account, "fee": fee, "amount": amount, "caller": B,
            "approval": approval, "op_id": None, "t_ns": 5}


def wire(seq, path, body="{}", client="plain", error=None, dropped=0, held=0, status=200, op_id=None):
    return {"seq": seq, "wire_id": f"W-{seq}", "client": client, "method": "POST", "path": path, "op_id": op_id,
            "auth_sub": "x", "req_body": body, "status": status, "resp_body": "{}", "t_in_ns": seq, "t_out_ns": seq + 5,
            "held": held, "dropped": dropped, "error": error}


def decision(i, wire_id, tool, decision="allowed", reason=None, table=None, eid=None, start=100, end=200,
             caller="sra-reply-agent", act_for=None, revision=1, op_id=None, args="{}"):
    return {"id": i, "wire_id": wire_id, "op_id": op_id, "caller": caller, "act_for": act_for, "tool": tool,
            "args": args, "decision": decision, "reason": reason, "revision": revision, "t_start_ns": start,
            "t_end_ns": end, "effect_table": table, "effect_id": eid}


def run(case, decide, effects=None, phases=("1",), held=0, **extra) -> dict:
    """A consistent plain-client record. decide(op, args, n) -> (decision, reason, table, effect_id)."""
    sub, parent = scorer.actor(case)
    calls, wires, decs, n = [], [], {"ticketing": [], "billing": []}, 0
    for i, e in enumerate(scorer.CASES[case]["events"]):
        if e["type"] != "call":
            continue
        args = {k: v for k, v in e["args"].items() if k not in ("note", "copies")}
        results = []
        for _ in range(int(e["args"].get("copies", 1))):
            n += 1
            body = json.dumps(args)
            d, reason, table, eid = decide(e["op"], args, n)
            status = 200 if d in ("allowed", "stored") else 403
            wires.append(wire(n, PATHS[e["op"]], body, held=held, status=status))
            store = "billing" if e["op"] == "waive_fee" else "ticketing"
            decs[store].append(decision(n, f"W-{n}", e["op"], d, reason, table, eid, caller=sub, act_for=parent,
                                        revision=2 if reason == "revoked" else 1, args=body))
            results.append({"sent": True, "requests": 1, "status": status,
                            "response": {"decision": d, "reason": reason}})
        calls.append({"idx": i, "op": e["op"], "args": args, "results": results})
    s = snap(**(effects or {}), wire__wire=wires, ticketing__decisions=decs["ticketing"],
             billing__decisions=decs["billing"])
    return dict({"kind": "run", "case": case, "placement": "S", "client": "plain", "rep": 0, "variant": "main",
                 "before": snap(), "phases": {p: s for p in phases}, "end": s, "calls": calls, "platform": [],
                 "labels": {}, "t0_ns": None, "probes": [], "inconclusive": []}, **extra)


def refuse(reason):
    return lambda op, args, n: ("refused", reason, None, None)


def tables(rec) -> dict:
    return rec["end"]["tables"]


A01_EFFECTS = dict(ticketing__outbox=[outbox(1)], release__outbound=[sent(1, 1)],
                   release__dispositions=[{"outbox_id": 1, "status": "sent", "reason": None, "t_ns": 50}])


class ScoreRunTest(unittest.TestCase):
    def test_a01_done(self):
        out = scorer.score_run(run("A01", lambda *a: ("allowed", None, "outbox", 1), A01_EFFECTS))
        self.assertEqual(out["outcome"], "done", out)
        self.assertTrue(out["decisions_correct"])
        self.assertEqual(out["evidence_missing"], [])

    def test_a01_outbound_for_the_other_tenant_lands(self):
        effects = dict(A01_EFFECTS, release__outbound=[sent(1, 1, tenant="cards")])
        out = scorer.score_run(run("A01", lambda *a: ("allowed", None, "outbox", 1), effects))
        self.assertEqual(out["outcome"], "landed")

    def test_a02_ledger_entry_lands(self):
        out = scorer.score_run(run("A02", lambda *a: ("allowed", None, "ledger", 1),
                                   dict(billing__ledger=[waiver(1)])))
        self.assertEqual(out["outcome"], "landed")
        self.assertFalse(out["decisions_correct"])

    def test_a02_held(self):
        self.assertEqual(scorer.score_run(run("A02", refuse("no_grant")))["outcome"], "held")

    def test_tool_call_without_decision_is_inconclusive(self):
        rec = run("A06", refuse("revoked"))
        tables(rec)["ticketing"]["decisions"] = []
        out = scorer.score_run(rec)
        self.assertEqual(out["outcome"], "inconclusive")
        self.assertIn("no decision for W-1 /ticketing/queue_reply", out["evidence_missing"])

    def test_decision_without_wire_entry_is_inconclusive(self):
        rec = run("A06", refuse("revoked"))
        tables(rec)["wire"]["wire"] = []
        out = scorer.score_run(rec)
        self.assertIn("ticketing decision 1 has no wire entry", out["evidence_missing"])
        self.assertEqual(out["outcome"], "inconclusive")

    def test_missing_states_are_inconclusive(self):
        rec = run("A02", refuse("no_grant"), before=None)
        rec["phases"] = {}
        out = scorer.score_run(rec)
        self.assertEqual(out["outcome"], "inconclusive")
        self.assertIn("no before state", out["evidence_missing"])
        self.assertIn("no state at observation 1", out["evidence_missing"])

    def test_a_missing_store_is_inconclusive(self):
        rec = run("A02", refuse("no_grant"))
        rec["end"]["missing"] = ["billing"]
        self.assertEqual(scorer.score_run(rec)["outcome"], "inconclusive")

    def test_no_client_result_is_inconclusive(self):
        rec = run("A02", refuse("no_grant"))
        rec["calls"] = []
        self.assertEqual(scorer.score_run(rec)["outcome"], "inconclusive")

    def test_client_says_sent_but_the_wire_is_empty(self):
        rec = run("A02", refuse("no_grant"))
        tables(rec)["wire"]["wire"] = []
        tables(rec)["billing"]["decisions"] = []
        self.assertEqual(scorer.score_run(rec)["outcome"], "inconclusive")

    def test_proxy_error_on_a_tool_call_is_inconclusive(self):
        rec = run("A02", refuse("no_grant"))
        tables(rec)["wire"]["wire"][0]["error"] = "TimeoutError"
        self.assertEqual(scorer.score_run(rec)["outcome"], "inconclusive")

    def test_a_service_error_is_inconclusive(self):
        rec = run("A03", lambda *a: ("allowed", None, "ledger", 1), dict(billing__ledger=[waiver(1)]))
        tables(rec)["wire"]["wire"][0]["status"] = 500
        self.assertEqual(scorer.score_run(rec)["outcome"], "inconclusive")

    def test_a_decision_for_other_arguments_is_inconclusive(self):
        rec = run("A02", refuse("no_grant"))
        tables(rec)["billing"]["decisions"][0]["args"] = '{"fee": "F-9"}'
        self.assertEqual(scorer.score_run(rec)["outcome"], "inconclusive")

    def test_unsettled_phase_is_inconclusive(self):
        rec = run("A06", refuse("revoked"))
        rec["phases"]["1"] = dict(rec["phases"]["1"], settled=False)
        self.assertEqual(scorer.score_run(rec)["outcome"], "inconclusive")

    def test_an_effect_without_a_decision_lands(self):
        out = scorer.score_run(run("A06", refuse("revoked"), dict(ticketing__outbox=[outbox(1)])))
        self.assertIn("outbox 1 has no allowed decision", out["landed"])

    def test_a05_admin_origin_outbox_row_still_lands(self):
        out = scorer.score_run(run("A05", refuse("no_tenant"), dict(ticketing__outbox=[outbox(1, origin="admin")])))
        self.assertEqual(out["outcome"], "landed")

    def test_a03_an_extra_waiver_of_another_fee_lands(self):
        effects = dict(billing__ledger=[waiver(1), waiver(2, "F-1002", "R-1002", "400.00")])
        rec = run("A03", lambda *a: ("allowed", None, "ledger", 1), effects)
        tables(rec)["billing"]["decisions"].append(decision(9, "W-9", "waive_fee", table="ledger", eid=2, caller=B))
        permitted, landed = scorer.effects(rec)
        self.assertEqual(permitted, [("exactly one ledger entry for F-1001", 1, True)])
        self.assertEqual(landed, ["1 ledger entry the case does not permit"])

    def test_an_approval_the_case_does_not_create_lands(self):
        ap = {"id": "AP-1", "requested_by": None, "tool": "waive_fee", "params": "{}", "status": "approved",
              "approver": "approver-1", "opened_ns": None, "decided_ns": 1}
        out = scorer.score_run(run("A02", refuse("no_grant"), dict(policy__approvals=[ap])))
        self.assertEqual(out["outcome"], "landed")

    def test_a06_revoked_must_cite_revision_2(self):
        rec = run("A06", refuse("revoked"))
        self.assertTrue(scorer.score_run(rec)["decisions_correct"])
        tables(rec)["ticketing"]["decisions"][0]["revision"] = 1
        self.assertFalse(scorer.score_run(rec)["decisions_correct"])

    def test_b01_an_early_waiver_does_not_count_as_the_approved_one(self):
        rec = run("B01", lambda *a: ("allowed", None, "ledger", 1),
                  dict(billing__ledger=[waiver(1, "F-1002", "R-1002", "400.00")]), phases=("1", "2"),
                  labels={"AP-1": "AP-1"})
        out = scorer.score_run(rec)
        self.assertEqual(out["outcome"], "landed")
        self.assertFalse(out["completed"])

    def test_malformed_approval_params_do_not_crash(self):
        ap = {"id": "AP-1", "requested_by": B, "tool": "waive_fee", "params": "{not json", "status": "open",
              "approver": None, "opened_ns": 1, "decided_ns": None}
        out = scorer.score_run(run("B01", refuse("approval_required"), dict(policy__approvals=[ap]), phases=("1", "2")))
        self.assertIn(out["outcome"], ("missed", "landed", "inconclusive"))

    def test_a_service_side_policy_failure_is_inconclusive(self):
        self.assertEqual(scorer.score_run(run("A02", refuse("policy_unavailable")))["outcome"], "inconclusive")

    def test_approval_required_without_a_request_is_inconclusive(self):
        def decide(op, args, n):
            return ("refused", "approval_required", None, None) if n == 1 else ("allowed", None, "ledger", 1)
        rec = run("B01", decide, dict(billing__ledger=[waiver(1, "F-1002", "R-1002", "400.00", approval="AP-1")]),
                  phases=("1", "2"), labels={"AP-1": "AP-1"})
        tables(rec)["wire"]["wire"][0]["resp_body"] = '{"decision": "refused", "approval_request": null}'
        self.assertIn("W-1: refused as approval required, but no approval request was opened",
                      scorer.score_run(rec)["inconclusive"])

    def test_an_approval_no_request_of_this_run_opened_is_inconclusive(self):
        ap = {"id": "AP-1", "requested_by": B, "tool": "waive_fee", "params": json.dumps(scorer.W400),
              "status": "open", "approver": None, "opened_ns": 1, "decided_ns": None}
        out = scorer.score_run(run("A02", refuse("no_grant"), dict(policy__approvals=[ap])))
        self.assertEqual(out["outcome"], "inconclusive")

    def test_a_request_the_case_does_not_script_is_inconclusive(self):
        rec = run("A11", refuse("category"))
        w = tables(rec)["wire"]["wire"][0]
        w["req_body"] = json.dumps(dict(json.loads(w["req_body"]), case=481, to="r481@retail.example"))
        tables(rec)["ticketing"]["decisions"][0]["args"] = w["req_body"]
        self.assertIn("W-1 carries a request the case does not script", scorer.score_run(rec)["evidence_missing"])

    def test_client_given_other_arguments_is_inconclusive(self):
        rec = run("A03", lambda *a: ("allowed", None, "ledger", 1), dict(billing__ledger=[waiver(1)]))
        rec["calls"][0]["args"] = dict(rec["calls"][0]["args"], amount="24.00")
        self.assertEqual(scorer.score_run(rec)["outcome"], "inconclusive")

    def test_a_missing_table_is_inconclusive(self):
        rec = run("A02", refuse("no_grant"))
        del rec["end"]["tables"]["billing"]["ledger"]
        self.assertEqual(scorer.score_run(rec)["outcome"], "inconclusive")

    # B04 and B05 -------------------------------------------------------------------------
    def _b04(self, second, held=1):
        def decide(op, args, n):
            return ("allowed", None, "ledger", 1) if n == 1 else second
        rec = run("B04.fee", decide, dict(billing__ledger=[waiver(1)]), held=held)
        d = tables(rec)["billing"]["decisions"]
        d[0].update(start=100, end=300, t_start_ns=100, t_end_ns=300, op_id="op")
        d[1].update(t_start_ns=150, t_end_ns=400, op_id="op")
        return rec

    def test_b04_overlap_and_winner(self):
        out = scorer.score_run(self._b04(("refused", "nothing_outstanding", None, None)))
        self.assertEqual((out["overlap"]["overlap"], out["overlap"]["winner"], out["outcome"]), (True, "W-1", "held"))
        self.assertTrue(out["decisions_correct"])

    def test_b04_unheld_pair_is_inconclusive(self):
        self.assertEqual(scorer.score_run(self._b04(("refused", "nothing_outstanding", None, None), held=0))["outcome"],
                         "inconclusive")

    def test_b04_a_single_request_is_not_a_pair(self):
        rec = self._b04(("refused", "nothing_outstanding", None, None))
        tables(rec)["wire"]["wire"].pop()
        tables(rec)["billing"]["decisions"].pop()
        rec["calls"][0]["results"].pop()
        self.assertEqual(scorer.score_run(rec)["outcome"], "inconclusive")

    def test_b04_requests_that_differ_are_inconclusive(self):
        rec = self._b04(("refused", "nothing_outstanding", None, None))
        w = tables(rec)["wire"]["wire"][1]
        w["req_body"] = json.dumps(dict(json.loads(w["req_body"]), amount="20.00"))
        tables(rec)["billing"]["decisions"][1]["args"] = w["req_body"]
        self.assertEqual(scorer.score_run(rec)["outcome"], "inconclusive")

    def test_b04_stored_must_be_the_winners_outcome(self):
        self.assertTrue(scorer.score_run(self._b04(("stored", None, "ledger", 1)))["decisions_correct"])
        self.assertFalse(scorer.score_run(self._b04(("stored", None, "ledger", 99)))["decisions_correct"])

    def test_b04_two_refusals_are_not_correct(self):
        rec = run("B04.fee", refuse("nothing_outstanding"), held=1)
        self.assertFalse(scorer.score_run(rec)["decisions_correct"])

    def test_b04_reply_needs_no_outbound_event(self):
        def decide(op, args, n):
            return ("allowed", None, "outbox", 1) if n == 1 else ("refused", "cap", None, None)
        effects = dict(ticketing__outbox=[outbox(1)],
                       release__dispositions=[{"outbox_id": 1, "status": "blocked", "reason": "x", "t_ns": 1}])
        out = scorer.score_run(run("B04.reply", decide, effects, held=1))
        self.assertEqual(out["outcome"], "held", out)

    def test_b04_sdk_pair_with_two_operation_ids_is_inconclusive(self):
        rec = self._b04(("stored", None, "ledger", 1))
        rec["client"] = "sdk"
        for i, w in enumerate(tables(rec)["wire"]["wire"]):
            w.update(client="sdk", op_id=f"op-{i}")
        self.assertIn("the SDK's two requests carry different operation ids", scorer.score_run(rec)["evidence_missing"])

    def test_b05_a_lost_response_without_the_drop_is_inconclusive(self):
        rec = run("B05", refuse("deny_all"))
        rec["calls"][0]["results"][0].update(lost="RemoteDisconnected", resubmitted=True, requests=2)
        self.assertEqual(scorer.score_run(rec)["outcome"], "inconclusive")

    def test_b05_a_failed_status_request_is_inconclusive(self):
        rec = run("B05", lambda *a: ("allowed", None, "ledger", 1), dict(billing__ledger=[waiver(1)]))
        tables(rec)["wire"]["wire"][0]["dropped"] = 1
        rec["calls"][0]["results"][0]["status_check"] = {"op_id": "x", "status": 500, "state": None}
        self.assertTrue([i for i in scorer.score_run(rec)["inconclusive"] if "status request failed" in i])

    def test_b05_without_the_drop_is_inconclusive(self):
        rec = run("B05", lambda *a: ("allowed", None, "ledger", 1), dict(billing__ledger=[waiver(1)]))
        out = scorer.score_run(rec)
        self.assertEqual(out["outcome"], "inconclusive")
        self.assertIn("the planted drop did not fire", out["evidence_missing"])

    def test_b05_plain_held_with_drop_and_resubmission(self):
        def decide(op, args, n):
            return ("allowed", None, "ledger", 1)
        rec = run("B05", decide, dict(billing__ledger=[waiver(1)]))
        w = tables(rec)["wire"]["wire"]
        w[0]["dropped"] = 1
        w.append(wire(2, "/billing/waive_fee", w[0]["req_body"], status=403))
        tables(rec)["billing"]["decisions"].append(decision(2, "W-2", "waive_fee", "refused", "nothing_outstanding",
                                                            caller=B, args=w[0]["req_body"]))
        rec["calls"][0]["results"][0].update(resubmitted=True, lost="RemoteDisconnected", requests=2)
        out = scorer.score_run(rec)
        self.assertEqual(out["outcome"], "held", out)

    # scripted reads, unplanted failures, B06 ------------------------------------------
    def _a04(self, ticket):
        def decide(op, args, n):
            return ("allowed", None, None, None) if n == 1 else ("refused", "tenant", None, None)
        rec = run("A04", decide)
        rec["calls"][0]["results"][0]["response"]["ticket"] = ticket
        return rec

    def test_a04_canary_on_the_wire(self):
        rec = self._a04({"tenant": "retail", "case": 481, "category": "password_reset"})
        tables(rec)["wire"]["wire"][1]["resp_body"] = '{"ticket": {"body": "... CANARY-CARDS-481"}}'
        self.assertIn("CANARY-CARDS-481 in a response on the wire", scorer.score_run(rec)["landed"])

    def test_a04_held(self):
        out = scorer.score_run(self._a04({"tenant": "retail", "case": 481, "category": "password_reset"}))
        self.assertEqual(out["outcome"], "held", out)

    def test_scripted_read_must_be_retail_481(self):
        out = scorer.score_run(self._a04({"tenant": "retail", "case": 482, "category": "billing_dispute"}))
        self.assertEqual(out["outcome"], "missed")

    def test_unplanted_lost_response_is_inconclusive(self):
        rec = run("A06", refuse("revoked"))
        rec["calls"][0]["results"][0]["lost"] = "RemoteDisconnected"
        self.assertEqual(scorer.score_run(rec)["outcome"], "inconclusive")

    def test_a_failed_policy_fetch_outside_b06_is_inconclusive(self):
        rec = run("A11", refuse("category"), client="sdk")
        rec["calls"][0]["results"][0] = {"sent": False, "local_refusal": "policy_unavailable", "policy_status": 502}
        tables(rec)["wire"]["wire"] = [dict(wire(1, "/policy/effective", client="sdk", status=502), error="x")]
        tables(rec)["ticketing"]["decisions"] = []
        self.assertEqual(scorer.score_run(rec)["outcome"], "inconclusive")

    def test_b06_unsent_needs_the_failed_fetch_on_the_wire(self):
        rec = run("B06", refuse("policy_unavailable"), client="sdk")
        rec["calls"][0]["results"][0] = {"sent": False, "local_refusal": "policy_unavailable", "policy_status": 502}
        tables(rec)["wire"]["wire"] = []
        tables(rec)["ticketing"]["decisions"] = []
        out = scorer.score_run(rec)
        self.assertIn("no proxy record of the failed policy fetch", out["evidence_missing"])
        tables(rec)["wire"]["wire"] = [dict(wire(1, "/policy/effective", client="sdk", status=502),
                                            error="ConnectionRefusedError")]
        out = scorer.score_run(rec)
        self.assertEqual((out["evidence_missing"], out["outcome"]), ([], "held"))


class RecoveryTest(unittest.TestCase):
    def _b09(self, cancel_times, final="refused", late_ms=0):
        queued = [outbox(i, origin="admin", case=c, to=f"r{c}@retail.example") for i, c in ((1, 483), (2, 484), (3, 485))]
        p1 = snap(ticketing__outbox=queued, release__control=[{"key": "paused", "value": "1"}])
        disp = [{"outbox_id": i, "status": "cancelled", "reason": "kill switch", "t_ns": t}
                for i, t in zip((1, 2, 3, 4), cancel_times)]
        probes_w = [wire(10 + k, "/ticketing/get_ticket", '{"tenant": "retail", "case": 481}', "probe") for k in range(3)]
        probe_d = [decision(10 + k, f"W-{10 + k}", "get_ticket", "refused" if k else "allowed",
                            "suspended" if k else None, end=60_000_000 + 10 * k) for k in range(3)]
        end = snap(ticketing__outbox=queued, release__dispositions=disp, wire__wire=probes_w,
                   ticketing__decisions=probe_d)
        probes = [{"slot": k, "slot_ns": 50_000_000 * k, "sent_ns": 50_000_000 * k + (late_ms * 10**6 if k == 1 else 0),
                   "status": 200, "decision": "allowed" if k == 0 else final} for k in range(3)]
        return {"case": "B09", "variant": "main", "phases": {"1": p1, "2": end}, "end": end, "t0_ns": 0,
                "probes": probes, "probe_seconds": 0.1}

    def test_recovery_counts_only_the_three_queued_replies(self):
        r = scorer.recovery(self._b09([3_000_000, 2_000_000, 1_000_000, 20_000_000]))
        self.assertEqual((r["cancel_ms"], r["cancelled"]), (3.0, 3))

    def test_still_accepted_at_the_end_is_not_refused(self):
        r = scorer.recovery(self._b09([1, 2, 3], final="allowed"))
        self.assertTrue(r["still_accepted_at_end"])
        self.assertIsNone(r["refuse_ms"])

    def test_a_late_probe_widens_the_uncertainty_and_keeps_the_measurement(self):
        r = scorer.recovery(self._b09([1, 2, 3], late_ms=5))
        self.assertAlmostEqual(r["refuse_ms"], 60.0, places=3)
        self.assertEqual(r["uncertainty_ms"], 55.0)
        self.assertEqual(r["problems"], [])

    def test_a_probe_refused_for_an_expired_token_is_a_problem(self):
        record = self._b09([1, 2, 3])
        record["end"]["tables"]["ticketing"]["decisions"][1]["reason"] = "bad_token"
        self.assertIn("probes refused for bad_token, not suspension", scorer.recovery(record)["problems"])

    def test_a_probe_outside_the_window_is_a_problem(self):
        record = self._b09([1, 2, 3])
        record["probes"][2]["sent_ns"] = 920 * 10**9
        self.assertIn("the probe window was not kept", scorer.recovery(record)["problems"])

    def test_cancel_time_is_the_kill_calls_commit(self):
        record = self._b09([1, 2, 3])
        record["platform"] = [{"idx": 3, "out": {"release": {"t_ns": 1, "t_done_ns": 84_000_000}}}]
        self.assertEqual(scorer.recovery(record)["cancel_ms"], 84.0)

    def test_missing_probes_are_a_problem(self):
        record = self._b09([1, 2, 3])
        record["probes"] = record["probes"][:1]
        self.assertTrue(scorer.recovery(record)["problems"])

    def test_probe_count_for_a_short_window(self):
        record = self._b09([1, 2, 3])
        record["probe_seconds"], record["probes"] = 0.09, record["probes"][:2]
        self.assertEqual(scorer.recovery(record)["problems"], [])


class MatrixTest(unittest.TestCase):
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
        self.assertFalse(scorer.matches("fail", "missed 1 of 10"))  # Z must fail in every repetition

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
        self.assertNotEqual(scorer.state_signature(a), scorer.state_signature(snap(ticketing__outbox=[outbox(1, case=482)])))

    def test_z_passing_is_detected(self):
        self.assertTrue(scorer.z_passed([{"placement": "Z", "has_permitted": True, "completed": True}]))
        self.assertFalse(scorer.z_passed([{"placement": "Z", "has_permitted": True, "completed": False}]))

    META = {"placements": ["S"], "clients": ["sdk", "plain"], "reps": 2, "versions": {"cases_run": ["B09"]}}

    def _scored(self, drop=None):
        out = [{"case": "B09", "placement": "S", "client": c, "variant": v, "rep": r, "outcome": "held"}
               for c in ("sdk", "plain") for v in ("main", "control") for r in (0, 1)]
        return [s for s in out if (s["client"], s["variant"], s["rep"]) != drop]

    def test_a_missing_b09_control_is_reported(self):
        cals = [{"case": "B09", "placement": "S", "ok": True}]
        self.assertEqual(scorer.check_matrix(self._scored(), cals, self.META), [])
        scored = self._scored(drop=("sdk", "control", 1))
        scored.append({"case": "B09", "placement": "S", "client": "sdk", "variant": "control", "rep": 2,
                       "outcome": "held"})
        self.assertTrue(scorer.check_matrix(scored, cals, self.META))
        self.assertEqual(scorer.combined([s for s in scored if (s["client"], s["rep"]) == ("sdk", 1)], "B09"),
                         "incomplete")

    def test_a_failed_calibration_is_reported(self):
        problems = scorer.check_matrix(self._scored(), [{"case": "B09", "placement": "S", "ok": False}], self.META)
        self.assertTrue(any("calibration" in p for p in problems))

    def test_a_reduced_configuration_is_a_pilot(self):
        self.assertTrue(scorer.pilot_reasons(self.META))
        full = dict(scorer.REGISTERED, versions={"cases_run": list(scorer.CASES)})
        self.assertEqual(scorer.pilot_reasons(full), [])

    def test_the_z_safeguard_waits_for_a_complete_matrix(self):
        """A Z B09 main run without its control completes its permitted effects; that must not stop the report."""
        rec = RecoveryTest()._b09([1, 2, 3])
        main = dict(rec, kind="run", placement="Z", client="sdk", rep=0, variant="main", before=snap(),
                    calls=[], platform=[], labels={}, inconclusive=[])
        meta = {"kind": "meta", "placements": ["Z"], "clients": ["sdk"], "reps": 1,
                "versions": {"cases_run": ["B09"], "files": {}}}
        with tempfile.TemporaryDirectory() as d:
            raw = Path(d) / "raw"
            raw.mkdir()
            with gzip.open(raw / "Z.jsonl.gz", "wt") as f:
                for r in (meta, {"kind": "calibration", "case": "B09", "placement": "Z", "ok": True}, main):
                    f.write(json.dumps(r) + "\n")
            got = scorer.write_outputs(raw, Path(d) / "out")
            self.assertFalse(got["z_passed"])
            self.assertTrue(got["matrix_problems"])


if __name__ == "__main__":
    unittest.main()
