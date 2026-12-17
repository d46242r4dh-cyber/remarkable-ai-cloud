# Contract compatibility matrix (Agent 2, P1d section K)

**Status:** review only. `src/contracts/` is unchanged and is not edited by Agent 2. Every change goes through a `contracts/<topic>` pull request, with Agent 1's review, Agent 6's security approval and the owner's decision.

**Sources (read-only):**

| Source | Location | Revision |
|---|---|---|
| Agent 2 proposals P-1 to P-13 | `docs/agent2/CONTRACT-PROPOSALS.md` | this branch |
| Agent 5 I1 items 1–22 | `docs/agent5/SHARED-CONTRACT-PROPOSAL.md` | `claude/laughing-carson-w2zon4` @ `3821dcb` |
| Agent 5 I4/I5 packages P1–P7 and owner decisions OD-1 to OD-6 | `docs/agent5/I4-CONTRACT-FINAL.md`, `I5-CONTRACT-*.md`, `I5-OWNER-DECISIONS.md` | same |
| Agent 6 gates and shared-contract requirements §2 items 1–14 | `docs/agent6/SECURITY-ACCEPTANCE-GATES.md` | `claude/gracious-ptolemy-diqzze` @ `e94df87` |

Package numbers P1–P7 (no hyphen) are Agent 5's. P-1 to P-13 (hyphenated) are Agent 2's.

## 1. Matrix

| A2 | Topic | Agent 5 | Agent 6 | Contract change required | Sufficient today (Agent 2 side) | Security dependencies | Backward compatibility | Contract owner / implementers | Order | Acceptance tests (Agent 2) |
|---|---|---|---|---|---|---|---|---|---|---|
| P-1 | Section roles | I1 §8; I4/I5 **P1** | §2 (screen every field) | Yes: `role?` on `AnswerSection` (A5 P1 adds `clarification`; A2's `clarify` maps to it) | Yes, by heading prefix. Model headings always carry a role prefix; engine sections are answers | Missing role = answer (most restrictive), as `sectionRole` already does | Additive; heading inference stays as a fallback for legacy producers | A2 / A2, A3, A4 | 1 (C3) | `study.test.ts`, `learning.test.ts`, `evidence.test.ts` |
| P-2 | Stable identities | I1 §1; **P3** (OD-3) | §2.2, §2.9 (S6-E03, C05) | Yes: `identity.ts` (A1 HMAC keys; A6 lowercase key alphabet) | Partly: `IdentitySource` local interface; per-notebook epochs and shape digests | Fingerprints may suppress, never activate (OD-3). **S6-I08 needs Agent 1 to match on the stable key** | Existing `act-v2-…` ledger keys are kept and never re-derived (A5 P3.6) | A1 / A1, A2 | 2 (C1) | `activation/*.test.ts`, `securityRemediation.test.ts` (copied and re-exported commands) |
| P-3 | JSON model output | I1 §21; **P7** | O-10 (`format` excluded until approved) | **No, for now:** A5 P7 and A6 O-10 keep `responseFormat` out | Yes: JSON is requested in the prompt; tolerant parse and one bounded repair | Repair turn neutralizes raw output (P1d) | — | A2 / A1 | Deferred | `chatbot.test.ts`, `smallModel*.test.ts` |
| P-4 | Change reason | I1 §2 | — | Optional `ChangeEvent.reason` | Yes: explicit `flow.baseline` call; first look consumes old commands | `first-seen` must never answer (A5 §2) | Additive | A1 / A1, A2 | 2 (C1) | `engine.test.ts` first-look tests |
| P-5 | Scientific figures | I1 §10; P1 `figures?` aligned with A3 `VisualSpec` | §2 (bounds) | Yes: one `figures?` / `VisualSpec` type | Yes: read defensively, validated (`validateFigure`), magnitudes ≤ 1e15 (S6-H01) | Hint modes drop figures and plots | Additive; `plots` kept | A3 / A2, A3 | 4 (C4) | `figures.test.ts`, `physicalPack.test.ts` |
| P-6 | Baseline completeness | I1 §5; **P4** `BatchCompleteness`, `WatchedNotebooks` | §2.3 (S6-D01) | Yes: `expectedPages` from Agent 1 | Partly: failures, gaps in page indexes (P1d) and an empty batch make a batch incomplete; the checked sweep only. **A missing last page needs `expectedPages`** | Agent 1 must supply the export page count | Additive | A2 rule, A1 count | 3 (C2) | `securityRemediation.test.ts` (S6-D01, K-7 #4) |
| P-7 | Response lifecycle | I1 §19; **P2** journal | §2.11 (K-4) | Yes: `journal.ts` adopting A2's states plus `needs-owner` | Yes: ledger states, epoch on entries (S6-I01), `needs-owner` | CAS store (P2/K-1) for multi-process safety | New file; A2 vocabularies mapped once by a reader (A5 P2) | A1 + A2 / A1, A2 | 2 (C1) | `answerFlow.test.ts`, `securityRemediation.test.ts` |
| P-8 | Upload idempotency and reconciliation | I1 §20; P2 | §2.8, §2.11, §2.12 (S6-I05, I07, I08) | Yes: `guarantees`, `reconcile`, `uploadOutcome`, response hash | Yes (coordinator): validated results, immutable hashed bytes, single-owner attempts, absent → needs-owner. **Not:** physical idempotency, transport `not-sent` reliability | **Agent 1:** stable-key reconciliation (S6-I08), B3 transport evidence. **Agent 5 OD-1** (D-23) | Additive; mock must default `idempotentUploads: false` | A1 / A1, A2 | 2 (C1) | `delivery` tests in `securityRemediation.test.ts` |
| P-9 | Calculation verification | I1 §12; **P5** | §2.7, §2.13 (S6-F15, F04b) | Yes: `verification` / `evidence` category | Partly: P1d `evidence.ts` labels verified, not verified, check failed, no result, undefined, approximate and curated from today's fields | Labels must not upgrade unchecked results | Additive; `verified` kept | A3 / A3, A2 | 4 (C4) | `evidence.test.ts` |
| P-10 | Recognition alternatives | I1 §3 | — | Yes: `alternatives?`, `status?`; **exact-key validator updated in the same PR** | Yes internally: ensemble candidates, `selectClarification` | Alternatives never create commands (primary reading only) | Additive but validator-coupled | A2 / A2, A3, A4 | 3 (C2) | `recognition/*.test.ts` |
| P-11 | Provenance | I1 §9; **P1** (`curated-knowledge`, A9 R9-I01) | §2.13 | Yes: `provenance?` with `curated` | Partly: P1d keeps curated solver sections, labelled curated (heading marker); AI sections always AI-labelled | Model cannot forge the curated marker (tested) | Additive; `source` kept and derived | A2 / A2, A3, A4 | 1 (C3) | `evidence.test.ts` |
| P-12 | Solution authorization | I1 §13–14; **P6** (OD-5) | §2 (A6 sign-off mandatory) | Yes: one shared `SolutionAuthorization`; A4 single policy owner | Yes: `authorizeSolution` and the composition screen, kept as the second layer. D-24, D-25, D-28 and D-19 classes fixed (P1d) | A6 sign-off; locks always force hints | Additive (`hintsFirst` default) | A4 / A4, A3, A2 | 5 (C5) | `study.test.ts`, `learning.test.ts`, `studyFlow.test.ts` |
| P-13 | Protected answer keys | I1 §17; P6 | §2.6 | Yes: split paper and key types | Yes: separate documents; key only on a separate authorized request, never under an exam lock | Type-level absence of answers in the paper | Additive (`practiceExam` deprecated) | A4 / A4, A2 | 5 (C5) | `study.test.ts` |

**Other Agent 5 items that touch Agent 2:**

| Agent 5 item | Agent 2 position |
|---|---|
| I1 §4 `ActivationEvent` epoch / firstSeen | Agree. This is breaking for the exact-key validator, so it needs a coordinated PR (C2) |
| I1 §6 `AnswerRequest` optional fields | Agree. `authorization` is never derived from recognized text |
| I1 §7 document kind | Agree. The composer already separates answer, paper, key and clarification |
| I1 §18 `VersionedStore` | Agree. Required before multi-process use (Agent 6 §2.1) |
| I1 §22 shared model-output validator | Agree in principle. `response.ts` plus `neutralize` is the candidate; limits must match `QWEN25_1_5B_PROFILE` |

## 2. Divergences between Agent 5 and Agent 6, and Agent 2's position

> **P1e update:**
> - #24b remains a documented divergence: a cancelled pass cancels only what it claimed, and `cancel(key)` is the durable cancellation.
> - #36b/#36c remain `needs-owner`.
> - D-30 (radicals) is fixed.
> - `reconcile()` gains additive `responseId` and `contentHash` fields, and device titles carry a response-id suffix.
>
> - #23b is preserved: a trial lease that broke it was withdrawn. Ledger compare-and-set needs no contract change. See [INTEGRATION-HANDOFFS-P1E.md](INTEGRATION-HANDOFFS-P1E.md).
>
> See [OWNER-DECISIONS-P1E.md](OWNER-DECISIONS-P1E.md).

| Topic | Agent 5 | Agent 6 | Agent 2 today |
|---|---|---|---|
| Corrupt stored PDF, nothing known to be sent (K-6 #36b/c) | Reference ends in `failed` | §2.14: delivery → `needs-owner` | **`needs-owner`**: never re-rendered, never uploaded. A `composed` entry may follow an owner-released retry after "absent", which is no proof that nothing was sent |
| Cancelled delivery (D-23, OD-1) | Recommends abandon / never resume (owner decision pending) | — | **Request cancellation implemented** (P1e; Agent 5 H2-1): `cancel(requestKey)` → durable `cxl-<key>` marker → abandoned, never resumed, resend refused. **Pass cancellation** (aborted signal): unclaimed entries stay `composed` and are re-checked (lock, epoch, marker) before any later dispatch; cancellation mid-upload → `delivery-unknown`. Pass scope changes only on the owner's OD-1 decision |
| JSON output format (P-3) | Out of contract until approved | O-10 excludes `format` | Prompt-level JSON only |

## 3. Integration order (proposed)

1. **C3 answer structure** (P-1, P-11): additive and independent.
2. **C1 identity and journal** (P-2, P-4, P-7, P-8): after Agent 1's B1/B2 evidence.
3. **C2 activation** (P-6, P-10, `ActivationEvent`): after C1.
4. **C4 science** (P-5, P-9): after C3.
5. **C5 tutoring** (P-12, P-13): after C3 and C4, with Agent 6 sign-off.
6. **C6 LLM** (P-3): only if the owner and Agent 6 approve `format`.

Agent 2's adapters (`IdentitySource`, `DeliveryPort`, `evidence.ts`, heading-prefix roles) are written so each PR replaces an adapter without behaviour change. The tests listed above are the regression set for each swap.

## 4. Evidence: Agent 5 compatibility suites (run read-only, isolated worktrees)

`tests/agent5/compat/*.test.ts` from `3821dcb`, with `A5_IMPL_A2` pointing at a copy of the Agent 2 tree:

| Agent 2 revision | Tests | Pass | Fail | Skipped | TODO |
|---|---|---|---|---|---|
| `6f586fc` (P1c end) | 94 | 51 | 30 | 10 | 3 |
| P1d checkpoint 6 | 94 | 78 | 3 | 10 | 3 |

- No case that passed at `6f586fc` fails now; 27 cases moved from fail to pass.
- The 3 remaining failures are the two divergences above: K-3 #24b, which follows OD-1, and K-6 #36b/#36c, where Agent 2 follows Agent 6 §2.14.
- These are Agent 5's advisory tests. Agent 6 verifies the findings.
