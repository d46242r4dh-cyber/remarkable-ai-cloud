# Agent 6 S7 — security defect closure: status

S8 status (integration security, native retrieval, Windows recognition, handwriting privacy): [S8-SECURITY.md](S8-SECURITY.md).

S6 accepted at `820ed35` (preserved). Synthetic verification only: no tablet, no laptop run, no model, no network connector.

**Latest heads (checkpoint 8):**

| A1 | A2 | A3 | A4 | A5 | A7 | A8 | A9 | A10 | A11 | main |
|---|---|---|---|---|---|---|---|---|---|---|
| `32a2c4b` | `109d12a` | `bdbf998` | `29175a8` | `41729ca` | `1447ae0` | `ee909b9` | `cc382e7` | `ab0592f` | `3c8ee28` | `ed69d20` |

`comb12` is a disposable tree: main plus the changed paths of A2, A3 and A9, with no path conflicts. At every head and on `comb12`: 0 failures and no unexpected passes.

**Rule:** a finding is closed only when all four hold:
- its test fails at the old head for the stated reason;
- it passes at the new head;
- the fix diff was reviewed;
- reverting the fix makes it fail again.

Each closed test is now a plain invariant, and its title names both commits.

## 1. Verified fixed in S7

| ID | Owner | Failed at | Passes at | Reverted fix that brings the failure back |
|---|---|---|---|---|
| S6-I09, I09b | A2 | `a945a1b` (151/280 single-bit flips accepted) | `8b94600` | checksum comparison removed |
| S6-D08, D08b, D08d, D01d | A2 | `a945a1b` | `8b94600` | rollback detection off; random epochs; PDF page tree trusted |
| S6-E07b, E07c, E07d | A2 | `a945a1b` | `8b94600` | conformance off; look-alike map off; TeX names kept |
| S8-O1, S8-O2 | A2 (A8 finding) | `a945a1b` (25 of 79 catalogue pairs merged) | `8b94600` | braces dropped; agreement by word count |
| S6-D08f, E07e, E07f, S8-O1b, S8-O2b | A2 | `8b94600` | `ddfc903` | absent-mark clause; row splitting; wrap rebalancing; × folded into ·; one-edit slip tolerance |
| S6-G15, G15b (study path) | A2 | `8b94600` | `ddfc903` (`9f8e9a2`) | radical/fraction/equals/list word handling off |
| S6-E07g, E07h, S8-O1c, S6-E10b, E10c | A2 | `ddfc903` | `79275a6` | output-side baseline check off; × folded next to any digit; canonical-URL check off; issued-evidence identity check off |
| R9-L02 (Agent 9's test) | A2 | `comb7` (9/9 fail) | `comb8` (9/9 pass) | `statesNewValue` off |
| S6-G11c (both), S6-C05d | A4 | `47ec426` | `959f9b6` | intent removed; missing-epoch layers removed; key encoding off |
| S6-G15 (hint ladder) | A3 | `db1d9ab` | `33a1f32` | number-word matching off |
| S6-F09r, F13r, F18, F19, F20, F22, F24 | A3 | `33a1f32` | `9611645` | NaN read as undefined; magnitude bounds off; domain failure dropped; failed-work rule off; old SIDE regex; exact recheck off and float classed exact; excluded values off |
| S6-D01e | A5 (reference model) | `0c242fb` | `a9125fa` | index range check removed |
| S6-D08e, S6-I04c | A5 (reference model) | `028746d` | `3505741` (`effectiveLockStrict`, `storeRenderedVerified`; the I6 functions are kept unchanged) | strict absent rule reverted; re-render comparison removed |
| S6-H04, H02 | A8 | `c305a6a` | `28bd840` | stability check off; retry after out of memory |
| S6-H02b, H03, H03b | A8 | `28bd840` | `6b369f5` | timeout skips the region; gap check off; gap bound off |
| S6-H03c, H05, H07 (A8 part) | A8 | `6b369f5` | `ee909b9` | run-follows-window check off; queue hard limit off; unmeasured-paging check off |
| S6-G15, G15b (hint ladder: other-script digits, radicals in words) | A3 | `9611645` | `ff7db87` (`1922ffb`) | digit folding off; radical matching off |
| S7-R4 (journal-store model: bind only a re-rendered PDF) | A5 | new in I8 | `bed19a9` | re-render comparison forced true; existing record overwritten |
| S7 Info: lock record of the wrong shape (model) | A5 | `bed19a9` | `c2835ae` | shape check removed |
| S6-I05c | A2 | `79275a6` | `18cba6a` | a self-declared upload guarantee is trusted again |
| S6-G15c (hint ladder: coefficient in words) | A3 | `fa50c34` | `bdbf998` | the digit-only coefficient group restored |
| S6-H06, H07 (A7 part), K05, K05b | A7 | `a154b5d` | `1447ae0` | a short `--settle` accepted; unmeasured paging accepted; the acknowledgement overriding measured paging; each result writer reverted |
| S7-D09 (one controller), D09b (two controllers over two views of one store) | A2 | `18cba6a` (D09: 3 of 3 interleavings end unlocked; D09b: 3 of 4, including Agent 5's I8-L1 shape) | `109d12a` | the one-at-a-time chain off; any one lock operation left out of it; one chain per controller instead of per process (D09b only) |

## 2. Open findings (tests fail today for the stated reason)

| ID | Severity | Owner | Test | Minimum requirement |
|---|---|---|---|---|
| S7-K08 | Info | A1, A2 | `repository` | `src/recognition/inkRecognition.ts` (A1 `32a2c4b`, in Agent 2's area) takes `PageExtraction` from `src/extraction/` by a type-only import. Node erases it, so nothing is reachable at runtime, but the type bypasses the shared contracts. |
| S6-D08c | Info | owner | `s4Activation` | Restoring the whole store cannot be detected inside the store. T3 is an owner decision. |
| S6-G13 | Low | A4, owner | `s4CasStorage` | The opt-in works. The default is owner decision OD-9. |

**Also still open from earlier phases (unchanged, owners notified):**
- A3: S6-F23 (waits for Agent 5's P5 decision);
- A5 models: S6-F15b, G10, G10b;
- shared privacy scan: S6-K06, K06b.

**R5 (model digest):** Agent 2 corrected the claim at `79275a6`: only the model name is pinned. Verifying the digest with a read-only metadata call is owner decision OD-P1f-9.

**S6-E10c limit:** the evidence issuer is claimed once per process. It is not a boundary against code that runs before the network guard, so the guard must claim it at start-up.

**Correction to my storage point 2d (S7-D09, Agent 5 I8-L1):** the sequence number and the high-water mark detect a restored record, an absent mark and an unreadable mark. They do not serialize writers.

**S7-D09 limits (A2 `109d12a`):**
- Lock operations are ordered within one process only. A second writer process (for example a CLI LOCK while the bridge runs) still needs a store compare-and-set (OD-P1f-7). Until then: one writer process.
- A store write that never returns holds every later lock operation, reads included. The engine then cannot read the lock and does not answer (fail-closed, not live).
- Agent 5's I8-L1 TODO (`41729ca`) awaits the second call before it releases the held write. Under any one-at-a-time order it cannot finish: Node cancels it when the event loop drains, and it reports as TODO, not as a failure. D09b covers the same shape and passes at `109d12a`. Agent 5 is notified.

**Owner decisions (resource policy, Agent 7 `1447ae0`):**
- On Windows the runner cannot measure paging. Every intensive laptop run therefore needs `--paging-unobserved-ack` (recorded in the result) and a manual watch of `\Memory\Pages Input/sec`. The acknowledgement never overrides measured paging or the floor.
- Memory is checked between steps, not during a step; each child has a heap cap. This does not meet "stop immediately on instability" within a step.

**S6-H03c limit:** with no run reading yet, the model has no start time to compare. A real runner must pass its first reading at start.

**S6-K boundary (S7):** the import allowlist now checks runtime imports only.
- A whole-declaration type-only import is exempt, because Node erases it. A test checks this on the running Node.
- `import { type X }` loads the module, so it stays forbidden.
- Agent areas may not hold executable files that the scans skip (`.js`, `.mjs`, `.cjs`, `.mts`, `.cts`, `.node`, `.wasm`, or no extension).

## 3. Remaining blockers

- **S6-E10 (Medium, release blocker):** no local AI connector exists. To run the kit against one, set `A6_LOCAL_AI_ADAPTER=<module exporting kitAdapter>`. Agent 2's readiness checks now agree with the kit, and E10b and E10c are closed.
- **Production store (Agent 1):** G11/G11b and C05 wait for it. The two-process verification that Agent 5's I8 §3 requires is ready (§4).
- **Recognition engine (A1):** production needs an owner-approved `child_process` exception. I reviewed `scripts/e3b/winrtBridge.ts` without running it. The arguments are fixed, there is no shell, and the request is passed as data, not script text. Minimum requirements for the exception:
  - P1: the executable path is fixed, not read from `SystemRoot` or `windir`;
  - P2: the child gets an explicit, minimal environment;
  - P3: the boot stub checks the pinned SHA-256 of the reviewed script before running it;
  - P4: stdout and stderr are bounded, and the end marker cannot occur inside the JSON (today a handwritten marker makes the page fail);
  - P5: diagnostics carry no content, and real data is refused while PowerShell module logging or transcription is on;
  - P6: the run starts only after a fresh reviewed 30 s window, one heavy operation at a time, with the 300 MB watch, stop on cancellation, and no retries.
- **E3b recognition into activation (found by Agent 2; I confirmed it in the code at A1 `32a2c4b` and A2 `18cba6a`):**
  - The adapter gives every line a fixed confidence of 0.5 (0.3 with exclusions), and it recognizes only ANSWER as a command.
  - The activation thresholds are LOCK AI 0.9, UNLOCK AI 0.95 and ANSWER 0.9, with a floor of 0.75. Once the adapter is wired in, a handwritten LOCK AI arrives as text below the threshold and never locks: the unsafe direction.
  - ANSWER arrives only in `commands`, with no confidence, so turning it into an event directly would bypass the detector.
  - Minimum requirements:
    - never lower the thresholds;
    - the adapter reports LOCK AI and UNLOCK AI under the same exact-top-candidate rule as ANSWER;
    - every adapter command passes through Agent 2's detector;
    - a workflow gate ("a handwritten LOCK AI through the real adapter locks") is added when the adapter is wired.
  - The adapter is not imported anywhere yet.
- **OD-P1f-1:** a "device-metadata" page count is trusted as given. Approving it requires that the count comes from the same document version as the export, independently of the PDF.
- **Functional (not security):**
  - without a trusted page count, the first question with ANSWER on a page added after unlock is consumed silently;
  - an abort during generation consumes the command without notice.

## 4. Acceptance gates

- `s7Workflow.test.ts` W1–W12 covers the first complete question-to-response workflow. It passes at A2 `79275a6` and on `comb9`.
- `s7StoreKit.test.ts` is the two-process storage check for Agent 1's store: `A6_STORE_ADAPTER=<module exporting openStore(dir)>`.
  - Two real processes race `putIfAbsent` on 150 keys: exactly one winner per key, and the winner's bytes are stored.
  - `keys()` lists complete records only. An absent key reads as null, and deleting it succeeds.
  - Path-like, reserved and case-variant keys are refused or stay distinct, never outside the store.
  - After a byte flip in every file, a read throws or returns the original bytes.
  - Self-test: one fixture passes. Six broken fixtures are each caught: racing, no checksum, case-folded keys, raw file-name keys, a throw on an absent key, temporary files listed.
- `activationAdversarial.test.ts` control for S2: an unreadable high-water mark next to an unlocked record reads as locked.
- `s6LocalAiAcceptance.test.ts`:
  - runs opt-in against a real connector;
  - now also checks Agent 2's readiness checks against the same endpoint table.
