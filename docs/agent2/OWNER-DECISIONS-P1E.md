# P1e: owner decisions, security remediation and leak-guard equivalences (Agent 2)

**Status.** The three owner decisions in this document are implemented **subject to the owner's explicit approval**, as the P1e assignment states. Nothing here is called resolved on the strength of Agent 2's own tests: Agent 6 verifies independently.

**Constraints.** All tests are synthetic. Nothing here touches the tablet or Ollama, makes uploads, adds storage keys outside `src/ai/delivery.ts` and `src/activation/engine.ts`, or changes shared contracts.

## 1. OD-1: a cancelled delivery never resumes automatically

### Rules

| Moment of cancellation | What happens | Code | Test (`tests/integration/ai/securityRemediation.test.ts`, "P1e OD-1") |
|---|---|---|---|
| Before generation (recognition aborted) | No model call; no command accepted | flow | cancellation before generation |
| During generation | Abandoned; never stored; never answered later | flow | cancellation during generation |
| `cancel(key)` while generating | Flow checks the durable marker before saving and abandons | `answerFlow.ts` | durable cancel(key) while generating |
| After composition | `cancel(key)` marks the record, then `abandoned`; no pass uploads it; `resolveUnknown('absent')` is refused | `delivery.ts cancel` | cancellation after composition |
| Before upload (pass aborted after the claim) | `abandoned-cancelled`; the claim token is dropped | `upload()` | cancellation before upload |
| During upload (bytes may have been sent) | Marked `during-upload`, then `delivery-unknown`. It is **kept for reconciliation**; never retried, even when the port is idempotent; `resolveUnknown('absent')` is refused; `'present'` is still accepted | `upload()` | cancellation during upload |
| Abort races a "not sent" error | The bounded call reports the abort first, so the outcome counts as ambiguous (fail closed) and the record is never uploaded | `bounded.ts` | abort racing a not-sent error |
| During reconciliation | Marked `during-reconciliation`; never asked or uploaded again automatically | `settleUnknown` | cancellation during reconciliation |
| Restart | The durable `cxl-<key>` marker survives. A composed entry carrying it is abandoned on the next pass, even if the process crashed before moving it | `deliverPending` | restart after cancellation |
| Lock then unlock | The cancelled record stays held (`held-locked`, then `held-stale-epoch`). Never uploaded; the owner cannot release it for a retry | — | lock and unlock after cancellation |
| Concurrent cancel and delivery | A cancel between the claim and dispatch prevents the upload | `upload()` re-checks the marker | concurrent delivery and cancellation |

### Marker and evidence storage

- **Marker:** `cxl-<key>` is written with `putIfAbsent`, so the first reason is kept. `remove()` never deletes it. An unreadable marker counts as cancelled.
- **Evidence:** `ev-<key>` records `{v, reason, at, attempts, expectedSha256, actualSha256, bytes}` and nothing else. It holds no title, no text and no PDF content.

### Divergence from Agent 5 #24b (not concealed)

- **Agent 5's reference:** a pass whose signal is **already aborted** abandons every composed entry, including entries it never claimed.
- **Agent 2's position:** a cancelled pass cancels only what it had **claimed**. Durable cancellation of a specific response is `cancel(key)`.
- **Reason:** the delivery signal is also the shutdown signal. Under Agent 5's rule, every application exit during a pass would silently discard answers that were never attempted.
- **Status:** #24b still fails (expected). Owner decision requested: either a separate cancel-all operation, or adoption of Agent 5's rule.

## 2. Corrupt stored PDF: `needs-owner` is terminal

- **Corrupt or missing after an attempt:** goes to `needs-owner` with evidence `pdf-corrupt` or `pdf-missing-after-attempt` (hashes and size only). The bytes are kept for the owner. The response is never re-rendered and never uploaded.
- **Substituted before the first attempt (S6-I04b):** before any attempt the stored bytes are compared with a deterministic re-render of the composed response. A mismatch goes to `needs-owner` with evidence `pdf-substituted`, carrying the expected hash of the re-render and the actual hash of the stored bytes. It is never uploaded and never silently overwritten.
- **Agent 5 #36b/#36c:** Agent 5 expects `failed`; Agent 6 §2.14 and the owner decision say `needs-owner`. Agent 2 follows the owner decision, so the divergence remains documented.

## 3. Historical LOCK AI

### Interface

`ActivationConfig.provenance?: CommandProvenance` is supplied by Agent 1. It is not a shared contract.

```ts
pageUnchangedSinceEpochStart(notebook, pageIndex, epoch): Promise<boolean | null>
```

It returns `true` only when the device version of the page recorded at unlock still matches. No clocks are involved.

### Behaviour

| Case | Result | Note |
|---|---|---|
| Proven older than the unlock (first look or baseline) | Claimed as pre-existing; never re-locks, now or later | `historical-lock-ignored` |
| Age unknown: no provenance, `null`, `false`, a throw, or no identity | **Fail closed:** the lock applies and every command found is consumed, so the next owner unlock is final | `lock-age-unknown` (owner intervention requested) |
| A LOCK AI written after the first look | Locks immediately, whatever the provenance says. This preserves first-look lock protection | — |

`engine.baseline()` follows the same rules (Agent 6 S6-D04b) and returns the existing `'locked'` result. No new interface value is added.

## 4. Agent 6 S4: open findings in Agent 2 ownership

Run against Agent 6 `eaf9729`; Agent 6 tests are unmodified.

| Finding | Change | Agent 6 test in this tree |
|---|---|---|
| S6-D04b | baseline handles LOCK AI as in §3 | passes (TODO now ok) |
| S6-E07 | model text: a line that is loosely an activation command becomes `the command word “…”`, with a warning | both pass |
| S6-G14 | any line of a verification section with ✗ ✘ × ❌, "failed", "does not hold" or ≠ withdraws "verified" (fails closed) | both pass |
| S6-I04b | §2 substitution check | passes |
| S6-I08 | `reconcile()` receives `responseId` and `contentHash` (`ReconcileRequest`, additive) | passes |
| S6-I08b | titles include seconds; the device title carries `· ref <10 hex of sha256(requestKey)>` (`deviceTitle`) on every attempt and query | both pass |
| S6-D08 (+b, c) | **Not changed.** Detecting lock-record rollback needs a monotonic generation in a new durable key, which is a storage change, contract C-S3-1 | open (CD, owner) |
| S6-I05c | **P1f follow-up:** a self-declared `idempotentUploads` is ignored; only guarantees issued by `claimUploadGuaranteeIssuer()` count. Issuing them for the physical tablet still needs recorded device evidence, contract C-S3-6 (Agent 1) | candidate fix |

The status of each finding is Agent 6's to set.

## 5. Leak guard: deterministic equivalences (section F)

### Equivalences

Comparison only (`findLeaks` and `answerFacts`). The structural hint rule is unchanged, so "two sides" and "three steps" stay acceptable.

- **Radicals (Agent 5 D-30):** `\sqrt{2}`, `√2`, `√(2)`, `sqrt(2)` and `\sqrt[3]{x}` share one form, and their decimal value is a fact.
- **Rounded values:** a decimal with at least 3 significant digits that rounds a withheld value matches ("1.414", "35.36").
- **Number words in value position:** "x is four", "you get twenty-five", "two point five", "minus three", "three and a half".
- **SI prefixes:** "900 kJ" = "0.9 MJ" = "9.0 × 10^5 J". Pure powers of ten are not facts, so "multiply by 1000" is kept.
- **Percentages:** "25%" = "0.25" = "25 percent".
- **Multiple choice:** naming the withheld option, or ruling out every other option, is a leak. Ruling out one option is kept.

### Not covered (no paraphrase-proof claim)

- free-form worded relations ("one less than five");
- unit words without symbols ("kilojoules");
- cumulative leakage across several turns or hints;
- equivalent expressions that need algebra to compare.

## 6. Evidence

- **Focused suite:** 493 of 493 pass at checkpoint 1; 580 of 580 at checkpoint 4.
- **At checkpoint 4:** Agent 6 has 140 passing and 0 failing in S4. Agent 5 has 4 failures: #24b, #36b and #36c (documented divergences) and D-08 (needs a contract). Relative to the baseline, D-04b and the √2 notation case are fixed.
- **Agent 5 compat at `e56ebfd`** (112 tests):
  - baseline `43cd500`: 6 failures;
  - P1e: 5 failures. D-30 is fixed and 0 are new by identity.
  - Remaining: #24b (§1 divergence), #36b and #36c (§2 divergence), and two TODOs against Agent 1's mock.
- **Agent 6 at `eaf9729`:** 282 tests, 0 failures.
  - In this tree, the TODOs for D04b, E07, G14, I04b, I08 and I08b now pass.
  - Still open: D08 (+b, c) and I05c (contract-dependent), and K06 (the shared privacy scan, not Agent 2).

## 7. Section E: reasoning orchestration (with Agent 3; no competing solvers)

Agent 3's deterministic results stay authoritative. Agent 2 only labels and guards them.

| Engine result | What the model is told | Model's own answer | Model step or explanation stating a different value for an engine variable | Document `verified` |
|---|---|---|---|---|
| Verified (no failed check) | "Verified engine results (authoritative…)" | Removed | **Removed**, with a warning | true |
| Not verified | "Engine results … NOT verified; do not present them as certain" | Removed; warning "check both" | **Kept**; the disagreement is reported ("check both") | false |
| Failed check (any line, S6-G14 markers) | "Engine results with a FAILED check … explain what failed" | Removed | Kept and reported | false |
| No engine result | Model answer, labelled AI-generated | Kept | — | false |

- **Contradiction test (`resultStatements`):** compares canonical `name=value` statements. `x = 0.5` and "x is one half" agree. A value the engine itself lists (one of two roots) is not a contradiction. A language model never overrides a verified result.
- **Other categories:** curated reference sections (P1d) and approximate values (evidence suffix) are unchanged. An unsupported result is never labelled verified.

## 8. Section F: remaining limits

- **Memory:** conversation memory stores only what was shown (P1c), so a withheld answer never reaches a later prompt.
- **Cumulative hints:** several hints, each acceptable, can together walk a student to the answer. This is legitimate tutoring and is not detected as leakage.
- **No paraphrase-proof claim:** the guard is bounded deterministic normalization (§5).

## 9. Sections H and I

- **H, conformance kit:**
  - `P1E_CONFORMANCE_CASES` adds 12 cases: physics, biology, instruction, LaTeX, injection, special tokens, missing data, engine contradiction, essay and budget.
  - New checks: hint leak, no new numbers, engine not contradicted.
  - `runConformanceSuite` runs the cases sequentially and `summarizeRuns` summarizes them.
  - Agent 1 follows the procedure in [CONFORMANCE-PROCEDURE.md](CONFORMANCE-PROCEDURE.md). No model was called from the cloud.
- **I, integration readiness:**
  - Acceptance tests I-1..I-10.
  - Ledger compare-and-set from atomic create.
  - Crash recovery stays conservative.
  - Details: [INTEGRATION-HANDOFFS-P1E.md](INTEGRATION-HANDOFFS-P1E.md).
