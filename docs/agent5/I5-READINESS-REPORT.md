# I5: final report (Agent 5, Architecture, Shared Contracts and Integration Lead)

**Date:** 2026-12-15.
**Branch:** `claude/laughing-carson-w2zon4`.
**Starting checkpoint:** `33c3a1fb206d34e9d9891e112aea3d5c28a5f1bf`. **Base:** `main` @ `ed69d20`.

**What did not happen in I5:**
- Nothing was merged. `main` was not modified.
- No pull request was opened. No force-push.
- No persistent integration branch was created.
- No shared contract, production code, mock or other agent's file was changed.
- No physical contact, Ollama execution, external AI call, new dependency or storage activation.

## 1. Owner decision package
See I5-OWNER-DECISIONS. Status: **proposed, pending explicit owner confirmation.**

| # | Decision | Recommended |
|---|---|---|
| OD-1 | D-23 cancelled delivery | Never resume. Abandon if demonstrably not sent. Preserve unknown. No blind retry. Replacement only by a new owner-authorized request, keyed for duplicate prevention. |
| OD-2 | Storage | Exclusive-create versioned publication; integrity headers; CAS; no silent overwrite; Windows-safe keys. Current + 3 revisions (learning classes keep 1, with `purgeOlder`). Lock never rolls back (epoch high-water mark). Corrupt or missing security state fails closed. Logical deletion, revision cleanup, backups and forensic erasure are defined (no erasure claim). |
| OD-3 | Notebook identity | Device-backed keyed identity only. Fingerprints only suppress. No identity means no automatic ANSWER, but LOCK still locks. |
| OD-4 | Unidentified LOCK | Conservative lock; recovery only at the PC; handwritten UNLOCK never overrides PC or exam locks. |
| OD-5 | Tutoring | Adaptive default, safe hints first, explicit progression, never auto-reveal, never empty. |
| OD-6 | Context | 4096 tokens, provisional, refused (never truncated) when over budget; final after Agent 1 and Agent 7 evidence. |

Reference models updated to these decisions (test-only):
- **D-23 semantics and owner-authorized replacement:** `tests/agent5/models/lifecycle.ts`, 4 new tests.
- **Windows-safe keys and current + 3 retention:** `tests/agent5/models/versionedStore.ts`, 2 new tests.

## 2. Exact P3 and P2 proposals
See I5-CONTRACT-P3-P2. Each package gives:
- the exact current interface, quoted from `src/contracts/` @ `ed69d20`, and the exact proposed interface;
- reconciliation with Agents 1, 2, 4, 6, 9 and 11;
- ownership, security and functional invariants;
- compatibility and migration;
- consequences of missing or invalid fields;
- acceptance tests, dependencies and rollback.

**Key resolutions:**

| Package | Topic | Resolution |
|---|---|---|
| P3 | Identity | The identity decides eligibility; a fingerprint can only suppress, so copied commands stay suppressed (A2 and A6) without fingerprint identity. |
| P3 | Notebook key | A1's per-installation HMAC. |
| P3 | Request key | `requestKey = responseId`, with the PDF hash in its own `contentSha256` field. |
| P3, P2 | Key alphabet | A6's lowercase alphabet. |
| P2 | States | The 13-state journal, with one-way maps from the A1 and A2 vocabularies. |
| P2 | Publication | Exclusive create, never rename-over (A6 SA-01). |
| P2 | Ambiguous outcomes | Never retried automatically (A6 over A1's "retry once"). |
| P2 | Delivery owner | `claimDelivery` single owner (D-26). |
| P2 | Upload results | Validated (D-27). |
| P2 | Retention | Per class: 4 for C1–C4, 1 for C5–C7. |

## 3. Remaining P1–P7 dependencies
See I5-CONTRACT-REMAINING. Order: P3 → P2 → P4 → P1 → P5 → P6 → P7.

| Package | Depends on | I5 deltas |
|---|---|---|
| P4 | P3, P2, OD-4 | The unchecked sweep is removed. `WatchedNotebooks` returns `null`, so the sweep fails closed. The epoch is re-checked before transport. Agent 9 note N-1 applies. |
| P1 | — (P6 consumes it) | One role vocabulary and one provenance vocabulary, with `curated-knowledge`. `clarification` and `unsupported` get no exemption. One `figures` type. |
| P5 | P1 | Evidence labels: checked, exact, approximate, rule, curated, unchecked. A trailing "=" is evaluation inside ANSWER only. |
| P6 | P1, P5, OD-5 | One level vocabulary (hint-only, step, full) and A4's reason. Agent 6 sign-off is mandatory. |
| P7 | Agent 1 configuration, Agent 7 measurement, OD-6 | `responseFormat` is excluded until A6 approves. |

**Principle:** optional fields never bypass safety. A missing or invalid optional field always takes the restrictive path.

## 4. Verified defect corrections
All of these are compatibility-verified. Each was reproduced at its original commit and passes the same unchanged test at the fixing commit. Agent 6 and Agent 9 sign-offs are pending.

| Defect | Corrected at |
|---|---|
| D-01 (polling and first look) | A2 `bbcd834` |
| D-04 | A2 `bbcd834` |
| D-22 | A2 `bbcd834` |
| D-03 | A2 `29bd121` |
| D-20 | A2 `29bd121` |
| D-26 (new) | A2 `29bd121` |
| D-27 (new) | A2 `29bd121` |
| D-16 (safety: no upload, no re-render) | A2 `29bd121` |
| D-06 (Agent 3 part) | A3 `73596a9` |
| D-07 | A3 `73596a9` |
| D-05 / D-19 (Agent 4) | A4 `3c1cffb`; still at `0b4ae66` |
| X-I4-1 | Resolved by Agent 9 at `a6ec2e0` |

Positive controls were added so that no closure can pass vacuously (I5-VERIFICATION §3).

## 5. Remaining production incompatibilities

| ID | Owner | Description | Test |
|---|---|---|---|
| D-01 residual | A2 | An export that omits page 0 lets the ANSWER on that page be answered | `a2.compat` K-7 #4 |
| D-23 | A2 | Awaits OD-1 | `a2.compat` #24b |
| D-16 terminal state | P2 decision | `needs-owner` vs `failed` (safe) | `a2.compat` #36b, #36c |
| D-06 (A2 policy), D-19, D-24, D-25, D-28 (new) | A2 `src/ai/study.ts` | Hint-policy leaks (§6) | `a2study.compat` 8 fail; `hintpolicy.compat` 5 fail |
| D-29 (new) | A3 | A stated air-resistance condition is overridden by the "air resistance is neglected" assumption; the drag-free range is returned as verified | `a3science.compat` |
| X-I5-1, X-I5-2 (new) | A9, A2 | Combined-tree incompatibilities (I5-INTEGRATION-BRANCH-PROPOSAL §3) | Agent 9 `recovery.test.ts` |
| D-10, D-21 | A1 mocks | Mock behaviour (todo markers) | `store.compat`, `a2.compat` |

## 6. Hint-policy status
See I5-HINT-POLICY.

**Agent 4 (`0b4ae66`) and Agent 3 (`03a3231`) pass every class tested:**
- scientific notation, tables, coinciding values;
- LaTeX, plots, unknown final answer;
- non-empty hints.

**Agent 2's composition policy (`3157df8`, unchanged since `de97539`) still leaks through:**
- equivalent numbers, fractions and decimals, and scientific notation (D-25);
- values coinciding with question numbers, or 0 and 1 (D-28);
- clarification and unsupported sections (D-24), which reach conversation memory through the real flow;
- unknown final answers (D-19);
- corrections inside check text (D-06, A2 part).

**What already holds in Agent 2:**
- Metadata, tables and plot labels are protected.
- Memory stores only shown text.

**Limitations:**
- Indirect hints cannot be ruled out by text matching. Classification is required, and complete semantic prevention is not claimed.
- The reference `quantities()` now parses scientific notation; a bare `10^5` is a known limitation.

## 7. Branch inventory (`git ls-remote`, refreshed during I5)

| Branch | Agent | Head | Changed in I5 |
|---|---|---|---|
| `main` | — | `ed69d20` | no |
| `agent1/b1-b2-preparation` | 1 | `be2bd55` | no |
| `claude/hopeful-hypatia-airb3y` | 2 | `3157df8` | yes |
| `claude/gracious-franklin-mu1roc` | 3 | `03a3231` | yes |
| `claude/cool-johnson-gv6yvt` | 4 | `0b4ae66` | yes |
| `claude/laughing-carson-w2zon4` | 5 | this batch | yes |
| `claude/gracious-ptolemy-diqzze` | 6 | `fee2c9f` | yes |
| `claude/beautiful-hawking-43ub15` | 7 | `ed7ca0b` | yes |
| `claude/eloquent-feynman-1tsz2b` | 8 | `f6d0940` | yes |
| `claude/eager-meitner-t259yf` | 9 | `a6ec2e0` | yes |
| `claude/friendly-fermi-u5mlzi` | 10 | `7564e67` | no |
| `claude/upbeat-ritchie-i1tds2` | 11 | `d2cc2a6` | yes |

No source touches `src/contracts/`, `tests/mocks/` or `package.json`, and no file is touched by two sources.

## 8. Windows handoff
AGENT1-COORDINATION-HANDOFF §6 covers H-25..H-33. All items are advisory and must not interrupt B2:

| Item | Topic |
|---|---|
| H-25 | Stable notebook and page identity |
| H-26 | Windows-safe keys |
| H-27 | Exclusive-create publication |
| H-28 | Concurrent updates and the two-process CAS |
| H-29 | Corrupt state |
| H-30 | Lock persistence and rollback |
| H-31 | Revision retention and learning-data deletion |
| H-32 | Duplicate-prone tablet and unknown upload outcomes |
| H-33 | Physical prerequisites |

## 9. Integration proposal
See I5-INTEGRATION-BRANCH-PROPOSAL:
- name `integration/i5-mock` (not created); base `ed69d20`;
- 11 exact source commits, merge order and contract order;
- conflict ownership;
- expected test baselines;
- privacy scans and independent Agent 6 and Agent 9 reviews;
- checkpoints and rollback.

## 10. CP0 and CP1 acceptance criteria

**CP0** (mock-only baseline of the 11 heads, no contract change):
1. 0 conflicts.
2. Every Linux failure also fails by exact identity on its own branch.
3. The platform-only set equals the 114 listed, and passes or is explained on Windows.
4. Adapters inside the tree match the per-head results.
5. Privacy 0.
6. Ownership clean.
7. Todo count recorded (102).
8. Independent Agent 6 and Agent 9 reviews.

**Currently not met:** X-I5-1 and X-I5-2.

**CP1** (CP0 plus only the owner-approved packages, recommended P3 then P2):
1. CP0 accepted first.
2. Package acceptance tests pass. Windows items are recorded as *pending Windows*, never as passed.
3. No new failure identity except tests changed on purpose, each listed in its PR.
4. Adapters do not regress, and the `store.compat` D-21 todos become passes.
5. Validator and producer change in the same commit.
6. Agent 6 signs off P3 and P2.
7. The P2 data-rollback plan is in place.
8. Privacy and ownership checks pass.

## 11. 30-feature dashboard
See I5-FEATURE-DASHBOARD. Every feature has all Part K fields.

| Status | Count |
|---|---|
| Research only | 1 |
| Reference or prototype only | 6 |
| Isolated production tested | 23 |
| Compat (all adapters pass) | 6 |
| Compat partial | 4 |
| Mock-integrated | 0 |
| Security signed off | 0 |
| Reliability signed off | 0 |
| Windows verified | 0 |
| Physically verified | 0 |
| Release ready | 0 |

**No overall completion figure is computed.**

## 12. Readiness gates
`readiness-gates.json` now has **52 gates**: 8 passed, 22 pending, 21 blocked, 1 not applicable.

| Change | Gates |
|---|---|
| New, each tied to a new I5 requirement | S-delivery-reservation (D-26), S-upload-validation (D-27), S-windows-keys (S6-C05), V-stated-conditions (D-29), P-learning-revisions (S6-G10), O-tutoring-default (OD-5), O-context-size (OD-6) |
| Newly passed | V-trailing-equals (D-07 corrected) |
| Blockers updated | Every gate whose blocking defect was corrected |

No Windows or physical gate is passed (structural test). Agent 11's proposed feature gates (G-F06, G-F14/F16, G-CTX, G-F15, G-INT, G-W) are recorded as future gates, not added, because none applies to CP0 or CP1.

## 13. Security and reliability dependencies
**Agent 6 (security):**
- confirm the Agent 2 closures: S6-D01..D06, I01, I05;
- confirm the Agent 3 closure of D-06;
- S6-C05 key rule;
- S6-G10 learning retention;
- mandatory sign-off of the unified P6 policy;
- review of OD-1..OD-6;
- review of the X-I5-2 rule (hash-verified re-render).

**Agent 9 (reliability):**
- N-1: polling-path partial-baseline test, and switching to the checked sweep;
- X-I5-1 and X-I5-2 expectations, after the owner or contract decision;
- N-2: add the D-29 stated-condition refusal.

**Agent 1 (advisory, via the coordination conversation only):** H-25..H-33.

## 14. Test results
See I5-VERIFICATION.

| Suite | Result |
|---|---|
| Reference, Node 22 and 24 | **113/113** |
| Compatibility without env | 94 tests: 0 fail, 89 skipped, 3 todo, 2 pass |
| Compatibility with env (refreshed heads), Node 22 and 24 identical | 118 tests: 87 pass, **18 expected production failures**, 10 skipped, 3 todo |
| Default full suite on this branch | 950 tests: 746 pass, 100 fail, 101 skipped, 3 todo |
| Combined tree | 2,816 tests: 2,493 pass, 116 fail, 105 skipped, 102 todo |

- The 100 default-suite failures are the unchanged Windows-only identities on `main`.
- Combined tree: 114 environmental failures plus 2 real incompatibilities, by exact identity. 0 failures disappear in combination.

## 15. Privacy and ownership
- Privacy scan: **0 findings** before every commit.
- Every I5 commit touches only `docs/agent5/`, `tests/agent5/`, `tests/fixtures/agent5/` and `tests/integration/agent5/`.
- Synthetic data only. No credentials or private identifiers.

## 16. Checkpoint commits

| Commit | Content |
|---|---|
| `e7977e1` | Polling-path activation and delivery compatibility tests (rig extraction, D-26, D-27) |
| `645826d` | **Checkpoint 1:** owner decisions, exact P3/P2 proposals, P1/P4–P7 deltas, model updates |
| `38dee63` | **Checkpoint 2:** activation and delivery coordination, defect register D-26..D-28 |
| `9a5ff17` | **Checkpoint 3:** unified hint-policy compatibility (`hintpolicy.compat`), fixture and reference tests |
| `3821dcb` | **Checkpoint 4:** Windows storage and identity handoff, coordination notes, `a3science.compat`, D-29 |
| `d2d1bcf` | **Checkpoint 5:** integration proposal with CP0/CP1, refreshed-head verification, combined-tree comparison |
| (final commit) | **Checkpoint 6:** Agent 11 review, 30-feature dashboard, 52 readiness gates, README, this report |

## 17. Remote verification
After each push, `git ls-remote origin claude/laughing-carson-w2zon4` was checked against the local `HEAD`. The final commit hash and its remote verification are given in the chat report that accompanies this file.

## 18. Remaining limitations
- Every owner decision is proposed, not confirmed. P3, P2 and the other packages are documentation, not implemented contracts.
- "Corrected" is Agent 5 compatibility evidence. It is not a security or reliability sign-off.
- Compatibility adapters exercise production modules with synthetic rigs and mocks. They do not prove Windows storage, transport, identity or physical behaviour.
- No Windows run and no physical evidence exists. 114 combined-tree failures can only be judged on Windows.
- The single-owner delivery reservation (D-26) is verified in-process only. Cross-process proof needs the P2 store.
- Indirect hint leakage cannot be excluded by text matching. Structured classification is required, and complete prevention is not claimed.
- Agent 2's hint policy, D-23 and the D-01 page-0 gap remain open. D-29 is new and open.
- Heads moved during I5. They must be re-checked with `git ls-remote` immediately before any integration.
- The combined-tree baseline is Linux and Node 24 only.

**Awaiting authorization.** No further action is taken until the owner or ChatGPT issues the next assignment through the coordination conversation.
