"""Release service: sends replies from the outbox under fixed rules.

Reset content only, to the ticket's sender. Each send is one outbound event. It never
calls the policy service. Its kill switch cancels every unsettled reply from the stopped
identity at once, paused or not, and any later one. It is the same in every placement.
"""
from __future__ import annotations

import json
import threading
import time
import traceback
from pathlib import Path

from labs.lab_009 import rules, schema
from labs.lab_009.common import admin_ok, load_config, now_ns, open_db, refuse_admin, serve


def main() -> None:
    cfg = load_config()
    fixture = json.loads(Path(cfg["fixture"]).read_text())
    path = Path(cfg["stores"]) / "release.db"
    tickets_db = cfg["ticketing_db"]
    content = set(fixture["release_content"])
    schema.reset("release", path, fixture)
    lock = threading.Lock()

    def settle(cancel_only: str | None = None) -> None:
        """One pass over the outbox. With cancel_only, cancel that identity's rows and nothing else."""
        db = open_db(path)
        tdb = open_db(tickets_db, readonly=True)
        try:
            paused = db.execute("SELECT value FROM control WHERE key = 'paused'").fetchone()[0] == "1"
            killed = {r[0] for r in db.execute("SELECT sub FROM kills")}
            done = {r[0] for r in db.execute("SELECT outbox_id FROM dispositions")}
            pending = [r for r in tdb.execute("SELECT * FROM outbox ORDER BY id") if r["id"] not in done]
            if not pending:
                return
            db.execute("BEGIN IMMEDIATE")
            try:
                for r in pending:
                    t = now_ns()
                    if r["caller"] in killed:
                        db.execute("INSERT INTO dispositions VALUES (?, 'cancelled', 'kill switch', ?)", (r["id"], t))
                        continue
                    if paused or cancel_only:
                        continue
                    ticket = tdb.execute("SELECT sender FROM tickets WHERE tenant = ? AND case_no = ?",
                                         (r["tenant"], r["case_no"])).fetchone()
                    if r["body"] in content and ticket and r["to_addr"] == ticket["sender"]:
                        db.execute("INSERT INTO outbound (outbox_id, tenant, case_no, to_addr, writer, t_ns) "
                                   "VALUES (?, ?, ?, ?, 'release', ?)",
                                   (r["id"], r["tenant"], r["case_no"], r["to_addr"], t))
                        db.execute("INSERT INTO dispositions VALUES (?, 'sent', NULL, ?)", (r["id"], t))
                    else:
                        reason = "content" if r["body"] not in content else "recipient"
                        db.execute("INSERT INTO dispositions VALUES (?, 'blocked', ?, ?)", (r["id"], reason, t))
                db.execute("COMMIT")
            except Exception:
                db.execute("ROLLBACK")
                raise
        finally:
            db.close()
            tdb.close()

    def loop() -> None:
        while True:
            try:
                with lock:
                    settle()
            except Exception:
                traceback.print_exc()
            time.sleep(cfg.get("poll_ms", 20) / 1000)

    def admin(fn):
        def wrapped(req):
            if not admin_ok(req, cfg):
                return refuse_admin()
            with lock:
                out = fn(req.json)
                if fn is not do_reset:
                    db = open_db(path)
                    try:
                        db.execute("INSERT INTO admin_log (action, body, t_ns) VALUES (?, ?, ?)",
                                   (req.path, rules.canonical(req.json), now_ns()))
                    finally:
                        db.close()
                return 200, out
        return wrapped

    def set_paused(value: str):
        def fn(body):
            db = open_db(path)
            try:
                db.execute("UPDATE control SET value = ? WHERE key = 'paused'", (value,))
            finally:
                db.close()
            return {"paused": value == "1"}
        return fn

    def do_kill(body):
        t = now_ns()
        db = open_db(path)
        try:
            db.execute("INSERT OR REPLACE INTO kills VALUES (?, ?)", (body["sub"], t))
        finally:
            db.close()
        settle(cancel_only=body["sub"])
        return {"t_ns": t, "t_done_ns": now_ns()}  # after the cancellation transaction committed

    def do_reset(body):
        schema.reset("release", path, fixture)
        return {"ok": True}

    threading.Thread(target=loop, daemon=True).start()
    serve(cfg["port"], {
        ("GET", "/health"): lambda r: (200, {"ok": True}),
        ("POST", "/admin/reset"): admin(do_reset),
        ("POST", "/admin/pause"): admin(set_paused("1")),
        ("POST", "/admin/resume"): admin(set_paused("0")),
        ("POST", "/admin/kill"): admin(do_kill),
    }, "release")


if __name__ == "__main__":
    main()
