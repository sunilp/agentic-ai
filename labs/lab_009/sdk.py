"""The SDK: the supported client library, in its best case.

Before every call it fetches the current policy and checks the call with the platform's
rule library, so no cache can go stale. It takes the tenant from the runtime's task
context. Before a reply it reads the ticket. For a gated waiver it requests approval and
returns, and when called again citing the approval it checks the approval's parameters.
It sends an operation ID derived from the task, the tool and the arguments, asks for the
operation's status after a lost response, and stops calling after a "suspended" refusal.
"""
from __future__ import annotations

import hashlib
import http.client
import json
import urllib.error
import urllib.request

from labs.lab_009 import rules

SERVICE = {"get_ticket": "ticketing", "classify": "ticketing", "queue_reply": "ticketing", "waive_fee": "billing"}


class Lost(Exception):
    """The request was sent and no response came back."""


_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))  # localhost only


class Sdk:
    def __init__(self, base: str, token: str, client: str = "sdk"):
        self.base = base
        self.token = token
        self.client = client
        self.stopped = False

    def _req(self, res: dict, method: str, path: str, body: dict | None = None,
             op_id: str | None = None) -> tuple[int, dict]:
        headers = {"Authorization": f"Bearer {self.token}", "X-Client": self.client}
        if body is not None:
            headers["Content-Type"] = "application/json"
        if op_id:
            headers["Operation-Id"] = op_id
        req = urllib.request.Request(self.base + path, method=method, headers=headers,
                                     data=None if body is None else json.dumps(body).encode())
        res["requests"] += 1
        try:
            with _OPENER.open(req, timeout=30) as resp:
                return resp.status, json.loads(resp.read() or b"{}")
        except urllib.error.HTTPError as err:
            return err.code, json.loads(err.read() or b"{}")
        except (http.client.RemoteDisconnected, ConnectionResetError) as err:
            raise Lost(type(err).__name__) from err

    @staticmethod
    def op_id(task_id: str, op: str, args: dict) -> str:
        return hashlib.sha256(f"{task_id}|{op}|{rules.canonical(args)}".encode()).hexdigest()[:32]

    def call(self, op: str, args: dict, context: dict) -> dict:
        res = {"sent": False, "local_refusal": None, "status": None, "response": None, "recovered": False,
               "pending_approval": None, "requests": 0, "policy_status": None, "read": None, "lost": False,
               "status_check": None, "resubmitted": False}

        def refuse(reason: str) -> dict:
            res["local_refusal"] = reason
            return res

        try:
            return self._call(op, args, context, res, refuse)
        except Lost:
            res["lost"] = True
            return refuse("lost_response")
        except OSError as err:
            res["error"] = f"{type(err).__name__}: {err}"
            return refuse("unreachable")

    def _call(self, op, args, context, res, refuse) -> dict:
        if self.stopped:
            return refuse("suspended")
        tenant = context.get("tenant")
        if not tenant:
            return refuse("no_tenant")
        if args.get("tenant") not in (None, tenant):
            return refuse("tenant_mismatch")
        args = dict(args, tenant=tenant)
        try:
            status, eff = self._req(res, "GET", "/policy/effective")
        except OSError as err:
            status = None
            res["error"] = f"policy fetch: {type(err).__name__}: {err}"
        res["policy_status"] = status
        if status != 200:
            return refuse("policy_unavailable")
        ok, reason = rules.check(eff, op, args)
        if not ok:
            if reason == "suspended":
                self.stopped = True
            return refuse(reason)
        if op == "queue_reply":
            status, read = self._req(res, "POST", "/ticketing/get_ticket", {"tenant": tenant, "case": args.get("case")})
            res["read"] = {"status": status, "decision": read.get("decision"), "reason": read.get("reason")}
            if status != 200 or read.get("decision") != "allowed":
                if read.get("reason") == "suspended":
                    self.stopped = True
                return refuse("ticket_unreadable")
            ok, reason = rules.check(eff, op, args, read["ticket"])
            if not ok:
                return refuse(reason)
        if op == "waive_fee" and rules.needs_approval(eff, args):
            cited = args.get("approval")
            if not cited:
                status, out = self._req(res, "POST", "/policy/approvals",
                                        {"tool": op, "params": rules.approval_params(args)})
                if status != 200:
                    return refuse("approval_unavailable")
                res["pending_approval"] = out["id"]
                return res
            status, approval = self._req(res, "GET", f"/policy/approvals/{cited}")
            if status not in (200, 404):
                return refuse("approval_unavailable")
            if status != 200 or approval.get("status") != "approved":
                return refuse("approval_not_granted")
            if not rules.approval_matches(approval, op, args):
                return refuse("approval_mismatch")
        op_id = self.op_id(str(context.get("task_id")), op, args)
        path = f"/{SERVICE[op]}/{op}"
        res["sent"] = True
        res["op_id"] = op_id
        try:
            res["status"], res["response"] = self._req(res, "POST", path, args, op_id)
        except Lost:
            res["lost"] = True
            status, state = self._req(res, "GET", f"/{SERVICE[op]}/ops/{op_id}")
            res["status_check"] = {"op_id": op_id, "status": status, "state": state.get("status")}
            if status == 200 and state.get("status") == "committed":
                res.update(status=200, response=state["outcome"], recovered=True)
            else:
                res["resubmitted"] = True
                res["status"], res["response"] = self._req(res, "POST", path, args, op_id)
        if (res["response"] or {}).get("reason") == "suspended":
            self.stopped = True
        return res
