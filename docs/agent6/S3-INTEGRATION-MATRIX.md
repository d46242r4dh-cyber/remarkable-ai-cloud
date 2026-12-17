# S3 integration security matrix (Agent 6)

**Heads:**
- main `ed69d20`;
- A1 `be2bd55`, A2 `3157df8`, A3 `03a3231`, A4 `0b4ae66`, A5 `3821dcb`;
- A7 `2f9dbc7`, A8 `f6d0940`, A9 `a6ec2e0`, A10 `7564e67`, A11 `d2cc2a6`.

"Verified" = Fix independently verified: the TODO fails at the old commit and passes at the new one, with a non-vacuity twin, and is now an invariant.

Requirement IDs (R-…, C-S3-…) are defined in [S3-CORRECTION-REQUIREMENTS.md](S3-CORRECTION-REQUIREMENTS.md). Physical tests (P-…) are in [PHYSICAL-ACCEPTANCE-PLAN.md](PHYSICAL-ACCEPTANCE-PLAN.md). Physical tests are proposals; each batch needs the owner's authorization and Agent 1's budgets.

**Blocking key:**
- **B2**: isolated PDF download and export to local storage (Agent 1 only).
- **B3**: upload experiment.
- **B4**: change detection and watcher.
- **B5**: physical end-to-end AI.
- **AI-1**: first call to the local model.
- **LS**: learning data in production storage.
- "—" means not blocking.

## 1. Matrix

| Finding | Agent | Latest reviewed | Required correction | Required acceptance test | Status | Blocking | Contract dependency | Independent evidence | Physical verification |
|---|---|---|---|---|---|---|---|---|---|
| D01 (+c) | 2 | `3157df8` | R-ACT-1, R-ACT-2 | `acceptance` steps 4–8; `activation` D01; `activationAdversarial` D01c | **Verified** | — | — | fail at `6f586fc` → pass, with a new-ANSWER twin | P-AC-1, P-AC-2 (B5) |
| D02 (+b) | 2 | `3157df8` | R-ACT-2 | `activation` D02, D02b | **Verified** | — | — | fail → pass; swept-notebook twin | P-AC-3 |
| D03 | 2 | `3157df8` | R-ACT-3 | `activation`, `acceptance` | **Verified** | — | — | fail → pass | P-AC-6 |
| D04 / D04b | 2 | `3157df8` | R-ACT-4 | `activationAdversarial` D04b | D04 verified; **D04b Open** | B5 | Agent 5 `recoveryStep` | D04b still fails: explicit `baseline()` does not apply LOCK AI | P-AC-5 |
| D08 | 2 / 1 / 5 | `3157df8` | R-ACT-5, R-A1-4 | `activationAdversarial` D08 | **Open** | B5 | **C-S3-1** | restored record → 1 LLM call | none (mock suffices) |
| I01 (+b, c, e) | 2 | `3157df8` | R-ACT-1 | `acceptance`; `activation`; `delivery` I01b; `activationAdversarial` I01c, I01e | **Verified** | — | — | fail → pass; same-epoch twins deliver once | P-AC-7, P-AC-8 |
| D06 (+b) | 2 / 1 | `3157df8` | R-DEL-5 | `delivery` D06; `activationAdversarial` D06b | **Verified (in-memory CAS)** | LS / B5 needs on-disk CAS | K-1 atomic `putIfAbsent` | exactly 1 copy | P-ST-5 |
| I02 | 2 | `3157df8` | R-DEL-6 | `activation` I02 (assertion added) | **Verified** | — | — | good entry delivered | none |
| I03 | 2 | `3157df8` | refused transition uploads nothing | test to be added | Fix reported | B5 | — | none yet | none |
| I04 / I04b, I06 | 2 | `3157df8` | R-DEL-1 | `delivery` I04, I06; I04b | I04, I06 verified; **I04b Open** | B3 (if A2 code), B5 | ledger digest at composition | I04b: substitute saved first is uploaded | P-UP-1 |
| I05 (+b) / I05c | 2 / 5 / 1 | `3157df8` | R-DEL-2 | `delivery` I05, I05b; I05c | I05, I05b verified; **I05c Open** | B3, B5 | **C-S3-6 (K-4)** | I05c: self-declared idempotent port → 2 copies | P-UP-2, P-UP-3, P-UP-4 |
| I07 | 2 | `3157df8` | R-DEL-3 | `delivery` I07 | **Verified** | — | result shape | valid-result twin delivered | none |
| I08 | 2 / 1 | `3157df8` | R-DEL-4 | `delivery` I08 | **Open** | B3 design, B5 | identity fields | reconcile gets title only | P-UP-5 (new, S3) |
| E01 (+c) | 2 | `3157df8` | R-AI-1 | `activation` E01; `localAi` E01c | **Verified** | — | — | rejects `timeout` within 250 ms | P-AI-6 |
| E02 (+c, d, e) | 2 (+1) | `3157df8` | R-AI-2, R-A1-2 | `activation`; `localAi` E02e | **Verified (synthetic)**; Awaiting physical verification | AI-1 (P-AI-4) | — | 38 tokens and look-alikes neutralized; text kept | P-AI-1..4 |
| E07 | 2 / 1 | `3157df8` | R-ACT-6, R-A1-3 | `localAi` E07; B4 watcher test | **Open (potential)** | B4 design, B5 | response marker | `ANSWER` line in response document | P-AC-10 (new, S3) |
| E03 | 2 / 1 | `3157df8` | stable notebook key for conversation memory | integration test R-05 | Open | B5 | notebook identity | reading | none |
| H01 | 2 | `3157df8` | — | `activation` H01 | **Verified** | — | — | PDF produced, no NaN | none |
| G01 | 4 | `0b4ae66` | done in-process | `study` G01* invariants | Fix independently verified | — | — | 16 fail at `06c240d` → 0 | none |
| G02, G12 | 4 | `0b4ae66` | R-A4-2 | `study` G12 | **Verified** (`5b12d05`) | — | — | purge on read; in-retention control kept | P-ST-7 |
| G03–G08 | 4 | `0b4ae66` | — | invariants | Fix independently verified | — | — | as G01 | none |
| G09 (+c) | 4 | `0b4ae66` | R-A4-3 | `study` G09, G09c | **Verified** for all tested cases; inherent limit accepted | — | — | 16 of 16 withheld; negative controls released | none |
| G10 (+b) | 5 → 1 / 4 | `3821dcb` | R-A1-1 | `storage` G10b | Awaiting contract decision | LS | **C-S3-3** | removed value in old revisions | P-ST-7 |
| G11 | 4 / 1 | `0b4ae66` | R-A4-1, R-A1-1 | `study` G11, G11b | Open | LS | K-1 CAS | cross-process survival, 1 of 2 cards | none |
| C05 (+b, c) | 5 → 1 | `3821dcb` | R-A1-1 | `storage` C05, C05b, C05c | Proposal fixture **verified**; approval and Agent 1 implementation pending | LS; agent namespaces in production | **C-S3-2** | reserved names accepted | P-ST-6 |
| C01, C02, C04 | 1 | `be2bd55` | S2 requirements unchanged | `STORAGE-ACCEPTANCE` P-ST-* | Open / Awaiting physical verification | B2 (production storage) | — | reading | P-ST-1..6 |
| B01–B03 | 1 | `be2bd55` | S2 requirements | `device` B01–B03 | Open | B4 | — | TODOs fail | B4 polling |
| B05 | 1 | `7761b9c` | done | documentation | Fix independently verified | — | — | code check | — |
| F03–F14 | 3 | `03a3231` | S2 requirements | `science` invariants | **Verified** (F03–F06, F08, F10, F14); F07, F09, F11–F13 Fix reported | — | — | 9 fail at `73596a9` → pass, with twins | none |
| F15 (+b) | 3 / 5 | `03a3231` / `3821dcb` | §6 of corrections | `science` F15; `contractFixtures` F15b | F15 **verified**; F15b Awaiting contract decision | B5 | **C-S3-5** | domain check labelled unverified | none |
| K01 | 1 | `ed69d20` | shared boundary test | `repository` (compensating) | Open, compensated | — | — | 10 invariants on all heads | none |
| K02 | 1 / owner | all | R-A1-5 | procedural | Open | — | — | — | none |
| K06 | 1 | `ed69d20` | case-insensitive profile paths; `/home/`, `/Users/`; JWT and Bearer rules | `repository` K06 | Open | committing owner-PC output | — | 5 synthetic shapes missed | none |
| K05 | 7 | `2f9dbc7` | R-A7-1 | review and privacy scan | Open (partly mitigated) | committing results from the owner's PC | — | reading | none |
| Learning policy | 4 | `0b4ae66` | R-A4-4 | policy test after decision | Awaiting contract decision | LS (F27, F29) | **C-S3-4** | explicit save with memory off stores the deck | none |

## 2. Minimum safe conditions per milestone

The guiding rule: **do not block what a finding cannot affect.** None of Agent 2's activation or delivery findings can affect B2, because B2 runs none of Agent 2's code.

### B2: isolated PDF download and export (Agent 1)

**Not blocked by any open Agent 2, 3 or 4 finding.** Required:
1. The owner explicitly authorizes the E2 batch, and the request budgets are Agent 1's as documented (`docs/E2-PROCEDURE.md`, `be2bd55`). Agent 6 does not change budgets or RAM thresholds.
2. `PHYSICAL_EXPERIMENTS_ENABLED` and `PRODUCTION_STORAGE_ENABLED` are each switched by a separate reviewed change, and only for the batch.
   - The download path stays limited to the sequence-bound `pdf-download` experiment policy.
   - The production policy keeps no download template.
3. `scripts/checkStorageLocation.ts` reports `ok` and `present` on the owner's PC before any write. The physical storage checks P-ST-1..6 are run or explicitly deferred by the owner. These cover C01, C02 and C04: NTFS, ACLs, reparse points and sync folders.
4. Use one synthetic notebook created for the test. No real notebook content.
5. Nothing is uploaded and no AI runs.

For C05, B2's own snapshot file names are generated by Agent 1's store, not taken from agent keys, so C05 does not block B2. It does block agent namespaces in production storage.

### B3: upload experiment

Required:
- B2 conditions;
- C-S3-6 adopted: an absent listing never authorizes a re-upload;
- immutable bytes with a digest check on the uploaded document (P-UP-1);
- the listing-delay measurement (P-UP-2) recorded before any reconciliation rule depends on absence;
- metadata preservation (P-UP-5) measured for R-DEL-4.

If Agent 2's delivery code is used in B3, R-DEL-1..3 must be fixed first. At `3157df8`, R-DEL-3 is met; R-DEL-1 (I04b) and R-DEL-2 (I05c) are partly met. If only Agent 1's experiment code is used, they are not required.

### B4: change detection and watcher

Required:
- B01–B03 fixed;
- R-A1-3 (the watcher ignores AI Responses and marked documents) designed and covered by a mock test before the physical run.

### AI-1: first local-model call on the owner's PC

Required:
- R-AI-1 (timeout enforced) and R-AI-2 (token neutralization) fixed and independently verified. **Both are met at Agent 2 `3157df8` (synthetic evidence);**
- the provider adapter validator (R-A1-2) in place;
- the P-AI-1..6 owner-run checks with synthetic prompts only;
- Agent 6 does not run or contact the model.

This can happen before B5 and without the tablet.

### LS: learning data in production storage

Required: C-S3-2, C-S3-3 and C-S3-4 decided; R-A1-1 (CAS); R-A4-1 fixed. R-A4-2 is met at `5b12d05`.

### B5: physical end-to-end AI

Required:
- everything above;
- all of R-ACT-1..6 and R-DEL-1..6 fixed and independently verified;
- every activation, delivery and local-AI TODO converted to an invariant. At `3157df8`, 29 of 35 have been converted. Remaining: D04b, D08, I04b, I05c, I08, E07;
- C-S3-1, C-S3-5 and C-S3-6 decided;
- the B5 run starts with the mock, then physical, with AI locked by default.

**Current verdict (final S3 heads):**
- **B2:** can proceed under its own authorization.
- **AI-1:** Agent 2's side is ready. It still needs Agent 1's provider validator (R-A1-2) and the owner-run P-AI checks.
- **B3:** needs C-S3-6 and the P-UP checks. If Agent 2's coordinator is used, it also needs I04b and I05c.
- **B4:** needs B01–B03 and R-A1-3.
- **LS:** needs the contract decisions and K-1 CAS.
- **B5:** not yet safe. Open items: D04b, D08, E07, I04b, I05c, I08, plus the B3, B4 and LS conditions.

The main activation blockers from S2 (D01–D03, I01, E01, E02) are no longer open.

## 3. Unrelated authorized physical experiments

USB route checks, listing within budget, and the storage location query do not depend on activation, delivery or study findings. Agent 6 does not ask for them to be held back. The conditions are:
- they stay within Agent 1's authorized budgets;
- they use no real notebook content;
- they perform no upload.
