"""Run the systems over the query set and record raw transcripts.

Usage:
    python -m labs.lab_001.run                 # full set, all four systems
    python -m labs.lab_001.run --limit 20      # first 20 queries (validation pass)
    python -m labs.lab_001.run --agent-model llama3.2:3b
    python -m labs.lab_001.run --systems router hierarchy

Records one JSON file per (system, query) under <runs-dir>/<system>/<id>.json plus a
<runs-dir>/manifest.json describing the configuration. Scoring is a separate stage
(evaluate.py) so it can replay from these transcripts.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import time
from pathlib import Path

from labs.lab_001 import dataset, systems
from labs.lab_001.systems import SYSTEMS
from src.shared.model_client import create_client

HERE = Path(__file__).parent


async def main() -> None:
    parser = argparse.ArgumentParser(description="Lab-001 run: router vs hierarchy, plus controls")
    parser.add_argument("--limit", type=int, default=0, help="limit to first N queries (0 = all)")
    parser.add_argument("--provider", default="local", choices=["local", "anthropic"])
    parser.add_argument("--agent-model", default="llama3.2:3b")
    parser.add_argument("--effort", default="medium", help="Claude effort level (anthropic only)")
    parser.add_argument("--base-url", default="http://localhost:11434/v1")
    parser.add_argument("--systems", nargs="+", default=list(SYSTEMS), choices=list(SYSTEMS))
    parser.add_argument("--runs-dir", default="runs", help="output dir, relative to this lab")
    parser.add_argument(
        "--tool-turns", default="fixed", choices=["fixed", "legacy"],
        help="legacy reproduces the June 2026 tool loop",
    )
    args = parser.parse_args()
    systems.TOOL_TURNS = args.tool_turns

    data = dataset.load()
    queries = data["queries"]
    if args.limit:
        queries = queries[: args.limit]

    if args.provider == "local":
        client = create_client("local", model_name=args.agent_model, base_url=args.base_url)
    else:
        if args.tool_turns != "fixed":
            raise SystemExit("the legacy tool loop is local-only; the Anthropic API rejects it")
        from labs.lab_001.claude_client import ClaudeClient  # needs the anthropic SDK

        client = ClaudeClient(args.agent_model, effort=args.effort)

    runs_dir = HERE / args.runs_dir
    runs_dir.mkdir(exist_ok=True)
    for system in args.systems:
        (runs_dir / system).mkdir(exist_ok=True)

    started = time.time()
    print(
        f"[run] {len(queries)} queries, {args.provider}:{args.agent_model}, "
        f"tool_turns={args.tool_turns}, systems={args.systems}"
    )
    errors = 0
    for i, q in enumerate(queries):
        qid, query, cat = q["id"], q["query"], q["category"]
        summary = []
        for system in args.systems:
            out = runs_dir / system / f"{qid}.json"
            if out.exists():  # resumable: never re-spend a completed call
                summary.append(f"{system}=cached")
                continue
            try:
                res = await SYSTEMS[system](client, query, qid, cat)
            except Exception as exc:  # one bad query must not abort an unattended batch
                errors += 1
                summary.append(f"{system}=ERROR({exc})")
                continue
            out.write_text(res.model_dump_json(indent=2))
            summary.append(f"{system}={res.model_calls}c/{res.total_tokens}t")
        print(f"  [{i + 1}/{len(queries)}] {qid} {cat:<10} " + " ".join(summary), flush=True)

    manifest = {
        "provider": args.provider,
        "agent_model": args.agent_model,
        "base_url": args.base_url if args.provider == "local" else None,
        "effort": args.effort if args.provider == "anthropic" else None,
        "refusals": getattr(client, "refusals", None),
        "systems": args.systems,
        "tool_turns": args.tool_turns,
        "n_queries": len(queries),
        "errors": errors,
        "limit": args.limit,
        "dataset_meta": data["meta"],
        "started": started,
        "finished": time.time(),
        "duration_s": round(time.time() - started, 1),
    }
    (runs_dir / "manifest.json").write_text(json.dumps(manifest, indent=2))
    print(f"[run] done in {manifest['duration_s']}s, {errors} errors; transcripts in {runs_dir}")


if __name__ == "__main__":
    asyncio.run(main())
