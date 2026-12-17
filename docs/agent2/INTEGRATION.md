# Agent 2 integration guide (P1c)

**For:** Agent 1 (local runtime, device, integration), Agent 3 (subjects) and Agent 4 (study).

Everything below is implemented and tested against mocks and synthetic fixtures only. Nothing has been verified on the physical tablet or with a real model. Shared contracts are unchanged; proposed changes are in `CONTRACT-PROPOSALS.md`.

## P1d additions (read first)

**Agent 1:**

1. Pass the **full** export to `flow.handle`. A batch whose page indexes are not exactly 0..n-1, or with any page that failed recognition, never establishes a baseline. A missing *last* page is detectable only once you supply the expected page count (contract P-6 / A5 P4).
2. Delivery never re-uploads after `reconcile() → 'absent'`. The entry is reported `needs-owner` until `resolveUnknown(key, …)`. Match reconciliation on the stable request key or response id, never on the title (S6-I08).
3. Stored PDFs carry a SHA-256 (`pdfh-`). Corrupt or missing bytes after an attempt → `needs-owner`; they are never re-rendered.
4. Run the physical-rendering pack: `node tests/fixtures/compose/writePhysicalPack.ts <dir>`, then the checklist (`PHYSICAL-RENDERING-PACK.md`).
5. Run the model kit on the PC with the approved provider: `runConformanceCase` over `ALL_CONFORMANCE_CASES` (`LOCAL-MODEL.md` §5). Include the P-AI-4 special-token canary.

**Agent 3:**

- Solver `general-knowledge` sections are now kept as curated reference and labelled so. They are never labelled AI or verified.
- Engine sections are labelled verified only when `verified` is true and no `Verification` section starts with ✗ (`SCIENTIFIC-VISUALIZATION.md`, P1d).

**Agent 4:**

- The composition screen remains a second layer. It now covers clarifications, numeric equivalents, statement forms and a controlled hint structure (`STUDY-INTEGRATION.md`, P1d).
- **Compatibility:** `CONTRACT-COMPATIBILITY.md`.

## Agent 1: local runtime and device

### 1. Wiring

```ts
const lock = createLockController(store);                              // src/activation
const engine = createActivationEngine(store, lock, { aiControlNotebook, identity });   // identity: IdentitySource (P-2)
const recognizer = createEnsembleRecognizer({ recognizers: [/* helper-backed RegionRecognizers */] });  // or the mock
const chatbot = createChatbot({ llm: ollamaProvider, profile: QWEN25_1_5B_PROFILE, solvers });         // src/ai
const flow = createAnswerFlow({ engine, recognizer, chatbot, llmName, mutex: createRequestMutex(), responses: createResponseStore(store), memory, preferences, study });
const delivery = createDeliveryCoordinator({ engine, responses, port, render: renderResponsePdf });
```

- **Before any export:** check `engine.scope(notebook)`. `'none'` means do not export; `'unlock-only'` means the AI Control notebook only.
- **`flow.handle(notebook, fullExport, signal)`:** always pass the **full** export. A baseline must cover every page.
- **On startup:** call `engine.recover()` first, then `delivery.deliverPending(signal)`. Interrupted generations are abandoned and never regenerated.

### 2. Identity (P-2) and the unlock sweep (P-6)

- `IdentitySource.notebookKey` must be stable, opaque and trusted (from tablet metadata, never from content). `pageKey` is optional.
- Without a trusted key, nothing activates, except that LOCK AI is still applied.
- **After every unlock** (PC unlock or handwritten UNLOCK AI):

  ```ts
  const l = await lock.read();             // keep l.epoch
  for (const nb of watched) if (await flow.baseline(nb, await exportAll(nb), signal) !== 'established') retryLater();
  await engine.completeBaselineSweepChecked(l.epoch, watched);   // 'complete' | 'lock-changed' | 'missing-baselines' | 'identity-unavailable' | 'no-notebooks'
  ```

  - `flow.baseline` recognizes every page. Any recognition failure, cancellation or mixed enumeration returns `'recognition-failed'`, and the notebook stays unarmed.
  - **Corrected in P1d (S6-D02).** The sweep must name its notebooks; the unchecked form `completeBaselineSweep(epoch)` is refused. A complete sweep **no longer** arms unlisted notebooks with an empty baseline: any notebook first seen later (a listing that missed it, sync lag, one created while locked) gets a first-look baseline and answers nothing on that look. A command written in a brand-new notebook right after an unlock is therefore suppressed once; this is the conservative direction, accepted until trusted creation metadata exists (Agent 1).
  - **P1d (S6-D01).** `flow.handle` marks a batch incomplete when any page failed recognition. An incomplete batch never establishes a baseline; nothing in that notebook activates until a complete look succeeds.
  - **P1d (S6-D04).** A LOCK AI that was never seen before is applied even on a notebook's first look. A LOCK AI that was already processed never re-locks after an unlock.
- Details: `ACTIVATION-SAFETY.md` §2–§4.

### 3. Delivery (P-7, P-8)

**The port.** `port` is a `DeliveryPort`: `uploadPdf(UploadRequest)`, plus two optional members:

- `guarantees: { idempotentUploads }`: **leave this unset for the physical tablet** until duplicate safety is proven. A plain object is **ignored** (P1f, S6-I05c): guarantees count only when issued by `claimUploadGuaranteeIssuer()`, which the transport claims once at start-up (a second claim throws);
- `reconcile(request, signal) → 'present' | 'absent' | 'unknown'`: a **read-only** check for a document with this requestKey.

**Errors:** throw with `uploadOutcome: 'not-sent'` **only** if no request bytes left the PC. Every other error is treated as ambiguous: the entry becomes `delivery-unknown` and is never blindly retried.

**What delivery guarantees:**

- **Retries:** the same `requestKey` and the **same bytes**; the PDF is persisted before the first attempt.
- **Attempts:** at most 3.
- **Locks:** under a lock, composed entries are abandoned and `delivery-unknown` entries are held.

**Owner resolution:** `delivery.resolveUnknown(key, 'present' | 'absent' | 'abandon')`.

**Physical task (Agent 1):** establish either reconciliation (for example a marker in the uploaded document's title or metadata that can be listed read-only) or proven duplicate-safe uploads.

### 4. Local model (qwen2.5:1.5b; `LOCAL-MODEL.md`)

- **Profile:** `QWEN25_1_5B_PROFILE`. It sets **`num_ctx = 4096`** (Ollama's default is 2048), 512 output tokens, temperature 0.1, a 120 s timeout and one repair.
- **Network:** the provider is `local: true`, behind the network guard (loopback only). Cloud AI stays disabled.
- **Before use:** run the conformance cases (`src/ai/conformance.ts`, 12 cases including injection) against the real model, and the `LlmProvider` kit (`tests/fixtures/ai/llmConformance.ts`) against a loopback stub. Report the results with `BENCHMARK-METHODOLOGY.md`.
- **Optional:** with P-3, map `responseFormat: 'json'` to Ollama's `format: "json"`.

### 5. Recognition helper (optional, needs approval; `RECOGNITION-HELPER-PROTOCOL.md`)

- **Protocol:** an offline Python helper speaks one JSON line per request through a `HelperTransport.exchange(line, signal)`, which Agent 1 implements. The process and the model files are owned by Agent 1.
- **Recognizers:** `createHelperRegionRecognizer` adapts it to the ensemble.
- **Bounds:** request and response sizes, image sizes, candidate counts and timeouts are enforced on both sides (`HELPER_LIMITS`).
- **Not done:** no models have been downloaded or measured; every measured value in `MODEL_DESCRIPTORS` is null.

### 6. PDFs

- **Validation:** `renderResponsePdf(response)` is deterministic and passes `validatePdfFormat`.
- **Tablet checks:** physical rendering is **not verified**. The checklist is in `PDF-RENDERING.md` ("Physical verification required"): glyphs, Δ, fractions, matrices, figures and paging.

## Agent 3: subjects and solvers

- **Solvers:** implement `SubjectSolver` (contract).
  - The chatbot uses a solver when `canHandle(request) ≥ 0.5`.
  - The engine wins: model `answer` sections are removed when an engine section exists, and a disagreement is reported.
- **Section roles:** use heading prefixes until P-1 lands: `Hint — …`, `Step — …`, `Check — …`, `Answer — …`. Sections with `source: 'engine'` are always treated as answers, and are withheld in hint-only and check-my-work modes.
- **Maths:** put LaTeX in `latex`. The supported subset and what is shown as written are in `PDF-RENDERING.md`. `mathSupport()` lists it at runtime.
- **Figures (P-5):**
  - attach structured specs as `figures` on a section;
  - validate them in your tests with `validateFigure` (from `src/output/compose/index.ts`);
  - invalid figures are reported to the student, never drawn;
  - nothing is inferred: no net force, equivalent resistance or phenotype is computed.
- **Verification (P-9):** today only `SolverResult.verified` is shown. Per-section verification is proposed.
- **Recognition uncertainty (P-10):** material uncertainty in values or symbols leads to a clarification before any solver runs (`CONTEXT.md`). Solvers never see `[unreadable]` blocks as values.

## Agent 4: study

- **Modes:** the modes and what each shows are in `STUDY-INTEGRATION.md`.
- **Hint-only and work checking never reveal a solution.** The leak guard checks sections, LaTeX, warnings and figures against the withheld answers. A hint that fails the check is replaced by a deterministic standard hint.
  - **Keep paraphrased results out of hints:** the guard matches stated facts, not meaning.
- **`StudyService`:**
  - **Used:** `practiceExam(topics)` (exam-preparation mode). The paper copies prompts only; a re-check fails closed if an answer slipped in.
  - **Never used:** `record` (no learning memory in Agent 2).
- **Answer keys:**
  - composed only by `answerKeyFor`, on a separate, explicit request with no lock;
  - a separate document with its own ledger entry;
  - the request mechanism and `StudyService.answerKey(examId)` are proposed in P-13;
  - until then, the flow produces no key.
- **Solution authorization (P-12):** Agent 2's `authorizeSolution` fails closed under any lock. A future `solution: 'withheld'` from Agent 4 will always win.
- **Locks:** study modes run only inside the activation flow. An exam lock blocks recognition, `StudyService` calls and delivery (tested).

## Cloud privacy verification: limits

- **What the cloud scan covers:** `scripts/privacyScan.ts` runs here with its built-in patterns only. The owner's **private local denylist is not present** in the cloud, by design: it must stay local, so it is not requested or reproduced here. A clean cloud scan therefore does **not** prove the absence of private terms.
- **Owner or Agent 1 action:** run the scan locally with the denylist before merging.
- **Test data:** all fixtures are synthetic: generated strokes, invented questions, a mock device and a stub model. No real notebook content was used. Because of this, the tests cannot reveal privacy issues that only real content would trigger, such as names in handwriting reaching a PDF title. The composer's titles contain only the page number and time, by construction.
