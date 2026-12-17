# I6: 30-feature readiness dashboard (Part N)

Agent 5, 2026-12-15. Supersedes I5-FEATURE-DASHBOARD.

## Review cutoff

**Review cutoff (fixed):** the I6 starting heads.

| Agent | Head |
|---|---|
| A1 | `be2bd55` |
| A2 | `1793905` |
| A3 | `dfdd3f8` |
| A4 | `4e74927` |
| A6 | `e00c4ad` |
| A7 | `2f9dbc7` |
| A8 | `90d80f0` |
| A9 | `0a87d1e` |
| A10 | `7564e67` |
| A11 | `59772f5` |

Commits after the cutoff are reported separately in the last section and **do not change any cell**.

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
| F01 | Handwritten AI chatbot | A2 | ✓ | ✓ | ✓ | partial (a2 31/37, a2polling 9/9, a2activation 6/8 + 2 TODO) | — | n/v | n/v | — | D-23 (OD-1); S6-D04b explicit; S6-D08 (OD-4b); a2 #4 page-0 gap; D-16 vocabulary (OD-8); P2/P3/P4; X-I5-1/2 |
| F02 | Note summarization | A4 (+A2) | ✓ | — | ✓ (extractive) | none | — | n/v | n/v | — | LLM summary absent; OD-6 |
| F03 | Study guide generation | A4 | ✓ | — | ✓ | none | — | n/v | n/v | — | producer roles (I6-HINT-POLICY §2) |
| F04 | Mathematical explanations | A3 | ✓ | ✓ | ✓ | pass (authorization 2–5) | — | n/a | n/v | — | OD-10 labels |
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
| F15 | Live inline answers | A1/A2 | ✓ | — | ✓ (interim PDF) | none | — | n/v | n/v | — | B3 upload evidence (H-37); native writes not authorized |
| F16 | Automatic recalculation | A11 | ✓ | ✓ (R-7) | — | none | — | n/a | n/v | — | proposals only; never automatic |
| F17 | Context-aware understanding | A2 | ✓ | ✓ (context model) | ✓ | partial (memory, persistence pass) | — | n/a | n/v | — | P7 budget (OD-6); R-1..R-7 |
| F18 | Automatic subject recognition | A2 | ✓ | — | ✓ | none | — | n/a | n/v | — | — |
| F19 | Mathematical error detection | A3 | ✓ | — | ✓ | pass (authorization 1, 5) | — | n/a | n/v | — | D-06 #16c in the A2 policy |
| F20 | Step-by-step work verification | A3 | ✓ | — | ✓ | none | — | n/a | n/v | — | A8 step segmentation |
| F21 | Adaptive AI tutor | A4 | ✓ | ✓ (P6) | ✓ | pass (authorization 6–8; hintpolicy A4 4/4) | — | n/a | n/v | — | OD-5; Agent 6 P6 sign-off |
| F22 | Physics problem solving | A3 | ✓ | — | ✓ | partial (a3science 5/6, a3academic 10/12) | — | n/a | n/v | — | **D-29 (wider in I6)** |
| F23 | Units and dimensional analysis | A3 | ✓ | — | ✓ | pass (a3academic contradictory units) | — | n/a | n/v | — | — |
| F24 | Scientific diagrams | A3 + A2 | ✓ | — | ✓ | none | — | n/a | n/v | — | P1 figures |
| F25 | Biology assistant | A3 | ✓ | — | ✓ (curated) | none | — | n/a | n/v | — | OD-10 `curated` |
| F26 | Multiple study modes | A4 + A2 | ✓ | ✓ (P6) | ✓ | partial (a2study 18/22, hintpolicy 19/21, hintpolicy-i6 7/8) | — | n/a | n/v | — | D-24, D-28 remainder, D-30, X-I6-1 (OD-5) |
| F27 | Learning memory | A4 | ✓ | ✓ (storeContract) | ✓ | pass (authorization 10) | — | n/v | n/v | — | P2 cross-process CAS (S6-G11); OD-9 |
| F28 | Targeted practice | A4 | ✓ | — | ✓ | none | — | n/v | n/v | — | P2 |
| F29 | Flashcard generation | A4 | ✓ | — | ✓ | none | — | n/v | n/v | — | OD-9 (explicit save) |
| F30 | Curriculum awareness | A4 | ✓ | — | ✓ | none | — | n/v | n/v | — | P1 provenance |

## Counts per level (not a completion figure)

| Level | Count | Features |
|---|---|---|
| Research done | 30 | all |
| Reference model or prototype | 14 | F01, F04, F06, F07, F09, F10, F11, F12, F14, F16, F17, F21, F26, F27 |
| Isolated production tested | 23 | F01–F05, F12–F15, F17–F30 |
| Compatibility: pass | 7 | F04, F05, F12, F19, F21, F23 (new in I6), F27 |
| Compatibility: partial | 4 | F01, F17, F22, F26 |
| Mock integration verified | **0** | — |
| Windows verified | **0** | — |
| Physically verified | **0** | — |
| Production ready | **0** | — |
| Security signed off (Agent 6) | **0** | — |
| Reliability signed off (Agent 9) | **0** | — |

## Changes since I5, within the cutoff

| Feature | Change |
|---|---|
| F01 | Polling-path activation cases added. S6-D04b (explicit baseline) and S6-D08 are reproduced. The polling controls pass |
| F22 | D-29 reproduced in two more wordings. Missing-parameter, unit, pendulum and relativity refusals pass |
| F23 | Promoted to compatibility pass on the contradictory-units case |
| F26 | D-19 and D-25 corrected (`1793905`). D-30 is new. X-I6-1 is a trade-off |
| F06, F12, F14, F16, F17, F27 | New Agent 5 reference models: storage, identity, delivery journal, context assembly |

No feature passed mock integration, Windows, physical or production readiness.

## After the cutoff (reported separately; no cell above changes)

Re-run of the Agent 5 compatibility files against the newer heads:

| Head | Result |
|---|---|
| A2 `43cd500` | a2 32/37: **#4 page-0 gap fixed**. a2study 22/22: D-24 ×2, D-06 #16c and the #19 over-blocking resolved. hintpolicy 21/21: D-28 x = 3 and D-24 flow fixed. Still open: #24b (D-23), #36b/#36c (OD-8 vocabulary), D-30, S6-D04b explicit, S6-D08 |
| A3 `d4ac3ea` | a3science 5/6, a3academic 10/12: **D-29 still open** |
| A4 `1590b78` | hintpolicy and authorization A4 cases still pass |

The other heads also moved: A6 `eaf9729`, A7 `6b37729`, A8 `b785333`, A9 `6297609`, A11
`f9ac8ab`. They are not reviewed in I6. See I6-READINESS-REPORT §19.
