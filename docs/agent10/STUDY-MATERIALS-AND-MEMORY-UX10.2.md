# Learning memory and study materials, separated (UX10.2 · section I)

**Owner:** Agent 10 (interfaces and wording) · **Status:** Proposed; prototypes `prototypes/agent10/pc/04-memory-and-materials.html` and `05-delete-flows.html`. Behaviour: Agent 4 (`memory.ts`, `presentationReports.ts` @ `fa4f4d1`), Agent 1 (storage, deletion boundary), Agent 6 (C-S3-3, C-S3-4). Extends [LEARNING-MEMORY-UX.md](LEARNING-MEMORY-UX.md).

## 1. Two families, eight interfaces

| Family | Interface | What it holds (Agent 4 [V]) | Default | Changed by |
|---|---|---|---|---|
| **Automatic learning memory** | Progress | Mastery estimates per topic (5 words + "Not sure yet") | Off | Memory on/off, reset, delete |
| | Mistake history | Mistake kinds per topic; lifecycle *Seen once → Repeated → Improving → Corrected* | Off | As above |
| | Learning preferences | Difficulty (adaptive), hints first (on) — refused while memory is off | Off | As above (reset keeps preferences [V]) |
| **Saved study materials** (intentional) | Flashcard decks (manual or generated, saved explicitly; Agent 5 OD-9) | Cards, review schedule | Saved only when you ask | Per-item delete |
| | Study guides | Saved guide documents | — | Per-item delete |
| | Practice examinations | Booklet + separate key | — | Per-item delete (key and booklet listed separately) |
| | Formula sheets | Saved sheets | — | Per-item delete |
| | Course materials | Owner-supplied files, labelled "Your course material · not checked" until confirmed | — | Per-item delete; never edited |

## 2. Evaluation of the proposed separation

| Question | Finding | Design response |
|---|---|---|
| Is the separation real in the implementation? | Partly. Agent 4 keeps decks and courses outside memory, but **delete-all** removes both [V]. Agent 6 requires delete-everything to list both [V C-S3-4] | Two panels, two kinds of delete; "Delete everything" lists both explicitly |
| Do user-created decks depend on memory being on? | No (Agent 6 C-S3-4) | Saved-materials panel is always available, even with memory off |
| Does a memory reset affect materials? | No [V `resetScope`] | Reset dialog says "Saved study materials are not affected" |
| Does deleting on the PC delete tablet PDFs? | No: documents already delivered stay on the tablet | Every material delete says "The PDF already on your tablet stays until you delete it there" |
| Per-course delete? | Required by Agent 6 R-DEL-5, not implemented [V] | Dialog designed; marked "needs Agent 4/1 support" |
| Generated while locked? | Agent 6: no flashcards from AI output while locked or in exam lock | Materials panel shows "Nothing is generated while AI help is locked" |

**Conclusion:** the separation is sound and should be the user-facing model; the one implementation mismatch (delete-all removing both) is acceptable **only** if the dialog says so, which it does.

## 3. Deletion flows

| Flow | Scope words | Confirmation | Afterwards |
|---|---|---|---|
| Delete one topic | "the topic 'Osmosis' from Biology learning memory" | Single confirm | "Removed from the app's storage." |
| Reset a subject | "progress and mistakes for Biology; preferences and saved materials are kept" | Single confirm | Progress shows "Not started" |
| Delete a subject's memory | counts (topics, mistakes, attempts); not affected: notebooks, saved materials, outside copies | Confirm with scope named on the button | Time-stamped history line |
| Delete one saved material | the item, on this PC only; tablet PDF stays | Single confirm | Item removed from list |
| Turn memory off | "Keep what's saved" / "Delete it too" | Choice | Status line |
| Delete everything | memory **and** saved materials, listed with counts | Type DELETE; Cancel default | "Everything the app stored about your learning was removed from the app's storage." |

Every flow uses the approved phrase **"removed from the app's storage; copies made outside the app (backups, sync) are not affected"** and **"Deleted study data cannot be restored."** No flow claims secure or forensic erasure.

## 4. Study-material documents on the tablet
Agent 4's report documents (mastery, misconceptions, marking guide, exam feedback, flashcard plan, self-test, deletion scope) are rendered with the existing design system: kicker `STUDY CENTRE · <TYPE>`, words-first levels, every number with a denominator, at most 3 recommendations each with a reason, "Check this yourself" for review items [V Agent 4 house rules].
