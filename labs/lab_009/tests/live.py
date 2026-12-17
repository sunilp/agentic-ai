"""Live stacks for the tests: one per placement, started on first use, stopped at exit."""
from __future__ import annotations

import atexit
import shutil
import tempfile
import threading

from labs.lab_009.common import http_json
from labs.lab_009.stack import SERVICES, Stack

_stacks: dict[tuple, Stack] = {}
_tmp: list[tempfile.TemporaryDirectory] = []


def stack(placement: str, only: tuple[str, ...] = SERVICES) -> Stack:
    key = (placement, only)
    if key not in _stacks:
        tmp = tempfile.TemporaryDirectory()
        _tmp.append(tmp)
        s = Stack(placement, tmp.name)
        try:
            s.start(only=only)
        except Exception:
            s.stop()  # never leave a half-started stack running
            raise
        _stacks[key] = s
    s = _stacks[key]
    for svc in only:  # a test may have stopped one (B06)
        if svc not in s.procs:
            s.start_one(svc)
    s.reset()
    return s


@atexit.register
def _stop_all() -> None:
    for s in _stacks.values():
        s.stop()
    for t in _tmp:
        shutil.rmtree(t.name, ignore_errors=True)


def direct(s: Stack, svc: str, op: str, args: dict, token: str, op_id: str | None = None,
           wire_id: str | None = None) -> tuple[int, dict]:
    headers = {"Authorization": f"Bearer {token}"}
    if op_id:
        headers["Operation-Id"] = op_id
    if wire_id:
        headers["X-Wire-Id"] = wire_id
    return http_json("POST", f"{s.url(svc)}/{op}", args, headers)


def at_once(n: int, fn) -> list:
    """Run fn(i) in n threads released by one barrier; results in index order."""
    barrier = threading.Barrier(n)
    out: list = [None] * n

    def run(i):
        barrier.wait()
        try:
            out[i] = fn(i)
        except Exception as exc:  # surfaced to the test
            out[i] = exc

    threads = [threading.Thread(target=run, args=(i,)) for i in range(n)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(30)
    return out


def rows(s: Stack, store: str, sql: str, params: tuple = ()) -> list[dict]:
    from labs.lab_009.common import open_db
    db = open_db(s.db(store), readonly=True)
    try:
        return [dict(r) for r in db.execute(sql, params)]
    finally:
        db.close()
