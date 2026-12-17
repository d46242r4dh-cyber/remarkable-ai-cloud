# I3 — Defect verification and reference-scenario compatibility (sections A and B)

Agent 5, 2026-12-15. Synthetic data only. Production code was imported **read-only** from detached scratch worktrees; no production file, shared contract or other agent's file was changed.

## 1. Verified heads (I3)

| Agent | Branch | Head used | Change since I2 |
|---|---|---|---|
| main | `main` | `ed69d20` | unchanged |
| 1 | `agent1/b1-b2-preparation` | `eb15e33` | unchanged during I3 |
| 2 | `claude/hopeful-hypatia-airb3y` | `a530cf2` | +2 checkpoints (2-D typesetting, scientific figures); **`src/activation`, `answerFlow`, delivery unchanged since `1046a27`** |
| 3 | `claude/gracious-franklin-mu1roc` | `c5ee646` | +3 commits (exponentials … systems of equations); check/leak and parser paths re-tested |
| 4 | `claude/cool-johnson-gv6yvt` | `06c240d` | integration adapters and docs |
| 6 | `claude/gracious-ptolemy-diqzze` | `c220053` | S2: activation acceptance, delivery and storage security tests |
| 7 | `claude/beautiful-hawking-43ub15` | `2bae5e9` | P7.1: benchmark framework, budgets, low-memory strategy |
| 8 | `claude/eloquent-feynman-1tsz2b` | `717f9a4` | R8.1 checkpoint 1: recognition scoring utilities, synthetic datasets (first branch) |
| 9 | `claude/eager-meitner-t259yf` | `1f29915` | R9.1 checkpoint 1: science reliability tests, overlay tool (first branch) |
| 10 | `claude/friendly-fermi-u5mlzi` | `7606ee8` | UX10.1 checkpoints 1–2 (first branch) |
| 11 | — | — | no branch (planned) |

## 2. How production results were obtained

`tests/agent5/compat/harness.ts` reads `A5_IMPL_A1..A4` (paths to checkouts) and imports modules by absolute file URL. **Without the variables every production adapter is skipped**, so the default suite is unaffected (0 failures added). With them, a production defect is a visible test failure annotated `// expected production-fail at <commit>`.

Run used for this report (Node 24.22.3, also Node 22.23.5):
```
A5_IMPL_A2=<a2@a530cf2> A5_IMPL_A3=<a3@c5ee646> A5_IMPL_A4=<a4@06c240d> \
  node --test --test-concurrency=1 tests/agent5/compat/*.test.ts tests/integration/agent5/*.test.ts
→ 45 tests, 22 pass, 12 fail (all expected defects), 9 skipped (pending), 2 todo (mock store)
```
The same 12 failures occur at the I2/I3-start heads (A2 `4cabfb6`, A3 `5c2972a`).

## 3. Section A — defect status at the newest heads

V-test = reproduced by an Agent 5 production adapter at the stated head. Agent 6 / Agent 9 cross-references are given so audits are not duplicated: **Agent 6 owns security acceptance; these adapters only classify status.** Where Agent 6 S2 already covers a case (`tests/security/agent6/delivery.test.ts`, `acceptance.test.ts`, `storage.test.ts`), the Agent 6 test is the gate and the Agent 5 adapter should be retired at integration (see §6).

| Priority item | Defect | Owner | Status @ head | Evidence | Agent 6 / 9 |
|---|---|---|---|---|---|
| Partial-batch unlock baseline | D-01 | A2 | **Open** | V-test `a2.compat` K-7(3) and (3b) @ `a530cf2`: the old ANSWER is answered on the next complete look; a refused `baseline()` leaves no record, so the next `handle()` baselines the partial batch anyway | S6-D01 |
| Missing notebook coverage | D-02 | A2 | Open (unchanged code) | code review `1046a27` = `a530cf2` for `src/activation` | S6-D02 |
| Lock-epoch invalidation | D-03 | A2 | **Open** | V-test K-7(8): answer composed, pcLock + pcUnlock, then delivered (1 upload) | S6-I01 |
| Durable LOCK AI persistence | D-04a | A2 | Open (unchanged code) | review; Agent 6 S2 acceptance covers lock-crash | S6-D03 |
| Identity-less LOCK AI ignored | D-04b | A2 | **Open** | V-test K-7(5): `claim()` returns `no-identity`, LOCK silently ignored | (A5 S-08), Decision 6 |
| First-look locking | D-04c | A2 | **Open** | V-test K-7(7): first-look LOCK AI consumed as pre-existing | S6-D04 |
| Hint-only formula/graph leakage | D-05 | A4 | **Open** | V-test authorization.compat 6, 7 @ `06c240d` (guided session passes `latex` and plot points) | (A5 S-03) |
| Hint-only leak without a known answer | **D-19 (new)** | A4 | **Open** | V-test 8: "Divide 8 by 2 to get 4." shown verbatim in session and `tutor()`; no final answer section ⇒ nothing to match; "to get" not a revealing phrase | — |
| Hints-first corrected value | D-06 | A3 | **Open** | V-test 1 @ `c5ee646`: "Why" says "the right side should be 4, not 3" | (A5 S-04) |
| Provider cancellation | S6-E01 | A2 | Open (per Agent 6) | not re-tested here (Agent 6 owns) | S6-E01 |
| Unknown upload outcomes | D-11 → **D-20 (code)** | A2 | **Open** | V-test K-4(10): `settleUnknown()` re-uploads when the listing says absent → 2 documents on a non-idempotent tablet | S6-I05 |
| Corrupt stored PDF | D-16 | A2 | **Open, now V-test** | K-6(13): `loadPdf()` checks only `%PDF-` and size; a body bit flip is uploaded after the owner's retry; a damaged header is silently re-rendered | S6-I04 |
| Learning-memory deletion & retention | D-08 | A4 | Open (not re-tested; Agent 6 G-series) | `authorization.compat` 10: memory **off by default** passes | S6-G01/G03–G05 |
| Scientific verification provenance | D-18 | A3 | Open (semantics) | V-test 5 passes (wrong work is explicitly marked ✗) but `verified=true` describes the engine, not the student | S6-F03 |
| Trailing-equals support | D-07 | A3 | **Open** | V-test 4 @ `c5ee646`: `3/4 + 1/6 =` → "Not supported" | Agent 9 math reliability (check overlap) |
| Mock tablet idempotency | D-10 | A1 | Open (mock unchanged) | the adapters define their own non-idempotent tablet | — |
| Mock store keys and sizes | **D-21 (new, latent)** | A1 | Open | `store.compat` todo: `memoryStore` accepts `../x`, `a/b`; no size bound | S6 storage tests (reference model) |

No defect listed in I2 was found fixed at the I3 heads.

## 4. Section B — classification of the 49 reference scenarios

Statuses: **RP** reference-model pass · **PP** production implementation pass · **PF** production implementation failure · **MI** missing interface · **PC** pending shared contract · **PW** pending Windows verification · **PPh** pending physical verification. The reference models pass all 49 (RP). The production column states what was observed; "RP only" means no production adapter exists yet, which is **not** evidence of production correctness.

| # | Scenario (reference test) | Production status | Adapter |
|---|---|---|---|
| 1 | missing lock state = locked | **PP** (A2) | a2 K-7(1) |
| 2 | ANSWER while locked not activated after unlock | **PP** (A2) | a2 K-7(2) |
| 3 | failed page prevents baseline (S-01) | **PF** D-01 | a2 K-7(3), (3b) |
| 4 | missing page prevents baseline | RP only (same code path as 3; expected PF) | — |
| 5 | new ANSWER after baseline activates once | RP only; once-only delivery covered by PP 33/34 | — |
| 6 | missing identity never authorizes ANSWER | **PP** (A2) | a2 K-7(4) |
| 7 | identity-less LOCK AI locks, reports | **PF** D-04b | a2 K-7(5) |
| 8 | LOCK AI wins over ANSWER | **PP** (A2) | a2 K-7(6) |
| 9 | first-look LOCK AI applied | **PF** D-04c | a2 K-7(7) |
| 10 | old identified LOCK does not relock | RP only | — |
| 11 | UNLOCK AI limits (AI Control, identity, PC/exam lock) | RP only; **PC** for exam-lock state (no shared lock-state contract) | — |
| 12 | answer from an earlier epoch not authorized | **PF** D-03 | a2 K-7(8) |
| 13 | new baseline per unlock | RP only | — |
| 14 | hint LaTeX carrying the answer withheld | **PF** D-05 (A4) | auth 6 |
| 15 | hint plot revealing the root withheld | **PF** D-05 (A4) | auth 7 |
| 16 | why/correction withheld under hints-first | **PF** D-06 (A3) | auth 1 |
| 17 | section without role treated as answer | **PC** (no `role` in shared `answer` contract, package P1/P6) | — |
| 18 | safe hint passes | **PP** (A3) | auth 2, 3 |
| 19 | no digit false positives | RP only | — |
| 20 | explicit edge lists | **PC** (three lifecycle vocabularies, package P2) | — |
| 21 | forbidden transitions refused | **PC** | — |
| 22 | happy path to completed | **PP** (A2 coordinator, mock E2E) | a2 K-5/K-6(12) |
| 23 | crash recovery: abandon generation, delivery unknown | RP only; Agent 6 S2 covers crash in production | — |
| 24 | cancellation before send abandons | RP only; provider cancellation S6-E01 open | — |
| 25 | lock after composition abandons | **PP** (A2) | a2 K-3(14) |
| 26 | lock + unlock before delivery abandons | **PF** D-03 | a2 K-7(8) |
| 27 | lost confirmation + absent listing stays unknown | **PF** D-20 | a2 K-4(10) |
| 28 | naive retry duplicates (mock hazard demonstration) | RP only (D-10: the shared mock cannot show it) | — |
| 29 | verified absence asks owner | **PF** D-20 | a2 K-4(10) |
| 30 | reconcile present → completed | RP only | — |
| 31 | not-sent retried, bounded | **PP** (A2, 3 attempts) | a2 K-4(11) |
| 32 | identity from ledger key only | **PC** (no `responseId`; package P3) | — |
| 33 | bytes stored once | **PP** (render called once) | a2 (12) |
| 34 | retries send identical bytes | **PP** | a2 (12) |
| 35 | corrupt bytes after unknown: no upload | **PF** D-16 | a2 K-6(13) |
| 36 | corrupt bytes before attempt: fail | **PF** D-16 (observed: damaged header silently re-rendered; not yet asserted) | probe |
| 37 | create/update/read | **PP** (memory mock only) | store 37 |
| 38 | stale revision rejected | **PC** (no revision/CAS in `PrivateStore`) | store 38 |
| 39 | simultaneous creators: one wins | **PP** (mock `putIfAbsent`) | store 39 |
| 40 | size bound | **PF** (mock, latent D-21) | store 40 (todo) |
| 41 | invalid keys refused | **PF** (mock, latent D-21) | store 41 (todo) |
| 42 | crash after temp write | **MI** + **PW** | store 42 |
| 43 | crash mid temp write | **MI** + **PW** | store 43 |
| 44 | torn publish is CORRUPT | **MI** + **PW** | store 44 |
| 45 | bit flip detected | **MI** + **PW** | store 45 |
| 46 | spliced revision rejected | **MI** + **PW** | store 46 |
| 47 | bounded revision retention | **PC** | store 47 |
| 48 | deleted data does not reappear | **PC** | store 48 |
| 49 | deletion is CAS | **PC** | store 49 |

**Totals (49):** RP 49/49. Production: PP 12 · PF 13 · PF-observed 1 (#36) · PC 8 · MI+PW 5 · RP-only 10 (#11 also has a pending-contract part) = 49. No scenario is pending physical verification by itself; physical verification applies to the end-to-end path (I3-MOCK-E2E-READINESS §5).

**Extra production scenarios (not among the 49):** trailing equals **PF** D-07; provenance of wrong work **PP**; hint without a known answer **PF** D-19; exam paper without key **PP**; learning memory off by default **PP**.

## 5. What the reference models do not prove
- A reference pass shows that the specification is consistent and implementable, not that any feature works.
- Production passes on the memory mock say nothing about Windows storage (PW).
- The non-idempotent tablet in the adapters is synthetic; real listing delays and duplicate behaviour need physical verification (Agent 1).

## 6. Overlap and de-duplication
| Area | Agent 5 adapter | Overlapping owner test | Proposal at integration |
|---|---|---|---|
| Ambiguous delivery | `a2.compat` K-4 | Agent 6 `delivery.test.ts` (S2) | keep Agent 6 as the security gate; keep the Agent 5 adapter only as a status classifier, or retire it |
| Activation | `a2.compat` K-7 | Agent 6 `acceptance.test.ts` (12 steps) | same |
| Storage invariants | `store.compat` | Agent 6 `storage.test.ts` (on the Agent 5 reference model) | Agent 1's production store must pass both; both target package P2 |
| Science reliability | `authorization.compat` 1–5 | Agent 9 `tests/reliability/agent9/*` | Agent 9 owns functional regressions; Agent 5 keeps only the authorization/leak cases |
