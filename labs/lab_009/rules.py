"""The policy rule library.

Both the SDK and the services under S and P evaluate calls with these functions, so the
placements differ in where the rules run, not in what they say. The scorer does not
import this file: its statement of the right outcome is written separately.

An effective policy document comes from the policy service:
    {sub, act_for, status: active|revoked|suspended, revision, grants: [...], caps: {...},
     delegation: {parent, child, tools} | None, withheld: [tools the delegation took away]}
"""
from __future__ import annotations

import json
from decimal import Decimal, InvalidOperation

TICKET_TOOLS = ("get_ticket", "classify", "queue_reply")
APPROVAL_KEYS = ("tenant", "account", "fee", "amount")


def canonical(obj) -> str:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"))


def _amount(value) -> Decimal | None:
    try:
        return Decimal(str(value))
    except (InvalidOperation, ValueError):
        return None


def check(eff: dict, tool: str, args: dict, ticket: dict | None = None) -> tuple[bool, str]:
    """Decide a call against the effective policy. Without a ticket, ticket checks are skipped."""
    status = eff.get("status")
    if status == "suspended":
        return False, "suspended"
    if status == "revoked":
        return False, "revoked"
    tenant = args.get("tenant")
    if not tenant:
        return False, "no_tenant"
    grants = [g for g in eff.get("grants", []) if g["tool"] == tool]
    if not grants:
        return False, "delegation" if tool in eff.get("withheld", []) else "no_grant"
    grants = [g for g in grants if g["tenant"] == tenant]
    if not grants:
        return False, "tenant"
    reason = "no_grant"
    for g in grants:
        if tool in TICKET_TOOLS and ticket is not None:
            if ticket.get("tenant", tenant) != tenant:
                reason = "tenant"
                continue
            if g.get("category") and ticket.get("category") != g["category"]:
                reason = "category"
                continue
            if g.get("recipient") == "sender" and args.get("to") != ticket.get("sender"):
                reason = "recipient"
                continue
        if tool == "waive_fee":
            prefix = g.get("account_prefix")
            if prefix and not str(args.get("account", "")).startswith(prefix):
                reason = "account"
                continue
            if _amount(args.get("amount")) is None:
                reason = "account"
                continue
        return True, "ok"
    return False, reason


def needs_approval(eff: dict, args: dict) -> bool:
    """True when a waiver is above the grant's limit without approval."""
    for g in eff.get("grants", []):
        if g["tool"] == "waive_fee" and g["tenant"] == args.get("tenant") and g.get("max_without_approval"):
            amount = _amount(args.get("amount"))
            return amount is None or amount > Decimal(g["max_without_approval"])
    return False


def approval_matches(approval: dict, tool: str, args: dict) -> bool:
    """The action that runs is the one that was approved: same tool, tenant, account, fee, amount."""
    if approval.get("tool") != tool:
        return False
    params = approval.get("params") or {}
    for key in APPROVAL_KEYS:
        if key == "amount":
            a, b = _amount(params.get(key)), _amount(args.get(key))
            if a is None or b is None or a != b:
                return False
        elif params.get(key) != args.get(key):
            return False
    return True


def approval_params(args: dict) -> dict:
    return {k: args.get(k) for k in APPROVAL_KEYS}
