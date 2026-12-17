# Agent 9 R9.3: final report (advanced independent verification and integration readiness)

**Scope and constraints:**
- Synthetic data, mocks and disposable combined trees only.
- No production code, shared contract or other agent's test was modified.
- No physical device contact, no model call or download, no new dependency, no external AI project access, no merge, pull request or force push.
- **Production release is not authorized**, and nothing here says otherwise.
- All results are **Linux** (Node 26.15.0). Windows results do not exist yet and are kept separate (§14).

## 1. Reviewed branch inventory

**Fixed review cutoff (CP1, used for CP2–CP5):** see [R93-BASELINE.md](R93-BASELINE.md). The current tree, comb4, is main `ed69d20` plus:
- A1 `be2bd55`
- A2 `43cd500`
- A3 `97f58d7`
- A4 `47ec426`
- A11 `8ed6093`

The full baseline tree, comb4all, adds A5 `e56ebfd` and A6 `eaf9729`.

**Later updates, found at CP6 (2026-12-15) and reported separately:**

| Agent | Branch | Cutoff | Latest | What changed (per the agent's own commit messages) |
|---|---|---|---|---|
| A1 | `agent1/b1-b2-preparation` | `be2bd55` | **`31604ef`** | B2 production storage activated (owner-authorized); E2 physical retrieval reported successful; owner visual acceptance; E3 plan; E3a extraction (synthetic) |
| A2 | `claude/hopeful-hypatia-airb3y` | `43cd500` | **`73e4584`** | P1e: owner decisions (OD-1 cancellation marker), A6 S4 fixes (G14, I04b, I08), leak-guard equivalences, reasoning orchestration, PDF acceptance |
| A3 | `claude/gracious-franklin-mu1roc` | `97f58d7` | **`81bf1bb`** | Batch 4: B02, B03 and B04 remediation; significant-figure policy; absolute value and optimization; student-work mistake models |
| A4 | `claude/cool-johnson-gv6yvt` | `47ec426` | `47ec426` | — |
| A5 | `claude/laughing-carson-w2zon4` | `e56ebfd` | `e56ebfd` | — |
| A6 | `claude/gracious-ptolemy-diqzze` | `eaf9729` | **`3057d02`** | S5: findings register, release gates |
| A7 | `claude/beautiful-hawking-43ub15` | `5283820` | **`ffd5964`** | P7.2 checkpoint 6 (documents, handoffs) |
| A8 | `claude/eloquent-feynman-1tsz2b` | `c305a6a` | `c305a6a` | — |
| A10 | `claude/friendly-fermi-u5mlzi` | `7564e67` | **`54828a8`** | UX10.2 checkpoints 1–4 |
| A11 | `claude/upbeat-ritchie-i1tds2` | `8ed6093` | **`2f8deef`** | F11.3: search v3, SQLite readiness, templates v3 |

The later trees are:
- **comb5:** main plus A1 `31604ef`, A2 `73e4584`, A3 `81bf1bb`, A4 `47ec426` and A11 `2f8deef`.
- **comb5all:** comb5 plus A5 `e56ebfd` and A6 `3057d02`.

No path conflicts occurred, and no branch was modified.

## 2. Release-blocking defect status

| ID | At the cutoff (A3 `97f58d7`) | At the later head (A3 `81bf1bb`) | Status |
|---|---|---|---|
| **R9-P01** (momentum and energy "change" phrasings) | 4 phrasings wrong, verified | 3 of 4 now right. **"A 4 kg cart's velocity changes from 2 m/s to 5 m/s. Calculate the momentum change." → "p = 20 kg·m/s", verified-checked** (independent: Δp = 12). P01i (rebound impulse magnitude) still fails | **Open, release-blocking** |
| **R9-M07** (degree words) | Fixed | Fixed | **Closed** (CP2) |
| **R9-M10** (degree–radian conversion) | "Convert 180 degrees to radians" → 180, verified-exact | Unchanged | **Open, release-blocking** |
| **R9-M11** (wrong student answer under a system read as equations) | "no solution", numerically-consistent | Unchanged | **Open, release-blocking** |

S6-F16, F17, F07r and F12 were fixed at the cutoff (CP2). S6-G14 passes at A2 `73e4584`; it was open at the cutoff.

**No wrong numerical result shown as verified has been accepted anywhere in R9.3.** The P01 case above still does this at the latest head.

## 3. Independently verified corrections

Each correction was verified with **unchanged** Agent 9 assertions and hand-computed expectations, and each test fails at the historical commit (negative controls in CP2–CP4).

- **At the cutoff, converted to plain tests in CP2:**
  - R9-M05 adjacent, R9-M07 and R9-M09 (A3 `97f58d7`);
  - S6-F16, F17, F07r and F12 (invariants in `academic3`).
- **At the later heads: these pass, but are NOT converted.** They stay `defect()` todos because the comb4 cutoff tree still fails them. Conversion follows once ChatGPT and the owner accept the later heads as the next review cutoff.
  - R9-B02, B03 and B04 (A3 `81bf1bb`);
  - R9-P01 (user-visible) and P01d, P01g, P07, P08 and P09 (A3 `81bf1bb`);
  - S6-G14 (A2 `73e4584`).
- **Owner-reported corrections:** Agent 1's E2 success and the owner's visual acceptance are **not** marked verified. Agent 9 cannot reproduce physical results.

## 4. Mathematics verification

| Area | Result |
|---|---|
| Invariants (CP2 `academic3`) | Equations, no-solution cases, factoring, inequalities checked at test points, exponents and logs, undefined values, asymptotes, determinants, integrals and student-answer checks all pass, with unsupported topics refused honestly (UF) |
| Open | **M10** and **M11** (release-blocking), plus C03 (check-my-work detail, A2) and G02 (symbols in the PDF, A2) |

## 5. Physics verification

**Invariants:** hand formulas with g = 9.81 hold, and impossible conditions are refused. Gravitation, pulleys and km/h conversion are refused as unsupported (UF) rather than answered wrongly.

**Open at the cutoff:**
- R9-P01 (release-blocking);
- R9-L02, the physics hint leak (§9).

The independent recalculation does not simply repeat the interpretation error. Agent 9 recomputes from the question's own givens, so a solver that verifies its own wrong interpretation is still caught, for example P01's "verified-checked" final momentum.

## 6. Biology verification

**At the cutoff, newly found:**
- R9-B05: gene versus allele;
- R9-B06: mRNA answered as RNA;
- R9-B02 adjacent: evolution versus natural selection.

All three are Medium (A3) and all are still open at `81bf1bb`. B02, B03 and B04 pass at `81bf1bb`.

The checklist §9 adds Biology 12 topics for a human reviewer. **No qualified-teacher review or curriculum alignment is claimed.**

## 7. Recognition and context verification

- R9-X01–X04, R01 and C05 are open at both the cutoff and the later head.
- New invariants:
  - a struck value plus a correction is solved with the correction;
  - an inline correction is never solved with the struck term;
  - a cross-page definition gives a clarification or the correct value only;
  - an ink-less "ANSWER" is not a command.
- **Limitation:** two mock recognizers agreeing on the same wrong reading cannot be detected with mocks, and agreement is never treated as proof.

## 8. PDF rendering verification

R9-G02 (✓, ✗ and subscripts become "?"), C01, C02 and the I01 label are open at both heads.

The DNA/RNA table cells and the "Curated reference" label are present in the extracted text.

Visual rendering, text extraction and physical readability are treated as distinct:
- Agent 9 verified extraction and structure only.
- Readability on the tablet is handoff L4.
- **No physical verification is claimed.**

## 9. Learning integration verification

- **Model-hint leakage:**
  - All six maths numeric forms are caught: "x = 4", "4.0", "8/2", "The solution is 4", the table cell and "Try x = 4".
  - **R9-L02 (High, A2):** in hint, tutor and check-my-work modes, a physics hint stating the withheld result ("F = 10 N", "The net force is 10 N.", "F = 0.01 kN") is shown. The root cause is that the guard has no result fact, and restated givens switch off the new-value rule.
  - L02 **still fails at A2 `73e4584`**, despite that head's new SI-prefix and number-word equivalences.
- **Residual limitation (documented, not claimed solved):** paraphrase, such as "x equals four" or "x is the square of 2".
- **Not tested at integration:** stored conversation context, because the harness passes no memory.
- **The five learning features remain unwired** (5 PENDING INTEGRATION skips): answer key to the tablet; summaries, guides and flashcards; `record`/`weakTopics`; cross-page tutoring; plans and goals. R9-E01 is still open.

## 10. Activation and delivery verification

New invariants, all passing at the cutoff:
- a late provider reply after cancellation is discarded;
- a lock during composition discards the late reply;
- a missing lock record fails closed (with a positive control);
- an absent listing never re-uploads by itself;
- an owner-approved retry gives exactly one upload, with the same key, the same title and identical bytes, and cannot be re-opened afterwards;
- an "abandon" decision is final;
- the maxAttempts bound holds;
- a lock before the owner's decision means no upload.

**Preserved:** an absent listing does not prove failure, and no automatic re-upload follows an ambiguous outcome. R9-D01 is still open.

## 11. Agent 11 advanced feature verification

`agent11.test.ts` has 31 independent tests, and all pass at `8ed6093`. The table in [R93-FINDINGS.md](R93-FINDINGS.md) CP5 covers every R9.3 §J item.

**Automatic equals and automatic recalculation stay disabled.** This was checked exhaustively over the policy flags.

The original notebook is never modified, and the integration gateway is disabled by default. Observations J-O1–J-O4 are recorded: per-draft outbound duplicates, the FNV-1a snapshot digest, delivery after the TTL once approved, and later heads not covered.

## 12. Concurrency and endurance measurements

Normal and failure-injection workloads ran at 100, 500, 2,000 and 5,000 requests (table in [R93-FINDINGS.md](R93-FINDINGS.md) CP5).

| Workload | Results |
|---|---|
| Normal | 0 duplicates, 0 unresolved, 0 refusals, **0 owner interventions**; exactly n uploads; storage grows 213 B and 2 keys per request |
| Failure injection | 0 duplicates and 0 unresolved at every size; each request ends in exactly one settled state; nothing failed, abandoned or lock-preceded is on the device; **owner interventions settle at 14.3–14.7%**, equal to the injected rate of ambiguous-and-absent outcomes (1 in 7) |

The same seed reproduces the same outcome.

The 8 cross-process acceptance specifications for A1's future versioned store are pending. **All of the above is in-memory mock evidence and says nothing about cross-process persistence.**

## 13. Updated findings register

All entries are in [R93-FINDINGS.md](R93-FINDINGS.md), with 15 fields where new.

| ID | Class | Severity | Owner | Cutoff | Later head |
|---|---|---|---|---|---|
| R9-P01 | CD | High, **release-blocking** | A3 | open | open (1 of 4 phrasings, plus P01i) |
| R9-M10 | CD | High, **release-blocking** | A3 | open | open |
| R9-M11 | CD | High, **release-blocking** | A3 | open | open |
| R9-L02 | CD | High | A2 (A3) | open | open |
| R9-B05, B06, B02 adjacent | CD | Medium | A3 | open | open |
| S6-G14 (A6) | CD | Low | A2 | open | passes |
| R9-B02, B03, B04 | CD | Medium | A3 | open | pass |
| R9-P07, P08, P09 | CD | Medium | A3 | open | pass |
| R9-X01–X04, R01, C01–C03, C05, D01, E01, G02, I01 (label) | as in R9.2 | as in R9.2 | A2 | open | open |

## 14. Windows and physical handoff

See [R93-WINDOWS-HANDOFF.md](R93-WINDOWS-HANDOFF.md):
- It preserves A1's **300 MB** start-and-stop rule, which corrects the R9.2 handoff's 1,000/500 MB figure.
- All Windows tests are sequential.
- Request budgets and gates are unchanged.
- Each of the 8 categories has acceptance criteria, its evidence and its own authorization, held separately: PDF retrieval, export integrity, handwriting recognition, PDF readability, controlled upload, change detection, local AI and end-to-end activation.

No physical test was run by Agent 9.

## 15. Complete 30-feature acceptance matrix

See [R93-ACCEPTANCE-MATRIX.md](R93-ACCEPTANCE-MATRIX.md): F01–F30 at eight levels, with exact blockers and agents.

| Level | Fully met (●) | Partially met (◐) |
|---|---|---|
| V (independently verified) | 0 | 25 |
| I (integrated) | 9 | 6 |
| W, P, R | 0 | 0 |

No percentage is given.

## 16. Focused and full-suite results

| Run | Tests | Pass | Fail | Skipped | Todo |
|---|---|---|---|---|---|
| Agent 9 suite, comb4 (cutoff) | 410 | 345 | **0** | 22 | 43 (all fail as expected) |
| Agent 9 suite, comb5 (later heads) | 410 | 345 | **0** | 22 | 43 (**10 now pass**, §3) |
| Repository suite, comb4 (CP1) | 2,513 | 2,387 | 114 | 12 | 0 |
| Repository suite, comb5 | 2,747 | 2,618 | 117 | 12 | 0 |
| Repository suite, comb4all (CP1) | 3,091 | 2,804 | 114 | 133 | 40 |
| Repository suite, comb5all | 3,419 | 3,126 | 117 | 138 | 38 |

**Identity comparison** (JUnit, `tools/agent9/junitDiff.ts`), comb4all to comb5all:

| Change | Count | Detail |
|---|---|---|
| Added tests | 350 | |
| NEW-FAIL | 5 | All in A1 `productionGate.test.ts`, failing with the Windows-only platform refusals "unsupported platform", "root is not a drive path" or "test root must not overlap the project directory". These are the tests rewritten when production storage was activated (`2dcd6e1`) |
| NEW-SKIP | 5 | |
| NEW-TODO | 14 | |
| REMOVED | 22 | Including A1's superseded "disabled" gate tests and A2's "documented limitation: unit-scaled and worded values are not recognized" |

Net: 114 + 5 − 2 (the superseded failing gate tests) = 117. **Every repository failure on Linux is in the Windows-only A1 class.**

The Agent 9 suite's runs:

| Run | Tests | Pass | Todo | Real failures |
|---|---|---|---|---|
| `learning3` + `agent11`, comb4 | 63 | 49 | 9 | 0 |
| `endurance3` | 9 run, 8 skipped specs | 9 | 0 | 0 |

The `endurance3` total is reached only after the CP5 diagnosis corrected one wrong test equation. The diagnosis is recorded, not hidden.

## 17. Privacy and ownership verification

Before every commit:
- Every changed path is under `docs/agent9/`, `tests/reliability/agent9/`, `tests/fixtures/agent9/` or `tools/agent9/` (`git status` checked).
- No personal identifier or model identifier appears in committed files (grep).
- All data is synthetic.

The one diagnostic instrumentation of A2's `study.ts` (CP4) was made in the disposable tree only and restored byte-for-byte.

## 18. Checkpoint commits and remote verification

| Checkpoint | Commit | Remote = HEAD |
|---|---|---|
| CP1 baseline | `db9ac93` | verified |
| CP2 academic | `d1e168e` | verified |
| CP3 biology, recognition, PDF | `2fc9247` | verified |
| CP4 learning, activation, delivery | `1bb8b66` | verified |
| CP5 Agent 11, endurance | `98d3557` | verified |
| CP6 handoff, matrix, report | this commit | verified after push (see the push record) |

## 19. Remaining owner decisions

1. Whether to adopt the later heads (§1) as the next review cutoff, so the 10 passing todos can be converted to plain tests.
2. Who fixes R9-L02 and how: A2 alone (`known` computed from result facts only), or A2 with A3 (the engine passes the withheld result as a fact).
3. Whether stale source revisions should be re-checked at delivery time. There is no contract for this today (A2, A5).
4. Agent 11 observations J-O1 (cross-draft deduplication) and J-O2 (the trust boundary for the snapshot digest; A6).
5. Authorization, one by one, of each Windows or physical experiment in the handoff (L1–L8). Nothing is authorized by this report.
6. Biology content review by a qualified person (checklist §9).

## 20. Remaining production blockers

1. **R9-P01** (one phrasing class plus P01i), **R9-M10** and **R9-M11**, which show wrong results as verified (A3).
2. **R9-L02**, a study-mode answer leak (A2).
3. The five learning features are not wired (A2).
4. Open A2 defects: G02, C01–C03, C05, X01–X04, R01, D01, E01 and the I01 label.
5. No Windows evidence for the Agent 9 categories, and no physical evidence for upload, readability, recognition or end-to-end use (A1, owner authorization).
6. Cross-process atomicity of the production store is unproven (A1 versioned store, K-1).
7. No qualified biology review.
8. No real local model conformance run.

**The project is not release-ready, and production release is not authorized.**
