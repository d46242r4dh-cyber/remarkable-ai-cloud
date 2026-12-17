# I1-F: Security and privacy integration review

**Author:** Agent 5 · **Date:** 2026-12-15 · Read-only review; no safeguard was weakened or bypassed. Synthetic probes ran only in the scratch directory against detached worktrees.

**Evidence classes:** **Confirmed** = reproduced by a probe or unambiguous in the code [V]; **Reported** = found by an Agent 5 sub-review or an agent, consistent with Agent 5's spot reading but not fully re-derived [R]; **Hypothetical** = a risk, no defect shown [I].
**Severity:** Critical (breaks a core spec guarantee by default) · High (breaks a guarantee under realistic conditions) · Medium · Low.

## 1. Findings

| ID | Area | Severity | Evidence | Finding | Owner | Recommendation |
|---|---|---|---|---|---|---|
| S-01 | Unauthorized activation | **High** | Confirmed (code read; in-memory reproduction by sub-review) | An `ANSWER` written while locked is answered after unlock when the baseline is built from a batch in which a page failed recognition (`answerFlow.ts:128`, `engine.ts:240-262`). Violates "commands written while locked never trigger" | A2 | Baseline only from complete batches (contract item 5); regression test |
| S-02 | Lock bypass (timing) | Medium | Confirmed (code read) | `stillUnlocked()` ignores the lock epoch: lock + unlock during generation still delivers the earlier answer | A2 | Compare epoch captured at reservation |
| S-03 | Hint-only leakage | **High** (academic integrity) | Confirmed (code read `session.ts:311, 349`); reproduced by sub-review | A4 session guard screens only `text`; `latex` and `plots` of solver hints pass in hint-only mode | A4 | Screen every field; role-based filter (items 8, 14) |
| S-04 | Hints-first leakage | Medium | **Confirmed by A5 probe** | A3 check-my-work with hints-first prints "the right side should be 4, not 3" above "correction withheld" | A3 | Treat `why`/`correction` as solution-bearing (item 11) |
| S-05 | Hint-only leakage | Medium | Reported | A4 guard cannot compare against a final answer when the solver has none; "Divide 8 by 2 to get 4." passes | A4 | Use A3 `checkedValues` (item 12) as the answer set |
| S-06 | Duplicate uploads | **High** (latent) | Confirmed (mock code) | The mock device dedupes uploads by `requestKey` in memory; nothing physical does. Tests written against the mock can pass while the real path would duplicate. A2 correctly no longer relies on it, but the mock still over-promises | A1 | Mock default `idempotentUploads: false`; reconcile path (item 20) |
| S-07 | Retroactive answers on first sight | Medium | Confirmed (code read, A1 `diffPages(null, …)` marks every page changed) | First run / new notebook surfaces every historical `ANSWER` unless the consumer applies a baseline rule; A2 does for swept notebooks, and the A2 docs still describe the sweep without a notebook list | A1 + A2 | `reason: 'first-seen'` + baseline rule (items 2, 5); update `INTEGRATION.md` |
| S-08 | Inconsistent lock handling | Medium | Reported | A handwritten `LOCK AI` with no identity is ignored in an identified notebook but applied in an unidentified one | A2 / owner | Lock should always win: apply any confidently recognized `LOCK AI` |
| S-09 | Corrupted state / concurrency | Medium | Confirmed (contract) | `PrivateStore` has no CAS; A2 ledger advance and baselines, A4 `writeRecord` assume a single process; A4 deck updates skip even the in-process lock | A1, A4 | CAS in store (item 18); single-instance lock file for the orchestrator |
| S-10 | Privacy (learner data) | Medium | Reported | A4 persists flashcard decks (note text) while learning memory is off; delete-all does not remove them; `deleteTopic` keeps profile history; preferences written while off | A4 | Opt-in covers all derived content; delete covers all namespaces |
| S-11 | Exam key leakage | Medium | Confirmed (contract) | `PracticeExam` carries answers inline; key separation exists only as A4 in-memory objects | A4 + A2 | Split types (item 17); two documents |
| S-12 | Persistent identity | Medium | Confirmed (contract text) | `NotebookHandle` is run-local yet used for persistent ledger/conversation keys; reuse across runs could attach state to the wrong notebook | A1 | `NotebookKey` (item 1) |
| S-13 | Resource consumption | Low | Reported | A2 ledger/claims/baselines grow without bound (≤ 200k fingerprints per notebook); A1 `pageFingerprint` builds unbounded strings; A4 expired sessions are never purged and block new sessions after 20 | A1, A2, A4 | Retention bounds, digests, purge on start |
| S-14 | Prompt injection | Low (current) | Reported + spot read | Notebook text is fenced and role prefixes neutralized (A2); A4 instruction filter is narrower; model output is never executed. Residual: model can be steered in *content* | A2, A4 | Shared validator (item 22), adversarial corpus |
| S-15 | Malicious document content / PDF | Low | Reported + spot read of `pdfString` | Hand-built PDF escapes all non-printable bytes, no actions/links/embedded files; bounded pages and size | A2 | Keep; add fuzz test |
| S-16 | Unsafe expression evaluation | Low | Reported | A3 uses no `eval`/`Function`; parser has token, depth, node, digit and exponent caps; operation budget 200k | A3 | Keep; budget helper at `evaluate.ts:398` should not be unlimited |
| S-17 | Test hygiene hides regressions | Medium | Confirmed | 100 Windows-only failures are not marked platform-specific; Linux runs cannot detect regressions in six storage/export files | A1 | Platform-tag with reasons + mandatory Windows run (TEST-STRATEGY §4) |
| S-18 | Flaky transport test | Low | Confirmed | `downloadTransport.test.ts:198` closed-port race | A1 | Use a reserved/blocked port strategy |

## 2. Boundary review (no defect found)

| Boundary | Result |
|---|---|
| Unauthorized network access | No agent area imports network/process/fs built-ins, uses `fetch` or dynamic import (boundary tests pass on every branch and on the combined tree) [V]. Production guard allows only `GET /documents/` on the USB address [V]. Ollama not yet allowed [V]. |
| Unsafe physical device access | Physical experiments gated off (`PHYSICAL_EXPERIMENTS_ENABLED = false`) on every branch [V]; A1's B1/B2 procedure keeps gate-opening uncommitted [R]. |
| Real notebook data exposure | Privacy scan 0 findings on this branch [V]; no fixtures beyond synthetic seen in reviewed diffs [I, sampled]. |
| Cloud data leakage | No cloud provider exists; A2 requires `local === true` [R]. |
| Path traversal / unsafe storage | Only `snapshotStore.ts` touches the filesystem; generated paths, exclusive create, containment checks [V on `main`]. Agent areas use `PrivateStore` keys only. |
| Code integrity | A1's code-location gate (not yet wired) addresses other-local-account tampering [V]. |
| Crash recovery | A2 recovery moves in-flight entries to `abandoned`/`delivery-unknown`, never regenerates [R]. Untested against a durable store (none exists). |

## 3. Hypothetical risks to track

- Recognizer output used for command detection: a future ML recognizer could hallucinate `ANSWER` from scribbles; keep the 0.90 threshold, own-line rule, and add a false-activation budget test on synthetic noise [I].
- The per-install HMAC secret (item 1) becomes a sensitive file; it must live only in the verified private root [I].
- Reconciliation by listing requires reading names of uploaded documents; titles must contain no private content [I].
- Once Ollama is allowed, the guard must restrict it to loopback, one path, no redirects, response size and time caps (A1-001 §8) [R].
