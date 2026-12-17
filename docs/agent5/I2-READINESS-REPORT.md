# I2: Integration readiness report

**Author:** Agent 5 · **Date:** 2026-12-15 · Branch `claude/laughing-carson-w2zon4`. No merge, no contract change, no integration branch, no physical access.

## 1. Verification status ledger (K-15)

Every claim in Agent 5's reports falls in exactly one class:

| Class | Meaning | Current content |
|---|---|---|
| **Cloud verification** | Agent 5 ran or read it in the cloud container | branch heads, diffs, code reads, synthetic probes, reference-model tests |
| **Linux test results** | `npm test` equivalent on Linux, one worker | see §2 |
| **Node version compatibility** | runs on Node 22.23.5 and 24.22.3 only; **Node 26 (the declared engine) not tested in the cloud** | identical failure sets on 22 and 24 except one flaky test |
| **Reported Windows results** | an agent's commit message or report; not reproduced | A1: 770/770 (`9b552bf`), 775/775 before the last test change (`84c5fc5`) |
| **Independently verified physical acceptance** | owner-present physical run with recorded evidence | **none yet** |

A Linux failure is never classified harmless because it is Linux-only: each of the 106 (A1 head) was traced to the platform refusal in `snapshotStore.ts` or a Windows path assertion, and they remain **unverified** until the Windows run passes them.

## 2. Test baseline (cloud, Node 24 unless stated)

| Tree | Tests / pass / fail / skip | Note |
|---|---|---|
| `main` `ed69d20` | 743 / 631 / 100 / 12 | Windows-only class |
| Agent 5 branch (this) | 792 / 680 / 100 / 12 | + 49 Agent 5 reference tests, all pass (also on Node 22) |
| A1 `84c5fc5` | 775 / 657 / 106 / 12 | + 5 Windows-only storage tests, + `codeLocation` Linux failure |
| Combined A1–A4 at I1 heads | 1 389 / 1 276 / 101 / 12 | no cross-branch breakage (branches not yet wired) |

Newer A2/A3/A4/A6 heads were checked for the blocking defects only, not re-run in full (by design: prioritize blocking requirements).

## 3. Readiness per workstream

| Workstream | Ready for an integration branch? | Blocking items |
|---|---|---|
| Contracts | **No** — proposals approved in principle only | C1 and C3 PRs (owner) |
| A1 device / storage | Partially (pure modules) | D-10 mock semantics, D-15 store design, D-12..D-14 test hygiene; physical B1–B3 |
| A2 recognition / activation / delivery | **No** | D-01, D-02, D-03, D-04, D-16 |
| A3 science | Nearly | D-06, D-07; contract items 9–12 |
| A4 study | **No** | D-05, D-08, D-09; item 14 authorization |
| A6 security tests | n/a (test-only) | its regression tests document open findings; adopt into gates |
| A7 performance | not started (no branch seen) | budgets in PREREQUISITES §2 need numbers |
| A8 recognition research | not started (no branch seen) | false-activation and accuracy acceptance criteria |

**Overall:** not ready to open an integration branch. The earliest useful point is after C1 + C3 are approved and D-01..D-05 are fixed.

## 4. Unresolved decisions (owner)

| # | Decision | Recommended default |
|---|---|---|
| U-1 | K-1 publish primitive acceptance criteria and record bounds (64 KiB / 4 MiB) | approve criteria; A1 proposes primitive with Windows evidence |
| U-2 | "Delete all learning data" excludes operational records (C4) | yes |
| U-3 | Retention windows: responses (completed + 30 days?), baselines (current + previous epoch) | as proposed, revisit after A7 |
| U-4 | Hint-mode content: may hints state procedure steps (A3 "subtract 3, divide by 2")? | allowed in `hint` mode only after one attempt; never final values |
| U-5 | Per-answer physical budget ceiling | ≤ 4 + d + watched folders (planning target) |
| U-6 | Identity-less `LOCK AI` user intervention UX (how the user clears a repeating lock) | PC prompt to confirm or ignore by page |
| U-7 | Minimum supported LLM context budget | Agent 7 to measure; proposal 1 024 tokens |
| U-8 | Whether Agent 5 may create `tests/contract/` and an integration branch in a later batch | later, after C1/C3 |

## 5. Proposed contract implementation sequence

| Step | PR | Content | Owner | Depends on | Physical facts that may change it |
|---|---|---|---|---|---|
| 1 | C3 `contracts/answer-structure` | section roles, provenance, document kind, shared model-output validator | A2 | U-4 | — |
| 2 | C1a `contracts/store-and-journal` | VersionedStore surface (K-1), lifecycle states/transitions (K-3), response identity and upload result/reconcile/error classes (K-5/K-6), non-idempotent mock modes | A1 (A2 reviews) | U-1, U-2 | B3 (reconcile semantics) |
| 3 | C1b `contracts/identity` | `NotebookKey`, `PageIdentity`, `IdentitySource`, `expectedPages` on exports | A1 | B1/B2 evidence for final key sources; mock keys now | B1, B2 |
| 4 | C2 `contracts/activation` | epoch + firstSeenSnapshot on events, batch completeness, K-7 rules in doc comments | A2 | C1b | — |
| 5 | C4 `contracts/science` | visuals, findings, verification status | A3 | C3 | — |
| 6 | C5 `contracts/tutoring` | mode policy, solution authorization, session ref, memory scope, exam paper/key split | A4 | C3, C4, U-4 | — |
| 7 | C6 `contracts/llm` | capabilities (configurable context), response format | A2 | A7 numbers (U-7) | local benchmarks |

Each PR: mock updates, validator tests, and the corresponding `tests/agent5/` scenarios re-pointed at the real implementation through an adapter.

## 6. Coordination routing
- **Agent 6:** Agent 5's S-01..S-18 are superseded by Agent 6's register; Agent 5 maps integration impact in DEFECT-REGISTER.
- **Agent 7:** numbers needed for PREREQUISITES §2 (record sizes, snapshot sizes, PDF render time, inference memory per context size, minimum context).
- **Agent 8:** acceptance criteria for command recognition (false-activation rate on synthetic look-alikes and scribbles, miss rate for `ANSWER`/`LOCK AI`), page-level failure reporting needed for K-7 completeness.
- **Agent 1:** via AGENT1-COORDINATION-HANDOFF.md, relayed by ChatGPT/owner only.

## 7. Next Agent 5 work (within current authorization)
1. Adapter-ready versions of the reference scenarios (pure functions taking an implementation factory), so A2's engine and A4's guard can be checked against them once contracts land.
2. Review A2's fix for D-01/D-03 and A4's for D-05 when pushed, and re-run the combined dry-run tree.
3. Keep the verification ledger and defect register current.
