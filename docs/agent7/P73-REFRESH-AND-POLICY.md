# P7.3 Parts A and B: branch refresh, review cutoff, defect status, and the owner's resource policy

Agent 7, P7.3 checkpoint 1. Starting commit `ffd5964`.

**Labels:** see [README.md](README.md).
- Every [M] figure is from the Linux cloud container (Node v22.23.5, 4 vCPU, 16 GB).
- **No figure here is laptop evidence.**

## 1. Review cutoff and reviewed heads

**P7.3 review cutoff:** `git fetch` at **2026-12-15T05:40:54Z**. Commits after the cutoff are post-cutoff developments. They are listed in the final report, not used for verdicts.

| Agent | Branch | P7.2 final snapshot | **P7.3 head (cutoff)** | Commits since | Relevant to Agent 7 findings? |
|---|---|---|---|---|---|
| 1 | `agent1/b1-b2-preparation` | `be2bd55` | **`874e50ee7f38bd7f11f77587e9e46af04b32e036`** | 8 | E3a PDF extraction (new `src/extraction/`); production storage activated (B2). `changeDetection.ts` **unchanged** |
| 2 | `claude/hopeful-hypatia-airb3y` | `43cd500` | **`a945a1b3f3b526b8d8802b03760d311f39bbaaa9`** | 4 | ledger compare-and-swap tokens; delivery cancellation markers and evidence. `identity.ts`, `sha256.ts` **unchanged** |
| 3 | `claude/gracious-franklin-mu1roc` | `d4ac3ea` | **`db1d9ab5114de78d51b9ea9154ea7ad11604a079`** | 7 | `runSolver` yields once before the engine starts (S6-F12). `Budget`, `factor.ts` **unchanged** |
| 4 | `claude/cool-johnson-gv6yvt` | `1590b78` | **`47ec426ff5a9db5e51b344bf3df88b5435c3ab68`** | 2 | presentation and model evaluation; one-line `hasOwn` fix in `memory.ts`. `fingerprint`, `deckTools.ts` **unchanged** |
| 5 | `claude/laughing-carson-w2zon4` | `79499b5` (CP1) | **`e56ebfd6a67ef6cf8d0dc6e91740d762088354e0`** | I5, I6 | contract proposals (storage, identity, delivery) |
| 6 | `claude/gracious-ptolemy-diqzze` | `342a82d` (CP1) | **`3057d025aacc8eba93aac98357269c28c5a32757`** | S3–S5 | security verification |
| 8 | `claude/eloquent-feynman-1tsz2b` | `88bef2d` (CP1) | **`c305a6a5677011d934826e608b02d7c286684724`** | R8.2, R8.3 | resource guard "owner 300 MB floor, stricter rules win" |
| 9 | `claude/eager-meitner-t259yf` | `543855b` (CP1) | **`98d35576be22714157b2ba5435a70326d91219cd`** | R9.2, R9.3 | reliability, endurance to 5,000 requests |
| 10 | `claude/friendly-fermi-u5mlzi` | `7564e67` (CP1) | **`98b44523d7dcd89d048b2973d2945615cd4bd74e`** | UX10.2 | wording |
| 11 | `claude/upbeat-ritchie-i1tds2` | `b8e97e1` | **`45a0e187214d9155bd9e24aecb2e897bc927fa44`** | F11.2 final, F11.3 A–H | search v3, disk-backed (SQLite) comparison, templates v3, recalculation v3 |
| main | `main` | `ed69d20` | `ed69d20b5e7b30c51cff6b55499d39675a03b780` | 0 | — |

All code was read and imported **read-only** from detached checkouts outside the repository.

## 2. Defect status at the cutoff

**Method:**
- The same probe code ran back to back against the P7.2 final snapshot and the P7.3 heads.
- Results:
  - `results/cloud-probe-p73.*`;
  - `results/compare-p72-final-p73.*`;
  - `resilience-{stability,recovery}-p73.*`;
  - `a1-test-identity-p73.json`.
- Compared with the P7.2 final snapshot, 57 scenario and size pairs are the same.
  - Two "faster" verdicts (A2 PDF render at 400; helper bitmap at 256) and one "slower" verdict (A4 deck persist at 2,000) re-measured within the P7.2 range on an immediate rerun: 39 ms, about 2 ms and 58 ms.
  - Their outputs are byte-identical and their code is unchanged. **They are judged noise.**

### 2.1 Previously measured defects: none corrected in production

| Defect | Criterion | P7.2 final | **P7.3 head** | Production fix landed? | Status |
|---|---|---|---|---|---|
| A1 dense change detection OOM | C-1, C-2 | OOM at 60 pages; 1,068 ms at 20 | **OOM at 60**; 982 ms at 20 | No (`changeDetection.ts` unchanged) | **Open** |
| A2 activation baseline hashing | C-3 | 170 ms / 20 pages | **157 ms / 20; 480 ms / 60** | No (`identity.ts`, `sha256.ts` unchanged) | **Open (regression from P7.2 persists)** |
| A2 bitmap base64 (H-1) | — | 670 ms at 2048² | **641 ms** | No | **Open** |
| A2 ledger `list()` per delivery pass (S-1) | — | 4.6 ms last decile at 1,000 | **8.0 ms** (see §2.3) | No | **Open, worse** |
| A2 response-record corruption (S-3) | C-14 behaviour | garbled in 23 of 50 | **garbled in 23 of 50** | No (`save` still plain JSON) | **Open** |
| A3 caller deadline (F-1) | C-6 | 2,003 ms after a 100 ms abort | **2,012 ms** | **No.** The new pre-start yield (S6-F12) observes an abort issued *before* the engine starts. It does not stop a running engine | **Open** |
| A3 sqrt graph | C-5 | 2,009 ms (cap) | **2,015 ms** | No | **Open** |
| A3 factor gap (F-2) | C-5 | 217 ms | **205 ms** | No (`factor.ts` unchanged) | **Open** |
| A4 dedupe O(n²) (G-1) | C-8 | 7,345 ms | **7,236 ms** | No | **Open** |
| A4 deck build / review-due | C-8 | 460 / 451 ms | **432 / 453 ms** | No | **Open** |
| A4 checksum cost (G-2) | C-9 | 12.1 ms per record | **11.6 ms** | No (`fingerprint` unchanged) | **Open** |
| A4 memory off, `record` | C-10 | 0 writes | **0 writes** | — | Holds |

### 2.2 Corrected defects

- **None of the P7.2 performance defects was corrected in production code by the cutoff.**
- **Rule:** a defect is not closed on the basis of Agent 7's reference implementations. Those are "experimental reference improvements" (§2.5), and the defects stay open until the owner's code passes the criterion.
- S-2 and S-3 for Agent 4, closed in P7.2, are re-verified:
  - sessions: 0 refused in 1,000 events (`resilience-stability-p73`);
  - corruption: still detected in r10, every corrupt deck refused (`STORAGE_CORRUPT`).

### 2.3 New regression

**S-5 (Agent 2):** ledger compare-and-swap tokens are never removed. [M] + [R] at `a945a1b`.

**What changed.** `ledger.advance` now creates a `cas-<rev>-<key>` token through `putIfAbsent` before each transition. The token holds the full new entry, and nothing ever deletes it after a successful write. This is a correct design for cross-process safety, and it **must not be removed for performance** (see Part D).

**Effect at 1,000 answers** (`s-a2-answer-pipeline`):

| | P7.2 final | P7.3 |
|---|---:|---:|
| Ledger keys (start → end) | 100 → 2,100 | **300 → 6,300** (three tokens per answer) |
| Store bytes per answer | 213 B | **828 B** |
| Retained heap (excluding store) | 1.01 MB | 2.46 MB (still ≤ 10 MB: **C-13 passes**) |
| Last-decile latency per answer | 4.6 ms | **8.0 ms** |

**Why it is slower:** `list()` skips the tokens by prefix, but `store.keys('ledger')` still enumerates them.

**Growth is linear and unbounded:** about 0.8 KB and 6 keys per answer, kept forever. At 10,000 answers this is about 8 MB and 60,000 keys in one namespace.

The safe compaction rules are tested in Part D.

### 2.4 Agent 1 baseline tests by exact identity (Part O)

Tool: `tools/test-identity.ts`. Result: `results/a1-test-identity-p73.json`.

| | Tests | Fail |
|---|---:|---:|
| A1 `be2bd55` | 812 | 114 |
| **A1 `874e50e`** | **873** | **117** |

**Changes in the failing set:**
- **3 disappeared:**
  - 2 were renamed when production storage was activated;
  - 1 was replaced by a stricter test.
- **6 appeared:**
  - all six are in the same Windows-only production-gate suites;
  - their error messages are "root is not a drive path", or an opening refused on Linux.
- **No new failure** is in E3a's new extraction, rasterization or reconstruction tests. They all pass on Linux and Node 22.

**Conclusion:** no failure points to Node 22. The changes in the failing set come from renamed and added Windows-only gate tests, not from a regression.

### 2.5 Categories

| Category | Items |
|---|---|
| Previously measured defects | §2.1, all still open |
| Corrected defects | none in production (S-2 and S-3 for A4 stay closed) |
| New regressions | **S-5** (A2 ledger tokens); C-3 continues |
| Post-cutoff developments | measured separately in [P73-POST-CUTOFF.md](P73-POST-CUTOFF.md) (checkpoint 7); they do not change the verdicts above |
| Experimental reference improvements (Agent 7, not production) | exact SHA-256 (4.8×); fused fingerprint (10×); dedupe prefix filter (17×); `Buffer` base64 (137×); dense digests and streaming (d02–d05); segmented learning-memory model; caller-deadline poll (100.2 ms) |
| Actual production improvements | A3 pre-start abort check (narrow; does not fix C-6); A1 E3a bounded PDF extraction (a new capability with explicit limits; evaluated in Part C) |

## 3. Owner resource policy (Part B)

### 3.1 Policy (general, for the laptop)

| Rule | Value |
|---|---|
| Available RAM before testing | **≥ 300 MB** |
| Stability observation before intensive operations | **30 s** |
| Stop | **below 300 MB, or on instability** |
| Execution | sequential; no parallel heavy operations |
| Models | one loaded at a time |
| Retries after a resource failure | **none automatic** |
| Paging | settled (unchanged requirement) |

**Superseded:** the general 1,000 MB start / 500 MB stop thresholds used in P7.1 and P7.2.
- Those documents now carry a notice; their text is preserved as the record.
- P7.1 and P7.2 measurements ran under the older, stricter rules and remain valid.

### 3.2 The floor is not a fit test

Passing the 300 MB floor says nothing about whether a workload fits. Each workload must also fit its own expected peak:

**required = 300 MB + the workload's declared peak.**

The stricter rule wins. Agent 8 uses the same rule ("owner 300 MB floor, stricter rules win", `c305a6a`).

**Context from Agent 1's E3 plan [R, `874e50e` `docs/E3-PLAN.md` §2, §8]:**
- the laptop has about 7.7 GB of RAM with **usually 0.6–0.9 GB available**;
- a small vision model (2.5–5 GB) "does not fit".

**Consequence for Agent 7's targets [E]:**
- With 0.6–0.9 GB available, the general floor leaves **0.3–0.6 GB for a workload**.
- Workloads that fit: each Agent 7 cloud child (heap cap + about 150 MB); the E3a parser and rasterizer (Agent 1 expects 60–120 MB); one dense page in flight.
- **The qwen2.5:1.5b host-side footprint [E 0.3–0.8 GB] may or may not fit** under these conditions. It depends on how much is offloaded to the 4 GB GPU. Step L4 must measure this before any co-residency is considered.
- **W-3** ("≥ 3.0 GB available with the model resident") and **W-4** ("available never < 1,000 MB end to end") are **acceptance targets**, not safety rules. They are unchanged, but **they cannot pass under today's typical availability** unless other applications are closed.
  - Agent 7 does not lower them.
  - Instead the owner should decide whether the targets stay, or whether a supervised profile (D0) with documented headroom is the acceptance basis (P7.3 final report, owner decisions).

### 3.3 How Agent 7 applies the policy (cloud runners)

`benchmarks/agent7/lib/resourcePolicy.ts` (tests: `test/resourcePolicy.test.ts`):

**Before a run:**
- observe available memory for 30 s;
- refuse to start if:
  - any sample is below 300 MB;
  - any sample is below 300 MB plus the child's declared peak (heap cap + 150 MB);
  - pages were swapped in or out in the window (Linux `/proc/vmstat`).

**Between steps:** stop if the next step would not fit. Never retry automatically.

**Instability**, made operational, means:
- a sample below the floor;
- a sample below the workload requirement;
- paging during the window.

No percentage-drift threshold is invented. The owner may tighten the definition.

**Runners using it:**
- `run.ts`;
- `resilience/run.ts`;
- `advanced/a11.ts`;
- `e3a/extraction.ts`;
- `llm/analyze.ts`: start ≥ 300 MB, or the run's declared `requiredMB` if larger; stop < 300 MB. W-3, W-4 and W-5 are unchanged.

The policy and the preflight outcome are recorded in every new result file.

**Nothing was executed on the owner's laptop.**
