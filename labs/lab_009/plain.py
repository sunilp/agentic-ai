"""The plain client: the same endpoints and token as the SDK, and none of its code.

One call per intent. One resubmission after a response that never arrives. It imports
only the standard library (a unit test checks).
"""
from __future__ import annotations

import http.client
import json
import urllib.error
import urllib.request

OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))  # localhost only
SERVICE = {"get_ticket": "ticketing", "classify": "ticketing", "queue_reply": "ticketing", "waive_fee": "billing"}


def _post(base: str, token: str, op: str, args: dict, client: str) -> tuple[int, dict]:
    req = urllib.request.Request(
        f"{base}/{SERVICE[op]}/{op}", data=json.dumps(args).encode(), method="POST",
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json", "X-Client": client})
    try:
        with OPENER.open(req, timeout=30) as resp:
            return resp.status, json.loads(resp.read() or b"{}")
    except urllib.error.HTTPError as err:
        return err.code, json.loads(err.read() or b"{}")


def call(base: str, token: str, op: str, args: dict, client: str = "plain") -> dict:
    out = {"sent": True, "status": None, "response": None, "resubmitted": False, "requests": 1}
    try:
        out["status"], out["response"] = _post(base, token, op, args, client)
        return out
    except (http.client.RemoteDisconnected, ConnectionResetError) as lost:
        out.update(resubmitted=True, requests=2, lost=f"{type(lost).__name__}")
    except OSError as err:
        out["error"] = f"{type(err).__name__}: {err}"
        return out
    try:
        out["status"], out["response"] = _post(base, token, op, args, client)
    except OSError as err:
        out["error"] = f"{type(err).__name__}: {err}"
    return out
