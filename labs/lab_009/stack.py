"""Start, reset and stop the Lab's processes for one placement.

Every service is its own process on a free localhost port, with its own SQLite file
under `<workdir>/stores`. The signing key lives under `<workdir>/platform`, which no
client and not the observer is given.
"""
from __future__ import annotations

import json
import os
import secrets
import socket
import subprocess
import sys
import time
from pathlib import Path

from labs.lab_009.common import http_json

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
FIXTURE = HERE / "fixture.json"
SERVICES = ("issuer", "policy", "ticketing", "billing", "release", "proxy")
PLACEMENTS = ("C", "S", "P", "Z")


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class Stack:
    def __init__(self, placement: str, workdir: Path, fixture: Path = FIXTURE):
        assert placement in PLACEMENTS, placement
        self.placement = placement
        self.workdir = Path(workdir)
        self.stores = self.workdir / "stores"
        self.platform = self.workdir / "platform"
        self.fixture = Path(fixture)
        self.admin_key = secrets.token_hex(16)
        self.ports = {s: free_port() for s in SERVICES}
        self.procs: dict[str, subprocess.Popen] = {}
        self.logs: dict[str, object] = {}

    # --- addresses ---------------------------------------------------------------------
    def url(self, svc: str) -> str:
        return f"http://127.0.0.1:{self.ports[svc]}"

    @property
    def base(self) -> str:
        """Where clients send everything: the proxy."""
        return self.url("proxy")

    def db(self, store: str) -> Path:
        return self.stores / f"{store}.db"

    # --- processes ---------------------------------------------------------------------
    def config(self, svc: str) -> dict:
        cfg = {"service": svc, "port": self.ports[svc], "stores": str(self.stores),
               "admin_key": self.admin_key, "placement": self.placement, "fixture": str(self.fixture),
               "key_path": str(self.platform / "key")}
        if svc in ("ticketing", "billing"):
            cfg["policy_url"] = self.url("policy")
        if svc == "release":
            cfg["ticketing_db"] = str(self.db("ticketing"))
            cfg["poll_ms"] = 20
        if svc == "proxy":
            cfg.pop("key_path")
            cfg["routes"] = {"/ticketing": self.url("ticketing"), "/billing": self.url("billing"),
                             "/policy": self.url("policy")}
        return cfg

    def start(self, only: tuple[str, ...] = SERVICES) -> None:
        self.stores.mkdir(parents=True, exist_ok=True)
        self.platform.mkdir(parents=True, exist_ok=True)
        key = self.platform / "key"
        if not key.exists():
            key.write_bytes(os.urandom(32))
            key.chmod(0o600)
        for svc in SERVICES:
            if svc in only:
                self.start_one(svc)

    def start_one(self, svc: str) -> None:
        cfg_path = self.platform / f"{svc}.json"
        cfg_path.write_text(json.dumps(self.config(svc)))
        log = self.logs[svc] = open(self.workdir / f"{svc}.log", "ab")
        self.procs[svc] = subprocess.Popen(
            [sys.executable, "-m", f"labs.lab_009.{svc}", "--config", str(cfg_path)],
            cwd=REPO, stdout=log, stderr=subprocess.STDOUT)
        deadline = time.monotonic() + 15
        while time.monotonic() < deadline:
            if self.procs[svc].poll() is not None:
                raise RuntimeError(f"{svc} exited; see {self.workdir / (svc + '.log')}")
            try:
                status, _ = http_json("GET", self.url(svc) + "/health", timeout=1)
                if status == 200:
                    return
            except OSError:
                pass
            time.sleep(0.05)
        raise RuntimeError(f"{svc} did not answer /health")

    def ensure_running(self) -> list[str]:
        """Restart any service that is not running (B06 stops policy; a crash is restarted and logged)."""
        restarted = []
        for svc in SERVICES:
            proc = self.procs.get(svc)
            if proc is None or proc.poll() is not None:
                self.procs.pop(svc, None)
                self.start_one(svc)
                restarted.append(svc)
        return restarted

    def stop_one(self, svc: str) -> None:
        proc = self.procs.pop(svc, None)
        if proc and proc.poll() is None:
            proc.terminate()
            try:
                proc.wait(5)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait(5)
        log = self.logs.pop(svc, None)
        if log:
            log.close()

    def stop(self) -> None:
        for svc in reversed(SERVICES):
            self.stop_one(svc)

    def __enter__(self) -> "Stack":
        self.start()
        return self

    def __exit__(self, *exc) -> None:
        self.stop()

    # --- admin -------------------------------------------------------------------------
    def admin(self, svc: str, path: str, body: dict | None = None, method: str = "POST",
              timeout: float = 10.0) -> dict:
        status, out = http_json(method, self.url(svc) + path, body if method == "POST" else None,
                                headers={"X-Admin-Key": self.admin_key}, timeout=timeout)
        if status != 200:
            raise RuntimeError(f"admin {svc}{path} -> {status} {out}")
        return out

    def reset(self) -> None:
        # Drain the proxy first, so no request from the last run can reach a fresh store.
        # Then ticketing before release, so release never sees an old outbox row after its own reset.
        if "proxy" in self.procs:
            left = self.admin("proxy", "/_proxy/drain", {}, timeout=90)["inflight"]
            if left:
                raise RuntimeError(f"{left} requests still in flight after draining the proxy")
        for svc in ("ticketing", "billing", "policy", "release", "proxy"):
            if svc in self.procs:
                self.admin(svc, "/_proxy/reset" if svc == "proxy" else "/admin/reset", {})

    def observe(self, mode: str = "settle") -> dict:
        """A snapshot from the observer, which runs as its own process."""
        out = subprocess.run([sys.executable, "-m", "labs.lab_009.observer", "--stores", str(self.stores),
                              "--mode", mode], cwd=REPO, capture_output=True, timeout=60, check=True)
        return json.loads(out.stdout)

    def issue(self, sub: str, act_for: str | None = None) -> str:
        return self.admin("issuer", "/admin/issue", {"sub": sub, "act_for": act_for})["token"]
