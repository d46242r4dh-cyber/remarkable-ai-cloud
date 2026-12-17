# Agent 10 — Experience Foundation UX10.1 · Design index

**Agent:** 10 — Chief User Experience and Visual Design Lead · **Branch:** `claude/friendly-fermi-u5mlzi` (based on sanitized main `ed69d20`) · **Status:** UX10.1 design specifications complete for review. **Proposals only** — no production code, shared contract, activation policy or other agent's file was changed.

## Evidence labels (used in every document)
**[V]** verified in repository code/docs · **[P]** proposed design specification · **[S]** shown in a static prototype · **[U]** unverified device behaviour · **[F]** future concept. Renderer impact: **R+** small change within Agent 2's current dependency-free renderer · **R++** needs an approved dependency.

## Deliverables

| § | Document | Content |
|---|---|---|
| A | [PRODUCT-DESIGN-PRINCIPLES.md](PRODUCT-DESIGN-PRINCIPLES.md) | Philosophy, 10 principles, tone, conflict rules |
| B | [FEATURE-EXPERIENCE-MAP.md](FEATURE-EXPERIENCE-MAP.md) | F01–F30, 11 experience fields each |
| C | [INFORMATION-ARCHITECTURE.md](INFORMATION-ARCHITECTURE.md) | Folder structure, naming convention, originals vs generated |
| D | [HANDWRITTEN-INTERACTION-DESIGN.md](HANDWRITTEN-INTERACTION-DESIGN.md) | ANSWER workflow, nine scenarios, writing guidance |
| E | [AI-CONTROL-AND-LOCKING-UX.md](AI-CONTROL-AND-LOCKING-UX.md) | 13 states, where each is communicable, lock/unlock flows |
| F | [GRAYSCALE-DESIGN-SYSTEM.md](GRAYSCALE-DESIGN-SYSTEM.md) · [design-tokens.json](../../design/agent10/design-tokens.json) | Typography, grid, greys, lines, markers, provenance, graphs, protected-answer rules |
| G | [CHATBOT-RESPONSE-DESIGN.md](CHATBOT-RESPONSE-DESIGN.md) | Universal skeleton, nine response layouts, titles |
| H | [SMART-MATH-DESIGN.md](SMART-MATH-DESIGN.md) | Maths hierarchy, steps, graphs, check-my-work, hints |
| I | [SMART-PHYSICS-DESIGN.md](SMART-PHYSICS-DESIGN.md) | Worked solutions, units, diagram standards |
| J | [SMART-BIOLOGY-DESIGN.md](SMART-BIOLOGY-DESIGN.md) | Layouts by question type, diagram feasibility split |
| K | [STUDY-CENTRE-DESIGN.md](STUDY-CENTRE-DESIGN.md) | Study materials, progress without gamification |
| L | [TUTORING-MODE-DESIGN.md](TUTORING-MODE-DESIGN.md) | Eight modes × seven aspects, leakage channels |
| M | [FLASHCARD-AND-EXAM-DESIGN.md](FLASHCARD-AND-EXAM-DESIGN.md) | Card sheets, exam booklets, separate keys |
| N | [LEARNING-MEMORY-UX.md](LEARNING-MEMORY-UX.md) | Memory vs saved materials, deletion scope dialog |
| O | [RECOGNITION-CLARIFICATION-UX.md](RECOGNITION-CLARIFICATION-UX.md) | Uncertainty types, clarification layout, replies |
| P | [PC-COMPANION-DESIGN.md](PC-COMPANION-DESIGN.md) | Lightweight companion concept, stage vocabulary |
| Q | [FUTURE-EXPERIENCE-CONCEPTS.md](FUTURE-EXPERIENCE-CONCEPTS.md) | Clearly labelled future concepts |
| R | [Prototype gallery](../../prototypes/agent10/index.html) · inventory below | 16 static prototypes |
| S | [ACCESSIBILITY-STANDARDS.md](ACCESSIBILITY-STANDARDS.md) | Readability rules, physical checks R-01…R-12, glossary |
| T | [USABILITY-ACCEPTANCE-CRITERIA.md](USABILITY-ACCEPTANCE-CRITERIA.md) | U-01…U-14, AC-X1…X5 |
| U | [CROSS-AGENT-DESIGN-HANDOFFS.md](CROSS-AGENT-DESIGN-HANDOFFS.md) | Handoffs to Agents 1–9 |
| — | [UX10.1-COMPLETION-REPORT.md](UX10.1-COMPLETION-REPORT.md) | Final report |

## Static prototype inventory (R)

All pages: `prototypes/agent10/svg/`, 447.3 × 596.4 pt viewBox, grayscale palette, ≥ 8 pt, no scripts/links/images; validated by `node prototypes/agent10/validate.mjs`. Synthetic content only. Rendered in a desktop browser with Arial substituting for Helvetica; **not** produced by the production renderer and **not** checked on a tablet.

| # | Prototype | File(s) |
|---|---|---|
| 1 | AI Chat response | `01-ai-chat-response.svg` |
| 2 | Smart Math detailed solution | `02-math-detailed-solution-p1.svg`, `-p2.svg` |
| 3 | Smart Math hint-only response | `03-math-hint-only.svg` |
| 4 | Smart Physics worked solution | `04-physics-worked-solution.svg` |
| 5 | Smart Physics diagram (FBD + v–t) | `05-physics-diagram.svg` |
| 6 | Smart Biology explanation | `06-biology-explanation.svg` |
| 7 | Smart Biology diagram (flow + Punnett) | `07-biology-diagram.svg` |
| 8 | Study guide | `08-study-guide-p1.svg`, `-p2.svg` |
| 9 | Revision plan | `09-revision-plan.svg` |
| 10 | Flashcard sheets | `10-flashcards-questions.svg`, `10-flashcards-answers.svg` |
| 11 | Practice exam | `11-practice-exam-p1.svg`, `-p2.svg` |
| 12 | Separate answer key | `12-answer-key.svg` |
| 13 | Learning progress summary | `13-learning-progress.svg` |
| 14 | AI Control reference sheet | `14-ai-control-reference.svg` |
| 15 | Recognition clarification | `15-recognition-clarification.svg` |
| 16 | PC companion dashboard | `prototypes/agent10/16-pc-companion-dashboard.html` (static HTML, no JS, controls labelled "illustration") |

Known prototype caveats: pages 04 and 06 are denser than the 25 % white-space target (a real response would paginate); glyphs such as ², √, ✓, →, ● need the physical/renderer glyph checks (R-05); the generator scripts used to draw the pages were scratch tools and are not committed (the SVGs are the artefacts).

## Design assumptions
1. Delivery is a new PDF per response (interim); upload is not yet physically verified (B3).
2. The tablet shows no live bridge status; the PC is the status surface.
3. Agent 2's renderer stays dependency-free in the near term; every layout degrades to linear maths and standard fonts.
4. Mode selection per question happens through natural-language cues inside the question (proposal; needs Agents 2/4) — no new commands.
5. Learning memory default off; study mode default adaptive, hints first.
6. Workspace notebooks and folders are created by the user; the bridge creates only new documents.

## Unsupported / unverified device capabilities (not assumed anywhere)
Native inline answers · live overlays · editable native handwriting from the bridge · clickable PDF links/controls/forms · real-time detection · wireless sync · folder creation or upload-target folders [U] · document overwrite/rename/move/delete (never) · tablet-side notifications · physical glyph and grey rendering [U].

## Incomplete work / next
See the completion report §27–28.

## UX10.2 additions (15 Dec 2026)

The UX10.1 entries above are unchanged. UX10.2 adds the following. Corrections to UX10.1 assumptions are in [UX10.2-BRANCH-REVIEW-AND-CORRECTIONS.md](UX10.2-BRANCH-REVIEW-AND-CORRECTIONS.md); they do not rewrite the UX10.1 documents.

| Section | Document | Prototypes / fixtures / tools |
|---|---|---|
| A | [UX10.2-BRANCH-REVIEW-AND-CORRECTIONS.md](UX10.2-BRANCH-REVIEW-AND-CORRECTIONS.md) | — |
| B | [WORDING-SYSTEM.md](WORDING-SYSTEM.md) | — |
| C | [RENDERER-SAMPLE-FIXTURES.md](RENDERER-SAMPLE-FIXTURES.md) | `tests/fixtures/agent10/renderer/` (16); `prototypes/agent10/tools/build-renderer-fixtures.mjs`, `render-fixtures.mjs` |
| D | [ADVANCED-MATH-DESIGN.md](ADVANCED-MATH-DESIGN.md) | `tests/fixtures/agent10/renderer-advanced/` m01–m11 |
| E | [SMART-PHYSICS-ADVANCED-DESIGN.md](SMART-PHYSICS-ADVANCED-DESIGN.md) | p01–p10; `prototypes/agent10/advanced-subjects/` E01–E04 |
| F | [ADVANCED-BIOLOGY-DESIGN.md](ADVANCED-BIOLOGY-DESIGN.md) | b01–b08; F01 |
| G | [ACADEMIC-TEMPLATES.md](ACADEMIC-TEMPLATES.md) | `prototypes/agent10/templates/` T01–T12, T01b |
| H | [VISUAL-ANSWER-PROTECTION.md](VISUAL-ANSWER-PROTECTION.md) | `tests/fixtures/agent10/renderer-protection/` (12 channels × unsafe/safe); `build-protection-fixtures.mjs` |
| I | [STUDY-MATERIALS-AND-MEMORY-UX10.2.md](STUDY-MATERIALS-AND-MEMORY-UX10.2.md) | `prototypes/agent10/pc/04-memory-and-materials.html`, `05-delete-flows.html` |
| J | [PC-COMPANION-UX10.2.md](PC-COMPANION-UX10.2.md) | `prototypes/agent10/pc/01…06` |
| K | [ADVANCED-FEATURE-EXPERIENCE.md](ADVANCED-FEATURE-EXPERIENCE.md) | `prototypes/agent10/advanced/` A01–A06 |
| L | [PHYSICAL-ACCEPTANCE-CHECKLIST-UX10.2.md](PHYSICAL-ACCEPTANCE-CHECKLIST-UX10.2.md) | — (no physical testing done) |
| M | validator rules in `prototypes/agent10/validate.mjs` (M-1…M-12) | gallery `prototypes/agent10/index.html` |
| — | [FEATURE-EXPERIENCE-MAP-UX10.2.md](FEATURE-EXPERIENCE-MAP-UX10.2.md), [CROSS-AGENT-HANDOFFS-UX10.2.md](CROSS-AGENT-HANDOFFS-UX10.2.md), [UX10.2-COMPLETION-REPORT.md](UX10.2-COMPLETION-REPORT.md) | — |

UX10.2 prototype caveat update: ✓ in prototype 02 has been replaced by the words "check passed" (correction C-5). The generator scripts for the UX10.2 subject pages and templates **are** committed (`prototypes/agent10/tools/build-subject-svgs.py`, `prototypes/agent10/templates/generate_templates.py`); the A-series generator was a scratch tool.

## UX10.3 additions (15 Dec 2026)

The UX10.1 and UX10.2 entries above are unchanged. UX10.3 adds the following. Corrections C-22…C-32 are in
[UX10.3-BRANCH-REVIEW.md](UX10.3-BRANCH-REVIEW.md). Everything is static and synthetic: nothing was tested on a tablet or on
the owner's PC, and no policy marked "proposed" is approved.

| Section | Document | Prototypes / fixtures / tools |
|---|---|---|
| A | [PRODUCT-DESIGN-SYSTEM.md](PRODUCT-DESIGN-SYSTEM.md) | `design/agent10/design-tokens-v2.json` (v1 unchanged) |
| B | [RENDERER-REMEDIATION-SPEC.md](RENDERER-REMEDIATION-SPEC.md) (F-R1…F-R8) | `tests/fixtures/agent10/renderer-remediation/` (9 pairs, 18 files); `tools/build-remediation-fixtures.mjs`, `check-remediation.mjs` |
| C | [TABLET-INFORMATION-ARCHITECTURE.md](TABLET-INFORMATION-ARCHITECTURE.md) | `prototypes/agent10/tablet/` G01–G03 |
| D | [ONBOARDING-UX.md](ONBOARDING-UX.md) | `companion/setup.html`; G02 |
| E | [ACTIVATION-SECURITY-UX.md](ACTIVATION-SECURITY-UX.md) | `companion/security.html`; G03 |
| F | [RECOGNITION-REVIEW-UX.md](RECOGNITION-REVIEW-UX.md) | `companion/review.html`; G04, G05 |
| G, H, I | [ACADEMIC-EXPERIENCE-UX10.3.md](ACADEMIC-EXPERIENCE-UX10.3.md) | G06–G09 |
| J | [ADAPTIVE-LEARNING-UX.md](ADAPTIVE-LEARNING-UX.md) | G10, G11; `companion/study.html` |
| K | [VISUAL-ANSWER-PROTECTION.md](VISUAL-ANSWER-PROTECTION.md) §7 | protection channels V13–V26 (52 files in all) |
| L | [PC-COMPANION-UX10.3.md](PC-COMPANION-UX10.3.md) | `prototypes/agent10/companion/` (24 pages, `companion.css`); `tools/build-companion.py`, `companion_pages.py` |
| M | [MEMORY-AND-DELETION-UX10.3.md](MEMORY-AND-DELETION-UX10.3.md) | `companion/memory.html`, `delete.html`, `materials.html` |
| N | [RESOURCE-EXPERIENCE.md](RESOURCE-EXPERIENCE.md) | `companion/resources.html`, `model.html` |
| O | [ADVANCED-FEATURES-UX10.3.md](ADVANCED-FEATURES-UX10.3.md) | — |
| P | [ANNOTATED-COPY-SPEC.md](ANNOTATED-COPY-SPEC.md) | `tablet/` H01–H03 |
| Q | [DOCUMENT-IDENTITY.md](DOCUMENT-IDENTITY.md) | — |
| R | [PHYSICAL-ACCEPTANCE-PACK-UX10.3.md](PHYSICAL-ACCEPTANCE-PACK-UX10.3.md) | — (no physical testing done) |
| S | [ACCESSIBILITY-REVIEW-UX10.3.md](ACCESSIBILITY-REVIEW-UX10.3.md) | — |
| T | validator rules M-13…M-16, `--self-test`, `--measured`, CSS checks in `prototypes/agent10/validate.mjs` | `tests/fixtures/agent10/validator-negative/` (20 controls); gallery `prototypes/agent10/index.html` |
| U | [CROSS-AGENT-HANDOFFS-UX10.3.md](CROSS-AGENT-HANDOFFS-UX10.3.md), [FEATURE-EXPERIENCE-MAP-UX10.3.md](FEATURE-EXPERIENCE-MAP-UX10.3.md), [UX10.3-COMPLETION-REPORT.md](UX10.3-COMPLETION-REPORT.md) | — |

Tablet pages are generated by `prototypes/agent10/tools/build-tablet-pages.py` (helper `tabletpage.py`).

## Integration review (15 Dec 2026, after UX10.3)
[RESPONSE-INTEGRATION.md](RESPONSE-INTEGRATION.md) has 17 response scenarios run through the real A2/A3/A4 pipeline (synthetic, mock recognizer). It also lists the defects INT-01…INT-16 and the state wording mapped to real states. Tools: `prototypes/agent10/tools/integration-layouts.mjs` and `check-state-wording.mjs`. Data: `design/agent10/state-wording.json`.

## Production interface (15 Dec 2026)
- [PRESENTATION-ADAPTER.md](PRESENTATION-ADAPTER.md): display-only adapter (`prototypes/agent10/interface/present.mjs`), rules P1–P8.
- [COMMUNICATION.md](COMMUNICATION.md): GitHub reporting procedure for the pilot (assigned issue, acknowledgment, what wakes this session).
- [DEFECT-IDENTITIES.md](DEFECT-IDENTITIES.md): one stable ID per response defect, with aliases (proposal to Agent 5); data `design/agent10/defect-identities.json`.
- [DEFECT-PATCHES.md](DEFECT-PATCHES.md): minimal patches for Agent 2's files (F-R7, INT-17, R-C1, INT-18, INT-05, INT-03), tested in a scratch tree; diff `docs/agent10/patches/agent2-response-defects.diff`; tool `prototypes/agent10/tools/apply-defect-patches.py`.
- [FUNCTIONAL-SPRINT-REPORT.md](FUNCTIONAL-SPRINT-REPORT.md): completion report for the functional interface sprint (components, real versus simulated, compatibility, security and accessibility, dependencies, integration requirements).
- [FUNCTIONAL-INTERFACE.md](FUNCTIONAL-INTERFACE.md): functional PC companion components (`prototypes/agent10/app/`): state model, DOM view, synthetic and Agent 2 adapters, D4/D5 bindings, keyboard, focus, failure and layout tests. Supersedes the static `companion/confirm.html` and `suspended.html` as the working D4/D5 interface.
- [INTERFACE-STATES.md](INTERFACE-STATES.md): view models for confirmation (D4), suspension (D5), recognition uncertainty, alternative readings, cancellation, delivery and resource limits (`prototypes/agent10/interface/states.mjs`). Pages: `companion/confirm.html`, `suspended.html`, `states.html` (generated by `tools/build-state-pages.mjs`).
- [PRODUCTION-INTERFACE-REQUIREMENTS.md](PRODUCTION-INTERFACE-REQUIREMENTS.md): requirements PI-1…PI-8 and open defects by owner, for Agent 5.
- Readability on the panel raster: `tools/readability-226.mjs`. Tests: `prototypes/agent10/tests/*.test.mjs`.
