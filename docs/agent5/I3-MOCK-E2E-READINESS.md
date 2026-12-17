# I3 — Smallest mock end-to-end workflow (section E)

Agent 5, 2026-12-15. File: `tests/integration/agent5/mockEndToEnd.test.ts` with fixture `tests/fixtures/agent5/syntheticPipeline.ts`. **Test-only harness; it is not a production pipeline.** It needs no Ollama, no network, no device and no real notebook content.

## 1. The 11 steps
| # | Step | Stage used | Production code used (optional) |
|---|---|---|---|
| 1 | PC unlock, new epoch | `ActivationModel` (reference) | — |
| 2 | complete first-look baseline of the AI Control notebook | reference model | — |
| 3 | synthetic handwriting written (`2 + 3`, then `ANSWER`) | `createMockDevice` (main) | **main** mock device |
| 4 | change detection / export | mock device export | **main** |
| 5 | recognition | fixture recognizer (synthetic strokes → text) | — |
| 6 | activation, identity from stroke digest | reference model | — |
| 7 | ledger reservation exactly once | `putIfAbsent` on `createMemoryStore` | **main** mock store |
| 8 | solve | reference arithmetic **or** Agent 3 registry | **A3** with `A5_IMPL_A3` |
| 9 | compose and render the PDF once; validate | reference PDF **or** Agent 2 `composeResponse` + `renderResponsePdf`; validated by `validatePdfFormat` (main) | **A2** with `A5_IMPL_A2` |
| 10 | deliver over a **non-idempotent** synthetic tablet, re-checking lock and epoch | reference lifecycle | — |
| 11 | reconcile and complete; re-poll/restart produce nothing new | reference lifecycle + same store | — |

## 2. Failure scenarios
| Test | Scenario | Expected and observed |
|---|---|---|
| 1 | happy path, re-poll, re-export, restart with the same store | 1 document, answer states 5, `verified`; `ledger-duplicate` logged; no second upload |
| 2 | incomplete recognition on the first look | `baseline-incomplete`, 0 uploads |
| 3 | lock, and lock + unlock, before delivery | `abandoned`, 0 uploads |
| 4 | LOCK AI and ANSWER in the same batch | locks, 0 uploads |
| 5 | cancellation before sending | `abandoned`, 0 uploads |
| 6 | lost confirmation with delayed listing | stays `delivery-unknown`; later reconcile → `completed`; exactly 1 document |
| 7 | corruption of stored bytes after an ambiguous outcome | `needs-owner`, no re-render, no upload |

## 3. Results
| Configuration | Result |
|---|---|
| default (reference stages only) — Node 22 and 24 | 7/7 pass |
| `A5_IMPL_A3` @ `c5ee646` + `A5_IMPL_A2` @ `a530cf2` (production solver and renderer) | 7/7 pass |
| combined scratch merge of all candidate heads (not pushed) | 7/7 pass |

## 4. What this proves and does not prove
- Proves: the contract sequence is consistent end to end on synthetic data; Agent 3's solver and Agent 2's renderer plug into it; Agent 1's PDF validator accepts the output.
- Does **not** prove: Agent 2's production activation and delivery (they fail the adapters, I3-VERIFICATION §3); Windows storage; real recognition; real upload/listing behaviour.

## 5. Readiness
**Mock integration: verified for the reference workflow**, with production solve and render stages. To become "Mock integration verified" for production activation/delivery, the `a2.compat` adapters must pass, after which the harness should switch steps 2, 6, 7, 10 and 11 to Agent 2's `createAnswerFlow` and `createDeliveryCoordinator` (adapter already written). Pending: Windows verification (P2, A1), physical verification (B-series, A1 with owner).
