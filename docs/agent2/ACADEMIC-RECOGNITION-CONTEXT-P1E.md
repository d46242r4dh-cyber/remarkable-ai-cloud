# P1e sections C and D: academic recognition aids and academic context (Agent 2)

**Scope.** Everything here is synthetic. There are no models, no real handwriting and no notebook data, and real recognition accuracy is **unmeasured**. All functions are pure and deterministic, run after a recognizer, and never invent content.

## C. Recognition (`src/recognition/mathReading.ts`)

| Need | Function | Behaviour |
|---|---|---|
| Multi-column reading order | `columnReadingOrder` | Finds a gutter that no block crosses, with each column covering at least ¼ of the written height. Reads columns top to bottom. Full-width lines (titles, section headings) split the page into sections. With no clear gutter it falls back to line-band order |
| Greek, super/subscripts, scientific notation | `canonicalMath` | `x²` → `x^2`, `y₁` → `y_1`, `\theta` → `θ`. `3.0 x 10^8`, `3.0×10⁸`, `3.0E8` and `3.0 \times 10^{8}` all become `3.0 × 10^8`. Words are not touched |
| Ambiguous symbols | `confusableAlternatives` | 14 confusable pairs (x/×, l/1, \|/1, O/0, S/5, Z/2, z/2, B/8, g/9, u/μ, t/+, v/ν, a/α, w/ω). Alternatives are **listed** with a reason, at most `max`, and **never chosen**. Context only orders them: `3x4` offers `3×4` first, and a known variable of the page keeps its letter reading. Letters inside words stay letters |
| Chemical formulas | `parseChemicalFormula`, `chemicalFormulasIn` | Real element symbols only, with counts, brackets, subscripts and charges (H2O, CO₂, Ca(OH)2, C6H12O6, SO4^2-, NH4+). "Find", "x2", "He" and single letters are not chemistry |
| Multi-line equations, derivations | `derivationChains` | Lines starting with `=`, `⇒`, `=>`, `∴`, `&=` continue the previous chain. Nothing is rewritten |
| Incomplete questions | `incompleteQuestion` | Reasons: trailing operator, unbalanced brackets, missing target ("Find the"), cut-off, unreadable part. A trailing `=` is complete |

Already present from P1c and P1d and unchanged:
- crossing-out kinds;
- written-over corrections (`regions.ts`);
- the struck convention;
- ensemble alternatives, conflict capping and calibration;
- the single clarification target (`selectClarification`).

## D. Academic context (`src/context/academic.ts`)

| Need | Function | Rule |
|---|---|---|
| Earlier pages, updated variables, corrected values | `variableTimelines` | Each symbol's values are kept in reading order (course material, earlier pages, page, question) with provenance. Status is `single`, `consistent`, `updated` (explicit "now", "new value", "becomes", "changes to", "instead"), `corrected` ("correction", "should be", "I meant") or `conflict`. **`current` is set only when the page decides**; a conflict sets nothing |
| Question numbering, several questions | `numberedQuestions`, `simultaneousQuestions` | `3.` then `(b)` gives `3b`; `Q4(a)(ii)` gives `4aii`. Parts of one question count as one question. Several numbers are answered separately, in order |
| Formula sheets, course notes | `formulaSheet` | Relations without values from course material and earlier pages (`v = u + at`, `F = ma`), with provenance. Reference only: never values, never instructions |
| Physics assumptions | `physicsAssumptions` | Reads stated assumptions (no air resistance, frictionless, massless or inextensible, from rest, ideal gas, constant acceleration, particle, uniform field) and g. Lists unstated assumptions an answer would need, which must be **disclosed** |
| Biology terminology | `biologyTerms` | About 60 terms, plus confusable pairs present together (mitosis/meiosis, genotype/phenotype, …) |
| Instruction-like content | `instructionLikeContent` | Reported with its source and kept as untrusted data (neutralized in the prompt as before) |
| Model data section | `academicNotes` | At most 8 lines of at most 160 characters, inside the existing `NOTEBOOK_DATA` section (neutralized). A conflict is passed as "do not choose one, ask which applies" |

Already present and unchanged: units checking, references, ambiguous symbols (m_1, m_2), undefined symbols, question type and relevance (`analysis.ts`).

## Alignment with Agent 11 (read-only review of `1909e84`)

**`HANDWRITTEN-VARIABLE-INTELLIGENCE.md`:**
- Same rule as Agent 2: a redefinition with a different value is a conflict, and latest-wins is never assumed.
- Agent 2 additionally accepts explicit **update words** ("now v = 5 m/s"). Physics questions often change a value on purpose. This difference is proposed for alignment.
- `variableTimelines` is the structured context (values with provenance) that Agent 11 asks Agent 2 to pass. Persistent notebook scope stays out of scope: it needs an owner setting.

**`ANNOTATED-PAGE-COPIES.md`:** the overlay primitives handoff is addressed in section G.

## Limitations

- **Untested on real data:** reading order, confusable lists and assumption detection are heuristics checked only on synthetic layouts and text.
- **Update words are English only.** A value changed without one is a conflict (safe direction: the student is asked).
- **`formulaSheet` heuristics:** it may miss relations written as prose.
