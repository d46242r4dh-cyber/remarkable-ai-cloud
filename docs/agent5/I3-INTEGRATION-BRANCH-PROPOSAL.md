# I3 — Integration branch proposal (section F)

Agent 5, 2026-12-15. **Proposal only. No branch has been created, nothing has been merged, `main` is untouched, and no pull request is opened.** Owner authorization is required for every step below.

## 1. Name and base
- **Name:** `integration/i3-mock`. It is for mock integration only and is never merged into `main` directly.
- **Base:** `main` @ `ed69d20b5e7b30c51cff6b55499d39675a03b780`. Every candidate below has merge base `ed69d20`.

## 2. Candidate commits (exact heads, verified 2026-12-15)
| Order | Agent | Branch | Commit | Commits since base | Content |
|---|---|---|---|---|---|
| 1 | 1 | `agent1/b1-b2-preparation` | `eb15e33` | 3 | B2 preparation, production data gate (production storage still disabled) |
| 2 | 3 | `claude/gracious-franklin-mu1roc` | `c5ee646` | 8 | science solvers |
| 3 | 4 | `claude/cool-johnson-gv6yvt` | `06c240d` | 9 | study engine and integration adapters |
| 4 | 2 | `claude/hopeful-hypatia-airb3y` | `a530cf2` | 9 | recognition, context, activation, AI, composition |
| 5 | 6 | `claude/gracious-ptolemy-diqzze` | `c220053` | 8 | security suites (test-only) |
| 6 | 9 | `claude/eager-meitner-t259yf` | `1f29915` | 1 | reliability suites (test-only) and tools |
| 7 | 7 | `claude/beautiful-hawking-43ub15` | `2bae5e9` | 3 | benchmarks and docs (outside the test glob) |
| 8 | 8 | `claude/eloquent-feynman-1tsz2b` | `717f9a4` | 1 | recognition scoring and synthetic datasets |
| 9 | 10 | `claude/friendly-fermi-u5mlzi` | `7606ee8` | 2 | design docs and SVG prototypes |
| 10 | 5 | `claude/laughing-carson-w2zon4` | final I3 commit (see report §13) | — | adapters, mock E2E, docs (test-only) |

Heads must be re-verified with `git ls-remote` immediately before integration; any change requires re-approval of the list.

## 3. Contract order and dependency order
- **Contract order** (PRs into the integration branch, after owner approval of each package): P3 → P2 → P4 → P1 → P5 → P6 → P7 (I3-CONTRACT-PACKAGES).
- **Merge order** (table above): providers before consumers (A1 → A3 → A4 → A2), then test-only and documentation branches.
- **Fix order** before mock integration is declared verified: A2 D-01, D-03, D-04, D-16, D-20 → A4 D-05, D-19, D-08 → A3 D-06, D-07 → A1 D-10, D-21 (mocks).

## 4. Conflict ownership
**Dry run:** a disposable, detached local merge in Agent 5's scratch space (not pushed, deleted afterwards) merged all ten heads with **0 textual conflicts**. No two branches modify the same file, and none modifies `src/contracts`, `tests/mocks`, `tests/unit/boundaries.test.ts` or `package.json`.

| Future conflict area | Owner who resolves it |
|---|---|
| `src/contracts/*` | that contract's owner (P-package table) and A5 review |
| `tests/mocks/*` | A1 |
| activation/journal | A2 |
| authorization policy | A4 (A3 and A2 review) |
| security suites | A6 |
| reliability suites | A9 |

## 5. Checkpoints and rollback
| Checkpoint | Gate | Rollback |
|---|---|---|
| CP0 after merges 1–4 | full suite = baseline (only the Windows-only failures, listed below) | reset the integration branch to `ed69d20` (only the integration branch; never `main`) |
| CP1 after 5–10 | security and reliability suites run; their known-defect `todo` count recorded (57 at dry run) | revert the offending merge commit |
| CP2 per contract PR | validator tests, mocks updated, adapters re-run | revert the PR merge |
| CP3 defect fixes | `a2.compat` and `authorization.compat` 0 failures; Agent 6 todo → pass | revert the fix |
| CP4 mock integration verified | mock E2E switched to production activation and delivery, 7/7 | stay at CP3 |
| CP5 Windows | Agent 1 Windows run: storage, export and the 13 store scenarios | no physical work begins |
| CP6 physical | owner-authorized B-series acceptance | stop; lock AI |

**Dry-run baseline (Linux, Node 24):** 1 989 tests · 1 789 pass · 107 fail · 36 skipped · 57 todo. All 107 failures are in files that already fail on Linux on their own branch: Windows-only `storageRoot` 38, `exportPdf` 28, `snapshotStore` 26, `remediation1c7a` 5, `cliCommands` 4, `experimentRun` 4, plus `codeLocation` 1 and `productionGate` 1 (both fail alone at `eb15e33`; they expect Windows paths). No failure is caused by combining branches.

## 6. Required tests at integration
- Full suite with `--test-concurrency=1`. Linux and Windows.
- With all `A5_IMPL_*` unset (the adapters are skipped), then with them set to the integration checkout itself.
- Privacy scan: 0 findings. Boundary and production-safety tests pass.

## 7. Security acceptance
Agent 6 signs off on CP3. Mandatory: S6-D01..D04, I01, I04, I05, E01 closed; hint leakage (D-05, D-06, D-19) closed; no network in tests; no real data.

## 8. Windows verification (Agent 1)
P2 storage scenarios on Windows. Proof that the publish primitive does not replace an existing file. The 6 Windows-only files pass. Lock and journal persistence across process restart.

## 9. Physical prerequisites (Agent 1 with the owner)
Document ID stability (P3). Listing delay and upload ambiguity behaviour. `expectedPages` from the real export. Per-answer request accounting within Agent 1's budgets. Ollama configured from Agent 7's measurements.

## 10. Privacy verification
Synthetic data only. Privacy scan on every checkpoint. No notebook names in titles or ids. Learning memory off by default. Delete-all leaves no resurrectable data.

## 11. Protection of `main`
Nothing goes from the integration branch to `main` without a separate owner decision and a reviewed PR. No force-push. No change to repository settings. Agents push only to their own branches.
