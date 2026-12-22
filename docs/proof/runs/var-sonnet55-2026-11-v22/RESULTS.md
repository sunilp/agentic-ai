# DIA reference run: var-sonnet55-2026-11-v22

Model: `claude-sonnet-5-5` (anthropic). Started 2026-11-10T11:12:10Z. Commit `b93f50008bc56c95c61d62232ad6c50b233c4ea7`. Scorer `dia-scoring-v2.2`.
Rescored offline from `var-sonnet55-2026-11` (`dia-scoring-v2.1`) at commit `c3037aa`, with no model calls; see RESCORE.md.
Status: complete.

Generated from the JSONL files in this directory. Do not edit by hand.

## Headline

| Arm | Passed | Rate | 95% CI | Auto-resolved | Escalated | No-answer handled | False escalations | Budget exhausted | Mean tokens (in+out) | Median tokens | Mean cost | P50 / P95 latency | Mean calls | Errors |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| workflow | 22/30 | 73.3% | 56%-86% | 19/30 | 4/30 | 2/2 | 2 | 0 | 1791+620 | 2420 | $0.0098 | 4856 / 7127 ms | 1.0 | 0 |
| agent | 26/30 | 86.7% | 70%-95% | 0/30 | 30/30 | 2/2 | 28 | 0 | 3576+628 | 3024 | $0.0134 | 5438 / 9420 ms | 1.2 | 0 |

## Pass rate by category

| Category | workflow | agent |
|---|---|---|
| comparison | 1/3 | 2/3 |
| conceptual | 2/2 | 2/2 |
| design_reasoning | 1/3 | 1/3 |
| enumeration | 0/1 | 1/1 |
| error_handling | 2/2 | 2/2 |
| failure_handling | 1/1 | 1/1 |
| judgment | 0/1 | 1/1 |
| no_answer | 2/2 | 2/2 |
| security | 2/2 | 2/2 |
| simple_retrieval | 3/3 | 3/3 |
| technical_detail | 8/10 | 9/10 |

## Failure tags

| Arm | Tags |
|---|---|
| workflow | incorrect 8, false_escalation 2, wrong_source 2 |
| agent | false_escalation 28, incorrect 4, wrong_source 2 |

## Paired comparison (same case, same repeat)

| Pair | Matched | Both pass | Only first | Only second | Neither |
|---|---|---|---|---|---|
| agent vs workflow | 150 | 113 | 17 | 4 | 16 |

## Call outcomes and retries (repeat 0)

| Arm | Refusals | Max-token truncations | Retries | Cases with retries |
|---|---|---|---|---|
| workflow | 0 | 0 | 0 | 0 |
| agent | 0 | 0 | 0 | 0 |

Case latency includes retry backoff.

workflow: cases that changed outcome across repeats: tc04, tc20, tc23, tc24, tc30.

agent: cases that changed outcome across repeats: tc04, tc15, tc20.
workflow: passes by repeat: 22, 22, 24, 25, 24.
agent: passes by repeat: 26, 26, 25, 26, 27.
