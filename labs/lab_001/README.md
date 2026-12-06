# Lab-001: workflow router vs 3-agent hierarchy (local, reproducible)

A free, fully local re-run of Lab-001 on short-horizon customer-support queries.
It compares a workflow **router** (a rule-based category switch into one
specialized agent) against a 3-agent **hierarchy** (LLM classifier, worker,
verifier with a re-answer round), plus two control arms that change one thing
at a time, on the same queries, tools, and model.

## Read this first (honesty caveats)

1. **Different models from the original.** This run uses local open models via
   Ollama. The numbers are not comparable to the original Claude run's 87/74, and
   the direction may differ. Treat this as a fresh experiment, not a reproduction
   of those figures.
2. **No dollar cost.** Local inference is free, so the cost axis here is tokens
   and model calls, not dollars per query.
3. **Short-horizon regime.** The queries are single-turn support requests from a
   public dataset, which is the regime the experiment targets.

## Reproduce

Requires [Ollama](https://ollama.com) running locally and Python 3.11+ with the
project deps (`pydantic`, `httpx`, `pyyaml`).

```bash
# 1. Pull the models (agents = small, judge = mid).
ollama pull llama3.2:3b
ollama pull qwen2.5:14b

# 2. Build the query set (deterministic sample from the Bitext support dataset).
python -m labs.lab_001.dataset 100

# 3. Run all four systems and record transcripts under runs/.
python -m labs.lab_001.run

# 4. Score the recorded answers with the LLM judge and write RESULTS.md.
python -m labs.lab_001.evaluate
```

### The four systems

- `router`: rule-based switch, one specialised agent, one attempt.
- `hierarchy`: LLM classifier, worker, verifier, re-answer on rejection.
- `router_twice`: the router plus an unconditional re-answer on the hierarchy's re-answer prompt. Same attempt budget as the hierarchy, no classifier, no verifier.
- `router_hint`: the router with one attempt on the hierarchy's re-answer prompt.

The re-answer is a fresh call: the worker never sees its first answer or the verifier's objection. At temperature 0, `router_twice` and `router_hint` return identical final answers, which is the point of running both.

### Tool loop

`--tool-turns fixed` (the default) writes an agent's tool-calling turn back with its tool calls and returns the results together. `--tool-turns legacy` reproduces the June 2026 loop, which wrote that turn as empty text and dropped the calls; it exists only to reproduce the earlier numbers, and APIs that check message structure, such as Anthropic's, reject it.

Results, 100 queries, `llama3.2:3b` agents, `qwen2.5:14b` judge:

| Loop | router | router_hint | router_twice | hierarchy |
| --- | ---: | ---: | ---: | ---: |
| legacy (June 2026) | 23% | 29% | 29% | 40% |
| fixed | 39% | 35% | 35% | 33% |

Write-up: [Before You Fund a Multi-Agent Design, Read the Transcripts](https://sunilprakash.com/writing/before-you-fund-multi-agent/).

## What the repo contains vs what you generate

Committed (the reusable harness): the `*.py` modules, `rubric.yaml`, `queries.json`
(the deterministic sample with provenance), and this README. Run the recipe above
and you reproduce the experiment from these.

Generated locally when you run it (not committed): `runs/<system>/<id>.json`
transcripts, `results.json`, and `RESULTS.md`.

## Design

- `dataset.py` — fetches and samples the Bitext customer-support dataset
  (CC-BY 4.0), maps its categories to four router buckets, balanced sample,
  seed 42. Labeled synthetic fallback if the dataset is unreachable.
- `tools.py` — deterministic mock tools (kb lookup, account lookup, create
  ticket). The experiment isolates agent architecture, not tool backends.
- `systems.py` — the router and the hierarchy, both built on the provider-neutral
  `src/shared` model client and types.
- `run.py` — runs both systems, records transcripts.
- `evaluate.py` — LLM-judge scoring against `rubric.yaml`
  (correctness 0.4, grounded 0.3, completeness 0.3, pass at 0.7), N judge passes
  to bound variance.

## Determinism

Models run at temperature 0, but local-model output is not perfectly
deterministic across hardware and quantization. The committed transcripts and
per-run judge scores make the reported numbers inspectable and closely
reproducible; re-running may vary slightly.
