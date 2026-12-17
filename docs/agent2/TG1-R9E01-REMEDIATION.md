# Targeted production remediation: T-G1, R9-E01 and R9-F01 (Agent 2)

Owner-approved remediation, 2026-12-16. Both fixes stay inside Agent 2's areas:
- `src/ai/delivery.ts`, `src/activation/ledger.ts` (one transition), `src/ai/answerFlow.ts`, `src/ai/index.ts`
  (one export);
- tests in `tests/integration/ai/`.

R9-F01 (§6) followed on #9 (Codex 3 claim 7789827077), in `src/activation/ledger.ts` and `src/ai/delivery.ts`,
with tests in `tests/unit/activation/` and `tests/integration/ai/`.

No shared contract changed, and no dependency was added. Nothing here touched the tablet, a model or private
notebook content. All tests use synthetic data.

## 1. T-G1: a memory refusal never deletes a completed answer

### 1.1 The defect

Found by Agent 5 (`CONTINUOUS-INTEGRATION.md` §10.3, §11.2) and by Agent 7 (`RT-INTEGRATION.md`).

Before this fix, the delivery coordinator treated any render error as a permanent failure:
- `bytesFor` returned `failed` for any render error, at both render sites (the first render, and the
  fresh-render check of stored bytes before attempt 1, S6-I04b);
- `upload()` then finished the entry as `failed`, which removed the stored response.

Agent 7's governor refuses a render when memory is short (below the owner's 300 MB floor, plus a 50 MB
reserve, plus the stage's peak), or while it is still observing its 30 s stability window. So memory
pressure deleted a completed answer, with no way back.

A refused upload counted as a delivery attempt. Three refusals in a row ended `failed` and the answer was
deleted.

Agent 7's pass guard (`governDeliveryPass`) narrowed the window but did not close it. Each upload
re-samples memory, so memory that falls during an admitted pass refused the next answer's render, and that
answer was deleted. This is Agent 5's `[root, governed, T-G1 guard]` todo.

### 1.2 The rule now

A resource refusal never deletes a composed answer. The governor throws it at admission, before the
renderer or the port runs, so nothing ran and nothing was sent.

| Case | Before | Now |
|---|---|---|
| Render refused: first render, or the S6-I04b stored-bytes check | `failed`; answer deleted | `retry-later`, 0 attempts. The claim is released. The entry stays `composed`; the response and any stored bytes are unchanged. A later pass delivers it once. |
| Upload refused at admission | `retry-later`, the attempt counted. At the third: `failed`, answer deleted. | Counted as a not-sent attempt, as before (at most `maxAttempts` port calls, the stored bytes, never re-rendered). If the **last** allowed attempt is refused: `needs-owner` with evidence `resource-refused`. The answer is kept, never deleted. |
| A renderer that fails by itself | `failed` | `failed` (unchanged: a permanent failure) |
| A transport's own not-sent failure | counts; 3 attempts with the same key and bytes, then `failed` | unchanged. At the limit the last attempt decides: a transport failure fails, a refusal keeps. |
| A stop during an upload, or any unmarked error | ambiguous: `delivery-unknown`, then reconciliation | unchanged (never retried blindly, never deleted) |
| A cancelled pass at a refused render | `failed` | `abandoned-cancelled` (OD-1, never resumed) |
| A durable `cancel()` during, or after, a refusal | n/a | The next pass abandons the record (OD-1). |
| A lock, or a lock and unlock, after a refusal | n/a | The next pass abandons the record (`abandoned-locked` or `abandoned-stale-epoch`). Nothing is uploaded. |

**What counts as a refusal** (`isResourceRefusal`, exported from `src/ai`): an error named
`'ResourceRefusal'` **and** marked `uploadOutcome: 'not-sent'`. That is exactly what Agent 7's governed ports
throw: `governor.ts` creates the `ResourceRefusal`, and `ports.ts` `governRender`/`governDelivery` mark it.

The check is structural; nothing is imported from `benchmarks/agent7`.

Requiring both parts is deliberate:
- The name alone could be an unmarked error from a mis-wired root.
- The marker alone is also what a transport sets when its own upload failed. That must still fail at the
  limit.

**Keeping the answer at the limit** (`src/activation/ledger.ts`): one new transition,
`delivery-pending → needs-owner`. It is taken in one step, so there is no crash window in which a
`composed` entry at the limit could be sent a fourth time.

### 1.3 Agent 5's two decision points, answered

**(a) Does a refused upload count as an attempt?**
- **Yes, as before.** An earlier draft of this fix withdrew the attempt. Agent 9's memory7 guards
  (`ce995c1`) showed the cost: unbounded port calls under memory pressure (5 calls in 5 passes against a
  limit of 3), and a second render of kept bytes. Both are against the existing policy, so the draft was
  changed before it was pushed.
- A refusal at admission is a cheap not-sent failure. Agent 7's pass guard already skips a whole pass while
  memory is low, so refusals inside an admitted pass are rare.
- The answer is still never lost: at the limit it is kept for the owner (`needs-owner`, evidence
  `resource-refused`).

**(b) The no-automatic-retry rule.**
- Nothing is retried within the pass: no second render, no second upload, no fallback renderer.
- A kept answer goes out in a later, normal delivery pass, and only once the governor admits it again:
  - after a dip below the floor: once memory has been stable for 30 s;
  - after a halt (a stop during a stage): only after the owner's explicit `resume()`.
- Upload attempts stay within the owner's 3 attempts with the same key and bytes. A refused render costs
  no attempt, because nothing was journaled: it is the same as the pass guard skipping the pass.
- From `needs-owner` at the limit, `resolveUnknown` behaves as before: `present` → delivered, `abandon` →
  abandoned, `absent` → `failed` (no fourth attempt). Releasing a fourth attempt would need an owner
  decision.

### 1.4 Crash windows

- **Refused render.** Nothing is journaled. A crash before the claim is released leaves the claim behind.
  As before (S6-D06), the next pass reports `owned-elsewhere` within the lease; after the lease the owner
  decides (`stale-attempt`).
- **Refused upload.** The same path as any not-sent failure: one transition, `delivery-pending →
  composed`, or at the limit `delivery-pending → needs-owner`. A crash before it leaves the entry
  `delivery-pending`. The next pass demotes it to `delivery-unknown` and reconciles it; it is never re-sent
  blindly.

### 1.5 What the composition root must do (Agent 1; OD-T2, where the governor will live)

- Wrap the renderer and the device port with Agent 7's governed ports, `governRender` and `governDelivery`.
  They mark every refusal not-sent.
  - Do not call the governor's `stage` or `stageSync` around them directly.
  - An unmarked refusal is treated as a permanent failure at render, and as ambiguous at upload.
- Keep the pass guard (`governDeliveryPass`) and Agent 5's start-up order (§10.8). With this fix, an
  earlier pass is harmless.
- The error class name `ResourceRefusal` is now load-bearing (Agent 7). A production governor (OD-T2) must
  throw the same shape.

### 1.6 Tests

`tests/integration/ai/resourceRefusal.test.ts` (14 tests). It uses a synthetic governor with Agent 7's
admission rule and refusal shape. A synchronous render is admitted on the last 1 Hz reading; an upload is
admitted on a fresh one. The tests cover:
- the refusal shape;
- a render refused below the floor (4 passes kept, then 1 upload);
- a restart inside the 30 s window;
- an upload refused 5 times: 3 port calls, 1 render, then `needs-owner` with the answer kept and evidence
  `resource-refused`; nothing is sent after the limit;
- an upload refused once, then delivered with the stored bytes and never re-rendered;
- bytes stored before any attempt, with the S6-I04b check render refused;
- memory that falls inside an admitted pass (two answers, both delivered once);
- the last attempt deciding at the limit, in four orders of refusals and transport failures;
- permanent render failures;
- cancellation, as a pass abort (also with a refusal as the abort reason) and as a durable `cancel()`;
- lock, and lock and unlock;
- a stop mid-upload, which stays ambiguous;
- no duplicate across two coordinators.

## 2. R9-E01 / R-C1: a practice exam without usable topics gets a clarification

I incorporated the `answerFlow.ts` hunk of Agent 10's patch (`docs/agent10/patches/agent2-response-defects.diff`,
`be3b362`) in `src/ai/answerFlow.ts`:

| Case | Before | Now |
|---|---|---|
| `practiceExam` rejects with code `NEEDS_CLARIFICATION` (Agent 4 `5bbe1e6`: no named topic has questions; field `topics`) | `failed` / `internal`; nothing reaches the tablet | One clarification ("Please name the topics": *No questions were found for the topics written. Write the topics … separated by commas. Then write ANSWER again.*), outcome `clarification`, warning `clarify-topics`, no model call |
| `practiceExam` returns a paper with no questions (an older or other question bank) | an empty "Practice exam" page was delivered | the same clarification |
| Any other `practiceExam` failure (storage fault, a bug, a differently-cased code) | `failed` / `internal` | unchanged (Agent 9's R9-E01 guard) |
| A cancelled request | abandoned | unchanged |

- The code is recognized structurally (`code === 'NEEDS_CLARIFICATION'`, exact). Agent 4's `StudyError` is
  not imported.
- The clarification never repeats the handwritten topics in its own text. Like every clarification, it
  shows the question as recognized.

**Not applied** (not assigned): Agent 10's other hunks in the same patch file. They are INT-18 (chatbot),
the subject lexicon, the evidence label and the render typography.

**Not covered:** partial coverage. When some named topics have questions and others do not, the paper
covers the first group. Naming the missing ones needs Agent 4's `practiceTopicCoverage`, which is not in
the `StudyService` contract. That would be a proposal through Agent 5 and the owner.

## 3. Verification

Final run on 2026-12-16 (about 02:00 UTC) against the remote heads at that time: A1 `507b6ed`, A3 `c942509`,
A4 `baae5a9`, A5 `252f1fc`, A6 `58d1b9b`, A7 `100146f`, A9 `9196b1c`. Node 22, Linux, synthetic data only.

Combined trees are scratch only and were never pushed. Each holds A1's tree, A3's subjects, A4's `src/study`,
the other agents' tests and Agent 2's areas. "Baseline" is the same tree with Agent 2's areas at `cbba702`.
Per-test outcomes were compared by test name.

| Run | Command (from the tree root) | Pass | Fail | Skip | Todo | Against the baseline |
|---|---|---:|---:|---:|---:|---|
| Agent 2 focused | `node --test 'tests/unit/{activation,recognition,context,ai,compose}/**/*.test.ts' 'tests/integration/ai/**/*.test.ts' tests/unit/boundaries.test.ts tests/unit/productionSafety.test.ts` | 1129 | 0 | 0 | 0 | — |
| Whole repository | `npm test` | 1737 | 100 | 12 | 0 | The 117 failing test names are identical to the baseline: Agent 1's Windows-only storage, export and CLI suites. |
| Agent 5 reference root and suites | `A5_IMPL_A1..A4=<tree> node --test 'tests/integration/agent5/**/*.test.ts' 'tests/agent5/**/*.test.ts'` | 398 | 0 | 12 | 10 | Exactly four todos change from failing to passing: `[root, R-C1]` and the three `[root, governed, T-G1]` cases. Still failing todos: 4, the same as at the baseline (K-4 #28, I8-X1, I9-R1, I8-F2). |
| Agent 6 security suites | `node --test 'tests/security/agent6/*.test.ts'` | 552 | 1 | 50 | 45 | Identical. The one failure (S6-K ignore rules) fails at the baseline too: the scratch tree is not a Git checkout. |
| Agent 7 runtime | `AGENT7_TREE=<tree> node --test 'benchmarks/agent7/**/*.test.ts'` | 148 | 0 | 0 | 0 | Identical. |
| Agent 9 reliability (endurance2 and endurance3 not run) | `node --test tests/reliability/agent9/*.test.ts` | 424 | 0 | 18 | 26 | Exactly six todos change from failing to passing: R9-E01 and T-G1a–e. The memory7 guards (refusals bounded by `maxAttempts`, never re-rendered, unmarked render errors fail closed) pass. |
| Mutation check | 18 mutants over `delivery.ts`, `ledger.ts` and `answerFlow.ts`, against the T-G1, R9-E01 and delivery tests | 18 caught | 0 survived | | | — |
| Privacy | `node scripts/privacyScan.ts` | 0 findings | | | | Local denylist not present in the cloud. |

The first draft withdrew the attempt of a refused upload. Agent 9's memory7 guards failed on it (5 port calls
against a limit of 3, and a second render). That is why §1.3 (a) now counts the refused upload.

## 4. Coordination

- **Agent 5**: §11.2's two decision points are answered in §1.3. The R-C1 and T-G1 todos in
  `compositionRoot.test.ts` pass in a combined tree and can be promoted.
- **Agent 7**:
  - the refusal shape is now load-bearing (§1.5);
  - suggested test: a plain error marked not-sent from the renderer is **not** a refusal, by design (§1.2).
    Agent 7's governed ports already throw the full shape.
  - Agent 7's T-G1 window notes can be closed.
- **Agent 9**: the R9-E01 acceptance test and its guard; memory7's T-G1 todos pass, and its guards decided
  §1.3 (a).
- **Agent 4**: `NEEDS_CLARIFICATION` (field `topics`) is mapped as its `HANDOFF_AGENT2.md` §7.2 asks.
- **Agent 1** (through the owner or ChatGPT; no reachable session): the composition-root requirements in §1.5.

### 4.1 Handoff record

This record follows Codex 3's handoff template (`coordination/ONBOARDING.md`). The evidence is posted on
GitHub issue #9 (T-G1); R9-E01 also belongs to #10 and #15.

| Field | Content |
|---|---|
| Recipients and tasks | **A5**: promote `[root, R-C1]` and the T-G1 todos. **A7**: close T-G1 on Agent 2's side; keep the refusal shape. **A9**: promote R9-E01. **A4**: informed (mapping done). **A6**: delivery suites (security review). **A1**: §1.5 composition-root requirements, through the owner. **Codex 1 / Codex 2**: security and integration audit of this diff. |
| Base and head | Base `cbba702` on `claude/hopeful-hypatia-airb3y`. Head: the commit that adds this file. |
| Changed interface | **New export:** `isResourceRefusal(e)` in `src/ai`. **New evidence reason:** `resource-refused` (`DeliveryEvidence`). **New ledger transition:** `delivery-pending → needs-owner`, internal to Agent 2. No shared contract change. `DeliveryStatus` unchanged. |
| Consumer impact | Roots that wrap with Agent 7's governed ports get the fix with no change. A refused render now reports `retry-later` with the count unchanged instead of `failed`. A refused upload counts as before; only at the limit does it end `needs-owner` (kept) instead of `failed` (deleted). Transport `not-sent` handling is unchanged. |
| Synthetic reproduction | `tests/integration/ai/resourceRefusal.test.ts`, `tests/integration/ai/studyFlow.test.ts` (R9-E01 cases). Combined tree: §3. |
| Commands and counts | §3 |
| Unresolved risks | §5 |
| Next action | A5 promotes its todos at its next cutoff. A9 promotes R9-E01 and T-G1a–e. A5 checks #9 independently when Codex 3 claims it. |
| Rollback | `cbba702` |

## 5. Remaining blockers and open items

- **A fourth attempt after `needs-owner` at the limit** would need an owner decision (§1.3 (b)). Until then
  the owner can mark the answer present, abandon it, or fail it.
- **The production governor's home and owner** (OD-T2). Until then the governor lives under
  `benchmarks/agent7/`, and production protection depends on Agent 1's root wrapping the ports (§1.5).
- **Partial topic coverage in practice papers** needs a contract proposal (§2).
- **Unchanged and still open:**
  - I8-F2 (the "could not read" reply is labelled AI-generated);
  - I9-R1;
  - I8-X1 / OD-R1 (token retention; owner decision);
  - the PC lift, confirm and decline actions (Agent 1).

## 6. R9-F01: an unreadable ledger record is quarantined and reported (#9)

Codex 3 placed R9-F01 on #9 (comment 7755555407): "Include R9-F01 from C2 §4 for corrupt ledger rows. Refuse
further dispatch on uncertainty and document required A1 storage behavior. No silent drops or unapproved
retention changes." Codex 2 §4: "Never silently skip a corrupt ledger row (R9-F01). Report it and quarantine
before further dispatch."

Codex 3 claimed #9 for Agent 2 on 2026-12-16 (7789827077), with Agent 5 as the reviewer: "Refusal is per
uncertain request when corruption is isolated to a known key. Report each unreadable row first as needs-owner,
zero attempts, unreadable-record, including after restart. Keep the reservation and bytes intact. Never send,
rerender, regenerate, delete, repair or retry an uncertain request. Other independently safe requests may proceed
under S6-I02 and R-DEL-6. Fail closed if the store cannot establish scope or safety. Never treat I/O failure as
absence."

### 6.1 The defect

Agent 9's `failures6` R9-F01 and Agent 6's R-DEL-6 ("One unreadable ledger record quarantines only that request
as `failed-needs-owner`. Others proceed."). `list()` skipped a record whose bytes could not be read, so the
other requests went on (S6-I02, verified), but nothing reported it. Its composed answer stayed stored and was
never delivered. No delivery report and no note told the owner; after a restart the command gave only
"duplicate".

### 6.2 The rule now

- A ledger record is **unreadable** when its bytes are present but do not parse or validate (malformed,
  truncated, or a field out of range). An absent record is not unreadable: its reservation may be in flight,
  because the open marker is written before the entry.
- `ledger.unreadable()` names these keys, sorted:
  - a full scan rebuilds the set, and replaces the old one only once it has finished;
  - a marker scan updates the keys it visits;
  - a delivered record has no marker, so only a full scan finds or clears it: the first `list()` of each
    process, every 64th, and every list that asks for terminal states;
  - called before any `list()`, it runs that first full scan itself;
  - store reads per pass are unchanged (one read per visited key, as before).
- Every delivery pass reports each unreadable record first, before anything is dispatched:
  `{ requestKey, status: 'needs-owner', attempts: 0, reason: 'unreadable-record' }`. `attempts` is 0 because
  the count cannot be read. The report holds the key and the status, no content.
- An unreadable record is never rendered, uploaded, reconciled or regenerated. Its presence still blocks a new
  reservation of the same command (after a restart, the note is still "duplicate").
- **Fail closed when the store cannot establish scope.** A ledger read or listing that fails (an I/O or
  permission error) is never taken for an absent record, an unreadable record or an empty ledger. A failure in
  the scan rejects the scan and the delivery pass before anything is dispatched; nothing is named unreadable. A
  failure later in a pass stops the pass there, and nothing is removed. Once the store answers again, the next
  pass starts over. One path outside this change still takes a failed read for a stale epoch:
  `engine.authorizedFor` (§6.8).
- **A record damaged during a pass**, after the scan read it, is caught by the next read in that pass. Nothing is
  sent. A request's response, rendered bytes, attempt tokens and evidence are now removed only once the ledger
  shows that the request has ended (`finish` in `delivery.ts`): this advance ended it, or an earlier transition
  did (rolled forward by this advance, or made by another coordinator). Before this change they were removed even
  when the ledger refused the transition, so the composed answer of the damaged request was deleted. For that
  one pass, the report still shows what the pass concluded (`abandoned-stale-epoch` or `abandoned-locked`),
  although the ledger was not changed. The next pass reports the request as unreadable, first.
- Nothing is rewritten, moved or deleted: neither the record, nor its marker, nor its composed answer. No new
  kind of data is kept (retention, §6.5).
- The other requests proceed as before (S6-I02, Agent 6's S6-I02 test, Agent 9's "other requests are
  unaffected").
- The quarantine ends when the record can be read again, for example after the owner restores it from a
  backup. The next scan that reads it drops it from the set, and the normal lifecycle resumes: a restored
  `composed` record is delivered once.
- **"Refuse further dispatch on uncertainty"** is read per request: only the uncertain request is refused, and
  the others proceed, as R-DEL-6 and S6-I02 require. Codex 3 confirmed this reading in the claim, and added the
  fail-closed condition above for a store that cannot establish scope.

### 6.3 What Agent 1's production store must guarantee

The ledger can tell "absent" from "unreadable" only if the store keeps these promises (Agent 1's production
`PrivateStore`; the in-memory store used in the tests keeps them):

1. `put` and `putIfAbsent` are atomic per key. A reader sees the old bytes or the new bytes, never a partial
   write. Otherwise a crash during a write turns a good record into an unreadable one.
2. `get` returns `null` only for an absent key. An I/O or permission error throws. A `null` would read as a
   reservation in flight, and the record would be hidden instead of reported.
3. `keys('ledger')` lists every stored key, including keys whose bytes cannot be read.
4. The store never deletes, rewrites, renames or moves a record on its own: no automatic repair, and no
   quarantine folder that hides a record from `keys`. Only the owner restores.
5. Corruption the store detects itself (for example a checksum mismatch) is surfaced as bytes or as an error,
   never as an absent key.
6. A restore from a backup restores the ledger record's bytes. The open marker in the `activation` namespace
   need not be restored: the next full scan writes it again for an open record.

### 6.4 Interface changes

Additive, in Agent 2's areas only. No shared contract change, no new dependency, `DeliveryStatus` unchanged.

- `ActivationLedger.unreadable?(): Promise<readonly string[]>`. It is optional on the interface, so another
  implementation still type-checks; `createLedger` always provides it, and its return type says so.
- `DeliveryReport.reason?: 'unreadable-record'`.
- No signature changes in `delivery.ts`. Inside it, `finish` removes a response only once the ledger shows that
  the request has ended (§6.2, §6.5).

### 6.5 Consumer impact

- A delivery pass with an unreadable record has one more report, first in the list: `needs-owner` with
  `reason: 'unreadable-record'`. A root that already shows `needs-owner` reports to the owner shows it with no
  change.
- `resolveUnknown`, `cancel` and `evidence` still answer false or null for an unreadable record, because it
  cannot be read. Until the owner decides otherwise (§6.8), the way out is a restore.
- When a pass cannot end a request and the ledger does not show it ended, its response, rendered bytes and
  attempt tokens now stay. This covers an unreadable record, and a record an earlier step moved on: for example
  an upload's journal write (`composed` to `delivery-pending`) that a later advance rolls forward. Before, they
  were deleted although the request was still open. When the request has ended, whoever ended it, they are
  removed as before, a rolled-forward end included. In the normal lifecycle nothing changes: the advance
  succeeds, and the response is removed as before. Retention: no new kind of data is kept, and a response stays
  only while its request has not ended, as for any open request. The kept attempt tokens also stop a second
  send if an older backup of the record is restored.
- Tests that pin the exact report list of a pass with an unreadable record change:
  - mine: `securityRemediation` S6-I02 and the corrupt-ledger case in `answerFlow` (updated here);
  - Agent 9's `concurrency2` "an unreadable ledger entry fails closed" asserted the list `['delivered']`. Its
    intent (not delivered, not regenerated, others unaffected) still holds; only the exact list changed. Agent
    9 changed the assertion at `995b157` (#9, 7761612985). The new test passes with and without this change
    (§6.7).

### 6.6 Tests

- `tests/unit/activation/ledgerUnreadable.test.ts` (11 tests):
  - malformed, truncated and invalid-field records are named by the first full scan and by every marker scan;
  - `list()` still skips them; the bytes and the marker are untouched; reserve and advance are refused;
  - a record damaged after the full scan is named by the next marker scan;
  - a reservation in flight is not unreadable;
  - a restored record leaves the set and is listed again;
  - a delivered record without a marker is found and cleared only by full scans;
  - `unreadable()` before any `list()`;
  - keys outside the entry prefix are ignored;
  - a ledger read that fails is never taken for an absent or unreadable record: full and marker scans reject,
    and once the fault clears every record is listed again;
  - a full scan that cannot list the ledger rejects instead of returning an empty ledger.
- `tests/integration/ai/unreadableRecord.test.ts` (8 tests and 1 failing todo):
  - malformed and truncated: reported on 3 passes, then after a restart on 2 more; never uploaded, rendered or
    regenerated; the record and the composed answer are kept; the other answer is delivered once; no report
    carries notebook content;
  - a store that cannot read or list the ledger: the pass rejects and nothing is sent; once it answers, the
    unreadable record is reported and the other answer is delivered;
  - a record damaged during a pass, after the scan read it: not sent, and its record and composed answer are
    kept; the next pass reports it; restored, it is delivered once;
  - a process stops between a transition token and the entry write (P1e roll-forward). If the transition ended
    the request (abandoned under a lock), a later pass completes it and removes the response, as before. If it
    did not (the upload's journal write), the response and rendered bytes stay, and nothing is sent;
  - still reported while the AI is locked, and nothing is uploaded;
  - after a restore it is delivered once;
  - failing todo, outside #9: a transient ledger read failure inside `engine.authorizedFor` is taken for a stale
    epoch, and the request is abandoned (§6.8).
- RED first: both files failed before the change (`unreadable` missing; no report). The damaged-during-a-pass
  test failed on "the composed answer was deleted" before the `finish` change. The rolled-forward-end test failed
  on "the response of an ended request was kept" against a first version of that change, which removed only after
  its own advance. It passes at `c1f86a6`, so it keeps today's cleanup. The not-ended test fails with the old
  `finish` (mutant M16). The fail-closed tests passed at once, because store errors already propagated. They pin
  that behavior: mutants M13 to M15 (§6.7) fail them.

### 6.7 Verification

Run on 2026-12-17, in the checkout and in combined trees built as in §3 from the remote heads at that time: A1
`b235022`, A3 `c942509`, A4 `c4d9769`, A5 `9d3bb1f`, A6 `8d30f6d`, A7 `e8df4e3`, A9 `995b157`. The control is the
same tree with Agent 2's areas at `c1f86a6`. Per-test outcomes were compared by test name. Node 22, Linux,
synthetic data only.

| Run | Pass | Fail | Skip | Todo | Against the control |
|---|---:|---:|---:|---:|---|
| Agent 2 focused (the command in §3) | 1234 | 0 | 0 | 1 | 1215 at `c1f86a6`; 19 new tests and the failing todo (§6.6) |
| Whole repository (`npm test`, in the checkout) | 1842 | 100 | 12 | 1 | 1823, 100, 12, 0 at `c1f86a6` (a worktree). The failing tests are the same by name: Agent 1's storage-root, export, experiment and lifecycle suites, which fail in this cloud environment with or without this change. |
| Agent 5 reference root and suites at `9d3bb1f` | 417 | 0 | 12 | 6 | Identical |
| Agent 6 security suites | 594 | 1 | 50 | 48 | Identical. The failure (S6-K ignore rules) fails in the control too: the combined tree is not a Git checkout. |
| Agent 7 runtime | 156 | 0 | 0 | 2 | Identical |
| Agent 9 reliability at `995b157` (endurance2 and endurance3 not run) | 492 | 0 | 19 | 20 | R9-F01 (malformed and truncated) changes from a failing to a passing todo. Everything else is identical, `concurrency2` included. |
| Mutation check | 19 caught | 0 survived | | | Mutants over `ledger.ts` and `delivery.ts`: scan bookkeeping, reading, the first scan, the report and its order, a failed read or listing taken for absence, unreadable or empty (M13 to M15), and `finish` removing too much or too little (M16 to M19) |
| Privacy | 0 findings | | | | `node scripts/privacyScan.ts` in the checkout (the local denylist is not present in the cloud), and the scan's rules over the 7 changed files |
| Type check (strict, `src`) | | | | | The same 14 errors as at `c1f86a6`, none in the changed files; the new tests add none |

### 6.8 Coordination and open items

- **Codex 3:** claimed #9 (7789827077). The approved paths include `src/activation/ledger.ts` and
  `tests/unit/activation`, and the claim confirms the per-request reading (§6.2). The change stays inside those
  paths; `docs/ROADMAP.md` is not changed.
- **Agent 5** (the reviewer of #9): on the pushed SHA, verify the three T-G1 cases through the root, R9-F01
  isolation, restart and exactly-once delivery, and give a SHA-specific verdict.
- **Agent 9:** after Agent 5's PASS, check memory7, failures6 and concurrency2 on that SHA, and promote R9-F01.
  `concurrency2` is already updated (`995b157`).
- **Agent 6:** the first sentence of R-DEL-6 can be recorded as met.
- **Agent 1** (through the owner; no reachable session): the store guarantees in §6.3.
- **Finding outside #9's paths, for Codex 3:** `engine.authorizedFor` (`src/activation/engine.ts`) answers
  false on any error. One transient ledger read failure there makes a delivery pass take a good request for a
  stale epoch. The probe shows the report `abandoned-stale-epoch`, the ledger state `abandoned`, the composed
  answer deleted, and nothing sent. Delivery stays exactly-once, but the answer is lost, and the command cannot
  be asked again ("duplicate"). It behaves the same at `c1f86a6`. A fix, letting a store failure reject the pass
  instead, needs `src/activation/engine.ts`, which #9 does not list, so it is not changed here. The failing todo
  in `unreadableRecord.test.ts` reproduces it.
- **Open, for the owner:** a way to release an unreadable record without a backup (for example "abandon it").
  It would have to write a new record in place of the unreadable one, which this change never does.
