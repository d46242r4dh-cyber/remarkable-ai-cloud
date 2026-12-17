# Scientific and mathematical figures (Agent 2, P1c section D)

**Module:** `src/output/compose/figures/`. Dependency-free and deterministic. Monochrome for e-ink. **Tablet rendering is not verified** (see `PDF-RENDERING.md`).

## Principle: draw only what the spec states

A figure is **data**. Agent 3's solvers (or, later, the model) describe what to draw, and the composer draws it:

- **It never invents scientific content.** Every label, value, unit, force, component, allele and step comes from the spec.
- **Derived items are arithmetic on given data, and each is labelled as derived:**
  - axis ticks and ranges;
  - a requested vector sum ("computed as the vector sum");
  - Punnett offspring combinations and genotype counts ("from the grid").
- **No inferences.** Phenotypes, net forces, currents and equivalent resistances are not computed.
- **An invalid spec is not drawn at all.** The PDF shows "Figure not drawn (title): reasons". Nothing is drawn approximately or by guessing.

## Figure kinds

| Kind | Spec (abridged) | Validation highlights |
|---|---|---|
| `graph` | `x`/`y` axes (`label`, `unit?`, `min?`, `max?`); ≤ 4 `series` of ≤ 2000 finite points (`line` or `points`); ≤ 12 `marks` | finite numbers; a point outside a stated range is an error (no clipping); `min < max`; unparseable units are drawn but noted as "not checked" |
| `motion-graph` | `quantity` (displacement, distance, velocity, speed, acceleration), `timeUnit`, `valueUnit`, `points [t, value]` | time unit has dimension time; value unit matches the quantity; time strictly increasing and not negative; distance and speed not negative; distance not decreasing |
| `free-body` | `object?`; ≤ 8 `forces` with `label`, `direction` (degrees anticlockwise from +x, or up/down/left/right), `magnitude?`, `unit?` | force units only (N, kN, kg·m/s² …); no negative magnitudes; one unit across forces; drawn to scale only when every force has a magnitude, otherwise "not to scale" is noted |
| `vectors` | ≤ 6 `vectors` `{label, x, y, from?}`, `unit?`, `resultant?: {label}` | finite and bounded components; equal scale on both axes, so angles and lengths are true |
| `circuit` | one loop of ≤ 9 positions; `elements` are components or `{parallel: [[...], [...]]}` (2–3 branches of ≤ 3) | component units by type (cell/battery V, resistor/lamp Ω, ammeter A, capacitor F); a value needs a unit; switches and diodes take no value; notes for a series voltmeter or a missing source |
| `punnett` | `parent1`/`parent2` `{label?, gametes}` (1–4 gametes of 1–3 allele letters); optional `offspring` | gametes of equal length; alleles of one gene share a letter; a supplied offspring grid must equal the cross |
| `process` | 2–10 `steps` `{label, detail?}`, `cycle?` | text only; a cycle draws a return arrow |
| `table` | 2–6 `columns`, ≤ 24 `rows` | rectangular; empty cells shown as "—", never filled in; splits across pages with the header repeated |

**All text is cleaned and bounded:**

- control and bidirectional-override characters are removed;
- labels are at most 48 characters and titles at most 120;
- `$...$` labels are typeset with the maths layout (for example `$F_g$`).

Validation never throws on hostile input (tested).

## Layout guarantees (tested)

- Every primitive (paths, circles and measured text) lies inside its part's box, for every kind.
- **Long circuit labels:** if a label is too long to sit beside its symbol, the diagram shows a number such as `[1]` and a key underneath gives the full text.
- **Tall figures:** a part taller than about 450 pt is scaled down to fit one page. Tables are split into parts of at most 400 pt instead.
- **Monochrome:** series are distinguished by dash pattern (solid, dashed, dotted, dash-dot) and markers, never by colour.
- **Safety:** text is drawn through the same escaping as the rest of the PDF; hostile labels stay inert.

## Integration with Agent 3 (no contract change)

- **Today:** `AnswerSection.plots` (in the contract) are converted to `graph` figures by `plotAsFigure`. Non-finite points are dropped and the drop is noted.
- **Proposal P-5 (see `CONTRACT-PROPOSALS.md`):** add an optional `figures?: readonly unknown[]` to `AnswerSection`, holding these specs.
  - Until the proposal is approved, `figuresFromSection` reads a `figures` property defensively, as untrusted data, and validates each entry. It allows at most 6 per section.
  - Agent 3 can call `validateFigure` from `src/output/compose/index.ts` in its own tests to check its specs.
- **Plain text:** `describeFigure` gives a text description built only from the validated spec. It is used for plain-text output and as the accessible alternative.

## Not supported (deliberately)

- Automatic circuit analysis, mesh layouts and multi-loop circuits beyond one loop with parallel groups.
- Free-form biological drawings (cells, organs); `process` and `table` cover sequences and comparisons.
- Rotated axis labels: the y label sits above the axis, which reads correctly on the tablet without rotation.
- Logarithmic axes.

## P1d: evidence labels for solver results (section G)

**Problem:** every `engine` section used to be labelled "Verified by the calculation engine", including:

- results the solver returned with `verified: false`;
- results whose own verification line was `✗`;
- "Not supported" results.

Agent 3's curated biology content (`general-knowledge` from a solver) was dropped by the chatbot. Had it been kept, it would have been labelled "AI-generated".

**Fix:** `src/output/compose/evidence.ts` is an adapter with no contract change. Each section gets one label:

| Kind | When | Label |
|---|---|---|
| `engine-verified` | The document is verified and no check failed | Verified by the calculation engine |
| `engine-unverified` | Engine section, document not verified | Calculated by the engine's rules; not verified |
| `check-failed` | A `Verification` section starts with ✗ (overrides the document flag) | The engine's check did NOT pass: this result is not confirmed |
| `no-result` | `Not supported` / `Needs clarification` | Calculation engine: no result (nothing was invented) |
| `undefined-result` | `Undefined` | Calculation engine: undefined (no value exists) |
| `curated` | A solver's `general-knowledge` section (heading prefixed `Reference (curated)`) | Curated reference (not AI-generated, not your course material, not verified) |

Further rules:

- Engine labels gain "· includes rounded or approximate values" when the section states ≈, "Approximately" or rounding. Exact and approximate are therefore distinguished.
- A failed check adds a notice and sets `provenance.verified` to false.
- In a "Check of your work" section, a ✗ marks the student's line. It is error identification, not a failed check.
- Model headings always carry a role prefix, so the model cannot claim the curated or any engine label (tested).

Tests: `tests/unit/compose/evidence.test.ts`.
