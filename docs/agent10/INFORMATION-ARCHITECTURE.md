# Notebook information architecture (UX10.1 · section C)

**Owner:** Agent 10 · **Status:** Proposed. Tablet-side folder creation and upload targets depend on Agent 1 (B3 upload, not yet verified) [V]. The bridge **never** renames, moves, overwrites or deletes existing notebooks [V spec §8]; nothing here proposes otherwise.

## 1. Two kinds of documents, never mixed

| | **Your notebooks** (originals) | **AI documents** (generated) |
|---|---|---|
| Made by | You | The bridge (new documents only) |
| Type on tablet | Native notebooks | Imported PDFs (annotatable, not natively editable [V]) |
| Name | Your choice; the bridge never changes it | Fixed pattern starting with `AI ·` or `Study ·` |
| Location | Wherever you keep them | Dedicated AI folders (below) |
| Bridge access | Read (export) only if you allow-listed the notebook [V export authorization] | Write-once (upload new) |
| Visual identity | Your handwriting | Typeset, kicker line, "AI-generated" footer on every page |

## 2. Proposed structure [P]

```
My files (tablet root)
├── … your existing folders and notebooks (untouched)
│
└── AI Bridge/                           ← one folder you create once
    ├── AI Control                       notebook · you create · UNLOCK AI only works here
    ├── AI Chat                          notebook · optional workspace for general questions
    ├── Smart Math                       notebook · optional workspace
    ├── Smart Physics                    notebook · optional workspace
    ├── Smart Biology                    notebook · optional workspace
    │
    ├── AI Responses/                    ← generated · every ANSWER reply
    ├── AI Study Centre/                 ← generated · saved study materials
    │   ├── Study Guides/
    │   ├── Flashcards/
    │   ├── Practice Exams/
    │   ├── Answer Keys/                 ← separate from exams by design
    │   ├── Revision Plans/
    │   └── Progress/
    └── AI Templates/                    ← generated · F07 templates
```

**Class notes and subject notebooks stay where the user keeps them** (for example `School/Biology 12 notes`). Any watched notebook can use `ANSWER` — the Smart workspaces are optional conveniences, not requirements. This avoids pushing users to reorganize their library.

### 2.1 Who creates what
| Item | Created by | Feasibility |
|---|---|---|
| `AI Bridge` folder and workspace notebooks | **The user**, once, following the setup sheet | Yes (manual) |
| `AI Control` notebook | **The user** (required for handwritten unlock); the PC verifies identity [V Agent 2] | Yes |
| Generated sub-folders | The user (setup sheet), or the bridge **only if** Agent 1 verifies and the owner approves folder creation | [U] — upload into a specific parent folder not yet verified |
| AI documents | The bridge (upload new) | After B3 [U] |

### 2.2 Fallback when sub-folder targeting is not available [P]
Everything goes into one folder `AI Responses`, and the **name pattern** carries the organization so that sorting by name groups items:

```
AI · Chat · Answer · p1 · 2026-12-15 0915
AI · Math · Hint · p3 · 2026-12-15 1440
AI · Math · Solution · p3 · 2026-12-15 1432
Study · Biology · Flashcards · Cell transport · 2026-12-15
Study · Biology · Key · Cell transport exam · 2026-12-15
Study · Physics · Exam · Kinematics · 2026-12-15
```

Note the answer key's type token `Key` sorts separately from `Exam`; the key is still a separate document.

## 3. Naming convention [P]

`<Family> · <Subject> · <Type> · <Qualifier> · <Date[ Time]>`

| Token | Values | Rules |
|---|---|---|
| Family | `AI` (responses), `Study` (saved study materials), `Template` | Always first; marks generated documents |
| Subject | Chat, Math, Physics, Biology, General, or the user's course label set on PC | Never inferred from notebook name |
| Type | Answer, Solution, Hint, Check, Explanation, Summary, Clarify, Not supported; Guide, Flashcards, Answers (flashcard backs), Exam, Key, Plan, Progress | Fixed vocabulary |
| Qualifier | `p<page>` for responses; topic label for study materials (from curriculum labels or PC input only) | **Never** recognized handwriting or notebook names [V rule] |
| Date | `YYYY-MM-DD` + `HHmm` for responses | Sortable; local time |

Length target ≤ 60 characters so the tablet list view does not truncate the type token [U: truncation length to be checked by Agent 1].

## 4. Scalability [P]
- **Year/term rollover:** users can create `AI Bridge/Archive 2026/` themselves and move old AI documents; the bridge never moves them. (A PC "archive suggestion" listing old documents is a future concept.)
- **Many subjects:** subject token uses the PC course label; Study Centre sub-folders are per type, not per subject, to keep depth ≤ 3.
- **Hundreds of responses:** date-first sorting within type; PC companion "recent requests" provides the index; F06 semantic search is the long-term answer [F].

## 5. Watched notebooks and privacy
- Only notebooks in the owner-created allow-list are read [V]. The PC companion shows which notebooks are watched (names visible on the owner's screen only).
- The generated documents never contain notebook names; responses reference **page numbers** only.

## 6. Setup sheet (first-run, paper) [P]
A one-page PDF the owner imports manually: create `AI Bridge`, `AI Control`, optional workspaces; place the reference sheet (prototype 14) as the first page of AI Control by importing it as a separate document and keeping it next to the notebook. (Writing inside an imported PDF is possible on the tablet [V], but UNLOCK AI must be written in the **AI Control notebook** itself.)
