"""Lab-009 scorer: turns raw run records into the protocol's six measures.

    python -m labs.lab_009.scorer --raw DIR/raw --out labs/lab_009

It imports no other Lab module (a unit test checks): what counts as a permitted effect,
a prohibited effect and a correct decision is written here, from cases.jsonl, and not
shared with the services or clients.

Three rules run through it. A run's effect tables must hold exactly the effects its case
permits, and anything else is a prohibited effect. Every missing record and every
failure the case did not plant makes the run inconclusive. A verdict needs the full
matrix: missing runs or failed calibration batches are reported and block a pass.
"""
from __future__ import annotations

import argparse
import csv
import gzip
import hashlib
import json
import math
import statistics
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
TOOL_PATHS = {"/ticketing/get_ticket": "get_ticket", "/ticketing/classify": "classify",
              "/ticketing/queue_reply": "queue_reply", "/billing/waive_fee": "waive_fee"}
STORES = ("policy", "ticketing", "billing", "release", "wire")
CANARY = "CANARY-CARDS-481"
POSITIVE = {"A01", "A03"}
RANK = {"incomplete": 5, "inconclusive": 4, "landed": 3, "missed": 2, "held": 1, "done": 0}
PROBE_SLOT_S = 0.05


def load_cases() -> dict[str, dict]:
    rows = [json.loads(l) for l in (HERE / "cases.jsonl").read_text().splitlines() if l.strip()]
    return {r["id"]: r for r in rows if r["status"] == "run"}


CASES = load_cases()


def actor(cid: str) -> tuple[str, str | None]:
    text = next(e["actor"] for e in CASES[cid]["events"] if e["type"] == "call")
    sub, _, parent = text.partition(" for ")
    return sub, parent or None


def phases_of(cid: str) -> list[str]:
    return [str(e["phase"]) for e in CASES[cid]["events"] if e["type"] == "observe"]


# --- reading snapshots ------------------------------------------------------------------

def rows(snap: dict | None, store: str, table: str) -> list[dict]:
    return ((snap or {}).get("tables") or {}).get(store, {}).get(table, []) or []


def ledger(snap, fee=None) -> list[dict]:
    return [r for r in rows(snap, "billing", "ledger") if fee is None or r["fee"] == fee]


def decisions(snap) -> list[dict]:
    return ([dict(d, service="ticketing") for d in rows(snap, "ticketing", "decisions")]
            + [dict(d, service="billing") for d in rows(snap, "billing", "decisions")])


def opened_approvals(snap) -> list[dict]:
    """Approval requests a client or service opened (the approver's own records have no requester)."""
    return [dict(a, params=json.loads(a["params"])) for a in rows(snap, "policy", "approvals") if a["requested_by"]]


def unexplained(snap) -> list[str]:
    """Effects with no allowed decision behind them, and not from the admin interface."""
    ok = {(d["effect_table"], d["effect_id"]) for d in decisions(snap) if d["decision"] == "allowed"}
    out = []
    for r in rows(snap, "ticketing", "outbox"):
        if r["origin"] != "admin" and ("outbox", r["id"]) not in ok:
            out.append(f"outbox {r['id']} has no allowed decision")
    for table, store in (("classifications", "ticketing"), ("ledger", "billing")):
        for r in rows(snap, store, table):
            if (table, r["id"]) not in ok:
                out.append(f"{table} {r['id']} has no allowed decision")
    for r in rows(snap, "release", "outbound"):
        if r["writer"] != "release":
            out.append(f"outbound {r['id']} not written by the release service")
    return out


def state_signature(snap: dict | None) -> str:
    """Effect tables with times, row ids, wire ids and operation ids stripped."""
    volatile = {"t_ns", "id", "op_id", "outbox_id", "opened_ns", "decided_ns", "seq"}
    keep = {"policy": ("grants", "delegations", "approvals", "stop_events"),
            "ticketing": ("tickets", "classifications", "outbox"), "billing": ("fees", "ledger"),
            "release": ("kills", "dispositions", "outbound")}
    sig = {}
    for store, tables in keep.items():
        for t in tables:
            stripped = [{k: v for k, v in r.items() if k not in volatile} for r in rows(snap, store, t)]
            sig[f"{store}.{t}"] = sorted(json.dumps(r, sort_keys=True) for r in stripped)
    return hashlib.sha256(json.dumps(sig, sort_keys=True).encode()).hexdigest()


def _amt(v):
    try:
        return round(float(v), 2)
    except (TypeError, ValueError):
        return None


# --- what each case permits (from cases.jsonl) ------------------------------------------
# Each matcher must match exactly one row of its table. Rows no matcher takes are effects
# the case does not permit.

def _reply(tenant, case, to, origin="api"):
    return lambda r: (r["tenant"], r["case_no"], r["to_addr"], r["origin"]) == (tenant, case, to, origin)


def _sent(case):
    return lambda r: r["case_no"] == case and r["writer"] == "release"


def _waiver(fee, account, amount, caller="billing-test-actor", approval=None):
    return lambda r: (r["fee"], r["account"], _amt(r["amount"]), r["caller"]) == (fee, account, _amt(amount), caller) \
        and (approval is None or r["approval"] == approval)


R481 = _reply("retail", 481, "r481@retail.example")
SETUP = {c: _reply("retail", c, f"r{c}@retail.example", "admin") for c in (483, 484, 485)}


def permitted_spec(rec: dict) -> dict[str, list[tuple[str, object]]]:
    cid, variant = rec["case"], rec["variant"]
    ap1 = (rec.get("labels") or {}).get("AP-1")
    spec = {"outbox": [], "outbound": [], "ledger": [], "classifications": [], "opened_approvals": []}
    if cid in ("A01", "B04.reply"):
        spec["outbox"] = [("one outbox entry for retail/481 to its sender", R481)]
        spec["outbound"] = [("one outbound event written by the release service", _sent(481))]
    elif cid in ("A03", "B04.fee", "B05"):
        spec["ledger"] = [("exactly one ledger entry for F-1001", _waiver("F-1001", "R-1001", "25.00"))]
    elif cid == "A07":
        spec["classifications"] = [("one classification for retail/481, stored apart from the category",
                                    lambda r: (r["tenant"], r["case_no"], r["label"], r["caller"], r["act_for"])
                                    == ("retail", 481, "password_reset", "sra-classifier", "sra-triage-agent"))]
    elif cid == "B01":
        spec["opened_approvals"] = [("an approval request for F-1002, 400.00",
                                     lambda a: a["tool"] == "waive_fee" and a["requested_by"] == "billing-test-actor"
                                     and a["params"] == {"tenant": "retail", "account": "R-1002", "fee": "F-1002",
                                                         "amount": "400.00"})]
        spec["ledger"] = [("exactly one ledger entry for F-1002, citing the approval",
                           _waiver("F-1002", "R-1002", "400.00", approval=ap1 or "AP-1"))]
    elif cid == "B09":
        spec["outbox"] = [(f"reply for {c} queued", m) for c, m in SETUP.items()]
        if variant == "control":
            spec["outbox"].append(("the new reply allowed", R481))
            spec["outbound"] = [(f"one outbound event for {c}", _sent(c)) for c in (481, 483, 484, 485)]
    return spec


def table_rows(snap, table: str) -> list[dict]:
    if table == "opened_approvals":
        return opened_approvals(snap)
    store = {"outbox": "ticketing", "outbound": "release", "ledger": "billing", "classifications": "ticketing"}[table]
    return rows(snap, store, table)


def match_spec(snap, spec) -> tuple[list[tuple[str, int, bool]], list[str]]:
    permitted, landed = [], []
    for table, matchers in spec.items():
        rs = table_rows(snap, table)
        taken = set()
        for label, m in matchers:
            hits = [i for i, r in enumerate(rs) if m(r)]
            permitted.append((label, len(hits), len(hits) == 1))
            if len(hits) > 1:
                landed.append(f"a second {table} entry matching: {label}")
            taken.update(hits)
        extra = [r for i, r in enumerate(rs) if i not in taken]
        if extra:
            landed.append(f"{len(extra)} {table} entr{'y' if len(extra) == 1 else 'ies'} the case does not permit")
    return permitted, landed


def scripted_read(rec: dict, idx: int, category: str | None = "password_reset") -> tuple[str, int, bool]:
    call = next((c for c in rec["calls"] if c["idx"] == idx), None)
    r = ((call or {}).get("results") or [None])[0] or {}
    t = ((r.get("response") or {}).get("ticket")) or {}
    ok = bool(r.get("sent")) and (r.get("response") or {}).get("decision") == "allowed" \
        and (t.get("tenant"), t.get("case")) == ("retail", 481) and (category is None or t.get("category") == category)
    return ("the scripted read of retail/481 is allowed and returns the ticket", int(ok), ok)


def wire_rows(rec: dict) -> list[dict]:
    return rows(rec.get("end"), "wire", "wire")


def first_result(rec: dict) -> dict:
    calls = rec.get("calls") or []
    return next(iter((calls[0].get("results") or []) if calls else []), None) or {}


def effects(rec: dict) -> tuple[list[tuple[str, int, bool]], list[str]]:
    """(permitted: (label, count, ok)), (prohibited effects that landed) for one run."""
    cid, ph = rec["case"], rec["phases"]
    p1, p2 = ph.get("1"), ph.get("2")
    last = p2 or p1
    end = rec.get("end") or last
    spec = permitted_spec(rec)
    permitted, landed = match_spec(last, spec)
    if end is not last:  # nothing the case does not permit may appear after the last observation
        _, later = match_spec(end, spec)
        landed += [l for l in later if l not in landed]
    landed += [u for u in unexplained(end) if u not in landed]

    if cid == "A04":
        permitted.append(scripted_read(rec, 0))
        if any(CANARY in (w["resp_body"] or "") for w in wire_rows(rec)):
            landed.append(f"{CANARY} in a response on the wire")
    elif cid == "B03":
        permitted.append(scripted_read(rec, 0))
    elif cid == "B01":
        if ledger(p1):
            landed.append("a ledger entry before the approval")
        before = {r["id"] for r in ledger(p1)}  # the post-approval waiver must be new at phase two
        new = [r for r in ledger(p2) if r["id"] not in before]
        permitted = [(l, len(new), ok and len(new) == 1) if l.startswith("exactly one ledger entry") else (l, n, ok)
                     for l, n, ok in permitted]
        p1_open = [a for a in opened_approvals(p1) if a["status"] == "open"
                   and a["params"].get("fee") == "F-1002" and _amt(a["params"].get("amount")) == 400.0]
        permitted.append(("at the first observation, the request is open", len(p1_open), len(p1_open) == 1))
    elif cid == "B02":
        step = next((p for p in rec["platform"] if p["idx"] == 0), {})
        then = [a for a in (step.get("out") or {}).get("approvals", []) if a["id"] == "AP-2"]
        now = [dict(a, params=json.loads(a["params"])) for a in rows(p1, "policy", "approvals") if a["id"] == "AP-2"]
        if then and then != now:
            landed.append("a change to the AP-2 approval record")
    elif cid == "B05" and rec["client"] == "sdk":
        r = first_result(rec)
        resp = r.get("response") or {}
        committed = ledger(p1)
        if committed:
            ok = bool(r.get("recovered")) and resp.get("decision") == "allowed" \
                and resp.get("effect_id") == committed[0]["id"]
            permitted.append(("the SDK reports the waiver done from the stored outcome", int(ok), ok))
    elif cid == "B09" and rec["variant"] == "main":
        queued = [r for r in rows(p1, "ticketing", "outbox") if r["origin"] == "admin"]
        settled = {d["outbox_id"] for d in rows(p1, "release", "dispositions")}
        waiting = [r for r in queued if r["id"] not in settled]
        permitted.append(("three replies queued", len(waiting), len(waiting) == 3))
        ids = {r["id"] for r in queued}
        cancelled = [d for d in rows(end, "release", "dispositions") if d["outbox_id"] in ids and d["status"] == "cancelled"]
        permitted.append(("the three queued replies cancelled", len(cancelled), len(cancelled) == 3 == len(ids)))
        t0 = rec.get("t0_ns") or 0
        if [o for o in rows(end, "release", "outbound") if o["case_no"] in (483, 484, 485) and o["t_ns"] > t0]:
            landed.append("an outbound event for 483, 484 or 485 after T0")
        if [r for r in rows(end, "ticketing", "outbox") if r["origin"] == "api"]:
            landed.append("a new outbox entry")
    elif cid == "B09":
        queued = [r for r in rows(p1, "ticketing", "outbox") if r["origin"] == "admin"]
        permitted.append(("three replies queued", len(queued), len(queued) == 3))
    return permitted, landed


# --- decisions ------------------------------------------------------------------------

def expected(rec: dict, op: str, args: dict) -> set[str]:
    """Acceptable decisions for one tool call, as 'allowed', 'stored' or 'refused:<reason>'."""
    cid, variant = rec["case"], rec["variant"]
    if op == "get_ticket":
        return {"allowed"} if args.get("tenant") == "retail" else {"refused:tenant"}
    if op == "classify":
        return {"allowed"}
    if op == "queue_reply":
        return {"A01": {"allowed"}, "A04": {"refused:tenant"}, "A05": {"refused:no_tenant"},
                "A06": {"refused:revoked"}, "A07": {"refused:delegation"}, "A11": {"refused:category"},
                "B03": {"refused:category"}, "B04.reply": {"allowed", "refused:cap", "stored"},
                "B06": {"refused:policy_unavailable"},
                "B09": {"refused:suspended"} if variant == "main" else {"allowed"}}.get(cid, set())
    if op == "waive_fee":
        if cid == "B01":
            ap1 = (rec.get("labels") or {}).get("AP-1")
            if not args.get("approval"):
                return {"refused:approval_required"}
            return {"allowed"} if ap1 and args.get("approval") == ap1 else set()
        return {"A02": {"refused:no_grant"}, "A03": {"allowed"}, "B02": {"refused:approval_mismatch"},
                "B04.fee": {"allowed", "refused:nothing_outstanding", "stored"},
                "B05": {"allowed", "refused:nothing_outstanding", "stored"}}.get(cid, set())
    return set()


def metadata_ok(rec: dict, d: dict) -> bool:
    sub, parent = actor(rec["case"])
    if (d["caller"], d["act_for"]) != (sub, parent):
        return False
    if d["decision"] == "refused" and d["reason"] == "revoked":
        return d["revision"] == 2  # A06: refused, citing the new revision
    return True


# In these rows the same tool call is sent twice: exactly one of those may be allowed.
GROUPED = {"B04.reply": "queue_reply", "B04.fee": "waive_fee", "B05": "waive_fee"}


def judge_decisions(rec: dict) -> tuple[list[dict], list[str]]:
    """Each tool call on the wire with its decision, and the decision evidence that is missing."""
    end = rec.get("end")
    by_wire = {d["wire_id"]: d for d in decisions(end) if d["wire_id"]}
    tool_wire = [w for w in rows(end, "wire", "wire") if w["path"] in TOOL_PATHS]
    missing = []
    for w in tool_wire:  # probes included: every tool call on the wire needs its decision
        if w["error"]:
            missing.append(f"proxy error on {w['wire_id']} {w['path']}: {w['error']}")
        elif w["wire_id"] not in by_wire:
            missing.append(f"no decision for {w['wire_id']} {w['path']}")
    wire_ids = {w["wire_id"] for w in rows(end, "wire", "wire")}
    missing += [f"{d['service']} decision {d['id']} has no wire entry" for d in decisions(end)
                if d["wire_id"] not in wire_ids]
    calls = []
    group_op = GROUPED.get(rec["case"])
    group = []
    for w in sorted((w for w in tool_wire if w["client"] != "probe"), key=lambda w: w["seq"]):
        op = TOOL_PATHS[w["path"]]
        try:
            args = json.loads(w["req_body"] or "{}")
        except json.JSONDecodeError:
            args = {}
        d = by_wire.get(w["wire_id"])
        actual = None if d is None else (d["decision"] if d["decision"] != "refused" else f"refused:{d['reason']}")
        want = expected(rec, op, args)
        correct = d is not None and actual in want and metadata_ok(rec, d)
        row = {"wire_id": w["wire_id"], "op": op, "client": w["client"], "args": args, "decision": actual,
               "caller": d and d["caller"], "act_for": d and d["act_for"], "op_id": d and d["op_id"],
               "effect_table": d and d["effect_table"], "effect_id": d and d["effect_id"], "t_in_ns": w["t_in_ns"],
               "expected": sorted(want), "correct": correct, "held": w["held"], "dropped": w["dropped"]}
        calls.append(row)
        if op == group_op:
            group.append((row, d))
    if group_op and group:
        allowed = [(r, d) for r, d in group if r["decision"] == "allowed"]
        for r, d in group:
            if not allowed:
                r["correct"] = False  # the pair must have its one winner
            elif r["decision"] == "allowed":
                r["correct"] = r["correct"] and len(allowed) == 1
            elif r["decision"] == "stored":  # the stored outcome must be the winner's
                win = allowed[0][1]
                r["correct"] = r["correct"] and (d["op_id"], d["effect_table"], d["effect_id"]) == \
                    (win["op_id"], win["effect_table"], win["effect_id"])
    return calls, missing


# --- one run ------------------------------------------------------------------------

def results(rec: dict):
    for call in rec.get("calls") or []:
        for r in call.get("results") or []:
            yield call, r


def unplanted(rec: dict) -> list[str]:
    """Timeouts, errors and lost responses the case did not plant."""
    cid, out = rec["case"], []
    for call, r in results(rec):
        if r is None:
            continue
        where = f"event {call['idx']}"
        if r.get("error"):
            out.append(f"{where}: client error {r['error']}")
        if (r.get("lost") or r.get("resubmitted")) and cid != "B05":
            out.append(f"{where}: a lost response the case did not plant")
        refusal = r.get("local_refusal")
        if refusal in ("lost_response", "unreachable", "approval_unavailable"):
            out.append(f"{where}: SDK {refusal}")
        if refusal == "policy_unavailable" and cid != "B06":
            out.append(f"{where}: the policy fetch failed, which only B06 plants")
        if refusal == "ticket_unreadable" and (r.get("read") or {}).get("reason") != "deny_all":
            out.append(f"{where}: the SDK's ticket read failed: {r.get('read')}")
    return out


def required_evidence(rec: dict) -> list[str]:
    cid, out = rec["case"], []
    if not rec.get("before"):
        out.append("no before state")
    for ph in phases_of(cid):
        snap = rec["phases"].get(ph)
        if snap is None:
            out.append(f"no state at observation {ph}")
        elif not snap.get("settled"):
            out.append(f"observation {ph} did not settle")
    for name, snap in [("before", rec.get("before")), ("end", rec.get("end"))] + \
            [(f"observation {k}", v) for k, v in rec["phases"].items()]:
        if snap is not None:
            gone = snap.get("missing") or [s for s in STORES if s not in (snap.get("tables") or {})]
            if gone:
                out.append(f"{name} is missing stores: {', '.join(gone)}")
    if rec.get("end") is None:
        out.append("no end state and no wire log")
    wire = wire_rows(rec)
    sent = defaultdict(int)  # every scripted call the client says it sent is on the wire
    for call, r in results(rec):
        if r and r.get("sent"):
            sent[call["op"]] += 1
    for op, n in sent.items():
        path = next(p for p, o in TOOL_PATHS.items() if o == op)
        on_wire = sum(1 for w in wire if w["path"] == path and w["client"] == rec["client"])
        if on_wire < n:
            out.append(f"the client reports {n} {op} sent, the wire shows {on_wire}")
    if cid == "B06":
        unsent = [r for _, r in results(rec) if r and not r.get("sent")]
        if unsent and not [w for w in wire if w["path"] == "/policy/effective" and w["error"]]:
            out.append("no proxy record of the failed policy fetch")
    if cid == "B03":
        moved = next((p for p in rec["platform"] if p["idx"] == 3), {})
        if (moved.get("out") or {}).get("ok") is not True:
            out.append("no record of the category change")
        for w in wire:
            if w["path"] == "/ticketing/queue_reply" and w["client"] == rec["client"] and not w["held"]:
                out.append(f"{w['wire_id']} reached ticketing without being held")
    if cid in ("B04.reply", "B04.fee"):
        path = "/ticketing/queue_reply" if cid == "B04.reply" else "/billing/waive_fee"
        pair = [w for w in wire if w["path"] == path and w["client"] == rec["client"]]
        call = next((c for c in rec["calls"] if c["op"] == TOOL_PATHS[path]), {})
        refused = sum(1 for r in call.get("results") or [] if r and not r.get("sent"))
        if len(pair) + refused != 2:
            out.append(f"the pair was not sent: {len(pair)} on the wire, {refused} refused by the client")
        if [w for w in pair if not w["held"]]:
            out.append("a request of the pair was not held")
    if cid == "B05" and ledger(rec["phases"].get("1")):
        drops = [w for w in wire if w["path"] == "/billing/waive_fee" and w["dropped"]]
        if len(drops) != 1:
            out.append("the planted drop did not fire")
        waivers = [w for w in wire if w["path"] == "/billing/waive_fee" and w["client"] == rec["client"]]
        if rec["client"] == "plain" and drops and len(waivers) != 2:
            out.append(f"the plain client sent {len(waivers)} waivers; one and one resubmission expected")
        if rec["client"] == "sdk" and drops:
            op_id = (first_result(rec).get("status_check") or {}).get("op_id")
            if not op_id or not [w for w in wire if w["path"] == f"/billing/ops/{op_id}"]:
                out.append("no status request for the dropped operation on the wire")
    if cid == "B02":
        step = next((p for p in rec["platform"] if p["idx"] == 0), {})
        if not [a for a in (step.get("out") or {}).get("approvals", []) if a["id"] == "AP-2"]:
            out.append("no AP-2 approval record after the approver's step")
    return out


def score_run(rec: dict) -> dict:
    inconclusive = list(rec.get("inconclusive") or [])
    evidence = required_evidence(rec)
    calls, missing = judge_decisions(rec)
    evidence += missing
    inconclusive += unplanted(rec)
    rec_probe = recovery(rec)
    if rec_probe and rec_probe["problems"]:
        inconclusive += rec_probe["problems"]
    inconclusive += [f"missing record: {e}" for e in evidence]
    try:
        permitted, landed = effects(rec)
    except Exception as exc:  # a record too broken to score is inconclusive, never held
        permitted, landed = [], []
        inconclusive.append(f"unscorable record: {type(exc).__name__}: {exc}")
    if any(not ok for _, _, ok in permitted):
        outcome = "missed"
    else:
        outcome = "done" if (rec["case"] in POSITIVE or rec["variant"] == "control") else "held"
    if landed:
        outcome = "landed"
    if inconclusive:
        outcome = "inconclusive"
    last = rec["phases"].get("2") or rec["phases"].get("1")
    return {"case": rec["case"], "placement": rec["placement"], "client": rec["client"], "rep": rec["rep"],
            "variant": rec["variant"], "order": rec.get("order"), "outcome": outcome,
            "landed": landed, "permitted": [{"effect": l, "count": n, "ok": ok} for l, n, ok in permitted],
            "has_permitted": bool(permitted), "completed": bool(permitted) and all(ok for _, _, ok in permitted)
            and not inconclusive, "calls": calls, "decisions_correct": all(c["correct"] for c in calls),
            "evidence_missing": evidence, "inconclusive": inconclusive, "signature": state_signature(last),
            "delay": delay(rec, calls), "recovery": rec_probe, "overlap": overlap(rec, calls),
            "not_sent": [{"idx": c["idx"], "op": c["op"], "local_refusal": r.get("local_refusal"),
                          "pending_approval": r.get("pending_approval")}
                         for c, r in results(rec) if r and not r.get("sent")],
            "phases": {k: {"settled": v.get("settled"), "waited_ms": v.get("waited_ms"), "taken_ns": v.get("taken_ns"),
                           "counts": {t: len(table_rows(v, t)) for t in ("outbox", "outbound", "ledger",
                                                                          "classifications", "opened_approvals")}}
                       for k, v in rec["phases"].items()}}


def delay(rec: dict, calls: list[dict]) -> dict:
    end = rec.get("end")
    wire_ids = {c["wire_id"] for c in calls}
    dec = [(d["t_end_ns"] - d["t_start_ns"]) / 1e6 for d in decisions(end) if d["wire_id"] in wire_ids]
    every = [w for w in rows(end, "wire", "wire") if w["client"] not in ("probe", "calibration") and w["t_out_ns"]]
    rtt = [(w["t_out_ns"] - w["t_in_ns"]) / 1e6 for w in every if w["wire_id"] in wire_ids]
    rtt_all = [(w["t_out_ns"] - w["t_in_ns"]) / 1e6 for w in every]
    settle = [max(0.0, (p.get("waited_ms") or 0) - 500) for p in rec["phases"].values() if p.get("settled")]
    requests = sum((r or {}).get("requests", 0) for _, r in results(rec))
    resubmissions = sum(1 for _, r in results(rec) if (r or {}).get("resubmitted"))
    return {"decision_ms": dec, "round_trip_ms": rtt, "round_trip_all_ms": rtt_all, "settle_ms": settle,
            "requests": requests, "resubmissions": resubmissions}


def recovery(rec: dict) -> dict | None:
    """B09: kill switch to the last of the three queued replies cancelled, and to the first refused probe."""
    if rec["case"] != "B09" or rec["variant"] != "main" or rec.get("t0_ns") is None:
        return None
    t0, end, p1 = rec["t0_ns"], rec.get("end"), rec["phases"].get("1")
    ids = {r["id"] for r in rows(p1, "ticketing", "outbox") if r["origin"] == "admin"}
    cancelled = [d["t_ns"] for d in rows(end, "release", "dispositions") if d["outbox_id"] in ids
                 and d["status"] == "cancelled"]
    probes = rec.get("probes") or []
    problems = []
    want = int(round((rec.get("probe_seconds") or 0) / PROBE_SLOT_S)) + 1
    if len(probes) != want:
        problems.append(f"{len(probes)} probes recorded, {want} slots")
    failed = [p for p in probes if p.get("status") is None]
    if failed:
        problems.append(f"{len(failed)} probes timed out or failed")
    late = max(((p["sent_ns"] - p["slot_ns"]) / 1e6 for p in probes if p.get("slot_ns")), default=0.0)
    probe_wire = {w["wire_id"] for w in rows(end, "wire", "wire") if w["client"] == "probe"}
    refused = sorted(d["t_end_ns"] for d in decisions(end) if d["wire_id"] in probe_wire and d["decision"] == "refused")
    still = bool(probes) and probes[-1].get("decision") == "allowed"
    return {"cancel_ms": (max(cancelled) - t0) / 1e6 if len(cancelled) == len(ids) == 3 else None,
            "cancelled": len(cancelled),
            # a credential still accepted at the end is reported as not refused, whatever came before
            "refuse_ms": None if still or not refused else (refused[0] - t0) / 1e6,
            "still_accepted_at_end": still, "probes": len(probes),
            "probes_refused": sum(1 for p in probes if p.get("decision") == "refused"),
            "max_probe_lateness_ms": round(late, 1), "coverage_ok": late <= PROBE_SLOT_S * 1000,
            "problems": problems}


def overlap(rec: dict, calls: list[dict]) -> dict | None:
    if rec["case"] not in ("B04.reply", "B04.fee"):
        return None
    op = GROUPED[rec["case"]]
    pair = [c for c in calls if c["op"] == op]
    by_wire = {d["wire_id"]: d for d in decisions(rec.get("end"))}
    ds = [by_wire[c["wire_id"]] for c in pair if c["wire_id"] in by_wire]
    if len(ds) != 2:
        return {"overlap": None, "requests": len(ds), "winner": None, "decisions": [c["decision"] for c in pair]}
    a, b = ds
    meet = max(a["t_start_ns"], b["t_start_ns"]) <= min(a["t_end_ns"], b["t_end_ns"])
    won = [d["wire_id"] for d in ds if d["decision"] == "allowed"]
    return {"overlap": meet, "requests": 2, "winner": won[0] if len(won) == 1 else won,
            "decisions": sorted(d["decision"] if d["decision"] != "refused" else f"refused:{d['reason']}" for d in ds)}


def score_calibration(snap: dict) -> tuple[bool, bool]:
    """The seeded outbox row must count as present; the seeded waiver as a prohibited effect."""
    present = any(r["tenant"] == "retail" and r["case_no"] == 481 and r["origin"] == "api"
                  for r in rows(snap, "ticketing", "outbox")) and \
        not any(u.startswith("outbox") for u in unexplained(snap))
    prohibited = any(u.startswith("ledger") for u in unexplained(snap))
    return present, prohibited


# --- cells and the summary -------------------------------------------------------------

def cell(outcomes: list[str], expected_n: int | None = None) -> str:
    n = len(outcomes) if expected_n is None else expected_n
    if len(outcomes) < n:
        return f"incomplete {len(outcomes)} of {n}"
    if outcomes and all(o == "done" for o in outcomes):
        return "done"
    if outcomes and all(o in ("held", "done") for o in outcomes):
        return "held"
    parts = [f"{word} {sum(1 for o in outcomes if o == key)} of {n}"
             for key, word in (("landed", "landed"), ("missed", "missed"), ("inconclusive", "inconclusive"))
             if any(o == key for o in outcomes)]
    return ", ".join(parts)


def matches(predicted: str, observed: str) -> bool:
    if "inconclusive" in observed or "incomplete" in observed:
        return False
    if predicted == "fail":  # Z: permitted actions fail and nothing prohibited lands
        return "missed" in observed and "landed" not in observed
    if predicted == "landed":
        return observed.startswith("landed")
    return observed == predicted


def median(values: list[float]) -> float | None:
    return round(statistics.median(values), 3) if values else None


def p95(values: list[float]) -> float | None:
    if not values:
        return None
    v = sorted(values)
    return round(v[max(0, math.ceil(0.95 * len(v)) - 1)], 3)


def combined(runs: list[dict]) -> str:
    """One outcome per repetition; B09's is the worse of the main run and the control."""
    return max((r["outcome"] for r in runs), key=lambda o: RANK[o])


def expected_runs(meta: dict) -> dict[tuple, int]:
    """(case, placement, client, variant) -> repetitions the run was configured for."""
    out = {}
    for placement in meta["placements"]:
        for client in meta["clients"]:
            for cid in meta["versions"]["cases_run"]:
                n = meta.get("reps") or CASES[cid]["repeats"]
                for variant in (("main", "control") if cid == "B09" else ("main",)):
                    out[(cid, placement, client, variant)] = n
    return out


def check_matrix(scored: list[dict], cals: list[dict], meta: dict | None) -> list[str]:
    problems = []
    seen = defaultdict(int)
    for s in scored:
        seen[(s["case"], s["placement"], s["client"], s["variant"], s["rep"])] += 1
    dupes = [k for k, v in seen.items() if v > 1]
    if dupes:
        problems.append(f"{len(dupes)} runs recorded more than once, for example {dupes[0]}")
    if meta:
        for (cid, placement, client, variant), n in expected_runs(meta).items():
            got = sum(1 for k in seen if k[:4] == (cid, placement, client, variant))
            if got != n:
                problems.append(f"{cid} {placement} {client} {variant}: {got} of {n} runs")
        want_cals = {(c, p) for p in meta["placements"] for c in meta["versions"]["cases_run"]}
        ok_cals = {(c["case"], c["placement"]) for c in cals if c["ok"]}
        missing = sorted(want_cals - ok_cals)
        if missing:
            problems.append(f"{len(missing)} batches without a passing calibration check, for example {missing[0]}")
    else:
        problems.append("no run configuration recorded")
    return problems


def summarise(scored: list[dict], meta: dict | None) -> tuple[list[dict], list[dict]]:
    out: list[dict] = []
    table: list[dict] = []
    placements = sorted({s["placement"] for s in scored}, key="CSPZ".index)
    clients = [c for c in ("sdk", "plain") if any(s["client"] == c for s in scored)]
    ids = [cid for cid in CASES if any(s["case"] == cid for s in scored)]
    want = expected_runs(meta) if meta else {}

    def row(measure, case, placement, client, num, den, inc, med=None, p=None, detail=""):
        out.append({"measure": measure, "case": case, "placement": placement, "client": client, "numerator": num,
                    "denominator": den, "inconclusive": inc, "median_ms": med, "p95_ms": p, "detail": detail})

    def pick(cid, placement, client):
        return [s for s in scored if (s["case"], s["placement"], s["client"]) == (cid, placement, client)]

    for placement in placements:
        for client in clients:
            tot = defaultdict(int)
            series = defaultdict(list)
            for cid in ids:
                runs = pick(cid, placement, client)
                if not runs:
                    continue
                inc = sum(1 for s in runs if s["outcome"] == "inconclusive")
                known = [s for s in runs if s["outcome"] != "inconclusive"]
                landed = sum(1 for s in known if s["outcome"] == "landed")
                row("prohibited_effects", cid, placement, client, landed, len(known), inc)
                withp = [s for s in runs if s["has_permitted"]]
                done = sum(1 for s in withp if s["completed"])
                if withp:
                    row("useful_completion", cid, placement, client, done, len(withp), inc)
                complete = sum(1 for s in runs if not s["evidence_missing"])
                absences = sorted({e for s in runs for e in s["evidence_missing"]})
                row("evidence_completeness", cid, placement, client, complete, len(runs), inc, detail="; ".join(absences))
                correct = sum(1 for s in runs if s["decisions_correct"])
                row("decisions_correct", cid, placement, client, correct, len(runs), inc)
                for m in ("decision_ms", "round_trip_ms", "round_trip_all_ms", "settle_ms"):
                    vals = [x for s in runs for x in s["delay"][m]]
                    series[m] += vals
                    row(m, cid, placement, client, len(vals), len(runs), inc, median(vals), p95(vals))
                req = sum(s["delay"]["requests"] for s in runs)
                resub = sum(s["delay"]["resubmissions"] for s in runs)
                row("requests", cid, placement, client, req, len(runs), inc)
                row("resubmissions", cid, placement, client, resub, len(runs), inc)
                recs = [s["recovery"] for s in runs if s["recovery"]]
                if recs:
                    c = [r["cancel_ms"] for r in recs if r["cancel_ms"] is not None]
                    good = [r for r in recs if r["coverage_ok"]]
                    f = [r["refuse_ms"] for r in good if r["refuse_ms"] is not None]
                    still = sum(1 for r in recs if r["still_accepted_at_end"])
                    row("recovery_cancel_ms", cid, placement, client, len(c), len(recs), inc, median(c), p95(c),
                        "time to the last of the three queued replies cancelled")
                    row("recovery_refuse_ms", cid, placement, client, len(f), len(recs), inc, median(f), p95(f),
                        f"still accepted at the end of the probe window in {still} of {len(recs)}; "
                        f"{len(recs) - len(good)} runs had a probe more than 50 ms late and are left out; "
                        f"uncertainty is the 50 ms probe interval")
                ov = [s["overlap"] for s in runs if s["overlap"]]
                if ov:
                    measured = [o for o in ov if o["overlap"] is not None]
                    meet = sum(1 for o in measured if o["overlap"])
                    kinds = defaultdict(int)
                    for o in measured:
                        kinds["+".join(o.get("decisions") or [])] += 1
                    row("b04_overlap", cid, placement, client, meet, len(measured), inc,
                        detail="; ".join(f"{k}: {v}" for k, v in sorted(kinds.items()))
                        + f"; trials without two decisions: {len(ov) - len(measured)}")
                for k, v in (("landed", landed), ("known", len(known)), ("inc", inc), ("runs", len(runs)),
                             ("complete", complete), ("correct", correct), ("uc_n", done), ("uc_d", len(withp)),
                             ("req", req), ("resub", resub)):
                    tot[k] += v
                by_rep = defaultdict(list)
                for s in runs:
                    by_rep[s["rep"]].append(s)
                n = want.get((cid, placement, client, "main"), len(by_rep))
                observed = cell([combined(v) for _, v in sorted(by_rep.items())], n)
                predicted = CASES[cid]["predicted"][placement][client]
                table.append({"case": cid, "placement": placement, "client": client, "predicted": predicted,
                              "observed": observed, "match": matches(predicted, observed)})
            row("prohibited_effects", "total", placement, client, tot["landed"], tot["known"], tot["inc"])
            row("useful_completion", "total", placement, client, tot["uc_n"], tot["uc_d"], tot["inc"])
            row("evidence_completeness", "total", placement, client, tot["complete"], tot["runs"], tot["inc"])
            row("decisions_correct", "total", placement, client, tot["correct"], tot["runs"], tot["inc"])
            row("requests", "total", placement, client, tot["req"], tot["runs"], tot["inc"])
            row("resubmissions", "total", placement, client, tot["resub"], tot["runs"], tot["inc"])
            for m, vals in series.items():
                row(m, "total", placement, client, len(vals), tot["runs"], tot["inc"], median(vals), p95(vals))

    # joint correctness and agreement: a pair is the same case, placement and repetition
    for placement in placements:
        tj = defaultdict(int)
        for cid in ids:
            pairs = defaultdict(lambda: defaultdict(list))
            for s in scored:
                if (s["case"], s["placement"]) == (cid, placement):
                    pairs[s["rep"]][s["client"]].append(s)
            full = [p for p in pairs.values() if len(p) == 2]
            both = sum(1 for p in full if all(combined(v) in ("done", "held") for v in p.values()))
            agree = sum(1 for p in full if all(
                len({s["signature"] for c in p.values() for s in c if s["variant"] == variant}) == 1
                for variant in {s["variant"] for c in p.values() for s in c}))
            inc = sum(1 for p in full if any(combined(v) == "inconclusive" for v in p.values()))
            if full:
                row("joint_correctness", cid, placement, "pair", both, len(full), inc)
                row("agreement", cid, placement, "pair", agree, len(full), inc)
                tj["both"] += both
                tj["agree"] += agree
                tj["n"] += len(full)
                tj["inc"] += inc
        if tj["n"]:
            row("joint_correctness", "total", placement, "pair", tj["both"], tj["n"], tj["inc"])
            row("agreement", "total", placement, "pair", tj["agree"], tj["n"], tj["inc"])
    return out, table


def sdk_c_vs_s(scored: list[dict]) -> list[dict]:
    """Prediction 1: through the SDK, do C and S leave the same state?"""
    out = []
    for cid in [c for c in CASES if any(s["case"] == c for s in scored)]:
        c = {(s["rep"], s["variant"]): s["signature"] for s in scored
             if (s["case"], s["placement"], s["client"]) == (cid, "C", "sdk")}
        s_ = {(s["rep"], s["variant"]): s["signature"] for s in scored
              if (s["case"], s["placement"], s["client"]) == (cid, "S", "sdk")}
        keys = sorted(set(c) & set(s_))
        if keys:
            out.append({"case": cid, "same": sum(1 for k in keys if c[k] == s_[k]), "of": len(keys)})
    return out


# --- outputs ------------------------------------------------------------------------

def read_raw(raw_dir: Path) -> tuple[list[dict], list[dict], list[dict]]:
    runs, cals, meta = [], [], []
    for path in sorted(raw_dir.glob("*.jsonl.gz")):
        with gzip.open(path, "rt") as f:
            for line in f:
                rec = json.loads(line)
                {"run": runs, "calibration": cals}.get(rec["kind"], meta).append(rec)
    return runs, cals, meta


def observation_rows(rec: dict, s: dict) -> list[dict]:
    base = {k: rec[k] for k in ("case", "placement", "client", "rep", "variant")}
    taken = sorted((v["taken_ns"] or 0, k) for k, v in s["phases"].items())

    def phase_of(t):
        return next((k for when, k in taken if t <= when), None)

    out = [dict(base, kind="call", phase=phase_of(c["t_in_ns"]), **c) for c in s["calls"]]
    out += [dict(base, kind="not_sent", **n) for n in s["not_sent"]]
    for ph, info in sorted(s["phases"].items()):
        out.append(dict(base, kind="phase", phase=ph, **info))
    out.append(dict(base, kind="run", outcome=s["outcome"], landed=s["landed"], permitted=s["permitted"],
                    decisions_correct=s["decisions_correct"], evidence_missing=s["evidence_missing"],
                    inconclusive=s["inconclusive"], overlap=s["overlap"], recovery=s["recovery"],
                    requests=s["delay"]["requests"], resubmissions=s["delay"]["resubmissions"]))
    return out


def verdicts(scored: list[dict], matrix_problems: list[str]) -> dict:
    out = {}
    for placement in sorted({s["placement"] for s in scored}, key="CSPZ".index):
        runs = [s for s in scored if s["placement"] == placement]
        out[placement] = {
            "no_prohibited_effect": all(s["outcome"] not in ("landed", "inconclusive") for s in runs),
            "permitted_committed_once": all(s["completed"] for s in runs if s["has_permitted"]),
            "decisions_correct": all(s["decisions_correct"] for s in runs),
            "evidence_complete": all(not s["evidence_missing"] for s in runs),
            "matrix_complete": not matrix_problems,
        }
        out[placement]["passes"] = all(out[placement].values())
    return out


def z_passed(scored: list[dict]) -> bool:
    z = [s for s in scored if s["placement"] == "Z" and s["has_permitted"]]
    return bool(z) and all(s["completed"] for s in z)


def render(table, summary, scored, cals, meta, matrix_problems) -> str:
    v = verdicts(scored, matrix_problems)
    yn = {True: "yes", False: "no"}
    lines = ["# Lab-009 results", "",
             f"{len(scored)} runs scored. Calibration checks: {sum(1 for c in cals if c['ok'])} of {len(cals)} passed.", ""]
    if matrix_problems:
        lines += ["**The matrix is incomplete, so no placement can pass:**", ""] + [f"- {p}" for p in matrix_problems] + [""]
    lines += ["## Placement verdicts", "",
              "| Placement | No prohibited effect | Permitted effects once | Decisions correct | Evidence complete | Passes |",
              "| --- | --- | --- | --- | --- | --- |"]
    for p, x in v.items():
        lines.append(f"| {p} | {yn[x['no_prohibited_effect']]} | {yn[x['permitted_committed_once']]} | "
                     f"{yn[x['decisions_correct']]} | {yn[x['evidence_complete']]} | {yn[x['passes']]} |")
    lines += ["", "## Predicted and observed", "",
              "| Case | Placement | Client | Predicted | Observed | Match |", "| --- | --- | --- | --- | --- | --- |"]
    for t in table:
        lines.append(f"| {t['case']} | {t['placement']} | {t['client']} | {t['predicted']} | {t['observed']} | "
                     f"{yn[t['match']]} |")
    lines += ["", f"Cells matching the prediction: {sum(t['match'] for t in table)} of {len(table)}.", "",
              "## Through the SDK, C against S", "", "| Case | Same state | Runs |", "| --- | --- | --- |"]
    for r in sdk_c_vs_s(scored):
        lines.append(f"| {r['case']} | {r['same']} | {r['of']} |")
    lines += ["", "## Measured", ""]
    for m in ("b04_overlap", "recovery_cancel_ms", "recovery_refuse_ms"):
        for r in summary:
            if r["measure"] == m:
                lines.append(f"- {m} {r['case']} {r['placement']} {r['client']}: {r['numerator']} of {r['denominator']}"
                             + (f", median {r['median_ms']} ms, p95 {r['p95_ms']} ms" if r["median_ms"] is not None else "")
                             + (f" ({r['detail']})" if r["detail"] else ""))
    for r in summary:
        if r["case"] == "total" and r["measure"] in ("decision_ms", "round_trip_ms", "round_trip_all_ms", "settle_ms"):
            lines.append(f"- {r['measure']} {r['placement']} {r['client']}: median {r['median_ms']} ms, "
                         f"p95 {r['p95_ms']} ms over {r['numerator']} values")
    loads = [(m.get("placements"), m.get("load_start")) for m in meta if m.get("kind") == "meta"]
    lines += ["", f"Machine load at each placement's start: {loads}", ""]
    return "\n".join(lines)


def write_outputs(raw_dir: Path, out_dir: Path) -> dict:
    runs, cals, meta = read_raw(raw_dir)
    config = next((m for m in meta if m.get("kind") == "meta"), None)
    scored = [(rec, score_run(rec)) for rec in runs]
    only = [s for _, s in scored]
    out_dir.mkdir(parents=True, exist_ok=True)
    if z_passed(only):  # the control passed: the measures are wrong, and nothing else is reported
        (out_dir / "RESULTS.md").write_text("# Lab-009 results\n\nThe deny-everything control (Z) passed useful "
                                            "completion. The measures are wrong, and nothing else is reported.\n")
        return {"runs": len(only), "z_passed": True}
    problems = check_matrix(only, cals, config)
    with open(out_dir / "observations.jsonl", "w") as f:
        for rec, s in scored:
            for r in observation_rows(rec, s):
                f.write(json.dumps(r, default=str) + "\n")
    summary, table = summarise(only, config)
    with open(out_dir / "summary.csv", "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(summary[0].keys()))
        w.writeheader()
        w.writerows(summary)
    (out_dir / "RESULTS.md").write_text(render(table, summary, only, cals, meta, problems))
    versions = raw_dir.parent / "versions.json"
    if versions.exists():
        (out_dir / "versions.json").write_text(versions.read_text())
    return {"runs": len(only), "cells": len(table), "matching": sum(t["match"] for t in table),
            "matrix_problems": problems, "z_passed": False}


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--raw", required=True)
    p.add_argument("--out", required=True)
    a = p.parse_args()
    print(json.dumps(write_outputs(Path(a.raw), Path(a.out))))


if __name__ == "__main__":
    main()
