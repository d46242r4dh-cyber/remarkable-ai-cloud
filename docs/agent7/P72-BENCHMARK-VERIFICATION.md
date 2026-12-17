# P7.2 Part A: updated implementation benchmarks and baseline-failure analysis

**Labels:** see [README.md](README.md). Every number here is **[M] cloud**: Linux 6.18 container, Node v22.23.5, Xeon 2.1 GHz, 4 vCPU. These are **not** laptop measurements.

## 1. Branches discovered (2026-12-15, after the P7.1 report)

| Agent | Branch | P7.1 head | **P7.2 head** | New commits |
|---|---|---|---|---|
| 1 | `agent1/b1-b2-preparation` | `84c5fc5` | **`eb15e33`** | 1 (production data gate). `changeDetection.ts` unchanged |
| 2 | `claude/hopeful-hypatia-airb3y` | `0a9aa26` | **`6f586fc`** | 5 (recognition infrastructure: regions, ensemble, helper protocol, benchmark scoring; maths typesetting; figures; study integration) |
| 3 | `claude/gracious-franklin-mu1roc` | `fd1e42a` | **`b8cbdf6`** | 4 (exponentials and trigonometry, systems, physics modules, biology inheritance). No change to `limits.ts`, `evaluate.ts`, `factor.ts`, `functions.ts`, `run.ts` |
| 4 | `claude/cool-johnson-gv6yvt` | `5f3840c` | **`06c240d`** | 3 (class notes, curriculum, adapters). `deckTools.ts`, `memory.ts`, `storage.ts` and `session.ts` unchanged; `flashcards.ts` +11 lines |
| 5 | `claude/laughing-carson-w2zon4` | `cbdf033` | **`79499b5`** | I3 (matches the stated commit) |
| 6 | `claude/gracious-ptolemy-diqzze` | `63e8613` | **`342a82d`** | S2 |
| 8 | `claude/eloquent-feynman-1tsz2b` | — | **`88bef2d`** | R8.1 recognition research |
| 9 | `claude/eager-meitner-t259yf` | — | **`543855b`** | R9.1 checkpoint 3 |
| 10 | `claude/friendly-fermi-u5mlzi` | — | **`7564e67`** | UX10.1 final |
| 11 | — | — | **no remote branch found** | Agent 11's F11.1 is not visible to Agent 7. Part J is based on the feature registry only |
| main | `main` | `ed69d20` | `ed69d20` | unchanged |

## 2. Method

- **The same probe code** (`benchmarks/agent7/probes/`) ran against the P7.1 commits **and** the latest heads.
- **Both runs happened back to back** in the same session, on the same container, with the same fixtures and seeds, sequentially. This removes machine drift from the comparison. Comparing against the numbers recorded in P7.1 would not.
- Result sets:
  - `results/cloud-probe-p71-rerun.*` (old heads);
  - `results/cloud-probe-p72.*` (new heads);
  - `results/compare-p71-p72.*` (diff).
- **New in P7.2:** each result stores a SHA-256 digest of its first output, so correctness can be compared. The OS type and release are now recorded too.
- **Noise rule** (`compare.ts`): a change needs |Δ| ≥ 25 % **and** ≥ 1 ms.

## 3. P7.1 vs P7.2 comparison (54 scenario × size pairs)

| Result | Count | Details |
|---|---:|---|
| Same performance, identical output | 51 | Digests equal |
| Same performance, output changed | 1 | `p-a3-biology`: the answer is larger (new evidence notes and notice text), the same 0.88 ms |
| "Slower" | 1 | `p-a2-sha256` at 64 KB: 2.55 → 3.59 ms. Just at the 1 ms noise floor; the 1 MB and 4 MB sizes are unchanged. **Judged noise** (the module is unchanged) |
| Still failing | 1 | `p-a1-diff-pages` at 60 dense pages: heap exhausted at 512 MB, before and after |

**Defect status (resolved only when the criterion passes):**

| P7.1 defect | Criterion | P7.1 rerun | P7.2 head | Status |
|---|---|---|---|---|
| F1: A1 string fingerprints / OOM | C-1, C-2 | 1077 ms at 20 pages; OOM at 60 | 997 ms; **OOM at 60** | **Open** (code unchanged) |
| F3: A3 ineffective cancellation | C-6 | 2,290 ms after a 100 ms abort | **2,216 ms** | **Open** |
| F3: A3 `sqrt` graph cost | C-5 | 2,230 ms | **2,209 ms** | **Open** |
| A3 composite factoring | C-5 | 206 ms | **204 ms** | **Open** (under 250 ms, but uncharged work) |
| F4: A4 deduplication O(n²) | C-8 | 6,106 ms at 2,000 | **6,156 ms** | **Open** |
| A4 deck build O(n^1.7) | C-8 | 463 ms | **405 ms** | **Open** (> 250 ms) |
| F5: A4 whole-scope rewrite | C-9 | 182 ms / 50 records | **176 ms** (3.5 ms per record) | **Open** |
| A2 recognizes all pages per event | (W-6/W-13) | `answerFlow.ts` loop over all pages | Still `answerFlow.ts:169` | **Open** (design; see the secure staged-recognition proposal) |
| Memory-off zero writes (A4) | C-10 | 0 writes | **0 writes** | Holds |

**No P7.1 defect is closed.** None of the new commits touched the affected modules.

## 4. Analysis of the 100 baseline test failures (`npm test` on clean `main`, Linux, Node 22.23.5)

**Method:** each test file was run individually, then the error messages were grouped.

| File (Agent 1) | Failing | Dominant error |
|---|---:|---|
| `tests/integration/storageRoot.test.ts` | 33 | `Storage refused: unsupported platform`; `storage path refused: root is not a drive path` |
| `tests/integration/exportPdf.test.ts` | 28 | `Storage refused: unsupported platform` |
| `tests/integration/snapshotStore.test.ts` | 26 | `Storage refused: unsupported platform` |
| `tests/integration/remediation1c7a.test.ts` | 5 | `Storage refused: unsupported platform` |
| `tests/integration/cliCommands.test.ts` | 4 | Exit-code assertions downstream of the storage refusal (export, allowlist, lock lifecycle) |
| `tests/integration/experimentRun.test.ts` | 4 | `Storage refused: unsupported platform` (E2 download sequence) |
| **Total** | **100** | All other 37 test files pass |

**Root cause (code read):**
- `src/storage/snapshotStore.ts:215` throws `refused('unsupported platform')` when `process.platform !== 'win32'`.
- The storage module uses `path.win32` throughout and expects drive-letter roots: `path-form` and `root is not a drive path` errors.
- Error messages also show a Windows-style path conversion of a Linux temporary path (`'\\tmp\\…'`, an `ENOENT` in a `scandir`).
- **These are deliberate Windows-only safety gates, exercised on Linux.**

**Conclusion:**
- The P7.1 attribution "Node 22 vs Node 26" was **not supported**. The evidence points to the **platform**: Linux vs the Windows-only storage design.
- The Node version is not shown to cause any of the 100 failures. It cannot be fully excluded either, because Node 26 is not available here and no dependency may be installed.
- These tests are expected to pass only on Windows. On Windows they are Agent 1's suite, which Agent 1 reports green on the laptop: **[R], not verified by Agent 7**.
- **Recommendation to Agent 1 and Agent 9:**
  - mark Windows-only suites explicitly, for example a skip with a reason when `process.platform !== 'win32'`, so that cloud runs report "skipped (Windows-only)" instead of 100 failures that hide real regressions;
  - keep them mandatory on Windows.
- This is a test-harness proposal only. Agent 7 changes nothing.
