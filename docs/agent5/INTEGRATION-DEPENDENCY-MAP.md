# I1-D: Integration dependency map

**Author:** Agent 5 · **Date:** 2026-12-15 · Labels: [V] verified, [R] reported, [I] inference. Status words follow FEATURE-COMPLETION-MATRIX.md.

## 1. Stage-by-stage map

| # | Stage | Owner | Inputs | Outputs | Shared interfaces | Failure behaviour | Cancellation | Privacy boundary | Status [V] | Missing dependencies |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Notebook discovery | A1 | USB route, `GET /documents/` | `FolderEntry[]`, metadata | `DeviceClient.listFolder` | route/response invalid → refuse, exit code | `AbortSignal`, single-use agent | names in memory only; counts printed | root listing implemented on `main`; nested listing **unverified** (B1) | B1 physical; production facade |
| 2 | Change detection | A1 | metadata listings, page exports | `ChangeEvent` | `pollChanges`, item 2 | missing metadata = check; 5 failures → stop | per poll | handles only | pure core on A1 branch, mock-tested | stable identity (item 1); B4; baseline rule (item 5) |
| 3 | Document export | A1 | allowlisted notebook | `NotebookPage[]`, snapshot | `exportPages` | PDF validation, hashed snapshot, staging rename | yes | private data root only; opaque paths | export pipeline implemented, **physically gated off**; storage Windows-only | B2 physical; private data root (SECURITY §4); **stroke/page data source unknown** (PDF export may only give rendered pages) |
| 4 | Recognition | A2 | `NotebookPage` (image and/or strokes) | `RecognitionResult` per page | recognition.ts, item 3 | per-page failure recorded; partial batches **(defect, item 5)** | yes | content is untrusted data | **interface + synthetic provider only**; no real recognizer | engine choice (local, no paid service, possibly Python helper = approval), feasibility on handwriting and maths |
| 5 | Context understanding | A2 | recognition results, earlier pages | question + context blocks, subject | `AnswerRequest` | low confidence → warnings | yes | untrusted fencing | implemented in isolation | real recognition quality |
| 6 | Activation authorization | A2 | batch, lock state, ledger | `ActivationEvent`s, lock changes | recognition.ts, store.ts, journal | fail closed (missing/corrupt lock = locked; no identity = no activation) | n/a (synchronous) | only AI Control inspected while locked | implemented in isolation; **1 high defect** | identity (A1), complete-batch rule, CAS store |
| 7 | Subject routing | A2 (+A3 `pickSolver`) | `AnswerRequest` | chosen solver or LLM path | `SubjectSolver.canHandle` | none ≥ 0.3 → general path | yes | — | both exist; duplicate routing to settle | single router decision (A2) |
| 8 | Scientific reasoning | A3 | `AnswerRequest` | `SolverResult` (+ local rich result) | answer.ts, items 9–12 | "not supported" rather than guessing | between operations | no LLM | tested in isolation | contract for findings/visuals/verification |
| 9 | Adaptive learning | A4 | request, solver output, memory | authorized sections, session ref, records | study.ts, items 13–17 | memory corrupt → error, not overwrite | yes | memory opt-in, off by default | tested in isolation (Batch 2 partial) | authorization contract; leak fixes |
| 10 | Answer composition | A2 | solver/study sections, LLM output | `AnswerDocument` | answer.ts, items 7–9, 22 | invalid model output → one repair, then failure | yes | no notebook names in titles | implemented in isolation | Ollama provider; roles |
| 11 | PDF generation | A2 | `AnswerDocument` | validated PDF bytes | — | > 4 MB → failed, 40-page cap | n/a | — | implemented, validated with A1's PDF validator in tests | visuals (item 10) |
| 12 | Private storage | A1 | records from A2/A4 | durable values | `PrivateStore`, item 18 | refuse on doubt | — | `%LOCALAPPDATA%` root, verified ACLs | **no production store**; snapshot store test roots only | production `PrivateStore` with atomic create + CAS |
| 13 | Authorized delivery | A1 (+A2 coordinator) | PDF, request key, title | uploaded document | `uploadPdf`, item 20 | `not-sent` retry ≤ 3; otherwise `delivery-unknown` | yes | new documents only, dedicated folder | coordinator on A2 branch; **no uploader; POST not permitted by design** | B3 physical upload feasibility; boundary change approval |
| 14 | Reconciliation | A1 + A2 | journal, tablet listing | `present/absent/unknown` | `reconcile`, item 19–20 | unknown → owner decision | yes | listing names in memory | consumer side on A2 branch; producer missing | B3; title token for matching |

## 2. Cross-cutting dependencies

- **Local LLM path:** Ollama provider (A1 transport through the network guard, `POST /api/chat` on loopback only) → `LlmProvider` → A2 chatbot / A4 hints. Not started; needs owner approval for a guard policy change. Deterministic A3 answers do **not** need it.
- **Lock authority:** PC-side lock/unlock CLI commands (A1 `cli/`) writing the A2 lock record through `PrivateStore`. Not built.
- **Orchestrator:** a `watch`/`answer-once` command (A1 `cli/` + `pipeline/`) calling stages 1→14 sequentially under the mutex. Not built.

## 3. Shortest safe path to the first physical end-to-end AI response

The goal is one `ANSWER` on a designated test notebook producing one response PDF on the tablet, with every safeguard intact. To shorten the path, the first answer should be a **deterministic arithmetic answer from A3** (no LLM needed), with the LLM path following.

| Step | Work | Who | Physical? | Gate |
|---|---|---|---|---|
| 1 | Contract PR C1 (identity, journal, CAS store, upload/reconcile types) + mocks | A1, reviewed by A2/A5 | no | owner approval |
| 2 | Fix A2 partial-baseline defect and epoch check; fix A3 hints-first leak; fix A4 latex/plot leak | A2, A3, A4 | no | regression tests |
| 3 | Integration branch `integration/i2`: A1 change detection + A2 + A3 (+ A4 for mode policy) wired through a synthetic end-to-end test on the mock device (and a mock that does **not** promise idempotent uploads) | A5 (wiring tests only), owners fix | no | synthetic E2E green on Linux |
| 4 | B1: nested listing experiment and promotion | A1 + owner | **yes** | B1 doc procedure |
| 5 | B2: private data root, export experiment, **find out what an export contains** (PDF only? strokes? page ids?) | A1 + owner | **yes** | determines whether recognition must work from rendered images |
| 6 | Recognition feasibility spike on **synthetic** handwriting renders (cloud) and then on one owner-written test page (local only): can a local engine reliably read `ANSWER` and a short arithmetic line? | A2 (cloud), A1 (local run) | partly | quantitative accept/reject criteria; any new dependency needs approval |
| 7 | B3: upload experiment (one new PDF into a test folder), confirm listing shows it, decide `idempotentUploads=false` + reconcile-by-title | A1 + owner | **yes** | boundary change approved |
| 8 | Production `PrivateStore` (Windows, private root, atomic create + CAS) and PC-side lock/unlock commands | A1 | no (Windows local) | store conformance suite |
| 9 | Orchestrator `answer-once` (single pass, no daemon) | A1 | no | synthetic E2E on Windows |
| 10 | B5: physical E2E on the designated test notebook: lock test, unlock, `ANSWER` under `2 + 3`, one PDF, re-run → no duplicate | A1 + owner | **yes** | acceptance checklist (INTEGRATION-PLAN §6) |

**Critical-path uncertainties (any one can block):** (a) whether the USB export provides strokes or only rendered PDFs; (b) whether a free local recognizer is accurate enough for the command word on real handwriting; (c) whether programmatic upload over the USB web interface works on firmware 3.30 [R]; (d) whether a listing can find a just-uploaded document for reconciliation. Steps 1–3 and the cloud half of step 6 can proceed now, in parallel, without the tablet.
