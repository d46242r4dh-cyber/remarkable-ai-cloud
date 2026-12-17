# Upload and reconciliation security (S2 section E)

**Reviewed:**
- Agent 2 `src/ai/delivery.ts` at `4cabfb6`: the delivery coordinator.
- Agent 5 K-3 to K-6 (`I2-CONTRACT-SPEC.md` at `35ddea7`) and the reference model `tests/agent5/models/lifecycle.ts`.
- Agent 1 `src/contracts/device.ts` (`UploadRequest`, `UploadResult`).

`src/ai/delivery.ts` is byte-identical at Agent 2 `6f586fc` (latest head at the end of S2), and every result below was re-run there.

**No physical upload was performed.** Every scenario uses a simulated, deliberately **non-idempotent** tablet (`tests/security/agent6/delivery.test.ts`). It keeps one document per successful write and supports these modes:
- `ok`;
- `not-sent`;
- `lost-confirmation`: the document is stored but the reply is lost;
- `ambiguous-not-stored`: the outcome is unknown and nothing was stored;
- `hang`.

## 1. Principles checked

| Principle | Agent 2 coordinator (`4cabfb6`) | Agent 5 lifecycle model (`35ddea7`) |
|---|---|---|
| Stable `responseId` independent of content | `requestKey` (ledger key) used as the id | `responseId = 'rsp_' + sha256('response-v1\|' + ledgerKey)[0..32]`; tested to depend only on the ledger key |
| Separate content hash | **None stored** (S6-I04) | `contentHash` separate; tested |
| Original bytes reused | Stored PDF reused; **re-rendered if the stored copy is missing, even after an attempt** (S6-I06) | Never re-rendered after an attempt; missing or corrupt bytes → needs-owner (tested) |
| Unknown outcome is conservative | Held as `delivery-unknown`; never re-sent without reconciliation (tested: lost confirmation, crash, cancellation, ambiguous) | Same (tested) |
| Lock-epoch authorization | Lock checked once per pass, before each entry; **not after `reconcile()` returns** (S6-I01b) | `locked === false && epoch === entry.epoch` re-checked at every move to `delivery-pending`; epoch change abandons even after an owner retry (tested) |
| Cancellation | Abort during upload → unknown (tested) | Abort before the transport call → abandoned; after → unknown (tested) |
| Explicit reconciliation | `reconcile()` → `absent` → **automatic re-upload** (S6-I05) | `absent` is not evidence: → needs-owner (tested) |
| No blind retry | Only `uploadOutcome === 'not-sent'` retried, bounded, same bytes (tested) | At most 3 not-sent retries |
| No reliance on physical idempotency | Retries an unknown only if `port.guarantees.idempotentUploads === true`, a value the port declares about itself | Never assumes idempotency (`NonIdempotentTablet`) |
| Cross-process exclusion | `running` flag per instance only (S6-D06) | Out of model scope; K-1 CAS required |

## 2. Adversarial scenarios and results

**Result columns:**
- **Inv:** invariant passing today.
- **TODO:** open finding, the test fails for the stated reason.
- **Model:** passes against Agent 5's reference model.

| # | Scenario | Expected | Agent 2 result | Model result |
|---|---|---|---|---|
| U-01 | Tablet stores the PDF, confirmation lost | One copy; state unknown; never re-sent, after `recover()` too, or by a new coordinator | **Inv** (1 copy) | **Model** pass |
| U-02 | Ambiguous error, nothing stored | Still unknown; no blind retry | **Inv** (0 copies, unknown) | — |
| U-03 | Crash with the entry left in `delivery-pending` | Becomes unknown; not re-sent | **Inv** | **Model** pass |
| U-04 | Abort during the upload call | Unknown, not "not sent" | **Inv** (1 copy) | **Model** pass (before call → abandoned) |
| U-05 | Definite `not-sent` failures | Retried with identical bytes, bounded | **Inv** (2–3 attempts, identical bytes) | Pass |
| U-06 | AI locked while an entry is unknown | Neither reconciled nor uploaded | **Inv** | Pass |
| U-07 | Owner chooses "abandon" | Final; never uploaded later | **Inv** | Pass |
| U-08 | Lost confirmation, then an immediate listing that does not show the document yet | Never auto re-uploaded | **TODO S6-I05**: 2 copies on the tablet | **Model** pass (→ needs-owner) |
| U-09 | Stored PDF altered on disk (valid `%PDF-` header) | Never uploaded; owner informed | **TODO S6-I04**: 2 distinct byte sets uploaded | **Model** pass (→ needs-owner) |
| U-10 | Two coordinators (two processes) over one store | One upload | **TODO S6-D06**: 2 copies | Out of scope (needs K-1 CAS) |
| U-11 | Lock applied while `reconcile()` is in flight, reconcile returns `absent` | No upload | **TODO S6-I01b**: 1 upload | **Model** pass (epoch re-check) |
| U-12 | Epoch changes, then the owner authorizes a retry | Abandoned; nothing uploaded | — | **Model** pass |
| U-13 | Stored PDF deleted after an attempt | Owner decision; no re-render | Re-renders (S6-I06, by reading; deterministic renderer → usually identical bytes) | **Model** pass |
| U-14 | Transport returns `{status:'weird'}` or a different `requestKey` | Treated as unknown | Treated as delivered (S6-I07, by reading) | — |
| U-15 | Two responses for the same page in the same minute: identical titles; reconcile by title | Not confused | Reconcile receives only `{requestKey, title}`. If Agent 1 matches on title, the second response is reported `present` and lost (S6-I08, potential) | — |

## 3. New and updated findings (S2)

- **S6-I05** (updated): Low → **Low-Medium**, **Reproduced** (U-08). Agent 2's coordinator re-uploads after `reconcile()` returns `absent`, which contradicts K-4 rules 4 and 6. On a non-idempotent tablet that produces a duplicate response document. Owner Agent 2; the rule is Agent 5's. **Awaiting contract decision** (adopt K-4).
- **S6-I01b** (new sub-case of S6-I01): Medium, Reproduced (U-11). The lock is not re-read between `reconcile()` and the upload.
- **S6-I04** (updated): Low, now **Reproduced** (U-09) rather than potential.
- **S6-D06** (updated): Low, now **Reproduced** with two coordinators (U-10).
- **S6-I06** (new): Low, CD (by reading). Re-render after an attempt when the stored PDF is missing. With a renderer change between attempts, the tablet could receive two different documents for one response. Fix: K-5, needs-owner.
- **S6-I07** (new): Low, CD (by reading). `uploadPdf` results are not validated. Fix: require `status ∈ {uploaded, already-present}` and `requestKey === key`; otherwise unknown.
- **S6-I08** (new): Low, PR. Reconciliation by title is ambiguous. Fix: Agent 1's upload embeds the stable `responseId` in a field the listing returns (document metadata or a fixed title suffix such as `· rsp_ab12cd34`), and reconciliation matches on that, never on the human title alone. "Present" must also check the size, and where available the hash.

## 4. Acceptance requirements for B3 (Agent 1 transport plus Agent 2 coordinator)

1. **UP-01:** K-4 adopted. `unknown` and `absent` after an attempt go to `needs-owner`. No automatic re-upload unless physical tests P-UP-2 establish a reliable listing-consistency bound and the owner approves an explicit policy.
2. **UP-02:** the lock and epoch are re-read immediately before every transport call, including after reconciliation (S6-I01, I01b).
3. **UP-03:** the content hash is stored at composition and verified before every attempt. A mismatch, or missing bytes after an attempt, goes to `needs-owner` (S6-I04, I06).
4. **UP-04:** cross-process exclusion: the move from `delivery-pending` to `uploading` is a K-1 `compareAndSet` (S6-D06).
5. **UP-05:** strict result validation (S6-I07).
6. **UP-06:** reconciliation by stable `responseId`, not by title (S6-I08).
7. **UP-07:** the upload title is a fixed pattern with no notebook text (S1 G-U1). The folder is only `AI Responses`. No overwrite. Agent 1's network guard adds exactly one write endpoint through the template and experiment process.
8. **UP-08:** never claim physical idempotency. `idempotentUploads` stays `false` until a physical experiment proves it, with synthetic notebooks only, and the owner records it.
9. **UP-09:** every state change is written (C4 operational record) before the action it authorizes. A crash at any point leaves either "not attempted" or "unknown", never "delivered" without evidence.
10. **UP-10:** diagnostics record ids, states, sizes and hashes only, never response text.

The tests in `delivery.test.ts` are written against the coordinator's public interface. They will run unchanged on the integration branch and against Agent 1's transport through `DeliveryPort`.

## 5. S3 adversarial delivery cases (found at Agent 2 `6f586fc`; re-verified at `3157df8`)

`delivery.test.ts` (S3 block) and `activationAdversarial.test.ts`. No real upload was performed; all transports are stubs.

| Scenario | Result | Status |
|---|---|---|
| `reconcile()` throws | stays `unknown`, 1 copy | invariant |
| `reconcile()` returns `'maybe'` | 1 copy | invariant |
| Lock during the upload call | not delivered after unlock | invariant |
| Delayed listing: absent, absent, present | 2 copies at `6f586fc`; **1 at `3157df8`** | S6-I05b verified |
| Port declares `idempotentUploads: true` (not proven) | trusted → **2 copies** (still at `3157df8`) | S6-I05c TODO |
| Stored PDF missing after an attempt | re-rendered at `6f586fc`; owner-held at `3157df8` | S6-I06 verified |
| `uploadPdf` returns `{status:'weird'}` | accepted at `6f586fc`; rejected at `3157df8` (valid twin delivered) | S6-I07 verified |
| Reconcile input | only `requestKey`, `title` (still at `3157df8`) | S6-I08 TODO |
| Another valid PDF saved before the first attempt | uploaded (still at `3157df8`: the hash is taken at first save) | S6-I04b TODO |
| Two coordinators (two processes, same storage) | 2 uploads at `6f586fc`; 1 at `3157df8` (in-memory atomic `putIfAbsent`) | S6-D06b verified; disk depends on K-1 |
| Lock during reconciliation, then unlock | delivered at `6f586fc`; not at `3157df8`, even after an owner release | S6-I01b verified |
| Lock during response persistence | delivered at `6f586fc`; not at `3157df8` | S6-I01e verified |
| Stale epoch (lock and unlock during generation) | composed and delivered at `6f586fc`; abandoned at `3157df8` | S6-I01c verified |

**Rules restated for B3 and B5 (R-DEL-1..6):**
- Bytes are immutable once claimed, with SHA-256 recorded in the ledger.
- No re-render after an attempt.
- An unknown outcome is resolved only by the owner or by a positive identity match. **An absent listing never authorizes a re-upload.**
- Idempotency is never assumed from a port's self-description.
- Every upload, and every action on a reconcile result, re-checks the current lock epoch.
- One coordinator per storage, via a lease.

The physical P-UP-5 (identity fields preserved) is added to [PHYSICAL-ACCEPTANCE-PLAN.md](PHYSICAL-ACCEPTANCE-PLAN.md).
