# I5: 30-feature readiness dashboard (Part K)

Agent 5, 2026-12-15. Supersedes I4-FEATURE-DASHBOARD.

**Heads:** A1 `be2bd55`, A2 `3157df8`, A3 `03a3231`, A4 `0b4ae66`, A6 `fee2c9f`, A7 `ed7ca0b`, A8 `f6d0940`, A9 `a6ec2e0`, A10 `7564e67`, A11 `d2cc2a6`.

**Rules:**
- **Overall completion is not computed from component counts.** Each column is an independent status, and the totals below are counts per status, never a percentage of the project.
- Reference evidence (Agent 5 models and fixtures, Agent 11 prototypes) is **never** production evidence.
- **Security** sign-off belongs to Agent 6 and **reliability** sign-off to Agent 9. Agent 5 records only whether a sign-off exists.
- "Integration" means mock integration through the real production modules (CP0/CP1). No feature has passed it, because no integration branch exists.

**Column values:**

| Column | Values |
|---|---|
| Capability | `—` none · `R` research · `Ref` reference/prototype only · `Iso` isolated production tested |
| Integration | `none` · `compat` (Agent 5 compatibility adapters pass against the production head) · `compat-partial` |
| Security / Reliability | `none` (no sign-off) · `open: <ids>` (findings open) |
| Windows / Physical | `n/v` not verified · `n/a` |

| F | Feature | Agent | Implementation commit | Capability | Reference evidence | Production evidence | Integration | Security | Reliability | Windows | Physical | Blockers |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| F01 | Handwritten AI chatbot | A2 | `3157df8` | Iso | `activation.test.ts`, `lifecycle.test.ts` | A2 suite; `a2.compat` 31/37; `a2polling` 9/9 | compat-partial | none (closures await A6) | none | n/v | n/v | D-23 (OD-1); D-01 residual (page-0 gap); D-16 vocabulary; P2–P4; X-I5-1/2 |
| F02 | Note summarization | A4 (+A2) | `0b4ae66` | Iso (extractive) | — | A4 suite | none | none | none | n/v | n/v | LLM summary absent; P7 (OD-6) |
| F03 | Study guide generation | A4 | `0b4ae66` | Iso | — | A4 suite | none | none | none | n/v | n/v | P1 roles |
| F04 | Mathematical explanations | A3 | `03a3231` | Iso | `contracts.test.ts` P5 | A3 suite; `authorization.compat` 2–5 | compat | none | none | n/a | n/v | P5 labels |
| F05 | Practice exam generation | A4 (+A2) | `0b4ae66` | Iso | — | `authorization.compat` 9 (no key in paper) | compat (key separation) | none | none | n/v | n/v | P6 answer-key object |
| F06 | Intelligent notebook search | A11 | `d2cc2a6` (prototype) | Ref | `prototypes/agent11/notebookSearch.ts` | — | none | none | none | n/v | n/v | P2, P3 `pageKey`, SQLite not authorized |
| F07 | AI-generated templates | A11 | `d2cc2a6` (prototype) | Ref | `templates.ts` | — | none | none | none | n/v | n/v | native templates class 6; B3 |
| F08 | Wireless connectivity | A11/A1 | — | R | A11 WIRELESS research | — | none | none | none | n/v | n/v | not authorized |
| F09 | Command hub integration | A11 | — | Ref (contract on paper) | `integrationEnvelope.ts` | — | none | none | none | n/a | n/a | owner scope; IR-1..10 |
| F10 | Personal assistant integration | A11 | — | Ref | `integrationEnvelope.ts` | — | none | none | none | n/a | n/a | owner scope |
| F11 | Knowledge base integration | A11 | — | Ref | `integrationEnvelope.ts` | — | none | none | none | n/a | n/a | owner scope |
| F12 | Equals-sign detection | A3 (+A2, A11) | `03a3231` | Iso (manual, under ANSWER) | `evaluateExact`; A11 `equalsClassifier` | `authorization.compat` 4 passes (D-07 corrected) | compat | none | none | n/a | n/v | automatic mode not authorized; A8 `=`/`-` |
| F13 | Mathematical graphing | A3 + A2 | `03a3231`, `3157df8` | Iso | — | A3 visual adapters; A2 figures | none | none | none | n/a | n/v | P1 figures (A2 P-5 / A3 VisualSpec) |
| F14 | Handwritten variables | A3 (+A11) | `03a3231` | Iso (simple) | A11 `variables.ts` | A3 suite | none | none | none | n/a | n/v | P5 variables input |
| F15 | Live inline answers | A1/A2 | `3157df8` (interim PDF) | Iso (interim PDF); native R | A11 NATIVE-INLINE | A2 renderer | none | none | none | n/v | n/v | B3 upload; native writes not authorized |
| F16 | Automatic recalculation | A11 | prototype | Ref | `dependencyGraph.ts` | — | none | none | none | n/a | n/v | B4, F14; owner |
| F17 | Context-aware understanding | A2 | `3157df8` | Iso | A11 context prototype | A2 suite; `hintpolicy` [flow] memory | compat-partial (memory) | none | none | n/a | n/v | D-17; P3 memory keys; P7 |
| F18 | Automatic subject recognition | A2 | `3157df8` | Iso | — | A2 suite | none | none | none | n/a | n/v | — |
| F19 | Mathematical error detection | A3 | `03a3231` | Iso | — | `authorization.compat` 1, 5 pass (D-06 A3 corrected) | compat | none | none | n/a | n/v | D-06 in A2 policy (#16c) |
| F20 | Step-by-step work verification | A3 | `03a3231` | Iso | — | A3 suite | none | none | none | n/a | n/v | A8 step segmentation; A9 R9-M01 |
| F21 | Adaptive AI tutor | A4 | `0b4ae66` | Iso | `contracts.test.ts` P6 | `authorization.compat` 6–8; `hintpolicy` [a4] 4/4 | compat | none (A6 P6 sign-off mandatory) | none | n/a | n/v | A2 policy D-19, D-24, D-25, D-28; P6 unification |
| F22 | Physics problem solving | A3 | `03a3231` | Iso | — | `a3science` 5/6 | compat-partial | none | none | n/a | n/v | **D-29** |
| F23 | Units and dimensional analysis | A3 | `03a3231` | Iso | — | A3 suite | none | none | none | n/a | n/v | — |
| F24 | Scientific diagrams | A3 + A2 | `03a3231`, `3157df8` | Iso | — | A3 `render.ts` hint-leak guard (no adapter yet) | none | none | none | n/a | n/v | P1 figures |
| F25 | Biology assistant | A3 | `03a3231` | Iso (curated) | — | A3 suite (R9-B01 at `76b478c`) | none | none | none | n/a | n/v | P1 `curated-knowledge`; R9-I01 |
| F26 | Multiple study modes | A4 + A2 | `0b4ae66`, `3157df8` | Iso | `contracts.test.ts` P6 | `a2study` 14/22; `hintpolicy` 16/21 | compat-partial | none | none | n/a | n/v | three policies → one (P6); A2 D-19/24/25/28 |
| F27 | Learning memory | A4 | `0b4ae66` | Iso | `versionedStore.test.ts` (purge) | `authorization.compat` 10 | compat | none | none | n/v | n/v | P2 C5 retention 1 + `purgeOlder` (S6-G10) |
| F28 | Targeted practice | A4 | `0b4ae66` | Iso | — | A4 suite | none | none | none | n/v | n/v | P2 |
| F29 | Flashcard generation | A4 | `0b4ae66` | Iso | — | A4 suite | none | none | none | n/v | n/v | S6-G01 |
| F30 | Curriculum awareness | A4 | `0b4ae66` | Iso | — | A4 suite | none | none | none | n/v | n/v | P1 provenance |

## Counts per status (not a completion figure)

| Status | Count | Features |
|---|---|---|
| Research only | 1 | F08 |
| Reference or prototype only | 6 | F06, F07, F09, F10, F11, F16 (F15 native is research; F15 counts under Iso for its interim PDF path) |
| Isolated production implementation tested | 23 | F01–F05, F12–F15, F17–F30 |
| Agent 5 compatibility adapters pass (compat) | 6 | F04, F05, F12, F19, F21, F27 |
| Compatibility partial (some adapters fail) | 4 | F01, F17, F22, F26 |
| Mock integration verified (CP0/CP1) | **0** | — |
| Security signed off (Agent 6) | **0** | — |
| Reliability signed off (Agent 9) | **0** | — |
| Windows verified | **0** | — |
| Physically verified | **0** | — |
| Release ready | **0** | — |

**Changes since I4:**
- **F01:** Agent 2 corrected D-01, D-03, D-04, D-20, D-22, D-26 and D-27; D-16 is safety-corrected.
- **F12 and F19:** Agent 3 corrected D-07 and its part of D-06.
- **F22:** D-29 is new.
- **F06–F11 and F16:** Agent 11 has finished its research.

None of these changes promotes a feature past "isolated", because no integration checkpoint has run.

**The first deterministic arithmetic prototype (F01 + F12 via ANSWER) now needs:**
1. D-23, decided by OD-1 and then implemented.
2. The D-01 page-gap residual closed.
3. P3, P2 and P4 approved and implemented.
4. CP1 passed.
5. Windows P2 evidence.
6. Physical evidence (H-25, H-32, H-33).
7. Agent 6 confirmation of the closures.

It does not need Ollama.
