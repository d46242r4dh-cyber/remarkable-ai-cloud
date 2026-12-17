# Pilot #4: cutoff reconciliation and native delivery evidence (Agent 5)

**What this is.** The remaining #4 items that C3 named on 2026-12-16 at 01:17 UTC: the exam-race delta, the native handoff map and the unresolved delivery assertions. It also covers the audit items C3 asked Agent 5 to reconcile with Agent 9, and the missing W1, W2 and W5 boundaries, which are kept apart from mock acceptance. It is evidence and routing, and it approves nothing. Every fix stays with the path owner already assigned.

**Heads.** Base `8aeb2ec`. Results are on the 01:32 UTC tree of [CONTINUOUS-INTEGRATION.md](CONTINUOUS-INTEGRATION.md) §12.14:
- main `ed69d20`, A1 `507b6ed`, A2 `cbba702`, A3 `c942509`, A4 `baae5a9`, A6 `7c75576`, A7 `100146f`, A8 `4bb0835`, A9 `9196b1c`, A10 `ac6f033`, A11 `84bee95`.
- Later heads are checked separately in §12.15.

Every run is synthetic and in memory: no device, model, network, private data or production change.

## 1. The shortest ordered synthetic run, from ink to mock upload

The shortest run is `tests/integration/agent5/readingPath.test.ts`, "with a calibrated score (stand-in for D4): answered, verified and delivered exactly once". The full reference root (`compositionRoot.test.ts`, `[root] adaptive (default)`) runs the same chain with every port of the first application.

| # | Step | Module (owner) | Real or stand-in | Open assertion on this step |
|---|---|---|---|---|
| 1 | Ink on a page | Synthetic handwriting PDF, `tests/fixtures/syntheticHandwriting.ts` (A1) | **Stand-in** for the tablet's native export, which stays closed (E3e: #2, routed to #5) | none in the synthetic run |
| 2 | Extraction | `extractNotebook`, `src/extraction/pageExtraction.ts` (A1) | Real | |
| 3 | Recognition plan | `planRecognition`, `src/recognition/inkRecognition.ts` (A1) | Real | |
| 4 | Handwriting engine | Truth engine, `tests/helpers/truthEngine.ts` (A1) | **Stand-in**. It returns the written characters and reads no ink. Real: the Windows ink engine behind the helper (Route H) | Accuracy is unmeasured here (A8 I9-R2, #12) |
| 5 | Reading of the page | `composeRecognition`, giving `{ result, lines, commands }` (A1) | Real | |
| 6 | Handoff to Agent 2 | Agent 2's documented mapping of every `ComposedLine` (§2) | Real mapping, applied by the test | Pinned: `[#4 native handoff]` |
| 7 | Strokes for activation | S2 converter to contract strokes in page units, one factor k = 1404 / page width (CC-1) | **Stand-in** (CC-1 is not applied; W2) | I9-R1 stroke order on Route H (#6, A2) |
| 8 | Reading provider | `createReadingProvider`, `readingToBlocks`, `src/recognition/reading.ts` (A2) | Real. A calibrated 0.97 score stands in for D4 or calibration. Unscored (0.5) never activates. | |
| 9 | Activation | Lock, baseline sweep, command identity by stroke shape, ledger reservation (A2) | Real, on the S5 memory store (W1 missing) | |
| 10 | Answer | Answer flow and context (A2); `createScienceSolvers` or the isolated pool (A3); S4 stub model | Real, except the model (Ollama via the network guard, W4) | #15 race at the `processing` write (§3) |
| 11 | Composition and PDF | Composer, `renderResponsePdf` (A2) | Real | |
| 12 | Delivery | Delivery coordinator and ledger journal (A2); S6 mock device port | Real coordinator; the device is a **stand-in** (W2 missing) | #15 race at the `delivery-pending` write (§3); T-G1 (#9); K-4 (#11) |

**Result on the 01:32 tree.** `readingPath.test.ts`: 4 tests, 4 pass, on Node 22.23.5 and 24.22.3. The calibrated case composes one verified answer (`x = 4`), uploads exactly one PDF that Agent 1's PDF reader opens, and answers nothing more on a second look.

## 2. Handoff map at the Agent 1 to Agent 2 boundary

Agent 1's `composeRecognition` returns three things:
- `lines`, one `ComposedLine` per line, including command lines;
- `commands`, the detected `ANSWER` lines;
- `result`, the shared `RecognitionResult`, whose `blocks` leave command lines out.

Codex 2 (0561978 §3) noted that an adapter passing `result` alone loses the trigger. The map is Agent 2's (`docs/agent2/RECOGNITION-INTEGRATION.md` §1):

| `ReadingLine` field (A2) | From `ComposedLine` `c` (A1) |
|---|---|
| `kind` | `c.mode` |
| `bbox` | `c.bbox` as `{ x, y, width, height }`, in PDF points; `frame` is the PDF page size |
| `candidates` | `[{ content: c.content }]`, with no score until calibrated |
| `words` | `c.candidates.flat()`: per word, the engine's ranked candidates |
| `excluded` | from `plan.lines` matched on `line`: crossed-out words, written-over units, unreconstructed units |
| diagrams | `{ kind: 'diagram', bbox, candidates: [] }` for each item in `plan.diagrams` |

What `[#4 native handoff]` pins (readingPath.test.ts, 4 of 4 on Node 22 and 24):
- Agent 1 detects the written `ANSWER` as a command (`c.command === 'ANSWER'`, one entry in `commands`). It is not in `result.blocks`.
- The mapped command line's `words` equal `c.candidates.flat()`, with `ANSWER` as the strict top-1. Agent 2 takes commands only from the strict top-1, and `possibleCommand` (ANSWER only among alternatives) never triggers.
- A reading built from `result.blocks` alone has no command line. Even with a calibrated score it activates nothing: 0 responses, 0 model calls, 0 uploads.
- The positive control, the documented mapping with a calibrated score, answers and delivers once (the test above).

If Agent 1 starts keeping the `ANSWER` in `result.blocks`, the test fails with "update the handoff map". For Route H, Agent 2's classifier and helper work on contract strokes instead, and pen order within a region must be kept (I9-R1, #6).

## 3. Exam-race delta (Codex 2 0561978 §1; release blocker)

The reference root now reproduces the race through its own wiring, which shares one store and one lock between the flow and the delivery coordinator. In each test a PC exam lock commits at the end of one ledger write, before that write returns.

| Test (`compositionRoot.test.ts`) | At A2 `cbba702` | Required |
|---|---|---|
| `[root, #15 exam race] a lock committed at the end of the 'processing' write: the model is not asked` | **Failing todo.** The model is asked once after the lock (calls 0, then 1). The answer is then abandoned and nothing is uploaded. | 0 model calls after the lock |
| `[root, #15 exam race] a lock committed at the end of the 'delivery-pending' write: nothing is uploaded` | **Failing todo.** The upload starts under the exam lock: 1 upload, reported `delivered` | 0 uploads, not `delivered` |

- **Cause** (A2 `cbba702`):
  - `answerFlow.ts:105–106` checks `authorizedFor`, then awaits the `processing` write, and checks again only after generation.
  - `delivery.ts:488–498` checks, then awaits the `delivery-pending` journal write, then calls `uploadPdf`.
- **Routing.** Owner A2 (#15; A2's acknowledgment there lists the intended atomic final check). Independent check A9 (#16), reviewer A6. Codex 2 found that the existing tests cover an already locked bridge, not these interleavings.
- **Agent 5's part.** Run both tests, and the rest of the root, on A2's candidate SHA once it is posted on #15. They must pass with no other change.

## 4. Audit items reconciled with Agent 9's tests (Codex 2 §3 and §4)

All of these are Agent 9's existing tests, run on the 01:32 tree (Node 24). The four files give 46 tests: 35 pass, 0 fail, 11 todo, all failing. The table lists the audit items among them. None is a new ownership: where a pilot issue already covers the path, the item goes there.

| Item | Agent 9 test | At A2 `cbba702` | Module | Owner | Pilot issue |
|---|---|---|---|---|---|
| R9-F01, a corrupt ledger record | `failures6.test.ts`: "an unreadable (malformed / truncated) ledger record is quarantined and REPORTED to the owner" | 2 failing todo. The safety tests beside them pass: the record is never uploaded or regenerated. | ledger and delivery reports (`src/activation`, `src/ai/delivery.ts`); requirement Agent 6 R-DEL-6 | A2; the storage behaviour it needs is A1's | #9 (C3 at 01:15: report and quarantine before further dispatch; document the A1 storage behaviour) |
| R9-R01 | `evidence.test.ts`: "a bare calculation or cross is routed to the engine" | failing todo: `classifySubject` returns `general` | `src/context/subject.ts` | A2 | #10 (its paths) |
| R9-P01 | `integration6.test.ts`: "a one-line physics question in a maths block" | failing todo | `src/ai/chatbot.ts:166`, the subject filter (A3's analysis on #10) | A2 | #10 |
| R9-X01 | `recognition2.test.ts`: "Graph …, Sketch … are requests to draw" | failing todo | `src/context/analysis.ts:295`, the missing-diagram note | A2 | #10 |
| R9-X02 | `recognition2.test.ts`: "simultaneous equations are not mistaken for two conflicting definitions" | failing todo (its control passes) | `src/context/analysis.ts`, "has more than one value" | A2 | #10 (its paths) |
| R9-X03 | `recognition2.test.ts`: "two questions side by side are not merged" | failing todo | The cause is that both same-line columns reach one request (A2's context). With one question per request, A3 answers x = 4, verified. The symptom is in A3's check-my-work wording ("Your work:", `src/subjects/math/engine.ts`). | A2 primary: the grouping, enough to pass the test. A3 secondary: the attribution, optional hardening. Confirmed by A9 (#4 7790422918) | C3's decision; #10 suggested |
| R9-X04 | `recognition2.test.ts`: "an unreadable table or diagram (placeholder) is not treated as read content" | failing todo | A2's context still sends the `[diagram]` and `[table]` placeholders to the model, one call each (`src/context`). A3's half, reading "Find the angle x" as "Simplify x", no longer reproduces at A3 `c4c102b` or `c942509`: the question is refused as not supported. The diagram assertion stays as a guard. | A2 only (A9, #4 7790422918) | C3's decision; #10 suggested |

**OD-R1 with Agent 9** (A9 `f925a22`, `docs/agent9/R97-VERIFICATION.md` §5.3; this register's §12.11 and §12.14):
- The two evaluations agree. TR-1 to TR-3 alone must not be adopted. With S9-RT2, one terminal fact per request, duplicate prevention and safe recovery hold in every case either agent tested.
- An implementation retires an entry's tokens at the terminal write, by name, not by listing the namespace (Agent 9's cost note) and not in the next full scan (Agent 5's variant).
- The decision is the owner's, and the implementation is Agent 2's.

**Later (§12.17).** Agent 9's `cbe7121` (R9.7b) accepts retirement at the next full scan as well.
- R9.7 found one real gap in Agent 5's variant: it refused the owner's close of a restored request.
- With that close allowed, and with the close retiring the request's tokens at once, the variant passes all 12 R9.7 tests.
- Either retirement point meets the condition. The choice is Agent 2's.

**Later (§12.22).** Agent 9 closed both reach points at `ca53b25`. On the newest heads, including Agent 2's #15 code, the variant passes `retention7` (12 of 12), `growth6` as published, `retention6`, Agent 6's `s9Retention` and Agent 2's 628 tests, whether it writes the fact with `put` or `putIfAbsent`.

## 5. Unresolved delivery assertions

Every one is a failing todo in Agent 5's suites, except R9-F01, which is Agent 9's.

| Assertion | Test | Owner | Issue |
|---|---|---|---|
| A refused render at a restart, in a later pass, or within an admitted pass must not cost the composed answer (T-G1) | `compositionRoot.test.ts`, three `[root, governed, T-G1…]` tests | A2 | #9 |
| No model call and no upload after an exam lock commits | the two `[root, #15 exam race]` tests (§3) | A2 | #15 |
| A topic with no practice questions gets a clarification (R-C1) | `[root, R-C1] … gets a clarification` | A2 | #10 |
| The "could not read" reply is not labelled AI-generated (I8-F2) | `firstWorkflow.test.ts` | A2 | #10 |
| The R-C1 topic prompt is not labelled AI-generated (I8-F2) | `compositionRoot.test.ts`, `[root, I8-F2 / #10] the R-C1 topic prompt is not labelled as AI-generated` | A2 | #10 |
| With no practice paper service, the reply is not labelled AI-generated (I8-F2) | `compositionRoot.test.ts`, `[root, I8-F2 / #10] with no practice paper service, the reply is not labelled as AI-generated` | A2 | #10 |
| The shared mock device behaves like a non-idempotent tablet: a second upload under the same request key creates a second document, so tests can see a duplicate (K-4, D-10). Today the mock deduplicates by request key. | `tests/agent5/compat/a2.compat.test.ts`, `[K-4] (#28)` | A1. The upload port stays conservative: deduplication on the real device is unproven. | #11 |
| A corrupt ledger record is reported to the owner (R9-F01) | Agent 9 `failures6.test.ts` | A2 (A1: storage behaviour) | #9 |
| A delivered entry keeps no transition token (I8-X1) | `tests/agent5/compat/a2ledgerRetention.compat.test.ts` | the owner's OD-R1 decision; implementation A2 | none: an owner decision |

T-G2 (an upload refused at a restart is "not sent", and is retried) passes on this tree. It is one of the root's three passing todos.

**Later (§12.16).** At Agent 2's `7153a1f` (posted on #9, not yet claimed), the three T-G1 tests and R-C1's clarification pass through the reference root on Node 22 and 24, with and without the heap flag. Two mutations of the fix bring their failures back. The two #15 tests still fail.

**Later (§12.18).** Agent 6 added independent #15 acceptance tests at `da63d03`: EX15a at the `processing` write and EX15b at the `delivery-pending` write. Each runs for three lock kinds. On the eleven newest heads, the root's results are unchanged.

**Later (§12.19).** The T-G1 and R-C1 root tests are plain tests now; the #15 tests stay failing todos. A new root test, `[root, governed, T-G1 limit]`, pins the upload-refusal limit through Agent 7's governor.

**Later (§12.20).** Both root #15 tests pass at Agent 2's #15 candidate (`038d843`, code `eb9b42d`). Agent 7's `f76229f` breaks the root's T-G1 guard and limit tests; the alternative in §12.20 keeps them passing (OD-L11).

**Later (§12.21).** The two root #15 tests are plain tests. Agents 6, 9 and 5 verified #15 at Agent 2's `038d843`, with Agent 7's `6f1e4ff` (OD-L11, option 2). A new failing todo, `[root, governed, #15 cancel]`, pins one residual: the owner's cancellation while an upload waits for admission still uploads (Agent 2).

**Later (§12.23).** Agent 2 fixed that residual at `f381ad7`, and `[root, governed, #15 cancel]` is a plain test. A stop during the transport is safe. Through Agent 7's governed port, though, it is reported for reconciliation whatever the transport did. That is a failing precision todo for Agent 7.

**Later (§12.24).** Agent 7 adopted option A at `72000b7`: the governed port now reports what a stopped transport did. The precision test is plain, and the root then had no todo left (41 of 41).

**Later (06:42 UTC, 16 December).** That is superseded at the same pin: the root has 43 tests, 41 pass and 2 failing todos. The two `[root, I8-F2 / #10]` tests in the table above are owned by A2, under #10.

## 6. Missing boundaries, kept apart from mock acceptance

**Mock acceptance (what passes with stand-ins).** On the 01:32 tree the reference root gives 35 tests: 26 pass, 0 fail, 9 todo (6 failing, 3 passing), on Node 22 and 24, with and without the heap flag. It answers a handwritten question once and delivers one PDF, and answers nothing more on a second look. During a D5 suspension nothing is answered until the owner lifts it. The study service's exam reader follows Agent 2's lock. Solver threads start only after Agent 7's check with a ready governor. **This proves the components fit together. It does not prove any production boundary.**

| Boundary | What is missing | Stand-in in the root | Owner |
|---|---|---|---|
| **W1, store** | A file-backed private store: atomic create-if-absent and replacement across processes, a single-writer lease, and a restore signal. Codex 2 also asks to test kills at every publication step, and to quarantine corrupt rows (R9-F01). | S5: the memory store | A1 (crash checks: A9; store kit: A6) |
| **W2, device** | `DeviceClient` over the approved operations, with: full exports; a stable private identity; an independent page count (D8); page-transform checks; exclusion of generated output; bounded polling; and a conservative upload with reconciliation (K-4) | S6: the mock device; S2: the stroke converter; S7: the identity | A1 (#11, #19) |
| **W5, host** | The production composition root (`src/pipeline`, `src/cli`). It must follow H1-V1 (the governor before the solver check, now enforced by Agent 7), H1-V3 (`startAttempts: 1`, one source for the limits) and H1-V14 (the study service's exam reader). | This reference root, which is a specification | A1 (#14) |

Other stand-ins, not W1, W2 or W5:
- the ink engine behind the helper (Route H: A1 `HelperTransport`, A6 P1–P6 and H1–H7);
- real scores (calibration, or D4 confirmation);
- the local model through the network guard (W4).
