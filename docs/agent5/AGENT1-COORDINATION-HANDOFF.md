# Agent 1 coordination handoff (for ChatGPT and the owner)

**From:** Agent 5 · **Date:** 2026-12-15 · **Nature:** recommendations to be relayed and scheduled by ChatGPT and the owner. **Not instructions to Agent 1**, not authorization for physical work, gate changes, network operations, contract changes or merges. Nothing here should interrupt Agent 1's currently authorized B2 preparation.

## 1. Agent 1 state as seen from the cloud (verified on GitHub)
- Branch `agent1/b1-b2-preparation` @ `eb15e33` "B2 prep: production data gate (code location before storage)", on top of `84c5fc5` (LocalAppData data root). Production storage still disabled. Not re-reviewed in detail in I2.
- Cloud Linux run of `84c5fc5`: 775 / 657 / 106 / 12; all non-pass results are the known Windows-only class plus `codeLocation.test.ts:148` [V]. Windows results are reported by Agent 1 only [R].

## 2. Items that affect Agent 1's upcoming design work (no change to current work requested)

| # | Topic | Recommendation | When it matters | Reference |
|---|---|---|---|---|
| H-1 | Versioned store (K-1) | Publish revisions by an **atomic no-replace** primitive from a flushed temp; header with key, revision, length, SHA-256 and previous-revision digest; corrupt top revision = fail closed, no fallback; tombstone deletion removing older revisions. Prove the primitive on Windows (rename onto an existing file replaces it, per Agent 1's own hazard test) | before production `PrivateStore` | I2-CONTRACT-SPEC §1; `tests/agent5/versionedStore.test.ts` |
| H-2 | Power-loss rollback | Document that a published revision can disappear after power loss; keep the lock record fail-closed under rollback and rely on reconciliation before upload | same | I2-CONTRACT-SPEC §1.3 |
| H-3 | Data categories (K-2) | Treat C4 operational records as non-deletable by "delete learning data"; add a scoped, confirmed delete capability only for C5–C7 | storage design | DATA-CLASSIFICATION-RETENTION |
| H-4 | Snapshots (K-12) | Keep the 20/1 GiB caps; add quiet-period export, hash dedupe and explicit user cleanup/archival commands; never auto-delete | B2/B4 | same §3 |
| H-5 | Mock tablet (K-6) | Add non-idempotent default, `lost-confirmation`, `ambiguous-not-stored`, listing delay and `not-sent` tagging to `tests/mocks/mockDevice.ts` in a contract-cycle PR | before cloud agents rely on delivery tests | D-10; `tests/agent5/models/lifecycle.ts` (reference semantics) |
| H-6 | Lifecycle (K-3/K-4) | Align ARCHITECTURE §5 with the unified state machine; remove "retry once if absent" | next doc pass | I2-CONTRACT-SPEC §2 |
| H-7 | Request key (K-5) | Derive from the ledger key only (A1-001 §6 currently includes the PDF hash) | contract C1 | I2-CONTRACT-SPEC §3 |
| H-8 | Unlock baseline (K-7) | Prefer a full export of watched notebooks on unlock with `expectedPages`, instead of device-side change suppression (`resetBaseline`) | contract C1/C2 | I2-CONTRACT-SPEC §4 |
| H-9 | B1/B2 evidence to capture | Whether the listing exposes a stable id; whether exports carry page ids or strokes; export hash stability (already planned as P4) | B1/B2 runs | PREREQUISITES §1 |
| H-10 | B3 evidence to capture (when authorized) | Upload-to-listing latency, listing completeness, behaviour on repeated upload, title handling | B3 | PREREQUISITES §1 |
| H-11 | Ollama (K-13) | Context window configured from Agent 7 measurements; no fixed 4 096 mandate | when Ollama work is approved | I2-CONTRACT-SPEC §5 |
| H-12 | Test hygiene | Platform-tag the Windows-only tests with reasons; fix the closed-port race and the Linux-only `codeLocation` assertion; keep the mandatory Windows run | any time convenient | D-12..D-14 |
| H-13 | Ownership docs | Consider the proposed matrix (K-14) when AGENTS.md is next updated | owner's choice | OWNERSHIP-MATRIX-PROPOSAL |
| H-14 | B1 doc budget | Agent 6 reports the B1 procedure budgets `doctor` at 0 requests while it sends 1 (S6-B05) | before B1 | Agent 6 register |

## 3. Questions for the owner that block Agent 1-related contracts
1. Approve the K-1 publish primitive choice criteria (no-replace + flush + commit evidence) and the 64 KiB / 4 MiB record bounds?
2. Approve that "delete all learning data" excludes C4 operational records?
3. Approve the per-answer physical budget ceiling (≤ 4 + d + watched folders) as a planning target for B3–B5?

## 4. I3 update (2026-12-15) — section G

This section is for the owner and ChatGPT to relay **at their discretion**. It does not direct Agent 1. Agent 1's authorized B1/B2 work should not be interrupted for it. Agent 1 head checked: `eb15e33`, unchanged during I3. Its B2 production data gate keeps production storage disabled, which is consistent with everything below.

| ID | Topic | Recommendation | When | Reference |
|---|---|---|---|---|
| H-15 | Storage (Decision 1) | Implement P2: complete content before publication, a non-replacing atomic publish (do **not** rely on Windows rename), explicit expected revision, CAS, checksum, previous-version link, bounded reads, and fail closed on a damaged latest version. Limits are 64 KiB per record and 4 MiB per response PDF; exceeding a limit gives a visible `LIMIT` failure and is never truncated. | after B2, on approval | I3-CONTRACT-PACKAGES P2 |
| H-16 | Response identity | `responseId` comes from the ledger key only, and the upload request key equals `responseId` (supersedes A1-001 §6 PDF-hash input) | contract P3 | P3 |
| H-17 | Physical request accounting (Decision 5) | Count every physical request, diagnostics included, separately for discovery, traversal, export, upload and reconciliation. Over budget means stop and report. Ceilings are planning targets, not authorization. | B1 onward | PREREQUISITES-AND-BUDGETS §2 |
| H-18 | Upload reconciliation | Never auto-retry an unknown outcome. A listing that does not show the document is not evidence of absence. Owner decides. Agent 2's `settleUnknown()` currently re-uploads on "absent" (D-20); the transport's error classification (`not-sent` only when no byte left the PC) is Agent 1's. | B3 design | I2-CONTRACT-SPEC §2 |
| H-19 | Non-idempotent mock transport | `tests/mocks/mockDevice.ts` still deduplicates by `requestKey` (D-10). The Agent 5 adapters define a synthetic non-idempotent tablet that can serve as a reference for the modes ok / not-sent / lost-confirmation / ambiguous-not-stored and delayed listing. The mock store should also reject path-like keys and oversize values (D-21). | next mock update | `tests/agent5/compat/a2.compat.test.ts`, `store.compat.test.ts` |
| H-20 | Identity prerequisites | B1/B2 evidence needed for P3: is the document id stable across exports, renames and copies? Does the export provide page ids? Is `expectedPages` available? | B1/B2 (already planned) | P3 |
| H-21 | Retention (Decision 3) | 30-day default for eligible response content as a configurable policy, **not** automatic deletion. Never auto-delete notebooks, unresolved delivery evidence, active responses, duplicate-suppression records, or current lock and authorization state. Keep the 20-snapshot limit. | with P2 | P6 annex |
| H-22 | Ollama configuration (Decision 7) | No fixed context size. Configure `num_ctx` and the output reserve from Agent 7's measurements on the target laptop. Agent 7 estimates qwen2.5:1.5b at `num_ctx` 4096 ≈ 1.3–1.7 GB VRAM, unmeasured. Expose `capabilities` to Agent 2. | when Ollama work is approved | P7 |
| H-23 | Windows verification | Run the 13 storage scenarios and the 6 Windows-only test files on Windows. Platform-tag Linux-skipped tests (D-12). `productionGate.test.ts` and `codeLocation.test.ts` fail on Linux at `eb15e33` because they expect Windows paths. | before CP5 | I3-INTEGRATION-BRANCH-PROPOSAL §5, §8 |
| H-24 | Unidentified LOCK AI recovery (Decision 6) | The PC must report an unidentified lock without showing page text, and support an owner-confirmed recovery: new epoch, then a complete baseline, then answers. Never override PC or exam locks. | with P4 | P4 |

## 5. I4 update (2026-12-15) — Part H, for submission through ChatGPT

**Nature of this section:** for the owner and ChatGPT to relay **at their discretion**. It does not direct Agent 1 and must not interrupt its B1/B2 assignment.

**Agent 1 status at `7761b9c`:**
- B1 complete (4 of 4 requests); B2 not authorized.
- Export recovery fixes are in place.
- The `doctor` request count has been corrected, which closes H-14 / S6-B05 in the documentation.
- Snapshot publication is "a single directory rename"; power-loss durability is not claimed.

| ID | Topic | Recommendation | Reference |
|---|---|---|---|
| H-25 | P3 identity requirements | B2 evidence the contract needs: (1) does the listing expose a document id that survives export, rename, restart and firmware updates? (2) does a duplicated or copied notebook get a **new** id? (3) does the export carry stable page ids, and the page count (`expectedPages`)? Until (1)–(3) are proven, identity counts as weak and ANSWER fails closed (D3). One adapter case is pending only because the export carries no page count. | I4-CONTRACT-FINAL P3; `a2.compat` #4c |
| H-26 | P2 storage requirements | Atomic, non-overwriting publication. Expected-revision CAS with exactly one winner between concurrent writers. Immutable versions with checksum and previous-version link. A damaged latest version fails closed, with an explicit repair procedure. Limits 64 KiB per record and 4 MiB per response PDF, refused visibly and never truncated. 20 snapshots per notebook. **No automatic deletion.** | P2; I4-RETENTION |
| H-27 | Windows atomic publication | The snapshot store's directory rename should be **proven** non-replacing on Windows (a rename onto an existing directory must fail, not merge or replace). The versioned record store must not rely on a file rename. The 13 storage scenarios are the acceptance set. | P2; `tests/agent5/versionedStore.test.ts` |
| H-28 | Mock transport duplicates | `tests/mocks/mockDevice.ts` still answers `already-present` for a repeated `requestKey` (D-10; `a2.compat` #28 todo). A duplicate-capable default with ambiguous outcomes and delayed listing is needed so delivery tests can fail. Reference: the synthetic tablet in `tests/agent5/compat/a2.compat.test.ts` and `tests/agent5/models/lifecycle.ts`. | D-10 |
| H-29 | Unknown delivery outcomes | The transport classifies `not-sent` only when no byte left the PC. Everything else is unknown. A listing that does not show the document is not proof of absence. B3 evidence should measure listing delay and repeated-upload behaviour. | D-20; P2 journal |
| H-30 | Storage validation | Mock store: key pattern `^[A-Za-z0-9_.-]{1,128}$` and size limits (D-21; `store.compat` 40, 41 todo). | D-21 |
| H-31 | Operational retention | 90-day target for eligible operational records, cleanup only at the owner's request, longer while referenced by an open incident. Lock state, ledger identities, unresolved delivery evidence and notebooks are never cleaned automatically. | I4-RETENTION |
| H-32 | Physical acceptance prerequisites | Before any answering run: Agent 6 gate G-A1 (D-01, D-03, D-04, D-22 fixed); P2 store passes the Windows scenarios; P3 identity evidence; B3 upload evidence; budgets with every request counted; Ollama **not** needed for the first deterministic arithmetic answer. | readiness-gates.json (physical) |

## 6. I5 update (2026-12-15), Part F: Windows storage and device handoff (supersedes H-25..H-32 where they differ)

**Nature of this section:** advisory only. It is for the owner and ChatGPT to relay at their discretion, and is assigned only through the local coordination conversation. It does not direct Agent 1 and **must not interrupt B2 preparation**. Budgets, memory thresholds, privacy rules and gates are unchanged.

**Agent 1 status at `be2bd55` (read-only):**
- The B2 E2 procedure is prepared.
- Storage activation is prepared but **disabled** (`productionGate`).
- `src/device/usbWebClient.ts`, `networkGuard` and `snapshotStore` are present.

The items below follow the proposed owner decisions OD-1..OD-6 (I5-OWNER-DECISIONS) and the exact P3/P2 proposals (I5-CONTRACT-P3-P2). Both are still pending owner confirmation.

| ID | Topic | Updated recommendation | Reference |
|---|---|---|---|
| H-25 | Stable notebook and page identity | Unchanged evidence questions: is the document id stable across export, rename, restart and firmware? Does a copy get a new id? Are there stable page ids? Is `expectedPages` available? **New:** the handle is `nb_` + HMAC-SHA-256(document id, per-installation secret), as A1 proposed in A-001 #1. The secret is security-critical (class C4). `pageKeySource: 'content'` is accepted as a suppression signal only, never as identity (OD-3). | P3.2, P3.3 |
| H-26 | Windows-safe keys | Store keys match `^[a-z0-9][a-z0-9_-]{0,127}$`. Reserved device names (`con`, `prn`, `aux`, `nul`, `com0-9`, `lpt0-9`) are refused. The store re-validates every key and checks `isStrictlyInside` (A6 S6-C05, C03). This **replaces** the H-30 pattern `^[A-Za-z0-9_.-]{1,128}$`, which admits `..`, case variants and trailing dots. | P2.2; `tests/agent5/versionedStore.test.ts` I5 keys |
| H-27 | Transactional publication, no overwrite | Publication creates revision `n+1` with **exclusive create** (fails if it exists), after the content and directory are flushed. Rename is never the publication step (A6 SA-01). The snapshot store's directory rename still needs proof that it refuses an existing target. | P2.3 |
| H-28 | Concurrent updates | Expected-revision CAS with exactly one winner, proven with **two processes** on Windows. `claimDelivery` (single delivery owner, D-26) relies on it. | P2 F1, F4; `a2polling` [D-26] |
| H-29 | Corrupt state | A damaged latest revision gives `CORRUPT`, with no fallback. Fail closed per class: lock → locked, ledger → suppress, delivery → needs-owner, learning → disabled (SA-03). Bit-flip and torn-write injection are part of the Windows acceptance set. | P2.5 S2 |
| H-30 | Lock persistence and rollback | Flush the file and its directory before reporting a lock as written. The epoch high-water mark lives in a second record (the ledger), so an older lock revision exposed after power loss reads as locked (SA-04). Physical test P-ST-4: 20 random kill points, and the lock never reads unlocked. | OD-2 item 6; P2.5 S3 |
| H-31 | Revision retention and learning-data deletion | C1–C4 keep the current revision plus 3. C5–C7 (learning, conversation, study) keep 1, with `purgeOlder` in the same operation as the rewrite or deletion (S6-G10). Delete-all leaves C4 byte-identical (A6 case 9). There is no forensic-erasure claim. Backups outside the store are named in the deletion confirmation. Revision cleanup removes revisions inside the store; backups and forensic erasure are outside it. | OD-2 items 5 and 7 |
| H-32 | Duplicate-prone tablet and unknown upload outcomes | Treat the tablet as **non-idempotent** until proven otherwise (`UploadGuarantees.idempotentUploads = false`). The transport reports `not-sent` only when no byte left the PC; everything else is `unknown`. The result echoes `requestKey` (and `contentSha256` where possible), and a mismatch gives unknown (D-27). A cancelled call follows OD-1. The mock transport should default to duplicate-capable behaviour (D-10). B3 measures listing delay and repeated-upload behaviour. | OD-1; P2 F3; D-10, D-20, D-27 |
| H-33 | Physical prerequisites (replaces the old H-32 list) | Before any answering run: Agent 6 gate G-A1 (D-01, D-03, D-04, D-22 fixed; **plus D-26 and D-27**); the P2 store passes the Windows set (H-26..H-31); P3 evidence (H-25); B3 upload evidence (H-32); budgets with every request counted. Ollama is not needed for the first deterministic arithmetic answer. **No physical tablet contact is requested by Agent 5.** | readiness-gates.json |

## 7. I6 update (2026-12-15), Part L: Windows and physical handoff (supersedes §6 where they differ)

**Nature of this section.**

- Advisory only, for the owner and ChatGPT to relay at their discretion.
- It does not direct Agent 1 and **must not interrupt B2/E2 work**.
- It authorizes no physical experiment. **No physical experiment is authorized for Agent 5.**
- Physical request budgets, privacy rules and gates are unchanged.

### 7.1 Owner laptop testing threshold (owner rule, quoted for every physical or Windows run)

- Start only with at least **300 MB** available RAM.
- Stop immediately below **300 MB**.
- Stop immediately on instability.
- Sequential testing only.
- No automatic retries.

How this relates to Agent 7's thresholds (corrected at cutoff U, Agent 7 finding I-6):

- Agent 7 retired its general thresholds (start ≥ 1,000 MB, stop < 500 MB) at P7.3
  (`docs/agent7/P73-REFRESH-AND-POLICY.md` §3) in favour of the owner's policy above. Agent 7's
  resource governor admits a stage only with **300 MB plus the stage's declared peak** available
  (model 900 MB, so 1,200 MB) and stops it below 300 MB.
- Agent 1's `docs/E2-PROCEDURE.md` (at `507b6ed`) still starts at ≥ 1,000 MB with settled paging
  and stops below 500 MB. It is stricter, so it applies to its sessions until Agent 1 changes it.
- The 300 MB rule is the floor for every run, including runs without a model.
- Where both apply, the stricter one wins.
- "No automatic retries" also covers transport retries. An upload that fails during a physical run
  is recorded as its outcome (`not-sent` or unknown) and is not repeated by tooling (J-1, J-3).

### 7.2 Items

| ID | Topic | Recommendation | Reference |
|---|---|---|---|
| H-34 | Storage contract | The I6 interface (revision ids, put-if-absent bound to a generation, deletion generations, redact, per-class retention, explicit repair, recovery, lock high-water mark) is the proposed target for P2. Agent 4's CAS preparation maps onto it with an adapter. Windows-only facts to prove: exclusive-create publication on NTFS, flush and directory-flush ordering, kill-point behaviour of the generation marker | I6-CONTRACT-STORAGE ST-1..ST-11; `storeContract.test.ts` |
| H-35 | Lock high-water mark | Stored apart from the lock record, created exclusively and never removed. A record below the mark, a missing record after any lock, or a corrupt record reads as locked. P-ST-4 (20 kill points; never unlocked) also covers the mark | C-S3-1, ST-11; `a2activation` [I6 D-08] |
| H-36 | Identity evidence (B1/B2, when the owner schedules it) | The four questions in I6-CONTRACT-IDENTITY §3: notebook id stability; page ids and their stability across reorder and copy; what a copy changes; id reuse. **Without page ids the contract fails closed** (no answers); the owner must know this before F01 planning | I-1..I-9 |
| H-37 | Upload evidence (B3) | Proof needed for the typed `not-sent` (no byte left the PC); upload result echo of title, byte length and SHA-256; listing delay; repeated-upload behaviour. Self-declared `idempotentUploads` is ignored until proven physically and recorded | J-1..J-5; S6-I05c, I08 |
| H-38 | Generated documents | The upload journal records request key → device document id, so bridge-generated documents can be marked `origin: 'bridge-generated'` and excluded from activation (LOCK still applies) | I6-ACTIVATION §3 |
| H-39 | Coverage | Whether the export exposes per-page ink extents, so recognition coverage can be computed; whether `expectedPages` is available | I6-CONTRACT-RECOGNITION-CONTEXT §1; C7-E3 |
| H-40 | Mock store key pattern | Agent 4's `PROPOSED_KEY_PATTERN` allows uppercase and dots. C-S3-2 / ST-10 forbids both. Agent 4's correction, for alignment only | C-S3-2 |

### 7.3 Order of physical prerequisites (unchanged gates; the I6 additions are marked)

1. Agent 6 gate G-A1, including D-26 and D-27, **plus S6-D04b (explicit baseline) and S6-D08 (I6)**.
2. P2 store passes the Windows set (H-26..H-31, H-34, H-35).
3. P3 identity evidence (H-36).
4. B3 upload evidence (H-37).
5. Budgets with every request counted.
6. The 7.1 memory rule, checked before every run.

Ollama is not needed for the first deterministic arithmetic answer.

## 8. I7 update (2026-12-15), Parts B, D and I (supersedes §7 where they differ)

These are advisory proposals for the owner to forward. They are not instructions to Agent 1. The
full list with acceptance procedures is in `I7-HANDOFFS.md` §5 (H1-1..H1-10).

### 8.1 E2 evidence received

Recorded in `I7-CONTRACT-RECOGNITION.md` §1. E2 changes these earlier handoff items:
- **H-36 (identity):** E2 shows page-tree order only. Do not infer stable original page ids.
  Requirement: expose `(snapshotSha256, pageTreeIndex)`, plus an expected page count from a source
  independent of the PDF (H1-6, H1-7).
- **The 7.3 order:** item 3 now needs a multi-page export as well. Upload (item 4) is still
  unverified.

### 8.2 Laptop resource rules (Part I; the owner's rules)

| Rule | Value |
|---|---|
| Minimum available RAM before starting | **300 MB** |
| Stability observation before an intensive operation | **30 seconds** (no drop, no paging storm, no instability) |
| Stop condition | Available RAM **below 300 MB**, or **any instability** |
| Execution | **Sequential only**; no parallel heavy operations (no test suites, builds, recognition or exports at the same time) |
| Retries after a resource failure | **None automatic.** The owner decides on the next attempt |
| Stricter rules | Where a procedure is stricter, it applies. E2-PROCEDURE (Agent 1, `507b6ed`) starts at ≥ 1,000 MB with settled paging and stops below 500 MB. Agent 7 retired the same general thresholds at P7.3; its governor requires 300 MB plus each stage's declared peak (corrected at cutoff U, see §7.1) |

Conflict to resolve: at Agent 8's cutoff `c305a6a`, its guard allows "one retry with a smaller
configuration" (S6-H02), which breaks the no-retry rule. Agent 8's post-cutoff `9295b15` says it
follows the owner's corrected rules; this is not reviewed.

Cloud agents (including Agent 5) add **no** laptop workload. Every Agent 5 run is synthetic and in
the cloud.

### 8.3 Order of prerequisites (I7)

1. Owner decisions (OD-1, 4b, 7, 8, 9, 10 as proposed policies) and contract approval.
2. VersionedStore (H1-1..H1-4) on Windows with two real processes. Today only the snapshot store
   exists at `31604ef`, so `storeConformance` skips.
3. Identity and expected page count (H1-5..H1-7).
4. E3a interfaces with RC-5 provenance (H1-9).
5. Agent 6 G-A1 including S6-D08 (still open at A2 `73e4584`).
6. Upload evidence: physical, not authorized.
7. The 8.2 rules before every local run.

## 9. Continuous integration update (2026-12-16, cutoffs U and V): the production composition root

These are advisory proposals for the owner to forward. They are not instructions to Agent 1, and
they authorize no physical run. Evidence and full wiring: [CONTINUOUS-INTEGRATION.md](CONTINUOUS-INTEGRATION.md)
§11.7 and §12.7; the executable reference is `tests/integration/agent5/compositionRoot.test.ts`.

| # | Item | Recommendation | Source |
|---|---|---|---|
| H1-V1 | Start-up order | `startupChecks()` first, and `requireSolverLimits()` before `createIsolatedSolvers` when solver threads are used (OD-T1). Then the governor's start (30 s observation), `engine.recover()`, a delivery pass, and the PC unlock with a baseline sweep. | Agent 7 OD-T1-L; §12.7 |
| H1-V2 | Node and the heap flag | Never set `--max-old-space-size`, on the command line or in `NODE_OPTIONS`: worker heap limits are then ignored. On Node 24 or later, use Agent 7's allocation probe (`380963b`); the earlier probe (`6a93661`) refuses every solver thread there (V-A7-1). | §11.3.1, §12.3 |
| H1-V3 | Solver threads (OD-T1, if approved) | `resourceLimits: { maxOldGenerationSizeMb: 64, maxYoungGenerationSizeMb: 48, stackSizeMb: 4 }`, through Agent 7's `spawnGate`, with `idleMs: 0` and `maxThreads: 1` | Agent 6 S9 §10.5; §12.3 |
| H1-V4 | Recognition | Pass Agent 2's `createRecognitionCache()` to the answer flow: without it every page is read on every poll | Agent 7 I-1 |
| H1-V5 | Delivery | Every delivery pass goes through Agent 7's `governDeliveryPass`: at start-up, at a restart, after each look, and in the PC confirmation job | §12.7 |
| H1-V6 | D4 PC confirmation | One serialized job in the bridge process: `engine.holds.confirm(id, binding, issuer.issue('confirm-answer'))`, then `flow.handle` over the pages of the held item's `snapshot`, then a delivery pass. A new snapshot id on every export voids any confirmation left to the next poll. | Agent 2 R5; Agent 6 D4-R5; §12.2 |
| H1-V7 | D4 storage | Keep the held snapshot's pages for up to 24 h, under the private data root, never in a synced folder, and delete them when the hold ends | Agent 6 D4-P |
| H1-V8 | Owner actions | Claim Agent 2's issuer once at start-up. Mint `lift-suspension`, `confirm-answer` and `decline-answer` only on the owner's click. Never show a hold's `id` or `binding`. | Agent 2 R2, R4; D10 |
| H1-V9 | PC companion | `createA2Bridge({ lock, ledger, delivery, lastUnresolved, actions: { pcLock, pcUnlock, pcLiftSuspension, confirmHeld, declineHeld }, holds: engine.holds, minQuestionConfidence: MIN_QUESTION_CONFIDENCE })`, in the bridge process (Agent 10 `602ff4f`) | §12.7 |
| H1-V10 | Store | `putIfAbsent` must be atomic: the ledger's safety and OD-R1's argument rely on it | C-S3-5 |
| H1-V11 | Native ink | Before E3e: bound the native reader's memory (S9-NR2), and refuse a capture that cannot be made read-only, keeping nothing of it (S9-ST1, Agent 6 on #5, 7758935989). Before recognition reads captures: check the native folder's own location as the data root's is checked (S9-ST2). O-N1 and O-N2 before native ink feeds activation. | Agent 6; Agent 11 |
| H1-V12 | `typeperf` launcher | By its absolute System32 path, `execFile` with no shell, bounded output, killed on close, on a halt and at shutdown | Agent 6 S9 §11.3 |
| H1-V13 | Memory thresholds | E2-PROCEDURE's 1,000 MB start and 500 MB stop are stricter than the governor's 300 MB plus each stage's peak, so they apply to its sessions | §8.2 |

**After V (Agent 7 `5c399ba` to `0a49afe`, Agent 3 `9ebe007`; CONTINUOUS-INTEGRATION §12.10 and §12.12).** Still advisory:
- **H1-V1, order (changed by Agent 7 at `8dcd753`).**
  1. Start the governor first.
  2. Once it is ready (30 s of valid readings), call `startupChecks({ gov, solverLimits })`. The probe then runs as an admitted stage (`startup-probe`, peak 176 MB). With the heap flag it is skipped, because the flag alone refuses.
  3. Then `requireSolverLimits()`: a refusal starts no thread, and there is no override. Then `spawnGate` around the spawn, Agent 3's pool, and `governSolvers(pool, governor, { gate })`.
  4. `engine.recover()`, the delivery pass and the PC unlock with a baseline sweep follow, as before.
- **H1-V3, limits: one source.** Spawn with Agent 3's `SOLVER_THREAD_LIMITS` (`isolation.ts`, the §10 value: 64 MB old, 48 MB young, 4 MB stack), and pass the same object to `startupChecks` as `solverLimits`. Agent 7's `SOLVER_RESOURCE_LIMITS` holds the same values. Agent 5's root tests that all three copies agree.
- **What the check now refuses.** A heap flag (`--max-old-space-size` or `--max-heap-size`); a limit that is not enforced; limits without an explicit young generation, or above the 256 MB reasoning peak; and a thread whose heap limit reads above old + young, as happens under a process-wide `--max-semi-space-size` (OD-T1-Y).
- **The reference root shows the order.** `startSolvers()` and the governed `governedSolvers(gov)` in `tests/integration/agent5/compositionRoot.test.ts`.

**After V, fourth check (Agent 7 `cd3aefc`, Agent 4 `b88e35e`; CONTINUOUS-INTEGRATION §12.13).** Still advisory:
- **H1-V1 is now enforced.** Agent 7's `startupChecks` refuses solver threads when no governor is given. Create the governor before anything that starts solver threads, and pass it to the check.
- **H1-V14, the study service's exam reader (Agent 6 S9-X4).**
  - Create Agent 4's study service with `examRestriction` bound to Agent 2's lock reader: `async () => (await lock.read()).locked !== false`.
  - Agent 2 reports an exam lock, the AI lock, a D5 suspension and fail-closed recovery all as `locked`, so the reader is exactly `false` only when unlocked. Binding it to the exam flag alone misses the AI lock.
  - Without the reader, the study guide asks no model. The reference root gives the study service no model and binds the reader all the same (`[root, S9-X4]`).

**After V, later commits (Agent 3 `32b8eb0`, Agent 7 `e052bdf`; CONTINUOUS-INTEGRATION §12.14).** Still advisory:
- **H1-V3, one thread start per call.** Create Agent 3's pool with `createIsolatedSolvers({ spawn, startAttempts: 1 })` on the laptop (Agent 3 CONTRACT_PROPOSALS §10 step 3). A start that fails for lack of memory is never retried, and the answer is refused honestly. The reference root does this (`[root, OD-T1-R]`).
- **H1-V3, one source.** Agent 7's governed bridge now spawns with Agent 3's `SOLVER_THREAD_LIMITS`, as the reference root does.

**Pilot #4 (PILOT-4-RECONCILIATION §2).** Still advisory:
- **H1-V15, the recognition adapter.**
  - Hand Agent 2 every `ComposedLine` of `composeRecognition`, including command lines, by Agent 2's documented mapping (`RECOGNITION-INTEGRATION.md` §1), with `words: c.candidates.flat()`.
  - Never hand it `result.blocks` alone. Agent 1 moves a detected `ANSWER` out of those blocks into `commands`, so a reading of the blocks alone never activates.
  - `readingPath.test.ts` `[#4 native handoff]` pins both.

**After V, #15 verified (Agent 2 `038d843` to `516cf8c`, Agent 7 `6f1e4ff` and `1316afd`; CONTINUOUS-INTEGRATION §12.21).** Still advisory:
- **H1-V16, the owner's cancellation.**
  - The PC's cancel action calls Agent 2's `delivery.cancel(key)` in the bridge process (OD-1, P1e; D10). It is never a direct store write.
  - The reference root's `pc.cancel` does this.
- **H1-V17, the device port.**
  - Wrap the device port in Agent 7's `governDelivery(device, gov)`, besides `governDeliveryPass` (H1-V5).
  - The coordinator gives each upload its tracked signal. The governed port re-checks that signal after its admission reading (Agent 7 `6f1e4ff`), so a lock during the wait stops the upload.
  - The owner's cancellation in the same window is stopped too since Agent 2's `f381ad7`, which the root verifies (CONTINUOUS-INTEGRATION §12.23).
  - Once the transport has started, the governed port waits up to 2 s for the transport's own answer after a stop, holding its slot (Agent 7 `72000b7`, §12.24). Before that commit, Agent 2 kept such a request for reconciliation whatever the transport said (§12.23).
- **H1-V18, the transport** (Agent 2's `EXAM-DISPATCH.md` §5.2).
  - The real `uploadPdf` refuses a signal that has already fired, before it sends anything.
  - It reports that refusal as not sent: an error with `uploadOutcome: 'not-sent'`, which is what Agent 2's `isDefinitelyNotSent` reads.
  - With Agent 7's re-check, this closes the admission window from both sides.
  - Since Agent 7 `72000b7`, the governed port also passes the transport's own answer to Agent 2 for up to 2 s after a stop (CONTINUOUS-INTEGRATION §12.24). So:
    - when the transport stops before it has sent anything, at entry or during the call, it reports not sent;
    - the marker goes on a new error and is never written onto the signal's reason, which Agent 2 shares among all the work one lock write stops (Agent 6's S9-L11b; Agent 7 follows the same rule).
- **H1-V19, the stroke route (only if the owner approves OD-R95; nothing to do before then).**
  - Give the stroke-native helper route native strokes only, and send pages built from the PDF export to Agent 2's reading path.
  - Agent 2 passes the page's order through unchanged (I9-R1, `6aacb39`), so a newest-first PDF page would otherwise reach the helper newest first.
