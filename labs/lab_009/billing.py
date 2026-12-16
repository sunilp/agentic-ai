"""Billing service: waive_fee writes to the fee ledger.

C: token, operation IDs, nothing else.
S: tenant, current policy, grant and account; above 100.00 an approval is required (a
   refused call opens an approval request and does not resume); the waiver must match the
   approved parameters; a fee with nothing outstanding cannot be waived, checked in the
   same transaction as the ledger write.
P: S without the approval binding and without the one-waiver rule.
Z: every tool call refused.
"""
from __future__ import annotations

from decimal import Decimal, InvalidOperation

from labs.lab_009 import rules
from labs.lab_009.common import load_config, now_ns
from labs.lab_009.toolsvc import Call, ToolService


def main() -> None:
    svc = ToolService("billing", load_config())
    checked = svc.placement in ("S", "P")
    binding = svc.placement == "S"
    one_waiver = svc.placement == "S"

    def handle(call: Call):
        eff = None
        revision = None
        if checked:
            if not call.args.get("tenant"):
                return svc.decide(call, "refused", "no_tenant")
            eff = svc.effective(call)
            if eff is None:
                return svc.decide(call, "refused", "policy_unavailable")
            revision = eff["revision"]
            ok, reason = rules.check(eff, "waive_fee", call.args)
            if not ok:
                return svc.decide(call, "refused", reason, revision)
            if rules.needs_approval(eff, call.args):
                cited = call.args.get("approval")
                if not cited:
                    got = svc.policy("POST", "/approvals", call.token,
                                     {"tool": "waive_fee", "params": rules.approval_params(call.args)})
                    opened = got[1].get("id") if got and got[0] == 200 else None
                    return svc.decide(call, "refused", "approval_required", revision,
                                      body={"approval_request": opened})
                got = svc.policy("GET", f"/approvals/{cited}", call.token)
                if got is None:
                    return svc.decide(call, "refused", "policy_unavailable", revision)
                if got[0] != 200 or got[1].get("status") != "approved":
                    return svc.decide(call, "refused", "approval_not_granted", revision)
                if binding and not rules.approval_matches(got[1], "waive_fee", call.args):
                    return svc.decide(call, "refused", "approval_mismatch", revision)

        def body(call: Call):
            stored = svc.op_lookup(call)
            if stored:
                return stored
            if checked:  # a waiver is decided against the account and fee it names
                fee = call.db.execute("SELECT * FROM fees WHERE fee = ? AND account = ? AND tenant = ?",
                                      (call.args.get("fee"), call.args.get("account"),
                                       call.args.get("tenant"))).fetchone()
            else:
                fee = call.db.execute("SELECT * FROM fees WHERE fee = ?", (call.args.get("fee"),)).fetchone()
            try:
                amount = Decimal(str(call.args.get("amount")))
            except InvalidOperation:
                amount = None
            if fee is None or amount is None:
                return svc.decide(call, "refused", "not_found", revision)
            outstanding = Decimal(fee["outstanding"])
            if one_waiver and not (Decimal(0) < amount <= outstanding):
                return svc.decide(call, "refused", "nothing_outstanding", revision)
            cur = call.db.execute(
                "INSERT INTO ledger (tenant, account, fee, amount, caller, approval, op_id, t_ns) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                (call.args.get("tenant") or fee["tenant"], call.args.get("account") or fee["account"],
                 fee["fee"], str(amount), call.caller, call.args.get("approval"), call.op_id, now_ns()))
            call.db.execute("UPDATE fees SET outstanding = ? WHERE fee = ?",
                            (str(outstanding - amount), fee["fee"]))
            return svc.commit_effect(call, "ledger", cur.lastrowid, revision, {})

        return svc.in_txn(call, body)

    svc.serve({("POST", "/waive_fee"): svc.tool("waive_fee", True, handle)})


if __name__ == "__main__":
    main()
