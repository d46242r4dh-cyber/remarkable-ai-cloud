# Agent 6 S5 — contract recommendations: compatibility, migration and acceptance

Status: **proposed**. Nothing here changes a shared contract. Every item stays proposed until the owner approves it. Agent 5 owns the contracts. Agent 6 supplies requirements and acceptance tests.

Sources:
- S4 proposals C-S3-1 to C-S3-6 (`S4-CONTRACT-RECOMMENDATIONS.md`).
- Agent 5's I6 reference models at `e56ebfd`:
  - `tests/agent5/models/storeContract.ts`;
  - `deliveryJournal.ts`;
  - `activation.ts`.
- Agent 6's adversarial review of those models: `tests/security/agent6/s5Proposals.test.ts`. 16 invariants pass; 2 TODOs; mutation-checked.

## 1. The six S4 proposals at the S5 cutoff

| # | Proposal | Model evidence (Agent 5 I6) | Implementation evidence | S5 status |
|---|---|---|---|---|
| C-S3-1 | Integer epochs plus a durable high-water mark (HWM) | `LockHighWater` rejects a regressing or non-integer `advance`. `effectiveLock` locks on T1 rollback, ahead-of-mark, corrupt, and missing-with-mark. | Agent 2 epochs are still random strings (**S6-D08d**), with no HWM (D08, D08b open) | Approve with the **S5 refinement** in §2 (S6-D08e) |
| C-S3-2 | Key rule `^[a-z0-9][a-z0-9_-]{0,127}$` | `isWindowsSafeKey`: upper case, dots, separators, reserved device names, non-ASCII and over-long keys are all refused. No two accepted keys collide case-insensitively. | Agent 4 keys still fail the rule (C05d) | Approve; migration in §4 |
| C-S3-3 | Logical deletion, revision cleanup, fail-closed deletion epoch, no forensic promise | Learning keeps 1 revision. `delete` and `redact` purge backups. Generation markers stop a single-key restore and a stale writer from reviving deleted data. | `casStorage.ts` unchanged: G11c open | Approve, plus requirement **R-DEL-6** (§5) |
| C-S3-4 | Flashcards separate from automatic memory | — | G13 open | Approve; evaluated in §5 |
| C-S3-5 | Structured evidence classes | — | Agent 2 broadened free-text failure detection (G14 fixed). Agent 3 carries structured `evidence.checks`, but F19 and F22 show label rules not derived from them. | Approve, plus **R-EV-1..3** (§6) |
| C-S3-6 | Owner-only release after ambiguity; reconcile by id and hash | `reconcile`: an absent listing goes to needs-owner; a declared idempotent port is ignored; "present" requires requestKey, SHA and length. Leases make an expired upload uncertain. | Agent 2 now passes the id and hash (I08 fixed); the port side is Agent 1's | Approve, plus **R-J-1** (S6-I04c, §3) |

## 2. Restoration policy (S5 §B): evaluation

Proposed policy:
1. after a restoration the AI starts locked;
2. pending generation and delivery do not resume automatically;
3. old activation permissions are invalidated;
4. ambiguous deliveries require reconciliation;
5. an explicit owner unlock is required.

**Agent 6 supports all five points, with the conditions below.**

| Point | Required behaviour | Evidence today |
|---|---|---|
| 1 | The lock state is **locked** whenever the lock record is absent, corrupt, behind the HWM or ahead of it. **This includes an empty store**, because a first run is indistinguishable from a wiped store. First use therefore needs an explicit owner unlock. | Agent 2's engine already fails closed on a missing or corrupt record (S4 T2 invariants). Agent 5's `effectiveLock('absent')` with no markers returns `never-locked` (unlocked): **S6-D08e**, TODO. |
| 2 | Generation and delivery resume only for records whose epoch equals the current epoch **and** HWM. A restoration cannot recreate that combination unless it is T3 (see the limits below). | Restart during generation causes no LLM call and no upload, and leaves no `processing` or `reserved` entries (`s5Activation`). |
| 3 | An unlock issues a new epoch above the HWM. Every authorization compares the request epoch with both the lock epoch and the HWM. | Needs integer epochs: S6-D08d |
| 4 | An unknown outcome stays `delivery-unknown` until the owner decides. An "absent" listing never uploads by itself. | `s4Delivery`, `s5Delivery`, `s5Proposals` |
| 5 | The owner's unlock is the only path from "restoration detected" to unlocked | Agent 2's PC unlock exists. Agent 2's OD-1 marks cancellations as durable and never resumed. |

**S5 refinement of C-S3-1 rule 3.** S4 said a missing HWM reads as locked "while any ledger or lock record exists". S5 replaces this with: **absent always reads as locked**. The "never-locked" state is removed. The difference matters exactly when every record is gone, which is also the most likely result of a careless restore or a cleanup tool.

**Limits of detecting a complete restore (never claim more):**

| Threat | Detected? |
|---|---|
| T1: one record rolled back | Yes. HWM markers. Tested at model level. |
| T2: one record missing or corrupt | Yes. Fail closed. |
| T3: lock record **and** HWM markers restored together, or the whole data folder restored | **No.** It is undetectable from inside the restored unit (`s5Proposals` boundary tests, `S6-D08c`). The policy above then sees a consistent older state. |

Defending T3 needs an anchor outside the restorable unit; for example, a Windows-protected counter, a value held on the tablet, or an owner-visible notice. That is a production decision. Until it is made, user documentation must say: *restoring the whole data folder can bring back an older unlocked state; lock the AI after any restore.*

## 3. Agent 5 I6 model review

| Item | Result |
|---|---|
| Keys | Pass, including path containment (`..`, separators, `:`) and reserved names |
| Generation markers | A single-key restore after deletion reads `deleted`. A stale writer holding the pre-deletion generation cannot recreate the key. |
| Compare-and-set race | Exactly one of two interleaved writers wins (non-vacuity asserted) |
| Torn publish | Reported as `corrupt` and never served. Repair needs an owner authorization id of 8–64 characters; with one, it tombstones the record. |
| Lock HWM | T1, ahead-of-mark, corrupt and missing-with-mark are all locked. **S6-D08e**: missing with no marks is unlocked. |
| Journal | An absent listing goes to needs-owner. A declared idempotent port is ignored. A mismatched digest is not delivered. An expired lease during upload becomes uncertain and is never re-claimed. |
| **S6-I04c** | `storeRendered` binds whatever bytes come first. Rendering is deterministic from `compositionSha`, so the journal can and should check that the first bytes are `render(composition)`. **R-J-1:** bind the bytes only after re-deriving and comparing them, or record which renderer version produced them. |
| T3 | Whole-store restore of records and markers is undetectable: a boundary, as documented |

Mutation check: 8 behavioural mutants of the models were introduced in a scratch copy, and every one was caught. Both TODOs pass once the defect is fixed in the scratch copy. One mutant was equivalent: `<=` vs `<` in `advance`, where `createExclusive` already refuses a reused epoch.

## 4. Compatibility and migration

| Change | Compatibility | Migration | Acceptance |
|---|---|---|---|
| Integer epochs plus HWM (C-S3-1) | Existing ledger entries carry string epochs. Treat any entry whose epoch is not an integer as belonging to a closed epoch. | On first start with the new code: write HWM = 1 and a **locked** record at epoch 1. Mark every non-terminal ledger entry `needs-owner`. Never resume a pre-migration request automatically. | `s5Activation` S6-D08d passes; `s5Proposals` S6-D08e passes; `activationAdversarial` D08 and D08b pass |
| Key rule (C-S3-2) | Agent 4 keys (`deck.`, `meta.epoch`, …) contain dots | One-way copy to new keys (dot → `-`), keeping the old revision. Delete the old key only after the new one reads back. Interrupted migration resumes; it never runs twice. | `s4CasStorage` S6-C05d passes; no Windows-reserved or case-colliding key is ever produced |
| Generations and deletion (C-S3-3) | An old store has no generation markers | The first generation is created at migration. Deletions made before migration keep the old behaviour; record that fact once for the owner. | `s4CasStorage` G11c passes against the production store, across two processes on Windows (WD) |
| Journal identity (C-S3-6) | Records written before R-J-1 have unverified bytes | Re-derive and compare on the next attempt. A mismatch goes to needs-owner and is never re-rendered automatically. | `s5Proposals` S6-I04c passes; `delivery` I04b keeps passing |
| Device titles | Titles now include `ref <10 hex>` (Agent 2 `66f6b07`) | Older documents keep their titles. Reconciliation must never fall back to title-only matching for them. | `s4Delivery` I08b invariants; port-side test by Agent 1 |

## 5. Learning privacy (S5 §E)

**R-DEL-6.** Under the proposal, an ordinary compare-and-set that removes content keeps that content in up to `RETENTION.learning` (4) backups. Only `redact()` purges them. This is tested as a documented property in `s5Proposals`. Requirement for Agent 4 and Agent 1: any user-visible "remove this item" must use `redact`, never a plain update.

**Separating automatic memory from intentional study materials (C-S3-4): recommended.**

| | Automatic memory (signals, mastery, session traces) | Intentional materials (flashcards, study guides, practice exams created on request) |
|---|---|---|
| Created by | Inference, without a request | An explicit user request |
| "Memory off" | Stops all writes; existing data kept until deleted | Still allowed (S6-G13). The user asked for the object. |
| "Delete all memory" | Deletes it | **Not** deleted. A separate, explicitly named action deletes study materials. |
| Per-course deletion | Deletes the course's automatic memory | Offered separately for that course's materials |
| Per-session deletion | Deletes the session trace and the signals derived from it | Never deletes the materials created in that session unless the user ticks them |
| Retention | 1 revision, 0 backups (`memory` class) | 1 revision, small backup count (`learning` class) |

Every deletion must also hold:
- **one deletion epoch per scope**: global, course and session;
- a stale writer at an older epoch is refused (tested: `s4CasStorage` S5-E stale-token test);
- restart and recovery finish an interrupted deletion (tested at protocol level);
- no forensic-erasure claim. The user text is: *"removed from the bridge's storage; copies in backups or other tools you use are not affected."*

## 6. Evidence and academic labels (S5 §F)

- **R-EV-1:** `verified` is derived from `evidence.checks` alone. **Any** check with `passed: false` withdraws `verified`, including the student-work check in check-my-work (S6-F19).
- **R-EV-2:** a check with a tolerance can never be of kind `exact-arithmetic` and can never support `verified-exact` (S6-F22). Numerical agreement is `numerically-consistent`.
- **R-EV-3:** the method name in a check must describe the check actually performed. F07r is fixed and now reports "Contradiction from a combination of the original equations".
- Physics `verified-checked` on numerical checks alone waits for Agent 5's P5 decision (S6-F23).

## 7. Other requirements raised in S5

| ID | Requirement | For | Finding |
|---|---|---|---|
| R-PG-1 | The export layer reports the notebook's expected page count. Activation treats a batch with fewer pages as incomplete: no baseline is taken and no command is consumed. | Agent 1 → Agent 2 | S6-D01d |
| R-AI-1 | A local AI provider is constructed only by a factory bound to the network guard. The guard must have a dedicated loopback AI policy: exact address 127.0.0.1, fixed port and path, POST only, no redirects, no proxy, response size and deadline limits. A self-declared `local: true` is not evidence. | Agent 1 / Agent 2 | S6-E10 |
| R-CMD-1 | Command detection and command defusing share **one** normalization: NFKC, removal of zero-width characters, and folding of Latin look-alike capitals. A line that would be detected as a command after normalization is always defused. | Agent 2 | S6-E07c |
| R-CMD-2 | The conformance kit fails any reply containing a bare activation command line | Agent 2 | S6-E07b |
| R-EQ-1 | If automatic equals-sign help is ever approved, both flags come from an owner-signed preference record, never from caller booleans. The EQUALS activation passes every gate that ANSWER passes. Under the current policy, an equals sign alone never activates (tested). | Agent 11 / Agent 2 | boundary in `s5Recognition` |
| R-RG-1 | Owner policy wins in the resource guard: any OOM, timeout or helper error is a stop. No automatic retry: a smaller configuration needs a new, owner-started run. A sampling gap longer than the sample interval is a missing reading. | Agent 8 / Agent 7 | S6-H02, S6-H03 |
| R-WD-1 | A page with `strokes: []` and an image is compared by image, or counted as changed | Agent 1 | S6-B09 |

## 8. Decisions requested from the owner (S5)

1. Approve C-S3-1 to C-S3-6 with the S5 refinements: absent lock means locked (§2), R-J-1, R-DEL-6, and R-EV-1..3.
2. Approve the restoration policy (§2) and the user-facing T3 limitation text.
3. Choose whether and how T3 is defended (external anchor) before production. It does not block B-milestones.
4. Approve R-AI-1 as a precondition for any local-model run.
5. Confirm R-RG-1: no automatic retries in any trial.
