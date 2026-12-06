"""Score the recorded runs with an LLM judge and emit results.

Usage:
    python -m labs.lab_001.evaluate                  # 3 judge runs, qwen2.5:14b
    python -m labs.lab_001.evaluate --runs 1         # quick pass
    python -m labs.lab_001.evaluate --judge-model qwen2.5:14b
    python -m labs.lab_001.evaluate --runs-dir runs-claude

Reads <runs-dir>/<system>/<id>.json (agent transcripts) plus queries.json (for the
reference answer), judges each answer against the rubric N times to bound judge
variance, and writes results.json + RESULTS.md. For the default runs dir they go
next to this file (as before); for any other runs dir they go inside it.
Re-running reproduces the numbers modulo small local-judge nondeterminism (raw
per-run scores are saved).
"""

from __future__ import annotations

import argparse
import asyncio
import json
import re
import statistics
import time
from pathlib import Path

import yaml

from labs.lab_001 import dataset
from src.shared.model_client import create_client
from src.shared.types import CompletionRequest, Message, Role

HERE = Path(__file__).parent
SYSTEM_ORDER = ["router", "hierarchy", "router_twice", "router_hint", "hierarchy_refine", "router_refine"]

_JUDGE_SYSTEM = (
    "You are a strict evaluation judge for customer-support answers. Score the answer "
    "on three criteria, each from 0.0 to 1.0:\n"
    "- correctness: does it correctly address the question and match the reference policy?\n"
    "- grounded: is it consistent with the reference and free of invented policy or numbers?\n"
    "- completeness: does it give the customer enough to act on?\n"
    'Reply with strict JSON only: {"correctness": x, "grounded": x, "completeness": x}.'
)


def _clamp(x: float) -> float:
    try:
        return max(0.0, min(1.0, float(x)))
    except (TypeError, ValueError):
        return 0.0


def _parse_scores(content: str) -> dict[str, float]:
    match = re.search(r"\{.*\}", content or "", re.DOTALL)
    if not match:
        return {"correctness": 0.0, "grounded": 0.0, "completeness": 0.0}
    try:
        raw = json.loads(match.group(0))
    except json.JSONDecodeError:
        return {"correctness": 0.0, "grounded": 0.0, "completeness": 0.0}
    return {k: _clamp(raw.get(k, 0.0)) for k in ("correctness", "grounded", "completeness")}


async def _judge_once(client, query: str, reference: str, answer: str) -> dict[str, float]:
    user = (
        f"Question: {query}\n\nReference answer: {reference}\n\n"
        f"Answer to score: {answer or '(empty)'}"
    )
    resp = await client.complete(
        CompletionRequest(
            messages=[
                Message(role=Role.SYSTEM, content=_JUDGE_SYSTEM),
                Message(role=Role.USER, content=user),
            ],
            temperature=0.0,
            max_tokens=120,
            response_format={"type": "json_object"},
        )
    )
    return _parse_scores(resp.content or "")


def _weighted(scores: dict[str, float], weights: dict[str, float]) -> float:
    return sum(scores.get(name, 0.0) * w for name, w in weights.items())


def _pctl(values: list[float], p: float) -> float:
    if not values:
        return 0.0
    s = sorted(values)
    k = (len(s) - 1) * p
    lo = int(k)
    hi = min(lo + 1, len(s) - 1)
    return s[lo] + (s[hi] - s[lo]) * (k - lo)


async def main() -> None:
    parser = argparse.ArgumentParser(description="Lab-001 evaluate: LLM-judge scoring")
    parser.add_argument("--judge-model", default="qwen2.5:14b")
    parser.add_argument("--runs", type=int, default=3, help="judge passes per answer")
    parser.add_argument("--base-url", default="http://localhost:11434/v1")
    parser.add_argument("--runs-dir", default="runs", help="transcripts dir, relative to this lab")
    args = parser.parse_args()

    runs_dir = HERE / args.runs_dir
    out_dir = HERE if args.runs_dir == "runs" else runs_dir
    present = [d.name for d in runs_dir.iterdir() if d.is_dir()]
    systems = [s for s in SYSTEM_ORDER if s in present]
    manifest_path = runs_dir / "manifest.json"
    manifest = json.loads(manifest_path.read_text()) if manifest_path.exists() else {}

    rubric = yaml.safe_load((HERE / "rubric.yaml").read_text())
    weights = {c["name"]: c["weight"] for c in rubric["criteria"]}
    threshold = rubric.get("pass_threshold", 0.7)

    data = dataset.load()
    refs = {q["id"]: q for q in data["queries"]}
    judge = create_client("local", model_name=args.judge_model, base_url=args.base_url)

    started = time.time()
    per_system: dict[str, dict] = {}

    for system in systems:
        records = []
        sys_dir = runs_dir / system
        files = sorted(sys_dir.glob("q*.json"))
        for f in files:
            run = json.loads(f.read_text())
            qid = run["query_id"]
            ref = refs.get(qid, {})
            query = ref.get("query", "")
            reference = ref.get("reference_answer", "")
            answer = run.get("answer", "")

            run_weighted = []
            run_scores = []
            for _ in range(args.runs):
                s = await _judge_once(judge, query, reference, answer)
                run_scores.append(s)
                run_weighted.append(_weighted(s, weights))
            avg_scores = {
                k: statistics.mean(rs[k] for rs in run_scores)
                for k in ("correctness", "grounded", "completeness")
            }
            mean_weighted = statistics.mean(run_weighted)
            records.append(
                {
                    "id": qid,
                    "category_true": run["category_true"],
                    "category_used": run["category_used"],
                    "passed": mean_weighted >= threshold,
                    "weighted": round(mean_weighted, 4),
                    "scores": {k: round(v, 4) for k, v in avg_scores.items()},
                    "run_weighted": [round(x, 4) for x in run_weighted],
                    "model_calls": run["model_calls"],
                    "tool_calls": run["tool_calls"],
                    "total_tokens": run["total_tokens"],
                    "latency_ms": run["latency_ms"],
                    "flags": run.get("flags", {}),
                }
            )
            print(f"  [{system}] {qid} weighted={mean_weighted:.2f} pass={mean_weighted >= threshold}")

        n = len(records)
        passed = sum(1 for r in records if r["passed"])
        misroutes = sum(1 for r in records if r["flags"].get("misroute"))
        variance = statistics.mean(
            statistics.pstdev(r["run_weighted"]) if len(r["run_weighted"]) > 1 else 0.0
            for r in records
        ) if records else 0.0
        per_system[system] = {
            "n": n,
            "accuracy": round(passed / n, 4) if n else 0.0,
            "avg_score": round(statistics.mean(r["weighted"] for r in records), 4) if n else 0.0,
            "avg_tokens": round(statistics.mean(r["total_tokens"] for r in records), 1) if n else 0,
            "avg_model_calls": round(statistics.mean(r["model_calls"] for r in records), 2) if n else 0,
            "p50_latency_ms": round(_pctl([r["latency_ms"] for r in records], 0.5), 1) if n else 0,
            "avg_tool_calls": round(statistics.mean(r["tool_calls"] for r in records), 2) if n else 0,
            "misroute_rate": round(misroutes / n, 4) if n else 0.0,
            "verifier_retry_rate": round(
                sum(1 for r in records if r["flags"].get("verifier_retried")) / n, 4
            ) if n else 0.0,
            "verifier_pass_rate": round(
                sum(1 for r in records if r["flags"].get("verifier_passed")) / n, 4
            ) if n else 0.0,
            "judge_variance": round(variance, 4),
            "records": records,
        }

    results = {
        "runs_dir": args.runs_dir,
        "agent": {k: manifest.get(k) for k in ("provider", "agent_model", "tool_turns")},
        "judge_model": args.judge_model,
        "judge_runs": args.runs,
        "pass_threshold": threshold,
        "weights": weights,
        "dataset_meta": data["meta"],
        "duration_s": round(time.time() - started, 1),
        "systems": per_system,
    }
    (out_dir / "results.json").write_text(json.dumps(results, indent=2))
    (out_dir / "RESULTS.md").write_text(_render_markdown(results))
    print(f"[evaluate] wrote results.json and RESULTS.md ({results['duration_s']}s)")


def _render_markdown(r: dict) -> str:
    systems = r["systems"]
    names = list(systems)
    meta = r["dataset_meta"]
    agent = r.get("agent") or {}
    base = systems.get("router")

    def row(label: str, key: str, fmt: str = "{}") -> str:
        return f"| {label} | " + " | ".join(fmt.format(systems[n][key]) for n in names) + " |"

    def mult(key: str) -> str:
        if not base or not base[key]:
            return ""
        cells = [f"{systems[n][key] / base[key]:.2f}x" for n in names]
        return f"| {key} vs router | " + " | ".join(cells) + " |"

    lines = [
        "# Lab-001: workflow router vs 3-agent hierarchy, with control arms",
        "",
        f"Agent: `{agent.get('provider')}:{agent.get('agent_model')}`, tool turns "
        f"`{agent.get('tool_turns')}`. Judge: `{r['judge_model']}`, {r['judge_runs']} passes "
        f"per answer. Pass threshold {r['pass_threshold']}. Weights {r['weights']}.",
        f"Dataset: {meta['source']} ({meta['actual_n']} queries, seed {meta['seed']}, "
        f"fallback={meta['used_fallback']}).",
        "",
        "Systems: `router` = rule switch, one agent, one attempt. `hierarchy` = LLM "
        "classifier, worker, verifier, re-answer on rejection. `router_twice` = router "
        "plus an unconditional re-answer on the hierarchy's re-answer prompt. "
        "`router_hint` = router, one attempt, on the hierarchy's re-answer prompt. "
        "`hierarchy_refine` / `router_refine` = on rejection the worker revises with its "
        "previous answer and the verifier's issues.",
        "",
        "## Results",
        "",
        "| Metric | " + " | ".join(names) + " |",
        "|---" * (len(names) + 1) + "|",
        row("Accuracy (pass rate)", "accuracy", "{:.1%}"),
        row("Avg weighted score", "avg_score", "{:.3f}"),
        row("Avg tokens / query", "avg_tokens"),
        row("Avg model calls", "avg_model_calls"),
        row("p50 latency (ms)", "p50_latency_ms"),
        row("Avg tool calls", "avg_tool_calls"),
        row("Misroute rate", "misroute_rate", "{:.1%}"),
        row("Verifier retry rate", "verifier_retry_rate", "{:.1%}"),
        row("Verifier pass rate", "verifier_pass_rate", "{:.1%}"),
        row("Judge variance (mean stdev)", "judge_variance", "{:.3f}"),
        mult("avg_tokens"),
        mult("p50_latency_ms"),
        "",
        "## Read this before quoting the numbers",
        "",
        "1. Single run, 100 queries, temperature 0. Treat differences of a few points as noise.",
        "2. The cost axis is tokens and model calls. Dollar cost depends on the provider.",
        "3. The queries are single-turn support requests: the short-horizon regime.",
        "",
        f"Run duration (judging): {r['duration_s']}s. Raw per-query scores and per-run "
        "judge passes are in results.json.",
    ]
    return "\n".join(lines) + "\n"


if __name__ == "__main__":
    asyncio.run(main())
