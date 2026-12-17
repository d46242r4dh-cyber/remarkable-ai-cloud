# I3 readiness report: integration preparation and contract verification

Agent 5, 2026-12-15. Work was limited to `docs/agent5/`, `tests/agent5/`, `tests/integration/agent5/` and `tests/fixtures/agent5/`. The following were not done or touched:
- production code, shared contracts, shared tests, other agents' files;
- branch creation, merges, `main`, pull requests;
- devices, real notebooks, model downloads, new dependencies.

## 1. Updated readiness assessment
- **Specification:** the contract sequence is complete and internally consistent. The 49 reference scenarios and the 7-step mock end-to-end workflow pass.
- **Production:** solve (A3) and render/validate (A2, A1) plug into the mock workflow. Activation and delivery (A2) and hint authorization (A3, A4) **fail** their adapters.
- **Merge readiness:** the nine other agents' heads and the Agent 5 checkpoint (ten heads in all) merge into `ed69d20` with no textual conflicts. The combined tree adds no failures beyond the known Windows-only set.
- **Overall:** ready to **start** an integration branch for mock integration once the owner authorizes it. **Not** ready for mock integration to be declared verified, nor for Windows or physical acceptance. **No feature has reached "Mock integration verified".**

## 2. Current blocking defects
| ID | Owner | Defect | Blocks |
|---|---|---|---|
| D-01 | A2 | a partial first-look batch sets the baseline | any physical ANSWER |
| D-03 | A2 | delivery ignores the lock epoch | delivery |
| D-04b/c | A2 | an identity-less LOCK is ignored; a first-look LOCK is consumed | lock guarantee |
| D-20 | A2 | re-upload on "absent" | delivery |
| D-16 | A2 | corrupt stored PDF is uploaded or re-rendered | delivery |
| D-05, D-19 | A4 | hint leakage via LaTeX, plots, or when no answer is known | tutoring |
| D-06 | A3 | corrected value leaked under hints-first | check-my-work |
| D-07 | A3 | trailing `=` refused | first arithmetic milestone |
| D-10, D-21 | A1 | mocks are idempotent and unbounded | trustworthy delivery and storage tests |
| D-02, D-04a, D-08 | A2, A4 | open by review, not re-tested | — |
| S6-E01 | A2 | provider cancellation (Agent 6) | — |

## 3. Reference-model compatibility results
49/49 reference-model pass on Node 22 and 24. The classification is in I3-VERIFICATION §4:

| Classification | Count |
|---|---|
| Production pass | 12 |
| Production fail | 13 (+1 observed) |
| Pending shared contract | 8 |
| Missing interface + pending Windows | 5 |
| Reference-model only | 10 |

## 4. Production verification results
Adapters run at A2 `a530cf2`, A3 `c5ee646`, A4 `06c240d`: 45 tests, 22 pass, **12 fail** (every failure is an expected, registered defect), 9 skipped as pending, 2 todo.

| File | Tests | Pass | Fail | Other |
|---|---|---|---|---|
| `a2.compat` | 15 | 8 | 7 | — |
| `authorization.compat` | 10 | 5 | 5 | — |
| `store.compat` | 13 | 2 | — | 9 pending, 2 todo |
| mock E2E | 7 | 7 | — | — |

Default suite (no `A5_IMPL_*`) on this branch: 827 tests, 689 pass, 100 fail (the unchanged Windows-only set from `main`), 36 skipped, 2 todo.

## 5. Seven contract packages
I3-CONTRACT-PACKAGES: P1 answer structure, P2 storage and journal, P3 identity, P4 activation and authorization, P5 scientific results, P6 tutoring and authorization (with the deletion and retention annex), P7 language-model settings. Proposed approval order: P3 → P2 → P4 → P1 → P5 → P6 → P7.

## 6. Dependency matrix
I3-DEPENDENCY-MATRIX: Agents 1–11 with all ten columns, plus the critical path.

## 7. Mock end-to-end readiness
I3-MOCK-E2E-READINESS. The 11 steps run with no Ollama and no device; 7 tests cover the 5 required failure classes.
- Passes with reference stages.
- Passes with production A3 and A2 stages.
- Passes in the combined dry-run tree.

## 8. Proposed integration branch and exact commit sequence
I3-INTEGRATION-BRANCH-PROPOSAL.
- Branch `integration/i3-mock` from `ed69d20`.
- Merge order: A1 `eb15e33` → A3 `c5ee646` → A4 `06c240d` → A2 `a530cf2` → A6 `c220053` → A9 `1f29915` → A7 `2bae5e9` → A8 `717f9a4` → A10 `7606ee8` → A5 (final I3 commit).
- Checkpoints CP0–CP6 with rollback that touches only the integration branch.

## 9. Updated Agent 1 handoff
AGENT1-COORDINATION-HANDOFF §4, items H-15..H-24. These are for relay at the owner's discretion; they do not interrupt B1/B2.

## 10. Security and reliability acceptance requirements
- **Security (Agent 6 signs off):**
  - S6-D01..D04, I01, I04, I05 and E01 closed.
  - D-05, D-06 and D-19 closed.
  - No network or real data in tests; privacy scan shows 0 findings.
  - Path-safe keys; storage fails closed on corruption.
  - Exam papers carry no answer key; learning memory is off by default.
- **Reliability (Agent 9 signs off functional work; Agent 5 signs off integration):**
  - Exactly-once activation and delivery on a non-idempotent mock.
  - A restart produces no duplicate.
  - Unknown outcomes are never retried automatically.
  - All 13 storage scenarios pass on Windows.
  - Agent 9's suites have no new failures, and their known-defect todos are closed by fixes.
  - Budgets are enforced, with every request counted.

## 11. Remaining owner decisions
1. Approve the contract packages P1–P7 (Decision 8 still requires final approval before production work).
2. Choose the publish primitive (Agent 1 must prove it on Windows) and set `retainedRevisions`.
3. Copied notebooks: treat them as new commands that need a baseline (proposed).
4. Unidentified-lock recovery: allow "confirm ignore" at the PC, or require removal on the tablet only.
5. Hint conservative-phrase list, and whether step mode may show intermediate values.
6. Whether numeric-only checks count as `verified`.
7. Retention policy for operational security records (90 days proposed).
8. Integration branch authorization (name, base, commit list).

## 12. Recommended production implementation authorization
In this order, each step as a separate approval:
1. **A2:** fix D-01, D-03, D-04, D-16 and D-20 on its own branch, with `a2.compat` as acceptance.
2. **A4:** fix D-05, D-19 and D-08; **A3:** fix D-06 and D-07.
3. **A1**, when it suits its B1/B2 plan: mock updates (D-10, D-21).
4. Contract PRs **P3 and P2** into the integration branch after Agent 1's B1/B2 evidence; then P4, P1, P5, P6, P7.
5. Creation of `integration/i3-mock` with the commit list in §8.

Windows store implementation and physical work stay with Agent 1 under their own authorizations.

## 13. Latest commit and remote verification
See the final I3 report message. The I3 documentation commit is recorded there with its `git ls-remote` verification.
