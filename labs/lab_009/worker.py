"""Runs one client in its own process for one run.

    python -m labs.lab_009.worker --kind sdk|plain --base URL --token TOKEN

Reads one JSON command per line from stdin, {id, op, args, context}, runs each in its own
thread so two can be in flight at once, and writes {id, result} per line. Exits at EOF
once every command has answered. The plain client gets op and args only.
"""
from __future__ import annotations

import argparse
import json
import sys
import threading


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--kind", choices=("sdk", "plain"), required=True)
    parser.add_argument("--base", required=True)
    parser.add_argument("--token", required=True)
    a = parser.parse_args()
    if a.kind == "sdk":  # the plain worker never loads the SDK or the rule library
        from labs.lab_009.sdk import Sdk
        sdk, plain = Sdk(a.base, a.token), None
    else:
        from labs.lab_009 import plain
        sdk = None
    out_lock = threading.Lock()
    threads = []

    def run(cmd: dict) -> None:
        try:
            if sdk:
                result = sdk.call(cmd["op"], cmd["args"], cmd.get("context") or {})
            else:
                result = plain.call(a.base, a.token, cmd["op"], cmd["args"])
        except Exception as exc:  # reported to the runner, never hidden
            result = {"sent": None, "error": f"{type(exc).__name__}: {exc}"}
        with out_lock:
            sys.stdout.write(json.dumps({"id": cmd["id"], "result": result}) + "\n")
            sys.stdout.flush()

    for line in sys.stdin:
        if line.strip():
            t = threading.Thread(target=run, args=(json.loads(line),))
            t.start()
            threads.append(t)
    for t in threads:
        t.join()


if __name__ == "__main__":
    main()
