# Security findings register (Agent 6, S1)

> **S2 update (2026-12-15).** The current status of every finding, the S2 columns (original commit, latest reviewed commit, status, evidence, regression result, uncertainty, integration blocking) and 9 new rows are in **[S2-FINDINGS-REGISTER.md](S2-FINDINGS-REGISTER.md)**. This file keeps the S1 detail.
>
> **Correction:** the S1 report's "11 medium" was a counting error. The table below lists **10** Medium findings. S1 totals: 2 High, 10 Medium, 9 Low-Medium, 26 Low, 9 Info, 1 resolved (57 IDs).

**Status:** S1 result. Open until the owning agent fixes the finding and the named regression test passes without its `todo` marker.
**Evidence:** the S1 work used synthetic inputs only, with in-memory stores, stub models and loopback-only or pure functions. No tablet, real notebook, owner PC or external host was used. Each proof-of-concept was re-run against the branch head listed below. Regression tests are in `tests/security/agent6/`; [SECURITY-REGRESSION-PLAN.md](SECURITY-REGRESSION-PLAN.md) explains how to run them.

## Branch heads verified (2026-12-15)

| Tree | Branch | Commit reviewed → re-verified |
|---|---|---|
| main | `main` | `ed69d20` |
| Agent 1 | `agent1/b1-b2-preparation` | `9b552bf` → `84c5fc5` |
| Agent 2 | `claude/hopeful-hypatia-airb3y` | `b37fdb5` → `0a9aa26` |
| Agent 3 | `claude/gracious-franklin-mu1roc` | `7526181` → `fd1e42a` |
| Agent 4 | `claude/cool-johnson-gv6yvt` | `01bef9a` → `c2a773f` → `5f3840c` (tests) |
| Agent 5 | `claude/laughing-carson-w2zon4` | `f6ab594` / `31bfd31` (documents only; read for coordination) |

## Classification

- **Class**
  - **CV:** confirmed vulnerability. A safety or security property is broken.
  - **CD:** confirmed correctness defect with security implications.
  - **PR:** potential risk. The mechanism is confirmed, but whether it causes harm depends on a component that does not exist yet.
  - **MV:** missing verification.
  - **AL:** accepted architectural limitation.
- **Severity:** critical, high, medium, low or info. No finding is rated critical, because every confirmed path needs a precondition: a recognizer failure, an incomplete listing, a crash at a precise moment, or a later integration step.
- **Confidence:** high means a proof-of-concept reproduced the issue at the head listed. Medium means it was established by reading the code; usually the code is Windows-only and cannot run here.

## Summary

| ID | Sev | Class | Owner | Title | Test |
|---|---|---|---|---|---|
| S6-D01 | **High** | CV | 2 | Partial first-look baseline arms an ANSWER written while locked | `activation.test.ts` |
| S6-D02 | **High** | CV | 2 | Unchecked or incomplete baseline sweep arms unbaselined notebooks | `activation.test.ts` |
| S6-D03 | Medium | CV | 2 | Failure between LOCK AI reservation and lock write loses the lock permanently | `activation.test.ts` |
| S6-D04 | Medium | CV | 2 | LOCK AI on a notebook's first look after unlock is consumed, not applied | `activation.test.ts` |
| S6-I01 | Medium | CV | 2 | Response composed before a lock is delivered after a later unlock; no lock re-check after reconcile | `activation.test.ts` |
| S6-E01 | Medium | CV | 2 | A provider that ignores cancellation hangs the flow and holds the mutex; late replies are accepted | `activation.test.ts` |
| S6-E02 | Medium | PR | 2 (+1) | Chat-template control tokens pass through `neutralize` | `activation.test.ts` |
| S6-G01 | Medium | CV | 4 | Flashcard decks hold note text and history outside memory controls and outside "delete everything" | `study.test.ts` |
| S6-G02 | Medium | CV | 4 | Age-based retention applied only on the next write | `study.test.ts` |
| S6-F03 | Medium | CD | 3 | Off-screen graph declared "no real values", `verified: true` | `science.test.ts` |
| S6-F01 | Medium | CD | 3 | `log()` of any exact number refused as a size limit | `science.test.ts` |
| S6-K01 | Medium | CD | 1 | Dependency-boundary test misses bare built-ins, `getBuiltinModule`, `eval`, indirect `fetch` | `repository.test.ts` (closes the gap) |
| S6-F04 | Low-Med | CD | 3 | Divergent definite integral given a finite number | `science.test.ts` |
| S6-F05 | Low-Med | CD | 3 | Correct derivative marked a mistake with certainty (domain sampling) | `science.test.ts` |
| S6-F06 | Low-Med | CD | 3 | Linear-algebra claim check compares strings | `science.test.ts` |
| S6-F08 | Low-Med | CD | 3 | "25 C" read as coulombs in a verified answer | `science.test.ts` |
| S6-G03 | Low-Med | CV | 4 | `deleteTopic` leaves mastery, misconceptions, goals and priorities | `study.test.ts` |
| S6-G04 | Low-Med | CV | 4 | Tutoring-session memory check outside the store lock undoes disable-and-delete | `study.test.ts` |
| S6-G05 | Low-Med | CD | 4 | Deck read-modify-write without lock or revision loses cards | `study.test.ts` |
| S6-E03 | Low-Med | PR | 2 / 1 | Conversation memory keyed by the run-local `NotebookHandle` | plan |
| S6-I02 | Low-Med | CD | 2 | One malformed ledger record stops all delivery | `activation.test.ts` |
| S6-B01 | Low (Med when wired) | CD | 1 | `nextPoll` with a NaN interval removes the polling floor | `device.test.ts` |
| S6-B02 | Low | CD | 1 | Page changes keyed by index; deleted pages unreported, duplicates accepted | `device.test.ts` |
| S6-B03 | Low | CD | 1 | Metadata field becoming unknown classified as unchanged | `device.test.ts` |
| S6-B05 | Low | CD (doc) | 1 | B1 procedure budgets `doctor` at 0 requests; it sends 1 | plan |
| S6-B08 | Low | PR | 1 | Code-location query ignores owners of items inside the tree | plan |
| S6-C01 | Low | PR | 1 | `readSmallFile` checks with `lstat` then opens with link-following `open` | plan |
| S6-C02 | Low | PR | 1 | Storage-location ACL check covers the target only, not ancestors | plan |
| S6-D05 | Low | CD | 2 | Moved ANSWER answered again under page-cell-only identity | plan |
| S6-D06 | Low | PR | 2 / 1 | No cross-process exclusion around activation and delivery | plan |
| S6-I03 | Low | PR | 2 | `upload()` ignores a failed move to `delivery-pending` | plan |
| S6-I04 | Low | PR | 2 | Stored response PDF has no integrity check beyond its header | plan |
| S6-I05 | Low | PR | 1 / 5 | ARCHITECTURE §5 "retry once" after an absent re-listing can duplicate | plan |
| S6-H01 | Low | CD | 2 | Extreme finite plot values put NaN into the PDF content stream | `activation.test.ts` |
| S6-E05 | Low | PR | 2 | Token estimate (3.5 chars/token) is optimistic for CJK and symbol-heavy text | plan |
| S6-E06 | Low | PR | 2 | Hint-mode answers withheld from the page are still written to conversation memory | plan |
| S6-G06 | Low | CD | 4 | Configuration and deletion calls create scope records while memory is off | `study.test.ts` |
| S6-G07 | Low | CD | 4 | Malformed deck `refs` raises a raw `TypeError`; scope/deck records lack checksums | `study.test.ts` |
| S6-G08 | Low | CD | 4 | Expired tutoring sessions are listed and kept indefinitely | `study.test.ts` |
| S6-G09 | Low | PR | 4 | Answer guard misses paraphrased intermediate results without step sections | plan |
| S6-F07 | Low | CD | 3 | Hard-coded `passed: true` verification claims in linear algebra | plan |
| S6-F09 | Low | CD | 3 | Float overflow reported as a domain error | plan |
| S6-F10 | Low | CD | 3 | A graph-range error discards a valid physics answer | `science.test.ts` |
| S6-F11 | Low | CD | 3 | Effective input limit 600 characters, not the documented 2000 (fails closed) | plan |
| S6-F12 | Low | PR | 3 | Abort signal cannot interrupt a synchronous engine run (budget still bounds it) | plan |
| S6-F13 | Low | CD (doc) | 3 | Documented 1e12 magnitude limit not applied in calculus | plan |
| S6-K02 | Low | MV | 1 / owner | Privacy scan not enforced in cloud sessions; it does not cover commit metadata | plan |
| S6-B04 | Info | CD | 1 | Empty page and one empty stroke share a fingerprint | — |
| S6-B06 | Info | AL | 1 | Test-runner gate is the `NODE_TEST_CONTEXT` variable | — |
| S6-B07 | Info | AL | 1 | `powershell.exe` located through `SystemRoot` | — |
| S6-B09 | Info | PR | 1 | `assertCodeLocationProtected` accepts query overrides outside tests | — |
| S6-C03 | Info | CD | 1 | `checkRootPath` accepts trailing dot or space, `CON`, 8.3 names (later checks fail closed) | — |
| S6-C04 | Info | MV | 1 | Production storage, ACLs, reparse points and NTFS atomicity cannot be run in the cloud | physical gate G-S1 |
| S6-D07 | Info | AL | 2 | A page copied into another notebook is answered again (claims are per notebook) | — |
| S6-E04 | Info | PR | 2 / 3 | Solver text is placed outside data delimiters as "authoritative" (neutralized; parser-normalized) | — |
| S6-J01 | Info | MV | 1 | No Ollama transport exists; every loopback, redirect, size and model-pull control is still design-only | gate G-J1 |
| S6-F02 | — | resolved | 3 | Factorial silently dropped (fixed at `fd1e42a`; kept as passing regression) | `science.test.ts` |

## Detailed findings

Each entry gives:
1. ID
2. Severity
3. Confidence
4. Component
5. Branch and commit
6. Location
7. Description
8. Impact
9. Preconditions
10. Existing safeguards
11. Evidence
12. Mitigation
13. Owner
14. Regression test
15. Uncertainty

### S6-D01: Partial first-look baseline arms an ANSWER written while locked

1. S6-D01
2. **High**
3. High
4. Activation engine, answer flow
5. Agent 2 `0a9aa26`
6. `src/ai/answerFlow.ts` `handle` (drops failed pages, then calls `processBatch`); `src/activation/engine.ts` `validBatch`, `establish` (marks stroke coverage complete for the pages it received); `engine.baseline` accepts `pages: []`
7. With no baseline after an unlock, `handle` builds the baseline only from the pages that were recognized. A page that failed recognition is left out of the baseline. On the next look, its pre-existing `ANSWER` is treated as new. An empty batch also counts as a fully covered baseline.
8. A command written while the AI was locked, including during an exam lock, is answered after the unlock. This breaks SPEC §4.1 and Agent 2's own guarantee in ACTIVATION-SAFETY.md.
9. The AI is unlocked with no completed sweep. A transient recognizer failure occurs on the page holding the old command, or the export is empty.
10. `flow.baseline` refuses a batch that has failures; `handle` does not. The ledger prevents duplicates but not first activations.
11. Synthetic flow with a recognizer that fails page 0 once: first look gives `failures [provider-error]` and `baseline-established`; second look gives `composed` with 1 LLM call.
12. Never establish a baseline from an incomplete or empty batch. Pass a `complete` flag or the expected page count in `BatchInput`. In `handle`, stop before `processBatch` when any page failed and no baseline exists.
13. Agent 2
14. `S6-D01` in `activation.test.ts`, currently TODO. Also add an empty-batch variant.
15. The impact depends on the real recognizer's failure rate. The mechanism itself is deterministic.

### S6-D02: Unchecked or incomplete baseline sweep arms unbaselined notebooks

1. S6-D02
2. **High**
3. High
4. Activation engine; integration guide
5. Agent 2 `0a9aa26`
6. `engine.ts` `completeBaselineSweep(epoch, notebooks?)`, where `notebooks` is optional; `currentBaseline` treats a notebook first seen after the sweep as empty; `docs/agent2/INTEGRATION.md` §2 step 3 tells Agent 1 to use the unchecked form
7. Any notebook missing from the sweep, for example one created while locked, a truncated listing or sync lag, is armed with an empty baseline. All of its existing commands become new.
8. Commands written while locked activate after the unlock.
9. A listing that misses a notebook, or use of the unchecked form, which the guide currently recommends.
10. `completeBaselineSweepChecked` refuses missing baselines for the notebooks that are listed.
11. Checked sweep of `[nb-1]`, then `processBatch(nb-2 with ANSWER)` gives 1 answer. The unchecked sweep returns `true`.
12. Make `notebooks` mandatory, or remove the unchecked form. Give a notebook first seen after the sweep a first-look baseline, unless trusted metadata proves it was created after the unlock. Correct INTEGRATION.md.
13. Agent 2, with Agent 1 for listing completeness
14. `S6-D02` and `S6-D02b`, currently TODO
15. None about the mechanism.

### S6-D03: Lock lost when the write fails after reservation

1. S6-D03
2. Medium
3. High
4. Activation engine
5. Agent 2 `0a9aa26`
6. `engine.ts`: the LOCK AI claim and ledger reservation happen before `lock.handwrittenLock()`; `recover()` abandons `reserved` entries
7. The command is claimed first. If the lock write throws, `recover()` abandons the entry, and later batches treat the command as a duplicate.
8. A handwritten `LOCK AI` is silently never applied.
9. A crash or store error at that exact point.
10. Other paths fail closed.
11. A failing `handwrittenLock`, then `recover()`, then reprocessing gives `duplicate LOCK_AI` and `locked: false`.
12. Apply the lock before claiming. It is idempotent and the safe direction. Alternatively, have `recover()` re-apply the lock for `LOCK_AI` entries.
13. Agent 2
14. `S6-D03`, currently TODO
15. Real crash timing is not modelled. The I/O-error path is deterministic.

### S6-D04: LOCK AI on a first look after unlock is not applied

1. S6-D04
2. Medium
3. High
4. Activation engine
5. Agent 2 `0a9aa26`
6. `engine.ts` first-look branch: every command found while establishing the baseline is consumed as pre-existing
7. A `LOCK AI` written after the unlock, but seen on the notebook's first look, is ignored.
8. The user believes the AI is locked when it is not. This is the unsafe direction.
9. The first look at a notebook after an unlock.
10. None for this path.
11. Unlock, then `processBatch` with only `LOCK AI` gives `baseline-established` and `locked: false`.
12. Apply any `LOCK AI` found during a first look. This direction is always safe.
13. Agent 2
14. `S6-D04`, currently TODO
15. Agent 2 may decide this is intended. It should be recorded as a decision, because it contradicts "lock wins".

### S6-I01: Lock epoch not bound to delivery

1. S6-I01 (includes the post-reconcile re-check)
2. Medium
3. High
4. Delivery coordinator
5. Agent 2 `0a9aa26`
6. `src/ai/delivery.ts` lock checks before `settleUnknown` only; `answerFlow.ts` stores no epoch with the response or the ledger entry
7. (a) A response composed before a PC lock or exam lock is uploaded after the next unlock. (b) A lock applied while `reconcile()` is running is not noticed before `uploadPdf`.
8. An answer generated before an exam lock is delivered after it. A lock applied during delivery is ignored.
9. A lock, then an unlock, with no delivery pass in between; or a lock applied during a slow reconcile.
10. No delivery happens while the AI is locked at the start of a pass. Unknown outcomes are not retried.
11. Exam lock, expiry, `pcUnlock`, then `deliverPending` gives `delivered`. Lock during reconcile gives `uploads while locked: 1`.
12. Store the epoch with the reserved entry and the response. Abandon anything whose epoch differs from the current one. Re-read the lock immediately before every `uploadPdf`.
13. Agent 2
14. `S6-I01`, currently TODO. Add a reconcile-time lock variant.
15. Whether an answer composed before an exam should ever be delivered is the owner's policy call. The recommended default is to abandon it.

### S6-E01: Deaf provider hangs the flow

1. S6-E01
2. Medium
3. High
4. Chatbot
5. Agent 2 `0a9aa26`
6. `src/ai/chatbot.ts`: the timeout only aborts the signal; `llm.complete` and `solver.solve` are awaited without a race; a late reply is accepted
7. A provider or transport that ignores `AbortSignal` never settles.
8. `flow.handle` never releases the request mutex. Every later request returns `busy`, so answering stops until restart. A late reply after a timeout is still used.
9. A hung Ollama connection, or a transport bug.
10. The `local` provider check; the mutex.
11. The deaf provider is still pending after 1500 ms with a 100 ms timeout. A late reply is accepted.
12. Race every provider or solver call against an abort-rejecting promise, check `timeout.aborted` after the call returns, and discard late replies.
13. Agent 2. Agent 1's transport must also honour abort.
14. `S6-E01`, currently TODO
15. None.

### S6-E02: Chat-template tokens survive neutralization

1. S6-E02
2. Medium (potential)
3. High for the mechanism. Whether qwen2.5 under Ollama treats them as special tokens is not verified.
4. Untrusted-content handling
5. Agent 2 `0a9aa26`
6. `src/context/untrusted.ts` `neutralize`
7. `<|im_start|>system`, `<|im_end|>`, `[INST]` and look-alike characters such as full-width `＞` pass through unchanged.
8. If the template engine tokenizes special tokens inside message content, notebook text could open a forged system turn.
9. Hostile or copied notebook text, and a runtime that parses special tokens in content.
10. Delimiter and role-prefix neutralization. Output is schema-validated. There are no tools, so the worst case is a misleading answer, not an action.
11. `poc6_injection.ts`: the tokens survive unchanged.
12. Escape `<|…|>`, `[INST]`, `<s>` and `</s>`. NFKC-normalize before delimiter checks. Agent 1 should verify on the PC whether Ollama parses these tokens in user content.
13. Agent 2; physical verification by Agent 1
14. `S6-E02`, currently TODO
15. The runtime behaviour has not been verified.

### S6-G01: Flashcard decks outside memory controls

1. S6-G01
2. Medium
3. High
4. Study service, flashcards
5. Agent 4 `5f3840c`
6. `src/study/service.ts` `addCardsFromNotes` / `saveDeck`; `flashcards.ts` deck serialization; `memory.deleteAll` / `disable({deleteRecords})` / `deleteScope` touch only `learning-memory`
7. Decks store card text copied from notes, the raw `refs.snapshot`, SRS state and per-card grade history, even while memory is off. "Delete everything" does not remove them. The dashboard, practice and revision plans read them while memory is off. `memory.review().storedFields` says notebook content is not stored.
8. The privacy promise and the deletion promise are both incomplete. The user is personalized after opting out.
9. Any flashcard use.
10. `engine.deleteDeck` exists as of `c2a773f`, but it is separate and not called by `deleteAll`.
11. `poc1-deck.ts` at `c2a773f`: `study` keys after full deletion are `['deck.default']`, and the deck holds the note text, the snapshot and the history.
12. Include decks in `deleteAll`/`deleteScope`, or list them in `review()` as user content. Fingerprint or drop snapshot references. Do not use deck history for personalization while memory is off. Correct `storedFields`.
13. Agent 4
14. `S6-G01` and `S6-G01b`, currently TODO
15. The owner may class decks as user-created documents, not learning memory. If so, document that and list decks in the review screen.

### S6-G02: Retention only on write

1. S6-G02
2. Medium
3. High
4. Learning memory, profile
5. Agent 4 `5f3840c`
6. `src/study/memory.ts` retention applied only inside `record`/`setRetention`; `profile.ts` history has no age limit
7. Events older than `maxEventAgeDays` remain readable and keep driving weaknesses, the dashboard and the tutor until the next write. Lowering limits does not prune the profile.
8. Retention settings are not honoured.
9. Normal use.
10. A count cap exists.
11. `poc2-retention.ts`: 60 days later, 4 events with a 7-day limit.
12. Filter on read in `readScope`. Prune the profile by age and in `setRetention`.
13. Agent 4
14. `S6-G02`, currently TODO
15. None.

### S6-F01, F03–F13: Scientific correctness and confidence defects (Agent 3, `fd1e42a`)

**Common fields**
- **Component:** the subject engines.
- **Preconditions:** a normal student question. No hostile input is needed.
- **Safeguards that held:** input caps, parser limits, the BigInt digit cap, the polynomial degree cap, budgeted loops, the matrix size cap, graph validation, and mapping every error to a structured result. 12,000 fuzzed calls produced no uncaught exception and no time over 11 ms ([AI-SECURITY.md](AI-SECURITY.md) §F).
- **Impact:** the class is CD, not a vulnerability. A false `verified: true` or a false "certain mistake" damages learning and trust. SPEC §6 says the engine is authoritative over the model, so these defects propagate into answers.
- **Owner:** Agent 3.
- **Confidence:** high, by synthetic reproduction.

| ID | Location | Evidence | Mitigation | Test | Uncertainty |
|---|---|---|---|---|---|
| F01 | `math/evaluate.ts` log search loop `qpow(10,k)` for k=−64…64; `rational.ts` size check | `log(100)`, `log(2)`, `log(10)` refused as "larger than the safety limit" | Detect powers of ten directly; bound \|k\| | `S6-F01` TODO | — |
| F03 | `math/functions.ts` y-clip → `ScienceDomainError('no-real-values')`; `render.ts` marks `undefined` verified | `graph y = x^2 + 5000` gives "Undefined: no real values", `verified: true` | Auto-fit or treat as out of view; keep `ScienceDomainError` for real domain failures | `S6-F03` TODO | — |
| F04 | `advanced/calculus.ts` singularity detection by 201 samples | `integrate 1/(3x-1) from 0 to 1` gives ≈ 0.231 (Simpson 1.239); shown although its own check failed | Analytic root check for linear denominators; refuse whenever the cross-check fails | `S6-F04` TODO | — |
| F05 | `calculus.ts` + `common.ts agreeNumerically` | Correct derivative of `sqrt(x-20)` reported as a mistake | Return "unverifiable" with too few in-domain samples; sample inside the domain | `S6-F05` TODO | — |
| F06 | `advanced/linalg.ts` claim comparison | `-2.0` for det = −2 is "mistake… certain" | Parse and compare values | `S6-F06` TODO | — |
| F07 | `linalg.ts` (det, unit vector, …) hard-coded `passed: true` | 4×4 det claims "cofactor expansion and row reduction agree" without comparing | Run the check or relabel it "recomputation" | plan | — |
| F08 | `physics/units.ts` `C` = coulomb; `quantities.ts` | "…kept at 25 C" gives Q = 25 C, t = 13 s, verified | Treat bare C near temperature words as ambiguous | `S6-F08` TODO | — |
| F09 | `calculus.ts` | `(x+1)^999` derivative at 2 reported as "undefined" | Distinguish ±Infinity from NaN | plan | — |
| F10 | `physics/engine.ts` graph building not caught | Large valid kinematics reported "Not supported" | Catch graph errors; drop only the graph | `S6-F10` TODO | — |
| F11 | `math/engine.ts` `normalizeMathText(fullText)` vs `latex.ts` 600-char cap | 713-character check-my-work refused | Run the regex only on short text, or catch the error | plan | Fails closed |
| F12 | Engines are synchronous; `Budget.spend` checks `signal.aborted` | `AbortSignal.timeout(5)` cannot fire mid-run (235 ms run) | Optional elapsed-time check in `spend` | plan | Operation budget bounds it (worst case ≈ 263 ms) |
| F13 | README 1e12 magnitude limit vs calculus paths | `integrate x^8 from 0 to 1e26` ≈ 1.1e233, verified | Apply `maxMagnitude` or fix the README | plan | Documentation-level |

S6-F02 (a factorial silently dropped and verified) was fixed by Agent 3 at `fd1e42a`. `5!` now gives 120. The test remains as a passing regression.

### S6-K01: Dependency-boundary test gaps

1. S6-K01
2. Medium. The test is the enforcement mechanism for docs/AGENTS.md §4 and SECURITY.md "untrusted content never reaches tools, shell, files".
3. High
4. `tests/unit/boundaries.test.ts`
5. main `ed69d20`
6. The import regex requires the `node:` prefix. There is no check for `process.getBuiltinModule`, `eval`, `new Function`, `globalThis.fetch`, `fetch?.(`, `process.env`, `node:dns`, `node:module` or `node:os`.
7. An agent area could reach the filesystem, child processes or the network, and the test would stay green.
8. A single careless or malicious change in an agent area silently defeats the capability boundary.
9. A code change in an agent area. Not exploitable by notebook content.
10. Code review; owner-approved merges.
11. `scratchpad poc-k/boundary.ts`: 9 bypass forms are not detected. No current branch uses any of them, as confirmed by the new invariant.
12. Adopt the stricter rule set from `tests/security/agent6/repository.test.ts` into Agent 1's boundary test: bare specifiers, `getBuiltinModule`, `eval`/`Function`, indirect `fetch`, `process.env`. Optionally prefer an allowlist: agent areas may import only `./`, `../` within the area, and `src/contracts`.
13. Agent 1
14. `repository.test.ts` S6-K boundary invariant, passing today
15. —

### Other findings (compact)

| ID | Sev | Conf | Location (branch) | Description / evidence | Mitigation | Owner |
|---|---|---|---|---|---|---|
| S6-I02 | Low-Med | High | `activation/ledger.ts` `get` validation, `list` sort (A2 `0a9aa26`) | A record without `at` makes `deliverPending` and `list` throw `TypeError` | Validate `at` and `kind`; quarantine bad records instead of throwing | 2 |
| S6-E03 | Low-Med | High (mechanism) | `context/conversation.ts` keyed by `NotebookHandle` (A2) | The contract says handles are run-local; a reused handle leaks history across notebooks (`poc9`: true) | Key by `IdentitySource.notebookKey` | 2 (1 for handle stability) |
| S6-B01 | Low → Med | High | `pipeline/changeDetection.ts nextPoll` (A1 `84c5fc5`) | `Math.max(NaN, 15000)` gives a NaN delay, so `setTimeout` polls continuously (50 polls in 57 ms) | Reject non-finite intervals; assert a finite delay | 1 |
| S6-B02 | Low | High | `diffPages`, `changeEventFor` (A1) | A deleted last page gives no change; a deleted middle page reports shifted pages; duplicate or NaN indexes accepted | Validate both lists; report removals; adopt `pageKey` (A1-001) | 1 |
| S6-B03 | Low | High | `diffListings` (A1) | `modified` becoming null with an equal version is "unchanged" | Known→unknown means unknown | 1 |
| S6-B05 | Low | High | `docs/B1-B2-DEVICE-BATCH.md` request budget (A1) | `doctor` calls `listRoot()` (`src/cli/doctor.ts:97`); loopback mock saw 1 request; the procedure says 0 and "no tablet request" | Budget P0 = 1 and total ≤ 5 before the owner runs B1 | 1 |
| S6-B08 | Low | Medium (Windows) | `windowsRouteQuery.ts` code-location tree loop (A1) | Ancestors' owners are checked; tree items' owners are not; an owner can always rewrite the item's ACL | Count foreign-owned tree items, giving reason `code-files-owned-by-others` | 1 |
| S6-C01 | Low | Medium (Windows) | `storage/snapshotStore.ts readSmallFile` (main) | `lstat` then `open(…,'r')` follows a link swapped in between | After `open`, compare `handle.stat()` `dev`/`ino`/`nlink`/`isFile` | 1 |
| S6-C02 | Low | Medium | `snapshotStore.ts` storage query (main, A1) | ACL verdict for the target only; ancestor replace rights not evaluated (the code-location query already does this) | Reuse the ancestor logic for the data root | 1 |
| S6-D05 | Low | High | `activation/identity.ts` cell claim (A2) | Under cell-only identity, a lasso-moved ANSWER is answered again | Claim the whole page under cell-only identity, or document the limit | 2 |
| S6-D06 | Low | High (mechanism) | `mutex.ts`, `delivery.ts running` (A2) | Concurrent `processBatch` calls through different identity modes reserve two keys; only in-process exclusion exists | A cross-process lock file around flow and delivery (production store) | 2 / 1 |
| S6-I03 | Low | High (mechanism) | `delivery.ts upload()` (A2) | Ignores a `false` return when advancing to `delivery-pending` | Abort the upload when `advance` fails | 2 |
| S6-I04 | Low | High | `delivery.ts` stored PDF (A2) | Only the `%PDF-` prefix is checked before upload | Store and verify SHA-256 with the response | 2 |
| S6-I05 | Low | Medium | `docs/ARCHITECTURE.md` §5 `uploading` | "If absent on re-listing, retry once" assumes the listing is immediately consistent; the tablet may still be ingesting | Require a settle interval and a second listing, or leave the outcome unresolved for the owner (Agent 2's coordinator already does this; reconcile the docs) | 1 / 5 |
| S6-H01 | Low | High | `output/compose/pdf/render.ts plotBlock` (A2) | Finite ±1.7e308 points give `NaN` in the content stream | Clamp ranges; `num()` must refuse non-finite values | 2 |
| S6-E05 | Low | Medium | `ai/budget.ts` estimate (A2) | 3.5 chars/token underestimates CJK and symbols; the prompt can overflow `num_ctx` (Ollama truncates silently) | Use 1 char/token for non-ASCII; verify against `prompt_eval_count` | 2 |
| S6-E06 | Low | High | `answerFlow.ts` memory write (A2) | Answers withheld in hint mode are saved to conversation memory and can resurface in later prompts | Store only what was delivered | 2 |
| S6-G03 | Low-Med | High | `study/memory.ts deleteTopic` | Topic traces survive | Purge the topic from the profile, goals and priorities in the same lock | 4 |
| S6-G04 | Low-Med | High | `study/session.ts` start/apply | `isEnabled()` outside `withStoreLock`; a racing session survives disable-and-delete | Re-check inside the lock (as `profile.update` already does) | 4 |
| S6-G05 | Low-Med | High | `service.ts` deck RMW | Concurrent additions keep 1 of 2 cards; a stale save overwrites newer history | `withStoreLock` plus a revisioned envelope | 4 |
| S6-G06 | Low | High | `memory.ts` setters | `setPreferences`, `setRetention`, `resetScope`, `deleteTopic` and `setGoals` create records while memory is off | Refuse or skip; deletion never creates | 4 |
| S6-G07 | Low | High | `flashcards.ts deserializeDeck` | `refs: "abc"` throws a raw `TypeError`; scope and deck records have no checksum | Wrap as `STORAGE_CORRUPT`; use the checksummed envelope | 4 |
| S6-G08 | Low | High | `session.ts` | Sessions past `expiryDays` are still listed 400 days later | Filter on read; sweep | 4 |
| S6-G09 | Low | Medium | `study/guard.ts` | "you should reach 2x equal to 8" passes hint screening when there are no step sections | Extend reveal phrases; treat unexplained numbers as suspect | 4 |
| S6-K02 | Low | High | `.git/hooks` in cloud sessions | Hooks are not installed in cloud containers; the scan runs only if an agent runs it; commit author and message metadata are never scanned | Every cloud agent runs the scan before each push (done in S1); the owner's pre-push hook should also check `git log --format=%an%n%ae%n%B` for new commits; consider a no-reply author identity | owner / 1 |
| S6-B06 | Info | High | `networkGuard.ts isTestRunnerContext` | `NODE_TEST_CONTEXT` set by hand enables loopback-only test policies | Optional: the CLI refuses to start with it set | 1 |
| S6-B07 | Info | High | `windowsRouteQuery.ts` | `powershell.exe` path from `SystemRoot` (format validated) | Same-user threat only; optionally cross-check against the Windows API | 1 |
| S6-B09 | Info | Medium | A1 `safety/codeLocation.ts` | `query`/`codeRoot` overrides accepted outside tests | Gate them on `isTestRunnerContext()` | 1 |
| S6-C03 | Info | High | `storagePaths.ts checkRootPath` | Accepts a trailing dot or space, `CON`, `PROGRA~1`; the real-path comparison then refuses | Tighten the regex | 1 |
| S6-C04 | Info | — | storage on Windows | `openSnapshotStore` refuses non-Windows platforms, so NTFS, ACL, reparse-point and rename atomicity behaviour is unverified in the cloud | Physical gate G-S1 | 1 |
| S6-D07 | Info | High | activation claims per notebook | A copied page answers again in the new notebook | Accepted limitation; document it | 2 |
| S6-E04 | Info | Medium | `ai/prompt.ts` engine section | Solver text sits outside data delimiters; it is neutralized and mostly re-printed from the parse tree | Keep solver echoes parser-derived; never echo raw words | 2 / 3 |
| S6-J01 | Info | — | none | No Ollama transport, no `localhost:11434` policy, no model-pull guard exists on any branch | Gate G-J1 before any model call | 1 |
| S6-B04 | Info | High | A1 `pageFingerprint` | `[]` and `[{points:[]}]` both give `"s:"` | Include the stroke count | 1 |
