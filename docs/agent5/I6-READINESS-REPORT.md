# I6: readiness report (Agent 5)

Agent 5, 2026-12-15.

- **Starting checkpoint:** `c69b6776df3248af3a7d13eba5f2f0b0766d9a14`.
- **Branch:** `claude/laughing-carson-w2zon4`.
- **Review cutoff (fixed):** the I6 starting heads.

  | Agent | Head |
  |---|---|
  | A1 | `be2bd55` |
  | A2 | `1793905` |
  | A3 | `dfdd3f8` |
  | A4 | `4e74927` |
  | A6 | `e00c4ad` |
  | A7 | `2f9dbc7` |
  | A8 | `90d80f0` |
  | A9 | `0a87d1e` |
  | A10 | `7564e67` |
  | A11 | `59772f5` |

  Later commits are reported only in item 19.

- **Scope of everything here:** synthetic data, reference models and proposals. No shared contract,
  production code, other agent's file, `main` or repository setting was changed. No integration branch
  was created, nothing was merged, no pull request was opened, and nothing was force-pushed. There was
  no device, laptop or network contact, no model download, and no new dependency.

## 1. Consolidated owner decision package

`I6-OWNER-DECISIONS.md`: OD-1..OD-12, all **proposed**.

It reconciles:

- OD-1..OD-6;
- C-S3-1..C-S3-6;
- Agent 8's lock-unresolved and decimal-comma proposals;
- X-I5-1 and X-I5-2;
- the D-16 vocabulary;
- Agent 4's learning storage and flashcards;
- Agent 11's index.

New decisions are OD-7 (delivery uncertainty), OD-8 (terminal vocabulary), OD-9 (memory and decks;
explicit save only recommended), OD-10 (evidence labels), OD-11 (decimal comma) and OD-12 (search
index). OD-4 now adopts Agent 8's `lock-unresolved` as a lock, and OD-4b is the epoch high-water mark.

## 2. Exact contract proposals

| Area | Document | Rules | Executable form |
|---|---|---|---|
| Storage | `I6-CONTRACT-STORAGE.md` | ST-1..ST-11, plus ST-5b | `storeContract` (17 tests) |
| Identity | `I6-CONTRACT-IDENTITY.md` | I-1..I-9 | `identity` (13) |
| Delivery | `I6-CONTRACT-DELIVERY.md` | J-1..J-5 | `deliveryJournal` (22) |
| Recognition and context | `I6-CONTRACT-RECOGNITION-CONTEXT.md` | R-1..R-7 | `contextAssembly` (12) |

All are additive. No `src/contracts` file was changed.

## 3. Storage compatibility preparation

The reference model covers:

- revision-id CAS and put-if-absent bound to a generation;
- durable deletion generations, so stale writers are rejected even after a purge;
- tombstones, redaction, and per-class revision and backup retention (C-S3-3);
- corruption without fallback, and owner-authorized repair that never resurrects deleted data;
- crash recovery;
- Windows-safe keys and writer ids;
- the lock high-water mark.

There is a cross-process race test (`lost-race`).

`store.compat` against A1 `be2bd55` is unchanged: 2 pass, 9 skip (interfaces absent), 2 todo.
Agent 4's CAS preparation (`b9eef59`) maps onto the model with an adapter. Its key pattern conflicts
with C-S3-2 (H-40).

## 4. Notebook identity requirements

I-1..I-9 cover:

- per-installation HMAC keys;
- moves and renames keep identity;
- copies need a baseline;
- reorder is not identity;
- missing or duplicate ids fail closed, while LOCK still applies;
- complete coverage is required;
- fingerprints suppress only;
- the snapshot id binds content and exporter version;
- restart.

**Page ids in the physical export are not assumed.** Without them the contract fails closed and
answers nothing (open evidence, H-36).

## 5. Activation compatibility results

`a2activation` (new) at A2 `1793905`: 6 pass, 2 fail, 2 TODO.

- On the polling path, these pass:
  - first-look LOCK;
  - a LOCK during polling;
  - recognition cancellation;
  - copied commands;
  - both positive controls.
- Two cases fail:
  - **S6-D04b explicit `baseline()`** (the LOCK is consumed as pre-existing);
  - **S6-D08** (a rollback of the lock record activates 1 locked-period command).
- TODO: the OD-4 plausible lock (observed unlocked) and the missing generated-document interface.

`a2polling` still passes 9/9. The explicit-baseline contrast is kept separate from the polling
evidence.

## 6. Delivery compatibility results

J-1..J-5 cover:

- checksum binding at composition and at the first render;
- immutable bytes;
- validated upload results;
- leased cross-process reservation;
- cancellation;
- uncertain delivery and positive-identity reconciliation;
- owner replacement with explicit acceptance of the duplicate risk, after which the original is
  superseded;
- regeneration only with definitive not-sent evidence **and** an exact SHA-256 match.

Agent 2 conforms to J-1: absent gives `needs-owner`, and damaged bytes are never uploaded or
re-rendered. Still open: D-23 (#24b), S6-I05c, S6-I08 and the cross-process reservation.

## 7. Hint-policy compatibility results

| File | Result |
|---|---|
| `hintpolicy` | 19/21 |
| `a2study` | 18/22 |
| `hintpolicy-i6` (new) | 7/8 |

- D-19 and D-25 are corrected at `1793905`.
- New passes: headings, corrections in check text, fraction and decimal forms, and authorization
  before persistence (store and memory).
- **D-30 (new):** radical notation leaks.
- Still open: D-24, the D-28 remainder and D-06 #16c.
- #19 is a contract trade-off (X-I6-1).
- The producer-side role requirement is in `I6-HINT-POLICY` §2.
- Complete prevention is not claimed.

## 8. Academic correctness findings

`a3academic` (new): 10/12. D-29 is **wider**: "drag force is significant" and free fall "with
quadratic air drag" are both answered drag-free and labelled `verified-checked`.

These pass:

- missing friction coefficient, missing data, contradictory units;
- the 60° pendulum and the relativistic question;
- verified labels that always carry checks;
- the "neglecting air resistance" control.

Required correction: a per-solver excluded-condition scan before solving, with negation-aware
controls (`I6-ACADEMIC` §2).

## 9. Cross-agent conflict proposals

| ID | Conflict | Proposal |
|---|---|---|
| X-I5-1 | Agent 9 expects an upload after "absent" | Agent 9 asserts `needs-owner` (J-1) |
| X-I5-2 | Agent 9 expects a corrupted PDF to be re-rendered | Allowed only with no started upload and a SHA match (J-2); negative controls listed |
| X-I6-1 | Structural hint rule vs useful hints | Safety floor now; relax for producer-classified steps (OD-5) |
| X-I6-2 (new) | Agent 9 `render2.test.ts:67` precondition `verified` vs Agent 3's `numerically-consistent` for sin(x) = 0.5 | Agent 9 changes the precondition |
| H-40 | Agent 4 key pattern vs C-S3-2 | Agent 4 aligns to C-S3-2 |

## 10. Combined-tree results

| Item | Result |
|---|---|
| Merge conflicts | 0 |
| Tests | 3,070 |
| Pass | 2,761 |
| Fail | 117 |
| Skip | 122 |
| Todo | 70 (I5: 102) |

By exact identity:

- 114 failures are Windows-only and also fail on their owner's branch alone;
- **3 are caused by the combination**: X-I5-1, X-I5-2 and X-I6-2;
- 0 fail alone but pass combined.

The A5 solo failure set is identical to I5.

## 11. Updated integration proposal

`I6-INTEGRATION-BRANCH-PROPOSAL.md` covers:

- exact cutoff commits and merge order;
- the ownership check (no shared files; no contracts, mocks or `package.json`);
- the list of moved heads;
- the known failures and their corrections;
- CP0 and CP1 criteria, now tied to the I6 reference tests;
- CP2–CP6;
- rollback.

CP0 is **not met** because of the 3 combination-induced failures. No integration branch exists.

## 12. Recognition and context contracts

`I6-CONTRACT-RECOGNITION-CONTEXT.md` covers:

- region results with kind, alternatives, calibrated confidence and provenance (C7-E2);
- coverage, unsupported regions, and printed text that is never a command;
- context permissions, provenance and partial-coverage disclosure;
- the budget: 4,096 provisional, 24 blocks, the question never truncated;
- conflicting definitions lead to a clarification;
- equals and recalculation as proposals only.

Positions on C7-E1..E4 are recorded. Automatic equals answers and automatic recalculation are
**not enabled**.

## 13. Advanced feature plans

`I6-ADVANCED-INTEGRATION.md` reviews Agent 11 `59772f5` and gives contract plans for:

- search (learning-class namespace keyed by `pageKey`);
- templates and annotated copies (new documents, bridge-generated origin);
- variables, recalculation and wider context;
- AI Command Centre, JARVIS and AI Second Brain: an outbound-only, owner-initiated, disabled-by-default
  file export, with no inbound commands.

No other repository was accessed. There is no wireless contact and no native modification.

## 14. Windows and physical handoffs

`AGENT1-COORDINATION-HANDOFF.md` §7 (advisory, does not interrupt B2/E2) contains:

- the owner rule, verbatim in substance: start only with ≥ 300 MB, stop below it or on instability,
  sequential testing only, no automatic retries;
- how it relates to Agent 7's stricter thresholds;
- H-34..H-40;
- the order of physical prerequisites.

Physical request budgets are unchanged. **No physical experiment is authorized for Agent 5, and
none was run.**

## 15. Dashboard

`I6-FEATURE-DASHBOARD.md` shows all 30 features on eight separate readiness levels:

- research, reference, isolated, compatibility;
- mock integration, Windows, physical, production.

There is no overall percentage.

| Level | Features |
|---|---|
| Research | 30 |
| Reference | 14 |
| Isolated | 23 |
| Compatibility pass | 7 |
| Compatibility partial | 4 |
| Mock integration | **0** |
| Windows | **0** |
| Physical | **0** |
| Production | **0** |

## 16. Readiness gates

`readiness-gates.json`: 68 gates — 8 passed, 33 pending, 26 blocked, 1 n/a.

16 are new:

- security: S-lock-epochs, S-baseline-lock, S-reconcile-identity, S-regeneration, S-hint-radical,
  S-producer-roles;
- component: K-generated-exclusion;
- scientific: V-evidence-vocabulary;
- Windows: W-laptop-memory;
- owner decisions: O-delivery-uncertainty, O-terminal-vocabulary, O-memory-decks, O-lock-epochs,
  O-evidence-labels, O-decimal-comma, O-search-index.

No gate was passed in I6, and no Windows or physical gate can be passed from the cloud.

## 17. Reference and compatibility test results

**Agent 5 files without variables:**

| Node | Tests | Pass | Fail | Skip | Todo |
|---|---|---|---|---|---|
| 22 | 266 | 156 | 0 | 106 | 4 |
| 24 | 266 | 156 | 0 | 106 | 4 |

**Adapters with the variables set:** see `I6-VERIFICATION` §2.

**Mutation checks:** every new model rule is load-bearing. Two surviving mutants led to two added
negative cases.

**Full suite on this branch** (final, Node 24): 1,032 tests — 810 pass, 100 fail, 118 skip, 4 todo.
The 100 failures are identical by identity to the main baseline, and all are Windows-only.

## 18. Privacy and ownership

- `scripts/privacyScan.ts` reports 0 findings before every commit.
- One finding was fixed before commit: a synthetic constant named like a credential was renamed.
- Every commit touches only `docs/agent5/` and `tests/agent5/`, checked with
  `git diff --cached --name-only`.
- Synthetic data only. No user identifiers, and no model identifiers in documents.

## 19. Checkpoint commits and remote verification

| Checkpoint | Commit | Content |
|---|---|---|
| CP1 | `55b42c5` | owner decisions; storage, identity and delivery contracts and models |
| CP2 | `e60bc5f` | activation, hint-policy and academic adapters; defect register |
| CP3 | `8416613` | recognition and context, advanced plans, handoff §7, retention alignment |
| CP4 | `fbc16a5` | dashboard, gates, integration proposal |
| CP5 | this report's commit | verification, X-I6-2, README, report |

Each push was verified with `git ls-remote origin claude/laughing-carson-w2zon4`, and the remote
head equalled the local head.

**After the cutoff**, reported separately; no cell or gate changes:

- A2 `43cd500` fixes:
  - the #4 page-0 gap;
  - D-24 (×3);
  - D-06 #16c;
  - D-28 x = 3;
  - the #19 over-blocking (a2study 22/22, hintpolicy 21/21).
- A2 `43cd500` still has open:
  - D-23;
  - the D-16 vocabulary;
  - D-30;
  - S6-D04b explicit;
  - S6-D08.
- A3 `d4ac3ea` still has D-29.
- A4 `1590b78` still passes.
- A6 `eaf9729`, A7 `6b37729`, A8 `b785333`, A9 `6297609` and A11 `f9ac8ab` are not reviewed.

## 20. Remaining owner decisions and integration blockers

**Owner decisions (all pending):**

- OD-1..OD-12. Key ones:
  - OD-4/4b (locks and epochs);
  - OD-7 (delivery uncertainty);
  - OD-8 (vocabulary);
  - OD-9 (decks);
  - OD-10 (labels).
- Struck-through LOCK AI (A8 P6).
- O-integration (branch name and authorization).
- Final approval of P1–P7.

**Integration blockers:**

1. CP0: X-I5-1, X-I5-2, X-I6-2 (Agent 9 expectation changes after OD-7).
2. Production defects for CP3:
   - D-23, D-24, D-28 remainder, D-06 #16c, D-30, a2 #4 (fixed after the cutoff, not yet reviewed);
   - S6-D04b explicit, S6-D08;
   - D-29.
3. Missing interfaces: A1 CAS store and generations; generated-document origin; reconcile metadata
   (P-UP-5).
4. Agent 1 evidence: export page ids and identity stability (H-36); upload semantics (H-37); Windows
   storage primitives (H-34).
5. Security and reliability sign-offs by Agents 6 and 9: none yet.

Awaiting the owner's review and further authorization. No physical, Windows, merge or integration
step will be taken without it.
