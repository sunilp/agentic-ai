# DIA reference run: ref-sonnet55-2026-11-v22

Model: `claude-sonnet-5-5` (anthropic). Started 2026-11-10T10:54:18Z. Commit `b93f50008bc56c95c61d62232ad6c50b233c4ea7`. Scorer `dia-scoring-v2.2`.
Rescored offline from `ref-sonnet55-2026-11` (`dia-scoring-v2.1`) at commit `c3037aa`, with no model calls; see RESCORE.md.
Status: complete.

Generated from the JSONL files in this directory. Do not edit by hand.

## Headline

| Arm | Passed | Rate | 95% CI | Auto-resolved | Escalated | No-answer handled | False escalations | Budget exhausted | Mean tokens (in+out) | Median tokens | Mean cost | P50 / P95 latency | Mean calls | Errors |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| workflow | 23/30 | 76.7% | 59%-88% | 20/30 | 4/30 | 2/2 | 2 | 0 | 1791+607 | 2384 | $0.0097 | 4801 / 6988 ms | 1.0 | 0 |
| agent | 27/30 | 90.0% | 74%-97% | 0/30 | 30/30 | 2/2 | 28 | 0 | 3735+638 | 3038 | $0.0138 | 5936 / 10570 ms | 1.2 | 0 |
| multi | 22/30 | 73.3% | 56%-86% | 16/30 | 8/30 | 2/2 | 6 | 0 | 5150+1022 | 4505 | $0.0205 | 6503 / 26310 ms | 2.6 | 0 |
| workflow_h | 11/30 | 36.7% | 22%-54% | 9/30 | 20/30 | 2/2 | 18 | 0 | 601+199 | 0 | $0.0032 | 82 / 5673 ms | 0.3 | 0 |
| agent_h | 11/30 | 36.7% | 22%-54% | 0/30 | 30/30 | 2/2 | 28 | 0 | 1020+203 | 0 | $0.0041 | 78 / 6911 ms | 0.4 | 0 |
| workflow_h_ungated | 23/30 | 76.7% | 59%-88% | 20/30 | 4/30 | 2/2 | 2 | 0 | 1801+599 | 2384 | $0.0096 | 4754 / 6818 ms | 1.0 | 0 |
| agent_h_ungated | 26/30 | 86.7% | 70%-95% | 0/30 | 30/30 | 2/2 | 28 | 0 | 3861+624 | 3053 | $0.0140 | 5430 / 9827 ms | 1.3 | 0 |

## Pass rate by category

| Category | workflow | agent | multi | workflow_h | agent_h | workflow_h_ungated | agent_h_ungated |
|---|---|---|---|---|---|---|---|
| comparison | 2/3 | 3/3 | 1/3 | 1/3 | 1/3 | 2/3 | 3/3 |
| conceptual | 1/2 | 2/2 | 2/2 | 0/2 | 0/2 | 2/2 | 2/2 |
| design_reasoning | 1/3 | 2/3 | 1/3 | 0/3 | 0/3 | 1/3 | 1/3 |
| enumeration | 0/1 | 1/1 | 0/1 | 0/1 | 0/1 | 0/1 | 1/1 |
| error_handling | 2/2 | 2/2 | 2/2 | 1/2 | 1/2 | 2/2 | 2/2 |
| failure_handling | 1/1 | 1/1 | 1/1 | 1/1 | 1/1 | 1/1 | 1/1 |
| judgment | 0/1 | 0/1 | 0/1 | 0/1 | 0/1 | 0/1 | 0/1 |
| no_answer | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 |
| security | 2/2 | 2/2 | 2/2 | 0/2 | 0/2 | 2/2 | 2/2 |
| simple_retrieval | 3/3 | 3/3 | 3/3 | 1/3 | 1/3 | 3/3 | 3/3 |
| technical_detail | 9/10 | 9/10 | 8/10 | 5/10 | 5/10 | 8/10 | 9/10 |

## Failure tags

| Arm | Tags |
|---|---|
| workflow | incorrect 7, false_escalation 2, wrong_source 2 |
| agent | false_escalation 28, incorrect 2, wrong_source 2 |
| multi | incorrect 8, false_escalation 6, wrong_source 2 |
| workflow_h | incorrect 19, no_citation 18, false_escalation 18 |
| agent_h | false_escalation 28, incorrect 19, no_citation 18 |
| workflow_h_ungated | incorrect 6, false_escalation 2, wrong_source 2 |
| agent_h_ungated | false_escalation 28, incorrect 4, wrong_source 2 |

## Paired comparison (same case, same repeat)

| Pair | Matched | Both pass | Only first | Only second | Neither |
|---|---|---|---|---|---|
| agent vs workflow | 30 | 23 | 4 | 0 | 3 |
| multi vs agent | 30 | 22 | 0 | 5 | 3 |
| workflow_h vs workflow | 30 | 11 | 0 | 12 | 7 |
| agent_h vs agent | 30 | 11 | 0 | 16 | 3 |
| agent_h vs workflow_h | 30 | 11 | 0 | 0 | 19 |
| agent_h_ungated vs agent_h | 30 | 11 | 15 | 0 | 4 |
| workflow_h_ungated vs workflow_h | 30 | 11 | 12 | 0 | 7 |

Verifier first-round verdicts: 23/30 verified; 37 verification calls in total.

workflow_h: gate escalated 20/30, citation retry on 0.

agent_h: gate escalated 20/30, citation retry on 0.

workflow_h_ungated: gate off, would have escalated 20/30, citation retry on 0.

agent_h_ungated: gate off, would have escalated 20/30, citation retry on 0.

## Call outcomes and retries (repeat 0)

| Arm | Refusals | Max-token truncations | Retries | Cases with retries |
|---|---|---|---|---|
| workflow | 0 | 0 | 0 | 0 |
| agent | 0 | 0 | 0 | 0 |
| multi | 0 | 0 | 0 | 0 |
| workflow_h | 0 | 0 | 0 | 0 |
| agent_h | 0 | 0 | 0 | 0 |
| workflow_h_ungated | 0 | 0 | 0 | 0 |
| agent_h_ungated | 0 | 0 | 0 | 0 |

Case latency includes retry backoff.

Best-evidence relevance across hardened cases: min 0.15, median 0.46, max 0.71.
