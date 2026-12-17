# RT-I: production runtime integration

Agent 7, Production Runtime Integration Sprint. Builds on checkpoint `8517e2b` (RT) and keeps it.

**Evidence labels:**
- **[M]** measured in the cloud container: Node v22.23.5, Linux, 4 vCPU, 16 GB. Never laptop evidence.
- **[S]** simulated: a stand-in replaced the real thing. Each section says which.
- **[R]** laptop: none in this sprint. Nothing ran on the laptop, the tablet or a model.

**Trees.** Integration ran on two local octopus merges of the current agent heads. They were never pushed.

| Tree | Heads |
|---|---|
| T1 (`57ac082`) | A1 `507b6ed`, A2 `f6cd879`, A3 `9e1af94`, A4 `19f7942`, A5 `fcc4776`, A6 `0a4710a`, A8 `1e34bef`, A9 `0a8ace9`, A10 `41eefc5`, A11 `550ba5f` |
| T2 (`d474577`), refreshed | A1 `507b6ed`, A2 `f6cd879`, A3 `b3a0efa`, A4 `5bbe1e6`, A5 `ee8d354`, A6 `10c9032`, A8 `a2d1363`, A9 `31a0fbc`, A10 `efcd81a`, A11 `17570f8` |

## 1. What was built

None of these is an application or a composition root. Agent 1's root creates one governor and wraps the ports it already passes to Agent 2.

| Component | File | What it is |
|---|---|---|
| Resource governor | `benchmarks/agent7/runtime/governor.ts` | One per bridge process. Rolling 30 s stability window from continuous 1 Hz sampling. Per-stage admission at the 300 MB floor + a 50 MB bridge reserve + the declared peak (one rule, agreed with Agent 8; the reserve can only be raised). Stops a running stage below the floor, on unmeasurable readings or on sustained paging. One stage at a time. Explicit, confirmed resource release. Halt, latch and unreleased states, kept in a journal across restarts. |
| Governed ports | `runtime/ports.ts` | Wrappers for the five ports: recognition source, Agent 3's isolated solvers, model provider, renderer, device upload. |
| Governed bridge (harness) | `runtime/governedBridge.ts` | Agent 5's reference root, stage for stage, with only the ports replaced. Used for tests and endurance. |
| Integration tests | `test/integration.test.ts` | 17 scenarios on the real modules. Needs `AGENT7_TREE=<combined tree>`. |
| Endurance runner | `runtime/endurance.ts` | Repeated room / no-room / cancel cycles. Bounded at 40 cycles. Runs the 30 s preflight first. |
| Acceptance adapters | `runtime/acceptance.ts` | The run record (X-1), `typeperf` stream source (X-2), strictness and window arguments (X-7), startup checks (X-5), and the W-A gates. |
| Agent 3 verification | `runtime/a3IsolationVerify.ts`, `heapLimitProbe.ts` | Independent checks V0–V7 of Agent 3's worker threads (§4). |

**What is real and what is simulated in the integration tests:**
- **Real:**
  - Agent 1: extraction, ink planning and composition.
  - Agent 2: reading provider, activation engine, lock, ledger, answer flow, chatbot, study policy, renderer and delivery coordinator.
  - Agent 3: solvers in real `worker_threads`.
  - Agent 4: study service.
  - The governor's rules.
- **[S] Simulated:**
  - the tablet (mock device);
  - the store (memory store);
  - the ink reader (Agent 1's truth engine);
  - the model (a backend that "occupies" 900 MB of the simulated laptop while loaded; no model process exists);
  - memory and paging readings (a simulated laptop);
  - time (the governor clock runs ×10, so the 30 s window takes 3 s of wall time; the rules themselves are not shortened).

## 2. How Agent 1's root uses it

Agent 1 makes the substitution; Agent 5 tracks it. Nothing changes in Agent 2's flow, the study policy, the lock or the exam rules. Only the ports change.

```ts
const rec = createRunRecorder({ job, evidence: 'R (laptop)' });                     // X-1
const paging = typeperfSource(startTypeperf);                                         // X-2: the process launch is Agent 1's, reviewed by Agent 6
const gov = createGovernor({ source: rec.wrap(paging.source), journal: agent1FileJournal, onRecord: rec.onRecord,   // Journal: Agent 1, private data root
  recoveries: { model: modelRecovery(ollama, paging.source) } });
await gov.start();                                                                    // journal: halted / latched / unreleased survive a restart
// … once the governor is ready (30 s of valid readings):
const startup = await startupChecks({ gov, solverLimits: SOLVER_RESOURCE_LIMITS });  // X-5; the probe is an admitted stage (OD-T1-P)
requireSolverLimits(startup);                                                         // OD-T1-L: no solver threads if it is not (no override)
const gate = spawnGate(() => new Worker(solverThread, { resourceLimits: { ...SOLVER_RESOURCE_LIMITS } }));  // OD-T1-R; I-9 (64 old + 48 young + 4 stack)
const iso = createIsolatedSolvers({ spawn: gate.spawn, idleMs: 0 });                 // Agent 3: THE production worker mechanism
const flow = createAnswerFlow({ ...deps,
  recognizer: createReadingProvider(governRecognition(source, gov, { process: recognizerProcess })),
  chatbot: createChatbot({ llm: governLlm(ollama, spec, gov, { sample: paging.source }), solvers: governSolvers(iso, gov, { gate }), profile }),
  recognitionCache: createRecognitionCache() });                                      // finding I-1
const delivery = createDeliveryCoordinator({ ...deps, port: governDelivery(device, gov), render: governRender(renderResponsePdf, gov) });
const pass = governDeliveryPass(delivery, gov);                                       // U-A7a: no pass while the governor is not ready
// each poll: … then  const { reports, skipped } = await pass.deliverPending(signal);
```

### 2.1 Stages, ownership and failure

Stages run in sequence: recognition → reasoning → model (optional) → render → delivery.

**Admission rule (one rule).** A stage starts only when the last reading is at least 300 MB floor + 50 MB bridge reserve + the stage's declared peak. The reserve is the bridge's own transient from RH §2 (one page raster, the engine hand-off, margin). Agent 8's `memoryAdmission` used it and the governor did not; they now agree. The in-stage stop stays at the owner's 300 MB. With Windows ink, recognition starts at ≥ 600 MB; with MyScript at ≥ 850 MB; the model at ≥ 1,250 MB.

Every stage registers what it holds (`own()`). The governor releases those resources in reverse order, whatever the outcome. A release counts only when it is confirmed within 10 s.

| Stage | Declared peak | Owns | Release confirmed by | Failure leads to |
|---|---|---|---|---|
| recognition | per engine (`RECOGNITION_PEAKS`): Windows ink 250 MB (measured 182–187), MyScript 500 MB, UniMERNet-T int8 450 MB (Agent 8's declarations; the last two unmeasured) | recognizer process | the process has exited (Agent 8's runner stays busy until `'exit'`, `ca49888`) | latch `recognizer` |
| reasoning | 256 MB | Agent 3 solver threads | `close()` and then `live === 0` | stage failure; a failed thread **start** latches `solver` (spawn gate) |
| model | 900 MB host | the loaded model (registered **before** the load) | unload with `keep_alive: 0`, then polled until no model is resident | latch `model`; Agent 2 falls back to the engine-only answer |
| render | 100 MB | none (synchronous) | — | refused before it starts; the refusal is marked `uploadOutcome: 'not-sent'` |
| delivery | 50 MB | none | — | the caller's signal is re-checked after the admission reading (#15 / A9 L11); refused or stopped before the transport starts → marked `'not-sent'` (Agent 2: `retry-later`, the answer kept); a stop **during** an upload is not marked (outcome unknown) |

**Delivery pass guard (T-G1, Agent 5 U-A7a).** Agent 2's coordinator treats a **render** that throws as a failed request and deletes the stored answer (`delivery.ts` `bytesFor` → `finish(key, 'failed')`). A governor refusal at the render would therefore lose the answer. `governDeliveryPass(delivery, gov)` runs `deliverPending` only when the governor admits the larger of the render and delivery peaks (450 MB available). Otherwise it returns `{ reports: [], skipped: '<kind>: <reason>' }`, and nothing is rendered, sent or deleted. **The guard narrows T-G1 but cannot close it** (Agent 5, cutoff V). A pass is admitted on the last reading; an upload is admitted on a fresh sample. If that upload is refused (`not-sent` → `retry-later`, kept), the next answer's render in the same pass is refused on the same sample, and Agent 2 deletes that answer (Agent 5 measured `[["retry-later",1],["failed",0]]`). Stopping the pass from the root is not a fix: Agent 2 reads an aborted signal as **user cancellation**, and a cancelled, not-sent upload is abandoned permanently. Agent 2 closed it at `7153a1f` by keeping the answer on a `not-sent` render refusal; verified here (§7).

The rules on failure:
- **Failed cleanup.** A release that is not confirmed puts the governor in **unreleased**. It then refuses every later stage, the render and delivery included, until `recover()` confirms the release. The answer is kept: the delivery pass is skipped, not attempted. It is delivered on the first poll after recovery.
- **Resource stop.** A resource stop **halts** the governor until an explicit `resume()`.
- **Failed model or recognizer.** It **latches** that kind until `clearLatch()`.

No automatic retry anywhere: every record carries `retries: 0`.

## 3. Results

### 3.1 Resource failures (item C)

Unit tests on a fake clock: `test/governor.test.ts`, 22 tests. Integration on the real modules: `test/integration.test.ts`, **17/17 on T1; 18/18 on T2** (T2 adds OD-T1-R) [M][S].

| Case | Integration test | Behaviour verified |
|---|---|---|
| Memory falls below 300 MB during a stage | C-1 | The model stage is stopped and the model unloaded. Agent 2 keeps the engine result. The governor halts. The delivery pass is skipped (`halted`): reports `[]`, nothing uploaded, the answer still stored. The next question is not read. After an explicit `resume()` and 30 s: `['delivered']`, exactly 1 upload. |
| Unavailable or invalid readings | C-2 | No stage starts until 30 s of valid readings. |
| Sustained paging during a stage | C-3 | The stage is stopped; halted with "sustained paging". |
| Paging between stages | C-3b | The next stage is refused (observing). There is no halt, and it is admitted after 30 s without paging. |
| Recognition process failure | C-4 | The page fails and the process is closed. The recognizer latches: no retry while latched. Answered after `clearLatch`. |
| Model load failure | C-5 | Engine-only answer; the half-loaded model is unloaded. The model latches: the next question is answered engine-only with exactly 1 load in total. |
| Model unload failure | C-6 | Unreleased: the delivery pass is skipped (`unreleased`), reports `[]`, nothing uploaded, the answer still stored. `recover()` confirms the release; after 30 s the next poll reports `['delivered']` with exactly 1 upload. |
| Solver thread start failure (memory limit, error or exit before ready) | OD-T1-R (real Agent 3 pool) | Agent 3's pool starts up to 3 threads after failed starts (measured: 3). With the spawn gate: exactly 1 start; the stage fails; `solver` latches; later solves are refused without starting a thread; `clearLatch` reopens. An ordinary engine error does not latch. |
| Worker termination failure | governor C-7 (unit) | A release that never settles times out and the governor becomes unreleased. Agent 3's own `close()` waits without a bound (V5, §4); the governor's timeout bounds it. |
| User cancellation | C-8 | The command is abandoned and the model unloaded. No halt and no latch. |
| Application restart | C-9 | The journal keeps the unreleased model. The new process refuses everything until `recover()` confirms the unload. Thread entries clear: threads die with the process. |
| Release not confirmed | C-6, C-9; unit C-7 | As above. |

The 30 s observation, the 300 MB floor, one stage at a time (so one model at a time) and no automatic retry are unchanged. No test passes by weakening a rule.

**A lock committed while the upload waits for admission (#15, A9 L11). Resolved with Agent 2.**
- **The finding:** `governDelivery` runs the upload as a governor stage, and the stage awaits a fresh admission reading. That await sat after Agent 2's final authorization check, so a lock committing during it did not stop the transport.
- **The fix, Agent 2's proposal on #15:**
  - `stage()` re-checks the caller's signal after its admission reading and before the stage function starts. Agent 2 aborts the port's signal on every lock change, before the lock is written, so a lock during admission now stops the upload: the transport never starts.
  - The function then starts synchronously, so there is no microtask hop.
  - `governDelivery` marks anything raised before the transport started as `uploadOutcome: 'not-sent'`: a refusal, that re-check, or `busy`. Agent 2 then abandons the answer as provably not sent, rather than holding it for the owner. A stop during the transport stays unmarked, because its outcome is unknown.
  - **The caller's error is never changed (A6 S9-L11b).** Agent 2 uses one abort reason for all work stopped by the same lock write. So `governDelivery` wraps that reason (or `busy`) in a new error with the same name and message, `uploadOutcome: 'not-sent'` and `cause` set to the original. Only a governor `ResourceRefusal`, created for that single call, is marked in place.
  - Otherwise, with two bridges in one process, another upload stopped mid-transport by the same lock would read as provably not sent.
  - The "A9 L11" test checks that the reason is left unmarked. Marking it in place again fails that test, and A6's S9-L11b test now passes.
- **No safeguard changed:** admission still takes a fresh reading. A short-lived candidate, `f76229f`, admitted uploads on the last reading instead; it was replaced, because the re-check keeps the fresh reading.
- **Tests (`governor.test.ts`):**
  - "A9 L11": an abort during the admission reading → transport never started, error marked not-sent, governor `ready`, no latch. The control delivers once.
  - A stage whose signal fires during admission never starts and holds nothing.
  - Removing the re-check fails both.
- **A9 `locks7`** on T2 + A2 `0ca3e16` + A9 `ca53b25` with this governor: 59 tests. All 41 plain tests pass, all 18 TODOs pass (L1, L2, L3, L9, L10 and L11, each × 3 lock kinds), and the L11 control passes.
- **T-G1 integration tests:**
  - Agent 5's sequence: the upload is refused on a fresh reading, then the next render is refused.
  - Memory falls during an admitted upload, and the next render is refused.
  - Both pass on T4 and on T2 + A2 `0ca3e16`; both are failing TODOs on trees without A2 `7153a1f`.

**A stop while the upload is running reports what the upload did (#15, A5 precision finding).**
- **Before:** when the caller's signal fired during the transport, `stage()` settled at once with the stop's reason. Agent 2 then reported `needs-reconciliation` or `held-locked` even when the transport had sent nothing, said so with its not-sent marker, or had finished.
- **Now:** `governDelivery` passes `cancelGraceMs` (`DELIVERY_STOP_GRACE_MS`, 2 s). The governor caps it at `MAX_CANCEL_GRACE_MS`, 5 s. `Infinity` is capped, and `NaN` or a negative value means no wait (A6 nit).
  - When the caller stops a delivery that has started, the stage waits at most that long, on the governor's injected clock, for the transport's own answer. A value settles as delivered; an error settles as that error, for example the transport's not-sent marker.
  - **The slot stays held during the wait**, so no other stage starts beside a transport that may still be running. A5's option (A) waited in `ports.ts` after the slot was freed; this adaptation keeps one stage at a time.
  - **A resource stop never waits.** One arriving during the wait ends it at once: `ResourceStop` and a halt.
  - Past the bound, the stage settles with the stop's reason, unmarked (S9-L11b), as before.
  - **The option is opt-in.** Model, solver and recognition stages settle at once on a caller stop, so a model answer that arrives after a lock is never accepted.
- **Tests (`governor.test.ts`, 5):**
  - the transport stops and says not-sent;
  - it finishes anyway → delivered;
  - it never answers → the stop's reason, exactly at the bound;
  - a resource stop during the wait;
  - opt-in and cap.
- **Mutations caught:** no grace (4 fail); the slot freed during the wait (2 fail); a resource stop ignored during the wait (1 fails).
- **On a combined tree:**
  - The tree: T2 + A2 `60b7d9c` + A5 `8d42d4d` + A6 `98e1c7d` + A9 `6074f7c`.
  - A5's `[root, governed, #15 stop in transport, precision]` TODO now passes; at `3d95aa2` it fails.
  - Nothing else in A5's root changes. Its 2 failures are Agent 10 companion tests, the same at both A7 heads (an older A10 in this tree).
  - A9 `locks7` with A6 `s9Governor` and `s9ExamRace`: 111 of 112. The one failure is OD-T1-R, which needs A3 `32b8eb0`, not in this tree.

**Deterministic timing (#17, Codex 2 audit `0561978` §Timing).**
- **The finding:** C-1 dropped memory 300 ms after the poll started. On a slower host the drop came before model entry, so the model stage was refused (`no-room`) instead of stopped mid-stage.
- **Second cause, found here:** the 30× scaled test clock turns a 34 ms host stall into a 1 s sampling gap. The governor then correctly refuses (`observing`, "stability window has a gap in sampling"). Reproduced on one CPU shared with three busy loops: C-1 failed before the change.
- **The fix is in the harness only; the governor and ports are unchanged.**
  - The simulated model calls `onChat` on model entry, once the chat can be stopped. C-1 drops memory there, C-3 starts paging there (`pagesPerReading`), and C-8 cancels there.
  - The chat runs until stopped; a 60 s bound only ends a broken run.
  - The other sleeps now wait on observable conditions: a count of governor readings, `live === 0`, `ready`.
  - `steppedClock` advances governor time from one scheduled event to the next, so a stall delays sampling but cannot open a gap. The 30 s window, 1 s sampling and 10 s release rules are unchanged. Endurance keeps the scaled clock.
- **Result:** C-1, C-3 and C-8 passed 3/3 in each of two stressed runs. The whole file passed 19/19 stressed on T2, and 19/19 on T2 and on T2 + Agent 3 `13d3108`, on Node 22 and 24 (Node 24 on T2).

**Correction (Agent 5, cutoff U).** At `6a93661` C-6 passed vacuously. Its delivery reports were `[{status: 'failed', attempts: 0}]`: Agent 2 had deleted the answer after the render refusal. So the `deliverPending` after `recover()` returned `[]`, and the test accepted that. C-1 asserted only "not delivered". Both now assert the outcome above. The cause was T-G1, fixed on my side by the pass guard. Unit tests cover the `not-sent` marking (T-G2) and the guard.

Three test failures during development were harness errors, not rule changes:
- the synthetic glyph set had no "L";
- glyphs of the same shape collide on Agent 2's activation identity;
- concurrent calls were refused `busy`, which is correct.

### 3.2 Deterministic fallback (item D)

The governor never composes an answer. When the model cannot run, the governed model port throws. Agent 2's chatbot then returns its existing engine-only document ("only the engine result is shown"). Agent 2's study policy, lock and exam rules then apply exactly as they do without the governor.

| Test | Situation | Result [M][S] |
|---|---|---|
| D-1 | Room for the model | Engine-verified answer plus the explanation. `keep_alive: 0`; model unloaded; 0 threads afterwards; stages in order. |
| D-2 | No room (1,000 MB available) | The model never loads. Engine-only answer, still `verified: true`. |
| D-3 | Hint mode, with and without room | The protected result is in neither the document nor the PDF. |
| D-4 | Exam preparation, no room | Agent 4's paper; no model call; no answers. |
| D-5 | PC lock and exam lock | Nothing is recognized, reasoned, explained or delivered. |
| D-6 | Uncertain recognition (score 0.4) | Clarification or unreadable only; no model call; nothing revealed. |
| D-7 | A LOCK AI written with the question (D5) | No answer, no model; the lock reads as locked. |

The fallback needs no new behaviour from Agents 2, 3 or 4, and none was added.

### 3.3 Endurance (item E) [M][S]

Run: `node --expose-gc benchmarks/agent7/runtime/endurance.ts --tree=T1 --cycles=36 [--cache] --write`. 36 cycles, rotating room / no-room / cancel, six pages. Results are in `results/endurance.json` and `results/endurance-cache.json`.

| Quantity | Without recognition cache | With Agent 2's recognition cache |
|---|---|---|
| Agent 3 threads alive after every cycle | 0 | 0 |
| Models resident after every cycle | 0 | 0 |
| Governor after every cycle | ready; no latch, nothing unreleased | same |
| Handles during the run / after `close()` | 1 Timeout (the sampling timer) / none | same |
| Recognition stages per poll (6 pages) | **6 every poll** | 6 on the first poll, then **1** |
| Poll time, median: room / no-room / cancel | 193 / 199 / 301 ms | 207 / 201 / 301 ms |
| Heap growth after cycle 12 | 26 KB per question | 25 KB per question |
| RSS | 111 → 150 MB, then flat (+0.10 MB per cycle) | 115 → 162 MB, then flat (+0.04 MB per cycle) |
| Store growth per question | ledger 771 B, activation 425 B; about 10 ledger keys | same |

**Notes on the endurance figures:**
- The 301 ms cancel time is the 300 ms cancel point: the abandonment itself takes about 1 ms.
- Heap growth covers the store, which keeps every activation record, plus harness retention (governor records and the PDFs kept by the mock device). No per-request runtime object is retained.
- The ledger growth is the activation-ledger growth already reported; it is not re-measured here.
- Two of the 36 cycles (9 and 22) produced no command: their synthetic "ANSWER" strokes hash like an earlier one. Agent 2 correctly treats such strokes as a duplicate. The runner counts these as `harnessCommandMisses`.

## 4. Agent 3 worker coordination (item B)

**Decision.** Agent 3's `createIsolatedSolvers` (`9e1af94`, unchanged at `b3a0efa`) is **the** production worker mechanism. Agent 7's `cancellableWorker.ts` is marked reference and cross-check only. There is one mechanism, not two.

Independent verification, `results/a3-isolation-verify-a3-9e1af94*.json` [M], 60 cycles:

| Check | Result |
|---|---|
| V1 identical answers | 24/24 |
| V2 cancellation | settles in 0.1–0.6 ms; the thread exits in 20–102 ms; 0 threads live afterwards |
| V3 deadlines 100 / 250 / 1,000 ms | settle at 151 / 209–300 / 956–971 ms (within limit + 50 ms) |
| V4 memory limit | refused in 159 ms, **only without a process heap flag** (I-2) |
| V5 `close()` when `terminate()` never settles | does not return within 1 s; 2 threads stay live (I-3) |
| V6 repeated execution | RSS drift −9 MB; handles 2 → 2 |
| V7 idle retention | the default `idleMs` keeps one thread (about 23 MB) for 30 s; `idleMs: 0` keeps none; respawn takes 160–200 ms |

## 5. Windows readiness (item F)

The adapters that `RT-WINDOWS-ACCEPTANCE.md` §1 asks for now exist and are tested on synthetic input (`test/acceptance.test.ts`, 11 tests). Nothing Windows-specific was executed.

| Requirement | Adapter | Status |
|---|---|---|
| X-1 run record | `createRunRecorder`, `runRecordLine` | Done. Fields are whitelisted; path-like strings are replaced; no notebook content. Readings are counted per kind (rate, cumulative, unmeasured). |
| X-2 Windows paging source | `createTypeperfStream`, `typeperfSource(start)` | Done, parser only. It reads a long-lived `typeperf -si 1` stream. A reading older than 2.5 s, partial, blank, negative or from a non-English header counts as **not measured** (fails closed). The process launch is injected. |
| X-3 monitor during a stage | governor | Done. |
| X-4 model release confirmation | `governLlm`, `confirmUnload` | Done. |
| X-5 solver containment | Agent 3 isolation, the governor's release timeout, the spawn gate, `startupChecks` + `requireSolverLimits` | Done. Solver threads are **refused** (`StartupRefusal`, no override) and W-A4 cannot pass while the per-thread heap limit is not enforced (Agent 6 OD-T1-L). |
| X-6 synthetic input | mock device (Agents 1, 9), as in the harness | Exists. |
| X-7 strictness hook | `acceptanceArgs`, `gov.setStrictness`, `stopTrigger` | Done. These can only raise a requirement. A window below 30 s is refused (W-A1(c)). |
| Gates | `gateWA1a`, `gateWA1b`, `gateWA2`, `gateWA3`, `gateWA4Startup`, `gateWA9` | Pure functions over run records. W-A1(a), W-A1(b) and W-A3 were rehearsed end to end through the real governor. |

**Agent 6's review (S9 §11.2–11.3, at `1423bc8`):**
- **Accepted:** the X-2 parser, the X-1 run record, the X-7 strictness hook, and the journal. The journal must sit under the private root and follow the P-2 rules.
- **Launcher requirements for Agent 1:**
  - start `typeperf.exe` by its absolute System32 path, never through PATH or an unchecked environment variable;
  - use `execFile` with no shell, `windowsHide`, a fixed working directory and a minimal environment;
  - bound stdout, and discard or bound stderr;
  - kill the process on `close()`, on a governor halt and at shutdown.
- **The governor is the second layer, not the first (NR2).** A synchronous parse can allocate hundreds of MB within one 1 Hz sample, so input budgets (S9-NR2, NR2b) stay required.

**For Agent 1:** localized Windows counter names are a risk [U]. `typeperf` takes localized counter paths. On a non-English system the English names may fail, and the stream then fails closed. The governor stays in "observing", which is safe but blocks. W-A2 will show it.

## 6. Findings and recommendations

| # | Finding | To | Recommendation |
|---|---|---|---|
| I-1 | Without `recognitionCache`, Agent 2's flow re-recognizes **every page on every poll**: 6 of 6 in the harness. With Agent 2's existing `createRecognitionCache`, only the changed page is recognized: 1 of 6. The in-memory cache is bounded to 256 entries and 2 M characters. The synthetic reader is instant, so poll times are equal here. With a real recognizer at seconds per page, this decides latency and memory. | 1, 2, 5 | Pass `recognitionCache: createRecognitionCache()` in the root. Agent 5: add it to the reference root. |
| I-2 | Node ignores Worker `resourceLimits.maxOldGenerationSizeMb` when the process has `--max-old-space-size`, from the command line or `NODE_OPTIONS`. A 32 MB request gives an 8,240 MB limit. Agent 5's reference root now spawns solver threads with 64 MB. Under such a flag, that limit is not in force. | 1, 3, 5, 6 | The root must not set the flag. `startupChecks()` detects it and `requireSolverLimits()` **refuses** solver threads (Agent 6 OD-T1-L); W-A4 fails on it. My test harness runs in a container whose `NODE_OPTIONS` always sets the flag (Agent 5 U-O1), so its thread limits are never in force there. **U-H1 (Agent 5):** `heap_size_limit` cannot decide enforcement, because an enforced 32 MB thread reports 80 MB on Node 22.23.5 and 224 MB on Node 24.22.3 [M]. The probe now decides by **allocation**: a 32 MB thread retains ~4 MB arrays up to a 160 MB cap. Enforced means it ran out of memory before the cap: 24 MB retained on both versions, 96–159 ms. Not enforced means it reached the cap: 195–230 ms under the flag. Verified on both versions, with and without the flag (`acceptance.test.ts` U-H1, real threads). Agent 3 could still report `heap_size_limit` in its `ready` message, as information only. |
| I-3 | Agent 3's `close()` waits for every thread exit without a bound. | 3 | Add a bounded close. Until then, the governor's 10 s release timeout makes an unconfirmed close "unreleased". |
| I-4 | Agent 3's default `idleMs` (30 s) keeps one solver thread (about 23 MB) alive between questions. | 1, 3 | Use `idleMs: 0` on the laptop: respawn costs 160–200 ms [M] per question. |
| I-5 | Agent 8's runner at `1e34bef` reported `cancelled` before the child process had exited. | 8 | **Resolved** in `ca49888` (head `a2d1363`), checked in the code: SIGKILL on abort or timeout; the outcome comes from `'exit'`/`'close'`; `busy` stays true until `'exit'`. From `c05be80` the runner has `close()` and `closed()` and matches `RecognizerProcess` structurally: the root passes `process: runner`. Agent 8 verified this against the governor (abort while the helper hangs leaves the governor ready with nothing unreleased). |
| I-6 | Agent 5's coordination handoff still cites Agent 7's earlier thresholds (start at ≥ 1,000 MB, stop below 500 MB). The owner's laptop policy replaced them: 300 MB, 30 s observation, sequential execution, one model, no retry. | 5 | Update `AGENT1-COORDINATION-HANDOFF.md`. |
| I-8 | Agent 6's OD-T1-R: Agent 3's pool retries a failed thread start (`START_ATTEMPTS = 3`), including a start that failed on the memory limit. That is an automatic retry after a resource failure. | 1, 3, 5, 6 | **Enforced at the root without changing Agent 3:** `spawnGate(spawn)` refuses every start after one failed start, and the reasoning stage latches `solver` (`latchIf`: only thread-start failures latch). Agent 3 may still choose to make the retry count configurable (1 on the laptop). |
| I-9 | Agent 5 V-A7-1: a worker's default young generation is 48 MB on Node 22 and **192 MB on Node 24**. With only `maxOldGenerationSizeMb: 64`, Node 24 reports a 256 MB heap limit. [M], one run each, a thread churning short-lived objects: Node 24 heap peak **136 MB**, process RSS +102 MB; with `maxYoungGenerationSizeMb: 48`, 40 MB and +54 MB; Node 22: 40 MB either way. Retained data runs out of memory at 56 MB in every case (the old limit holds). | 1, 3, 5, 6 | Spawn solver threads with one constant: Agent 3's `SOLVER_THREAD_LIMITS` (`13d3108`; Agent 1 handoff H1-V3), equal to `SOLVER_RESOURCE_LIMITS`. The harness uses Agent 3's where the tree has it, and an integration test asserts equality (19/19 on T2, and on T2 + Agent 3 `13d3108`). The value is `{ maxOldGenerationSizeMb: 64, maxYoungGenerationSizeMb: 48, stackSizeMb: 4 }` (Agent 6 OD-T1 condition 3). `startupChecks({ solverLimits })` refuses limits with no explicit young generation, or limits above the 256 MB reasoning peak. Verified on a real thread on Node 22.23.5 and 24.22.3: heap limit 112 MB, out of memory at ≤ 64 MB retained. The project requires Node 26; not measured here. |
| I-7 | Every composed answer, including the engine-only deterministic document, carries the warning "A generated line that read as an activation command was shown as plain text." | 2 | Low priority. Check which block `defuseBlocks` changes; the warning suggests generated content where there is none. |

**Agent 6's review at `f3c7cac` (S9 §12.2, §12.4).**
- **OD-T1-L verified fixed** at `6a93661`, still holding at `380963b`. Agent 6 ran the real `startupChecks()` and `requireSolverLimits()` in child processes:
  - no flag: allowed;
  - `--max-old-space-size`, `--max_old_space_size`, the flag only in `NODE_OPTIONS`, and `--max-heap-size`: all refused.
  - Mutations: 4 of 6 caught; each of the other 2 is held by the other layer.
- **`--max-heap-size`** was caught by the probe, not by the pattern. The pattern now names it as well.
- **OD-T1-P (Low), resolved.** When the limit is off, the probe allocates up to about 164 MB at startup, outside the governor. Now:
  - when the heap flag is set, the probe is skipped, because the flag alone refuses;
  - otherwise, given the governor, the probe runs as the stage `startup-probe` with peak `PROBE_PEAK_MB` = 176 MB;
  - a refusal (observing, no room) is a finding, so solver threads are refused: fail closed, no retry.
  - The root calls `startupChecks` once the governor is ready. Tested in `acceptance.test.ts` (OD-T1-P).
  - **The governor is required** (Agent 6, `6a190a7`). Without `gov`, the probe is not run and solver threads are refused ("no governor given"), so a root cannot reach an ungoverned probe by leaving it out.
  - Agent 6 **independently verified** OD-T1-P fixed at `8dcd753`: real `startupChecks` in child processes, with a counting probe and a recording governor. Five mutations were each caught.
- **OD-T1-Y (Low, `91589dd`), resolved.** A process-wide `--max-semi-space-size` overrides a thread's explicit young generation, as `--max-old-space-size` overrides the old one. [M] on Node 22.23.5 and 24.22.3, a thread with 64 MB old and 48 MB young reads:

  | Process setting | Heap limit |
  |---|---|
  | none | 112 MB |
  | `--max-semi-space-size=32` | 160 MB |
  | `--max-semi-space-size=128` | 448 MB, whether on the command line or in `NODE_OPTIONS` |

  The allocation probe cannot see this, because the old generation still bounds retained data. Fix: with `solverLimits`, `startupChecks` now starts one thread with exactly those limits (`limitsReadout`, nothing allocated) inside the same admitted stage. It refuses when `heap_size_limit` > old + young, so any overriding setting is caught, not only the named flag. Tested with real threads in child processes: no flag → allowed; the flag on the command line, or only in `NODE_OPTIONS` → refused.
- **OD-T1-Y independently verified** by Agent 6 at `2f4a5f1` (`7c75576`): `--max-semi-space-size=128` on the command line or only in `NODE_OPTIONS` refuses; 10/10 OD-T1 tests; 3 mutations caught. All the OD-T1 items Agent 6 tracks for Agent 7 (L, P, Y) are verified. Residual, availability only: a Node version whose heap limit exceeds old + young without any setting would refuse every solver thread. Node 26 is unmeasured, so W-A4's startup check records it on the laptop (RT-WINDOWS-ACCEPTANCE W-A4).
- **Partly closed:** Agent 6 had found that no root called `requireSolverLimits`. Agent 5's reference root now runs `startupChecks` then `requireSolverLimits` before creating the pool (`d8b68eb`). Its governed root wraps the spawn in `spawnGate` and passes `{ gate }` to `governSolvers`. Agent 5 also asserts that its limits equal `SOLVER_RESOURCE_LIMITS`. Still open: Agent 1's production root, and Agent 3's tests, which create threads directly. For the checks since `8dcd753`/`2f4a5f1` to apply, the root passes `{ gov, solverLimits }`.
- **Agent 8's runner `close()`** passes Agent 6's kit test S9-H7, which checks that it resolves only after the helper has exited. The governor's release accounting may rely on it.

**Resolved from Agent 6's S9 review (S9-WK1, Low).** The reference worker (`cancellableWorker.ts`, `worker-entry.ts`) let a failed job's `error.message` leave the worker. That message could quote the question. Fixed in `runtime/workerErrors.ts`:
- errors leave the worker only as an allow-listed code with a fixed message;
- results larger than 1 MiB of JSON, or not serializable, are replaced by a code;
- the handler must be a `file:` module fixed when the worker is constructed, never chosen by job input.

Tests are in `test/cancellableWorker.test.ts`. This worker stays reference-only: Agent 3's isolation is the production mechanism.

## 7. Remaining blockers

- **T-G1: resolved on Agent 2's side at `7153a1f` and verified here independently.**
  - **Change:** a render refused as `not-sent` is now `retry-later` with 0 attempts, and the answer is kept.
  - **Test:** `integration.test.ts` "T-G1" composes two answers in one poll. The pass is admitted at 1,400 MB, then the first render drops memory to 360 MB. The upload is refused on a fresh reading and the second render is refused on it.
    - **T4** (T2 + A2 `7153a1f`): both answers `retry-later`, both kept, no halt. The next pass delivers each exactly once (2 uploads), and a further pass uploads nothing.
    - **T2** (A2 `f6cd879`): `[retry-later, failed]`, with the second answer deleted. This is the reported defect, and the test stays a failing TODO on trees without the fix.
- **OD-T2** (Agent 5's decision register): where the governor lives in production and who owns it. Open; the governor is one per process and is built by the root in §2.

- **Agent 1's production root** has not been written. The substitution in §2 is a recommendation; the root is Agent 1's.
- **Agent 6** must review the `typeperf` process boundary, the run record, the strictness hook and the journal.
- **Laptop acceptance** (W-A0 … W-A9) needs the owner. Not started, by instruction.
- **The real model and recognizer** are not measured: no downloads, no execution.

## 8. Privacy

- Synthetic data only.
- `scripts/privacyScan.ts`: 0 findings.
- The results hold no paths, notebook content or device identifiers. Run records whitelist their fields.
- No tablet, laptop or model contact.
