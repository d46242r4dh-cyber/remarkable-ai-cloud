# Advanced biology responses (UX10.2 · section F)

Status: design specification with synthetic fixtures rendered with Agent 2's renderer at `43cd500`, plus one reference
SVG page for a structure diagram the renderer cannot draw yet. SMART-BIOLOGY-DESIGN.md (UX10.1) stays unchanged.

- Fixtures: `tests/fixtures/agent10/renderer-advanced/b01…b08.json`
- Reference page: `prototypes/agent10/advanced-subjects/F01-animal-cell.svg`

## 1. Curated content: labelling rules (no teacher-review or curriculum claim)

Most biology content is curated reference text (Agent 3) or AI-generated text. It is never verified by a calculation.

| Rule | How it appears |
|---|---|
| Curated sections start with Agent 2's heading prefix | "Reference (curated): DNA replication" |
| The evidence label follows on the next line, verbatim | "Curated reference (not AI-generated, not your course material, not verified)" |
| Deterministic results (Punnett grids, ratios) use the engine label | "Verified by the calculation engine" (b05) |
| AI-written prose keeps the AI label | "General knowledge (AI-generated, not verified)" |
| Never written anywhere | "teacher-approved", "reviewed", "matches your syllabus/specification", "exam board", "curriculum-aligned", "accurate" |
| Course material is a separate source | "From your course material", only when the student supplied it |

`provenance.verified` is `false` in every curated-only fixture, so no answer box claims checking. The phrase
"no teacher review or syllabus match is claimed" appears on the F01 reference page. Validator rule M-9 in
validate.mjs flags the forbidden phrases above in every prototype.

## 2. Process diagrams (supported: `process`)

| Topic | Fixture | Steps | Cycle | Pages | Notes |
|---|---|---|---|---|---|
| DNA replication | b02 | 4 | no | 1 | Base pairing written "A–T, C–G" with an en dash |
| Protein synthesis | b03 | 3 + 3 | no | 1 | Two figures (transcription, then translation) each with its own curated heading |
| Meiosis | b04 | 8 | no | 2 | Near the 10-step limit; labels "Prophase I" and "Prophase II" keep Roman numerals |
| Double circulation | b06 | 6 | yes | 1 | The return arrow is drawn by the renderer; the caption "The last stage leads back to the first" is added by the renderer |
| Food chain | b07 | 3 | no | 1 | Caption states "arrows show energy flow", because students often read them as "eats" |
| Carbon cycle | b08 | 5 | yes | 1 | A real cycle has branches; the linear cycle is a simplification, and the curated text names it as one |

Design rules:
- Label ≤ 3 words (bold); detail ≤ 8 words. Longer explanation goes in the paragraph after the figure.
- More than 10 stages (renderer limit) → split into phases (for example meiosis I and meiosis II as two figures).
- Mitosis uses the same pattern as b04 with 5 stages (prophase, metaphase, anaphase, telophase, cytokinesis).
- A branching cycle (nitrogen cycle) is a proposed addition. Until then use a table: process / from / to / organisms.

## 3. Structure diagrams: cells and organelles (proposed: P-STRUCTURE; reference F01)

The renderer has no labelled-structure figure. Fixture b01 uses a `table` (organelle → function) as the fallback,
plus a notice that a drawing is not available yet.

F01 geometry (PDF points):

| Element | Specification |
|---|---|
| Cell membrane | Ellipse, centre (224, 290), rx 96, ry 104, 1.5 pt black, white fill |
| Nucleus | Circle r 34, fill 0.90, 1.25 pt; nucleolus r 10, fill 0.60, no outline |
| Rough ER | Three 0.75 pt quadratic curves 8 pt apart, with ribosome dots r 1.3 at 4 positions on each |
| Mitochondria | 40 × 18 rounded rectangles (rx 9), 1 pt, with a 0.6 pt zig-zag (cristae) |
| Golgi | Four 1.2 pt arcs 4 pt apart |
| Leader lines | 0.5 pt black, from a 1.4 pt dot on the structure to the label. Lines never cross another label; they may cross a membrane |
| Labels | 9 pt bold, outside the cell only: left column right-aligned at x 118, right column left-aligned at x 330. Two lines when > 12 characters ("Mitochon-/drion", "Rough/endoplasmic/reticulum") |
| Spacing | ≥ 22 pt between label baselines in a column (found while drafting F01: membrane/ribosome labels overlapped at 12 pt) |
| Text alternative | A "Described in words" paragraph under every structure diagram |
| Scale | "Not to scale" printed; shading named in words |

The same pattern covers plant cells (add a cell wall as a second outline 3 pt outside the membrane, a vacuole fill
0.90 and chloroplasts as rounded rectangles with internal 0.6 pt lines), organs and body systems.

## 4. Genetics (supported: `punnett`)

- Monohybrid (UX10.1 fixture 07) and dihybrid (b05, 4 × 4 gametes) grids render correctly. The renderer adds the
  genotype counts and "phenotypes are not inferred" itself.
- Phenotype ratios are written in words with their assumptions ("assuming complete dominance and unlinked genes").
- Observed: b05 fits on 1 page, so the earlier 2-page estimate was wrong and was corrected.
- Protection: in hint mode the filled grid is withheld (VISUAL-ANSWER-PROTECTION.md, channel V04). The empty grid with gametes may be shown.

## 5. Body systems and ecology
- Body systems use a cycle process (b06) or a structure diagram (P-STRUCTURE) for anatomy.
- Ecology: a food chain as a process (b07). Energy at each trophic level is a `table`; a pyramid of energy is a proposed P-BAR-CHART variant with horizontal bars.
- Synthetic numbers are labelled as synthetic ("synthetic example, about 10 % passed on").

## 6. Rendered results (Agent 2 renderer `43cd500`)

| Fixture | Pages | Figures | Inspection |
|---|---|---|---|
| b01-cell-structures | 1 | table ok | 7 rows, readable |
| b02-dna-replication | 1 | ok | — |
| b03-protein-synthesis | 1 | 2 × ok | — |
| b04-meiosis | 2 | ok | 8 boxes. **F-R2 again:** the curated heading and label stay alone on page 1 and the figure moves to page 2. Design target: 1 page with the figure (each box ≤ 30 pt tall) |
| b05-dihybrid | 1 | ok | 16 cells readable at 70 dpi |
| b06-body-system | 1 | ok | Cycle arrow clear |
| b07-ecology | 1 | 2 × ok | Numbers in the table are left-aligned (renderer). Design rule: right-align numeric columns (proposal for Agent 2) |
| b08-carbon-cycle | 1 | ok | — |

## 7. Asks (through ChatGPT and the user)
- Agent 2: P-STRUCTURE (labelled outline drawing with leader lines and a two-column label layout, §3), or an approved static-figure mechanism for curated diagrams.
- Agent 3: a curated provenance field that is distinct from LLM general knowledge, so ▢ and △ can be told apart (UX10.1 handoff A5-3, still open).
