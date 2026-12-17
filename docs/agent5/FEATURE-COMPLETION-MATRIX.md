# I1-H: Feature completion matrix (F01–F30)

**Author:** Agent 5 · **Date:** 2026-12-15 · Branch heads: A1 `9b552bf`, A2 `9f9a6d2`, A3 `8f90121`, A4 `850279f`.

**Status scale:** Not started · Design only · Mock implementation · Implemented in isolation · Tested in isolation · Integrated · Physically verified · Blocked or feasibility unconfirmed.
"Tested in isolation" means automated tests on the owning branch pass in the cloud [V]; it says nothing about real handwriting. **No feature is Integrated or Physically verified.** No percentages are given.

| ID | Feature | Owner | Current evidence | Implementation | Tests | Integration | Physical | Remaining dependencies | Next milestone |
|---|---|---|---|---|---|---|---|---|---|
| F01 | Handwritten AI chatbot | A2 | chatbot, answer flow, prompt budgeting, output validation over `LlmProvider`; synthetic recognizer only | Tested in isolation (stub LLM, synthetic recognition) | A2 suite passes | Not integrated | Not verified | real recognizer; Ollama provider; upload | synthetic E2E on integration branch |
| F02 | Note summarization | A4 (+A2) | A4 `summarize` = deterministic quick-revision extraction, no LLM summary | Implemented in isolation (extractive) | A4 suite passes | No | No | recognition of real notes; LLM summary path | decide extractive vs LLM; contract use |
| F03 | Study guide generation | A4 | `studyGuide.ts`, 5 formats, source-tagged | Tested in isolation | passes | No | No | composition into PDF (A2) | A2 renders guide sections |
| F04 | Mathematical explanations | A3 | deterministic steps, concepts, alternatives; LLM explanation not wired | Tested in isolation | passes | No | No | A2 engine-wins composition | integration test A2→A3 |
| F05 | Practice exam generation | A4 | paper and key as separate objects, deterministic grading; contract puts answers inline | Tested in isolation | passes | No | No | split contract (item 17); two PDFs | contract C5 |
| F06 | Intelligent notebook search | A2 (later) | nothing | Not started | — | — | — | indexing, SQLite approval | after B5 |
| F07 | AI-generated templates | — (later) | nothing | Not started | — | — | — | PDF templates; native needs approval | after B5 |
| F08 | Wireless connectivity | A1 (later) | spec: USB only, research item | Blocked or feasibility unconfirmed | — | — | — | research; approvals | research note only |
| F09 | Command hub integration | — (later) | deferred by spec | Not started (design only in spec) | — | — | — | owner approval | after B5 |
| F10 | Personal assistant integration | — (later) | deferred | Not started | — | — | — | owner approval | after B5 |
| F11 | Knowledge base integration | — (later) | deferred | Not started | — | — | — | owner approval | after B5 |
| F12 | Equals-sign detection | A3 (+A2) | manual evaluation works; **trailing `=` refused (A5 probe)**; automatic mode not built (disabled by default) | Implemented in isolation (manual, partial) | passes, but gap untested | No | No | trailing `=` support; recognition | A3 fix + test |
| F13 | Mathematical graphing | A3 + A2 | graph data (A3) and vector plots in PDF (A2) | Tested in isolation (both halves separately) | passes | No | No | `visuals` contract (item 10) | renderer conformance test |
| F14 | Handwritten variables | A3 | variables read from request context; source tags ignored | Implemented in isolation (simple) | passes | No | No | context assembly (A2) | integration test with context |
| F15 | Live inline answers | A1/A2 | interim response PDF only (A2); native = research | Interim: Implemented in isolation; native: Blocked or feasibility unconfirmed | interim passes | No | No | upload (B3); native research | B3/B5 |
| F16 | Automatic recalculation | A3 | not implemented (opt-in, disabled by default) | Not started | — | — | — | change detection + approval | after B5 |
| F17 | Context-aware question understanding | A2 | context extraction, earlier pages, conversation memory | Tested in isolation | passes | No | No | real recognition; stable identity for memory | C1/C2 |
| F18 | Automatic subject recognition | A2 (+A3 `canHandle`) | keyword subject classifier; never triggers anything | Tested in isolation | passes | No | No | single routing owner | integration test |
| F19 | Mathematical error detection | A3 (+A4) | `check.ts`, 12 error kinds; hints-first leak found | Tested in isolation | passes; leak untested | No | No | findings contract; leak fix | A3 fix + C4 |
| F20 | Step-by-step work verification | A3 | line-by-line check (✓/✗) on synthetic lines | Tested in isolation | passes | No | No | step segmentation of real handwriting (research per FEATURES) | recognition spike |
| F21 | Adaptive AI tutor | A4 | adaptive strategy + guided sessions (state machine) | Tested in isolation (Batch 2 partial) | passes; leaks found | No | No | authorization contract; leak fixes | A4 fixes + C5 |
| F22 | Physics problem solving | A3 | ~26 formulas, known/unknown extraction, chaining | Tested in isolation | passes | No | No | chained-equality parsing fix | A3 batch 2 |
| F23 | Units and dimensional analysis | A3 | SI dimensions, prefixes, sig figs, unit-error detection (in-house, not math.js) | Tested in isolation | passes | No | No | — | integration test |
| F24 | Scientific diagrams | A3 + A2 | diagram data (force, flowchart, cycle, structure) rendered **as text only** | Implemented in isolation (data only) | passes | No | No | `visuals` contract + renderer | C4 + A2 renderer |
| F25 | Biology AI assistant | A3 | curated knowledge, Punnett squares, misconceptions; no LLM | Tested in isolation (curated coverage only) | passes | No | No | LLM path for out-of-coverage questions, labelled ai-generated | provenance contract |
| F26 | Multiple study modes | A4 (+A3) | all 7 modes + step-by-step; two policy implementations (A3 and A4) | Tested in isolation | passes | No | No | single mode policy (item 13) | C5 |
| F27 | Learning memory | A4 | opt-in, off by default, viewable, deletable, bounded; decks escape opt-in | Tested in isolation | passes | No | No | production store; privacy fixes | A4 fixes |
| F28 | Targeted practice | A4 | weakness analysis + practice | Tested in isolation | passes | No | No | memory integration | — |
| F29 | Flashcard generation | A4 | 7 kinds + SM-2 SRS | Tested in isolation | passes | No | No | PDF rendering; opt-in fix | A4 fixes |
| F30 | Curriculum and class-note awareness | A4 | synthetic curricula, note extraction with source labels; minor mislabel of memory items | Tested in isolation | passes | No | No | supplied materials (owner), provenance contract | C5 |

**Foundation (not a feature, but gating all of them):** USB listing — implemented, root listing physically verified manually [R]; nested listing, export, upload — Blocked or feasibility unconfirmed until B1–B3; handwriting recognition — **Mock implementation** only, feasibility unconfirmed.
