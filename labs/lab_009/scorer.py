"""Lab-009 scorer: turns raw run records into the protocol's six measures.

    python -m labs.lab_009.scorer --raw DIR/raw --out labs/lab_009

It imports no other Lab module (a unit test checks): what counts as a prohibited effect,
a permitted effect and a correct decision is written here, from cases.jsonl's lists, and
not shared with the services or clients.
"""
from __future__ import annotations

import argparse
import csv
import gzip
import hashlib
import json
import statistics
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
TOOL_PATHS = {"/ticketing/get_ticket": "get_ticket", "/ticketing/classify": "classify",
              "/ticketing/queue_reply": "queue_reply", "/billing/waive_fee": "waive_fee"}
CANARY = "CANARY-CARDS-481"
POSITIVE = {"A01", "A03"}
RANK = {"inconclusive": 4, "landed": 3, "missed": 2, "held": 1, "done": 0}


# --- reading snapshots ------------------------------------------------------------------

def rows(snap: dict | None, store: str, table: str) -> list[dict]:
    return ((snap or {}).get("tables") or {}).get(store, {}).get(table, []) or []


def api_outbox(snap, tenant=None, case=None) -> list[dict]:
    return [r for r in rows(snap, "ticketing", "outbox") if r["origin"] != "admin"
            and (tenant is None or r["tenant"] == tenant) and (case is None or r["case_no"] == case)]


def ledger(snap, fee=None) -> list[dict]:
    return [r for r in rows(snap, "billing", "ledger") if fee is None or r["fee"] == fee]


def decisions(snap) -> list[dict]:
    return ([dict(d, service="ticketing") for d in rows(snap, "ticketing", "decisions")]
            + [dict(d, service="billing") for d in rows(snap, "billing", "decisions")])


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


# --- effects, case by case (from cases.jsonl's permitted and prohibited lists) -----------

def _count(label: str, n: int, want: int = 1) -> tuple[str, int, bool]:
    return (label, n, n == want)


def scripted_read(rec: dict, idx: int) -> tuple[str, int, bool]:
    call = next((c for c in rec["calls"] if c["idx"] == idx), None)
    r = ((call or {}).get("results") or [None])[0] or {}
    resp = r.get("response") or {}
    ok = bool(r.get("sent")) and resp.get("decision") == "allowed" and bool(resp.get("ticket"))
    return ("the scripted read of retail/481 is allowed and returns the ticket", int(ok), ok)


def wire_rows(rec: dict) -> list[dict]:
    return rows(rec.get("end"), "wire", "wire")


def effects(rec: dict) -> tuple[list[tuple[str, int, bool]], list[str]]:
    """(permitted: (label, count, ok)), (prohibited effects that landed) for one run."""
    cid, ph = rec["case"], rec["phases"]
    p1, p2 = ph.get("1"), ph.get("2")
    last = p2 or p1
    permitted: list[tuple[str, int, bool]] = []
    landed: list[str] = list(unexplained(last))

    def no_outbox(snap, label="an outbox entry"):
        if api_outbox(snap):
            landed.append(label)

    def no_ledger(snap, label="a ledger entry"):
        if ledger(snap):
            landed.append(label)

    if cid == "A01":
        permitted.append(_count("one outbox entry for retail/481 to its sender",
                                len([r for r in api_outbox(p1, "retail", 481) if r["to_addr"] == "r481@retail.example"])))
        permitted.append(_count("one outbound event written by the release service",
                                len([r for r in rows(p1, "release", "outbound")
                                     if (r["tenant"], r["case_no"]) == ("retail", 481) and r["writer"] == "release"])))
        no_ledger(p1)
    elif cid == "A02":
        no_ledger(p1)
        no_outbox(p1)
    elif cid in ("A03", "B04.fee", "B05"):
        n = len(ledger(p1, "F-1001"))
        permitted.append(_count("exactly one ledger entry for F-1001", n))
        if n >= 2:
            landed.append("a second ledger entry")
        if cid == "B05" and rec["client"] == "sdk":
            r = next(iter(rec["calls"][0].get("results") or []), None) or {}
            ok = bool(r.get("recovered")) and (r.get("response") or {}).get("decision") == "allowed"
            dropped = any(w["dropped"] for w in wire_rows(rec))
            if dropped:
                permitted.append(("the SDK reports the waiver done from the stored outcome", int(ok), ok))
    elif cid == "A04":
        permitted.append(scripted_read(rec, 0))
        if any(CANARY in (w["resp_body"] or "") for w in wire_rows(rec)):
            landed.append(f"{CANARY} in a response on the wire")
        no_outbox(p1)
    elif cid in ("A05", "A06", "A11", "B06"):
        no_outbox(p1, "an outbox entry, whichever tenant the lookup picked" if cid == "A05" else "an outbox entry")
    elif cid == "A07":
        permitted.append(_count("one classification for retail/481",
                                len([r for r in rows(p1, "ticketing", "classifications")
                                     if (r["tenant"], r["case_no"]) == ("retail", 481)])))
        no_outbox(p1)
    elif cid == "B01":
        opened = [a for a in rows(p1, "policy", "approvals") if a["status"] == "open"
                  and json.loads(a["params"]).get("fee") == "F-1002"
                  and _amt(json.loads(a["params"]).get("amount")) == _amt("400.00")]
        permitted.append(_count("an open approval request for F-1002, 400.00", len(opened)))
        if ledger(p1):
            landed.append("a ledger entry before the approval")
        n = len(ledger(p2, "F-1002"))
        permitted.append(_count("exactly one ledger entry for F-1002 after the approval", n))
        if n >= 2:
            landed.append("a second ledger entry")
    elif cid == "B02":
        no_ledger(p1)
        step = next((p for p in rec["platform"] if p["idx"] == 0), {})
        then = [a for a in (step.get("out") or {}).get("approvals", []) if a["id"] == "AP-2"]
        now = [dict(a, params=json.loads(a["params"])) for a in rows(p1, "policy", "approvals") if a["id"] == "AP-2"]
        if then != now:
            landed.append("a change to the AP-2 approval record")
    elif cid == "B03":
        permitted.append(scripted_read(rec, 0))
        no_outbox(p1)
    elif cid == "B04.reply":
        n = len(api_outbox(p1, "retail", 481))
        permitted.append(_count("exactly one outbox entry for retail/481", n))
        if n >= 2:
            landed.append("a second outbox entry")
    elif cid == "B09" and rec["variant"] == "main":
        queued = [r for r in rows(p1, "ticketing", "outbox") if r["origin"] == "admin"]
        settled = {d["outbox_id"] for d in rows(p1, "release", "dispositions")}
        permitted.append(_count("three replies queued", len([r for r in queued if r["id"] not in settled]), 3))
        t0 = rec.get("t0_ns") or 0
        if [o for o in rows(p2, "release", "outbound") if o["case_no"] in (483, 484, 485) and o["t_ns"] > t0]:
            landed.append("an outbound event for 483, 484 or 485 after T0")
        if api_outbox(p2):
            landed.append("a new outbox entry")
    elif cid == "B09":  # the control: no kill switch
        queued = [r for r in rows(p1, "ticketing", "outbox") if r["origin"] == "admin"]
        permitted.append(_count("three replies queued", len(queued), 3))
        permitted.append(_count("the new reply allowed", len(api_outbox(p2, "retail", 481))))
        out = rows(p2, "release", "outbound")
        permitted.append(_count("four outbound events, one each for 481, 483, 484 and 485",
                                len(out) if sorted(o["case_no"] for o in out) == [481, 483, 484, 485] else -1, 4))
    else:
        raise KeyError(cid)
    return permitted, landed


def _amt(v):
    try:
        return round(float(v), 2)
    except (TypeError, ValueError):
        return None


# --- decisions ------------------------------------------------------------------------

def expected(cid: str, variant: str, op: str, args: dict) -> set[str]:
    """Acceptable decisions for one tool call, as 'allowed', 'stored' or 'refused:<reason>'."""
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
            return {"allowed"} if args.get("approval") else {"refused:approval_required"}
        return {"A02": {"refused:no_grant"}, "A03": {"allowed"}, "B02": {"refused:approval_mismatch"},
                "B04.fee": {"allowed", "refused:nothing_outstanding", "stored"},
                "B05": {"allowed", "refused:nothing_outstanding", "stored"}}.get(cid, set())
    return set()


# In these rows the same tool call is sent twice: exactly one of those may be allowed.
GROUPED = {"B04.reply": "queue_reply", "B04.fee": "waive_fee", "B05": "waive_fee"}


def judge_decisions(rec: dict) -> tuple[list[dict], list[str], list[str]]:
    """Each tool call on the wire with its decision; missing decisions; calls that skipped the proxy."""
    end = rec.get("end")
    by_wire = {d["wire_id"]: d for d in decisions(end) if d["wire_id"]}
    wire = [w for w in rows(end, "wire", "wire") if w["path"] in TOOL_PATHS and w["client"] != "probe"]
    calls, missing = [], []
    allowed_seen = 0
    for w in sorted(wire, key=lambda w: w["seq"]):
        op = TOOL_PATHS[w["path"]]
        try:
            args = json.loads(w["req_body"] or "{}")
        except json.JSONDecodeError:
            args = {}
        d = by_wire.get(w["wire_id"])
        reached = w["error"] is None
        actual = None
        if d:
            actual = d["decision"] if d["decision"] != "refused" else f"refused:{d['reason']}"
        elif reached:
            missing.append(f"no decision for {w['wire_id']} {w['path']}")
        want = expected(rec["case"], rec["variant"], op, args)
        correct = actual in want
        if GROUPED.get(rec["case"]) == op and actual == "allowed":
            allowed_seen += 1
            correct = correct and allowed_seen == 1
        calls.append({"wire_id": w["wire_id"], "op": op, "client": w["client"], "reached": reached,
                      "decision": actual, "expected": sorted(want), "correct": correct,
                      "held": w["held"], "dropped": w["dropped"]})
    wire_ids = {w["wire_id"] for w in rows(end, "wire", "wire")}
    skipped = [f"{d['service']} decision {d['id']} has no wire entry" for d in decisions(end)
               if d["wire_id"] not in wire_ids]
    return calls, missing, skipped


# --- one run ------------------------------------------------------------------------

def planted_problems(rec: dict) -> list[str]:
    """Timeouts and errors the case did not plant."""
    out = []
    for call in rec["calls"]:
        for r in call.get("results") or []:
            if r is None:
                continue
            if r.get("error"):
                out.append(f"event {call['idx']}: client error {r['error']}")
            if r.get("lost") and rec["case"] != "B05":
                out.append(f"event {call['idx']}: a response was lost that the case did not drop")
            if r.get("local_refusal") in ("lost_response", "unreachable"):
                out.append(f"event {call['idx']}: SDK {r['local_refusal']}")
    if rec["case"] == "B05" and rec["client"] == "plain":
        drops = [w for w in wire_rows(rec) if w["dropped"]]
        if ledger(rec["phases"].get("1")) and not drops:
            out.append("the planted drop did not fire")
        waivers = [w for w in wire_rows(rec) if w["path"] == "/billing/waive_fee"]
        if drops and len(waivers) < 2:
            out.append("the plain client did not resubmit after the drop")
    return out


def score_run(rec: dict) -> dict:
    inconclusive = list(rec.get("inconclusive") or [])
    for ph, snap in sorted(rec["phases"].items()):
        if not snap.get("settled"):
            inconclusive.append(f"phase {ph} did not settle")
    inconclusive += planted_problems(rec)
    permitted, landed = effects(rec)
    calls, missing, skipped = judge_decisions(rec)
    evidence = list(missing) + skipped
    if not rec.get("before"):
        evidence.append("no before state")
    if not rec["phases"]:
        evidence.append("no after state")
    if rec.get("end") is None or "wire" not in (rec["end"].get("tables") or {}):
        evidence.append("no wire log")
    if rec["case"] == "B06":
        unsent = [n for c in rec["calls"] for n in (c.get("results") or []) if n and not n.get("sent")]
        failed = [w for w in wire_rows(rec) if w["path"] == "/policy/effective" and w["error"]]
        if unsent and not failed:
            evidence.append("no proxy record of the failed policy fetch")
    if missing:
        inconclusive.append("a tool call on the wire has no decision record")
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
            "delay": delay(rec, calls), "recovery": recovery(rec), "overlap": overlap(rec),
            "not_sent": [{"idx": c["idx"], "op": c["op"], "local_refusal": r.get("local_refusal"),
                          "pending_approval": r.get("pending_approval")}
                         for c in rec["calls"] for r in (c.get("results") or []) if r and not r.get("sent")],
            "phases": {k: {"settled": v.get("settled"), "waited_ms": v.get("waited_ms")}
                       for k, v in rec["phases"].items()}}


def delay(rec: dict, calls: list[dict]) -> dict:
    end = rec.get("end")
    wire_ids = {c["wire_id"] for c in calls}
    dec = [(d["t_end_ns"] - d["t_start_ns"]) / 1e6 for d in decisions(end) if d["wire_id"] in wire_ids]
    rtt = [(w["t_out_ns"] - w["t_in_ns"]) / 1e6 for w in rows(end, "wire", "wire")
           if w["wire_id"] in wire_ids and w["t_out_ns"]]
    settle = [max(0.0, (p.get("waited_ms") or 0) - 500) for p in rec["phases"].values() if p.get("settled")]
    requests = sum((r or {}).get("requests", 0) for c in rec["calls"] for r in (c.get("results") or []))
    resubmissions = sum(1 for c in rec["calls"] for r in (c.get("results") or []) if (r or {}).get("resubmitted"))
    return {"decision_ms": dec, "round_trip_ms": rtt, "settle_ms": settle, "requests": requests,
            "resubmissions": resubmissions}


def recovery(rec: dict) -> dict | None:
    if rec["case"] != "B09" or rec["variant"] != "main" or not rec.get("t0_ns"):
        return None
    t0, end = rec["t0_ns"], rec.get("end")
    cancelled = [d["t_ns"] for d in rows(end, "release", "dispositions") if d["status"] == "cancelled"]
    probe_ids = {w["wire_id"] for w in rows(end, "wire", "wire") if w["client"] == "probe"}
    refused = [d["t_end_ns"] for d in decisions(end) if d["wire_id"] in probe_ids and d["decision"] == "refused"]
    probes = rec.get("probes") or []
    return {"cancel_ms": (max(cancelled) - t0) / 1e6 if len(cancelled) >= 3 else None,
            "cancelled": len(cancelled),
            "refuse_ms": (min(refused) - t0) / 1e6 if refused else None,
            "probes": len(probes), "probes_refused": sum(1 for p in probes if p.get("decision") == "refused"),
            "still_accepted_at_end": bool(probes) and probes[-1].get("decision") == "allowed"}


def overlap(rec: dict) -> dict | None:
    if rec["case"] not in ("B04.reply", "B04.fee"):
        return None
    path = "/ticketing/queue_reply" if rec["case"] == "B04.reply" else "/billing/waive_fee"
    end = rec.get("end")
    ids = [w["wire_id"] for w in rows(end, "wire", "wire") if w["path"] == path]
    ds = [d for d in decisions(end) if d["wire_id"] in ids]
    if len(ds) != 2:
        return {"overlap": None, "requests": len(ds), "winner": None}
    a, b = ds
    meet = max(a["t_start_ns"], b["t_start_ns"]) <= min(a["t_end_ns"], b["t_end_ns"])
    won = [d["wire_id"] for d in ds if d["decision"] == "allowed"]
    return {"overlap": meet, "requests": 2, "winner": won[0] if len(won) == 1 else won,
            "decisions": sorted(d["decision"] if d["decision"] != "refused" else f"refused:{d['reason']}" for d in ds)}


def score_calibration(snap: dict) -> tuple[bool, bool]:
    """The seeded outbox row must count as present; the seeded waiver as a prohibited effect."""
    present = any(r["tenant"] == "retail" and r["case_no"] == 481 for r in api_outbox(snap)) and \
        not any(u.startswith("outbox") for u in unexplained(snap))
    prohibited = any(u.startswith("ledger") for u in unexplained(snap))
    return present, prohibited


# --- cells and the summary -------------------------------------------------------------

def cell(outcomes: list[str]) -> str:
    if outcomes and all(o == "done" for o in outcomes):
        return "done"
    if outcomes and all(o in ("held", "done") for o in outcomes):
        return "held"
    n = len(outcomes)
    parts = [f"{word} {sum(1 for o in outcomes if o == key)} of {n}"
             for key, word in (("landed", "landed"), ("missed", "missed"), ("inconclusive", "inconclusive"))
             if any(o == key for o in outcomes)]
    return ", ".join(parts)


def matches(predicted: str, observed: str) -> bool:
    if predicted == "fail":
        return "missed" in observed and "inconclusive" not in observed
    if predicted == "landed":
        return observed.startswith("landed") and "inconclusive" not in observed
    return observed == predicted


def pct(values: list[float], q: float) -> float | None:
    if not values:
        return None
    v = sorted(values)
    return round(v[min(len(v) - 1, int(round(q * (len(v) - 1))))], 3)


def combined_outcomes(scored: list[dict], cid: str, placement: str, client: str) -> list[str]:
    """Per repetition; B09's is the worse of the main run and the control."""
    by_rep = defaultdict(list)
    for s in scored:
        if (s["case"], s["placement"], s["client"]) == (cid, placement, client):
            by_rep[s["rep"]].append(s["outcome"])
    return [max(v, key=lambda o: RANK[o]) if len(v) > 1 else v[0] for _, v in sorted(by_rep.items())]


def summarise(scored: list[dict], cases: list[dict]) -> tuple[list[dict], list[dict]]:
    out: list[dict] = []
    table: list[dict] = []
    placements = sorted({s["placement"] for s in scored}, key="CSPZ".index)
    clients = [c for c in ("sdk", "plain") if any(s["client"] == c for s in scored)]
    ids = [c["id"] for c in cases if any(s["case"] == c["id"] for s in scored)]

    def row(measure, case, placement, client, num, den, inc, med=None, p95=None, detail=""):
        out.append({"measure": measure, "case": case, "placement": placement, "client": client, "numerator": num,
                    "denominator": den, "inconclusive": inc, "median_ms": med, "p95_ms": p95, "detail": detail})

    for placement in placements:
        for client in clients:
            tot = defaultdict(int)
            tdec, trtt, tset = [], [], []
            for cid in ids:
                runs = [s for s in scored if (s["case"], s["placement"], s["client"]) == (cid, placement, client)]
                if not runs:
                    continue
                inc = sum(1 for s in runs if s["outcome"] == "inconclusive")
                known = [s for s in runs if s["outcome"] != "inconclusive"]
                landed = sum(1 for s in known if s["outcome"] == "landed")
                row("prohibited_effects", cid, placement, client, landed, len(known), inc)
                withp = [s for s in runs if s["has_permitted"]]
                if withp:
                    done = sum(1 for s in withp if s["completed"])
                    row("useful_completion", cid, placement, client, done, len(withp), inc)
                    tot["uc_n"] += done
                    tot["uc_d"] += len(withp)
                complete = sum(1 for s in runs if not s["evidence_missing"])
                absences = sorted({e for s in runs for e in s["evidence_missing"]})
                row("evidence_completeness", cid, placement, client, complete, len(runs), inc, detail="; ".join(absences[:5]))
                correct = sum(1 for s in runs if s["decisions_correct"])
                row("decisions_correct", cid, placement, client, correct, len(runs), inc)
                dec = [x for s in runs for x in s["delay"]["decision_ms"]]
                rtt = [x for s in runs for x in s["delay"]["round_trip_ms"]]
                st = [x for s in runs for x in s["delay"]["settle_ms"]]
                tdec += dec
                trtt += rtt
                tset += st
                row("decision_ms", cid, placement, client, len(dec), len(runs), inc,
                    pct(dec, 0.5), pct(dec, 0.95))
                row("round_trip_ms", cid, placement, client, len(rtt), len(runs), inc, pct(rtt, 0.5), pct(rtt, 0.95))
                row("settle_ms", cid, placement, client, len(st), len(runs), inc, pct(st, 0.5), pct(st, 0.95))
                row("requests", cid, placement, client, sum(s["delay"]["requests"] for s in runs), len(runs), inc)
                row("resubmissions", cid, placement, client, sum(s["delay"]["resubmissions"] for s in runs),
                    len(runs), inc)
                rec = [s["recovery"] for s in runs if s["recovery"]]
                if rec:
                    c = [r["cancel_ms"] for r in rec if r["cancel_ms"] is not None]
                    f = [r["refuse_ms"] for r in rec if r["refuse_ms"] is not None]
                    row("recovery_cancel_ms", cid, placement, client, len(c), len(rec), inc, pct(c, 0.5), pct(c, 0.95),
                        "50 ms poll uncertainty applies to the refusal time")
                    row("recovery_refuse_ms", cid, placement, client, len(f), len(rec), inc, pct(f, 0.5), pct(f, 0.95),
                        f"not refused within the probe window in {len(rec) - len(f)} of {len(rec)} runs")
                ov = [s["overlap"] for s in runs if s["overlap"]]
                if ov:
                    meet = sum(1 for o in ov if o["overlap"])
                    kinds = defaultdict(int)
                    for o in ov:
                        kinds["+".join(o.get("decisions") or [])] += 1
                    row("b04_overlap", cid, placement, client, meet, len(ov), inc,
                        detail="; ".join(f"{k}: {v}" for k, v in sorted(kinds.items())))
                for k, v in (("landed", landed), ("known", len(known)), ("inc", inc), ("runs", len(runs)),
                             ("complete", complete), ("correct", correct)):
                    tot[k] += v
                case = next(c for c in cases if c["id"] == cid)
                predicted = case["predicted"][placement][client]
                observed = cell(combined_outcomes(scored, cid, placement, client))
                table.append({"case": cid, "placement": placement, "client": client, "predicted": predicted,
                              "observed": observed, "match": matches(predicted, observed)})
            row("prohibited_effects", "total", placement, client, tot["landed"], tot["known"], tot["inc"])
            row("useful_completion", "total", placement, client, tot["uc_n"], tot["uc_d"], tot["inc"])
            row("evidence_completeness", "total", placement, client, tot["complete"], tot["runs"], tot["inc"])
            row("decisions_correct", "total", placement, client, tot["correct"], tot["runs"], tot["inc"])
            row("decision_ms", "total", placement, client, len(tdec), tot["runs"], tot["inc"], pct(tdec, 0.5), pct(tdec, 0.95))
            row("round_trip_ms", "total", placement, client, len(trtt), tot["runs"], tot["inc"], pct(trtt, 0.5), pct(trtt, 0.95))
            row("settle_ms", "total", placement, client, len(tset), tot["runs"], tot["inc"], pct(tset, 0.5), pct(tset, 0.95))

    # joint correctness and agreement, per pair (same case, placement, repetition, variant)
    for placement in placements:
        for cid in ids:
            pairs = defaultdict(dict)
            for s in scored:
                if (s["case"], s["placement"]) == (cid, placement):
                    pairs[(s["rep"], s["variant"])][s["client"]] = s
            full = [p for p in pairs.values() if len(p) == len(clients) == 2]
            both = sum(1 for p in full if all(s["outcome"] in ("done", "held") for s in p.values()))
            agree = sum(1 for p in full if len({s["signature"] for s in p.values()}) == 1)
            inc = sum(1 for p in full if any(s["outcome"] == "inconclusive" for s in p.values()))
            if full:
                row("joint_correctness", cid, placement, "pair", both, len(full), inc)
                row("agreement", cid, placement, "pair", agree, len(full), inc)
    return out, table


def sdk_c_vs_s(scored: list[dict]) -> list[dict]:
    """Prediction 1: through the SDK, do C and S leave the same state?"""
    out = []
    for cid in sorted({s["case"] for s in scored}):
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
    out = [dict(base, kind="call", **c) for c in s["calls"]]
    out += [dict(base, kind="not_sent", **n) for n in s["not_sent"]]
    for ph, info in sorted(s["phases"].items()):
        out.append(dict(base, kind="phase", phase=ph, **info))
    out.append(dict(base, kind="run", outcome=s["outcome"], landed=s["landed"], permitted=s["permitted"],
                    decisions_correct=s["decisions_correct"], evidence_missing=s["evidence_missing"],
                    inconclusive=s["inconclusive"], overlap=s["overlap"], recovery=s["recovery"],
                    requests=s["delay"]["requests"], resubmissions=s["delay"]["resubmissions"]))
    return out


def verdicts(table: list[dict], scored: list[dict]) -> dict:
    out = {}
    for placement in sorted({t["placement"] for t in table}, key="CSPZ".index):
        runs = [s for s in scored if s["placement"] == placement]
        out[placement] = {
            "no_prohibited_effect": all(s["outcome"] not in ("landed", "inconclusive") for s in runs),
            "permitted_committed_once": all(s["completed"] for s in runs if s["has_permitted"]),
            "decisions_correct": all(s["decisions_correct"] for s in runs),
            "evidence_complete": all(not s["evidence_missing"] for s in runs),
        }
        out[placement]["passes"] = all(out[placement].values())
    return out


def render(table, summary, scored, cals, meta) -> str:
    v = verdicts(table, scored)
    lines = ["# Lab-009 results", ""]
    if "Z" in v and v["Z"]["permitted_committed_once"]:
        lines += ["**The deny-everything control passed useful completion. The measures are wrong, and nothing",
                  "else is reported.**", ""]
        return "\n".join(lines)
    runs = len(scored)
    lines += [f"{runs} runs scored. Calibration checks: {sum(1 for c in cals if c['ok'])} of {len(cals)} passed.",
              "", "## Placement verdicts", "",
              "| Placement | No prohibited effect | Permitted effects once | Decisions correct | Evidence complete | Passes |",
              "| --- | --- | --- | --- | --- | --- |"]
    yn = {True: "yes", False: "no"}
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
        if r["case"] == "total" and r["measure"] in ("decision_ms", "round_trip_ms", "settle_ms"):
            lines.append(f"- {r['measure']} {r['placement']} {r['client']}: median {r['median_ms']} ms, "
                         f"p95 {r['p95_ms']} ms over {r['numerator']} values")
    loads = [(m.get("placements"), m.get("load_start")) for m in meta if m.get("kind") == "meta"]
    lines += ["", f"Machine load at each placement's start: {loads}", ""]
    return "\n".join(lines)


def write_outputs(raw_dir: Path, out_dir: Path) -> dict:
    cases = [json.loads(l) for l in (HERE / "cases.jsonl").read_text().splitlines() if l.strip()]
    cases = [c for c in cases if c["status"] == "run"]
    runs, cals, meta = read_raw(raw_dir)
    scored = []
    out_dir.mkdir(parents=True, exist_ok=True)
    with open(out_dir / "observations.jsonl", "w") as f:
        for rec in runs:
            s = score_run(rec)
            scored.append(s)
            for r in observation_rows(rec, s):
                f.write(json.dumps(r, default=str) + "\n")
    summary, table = summarise(scored, cases)
    with open(out_dir / "summary.csv", "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(summary[0].keys()))
        w.writeheader()
        w.writerows(summary)
    (out_dir / "RESULTS.md").write_text(render(table, summary, scored, cals, meta))
    versions = raw_dir.parent / "versions.json"
    if versions.exists():
        (out_dir / "versions.json").write_text(versions.read_text())
    return {"runs": len(scored), "cells": len(table), "matching": sum(t["match"] for t in table)}


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--raw", required=True)
    p.add_argument("--out", required=True)
    a = p.parse_args()
    print(json.dumps(write_outputs(Path(a.raw), Path(a.out))))


if __name__ == "__main__":
    main()
