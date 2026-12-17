# Agent 9 R9.7: targeted reliability verification

Scope (owner, R9.7):
1. R9-E01: does Agent 10's R-C1 patch (`be3b362`) fix clarification delivery?
2. D4: write the remaining confirmation acceptance tests.
3. T-G1: add regression tests for memory pressure during delivery.
4. OD-R1: evaluate Agent 6's S9-RT2 retention variant and report. No policy change.

Rules followed:
- No production code was changed or committed.
- Every scratch patch was applied only in a disposable tree under the scratchpad.
- No merges, no PRs, no physical tablet, no model calls. Synthetic data only.

## 1. Cutoff and trees

Heads fetched 2026-12-16 ≈ 01:05 UTC:

| Agent | Head |
|---|---|
| A1 | `507b6ed` |
| A2 | `cbba702` (D4 + D5) |
| A3 | `c4c102b` |
| A4 | `acec4ba` |
| A5 | `fcffe28`, later `8aeb2ec` |
| A6 | `91589dd` |
| A7 | `0a49afe` |
| A10 | `ac6f033` (contains `be3b362`) |
| A11 | `ed3462d` |

Every tree is `main` `ed69d20` plus a path-disjoint overlay of the heads listed. Nothing is merged.

| Tree | Contents | Used for |
|---|---|---|
| comb14 | A1, A2, A3, A4, A11 heads | the R9.7 baseline |
| comb14rc | comb14 + R-C1 hunk (Agent 10 diff, first hunk only) | item 1 |
| comb15 | comb14 + A7 `0a49afe` | item 3, Agent 7's real governor |
| comb15tg | comb15 + 4-line T-G1 scratch fix in A2 `delivery.ts` | item 3, the fix check |
| comb14tr | comb14 + scratch TR-1..TR-3 (Agent 5 OD-R1 as proposed) | item 4, the comparison |
| comb14rt | comb14 + scratch TR-1..TR-3 + one terminal fact per request (Agent 6 S9-RT2) | item 4, the variant |

Agent 6's `tests/security/agent6/` at `91589dd` was copied into comb14, comb14tr and comb14rt.

## 2. R9-E01: clarification delivery (Agent 10 R-C1, `be3b362`)

**Result: R-C1's first hunk fixes R9-E01.** Agent 2 has not applied it yet, so R9-E01 stays open.

`study2` "R9-E01 …" (todo) checks two inputs: "Make me a practice exam" and "Practice exam on: vectors".

| Tree | Exactly 1 response, outcome `clarification`, asks for a topic, no paper |
|---|---|
| comb14 (A2 `cbba702`) | **fails**: 0 responses, outcome `failed` |
| comb14rc (+ R-C1 hunk) | **passes** for both inputs |

- New guard (plain, `81196bf`): any OTHER `practiceExam` failure (`STORAGE_REJECTED`, a `TypeError`) still fails closed, with no clarification and no paper. It passes on both trees, so the hunk is no wider than needed.
- Whole agent9 suite: comb14 and comb14rc give the same counts (463 / 428 pass / 0 fail / 14 skipped / 21 todo). Only the R9-E01 todo changes.
- Handed to Agent 2: apply the hunk as-is, with no duplicate implementation. When Agent 2 sends the commit, I verify it in a fresh tree and promote the todo.

## 3. D4: confirmation acceptance tests (`confirm7.test.ts`, 16 tests)

The tests run in their own process, because the owner-action issuer can be claimed only once per process. One settable clock drives the issuer and the engine.

They use only Agent 2's published `HeldAnswers` API (`list`, `confirm`, `decline`, `cancel`, `provenance`) and observable effects: uploads, model calls, ledger, notes. The stored-reading record name `hold-<key>` is documented in D4-D5-IMPLEMENTATION.md.

| Test | Property |
|---|---|
| A | A held item is listed with its reading and is never answered without the owner: repeated passes, re-exports, a restart, 30 minutes. |
| B | `confirm` only records. Nothing runs until the PC handles the same version; then the answer is produced and delivered once and carries `answer-command-confirmed-by-owner`. Provenance is kept and the confidence is unchanged. Replays of the pass, re-exports and restarts add nothing. The stored reading is deleted. |
| C | Replay: a spent action, a JSON or spread copy, the wrong kind (`lift-suspension`, `decline-answer`), tablet-shaped text and `null` are all refused, and nothing is recorded. A second genuine confirmation gives `refused-duplicate`. After release, a fresh confirmation is refused and runs nothing. |
| C2 | Three concurrent passes after one confirmation: released once. |
| C3 | Two application instances over one store (no shared mutex) race: released once. |
| D | A wrong, empty or other binding is refused (`refused-mismatch`), and so is an unknown id. A changed reading after the owner looked: refused. |
| D2 | The reading changes between confirm and the carrying-out pass: the confirmation is void, nothing is answered, and the new reading is held unconfirmed under a new binding. |
| E | A new export of the same content (new version) voids the confirmation (`confirmation-void`). |
| F | Not carried out within `CONFIRMATION_TTL_MS`: void (`expired`). An owner action past its lifetime: refused. Recovery: a fresh confirmation answers once. |
| F2 | A hold past `HOLD_TTL_MS` cannot be confirmed. |
| G | One hold's binding cannot confirm another. Confirming A answers A only. |
| H | A PC lock after the confirmation wins: nothing answered while locked, nothing listed, `refused-locked`. The confirmation does not survive the unlock. |
| H2 | An unresolved LOCK AI written after the confirmation suspends: `refused-suspended`, nothing answered. |
| I | A confirmed command over a question read below 0.6 still never reaches the model. |
| J | Decline needs a `decline-answer` action. It ends the hold for good, withdraws a pending confirmation, and survives a restart. |
| K | OD-1 cancellation after a confirmation: never carried out, `refused-cancelled`, and the stored reading is deleted. |

**Results:**
- 16/16 at A2 `cbba702`.
- All 16 are skipped at `f6cd879`, which has no D4 constants, so there is no false failure.

**Do the tests detect breakage?** I applied 14 one-line mutations to a copy of `src/activation/engine.ts`. 11 of the 14 cause failures:

| Mutation | Caught by |
|---|---|
| ignore the reading (no binding or snapshot check at release) | D2, E |
| no confirmation TTL | F |
| no owner-action check in `confirm` | C, F |
| no lock check | H |
| no binding check in `confirm` | D, G |
| no duplicate check | C |
| no hold TTL | F2 |
| `confirm` releases at once | 11 tests |
| no suspension check | H2 |
| the stored reading kept after release | B |
| the epoch check at release removed | **survives**: the binding includes the epoch (redundant guard) |
| the cancel check at release removed | **survives**: only reachable in a cancel/confirm race inside one release; `cancel` itself ends the hold first |
| the release CAS ignored | **survives**: no interleaving reached it with the in-memory store, even with two instances (C3). Not shown necessary here; not shown unnecessary either. |

Agent 6's independent D4 kit (S9 §12.4 in Agent 5's register) reports 16 of 20 breaks caught, with the rest covered by a second layer. The two results agree.

## 4. T-G1: memory pressure during delivery (`memory7.test.ts`)

The requirement: when memory is refused during a delivery pass, the undelivered response is kept (not silently deleted). It is never delivered twice, and it is recovered within the existing retry policy (`maxAttempts`) and memory policy (nothing runs while the governor refuses).

Two layers:
- **Synthetic governor**, shaped like Agent 7's contract: a refusal named `ResourceRefusal`, kind `no-room`, marked `uploadOutcome: 'not-sent'`, thrown before the stage runs. Memory is sampled at each render and each upload. A pass is admitted on the reading taken at its start.
- **Agent 7's real** `createGovernor`, `governRender`, `governDelivery` and `governDeliveryPass` (`0a49afe`), with a fake clock and memory source. These tests are skipped where Agent 7's runtime is absent.

| Test | Kind | comb14 / comb15 (A2 `cbba702`) | comb15tg (scratch fix) |
|---|---|---|---|
| T-G1a: a refused render keeps the answer; delivered once later; not recomposed | todo | fails: `failed`, response removed | passes |
| T-G1b: memory falls inside an admitted pass after upload 1 | todo | fails: `[delivered, failed]` | passes |
| T-G1c: a refusal, then a restart: recovered, delivered once | todo | fails: 0 uploads | passes |
| T-G1d: render refusals over 6 passes (> maxAttempts): never failed or deleted, no transport call, no upload attempt consumed | todo | fails | passes |
| T-G1e: Agent 7's real governor, three answers (Agent 5's `[root, governed, T-G1 guard]`) | todo | fails: **`[delivered, retry-later, failed]`** | passes: `[delivered, retry-later, retry-later]`, then all 3 delivered once |
| guard: an upload refused for memory (T-G2) is kept, delivered once, never re-rendered | plain | passes | passes |
| guard: upload refusals stay bounded by `maxAttempts`, with no duplicate | plain | passes | passes |
| guard: an UNMARKED render error (a renderer bug) still fails closed: no upload, no endless retry | plain | passes | passes |
| guard: Agent 7's pass guard starts no pass while memory is low; nothing rendered, uploaded or deleted | plain | passes (comb15) | passes |

**How T-G1e fails with the real governor.** Agent 7's render stage is synchronous and decides on the governor's last reading, while an upload samples afresh. So:
1. Answer 2 renders on the old reading.
2. Its upload is refused on a fresh reading (T-G2 fix: `retry-later`).
3. Answer 3's render is refused on that new reading. Agent 2's `finish()` then marks it `failed` and removes the stored response.

This reproduces exactly what Agent 5 reported (§12.9).

**Scratch fix (for Agent 2 to implement or reject; kept as a document, [patches/t-g1-delivery-scratch.diff](patches/t-g1-delivery-scratch.diff), never applied to production code).** In `src/ai/delivery.ts`:
- In both render `catch` blocks of `bytesFor`, return `'not-now'` when `isDefinitelyNotSent(e)`, else `'failed'`.
- In `upload()`, on `'not-now'`, drop the attempt claim token and return `retry-later` with the attempts unchanged.

With the fix:
- All 5 todos pass and the 4 guards still pass.
- Agent 2's own tests: 1,089/1,089 at `cbba702`, with and without the fix.

**Open decision, not judged by these tests (Agent 5 §11.2).** After `maxAttempts` refusals of the UPLOAD (not-sent), the existing policy gives `[retry-later, retry-later, failed]` and removes the response. That is the documented retry bound; the owner decides whether a memory refusal should count as an attempt. T-G1d accepts `retry-later` or `needs-owner` for render refusals and rejects only `failed`/deleted.

## 5. OD-R1: evaluation of Agent 6's S9-RT2 variant (report only)

**What was evaluated.** Agent 6's variant exists as a specification (S9-SECURITY §7) and an uncommitted scratch. I asked Agent 6 for the scratch and, meanwhile, implemented the specification independently on A2 `cbba702` (comb14rt). The scratch diff to `ledger.ts` is kept as a document, [patches/s9rt2-ledger-scratch.diff](patches/s9rt2-ledger-scratch.diff); it was never applied to production code. The diff:
- TR-1: a terminal write retires the key's tokens.
- TR-2: the entry is re-read after the token claim; the token is withdrawn if the entry moved.
- TR-3: a full scan retires the tokens of terminal entries.
- **S9-RT2:** a terminal write records `fin-<key>` (`{"t":"<state>"}`), written BEFORE TR-1. A later advance of a non-terminal entry whose key has a fact refuses and moves the entry to `needs-owner`; from there, only a terminal close is allowed. A full scan adds a missing fact for a terminal entry.

The comparison tree comb14tr is the same diff without the fact. The accounting in `tokens.ts` gains the policy `'terminal-fact'`: tokens as under retire-terminal, exactly one fact per terminal entry, and none on an open entry unless it is in `needs-owner`.

### 5.1 Findings

| Property | retain-all (A2 `cbba702` as is) | TR-1..TR-3 (OD-R1 as proposed) | S9-RT2 variant |
|---|---|---|---|
| Keys per finished request (`retention7`, steady growth) | 6 | 2 | **3** |
| Transition tokens per request, 2,000-request endurance | 4.69 | 0 | **0** |
| Growth at 36,500 delivered (`growth6`, ledger-only fill) | 146,015 `activation` keys; first list 202 ms; recover 172 ms (R9.6 §2) | 15 `activation` keys; first list 177 ms; recover 174 ms | 36,515 `activation` keys (1 fact per request); first list 393 ms; recover 497 ms (§5.2) |
| Restored record + response bytes, Agent 6 RT2 and `retention6` | passes | **fails: delivered twice** | **passes** |
| Restored to `reserved`, `processing`, `composed`, `delivery-pending`, `delivery-unknown` or `needs-owner`, then restart, startup recovery and passes (`retention7`, 6 tests) | 1 upload each | **`composed`: 2 uploads**; others 1 | 1 upload each; the owner is told (`needs-owner`) for 5 of 6; `delivery-pending` is reconciled as present and closed `delivered` |
| Stale owner decision from another process (`retention6`) | passes (tokens) | passes (TR-2) | passes |
| Agent 6 RT1, no cleanup re-enables a command | passes | passes | passes |
| A crash inside the terminal write (entry written, fact not), then an immediate restore | n/a | n/a | 1 upload: the kept tokens and the attempt lease protect it |
| … then the next full scan | n/a | n/a | the fact is added and the tokens retired (steady state); a later restore: 1 upload |
| Losing BOTH the fact and the tokens, then restoring the request | n/a | (this is TR's normal state) | 2 uploads: a partial store loss, the same class as Agent 6 S6-D08c (whole-store restore) |
| Endurance (`endurance2`, `endurance3`, 22 tests) | 14 pass, 0 fail, 8 skipped (comb14, R9.7 files; §7) | not run | first run: **8 fail** (see below); after counting facts like tokens: 14 pass, 0 fail, 8 skipped. Outcomes identical to comb13 (faulted 5,000: 4,219 delivered, 0 duplicates, 0 unresolved); 0 tokens; other activation keys ≤ 4 |
| Agent 2's own tests (1,089) | pass | pass | pass |
| Agent 6's security tests (644) | 494 pass, 0 fail, 105 skipped, 45 todo | not run | identical |

**Endurance under the variant: the first run failed.** All 8 `endurance3` workload tests failed on one bound: "storage keys grow faster than one ledger entry per command". The variant adds one fact per finished request by design, and `endurance3` counted that fact as storage. Every delivery outcome was unchanged: no duplicate, nothing unresolved.

Changes made in response:
- `endurance3` now counts facts separately, as it already did for transition tokens.
- It also asserts that each fact belongs to exactly one terminal entry (`misplacedFacts` 0) and that there are no more facts than requests.

After these changes, the rerun on comb14rt gives 9 pass, 0 fail, 8 skipped. Its storage is +9,998 keys at 5,000 requests, the same as at comb13. The bound was not loosened for any other key kind.

### 5.2 Growth at 36,500 requests

`growth6` fills the store through the ledger API only, so it counts no response records. Times are on the MOCK in-memory store and are reported, not asserted.

| Variant | Delivered | `activation` keys | Fill | First list (full) | Later list | `recover()` | RSS |
|---|---|---|---|---|---|---|---|
| retain-all (R9.6, `a7070af`) | 36,500 | 146,015 | 20.5 s | 202 ms | 171 ms | 172 ms | 329 MB |
| TR-1..TR-3 (comb14tr) | 36,500 | 15 | 26.2 s | 177 ms | 2 ms | 174 ms | 272 MB |
| S9-RT2 (comb14rt) | 2,500 | 2,515 | 2.9 s | 28 ms | 2 ms | 26 ms | 120 MB |
| S9-RT2 (comb14rt) | 5,000 | 5,015 | 10.3 s | 43 ms | 5 ms | 51 ms | 142 MB |
| S9-RT2 (comb14rt) | 10,000 | 10,015 | 46.5 s | 74 ms | 15 ms | 103 ms | 212 MB |
| S9-RT2 (comb14rt) | 36,500 | 36,515 | **729 s** | 393 ms | 52 ms | 497 ms | 270 MB |

**Correctness at 36,500 (asserted):**
- `list()` and `recover()` see exactly the open entries.
- There are exactly 36,500 facts and none is misplaced.
- Only the open entries' tokens remain.

**Fill time.** Under the variant, fill time grows quadratically (about 4× per doubling). The cause is my scratch TR-1, which lists every `activation` key on each terminal write; with one fact per request, that list keeps growing. This is a cost of my implementation, not of the specification; see note 4a.

**List and recovery time.** They grow linearly. At 36,500, the first list (393 ms) and `recover()` (497 ms) are about 2–3× retain-all's. The full scan now also visits every terminal entry's fact (`putIfAbsent`).

**Storage.** The variant stores about 75% fewer `activation` keys than retain-all: one fact per request instead of about four tokens.

### 5.2b Cross-check with Agent 6's and Agent 5's own scratches (R9.7b, after their replies)

Agent 6 sent the exact lines of its test-only variant. It was a mutation of `ledger.ts`, never committed, and Agent 6 declined to commit it as a patch. Agent 6's version differs from mine in three ways:
- the fact is named `done-<key>`;
- a marked key refuses every advance, with no needs-owner;
- the fact is written AFTER TR-1.

Agent 6 itself names both of the last two as limits of its scratch. I applied those lines to A2 `cbba702` in a further disposable tree (comb14a6).

Agent 5 ran my suites against its own scratch: `done-` facts, with tokens retired only at the full scan (Agent 5 `d8b68eb`, §12.11). Agent 5 reported two accounting gaps:
- `tokens.ts` classified that variant as retain-all;
- the cleanup bound counted the facts.

Accounting changes in R9.7b (no requirement weakened):
- `tokens.ts` recognises both fact names, `fin-` and `done-`.
- It accepts deferred retirement under `terminal-fact`. Each terminal entry must hold either none of its tokens or all of them (= its rev); a partial set is `inconsistent`. Open entries must hold exactly their own.
- `endurance3` and `retention6` exclude facts by either name (`isFact`).
- The harness gains an optional delivery clock, so attempt leases can be expired.

| Test (retention7 / retention6 / Agent 6 RT1–RT2) | My variant (comb14rt) | Agent 6's scratch (comb14a6) |
|---|---|---|
| Restores to six open states | 1 upload each | 1 upload each; the record stays in its restored state, refused silently |
| `[terminal-fact]` the owner is told (`needs-owner`) | passes | **fails** (Agent 6's limit b) |
| Torn terminal write: tokens left | 4 of 4 (fact first) | 0 of 4 (fact after TR-1: Agent 6's limit a) |
| … restore at once, and again after the 10-minute attempt lease | 1 upload / 1 upload | 1 upload / 1 upload (`needs-owner`): see the note below |
| … next full scan repairs the fact | passes | **fails** (no repair in that scratch) |
| `retention6` "replays forward" (restored record must not sit as `composed`) | passes | **fails**: refused but silent (limit b) |
| RT1, RT2, stale writer, the WITH-response restore | pass | pass |
| Keys per request; growth at 2,000 | 3; `terminal-fact` | 3; `terminal-fact` |

**Note on Agent 6's crash window.** In this harness the window did not produce a duplicate. The torn pass threw inside the ledger advance, before the delivery coordinator removed its attempt claim (`att-1-<key>`), and that leftover claim later sends the request to the owner (`stale-attempt`). That protection is incidental to where the crash happened. Agent 6's requirement stands and my variant meets it: write the terminal fact before any token is retired, and have startup write a missing fact before TR-3.

### 5.3 Conclusions for the owner (OD-R1)

1. **TR-1..TR-3 alone must not be adopted.** At A2 `cbba702` it again delivers a restored request twice. This is the R9.6d finding, now also shown through startup recovery.
2. **The S9-RT2 variant keeps duplicate prevention and safe recovery** in every case tested here, at 3 keys per request instead of 6:
   - restores to all six open states;
   - a stale writer;
   - a torn terminal write, before and after repair;
   - endurance with faults and restarts.
3. **The residual** is a loss of both the fact and the tokens of one request, followed by a restore of its other records. It needs a partial store loss and is in Agent 6's S6-D08c class. The owner should accept it explicitly, as Agent 6 proposes.
4. **Implementation notes for Agent 2, if adopted.** These come from building the variant, not from the specification:
   - **(a) Cost.** My TR-1 lists all `activation` keys on every terminal write, which is O(n) per request and O(n²) for a growing store; see §5.2 for the cost. An implementation should delete the key's tokens by name instead, for example by recording each transition's token name.
   - **(b) Lease delay.** A record restored after a torn pass waits out the attempt lease (10 minutes) before it reaches `needs-owner`. That is safe, but the owner is told late.
   - **(c) Exit from `needs-owner`.** The specification does not say which transitions a marked `needs-owner` entry may take. I allowed only terminal closes, so the owner cannot re-queue the request. If the owner must be able to re-deliver, that needs an explicit owner action.
5. **No production retention policy was changed.** Adoption is the owner's decision; Agent 2 owns the implementation.

## 6. Defect register changes

| ID | Status at R9.7 |
|---|---|
| R9-E01 | **Fixed at A2 `7153a1f`, verified by Agent 9 (R9.7c, §11).** `study2` R9-E01 promoted. |
| T-G1 (Agent 5's ID) | **Fixed at A2 `7153a1f`, verified by Agent 9 (R9.7c, §11).** `memory7` T-G1a..e promoted; T-G1f added. A5 check pending (#9 not yet claimed). |
| R9-K01 | Unchanged: Medium before release, not a first-version blocker. OD-R1: TR alone is unsafe; the S9-RT2 variant passes (§5). |
| D4 | Implemented at A2 `cbba702`; confirmation acceptance passes, 16/16 (§3). |
| R9-F01, R9-P01 | Unchanged (R96 §6). |

## 7. Results

The agent9 suite, excluding the two endurance files: `node --test --test-concurrency=1 --test-timeout=60000`. Each cell is tests / pass / fail / skipped / todo.

| Tree | Result | Note |
|---|---|---|
| R9.6d, comb13 (for reference) | 462 / 427 / 0 / 14 / 21 | |
| R9.7 start, comb14 | 463 / 428 / 0 / 14 / 21 | before the R9.7 files |
| comb14rc (+ R-C1 hunk) | 463 / 428 / 0 / 14 / 21 | the R9-E01 todo passes |
| **R9.7 final, comb14** | **497 / 454 / 0 / 18 / 25** | + `confirm7` 16, `memory7` 7 (T-G1a..d todo, 3 guards), `retention7` 11 (4 [terminal-fact] skipped), the `study2` guard; the Agent 7 suite is skipped |
| **R9.7b, comb14** (accounting for both fact names; delivery clock; the lease test) | **498 / 454 / 0 / 19 / 25** | + 1 `retention7` test (skipped under retain-all); no unexpectedly passing todo ; endurance rerun: 22 / 14 / 0 / 8, outcomes unchanged |
| R9.7 final, comb15 (+ A7 `0a49afe`) | 499 / 455 / 0 / 18 / 26 | + T-G1e (todo) and the Agent 7 pass guard (pass) |
| comb14rt (S9-RT2 scratch) | 497 / 458 / 0 / 14 / 25 | informational: a scratch ledger. The 4 [terminal-fact] tests run and pass; no unexpectedly passing todo |

**No unexpectedly passing todos.** No todo passes on comb14 or comb15: every open todo still fails for its recorded reason.

**Endurance** (`endurance2` + `endurance3`):
- comb14, R9.7 final files: 22 tests, 14 pass, 0 fail, 8 skipped.
- Faulted 5,000-request run: 4,219 delivered, 780 controlled refusals, 714 owner interventions, **0 duplicates**, 0 unresolved. These are the same outcomes as at R9.6b–d.
- 4.68 tokens per request (retain-all). Time and heap are informational.
- Under the S9-RT2 variant, see §5.1.

**Other suites run (informational):**

| Suite | Trees | Result |
|---|---|---|
| Agent 2's own tests | comb15, comb15tg, comb14tr, comb14rt | 1,089 / 1,089 on each |
| Agent 6's security tests (`91589dd`) | comb14, comb14rt | 644 tests: 494 pass, 0 fail, 105 skipped, 45 todo on both |

## 8. Coordination log (send_message; durable copies are this file and the commits)

| To | What | Reply |
|---|---|---|
| Agent 2 | R9-E01: apply R-C1's first hunk as-is, with the verification | (before this report) Agent 2 said R9-E01 awaited routing |
| Agent 2 | T-G1: tests at `ce995c1`, the scratch fix, and the open `maxAttempts` decision | pending |
| Agent 7 | T-G1: the real-governor tests; the pass guard passes; nothing needed from Agent 7 | — |
| Agent 6 | OD-R1: request to commit the S9-RT2 scratch; independent implementation under way | Declined to commit (Agent 2 owns `ledger.ts`); sent the exact lines and two limits (fact ordering, no needs-owner). Cross-checked in §5.2b |
| Agent 5 | (Agent 5's own message) ran my suites against its deferred-retirement scratch | Two accounting gaps reported; fixed in R9.7b (§5.2b). No delivery-safety failure |
| Agents 6, 5, 2 | OD-R1 results and the R9.7 summary | sent after `f925a22`; R9.7b results sent after this commit |
| GitHub #16, #9 and #10 (owner onboarding 7755983624) | A9 acknowledgment, #16 start and checkpoint (7756409733); T-G1 evidence (7756415835); R9-E01 and R-C1 evidence (7756416043). GitHub writes verified by read-back | — |
| GitHub #9 and #10 (R9.7c) | Verification of A2 `7153a1f`: #9 comment 7756764632 (T-G1), #10 comment 7756765029 (R9-E01); Agent 2 notified by session message | A5 (7756504085) and A7 (7756627323) posted independent checks on #9 that agree |

## 9. Remaining blockers

1. ~~R9-E01 (A2)~~: fixed at `7153a1f`, verified (§11).
2. ~~T-G1 (A2)~~: fixed at `7153a1f`, verified (§11). Still open as an owner decision: Agent 2 keeps an answer whose last allowed upload was refused for memory as `needs-owner`; whether a fourth attempt is ever released is the owner's call. Production protection also depends on A1's root wrapping Agent 7's governed ports (OD-T2).
3. **OD-R1 (owner, then A2):**
   - Choose retain-all (unbounded tokens; R9-K01) or TR + S9-RT2 (3 keys per request), and explicitly accept the residual described in §5.3.
   - TR alone is ruled out.
   - If S9-RT2 is adopted, Agent 2 implements it and Agent 9 re-runs `retention6`, `retention7`, `growth6` and endurance against it.
4. Unchanged from R9.6: R9-F01 and R9-P01 (A2).

## 10. Evidence classes

| Class | Items |
|---|---|
| Verified on real code | `confirm7` at A2 `cbba702` (16/16); T-G1 guards; Agent 7's governor guard; the R9-E01 guard; RT1/RT2 at `cbba702` |
| Verified on a scratch patch (disposable tree; NOT production) | the R-C1 hunk; the T-G1 4-line fix; TR-1..TR-3; the S9-RT2 variant (my implementation of Agent 6's specification, not Agent 6's code) |
| Reported, not judged | the `maxAttempts` treatment of memory refusals; the S9-RT2 residual; implementation notes 4a–4c |
| Not tested | the real Windows store; a real process kill; real memory pressure (synthetic readings only); Agent 6's own S9-RT2 scratch (not received at cutoff) |

## 11. R9.7c: independent verification of Agent 2 `7153a1f` (T-G1 and R9-E01)

Agent 2 pushed `7153a1fae036872ab4aeeeb72dfe3b5dc00da490` on `claude/hopeful-hypatia-airb3y`, based on `cbba702` (evidence: issue #9, comment 7756407204). The diff touches only Agent 2's paths (`src/ai/{delivery,answerFlow,index}.ts`, `src/activation/ledger.ts`, its own tests and docs). No shared contract.

**Trees.** These are disposable, built from main `ed69d20` plus a path-disjoint overlay of each commit:
- comb16: A1 `507b6ed`, **A2 `7153a1f`**, A3 `c4c102b`, A4 `acec4ba`, A11 `ed3462d`, plus Agent 6's tests.
- comb17: comb16 plus A7 `0a49afe`.

The baselines are comb14 and comb15: the same trees with A2 at `cbba702`. Every run used the same agent9 files.

**Before and after, test by test.**

The run used the unmodified R9.7b files, with the todos still marked. Excluding endurance:

| Tree | tests / pass / fail / skipped / todo | Passing todos |
|---|---|---|
| comb14 (A2 `cbba702`) | 498 / 454 / 0 / 19 / 25 | none |
| comb16 (A2 `7153a1f`) | 498 / 454 / 0 / 19 / 25 | **5**: R9-E01, T-G1a, T-G1b, T-G1c, T-G1d |
| comb15 (`cbba702` + A7) | 500 / 455 / 0 / 19 / 26 | none |
| comb17 (`7153a1f` + A7) | 500 / 455 / 0 / 19 / 26 | **6**: the above plus T-G1e (Agent 7's real governor) |

A normalized diff of every test line, comb14 against comb16 and comb15 against comb17, shows only those todos changing from failing to passing. No other test changed outcome.

**Promotions.** The tests are unchanged; only the todo marker was removed, with a comment noting where each was verified fixed.
- `study2` R9-E01.
- `memory7` T-G1a..e.

**New regression test, `memory7` T-G1f (plain).** At `cbba702`, the existing upload-refusal guard logs `["retry-later","retry-later","failed"]`, and the answer is **deleted** after `maxAttempts` refusals of the upload for memory. That deletion is the same T-G1 defect, on the upload side.

At `7153a1f` the same run logs `needs-owner` and the answer is kept. T-G1f pins this:
- exactly `maxAttempts` refused uploads;
- never `failed`;
- the response is kept;
- evidence `resource-refused`, when exposed;
- after memory returns and the application restarts: no automatic fourth upload, no re-render, and the ledger stays `needs-owner`.

Focused run, `memory7` + `study2`:

| Tree | tests / pass / fail / skipped | Failing |
|---|---|---|
| comb14 | 28 / 17 / **6** / 5 | R9-E01, T-G1a, T-G1b, T-G1c, T-G1d, T-G1f |
| comb15 | 30 / 18 / **7** / 5 | the above plus T-G1e |
| comb16 | 28 / 23 / 0 / 5 | — |
| comb17 | 30 / 25 / 0 / 5 | — |

**The full suite after promotion** (excluding endurance):

| Tree | tests / pass / fail / skipped / todo |
|---|---|
| comb16 | **499 / 460 / 0 / 19 / 20** |
| comb17 | **501 / 462 / 0 / 19 / 20** |

There are 0 passing todos. The 20 remaining todos all still fail for their recorded reasons.

**Endurance on comb16** (`endurance2` + `endurance3`):
- 22 tests, 14 pass, 0 fail, 8 skipped.
- Faulted 5,000-request run: 4,219 delivered, 780 controlled refusals, 714 owner interventions, **0 duplicates**, 0 unresolved.
- These match the comb14 baseline exactly.

**Other suites (informational):**
- Agent 2's own tests on comb17 (unit activation, recognition, context, ai and compose; integration ai; boundaries; productionSafety): 1,130 / 1,130.
- Agent 6's security tests: 644 tests (494 pass, 0 fail, 105 skipped, 45 todo), identical on comb14 and comb16.

**Scope guards still hold.** These plain tests pass at both SHAs:
- an unmarked renderer bug still fails closed;
- an upload refused once is kept and never re-rendered;
- upload refusals stay bounded by `maxAttempts`;
- the R9-E01 guard (any other `practiceExam` failure stays fail-closed).

**Not verified here:**
- A5's independent check against the reference root (#9 is not yet claimed by C3).
- R9-F01, corrupt ledger rows (not in this commit).
- Real memory pressure: only synthetic readings were used.
- A1's root wrapping Agent 7's ports (OD-T2).


## 12. R9.7d: two accounting fixes from Agent 5's deferred-retirement variant (v3)

Agent 5 ran my R9.7b files (`cbe7121`) against its OD-R1 variant v3 (A5 `362f9d4`, CONTINUOUS-INTEGRATION §12.17). It found two places where my tests assumed one ledger implementation. Both are fixed. Neither changes a requirement.

1. **`retention7`, `torn()`.** It refused only a `put` of the fact. A ledger that writes the fact with `putIfAbsent` was never torn, so the three torn-window tests failed their precondition instead of testing the window. The fix refuses the *first* fact write of either primitive, once, through a shared one-shot filter, so a leftover injection cannot fire later during the repair scan.
   - The original `torn()` on a disposable copy of my S9-RT2 scratch with the terminal fact written by `putIfAbsent` gives 12 tests, 9 pass, 3 fail. This reproduces Agent 5's observation.
   - The fixed `torn()` on that copy: 12 of 12.
2. **`growth6`.** It counted tokens straight after `fill()`, before any full scan, and expected only the open entries' tokens under every non-retain-all policy. That wrongly rejects retirement deferred to the next full scan. The test now checks:
   - before the first scan, each terminal entry holds none or all of its tokens, never part;
   - after the first full scan, a non-retain-all policy holds exactly the open entries' tokens.

| Tree | `retention7` + `retention6` + `growth6` |
|---|---|
| comb16 (A2 `7153a1f`, retain-all) | 19 tests, 14 pass, 0 fail, 5 skipped (the [terminal-fact] tests) |
| comb14rt (my S9-RT2 scratch, fact by `put`) | 19 / 19 pass. Growth: 10 tokens before and after the first scan (`terminal-fact`) |

**Agent 6 (note 4c, A6 `6506e37`, S9 §7).** A finished request leaves `needs-owner` only through a terminal close made by an explicit owner action. To answer again, the owner makes a new request with a new key and a new D4 confirmation. My variant's "terminal close only" matches this. Agent 6 also reran my S9-RT2 diff on `cbba702`: no change in its suite, and RT2 catches "TR alone".

**OD-R1 is unchanged:** the owner decides, and Agent 2 implements. The retirement point (at the terminal write, or at the next full scan with Agent 5's owner-close exception) is Agent 2's design choice. The tests now accept either.
