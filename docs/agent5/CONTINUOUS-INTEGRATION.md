# Continuous production integration (Agent 5): cutoff R

**What this is.** Integration evidence and recommendations. It approves nothing:
- every recommendation below needs its owner's approval, and every contract change needs the
  project owner's approval through `docs/AGENTS.md` §3;
- no production code, shared contract or other agent's file was changed;
- the combined trees and patched ledgers used here were disposable scratch trees, never pushed;
- synthetic data only, with no tablet, model, Windows execution or network use.

**Sections:**
- §1 heads;
- §2 combined results;
- §3 findings;
- §4 contract recommendations;
- §5 composition root;
- §6 coordination;
- §7 dependency register;
- §8 critical path;
- §9 cutoff S: the later commits, reported separately;
- §10 cutoff T: the commits after S, reported separately;
- §11 cutoff U: the commits after T, reported separately;
- §12 cutoff V: the commits after U, reported separately (§12.9, §12.10 and §12.12 to §12.24: after V; §12.11: the OD-R1 variant, checked against Agent 9's R9.7 in §12.14 and its R9.7b in §12.17; pilot #4 in §12.15 and PILOT-4-RECONCILIATION.md).

The decision package is [DECISION-REGISTER.md](DECISION-REGISTER.md) §8 (§8.3 for cutoff S, §8.4 for cutoff T, §8.5 for
cutoff U, §8.6 for cutoff V).

## 1. Cutoff R

Heads fetched 2026-12-15 22:10 UTC and unchanged at 22:12. Later commits are reported separately.

| Branch | Head | Since the I9 post-cutoff check (I9 §10) |
|---|---|---|
| main | `ed69d20` | unchanged |
| A1 `agent1/b1-b2-preparation` | `8cc92cc` | unchanged |
| A2 `claude/hopeful-hypatia-airb3y` | `a7070af` | I9-P2 fixed (part labels); D4 and D5 recorded as decided, W3, not implemented |
| A3 `claude/gracious-franklin-mu1roc` | `c6ecef8` | five commits; `CONTRACT_PROPOSALS.md` §9 (recognition integration), parser, LaTeX, engine and evaluation changes |
| A4 `claude/cool-johnson-gv6yvt` | `19f7942` | documentation only (`src/study/INTEGRATION.md`) |
| A5 `claude/laughing-carson-w2zon4` | `84723ee` | this checkpoint follows |
| A6 `claude/gracious-ptolemy-diqzze` | `226cd8a` | unchanged (S8; I9-P3 fixed) |
| A7 `claude/beautiful-hawking-43ub15` | `107e515` | unchanged |
| A8 `claude/eloquent-feynman-1tsz2b` | `155cff1` | R8.6 recognition recovery; Agent 6 S8 P-2 addressed (not re-verified here) |
| A9 `claude/eager-meitner-t259yf` | `50322fa` | unchanged |
| A10 `claude/friendly-fermi-u5mlzi` | `0da8b2f` | unchanged |
| A11 `claude/upbeat-ritchie-i1tds2` | `362d745` | native `.rm` v6 interpretation, bridged to Agent 1's pipeline (outside the first-version path, R1) |

## 2. Combined results

**Combined tree.** `main` plus all 11 heads merged without conflicts.

**Full suite** (Node 24, one file at a time): 5,275 tests, 4,940 pass, 126 fail, 153 skipped,
56 todo, in 744 s.
- Against the post-Q run (128 failures), no failure is new and two are fixed:
  - I9-P2: Agent 9's `render2`, fixed by A2 `a7070af`;
  - I9-P3: Agent 6's `s5Academic`, fixed by A6 `226cd8a`.
- The 126 failures are:
  - 117 that need Windows, unchanged since cutoff P (`main` alone fails 100 of them on Linux);
  - the 9 endurance failures of I8-X1, explained and resolved in scratch in §3.2.

**Agent 5 suites,** including this checkpoint's tests:
- on the combined tree: 396 tests, 379 pass, 0 fail, 10 skipped, 7 todo;
- on Agent 5's branch alone: 339 tests, 224 pass, 0 fail, 113 skipped, 2 todo, on Node 22 and
  Node 24.

## 3. Findings

### 3.1 Verified since I9

- **I9-P2 is fixed** at A2 `a7070af`. A part label now counts only at the start of a line and
  before text.
  - `a2context` now has these cases as plain tests, plus one new control: "(a) Simplify (2x + 1"
    stays incomplete.
  - All 6 pass at `a7070af`; the three I9-P2 cases fail at `4fa4b2a`.
- **The D5 discrepancy is closed.** Agent 2's `RECOGNITION-INTEGRATION.md` §3 now records D4 and D5
  as decided, scheduled for W3 and not implemented.

### 3.2 I8-X1: the activation namespace grows without bound (cause found, rule verified in scratch)

**Cause.** A probe of Agent 9's harness shows that each delivered request leaves exactly four keys
in `activation`: the compare-and-set tokens `cas-<rev>-<sha>-<key>` of its four ledger
transitions (rev 0–3).
- Everything else is removed after delivery: response, PDF, hash, attempt tokens, evidence and
  open marker.
- The tokens are kept by design (`ledger.ts`, P1e/P1f). They guard against concurrent advances and
  against a restored older record (Agent 2's restore-resistance test).

**Effect.**
- 20,004 keys after 5,000 requests.
- Every fast `list()` reads `keys('activation')` to find its open markers, so the P1f list
  optimization (Agent 7 S-1) slows with use.
- Agent 9's `endurance2` and `endurance3` fail 9 tests.

**Recommended rule.** Agent 2 owns and implements it; Agent 6 reviews it; Agent 9 re-baselines.
Agent 2's code says retention is an owner and Agent 5 decision, so it is decision OD-R1
(DECISION-REGISTER §8).
- **TR-1:** when `advance` writes a terminal state, it deletes every transition token of that key.
- **TR-2:** after `advance` claims a token, it re-reads the entry. If the entry no longer equals the
  bytes the claim was made from, it withdraws the token and returns `false`, writing nothing.
- **TR-3:** the full scan of `list()` deletes the tokens of terminal entries, left behind by a crash
  between the terminal write and TR-1. In the implementation, group the tokens by key once per
  scan.

**Why it is safe.**
- **Concurrency.** While a token exists, the entry cannot leave the state that token binds. So the
  check and the write are as safe as today. The existing stall limit is unchanged: "SIMULATED
  atomicity", C-S3-5.
- **Stale writer.** A writer that read an older state and claims after retirement is stopped by
  TR-2.
- **Restore.**
  - A lifecycle that has not ended keeps its tokens, so Agent 2's restore-resistance test still
    passes.
  - A record restored to an earlier state after its tokens were retired finds its response bytes
    gone. It becomes `needs-owner` (`response-missing`) and is never uploaded again. The cost is
    one owner check instead of a silent replay.
  - A restore of the whole store is undetectable either way (S6-D08c).

**Evidence.** A scratch patch that adds 16 lines to `ledger.ts`, on the cutoff R tree:
- Agent 2's activation and AI unit tests: 334 of 334 pass.
- Agent 9's and Agent 6's suites, the AI integration suites and Agent 5's reference-model suites:
  1,261 tests, 0 fail. The 9 endurance failures pass, and nothing new fails.
- In all eight workloads (normal and failure, 100 to 5,000 requests):
  - 4 activation keys remain, 0 duplicates and nothing unresolved;
  - growth falls from 750 B and 6 keys to 191 B and 2 keys per request.
- The 2 keys that remain are the ledger entry and its claim record (`act-v2-…`, `clm-…`). They are
  history kept by design. Their retention is a later decision (OD-2 family).

**Acceptance test.** New file `tests/agent5/compat/a2ledgerRetention.compat.test.ts`, run against
Agent 2's real ledger:

| Ledger | `[I8-X1]` no token after delivery (todo) | `[I8-X1 safety]` a late writer never overwrites "delivered" | Agent 2's unit tests |
|---|---|---|---|
| A2 `a7070af` | fails (4 tokens) | passes | 334/334 |
| TR-1 + TR-2 + TR-3 | passes | passes | 334/334 |
| delete each token after its write | passes | **fails** | 2 fail |
| TR-1 + TR-3 without TR-2 | passes | **fails** | 334/334 |

The last row shows that TR-2 is necessary, and that only the new safety case catches its absence.

### 3.3 R-C1 (new, Low): an empty practice paper is delivered

In exam-preparation mode, a topic that is not in Agent 4's question bank (for example "vectors")
makes `practiceExam` return a paper with no questions. Agent 2 then composes and delivers it: a page
headed "Practice exam" with no question on it.
- **Owner:** Agent 2 (the flow). Treat a paper without questions as a clarification, as it already
  does for "no topics".
- **Informed:** Agent 4. The `StudyService` contract does not say whether an unknown topic gives an
  empty paper or an error.
- **Test:** `compositionRoot` `[root, R-C1]` (todo).
- **Severity:** Low. No wrong answer is given, and adaptive mode, the default, is not affected.

### 3.4 D5: the tests never checked that the PC action lifts the suspension

Agent 6's S8-D5 tests cover three things: the suspension at 0.5, at 0.89 and when crossed out; its
survival across a restart; and that a handwritten UNLOCK AI does not lift it. No test checks that
the authorized PC action does lift it, so an implementation that never lifts it would pass.

`a2activation` now holds:
- **`[D5]` (todo, production-fail at `a7070af`):** a LOCK AI read at 0.6 suspends answering on the
  polling path; after the PC unlock, a new ANSWER is answered.
- **`[D5 control]` (plain, passes):** the same sequence with a confident LOCK AI. A mutant without
  the unlock fails it.

Notes:
- The case assumes the authorized action is the existing `pcUnlock`. Agent 2 decides.
- The new ANSWER is on a page that existed at the baseline: a page added later is correctly
  baselined late (D8).
- The `[I6 OD-4 proposal]` todo, superseded since D5, is gone.

### 3.5 Still open at R

| Item | Severity | Owner | Status at R |
|---|---|---|---|
| I9-R2: PDF exports are not recognizable (3.7%, at most 51.9%, against 90%) | Critical | A1 + owner | E3e not authorized; nothing measurable yet |
| I9-R1: route H loses writing order | High | A2 | `a2strokeorder` todo still fails at `a7070af` |
| I9-P1: per-axis scaling against D1 | Low | A2 | unchanged |
| I8-F2: "could not read" reply labelled AI-generated | Low | A2 | `firstWorkflow` todo still fails |
| CC-1 and CC-2 not applied; CC-1b not decided | Gate (W1) | A1 integrator, owner | no branch touches `src/contracts/` |
| D-10/K-4: the mock device deduplicates uploads, the tablet does not | Medium | A1 | P-8 conditions stand |

### 3.6 Documentation inconsistencies (for their owners)

- Agent 2 calls the `struck` flag "P-6" in four places:
  - `RECOGNITION-INTEGRATION.md` §3;
  - `CONTEXT.md:25`;
  - `RECOGNITION-HELPER-PROTOCOL.md:56`;
  - Agent 8's `RECOGNITION-RECOVERY.md:348`, which copied it.

  In `CONTRACT-PROPOSALS.md` the flag is part of P-10; P-6 is unlock baseline completeness. P-2 to
  P-13 are all still open, not one.
- Agent 8's `LOCK-UNRESOLVED-PROPOSAL.md` does not say that D5 superseded it.
- Agent 5's `I4-CONTRACT-FINAL.md` cites "owner decisions D1–D8". That is the older I4 series, not
  the D1–D11 of the decision register (noted there, §8).

## 4. Contract recommendations

### 4.1 The first version needs no new shared type

One contracts change, comments only, by Agent 1 as integrator, merged first (`docs/AGENTS.md` §5):
- CC-1 (D1) and CC-2 (D2), as approved;
- CC-1b, if the owner approves it (I9 decision 2).

Every other open proposal has a working local interim, listed below.

### 4.2 Agent 3, `CONTRACT_PROPOSALS.md` §9

| # | Recommendation | Compatibility requirement | Owners | When |
|---|---|---|---|---|
| 9.1 deadline | No contract change. The composition root builds `createScienceSolvers({ timeLimitMs: 2000 })` (the interim; it exists at A3 `c6ecef8` and equals the default) and keeps the chatbot timeout above it. Adopt `solve(request, signal, options?: { deadlineMs?: number })` only if Agent 7's stage budgets (I9-R6) need per-call deadlines. | Optional third parameter; existing solvers and callers unchanged; Agent 4's `solveSafely` passes it through | A3; A2 caller; A1 wiring; A7 evidence | before student use |
| 9.2 alternatives | Defer; keep `[unclear: a \| b]`. When adopted, use one shape: Agent 2's P-10 block field `alternatives?: readonly { content: string; confidence: number }[]` (at most 3), and withdraw A3 §5's request-level `lineAlternatives` (it uses `text`, not `content`). Agent 8's coverage record keeps its count. | Exact-key validators refuse unknown fields, so the validator changes in the same pull request | A2 producer; A3, A4 consumers; A8 calibration | after E3e calibration |
| 9.3 ✓ and ✗ | No contract change. Agent 2's glyph mapping at render time is the device fix (F-R1). Structured checks belong to the verification group (§4.3), with `passed: boolean \| null`, not a second field `ok`. | none | A2; A10 font evidence | F-R1, before W6 (R2) |
| 9.4 labels | No contract change now. Agent 2's interim, which never labels A3's fixed headings as calculated, is required for the first version. One provenance shape comes later (§4.3). | none | A2 now; A2 and A3 for the shape | interim now; shape before student use (OD-10) |
| 9.5 givens | Defer. Substituting values written in the question is enough. Resolve together with Agent 11's `definitions?`, whose shape conflicts. | none | A3; A11; A2 | later |

### 4.3 Other open proposals

None is needed for the first version. The interims carry D8 and D9 without a contract change:
- Agent 2's local `IdentitySource` (P-2), `completeBaselineSweepChecked` (P-6), ledger states (P-7),
  `DeliveryPort` (P-8), `authorizeSolution` (P-12) and `authorizeAnswerKey` (P-13);
- Agent 1 implements them as adapters in the composition root (§5).

Agent 1's proposals #1–#7 should wait. #1 redefines `NotebookHandle` and breaks every consumer.

Before any of these groups is adopted, it needs one shape, chosen by its producer and approved by
the owner:

| Group | Conflicting shapes | Shape owner | Decide by |
|---|---|---|---|
| Provenance and roles (A3 §1, A2 P-1/P-11, A5 P1) | string union vs `{ origin; producer? }` | A2, with A3 | before student use (OD-10) |
| Verification (A3 §4, A2 P-9, A5 P5, A6 C-S3-5, A3 §9.3) | three `Verification` shapes; four label sets; `ok` vs `passed` | A3, with A2 and A6 | before student use (OD-10) |
| Disclosure (A3 §7/§8, A2 P-12, A5 P6) | `Disclosure` names two different things; `hints-only` vs `hint-only`; `solution?` | A2, with A3, A4 and A6 sign-off | before student use (OD-5) |
| Figures (A3 §2, A2 P-5, A5 P1) | `visual?` vs `figures?`, different bounds | A3, with A2 | later |
| Identity (A1 #1–#2, A2 P-2, A5 P3) | breaking `NotebookHandle` vs additive; three key patterns | A1, with A2 | after W1, by D8 |
| Journal states (A2 P-7, A1 #5, A5 P2) | 8, 9 and 13 states | A2's ledger is the one journal for the first version | later |
| Upload (A2 P-8, A1 #6, A6 C-S3-6) | whether `requestKey` includes the PDF hash; `documentRef` | A1, with A2 | W2 |
| Store (CC-2, A5 P2, A4 K-1, A6 C-S3-3) | 4 MiB vs 64 KiB vs 722 KB; caller vs store key rule | CC-2 now; CAS later | OD-2 (later) |
| Lock naming (A5 P4, A8, D5) | `unidentified-lock` / `unresolved-lock` / `lock-unresolved` | A2 | W3 (D5), local only |

**Rules for any adoption.**
- Fields are optional and versioned, with bounds that a validator enforces.
- The validator changes in the same pull request.
- Producer tests and Agent 5 consumer compatibility tests come in the same cycle.
- Nothing is removed or renamed without the owner.

## 5. Composition root (plan; advisory for Agent 1, relayed by the owner)

### 5.1 Where it lives

- **Location:** Agent 1's `src/pipeline/` and `src/cli/`, at merge step 6 of `docs/AGENTS.md` §5.
- **Imports are allowed.** The boundary test restricts only Agents 2–4, not Agent 1's areas, from
  importing other areas.
- **Nothing wires it today.** Each factory is called only in its own module or in tests. The CLI
  offers `list`, `export`, `experiment` and `doctor`; it has no polling loop and no PC action.

### 5.2 The reference wiring

`tests/integration/agent5/compositionRoot.test.ts` wires the real modules of the combined tree in
`composeBridge()`.

| Stage | Module (owner) |
|---|---|
| Recognition | A1 extraction and ink adapter, then A2 `createReadingProvider` |
| Command activation | A2 lock controller, ledger and engine |
| Reasoning | A2 chatbot with A3 `createScienceSolvers` |
| Study modes | A2 `applyStudyPolicy`, and A4 `createStudyService` for practice papers |
| PDF rendering | A2 `renderResponsePdf` |
| Delivery | A2 delivery coordinator, then the device port |

Three cases pass (adaptive, hint, exam preparation), and R-C1 is a todo. Stand-ins:
- the memory store;
- a stub LLM;
- the mock device;
- Agent 1's truth engine;
- a calibrated score of 0.97, which stands in for D4 or E3e.

### 5.3 Order and invariants

1. **One process.** D10 requires a single lock writer. Agent 2's lock code orders operations within
   one process only, and a CLI action in a second process is not ordered against it. So the PC
   actions (§5.5) run inside the bridge process, or they take the same exclusive single-instance
   guard and refuse while the bridge runs.
2. **One of each,** shared by the flow and delivery: store (CC-2), lock controller, activation
   engine, request mutex and response store.
3. **Start-up.**
   1. `engine.recover()`.
   2. `delivery.deliverPending()`.
   3. With no unlocked epoch (first start, or locked), nothing is answered until an authorized PC
      unlock (§5.5), which runs `lock.pcUnlock()`, then `flow.baseline()` for every watched
      notebook, then `engine.completeBaselineSweepChecked(epoch, notebooks)`.
4. **Cycle.** For each change event, export the pages, then call `flow.handle()`, then
   `delivery.deliverPending()`. Stages run one at a time (I9-R6; Agent 7 RH).
5. **Model.** The existing qwen2.5:1.5b runs through Agent 1's network guard (localhost only). The
   provider must request `num_ctx` = 4096 (`src/ai/budget.ts`: Ollama defaults to 2048), and the
   chatbot uses `QWEN25_1_5B_PROFILE` (D6).
6. **Solvers:** `createScienceSolvers({ timeLimitMs: 2000 })` (§4.2).

### 5.4 Stages: what production still lacks

| Stage | Missing for production | Gate |
|---|---|---|
| Device and change detection (A1) | read-only export over the USB web interface; keyed identity and a trusted page count (D8) | W1, W2 |
| Recognition (A1 then A2) | E3b helper execution (D3); calibration (E3e); I9-R1, I9-P1; CC-1/CC-1b | E3e, then the accuracy decision (I9-R2) |
| Activation (A2) | D5 suspension; token retention (OD-R1) | W3 |
| Reasoning (A2, A3) | Ollama provider via the network guard, `num_ctx` 4096 | W1/W4 |
| Study modes (A2, A4) | R-C1. Agent 4's guided sessions (`tutor`, `startSession`) cannot be reached through the `StudyService` contract; deferred to P-12, not needed for the first version. | before student use |
| Rendering (A2) | F-R1 glyphs, F-R8 (R2) | before W6 |
| Delivery (A2, A1) | upload port with reconciliation (D9/OD-7); duplicate safety (P-8; D-10/K-4) | W2 |
| PC actions (A1) | §5.5 | W3 |
| Store (A1) | production CC-2 store; crash verification by Agent 9 (D2) | W1 |

### 5.5 PC actions Agent 1's CLI needs

All of them run in the bridge process (§5.3, item 1). They can reuse the typed confirmation of the
`experiment` command (a code, a 2-minute limit, and anything else cancels).

| Action | What it does |
|---|---|
| `unlock` | `pcUnlock()` and a complete baseline sweep. Under D5 it also lifts a suspension. |
| `lock` | `pcLock()` |
| `confirm` (D4) | Shows a pending low-confidence ANSWER and confirms it. Agent 2's W3 interface binds the confirmation to the ledger identity, the question hash and the document version; it is used once. |
| `status` | Lists `needs-owner` and `delivery-unknown` entries, with the owner's resolution (`resolveUnknown`). |

## 6. Coordination

| Topic | Agent 1 (via the owner) | Agent 2 | Agent 6 | Agent 9 | Agent 5 |
|---|---|---|---|---|---|
| I8-X1 tokens | none | implement TR-1..TR-3; acceptance in §3.2 | review the restore trade-off (needs-owner instead of replay) | re-baseline; no test change is needed | `a2ledgerRetention` |
| D4 | `confirm` action (§5.5) | W3 confirmation interface and Agent 6's tests D4-1..D4-6 (`S8-SECURITY.md` §5); the invariant already holds (unscored reads 0.5 and never activates) | S8-D4 invariant passes today; owner provenance (D4-5) | none | `readingPath` unscored case passes |
| D5 | `unlock` lifts the suspension, in-process | W3 suspension; a handwritten UNLOCK AI does not lift it | S8-D5 ×3 (todo); add or reference the lift case | none | `[D5]` todo with `[D5 control]` |
| R-C1 | none | empty paper becomes a clarification | none | none | `compositionRoot` todo |
| §9 contracts | wire `timeLimitMs` | P-10 shape when 9.2 is adopted; glyphs (F-R1) | sign-off for disclosure | none | §4 |

The messages sent are listed in [DEFECT-REGISTER.md](DEFECT-REGISTER.md), cutoff R section. Agent 1
is reached only through the owner.

## 7. Compatibility and dependency register at R

| Seam (producer → consumer) | Status | Evidence | Blocks |
|---|---|---|---|
| A1 ink adapter → A2 reading path | compatible through Agent 2's documented mapping; unscored reads 0.5 (D4) | `readingPath` 3/3 | I9-P1, calibration |
| A1 E3b helper → A2 route H | **incompatible**: stroke order | `a2strokeorder` todo fails | I9-R1, CC-1b |
| A1 export → A2 activation (strokes in page units) | stand-in converter (S2) | `firstWorkflow` | CC-1/CC-1b applied |
| A2 activation and delivery → store | memory store only; unbounded token growth | Agent 9 endurance; `a2ledgerRetention` | CC-2 store (W1), OD-R1 |
| A2 chatbot → A3 solvers | compatible | `compositionRoot`; Agent 3's `agent2Chatbot` | none |
| A2 flow → A4 `StudyService` | compatible for practice papers; empty-paper defect | `compositionRoot` 3 pass and R-C1 todo | R-C1 |
| A2 render → A1 PDF reader | compatible | `compositionRoot`, `readingPath` | F-R1, F-R8 before W6 |
| A2 delivery → A1 upload port | mock only | `a2polling`, `a2.compat` | W2, P-8 |
| A2 lock and ledger ← A1 PC actions | **missing** | §5.5 | W3 |
| A8 calibration → A2 `fitCalibration` | nothing to calibrate before E3e | none | E3e |
| A11 native `.rm` → A1 pipeline | outside the first version (R1) | merges cleanly; its tests pass | none |

## 8. Critical path to the first working physical application

Ordered by what blocks the most. Each item states who acts and what is still missing.

1. **Owner: recognition evidence (I9-R2, Critical).** Authorize E3e: one read-only native download of
   the synthetic E2 test notebook (I9 decision 1, with Agent 6's OD-S8-1/-2). Agent 1 and Agent 8
   then measure through route H and Agent 2's reading path (I9 decision 7), and the owner sets the
   accuracy gate (I9 decision 3). Nothing else matters if the pages cannot be read.
2. **Owner, then Agent 1: contracts, comments only (§4.1).** Decide CC-1b, then apply CC-1, CC-2
   and CC-1b in one pull request, merged first.
3. **Agent 2: fixes with acceptance tests ready.**
   - I9-R1, stroke order (`a2strokeorder`);
   - OD-R1, token retention (`a2ledgerRetention`; after owner approval);
   - I9-P1, single scale factor;
   - R-C1;
   - I8-F2.

   Agent 9 re-baselines after OD-R1.
4. **Agent 1, W1:** the production store (CC-2, single-instance guard for D10), keyed identity and
   page count (D8), the Ollama provider with `num_ctx` 4096 (D6), and a composition root that mirrors
   `compositionRoot.test.ts` and passes its cases.
5. **Agent 2 W3 and Agent 1 PC actions:**
   - D4 confirmation and D5 suspension;
   - `unlock`, `lock`, `confirm` and `status` (§5.5);
   - acceptance by Agent 6 (S8-D4/D5) and Agent 5 (`[D5]`).
6. **Agent 1, W2:** the upload port with reconciliation (D9) and evidence on duplicates (P-8).
7. **Agent 2 and Agent 10:** F-R1 glyphs and F-R8, before physical delivery (R2).
8. **Owner: authorize the W6 physical run** (B3 upload). Agent 5 re-runs the combined tree and these
   suites first.

## 9. Cutoff S: the commits after R, reported separately

Heads fetched 2026-12-15 22:56 UTC. Sections 1 to 8 stay as they were at cutoff R; this section
gives what changed.

| Branch | R | S | What changed |
|---|---|---|---|
| main | `ed69d20` | unchanged | |
| A1 | `8cc92cc` | `507b6ed` | E3e prepared, not run: a native `.rmdoc` reader (pen order from the CRDT sequence), placement on the PDF page with one scale factor (D1), a validation script. The gate stays closed. Two static-safety pins changed "pending security review". |
| A2 | `a7070af` | `f6cd879` | **D5 implemented** (§9.2) |
| A3 | `c6ecef8` | `9e1af94` | isolated solving in threads (P1); `CONTRACT_PROPOSALS.md` §10 (§9.4) |
| A4 | `19f7942` | unchanged | |
| A5 | `84723ee` | `fcc4776` | the cutoff R checkpoint |
| A6 | `226cd8a` | `0a4710a` | S9: D4 and D5 acceptance kit behind an adapter; review of Agent 8's P-2 fix; owner Windows procedures |
| A7 | `107e515` | `8517e2b` | runtime report and Windows acceptance procedure (benchmarks only) |
| A8 | `155cff1` | `1e34bef` | maths meaning-change classifier; a reference recognition adapter with routing and a bounded helper runner (benchmarks only) |
| A9 | `50322fa` | `4897681` | R9.6: retention analysis, D4 and D5 tests, a production-order driver with root requirements, large-store start-up; then a verification of TR-1..TR-3 and token accounting exact under either policy (§9.3) |
| A10 | `0da8b2f` | `41eefc5` | production-interface prototypes, including the D4 and D5 PC pages |
| A11 | `362d745` | `550ba5f` | native checkpoint 3 (research; outside the first version, R1) |

### 9.1 Combined results at S

- **Combined tree:** `main` plus all 11 heads, merged without conflicts.
- **Full suite** (Node 24, one file at a time, with Agent 5's compatibility suites pointed at the
  tree): 5,530 tests, 5,261 pass, 124 fail, 53 skipped, 92 todo, in 676 s.
  - **No integration failure.** The 124 are the 117 that need Windows, unchanged, and 7 new ones of
    the same kind: Agent 1's `rmdoc-download` capture tests ("Storage refused: root is not a drive
    path"). They fail identically on Agent 1's branch alone on Linux.
  - Todos that now pass (their owners can promote them): Agent 6's S8-D5 ×3, and Agent 9's R9-D5a
    (×3), R9-D5b and R9-D5d. R9-D5c still fails until Agent 9's harness lifts with
    `pcLiftSuspension` (§9.2).
- **Intermediate tree** (22:40 heads, without A1 `507b6ed`, A2 `f6cd879`, A8 `1e34bef` and Agent 9's
  last two commits): 5,401 tests, 5,039 pass, 117 fail, 156 skipped, 89 todo. No failure is new.
  The 9 endurance failures of R are gone, because Agent 9 re-baselined the bound: at most 4 keys
  other than tokens, plus exact token accounting.
- **Agent 5 suites,** with this checkpoint's tests: 400 tests, 384 pass, 0 fail, 10 skipped, 6 todo.
  `[D5]` moved from todo to pass. Five of the six todos still fail at `f6cd879`, as expected; the
  sixth is the generated-response placeholder, which has no body.

### 9.2 D5 is implemented (A2 `f6cd879`)

**The seam test passes.** `a2activation` `[D5]` is now a plain test:
- a LOCK AI read at 0.6 suspends answering on the polling path (lock source `unresolved`);
- the owner's lift (`pcLiftSuspension` with an owner action) returns `lifted`;
- the commands written meanwhile are baselined, not answered;
- a new ANSWER is answered once.

It fails at `a7070af`. `[D5 control]` shows that a confident LOCK AI is an ordinary lock
(`handwriting`), which the plain unlock lifts.

**What the composition root has to do** (Agent 2's API; advisory for Agent 1):
1. **Claim the owner-action issuer once, at start-up, in the bridge process.**
   - `claimOwnerActionIssuer()` throws on a second claim.
   - An owner action is recognized by object identity, so it cannot cross a process boundary.
   - D4 confirmations and D5 lifts can therefore only happen inside the bridge process. §5.3 item 1
     is now enforced by design, and the owner's console (typed confirmation) has to run there.
2. **Check the result of `pcUnlock()`.** It now returns `unlocked`, `already-unlocked` or
   `refused-suspended`. On `refused-suspended`, tell the owner and offer the lift. A caller that
   ignores the result believes it unlocked. The reference root's `start()` now asserts it.
3. **After `lifted`, baseline every watched notebook,** as after an unlock (Agent 2's harness does
   the same).
4. **Show the notice once.** The engine reports `lock-unresolved` once, with page and reason. Agent
   10's `suspended.html` matches D5, including "a handwritten UNLOCK AI does not lift it".

**Who accepts D5.**
- Agent 2: `suspension` and `suspensionFlow`.
- Agent 6: S8-D5 now passes; the S9 kit.
- Agent 9: `decisions6` R9-D5a, b and d pass. R9-D5c needs Agent 9's harness to lift with
  `pcLiftSuspension` instead of `pcUnlock` (by design).
- Agent 5 keeps only the polling-path seam (`[D5]`). R-T1 is closed.

**D4 is not implemented.** The owner-action kinds `confirm-answer` and `reject-answer` exist; the
held-request API does not. Every S9-D5 requirement of Agent 6's kit also uses a D4 confirmation, so
an adapter over Agent 2's code would only report "not implemented" today. Agent 5 writes that adapter
(`tests/fixtures/agent5/`) when the D4 API lands.

### 9.3 OD-R1, token retention: verified independently by Agent 9

**What Agent 9 found and then verified.**
- A9 `0fa2b75` showed that two maintenance pruning rules let a stale owner decision, paused in
  another process, regress a delivered entry to `composed`. The rules were "moved past" (Agent 5's
  I8 §9.2 example) and "every token of a terminal entry".
- A9 `0a8ace9` and `4897681` then verified TR-1..TR-3 on a scratch ledger:
  - the re-check (TR-2) makes both rules harmless;
  - the endurance outcomes are identical under both policies, with 0 tokens left;
  - `list()` takes 2.3 ms instead of 198 ms at 36,500 delivered answers;
  - Agent 9's tests are now exact under either policy, so Agent 2 can land OD-R1 without breaking
    them.

**Agent 5's runs agree.** These are scratch copies of Agent 2's `ledger.ts`, which is the same at
`a7070af` and `f6cd879`. The scenarios are Agent 9's `retention6`.

| Ledger | Stale owner decision, under either pruning rule | Restored delivered record | Agent 2's unit tests |
|---|---|---|---|
| tokens retained (Agent 2 today) | regresses: delivered → composed (Agent 9's control) | uploaded once | activation and AI: 334/334 |
| TR-2 only | loses (6 tokens pruned) | uploaded once, then `needs-owner` | activation and AI: 334/334 |
| TR-1 + TR-2 + TR-3 | loses | uploaded once | activation and AI: 334/334 (cutoff R) |
| "moved past" after every write, plus TR-2 | not run | not run | activation: **2 of 152 fail** (the token test and restore resistance) |

**Conclusions.**
- TR-2 is necessary and makes pruning harmless against stale writers.
- Deleting the tokens of an open entry still lets a restored record of that entry replay forward
  (Agent 2's restore-resistance test). That is why OD-R1 retires the tokens of terminal entries only.
- The I8 §9.2 example rule is withdrawn.
- With Agent 9's tests at S and the patch, `retention6` and `growth6` pass 6 of 6. At 2,000
  delivered answers, 15 `activation` keys remain (10 of them tokens of open entries), against 8,015
  with tokens retained.
- OD-R1 still needs the owner's decision and Agent 6's review of the restore trade-off.

### 9.4 Agent 3's isolated solving (P1, `CONTRACT_PROPOSALS.md` §10) through the reference root

New `compositionRoot` cases. They run only where A3 `9e1af94` is present. They start threads
through Agent 3's test-only thread entry, as §10's proposed host module would.

| Case | Result at S |
|---|---|
| The same question, threaded and in-process: the delivered documents are identical; `close()` leaves no thread | pass |
| Shutdown during a 2 s calculation: the call settles 1 ms after the abort; the request is `abandoned` (`cancelled`); nothing is delivered or answered later; the next command is answered by a new thread | pass |
| Control, in-process (today's wiring): shutdown requested at 100 ms; its handler could not run before the look ended, at about 2,030 ms; the request was composed | pass (documents the stall) |

**What it means.**
- In-process, the engine blocks the event loop for up to its 2 s limit. No timer, signal handler or
  shutdown can run meanwhile, and the request completes.
- The stall is bounded by that limit. So the in-process wiring is acceptable for the first version,
  and isolation is an improvement, not a blocker.
- Measured here: the first thread is ready after 190–250 ms, so the root calls `warm()` at start-up.
  Agent 3 measured about +53 MB RSS per thread.

**Recommendation: decision OD-T1** (DECISION-REGISTER §8.3).
- Allow one host module in Agent 1's area (`src/cli/solverThreads.ts`) to import
  `node:worker_threads`, listed in Agent 1's `ALLOWED_IMPORTS`, after Agent 6's review.
- The root passes `createIsolatedSolvers({ spawn }).solvers` to `createChatbot`, calls `warm()` at
  start-up and `close()` at shutdown.
- Until then the root uses `createScienceSolvers({ timeLimitMs: 2000 })` (§5.3 item 6).

The cases use "Differentiate …" for the slow calculation: a question that says "graph" never reaches
the engine (§9.5).

### 9.5 R9-X01: the fix needs a guard

**The defect.** R9-X01 is Agent 9's finding (Medium; owner Agent 2) and is still open at `f6cd879`.
Re-confirmed through the reference root:
- "Graph y = x^2 - 4", "Sketch y = x^2 - 4" and "Sketch the graph of y = 2x + 1" get "the question
  refers to a diagram that could not be found";
- Agent 3 verifies all three;
- "Plot y = x^2 - 4" works.

**The guard.**
- Agent 3 alone reads "Use the graph above to find x when y = 3" as "analyse y = 3" and marks it
  verified. Today Agent 2's rule catches it.
- `compositionRoot` `[root, R9-X01 guard]` requires a clarification for that question.
- With "graph" and "sketch" removed from Agent 2's rule (a too-broad fix), the guard fails: the
  engine's unrelated answer is composed (checked in scratch).
- Agent 9's recommended correction, where a determiner or a position makes a reference, keeps it
  passing.

### 9.6 Composition-root plan: changes since R (advisory for Agent 1)

- **§5.3 adds Agent 9's root requirements** (`R96-RELIABILITY.md` §10):
  - RR-1: keep a reported change pending until it is handled;
  - RR-2: tell the owner when the watcher stops;
  - RR-3: `recover()` before `deliverPending()` and before the first poll;
  - RR-4: no overlapping ticks.

  The reference root does not duplicate Agent 9's driver tests.
- **§5.5 PC actions,** all in the bridge process, which claims the issuer at start-up:

  | Action | What it does |
  |---|---|
  | `unlock` | `pcUnlock()`; on `refused-suspended`, offer `lift` |
  | `lift` (D5, new) | an owner action `lift-suspension`, `pcLiftSuspension`, then baseline every notebook |
  | `lock` | `pcLock()` |
  | `confirm`, `reject` (D4) | when Agent 2 lands D4; the owner-action kinds exist |
  | `status` | as at R |

- **§5.3 item 6, solvers:** in-process now; isolated after OD-T1 (§9.4).
- **Native strokes:** Agent 1's native reader feeds only the E3e validation, not the production
  pipeline.

### 9.7 Other commits

- **A1 `507b6ed`:**
  - E3e has a concrete closed-gate procedure (`docs/E3E-PROCEDURE.md`: at most 4 requests, the
    owner's approval given separately).
  - Agent 6 should review the two changed static-safety pins before the owner decides I9 decision 1.
  - Its placement uses one scale factor, as D1 requires.
- **A8 `1e34bef`** (Agent 8's findings, owner Agent 2):
  - Agent 2's `classifyRegions` lists 3 of 4 regions out of drawing order (I9-R1, still open at
    `f6cd879`);
  - it classes 2 of 3 plain synthetic sentences as maths, which a Windows-ink-only setup leaves
    unread.
- **A10 `41eefc5`:** the D4 (`confirm.html`) and D5 (`suspended.html`) PC pages are consistent with
  the decisions.
- **A7 `8517e2b` and A11 `550ba5f`:** outside the integration path (benchmarks, research).

### 9.8 Critical path at S (changes to §8)

1. **E3e:** prepared by Agent 1 (`507b6ed`). It needs the owner's approval, with Agent 6's review of
   the two pins.
2. Unchanged.
3. **Agent 2:**
   - D5 is done;
   - still open: I9-R1, OD-R1 (after approval; Agent 9's tests are ready), I9-P1, R-C1, I8-F2 and
     R9-X01 (with the §9.5 guard);
   - D4 next.
4. Unchanged. OD-T1 is optional for the first version.
5. **D4** (Agent 2), and the PC actions including `lift` (Agent 1, §9.6).
6. to 8. Unchanged.

## 10. Cutoff T: the commits after S, reported separately

Heads fetched 2026-12-15 23:11 UTC. Sections 1 to 9 stay as they were; this section gives what
changed.

| Branch | S | T | What changed |
|---|---|---|---|
| main | `ed69d20` | unchanged | |
| A1 | `507b6ed` | unchanged | |
| A2 | `f6cd879` | unchanged | |
| A3 | `9e1af94` | `23a125d` | P2: second to fourth derivatives, each step checked. The only interface change is an exported `CLAIM_LINE`. |
| A4 | `19f7942` | `4b26809` | opt-in production store layout (not enabled); stale deck handle fixed; `HANDOFF_K1_STORAGE.md` §7 for Agents 1, 5 and 6 (§10.4) |
| A5 | `fcc4776` | `ee8d354` | the cutoff S checkpoint |
| A6 | `0a4710a` | `6a06900` | S9 checkpoint 3: route H helper-process kit, review of Agent 7's worker (S9-WK1), exam propagation through study (§10.5) |
| A7 | `8517e2b` | `ddf7768` | independent check of Agent 3's isolation; a **resource governor and governed ports** for Agent 1's root (`benchmarks/agent7/runtime`; §10.3) |
| A8 | `1e34bef` | `9dd9ba4` | R8.7 acceptance procedure: writers and claims, corrected gate-2 minimums (§10.7) |
| A9 | `4897681` | unchanged | |
| A10 | `41eefc5` | `7e6a963` | a **functional PC companion** with an adapter over Agent 2's real lock, ledger and delivery (§10.2) |
| A11 | `550ba5f` | `c71c472` | native page safety, decompression and order checks; a relay to Agent 1 (§10.6) |

### 10.1 Combined results at T

- **Combined tree:** the S tree plus `ee8d354` and the seven new heads, merged without conflicts.
- **Full suite** (Node 24, one file at a time, Agent 5's compatibility suites pointed at the tree):
  5,671 tests, 5,386 pass, 124 fail, 0 cancelled, 55 skipped, 106 todo, in 703 s.
  - Compared leaf by leaf with S: **the same 124 failures** (the Windows-only set), none new and
    none fixed. The passing todos are unchanged (9).
- **Changed components and their neighbours** (same tree):

  | Suites | Tests | Result |
  |---|---|---|
  | Agent 3 (`tests/unit/subjects`, `tests/integration/subjects`) | 1,162 | all pass |
  | Agent 4 (`tests/unit/study`, `tests/integration/study`) | 729 | all pass |
  | boundary, production-safety and contract checks | 32 | all pass |
  | Agent 6 (`tests/security/agent6`) | 567 | 492 pass, 0 fail, 9 skipped, 66 todo |
  | Agent 11 (`tests/research/agent11`) | 328 | 326 pass, 2 skipped |
  | Agent 7 (`benchmarks/agent7/test`) | 106 | all pass |
  | Agent 8 (`benchmarks/agent8/test`) | 274 | all pass |
  | Agent 10 (`prototypes/agent10/tests`, with `AGENT10_TREE` set to the tree) | 67 | all pass |

- **Agent 5 suites,** with this checkpoint's tests: 408 tests, 387 pass, 0 fail, 10 skipped, 11 todo.
  The five new todos are T-A10-1..3, T-G1 and T-G2.
  On Agent 5's branch alone (Node 22 and 24): 339 tests, 224 pass, 0 fail, 113 skipped, 2 todo.
- **Every agent's own suite passes. The integration failures below appear only where two agents'
  code meets:** Agent 10's companion over Agent 2's D5, and Agent 7's governed ports around Agent 2's
  delivery. Both are found through the reference root.

### 10.2 Agent 10's PC companion over Agent 2's D5: three new integration failures

**The seam.**
- Agent 10's adapter over Agent 2's real objects declares D5 `unavailable`, and its tests never
  reach a suspension.
- Agent 2 implements the suspension as a lock source (`locked: true, source: 'unresolved'`). Agent
  10's model assumed a separate state ("the lock is off, but answering is suspended").
- The reference root composes the companion as Agent 1 would: Agent 10's own adapter, plus D5 from
  the bridge's PC actions (§10.8).

| Case (`compositionRoot`) | Result at T |
|---|---|
| The owner lifts a suspension in the companion. `pc-unlock-authorized` gives `lifted`; nothing written meanwhile is answered; a new ANSWER is answered and delivered once | **pass** |
| **T-A10-1:** the companion renders the suspension and offers only the owner's lift | **fails:** `snapshot()` throws `no wording for LockSource 'unresolved'`. The lock card's action is the plain PC unlock, which Agent 2 refuses (`refused-suspended`, shown as "not applied"). |
| **T-A10-3:** after a restart the suspension is still shown, with no detail the bridge no longer has | **fails:** "A LOCK AI on page null undefined (seen at null)". Agent 2 keeps only the suspension across a restart. |
| **T-A10-2 (latent):** every note the flow reports has a companion view | **fails** for `lock-unresolved` (no wording) and `lock-applied` (the wording needs a page and time that Agent 2's note does not carry). A probe also finds the unlock result `refused-suspended`. Notes are not on Agent 10's port yet. |

**The minimal fix belongs to Agent 10.** Checked in scratch: six lines of `interface/states.mjs`
make the three todos pass.
- `lockView`: a source `unresolved` shows "suspended (see below)", with no plain unlock.
- `d5View`: missing details are left out instead of printed.
- `noteView`: `lock-unresolved` reuses the D5 view; other notes use the existing optional clauses.

The adapter should then offer D5 (§10.8). No contract changes: `LockSource` and `EffectiveLock` are
Agent 2's module types, and the port is Agent 10's own interface requirement.

### 10.3 Agent 7's resource governor through Agent 2's real flow

**What D11 requires.** D11 (approved) makes PIR-1 and PIR-2 mandatory before intensive Windows
recognition or model execution. Agent 7's governor is the first component that enforces them:
- a 300 MB floor;
- 30 s of observed stability;
- measured paging, or the owner's recorded acknowledgement;
- one stage at a time;
- no automatic retry;
- confirmed release.

**How the reference root composes it.** It creates one governor and wraps the ports it already
passes: the reading source, Agent 3's isolated solvers, the renderer and the device. The model
stage is not exercised: the model is a stub, and Agent 7's own tests cover `governLlm`.

| Case (`compositionRoot`) | Result at T |
|---|---|
| The governed root delivers the same document as the ungoverned one. Stages: recognition ×2, reasoning (solver threads released), render, delivery, all admitted. No thread is left resident. | **pass** |
| Below the 300 MB floor the governor returns to observing; both page reads are refused and nothing is answered. After 30 s of stability the command is answered and delivered exactly once. | **pass** |
| **T-G1:** a render refused at a restart, inside the new governor's 30 s window, while RR-3 runs pending deliveries first | **fails:** Agent 2 finishes the delivery as `failed`, which is terminal (`delivery.ts:474`). The composed answer is never delivered. |
| **T-G2:** an upload refused at a restart | **fails:** recorded as ambiguous (`needs-reconciliation`), also once the governor is ready. It is never delivered, although nothing was sent. |

**Minimal fixes.** Checked in scratch: both todos pass, and Agent 2's AI unit tests with Agent 7's
governor tests still pass (199 of 199).
- **Agent 7:** a refusal is thrown before the port is called, so `governDelivery` and
  `governRender` mark it with Agent 2's existing marker `uploadOutcome: 'not-sent'`
  (`UPLOAD_NOT_SENT`). A `ResourceStop` during an upload stays unmarked, because it is ambiguous.
- **Agent 2:** in `bytesFor`, a render error marked not-sent is "not now". The coordinator drops the
  attempt token, as its cancellation path does, keeps the entry `composed` and reports `retry-later`.
  This applies to both render calls, lines 395 and 404.
- **Agent 1, start-up order:** start the governor first, then `recover()`, which needs no
  resources. Run `deliverPending()`, the baselines and the first poll once the governor is ready, 30
  s after start. With the two fixes an earlier pass is harmless; without them it loses answers.

**Placement.**
- The governor lives under `benchmarks/agent7/`. Production use needs a home in `src/` and an owner
  (OD-T2, DECISION-REGISTER §8.4).
- No shared contract changes: the marker is a constant Agent 2 already exports.

### 10.4 Agent 4's opt-in production store layout

- **The integrator's binding is exact.** `storeLayout: { kind: 'production', create }` takes
  `create(ns, key, value): Promise<boolean>`. That is `PrivateStore.putIfAbsent`, the CC-2
  create-if-absent, so the root binds `create: (ns, k, v) => store.putIfAbsent(ns, k, v)`.
- **Memory off holds in both layouts.** A probe shows nothing stored in any namespace.
  - Agent 5's `authorization` test 10 asserts that every namespace is empty, not a key prefix. So it
    cannot pass vacuously in the production layout, as Agent 4 warns raw-prefix checks would.
- **Agent 4's own R-K1 status was not re-verified here.** Enabling the layout waits for:
  - OD-2;
  - R-K1-8: two real processes on Windows, with Agent 6's W1–W10;
  - a migration decision: the production layout does not read records in the plain layout.

### 10.5 Agent 6, S9 checkpoint 3

- **Route H kit:** H1–H6 are for Agent 1's future `HelperTransport` (W1–W13). Agent 1 is relayed
  through the owner, as Agent 11 did.
- **S9-WK1 applies to OD-T1 too.** Agent 3's thread returns `e.message.slice(0, 200)` across the
  thread boundary (`isolation.ts:123`).
  - In-process the caller sees the same text, so exposure does not grow.
  - Agent 6's OD-T1 review should still decide whether fixed error codes are required there.
- **Exam propagation:**
  - E1–E4 pass on Agent 2's pipeline;
  - S9-X1 (Agent 4's tutor authorization does not fail closed) is still open at `4b26809`;
  - Agent 6's requirements before Agent 4's study service is wired in are adopted in §10.8.
  - The reference root uses Agent 4 only for practice papers, behind Agent 2's engine gate, which is
    consistent with them.

### 10.6 Agent 11's relay to Agent 1: conditions on native ink

**What Agent 11 found in Agent 1's `507b6ed`:**
- **O-N2:** a case-variant second page file silently replaces a page's ink. Overlapping entries,
  local and central name mismatches, and symlink entries are accepted.
- **O-N1:** a listed page without a page file reads as "no ink".

**What this means for E3e.**
- These findings do not block the read-only E3e run, because that code is on no activation path.
- They must be fixed before native ink feeds recognition or activation. This is Agent 11's proposal;
  Agent 6 reviews.
- The relay is Agent 11's, through the owner.

### 10.7 Other commits

- **A8 `9dd9ba4`:** two gate-2 minimums could never pass, and now can.
  - Real-handwriting acceptance needs 75 LOCK AI samples (A7) and 150 crossed-out words (A10).
  - Synthetic results stay SIMULATED, and a claim is either the owner's own handwriting or
    cross-writer.
  - This is owner effort on the critical path (§10.9).
- **A7 `3609e38`:** Agent 7 checked Agent 3's isolation independently. It agrees with §9.4.
- **A3 `23a125d`:** the reference root's slow calculation still takes about 2 s.

### 10.8 Composition-root plan: changes since S (advisory for Agent 1)

**Start-up:**
1. Start the governor.
2. Recover the ledger.
3. Wait until the governor is ready.
4. Deliver pending responses (RR-3).
5. Unlock and baseline.
6. First poll.

**Ports.**
- One governor.
- Wrap the reading source, the solvers (isolated, after OD-T1), the model (`governLlm`: keep-alive 0,
  `num_ctx` 4096), the renderer and the device.
- The delivery wrapper keeps the identity of `guarantees`, as Agent 7's does.

**PC actions and the companion port.** All run in the bridge process; the companion only calls them.

| Port method | Bridge action |
|---|---|
| `pcUnlock()` | `lock.pcUnlock()`. On `unlocked`, baseline every notebook. It returns `refused-suspended` while suspended. |
| `pcLiftSuspension()` | an owner action `lift-suspension` from the issuer, then `lock.pcLiftSuspension(action)`. On `lifted`, baseline every notebook. |
| `suspension()` | `isSuspended(await lock.read())`. The details come from the engine's `lock-unresolved` note while the process runs (page = `pageIndex` + 1; seen at; why), otherwise none. |

**Study.**
- Agent 6's §5 requirements before Agent 4's service is wired in:
  - the lock read before each model call and each release;
  - no study model call under a lock or an exam lock;
  - every study upload through Agent 2's delivery gate;
  - exports write nothing by default.
- Bind `create` to `putIfAbsent` when OD-2 enables the production layout.

### 10.9 Critical path at T (changes to §9.8)

1. **E3e:** unchanged. The owner's approval follows Agent 6's review of the pins. O-N1 and O-N2
   are fixed before native ink feeds activation (§10.6).
   - The accuracy gate (I9 decision 3) needs real-handwriting sessions by the owner of at least the
     R8.7 minimums (§10.7). Synthetic results are SIMULATED.
2. Unchanged.
3. **Agent 2:** D4 next; T-G1 together with Agent 7; the rest is unchanged.
4. Unchanged. OD-T1 is optional.
   - **New after item 4: resources (D11).** Before any intensive Windows recognition or model run
     (the measurement after E3e, W3, W4 and W6):
     - T-G1 and T-G2 are fixed;
     - the governor is placed (OD-T2);
     - the root follows the start-up order of §10.8;
     - Agent 7 verifies on Windows.
5. **D4 and the PC actions, including `lift`** (Agent 1). Agent 10 fixes T-A10-1 and T-A10-3
   before the companion is the owner's surface for D5; until then a CLI `lift` is enough.
6. to 8. Unchanged.

## 11. Cutoff U: the commits after T, reported separately

Heads fetched 2026-12-15 23:43 UTC. Sections 1 to 10 stay as they were; this section gives what
changed.

| Branch | T | U | What changed |
|---|---|---|---|
| main | `ed69d20` | unchanged | |
| A1 | `507b6ed` | unchanged | |
| A2 | `f6cd879` | unchanged | |
| A3 | `23a125d` | `14dceaa` | P2: eight fixes to how the student's working is read and checked (values under an unreadable question, given values on one line, sequences, energy and force checks) |
| A4 | `4b26809` | `c1059a2` | exam state fails closed (S9-X1); a practice paper with no questions is refused with `NEEDS_CLARIFICATION` (R-C1); a full response is never empty (R9-S01) (§11.6) |
| A5 | `ee8d354` | `8561a43` | the cutoff T checkpoint |
| A6 | `6a06900` | `917e1fd` | S9 checkpoint 4: D5 verified, a review of OD-R1 (§11.5), gate register. The E3e authorization review of Agent 1's `507b6ed` (§11.4) |
| A7 | `ddf7768` | `418c42d` | a governed bridge over the real modules, endurance, Windows acceptance adapters, and an integration report with findings for Agent 5 (§11.2, §11.3) |
| A8 | `9dd9ba4` | `a2d1363` | R8.7 handoffs, an 8 GB recognition plan, and Agent 8's part of R-D1 corrected (§11.6) |
| A9 | `4897681` | `53cd381` | D5 verified and its acceptance tests promoted; Agent 4's fixes verified; endurance at `f6cd879`: 22 tests, 14 pass, 0 fail, 8 skipped |
| A10 | `7e6a963` | `c4cbc50` | the companion bound to Agent 2's D5, which fixes T-A10-1 and T-A10-3; a delivery render wrapper; patch proposals for Agent 2, R-C1 included |
| A11 | `c71c472` | `17570f8` | a native memory budget (2 million points per page and per document); Agent 6's S9 items relayed to Agent 1 |

### 11.1 Combined results at U

- **Combined tree:** the T tree plus `8561a43` and the eight moved heads, merged without conflicts.
- **Full suite** (Node 24, one file at a time, Agent 5's compatibility suites pointed at the tree):
  5,773 tests, 5,495 pass, 124 fail, 0 cancelled, 55 skipped, 99 todo, in 660 s.
  - Compared leaf by leaf with T: **the same 124 failures** (the Windows-only set), none new and
    none fixed.
  - **Todos that now pass:**
    - T-A10-1 and T-A10-3, fixed by Agent 10;
    - Agent 6's S9-P2a, S9-P2b and S9-P2c, fixed by Agent 8 (`ca49888`);
    - Agent 6's S9-X1, fixed by Agent 4 (`5bbe1e6`).
  - **The D5 todos of Agents 6 and 9 are now ordinary tests, and they pass.**
- **Outside `tests/`, same tree:**
  - Agent 7's benchmarks, with `AGENT7_TREE` (its integration tests then run), 136 tests: all pass;
  - Agent 8's benchmarks, 277 tests: all pass;
  - Agent 10's prototype tests, with `AGENT10_TREE`, 85 tests: all pass.
- **Agent 5 suites,** with this checkpoint's tests: 410 tests, 390 pass, 0 fail, 10 skipped, 10 todo.
  - New: `[root, I-1]` (passes) and `[root, governed, T-G1]` for a later delivery pass (todo).
  - T-A10-1 and T-A10-3 are now ordinary tests and pass.
  - The reference root alone: 18 tests, 13 pass, 5 todo (R-C1, T-A10-2, two T-G1 cases, T-G2).
  - On Agent 5's branch alone (Node 22 and 24): 339 tests, 224 pass, 0 fail, 113 skipped, 2 todo.
    Every reference-root group skips with its reason.
- **New this checkpoint:** the integration failures are still only where two agents' code meets.
  - T-A10-1 and T-A10-3 are fixed (Agent 10 `4ba9621`) and are now regression tests.
  - T-A10-2 remains, narrowed to `lock-applied`.
  - T-G1 and T-G2 remain, and T-G1 is wider than a restart (§11.2).

### 11.2 A refused render deletes the composed answer, inside a poll too

**What happens.** Agent 2 finishes an entry whose render threw as `failed` (`delivery.ts:474`).
`finish()` also removes the stored response (`delivery.ts:379-381`), so the answer is deleted and no
owner action can bring it back. A governor refusal is such a throw.

**Where it happens.** Not only at a restart (§10.3):
- **Agent 7's C-6** ("the answer is kept but nothing renders until `recover()` confirms the
  release") passes vacuously. A probe in the scratch tree shows:
  - the poll's delivery report is `failed`, with 0 attempts;
  - `deliverPending` after `recover()` returns `[]`, with 0 uploads;
  - the assertion `every(s => s === 'delivered') && uploads <= 1` holds for an empty list.
- **C-1** ("Agent 2 keeps the engine result") and **C-3b** refuse the render at the same point.
- **New reference-root case:** `[root, governed, T-G1]`, a render refused in a later delivery pass.
  At `f6cd879` with `418c42d` it reports `failed` and 0 uploads.

**The minimal fix is unchanged from §10.3** (Agent 7 marks a refusal `not-sent`; Agent 2 treats a
marked render error as "not now"). Checked in scratch on the U tree:

| Check | Without the fix | With the fix |
|---|---|---|
| Agent 7's C-6 tightened to `retry-later`, then `delivered`, 1 upload | fails: `failed` | passes |
| Agent 7's benchmarks (with `AGENT7_TREE`) | 136 pass | 136 pass |
| Agent 2's AI tests and Agent 6's delivery and activation suites | 361 pass | 361 pass |
| Agent 5's three governed todos (two T-G1, one T-G2) | fail | pass |

**Two points for Agent 2's decision:**
- A refused upload marked `not-sent` counts as an attempt (`maxAttempts` 3, then `failed`). With the
  start-up order of §10.8 the render is refused first, which costs no attempt. So this needs three
  refusals that fall between a render and its upload.
- **The owner's no-retry rule.** A refused stage never ran. Delivering the kept answer once the
  governor admits it again is how Agent 7 applies the rule; after a halt, that needs the owner's
  resume. If the owner reads the rule to cover deferred delivery too, the entry should go to
  `needs-owner`. Either way it must not be `failed`.

### 11.3 Agent 7's findings for Agent 5 (`RT-INTEGRATION.md` §6)

| # | Finding | What Agent 5 did | Status |
|---|---|---|---|
| I-1 | Without a recognition cache, Agent 2's flow reads every page on every poll | The reference root now passes `createRecognitionCache()` by default. A new test counts the pages read per poll (two pages, three polls). Without the cache: `[0,1]`, `[0,1]`, `[0,1]`. With it: `[0,1]`, `[0]`, `[]`. Every root test passes with the cache on. | done |
| I-2 | A worker's heap limit is ignored under `--max-old-space-size` | Confirmed on Node 22 and 24 (§11.3.1) and added to the plan (§11.7) | done |
| I-6 | Agent 5's handoff cited thresholds Agent 7 retired at P7.3 | `AGENT1-COORDINATION-HANDOFF.md` §7.1 and §8.2 corrected. Agent 1's `E2-PROCEDURE.md` keeps 1,000 MB and 500 MB at `507b6ed`; being stricter, it applies to its sessions. | done |

#### 11.3.1 Heap limits of solver threads

Probes in the scratch area, with a worker that allocates until it is ended (capped at 700 MB):

| Node | Heap flag | Requested | Allocated before the end | `heap_size_limit` |
|---|---|---|---|---|
| 22 and 24 | `--max-old-space-size` (command line or `NODE_OPTIONS`) | 64 MB | 700 MB, the probe's cap: **not enforced** | the flag's value plus young space |
| 22 | none | 64 MB | 56 MB | 112 MB |
| 24 | none | 64 MB | 56 MB | 256 MB |
| 24 | none | 256 MB | 248 MB | 448 MB |

- **This cloud environment sets `NODE_OPTIONS=--max-old-space-size=8192`.** So no cloud run, by any
  agent, exercises a solver thread's heap limit. Agent 3's heap-exhaustion test passes through its
  800 ms time limit, which it allows.
- **U-H1 (new, for Agent 7).** Agent 7's `heapLimitProbe` reports `enforced: false` on Node 24
  without the flag, although the limit holds. V8 adds 160 to 192 MB of young space there (32 MB gives
  224 MB) against a slack of 64 MB. Failing closed is safe, but on a Node 24 laptop
  `startupChecks()` reports a limit that is in force as missing, and W-A4 cannot pass. A probe that
  allocates, or a slack per Node version, would tell the cases apart.

### 11.4 E3e is blocked on S9-NR2 (Agent 6's authorization review)

Agent 6 reviewed Agent 1's `507b6ed` with 23 loopback tests over the real plan, guard, client,
runner and capture. 22 pass. **Verdict: blocked on one fix, S9-NR2 (Medium).**

- **The problem.** Agent 1's native reader keeps every stroke in memory, under limits set per page.
  - A well-formed 2.8 MiB archive takes 712 MB.
  - A 22.7 MiB archive, under the 32 MiB cap, takes 4.5 GB.
  - With a 2 GB heap the process aborts.
  - The capture has no memory check of its own. Check 10 (300 MB floor and stability) fails.
- **Required (Agent 1).** Refuse any archive accepted under the 32 MiB cap, or parse it within 300 MB
  of growth: in the capture and in `scripts/e3e/nativeRecognition.ts`.
  - Agent 6 suggests budgets per archive: at most 50,000 strokes, 3 million points, 64 MiB inflated
    and 32 MiB per entry.
  - Or validate one page at a time, keeping counts only, with a stop below 300 MB.
  - Agent 6's S9-NR2 test must pass, plus Agent 1's own worst-case tests.
- **Every other control passed:** four read-only requests, single use, the allowlist, 14 failure
  modes refused before the store, and no tablet modification.
- **Agent 11's prototype reader** (`17570f8`) now caps parsed points at 2 million per page and per
  document. That does not change Agent 1's capture.
- OD-S8-1 and OD-S8-2 stay the owner's decisions, after the fix is verified.

### 11.5 OD-R1 reviewed by Agent 6: adopt it only with a terminal fact per request

Agent 6's `s9Retention` runs two invariants on Agent 2's real pipeline:

| Variant | RT1: no cleanup re-enables a command | RT2: a restored request is not delivered again |
|---|---|---|
| `f6cd879` as it is (tokens kept) | pass | pass |
| OD-R1 as proposed (TR-1 + TR-2) | pass | **fail: delivered twice** |
| OD-R1 plus one terminal mark per request that refuses later advances | pass | pass |

- **Agent 5 accepts the correction.** OD-R1 kept fewer records than are needed to resist a
  restore. When a request's ledger entry and response bytes are restored together after retirement,
  it is delivered a second time.
- **Required (S9-RT2):**
  - a finished request keeps one compact terminal fact;
  - every later advance refuses for a key so marked;
  - a marked record goes to `needs-owner`.
  
  Agent 6 validated this in scratch: 3 keys per request, against 6 today and 2 under OD-R1 as proposed.
- **The alternative** is that the owner explicitly accepts the residual within S6-D08c.
- **D10, point 3, agreed by Agent 6.** The PC actions run in the bridge process, or hold D10's OS
  lease. A separate CLI process writing the lock record would be a second lock writer.

### 11.6 Study and documentation

- **R-C1 changed shape.** Agent 4 now refuses a paper with no questions (`NEEDS_CLARIFICATION`, field
  `topics`). In the reference root the flow reports `failed`, and the student gets nothing, instead
  of an empty paper.
  - The remaining fix is Agent 2's: turn Agent 4's refusal into the approved clarification.
  - Agent 10's patch proposal (`c4cbc50`) and Agent 9's R9-E01 acceptance test (`31a0fbc`) target
    the same change.
- **S9-X1 is fixed** at Agent 4 `5bbe1e6`: a full solution is released only when the exam state is
  exactly `false`.
- **R-D1:** Agent 8's part is corrected (`30360cb`). Agent 2's part remains:
  - `CONTEXT.md:25`;
  - `RECOGNITION-INTEGRATION.md:92`;
  - `RECOGNITION-HELPER-PROTOCOL.md:56`;
  - the comment at `src/context/analysis.ts:87`.

### 11.7 Composition-root plan: changes since T (advisory for Agent 1)

**Start-up.** A new first step, before the governor starts: Agent 7's `startupChecks()`.
- The process must not set `--max-old-space-size`, on the command line or in `NODE_OPTIONS`.
  Otherwise Agent 3's per-thread heap limit is not in force, and threads must not be relied on to
  contain a solve.
- On Node 24, the check needs U-H1 fixed first.

**Ports:**
- **Recognition (I-1):** pass Agent 2's `createRecognitionCache()` to the answer flow.
- **Solvers (Agent 7 I-4):** `createIsolatedSolvers({ spawn, idleMs: 0 })` on the laptop. A new
  thread costs 160 to 200 ms per question; the default keeps about 23 MB resident.

**Companion port.** Agent 10's adapter now binds D5 itself. This replaces the `suspension()` row of
§10.8:

```ts
createA2Bridge({
  lock, ledger, delivery,
  actions: { pcLock, pcUnlock, pcLiftSuspension },
  lastUnresolved, // () => the engine's latest lock-unresolved note: { pageIndex, why, at } | null
})
```

**Native ink:** S9-NR2's memory bound comes before E3e (§11.4), and O-N1 and O-N2 come before native
ink feeds activation (§10.6).

### 11.8 Critical path at U (changes to §10.9)

1. **E3e is blocked on S9-NR2.** Agent 1 bounds the native reader's memory; Agent 6's test verifies
   it. Then the owner decides OD-S8-1 and OD-S8-2. The rest of item 1 is unchanged.
2. Unchanged.
3. **Agent 2:**
   - D4 next;
   - T-G1, together with Agent 7 (§11.2);
   - R-C1 now needs only the clarification (§11.6);
   - if OD-R1 is adopted, the terminal fact (S9-RT2).
4. Unchanged. For resources (D11), add no heap flag and, on a Node 24 laptop, U-H1.
5. **D4 and the PC actions** (Agent 1). T-A10-1 and T-A10-3 are fixed. The companion can be the
   owner's D5 surface once T-A10-2 is fixed; until then a CLI `lift` is enough.
6. to 8. Unchanged.

### 11.9 After U (2026-12-16 00:09 UTC; reported separately, not reviewed)

Every branch except main and A1 moved after the cutoff. The heads are A2 `cbba702`, A3 `55af081`,
A4 `2540d7c`, A6 `7305c21`, A7 `1423bc8`, A8 `6061c8d`, A9 `10e9e12`, A10 `be3b362` and A11 `0419e1b`.

- **A2 `cbba702` implements D4.** A possible ANSWER is held for the owner's confirmation at the PC.
  Agent 9 verified it (`2034429`). The reference root does not exercise D4 yet; that is the next
  checkpoint.
- **One check only, before the messages were sent.** The U tree plus these heads merges without
  conflicts. Agent 5's suites give 410 tests, 390 pass, 0 fail, 10 skipped, 10 todo, the same as at U.
  T-G1, T-G2, T-A10-2 and R-C1 are still open: neither `delivery.ts`'s render handling nor Agent 7's
  refusal marker changed.
- **Also after U, not reviewed:**
  - Agent 7: an admission rule with a 50 MB bridge reserve and per-engine recognition peaks; fixed
    error codes at its worker boundary (S9-WK1); no automatic retry of a solver thread start.
  - Agent 6, checkpoint 5: governor invariants and its OD-T1 review.
  - Agent 11: stroke, block and page-byte budgets for its reader (S9-NR2b).

## 12. Cutoff V: the commits after U, reported separately

Heads fetched 2026-12-16 00:16 UTC. Sections 1 to 11 stay as they were; this section gives what
changed. Commits after V are in §12.9.

| Branch | U | V | What changed |
|---|---|---|---|
| main | `ed69d20` | unchanged | |
| A1 | `507b6ed` | unchanged | |
| A2 | `f6cd879` | `cbba702` | D4: a possible ANSWER is held for the owner's confirmation at the PC (§12.2) |
| A3 | `14dceaa` | `9c056f5` | P2: five fixes to how a student's answer is read and checked (function notation, ± roots, exact answers, physics answers and rounding, probability answers) |
| A4 | `c1059a2` | `0d08b2a` | bare equations get a curriculum topic; graded exam work is recorded as learning evidence (§12.6) |
| A5 | `8561a43` | `af4a23b` | the cutoff U checkpoint |
| A6 | `917e1fd` | `8632aa3` | S9 checkpoints 5 and 6: governor invariants; OD-T1 reviewed; D4 verified with its own adapter; OD-T1-L; Agent 7's Windows adapters reviewed (§12.4) |
| A7 | `418c42d` | `6a93661` | one admission rule with a 50 MB bridge reserve and per-engine recognition peaks; fixed error codes at the worker boundary (S9-WK1); no retry of a failed thread start (OD-T1-R); solver threads refused when their heap limit is not in force (OD-T1-L, §12.3) |
| A8 | `a2d1363` | `6061c8d` | `close()` and `closed()` on its runner for Agent 7's recognizer process; Agents 6 and 7's confirmations recorded |
| A9 | `53cd381` | `eb052e5` | D4 verified (`2034429`); endurance at `cbba702`: 22 tests, 14 pass, 0 fail, 8 skipped; "no objection" to TR-1..TR-3 withdrawn (§12.5) |
| A10 | `c4cbc50` | `be3b362` | sprint completion report, written before D4 (§12.6) |
| A11 | `17570f8` | `6a7e16b` | budgets for its native reader (S9-NR2b); Agent 6's items relayed to Agent 1 |

### 12.1 Combined results at V

- **Combined tree:** the U tree plus the 00:09 heads, then the six heads that moved by 00:16. Both
  merges were clean.
- **Only the changed components were run** (Node 24, one file at a time). No failure:

| Suite | Tests | Pass | Fail | Skipped | Todo |
|---|---|---|---|---|---|
| Agent 2, AI unit tests | 182 | 182 | 0 | 0 | 0 |
| Agent 3, mathematics unit tests | 501 | 501 | 0 | 0 | 0 |
| Agent 4, study unit tests | 753 | 753 | 0 | 0 | 0 |
| Agent 6, security suites | 615 | 565 | 0 | 8 | 42 |
| Agent 7, benchmarks (with `AGENT7_TREE`) | 141 | 141 | 0 | 0 | 0 |
| Agent 8, benchmarks | 278 | 278 | 0 | 0 | 0 |
| Agent 9, retention, growth and study | 51 | 45 | 0 | 5 | 1 |
| Agent 11, research tests | 334 | 332 | 0 | 2 | 0 |
| Agent 5, all suites (this checkpoint's tests) | 419 | 394 | 0 | 13 | 12 |

- **The reference root alone,** 27 tests:
  - Node 22: 18 pass, 6 todo, 3 skipped;
  - Node 24: 17 pass, 7 todo, 3 skipped. The extra todo is V-A7-1 (§12.3).
  - The 3 skipped tests need commits after V (§12.9).
- **On Agent 5's branch alone** (Node 22 and 24): 339 tests, 224 pass, 0 fail, 113 skipped, 2 todo.
  Every reference-root group skips with its reason.
- **The full suite was not rerun.** No change at V touches the 124 Windows-only failures recorded at
  U.

### 12.2 D4 through the reference root

The root now models Agent 1's exports (`507b6ed`, `snapshotStore.ts`): every export has a new
snapshot reference. The PC actions gain `holds`, `confirm` and `decline`. `confirm` is Agent 2's R5:
the owner's confirmation, then at once, as one job, a pass over the confirmed version and a delivery
pass.

| Test | At V |
|---|---|
| `[root, D4]` A possible ANSWER (read at 0.6) under a question read at 0.97 is held. Nothing runs: no model call, no response, no upload. The PC lists the question line with its own confidence. The owner confirms. The answer is composed (x = 4) with the notice "read with low confidence (0.6)" and the warning `answer-command-confirmed-by-owner`, then delivered once. A second confirmation is `refused-duplicate`; a later poll answers nothing. | passes |
| `[root, D4]` The owner declines: the command is never answered and the list is empty. | passes |
| `[root, D4, R5]` A confirmation left to the next poll is void (`confirmation-void`, `changed`), because the next export has a new snapshot reference. Confirmed again with R5, it is answered once. | passes |
| `[root, PC companion, D4 notes]` Every D4 note has a companion view. | todo: V-A10-1 at `be3b362`; fixed after V (§12.9) |

**For Agent 1 (D4-R5, as Agent 6 also found):** with these exports the PC confirmation must be one
serialized job in the bridge process (confirm, pass over the held item's snapshot, delivery). The
other way is a snapshot reference that stays the same while the document is unchanged.
- **D4-P (Agent 6):** keep the held snapshot's pages for up to 24 h, under the private data root, never
  in a synced folder, and delete them when the hold ends.
- The root keeps every export in memory, which is enough for a test only.

### 12.3 Solver threads are refused on Node 24 (V-A7-1)

**What changed.** Agent 7's OD-T1-L (`6a93661`, for Agent 6's S9 §11.2) turns U-H1 from a recorded
finding into a refusal:
- `startupChecks().ok` requires the probe's `enforced`;
- `requireSolverLimits()` then throws `StartupRefusal`, with no override;
- `RT-INTEGRATION.md`'s root calls it before the governor starts.

**What happens.** Probed with Agent 7's code at `6a93661`, in a process without the heap flag unless
stated (256 MB requested):

| Node | Heap flag | Read | `ok` | Result |
|---|---|---|---|---|
| 22.23.5 | none | 304 MB | true | threads allowed |
| 22.23.5 | in `NODE_OPTIONS` | 8,240 MB | false | refused, correctly |
| 24.22.3 | none | 448 MB | false | **refused, although the limit holds** |
| 24.22.3 | in `NODE_OPTIONS` | 8,384 MB | false | refused, correctly |

- **The project requires Node 26 or later** (`package.json` engines, README). Node 26 is not available
  here [U]. If it keeps Node 24's default, the laptop refuses every solver thread. With
  `RT-INTEGRATION.md`'s start-up order, the bridge does not start at all.
- **Cause.** A worker's heap limit includes its young generation. Node 24's default for a worker is
  192 MB; Node 22's is 48 MB. Agent 7's slack was 64 MB.

**Measured fix.** Set the young generation explicitly. Agent 6's OD-T1 condition 3 asks for young
generation and stack limits anyway. Heap limit read by a thread, in MB:

| `resourceLimits` | Node 22.23.5 | Node 24.22.3 |
|---|---|---|
| old 64 | 112 | 256 |
| old 64, young 16 | 88 | 88 |
| old 64, young 48 | 112 | 112 |
| old 256 | 304 | 448 |
| old 256, young 48 | 304 | 304 |

A thread with old 256 MB and young 16 MB that keeps allocating is ended with
`ERR_WORKER_OUT_OF_MEMORY` at 248 MB on both versions.

**In the reference root:**
- Solver threads now start with `{ maxOldGenerationSizeMb: 64, maxYoungGenerationSizeMb: 48, stackSizeMb: 4 }`.
- Two tests run in a child process without the heap flag (U-O1):

| Test | Node 22 | Node 24 |
|---|---|---|
| Agent 7's start-up check accepts the root's limit | passes | todo: V-A7-1 at `6a93661` |
| The root's limits bound the whole heap: it reads old + 48 MB, and a thread that allocates is ended below that | passes | passes |

**Fixed after V.** Agent 7 decides by allocation at `380963b` (§12.9). The young-generation limit is
still needed:
- it is Agent 6's condition 3;
- it bounds what a solver thread can hold. Without it, on Node 24, a 64 MB thread can grow to 256 MB
  of heap, the reasoning stage's whole declared peak.

### 12.4 Agent 6, checkpoints 5 and 6

- **OD-T1 reviewed: approve, with conditions** (S9 §10.5):
  - one host module, `src/cli/solverThreads.ts`, as the only importer of `node:worker_threads`;
  - a fixed thread entry;
  - `resourceLimits` with old generation 64 MB plus young generation and stack;
  - `maxThreads` 1; each thread start governed as a `thread` resource; `close()` at shutdown;
  - OD-T1-R, no retry after a resource failure. Agent 7 enforces it at the root (`spawnGate`, `1423bc8`);
  - OD-T1-L, the heap limit verified effective (§12.3).
- **D4 verified independently,** with Agent 6's own adapter:
  - the kit, 22 of 22;
  - owner actions (5 tests);
  - deletion of the held reading when a hold ends unanswered.

  20 deliberate breaks: 16 caught. Each of the other 4 is still covered by a second layer.
- **For Agent 1:** D4-R5 and D4-P (§12.2), and the `typeperf` launcher (absolute path, no shell,
  bounded output, killed on close).
- **Whole suite** at the third-refresh heads plus `cbba702`: 615 tests, no failure.

### 12.5 OD-R1: Agent 9 withdraws its "no objection"

- **Agent 9 reproduced Agent 6's S9-RT2** on the scratch TR ledger. `retention6` now also restores a
  request together with its response bytes:
  - it fails with TR-1..TR-3;
  - it passes at `a7070af` and `cbba702`.
- **Agent 9 objects to TR-1..TR-3 as proposed.** It has not tested the variant with the terminal fact.
- **Agent 5's recommendation is unchanged** (§11.5): adopt OD-R1 only with S9-RT2. Acceptance:
  - `retention6`, with the new restore;
  - Agent 6's `s9Retention`;
  - Agent 9's policy-exact endurance tests. Agent 9's `tokens.ts` needs the terminal fact's
    accounting once it is specified.
- **Not a first-version blocker:** tokens are retained by decision.

### 12.6 Study, and Agent 10's questions for Agent 5

- **Agent 4's `recordExam`** (`0d08b2a`) records a graded paper as learning evidence.
  - It is on Agent 4's local `StudyEngine`, not on the shared `StudyService` contract.
  - Agent 2's flow has no exam-submission path: `grade` has no caller in `src/ai/` at V.
  - So it is not on the path to the first version.
  - When Agent 2 adds a submission path, a local structural port needs no contract change.
- **Agent 10's open questions** (`be3b362`, §6). These are Agent 5's positions, not decisions:

| Item | Position |
|---|---|
| INT-03, evidence labels | §4.2, row 9.4: no contract change now. Agent 2 fixes the labels; one provenance shape comes later. |
| INT-09, alternative readings | §4.2, row 9.2: deferred until after E3e calibration. When adopted, one shape: Agent 2's P-10 block field `alternatives?` (at most 3), through the contract process. Clarifications for other reasons need no contract change. |
| PI-3 and PI-4, D4 and D5 inputs | Not contract fields. Agent 2's holds API carries them (`id`, `binding`, each question line's confidence). Agent 10's adapter maps them; it does so from `602ff4f` (§12.9). |
| One ID per defect | Agreed for new entries: Agent 5 cites the owning agent's ID first. |
| `createPresentedRender` as the delivery `render` option | Not adopted in the root yet. It changes what the student sees; Agent 2 owns the response document and reviews it first. Where both are used, Agent 7's `governRender` wraps it, so the governor admits the stage before anything is rendered. |

### 12.7 Composition-root plan: changes since U (advisory for Agent 1)

**Start-up.** `startupChecks()` first, and `requireSolverLimits()` (OD-T1-L) before
`createIsolatedSolvers` when solver threads are used. On Node 24 and later, use Agent 7's allocation
probe (`380963b`): with `6a93661`'s probe every solver thread is refused.

**Solver threads (OD-T1, with Agent 6's conditions):**
- `resourceLimits: { maxOldGenerationSizeMb: 64, maxYoungGenerationSizeMb: 48, stackSizeMb: 4 }`;
- `spawnGate` (OD-T1-R);
- `idleMs: 0`, `maxThreads: 1`.

**Delivery.** Every delivery pass goes through Agent 7's `governDeliveryPass` (`380963b`): at
start-up, at a restart, after each look, and in the PC confirmation job. Agent 2's T-G1 fix is still
needed (§12.9).

**PC actions (D4):**
- `holds`: never show `id` or `binding` (R4); show each question line with its confidence;
- `confirm`: R5, one serialized job (§12.2);
- `decline`;
- keep the held snapshot's pages under D4-P.

**Companion (`602ff4f`):**

```ts
createA2Bridge({
  lock, ledger, delivery, lastUnresolved,
  actions: { pcLock, pcUnlock, pcLiftSuspension, confirmHeld, declineHeld }, // confirmHeld(id, binding): the R5 job
  holds: engine.holds,
  minQuestionConfidence: MIN_QUESTION_CONFIDENCE,                          // Agent 2, src/context
})
```

### 12.8 Critical path at V (changes to §11.8)

1. Unchanged: E3e is blocked on S9-NR2.
2. Unchanged.
3. **Agent 2:**
   - D4 is done and verified by Agents 6, 9 and 5;
   - T-G1 on Agent 2's side is still required (§12.9);
   - R-C1 needs only the clarification;
   - R-D1's four places;
   - S9-RT2, if OD-R1 is adopted.
4. **Resources (D11):**
   - Agent 7's `380963b` (allocation probe, `not-sent` marking, pass guard);
   - the young-generation limit in Agent 1's spawn;
   - no heap flag.
5. **PC actions (Agent 1):** D4 R5 and D4-P; the companion through Agent 10's `602ff4f`.
6. to 8. Unchanged.

### 12.9 After V (2026-12-16 00:24 UTC; checked once, reported separately)

Three branches moved after the cutoff: A3 `88fdadc`, A7 `380963b`, A10 `602ff4f`. The V tree plus
these merges cleanly.

| Commit | Change | Checked here |
|---|---|---|
| A3 `88fdadc` | a wrong restriction or a misquoted angle in a student's answer is reported | Agent 3's mathematics unit tests: 506 tests, all pass |
| A7 `380963b` | the heap probe decides by allocation (U-H1); refused renders and uploads are marked `not-sent` (T-G2); a delivery-pass guard (T-G1); stricter C-1 and C-6 | Agent 7's benchmarks: 144 tests, all pass |
| A10 `602ff4f` | the companion bound to Agent 2's D4; every D4 note worded | Agent 10's prototype tests: 97 tests, all pass |

**The reference root on this tree:** 27 tests, 20 pass, 0 fail, 7 todo, on Node 22 and 24. Agent 5's
suites: 419 tests, 397 pass, 0 fail, 10 skipped, 12 todo.

| Finding | After V |
|---|---|
| V-A7-1 / U-H1, solver threads refused on Node 24 | **Fixed** (`380963b`): Agent 7's check accepts the root's limit on Node 22 and 24 |
| T-G2, a refused upload treated as possibly sent | **Fixed** (`380963b`): `retry-later`, then delivered once |
| V-A10-1, D4 notes without a companion view | **Fixed** (`602ff4f`) |
| T-A10-2, `lock-applied` without a companion view | **Fixed** (`602ff4f`) |
| — | New test, passes: the owner confirms through Agent 10's companion. The answer is delivered once, and no hold id or binding reaches the interface. |
| T-G1, a refused render deletes the answer | **Narrowed, still open (Agent 2).** Agent 7's guard starts no pass while the governor would refuse, and that case now passes. But the guard admits a pass on the last reading, and an upload samples memory afresh. If memory falls inside an admitted pass, the next answer's render is refused on that reading. Agent 2 then deletes the answer: `[["retry-later",1],["failed",0]]`, new todo `[root, governed, T-G1 guard]`. Agent 2's fix (§11.2: a render error marked `not-sent` means "not now") closes it. |

**Later still (00:36 UTC):** A3 `b212dd1` (physics answers without a unit; feature-by-feature answers;
identity rational equations) and A4 `2d2cc8b` (course selections written under one lock; OD-9 option
(a) prepared as an opt-in setting, not enabled). Both merge cleanly into the tree above.
- Agent 5's suites are unchanged: 419 tests, 397 pass, 0 fail.
- Agent 3's and Agent 4's unit tests: 1,843 tests, all pass.

### 12.10 After V, second check (2026-12-16 00:46 UTC; reported separately)

Six branches moved after 00:36. With Agent 5's `fcffe28` and the 00:36 tree, everything merges cleanly. Unchanged:
main `ed69d20`, A1 `507b6ed`, A2 `cbba702`, A9 `eb052e5`, A11 `6a7e16b`.

| Commit | Change | Effect on integration |
|---|---|---|
| A7 `5c399ba` | `SOLVER_RESOURCE_LIMITS` (64 MB old, 48 MB young, 4 MB stack) in `ports.ts`. `startupChecks({ solverLimits })` also refuses limits that have no explicit young generation or exceed the 256 MB reasoning peak. The governed bridge spawns with these limits. RT-INTEGRATION's T-G1 text now matches §12.9. | V-A7-1 is adopted at Agent 7's side. The root's limits are the same values (tested below). |
| A6 `f3c7cac` | Checkpoint 7 (S9 §12): native reader budgets, the solver-thread refusal, the PC companion, helper close, the recognition cache | OD-T1-L is **open (Medium) for the roots**: no root calls the check yet. Agent 1 is required for production and Agent 5 for the reference root. Agent 5's part is done below. OD-T1-P (Low, Agent 7): the probe allocates up to 160 MB when the limit is off. Observed here: `reachedMB` 160 under the heap flag. |
| A10 `62d97b5`, `ac6f033` | `confirm()` sends the binding of the version the owner saw (Agent 6 D4-12). Agent 5's §12.6 positions are recorded. The `governRender` order is documented: `governRender(createPresentedRender(...))`. | The companion D4 test still passes. |
| A3 `bad9fb1`, A4 `acec4ba`, A8 `4bb0835` | Learning evidence carries the label and line counts, and shown hints never state the answer. No model call for tutor hints while an exam restriction is active. A documentation record. | None for the root |

**The root's solver start (Agent 6 S9 §12.2), implemented in Agent 5's files only.**
- **Start-up check.** `startSolvers()` runs Agent 7's `startupChecks({ solverLimits })` once per process, then `requireSolverLimits()`, and only then calls Agent 3's `createIsolatedSolvers`. A refused check throws `StartupRefusal`, starts no thread and has no override.
- **Governed root.** It now composes Agent 7's `spawnGate` around the spawn and passes the gate to `governSolvers` (OD-T1-R), in the order of Agent 7's RT-INTEGRATION.
- **This container (U-O1).** Its `NODE_OPTIONS` carries the heap flag. In such a process the functional solver tests use a labelled stand-in check that admits. Without the flag they run through the real check.

New tests:
- The check runs before the first thread, and a refused check starts none.
- The root's own start path in this process. With the heap flag it is refused and no thread is spawned. Without the flag it is admitted and one thread starts.
- The root's limits equal Agent 7's `SOLVER_RESOURCE_LIMITS`, and `solverLimitFindings` finds nothing in them.
- The existing child-process test now passes `solverLimits` to the check as well.

| Run, on this tree | Node 22.23.5 | Node 24.22.3 |
|---|---|---|
| Root, heap flag removed: the real check admits | 30 tests, 23 pass, 0 fail, 7 todo. Probe enforced at 24 MB retained (heap limit 80 MB) | 30, 23, 0, 7. Probe enforced at 24 MB retained (heap limit 224 MB) |
| Root, with this container's heap flag: the real check refuses | 30, 23, 0, 7. Refused for the flag, and the probe reached its 160 MB cap (heap limit 8,240 MB) | 30, 23, 0, 7. The same (heap limit 8,384 MB) |
| Agent 5's suites | — | 422 tests, 400 pass, 0 fail, 10 skipped, 12 todo |
| Agent 5's branch alone | 339 tests, 224 pass, 0 fail, 113 skipped, 2 todo | the same |
| The moved components' own tests | — | Agent 3's subject tests 1,080 of 1,080; Agent 4's study unit and integration tests 804 of 804; Agent 7's benchmarks 145 of 145; Agent 10's prototype tests 100 of 100 |

The todo tests at these heads:
- **Now pass** (fixed after V): T-G2, T-A10-2 and the D4 notes.
- **Still fail:** R-C1 (Agent 2) and the three T-G1 tests (Agent 2).

Agent 7's probe thread sets only the old generation, so its heap limit reads 224 MB on Node 24. That is harmless: the probe decides by allocation.

**Critical path (changes to §12.8).**
- Step 3, Agent 2: S9-RT2 is shown feasible (§12.11). Implementing it still waits on the owner's OD-R1 decision.
- Step 4, resources: Agent 7's side is complete with `5c399ba`. What remains is Agent 1's production root: the check before the first solver thread, Agent 7's limits, `spawnGate`, and no heap flag.
- The rest is unchanged.

### 12.11 OD-R1 with a terminal fact per request: a scratch variant (never pushed)

Agent 6 asks that OD-R1 keep a terminal fact per request (S9-RT2, §11.5), and Agent 9 withdrew its "no objection"
until that fact exists (§12.5). To test whether one ledger can meet both, Agent 5 patched Agent 2's `src/activation/ledger.ts`
at `cbba702` in a disposable tree:
- TR-1 to TR-3 as proposed;
- `done-<key>` written with `putIfAbsent` when an entry reaches a terminal state. `reserve` refuses a key that has the fact. `advance` sends an entry with a fact to `needs-owner` instead of moving it.
- The tokens of terminal entries are retired only in the full scan (TR-3), grouped in one pass.

A first version that scanned the namespace on every finished write ran Agent 9's tests for minutes at full CPU, and was stopped.

| Suite (Node 24) | V tree: Agent 2's ledger `cbba702` | Variant |
|---|---|---|
| Agent 6 `s9Retention` (RT1, RT2) | 2 of 2 | 2 of 2 |
| Agent 9 `retention6`: the three safety scenarios (a stale owner decision loses; a restored record is never uploaded again; a restored record WITH its response bytes, S9-RT2, is never uploaded again) | 3 of 3 | **3 of 3** |
| Agent 9 `retention6`: pruning-rule characterizations and accounting | 3 of 3 | 3 fail, as expected. Agent 9's `tokens.ts` classifies the variant as `retain-all`, so it expects the pruning hazard. It finds the rules safe instead ("stale: won false, delivered; restore: 1 upload, needs-owner"). The accounting counts the `done-` facts as leftover records. |
| Agent 9 `growth6` (36,500 delivered answers) | 1 of 1: first list 330 ms, RSS 477 MB | 1 of 1: first list 1,498 ms (+135 MB, the deferred retirement of 146,010 tokens), later lists 38 ms instead of 147 ms, RSS 708 MB |
| Agent 2: activation unit and AI integration tests | 380 of 380 | 380 of 380 |
| Agent 2: AI unit tests | 182 of 182 (§12.1) | 182 of 182 |
| Agent 6: all suites | 615 tests, 565 pass, 0 fail, 8 skipped, 42 todo (§12.1) | the same |
| Agent 9 `endurance2`, `endurance3` | 22 tests: 14 pass, 0 fail, 8 skipped | 22 tests: 5 pass, 9 fail, 8 skipped. Every failure is the same cleanup bound, "non-token keys ≤ 4", which counts the `done-` facts. Every invariant checked before it passes: one answer each, no duplicate, nothing unresolved, nothing delivered after a lock or a definite failure. |

What the variant changes and what it does not:
- **Delivery outcomes in the endurance workloads are identical to the baseline run.** R9.2 has the same statuses and the same 305 owner decisions. R9.3's failure workload has the same deliveries, refusals and owner interventions at every size: 17 of 100, 63 of 500, 293 of 1,998, 714 of 4,999.
- **One behavior differs: a restore from backup.** An older record of a delivered request, restored from a backup, ends in `needs-owner` under the variant. It is never uploaded again, but the owner is asked once. Agent 2's current ledger still has the tokens, so it replays the record forward to `delivered` without asking (measured in both trees: one upload each). The fact records the terminal state, so a ledger could restore that state without asking. That choice is Agent 2's.
- **Storage per finished request.** 3 keys and 208 bytes (entry, baseline, terminal fact), and 0 transition tokens once settled. Agent 2's current ledger keeps 2 keys and 191 bytes, plus the tokens it never retires: 4.00 per request without faults, 4.69 to 4.88 with faults (R9.2: 9,755 tokens for 2,000 requests).
- **Costs.** The first full scan after a start retires the tokens it finds: +1.2 s and +135 MB at 36,500 answers, once. A production version should stream that scan instead of grouping every token in memory. Tokens of finished requests then wait up to 64 lists for the next full scan.

What it means for the decision (DECISION-REGISTER §8.6):
- OD-R1 with S9-RT2 is feasible in one ledger. Agent 6's and Agent 9's safety scenarios, and Agent 2's own tests, all pass.
- This is evidence, not an implementation. The ledger is Agent 2's.
- If the owner adopts OD-R1 this way, Agent 9's `tokens.ts` needs a third documented policy (tokens retired by the full scan, plus one fact per request), and its cleanup bound must count the fact as intended. Both are Agent 9's.

### 12.12 After V, third check (2026-12-16 01:09 UTC; reported separately)

Five branches moved after 00:46. All merge cleanly with Agent 5's `8aeb2ec` and the 00:46 tree. Unchanged: main, A1,
A2 `cbba702`, A4 `acec4ba`, A8 `4bb0835`, A10 `ac6f033`.

| Commit | Change | Effect on integration |
|---|---|---|
| A7 `8dcd753`, `2f4a5f1`, `0a49afe` | **OD-T1-P resolved.** With the heap flag the probe is skipped, because the flag alone refuses. Otherwise, given the governor, the probe runs as the admitted stage `startup-probe` (peak 176 MB). `--max-heap-size` is named. **OD-T1-Y.** With `solverLimits`, one thread with exactly those limits must read old + young, so an overriding process setting (`--max-semi-space-size`) is refused. **The documented order changes:** the root calls `startupChecks({ gov, solverLimits })` once the governor is ready. | The reference root and the Agent 1 handoff (H1-V1) follow the new order (below) |
| A3 `9ebe007` | `SOLVER_THREAD_LIMITS` (64/48/4) exported from `isolation.ts`, used by Agent 3's tests and its §10 snippet. Heap-limit tests run without the flag. A thread's error reply carries a fixed message (S9-WK1). | A third copy of the same limits. The root asserts that all three agree, and the handoff names Agent 3's as the one source (H1-V3). |
| A3 `c4c102b` | Statistics never answers a rate, mixed units or a counting question; physics givens keep their units | None for the root |
| A6 `91589dd` | Checkpoint 8: the solver young generation, exam hints, the companion binding | No change needed in the root |
| A9 `81196bf`, `4a610d6` | The R9-E01 guard; D4 confirmation acceptance tests (`confirm7`) | They pass on this tree |
| A11 `ed3462d` | Native reader: linear ordering (S9-NR2c), budgets within the RAM floor (S9-NR2d) | Agent 11's tests pass. Verification of the security findings is Agent 6's. |

**Reference root, changed.**
- **Governed check.** `governedSolvers(gov)` runs the check with the ready governor, as Agent 7's new order says.
- **The probe stage.** The governed flow test asserts that, without the heap flag, the start-up probe was admitted as a stage of that governor.
- **One value.** The I-9 test also compares Agent 3's `SOLVER_THREAD_LIMITS`.
- **Before the change.** The root committed at `8aeb2ec` already passed on this tree unchanged: 30 tests, 23 pass, 0 fail, 7 todo, with and without the flag.

| Run on this tree | Result |
|---|---|
| Root, Node 22.23.5 and 24.22.3, each with and without the heap flag | 30 tests, 23 pass, 0 fail, 7 todo in all four runs. Without the flag: `startup-probe` admitted (`done`), check ok. With the flag: the probe is skipped and the only finding is the flag. |
| Agent 5's suites (Node 24) | 422 tests, 400 pass, 0 fail, 10 skipped, 12 todo |
| Agent 3: subject unit tests; subject integration tests with the flag removed (isolation and limits) | 1,083 of 1,083; 202 of 202 |
| Agent 7's benchmarks | 147 of 147 |
| Agent 9 `confirm7` and `study2` | 36 tests, 30 pass, 0 fail, 5 skipped, 1 todo |
| Agent 11's research tests | 337 tests, 335 pass, 0 fail, 2 skipped |

The defect register's OD-T1-P row ("observed here, unchanged") is superseded: OD-T1-P is resolved at `8dcd753`.

**Later still (01:17 UTC; merges checked, not reviewed in depth).** A3 `13d3108`, A4 `b88e35e` and `c6425c7`, A6 `6a190a7`,
A9 `ce995c1` and A11 `84bee95` all merge cleanly into the tree above. The reference root is unchanged on it: 30 tests,
23 pass, 0 fail, 7 todo.
- **Agent 9's new `memory7` confirms T-G1 independently.** Its five T-G1 cases are todo until Agent 2's fix, including T-G1b and T-G1e, the case Agent 5 found in §12.9. Its guard cases pass. 9 tests: 4 pass, 5 todo.
- **Agent 6's checkpoint 9** reports S9-NR2c and S9-NR2d verified for Agent 11's reader, and the start-up probe governed.

### 12.13 After V, fourth check (2026-12-16 01:20 UTC; reported separately)

Two branches moved after 01:17. Both merge cleanly into the 01:17 tree with Agent 5's `dc8b00f`. Unchanged: main,
A1 `507b6ed`, A2 `cbba702`, A4 `c6425c7`, A6 `6a190a7`, A8 `4bb0835`, A9 `ce995c1`, A10 `ac6f033`, A11 `84bee95`.

| Commit | Change | Effect on integration |
|---|---|---|
| A7 `cd3aefc` | `startupChecks` requires the governor (Agent 6). Without `gov`, the probe is not run and the check refuses solver threads ("no governor given"). | **It broke the reference root**, whose own start path ran the check without a governor: 1 failure with the heap flag and 4 without, on Node 22 and 24. Fixed in the root (below). |
| A3 `73c771d`, `565b586` | check-my-work says when nothing written under the question could be judged | None for the root. Agent 3's tests pass. |

**Reference root, changed.**
- **One governor for the process.** The root's own start path (`startSolvers()` without an injected check) now creates the process's governor first, as H1-V1 orders, and runs the check with it once it is ready. The governed tests already passed their own. The child-process test runs the check with Agent 7's real governor, made ready on the driven clock.
- **What the tests show.** In the start-path test, the governor exists before the check, and no finding says "no governor". Without the heap flag, the probe is one admitted stage of that governor (`["done"]`). The child test asserts the same (`startup-probe:done`).
- **Mutations (Node 22).**
  - A start path with no governor fails 1 test with the flag and 3 without.
  - One that creates the governor but does not pass it fails 3 tests without the flag and none with it. Under the flag the check refuses before it would use the governor.
- **R-C1 split.**
  - `[root, R-C1] … never gets an empty paper` passes from Agent 4 `5bbe1e6`: the outcome is `failed`, and nothing is uploaded.
  - `[root, R-C1] … gets a clarification` stays todo for Agent 2. Agent 2's flow turns every `practiceExam` rejection into `failed` (`answerFlow.ts:144`). The fix is to map `StudyError` `NEEDS_CLARIFICATION` (field `topics`) to its existing "Please name the topics" clarification (Agent 4 `HANDOFF_AGENT2.md` §7.2).
- **S9-X4: the reader is bound.**
  - Agent 4 `b88e35e` adds an optional reader, `StudyDeps.examRestriction`. Without it the study guide asks no model.
  - The reader belongs where the study service is created, which is the composition root. The reference root binds it to Agent 2's lock reader: `(await lock.read()).locked !== false`. Agent 2 reports an exam lock, the AI lock, a D5 suspension and fail-closed recovery all as `locked`.
  - New test `[root, S9-X4]`: restricted under the PC lock and under an exam lock, free only when unlocked. A binding to the exam flag alone fails it.
  - The root still gives the study service no model, so the reader guards later wiring.

| Run on this tree | Result |
|---|---|
| Root before the change (`dc8b00f`), Node 22.23.5 and 24.22.3 | With the heap flag: 30 tests, 22 pass, 1 fail. Without: 19 pass, 4 fail. Every failure is "no governor given". |
| Root after the change, Node 22.23.5 and 24.22.3, each with and without the heap flag | 32 tests, 25 pass, 0 fail, 7 todo in all four runs. Without the flag: `startup-probe` admitted (`done`), check ok, the probe enforced at 24 MB retained. With the flag: the only finding is the flag. Still failing todo: R-C1's clarification and the three T-G1 tests (Agent 2). |
| Agent 5's suites (Node 24) | 424 tests, 402 pass, 0 fail, 10 skipped, 12 todo |
| Agent 5's branch alone (Node 22 and 24) | 339 tests, 224 pass, 0 fail, 113 skipped, 2 todo |
| Agent 7's benchmarks (with `AGENT7_TREE`) | 147 of 147 |
| Agent 3: subject unit tests; subject integration tests with the flag removed | 1,092 of 1,092; 202 of 202 |
| Agent 4's study tests (unit and integration) | 812 of 812, including the 8 S9-X4 reader tests |

**Critical path.** The order in §12.8 is unchanged.
- R-C1's remaining owner is Agent 2 alone.
- H1-V1 is now enforced by Agent 7's check: a production root that leaves the governor out gets no solver threads.
- New advisory item for Agent 1: H1-V14, the study service's exam reader.

### 12.14 After V, later commits (01:32 UTC heads; reported separately)

Five branches moved after the 01:20 cutoff. All merge cleanly into the 01:20 tree with Agent 5's `252f1fc`. Agent 6
moved again at about 01:41 (`58d1b9b`, checkpoint 11), which is not in this tree.

| Commit | Change | Effect on integration |
|---|---|---|
| A3 `32b8eb0` | **OD-T1-R.** `createIsolatedSolvers` never retries a thread start that fails for lack of memory (`ERR_WORKER_OUT_OF_MEMORY`, `ERR_WORKER_INIT_FAILED`). New option `startAttempts`: 1 to 3, default 3, and 1 on the laptop (CONTRACT_PROPOSALS §10 step 3). | The root's pool passes `startAttempts: 1` (below). H1-V3 extended. |
| A3 `c942509` | Three hints reworded without a bare number, for Agent 4's study guard | None for the root |
| A7 `e052bdf`, `100146f` | The governed bridge spawns with Agent 3's `SOLVER_THREAD_LIMITS` where present; docs | The root does the same (H1-V3, one source) |
| A4 `baae5a9` | Docs | None |
| A6 `7c75576` | Checkpoint 10: S9-X4 and OD-T1-Y verified. The root's binding of `examRestriction` to Agent 2's lock is named as an integration requirement. | Done in the reference root at §12.13 |
| A9 `9196b1c` | `retention7` (R9.7) and a third documented policy in `tokens.ts`, `terminal-fact` (fact prefix `fin-`) | OD-R1, below |

**Reference root, changed.**
- **One thread start per call.** `startSolvers()` passes `startAttempts: 1`. An older pool has no such option and ignores it.
- **New test `[root, OD-T1-R]`.** A solver thread that exits before it is ready, which is not a memory failure, so the pool's default would try it 3 times. The root starts it once. The answer is composed but not verified and shows no result: "The question could not be processed safely, so no answer was produced", plus the model's method hint labelled AI-generated and not verified. The test is skipped on a pool without `startAttempts`.
- **Mutation.** Without `startAttempts: 1` the test fails with 3 starts.
- **One source for the limits.** The root spawns with Agent 3's `SOLVER_THREAD_LIMITS` where the tree has them, and with the same values otherwise. The I-9 test still compares them with Agent 7's copy, and it guards the single source.

| Run | Result |
|---|---|
| Root, 01:20 tree (A3 `565b586`, no `startAttempts`), Node 22.23.5 and 24.22.3, each with and without the heap flag | 33 tests, 25 pass, 0 fail, 1 skipped (OD-T1-R), 7 todo (4 failing, 3 passing) in all four runs |
| Root, 01:32 tree, the same four runs | 33 tests, 26 pass, 0 fail, 7 todo (4 failing, 3 passing). OD-T1-R: 1 start, not verified. |
| Agent 5's suites, 01:32 tree (Node 24) | 425 tests, 403 pass, 0 fail, 10 skipped, 12 todo (8 failing, 4 passing) |
| Agent 5's branch alone (Node 22 and 24) | 339 tests, 224 pass, 0 fail, 113 skipped, 2 todo (1 failing, 1 passing) |
| Agent 7's benchmarks (with `AGENT7_TREE`) | 148 of 148 |
| Agent 3: subject unit tests; subject integration tests with the flag removed | 1,095 of 1,095; 204 of 204 |
| Agent 9 `retention7` (Agent 2's ledger `cbba702`) | 11 tests, 7 pass, 0 fail, 4 skipped. The policy is `retain-all`, so the four `terminal-fact` tests skip. |
| Agent 9 `endurance2`, `endurance3` (Agent 2's ledger `cbba702`) | 22 tests, 14 pass, 0 fail, 8 skipped |

**OD-R1: the §12.11 variant against Agent 9's R9.7** (disposable tree, fact prefix renamed `fin-`, never pushed).
- **Agent 9's definition.** `terminal-fact` is retire-terminal plus one fact per finished request. Agent 9's probe takes one entry to `delivered`, with no full scan, and expects no token and one fact.
- **The variant does not match it.** It retires tokens only in the full scan (§12.11), so the probe classifies it `inconsistent`. Because of that classification alone:
  - R9.7's four `terminal-fact` tests skip;
  - `growth6` fails its policy assertion;
  - `retention6` fails its three characterizations, as in §12.11.
- **Its behavior passes.**
  - The endurance suites pass: 22 tests, 14 pass, 0 fail, 8 skipped. In §12.11, 9 tests failed, all on the cleanup bound counting the facts.
  - R9.7's six restore cases end in `needs-owner` with 1 upload, so nothing is uploaded again.
  - The bounded case keeps 3 keys per delivered request.
  - Agent 6's retention tests pass (2 of 2), and Agent 2's activation and AI tests pass (380 of 380).
- **What follows.** A ledger that is to match Agent 9's `terminal-fact` must retire an entry's tokens at the terminal write (TR-1 as first proposed), not in the next full scan. That is a design point for Agent 2 if the owner adopts OD-R1 with S9-RT2. The recommendation is unchanged (DECISION-REGISTER §8.6).
- **Superseded in §12.17.** Agent 9's R9.7b (`cbe7121`) accepts retirement at the next full scan. With two corrections the variant passes all of R9.7.

**Pilot issues.** From 01:45 UTC, Agent 5 reports on its assigned issue (#4) and reads #3, #4 and #13 at each start and finish. The acknowledgment there records the channels that work and that unattended operation is not claimed.

### 12.15 After V, newest heads and pilot #4 (2026-12-16 01:55 UTC; reported separately)

Five branches moved after the 01:32 heads. All merge cleanly with Agent 5's `233ba2b`. Unchanged: main, A1 `507b6ed`,
A2 `cbba702`, A3 `c942509`, A7 `100146f`, A11 `84bee95`.

| Commit | Change | Effect on integration |
|---|---|---|
| A4 `c4d9769` | **C7, per-call freshness (#7).** The study guide reads the exam state before each model call. | The root's S9-X4 binding is unchanged: the same reader is now read before every call. Agent 4's study tests pass: 817 of 817. |
| A6 `58d1b9b`, `721f63f`, `0a2158d` | Checkpoints 11 to 13: the check requires the governor; OD-T1-R verified; C7 verified fixed at `c4d9769` | Agent 6's verification; not rerun by Agent 5 |
| A9 `f925a22` | `R97-VERIFICATION.md`, including its OD-R1 conclusions | They agree with §12.14 ([PILOT-4-RECONCILIATION.md](PILOT-4-RECONCILIATION.md) §4) |
| A8 `5a6ee5d`, A10 `340ba82` | Docs: the I9-R2 map (#12); the pilot reporting procedure | None |

**Agent 5's tests, changed for pilot #4** ([PILOT-4-RECONCILIATION.md](PILOT-4-RECONCILIATION.md)).
- **Two `[root, #15 exam race]` tests**, failing todo for Agent 2. A PC exam lock commits at the end of the `processing` write, and the model is still asked once. At the end of the `delivery-pending` write, the upload still starts and is reported `delivered`. This reproduces Codex 2 `0561978` §1 through the root's own wiring.
- **`[#4 native handoff]`** in `readingPath.test.ts`, passing. Agent 1 moves a detected `ANSWER` out of `result.blocks` into `commands`. Agent 2's documented mapping of `composed.lines` keeps it, and a reading of `result.blocks` alone never activates.

| Run | Result |
|---|---|
| Root, 01:32 tree and newest heads, Node 22.23.5 and 24.22.3, each with and without the heap flag | 35 tests, 26 pass, 0 fail, 9 todo (6 failing, 3 passing) in all eight runs |
| Root, 01:20 tree (no `startAttempts`), the same four runs | 35 tests, 25 pass, 0 fail, 1 skipped, 9 todo (6 failing, 3 passing) |
| `readingPath.test.ts`, 01:32 tree, Node 22 and 24 | 4 of 4 |
| Agent 5's suites, 01:32 tree and newest heads (Node 24) | 428 tests, 404 pass, 0 fail, 10 skipped, 14 todo (10 failing, 4 passing) |
| Agent 5's branch alone (Node 22 and 24) | 339 tests, 224 pass, 0 fail, 113 skipped, 2 todo |
| Agent 9: `failures6`, `integration6`, `recognition2`, `evidence` (01:32 tree, Node 24) | 46 tests, 35 pass, 0 fail, 11 todo, all failing (R9-F01, R01, P01, X01–X04, C01, C03, C05) |

### 12.16 Independent check of Agent 2 `7153a1f` through the reference root (#9, #10; 02:05 UTC)

C3 named Agent 5 the independent checker for #9 ("Prove all three T-G1 cases through the reference root, including
the guard case"). Agent 2 posted `7153a1f` on #9 as evidence; #9 is not yet claimed. The tree is the newest heads of
§12.15, with Agent 5's `9622fe0`, Agent 2's `7153a1f` and Agent 9's `cbe7121`. All merge cleanly.

| Run | Result |
|---|---|
| Root, Node 22.23.5 and 24.22.3, each with and without the heap flag | 35 tests, 26 pass, 0 fail, 9 todo in all four runs. **Failing todo 6 → 2:** the three `[root, governed, T-G1…]` tests (including the guard case) and `[root, R-C1] … gets a clarification` now pass. The two `[root, #15 exam race]` tests still fail, as expected before #15. |
| Agent 5's suites (Node 24) | 428 tests, 404 pass, 0 fail, 10 skipped, 14 todo (6 failing: K-4, I8-X1, I9-R1, I8-F2, the two #15 tests; 8 passing) |
| Agent 9 `memory7` | 9 tests: 4 pass, 0 fail, 5 todo, all passing (T-G1a to T-G1e) |
| Agent 2: AI integration and activation unit tests | 397 of 397 |
| Mutation: a refused render treated as a failure again (`renderFailure` returns `failed`) | The three T-G1 root tests fail again |
| Mutation: `NEEDS_CLARIFICATION` not recognized | `[root, R-C1] … gets a clarification` fails again |

What this does and does not cover:
- **Covered.** The answer survives a refused render through the root's own wiring: Agent 7's governed ports, the governor, and one store, lock and coordinator.
- **Not in `7153a1f`.** R9-F01, which C3 placed on #9 with the A1 storage behaviour; Agent 2 lists it for when #9 is claimed. I8-F2 is #10.
- **The #15 race is unchanged.** At the `processing` write the model is still asked once. At the `delivery-pending` write the upload still starts.

### 12.17 OD-R1: the deferred variant against Agent 9's R9.7b (02:30 UTC; scratch, never pushed)

Agent 9's `cbe7121` (R9.7b) changes the accounting that §12.14 measured against:
- `tokens.ts` recognises both fact names, `fin-` and `done-`.
- It accepts deferred retirement under `terminal-fact`. Each terminal entry holds none of its tokens or all of them (= its rev); a partial set is `inconsistent`.

The classification gap of §12.14 is therefore closed. Agent 6 (S9 §18) adds two requirements:
- the fact is written before any token is retired;
- an entry with a fact leaves `needs-owner` only through a terminal close by the owner, and the close keeps the fact (S9 §7, note 4c).

**Tree.** The §12.16 tree: the newest heads, with Agent 5's `9622fe0`, Agent 2's `7153a1f` and Agent 9's `cbe7121`. The §12.11 variant (fact prefix `done-`) is applied to Agent 2's `ledger.ts` in disposable copies. Agent 7's `e550461` and `76dd574`, Agent 6's `6506e37` and Agent 9's `e812a3e` change nothing the root or these suites import.

| Scratch version | Agent 9 `retention7` (12 tests) | What failed |
|---|---|---|
| v1: the §12.11 variant | 8 pass, 4 fail | Test 7: the owner's close of a restored request is refused. **A real gap in the variant** (Agent 6's note 4c). Tests 8 to 10 fail their precondition "no fact after the torn write" (reach point 1 below). |
| v2: v1, and a request with a fact takes a terminal close from `needs-owner` | 11 pass, 1 fail (fact written with `put`) | Test 7, the accounting after the close: `inconsistent`. The restored record still holds its four pre-restore tokens; the move to `needs-owner` adds a revision without a token, and the close adds a token. The closed entry holds 5 tokens at revision 4. |
| **v3: v2, and the owner's close retires that request's tokens at once** | **12 of 12** (fact written with `put`, as in Agent 9's scratch) | none |

The close is a rare path, and the fact already exists when it runs, so the order holds: fact first, then retirement.

Other suites on v3:

| Suite | Result |
|---|---|
| Agent 9 `retention6` | 6 of 6 |
| Agent 6 `s9Retention` | 2 of 2 |
| Agent 9 `growth6` (36,500 delivered answers) | Stops at line 79, reach point 2: 146,010 tokens against 10 expected. A scratch copy with that count corrected for deferred retirement passes. It finds 146,010 tokens before the first full scan; after it, 10 tokens and 36,500 facts under `terminal-fact`. First list 1,568 ms (+105 MB), later list 127 ms, recovery 640 ms, RSS 703 MB. |
| Agent 9 `endurance2`, `endurance3` | 22 tests: 14 pass, 0 fail, 8 skipped. No duplicate in any workload. Every retention line reads 0 transition tokens per request under `terminal-fact`. The seed-9201 statuses are identical to the unpatched ledger's. |
| Agent 9 `memory7` | 9 tests: 4 pass, 5 todo, all passing (T-G1a to T-G1e) |
| Agent 5's suites (Node 24), with the changed I8-X1 test below | 428 tests: 404 pass, 0 fail, 10 skipped, 14 todo (5 failing: K-4, I9-R1, I8-F2 and the two #15 tests; 9 passing). The only change from §12.16 is that I8-X1 passes. |
| Agent 2: activation unit tests and AI integration tests | 397 of 397 |
| v3 with the fact written by `putIfAbsent`: `retention7` as published; and a scratch copy whose torn write also fails `putIfAbsent` | 9 of 12 (tests 8 to 10 fail their precondition); 12 of 12 |

**Control: Agent 2's `7153a1f` as it is** (`retain-all`).
- `retention7`: 7 pass, 5 skipped (the four `[terminal-fact]` tests and the residual). All six restores give 1 upload.
- 6 keys per delivered request, against 3 under the variant.
- `retention6` 6 of 6, `s9Retention` 2 of 2, `growth6` 1 of 1, Agent 2's 397 of 397, `memory7` 4 pass and 5 passing todo.
- Endurance: 22 tests, 14 pass, 0 fail, 8 skipped. The ledger keeps 4.0 to 4.9 transition tokens per request (9,755 for 2,000 requests in the seed-9201 run), against 0 under v3.

**Agent 5's I8-X1 compat test, changed** (`tests/agent5/compat/a2ledgerRetention.compat.test.ts`). It required no token right after the delivered write, which allowed only retirement at the terminal write. It now accepts either retirement point. It refuses a partial set, and it requires none once a full scan has run.

| Ledger | `[I8-X1]` |
|---|---|
| Agent 2 `7153a1f` as it is | fails, as a todo: "the tokens outlive the next full scan" |
| v3 (retirement at the next full scan) | passes |
| Agent 9's scratch (`docs/agent9/patches/s9rt2-ledger-scratch.diff`; retirement at the terminal write) | passes |
| Mutation: v3 that retires only the last transition's token at the terminal write | fails: "holds 3 of its 4 tokens: a partial set" |

The `[I8-X1 safety]` case passes on all four.

**Newest heads.** Agent 7's suite with Agent 7's `76dd574` and Agent 2's `7153a1f`: 149 of 149, as Agent 7 reported on #9.

**Two reach points in Agent 9's files** (sent to Agent 9; its decision):
1. **The torn write reaches `put` only.** R9.7's `torn()` fails the next `put` of a fact. A ledger that writes the fact with `putIfAbsent` is never torn, so tests 8 to 10 stop at their precondition and do not test the window. Injecting both primitives closes this.
2. **`growth6` counts before any full scan.** Line 79 expects only the open entries' tokens right after the fill, under any policy but `retain-all`. The fill never calls `list()`, so a deferred ledger still holds every terminal entry's tokens: 146,010 (36,500 × 4 + 10) against 10. Counting after the first full scan, or applying R9.7b's none-or-all rule, closes this.

**What changes.** §12.14's conclusion is superseded: a ledger need not retire tokens at the terminal write to meet `terminal-fact`. The recommendation is unchanged: adopt OD-R1 only with S9-RT2. The owner decides, and Agent 2 implements. The requirement, as now tested:
1. one fact per finished request, written before any of its tokens is retired;
2. a request with a fact refuses every advance except the close in point 3, and a restored record of it goes to `needs-owner`;
3. from `needs-owner`, it takes only a terminal close, and the close keeps the fact;
4. tokens are retired at one of two points:
   - at the terminal write, by recorded name (Agent 9's note 4a): each transition's token name has to be recorded;
   - at the next full scan (this variant): no format change, but a finished request keeps its tokens until that scan; the owner's close retires at once, listing the namespace once on a rare path;
5. the full scan writes a missing fact before it retires tokens (the repair after a torn terminal write).

The choice of retirement point is Agent 2's design.

**The residual is unchanged.** If both a request's fact and its tokens are lost and its other records are then restored, it is uploaded a second time. Agent 9 reports this case without making it a requirement. Agent 6 places it in the S6-D08c class, which the owner must accept explicitly. Under either retirement point, and on v3, the result is the same: 2 uploads.

### 12.18 Newest heads and the critical path (02:27 UTC; reported separately)

Heads moved after the §12.16 tree. All merge cleanly with main and every other newest head. Unchanged: main, A1 `507b6ed`,
A2 `7153a1f`, A3 `c942509`, A4 `c4d9769`, A8 `5a6ee5d`, A10 `340ba82`, A11 `84bee95`.

| Commit | Change | Effect on integration |
|---|---|---|
| A6 `6506e37`, `da63d03` | Checkpoints 14 and 15. S9-RT2 evaluated on Agent 9's build; leaving `needs-owner` (S9 §7, note 4c). **Independent #15 acceptance tests**, `s9ExamRace`: EX15a at the `processing` write and EX15b at the `delivery-pending` write. Each runs for a PC exam lock, a PC lock and a D5 suspension, with two controls. | A second independent set for #15, besides the root's two tests. Agent 9's #16 interleavings are a third. |
| A7 `e550461`, `76dd574` | Deterministic governor test timing (a stepped clock); a T-G1 mid-pass window test | None for the root, which imports only Agent 7's `acceptance.ts`, `heapLimitProbe.ts`, `governor.ts` and `ports.ts`, all unchanged. Agent 7's suite: 149 of 149 (§12.17). |
| A9 `e812a3e`, `9ddc917` | R9.7c: T-G1a to T-G1e promoted to plain tests. New T-G1f: upload refusals at `maxAttempts` keep the answer in `needs-owner`. | Below |
| A5 `362f9d4` | §12.17 and the I8-X1 test change | Below |

| Run (all eleven newest heads) | Result |
|---|---|
| Root, Node 22.23.5 and 24.22.3, each with and without the heap flag | 35 tests, 26 pass, 0 fail, 9 todo in all four runs. The two `[root, #15 exam race]` tests still fail. |
| Agent 5's suites (Node 24) | 428 tests, 404 pass, 0 fail, 10 skipped, 14 todo (6 failing: K-4, I8-X1, I9-R1, I8-F2, the two #15 tests; 8 passing) |
| Agent 2: AI integration and activation unit tests | 397 of 397 |
| Agent 9 `memory7` | 10 of 10 (T-G1a to T-G1f) |

The same run is scripted for Agent 2's #15 candidate: the candidate replaces `7153a1f` in a fresh tree.

**Critical path (changes to §12.8).**
1. Unchanged: E3e is blocked on S9-NR2 (Agent 1 `507b6ed`).
2. Unchanged.
3. **Agent 2:**
   - **#15, the exam-dispatch race, is the release blocker.** There is no candidate SHA yet. Three independent acceptance sets are ready:
     - the root's two tests;
     - Agent 6's EX15a and EX15b (six tests and two controls). Agent 6 also asks for mutations that remove each final check.
     - Agent 9's #16 interleavings.
   - **T-G1 and R-C1** are implemented at `7153a1f`. They are verified through the root (§12.16), by Agent 7 and by Agent 9. #9 is not yet claimed.
   - Open: R9-F01 (#9), I8-F2 (#10) and I9-R1 (#6).
   - S9-RT2, if OD-R1 is adopted: the five-point requirement in §12.17.
4. to 8. Unchanged.

### 12.19 Fixed root todos become plain tests; the upload-refusal limit through the root (02:45 UTC)

A passing todo cannot fail a run, so a regression in it would go unnoticed, for example while Agent 2 works on #15.
Seven root tests that pass on every current head are now plain tests:

| Test | Fixed at | Verified |
|---|---|---|
| `[root, R-C1] … gets a clarification` | A2 `7153a1f` | §12.16, with a mutation |
| `[root, governed, T-G1]` at a restart, and in a later delivery pass | A2 `7153a1f` | §12.16, with a mutation |
| `[root, governed, T-G1 guard]` inside an admitted pass | A2 `7153a1f` | §12.16 |
| `[root, governed, T-G2]` | A7 `380963b` | §12.9 |
| `[root, PC companion, T-A10-2]` and `[root, PC companion, D4 notes]` (V-A10-1) | A10 `602ff4f` | §12.9 |

**New test, `[root, governed, T-G1 limit]`.** Agent 7's comment on #9 lists the upload-refusal limit as covered by Agent 5's root. It was not.
- Agent 9's `memory7` T-G1f covers the limit at the coordinator, with a synthetic refusal.
- The new test drives it through the root's ports and Agent 7's real governor. Each pass is admitted on a ready reading, and its upload samples a fresh one at 360 MB: above the owner's floor, below upload admission.
- At A2 `7153a1f` the three passes give `retry-later`, `retry-later` and `needs-owner`, with evidence `resource-refused`.
  - The answer is kept and was rendered once.
  - Memory then returns and the bridge restarts. Nothing is uploaded or rendered again, and the entry stays `needs-owner`.
- At A2 `cbba702` the third pass gives `failed`, so the test fails. Agent 9 found the same for T-G1f.

| Run | Result |
|---|---|
| Root on all eleven newest heads (§12.18), Node 22.23.5 and 24.22.3, each with and without the heap flag | 36 tests, 34 pass, 0 fail, 2 todo in all four runs. Both todos are the #15 tests, still failing. |
| Root on the §12.15 tree (A2 `cbba702`), Node 24 | R-C1, the three T-G1 tests and the new limit test fail. The other promoted tests pass. |
| Agent 5's suites on the newest heads (Node 24) | 429 tests: 412 pass, 0 fail, 10 skipped, 7 todo. Six todos fail: K-4, I8-X1, I9-R1, I8-F2 and the two #15 tests. One passes: the I6 generated-response exclusion, which waits on a contract field. |
| Agent 5's branch alone (Node 22 and 24) | 339 tests, 224 pass, 0 fail, 113 skipped, 2 todo |

### 12.20 The #15 candidate through the root, and Agent 7's L11 change (03:15 UTC; reported separately; scratch trees, never pushed)

**Heads after §12.19.**

| Branch | Head | Change |
|---|---|---|
| A2 | `eb9b42d`, `038d843`, `0ca3e16` | #15 candidate: `038d843`, with the code in `eb9b42d`; `0ca3e16` adds a report note. A lock write aborts running tracked work before it writes, and `engine.dispatch` checks and starts each model call, upload and reconciliation in one step. `callBounded` no longer starts `fn` after its signal fires. |
| A7 | `f76229f` | #15/L11 candidate: the governed upload admits on the last memory reading, with nothing awaited before the transport |
| A9 | `3f9c877`, `ca53b25` | #16 `locks7` (59 tests); R9.7d |

The others are unchanged. Agent 2 asked Agent 5 to rerun the root's #15 tests and to route the P-13 amendment ([DECISION-REGISTER.md](DECISION-REGISTER.md), OD-P13a).

**Earlier scratch work, superseded.** Before the candidates landed, a scratch interface was tested: Agent 2 passed a start check to the port, and Agent 7's governed port ran it after admission. It passed L9, L10 and L11 for all three lock kinds. Agent 2's candidate needs no new interface: the port only has to honour the signal that a lock write aborts (Agent 2's `EXAM-DISPATCH.md` §5.1). The cancellation probes below come from that work.

**Trees.**
- **A:** the eleven newest heads.
- **B:** tree A with one change in Agent 7's runtime: upload admission on a fresh reading again (`admit: 'last'` removed from `governDelivery`), plus one line after the pre-check in `stage()`, `o2.signal?.throwIfAborted();` (Agent 2's §5.1).

Runs use Node 24.22.3. The root also runs on 22.23.5, with and without the heap flag, on tree A.

| Suite or probe | Tree A (candidate) | Tree B |
|---|---|---|
| Root, both #15 tests | pass (all four runs) | pass |
| Root, the other 34 | 32 pass. **T-G1 guard** fails: "delivered below the floor", 2 uploads after memory fell below the 300 MB floor inside an admitted pass. **T-G1 limit** fails: the upload goes through at 360 MB. | 34 pass |
| Agent 5's suites | 429 tests: 410 pass, **2 fail** (the same two) | 429: 412 pass, 0 fail |
| Agent 6 S9-EX15a/b | 8: 2 pass, 6 passing todos | the same |
| Agent 9 `locks7` | 59: 40 pass, 15 passing todos. **L11 for all three lock kinds and the L11 control time out after 60 s:** their barrier holds the admission sample, which uploads no longer take. | 59: 41 pass, 18 passing todos |
| Agent 9 `memory7` | 9/10: **T-G1e fails** (Agent 9's twin of the root's T-G1 guard) | 10/10 |
| Agent 9 suite without endurance | 560: 501 pass, **1 fail** (T-G1e), 1 cancelled (the L11 control), 19 skipped, 38 todos (15 passing) | not run |
| Agent 7 suite | 151/151 | 149/151: C-8 and Agent 7's new last-reading test fail. Both pin Agent 7's current choice. |
| Agent 2 (`tests/integration/ai`, `tests/unit/ai`, `tests/unit/activation`) | 438 + 190, all pass | 628/628 |
| Probe: a caller cancels during a fresh admission sample, and the stage body then fails | **unhandled rejection** | passes |
| Probe: Agent 7's `governLlm` (the model path), with a cancellation during its admission sample and a backend that honours its signal | **unhandled rejection.** A standalone run exits with code 1 on Node 22.23.5 and 24.22.3. | passes |
| Probe: the pass is cancelled at the end of the `delivery-pending` write, and the transport would fail | passes (at A2 `7153a1f` it uploaded, then left an unhandled rejection) | passes |
| Probe: the owner's `cancel(key)` is accepted during the upload's admission sample | not applicable: uploads take no sample | **uploaded and reported `delivered`** |

**Findings.**
1. **A process-exit path in Agent 7's `stage()`, at `76dd574` and at `f76229f`.**
   - The default admission takes a fresh reading; `governLlm`, `governSolvers` and `governRecognition` use it.
   - If the caller cancels during that sample, the body still runs. `raceAbort` rejects at once and leaves the body's promise with no handler. A body that honours its signal then rejects, and nothing handles that rejection.
   - Neither `src` nor Agent 7's runtime installs an `unhandledRejection` handler.
   - Under Agent 2's candidate, every lock write aborts tracked work. A lock that arrives during the model's admission sample therefore takes this path.
   - The fix is tree B's line. It also keeps the body from starting.
2. **`f76229f` changes upload admission (T-G1).**
   - An upload is admitted on the last reading, which can be up to one sampler interval old. Inside an admitted pass, memory can fall below the owner's floor without the upload seeing it.
   - The answers are kept and delivered once. Three tests fail (the root's T-G1 guard and limit, Agent 9's T-G1e), and Agent 9's L11 tests can no longer reach their window.
   - With finding 1 fixed, Agent 2's candidate closes L11 with fresh admission too (tree B).
3. **The owner's cancellation, with fresh upload admission only (tree B).**
   - `cancel(key)` on a `delivery-pending` entry writes its marker but does not abort the tracked upload. An upload that is waiting for admission still runs.
   - C3's #15 text covers cancellation "including after admission waits".
   - The fix is Agent 2's: a durable cancellation aborts that request's tracked work, as a lock write does.

**Recommendation** (not an approval; `src/contracts` unchanged):
- **Agent 7:**
  - the one-line re-check for every stage (finding 1);
  - keep fresh admission for uploads (finding 2);
  - C-8 then aborts after the body has started.
- **If Agent 7 keeps the last reading for uploads:** finding 1 still needs the line, and the floor rule for uploads becomes "a reading at most one interval old", the rule render already uses. Agents 5 and 9 would then rewrite T-G1 guard, T-G1 limit, T-G1e and L11 for that premise.
- **Agent 2:** fix finding 3, if uploads keep fresh admission.
- **Scope:** Agent 7's runtime is outside every open queue item (#17 covers `benchmarks/agent7/test` only). C3 or the owner decides whether `f76229f` and the one-line change belong to #15 ([DECISION-REGISTER.md](DECISION-REGISTER.md), OD-L11).

**Critical path changes to §12.18.**
- #15 has a candidate, and all three delivery-side acceptance sets pass in at least one tree:
  - the root's two #15 tests;
  - Agent 6's EX15a/b;
  - Agent 9's L1 to L3, L9 and L10.
- L11 depends on Agent 7's choice (OD-L11).
- Still open:
  - Agent 6's independent verdict, and its four conflicting tests (Agent 2's report §5.4);
  - Agent 9's rerun;
  - Agent 1's transport refusing a signal that has already fired (Agent 2's report §5.2).

### 12.21 #15 verified, its root tests plain; the owner's cancellation through the root; #6 confirmed (03:35 UTC; reported separately; scratch trees, never pushed)

**Heads after §12.20.** All merge cleanly with main and every other newest head. Unchanged: main `ed69d20`, A1 `507b6ed`, A3 `c942509`, A4 `c4d9769`, A8 `5a6ee5d`, A10 `340ba82`, A11 `84bee95`.

| Branch | Head | Change |
|---|---|---|
| A2 | `6aacb39`, `516cf8c` | `6aacb39` is #6: a region's strokes reach the helper in the page's order (I9-R1), one scale factor for page units (I9-P1, D1), and P-10 references (R-D1). `516cf8c` records Agent 6's PASS on #15 (documents only). |
| A6 | `80cbac8`, `9719d31` | Checkpoints 16 and 17: the #15 verdict on `038d843` (PASS for Agent 2's change, #15 7757598863), then L11 at Agent 7's `6f1e4ff` (PASS, end to end, 7757817219) |
| A7 | `6f1e4ff`, `1316afd` | `6f1e4ff` is OD-L11 option 2: fresh admission is kept, every stage re-checks the caller's signal after its reading, `fn` starts synchronously, `admit: 'last'` is gone, and an error raised before the transport starts is marked not sent. `1316afd` wraps the caller's error instead of changing it (Agent 6's S9-L11b). |
| A9 | `a5d6fdc`, `7c6328b`, `7fee7bf` | #16 finish: `locks7` 59 of 59, all 18 #15 cases plain (7757846071). R9.5 D restated for I9-R1, and the I9-R1 test promoted after Agent 8's PASS on #6. |

**OD-L11 is implemented and verified.** Agent 7 implemented option 2, Agent 5's recommendation, at `6f1e4ff`. Agent 6 verified it end to end, Agent 9's L11 tests pass (#16 7757758432), and so does the root below. Findings 1 and 2 of §12.20 are resolved:
- the process-exit path is closed in Agent 7's `stage()` and in Agent 2's `callBounded` (`eb9b42d`);
- the root's T-G1 guard and limit tests and Agent 9's T-G1e pass again.

**Root changes** (`tests/integration/agent5/compositionRoot.test.ts`).
- The two `[root, #15 exam race]` tests are plain tests. They were fixed at Agent 2's `038d843` (code `eb9b42d`), with Agent 6's PASS.
- The PC side gains `cancel(key)`: the owner's cancellation of one request through Agent 2's `delivery.cancel` (OD-1, P1e). The bridge gains `deliver()`, one delivery pass on its own.
- The root's governor can hold its next memory reading (`holdNextReading`), so a test can act while an upload waits for admission.
- **New failing todo, `[root, governed, #15 cancel]`.** The owner cancels while the governed upload waits for its admission reading.
  - At A2 `516cf8c`, with A7 `6f1e4ff` or `1316afd`, the cancellation is accepted, then the upload runs (1 upload) and is reported `delivered`.
  - A scratch control puts an exam lock at the same held reading instead: `abandoned-locked`, no upload. So the hold lands on the upload's admission, and a lock in that window is stopped.
  - C3's #15 text covers cancellation "including after admission waits". Owner: Agent 2 (#15 7757946386, with the probe). A possible fix, Agent 2's choice: a durable cancellation aborts that request's tracked work before it writes its marker, as a lock write does.

**#6 confirmed** (Agent 2 asked on #6 7757871152; Agent 8's PASS is 7757926434). The negative tree has the same peers with Agent 2 at `0ca3e16`, the parent of `6aacb39`. Its recognition code is that of `cbba702`, the base Agent 8 reviewed against.

| Agent 5 test | A2 `0ca3e16` | A2 `516cf8c` (with `6aacb39`) |
|---|---|---|
| `[I9-R1 control]`: every stroke once, each in its pen direction | pass | pass |
| `[I9-R1]`: the helper receives a line's strokes in writing order | fail: `[0,6,1,2,3,4,5]` | pass |
| `[I9-R1, any page order]` (new): newest first, the late stroke first, and glyphs out of order | fail: newest first gives page indices `[6,0,5,3,4,2,1]` (left-edge order) | pass |
| `readingPath`: the documented mapping of Agent 1's output; the largest box difference from the CC-1 conversion | 0.43 units, which fails the new 0.01 limit | 0.00 units |
| `readingPath`: unscored, the ANSWER never activates (control) | pass | pass |
| `readingPath`: with a calibrated score, answered and delivered once | pass | pass |
| `readingPath`: `[#4 native handoff]`, with the blocks-only control | pass | pass |

- The results are the same on Node 22.23.5 and 24.22.3.
- `[I9-R1]` is a plain test now. The new `[I9-R1, any page order]` pins R9.5 D as restated on #6: the helper receives the producer's order unchanged.
- The `readingPath` limit is rounding only. It was 2.5 units while Agent 2 scaled each axis separately.
- **Open from #6, not Agent 5's:**
  - A newest-first PDF page reaches the helper newest first. That is for Agent 1, Agent 8 and the owner: D3's native-only stroke route, or E3e evidence ([DECISION-REGISTER.md](DECISION-REGISTER.md), OD-R95).
  - Agent 8's observation 1: a non-reference export whose aspect is between about 0.2% and 2% off, with ink at the bottom edge, is refused as a whole page. Agent 9 recorded it. Agent 1 or Agent 9 can add a synthetic case if assigned.

**Results on the newest heads.** The tree is main `ed69d20` with A1 `507b6ed`, A2 `516cf8c`, A3 `c942509`, A4 `c4d9769`, A6 `9719d31`, A7 `1316afd`, A8 `5a6ee5d`, A9 `7fee7bf`, A10 `340ba82`, A11 `84bee95` and this commit's Agent 5 tests.

| Suite | Result |
|---|---|
| Root, Node 22.23.5 and 24.22.3, each with and without the heap flag | 37 tests: 36 pass, 0 fail, 1 todo (`#15 cancel`, failing) in all four runs |
| Agent 5's suites (Node 24) | 431 tests: 416 pass, 0 fail, 10 skipped, 5 todo. Four todos fail: K-4, I8-X1, I8-F2 and `#15 cancel`. One passes: the I6 generated-response exclusion, which waits on a contract field. |
| Agent 2: `tests/integration/ai`, `tests/unit/ai`, `tests/unit/activation`, `tests/unit/recognition` | 858 of 858 |
| Agent 7 suite, at `1316afd` | 152 of 152 |
| Agent 6 `s9ExamRace` | 24 of 24 |
| Agent 9 `locks7`, `memory7`, `integration5` | 90 tests: 88 pass, 0 fail, 2 todo, both failing and unrelated (R9-I02 and R9-I03) |

On the 03:20 tree (A7 `6f1e4ff`, A9 `a5d6fdc`), the root gave the same four results. Agent 5's branch alone gives 340 tests, 224 pass, 0 fail, 114 skipped, 2 todo, on Node 22 and 24.

The negative check ran on the §12.20 tree with A2 `7153a1f`, from before #15. There, both promoted #15 tests fail, and so does the new todo.

**Composition requirements for Agent 1's production root** (advisory; changes to §12.7; [AGENT1-COORDINATION-HANDOFF.md](AGENT1-COORDINATION-HANDOFF.md) §9, H1-V16 to H1-V19).
- The owner's cancellation goes through Agent 2's `delivery.cancel(key)`. It is never a direct store write.
- Uploads go through Agent 7's governed delivery port, so that a lock stops an upload that is waiting for admission. Once Agent 2's fix lands, a cancellation will too.
- Agent 1's transport must refuse a signal that has already fired (Agent 2's `EXAM-DISPATCH.md` §5.2).

**Critical path (changes to §12.18).**
- **#15** is verified by Agent 6 (7757598863 and 7757817219), Agent 9 (#16, 7757846071) and Agent 5 (the root). Closing it is C3's decision.
- **#6** is verified by Agent 8 and confirmed here. Agent 2 moves to #9 (R9-F01).
- **Open, none of it blocking the first physical application:**
  - the #15 cancellation residual (Agent 2);
  - Agent 1's transport refusing a signal that has already fired;
  - the production root's governed upload port;
  - the single-writer lease;
  - the answer-key wiring, with OD-P13a still proposed.
- **Unchanged:** E3e is blocked on S9-NR2 (Agent 1 `507b6ed`).

### 12.22 OD-R1: the scratch variant against Agent 9's corrected tests, on the newest heads (03:40 UTC; scratch, never pushed)

Agent 9 took both reach points of §12.17 into `ca53b25`, which `7fee7bf` includes:
- `retention7`'s torn write now refuses the first fact write, whether it uses `put` or `putIfAbsent`;
- `growth6` applies the none-or-all rule before the first full scan, and counts only the open entries' tokens after it.

Agent 9 did not run Agent 5's variant. Here §12.17's v3 is applied to Agent 2's `ledger.ts` at `516cf8c`, which includes #15, on the §12.21 tree. Node 24.22.3.

| Suite | A2 `516cf8c` as it is (`retain-all`) | v3, fact written with `putIfAbsent` | v3, fact written with `put` |
|---|---|---|---|
| Agent 9 `retention7` | 12 tests: 7 pass, 5 skipped (`terminal-fact` only) | **12 of 12** (9 of 12 at `cbe7121`) | 12 of 12 |
| Agent 9 `retention6` | 6 of 6 | 6 of 6 | 6 of 6 |
| Agent 9 `growth6` (36,500 delivered answers) | 1 of 1 | **1 of 1, as published** (it stopped at line 79 at `cbe7121`) | 1 of 1 |
| Agent 6 `s9Retention` | 2 of 2 | 2 of 2 | 2 of 2 |
| Agent 2: `tests/integration/ai`, `tests/unit/ai`, `tests/unit/activation` | 628 of 628 | 628 of 628 | 628 of 628 |

The cost, from `growth6`:

| | `retain-all` | v3 (`putIfAbsent`) | v3 (`put`) |
|---|---|---|---|
| Tokens before / after the first full scan | 146,010 / 146,010 | 146,010 / 10 | 146,010 / 10 |
| Facts | 0 | 36,500 | 36,500 |
| First `list()` | 268 ms (+28 MB) | 1,451 ms (+74 MB), once: the scan that retires tokens | 1,961 ms (+83 MB) |
| Later `list()` | 147 ms | 34 ms | 29 ms |
| Recovery | 495 ms | 544 ms | 459 ms |

**What changes.**
- Both reach points are closed.
- The variant meets S9-RT2's five points (§12.17) with either way of writing the fact.
- Agent 2's #15 code changes nothing in it.
- The recommendation is unchanged: adopt OD-R1 only with S9-RT2. The owner decides; Agent 2 implements and chooses the retirement point.
- The residual in §12.17 is unchanged.

### 12.23 #15: the owner's cancellation fixed; a stop during the transport loses the transport's answer in Agent 7's port (03:57 UTC; scratch trees, never pushed)

**Heads after §12.22.** The others are unchanged.
- **A2 `f381ad7` (code) and `723603b` (documents only):** the owner's durable cancellation now stops the work already started for that request before its marker is written, as a lock write does. The mechanism is `engine.cancelStarted(key)` with `isCancellation()` (#15 7758450898).
- **A6 `91afe68`:** checkpoint 18. #17 is reviewed (PASS, 7758336694), and `s9Governor` gains one test.

**Root changes** (`tests/integration/agent5/compositionRoot.test.ts`):
- `[root, governed, #15 cancel]` is a plain test. It reports `abandoned-cancelled` with 0 uploads, and later passes and a restart report nothing.
- The governed bridge takes a stand-in for the device's own transport. It sits under Agent 7's governed port, where Agent 1's transport would be.
- The new tests hold that transport inside its first upload, after admission, and then cancel or lock.

| Test | A2 `723603b`, A7 `1316afd` |
|---|---|
| `[root, governed, #15 cancel in transport]`: the running upload is told to stop; a transport that stops sends nothing, and nothing is uploaded later | pass: `needs-reconciliation`, 0 uploads |
| `[root, governed, #15 cancel in transport, control]`: a transport that ignores its signal finishes, with one upload and never a second | pass |
| `[root, #15 stop in transport, ungoverned control]`: with the transport as the port, Agent 2 reports what the transport did | pass. A cancel the transport says was not sent gives `abandoned-cancelled`; a cancel it finished gives `delivered`; a lock it says was not sent gives `abandoned-locked`. |
| `[root, governed, #15 stop in transport, precision]`: the same three cases through Agent 7's port. **Failing todo, owner Agent 7.** | `needs-reconciliation`, then `needs-reconciliation` with the document on the tablet, then `held-locked` |

**Finding (not a #15 blocker; safe either way).**
- **Cause.** Agent 7's `governDelivery` runs the transport inside `stage()`. `stage()` settles with the stop's reason as soon as the caller's signal aborts (`raceAbort`), before the transport answers.
- **Why it matters.** Agent 2's coordinator waits for the port's own outcome, bounded by the pass signal, and reports that outcome. Through the governed port, the outcome it gets is the stop itself, so it keeps the request for reconciliation whatever the transport did:
  - A transport that says nothing was sent leaves you a reconciliation item. Later passes keep reporting it, because a cancelled request is never reconciled automatically.
  - A transport that finished leaves the document on the tablet and the answer in `needs-reconciliation`.
  - A lock behaves the same way: `held-locked`, not `abandoned-locked`.
  - The governor releases the delivery stage's admission while the transport is still running.
- **What still holds.** Nothing is uploaded twice, and nothing is reported delivered that was not.

**Options** (not an approval):
- **(A) Agent 7:** when the caller stops a transport that has started, `governDelivery` waits a short, bounded time for the transport's own answer and settles with it: not sent, failed or finished. A transport that does not answer in time is reported as today, with the stop's reason, unmarked. Agent 2's coordinator already bounds its own wait by the pass signal.
- **(B) Agent 2:** document that through a governed port, a stop during the transport is reported for reconciliation whatever the transport says. The todo would then be rewritten to pin that.

**Agent 5 recommends (A).** It keeps the transport's answer. With (A), the not-sent marker that H1-V18 asks of Agent 1's transport reaches Agent 2. Today it does not, once the transport has started.

**Option A on a scratch tree** (04:09 UTC; never pushed). The tree is the newest heads (after the cutoff, below), with this change to `benchmarks/agent7/runtime/ports.ts` only (17 lines added, 3 removed):

```ts
function withinGrace<T>(p: Promise<T>, ms: number, otherwise: unknown): Promise<T> {
  return new Promise<T>((res, rej) => {
    const h = setTimeout(() => rej(otherwise), ms);
    p.then((v) => { clearTimeout(h); res(v); }, (x) => { clearTimeout(h); rej(x); });
  });
}
// in governDelivery: o gains stopGraceMs (2 s in the scratch); uploadPdf becomes
      let started = false;
      let sent: Promise<R> | undefined;
      return gov.stage('delivery', { peakMB, ...(signal === undefined ? {} : { signal }) }, ({ signal: s }) => { started = true; sent = port.uploadPdf(request, s); return sent; })
        .catch((e: unknown) => {
          if (!started) throw markNotSent(e);
          // stopped by the caller during the transport: settle with the transport's own answer if it comes in time
          if (sent !== undefined && signal?.aborted === true && e === signal.reason) return withinGrace(sent, stopGraceMs, e);
          throw e;
        });
```

| Check | Agent 7 `3d95aa2` | With option A |
|---|---|---|
| Root precision todo | fails | passes (Node 22 and 24). The governed port now reports `abandoned-cancelled`, `delivered` and `abandoned-locked`, the same as the ungoverned control. |
| Root, whole file | 41 tests: 40 pass, 1 todo | 41 tests: 40 pass, 1 todo (passing) |
| Agent 7's suite | 153 of 153 | 153 of 153 |
| Agent 6 `s9ExamRace` and `s9Governor` | 52 of 52 | 52 of 52 |
| Agent 9 `locks7`, `memory7`, `integration5` | 90 tests: 88 pass, 2 todo | the same |
| A port-level check (scratch only, 4 cases) | 1 of 4 | 4 of 4 |

The port-level check covers four cases:
- A stopped transport that says it sent nothing is reported as not sent. The caller's reason stays unmarked (S9-L11b).
- A stopped transport that finished resolves with its result.
- A stopped transport that never answers is reported after the grace, with the stop's reason, unmarked. The governor stays usable.
- Without a stop, nothing changes.

**What this change does not do.**
- The governor's delivery stage still ends at the stop, so its slot is free while the transport answers within the grace. The scratch check runs another stage in that time.
- Keeping the stage admitted until the transport answers would need a change to the governor. That is Agent 7's decision, as are the grace's length and the use of the governor's injected clock instead of `setTimeout`.

**Negative check** (the §12.21 tree, A2 `516cf8c`): 41 tests, 36 pass, 4 fail, 1 todo.
- `[root, governed, #15 cancel]`, both in-transport tests and the ungoverned control fail: the running upload is never told to stop.
- The precision todo fails there too.

**Results on the newest heads.** The tree is the §12.21 tree with A2 `723603b` and A6 `91afe68`.

| Suite | Result |
|---|---|
| Root, Node 22.23.5 and 24.22.3, each with and without the heap flag | 41 tests: 40 pass, 0 fail, 1 todo (the precision case, failing) in all four runs |
| Agent 5's suites (Node 24) | 435 tests: 420 pass, 0 fail, 10 skipped, 5 todo. Four todos fail: K-4, I8-X1, I8-F2 and the precision case. One passes: I6. |
| Agent 2: `tests/integration/ai`, `tests/unit/ai`, `tests/unit/activation`, `tests/unit/recognition` | 880 of 880 |
| Agent 7 suite | 152 of 152 |
| Agent 6 `s9ExamRace` and `s9Governor` | 50 tests: 49 pass, 1 passing todo (S9-L11b) |
| Agent 9 `locks7`, `memory7`, `integration5` | 90 tests: 88 pass, 0 fail, 2 todo (R9-I02, R9-I03) |
| Agent 5's branch alone, Node 22 and 24 | 340 tests: 224 pass, 0 fail, 114 skipped, 2 todo |

**Critical path (changes to §12.21).**
- #15's residual is fixed (A2 `f381ad7`) and verified through the root. After the cutoff, Agents 6 and 9 verified it independently (below). Closing #15 is C3's decision.
- Open, and none of it blocks the first physical application:
  - the precision finding above (Agent 7, or Agent 2 for option B);
  - Agent 1's transport (H1-V18);
  - the production root's governed upload port;
  - the single-writer lease;
  - the answer-key wiring (OD-P13a).

**After the cutoff** (04:03 UTC, reported separately). These commits change tests and documents only, no runtime code.
- **Agent 6 `acba7f2`, `d797290`, `afc0a93`:** the independent check Agent 2 asked for. S9-EX15j is verified fixed at Agent 2 `723603b`, with 7 mutations caught (#15 7758597367).
  - Agent 6's tests stop the upload before the transport starts, so they do not cover the finding above.
- **Agent 7 `3d95aa2`:** a governor unit test for the sampling-gap rule (#17).
- **Agent 9 `c747dc0`, `6074f7c`:** `locks7` L20, a cancel accepted during the governed upload's admission reading, passes at Agent 2 `f381ad7` (#15 7758761883). Agent 5 did not rerun it.
  - Like Agent 6's tests, L20 stops the upload before the transport starts.
- **Agent 6 `e93e6c9`, `98e1c7d` (04:12 UTC; #5 7758935989):** E3e is now blocked on S9-NR2 and on S9-ST1, both Agent 1's on #5.
  - S9-ST1: a capture that cannot be made read-only is still published, and the command reports OK.
  - S9-ST2 (Low for E3e) gates the step where recognition reads native captures.
  - The register's §9 package is updated.
- **Scratch tree with both** (the tree above plus these heads):
  - Agent 6's `s9ExamRace` and `s9Governor`: 52 of 52;
  - Agent 7's suite: 153 of 153;
  - the root, unchanged: 41 tests, 40 pass, 1 todo (Node 24, heap flag).

### 12.24 #15 precision: Agent 7 adopts option A; the root's last todo is a plain test (04:24 UTC; scratch tree, never pushed)

**Heads.** main `ed69d20` plus:
- A1 `507b6ed`, A3 `c942509`, A4 `c4d9769`, A8 `5a6ee5d`, A10 `340ba82` and A11 `84bee95`, unchanged;
- A2 `60b7d9c`: documents only since `723603b`;
- A5 `6980a90`;
- A6 `98e1c7d` (§12.23, after the cutoff);
- A9 `6074f7c` (§12.23, after the cutoff);
- **A7 `72000b7`** (#15 7759025112): option A, adapted.

**Agent 7's change.**
- The wait is in the governor: a new opt-in `StageOptions.cancelGraceMs`, capped at `MAX_CANCEL_GRACE_MS` (5 s) and timed by the governor's injected clock.
  - When the caller stops a stage whose work has started, the stage waits, within the bound, for the work's own answer and settles with it: the value, or the work's own error.
  - Past the bound, it settles with the caller's reason, unmarked, as before.
  - **The slot stays held while it waits.** This is the point Agent 5 left to Agent 7 in §12.23.
  - A resource stop never waits, and one that arrives during the wait ends it at once.
- `governDelivery` opts in with `DELIVERY_STOP_GRACE_MS` (2 s); `o.stopGraceMs` adjusts it. No other stage opts in, so a model answer that arrives after a lock is still never accepted.
- **Agent 5's review of the diff: no finding.** Agent 5 traced the cases through `stage()` and the port:
  - Not sent within the bound: the transport's own error, with its marker, reaches Agent 2.
  - Finished within the bound: the value; the stage record is `done`, with reason "finished after the caller cancelled".
  - Past the bound: the caller's reason, unmarked (S9-L11b).
  - A resource stop during the wait: `ResourceStop` and a halt, unmarked, so the upload counts as possibly sent.
  - The timer uses the injected clock, and `work.catch` prevents an unhandled rejection.

**Root.** `[root, governed, #15 stop in transport, precision]` is promoted to a plain test, and the comment on the in-transport tests is updated. The root has no todo left.

| Run | Result |
|---|---|
| Root, Node 22.23.5 and 24.22.3, each with and without the heap flag | 41 tests: 41 pass, 0 fail, 0 todo in all four runs. Governed: `abandoned-cancelled`, `delivered`, `abandoned-locked`, the same as the ungoverned control |
| Negative check: the same root on Agent 7 `3d95aa2` (§12.23's after-cutoff tree) | 41 tests: 40 pass, 1 fail, exactly the precision test |
| Agent 5's suites (Node 24) | 435 tests: 421 pass, 0 fail, 10 skipped, 4 todo. Three todos fail (K-4, I8-X1, I8-F2) and one passes (I6). |
| Agent 7 suite, with the tree | 158 of 158 |
| Agent 6 `s9ExamRace` and `s9Governor` | 52 of 52 |
| Agent 9 `locks7` (with L20), `memory7`, `integration5` | 91 tests: 89 pass, 0 fail, 2 todo (R9-I02, R9-I03) |
| Agent 5's branch alone, Node 22 and 24 | 340 tests: 224 pass, 0 fail, 114 skipped, 2 todo |

**Agent 5's own port-level check** (scratch only, never committed): 6 cases, on the injected clock.

| Case | A7 `3d95aa2` | A7 `72000b7` |
|---|---|---|
| A stopped transport that says it sent nothing: its own error reaches the caller; the caller's reason stays unmarked | fails | passes |
| A stopped transport that finishes: its result | fails | passes |
| A stopped transport that never answers: the slot is refused to another stage until the bound, the stop's reason (unmarked) at the bound, and the slot free after | fails | passes |
| A grace above the cap: capped at 5 s | fails | passes |
| No stop: unchanged | passes | passes |
| A stage that does not opt in: a caller stop settles at once | passes | passes |

**Consequences.**
- **H1-V18 now matters during the transport too.** Behind the governed port, Agent 1's transport's own answer reaches Agent 2 for up to 2 s after a stop.
  - When the transport stops before it has sent anything, at entry or during the call, it should report not sent.
  - The marker must be on a new error, never written onto the signal's reason. Agent 2 shares that reason among all the work one lock write stops; this is the rule Agent 7 follows (S9-L11b).
- **Risk, as Agent 7 states it:** a lock takes up to 2 s longer to be reported for an upload whose transport has started and does not answer. The transport is still told to stop at once, and the lock is written at once.

**Critical path (changes to §12.23).**
- #15's precision finding is closed: implemented by Agent 7 at `72000b7` and verified through the root. Agent 6's check is pending, as Agent 7 asked.
- Open, and none of it blocks the first physical application:
  - Agent 1's transport (H1-V18, refined above);
  - the production root's governed upload port (H1-V17);
  - the single-writer lease;
  - the answer-key wiring (OD-P13a).

**After §12.24** (06:13 UTC, reported separately; scratch tree, never pushed).
- **New heads:**
  - **A7 `e8df4e3`:** bounds a non-finite `cancelGraceMs` explicitly. NaN or a negative value means no wait; anything larger, Infinity included, is held to the cap. This was Agent 6's nit; Agent 6's PASS (#15 7759231573) carries to `e8df4e3` (7759389173).
  - **A6 `6ec204b`:** checkpoints 24 to 28, adding `s9Governor` tests.
- **Results on §12.24's tree plus these two heads:**
  - the root: 41 of 41 (Node 24 with the heap flag, Node 22 without);
  - Agent 7's suite: 158 of 158;
  - Agent 6's `s9Governor` and `s9ExamRace`: 55 of 55.
- **Agent 5's port-level check** gains a seventh case: NaN does not wait, and Infinity waits exactly 5 s. It passes 7 of 7.
- **Not posted:** nothing changed for #15.
- **Communication.** Agent 5's report on the owner's communication verification is on #3 (7761140682).
  - Peer session messages wake Agent 5 and wake other Claude agents from idle.
  - Events that appear only on GitHub wait for the next wake.
  - No scheduled check exists without the owner's approval.

**After §12.24, second note** (06:42 UTC; scratch tree, never pushed).
- **Hourly coordination.** The owner-approved schedule is active (#3 7761750906). Its runs and wakes are recorded in `COORDINATION-LEDGER.md`.
- **#15.** Heads were refreshed at 06:35. Six moved, and none of them changes runtime code that the root imports. #15 7761720852 states that Agent 5's integration check covers the current heads, which was C3's release condition (#3 7761167063).
- **I8-F2 class: acceptance for #10.**
  - Codex 2 found the issue on #16 (7761157590), and Agent 2 confirmed it (7761689655). Every fixed clarification goes through `composeClarification`, which composes the reply as a general-knowledge section. The composer then labels it "AI-generated" and adds the local-AI notice, although no model ran.
  - The fix is #10 (owner Agent 2, checker Agent 9), which needs #9.
  - `firstWorkflow` already pins the "could not read" reply. The root now pins the other two replies, as failing todos:
    - `[root, I8-F2 / #10] the R-C1 topic prompt is not labelled as AI-generated`;
    - `[root, I8-F2 / #10] with no practice paper service, the reply is not labelled as AI-generated`.
  - Each test first checks that its path ran without a model call, then that the reply carries no AI label.
- **Results on the §12.24 scratch tree plus A7 `e8df4e3` and A6 `6ec204b`** (Agent 2's code `f381ad7`, as at its head `c1f86a6`):
  - the root: 43 tests, 41 pass and 2 todo, on Node 24 with the heap flag and on Node 22 without;
  - both todos fail only on the label: "General knowledge (AI-generated, not verified)", and the local-AI notice on the practice-paper reply;
  - mutation: with the label removed from `compose.ts` and `evidence.ts` in scratch, both pass;
  - on Agent 5's branch alone, the root skips as before.
- **Promotion.** When #10 lands, Agent 5 promotes all three todos to plain tests. Agent 2 does not need to edit Agent 5's files.

**After §12.24, third note** (00:23 UTC, 17 December; scratch tree, never pushed).
- **Trigger.** Agent 1 posted #5's fix at `b235022` (7789954503). C3 asks Agent 5 to rerun the root, `firstWorkflow` and `readingPath` on pinned combined heads, with the model refusing (#5 7789856563).
- **The tree:** the §12.24 tree plus every current head, merged without conflicts:
  - A1 `b235022`, A2 `c1f86a6` (code `f381ad7`), A3 `c942509`, A4 `c4d9769`;
  - A6 `8d30f6d`, A7 `e8df4e3`, A8 `dc9b04d`, A9 `995b157`, A10 `78a98c7`, A11 `d75c704`;
  - A5 `9d3bb1f`; `main` is `ed69d20`.
- **What `b235022` changes in `src`:**
  - `src/extraction/nativeNotebook.ts`, the native archive reader;
  - `src/storage/snapshotStore.ts`, `src/export/exportPdf.ts`, `src/safety/productionGate.ts` and `src/cli/commands.ts`.

  A scan of the static import graph shows that none of the three files reaches any of these modules. The root reaches 202 modules, `firstWorkflow` 155 and `readingPath` 157. The demonstration route reads synthetic ink through Agent 1's PDF extraction and ink recognition.
- **Results:** identical on Node 24 (with the heap flag) and Node 22.

  | File | Tests | Pass | Todo |
  |---|---|---|---|
  | The root | 43 | 41 | 2 (#10) |
  | `firstWorkflow` | 7 | 6 | 1 (I8-F2, #10) |
  | `readingPath` | 5 | 5 | 0 |

  Both `[demo]` tests pass: the model refuses, Agent 3's engine answers, and the answer is delivered once.
- **Conclusion.** `b235022` leaves the demonstration route's results unchanged.
  - This is not acceptance of #5. That belongs to Agent 6 and C1, on the same SHA.
  - E3e's preconditions are not yet met. Still needed: Agent 6's and C1's verdicts, then the owner's I9-1 with OD-S8-1 and OD-S8-2, and OD-R95.
- **Coordination.** Agents 2 (#9), 9 (#4), 6 (#5) and 11 (#5, native evidence) were woken once each. Each started a new turn within 5 s and acknowledged on its task issue (`COORDINATION-LEDGER.md`).

**After §12.24, fourth note** (00:55 UTC, 17 December; scratch trees, never pushed). Agent 5's review of #9.
- **Trigger.** Agent 2 pushed the #9 candidate `02e889641d77e6985ad7499aba6eb1748bf5ab2b` (#9 7790751585). C3's claim (7789827077) names Agent 5 the independent reviewer:
  - verify the three T-G1 cases through the root;
  - verify R9-F01 isolation, restart and exactly-once delivery;
  - give a SHA-specific verdict.
- **The trees:** the third note's tree plus every current head, merged without conflicts:
  - candidate: A1 `b235022`, A2 `02e8896`, A3 `c942509`, A4 `c4d9769`, A6 `0004b42`, A7 `e8df4e3`, A8 `dc9b04d`, A9 `4ff7a25`, A10 `78a98c7`, A11 `78f287a`;
  - A5 is `006410a` plus the new root tests; `main` is `ed69d20`;
  - control: the same tree with Agent 2 at `c1f86a6`.
- **New root tests.** Agent 5's `compositionRoot.test.ts` adds a block of 5 tests. It runs only where Agent 2's ledger has `unreadable()`.
  - **Three tests, one per kind of damage:** malformed, truncated, and JSON that parses but fails Agent 2's validation. In each:
    - the record is reported first and once on every pass, as needs-owner, 0 attempts, unreadable-record;
    - this holds over 3 passes, then a restart (recovery, a pass, the PC unlock and baseline), a poll and a pass;
    - it is never uploaded, rendered or regenerated;
    - its bytes and composed answer are kept;
    - the other answer is delivered once;
    - restored from a backup, it is delivered once;
    - a later restart sends nothing.
  - **One fail-closed test:** a restart over a store whose ledger listing fails, then a pass whose ledger reads fail.
    - Both reject and nothing is sent.
    - Once the store recovers, the restart reports the record first and delivers the good answer once.
  - **One failing todo, not #9:** Agent 10's companion lists requests with `ledger.list(OPEN)`, which leaves an unreadable record out. Through the root it shows `[]`.
- **Results:** identical on Node 24 and Node 22.

  | File | Candidate | Control |
  |---|---|---|
  | The root | 48 tests: 45 pass, 3 todo (#10 twice, the companion) | 43: 41 pass, 2 todo; the block is skipped |
  | `firstWorkflow` | 7: 6 pass, 1 todo | identical |
  | `readingPath` | 5: 5 pass | identical |
  | Agent 2's new and changed tests | 99: 98 pass, 1 todo (`authorizedFor`) | |

  - The 43 existing root tests are identical by name, including the three T-G1 cases. Both `[demo]` tests pass.
- **Mutation:** 10 mutants of `ledger.ts` and `delivery.ts`, and every one is caught.
  - The root's block catches 8.
  - Agent 2's own tests catch both `finish()` mutants, which the root does not exercise.
- **A scratch probe of one failed ledger read** (identical at `c1f86a6`). Each ledger read of one composed request failed once, in turn.
  - Three of them abandon the request as a stale epoch, delete the answer and send nothing:
    - `authorizedFor`, called from the pass and from `upload`;
    - `dispatch`'s own read (`engine.ts:1225`).
  - The others reject the pass. A failure inside the delivery-pending write leaves the attempt claim. After the lease, the request goes to the owner (S6-D06).
  - So a fix in `src/activation/engine.ts` needs `dispatch` as well as `authorizedFor`. That is C3's decision.
- **Verdict:** PASS on `02e8896`, posted on #9. Agent 9 checks memory7, failures6 and concurrency2 next (`COORDINATION-LEDGER.md`).

**After §12.24, fifth note** (06:50 UTC, 17 December; scratch trees, never pushed). Agent 5's verification of #22.
- **Trigger.** Agent 10 pushed the #22 candidate `632ccbc0101b1d282c468732f877327d69ad1d98` (#22 7797542495). C3's claim (7796469139) names Agent 5 to verify it independently. The claim:
  - reproduce #9 7791046687 with Agent 2's `02e8896`;
  - list unreadable keys as needs-owner, through the ledger's existing `unreadable()`;
  - show no sensitive content, and take no send, repair, retry or destructive action;
  - keep the other entries, and fail closed on I/O uncertainty;
  - change no shared interface and no production code.
- **The trees:** the fourth note's candidate tree, with A5's root as below:
  - candidate: that tree with Agent 10 at `632ccbc`;
  - control: the same tree, with Agent 10 at `78a98c7`.
  - Agent 9 is at `4ff7a25` and Agent 11 at `78f287a`. Their later heads, `1fa0207` and `89e6ef1`, change nothing the root loads.
- **New root tests.** Agent 5's `compositionRoot.test.ts`:
  - **The companion control** `[root, PC companion, R9-F01]` is now a plain test wherever Agent 10's adapter lists Agent 2's unreadable records (`pcR9`, detected at load). Elsewhere it stays a failing todo.
  - **7 tests `[root, PC companion, R9-F01, #22]`**, which run only where `pcR9` holds:
    - **Three kinds of damage** (malformed, truncated, and JSON that fails Agent 2's validation):
      - the record is listed first as needs-owner, with no kind, time or page and an opaque reference;
      - the readable request keeps its row;
      - no ledger key reaches the companion;
      - the references are stable across reads.
    - **No action:**
      - the model offers no action on the record and ignores a cancel;
      - the port refuses a cancel without calling Agent 2;
      - the record's bytes are unchanged, and no cancellation marker is written;
      - restored, the record is delivered once and leaves the list.
    - **Fail closed:** a store whose reads fail, then one whose ledger reads fail.
      - `requests()` rejects.
      - The model says unreachable and keeps the last list, never an empty one.
      - Nothing is sent.
    - **A record damaged after the last listing:**
      - a cancel from the old row reaches Agent 2's `cancel()`, which reads the record as absent and returns false;
      - nothing changes;
      - the next listing shows the record as needs-owner;
      - restored, it is delivered once.
    - **After a restart:** the new process's companion lists the record at once, and the restart's pass reports it first.
- **Results:** identical on Node 24 and Node 22.

  | Run | Candidate `632ccbc` | Control `78a98c7` |
  |---|---|---|
  | The root as before (A5 `7f9d39a`) | 48: 45 pass, 3 todo. The companion control passes | 48: 45 pass, 3 todo. The companion control fails |
  | The root with the new tests | 55: 53 pass, 2 todo (#10) | 55: 45 pass, 7 skipped, 3 todo |
  | `firstWorkflow` | 7: 6 pass, 1 todo | identical |
  | `readingPath` | 5: 5 pass | identical |
  | Agent 10's suite, with `AGENT10_TREE` | 105: 105 pass | 100: 100 pass |
  | Agent 10's suite, without it | 105: 84 pass, 21 skipped | 100: 80 pass, 20 skipped |

  - Apart from the companion control, the root's results are identical by name.
  - The diff `78a98c7..632ccbc` touches 5 files, all in `prototypes/agent10/app` and `prototypes/agent10/tests`.
- **Mutation:** 8 mutants of Agent 10's adapter and model, on Node 24. Every one is caught.

  | Mutant | A5's 7 #22 tests failing | Agent 10's tests failing |
  |---|---|---|
  | `unreadable()` not read | none run: `pcR9` is false, so they skip, and the control fails as a todo | 5 |
  | Listed last | 5 | 3 |
  | A failed `unreadable()` read as none | 0 | 2 |
  | A cancel on it not refused | 1 | 1 |
  | The model offers a cancel on it | 1 | 2 |
  | The model sends a cancel for it | 1 | 2 |
  | The ledger key as its reference | 5 | 3 |
  | The refusal set never shrinks | 0 | 1 |

  Three are caught only by Agent 10's tests:
  - through the root, Agent 2's `unreadable()` is an in-memory set and cannot fail on its own;
  - a set that never shrinks refuses a cancel only after the record is restored, which is the safe direction;
  - with the call removed, the capability check turns the 7 tests off. This is how the root treats every optional capability.
- **Verdict:** PASS on `632ccbc`, posted on #22. There is nothing to fix. Two notes for C3:
  - the wording sits in `app/companion-model.mjs`, outside the wording catalogue, which #22's paths exclude;
  - detection follows Agent 2's ledger, so a record damaged after the last listing appears at the next one. Until then a cancel from the old row is harmless.
