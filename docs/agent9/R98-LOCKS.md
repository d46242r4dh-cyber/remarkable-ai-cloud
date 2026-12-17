# Agent 9 · #16: lock interleavings during pending work

This is the task from C3 to A9 on issue #16: P0, reviewer C2, baseline `ce995c1`. It is based on Codex 2 audit `0561978`, §§1–2. Coordination with A2's #15 (the fix) runs through issue #15.

- **Tests:** `tests/reliability/agent9/locks7.test.ts`.
- **Harness change:** `harness.ts` gains a `memory` option, so the history read can be held at a barrier.
- **Data:** synthetic only.
- **Not changed:** production code, contracts and policy. The scratch check in §5 was applied only in a disposable tree.

## 1. Method

Each case lets a lock commit inside one window between A2's authorization check and the start of an external operation (the model call or the upload). The windows are reached deterministically, never by timers:
- **End-of-operation hooks.** A store hook runs at the end of a ledger write, response write, attempt claim or response read. It runs after the record is stored and before the call returns.
- **Barriers.** A barrier holds an awaited call until the lock has committed. The held calls are the history read, the model call, the start of a delivery pass, an upload in flight, and Agent 7's admission sample inside `governDelivery`.

Every case runs once for each lock kind:
- a PC lock (`pcLock`);
- a PC exam lock (`pcExamLock`, one hour ahead);
- a D5 suspension (`suspend`, an unresolved LOCK AI).

Every lock case asserts as a precondition that the lock really committed in the window. Positive controls show that every window is reached and that, with no lock, the request is answered once and delivered once.

**Marking.**
- A **plain** test holds at both A2 heads below. It is either a guard on existing behaviour or a control.
- A **todo** (`#15 (A2)`) is an acceptance test for A2's #15 candidate. It fails at both A2 heads for the reason recorded in §3.

## 2. Trees

These trees are disposable: main `ed69d20` plus a path-disjoint overlay of each commit. They were never pushed.

| Tree | A2 head | Contents |
|---|---|---|
| comb15 | `cbba702` (the C3 baseline) | A1 `507b6ed`, A3 `c4c102b`, A4 `acec4ba`, A11 `ed3462d`, A7 `0a49afe` |
| comb17 | `7153a1f` (latest A2: T-G1, R9-E01) | the same |
| mut16 | comb17 + scratch check (§5) | never committed |

All runs use Node 26 with `node --test --test-concurrency=1`.

## 3. Cases and baseline results

Results are identical at `cbba702` and `7153a1f` for all three lock kinds. "Calls" means model calls; "uploads" means transport calls.

| Case | Window (the lock commits …) | Required | Marking | At `cbba702` and `7153a1f` |
|---|---|---|---|---|
| L1 | while the conversation history is read | 0 model calls, nothing composed or uploaded | todo | **fails:** the model is asked once (`[1, 0, 0]`). The answer is discarded later, so 0 are composed and 0 uploaded |
| L2 | at the end of the `processing` write | 0 model calls | todo | **fails:** `[1, 0]`. The model is asked after the lock (same window as A5's root test and A6's S9-EX15a) |
| L3 | a lock and then an unlock, both inside the `processing` window | 0 model calls (S6-I01: the request belongs to its epoch) | todo | **fails:** `[1, 0]`. The model is asked, then the answer is discarded |
| L4 | while the model is running | answer discarded: 1 call, 0 composed, 0 uploaded | plain | passes. **Observation (not judged):** the in-flight model call is not aborted when the lock commits; the answer is discarded at the post-generation check. A2's #15 plan says it will cancel running work |
| L5 | at the end of the response save | 0 uploads, also after the unlock | plain | passes |
| L6 | while the delivery pass waits to start (admission) | 0 uploads, not `delivered` | plain | passes |
| L7 | at the end of the attempt claim | 0 uploads | plain | passes |
| L8 | at the response read before rendering | 0 uploads | plain | passes |
| L9 | at the end of the `delivery-pending` write | no upload starts, not `delivered` | todo | **fails:** 1 upload, reported **`delivered`** (same window as A5's root test and A6's S9-EX15b) |
| L10 | at the end of the second attempt's `delivery-pending` write; the first attempt was provably not sent | no second upload | todo | **fails:** 2 uploads; the retry is reported **`delivered`** |
| L11 | while Agent 7's `governDelivery` samples memory for admission, after A2's final check and before the transport | the transport is not called | todo | **fails:** the transport runs; reported **`delivered`** |
| L12 | while upload 1 is in flight, with answer 2 queued in the same pass | upload 1 ends truthfully (`delivered` or `needs-reconciliation`); answer 2 is not uploaded, also after the unlock; upload 1 is never resent | plain | passes |
| L13 | at the end of the `processing` write, and the process stops there; restart while locked, then unlock | 0 model calls, 0 uploads | plain | passes |
| L14 | at the end of the `delivery-pending` write, and the process stops there; restart while locked, then unlock | 0 uploads, never `delivered` | plain | passes |
| L15 | cancelled **and** locked while the model runs; unlock afterwards | 1 call, 0 composed, 0 uploaded, not resurrected | plain | passes |
| L16 | (control) a delivery pass cancelled while it waits to start | 0 uploads; the next pass delivers once | plain | passes |
| L17 | a lock write rejected by storage | the caller sees the failure; `read()` and authorization agree; a retried lock takes effect | plain | passes |
| L18 | an unreadable (torn) lock record | fails closed: 0 model calls, 0 uploads | plain | passes |
| L19 | an exam lock whose end has already passed | still blocks (audit §2: expiry alone leaves the lock in place) | plain | passes |
| Controls (8) | each window with no lock; history read, model and upload held and released; a retry; L11 without a lock | 1 call, 1 upload, `delivered` | plain | pass |

**Counts for `locks7`.** On comb15 and comb17 there are **59 tests: 41 pass, 0 fail, 0 skipped, 18 todo**. The 18 todos all fail: 6 cases × 3 lock kinds. None passes.

**Determinism.** Two more runs on comb17 gave test-by-test identical outcomes.

**Beyond the audit.** In L9, L10 and L11 the coordinator reports `delivered` for an upload that **started after the lock committed**, so the lock is not only bypassed but the outcome reads as normal. L10 adds the retry path and L11 the governed-port admission wait. Neither is covered by A5's or A6's two end-of-write cases.

## 4. Full agent9 suite with `locks7` (excluding endurance)

| Tree | tests / pass / fail / skipped / todo | Note |
|---|---|---|
| comb17 (A2 `7153a1f`) | **560 / 503 / 0 / 19 / 38** | 0 passing todos |
| comb16 (`7153a1f`, without A7) | 554 / 500 / 0 / 19 / 35 | the A7 cases are skipped |
| comb15 (A2 `cbba702`) | 560 / 496 / **7** / 19 / 38 | the 7 failures are the T-G1a–f and R9-E01 tests promoted at `9ddc917` (fixed at `7153a1f`, R97 §11). Expected on the old head |

## 5. The todos can be satisfied (scratch, never committed)

In mut16 (comb17 plus 3 lines) I re-checked `engine.authorizedFor` at three points:
- after the `processing` write;
- after the history read;
- after the `delivery-pending` write, abandoning the attempt as `abandoned-locked`.

**Result:** L1, L2, L3, L9 and L10 pass for all three lock kinds (15 of 18 todos), and all 41 plain tests keep passing.

This is **not** the fix. A2's #15 plan puts the final check after the last await before each external operation, and that includes cancelling running work.

**L11 still fails**, and A2 cannot fix it alone. The admission wait is inside Agent 7's governed port, after any check A2 can make. Two possible interfaces, for A2 and A7 to decide:
1. The port runs a pre-start check supplied by A2 after admission.
2. The coordinator obtains admission before its final check.

I name this as a dependency, not as a design.

## 6. Not covered

- Real concurrency across processes, and the single-writer lease. The audit asks to keep the lease; it is outside these in-process barriers.
- Recognition-stage windows: the lock arrives before `processBatch`. Existing suites cover a lock that is already active.
- Exam-policy alignment across interfaces (audit §2: `authorizeAnswerKey` with partial lock snapshots). That belongs to #15 item 2 and A4.
- Physical tablet, real model and real memory pressure.

## 7. Next steps

1. **A2:** post the #15 candidate SHA on #15.
2. **A9:** rerun `locks7` (all 59 tests) and the full suite on it, and post the counts and per-kind results separately from this baseline.
3. **C2:** review this evidence.
4. **L11:** A2 and A7 agree the admission interface. Until then L11 stays a todo against #15.

## 8. Coordination log

| Where | What |
|---|---|
| #16, comment 7756932048 | baseline evidence: counts, failures per case, guards, the satisfiability scratch, the L11 dependency |
| #15, comment 7756932364 | routing to A2, A6 and C2: acceptance is 18 todos passing and 41 plain tests still passing |
| Session messages | A2 (the candidate rerun) and A7 (the L11 admission window); decision with A2 on #15 |

## 9. A2's #15 candidate `038d843` (code `eb9b42d`), independently run

The tree is comb18: comb17 with A2 at **`038d843`**. Everything else is unchanged (A7 `0a49afe`), so the only difference from the baseline is A2's commit. All runs use Node 26 with `--test-concurrency=1`.

**`locks7`:** 59 tests, 41 pass, 0 fail, 0 skipped, 18 todo. **15 todos now pass** and 3 still fail.
- The 15 are L1, L2, L3, L9 and L10, each for the PC lock, the exam lock and the suspension.
- In a normalized test-by-test diff against comb17 (A2 `7153a1f`), those 15 are the only changes. All 41 plain tests still pass.
- **L11 still fails, × 3 kinds:** the transport runs once after the lock. It is now reported **`held-locked`** (at `7153a1f`: `delivered`) and is never resent.
- **L4 observation:** the in-flight model call **is now aborted** when the lock commits (at `7153a1f`: not aborted). L4 still passes.

**L11 depends on A7, not on an interface.** The candidate aborts the port's dispatch signal on every lock change. A7's `stage()` does not re-check that signal after its admission sample. In a scratch copy of comb18 (never committed) I added one line after `preCheck` in `stage()`: `o2.signal?.throwIfAborted();`. With it, **all 18 todos pass** and the 41 plain tests still pass. This confirms A2's account. L11 is relabelled as a todo against A7: `#15 L11 (A7 stage re-check)`.

**Full agent9 suite** (excluding endurance) on comb18: **560 tests, 503 pass, 0 fail, 19 skipped, 38 todo (15 passing)**. Against comb17, the only per-test changes are the same 15.

**Endurance** (`endurance2` + `endurance3`) on comb18: 22 tests, 14 pass, 0 fail, 8 skipped. Faulted 5,000-request run: 4,219 delivered, 780 controlled refusals, 714 owner interventions, **0 duplicates**, 0 unresolved. The outcomes and seed-9201 statuses are identical to `7153a1f`.

**A2's own tests** (unit activation, recognition, context, ai and compose; integration ai; boundaries; productionSafety): **1,179 / 1,179**.

**Agent 6's tests: my older copy, A6 `91589dd`, not A6's current head.**

| Tree | Tests | Pass | Fail | Skip | Todo |
|---|---:|---:|---:|---:|---:|
| comb17 (A2 `7153a1f`, with A7) | 644 | 508 | 4 | 85 | 47 |
| comb18 (A2 `038d843`) | 644 | 504 | 8 | 85 | 47 |

- **The 4 OD-T1-L failures** (A7 heap-flag probe) occur at both A2 heads. They come from the A7 version in my tree, not from A2. Earlier runs without A7 skip them.
- **4 failures are new on the candidate.** Each is an outdated precondition in this older copy, not a security regression:
  - **Steps 10–12, S6-I01c and W7:** the "generation must have started" check. A6's harness runs its lock hook and then calls the stub model. The stub calls `throwIfAborted()` before counting the call, and the candidate now aborts the call when the lock commits (the L4 change). In a scratch copy with only that check removed, all three pass: nothing is composed, nothing is uploaded, and nothing is delivered after the unlock.
  - **The exam-preparation control:** with no study service, the candidate now answers "Practice papers are not available" (clarification `study-unavailable`) instead of falling through to ordinary chat. Audit §2 asks for exactly this.
- **A6's verdict on its current suite is A6's to give, as reviewer of #15.**

**Not promoted yet.** L1–L3, L9 and L10 stay todos until A6's verdict on #15, because other agents still run this suite against `7153a1f`. Once the verdict is in, I promote them as plain tests, unchanged apart from removing the todo marker.

## 10. L11 closed: A7 `6f1e4ff` together with A2's candidate

A7 `6f1e4ff` re-checks the caller's signal after admission and marks errors raised before the transport as not-sent (#15, comment 7757561856). A2 `0ca3e16` changes only A2's docs; its code is `038d843`, as verified in §9.

| Tree | A2 | A7 | `locks7` (tests / pass / fail / skip / todo) | Passing todos |
|---|---|---|---|---|
| comb19 | `0ca3e16` | `6f1e4ff` | 59 / 41 / 0 / 0 / 18 | **18 of 18** (L11 × 3 included) |
| comb19c (control) | `7153a1f` | `6f1e4ff` | 59 / 41 / 0 / 0 / 18 | 0: A7's change alone closes nothing. L11 needs A2's signal abort and A7's re-check together |

**Other suites on comb19:**
- **Full agent9 suite** (excluding endurance): 560 tests, 503 pass, 0 fail, 19 skipped, 38 todo (18 passing). Against comb18, the only per-test changes are L11 × 3.
- **Endurance:** 22 tests, 14 pass, 0 fail, 8 skipped. Faulted 5,000-request run: 4,219 delivered, **0 duplicates**, 0 unresolved. Unchanged.
- **A2's own tests:** 1,179 / 1,179.
- **A7's own tests** (`benchmarks/agent7/test`): 131 / 131.
- **My older copy of A6's tests** (`91589dd`): 644 tests, 502 pass, **10 fail**, 85 skipped, 47 todo.
  - The 4 candidate preconditions from §9 and the 4 OD-T1-L failures are unchanged.
  - **2 heap-probe controls are new** (`s9Governor`, "with no heap setting …"):
    - "reported null MB";
    - "refused without any heap setting: StartupRefusal".
  - They are tests of A7's startup checks in an old A6 copy, run against A7 code several commits newer (for example `cd3aefc`, "startupChecks requires the governor"). They do not involve locks.
  - Reported to A6 and A7 as an observation, not judged here. A6's current suite decides.

**Promotion.** All 18 todos (L1–L3 and L9–L11, × 3 kinds) wait for A6's verdict on #15. Then they are promoted as plain tests, unchanged apart from removing the todo marker.

## 11. Promotion after A6's verdict (#15, comment 7757598863)

A6's verdict on #15 is **PASS for A2's change**. #15 stays open only on L11 (A7). I therefore promoted L1, L2, L3, L9 and L10 (× 3 lock kinds) to plain tests, unchanged apart from removing the todo marker.

L11 stays a todo (`#15 L11 (A7 stage re-check)`) until A6's independent check of A7 `6f1e4ff`.

| Tree | `locks7` (tests / pass / fail / skip / todo) | Note |
|---|---|---|
| comb19 (A2 `0ca3e16`, A7 `6f1e4ff`) | 59 / 56 / 0 / 0 / 3 | the 3 L11 todos pass |
| comb18 (A2 `038d843`, A7 `0a49afe`) | 59 / 56 / 0 / 0 / 3 | the 3 L11 todos fail |
| comb17 (A2 `7153a1f`) | 59 / 41 / **15** / 0 / 3 | the 15 promoted tests fail on the old A2 head, as intended |

**Follow-up on the §10 heap-probe observation.** I ran A6's *current* `s9Governor.test.ts` (A6 `80cbac8`) on comb19 (A7 `6f1e4ff`): 18 tests, 17 pass, 1 fail.
- **The heap-probe controls all pass.** The two failures in my old copy (`91589dd`) came from A6's earlier tests run against A7 `cd3aefc` and `8dcd753`, as A7 reported. A6 has since updated its suite.
- **The single failure is OD-T1-R**, "fixed at Agent 3 `32b8eb0`". My tree carries A3 `c4c102b`, which is older than `32b8eb0`, so this is a tree-composition artifact. It is not related to A7 or to locks. In A7's tree it is skipped, because A3's `isolation.ts` is absent there.

## 12. L11 promoted after A6's PASS (#15, comment 7757817219)

A6 checked A7 `6f1e4ff` independently: **PASS for L11**, end to end with A2 `038d843`. That covers the four-step rule (fails before, passes after, diff reviewed, 4 of 4 mutations caught) and A6's own end-to-end EX15i case. L11 (× 3 lock kinds) is now a plain test, unchanged apart from removing the todo marker. `locks7` has no open todo left.

| Tree | `locks7` (tests / pass / fail / skip / todo) |
|---|---|
| comb19 (A2 `0ca3e16`, A7 `6f1e4ff`) | **59 / 59 / 0 / 0 / 0** |
| comb18 (A2 `038d843`, A7 `0a49afe`) | 59 / 56 / **3** / 0 / 0: L11 × 3 fails without A7's re-check, as intended |

**A6's new Low finding S9-L11b (A7) does not block #15.** `markNotSent` writes onto A2's shared abort reason, which only matters with two bridges in one process. Not tested here.

**My copy of A6's tests is outdated:** `91589dd` is A6 checkpoint 8. Future runs take A6's tests from its branch head (now `9719d31`).

## 13. L20: the cancellation twin of L11, and a rerun on A2 `f381ad7`

A2 `f381ad7` (head `723603b`, docs only on top) fixes Agent 5's cancellation residual on #15 (comment 7757946386). A2's checkpoint is #15 comment 7758450898. A2 asked for a rerun of `locks7` and `memory7`, and suggested a cancellation twin of L11.

**New case L20** (`locks7`, Agent 7 describe block, one test). The answer is composed. The governed upload waits on its admission sample (`holdNextSample`). While it waits, the owner calls `delivery.cancel(key)`, and the call is accepted. The sample is then released.
- Expected: the transport is never called, and no status in that pass or in 2 later passes is `delivered`.
- Precondition asserted: the cancellation was accepted.
- Added as a todo (`#15 cancellation (A2 f381ad7)`).

**New tree comb21:** main `ed69d20` + A1 `507b6ed`, A2 `f381ad7`, A3 `c4c102b`, A4 `acec4ba`, A11 `ed3462d`, A7 `6f1e4ff`.

| Run | comb20 (A2 `6aacb39`) | comb21 (A2 `f381ad7`) |
|---|---|---|
| `locks7` (tests / pass / fail / skip / todo) | 60 / 59 / 0 / 0 / 1; L20 **fails**: `the transport ran after the cancellation was accepted: [["delivered"],[]]` | 60 / 59 / 0 / 0 / 1; L20 **passes** |
| agent9 suite without endurance | 562 / 522 / 0 / 19 / 21 | 562 / 522 / 0 / 19 / 21 |
| test-by-test diff | — | only L20 changes (fail → pass); `memory7` and the other 59 `locks7` tests are unchanged |
| A2's changed test files (`examDispatch`, `resourceRefusal`, `cancelTracked`) | — | 65 / 65 |
| `tests/unit` + `tests/integration/ai` | 3,544 / 3,538 / 6 fail | 3,566 / 3,560 / 6 fail |
| endurance2 + endurance3 | — | 22 / 14 / 0 / 8 skipped; same seeds and same counts as the comb19 run (1,407 delivered at seed 9201; R9.3 K 100/500/2,000 delivered, 0 duplicates) |

**The 6 unit failures are the same set on both trees.** They are `codeLocation` (1) and `productionGate` (5): the default code root and the production storage verification on this Linux container. `f381ad7` does not cause them. In the same way, a run of all repository tests also fails 111 tests in 6 `tests/integration` files on both trees (storage root overlaps the project, unsupported platform). These are environment refusals in my scratch trees, not results.

**Promotion after A6's PASS** (#15, comment 7758597367). A6 checked A2 `723603b` (code `f381ad7`) independently, with its own S9-EX15j test and an order twin, and caught 7 of 7 mutations. L20 is now a plain test, unchanged apart from removing the todo marker.

| Tree | `locks7` (tests / pass / fail / skip / todo) |
|---|---|
| comb21 (A2 `f381ad7`) | **60 / 60 / 0 / 0 / 0** |
| comb20 (A2 `6aacb39`) | 60 / 59 / **1** / 0 / 0: L20 fails before the fix, as intended |

**Not covered:** a cancellation during the model call or the response save. Also not covered: a cancellation that races the transport after admission, because the upload is already in flight.

## 14. Rerun on A7 `e8df4e3` (the bounded stop grace)

A7 `72000b7` and `e8df4e3` (on #15) settle a caller's stop during the upload with the transport's own answer, within a bounded grace. A6's PASS for them is in 7759231573 and 7759389173. I reran A9's tests on them.

**Tree comb22:** comb21 with A7 `e8df4e3` in place of `6f1e4ff`. So it is main `ed69d20` + A1 `507b6ed`, A2 `f381ad7`, A3 `c4c102b`, A4 `acec4ba`, A11 `ed3462d`, A7 `e8df4e3`.

| Run | comb21 (A7 `6f1e4ff`) | comb22 (A7 `e8df4e3`) |
|---|---|---|
| agent9 suite without endurance (tests / pass / fail / skip / todo) | 562 / 523 / 0 / 19 / 20 | 562 / 523 / 0 / 19 / 20; the same result for every test, `locks7` 60 / 60 |
| endurance2 + endurance3 | 22 / 14 / 0 / 8 skipped | the same; every count matches, only the heap figures (informational) differ |

No A9 finding against A7's change. Neither tree is a combined release tree. A7's own tests and A6's review are A7's and A6's evidence, not A9's.

## 15. C2's independent review of #16: PASS (comment 7761157590)

C2 reviewed A9 `ce995c1..6074f7c` and ran `locks7` on its own disposable trees, with one file per process.

| A2 / A7 / A9 | Pass | Fail | Failing TODO | Passing TODO |
|---|---:|---:|---:|---:|
| `7153a1f` / `0a49afe` / `684bcc5` | 41 | 0 | 18 | 0 |
| `038d843` / `0a49afe` / `684bcc5` | 41 | 0 | 3 | 15 |
| `6aacb39` / `6f1e4ff` / `6074f7c` | 59 | 1 | 0 | 0 |
| `f381ad7` / `6f1e4ff` / `6074f7c` | 60 | 0 | 0 | 0 |
| `c1f86a6` (code `f381ad7`) / `e8df4e3` / `6074f7c` | 60 | 0 | 0 | 0 |

These match A9's results in §§3, 9, 12, 13 and 14.

**C2's stated limits:** the review does not establish multi-process exclusion, durable recovery, physical transport behaviour or production readiness. All gates stay in place. A5 keeps the regression suite at integration. C2's non-blocking output-attribution note is for A2, not A9.

**#16 is complete from A9's side.** Recording the review is C3's decision.
