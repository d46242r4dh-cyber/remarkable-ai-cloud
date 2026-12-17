# I4: blocking-defect verification and real-implementation compatibility (Parts A and C)

Agent 5, 2026-12-15. All data is synthetic.

Production code was imported **read-only** from detached scratch worktrees. No production file, shared contract or other agent's file was changed. A defect is called closed **only** when an Agent 5 production adapter that failed before now passes at a named head, and a probe confirms the pass is not vacuous.

## 1. Heads verified (newest, re-checked with `git ls-remote` during I4)

| Agent | Branch | I3 head | **I4 head** | Relevant change |
|---|---|---|---|---|
| 1 | `agent1/b1-b2-preparation` | `eb15e33` | **`7761b9c`** | B1 complete; export recovery fixes; doctor request count corrected (S6-B05 / H-14) |
| 2 | `claude/hopeful-hypatia-airb3y` | `a530cf2` | **`6f586fc`** | study-mode policy at composition (`src/ai/study.ts`); **activation and delivery unchanged** |
| 3 | `claude/gracious-franklin-mu1roc` | `c5ee646` | **`93a9453`** | physics modules; biology; `check.ts` and visualization adapters |
| 4 | `claude/cool-johnson-gv6yvt` | `06c240d` | **`3c1cffb`** | batch 3: solution authorization, learning privacy, session lifecycle |
| 6 | `claude/gracious-ptolemy-diqzze` | `c220053` | **`e94df87`** | S2 findings register, final re-verification, completion report |
| 7 | `claude/beautiful-hawking-43ub15` | `2bae5e9` | **`c4dfe51`** | P7.1 complete (latency budget, acceptance criteria) |
| 8 | `claude/eloquent-feynman-1tsz2b` | `717f9a4` | **`453ca69`** | R8.2 region-detection scorer |
| 9 | `claude/eager-meitner-t259yf` | `1f29915` | **`543855b`** | R9.1 checkpoint 3: functional re-verification of Agent 5 findings |
| 10 | `claude/friendly-fermi-u5mlzi` | `7606ee8` | **`7564e67`** | UX10.1 final |
| 11 | `claude/upbeat-ritchie-i1tds2` | — | **`4f42e75`** | F11.1 checkpoint 1 (first branch; see I4-AGENT11-ASSESSMENT) |

## 2. Part A: status of the blocking defects

| ID | Owner | Defect | Status at I4 head | Independent evidence | Agent 6 / Agent 9 |
|---|---|---|---|---|---|
| D-01 | A2 | incomplete activation baseline | **Open** @ `6f586fc` | `a2.compat` K-7(3), (3b), (#4) fail: a gap at page 0 and a failed page both let `handle()` baseline a partial batch | S6-D01 open (A6 S2). **Agent 9** reports "no longer reproduces at `1046a27`", but its test exercises only the explicit `baseline()` refusal, which also passes in our (3b) first step. The `handle()` path still fails. See §5. |
| D-03 | A2 | stale delivery across lock epochs | **Open** | K-7(8) and the new "LOCK during reconciliation, owner says absent, then unlock" both fail | S6-I01 open; Agent 9 todo (same finding) |
| D-04 | A2 | unidentified and first-look LOCK | **Open** | K-7(5) and K-7(7) fail; (#10) and (#11) pass (old identified LOCK does not relock; UNLOCK limits and exam lock hold) | S6-D03/D04 open |
| D-16 | A2 | corrupted stored PDF | **Open** | K-6(13), (#36b) body flip uploaded, (#36c) damaged header silently re-rendered; (#36a) a corrupt response *record* fails correctly | S6-I04 open |
| D-20 | A2 | unsafe retry after an unknown outcome | **Open** | K-4(10) fails (2 documents) | S6-I05 open |
| D-06 | A3 (+A2) | corrected-value leakage | **Open** @ `93a9453` | `authorization.compat` 1 fails. Agent 2's policy also fails (16c) when the correction appears only in a visible Check section | Agent 9 todo (same finding at `fd1e42a`) |
| D-07 | A3 | trailing equals | **Open** @ `93a9453` | `authorization.compat` 4: `3/4 + 1/6 =` → "Not supported" | — |
| D-05 | A4 | hint leakage through response fields | **Closed for Agent 4 @ `3c1cffb`** | `authorization.compat` 6 and 7 failed at `06c240d` and now pass; a probe shows non-empty generic hints at every turn, and a safe solver hint is kept | Agent 6 has not re-tested `3c1cffb` (its S2 ended at `06c240d`); **Agent 6 confirmation is required before the security gate passes** |
| D-19 | A4 (+A2) | answer leakage with no known final answer, and equivalent forms | **Closed for Agent 4 @ `3c1cffb`; open in Agent 2's policy** | `authorization.compat` 8 passes at `3c1cffb` (failed at `06c240d`). `a2study.compat` D-19 ×2 fail at `6f586fc` | S6-G09 (paraphrase) open at `06c240d` |
| D-10 | A1 | mock upload deduplicates | **Open** (main and A1 head) | `a2.compat` (#28) todo: a second upload with the same requestKey gives `already-present` and one document | — |
| D-21 | A1 | mock store validation | **Open** | `store.compat` 40, 41 todo | — |

### New defects registered in I4

| ID | Severity | Owner | Defect | Evidence |
|---|---|---|---|---|
| D-22 | High | A2 | **Copied notebook (D3):** after a complete baseline sweep, a notebook first seen later gets an **empty** baseline, so a copy's old ANSWER (same strokes, new document) is answered on its first look. Related to D-02 and S6-D02. | `a2.compat` (ext, D3) fails. Ambiguous identity (no key, or the original's key) correctly fails closed. |
| D-23 | Medium | A2 | `deliverPending()` with an aborted signal leaves the entry `composed`, so the next pass uploads the cancelled response. This contradicts I2 rule 1 (cancelled before sending → abandoned). **Owner decision needed:** does a cancelled *delivery pass* (for example, shutdown) mean abandon or defer? | `a2.compat` (#24b) fails. (#24a) cancellation during generation passes. |
| D-24 | High | A2 | `applyStudyPolicy` exempts "Clarification needed" and "Not supported" sections from the leak screen. The model chooses these roles, so it can carry the answer into a hint-only response. | `a2study.compat` ext 6, 7 |
| D-25 | Medium | A2 | Agent 2's leak screen compares number strings literally: 0.5 vs `\frac{1}{2}`, 1/2 vs 0.5, 4 vs 4.0. Per D5 this is regression coverage, not the primary mechanism; P6 structured authorization is the fix. | `a2study.compat` ext equivalents 1, 2, 4 |
| X-I4-1 | Low | A9 (test) / A3 | **Integration interaction:** Agent 9 `physics.test.ts:91` expects projectile range to be refused as outside the formula set. Agent 3 `bbc0087` and later solve it, so the test fails only in the combined tree. Agent 9 should update the expectation (conflict owner A9). | scratch merge §6 |

### Independently verified closures (I4)
- **D-05 (Agent 4 part):** closed at `3c1cffb`, by `authorization.compat` 6 and 7 plus a non-vacuity probe.
- **D-19 (Agent 4 part):** closed at `3c1cffb`, by `authorization.compat` 8 plus the probe.
- No Agent 1, 2 or 3 defect is closed.
- Agent 6 independently reports S6-F01 and S6-E06 fixed. Agent 5 did not re-derive those.

## 3. Part C: production compatibility results

Command used. Each adapter is skipped unless its `A5_IMPL_*` variable is set; known defects are visible failures; `todo` is used only for the always-running mock cases:
```
A5_IMPL_A2=<a2@6f586fc> A5_IMPL_A3=<a3@93a9453> A5_IMPL_A4=<a4@3c1cffb> \
  node --test --test-concurrency=1 tests/agent5/compat/*.test.ts tests/integration/agent5/*.test.ts
```

| File | Tests | Production pass | Production fail | Skipped (exact reason) | Todo (mock) |
|---|---|---|---|---|---|
| `a2.compat` | 37 | 22 | 13 | 1 (#4c: the export carries no page count, so a missing *last* page is undetectable; needs P3 `expectedPages`) | 1 (D-10) |
| `a2study.compat` | 22 | 14 | 8 | 0 | 0 |
| `authorization.compat` | 10 | 8 | 2 | 0 | 0 |
| `store.compat` | 13 | 2 | 0 | 9 (4 pending-contract: no revision, CAS or tombstone in `PrivateStore`; 5 missing-interface + pending-Windows: no production store) | 2 (D-21) |
| mock readiness + adversarial | 23 | 23 | 0 | 0 | 0 |
| **Total** | **105** | **69** | **23** | **10** | **3** |

Identical on Node 22.23.5 and Node 24.22.3. Without the variables, the default suite on this branch is: 916 tests / 734 pass / 100 fail / 79 skipped / 3 todo. The 100 failures are the unchanged Windows-only set from `main`.

## 4. The 49 reference scenarios: classification at the I4 heads

All 49 pass against the reference models.

Production status per scenario, taking the worst result across implementations:
- **PP:** 1, 2, 5, 6, 8, 10, 11, 13, 14, 15, 17*, 18, 19, 22, 23, 25, 30, 31, 33, 34, 37, 39
- **PF:** 3 (D-01), 4 (D-01), 7 (D-04), 9 (D-04), 12 (D-03), 16 (D-06), 24 (D-23, delivery part), 26 (D-03), 27 (D-20), 28 (D-10 mock), 29 (D-20), 35 (D-16), 36 (D-16), 40 (D-21 mock), 41 (D-21 mock)
- **PC (pending contract):** 20, 21 (lifecycle vocabulary), 32 (`responseId`), 38, 47, 48, 49 (CAS, retention, tombstones)
- **MI + PW (missing interface, pending Windows):** 42–46 (no production versioned store; crash, torn-write and corruption injection need Agent 1 on Windows)

\* 17 passes with Agent 2's heading-prefix roles. The contract-level `role` field is still pending (P1).

| Classification | Count |
|---|---|
| Production pass | 22 |
| Production fail | 15 |
| Pending contract | 7 |
| Missing interface + pending Windows | 5 |
| Reference-model only | **0** (every scenario now has a production or contract status) |

**Pending physical requirements** (not expressible in tests):
- real listing delay and duplicate behaviour (H-upload);
- document-id stability (H-identity);
- real recognition coverage of a full notebook.

## 5. Coordination notes (no duplicated audits)
- **Agent 6:** S2 register at `e94df87`. S6-D01..D04, I01 and E01 remain open, and the G-series privacy findings are open at `06c240d`. Agent 4's batch 3 (`3c1cffb`) has not been re-audited by Agent 6, so I recommend Agent 6 re-runs `study.test.ts` and `acceptance.test.ts` at `3c1cffb` before the S-hints and P-delete-all gates move.
- **Agent 9 (D-01 disagreement):** `543855b` records the partial-baseline finding as no longer reproducing. Agent 5 and Agent 6 reproduce it through `answerFlow.handle()` (the first look in the normal polling path). Agent 9's test covers the explicit `baseline()` refusal. Both observations are true; the defect is in the `handle()` path. Resolve it by adding a `handle()`-path case to Agent 9's suite; no Agent 5 change is needed.
- **Agent 9 (X-I4-1):** projectile-range expectation, see above.
