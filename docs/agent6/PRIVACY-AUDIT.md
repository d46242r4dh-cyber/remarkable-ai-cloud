# Privacy audit (S1 sections G and K, privacy aspects)

> **S2 update:** the learning-privacy acceptance results at Agent 4 `06c240d` are in [LEARNING-PRIVACY-VERIFICATION.md](LEARNING-PRIVACY-VERIFICATION.md). There, S6-G01 is partially resolved (a new delete-all, independently verified), and new resurrection cases G04b, G05b and G01c are recorded. The cloud scan limits, hooks and commit metadata are covered in [REPOSITORY-SECURITY.md](REPOSITORY-SECURITY.md).

**Reviewed:**
- Agent 4 at `c2a773f`, with the tests re-run at `5f3840c`: `src/study/`.
- Agent 2 at `0a9aa26`: conversation memory and response store.
- The repository on `main` (`ed69d20`): privacy scan, `.gitignore`, history.

## 1. Personal data inventory (designed and observed)

| Data | Written by | Namespace / place | Collected while memory is off? | Covered by review? | Covered by "delete everything"? |
|---|---|---|---|---|---|
| Learning events (topic, outcome, mistake class, hints) | Agent 4 `memory.record` | `learning-memory/scope.*` | No (verified) | Yes | Yes |
| Profile: mastery history, misconceptions | Agent 4 `profile` | `learning-memory/profile.*` | No (verified, checked inside the lock) | Yes | Yes, but `deleteTopic` is incomplete (S6-G03) |
| Preferences, goals, priorities, retention | Agent 4 setters | `learning-memory/scope.*` | **Yes** (S6-G06) | Yes | Yes |
| Tutoring sessions | Agent 4 `session` | `learning-memory/session.*` | No, but **a race can write after disable** (S6-G04) | Yes | Yes; **expired sessions remain** (S6-G08) |
| **Flashcard decks: note text, snapshot reference, grade history** | Agent 4 `addCardsFromNotes`/`saveDeck` | `study/deck.*` | **Yes** | **No** ("NOT stored: notebook content") | **No** (S6-G01) |
| Conversation memory (Q/A per notebook) | Agent 2 `context/conversation.ts` | per notebook handle | Configurable (`enabled`) | Not reviewed by Agent 4's screen | Separate; **includes withheld hint answers** (S6-E06) |
| Response documents | Agent 2 `responses` | response store | Needed for delivery | — | Deletion policy not defined |
| Ledger and lock state | Agent 2 | `ledger`, `lock` | Needed for safety | — | Must **not** be user-deletable while locked |
| Snapshots and exports | Agent 1 | data root `snapshots/` | Needed for recognition | — | Retention not defined; preflight "never deletes" |

## 2. Findings summary

- **Memory-disabled behaviour.**
  - Events and profile updates are correctly refused while memory is off, and unreadable settings mean off (invariant tests).
  - **Not compliant:** decks are written, read and used for personalization while memory is off (S6-G01). Setters and delete calls create records (S6-G06).
- **Retention** is applied only on write (S6-G02). Session expiry is not swept (S6-G08).
- **Deletion completeness.**
  - `deleteAll` misses decks (S6-G01).
  - `deleteTopic` misses the profile, goals and priorities (S6-G03).
  - A racing session survives disable-and-delete (S6-G04).
- **Profile isolation.** Scope identifiers are strict (`[a-z0-9.-]`, at most 64 characters, no separators or traversal). Deleting scope `a` leaves `ab` and `a.b` intact, and a record copied into another scope's key is rejected as corrupt (invariant tests).
- **Cross-notebook leakage.** Agent 2 keys conversation memory by the run-local handle (S6-E03).
- **Protected exam answer keys.**
  - The paper never contains the key (invariant test).
  - Grade results and error messages carry no key.
  - Hint mode withheld every direct form tried (invariant test).
  - Paraphrased intermediate results can pass (S6-G09).
  - **Contract note:** `toContractExam` places answers inline in `PracticeExam` (`src/contracts/study.ts` has no separate key). Agent 5's contract proposal should separate the key. Until then, the contract `PracticeExam` must never be rendered while an exam is in progress.
- **Raw notebook text persistence.**
  - Learning events store classifications, not text.
  - Decks store text (S6-G01).
  - Conversation memory stores questions and answers.
  - Snapshots store full exports by design.
  - All must be listed in the user's memory review.
- **CSV formula injection.** No CSV/TSV export exists yet. **Requirement:** any future export escapes cells beginning with `=`, `+`, `-`, `@`, tab or carriage return (prefix `'`), and is tested with those inputs.
- **Malicious imported content.** Notes are capped (200 pages, 500 blocks, 200k characters). Instruction-like note text is flagged and excluded from cards and study guides.

## 3. Repository privacy (K)

- **`.gitignore`** covers the data root, staging, snapshots, allowlists, environment files, keys, tablet formats, PDFs, archives, databases, logs and local agent settings. An invariant test checks 17 synthetic private paths.
- **Privacy scan.** It reports file, line and rule only, never the matched text; its rule set is exercised by invariant tests. It is necessary but **not sufficient**:
  - the private denylist is intentionally absent in the cloud, and S1 did not request or reconstruct it;
  - Git hooks are not installed in cloud containers;
  - commit author and message metadata are never scanned (S6-K02).
  - The scan reported 0 findings at every Agent 6 checkpoint.
- **History.** One commit on an agent branch carries an owner-chosen author name. It is not repeated here. The owner should decide whether author identities on pushed commits should be no-reply identities.
- **Test output.** Agent 6 tests print no notebook-like content; the synthetic markers are obviously synthetic.

## 4. Limitations of this audit

- No real data was examined. The privacy of real exports, recognition output and the tablet's own retention is not assessed.
- Deletion is logical. Secure erasure is not achievable from user space ([THREAT-MODEL.md](THREAT-MODEL.md) §6.3), and copies may remain on the tablet, in backups and in shadow copies.
- The cloud privacy scan cannot be equivalent to the owner's local scan.
