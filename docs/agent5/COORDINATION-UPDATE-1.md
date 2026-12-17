# Coordination update 1: Agent 1 status and conflicts with integration requirements

**Author:** Agent 5 · **Date:** 2026-12-15 · Follows I1 (`cbdf033`). Labels: [V] verified by Agent 5, [R] reported, [I] inference/recommendation.
**Scope reminder:** Agent 5 may refine contract proposals and write isolated regression tests on its own branch. It does **not** merge, modify `src/contracts/`, or change any other agent's files. Nothing here authorizes physical operations.

## 1. Workstream roster (updated)

| Agent | Ownership | Branch (verified remote head, 2026-12-15) |
|---|---|---|
| 1 | Physical device, Windows infrastructure, local storage, Ollama implementation, physical acceptance (exclusive) | `agent1/b1-b2-preparation` @ `84c5fc5` |
| 2 | Recognition, context, activation, AI, composition | `claude/hopeful-hypatia-airb3y` @ `1046a27` (P1c checkpoint 4; not re-reviewed) |
| 3 | Mathematics, physics, biology | `claude/gracious-franklin-mu1roc` @ `fd1e42a` (Batch 2 in progress; not re-reviewed) |
| 4 | Study and adaptive learning | `claude/cool-johnson-gv6yvt` @ `5f3840c` (Batch 2 C–E; not re-reviewed) |
| 5 | Integration and QA: contract proposals, isolated regression tests | `claude/laughing-carson-w2zon4` |
| 6 | Independent security auditing | `claude/gracious-ptolemy-diqzze` @ `63e8613` (tests under `tests/security/agent6/`) |
| 7 | Performance research and synthetic benchmarking | no remote branch seen yet |

**Division of labour with Agents 6 and 7 (to avoid duplication) [I]:** SECURITY-REVIEW.md findings S-01..S-18 are handed to **Agent 6** as input; Agent 5 does not continue security auditing and will not write security test suites. Agent 5's regression tests cover **contract and cross-agent behaviour** (lifecycle, idempotency, baseline completeness, authorization). Resource and performance items (S-13, snapshot churn below, model memory) go to **Agent 7**. The AGENT-EXPANSION-PLAN "reliability/adversarial" and "security auditor" proposals are superseded by Agents 6 and 7 as assigned.

## 2. Agent 1 status (updated)

**New since I1:** commit `84c5fc5` "B2 prep: production data root under LocalAppData (option S)" [V].
- Production data root moved from `<project>\data` to `<profile>\AppData\Local\reMarkableAIBridge\data`, with the profile folder taken from the process token (`os.userInfo().homedir`), never from environment variables or the cwd. The fixed storage query (report v2) cross-checks against the Windows known folder and refuses on mismatch (`local-app-data-mismatch`). Production storage **remains disabled**; nothing creates the folder [V, code and docs].
- Docs updated: SECURITY §4, ARCHITECTURE folder layout, B1-B2 procedure (B2 code step 1 marked done) [V].
- Reported: Windows full suite 775/775 *before* a strengthened overlap test (that file 48/48 separately); mutations 8/9 killed, 1 equivalent; a real read-only location check on the owner's PC gave verdict ok, data root missing [R]. **Note:** the full suite was not re-run after the final test change (per the commit message) [R].
- Linux re-run by Agent 5 (Node 24): **775 tests / 657 pass / 106 fail / 12 skip** [V]. The 5 additional failures are all new `storageRoot.test.ts` cases (Windows-only class); still exactly one non-storage Linux failure (`codeLocation.test.ts:148`) [V].
- No file overlap between Agent 1's branch and any other branch, including Agent 6's [V].

**Status summary:**

| Item | Status |
|---|---|
| Change-detection core | Tested in isolation (mock) |
| Code-location gate | Implemented, not wired (B2) |
| Production data-root derivation + verification | Implemented and tested on Windows [R]; storage still disabled |
| B1 nested listing | Procedure prepared; **not run**; needs owner authorization |
| B2 export | Code step 1 done; owner folder creation, E2 experiment **not run** |
| B3 upload, B4 device change detection, production `DeviceClient` | Not started |
| Production `PrivateStore` (lock state, ledger, journal, learning memory) | Not started |
| Ollama transport | Not started (needs approval: guard policy change) |
| Contract proposal A1-001 | Proposal only |

## 3. Conflicts between Agent 1's current plan and the proposed integration requirements

Ordered by impact. "Plan" means Agent 1's committed code, `ARCHITECTURE.md`, `B1-B2-DEVICE-BATCH.md` and A1-001. None of these requires Agent 1 to stop current work; they are decisions to take **before** the production store, B3 and the contract PR C1.

| # | Conflict | Evidence | Why it matters | Recommended resolution | Decider |
|---|---|---|---|---|---|
| K-1 | **Storage invariants vs revisioned store and CAS.** The storage boundary only creates files exclusively (`'wx'`), never opens for writing, truncates, replaces or deletes (except own staging). `PrivateStore.put` ("atomic replace"), `delete`, and proposed `compareAndSet` all need replace or delete | [V] `snapshotStore.ts` header and production-safety test (`open` flags only `wx`/`r`) | The lock state, ledger, journal and learning memory cannot be stored under today's invariants | Implement the store as **append-only revisions**: each write creates `rev-<n+1>` with `'wx'`; `EEXIST` = CAS conflict; the highest valid revision is current. This keeps the "create-only" invariant and gives cross-process CAS for free. Deletion remains a separate, explicit boundary decision (K-2) | A1 design, owner approval |
| K-2 | **"Nothing is ever deleted" vs deletable learning memory (F27) and retention** | [V] `snapshotStore.ts` header; F27 requires "viewable and deletable"; A4 deletion APIs | Learner data deletion (privacy requirement) is impossible in the current boundary; retention caps (20 snapshots, 1 GiB) refuse rather than rotate | A scoped, audited delete capability for the `learning-memory`/`study` namespaces only (tombstone revision + compaction), never for snapshots of notebooks | Owner, A1 |
| K-3 | **Three journal vocabularies.** `ARCHITECTURE.md` §5 (`detected, claimed, composed, uploading, confirmed, completed, failed/abandoned`), A1-001 (9 states), A2 implementation (12 states, tested) | [V] | Recovery logic cannot be shared if names and transitions differ | Adopt A2's tested states in `contracts/journal.ts`; A1 updates ARCHITECTURE §5 in the same PR | A1 + A2 |
| K-4 | **"Uploading → list; if absent, retry once" (ARCHITECTURE §5) vs conservative unknown outcomes** | [V] ARCHITECTURE §5; A2 holds `delivery-unknown` unless `reconcile` is definitive | A listing taken too soon (or a partially indexed upload) reads as "absent" and triggers a duplicate | Reconcile must return `unknown` unless the listing is known to be fresh and complete; B3 must measure upload-to-listing latency. No automatic retry from `unknown` before that is measured | A1 (B3 evidence), A2 |
| K-5 | **Request key includes the PDF hash** (A1-001 §6: `rq_` + hash(ledgerKey + composed PDF hash)) | [V] A1-001; A2 re-renders a corrupt stored PDF [R] | A re-rendered PDF yields a new key, so the same answer could be uploaded twice | Derive the request key from the ledger key only; carry the PDF hash separately for validation | A1 |
| K-6 | **Mock idempotency vs real tablet.** Mock `uploadPdf` returns `already-present` for a repeated key; A1-001 keeps `already-present` in `UploadResult` | [V] `tests/mocks/mockDevice.ts` | Tests pass against a guarantee the physical path does not have | Mock default `guarantees.idempotentUploads = false`; `already-present` only from a real reconcile | A1 |
| K-7 | **Device-side `resetBaseline` (A1-001 §3) vs engine-side epoch baseline (A2)** | [V] A1-001 §3; A2 engine; S-01 | If the device suppresses changes on unlock, A2 later sees only changed pages and builds its baseline from a partial batch: the exact retroactive-activation defect class | On unlock, A1 delivers a **full export** of each watched notebook (all pages) marked as a baseline batch with an expected page count; no device-side suppression. A2 establishes the baseline only when complete | A1 + A2 |
| K-8 | **Stable identity needs the private secret, which needs production storage** | [V] A1-001 §1 (per-install HMAC secret in the private root); storage disabled | Persistent ledger/lock/memory cannot be trusted across restarts until storage is enabled | Sequence explicitly: B2 owner folder creation → secret generation → identity. Until then, run only in single-session mode (no persistent ledger claimed) | Owner, A1 |
| K-9 | **Write methods are forbidden by a static test** (`POST/PUT/PATCH/DELETE` literals banned in production code) | [V] `productionSafety.test.ts` | Both upload (B3) and the Ollama transport (`POST /api/chat`) need a controlled boundary exception | Plan one approved exception per module (uploader, Ollama client), each with its own focused tests and mutations; Agent 6 audits | Owner, A1, A6 |
| K-10 | **Reconciliation and AI Responses folder depend on nested listing (B1 E1)** | [V] B1 doc: production allows only `GET /documents/` | If the nested-listing experiment fails, uploads cannot be confirmed in a folder | Make B1 E1 outcome a gate for the B3 design; fallback (top-level uploads) needs owner approval | Owner, A1 |
| K-11 | **Request budget assumptions.** B1/B2 budgets are per experiment; the answer pipeline adds poll + export + upload + reconcile listing per answer | [V] B1-B2 doc | Per-answer request counts and polling cadence (15 s minimum) are not yet budgeted | Define a per-answer request budget in the B5 acceptance plan | A1 |
| K-12 | **Snapshot retention vs polling.** Snapshot store keeps at most 20 snapshots per document and refuses beyond; change detection exports on change | [V] `snapshotStore.ts` header | Active writing could exhaust the cap and stop the pipeline (fail closed, but unusable) | Export only on metadata change and after a quiet period; define rotation policy (ties to K-2) | A1; Agent 7 measures |
| K-13 | **Ollama context window.** Agent 2's new local-model profile assumes `num_ctx = 4096` and asks Agent 1 to request it | [V] `b37fdb5` `docs/agent2/LOCAL-MODEL.md`, `src/ai/budget.ts` | Higher context raises RAM on an 8 GB machine; not in any contract; transport not approved | Put `contextTokens` in `LlmProvider.capabilities` (item 21), measured by Agent 7, set by A1 | A1, A2, A7 |
| K-14 | **Ownership docs lag the roster.** `AGENTS.md` (A1-owned) lists Agents 1–4 only; no paths for `docs/agentN/`, `tests/security/agent6/`, Agent 7, or `src/subjects/shared/` | [V] | Boundary tests and reviews rely on the table | A1 updates AGENTS.md with owner approval (no urgency for current work) | A1, owner |
| K-15 | **Code-location gate and Windows-only storage mean every store/identity conformance test runs only on the owner's PC** | [V] | Cloud agents cannot verify the production store | Agent 5 provides a store conformance suite runnable against the memory mock in the cloud and against the production store locally by A1 | A5 (tests), A1 (local run) |

**Not a conflict [V]:** A1's change-detection "unknown metadata = check" and "uncomparable pages = changed" rules agree with the fail-closed requirements; the LocalAppData data root agrees with SECURITY §4; `firstSeenSnapshot` (A1-001 §4) agrees with contract item 4.

## 4. What Agent 5 will do next (within the current authorization)

1. Refine SHARED-CONTRACT-PROPOSAL.md with K-1 (append-only revision CAS), K-5 (request key from ledger key), K-6, K-7 (full-export baseline batch) and K-13.
2. Write isolated, mock-only regression and contract-conformance tests on the Agent 5 branch only (`tests/agent5/`), for: store CAS semantics, journal transitions, unknown-outcome reconciliation, complete-batch baseline, and hint authorization across fields. They will **not** modify mocks or contracts; where a mock lacks a capability, the test is written against a local test double and documented.
3. Not touch Agent 1's branch, mocks, Windows infrastructure, storage or Ollama work.
