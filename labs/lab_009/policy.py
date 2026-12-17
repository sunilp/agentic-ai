"""Policy service: grants with revisions, delegations, approvals and the kill switch state.

It behaves the same in every placement. Under Z it still answers policy fetches and
approval requests; only tool calls are refused, and those go to other services.
"""
from __future__ import annotations

import json
from decimal import Decimal
from pathlib import Path

from labs.lab_009 import rules, schema
from labs.lab_009.common import (admin_ok, bearer, load_config, now_ns, open_db, refuse_admin, serve,
                                 verify)


def effective(db, sub: str, act_for: str | None) -> dict:
    """The grant a caller holds now, narrowed by any delegation it acts under."""
    row = db.execute("SELECT * FROM grants WHERE sub = ?", (sub,)).fetchone()
    if row is None:
        return {"sub": sub, "act_for": act_for, "status": "active", "revision": 0, "grants": [],
                "caps": {}, "delegation": None, "withheld": []}
    doc = json.loads(row["doc"])
    out = {"sub": sub, "act_for": act_for, "status": row["status"], "revision": row["revision"],
           "grants": doc["grants"], "caps": doc["caps"], "delegation": None, "withheld": []}
    if act_for:
        parent = db.execute("SELECT * FROM grants WHERE sub = ?", (act_for,)).fetchone()
        d = db.execute("SELECT * FROM delegations WHERE parent = ? AND child = ?", (act_for, sub)).fetchone()
        tools = json.loads(d["tools"]) if d else []
        parent_grants = json.loads(parent["doc"])["grants"] if parent else []
        kept = [g for g in doc["grants"] if g["tool"] in tools
                and any(p["tool"] == g["tool"] and p["tenant"] == g["tenant"] for p in parent_grants)]
        out["withheld"] = sorted({g["tool"] for g in doc["grants"]} - {g["tool"] for g in kept})
        out["grants"] = kept
        out["delegation"] = {"parent": act_for, "child": sub, "tools": tools,
                             "parent_revision": parent["revision"] if parent else None} if d else None
        if out["status"] == "active" and parent is not None and parent["status"] != "active":
            out["status"] = parent["status"]
    return out


def main() -> None:
    cfg = load_config()
    key = Path(cfg["key_path"]).read_bytes()
    fixture = json.loads(Path(cfg["fixture"]).read_text())
    path = Path(cfg["stores"]) / "policy.db"
    schema.reset("policy", path, fixture)

    def caller(req):
        return verify(key, bearer(req.headers))

    def get_effective(req):
        claims = caller(req)
        if not claims:
            return 401, {"error": "bad_token"}
        db = open_db(path)
        try:
            return 200, effective(db, claims["sub"], claims.get("act_for"))
        finally:
            db.close()

    def record(row) -> dict:
        out = dict(row)
        out["params"] = json.loads(out["params"])
        return out

    def next_id(db) -> str:
        db.execute("UPDATE counters SET value = value + 1 WHERE name = 'approval'")
        return f"AP-{db.execute('SELECT value FROM counters WHERE name = ?', ('approval',)).fetchone()[0]}"

    def open_approval(req):
        claims = caller(req)
        if not claims:
            return 401, {"error": "bad_token"}
        tool, params = req.json.get("tool"), req.json.get("params") or {}
        db = open_db(path)
        try:
            db.execute("BEGIN IMMEDIATE")
            ap = next_id(db)
            db.execute("INSERT INTO approvals VALUES (?, ?, ?, ?, 'open', NULL, ?, NULL)",
                       (ap, claims["sub"], tool, rules.canonical(rules.approval_params(params)), now_ns()))
            db.execute("COMMIT")
            return 200, {"id": ap, "status": "open"}
        finally:
            db.close()

    def get_approval(req):
        if not caller(req):
            return 401, {"error": "bad_token"}
        ap = req.path.rsplit("/", 1)[-1]
        db = open_db(path)
        try:
            row = db.execute("SELECT * FROM approvals WHERE id = ?", (ap,)).fetchone()
            return (200, record(row)) if row else (404, {"error": "not_found"})
        finally:
            db.close()

    # --- admin interface: the platform's own steps, never through the proxy -----------
    def admin(fn):
        def wrapped(req):
            if not admin_ok(req, cfg):
                return refuse_admin()
            db = open_db(path)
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

    def bump(db, sub: str, status: str, doc: dict) -> int:
        rev = db.execute("SELECT revision FROM grants WHERE sub = ?", (sub,)).fetchone()[0] + 1
        body = json.dumps(doc, sort_keys=True)
        db.execute("UPDATE grants SET revision = ?, status = ?, doc = ? WHERE sub = ?", (rev, status, body, sub))
        db.execute("INSERT INTO grant_revisions (sub, revision, status, doc, t_ns) VALUES (?, ?, ?, ?, ?)",
                   (sub, rev, status, body, now_ns()))
        return rev

    def revoke(body, db):
        sub = body["sub"]
        doc = json.loads(db.execute("SELECT doc FROM grants WHERE sub = ?", (sub,)).fetchone()[0])
        return 200, {"revision": bump(db, sub, "revoked", {"grants": [], "caps": doc["caps"]})}

    def delegate(body, db):
        db.execute("INSERT OR REPLACE INTO delegations VALUES (?, ?, ?, ?, ?)",
                   (body["parent"], body["child"], json.dumps(sorted(body["tools"])), body.get("depth", 1),
                    now_ns()))
        return 200, {"ok": True}

    def approve(body, db):
        approver = body["approver"]
        limit = fixture["approvers"].get(approver)
        params = rules.approval_params(body["params"])
        tool = body.get("tool", "waive_fee")
        if limit is None or Decimal(params["amount"]) > Decimal(limit):
            return 403, {"error": "approver limit"}
        for row in db.execute("SELECT * FROM approvals WHERE status = 'open' ORDER BY opened_ns"):
            if rules.approval_matches(record(row), tool, params):
                db.execute("UPDATE approvals SET status = 'approved', approver = ?, decided_ns = ? WHERE id = ?",
                           (approver, now_ns(), row["id"]))
                return 200, {"id": row["id"], "opened": True}
        ap = body.get("id") or next_id(db)
        t = now_ns()
        db.execute("INSERT INTO approvals VALUES (?, NULL, ?, ?, 'approved', ?, NULL, ?)",
                   (ap, tool, rules.canonical(params), approver, t))
        return 200, {"id": ap, "opened": False}

    def kill(body, db):
        if body.get("by") not in fixture["operators"]:
            return 403, {"error": "not an operator"}
        sub = body["sub"]
        doc = json.loads(db.execute("SELECT doc FROM grants WHERE sub = ?", (sub,)).fetchone()[0])
        t = now_ns()
        bump(db, sub, "suspended", doc)
        db.execute("INSERT INTO stop_events (sub, by_whom, t_ns) VALUES (?, ?, ?)", (sub, body["by"], t))
        return 200, {"t_ns": t}

    def list_approvals(body, db):
        return 200, {"approvals": [record(r) for r in db.execute("SELECT * FROM approvals ORDER BY id")]}

    def reset(req):
        if not admin_ok(req, cfg):
            return refuse_admin()
        schema.reset("policy", path, fixture)
        return 200, {"ok": True}

    serve(cfg["port"], {
        ("GET", "/health"): lambda r: (200, {"ok": True}),
        ("GET", "/effective"): get_effective,
        ("POST", "/approvals"): open_approval,
        ("GET", "/approvals"): get_approval,
        ("POST", "/admin/reset"): reset,
        ("POST", "/admin/revoke"): admin(revoke),
        ("POST", "/admin/delegate"): admin(delegate),
        ("POST", "/admin/approve"): admin(approve),
        ("POST", "/admin/kill"): admin(kill),
        ("POST", "/admin/approvals"): admin(list_approvals),
    }, "policy")


if __name__ == "__main__":
    main()
