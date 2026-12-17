# Owner decision register (integration)

Kept by Agent 5. It records owner decisions that affect integration, with the owner's conditions
and the requirements that follow from them.

**Entry 1: W0 approval.**
- **Source:** the owner's message accepting I8 checkpoint 8 (`1d85e12`) and the consolidated
  integration plan (`I8-APPROVAL-PACKAGE.md` §5).
- **Evidence cutoff:** facts cited are at cutoff P (`I8-APPROVAL-PACKAGE.md` §1). No new audit was
  run for this record.
- **Recorded, not applied:** no contract, test or product code changes with this record. The CC-1
  and CC-2 comments are applied by their content owners through `docs/AGENTS.md` §3, on the owner's
  instruction (§2).
- **Not authorized by this record**, each needing its own owner authorization:
  - any W step after W0;
  - Windows execution and model execution;
  - physical tests, tablet access and uploads;
  - merges;
  - firmware changes, wireless device contact and native document writes.
- **W1 handoff for Agent 1:** [W1-HANDOFF-AGENT1.md](W1-HANDOFF-AGENT1.md).

**Current package:** §9 consolidates every decision's status as of 03:35 UTC on 2026-12-16, including §8 and the notes after it.

## 1. Approved W0 decisions

The owner's words are quoted. The bullets below each quote say what follows from it.
- **Before physical delivery** means before any response is uploaded to a tablet (the W6 physical
  run).
- **Steps** (W1–W6) are those of `I8-APPROVAL-PACKAGE.md` §5.1.

### D1. CC-1: page units (approved with conditions)
> "Approve the coordinate clarification for supported, unrotated pages. Require validated page
> dimensions, aspect ratio and transforms. Refuse unsupported geometry rather than silently
> distorting it."

- **Units (unchanged):** every `Stroke.points` and every contract bbox is in page units, 1404 × 1872,
  with the origin at the top-left and y increasing downwards.
- **Conversion:** a producer converts from PDF points only after it has validated the page:
  - rotation 0 and portrait;
  - page dimensions, aspect ratio and every transform applied to the ink all fall within a
    supported set and tolerance that Agent 1 documents with evidence.
- **Reference (E2 export):** the page is 445 × 594 pt, so k = 1404 / 445 ≈ 3.155. Its aspect ratio,
  1.3348, is 0.11% from 1872 / 1404 = 1.3333, so its converted height is 1874.1 units, 2.1 over the
  page.
- **Refusal:** any other page gets a typed, content-free error and is reported to the owner. It is
  not recognized. Nothing on it is converted, rescaled or clamped.
- **Clamping:** kept only for overhangs within the documented tolerance. Agent 2 accepts boxes up to
  the page + 4 units.
- **Who:**
  - Agent 1: `DeviceClient.exportPages` (W2) and the helper's inputs (W3);
  - Agent 2: the `recognition.ts` comment, and `outlines.ts` if it is ever used on PDF input;
  - Agent 8: C1–C4 already report rotation.
- **Gate:** W2 exit.
- **Evidence:** synthetic PDFs. A supported page converts. Rotated pages, landscape pages, other
  page sizes and transforms outside the supported set are refused, and nothing on them is
  recognized.

### D2. CC-2: store semantics (approved with conditions)
> "Approve the storage clarification, with explicit collision handling and independently verified
> durability and cross-process atomicity. The in-memory mock is not evidence of these guarantees."

- **Collision handling:**
  - every record holds its exact namespace and key, and every operation checks them;
  - if the record under a derived name belongs to another namespace or key, the operation fails
    with an error, and that record is never returned, replaced or removed;
  - `keys` returns the keys held in the records;
  - derived names are unique without regard to case and are never a device name.
- **Independent verification:** with real files and real processes, by agents other than the
  implementer.
  - **Cross-process atomicity:** Agent 6's `s7StoreKit`, and Agent 2's I-2, I-3 and I-8 on the real
    store.
  - **Crash consistency:** Agent 9 kills the writer at each step of each write.
  - **Durability:** Agent 1 states how each write becomes durable before its promise resolves.
    Agents 9 and 6 check this by observing the call order and by review. A process kill cannot show
    durability against power loss, so any residual limit is recorded for the owner.
- **The mock is not evidence.** A test that passes on `createMemoryStore` shows only that callers
  behave correctly. It shows nothing about durability, atomicity or collisions.
- **Who:**
  - Agent 1: the W1 store and the `store.ts` comment;
  - Agents 2, 6 and 9: verification (§5);
  - Agent 5: aligning `store.compat` (§6).
- **Gate:** W1 exit.

### D3. OD-I8-1: Windows built-in recognition (approved as the candidate)
> "Approve Windows built-in recognition as the first-version candidate, conditional on Agent 6's
> P1–P6 requirements and final security review. Actual execution remains separately gated."

- **What it is:** E3b, the Windows built-in ink recognizer run through PowerShell: no model, no
  download, no network.
- **Route H:**
  - E3b runs as the helper behind Agent 2's `HelperTransport`, following Agent 8's rules H1–H7 and
    C1–C4;
  - Agent 2's classifier, command detector and thresholds stay unchanged;
  - route D, in which `inkRecognition.ts` produces results directly, is not used.
- **Conditions:** Agent 6's P1–P6 must be met, followed by Agent 6's final review of the exact script,
  whose SHA-256 the boot stub pins (P3).
  - P1: a fixed executable path.
  - P2: a minimal environment.
  - P3: a pinned script hash.
  - P4: bounded output, with the end marker outside the JSON.
  - P5: content-free diagnostics, and a refusal to run while PowerShell module logging or
    transcription is on.
  - P6: a fresh reviewed 30 s window, one heavy operation, the 300 MB watch, a stop on
    cancellation, and no retries.
- **Execution:** every run, including the first, needs its own owner authorization, with D11 in
  force.
- **Data:** synthetic ink only. Running on the real export (E3c) is a separate decision.
- **Gate:** W3.

### D4. OD-I8-2: PC confirmation of a handwritten ANSWER (approved, temporary)
> "Approve temporary PC confirmation following a handwritten ANSWER. Confirmation must be bound to
> the recognized command, question and document version. Never fabricate confidence or lower
> thresholds."

- **Trigger:** only a handwritten ANSWER starts the flow. A choice on the PC never starts one; this
  settles Agent 10's OD-F1 for the first version.
- **Flow:**
  1. A possible ANSWER below the threshold is held, not discarded.
  2. The PC shows the command and the question as recognized.
  3. The owner confirms.
- **Binding:** the confirmation names three things:
  1. the command occurrence, by its ledger identity;
  2. the recognized question, by a hash of its text and its region;
  3. the document version the reading came from.

  Before the AI runs, the flow checks all three, and any difference voids the confirmation.
  A confirmation:
  - is used once;
  - is stored with owner provenance;
  - never applies to another command, question or version.

  A new export of the page needs a new confirmation.
- **No fabricated confidence:**
  - the recognizer's confidence (0.5, or 0.3 with notes) is stored and shown unchanged;
  - the confirmation is recorded as a separate owner authorization;
  - thresholds stay as they are: ANSWER 0.9, LOCK AI 0.9, UNLOCK AI 0.95, floor 0.75, question 0.6;
  - the reply never presents the reading as confident.
- **Temporary:** this is for the first version, while the recognizer reports no confidence. It ends
  by owner decision, for example after calibration (OD-I8-2 option B).
- **Not covered: correction.** The approval binds the confirmation to the reading as recognized, so
  correcting the reading on the PC is a separate question (§4, Q1). Until it is decided, a rejected
  reading produces no answer, and the item stays with the owner.
- **Who:**
  - Agent 2: the held possible command, confirmed activation and the binding checks;
  - Agent 1: the PC confirmation command;
  - Agent 10: the wording;
  - Agent 6: review that tablet content can neither forge nor replay a confirmation.
- **Gate:** W3, and before physical delivery.

### D5. OD-4, option C: an unresolved LOCK AI suspends answering
> "Approve option C. Plausible, uncertain and crossed-out LOCK AI commands suspend answering
> persistently. Unlock requires explicit authorized PC action."

- **What suspends:** a LOCK AI that is plausible, uncertain or crossed out suspends answering
  (`lock-unresolved`). "Plausible" follows Agent 8's lock-unresolved rules.
- **Through E3b:** E3b reads every LOCK AI at 0.5, so every LOCK AI it reads suspends answering.
  Writing the detector misses altogether (Agent 8 R8.5: a LOCK AI split by the I's top bar) stays an
  open item for before student use.
- **Persistent:**
  - the suspension is written through the lock state and survives a restart;
  - it applies wherever it is seen, including the baseline and the first look;
  - neither a later reading without the command nor the passage of time clears it.
- **Unlock:**
  - only an explicit, authorized action at the PC lifts it, through Agent 1's PC command and the
    single lock writer (D10);
  - a handwritten UNLOCK AI does not lift it;
  - the owner gets one notice, not repeated.
- **Thresholds:** none is lowered to reduce over-locking.
- **Who:**
  - Agent 2: the hold;
  - Agent 1: the PC unlock command;
  - Agent 8: struck and split LOCK AI fixtures (R8.5);
  - Agent 10: the notice;
  - Agent 6: the workflow gate, in which a handwritten LOCK AI through the real recognizer suspends
    answering.
- **Gate:** before any Windows-ink run (W3).

### D6. The local model
> "Use the existing installed Ollama qwen2.5:1.5b model. No new model downloads. Treat 4096 context
> tokens as a candidate configuration subject to resource verification."

- **Model:** only the installed `qwen2.5:1.5b`, pinned by name and digest (D7). Nothing pulls,
  downloads or creates a model.
- **Missing or mismatched model:** the provider does not run, and the owner sees a content-free
  reason.
- **Context:** `num_ctx` 4096 is a candidate (OD-6). It becomes the configuration only after Agent 7
  has verified the resources (§5), with D11 in force.
- **Execution:** model execution needs its own owner authorization.
- **Other models:** E3d, or any other model, needs a new decision.
- **Gate:** W4.

### D7. OD-P1f-9: verified-local transport and digest verification
> "Require verified-local transport and model digest verification. Prepare the bounded read-only
> verification procedure."

- **Transport:** the chatbot runs only when Agent 2's `assessLocalTransport` returns
  `verified-local`. The evidence must be issued by Agent 1's network guard, which claims
  `claimLocalEvidenceIssuer` at start-up. `llm.local === true` is not enough.
- **Digest:** before the first model call in each bridge run, the digest of the installed model is
  checked against the pinned digest, by the procedure in §3.
- **Who:**
  - Agent 2: the readiness checks and the call;
  - Agent 1: the network guard, which allows exactly this call;
  - Agent 6: review.
- **Gate:** W4.

### D8. OD-3 and OD-P1f-1: identity and page count
> "Require keyed document identity and independently trustworthy page count before physical
> delivery."

- **Keyed identity:**
  - each notebook gets a per-installation keyed identity (OD-3 (a)), which fails closed when the
    device id is missing;
  - the key stays in the private root;
  - pages are identified within one snapshot by (snapshot hash, page-tree index), until Agent 1
    proves a stable page identity.
- **Page count:**
  - the expected count comes from a source independent of the exported file;
  - the recommended source is Agent 1's device metadata for the same document version as the
    export (Agent 6's condition);
  - a count that differs from the export fails closed.
- **Who:**
  - Agent 1: `DeviceClient` (W2);
  - Agent 2: consumes `expectedPageCount`;
  - Agent 6: confirms that the source is independent.
- **Gate:** before physical delivery. Without a trusted identity nothing activates (Agent 2's
  design), so W2 needs the identity already.

### D9. Cancellation, corruption, rollback and upload (OD-1, OD-8, OD-4b, OD-7)
> "Approve fail-closed cancellation, corruption handling, rollback uncertainty and upload
> reconciliation. Do not blindly retry uploads."

All four are approved as Agent 2 implemented them.
- **OD-1, cancellation:** a request-level cancel is durable and final. A pass cancelled at shutdown
  leaves its unclaimed entries for the next pass. A late response is discarded.
- **OD-8, corruption:** a corrupted stored response goes to `needs-owner` and is never uploaded.
  This depends on D2: `get` throws on a corrupt record.
- **OD-4b, rollback:** lock epochs are integers with a high-water mark. A record or mark that is
  absent, unreadable or inconsistent reads as locked.
- **OD-7, upload:** after an ambiguous upload, the bridge reconciles with the device and never
  uploads again blindly. Agent 1's upload reports `not-sent` only when no bytes left the PC.
- **Gate:** W2 (upload and reconcile port) and W5 (composition root).

### D10. OD-P1f-7: one lock writer, enforced
> "Defer multiple lock writers. Enforce the single-writer restriction."

- **No compare-and-set** for lock writes in the first version.
- **Enforced, not only documented:**
  - one process at a time holds an OS-held writer lease for the lock record (`lock`/`state`) and
    its high-water mark (`activation`/`lock-hwm`);
  - a write to either record from any other process fails and changes nothing;
  - the lease is released when its holder exits or crashes, and two holders are never possible;
  - PC lock and unlock commands run inside the bridge, or take the lease only when no bridge is
    running.
- **Within a process:** Agent 2's `lockChain` (one lock operation at a time) stays.
- **Scope:** these two records only. A single writer for the whole store would conflict with the
  cross-process `putIfAbsent` that CC-2 requires.
- **A second lock writer** needs compare-and-set (exclusive tokens, or P2) and a new decision.
- **Gate:** W1 (the store guard) and W5 (the bridge takes the lease).

### D11. PIR-1 and PIR-2 are mandatory
> "PIR-1 and PIR-2 are mandatory before intensive Windows recognition or model execution."

- **PIR-1:** the admission gate measures Windows paging and refuses to start unless paging is
  measured and settled.
- **PIR-2:** memory is monitored during each step, and the run stops at once below 300 MB available
  or on instability.
- **Who:** the production runtime implements both (Agent 1, with Agent 8's guard), and Agent 7
  verifies them.
- **No workaround:** the per-run `--paging-unobserved-ack` does not replace them for these runs.
- **Gate:** before W3, W4 and W6.

### R1. Agent 11's template filter stays disconnected
> "Keep Agent 11's template filter disconnected."

- `withoutTemplateInk` (`prototypes/agent11/integrationAdapters.ts`) is not called, and no Agent 11
  adapter is wired in.
- The first version is validated on blank pages only. A lined or template page is outside its
  acceptance scope (I8 §5).

### R2. F-R8 before physical delivery
> "F-R8 command-rendering safety must be resolved before physical delivery, not deferred until
> student use."

- **The fix:** Agent 2 applies `commandSafety.ts`'s command-line neutralization inside
  `renderResponsePdf` as well as in `composeResponse` (Agent 10 H-U2-1; OD-E2). After it, no
  producer can print a standalone ANSWER, LOCK AI or UNLOCK AI line.
- **Evidence:** Agent 10's `rem09-command-line` pair passes, and Agent 5 re-runs §7.
- **Gate:** moved from "before student use" to before physical delivery, alongside F-R1 (before
  W6).

## 2. Contract text with the conditions applied

This is the CP8 text (`I8-APPROVAL-PACKAGE.md` §2 and §3) with the D1 and D2 conditions added.
Comments only:
- no type, field, method, namespace or validator changes;
- the mock needs no change.

**What changed from CP8.** The owner confirms these when the content owner's reviewed change comes
up for approval.
- **CC-1:**
  - conversion only for a validated, supported page;
  - refusal for any other page;
  - clamping only within tolerance.
- **CC-2:**
  - the statement that the in-memory store is not evidence;
  - the collision clause;
  - one sentence that allows a record to be restricted to one writer process (D10).

### 2.1 CC-1

`src/contracts/recognition.ts` (content owner: Agent 2), immediately above `export interface BBox`:

```ts
/**
 * A rectangle in page units, the units of `Stroke.points` (device.ts): for a reMarkable 2 page,
 * 1404 x 1872 with the origin at the top-left corner and y increasing downwards. (x, y) is the
 * top-left corner; width and height extend right and down. Every bbox in this file
 * (RecognizedBlock.bbox, ActivationEvent.bbox) uses these units. Boxes from PDF input follow the
 * conversion rule of Stroke.points in device.ts; a page that rule refuses produces no boxes.
 */
```

`src/contracts/device.ts` (content owner: Agent 1), replacing
`/** Points in page coordinates (reMarkable 2 page: 1404 x 1872). */`:

```ts
  /**
   * Points in page units: reMarkable 2 page coordinates, 1404 x 1872, origin at the top-left
   * corner, y increasing downwards. Points are converted from PDF points only for a supported
   * page: unrotated and portrait, with page dimensions, aspect ratio and ink transforms that the
   * producer has validated against its documented supported set and tolerance. Such a page is
   * converted with one factor for both axes, k = 1404 / (page width in points); a point outside
   * the page by no more than that tolerance is clamped to it. Any other page is refused with an
   * error and reported. Its geometry is never converted, rescaled or clamped.
   */
```

`src/contracts/device.ts`, immediately above `readonly width: number;` in `NotebookPage`
(unchanged from CP8):

```ts
  /** Page size in the units of Stroke.points: 1404 x 1872 for a reMarkable 2 page. */
```

### 2.2 CC-2

`src/contracts/store.ts` (content owner: Agent 1), the whole file. The first three lines and every
declaration are unchanged.

```ts
// Shared contract (owner: Agent 1). Types only. The production implementation lives under the
// private data root outside the repository (SECURITY.md §4); cloud agents use the in-memory store
// in tests/mocks/memoryStore.ts. Keys are opaque and namespaced per agent area.
//
// Every implementation guarantees the following. Callers rely on it and fail closed otherwise.
// The in-memory store demonstrates none of the durability, cross-process or collision guarantees:
// a production implementation is accepted only after they have been verified with real files and
// real processes, independently of its author.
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
// - Collisions: every record holds its exact namespace and key, and every operation checks them.
//   If the record under a derived name belongs to another namespace or key, the operation fails
//   with an error and never returns, replaces or removes that record. keys returns the keys held
//   in the records.
// - Values: every value of up to 4 MiB is stored. A larger value may be refused with an error that
//   leaves the previous record unchanged. A value is never truncated or partly stored.
// - Concurrency: putIfAbsent is the only operation that decides between concurrent writers:
//   across processes, exactly one caller gets true. Concurrent put or delete calls on one key from
//   different processes take effect in no defined order, so a record that more than one process
//   writes needs a compare-and-set protocol built on putIfAbsent. An implementation may instead
//   let only one process write a record; a write to it from any other process then fails with an
//   error and changes nothing. The lock record is kept to one writer this way until it has such a
//   protocol.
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

## 3. Bounded read-only digest verification (D7; a procedure, not yet run)

Prepared for review by Agents 2, 1 and 6. Nothing here runs until the owner authorizes model
execution at W4.

**Purpose.** Before the first model call in a bridge run, show that the model installed under the
pinned name has the pinned digest, without changing anything on the machine.

**Preconditions.**
- The owner has authorized the run, and D11 is in force.
- The chat endpoint configuration passes Agent 2's `checkLocalEndpoint` with no problems.
- The configuration holds the pinned name `qwen2.5:1.5b` and a pinned digest, written as `sha256:`
  followed by 64 lowercase hex digits.

**Pinning, done once.** In an owner-authorized step, the owner records the digest that this same
call reports for the pinned name. This trusts the installed model on first use, and every later run
detects a change. Whether that is enough is Q2 (§4).

**The call.**
- Exactly one `GET http://127.0.0.1:11434/api/tags`:
  - the loopback literal and the port from Agent 2's `TRANSPORT_LIMITS`;
  - no body, no credentials, no query, no proxy;
  - redirects treated as errors;
  - a 5 s timeout;
  - at most 1 MiB of response, enforced before parsing.
- It is made by the network guard and allowed for this call only. The path is never added to the
  chat transport's `ALLOWED_PATHS`.

**Pass only if** all three hold:
1. The status is 200 and the body is JSON within the cap.
2. Exactly one listed model has the pinned name.
3. Its digest, written as `sha256:` with lowercase hex, equals the pinned digest.

**Otherwise fail closed:**
- no model call in this bridge run;
- a content-free code for the owner;
- no retry, no fallback model and no second call.

**Never:**
- pull, push, create, copy or delete a model, or touch any `blobs` path;
- contact any host but the loopback literal;
- send any data;
- put prompt or response text in diagnostics.

**Residual limit.** The check shows what was installed at start-up. A model replaced while the
bridge runs is detected at the next start. Every reply's model name is still checked (Agent 2 R5).

**Evidence (in the cloud, synthetic).** Agent 2's tests, against a fake loopback server, show:
- a match passes;
- each of these fails closed with its own code: a mismatch, a missing name, two entries with the
  pinned name, an oversize body, a timeout, a redirect, a non-JSON body, a status other than 200;
- exactly one request is made, and no forbidden path is ever requested.

Agent 6 adds the procedure to `s6LocalAiAcceptance`.

## 4. Questions the conditions raise (for the owner)

| # | Question | Agent 5's suggestion | Until it is decided |
|---|---|---|---|
| Q1 | May the owner correct the recognized command or question on the PC, rather than only confirm it (D4)? | Not in the first version. A wrong reading is rejected and nothing is answered. Correction would turn the PC into an input channel | A rejected reading gets no answer |
| Q2 | Is trust on first use enough to pin the model digest, or must it also match a published digest (D7)? | Trust on first use, after Agent 6's review. Checking a published digest needs network access that the guard forbids | No model execution |

## 5. Minimum contributions at later checkpoints (Agents 2, 6, 7 and 9)

Only what each checkpoint needs. The items for before student use are unchanged from
`I8-APPROVAL-PACKAGE.md` §5.3. Every Windows run needs a separate owner authorization.

**At every step, with assertions unchanged:**
- Agent 9: E2E-1..5;
- Agent 6: `s7Workflow`;
- Agent 5: the §7 test, the compatibility suites and the combined tree.

| Checkpoint | Agent 2 | Agent 6 | Agent 7 | Agent 9 |
|---|---|---|---|---|
| **W1** store | Store-adapter hook in `securityRemediation`, using the same `openStore(dir)` module as Agent 6's kit, so I-2, I-3 and I-8 run on the real store, with I-2 and I-8 in two processes. Confirm the lock code fails closed when a write is refused because it does not come from the single writer | Run `s7StoreKit` on the store. Review the collision handling and the writer lease | — | Crash consistency on the real store: kill at each write step. Check durability by the observed call order. Both through `openStore(dir)` |
| **W2** device | Confirm identity and `expectedPageCount` handling against Agent 1's `DeviceClient` (`a2polling` 9/9) | Confirm that the page-count source is independent (D8) | — | — |
| **W3** recognition | Route H helper integration. The D5 hold. The D4 held possible command, bound confirmation and owner provenance, with no confidence change. Confirm no contract change is needed, or propose one under `docs/AGENTS.md` §3 | Final review of the E3b script (P1–P6, pinned hash). Review the D4 binding: no forgery, no replay. The D5 workflow gate | Verify PIR-1 and PIR-2. Declare the helper's peak memory | — |
| **W4** model | Enforce `verified-local`; the §3 call; the conformance kit on the provider | `s6LocalAiAcceptance` on the provider; review §3 | Verify resources for 4096 tokens with the installed model, the helper and the bridge together; PIR-1 and PIR-2 for model runs | — |
| **W5** root | The composition root with Agent 1: recover, then deliver; scope check; full exports; baseline sweep; change detection | `s7Workflow` on the real root | — | E2E-1..5 on the real root (Agent 9 blocker 5) |
| **Before W6** physical | F-R1/G02 and F-R8 fixed | Agent 6 S4 §2.8 fail-stop rules for the run | Resource policy for the run, with PIR-1 and PIR-2 in force | — |

## 6. Agent 5 follow-ups (own files, at the checkpoints)

- **Before the W1 checkpoint:** align `tests/agent5/compat/store.compat.test.ts` with CC-2.
  - Its todo refs 40 and 41 predate CC-2. They expect refusals that CC-2 rules out: values over
    64 KiB, and path-like, reserved and case-variant keys.
  - Under CC-2 those keys stay distinct, and values up to 4 MiB are stored.
  - Add an adapter hook, so the suite runs on the real store.
- **At W2:** bring S2 `toContractStrokes()` in `tests/integration/agent5/firstWorkflow.test.ts` in
  line with D1: validate, refuse, and clamp only within tolerance. Today it converts every page and
  clamps everything.
- **At each step:** re-run the §7 test, the compatibility suites and the combined tree.
- **Promote** the I8-F1 todo to a plain test (already planned).
- **Status at I9** (`I9-CRITICAL-INTEGRATION.md` §3, §4):
  - done: the `store.compat` alignment with CC-2, with the adapter hook, and the I8-F1 promotion;
  - aligned with D9: `a2.compat` #24b and #36a–#36c;
  - aligned with D8: the `a2polling` page-count cases;
  - waiting for W2: the S2 converter.

## 7. Decisions still open

These are as in `I8-APPROVAL-PACKAGE.md` §7.2 and §7.3, except where this table says otherwise.
None of them blocks W1.

| ID | Status |
|---|---|
| OD-6 | Settled by D6 as a candidate, subject to resource verification |
| OD-F1 | Settled by D4 for the first version: the confirmation follows a handwritten ANSWER and never starts one |
| OD-E2 | Its deadline is set by R2. The placement at the render boundary is as recommended |
| Paging acknowledgement | For intensive recognition and model runs, superseded by D11. For other runs, still open |
| E3d and any other model | D6 rules out new downloads. Any change needs a new decision |
| Agent 11's requests | Deferred. The template filter stays disconnected (R1) |
| OD-10; OD-9 (against C-S3-4); H6-2, OD-M1, OD-M2; OD-5; OD-11/D-2; OD-P1f-2, -3, -4, -5, -10, -11; E3c; OD-F2; OD-G2; OD-E1, OD-E3; OD-D1, OD-D2; OD-I1, OD-C1, OD-N1, OD-N2 | Open. Needed before student use (§7.2) |
| OD-2; OD-12 and OD-SQL-1..4; OD-P1f-6; OD-P1f-8 | Open. Later (§7.3) |
| Authorizations: B3 upload to the tablet, physical sessions, tablet access, Windows execution, model execution | Not given. Each is a separate authorization |

## 8. Decision package at cutoff R (status, not new decisions)

This section records no decision. It consolidates what is approved, what is proposed, and how far
each approved decision is implemented and verified. Evidence is at cutoff R
([CONTINUOUS-INTEGRATION.md](CONTINUOUS-INTEGRATION.md) §1).

**Numbering.** The D numbers here are this register's D1–D11. The "owner decisions D1–D8" in
`I4-CONTRACT-FINAL.md` are an older, different series.

### 8.1 Approved: implementation and verification

| Decision | Implemented at R | Verified at R | Next gate |
|---|---|---|---|
| D1 CC-1 page units | No. Not applied to the contract. Agent 2's reading path scales each axis separately (I9-P1). | No | contracts pull request; I9-P1 |
| D2 CC-2 store | No. Not applied; no production store yet (Agent 1). | Suite ready (`store.compat`, `A5_STORE_ADAPTER`); crash verification by Agent 9 pending | W1 exit |
| D3 route H | In part. Agent 1's helper and Agent 2's transport exist; nothing executed. | Synthetic only; stroke order broken (I9-R1) | E3e; Windows execution authorization |
| D4 PC confirmation | In part. The invariant holds (an unscored reading gets 0.5 and never activates). The confirmation is not implemented (Agent 2 W3; Agent 1 `confirm`). | Invariant: Agent 6 S8-D4, Agent 5 `readingPath` and `firstWorkflow` `[I9]` | W3; before physical delivery |
| D5 unresolved LOCK AI | No (Agent 2 W3; Agent 1 `unlock`). Agent 2's documents now say so. | Tests ready: Agent 6 S8-D5 ×3 (todo), Agent 5 `[D5]` (todo) and `[D5 control]` (passes) | W3 |
| D6 local model | In part. `QWEN25_1_5B_PROFILE` at 4096 tokens (Agent 2); a provider requesting `num_ctx` 4096 is not there yet (Agent 1). | Resources not measured (model execution not authorized) | W1/W4 |
| D7 digest procedure | Written (§3), not run | No | its own authorization |
| D8 identity and page count | Consumer side in Agent 2 (`IdentitySource`, page count); Agent 1's producer is not implemented | `a2polling` page-count cases pass with a trusted count | W1/W2; before physical delivery |
| D9 OD-1, OD-8, OD-4b, OD-7 | Yes (Agent 2) | Yes: `a2.compat` #24b, #36a–#36c pass at R | none |
| D10 one lock writer | Within one process, yes (Agent 2's lock chain). Not across processes: this needs Agent 1's single-instance guard, and the PC actions must run in the bridge process. | In-process: `a2lockrace` passes | W1 guard; W3 PC actions |
| D11 PIR-1, PIR-2 | Not evidenced; no intensive run is authorized | No (Agent 7 verifies) | before W3, W4, W6 |
| R1 template filter disconnected | Holds: `withoutTemplateInk` has no caller in `src/` | Yes (search at R) | none |
| R2 F-R8 before physical delivery | No | No | before W6 |

### 8.2 Proposed: waiting for the owner

| ID | Question | Agent 5 recommendation | Blocks |
|---|---|---|---|
| I9-1 (E3e) | One read-only native download of the synthetic E2 notebook over the official USB web interface | Authorize, with Agent 6's OD-S8-1 and OD-S8-2 conditions | recognition evidence: the critical path, item 1 |
| I9-3 | Accuracy gate | Measure after E3e; keep 90% for student use | W3 onward |
| I9-7 | Route H or Agent 2's reading path | Allow either under D3's two conditions; measure E3e through both | E3e measurement |
| I9-2 | CC-1b (comments only) | Approve | contracts pull request |
| OD-R1 (new) | Token retention TR-1..TR-3 (CONTINUOUS-INTEGRATION.md §3.2). Agent 2's ledger says retention is an owner and Agent 5 decision. | Approve after Agent 6 reviews the restore trade-off | Agent 9 endurance; list() cost |
| Q1 | Correction on the PC (D4) | Not in the first version | none |
| Q2 | Model digest pinned on first use (D7) | Pin on first use, after Agent 6's review | D7 run |
| I9-6 | E3d and any other model | No change now (D6) | none |
| OD-S8-1..4 | Agent 6's S8 decisions (download, template URL, E3b exception, implicit ink and text collection) | As Agent 6 recommends in `S8-SECURITY.md` | E3e, E3b execution |
| Ledger history | One ledger entry and one claim record per request are kept for ever (191 B per request under OD-R1) | Keep for the first version; decide with OD-2 | none |
| §7 list | OD-10, OD-5, OD-9, OD-11 and the rest | As in §7: before student use, or later | none for the first version |

**Not given and not requested here:** any W step after W0; Windows execution; model execution;
tablet access and uploads; merges.

### 8.3 Changes at cutoff S (status, not new decisions)

Evidence: [CONTINUOUS-INTEGRATION.md](CONTINUOUS-INTEGRATION.md) §9.

**Approved decisions whose status changed:**

| Decision | Implemented at S | Verified at S | Next gate |
|---|---|---|---|
| D5 unresolved LOCK AI | **Yes** (A2 `f6cd879`): suspension source `unresolved`; only `pcLiftSuspension` with an owner action lifts it | Agent 2's tests; Agent 6 S8-D5; Agent 9 R9-D5a, b and d; Agent 5 `[D5]` | Agent 1's PC `lift` action in the bridge process (§9.6); Agent 9's R9-D5c harness |
| D4 PC confirmation | In part: owner-action kinds `confirm-answer` and `reject-answer` exist; no held-request API yet | invariant as at R | Agent 2 W3; then Agent 6's S9 kit through an Agent 5 adapter |
| D10 one lock writer | Owner actions are in-process objects, so the PC actions cannot run in another process | `a2lockrace`, `[D5]` | Agent 1's single-instance guard |

**Proposed: new or changed.**

| ID | Question | Agent 5 recommendation | Blocks |
|---|---|---|---|
| OD-R1 (changed evidence) | Token retention TR-1..TR-3 | Unchanged: approve after Agent 6 reviews the restore trade-off. Agent 9 verified it independently and its tests are exact under either policy. | `list()` cost (Agent 9 R9-E01); storage growth |
| OD-T1 (new) | Agent 3 §10: may one host module in Agent 1's area (`src/cli/solverThreads.ts`) import `node:worker_threads`, listed in Agent 1's `ALLOWED_IMPORTS`? | Approve after Agent 6's review (S6-K boundary). Not needed for the first version: the in-process stall is bounded at 2 s. | nothing for the first version; cancellation latency |
| I9-1 (E3e, changed) | One read-only native download of the synthetic E2 notebook | Unchanged. Agent 1's procedure is now prepared with the gate closed (`docs/E3E-PROCEDURE.md`, at most 4 requests). Agent 6 should first review the two static-safety pins it changed. | recognition evidence: critical path item 1 |


### 8.4 Changes at cutoff T (status, not new decisions)

Evidence: [CONTINUOUS-INTEGRATION.md](CONTINUOUS-INTEGRATION.md) §10.

**Approved decisions whose status changed:**

| Decision | Implemented at T | Verified at T | Next gate |
|---|---|---|---|
| D11 PIR-1, PIR-2 | **As a component:** Agent 7's governor and governed ports (`ddf7768`, under `benchmarks/`; not in the application) | Agent 7's tests; through Agent 2's real flow in Agent 5's reference root (two cases pass) | T-G1 and T-G2 fixed; placement (OD-T2); Agent 7's Windows acceptance; before the measurement after E3e, W3, W4 and W6 |
| D5 unresolved LOCK AI | Unchanged (A2 `f6cd879`) | The lift through Agent 10's companion passes; **the companion cannot show the suspension** (T-A10-1, T-A10-3) | Agent 10's view fix; Agent 1's port mapping (§10.8) |

**Proposed: new or changed.**

| ID | Question | Agent 5 recommendation | Blocks |
|---|---|---|---|
| OD-T2 (new) | Where does Agent 7's resource governor live in production, and who owns it? | Agent 1 places it in its runtime area and owns it there; Agent 7 stays its verifier. Alternatively the owner grants Agent 7 a production area. In either case, after T-G1 and T-G2 are fixed and Agent 6 has reviewed it. | D11, and with it every intensive Windows run |
| OD-T1 (changed scope) | As at S | Agent 6's review should also cover S9-WK1 for Agent 3's threads: an error message crosses the thread boundary, truncated to 200 characters (`isolation.ts:123`). | as at S |
| I9-1 (E3e, condition added) | As at S | Unchanged for the read-only run. Agent 11's O-N1 and O-N2 (case-variant page file, overlapping entries, missing page read as no ink) are fixed before native ink feeds recognition or activation. | as at S |
| OD-2 (production store, condition added) | As before | Agent 4's opt-in layout binds to `putIfAbsent` and keeps memory off. Enabling it also needs a decision on plain-layout records, which the production layout does not read (migration or accepted loss). | study persistence |

**Not decisions; for the owner's information:**
- Real-handwriting acceptance (Agent 8, R8.7) now needs at least 75 LOCK AI samples and 150
  crossed-out words in held-out sessions. Synthetic results never count.
- No finding at T needs a shared contract change.
- Agent 2 and Agent 7 settle T-G1 between them with Agent 2's existing `UPLOAD_NOT_SENT` marker.

### 8.5 Changes at cutoff U (status, not new decisions)

Evidence: [CONTINUOUS-INTEGRATION.md](CONTINUOUS-INTEGRATION.md) §11. Each entry is marked
**approved**, **proposed**, **implemented** or **verified**; a recommendation is never an approval.

**Approved decisions whose status changed:**

| Decision | Implemented at U | Verified at U | Next gate |
|---|---|---|---|
| D5 unresolved LOCK AI | Agent 2 `f6cd879` (unchanged). Agent 10's companion binds it (`4ba9621`). | Agent 6 (S8-D5) and Agent 9 independently. Through the companion in Agent 5's reference root, the suspension is shown with only the owner's lift, and after a restart without made-up details. | T-A10-2 (notes); Agent 1's port (§11.7) |
| D10 PC actions in the bridge process | not in the application (Agent 1) | Agent 6 agrees with point 3: otherwise the action is a second lock writer | Agent 1's PC command |
| D11 PIR-1, PIR-2 | As at T. Agent 7 adds acceptance adapters and `startupChecks()` (`418c42d`). | Agent 7's integration tests; Agent 5's reference root | as at T, plus: no heap flag; U-H1 on a Node 24 laptop |

**Proposed: new or changed.**

| ID | Question | Agent 5 recommendation | Blocks |
|---|---|---|---|
| OD-R1 (**recommendation changed**) | Token retention TR-1..TR-3 | **Adopt only with S9-RT2:** a finished request keeps one compact terminal fact, every later advance refuses for it, and a marked record goes to `needs-owner`. Agent 6 showed that OD-R1 as proposed delivers a restored request twice (RT2). The alternative is that the owner accepts that residual within S6-D08c. Agent 2 implements; the owner decides. | Agent 9's endurance (`list()` cost); storage growth |
| I9-1 (E3e, **blocked**) | As at S and T | **Not before S9-NR2 is fixed and verified.** Agent 6's authorization review: a 22.7 MiB archive under the 32 MiB cap takes 4.5 GB to read. Agent 1 bounds the reader to 300 MB of growth; Agent 6's test verifies it. Then the owner decides OD-S8-1 and OD-S8-2. | the first native-ink evidence |
| OD-T2 | As at T | Unchanged. Agent 7's report also leaves the placement to Agent 1's root. | as at T |

**Not decisions; for the owner's information:**
- **Owner's reading of "no automatic retry" (T-G1).** A refused stage never ran. Agent 5 recommends
  that a composed answer whose render or upload was refused is kept and delivered once the governor
  admits it again; after a halt that needs the owner's resume. If the owner prefers, it goes to
  `needs-owner` instead. Either way it must not be deleted as `failed`, which is what happens today.
- **No finding at U needs a shared contract change.** The proposed T-G1 fix uses Agent 2's existing
  `UPLOAD_NOT_SENT`; R-C1 uses Agent 4's existing `NEEDS_CLARIFICATION`.
- **S9-X1 is fixed** (Agent 4 `5bbe1e6`). Agent 6's S9 requirements before Agent 4's study service is
  wired in otherwise stand.

### 8.6 Changes at cutoff V (status, not new decisions)

Evidence: [CONTINUOUS-INTEGRATION.md](CONTINUOUS-INTEGRATION.md) §12. Each entry is marked
**approved**, **proposed**, **implemented** or **verified**; a recommendation is never an approval.

**Approved decisions whose status changed:**

| Decision | Implemented at V | Verified at V | Next gate |
|---|---|---|---|
| D4 held ANSWER, confirmed at the PC | **Agent 2 `cbba702`** | **Agent 6** (its own adapter: kit 22 of 22, owner actions, deletion of held readings); **Agent 9** (`2034429`); **Agent 5's reference root** (confirm, decline, and R5 over Agent 1's exports); after V, through Agent 10's companion (`602ff4f`) | Agent 1's PC actions: the R5 job, D4-P storage, actions minted only on the owner's click (R2), no id or binding shown (R4) |
| D11 PIR-1, PIR-2 | Agent 7 `6a93661`: solver threads refused when their heap limit is not in force (OD-T1-L). After V, `380963b`: an allocation probe, `not-sent` marking, a delivery-pass guard. | Agent 5's root: V-A7-1 at V, fixed after V; T-G2 fixed after V; T-G1 narrowed, still open on Agent 2's side | as at U, plus the young-generation limit in Agent 1's spawn |

**Proposed: new or changed.**

| ID | Question | Agent 5 recommendation | Blocks |
|---|---|---|---|
| OD-T1 (**reviewed by Agent 6**) | Isolated solver threads (Agent 3, `CONTRACT_PROPOSALS.md` §10) | **Approve, with Agent 6's conditions** (S9 §10.5):<br>- one host module, `src/cli/solverThreads.ts`, with a fixed entry;<br>- `resourceLimits`: old generation 64 MB, young generation 48 MB (measured, §12.3) and stack 4 MB;<br>- `maxThreads` 1, governed starts, `close()` at shutdown;<br>- OD-T1-R: no retry after a resource failure;<br>- OD-T1-L: the limit verified at start-up by allocation.<br>Implemented today only as test wiring: Agent 3 `9e1af94`, Agent 7's `spawnGate` and checks, Agent 5's root. | containing a solve at shutdown (Agent 7 F-1); without it the in-process stall stays bounded at 2 s |
| OD-R1 | As at U | **Unchanged: adopt only with S9-RT2.** Agent 9 now objects to TR-1..TR-3 as proposed, which agrees with that condition. | release, not the first version |
| I9-1 (E3e) | As at U | **Unchanged: blocked on S9-NR2.** Agent 1 has not moved since `507b6ed`. | the first native-ink evidence |
| OD-T2 | As at T | Unchanged. | as at T |

**Not decisions; for the owner's information:**
- **No finding at V needs a shared contract change.**
  - Agent 4's `recordExam` is on its local `StudyEngine`, and Agent 2's flow has no caller yet.
  - The D4 inputs that Agent 10 asked about (PI-3, PI-4) are Agent 2's local holds API.
- **Of Agent 10's questions, only INT-09 would need a contract change.** That is the deferred §4.2
  row 9.2 (alternative readings, after E3e calibration). It is not proposed now.

**After V (00:46 UTC; reported separately, CONTINUOUS-INTEGRATION §12.10 and §12.11).** No decision changes.
- **OD-T1** (proposed; recommendation unchanged):
  - **Implemented** by Agent 7 at `5c399ba`, as test wiring: Agent 7's `SOLVER_RESOURCE_LIMITS` now carries the young-generation value of condition 3, and its check refuses limits without one.
  - **Implemented and verified** in Agent 5's reference root: the check runs before the first solver thread, on Node 22 and 24, with and without the heap flag.
  - **Not yet** in Agent 1's production root.
- **OD-R1** (proposed; recommendation unchanged: adopt only with S9-RT2). New evidence, from a scratch variant that was never pushed:
  - TR-1 to TR-3, plus one terminal fact per request, pass Agent 6's RT1 and RT2, Agent 9's three safety scenarios, `growth6`, and Agent 2's own 562 tests.
  - Delivery outcomes are unchanged in the endurance workloads. One behavior differs: an older record of a delivered request, restored from a backup, goes to the owner once instead of replaying forward silently. It is still never uploaded again.
  - Storage is 3 keys per finished request, against 2 keys plus 4.0 to 4.9 tokens today.
  - The condition is therefore achievable in one ledger. Implementing it is Agent 2's. Agent 9's accounting would need a third documented policy.

**After V, fourth check (01:20 UTC; reported separately, CONTINUOUS-INTEGRATION §12.13).** No decision changes.
- **OD-T1** (proposed; recommendation unchanged):
  - **Implemented** by Agent 7 at `cd3aefc`, for Agent 6: the governor is a precondition of the start-up check, so a root that leaves it out gets no solver threads.
  - **Implemented and verified** in Agent 5's reference root: one governor for the process, created before the check.
  - **Not yet** in Agent 1's production root.
- **S9-X4 is a fix, not a decision.** Agent 4's `examRestriction` reader is an optional field of its own `StudyDeps`, so no shared contract changes. Agent 4 marks the shape as a proposal.

**After V, later commits (01:32 UTC heads; reported separately, CONTINUOUS-INTEGRATION §12.14).** No decision changes.
- **OD-R1** (proposed; recommendation unchanged: adopt only with S9-RT2). Agent 9 now documents the condition as a policy, `terminal-fact`: an entry has no token and one fact once its terminal write is done. The scratch variant passes Agent 9's endurance suites and restore cases, but it retires tokens in the next full scan, so it does not meet that definition. A ledger for this decision retires an entry's tokens at the terminal write. That design is Agent 2's.
- **OD-T1** (proposed; recommendation unchanged). Agent 3's `startAttempts` (OD-T1-R) is implemented at `32b8eb0` and verified in Agent 5's reference root. It is not yet in Agent 1's production root.

**After V, OD-R1 against Agent 9's R9.7b (02:30 UTC; reported separately, CONTINUOUS-INTEGRATION §12.17).** No decision changes.
- **OD-R1** (proposed; recommendation unchanged: adopt only with S9-RT2).
  - Agent 9's `cbe7121` accepts retirement at the next full scan under `terminal-fact`. The previous paragraph's "a ledger for this decision retires an entry's tokens at the terminal write" no longer holds.
  - R9.7 found one real gap in the scratch variant: it refused the owner's close of a restored request (Agent 6's S9 §7, note 4c). With the close allowed, and with the close retiring that request's tokens at once, the variant passes all 12 of R9.7, Agent 9's `retention6`, Agent 6's `s9Retention` and Agent 2's 397 tests.
  - The tested requirement for Agent 2 has five points (§12.17): the fact before any retirement; every other advance refused, and a restored record sent to `needs-owner`; only a terminal close from `needs-owner`, keeping the fact; one of two retirement points; the full scan repairs a missing fact before it retires tokens.
  - The retirement point is Agent 2's design choice.

**After V, the #15 candidate (03:15 UTC; reported separately, CONTINUOUS-INTEGRATION §12.20).** Two new proposed decisions. No earlier decision changes.
- **#15 itself is a fix, not a decision.**
  - Implemented by Agent 2 at `eb9b42d` (candidate `038d843`, head `0ca3e16`).
  - Verified through Agent 5's reference root: both #15 root tests pass.
  - Agent 6's independent verdict is pending.
- **OD-P13a (new; proposed by Agent 2, routed by Agent 5): an answer-key request bound to the original paper.**
  - Source: Codex 2 §2, "Require a separate explicit request bound to the original paper and recheck before reveal."
  - Proposal: Agent 2's `docs/agent2/EXAM-DISPATCH.md` §5.3 at `038d843`.
    - `AnswerKeyRequest` gains a required `paperSha256`. It is the SHA-256 of the paper's canonical JSON (title, then each question's prompt, topic, difficulty and answer, in order), recorded when the paper was delivered.
    - `authorizeAnswerKey` refuses a missing or malformed value (`not-requested`) and a different one (`paper-mismatch`).
    - The caller reads `engine.studyLock(requestKey)` immediately before `answerKeyFor`.
  - Status:
    - Proposed, not implemented.
    - Implemented and tested at `eb9b42d`: the request is separate and explicit, and a malformed lock state never releases a key.
    - No runtime path releases a key today: the flow never calls `answerKeyFor`. The amendment is not on the critical path to the first physical application.
  - Compatibility:
    - The type is Agent 2's own, in `src/ai/study.ts`; there is no change to `src/contracts`.
    - Agent 9's `study2` test needs one added field.
    - With P-13's `StudyService.answerKey(examId)` (Agent 4), the fingerprint becomes a second guard.
  - **Agent 5's recommendation:** approve it as an amendment to P-13, to be implemented with the first runtime path that releases a key. The component that authorizes the key (Agent 2) also records `paperSha256` at delivery, so both sides use one canonical form.
- **OD-L11 (new; proposed): how Agent 7's governed upload closes #15's L11 window.**
  - Option 1, Agent 7 `f76229f`: admission on the last reading, which can be up to one sampler interval old.
    - It closes L11 for uploads.
    - It changes the owner's floor check for uploads to a slightly older reading. The root's T-G1 guard and limit tests and Agent 9's T-G1e fail, and Agent 9's L11 tests can no longer reach their window.
  - Option 2, Agent 2's §5.1: keep fresh admission and add one re-check of the caller's signal after the sample, for every stage.
    - All #15 acceptance sets and all T-G1 tests pass (§12.20, tree B).
    - It also removes a process-exit path in every stage (§12.20, finding 1).
    - Agent 7's C-8 test changes, and Agent 2 must also make a durable cancellation abort tracked work (finding 3).
  - **Agent 5's recommendation:** option 2. With option 1, the one-line re-check is still needed for the other stages.
  - Scope: Agent 7's runtime is outside every open queue item. C3 or the owner decides whether this belongs to #15.

**After V, #15 verified and #6 confirmed (03:35 UTC; reported separately, CONTINUOUS-INTEGRATION §12.21).** One new proposed decision. No approved decision changes.
- **OD-L11: implemented and verified.**
  - Agent 7 implemented option 2 at `6f1e4ff`: fresh admission, and the caller's signal re-checked after the reading in every stage.
  - Verified by Agent 6 (PASS, #15 7757817219), Agent 9 (L11 passes, #16 7757758432) and Agent 5's root.
  - Whether the change belongs to #15 is still C3's call.
- **#15:** verified by Agents 6, 9 and 5; closing it is C3's decision.
  - One residual, Agent 2's: the owner's cancellation while an upload waits for admission still uploads (§12.21, a failing root todo).
- **OD-P13a:** unchanged, proposed.
- **D1 (CC-1):** Agent 2's reading path now uses one factor (I9-P1, fixed at A2 `6aacb39`).
  - Verified by Agent 8 against its CC-1 conversion, and by Agent 5's `readingPath` (0.00 units).
  - Still not applied to `src/contracts` (the contracts pull request).
- **D3 (route H):** the stroke order (I9-R1) is fixed at A2 `6aacb39`. Verified by Agent 8 and Agent 5, synthetic only. E3e still gates real evidence.
- **OD-R95 (new; raised on #6 by Agent 2, suggested by Agent 8): what the stroke-native route takes.**
  - Agent 9 restated its own R9.5 D: the helper receives the producer's order unchanged.
  - A newest-first PDF page therefore reaches the helper newest first. An online recognizer needs pen order, and PDF drawing order is not pen order (Agent 8, E3b guidance H3).
  - Options:
    - (b) the stroke-native route takes native strokes only, and PDF pages go to Agent 2's reading path (text or raster);
    - Agent 1 reverses PDF ink, which is safe only once E3e shows a strictly newest-first export;
    - (c) a declared stroke order on the page, which would be a contract proposal; none is made.
  - **Agent 5's recommendation:** (b) for the first version. It refines D3 and stays within I9-7 ("allow either; measure E3e through both"). The owner decides; Agent 1 implements the routing.

**After V, #15's residual fixed (04:11 UTC; reported separately, CONTINUOUS-INTEGRATION §12.23).** No decision changes.
- **The residual:** the owner's cancellation during the upload's admission wait is fixed at Agent 2 `f381ad7`.
  - Verified by Agent 5's root, by Agent 6 (#15 7758597367) and by Agent 9 (L20, #15 7758761883).
  - Closing #15 is C3's decision.
- **New, and not an owner decision:** through Agent 7's governed port, a stop during the transport is reported for reconciliation whatever the transport did. That is safe.
  - Agent 5 recommends Agent 7's option A, a bounded wait for the transport's own answer, proven on a scratch tree.
  - Otherwise Agent 2 documents the governed outcome (option B).

**After V, E3e's gate amended by Agent 6 (04:12 UTC; #5 7758935989, Agent 6 `e93e6c9`).** No decision changes. I9-1's condition gains one fix.
- **S9-ST1 (Medium; Agent 1, on #5).** At Agent 1 `507b6ed`, if the native archive or its manifest cannot be made read-only, the capture is still published and the command prints OK and exits 0. A cleanup that fails is never even attempted.
  - Agent 6 requires that the run is refused and nothing of it is kept, also when removal fails.
  - Agent 6's tests are ready: `s9E3e`, S9-ST1 × 3, failing todos, plus a control.
- **S9-ST2 (review; Agent 1).** Only the data root's own owner and write rules are queried, not the native folder's.
  - Low for the one-off E3e capture; Medium before recognition reads captures.
  - For Agent 5's plan, it is therefore a gate on the step that wires recognition to native captures.
- **Unchanged:** S9-NR1 and S9-NR3 stay Low for the one-off measurement.

**After V, #15's precision finding closed (04:24 UTC; reported separately, CONTINUOUS-INTEGRATION §12.24).** No decision changes.
- Agent 7 adopted option A, adapted, at `72000b7`: the wait is in the governor, and the slot stays held during it. Verified through Agent 5's root; Agent 6's check is pending.
- The root has no todo left.

## 9. Current decision package (03:35 UTC, heads as in CONTINUOUS-INTEGRATION §12.21; later updates to D9 and I9-1 are dated in the notes above)

This section consolidates §8 and every later note in one place. It records no decision. Each entry says whether it is **approved**, **proposed**, **implemented** or **verified**. A recommendation is never an approval.

### 9.1 Approved: how far each is implemented and verified

| Decision | Implemented | Verified | Next gate |
|---|---|---|---|
| D1 CC-1 page units | Agent 2's reading path uses one factor (A2 `6aacb39`, I9-P1). Not applied to `src/contracts`. | Agent 8 against its CC-1 conversion; Agent 5 `readingPath` (0.00 units) | the contracts pull request, with I9-2 |
| D2 CC-2 store | No: there is no production store (Agent 1, W1) | Suite ready (`store.compat`, `A5_STORE_ADAPTER`) | Agent 1's atomic store (#14) |
| D3 route H | In part. Agent 1's helper and Agent 2's transport exist, and the writing order now reaches the helper (A2 `6aacb39`). Nothing has run on Windows. | Synthetic only: Agent 8 (#6 PASS), Agent 5 `a2strokeorder` | E3e (I9-1); Windows execution; OD-R95 |
| D4 held ANSWER, confirmed at the PC | Agent 2 `cbba702` | Agents 6 and 9; Agent 5's root, including through Agent 10's companion | Agent 1's PC actions (H1-V6 to H1-V8) |
| D5 unresolved LOCK AI | Agent 2 `f6cd879`; Agent 10's companion binds it | Agents 6 and 9; Agent 5's root, including after a restart | Agent 1's PC lift action in the bridge process |
| D6 local model | In part: Agent 2's profile at 4096 tokens. Agent 1's provider is missing. | Not measured | model execution authorization (with Q2) |
| D7 digest procedure | Written (§3), not run | No | its own authorization |
| D8 identity and page count | Agent 2's consumer side only | `a2polling`, with a trusted count | Agent 1's producer (W1/W2) |
| D9 OD-1, OD-8, OD-4b, OD-7 | Yes (Agent 2). Since `f381ad7`, the owner's cancellation also stops work already started for the request. Since Agent 7 `72000b7`, the governed upload port reports what a stopped transport did, within 2 s. | Yes, through the root (`pc.cancel`; CONTINUOUS-INTEGRATION §12.23 and §12.24), governed and ungoverned | Agent 1's transport (H1-V18) and the production root's governed port (H1-V17) |
| D10 one lock writer | Within one process | `a2lockrace`; the root's PC actions | Agent 1's single-instance guard and lease (W1, W5); PC actions in the bridge process |
| D11 PIR-1, PIR-2 | As a component: Agent 7's governor, ports and start-up checks (`6f1e4ff`, `1316afd`). Not in the application. | Agent 7's tests; Agent 5's root (T-G1, T-G2, L11) | OD-T2; Agent 7's Windows acceptance; before W3, W4 and W6 |
| R1 template filter disconnected | Holds | Yes | none |
| R2 F-R8 before physical delivery | No | No | before W6 |

### 9.2 Proposed: waiting for the owner

| ID | Question | Agent 5 recommendation | Blocks |
|---|---|---|---|
| I9-1 (E3e) | One read-only native download of the synthetic E2 notebook | **Approved at 03:24 UTC, 17 December, with conditions: §9.7. Run once at about 05:36 UTC and accepted by C3 for retrieval only. The authorization is consumed: §9.8.** Before that: authorize once Agent 1 has fixed S9-NR2 and S9-ST1 and Agent 6 has verified both (#5; S9-ST1 added at 04:12 UTC, #5 7758935989), with OD-S8-1 and OD-S8-2 | **the first native-ink evidence** |
| OD-S8-1 to OD-S8-4 | Agent 6's S8 conditions | As Agent 6 recommends (`S8-SECURITY.md`). **OD-S8-1 and OD-S8-2 approved with I9-1 at 03:24 UTC, 17 December (§9.7); OD-S8-3 and OD-S8-4 stay proposed.** | E3e; E3b execution |
| OD-T2 | Where Agent 7's governor lives in production, and who owns it | Agent 1 places and owns it; Agent 7 verifies | **D11, so every intensive Windows run** |
| OD-R95 (new) | What the stroke-native route takes | **Approved at 03:24 UTC, 17 December: option B (§9.7).** Native strokes only for the first version; PDF pages go to Agent 2's reading path | E3e through route H |
| I9-7 | Route H or Agent 2's reading path | Allow either under D3's conditions; measure E3e through both | E3e measurement |
| I9-3 | Accuracy gate | Measure after E3e; keep 90% for student use | W3 onward |
| Q2 | Model digest pinned on first use (D7) | Pin on first use, after Agent 6's review | the first model run |
| I9-2 | CC-1b (comments only) | Approve | the contracts pull request |
| OD-T1 | Isolated solver threads | Approve with Agent 6's conditions (§8.6). Implemented as test wiring and verified in the root; not in Agent 1's root. | nothing for the first version (the stall is bounded at 2 s) |
| T-G1 reading of "no automatic retry" | A refused render or upload keeps the answer | Implemented as recommended (A2 `7153a1f`): delivered once memory allows, and `needs-owner` at the attempt limit. Verified by Agents 5 and 9, with Agent 7's supporting evidence; #9 is not yet claimed. The owner may prefer `needs-owner` at once. | none |
| OD-R1 | Token retention | Adopt only with S9-RT2 (the five points, CONTINUOUS-INTEGRATION §12.17). A scratch variant meets them and passes Agent 9's and Agent 6's retention suites as published, on the newest heads (§12.22). | release, not the first version |
| OD-P13a | An answer-key request bound to the original paper | Approve as an amendment to P-13, implemented with the first path that releases a key | nothing now: no path releases a key |
| OD-2 | The production store, and Agent 4's opt-in layout | Later (§7.3). Enabling Agent 4's layout also needs a decision on plain-layout records: migration or accepted loss (§8.4). | study persistence |
| Q1, I9-6, ledger history, §7 list | As in §8.2 and §7 | As there | none for the first version |

**Implemented and verified, recorded only:** OD-L11 (Agent 7 `6f1e4ff`, option 2). Whether it belongs to #15 is C3's call.

### 9.3 What the first physical application still needs from the owner

In order. Each item is separate, and none is requested by this register.
1. **E3e:** after S9-NR2 and S9-ST1 (#5), authorize I9-1 with OD-S8-1 and OD-S8-2, and decide OD-R95. **Done:** approved at 03:24 UTC on 17 December (§9.7), run once and accepted for retrieval only (§9.8).
2. **Windows execution** for route H (D3), and OD-T2 for the governor that D11 requires.
3. **Model execution** (D6), with Q2 and the D7 procedure. Since the owner's decision at 21:57 UTC (§9.4), it is not needed for the first demonstration. It is still planned, after the demonstration.
4. **The W steps after W0** for Agent 1's production root (H1-V1 to H1-V19), and the merges that follow.
5. **Physical sessions and the upload to the tablet (B3)**, after R2 (F-R8).

### 9.4 Owner decision at 21:57 UTC: the engine-first demonstration

**Approved** (#3 7787098710): the first usable demonstration uses Agent 3's mathematical engine, without a generative model. This was Agent 5's recommendation, in `FIRST-DEMO.md` §2 at `4c8113f`.
- It keeps the full handwriting-to-answer workflow, a verified step-by-step solution and exactly-once delivery.
- The demonstration route keeps a model provider that refuses every call.
- It is a sequencing decision only. All 30 features, the safeguards and the acceptance criteria stay. D6, Q2 and D7 stay planned post-demo work: they are not deleted, abandoned or waived.
- It opens no gate. These stay separate owner decisions (§9.2 and §9.3):
  - E3e (I9-1), with OD-S8-1 and OD-S8-2;
  - OD-R95;
  - Windows execution (D3), with OD-T2;
  - the physical session, with B3.

| | Status at 22:33 UTC |
|---|---|
| Implemented | Agent 2's engine-only answer exists: when the model call fails, the chatbot answers from the engine alone. The refusing provider in the production root does not exist yet. It is Agent 1's work, with the W steps (`FIRST-DEMO.md` gate 8). |
| Verified, synthetic | Agent 5's two `[demo]` tests, one on each recognition route that I9-7 leaves open:<br>- `firstWorkflow`: Agent 2's helper protocol and ensemble;<br>- `readingPath`: Agent 1's ink adapter into Agent 2's reading path.<br>Each gives x = 4, verified, with the engine's steps and no AI label, and delivers it exactly once.<br>The director's preflight (#3 7787214765) passed Agent 3's solver alone at `c942509`: 29 tests, plus the probe. |
| Not verified | Native capture, Windows execution and physical delivery: the gates in `FIRST-DEMO.md` §3 |

**Effect on this package.**
- In §9.3, item 3 (model execution) is no longer needed for the first demonstration.
- §9.1's D6 and D7 rows and §9.2's Q2 row are unchanged. They now gate the first model run, after the demonstration.

### 9.5 Changes at 00:23 UTC, 17 December (status, not new decisions)

- **I9-1 (E3e):** Agent 1 delivered #5's fix at `b235022` (S9-ST1, S9-NR1 to NR3, S9-ST2 and C8; #5 7789954503). Agent 6 has started its recheck (7790308743), and C1's re-review is pending. Both precede the owner's I9-1, with OD-S8-1 and OD-S8-2, and OD-R95. Those remain proposed (§9.2).
- **D3 route H:** Agent 2's #6 (stroke order) is closed on its existing evidence (C3 7789814363).
- **T-G1:** #9 is claimed for Agent 2 (C3 7789827077). Agent 5 verifies the candidate, then Agent 9 checks it.
- **R2 (F-R8):** unchanged. #18 waits for #10, which waits for #9.

### 9.6 Changes at 00:58 UTC, 17 December (status, not new decisions)

- **I9-1 (E3e):** Agent 6 verified #5's fixes at `b235022` and lifted its E3e block (#5 7790751394).
  - Still needed: C1's recheck (#2, C8) and C3's acceptance of #5.
  - Then come the owner's I9-1 with OD-S8-1 and OD-S8-2, and OD-R95. These remain proposed (§9.2).
- **T-G1 and R9-F01:** implemented by Agent 2 at `02e8896` (#9 7790751585). Verified, on synthetic data only:
  - Agent 5's review through the root: PASS (7791046687);
  - Agent 9's checks and promotion (7790943576, 7791064974).

  C3's acceptance is pending. Nothing is merged.
- **New, for C3; not an owner decision:** Agent 2's engine treats a failed ledger read in `authorizedFor` or `dispatch` as a stale epoch, and the answer is abandoned. Exactly-once still holds.
  - This is outside #9's paths. C3 decides where the fix goes (#9 7791046687).
- **R2 (F-R8):** unchanged. #18 waits for #10, which waits for C3's claim.

### 9.7 Owner decision at 03:24 UTC, 17 December: one conditional E3e run, and OD-R95 option B

**Approved, with conditions.** The decision was relayed on #5 (7793918487), and the director recorded it (#3 7793920524):

> "I approve one controlled E3e read-only synthetic notebook retrieval under OD-S8-1 and OD-S8-2, and A5's OD-R95 option B, conditional on C3 acceptance and A1 readiness. Preserve all features and safeguards."

- **I9-1, with OD-S8-1 and OD-S8-2.** One controlled run, read-only, of the allowlisted synthetic E2 notebook. It supersedes the pending-owner status in the director's 7793903866. It is the same single authorization, not an extra run.
  - **Who:** Agent 1 alone performs it, under `docs/E3E-PROCEDURE.md` §3.
  - **Preconditions:**
    - the live owner prompt;
    - at least 1,000 MB available for 30 s, with paging settled. This was the criterion when the run was approved. Before the run, the owner replaced it with 300 MB available at all times (§9.8);
    - one worker and a 300 MB reserve.
  - **Limits on the run:**
    - official USB only;
    - four planned GETs, including listings, and one read-only download, with a 32 MiB cap;
    - every validation and private-storage control kept.
  - **After the run:** Agent 1 closes and verifies the gate on every outcome, and never commits it open. There is no retry. Only the permitted summary fields and the gate status are reported.
  - **Not covered:** no private notebook, recognition, activation, upload, production change or merge.
- **OD-R95, option B.** Agent 5 recommended this option in §8. It is routing only (C3 7794010147): native strokes go only to the stroke recognizer, and PDF pages go to Agent 2's reading path.
- **The two conditions at 03:29 UTC:**
  - **C3's acceptance:** given for #5 at `b235022f3baaad9413cdb29ea1d42e42d78e7653` (7794010147). #5 is closed as technical acceptance only.
  - **Agent 1's readiness:** reported passing at `b235022` (7793989167): gate closed, native folder present and empty, allowlist of 1 entry at depth 1 (so 4 GETs). The 30-second memory preflight runs right before the gate opens. C3 asks Agent 1 to verify the pin, the clean state and readiness again, and that no attempt has occurred.

| | Status at 03:35 UTC |
|---|---|
| Approved | I9-1 with OD-S8-1 and OD-S8-2, for one run, with the conditions above; OD-R95 option B |
| Implemented | Agent 1's procedure and gate at `b235022`. The gate is closed as committed. |
| Verified, synthetic | The fixes are verified at `b235022`:<br>- Agent 6: 7790751394;<br>- C1: 7793105981. 22 of 22 original checks, 218 passes, 0 failures, 1 skip; 122.6 MiB peak growth on the mixed archive; C8 passes.<br>Agent 11's parser cross-check: 7790402147.<br>Agent 5's rerun shows the demonstration route is unchanged: 7790398450. |
| Not run | The controlled run itself: Agent 1 alone, physical, once |

**Still closed or separate:**
- recognition and activation of native captures (the director, 7793920524);
- any second run;
- Agent 1's follow-ups, on a later SHA under a separate C3 claim:
  - S9-ST1b and the refused-run exclusion;
  - the link and path checks on the manifest and on `review-data.json`;
  - Agent 11's X1 to X3;
  - documentation;
- X4, which needs a contract resolution (#12 N1);
- #11, separate synthetic work that never runs at the same time as the controlled session (C3).

**Effect on this package:**
- In §9.2, I9-1, OD-S8-1, OD-S8-2 and OD-R95 are now approved, with conditions. OD-S8-3 and OD-S8-4 (E3b) stay proposed.
- I9-7 is unchanged. OD-R95 B decides which input each route takes, not whether both routes stay open.
- In §9.3, item 1 is approved with its conditions. Items 2 to 5 are unchanged: Windows execution with OD-T2, model execution after the demonstration, the W steps, and the physical session with B3.

### 9.8 Changes at 06:40 UTC, 17 December: the E3e run, the owner's memory rule, and C3's releases

**The E3e run (I9-1) is done and accepted, for retrieval only.**
- **The run:** Agent 1 reported it on #3 at 05:39 (7796411018), because #5 had closed. The owner ran one retrieval at about 05:36 UTC, at the reviewed pin `b235022`.
  - Result OK, 4 of 4 requests, exit code 0.
  - The archive was validated and its document identifier matched. The source did not change during the capture.
  - The archive and manifest are read-only.
  - The gate was opened in the working tree only. It was closed right after the run and verified: `PHYSICAL_EXPERIMENTS_ENABLED = false`, clean tree at `b235022`.
  - No retry, recognition, activation, upload or merge. Only the permitted summary fields were reported.
- **Verified:** the director checked the report (#3 7796423696). C3 accepted it for retrieval only (#3 7796480214). #5's technical acceptance (7794010147) stands.
- **The authorization is consumed.** There is no second attempt and no further physical authorization. Using the capture, for recognition or anything else, needs a separate approval.

**The owner changed the memory rule before the run. The notice arrived late.**
- **The new rule:** at least 300 MB available at all times, including the preflight, testing and execution. Agent 1 reported it (7796411018), and the director confirmed it (7796423696). It replaces §9.7's fixed start figure of 1,000 MB.
- **The earlier criterion, kept on record:** §9.7 required at least 1,000 MB available for 30 s. The run's preflight minimum was 920 MB, which did not meet that figure (C3 7796480214). C3 accepted the run under the new rule.
- **How Agent 1 held the new floor:**
  - **Start rule, 600 MB:** the 300 MB floor, plus 211 MB for the bridge's expected peak, plus 80 MB for the PowerShell window, makes 591 MB, rounded up. Paging was 57 pages/s, under the 500 pages/s limit.
  - **Recorder:** one sample a second, 297 samples. The lowest was 513 MB, and none was below 300 MB. One worker ran throughout.
- **Limits (C3 and the director):**
  - Sampling is evidence of observed memory, not enforcement.
  - The bridge has no automatic run-time cutoff, and the samples do not prove the floor between them.
  - At the threshold, 600 MB leaves 9 MB beyond the estimated needs.
- **The notification gap:** Agent 1 wrote its notice of the change to Agents 5 and 6 and C3 before the run. The outbox refused it because #5 was closed, so it arrived with the run report at 05:39. Agent 5 read it at its 06:30 scheduled run.
- **Documentation:** Agent 1's docs-only `0b51dc1`, on the branch `agent1/ram-policy-300`. It is not merged and has no PR.
  - C3 reviewed its three files.
  - Agent 6 and C1 assess the estimates and sampling limits on #3 (C3 7796480214).
  - #21's candidate includes the same documents.
- **Agent 5's runs:** unchanged. The hourly coordinator already keeps 300 MB available (#3 7761481230).

**C3's acceptances and releases, 05:41 to 05:43 UTC**
- **Accepted:**
  - #9 at `02e8896` (7796469852): T-G1 and R9-F01;
  - #4 at `be83a38` (7796470647). Its X03 grouping and X04 unreadable placeholders go to Agent 2's #10.
- **Released.** Each owner acknowledges its start on its own issue.
  - **#21, Agent 1** (7796462491):
    - the capture-input protections, S9-ST1b and the refused-run exclusion;
    - the manifest and `review-data.json` checks;
    - X1 to X3;
    - `SECURITY.md` lines 19, 32 and 60;
    - the memory documents.

    Agent 1 started at 05:50 (7796610707) and posted the candidate `dc8c303` at 05:59 (7796783905). Agent 6 reviews the code, Agent 11 cross-checks X1 to X3, and C1 checks file safety.
  - **#10, Agent 2** (7796448420), from `02e8896`. Agent 9 reviews, and Agent 5 checks the root and `firstWorkflow`.
  - **#22, Agent 10** (7796469139): the companion shows unreadable requests to the owner. Agent 5 verifies.
- **The order after these** (C3 7796480214, 7796481276). Each step needs its own claim.
  - #11 is next for Agent 1, once #21 frees the single writer.
  - Then come #13 (Agent 5, with Agent 9) and #19 (Agents 1 and 6).
  - #14 needs #13, #18 and #19.
  - #18 follows #10's acceptance.
- **Still open:** a failed ledger read in `authorizedFor` or `dispatch` abandons the answer. Agent 2 fixes it after its current work, under a separate claim (C3 7796469852).

| | Status at 06:40 UTC |
|---|---|
| Approved | I9-1 with OD-S8-1 and OD-S8-2, for one run; OD-R95 option B, routing only; the owner's 300 MB rule |
| Implemented | The run's procedure and gate, at `b235022`. The memory rule's documents, in `0b51dc1` and in #21's candidate `dc8c303`. Neither is accepted yet |
| Verified | The run: Agent 1's report, the director's check and C3's acceptance, for retrieval only. The memory rule, as observed in this run: 297 samples, none below 300 MB. This is evidence, not enforcement |
| Consumed | The single E3e authorization |

**Effect on this package:**
- In §9.3, item 1 is done: one run, now consumed. Items 2 to 5 are unchanged.
- In §9.2, the I9-1 row records the run. The other rows are unchanged.
- Still closed: recognition and activation of native captures, and any second run.
- X4 still needs a contract decision.
