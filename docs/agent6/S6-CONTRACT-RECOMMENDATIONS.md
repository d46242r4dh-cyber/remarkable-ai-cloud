# Agent 6 S6 — recovery policy, storage and delivery requirements, consolidated contract review

**Status: proposal and verification record only.**
- No shared contract was changed. Agent 6 prepared tests for proposed requirements; it did not implement them in production.
- No competing production store was written.
- Every "requirement" below is a **proposal** unless it is listed in §1 as an approved owner policy.

## 1. Approved owner policies vs proposals

| Kind | Item | Source |
|---|---|---|
| **Approved owner policy** | Synthetic data only; no physical tablet contact; no laptop execution; no model download or execution; no network connector execution in Agent 6 work | S6 brief |
| **Approved owner policy** | General laptop resource policy: minimum 300 MB available RAM before testing; observe stability for 30 s before intensive operations; stop below 300 MB or immediately on instability; sequential heavy operations; one model loaded at a time; no automatic retries after resource failure; preserve settled paging requirements. The older general 1,000 MB start and 500 MB stop thresholds are **superseded**; workload-specific requirements may be higher. | S6 brief |
| **Approved owner policy** | Command thresholds are not lowered; an equals sign never activates the AI by itself; title-only reconciliation is never accepted; no forensic-erasure claim; no absolute rollback-resistance claim; a provider is never trusted because it declares itself local | S4, S5 briefs |
| **Approved owner policy** | OD-1 (Agent 2): a cancellation is durable and never resumed | Agent 2, owner-approved |
| Proposal | C-S3-1 … C-S3-6 with the S5 refinements | S5-CONTRACT-RECOMMENDATIONS §8, still awaiting owner decision |
| Proposal | Everything in §2–§6 below | Agent 6 S6 |

## 2. Backup and rollback recovery policy (S6 §C)

### 2.1 Policy (proposed)

| # | Rule | Fails closed on |
|---|---|---|
| P1 | After a **known** restore, the AI starts **locked** | Restore marker present, or any authorization record behind the high-water mark (HWM) |
| P2 | Only an **explicit owner unlock** leaves the restored-locked state; it issues a new integer epoch above the HWM | — |
| P3 | A **complete** unlock baseline is required before any new activation: every page of every watched notebook, with expected-page-count provenance **independent of the export** (R-PG-1) | Missing, duplicate, out-of-range or unprovenanced pages |
| P4 | A cancelled request stays cancelled (OD-1) | Unreadable cancellation marker reads as cancelled (Agent 2 already does this) |
| P5 | No automatic resumption of generation or delivery after a restore | Any entry whose epoch ≠ the current epoch or ≠ the HWM |
| P6 | An ambiguous delivery may be **reconciled** (by response id and SHA-256, never by title) but is **never automatically re-sent** | Absent listing goes to needs-owner |
| P7 | Deleted learning records are not silently restored: a restored record whose key is covered by a newer **deletion generation** is treated as deleted | Missing or corrupt generation marker reads as "deleted" for learning data |
| P8 | Missing, corrupt or uncertain authorization state (lock record, HWM, epoch) is **locked** | — |

### 2.2 What each mechanism can and cannot detect

| Restore scope | Example | Independent HWM in the **same** directory | HWM / marker **outside** the restorable unit |
|---|---|---|---|
| Single record (T1) | The lock record alone rolled back to an unlocked revision | **Detected** (record behind HWM) | Detected |
| Missing or corrupt record (T2) | The lock record deleted | **Detected** (fail closed) | Detected |
| Partial directory | The lock record and its HWM restored together, the ledger not | Detected **only if** some other record carries a newer epoch (ledger entries record their epoch) | Detected |
| **Whole directory (T3)** | The whole data folder restored from a backup | **Not detectable.** A marker inside the restored directory is restored with it. Agent 6 does not claim otherwise. | Detected only if the anchor survives the restore (e.g. a protected per-user counter, a tablet-held value, an owner-visible notice) |

A "protected recovery marker" inside the data directory therefore helps only for T1, T2 and partial restores. It adds nothing for T3.

### 2.3 Phased recommendation

| Phase | Scope | Exit evidence |
|---|---|---|
| **R0 (now, prototype)** | Agent 5's models: integer epochs, `LockHighWater`, absent-means-locked (D08e TODO), deletion generations. Synthetic store only. | `s5Proposals` D08e passes; `s5Activation` D08d passes |
| **R1 (integration)** | Agent 1's production VersionedStore carries the HWM as a **separate key** with atomic exclusive create and CAS; Agent 2's engine reads lock and HWM together and fails closed on any disagreement | `s4CasStorage` and `s5Proposals` run against Agent 1's store, in two real processes on Windows (WD) |
| **R2 (production)** | The owner chooses a T3 anchor, or accepts and documents the limitation ("restoring the whole data folder can bring back an older unlocked state; lock the AI from the tablet after any restore") | Owner decision; user-facing text reviewed |

## 3. Versioned storage and deletion (S6 §D)

### 3.1 Agent 7 measured record sizes (synthetic, cloud)

| Existing events | Agent 4 whole-scope record (bytes written per new record) | Agent 7 segmented model |
|---:|---:|---:|
| 100 | 18,945 | 5,430 |
| 500 | 78,811 | 5,524 |
| 2,000 | 299,495 | 15,731 |

Source: A7 `ffd5964` `benchmarks/agent7/results/a4-segmented.md`. These are synthetic model measurements, **not production storage**.

**Assessment:**
- The whole-scope record grows linearly and is rewritten on every event. Any per-record size cap in the production store will eventually reject learning writes for an active course.
- **A size cap must never be met by dropping deletion state.** Deletion generations, tombstones and the stale-writer conflict must survive segmentation.
- Agent 7's segmented model keeps them on a synthetic store:
  - a stale writer after `deleteScope` gets CONFLICT;
  - the ABA re-create is refused;
  - after `deleteAll`, a stale writer gets CONFLICT;
  - single-bit flips are 0 of 2,920 (segment) and 0 of 3,456 (manifest);
  - with memory off, the store receives 0 writes.
- Agent 4's current record restores 11 deleted events through a stale writer (G11). This is the production gap.

### 3.2 Storage requirements (proposed)

| ID | Requirement |
|---|---|
| R-ST-1 | Every stored record that is later rendered, uploaded, used for authorization or shown as a learning fact carries a checksum or MAC verified on read. A mismatch is "corrupt", never "valid". (Agent 4's `writeRecord` envelope already does this: 0 silent flips.) |
| R-ST-2 | Create is atomic and exclusive (`putIfAbsent`); update is CAS on a revision; a lost CAS is a CONFLICT, never a retry with the caller's stale state |
| R-ST-3 | Deletion writes a **generation** that is synced (file **and** directory) before deletion is acknowledged. Agent 5's I7 `durableFs` model shows that unsynced deletions can resurrect after power loss. |
| R-ST-4 | Segmented storage: a manifest lists segments with digests. A missing or corrupt segment makes the scope "incomplete", never "smaller". |
| R-ST-5 | Record size limits are enforced at write time with a typed refusal. They never truncate, and never drop deletion state to fit. |
| R-ST-6 | With memory off, no learning write reaches storage (verified in Agent 7's model). |

## 4. Delivery and response integrity (S6 §E)

**S6-I09 shows that the composition is not bound when it is stored.**
- The response record is saved at composition without a digest.
- The PDF is rendered from that record at first delivery.
- So a corrupted or substituted record becomes the uploaded document. The I04b check compares the stored PDF with a re-render of the same, already-corrupted response.

| ID | Requirement (proposed) | Closes |
|---|---|---|
| R-DL-1 | At composition, store the response **with its SHA-256** (or render the PDF and store `pdfh` at composition) in the same CAS step that moves the ledger entry to `composed`. `load` refuses a record whose digest does not match. | S6-I09, I09b |
| R-DL-2 | First delivery verifies render(response) == bound digest before upload; any mismatch goes to needs-owner with hash-only evidence (as for I04b) | S6-I09b, I04c |
| R-DL-3 | Agent 5's journal model binds the PDF digest from the **composition**, not from whichever bytes are rendered first | I04c (also applies to I7 `Coordinator.create`) |
| R-DL-4 | Stable request id; reconcile by response id and SHA-256; an ambiguous delivery is reconciled, never automatically re-sent (P6) | C-S3-6, I05c |
| R-DL-5 | Lock or epoch change before dispatch or during reconciliation: abandon (already verified at Agent 2 for before-dispatch) | — |
| R-DL-6 | An upload result is untrusted: only `{status: 'uploaded' \| 'already-present', requestKey}` for **this** request counts (verified at Agent 2, S6-I07) | — |

## 5. Local AI transport (S6 §F) — acceptance criteria for S6-E10

The kit is `tests/security/agent6/s6LocalAiAcceptance.test.ts`.
- It has 14 checks.
- It was validated against a test-only reference oracle, and 6 broken mutants are all detected.
- **A future connector clears E10 only by passing every check through a thin test adapter, plus R-AI-1 (S5).**

The checks:
1. Canonical loopback only: `http://127.0.0.1:<port>/api/chat` or `http://[::1]:<port>/api/chat`.
2. Refused endpoints:
   - name resolution (`localhost`), trailing dots, shorthand, decimal, hex and octal addresses;
   - `0.0.0.0` and mapped IPv6;
   - DNS-suffix tricks, userinfo and fragment tricks, credentials;
   - `https`, `file:` and `ftp:`;
   - management and download paths (`/api/pull`, `/api/create`, `/api/delete`), dot segments, query strings, trailing slashes;
   - non-loopback addresses.
3. Refusal happens **before** any request.
4. POST only; redirects are not followed (`redirect: 'error' | 'manual'`); a 3xx is a failure.
5. An unapproved model is refused before any request; "model not found" never leads to a pull or a second request.
6. A reply naming a different model id is refused.
7. Request and response byte limits; an oversized body is not read to the end.
8. Non-JSON or wrongly shaped replies are refused.
9. The caller's signal reaches the request; cancellation settles promptly and discards late replies; the timeout aborts the request.
10. Errors carry no prompt, notebook text or response body.

**Not testable by this kit:**
- proxy bypass. The connector must not honour `HTTP_PROXY` and similar settings for the AI route; this needs a code review of the connector's HTTP client.
- the Windows host firewall (WD).

## 6. Consolidated security requirements for the six proposed contracts (S6 §L)

| Contract | Security requirements (all proposals) | Verified today |
|---|---|---|
| **C-S3-1** lock and epochs | (a) The lock record, HWM and ledger epochs are **integers**, strictly increasing. (b) A missing, corrupt, behind-HWM or ahead-of-HWM lock record reads as **locked**. **An empty store is locked** (first use needs an owner unlock). (c) Lock epoch persistence: a lock is durable before it is acknowledged; an interrupted unlock never reads unlocked in the old epoch (Agent 5 I7 model, both write orders). (d) Restored authorization records (epoch < HWM) authorize nothing. | (b) at Agent 2 except D08e (model); (c) A5 model; (a) open D08d |
| **C-S3-2** keys | Key rule `^[a-z0-9][a-z0-9_-]{0,127}$`; no two accepted keys collide on Windows | A5 model |
| **C-S3-3** storage and deletion | R-ST-1 … R-ST-6; deletion generations; no forensic promise; R-DEL-6 (a content-removing CAS purges backups) | Model only (A5, A7); production open (G11, G11c, G13, C05) |
| **C-S3-4** flashcards | Flashcards are separate from automatic memory; creating one needs explicit authorization; deletion and memory-off cover them | G13 open |
| **C-S3-5** evidence | Labels derive from structured check kinds. `exact` only for exact arithmetic; a numerical tolerance is `numerical`; any failed check withdraws "verified" | F19, F22, F23 open |
| **C-S3-6** delivery | R-DL-1 … R-DL-6; recognition provenance (recognizer name and version, mock flag, snapshot, page index) in every response; composition integrity; delivery reconciliation by id and hash | I04b, I07 verified; I09, I04c, I05c open |

**Cross-cutting requirements:**

| ID | Requirement | Finding |
|---|---|---|
| R-PG-1 | Complete baseline: the expected page count comes from a source independent of the exported PDF. The PDF's `/Count` is **not** independent; Agent 1's E3a correctly reports it as untrusted. Indexes must be exactly `0 … n−1`. | D01d, D01e |
| R-REC-1 | Any future recognition cache is keyed by page-content digest **and** recognizer version; a cached result never satisfies a new unlock baseline | (no cache today) |
| R-REC-2 | Ensemble agreement never raises confidence when competing readings differ in grouping or polarity | S8-O1, S8-O2 |
| R-CMD-1 (S5) | One normalization for detection and defusing; **extended:** defusing also runs on LaTeX after linearization (or the LaTeX command words are defused before layout) | E07c, **E07d** |
| R-AUTH-1 | Explicit authorization is required for activation, flashcard creation, marking-guide release and exam-time features; missing authorization state is a refusal | — |
| R-RG-1 (S5) | **Updated for the S6 owner policy:** ≥ 300 MB before testing; 30 s stable observation before intensive work (S6-H04); stop below 300 MB or on instability; strictly increasing timestamps and no sampling gap (H03, H03b); a bounded queue whose overflow fails closed to LOCK (H05); no automatic retry (H02). Workload thresholds may be stricter (Agent 7's 1,000/500 remain allowed as workload-specific), never looser. | H02, H03, H03b, H04, H05 |
| R-PDF-1 | The extraction layer reports duplicate object definitions (incremental updates) and orphan page objects to the caller; activation treats either as "uncertain export" | S6-K07 |

## 7. Decisions requested from the owner (S6)

1. Approve R-DL-1 and R-DL-2 (bind the composition digest at composition) as the fix direction for S6-I09. Medium; it blocks B3 and B5.
2. Approve R-PG-1's **independent** page-count source (e.g. the tablet's document metadata via Agent 1's port), and accept that a PDF-internal `/Count` is not sufficient. This closes the path to D01d.
3. Approve the recovery policy P1–P8 and choose R2 (T3 anchor, or the documented limitation).
4. Confirm that Agent 8's 1,000 MB / 500 MB thresholds stay as **workload-specific** thresholds under the new general policy, and that S6-H04's 30 s stability window applies to every trial.
5. Approve the E10 acceptance kit (§5) as the clearing evidence for Local AI, together with R-AI-1.
6. The S5 decisions (S5-CONTRACT-RECOMMENDATIONS §8) remain open.
