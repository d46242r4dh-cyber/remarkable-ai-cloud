# I7: owner decision package OD-1..OD-12 (Part C)

Status: **PROPOSED. Nothing in this document is approved.**

- Six decisions are written as **proposed policies awaiting explicit owner approval**, as the I7
  assignment asks: OD-1, OD-4b, OD-7, OD-8, OD-9 and OD-10.
- Every other decision (OD-2, OD-3, OD-4, OD-5, OD-6, OD-11, OD-12) is an **open question**. Its
  approval is not assumed anywhere in Agent 5's documents, models or gates.
- No shared contract is changed.

Review cutoff: the I7 heads in `I7-HEADS.md`. Sources:
- Agent 5's I6 package, `I6-OWNER-DECISIONS.md`, which is preserved;
- Agent 2 `OWNER-DECISIONS-P1E.md` (66f6b07);
- Agent 6 `S5-CONTRACT-RECOMMENDATIONS.md` and `S5-FINDINGS-REGISTER.md` (3057d02);
- Agent 8 `OWNER-DECISION-PROPOSALS.md` D-1/D-2 (c305a6a);
- Agent 11 `SQLITE-ARCHITECTURE-F11.3.md` OD-SQL-1/2 (2f8deef);
- Agent 7 `P72-HANDOFFS.md` (ffd5964);
- Agent 1 `E3-PLAN.md` A1-002 (31604ef).

Each decision below has the same parts:
- **Q** the exact question;
- **Alt** the alternatives;
- **Rec** the recommended choice;
- **Sec / UX / Impl** the security, user-experience and implementation consequences;
- **Dep** the cross-agent dependencies;
- **AT** the acceptance tests that must pass before the decision counts as implemented.

## Summary

| # | Status in I7 | Short recommendation | Implementing agents |
|---|---|---|---|
| OD-1 | proposed policy, awaiting approval | Cancelled responses never resume automatically | A2 (done, scope question open), A9, A10 |
| OD-2 | open question | Versioned CAS storage with deletion generations | A1, A4, A6 |
| OD-3 | open question | Keyed identity; page identity from the page tree, not assumed stable | A1, A2, A11 |
| OD-4 | open question | Unresolved or struck-through LOCK locks | A2, A8, A10 |
| OD-4b | proposed policy, awaiting approval | Durable monotonic lock epochs with rollback protection | A1, A2, A6 |
| OD-5 | open question | Structural hint rule as the safety floor | A2, A4 |
| OD-6 | open question | 4,096-token local context, provisional | A7, A2 |
| OD-7 | proposed policy, awaiting approval | Ambiguous delivery needs reconciliation, never a blind re-upload | A1, A2, A9 |
| OD-8 | proposed policy, awaiting approval | Corrupted delivery records enter needs-owner | A2, A9 |
| OD-9 | proposed policy, awaiting approval | Flashcards saved only with permission and learning storage enabled | A4, A6, A10 |
| OD-10 | proposed policy, awaiting approval | Evidence labels distinguish verification strength accurately | A3, A2, A10 |
| OD-11 | open question | Decimal comma: clarification showing both readings | A8, A3, A10 |
| OD-12 | open question | Advanced-feature data under learning storage; SQLite OD-SQL-1 deferred | A11, A1, A7 |

Questions the owner should also see, attached to the nearest decision:

| Question | Attached to | Source |
|---|---|---|
| Does a cancellation also cancel records claimed by another pass, or only what this pass claimed? | OD-1 | A2 OWNER-DECISIONS-P1E §1 (#24b divergence) |
| Does a struck-through LOCK AI still lock? | OD-4 | A8 D-1 |
| Should `maxValueBytes` be larger for the `study` and `learning-memory` classes? | OD-2 | A7 P72-HANDOFFS |
| Physics `verified-checked` or the strict P5 rule? | OD-10 | A3 COMPATIBILITY_MATRIX, A6 S6-F23 |
| Built-in `node:sqlite` for derived search data (OD-SQL-1/2) | OD-12 | A11 F11.3 |
| Expected page count required for coverage (R-PG-1) | OD-3 | A6 S5, A8, E2 orphan page |

---

## OD-1 Cancelled responses: proposed policy, awaiting explicit owner approval

**Proposed policy.** A cancelled response never resumes automatically.

**Q.** After the owner or the system cancels a response, may any later pass resume, retry or re-send
it without a new owner action?

**Alt.**
- (a) Never resume. Abandon it if it was provably not sent; otherwise keep the outcome unknown and
  reconcile it.
- (b) Resume after a restart if the cancellation was caused by shutdown.
- (c) Resume after a timeout.

**Rec.** (a).

A second question is attached. Agent 2 (66f6b07) cancels only the records the cancelled pass
claimed, because "the delivery signal is also the shutdown signal". Agent 5's I5 #24b expects a
cancellation to stop every pending record of that request. The two readings differ when another
pass claimed the record.
- Recommendation: an explicit `cancel(requestKey)` operation (Agent 2 has added one,
  `delivery.ts:265`) cancels the **request** in every process, through the durable `cxl-<key>`
  marker.
- A shutdown signal cancels only the pass that receives it, and does **not** write the marker.
- Shutdown and cancellation are then separate signals. #24b would test the request operation, not
  the shutdown signal.
- The owner decides.

**Sec.** Removes the duplicate-upload path after a cancellation. A marker that cannot be read counts
as cancelled, so the policy fails closed.

**UX.** A cancelled answer stays cancelled. Agent 10 shows the state "Cancelled" or "Cancelled; it may
have reached the tablet". A replacement needs a new request.

**Impl.** Write a durable marker with `putIfAbsent` and never remove it. A cancellation during upload
gives an unknown outcome, never a retry, and `resolveUnknown('absent')` is refused.

**Dep.**
- A2: implemented, subject to approval.
- A1: the durable marker on the production store.
- A9: recovery tests.
- A10: the wording.

**AT.**
- `journalStore.test.ts`: "a cancelled response is never uploaded after the cancellation" (400
  schedules).
- `lifecycle.test.ts` I5 D-23.
- `a2.compat` #24b, after the scope decision.
- The Agent 2 P1e cancellation tests.
- A restart keeps the marker.

## OD-2 Storage protocol: open question

**Q.** Should the shared store be versioned publication with revision-id compare-and-set,
generation-bound put-if-absent, durable deletion generations, per-class retention and explicit
repair (`I6-CONTRACT-STORAGE.md` ST-1..ST-11)?

**Alt.**
- (a) As specified.
- (b) Agent 1's current snapshot store plus per-feature files.
- (c) An embedded database (see OD-12, SQLite).

**Rec.** (a). I7 adds two requirements for the physical layer, from the durability model:
- file and directory sync before acknowledging a write;
- directory sync after a deletion.

Attached question (Agent 7): `maxValueBytes` of 64 KiB is too small for the `study` (299 KB
measured) and `learning-memory` (722 KB) classes.
- Recommendation: a per-class limit of 1 MiB as an interim value, measured again on Windows.
- Segmentation as the alternative.

**Sec.**
- Removes the lost-update risk in learning data (C-S3-1..3).
- Deletion stays logical, never forensic.
- Unsynced deletions can resurrect data after power loss (`durability.test.ts`), so delete-all must
  sync directories before confirming.

**UX.** None directly visible. Delete-all states its scope, and says that owner-made backups are not
reached.

**Impl.**
- A1 implements a VersionedStore; today there is only the snapshot store (2dcd6e1).
- A4 replaces its key pattern (C05d).

**Dep.** A1 (production store), A4 (adapter), A6 (W1-W10 Windows procedure).

**AT.**
- `storeContract.test.ts` (17) and `durability.test.ts` (9).
- `storeConformance` against the A1 implementation, which skips today.
- A6 W1-W10 on Windows, with two real processes.

## OD-3 Notebook and page identity: open question

**Q.** How are notebooks and pages identified across exports, and what happens when identity is
missing?

**Alt.**
- (a) Keyed per-installation identity from device ids, failing closed when ids are missing
  (I6 I-1..I-9).
- (b) Content fingerprints as identity.
- (c) Page position as identity.

**Rec.** (a) for notebooks. For pages, E2 adds facts:
- the exported PDF exposes the page-tree order only;
- E2 gives **no** evidence that original page identifiers are stable;
- an orphaned page object exists and must not be counted.

The I7 recommendation (`I7-CONTRACT-RECOGNITION.md` RC-1..RC-4) is to:
- identify a page within **one snapshot** by `(snapshotSha256, pageTreeIndex)`;
- carry no cross-snapshot page identity until Agent 1 proves one;
- require an **expected page count** from a source independent of the PDF (R-PG-1, A6 S6-D01d)
  before any whole-document coverage claim.

**Sec.** Without stable page identity:
- a LOCK on page 3 cannot be tied to "the same page" in the next export;
- answers that depend on page history fail closed.

**UX.** If identity is missing, answers are blocked (I6 §4). The owner must know that F01 depends on
this fact.

**Impl.** A2 receives only page-tree indices and the snapshot hash. A1 must not expose page-object
numbers as identity.

**Dep.** A1 (evidence and expected page count), A2, A11 (`pageKey`), A8 (coverage).

**AT.**
- `identity.test.ts` (13).
- RC tests in `I7-CONTRACT-RECOGNITION.md` §6, as a proposal.
- A1 multi-page export evidence, physical and not yet done.

## OD-4 Ambiguous LOCK AI: open question

**Q.** What does an unresolved LOCK do (unclear, low confidence or struck through)?

**Alt.**
- (A8 D-1) A: struck locks are ignored.
- B: struck locks still lock.
- C: `lock-unresolved`: lock provisionally, hold AI work and ask the owner once.

**Rec.** C, with B as the fallback. This matches I6 OD-4 (`needsOwner: 'unresolved-lock'`). Only an
explicit UNLOCK AI undoes it. A later read without a lock never clears it.

**Sec.** Over-locking is safe; under-locking leaks help during an exam.

**UX.** One owner notice, not repeated.

**Impl.** Agent 8 now uses the I6 name. The guard must not lower thresholds to cure over-locking.

**Dep.** A2, A8, A10.

**AT.**
- `activation.test.ts`.
- The I6 polling cases.
- An A8 struck-lock fixture: synthetic, and pending.

## OD-4b Lock epochs: proposed policy, awaiting explicit owner approval

**Proposed policy.** Durable lock epochs with rollback protection.

**Q.** How is a rolled-back, lost or replayed lock record detected?

**Alt.**
- (a) Monotonic integer epochs plus a separately stored high-water mark, written first. Any record
  below the mark, above the mark, missing or corrupt reads as locked.
- (b) Random epoch strings (Agent 2 today, S6-D08d).
- (c) No epochs.

**Rec.** (a), with two I7 refinements:
1. **An absent lock record always reads as locked**, including on a fresh store. A fresh install
   writes an explicit unlocked baseline record first. This answers Agent 6 S6-D08e and the C-S3-1 S5
   refinement. See `effectiveLockStrict`, `i7ModelFixes.test.ts`.
2. The high-water mark and the record are written with the durable protocol (file sync, link,
   directory sync). The power-loss model shows that an interrupted unlock is never read as unlocked
   in the old epoch, in either write order (`durability.test.ts`).

**Sec.** Closes S6-D08, D08b and D08e. A restored backup can never unlock the device.

**UX.** After a restore, the owner may see "AI locked: lock record could not be confirmed". Recovery
is an UNLOCK AI in AI Control.

**Impl.**
- A2 replaces random epoch strings with integers obtained from the store.
- A1 provides the durable mark key and directory sync.

**Dep.** A1 (store, Windows sync semantics), A2, A6 (independent verification).

**AT.**
- `storeContract.test.ts` [I6 lock].
- `durability.test.ts` lock cases (4).
- `i7ModelFixes.test.ts` D08e (2).
- `a2activation.compat` S6-D08 rollback, which fails at A2 73e4584.
- A6 W-procedure on Windows.

## OD-5 Tutoring defaults: open question

Unchanged from I6 §6: the structural hint rule is the safety floor until producer-side
classification exists.

I7 inputs:
- D-24 and D-28 are fixed at A2 73e4584.
- Agent 9 reports **R9-L02** (High, A2): physics hints reveal the withheld result. The owner should
  know that this is open at the cutoff.

**AT.** `hintpolicy.compat` (21/21), `hintpolicy-i6.compat` (8/8), and the A9 R9-L02 reproduction.

## OD-6 Local model context: open question

Unchanged from I6 (4,096 tokens, provisional). Agent 7 asks for a caller deadline field (F-1). That is
a contract change, recorded and not made.

## OD-7 Ambiguous delivery: proposed policy, awaiting explicit owner approval

**Proposed policy.** Ambiguous delivery requires reconciliation, never a blind re-upload.

**Q.** When an upload's outcome is unknown, what may the system do?

**Alt.**
- (a) Reconcile against the tablet using a stable reconciliation key, the SHA-256 and the byte
  length. A missing listing result alone never authorizes a re-upload. Stay `uncertain` or go to
  `needs-owner`.
- (b) Re-upload when the listing does not show the document.
- (c) Trust the transport's idempotency.

**Rec.** (a).

- An **absent listing result alone is never proof that an upload was not delivered**: listings are
  eventually consistent.
- The I7 journal model shows that (b) produces duplicates. Negative control `trustAbsent` in
  `journalStore.test.ts`.
- Regeneration is allowed only with definitive not-sent evidence **and** an exact SHA-256 match, and
  never while uncertain.
- The reconciliation key is derived from the request key and the PDF SHA-256. It does not depend on
  the process, the time or the attempt.

**Sec.** Removes the duplicate path. Self-declared idempotency is ignored (S6-I05c) until physical
evidence exists.

**UX.** The owner sees "May have reached the tablet: check" and resolves it once.

**Impl.**
- A2's `ReconcileRequest` has `responseId` and `contentHash`, but **no byte length** (S6-I08). The
  proposal adds it as an optional field: a contract proposal, not a change.
- A1's port must report request key, SHA-256 and byte length for "present"; this side is open,
  S6-I08 PV.

**Dep.** A1 (port evidence; physical upload unverified), A2, A9 (X-I5-1 updated to accept
`needs-owner`).

**AT.**
- `deliveryJournal.test.ts` (22) and `journalStore.test.ts` (9).
- A9 `recovery.test.ts` X-I5-1, updated at 1bb8b66.
- A physical upload with a lost confirmation: not authorized, not done.

## OD-8 Corrupted delivery records: proposed policy, awaiting explicit owner approval

**Proposed policy.** Corrupted delivery records enter needs-owner.

**Q.** What happens to a delivery record whose stored PDF or journal entry is damaged?

**Alt.**
- (a) `needs-owner`: nothing is uploaded or re-rendered without the owner.
- (b) `failed`, which is terminal (the I4 #36b/#36c expectation).
- (c) Silent re-render.

**Rec.** (a). This is Agent 2's behaviour at 66f6b07.

I7 adds the S6-I04c rule:
- first bytes are bound only if they equal a deterministic re-render of the composition;
- otherwise the record goes to `needs-owner` with reason `pdf-not-derived` (`storeRenderedVerified`).

Agent 5's historical #36b/#36c assertions stay as recorded differences. They are not changed to
pass.

**Sec.** A substituted PDF cannot be uploaded.

**UX.** One owner prompt, with "regenerate exactly" or "abandon".

**Impl.**
- A2: done.
- A9 X-I5-2: updated at 1bb8b66 to `onDevice ≤ 1` and `needs-owner` when nothing was uploaded,
  which is compatible.

**Dep.** A2, A9, A10.

**AT.**
- `deliveryJournal.test.ts` D-16 cases.
- `i7ModelFixes.test.ts` I04c (2).
- `a2.compat` #36b/#36c (recorded vocabulary difference).
- A2 P1e corrupt-PDF tests.

## OD-9 Flashcard persistence: proposed policy, awaiting explicit owner approval

**Proposed policy.** Flashcards are saved only with permission and learning storage enabled.

**Q.** When may a flashcard deck be written to durable storage?

**Alt.**
- (a) Only when **both** hold: an explicit permission (a save action or a standing opt-in the owner
  granted for decks) **and** learning storage is enabled.
- (b) C-S3-4 as written: an explicit save persists even with memory off; automatic saving while
  memory is on.
- (c) Automatic while memory is on (Agent 4 today, `service.ts:489`).

**Rec.** (a). An open question of interpretation must be settled at approval:
- **"learning storage enabled" ≠ "learning memory switch".**
  - If they are the same setting, (a) withdraws the part of C-S3-4 that lets an explicitly saved deck
    persist with memory off.
  - If they are distinct, decks need their own enable flag.
- Agent 5 recommends a single **learning storage** setting. When it is off, a save is refused
  visibly and nothing is written. A deck is never kept silently "in process only" and presented as
  saved.

**Sec.** Closes G13 (A6): automatic persistence without permission. Delete-all removes decks and
says so (C-S3-4, R-DEL-6).

**UX.**
- Saving needs one explicit action.
- With storage off, the UI says "Learning storage is off; this deck will not be kept".

**Impl.**
- Agent 4 removes the default `save === undefined && enabled` path (`service.ts:489`).
- `saveExplicit` with storage off is refused, not stripped.

**Dep.** A4, A6 (verification), A10 (wording), A1 (store).

**AT.**
- An A4 test: no write without permission, and no write with storage off.
- Delete-all removes decks (`storeContract.test.ts` K-1/K-2).
- A6 G13 re-verification.

## OD-10 Evidence labels: proposed policy, awaiting explicit owner approval

**Proposed policy.** Evidence labels must accurately distinguish verification strength.

**Q.** Which labels may an answer carry, and what must each guarantee?

**Alt.**
- (a) C-S3-5 categories with the I6 mapping. A label refers to the model the question asked for.
  "Numerically consistent" is never shown as "verified".
- (b) Physics `verified-checked` counts as verified (A3 today).
- (c) Free-text labels.

**Rec.** (a), with I7 additions:
1. **Mathematically verified** (`verified-exact`, `verified-symbolic`) and **numerically consistent**
   (`numerically-consistent`, interval scans) are different categories. They are never shown with
   the same words.
   - This is the X-I6-2 point: sin(x) = 0.5 → 30°, 150° is correct, but labelled consistent, not
     verified.
2. A physics result checked inside a **simplified model** carries its assumptions, and is not
   `independently-checked` when the question states a factor the model drops. D-29: stated drag
   answered drag-free and labelled `verified-checked`.
3. The owner chooses whether physics `verified-checked` maps to `independently-checked` or to
   `rule-based` (strict P5, A6 S6-F23). Agent 5 recommends `rule-based` until D-29 is fixed.

**Sec / correctness.**
- A wrong answer labelled verified is the most harmful academic failure.
- R9-M10 and R9-M11 (A9, High) are both "wrong but labelled verified".

**UX.** Labels are shown in plain words (A10).

**Impl.**
- A3: `isVerifiedLabel` (switchable), and assumption detection for stated drag.
- A2: the display mapping.

**Dep.** A3, A2, A9, A10.

**AT.**
- `a3science.compat` (5/6 at 81bf1bb) and `a3academic.compat` (10/12): D-29 cases.
- A9 R9-M10/M11 reproductions.
- A label-consistency test that verified and consistent never share wording (A2 and A10).

## OD-11 Decimal comma: open question

Unchanged from I6 §11. Agent 8's D-2 recommends A (always clarify); B (an owner setting) only on
request; never C (inference). This matches I6.

Where the setting would live is an open contract question, recorded and not changed.

## OD-12 Advanced feature data and SQLite: open question

I6 §12 is unchanged: the search index is learning data keyed by `pageKey`.

New from Agent 11:
- **OD-SQL-1**: use built-in `node:sqlite` (no npm dependency) for derived search data only.
- **OD-SQL-2**: Agent 7 measures it on Windows.

Agent 5 recommends:
- defer OD-SQL-1 until OD-2 is implemented;
- authoritative state stays in the store;
- the index is rebuildable;
- Windows behaviour is unverified.

---

## Approval record

| Decision | Approved? | By | Date |
|---|---|---|---|
| OD-1 .. OD-12 | **No** | | |

When the owner approves a decision, Agent 5 updates this table and the gates in the next batch.
Until then, every gate that depends on a decision remains `pending` or `blocked`.
