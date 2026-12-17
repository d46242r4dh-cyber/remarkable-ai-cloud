# Agent 9: scientific, adaptive-learning and document-output verification (R9.1 §F–§J)

**Date:** 2026-12-15.

**Commits:** A3 `fd1e42a`, A4 `706bbc7`, A2 `1046a27`.

**Synthetic only.** Expected values come from **independent** oracles written by Agent 9 and deliberately not shared with Agent 3's code:
- `support.ts`: BigInt rational arithmetic (`frac`, `fadd` …).
- `oracle.ts`: an exact expression evaluator, function equivalence by sampling, and a root parser.
- Hand-computed physics values.
- A Punnett oracle (product of distinct gametes).

These are test oracles, **not** a competing production engine.

**Property tests:**
- seeded (default `0x9e3779b9`, overridable with `R9_SEED`);
- bounded (≤ 5000 runs, ≤ 200 shrink steps);
- they report the seed, case index, original input and minimal input.
- Re-run with seeds 1 and 424242: identical results.
- The runner itself is tested in `propertyRunner.test.ts` (7 tests).

## F. Mathematics (`math.test.ts`: 18 pass, 7 open)

**Verified [S]:**
- generated fraction arithmetic (+ − × ÷, negatives) against the oracle;
- exact decimals (0.1 + 0.2 = 3/10) and equivalent fraction forms;
- order of operations, unary minus, right-associative powers;
- domain errors reported as *undefined*, never a number;
- inverse-operation consistency;
- generated linear equations (the root substitutes);
- generated quadratics k(x − r)(x − s) (exactly the roots, each substitutes to 0); negative discriminant → no real solutions;
- 2×2 systems (the pair satisfies both equations);
- generated factoring (the factorisation expands back);
- expansion (equal at sample points);
- every plotted point satisfies y = f(x);
- student work: a correct derivation is marked correct and a slip incorrect; one of two roots is not accepted;
- exact special-angle trigonometry;
- polynomial derivative and definite integral;
- unsupported notation refused with a reason;
- determinism.

**Open:**
- R9-M01 (Medium-High; wrong work marked correct);
- R9-M02, R9-M03 (Medium);
- R9-M04, R9-M05 (Low);
- R9-M06 = A5 trailing "=";
- A5-HINTS-FIRST.

**Not supported (refused, not defects):**
- `1e3` notation;
- mixed numbers;
- `|x|`;
- `log(100)` (= S6-F01, Agent 6).

## G. Physics (`physics.test.ts`: 8 pass, 7 open)

**Verified [S]:**
- F = m·a over generated masses and accelerations;
- v = u + at with sign (deceleration negative);
- momentum, kinetic and potential energy, Ohm's law, wave speed, power;
- significant figures follow the least precise given (2 s.f. in, 2 s.f. out);
- a missing quantity is named, with no invented number;
- a value without a unit is not used as if it had one;
- topics outside the formula set are refused;
- determinism.

**Open:**
- **R9-P01 (High)**: "change in" momentum and kinetic energy;
- R9-P02, R9-P03, R9-P04 (Medium; valid questions refused as "missing information");
- R9-P05 (Low; impossible requested unit).

**Not supported (refused):**
- conversion-only questions;
- formula rearrangement;
- physics check-my-work.

**Ambiguity:** significant figures for exact integers (R9-A04).

## H. Biology (`biology.test.ts`: 7 pass, 1 open; W5 integration open)

**Software correctness, verified [S]:**
- generated monohybrid and dihybrid crosses give the oracle genotype ratio;
- mitosis stages in biological order, with the steps matching the diagram;
- meiosis has two divisions and ends in four haploid cells;
- curated explanations labelled `curated-knowledge`, calculations `deterministic-engine`;
- a stated misconception is detected and labelled incorrect;
- non-biology questions refused;
- the same question gives the same answer (terminology consistency).

**Open:**
- R9-B01: a compound term is answered with the definition of its sub-term.
- R9-I01: curated sections are dropped when combined with Agent 2.

**Content verification is a different question.** Agent 9 checked that:
- the software returns the curated text consistently and in order;
- the genetics arithmetic is right.

Agent 9 did **not** verify that the curated biology statements are educationally accurate or at the right level. **No teacher-reviewed accuracy is claimed.**

**Content requiring independent educational review** (curated text in `src/subjects/biology/knowledge.ts`):
1. Mitosis and meiosis stage descriptions. Is interphase shown as a separate stage "before mitosis", and at the right curriculum level?
2. Definitions of DNA, the cell cycle and chromosomes.
3. Misconception statements and their corrections.
4. Punnett-square explanatory text. The "4 boxes" wording is inconsistent with distinct-gamete squares (R9-A08).
5. Coverage gaps where a question names an enzyme or structure that has no entry (R9-B01).

## I. Adaptive learning (`study.test.ts`: 19 pass, 2 open; `workflows` W7–W10 components)

**Verified [S]:**
- **SRS scheduling:**
  - ease and interval bounds;
  - due = review day + interval;
  - a pure function of (state, grade, day), with identical replay;
  - an out-of-order review date is refused.
- **Dates:**
  - UTC-day ↔ ISO round-trip over generated days;
  - impossible dates refused;
  - `utcDay` independent of the process time zone and of the written offset.
- **Tutoring sessions:**
  - transition property (400 runs);
  - monotone hint escalation;
  - resume after a restart;
  - stale writer refused;
  - interrupted write leaves the session unchanged;
  - corrupt → `STORAGE_CORRUPT`;
  - ending sessions frees capacity;
  - temporary sessions do not survive a restart, and none is fabricated.
- **Revision plans:**
  - capacity and block limits respected;
  - consecutive dates;
  - deterministic;
  - independent of topic order.
- **Flashcard decks:** duplicates refused; deterministic review; serialization round-trip.
- **Practice exams:** same bank, options and seed give the same paper and key; numbering 1..n; empty grading gives 0, all unanswered, and repeat grading is identical.

**Open:**
- R9-S01: expired persisted sessions block (confirms A5 and S6-G08).
- R9-S02: temporary sessions block until restart.

**Ambiguity:** R9-A03 ("easy" ease applied before clamping).

**Not verified (gaps):**
- weakness identification;
- user-defined learning goals;
- learning-memory updates beyond sessions and decks (no stable API at `706bbc7`);
- answer-leak policy across fields (Agent 6's).

**Study-mode policy contradiction found:** A5-HINTS-FIRST is still open in Agent 3's check-my-work output.

## J. Document output (`compose.test.ts`: 8 pass, 2 open)

Agent 9 wrote an **independent PDF structure inspector** (`inspectPdf`: xref offsets, `/Count`, stream `/Length`; `pdfText`: text from `Tj` operators). It reads the output only and does not render.

**Verified [S]:**
- a short answer gives one valid page, and rendering twice gives identical bytes;
- a long explanation spans several pages, each numbered "Page i of n";
- an unbounded answer is cut at `MAX_PAGES` (40) with a visible "shortened" notice;
- a very long token or label stays within the page budget;
- symbols, accents, CJK, emoji, control characters and PDF delimiters never break the file (a `%%EOF` inside text is allowed; the final `%%EOF` follows `startxref`);
- graph data renders deterministically;
- 60 generated documents are always valid, bounded and deterministic;
- hints-first tutoring withholds the solution and says so.

**Open:**
- **R9-C01**: warnings are never rendered.
- R9-C02: an empty document has no "no answer" notice.

**Not verified:**
- tables and diagram specifications (no composer input type at `1046a27`);
- glyph coverage: which characters the font actually draws was not checked (structure only);
- **physical readability on the tablet**. No claim is made; that is Agent 1's physical acceptance.
