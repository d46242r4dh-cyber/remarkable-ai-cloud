# Agent 9 R9.3 §M: 30-feature acceptance matrix

## Basis

**Date:** 2026-12-15.

**Review cutoff (R9.3 CP1, used for CP2–CP5):** tree comb4, which is main `ed69d20` plus:
- A1 `be2bd55`
- A2 `43cd500`
- A3 `97f58d7`
- A4 `47ec426`
- A11 `8ed6093`

**Later heads, reported separately in CP6:** tree comb5, which is main plus:
- A1 `31604ef`
- A2 `73e4584`
- A3 `81bf1bb`
- A4 `47ec426`
- A11 `2f8deef`

Commits made after the cutoff move **no** level here unless Agent 9 reproduced the change; those reproductions are listed in [R93-FINAL-REPORT.md](R93-FINAL-REPORT.md) §3.

The feature definitions come from `docs/FEATURES.md` (F01–F30). Synthetic data and mocks only.

**Levels**, cumulative left to right. A level is marked only with evidence; an owner's or an agent's claim alone never marks a level.

| Level | Meaning | Whose evidence |
|---|---|---|
| **D** Design complete | Requirements and design documented and agreed | Project documents |
| **S** Synthetic prototype | Code exists and runs on synthetic data | The owning agent |
| **C** Component tested | The owning agent's own tests pass at the head | The owning agent (Agent 9 ran them in the full suite) |
| **V** Independently verified | Agent 9's own tests, with independent oracles, pass at the cutoff, and no release-blocking defect is open | Agent 9 |
| **I** Integrated | Reachable through the A2 answer flow from a tablet command (mock device), verified by Agent 9 | Agent 9 |
| **W** Windows verified | The relevant suite or procedure has passed on the owner's Windows PC, as reported via ChatGPT | Agent 1 and the owner |
| **P** Physical tablet verified | Verified on the real tablet | Agent 1 and the owner |
| **R** Production ready | All of the above, plus owner release authorization | The owner |

**Cell notation:**

| Mark | Meaning |
|---|---|
| ● | met |
| ◐ | partially met (the scope is named in the notes) |
| ○ | not met |
| — | not applicable yet (deferred feature) |

**No feature is W, P or R.** The only physical evidence in the project is Agent 1's E2 PDF retrieval (`000d61e`, reported). It concerns the transport, not a feature row, and Agent 9 has not reproduced it.

## Features F01–F30

| Feature | D | S | C | V | I | W | P | R | Exact blockers (responsible agent) |
|---|---|---|---|---|---|---|---|---|---|
| F01 Handwritten AI chatbot | ● | ● | ● | ◐ | ● | ○ | ○ | ○ | R9-X01–X04 recognition context (A2); R01, C01, C02, C05 (A2); real recognition is E3 (A1); upload B3 (A1, owner authorization); a real local model (A2 kit, owner) |
| F02 Note summarization | ● | ● | ● | ○ | ○ | ○ | ○ | ○ | Not wired: the flow never calls `summarize` (A2); recognition of real notes (A1 E3) |
| F03 Study guide generation | ● | ● | ● | ○ | ○ | ○ | ○ | ○ | Not wired: `studyGuide` (A2) |
| F04 Mathematical explanations | ● | ● | ● | ◐ | ● | ○ | ○ | ○ | **R9-M10 and R9-M11 (release-blocking, A3)**; G02 symbol substitution (A2); readability L4 (owner) |
| F05 Practice exams + separate keys | ● | ● | ● | ◐ | ◐ | ○ | ○ | ○ | R9-E01 empty topics (A2); answer key not wired to the tablet (A2) |
| F06 Notebook search | ● | ● | ● | ◐ | ○ | ○ | ○ | ○ | Prototype only (A11 searchV2; v3 and SQLite after the cutoff); not wired; indexing of real recognized pages (A1, A2) |
| F07 Templates | ● | ● | ● | ◐ | ○ | ○ | ○ | ○ | Prototype only (A11 templatesV2; command safety verified against A2's detector); tablet file writes need approval (owner) |
| F08 Wireless | ◐ | ○ | ○ | — | — | — | — | — | Deferred; research only (A1/A11) |
| F09 Command hub | ◐ | ◐ | ◐ | ◐ | — | — | — | — | Deferred. The A11 gateway prototype is disabled (verified); no external project accessed |
| F10 Personal assistant | ◐ | ◐ | ◐ | ◐ | — | — | — | — | As F09 |
| F11 Knowledge base | ◐ | ◐ | ◐ | ◐ | — | — | — | — | As F09 |
| F12 Equals-sign detection | ● | ● | ● | ◐ | ◐ | ○ | ○ | ○ | Manual (ANSWER) path integrated; the A11 classifier is a prototype; automatic mode **disabled** (verified, exhaustive); real handwriting (A1 E3) |
| F13 Mathematical graphing | ● | ● | ● | ◐ | ◐ | ○ | ○ | ○ | R9-G01: no figure producer in the flow (A2/A3); readability (owner) |
| F14 Handwritten variables | ● | ● | ● | ◐ | ● | ○ | ○ | ○ | R9-X02 (A2); cross-page definitions give a clarification (verified); A11 variable report is a prototype |
| F15 Live inline answers | ● | ◐ | ◐ | ◐ | ○ | ○ | ○ | ○ | Interim PDF integrated. The annotated-copy prototype (A11) leaves the original unchanged (verified); not wired; native inline is research (A1) |
| F16 Automatic recalculation | ● | ◐ | ◐ | ◐ | ○ | ○ | ○ | ○ | Prototype; automatic mode **disabled** (verified, 2^8 contexts); not wired (A2, A11) |
| F17 Context-aware understanding | ● | ● | ● | ◐ | ● | ○ | ○ | ○ | R9-X03, X04 (A2). Agreement between two mock recognizers is not proof (limitation, CP3) |
| F18 Subject recognition | ● | ● | ● | ◐ | ● | ○ | ○ | ○ | R01 (A2) |
| F19 Mathematical error detection | ● | ● | ● | ◐ | ● | ○ | ○ | ○ | **R9-M11 (release-blocking, A3)**; C03 (A2) |
| F20 Step-by-step verification | ● | ● | ● | ◐ | ● | ○ | ○ | ○ | C03 (A2); P09 and S6-G14 pass at the later heads (A3 `81bf1bb`, A2 `73e4584`) |
| F21 Adaptive tutor | ● | ● | ● | ◐ | ◐ | ○ | ○ | ○ | **R9-L02 (High, A2)**; tutoring across pages not wired (A2) |
| F22 Physics problem solving | ● | ● | ● | ◐ | ● | ○ | ○ | ○ | **R9-P01 (release-blocking, A3)**: at the later head A3 `81bf1bb`, 3 of the 4 P01h phrasings and P01d, P01g, P07, P08 and P09 pass Agent 9's unchanged tests, but "velocity changes from 2 m/s to 5 m/s … Calculate the momentum change" is still answered p = 20 kg·m/s, verified (independent: 12), and P01i still fails |
| F23 Units and dimensions | ● | ● | ● | ◐ | ● | ○ | ○ | ○ | R9-P01 class; P08 (A3); km/h conversion refused honestly (UF) |
| F24 Scientific diagrams | ● | ● | ● | ◐ | ◐ | ○ | ○ | ○ | R9-G01, G02 (A2/A3); readability (owner) |
| F25 Biology assistant | ● | ● | ● | ◐ | ● | ○ | ○ | ○ | R9-B05, B06, B02 adjacent still fail at A3 `81bf1bb` (B02, B03 and B04 pass there); **no qualified teacher review** (owner); I01 label (A2) |
| F26 Study modes | ● | ● | ● | ◐ | ● | ○ | ○ | ○ | **R9-L02 (A2)**; C05 (A2); paraphrase is a residual limitation |
| F27 Learning memory | ● | ● | ● | ◐ | ○ | ○ | ○ | ○ | Not wired (`record`, A2); cross-process compare-and-set (A1 versioned store, specified in CP5) |
| F28 Targeted practice | ● | ● | ● | ◐ | ○ | ○ | ○ | ○ | `weakTopics` not wired (A2) |
| F29 Flashcards | ● | ● | ● | ◐ | ○ | ○ | ○ | ○ | Not wired to the tablet (A2) |
| F30 Curriculum awareness | ● | ◐ | ◐ | ○ | ○ | ○ | ○ | ○ | No independent test; curriculum alignment **not** claimed; the A11 grant and context prototype is not wired |

**Totals (no percentage is given, by design):**

| Level | Fully met (●) | Partially met (◐) |
|---|---|---|
| V | 0 | 25 |
| I | 9 | 6 |
| W, P, R | 0 | 0 |

No feature is fully independently verified: every implemented feature has either an open defect or an unverified dependency.

## Cross-cutting workflows

| Workflow | V | I | W | P | Notes |
|---|---|---|---|---|---|
| Activation, lock, epoch | ◐ | ● | ○ | ○ | CP4 invariants: missing lock record (with control), lock during composition, late reply. Cross-process: specified only |
| Delivery and owner-approved retry | ◐ | ● | ○ | ○ | 5,000-request mock workloads; no duplicate; absent ≠ failed preserved; owner intervention ≈ ambiguous-absent rate |
| PDF rendering | ◐ | ● | ○ | ○ | Structure and text only; G02, C01, C02 open; readability is not claimed |
| PDF retrieval (E2) | ○ | — | reported | reported | A1 `000d61e` (owner-authorized); not reproduced by Agent 9 |
| Private storage | ○ | — | reported | — | A1 `2dcd6e1` activated behind `productionGate`; Linux refuses by design |
