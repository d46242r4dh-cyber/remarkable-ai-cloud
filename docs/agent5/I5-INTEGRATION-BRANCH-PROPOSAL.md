# I5: integration branch proposal with CP0 and CP1 (Part I)

Agent 5, 2026-12-15. **Proposal only.**
- No persistent integration branch was created or pushed. `main` is untouched.
- Verification used a disposable, detached combined tree in Agent 5's scratch space. It was never pushed and was removed after the run.
- This proposal supersedes I4-INTEGRATION-BRANCH-PROPOSAL.

## 1. Name and base
- **Name:** `integration/i5-mock`. The owner may choose another name. The branch is **not** created until the owner authorizes it (gate `O-integration`).
- **Base:** `main` @ `ed69d20b5e7b30c51cff6b55499d39675a03b780`. This is the merge base of every source below.

## 2. Exact source commits and merge order

Order rule: producers before consumers, with tests and docs last. The order is unchanged from I4 except for the new heads.

| # | Agent | Branch | Commit | Type | Touches |
|---|---|---|---|---|---|
| 1 | 1 | `agent1/b1-b2-preparation` | `be2bd55` | production (device, storage activation prepared but **disabled**, CLI) | 32 files: `docs/`, `scripts/`, `src/device…`, Agent 1 tests |
| 2 | 3 | `claude/gracious-franklin-mu1roc` | `03a3231` | production (science) | 89 files: `src/subjects`, A3 tests |
| 3 | 4 | `claude/cool-johnson-gv6yvt` | `0b4ae66` | production (study) | 76 files: `src/study`, A4 tests |
| 4 | 2 | `claude/hopeful-hypatia-airb3y` | `3157df8` | production (recognition, context, activation, AI, composition) | 90 files |
| 5 | 6 | `claude/gracious-ptolemy-diqzze` | `fee2c9f` | tests and docs | 36 files |
| 6 | 9 | `claude/eager-meitner-t259yf` | `a6ec2e0` | tests and tools | 37 files |
| 7 | 7 | `claude/beautiful-hawking-43ub15` | `ed7ca0b` | benchmarks and docs | 55 files |
| 8 | 8 | `claude/eloquent-feynman-1tsz2b` | `f6d0940` | benchmarks and docs | 95 files |
| 9 | 10 | `claude/friendly-fermi-u5mlzi` | `7564e67` | design, docs, SVG | 47 files |
| 10 | 11 | `claude/upbeat-ritchie-i1tds2` | `d2cc2a6` | research and prototypes (outside `src/`) | 34 files |
| 11 | 5 | `claude/laughing-carson-w2zon4` | the final I5 commit (I5-READINESS-REPORT) | tests and docs | `docs/agent5`, `tests/agent5`, `tests/fixtures/agent5`, `tests/integration/agent5` |

**Ownership check (scratch, `git diff --name-only ed69d20 <commit>`):**
- No file is touched by two sources.
- No source touches `src/contracts/`, `tests/mocks/` or `package.json`.
- The only shared-surface file changed is `tests/unit/productionSafety.test.ts`, by Agent 1, which owns it (docs/AGENTS.md §2).
- Agent 2 edits `docs/ROADMAP.md`, its own section.

**Immediately before merging**, re-run `git ls-remote`. If any head has moved, the owner re-approves the list. (Eight heads moved during I5.)

**Contract order:** P3 → P2 → P4 → P1 → P5 → P6 → P7, each as its own PR into the integration branch after owner approval (I5-CONTRACT-P3-P2, I5-CONTRACT-REMAINING).

## 3. Expected test baselines (disposable combined tree, I5 heads, Node 24, Linux)

The scratch merge of sources 1–11 (A5 at `3821dcb`) had **0 conflicts**.

| Run | Tests | Pass | Fail | Skipped | Todo |
|---|---|---|---|---|---|
| Combined tree | 2,816 | 2,493 | **116** | 105 | 102 |

Every failure was compared **by exact test identity** (file plus test-name path, parsed from TAP) against the same test run on the branch that owns it. The comparison is in I5-VERIFICATION §4:
- 114 of the 116 failures also fail on their own branch under Linux. They are platform-only: Windows storage, export and paths in Agent 1's files.
- **2 failures are caused by combining branches**, both between Agent 9's recovery expectations and Agent 2's delivery remediation:
  - **X-I5-1** `tests/reliability/agent9/recovery.test.ts` "restart during upload (outcome unknown): … reconciled to exactly one document". Agent 9 expects an automatic upload after reconciliation says "absent". Agent 2 at `29bd121` now gives `needs-owner`, which is what A6 gate items 11–12 and the P2 proposal require. **Resolution:** Agent 9 updates the expectation, unless the owner decides that a verified "absent" may re-upload automatically (an OD-1/P2 decision).
  - **X-I5-2** `tests/reliability/agent9/recovery.test.ts` "a corrupted stored PDF is re-rendered … to the SAME bytes". Agent 9 expects a deterministic re-render when no attempt reached the tablet. Agent 2 now refuses (`needs-owner`). **Proposed P2 rule:** a re-render is allowed only when no attempt could have reached the tablet **and** the re-rendered bytes have the recorded `contentSha256`. Otherwise the result is `needs-owner`. This keeps immutability and lets Agent 9's case pass. It is a contract decision for the owner and Agent 6.
- X-I4-1 is gone: Agent 9 resolved it at `a6ec2e0`.
- 102 todos are known-defect markers. They must reach 0 through fixes, never by deletion.

## 4. CP0 and CP1 acceptance criteria

### CP0: controlled mock-only integration baseline
**Contents:** merges 1–11 above, exactly those commits, and **no contract change**. Mock devices, the memory store and the stub LLM only. No storage activation, no Ollama, no device contact.

**Acceptance (all required):**
1. **0 merge conflicts.**
2. **Failure identity.**
   - On Linux, every failing test also fails, by exact identity, on its own branch alone. Any failure absent on the owner's branch is a CP0 blocker.
   - Currently that is X-I5-1 and X-I5-2, so CP0 is **not yet met**.
3. **Platform-only failures.**
   - The platform-only set equals the list in I5-VERIFICATION §4: 114 tests, all in Agent 1's Windows-dependent files.
   - On Windows (Agent 1) that set must pass, or be explained individually.
4. **Agent 5 compatibility adapters, run inside the tree and pointed at it.**
   - The results equal the per-head results in I5-VERIFICATION §2.
   - Every expected production failure is marked, and no adapter has been weakened.
5. **Privacy scan:** 0 findings.
6. **Ownership:** check (§2) clean. Boundary and production-safety tests pass.
7. **Todo count recorded:** 102 at the I5 heads. Any increase must be explained.
8. **Reviews.** Agent 6 (security) and Agent 9 (reliability) each review the CP0 tree independently and record findings. Agent 5 does not sign off for them.

**Rollback:** reset the integration branch to `ed69d20`. This is allowed only on the integration branch and needs owner authorization. Never `main`, never force-pushed elsewhere.

### CP1: the first explicitly approved contract changes plus compatibility tests
**Contents:** CP0, plus **only** the contract packages the owner has explicitly approved. The recommended first set is **P3 then P2** (I5-CONTRACT-P3-P2), each as its own PR, with:
- the producer and consumer changes they need (A1 mock device and store; A2 key derivation, journal and coordinator);
- the matching Agent 5 compatibility tests.

**Nothing else.** No P4–P7 and no unrelated fixes.

**Acceptance (all required):**
1. **CP0 accepted** first.
2. **Package acceptance tests pass in the tree:**
   - P3.8 items 1–4 and 6;
   - P2.8 items 1 and 3, with the Windows items 2 and 5 recorded as *pending Windows*, never as passed.
3. **No new failure identity** relative to CP0, except tests changed on purpose by the package. Each one is listed in its PR with the reason (for example, mock tests that relied on `../` keys).
4. **Adapters.**
   - `store.compat` runs against the new mock store, with D-21 todo cases turning into passes.
   - The `a2.compat` and `a2polling` failure set does not grow.
   - D-22 stays corrected under P3 identity.
5. **Validators.** `isActivationEvent` accepts the new optional keys in the same commit as the producer (P3.6).
6. **Security sign-off.** Agent 6 signs off P3 (S1–S5) and P2 (S1–S6). Agent 9 records reliability findings.
7. **Data plan.** The P2 rollback plan is in place: the v2 reader is kept.
8. Privacy scan and ownership check as in CP0.

**Rollback:** revert the package PR. For P2, keep the v2 reader while v2 data exists (P2.10).

## 5. Later checkpoints (unchanged in substance from I4)

| CP | After | Gate |
|---|---|---|
| CP2 | P4 approved and merged | P4 acceptance; D-01 residual and D-23 closed |
| CP3 | defect fixes | `a2.compat`, `a2polling`, `a2study`, `hintpolicy`, `authorization`, `a3science`: 0 failures; Agent 6 suites with no todo for the closed IDs |
| CP4 | mock integration verified | readiness and adversarial workflows on Agent 2's production activation and delivery |
| CP5 | Windows | Agent 1: storage scenarios, publish primitive, the platform-only files |
| CP6 | physical | owner-authorized acceptance only |

## 6. Conflict ownership

| Area | Resolves |
|---|---|
| `src/contracts/*` | Package owner, with A5 review |
| `tests/mocks/*` | A1 |
| Activation, journal, delivery, study policy | A2 |
| Unified authorization policy | A4 (A3 and A2 review) |
| Security suites | A6 |
| Reliability suites (X-I5-1, X-I5-2) | A9, after the owner or contract decision |
| Benchmarks | A7, A8 |
| Prototypes | A11 |
| Design | A10 |

## 7. Independent reviews and privacy
- **Security review:** Agent 6, independently, at CP0, at each CP1 package, and at CP3.
- **Reliability review:** Agent 9, independently, at CP0, CP1 and CP3.
- **Privacy:** `scripts/privacyScan.ts` reports 0 findings at every checkpoint. No real notebook data, names, identifiers or personal paths.
- Nothing reaches `main` without a separate owner decision and a reviewed PR. No force-push.
