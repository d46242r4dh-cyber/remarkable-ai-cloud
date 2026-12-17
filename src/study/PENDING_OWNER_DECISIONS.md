# Pending owner decisions: OD-9, G13 and H6-2

Recorded by Agent 4 (adaptive learning) after checkpoint `6fbfcba`.

All three decisions are **pending**:
- Agent 4 has implemented no outcome as a default.
- Engine default behaviour is unchanged since Batch 5.
- One alternative is prepared as an opt-in that nothing sets: OD-9 (a) with one setting
  (`deckSaving: 'explicit-with-memory'`, see "Prepared alternatives" below).
- No test was weakened in advance.
- Agent 4 acts on a decision only when the owner decides and integration work is assigned.

## Summary

| Id | Raised by | Question | Current behaviour |
|---|---|---|---|
| OD-9 | Agent 5 (`docs/agent5/I7-OWNER-DECISIONS.md` @ `0c242fb`; earlier N7-4) | When may a flashcard deck be written to durable storage? | The engine saves automatically while memory is on. An explicit save always stores the deck; with memory off it stores content only. |
| G13 | Agent 6 (S6-G13, recommendation C-S3-4, `docs/agent6/S4-CONTRACT-RECOMMENDATIONS.md` @ `820ed35`) | With automatic learning memory off, can a flashcard the user creates on purpose still be saved? | The engine says yes (explicit save). The CAS protocol, which is not wired in, says no by default. |
| H6-2 | Agent 10 (`docs/agent10/CROSS-AGENT-HANDOFFS-UX10.2.md` @ `3b52948`) | Does "delete all" also delete saved decks and other study materials? | Yes. Every Agent 4 delete-all removes decks and user curricula. |

## Current behaviour, exactly

**Engine (`src/study/service.ts`, the path in use today):**
- `addCardsFromNotes(scope, notes, signal, { save })` saves when `save === true`. It also saves
  when `save` is undefined and memory is on: `options.save === undefined && enabled` in
  `addCardsFromNotes`.
  Otherwise the cards stay in an unsaved working deck in this process only.
- `saveDeck(scope, deck)` always saves.
  - With memory off it stores the card content only.
  - Review progress is not collected: existing cards keep their stored schedule, and new cards
    start fresh.

**CAS protocol (`src/study/casStorage.ts`, not wired into the engine):**
- `deckPolicy: 'memory-required'` is the default and the batch 5 proposal. `addCards` returns
  `'disabled'` while memory is off, even with `{ intentional: true }`.
- `deckPolicy: 'intentional-allowed'` follows C-S3-4. With memory off, only `{ intentional: true }`
  cards are written. Generated cards, profile points and sessions are still refused.

**Proposed policy function (`src/study/cardBuilders.ts`, not used by the engine):**
`cardSaveDecision` encodes Agent 5's proposal (a):
- generated cards are preview-only;
- a save happens only on an explicit save with storage on **and** memory on.

**Deletion.** Each of these removes every Agent 4 record:
- `deleteAllLearningData(store)` (`integration.ts`);
- `engine.memory.deleteAll()` and `disable({ deleteRecords: true })`;
- the CAS `deleteAll()`.

Those records include saved decks and user-defined curricula. Other agents' keys are left alone.
This was the batch 3 safety correction for S6-G01: before it, "delete everything" left note text
and review history behind in decks.

## OD-9: flashcard persistence

**Options** (Agent 5's wording):
- **(a)** Save only with explicit permission **and** learning storage enabled. This is Agent 5's
  recommendation and the batch 5 proposal.
- **(b)** C-S3-4 as written: an explicit save persists even with memory off, and decks are saved
  automatically while memory is on.
- **(c)** Automatic while memory is on. This is today's engine.

**Question to settle with (a).** Is "learning storage enabled" the same setting as the learning
memory switch?
- If they are the same, (a) refuses an explicit save while memory is off. The engine's current
  explicit-save-with-memory-off path would then be removed, and G13 stays failing by design.
- If they are separate, decks need their own enable flag. G13 can then pass while that flag is on.
- Agent 5 recommends a single learning-storage setting. With it, a refused save says so visibly,
  and an unsaved deck is never presented as saved.

**Effect of each choice on Agent 4:**

| Choice | What changes |
|---|---|
| (a) | Remove the automatic save in `addCardsFromNotes` (Agent 5's N7-4). Route saves through `cardSaveDecision`. Refuse a save visibly when storage is off. With one setting this is prepared: make `deckSaving: 'explicit-with-memory'` the default. Keep the CAS default `memory-required`, or `intentional-allowed` if the settings are separate. |
| (b) | Remove nothing from the engine. Set the CAS policy to `intentional-allowed`. Mark intentional saves `{ intentional: true }`. |
| (c) | Nothing. G13 and Agent 5's OD-9 test remain open. |

**Tests that change under (a):**
- `tests/unit/study/privacy.test.ts`:
  - `S6-G01: decks are saved study material, inside opt-in and deletion > memory on: decks with history are saved; delete scope and delete all remove them; foreign keys stay`. It relies on the automatic save.
  - `… > memory off: an explicit save stores card content with fingerprinted refs, never review history`. This one changes only if the settings are the same.
- `tests/integration/study/studyService.test.ts`: `delete everything removes learning records AND saved decks (batch 3 safety correction, S6-G01)`. It relies on the automatic save.
- `tests/unit/study/integration.test.ts`: `deleteAllLearningData removes memory, profiles, sessions, decks and user curricula; leaves foreign keys`. It counts the automatically saved deck.
- `tests/integration/study/endToEnd.test.ts`: `evaluator-backed checker grades symbolic answers; deletion clears every Agent 4 record`.

In each case the test is changed to save explicitly, never to drop the deletion check.

**Tests that already cover both outcomes:**
- `tests/unit/study/cardBuilders.test.ts`: `proposed save policy (pending OD-9)` (2 tests).
- `tests/unit/study/casAcceptance.test.ts`: `flashcard saving with memory off (owner decision OD-9 pending)` (2 tests).
- `tests/unit/study/deckSaving.test.ts` (6 tests): the engine default is unchanged (`unset or automatic`), and
  the opt-in `deckSaving: 'explicit-with-memory'` behaves as (a) with one setting.

**Re-verification:** Agent 5's acceptance test ("no write without permission, and no write with
storage off") and Agent 6's re-check of G13.

## G13: an intentional flashcard with memory off

**Agent 6's finding.**
- In the CAS protocol, a flashcard the user creates on purpose is refused (`'disabled'`) while
  automatic memory is off.
- Agent 6 recommends (C-S3-4) that intentional flashcards be user content: not gated by the memory
  switch, and deleted only by an action that names them.

**Conflict with OD-9.**
- OD-9 (a) with a single setting refuses exactly what G13 asks to allow.
- Agent 5's OD-9 text says (a) "closes G13 (automatic persistence without permission)". Agent 6's
  G13 test asks for the opposite case: a deliberate save with memory off succeeding.
- The owner's OD-9 answer therefore decides G13. This is not a store question.

**Options:**
- Adopt C-S3-4: OD-9 (b), or (a) with a separate deck setting. G13 then passes with
  `deckPolicy: 'intentional-allowed'` and `{ intentional: true }`.
- Reject it: OD-9 (a) with a single setting. G13 then stays failing by design, and Agent 6 records
  it as decided rather than open.

**Tests:**
- Agent 6's `tests/security/agent6/s4CasStorage.test.ts`:
  - `S6-G13: with automatic learning memory OFF, a flashcard the user creates on purpose can still be saved` (todo). It fails today under the default policy; see `HANDOFF_AGENT6.md`.
  - `control for S6-G13: automatic learning signals ARE refused while memory is off` must keep passing either way.
- Agent 4's `casAcceptance` test `'intentional-allowed' (Agent 6 C-S3-4 / S6-G13): intentional cards are saved; automatic memory is still refused`.
- Under C-S3-4, Agent 6 also asks for a new test: memory-off with deletion leaves an intentional
  deck byte-identical, unless the user chose to include it.

## H6-2: what "delete all" removes

**The sources disagree:**

| Source | Wording |
|---|---|
| Agent 6, C-S3-4 (S3, S4) | "Delete-all-learning-data removes both, and the confirmation names both." The S4 recommendation adds that intentional flashcards are deleted only by an action that names them, and a "delete everything" dialog must list both. |
| Agent 6, S5 §5 | "Delete all memory" does **not** delete intentional materials. A separate, explicitly named action deletes them. |
| Agent 5, OD-9 | "Delete-all removes decks and says so." |
| Agent 10, H6-2 | Offers the two as separately named actions in the PC design. Its wording forbids "securely erased" and any forensic claim. |

**Options:**
- **(A) Keep today's single action.** "Delete all learning data" removes memory and saved
  materials, and the confirmation names both. Nothing changes in Agent 4.
- **(B) Two named actions.**
  - "Delete all memory" removes automatic memory and keeps intentionally saved materials.
  - "Delete study materials" removes the materials.
  - A combined action may remove both if its dialog lists both.

**What (B) needs from Agent 4:**
1. Decks must be marked intentional or automatic. Automatic decks are automatic memory and go with
   memory.
2. The S6-G01 protection must hold: no automatic memory survives "delete all memory".
3. The owner must answer two sub-questions:
   - Is the review progress stored inside a kept deck automatic memory, to be stripped when the deck
     is kept?
   - Are user-defined curricula (`deleteAllLearningData` removes them today) study materials?

**Tests that change under (B):**
- `studyService.test.ts`: `delete everything removes learning records AND saved decks (batch 3 safety correction, S6-G01)`.
- `integration.test.ts`: `deleteAllLearningData removes memory, profiles, sessions, decks and user curricula; leaves foreign keys`.
- `privacy.test.ts`: `memory on: decks with history are saved; delete scope and delete all remove them; foreign keys stay`.
- `courses.test.ts`: `delete-all removes course definitions and selections, and forgets process-local selections`.
- `endToEnd.test.ts`: `evaluator-backed checker grades symbolic answers; deletion clears every Agent 4 record`.
- The CAS deletion tests in `casAcceptance.test.ts`.
- Agent 5's `storeContract` K-1/K-2 "delete-all removes decks".

Under either option:
- deletion wording promises logical deletion and revision cleanup only, never forensic erasure
  (C-S3-3);
- delete-all reports success only after the store's sync (Agent 5 I7; `HANDOFF_K1_STORAGE.md`).

## Prepared alternatives (opt-in, not enabled)

**OD-9 (a) with one setting, in the engine.** `createStudyEngine({ ..., deckSaving: 'explicit-with-memory' })`.
Nothing sets it; the default stays `'automatic'` (today). With it:
- `addCardsFromNotes` asks `cardSaveDecision` (one setting: `storageEnabled` and `memoryEnabled` are
  both the memory switch). Without `save: true` the cards stay in the unsaved working deck, even with
  memory on.
- An explicit save with memory off is refused visibly and writes nothing:
  - `addCardsFromNotes(..., { save: true })` returns `saved: false` and `notSavedReason`, and the cards
    stay previewable in this process;
  - `saveDeck` throws `MEMORY_DISABLED`.
- The switch is read inside the save's locked section, so memory-off called before a queued save wins.
- Delete-all still removes saved decks (S6-G01).
- Tests: `tests/unit/study/deckSaving.test.ts`.

Adopting (a) with one setting means: make it the default, then update the tests listed under
"Tests that change under (a)" to save explicitly. (a) with a separate deck setting is **not**
prepared: it needs a new setting whose name and storage the owner and Agent 5 have not defined.

**Not prepared, and why.**
- OD-9 (b) and (c) need no engine change: the engine default already saves automatically while memory
  is on and accepts an explicit save with memory off. (b) differs only in the CAS policy, which is
  prepared (`deckPolicy: 'intentional-allowed'`).
- H6-2 (B) needs decks marked intentional or automatic, which changes the stored deck record, and
  answers to its two sub-questions. Preparing it would choose those answers, so it waits.

**Observation for H6-2.** `memory.deleteScope(scope)` removes the scope's saved deck but not its
stored course selection (`course.active.<scope>`, saved study material that delete-all removes).
A process-local selection for that scope is forgotten. Under (A) the consistent change is to remove
the stored selection with its scope; under (B) it may be kept with the materials. Agent 4 will align
it with the decision instead of choosing now.

## What Agent 4 needs from the owner

1. **OD-9:** choose (a), (b) or (c). With (a), say whether learning storage and the memory switch
   are one setting.
2. **G13:** follows from 1. Confirm whether intentional flashcards may be saved with memory off.
3. **H6-2:** choose (A) or (B). With (B), answer the two sub-questions above.
