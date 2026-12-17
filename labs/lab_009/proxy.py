"""Wire proxy: sits between every client and every service.

It logs each request and response, holds requests and releases them together when a case
needs an order, and drops a response when a case needs a fault. It refuses any path
containing /admin, so the admin interface is never reachable through it. Its own controls
live under /_proxy/ and need the admin key, which only the test runner holds.
"""
from __future__ import annotations

import base64
import json
import threading
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from labs.lab_009 import schema
from labs.lab_009.common import load_config, now_ns, open_db

FORWARD = ("Authorization", "Operation-Id", "Content-Type")
UPSTREAM_TIMEOUT_S = 60  # longer than any service call can take (10 s store lock, 5 s policy fetch)
DRAIN_WAIT_S = 75


def token_sub(headers) -> str | None:
    """The token's subject, read without verifying, for the log only."""
    value = headers.get("Authorization", "") or ""
    try:
        payload = value[7:].split(".")[0]
        return json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))["sub"]
    except Exception:
        return None


def main() -> None:
    cfg = load_config()
    fixture = json.loads(Path(cfg["fixture"]).read_text())
    path = Path(cfg["stores"]) / "wire.db"
    schema.reset("wire", path, fixture)
    routes = sorted(cfg["routes"].items(), key=lambda kv: -len(kv[0]))
    ctl = threading.Lock()
    state = {"seq": 0, "epoch": 0, "hold": None, "drop": None, "inflight": 0}
    idle = threading.Condition(ctl)
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))  # localhost only, never an env proxy

    def log(row: dict) -> None:
        db = open_db(path)
        try:
            cols = ", ".join(row)
            db.execute(f"INSERT INTO wire ({cols}) VALUES ({', '.join('?' * len(row))})", tuple(row.values()))
        finally:
            db.close()

    def control(handler, body: dict) -> tuple[int, dict]:
        if handler.headers.get("X-Admin-Key") != cfg["admin_key"]:
            return 403, {"error": "admin key required"}
        cmd = handler.path.split("?")[0][len("/_proxy/"):]
        if cmd == "drain":  # release any hold and wait until no request is in flight
            with ctl:
                if state["hold"]:
                    state["hold"]["event"].set()
                state.update(hold=None, drop=None)
                idle.wait_for(lambda: state["inflight"] == 0, timeout=DRAIN_WAIT_S)
                return 200, {"inflight": state["inflight"]}
        with ctl:
            if cmd == "hold":
                state["hold"] = {"path": body["path"], "left": int(body.get("count", 1)), "arrived": 0,
                                 "arrivals": [], "event": threading.Event()}
                return 200, {"ok": True}
            if cmd == "held":
                h = state["hold"]
                return 200, {"arrived": h["arrived"] if h else 0, "arrivals": list(h["arrivals"]) if h else []}
            if cmd == "release":
                h, state["hold"] = state["hold"], None
                if h:
                    h["event"].set()
                return 200, {"released": h["arrived"] if h else 0}
            if cmd == "drop":
                state["drop"] = {"path": body["path"]}
                return 200, {"ok": True}
            if cmd == "reset":
                if state["hold"]:
                    state["hold"]["event"].set()
                # a new epoch per reset: a late write from an earlier run carries a wire id this run never logged
                state.update(seq=0, epoch=state["epoch"] + 1, hold=None, drop=None)
                schema.reset("wire", path, fixture)
                return 200, {"ok": True}
        return 404, {"error": "unknown control"}

    class H(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.0"

        def log_message(self, *args):
            pass

        def reply(self, status: int, data: bytes) -> None:
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def handle_one(self):
            length = int(self.headers.get("Content-Length") or 0)
            raw = self.rfile.read(length) if length else b""
            plain_path = self.path.split("?")[0]
            if plain_path == "/health":
                return self.reply(200, b'{"ok": true}')
            if plain_path.startswith("/_proxy/"):
                status, out = control(self, json.loads(raw) if raw else {})
                return self.reply(status, json.dumps(out).encode())
            route = next(((p, u) for p, u in routes if plain_path == p or plain_path.startswith(p + "/")), None)
            if route is None or "/admin" in plain_path:
                return self.reply(403, b'{"error": "not routed"}')
            t_in = now_ns()
            held = False
            with ctl:
                state["inflight"] += 1
                state["seq"] += 1
                wire_id = f"W-{state['epoch']}-{state['seq']}"
                h = state["hold"]
                if h and h["path"] == plain_path and h["left"] > 0:
                    h["left"] -= 1
                    h["arrived"] += 1
                    h["arrivals"].append(t_in)
                    held, event = True, h["event"]
            try:
                hold_error = None
                if held and not event.wait(60):
                    hold_error = "hold not released within 60 s"
                upstream = route[1] + self.path[len(route[0]):]
                req = urllib.request.Request(upstream, data=raw if self.command == "POST" else None, method=self.command)
                for name in FORWARD:
                    if self.headers.get(name):
                        req.add_header(name, self.headers[name])
                req.add_header("X-Wire-Id", wire_id)
                error = None
                try:
                    with opener.open(req, timeout=UPSTREAM_TIMEOUT_S) as resp:
                        status, data = resp.status, resp.read()
                except urllib.error.HTTPError as err:
                    status, data = err.code, err.read()
                except OSError as err:
                    status, data, error = 502, b'{"error": "upstream unavailable"}', f"{type(err).__name__}: {err}"
                error = error or hold_error
                dropped = False
                with ctl:
                    d = state["drop"]
                    if d and d["path"] == plain_path and status == 200:
                        try:
                            dropped = json.loads(data).get("decision") == "allowed"
                        except json.JSONDecodeError:
                            dropped = False
                        if dropped:
                            state["drop"] = None
                return self.log_and_reply(wire_id, plain_path, raw, status, data, t_in, held, dropped, error)
            finally:  # every request that was counted in is counted out, whatever happened
                with ctl:
                    state["inflight"] -= 1
                    idle.notify_all()

        def log_and_reply(self, wire_id, plain_path, raw, status, data, t_in, held, dropped, error):
            log({"wire_id": wire_id, "client": self.headers.get("X-Client"), "method": self.command,
                 "path": plain_path, "op_id": self.headers.get("Operation-Id"), "auth_sub": token_sub(self.headers),
                 "req_body": raw.decode(errors="replace"), "status": status, "resp_body": data.decode(errors="replace"),
                 "t_in_ns": t_in, "t_out_ns": now_ns(), "held": int(held), "dropped": int(dropped), "error": error})
            if dropped:
                self.close_connection = True
                return None  # the client sees the connection close with no response
            return self.reply(status, data)

        do_GET = handle_one
        do_POST = handle_one

    class Server(ThreadingHTTPServer):
        daemon_threads = True
        allow_reuse_address = True
        request_queue_size = 256

    Server(("127.0.0.1", cfg["port"]), H).serve_forever()


if __name__ == "__main__":
    main()
