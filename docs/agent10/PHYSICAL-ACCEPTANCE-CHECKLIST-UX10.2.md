# Physical acceptance checklist, expanded (UX10.2 · section L)

Status: **checklist only. No physical testing is authorized by UX10.2, and none was done.** This extends the UX10.1 checks R-01…R-12
(ACCESSIBILITY-STANDARDS.md, unchanged) with R-13…R-24. It is designed to run **in the same session as Agent 2's physical
rendering pack** (`docs/agent2/PHYSICAL-RENDERING-PACK.md` at `43cd500`, items m1, m2, p1, p2, g1, b1, l1, t1, t2), so the device is
handled once. Loading documents onto the tablet is Agent 1's step, by the approved route, when the owner authorizes it.

## 1. What to load (all synthetic)

| Source | Items | How produced (cloud, no tablet contact) |
|---|---|---|
| Agent 2 pack | m1, m2, p1, p2, g1, b1, l1, t1, t2 | `node tests/fixtures/compose/writePhysicalPack.ts <dir>` (Agent 2) |
| Agent 10 renderer fixtures | 02, 05, 07, 10-questions, 11, 15 | `node prototypes/agent10/tools/render-fixtures.mjs <agent2-checkout> <dir> renderer` |
| Agent 10 advanced fixtures | m06, m11, p08, p10, b05, b06 | `… renderer-advanced` |
| Agent 10 protection fixtures | v01-safe, v04-safe, v10-safe (safe variants only; unsafe controls never leave the cloud) | `… renderer-protection` |
| Templates (optional) | T01, T04, T06 as PDF, **only if** Agent 2 or Agent 11 produces them; SVGs are not loaded | — |

At most 27 documents in total (9 + 6 + 6 + 3 + up to 3 templates). They go in one folder named `AI Bridge test · UX` (or the flat-folder title pattern if folders are unverified).

## 2. Checks

Each check is a yes/no answer with a photo of any failure. "Default view" means fit-to-width, no zoom, normal reading distance.

| Id | Area | Document(s) | Check | Pass if |
|---|---|---|---|---|
| R-01…R-12 | (UX10.1) | as listed in ACCESSIBILITY-STANDARDS.md | unchanged | unchanged |
| R-13 | Text size | t1, 02 | Body 10.5 pt, labels 8.5 pt, footer 7 pt (Agent 2 F-R7) | Body and labels readable without zoom; **record** whether 7 pt footer is readable (decides P-MIN-8PT priority) |
| R-14 | Contrast / grayscale | g1, p10 | Grey 0.4 footer and 0.6 lines on e-paper | Footer and gridlines visible; no dithering noise |
| R-15 | Symbols | p1, m11 | Δ, α, θ, λ, Ω, °, ≈, ≤, →, ∫, √ | Every glyph correct; record any "?" or box. ✓ / ✗ are **not** used (F-R1) |
| R-16 | Fractions | m1, m06, m11 | Stacked, nested and in-line fractions | Numerator and denominator distinguishable; fraction bar visible at default zoom |
| R-17 | Superscripts and subscripts | p1, 05, p08 | x², 10⁻³, F_N, R₁, m/s² | Readable at default zoom; subscripts not mistaken for full-size characters |
| R-18 | Diagram labels | p2, p10 (8 forces), p08, b05 | Force labels, circuit values, Punnett cells | Every label readable and unambiguous about which arrow or element it belongs to |
| R-19 | Graphs | g1, m06, 05 | Curves, dash styles, marks, axis labels | Each series distinguishable without colour; marks readable near curves (g1 observation) |
| R-20 | Template ink | T01, T04, T06 (if produced) | 0.9 grid and 0.6 dots; writing over them | Grid visible but quieter than handwriting; the owner can write without the grid dominating. Recognition impact is recorded, not judged (Agent 8) |
| R-21 | Dense diagrams | p10, b04 | 8-force free-body; 8-stage process | No overlapping labels; arrows countable |
| R-22 | Tables | b01, p07, 11 | Header shading, row lines, numeric columns | Header distinct; rows followable across the width |
| R-23 | Overflow, multi-page navigation and discoverability | l1, m11, 07, 11 | Page turn, "Page i of n", running header; finding the new document in the list | The owner can tell how many pages there are, and finds the response document within 10 s of it arriving |
| R-24 | Toolbar overlap and title truncation | 11, 15 + any long title | Toolbar open on both sides; list view and document header | No content under the toolbar at 34–36 pt margins; title type token (AI · Subject · Type) visible (UX10.1 R-11) |

Record also: the tablet software version, the light conditions, and whether the documents were opened in portrait.

## 3. Results template (fill in on the device; this repository holds none)

```
Session date: ____  Authorized by: owner (yes/no)  Performed by: Agent 1 / owner
Software version: ____
Id   | Pass/Fail | Note / photo reference
R-13 |           |
...
```

## 4. Concise handoff to Agent 1 (through ChatGPT and the user; Agent 10 does not direct Agent 1)

> When the owner authorizes a physical rendering session, Agent 10's UX checks can run alongside Agent 2's pack. They add up to 18 synthetic PDFs, all produced in the cloud by `render-fixtures.mjs`. Each check is yes/no with a photo of any failure (§2). They need no new capability, only the same upload or import route used for Agent 2's pack, and read-only viewing on the tablet. Do not write into notebooks. Do not load the `-unsafe` protection fixtures. Agent 10's top questions:
> 1. Is the 7 pt footer readable (R-13)?
> 2. Do all symbols render, with no "?" (R-15)?
> 3. Are the 8-force labels clear (R-21)?
> 4. Does the 0.9 grid ink suit handwriting (R-20)?
> 5. Can the owner find the new response document quickly (R-23)?

## 5. What the cloud already checked (not a substitute)
- Every document renders at its expected page count with Agent 2's renderer (69 fixtures, 3 sets).
- Rasters at 60–80 dpi were inspected for the documents in §1. This shows layout, not e-paper behaviour.
- Static SVG prototypes are checked by `validate.mjs`; SVGs are **not** device documents.
