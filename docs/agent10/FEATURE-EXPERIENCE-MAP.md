# 30-feature experience map (UX10.1 · section B)

**Owner:** Agent 10 · **Status:** Proposed. Requirements are quoted from `docs/FEATURES.md` (F01–F30, all permanent) [V]; none is removed or reduced. Feasibility classes **V / LF / R / U** are the registry's; "Feasible now" states what the *experience* can be today given verified capabilities (USB listing only; export/upload not yet physically verified [V]).

Field key: **Obj** user objective · **Entry** entry point · **Do** required interaction · **Out** expected output · **Look** visual presentation · **FB** feedback · **Err** error handling · **A11y** accessibility · **Deps** technical dependencies (owner agents) · **Now** current feasibility · **Next** future experience improvements.

Common to every tablet-output feature: response is a new PDF in `AI Responses` (or Study Centre), never an edit to the original; all states visible on the PC companion; nothing happens while locked.

---

## General AI

### F01 Handwritten AI chatbot — LF (recognition R) · Stage 3
- **Obj:** Ask anything in handwriting and get a helpful answer.
- **Entry:** Any watched notebook (AI Chat workspace suggested).
- **Do:** Write question → `ANSWER` on own line.
- **Out:** One response document.
- **Look:** Universal skeleton (CHATBOT-RESPONSE-DESIGN §1); prototype 01.
- **FB:** Document appears; PC shows stage.
- **Err:** Unreadable → clarification (prototype 15); unsupported → "not supported yet"; locked → nothing, PC explains.
- **A11y:** ≥ 10.5 pt body; answer findable in 3 s; plain language.
- **Deps:** A2 recognition/activation/chatbot/compose; A1 export+upload; Ollama.
- **Now:** Designed; pipeline tested on mocks [V A2]; no physical delivery yet.
- **Next:** Conversation booklet; inline answers (F15).

### F02 Note summarization — LF · Stage 8
- **Obj:** Condense notes, chapters, lessons.
- **Entry:** Question "Summarize pages 2–4" + ANSWER, or PC Study Centre.
- **Do:** Write request; optionally name pages.
- **Out:** Summary document (CHATBOT-RESPONSE §3.4).
- **Look:** In one sentence → main points → terms → self-check; ◇ notes vs △ AI tags.
- **FB:** Document appears; meta names page range.
- **Err:** Page range unreadable/outside context → clarification; low recognition coverage stated ("2 lines couldn't be read and were left out").
- **A11y:** Numbered points ≤ 7; short sentences.
- **Deps:** A2 recognition + LLM; A4 guide formats.
- **Now:** Designed; A4 summarize logic exists [V]; needs multi-page export.
- **Next:** Whole-notebook summaries via F06 index.

### F03 Study guide generation — LF · Stage 8
- **Obj:** Organized guide from class notes.
- **Entry:** "Study guide for this chapter" + ANSWER, or PC.
- **Do:** Request; choose format on PC (optional).
- **Out:** Study guide document (prototype 08).
- **Look:** Contents, key terms, key ideas, worked example, self-check, summary; provenance per section.
- **FB:** Document in Study Guides.
- **Err:** Too little extractable content → guide says so; nothing invented [V A4].
- **A11y:** Running header with topic; section numbering for navigation.
- **Deps:** A4 `studyGuide.ts`; A2 routing; A1 delivery.
- **Now:** Logic exists on synthetic notes [V]; layout designed.
- **Next:** Cross-notebook guides (F30/F06).

### F04 Mathematical explanations — LF · Stage 4
- **Obj:** Understand concepts, formulas and solutions.
- **Entry:** Smart Math or any notebook.
- **Do:** Question (+ optional "explain fully") + ANSWER.
- **Out:** Explanation / detailed solution (prototype 02).
- **Look:** Maths hierarchy (SMART-MATH §1); engine ● tags; answer box.
- **FB:** Document.
- **Err:** Engine/LLM disagreement → engine wins, disagreement shown [V]; unsupported topic (calculus) → not supported.
- **A11y:** Display maths 12 pt; one operation per step; reason under each step.
- **Deps:** A3 engine; A2 compose; A4 mode policy.
- **Now:** Engine covers algebra/equations/functions/trig [V]; calculus not supported.
- **Next:** 2-D typeset maths (dependency approval).

### F05 Practice exam generation — LF · Stage 8
- **Obj:** Rehearse with realistic exams.
- **Entry:** "Practice exam on kinematics" + ANSWER, or PC.
- **Do:** Request; PC options (length, difficulty).
- **Out:** Exam booklet + **separate** answer key (prototypes 11, 12).
- **Look:** Marks column, writing space, advisory time; key with marking guide.
- **FB:** Two documents (Exam, Key) with distinct titles.
- **Err:** Insufficient question bank → shorter exam with notice; key leak check fails → not delivered, PC reports.
- **A11y:** Writing space proportional to marks; MC circles ≥ 9 pt.
- **Deps:** A4 `exams.ts`, `examBlueprint.ts`; A1 delivery (folder targeting [U]).
- **Now:** Logic exists [V]; layout designed.
- **Next:** Marked-attempt feedback from handwriting.

### F06 Intelligent notebook search — LF · Stage 9
- **Obj:** Find pages by meaning, topic or keyword.
- **Entry:** PC companion search box (primary); handwritten search would need a **new command — owner decision**.
- **Do:** Type query on PC.
- **Out:** Result list (PC); optional "search results" PDF listing notebook + page + excerpt.
- **Look:** Results grouped by notebook, page number, 2-line excerpt; match words bold.
- **FB:** Count of results; "indexed up to 14:30".
- **Err:** Index stale/locked → state shown; no results → suggestions.
- **A11y:** Keyboard-first PC search; excerpt not truncated mid-word.
- **Deps:** A2 index (owner per AGENTS.md); SQLite approval; A1 export.
- **Now:** Not started; design only.
- **Next:** Semantic results inside responses ("you wrote about this on page 4").

### F07 AI-generated templates — LF as PDF / U native · Stage 9
- **Obj:** Useful academic/productivity templates.
- **Entry:** PC template gallery; or "make a Cornell notes template" + ANSWER.
- **Do:** Choose template, options (lines, grid, margin side).
- **Out:** Template PDF in AI Templates.
- **Look:** Light `ink.rule` structure lines, labelled zones, generous writing space; left/right-hand margin option.
- **FB:** Document appears.
- **Err:** Unsupported template request → list of available templates.
- **A11y:** Line spacing options (7 mm / 9 mm); high-contrast variant.
- **Deps:** A2 renderer primitives (R+); native template install is U (approval).
- **Now:** Design only; static PDF approach feasible after upload.
- **Next:** Native templates (U, approval needed).

### F08 Wireless connectivity — R/U · Stage 10
- **Obj:** No cable needed.
- **Entry:** PC settings.
- **Do:** Owner-approved pairing (future).
- **Out:** Same documents, delivered wirelessly.
- **Look:** PC connection row shows the transport in words.
- **FB:** "Connected over Wi-Fi/USB".
- **Err:** Transport unavailable → fallback to USB message; never a silent cloud route.
- **A11y:** Same status vocabulary.
- **Deps:** A1 research; owner approval; A6 review.
- **Now:** USB only [V].
- **Next:** See FUTURE-EXPERIENCE-CONCEPTS.

### F09 Command hub integration — LF deferred · Stage 11
- **Obj:** See and control the bridge from the owner's command hub.
- **Entry:** Command hub (separate project).
- **Do:** Owner enables local API (future).
- **Out:** Status tile + lock button in the hub.
- **Look:** Same state vocabulary and lock-first hierarchy as PC companion.
- **FB / Err:** Mirrors PC; hub can never show a more permissive state.
- **A11y:** Inherits hub.
- **Deps:** Local API contract (A5), approval.
- **Now:** Not built (by design).
- **Next:** —

### F10 Personal assistant integration — LF deferred · Stage 11
- **Obj:** Ask the assistant about study progress / trigger study plans.
- **Entry:** Personal assistant (separate project).
- **Do:** Spoken/typed request; consent per data category.
- **Out:** Short spoken/text summary; documents still delivered by the bridge.
- **Look:** n/a (assistant UI).
- **FB/Err:** Respects locks and memory-off; "Learning memory is off" answer.
- **A11y:** Voice access benefit.
- **Deps:** Local API, consent model, A6.
- **Now:** Not built. **Next:** —

### F11 Knowledge base integration — LF deferred · Stage 11
- **Obj:** Keep study outputs in the owner's knowledge base.
- **Entry:** PC "Send to knowledge base" per saved material.
- **Do:** Explicit export per item.
- **Out:** Markdown/structured export.
- **Look:** Provenance tags preserved as text labels.
- **FB/Err:** Confirmation with destination; no automatic sync.
- **A11y:** Plain text export.
- **Deps:** Local API, approval. **Now:** Not built. **Next:** —

## Smart Math

### F12 Equals-sign detection — R (manual LF; automatic R/U) · Stage 4/12
- **Obj:** Get a value for a handwritten expression ending in "=".
- **Entry:** Any notebook.
- **Do:** Write `2.5 × 4 =` then ANSWER (manual). Automatic mode: **off by default**, opt-in on PC (future).
- **Out:** Compact one-line response with the result (SMART-MATH §7).
- **Look:** Expression as read + bold result; ● tag.
- **FB:** Document.
- **Err:** Ambiguous symbol → clarification; non-calculable → explanation.
- **A11y:** Result ≥ 12 pt.
- **Deps:** A2 recognition; A3 engine.
- **Now:** Manual path designed [V trailing "=" handled by A2 context].
- **Next:** Automatic mode with clear opt-in banner on PC.

### F13 Mathematical graphing — LF · Stage 4
- **Obj:** See a function's graph.
- **Entry:** "Graph y = …" + ANSWER.
- **Do:** Write function(s).
- **Out:** Graph in response (prototype 02 p2).
- **Look:** Graph tokens; direct labels; key points with coordinates; dash patterns.
- **FB:** Caption describes window.
- **Err:** > 4 curves → split into two graphs; undefined regions noted.
- **A11y:** Never colour; labels ≥ 8 pt; equal aspect when meaningful.
- **Deps:** A3 graph data (≤ 201 pts [V]); A2 plotter [V line charts].
- **Now:** Line charts exist [V]; point markers/labels R+.
- **Next:** Intersections and shading by hatch.

### F14 Handwritten variables — LF · Stage 4
- **Obj:** Define once, reuse later.
- **Entry:** Any page.
- **Do:** Write `m = 2 kg`; later question uses m.
- **Out:** "Given" lists variables with provenance.
- **Look:** "m = 2 kg (page 2)".
- **FB:** Provenance shown.
- **Err:** Conflicting definitions → clarification [V].
- **A11y:** Provenance in words.
- **Deps:** A2 definitions [V]; A3 scopes.
- **Now:** Pattern-based definitions [V]. **Next:** Variables block per notebook.

### F15 Live inline answers — U native / LF interim · Stage 3–4, 12
- **Obj:** Answer near the question.
- **Entry:** Same as F01.
- **Do:** Same.
- **Out:** Interim: separate PDF; then annotated copy.
- **Look:** FUTURE-EXPERIENCE "annotated copy".
- **FB/Err:** As F01.
- **A11y:** Annotated copy keeps original legible at ≥ 60 % width.
- **Deps:** A1 export/upload; native research (U).
- **Now:** Separate PDF (interim, labelled) [V].
- **Next:** Native inline answers — permanent goal.

### F16 Automatic recalculation — R/U · Stage 4 (opt-in save-triggered), 12
- **Obj:** Results update when values change.
- **Entry:** PC opt-in (off by default).
- **Do:** Edit value on page.
- **Out:** New "updated result" document (never overwrite).
- **Look:** Meta "Recalculated because m changed from 2 kg to 3 kg".
- **FB:** PC shows automatic activity distinctly ("Automatic").
- **Err:** Locked → nothing; ambiguity → nothing (no clarification spam).
- **A11y:** Clear change statement.
- **Deps:** B4 change detection; approval.
- **Now:** Not built; disabled by default [V]. **Next:** Live (U).

### F17 Context-aware question understanding — LF · Stage 3
- **Obj:** Questions understood with surrounding work.
- **Entry/Do:** Implicit.
- **Out:** Responses that reference context.
- **Look:** "Using your work above (lines 1–3)" label; earlier-page items tagged by page.
- **FB:** Context use visible in Given/provenance.
- **Err:** Unresolved reference ("the previous result") → clarification [V].
- **A11y:** Provenance in words.
- **Deps:** A2 `context/` [V]. **Now:** Implemented on synthetic data [V]. **Next:** Cross-notebook context.

### F18 Automatic subject recognition — LF · Stage 3
- **Obj:** Right engine without saying the subject.
- **Entry/Do:** Implicit; **never triggers anything** [V].
- **Out:** Kicker shows detected subject.
- **Look:** "SMART PHYSICS · SOLUTION".
- **FB:** If mixed subjects, label "Physics question using maths".
- **Err:** Misclassification → user adds "(biology)" to the question; PC can override default subject per notebook (proposal).
- **A11y:** Subject in words.
- **Deps:** A2 `subject.ts` [V]. **Now:** Implemented [V]. **Next:** —

### F19 Mathematical error detection — LF/R · Stage 4
- **Obj:** Find mistakes.
- **Entry:** "Check my work" + ANSWER.
- **Do:** Write working, cue, ANSWER.
- **Out:** Check-my-work layout (SMART-MATH §5).
- **Look:** Status word per line; first error flagged; hint.
- **FB:** "Steps 1–2 correct; check step 3".
- **Err:** Unparseable lines "NOT CHECKED".
- **A11y:** Words + symbols, not colour.
- **Deps:** A3 checks [V]; A4 hints-first.
- **Now:** Engine checks exist [V]. **Next:** Conceptual error explanations (LLM).

### F20 Step-by-step work verification — R · Stage 4
- **Obj:** Locate the faulty step.
- **Entry/Do:** As F19.
- **Out:** Line mirror with status.
- **Look:** Line numbers match student's lines.
- **FB/Err:** Segmentation uncertainty shown ("lines 3–4 read as one step").
- **A11y:** As F19.
- **Deps:** A2 segmentation (R), A3. **Now:** Engine side exists [V]; segmentation research. **Next:** —

### F21 Adaptive AI tutor — LF · Stage 7
- **Obj:** Help matched to understanding.
- **Entry:** Default mode (Adaptive).
- **Do:** Normal questions; attempts below hints.
- **Out:** Tutor-style responses.
- **Look:** TUTORING-MODE-DESIGN.
- **FB:** Mode named in kicker.
- **Err:** Memory off → adapts within session only, said on PC.
- **A11y:** Progressive disclosure reduces load.
- **Deps:** A4 `tutor.ts`, `session.ts` [V]. **Now:** Logic exists [V]. **Next:** —

## Smart Physics

### F22 Physics problem solving — LF · Stage 5
- **Obj:** Solve and understand physics problems.
- **Entry:** Smart Physics or any notebook.
- **Do:** Problem + ANSWER.
- **Out:** Worked solution (prototype 04).
- **Look:** Given table → Find → Formula → Rearranged → Substitution → Result → Answer → Check → Meaning → Assumptions.
- **FB:** Document.
- **Err:** Missing quantity → "more information needed" listing it; inconsistent data reported [V].
- **A11y:** Units always visible; symbols explained.
- **Deps:** A3 physics [V]. **Now:** 26 formulas [V]. **Next:** More domains.

### F23 Units and dimensional analysis — LF · Stage 5
- **Obj:** Correct units and conversions.
- **Entry/Do:** Implicit or "convert 72 km/h to m/s" + ANSWER.
- **Out:** Conversion step; dimensional check line.
- **Look:** Factor shown; check "m/s ÷ s = m/s²".
- **FB/Err:** Unit errors named in check-my-work.
- **A11y:** Units spaced, never omitted.
- **Deps:** A3 units [V]. **Now:** Implemented [V]. **Next:** —

### F24 Scientific diagrams — LF (graphs, FBDs) / R (arbitrary) · Stage 5–6
- **Obj:** See the situation.
- **Entry/Do:** "Draw the forces…" or included automatically.
- **Out:** Diagram (prototypes 05, 07).
- **Look:** SMART-PHYSICS §3, SMART-BIOLOGY §3 standards.
- **FB:** Caption per figure.
- **Err:** Unsupported diagram → described in words.
- **A11y:** Labels ≥ 8 pt, no overlap, patterns not colour.
- **Deps:** A3 diagram data; A2 primitives (R+). **Now:** Line charts only rendered [V]. **Next:** Curated SVG library.

## Biology and learning

### F25 Biology AI assistant — LF · Stage 6
- **Obj:** Understand biology concepts and processes.
- **Entry:** Smart Biology or any notebook.
- **Do:** Question + ANSWER.
- **Out:** Explanation (prototype 06) / diagram (07).
- **Look:** Layouts by question type (SMART-BIOLOGY §2).
- **FB:** ▢ reference tags.
- **Err:** Not covered → list of covered topics [V]; medical/protocol → refusal [V].
- **A11y:** Definitions first in plain words.
- **Deps:** A3 biology [V]. **Now:** 71 entries [V]. **Next:** Teacher-reviewed content.

### F26 Multiple study modes — LF · Stage 7
- **Obj:** Choose how much help.
- **Entry:** PC default; phrase cues in question (proposal).
- **Do:** Set default or write cue.
- **Out:** Mode-specific response.
- **Look:** Kicker names mode; protected notices.
- **FB:** Mode visible every time.
- **Err:** Conflicting cues → default mode + note.
- **A11y:** Consistent mode names.
- **Deps:** A4 modes [V]; A2 cue parsing (proposal). **Now:** Policy exists [V]. **Next:** —

### F27 Learning memory — LF · Stage 7
- **Obj:** System remembers what I know.
- **Entry:** PC Learning memory panel.
- **Do:** Opt in.
- **Out:** Adaptive behaviour; progress summaries.
- **Look:** LEARNING-MEMORY-UX.
- **FB:** On/off status on PC and summaries.
- **Err:** Store unavailable → memory paused, said on PC.
- **A11y:** Deletion scope in plain words.
- **Deps:** A4 memory [V]; A1 store (deletion boundary K-2). **Now:** Logic exists, off by default [V]. **Next:** Export.

### F28 Targeted practice — LF · Stage 7
- **Obj:** Practise weak topics.
- **Entry:** "Practice questions on my weak topics" + ANSWER, or PC.
- **Do:** Request.
- **Out:** Practice sheet with writing space; key separate.
- **Look:** As practice exam, lighter; reason per question ("you missed a similar one on Tuesday").
- **FB:** Document.
- **Err:** Memory off → practice by topic named in question instead.
- **A11y:** ≤ 6 questions per sheet.
- **Deps:** A4 `practice.ts`, `weakness.ts` [V]. **Now:** Logic exists [V]. **Next:** —

### F29 Flashcard generation — LF · Stage 8
- **Obj:** Cards from notes.
- **Entry:** "Make flashcards from pages 2–4" + ANSWER, or PC.
- **Do:** Request.
- **Out:** Question sheet + answer sheet (prototype 10).
- **Look:** 6 cards/page, type tags, numbered.
- **FB:** Two documents.
- **Err:** Few extractable facts → fewer cards, said.
- **A11y:** Front ≥ 11 pt.
- **Deps:** A4 flashcards [V]. **Now:** Logic exists [V]. **Next:** Result capture; Anki export [V CSV exists].

### F30 Curriculum and class-note awareness — LF · Stage 6/9
- **Obj:** Answers grounded in my course.
- **Entry:** PC: supply course materials and course name.
- **Do:** Add materials once.
- **Out:** ◇ tagged sections citing the material name.
- **Look:** Course-material vs AI clearly distinct [V requirement].
- **FB:** PC shows loaded materials, "unverified" until confirmed.
- **Err:** Conflict between material and AI → material shown, conflict noted.
- **A11y:** Source in words.
- **Deps:** A4 curriculum [V]; A2 retrieval. **Now:** Synthetic curricula only [V]. **Next:** Indexed notes (F06).
