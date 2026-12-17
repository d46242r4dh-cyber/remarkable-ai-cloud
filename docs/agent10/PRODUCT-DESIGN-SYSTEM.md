# reMarkable AI Bridge · product design system (UX10.3 · section A)

Status: **proposed** consolidated design system. It unifies the UX10.1 grayscale design system, UX10.2 wording, subject
geometry and PC pages into one reference. Earlier documents stay as history. Where they differ, this document and its tokens
(`design/agent10/design-tokens-v2.json`, which extends the unchanged `design-tokens.json`) take precedence.
Tags: **[T]** tablet document (PDF on e-paper), **[PC]** PC companion, **[both]**.

## 0. Character
Clean, quiet, academic. Black text on white paper, grey only for secondary information, no colour, no illustrations for
decoration, no badges, streaks, points, trophies, confetti or progress games. Trust signals are **words** that say exactly what
was checked; nothing looks more certain than the evidence.

## 1. Surfaces and their limits

| | Tablet document [T] | PC companion [PC] |
|---|---|---|
| What it is | A new PDF made by the bridge, opened in the tablet's ordinary document viewer | A local static-design desktop window (prototype only) |
| Interaction | Read, page, write on it with the pen. No buttons, links, menus, overlays or live state | Real controls (in a future implementation); in prototypes every control is labelled non-functional |
| Status | Frozen at creation time; must say when it was made | Live (future); always shows the time of the last update |
| Authority | Never authoritative for locks or permissions | Authoritative for locks, exam restrictions, deletion and retries |
| Colour | Grayscale e-paper: 4 inks | Grayscale in prototypes; a production colour palette would still never carry meaning alone |

## 2. Page geometry [T]
- Page 447.3 × 596.4 pt (reMarkable 2, 1404 × 1872 px at 226 dpi). Outer margin **36 pt** (renderer today 34 pt; acceptable).
- Content width 375.3 pt. A writing column of 84 pt may be reserved on worksheets (right side by default; left for left-handed setting).
- Header band: running header baseline 34 pt from top; footer baseline 22 pt from bottom.
- Toolbar safety: nothing essential within 36 pt of either long edge (the device toolbar can cover it; physical check R-08/R-24).
- Baseline unit 4 pt; spacing scale 4 / 8 / 12 / 16 / 24 / 32 pt.

## 3. Typography

### 3.1 Tablet [T] (standard PDF fonts only: Helvetica family, Courier, Symbol)
| Role | Font | Size / leading | Ink |
|---|---|---|---|
| Document title | Helvetica-Bold | 15 / 19 | primary |
| Kicker (subject · type) | Helvetica, uppercase, tracking 0.6 | 8.5 / 11 | secondary |
| Meta line (what, when, source page) | Helvetica | 8.5 / 11 | secondary |
| Section heading h1 / h2 | Helvetica-Bold | 12 / 16, 10.5 / 14 | primary |
| Body | Helvetica | 10.5 / 14.5 | primary |
| Display maths | Helvetica + Symbol (2-D layout) | 12 / 18 | primary |
| Evidence label | Helvetica-Oblique | 8.5 / 11 | secondary |
| Notice | Helvetica-Oblique | 9 / 12 | primary |
| Transcript (what was read) | Courier | 9.5 / 13 | primary |
| Tags inside boxes | Helvetica-Bold, uppercase, tracking 0.4 | 8 / 10 | primary |
| Furniture (running header, footer) | Helvetica | **8 minimum** (renderer today 7–7.5, F-R7) | secondary |

Rules: minimum 8 pt for anything a user must read; no text in the 0.60 or 0.90 inks; bold for structure, not emphasis in
sentences; no all-caps sentences; line length ≤ 75 characters of body text.

### 3.2 PC [PC]
Helvetica/Arial stack; body 15 px, small 13 px (minimum), h1 24, h2 18, line height 1.5; Courier for transcripts and readings.
Text inks #000000 and #595959 only (#595959 on white ≈ 7 : 1).

## 4. Grayscale and contrast [both]
| Ink | Hex | Use | Never for |
|---|---|---|---|
| 0.00 primary | #000000 | text, answer boxes, arrows, curves | — |
| 0.35 secondary | #595959 | secondary text, generated-annotation frames, construction lines | the only cue for a state |
| 0.60 rule | #999999 | rules, grid, axes ticks, hatching | any text |
| 0.90 tint | #e6e6e6 | panels, header shading, surfaces | any text, any thin line |
Contrast is computed only for text on white: primary 21 : 1, secondary ≈ 7 : 1. E-paper behaviour (dithering, ghosting) is
**unverified** until the physical checks R-03, R-14 (no claim of compliance with any standard).

## 5. Lines, boxes and dash language [both]
Each dash pattern has one meaning; patterns are never reused for a different purpose.

| Element | Spec | Meaning |
|---|---|---|
| Answer box | 1.25 pt solid black; tag "FINAL ANSWER" (never the single word "ANSWER": correction C-28, ACTIVATION-SECURITY-UX §5) | The final result. Only for results the evidence permits (§7) |
| Uncertain | 1.0 pt dash [3 2] | Something was **read** uncertainly (recognition) |
| Protected notice | 1.0 pt dash [1 2] | Something is **held back** on purpose (tutoring/exam) |
| Generated annotation | 1.0 pt dash [6 2], ink 0.35, tag "GENERATED" | Content added by the bridge on an annotated copy |
| Construction | 0.75 pt dash [5 3], ink 0.35 | Components, helper lines in diagrams |
| Callout bar | 3 pt bar left of a block | Important notice; ink 0 = act, ink 0.60 = background info |
| Section rule | 0.5 pt, ink 0.60 | Structure only |

## 6. Mathematical notation [T]
- 2-D layout by Agent 2's `mathLayout.ts` (fractions, roots, scripts, limits, integrals, sums, matrices ≤ 64 cells, cases, aligned).
- Minus is U+2212 with operator spacing in prose and maths; × for multiplication; · only for units (kg·m/s).
- Units upright, separated by a thin space (9.81 m/s²); degrees attach (30°).
- Exact before approximate: "x = √2 ≈ 1.41". "≈" is mandatory for any rounded value; never "=".
- Long expressions break before a relation or operator; aligned blocks are never split across pages.
- Recognised input appears as typeset maths, not raw `x^2` (F-R3); the Courier transcript is reserved for words.
- Subscripts are real subscripts (F_N → F with lowered N), never underscores; until the renderer draws subscripts reliably
  (Agent 9 R9-G02) the text alternative is the spelled name in the transcript ("F N (normal force)").

## 7. Evidence labels and verification language [both]
- The nine evidence labels of Agent 2 `evidence.ts` are used verbatim (ADVANCED-MATH-DESIGN §1); markers ● ○ △ ▢ ◇ are
  optional redundancy on the PC and **not** used on the tablet until glyphs are physically verified.
- Label once per run of sections with the same evidence; repeat after a page break (F-R4).
- An answer box is allowed for: verified, verified-approximate, calculated-not-verified (box says "not verified"), AI general
  knowledge (box says "not checked"), undefined (words only). Never for failed checks, no-result, curated reference or hints.
- Forbidden: "correct", "guaranteed", "100 %", "teacher-approved", "curriculum-aligned", a check glyph alone, "verified" next to
  AI-generated, numerical agreement presented as exact verification (validator M-9).

## 8. Uncertainty indicators [both]
| What is uncertain | Tablet | PC |
|---|---|---|
| A character or symbol read | dashed [3 2] box around the reading + "[?]" in the transcript + plain sentence | highlighted reading with alternatives listed as words |
| Grouping (fraction extent, exponent reach) | both groupings typeset as numbered alternatives | same, side by side |
| A value used in a result | result withheld until confirmed ("Did you mean …? Write the number above a new ANSWER") | review panel; no result until chosen |
| An approximation | "≈" + "(rounded to 3 significant figures)" | same |
| The system's own state | stricter state shown + "(not confirmed)" | stricter state + reason + action |

## 9. Status messages [both]
Pattern: **what happened → what was not done → what you can do** (WORDING-SYSTEM §1). Single status vocabulary
(WORDING-SYSTEM §3). Every state has a word; a marker is never alone.

| State class | PC word | PC marker | Tablet |
|---|---|---|---|
| Blocked (locked, exam) | Locked | ■ | not shown (no live state) except in the AI Control reference sheet |
| Error | Not done | ✕ | a response document only if something useful can be said ("Not answered: …") |
| Attention | Needs your attention | ▲ | — |
| Waiting | Waiting | ○ | — |
| Working | Working | ◐ | — |
| Done | Done | ● | the document itself |
| Empty | Nothing here yet | — | — |

## 10. State catalogue [both]
| State | Tablet behaviour | PC behaviour | Example wording |
|---|---|---|---|
| Empty | No document is created | Empty panel with one sentence + one next step | "No responses yet. Write ANSWER under a question in a notebook the AI may read." |
| Loading / processing | Nothing appears until a complete document exists (no partial PDFs) | "Working: reading page 4 (step 1 of 3)"; time shown as clock time of start, no countdown promises | "Working on page 4 since 14:32." |
| Waiting (queued / resources) | — | "Waiting: …" with the reason and what will happen next | "Waiting for free memory. Nothing has been sent." |
| Error | Optional "Not answered" document only when the user needs to act on paper | Reason + what was not done + one action | "Not answered: the page could not be read. Nothing was sent to the tablet." |
| Recovery | — | Explicit owner action; never automatic retry after resource failure or ambiguous delivery | "Send again? This could create a duplicate if the first copy arrived." |
| Locked / unknown | — | Locked wording; unknown is shown as locked "(status could not be confirmed)" | WORDING-SYSTEM §2.2 |
| Partial success | Document says what is missing | Lists done and not-done parts | "2 of 3 parts answered; part (c) is not supported yet." |

## 11. Diagram conventions [T]
Common rules in SMART-PHYSICS-ADVANCED-DESIGN §1 (arrow 1.25 pt, head 6 pt, labels 9 pt at tips, scale stated, construction
dashed, acceleration grey thick, hatching for fixed surfaces). Every figure: numbered title, caption that states scale or "not
to scale", assumptions next to it, and a "Described in words" text alternative for structure diagrams.

## 12. Navigation conventions
- **Tablet [T]:** navigation is by document title, folder and page number only. Every page shows "Page i of n" (running header
  right) and the footer reminder "Interim AI response; your original notes are unchanged." Long documents start with a short
  "Contents" list of numbered sections; cross references are by section number and page ("see 3, page 2"), never links.
- **PC [PC]:** left navigation list (220 px) of the 12 areas, in this order: Overview, Device, Notebooks, Review, Activity,
  Delivery, Security, Study, Materials, Privacy, Resources, Help & diagnostics. Narrow windows (< 720 px): the list becomes a
  top list; content single column. The current area is marked by bold text **and** a 3 px bar (never colour alone).

## 13. Generated annotation styles [T]
On annotated copies only (ANNOTATED-COPY-SPEC): generated content in ink 0.35, Helvetica 9–10.5 pt, inside 1.0 pt dash [6 2]
frames tagged "GENERATED"; leader lines 0.5 pt ink 0.35 ending in a 1.4 pt dot; original page content never covered, recoloured
or redrawn. In ordinary response documents there is no generated-annotation style: the whole document is generated and says so.

## 14. Accessibility requirements [both]
1. Minimum sizes: 8 pt [T], 13 px [PC]; body 10.5 pt / 15 px.
2. Text only in the two darkest inks.
3. No information by colour, shade, texture or glyph alone: every marker has a word.
4. Every figure has a title; structure diagrams have a "Described in words" paragraph; graphs state values in text.
5. Plain language, sentences ≤ 20 words, second person, consistent words (glossary).
6. Left-handed layout option for writing columns and template side columns.
7. PC: keyboard order follows reading order; visible 2 px focus outline; controls ≥ 36 px tall; every control has a text label.
8. Claims: these are design requirements; no compliance with any accessibility standard is claimed without testing.

## 15. Tablet vs PC requirement summary
| Requirement | Tablet | PC |
|---|---|---|
| Show lock state | No (paper is not live) | Always, top of every page |
| Show time | Creation time in meta line | Last update time per panel |
| Actions | Written commands only (ANSWER, LOCK AI, UNLOCK AI in AI Control) | Buttons (future), always with confirmation for destructive actions |
| Errors | Only when the user must act on paper | Always, with reason and action |
| Identifiers | None in page body; title reference only if required (DOCUMENT-IDENTITY) | Reference visible in a details row for support |
| Command words in generated text | Never as a standalone line in uppercase (ACTIVATION-SECURITY-UX §5) | May appear quoted in instructions |
