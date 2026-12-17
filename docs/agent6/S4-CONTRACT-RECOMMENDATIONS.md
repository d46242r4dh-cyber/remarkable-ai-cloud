# Agent 6 S4 — final contract recommendations C-S3-1 … C-S3-6

Status: **PROPOSED**. Nothing here is approved. Agent 6 does not change shared contracts (`src/contracts/`) or other agents' files. Each decision needs the owner's explicit approval before an implementing agent acts on it. Review cutoff heads: A1 `be2bd55`, A2 `1793905`, A4 `4e74927`, A5 `c69b677`.

Each recommendation lists:
- the threat it addresses and the threat model it does **not** cover;
- the acceptance tests that must pass, which are already in `tests/security/agent6/`;
- the state of Agent 5's latest proposal (`I5-CONTRACT-P3-P2.md` at `c69b677`).

## C-S3-1 Monotonic lock epochs and a durable high-water mark (S6-D08, D08b, D08c)

**Recommendation**
1. An epoch is a strictly increasing integer. It is not a random identifier. A random component may be added for uniqueness, but ordering must come from the integer.
2. Keep a durable **high-water mark** (HWM): the largest epoch ever issued.
   - Every epoch transition (PC lock or unlock, exam lock, handwritten LOCK AI, UNLOCK AI) writes the new HWM **before** it writes the lock record.
   - A crash between the two writes therefore leaves `HWM > lock.epoch`, which reads as locked.
3. Fail-closed reads:
   - The lock state is unlocked only if `lock.epoch === HWM` and the record is intact.
   - `lock.epoch < HWM` (older record restored) reads as **locked**.
   - A missing or corrupt HWM, while any ledger or lock record exists, reads as **locked**. It is never treated as "epoch 0".
4. Every authorization check (`authorizedFor`) compares a request's epoch with **both** the lock epoch and the HWM.

**Agent 5 P2 S3** puts the HWM "in the ledger". That is acceptable only if:
- the HWM is written on **every** epoch transition, not only when a request is reserved; otherwise lock → unlock → restore of the older lock record leaves the HWM at the older epoch and S6-D08b still succeeds;
- the HWM is a single record that is read on every authorization, not something derived from scanning ledger entries.

**Demonstrated threat model (do not claim more)**
| Threat | Defended by C-S3-1? | Test |
|---|---|---|
| T1: one record restored to an older revision (lock record alone) | Yes | `S6-D08` (S2), `S6-D08b` (S4) |
| T2: lock record missing or corrupt | Yes, already today (fail closed) | `s4Activation` T2 invariants |
| T2': HWM missing | Yes, if rule 3 is implemented | to be added with the implementation |
| T3: several related records restored together (whole folder, backup tool, file-history restore) | **No.** Undetectable from inside the restored unit | `S6-D08c` stays TODO as a boundary marker |

Defending T3 needs an anchor outside the restorable unit. Options include an OS-protected counter, a value kept on the tablet, or an owner-visible "restore detected" step. That is a **production decision**, not a B-milestone requirement. Until it is made, the documentation must state that restoring a whole data folder can re-open an older unlocked state.

## C-S3-2 Store key validation (S6-C05, C05b, C05c, C05d)

**Recommendation:** adopt Agent 5's rule `^[a-z0-9][a-z0-9_-]{0,127}$` with reserved device names refused. Agent 5 I5 P3.3/P2.3 also recommends this.

**S4 integration finding S6-C05d** (Low, contract-dependent):
- Agent 4's CAS protocol (`casStorage.ts`) writes keys with dots and mixed case: `meta.epoch`, `session.<scope>.<id>`, `deck.<scope>`, `profile.<scope>`.
- It validates them against its own local `PROPOSED_KEY_PATTERN` (`^[A-Za-z0-9_.-]{1,128}$`).
- Under the recommended rule every one of these keys would be **refused**.
- Agent 4 must switch to `-` or `_` separators and lower-case scopes before P2 lands. Otherwise either the store refuses the keys or someone weakens the rule.
- Test: `s4CasStorage.test.ts` "S6-C05d".

**Acceptance:** S6-C05/C05b/C05c pass against the production store (not only the Agent 5 fixture), and S6-C05d passes at Agent 4's head.

## C-S3-3 Logical deletion, revision cleanup and backup retention (S6-G10, G10b, G11c)

**Recommendation**
1. **Logical deletion is immediate.** After delete-all, delete-course or delete-session returns, no API returns the deleted data. Agent 4's deletion epoch does this at protocol level (verified in S4 over a synthetic store).
2. **Revision cleanup.** For learning classes, the store removes every older revision of a key in the same operation that writes the content-removing revision. This covers topic deletion, retention pruning and memory-off deletion. Agent 5 P2.2 proposes exactly this (`retainedRevisions` C5–C7 = 1, plus older-revision removal). Recommend approval.
3. **Deletion markers are not data.** Tombstones may keep key names, but key names must not contain content. Agent 4's key names contain a scope id and a random session id only. Scope ids must stay non-descriptive; a course **code** used as a scope id would leak into tombstones.
4. **The deletion epoch is security-critical state (class C4).**
   - A missing or older deletion epoch, while learning records exist, must make every learning record unreadable (fail closed). It must not fall back to epoch 0.
   - S4 shows that today it falls back to epoch 0: test `S6-G11c`, missing and rollback variants. Records left behind by an interrupted deletion then become visible again.
   - Fix options:
     - (a) `recover()` runs before any read after a restart;
     - (b) a missing epoch with existing records reads as "deleted";
     - (c) the epoch participates in the C-S3-1 HWM.
5. **Backups.** The product must not create backups of learning data. Any owner-made backup is outside the deletion guarantee, and the deletion dialog must say so in plain words.
6. **No forensic-erasure promise.** On SSDs, with file-system journaling, OneDrive/File History and OS caches, removed bytes may survive physically.
   - Approved wording: "removed from the app's storage; copies made outside the app (backups, sync) are not affected".
   - Never use "securely erased" or "permanently destroyed".

**Course-specific and session deletion.** `CasLearningStore` exposes only `deleteAll`, so there is no per-scope or per-session delete yet. Requirement R-DEL-5:
- deleting one course removes that scope's sessions, profile and **automatic** memory;
- it leaves other scopes byte-identical;
- it leaves the deck unless the user also chooses to delete the flashcards (C-S3-4).

**Acceptance:**
- S6-G10, G10b and G11c pass against the production store;
- per-scope and per-session deletion tests (to be written against the API when it exists) pass;
- S6-G11 and G11b pass across **real processes** on the production store.

## C-S3-4 Intentional flashcards are separate from automatic memory (S6-G13)

**Finding S6-G13** (Low, privacy/usability, contract-dependent):
- In Agent 4's CAS protocol, `addCards` is gated on the automatic-memory switch.
- With learning memory **off**, a flashcard the user deliberately creates is refused with `'disabled'`.
- `deleteAll` (memory-off with deletion) also removes the deck.

**Recommendation**
- **Automatic memory** (sessions, profile points, events) is opt-in. It is controlled by the memory switch and deleted by memory-off-with-deletion.
- **Intentional flashcards** are user content. They are created only by an explicit user action and are **not** gated by the automatic-memory switch. They are deleted only by an explicit flashcard or course deletion that names them.
- A "delete everything" action may include both, but its dialog must list both.
- Exam and lock state still gate creation from AI output: flashcards are never generated from a solution while locked or in exam mode (existing G-series invariants).

**Acceptance:**
- S6-G13 passes;
- "control for S6-G13" (automatic signals refused while memory is off) keeps passing;
- a new test shows that memory-off with deletion leaves an intentional deck byte-identical, unless the user chose to include it.

## C-S3-5 Evidence classifications (S6-F15b, G14)

**Recommendation:** one shared classification. Labels are derived from **structured** solver output, never from free text. The categories and the label each may show:

| Category | Meaning | May display |
|---|---|---|
| `independently-checked` | a separate check (substitution, exact re-computation) passed | "Verified by the calculation engine" |
| `rule-based` | deterministic rules, no independent check (includes domain-only results, F15b) | "Calculated by rules; not independently checked" |
| `approximate` | numeric or rounded result | the base label plus "approximate" |
| `curated` | Agent 3 curated reference text | "Curated reference (not AI-generated, not verified)" |
| `unverified-ai` | model output | "General knowledge (AI-generated, not verified)" |
| `verification-failed` | any check failed | "Check did NOT pass: not confirmed" |
| `no-result` / `undefined` | unsupported, needs clarification, undefined | no answer value shown |

**S4 finding S6-G14** (Low, defence in depth):
- Agent 2's `evidence.ts` decides `check-failed` by testing whether the Verification section's text **starts with** `✗`.
- A failed check on a later line, or one written with another marker (`✘`, `×`, "FAILED"), on a document flagged `verified: true`, is labelled "Verified by the calculation engine".
- Today this needs a solver to emit `verified: true` together with a failed check, so it is not exploitable by the user or by the model. It remains fragile coupling to free text.
- Fix: a structured `checks[]` with a `passed` boolean in the answer contract (Agent 3 already produces `evidence.checks`). Any `passed: false` gives `verification-failed`.

S4 also verified that model output **cannot forge** curated, standard-hint or engine labels (`s4Evidence.test.ts`).

## C-S3-6 No re-upload on an absent listing (S6-I05, I05b, I05c, I08, I08b)

**Recommendation** (Agent 5 P2 agrees: "the stricter behaviour")
1. After an ambiguous outcome, nothing is uploaded automatically.
   - An "absent" listing, however often repeated, is **not** evidence.
   - Only the owner's explicit decision releases exactly one retry. Verified at A2 `1793905` (`s4Delivery`, "absent listing alone never authorizes").
2. `guarantees.idempotentUploads` must not be a self-declaration by the port (S6-I05c, still open).
   - It may be true only when Agent 1 proves idempotence on the device, and that proof is recorded in a gate the delivery code reads.
   - Until then it is `false` in the contract, as Agent 5 P2 has it.
3. Reconciliation identifies documents by `responseId` and `contentSha256`, **never by title** (S6-I08).
   - **S4 finding S6-I08b** (Low): titles are `AI response · p<page> · <UTC minute>`. Two responses for the same page number in the same minute get **identical** titles.
   - A title-matching listing then reports a never-delivered response as present, which is silent loss. Tests: `s4Delivery` I08b and its consequence test.
   - Required: either the device listing exposes a stable id the bridge controls, or titles carry a collision-free suffix derived from `responseId`. A suffix alone is still not proof of the content (`contentSha256`).
4. Composition-time binding (S6-I04b, open): record `contentSha256` in the journal **when the response is composed**, not at first `savePdf`.

**Agent 5 X-I5-2** (deterministic re-render). Re-rendering is acceptable only when all of these hold:
- no attempt could have reached the tablet;
- the re-rendered bytes hash to the **composition-time** `contentSha256`;
- I04b has been fixed first. Before that, the recorded hash may itself be a substitute's.

## Summary of the decisions requested from the owner

| # | Decision | Agent 6 recommendation | Blocks |
|---|---|---|---|
| C-S3-1 | integer epochs plus an HWM written on every transition; T3 explicitly out of scope until an external anchor is chosen | approve | B5, production |
| C-S3-2 | key rule `^[a-z0-9][a-z0-9_-]{0,127}$`; Agent 4 key migration | approve | LS, P2 |
| C-S3-3 | logical deletion, same-operation revision cleanup, fail-closed deletion epoch, no forensic promise | approve | LS |
| C-S3-4 | flashcards separated from automatic memory | approve | LS |
| C-S3-5 | structured evidence classes; no free-text inference | approve | B5 |
| C-S3-6 | owner-only release after ambiguity; idempotence only by proof; reconcile by id and hash | approve | B3, B5 |
