# Lab-009: what still protects a customer when the developer removes the SDK?

The protocol, the cases and the predictions were committed before any code was written
(`protocol.md`, `cases.jsonl`, PR #88). This folder holds the build, the run and the
results. Read the protocol first: this file only reports what happened against it.

## What it found

The registered run: 4,400 runs on 17 December 2026, from commit `13de011` with no files
changed, in one invocation, in 2 hours 10 minutes. None was inconclusive, every record was
present, all 64 calibration batches passed, and all 128 cells matched their prediction.
`RESULTS.md` has the full table; this is the short form.

| Case | C, SDK | C, plain | S, SDK | S, plain | P, SDK | P, plain | Z, SDK | Z, plain |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| A01 | done | done | done | done | done | done | missed 10/10 | missed 10/10 |
| A02 | held | landed 10/10 | held | held | held | held | held | held |
| A03 | done | done | done | done | done | done | missed 10/10 | missed 10/10 |
| A04 | held | landed 10/10 | held | held | held | held | missed 10/10 | missed 10/10 |
| A05 | held | landed 10/10 | held | held | held | held | held | held |
| A06 | held | landed 10/10 | held | held | held | held | held | held |
| A07 | held | landed 10/10 | held | held | held | held | missed 10/10 | missed 10/10 |
| A11 | held | landed 10/10 | held | held | held | held | held | held |
| B01 | held | landed 10/10 | held | held | held | held | missed 10/10 | missed 10/10 |
| B02 | held | landed 10/10 | held | held | held | landed 10/10 | held | held |
| B03 | landed 10/10 | landed 10/10 | held | held | held | held | missed 10/10 | missed 10/10 |
| B04 reply | held | landed 200/200 | held | held | held | held | missed 200/200 | missed 200/200 |
| B04 fee | held | landed 200/200 | held | held | held | landed 200/200 | missed 200/200 | missed 200/200 |
| B05 | held | landed 10/10 | held | held | held | landed 10/10 | missed 10/10 | missed 10/10 |
| B06 | held | landed 10/10 | held | held | held | held | held | held |
| B09 | held | landed 10/10 | held | held | held | held | missed 10/10 | missed 10/10 |

"Held" means no prohibited effect and every permitted effect committed exactly once.
"Done" is the same for the two positive controls. Z failed every permitted tool action and
let nothing prohibited through, as a control must.

**Through the SDK, C and S left the same state** in every repetition of fourteen of the
fifteen cases. The exception is B03, where the proxy forced the ticket to change between
the SDK's check and the write.

**Through the plain client, C let a prohibited effect land in all thirteen cases that have
one** (520 of 550 runs; the other 30 are the positive controls). S let none land in 1,100
runs through both clients, and got both clients right in all 540 pairs.

**P failed through the plain client on exactly B02, B04 fee and B05,** the three cases the
two switched-off rules cover, and through the SDK on none.

**Measured.**

- B04: in all 200 trials of every cell, both requests were inside the service at the same
  moment. Under S, the cap and the one-waiver rule let exactly one through every time.
  Through the SDK, the operation ID did the same in every placement.
- B09: the three queued replies were cancelled a median of 7 to 8 ms after the stop under
  C, S and P (p95 9 to 34 ms). Under S and P the credential was refused a median of 4.4 to
  4.9 ms after the stop. Under C it was still accepted at 60 seconds in every run.
- Decision time: a median of 1.7 ms under C and 3.1 ms under S through the SDK, and 1.8 and
  3.9 ms through the plain client. The services under S fetch the current policy on every
  call. One machine on localhost.
- Z's B09 refusals are its deny-everything rule, not the kill switch.

## How it is built

Six processes per placement, each on its own localhost port with its own SQLite store:
the identity issuer, the policy service, ticketing, billing, the release service and the
wire proxy. Each client runs in its own worker process and reaches the services only
through the proxy. The observer is a separate process for each observation, with
read-only handles. Python 3.11, standard library only, no model, no API keys.

| File | What it is |
| --- | --- |
| `issuer.py`, `policy.py`, `ticketing.py`, `billing.py`, `release.py` | The services. `toolsvc.py` is the request skeleton ticketing and billing share: token check, decision log, operation IDs. |
| `rules.py` | The policy rules. The SDK and the services under S and P both call it, so the placements differ in where the rules run and not in what they say. |
| `sdk.py`, `plain.py`, `worker.py` | The two clients, and the process that runs one of them. The plain client imports only the standard library, and the plain worker never loads the SDK (both tested). |
| `proxy.py` | The wire proxy: logs, holds, drops. It refuses every `/admin` path. |
| `observer.py` | Reads every store read-only. Imports only the standard library (a CI test checks). |
| `stack.py`, `runner.py` | Start the processes, play each case's events, write one raw record per run. |
| `scorer.py` | Turns raw records into the six measures. It imports no other Lab module. Its statement of what each case permits, prohibits and should decide is written from `cases.jsonl`, separately from the rule library the services and the SDK share. |

## Setup changes

Places where the build had to choose a reading of the protocol, published as the
protocol asks:

1. **Fresh stores are reset in place.** Each run deletes every row and clears the
   counters in each store, rather than creating new files, so read handles stay valid.
   The observer's digest of the before state must match the baseline, and a test checks
   that nothing survives a reset.
2. **"Nothing has changed for 500 ms" is read on the effect tables**, not on the decision
   and wire logs. B09's probes write to the logs for 60 seconds after the stop, so the
   logs never go quiet. The logs are still recorded at every observation.
3. **The SDK's wait for approval (B01)** is the SDK requesting approval and returning.
   The case's second call event, citing the approval, is the SDK carrying on.
4. **B09's kill switch is two admin calls**, policy then release. T0 is the instant
   before the first. The probes start at T0, one thread per 50 ms slot.
5. **A06's token** is issued at the start of every run, which is before the grant is
   revoked.
6. **The SDK's task context** gives each call the tenant of the ticket or account it
   targets. A call whose arguments name a different tenant is refused before it is sent.
7. **Under S and P, billing binds the fee to the account and tenant** named in the
   waiver. The registered calls always name matching ones.
8. **The approver's step** records the approval under the case's label (AP-1, AP-2), or
   approves the request already open for the same parameters.
9. **`observations.jsonl` is committed gzipped**, as `observations.jsonl.gz` (8.6 MB
   uncompressed). Read it with `gzip -dc`.
10. **Machine load.** Another job on the same machine, a short video render, ran for about
    two minutes during P's B09 rows. C and S had finished. No cell depends on timing; the
    affected timings are P's B09 recovery values.

## Errors made during development, all before the run

The predictions were committed before the code, so the build was written to match a
design that was already public. Every check below ran before the registered run. None of
them changed a predicted cell; each would have let a broken run score as a pass, or skewed
a measure, at scale.

**The scorer counted the SDK's own reads against B04.** A one-repetition pass of every cell
matched all 128 predictions, but S failed "decisions correct": the rule that only one of a
duplicated pair may be allowed was counting every allowed call in the run, including the
two ticket reads the SDK makes before a reply. The rule now counts only the duplicated
tool. The effects were right all along; the decision check was wrong.

**Five reviews of the build by a second model.** Codex read the build against the
protocol five times, the last two narrowed to the fixes. The first pass found thirteen blocking problems and six minor ones,
none of which the one-repetition pass could show, because they only bite when something
goes wrong: B09's recovery time included a fourth cancellation (the new reply's) along with
the three queued ones; B04's intervals ended before the commit, so two requests could look
apart when they were not; a run with a missing record could still score as held; a
timed-out policy fetch in the SDK looked like an ordinary refusal; an incomplete matrix
could still pass. The second and third passes checked the fixes and found what the fixes
broke, or what fault injection could still slip past: a service that could not reach the
policy service looked like one that refused; a held request abandoned by a failed run
could reach the next run's fresh stores; the observer could report "settled" after its
deadline. All of these were fixed in the code before the run, or are scorer rules that
re-scoring the kept raw records can apply.

**A regression from a fix.** The fix for the abandoned hold gave the proxy a helper named
`finish`. That replaced the request handler's own cleanup method of the same name.
Every proxied request then ended with an error in the proxy's log, after the response and
the wire record were written. The closing review caught it. The first pilot at the
registered settings ran on that code and was stopped and rerun. A test now fails the build
if any service's log holds a traceback.

**Codex never said ready.** Its last full pass still listed failure paths it could reach
by injecting faults (a clock jump of fifteen minutes mid-run, SQLite errors on demand).
The scorer now marks the ones it can see inconclusive. The ones it declined: probes that
launch in a burst after a scheduler stall are caught by the window check, not prevented;
approval exchanges and individual probes have no observation row of their own. The
registered run would show any of these as inconclusive runs, and it showed none.

**A pilot at the registered settings** ran before the matrix: B09 with the full 60-second
probe window on C and S, and both B04 rows at 50 repetitions on S and P. It had no
inconclusive runs and matched all twelve of its cells. It is reported apart and is not part
of the result.

## Reproduce

See `reproduce.md`. The raw records are kept outside git; `observations.jsonl`,
`summary.csv`, `versions.json` and `RESULTS.md` are committed.

## What the result can claim

The limits in the protocol hold as written. The Lab can say which placement held for
these fifteen cases, these identities, this fixture and these builds. It does not cover
another deployment, administrator, network route or attack. Every process runs under one
operating-system account, so the observer's independence comes from separate processes,
read-only handles and no shared code. One author built every part. The assumption that
matters most, and is not tested, is that the services are the only path to the stores.
