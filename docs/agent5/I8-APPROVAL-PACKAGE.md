# I8 approval package: CC-1, CC-2, production plan, blockers and owner decisions

Status: **PROPOSAL for owner approval. Nothing in this document is approved or applied.**
- No shared contract is changed. §2 and §3 give the exact text proposed to the contract owners.
- No merge, pull request, integration branch or change to `main`. No new development phase.
- Synthetic data only. No tablet, laptop, model, download or network step.

It builds on `I8-CORE-INTEGRATION.md` (CP1–CP7, accepted at CP7, preserved unchanged). Where the
two differ, §9 here lists the corrections.

## 1. Cutoff P and evidence

**Heads (fixed cutoff P).** They were fetched again before this checkpoint was committed, and no
branch had moved past P.

| main | A1 | A2 | A3 | A4 | A5 | A6 | A7 | A8 | A9 | A10 | A11 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `ed69d20` | `32a2c4b` | `109d12a` | `bdbf998` | `29175a8` | `2a39e1b` | `9fa979a` | `3ab63b5` | `ee909b9` | `cc382e7` | `ab0592f` | `3c8ee28` |

The combined tree is a disposable scratch merge of `main` and all 11 heads. It merged without
conflict and was never pushed.

| Check (combined tree, Node 24) | Result |
|---|---|
| Full suite | 4,944 tests: 4,634 pass, **126 fail**, 144 skipped, 40 todo |
| The 126 failures | **None is new** against the I8 cutoff (134). 117 are the Windows-dependent `main`/A1 tests, unchanged since I7: storage root 38, snapshot store 30, export 28, CLI 5, experiment 5, production gate 5, remediation 5, code location 1. They stay "unverified", never "passing". 9 are Agent 9's endurance bound: `activation` keys are 4 + 4n against a bound of 4 (I8-X1; waits for Agent 2's token-retention rule) |
| Fixed since the I8 cutoff | 8: Agent 6 re-targeted `s4CasStorage` (6), `s5Recognition` (1) and `s6Resource` (1) |
| §7 first-workflow test | 3 pass, 2 todo. **I8-F1 now passes** at A3 `bdbf998`; its todo marker stays until this package is accepted. I8-F2 still fails |
| Agent 5 compatibility suites | `a2` 31 pass, 4 fail (the accepted divergences #24b, #36a–c); `a2activation` 8 + 2 todo; `a2lockrace` 2/2; `a2polling` 8, 1 fail (OD-P1f-1); `a2study` 22/22; **`a3academic` 12/12 and `a3science` 6/6: D-29 fixed at A3 `bdbf998`**; `authorization` 10/10; `hintpolicy` 21/21; `hintpolicy-i6` 8/8; `store` 2 pass, 9 skipped, 2 todo |
| Probe: response glyphs | **F-R1 open.** The renderer still prints "? Substitution…" for "✓ Substitution…" (renderer unchanged since A2 `79275a6`) |
| Probe: E3b confidence | A question line read at 0.5, E3b's fixed value, is `uncertain` (below 0.6) with a material `uncertain-reading`. The flow then replies "Could not read the question: … no answer was generated". At 0.97 it is `ok` (§5.2) |
| Key audit (§3) | Every store call in the 66 test files that use the in-memory store was recorded on a scratch copy of the mock |
| Order audit (§3) | The same 66 files with `keys()` in reverse order: per-file results identical to sorted order |

## 2. CC-1: one coordinate system for page geometry

**Files and owners.** Agent 1 is the integrator of `src/contracts/`. Each file's header names its
content owner. A change is a reviewed pull request, with consumers' tests updated in the same cycle;
Agent 1 reviews and the owner approves (`docs/AGENTS.md` §2, §3).

| File | Content owner | Change |
|---|---|---|
| `src/contracts/recognition.ts` | **Agent 2** | One comment above `BBox` |
| `src/contracts/device.ts` | **Agent 1** | The `Stroke.points` comment replaced; one comment added above `NotebookPage.width` |

Comments only. No type, field or validator changes: `isBBox` keeps its checks (finite, at least 0,
no upper bound).

**Exact text.** In `recognition.ts`, immediately above `export interface BBox`:

```ts
/**
 * A rectangle in page units, the units of `Stroke.points` (device.ts): for a reMarkable 2 page,
 * 1404 x 1872 with the origin at the top-left corner and y increasing downwards. (x, y) is the
 * top-left corner; width and height extend right and down. Every bbox in this file
 * (RecognizedBlock.bbox, ActivationEvent.bbox) uses these units. A producer that starts from PDF
 * points converts both axes with one factor, k = 1404 / (page width in points), and clamps the
 * box to the page.
 */
```

In `device.ts`, replacing `/** Points in page coordinates (reMarkable 2 page: 1404 x 1872). */`:

```ts
  /**
   * Points in page units: reMarkable 2 page coordinates, 1404 x 1872, origin at the top-left
   * corner, y increasing downwards. Points read from a PDF are converted with one factor for both
   * axes, k = 1404 / (page width in points), and clamped to the page. A rotated page is reported,
   * never converted silently.
   */
```

In `device.ts`, immediately above `readonly width: number;` in `NotebookPage`:

```ts
  /** Page size in the units of Stroke.points: 1404 x 1872 for a reMarkable 2 page. */
```

**Behavioural implications.**
1. Nothing changes at runtime today. The mock device already supplies 1404 × 1872 pages.
2. Agent 2's geometry rules already assume page units. Its `RECOGNITION.md` says: "The thresholds
   assume tablet-pixel units (1404 × 1872)." They are:
   - a 180-unit gap between a question and earlier work;
   - a 100-unit segment gap;
   - a 48-unit identity cell;
   - boxes no larger than the page + 4.
3. Boxes in PDF points are smaller by k ≈ 3.155. They would pass every validator and the page check
   **silently**. They would then:
   - shrink every gap, so earlier work joins the question (an 80 pt gap, 252 units and "separate",
     would measure 80);
   - make the identity cell about 3 times coarser relative to the ink, so different strokes can
     share a ledger identity;
   - change the ledger keys, which derive from this geometry. **The unit must be fixed before the
     first real run.** Changing it later changes every key, and an answered command could be
     answered again.
4. **Who must follow it:**
   - **Agent 1, `DeviceClient.exportPages` (W2):** converts at the contract boundary. Agent 5's
     S2 `toContractStrokes()` is the executable specification. E3a's `PageExtraction` may stay in
     points internally; it is not a contract type.
   - **Agent 1, E3b `inkRecognition.ts`:** emits boxes in points (`E3B-RECOGNITION.md` §5, item 5).
     It must convert if it ever produces `RecognitionResult`. On the recommended route (§5.2)
     Agent 2 builds every box from its own page-unit regions, so these boxes are not used.
   - **Agent 2, `outlines.ts`:** passes outline coordinates through unscaled (Agent 9 blocker 2).
     The first version uses Agent 1's E3a reconstruction, which the §7 test and Agent 9's e2e
     already run. `outlines.ts` converts if it is ever used on PDF input.
   - **Agent 8:** its E3b guidance already follows CC-1 (C1–C4: DIP = u × 96 / 226 inside the
     helper; a rotated page is reported).
5. This answers Agent 1's E3a question: **page units, not points.** Agent 8 recorded the same
   correction to `E3A-HANDOFF.md` §3.

## 3. CC-2: `PrivateStore` semantics and the key rule

**File and owner.** `src/contracts/store.ts`, owner **Agent 1**. Comments only: no type, method or
namespace change.

**Exact text: the whole file after the change.** The first three lines and every declaration are
unchanged.

```ts
// Shared contract (owner: Agent 1). Types only. The production implementation lives under the
// private data root outside the repository (SECURITY.md §4); cloud agents use the in-memory store
// in tests/mocks/memoryStore.ts. Keys are opaque and namespaced per agent area.
//
// Every implementation guarantees the following. Callers rely on it and fail closed otherwise.
// - Durability: a write (put, a putIfAbsent that returns true, delete) is durable before its
//   promise resolves. A failed or interrupted write leaves the previous record, or no record,
//   never a partial one.
// - Integrity: get returns exactly the bytes last written, or null only when the key is absent.
//   It throws when a record exists but cannot be read or fails its integrity check.
// - Keys: exact, case-sensitive strings of 1 to 256 characters. Different keys are always
//   different records. Callers use keys that match ^[a-z0-9][a-z0-9_-]{0,127}$ and are not a
//   Windows reserved device name (con, prn, aux, nul, com0-com9, lpt0-lpt9); a logical name with
//   other characters is encoded by the caller first. An implementation never uses a key directly
//   as a file or directory name: it derives the name, for example by hashing the key, so that no
//   key can collide with another, reach outside its namespace or name a device. A key that is not
//   a string of 1 to 256 characters is refused with an error before anything is written.
// - Values: every value of up to 4 MiB is stored. A larger value may be refused with an error that
//   leaves the previous record unchanged. A value is never truncated or partly stored.
// - Concurrency: putIfAbsent is the only operation that decides between concurrent writers:
//   across processes, exactly one caller gets true. Concurrent put or delete calls on one key from
//   different processes take effect in no defined order, so a record that more than one process
//   writes needs a compare-and-set protocol built on putIfAbsent.
export type StoreNamespace = 'recognition' | 'activation' | 'ledger' | 'lock' | 'subjects' | 'study' | 'learning-memory';
export interface PrivateStore {
  /** The exact bytes stored under the key, or null if there are none. Throws on an unreadable or corrupt record. */
  get(ns: StoreNamespace, key: string): Promise<Uint8Array | null>;
  /** Atomic, durable replace: afterwards get returns exactly `value`. */
  put(ns: StoreNamespace, key: string, value: Uint8Array): Promise<void>;
  /** Atomic, durable exclusive create; false if the key already exists (used for ledger reservations). Never leaves a partial value. */
  putIfAbsent(ns: StoreNamespace, key: string, value: Uint8Array): Promise<boolean>;
  /** Durable removal. Removing a key that does not exist succeeds. */
  delete(ns: StoreNamespace, key: string): Promise<void>;
  /** The keys of complete records in the namespace, each once, in no particular order. Never temporary or partial records. */
  keys(ns: StoreNamespace): Promise<readonly string[]>;
}
```

**The key rule, updated.**

| Party | Rule |
|---|---|
| Caller | Keys match `^[a-z0-9][a-z0-9_-]{0,127}$` (C-S3-2) and are not con, prn, aux, nul, com0–com9 or lpt0–lpt9. A logical name with other characters is encoded first. Agent 4's `encodeStoreKey` is a working encoder |
| Store | Accepts any string of 1–256 characters as an exact, distinct key, and refuses anything else before writing. Never uses a key as a file name: it derives the name, so no key collides with another, leaves its namespace or names a device |

**What changed from the I8 text.** I8 §3 item 6 let the store either derive names or refuse keys
outside C-S3-2. CC-2 makes deriving names the rule and keeps C-S3-2 as the caller rule. Refusing
would break Agent 4's current study persistence (item 3 below), and the mock would have to change
too. Agent 6's two-process kit (`s7StoreKit`) accepts either behaviour: path-like, reserved and
case-variant keys are "refused or stay distinct, never outside the store".

**Behavioural implications.**
1. **No runtime change today.** The mock meets every clause:
   - keys live in memory, so there are no file names;
   - it throws `invalid key` outside 1–256 characters;
   - it stores values of any size;
   - deleting an absent key succeeds.

   It returns keys sorted. CC-2 promises no order, and the order audit found no caller that depends
   on it (§3, item 6).
2. **Key audit at P.** Every call (read, write and delete) was recorded in the 66 test files that
   use the in-memory store:
   - **Every key in `lock`, `ledger`, `activation`, `recognition` and `subjects` conforms.** This
     includes Agent 2's own activation, ledger, delivery, answer-flow and lock tests, and Agent 6's
     and Agent 9's tests of them. Agent 2 uses `[a-z0-9-]`.
   - **Every non-conforming key contains a dot** and comes from **Agent 4's plain `PrivateStore`
     path**: the study engine, flashcards, sessions, profiles and courses. Examples: `deck.<scope>`,
     `profile.<scope>`, `session.<scope>.<id>`, `scope.<scope>`, `curriculum.user`. That is 7,957
     calls in `learning-memory` (7,572) and `study` (386), from 25 test files: 18 of Agent 4's, 6 of
     Agent 9's and 1 of Agent 6's. The longest key is 50 characters.
   - **Agent 4's compare-and-set path conforms.** `casStorage.ts` encodes every key with
     `encodeStoreKey` (S6-C05d, closed at A4 `959f9b6`).
   - One deliberate negative case is Agent 5's own: `store.compat` sends `../a`.
3. **Agent 4.** Its plain path keeps working on a CC-2 store, because the store derives names and
   keeps every key distinct. It breaks the caller rule, so before study persistence uses the
   production store, Agent 4 routes those keys through `encodeStoreKey`. This is S6-C05d extended to
   the plain path. Study persistence is not on the first-version path, and I8 §3 already requires
   the P2 store first.
4. **Lock record.** The concurrency clause states what I8 §3 item 9 and Agent 6 S7-D09 already
   require: the bridge is the only process that writes the lock record and its mark, until a store
   compare-and-set exists (OD-P1f-7). A PC lock or unlock command therefore runs inside the bridge
   process.
5. **What Agent 1's store must do** (I8 §3 items 1–10; tested by `s7StoreKit` with two real
   processes):
   - derive file names;
   - a per-record checksum, so `get` throws on corruption;
   - flush before resolving;
   - exclusive create;
   - never list temporary files;
   - accept values of up to 4 MiB.

   OD-2's interim 1 MiB per-class limit belongs to the proposed versioned store (P2), not to
   `PrivateStore`.
6. **Order audit.** The same 66 files were run with `keys()` returning every key in reverse order,
   so every pair is inverted. Each file gave exactly the same pass and fail counts as with sorted
   keys; the only failures were Agent 9's 9 known endurance failures. No tested behaviour depends on
   the mock's sorting, so CC-2 promises no order and the production store may return any.
7. **Not recommended:** a store that refuses every key outside the caller rule (C-S3-2 as first
   written). Agent 4's current study persistence would fail at runtime on the production store, and
   the mock would also have to change (`docs/AGENTS.md` §3).

## 4. What is production code, what is a model, what is test-only

"Verified" below means real code under `src/`, run by its owner's tests and by other agents' tests in
the combined tree on Linux, with synthetic data. **None of it is on `main`.** None has run on
Windows, the tablet, real handwriting or a real model.

### 4.1 Verified production implementations

| Owner | Component | Verified by (combined tree) |
|---|---|---|
| A1 | `src/extraction/`: `extractNotebook`, `openPdf`, E3a reconstruction and segmentation | A1 `e3aAcceptance` 6/6; Agent 5 §7; Agent 9 e2e 5/5 |
| A2 | `src/recognition/`: region classifier, helper protocol (`createHelperRegionRecognizer`), ensemble, `recognizePage` validation | §7: the real path, with a fake helper behind the transport |
| A2 | `src/activation/`: engine, command detector, lock controller (integer epochs, high-water mark, one lock operation at a time per process), ledger, baseline sweep | `a2activation`, `a2polling`, `a2lockrace`; Agent 6 S7 (S6-D08 to S7-D09 closed) |
| A2 | `src/context/` and `src/ai/`: context, chatbot, answer flow, delivery coordinator with durable `cancel`, recovery, response integrity | `a2`; §7; A2 `securityRemediation` 54/54; Agent 6 `s7Workflow` W1–W12; Agent 9 e2e |
| A2 | `src/output/compose/`: composer and `renderResponsePdf` | §7 (a one-page response, opened by Agent 1's PDF reader). F-R1 is open |
| A3 | `src/subjects/`: maths, physics and biology solvers (`createScienceSolvers`) | `a3academic` 12/12, `a3science` 6/6; Agent 9's promoted tests |
| A4 | `src/study/` | Its own tests; `a2study` 22/22. Not on the first-version path. Its compare-and-set layer runs over a proposed store interface that has no production implementation |

### 4.2 Production code that cannot be verified here

- **`main` and A1 Windows components:** `src/storage/`, `src/export/`, `src/cli/`, `src/safety/`,
  and the tablet listing and export layer in `src/device/`. Their 117 Windows-dependent tests fail
  on Linux by design. None of these implements the `DeviceClient` or `PrivateStore` contract.
- **A1 `src/pipeline/changeDetection.ts`:** exists, but nothing connects it to recognition or
  delivery (Agent 9 blocker 5).

### 4.3 Development tooling (not production)

- **A1 `scripts/e3b/`** (`winrtBridge.ts`, `windowsInkEngine.ts`, accuracy scripts): Windows
  built-in ink recognition through a PowerShell child process. It stays tooling until Agent 6's
  conditions P1–P6 are met and the owner approves the exception.
- **A1 `src/recognition/inkRecognition.ts`:** a pure adapter, not imported anywhere. Agent 6
  S7-K08 notes its type-only import from `src/extraction/`. It uses fixed confidence (0.5, or 0.3
  with notes), reports ANSWER outside the blocks, and emits boxes in points.
- **A7 and A8 `benchmarks/`, A8 `research/agent8/`:** measurement and resource-guard tooling.

### 4.4 Synthetic reference models (Agent 5; tests only)

`tests/agent5/models/*` (store contract, durable file store, journal store, activation, recognition
coverage). They specify required behaviour and serve as oracles; Agent 6 imports some. They are not
product code and must never be wired into the product.

### 4.5 Test-only adapters, stand-ins and opt-in kits

- **`main` mocks:** `memoryStore`, `mockDevice`, `stubLlm`.
- **Agent 5:** §7 stand-ins S1–S7; the compatibility harness (`harness.ts`, `a2rig.ts`).
- **Agent 9:** oracle recognizer, scripted model, harness wiring, `tools/agent9/overlay.sh`.
- **Agent 6 opt-in kits:** `s7StoreKit` and `s6LocalAiAcceptance`, waiting for the real store and
  the real model connector.
- **Agent 2:**
  - `src/ai/localTransport.ts` is production **readiness checks** (R1–R10) for a future model
    transport. It is not a transport.
  - `conformance.ts` is the provider conformance kit.
- **Prototypes:** Agent 11 `prototypes/agent11/` (including `integrationAdapters.ts`; none is
  needed for the first version, I8 §5) and Agent 10 `prototypes/agent10/`.
- **Agent 8 acceptance tools:** `e3bAcceptance.ts`, `crossCheckRaster.ts`, `crossCheckRegions.ts`.

### 4.6 Missing entirely

- `PrivateStore` (production);
- `DeviceClient` (export, upload, reconcile);
- trusted notebook identity and page count;
- the recognition helper process;
- `LlmProvider`;
- the composition root;
- the plausible-lock hold (Agent 2, OD-4);
- the first-workflow confirmation (§5.2);
- Windows paging measurement and in-step memory monitoring (Agent 7 PIR-1, PIR-2).

## 5. Consolidated production integration plan

This updates I8 §2. The rule is unchanged. Each step replaces one stand-in. Before the next step,
these three must still pass with their assertions unchanged:
- the §7 test;
- Agent 9's E2E-1..5;
- Agent 6's `s7Workflow`.

### 5.1 Steps

| Step | Owner | Work | Exit gate |
|---|---|---|---|
| **W0** | owner | The first-version decisions in §7.1 | Recorded decisions |
| **W1** | A1 | `PrivateStore` per CC-2 | `store.compat` without skips; `s7StoreKit` with two real processes; A2 `securityRemediation` I-2, I-3 and I-8 on Windows |
| **W2** | A1 | `DeviceClient`: snapshot read-back; CC-1 conversion; trusted identity and page count (OD-3, OD-P1f-1); upload that throws `not-sent` only when no bytes left the PC; reconcile port | §7 with S1, S2, S6 and S7 replaced; `a2polling` 9/9 |
| **W3** | A1 (helper), A2 (activation) | E3b as the helper behind A2's `HelperTransport` (§5.2). Prerequisites: Agent 6 exception conditions P1–P6; Agent 2's plausible-lock hold; the confirmation chosen in OD-I8-2; A7 PIR-1 and PIR-2 | §7 with S3 replaced (on Windows); A8 `e3bAcceptance.ts check`; Agent 6's workflow gate: a handwritten LOCK AI through the real recognizer locks |
| **W4** | A1 | Local `LlmProvider` behind the network guard | A2 conformance kit; `s6LocalAiAcceptance` (S6-E10); OD-P1f-9 |
| **W5** | A2 with A1 | Composition root: recover, then deliver; scope check before export; full exports only; checked baseline sweep; the change-detection loop | §7 `workflow()` on the real root (Agent 9 blocker 5) |
| **W6** | owner, A1 | First Windows run on a synthetic notebook (AI locked by default, owner unlock), then a physical run | Agent 6 S4 §2.8 fail-stop rules; Agent 7 resource policy, PIR-1 and PIR-2 |

**In parallel with W1–W5** (no W step waits for them):
- **before W6:** Agent 2 fixes F-R1/G02 (✓ and ✗ print as `?`), and Agent 10 confirms;
- **before any student use:**
  - Agent 2: I8-F2, Agent 9's other open todos (§6), and the token-retention rule, after which
    Agent 9 re-baselines its bound;
  - Agent 3: OD-10 labels;
  - Agent 5: promote the I8-F1 todo to a plain test.

**Order rationale (unchanged).** Storage first, because activation, ledger and delivery persist
through it. Device before recognition, because recognition consumes the converted export. The model
last, because the engine answers verified maths without it.

### 5.2 E3b in the first version (new since I8 §2)

**Facts at P:**
- **What E3b is.** The Windows built-in ink recognizer, run through PowerShell: no download, no
  model, no network. I8 §2 W0 called it "a local recognition model"; that is corrected here.
- **No confidence.** The engine reports none, so the adapter sets 0.5 (0.3 with notes).
- **Commands never activate.** At 0.5, ANSWER (0.9), LOCK AI (0.9) and UNLOCK AI (0.95) never
  activate. A LOCK AI is only logged (A2 `engine.ts` 268–269): the unsafe direction (A2 E3b-1;
  Agent 6; Agent 8).
- **Questions are never answered.** A question read at 0.5 is `uncertain`, so the flow replies
  "could not read the question" (probe, §1). E3b alone never produces an answer, even if ANSWER
  activated.
- **Thresholds are not lowered.** This is a standing rule; Agents 2, 6 and 8 agree.
- **Two routes exist:**
  - **(H)** the engine as the helper behind A2's `HelperTransport` (Agent 8 rules H1–H7 and C1–C4).
    A2's classifier, detector and thresholds are unchanged, and everything stays in page units.
  - **(D)** Agent 1's `inkRecognition.ts` produces `RecognitionResult` directly. Its commands bypass
    the detector (E3b-2), and its boxes are in points.

**Recommendation:**
1. **Route H.** Agent 2's detector stays the only path to an activation, so E3b-2 needs no contract
   change for the first version. Agent 2 may reuse the planning and word-splitting of
   `inkRecognition.ts` inside the helper; OD-P1f-11 then covers that reuse only.
2. **Before any Windows-ink run, the plausible-lock hold** (OD-4 (C), Agent 8
   LOCK-UNRESOLVED-PROPOSAL). The AI is held when a LOCK AI is read at 0.5 or more, is struck, or
   is in a non-text block. While the recognizer is uncalibrated, UNLOCK AI is accepted only from the
   PC.
3. **ANSWER, through owner confirmation on the PC** (Agent 8 option A; OD-I8-2):
   - the handwritten ANSWER stays the only trigger (Agent 10 OD-F1);
   - the bridge shows the command and the question as read;
   - the owner confirms or corrects both;
   - only then does the AI run.

   Calibration (Agent 8 option B: owner-authorized, private and local) is the route to use without
   the PC step.
4. **Cost of option A:**
   - new code in Agent 2: hold a possible command, and accept a confirmed reading with owner
     provenance;
   - a PC confirmation command in Agent 1;
   - wording from Agent 10.

   No threshold changes. No contract change is expected; Agent 2 to confirm.

### 5.3 What each agent must finish (update of I8 §8)

| Agent | Before the first version | Before student use |
|---|---|---|
| A1 | W1 store (CC-2); W2 `DeviceClient` (CC-1, identity, page count, upload semantics); W3 helper with P1–P6; W4 `LlmProvider` after approval; host the root; PC confirmation command (OD-I8-2) | E3c only if the owner authorizes it; S6-K07/K01, K06/K06b; dense change detection (A7) |
| A2 | Composition root (with A1); plausible-lock hold; possible-command hold and confirmed reading (OD-I8-2); F-R1/G02 | I8-F2; Agent 9's 16 open todos; question-gap calibration (Agent 9 blocker 3); Agent 8 items 1, 2, 4 and 5; F-R8 (OD-E2); token retention |
| A3 | — | OD-10 labels (and S6-F23 with it); F-1 deadline |
| A4 | — | Before study persistence: plain-path keys through `encodeStoreKey` (CC-2); P2 store; OD-9, G13, H6-2 |
| A6 | Review the final E3b script against P1–P6; run `s7StoreKit` on the W1 store | `s6LocalAiAcceptance` on the W4 connector; verify Agent 3's label claim (OD-10) with Agent 9 |
| A7 | PIR-1 and PIR-2 before W3, W4 and W6; declared peak memory for the helper and the model | Other performance items |
| A8 | `e3bAcceptance.ts check` at W3 | Measurement on realistic ink once the helper runs; D-1, D-2 |
| A9 | — | Re-baseline the endurance bound after the retention rule; reliability on the integrated tree |
| A10 | Confirm the F-R1 fix; confirmation wording (OD-I8-2) | F-R2, F-R7; OD-F2, OD-E1, OD-E3 wording |
| A11 | — | None for the first version (I8 §5) |
| A5 | Re-run §7, the compatibility suites and the combined tree at each W step; promote the I8-F1 todo | S6-F15b, G10, G10b in the models (after OD-10 and C-S3-3) |

## 6. Remaining release blockers at P

**First** = blocks the first version. **Use** = blocks any student use. **Later** = blocks release
only. Severities are the reporters'.

| Owner | Item | Class | Status at P |
|---|---|---|---|
| A1 | `PrivateStore` (CC-2) | First | None exists |
| A1 | `DeviceClient`: read-back, conversion, upload semantics, reconcile | First | None exists (Agent 9 blocker 4) |
| A1 | Trusted identity | First | Without it nothing activates (by design) |
| A1 | Helper process with E3b; `child_process` exception P1–P6 | First | Tooling only (Agent 6 S7 §3) |
| A1 | `LlmProvider` (S6-E10, Medium) | First | None exists; Agent 6 kit ready |
| A1 | Trusted page count (OD-P1f-1) | Use | A question on a page first seen after the unlock is consumed, not answered (`a2polling` 8/9) |
| A1 | S6-K07 (Low), K01 boundary (Medium); S6-K06/K06b privacy-scan rules (Low, R-A1-6); dense change detection out of memory at 60 pages | Later | Open |
| A2 | Composition root | First | Missing (Agent 9 blocker 5) |
| A2 | Plausible-lock hold (OD-4); possible-command hold and confirmation (OD-I8-2) | First, with E3b | Missing. Without the hold, a handwritten LOCK AI through E3b does not lock |
| A2 | F-R1 / R9-G02: ✓ and ✗ print as `?` | First | Open (probe, §1) |
| A2 | I8-F2: the fixed "could not read" reply is labelled AI-generated | Use | Open (§7 todo fails) |
| A2 | Agent 9 todos: R9-C01 ×3, C02, C03, W3 strict, C05, I01 label, R01, X01–X04, E01 (its G02 ×2 is F-R1, above) | Use | Open (Agent 9 `cc382e7`) |
| A2 | Question gap fixed at 180 units, not calibrated on real layouts | Use | Open (Agent 9 blocker 3) |
| A2 | Agent 8 R8.5: LOCK AI split by the I's top bar is missed (39 of 99 synthetic cases); crossed-out ink classification; mr-201 merge; superseded requests | Use | Open |
| A2 | F-R8 / OD-E2: command-line neutralization at the render boundary | Use | Open (Agent 10) |
| A2 | CAS tokens never removed (4 per answer) | Later | Retained for the first version (I8 §9) |
| A3 | OD-10 evidence labels; S6-F23 waits for it | Use | Owner decision (§7.2) |
| A3 | F-1: engines honour the caller's deadline | Later | Open (Agent 7) |
| A4 | Plain-path keys outside the caller rule (CC-2) | Later | New in this package (§3) |
| A4 | OD-9 / G13 default; H6-2 | Later | Owner decisions |
| A7 | PIR-1 Windows paging measurement; PIR-2 in-step memory monitoring | First (before W3, W4, W6) | Owner-accepted requirements, not met |
| A5 | S6-F15b, G10, G10b (models) | Later | Wait for OD-10 and C-S3-3 |

**Closures verified after the I8 cutoff** (by the agent named):
- **Agent 9** (`cc382e7`): R9-M10, R9-M11, R9-P01h/j, R9-B05 and R9-B02 adjacent (A3); R9-L02 and
  R9-D01 (A2).
- **Agent 5** (§1): D-29 and I8-F1 (A3 `bdbf998`).
- **Agent 6** (`S7-STATUS.md` §1):
  - A2: S6-I09/I09b, D01d, D08/D08b/D08d/D08f, E07b–E07h, E10b/E10c, I05c, G15/G15b (study
    path), S8-O1/O1b/O1c, S8-O2/O2b and S7-D09/D09b;
  - A3: S6-G15/G15b/G15c and F09r, F13r, F18, F19, F20, F22, F24;
  - A4: S6-G11c and C05d;
  - A7 and A8: S6-H02 to H07 and K05/K05b;
  - Agent 5's models: S6-D01e, D08e, I04c, S7-R4 and the lock-record shape.

## 7. Outstanding owner decisions, with recommendations

None is approved. I7 numbering is kept, and other agents' identifiers are given as they wrote them.

### 7.1 Needed for the first version (W0)

| ID | Decision | Recommendation | Raised by |
|---|---|---|---|
| **CC-1** | Page units for all page geometry | Approve the §2 text | A5 |
| **CC-2** | `PrivateStore` semantics and the key rule | Approve the §3 text | A5, A6 (S1) |
| **OD-I8-1** | E3b, the Windows built-in ink recognizer through PowerShell, as the first-version engine, with a reviewed `child_process` exception | Approve, on Agent 6's conditions P1–P6 and its review of the final script. No download, no model | A1 (E3B), A6 (S7 §3) |
| **OD-I8-2** | How the first version authorizes ANSWER and reads the question with an engine that has no confidence | **(A) Owner confirmation on the PC** of the command and the question as read. The handwritten ANSWER stays the only trigger. (B) calibration later. Never lower a threshold | A8 (R8.5 item 7), A2 (E3b-1), A6 |
| **OD-4** | A plausible or struck LOCK AI (with Agent 8's D-1) | **(C) lock-unresolved:** a plausible reading holds the AI. Required before W3 | A5 (I7), A8 |
| **LLM** | The local `LlmProvider`: Ollama with qwen2.5:1.5b at `num_ctx` 4096 (OD-6), including the model download | Approve, for W4 only after the Agent 2 kit and Agent 6's E10 pass | A2, A7 |
| **OD-P1f-9** | Local-model evidence; checking the model digest | Require `verified-local`, with Agent 1's network guard claiming the evidence issuer at start-up. Allow one read-only, loopback-only metadata call before first use to verify the digest; never a call that pulls, creates or deletes a model | A2, A6 |
| **OD-3** | Notebook and page identity | (a) A keyed per-installation notebook identity; page identity from the page tree; expected page count from an independent source | A5 (I7) |
| **OD-P1f-1** | A trusted page count | Approve Agent 1's device metadata, from the same document version as the export (Agent 6 condition) | A2, A6 |
| **OD-1** | Cancelled responses | Approve as implemented. A request-level `cancel` is durable and final. A pass cancelled at shutdown leaves its unclaimed entries for the next pass. Agent 5 accepts Agent 2's scope (#24b) | A5, A2 |
| **OD-7** | Ambiguous delivery | Approve as implemented: reconcile, never re-upload blindly | A5, A2 |
| **OD-8** | A corrupted stored response | Approve as implemented: `needs-owner`, never uploaded | A5, A2, A9 |
| **OD-4b** | Lock rollback | Approve Agent 2's implementation: integer epochs and a high-water mark; an absent or unreadable mark reads locked | A5, A2, A6 |
| **OD-P1f-7** | Store compare-and-set for a second lock writer | Defer. One writer process (the bridge) in the first version; PC lock and unlock commands run inside it | A2, A6 |

### 7.2 Needed before student use

| ID | Decision | Recommendation | Raised by |
|---|---|---|---|
| **OD-10** / OD-G1 | Evidence labels; physics `verified-checked` | **Changed.** The I8 condition, "`rule-based` until D-29 and P01 are fixed", is met: D-29 is fixed (Agent 5, §1) and P01 too (Agent 9, now mandatory tests). Agent 5's label tests pass: every verified result lists its checks. Allow `verified-checked` for physics, with Agent 10's wording ("Checked by an independent calculation…", never "exact"). Agent 3's wider claim (`ff7db87`: "every verified label backed by a check that ran") is not yet independently verified; Agent 6 or Agent 9 verifies it before student use. Agent 6 then sets S6-F23 to the approved rule | A5, A3, A6, A10 |
| **OD-9**, G13 | When flashcards are stored | (a), unchanged from I7: a save needs an explicit permission **and** learning storage enabled, with one learning-storage setting. With it off, a save is refused visibly and nothing is written. This withdraws the part of Agent 6's C-S3-4 (G13) that keeps an explicitly saved deck while memory is off; the owner chooses between (a) and C-S3-4 | A5, A4, A6 |
| **H6-2**, OD-M1, OD-M2 | What "delete all" removes | Delete-all removes learning data and saved decks and materials, and its confirmation names both (Agent 6 C-S3-4; Agent 4's current behaviour). Deleting learning memory alone keeps materials (Agent 10 OD-M1). No forensic-erasure wording | A10, A4, A6 |
| **OD-5** | Hint safety rule | (a) The structural rule as the floor | A5 |
| **OD-11**, D-2 | Decimal comma | Always clarify, showing both readings (Agent 8; Agent 10 H-U8-2) | A8, A10 |
| **OD-P1f-2**, T3, S6-D08c | Whole-store restore | Agent 1 records a restore signal outside the store. On it, start locked and require a PC unlock with a full sweep. Until then it is a documented limit | A2, A6 |
| **OD-P1f-3**, R2 | Tamper resistance of stored records | Decide after the first run (as agreed with Agent 6 in I8 §11). The checksum envelope is enough for the first, owner-supervised version. Agent 5 recommends a keyed MAC, with the key in the OS key store, before student use | A2, A6 |
| **OD-P1f-4** | Response records written before P1f | Keep: `legacy-unverified` goes to `needs-owner` | A2 |
| **OD-P1f-5** | `Buffer` for image encoding | Only in Agent 1's adapter layer | A2 |
| **OD-P1f-10** | Recognition cache | Memory only | A2 |
| **OD-P1f-11** | Ownership of `inkRecognition.ts` | Agent 2 owns whatever the helper reuses (route H), on Agent 2's conditions | A2 |
| **E3c** | Run E3b on the one real export, locally | The owner's choice. Results stay in the private folder and never reach cloud agents. Not needed for W1–W6 on synthetic data; needed before calibration (OD-I8-2 B) | A1 |
| **OD-F1** | Does choosing a reading on the PC trigger the answer? | No (Agent 10). Under OD-I8-2 (A), the confirmation authorizes a written ANSWER and never triggers one | A10 |
| **OD-F2** | Confidence on the PC | Words: "clear / unclear / not read" | A8, A10 |
| **OD-G2**, OD-E2 | Glyph conversion; render-boundary neutralization | Approve both (F-R1, F-R8) | A10, A2 |
| **OD-E1**, OD-E3 | Restore wording; journal-state names | Agent 10's wording and mapping | A10 |
| **OD-D1** | When to remove "not yet tested on a real tablet" | After the W6 physical run passes | A10 |
| **OD-D2**, OD-I1, OD-C1, OD-N1, OD-N2 | Onboarding exercise; "needs a person" items; "Maths" or "Math"; calculations-only fallback; free-memory display | No integration impact. Follow Agent 10's recommendations (OD-N2: both). Defer OD-N1 | A10 |
| **Paging acknowledgement** | `--paging-unobserved-ack` for an intensive laptop run | Per run, by the owner, never a default, until PIR-1 is met | A6, A7 |

### 7.3 Later (not needed for the first version or for student use)

| ID | Decision | Recommendation | Raised by |
|---|---|---|---|
| **OD-2** | The P2 versioned store (compare-and-set, revisions, deletion generations) | Needed before study persistence and before a second writer process; not for the first version | A5, A4, A6 |
| **OD-6** | Model context size | 4,096 tokens, provisional (part of the LLM approval) | A5, A7 |
| **OD-12**, OD-SQL-1..4 | Advanced-feature storage; built-in SQLite | Defer until OD-2 is implemented | A5, A11 |
| **OD-P1f-6** | Ledger index enumeration | Defer (a contract change) | A2 |
| **OD-P1f-8** | Ledger retention | The owner sets a period before release, together with Agent 2's token-retention rule | A2 |
| **E3d** | An optional local recognition model | Only if E3b and E3c fall short; each model is a separate decision with a memory plan | A1 |
| Agent 11 | Search namespace (a `store.ts` change); wider context; F09–F11 scope; equals policy; background-page import; T3-1 title; K1–K8 confirmation; any developer-mode or SDK experiment | Defer. Keep ANSWER as the only trigger | A11 |
| Authorizations | B3 upload to the tablet; physical sessions; tablet access | Separate owner authorizations at W6, under the laptop and physical rules | A1, A6 |

## 8. What approval of CC-1 and CC-2 would and would not do

**Approval would:**
- let Agent 1 (with Agent 2 for `recognition.ts`) apply the comments by a reviewed pull request
  (`docs/AGENTS.md` §3);
- fix the unit for W2 and W3;
- fix the store semantics for W1.

**Approval would not:**
- change any type;
- change any test outcome;
- merge anything;
- authorize any W step beyond W0.

## 9. Corrections to I8 (CP1–CP7)

| I8 text | Correction |
|---|---|
| §6: "Agent 1 owns `src/contracts`" | Agent 1 is the integrator of the folder. `recognition.ts` (and `llm.ts`) are Agent 2's, per their headers |
| §6: "Agent 2's and Agent 4's keys already comply" | Agent 2's keys do. Agent 4's compare-and-set path does; its plain `PrivateStore` path does not (§3) |
| §2 W0: "E3b, a local recognition model behind the helper" | E3b is the Windows built-in ink recognizer, with no model. With it, ANSWER needs OD-I8-2 (§5.2) |
| §3 item 6: "or refuse keys outside C-S3-2" | CC-2 makes derived names the rule (§3) |
| §4.3 and §8: I8-F1 and D-29 open | Fixed at A3 `bdbf998` (§1) |
| §4.3: OD-10 recommendation "`rule-based` until D-29 and P01 are fixed" | The condition is met; the recommendation changes (§7.2) |
| §4.2 and §8: I8-O1, a command word in a region classified as maths | On route H it is resolved on the helper side by Agent 8's rule H2 (every region read as text). Agent 8's measurement on realistic ink remains |
