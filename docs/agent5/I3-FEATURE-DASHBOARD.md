# I3 — 30-feature readiness dashboard (section H)

Agent 5, 2026-12-15. Status scale (in order): Not started · Research complete · Design complete · Isolated implementation · Isolated tests passing · Shared contracts pending · Mock integration verified · Windows verification complete · Physical verification complete · Personal-use readiness.

How the column is assigned:
- **Status** is the highest stage reached at the I3 heads.
- A reference-model pass never raises a status.
- "Isolated tests passing" means the owning branch's own tests pass. A known open defect is shown in the next column, and it stops the feature from moving further.
- **No feature has reached "Mock integration verified".** Agent 2's production activation and delivery still fail the I3 adapters (D-01, D-03, D-04, D-16, D-20), so nothing passes the gate to mock integration.

| F | Feature | Owner | Status | Open defects / pending | Next gate |
|---|---|---|---|---|---|
| F01 | Handwritten AI chatbot | A2 | Shared contracts pending | D-01, D-03, D-04, D-16, D-20; P2, P3, P4, P7 | A2 fixes; production pipeline must pass the a2 adapters |
| F02 | Note summarization | A4 (+A2) | Isolated tests passing (extractive only) | LLM summary not built; P7 | P7, recognition |
| F03 | Study guide generation | A4 | Shared contracts pending | P1 roles, P6 | P1 |
| F04 | Mathematical explanations | A3 | Shared contracts pending | production solver passes the mock E2E solve stage; P1 roles, P5 | P5 |
| F05 | Practice exam generation | A4 | Shared contracts pending | paper has no key (pass); contract `PracticeExam` carries answers inline | P6 split |
| F06 | Intelligent notebook search | A2 (later) | Not started | needs owner scope (A11) | — |
| F07 | AI-generated templates | A11 (later) | Not started | — | — |
| F08 | Wireless connectivity | A1 (later) | Not started (research pending) | owner approval | research |
| F09 | Command hub integration | A11 (later) | Not started | — | — |
| F10 | Personal assistant integration | A11 (later) | Not started | — | — |
| F11 | Knowledge base integration | A11 (later) | Not started | — | — |
| F12 | Equals-sign detection | A3 (+A2) | Isolated implementation (partial) | **D-07**: trailing `=` refused; automatic mode not built | A3 fix |
| F13 | Mathematical graphing | A3 + A2 | Shared contracts pending | P1 visuals, P5 `VisualData`; hint-mode plots leak (D-05) | P1/P5 |
| F14 | Handwritten variables | A3 | Isolated tests passing | context assembly | integration test |
| F15 | Live inline answers | A1/A2 | Isolated implementation (interim PDF) | native = research | physical B3 |
| F16 | Automatic recalculation | A3 | Not started | opt-in design | — |
| F17 | Context-aware question understanding | A2 | Shared contracts pending | D-17 memory keyed by run-local handle; P3 | P3 |
| F18 | Automatic subject recognition | A2 (+A3) | Isolated tests passing | single routing owner | integration test |
| F19 | Mathematical error detection | A3 (+A4) | Isolated tests passing | **D-06** corrected value leaked under hints-first | A3 fix |
| F20 | Step-by-step work verification | A3 | Isolated tests passing | real-handwriting step segmentation (A8 research) | recognition |
| F21 | Adaptive AI tutor | A4 | Isolated tests passing | **D-05, D-19** hint leakage | A4 fix, P6 |
| F22 | Physics problem solving | A3 | Isolated tests passing | Agent 9 reliability todos | A9 gate |
| F23 | Units and dimensional analysis | A3 | Isolated tests passing | — | integration test |
| F24 | Scientific diagrams | A3 + A2 | Isolated implementation | A2 renders figures since `a530cf2`; P1 visuals | P1 |
| F25 | Biology AI assistant | A3 | Isolated tests passing (curated coverage only) | LLM path with ai-generated label, P1 provenance | P1, P7 |
| F26 | Multiple study modes | A4 (+A3) | Shared contracts pending | two policy implementations → one (P6) | P6 |
| F27 | Learning memory | A4 | Isolated tests passing | off by default (pass); D-08 deletion/opt-in gaps; P2 tombstones | A4 fix, P2 |
| F28 | Targeted practice | A4 | Isolated tests passing | memory integration | P2 |
| F29 | Flashcard generation | A4 | Isolated tests passing | D-08 decks outside opt-in | A4 fix |
| F30 | Curriculum and class-note awareness | A4 | Isolated tests passing | provenance (P1) | P1 |

**Summary:**

| Status | Count |
|---|---|
| Not started | 7 (F06–F11, F16) |
| Isolated implementation | 3 (F12, F15, F24) |
| Isolated tests passing | 13 |
| Shared contracts pending | 7 |
| Mock integration verified or beyond | 0 |
| Personal use | 0 |

Agent 10's UX design (`7606ee8`) covers subject, study, tutoring, exam, memory, locking and response layouts. It is design input, not a change of status.
