# I4: 30-feature readiness dashboard (Part I)

Agent 5, 2026-12-15. This supersedes I3-FEATURE-DASHBOARD.

**Status scale:** Planned · Research completed · Reference implementation tested · Isolated production implementation tested · Mock integration verified · Windows verified · Physically verified · Release ready.

**How the status column is assigned:**
- "Isolated production implementation tested" means the owner's own production code passes its own suite on its branch. A known open defect does not demote a feature, but it blocks promotion and is listed.
- "Reference implementation tested" means only a reference model, fixture or prototype exists and passes (Agent 5 fixtures, Agent 11 prototypes). **It is never counted as production progress.**
- **Nothing is at Mock integration verified or beyond.** The gate (K-mock-production) needs Agent 2's production activation and delivery to pass the adapters.

| F | Feature | Owner | Status | Evidence | Blocks promotion |
|---|---|---|---|---|---|
| F01 | Handwritten AI chatbot | A2 | Isolated production implementation tested | A2 suite; `a2.compat` 22/37 | D-01, D-03, D-04, D-16, D-20, D-22, D-23; P2–P4 |
| F02 | Note summarization | A4 (+A2) | Isolated production implementation tested (extractive) | A4 suite | LLM summary absent; P7 |
| F03 | Study guide generation | A4 | Isolated production implementation tested | A4 suite | P1 roles |
| F04 | Mathematical explanations | A3 | Isolated production implementation tested | A3 suite; production solver in mock E2E | P5 labels |
| F05 | Practice exam generation | A4 (+A2) | Isolated production implementation tested | `authorization.compat` 9 passes (no key in paper); A2 composes papers with a leak check | contract `PracticeExam` carries answers inline (P6) |
| F06 | Intelligent notebook search | A11 | Reference implementation tested (prototype) | `prototypes/agent11/notebookSearch.ts` | P2, P3, owner scope |
| F07 | AI-generated templates | A11 | Reference implementation tested (prototype) | `prototypes/agent11/templates.ts` | P1 extension, owner scope |
| F08 | Wireless connectivity | A11/A1 | Research completed | Agent 11 EXTERNAL-EVIDENCE: no official API | not authorized |
| F09 | Command hub integration | A11 | Planned | — | owner scope |
| F10 | Personal assistant integration | A11 | Planned | — | owner scope |
| F11 | Knowledge base integration | A11 | Planned | — | owner scope |
| F12 | Equals-sign detection | A3 (+A2, A11) | Isolated production implementation tested (manual evaluation only) | A3 suite; Agent 5 reference `evaluateExact`; A11 `equalsClassifier` | **D-07** trailing `=` |
| F13 | Mathematical graphing | A3 + A2 | Isolated production implementation tested | A3 visual adapters; A2 figure rendering | P1 visuals |
| F14 | Handwritten variables | A3 (+A11) | Isolated production implementation tested (simple) | A3 suite; A11 `variables` prototype | P5 variables input |
| F15 | Live inline answers | A1/A2 | Isolated production implementation tested (interim PDF); native = Research completed | A2 renderer; A11 evidence | native not supported |
| F16 | Automatic recalculation | A11 | Reference implementation tested (prototype; always refuses delivery) | `dependencyGraph.ts` | P4 extension, owner |
| F17 | Context-aware question understanding | A2 | Isolated production implementation tested | A2 suite | D-17, P3, P7 |
| F18 | Automatic subject recognition | A2 | Isolated production implementation tested | A2 suite | — |
| F19 | Mathematical error detection | A3 | Isolated production implementation tested | A3 suite; `authorization.compat` 5 | **D-06** |
| F20 | Step-by-step work verification | A3 | Isolated production implementation tested | A3 suite | real-handwriting segmentation (A8) |
| F21 | Adaptive AI tutor | A4 | Isolated production implementation tested | `authorization.compat` 6–8 **pass at `3c1cffb`** | A2 policy D-19, D-24, D-25; Agent 6 confirmation; P6 |
| F22 | Physics problem solving | A3 | Isolated production implementation tested | A3 suite; Agent 9 physics | R9-P01 (Agent 9 todo); X-I4-1 |
| F23 | Units and dimensional analysis | A3 | Isolated production implementation tested | A3 suite | — |
| F24 | Scientific diagrams | A3 + A2 | Isolated production implementation tested | A2 figures `a530cf2`; A3 visual specs | P1 visuals |
| F25 | Biology AI assistant | A3 | Isolated production implementation tested (curated) | A3 suite | P1 provenance, P7 |
| F26 | Multiple study modes | A4 + A2 | Isolated production implementation tested | A4 batch 3; A2 study policy | three policies → one (P6) |
| F27 | Learning memory | A4 | Isolated production implementation tested | `authorization.compat` 10 passes | S6-G01..G05 (Agent 6, at `06c240d`); P2 tombstones |
| F28 | Targeted practice | A4 | Isolated production implementation tested | A4 suite | P2 |
| F29 | Flashcard generation | A4 | Isolated production implementation tested | A4 suite | S6-G01 decks outside opt-in |
| F30 | Curriculum and class-note awareness | A4 | Isolated production implementation tested | A4 suite | P1 provenance |

**Totals:**

| Status | Count |
|---|---|
| Planned | 3 (F09–F11) |
| Research completed | 1 (F08) |
| Reference implementation tested | 3 (F06, F07, F16) |
| Isolated production implementation tested | 23 |
| Mock integration verified | **0** |
| Windows verified | **0** |
| Physically verified | **0** |
| Release ready | **0** |

**The first deterministic arithmetic prototype** (F01 + F12 via ANSWER) needs:
1. D-01, D-03, D-04, D-16, D-20 and D-22 fixed (A2), and D-07 fixed (A3);
2. P3, P2 and P4;
3. CP4 mock integration;
4. CP5 Windows;
5. physical evidence (H-25, H-29).

It does **not** need Ollama, or any F06–F11 or F16 work.
