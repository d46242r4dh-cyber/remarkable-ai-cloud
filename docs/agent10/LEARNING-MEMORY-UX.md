# Learning progress and memory controls (UX10.1 · section N)

**Owner:** Agent 10 (presentation and wording) · **Status:** Proposed. Memory storage and deletion are Agent 4 (`memory.ts`, opt-in, per-scope, review/reset/delete [V]) and Agent 1 (storage; deletion capability is an open boundary decision K-2 [V Agent 5]). Prototype 13 and the PC companion (prototype 16).

## 1. The key distinction (always visible) [P]

| | **Learning memory** | **Saved study materials** |
|---|---|---|
| What | Automatic record of topics understood, mistakes, practice results | Documents you asked for: study guides, flashcards, exams, plans, responses |
| Default | **Off** [V] | Created only when requested |
| Where | On your PC only (private data folder) | On your tablet (AI Responses / Study Centre) and as cached copies on the PC until delivered |
| Controlled from | PC companion → Learning memory | Your tablet library (you can delete documents yourself) |
| Affected by "reset/delete learning data" | Yes | **No** |
| Original notebooks | Never affected | Never affected |

This table (shortened) appears on the memory settings screen and on the progress summary.

## 2. States and wording [P]

| State | PC wording | Document wording (progress summary) |
|---|---|---|
| Memory off | "Learning memory is off. Nothing about your progress is saved. Responses still work." | Summary not available: "Turn on learning memory on the PC to see progress." |
| Memory on | "Learning memory is on. Topics, mistakes and practice results are saved on this PC only." | "Based on your saved learning record (on your PC)." |
| Memory paused (exam lock) | "Nothing is recorded while the AI is locked." (lock stops all processing [V]) | — |

## 3. Controls (PC companion) [P][S]

| Control | Behaviour | Confirmation |
|---|---|---|
| Turn memory on | Explains what is stored, then switches on | Single confirm with the explanation |
| Turn memory off | Stops recording; asks whether to keep or delete existing data | Choice: "Keep what's saved" / "Delete it too" |
| Review stored data | Readable list grouped by subject: topic, outcome words, date; no raw JSON | — |
| Reset learning progress | Clears mastery estimates and weaknesses for a chosen subject or all; history kept? (Agent 4 scope definitions) | Scope dialog (§4) |
| Delete learning data | Deletes stored learning records for chosen scope | Scope dialog + typed confirmation word "DELETE" for "all subjects" |
| Export my data | Readable export for the owner (future, Agent 4 CSV exists for decks [V]) | — |

## 4. Deletion confirmation design [P]

```
Delete learning data — Biology
This deletes, on this PC:
  • topics you've practised and how well (12 topics)
  • recorded mistakes (5)
  • practice history (31 attempts)
This does NOT delete:
  • your notebooks on the tablet
  • study guides, flashcards, exams or responses you saved
  • copies in backups you made yourself (for example, a PC backup)
After deletion, progress summaries for Biology start from nothing.
                         [ Cancel ]   [ Delete Biology learning data ]
```

Rules:
- Counts come from the store; if counts are unavailable, say "all stored Biology learning records".
- **No claim of forensic erasure.** Wording is "deleted from the bridge's learning store on this PC". If the storage design keeps tombstoned revisions until compaction (K-1/K-2 proposal [V Agent 5]), the confirmation says "removed from use now; storage space is cleaned up later" — exact wording depends on Agent 1's final design.
- The destructive button names the scope; Cancel is the default focus.
- Afterwards: "Biology learning data deleted at 16:05." in the PC history.

## 5. Progress display principles
See STUDY-CENTRE-DESIGN §4: words first, segment bars secondary, evidence counts, uncertainty notes, no gamification.

## 6. Privacy notes on documents
Progress summaries on the tablet are documents like any other: they contain topic names and outcomes but **no** raw history, timestamps per attempt, or system identifiers. A note reminds: "This sheet is a snapshot. Deleting learning data on the PC does not delete this sheet — delete it on the tablet if you wish."
