# R9.6: production reliability and endurance (Agent 9)

Synthetic data only. No tablet, no private data, no model execution, no downloads, no new dependencies, no
production or contract changes. **Evidence classes** are used throughout:
- **REAL**: other agents' production code, run unmodified.
- **SYNTHETIC**: generated fixtures.
- **MOCK**: test stand-ins (in-memory store, mock device, scripted model, upload port and recognizer).
- **UNTESTED-PHYSICAL**: needs the tablet, Windows or the real store.

## 1. Cutoff

| Branch | Head | Branch | Head |
|---|---|---|---|
| main | `ed69d20` | A2 | `a7070af` |
| A1 | `8cc92cc` | A3 | `c6ecef8` |
| A4 | `19f7942` | A11 | `362d745` |

- **Context only:** A5 `84723ee`, A6 `226cd8a`, A8 `155cff1`.
- **Trees:** disposable combined trees, never merged; no path conflicts. Earlier cutoffs: `comb9` (R9.5), `comb8p`, `comb7`.
- **Update (cutoff R9.6b):** A2 `f6cd879` ("D5: an unresolved LOCK AI suspends answering until the owner lifts it
  at the PC"); the other heads are unchanged. Results at both A2 heads are given in §3 and §8.
- **Update (cutoff R9.6d):** A2 `cbba702` ("D4: a possible ANSWER is held for the owner's confirmation at the PC");
  the other heads are as in R9.6c. Tree `comb13`. D4 is verified in §3.
- **Update (cutoff R9.6c):**
  - **New heads:** A1 `507b6ed` (E3e, gate closed), A3 `ca76987` (P1/P2), A4 `5bbe1e6` ("exam state fails closed,
    no empty practice papers, no empty full responses") and A11 `17570f8`. A2 stays at `f6cd879`.
  - **Tree:** `comb12`; no path conflicts.
  - **Prompt:** Agent 4's notice (relayed as data) led to the checks in §4 and §6.
  - **ID correction:** in R9.6 I first called the retention item "R9-E01", which is already the R9.2 empty-paper
    defect. The retention item is now **R9-K01**.

## 2. The activation-store endurance failure (9,759 keys versus at most 4)

**Reproduced exactly** at A2 `a7070af`, and identically at A2 `109d12a`, `ddfc903` and `e4d0044`, so it is not
a recent regression. Endurance seed 9201, 2,000 requests, 47 restarts.

| `activation` namespace | Keys |
|---|---|
| Fixed records (`base-…` ×2, `lock-hwm`, `sweep`) | 4 |
| Compare-and-set transition tokens `cas-<rev>-<sha>-<entry>` | 9,755 |
| Stored responses, PDFs, temporary records | **0** |

- **Exact accounting:** tokens = the sum of ledger-entry revisions (9,755 = 9,755). There is one token per recorded
  transition and nothing leaks.
- **Per-request rate:** exactly 4.00 per request without faults (100 / 500 / 2,000 / 5,000 requests). With
  retries, reconciliation and owner decisions it is 4.68–4.88.
- **Agent 5 had the same diagnosis** (I8-X1, "4 + 4n").

**Is the ≤ 4 limit valid? No, not as written.**
- It was written in R9.2 to prove that stored responses and PDFs are cleaned up. That intent is valid, and it
  still holds (0 left).
- The count it used now also includes A2's transition tokens (P1e, then moved into `activation` by P1f).
- Those tokens are **safety records, not garbage**. `advance()` writes the ledger with an unconditional `put`. A writer
  that read an older entry is stopped **only** because the token for that state still exists. Restore resistance
  (A2 `ledgerCas` "restored older record") replays through them.

**Reconciled, without weakening.** `endurance2`, `endurance3`, `retention6` and `growth6`:
- keep the original bound on the non-token keys (≤ 4) and the one-ledger-entry-per-command bound;
- add exact token accounting (`tokens.ts`) under whichever documented policy the ledger follows:
  - **`retain-all`** (A2 `a7070af`): tokens = all recorded transitions;
  - **`retire-terminal`** (Agent 5 TR-1..TR-3): tokens = the transitions of open entries, and no finished entry
    keeps a token.
  - Anything else fails as a leak or a lost token. Each policy is checked exactly, and the choice between them is
    owner decision OD-R1.

All 14 runnable endurance tests pass; 8 are pending A1's real store.

**Safe bounded retention (coordination; Agent 9 proposes no deletion).**
- `retention6.test.ts` runs two candidate pruning rules as a separate maintenance step:
  - Agent 5's example "delete only tokens whose entry has moved past them";
  - "delete every token of a terminal entry".
- **Both re-enable a transition.** A stale owner decision in another process (`needs-owner → composed`, paused
  after its read) wins after pruning and regresses a **delivered** entry to `composed`, which re-queues an upload.
- With tokens retained it loses, and the entry stays delivered.
- The restore scenario stayed safe under both rules, because reconciliation hands the request to the owner.
- Therefore the "moved past" rule must not be adopted as stated.

**A safe rule needs at least the following:**
1. pruning only under the enforced single-writer guarantee (D10 / OD-P1f-7) and only at quiescence (no `advance()`
   in flight in the process: startup recovery, or under the request mutex);
2. rolling forward any token whose entry still holds its `from` bytes before deleting it;
3. a decision (Agent 6) on whether restore resistance may then rely on reconciliation alone.

Until then tokens are retained, as Agent 5 decided (I8 §9.2).

**Agent 5's rule TR-1..TR-3 (cutoff R, A5 `fcc4776` §3.2; received as data, verified independently).**
- **The rule:**
  - TR-1: a write to a finished state retires all tokens of that entry;
  - **TR-2: after claiming a token, the writer re-reads the entry and withdraws if it moved;**
  - TR-3: the full scan removes tokens left behind by a crash.
- **How it was tested:** applied as an uncommitted scratch patch to A2 `a7070af` in a disposable tree (not
  pushed; A2 implements). It meets the conditions above in a different way: TR-2 replaces the quiescence
  requirement, because no state can be claimed twice.

| Ledger (scratch tree) | A2 unit tests | A5 `a2ledgerRetention` | `retention6` | `growth6` (36,500) |
|---|---|---|---|---|
| A2 `a7070af` (retain-all) | 334/334 | safety pass; todo open | 6/6; both pruning rules regress (unsafe) | 146,015 `activation` keys; marker list 198 ms |
| + TR-1..TR-3 (retire-terminal) | 334/334 | both pass | 6/6; the stale writer **loses**, and the restore goes to the owner | **15** keys; marker list **2.3 ms** |
| + TR-1..TR-3 plus external pruning of OPEN entries' tokens | (A5, cutoff S, reported: 2 restore-resistance and token tests fail) | — | not covered: my scenarios restore a delivered entry | — |
| + TR-1, TR-3, **no TR-2** | — | (A5: safety fails) | **3 fail**, including the stale-writer invariant | — |

- **Endurance under each policy** (`endurance2` + `endurance3`, same seeds; 22 tests, 14 pass, 0 fail, 8 skipped on both):

  | Ledger | Tokens after 2,000 (K) / 5,000 normal / 5,000 faulted | 5,000 faulted outcome | 5,000 normal time |
  |---|---|---|---|
  | retain-all (`a7070af`) | 9,755 / 20,000 / 23,390 | 4,219 delivered, 780 controlled refusals, 714 owner, 0 duplicates, 0 unresolved | 43.7 s |
  | retire-terminal (TR-1..TR-3) | **0 / 0 / 0** | **identical** (same counts) | 8.9 s |

  The request outcomes are identical, so the rule changes retention only, not behaviour. Times are informational
  (MOCK store).

- **Scope of the re-check (Agent 5, cutoff S):** TR-2 protects against the stale writer, but not against a restored
  record of an **open** entry whose tokens were deleted. So only the tokens of **finished** entries may be retired
  (TR-1/TR-3). `retention6` covers restored records of delivered entries only; its wording was narrowed
  accordingly. Agent 5 has withdrawn its I8 §9.2 example rule.
- **~~Conclusion (R9.6, withdrawn in R9.6d):~~** "TR-1..TR-3 pass every Agent 9 test; no objection to OD-R1".
- **Correction (R9.6d):** Agent 6's S9-RT2 shows that TR-1 + TR-2 **delivers a restored request twice**.
  - **Scenario:** one request's own records (its ledger entry, response bytes, hash and open marker) are
    restored to their state before delivery.
  - **Verified here:** with the scratch TR-1..TR-3 ledger, A6's test fails ("delivered again"). It passes with
    A2 `a7070af` (retain-all).
  - **Why my tests missed it:** `retention6` restored only the ledger record. With the response gone, the request
    went to the owner, which hid the duplicate.
  - **Test change:** `retention6` now also runs the restore WITH the response bytes, as an invariant that any rule
    must pass. It fails on the scratch TR ledger and passes at A2 `a7070af` and `cbba702`.
  - **Position:** Agent 9 objects to TR-1..TR-3 as proposed. Agent 5 now recommends the variant with S9-RT2 (one
    compact terminal fact per request). Agent 9 has not measured or tested that variant (out of the R9.6c scope).
    Whatever rule is chosen must pass `retention6`, A6 `s9Retention` and the policy-exact endurance tests.
- **Implementation note for A2:** TR-1 must not enumerate the whole namespace on every finished write. My scratch
  version did, and filling the 36,500-answer store took 20.5 s instead of 2.6 s on the mock store, whose `keys()`
  scans everything. Recording the entry's token names, or listing by the entry's suffix, avoids this.

**Cost of retention** (MOCK in-memory store; timings informational):
- **Space:** about 4.9 records per request, roughly 190 bytes each.
- **Time:** A2's "fast" `list()` path enumerates the whole `activation` namespace to find open markers. It costs
  0.03 ms with 0 tokens, 1.9 ms with 10,000 and 17.7 ms with 100,000. On a file-per-record store this grows with
  directory size. Recommendation for A2 and A7: keep open markers in a namespace of their own.
- **Large-store startup** (`growth6.test.ts`, prompted by Agent 7's growth measurements; relayed as data):
  - **Setup:** the store is filled through the real ledger API (1 entry plus 4 tokens per delivered answer), with
    one open entry in each open state, then a process start is simulated.
  - **Correctness (asserted):** `list()` returns exactly the open entries, on both the first full scan and later
    lists. `recover()` abandons only the 2 interrupted generations. The delivered history is untouched. Tokens
    stay exact.
  - **Time and memory (reported, not asserted; MOCK in-memory store):**

    | Delivered answers | `activation` keys | First list (full) | Later list (markers) | `recover()` | RSS |
    |---|---|---|---|---|---|
    | 2,000 | 8,015 | 13 ms | 6 ms | 7 ms | 118 MB |
    | 36,500 (default; 20 a day for 5 years, an assumption) | 146,015 | 202 ms | 171 ms | 172 ms | 329 MB |
    | 100,000 | 400,015 | 596 ms | 759 ms | 600 ms | 614 MB |

  - **Finding (part of R9-K01):** at this size the marker-based list is **not** faster than the full scan,
    because both enumerate every token. Every delivery pass (each cycle, nominally every 15 s) pays this, and a
    file-per-record store will pay more.
  - **Correctness is not affected.** The owner should confirm the expected answer volume. The fix stays with
    A2 and A7 (open markers in their own namespace, and/or a retention rule as above).

## 3. D4 and D5 acceptance tests (`decisions6.test.ts`)

Both are decided (Agent 5 register) and scheduled for W3. A2 `a7070af` records them as "not yet implemented";
**A2 `f6cd879` implements D5**, and D4 is still open.

| Test | Kind now | A2 `a7070af` | A2 `f6cd879` |
|---|---|---|---|
| D5: confident LOCK AI suspends, survives restart | invariant | pass | pass |
| R9-D5a: uncertain (0.5), not-uppercase, decorated LOCK AI suspends answering (3 cases) | **promoted** | fails: rejected, answering continues | **pass** (also asserts the lock state) |
| R9-D5b: persists across restart, erasure, 30 days; handwritten UNLOCK AI (0.99) does not lift it | **promoted** | fails | **pass** (plus a second restart) |
| R9-D5c: an authorized PC action lifts it; ANSWERs written during the suspension stay inert | **promoted** | fails | **pass**, lifted with `pcLiftSuspension(OwnerAction)`; the test plays A1's PC command |
| D5: a forged (JSON copy, spread copy, text), replayed or wrong-kind owner action does not lift it | invariant (new) | — (no API) | pass |
| R9-D5d: one notice, not one per pass | **promoted** | fails (a rejection note repeats every pass) | **pass** |
| D4 and D5: thresholds not lowered (0.9 / 0.9 / 0.95, floor 0.75) | invariant | pass | pass |
| D4: unconfirmed possible ANSWER never answered (5 passes, restart) | invariant | pass | pass |
| D4: confident ANSWER activates directly | invariant | pass | pass |
| D4: no handwritten ANSWER, nothing held | invariant | pass | pass |
| R9-D4a: possible ANSWER held, reported, survives restart, no model call | **promoted** | fails: discarded | fails: discarded; **passes at `cbba702`** (exactly one entry in state `held`) |
| R9-D4b: one held item per command occurrence | **promoted** | fails | fails; **passes at `cbba702`** |
| R9-I01 (R9.5): D4 on route H | **promoted** | fails | fails; **passes at `cbba702`** |

- **R9.6d (A2 `cbba702`):** D4 is verified independently. The three D4 todos pass, and fail at `f6cd879` (negative
  control).
- **One R9.5 test corrected, not weakened:** the invariant "at the helper's fixed confidence (0.5) nothing is
  answered, uploaded or sent to the model" compared the notes to exactly `['low-confidence']`, which was the
  behaviour before D4. With D4 the reading is also held (`answer-held`).
  - The safety assertion (0 responses, 0 uploads, 0 model calls) is unchanged and passes.
  - The notes check now requires the rejection and allows only the D4 note besides it.
- **Binding checks:** Agent 2's confirmation API (`engine.holds`, `docs/agent2/D4-D5-IMPLEMENTATION.md` §2–§3) now
  exists, but the binding and stale-confirmation checks listed below are **not written**. Under the R9.6c
  instruction not to expand scope, they wait for the owner's go-ahead.

- **How the promotion was checked:** the promoted tests were verified independently. They fail at `a7070af` (negative
  control), and Agent 5's cutoff-S report agrees.
- **Not covered here:** crossed-out and "plausible" LOCK AI are still Agent 8's fixtures. The owner action's real
  issuer, claimed by the PC command at start-up, is Agent 1's; Agent 6 reviews the forge and replay surface.

**Binding and stale-confirmation tests** are added when Agent 2 publishes the confirmation API:
- the confirmation is void if the question text hash, its region or the document version differs;
- it is single-use;
- it does not apply to another command;
- a re-export needs a new confirmation;
- a confirmation stored with owner provenance is never replayed from tablet content (Agent 6);
- the reply never presents the reading as confident.

**Not guessed here:**
- "plausible" per Agent 8's lock-unresolved rules;
- crossed-out LOCK AI (needs Agent 8's struck fixtures);
- "LOCK Al" (lowercase L), which today is not even reported as a near miss (question for A8).

## 4. Integration with the latest reasoning and study engines (`integration6.test.ts`)

**A. Agent 3 R2–R5 through the integrated flow.** REAL A2 and A3; MOCK recognizer.

All pass at `c6ecef8`, and **7 of 8 fail at `bdbf998`** (negative control):
- wrong working checked, not re-solved (D-R3-1/2);
- given values substituted (D-R3-3);
- braced `2^{23}` verified, while unbraced `2^23` asks;
- exact answers not labelled approximate;
- physics as text, or split from its givens, gives F = 6.0 N verified.

**B. Live A3 → A4 study modes.**
- **Inputs:** the request is the one A2's flow actually built and the result is the one A3 actually returned
  (recording pass-through), not the results A4 recorded at `bdbf998`.
- **Results:**
  - instant shows the verified answer;
  - hint and tutor never contain it (x = 4; x = 2 or x = 3; F = 6.0 N);
  - check-my-work releases the verified error and withholds 11/12;
  - a reading below 0.6 gives `NEEDS_CLARIFICATION` before learning memory is touched.
- **Scope:** A2's flow still calls only `practiceExam` from A4, so B is a contract check, not a first-version path.
- **R9.6c (A4 `5bbe1e6`):** a full solution needs `examRestricted === false` (Agent 6 S9-X1).
  - The helper now states it, and a new check asserts that with the state omitted or `true`, instant mode never
    reveals the answer.
  - At A4 `19f7942`, an omitted state revealed it: that is S9-X1, which Agent 6 found and Agent 4 fixed.
  - R9-S01 is fixed.

## 5. Failure scenarios (`failures6.test.ts`; the earlier map is R95-INTEGRATION.md §5)

- **Storage full for 8 of 24 requests, with a restart inside the window:**
  - the flow refuses with a coded `STORAGE_REJECTED`;
  - nothing is delivered meanwhile;
  - afterwards all 24 commands are delivered exactly once (deferred, not lost).
- **Unreadable (malformed or truncated) ledger record of an undelivered answer:** never uploaded or regenerated,
  which is safe, but **silent** (R9-F01).
- **Note:** a command on a page added after the baseline is not answered without trusted page-count evidence
  (`pages-baselined-late`). This is by design (D8 / OD-P1f-1), not a defect.

## 6. Defect register (new and verified at the cutoff)

| ID | Agent | Severity | Reproduction | Expected | Actual | Acceptance test |
|---|---|---|---|---|---|---|
| **R9-F01** | A2 (A6 requirement R-DEL-6) | Medium (an answer disappears, nobody is told; nothing wrong is delivered) | Answer composed; its ledger record becomes malformed or truncated; 3 delivery passes, restart, handle | Request quarantined as `failed-needs-owner` and reported; others proceed | Others proceed (A6 S6-I02 checks only this half); no report, no note (only `duplicate` after the restart) | `failures6` "R9-F01 …" ×2 |
| **R9-P01** | A2 (subject routing), A3 to confirm | Low-Medium (safe refusal, wrong message, common writing form) | "m = 2 kg, a = 3 m/s^{2}. Find F" as one maths block + ANSWER | F = 6.0 N (it is answered when written as text or split) | Routed to maths: "Not supported … a symbol that is not supported" | `integration6` "R9-P01 …" |
| **R9-S01** | A4 | Low (study modes are not on the first-version path) | A3 work-check result ("Evaluate 3/4 + 1/6", "3/4 + 1/6 = 4/10") → A4 `tutor` mode `instant` | A non-empty response: the check, or a notice | **FIXED at A4 `5bbe1e6`** (promoted): "Check of your work" + "No verified answer"; not presented as verified. Fails at `19f7942`: no section at all. (A cross-head regression: it passed at A3 `bdbf998` + A4 `29175a8`.) | `integration6` "R9-S01 …" |
| **R9-E01** (R9.2) | A2 (A4 part fixed; Agent 5 R-C1) | Low–Medium (nothing wrong is delivered; the owner is not told what is missing) | "Make me a practice exam" (no topics), exam-preparation mode | A clarification on the tablet asking for topics | **Split.** The empty paper is gone at A4 `5bbe1e6` (`practiceExam` refuses `NEEDS_CLARIFICATION`; promoted as a plain test). But A2 `f6cd879` maps that refusal to outcome `failed` / `internal`: no response reaches the tablet | `study2` "R9-E01 …" (todo, now also asserts that a clarification is delivered) |
| **R9-K01** | A2 (rule), A6 (verify), A5 (OD-R1) | Medium before release; not a first-version blocker (retained by decision) | `retention6`, `growth6` | A retention rule that never re-enables a transition; list cost not growing with history | At `a7070af`: unbounded tokens; the marker list costs ≈ 0.2 s at 36,500 answers. Rules without a re-check regress `delivered → composed`. Agent 5 TR-1..TR-3 fixes the growth but **delivers a restored request twice** (Agent 6 S9-RT2, verified here, §2); the S9-RT2 variant is untested here | `retention6`, `growth6`, `endurance2/3` (policy-exact) |

## 7. Reconciled expectations (no requirement weakened)

- **`endurance2` K and `endurance3` invariants:** the bounds moved from "all keys" to "non-token keys". The original
  intent (no responses or PDFs left; one ledger entry per command) is unchanged, and exact token accounting is added.
- **R9.2 "Unreadable ledger entry fails closed" (R92-FINDINGS):** still true. It was accepted as safe in R9.2; under
  the R9.5 standard (no silent outcomes) the missing report is now R9-F01.
- **Agent 5 I8 §9.2 example pruning rule:** shown unsafe as stated, applied without a re-check (§2). Superseded
  by Agent 5's TR-1..TR-3, which passes here.
- **Agent 5's "no change to your tests is needed" (cutoff R):** true of my tests at `50322fa`. My R9.6 tests
  asserted the retain-all count and would have failed under TR-1, so they now accept either documented policy
  exactly (`tokens.ts`). Once A2 lands the rule, nothing else needs changing.

## 8. Results

- **Agent 9 suite, excluding endurance, at cutoff R9.6d (`comb13`, A2 `cbba702`):** 462 tests, 427 pass, 0 fail,
  14 skipped, 21 todo. No todo passes unexpectedly. R9-D4a, R9-D4b and R9-I01 are promoted.
- **Agent 9 suite, excluding endurance, at cutoff R9.6c (`comb12`):** 461 tests, 423 pass, 0 fail, 14 skipped,
  24 todo. No todo passes unexpectedly.
  - Promoted: R9-S01, and the A4 half of R9-E01.
  - Added: the exam-state check and the R9-E01 split.
  - `integration6`'s study helper now passes `examRestricted: false` explicitly (A4 S9-X1: an omitted state counts as
    an exam). This states the test's existing premise and weakens nothing.
- **Agent 9 suite, excluding endurance, at A2 `f6cd879` (R9.6b):** 459 tests, 420 pass, 0 fail, 14 skipped, 25 todo.
  No todo passes unexpectedly. Six D5 todos were promoted and one invariant added (§3).
- **The same suite at A2 `a7070af`:** 458 tests, 413 pass, 0 fail, 14 skipped, 31 todo. No todo passes
  unexpectedly. This includes `root6` (9 pass) and `growth6` (1 pass at the default 36,500 answers; it also passes
  at 2,000 and 100,000).
- **Endurance (`endurance2` + `endurance3`):** 22 tests, 14 pass, 0 fail, 8 skipped (pending A1's real store),
  at A2 `a7070af`, at A2 `f6cd879` (identical outcomes and token counts) and with Agent 5's TR-1..TR-3 in scratch (§2).
- **Endurance at cutoff R9.6d (`comb13`, A2 `cbba702`, D4):** 22 tests, 14 pass, 0 fail, 8 skipped.
  - **Outcomes:** the same as R9.6c (5,000 normal all delivered once; faulted 4,219 delivered, 780 controlled
    refusals, 714 owner, 0 duplicates, 0 unresolved). Tokens 20,000 and 23,390.
  - **Run time:** longer, 80 s and 178 s against 44 s and 114 s. This is informational on a shared container and
    is not investigated as a finding.
- **Endurance at cutoff R9.6c (`comb12`), complete run:** 22 tests, 14 pass, 0 fail, 8 skipped.
  - **5,000 normal:** all delivered once.
  - **5,000 faulted:** 4,219 delivered, 780 controlled refusals, 714 owner, 0 duplicates, 0 unresolved; the same
    counts as earlier heads. Tokens 20,000 and 23,390 (retain-all).
  - **First run, 1 failure:** the R9.2 L time-zone check failed. Cause: **a weak oracle in my test**. Its child
    process hashed a practice paper on topics with no questions, which was an empty paper at A4 `19f7942`. A4
    `5bbe1e6` correctly refuses that request.
  - **Fix:** the check now uses topics that give 6 questions, and fails on an empty paper. It passes at both A4
    heads. The complete run above was made after the fix, not by rerunning until green. The 5,000-request faulted run settles every
  request with 0 duplicates.

## 9. Coordination (relay through the owner)

- **Agent 2:**
  - D4 at W3 (`decisions6`); D5 verified at `f6cd879`;
  - R9-F01 (quarantine report);
  - R9-P01 (routing);
  - any retention rule (OD-R1) must pass `retention6` (including the restore with response bytes) and A6's S9-RT2.
    TR-1..TR-3 as proposed does not. Avoid a whole-namespace scan per finished write (§2);
  - open markers in their own namespace.
- **Agent 5:** my earlier "no objection" to TR-1..TR-3 is withdrawn (§2, S9-RT2 verified). My endurance tests
  accept either documented policy exactly. A third policy (S9-RT2's terminal fact) would need its accounting added
  to `tokens.ts` when it is specified.
- **Agent 6:** S9-RT2 confirmed independently on the scratch TR ledger, thank you. `retention6` now includes the same
  restore-with-response case. R-DEL-6's quarantine half is unmet (R9-F01).
  Decide the restore-resistance dependency.
- **Agent 4:** R9-S01 verified fixed. Thank you for the exam-state notice; the helper is updated.
- **Agent 2 (R9-E01; sent directly at the owner's request, R9.6c):**
  - **Where:** `src/ai/answerFlow.ts` (exam-preparation branch, about lines 127–133 at `f6cd879`).
  - **Cause:** `practiceExam` is wrapped in a `catch {}` that turns every error into `failed` / `internal`, including
    A4 `5bbe1e6`'s `StudyError` `NEEDS_CLARIFICATION` (field `topics`).
  - **Reproduction:**
    1. mode exam-preparation, A4 study service;
    2. page "Make me a practice exam" plus ANSWER, or "Practice exam on: vectors" plus ANSWER;
    3. `flow.handle` → `responses []`, `outcomes [{status:'failed', code:'internal'}]`;
    4. nothing reaches the tablet.
  - **Expected:** one clarification response asking for topics, outcome `clarification`, no question composed. This
    is the same as the branch just above for an empty topic list. Other `practiceExam` errors stay `failed`.
  - **Acceptance test:** `tests/reliability/agent9/study2.test.ts` "R9-E01: …" (todo; both inputs). The A4 half
    ("never produces an empty practice paper") is already a plain test.
  - **Status (A2 reply, cutoff R9.6d):** received. Agent 2 says it is outside their current D4/D5 assignment and
    **waits for the owner's routing**. Still open at `cbba702`.
- **Agent 8:** plausible and struck LOCK AI fixtures for D5 (A2 `f6cd879` already treats "crossed out" as
  unresolved, but no fixture exercises it here).
- **Agent 1:** the real store (8 pending cross-process tests); the composition-root requirements in §10.

## 10. Toward the production composition root (`rootDriver.ts`, `root6.test.ts`)

No composition root exists on any branch at the cutoff. `rootDriver.ts` is a **test-only** driver, not a
competing implementation. It sequences the real components in the order Agent 2's integration guide prescribes:
- **startup:** `engine.recover()`, then `delivery.deliverPending()`;
- **each tick:** `device.pollChanges()`, then an `engine.scope()` gate, a full `exportPages()`, `flow.handle()` and
  `deliverPending()`;
- the next delay comes from A1's real `nextPoll`.

E2E-1 to E2E-5 are unchanged.

| `root6` test | Result |
|---|---|
| Command written, then 20 idle ticks | 1 document, 1 model call; every delay 15 s |
| Restart after composing, startup twice | delivered once, never regenerated |
| Shutdown cancels a running generation | abandoned; never regenerated or delivered |
| Device outage | backoff 30 s / 60 s / 120 s; the command written meanwhile is delivered once |
| 5 consecutive failures | watcher stops (delay `null`) |
| Export fails after `pollChanges` reported the change | carried over, delivered once |
| Same, **without** carry-over | **command lost** |
| Overlapping ticks during a slow generation | 1 model call, 1 document |
| Locked | only the AI Control notebook is exported; nothing answered |

**Requirements for the real root** (for Agent 1, through the owner). These are not defects: no root exists yet.
- **RR-1: carry-over.** A change event that `pollChanges` has already reported is consumed. If the export or the
  handling then fails, the root must keep that notebook pending until it is handled, or re-scan it in full on
  recovery. Otherwise the command is silently never answered, because the mock device, like the contract
  ("changes since the last call"), never reports it again. Demonstrated by the requirement test above.
- **RR-2: stopped watcher.** After A1's `POLL_MAX_CONSECUTIVE_FAILURES` (5) the watcher stops. The root must tell
  the owner and offer a restart; a stopped watcher must not look idle.
- **RR-3: startup order.** `recover()` must run before `deliverPending()`, and before the first poll.
- **RR-4: overlapping ticks.** These are safe today because of the request mutex and the ledger (`busy` keeps the
  notebook pending). The root should still not overlap ticks, so the backoff stays meaningful.

**UNTESTED-PHYSICAL:** real polling cadence, USB and Wi-Fi drop behaviour, and whether the real `pollChanges`
re-reports a change after a failed export.

## 11. Evidence classes for R9.6

| Area | REAL | SYNTHETIC | MOCK | UNTESTED-PHYSICAL |
|---|---|---|---|---|
| Retention, endurance, growth | A2 ledger, CAS, engine, flow, delivery | requests, seeds, fault schedules | in-memory store; process-pause gate | real store (A1), file-per-record costs, separate OS processes (8 skips) |
| D4, D5 | A2 lock controller, thresholds, flow | command text and confidences | recognizer (scripted text and confidence) | handwriting, struck and plausible LOCK AI (A8), PC confirmation and unlock UI (A1) |
| Reasoning, study | A3 solvers, A4 study engine, A2 routing and composition | questions and working | recognizer, model (never called for these) | real recognition of the same lines |
| Failures | A2 flow, ledger, delivery | corrupt bytes, read-only window | store faults, device | real disk full, real file corruption |
| Root-ward driver | A2 components, A1 `nextPoll` | notebooks | device (`pollChanges`, `exportPages`), port, model | tablet transport, timing, Windows service lifetime |
