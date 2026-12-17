# S3 correction requirements and acceptance criteria (Agent 6)

These are requirements for the owning agents. Agent 6 changes no production code and no contracts.

**Rule for every item:** a fix counts only when Agent 6 has done all of the following:
1. reproduced the original failure at the old commit;
2. run the named test on the new commit;
3. run the negative control;
4. run the whole Agent 6 suite and the owner's own suite;
5. converted the TODO into an invariant.

Test files are in `tests/security/agent6/`. "TODO → pass" means the `openFinding` test must report an unexpected pass, which Agent 6 then verifies and converts.

## 0. Status at the final S3 heads (Agent 2 `3157df8`, Agent 4 `0b4ae66`)

| Requirement | Status | Still required |
|---|---|---|
| R-ACT-1 epoch-bound authorization | **Met** (`authorizedFor`: unlocked and same epoch, checked before composition and before every transport call) | — |
| R-ACT-2 complete baseline | **Met** for `processBatch` | — |
| R-ACT-3 lock persistence first | **Met** | — |
| R-ACT-4 LOCK AI always applied | **Partly met** | S6-D04b: the explicit `baseline()` at unlock must apply a never-claimed LOCK AI, as the first-look path does |
| R-ACT-5 rollback resistance | **Not met** | S6-D08, C-S3-1 |
| R-ACT-6 response neutralization | **Not met** | S6-E07 |
| R-DEL-1 immutable verified bytes | **Partly met** (hash checked; no re-render) | S6-I04b: bind the digest to the composed response at composition, in the ledger |
| R-DEL-2 no upload on absence | **Partly met** (absent never re-uploads; owner-only release) | S6-I05c: ignore self-declared `idempotentUploads` |
| R-DEL-3 validate results | **Met** | — |
| R-DEL-4 identity reconciliation | **Not met** | S6-I08 (Agent 1 dependency; P-UP-5) |
| R-DEL-5 one coordinator | **Met in-process** (`putIfAbsent` attempt token) | atomic `putIfAbsent` on disk (K-1, Agent 1) |
| R-DEL-6 ledger isolation | **Met** | — |
| R-AI-1 timeout | **Met** | — |
| R-AI-2 token neutralization | **Met (synthetic)** | P-AI-4 runtime check |
| R-A4-2 retention purge | **Met** (`5b12d05`) | — |
| R-A4-3 Roman numerals | **Met** (`5b12d05`) | — |
| Agent 3 §6 (F03–F15) | **Met** for F03–F06, F08, F10, F14, F15 (`03a3231`) | F07, F09, F11–F13: reported, no Agent 6 test yet; F15b label reconciliation (C-S3-5) |
| C-S3-2 key rule | **Adopted in Agent 5's proposal** (`3821dcb`, fixture verified) | owner or contract approval; Agent 1 store implementation |
| R-A4-1, R-A1-1..6, R-A7-1, C-S3-1, -3..-6 | Open or awaiting decision | see below |

"Met" means the corresponding Agent 6 tests were converted to invariants after independent verification (S3-FINDINGS-REGISTER §1.1).

## 1. Agent 2: activation (S3 section 1)

All of these are at `6f586fc`, unchanged since S2.

### R-ACT-1: one epoch-bound authorization object (closes D01, D01c, D02, I01, I01b, I01c, I01e)

**Correction.** Replace `stillUnlocked()` (a boolean read of `locked`) with an authorization token `{epoch, seq}`.
- The token is taken when the command is first observed under a complete baseline.
- It is checked **immediately before every side effect**. The side effects are:
  - the ledger claim;
  - the LLM call;
  - `responses.save`;
  - the `uploadPdf` call;
  - acting on the `reconcile` result.
- The check is "current lock record is unlocked AND its epoch equals the token's epoch".
- A lock, or any lock-then-unlock, must invalidate every outstanding token. Delayed async continuations must re-check after each `await`.
- Persisting a response does not carry authorization forward. Delivery must re-check the epoch of the response against the current epoch, and refuse delivery across epochs.
- A response refused for epoch reasons is not uploaded later. It stays visible only in an owner-facing local status, never on the tablet.

**Acceptance.**
- `activationAdversarial.test.ts` TODO → pass:
  - S6-I01c: lock and unlock during generation → 0 compose, 0 upload;
  - S6-I01e: lock during the `resp-*` write → 0 upload after unlock.
- `acceptance.test.ts`: all four TODOs → pass.
- `delivery.test.ts`: S6-I01b (lock during `reconcile`) → 0 uploads.
- Existing invariants must stay green, including:
  - a lock during recognition, the ledger claim or the upload call;
  - a delayed reply after a lock is not composed;
  - the LOCK AI plus ANSWER cases.

### R-ACT-2: complete-baseline rule (closes D01, D01c, D02; Agent 5 D-22)

**Correction.**
- A notebook's baseline is complete only when every page is enumerated and recognized at the unlock epoch.
- A page that failed recognition, a gap, or a notebook first seen later (a copy, a move, a new page or a new notebook) is baselined, **never executed**. This holds until the page is seen again under the current epoch with a complete look.
- Command identity must include the content fingerprint at baseline time. Copying or moving a page across notebooks must not carry or reset command state.

**Acceptance.**
- `activationAdversarial.test.ts` S6-D01c → pass.
- `acceptance.test.ts` D01 steps → pass.
- Invariants for copied, moved and first-seen-after-cycles pages stay green.

### R-ACT-3: lock persistence first (closes D03)

**Correction.** The lock is written and durably confirmed before any reservation or claim is released. A failure between the reservation and the lock write leaves the system **locked** (fail closed). The same holds on restart: an unreadable or partially written lock record is treated as locked. The existing invariant is "corrupt record means locked".

**Acceptance.** `acceptance.test.ts` "crash during lock persistence" → `locked === true`.

### R-ACT-4: LOCK AI is applied whenever it is seen (closes D04, D04b)

**Correction.**
- A LOCK AI command is applied as soon as it is recognized. This includes:
  - the first look;
  - the baseline after an unlock;
  - a page with failed neighbours.
- LOCK is never consumed as "baseline". Asymmetry is intended: an unknown or ambiguous LOCK locks, while an unknown UNLOCK does nothing.
- An old LOCK that is still on a page must not relock forever after a later PC unlock. Agent 5's `recoveryStep` fixture shows an acceptable rule: recovery only from the PC.

**Acceptance.**
- `activationAdversarial.test.ts` S6-D04b → pass.
- `acceptance.test.ts` D04 → pass.
- `contractFixtures.test.ts` `recoveryStep` fuzz stays green.

### R-ACT-5: rollback-resistant lock state (closes D08; contract decision C-S3-1)

**Correction.**
- Epochs become monotonic: a counter or a high-water mark.
- The high-water mark is stored separately from the lock record, and ideally also in the ledger.
- A lock record whose epoch is below the high-water mark is treated as locked.
- A restored backup or an older revision therefore cannot re-open an earlier epoch.

**Acceptance.** `activationAdversarial.test.ts` S6-D08 → pass. The restored older record must give 0 LLM calls.

### R-ACT-6: response document neutralization (closes E07, with R-A1-3)

**Correction.**
- Model-produced text must never form an isolated line equal to an activation command after Agent 1's recognition normalization. The commands are `ANSWER`, `LOCK AI` and `UNLOCK AI`, including look-alikes and case variants.
- The renderer marks or rewrites such lines. Two examples: prefixing with a fixed label, or inserting a visible separator.
- The response PDF also carries a machine-detectable "generated response" marker in its title or metadata.

**Acceptance.** `localAi.test.ts` S6-E07 → pass. Negative control: the user's own question text in the PDF header is unaffected.

## 2. Agent 2: delivery (S3 section 2)

### R-DEL-1: immutable, verified bytes (closes I04, I04b, I06)

**Correction.**
- Store the rendered PDF once, with its SHA-256 recorded in the ledger at claim time. Upload only bytes whose digest matches.
- Never re-render after the first attempt. If the stored bytes are missing or corrupt, the request becomes `failed-needs-owner`, not re-rendered.
- A valid but substituted PDF fails the digest check.

**Acceptance.** `delivery.test.ts` S6-I04, I04b and I06 → pass (0 uploads of altered bytes; renders = 1).

### R-DEL-2: no upload on absence; no self-declared idempotency (closes I05, I05b, I05c; contract K-4)

**Correction.**
- After any attempt whose outcome is unknown (timeout, lost connection, cancellation during upload, crash), the state is `unknown`.
- Only an **owner action** or a **positive identity match** (R-DEL-4) may resolve it:
  - "present" plus an identity match means delivered;
  - "absent" is never sufficient to upload again.
- `port.guarantees.idempotentUploads` is ignored unless Agent 1 proves it physically (B3, P-UP-*) and the contract records that proof.

**Acceptance.**
- `delivery.test.ts` S6-I05, I05b (delayed listing) and I05c (self-declared idempotent port) → pass, with exactly 1 copy each.
- Invariants for "throwing reconcile" and "`maybe` reconcile" stay green.

### R-DEL-3: validate upload results (closes I07)

**Correction.** Accept only the exact result shapes in the contract. Anything else (`{status:'weird'}`, extra fields, a missing id) becomes `unknown`, never delivered.

**Acceptance.** `delivery.test.ts` S6-I07 → pass.

### R-DEL-4: identity-based reconciliation (closes I08; Agent 1 dependency)

**Correction.** `reconcile` receives `{requestKey, title, sha256, byteLength, uploadAttemptId}`. "Present" requires a match on more than the title. The minimum is the size plus a stable identifier written into the document metadata. Agent 1 must show in B3 which fields the tablet preserves (P-UP-5).

**Acceptance.** `delivery.test.ts` S6-I08 → pass. Reconcile must receive more than `["requestKey","title"]`.

### R-DEL-5: one coordinator (closes D06, D06b; Agent 1 dependency)

**Correction.** Delivery takes a cross-process lease on the storage: K-1 compare-and-swap with an expiry. A second coordinator observes the lease and does nothing.

**Acceptance.** `activationAdversarial.test.ts` S6-D06b → pass (1 upload). `delivery.test.ts` D06 → pass.

### R-DEL-6: malformed ledger isolation (closes I02)

**Correction.** One unreadable ledger record quarantines only that request as `failed-needs-owner`. Others proceed.

**Acceptance.** existing `delivery.test.ts` I02 → pass.

## 3. Agent 2: local AI (S3 section 5)

| Req | Correction | Acceptance |
|---|---|---|
| R-AI-1 (E01, E01c) | Race the provider promise against the combined signal. Reject at the timeout even if the provider ignores the signal. Check `timeout.aborted` as well as `signal.aborted` after every reply. Release the mutex on timeout | `localAi.test.ts` S6-E01c → pass (rejects `timeout` within 250 ms with a 40 ms budget); `activation.test.ts` S6-E01 → pass; negative control (polite provider) stays green |
| R-AI-2 (E02, E02e) | Neutralize every listed template token and its look-alikes (`controlTokens.ts`: `ALL_TOKENS`, `lookAlikes`, zero-width forms) in **all** user-derived text before prompt assembly, and again in the provider adapter (R-A1-2) | `localAi.test.ts` S6-E02e and `activation.test.ts` E02c/E02d → pass |
| R-AI-3 | Keep the current behaviour, now permanent invariants: system message unchanged under injection; notebook text only in user-role messages; unexpected fields ignored; 5 MB reply bounded; garbage rejected or shown as bounded text; oversized input `input-too-large` or fitted; late reply after cancellation never used | `localAi.test.ts` invariants |

## 4. Agent 1

| Req | Correction | Acceptance |
|---|---|---|
| R-A1-1 (C05, C05c, G10, G10b, G11, D06b) | Implement the K-1 store with the key rule of C-S3-2. Writes use compare-and-swap. Provide a "purge revisions" operation for learning data (C-S3-3) | Agent 5 fixtures and `storage.test.ts` C05c, G10b → pass; `study.test.ts` G11/G11b → pass when Agent 4 adopts the CAS |
| R-A1-2 (E02) | The Ollama adapter (future) re-applies token neutralization. It sends only `{model, messages, options}`, accepts only `{message:{role:'assistant', content}}`, and rejects any other field (`tool_calls`, `images`, extra roles) | reference validator cases in `OLLAMA-SECURITY-REVIEW.md` §S3; physical P-AI-1..6 |
| R-A1-3 (E07) | The B4 watcher must never treat a document in the AI Responses folder, or a document carrying the generated-response marker, as a source of commands | B4 acceptance: synthetic response PDF containing `ANSWER` causes 0 activations (mock first) |
| R-A1-4 (D08) | The storage layer exposes no rollback of the lock namespace through revision restore. Owner backup-restore guidance warns that restoring older data relocks. With R-ACT-5, a restored older record is treated as locked | `activationAdversarial.test.ts` S6-D08 |
| R-A1-6 (K06) | Privacy scan: make the profile-path rules case-insensitive; add `/home/<name>/` and `/Users/<name>/`; add JWT (`eyJ…\.…\.…`) and `Bearer <20+ chars>` rules; keep the synthetic allowlist | `repository.test.ts` S6-K06 → pass; existing privacy-scan behaviour tests stay green |
| R-A1-5 (K02) | Owner-approved procedure for local hooks and a metadata scan (`S3-CAPABILITY-BOUNDARY.md` §4). No change to shared tooling without approval | procedural |

## 5. Agent 4

| Req | Correction | Acceptance |
|---|---|---|
| R-A4-1 (G11) | Move the deletion generation and the deck revision into the store as one CAS-guarded record. Every session or deck write checks it. This depends on R-A1-1 | `study.test.ts` S6-G11, G11b → pass |
| R-A4-2 (G12) | Purge expired events at read time, or on a scheduled pass that runs at start, not only on the next write | `study.test.ts` S6-G12 → pass |
| R-A4-3 (G09c) | Optional: add Roman numerals and number words above twenty to the strict screen. This is a residual and is not release-blocking | `study.test.ts` S6-G09c |
| R-A4-4 (policy) | Saved versus automatic flashcards: implement whatever C-S3-4 decides | `study.test.ts` policy test written after the decision |

## 6. Agent 3 and Agent 5: scientific evidence labels (F15, F15b; S3 section 6)

**Correction.** One reconciled evidence vocabulary (C-S3-5). Every result section carries a machine-readable category, rendered visibly. Failed checks are shown as failed, never dropped.

**Acceptance.**
- `science.test.ts` S6-F15 → pass.
- `contractFixtures.test.ts` S6-F15b → pass ("log(0) is undefined" gets the rule-based label).
- S6-F04b → pass (a number whose own check failed is labelled or withheld).

The remaining Agent 3 items F03–F14 keep their S2 requirements. All are still open at `8cf7f09`.

## 7. Agent 7

**R-A7-1 (K05).** Benchmark output written from the owner's PC records only `platform`, `arch` and the Node version. It does not record the CPU model, OS release or RAM, unless the owner opts in per run. Error text is reduced to fixed tokens: `child: ${error.code}`, not the message.

**Acceptance.** Run the privacy scan on a synthetic result file. A review of `run.ts` confirms that no `os.cpus()[0].model`, `os.release()` or `error.message` reaches the output.

## 8. Contract decisions that need owner or contract-owner approval

Agent 6 proposes these. None is a contract change made by Agent 6.

| ID | Decision | Agent 6 recommendation | Blocks |
|---|---|---|---|
| C-S3-1 | Lock epochs monotonic, with a separately stored high-water mark (D08) | Adopt | B5 |
| C-S3-2 | Store key rule (C05, C05c) | `^[a-z0-9][a-z0-9_-]{0,127}$` (lowercase, no dots). Reject Windows reserved base names (CON, PRN, AUX, NUL, COM0–9, LPT0–9, CONIN$, CONOUT$, CLOCK$) with or without an extension. Reject trailing dots or spaces. Keys must be case-insensitively unique within a namespace | production storage (P2) |
| C-S3-3 | Deletion semantics: logical deletion (record gone from reads), revision cleanup (older revisions of deleted learning data purged), backup retention (owner-managed copies outside the app are **not** reached), forensic erasure (**never promised**: NTFS, SSD wear levelling and OS caches can keep copies) | Adopt these four terms verbatim in Agent 5's I4-RETENTION and in user-facing text. `retainedRevisions = 4` stays only for non-learning namespaces. Learning namespaces purge revisions on delete-all | production learning storage |
| C-S3-4 | Saved versus automatic study artifacts: automatic memory (events, mastery, sessions) is governed by the memory switch. **Intentionally saved** flashcards (an explicit save action) persist when memory is off. An automatic deck never persists while memory is off. Delete-all-learning-data removes both, and the confirmation names both | Adopt. Today an explicit `saveDeck` with memory off stores the deck; that behaviour is acceptable only under this policy | F27/F29 production use |
| C-S3-5 | Evidence categories: `independently-checked` (exact or symbolic check passed), `rule-based` (deterministic domain rule, e.g. undefined log), `approximate` (numerical, with tolerance shown), `curated` (curated knowledge, no computation), `unverified-ai` (model text). Add `check-failed` as a visible state, not a category that can be omitted | Reconcile Agent 3's `provenance` and Agent 5's `verification.ts` into this one vocabulary | B5 answer display |
| C-S3-6 | Upload idempotency (K-4): unknown outcome never re-uploads on absence; self-declared idempotency is not trusted | Adopt (already S2) | B3, B5 |
