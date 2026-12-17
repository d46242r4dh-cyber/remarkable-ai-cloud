# I1-A: Repository and architecture audit

**Author:** Agent 5 (integration and QA) · **Batch:** I1 (read-only review) · **Date:** 2026-12-15
**Baseline audited:** `main` = `ed69d20b5e7b30c51cff6b55499d39675a03b780` (verified: local `main`, `origin/main` and remote `HEAD` all resolve to this commit).

Evidence labels used in every Agent 5 report:
- **[V]** independently verified by Agent 5 (code read, command run or test executed in the cloud container);
- **[R]** reported by another agent or by the documentation, not independently verified;
- **[I]** Agent 5 inference or recommendation.

## 1. Documents reviewed

`README.md`, `docs/SPECIFICATION.md`, `docs/FEATURES.md`, `docs/ARCHITECTURE.md`, `docs/PREFERENCES.md`, `docs/AGENTS.md`, `docs/SECURITY.md`, `docs/ROADMAP.md` [V]. There is no `docs/PRIVACY.md` although `ARCHITECTURE.md` §4 step 15 links to it [V]: a dangling reference (documentation owner: Agent 1). The private archive files named in the README (`DECISIONS.md`, `TESTING.md`, `LIMITATIONS.md`, ...) are intentionally absent [V].

## 2. Current architecture (as built on `main`)

`main` contains only the **Stage 1 device foundation**, the **shared contracts** and the **mocks** [V]:

| Layer | Modules on `main` | State |
|---|---|---|
| Device | `src/device/` (USB web client over `node:http`, endpoint allowlist, USB route verification, Windows route/storage queries, listing, private listing, selection, export authorization, download grant) | Implemented; production allows **only `GET /documents/`** [V] |
| Safety | `src/safety/networkGuard.ts` (single policy gate; physical experiments gated off) | Implemented [V] |
| Storage | `src/storage/` (snapshot store, path derivation, manifest) | Implemented for **test roots only**; refuses every non-Windows platform (`snapshotStore.ts:215`) [V] |
| Export / experiment | `src/export/`, `src/experiment/` | Implemented, physical use gated off [V] |
| CLI | `src/cli/` (`doctor`, `list`, `export`, `experiment`) | Implemented [V] |
| Contracts | `src/contracts/` (device, recognition, answer, llm, store, study) | Types + 3 validators [V] |
| Mocks | `tests/mocks/` (mock tablet, memory store, LLM stub) | Implemented [V] |

**Not present on `main` or any branch** [V] (searched all five trees):
- a production `PrivateStore` (only the in-memory mock);
- a production `DeviceClient` facade (the mock is the only implementation);
- a production `LlmProvider` (no Ollama transport; the network guard does not permit `localhost:11434`);
- any upload path: the production-safety test forbids `POST`/`PUT` literals in production code, so upload is a deliberate future boundary change;
- an orchestrator / `watch` command that runs the pipeline end to end.

## 3. Architecture map (target, with ownership)

```
 TABLET (USB 10.11.99.1)                                    PC companion (Node.js, CLI first)
 ───────────────────────                                    ─────────────────────────────────
  GET /documents/ ──► [A1] UsbWebClient ─► NetworkGuard ─► Listing ─► ChangeDetection(core on A1 branch)
                                                                     │ ChangeEvent (contracts/device)
  download (gated) ─► [A1] Export ─► SnapshotStore (private root)    ▼
                                                    [A1] DeviceClient facade ── NotebookPage[] ──┐
                                                                                                 ▼
                         [A2] Recognition (provider interface; synthetic provider only) ─ RecognitionResult
                                                                                                 ▼
             [A2] Activation engine: LockState ▸ lock commands ▸ ANSWER detection ▸ Ledger ▸ Mutex
                     (persists through PrivateStore; PC-side lock authoritative)                 ▼
                         [A2] Context assembly + subject classification ─────────── AnswerRequest
                                                   ┌──────────────────────────┬──────────────┘
                                                   ▼                          ▼
                    [A3] SubjectSolver (math / physics / biology)   [A4] Study service (modes,
                         deterministic engines, units, graphs,           tutor sessions, memory,
                         error findings, curated biology                 flashcards, exams, curriculum)
                                                   └───────────┬──────────────┘
                                                               ▼
                         [A2] Answer flow + chatbot (LlmProvider) ─► AnswerDocument ─► PDF renderer
                                                               ▼
                         [A2] Response lifecycle / delivery coordinator (journal states)
                                                               ▼
                         [A1] Uploader (not built; POST not yet permitted) ─► tablet "AI Responses"
                                                               ▼
                         [A1+A2] Reconciliation (re-list, confirm, finalize ledger)
 Providers: LlmProvider [A2 contract, A1 transport to Ollama — not built]; cloud disabled.
 Persistence: PrivateStore [A1 — production not built; memory mock only].
```

## 4. Module ownership (from `AGENTS.md` §2) and observed compliance

| Owner | Paths | Branch changes outside owned paths [V] |
|---|---|---|
| A1 | device, safety, storage, export, experiment, cli, output/upload, pipeline, contracts, tests/mocks, scripts, package.json, SECURITY.md, AGENTS.md | None (adds `docs/B1-B2-DEVICE-BATCH.md`, `docs/CONTRACT-PROPOSAL-A1-001.md` at the docs root) |
| A2 | recognition, context, activation, ai, output/compose | `docs/ROADMAP.md` (own section, allowed), `docs/agent2/` |
| A3 | subjects/math, subjects/physics, subjects/biology | Adds `src/subjects/math/shared/` used by physics and biology (ownership smell, see BRANCH-REVIEW) |
| A4 | study | None |
| A5 | `docs/agent5/` (this batch) | — |

No agent branch modifies `src/contracts/` [V] (`git diff --name-only` on all four branches).

## 5. Shared interfaces on `main` (summary; full analysis in SHARED-CONTRACT-PROPOSAL.md)

| Contract | Key gaps found [V] |
|---|---|
| `device.ts` | `NotebookHandle` is documented as **run-local** (breaks ledger and lock state across restarts); no page identity beyond `pageIndex`; no baseline reset; `UploadResult` has no document reference; the mock's "already-present" idempotency has **no physical equivalent yet** |
| `recognition.ts` | No alternatives / uncertainty beyond one confidence; `ActivationEvent` has no first-seen snapshot (retroactive activation) |
| `answer.ts` | `AnswerSection.source` conflates provenance with curriculum source; no section role; plots only as point series; no error findings; no solution authorization |
| `store.ts` | No compare-and-swap / revision; no `journal` namespace; no per-value size limit |
| `llm.ts` | No capability description (context size, JSON mode), no structured-output validation hook |
| `study.ts` | No study-mode/session types; exam has no separate protected answer key |

## 6. Implemented vs mock-only vs unimplemented (all branches; details in FEATURE-COMPLETION-MATRIX.md)

- **Implemented and tested on `main`:** read-only USB listing, safety gates, test-root storage, export pipeline behind gates [V].
- **Implemented in isolation on agent branches (mock or synthetic only):** change-detection core (A1), activation/lock/ledger/delivery/PDF/chatbot flows (A2), deterministic math, physics and curated biology (A3), study modes, tutoring sessions, learning memory, flashcards, exams, curriculum (A4) [V, see BRANCH-REVIEW].
- **Mock-only:** handwriting recognition (synthetic provider only), tablet I/O for cloud agents, LLM (stub) [V].
- **Unimplemented:** upload, production store, Ollama transport, orchestrator, search (F06), templates (F07), wireless (F08), integrations (F09–F11), native inline answers (F15 final), live recalculation (F16 final) [V].

## 7. Physical verification requirements

From `SPECIFICATION.md` §7 [R, owner-reported]: USB connectivity, `GET /documents/` and manual download/import are verified manually. **Not verified:** programmatic upload, reliable automated export, native handwriting extraction (stroke data), real-time detection, native inline insertion, wireless. Firmware reported as 3.30.0.117 [R]. Every one of those unverified capabilities lies on the critical path to the first physical AI response (see INTEGRATION-DEPENDENCY-MAP.md §3).

## 8. Security boundaries (verified as present on `main`)

Network guard with frozen policies and a WeakSet of genuine policies; endpoint allowlist that cannot express write methods; USB route verification before every request; physical gates closed (`PHYSICAL_EXPERIMENTS_ENABLED = false`); single filesystem/crypto importer (`storage/snapshotStore.ts`); boundary tests forbidding network/fs/process built-ins, `fetch`, dynamic import and device-internal imports in agent areas; privacy scan [V]. Activation boundaries are built on the A2 branch only.

## 9. Integration dependencies (headline)

1. Stable identities (notebook, page) before any persistent ledger can be trusted across restarts.
2. A production `PrivateStore` with atomic create **and** compare-and-swap before lock state, ledger and journal can be durable.
3. Physical B1 (listing), B2 (export), B3 (upload) before any physical end-to-end run.
4. A real recognizer (none exists) before `ANSWER` can be detected on real handwriting; this is the largest technical uncertainty.
5. An Ollama transport through the network guard before any non-deterministic answer can be produced locally.
