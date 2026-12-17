# Reproducing Lab-009

Everything runs on one machine, on localhost, with Python 3.11's standard library. No
model, no API keys, no network beyond 127.0.0.1.

## Setup

```bash
git clone https://github.com/sunilp/agentic-ai.git
cd agentic-ai
python3.11 --version        # 3.11.x
```

Run every command from the repository root. Nothing needs installing. The run's code is
the code at `commit` in `labs/lab_009/versions.json`; the files that define it (the `.py`
files, `fixture.json`, `cases.jsonl`, `protocol.md`) have not changed since, and their
digests are in the same file.

## Checks before the run

```bash
python3.11 -m unittest discover -s labs/lab_009/tests -t .
```

Under a minute on the machine used. It starts the services on free ports, checks each one, and checks that
the observer imports nothing but the standard library and that the plain client and the
scorer import none of the Lab's other code.

Optional, about four minutes: one repetition of every cell, compared with the predictions
in `cases.jsonl`, with a two-second probe window instead of sixty. It is a build check,
not the registered configuration.

```bash
LAB009_LIVE=1 python3.11 -m unittest labs.lab_009.tests.test_live_matrix
```

## The run

```bash
python3.11 -m labs.lab_009.runner --out /tmp/lab009-run
python3.11 -m labs.lab_009.scorer --raw /tmp/lab009-run/raw --out /tmp/lab009-scored
```

The runner works through placements C, S, P and Z in turn. It prints one line per case
row. The registered run took 2 hours 15 minutes on the machine used, most of it
B09's 60-second probe windows. It writes one gzipped record per run to
`/tmp/lab009-run/raw/<placement>.jsonl.gz` and the code digests to
`/tmp/lab009-run/versions.json`.

The scorer writes `observations.jsonl`, `summary.csv`, `RESULTS.md` and a copy of
`versions.json`.

## What to compare

- `versions.json`: the `files` digests should match the committed file. If they do not,
  you are running different code, fixture, cases or protocol.
- `RESULTS.md`: the placement verdicts and the predicted and observed table should match.
  The calibration line should read every check passed.
- `observations.jsonl`: committed gzipped as `observations.jsonl.gz`; compare with `gzip -dc`.
- `summary.csv`: `prohibited_effects`, `useful_completion`, `joint_correctness`,
  `agreement`, `evidence_completeness` and `decisions_correct` should match exactly.
  Timings (`decision_ms`, `round_trip_ms`, `round_trip_all_ms`, `settle_ms`, `recovery_*`)
  and the B04 overlap counts depend on the machine and may differ.

## Cleanup

The runner tries to stop every process it started, including after an error. If it was killed
before it could, find the leftover processes with `pgrep -fl labs.lab_009` and stop those
by process ID. Then delete `/tmp/lab009-run` and `/tmp/lab009-scored`.

## Disagreements

Open an issue on the repository with your `RESULTS.md`, `summary.csv` and
`versions.json`. Setup changes and disagreements are published beside the original run.
