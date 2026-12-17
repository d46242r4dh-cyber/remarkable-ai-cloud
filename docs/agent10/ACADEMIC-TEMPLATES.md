# Academic template collection (UX10.2 · section G)

**Owner:** Agent 10 (static template designs) · **Status:** Static prototypes [S] and design specification [P]. **No uploads, no tablet contact, no PDFs.** Evidence labels as in [GRAYSCALE-DESIGN-SYSTEM.md](GRAYSCALE-DESIGN-SYSTEM.md).

## 1. Purpose and status

These templates give the owner well-structured pages to write on for everyday schoolwork: maths working, physics problems, biology notes, labs, revision and planning. They complement F07 (AI-generated templates).

| Question | Answer |
|---|---|
| What are they? | Ordinary PDF documents with faint printed structure. The owner writes on them as on any imported PDF [V: manual import and annotation verified, SPECIFICATION §7] |
| Are they native reMarkable templates? | **No.** Installing native templates is not officially supported (Agent 11 research E28); the SSH route is unauthorized. It stays out of scope unless an officially supported route is verified and approved [U] |
| How would they be delivered? | As new documents through the same consent-gated upload path as responses, **only after** Agent 1 verifies upload (B3) [U]. Until then, the owner could import a PDF manually |
| Who renders them? | Agent 2's writer (Agent 11's `toPdfContent()` already emits plain content-stream operators). Agent 10 provides the visual specification only |
| Where do they go? | `AI Bridge/AI Templates/` (folder placement unverified [U]); otherwise the flat-folder title pattern below |

## 2. Rules for every template

1. **No printed command words.** Never print ANSWER, LOCK AI or UNLOCK AI, and avoid the words Agent 11's T-1 check refuses (answer, lock, unlock, AI, hint, solve, explain, ignore, instruction, exam mode). A printed word could be read as the owner's handwritten command. Result boxes say **"Result"**; exam pages say **"response"** or **"working"**. All 13 prototypes were checked: 0 command words. **UX10.2 refresh:** Agent 11's v3 rule (`assessPrintedText` at `2f8deef`) also refuses inflections ("solving") and the words Prompt, Locked, Command, Trigger, "Ans.", "Q&A" and "A:". T02's title "Physics problem solving" was renamed **"Physics problems"**, matching Agent 11's fix T3-1. `validate.mjs` rule M-8 now checks every template page against this list.
2. **Faint structure, black labels.** Writing lines 0.5 pt grey 0.6 (`#999999`); minor grid 0.4 pt grey 0.9 (`#e6e6e6`); major grid 0.5 pt grey 0.6; frames 0.75 pt black; result frames 1.25 pt black (matches the answer box language). Dashed frames (`3 2`) mean "free drawing area"; dashed `4 2` means a cut guide.
3. **Text ≥ 8 pt.** Zone labels: 8 pt bold uppercase black. Field prompts: 8–8.5 pt grey 0.35.
4. **Ruling 7 mm (19.8 pt)** by default; 9 mm option for larger handwriting. **Dot grid 5 mm** (dot radius 0.6 pt, grey 0.6) as the alternative to lines for maths.
5. **Same page furniture as responses:** kicker `TEMPLATE · <NAME>` (8.5 pt, grey 0.35) + `Page i of n` on the right; title 15 pt bold; field line (Name / Date / Topic); 1 pt black rule; footer `Template · ordinary PDF document · Page i of n` (8 pt grey 0.35). **No template ids or hashes visible** (see §5).
6. **Handedness.** Side columns (reasons, labels, marks) default to the right; a mirrored variant puts them on the left (T01b shows this). This is a PC setting, the same one as the worksheet writing column.
7. **One page per kind** in the prototypes; a delivered template may repeat the page (≤ 20 pages, Agent 11's bound), because users cannot add template pages from the tablet's menu to a PDF.
8. **Content-free.** Templates contain no generated academic content. Personalised templates (questions or formulas filled in) are a later stage and must follow the provenance rules (formulas only from engine-verified or course-material sources).

## 3. Naming

`Template · <Name> · <variant>`, ≤ 60 ASCII-safe characters (Agent 11 limit; the middle dot is WinAnsi). Examples: `Template · Maths working · dot grid`, `Template · Maths working · left-handed`, `Template · Lab report`.

## 4. Template specifications

All pages 447.3 × 596.4 pt, margins 36 pt, writing area from y = 86 to y = 550 pt (1 mm = 2.835 pt).

| ID | Template | Zones | Ruling / grid | Handedness | Intended use |
|---|---|---|---|---|---|
| T01 | Maths working | Step number column 22 pt · working area · reason column 84 pt | Dot grid 5 mm in working area; 7 mm lines in reason column | Reason column right (T01b: left) | Algebra, calculus, any multi-step maths |
| T01b | Maths working, left-handed | Mirror of T01 | Same | Reason column left, numbers right | Left-handed writers |
| T02 | Physics problem | Given table (Quantity · Symbol · Value · Unit) · Find · Diagram (dashed) · Formula and rearrangement · Substitution (with units) · Result with unit (1.25 pt frame) + significant figures + units check · What it means | 7 mm lines inside frames | Diagram box right | Mechanics, circuits, waves; mirrors SMART-PHYSICS hierarchy |
| T03 | Biology notes | Key terms column · Diagram box with 6 label lines · Cornell-style notes with cue column · Summary | 7 mm | Cue column left | Biology lessons |
| T04 | Graph paper | Full grid; axes left blank | 5 mm minor, 25 mm major | — | Graphs, data plots |
| T05 | Scientific diagram | Drawing frame 255 pt wide · numbered label lines 1–10 · scale bar · caption · notes | 7 mm | Labels right | Biology drawings, apparatus |
| T06 | Cornell notes | Cue column ≈ 42 mm · notes · summary band | Notes 7 mm, cues 14 mm | Cue column left | Any lesson |
| T07 | Formula sheet | Table: Formula · Symbols mean · Units · When to use | Rows 38 pt (13 mm) | — | Maths and physics formula revision |
| T08 | Laboratory report | Aim · Hypothesis · Variables (independent / dependent / controlled) · Method · Results table · Graph grid · Conclusion · Evaluation | 7 mm; graph 5 mm | — | Practical work |
| T09 | Exam revision | Confidence tick row (Not started · Learning · Practising · Secure · Mastered, the same words as progress summaries) · Key points · Formulas and terms · two practice question boxes with score fields · review dates | 7 mm | — | Revision of one topic |
| T10 | Practice exam working sheet | Q column 24 pt · ruled working area · marks column 44 pt with mark boxes | 7 mm; question bands every 112 pt | Marks column right | Practice exams (the exam itself and its key stay separate documents) |
| T11 | Flashcard blanks (fronts) | 2 × 3 cards with No., Type and Topic fields | — | — | Hand-made cards; backs on a separate page, columns mirrored |
| T12 | Daily study plan | Top 3 goals with tick boxes · time blocks 15:00–21:00 in 30-minute rows with Done boxes · reflection | 22 pt rows; 7 mm reflection lines | Done column right | Daily planning |

## 5. Coordination with Agent 11 (review of `docs/agent11/examples/templates/*.svg` @ `8ed6093`)

Agent 11 built 12 template kinds as parameterised generators with 14 example SVGs (`prototypes/agent11/templatesV2.ts`). Their structure and safety rules are sound, and Agent 10 aligns with them:

| Keep (aligned) | Change to match the design system |
|---|---|
| T-1: no printed command words; "Result" instead of "Answer" | Footer shows a technical id `tpl2:<kind>:<digest>`. **Move it** to PDF metadata, or if recognition masking needs printed text, show a short human label such as "Template: Maths working" and keep the id out of view (principle: no technical metadata on pages) |
| Titles ≤ 60 ASCII characters; text ≥ 8 pt; ≤ 20 pages | Footer text is grey 0.6; the design system allows grey 0.6 for lines only, so text should be grey 0.35 |
| Writing regions listed per page (useful for recognition masking) | Minor grid uses grey 0.8, which is not in the 4-ink palette: use 0.9 for minor and 0.6 for major, pending physical check R-03 |
| Page size 447.3 × 596.4 pt; 36 pt margins | Page label "p 1/2" → "Page 1 of 2" (same as responses) |
| Separate marking key for practice exams | Add the kicker line `TEMPLATE · <NAME>` and the field line, so templates look like part of the same family |
| Parameter ranges (grid 5–10 mm, cue column 40–70 mm) | Agent 11's `ai-conversation` kind prints "Write ANSWER on its own line" as a hint; that conflicts with T-1. Drop it, or replace it with an unprinted guidance sheet (the AI Control reference sheet already teaches the command) |

**Proposal:** Agent 11's generator stays the parameterised source; Agent 10's SVGs are the visual reference for zone order, labels and ink. Agent 2 decides how template content streams reach its writer.

## 6. Inventory

`prototypes/agent10/templates/` (generator: `generate_templates.py`; regenerate with `python3 prototypes/agent10/templates/generate_templates.py`):

`T01-maths-working.svg` · `T01b-maths-working-left-handed.svg` · `T02-physics-problem.svg` · `T03-biology-notes.svg` · `T04-graph-paper.svg` · `T05-scientific-diagram.svg` · `T06-cornell-notes.svg` · `T07-formula-sheet.svg` · `T08-lab-report.svg` · `T09-exam-revision.svg` · `T10-practice-exam-sheet.svg` · `T11-flashcard-blanks.svg` · `T12-daily-study-plan.svg`

Validated with `node prototypes/agent10/validate.mjs` (0 problems) and rendered in a browser for inspection.

## 7. Limitations

- Rendered in a browser (Arial substitutes for Helvetica); not produced by Agent 2's writer.
- Whether grey 0.9 grids and 0.6 dots are visible on the tablet, and whether template ink interferes with recognition, are **unverified** (physical checks R-03 and R-20; Agent 8 masking depends on export format, Agent 1 E2).
- Templates do not appear in the tablet's own template menu; adding pages means duplicating pages in the PDF, or asking for a longer template.
