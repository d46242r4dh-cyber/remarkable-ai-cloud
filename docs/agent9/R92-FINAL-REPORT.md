# Agent 9 R9.2: final report

Advanced reliability, defect verification and integration acceptance.

**Ground rules for this report:**
- Branch `claude/eager-meitner-t259yf` (existing branch only). No merge, pull request or force push.
- Agent 9 directories only. Synthetic data only. No production code or contract was modified.
- No physical contact, no external AI and no new dependency.
- Every statement below rests on tests run by Agent 9. An owner's claim was never accepted alone.

**Detail lives in:**
- [R92-FINDINGS.md](R92-FINDINGS.md): 15-field reports per checkpoint;
- [R92-BASELINE-AND-VERIFICATION.md](R92-BASELINE-AND-VERIFICATION.md);
- [R92-RENDERING-RECOGNITION-CONTEXT.md](R92-RENDERING-RECOGNITION-CONTEXT.md);
- [R92-WINDOWS-HANDOFF.md](R92-WINDOWS-HANDOFF.md);
- [R92-ACCEPTANCE-MATRIX.md](R92-ACCEPTANCE-MATRIX.md);
- [BIOLOGY-CONTENT-REVIEW-CHECKLIST.md](BIOLOGY-CONTENT-REVIEW-CHECKLIST.md).

## 1. Branch and commit inventory

| Agent | R9.1 | R9.2 CP1 | R9.2 CP6 (final) |
|---|---|---|---|
| main | `ed69d20` | `ed69d20` | `ed69d20` |
| A1 | `eb15e33` | `7761b9c` | `be2bd55` |
| A2 | `1046a27` | `6f586fc` | `43cd500` |
| A3 | `fd1e42a` | `8cf7f09` | `d4ac3ea` |
| A4 | `706bbc7` | `316bf41` | `eedd9f5` |
| A5 | `6a3145b` | `33c3a1f` | `c69b677` (not re-run) |
| A6 | `2334d59` | `c1d395b` | `e00c4ad` (not re-run) |
| A7 | — | `3621ec3` | `2f9dbc7` (not re-run) |
| A8 | — | `de4e638` | `7ed9bab` (not re-run) |
| A10 | — | `7564e67` | `7564e67` |
| A11 | — | `1dceae5` | `adb06bc` (recorded only) |

## 2. Corrections verified (identical test: fails at the historical commit, passes at the new one)

| Verified at CP1 | Verified at CP6 |
|---|---|
| R9-P02 (A3 `8cf7f09`); R9-S01 and R9-S02 (A4 `316bf41`) | R9-M01, M02, M03, M04, M05 (main case), M06 = A5 D-07, A5 D-06 (hints-first), P03, P04, P05, B01 (A3 `d4ac3ea`); R9-C04, the lock epoch = A5 D-03 = S6-I01, R9-I01 (integration drop), R9-L01, R9-X05, R9-J01, R9-J02, R9-J03 (A2 `43cd500`) |

**How the fixes were handled:**
- 26 todo tests became permanent invariants, with their assertions unchanged.
- **The fixes were checked against vacuous passes:**
  - **R9-L01:** a leaking hint is replaced by the standard hint, and a non-leaking hint is still shown.
  - **R9-C04:** the label "Verified by the calculation engine" still exists and is still used for verified answers.
- **Partly fixed:**
  - **R9-P01:** 5 of its 7 phrasings now pass.
  - **R9-M05:** the adjacent cases (rational powers, ln) remain open.
  - **R9-I01:** the label aspect remains open.

## 3. Defects remaining

The project is **not release-ready**.

| ID | Severity | Owner | Summary |
|---|---|---|---|
| **R9-P01** | **High, release-blocking** | A3 | "How much did the momentum change?" → p = 21 kg·m/s **verified** (true Δp = 9). The user-visible "Verified ✓" also shows a wrong p. P01g: signed −3.6 where a magnitude was asked |
| **R9-M07** | **Medium-High, release-blocking** under §D | A3 | "Find sin 30 degrees" → ≈ −0.988 (radians), **verified** |
| R9-C03 | Medium-High, regression | A2 | Check-my-work hides the engine's proven, line-specific mistake (W3 strict) |
| R9-C05 | Medium-High, regression | A2 | Clarifications dropped in hint and check-my-work modes |
| R9-X03 | Medium-High | A2 (A3) | Two columns merged; the other question graded as a "verified error" |
| R9-X04 | Medium | A2 (A3) | `[diagram]` and `[table]` placeholders treated as read; "Simplify x" verified |
| R9-X01, R9-X02 | Medium | A2 | Graph and sketch requests taken as a missing diagram; simultaneous equations taken as conflicting definitions |
| R9-G02 | Medium | A2 (A3) | ✓, ✗ and subscripts become "?" in the PDF |
| R9-G01 | MC/AR | A2, A3, A5 | No figure producer; no `figures` field in the contract |
| R9-R01 | Medium | A2 | Bare calculations, logarithms and genetic crosses routed to the model, unverified |
| R9-E01 | Medium | A2 (A4) | An empty practice paper |
| R9-B02, B03, B04 | Medium to Low-Med | A3 | Biology misconception, cause-and-effect, and system questions |
| R9-P07, P08, P09 | Medium to Low-Med | A3 | Implied gravity; requested unit; contradictory givens |
| R9-M05 adjacent, M09 | Low-Med to Low | A3 | Exact powers labelled approximate; "Solve" without "=" |
| R9-M08 | AR | A3, A5 | The default angle unit differs between evaluation and equations |
| R9-C01, C02, D01 | as in R9.1 | A2 | Warnings not rendered; an empty document; reporting after a store failure |
| R9-I01 (label) | AR | A2, A3, A5 | Curated biology labelled AI-generated |

## 4. New defects found in R9.2

**Raised in R9.2 (CP2–CP5), still open:** M07, M08, M09, P07, P08, P09, B02, B03, B04, C03, C05, R01, X01, X02, X03, X04, G01, G02 and E01.

**Raised in R9.2, already fixed by the owners and verified:** C04, X05, L01, J01, J02 and J03.

**Observations, not raised:**
- the owner backlog re-reported on every pass;
- an unreadable ledger entry is not reported to the owner;
- an inline "[unreadable]" note can become a flashcard back;
- Agent 4's memory writes grow quadratically with event count (passed to Agent 7 as context).

## 5. Results by area

- **Academic.**
  - **Method:** independent oracles (exact rationals, recomputed physics, curated biology expectations) with seeded generators.
  - **Outcome:** most R9.1 maths and physics defects are fixed. P01 and M07 still produce wrong values marked verified.
  - **Biology:** no teacher-reviewed accuracy is claimed. A human review checklist (33 misconception patterns) is prepared.
- **Documents.**
  - An independent PDF reader with structural and bounds checks, extraction and determinism checks.
  - Every document is valid, bounded and numbered "Page i of n".
  - R9-G02 remains open: font coverage.
  - **No physical readability claim** is made.
- **Learning** (A2 × A4):
  - **Verified:**
    - hint, check-my-work and tutor modes withhold the answer (L01 fixed);
    - explicit-solution modes show it;
    - practice papers contain no answers;
    - answer-key refusals work;
    - memory is off by default;
    - a weakness needs ≥ 4 attempts;
    - deletion and restart behave correctly.
  - **Missing integrations (exact):**
    - answer key from the tablet;
    - summaries, guides and flashcards from the tablet;
    - `record` and `weakTopics`;
    - tutoring sessions across pages;
    - revision plans and goals.
- **Recognition and context** (mock recognizers only):
  - uncertain readings are never turned into confident answers in the tested cases (X05 fixed);
  - X01–X04 remain open.
- **Concurrency and recovery.**
  - Concurrent flows give one answer.
  - Concurrent coordinators, a lock during reconciliation, and "absent" listings are all fixed (J01–J03).
  - Cleanup failure, corrupt entries, memory races, deletion races and stale revisions are handled.
  - An ambiguous upload is never blindly retried. An "absent" listing alone is never treated as proof. Physical idempotency is never assumed.
- **Endurance.** 2,000 requests at seed 9201 with transport faults and 47 restarts:
  - one answer each;
  - no duplicate document;
  - every request either on the device once or reported failed, after owner decisions;
  - nothing left pending;
  - bounded response and PDF storage.

  This is correctness only, kept separate from Agent 7's benchmarks, and says nothing about Windows.

## 6. Reproducibility

- Fixed seeds throughout: identical results for the same seed, and different results for another seed.
- Injected clocks for the flow and the ledger.
- Byte-identical PDFs and practice papers across 4 time zones (subprocesses). The host clock was never changed.
- **One failure is recorded, not hidden:** the first seed-reproducibility run differed between runs.
  - **Cause:** my harness used the host clock for the ledger, so "oldest first" order depended on timing.
  - **Correction:** a logical clock was injected.
  - No test was rerun to obtain a pass.

## 7. Windows handoff

See [R92-WINDOWS-HANDOFF.md](R92-WINDOWS-HANDOFF.md). It covers eight separate categories:
1. Windows software
2. USB route
3. read-only PDF export
4. secure storage
5. physical upload
6. physical rendering
7. real model
8. full end to end

**Other points:**
- Agent 1's RAM thresholds, gates, privacy rules and budgets are preserved verbatim.
- **114** identities are Windows-only at the CP6 heads.
- The R9.1 repeated-upload step was **removed**: duplication is not tested physically without a separately approved procedure.

## 8. Acceptance matrix

See [R92-ACCEPTANCE-MATRIX.md](R92-ACCEPTANCE-MATRIX.md).

| Status | Count | Items |
|---|---|---|
| Mock integration | 14 | F01, F04, F05 (paper), F12, F14, F17–F23 (F21 single page only), F25, F26 |
| Component | 7 | F02, F03, F13, F24, F27–F29 |
| Not covered | 3 | F06, F07, F30 |
| Not in scope | 6 | F08–F11, F15, F16 (future) |

- USB listing: physical prototype (Agent 1, B1).
- No row is at daily use or production.

## 9. Privacy and ownership

Before each checkpoint commit:
- the privacy scan reported 0 findings;
- `git status` touched only `docs/agent9`, `tests/reliability/agent9`, `tests/fixtures/agent9` and `tools/agent9`;
- no model identifier, personal path or email address appeared in the files.

Synthetic data only. No production storage was activated.

## 10. Checkpoint commits (all pushed and remote-verified: remote head = local head after each push)

| Commit | Checkpoint |
|---|---|
| `b092827` | CP1: baselines and defects |
| `a6ec2e0` | CP2: maths, physics and biology |
| `0a87d1e` | CP3: rendering, recognition and context |
| `82ada20` | CP4: adaptive learning |
| `6297609` | CP5: concurrency, recovery and endurance |

CP6 (this report, the matrix, the handoff and the fix conversions) is the commit that adds this file.

## 11. Limitations

- **Platform:** Linux, Node 26.15.0, in-memory store, mock device, scripted models and mock recognizers. Nothing physical. No Windows.
- **Other agents' suites:** A5, A6, A7 and A8 heads moved after CP1, and their suites and registers were not re-run in CP6.
- **Untested:** cross-process concurrency (single-process only).
- **Physical behaviour:** the late-landing and listing-lag behaviour of the real tablet is unknown. The tests use simulated timing.
- **Not reviewed:** biology content by a teacher; physical PDF readability.
- **Duplication avoided:** Agent 5's contract suite, Agent 6's security audit and Agent 7's benchmarks were not duplicated. Findings that touch them are cross-referenced, not re-audited.
