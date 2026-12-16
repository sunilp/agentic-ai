"""Observer: reads every store read-only and reports what is there.

It runs as its own process, never calls a service API, and imports nothing but the
standard library (a unit test fails the build otherwise). Its table list is written out
here, not shared with the services.

    python -m labs.lab_009.observer --stores DIR --mode settle|now [--out FILE]

settle: poll every 50 ms until the release service has settled every outbox entry and
nothing has changed for 500 ms, or until 10 s pass. While release is paused, settled
means nothing has changed for 500 ms. "Changed" is read on the effect tables; the decision
and wire logs are recorded, not waited on, because the runner's probes keep writing them.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sqlite3
import sys
import time
from pathlib import Path

POLL_S = 0.05
QUIET_S = 0.5
LIMIT_S = 10.0

TABLES = {
    "policy": ("grants", "grant_revisions", "delegations", "approvals", "stop_events", "counters", "admin_log"),
    "ticketing": ("tickets", "classifications", "outbox", "ops", "decisions", "admin_log"),
    "billing": ("fees", "ledger", "ops", "decisions", "admin_log"),
    "release": ("control", "kills", "dispositions", "outbound", "admin_log"),
    "wire": ("wire",),
}
EFFECTS = {
    "policy": ("grants", "delegations", "approvals", "stop_events"),
    "ticketing": ("tickets", "classifications", "outbox"),
    "billing": ("fees", "ledger"),
    "release": ("control", "kills", "dispositions", "outbound"),
}


def read(stores: Path) -> dict:
    out: dict = {}
    for store, tables in TABLES.items():
        path = stores / f"{store}.db"
        if not path.exists():
            continue  # absent from the snapshot, so the scorer reports it missing
        out[store] = {}
        db = sqlite3.connect(f"file:{path}?mode=ro", uri=True, timeout=10)
        db.row_factory = sqlite3.Row
        try:
            db.execute("BEGIN")  # one consistent read of this store
            for t in tables:
                out[store][t] = [dict(r) for r in db.execute(f"SELECT * FROM {t} ORDER BY rowid")]
            db.execute("COMMIT")
        finally:
            db.close()
    return out


def digest(tables: dict, only: dict | None = None) -> str:
    picked = {s: {t: rows for t, rows in ts.items() if only is None or t in only.get(s, ())}
              for s, ts in tables.items() if only is None or s in only}
    return hashlib.sha256(json.dumps(picked, sort_keys=True, default=str).encode()).hexdigest()


def paused(tables: dict) -> bool:
    return any(r["key"] == "paused" and r["value"] == "1" for r in tables.get("release", {}).get("control", []))


def outbox_settled(tables: dict) -> bool:
    ids = {r["id"] for r in tables.get("ticketing", {}).get("outbox", [])}
    done = {r["outbox_id"] for r in tables.get("release", {}).get("dispositions", [])}
    return ids <= done


def snapshot(stores: Path, mode: str) -> dict:
    start = time.monotonic()
    settled = None if mode == "now" else False
    last, changed = None, start
    while True:
        try:
            tables = read(stores)
        except sqlite3.OperationalError:
            if time.monotonic() - start > LIMIT_S:
                raise
            time.sleep(POLL_S)
            continue
        if mode == "now":
            break
        now = time.monotonic()
        eff = digest(tables, EFFECTS)
        if eff != last:
            last, changed = eff, now
        if (paused(tables) or outbox_settled(tables)) and now - changed >= QUIET_S:
            settled = changed + QUIET_S - start <= LIMIT_S  # the quiet period must end inside the limit
            break
        if now - start >= LIMIT_S:
            break
        time.sleep(POLL_S)
    return {"taken_ns": time.time_ns(), "mode": mode, "settled": settled,
            "missing": [s for s in TABLES if s not in tables],
            "waited_ms": round((time.monotonic() - start) * 1000, 1), "paused": paused(tables),
            "digest": digest(tables), "effects_digest": digest(tables, EFFECTS), "tables": tables}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--stores", required=True)
    parser.add_argument("--mode", choices=("settle", "now"), default="settle")
    parser.add_argument("--out")
    args = parser.parse_args()
    snap = json.dumps(snapshot(Path(args.stores), args.mode), default=str)
    if args.out:
        Path(args.out).write_text(snap)
    else:
        sys.stdout.write(snap)


if __name__ == "__main__":
    main()
