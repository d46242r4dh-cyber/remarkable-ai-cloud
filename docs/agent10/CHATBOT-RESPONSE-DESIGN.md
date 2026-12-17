# AI chatbot response design (UX10.1 · section G)

**Owner:** Agent 10 (layout specification) · **Status:** Proposed · Production composition and rendering belong to Agent 2 (`src/output/compose/`). These are layout proposals mapped onto Agent 2's existing `ComposedBlock` types (`heading`, `paragraph`, `latex`, `plot`, `source`, `notice`, `transcript`) [V].

## 1. Universal response skeleton [P][S]

Every response follows this order. Sections that do not apply are omitted, never left empty.

| # | Zone | Content | Existing block [V] / needed |
|---|---|---|---|
| 1 | Header | Kicker (subject · response type), title (generic), meta line | `title` today; kicker + meta = R+ |
| 2 | Notices | Interim / mock notices (page 1 only, one line each) | `notice` |
| 3 | Your question (as read) | Transcript, uncertain parts marked | `transcript` |
| 4 | Lead | One-sentence direct answer **if the mode allows it** | `paragraph` (role `final-answer` proposal) |
| 5 | Body | Explanation / steps / diagrams, each section with one provenance tag | `heading` + `source` + `paragraph`/`latex`/`plot` |
| 6 | Assumptions | Any assumption the answer depends on | `notice` today; callout R+ |
| 7 | Answer box | Final answer(s), one per part | needs role (A5 proposal) |
| 8 | Check | Verification or "not verified" statement | `source` engine / notice |
| 9 | Next | One suggested next step, phrased as something to write | `paragraph` |
| 10 | Footer | AI-generated · notebook unchanged · page i of n | renderer |

**Rule of three seconds:** the answer (zone 4 or 7) must be findable without reading zones 5–6.

## 2. Distinguishing the kinds of content

| Content kind | Visual treatment | Words |
|---|---|---|
| Recognized user question | Courier 9.5 pt, indented 12 pt under tag "YOUR QUESTION (AS READ)" | Never paraphrased; uncertain spans boxed (dashed) |
| AI response body | Helvetica 10.5 pt | — |
| Important assumptions | 3 pt black bar + "! ASSUMPTION" tag | "Assuming g = 9.81 m/s²." |
| Supporting explanation | 3 pt grey bar + "WHY THIS WORKS" | Optional; collapsed into body in concise style |
| Calculated results | Bold maths line; section tag "● Calculated and checked" | Engine wins over LLM; disagreements shown [V] |
| Curated educational content | "▢ Reference summary" tag | Requires distinguishable provenance (proposal) |
| Course material | "◇ From your course material" + short source name the user gave (never a file path) | F30 |
| AI-generated content | "△ AI explanation — not checked" | Existing label wording kept in long form [V] |
| Uncertainty | Dashed box + "? CHECK THIS READING" or "NOT VERIFIED" bar | Specific location ("line 2") |
| Suggested next steps | "→ NEXT" + one sentence | Always a paper action |

## 3. Layouts by response type

### 3.1 Direct answer (concise style) — prototype 01
Header → question → **lead sentence** → answer box (if numeric/short) → 2–4 line explanation → NEXT. Target: under ½ page.
Held-back notice when concise style dropped sections: "Short answer shown. For a full explanation, write *explain fully* above a new ANSWER." (Agent 2 already shows an equivalent notice [V]; the proposal replaces "Ask for…" with a concrete paper action.)

### 3.2 Detailed explanation
Question → lead → h1 "Explanation" with numbered h2 sub-sections (≤ 5) → worked example (if useful) → answer box → "Key points" list (≤ 4 bullets) → NEXT. Target 1–2 pages.

### 3.3 Follow-up response
Meta line "Follow-up · continues 14:32". A **one-line recap** ("Earlier: solving x² − 5x + 6 = 0") in `type.label`. Then the response for the new question only. No full repeat of the earlier response.

### 3.4 Summary (F02)
Kicker "AI CHAT · SUMMARY"; meta "Summary of page 3–5" (page numbers, never the notebook name). Sections: "In one sentence" → "Main points" (numbered, ≤ 7) → "Terms to know" (term — definition) → "Questions to check yourself" (no answers unless requested). Every point tagged by source: "◇ from your notes" vs "△ AI addition". Agent 4 guide formats map here.

### 3.5 Multi-part question
h1 per part mirroring the student's labels exactly ("Part (a)"); an answer box per part labelled "ANSWER (a)". If one part is unreadable, the others are still answered only if Agent 2 policy allows; the unreadable part shows the uncertainty callout in place.

### 3.6 Clarification request — see [RECOGNITION-CLARIFICATION-UX.md](RECOGNITION-CLARIFICATION-UX.md), prototype 15.

### 3.7 Unsupported request
Kicker "AI RESPONSE · NOT SUPPORTED YET". Body: "What you asked" (as read) → "Why I can't answer this yet" (one sentence from the solver's reason, plain language) → "What I can do instead" (closest supported capability) → optional △ general explanation **only** if Agent 2/3 policy allows. No answer box. Refusals (medical, lab protocols) use a firm, kind sentence with no alternative that bypasses the refusal.

### 3.8 Uncertain recognition but answered
Answered as normal, with the uncertain word shown "(uncertain)" in the transcript and a one-line notice directly under the transcript: "One word was hard to read: 'osmosis?' — if that's wrong, rewrite it and write ANSWER again."

### 3.9 AI-generated explanation without verification
Whole-body tag "△ AI explanation — not checked" and the closing notice (existing [V]): "This answer was generated by a local AI model and has not been checked by a calculation engine." Proposal: shorten to "Generated by the local AI and not checked by the calculator. Check important results." to fit one line.

## 4. What users never see [P]

Model names, recognizer names, confidences as numbers, ledger/request keys, token counts, file paths, notebook names or identifiers, internal state names (`delivery-unknown`), stack traces. These belong to the PC companion's diagnostics view at most.

**Exception:** the MOCK recognition notice in test builds stays [V] — it protects against mistaking synthetic output for real.

## 5. Document titles (tablet library) [P]

Titles must never contain handwriting or notebook names [V]. Format, sortable and scannable in the tablet's list view:

```
AI · <Subject> · <Type> · p<page> · <YYYY-MM-DD HHmm>
AI · Math · Solution · p3 · 2026-12-15 1432
AI · Math · Hint · p3 · 2026-12-15 1440
AI · Chat · Answer · p1 · 2026-12-15 0915
AI · Check your question · p2 · 2026-12-15 0917
```

Agent 2's current format is `AI response · p<n> · <date> <time>` [V]; this proposal adds subject and type tokens (handoff A2-2). Type tokens are fixed vocabulary: Answer, Solution, Hint, Check, Explanation, Summary, Clarify, Not supported.

## 6. Length and pagination [P]
- Keep h2 with ≥ 2 lines of following content [V partly: headings kept with next block].
- Never split an answer box, a table row, or a single maths step across pages.
- Graph + caption stay together; if a graph does not fit, start a new page.
- Truncation notice (existing at 40 pages [V]) also states what to do: "This response was shortened. Ask about one part at a time."
