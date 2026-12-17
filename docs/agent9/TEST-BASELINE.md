# Agent 9: test baseline (R9.1 §A)

**Date:** 2026-12-15.

**Method:**
- Run the repository's own test command unchanged: `node --test --test-concurrency=1 --test-timeout=60000 "tests/**/*.test.ts"`.
- Run it in a disposable detached worktree per ref.
- Use the JUnit reporter.
- Compare **by test identity** (file :: suite :: name) with `tools/agent9/junitDiff.ts`, never by counts alone.
- Where several cases share one identity, compare them as a multiset of outcomes.

**Runtimes:**
- Node 26.15.0, the version `package.json` `engines` requires. It is a sha256-verified official Linux binary kept outside the repository as scratch tooling.
- Node 22.23.5, the container default.

**Platform:** Linux x64, run as root. **Windows was not available** (see the [Windows handoff](WINDOWS-VERIFICATION-HANDOFF.md)).

**Evidence classes:** [V] verified by Agent 9 here; [R] reported by another agent; [H] historical.

## 1. Current totals [V]

| Tree | Commit | Tests | Pass | Fail | Skip | Δ fail vs main (by identity) |
|---|---|---|---|---|---|---|
| main | `ed69d20` | 743 | 631 | 100 | 12 | — |
| Agent 1 `agent1/b1-b2-preparation` | `eb15e33` | 794 | 675 | 107 | 12 | 9 failing identities not failing on main; 2 failing identities from main renamed or removed; **net +7**, all of the Windows-path class |
| Agent 2 `claude/hopeful-hypatia-airb3y` | `1046a27` | 958 | 846 | 100 | 12 | 0 new |
| Agent 3 `claude/gracious-franklin-mu1roc` | `fd1e42a` | 1022 | 910 | 100 | 12 | 0 new |
| Agent 4 `claude/cool-johnson-gv6yvt` | `706bbc7` | 1012 | 900 | 100 | 12 | 0 new |
| Agent 5 `claude/laughing-carson-w2zon4` | `6a3145b` | 743 | 631 | 100 | 12 | 0 (docs only) |
| Agent 6 `claude/gracious-ptolemy-diqzze` | `2334d59` | 821 | 651 | 100 | 70 | 0 new failures; +58 skips (its tests skip when another agent's module is absent) |
| Combined review tree: main + changed files of A1–A4 | as above | 1557 | 1438 | 107 | 12 | Same 107 identities as main ∪ A1 |

**Node 22 vs Node 26:** identical outcomes on every tree, compared with `diff-names`. Node 22's JUnit output has no `file` attribute, so identity there is name + occurrence. The only textual differences were quote escaping.

**No agent branch for Agent 7 or Agent 8 was found** on the remote when this was checked.

## 2. Historical baselines from the assignment [H]

| Source | Tests | Pass | Fail | Skip | Agent 9 comment |
|---|---|---|---|---|---|
| Original main | 743 | 631 | 100 | 12 | **Reproduced exactly** [V] |
| Agent 5 combined scratch tree | 1,389 | 1,276 | 101 | 12 | Not reproducible: built from older heads. Agent 9's combined tree from the current heads has 1557/1438/107/12 |
| Agent 1 @ `84c5fc5` (Linux) | 775 | 657 | 106 | 12 | Branch has moved to `eb15e33` (794/675/107/12 on Linux) [V] |
| Agent 1 @ `84c5fc5` (Windows) | 775 | 775 | 0 | 0 | [R] Agent 1. **Not re-verified**; the later test change is unverified on Windows. See the handoff |

## 3. Environment-specific failures [V]

All 100 failures on main are **Windows-only by design**. They call Windows path, drive, ACL or known-folder logic and refuse to run on a POSIX root:

| File | Failures on main | Typical message |
|---|---|---|
| `tests/integration/storageRoot.test.ts` | 32 | "storage path refused: root is not a drive path" / "unsupported platform" |
| `tests/integration/exportPdf.test.ts` | 28 | storage root refused (POSIX path) |
| `tests/integration/snapshotStore.test.ts` | 26 | storage root refused (POSIX path) |
| `tests/integration/remediation1c7a.test.ts` | 5 | Windows path forms |
| `tests/integration/cliCommands.test.ts` | 4 | Windows path forms |
| `tests/integration/experimentRun.test.ts` | 4 | Windows path forms |
| (no file attribute: a file-level failure) | 1 | "root is not a drive path" |
| `tests/integration/windowsRename.test.ts` | 12 **skipped** | "Windows-only behaviour" |

The 9 failing identities on Agent 1 `eb15e33` that do not fail on main (same class) are:
- `storageRoot.test.ts`: "the derivation ignores the current directory and the environment"; "test roots may not overlap the production application folder, even with TEMP redirected"; "with only the application folder present, that folder is queried"; 3 × "refuses when the Windows LocalAppData known folder does not match …"; "a missing base folder is refused before any query".
- `codeLocation.test.ts`: "queries the derived code root by default and only reports tokens". It expects `/^[A-Za-z]:\\/`.
- `productionGate.test.ts`: "default storage verification (real, read-only) refuses while the data folder does not exist".

**Evidence that these are environment-specific, not harmless:**
- Each message is a refusal from a platform guard, not an assertion about behaviour.
- They have **not** been shown to pass on Windows by Agent 9. That evidence must come from Agent 1 (handoff, step W2).
- Until then they are **missing verification**, not "known good".

## 4. Intermittent failures [V]

None observed. See [FLAKY-TEST-ANALYSIS.md](FLAKY-TEST-ANALYSIS.md): 14 full-suite runs over sequential, randomized, time-zone and parallel conditions gave identical outcomes by identity.

## 5. Unsupported runtimes and missing verification

- **Node 22 is outside `engines` (>= 26)** but currently gives identical results. This is not a supported configuration; no claim is made for it.
- **Missing verification:**
  - Windows (all 107 environment-specific tests, the 12 Windows-only skips, and the full suite with Agent 1's latest change);
  - physical device, USB, real private storage and Ollama (Agent 1);
  - performance (Agent 7);
  - recognition accuracy (Agent 8).

## 6. Agent 9 suite on each tree [V]

The suite is `tests/reliability/agent9/`. Each test file skips cleanly when the module it needs is absent.

| Tree | Tests | Pass | Fail | Todo (open findings) | Skip |
|---|---|---|---|---|---|
| main | 42 | 7 | 0 | 0 | 35 |
| A1 only | 44 | 10 | 0 | 0 | 34 |
| A2 only | 76 | 49 | 0 | 5 | 22 |
| A3 only | 79 | 40 | 0 | 15 | 24 |
| A4 only | 63 | 30 | 0 | 2 | 31 |
| Combined A1–A4 | **143** | **116** | **0** | **23** | **4** (pending integration W7–W10) |

All rows were re-run at the final checkpoint with the committed suite.
- "Tests" differs between trees because `describe`-level skips count as one test.
- The plain tests that pass on main are the property-runner self-test, which needs no production module.

**The full repository suite with the Agent 9 tests included** (main, Node 26), compared by identity with plain main:
- all 743 pre-existing outcomes are unchanged;
- the agent9 tests add only skips there, because the modules are absent.
- On the combined tree, the pre-existing 1557 outcomes are likewise unchanged.

## 7. How to reproduce

```
node tools/agent9/junitDiff.ts summary report.xml
node tools/agent9/junitDiff.ts diff base.xml head.xml         # by identity
node tools/agent9/junitDiff.ts diff-names base.xml head.xml   # across Node versions
NODE=/path/to/node26 R9_REPORTER=junit tools/agent9/overlay.sh origin/main origin/<a1> origin/<a2> origin/<a3> origin/<a4> > r9.xml
R9_GLOB='tests/**/*.test.ts' tools/agent9/overlay.sh origin/main   # full suite with Agent 9 tests added
```

`overlay.sh` builds a **disposable** worktree. It refuses two refs touching the same path, and removes the worktree afterwards. It never merges, commits or pushes.
