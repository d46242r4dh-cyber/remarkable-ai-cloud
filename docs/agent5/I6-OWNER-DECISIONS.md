# I6: consolidated owner decision package (Part A)

Status: **PROPOSED**. Nothing here is approved. Every recommendation stays a proposal until the owner
decides through the coordination conversation. No shared contract is changed by this document.

Inputs reconciled (read-only, at these heads):

| Source | Head | Items |
|---|---|---|
| Agent 5 I5 | `c69b677` | OD-1..OD-6, X-I5-1, X-I5-2, D-16 vocabulary |
| Agent 6 | `e00c4ad` | C-S3-1..C-S3-6 (`docs/agent6/S3-CORRECTION-REQUIREMENTS.md`), S6-D04b, D08, I04b, I05c, I08, D06 |
| Agent 8 | `90d80f0` | `LOCK-UNRESOLVED-PROPOSAL.md`, decimal comma (`MATHS-AMBIGUITY-CATALOGUE.md`) |
| Agent 4 | `4e74927` (incl. `b9eef59`, `d8713f6`) | learning storage (`src/study/INTEGRATION.md`, `casStorage.ts`), intentional flashcards, P6 adapter |
| Agent 11 | `59772f5` | A11→A5-1..3, search v2 index namespace question |
| Agent 7 | `2f9dbc7` | C7-E1..E4, context budget |

Direction applied throughout, as the assignment asks: conservative authorization, non-destructive
storage, durable lock security, explicit memory permissions, no blind delivery retries.

## 1. Summary table

The old IDs are kept. Where one decision answers several items, they are grouped, and the
cross-reference columns show every source ID that it closes.

| # | Decision | Recommended answer | Closes / answers | Blocks | Executable evidence |
|---|---|---|---|---|---|
| OD-1 | Cancelled delivery (D-23) | Unchanged from I5: never resume, abandon if provably not sent, keep an unknown outcome, replacement only through a new owner-authorized request | D-23, OD-1 | P2 journal, CP1 | `lifecycle.test.ts` (I5 D-23); `deliveryJournal.test.ts` cancellation cases |
| OD-2 | Storage protocol | Versioned publication, revision-id CAS, put-if-absent bound to a generation, durable deletion generations, per-class retention, explicit repair (§3) | OD-2, C-S3-2, C-S3-3, S6-D06/D06b (on disk), Agent 4 A1/C4 | P2 production storage, F27/F29 persistence | `storeContract.test.ts` (17); `versionedStore.test.ts` (15) |
| OD-3 | Notebook identity | Per-installation keyed identity; device ids only; fingerprints suppress only; missing or duplicate ids fail closed (§4) | OD-3, A11 `pageId` question | P3, P4, F01, F06 search index | `identity.test.ts` (13) |
| OD-4 | Ambiguous and unidentified LOCK | Adopt Agent 8 `lock-unresolved` as a **lock**, with `needsOwner: 'unresolved-lock'`; LOCK applied whenever seen, including baseline and first look; no expiry; recovery only by a clean UNLOCK AI in AI Control or at the PC (§5) | OD-4, S6-D04b (R-ACT-4), A8 P1–P8 | P4, B5 | `activation.test.ts`; `contracts.test.ts` D4; I6 polling cases (I6-ACTIVATION) |
| OD-4b | Lock epochs | Monotonic epochs with a separately stored high-water mark; a record below the mark is locked (§5) | C-S3-1, S6-D08 (R-ACT-5) | B5 | `storeContract.test.ts` [I6 lock] |
| OD-5 | Tutoring defaults | Unchanged from I5, plus: producer-side role classification required; the structural hint rule is acceptable as a safety floor (§6) | OD-5, D-24, D-25, D-28, #19 trade-off | P6, F03/F05/F26 | `hintpolicy.compat` (21); `a2study.compat` |
| OD-6 | Local model context | 4,096 tokens, provisional; input budget 3,520 tokens; `num_predict` 512 (Agent 7 figures) | OD-6 | P7, F02 | `contracts.test.ts` P7 |
| OD-7 | Delivery uncertainty (new) | An absent listing never authorizes re-upload; regeneration only with definitive not-sent evidence **and** an exact SHA-256 match; never while uncertain; self-declared idempotency ignored; "present" needs request key + SHA-256 + byte length (§7) | X-I5-1, X-I5-2, C-S3-6, S6-I04b, I05c, I08 | P2, B3, B5 | `deliveryJournal.test.ts` (22) |
| OD-8 | D-16 terminal vocabulary (new) | Terminal: `delivered`, `abandoned`, `failed`, `superseded`. Non-terminal: `uncertain`, `needs-owner`. Damaged bytes found at attempt time end in `needs-owner` (reason `stored-bytes-corrupt`), which is Agent 2's current behaviour (§8) | D-16 vocabulary, a2 #36b/#36c | P2 | `deliveryJournal.test.ts` D-16 cases |
| OD-9 | Memory and intentional flashcards (new) | Adopt C-S3-4: the memory switch governs automatic memory; an explicitly saved deck persists with memory off; nothing is saved automatically while memory is off; delete-all removes both and says so. **Additional recommendation:** no automatic deck persistence while memory is on either, unless the owner opts in separately (§9) | C-S3-4, Agent 4 `service.ts:489` | F27, F29 | (Agent 4/6 tests; Agent 5 reference only for deletion, `storeContract.test.ts`) |
| OD-10 | Evidence labels (new) | Adopt the C-S3-5 categories as the shared vocabulary. Map Agent 2 display labels and Agent 3 categories to them. `check-failed` must always be visible (§10) | C-S3-5, D-29 label part, F15b | B5 answer display | `a3science.compat`; G tests in I6-ACADEMIC |
| OD-11 | Decimal comma and look-alikes (new) | A result-changing reading (for example `0,5` vs `0.5`) gets a clarification that shows both readings. It is never a silent choice and never a bare "unsupported" (§11) | A8 catalogue line 18/34/66 | F01/F02 maths | (proposal; Agent 3 test pending) |
| OD-12 | Advanced feature data (new) | A search index is a P2 namespace keyed by P3 `pageKey`, under learning data, opt-in per notebook, removed by opt-out and delete-all. `aiProcessingAuthorized` stays false on results (§12) | A11→A5-1, SEARCH-V2 §4 | F06, F11 | (Agent 11 prototype tests) |

## 2. What changed since I5

- OD-1, OD-5 and OD-6 are unchanged in substance.
- OD-2 and OD-3 are now exact interfaces with executable reference models (new in I6).
- OD-4 now adopts Agent 8's proposal. It is split from the epoch rule (OD-4b = C-S3-1).
- OD-7 to OD-12 are new. They collect decisions that I5 spread over the defect register and the
  coordination notes.

## 3. OD-2 storage (C-S3-2, C-S3-3, Agent 4)

The exact interface is in `I6-CONTRACT-STORAGE.md`. Points the owner decides:

1. **Key rule (C-S3-2).** `^[a-z0-9][a-z0-9_-]{0,127}$`, plus a refusal of the Windows reserved base
   names. Agent 6 verified the rule against the proposal fixture.
   - Inconsistency to correct (Agent 4): `PROPOSED_KEY_PATTERN = /^[A-Za-z0-9_.-]{1,128}$/` in
     `src/study/contractAdapters.ts:61` allows uppercase letters and dots.
2. **Deletion terms (C-S3-3), adopted verbatim:**
   - *logical deletion*: the key reads as deleted;
   - *revision cleanup*: older revisions are removed;
   - *backup retention*: owner-made copies are not reached;
   - *forensic erasure*: never promised.

   The reference model applies revision cleanup to every class on deletion, and also removes the
   store's own backups. Learning namespaces purge revisions on delete-all.
3. **Retention by class.**
   - Revisions: ledger, lock and preferences keep the current revision + 3; learning, memory and
     transient data keep only the current revision (C-S3-3, H-31).
   - Store backups: ledger 8, lock 4, learning 4, preferences 2, memory 0, transient 0.
   - Publication is non-destructive: a new revision is created before an old one is removed.
   - Deletion and redaction remove content, including the store's own backups.
4. **Repair.** Repair is explicit and owner-authorized. It restores a backup only from the current
   generation, so it never brings back deleted data.

## 4. OD-3 identity

The exact interface is in `I6-CONTRACT-IDENTITY.md`. The owner decides whether the I-1..I-9 rules
become P3.

There is one open fact, which only Agent 1 can establish: does the physical export carry stable page
ids? Until Agent 1 verifies it, the contract fails closed (`unidentified`) when page ids are missing.
That is safe, but **it would block all answers** if the export has no page ids. The owner should know
that F01 depends on this fact.

## 5. OD-4 / OD-4b locks

Recommended combined rule:

| Situation | Result |
|---|---|
| Clean `LOCK AI` (≥ 0.9) anywhere: first look, after unlock, baseline, failed neighbours | **lock** (R-ACT-4: LOCK is never consumed as baseline) |
| Plausible `LOCK AI` (0.5 ≤ c < 0.9), or no confidence reported, and not a certain non-command | **lock**, `needsOwner: 'unresolved-lock'`, owner notice (Agent 10 owns the wording) |
| Certain non-command (printed PDF text; prose, a table or a quote on a fully covered and identified page; already-claimed strokes) | not a lock; audit-logged as discarded (A8 P8) |
| A later re-read without a lock | does **not** clear an unresolved lock (no expiry) |
| Unknown or ambiguous `UNLOCK` | nothing happens |
| Lock record below the high-water mark, missing after a lock existed, or corrupt | **locked** (OD-4b) |

- Over-locking is fixed with a better recognizer, never with a lower threshold (A8 P7).
- Struck-through `LOCK AI` (A8 P6) stays an **open owner question**. Recommendation: treat it as
  unresolved (lock) until Agent 8 has a measured detector.

## 6. OD-5 tutoring: the structural hint rule

Agent 2 `1793905` added `hintProblem`: a generated hint may not introduce a number that is not in
the question (except 0, 1, 2 and −1).

- **Effect:** it closes the D-19 new-value leak and the D-28 cases with an explicit `x = 4`.
- **Cost:** it withholds useful hints such as "Divide 14 by 7 first." (`a2study.compat` #19, which
  passed at `3157df8`).

Classification: a **contract trade-off, not a leak**. Safety holds: the replacement is the non-empty
standard hint.

Recommendation: accept the structural rule as the safety floor until producer-side classification
exists. Then allow intermediate values that the producer marks as derived steps, and that the
classifier confirms do not equal or imply a final answer.

The historical #19 assertion is kept unchanged. It now records the cost.

## 7. OD-7 delivery uncertainty

The exact rules J-1..J-5 are in `I6-CONTRACT-DELIVERY.md`.

- X-I5-1: Agent 9's expectation of an automatic upload after "absent" contradicts C-S3-6.
  Recommendation: Agent 9 updates that expectation.
- X-I5-2: Agent 9's re-render of a corrupted PDF is compatible **only** when no upload was ever
  started for the record, and the re-rendered SHA-256 equals the SHA-256 recorded at the first
  render.

## 8. OD-8 D-16 vocabulary

The reference I4 expectation (`failed` for damaged bytes before any attempt) and Agent 2
(`needs-owner`) differ only in vocabulary. Both upload nothing and re-render nothing.

Recommendation: `needs-owner`, because the owner sees it and can authorize exact regeneration
(OD-7). The I4 historical assertion stays in `a2.compat` #36b/#36c as a recorded difference. The I6
journal model uses `needs-owner`.

## 9. OD-9 memory and flashcards

Agent 4 today:

- persists cards automatically when memory is on (`save === undefined && enabled`);
- stores an explicitly saved deck when memory is off.

C-S3-4 accepts the second. The first is a policy question: "memory on" was granted for automatic
learning records, not for decks.

Recommendation: decks persist only through an explicit save action, whatever the memory setting is.
That is the more conservative reading of "explicit memory permissions".

The owner chooses between:

- (a) C-S3-4 as written;
- (b) C-S3-4 plus explicit save only (recommended).

## 10. OD-10 evidence labels

Shared categories (C-S3-5): `independently-checked`, `rule-based`, `approximate`, `curated`,
`unverified-ai`, plus the visible state `check-failed`.

Proposed mapping:

| Agent 3 `category` / `label` | Agent 2 display kind | Shared category |
|---|---|---|
| `exact` / `verified-exact`, `checked` / `verified-checked` | `engine-verified` | `independently-checked` |
| `rule-based`, `numerical-evidence` / `numerically-consistent` | `engine-unverified` | `rule-based` |
| `approximate` / `approximate` | suffix "includes rounded or approximate values" | `approximate` (combinable with the above) |
| `curated` | `curated` | `curated` |
| `unverified`, `suspected` | `general-knowledge` | `unverified-ai` |
| `failed` / `failed` | `check-failed` | visible state `check-failed` |
| `unsupported`, `domain-undefined` | `no-result`, `undefined-result` | no category (no answer) |

D-29 shows why the mapping needs a further rule. A checked calculation of the **wrong model** is
labelled `verified-checked`. A label must refer to the model the question asked for (I6-ACADEMIC).

## 11. OD-11 decimal comma

- Agent 8 classes `0,5` as result-changing and asks for a clarification.
- Agent 3 currently rejects a comma inside an expression as `unsupported`. That is safe (no wrong
  answer) but not helpful.

Recommendation: a clarification that shows both readings, and never a silent choice. Locale
inference is not allowed to decide alone.

## 12. OD-12 advanced feature data

See `I6-ADVANCED-INTEGRATION.md`. The index lives in Agent 1's storage. It is classed as learning
data (C-S3-3 deletion terms apply) and keyed by P3 `pageKey`.

## 13. Not asked here

- Physical experiments, firmware, wireless contact, native document writes. None is authorized.
- Model downloads.
- Production merges and the creation of an integration branch.
