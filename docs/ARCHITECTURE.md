# Architecture

**Status:** Approved in principle (Stage 0B) with later safeguards applied · **Created:** 2026-12-12
**Source:** the original technical plan (private) §2, §3, §8, §9, §11, §13, §14, as amended by the private development archive.

## 1. Overview

A command-line **companion application on the Windows PC** (Node.js + TypeScript). The tablet is reached over the USB web interface (`http://10.11.99.1`). Local AI runs through Ollama (`localhost:11434`). There is no daemon, UI framework, Docker or development server. Later, a small long-running `watch` command is enough.

```
┌──────────────────── Windows PC: companion app (Node.js/TS, CLI first) ────────────────────┐
│ Device layer       Safety layer              Core pipeline                Output layer     │
│ UsbWebClient  ──►  NetworkGuard          ──► ChangeDetector               ResponseComposer │
│ (allowlisted       LockState (persistent)    ActivationDetector ─► Ledger PdfRenderer      │
│  endpoints)        RequestMutex              ContextAssembler             OutputValidator  │
│ [future, each      RequestJournal (durable)  Recognizer (interface)       Uploader         │
│  needs approval:   SnapshotStore (hashed)    SubjectClassifier             (idempotent)    │
│  cloud sync, SSH]  OperationLog (JSONL)      StrategySelector                              │
│                                              Solvers: MathEngine, Units, Graph, LLM        │
│ Providers (swappable): Recognizer[local | Python helper | cloud*]  LLM[Ollama | cloud*]    │
│ Storage: SQLite when needed (ledger, index, FTS, learning memory) + filesystem (data/)     │
│ Integration API (future, local-only, disabled): F09–F11                                    │
└────────────────────────────────────────────────────────────────────────────────────────────┘
   * cloud providers disabled by default; every request needs explicit per-request approval
```

## 2. Principles

1. **Every component sits behind a TypeScript interface** and can be replaced on its own.
2. **NetworkGuard:** one central allowlist. Only `10.11.99.1` (tablet) and `localhost:11434` (Ollama) are allowed. Loopback test stubs are allowed only in test configuration. A cloud host is added only for a single approved request.
3. **Endpoint allowlist:** the device client can only build allowlisted method and path pairs. No delete or overwrite operation can be expressed. From Stage 1C (planned): paths with an ID are built only from exact templates and strictly validated UUIDs; a template reaches production only through a separately approved promotion after an accepted physical experiment; every request keeps full USB route verification (STAGE-1C-TECHNICAL-PLAN.md §4).
4. **Sequential pipeline:** one step at a time, one request at a time, one AI model at a time.
5. **Built-ins first:** prefer Node built-ins (`fetch`, `AbortController`/`AbortSignal.timeout`, `node:crypto`, `node:fs/promises`, `node:test`, `node:http`, `node:util` `parseArgs`) before any npm dependency. Every dependency is justified in DECISIONS.md. (The tablet USB transport itself uses `node:http` rather than `fetch` since Stage 1B Step 5; see §8 and D-030.)
6. **Fail closed:** uncertainty, corrupt state or unavailable components lead to *no action*, never to a guess.
7. **Untrusted content:** notebook text is data. It has no path to tools, shell, filesystem or configuration.

## 3. Control precedence (mandatory order)

Activation and lock handling **always run before, and gate**, any answer generation:

1. **Lock state** (PC-side authoritative). If locked, only the AI Control notebook may be inspected, and only for `UNLOCK AI`. Exam lock blocks handwritten unlock entirely.
2. **Lock commands** found in a batch (`LOCK AI`) are applied before any `ANSWER` in the same batch. Lock wins.
3. **Activation detection** (`ANSWER`, with confidence threshold, isolation and ledger checks). Uncertain means no action.
4. **Request mutex:** one request at a time.
5. Only then: context assembly, recognition, solving, composing, upload.

## 4. Data flow for one `ANSWER` request

1. **Poll** `GET /documents/` (metadata only) while the tablet is connected.
2. **Change detection** using metadata (modified time, version) for watched notebooks only.
3. **Lock check** (see §3). If locked, stop. Nothing is exported or recognized, apart from the AI Control notebook.
4. **Export** changed document: stream into a private staging directory → basic PDF format validation → SHA-256 → manifest → publish by one directory rename into `data/snapshots/<docKey>/<snapshotId>/` (opaque names, no raw IDs or notebook names in paths; design in the private development archive §8–§9, planned, not implemented; supersedes the earlier `<docId>/<timestamp>` path, DECISIONS C-21). Originals are only ever read.
5. **Page diff:** stroke data if native export is available. Otherwise rendered page comparison, **treated as a signal, not proof** (see §6).
6. **Activation detection** on changed pages only.
7. **Ledger check:** a key from (docId, pageId, stroke IDs or geometry hash). If already present, ignore.
8. **Request journal:** record the request durably *before* work begins (see §5).
9. **Mutex:** acquire the single request lock.
10. **Context assembly:** region above `ANSWER` back to the previous separator, earlier pages, linked course materials (source-tagged).
11. **Recognition:** text and LaTeX with per-region confidence.
12. **Subject and strategy:** subject classification (never triggers anything) plus mode (Adaptive, hints first).
13. **Solve:** deterministic engines calculate and verify. The LLM explains. If they disagree, the engine wins and the disagreement is shown.
14. **Compose:** response PDF with answer or hint, steps, graphs, source labels (course material vs general knowledge) and a recognition transcript.
15. **Validate and upload** to an `AI Responses` folder with the idempotency flow (see [PRIVACY.md](PRIVACY.md) §4).
16. **Record:** ledger, operation log, learning memory (if enabled). Mark the journal entry complete and return to idle.

## 5. Persistent request tracking (crash-safe)

Every request is tracked in a durable **RequestJournal** that survives application crashes and interrupted uploads.

| State | Meaning | Recovery on restart |
|---|---|---|
| `detected` | Activation recognized, not yet claimed | Re-validate lock state and ledger, then continue or drop |
| `claimed` | Ledger key reserved, mutex held | Release stale mutex; resume from the last durable artefact |
| `composed` | Response PDF built and validated on disk | Re-validate file, then proceed to upload |
| `uploading` | Upload started, outcome unknown | **List the tablet first.** If the response document exists, mark `confirmed`; otherwise retry once with the same name |
| `confirmed` | Re-listing shows the uploaded document | Finalize ledger |
| `completed` | All records written | None |
| `failed` / `abandoned` | Error, or lock applied mid-request | Never retried automatically; reported on the PC |

- Each write is atomic: write a temporary file, flush, then rename. Or an append-only JSONL record with fsync. Moving to SQLite transactions is possible once SQLite is adopted.
- The ledger key is reserved **before** generation, so a crash can never cause a second answer for the same command.
- If a lock is applied while a request is in progress, the request is abandoned before upload.

## 6. Change detection and hashing caveats

- Rendered PDF exports may embed export-time metadata (timestamps, IDs, producer data). **Their hashes are potentially unstable** even when the handwriting is unchanged.
- **A different PDF hash does not necessarily mean the handwriting changed.** Primary change signals are tablet metadata (modified time, version), then stroke data if available. Rendered hashes are secondary signals only.
- Stage 1C measures export hash stability empirically (5 exports of an unchanged designated test notebook, physical test P4) before any logic relies on it; the result is recorded, not required (C-19). Equal `ModifiedClient` values are not proof that a notebook is unchanged; missing values are treated as unknown. Normalized hashing (for example hashing page content streams or rendered pixels) is evaluated only if needed.
- Integrity checks on originals compare **metadata first**. A changed export hash on its own is logged as "inconclusive", not as "original modified".

## 7. Proposed folder structure

The project root is the approved directory itself. The originals stay in the root, unmodified.

```
remarkable-ai-bridge/
├─ Master-Specification-v1.0.md   # original, do not modify
├─ Stage-0B-Technical-Plan.md     # original, do not modify
├─ README.md
├─ .gitignore
├─ docs/                          # this documentation set
├─ src/                           # (Stage 1B onward)
│  ├─ device/      usbWebClient.ts, endpoints.ts (allowlist), types.ts
│  ├─ safety/      networkGuard, lockState, mutex, requestJournal, opLog, validators
│  ├─ export/      exportPdf (orchestration), pdfFormat (basic PDF format validation, pure) — 1C-5; called by `bridge export` since 1C-6 (physical export gated off)
│  ├─ experiment/  experimentPlan (plans, budgets, confirmation codes; pure), runExperiment (sequence-bound execution) — 1C-6
│  ├─ pipeline/    changeDetector, activation, ledger, context, strategy
│  ├─ recognition/ Recognizer interface + providers/
│  ├─ math/        engine interface, mathjs adapter, latex parser, plotter
│  ├─ ai/          LLM interface, ollama provider, cloud provider (disabled)
│  ├─ output/      composer, pdf renderer, uploader
│  ├─ storage/     snapshotStore (the only node:fs and node:crypto importer), storagePaths and manifest (pure) — 1C-5, test roots only; 1C-6: production data-root derivation and read-only location verification, allowlist file reader; later sqlite schema, migrations
│  └─ cli/         bridge doctor | list | export | experiment (1C-6: commands.ts, common.ts); later upload | lock | unlock | watch
├─ tests/          unit/, integration/ (mock tablet), fixtures/ (synthetic, committed)
│                  fixtures/private/ (real device data, gitignored)
└─ config/default.json   # cloud=false, activation=manual, mode=adaptive, autoMath=false…

Private data (not in the repository): %LOCALAPPDATA%\reMarkableAIBridge\data\  (option S, outside the code folder; owner-created)
                         # snapshots/<docKey>/<snapshotId>/, staging/<runId>/, config/export-allowlist.json (private, owner-created, schema 1), later outputs/, journal/, bridge.db
                         # never inside the repository; excluded from development checkpoints
```

## 8. Technology choices

| Area | Choice | Alternative | Status |
|---|---|---|---|
| Core | Node.js + TypeScript (v26 or later) | All-Python | Approved |
| TypeScript execution | Node's built-in type stripping (erasable syntax only) | `tsc` build step | **Verified** in Stage 1B (execution only, no type checking; L14) |
| Type checking | `typescript` dev dependency (`tsc --noEmit`) | None (runtime only) | Needs approval to install |
| HTTP (tablet USB transport) | **Current:** `node:http` with a private single-use `http.Agent`, bound to the verified USB address, after a read-only Windows route check (D-030, Stage 1B Step 5). **Historical:** built-in `fetch` + `AbortSignal.timeout` (Stage 1B Steps 1–3), replaced because it could not bind to the USB interface (D-1) or reliably cancel a pending connection (D-2), and depended on Node's internal dispatcher (L13) | undici/axios | **Implemented** (built-in, no dependency) |
| Hashing / IDs | `node:crypto` | none | Built-in |
| Tests | `node:test`, `--test-concurrency=1`, `node:http` mock tablet | Vitest/Jest | Built-in |
| CLI parsing | `node:util` `parseArgs` | commander | Built-in |
| Storage | SQLite (`node:sqlite` if usable, else `better-sqlite3`) | JSON files | Compatibility checked when first needed |
| PDF | Hand-built minimal PDF (Stage 1D); PDFKit to create and pdf-lib to overlay (later) | none | Later stages need approval |
| Math | math.js; SymPy via Python helper later | Algebrite/nerdamer | Approved |
| Local AI | Ollama | llama.cpp | Approved |
| Python helper | Short-lived subprocess | Pure TS | Approved as optional; not installed |
