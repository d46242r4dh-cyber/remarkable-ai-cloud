# Agent 6 S4 findings register

> **S5 note:** the status columns are superseded by `S5-FINDINGS-REGISTER.md` (final S5 cutoff). The S4 assertions and evidence below are preserved unchanged.

**Review cutoff (fixed):**

| Agent | Head |
|---|---|
| A1 | `be2bd55` |
| A2 | `1793905` |
| A3 | `40e50b3` |
| A4 | `4e74927` |
| A5 | `c69b677` |
| A7 | `2f9dbc7` |
| A8 | `90d80f0` |
| A9 | `0a87d1e` |
| A10 | `7564e67` |
| A11 | `59772f5` |
| main | `ed69d20` |

- The S1–S3 registers are preserved unchanged. This register supersedes their **status** columns only.
- No finding is marked fixed on an owner's report alone. "Independently verified" means all of the following:
  - the original failure was reproduced at the old commit;
  - the test passes at the new commit;
  - the relevant operation was confirmed to execute;
  - positive and negative controls are present;
  - the test is now a permanent invariant.

## 1. Status categories

| Category | Meaning |
|---|---|
| **IV** | Independently verified fix (full methodology, permanent test) |
| **OR** | Owner-reported fix only (no Agent 6 reproduction) |
| **PV** | Partially verified (part of the claim verified, a residual remains) |
| **SY** | Verified on synthetic or simulated components only; the production-intended component is absent or untested |
| **CD** | Contract-dependent: needs an owner decision (S4-CONTRACT-RECOMMENDATIONS) |
| **WD** | Windows-dependent: needs owner-run Windows evidence |
| **PD** | Physical-device-dependent: needs an authorized physical measurement |
| **UN** | Unresolved: open defect with a failing TODO test |

## 2. New findings in S4

| ID | Severity | Owner | Category | Summary | Test |
|---|---|---|---|---|---|
| S6-D08b | Low-Medium (sub of D08) | 2 / 5 | UN, CD (C-S3-1) | Restoring the older lock record alone re-authorizes a response composed in that older epoch. The stale response is uploaded after lock → unlock → rollback | `s4Activation` |
| S6-D08c | Info (boundary) | owner | CD | A whole-store restore cannot be detected from inside the store. The TODO stays as a marker; this is not a claim that an in-store design must defeat it | `s4Activation` |
| S6-G11c | Low-Medium | 4 / 1 | UN, CD (C-S3-3) | Agent 4 CAS protocol: when the deletion epoch record is missing, or rolled back to an older revision, it is read as epoch 0 or the older epoch. Records left by an interrupted delete-all become visible again | `s4CasStorage` |
| S6-G13 | Low | 4 | UN, CD (C-S3-4) | With automatic memory off, an intentional flashcard is refused (`'disabled'`). Delete-all also removes the deck | `s4CasStorage` |
| S6-C05d | Low | 4 / 5 | UN, CD (C-S3-2) | The CAS protocol writes dotted, mixed-case keys. All of them are refused by the recommended key rule | `s4CasStorage` |
| S6-I08b | Low | 2 / 1 | UN, PD | Response titles have one-minute resolution plus a page number, so two responses can get the same title. A title-only listing then reports a never-delivered response as present, which is silent loss | `s4Delivery` |
| S6-G14 | Low (defence in depth) | 2 / 3 | UN, CD (C-S3-5) | `check-failed` is detected only when the Verification text **starts with** `✗`. A later failed line, or another failure marker, on a `verified:true` document is labelled "Verified" | `s4Evidence` |
| S6-F16 | Low-Medium | 3 | UN | `limit … as x -> 1e3` is read as x → 1 and answers "lim = 1". The wrong answer carries a ✓ numerical check and the label `numerically-consistent` (also `3e2` → 3, `2.5e3` → 5/2) | `s4Academic` |
| S6-F17 | Low | 3 | UN | `derivative of sqrt(x)` prints "f′(x) = (1/2)√(x)", which is wrong. The numerical ✓ check validates the internal derivative, not the printed form | `s4Academic` |
| S6-F07r | Low (residual of F07) | 3 | UN | Linear systems with no solution or infinitely many solutions are labelled `verified-exact` by "Substitution into every equation", but no substitution is performed. The result itself is correct. 17 literal `passed: true` remain elsewhere in math/advanced and were not tested | `s4Academic` |

**Probed with no finding:**
- lock records that are corrupt, missing or semantically wrong all fail closed;
- a recognition result arriving after cancellation, or a lock arriving during generation, causes no answer and no upload;
- an equals sign never activates, in any form;
- command thresholds cannot be lowered below the floor;
- an absent listing never authorizes an upload, and an owner decision releases exactly one retry;
- upload results naming another request, or an unknown status, are never recorded as delivered;
- model text cannot forge curated, standard-hint or engine labels;
- Agent 8's command-security labels are never more permissive than Agent 6's rules (a mutation check shows the test catches a flipped label);
- Agent 11's equals prototype never assists without ANSWER under the current policy;
- the shared privacy scan exits 1 on a finding and 0 when clean;
- the new commit metadata is all no-reply addresses.

## 3. Status of every open or changed finding at the cutoff

| ID | Severity | Owner | Status at cutoff | Category | Evidence (head) |
|---|---|---|---|---|---|
| D01–D03, I01 (+b, c, e), I02, E01 (+c), E02 (+c, d, e), H01, D01c, D06b, I05 (+b), I04, I06, I07, D06 | High–Low | 2 | Fixed; still verified at `1793905` | IV (E02 physical part: PD) | S2/S3 tests pass at `1793905` |
| **I03** | Low | 2 | **Fixed** (was OR in S3) | **IV**: failed at `6f586fc` (transport called), passes at `1793905` | `s4Delivery` |
| D04 / **D04b** | Medium | 2 | D04b open | UN | `activationAdversarial` TODO |
| D08 (+b, c) | Low-Medium | 2 / 5 | Open | UN, CD (C-S3-1) | `activationAdversarial`, `s4Activation` |
| I04b | Low | 2 | Open | UN | `delivery` TODO |
| I05c | Low-Medium | 2 / 1 | Open | UN, CD (C-S3-6) | `delivery` TODO |
| I08 (+b) | Low | 2 / 1 | Open | UN, PD | `delivery`, `s4Delivery` |
| E07 | Low-Medium | 2 / 1 | Open | UN | `localAi`, `s4Activation` TODO |
| E03, E05, D05 | Low | 2 | Open, not re-tested | UN | — |
| G01–G09, G12 | Medium–Low | 4 | Fixed (in-process) | IV | `study` |
| G11 / G11b | Low-Medium | 4 / 1 | Protocol verified on a synthetic store. **Open** for the production store (not shipped) | SY | `s4CasStorage` (protocol), `study` TODOs |
| G11c, G13, C05d | see §2 | 4 | Open | UN, CD | `s4CasStorage` |
| G10 / G10b | Low-Medium | 5 → 1 / 4 | Awaiting decision C-S3-3. Agent 5 P2 proposes removing older revisions | CD | `storage` TODOs |
| C05 (+b, c) | Medium | 5 → 1 | Proposal fixture verified; awaiting approval and Agent 1's store | CD, SY | `storage` |
| F01–F06, F08, F10, F14, F15 | — | 3 | Fixed | IV (S3) | `science` |
| **F07** | Low | 3 | linalg.ts **fixed**; residual F07r in solve.ts | **PV**: failed at `7526181`, passes at `40e50b3` | `s4Academic` |
| **F09** | Low | 3 | **Open.** Overflow is reported as "undefined at x = 2" (no longer `verified`) | UN (OR claim not confirmed) | `s4Academic` TODO |
| **F11** | Low | 3 | **Open.** Pages of 600–2000 characters are refused | UN (OR claim not confirmed) | `s4Academic` TODO |
| **F12** | Low | 3 | **Open.** An abort after the call is ignored. Two cooperative invariants hold | UN | `s4Academic` |
| **F13** | Low | 3 | **Open.** Calculus answers magnitudes far beyond 1e12 (now labelled `approximate`) | UN (OR claim not confirmed) | `s4Academic` TODO |
| F15b | Low | 5 / 3 | Awaiting C-S3-5 | CD | `contractFixtures` TODO |
| G14, F16, F17, F07r | see §2 | 2 / 3 | Open | UN | `s4Evidence`, `s4Academic` |
| C01, C02, C04, J01 | Low / Info | 1 | Open / awaiting physical | WD, PD | — |
| B01–B03, B08 | Low | 1 | Open | UN | `device` TODOs |
| K01 | Medium | 1 | Open, compensated | UN | `repository` |
| K02 | Low | 1 / owner | Unchanged. New commits: no-reply addresses only | — | metadata check |
| K05 (+b) | Low | 7 | Open: exact OS release and CPU model, plus raw child stderr, stored in benchmark results (cloud container values today) | UN | `s4Privacy` TODO at `2f9dbc7` |
| K06 (+b) | Low | 1 | Open; research candidates documented | UN | `s4Privacy`, `repository` TODOs |

**Correction of an S3 statement.** S3 listed F07, F09, F11, F12 and F13 as "Fix reported (Agent 3 claims F03..F15)". In S4:
- F07 is partially verified;
- F09, F11, F12 and F13 still reproduce at `40e50b3`. No Agent 3 commit after `7526181` touched them; the 600-character cap and the README limits are unchanged.

**Correction of the baseline attribution.** The 100 cloud baseline failures are Windows-only storage checks, not Node-26 failures. See S4-RELEASE-GATES §4.

## 4. Remaining findings by severity (cutoff)

- **Medium:** D04b (via D04), K01 (compensated), C05 (awaiting decision and store). **3, unchanged from S3.**
- **Low-Medium:** D08/D08b, I05c, E07, G11/G11b (production store), G11c, G10/G10b, F16.
- **Low:** I04b, I08/I08b, E03, E05, D05, G13, C05d, G14, F07r, F09, F11, F12, F13, F15b, F17, C01, C02, B01–B03, B08, K02, K05, K06.
- **Info:** D08c (boundary), C04, J01, and the accepted limitations.

There are no High or Critical findings open.
