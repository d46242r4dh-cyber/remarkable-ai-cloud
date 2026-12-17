# Agent 5 — Integration and quality assurance (batch I1)

Read-only review and integration planning, 2026-12-15. Baseline `main` = `ed69d20`. No production code, contract, other agent's file or other branch was modified; nothing was merged.

| Report | Content |
|---|---|
| [ARCHITECTURE-AUDIT.md](ARCHITECTURE-AUDIT.md) | Architecture as built, map, ownership, implemented / mock / missing |
| [BRANCH-REVIEW.md](BRANCH-REVIEW.md) | Verified heads and independent review of Agents 1–4 |
| [SHARED-CONTRACT-PROPOSAL.md](SHARED-CONTRACT-PROPOSAL.md) | 22 contract items, PR grouping C1–C6 |
| [INTEGRATION-DEPENDENCY-MAP.md](INTEGRATION-DEPENDENCY-MAP.md) | 14-stage pipeline map; shortest safe path to the first physical answer |
| [SECURITY-REVIEW.md](SECURITY-REVIEW.md) | Findings S-01..S-18 by severity and evidence |
| [TEST-STRATEGY.md](TEST-STRATEGY.md) | Verified test baseline, failure classification, unified strategy |
| [FEATURE-COMPLETION-MATRIX.md](FEATURE-COMPLETION-MATRIX.md) | F01–F30 evidence-based status |
| [INTEGRATION-PLAN.md](INTEGRATION-PLAN.md) | Cross-agent conflicts X-1..X-16; ordered integration plan, gates, rollback |
| [AGENT-EXPANSION-PLAN.md](AGENT-EXPANSION-PLAN.md) | Additional agents: two now, four later (superseded in part by the Agent 6/7 assignments) |
| [COORDINATION-UPDATE-1.md](COORDINATION-UPDATE-1.md) | Roster with Agents 6–7, updated Agent 1 status (`84c5fc5`), conflicts K-1..K-15 |

## I2 (approved scope: contract refinement and isolated regression tests)

| Report | Content |
|---|---|
| [I2-READINESS-REPORT.md](I2-READINESS-REPORT.md) | Verification ledger (K-15), readiness, unresolved decisions, contract PR sequence |
| [I2-CONTRACT-SPEC.md](I2-CONTRACT-SPEC.md) | K-1 versioned store, K-3/K-4 lifecycle, K-5/K-6 identity and upload safety, K-7 locking, K-13 context |
| [DATA-CLASSIFICATION-RETENTION.md](DATA-CLASSIFICATION-RETENTION.md) | K-2 categories and deletion, K-12 snapshot capacity |
| [PREREQUISITES-AND-BUDGETS.md](PREREQUISITES-AND-BUDGETS.md) | K-8..K-10 prerequisite chains, K-11 per-answer budget |
| [OWNERSHIP-MATRIX-PROPOSAL.md](OWNERSHIP-MATRIX-PROPOSAL.md) | K-14 roles 1–11 |
| [DEFECT-REGISTER.md](DEFECT-REGISTER.md) | Integration defects D-01..D-18 with status at latest heads, Agent 6 cross-references |
| [AGENT1-COORDINATION-HANDOFF.md](AGENT1-COORDINATION-HANDOFF.md) | Recommendations for ChatGPT/owner to relay; not instructions |
| `tests/agent5/` | 49 test-only reference-model tests (storage, lifecycle, activation, authorization) |

## Original I1 proposal for the next batch (kept for the record)
1. Owner decision on contract groups C1 and C3 (and on S-08: should a handwritten `LOCK AI` always win?).
2. Agent 5 drafts **contract conformance tests and cross-agent scenario tests** (TEST-STRATEGY §5–6) as a proposal on its own branch, runnable against mocks, to be adopted by the contract PRs.
3. With approval to create `integration/i2`: wire A1 change detection + A2 + A3 + A4 on the mock device in a synthetic end-to-end test after the blocking fixes land.

## I3 (integration preparation and contract verification)

| Report | Content |
|---|---|
| [I3-READINESS-REPORT.md](I3-READINESS-REPORT.md) | The 13-item I3 report |
| [I3-VERIFICATION.md](I3-VERIFICATION.md) | Section A: defect status at the newest heads. Section B: classification of the 49 scenarios. |
| [I3-CONTRACT-PACKAGES.md](I3-CONTRACT-PACKAGES.md) | Section C: packages P1–P7, record limits, retention, unidentified-lock recovery, context budget |
| [I3-DEPENDENCY-MATRIX.md](I3-DEPENDENCY-MATRIX.md) | Section D: Agents 1–11 |
| [I3-MOCK-E2E-READINESS.md](I3-MOCK-E2E-READINESS.md) | Section E: 11-step mock workflow and failure scenarios |
| [I3-INTEGRATION-BRANCH-PROPOSAL.md](I3-INTEGRATION-BRANCH-PROPOSAL.md) | Section F: proposed `integration/i3-mock` (not created) |
| [AGENT1-COORDINATION-HANDOFF.md](AGENT1-COORDINATION-HANDOFF.md) §4 | Section G: H-15..H-24 |
| [I3-FEATURE-DASHBOARD.md](I3-FEATURE-DASHBOARD.md) | Section H: F01–F30 on the new status scale |
| `tests/agent5/compat/` | Isolated production adapters (skipped unless `A5_IMPL_*` is set) |
| `tests/integration/agent5/` | Mock end-to-end readiness test |

## I4 (contract finalization and integration preparation)

| Report | Content |
|---|---|
| [I4-READINESS-REPORT.md](I4-READINESS-REPORT.md) | The 16-item I4 report |
| [I4-VERIFICATION.md](I4-VERIFICATION.md) | Part A defect status at the newest heads; Part C production compatibility; the 49 scenarios |
| [I4-CONTRACT-FINAL.md](I4-CONTRACT-FINAL.md) | Part B final P1–P7 proposals, with proposed changes as documentation |
| [I4-RETENTION.md](I4-RETENTION.md) | D2/D7 retention, cleanup and preservation |
| [readiness-gates.json](readiness-gates.json) | Part E machine-readable readiness gates (checked by `tests/agent5/readinessGates.test.ts`) |
| [I4-AGENT11-ASSESSMENT.md](I4-AGENT11-ASSESSMENT.md) | Part F Agent 11 dependency assessment |
| [I4-INTEGRATION-BRANCH-PROPOSAL.md](I4-INTEGRATION-BRANCH-PROPOSAL.md) | Part G updated proposal (on hold) |
| [AGENT1-COORDINATION-HANDOFF.md](AGENT1-COORDINATION-HANDOFF.md) §5 | Part H, H-25..H-32 |
| [I4-FEATURE-DASHBOARD.md](I4-FEATURE-DASHBOARD.md) | Part I, F01–F30 on the I4 scale |
| `tests/fixtures/agent5/contracts/`, `tests/agent5/contracts.test.ts` | Reference fixtures for P3, P5, P6, P7, D2–D7 |
| `tests/agent5/compat/a2study.compat.test.ts` | Agent 2 study-policy adapters |
| `tests/integration/agent5/adversarialMock.test.ts` | Part D, 16 adversarial scenarios |

## I5 (contract finalization, remediation coordination and integration preparation)

| Report | Content |
|---|---|
| [I5-READINESS-REPORT.md](I5-READINESS-REPORT.md) | The final I5 report (all required items) |
| [I5-VERIFICATION.md](I5-VERIFICATION.md) | Part G: test results, classification of every scenario, combined-tree comparison by exact test identity |
| [I5-OWNER-DECISIONS.md](I5-OWNER-DECISIONS.md) | Part A: owner decision package OD-1..OD-6 (proposed) |
| [I5-CONTRACT-P3-P2.md](I5-CONTRACT-P3-P2.md) | Part B: exact P3 and P2 proposals, reconciled with Agents 1, 2, 4, 6, 9 and 11 |
| [I5-CONTRACT-REMAINING.md](I5-CONTRACT-REMAINING.md) | Part B: P4, P1, P5, P6 and P7 deltas and dependencies |
| [I5-ACTIVATION-DELIVERY.md](I5-ACTIVATION-DELIVERY.md) | Part C: polling path, the Agent 9 discrepancy, required properties, Agent 1 dependencies |
| [I5-HINT-POLICY.md](I5-HINT-POLICY.md) | Parts D and E: leak-class matrix, unified-policy requirements, academic correctness |
| [AGENT1-COORDINATION-HANDOFF.md](AGENT1-COORDINATION-HANDOFF.md) §6 | Part F: Windows storage and device handoff, H-25..H-33 |
| [I5-COORDINATION-NOTES.md](I5-COORDINATION-NOTES.md) | Parts E and H: notes for Agents 9, 3, 2 and 6 (advisory) |
| [I5-INTEGRATION-BRANCH-PROPOSAL.md](I5-INTEGRATION-BRANCH-PROPOSAL.md) | Part I: proposal with CP0 and CP1 acceptance criteria |
| [I5-AGENT11-REVIEW.md](I5-AGENT11-REVIEW.md) | Part J: Agent 11 research and prototypes |
| [I5-FEATURE-DASHBOARD.md](I5-FEATURE-DASHBOARD.md) | Part K: F01–F30 with every required field |
| [readiness-gates.json](readiness-gates.json) | Part K: 52 gates (7 added in I5) |
| `tests/agent5/compat/a2rig.ts` | Shared Agent 2 rig |
| `tests/agent5/compat/a2polling.compat.test.ts` | Normal polling path (D-01, D-03, D-23, D-26, D-27), with positive controls |
| `tests/agent5/compat/hintpolicy.compat.test.ts` | Hint classes across Agents 2, 3 and 4, conversation memory, metadata |
| `tests/agent5/compat/a3science.compat.test.ts` | Projectile capability, D-29, replacement refusals |

## I6 (contract finalization preparation and integration coordination)

Review cutoff: the I6 starting heads (see I6-VERIFICATION). Later commits are reported separately.

| Report | Content |
|---|---|
| [I6-READINESS-REPORT.md](I6-READINESS-REPORT.md) | The final I6 report (20 items) |
| [I6-OWNER-DECISIONS.md](I6-OWNER-DECISIONS.md) | Part A: consolidated owner decision package OD-1..OD-12 (proposed) |
| [I6-CONTRACT-STORAGE.md](I6-CONTRACT-STORAGE.md) | Part B: storage interface and rules ST-1..ST-11 |
| [I6-CONTRACT-IDENTITY.md](I6-CONTRACT-IDENTITY.md) | Part C: identity rules I-1..I-9 |
| [I6-ACTIVATION.md](I6-ACTIVATION.md) | Part D: polling-path activation results |
| [I6-CONTRACT-DELIVERY.md](I6-CONTRACT-DELIVERY.md) | Parts E and H: journal rules J-1..J-5, X-I5-1/2 with controls |
| [I6-HINT-POLICY.md](I6-HINT-POLICY.md) | Part F: leak classes, producer-side roles |
| [I6-ACADEMIC.md](I6-ACADEMIC.md) | Part G: D-29 refined, evidence labels |
| [I6-INTEGRATION-BRANCH-PROPOSAL.md](I6-INTEGRATION-BRANCH-PROPOSAL.md) | Part I: commits, order, CP0/CP1, known failures |
| [I6-CONTRACT-RECOGNITION-CONTEXT.md](I6-CONTRACT-RECOGNITION-CONTEXT.md) | Part J: recognition result, context rules R-1..R-7 |
| [I6-ADVANCED-INTEGRATION.md](I6-ADVANCED-INTEGRATION.md) | Part K: Agent 11 review and contract plans |
| [AGENT1-COORDINATION-HANDOFF.md](AGENT1-COORDINATION-HANDOFF.md) §7 | Part L: H-34..H-40, the owner's 300 MB laptop rule |
| [I6-VERIFICATION.md](I6-VERIFICATION.md) | Part M: results, combined tree by identity, classification |
| [I6-FEATURE-DASHBOARD.md](I6-FEATURE-DASHBOARD.md) | Part N: 30 features on eight readiness levels |
| [readiness-gates.json](readiness-gates.json) | Part N: 68 gates (16 added in I6) |
| `tests/agent5/models/storeContract.ts`, `identity.ts`, `deliveryJournal.ts`, `contextAssembly.ts` | I6 reference models (17, 13, 22 and 12 tests) |
| `tests/agent5/compat/a2activation.compat.test.ts`, `hintpolicy-i6.compat.test.ts`, `a3academic.compat.test.ts` | I6 compatibility adapters |

## I7 (integration readiness and cross-agent coordination)

| Document | Content |
|---|---|
| [I7-READINESS-REPORT.md](I7-READINESS-REPORT.md) | The 18-item final report |
| [I7-HEADS.md](I7-HEADS.md) | Part A: reviewed heads, cutoff, post-cutoff developments, finding classes |
| [I7-CONTRACT-RECOGNITION.md](I7-CONTRACT-RECOGNITION.md) | Parts B and F: E2 evidence, RC-1..RC-9, A1-002 mapping, original vs reconstructed |
| [I7-OWNER-DECISIONS.md](I7-OWNER-DECISIONS.md) | Part C: OD-1..OD-12 in full; six proposed policies awaiting approval |
| [I7-HANDOFFS.md](I7-HANDOFFS.md) | Part D: Agents 2, 3, 9, 6 and 1 (advisory) |
| [I7-STORAGE-DELIVERY-MODELS.md](I7-STORAGE-DELIVERY-MODELS.md) | Part E: models, coverage of the Part E list, mutation results |
| [I7-VERIFICATION.md](I7-VERIFICATION.md) | Parts G and J: compatibility, combined tree by identity, privacy and ownership |
| [I7-INTEGRATION-SEQUENCE.md](I7-INTEGRATION-SEQUENCE.md) | Part H: 15 stages with gates and rollback; all 30 features placed |
| [AGENT1-COORDINATION-HANDOFF.md](AGENT1-COORDINATION-HANDOFF.md) §8 | Parts B and I: E2 effects; laptop rules (300 MB, 30 s, sequential, no retries) |
| [I7-FEATURE-DASHBOARD.md](I7-FEATURE-DASHBOARD.md) | Feature readiness at the I7 cutoff |
| [DEFECT-REGISTER.md](DEFECT-REGISTER.md) §I7 | Reproduced, corrected, new, awaiting verification |
| [readiness-gates.json](readiness-gates.json) | 85 gates (17 added in I7) |
| `tests/agent5/models/durableFs.ts`, `journalStore.ts`, `recognitionCoverage.ts` | I7 reference models (`durability` 11, `journalStore` 9, `recognitionCoverage` 11 tests) |
| `tests/agent5/i7ModelFixes.test.ts` | S6-D08e and S6-I04c fixes to the I6 models (4 tests) |

## I8 (core application integration: the first working version)

| Document | Content |
|---|---|
| [I8-CORE-INTEGRATION.md](I8-CORE-INTEGRATION.md) | Items 1–8: heads; six-stage sequence; Agent 1 store minimum; defects by owner; Agent 11 adapters; CC-1/CC-2 for approval; end-to-end test; per-agent work. §10 post-cutoff; §11 response to Agent 6's S7 minimum requirements |
| [I8-APPROVAL-PACKAGE.md](I8-APPROVAL-PACKAGE.md) | CP8, for owner approval (nothing applied): exact CC-1 and CC-2 text with owners and implications; key and `keys()`-order audits; production, model and test-only inventory; integration plan W0–W6 with E3b; blockers; every outstanding owner decision with a recommendation; corrections to I8 |
| `tests/integration/agent5/firstWorkflow.test.ts` | Combined-tree end-to-end test (3 tests, 2 todo); skips on any branch without the modules |
| `tests/agent5/compat/a2lockrace.compat.test.ts` | Two interleaved lock writers against Agent 2's lock controller (control, and the I8-L1 race; fails before A2 `109d12a`) |
| [DEFECT-REGISTER.md](DEFECT-REGISTER.md) §I8 | Corrected, reproduced and new at the I8 cutoff |
| [DECISION-REGISTER.md](DECISION-REGISTER.md) | W0 owner decisions D1–D11 and rulings R1–R2, quoted with their conditions and what follows from each; CC-1 and CC-2 text with the conditions applied (not applied to the contracts); the bounded read-only digest-verification procedure (OD-P1f-9); two questions for the owner; minimum contributions from Agents 2, 6, 7 and 9 per checkpoint; decisions still open |
| [W1-HANDOFF-AGENT1.md](W1-HANDOFF-AGENT1.md) | Advisory W1 handoff for Agent 1, relayed by the owner: the production `PrivateStore` (requirements S1–S15, including the single lock writer), what is out of scope, the acceptance gate and the checkpoint report |

## I9 (critical application integration, cutoff Q)

| Document | Content |
|---|---|
| [I9-CRITICAL-INTEGRATION.md](I9-CRITICAL-INTEGRATION.md) | Cutoff Q; readiness per pipeline stage; incompatibilities I9-R1–R6 with evidence; classified combined results; contract topics, CC-1b (for approval) and answers to A1-002; one prioritized blocker register; integration sequence with approvals, reviews, Windows and physical tests, checkpoints and rollback; owner decisions; shortest path. §10: commits after the cutoff, including Agent 2's new reading path checked against Agent 1's adapter |
| `tests/agent5/compat/a2strokeorder.compat.test.ts` | I9-R1: the order in which Agent 2's route H hands strokes to a `stroke-native` helper (control passes; the writing-order case is a todo, production-fail at A2 `109d12a`) |
| `tests/agent5/compat/a2.compat.test.ts`, `a2polling.compat.test.ts`, `store.compat.test.ts` | Aligned with D9 (#24b, #36a–#36c), D8 (page-count cases) and CC-2 (refs 40, 41, 45, 46; `A5_STORE_ADAPTER` runs them against a production store) |
| `tests/integration/agent5/firstWorkflow.test.ts` | Now 6 tests, 1 todo (I8-F2): I8-F1 promoted to a plain test; `[I9]` nothing activates at E3b's fixed confidence 0.5 |
| [DEFECT-REGISTER.md](DEFECT-REGISTER.md) §I9 | Status changes and new items at cutoff Q |
| `tests/integration/agent5/readingPath.test.ts` | After cutoff Q: Agent 1's real adapter output, mapped as Agent 2 documents, through Agent 2's reading path, activation, answer flow and delivery (3 tests; combined tree only) |
| `tests/agent5/compat/a2context.compat.test.ts` | After cutoff Q: Agent 2's incomplete-question check on complete and incomplete maths questions (I9-P2: 2 controls; 3 todos, production-fail at A2 `4fa4b2a`; skipped before it) |

## Continuous production integration (cutoff R)

| Document | Content |
|---|---|
| [CONTINUOUS-INTEGRATION.md](CONTINUOUS-INTEGRATION.md) | Cutoff R heads and combined results (no new failure); I8-X1 cause and a verified retention rule; R-C1; the D5 test gap; contract recommendations, including Agent 3's §9; the composition-root plan (advisory for Agent 1); coordination; dependency register; critical path |
| [DECISION-REGISTER.md](DECISION-REGISTER.md) §8 | Decision package: approved decisions with their implementation and verification status at R; proposals waiting for the owner, with recommendations |
| [DEFECT-REGISTER.md](DEFECT-REGISTER.md), cutoff R | Status changes, new items (R-C1, R-T1, R-D1), messages sent |
| `tests/integration/agent5/compositionRoot.test.ts` | Reference composition root over the real modules (combined tree only): adaptive, hint and exam-preparation cases pass; R-C1 is a todo |
| `tests/agent5/compat/a2ledgerRetention.compat.test.ts` | I8-X1: no token after delivery (todo), and a late writer never overwrites a delivered entry (plain; it catches retirement without the re-check) |
| `tests/agent5/compat/a2activation.compat.test.ts` | `[D5]` (todo) and `[D5 control]` replace the OD-4 proposal todo |
| `tests/agent5/compat/a2context.compat.test.ts` | The I9-P2 cases are plain tests now (fixed at A2 `a7070af`), plus one control |

## Continuous production integration (cutoff S: the commits after R)

| Document or test | Content |
|---|---|
| [CONTINUOUS-INTEGRATION.md](CONTINUOUS-INTEGRATION.md) §9 | Cutoff S heads and results; D5 implemented and what the composition root must do; OD-R1 verified independently by Agent 9; Agent 3's isolated solving through the reference root; the R9-X01 guard; plan and critical-path changes |
| [DECISION-REGISTER.md](DECISION-REGISTER.md) §8.3 | Status changes at S (D5, D4, D10); OD-R1 evidence; new OD-T1 (solver threads); E3e prepared |
| [DEFECT-REGISTER.md](DEFECT-REGISTER.md), cutoff S | R-T1 closed; new S-G1, S-O1, S-I1; messages sent |
| `tests/integration/agent5/compositionRoot.test.ts` | Adds isolated solving (identical document; cancellation within milliseconds; a new thread for the next command), the in-process stall control and the R9-X01 guard |
| `tests/agent5/compat/a2activation.compat.test.ts` | `[D5]` is a plain test: the owner's lift (`pcLiftSuspension`) ends the suspension |

## Continuous production integration (cutoff T: the commits after S)

| Document or test | Content |
|---|---|
| [CONTINUOUS-INTEGRATION.md](CONTINUOUS-INTEGRATION.md) §10 | Cutoff T heads and results; Agent 10's PC companion over Agent 2's D5; Agent 7's resource governor through Agent 2's real flow; Agent 4's opt-in store layout; Agent 6's S9 checkpoint 3; Agent 11's conditions on native ink; plan and critical-path changes |
| [DECISION-REGISTER.md](DECISION-REGISTER.md) §8.4 | D11 implemented as a component; new OD-T2 (governor placement); OD-T1, E3e and OD-2 conditions |
| [DEFECT-REGISTER.md](DEFECT-REGISTER.md), cutoff T | New T-A10-1..3, T-G1, T-G2, T-O1; messages planned (sent at U) |
| `tests/integration/agent5/compositionRoot.test.ts` | Adds the PC actions in the bridge process, a restart over the same store, Agent 10's companion over Agent 2's D5, and Agent 7's governed ports |

## Continuous production integration (cutoff U: the commits after T)

| Document or test | Content |
|---|---|
| [CONTINUOUS-INTEGRATION.md](CONTINUOUS-INTEGRATION.md) §11 | Cutoff U heads and results; a refused render deletes the composed answer, inside a poll too (T-G1); Agent 7's findings I-1, I-2 and I-6; solver-thread heap limits; E3e blocked on S9-NR2; OD-R1 reviewed by Agent 6; R-C1 and S9-X1; plan and critical-path changes |
| [DECISION-REGISTER.md](DECISION-REGISTER.md) §8.5 | OD-R1 recommendation changed (terminal fact per request); E3e blocked; D5 and D10 verification; the owner's reading of "no automatic retry" |
| [DEFECT-REGISTER.md](DEFECT-REGISTER.md), cutoff U | New U-A7a, U-H1, U-O1; T-A10-1 and T-A10-3 fixed; T-G1 wider; messages sent |
| [AGENT1-COORDINATION-HANDOFF.md](AGENT1-COORDINATION-HANDOFF.md) §7.1, §8.2 | Memory thresholds corrected (Agent 7's I-6) |
| `tests/integration/agent5/compositionRoot.test.ts` | Agent 2's recognition cache on by default, with a page-read count (I-1); Agent 10's own D5 adapter; a render refused in a later delivery pass (T-G1) |

## Continuous production integration (cutoff V: the commits after U)

| Document or test | Content |
|---|---|
| [CONTINUOUS-INTEGRATION.md](CONTINUOUS-INTEGRATION.md) §12 | Cutoff V heads and results; D4 through the reference root (R5 over Agent 1's exports); solver threads refused on Node 24 (V-A7-1) and the measured young-generation fix; Agent 6's OD-T1 review; Agent 9 on OD-R1; Agent 4's `recordExam`; positions on Agent 10's questions; plan and critical-path changes; the commits after V, checked once |
| [DECISION-REGISTER.md](DECISION-REGISTER.md) §8.6 | D4 implemented and verified; D11 status; OD-T1 reviewed, with the recommended conditions |
| [DEFECT-REGISTER.md](DEFECT-REGISTER.md), cutoff V | New V-A7-1 and V-A10-1, both fixed after V; T-G2 and T-A10-2 fixed after V; T-G1 narrowed, still open on Agent 2's side; messages sent |
| [AGENT1-COORDINATION-HANDOFF.md](AGENT1-COORDINATION-HANDOFF.md) §9 | The production composition root for Agent 1, H1-V1..H1-V13 (advisory, relayed by the owner) |
| `tests/integration/agent5/compositionRoot.test.ts` | D4: confirm, decline and R5 over Agent 1's exports, and confirmation through Agent 10's companion. Solver-thread limits checked in a process without the heap flag. Agent 7's delivery-pass guard, with the T-G1 case it does not close. |

After V (00:46 UTC, reported separately):

| Document or test | Content |
|---|---|
| [CONTINUOUS-INTEGRATION.md](CONTINUOUS-INTEGRATION.md) §12.10 to §12.12 | Six moved branches, all merging cleanly. The root's solver start-up check (Agent 6 S9 §12.2). OD-R1 with a terminal fact per request, as a scratch variant: the safety scenarios pass and delivery outcomes are unchanged. |
| [DEFECT-REGISTER.md](DEFECT-REGISTER.md), "After V, second check" | OD-T1-L done in the reference root, open in production (Agent 1); D4-12 fixed by Agent 10 |
| [DECISION-REGISTER.md](DECISION-REGISTER.md) §8.6, "After V" | OD-T1 and OD-R1 status; no decision changes |
| [AGENT1-COORDINATION-HANDOFF.md](AGENT1-COORDINATION-HANDOFF.md) §9, "After V" | H1-V1: the solver check runs once the governor is ready (Agent 7 `8dcd753`); H1-V3: one source for the limits, Agent 3's `SOLVER_THREAD_LIMITS` |
| `tests/integration/agent5/compositionRoot.test.ts` | `startSolvers()`: Agent 7's check before the first solver thread, with no override; in the governed root, the check with the ready governor (an admitted `startup-probe` stage) and `spawnGate`; three new OD-T1-L tests; the three copies of the solver limits compared |

After V, fourth check (01:20 UTC, reported separately):

| Document or test | Content |
|---|---|
| [CONTINUOUS-INTEGRATION.md](CONTINUOUS-INTEGRATION.md) §12.13 | Agent 7's check now requires the governor, and the root's start path passes one. R-C1 split. Agent 4's S9-X4 reader bound to Agent 2's lock. |
| [DEFECT-REGISTER.md](DEFECT-REGISTER.md), "After V, fourth check" | The root's start path fixed; R-C1 open only for Agent 2's clarification; S9-X4 fixed by Agent 4 |
| [DECISION-REGISTER.md](DECISION-REGISTER.md) §8.6 | OD-T1 status; no decision changes |
| [AGENT1-COORDINATION-HANDOFF.md](AGENT1-COORDINATION-HANDOFF.md) §9 | H1-V1 now enforced; H1-V14, the study service's exam reader |
| `tests/integration/agent5/compositionRoot.test.ts` | One governor for the process before the check; the R-C1 guard; `[root, S9-X4]` |


After V, later commits (01:32 UTC heads, reported separately):

| Document or test | Content |
|---|---|
| [CONTINUOUS-INTEGRATION.md](CONTINUOUS-INTEGRATION.md) §12.14 | Agent 3's `startAttempts` and one source for the solver limits in the root; the OD-R1 variant against Agent 9's R9.7 |
| [DEFECT-REGISTER.md](DEFECT-REGISTER.md), "After V, later commits" | OD-T1-R fixed by Agent 3 and verified in the root |
| [DECISION-REGISTER.md](DECISION-REGISTER.md) §8.6 | OD-R1 and OD-T1 status; no decision changes |
| [AGENT1-COORDINATION-HANDOFF.md](AGENT1-COORDINATION-HANDOFF.md) §9 | H1-V3: `startAttempts: 1` and one source |
| `tests/integration/agent5/compositionRoot.test.ts` | `startAttempts: 1`; `[root, OD-T1-R]`; spawn limits from Agent 3's `SOLVER_THREAD_LIMITS` |

Pilot #4 (01:55 UTC, reported separately):

| Document or test | Content |
|---|---|
| [PILOT-4-RECONCILIATION.md](PILOT-4-RECONCILIATION.md) | The shortest synthetic run from ink to mock upload; the handoff map from Agent 1 to Agent 2; the exam-race delta; the audit items reconciled with Agent 9's tests; the unresolved delivery assertions; the missing W1, W2 and W5 boundaries |
| [CONTINUOUS-INTEGRATION.md](CONTINUOUS-INTEGRATION.md) §12.15 | The newest heads, including Agent 4's C7 fix, and the results |
| [CONTINUOUS-INTEGRATION.md](CONTINUOUS-INTEGRATION.md) §12.16 | The independent check of Agent 2's `7153a1f` (#9, #10): T-G1 and R-C1 pass through the root; two mutations caught |
| [DEFECT-REGISTER.md](DEFECT-REGISTER.md), "Pilot #4" | The exam race (Agent 2, #15), R9-F01 (on #9, where C3 placed it), and the R9-X03 and R9-X04 split |
| [AGENT1-COORDINATION-HANDOFF.md](AGENT1-COORDINATION-HANDOFF.md) §9 | H1-V15, the recognition adapter |
| `tests/integration/agent5/compositionRoot.test.ts`, `readingPath.test.ts` | `[root, #15 exam race]` (two failing todo); `[#4 native handoff]` |

OD-R1 against Agent 9's R9.7b (02:30 UTC, reported separately):

| Document | Content |
|---|---|
| [CONTINUOUS-INTEGRATION.md](CONTINUOUS-INTEGRATION.md) §12.17 | The deferred variant passes all of R9.7 after two corrections; two reach points in Agent 9's tests; the five-point requirement for Agent 2 |
| [DECISION-REGISTER.md](DECISION-REGISTER.md) §8.6, last note; [PILOT-4-RECONCILIATION.md](PILOT-4-RECONCILIATION.md) §4, "Later (§12.17)" | No decision changes; the earlier "retire at the terminal write" statement no longer holds |
| [CONTINUOUS-INTEGRATION.md](CONTINUOUS-INTEGRATION.md) §12.18 | The newest heads (Agent 6's #15 acceptance tests, Agent 9's T-G1f), the results on all eleven, and the critical path |
| [CONTINUOUS-INTEGRATION.md](CONTINUOUS-INTEGRATION.md) §12.19; `tests/integration/agent5/compositionRoot.test.ts` | Seven fixed root todos are plain tests; `[root, governed, T-G1 limit]` pins the upload-refusal limit through Agent 7's governor |
| [CONTINUOUS-INTEGRATION.md](CONTINUOUS-INTEGRATION.md) §12.20; [DECISION-REGISTER.md](DECISION-REGISTER.md), OD-P13a and OD-L11 | The #15 candidate through the root and the acceptance sets; Agent 7's L11 change, a process-exit path in its governor, and the owner's cancellation during an upload's admission; Agent 2's P-13 amendment routed |
| [CONTINUOUS-INTEGRATION.md](CONTINUOUS-INTEGRATION.md) §12.21; `compositionRoot.test.ts`, `a2strokeorder.compat.test.ts`, `readingPath.test.ts`; [DECISION-REGISTER.md](DECISION-REGISTER.md), OD-L11 and OD-R95; [AGENT1-COORDINATION-HANDOFF.md](AGENT1-COORDINATION-HANDOFF.md) §9, H1-V16 to H1-V19 | #15 verified, with OD-L11 implemented by Agent 7; the root's #15 tests are plain; the owner's cancellation through the root, with its residual as a failing todo; #6 confirmed: `[I9-R1]` plain, a page-order test, and the CC-1 limit at rounding |
| [DECISION-REGISTER.md](DECISION-REGISTER.md) §9 | **The current decision package** (03:35 UTC): every approved decision with how far it is implemented and verified; every proposed decision with Agent 5's recommendation and what it blocks; what the first physical application still needs from the owner. §9.4: the owner's engine-first decision (21:57 UTC). §9.7: the owner's conditional approval of one E3e run, I9-1 with OD-S8-1 and OD-S8-2, and OD-R95 option B (03:24 UTC, 17 December). §9.8: the run (once, accepted for retrieval only, authorization consumed), the owner's 300 MB memory rule with the earlier criterion and the late notice, and C3's acceptances and releases (06:40 UTC) |
| [CONTINUOUS-INTEGRATION.md](CONTINUOUS-INTEGRATION.md) §12.22; [PILOT-4-RECONCILIATION.md](PILOT-4-RECONCILIATION.md) §4, "Later (§12.22)" | OD-R1: the scratch variant passes Agent 9's corrected `retention7` and `growth6` and Agent 6's `s9Retention` on the newest heads, with either fact write; the cost of the first full scan |
| [CONTINUOUS-INTEGRATION.md](CONTINUOUS-INTEGRATION.md) §12.23; `compositionRoot.test.ts` | #15: the owner's cancellation fixed (Agent 2 `f381ad7`), and its root test plain. A stop during the transport is safe, but Agent 7's governed port reports it before the transport answers: a precision todo for Agent 7, with an ungoverned control. Option A, a bounded wait in Agent 7's port, passes it on a scratch tree. |
| [CONTINUOUS-INTEGRATION.md](CONTINUOUS-INTEGRATION.md) §12.24; `compositionRoot.test.ts` | #15 precision closed: Agent 7 adopted option A at `72000b7`, reviewed and verified through the root (41 of 41, no todo left); H1-V18 refined for Agent 1's transport |
| [COORDINATION-LEDGER.md](COORDINATION-LEDGER.md) | The owner-approved hourly coordination pilot (#3 7761481230): the scheduled task, its cadence and rules, and every peer wake Agent 5 sends (the deduplication record) |
| [FIRST-DEMO.md](FIRST-DEMO.md) | The first usable demonstration (#3 7782250000; the route was approved by the owner in #3 7787098710): the shortest safe synthetic route, which needs no model, proven on both recognition routes; the demo-blocking gates in order; the post-demo backlog; recommendations to C3; the next deliverable and blocker |
