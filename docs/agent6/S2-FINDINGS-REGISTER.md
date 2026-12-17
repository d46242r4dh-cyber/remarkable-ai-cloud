# Security findings register: S2 status (Agent 6)

**Supersedes the status column of [SECURITY-FINDINGS.md](SECURITY-FINDINGS.md).** That file keeps the S1 detail of each finding; new S2 findings are described here and in the topic documents linked below. S1 IDs are unchanged.

**Latest heads reviewed (2026-12-15):**
- main `ed69d20`;
- Agent 1 `eb15e33`; Agent 2 `6f586fc`; Agent 3 `b8cbdf6`; Agent 4 `06c240d`; Agent 5 `79499b5`;
- for repository checks only: Agent 7 `c4dfe51`, Agent 8 `88bef2d`, Agent 9 `543855b`, Agent 10 `7564e67`.

Most of the S2 work was done at Agent 2 `4cabfb6`, Agent 3 `5c2972a` and Agent 5 `35ddea7`. The final run at the newer heads gave the same results (SECURITY-REGRESSION-PLAN §3a). The one difference is S6-E06, which was fixed at `6f586fc`.

**Statuses (as authorized):**
- Open;
- Fix reported;
- Fix independently verified;
- Partially resolved;
- Awaiting physical verification;
- Awaiting contract decision.

A finding is never marked resolved because an agent says so. Only an independent reproduction of the corrected behaviour counts, followed by conversion of the TODO test into an invariant.

**Regression results:**
- **TODO-fail:** the test asserting correct behaviour fails, for its stated reason.
- **Inv-pass:** an invariant passes.
- **plan:** no executable test yet.

## 1. Medium count reconciliation

The S1 final report said "11 medium". **That was a counting error.** The S1 table lists exactly **10** Medium findings: D03, D04, I01, E01, E02, G01, G02, F01, F03, K01. The S1 severity totals should have read: 2 High, 10 Medium, 9 Low-Medium, 26 Low, 9 Info, plus 1 resolved (F02).

**S2 changes in the Medium set:**
- F01 is **Fix independently verified**, so it leaves the open Medium set.
- New Medium: S6-C05.
- S6-I01b is a Medium sub-case of I01 and is not counted separately.
- S6-I05 rises from Low to Low-Medium (now reproduced).

**Open or unresolved Medium at S2: 10.** These are D03, D04, I01, E01, E02, G01 (partially resolved), G02, F03, K01, C05.

## 2. Register

| ID | Sev | Owner | Original commit | Latest reviewed | Status | Reproduction evidence | Correction evidence | Regression result (latest) | Uncertainty | Blocks integration |
|---|---|---|---|---|---|---|---|---|---|---|
| S6-D01 | High | 2 | `b37fdb5` | `6f586fc` | Open | PoC (S1); `acceptance.test.ts` steps 4–8: 2 LLM calls for locked-period ANSWERs | None | TODO-fail (activation + acceptance) | Low | **Yes** (G-A1) |
| S6-D02 | High | 2 | `b37fdb5` | `6f586fc` | Open | PoC; D02/D02b tests | None | TODO-fail | Low | **Yes** (G-A1) |
| S6-D03 | Medium | 2 | `b37fdb5` | `6f586fc` | Open | Lock lost after a failure between reservation and lock write; acceptance "crash during lock persistence": `locked === false` | None | TODO-fail ×2 | Low | **Yes** (G-A1) |
| S6-D04 | Medium | 2 | `b37fdb5` | `6f586fc` | Open | First-look LOCK AI consumed, not applied; acceptance test | None | TODO-fail ×2 | Low | **Yes** (G-A1) |
| S6-I01 | Medium | 2 | `b37fdb5` | `6f586fc` | Open | Response composed before a lock delivered after unlock; acceptance variant | None | TODO-fail ×2 | Low | **Yes** (G-A1, G-U1) |
| S6-I01b | Medium (sub-case) | 2 | `4cabfb6` | `6f586fc` | Open | Lock during `reconcile()` → 1 upload (`delivery.test.ts`) | None | TODO-fail | Low | **Yes** (G-U1) |
| S6-E01 | Medium | 2 (+1) | `b37fdb5` | `6f586fc` | Open | Deaf provider hangs the flow, mutex held, late reply accepted | None | TODO-fail | Low | **Yes** (G-J1) |
| S6-E02 | Medium | 2 (+1) | `b37fdb5` | `6f586fc` | Open (neutralization gap reproduced; runtime effect awaiting physical verification) | 114/114 token forms survive `neutralize` (E02c); forged turn survives (E02d) | None | TODO-fail ×3 | **Medium**: tokenizer behaviour unverified (P-AI-4) | **Yes** (G-J1) |
| S6-G01 | Medium | 4 | `01bef9a` | `06c240d` | **Partially resolved** | Decks survive the user-facing `deleteAll`; collected while memory is off; recreated after delete-all (G01c) | `deleteAllLearningData` (`06c240d`) independently verified to remove all Agent 4 kinds | Inv-pass ×2 (new delete-all); TODO-fail ×3 (G01, G01b, G01c) | Low | **Yes** (G-L1) |
| S6-G02 | Medium | 4 | `01bef9a` | `06c240d` | Open | Retention only on the next write | None | TODO-fail | Low | **Yes** (G-L1) |
| S6-F01 | Medium | 3 | `7526181` | `5c2972a` | **Fix independently verified** | S1: `log(100)` refused as a size limit | Exact: log(100)=2, log(1000)=3, log(0.01)=−2, log(1)=0, log₂(8)=3, all verified with a ✓ check. Approximate log(2), log(3/7). log(0) and log(−10) undefined. log(10²⁰⁰) refused unverified | **Inv-pass** (converted in S2) | Low | No |
| S6-F03 | Medium | 3 | `7526181` | `b8cbdf6` | Open | Off-screen graph "no real values" | None | TODO-fail | Low | Yes, for physics/maths answers (G-A1 scope) |
| S6-K01 | Medium | 1 | `ed69d20` | `ed69d20` / `eb15e33` | Open (compensating control in place) | Shared boundary test misses bare built-ins and indirect forms | Agent 6's stricter test, refined in S2, passes on all heads. One false positive of the new rule (prose "process." at Agent 3 `b8cbdf6`) was corrected in the test | Inv-pass (`repository.test.ts`, 9 tests) | Low | No (compensated) |
| S6-C05 | **Medium (new)** | 5 (spec) → 1 | `35ddea7` | `79499b5` | **Awaiting contract decision** | K-1 key alphabet accepts `.`, `..`, `CON`, `a.`, `Ledger`/`ledger` (`storage.test.ts`) | None | TODO-fail ×2 | Low (semantics); NTFS confirmation physical (P-ST-6) | **Yes** (G-S1) |
| S6-F04 | Low-Med | 3 | `7526181` | `b8cbdf6` | Open | Divergent integral ≈ 0.231; now `verified:false` with a ✗ check, but the number is still shown unlabelled (F04b) | Partial: no longer marked verified | TODO-fail ×2 | Low | No |
| S6-F05 | Low-Med | 3 | `7526181` | `b8cbdf6` | Open | Correct derivative marked a mistake | None | TODO-fail | Low | No |
| S6-F06 | Low-Med | 3 | `7526181` | `b8cbdf6` | Open | `-2.0` vs `-2` | None | TODO-fail | Low | No |
| S6-F08 | Low-Med | 3 | `7526181` | `b8cbdf6` | Open | "25 C" read as coulombs | None | TODO-fail | Low | No |
| S6-G03 | Low-Med | 4 | `01bef9a` | `06c240d` | Open | Topic traces survive | None | TODO-fail | Low | Yes (G-L1) |
| S6-G04 | Low-Med | 4 | `01bef9a` | `06c240d` | Open | Racing session survives disable-and-delete **and delete-all (G04b, new)** | None | TODO-fail ×2 | Low | Yes (G-L1) |
| S6-G05 | Low-Med | 4 | `01bef9a` | `06c240d` | Open | Lost card; **stale deck save resurrects deleted notes (G05b, new)** | None | TODO-fail ×2 | Low | Yes (G-L1) |
| S6-G10 | **Low-Med (new)** | 5 (spec) → 1/4 | `35ddea7` | `79499b5` | **Awaiting contract decision** | Removed topic still in a retained revision | None | TODO-fail | Low | Yes (G-L1) |
| S6-I05 | **Low-Med (raised)** | 2 / 5 | `b37fdb5` (ARCHITECTURE §5 at `ed69d20`) | `4cabfb6` / `35ddea7` | **Awaiting contract decision** (adopt K-4) | **Now reproduced:** reconcile `absent` → 2 copies on a non-idempotent tablet | K-4 model behaves correctly (tested) | TODO-fail (coordinator); Inv-pass (model) | Low | **Yes** (G-U1) |
| S6-E03 | Low-Med | 2 / 1 | `b37fdb5` | `6f586fc` | Open | Conversation memory keyed by run-local handle (reading) | None | plan (R-05) | Medium | Yes (G-L1) |
| S6-I02 | Low-Med | 2 | `b37fdb5` | `6f586fc` | Open | One malformed ledger record stops delivery | None | TODO-fail | Low | Yes (G-U1) |
| S6-B01 | Low (Med when wired) | 1 | `9b552bf` | `eb15e33` | Open | NaN poll interval | None | TODO-fail | Low | Yes (G-W1) |
| S6-B02 | Low | 1 | `9b552bf` | `eb15e33` | Open | Page changes by index | None | TODO-fail ×2 | Low | Yes (G-W1) |
| S6-B03 | Low | 1 | `9b552bf` | `eb15e33` | Open | Unknown metadata = unchanged | None | TODO-fail | Low | Yes (G-W1) |
| S6-B05 | Low | 1 | `9b552bf` | `eb15e33` | Open | `doctor` budget documented as 0; Agent 1's B1 document still says 0 | None | plan (R-08, P-RT-4) | Medium (needs a physical count) | Yes (G-P1) |
| S6-B08 | Low | 1 | `9b552bf` | `eb15e33` | Open | Reading | None | plan | Medium | No |
| S6-C01 | Low | 1 | `9b552bf` | `eb15e33` | Open | `lstat` then `open` (reading; Windows) | None | plan (SA-09) | Medium | Yes (G-S1) |
| S6-C02 | Low | 1 | `9b552bf` | `eb15e33` | Open | Ancestor ACLs unchecked (reading) | None | plan (SA-10, P-ST-2) | Medium | Yes (G-S1) |
| S6-D05 | Low | 2 | `b37fdb5` | `6f586fc` | Open | Page-cell identity only | Moved ANSWER not re-answered under stroke identity (acceptance, Inv-pass) | plan / Inv-pass (stroke identity) | Low | No |
| S6-D06 | Low | 2 / 1 | `b37fdb5` | `6f586fc` | Open | **Now reproduced:** two coordinators → 2 copies | None | TODO-fail | Low | Yes (G-U1; fixed by K-1 CAS) |
| S6-I03 | Low | 2 | `b37fdb5` | `6f586fc` | Open | Reading | None | plan | Medium | No |
| S6-I04 | Low | 2 | `b37fdb5` | `6f586fc` | Open | **Now reproduced:** altered stored bytes uploaded (2 distinct byte sets) | K-5 model correct (tested) | TODO-fail; Inv-pass (model) | Low | Yes (G-U1) |
| S6-I06 | Low (new) | 2 | `4cabfb6` | `6f586fc` | Open | `bytesFor` re-renders after an attempt (reading) | K-5 model correct (tested) | Inv-pass (model) / plan | Medium | Yes (G-U1) |
| S6-I07 | Low (new) | 2 | `4cabfb6` | `6f586fc` | Open | `uploadPdf` result not validated (reading) | None | plan (UP-05) | Low | Yes (G-U1) |
| S6-I08 | Low (new) | 2 / 1 | `4cabfb6` | `6f586fc` | Open (potential) | Title-only reconciliation ambiguous (reading) | None | plan (UP-06) | Medium | Yes (G-U1) |
| S6-H01 | Low | 2 | `b37fdb5` | `6f586fc` | Open | NaN in PDF content stream | None | TODO-fail | Low | No |
| S6-E05 | Low | 2 | `b37fdb5` | `6f586fc` | Open | Token estimate | None | plan (O-21) | Medium | Yes (G-J1) |
| S6-E06 | Low | 2 | `b37fdb5` | `6f586fc` | **Fix independently verified** | S1 by reading. **S2 reproduced** end to end at `4cabfb6`: the hint-mode withheld answer was persisted | `6f586fc` applies the study policy before the memory write. The same test passes: the withheld answer is in neither the response nor any store namespace, and the shown hint is remembered | **Inv-pass** (`acceptance.test.ts`) | Low | No |
| S6-G06 | Low | 4 | `01bef9a` | `06c240d` | Open | Records created while off | None | TODO-fail | Low | No |
| S6-G07 | Low | 4 | `01bef9a` | `06c240d` | Open | Raw `TypeError` | None | TODO-fail | Low | No |
| S6-G08 | Low | 4 | `01bef9a` | `06c240d` | Open | Expired sessions listed | None | TODO-fail | Low | No |
| S6-G09 | Low | 4 | `01bef9a` | `06c240d` | Open (potential) | Paraphrase passes guard | None | plan | Medium | Yes (G-X1) |
| S6-F07 | Low | 3 | `7526181` | `b8cbdf6` | Open | Hard-coded `passed: true` (reading) | Not re-checked in S2 | plan | Medium | No |
| S6-F09 | Low | 3 | `7526181` | `b8cbdf6` | Open | Overflow as domain error | Not re-checked | plan | Low | No |
| S6-F10 | Low | 3 | `7526181` | `b8cbdf6` | Open | Graph limit discards answer | None | TODO-fail | Low | No |
| S6-F11 | Low | 3 | `7526181` | `b8cbdf6` | Open | 600-character effective limit | Not re-checked | plan | Low | No |
| S6-F12 | Low | 3 | `7526181` | `b8cbdf6` | Open | Sync run not abortable | Not re-checked | plan | Low | No |
| S6-F13 | Low | 3 | `7526181` | `b8cbdf6` | Open | Doc limit not applied | Not re-checked | plan | Low | No |
| S6-F14 | Low (new) | 3 | `5c2972a` | `b8cbdf6` | Open | "Approximately: true" shown for log(2), log(3/7) | None | TODO-fail | Low | No |
| S6-F15 | Low (new) | 3 / 5 | `5c2972a` | `5c2972a` | **Awaiting contract decision** | `verified` is one boolean: checked, rule-based ("Undefined") and curated results are indistinguishable in data | None | TODO-fail | Low | No |
| S6-K02 | Low | 1 / owner | `ed69d20` | all heads | Open | No hooks in cloud; `docs/SECURITY.md` overstates hook coverage; metadata unscanned (4 commits carry a human author name, no personal e-mail) | Procedural scan at every Agent 6 checkpoint | plan | Low | No (G-M1 procedure) |
| S6-K05 | Low (new) | 7 | `c336baa` | `c4dfe51` | Open (potential) | Benchmark results can record absolute paths in error text and a device fingerprint | Cloud scan detects Windows profile paths (verified with a synthetic file) | plan | Medium | No |
| S6-B04 | Info | 1 | `9b552bf` | `eb15e33` | Open | — | — | — | — | No |
| S6-B06 | Info (AL) | 1 | `9b552bf` | `eb15e33` | Open (accepted limitation) | — | — | — | — | No |
| S6-B07 | Info (AL) | 1 | `9b552bf` | `eb15e33` | Open (accepted limitation) | — | — | — | — | No |
| S6-B09 | Info | 1 | `9b552bf` | `eb15e33` | Open | — | — | — | — | No |
| S6-C03 | Info | 1 | `9b552bf` | `eb15e33` | Open | — | — | — | — | No |
| S6-C04 | Info (MV) | 1 | `9b552bf` | `eb15e33` | **Awaiting physical verification** | NTFS, ACLs, reparse points | — | P-ST-1 to P-ST-7 | High | **Yes** (G-S1) |
| S6-D07 | Info (AL) | 2 | `b37fdb5` | `6f586fc` | Open (accepted limitation) | Copy to **another notebook** answered again. Copy within the same notebook is not (acceptance, Inv-pass) | — | Inv-pass (same notebook) | — | No |
| S6-E04 | Info | 2 / 3 | `b37fdb5` | `6f586fc` | Open | — | — | — | — | No |
| S6-J01 | Info (MV) | 1 | `9b552bf` | `eb15e33` | Open; then **Awaiting physical verification** | No transport on any branch | — | O-01 to O-44; P-AI-1 to P-AI-6 | High | **Yes** (G-J1) |
| S6-F02 | — | 3 | `7526181` | `5c2972a` | **Fix independently verified** (S1, `fd1e42a`) | — | Re-verified at `5c2972a` | Inv-pass | — | No |

**Original commits:** the commit on which Agent 6 first reproduced or identified the finding. For the S1 findings this is the S1 review head of the owning branch. For S2 findings it is the head where they were found.

## 3. Totals at S2 (computed from the table above)

- **Rows:** 66 = 57 S1 IDs (all kept) + 9 new rows.
  - The new rows are C05, G10, I06, I07, I08, F14, F15 and K05, plus I01b as a Medium sub-case of I01.
  - The S2 sub-cases D02b, E02c/d, F04b, G01c, G04b and G05b are tests under their parent IDs, not new rows.
- **Severity:** 2 High, 12 Medium, 11 Low-Medium, 31 Low, 9 Info, plus 1 resolved (F02).
  - The 12 Medium include F01, which is fixed and verified, and the I01b sub-case.
  - That leaves **10 distinct unresolved Medium findings**: D03, D04, I01, E01, E02, G01, G02, F03, K01, C05.
  - I05 moved from Low to Low-Medium.
- **Status:**
  - Fix independently verified: 3 (F01, F02, E06).
  - Partially resolved: 1 (G01).
  - Awaiting contract decision: 4 (C05, G10, I05, F15).
  - Awaiting physical verification: 1 (C04).
  - Open: 57, including J01, which becomes "Awaiting physical verification" once Agent 1's provider exists, and E02, whose runtime effect needs P-AI-4.
  - Fix reported: 0. No owner reported a fix for an S6 finding by its ID. F01 and E06 were found fixed by re-testing (E06 from a code comment, "Only what was shown is remembered").
- **Open High:** 2 (D01, D02), unchanged since S1, because no correction was pushed.
