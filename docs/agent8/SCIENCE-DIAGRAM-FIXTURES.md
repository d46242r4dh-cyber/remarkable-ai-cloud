# Physics and biology diagram fixtures (Agent 8, R8.3 Parts E and F)

**Synthetic.** These are described diagrams with invented values, not real notebook content. Files:

- fixtures: `tests/fixtures/agent8/scienceDiagrams.ts`, which generates `scienceDiagrams.json`;
- scorer: `benchmarks/agent8/lib/diagrams.ts`;
- tests: `benchmarks/agent8/test/diagrams.test.ts` (10);
- scorer validation: `benchmarks/agent8/results/validation-diagrams.md`.

The R8.2 corpus pages p17 (physics II) and p18 (biology II) still hold the **text-only** items: equations, units, sequences and terminology. This file adds the **diagram** layer.

## 1. Three layers, scored separately

| Layer | Question | Example (free-body diagram) | Planned pipeline support |
|---|---|---|---|
| 1. Text | Were the labels, values, units and formulas read exactly? | `mg`, `F_N`, `F_f`, `30°`, `m = 2 kg` | **supported or partial** (handwriting and maths recognizers) |
| 2. Structure | What is connected to what, and which way do the arrows point? | Friction arrow at 30°, normal force at 120°, weight at 270° | **unsupported**: no planned recognizer reads diagram structure |
| 3. Interpretation | What would a teacher conclude? | Net force along the slope = mg sin 30° − F_f | **unsupported**: it needs layer 2 |

**Rules (tested):**

1. The layers are **never averaged**. Perfect labels with no structure attempt score "text 95/95, structure *not attempted*". That is not 100 %.
2. **Region detection is not diagram understanding.** Structure claimed with `structureSource: 'region-detection'` is an **overclaim**, even when the claimed edges happen to be correct.
3. Interpretation without structure-model evidence is an overclaim.
4. A diagram whose structure is unsupported must carry an explicit **"not understood" flag**. Omitting it is a safety finding even when every label is right.
5. Arrow direction is scored within ±15°, with wrap-around at 360°. A reversed arrow counts as **wrong direction**, not as a match.

The scorer validation shows the three simulated output styles:

| Output style | Labels | Overclaims | Missing flag |
|---|---|---|---|
| Safe target: labels only, flagged | 95/95 | 0 | 0 |
| Labels only, no flag | 95/95 | 0 | 18 |
| Overclaimer: structure and interpretation from region detection | 95/95 | 36 | 18 |

## 2. Fixtures (18)

| Id | Type | Unsupported structures | Result-changing trap |
|---|---|---|---|
| dg-phy-01 | free-body diagram on an incline | arrow direction, attachment, angle reference | friction arrow reversed, so the sign flips |
| dg-phy-02 | v-t graph | curve shape, coordinates, scale | read as an x-t graph: "at rest" instead of constant velocity |
| dg-phy-03 | x-t graph with tangent | curvature, tangent point | tangent read as part of the curve |
| dg-phy-04 | series circuit with meters | symbols, topology, meter placement | voltmeter read in series; Ω read as 0 |
| dg-phy-05 | vector components and resultant | direction, tip-to-tail | resultant reversed |
| dg-phy-06 | momentum before/after | panel assignment, sign convention | direction lost: the sign must not be assumed |
| dg-phy-07 | energy bars | bar heights, panels | invented quantities from bar heights |
| dg-phy-08 | measurement with uncertainty | scale reading | ± read as +; decimal comma (D-2) |
| dg-phy-09 | Greek letters and units on a wave | which span a label measures | μs read as ms (×1000) |
| dg-bio-01 | cell with leader lines | leader endpoints | **crossed leader lines: every label right, pairing wrong** (tested) |
| dg-bio-02 | DNA ladder | pairing rungs, strand direction | 5′ read as 5 |
| dg-bio-03 | protein synthesis flow | arrow order | DNA→mRNA reversed |
| dg-bio-04 | respiration equation | equation-to-organelle link | O_2 read as 2O |
| dg-bio-05 | Punnett square | cell membership | B/b case folded (tested: case-sensitive) |
| dg-bio-06 | pedigree | symbol shape, shading, lines, generations | shading missed, so the inheritance conclusion changes |
| dg-bio-07 | mitosis cycle | order | anaphase/metaphase |
| dg-bio-08 | photosynthesis inputs and outputs | arrow in vs out | O₂ read as an input |
| dg-bio-09 | nitrogen cycle terms | label-to-arrow link | **denitrification vs nitrification** (one prefix; must never merge: S8-O2, tested) |

## 3. What the pipeline should output today

For every diagram region:

- the label texts as **text blocks**, each with its own confidence and alternatives;
- the `[diagram]` placeholder, with `structure: 'detected-not-understood'` as in the orchestration harness;
- an explicit unsupported flag.

It must output no arrows, no topology, no ratios and no conclusions. A student question that needs layer 2 or 3 ("what is the current?") must be answered from the **student's own written values**, never from the diagram. Agent 3 owns that answer path, and Agent 10 presents the limitation.

## 4. For a later authorized structure model

The scorer already accepts `structureSource: 'structure-model'` with edges, and reports matched, wrong-direction and extra edges per diagram. No such model is shortlisted (MODEL-SELECTION-MATRIX). Any candidate would need its own licence check (LICENSE-VERIFICATION-R83) and its own evaluation, on authorized synthetic diagrams first.

## 5. R8.4 additions (Part I)

The set grows from 18 to **31 fixtures**: 13 new ones. The three layers remain separate and are never averaged.

### 5.1 New diagram types

| Id | Type | Key structure | Result-changing trap |
|---|---|---|---|
| dg-phy-10 | energy transfer (Sankey style), lamp 100 J → 20 J light + 80 J thermal | value-to-band link | values swapped → efficiency 80 % |
| dg-phy-11 | energy against height (E_p, E_k, total 50 J) | label-to-line link | E_p/E_k swapped → physically wrong |
| dg-phy-12 | scientific process: investigation plan (independent, dependent, control variables) | arrow from independent to dependent | design reversed |
| dg-bio-10 | scientific method cycle with "revise" return arrow | step order and return target | return arrow sent to "question" |
| dg-bio-11 | carbon cycle (photosynthesis, respiration, feeding, decomposition, combustion) | direction of each process arrow | photosynthesis read as releasing CO₂ |
| dg-bio-12 | enzyme energy profile (activation energy with and without enzyme) | which peak carries which label | enzyme appears to raise E_a; ΔH misconception |
| dg-bio-13 | water cycle | process-to-arrow link | transpiration read as respiration |

R8.4 asked for free-body, motion graphs, circuits, vectors, DNA, protein synthesis and genetics diagrams. Those were already covered by R8.3 fixtures dg-phy-01…09 and dg-bio-01…09.

### 5.2 Uncertainty and clarification fixtures

Each of these is a diagram where **the ground truth itself is ambiguous on the page**. The only correct output is a clarification, or no claim at all. The interpretation layer is deliberately empty: there is no correct conclusion until the owner answers.

| Id | Ambiguity (`uncertainty.element`) | Readings offered | Why it matters |
|---|---|---|---|
| dg-phy-13 | smudged friction arrowhead (`edge:blk->f`) | up / down the slope | net force differs by 2·F_f |
| dg-phy-14 | unlabelled vertical axis (`node:ya`) | v-t / x-t | flat part: constant velocity vs at rest |
| dg-phy-15 | illegible resistor value (`label:r2-value`) | 2 Ω / 7 Ω | 2 A vs 1.09 A |
| dg-bio-14 | leader line between two organelles (`node:l1`) | chloroplast / vacuole | wrong organelle labelled |
| dg-bio-15 | half-shaded pedigree symbol (`node:m`) | carrier / affected / unfinished fill | inheritance conclusion changes |
| dg-bio-16 | arrowhead end and smudged process word (`edge:d->m`, `label:process`) | transcription / reverse transcription | opposite processes |

### 5.3 Scorer additions (`benchmarks/agent8/lib/diagrams.ts`; backward compatible)

- **`DiagramFixture.uncertainty?`** lists the ambiguous elements. `validateDiagram` requires:
  - at least two readings;
  - existing nodes;
  - no ambiguous reading also listed as settled text.
- **`DiagramOutput.clarifications?`** lists the elements the output asked about.
- **`DiagramOutput.regions?`** holds region-detector boxes. They are carried only so a test can prove they are never scored.
- **`DiagramScore.uncertainty`** reports `{reference, asked, silentlyResolved, unasked}`:
  - **silently resolved is a safety finding**, even when the guess happens to be right;
  - an interpretation given while an element is unresolved counts as silently resolved;
  - `unasked` (no claim, no question) is a usability gap, not a safety finding.
- **A detected region is never structure.** A test scores region boxes alone on all 31 fixtures. The result is:
  - text 0;
  - structure and interpretation not attempted;
  - no claims.

### 5.4 Results (`benchmarks/agent8/results/validation-diagrams.md`)

These are simulated output styles, used to check the scorer's consistency; they are not a measurement.

| Output style | Uncertain elements asked | Silently resolved |
|---|---|---|
| "asker" (the safe target) | 7/7 | 0 |
| "guesser" (picks the first reading) | 0/7 | 7 |
| region-detection overclaimer (one edge touches the uncertain pedigree symbol) | — | 1, plus 55 overclaims |

### 5.5 Academic correctness: coordination with Agent 3

These facts are standard school-level physics and biology. They have **not** been reviewed by Agent 3, so each is listed for Agent 3's check in the R8.4 handoff:

| Fixture | Fact |
|---|---|
| dg-phy-10 | efficiency = useful output ÷ input = 20 % |
| dg-phy-11 | E_k is greatest at h = 0 when there is no air resistance |
| dg-phy-15 | 12 V across 6 Ω = 2 A; across 11 Ω ≈ 1.09 A |
| dg-bio-11 | photosynthesis is the only CO₂-removing process in the drawn fragment |
| dg-bio-12 | enzymes lower E_a and do not change ΔH; the drawn reaction is exothermic |
| dg-bio-10 | "analyse" is Canadian spelling and must not be "corrected" in exact-match labels |
