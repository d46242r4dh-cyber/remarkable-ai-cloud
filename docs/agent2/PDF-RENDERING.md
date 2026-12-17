# Response PDF rendering (Agent 2, P1b → P1c)

**Delivery format: INTERIM.** Native inline answers (F15) remain the permanent goal.

**Tablet status: NOT VERIFIED.** All rendering checks below ran in the cloud container with poppler 24.02 (the `pdftoppm` splash rasterizer and the `pdftocairo` cairo rasterizer). Nothing here claims how the reMarkable's own renderer shows these PDFs. See "Physical verification required".

## What exists (dependency-free, `src/output/compose/pdf/`)

| Module | Role |
|---|---|
| `render.ts` | Page flow, blocks, fonts and the PDF writer |
| `mathLayout.ts` | 2-D typesetting of a LaTeX subset (P1c) |
| `mathText.ts` | Linear fallback (`(a+b)/2`, raised and lowered text) |
| `glyphs.ts` | Vector glyphs for symbols that viewers fail to draw (P1c) |
| `fonts.ts` | Standard-font metrics (Helvetica family, and Symbol AFM widths) |

- **Page and output:**
  - PDF 1.4 at the reMarkable 2 screen size (447.3 × 596.4 pt);
  - grayscale; uncompressed; deterministic bytes;
  - the output passes Agent 1's `validatePdfFormat` (tested).
- **Fonts:** only the 14 standard fonts, with nothing embedded.
- **Layout:**
  - title, running header, "Page i of n" and an interim footer;
  - headings are kept with the text that follows;
  - a 40-page cap with a visible truncation notice.
- **Safety:** no actions, links, scripts, forms or attachments. Every string is escaped, and content streams are pure ASCII.

## Mathematical typesetting (P1c)

`layoutMath(latex, size, maxWidth)` parses a bounded LaTeX subset (8 KB input, nesting depth 24) into boxes. Each box has a width, ascent, descent and drawing ops (text, rules, vector paths and glyphs). The ops are emitted as PDF operators, one text object per line. This is TeX-style box layout, but simplified.

**Typeset:**

- **Fractions:** `\frac`, `\dfrac`, `\tfrac`, nested; stacked on the maths axis. `\binom` is stacked without a rule.
- **Scripts:** powers, indices and both together, at 70% size, nested.
- **Roots:** `\sqrt` with a vector radical sized to its content; `\sqrt[n]` with an index.
- **Large operators:**
  - `\sum` and `\prod` enlarged, with limits stacked above and below;
  - `\int` and `\oint` drawn as tall vector signs, with limits to the right;
  - `\lim`, `\max`, `\min`, `\sup`, `\inf`, `\det` and `\gcd` with stacked limits.
- **Letters, symbols and operators:**
  - Greek letters (lower and upper case) and relations;
  - binary operators with TeX-like spacing;
  - functions (`\sin` …) set upright;
  - Latin letters set in italic.
- **Minus:** Helvetica's en dash, so spacing is exact and every viewer has the glyph.
- **Upright maths:** `\mathrm`, `\mathsf`, `\operatorname`, `\unit` and `\si` are parsed (so `\mathrm{m/s^2}` gets a real superscript) and set upright. `\text` and `\mbox` stay literal.
- **Accents:** `\vec` (arrow), `\hat`, `\bar`, `\tilde`, `\dot`, `\ddot`, `\overline`.
- **Delimiters:** `\left` … `\right` stretched to their content as vector paths: `( ) [ ] | ‖ \{ \}`.
- **Environments:**
  - `cases`;
  - matrices (`matrix`, `pmatrix`, `bmatrix`, `Bmatrix`, `vmatrix`, `Vmatrix`, `array`) up to 64 cells;
  - `\boxed`.
- **Colour:** `\color` and `\textcolor` are accepted, but the colour is ignored, because the output is monochrome.
- **Step-by-step working:**
  - `aligned`, `align`, `split`, `gather` and top-level `\\` with `&` align every row at its first `&`, so the `=` signs line up.
  - If the aligned block is too wide, it is scaled down uniformly (to no less than 60%). Below that, each row is broken separately.

**Long expressions and page boundaries:**

- **Line breaking:** lines are broken greedily, preferring a break before a relation (`=`, `≤` …) and then before a binary operator. Continuation lines are indented.
- **Unbreakable parts:** a part that is still too wide is scaled down, to no less than 60%. Below that, the whole expression falls back to the linear renderer, so nothing becomes unreadably small or clipped.
- **Tall lines:** a line is never taller than `MAX_LINE_HEIGHT` (380 pt), or it is scaled or falls back.
- **Page breaks:** each line is placed whole on one page; a line is never split across a page break.
- **Tests:** every op of every line lies inside the line's box, and every text position lies inside the page.

**Unsupported notation is never dropped.** An unknown command is shown by name, followed by its typeset arguments. An unknown environment, or a matrix over 64 cells, is shown as written in brackets. An italic note under the expression lists what was not typeset. The capability list is available from `mathSupport()`.

Known unsupported: `tabular`, `\overbrace`, `\underbrace`, `\stackrel`, `\overset`, `\underset`, `\xrightarrow`, `\cancel`, `\substack`, TikZ, images.

## The missing Δ (resolved by a vector glyph)

**Finding:**

- Every Symbol-font glyph the renderer uses was rendered with both poppler rasterizers.
- Only **Δ (Symbol code 0x44)** came out blank; α…ω, the other capitals, ∫, ∑, √, ≤, ≥, ≠, ±, × and → all showed.
- The cause: poppler substitutes OpenSymbol for the non-embedded Symbol font, and this substitute lacks the glyph at that code. The PDF content itself was correct.
- The tablet's renderer was not tested. It may or may not have the same gap.

**Fix:**

- Δ is drawn as a closed vector triangle: Symbol proportions, a 0.075 em stroke, inset so the ink stays inside the glyph box.
- This applies both in prose (`Layout.text` splits the run at a vector glyph) and in maths.
- No font-dependent `(D)` is emitted for it (tested).
- The drawing is wrapped in `/Span << /ActualText <FEFF0394> >> BDC … EMC`, so viewers that honour ActualText extract "Δ".

**Extraction (P1d investigation):**

- Reproduced: with the vector triangle alone, poppler's `pdftotext` omitted Δ from both "Δv = aΔt" and "Δx". Poppler ignores ActualText on a span that contains only path operators.
- Fix: inside the same ActualText span, after the stroke, the glyph now carries an invisible text copy: `BT 3 Tr /F5 … Tf x y Td … Tz (D) Tj ET`. Render mode 3 is neither filled nor stroked, so nothing extra is painted; the horizontal scale matches the triangle's advance, so selection boxes line up.
- Verified with poppler (synthetic page): `pdftotext` now gives "Δv = aΔt" and "Plain Δ in text: Δx", and the splash raster shows no visible change.
- Tests: `mathLayout.test.ts` asserts that the text copy uses mode 3, sits after the stroke, and stays inside q/Q and the ActualText span; no visible Symbol `(D)` is emitted.
- **Not claimed:** universal copy-and-paste. A viewer may honour ActualText (giving "Δ"), use the hidden text with its own Symbol mapping (also "Δ"), or do neither. The tablet's viewer and other readers were not tested.

**Verified:** Δ is visible in both prose and maths with splash and cairo.

`VECTOR_SYMBOL_CODES` in `fonts.ts` lists the codes drawn this way. If the tablet check finds another blank glyph, add its shape to `glyphs.ts`.

## Graphs

Line charts with up to 4 series, distinguished by dash pattern (for e-ink). Structured graphs (axes with labels, units and ticks) and scientific figures are rendered by the figure module described in `SCIENTIFIC-VISUALIZATION.md`.

## Limitations

- **Fonts:** standard fonts are not embedded, so glyph shapes depend on the viewer's substitutes. Widths come from AFM metrics, so layout does not shift, but the appearance can differ.
- **Typesetting quality:** TeX-like, but not TeX. There are no italic corrections, kerning or display/text style distinction (all display style), and spacing around big operators is approximate.
- **Matrices:** column alignment specs (`{lcr}`) are ignored; cells are centred.
- **Text extraction:** each character is positioned individually; reading order is correct, but word spacing in extracted text is approximate.

## Physical verification required (Agent 1 / owner)

1. Render `tests/unit/compose/mathLayout.test.ts`-style sample output on the tablet. Check the following:
   - Δ (vector) and the other Symbol glyphs (α, β, π, √, ≤, ∑, Ω, °);
   - stacked fractions, radicals, matrices and integrals for overlap;
   - the en-dash minus.
2. Check readability at the tablet's resolution and contrast, especially 70% scripts and 60%-scaled lines.
3. Check that a multi-page maths response pages correctly in the tablet's viewer.

## Proposal for approval (not installed)

Embedding one open font (DejaVu Sans or STIX Two, both OFL) would remove the dependency on viewer substitutes. This could be done with **`pdf-lib`** (MIT, pure JavaScript) or with a hand-written TrueType subsetter. Typeset quality would improve further with **`mathjax-full`** (Apache-2.0) outputting SVG paths.

**Recommendation:** decide after the tablet check above. If the tablet shows all standard-font glyphs, the current dependency-free renderer is adequate.
