# I6: delivery contract proposal (Parts E and H)

Status: **PROPOSED** (OD-7 and OD-8). Agent 2 owns the coordinator, Agent 1 the transport, Agent 6
verification, and Agent 9 the reliability tests.

Executable form: `tests/agent5/models/deliveryJournal.ts` with 22 tests in
`tests/agent5/deliveryJournal.test.ts`. The I2–I5 `lifecycle.ts` model and its 21 tests are kept
unchanged.

## 1. Semantics

| ID | Item | Resolution |
|---|---|---|
| X-I5-1 | Agent 9 expects an upload after reconcile says "absent" | **J-1.** Absent → `needs-owner`. Never an upload. Agent 9's expectation should change. Owner replacement remains possible: the owner must accept the duplicate risk explicitly, and the original becomes `superseded` |
| X-I5-2 | Agent 9 expects a corrupted stored PDF to be re-rendered to the same bytes | **J-2.** Allowed only when no upload was ever started for the record, and the regenerated SHA-256 **and** length equal those bound at the first render. Refused while uncertain, after any started upload, and after an absent listing. A mismatch goes to the owner |
| D-16 | Terminal vocabulary | **OD-8.** Terminal: `delivered`, `abandoned`, `failed`, `superseded`. Never terminal: `uncertain`, `needs-owner`. Damaged bytes at attempt time → `needs-owner` (`stored-bytes-corrupt`) |
| D-23 | Cancelled delivery | **OD-1.** Cancelled before the transport, or cancelled with a definitive not-sent → `abandoned`, never resumed. Cancelled with an unknown outcome → `uncertain` |
| S6-I04b | Hash taken at first save, not at composition | The composition SHA is bound at compose time. The PDF SHA is bound at the **first** render, and different bytes for the same record are refused |
| S6-I05c | A self-declared idempotent port is trusted | **J-3.** The port's `guarantees` field is ignored |
| S6-I08 | Reconcile gets only the request key and title | **J-4.** "Present" needs request key, SHA-256 and byte length. A title-only match goes to the owner |
| S6-D06 | Reservation is in-memory only | **J-5.** An exclusive claim record with a lease, on ST-2 put-if-absent. An expired lease while `uploading` → `uncertain`, and it is never re-claimable |

## 2. States and edges

```
composed → rendered → claimed → uploading → delivered
                ↑         │           ├──→ uncertain → delivered (identity match)
                │         │           │            └→ needs-owner (absent, mismatch)
                └─────────┴── not-sent (definitive; ≤ 3, then failed)
needs-owner → rendered (exact regeneration) | abandoned (owner) | superseded (owner replacement)
cancel / lock: claimed or uploading with definitive not-sent → abandoned
```

## 3. Upload result validation

A result counts as `ok` only if all three match the record:

- `documentTitle` equals the record's title;
- `byteLength` equals the record's byte length;
- `sha256` equals the record's PDF SHA-256.

Anything else (`malformed`, `lost-confirmation`, a mismatch) is `uncertain`. A `not-sent` must be a
**typed** outcome that the transport only raises before any byte left. Agent 1 has to prove the
property physically (B3). Until then, the production coordinator should treat every transport error
as unknown.

## 4. Compatibility status at the I6 heads

| Check | Agent 2 `1793905` | Note |
|---|---|---|
| Absent never re-uploads | conforms (I5 combined tree: Agent 2 gives `needs-owner` where Agent 9 expected an upload, X-I5-1) | Agent 2 already conforms to J-1 |
| Corrupt bytes never uploaded or re-rendered | pass (a2 #36b/#36c no-upload and no-re-render assertions) | conforms; the state is `needs-owner` (OD-8) |
| Exact-checksum regeneration | not implemented | not required; the J-2 permission is optional |
| D-23 cancelled `composed` record resumed | **fail** (a2 #24b) | awaiting OD-1 |
| Self-declared idempotency ignored | **open** (S6-I05c per Agent 6) | |
| Positive identity reconcile | **open** (S6-I08, "unchanged in the coordinator") | needs Agent 1 metadata (P-UP-5) |
| Single-owner reservation | in-process: corrected (D-26, `a2polling` [D-26]); cross-process: **open** | cross-process needs ST-2 on disk |
| Agent 9 `0a87d1e` `recovery.test.ts` | unchanged; X-I5-1/2 still fail in the combined tree | no response from Agent 9 yet |

## 5. Positive and negative controls for the replacement behaviour (H)

| Case | Expected | Test |
|---|---|---|
| Damaged bytes before any attempt, exact re-render | regenerated, then delivered with the **same** bytes (positive) | [I6 X-I5-2] corrupted bytes before any attempt |
| Damaged bytes, non-deterministic re-render (different length) | refused-checksum → needs-owner | [I6 X-I5-2] different checksum |
| Damaged bytes, same length, different bytes | refused-checksum (the checksum alone decides) | same test, second half |
| Lost confirmation, then damaged bytes | refused-uncertain | [I6 X-I5-2] refused while uncertain |
| The same, after an absent listing | still refused-uncertain | same test |
| Damaged bytes found at attempt time | no upload; needs-owner; exact regeneration then delivers once | [I6 X-I5-2] at attempt time |
| Absent listing | needs-owner; no upload; no claim (negative) | [I6 X-I5-1] absent |
| Identity match | delivered (positive) | same test |
| Owner replacement without accepting the duplicate risk | refused | [I6 X-I5-1] owner replace |
| Owner replacement with it | new key and response id; original superseded; delivered once | same test |

Agent 9's historical tests stay as they are. I6 recommends Agent 9 changes:

- `recovery.test.ts:45`: assert `needs-owner` and 0 further uploads after "absent";
- `recovery.test.ts:87`: assert regeneration happens only with `uploadsStarted = 0` and a SHA match,
  and add the negative cases above.

This is advisory. Agent 9's files are not edited.
