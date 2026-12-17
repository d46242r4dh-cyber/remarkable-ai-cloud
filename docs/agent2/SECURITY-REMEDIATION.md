# Security remediation of Agent 6's S2 findings (Agent 2, P1d)

**Status of every finding below: Fix reported. Awaiting independent verification by Agent 6.**
A finding is resolved only after Agent 6 reproduces the corrected behaviour and converts its TODO
test into an invariant. Agent 2 does not mark anything resolved.

## Method

- **Source of findings:** Agent 6's branch `claude/gracious-ptolemy-diqzze` at `e94df87`:
  - `docs/agent6/S2-FINDINGS-REGISTER.md`, `SECURITY-FINDINGS.md`, `UPLOAD-SECURITY.md`, `AI-SECURITY.md`;
  - the tests in `tests/security/agent6/`.
- **Isolation.** The tests ran in a scratch `git worktree` outside the repository. Agent 6's files were copied there unmodified and are **not** committed on this branch. No assertion was changed.
- **Reproduction** at the P1c head `6f586fc`:
  - 133 tests: 52 pass, 0 fail, 61 skipped (other agents' modules not in this tree), 20 TODO.
  - All 20 TODO tests **failed** for their stated reasons. These are Agent 2's open findings: D01, D02, D02b, D03, D04, I01, I01b, I02, E01, E02, E02c, E02d, H01, I05, I04, D06, plus the acceptance steps 4–8, the 10–12 variant, and the D03/D04 acceptance cases.
- **After correction** (same worktree, same unmodified Agent 6 files):
  - 133 tests: 52 pass, 0 fail, 61 skipped, 20 TODO.
  - **All 20 TODO tests now pass.** node:test reports them as `ok … # TODO`.
  - All 52 invariants still pass, including the S6-E06 verification (withheld answers never persist).
- **Agent 2's own regression tests:**
  - `tests/integration/ai/securityRemediation.test.ts`: 20 tests.
  - `tests/unit/context/injection.test.ts`: 15 tests.
  - Updated: `tests/unit/activation/engine.test.ts`, `tests/unit/activation/hardening.test.ts`, `tests/integration/ai/answerFlow.test.ts`.

## Findings

> **P1e:** Agent 6 S4 findings S6-D04b, E07, G14, I04b, I08 and I08b are addressed in Agent 2 ownership. D08 and I05c remain contract-dependent. Status is Agent 6's to set. See [OWNER-DECISIONS-P1E.md](OWNER-DECISIONS-P1E.md) §4.

| ID | Original reproduction (at `6f586fc`) | Correction | Regression evidence | Remaining dependencies |
|---|---|---|---|---|
| **S6-D01** (High) | A page failing recognition on the first look after an unlock was left out of the baseline; on the next look its locked-period ANSWER was answered (1 LLM call). An empty batch counted as a covered baseline | `BatchInput.complete`. `flow.handle` sets it to false when any page failed. An incomplete batch never establishes a baseline (`baseline-deferred-incomplete`). Empty batches are invalid. `engine.baseline` refuses incomplete input | Agent 6: D01, acceptance steps 4–8 pass. Agent 2: 2 tests | Agent 1 must pass the **full** export (documented) |
| **S6-D02 / D02b** (High) | A notebook missing from a completed sweep was armed with an empty baseline; its old ANSWER was answered. The unchecked sweep returned `true` | A sweep never arms anything: every notebook gets a first-look baseline. `completeBaselineSweep` without a list is refused (`no-notebooks`). INTEGRATION.md §2 corrected | Agent 6: D02, D02b, acceptance pass. Agent 2: `engine.test.ts` (2), remediation (1) | A command in a brand-new notebook right after an unlock is suppressed once (conservative). Lifting this needs trusted creation metadata from Agent 1 |
| **S6-D03** (Medium) | A lock-write failure after the LOCK AI was claimed: `recover()` abandoned it and the command became a duplicate, so the lock was never applied | The lock is written **before** the claim (`applyNewLocks`). A failure claims nothing and propagates, so the next batch retries. `recover()` applies any LOCK AI reservation left behind | Agent 6: D03 (unit and acceptance) pass. Agent 2: 2 tests | Durable lock write by the production store (Agent 5/1) |
| **S6-D04** (Medium) | A LOCK AI seen on a notebook's first look after an unlock was consumed as pre-existing; the AI stayed unlocked | On a first look, any LOCK AI never seen before is applied, also on an incomplete look. One that was already claimed never re-locks (the owner's rule that an old LOCK AI does not re-lock) | Agent 6: D04 (unit and acceptance) pass. Agent 2: 2 tests | **Owner note:** a LOCK AI written *while locked* and never seen locks once after the next unlock, then never again. This is the safe direction; recorded for owner confirmation |
| **S6-I01** (Medium) | A response composed before a lock was delivered after a later unlock | The ledger stamps every reservation with the lock epoch. `engine.authorizedFor(key)` (unlocked **and** same epoch) is checked before generation, after generation, before persistence, at the start of every delivery entry and **immediately before every transport call**. A stale composed response is abandoned; a stale unknown one is held (`held-stale-epoch`) | Agent 6: I01 and the acceptance variant pass. Agent 2: 2 tests | None for the coordinator |
| **S6-I01b** (Medium) | A lock during `reconcile()` → 1 upload | `absent` no longer re-uploads (I05), and authorization is re-checked just before dispatch | Agent 6: I01b passes. Agent 2: 1 test | None |
| **S6-I02** (Low-Med, in ownership) | One malformed ledger record (no `at`) threw `TypeError` and stopped all delivery | Ledger records are validated (kind, state, time, attempts, epoch); malformed ones are ignored by `list()` but still block re-triggering | Agent 6: I02 passes. Agent 2: 1 test | None |
| **S6-I04** (Low) | Stored PDF altered after the `%PDF-` header was uploaded (2 distinct byte sets) | A SHA-256 is recorded at first save (`pdfh-`, never replaced). Bytes are verified before every attempt. A mismatch → `needs-owner`, never uploaded | Agent 6: I04 passes. Agent 2: 2 tests (altered bytes; replaced hash) | Protects against corruption, not against an attacker who can rewrite both records (same private store) |
| **S6-I05** (Low-Med) | `reconcile()` → `absent` triggered an automatic re-upload: 2 copies on a non-idempotent tablet | `absent` is not evidence: the entry stays `delivery-unknown`, reported `needs-owner`. Only `resolveUnknown(key, 'absent')` releases one more attempt, with the same bytes and key, within the limit and epoch | Agent 6: I05 passes. Agent 2: 1 test; `answerFlow.test.ts` updated | Agent 5's K-4 adoption (contract decision) |
| **S6-I06** (Low) | Re-rendered when the stored PDF was missing after an attempt | Bytes missing or corrupt after an attempt → `needs-owner`; never re-rendered | Agent 2: 1 test | — |
| **S6-I07** (Low) | `uploadPdf` result not validated | Only `{status: 'uploaded' \| 'already-present', requestKey: <same>}` counts; anything else → `delivery-unknown` | Agent 2: 1 test (2 cases) | — |
| **S6-I08** (Low, potential) | Reconciliation receives only `{requestKey, title}`; a title match could be ambiguous | Unchanged in the coordinator; `present` is accepted only from the port | Documented (INTEGRATION.md §3) | **Agent 1:** match on the stable request key or response id embedded in the document, never on the title alone (UP-06). Contract proposal P-8 |
| **S6-D06** (Low) | Two coordinators over one store → 2 copies | Single-owner attempts: an attempt token (`att-<n>-<key>`) is claimed with `PrivateStore.putIfAbsent` before each attempt; the loser reports `owned-elsewhere`. A token older than the lease (10 min) with no recorded attempt → `needs-owner`. If the move to `delivery-pending` is refused, nothing is uploaded (S6-I03) | Agent 6: D06 passes. Agent 2: 2 tests | **Cross-process** atomicity requires the production store's `putIfAbsent` to be atomic across processes (K-1 compare-and-set, Agent 5/1). The in-memory store is atomic within one process only |
| **S6-E01** (Medium) | A provider ignoring `AbortSignal` hung the flow (mutex held); late replies were accepted | `bounded.ts`: every provider, solver, reconcile and upload call is raced against its signal; replies after the signal fired are discarded | Agent 6: E01 passes. Agent 2: 4 chatbot tests and 1 delivery test | Agent 1's transport must still destroy the socket on abort (resource release) |
| **S6-E02 / E02c / E02d** (Medium) | 114/114 control-token forms survived `neutralize`; a forged Qwen turn survived | Invisible format characters (Cf) are removed. A per-code-point NFKC **shadow** is searched for template tokens, delimiter runs and role prefixes. Only matched spans of the original are rewritten (brackets → `‹ › ¦ ⸢ ⸣`), so maths (`x²`, `a < b`, `½`) is never normalized. Model output sent back in the repair turn is neutralized too | Agent 6: E02, E02c (114/114), E02d pass. Agent 2: 44 tokens × 6 forms, maths preservation, visibility override and lock tests | **Runtime protection is NOT claimed.** Whether Ollama/qwen2.5 parses special tokens in content needs Agent 1's canary test (P-AI-4). Agent 1's provider should add an equivalent second layer |
| **S6-H01** (Low) | Extreme finite plot values (±1.7e308) put `NaN` into the content stream | Figure values must satisfy \|v\| ≤ 1e15 (larger values are dropped with a note). PDF numbers are clamped and never NaN, Infinity or exponent form | Agent 6: H01 passes | — |
| **S6-E06** | Fixed in P1c and independently verified by Agent 6 | **Preserved**: Agent 6's acceptance test still passes | Agent 6 invariant | — |

## Agent 5 register: Agent 2 composition-policy and activation defects (advisory)

Agent 5's `DEFECT-REGISTER.md` and `I5-HINT-POLICY.md` (`claude/laughing-carson-w2zon4` @ `3821dcb`) list further Agent 2 defects. They were reproduced with Agent 5's compatibility suites, run read-only in an isolated worktree with `A5_IMPL_A2` pointing at a copy of the Agent 2 tree. The suites went from 30 failures at `6f586fc` to 3 after correction, with no new failures by test identity (`CONTRACT-COMPATIBILITY.md` §4). **Status: fix reported, awaiting independent verification.**

| ID | Reproduction | Correction | Regression evidence |
|---|---|---|---|
| **D-24** (High) | A clarification or Not-supported section bypassed the leak screen in hint mode, and the leaked text was remembered | These sections are screened against withheld facts. They may quote or ask about values but never state a result or announce the answer; on a leak they are withheld and the standard hint is shown. Memory stores only what was shown | `learning.test.ts` (2) |
| **D-25** (Medium) | 0.5 vs 1/2 vs `\frac{1}{2}`, 4.0 vs 4, and 9.0 × 10^5 vs 9.0e5 vs 900000 were not recognized as the same value | Numbers are compared as canonical values: fractions, decimals and scientific notation | `learning.test.ts` (3 questions × 2–3 forms) |
| **D-28** (Medium) | An answer value that also occurs in the question, or is 0 or 1, was protected only as `x=3`; "then x is 3" was delivered | Statements are matched in the forms `x = v`, `v = x`, "x is v", "x equals v" and "x becomes v", with any equivalent number form and word boundaries kept. Only a statement written in the question itself is exempt | `learning.test.ts` (4 cases plus 1 kept quote) |
| **D-19** (A2 policy) | With no final answer known, "Divide 8 by 2 to get 4." was delivered as a hint | Controlled hint structure (`hintProblem`): when no withheld answer is known, a hint or work-checking note may not introduce a new value, state a result or announce the answer | `learning.test.ts` |
| **#16c** (D-06 class) | A correction stated only inside a check note ("8 divided by 2 is 4") was shown in check-my-work mode | Work-checking notes follow the same controlled structure | `learning.test.ts` |
| **#19** (precision) | — (would have regressed with an over-strict rule) | When the withheld answer is known, the precise fact match decides, so "Divide 14 by 7" is kept beside a withheld 4 | `learning.test.ts` |
| **D-22** (High) | A copied notebook first seen after a complete sweep got an empty baseline | Covered by the S6-D02 correction (first look, never an empty baseline) | Agent 5 `a2.compat` ext D3 passes |
| **K-7 #4** | An export with a gap at page 0 established the baseline, and the old ANSWER on the missing page was later answered | A batch is complete only if its page indexes are exactly 0..n-1 | `securityRemediation.test.ts` |
| **D-23** | An aborted delivery pass leaves `composed`; the next pass may deliver | **Updated (P1e, then P1f; Agent 5 H2-1).** Cancelling a **request** is implemented: `cancel(requestKey)` writes a durable `cxl-<key>` marker; the request is abandoned (`abandoned-cancelled`), never resumed, and even the owner's resend is refused. Cancelling a **pass** (an aborted signal) cancels only what that pass claimed: an unclaimed `composed` entry stays `composed`, and lock and epoch are re-checked before any later dispatch. Whether a cancelled pass should also abandon its requests is the OD-1 scope question (owner decision pending) | Agent 5 K-3 #24b expects pass-level abandonment and fails until OD-1 scope is decided |
| **K-6 #36b/c** | Corrupt stored PDF before any known send | Never re-rendered and never uploaded. Ends in `needs-owner` (Agent 6 §2.14), where Agent 5's reference expects `failed` | Divergence recorded in `CONTRACT-COMPATIBILITY.md` §2 |

**Limitations (documented in tests, not claimed):**

- Unit-scaled restatements, such as 900 kJ for 9.0 × 10^5 J, are not recognized when the answer is known.
- Worded values ("one less than five") are not recognized.
- No paraphrase-proof detection is claimed.

## Not addressed here (outside ownership or not reproducible in the cloud)

- **S6-E03** (memory keyed by a run-local handle): Agent 1 must supply stable notebook keys (P-2). The memory module keeps its current behaviour.
- **S6-E05** (token estimate): the estimator is unchanged. Agent 1 must compare `prompt_eval_count` on the PC.
- **S6-D05** (page-cell-only identity) and **S6-D07** (copy to another notebook): documented limitations, unchanged.
- **S6-I03:** covered by the S6-D06 change (refused advance → no upload).
- Every other finding belongs to Agents 1, 3, 4 or 5.

## Physical and runtime checks still required (not performed)

- **P-AI-4:** special-token parsing in Ollama with qwen2.5:1.5b (Agent 1, canary test).
- Duplicate behaviour of the physical tablet upload. `idempotentUploads` stays unset; it is never assumed.
- Atomic `putIfAbsent` across processes in the production store.
