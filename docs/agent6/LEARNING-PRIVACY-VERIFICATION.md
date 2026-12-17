# Learning privacy acceptance and verification (S2 section G)

**Reviewed:**
- Agent 4 `claude/cool-johnson-gv6yvt` at `06c240d`. The new code since S1 is `curriculumTools.ts`, `noteIntelligence.ts`, `integration.ts` with `deleteAllLearningData`, and the `notes.ts` / `service.ts` changes.
- Agent 5's data classes (`DATA-CLASSIFICATION-RETENTION.md` at `35ddea7`):
  - C4: operational records;
  - C5: learning memory;
  - C6: saved study materials;
  - C7: conversation memory.

**Tests:** `tests/security/agent6/study.test.ts`, 20 tests on Agent 4's tree: 8 invariants pass, and 12 open-finding checks fail for their stated reasons. Storage-level checks are in `storage.test.ts` (S6-G10).

**No forensic-erasure claim.** Every deletion test checks the application's own storage (the in-memory `PrivateStore` mock, or the simulated filesystem for K-1). Nothing here shows that bytes are gone from disks, journals, shadow copies, backups or SSD blocks, and no user-facing text may say so.

## 1. Results by requirement

| # | Requirement (S2-G) | Result at `06c240d` | Evidence |
|---|---|---|---|
| L-01 | Memory off by default; no collection while off | **Pass** for learning events; **Fail** for flashcard decks: note text and snapshot references are persisted while memory is off (S6-G01b) | Invariant "memory is disabled by default…"; TODO S6-G01b |
| L-02 | No personalization while off | Pass (profile and difficulty read nothing while disabled; S1) | S1 invariants |
| L-03 | Explicitly saved materials (C6) only on an explicit user action | Decks are created implicitly from notes (`addCardsFromNotes`), so they are not distinguishable from C6 "saved" material. Needs a contract decision: decks are C6 and need an explicit save, or C5 and obey the memory switch | S6-G01, G01c |
| L-04 | Retention applied on read | **Fail** (S6-G02): events past `maxEventAgeDays` are still returned until the next write | TODO S6-G02 |
| L-05 | Topic deletion removes every trace | **Fail** (S6-G03): mastery, misconceptions, goals and priorities remain. **Under K-1, also S6-G10:** older revisions keep the removed topic | TODO S6-G03; TODO S6-G10 |
| L-06 | Delete-all removes every learning record (C5–C7) | **Partially resolved.** The new `deleteAllLearningData` (`integration.ts`) removes events, settings, profiles, sessions, decks and user curricula, leaves memory disabled, and leaves keys it does not own (**independently verified**, 2 invariants). But the user-facing `memory.deleteAll()` still does not call it and leaves decks (S6-G01), and conversation memory (C7, Agent 2) is outside it | Invariants "deleteAllLearningData removes…", "…leaves keys it does not own"; TODO S6-G01 |
| L-07 | Delete-all never touches operational records (C4) | Pass by construction: it deletes only the `learning-memory` namespace and `deck.` / `curriculum.user` keys in `study`. Re-check on the integration branch with the lock and ledger present (STORAGE-ACCEPTANCE case 9) | Invariant "…leaves keys it does not own" |
| L-08 | Concurrent deletion: nothing written by an operation that raced a deletion survives it | **Fail.** A tutoring session racing `deleteAllLearningData` writes its session record **after** the function reported `remaining: 0` (S6-G04b). Racing disable-and-delete fails the same way (S6-G04) | TODO S6-G04, G04b |
| L-09 | No resurrection through stale writes | **Fail.** A deck object loaded before delete-all and saved afterwards restores the deleted note text (S6-G05b). Root cause: decks have no revision (S6-G05); K-1 CAS fixes it (SA-05) | TODO S6-G05b |
| L-10 | No resurrection through caches | **Pass at module level.** Agent 4 has no module-level data cache: module state is constant word lists and the per-store lock chain (`storage.ts`, a WeakMap of promises), and service calls re-read the store. **Per-object state:** a loaded deck object holds its cards, and saving a stale one resurrects data (L-09). Re-check when Agent 1's store adds caching | Code reading (`grep` for module-level Map, Set, WeakMap and `let`) |
| L-11 | No resurrection through old versions | **Fail at specification level** (S6-G10) | TODO S6-G10 |
| L-12 | Recovery of deleted data impossible through the application | Pass for the mock (no undo). Under K-1, must hold per SA-13 | Invariant "a stale write after deletion cannot resurrect…" (storage) |
| L-13 | Lost flashcard updates | **Fail** (S6-G05): concurrent additions keep 1 of 2 cards | TODO S6-G05 |
| L-14 | After delete-all, new notes do not silently start a new collection | **Fail** (S6-G01c): memory is off after delete-all, but `addCardsFromNotes` recreates a deck with note text | TODO S6-G01c |
| L-15 | Malformed stored data fails closed | Corrupt settings → memory off (pass). Malformed deck → raw `TypeError` (S6-G07, open) | Invariant; TODO S6-G07 |
| L-16 | Expired sessions | **Fail** (S6-G08): still listed 400 days later | TODO S6-G08 |

## 2. Status of the S1 learning findings

| ID | Status at `06c240d` | Note |
|---|---|---|
| S6-G01 | **Partially resolved** | Delete-all coverage exists in `integration.ts` (verified); not wired to the user-facing `deleteAll`; decks still collected while memory is off |
| S6-G02 | Open | Unchanged |
| S6-G03 | Open | Unchanged |
| S6-G04 | Open | New variant G04b with delete-all |
| S6-G05 | Open | New variant G05b (resurrection); K-1 CAS is the structural fix |
| S6-G06 | Open | Unchanged |
| S6-G07 | Open | Unchanged |
| S6-G08 | Open | Unchanged |
| S6-G09 | Open (potential) | Not re-tested |
| S6-G10 | New, Awaiting contract decision | K-1 retention for C5–C7 |

## 3. Acceptance criteria for G-L1 (enabling memory for the owner)

1. All L-01 to L-16 pass on the integration branch, with every TODO above promoted to an invariant.
2. A single user-facing "delete all learning data" covers C5, C6 and C7 across Agents 2 and 4, and reports any record kind it could not delete.
3. Every read-modify-write of learning data uses K-1 `compareAndSet` (closes G04, G04b, G05, G05b).
4. C5–C7 namespaces retain one revision (S6-G10).
5. The review screen lists every stored record kind, including decks and conversation memory.
6. User-facing wording: "removed from the application's storage", never "securely erased".

## 4. S3 re-verification (Agent 4 `3c1cffb`, re-run at `852abc6`)

**Method.**
1. Run `study.test.ts` at `06c240d`. This reproduces the originals: 16 failures.
2. Run the same file at `3c1cffb` and at `852abc6`: 0 failures.
3. Convert G01..G08 (with G01b, G01c, G04b, G05b) into invariants with non-vacuity asserts and negative controls.
4. Run a separate proof of concept for the cases the suite does not yet cover.

| Requirement | Result |
|---|---|
| Memory off | Cards stay in an unsaved working deck (`saved:false`); nothing stored. **Explicit** `saveDeck` while off stores the deck (policy question C-S3-4) |
| User-facing delete-all | Removes events, mastery, sessions and decks in-process (G01 fixed) |
| Concurrent deletion (same process) | Racing session does not survive (G04, G04b fixed) |
| Stale deck handles | Stale save gets `CONFLICT`; no resurrection (G05b fixed) |
| Sessions surviving deletion, **other process** | **Survive** (S6-G11). The deletion generation is a per-process WeakMap |
| Concurrent additions, other process | 1 of 2 cards kept (S6-G11b) |
| Retention | Applied on read (`3c1cffb`); expired events stayed stored (S6-G12) until **`5b12d05`, which purges on read. Fix independently verified**, with an in-retention negative control |
| Historical revisions | Not reachable from Agent 4; depends on the store (G10, G10b; C-S3-3) |
| Hints (G09) | `authorization.ts` withholds all 16 synthetic paraphrases at `5b12d05` (Roman numerals added); negative controls are released. Inherent limitation documented by Agent 4 |

**Policy that must be approved (C-S3-4).**
- *Automatic memory* covers events, mastery, sessions and automatically generated decks. It follows the memory switch: nothing is stored while memory is off.
- *Intentionally saved study materials* are created only by an explicit save action. They may persist while memory is off.
- "Delete all learning data" removes both. The confirmation text must name both.
- Agent 4's README data-class table ("saved study materials: explicit save, or by default while memory is on") is compatible with this policy if "by default while memory is on" stays inside automatic memory.

**Deletion vocabulary (C-S3-3).** User-facing text may promise *logical deletion* and *revision cleanup*. It must not promise anything about owner-made backups. It must **never** promise forensic erasure.
