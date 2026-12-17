# Agent 9: failure injection, recovery and state-machine reliability (R9.1 §C, §D, §E)

This file consolidates the suggested FAILURE-INJECTION-PLAN.md and RECOVERY-TESTING.md, plus the state-machine section.

**Date:** 2026-12-15.

**Scope:** independent functional verification of the behaviour available at A1 `eb15e33`, A2 `1046a27` and A4 `706bbc7`.
- Lifecycle contract design is Agent 5's.
- Security recovery (lock epochs, authorization) is Agent 6's.
- No physical device was used. Every result is **synthetic [S]** on the shared mocks.

## 1. Utilities

All utilities live in `tests/reliability/agent9/`.

| Utility | File | What it injects |
|---|---|---|
| `faultyStore(inner)` | `faults.ts` | Fails the next *n* calls of `get`/`put`/`delete`/`list`, optionally filtered by namespace or key; read-only mode; call log |
| `scriptedUploadPort(script, {reconcile, idempotent})` | `faults.ts` | Per-attempt upload behaviour, with a device-side truth list: `ok`, `unavailable-not-sent`, `disconnected-unknown`, `stored-then-lost` (on device, reply lost), `hang` (until aborted). Reconcile: truthful, always `unknown`, always `absent`, or none |
| `scriptedLlm(script)` | `faults.ts` | Per-call reply, throw, `hang` (until aborted) or a slow reply |
| `within(ms, fn)` | `faults.ts` | A hard deadline for any test step, so a hang fails instead of blocking |
| `harness(opts)` | `harness.ts` | Mock device with 2 notebooks; a synthetic recognizer with per-page failure; engine, flow, chatbot and delivery over one injectable store. `restart()` rebuilds every object over the same store |
| `gatedLlm()` | `activation.test.ts` | A reply released by the test, to change the lock mid-generation |

Every utility is bounded: no unbounded loop, retry or timer. There are no new dependencies.

## 2. Failure-injection matrix (§C) [S]

All rows pass unless marked OPEN.

| Case | Injection | Verified bounded outcome | Test (`faultInjection.test.ts` unless named) |
|---|---|---|---|
| Device unavailable | Mock `pollChanges` rejects | Coded error; nothing reserved | "device unavailable …" |
| Device disconnected during upload | Port `disconnected-unknown` | `delivery-unknown`; held; never re-uploaded blindly | "unknown outcome without reconciliation …" |
| Export interrupted | `exportPages` rejects after the poll | No flow runs. The change event is already consumed, so the caller must retry (**R9-A01**) | "export interrupted …" |
| Partial document | One page missing from the export | No answer for the missing page; exactly one once it is complete | "partial document received …" |
| Recognition unavailable | All pages fail | Failures reported; no model call; no ledger entry; answered once after recovery | "recognition unavailable …" |
| Recognition incomplete | One page fails | Readable page answered once; the other later, with no duplicates | "recognition incomplete …" |
| AI provider unavailable | LLM throws | `failed (provider-failed)`; nothing composed; no automatic retry; an engine answer survives (W12) | "provider unavailable …", "engine result survives …" |
| AI never answers | LLM `hang` | Bounded by the chatbot timeout; mutex released | "provider that never answers …" |
| AI response malformed | Unparseable twice | Bounded repair attempts, then `invalid-response`; never an empty document | "malformed model output …" |
| Scientific solver unsupported or throws | Solver throws | Model answer still produced; not labelled verified | "a solver that throws …"; refusals in `math`, `physics`, `biology` tests |
| Study service unavailable | Store failure during a session write | Session unchanged and retryable; corrupt record → `STORAGE_CORRUPT` | `study.test.ts`. **End to end pending integration** (Agent 4 is not wired into Agent 2's flow) |
| Storage rejected: reservation | `put` fails on the ledger | No model call; next attempt answers exactly once | "ledger reservation rejected …" |
| Storage rejected: persistence | `put` fails on the response | `failed`, reported; nothing left in `composed` | "response persistence rejected …" |
| Storage read-only during delivery | Read-only store | Nothing reported delivered unless the ledger says so | "read-only storage during delivery …" |
| Storage cleanup fails after upload | One `delete` fails | **OPEN R9-D01**: reported `needs-reconciliation` while the ledger says `delivered` | "R9-D01 …" |
| PDF generation interrupted | Renderer throws | `failed`; nothing uploaded; no retry loop | "PDF generation fails …" |
| Upload definite failure | `unavailable-not-sent` × n | Same key and bytes each retry; stops at `maxAttempts` | "definite failure …" |
| Upload outcome unknown | `stored-then-lost` / `disconnected-unknown` | Held; reconcile `present` → finished with no second upload; `unknown` → stays held | "unknown outcome with an inconclusive reconcile …" |
| Cancellation during upload | Abort while the port hangs | Treated as unknown, **not** as "not sent" | "cancellation during upload …" |
| Cancellation during generation | Abort while the LLM hangs | Abandoned; not regenerated | "cancellation during answer generation …" |
| Degraded answer is visible | Engine-only path | **OPEN R9-C01**: warning not rendered | "R9-C01 (end to end) …" |

## 3. Recovery and interruption (§D) [S]

All in `recovery.test.ts` (9 tests, all passing) unless named.

| Interruption | Verified behaviour |
|---|---|
| Restart during answer generation | `recover()` reports 1 abandoned, then 0 (idempotent); the same command is not answered again; the LLM is called once |
| Restart between composition and delivery | Not abandoned; delivered exactly once |
| Restart during upload, reconcile available | Reconciled to exactly one document |
| Restart during upload, no reconcile | Held for the owner; no second upload; `resolveUnknown` completes it |
| Corrupted stored response | Reported failed; nothing garbled uploaded |
| Corrupted stored PDF | Re-rendered from the stored response to **identical bytes** (same key). A5 noted this contradicts "never re-rendered"; it is harmless only because rendering is deterministic, which is verified |
| Corrupted lock record | Fails closed (locked) until the PC unlocks |
| Lost upload reply **and** the `delivery-unknown` write fails | Still never re-uploaded |
| Delete-all, then restart | Learning records stay deleted (Agent 4 store) |
| Interrupted learning session | `study.test.ts`: write failure leaves the session unchanged; a persisted session resumes; a temporary one reports not found (no fabrication) |
| Repeated recovery | `recover()` twice: the second returns 0 |

**Verified that recovery does not:**

| Must not | Evidence |
|---|---|
| Lose acknowledged work without reporting it | Restart during generation is reported as `abandoned` (count returned); composed work survives a restart |
| Generate duplicate responses | ≤ 1 document per key: recovery tests, plus the generated delivery property (120 scripts) |
| Reuse invalidated authorization | A lock during generation abandons the answer (`activation.test.ts`). **Exception: lock→unlock during generation still delivers (A5 epoch finding / S6-I01, OPEN)** |
| Silently fabricate state | Corrupt lock → locked; corrupt response → failed; corrupt session → `STORAGE_CORRUPT`; temporary session after restart → not found |
| Retry an unknown upload | All unknown-outcome tests, plus the restart-during-upload and lost-reply tests |
| Restore deleted learning data | Delete-all + restart |

## 4. State-machine reliability (§E) [S]

No new production state machine was defined. The tests check behaviour against the documented lifecycle or an independent model.

| Machine | Method | Result |
|---|---|---|
| Response lifecycle (ledger) | Exhaustive (from, to) table against the documented lifecycle; terminal states have no exits | Pass. One undocumented transition, `delivery-pending → delivery-pending` (**R9-A06**, refer to A5) |
| Ledger advance sequences | Generated sequences: illegal or repeated steps change nothing; `attempts` counts `delivery-pending` entries only | Pass |
| Lock controller (activation state) | 200 generated operation sequences against an independent model of effective lock, refusals and epoch changes | Pass |
| Activation (A5 findings) | `activation.test.ts`: locked-era command inert; partial baseline refused | Pass. Epoch check **OPEN** |
| Delivery reconciliation | Generated port scripts (120): ≤ 1 document per key; delivered ⇒ on device; failed ⇒ not on device; attempts ≤ max | Pass |
| Change detection (A1) | `diffListings` partition and determinism; `diffPages` (identical / first sight / edited); polling back-off within [15 s, 10 min], stop after 5 failures, stop is terminal | Pass |
| Tutoring session (A4 `transition`) | 400 generated event sequences: reachable records valid; invalid or out-of-order events refused without side effects; closed states terminal; hint escalation monotone [1,2,3,3,3] | Pass |
| Flashcard scheduling (SRS) | Bounds, determinism, replay, early-review bound | Pass. **R9-A03** ambiguity on "easy" |
| Practice exam | Determinism and grading idempotence | Pass |
| Learning-profile updates | Covered only through session and deck tests; no profile state machine exposed at `706bbc7` | **Gap** (see the coverage register) |

**Specification gaps referred to Agent 5:**
1. At-least-once delivery of `ChangeEvent` (R9-A01).
2. Whether `delivery-pending → delivery-pending` is a valid retry edge (R9-A06).
3. Whether a cleanup failure after `delivered` is a reportable state (R9-D01).
4. Solver provenance for curated content (R9-I01).
5. Whether `pcExamLock` with a past end time should be refused (R9-A07, with A6).
