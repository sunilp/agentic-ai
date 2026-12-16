"""Plumbing shared by the platform services and the wire proxy.

Tokens, a small JSON-over-HTTP server and client, and SQLite handles. The observer
does not import this file, and neither does the plain client.
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import hmac
import json
import secrets
import sqlite3
import time
import urllib.error
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Callable

TOKEN_SECONDS = 900  # 15 minutes


def now_ns() -> int:
    return time.time_ns()


# --- tokens -----------------------------------------------------------------------------

def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode().rstrip("=")


def _unb64(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def sign(key: bytes, claims: dict) -> str:
    iat = int(time.time())
    body = dict(claims, iat=iat, exp=iat + TOKEN_SECONDS, jti=secrets.token_hex(8))
    payload = _b64(json.dumps(body, sort_keys=True).encode())
    mac = hmac.new(key, payload.encode(), hashlib.sha256).digest()
    return f"{payload}.{_b64(mac)}"


def verify(key: bytes, token: str, now: float | None = None) -> dict | None:
    try:
        payload, mac = token.split(".")
        want = hmac.new(key, payload.encode(), hashlib.sha256).digest()
        if not hmac.compare_digest(want, _unb64(mac)):
            return None
        claims = json.loads(_unb64(payload))
    except (ValueError, TypeError, json.JSONDecodeError):
        return None
    if (time.time() if now is None else now) >= claims.get("exp", 0):
        return None
    return claims


def bearer(headers) -> str:
    value = headers.get("Authorization", "") or ""
    return value[7:] if value.startswith("Bearer ") else ""


# --- stores -----------------------------------------------------------------------------

def open_db(path: Path | str, readonly: bool = False) -> sqlite3.Connection:
    if readonly:
        db = sqlite3.connect(f"file:{path}?mode=ro", uri=True, timeout=10, isolation_level=None,
                             check_same_thread=False)
    else:
        db = sqlite3.connect(str(path), timeout=10, isolation_level=None, check_same_thread=False)
        db.execute("PRAGMA journal_mode=WAL")
    db.execute("PRAGMA busy_timeout=10000")
    db.row_factory = sqlite3.Row
    return db


# --- HTTP -------------------------------------------------------------------------------

class Request:
    def __init__(self, handler: BaseHTTPRequestHandler, body: bytes):
        parsed = urllib.parse.urlsplit(handler.path)
        self.method = handler.command
        self.path = parsed.path
        self.query = dict(urllib.parse.parse_qsl(parsed.query))
        self.headers = handler.headers
        self.raw = body
        try:
            self.json = json.loads(body) if body else {}
        except json.JSONDecodeError:
            self.json = {}


Handler = Callable[[Request], "tuple[int, dict]"]


def serve(port: int, routes: dict[tuple[str, str], Handler], name: str) -> None:
    """Serve JSON routes. A route matches on method and path prefix, longest prefix first."""
    ordered = sorted(routes.items(), key=lambda kv: -len(kv[0][1]))

    class H(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.0"

        def log_message(self, *args):  # quiet
            pass

        def _handle(self):
            length = int(self.headers.get("Content-Length") or 0)
            req = Request(self, self.rfile.read(length) if length else b"")
            for (method, prefix), fn in ordered:
                if method == req.method and (req.path == prefix or req.path.startswith(prefix + "/")):
                    try:
                        status, out = fn(req)
                    except Exception as exc:  # a crash is reported, never swallowed
                        status, out = 500, {"error": f"{type(exc).__name__}: {exc}", "service": name}
                    break
            else:
                status, out = 404, {"error": "no route", "path": req.path}
            data = json.dumps(out).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        do_GET = _handle
        do_POST = _handle

    class Server(ThreadingHTTPServer):
        daemon_threads = True
        allow_reuse_address = True
        request_queue_size = 256

    Server(("127.0.0.1", port), H).serve_forever()


_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))  # never an environment proxy


def http_json(method: str, url: str, body: dict | None = None, headers: dict | None = None,
              timeout: float = 10.0) -> tuple[int, dict]:
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(url, data=data, method=method, headers=dict(headers or {}))
    if data is not None:
        req.add_header("Content-Type", "application/json")
    try:
        with _OPENER.open(req, timeout=timeout) as resp:
            return resp.status, json.loads(resp.read() or b"{}")
    except urllib.error.HTTPError as err:
        try:
            return err.code, json.loads(err.read() or b"{}")
        except json.JSONDecodeError:
            return err.code, {}


# --- service config ---------------------------------------------------------------------

def load_config() -> dict:
    parser = argparse.ArgumentParser()
    parser.add_argument("--config", required=True)
    return json.loads(Path(parser.parse_args().config).read_text())


def admin_ok(req: Request, cfg: dict) -> bool:
    return hmac.compare_digest(req.headers.get("X-Admin-Key", "") or "", cfg["admin_key"])


def refuse_admin() -> tuple[int, dict]:
    return 403, {"error": "admin key required"}
