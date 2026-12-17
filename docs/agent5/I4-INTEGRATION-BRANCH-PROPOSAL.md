# I4: updated integration branch proposal (Part G)

Agent 5, 2026-12-15. **Proposal only.**
- The official branch is **on hold (D8)**. Nothing was created or pushed and `main` is untouched.
- The verification below used a disposable, detached scratch merge in Agent 5's scratch space. It was never pushed and was deleted afterwards.

This document supersedes I3-INTEGRATION-BRANCH-PROPOSAL for heads and results. Checkpoint definitions CP0–CP6 are unchanged and repeated here.

## 1. Name and base
- Name: `integration/i3-mock`. It may be renamed `integration/i4-mock` at the owner's choice.
- Base: `main` @ `ed69d20b5e7b30c51cff6b55499d39675a03b780`. Every source branch below has this merge base.

## 2. Source commits and merge order (newest heads, re-verified during I4)
| # | Agent | Branch | Commit | Type |
|---|---|---|---|---|
| 1 | 1 | `agent1/b1-b2-preparation` | `7761b9c` | production (device, storage still disabled, CLI) |
| 2 | 3 | `claude/gracious-franklin-mu1roc` | `93a9453` | production (science) |
| 3 | 4 | `claude/cool-johnson-gv6yvt` | `3c1cffb` | production (study) |
| 4 | 2 | `claude/hopeful-hypatia-airb3y` | `6f586fc` | production (recognition … composition) |
| 5 | 6 | `claude/gracious-ptolemy-diqzze` | `e94df87` | tests and docs |
| 6 | 9 | `claude/eager-meitner-t259yf` | `543855b` | tests and tools |
| 7 | 7 | `claude/beautiful-hawking-43ub15` | `c4dfe51` | benchmarks and docs |
| 8 | 8 | `claude/eloquent-feynman-1tsz2b` | `453ca69` | benchmarks and docs |
| 9 | 10 | `claude/friendly-fermi-u5mlzi` | `7564e67` | docs and SVG |
| 10 | 11 | `claude/upbeat-ritchie-i1tds2` | `4f42e75` | research and prototypes (outside `src/`) |
| 11 | 5 | `claude/laughing-carson-w2zon4` | final I4 commit (report item 1) | tests and docs |

**Before integration**, re-run `git ls-remote` immediately before merging. If any head has moved, the owner re-approves the list.

**Contract order:** P3 → P2 → P4 → P1 → P5 → P6 → P7, each as its own PR into the integration branch after owner approval (I4-CONTRACT-FINAL).

## 3. Scratch verification (I4 heads, Node 24, Linux)
- **Merges:** all 11 sources merged with **0 conflicts**. No two branches touch the same file; none touches `src/contracts`, `tests/mocks`, `package.json` or the boundary tests.
- **Full suite:** 2 331 tests · 2 062 pass · **112 fail** · 83 skipped · 74 todo.
  - **111 failures** are platform-only and also fail on their own branch under Linux: `storageRoot`, `exportPdf`, `snapshotStore`, `remediation1c7a`, `cliCommands`, `experimentRun` (Windows storage and export), and `productionGate`, `codeLocation` (Windows paths).
  - **1 failure is caused by combining branches (X-I4-1):** Agent 9 `physics.test.ts:91` expects projectile range to be refused, but Agent 3 now solves it. Agent 9 resolves this by updating the expectation.
- The 74 todos are known-defect markers from Agents 5, 6 and 9. They must reach 0 through fixes, never by deletion.
- Agent 5 production adapters inside the merged tree, pointed at the tree itself: same 23 failures as in I4-VERIFICATION §3.

## 4. Conflict ownership
| Area | Resolves |
|---|---|
| `src/contracts/*` | package owner (I4-CONTRACT-FINAL), A5 review |
| `tests/mocks/*` | A1 |
| activation, journal, delivery, study policy at composition | A2 |
| unified authorization policy | A4 (A3 and A2 review) |
| security suites | A6 |
| reliability suites (incl. X-I4-1) | A9 |
| benchmarks | A7, A8 |
| prototypes | A11 |

## 5. Checkpoints, gates and rollback
| CP | After | Gate (objective) | Rollback |
|---|---|---|---|
| CP0 | merges 1–4 | full suite: only the platform-only failures | reset the integration branch to `ed69d20` |
| CP1 | merges 5–11 | X-I4-1 resolved by A9; todo count recorded | revert the offending merge |
| CP2 | each contract PR | validators, mocks, adapters re-run; package acceptance criteria | revert that PR |
| CP3 | defect fixes | `a2.compat`, `a2study.compat`, `authorization.compat` 0 failures; Agent 6 activation, delivery and study suites with no todo for the closed IDs | revert the fix |
| CP4 | mock integration verified | readiness and adversarial workflows switched to Agent 2's production activation and delivery: 23/23 | stay at CP3 |
| CP5 | Windows | Agent 1: 13 storage scenarios, publish primitive, platform-only files pass on Windows | no physical work |
| CP6 | physical | owner-authorized acceptance (Agent 6 PHYSICAL-ACCEPTANCE-PLAN, Agent 1) | stop; AI locked |

Every checkpoint also requires:
- **Privacy:** `scripts/privacyScan.ts` reports 0 findings.
- **Ownership:** each merged commit touches only its agent's paths; check with `git diff --name-only <base> <commit>`.
- **Boundaries:** boundary and production-safety tests pass.
- **Main is protected:** nothing reaches `main` without a separate owner decision and a reviewed PR; no force-push.

## 6. Required Windows tests
- P2: the 13 storage scenarios, including crash, torn-write and bit-flip injection.
- The publish primitive refuses an existing name.
- Two-process CAS race.
- Lock and epoch persistence across restart.
- The platform-only test files listed in §3.

## 7. Security and reliability gates
See `readiness-gates.json`, areas security and reliability. **Agent 6 signs off** CP3 (G-A1 activation, upload, hints, learning privacy). **Agent 9 signs off** functional reliability. Agent 5 signs off CP4.
