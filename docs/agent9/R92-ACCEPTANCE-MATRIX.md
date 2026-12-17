# Agent 9 R9.2 §N: integration acceptance matrix

## Basis and status levels

**Date and trees:** 2026-12-15. All results are from the CP6 disposable tree:
- main `ed69d20`
- A1 `be2bd55`
- A2 `43cd500`
- A3 `d4ac3ea`
- A4 `eedd9f5`

Synthetic data and mocks only. The feature list is `docs/FEATURES.md` (F01–F30).

**Status levels** (the highest level supported by Agent 9's *independent* evidence; an owner's claim alone never raises a level):

| Level | Meaning |
|---|---|
| **none** | Not covered by Agent 9 |
| **component** | Verified in isolation |
| **mock integration** | Verified across agent boundaries with mocks and stubs |
| **physical prototype** | Verified on the real device by Agent 1, partially |
| **daily use** | Not reached anywhere |
| **production** | Not reached anywhere |

**The project is not release-ready.** Release-blocking defects remain:
- **R9-P01:** wrong Δp shown as verified;
- **R9-M07:** "sin 30 degrees" evaluated in radians, shown as verified.

No physical end-to-end verification exists yet.

**Column abbreviations:**

| Abbreviation | Meaning |
|---|---|
| Sec. dep. | Security dependencies |
| Contract dep. | Contract dependencies |
| Win. | Windows needs |
| Phys. | Physical needs |
| "Windows suite" | The full repository suite run on Windows (handoff V1) |
| Cat. *n* | A category in [R92-WINDOWS-HANDOFF.md](R92-WINDOWS-HANDOFF.md) §1 |

## Features F01–F30

| Feature | Agent(s) | Commit(s) | Independent coverage (Agent 9) | Open defects | Sec. dep. | Contract dep. | Win. | Phys. | Status |
|---|---|---|---|---|---|---|---|---|---|
| F01 Handwritten AI chatbot | A2, A3 | `43cd500`, `d4ac3ea` | `workflows`, `faultInjection`, `recovery`, `evidence`, `recognition2` | C01, C02, C05 (regression), R01, X01–X04 | A6: prompt injection, lock | `AnswerRequest`/`AnswerDocument` | Windows suite | Real recognition, export, upload (Cat. 3, 5, 8) | **mock integration** |
| F02 Note summarization | A4 (A2) | `eedd9f5` | — | Not wired: flow never calls `StudyService.summarize` (CP4) | A6 | Study contract | — | Recognition | **component** (A4's own) |
| F03 Study guide | A4 (A2) | `eedd9f5` | — | Not wired: `studyGuide` not called (CP4) | A6 | Study contract | — | Recognition | **component** (A4's own) |
| F04 Mathematical explanations | A3, A2 | `d4ac3ea`, `43cd500` | `math`, `math2` (independent oracles, seeded), `render2` | **M07 (blocking)**, M05 adjacent, M09, M08 (AR), G02 | — | `SubjectSolver` | — | Rendering (Cat. 6) | **mock integration** |
| F05 Practice exams + separate keys | A4, A2 | `eedd9f5`, `43cd500` | `study2`: paper through the flow; `answerKeyFor` refusals | E01; answer key not wired to the tablet (CP4) | A4 authorization | Study contract | — | Upload | **mock integration** (paper), **component** (key) |
| F06 Notebook search | — | — | — | — | — | — | — | — | **none** |
| F07 Templates | — | — | — | — | — | — | — | — | **none** |
| F08 Wireless | future | — | — | — | — | — | — | — | not in scope |
| F09 Command hub | future | — | — | — | — | — | — | — | not in scope |
| F10 Personal assistant | future | — | — | — | — | — | — | — | not in scope |
| F11 Knowledge base | future | — | — | — | — | — | — | — | not in scope |
| F12 Equals-sign detection | A2, A3 | `43cd500`, `d4ac3ea` | `math` (M06 fixed) | — | — | — | — | Real handwriting | **mock integration** |
| F13 Graphing | A3, A2 | `d4ac3ea`, `43cd500` | `render2` (graph range and vertex oracles) | X01, G01 (no figure producer) | — | No `figures` field (G01) | — | Rendering | **component** |
| F14 Handwritten variables | A2 | `43cd500` | `physics`, `recognition2` | X02 | — | — | — | Real handwriting | **mock integration** |
| F15 Live inline answers | future | — | Interim PDF documented | — | — | — | — | — | not in scope |
| F16 Auto-recalculation | future | — | — | — | — | — | — | — | not in scope |
| F17 Context-aware understanding | A2 | `43cd500` | `recognition2` (mock recognizers) | X03, X04 | — | — | — | Real recognition | **mock integration** |
| F18 Subject recognition | A2 | `43cd500` | `evidence` | R01 | — | — | — | — | **mock integration** |
| F19 Mathematical error detection | A3, A2 | `d4ac3ea`, `43cd500` | `math`, `workflows` W3, `evidence` | C03 (regression), W3 strict | — | — | — | — | **mock integration** |
| F20 Step-by-step verification | A3, A2 | as above | as above | C03, P09 | — | — | — | — | **mock integration** |
| F21 Adaptive tutor | A2, A4 | `43cd500`, `eedd9f5` | `study`, `study2`: modes, leak guard (L01 fixed) | Tutoring sessions not wired across pages (CP4) | A6 | Study contract (no session id) | — | — | **mock integration** (single page) |
| F22 Physics problem solving | A3 | `d4ac3ea` | `physics`, `physics2` (independent oracles) | **P01 (blocking)**, P07, P08, P09 | — | `SubjectSolver` | — | — | **mock integration** |
| F23 Units and dimensions | A3 | `d4ac3ea` | `physics` (P03 and P05 fixed) | P08 | — | — | — | — | **mock integration** |
| F24 Scientific diagrams | A2, A3 | `43cd500`, `d4ac3ea` | `render2` | G01, G02 | — | No `figures` field | — | Rendering | **component** |
| F25 Biology assistant | A3 | `d4ac3ea` | `biology`, `biology2`; human content-review checklist (not performed) | B02, B03, B04, I01 (label) | — | Provenance labels (I01) | — | — | **mock integration**; educational accuracy **not** reviewed by a teacher |
| F26 Study modes | A2 | `43cd500` | `study`, `study2`, `evidence` | C05 (regression), C03 | A6 | — | — | — | **mock integration** |
| F27 Learning memory | A4 | `eedd9f5` | `study2`, `concurrency2`: off by default, deletion, races, stale revisions, retention | Flow never calls `record` (CP4) | A6 (S6-E\*) | Study contract; cross-process compare-and-set (A1) | Storage (Cat. 4) | — | **component** |
| F28 Targeted practice | A4 | `eedd9f5` | `study2`: weakness after ≥ 4 attempts | `weakTopics` not used by the flow (CP4) | — | — | — | — | **component** |
| F29 Flashcards | A4 | `eedd9f5` | `study2`: unique fronts, confident sources only | Not wired to the tablet (CP4) | — | — | — | — | **component** |
| F30 Curriculum awareness | A4 | `eedd9f5` | — | — | — | — | — | — | **none** (A4's own tests only) |

## Cross-cutting workflows

| Workflow | Agent(s) | Commit(s) | Independent coverage | Open defects | Sec. dep. | Contract dep. | Win. | Phys. | Status |
|---|---|---|---|---|---|---|---|---|---|
| Activation, lock, epoch | A2 (A6) | `43cd500` | `activation`, `stateMachine`, `concurrency2` (J02 fixed, epoch fixed) | — | A6 lock review | Lifecycle (A5) | Store atomicity | — | **mock integration** |
| Delivery, reconciliation, recovery | A2 (A1) | `43cd500` | `recovery`, `faultInjection`, `concurrency2`, `endurance2`: 2,000 requests, no duplicate | D01; owner backlog observation | A6 S6-I\* | `reconcile` semantics (A5, A1) | Atomic `putIfAbsent` (K-1) | B3, one upload | **mock integration** |
| Recognition ensemble | A2 (A8 research) | `43cd500` | `recognition2` (X05 fixed) | X01–X04 | — | — | — | Real handwriting | **mock integration** |
| PDF composition and rendering | A2 | `43cd500` | `render2` (independent reader), `compose` | G02, C01, C02, I01 (label) | — | — | — | Tablet readability (Cat. 6) | **mock integration** (structure only) |
| Private storage | A1 | `be2bd55` | — (Linux refuses by design) | — | A6 | — | Cat. 4 | — | **component** (A1's own, Windows) |
| USB discovery and listing | A1 | `be2bd55` | — | — | A6 | — | Cat. 1, 2 | Done by A1 (B1) | **physical prototype** (listing only) |
| PDF export (B2/E2) | A1 | `be2bd55` | — | — | A6 | — | Cat. 3 | E2, not authorized | **component** |
| Upload (B3) | A1 | — | Mock only | — | A6 | `idempotentUploads` false | Cat. 5 | B3, not authorized | **none** physically |
| Real local model | A2 kit | `43cd500` | Scripted models only | — | A6 prompt injection | — | Cat. 7 | — | **none** with a real model |
| Reproducibility | A9 | this branch | `endurance2` L (seeds, clocks, time zones), `propertyRunner` | — | — | — | — | — | verified on Linux only |

**No row is at daily use or production.**

## Gates to "release-ready" (Agent 9's view; the decision is ChatGPT's and the owner's)

1. R9-P01 and R9-M07 fixed and re-verified by the identical tests, with no wrong value ever labelled verified. The regressions R9-C03 and R9-C05 also fixed.
2. The pending integrations (CP4) are wired, or explicitly descoped by the owner.
3. Windows categories 1, 3, 4, 5, 6, 7 and 8 have evidence (see [R92-WINDOWS-HANDOFF.md](R92-WINDOWS-HANDOFF.md)). Biology content reviewed by a qualified person (see [BIOLOGY-CONTENT-REVIEW-CHECKLIST.md](BIOLOGY-CONTENT-REVIEW-CHECKLIST.md)).
4. Agent 5's and Agent 6's registers reconciled at their current heads. Agent 9 did not re-run them in CP6.
