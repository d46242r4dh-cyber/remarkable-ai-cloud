# Smart Physics experience (UX10.1 · section I)

**Owner:** Agent 10 (presentation) · **Status:** Proposed. Extraction, formulas, units, significant figures, verification and diagram data are owned by Agent 3 (`src/subjects/physics/`) [V]. Agent 10 does not generate or validate calculations. Prototypes 04 and 05.

## 1. Worked-solution hierarchy [P][S]

| # | Section | Layout |
|---|---|---|
| 1 | Your question (as read) | transcript |
| 2 | **Given** | 4-column table: Quantity · Symbol · Value · Unit — plus "SI" column only when a conversion happened (then "Converted: 72 km/h = 20 m/s" shown as a step) |
| 3 | **Find** | "Unknown: a (acceleration), F (net force)"; vector unknowns say "magnitude and direction" |
| 4 | **Formula** | Display maths with name: "v = u + at   (constant acceleration)" |
| 5 | **Rearranged** | Display maths: "a = (v − u)/t" |
| 6 | **Substitution** | Values **with units** in the expression: "a = (24 m/s − 0 m/s)/(8.0 s)" |
| 7 | **Result** | Full value, then rounded: "a = 3.0 m/s²  (2 significant figures, from 8.0 s)" |
| 8 | **Answer box** | Per part, value + unit + direction if vector: "a = 3.0 m/s², forward" |
| 9 | **Check** | ● dimensional check line ("m/s ÷ s = m/s² ✓") + substitution check |
| 10 | **Physical meaning** | One or two sentences: "The car gains 3 m/s of speed every second." |
| 11 | **Assumptions** | Black-bar callout listing assumptions from Agent 3 (g = 9.81 m/s², no air resistance, constant acceleration) [V] |

## 2. Units and significant figures [P]
- Units always in roman text with a space; never omitted in substitution.
- Conversions get their own step with the factor shown ("× 1000 m/km").
- Significant figures: the result line states which given value limited precision. Exact values ("from rest") are noted as exact [V Agent 3 rule].
- Student-unit errors (missing unit, ×1000, ×3.6 slips) use the check-my-work layout from SMART-MATH-DESIGN §5 with physics wording: "Your answer has no unit. Acceleration is measured in m/s²."

## 3. Diagram standards [P][S]

| Diagram | Standard |
|---|---|
| **Free-body diagram** | Object as a plain rectangle (or dot for particle model), 1.25 pt outline. Forces as arrows starting at the object's centre (or contact point for normal/friction when explicitly modelled), length proportional to magnitude within a 3:1 range (min length 28 pt so labels fit). Arrowhead solid 5 pt. Label at the arrow tip: symbol + magnitude ("W = 19.6 N"). No two labels overlap; labels placed outside the arrow's line. Reference axes (+x, +y) small in a corner. Net force shown as a separate dashed arrow beside the diagram, labelled "net". |
| **Force vectors (components)** | Component arrows dashed [4 2]; angle arcs 0.75 pt with θ label; resultant solid |
| **Motion graphs (s–t, v–t, a–t)** | Graph tokens; axis titles with units "t (s)", "v (m/s)"; slope/area interpretation annotated in a caption, not on the plot, to keep it clean |
| **Projectile trajectory** | Dotted path; launch point, peak and landing as filled points labelled; velocity vectors at ≤ 3 points; ground line 1 pt with 45° hatch (4 short lines) — no fills |
| **Circuit diagram** | IEC-style symbols drawn as simple paths: resistor as rectangle 18 × 6 pt, cell as long/short plates, switch, lamp as circle with cross; wires 1 pt; nodes filled 2.5 pt; labels R₁ = 4 Ω beside each component; current arrows along wires. Template-based (R, Agent 3 future) |
| **Wave diagram** | Sine curve solid; wavelength and amplitude dimension lines with small arrowheads and labels λ, A; equilibrium line dashed `ink.rule` |
| **Energy representations** | Bar chart of energy stores (KE, GPE, thermal) as **outlined** bars with hatch patterns (diagonal / horizontal / none) and value labels; or energy-flow arrows with widths proportional to energy (Sankey-lite) only when ≤ 4 flows |

**Feasibility:** Agent 3 currently provides graph data (s/v/a–t) and free-body force data (weight, normal, net) [V]; Agent 2 renders line charts only [V]. Arrow/box drawing for FBDs, circuits and waves needs renderer primitives (lines, polygons, text at x/y) — **R+**, no dependency. Prototype 05 shows the target.

## 4. Consistent labels [P]
- Symbols match the formula sheet the student uses (Agent 3's symbol set): u, v, a, t, s, F, m, W, F_N, f, p, E_k, E_p, P, V, I, R, λ, f (frequency, disambiguated as "f (frequency)" when friction also appears).
- Subscripts rendered lowered [V]; where unavailable, underscore notation is never shown to users — use words ("F normal").
- Direction words: "forward/backward", "up/down", or bearing in degrees; signs explained once ("taking up as positive").

## 5. Mode variants
- **Hint:** Given + Find + "Which formula links these?" hint; no substitution or result.
- **Check-my-work:** student's lines mirrored with status words; unit and ½ errors named [V Agent 3 checks].
- **Instant:** answer box + one-line method ("using v = u + at").
