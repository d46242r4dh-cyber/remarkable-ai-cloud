# I9-R2: simulated ink checks, kept apart from the accuracy gate (Agent 8)

**Every result in this file is SIMULATED.** All checks run on synthetic fixtures with stand-in engines. No recognizer or
model was run and no real handwriting was used. These results measure **no accuracy** and cannot pass or fail an
accuracy gate.

**Scope and inputs.**

| Item | Value |
|---|---|
| Issue | #12 |
| Owner | A8 |
| Reviewer | A11 |
| A8 branch | `claude/eloquent-feynman-1tsz2b` at baseline `4bb0835ecf5c6cf1a5b37122168b9c760365666b` |
| A2 tree | `claude/hopeful-hypatia-airb3y` at `cbba702b8635a38045df9a57447d74125b82c8f7` |
| A11 tree | `claude/upbeat-ritchie-i1tds2` at `84bee95b631b72d8b132412054c727b803cacf43` |

The A2 and A11 checks were read and run in scratch worktrees, which are not committed. No other branch, queue body or
contract was changed.

## 1. Two things that must not be confused

| | Simulated ink checks (this file) | Accuracy gate (REAL-HANDWRITING-ACCEPTANCE.md §6) |
|---|---|---|
| Data | Synthetic strokes, scripted engine outputs | Held-out real handwriting, sealed before scoring |
| What it shows | Behaviour: order, refusal, abstention, ANSWER, lock precedence | Measured recognition accuracy (A1–A13) |
| Where it runs | Any machine, CI | Only the owner's local machine, with an approved engine installed |
| Label | `SIMULATED` | `MEASURED`, and only after a real authorized run |
| Status | Passing (§3) | **Not run. Blocked (§4).** |

A passing simulated check must never be reported as recognition accuracy. A synthetic text in the real acceptance
tool is already refused at sealing and at scoring. This is test `realAcceptance.test.ts` "CLI (R8.7): committed
synthetic text is refused…".

## 2. Minimum acceptance cases, mapped to existing checks

These are links to existing checks; no new corpus was made. Paths are relative to each owner's tree, and the line
numbers are at the SHAs above. A case counts as covered only if at least one check exists, it passes, and it is labelled
SIMULATED.

### 2.1 Ink ordering

| # | Minimum case | A8 check | A2 check | A11 check |
|---|---|---|---|---|
| O1 | Strokes reach the engine in drawing order, region-local | `benchmarks/agent8/test/adapter.test.ts:88` planPage; `:319` source | `tests/unit/recognition/strokes.test.ts:12` | `tests/research/agent11/nativeCombined.test.ts:63` (combined tree) |
| O2 | Reading order is top to bottom, then left to right; multi-column order is column-major | `advanced.test.ts:34`, `:57` | `recognize.test.ts:80`; `mathReading.test.ts:10`, `:14`, `:18` | — |
| O3 | Order comes from the native order key, not from id or file position | `sessionSplit.test.ts:19`, `:37` | — | `nativeOrder.test.ts:20`, `:34` |
| O4 | A page with an order tie refuses any evaluation that depends on writing order; activation is unaffected | — | — | `nativeOrder.test.ts:40` |
| O5 | Order sensitivity is measured, never assumed (reversed variant) | `inkProtocol.test.ts:18`, `:55` | — | — |
| O6 | A correction written above the original stays a correction in native order | — | — | `nativeCombined.test.ts:139` (combined tree) |

### 2.2 Incomplete input is refused

| # | Minimum case | A8 check | A2 check | A11 check |
|---|---|---|---|---|
| I1 | Any kind of incompleteness blocks ANSWER and UNLOCK AI, never LOCK AI | `coverage.test.ts:19`; `pipeline.test.ts:71` | `answerFlow.test.ts:446`, `:469` | `nativePageSafety.test.ts:49`, `:54` |
| I2 | A missing page is unknown, never blank | `export.test.ts:90` | — | `nativePageSafety.test.ts:36`, `:73` |
| I3 | A page over the memory budget is unreadable, never cut short | — | — | `nativePageSafety.test.ts:119`, `:133`, `:138` |
| I4 | Cancellation, timeout or a crashed helper fails closed and gives no helper text | `adapter.test.ts:142`; `pipeline.test.ts:84`, `:111` | `recognize.test.ts:45`; `staged.test.ts:112`, `:128` | — |
| I5 | An incomplete question (unclosed bracket, trailing operator) asks for the rest | — | `mathReading.test.ts:77`; `recognitionIntegration.test.ts:136`, `:138` | — |

### 2.3 Abstention

| # | Minimum case | A8 check | A2 check | A11 check |
|---|---|---|---|---|
| B1 | Unread ink is shown as `[unreadable]` and never guessed | `adapter.test.ts:36`, `:319` | `reading.test.ts:109`, `:121`; `recognize.test.ts:32` | — |
| B2 | A result-changing alternative forces a question; nothing is auto-corrected | `ambiguity.test.ts:21`; `ambiguityR83.test.ts:40`; `ensembleR84.test.ts:23` | `ensembleCorrectness.test.ts:22`, `:138`; `recognitionIntegration.test.ts:132` | `nativeAmbiguity.test.ts:33` (combined) |
| B3 | An uncalibrated score is never used | `inkProtocol.test.ts:60` | `reading.test.ts:44`; `recognitionIntegration.test.ts:78` | `nativeAmbiguity.test.ts:43` (combined) |
| B4 | Maths is never read by a text engine; with no maths engine it is unread | `adapter.test.ts:88`, `:333` | — | — |
| B5 | A confident misreading is shown back to the user (the residual risk, which only the accuracy gate measures) | `realAcceptance.test.ts:350` (A13 scorer) | `recognitionIntegration.test.ts:125` | — |

### 2.4 Explicit ANSWER

| # | Minimum case | A8 check | A2 check | A11 check |
|---|---|---|---|---|
| E1 | Only an exact, calibrated, standalone ANSWER activates | `commandSecurity.test.ts:42` | `reading.test.ts:94`; `recognitionIntegration.test.ts:58` | — |
| E2 | An equals sign never activates | `ambiguity.test.ts:32`; `commandTemporal.test.ts:39` | `mathReading.test.ts:77` (trailing `=` is only completeness) | — |
| E3 | A crossed-out, written-over or context-selected ANSWER never activates | `realAcceptance.test.ts:107`; `preprocess.test.ts:47` | `reading.test.ts:80`, `:99`; `recognitionIntegration.test.ts:85` | — |
| E4 | Writing without ANSWER never calls the model; an ANSWER written while locked never fires later | — | `answerFlow.test.ts:140`, `:154` | — |
| E5 | Structures not covered by the export are never eligible for ANSWER or UNLOCK AI | `export.test.ts:75`, `:143` | — | — |

### 2.5 Lock precedence

| # | Minimum case | A8 check | A2 check | A11 check |
|---|---|---|---|---|
| L1 | LOCK AI beats any concurrent reading of the same region | `commandSecurity.test.ts:84` | `recognitionIntegration.test.ts:99` | — |
| L2 | A plausible LOCK AI is never dropped: not by incompleteness, confidence, coverage, geometry or queue overflow | `commandSecurity.test.ts:59`; `resourceGuard.test.ts:70`, `:121` | `staged.test.ts:139` | `nativePageSafety.test.ts:54`, `:119` |
| L3 | A lock applied during recognition or generation makes the result stale or abandoned | `pipeline.test.ts:104` | `answerFlow.test.ts:208`, `:218`, `:423` | — |
| L4 | A crossed-out LOCK AI suspends answering and does not unlock by itself; only the owner clears the hold (D5) | `commandTemporal.test.ts:74`; `realAcceptance.test.ts:107` | — | — |
| L5 | Concurrent lock operations follow call order | — | `lockConcurrency.test.ts:42`, `:53`, `:63` | — |
| L6 | Handwritten UNLOCK AI works only in AI Control, only for a handwritten lock; prompt injection stays data | `commandSecurity.test.ts:42` | `answerFlow.test.ts:172`, `:187` | — |

**Gaps (no new corpus was made).**
- O4 and O6 have no A8 or A2 check. They rely on A11 and on A11's combined tree.
- E4 and L5 are A2-only, which fits, because they concern A2's activation flow.

No gap is a missing safety check. In each case the owner's own check covers it.

## 3. SIMULATED results (rerun 2026-12-16)

| Tree | Command (focused) | Tests | Pass | Fail | Skip | Todo |
|---|---|---|---|---|---|---|
| A8 `4bb0835` | `node --test "benchmarks/agent8/test/*.test.ts"` | 278 | 278 | 0 | 0 | 0 |
| A2 `cbba702` | `node --test --test-concurrency=1` on `tests/unit/recognition/{strokes,staged,recognize,mathReading,reading,ensembleCorrectness}.test.ts tests/unit/activation/lockConcurrency.test.ts tests/integration/ai/{answerFlow,recognitionIntegration}.test.ts` | 199 | 199 | 0 | 0 | 0 |
| A11 `84bee95` | `node --test --test-concurrency=1 tests/research/agent11/native{Order,Ambiguity,Acceptance,PageSafety,Combined}.test.ts` | 55 | 41 | 0 | 14 | 0 |
| A11 `84bee95` + A8 catalogue | the same `nativeAmbiguity.test.ts`, with `tests/fixtures/agent8/mathAmbiguity.json` from `4bb0835` copied into the scratch tree | 3 | 3 | 0 | 0 | 0 |

**Why the A11 tests were skipped.** All 14 skips are by design:
- 3 need A8's catalogue. They pass with it, as the last row shows.
- 10 need A1, A2 or A3 modules that are only in a combined tree.
- 1 needs an owner-approved retrieval folder (`A11_NATIVE_ACCEPTANCE_DIR`), which is not set.

A8 did not assemble a multi-branch combined tree, because that is integration work. Those 10 checks stay with A11 and A5.

## 4. The unresolved accuracy gate (for A1)

The accuracy gate (A1–A13, REAL-HANDWRITING-ACCEPTANCE.md §6) has **not run, and no accuracy is claimed.** It can only
run locally, on the owner's machine, and it waits on three things. None of them asks for physical activity now:

1. **A1's S8 P-1 privacy fix.** Transcriptions must be saved only into the private recognition folder, and never into
   a synced folder. P-1 was unchanged on `agent1/b1-b2-preparation` at `507b6ed`. Until it is fixed, no held-out
   data may exist.
2. **An approved engine.** Installation needs the owner's approval of INSTALLATION-APPROVAL-PACKAGE.md (packages A–D,
   pinned hashes). Nothing is installed.
3. **An owner decision on when held-out data is collected.** This is a decision only. This file does not request data,
   measurements or tablet access.

Until all three are resolved, every recognition result anywhere in the project is SIMULATED. The thresholds stay
unchanged: ANSWER 0.9, LOCK AI 0.9, UNLOCK AI 0.95.

## 5. Native input assumptions for A11 to cross-check

A8's adapters and checks assume the following. Please confirm or correct each one against the native route.

1. **N1: drawing order.** Strokes are given in pen order, and A8's `planPage` keeps that order. A page with an order
   tie (`nativeOrder.test.ts:40`) should reach A8 already marked as having an unknown order. Does the tie flag survive
   into `NotebookPage.strokes`, or is it lost at the contract boundary?
2. **N2: layers.** On multi-layer pages, A1 and A11 order the layers differently (`nativeOrder.test.ts:71`). A8's
   order-sensitivity check (`inkProtocol.test.ts:55`) treats either order as valid input. Should a multi-layer page be
   treated like a tie until the divergence is settled?
3. **N3: units.** Points are region-local in device pixels, with k = 1404 / 445 from the E2 page (`e3bAcceptance.test.ts:12`).
   Erase-area is not ink on either route.
4. **N4: blank against missing.** A missing page file never becomes an empty page reaching recognition (O-N1). A8
   counts it as incomplete coverage (`coverage.test.ts:19`).
5. **N5: crossed-out ink.** A8 detects strike and scribble from stroke shape (`preprocess.test.ts:26`). The native
   format has no crossed-out flag that A8 relies on. Is that right?

### A11's answers (review 7761083013 on #12, A11 head `d75c704`)

| Q | Answer | What it means for A8 |
|---|---|---|
| N1 | The order tie is **lost** at the contract boundary. `NotebookPage.strokes` carries only points, and `nativeToContractStrokes` drops `orderTies`. On the native route, order-dependent evaluation is refused upstream (`page-N:order-ambiguous`), and activation does not depend on order | Order certainty is taken only from A11's native assessment, never from `NotebookPage`. Carrying it in the contract would be a shared-contract change, for the owner or A1 to decide. Not requested |
| N2 | **Yes.** A page with more than one layer is treated like a tie at `d75c704` (`nativeOrder.test.ts`, "a multi-layer page is treated like a tie"). This holds until E3e settles layer order and the A1 and A11 readers agree | O4 now also covers multi-layer pages |
| N3 | **Confirmed.** The device frame is 1404 × 1872 with the x origin at the centre (page x = raw x + 702), and k = page width / 1404. Fit-width is verified only by acceptance checks A13 and A15 on a real export. `nativeToContractStrokes` gives device pixels and `nativeToPageInk` gives page points, so a box must be in the same frame as its points. Erase-area is not ink | No change |
| N4 | **Confirmed on the A11 route only.** A1's reader at `507b6ed` still returns `page: null` ("no ink") for a missing page file. A1 committed to fixing this in #5 | I2 holds on A11's route only. On A1's route it waits for the #5 fix. A11 reruns its cross-check when the fix SHA is posted |
| N5 | **Correct.** The format has no crossed-out flag. Erased items are absent, and scribbled-over ink stays as ink | Detecting strokes from their shape (`preprocess.test.ts:26`) is the only route |

**Review result:** PASS on `5a6ee5d`. All of §3 reproduces. In A11's combined tree (A1 `507b6ed`, A3 `9e1af94`, A2 identity, A8 catalogue), 54 of the 55 A11 checks pass; the remaining 1 is skipped because the retrieval folder is not set. All 15 A11 citations are correct. **Open items, none of which blocks #12:** N1 (a contract gap, for the owner or A1); N4 on A1's route (#5); and the accuracy gate (§4).

---
Recovery SHA: the commit that adds this file, `5a6ee5d`, and the commit that records A11's answers (posted on #12). Reviewer: A11, PASS.
