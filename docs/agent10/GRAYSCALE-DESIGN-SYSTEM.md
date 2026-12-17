# Grayscale design system (UX10.1 · section F)

**Owner:** Agent 10 (design specification only) · **Status:** Proposed · **Applies to:** every generated document (response PDFs, study materials, reference sheets) and the PC companion concept.

Evidence labels used throughout Agent 10 documents:
**[V]** verified in repository code or docs · **[P]** proposed design specification · **[S]** shown in a static prototype · **[U]** unverified device behaviour (needs physical check by Agent 1) · **[F]** future concept.

This system is deliberately built on what Agent 2's existing dependency-free renderer can already draw (`src/output/compose/pdf/` on `claude/hopeful-hypatia-airb3y` @ `1046a27`). Where a token needs a renderer change, it is marked **R+** (small change within current approach) or **R++** (needs an approved dependency, for example embedded fonts).

---

## 1. Renderer baseline (what exists) [V]

| Property | Current implementation |
|---|---|
| Page | 447.3 × 596.4 pt (reMarkable 2 screen proportions, 1404 × 1872 px at 226 dpi; 1 pt ≈ 3.14 device px) |
| Colour | Grayscale only (`g`/`G` operators) |
| Fonts | PDF standard fonts, nothing embedded: Helvetica, Helvetica-Bold, Helvetica-Oblique, Courier, Symbol |
| Text encoding | WinAnsi; Greek and maths glyphs through Symbol; unencodable characters become a visible `?` |
| Margins | 34 pt left/right, content top 40 pt below page top, bottom 46 pt |
| Title | Helvetica-Bold 14 pt, 18 pt leading |
| Headings | Bold, kept with following text |
| Paragraph | Helvetica 10.5 pt, 14.5 pt leading |
| Display maths | 11.5 pt, 17 pt leading, indented 20 pt, LaTeX subset linearized (fractions inline, not stacked) |
| Source label | Helvetica-Oblique 8 pt |
| Notice | Helvetica-Oblique 8.5 pt, indented 10 pt |
| Transcript | Courier 9.5 pt, uncertain lines marked `[?]` |
| Plots | Vector line charts, ≤ 4 series, solid / dashed / dotted / dash-dot |
| Footer | "Page i of n – Interim AI response…" Helvetica 7 pt at 0.4 grey |
| Running header | Title at 7.5 pt, 0.4 grey, pages 2+ |
| Limits | 40 pages, 4 MB, no links / forms / scripts / attachments |

**Design consequences.** No embedded fonts, no colour, no stacked fractions today, no interactivity. Every token below works within those constraints unless marked R+/R++.

## 2. Principles of the visual system [P]

1. **Typography and space carry the hierarchy.** Rules and boxes are used only for the three things a student must never miss: the final answer, uncertainty, and protected content notices.
2. **Meaning is never carried by grey level alone.** Every tinted or styled element also has a text label (for example "Answer", "Check this reading").
3. **Black ink for content, grey for furniture.** Headers, footers, page numbers and rules may be grey; questions, answers, maths and labels are always solid black.
4. **No large fills.** E-paper renders large grey areas with dithering and ghosting [U]. Fills are limited to thin bars (≤ 3 pt) and small tags.
5. **One page reads on its own.** Each page repeats subject and document type in the running header so a page found alone is still understandable.

## 3. Grid and page

| Token | Value | Status | Notes |
|---|---|---|---|
| `page.size` | 447.3 × 596.4 pt | [V] | Unchanged |
| `margin.outer` | 36 pt (left and right) | [P] R+ | +2 pt over current 34 pt: keeps text clear of the reMarkable toolbar edge when it is collapsed [U] |
| `margin.top` | 34 pt to running header baseline; content starts 58 pt from top | [P] R+ | |
| `margin.bottom` | 46 pt (content), footer baseline at 22 pt | [V]/[P] | |
| `content.width` | 375.3 pt | [P] | |
| `writing.margin` | Optional 84 pt right column on worksheets, practice exams and flashcards | [P] R+ | Space for handwritten work; on response PDFs off by default (left-handed writers can annotate either side since content is single-column) |
| `indent.step` | 14 pt | [P] | Maths steps, nested lists |
| `indent.math` | 20 pt | [V] | Display maths |
| `baseline.unit` | 4 pt | [P] | All vertical spacing is a multiple of 4 pt where practical |

## 4. Typography [P]

All sizes in pt. Minimum on-page text size is **8 pt** (≈ 25 device px tall cap height region); current 7 pt footer should rise to 8 pt (R+).

| Role | Font | Size / leading | Weight / style | Grey | Use |
|---|---|---|---|---|---|
| `type.docTitle` | Helvetica | 15 / 19 | Bold | 0 | One per document, page 1 |
| `type.docKicker` | Helvetica | 8.5 / 11 | Regular, UPPERCASE, +0.6 pt tracking | 0.35 | Subject · document type, above title ("SMART MATH · DETAILED SOLUTION") |
| `type.h1` | Helvetica | 12 / 16 | Bold | 0 | Section ("Solution", "Answer") |
| `type.h2` | Helvetica | 10.5 / 14 | Bold | 0 | Sub-section ("Step 2 — Divide both sides") |
| `type.body` | Helvetica | 10.5 / 14.5 | Regular | 0 | Paragraphs [V] |
| `type.bodyEmph` | Helvetica | 10.5 / 14.5 | Bold | 0 | Key terms; at most one emphasis per sentence |
| `type.mathDisplay` | Helvetica (Symbol for glyphs) | 12 / 18 | Regular | 0 | Display maths; +0.5 pt over current 11.5 |
| `type.mathInline` | Helvetica | 10.5 | Regular | 0 | Inline expressions |
| `type.label` | Helvetica | 8.5 / 11 | Oblique | 0 | Provenance, figure captions, axis titles |
| `type.tag` | Helvetica | 8 / 10 | Bold, UPPERCASE, +0.4 tracking | 0 | Callout labels ("ANSWER", "HINT 1 OF 3") |
| `type.transcript` | Courier | 9.5 / 13 | Regular | 0 | Recognized handwriting [V] |
| `type.notice` | Helvetica | 9 / 12 | Oblique | 0 | Interim / protected-content notices (+0.5 pt over current 8.5) |
| `type.furniture` | Helvetica | 8 / 10 | Regular | 0.35 | Running header, footer, page numbers |
| `type.axis` | Helvetica | 8 / 10 | Regular | 0 | Tick labels on graphs and diagrams |

**Optional (R+, no dependency):** Times-Italic for single-letter variables in display maths (a PDF standard font, nothing embedded). Improves "x" vs "×" and "l" vs "1" distinction. Agent 2 decides.

**Future (R++):** embedded open font (for example STIX Two / DejaVu, both OFL) and 2-D typeset maths, as Agent 2 already proposed in `PDF-RENDERING.md`. Not assumed by any layout here: every layout degrades to linear maths.

### 4.1 Text rules

- Left-aligned, ragged right. No justification (avoids rivers at narrow widths).
- Line length 60–75 characters at body size (content width 375 pt ≈ 70 characters).
- Sentence case for headings; UPPERCASE only for kickers and tags.
- Numbers: decimal point as written by the student is echoed in the transcript; results use the engine's formatting.
- Never hyphenate inside a maths expression, unit or chemical/biological term.

## 5. Spacing scale [P]

| Token | pt | Use |
|---|---|---|
| `space.1` | 4 | Label to content |
| `space.2` | 8 | Paragraph to paragraph |
| `space.3` | 12 | Before h2; between steps |
| `space.4` | 16 | Before h1 |
| `space.5` | 24 | Between major blocks (question ↔ response) |
| `space.6` | 32 | Before the final answer block |

## 6. Grey palette [P][U]

E-paper reproduces few distinct grey levels in PDFs; the palette is kept to four inks. All values are PDF `g` operands (0 = black, 1 = white).

| Token | Value | Use | Minimum size |
|---|---|---|---|
| `ink.primary` | 0.00 | All content text, maths, answer borders, curves | any |
| `ink.secondary` | 0.35 | Furniture, kickers, grid labels | 8 pt text, 0.75 pt lines |
| `ink.rule` | 0.60 | Hairlines, graph grid, table rules | 0.5 pt lines only, never text |
| `ink.tint` | 0.90 | Tag backgrounds, thin bars, minor grid | Area ≤ 12 pt high; never behind body text paragraphs |

Contrast: `ink.secondary` on white ≈ 6.6:1 under sRGB assumptions; `ink.rule` is non-text. Physical contrast on the tablet is **[U]** and is item R-03 in [ACCESSIBILITY-STANDARDS.md](ACCESSIBILITY-STANDARDS.md).

## 7. Lines, rules and borders [P]

| Token | Spec | Use |
|---|---|---|
| `rule.section` | 0.5 pt, `ink.rule`, full content width | Between question block and response; between major sections (max ~3 per page) |
| `rule.strong` | 1.0 pt, `ink.primary` | Document title underline (page 1 only) |
| `box.answer` | 1.25 pt solid black border, 8 pt inner padding, square corners | Final answer / result only. One per answered part |
| `box.uncertain` | 1.0 pt black, dash [3 2] | Recognition uncertainty, "check this reading" |
| `box.protected` | 1.0 pt black, dash [1 2] (dotted) | Protected-content notice in hint / exam modes |
| `bar.callout` | 3 pt vertical bar, `ink.primary` at left of block, 8 pt gap | Assumptions, notes, "Not verified" warnings |
| `bar.quiet` | 3 pt vertical bar, `ink.rule` | Supporting explanation, curated reference |

Rounded corners are avoided (they need curve ops and add nothing on e-paper).

## 8. Markers and icons [P]

Icons are **text-first glyph markers** drawn with characters every standard font has, or simple vector shapes (R+). No pictograms that need an icon font.

| Marker | Rendering | Paired label (always present) | Meaning |
|---|---|---|---|
| ■ filled square 5 pt | vector | "ANSWER" | Final answer |
| ? in 9 pt bold, in dashed box | text | "CHECK THIS READING" | Uncertain recognition |
| ! in 9 pt bold | text | "NOT VERIFIED" / "ASSUMPTION" | Warning |
| → (Symbol 0xAE) | text | "NEXT" | Suggested next step |
| ○ 1-2-3 numbered circle | text "(1)" fallback | "HINT 1 OF 3" | Hints |
| ✓ / ✗ | ZapfDingbats (R+) or text "OK" / "ERROR" | "CORRECT" / "CHECK STEP" | Work verification |
| ◇ open diamond | vector | "COURSE MATERIAL" | Supplied course material |
| △ open triangle | vector | "AI-GENERATED" | Language-model text |
| ● filled circle | vector | "CALCULATED" | Engine-verified result |
| ▢ open square | vector | "REFERENCE" | Curated reference knowledge |

If a vector marker cannot be drawn, the label alone remains — the label is the meaning; the marker is a scanning aid.

## 9. Provenance tags (F30, chatbot trust) [P]

Every response section carries exactly one provenance tag, set in `type.label` at the top of the section, using the marker and wording below. Wording extends Agent 2's existing `SOURCE_LABELS` [V] without changing them; the short form is used when space is limited.

| Contract `source` [V] | Tag (short) | Tag (long, existing) |
|---|---|---|
| `engine` | ● Calculated and checked | Verified by the calculation engine |
| `course-material` | ◇ From your course material | From your course material |
| `general-knowledge` (LLM) | △ AI explanation — not checked | General knowledge (AI-generated, not verified) |
| `general-knowledge` (Agent 3 curated, `provenance: curated-knowledge`) | ▢ Reference summary | **Proposed new label** (needs a distinguishable field — see handoff A5-3) |

## 10. Document anatomy [P][S]

```
┌───────────────────────────────────────────────┐
│ SMART MATH · DETAILED SOLUTION       Page 1/2 │ ← running header (furniture, all pages)
│                                               │
│ SMART MATH · DETAILED SOLUTION                │ ← kicker (page 1)
│ Solving a linear equation                     │ ← document title (generic, never handwriting)
│ Response to page 3 · 15 Dec 2026, 14:32       │ ← meta line (furniture)
│ ───────────────────────────────────────────── │
│ YOUR QUESTION (AS READ)                       │ ← tag
│   2x + 3 = 11   solve for x                   │ ← transcript (Courier)
│ ───────────────────────────────────────────── │
│ … response sections …                         │
│ ┌ ■ ANSWER ───────────────────────────────┐   │
│ │   x = 4                                 │   │ ← box.answer
│ └─────────────────────────────────────────┘   │
│ → NEXT  Try 3x − 5 = 16 on your own.          │
│                                               │
│ AI-generated · your notebook is unchanged · 1/2 │ ← footer
└───────────────────────────────────────────────┘
```

Rules:
- **Running header** (all pages): `KICKER` left, `Page i of n` right — 8 pt, `ink.secondary`.
- **Title** must never contain notebook names or handwriting [V – Agent 2 rule]. Use a generic description derived from the detected task type ("Solving a linear equation") **only** if the classifier is confident; otherwise "AI response".
- **Meta line**: "Response to page N · date, time" plus "Follow-up to response of 14:32" when applicable. No model names, recognizer names, ledger keys, confidences, token counts.
- **Footer**: `AI-generated · your notebook is unchanged · Page i of n`. Interim wording stays available as page-1 notice (Agent 2 decision).
- **Mock notice** (test builds) stays prominent as a `box.protected` notice at top of page 1 [V].

## 11. Callout catalogue [P][S]

| Callout | Construction | Tag text |
|---|---|---|
| Final answer | `box.answer` + ■ | ANSWER (per part: "ANSWER (b)") |
| Calculated result inside steps | bold maths line, ● tag | — |
| Assumption | `bar.callout` + ! | ASSUMPTION |
| Not verified | `bar.callout` + ! | NOT VERIFIED |
| Uncertain reading | `box.uncertain` + ? | CHECK THIS READING |
| Protected content | `box.protected` | ANSWER HELD BACK / ANSWER KEY IS SEPARATE |
| Hint | indented, numbered tag | HINT 1 OF 3 |
| Supporting explanation | `bar.quiet` | WHY THIS WORKS |
| Next step | → | NEXT |
| Common mistake | `bar.callout` | COMMON MISTAKE |

Maximum two boxed elements per page outside of the answer box, to keep calm density.

## 12. Information density [P]

| Document | Target | Ceiling |
|---|---|---|
| Direct answer | ≤ 1 page | 1 page |
| Detailed explanation | 1–2 pages | 4 pages |
| Study guide | 2–6 pages | 12 pages |
| Practice exam | 1 question block per ⅓ page with writing space | 40-page renderer cap [V] |
| Flashcards | 4 or 6 cards per page | — |

Body text ≤ 34 lines per page; at least 25 % white space per page (excluding margins).

## 13. Tables [P] (R+)

- Header row bold 9.5 pt, rule below 0.75 pt black; body 9.5 / 13 pt; row rules 0.5 pt `ink.rule`; no vertical rules except a single one after a row-label column.
- ≤ 4 columns at portrait width; otherwise transpose or split.
- Table support is not yet in the renderer: degrades to a labelled list ("Mitosis — 2 daughter cells; Meiosis — 4").

## 14. Graphs and diagrams [P] (Agent 3 generates data, Agent 2 draws)

| Token | Spec |
|---|---|
| Plot area | Full content width, height 0.62 × width (≈ 232 pt), aspect never stretched for physics/geometry where equal axes matter (flag `equalAspect`) |
| Axes | 1.0 pt `ink.primary`, arrowheads optional, origin labelled "0" once |
| Major grid | 0.5 pt `ink.rule`, every major tick |
| Minor grid | none by default (e-paper noise); 0.25 pt `ink.tint` only on "graph paper" templates |
| Ticks | 3 pt outward, labels `type.axis`, ≤ 8 labels per axis |
| Axis titles | `type.label` at axis ends: "x", "y", "t (s)", "v (m/s)" — units always in parentheses |
| Series | Up to 4: solid 1.5 pt, dashed [4 2] 1.25 pt, dotted [1 2] 1.5 pt, dash-dot [6 2 1 2] 1.25 pt [V patterns] |
| Direct labels | Each curve labelled at its right end or a clear location ("y = 2x + 1") in addition to the legend (R+) |
| Points of interest | Filled circle 3 pt (intercepts, vertex), open circle 3 pt (excluded / hole), label "(0, 1)" 8 pt next to point with 2 pt white knockout |
| Vectors (physics) | 1.25 pt line + solid triangular head 5 pt; label = symbol + magnitude ("F_N = 19.6 N") |
| Hint-mode graphs | Must omit any point, intercept, label or annotation that equals a protected answer (see §16) |

## 15. Number, unit and notation presentation [P]

- Units separated by a space: `9.8 m/s²` (superscript via Symbol/raised text [V]).
- Multiplication: `×` for numbers, juxtaposition for variables; never `*` in final output (transcript keeps what was written).
- Significant figures: result line shows the rounded value; full value in supporting step when it differs.
- Approximate results use `≈` and are never shown in the answer box without the word "about" in prose.

## 16. Protected-answer presentation rules (hint, tutor, exam modes) [P]

Agent 4 owns reveal policy and its answer guard [V]; these rules make sure the **visual layer never re-leaks** what the policy withheld:

1. No answer box is drawn when the answer is withheld; a `box.protected` notice appears instead ("Answer held back in hint mode. Write *show the full solution* above ANSWER to see it.").
2. Graph annotations, intercept labels, table cells, captions, running headers, document titles and meta lines must be generated from the **already-guarded** sections only.
3. Document title in hint mode is the task type only ("Hint for a linear equation"), never "x = 4".
4. Answer keys are separate documents with their own kicker ("ANSWER KEY"), never appended to the student document.
5. Plots in hint mode show the function(s) but suppress marked solution points unless the hint is about reading the graph and policy allows it.
6. **Shape leaks too.** If the plotted shape itself reveals a protected value (a curve visibly crossing the x-axis on a labelled gridline reveals its roots), the graph is **omitted** in hint mode and replaced by a one-line notice ("Graph held back until the full solution"). Removing labels is not enough. Found while building prototype 03 [S].

## 17. Subject identification [P]

Subject is shown in words in the kicker. A small text glyph prefix may aid scanning on lists (PC dashboard, flashcard decks): `M` Math, `P` Physics, `B` Biology, `G` General, `S` Study Centre. No colour coding.

## 18. Rendering cost guidance (for Agent 7) [P]

- Only vector ops; no raster images in generated PDFs (smaller, crisp at any zoom).
- Dash patterns and hairlines are cheap; avoid tens of thousands of path segments (graph series already ≤ 201 points [V – Agent 3]).
- Same fonts on every page; no per-page resources.
- Diagrams drawn from templates (free-body, Punnett, cycle) rather than free-form generation.
