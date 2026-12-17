# #15: the final lock check is one step with starting work (Agent 2)

C3 queue item #15 (P0). Owner: Agent 2. Independent check: Agent 6. Adversarial coverage: Agent 9.

**Status (2026-12-16):** Agent 6's verdict is PASS for Agent 2's change (candidate `038d843`, code `eb9b42d`;
GitHub comment 7757598863). L11, on Agent 7's side, is closed by Agent 7's `6f1e4ff` (§5.1): Agent 6 verified
it end to end (`9719d31`), and Agent 9 promoted its L11 tests (`a5d6fdc`). Agent 7's `1316afd` answers Agent 6's
finding S9-L11b. Agent 5 verified #15 through its root (`0d78704`), and then found one residual (7757946386): a
cancellation accepted while the upload waited for its admission reading still let the upload run. §7 fixes it
(`f381ad7`). Agent 6's verdict is PASS (7758597367). Agent 9's L20 fails before the fix and passes after it
(7758761883), and Agent 5 promoted its root test (7758913134). Agent 5's later precision finding is closed on
Agent 7's side (end of §7).
Source: Codex 2 audit `0561978`, §1 (exit test) and §2. Base: `cbba702`; previous head `7153a1f`.

The change stays inside Agent 2's areas:
- `src/activation/lockState.ts`, `src/activation/engine.ts`, `src/activation/index.ts` (exports);
- `src/ai/answerFlow.ts`, `src/ai/delivery.ts`, `src/ai/bounded.ts`, `src/ai/study.ts`;
- tests in `tests/unit/activation/`, `tests/unit/ai/` and `tests/integration/ai/`.

No shared contract changed, and no dependency was added. All tests use synthetic data. Nothing here touched
the tablet, a model, Ollama or private notebook content. Nothing was merged.

## 1. The defect

Codex 2 §1 found mock work started after a PC exam lock had committed. The checks and the starts were
separate steps, with awaits between them:
- The flow checked `authorizedFor`, then awaited the `processing` journal write and the history read, and
  only then called the model or the study service.
- The coordinator checked `stillUnlocked`, then awaited the `delivery-pending` journal write, and only then
  called `uploadPdf`.

A lock that committed during one of those awaits did not stop the start. Work that was already running when
a lock committed kept running: nothing told it to stop. An upload waiting inside a governed port for
resource admission started after the lock.

Codex 2 §2 found three more gaps in the study path:
- `authorizeAnswerKey` released the key for `{ locked: false }` and for `{}`: a missing exam state read as
  "no exam".
- The flow passed constant `false` flags to the study policy instead of the state read at the time.
- With no study service, an exam-preparation request fell through to ordinary chat.

## 2. The rule now

**Nothing starts after a lock commits.** Every external operation for a request starts only through
`engine.dispatch`:

| Operation | Where | Caller's own check |
|---|---|---|
| Model call (chat) | `answerFlow.answerOne` | durable cancellation (`responses.cancelled`) |
| Practice-paper call (study) | `answerFlow.answerOne` | durable cancellation |
| Upload | `delivery.upload` | durable cancellation (`isCancelled`) |
| Reconciliation query | `delivery.settleUnknown` | none (the pass signal) |

**Work already running is told to stop** before a lock change is written. Its signal aborts with a
lock-change reason.

### 2.1 Lock controller (`src/activation/lockState.ts`)

- **`guard(op)`** runs `op` inside the process-wide lock order (the same chain that serializes every lock
  operation). `op` receives the lock as read there. A store fault reads as locked (fail closed). No lock
  change of this process commits until `op` returns. The guard is held only for the check and the start,
  never while the work runs.
- **`track(signal)`** returns `{ signal, done }`. The returned signal aborts when the given signal aborts,
  or when a lock change is written. `done()` releases the tracking.
- **Every lock write stops tracked work first.** `write()` calls `abortTracked()` before it puts anything.
  Every write either locks or starts a new epoch, so a write always invalidates earlier work.
- **`isLockChange(reason)`** recognizes the abort reason. It is an `Error` named `LockChanged`, registered
  in a module-private `WeakSet`, so a look-alike error is not taken for it.
- Tracking is process-wide, like the lock order. A lock change anywhere in the process stops every tracked
  operation. Over-cancelling is the safe direction.
- Lock writes from another process are excluded by the single-writer lease (OD-P1f-7 as decided: "Defer
  multiple lock writers. Enforce the single-writer restriction"; Agent 5 register D10; Agent 1's store,
  W1). This change keeps it and does not replace it.

### 2.2 Activation engine (`src/activation/engine.ts`)

**`dispatch(key, signal, start, still?)`** runs, inside `lock.guard`:
1. the pass signal: aborted → `cancelled`;
2. the caller's check `still()`: false or a throw → `cancelled`;
3. the lock as read in the guard (PC, exam, D5 suspension, handwritten, fail closed): locked → `locked`;
4. the request's epoch in the ledger: missing or different → `stale-epoch`;
5. the pass signal again;
6. `track(signal)`, then `start(trackedSignal)`, exactly once.

It returns `{ started: true, result, signal }` or `{ started: false, reason }`. A synchronous throw in
`start` is a started, rejected operation, never a refusal. A lock controller without `guard` and `track` (a
partial fake) refuses every dispatch.

`still` runs inside the lock order, so it must not read the lock (`lock.read`, `stillUnlocked`,
`authorizedFor`, `studyLock`): that would wait on itself.

**`exclusive(op)`** runs `op` in the lock order. `delivery.cancel()` uses it, so a durable cancellation
never lands between a dispatch's check and its start.

**`cancelStarted(key)`** (§7) stops the work this engine started for one request and has not yet seen settle.
Its signal aborts with a reason that `isCancellation()` recognizes; `isLockChange()` is false for it. Other
requests' work runs on. `dispatch` registers each start under its ledger key for this.

**`studyLock(key)`** returns the study policy's lock state, read now: `{ locked: false, examActive: false }`
only while the request is authorized; otherwise locked, with the exam state.

### 2.3 Answer flow (`src/ai/answerFlow.ts`)

- The model call and the practice-paper call go through `dispatch`, after the `processing` journal write
  and the history read. A refusal abandons the request (`cancelled` or `locked`); nothing is composed.
- A call stopped by a lock change is abandoned as `locked`. A pass cancellation is `cancelled`, and so is a
  call stopped by the owner's cancellation (§7), never `failed`.
- **No study service:** an exam-preparation request gets a clarification ("Practice papers are not
  available"; note `study-unavailable`). The model is not called. Codex 2 §2: "Never substitute ordinary
  chat for a questions-only paper."
- After the model returns, the state from `studyLock` is checked and given to `applyStudyPolicy`. A locked
  state abandons the request. The existing final `authorizedFor` check is kept.

### 2.4 Delivery coordinator (`src/ai/delivery.ts`)

The upload starts through `dispatch` after the `delivery-pending` journal write. The port receives the
tracked signal: a lock change tells it to stop. The coordinator waits for the port's own outcome, bounded by
the pass signal only, so it reports what really happened.

| Case | Ledger | Report |
|---|---|---|
| Refused at the start: locked | `abandoned` | `abandoned-locked` |
| Refused at the start: new epoch | `abandoned` | `abandoned-stale-epoch` |
| Refused at the start: durable cancellation | `abandoned` | `abandoned-cancelled` (OD-1) |
| Stopped by a lock; the port reports not sent | `abandoned` | `abandoned-locked`, or `abandoned-stale-epoch` if unlocked again |
| Stopped by a lock; possibly sent | `delivery-unknown` | `held-locked`, or `held-stale-epoch` if unlocked again |
| Stopped by the owner's cancellation (§7); the port reports not sent | `abandoned` | `abandoned-cancelled` |
| Stopped by the owner's cancellation (§7); possibly sent | `delivery-unknown` | `needs-reconciliation`, never retried |
| The port finished despite the lock or the cancellation | `delivered` | `delivered`, once |

The journaled attempt stays counted in every case. A held upload is reconciled under the existing rules:
never retried blindly, never resumed in another epoch without the owner.

The reconciliation query also starts through `dispatch`. A lock while it is prepared or running leaves the
entry `delivery-unknown` (`held-locked` or `held-stale-epoch`); a pass cancellation marks it
`during-reconciliation`. A query stopped by the owner's cancellation leaves it `needs-reconciliation` (§7).

`cancel(key)` runs in the lock order (`exclusive`). For an entry in `reserved`, `processing`,
`delivery-pending`, `delivery-unknown` or `needs-owner`, it first stops any work already started for that
request (a model or study call, an upload, a reconciliation; often there is none), then writes the marker (§7).
A `composed` entry has nothing running: an upload starts only after `delivery-pending` is journaled.

The single-owner claims (S6-D06 attempt tokens, `putIfAbsent`) and the request mutex are unchanged.

### 2.5 Bounded calls (`src/ai/bounded.ts`)

`callBounded(fn, signal)` never invokes `fn` once the signal has fired. It checks before scheduling and
again inside the microtask that calls `fn`.

### 2.6 Study policy and answer keys (`src/ai/study.ts`)

- **`isUnrestricted(lock)`** is true only for an object with `locked === false` and `examActive === false`.
  Anything else (missing, partial, `null`, strings, numbers) is restricted.
- **`authorizeSolution`** withholds full solutions unless the state is unrestricted.
- **`authorizeAnswerKey`** releases the key only when all of these hold:
  - the state is unrestricted (an exam state of `true` is reported as `exam-active`);
  - `explicitRequest` is exactly `true`;
  - both request keys are non-empty strings of at most 128 characters;
  - the two request keys differ (a separate request);
  - the paper has at least one question.

The binding of a key request to the original paper's content is **not** implemented. It needs the owner's
answer-key mechanism (P-13), and it would change the request shape that Agent 9's tests use. The exact
proposal is in §5.3.

## 3. Codex 2 exit test → tests

`examDispatch` is `tests/integration/ai/examDispatch.test.ts`; `dispatchGuard` is
`tests/unit/activation/dispatchGuard.test.ts`.

Every `examDispatch` row commits the lock through the store, at the moment named, and counts the model,
study, device-upload and reconcile starts made after the lock record landed. The lock kinds are: PC lock,
PC exam lock, D5 suspension, handwritten LOCK AI, and a lock followed by an unlock (a new epoch).

| Codex 2 requirement | Tests |
|---|---|
| Revalidate epoch, lock, suspension and cancellation after the journal write | `examDispatch`: the `processing` write and the `delivery-pending` write, each for all 5 kinds; a durable cancellation during each write |
| Serialize the final check and the start with PC lock changes | `dispatchGuard`: "guard runs with the lock as read inside the order…", "atomic: a lock requested during the final check commits only after the start…", "exclusive…" |
| Including work waiting for resource admission | `examDispatch`: a port that re-checks its signal after admission → `held-locked`, never reaches the device. LIMIT row: a port that does not re-check (§5.1) |
| Do not hold a lock for the entire inference | `examDispatch`: a running model call and a running study call are stopped by the lock. The lock commits while they run. |
| Cancel work already running on lock | `dispatchGuard`: "every lock change that writes aborts tracked work BEFORE the record is written…"; `examDispatch`: running model, study and upload calls |
| Reconcile any possibly sent upload | `examDispatch`: a running upload stopped by the lock → `delivery-unknown`, held, never retried; reconciliation preparation under a lock; positive control |
| Locks during history, processing, rendering, journal writes and retries | `examDispatch`: history read; `processing` write; rendering; `delivery-pending` write; the second attempt's journal write |
| Zero new calls after the lock commits, including after a restart | every `examDispatch` row; "composed and pending work found at a restart under an exam lock…" |
| Keep the single-writer lease | unchanged (OD-P1f-7, Agent 5 register D10; Agent 1's store, W1). The guard covers races inside one process. |
| §2: malformed lock state releases the key | `studyLockState`: the malformed list, for the key, full solutions and `applyStudyPolicy` |
| §2: constant flags to the study policy | `dispatchGuard`: "studyLock…"; the flow uses `studyLock` (see §4.3) |
| §2: no study service falls through to chat | `examDispatch`: "Codex 2 §2: with no study service…" → clarification, 0 model calls |
| Positive controls | `examDispatch`: a question answered once and delivered once; exam preparation with a study service; reconciliation while unlocked. `dispatchGuard`: an authorized start |

Agent 9's adversarial tests (`tests/reliability/agent9/locks7.test.ts`, #16) reach the same windows with
deterministic barriers, for the PC lock, the exam lock and the suspension. They add a lock and an unlock in
one window (L3) and the admission sample inside Agent 7's governed upload (L11). Results are in §4.2.

## 4. Results

### 4.1 Tests

New tests (49), each seen failing for the right reason before the code was written:

| File | Tests |
|---|---:|
| `tests/integration/ai/examDispatch.test.ts` | 29 |
| `tests/unit/activation/dispatchGuard.test.ts` | 12 |
| `tests/unit/ai/bounded.test.ts` | 4 |
| `tests/unit/ai/studyLockState.test.ts` | 4 |

One existing Agent 2 test changed: `answerFlow.test.ts` "locks during delivery…". The lock now stops the
running upload, so the first pass reports `held-locked` (or `abandoned-locked`) instead of
`needs-reconciliation`. The entry is `delivery-unknown` either way, and that is now asserted.

| Run | Tests | Pass | Fail | Skip | Todo |
|---|---:|---:|---:|---:|---:|
| Agent 2 focused suite (below) | 1157 | 1157 | 0 | 0 | 0 |
| `npm test` | 1898 | 1786 | 100 | 12 | 0 |

The `npm test` failures are the same 117 failing names (tests and their suites) as at `7153a1f`. All are in
Agent 1's integration tests that need Windows paths: `storageRoot`, `exportPdf`, `snapshotStore`,
`remediation1c7a`, `cliCommands` and `experimentRun`. None is in Agent 2's areas.

Focused suite:

```bash
node --test --test-concurrency=4 "tests/unit/activation/**/*.test.ts" "tests/unit/ai/**/*.test.ts" "tests/unit/context/**/*.test.ts" "tests/unit/recognition/**/*.test.ts" "tests/unit/compose/**/*.test.ts" "tests/integration/ai/**/*.test.ts" tests/unit/boundaries.test.ts
```

Strict type check of `src/activation/index.ts` and `src/ai/index.ts`: the same 14 errors at `7153a1f` and
now, none in the changed code. Privacy scan: 255 files, 0 findings.

### 4.2 Other agents' suites

Disposable combined trees, never pushed. Each pair has the same peer heads, with Agent 2 at `7153a1f` in one
and at this change in the other. Each test's outcome was compared. Peer heads: Agent 1 `507b6ed`, Agent 3
`c942509`, Agent 4 `c4d9769`, Agent 6 `da63d03`, Agent 7 `76dd574`; Agent 5 and Agent 9 as listed.

| Suite | Tests | `7153a1f`: pass / fail / skip / todo (failing) | #15: pass / fail / skip / todo (failing) | Changed tests |
|---|---:|---|---|---|
| Agent 5 `ca36687` | 425 | 406 / 0 / 12 / 7 (6) | 406 / 0 / 12 / 7 (4) | `[root, #15 exam race]` 'processing' and 'delivery-pending' todos now pass |
| Agent 6 | 660 | 558 / 1 / 50 / 51 (51) | 554 / 5 / 50 / 51 (45) | the six S9-EX15a/b todos now pass; 4 new failures (§5.4) |
| Agent 7 | 149 | 148 / 0 / 0 / 1 (0) | 148 / 0 / 0 / 1 (0) | none |
| Agent 9 `3f9c877`, without endurance | 529 | 472 / 0 / 19 / 38 (38) | 472 / 0 / 19 / 38 (23) | 15 `locks7` todos now pass (below) |
| Agent 9 `locks7` (#16 barriers) | 59 | 41 / 0 / 0 / 18 (18) | 41 / 0 / 0 / 18 (3) | L1, L2, L3, L9, L10 pass for the PC lock, the exam lock and the suspension; L11 still fails (§5.1) |

Agent 6's S6-K ".gitignore: synthetic private paths are ignored" fails on both trees (not Agent 2's area).

**Later heads (same Agent 2 code `eb9b42d`).** Agent 6 `80cbac8`, Agent 7 `6f1e4ff`, Agent 9 `9b3bb9a`; the
others as above:

| Suite | Tests | pass / fail / skip / todo (failing) | Compared with the table above |
|---|---:|---|---|
| Agent 5 `ca36687` | 425 | 406 / 0 / 12 / 7 (4) | unchanged |
| Agent 6 `80cbac8` | 674 | 578 / 1 / 50 / 45 (45) | the 4 failures of §5.4 are gone (Agent 6 fixed its instrumentation); S6-K still fails |
| Agent 7 `6f1e4ff` | 152 | 150 / 0 / 0 / 2 (0) | Agent 7's own changes |
| Agent 9 `9b3bb9a`, without endurance | 529 | 472 / 0 / 19 / 38 (20) | only the 3 L11 todos changed: they now pass |
`locks7` was run on its own with `--test-concurrency=1`, as Agent 9 asks. All 41 plain `locks7` tests,
including L4 (a lock while the model runs: nothing composed or uploaded) and L12 (a lock during an
in-flight upload: never resent), keep passing.

### 4.3 Mutations

Each mutant breaks one safeguard in a scratch copy and runs the #15 tests plus the study, flow, refusal and
security tests. **33 of 34 are caught.** The identity control survives, as it should.

| Area | Caught mutants |
|---|---|
| `dispatch` | ignores the lock; ignores the epoch; ignores the caller's check; a throwing check allows the start; runs outside the lock order; started work not tracked; a partial fake lock starts work |
| Lock controller | a lock write does not stop running work; `guard` outside the order; `track` never registers; a lock change recognized by its name alone |
| `studyLock` | ignores the epoch |
| `callBounded` | no check before scheduling; no check before `fn` |
| Answer flow | the model call bypasses `dispatch`; the study call bypasses it; no study service falls through to chat; a durable cancellation ignored at the start; a model stopped by a lock reported as cancelled |
| Delivery | the upload bypasses `dispatch`; a cancellation ignored at the upload start; a running upload stopped by a lock is not held; a not-sent upload stopped by a lock is held; the upload's wait raced on the lock signal (outcome unknown); the port not told about the lock; reconciliation bypasses `dispatch`; `cancel()` outside the lock order; a refused upload retried later |
| Study policy | a missing exam state read as no exam; a truthy (not `true`) request; request keys unchecked; unbounded request keys; a paper without questions accepted |

The survivor, "study policy gets constant flags", is equivalent (§5.5).

## 5. Limits and blocked items

C3: "Any required production adapter or policy change stays blocked." These are reported, not
implemented.

### 5.1 Agent 7: the governor's admission wait (L11; Agent 7's candidate `6f1e4ff`)

**The defect.** `benchmarks/agent7/runtime/governor.ts` `stage()` at `76dd574` checked the caller's signal,
awaited the memory sample (admission), ran its pre-check and called `fn` one microtask later. It never checked
the caller's signal after the sample. A lock that committed during the sample therefore still let the
transport run once. Agent 2's coordinator cannot prevent a call it does not make: it reported `held-locked`
and never repeated the upload. Agent 9's `locks7` L11 showed this for each lock kind.

**Agent 7's fix (`6f1e4ff`, GitHub comment 7757561856).** This supersedes `f76229f`, which admitted on the last
reading instead; Agent 7 withdrew it.
- The admission still uses a **fresh** reading.
- After the pre-check, the stage re-checks the caller's signal, and `fn` then starts synchronously.
- `governDelivery` marks anything raised before the transport started as `not-sent`.
- The floor, reserve and window are unchanged. Agent 2's code needed no change: the port already receives a
  signal that every lock change aborts before the record is written.

**Agent 2's check (scratch, never committed).** A sweep commits each lock kind at every point of a delivery
pass through the governed upload. The lock lands after 0–2 event-loop turns and 0–250 microtasks, with memory
readings that take 0, 10 or 30 microtasks: 2,259 interleavings per lock kind. Each run checks four rules:
- the transport never starts with an aborted signal, or after the lock record is written;
- an upload whose transport ran is never reported not sent;
- an upload that never ran is never held as possibly sent;
- nothing is reported delivered without a transport.

| Governor (scratch variants of `76dd574` in rows 2 and 3) | Rule breaches per lock kind | Notes |
|---|---:|---|
| `76dd574` | 114 | the transport started after the lock (with an aborted signal, or after the record); reported `held-locked` |
| `76dd574` + the re-check only | 72 | 27 from the one-microtask hop before `fn`, 45 as in the next row |
| + `fn` started synchronously | 45 | no transport after the lock; but never sent and held as possibly sent, because the error is not marked |
| `6f1e4ff` | 0 | both sides of the window reached: 1,842 transports before the lock, 417 never started |

`f76229f` also gave 0. On the combined tree, however, it failed Agent 5's `[root, governed, T-G1 guard]` and
`[T-G1 limit]` and Agent 9's T-G1e, because the upload no longer took a fresh reading. With `6f1e4ff` these
pass, and so do Agent 9's three L11 todos and the L11 control (§4.2).

**Agent 7's `1316afd`** (GitHub 7757899829; Agent 6's finding S9-L11b): `governDelivery` no longer marks the
caller's abort reason in place. It throws a new error with the same name and message, marked not sent, with the
reason as `cause`; a governor `ResourceRefusal` is still marked in place. The ports changed, the governor did
not. Agent 2's coordinator reads only the outcome mark and the name on the error, and decides a lock or a
cancellation by the dispatch signal's own reason, so it needed no change. The sweep gives 0 breaches on
`1316afd` as well, with a transport that finishes at once and with one that honours its signal (GitHub
7757949463). The owner's cancellation reaches the same re-check since §7.

### 5.2 Agent 1: the transport should check its signal at entry (blocked; Agent 1)

The real `uploadPdf` should refuse a signal that has already fired, before it sends anything, and report
that as not sent. With §5.1, this closes the admission window from both sides.

### 5.3 Paper-bound answer-key requests (proposal; owner decision P-13)

Codex 2 §2: "Require a separate explicit request bound to the original paper and recheck before reveal."
Separate and explicit are enforced (§2.6). The binding to the paper, as an amendment to P-13:

```ts
// src/ai/study.ts (Agent 2)
export interface AnswerKeyRequest {
  readonly paperRequestKey: string;
  readonly requestKey: string;
  readonly lock: LockState;
  readonly explicitRequest: boolean;
  /** Required: paperFingerprint(exam) recorded when the paper was delivered. */
  readonly paperSha256: string;
}
/** SHA-256 (hex) of the canonical JSON of the paper: title, then each question's prompt, topic,
 *  difficulty and answer, in order. */
export function paperFingerprint(exam: PracticeExam): string;
// authorizeAnswerKey adds two refusals:
//   missing or malformed paperSha256         → 'not-requested'
//   paperFingerprint(exam) !== paperSha256   → 'paper-mismatch'
// Recheck before reveal: the caller reads engine.studyLock(requestKey) immediately before answerKeyFor.
```

With P-13's `StudyService.answerKey(examId)`, the key comes from the paper Agent 4 produced, and the
fingerprint check stays as a second guard.

No runtime path releases a key today: the flow never calls `answerKeyFor`. Agent 9's `study2` test calls it
without the new field, so it would need one line added. Agent 2 does not change that test. Routed through
Agent 5.

### 5.4 Agent 6 tests that conflicted with Codex 2 (resolved by Agent 6 at `80cbac8`)

Agent 6 fixed its instrumentation at `80cbac8` (7757598863): the tests count model calls where they start,
and the exam-preparation control has a study service. Their safety assertions are unchanged and pass. The
record below is kept.

On the combined tree with Agent 6 `da63d03`, these Agent 6 tests failed. Their safety assertions hold; what fails is the
non-vacuity count or a control that relies on removed behaviour.

| Test | Why it fails now | Codex 2 |
|---|---|---|
| S6-ACC "steps 10–12: a lock during generation…" | Agent 6's stub model checks its signal before it records the call (`signal.throwIfAborted()` before `calls.push`). The lock now aborts that signal, so the counter `llm.calls.length === 1` reads 0. | §1: "Cancel work already running on lock" |
| S6-ADV "S6-I01c…" | Same counter, same stub. | §1 |
| S7 "W7 a PC lock while the model is generating…" | Same counter, same stub. | §1 |
| S9 "control and invariant (exam-preparation)" | The unlocked control expects an exam-preparation request with no study service to be answered. That was the chat fall-through. It now gets a clarification, which `answered()` does not count. | §2: "Never substitute ordinary chat for a questions-only paper" |

Agent 2 does not change Agent 6's tests.

### 5.5 Equivalent mutant

"Study policy gets constant flags" survives. It is equivalent by construction:
- `studyLock` reports unlocked only while the request is authorized, and then the state is always
  `{ locked: false, examActive: false }`.
- A locked state at that point always ends in abandonment: every later lock write either locks or starts a
  new epoch, and the final `authorizedFor` check refuses both.

The state is still read and passed (Codex 2 §2). No test can tell the difference.

## 6. Compatibility

- `LockController` gains `guard` and `track`; `ActivationEngine` gains `dispatch`, `exclusive` and
  `studyLock`. Both interfaces are Agent 2's. Every other agent's harness builds the lock controller with
  `createLockController`, which has both.
- New exports from `src/activation`: `isLockChange`, and the types `DispatchRefusal`, `Dispatched`,
  `StudyLockState` and `TrackedWork`.
- The `DeliveryStatus` union is unchanged. `held-locked`, `held-stale-epoch` and `abandoned-stale-epoch`
  already existed.
- Observable changes:
  - an exam-preparation request with no study service gets a clarification instead of a chat answer;
  - an upload stopped by a lock reports `held-locked`/`held-stale-epoch` or `abandoned-*`, not
    `needs-reconciliation`;
  - a model or study call running when a lock commits is aborted with a lock-change reason.
- Since §7: `ActivationEngine` gains `cancelStarted`, and `src/activation` exports `isCancellation`. The
  coordinator calls `cancelStarted` only when the engine has it, so a partial fake keeps the earlier
  marker-only behaviour. An upload, model call or practice-paper call running when the owner cancels is now
  told to stop (§7).

## 7. The owner's cancellation stops started work (Agent 5's residual, GitHub 7757946386)

**The defect.** Agent 5 found it through its root, with Agent 7's fresh upload admission. `cancel(key)` on a
`delivery-pending` entry wrote the marker but did not stop the upload already started. An upload waiting for
its admission reading therefore still ran once and was reported `delivered`. A lock in the same window stops
it, because a lock write aborts tracked work first. C3's #15 text requires the cancellation check to be atomic
with starting work, "including after admission waits".

**The rule now.** The owner's durable cancellation stops the work already started for that request, before its
marker is written, as a lock write stops all started work.
- `engine.dispatch` registers each start under its ledger key. `engine.cancelStarted(key)` aborts that
  request's started work with a reason that `isCancellation()` recognizes. Like the lock-change reason, it is
  created only there. Other requests' work runs on. The pass still stops work with its own reason, and a lock
  change still stops everything; the first stop wins.
- `delivery.cancel(key)` calls it in the lock order, before the marker (§2.4). A port that re-checks its
  signal after its admission wait (Agent 7 `6f1e4ff`, `1316afd`) then refuses: nothing is sent.
- The coordinator decides by the dispatch signal's own reason:
  - not sent → `abandoned-cancelled`;
  - possibly sent → `delivery-unknown`, `needs-reconciliation`, never retried, even by a transport whose
    idempotency is established (OD-1).
  The coordinator also writes the marker itself, so the stop is recorded even if the cancellation's own marker
  write fails. A reconciliation stopped this way leaves the entry `needs-reconciliation`, and the next pass
  queries again.
- The answer flow reports a model or practice-paper call stopped this way as `cancelled`, never `failed`. A call
  that answers anyway (a chatbot that ignores its signal) is never stored or remembered, even if the
  cancellation's marker write failed. While the marker is being written, the cancellation holds the lock order,
  and the flow's checks after generation read the lock; so the flow cannot pass its marker check before the
  marker lands.

**Behaviour change.** An upload running when the owner cancels is now told to stop, as with a lock. Before, it
ran on and was reported `delivered`. Now a not-sent upload is `abandoned-cancelled`, and a possibly sent one is
held for reconciliation. A port that ignores its signal still finishes, and is reported `delivered`, once.

**LIMIT.** Work started through another engine object is not reached. Agent 5's root and Agent 9's harness use
one engine per bridge, and a restart builds a new process. The marker still refuses every later start. A port
that starts its transport after an admission wait without re-checking its signal can still send once (§5.1).

**Tests.** 22 new tests, each seen failing first for the expected reason:

| File | Tests | What they pin |
|---|---:|---|
| `tests/unit/activation/cancelTracked.test.ts` | 6 | only the cancelled request's work stops, with a cancellation reason (not a lock change); a lock still stops all; the pass still stops with its own reason; finished work is released; the reason cannot be forged by name |
| `tests/integration/ai/examDispatch.test.ts` | 16 | a cancellation during the upload's admission wait: nothing sent, `abandoned-cancelled`, never retried (a control delivers once); the governor's unmarked rethrow: held, never re-uploaded; an upload running when cancelled (not sent, ambiguous); a lock and a cancellation in either order; the model and practice-paper calls during admission and while running; another request's upload is delivered; a chatbot rethrowing the raw reason; a chatbot that ignores its signal, with a failed marker write; established idempotency (upload and reconciliation); a failed marker write during an upload |

One existing Agent 2 test changed: `resourceRefusal.test.ts` "cancellation still wins (OD-1): cancel() during a
refused upload…". The cancellation now also stops the upload, so the same pass reports `abandoned-cancelled`
(one attempt, nothing sent). Before, the pass reported `retry-later`, and the next pass `abandoned-cancelled`.

**Results** (synthetic only):

| Run | Tests | Pass | Fail | Skip | Todo |
|---|---:|---:|---:|---:|---:|
| Agent 2 focused suite (§4.1) | 1194 | 1194 | 0 | 0 | 0 |
| `npm test` | 1935 | 1823 | 100 | 12 | 0 |

The `npm test` failures are the same 117 failing names as at `516cf8c` and before: Agent 1's tests that need
Windows paths. Type check: the same 14 errors, none in the changed code. Privacy scan: 258 files, 0 findings.

**Other agents' suites.** Disposable combined trees, never pushed. Peer heads: Agent 1 `507b6ed`, Agent 3 `c942509`,
Agent 4 `c4d9769`, Agent 6 `9719d31`, Agent 7 `1316afd`, Agent 9 `7fee7bf`. Agent 2 is at `516cf8c` (control) or this
change. Each test's outcome was compared.

| Suite | Tests | Control: pass / fail / skip / todo (failing) | This change | Changed tests |
|---|---:|---|---|---|
| Agent 5 `c2d91d2` | 427 | 410 / 0 / 12 / 5 (4) | 410 / 0 / 12 / 5 (3) | `[root, governed, #15 cancel]`: a failing todo before, now passing ("reports ["abandoned-cancelled"]; uploads 0") |
| Agent 6 `9719d31` | 683 | 586 / 1 / 50 / 46 (45) | the same | none; S6-K (`.gitignore`) fails on both trees |
| Agent 7 `1316afd` | 152 | 150 / 0 / 0 / 2 (0) | the same | none |
| Agent 9 `7fee7bf`, without endurance | 530 | 491 / 0 / 19 / 20 (20) | the same | none |

Every row was measured on the final code. Agent 9's `locks7`, run on its own with `--test-concurrency=1` as
Agent 9 asks, passes 59 of 59 on both trees.

**Mutations.** Each mutant breaks one part of the fix in a scratch copy, and the #15 tests run against it (the
dispatch guard, this residual and `resourceRefusal`; the two survivors also ran against Agent 2's activation and
AI suites). **16 of 17 are caught**, and the identity control survives, as it should.
- Caught:
  - the stop missing from `reserved`/`processing`, or from `delivery-pending` and later states;
  - the stop after the marker instead of before it;
  - no not-sent branch for the owner's stop; no marker written by the coordinator; a stopped upload retried;
  - no cancellation branch in the reconciliation;
  - the practice-paper or model call reported `failed`;
  - `dispatch` registering nothing; `cancelStarted` ignoring the key; the pass abort not forwarded;
  - the reason recognized by its name alone;
  - the after-generation check missing, or the model call's signal not kept.
- Survivor: settled work not removed from the per-request registry. That is memory only: nothing listens to it
  any more, and the next cancellation of the key clears it.
- Not pinned by a test of its own: the same after-generation check for the practice-paper call. Its bounded call
  already discards a paper that arrives after the stop, so the check matters only when a paper arrives just
  before a cancellation whose marker write fails.

**Verification** (`723603b`, code `f381ad7`):
- **Agent 6** (7758597367): PASS.
  - S9-EX15j fails at `516cf8c` and passes here.
  - So does a new order test, in which the admission reading returns from inside `cancel()`'s first store write.
  - 7 of 7 mutations are caught, and EX15a and EX15b pass again.
- **Agent 9** (7758761883): `locks7` L20, a cancellation during the governed upload's admission sample, fails at
  `6aacb39` and passes here. It is promoted, and nothing else in Agent 9's suite changes.
- **Agent 5** (7758913134, `37d7a31`): `[root, governed, #15 cancel]` is a plain test now. The root has 40 pass,
  0 fail and 1 todo.

**Closed on Agent 7's side: a stop while the transport is running** (Agent 5, 7758913134; not a #15 blocker).
- **The gap.** Through Agent 7's `governDelivery`, the stage settled with the stop's reason as soon as the
  caller's signal aborted, before the transport answered. Agent 2 therefore got an unmarked error and reported
  conservatively:
  - after a cancellation, `needs-reconciliation`, also when the transport sent nothing, and again on each later
    pass;
  - after a lock, `held-locked`.
  - Nothing was uploaded twice.
- **Without the governed port** (Agent 5's control), Agent 2 reports what the transport says: `abandoned-cancelled`,
  `delivered` or `abandoned-locked`.
- **The fix: Agent 5's option (A), adapted by Agent 7** (`72000b7`, then `e8df4e3`; 7759025112).
  - When the caller stops a delivery whose transport has started, the governor waits up to 2 s for the
    transport's own answer, on its injected clock, and settles with it.
  - Past the bound, it settles with the stop's reason, unmarked, as before.
  - The slot stays held while it waits, and a resource stop never waits.
  - Agent 5 promoted its precision test, and the root has no todo left (7759182658). Agent 6's verdict is PASS
    (7759231573, carried to `e8df4e3` in 7759389173).
- **Agent 2 needed no change,** and option (B), documenting the governed outcome, is not needed.
- **Cost:** a lock can take up to 2 s longer to be reported for an upload whose transport has started and does not
  answer. The transport is still told to stop at once.
