# I2: Ordering prerequisites (K-8..K-10) and per-answer budget (K-11)

**Author:** Agent 5 · **Date:** 2026-12-15 · Proposal. Nothing here authorizes a network operation, a gate change or physical work; Agent 1 owns implementation and physical verification. Existing Agent 1 request limits stay in force until the owner approves changes.

## 1. Prerequisite chains

Notation: ▶ = must be complete before. [P] = needs a physical result. [A] = needs owner approval.

| Capability | Prerequisites (in order) |
|---|---|
| **Private secret storage** (per-install HMAC key) | code-location gate wired (A1, done on branch, not merged) ▶ owner creates the data root [A] ▶ storage-location verification `ok` on that root ([R] verdict ok on owner PC) ▶ **production storage enabled** [A] ▶ secret file created once with exclusive create, never logged, never exported |
| **Real storage activation** (VersionedStore) | K-1 spec approved [A] ▶ publish primitive proven on Windows (no-replace, flush, crash tests) ▶ store conformance suite passes on Windows ▶ enablement switch [A] |
| **Stable notebook identity** | B1 shows the listing exposes a stable per-notebook id [P] ▶ private secret ▶ `NotebookKey = keyed hash(id)` ▶ contract C1 [A] |
| **Stable page identity** | B2 shows what an export contains (page ids? stroke data? rendered pages only?) [P] ▶ `pageKeySource` chosen (`device` if page ids exist, else `content` with its limits) ▶ contract C1 |
| **Approved device upload** | B1 nested listing (to list the AI Responses folder) [P] ▶ upload endpoint experiment B3 under the existing experiment framework [P][A] ▶ boundary exception for one write method in one module, with focused tests and mutations (A1) and an independent audit (A6) [A] ▶ non-idempotent mock modes in `tests/mocks/` |
| **Physical upload reconciliation** | approved upload ▶ B3 measures upload-to-listing latency and listing completeness [P] ▶ owner approves what counts as "present" and "verified absent" [A] ▶ only then may `verifiedAbsenceEstablished` become true (still `needs-owner`, no automatic retry) |
| **Loopback-only Ollama** | owner approval of a guard policy for `127.0.0.1:11434`, one method and path, no redirects, size and time caps [A] ▶ boundary exception for one module ▶ Agent 7 resource measurements ▶ `capabilities` configured by A1 ▶ A2 conformance kit run locally |

**Independent of all physical results (can proceed in the cloud now):** contract text and validators, mock extensions, reference/conformance tests, A2/A3/A4 defect fixes, synthetic end-to-end on the mock.

**First physical milestone (deterministic arithmetic answer) needs:** secret storage, real storage, notebook identity, page identity or a documented page-cell fallback, approved upload, B3 reconciliation semantics, recognition feasibility. It does **not** need Ollama.

## 2. Proposed per-answer operation budget

Two kinds of budget: **physical requests** (tablet over USB; counted by Agent 1's command context) and **internal operations** (CPU, memory, storage, model). Numbers are proposals for review; physical numbers apply only after the corresponding endpoint is approved.

### 2.1 Physical requests per answered `ANSWER` (steady state, one watched notebook)

| Phase | Requests | Notes |
|---|---|---|
| Discovery / change detection | 1 per poll (`GET /documents/`, plus 1 per watched folder once nested listing is approved) | poll interval ≥ 15 s (A1 floor); not counted per answer |
| Export | 1 + d (download sequence as fixed by B2; d = folder depth) | only when metadata changed and quiet period passed |
| Upload | 1 | never repeated automatically after an unknown outcome |
| Reconciliation | ≤ 2 listings (immediate, then after a delay measured in B3) | stop after 2; remaining unknown → `needs-owner` |
| **Total per answer** | **≤ 4 + d + (watched folders)** | hard ceiling enforced per command context; exceeding = stop and report |

### 2.2 Internal operations per answer

| Phase | Bound (proposal) | Owner | To confirm |
|---|---|---|---|
| Export storage | ≤ 1 snapshot; size ≤ existing caps | A1 | A7 synthetic, A1 physical |
| Recognition | pages in changed set only; ≤ N pages per batch (proposal 10); per-page time cap | A2 | A8 (accuracy/time), A7 |
| Context assembly | ≤ 64 question blocks, ≤ 200 context blocks | A2 | — |
| Deterministic solving | A3 budget 200 k operations, depth/size caps | A3 | A7 |
| Study policy | A4 limits (sessions, retention) | A4 | — |
| AI inference | ≤ 1 generation + ≤ 1 repair; configurable context and output tokens; wall-clock cap | A2 / A1 config | A7 |
| PDF composition | ≤ 40 pages, ≤ 4 MB, ≤ 4 series × 2 000 points | A2 | A7 |
| Store writes | ≤ ~10 CAS writes per answer (ledger, journal transitions, response bytes) | A1 / A2 | A7 |

### 2.3 Enforcement
One `AnswerBudget` object created at reservation and passed down (counts, deadlines, abort). Exceeding any bound → the request ends in `failed` (before delivery) or `delivery-unknown`/`needs-owner` (after a transport call), never a silent retry.
