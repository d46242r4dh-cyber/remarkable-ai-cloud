# Permanent Feature Requirements Registry (F01–F30)

**Status:** Authoritative · **Created:** 2026-12-12 (Stage 1A)

All 30 features are **permanent**. None may be removed, reduced, simplified or abandoned without the owner's explicit approval and an entry in the decision log. Hardware limitations change *how* and *when* a feature is built, never *whether*.

Requirement text follows the original master specification §3 (kept private). Feasibility classes come from the original technical plan §4 (kept private):
**V** verified · **LF** likely feasible · **R** requires research · **U** may require unofficial tablet modification or access (needs separate approval).

**Implementation status of all 30 features: Not started.** Stage 1 builds the shared device foundation that every feature depends on.

---

## 1. Registry

### General AI capabilities

| ID | Feature | Requirement | Class | Primary stage | Interim method / notes |
|---|---|---|---|---|---|
| F01 | Handwritten AI chatbot | Recognize handwritten questions and provide intelligent conversational responses. | LF (recognition is R) | 3 | Response PDF; quality depends on recognizer |
| F02 | Note summarization | Summarize handwritten notes, chapters and lessons. | LF | 8 | Recognition then LLM; PDF output |
| F03 | Study guide generation | Generate organized study guides from handwritten class notes. | LF | 8 | PDF output |
| F04 | Mathematical explanations | Explain mathematical concepts, formulas and solutions. | LF | 4 | Engine verifies, LLM explains; hard problems may need a stronger model (cloud only with per-request approval) |
| F05 | Practice exam generation | Generate practice exams with separate answer keys and explanations. | LF | 8 | Two PDFs: exam and answer key |
| F06 | Intelligent notebook search | Search handwritten notebooks by meaning, topic, keywords and academic concepts. | LF | 9 | SQLite FTS5 plus optional small local embedding model |
| F07 | AI-generated templates | Generate useful academic, productivity and organizational templates. | LF as PDF / U as native template | 9 | PDF templates; native template install needs tablet file writes (approval required) |
| F08 | Wireless connectivity | Eventually support wireless communication between computer and reMarkable. | R / U | 10 | USB only until researched; options include reMarkable cloud sync or SSH over Wi-Fi (each needs approval). Whether Connect helps is investigated later |
| F09 | Command hub integration | Allow future integration with the owner's local productivity command hub (a separate local project). | LF (deferred) | 11 | Local API contract only; nothing built until approved |
| F10 | Personal assistant integration | Allow future integration with the owner's local personal assistant (a separate local project). | LF (deferred) | 11 | As F09 |
| F11 | Knowledge base integration | Allow future integration with the owner's local knowledge-base application (a separate local project). | LF (deferred) | 11 | As F09 |

### Smart Math capabilities

| ID | Feature | Requirement | Class | Primary stage | Interim method / notes |
|---|---|---|---|---|---|
| F12 | Equals-sign detection | Optional recognition of handwritten expressions, similar to Apple Math Notes; calculate results when explicitly activated or when optional automatic mode is enabled. **Automatic mode disabled by default.** | R (manual LF after recognition; automatic R/U) | 4 (manual); 12 (automatic research) | Manual trigger via `ANSWER` first |
| F13 | Mathematical graphing | Generate graphs from handwritten equations and functions; coordinate systems, functions, intersections, labelled axes. | LF | 4 | Deterministic in-house plotter drawing vectors into PDF |
| F14 | Handwritten variables | Understand handwritten variable definitions and reuse them in subsequent calculations. | LF (after F12) | 4 | Variable scope per page or notebook in the math engine |
| F15 | Live inline answers | Eventually display answers near the relevant handwriting. Preserve original handwriting. Requires feasibility research first. | U (native) / LF (interim) | 3–4 (interim); 12 (native) | Interim: response PDF, then **annotated copy** uploaded as a new document; original untouched. **Native inline answers remain a permanent goal** |
| F16 | Automatic recalculation | Eventually recalculate when expressions or variables change, subject to activation settings. **Disabled by default.** | R / U | 4 (save-triggered, opt-in); 12 (live) | Polling-based recalculation on save may be feasible; live recalculation is U |
| F17 | Context-aware question understanding | Understand surrounding handwriting, equations, diagrams, instructions and previous work; do not treat expressions in isolation. | LF | 3 | Context assembler; quality depends on model |
| F18 | Automatic subject recognition | Recognize whether a request concerns maths, physics, biology or another subject. **Must never independently trigger assistance.** | LF | 3 | Small local model is adequate |
| F19 | Mathematical error detection | Identify incorrect calculations, algebraic mistakes and conceptual misunderstandings. | LF / R | 4 | Step equivalence via math engine (SymPy later); conceptual errors need a strong LLM. Hints first by default |
| F20 | Step-by-step work verification | Review handwritten solution steps and identify where an error occurred. | R | 4 | Segmenting work into steps is the research item |
| F21 | Adaptive AI tutor | Adjust explanations, hints and teaching methods to understanding and difficulty. | LF | 7 (Adaptive default applies from 3) | Strategy selector plus learning memory |

### Smart Physics capabilities

| ID | Feature | Requirement | Class | Primary stage | Interim method / notes |
|---|---|---|---|---|---|
| F22 | Physics problem solving | Understand physics problems, identify known and unknown variables, select formulas, explain solutions. Mechanics, forces, motion, energy, electricity, waves. | LF | 5 | LLM extraction of knowns/unknowns, engine plus units for calculation |
| F23 | Units and dimensional analysis | Recognize units, convert, verify dimensional consistency. | LF | 5 | math.js built-in units |
| F24 | Scientific diagrams | Generate diagrams, graphs, free-body diagrams and other educational illustrations. | LF (graphs, FBDs) / R (arbitrary) | 5 (physics); 6 (biology) | Templated generators; biology from curated SVG library or generated SVG (R) |

### Biology and learning capabilities

| ID | Feature | Requirement | Class | Primary stage | Interim method / notes |
|---|---|---|---|---|---|
| F25 | Biology AI assistant | Explain biological concepts, processes, terminology and diagrams; support Biology 12 and future requirements. | LF | 6 | LLM plus supplied curriculum |
| F26 | Multiple study modes | Instant answer, full explanation, tutor, hint, check-my-work, exam preparation, adaptive. | LF | 7 (Adaptive default applies from 3) | Configurable strategy selector |
| F27 | Learning memory | Optional local record of understood concepts, repeated mistakes and topics needing practice. | LF | 7 | Local SQLite, opt-in, viewable and deletable |
| F28 | Targeted practice | Practice questions based on weaknesses and previous mistakes. | LF | 7 | Built from F27 |
| F29 | Flashcard generation | Flashcards from handwritten notes and academic material. | LF | 8 | PDF; CSV/Anki export later |
| F30 | Curriculum and class-note awareness | Use class notes, supplied materials and curriculum information; clearly distinguish supplied course material from general AI knowledge. | LF | 6 (initial, Biology 12); 9 (indexing) | Local retrieval over supplied materials with source labels |

**Stage assignment note:** The original specification §14 names the work for each stage but does not assign every feature explicitly. F17, F18 and F30 are assigned here by the closest stage description (Stage 3 context and activation; Stage 6 curriculum). **Confirmed by the owner on 2026-12-12:** F17 and F18 belong in Stage 3; F30 begins in Stage 6, with indexing improvements in Stage 9. Curriculum awareness (F30) must ultimately support mathematics, physics, biology and general academic subjects.

---

## 2. Traceability matrix (feature → stage)

● primary implementation · ○ interim, partial or follow-up work · F = foundation dependency

| Feature | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| F01 | F | F | ● | | | | | | | | | | ○ |
| F02 | F | F | | | | | | ● | | | | | ○ |
| F03 | F | F | | | | | | ● | | | | | ○ |
| F04 | F | F | | ● | | | | | | | | | ○ |
| F05 | F | F | | | | | | ● | | | | | ○ |
| F06 | F | F | | | | | | | ● | | | | ○ |
| F07 | F | | | | | | | | ● | | | ○ | ○ |
| F08 | F | | | | | | | | | ● | | ○ | ○ |
| F09 | | | | | | | | | | | ● | | ○ |
| F10 | | | | | | | | | | | ● | | ○ |
| F11 | | | | | | | | | | | ● | | ○ |
| F12 | F | F | | ● | | | | | | | | ○ | ○ |
| F13 | F | | | ● | | | | | | | | | ○ |
| F14 | F | F | | ● | | | | | | | | | ○ |
| F15 | F | | ○ | ○ | | | | | | | | ● | ○ |
| F16 | F | | | ○ | | | | | | | | ● | ○ |
| F17 | F | F | ● | | | | | | | | | | ○ |
| F18 | F | F | ● | | ○ | ○ | | | | | | | ○ |
| F19 | F | F | | ● | | | | | | | | | ○ |
| F20 | F | F | | ● | | | | | | | | | ○ |
| F21 | F | F | ○ | | | | ● | | | | | | ○ |
| F22 | F | F | | | ● | | | | | | | | ○ |
| F23 | F | | | ○ | ● | | | | | | | | ○ |
| F24 | F | | | | ● | ● | | | | | | | ○ |
| F25 | F | F | | | | ● | | | | | | | ○ |
| F26 | F | | ○ | | | | ● | | | | | | ○ |
| F27 | | | | | | | ● | | | | | | ○ |
| F28 | | | | | | | ● | | | | | | ○ |
| F29 | F | F | | | | | | ● | | | | | ○ |
| F30 | F | F | | | | ● | | | ○ | | | | ○ |

Stage 1 (USB foundation) supports every feature that reads from or writes to the tablet. Stage 2 (recognition and AI foundation) supports every feature that interprets handwriting. Stage 13 hardens all features.

## 3. Stage 1 sub-stage contribution

| Sub-stage | Provides | Features enabled downstream |
|---|---|---|
| 1A Environment and documentation | Requirements, traceability, restrictions | All |
| 1B USB communication client | Guarded, timeout-safe HTTP client; device availability | All tablet-facing features (F01–F08, F12–F30) |
| 1C Safe listing and export | Typed listing, folder tree, validated snapshots | All features reading notebooks; F06 indexing |
| 1D Safe PDF upload | Idempotent, validated response delivery | All features producing output; F15 interim |
| 1E Change detection | Detection of edited notebooks and pages | F01, F12, F16 activation pipeline |
| 1F Testing and security verification | Failure, privacy and guard tests | All |
| 1G Recovery checkpoint | Restorable baseline | All |

## 4. Change log

| Date | Change | Approved by |
|---|---|---|
| 2026-12-12 | Registry created from Master Specification v1.0 §3 and Stage 0B §4. No feature removed or reduced. | Owner (Stage 1A authorization) |
