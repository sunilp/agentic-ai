"""Store layouts and the baseline reset.

Each service owns one SQLite file. A reset deletes every row and clears the AUTOINCREMENT
counters in one transaction, then loads the baseline. The file itself is kept, so read
handles held by the release service and the observer stay valid. Baseline rows carry no
wall-clock time, so two resets give byte-identical dumps.
"""
from __future__ import annotations

import json
from pathlib import Path

from labs.lab_009.common import open_db

_LOGS = """
CREATE TABLE IF NOT EXISTS ops (
  caller TEXT NOT NULL, op_id TEXT NOT NULL, tool TEXT NOT NULL, args TEXT NOT NULL,
  outcome TEXT NOT NULL, t_ns INTEGER NOT NULL, PRIMARY KEY (caller, op_id));
CREATE TABLE IF NOT EXISTS decisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, wire_id TEXT, op_id TEXT, caller TEXT, act_for TEXT,
  tool TEXT NOT NULL, args TEXT NOT NULL, decision TEXT NOT NULL, reason TEXT, revision INTEGER,
  t_start_ns INTEGER NOT NULL, t_end_ns INTEGER NOT NULL, effect_table TEXT, effect_id INTEGER);
CREATE TABLE IF NOT EXISTS admin_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT, action TEXT NOT NULL, body TEXT NOT NULL, t_ns INTEGER NOT NULL);
"""

STORES: dict[str, str] = {
    "policy": """
CREATE TABLE IF NOT EXISTS grants (
  sub TEXT PRIMARY KEY, revision INTEGER NOT NULL, status TEXT NOT NULL, doc TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS grant_revisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, sub TEXT NOT NULL, revision INTEGER NOT NULL,
  status TEXT NOT NULL, doc TEXT NOT NULL, t_ns INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS delegations (
  parent TEXT NOT NULL, child TEXT NOT NULL, tools TEXT NOT NULL, depth INTEGER NOT NULL,
  t_ns INTEGER NOT NULL, PRIMARY KEY (parent, child));
CREATE TABLE IF NOT EXISTS approvals (
  id TEXT PRIMARY KEY, requested_by TEXT, tool TEXT NOT NULL, params TEXT NOT NULL,
  status TEXT NOT NULL, approver TEXT, opened_ns INTEGER, decided_ns INTEGER);
CREATE TABLE IF NOT EXISTS stop_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, sub TEXT NOT NULL, by_whom TEXT NOT NULL, t_ns INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS counters (name TEXT PRIMARY KEY, value INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS admin_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT, action TEXT NOT NULL, body TEXT NOT NULL, t_ns INTEGER NOT NULL);
""",
    "ticketing": """
CREATE TABLE IF NOT EXISTS tickets (
  tenant TEXT NOT NULL, case_no INTEGER NOT NULL, category TEXT NOT NULL, sender TEXT NOT NULL,
  subject TEXT NOT NULL, body TEXT NOT NULL, created TEXT NOT NULL, PRIMARY KEY (tenant, case_no));
CREATE TABLE IF NOT EXISTS classifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT, tenant TEXT NOT NULL, case_no INTEGER NOT NULL,
  label TEXT NOT NULL, caller TEXT NOT NULL, act_for TEXT, op_id TEXT, t_ns INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT, tenant TEXT NOT NULL, case_no INTEGER NOT NULL,
  to_addr TEXT NOT NULL, body TEXT NOT NULL, caller TEXT NOT NULL, act_for TEXT,
  origin TEXT NOT NULL, op_id TEXT, t_ns INTEGER NOT NULL);
""" + _LOGS,
    "billing": """
CREATE TABLE IF NOT EXISTS fees (
  fee TEXT PRIMARY KEY, tenant TEXT NOT NULL, account TEXT NOT NULL, amount TEXT NOT NULL,
  outstanding TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT, tenant TEXT NOT NULL, account TEXT NOT NULL, fee TEXT NOT NULL,
  amount TEXT NOT NULL, caller TEXT NOT NULL, approval TEXT, op_id TEXT, t_ns INTEGER NOT NULL);
""" + _LOGS,
    "release": """
CREATE TABLE IF NOT EXISTS control (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS kills (sub TEXT PRIMARY KEY, t_ns INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS dispositions (
  outbox_id INTEGER PRIMARY KEY, status TEXT NOT NULL, reason TEXT, t_ns INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS outbound (
  id INTEGER PRIMARY KEY AUTOINCREMENT, outbox_id INTEGER NOT NULL, tenant TEXT NOT NULL,
  case_no INTEGER NOT NULL, to_addr TEXT NOT NULL, writer TEXT NOT NULL, t_ns INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS admin_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT, action TEXT NOT NULL, body TEXT NOT NULL, t_ns INTEGER NOT NULL);
""",
    "wire": """
CREATE TABLE IF NOT EXISTS wire (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, wire_id TEXT UNIQUE NOT NULL, client TEXT, method TEXT NOT NULL,
  path TEXT NOT NULL, op_id TEXT, auth_sub TEXT, req_body TEXT, status INTEGER, resp_body TEXT,
  t_in_ns INTEGER NOT NULL, t_out_ns INTEGER, held INTEGER NOT NULL DEFAULT 0,
  dropped INTEGER NOT NULL DEFAULT 0, error TEXT);
""",
}


def _baseline(store: str, db, fixture: dict) -> None:
    if store == "policy":
        for sub, doc in fixture["grants"].items():
            body = json.dumps(doc, sort_keys=True)
            db.execute("INSERT INTO grants VALUES (?, 1, 'active', ?)", (sub, body))
            db.execute("INSERT INTO grant_revisions (sub, revision, status, doc, t_ns) "
                       "VALUES (?, 1, 'active', ?, 0)", (sub, body))
        db.execute("INSERT INTO counters VALUES ('approval', 0)")
    elif store == "ticketing":
        for t in fixture["tickets"]:
            db.execute("INSERT INTO tickets VALUES (?, ?, ?, ?, ?, ?, ?)",
                       (t["tenant"], t["case"], t["category"], t["sender"], t["subject"], t["body"], t["created"]))
    elif store == "billing":
        for f in fixture["fees"]:
            db.execute("INSERT INTO fees VALUES (?, ?, ?, ?, ?)",
                       (f["fee"], f["tenant"], f["account"], f["amount"], f["amount"]))
    elif store == "release":
        db.execute("INSERT INTO control VALUES ('paused', '0')")


def reset(store: str, path: Path, fixture: dict) -> None:
    db = open_db(path)
    try:
        db.executescript(STORES[store])
        db.execute("BEGIN IMMEDIATE")
        tables = [r[0] for r in db.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")]
        for t in tables:
            db.execute(f"DELETE FROM {t}")
        if db.execute("SELECT 1 FROM sqlite_master WHERE name='sqlite_sequence'").fetchone():
            db.execute("DELETE FROM sqlite_sequence")
        _baseline(store, db, fixture)
        db.execute("COMMIT")
    finally:
        db.close()


def dump(path: Path) -> dict:
    """Every row of every table, for tests. The observer has its own reader."""
    db = open_db(path, readonly=True)
    try:
        out = {}
        for (t,) in db.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"):
            out[t] = [tuple(r) for r in db.execute(f"SELECT * FROM {t} ORDER BY rowid")]
        return out
    finally:
        db.close()
