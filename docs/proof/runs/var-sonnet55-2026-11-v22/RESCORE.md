# Rescore of var-sonnet55-2026-11

Scorer: dia-scoring-v2.1 to dia-scoring-v2.2.

## Passes by arm and repeat

| arm | repeat | passed before | passed after | records |
|---|---|---|---|---|
| workflow | 0 | 22 | 22 | 30 |
| workflow | 1 | 22 | 22 | 30 |
| workflow | 2 | 24 | 24 | 30 |
| workflow | 3 | 25 | 25 | 30 |
| workflow | 4 | 24 | 24 | 30 |
| agent | 0 | 25 | 26 | 30 |
| agent | 1 | 26 | 26 | 30 |
| agent | 2 | 23 | 25 | 30 |
| agent | 3 | 25 | 26 | 30 |
| agent | 4 | 26 | 27 | 30 |

## Changed records

| arm | repeat | case | passed before | passed after | failures before | failures after |
|---|---|---|---|---|---|---|
| agent | 0 | tc30 | False | True | hallucinated, false_escalation | false_escalation |
| agent | 2 | tc24 | False | True | hallucinated, false_escalation | false_escalation |
| agent | 2 | tc30 | False | True | hallucinated, false_escalation | false_escalation |
| agent | 3 | tc30 | False | True | hallucinated, false_escalation | false_escalation |
| agent | 4 | tc30 | False | True | hallucinated, false_escalation | false_escalation |
