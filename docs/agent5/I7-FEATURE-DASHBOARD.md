# I7: 30-feature readiness dashboard

Cutoff: the I7 heads (`I7-HEADS.md`). This refreshes `I6-FEATURE-DASHBOARD.md`, which is preserved.
Cells change only on Agent 5 evidence at the cutoff. Other agents' reports appear only in the blocker
column, marked as reports.

## Rules

- There is **no overall percentage**. Each column is an independent readiness level.
- Reference evidence (Agent 5 models, Agent 11 prototypes) is never production evidence.
- Security sign-off belongs to Agent 6 and reliability sign-off to Agent 9. Agent 5 records only
  whether a sign-off exists.
- Skips and TODOs are never counted as acceptance.

## Readiness levels

Each level has its own column.

| Level | Meaning | Values |
|---|---|---|
| Res | research done | ✓ · — |
| Ref | reference model or prototype exists | ✓ · — |
| Iso | isolated production implementation tested on its branch | ✓ · partial · — |
| Compat | Agent 5 compatibility adapters run against the production head | pass · partial · none |
| Mock | mock integration (CP0/CP1) verified | — for every feature (no integration branch exists) |
| Win | Windows verified | n/v · n/a |
| Phys | physically verified | n/v · n/a |
| Prod | production ready (all gates, sign-offs, owner approval) | — for every feature |

## The 30 features

| F | Feature | Agent | Res | Ref | Iso | Compat | Mock | Win | Phys | Prod | Open blockers at the cutoff |
|---|---|---|---|---|---|---|---|---|---|---|---|
| F01 | Handwritten AI chatbot | A2 | ✓ | ✓ | ✓ | partial (a2 32/37, a2polling 9/9, a2activation 7/8 + 2 TODO) | — | n/v | n/v | — | D-23 scope (OD-1); S6-D08 (OD-4b); D-16 vocabulary (OD-8); P2 store absent (N7-2); P3/P4; RC-1..RC-9; expected page count |
| F02 | Note summarization | A4 (+A2) | ✓ | — | ✓ (extractive) | none | — | n/v | n/v | — | LLM summary absent; OD-6 |
| F03 | Study guide generation | A4 | ✓ | — | ✓ | none | — | n/v | n/v | — | producer roles (I6-HINT-POLICY §2) |
| F04 | Mathematical explanations | A3 | ✓ | ✓ | ✓ | pass (authorization 2–5) | — | n/a | n/v | — | OD-10 labels; R9-M10 (A9 report) |
| F05 | Practice exam generation | A4 (+A2) | ✓ | — | ✓ | pass (key separation) | — | n/v | n/v | — | P6 answer-key object |
| F06 | Intelligent notebook search | A11 | ✓ | ✓ (search v2) | — | none | — | n/v | n/v | — | OD-12; P2 store; `pageKey` (I-1); SQLite not approved |
| F07 | AI-generated templates | A11 | ✓ | ✓ | — | none | — | n/v | n/v | — | delivery J-1..J-5; generated-document origin (H-38) |
| F08 | Wireless connectivity | A11/A1 | ✓ | — | — | none | — | n/v | n/v | — | not authorized |
| F09 | Command hub integration | A11 | ✓ | ✓ (envelope) | — | none | — | n/a | n/a | — | owner scope; outbound-only plan (I6-ADVANCED §2) |
| F10 | Personal assistant integration | A11 | ✓ | ✓ | — | none | — | n/a | n/a | — | owner scope |
| F11 | Knowledge base integration | A11 | ✓ | ✓ | — | none | — | n/a | n/a | — | owner scope; OD-12 |
| F12 | Equals-sign detection | A3 (+A2, A11) | ✓ | ✓ (R-7) | ✓ (manual, under ANSWER) | pass (authorization 4) | — | n/a | n/v | — | automatic mode not authorized (R-7) |
| F13 | Mathematical graphing | A3 + A2 | ✓ | — | ✓ | none | — | n/a | n/v | — | P1 figures |
| F14 | Handwritten variables | A3 (+A11) | ✓ | ✓ (R-6) | ✓ (simple) | none | — | n/a | n/v | — | `definitions?` proposal; conflicts → clarify |
| F15 | Live inline answers | A1/A2 | ✓ | ✓ (journalStore, durability) | ✓ (interim PDF) | none | — | n/v | n/v | — | upload evidence (physical, not authorized); OD-7; native writes not authorized |
| F16 | Automatic recalculation | A11 | ✓ | ✓ (R-7) | — | none | — | n/a | n/v | — | proposals only; never automatic |
| F17 | Context-aware understanding | A2 | ✓ | ✓ (context, recognitionCoverage) | ✓ | partial (memory, persistence pass) | — | n/a | n/v | — | P7 budget (OD-6); R-1..R-7; RC-1..RC-9; expected page count (H1-7) |
| F18 | Automatic subject recognition | A2 | ✓ | — | ✓ | none | — | n/a | n/v | — | — |
| F19 | Mathematical error detection | A3 | ✓ | — | ✓ | pass (authorization 1, 5) | — | n/a | n/v | — | R9-M11 (A9 report: a wrong student answer read as equations) |
| F20 | Step-by-step work verification | A3 | ✓ | — | ✓ | none | — | n/a | n/v | — | A8 step segmentation |
| F21 | Adaptive AI tutor | A4 | ✓ | ✓ (P6) | ✓ | pass (authorization 6–8; hintpolicy A4 4/4) | — | n/a | n/v | — | OD-5; Agent 6 P6 sign-off |
| F22 | Physics problem solving | A3 | ✓ | — | ✓ | partial (a3science 5/6, a3academic 10/12) | — | n/a | n/v | — | **D-29 reproduced at `81bf1bb`**; R9-P01 (A9 report); OD-10 |
| F23 | Units and dimensional analysis | A3 | ✓ | — | ✓ | pass (a3academic contradictory units) | — | n/a | n/v | — | — |
| F24 | Scientific diagrams | A3 + A2 | ✓ | — | ✓ | none | — | n/a | n/v | — | P1 figures |
| F25 | Biology assistant | A3 | ✓ | — | ✓ (curated) | none | — | n/a | n/v | — | OD-10 `curated` |
| F26 | Multiple study modes | A4 + A2 | ✓ | ✓ (P6) | ✓ | pass (a2study 22/22, hintpolicy 21/21, hintpolicy-i6 8/8) | — | n/a | n/v | — | OD-5; R9-L02 (A9 report) |
| F27 | Learning memory | A4 | ✓ | ✓ (storeContract, durability) | ✓ | pass (authorization 10) | — | n/v | n/v | — | P2 VersionedStore absent at A1 (N7-2); OD-9; delete-all directory sync |
| F28 | Targeted practice | A4 | ✓ | — | ✓ | none | — | n/v | n/v | — | P2 |
| F29 | Flashcard generation | A4 | ✓ | — | ✓ | none | — | n/v | n/v | — | OD-9 proposed policy; automatic persistence at `47ec426` (N7-4, G13) |
| F30 | Curriculum awareness | A4 | ✓ | — | ✓ | none | — | n/v | n/v | — | P1 provenance |

## Counts per level (not a completion figure)

| Level | Count | Features |
|---|---|---|
| Research done | 30 | all |
| Reference model or prototype | 15 | F01, F04, F06, F07, F09, F10, F11, F12, F14, **F15 (new: journal and durability models)**, F16, F17, F21, F26, F27 |
| Isolated production tested | 23 | F01–F05, F12–F15, F17–F30 |
| Compatibility: pass | 8 | F04, F05, F12, F19, F21, F23, **F26 (new)**, F27 |
| Compatibility: partial | 3 | F01, F17, F22 |
| Mock integration verified | **0** | — |
| Windows verified | **0** | — |
| Physically verified | **0** | — (E2 verified a one-page export, which is evidence for the platform, not a feature) |
| Production ready | **0** | — |
| Security signed off (Agent 6) | **0** | — |
| Reliability signed off (Agent 9) | **0** | — |

## Changes since I6, within the cutoff

| Feature | Change |
|---|---|
| F01 | a2 #4 page-0 gap and S6-D04b explicit baseline corrected at A2 `73e4584`. D-23 now has an implementation awaiting OD-1, with a scope difference. S6-D08 still reproduced |
| F15 | New reference models: delivery journal on the CAS store (two processes, crashes, lost confirmations, delayed visibility, cancellation) and power-loss durability |
| F17 | Recognition coverage model (RC-1..RC-9) after the E2 evidence |
| F26 | Promoted to compatibility pass: D-24, D-28, D-30 and #19 corrected at A2 `73e4584` |
| F27 | Durability model: deletion needs a directory sync, or deleted data can return after power loss |
| F29 | OD-9 proposed policy; Agent 4 still persists automatically while memory is on |
| F22 | D-29 unchanged |

No feature passed mock integration, Windows, physical or production readiness. Combined tree: no
combination-induced failure (`I7-VERIFICATION.md` §3).

## After the cutoff

Recorded in `I7-HEADS.md` §2. No cell above depends on them.
