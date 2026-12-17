# Advanced academic experience: maths, physics, biology (UX10.3 · sections G, H, I)

Status: **proposed presentation** of Agent 3's results (reviewed at `4b55ce1`). Extends ADVANCED-MATH-DESIGN,
SMART-PHYSICS-ADVANCED-DESIGN and ADVANCED-BIOLOGY-DESIGN (UX10.2, unchanged). Prototypes:
`prototypes/agent10/tablet/G06-maths-system-and-inequality.svg`, `G07-maths-rejected-and-check.svg`,
`G08-physics-given-calculated-assumed.svg`, `G09-biology-review-types.svg`.

## 1. Evidence: Agent 3 category → what the reader sees
Agent 3 `src/subjects/math/shared/evidence.ts` defines 11 categories and 7 labels; `verified` is true only for `verified-exact`,
`verified-symbolic` and the proposed `verified-checked`. Agent 2 prints its own nine phrases (ADVANCED-MATH-DESIGN §1).
| Agent 3 category | Agent 3 label | Printed wording (Agent 2 phrase, or Agent 10 proposal **[P]**) | Answer box |
|---|---|---|---|
| `exact` | `verified-exact` / `verified-symbolic` | "Verified by the calculation engine" | yes |
| `checked` | `verified-checked` (proposed; Agent 5 decision open) | until decided **[P]**: "Checked by an independent calculation (numerical, to a stated tolerance)". Never "exact" | yes, value + "checked" note |
| `approximate` | `approximate` | "Verified … · includes rounded or approximate values" with "≈" and the rounding; Agent 3's "unrounded: …" detail kept on request only | yes, with ≈ |
| `numerical-evidence` | `numerically-consistent` | **[P]** "Numerically consistent at sample values: evidence, not a proof" | **no** |
| `rule-based` | `verified-checked` or `unverified` per rule | **[P]** "Follows from the stated model (for example Mendelian inheritance)" + the model named | yes for ratios, with the model named |
| `domain-undefined` | — | "Calculation engine: undefined (no value exists)" | words only |
| `curated` | — | "Curated reference (not AI-generated, not your course material, not verified)" | no |
| `suspected` | — | **[P]** "Possible mistake (a likely explanation, not certain)" | no |
| `failed` | `failed` | "The engine's check did NOT pass: this result is not confirmed" | no |
| `unverified` | `unverified` | "Calculated by the engine's rules; not verified" | yes, "(not verified)" |
| `unsupported` | — | "Calculation engine: no result (nothing was invented)" | no |
Rules: (1) numerical agreement, curated text and approximations are never called "verified exact"; (2) the words always
print — Agent 3 detail strings contain ✓/✗ and subscript characters that the renderer cannot show today (F-R1, R9-G02), so
Agent 2 must convert ✓/✗ to "check passed / check failed" and subscripts to typeset subscripts before printing;
(3) `ErrorFinding.confidence: 'likely'` is always shown as "likely", never as a fact.

## 2. Advanced maths (G)
| Topic | Agent 3 support | Presentation rule |
|---|---|---|
| Algebra, functions | yes (incl. composition, inverses, domain/range, transformations) | Domain restrictions printed under the result, never dropped |
| Trigonometry | equations on a stated interval; identities numerically checked | Interval stated; identity results say "evidence, not a proof" or show the counterexample; radians-assumed notice kept visible |
| Calculus | derivatives, tangents, stationary points, basic integrals, limits | Limit "does not exist" in words, never "∞" as a value; divergent integrals refused with no number |
| Matrices, vectors | yes | Matrix layout via Agent 2 P1d; dimensions stated; singular → "no inverse exists" (undefined style) |
| Systems of equations | up to 4×4 linear; 2–3 with one non-linear | Equations numbered (1), (2), (3); each elimination step names the equations used; solution as ordered pair/triple; "no solution" / "infinitely many solutions" in words with the reason (G06) |
| Piecewise functions | evaluation, continuity; inverses unsupported | Pieces in a brace layout with conditions aligned; the piece used is named ("x = 3 uses the second piece, x ≥ 2") |
| Inequalities | polynomial and rational; sign chart, interval notation | Sign chart as a table; open/closed endpoints in words as well as brackets ("−2 is not included"); number-line figure proposed (P-NUMBER-LINE) |
| Graphs | ≤ 201 points per series | Axes labelled, scale stated; intersections given as values with evidence, not read off the picture |
| Scientific notation | no dedicated operation (C-21) | Result shown as computed; "×10ⁿ" typeset with real superscript; m08 keeps the unverified pattern |
| Exact vs approximate | exact kept exact | Exact first ("x = √2"), approximation second ("≈ 1.41, 3 significant figures"), never "=" for a decimal approximation |
| Undefined | `domain-undefined` | "Undefined: no value exists" + why (division by zero …) |
| Unsupported | `unsupported` | "Not supported yet" heading, what is supported nearby, no number anywhere |
| Multiple solutions | yes | All listed, numbered; "2 solutions" in the heading |
| Rejected solutions | extraneous roots rejected and listed | Separate block "Rejected: x = 2 (makes a denominator 0)" in grey frame; never inside the answer box (G07) |
| Check my work | line-by-line, first error only | "First problem found: line 3" + issue + why; correction withheld when hints come first; lines after the first error "not checked yet" — never "correct". With no problem found: "No problem found in the lines checked", plus any excluded values ("x ≠ 1 is still required"); never "Your work is correct ✓" (Agent 6 S6-F24, C-32) |
| Step verification | `checkedSteps[].ok: true / false / null` | true → "check passed", false → "problem", null → "not checked"; no glyphs |
| Multi-page derivation | renderer paginates | Each page repeats "continued from page n"; equation numbers persist; the answer box is never split; F-R2/F-R4 rules apply |

## 3. Advanced physics (H)
Agent 3 topics: kinematics, dynamics, momentum, energy, power, electricity, waves, friction, circular, gravitation,
electrostatics, rotation, optics, thermal; advanced: angled forces, inclines, connected objects (pulleys), collisions,
oscillators, projectiles, circuits, vectors.
| Item | Presentation |
|---|---|
| **Given** values | "GIVEN" table: symbol, value with unit, and "from your question" (G08) |
| **Calculated** values | "CALCULATED" lines: formula → substitution → result with unit and significant figures |
| **Assumed** values | "ASSUMED" block in grey frame: g = 9.81 m/s², frictionless pulley, light string, air resistance ignored — every assumption Agent 3 lists in `evidence.assumptions` |
| **Uncertain recognition** | value with dashed box and "read as"; result withheld if it materially matters (RECOGNITION-REVIEW §2) |
| Units, conversions | conversion line shown ("72 km/h = 20 m/s"); dimensional check worded "units are consistent" — never "verified" by units alone |
| Significant figures | "(3 significant figures, as in the data)"; a student value correctly rounded to its own significant figures is accepted (Agent 3) and the response says so |
| Vector decomposition, FBDs, inclines, pulleys | figures per SMART-PHYSICS-ADVANCED-DESIGN; supported figures (Agent 2 free-body, vectors) vs proposed (P-INCLINE, pulley E02) stay distinguished: a proposed figure is a design picture only |
| Circular motion | centripetal direction drawn towards the centre; "no outward force" misconception note when relevant |
| Synthetic worked examples | labelled "Example (made up for practice)", never "verified by the engine" unless the engine produced it |

## 4. Advanced biology (I)
Agent 3: 105 curated entries, 20 curated relationships, genetics (monohybrid, dihybrid, X-linked, Hardy–Weinberg), processes.
| Item | Presentation |
|---|---|
| Cell structure, division, DNA, protein synthesis, body systems, processes | curated text labelled curated; process figures as numbered flows |
| Labelled diagrams | labels from curated entries only; proposed structure figures (P-STRUCTURE) stay design pictures |
| Comparison tables | two-column with criteria rows; "same / different" in words |
| Punnett squares, ratios | rule-based: the model is named ("Mendelian inheritance, complete dominance assumed") |
| Sequencing questions | numbered steps; for practice, order shown only in the answer document |
| Not covered | Agent 3 wording verbatim: "No curated relationship between X and Y is available, so no answer was produced…"; closest entry: "has no separate entry; the closest curated entry is …" |
| **Auto-assessable** (recall, labelling, Punnett, ordering) | marked "can be checked automatically" in exams and marking guides |
| **Needs human review** (extended explanation, evaluation) | marked "needs a person to mark"; the marking guide lists points to look for, **no score is given by the AI**; never "teacher-approved" or "curriculum-aligned" |

## 5. Owner/agent decisions
- **OD-G1** (Agent 5): `verified-checked` label acceptance; wording in §1 row 2 until then.
- **OD-G2** (Agent 2): convert Agent 3 ✓/✗/subscript characters in detail strings before printing (raises F-R1 to P1).
- **OD-I1** (owner): whether "needs a person to mark" items appear in self-marked practice at all.
