# I5: owner decision package (Part A)

Agent 5, 2026-12-15. Starting checkpoint `33c3a1f`.

**Status: PROPOSED.** The six decisions below were proposed in the I5 assignment. The architecture, reference models and tests are built on them, but **none is final until the owner confirms it explicitly**. Each decision states:
- what the owner is asked to confirm;
- what changes if the owner rejects it;
- the evidence that is still missing.

Nothing in this package authorizes contract implementation, production storage activation, physical operations or branch merging.

| # | Decision | Recommended answer | Blocks | Reference evidence | Missing evidence |
|---|---|---|---|---|---|
| OD-1 | D-23 cancelled delivery | Never resume; abandon if not sent; preserve unknown; replacement only by a new owner-authorized request | P2 journal, delivery, CP1 | `lifecycle.test.ts` "I5 D-23" (4 tests); `a2polling.compat` [D-23 policy] | Agent 1 transport proof that a cancelled transport call can report `not-sent` reliably (B3) |
| OD-2 | Storage | Transactional versioned publication; current + 3 revisions; Windows-safe keys; fail-closed security state | P2, every persistent feature | `versionedStore.test.ts` (15); `store.compat` (13) | Windows publish primitive, flush and power-loss behaviour (Agent 1, Windows) |
| OD-3 | Notebook identity | Device-backed identity only; fingerprints may suppress, never activate | P3, P4, F01 activation | `contracts.test.ts` P3; `a2.compat` ext D3 | Agent 1 B1/B2: is the device document id stable across export, rename, restart and copy? |
| OD-4 | Unidentified LOCK | Conservative lock; recovery only at the PC; handwritten UNLOCK never overrides PC or exam locks | P4 | `activation.test.ts`; `contracts.test.ts` D4 | A10 recovery user experience; A6 sign-off |
| OD-5 | Tutoring defaults | Adaptive long-term default; safe hints first; progression only on explicit request or approved policy; never auto-reveal | P6, F03/F05/F26 | `contracts.test.ts` P6; `hintpolicy.compat`; `authorization.compat` | A6 sign-off on the unified policy; D-24, D-25, D-28 closure in Agent 2 |
| OD-6 | Local model context | 4096 tokens, provisional, for Qwen2.5 1.5B | P7, F02 | `contracts.test.ts` P7 | Agent 7 measurement on the target laptop; Agent 1 Ollama configuration |

---

## OD-1: D-23 cancelled delivery

**Ask the owner to confirm:**
1. A delivery pass that is cancelled never resumes automatically on a later pass.
2. If the transport demonstrably did not send anything (`not-sent`, or cancelled before the transport call), the record becomes `abandoned` (reason `cancelled` / `cancelled-not-sent`).
3. If the upload may have occurred, the record stays `delivery-unknown`. It is preserved for reconciliation and is never retried blindly. After a cancellation, even an owner "retry original bytes" decision is refused for that record.
4. A replacement response requires a **new explicit owner-authorized request**. Its key is `ledgerKey|replacement|<ownerAuthorizationId>`, so a single authorization can reserve at most one replacement (duplicate prevention through the ledger's reserve-if-absent).
5. A replacement is refused:
   - while the original is `delivery-unknown`, delivered or completed;
   - for an abandoned record whose attempt count shows that an upload may have reached the tablet.

**Current production behaviour (Agent 2 @ `6f586fc`, D-23):**
- An aborted pass leaves the record `composed`, and the next pass uploads it.
- Cancellation in the middle of an upload correctly ends in `delivery-unknown`.

**If rejected:** the alternative is "defer". A cancelled record stays `composed` and is delivered on the next pass after the lock and epoch are re-checked. The lifecycle model's `deliver` would then return to `composed` on a cancelled `not-sent`, and the four D-23 reference tests would change. Agent 6 should review the alternative, because it allows a response to appear long after the student cancelled it.

**Owners:** the journal is A2's; transport evidence (`not-sent` reliability) is A1's; A6 signs off.

## OD-2: Storage

**Ask the owner to confirm:**

1. **Publication.** Content is complete and flushed before publication. Publication is atomic and never overwrites. Every write is a compare-and-set against an expected revision. Each revision is integrity-checked: a header carrying key, revision, previous digest, kind, length and SHA-256.
2. **No silent overwrite.** A conflicting write fails visibly with `CONFLICT`. A damaged latest revision reads as `CORRUPT`, with no fallback to an older revision.
3. **Windows key safety (S6-C05).** Keys match `^[a-z0-9][a-z0-9_-]{0,127}$`, and the reserved device names (`con`, `prn`, `aux`, `nul`, `com0-9`, `lpt0-9`) are refused. The store re-validates every key and checks that the resolved path is strictly inside its namespace.
4. **Bounded resources.**
   - 64 KiB per structured record and 4 MiB per response PDF (both provisional, pending Agent 7). The size is checked before reading.
   - Snapshots: at most 20 per notebook. At the limit the store warns and stops taking new snapshots; it never deletes automatically.
5. **Revisions.**
   - Ordinary records keep the current revision plus up to **3** previous revisions, subject to a storage budget.
   - Learning-data classes (C5–C7: learning memory, conversation, study history) are rewritten with prior revisions purged at once (A6 S6-G10: retain = 1, or a mandatory `purgeOlder`).
   - Deleted learning data must not remain reachable through any historical revision.
6. **Security-critical state.**
   - A lock record never rolls back silently to unlocked. The lock epoch is also recorded as a monotonic high-water mark in a second record (the ledger), so an older lock revision exposed after power loss reads as locked (A6 SA-04).
   - The file and its directory are flushed before a lock is reported as written.
   - A corrupt or missing lock, identity, baseline or ledger record fails closed: the lock reads as locked, the ledger suppresses, delivery goes to needs-owner, and learning is disabled (A6 SA-03).
7. **Terms.**

   | Term | Meaning |
   |---|---|
   | Logical deletion | A tombstone revision makes a key read as `deleted`. |
   | Revision cleanup | Older revision files of a key are removed. For learning data this happens in the same operation as the deletion. |
   | Backups | Copies outside the store, such as an OS backup or a user copy. The application cannot delete them and must say so in the deletion confirmation. |
   | Forensic erasure | **Not claimed.** NTFS, SSD wear levelling and shadow copies may retain freed blocks. The product never says "securely erased" (A6). |

**Current state:**
- Agent 1 `be2bd55` has storage activation prepared but **disabled**.
- The memory mock still accepts path-like keys (D-21).
- I5 changes to the reference model:
  - `versionedStore.ts` now enforces the Windows-safe key rule (`isWindowsSafeKey`);
  - the default retention is documented and tested as current + 3.

**If rejected:**
- Retention other than 3: change `retain` in the model and the P2 `limits.retainedRevisions`. Nothing else changes.
- Rejecting the key rule: S6-C05 stays open and P2 cannot pass Agent 6's gate.

**Owners:** the store is A1's (Windows); classes and retention are A6's and A5's; A6 signs off.

## OD-3: Notebook identity

**Ask the owner to confirm:**
1. Identity is persistent evidence from the physical device:
   - the device document id, keyed per installation: `nb_` + HMAC-SHA-256(document id, installation secret), first 32 hex;
   - a device-provided page id.
2. Names, page positions and content fingerprints alone are **not** identity.
3. Content fingerprints, such as Agent 2's stroke-shape digest, may only **suppress**: a command whose shape was already claimed is a duplicate. They never make a command eligible.
4. Without reliable identity, automatic ANSWER activation is suppressed and the user is asked to clarify or recover. LOCK still locks.
5. A copied notebook is a new notebook. It receives a complete fresh baseline, and commands copied into it are never eligible.

**Evidence:**
- `a2.compat` ext D3 (D-22, open) shows the current failure: a copied notebook first seen after a complete sweep gets an empty baseline.
- Agent 1 B1/B2 will provide the physical evidence about document-id stability.

**If rejected (fingerprint identity allowed):**
- Copied pages and notebooks may be answered again (S6-D07).
- A6's acceptance case "copied ANSWER not answered again" would rely on the fingerprint alone.
- Agent 6 must re-review.

**Owners:** the device id is A1's; derivation is A2's; A6 signs off.

## OD-4: Unidentified LOCK

**Ask the owner to confirm:**
1. A confident `LOCK AI` with unknown identity locks immediately (conservative).
2. Recovery is an explicit, authorized procedure at the PC. The ambiguity is resolved by removing the command on the tablet, or by the owner confirming that exact command by its stroke digest. Then a new epoch starts, then a complete fresh baseline, then answers resume.
3. A handwritten `UNLOCK AI` never overrides a PC lock or an exam lock.
4. There is no generic "ignore". Recovery cannot bypass an active PC or exam lock, nor an incomplete baseline.

**If rejected:** a handwritten UNLOCK could clear an unidentified lock. Agent 6's S6-D03/D04 gate cannot pass.

**Owners:** A2; the PC surface is A1's; the user experience is A10's; A6 signs off.

## OD-5: Tutoring defaults

**Ask the owner to confirm:**
1. The long-term default is **adaptive**. A new learner starts with safe hints.
2. Progression (hint → step → full solution) happens only on an explicit request (ANSWER again with a request for the full solution) or under a policy the owner has approved.
3. Withheld solutions are never revealed automatically: not by attempt count, by time, by a memory turn, or by a later prompt.
4. A hint response is never empty. When everything is withheld, a useful generic hint is shown.

**Evidence (I5 Part D):**
- Agent 4 `839c16f` and Agent 3 `8cf7f09` pass every hint class tested.
- Agent 2's policy still fails D-24, D-25 and D-28.
- Agent 2's default `DEFAULT_PREFERENCES` is already adaptive with hints first.

**If rejected (full answer by default):** hint modes become opt-in, and the leak defects matter only in those modes. The defects stay open.

**Owners:** policy A4; content A3; composition A2; A6 sign-off is mandatory.

## OD-6: Local model context

**Ask the owner to confirm:**
1. `num_ctx = 4096`, sent explicitly, provisional for Qwen2.5 1.5B.
2. 512 output tokens reserved; input budget 3,520 tokens.
3. Input over the budget is **refused, never truncated** (A6 O-21). The user sees `insufficient-context`.
4. Memory thresholds stay as set (A7): at least 1,000 MB available to start a heavy stage, cancel below 500 MB.

Final approval depends on Agent 1's Ollama configuration and Agent 7's measurement on the target laptop.

**If rejected (larger window):** Agent 7 must measure memory headroom first. A7: "Never raise num_ctx for the 1.5B model without measuring".

**Owners:** contract A2; configuration A1; measurement A7.

---

## What the owner is NOT asked to decide here
- Contract implementation, branch creation and merge order: see I5-INTEGRATION-BRANCH-PROPOSAL.
- Any physical operation, firmware change, wireless contact or native document write: see I5-AGENT11-REVIEW. None of these is authorized.
