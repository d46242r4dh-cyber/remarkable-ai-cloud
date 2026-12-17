# Smart Biology experience (UX10.1 · section J)

**Owner:** Agent 10 (presentation) · **Status:** Proposed. Curated knowledge, processes, comparisons, misconceptions and Punnett crosses are owned by Agent 3 (`src/subjects/biology/`) [V]; course material awareness by Agent 4 (F30). Prototypes 06 and 07.

## 1. Content-kind separation [P]

Agent 3 keeps three kinds of biology content apart [V]. The design makes that separation visible:

| Kind | Tag | Notes |
|---|---|---|
| Curated reference (written for the project, teacher review pending) | ▢ Reference summary | Needs distinguishable provenance field (handoff A5-3) |
| Deterministic calculation (Punnett ratios) | ● Calculated and checked | |
| Course material (owner-supplied) | ◇ From your course material | Labelled "unverified" until owner verifies [V Agent 4 rule] |
| LLM explanation (future, Agent 2) | △ AI explanation — not checked | |

## 2. Layouts by question type [P]

| Question type | Layout |
|---|---|
| **Definition** | Term in bold as h1 → one-sentence definition → "In more detail" (≤ 4 lines) → "Example" → "Don't confuse with" (related term) |
| **Process explanation** | Numbered stage list (≤ 8), each stage: bold name + one line; then optional flow diagram; "Why it matters" closing line |
| **Structure–function** | Two-column table: Structure · Function (≤ 8 rows) |
| **Genetics** | Cross notation as display line "Bb × Bb"; gametes listed; Punnett grid; ratios as both "3 : 1" and "75 % : 25 %"; genotype and phenotype named separately |
| **Cell diagrams** | Labelled diagram from curated structure data: outline shapes only, leader lines 0.5 pt ending in a 1.5 pt dot, labels in a column on one side, numbered if > 8 labels with a key below |
| **Biological systems** | Flow of a substance (blood flow, digestion) as boxes and arrows top-to-bottom |
| **Comparison** | Table: Feature · A · B (≤ 4 columns) + "Similarities" list; for > 6 rows, split into two tables by theme |
| **Terminology** | Glossary list: term — definition — (word origin if curated) |
| **Misconception correction** | Agent 3's five report parts [V] laid out as: "What you wrote" (as read) → "The common idea" → "What's actually true" → "Why" → "Check yourself" question. COMMON MISTAKE callout. Never says "correct" for statements the engine could not match ("not verified" [V]) |
| **Exam-style explanation** | "Model answer structure": point → evidence → explanation, with mark-like bullets; marks not invented (no official mark scheme claimed) |

## 3. Diagram formats — feasibility split

| Format | Today (renderer [V]) | With R+ primitives (no dependency) | Future [F] |
|---|---|---|---|
| Process sequence | Numbered text list | Boxes + arrows flow, cycle diagrams (prototype 07) | Rich curated SVG library |
| Punnett square | Text grid (monospace) | Ruled grid, bold gametes (prototype 07) | — |
| Comparison table | Labelled list | Ruled table | — |
| Concept map | Indented outline | Boxes + labelled connectors, ≤ 9 nodes, layered layout | Auto-layout of larger maps |
| Labelled cell diagram | Not possible (no shapes) | Simplified outline + leader lines from template | Detailed illustrations (curated SVG paths) |
| Structured summary | Yes (headings + lists) | — | — |

Template rule: diagrams come from **fixed templates filled with data** (Agent 3 diagram data), never free-form generated geometry, to keep rendering cheap (Agent 7) and correct.

## 4. Terminology and readability
- Scientific terms in bold on first use only.
- Latin/Greek names not italicised unless species names (italic via Helvetica-Oblique).
- Long compound terms never hyphenated across lines.
- Reading level: definitions first in plain words, then the technical phrasing.

## 5. Biology 12 / curriculum labelling
"Biology 12" appears only as the **user's own course name** when owner-supplied curriculum is loaded. No official curriculum alignment is claimed (Agent 4 synthetic curricula are labelled `synthetic-example` [V]).
