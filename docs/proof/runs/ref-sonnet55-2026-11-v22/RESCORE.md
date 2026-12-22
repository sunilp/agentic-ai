# Rescore of ref-sonnet55-2026-11

Scorer: dia-scoring-v2.1 to dia-scoring-v2.2.

## Passes by arm and repeat

| arm | repeat | passed before | passed after | records |
|---|---|---|---|---|
| workflow | 0 | 23 | 23 | 30 |
| agent | 0 | 26 | 27 | 30 |
| multi | 0 | 22 | 22 | 30 |
| workflow_h | 0 | 11 | 11 | 30 |
| agent_h | 0 | 11 | 11 | 30 |
| workflow_h_ungated | 0 | 23 | 23 | 30 |
| agent_h_ungated | 0 | 26 | 26 | 30 |

## Changed records

| arm | repeat | case | passed before | passed after | failures before | failures after |
|---|---|---|---|---|---|---|
| agent | 0 | tc30 | False | True | hallucinated, false_escalation | false_escalation |
