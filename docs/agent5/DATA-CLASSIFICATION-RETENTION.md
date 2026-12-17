# I2: Data classification, deletion and retention proposal (K-2, K-12)

**Author:** Agent 5 · **Date:** 2026-12-15 · Proposal only. Implementation: Agent 1 (storage), Agent 4 (learning data), Agent 2 (responses, operational records).

## 1. Categories

| # | Category | Examples | Where | Who writes | Deletable by the bridge? | Default retention |
|---|---|---|---|---|---|---|
| C1 | **Original notebooks** | handwriting on the tablet | tablet | the user | **Never** (read-only; no write or delete endpoint exists) | — |
| C2 | **Exported notebook snapshots** | PDF exports, manifests | `snapshots/` | A1 | Not automatically. Only by explicit, user-initiated cleanup (K-12) | ≤ 20 per notebook (existing cap kept), 1 GiB total |
| C3 | **Generated AI responses** | stored response PDFs, uploaded copies on the tablet | `response` ns; tablet AI folder | A2 / A1 | Local copy: user-initiated, and only in a **terminal** lifecycle state. Tablet copy: the user deletes on the tablet | until completed + 30 days (proposal) |
| C4 | **Operational security and delivery records** | lock state, epochs, ledger keys and claims, baselines, journal | `lock`, `ledger`, `activation`, `journal` | A2 / A1 | **Not by "delete learning data".** Pruning only for terminal entries older than the retention window, and never the lock record or any record whose loss could re-enable an old command | ledger keys: kept while the notebook exists (tombstone digests only, no content); baselines: current + previous epoch |
| C5 | **Automatically collected learning memory** | events, mastery, misconceptions, profiles, session state | `learning-memory` | A4 | **Yes**: review, reset scope, delete topic, delete scope, delete all | opt-in; bounded counts and age |
| C6 | **Explicitly saved study materials** | flashcard decks, study guides, practice exams and keys | `study` | A4 | **Yes**: per item and per scope; included in delete-all | until deleted |
| C7 | Conversation memory (chat follow-ups) | recent question/answer text per notebook | `activation` (A2) | A2 | **Yes**: belongs with C5 for deletion purposes (it contains notebook-derived text) | opt-in, bounded |

C4 records must not contain notebook text (digests and identifiers only), which is what makes keeping them acceptable.

## 2. Deletion rules

1. **Scope:** every delete operation declares a scope (`topic`, `notebook`, `course`, `all-learning-data`). `all-learning-data` = C5 + C6 + C7 in every scope. It does **not** touch C1–C4.
2. **Completeness:** deletion writes a **tombstone revision and removes all older revisions** of each affected key (K-1 §1.2), and removes derived caches (profile aggregates, deck history, conversation memory, A4's per-topic mastery — S6-G03). Test: after delete, no stored byte contains the deleted text (reference test in `tests/agent5/versionedStore.test.ts`).
3. **No resurrection:** recovery never falls back past a tombstone or a corrupt revision; background jobs (session resume, retention, profile rebuild) must re-check the opt-in and tombstones **inside** the same CAS step (S6-G04).
4. **Opt-in covers capture:** while learning memory is off, nothing in C5/C7 is written, and C6 is written only by an explicit "save" action (S6-G01).
5. **Operational safety:** deleting learning data must never delete or reset C4. Resetting C4 is a separate PC-side operation that first **locks** the AI and requires a complete baseline after the next unlock.
6. **Honest limits:** the bridge removes its own files; it does **not** guarantee forensic erasure from SSD wear levelling, file-system journals, backups, sync tools or OS caches. The UI text must say so.

## 3. K-12 Snapshot retention and capacity (no automatic deletion)

- Keep the existing caps (20 snapshots per notebook, 1 GiB total, free-space margin). On reaching a cap the pipeline **stops for that notebook and reports**; it never deletes.
- Reduce churn before deleting anything:
  - export only when listing metadata changed **and** after a quiet period (proposal: 2 polls without further change);
  - **deduplicate**: if the new export's content hash equals the latest snapshot's, record a reference instead of a new snapshot (hash instability of rendered exports [ARCHITECTURE §6] means this may rarely trigger; measure in B2);
  - keep only the latest complete snapshot as the recognition input.
- **User controls (PC):** `snapshots list` (counts, sizes, dates; no names by default), `snapshots archive` (move to a user-chosen archive outside the data root, user confirms), `snapshots clean --keep N` (explicit, confirmed, dry-run first).
- Capacity numbers (typical snapshot size, exports per study hour) to be measured by Agent 7 synthetically and by Agent 1 physically.
