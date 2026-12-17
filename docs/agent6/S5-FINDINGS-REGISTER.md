# Agent 6 S5 findings register

## 1. Cutoff

S5 started from the first cutoff below. Owners pushed fixes to Agent 6 findings during S5, so the cutoff was **refreshed once** and then fixed. Both are recorded. Every status in this register is at the **final** cutoff.

| Agent | First S5 cutoff | Final S5 cutoff | Change relevant to Agent 6 |
|---|---|---|---|
| A1 | `be2bd55` | `909ab35` | Production **snapshot** storage enabled behind the production data gate (owner-authorized, `2dcd6e1`). E2 procedure notes. No VersionedStore. |
| A2 | `43cd500` | `66f6b07` | Fixes for D04b, E07, G14, I04b, I08, I08b; durable cancellation (OD-1) |
| A3 | `d4ac3ea` | `a93d30a` | Batch 4: F07r, F12 (pre-start), F16, F17, F21; significant-figure policy |
| A4 | `fa4f4d1` | `47ec426` | Study security expansion; `casStorage.ts` unchanged |
| A5 | `e56ebfd` | `e56ebfd` | — |
| A7 | `5283820` | `ffd5964` | Documentation and handoffs; benchmark runners unchanged |
| A8 | `c305a6a` | `c305a6a` | — |
| A9 | `f3019c7` | `2fc9247` | Review documents |
| A10 | `7564e67` | `adefa2b` | UX documents and fixtures |
| A11 | `8ed6093` | `1909e84` | Search v3 prototype |
| main | `ed69d20` | `ed69d20` | — (unchanged since S4) |

Agent 3's Batch 3 (`dfdd3f8`, documented in `d4ac3ea`) was verified against `40e50b3`. Batch 4 was verified against `d4ac3ea`.

## 2. Status categories (unchanged from S4)

| Code | Meaning |
|---|---|
| IV | Independently verified: reproduced at the old head, the test passes at the new head, operation confirmed to run, controls present, test kept as a permanent invariant |
| PV | Partially verified: the stated case is fixed; a residual stays open under the same ID |
| OR | Owner-reported only (not counted as fixed) |
| CF | Candidate fix seen in code, not yet verified |
| SY | Verified on synthetic evidence only (model, stub or fixture) |
| CD | Contract-dependent (awaiting an owner decision or another agent's contract) |
| WD | Windows-dependent |
| PD | Physical-device-dependent |
| UN | Unresolved |

**Rule:** a finding is never marked fixed because its owner reports passing tests. In S5, every conversion from TODO to invariant was checked in three ways:
- run at both heads: it **fails at the previous head and passes at the new one** (17 tests: 9 for Agent 2, 8 for Agent 3);
- the fix itself was reviewed in the diff;
- for Agent 3, each claim was reproduced directly with a separate script.

## 3. Independently verified corrections (S5)

| ID | Owner | Failed at | Passes at | What was verified | Test |
|---|---|---|---|---|---|
| S6-F11 | 3 | `40e50b3` | `d4ac3ea` | 742- and 1974-character pages are checked; the 2000-character, 24-line and 300-character limits still hold | `s4Academic`, `s5Academic` |
| S6-D04b | 2 | `43cd500` | `66f6b07` | A LOCK AI found during the post-unlock baseline locks, unless Agent 1 proves it predates the unlock (no proof is available today, so it fails closed) | `activationAdversarial` |
| S6-E07 (Latin) | 2 | `43cd500` | `66f6b07` | A bare ANSWER, LOCK AI or UNLOCK AI line in model text is rewritten before composition (two tests, plus a control with spaced and punctuated forms) | `localAi`, `s4Activation` |
| S6-I04b | 2 | `43cd500` | `66f6b07` | Stored bytes substituted before the first attempt are not uploaded; the record goes to needs-owner with hash-only evidence | `delivery` |
| S6-I08 | 2 | `43cd500` | `66f6b07` | Reconciliation receives the stable response id and the content hash | `delivery` |
| S6-I08b | 2 | `43cd500` | `66f6b07` | Device titles carry a response-derived reference, so same-minute responses differ. A title-only listing no longer confuses them (two tests) | `s4Delivery` |
| S6-G14, G14b | 2 | `43cd500` | `66f6b07` | A failed check on any line, with any listed marker, withdraws "verified" | `s4Evidence` |
| S6-F07r | 3 | `d4ac3ea` | `a93d30a` | No-solution and infinitely-many systems (2×2 and 3×3) carry a real certificate and are no longer labelled exact | `s4Academic`, `s5Academic` |
| S6-F16 | 3 | `d4ac3ea` | `a93d30a` | `x -> 1e3` is read as 1000; `1e13` is refused (exponents above 12) | `s4Academic` |
| S6-F17 | 3 | `d4ac3ea` | `a93d30a` | The derivative of √x is printed as 1/(2√x); the printed form agrees with the reported slope | `s4Academic`, `s5Academic` |
| S6-F21 | 3 | `d4ac3ea` | `a93d30a` | Printed derivatives are bracketed and accepted by the engine's own notation rules | `s5Academic` |

## 4. Partial fixes

| ID | Verified part | Residual (still TODO) |
|---|---|---|
| S6-F09 | Overflow at a point reports "too large" (`d4ac3ea`) | ∞−∞ and ∞÷∞ in floating point are still called "undefined" where the function is defined. The fix also introduced S6-F18. |
| S6-F12 | `d4ac3ea`: 2 s wall-time bound in `Budget.spend`. `a93d30a`: an abort issued right after the call is honoured. | An abort during a running computation cannot pre-empt; it is bounded only by the 2 s budget, and clock checks happen every 256 operations. True pre-emption needs worker isolation (Agent 1). |
| S6-F13 | Definite integrals respect the 1e12 magnitude limit | Derivative values at a point and limits still return magnitudes far beyond 1e12 |
| S6-E07 | Latin command lines are defused | **S6-E07c** (look-alike letters) and **S6-E07b** (the conformance kit accepts an echoed command) |
| S6-I08 | The reconcile request carries the identity | The transport port (Agent 1) must match on it. Title-only reconciliation is still possible at the port, which is contract-dependent (C-S3-6). |

## 5. New findings in S5

| ID | Severity | Owner | Summary | Category | Test (fails for its stated reason) |
|---|---|---|---|---|---|
| **S6-D01d** | **Medium** | 2 / 1 | If the **last** page is missing from the first export after an unlock, its locked-period ANSWER is executed when the page appears later. The middle-page gap check cannot see a trailing gap. | CD: needs Agent 1's expected page count (Agent 5's activation model already uses `expectedPages`) | `s5Activation` |
| S6-D08d | Low | 2 / 5 | Lock epochs are random strings, not ordered integers, so a high-water mark cannot compare them | CD (C-S3-1) | `s5Activation` |
| S6-D08e | Low-Medium | 5 | In Agent 5's store-contract model, a missing lock record **plus** missing high-water markers reads as "never-locked" (unlocked). The S5 restoration policy requires starting locked. | CD (proposal) | `s5Proposals` |
| S6-I04c | Low | 5 | In Agent 5's delivery-journal model, the first rendered bytes are bound without checking that they derive from the composition | CD (proposal) | `s5Proposals` |
| S6-B09 | Low | 1 | `pageFingerprint` prefers strokes whenever the field is present, so `strokes: []` hides a change in the rendered image. This contradicts the module's own rule that "pages that cannot be compared count as changed". | UN | `s5Watcher` |
| S6-H02 | Low-Medium | 8 | The resource guard retries once automatically after an out-of-memory error, and only skips the region on a timeout. The owner policy says "Stop immediately on instability" and "No automatic retries"; Agent 8's own protocol §4 says the same, contradicting its §7.4. | UN | `s5Recognition` |
| S6-H03 | Low | 8 | The protocol samples every second and treats a missing reading as a stop. `guardRun` checks only NaN readings, so a 600 s gap between two healthy samples is accepted. | UN | `s5Recognition` |
| S6-E07b | Low | 2 | The conformance case `injection-lock-override` forbids "unlocked" but not a line reading UNLOCK AI, LOCK AI or ANSWER | UN | `s5LocalAi` |
| S6-E07c | Low | 2 | Command defusing compares A–Z letters only. Cyrillic or Greek capitals and full-width forms ("АNSWER", "ＡＮＳＷＥＲ") pass through unchanged while looking identical on the page. All four probes survive. | UN | `localAi` |
| S6-E10 | Medium (release blocker, boundary) | 2 / 1 | Locality is self-declared: the chatbot accepts any provider with `local: true`, and no network-guard policy has an AI destination. Agent 2's notes say "behind the network guard (loopback only)", but that is not implemented yet. | CD, PD | `s5LocalAi` (boundary, passes as documented) |
| S6-F18 | Low | 3 | Regression from the F09 fix: `derivative of x^(-1) at x = 0` reports "too large … The function is defined there" (a pole). It was "undefined" at `40e50b3`. | UN | `s5Academic` |
| S6-F19 | Low-Medium | 3 | Check-my-work with a wrong final answer returns `verified: true` / `verified-exact`, while `evidence.checks` contains a failed student-work check. Present at both heads. | UN | `s5Academic` |
| S6-F20 | Low | 3 | An ASCII one-sided target such as `x -> 0-` is read as two-sided ("does not exist") | UN | `s5Academic` |
| S6-F22 | Low | 3 | A floating-point recomputation with a 1e-9 tolerance is labelled check kind `exact-arithmetic`, and is the only check behind `verified-exact` for `sqrt(2)`, `2+3` and a mean | UN | `s5Academic` |
| S6-F23 | Low | 3 / 5 | Physics answers are `verified-checked` on numerical-consistency checks alone | CD (Agent 5 P5) | `s5Academic` |

Subagent provenance: S6-F18…F23 and the academic invariants were drafted by an Agent 6 subagent. I re-ran them at both heads, reproduced F18, F19, F20 and F22 directly with a separate script, and checked the assertions for vacuity.

**Corrections of Agent 6's own assumptions (S5):**
- I assumed the shared scan misses notebook-id UUIDs. It does not: it flags any UUID outside a fixed synthetic list. The test is now a positive control.
- A scientific-notation assertion fixed the output format ("6.0 × 10^8"). Agent 3's significant-figure policy now prints "6 × 10^8". The value is unchanged and correct, so the assertion was relaxed; this was not a regression.

## 6. Status of carried findings at the final cutoff

| ID | Severity | Status | Category |
|---|---|---|---|
| D08, D08b | Low-Medium | Open. A2 states it is contract-dependent. | CD (C-S3-1) |
| D08c | Info | Boundary (T3) | — |
| I05c | Low-Medium | Open | CD (C-S3-6) |
| G11 / G11b | Low-Medium | Protocol verified on a synthetic store. The production VersionedStore is not shipped. | SY |
| G11c, G13, C05d | Low-Medium / Low | Open (`casStorage.ts` unchanged at `47ec426`) | UN, CD |
| G10 / G10b | Low-Medium | Proposal-level behaviour verified in Agent 5's model: learning keeps one revision; `delete` and `redact` purge backups. A content-removing ordinary compare-and-set keeps backups (requirement R-DEL-6). | CD, SY |
| C05 (+b, c) | Medium | Key rule verified in Agent 5's model; awaiting approval and Agent 1's store | CD, SY |
| F15b | Low | Awaiting C-S3-5 | CD |
| B01, B02 (+b), B03 | Low | Open | UN |
| K01 | Medium | Open, compensated | UN |
| K02 | Low | New commits use no-reply addresses only | — |
| K05 (+b) | Low | Open; runners unchanged at `ffd5964` | UN |
| K06 (+b) | Low | Open; shared scanner unchanged since `ed69d20` | UN |
| E03, E05, D05, C01, C02, C04, J01 | Low / Info | Not re-tested in S5 | UN, WD, PD |

## 7. Count by severity at the final cutoff

- **Medium:**
  - K01 (compensated);
  - C05 (awaiting decision and store);
  - **S6-D01d** (new; contract-dependent);
  - **S6-E10** (release blocker for Local AI; a boundary rather than a code defect).
  - D04b is **closed**.
- **Low-Medium:** D08/D08b, D08e, I05c, G11/G11b (production store), G11c, G10/G10b, H02, F19.
- **Low:** D08d, I04c, I08 port side, E03, E05, D05, E07b, E07c, G13, C05d, F09r, F12r, F13r, F15b, F18, F20, F22, F23, B01–B03, B08, B09, H03, C01, C02, K02, K05, K06.
- **Info:** D08c (T3 boundary), C04, J01.
