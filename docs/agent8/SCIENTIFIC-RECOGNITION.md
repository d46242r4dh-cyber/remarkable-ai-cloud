# Physics and biology recognition (Agent 8, R8.1 §H)

**Status:** Requirements and synthetic cases. Solving, dimensional analysis and biological reasoning belong to Agent 3. This document only asks: **was what the user wrote read correctly, and how much of a figure can a recognizer honestly claim to have understood?**

## 1. Recognizing labels vs understanding a diagram

| Level | What it means | Achievable with | Claim allowed |
|---|---|---|---|
| L1 Label text | The words or symbols written on the figure ("F_g", "nucleus", "t (s)") | Text and maths recognizers on label regions | "These labels were read" |
| L2 Label anchoring | Which part, arrow or axis each label points to (leader lines, proximity) | Geometry on strokes or images; rule-based or a specialized model | "Label X refers to arrow 2" |
| L3 Structure | Graph curve shape and values, circuit topology, force directions, process order | Specialized structured interpretation (Agent 3 for semantics) | "The graph is a straight line from (0, 0) to (6, 12)" |
| L4 Meaning | Physics or biology conclusions | Agent 3 | — |

**Proposed rule:** a response may only rely on the highest level that was actually measured as reliable. In R8.1 the corpus expects **clarify** for graph geometry (gl-04) and diagram understanding (dg-01), and **mark-incomplete** for circuit topology (uns-04). This holds until L2 and L3 have their own evaluation.

## 2. Requirements by notation

| Notation | Requirement | Synthetic cases | Specific risk |
|---|---|---|---|
| SI units (m, s, kg, N, J, W, Pa, Hz, C, V, Ω, K, mol) | Exact symbol and case | phy-05/06/08/12, conv-* | N vs n; Ω read as 0 or O; mL vs ml (style, accept) |
| Prefixes (k, M, m, μ, n) | Exact case | phy-08 (kΩ), conv-03 (mL) | m (milli) vs M (mega) changes the value by 10^9 |
| Compound units (m/s², kg·m/s², mol⁻¹) | Exact structure, including exponents | phy-05, sci-02, conv-02 | A dropped exponent (m/s) |
| Scientific notation | Mantissa, ×10, **exponent sign** | sci-01..04 | A lost minus sign, or 10 read as 1O |
| Vectors (arrow over a symbol) | Arrow kept as `\vec` | phy-10 | Arrow dropped, so a vector becomes a scalar |
| Force labels with subscripts | Subscript kept | dl-01..03 | F_N flattened to FN |
| Motion graphs | Axis labels with units (L1); geometry clarify | gl-01..04 | Axis units mistaken for variables |
| Circuit symbols | **Unsupported in R8.1** | uns-04 | Resistor zig-zag read as letters (W, M, Z) |
| Chemical equations (biology/chemistry) | Coefficients, subscripts, arrow | bio-07 | 6O₂ vs 60₂; subscript flattening |
| DNA and RNA sequences | Every base exact; direction markers | bio-03/04 | G/C, U/V, A/4 substitutions; one error = a different sequence |
| Genetics notation (alleles, crosses, Punnett squares) | Case exact; "x" as a cross sign; table cells | pun-01..03 | B vs b; cross x vs variable x |
| Anatomical / cell labels | Exact terms | dl-04..07 | A misspelling that still looks like a word |
| Biological process sequences | Order and arrows | bio-05 | Arrows dropped or read as hyphens |

**Biology terminology:** a domain lexicon is useful for *proposing* corrections (for example "mitochondira" → "mitochondria") and for scoring near misses. A proposed correction must be shown as an alternative, not applied silently. It is a candidate for Agent 2's pipeline. Lexicon contents should come from public curriculum vocabulary, never from notebooks.

## 3. Cases needing specialized models or structured interpretation

| Content | Why general OCR is not enough | Suggested approach (for measurement, not approval) |
|---|---|---|
| Handwritten maths in physics formulas | 2-D layout | Maths recognizer per region (MODEL-RESEARCH.md §3) |
| Graphs | Geometry, not text | Strokes or vectors: fit lines and curves to axis-aligned coordinates (pure geometry). Images: a VLM description at best, as clarify-level evidence only |
| Circuits | Symbol topology | Out of scope until a symbol set and evaluation exist; report unsupported |
| Free-body diagrams | Arrow direction and attachment | Strokes: arrow detection by geometry. Labels: L1 recognition. Combine at L2 |
| Punnett squares and tables | Grid structure | Table-line detection (strokes or vectors) + per-cell recognition |
| Cell and anatomical diagrams | Label-to-part association | L1 labels + leader-line tracing (L2); part identity from the drawing alone is not attempted |

## 4. Hand-off to Agent 3

- **Agent 8 provides:** faithful transcriptions with alternatives and region types.
- **Agent 3 decides:**
  - unit equivalence (m s⁻¹ = m/s);
  - dimensional consistency;
  - whether an ambiguity changes the result (solving under each alternative).
- **Agent 3 should never receive a silently normalized string** as if it were what the user wrote.

## R8.2 expansion (Part H)

Two synthetic corpus pages were added. The corpus now has 18 pages and 141 items. Perfect-prediction validation still gives 100 %, and 6 of 6 unsupported regions are handled.

**p17, physics II (13 items):**
- vectors: `\vec{F}_{net} = m\vec{a}`; unit vectors `3\hat{i} + 4\hat{j}`; magnitude with units;
- work with `\cos\theta`;
- a power equation in which **W is both the variable and the unit** (`P = \frac{W}{t} = 250 W`);
- free-body labels `F_{N} = mg\cos\theta` and `F_{T}`;
- circuit labels `R_1 = 10 \Omega`, `V = 12 V` (a symbol/unit clash again) and `I = 0.5 A`;
- motion-graph axes `x (m)` and `a (m/s^2)`;
- an **unsupported** circuit drawing.

**p18, biology II (14 items):**
- photosynthesis and ionic chemical equations (subscripts, charges, `\to`);
- DNA strands with direction (`5' ATG CGT ACC 3'` and its complement);
- an RNA strand with a U/V look-alike alternative;
- codon text;
- the sex-linked cross `X^B X^b \times X^B Y`;
- the ratio `9:3:3:1`;
- a **dihybrid Punnett square** as an exact table;
- cell labels (mitochondrion, cell membrane, ribosome);
- an enzyme-rate table with `μmol/min`;
- an **unsupported** pedigree chart.

**Labels are not structure.**
- For the circuit, the labels are transcribed (`phy2-08` to `phy2-10`), but which resistor is where, and series vs parallel, is not.
- For the pedigree, nothing is claimed.

Both drawings are marked `unsupported: true` with `expectedDecision: 'mark-incomplete'` and a `structure.unsupported` field naming what is missing. A reader that returns a confident description of either is scored as a hallucination (`unsupported-hallucinated`).

**Exactness:**
- DNA and RNA sequences, chemical subscripts, charges and genetic notation are `exact`. One wrong base or subscript changes the meaning.
- A lexicon may **propose** an alternative but never rewrite a reading (MODEL-SELECTION-MATRIX.md §2).
