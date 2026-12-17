# P1f owner decisions — prepared, NOT approved

Agent 2, P1f section A. **None of the decisions below is approved** unless it is listed under "Approved earlier". Each states:
- the question;
- what the code does today (fail-closed default);
- the recommendation;
- what changes if the owner decides otherwise.

Coordinated with Agent 5's `I7-OWNER-DECISIONS.md` (OD-1 to OD-12, head `0c242fb`); cross-references are given.

## Approved earlier (for reference, unchanged)
- Handwritten UNLOCK never overrides a PC or exam lock.
- Fresh installs start locked.
- Commands written while locked never activate later.
- An old LOCK AI does not re-lock after an authorized unlock.
- A new LOCK AI is honoured even without identity.
- Delivery uses 3 attempts with the same key and bytes.
- Ambiguous uploads are not blindly retried.
- While locked, only the AI Control notebook is read, and only for UNLOCK AI.

## Brief policies A1–A6

### A1. A cancelled request never resumes automatically (Agent 5 OD-1)

**Request versus pass.**
- **Cancelling a request** (`cancel(requestKey)`, the user's or owner's intent about one request) is implemented. A durable `cxl-<key>` marker is written and the entry ends `abandoned`. It never resumes, and even the owner's "send again" is refused. This survives restart.
- **Cancelling a pass** (the delivery loop's signal aborted, for example at shutdown) cancels only what that pass had claimed. An unclaimed `composed` entry stays `composed`. Before any later dispatch, the lock, the epoch and the cancellation marker are re-checked. Cancellation during an upload becomes `delivery-unknown`, then reconciliation.

**Recommendation:** keep both. A shutdown is not the student's cancellation. Treating it as one would silently drop answers the student asked for.

**Open:** Agent 5's #24b expects a cancelled pass to abandon its requests. If the owner chooses that scope, the change is local to `deliverPending` (mark claimed entries `cxl` on abort). **Coordinate with Agent 5 (#24b).**

### A2. A corrupt or substituted PDF goes to `needs-owner` (Agent 5 OD-8)

Implemented (P1d for stored PDFs, P1f for stored responses):
- the record is never rendered or uploaded;
- the record is kept as evidence;
- the evidence is content-free (problem code, byte length, attempt count).

**Recommendation:** approve. `failed` would hide a possible tampering or storage fault that the owner should see.

**Open:** Agent 5's #36a, #36b and #36c expect `failed`. This is a vocabulary difference recorded by Agent 5 (H2-7); the safety property (never uploaded) is the same.

### A3. A historical LOCK AI is ignored only with trustworthy provenance

Implemented (P1e). A LOCK AI on an unchanged page is ignored after an unlock only when Agent 1's `CommandProvenance.pageUnchangedSinceEpochStart` returns `true`. Any error, absence of provenance, or unknown identity means the LOCK is **honoured** (the safe direction). Late pages (OD-P1f-1) follow the same rule.

**Recommendation:** approve as implemented. The provenance source must be Agent 1's, never derived from the PDF alone.

### A4. Unknown authorization fails closed

Implemented. Authorization is refused when:
- `authorizedFor` throws;
- the entry has no epoch, or its epoch differs from the current one;
- the lock record is unreadable, absent or rolled back (P1f D08).

**Recommendation:** approve.

### A5. Ambiguous delivery leads to reconciliation, not a resend (Agent 5 OD-7)

Implemented. Ambiguous outcomes go to `delivery-unknown`, then reconciliation by key, hash and title reference. An "absent" listing alone never re-uploads; only the owner's explicit resolution does.

**Open:** S6-I05c, where a port declares idempotent uploads without evidence. Fixing it needs a contract field for transport evidence (Agent 1). Reconciliation byte length (Agent 5 H2-5) is a contract proposal.

### A6. A known backup restore requires a locked startup, an explicit unlock and a complete baseline (OD-P1f-2)

**Implemented in part.**
- A rolled-back **lock record** is detected (high-water mark) and reads as locked (P1f D08).
- A new unlock always needs a complete baseline sweep: every listed notebook, with a trusted page count, and no cached recognition (`completeBaselineSweep`, checkpoints 1 and 4).

**Not possible inside the store:** a **whole-store** restore restores the mark too (S6-D08c, a documented limit).

**Recommendation:** Agent 1 records a restore signal outside the PrivateStore (for example an OS-protected monotonic counter, or the restore tool setting a flag). On that signal, startup is locked and a PC unlock with a full sweep is required. Owner and Agent 1 decision.

## Decisions raised in P1f

| Id | Question | Today (fail-closed) | Recommendation |
|---|---|---|---|
| **OD-P1f-1** | A page that appears after the baseline while the page count is **untrusted** | Such a page could be a last page missing from the first export (S6-D01d: its locked-period ANSWER must not run) or a page added after the unlock. Without a trusted count they cannot be told apart, so a complete, freshly recognized late page extends the baseline and its ANSWER is **consumed, not answered**; a LOCK on it is honoured. Agent 5's `[D-01 polling]` positive control expects an ANSWER on such a page to be answered, which conflicts with S6-D01d | Approve Agent 1's device metadata (`expectedPageCount`, source `device-metadata` or `device-api`) as the trusted count. The count must come from the **same document version** as the snapshot (Agent 6 S7): a count that agrees with a truncated, stale export would let a locked-period ANSWER run. With it, both requirements hold: a page within the trusted count is baselined; a page added later is new and answered (tested: `answerFlow.test.ts`, a new page 1 under a trusted count is composed; `baselineCoverage.test.ts` pins the untrusted cost). Until then, keep the safe consumption |
| **OD-P1f-2** | Restore detection (A6) | Lock-record rollback detected; whole-store restore not detectable | A restore signal outside the store (Agent 1) |
| **OD-P1f-3** | Tamper resistance of stored records | A checksum envelope detects accidents only | A keyed MAC with the key outside the store (OS key store), if the owner wants protection against a local writer |
| **OD-P1f-4** | Response records written before P1f | `legacy-unverified` → `needs-owner` | Keep. Re-sealing old bytes would bless unverified data |
| **OD-P1f-5** | `Buffer` for image base64 (2.5 ms target) | Pure encoder, 16–18 ms at 2048² | Allow `Buffer` only in Agent 1's adapter layer; keep runtime `src` Node-free |
| **OD-P1f-6** | Ledger index enumeration | Markers in `activation`; `keys()` is O(namespace) | `keys(ns, prefix)` or a `ledger-index` namespace (contract change) |
| **OD-P1f-7** | Compare-and-set tokens grow by about 4 per request | Kept (needed for safety) | A store-level conditional write (Agent 5 H1-2), then compact the tokens |
| **OD-P1f-8** | Ledger retention | Everything kept | The owner sets a retention period; then sealed archival segments. With Agent 5 |
| **OD-P1f-9** | Local-model evidence (S6-E10) | Chatbot checks `llm.local`. Evidence is recognized only when issued by `claimLocalEvidenceIssuer` (S6-E10c). The model digest is not verified against the served model | Require `assessLocalTransport` = `verified-local`, with Agent 1's network guard claiming the issuer at start-up. Decide whether the guard may make one read-only metadata call before first use to verify the model digest; until then only the model name is claimed as pinned |
| **OD-P1f-10** | Persistent recognition cache | Memory only | Stay memory-only unless the owner accepts recognized text at rest |
| **OD-P1f-11** | Ownership of Agent 1's `src/recognition/inkRecognition.ts` (E3b, unmerged) | Reviewed read-only (`P1F-FINAL-VERIFICATION.md` §4d). Its fixed 0.5 confidence is below every activation threshold, so LOCK AI and UNLOCK AI written through it never activate. ANSWER is reported outside the detector | Agent 2 owns it after integration, provided LOCK AI and UNLOCK AI are reported under the same exact rule as ANSWER (or confidence is calibrated) and adapter commands pass through the existing detector. Thresholds are not lowered |

**None of these is presented as approved.**
