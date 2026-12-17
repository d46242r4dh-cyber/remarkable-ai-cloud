# I9: critical application integration (cutoff Q)

Agent 5, integration lead. Synthetic data only.
- **Ruled out by the owner's restrictions:** tablet contact, physical tests, merges, contract
  changes, new dependencies and model downloads.
- **Approved decisions** are those in [DECISION-REGISTER.md](DECISION-REGISTER.md) (W0: D1–D11, R1,
  R2).
- **The W1 store handoff** is [W1-HANDOFF-AGENT1.md](W1-HANDOFF-AGENT1.md).

## 1. Cutoff Q

All branches were fetched on 2026-12-15. Two changed since cutoff P:

| Agent | P | Q | Change |
|---|---|---|---|
| A1 | `32a2c4b` | `8cc92cc` | E3c: the real-handwriting run. E3c-R: the failure investigation, raster-skeleton fallback and writing-order estimate. Docs. The confirmed checkpoint is `8c838ea`; `8cc92cc` changes only docs |
| A11 | `3c8ee28` | `5ae2b40` | Docs only: the template-ink filter is blocked from production (R1) |

**Unchanged since P:**

| Branch | Head |
|---|---|
| main | `ed69d20` |
| A2 | `109d12a` |
| A3 | `bdbf998` |
| A4 | `29175a8` |
| A6 | `9fa979a` |
| A7 | `3ab63b5` |
| A8 | `ee909b9` |
| A9 | `cc382e7` |
| A10 | `ab0592f` |

**Combined tree:** main plus all eleven heads and Agent 5's branch, merged in a disposable scratch
worktree with no conflicts. It was not pushed.

## 2. Readiness of the first-version pipeline

"Integrated" means real code that runs end to end in the combined tree on synthetic data
(`tests/integration/agent5/firstWorkflow.test.ts`). None of it is on `main` or has run on Windows,
the tablet or real ink.

| Stage | Production code at Q | In the end-to-end test | Missing |
|---|---|---|---|
| Notebook retrieval | A1 `src/device/` listing and PDF export, and the snapshot store (Windows-only) | Mock device; A1 E3a extraction of a synthetic PDF; Agent 5 stand-in S2 | `DeviceClient`; native pen strokes (E3e, needs the owner's approval) |
| Handwriting recognition | A2 region classifier, helper protocol and ensemble (integrated). A1 E3b Windows ink engine (development tooling) | Fake helper behind A2's `HelperTransport` | The helper process (P1–P6). **A viable path for real ink:** on PDF exports the engine reached 3.7%, and 44.4% at best (§3, I9-R2) |
| ANSWER validation | A2 command detector, ledger, lock with epochs and one lock operation at a time (integrated) | Real | D4 confirmation; D5 hold |
| Question interpretation | A2 context (integrated) | Real | — |
| Deterministic reasoning | A3 solvers (integrated) | Real | — |
| AI response | A2 chatbot and answer flow (integrated) | Stub model | `LlmProvider` (A1, D6); D7 |
| PDF generation | A2 composer and `renderResponsePdf` (integrated) | Real; opened by A1's PDF reader | F-R1 and F-R8 fixes |
| Tablet delivery | A2 delivery coordinator with reconciliation (integrated) | Mock device | `DeviceClient` upload and reconcile (A1) |
| Persistence | A2 over `PrivateStore` | Memory mock | Production `PrivateStore` (A1, W1) |
| Composition root | — | The test's own wiring | Root (A2 with A1, W5) |

**Verdict.**
- **What works:** the logic from ANSWER validation to the delivered PDF works end to end in the
  combined tree.
- **Why the application cannot run yet:**
  - six production pieces are missing: the store, the device client, the helper process, the model
    provider, the composition root, and the D4 and D5 paths;
  - recognizing real handwriting from PDF exports is not viable.

## 3. Incompatibilities found at Q

| ID | Between | What happens | Evidence | Owner | Severity |
|---|---|---|---|---|---|
| **I9-R2** | A1 PDF export and the E3b online recognizer | The export carries filled outlines, not pen strokes, and lists strokes newest first. Accuracy was 3.7%, 44.4% at best; the engine's own best alternative reached 51.9%. The target is 90% | A1 E3c and E3c-R, local and owner-verified (`docs/E3C-REAL-RECOGNITION.md` §4, §10) | A1 (E3e), owner | **Critical:** no real-ink path |
| **I9-R1** | A2 route H and native strokes (E3e) | `regions.ts` sorts a line's strokes by left edge, so a stroke written last reaches the helper second (`[0,6,1,…]`). The writing order that native strokes carry would be lost before the online recognizer. Point direction is kept | `tests/agent5/compat/a2strokeorder.compat.test.ts`: the control passes; the order todo fails | A2 | **High:** blocks measuring E3e through the product path |
| **I9-R3** | Device contract and native strokes | `NotebookPage.strokes` says nothing about stroke order, point order, native coordinates, or pages that extend beyond 1872 | Contract text; E3c-R | A1 (text), A2 | Medium: CC-1b (§5) |
| **I9-R4** | A1's adapter and D1 and D3 (latent) | `composeRecognition` emits boxes in PDF points (`toBBox`, no scale) and its own ANSWER `commands`. They pass `isRecognitionResult` silently | Code at `8c838ea` (`inkRecognition.ts` 342, 391) | A1 | Low: the adapter is not on route H and must not be wired in |
| **I9-R5** | A1 E3a correction detection and real exports (latent) | Correction detection takes drawing order as writing order; real exports draw newest first | A1 §10.5 (known, not fixed) | A1 | Low: not used on route H (A2's strike detection is geometric) |
| **I9-R6** | Resources | The recognizer process peaked at 186.6 MB and Node at 79 MB. The PC had 0.7–1.7 GB available. The model's footprint at 4096 tokens is unmeasured | A1 E3c §5, §9 | A7 to verify; A1 runtime | Medium: PIR-1 and PIR-2 (D11) |

**Not defects: test expectations that contradicted approved decisions, now aligned.**
- `a2.compat` #24b and #36a–#36c followed the reference model. They now follow D9 (OD-1, OD-8):
  - a cancelled pass leaves its entry for the next pass, which delivers it once;
  - a corrupted stored response goes to `needs-owner` and is never uploaded.
- `store.compat` refs 40 and 41 now follow CC-2 (D2), with an `A5_STORE_ADAPTER` hook. Against a
  scratch store that meets CC-2 every case passes. A deliberately broken one fails 4 cases.
- The positive control of `a2polling` D-01 was split in two:
  - the safety part passes;
  - a page first seen after the unlock is answered only with trusted page-count evidence. Both
    outcomes run, with and without the evidence.

## 4. Combined test results at Q

**Full suite.** The combined tree (main, all eleven heads and Agent 5 `4a39405`), on Linux with
Node 24, running every `tests/**/*.test.ts` one file at a time.

| Class | Tests | Detail |
|---|---|---|
| All | 4,967 | 4,657 pass, 126 fail, 144 skipped, 40 todo, 0 cancelled. At P: 4,944 tests, 4,634 pass, the same 126 fail |
| **New integration failures** | **0** | The 126 failing tests at Q are exactly those failing at P |
| Windows-dependent (baseline) | 117 | Agent 1's storage refuses a non-Windows platform or a root that is not a drive path: storageRoot 38, snapshotStore 30, exportPdf 28, remediation1c7a 5, experimentRun 5, productionGate 5, cliCommands 5, codeLocation 1. `main` alone fails 100 tests in these files on Linux. They run on Windows at step 1 (§7) |
| Cross-head baseline | 9 | Agent 9 endurance (endurance3 8, endurance2 1): CAS tokens are never removed (I8-X1; blocker #14) |
| Agent 1's tests since P | 22 new; 1 file changed | e3cReview 9, skeleton 8, writingOrder 5, strokeReconstruction 21: all pass |

**Focused integration run.** The same tree with `A5_IMPL_A1` to `A5_IMPL_A4` set: the end-to-end
test and every compatibility suite.

| Run | Tests | Pass | Fail | Skipped | Todo |
|---|---|---|---|---|---|
| Before the I9 alignment | 155 | 133 | 5 | 10 | 7 |
| After | 162 | 147 | **0** | 10 | 5 |

- **The 5 failures** were the outdated expectations in §3, not product defects.
- **The 5 todos left:**
  - I9-R1 (A2);
  - I8-F2 (A2);
  - D-10, the mock's upload deduplication (main);
  - the plausible LOCK AI (OD-4, now D5; A2);
  - the generated-response marker, which has no contract field. It passes as a todo.
- **The 10 skips:**
  - 4 store cases wait for the P2 store (OD-2);
  - 3 wait for Agent 9's crash kit (D2);
  - 2 need a file-backed store (`A5_STORE_ADAPTER`);
  - K-7 #4c waits for a page count in the export (D8).
- **Store cases against scratch adapters:**
  - a store that meets CC-2: 14 pass, 0 fail;
  - a broken one: 4 fail, so the tests discriminate.

**What is integrated and what is mocked** (the end-to-end test):
- **Integrated:** the real code of three owners, running together.
  - A1: E3a extraction of a synthetic tablet PDF, and the PDF reader that opens the delivered
    response.
  - A2:
    - region classification, the helper wire protocol and the ensemble;
    - recognition validation, command detection, the activation engine, the ledger and the lock;
    - context, the chatbot and answer flow;
    - composition, PDF rendering, and delivery with reconciliation.
  - A3: the solvers.
- **Mocked or absent:** each is a missing production piece. All the stand-ins are Agent 1's:

  | Stand-in | Production piece |
  |---|---|
  | S1 retrieval and S6 device | `DeviceClient` |
  | S2 converter | CC-1 and CC-1b conversion |
  | S3 helper | Helper with E3b and P1–P6 |
  | S4 model | `LlmProvider` |
  | S5 store | `PrivateStore` |
  | S7 identity | Keyed identity (D8) |

  D4 and D5 do not exist yet (A2).
- **Not testable here:** Windows runs, the tablet, real ink and the installed model.

## 5. Contract compatibility: the smallest necessary proposals

| Topic | Status at Q | Contract change |
|---|---|---|
| Recognition providers | Route H (D3): the engine is a helper behind A2's `HelperTransport`. The A1-002 `PageExtraction` stays internal to A1 | None |
| Alternative readings and confidence | The helper protocol carries candidates, each with a confidence. A2 keeps alternatives internally. E3b reports exactly 0.5 (Agent 8 H1); D4 confirms; thresholds unchanged | None |
| Bounding boxes | Page units (D1, CC-1 approved, not yet applied). Native strokes need the conversion rule extended | **CC-1b** (below) |
| Notebook and page identity | D8: keyed notebook identity; page identity within one snapshot. Native page ids may give stable page identity later | None now. Possibly after E3e evidence |
| Activation ledger keys | A2: derived from page-unit geometry and identity. They depend on CC-1 being applied before the first real run | None |
| Lock and unlock state | D5 hold, D10 single writer, OD-4b epochs | None |
| Response identity | `UploadRequest.requestKey`. The tablet has no idempotency, so reconciliation matters (D9); the mock's deduplication hides duplicates (D-10 todo) | None |
| Cancellation and reconciliation | D9, as implemented | None |
| Learning memory and storage | CC-2 (D2). Agent 4 routes plain keys through `encodeStoreKey` before study persistence (I8-K1). OD-9 open | None |

**CC-1b, for owner approval.** Comments only, in `src/contracts/device.ts` (content owner
Agent 1). It amends the approved, not yet applied CC-1 text (`DECISION-REGISTER.md` §2.1). No type
changes.
- It replaces the CC-1 comment on `Stroke.points`:

```ts
  /**
   * Points in page units: reMarkable 2 page coordinates, 1404 x 1872, origin at the top-left
   * corner, y increasing downwards, in the order the pen drew them. Points are converted from their
   * source (PDF points, or the tablet's native pen coordinates) only for a supported page: unrotated
   * and portrait, with page dimensions, aspect ratio and ink transforms that the producer has
   * validated against its documented supported set and tolerance. Such a page is converted with the
   * producer's documented mapping for that source (for PDF points, one factor for both axes,
   * k = 1404 / (page width in points)); a point outside the page by no more than that tolerance is
   * clamped to it. Any other page, including one whose ink extends beyond 1404 x 1872 by more than
   * that tolerance, is refused with an error and reported. Its geometry is never converted,
   * rescaled or clamped.
   */
```

  Against the approved CC-1 text, it changes three things:
  - it adds "in the order the pen drew them";
  - it names native coordinates as a second source, each source with its documented mapping;
  - it adds the case of a page that extends beyond 1404 × 1872.
- It extends the existing comment above `NotebookPage.image` and `strokes`:

```ts
  /**
   * A rendered page image (PNG bytes) and/or vector strokes, whichever the export provides.
   * Strokes are listed in the order they were written, oldest first. A producer that cannot
   * establish that order (a PDF export keeps no pen path, and its drawing order need not be the
   * writing order) estimates it and documents how.
   */
```

**Why CC-1b is needed.** I9-R1 and I9-R3: an online recognizer depends on writing order, and E3e is
the first source that has it. Without the rule, a later change of order or units would also change
the ledger keys (§5, "Activation ledger keys").

**A1-002: answers to Agent 1's coordination questions** (`docs/E3-PLAN.md` §10;
`E3C-REAL-RECOGNITION.md` §7.3):
1. **Who consumes recognition results?** Agent 2, on route H (D3). Agent 2's ensemble produces the
   `RecognitionResult`. Agent 4 consumes Agent 2's results later. The adapter's own
   `RecognitionResult` is not consumed.
2. **LaTeX for mathematics?** Not in the first version. The helper returns every region as text
   (Agent 8 H2). The contract carries text; a LaTeX field would be a separate proposal.
3. **Acceptable confidence threshold?** Unchanged: ANSWER 0.9, LOCK AI 0.9, UNLOCK AI 0.95, question
   0.6. E3b's 0.5 goes through D4 confirmation, and the D5 hold applies to LOCK AI.
4. **Does recognition feed the Ollama transport?** Only through Agent 2's answer flow:
   - the question as read and confirmed (D4);
   - through the `verified-local` provider (D7).

   Raw recognition output never reaches the model directly.
5. **Bounding-box convention:** page units (D1), not PDF points.
6. **ActivationEvent from `ComposedPage.commands`:** no. Agent 2's detector is the only path to an
   activation (D3).
7. **`math-context` against strict:** Agent 2's choice. It does not matter on route H.
8. **Where tooling outputs live:** recommended:
   - recognition tooling outputs stay beside the data folder, as Agent 1 does;
   - product recognition stays in memory only (OD-P1f-10).

## 6. Blocker register: one prioritized list at Q

**First** blocks the first working version, **Use** blocks student use, and **Later** blocks release
only. Every acceptance test named exists, except where it says "new".

| # | Blocker | Owner | Severity | Required fix | Depends on | Acceptance test |
|---|---|---|---|---|---|---|
| 1 | Real handwriting is not recognizable from PDF exports (I9-R2) | A1, owner | First, critical | E3e: native pen strokes of the E2 test notebook through the USB web interface, then the existing Windows ink adapter on the true strokes. If it still falls short, E3d needs a new decision (D6 forbids downloads) | Owner approval of E3e; #4 | A1's re-score against the same owner transcription, through A1's adapter and through route H; Agent 8 `e3bAcceptance.ts check` |
| 2 | No production `PrivateStore` | A1 | First | [W1-HANDOFF-AGENT1.md](W1-HANDOFF-AGENT1.md) | Step 0 comments | `s7StoreKit`; A2 I-2, I-3, I-8 on the real store; Agent 9 crash kit (new); `store.compat` with `A5_STORE_ADAPTER` |
| 3 | No `DeviceClient`: native export, CC-1/1b conversion and refusal, keyed identity, trusted page count, upload `not-sent`, reconcile | A1 | First | W2 | #1, CC-1b, D8 | End-to-end test with stand-ins S1, S2, S6 and S7 replaced; `a2polling` page-count cases with real evidence; Agent 9 E2E-1..5 |
| 4 | Route H sorts strokes by position (I9-R1) | A2 | First, high | Keep the producer's order for a `strokes` helper | CC-1b | `a2strokeorder` todo becomes a plain test |
| 5 | No helper process with the E3b engine | A1 | First | Helper behind `HelperTransport`, with P1–P6 | #1; Agent 6 review; D11 | Agent 6 final review; A8 `e3bAcceptance.ts check`; end-to-end test with stand-in S3 replaced, on Windows |
| 6 | No D4 confirmation and no D5 hold | A2, A1 (PC command), A10 (wording) | First | Hold a possible command; confirmation bound to command, question and document version; persistent LOCK AI suspension with PC-only unlock | Q1 | End-to-end `[I9] … 0.5` stays passing; a confirmed-path test (new, A2); `a2activation` OD-4 todo becomes plain; Agent 6 workflow gate |
| 7 | No `LlmProvider`; `verified-local` and the digest check | A1, A2 | First | W4 with D6 and D7 | #10; Q2 | A2 conformance kit; Agent 6 `s6LocalAiAcceptance`; register §3 tests (new, A2) |
| 8 | No composition root | A2 with A1 | First | W5: recover, then deliver; scope check; baseline sweep; change detection | #2, #3, #5, #7 | End-to-end `workflow()` on the real root; E2E-1..5; `s7Workflow` |
| 9 | F-R1: ✓ and ✗ print as `?`. F-R8: command lines are neutralized only during composition | A2 | First (before physical delivery) | Glyph conversion; neutralization inside `renderResponsePdf` | — | Glyph probe; Agent 10 `rem09-command-line` |
| 10 | PIR-1 and PIR-2 not implemented (with I9-R6) | A1 (runtime), A8 guard, A7 verifies | First (before intensive runs) | Measured paging gate; in-step memory stop below 300 MB | — | Agent 7 verification; no `--paging-unobserved-ack` for these runs |
| 11 | I8-F2: the fixed "could not read" reply is labelled AI-generated | A2 | Use | Source label | — | End-to-end todo |
| 12 | Agent 9's open todos (R9-C01 ×3, C02, C03, W3 strict, C05, I01 label, R01, X01–X04, E01); question gap not calibrated | A2 | Use | As filed by Agent 9 | — | Agent 9 suites |
| 13 | Agent 8 R8.5: a LOCK AI or UNLOCK AI is missed when the capital I has a separate top bar (39 of 99 synthetic cases); crossed-out ink; mr-201; superseded requests | A2 | Use | As filed | #1 (for real ink) | Agent 8 fixtures |
| 14 | CAS tokens never removed; endurance bound | A2, then A9 | Use | Token retention; re-baseline | — | Agent 9 endurance (9 known failures) |
| 15 | OD-10 evidence labels | A3 (owner decision) | Use | As decided | Owner | Agent 5 label tests |
| 16 | Agent 4's plain-path keys outside the caller rule (I8-K1) | A4 | Later (before study persistence) | `encodeStoreKey` | — | Key audit |
| 17 | E3a correction order (I9-R5); adapter units and commands (I9-R4) | A1 | Later (latent) | Fix if the adapter is ever wired in | — | — |
| 18 | P2 versioned store (OD-2); S6-K items; dense change detection memory; A3 F-1 deadlines; OD-9/G13 and H6-2 (A4, owner decisions); S6-F15b, G10, G10b in Agent 5's models (after OD-10 and C-S3-3) | A1, A3, A4, A5 | Later | As filed | — | As filed |

**Removed as duplicates or outdated** (this list replaces `I8-APPROVAL-PACKAGE.md` §6):
- "E3b on PDF-derived strokes as the first-version recognizer": replaced by #1.
- I8-R1: answered by D4. It is now #6.
- D-01 on the polling path: the safety property holds (plain test). The remaining liveness case is
  the page count in #3.
- I8-F1: fixed at A3 `bdbf998` and promoted to a plain test in I9.
- `a2` #24b and #36a–#36c, and `store.compat` refs 40 and 41: outdated test expectations, aligned
  with D9 and CC-2.
- I8-O1: resolved on route H by Agent 8's H2.
- Agent 1's §7.3 questions on point bboxes and adapter commands: answered by D1 and D3 (§5).
- Agent 11's template filter: blocked (R1) and not needed for the first version. Native pen data
  should keep the template apart from the ink; Agent 1 confirms this in E3e.
- I8-L1 / S7-D09: fixed within one process; D10 enforces one writer process.

## 7. Integration sequence

Merges are the owner's. Agent 5 merges nothing and creates no integration branch. Before each step,
these must still pass with their assertions unchanged:
- the end-to-end test;
- the compatibility suites;
- the combined suite, with no failure outside the Q baseline (§4).

| Step | Branches and work | Approvals | Security review (A6) | Windows tests | Physical tests (owner-authorized only) |
|---|---|---|---|---|---|
| 0 | Contract comments CC-1 + CC-1b (A1 and A2) and CC-2 (A1), as one reviewed change, merged first (`docs/AGENTS.md` §3) | CC-1b | — | — | — |
| 1 | Existing heads, in the approved order (`docs/AGENTS.md` §5): A1 `8cc92cc`, then A2 `109d12a`, then A3 `bdbf998`. The test-only suites of A5, A6 and A9 are the regression gate. All of them merged without conflicts at Q (§1) | — | — | The 117 Windows-dependent tests (§4) on the owner's PC | — |
| 2 | W1 store (A1) | — | `s7StoreKit`; review of the lease and collisions | W1 kits; A2 I-2, I-3 and I-8 on the real store | — |
| 3 | E3e (A1, local) and the I9-R1 fix (A2); measure through route H | **E3e** | Native download path: bounded in-memory `.rmdoc` (zip) parsing, no extraction by entry names, no new dependency | E3b on synthetic native strokes | **The one native download of the E2 test notebook (E3e)** |
| 4 | W2 `DeviceClient` | — | Identity key handling; page-count source (D8) | Export and upload against a local stand-in | Listing, export and upload with a synthetic test notebook |
| 5 | W3 helper; D4 and D5 | Q1 | P1–P6 final review; D4 binding; LOCK AI workflow gate | Helper with PIR-1 and PIR-2 | — |
| 6 | W4 `LlmProvider` (installed model only) | Q2 | `s6LocalAiAcceptance`; digest procedure | Model with PIR-1 and PIR-2; Agent 7 memory check | — |
| 7 | W5 composition root; F-R1 and F-R8 | — | `s7Workflow` on the root | Bridge on synthetic data | — |
| 8 | W6 | W6 runs | S4 §2.8 fail-stop rules | Synthetic notebook, AI locked by default | **The first physical run** |

**Deferred branches:**
- A4: study, after I8-K1 and OD-2.
- A7 and A8: tooling, not product.
- A10: designs and fixtures; its wording joins with D4 and D5.
- A11: prototypes; the template filter is blocked.

**Recovery checkpoints and rollback.**
- **Code:**
  - tag the integration branch before each step;
  - a new failure outside the Q baseline means reverting that step's merge (a revert commit, never
    a force-push);
  - `main` is untouched until the owner merges.
- **Data:** the store writes only under its namespace directories. Rollback means stopping the
  bridge and keeping the store for diagnosis; start-up recovery removes only temporary files.
- **Tablet:** the bridge only creates new documents (D9) and never writes the notebook. Rollback
  means the owner deletes the generated documents on the tablet.
- **AI:** locked by default. The PC lock (D10 writer) is the immediate stop.
- **Recognition:** if E3e falls short, stop at step 3 and take the E3d decision.

## 8. Owner decisions required

1. **E3e** (Agent 1's request). One read-only native download of the E2 test notebook through the
   official USB web interface. No firmware change, no wireless contact and no native document
   writes. Its `.rmdoc` archive is parsed in memory, within bounds.
2. **CC-1b** (§5), comments only.
3. **The accuracy gate.** With D4 the owner confirms every reading, so a misread question is
   rejected and not answered.
   - Recommendation: measure after E3e; set the gate for the owner-supervised first version from
     that; keep 90% (or the owner's figure) for student use.
4. **Q1** (correction on the PC; `DECISION-REGISTER.md` §4). It matters more now that recognition
   is imperfect:
   - correction would let the first version answer misread questions;
   - but it makes the PC an input channel.

   Recommendation unchanged: not in the first version.
5. **Q2** (pinning the model digest). Recommendation unchanged: trust on first use, after Agent 6's
   review.
6. **If E3e falls short:** E3d means a model download, which D6 rules out today, so it needs a new
   decision.
7. **After the cutoff: the recognition route** (route H, or Agent 2's new reading path; §10).

## 9. Shortest path to the first working end-to-end application

1. **Owner:** approve E3e. **Agent 1:** take the one native download and re-score with the existing
   Windows ink adapter. This answers whether real ink is readable at all.
2. **In parallel, on synthetic data:**
   - Agent 2 (cloud) fixes I9-R1 and builds D4 and D5;
   - Agent 1 (PC) builds the W1 store;
   - the contract comments are applied (step 0).
3. **If E3e is good enough:**
   - Agent 1 builds `DeviceClient` on native strokes (W2) and the helper with P1–P6 (W3);
   - Agent 6 reviews both.
4. **Model:** Agent 1 builds `LlmProvider` with the installed model, `verified-local` and the
   digest check (W4). Agent 7 confirms that the helper and the model never run at the same time
   within the PC's 0.7–1.7 GB.
5. **Root and rendering:** the composition root (W5), plus F-R1 and F-R8.
6. **Owner-authorized runs:** W6, a synthetic notebook on Windows, then the first physical run.

## 10. After cutoff Q (reported separately)

Branches were fetched again after the Q commit. Six moved between 19:16 and 19:26 UTC. §1–§9 are
left as they were at Q; this section records what the later commits add, including one blocker
(I9-P2).

| Agent | Q → after | Change | Agent 5 check |
|---|---|---|---|
| A2 | `109d12a` → `4fa4b2a` | A second recognition path: `createReadingProvider` turns any adapter's `PageReading` into blocks in page units (`docs/agent2/RECOGNITION-INTEGRATION.md`). It also treats an unfinished expression as an incomplete question | Agent 2's new tests pass (24, 11 and 14). Focused suites unchanged: 162 tests, 0 fail. New `readingPath.test.ts`: 3/3 (below). **But see I9-P2** |
| A3 | `bdbf998` → `eae6ef6` | R4: caller time limit (Agent 7 F-1) and charged loops (F-2). R2: recognized physics input; impossible givens refused | New tests pass (10 and 22). The F-1 part of blocker #18 is addressed; Agent 7 to verify. See I9-P3 (a test seam, not a defect) |
| A7 | `3ab63b5` → `107e515` | RH: recognition hardware feasibility. The pipeline fits the PC only if each stage runs alone (matches I9-R6). It also reports a PDF composition slowdown at A2 `109d12a` (+65–80%; caused by the S6-E07g/h read-back, which must stay) | Read, not re-measured |
| A8 | `ee909b9` → `ff1ef99` | R8.6 CP1: real-handwriting acceptance procedure and scorer | Not reviewed. Candidate acceptance test for blocker #1 |
| A9 | `cc382e7` → `50322fa` | R9.5: integration and recognition-reliability verification | Not reviewed |
| A10 | `ab0592f` → `0da8b2f` | Response layouts and status wording on the real pipeline | Not reviewed |

**Full suite after the cutoff.** A scratch merge of every head after the cutoff, on Linux with
Node 24.
- **Result:** 5,062 tests, 4,746 pass, 128 fail, 148 skipped, 40 todo.
- **Baseline:** the 126 failures at Q fail again; none is fixed.
- **New: 2**

| ID | Severity | Owner | Finding | Evidence |
|---|---|---|---|---|
| **I9-P2** | **First: a functional regression, but fail-safe** | A2 | Agent 2's new check `unclosedBracket` takes a closing bracket after a one- or two-digit number and before a space (`3) `) for a part label like "1)", and removes it. Complete everyday questions are then refused as incomplete, and the student is asked to finish them: "Solve 2(x + 3) = 10", "Solve (x - 5) = 7", "Solve sqrt(x + 7) = x + 1". No wrong answer is given. Fix: recognize part labels only at the start of the question or of a line | Agent 9 `render2` (one case). New `tests/agent5/compat/a2context.compat.test.ts`: 2 controls pass; the 3 defect cases are todos (production-fail at `4fa4b2a`); skipped at Q |
| **I9-P3** | Low (test seam, not a product defect) | A6 (A3 informed) | Agent 3 moved its budget clock from `Date.now()` to `performance.now()`. Agent 6's S6-F12 test (`s5Academic`) still fakes `Date.now()`, so the budget never sees the 3 s it fakes. Agent 6 should fake `performance.now()` | Agent 5 probe with `performance.now()` faked: the 2 s bound still refuses (`LimitError maxMillis`), and the control passes |

**Add to the §6 register:** I9-P2 as **First**, owner Agent 2. It blocks common first-version
questions until fixed.

**Agent 1's adapter feeding Agent 2's reading path.** New test:
`tests/integration/agent5/readingPath.test.ts`, which runs on the combined tree only.
- **Mapping:** Agent 2's documented mapping of Agent 1's `ComposedPage`, applied field for field to
  the real output of Agent 1's `planRecognition` and `composeRecognition`. The engine is Agent 1's
  truth engine. Agent 2's `readingToBlocks` accepts the result:
  - contents survive;
  - boxes arrive in page units, within 0.43 units of the CC-1 conversion.
- **Unscored, as E3b reads:** nothing activates, as on route H. D4 is needed.
- **With a calibrated score standing in for D4:** the question is answered and verified, the answer
  is delivered once, and there is no second answer.
- **Mutation:** giving the page size as the frame (boxes left in PDF points, I9-R4) fails 2 of the
  3 tests. The mapping's `frame` is what removes I9-R4 on this path.

**What this changes:**
- **Route.** D3 named route H. The reading path keeps D3's two conditions:
  - Agent 2's detector is the only path to an activation;
  - all geometry is in page units.

  On this path, Agent 1's adapter plans the lines, orders the strokes (E3c-R) and calls the engine.
  Agent 2 validates the readings.
- **I9-R1** applies to route H only. On the reading path the stroke order is Agent 1's: estimated
  today, native after E3e.
- **I9-R4** is resolved on the reading path when the documented mapping is used.
- **Identity.** Agent 2 derives the ledger identity from the hashes of the strokes inside the
  command box, and asks Agent 1 for strokes that are the same in every export. Native strokes meet
  this. Centre-lines rebuilt from PDF exports have not been checked across re-exports. This adds
  weight to #1 and #3.
- **D1 detail (Low, A2).** `readingToBlocks` scales each axis separately and accepts a frame whose
  aspect ratio is within 2% of the page's. D1 prescribes one factor for both axes, and the device
  conversion bounds what reaches it.
  - The difference here: 0.43 units.
  - At a 2% aspect difference: up to about 37 units at the bottom of the page.
  - One factor, `page.width / frame.width`, would align it.

**Owner decision added:** the route for measuring E3e and for the first version.
- **Recommendation:** allow either route under D3's two conditions, and measure E3e through both.
  Choose by measured accuracy.
- **If they are equal,** the reading path is shorter: it needs no I9-R1 fix and uses the code that
  E3c-R measured.

**Agent 6 S8 (`226cd8a`), received after this report.** Agent 6 sent this checkpoint to Agent 5 as
information. Agent 5 checked the first two points.
- **I9-P3 is resolved at Agent 6 `226cd8a`.** The S6-F12 test now fakes both clocks. Agent 5 re-ran
  it against the tree after the cutoff: 23 tests, 0 fail.
- **D5 is not yet known to Agent 2.** Agent 2's `RECOGNITION-INTEGRATION.md` §3 (`4fa4b2a`) still
  lists `lock-unresolved` as pending owner approval. The owner approved it in W0 as D5, quoted in
  `DECISION-REGISTER.md`. The decision needs relaying to Agent 2 (blocker #6).
- **Agent 6's gates for §7 steps 3 and 5** (`docs/agent6/S8-SECURITY.md` §9). Agent 5 has not
  reviewed them.
  - **Step 3:**
    - the native retrieval kit `s8NativeKit`, run with Agent 1's adapter;
    - owner approvals OD-S8-1 (the E3e download, which is §8 item 1) and OD-S8-2 (the download URL
      template).
  - **Step 5:** these become plain tests:
    - Windows recognition W1–W13 (Agent 1);
    - S8-D5 ×3 (Agent 2): a LOCK AI read at 0.5, at 0.89, or crossed out;
    - Agent 2's D4-1 to D4-6.

    Also at step 5:
    - owner approvals OD-S8-3 (the recognizer exception, for an exact commit and script hash) and
      OD-S8-4 (implicit ink and text collection by Windows);
    - observations O1–O6 by the owner on the first synthetic Windows run.
  - **Regression gate:** Agent 6 `226cd8a` or later.
- **Privacy, before more real data is used:** Agent 6's P-1 (High, Agent 1: where transcriptions
  are stored) and P-2 (Agent 8: paths in its acceptance tool). Agent 5 has not reproduced them.
- **Branches that moved after Agent 5's check after the cutoff:** A3 `57117e3`, A4 `23097bf`, A6
  `226cd8a`, A11 `362d745`. Agent 5 has not reviewed them. A11 adds native `.rm` v6 interpretation,
  which is relevant to E3e.
