# Learning memory, materials and deletion (UX10.3 · section M)

Status: **proposed**. Extends STUDY-MATERIALS-AND-MEMORY-UX10.2 and LEARNING-MEMORY-UX (unchanged). Wording follows Agent 6
(S5) exactly where it exists. Prototypes: `prototypes/agent10/companion/privacy.html`, `prototypes/agent10/companion/memory.html`,
`prototypes/agent10/companion/delete.html`, `prototypes/agent10/companion/materials.html`.

> **Owner policy — proposed, NOT approved until the owner confirms it:** deleting learning memory keeps saved study
> materials; deleting materials is a separate, explicit operation. Agent 6 recommends the same ("delete all memory" does not
> delete materials). Every screen that depends on it carries the line "Proposed rule, waiting for the owner's decision".

## 1. Eight kinds of data, kept visibly apart
| Kind | What it is | Where it lives | Made by | Deleted by | Shown on PC as |
|---|---|---|---|---|---|
| Original notebooks | Your handwriting | Tablet (and its own backups) | You | Only you, on the tablet. **The bridge never deletes them** | Notebooks (names on your PC only) |
| Generated responses | Answer documents | Tablet `AI Responses/` | Bridge | You, on the tablet. The bridge never deletes delivered documents | Activity / Delivery history |
| Conversation context | The recent questions and answers on one page used to understand a follow-up | Bridge storage, short-lived | Bridge | Automatically when no longer needed (Agent 11 context rules), or "Clear conversation context" | Privacy → Context |
| Automatically generated records | Request journal, delivery records, recognition results needed for duplicate prevention and recovery | Bridge storage | Bridge | Retention rules (Agent 6); never mid-delivery | Privacy → Records |
| Learning memory | Evidence of what you got right or wrong, misconceptions, confidence — the input to estimates | Bridge storage, only when turned on | Bridge | "Delete learning memory" | Privacy → Learning memory |
| Saved flashcard decks | Cards you asked to keep | Bridge storage + tablet documents | Bridge on request | "Delete materials" (separate) | Materials → Flashcards |
| Guides, plans, reports | Saved study documents | Bridge storage + tablet documents | Bridge on request | "Delete materials" (separate) | Materials |
| Practice exams and marking guides | Saved exams, guides held back by release rules | Bridge storage + tablet documents | Bridge on request | "Delete materials" (separate) | Materials → Exams |
Deleting anything in the bridge never removes documents already on the tablet; the confirmation says so.

## 2. Deletion flows (PC only)
Every flow has four states: **confirm → working → done / partly done → recovery**.
| Flow | Confirmation (key lines) | Done | Partly done | Recovery |
|---|---|---|---|---|
| Delete learning memory | "This removes the evidence used for study estimates from the bridge's storage. Saved study materials are kept (proposed rule, waiting for the owner's decision). Documents on your tablet are not affected. Copies in backups or other tools you use are not affected." Type DELETE to confirm | "Learning memory was removed from the bridge's storage. Estimates now say Not sure yet." | "Some learning records could not be removed: 3 of 412. Nothing else changed." + Try again | Try again (explicit) · Help |
| Delete selected materials | Lists the items by title; "Documents already on your tablet are not removed; delete them on the tablet if you want." | "2 materials removed from the bridge's storage." | lists which were not removed and why | Try again |
| Clear conversation context | "Follow-up questions will start fresh." | "Conversation context cleared." | — | — |
| Delete everything the bridge stores | Two steps; typed confirmation; lists all kinds above; says that records needed to avoid sending duplicates are removed too, so a document whose delivery is uncertain could be sent again only if you ask | "Everything the bridge stores was removed from its storage." | lists remaining kinds | Try again |
Words never used: "secure erase", "permanently erased", "wiped", "unrecoverable", "gone forever". The phrase used is
"removed from the bridge's storage" plus "Deleted study data cannot be restored by the bridge."

## 3. States
- **Memory off** (default): Study shows "Learning memory is off"; nothing is recorded for estimates.
- **Turning on**: one screen explaining what is recorded, where, and how to delete it; no pre-ticked box.
- **Turning off**: asks whether to keep or delete existing learning memory (default keep, says so).
- **During exam lock**: deletion is allowed (privacy never waits for an exam); material release rules are unaffected.
- **Backup restore**: memory may come back from the backup; the restore screen says so (Agent 6 wording).

## 4. Owner decisions
- **OD-M1** the proposed policy above (memory deletion keeps materials).
- **OD-M2** whether "Delete everything" also removes duplicate-prevention records (Agent 5/6), and the wording of the warning.
