# Tablet information architecture (UX10.3 · section C)

Status: **proposed**. Extends [INFORMATION-ARCHITECTURE.md](INFORMATION-ARCHITECTURE.md) (UX10.1, unchanged) to the whole
product. Evidence tags: **[V]** verified in another agent's code or tests, **[Ph]** physically verified, **[S]** synthetic only,
**[P]** proposed, **[U]** unknown / pending physical verification, **[F]** future research.

## 0. What the tablet can and cannot do today
| Fact | Status | Consequence for the design |
|---|---|---|
| The bridge reads notebooks by export over USB; only allow-listed notebooks | [V] Agent 1 E2 one synthetic page [Ph] | Areas are **notebooks the user owns**, not app screens |
| The bridge delivers **one new PDF per response** (interim delivery) | [V] design, B3 upload not yet physically verified [U] | Every AI output is a separate document; nothing is ever inserted into a notebook |
| No native menus, buttons, overlays, notifications or live status on the tablet | [V] | All tablet-side "navigation" is **folders, titles and page numbers**. No document pretends to be an app screen |
| Upload into a chosen sub-folder | [U] (Agent 1) | Two layouts: §2 (folders) and §2.3 (one folder, title-sorted) |
| Generated documents are never renamed, moved, replaced or deleted by the bridge; originals are never modified | [V] spec §8 | A "new version" is a new document; no status page can be updated in place |
| Native inline answers in the notebook (F15) | [F] | §6 describes the future model separately so nothing in today's design depends on it |

## 1. Areas of the product on the tablet

| Area | What the user sees on the tablet | Made by | Where | Today |
|---|---|---|---|---|
| **AI Chat** | Optional notebook "AI Chat"; responses `AI · Chat · …` | user / bridge | `AI Bridge/` and `AI Responses/` | [P] (Agent 2 renders [V]) |
| **Smart Maths** | Optional notebook "Smart Maths"; responses `AI · Math · <Type> …` | user / bridge | same | [P] engine [V] Agent 3 |
| **Smart Physics** | Optional notebook "Smart Physics"; responses `AI · Physics · …` | user / bridge | same | [P] engine [V] Agent 3 |
| **Smart Biology** | Optional notebook "Smart Biology"; responses `AI · Biology · …` | user / bridge | same | [P] curated reference [V] Agent 3 |
| **AI Study Centre** | Folder of saved materials: guides, flashcards (question and answer documents), practice exams, marking guides, revision plans, learning reports | bridge, only when the owner saves or asks for one | `AI Study Centre/<type>/` | [P] content [V] Agent 4 |
| **AI Control** | Notebook the user creates; the only place `UNLOCK AI` is honoured; reference sheet kept next to it | user | `AI Bridge/` | [V] Agent 2 identity check |
| **Templates** | Writing templates (T01–T12) | bridge on request | `AI Templates/` | [S] |
| **Annotated copies** | A separate copy of one page with generated marks around the original | bridge, only if authorized later | `AI Annotated/` | [P] background import **not authorized** |

The Smart notebooks are **conveniences, not requirements**: `ANSWER` works in any allow-listed notebook, and subject is chosen
by the PC course label or by the question, never by the notebook name (UX10.1 IA §3).

## 2. Folder layout (if sub-folder upload is verified) [P][U]
```
My files
├── … your folders and notebooks (never touched)
└── AI Bridge/                       you create once (setup step 5)
    ├── AI Control                   notebook · you create · the only place UNLOCK AI counts
    ├── AI Control reference         document · imported once · how commands work
    ├── AI Chat · Smart Maths · Smart Physics · Smart Biology     optional notebooks you create
    ├── AI Responses/                one document per answer, clarification or notice
    ├── AI Study Centre/
    │   ├── Guides/    Flashcards/    Practice exams/    Marking guides/
    │   └── Plans/     Reports/
    ├── AI Templates/
    └── AI Annotated/                proposed only; empty until annotated copies are authorized
```
Depth ≤ 3. Marking guides sit in their own folder so that opening an exam never shows its guide in the same list.

### 2.1 Fallback (one folder) [P]
Everything goes into `AI Responses/` and the title carries the grouping; titles sort by family, then subject, then type.
See §4 examples. The marking-guide type token (`Marking guide`) sorts away from `Exam`.

## 3. How an original is told apart from a generated document (six cues, at least four on every page)
| Cue | Original notebook | Generated document |
|---|---|---|
| 1 Title | your title | starts with `AI ·`, `Study ·`, `Template ·` or `Annotated copy ·` |
| 2 Folder | yours | inside `AI Bridge/` |
| 3 Document type | native notebook | PDF (tablet shows it as a document) |
| 4 Page top | your writing | kicker line in capitals (for example `SMART MATHS · STEP BY STEP`) and "Page i of n" |
| 5 Page bottom | — | footer "AI-generated · your notebook is unchanged" (responses) or "Study material · generated …" |
| 6 Letterforms | handwriting | typeset only; handwriting is never imitated (simulated handwriting appears only in Agent 10 prototypes to show the user's page) |

An annotated copy adds a seventh: a full-width band at the top "ANNOTATED COPY · original page unchanged" (ANNOTATED-COPY-SPEC).

## 4. Naming conventions (examples) [P]
Full rules and the technical reference are in DOCUMENT-IDENTITY.md (section Q). Titles ≤ 60 characters before the reference.

| Document | Example title |
|---|---|
| Chat answer | `AI · Chat · Answer · p2 · 2026-12-15 0910` |
| Maths step-by-step | `AI · Math · Steps · p3 · 2026-12-15 1432` |
| Maths hint | `AI · Math · Hint · p3 · 2026-12-15 1440` |
| Check my work | `AI · Math · Check · p5 · 2026-12-15 1502` |
| Physics worked solution | `AI · Physics · Solution · p1 · 2026-12-15 1010` |
| Biology explanation | `AI · Biology · Explanation · p4 · 2026-12-15 1120` |
| Clarification | `AI · Math · Clarify · p3 · 2026-12-15 1605` |
| Notice | `AI · Notice · Not answered · p3 · 2026-12-15 1606` |
| Study guide | `Study · Biology · Guide · Cell transport · 2026-12-15` |
| Flashcards (two documents) | `Study · Biology · Cards · Cell transport · 2026-12-15` and `… · Card answers · …` |
| Practice exam / marking guide | `Study · Physics · Exam · Kinematics · 2026-12-15` / `Study · Physics · Marking guide · Kinematics · 2026-12-15` |
| Revision plan / learning report | `Study · Plan · Week of 2026-12-14` / `Study · Report · 2026-12-15` |
| Template | `Template · Maths working · right column` |
| Annotated copy (proposed) | `Annotated copy · p3 · 2026-12-15 1432` |

Qualifiers never contain recognized handwriting or notebook names [V rule]; topics come from course labels or PC input.
Owner decision **OD-C1**: the product area is called "Smart Maths" in the brief while existing title tokens say `Math`
(WORDING-SYSTEM §2). Agent 10 recommends keeping `Math` in titles (shorter, already implemented wording) and "Smart Maths" as
the notebook name; either choice is purely wording.

## 5. Inside a generated document (navigation without links)
- Running header: kicker left, "Page i of n" right. Footer: what the document is and that the original is unchanged.
- Documents over 3 pages start with **Contents** (numbered sections with page numbers). Cross-references: "see 3, page 2".
- Study materials that come in pairs say so on page 1 of each: "The answers are in a separate document: …" with its title.
- A response quotes "YOUR QUESTION (AS READ)" and names the source page ("Response to page 3"), never the notebook name.
- Clarifications and notices carry the same page reference so the user can find the question they belong to.

## 6. PDF-based today vs native in the future
| Aspect | Today: PDF documents [P on top of V] | Future native assistance (F15) [F] |
|---|---|---|
| Where the answer appears | New document in `AI Responses/` | Next to the question, in the notebook, as a distinct layer |
| How the user returns | Open the notebook again | Same page |
| Status | None on tablet; PC shows it | Could be inline, if the platform allowed it |
| Risk | Many documents; mitigated by titles and folders | Mixing generated and original content; would need an approved visual identity (ANNOTATED-COPY-SPEC §1 rules carried over) |
| Dependency | B3 upload (Agent 1) | Platform capability not known to exist; research only |
No UX10.3 document requires native capabilities. Any future native design must keep cues 4–6 of §3 and never alter ink.

## 7. Scaling
Hundreds of responses: date-sorted titles, PC Activity list as index, search (ADVANCED-FEATURES-UX10.3, proposed).
Term rollover: the user moves documents into their own `Archive` folder; the bridge never moves them.

## 8. Prototype
`prototypes/agent10/tablet/G01-library-guide.svg`: a one-page reference document that explains the folders and the six cues
(the page a user would import once during setup).
