# Advanced physics diagrams and responses (UX10.2 · section E)

Status: exact geometry specifications, synthetic fixtures rendered with Agent 2's renderer at `43cd500`, and reference
SVG pages for figures the renderer cannot draw yet. SMART-PHYSICS-DESIGN.md (UX10.1) stays unchanged.
Capabilities quoted are what Agent 3 reported at `d4ac3ea`.

- Fixtures: `tests/fixtures/agent10/renderer-advanced/p01…p10.json`
- Reference pages: `prototypes/agent10/advanced-subjects/E01-incline.svg`, `E02-pulley.svg`, `E03-energy-bars.svg`, `E04-wave-dimensions.svg`
  (generator: `prototypes/agent10/tools/build-subject-svgs.py`, standard library only)

## 1. Common rules for every physics figure

All units below are PDF points (1 pt = 1/72 in; on the reMarkable 2, 1 pt ≈ 3.14 device pixels).

| Element | Specification |
|---|---|
| Content width | 375.3 pt (page 447.3 pt minus 36 pt margins). Figures ≤ 375 pt wide and ≤ 300 pt tall, so a figure plus caption fits on one page |
| Force / vector arrows | 1.25 pt black line; filled arrowhead 6 pt long, 5.4 pt wide (0.45 × length per side); the shaft stops 0.8 × head length before the tip |
| Components and construction lines | 0.75 pt, ink 0.35 (#595959), dash [5 3]; head 5 pt. Never [3 2] (uncertain readings) or [1 2] (protected content) |
| Acceleration and velocity | 2.5 pt ink 0.60 (#999999) arrow, head 8 pt, set away from the object. These are visibly not forces, and the caption says so |
| Labels | 9 pt bold for forces (symbol = value unit); 8.5 pt for components and axes. Subscripts as real subscripts (2.5 pt drop, 8 pt), never "F_N" |
| Label placement | At the arrow tip, offset 4–6 pt beyond the head and perpendicular to the shaft. Never on a shaft, surface or other label. A label that cannot be placed moves to a numbered key below the figure |
| Arrow length | Proportional to magnitude. The scale is stated in the caption ("1.5 pt per newton"). Shortest arrow ≥ 20 pt; if the ratio is > 15:1, lengths become schematic and the caption says "not to scale" |
| Ground / fixed surface | 1.25 pt line with 0.5 pt ink 0.60 hatching at 45°, 12 pt pitch, 7 pt long, on the far side |
| Angle | 0.75 pt arc of radius 40 pt from the reference line, with the value in 9 pt just outside the arc. Right angles as 9 pt squares, 0.5 pt |
| Fills | Objects white with 1 pt outline; surfaces 0.90 (#e6e6e6). No information carried by fill alone |
| Assumptions | Notice block directly after the figure (g = 9.81 m/s², no air resistance, light string, …) |

Grayscale check: every element uses one of the four inks and stays readable at 0.60 on e-paper. Arrows are
distinguished by **line weight and dash**, never by shade alone. The renderer's figure module already meets the
force-arrow rules. Its labels are not collision-checked; see §3.

## 2. Figure specifications

### 2.1 Free-body diagram (supported: `free-body`)
- The object is a 44 × 28 pt rectangle centred on the figure, or the point-particle dot r = 1.6 pt when it has no size.
- Forces start at the centre of mass (point-particle convention, stated in the caption when contact forces are drawn from the centre).
- At most 8 forces (renderer limit). The fixture p10 stress test, with 8 forces at 45° steps, renders with no label overlap (§3).
- Directions as degrees anticlockwise from +x, or up/down/left/right.

### 2.2 Inclined plane (proposed: P-INCLINE; reference E01)
- The slope is a right triangle filled 0.90 with a 1.25 pt outline: base 300 pt, height = 300 × tan θ, apex on the right for a slope rising to the right.
- An angle arc (radius 40 pt) sits at the lower vertex; a right-angle square sits at the vertical edge.
- The block (44 × 28 pt) is rotated by −θ and rests on the slope at 150 pt along it. Its centre is 14 pt out along the outward normal (−sin θ, −cos θ).
- Forces: W at 270°; normal force at 90° + θ; friction along the slope (θ when it acts up the slope).
- Components of W along (180° + θ) and into the slope (270° + θ) use the dashed construction style, labelled "W sin θ" and "W cos θ" with values. The caption says they are parts of the weight, not extra forces.
- **Renderer today:** the forces render at true angles, but there is no slope or angle arc (fixture p01). The fallback states the directions in words under the figure.

### 2.3 Pulley (future capability; reference E02)
- Ceiling bar 2 pt with hatching. The pulley is a circle of radius 22 pt, filled 0.90, with an axle dot, hung from the ceiling by a 1.25 pt line.
- Ropes are 1 pt vertical lines from the pulley's left and right tangent points.
- Masses are squares sized by mass (50 pt for 3 kg, 40 pt for 2 kg), labelled inside "A · 3.0 kg".
- Tension arrows sit at the rope side of each block; weights point down from the block base; acceleration uses the grey style.
- **The engine does not solve pulleys.** The fixture p02 uses the "Not supported yet" wording, so E02 is layout-only and marked "Future capability".

### 2.4 Projectile (supported via `graph`)
- The path is a graph series sampled at ≥ 24 points. Launch, peak and landing are labelled marks with coordinates.
- Axis labels name the quantity and unit ("horizontal distance (m)"). The title says whether equal scale is used.
- Assumptions (no air resistance; landing height) sit in a notice. Fixture p03: 1 page, figure valid.

### 2.5 Vector diagram (supported: `vectors`)
- Equal scale on both axes, always stated in the title. Head-to-tail construction uses `from`. The resultant is computed by the renderer (it notes "R is computed as the vector sum"). Fixture p04: 1 page.
- The magnitude and direction of the resultant are also given in maths under the figure, with "≈" for the rounded angle.

### 2.6 Motion graphs (supported: `motion-graph`)
- One quantity per graph. When a question needs v–t and s–t, they are stacked, each with its own heading. The sentence under each states what slope and area mean.
- Fixture p05: 2 pages (one graph per page). This is acceptable; the design target remains 2 graphs on 1 page when each is ≤ 200 pt tall.

### 2.7 Energy bar chart (proposed: P-BAR-CHART; reference E03)
- Axes box 314 × 220 pt; y from 0 with gridlines at quarters (0.5 pt ink 0.90); tick labels 8.5 pt.
- Bars are 30 pt wide with 4 pt between the bars of a group and 100 pt between group centres. Each bar has its value printed above it, including "0 J".
- Stores are told apart by **texture and words**: solid 0.60 grey for gravitational potential, 45° hatching (1 pt lines at 6 pt pitch) for kinetic. A third store would use white with an outline. Never more than 3 stores.
- Total energy is a 0.75 pt dashed [6 2] ink 0.35 line, explained in the key (not as a label on the chart, which collided with the value labels in the first draft).
- **Renderer today:** the fallback is a `table` (fixture p06), which carries all the values.

### 2.8 Momentum (supported via `table` + maths)
- A before/after table with a sign convention in the title ("to the right positive"). Every column header is non-empty: the renderer rejects an empty header, found while building fixture p07.
- Conservation is checked in words ("Check passed: total momentum 4.0 kg·m/s before and after").

### 2.9 Circuits (supported: `circuit`)
- The renderer's layout is used unchanged: series elements along the top, parallel branches stacked, and the return path along the bottom.
- Labels carry symbol and value (R₁, 4 Ω). Fixture p08 (series resistor with two parallel lamps, plus an ammeter) renders on 1 page with no overlap.
- Design rule: ≤ 6 series elements and ≤ 3 parallel branches per figure. Beyond that, split the circuit and describe the connection in words.

### 2.10 Waves (graph supported; dimension lines proposed: P-DIMENSION-LINE; reference E04)
- The wave is a graph series of ≥ 64 points per 2 wavelengths.
- Dimension line: 0.75 pt with 5 pt arrowheads at both ends; 0.5 pt extension ticks; the label 8.5 pt bold centred 10 pt off the line.
- Amplitude is measured from the rest line, not from trough to crest, and the caption says so. Tick labels sit below the lowest trough so they never cross the curve.
- **Renderer today:** labelled marks are the fallback (fixture p09).

### 2.11 Scientific tables (supported: `table`)
- 2–6 columns, ≤ 24 rows (renderer limits). Units go in the header in brackets, not in the cells. Column headers ≤ 40 characters (renderer rule).
- Numbers are right-aligned with a consistent number of decimal places in a column. (The renderer left-aligns every cell today, which is acceptable as an interim; see ADVANCED-BIOLOGY-DESIGN §6.) Space as the thousands separator ("10 000").

## 3. Rendered results (Agent 2 renderer `43cd500`, raster inspected at 70 dpi)

| Fixture | Pages | Figure check | Inspection |
|---|---|---|---|
| p01-incline | 1 | ok | Forces at correct angles; no slope surface (gap → P-INCLINE) |
| p02-pulley-unsupported | 1 | — | Wording only |
| p03-projectile | 1 | ok | — |
| p04-vectors | 1 | ok (note: resultant computed) | — |
| p05-motion-graphs | 2 | ok | One graph per page |
| p06-energy | 1 | ok | Table fallback |
| p07-momentum | 1 | ok after fix (empty header rejected) | — |
| p08-circuit | 1 | ok | Clean layout; "R_total" subscript renders as italic word subscript (acceptable) |
| p09-waves | 1 | ok | Marks fallback |
| p10-dense-fbd | 1 | ok | 8 labels readable, no overlap at 70 dpi; diagonal arrows are short (50 N vs 200 N) but ≥ 20 pt |

Grayscale/density: every rendered figure uses black lines on white only, so legibility depends on line weight
and label size. At 70 dpi (about a third of device resolution) all labels are readable. The physical check on the device is
R-21 in PHYSICAL-ACCEPTANCE-CHECKLIST-UX10.2.md. Dense diagrams above 8 forces are refused by the renderer;
the design response is to split into "forces on A" and "forces on B".

## 4. Asks (through ChatGPT and the user)
- Agent 2: P-INCLINE, P-BAR-CHART and P-DIMENSION-LINE as figure kinds, or as options on `free-body` and `graph`, following §2.2, §2.7 and §2.10. Label collision avoidance with a numbered-key fallback (§1).
- Agent 3: return the stated assumptions (g, air resistance) as structured data, so the notice can be generated, not typed.
