# Agent 9 R9.2: refreshed baseline and verification of corrections (R9.2 §A, §B)

- **Date:** 2026-12-15.
- **Starting checkpoint:** `85cd06e`. The R9.1 baselines in [TEST-BASELINE.md](TEST-BASELINE.md) are preserved unchanged as historical evidence.
- **Method:** the same as R9.1.
  - Disposable trees built by `tools/agent9/overlay.sh`.
  - The repository command, run unchanged.
  - Node 26.15.0 on Linux x64, running as root.
  - Comparison by test identity with `tools/agent9/junitDiff.ts`.
  - Agent 9's own tests are excluded from the counts below.
- No branch was merged.

## 1. Branch and commit inventory [V]

The remote heads were fetched with `git fetch origin` before review.

| Agent | Branch | R9.1 head | R9.2 head | Commits since | Change since R9.1 |
|---|---|---|---|---|---|
| main | `main` | `ed69d20` | `ed69d20` | 0 | — |
| 1 Device and Windows | `agent1/b1-b2-preparation` | `eb15e33` | `7761b9c` | 2 | 5 files: export recovery (stale lock, staging leftovers, Ctrl+C), "B1 complete"; tests only, no new `src` files |
| 2 Recognition, activation, AI, rendering | `claude/hopeful-hypatia-airb3y` | `1046a27` | `6f586fc` | 4 | 28 files, +4,062 lines. New: `src/ai/study.ts` (StudyService integration); `src/output/compose/figures/*` (structured figures); `pdf/mathLayout.ts` and `pdf/glyphs.ts` (2-D maths typesetting) |
| 3 Science | `claude/gracious-franklin-mu1roc` | `fd1e42a` | `8cf7f09` | 8 | 43 files, +4,812 lines. New: maths `advanced/{expo, functions, sequences, trig}`; physics `advanced/{projectile, incline, circuits, vectors}`; `biology/inheritance.ts`; shared `recognition`, `learning` and `visual` adapters |
| 4 Learning | `claude/cool-johnson-gv6yvt` | `706bbc7` | `316bf41` | 3 | 21 files, +2,663 lines. New: `study/authorization.ts`, `courses.ts`, `integration.ts`; session lifecycle (inactive and expiry eviction) |
| 5 Integration | `claude/laughing-carson-w2zon4` | `6a3145b` | `33c3a1f` | 9 | Contract and compatibility tests (`tests/agent5/`), DEFECT-REGISTER, I3 and I4 verification |
| 6 Security | `claude/gracious-ptolemy-diqzze` | `2334d59` | `c1d395b` | 9 | `tests/security/agent6` expanded; storage and upload security documents |
| 7 Performance | `claude/beautiful-hawking-43ub15` | — | `3621ec3` | 5 | `benchmarks/agent7/`, `docs/agent7/` (new branch) |
| 8 Recognition research | `claude/eloquent-feynman-1tsz2b` | — | `de4e638` | 4 | `benchmarks/agent8/`, `tests/fixtures/agent8/`, `research/agent8/` (new branch) |
| 9 (this agent) | `claude/eager-meitner-t259yf` | — | `85cd06e` → this batch | — | — |
| 10 UX | `claude/friendly-fermi-u5mlzi` | — | `7564e67` | 4 | `prototypes/agent10/`, `docs/agent10/` (new branch) |
| 11 (not in the assignment's agent list) | `claude/upbeat-ritchie-i1tds2` | — | `1dceae5` | 2 | `research/agent11/`, `prototypes/agent11/`, `tests/research/agent11/`. Recorded only; not reviewed further |

**Ownership boundaries [V]:**
- Every branch changes only its own areas: `src/<area>`, `tests/<area>`, `docs/agent<n>`, `benchmarks/agent<n>`, `prototypes/agent<n>`.
- No branch touches `src/contracts/`.
- No two branches touch the same path: `overlay.sh` refused no conflicts when combining A1–A6.

## 2. Full-suite results (repository command, Agent 9 tests excluded) [V]

| Tree | Tests | Pass | Fail | Skip | Todo | Δ vs main by identity |
|---|---|---|---|---|---|---|
| main | 743 | 631 | 100 | 12 | 0 | — |
| A1 `7761b9c` | 801 | 678 | **111** | 12 | 0 | 13 new failing identities, 2 removed (renamed): net **+11**, all Windows-only storage refusals. **+4 since R9.1**: `snapshotStore.test.ts` "interrupted-operation recovery (Agent 1)" × 4, all "Storage refused: unsupported platform" |
| A2 `6f586fc` | 1068 | 956 | 100 | 12 | 0 | 0 new failures |
| A3 `8cf7f09` | 1186 | 1074 | 100 | 12 | 0 | 0 new failures |
| A4 `316bf41` | 1086 | 974 | 100 | 12 | 0 | 0 new failures. One A4 test identity was renamed (`studyService.test.ts` "reset and deletion …") |
| A5 `33c3a1f` | 918 | 734 | 100 | 81 | 3 | 0 new failures; its new tests skip or todo alone |
| A6 `c1d395b` | 886 | 656 | 100 | 130 | 0 | 0 new failures; its tests skip when other agents' modules are absent |
| A7 / A8 / A10 | 743 | 631 | 100 | 12 | 0 | Unchanged: their tests live outside `tests/**` |
| A11 | 792 | 680 | 100 | 12 | 0 | 0 new failures |
| **Combined A1–A4** | 1912 | 1789 | **111** | 12 | 0 | Exactly A1's 111 Windows-only identities |
| **Combined A1–A6** | 2231 | 1997 | **111** | 81 | 42 | Exactly A1's 111 Windows-only identities. A5 and A6 contribute 42 todos (their open findings) and 69 skips |

**Agent-owned suites outside `tests/**`, run once in their own worktrees:**
- A7 `benchmarks/agent7/test`: 19/19 pass.
- A8 `benchmarks/agent8/test`: 43/43 pass.
- A10 `prototypes/agent10/validate.mjs`: 21 files, 0 problems.

These are recorded for completeness and were not re-assessed. Benchmark results are Agent 7's and Agent 8's.

**Environment dependencies:**
- All 111 failures and 12 skips need Windows (see the [handoff](WINDOWS-VERIFICATION-HANDOFF.md)).
- No new runtime dependency was introduced on any branch: `package.json` is unchanged everywhere.

**Integration compatibility:**
- A2 `6f586fc` now imports Agent 4's study API through `src/ai/study.ts`, and the combined tree builds and runs.
- Agent 3's solvers plug into Agent 2's chatbot unchanged.
- The provenance mismatch R9-I01 persists (§3).

## 3. R9.1 findings re-verified at the new heads [V]

Each finding was re-run with the **identical** R9.1 test against both the historical and the new tree:
- historical: `wt/combined` = A2 `1046a27`, A3 `fd1e42a`, A4 `706bbc7`;
- new: A2 `6f586fc`, A3 `8cf7f09`, A4 `316bf41`.

No owner document claims a fix for any R9 finding; Agent 5's dashboard still lists R9-P01 as open. The "fixed" rows below were established independently.

| Finding | Historical (R9.1 commit) | New commit | Verdict | Regression test now |
|---|---|---|---|---|
| R9-P01 (High) | fails @ `fd1e42a` | **fails** @ `8cf7f09` | **OPEN**. Extended to 4 more phrasings, all wrong *and* verified (§4 of the [defect register](FUNCTIONAL-DEFECTS.md)) | todo (7 tests) |
| R9-M01 | fails | fails | OPEN | todo |
| R9-M02 | fails | fails | OPEN | todo |
| R9-M03 | fails | fails | OPEN | todo |
| R9-M04 | fails | fails | OPEN | todo |
| R9-M05 | fails | fails | OPEN (adjacent: 27^(2/3), 16^(1/4), ln(e²) also "≈") | todo |
| R9-M06 = A5 D-07 | fails | fails | OPEN | todo |
| **R9-P02** | fails @ `fd1e42a` ("missing final velocity") | **passes** @ `8cf7f09` | **FIXED**. 3 adjacent assignment lists also pass; the old tree fails them (negative control) | **invariant** |
| R9-P03 | fails | fails | OPEN | todo |
| R9-P04 | fails | fails | OPEN | todo |
| R9-P05 | fails | fails | OPEN | todo |
| R9-B01 | fails | fails | OPEN (adjacent R9-B03 and R9-B04 found) | todo |
| R9-I01 | fails (A2 `1046a27` × A3 `fd1e42a`) | fails (A2 `6f586fc` × A3 `8cf7f09`): `chatbot.ts:151` filter and `render.ts:95` label unchanged | OPEN | todo |
| R9-C01 | fails | fails: renderers still ignore `warnings` | OPEN | todo |
| R9-C02 | fails | fails | OPEN | todo |
| R9-D01 | fails | fails | OPEN | todo |
| **R9-S01** = A5, S6-G08 | fails @ `706bbc7` ("sessions per scope (max 20)") | **passes** @ `316bf41` | **FIXED**. Adjacent: capacity still enforced for active sessions; the oldest inactive session is evicted and reported; an expired session is never resumed | **invariant** (+4 adjacent) |
| **R9-S02** | fails @ `706bbc7` ("temporary sessions (max 50)") | **passes** @ `316bf41` | **FIXED**. Adjacent: 50 *active* temporary sessions still refuse a 51st | **invariant** |
| Lock epoch = A5 D-03 = S6-I01 | fails @ `1046a27` | **fails** @ `6f586fc` (`engine.ts:413` unchanged) | OPEN | todo |
| Hints-first = A5 D-06 | fails @ `fd1e42a` | **fails** @ `8cf7f09` | OPEN | todo |

**Assertion changes:**
- No assertion was weakened.
- One plain test changed its *inputs*. Projectile range was in "topics outside the formula set are refused"; Agent 3 added projectiles at `8cf7f09`, so that input moved to a new test that checks the range against R = v²·sin(2θ)/g for 4 generated launches, with the stated assumptions required.
- Two topics that remain unsupported (photon energy, time dilation) replaced it in the refusal list.
