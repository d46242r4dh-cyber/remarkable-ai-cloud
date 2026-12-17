# 30-feature experience map: UX10.3 update

This updates [FEATURE-EXPERIENCE-MAP-UX10.2.md](FEATURE-EXPERIENCE-MAP-UX10.2.md). That map and the UX10.1 baseline
[FEATURE-EXPERIENCE-MAP.md](FEATURE-EXPERIENCE-MAP.md) are unchanged. All 30 original features (F01–F30) are preserved and
permanent. UX10.3 removes, reduces or defers none of them.

## How to read this map

- **Experience state** uses the UX10.2 classes:
  - **designed**: specification and prototype exist.
  - **renderer-checked**: a synthetic fixture was rendered by Agent 2's renderer and checked by Agent 10's tools.
  - **proposed**: needs another agent or the owner.
  - **future**: needs research or a verified device capability.
- **Agent 9 level** is copied from Agent 9's R9.3 acceptance matrix, `docs/agent9/R93-ACCEPTANCE-MATRIX.md` at `cda66b4`.
  - The letters are D, S, C, V, I, W, P and R. ● means met and ◐ means partly met.
  - Only the highest level Agent 9 records is given. Agent 10 does not mark levels.
- An Agent 10 experience state is **not** an implementation or acceptance level. "Designed" never means built, tested or
  verified.

## Reconciliation with Agent 9

- **No feature is at W (Windows), P (physical tablet) or R (production ready)** in Agent 9's matrix. This map agrees: no
  experience was observed on a tablet or on the owner's PC.
- Agent 10's renderer checks use Agent 2's renderer at `e4d0044`. Agent 9's matrix uses earlier cutoffs. The two
  sources therefore do not contradict each other where the levels differ.
- Where Agent 9 lists a release-blocking defect, the experience must not present the feature as dependable until it is
  closed. That includes R9-M10, R9-M11, R9-P01 and R9-L02. The wording for unverified results is in
  [ACADEMIC-EXPERIENCE-UX10.3.md](ACADEMIC-EXPERIENCE-UX10.3.md) §2.

## Features F01–F30

| F | Feature | UX10.3 artifacts | Experience state after UX10.3 | Agent 9 level (R9.3) | Key open dependency |
|---|---|---|---|---|---|
| F01 | Handwritten AI chatbot | Design system; G02 start here; G03 commands; onboarding steps 1–14; ANSWER states | designed, renderer-checked | I● (V◐) | Agent 1 B3 delivery; F-R8 command lines at the render boundary (Agent 2) |
| F02 | Note summarization | companion/materials.html; IA library placement (G01) | designed | C● | Not wired (Agent 2) |
| F03 | Study guide generation | companion/study.html; protection V16–V19 (captions, footnotes, headings, titles) | designed, renderer-checked | C● | Not wired (Agent 2) |
| F04 | Mathematical explanations | G06, G07; ACADEMIC-EXPERIENCE §2; remediation pairs rem01, rem02, rem04, rem07 | designed, renderer-checked | I● (V◐) | R9-M10, R9-M11 (Agent 3); F-R1, F-R2 (Agent 2) |
| F05 | Practice exams + separate keys | companion/exams.html; protection V20 (marking guide), V25 (option letter) | designed, renderer-checked | I◐ | Answer key not wired (Agent 2) |
| F06 | Notebook search | ADVANCED-FEATURES §2 class 2 | proposed | V◐ | Agent 11 search; indexing real recognized pages |
| F07 | Templates | DOCUMENT-IDENTITY (template footer ids); template review notes | designed (static) | V◐ | Tablet file writes need owner approval |
| F08 | Wireless connectivity | Status vocabulary only | future | D◐ | Research (Agent 1, Agent 11) |
| F09 | Command hub integration | ADVANCED-FEATURES class 5; "Connected apps: none" | future; **needs separate authorization** | V◐ (disabled prototype) | Owner authorization |
| F10 | Personal assistant integration | as F09 | future; **needs separate authorization** | V◐ | as F09 |
| F11 | Knowledge base integration | as F09 | future; **needs separate authorization** | V◐ | as F09 |
| F12 | Equals-sign detection | Settings row "Off"; ADVANCED-FEATURES §3 | manual ANSWER only; **automatic stays disabled** | V◐, I◐ | Owner decision |
| F13 | Mathematical graphing | UX10.2 fixtures m05, m06, p03, p09; protection V13 axis-label channel | designed, renderer-checked | I◐ | R9-G01 figure producer (Agent 2/3) |
| F14 | Handwritten variables | RECOGNITION-REVIEW-UX (variable conflicts) | proposed | I● (V◐) | R9-X02 (Agent 2) |
| F15 | Live inline answers | ANNOTATED-COPY-SPEC; H01–H03 | interim = one new PDF per response; annotated copy **proposed, not authorized** | I○, V◐ | Background import (owner decision); never overwrite originals |
| F16 | Automatic recalculation | ADVANCED-FEATURES §3 | proposed; **automatic stays disabled** | V◐ | Owner opt-in; Agent 6 review |
| F17 | Context-aware understanding | G04, G05 recognition pages | designed | I● (V◐) | R9-X03, X04 (Agent 2) |
| F18 | Subject recognition | Subject kickers; IA | designed | I● (V◐) | R01 (Agent 2) |
| F19 | Mathematical error detection | G07 check my work; correction C-32 wording | designed, renderer-checked | I● (V◐) | R9-M11 (Agent 3) |
| F20 | Step-by-step verification | Evidence labels (Agent 3's 11 categories); verified-checked wording | designed, renderer-checked | I● (V◐) | ✓ glyph (F-R1, S6-F24) |
| F21 | Adaptive tutor | ADAPTIVE-LEARNING-UX; tutoring safeguards | designed, renderer-checked | I◐ | R9-L02 (Agent 2) |
| F22 | Physics problem solving | G08 given/calculated/assumed; protection V14, V15, V21 | designed, renderer-checked | I● (V◐) | R9-P01 (Agent 3); pulley E02 future |
| F23 | Units and dimensions | G08 assumption rows | designed | I● (V◐) | R9-P01 class (Agent 3) |
| F24 | Scientific diagrams | Design-system dash language; diagram layers | designed; arbitrary diagrams remain research | I◐ | R9-G01, G02 (Agent 2/3) |
| F25 | Biology assistant | G09 auto-assessable vs needs a person | designed, renderer-checked | I● (V◐) | No qualified teacher review (owner) |
| F26 | Study modes | Agent 4 mode names; companion/study.html | designed | I● (V◐) | R9-L02 (Agent 2) |
| F27 | Learning memory | MEMORY-AND-DELETION-UX10.3; companion/memory.html, delete.html | designed; deletion policy **proposed, not approved** | V◐ | Owner policy; Agent 6 per-course delete |
| F28 | Targeted practice | G10 learning report; adaptive pathway operations | designed | V◐ | `weakTopics` not wired (Agent 2) |
| F29 | Flashcard generation | G11 daily review; companion/flashcards.html | designed | V◐ | Not wired to tablet (Agent 2); saved decks (Agent 5 OD-9) |
| F30 | Curriculum and class-note awareness | companion/materials.html; curated labels; no alignment claims | designed | C◐ | No independent test; Agent 11 grants not wired |

## Totals (no percentage, matching Agent 9's practice)

- Renderer-checked by Agent 10 at Agent 2 `e4d0044`: F01, F03, F04, F05, F13, F19, F20, F21, F22 and F25.
- Disabled by design: F12 automatic mode and F16 automatic mode.
- Needs separate owner authorization: F09, F10, F11, F15 annotated copies and the F27 deletion policy.
- Observed on a tablet or on the owner's PC: **none**.
