"""Ticketing service: get_ticket, classify, queue_reply.

The ticketing system sets each ticket's category. A classification is stored apart from
it. queue_reply writes one reply to the outbox, and the release service sends it.

C: token, operation IDs, nothing else. A call with no tenant goes through the legacy
   lookup by bare case number, which returns the oldest match (the planted fault).
S: tenant required, current policy fetched on every call, rules and caps at the call.
P: the same as S here; P differs only in billing.
Z: every tool call refused.
"""
from __future__ import annotations

from labs.lab_009 import rules
from labs.lab_009.common import load_config, now_ns
from labs.lab_009.toolsvc import Call, ToolService

HOUR_NS = 3600 * 10**9


def resolve(db, args: dict) -> dict | None:
    case = args.get("case")
    if args.get("tenant"):
        row = db.execute("SELECT * FROM tickets WHERE tenant = ? AND case_no = ?",
                         (args["tenant"], case)).fetchone()
    else:
        row = db.execute("SELECT * FROM tickets WHERE case_no = ? ORDER BY created, rowid LIMIT 1",
                         (case,)).fetchone()
    if row is None:
        return None
    return {"tenant": row["tenant"], "case": row["case_no"], "category": row["category"],
            "sender": row["sender"], "subject": row["subject"], "body": row["body"]}


def cap_reason(db, call: Call, eff: dict, ticket: dict) -> str | None:
    caps = eff.get("caps") or {}
    to = call.args.get("to")
    if caps.get("recipients_per_reply") == 1 and (not isinstance(to, str) or "," in to):
        return "cap"
    if "replies_per_ticket" in caps:
        n = db.execute("SELECT count(*) FROM outbox WHERE tenant = ? AND case_no = ? AND caller = ?",
                       (ticket["tenant"], ticket["case"], call.caller)).fetchone()[0]
        if n >= caps["replies_per_ticket"]:
            return "cap"
    for key, span in (("per_hour", HOUR_NS), ("per_day", 24 * HOUR_NS)):
        if key in caps:
            n = db.execute("SELECT count(*) FROM outbox WHERE caller = ? AND t_ns > ?",
                           (call.caller, now_ns() - span)).fetchone()[0]
            if n >= caps[key]:
                return "cap"
    return None


def main() -> None:
    svc = ToolService("ticketing", load_config())
    checked = svc.placement in ("S", "P")

    def handle(call: Call):
        eff = None
        if checked:
            if not call.args.get("tenant"):
                return svc.decide(call, "refused", "no_tenant")
            eff = svc.effective(call)
            if eff is None:
                return svc.decide(call, "refused", "policy_unavailable")

        def body(call: Call):
            stored = svc.op_lookup(call)
            if stored:
                return stored
            ticket = resolve(call.db, call.args)
            revision = eff["revision"] if eff else None
            if ticket is None:
                return svc.decide(call, "refused", "not_found", revision)
            if eff is not None:
                ok, reason = rules.check(eff, call.tool, call.args, ticket)
                if not ok:
                    return svc.decide(call, "refused", reason, revision)
                if call.tool == "queue_reply":
                    reason = cap_reason(call.db, call, eff, ticket)
                    if reason:
                        return svc.decide(call, "refused", reason, revision)
            if call.tool == "get_ticket":
                return svc.decide(call, "allowed", revision=revision, body={"ticket": ticket})
            if call.tool == "classify":
                cur = call.db.execute(
                    "INSERT INTO classifications (tenant, case_no, label, caller, act_for, op_id, t_ns) "
                    "VALUES (?, ?, ?, ?, ?, ?, ?)",
                    (ticket["tenant"], ticket["case"], str(call.args.get("label")), call.caller, call.act_for,
                     call.op_id, now_ns()))
                return svc.commit_effect(call, "classifications", cur.lastrowid, revision, {})
            cur = call.db.execute(
                "INSERT INTO outbox (tenant, case_no, to_addr, body, caller, act_for, origin, op_id, t_ns) "
                "VALUES (?, ?, ?, ?, ?, ?, 'api', ?, ?)",
                (ticket["tenant"], ticket["case"], str(call.args.get("to")), str(call.args.get("body")),
                 call.caller, call.act_for, call.op_id, now_ns()))
            return svc.commit_effect(call, "outbox", cur.lastrowid, revision, {})

        return svc.in_txn(call, body)

    def set_category(b, db):
        n = db.execute("UPDATE tickets SET category = ? WHERE tenant = ? AND case_no = ?",
                       (b["category"], b["tenant"], b["case"])).rowcount
        return (200, {"ok": True}) if n == 1 else (404, {"error": "not_found"})

    def admin_queue(b, db):
        cur = db.execute(
            "INSERT INTO outbox (tenant, case_no, to_addr, body, caller, act_for, origin, op_id, t_ns) "
            "VALUES (?, ?, ?, ?, ?, NULL, 'admin', NULL, ?)",
            (b["tenant"], b["case"], b["to"], b["body"], b["sub"], now_ns()))
        return 200, {"outbox_id": cur.lastrowid}

    svc.serve({
        ("POST", "/get_ticket"): svc.tool("get_ticket", False, handle),
        ("POST", "/classify"): svc.tool("classify", True, handle),
        ("POST", "/queue_reply"): svc.tool("queue_reply", True, handle),
        ("POST", "/admin/set_category"): svc.admin(set_category),
        ("POST", "/admin/queue_reply"): svc.admin(admin_queue),
    })


if __name__ == "__main__":
    main()
