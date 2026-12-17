# Agent 9: coverage-gap register (R9.1 §B)

**Date:** 2026-12-15.

**Method:**
1. Read the existing tests on main and on each agent branch (A1 `eb15e33`, A2 `1046a27`, A3 `fd1e42a`, A4 `706bbc7`, A5 `6a3145b` (docs), A6 `2334d59`).
2. Ask: "which important behaviour would a regression break without any test failing?"
3. Where Agent 9 closed a gap, the test is named.
4. Gaps owned by Agent 5 (contract tests), Agent 6 (security), Agent 7 (performance) or Agent 8 (recognition) are referred, not duplicated.

**Status legend:**
- **Closed (R9)**: an Agent 9 test now covers it.
- **Open**: no test anywhere.
- **Pending integration**: it cannot be tested until the components are connected.
- **Physical**: it needs Agent 1.

| # | Area | Category | Gap found | Status | Evidence or owner |
|---|---|---|---|---|---|
| G01 | Math | Normal / boundary | Answers were checked against hand-picked examples, not an independent oracle over generated inputs | Closed (R9) | `math.test.ts` property tests |
| G02 | Math check-my-work | Unexpected input | Final-answer formats the engine itself emits ("x = a or x = b") were not checked | Closed (R9); found R9-M01 and R9-M02 | `math.test.ts` |
| G03 | Math intent | Invalid or mixed input | "Simplify A = B" | Closed (R9); found R9-M03 | `math.test.ts` |
| G04 | Physics | Normal | "Change in" quantities, sentence punctuation, units written out, d = v·t | Closed (R9); found R9-P01 to R9-P04 | `physics.test.ts` |
| G05 | Physics | Dimensional consistency | Requested output unit vs the dimension of the unknown | Closed (R9); found R9-P05 | `physics.test.ts` |
| G06 | Biology | Boundary | Compound terms that contain another term | Closed (R9); found R9-B01 | `biology.test.ts` |
| G07 | Biology | Content | Educational accuracy of curated text | **Open**: needs an independent educational reviewer | [SCIENTIFIC-VERIFICATION.md §H](SCIENTIFIC-VERIFICATION.md) |
| G08 | Composer | Partial results | Warnings carried on the answer document | Closed (R9); found R9-C01 | `compose.test.ts` |
| G09 | Composer | Empty input | Empty sections list | Closed (R9); found R9-C02 | `compose.test.ts` |
| G10 | Composer | Long-running / boundary | Page cap, long tokens, hostile characters, generated documents | Closed (R9) | `compose.test.ts` |
| G11 | Composer | Unsupported content | Tables and diagram specifications | **Open**: no input type at `1046a27` | A2 |
| G12 | Delivery | Interrupted operations | Store failures at each lifecycle step; cleanup after upload | Closed (R9); found R9-D01 | `faultInjection.test.ts` |
| G13 | Delivery | Concurrent operations | Two processes delivering the same key | **Open**: the ledger is read-then-write and assumes a single process (A5 contract item 18) | A5 |
| G14 | Recovery | Restart at every lifecycle point | Restart during generation, between compose and deliver, during upload; corrupt records | Closed (R9) | `recovery.test.ts` |
| G15 | Recovery | Repeated recovery | `recover()` idempotence | Closed (R9) | `recovery.test.ts` |
| G16 | Activation | State transitions | Lock→unlock during generation (epoch) | Closed (R9, todo); confirms A5 and S6-I01 | `activation.test.ts` |
| G17 | Activation | Partial results | Baseline from a partially recognised batch | Closed (R9); the A5 finding no longer reproduces | `activation.test.ts` |
| G18 | Change detection | Interrupted | Export failure after a poll consumed the event | Closed (R9) as an observation (R9-A01) | `faultInjection.test.ts`; A5, A1 |
| G19 | Tutoring | Long-running usage | Expired or abandoned sessions over weeks; memory-off capacity | Closed (R9); found R9-S01 and R9-S02 | `study.test.ts` |
| G20 | Tutoring | State transitions | Generated event sequences, terminal states | Closed (R9) | `study.test.ts` |
| G21 | SRS | Repeated operations / dates | Replay determinism, early reviews, clock moved backwards, time-zone independence | Closed (R9); ambiguity R9-A03 | `study.test.ts` |
| G22 | Learning profile | Updates | Weakness identification, learning goals, profile updates | **Open**: no stable API at `706bbc7` | A4 |
| G23 | Study ↔ chatbot | Normal workflows | Tutoring, flashcards and exams requested by handwriting | **Pending integration** (W7–W10) | A5 integration plan step 3 |
| G24 | A2 × A3 | Contract | Provenance of curated solver content | Closed (R9, todo); R9-I01 | `workflows.test.ts` W5; A5 |
| G25 | Recognition | Partial results | Sub-page region failure, not whole page | **Open**: recognition is synthetic | A8, A2 |
| G26 | Upload | Unknown outcome on the physical tablet | Real idempotency and reconcile | **Physical** | A1 (B3); A5 K-6 |
| G27 | Storage | Windows | 107 Windows-only tests not run on Linux | **Physical / Windows** | [Windows handoff](WINDOWS-VERIFICATION-HANDOFF.md) |
| G28 | Performance | Long-running usage | Memory growth of the ledger, claims and baselines over months | **Open**: Agent 7's | A5 noted unbounded growth; refer to A7 |
| G29 | Test infrastructure | Reproducibility | Count-only baseline comparison | Closed (R9) | `tools/agent9/junitDiff.ts` |
| G30 | Test infrastructure | Reproducibility | No wall-clock-shift run | **Open** (needs an approved tool) | [FLAKY-TEST-ANALYSIS.md](FLAKY-TEST-ANALYSIS.md) |
| G31 | Ollama | Normal / failure | Real local model: malformed output rates, timeouts, memory | **Physical** | A1, A7 |

**Not duplicated on purpose:**
- Agent 5's contract tests.
- Agent 6's leak matrices and security mutations.
- Agent 7's benchmarks.
- Agent 8's recognition datasets.
