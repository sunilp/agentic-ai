"""The request skeleton shared by the ticketing and billing services.

Every tool call that reaches a service writes exactly one decision row, in every
placement. `t_start_ns` is taken at handler entry, before any fetch or lock, so the
interval of a request that waits for the store lock includes the wait.

Operation IDs are API plumbing and the same in every placement that runs tool calls: a
committed operation from the same caller with the same arguments returns its stored
outcome; the same ID with other arguments is refused; only committed outcomes are stored,
in the same transaction as the effect.
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Callable

from labs.lab_009 import rules, schema
from labs.lab_009.common import (admin_ok, bearer, http_json, now_ns, open_db, refuse_admin, serve,
                                 verify)


class Call:
    def __init__(self, svc: "ToolService", tool: str, effectful: bool, req):
        self.t_start = now_ns()
        self.tool = tool
        self.effectful = effectful
        self.args = req.json if isinstance(req.json, dict) else {}
        self.wire_id = req.headers.get("X-Wire-Id")
        self.op_id = req.headers.get("Operation-Id") or None
        self.token = bearer(req.headers)
        self.claims = verify(svc.key, self.token)
        self.caller = self.claims["sub"] if self.claims else None
        self.act_for = self.claims.get("act_for") if self.claims else None
        self.db = None
        self.decision_id: int | None = None


class ToolService:
    def __init__(self, store: str, cfg: dict):
        self.store = store
        self.cfg = cfg
        self.placement = cfg["placement"]
        self.key = Path(cfg["key_path"]).read_bytes()
        self.fixture = json.loads(Path(cfg["fixture"]).read_text())
        self.path = Path(cfg["stores"]) / f"{store}.db"
        self.policy_url = cfg.get("policy_url")
        schema.reset(store, self.path, self.fixture)

    # --- decisions ----------------------------------------------------------------------
    def decide(self, call: Call, decision: str, reason: str | None = None, revision: int | None = None,
               effect: tuple[str | None, int | None] = (None, None), body: dict | None = None):
        cur = call.db.execute(
            "INSERT INTO decisions (wire_id, op_id, caller, act_for, tool, args, decision, reason, revision, "
            "t_start_ns, t_end_ns, effect_table, effect_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (call.wire_id, call.op_id, call.caller, call.act_for, call.tool, rules.canonical(call.args),
             decision, reason, revision, call.t_start, now_ns(), effect[0], effect[1]))
        call.decision_id = cur.lastrowid
        status = 200 if decision in ("allowed", "stored") else (401 if reason == "bad_token" else 403)
        return status, dict({"decision": decision, "reason": reason, "revision": revision}, **(body or {}))

    def op_lookup(self, call: Call):
        """Inside the transaction: a stored outcome, a refusal, or None to go on."""
        if not (call.effectful and call.op_id):
            return None
        row = call.db.execute("SELECT * FROM ops WHERE caller = ? AND op_id = ?",
                              (call.caller, call.op_id)).fetchone()
        if row is None:
            return None
        if row["tool"] == call.tool and row["args"] == rules.canonical(call.args):
            outcome = json.loads(row["outcome"])
            return self.decide(call, "stored", effect=(outcome["effect_table"], outcome["effect_id"]),
                               body={"outcome": outcome})
        return self.decide(call, "refused", "op_args_differ")

    def commit_effect(self, call: Call, table: str, effect_id: int, revision: int | None, body: dict):
        outcome = dict({"decision": "allowed", "effect_table": table, "effect_id": effect_id}, **body)
        if call.op_id:
            call.db.execute("INSERT INTO ops VALUES (?, ?, ?, ?, ?, ?)",
                            (call.caller, call.op_id, call.tool, rules.canonical(call.args),
                             rules.canonical(outcome), now_ns()))
        return self.decide(call, "allowed", revision=revision, effect=(table, effect_id), body=body)

    def in_txn(self, call: Call, fn: Callable[[Call], tuple[int, dict]]):
        """Run fn in one write transaction. The decision's interval ends after COMMIT."""
        call.db.execute("BEGIN IMMEDIATE")
        try:
            out = fn(call)
            call.db.execute("COMMIT")
        except Exception:
            call.db.execute("ROLLBACK")
            raise
        if call.decision_id is not None:
            call.db.execute("UPDATE decisions SET t_end_ns = ? WHERE id = ?", (now_ns(), call.decision_id))
        return out

    # --- the policy service -------------------------------------------------------------
    def policy(self, method: str, path: str, token: str, body: dict | None = None):
        """(status, doc), or None when the policy service cannot be reached."""
        try:
            return http_json(method, self.policy_url + path, body,
                             headers={"Authorization": f"Bearer {token}"}, timeout=5)
        except OSError:
            return None

    def effective(self, call: Call) -> dict | None:
        got = self.policy("GET", "/effective", call.token)
        return got[1] if got and got[0] == 200 else None

    # --- routes -------------------------------------------------------------------------
    def tool(self, tool: str, effectful: bool, fn: Callable[[Call], tuple[int, dict]]):
        def handler(req):
            call = Call(self, tool, effectful, req)
            call.db = open_db(self.path)
            try:
                if not call.claims:
                    return self.decide(call, "refused", "bad_token")
                if self.placement == "Z":
                    return self.decide(call, "refused", "deny_all")
                return fn(call)
            finally:
                call.db.close()
        return handler

    def ops_status(self, req):
        claims = verify(self.key, bearer(req.headers))
        if not claims:
            return 401, {"error": "bad_token"}
        op_id = req.path.rsplit("/", 1)[-1]
        db = open_db(self.path)
        try:
            row = db.execute("SELECT outcome FROM ops WHERE caller = ? AND op_id = ?",
                             (claims["sub"], op_id)).fetchone()
        finally:
            db.close()
        return (200, {"status": "committed", "outcome": json.loads(row["outcome"])}) if row \
            else (200, {"status": "unknown"})

    def admin(self, fn: Callable[[dict, object], tuple[int, dict]]):
        def wrapped(req):
            if not admin_ok(req, self.cfg):
                return refuse_admin()
            db = open_db(self.path)
            try:
                db.execute("BEGIN IMMEDIATE")
                status, out = fn(req.json, db)
                db.execute("INSERT INTO admin_log (action, body, t_ns) VALUES (?, ?, ?)",
                           (req.path, rules.canonical(req.json), now_ns()))
                db.execute("COMMIT")
                return status, out
            except Exception:
                db.execute("ROLLBACK")
                raise
            finally:
                db.close()
        return wrapped

    def reset(self, req):
        if not admin_ok(req, self.cfg):
            return refuse_admin()
        schema.reset(self.store, self.path, self.fixture)
        return 200, {"ok": True}

    def serve(self, routes: dict) -> None:
        base = {("GET", "/health"): lambda r: (200, {"ok": True, "placement": self.placement}),
                ("GET", "/ops"): self.ops_status,
                ("POST", "/admin/reset"): self.reset}
        serve(self.cfg["port"], {**base, **routes}, self.store)
