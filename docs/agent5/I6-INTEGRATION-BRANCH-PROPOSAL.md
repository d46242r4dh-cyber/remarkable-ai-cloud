# I6: mock integration proposal with CP0 and CP1 (Part I)

Agent 5, 2026-12-15. **Proposal only.** It supersedes I5-INTEGRATION-BRANCH-PROPOSAL.

- No integration branch was created or pushed, and `integration/i5-mock` was not created.
- `main` is untouched. No production branch was merged.
- Verification used a disposable, detached combined tree in Agent 5's scratch space. It was never
  pushed, and it was removed after the run.

## 1. Name and base

- **Name:** chosen by the owner. The suggestion is `integration/i6-mock`.
- The branch is created only after the owner authorizes gate `O-integration`.
- **Base:** `main` @ `ed69d20b5e7b30c51cff6b55499d39675a03b780`, the merge base of every source.

## 2. Exact source commits (review cutoff) and merge order

The order rule is unchanged: producers before consumers, then tests and docs.

| # | Agent | Branch | Commit (cutoff) | Type | Files vs `ed69d20` |
|---|---|---|---|---|---|
| 1 | 1 | `agent1/b1-b2-preparation` | `be2bd55` | production (device; storage activation prepared but **disabled**) | 32 |
| 2 | 3 | `claude/gracious-franklin-mu1roc` | `dfdd3f8` | production (science) | 95 |
| 3 | 4 | `claude/cool-johnson-gv6yvt` | `4e74927` | production (study) | 79 |
| 4 | 2 | `claude/hopeful-hypatia-airb3y` | `1793905` | production (recognition, context, activation, AI, composition) | 98 |
| 5 | 6 | `claude/gracious-ptolemy-diqzze` | `e00c4ad` | security tests and docs | 37 |
| 6 | 9 | `claude/eager-meitner-t259yf` | `0a87d1e` | reliability tests and tools | 41 |
| 7 | 7 | `claude/beautiful-hawking-43ub15` | `2f9dbc7` | benchmarks and docs | 68 |
| 8 | 8 | `claude/eloquent-feynman-1tsz2b` | `90d80f0` | benchmarks and docs | 96 |
| 9 | 10 | `claude/friendly-fermi-u5mlzi` | `7564e67` | design | 47 |
| 10 | 11 | `claude/upbeat-ritchie-i1tds2` | `59772f5` | research and prototypes | 41 |
| 11 | 5 | `claude/laughing-carson-w2zon4` | the I6 checkpoint used for the run (`e60bc5f`); the final I6 commit for CP0 | tests and docs | Agent 5 directories only |

**Ownership check** (scratch, `git diff --name-only ed69d20 <commit>`):

- No file is touched by two sources.
- No source touches `src/contracts/`, `tests/mocks/` or `package.json`.

**Heads that moved after the cutoff:**

| Agent | New head |
|---|---|
| A2 | `43cd500` |
| A3 | `d4ac3ea` |
| A4 | `1590b78` |
| A6 | `eaf9729` |
| A7 | `6b37729` |
| A8 | `b785333` |
| A9 | `6297609` |
| A11 | `f9ac8ab` |

Before any merge: re-run `git ls-remote`, refresh the list, re-run §3, and have the owner
re-approve.

**Contract order:** P3 → P2 → P4 → P1 → P5 → P6 → P7, each as its own PR after owner approval.

P3 and P2 now have exact I6 interfaces:

- I6-CONTRACT-IDENTITY;
- I6-CONTRACT-STORAGE;
- I6-CONTRACT-DELIVERY, for the P2 journal.

## 3. Combined-tree baseline (cutoff heads, Node 24, Linux)

The scratch merge of sources 1–11 had **0 conflicts**.

| Run | Tests | Pass | Fail | Skipped | Todo |
|---|---|---|---|---|---|
| Combined tree (I6 cutoff) | 3,070 | 2,761 | **117** | 122 | 70 |
| Combined tree (I5, for comparison) | 2,816 | 2,493 | 116 | 105 | 102 |

The identity comparison of every failure against its owner's branch alone is in I6-VERIFICATION §4.
The summary is in §3a below.

### 3a. Failure classification (I6-VERIFICATION §4)

| Class | Count |
|---|---|
| Fail on the owner's branch alone (Windows-only under Linux: A1 86, main `exportPdf` 28) | 114 |
| Caused by the combination | **3**: X-I5-1, X-I5-2 (both unchanged since I5) and **X-I6-2** (new) |
| Fail alone but pass combined | 0 |

## 4. Known failures and required corrections before CP0

| ID | Kind | Owner | Correction |
|---|---|---|---|
| X-I5-1 | cross-agent (contract) | A9 after OD-7 | `recovery.test.ts:45`: assert `needs-owner` and no further upload after "absent" |
| X-I5-2 | cross-agent (contract) | A9 (and A2 if J-2 is adopted) | `recovery.test.ts:87`: regeneration only with `uploadsStarted = 0` and a SHA match; add the negative controls (I6-CONTRACT-DELIVERY §5) |
| X-I6-2 | cross-agent (expectation) | A9 | `render2.test.ts:67` requires `verified: true` for "Solve sin(x) = 0.5"; Agent 3 `dfdd3f8` labels it `numerically-consistent`. Change the precondition to "an answer section exists", or use an exactly verified question. No production change |
| Windows-only set | environmental | A1 | passes on Windows, or is explained one by one |

The production defects that block **CP3**, not CP0, are listed in I6-VERIFICATION §5:

- D-23, D-24, D-28 remainder, D-29, D-30;
- S6-D04b explicit;
- S6-D08;
- the a2 #4 gap.

CP0 integrates the code as it is. It does not require those defects fixed.

## 5. CP0: controlled mock-only integration baseline

**Contents:** merges 1–11 as listed, with **no contract change**. Only the mock devices, the memory
store and the stub LLM are used. There is no storage activation, no Ollama and no device contact.

**Acceptance (all required):**

1. 0 merge conflicts.
2. **Failure identity.** On Linux, every failing test also fails, by exact identity, on its owner's
   branch alone. A failure absent on the owner's branch blocks CP0. At the cutoff these are X-I5-1,
   X-I5-2 and X-I6-2 (§4), so CP0 is **not yet met**.
3. The platform-only set equals I6-VERIFICATION §4. It passes on Windows, or each test is explained.
4. The Agent 5 adapters run inside the tree, pointed at it, and give the results of
   I6-VERIFICATION §2. Every expected production failure is marked, and no adapter is weakened.
5. Privacy scan: 0 findings. Ownership check clean. Boundary and production-safety tests pass.
6. The todo count is recorded: **70** at the cutoff, down from 102. Any increase is explained; a
   todo is never deleted to reach zero.
7. Agent 6 and Agent 9 review independently. Agent 5 does not sign off for them.

**Rollback:** reset the integration branch to `ed69d20`. This is allowed only on that branch, with
owner authorization.

## 6. CP1: the first approved contract packages

**Contents:** CP0, plus only the packages the owner approves. The recommended first set is
**P3 then P2**, each as its own PR.

- **P3** gets the I6 identity rules I-1..I-9.
- **P2** gets the storage rules ST-1..ST-11 and the journal rules J-1..J-5.

Each PR includes its producer and consumer changes and the matching Agent 5 tests.

**Acceptance (all required):**

1. CP0 accepted.
2. The reference tests for the package pass unchanged: `identity.test.ts` (13) for P3;
   `storeContract.test.ts` (17) and `deliveryJournal.test.ts` (22) for P2.
3. The adapters pass against the implementation:
   - `store.compat` (the D-21 todo cases become passes);
   - the a2 and a2polling failure sets do not grow;
   - `a2activation` [I6 D-08] passes once ST-11 is implemented.
4. Windows items (exclusive-create publication, flush ordering, kill points) are recorded as
   *pending Windows*, never as passed.
5. No new failure identity relative to CP0, except tests changed on purpose. Each one is listed
   with its reason.
6. Agent 6 signs off P3 and P2, and Agent 9 records its findings.
7. Data plan: the v2 reader is kept while v2 data exists.

**Rollback:** revert the package PR. P2 keeps the v2 reader.

## 7. Later checkpoints

| CP | After | Gate |
|---|---|---|
| CP2 | P4 approved (OD-4, OD-4b) | `a2activation` 8/8 production cases; OD-4 TODO converted and passing |
| CP3 | defect fixes | 0 failures in a2, a2polling, a2activation, a2study, hintpolicy, hintpolicy-i6, authorization, a3science, a3academic; Agent 6 suites with no todo for closed IDs |
| CP4 | mock integration verified | readiness and adversarial workflows on the production activation and delivery |
| CP5 | Windows | Agent 1: storage scenarios, publish primitive, Windows-only files; owner 300 MB rule |
| CP6 | physical | owner-authorized acceptance only |

## 8. Conflict ownership (unchanged)

| Area | Resolves |
|---|---|
| `src/contracts/*` | package owner, with Agent 5 review |
| `tests/mocks/*` | A1 |
| activation, journal, delivery, study policy | A2 |
| unified authorization | A4 (A3 and A2 review) |
| security suites | A6 |
| reliability suites | A9 |
| benchmarks | A7, A8 |
| prototypes | A11 |
| design | A10 |

Nothing reaches `main` without a separate owner decision and a reviewed PR. No force-push.
