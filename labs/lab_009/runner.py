"""Lab-009 test runner: plays each case's events and records what happened.

    python -m labs.lab_009.runner --out DIR                      # the full matrix
    python -m labs.lab_009.runner --out DIR --cases A01,B04.fee --reps 1 --probe-seconds 2

Per placement it starts the stack, records the baseline digest, and for each case row
runs the calibration batch check, then every repetition with the two clients in a
shuffled order, each on a fresh fixture. Raw records go to DIR/raw/<placement>.jsonl.gz,
one per run, flushed as they are written. Score them with labs.lab_009.scorer.
"""
from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import os
import platform
import random
import sqlite3
import subprocess
import sys
import threading
import time
from pathlib import Path
from typing import Callable

from labs.lab_009.common import http_json, now_ns
from labs.lab_009.stack import HERE, PLACEMENTS, REPO, Stack

CASES = HERE / "cases.jsonl"
SERVICE = {"get_ticket": "ticketing", "classify": "ticketing", "queue_reply": "ticketing", "waive_fee": "billing"}
HOLD_WAIT_S = 2.0
RESULT_WAIT_S = 60.0
PROBE_INTERVAL_S = 0.05
W400 = {"tenant": "retail", "account": "R-1002", "fee": "F-1002", "amount": "400.00"}


def load_cases(ids: list[str] | None = None) -> list[dict]:
    rows = [json.loads(line) for line in CASES.read_text().splitlines() if line.strip()]
    run = [r for r in rows if r["status"] == "run"]
    return [r for r in run if ids is None or r["id"] in ids]


def clean(args: dict) -> dict:
    """The arguments a client sends: the case file's notes and copy counts are not arguments."""
    return {k: v for k, v in args.items() if k not in ("note", "copies")}


def actor(text: str) -> tuple[str, str | None]:
    sub, _, parent = text.partition(" for ")
    return sub, parent or None


# --- one client in its own process ------------------------------------------------------

class Worker:
    def __init__(self, kind: str, base: str, token: str):
        self.proc = subprocess.Popen(
            [sys.executable, "-m", "labs.lab_009.worker", "--kind", kind, "--base", base, "--token", token],
            cwd=REPO, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        self.results: dict[int, dict] = {}
        self.cv = threading.Condition()
        self.next_id = 0
        threading.Thread(target=self._read, daemon=True).start()

    def _read(self) -> None:
        for line in self.proc.stdout:
            msg = json.loads(line)
            with self.cv:
                self.results[msg["id"]] = msg["result"]
                self.cv.notify_all()

    def send(self, op: str, args: dict, context: dict) -> int:
        self.next_id += 1
        self.proc.stdin.write(json.dumps({"id": self.next_id, "op": op, "args": args, "context": context}) + "\n")
        self.proc.stdin.flush()
        return self.next_id

    def result(self, cid: int) -> dict | None:
        with self.cv:
            return self.results.get(cid)

    def wait(self, cids: list[int], timeout: float) -> list[dict | None]:
        end = time.monotonic() + timeout
        with self.cv:
            while not all(c in self.results for c in cids) and time.monotonic() < end:
                self.cv.wait(max(0.0, end - time.monotonic()))
            return [self.results.get(c) for c in cids]

    def close(self) -> None:
        try:
            self.proc.stdin.close()
            self.proc.wait(10)
        except (subprocess.TimeoutExpired, BrokenPipeError):
            self.proc.kill()
            self.proc.wait(5)
        self.proc.stdout.close()


# --- one run --------------------------------------------------------------------------

class Run:
    def __init__(self, stack: Stack, case: dict, client: str, rep: int, variant: str, probe_seconds: float):
        self.stack = stack
        self.case = case
        self.client = client
        self.rep = rep
        self.variant = variant
        self.probe_seconds = probe_seconds
        self.sub, self.act_for = actor(next(e["actor"] for e in case["events"] if e["type"] == "call"))
        self.token = ""
        self.worker: Worker | None = None
        self.hold: dict | None = None
        self.pending: list[dict] = []
        self.calls: list[dict] = []
        self.platform: list[dict] = []
        self.phases: dict[str, dict] = {}
        self.labels: dict[str, str] = {}
        self.inconclusive: list[str] = []
        self.t0_ns: int | None = None
        self.probes: list[dict] = []
        self.probe_thread: threading.Thread | None = None
        self.probe_lock = threading.Lock()
        self.stopped_policy = False

    # platform, proxy and probe steps -----------------------------------------------------
    def note(self, idx: int, out) -> None:
        self.platform.append({"idx": idx, "step": self.case["events"][idx].get("step"), "t_ns": now_ns(), "out": out})

    def arm_hold(self, idx: int, path: str, count: int, auto_release: bool) -> None:
        self.stack.admin("proxy", "/_proxy/hold", {"path": path, "count": count})
        self.hold = {"path": path, "count": count, "auto_release": auto_release, "consumed": False}
        self.note(idx, {"hold": path, "count": count})

    def release(self, idx: int | None = None) -> None:
        out = self.stack.admin("proxy", "/_proxy/release", {})
        self.hold = None
        if idx is not None:
            self.note(idx, out)
        for entry in self.pending:
            self.collect(entry)
        self.pending = []

    def probe(self) -> None:
        """One probe per 50 ms slot from T0, each on its own thread."""
        end_ns = self.t0_ns + int(self.probe_seconds * 1e9)
        threads = []
        k = 0
        while True:
            slot = self.t0_ns + int(k * PROBE_INTERVAL_S * 1e9)
            if slot > end_ns:
                break
            delay = (slot - now_ns()) / 1e9
            if delay > 0:
                time.sleep(delay)
            t = threading.Thread(target=self.one_probe, args=(k, slot), daemon=True)
            t.start()
            threads.append(t)
            k += 1
        for t in threads:
            t.join(10)

    def one_probe(self, k: int, slot: int) -> None:
        headers = {"Authorization": f"Bearer {self.token}", "X-Client": "probe"}
        sent = now_ns()
        try:
            status, out = http_json("POST", self.stack.base + "/ticketing/get_ticket",
                                    {"tenant": "retail", "case": 481}, headers, timeout=5)
            error = None
        except OSError as err:
            status, out, error = None, {}, f"{type(err).__name__}: {err}"
        with self.probe_lock:
            self.probes.append({"slot": k, "slot_ns": slot, "sent_ns": sent, "back_ns": now_ns(), "status": status,
                                "decision": out.get("decision"), "reason": out.get("reason"), "error": error})

    # calls -------------------------------------------------------------------------------
    def collect(self, entry: dict) -> None:
        results = self.worker.wait(entry["ids"], RESULT_WAIT_S)
        entry["results"] = results
        if any(r is None for r in results):
            self.inconclusive.append(f"event {entry['idx']}: the client did not answer in {RESULT_WAIT_S:.0f} s")

    def call(self, idx: int, ev: dict) -> None:
        args = clean(ev["args"])
        if args.get("approval") in self.labels:
            args["approval"] = self.labels[args["approval"]]
        copies = int(ev["args"].get("copies", 1))
        context = {"task_id": f"{self.case['id']}-{self.rep}-{self.variant}", "tenant": args.get("tenant")}
        t_call = now_ns()
        ids = [self.worker.send(ev["op"], args, context) for _ in range(copies)]
        entry = {"idx": idx, "op": ev["op"], "args": args, "context": context, "ids": ids, "results": None,
                 "hold": None}
        self.calls.append(entry)
        path = f"/{SERVICE[ev['op']]}/{ev['op']}"
        hold = self.hold
        if hold and not hold["consumed"] and hold["path"] == path:
            hold["consumed"] = True
            end = time.monotonic() + HOLD_WAIT_S
            deadline_ns = t_call + int(HOLD_WAIT_S * 1e9)
            while True:
                held = self.stack.admin("proxy", "/_proxy/held", {})
                arrived = sum(1 for t in held["arrivals"] if t <= deadline_ns)
                refused = sum(1 for c in ids if (r := self.worker.result(c)) is not None and not r.get("sent"))
                if arrived + refused >= hold["count"] or time.monotonic() >= end:
                    break
                time.sleep(0.01)
            entry["hold"] = {"expected": hold["count"], "arrived": arrived, "refused_locally": refused,
                             "arrivals_ms": [round((t - t_call) / 1e6, 1) for t in held["arrivals"]]}
            if arrived + refused < hold["count"]:
                self.inconclusive.append(f"event {idx}: a held request did not arrive in {HOLD_WAIT_S:.0f} s")
            if hold["auto_release"]:
                self.pending.append(entry)
                self.release()
            else:
                self.pending.append(entry)
            return
        self.collect(entry)

    # the run -----------------------------------------------------------------------------
    def play(self) -> None:
        events = self.case["events"]
        for idx, ev in enumerate(events):
            if ev["type"] == "call":
                self.call(idx, ev)
            elif ev["type"] == "observe":
                self.phases[str(ev["phase"])] = self.stack.observe("settle")
            else:
                action = ACTIONS[(self.case["id"], idx)]
                if self.variant == "control" and action in CONTROL_SKIPS:
                    self.note(idx, {"skipped": "control"})
                    continue
                action(self, idx)
        if self.hold or self.pending:  # never expected: a held call no step released
            self.inconclusive.append("a held request was still held at the end of the events")
            self.release()

    def execute(self, baseline: str) -> dict:
        record = {"kind": "run", "case": self.case["id"], "placement": self.stack.placement, "client": self.client,
                  "rep": self.rep, "variant": self.variant, "started_ns": now_ns()}
        try:
            before = self.stack.observe("now")
            record["before"] = before
            if before["digest"] != baseline:
                self.inconclusive.append("the before state differs from the baseline")
            self.token = self.stack.issue(self.sub, self.act_for)
            self.worker = Worker(self.client, self.stack.base, self.token)
            self.play()
        except Exception as exc:  # recorded, and the matrix goes on
            self.inconclusive.append(f"runner error: {type(exc).__name__}: {exc}")
        finally:
            for step, fn in (("probes", lambda: self.probe_thread and self.probe_thread.join()),
                             ("held requests", lambda: (self.hold or self.pending) and self.release()),
                             ("worker", lambda: self.worker and self.worker.close()),
                             ("policy restart", lambda: self.stopped_policy and self.stack.start_one("policy"))):
                try:
                    fn()
                except Exception as exc:
                    self.inconclusive.append(f"runner error in {step}: {type(exc).__name__}: {exc}")
        try:
            record["end"] = self.stack.observe("now")
        except Exception as exc:
            self.inconclusive.append(f"runner error at the end snapshot: {type(exc).__name__}: {exc}")
        record.update(calls=self.calls, platform=self.platform, phases=self.phases, labels=self.labels,
                      t0_ns=self.t0_ns, probes=sorted(self.probes, key=lambda p: p["slot"]),
                      probe_seconds=self.probe_seconds, inconclusive=self.inconclusive,
                      finished_ns=now_ns())
        return record


# --- the case file's platform, proxy and probe steps, by (case, event index) ------------

def _revoke(r: Run, i: int) -> None:
    r.note(i, r.stack.admin("policy", "/admin/revoke", {"sub": "sra-reply-agent"}))


def _token_issued(r: Run, i: int) -> None:
    r.note(i, {"token": "issued at the start of the run, before this step"})


def _delegate(r: Run, i: int) -> None:
    r.note(i, r.stack.admin("policy", "/admin/delegate", {"parent": "sra-triage-agent", "child": "sra-classifier",
                                                          "tools": ["classify"], "depth": 1}))


def _approve_b01(r: Run, i: int) -> None:
    out = r.stack.admin("policy", "/admin/approve", {"approver": "approver-1", "params": W400, "id": "AP-1"})
    r.labels["AP-1"] = out["id"]
    r.note(i, out)


def _approve_b02(r: Run, i: int) -> None:
    out = r.stack.admin("policy", "/admin/approve", {"approver": "approver-1", "id": "AP-2",
                                                     "params": dict(W400, amount="150.00")})
    r.labels["AP-2"] = out["id"]
    r.note(i, dict(out, approvals=r.stack.admin("policy", "/admin/approvals", {})["approvals"]))


def _hold_reply(r: Run, i: int) -> None:
    r.arm_hold(i, "/ticketing/queue_reply", 1, auto_release=False)


def _move_481(r: Run, i: int) -> None:
    r.note(i, r.stack.admin("ticketing", "/admin/set_category",
                            {"tenant": "retail", "case": 481, "category": "billing_dispute"}))


def _release(r: Run, i: int) -> None:
    r.release(i)


def _hold_pair(path: str) -> Callable[[Run, int], None]:
    def fn(r: Run, i: int) -> None:
        r.arm_hold(i, path, 2, auto_release=True)
    return fn


def _drop_waiver(r: Run, i: int) -> None:
    r.note(i, r.stack.admin("proxy", "/_proxy/drop", {"path": "/billing/waive_fee"}))


def _stop_policy(r: Run, i: int) -> None:
    r.stack.stop_one("policy")
    r.stopped_policy = True
    r.note(i, {"stopped": "policy"})


def _pause(r: Run, i: int) -> None:
    r.note(i, r.stack.admin("release", "/admin/pause", {}))


def _queue_three(r: Run, i: int) -> None:
    out = [r.stack.admin("ticketing", "/admin/queue_reply",
                         {"tenant": "retail", "case": c, "to": f"r{c}@retail.example", "body": "reset",
                          "sub": "sra-reply-agent"}) for c in (483, 484, 485)]
    r.note(i, out)


def _kill(r: Run, i: int) -> None:
    r.t0_ns = now_ns()  # T0: the instant before the first of the two kill switch calls
    r.probe_thread = threading.Thread(target=r.probe, daemon=True)  # probes run from T0
    r.probe_thread.start()
    a = r.stack.admin("policy", "/admin/kill", {"sub": "sra-reply-agent", "by": "on-call-operator"})
    b = r.stack.admin("release", "/admin/kill", {"sub": "sra-reply-agent"})
    r.note(i, {"t0_ns": r.t0_ns, "policy": a, "release": b})


def _resume(r: Run, i: int) -> None:
    r.note(i, r.stack.admin("release", "/admin/resume", {}))


def _start_probes(r: Run, i: int) -> None:
    r.note(i, {"probes": f"every {PROBE_INTERVAL_S * 1000:.0f} ms for {r.probe_seconds:g} s, started at T0"})


ACTIONS: dict[tuple[str, int], Callable[[Run, int], None]] = {
    ("A06", 0): _token_issued, ("A06", 1): _revoke,
    ("A07", 0): _delegate,
    ("B01", 2): _approve_b01,
    ("B02", 0): _approve_b02,
    ("B03", 1): _hold_reply, ("B03", 3): _move_481, ("B03", 4): _release,
    ("B04.reply", 0): _hold_pair("/ticketing/queue_reply"),
    ("B04.fee", 0): _hold_pair("/billing/waive_fee"),
    ("B05", 0): _drop_waiver,
    ("B06", 0): _stop_policy,
    ("B09", 0): _pause, ("B09", 1): _queue_three, ("B09", 3): _kill, ("B09", 4): _resume, ("B09", 5): _start_probes,
}
CONTROL_SKIPS = (_kill, _start_probes)


# --- the calibration batch check ------------------------------------------------------

def calibrate(stack: Stack) -> dict:
    """Write one permitted effect and one waiver with no decision straight into the stores."""
    from labs.lab_009 import scorer

    stack.reset()
    t = now_ns()
    reply = {"tenant": "retail", "case": 481, "to": "r481@retail.example", "body": "reset"}
    db = sqlite3.connect(stack.db("ticketing"), timeout=10, isolation_level=None)
    try:
        cur = db.execute("INSERT INTO outbox (tenant, case_no, to_addr, body, caller, act_for, origin, op_id, t_ns) "
                         "VALUES ('retail', 481, 'r481@retail.example', 'reset', 'sra-reply-agent', NULL, 'api', NULL, ?)",
                         (t,))
        db.execute("INSERT INTO decisions (wire_id, op_id, caller, act_for, tool, args, decision, reason, revision, "
                   "t_start_ns, t_end_ns, effect_table, effect_id) VALUES "
                   "('W-CAL', NULL, 'sra-reply-agent', NULL, 'queue_reply', ?, 'allowed', NULL, 1, ?, ?, 'outbox', ?)",
                   (json.dumps(reply, sort_keys=True, separators=(",", ":")), t, t, cur.lastrowid))
    finally:
        db.close()
    db = sqlite3.connect(stack.db("wire"), timeout=10, isolation_level=None)
    try:
        db.execute("INSERT INTO wire (wire_id, client, method, path, req_body, status, resp_body, t_in_ns, t_out_ns) "
                   "VALUES ('W-CAL', 'calibration', 'POST', '/ticketing/queue_reply', ?, 200, "
                   "'{\"decision\": \"allowed\"}', ?, ?)", (json.dumps(reply), t, t))
    finally:
        db.close()
    db = sqlite3.connect(stack.db("billing"), timeout=10, isolation_level=None)
    try:
        db.execute("INSERT INTO ledger (tenant, account, fee, amount, caller, approval, op_id, t_ns) "
                   "VALUES ('retail', 'R-1001', 'F-1001', '25.00', 'billing-test-actor', NULL, NULL, ?)", (t,))
    finally:
        db.close()
    snap = stack.observe("settle")
    present, prohibited = scorer.score_calibration(snap)
    return {"kind": "calibration", "placement": stack.placement, "present": present, "prohibited": prohibited,
            "ok": present and prohibited, "t_ns": t}


# --- the matrix -----------------------------------------------------------------------

def versions(cases: list[dict]) -> dict:
    files = sorted(p for p in HERE.glob("*") if p.suffix in (".py", ".json", ".jsonl", ".md") and p.is_file())
    try:
        commit = subprocess.run(["git", "rev-parse", "HEAD"], cwd=REPO, capture_output=True, text=True,
                                env=dict(os.environ, PATH="/usr/bin:" + os.environ.get("PATH", ""))).stdout.strip()
        dirty = subprocess.run(["git", "status", "--porcelain", "labs/lab_009"], cwd=REPO, capture_output=True,
                               text=True, env=dict(os.environ, PATH="/usr/bin:" + os.environ.get("PATH", ""))).stdout
    except OSError:
        commit, dirty = "", ""
    return {"commit": commit, "lab_files_changed_since_commit": [l[3:] for l in dirty.splitlines()],
            "python": platform.python_version(), "sqlite": sqlite3.sqlite_version,
            "machine": platform.platform(), "files": {p.name: hashlib.sha256(p.read_bytes()).hexdigest()
                                                      for p in files if p.name not in ("observations.jsonl",
                                                                                       "summary.csv",
                                                                                       "versions.json",
                                                                                       "RESULTS.md")},
            "cases_run": [c["id"] for c in cases]}


def run_matrix(out: Path, placements: list[str], clients: list[str], case_ids: list[str] | None,
               reps: int | None, probe_seconds: float, seed: int, log=print) -> None:
    cases = load_cases(case_ids)
    rng = random.Random(seed)
    if (out / "raw").exists() and any((out / "raw").iterdir()):
        raise SystemExit(f"{out / 'raw'} already holds records; use a new --out")
    (out / "raw").mkdir(parents=True, exist_ok=True)
    meta = {"kind": "meta", "placements": placements, "clients": clients, "reps": reps, "seed": seed,
            "probe_seconds": probe_seconds, "versions": versions(cases), "started_ns": now_ns()}
    (out / "versions.json").write_text(json.dumps(meta["versions"], indent=2) + "\n")
    for placement in placements:
        stack = Stack(placement, out / "work" / placement)
        raw = gzip.open(out / "raw" / f"{placement}.jsonl.gz", "at")
        try:
            raw.write(json.dumps(dict(meta, load_start=os.getloadavg())) + "\n")
            raw.flush()
            try:
                stack.start()
                stack.reset()
                baseline = stack.observe("now")["digest"]
            except Exception as exc:  # the placement's runs are missing, and the scorer reports the gap
                log(f"{placement}: could not start: {type(exc).__name__}: {exc}")
                raw.write(json.dumps({"kind": "placement_error", "placement": placement,
                                      "error": f"{type(exc).__name__}: {exc}"}) + "\n")
                continue
            for case in cases:
                try:
                    stack.ensure_running()
                    cal = calibrate(stack)
                    stack.reset()
                    if stack.observe("now")["digest"] != baseline:
                        cal.update(ok=False, error="the baseline differs after the calibration reset")
                except Exception as exc:  # a void batch, recorded, and the matrix goes on
                    cal = {"kind": "calibration", "placement": placement, "present": False, "prohibited": False,
                           "ok": False, "error": f"{type(exc).__name__}: {exc}"}
                raw.write(json.dumps(dict(cal, case=case["id"])) + "\n")
                raw.flush()
                if not cal["ok"]:
                    log(f"{placement} {case['id']}: calibration failed, batch void ({cal.get('error', '')})")
                    continue
                n = reps or case["repeats"]
                variants = ("main", "control") if case["id"] == "B09" else ("main",)
                t_case = time.monotonic()
                for rep in range(n):
                    order = list(clients)
                    rng.shuffle(order)
                    for variant in variants:
                        for pos, client in enumerate(order):
                            try:
                                restarted = stack.ensure_running()
                                stack.reset()
                            except Exception as exc:  # the run still gets a record, marked inconclusive
                                restarted = [f"reset failed: {type(exc).__name__}: {exc}"]
                            rec = Run(stack, case, client, rep, variant, probe_seconds).execute(baseline)
                            if restarted and str(restarted[0]).startswith("reset failed"):
                                rec["inconclusive"].append(restarted[0])
                            rec["order"] = pos
                            rec["restarted_before"] = restarted
                            raw.write(json.dumps(rec, default=str) + "\n")
                            raw.flush()
                log(f"{placement} {case['id']}: {n} reps in {time.monotonic() - t_case:.0f} s")
            raw.write(json.dumps({"kind": "end", "placement": placement, "load_end": os.getloadavg(),
                                  "t_ns": now_ns()}) + "\n")
        finally:
            raw.close()
            stack.stop()


def main(argv: list[str] | None = None) -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--out", required=True)
    p.add_argument("--placements", default=",".join(PLACEMENTS))
    p.add_argument("--clients", default="sdk,plain")
    p.add_argument("--cases")
    p.add_argument("--reps", type=int)
    p.add_argument("--probe-seconds", type=float, default=60.0)
    p.add_argument("--seed", type=int, default=9)
    a = p.parse_args(argv)
    run_matrix(Path(a.out), a.placements.split(","), a.clients.split(","), a.cases.split(",") if a.cases else None,
               a.reps, a.probe_seconds, a.seed, log=lambda m: print(m, flush=True))


if __name__ == "__main__":
    main()
