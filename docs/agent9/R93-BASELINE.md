# Agent 9 R9.3 §A: branch refresh and combined-tree baseline

- **Date:** 2026-12-15.
- **Starting checkpoint:** `f3019c7`, the end of R9.2. All R9.1 and R9.2 documents and tests are preserved.
- **Method:**
  - Disposable trees: main plus each branch's changed paths, refused on any path conflict; none occurred.
  - Node 26.15.0 on Linux x64.
  - The repository command: `node --test --test-concurrency=1 --test-timeout=60000 "tests/**/*.test.ts"`.
  - JUnit reports compared by test identity with `tools/agent9/junitDiff.ts` and a name and file set comparison.
- No branch was modified or merged. **Linux results only.** Windows results are listed separately in the handoff and do not exist yet.

## 1. Inventory

The "R9.2 cutoff" column is the fixed review cutoff of the R9.2 final report. "R9.3 head" is the head fetched for this review. Changes after it are not covered.

| Agent | Branch | R9.2 cutoff | R9.3 head | Commits since | Main change (owner's description; claims verified only where stated) |
|---|---|---|---|---|---|
| main | `main` | `ed69d20` | `ed69d20` | 0 | — |
| 1 | `agent1/b1-b2-preparation` | `be2bd55` | `be2bd55` | 0 | — |
| 2 | `claude/hopeful-hypatia-airb3y` | `43cd500` | `43cd500` | 0 | — |
| 3 | `claude/gracious-franklin-mu1roc` | `d4ac3ea` | **`97f58d7`** | 1 | Remediation of R9-M05, M07 and M09, and of S6-F07r, F12, F16 and F17 (9 files) |
| 4 | `claude/cool-johnson-gv6yvt` | `eedd9f5` | **`47ec426`** | 4 | Advanced practice exams, flashcard intelligence, planner, reports, security expansion |
| 5 | `claude/laughing-carson-w2zon4` | `c69b677` | **`e56ebfd`** | 5 | I6: owner decision package, contract proposals, readiness gates |
| 6 | `claude/gracious-ptolemy-diqzze` | `e00c4ad` | **`eaf9729`** | 2 | S4: adversarial acceptance tests, findings register (G14, F16, F17, F07r) |
| 7 | `claude/beautiful-hawking-43ub15` | `2f9dbc7` | **`5283820`** | 2 | P7.2: scientific and learning verification resources, LLM measurement plan |
| 8 | `claude/eloquent-feynman-1tsz2b` | `7ed9bab` | **`c305a6a`** | 7 | R8.3: diagram fixtures, resource guard (300 MB floor), PDF structure inspector |
| 10 | `claude/friendly-fermi-u5mlzi` | `7564e67` | `7564e67` | 0 | — |
| 11 | `claude/upbeat-ritchie-i1tds2` | `adb06bc` | **`8ed6093`** | 3 | F11.2: annotated-copy layout, context grants over search v2, integration gateway v2, 30-feature matrix |

## 2. Combined-tree baselines (repository command, Agent 9 tests not included)

| Tree | Tests | Pass | Fail | Skip | Todo |
|---|---|---|---|---|---|
| R9.2 final: main + A1–A4 at the cutoff | 2,314 | 2,188 | 114 | 12 | 0 |
| **comb4**: main + A1 `be2bd55` + A2 `43cd500` + A3 `97f58d7` + A4 `47ec426` + A11 `8ed6093` | 2,513 | 2,387 | **114** | 12 | 0 |
| **comb4all**: comb4 + A5 `e56ebfd` + A6 `eaf9729` | 3,091 | 2,804 | **114** | 133 | 40 |

**By identity:**
- **comb4 against the R9.2 final tree:**
  - 0 identities removed;
  - 199 added, all passing: 109 `tests/research/agent11`, 71 `tests/unit/study` (A4), 19 `tests/unit/subjects` (A3);
  - **the 114 failing identities are exactly the same set.**
- **comb4all:** the same 114 failing identities. A5 and A6 add skips (their tests skip when they need absent modules) and 40 todos (their open findings).
- **All 114 failures are Windows-only A1 storage and CLI identities** (see [R92-WINDOWS-HANDOFF.md](R92-WINDOWS-HANDOFF.md), Appendix B). No new Linux failure.

**Suites outside `tests/**`** (A7 `benchmarks/agent7`, A8 `benchmarks/agent8`, A10 prototypes) were not re-run in R9.3. Their results are those agents' own.

## 3. Agent 9 suite on comb4 (Agent 9's 293 R9.2 tests, unchanged)

255 pass, **0 fail**, 9 skip, 29 todo.

Three todos that failed at the R9.2 cutoff now pass at A3 `97f58d7`:
- R9-M05 adjacent;
- R9-M07;
- R9-M09.

They are converted to invariants only after their variants are tested (R9.3 CP2).

## 4. Agent 11 inclusion

A11's prototypes (`research/agent11`, `prototypes/agent11`, `tests/research/agent11`) are included in comb4. Their 109 tests pass on Linux. Agent 9's independent review of them is in R9.3 §J (CP5).
