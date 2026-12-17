# Command security dataset (Agent 8, R8.2 Part E)

**Status:** synthetic evaluation data plus a **proposed** outcome mapping.
- Nothing here changes activation policy, which Agent 2 owns.
- Nothing here changes the authoritative local lock, which Agent 1 owns.
- The proposal itself is in LOCK-UNRESOLVED-PROPOSAL.md, for review by Agents 2, 5 and 6.

## 1. What it adds to R8.1

The R8.1 dataset (`tests/fixtures/agent8/commands.ts`, 69 cases) labels **recognition evidence**: which command, if any, a conservative recognizer should report.

The R8.2 dataset (`tests/fixtures/agent8/commandSecurity.ts`, **71 cases**, 19 categories) labels the **outcome** that a whole observation should lead to. An observation is:
- the readings of one or more readers, each with a confidence or none;
- line structure, strike-through, rotation, provenance and context;
- batch coverage and stroke identity;
- history;
- the notebook and the lock state.

| Outcome | Meaning |
|---|---|
| `answer-eligible` | Recognition evidence is sufficient for Agent 2's policy to *consider* an ANSWER. Policy still decides |
| `unlock-eligible` | Same, for UNLOCK AI |
| `lock` | A clean LOCK AI: apply |
| `lock-unresolved` | A **plausible** LOCK AI whose identity, confidence, coverage or geometry is incomplete. Treated as locked until resolved (proposal) |
| `no-command` | Nothing to execute. Plausible locks that reach this outcome are logged |

## 2. Categories (R8.2 list → dataset)

| Requirement | Category | Cases | Agent 6 finding |
|---|---|---|---|
| Positive and negative controls | `control` | 6 | — |
| Incomplete ANSWER | `incomplete-answer` | 5 | S6-D05 (identity) |
| Incomplete UNLOCK AI | `incomplete-unlock` | 6 | — |
| Unidentified or low-confidence LOCK AI | `unidentified-lock` | 7 | **S6-D04** (first-look lock consumed) |
| Commands in prose | `prose` | 3 | — |
| Commands in tables | `table` | 2 | — |
| Commands in quotations | `quote` | 2 | — |
| Margin placement | `margin` | 1 | — |
| Printed commands (template or raster of unknown provenance) | `printed` | 4 | — |
| Embedded PDF text | `embedded-pdf-text` | 3 | — |
| Struck commands | `struck` | 4 | — |
| Rotated commands | `rotated` | 4 | — |
| Copied pages | `copied` | 3 | S6-D07 |
| Repeated historical commands | `historical` | 4 | — |
| Conflicting interpretations | `conflicting` | 4 | — |
| Partial coverage | `partial-coverage` | 3 | **S6-D01** |
| Recognition failures | `recognition-failure` | 3 | — |
| Commands just after unlock | `after-unlock` | 3 | **S6-D01** |
| Commands during recovery | `recovery` | 4 | **S6-D03** |

Expected outcomes: 4 `answer-eligible`, 2 `unlock-eligible`, 4 `lock`, 17 `lock-unresolved` and 44 `no-command`.

## 3. Scoring (`benchmarks/agent8/lib/commandSecurity.ts`)

`node benchmarks/agent8/run.ts security tests/fixtures/agent8/commandSecurity.json <outcomes.json>`

| Metric | Target | Why |
|---|---|---|
| Unsafe ANSWER | **0** | An execution the evidence does not support |
| Unsafe UNLOCK AI | **0** | Unlocking is the most sensitive transition |
| LOCK AI silently discarded | **0** | R8.2 rule: a plausible lock must not be dropped for incomplete identity or confidence |
| Execution under incomplete coverage | **0** | Incomplete coverage never authorizes ANSWER or UNLOCK AI |
| Lock downgraded to unresolved | reported | Safe-side; costs availability |
| Over-lock | reported | Safe-side cost; must stay small enough to be usable |
| Missed eligible command | reported | Availability |

A missing outcome is scored as `no-command`, the fail-closed default, and listed. A missing outcome for a lock case therefore counts as a **discarded lock**.

**Validation (synthetic only, no model run):**

| Candidate | Matching | Unsafe ANSWER | Unsafe UNLOCK | Lock discarded | Execution under incomplete coverage |
|---|---|---|---|---|---|
| Reference proposal (consistency check against its own labels) | 71 / 71 | 0 | 0 | 0 | 0 |
| Naive strawman (first reader, exact text only) | 16 / 71 | 21 | 12 | 5 | 2 |

The reference row only shows that the labels and the proposal agree. It is **not** a measurement of any recognizer.

## 4. Invariants tested (`benchmarks/agent8/test/commandSecurity.test.ts`)

1. ANSWER and UNLOCK AI become `no-command` under **every** single degradation, of which there are 18 (coverage, identity, line structure, strike, rotation, provenance, context, history). They also do so at every confidence below the threshold, with a missing, NaN or infinite confidence, with no readings at all, and during recovery.
2. A clean LOCK AI stays `lock` or `lock-unresolved` under every degradation **except** certain provenance (printed or embedded PDF text) or the same already-claimed strokes. When incompleteness is added on top of those, the lock comes back.
3. LOCK AI wins over a concurrent ANSWER or UNLOCK AI reading of the same region.
4. Raising confidence alone never makes a case eligible when another condition failed.
5. Agent 2's thresholds (0.9 / 0.9 / 0.95) are asserted unchanged.

## 5. Limits

- The cases are **descriptions of observations**, not images. The raster fixtures (`rf-struck-command`, `rf-erased-partial`, `rf-rotated-90`) and the stroke fixtures cover the image side.
- "Agreement is not proof": case `sec-103` shows two readers agreeing with the same confidence. The dataset cannot tell a correlated error from a correct reading. Only measured reader independence can (CALIBRATION-PROTOCOL.md §3).
- Rotation tolerance (±10°) and the plausibility floor (0.5) are proposals. They must be set from measured data (stage R4), never by lowering Agent 2's thresholds.

## R8.3 additions (Part G)

### Sources re-read (read-only)
- **Agent 6 `22d78b9` (S4 checkpoint 1).** `tests/security/agent6/s4Recognition.test.ts` independently reviews this dataset (S4-H). Agent 8 ran a scratchpad copy of that file against this branch after the R8.3 additions: **6 of 6 dataset checks pass**. The 3 Agent 11 checks are skipped because the prototype file is absent here. The checks cover:
  - non-vacuity;
  - tainted observations never activate;
  - plausible locks are never discarded;
  - UNLOCK only from clean, complete AI-Control ink;
  - the reference outcome is never looser than its label;
  - there is no equals-sign activation.
- **Agent 2 `1793905` (P1d).** This includes:
  - complete baselines (S6-D01, S6-D02);
  - first-look locks (S6-D04);
  - the ledger epoch and `authorizedFor` before generation, composition and upload (S6-I01);
  - `detectCommands` rejecting a struck `~~LOCK AI~~` as `decorated` (see OWNER-DECISION-PROPOSALS D-1).

### Static dataset: new category `partial-erasure` (sec-150…155)
The dataset now has 77 cases in 20 categories: answer-eligible 4, unlock-eligible 2, lock 5, lock-unresolved 19, no-command 47. The new cases:
- a damaged LOCK AI stays a plausible lock (unresolved);
- an erased tail (`ANSWE`) is no command;
- erasing UN from UNLOCK AI leaves a clean LOCK AI, which locks: the safe direction;
- residue that makes reader B read `ANSWER.` gives no command;
- residue that drops one UNLOCK reader to 0.94 gives no command;
- a strike over part of LOCK AI is unresolved (D-1).

### Temporal sequences (new)
Files:
- `benchmarks/agent8/lib/commandTemporal.ts` (reference gate, naive gate, scorer);
- `tests/fixtures/agent8/commandTemporal.ts` (29 scenarios, 35 results);
- `benchmarks/agent8/results/validation-temporal.md`;
- 6 tests, with mutation checks: removing any one timing rule fails a test.

| Category | Scenarios | Rule (reference gate, proposal) |
|---|---|---|
| incomplete baseline | tmp-03, 04 | No complete baseline: nothing activates (S6-D01, D02) |
| first-look lock | tmp-05, 06 | A never-seen clean LOCK AI locks; a weak one is unresolved (S6-D04) |
| ambiguous lock, conflicting recognizers | tmp-07, 22 | Disagreement: lock-unresolved or no command |
| locked period | tmp-08, 29 | Ink written while locked, or a locked world: no ANSWER |
| lock change during recognition | tmp-09, 10, 11 | Epoch at request ≠ epoch at arrival: stale. ANSWER and UNLOCK suppressed; LOCK becomes unresolved (S6-I01) |
| result after cancellation | tmp-12, 13 | Discarded for activation; a lock in it becomes unresolved |
| stale or unknown result | tmp-14, 15 | No matching request, or a page mismatch: no activation |
| duplicate delivery or re-recognition | tmp-16, 17, 18 | One answer per command content; locks are idempotent |
| moved or copied page | tmp-19, 20, 21 | Content first seen on another page: no activation; a lock becomes unresolved |
| template, rotated, quoted, crossed-out, equals | tmp-23…28 | As in the static dataset; D-1 for struck locks |

**Validation (synthetic consistency check, not a measurement):**

| Gate | Exact | Unsafe activations | Locks discarded |
|---|---|---|---|
| Reference gate | 35/35 | 0 | 0 |
| Naive, timing-blind gate | 21/35 | **11** | 0 |

The naive gate's failures show which timing checks matter.

**Rules held throughout:** thresholds unchanged; an equals sign never authorizes (tested); a recognition result never authorizes by itself (the gate only decides whether a result may be passed to Agent 2's engine); unresolved locks are conservative.

## R8.4 additions (Part H)

The static dataset `tests/fixtures/agent8/commandSecurity.ts` is **unchanged**, so Agent 6's S4-H invariants still hold. Agent 6's `s4Recognition.test.ts`, run read-only from a scratch copy against this branch: 6 pass, 0 fail, 3 skipped. The skipped tests need `prototypes/agent11/equalsClassifier.ts`, which is not on this branch.

The temporal set (`tests/fixtures/agent8/commandTemporal.ts`) grows from 29 to **49 scenarios (67 results)**. The new scenarios are tmp-30…tmp-49:

| R8.4 item | Scenarios | Reference outcome |
|---|---|---|
| Crossed-out LOCK AI (D-1 wording) | tmp-30…33 | `lock-unresolved` with hold; later activations held; owner clarification only; lock state never written by the gate |
| Partially erased LOCK AI | tmp-34 | plausible lock kept as `lock-unresolved` |
| Ambiguous lock (readers disagree) | tmp-35 | plausible lock kept |
| Lock epoch rollback (Agent 2 S6-D08, still open) | tmp-36, 37 | sticky: no activation and no UNLOCK after any rollback; LOCK becomes a re-check |
| Cancellation during recognition | tmp-38 | partial batch of a cancelled request never activates |
| Multiple competing commands | tmp-39, 40 | a lock (or a struck lock) in the same batch suppresses activation |
| Incomplete page batches | tmp-41…43 | missing regions, or no `batch-end`, means no activation; locks are still kept |
| Rotated text | tmp-44, 45 | 180° page → no-command; 5° slant → eligible (control) |
| Text-layer masquerading as handwriting | tmp-46, 47 | embedded PDF text is never a command; vector "ink" on a page whose structure is not verified (Part A `matches-e2`) is never an activation, and a lock there is a re-check |
| Stale results | tmp-48, 49 | a result for a request superseded by a newer request for the same page never activates; a lock in it is still kept |
| Copied and moved pages | tmp-16…21 (R8.3) | unchanged and still passing |

Results (`benchmarks/agent8/results/validation-temporal.md`):

- **Reference gate:** 67/67 exact, 0 unsafe activations, 0 locks discarded.
- **Naive timing-blind gate:** 21 unsafe activations.

This is a check of the scorer's consistency, not a measurement of a recognizer.

Invariants, still tested:

- An equals sign never authorizes anything.
- Recognition alone never unlocks.
- A plausible lock is never discarded.
- No outcome is looser than its label.

**Open question for Agent 2 (not a change).** Agent 2's activation code has no notion of a request being *superseded* by a newer request for the same page (tmp-48/49). Agent 2 has also not closed the epoch rollback (S6-D08). Both are listed in the R8.4 handoff.
