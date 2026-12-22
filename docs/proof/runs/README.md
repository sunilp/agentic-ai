# Document agent runs, November 2026

The Document Intelligence Agent, run on 10 November 2026 with `claude-sonnet-5-5` on the [30 questions of the test set](../../../project/doc-intelligence-agent/evals/dataset.jsonl). What the results mean is on the [Lab's evidence page](https://agenticlab.sunilprakash.com/evidence/document-agent-seven-ways/).

| Folder | What it holds |
|---|---|
| `ref-sonnet55-2026-11` | Seven setups, one run each |
| `var-sonnet55-2026-11` | The workflow and the single agent, five runs each |
| `ref-sonnet55-2026-11-v22`, `var-sonnet55-2026-11-v22` | The same answers, scored again |

Each `.jsonl` file is one setup, with one answer on each line: the question, the answer, the passages it was given, every model call, tokens, cost, time and score. `RESULTS.md` is the run's own report. `manifest.json` records the model, the settings and a hash of every document the agent read.

## Why there are two copies

The first scorer read a `[source:` marker inside inline code as a citation, so it failed answers that only explained how citations are written. The second scorer leaves out markers inside code. No model was called again. `RESCORE.md` lists each score that changed: one in the main run and five in the repeats, all for the single agent, and all from wrong to right. The evidence page uses the second scores.

## Check the scores

```
python3 docs/proof/runs/check_scores.py
```

It scores every answer in the two `-v22` folders again and compares. It calls no model and needs only Python.

## What is not here

The run used a newer version of the agent than the one in this repo, so the commits named in the reports are not public yet.

`verifier_recall.jsonl` is a separate test: it plants an error in an answer and records whether the verifier finds it.
