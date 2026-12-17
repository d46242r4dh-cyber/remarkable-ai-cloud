# Renderer defect remediation specifications (UX10.3 · section B)

Status: specifications and measurable acceptance tests **for Agent 2**, submitted through ChatGPT and the user. Agent 10 does
not modify the renderer. Fixtures: `tests/fixtures/agent10/renderer-remediation/` (8 pairs). Builder:
`prototypes/agent10/tools/build-remediation-fixtures.mjs`. Measurement: `prototypes/agent10/tools/check-remediation.mjs
<agent2-checkout> <out-dir>` (renders with Agent 2's own renderer in a scratch checkout; uses the system `pdftotext` and
`pdftoppm` already present; no new dependency).

## 1. How to read the pairs
- `-before`: the input that shows the defect. Expected **FAIL** until Agent 2 fixes it. An unexpected PASS means the defect is fixed.
- `-after`, kind **text-alternative**: readable input that avoids the defect with today's renderer. Expected **PASS now**. This is what
  Agent 10's wording system and the composer should use until the fix lands.
- `-after`, kind **spec-only**: no input-side workaround exists; same input, expected FAIL until fixed.

## 2. Results at Agent 2 `a945a1b` (newest head, 15 Dec 2026)

| Pr. | Finding | Requirement (summary) | Measured check | Before | After |
|---|---|---|---|---|---|
| P1 | **F-R1** verification glyphs | ✓/✗ never print as "?"; vector glyph **with** words, or words only | "?" count in extracted text ≤ "?" in source | FAIL: 2 "?" | PASS (words "Check passed / Check failed") |
| P1 | **R9-G02** subscripts in prose | Subscripts render lowered, or as a readable alternative; never "?" | same | FAIL: 3 "?" (F₁, F₂, v₀) | PASS (symbols in a maths block; prose says "F1", "v0") |
| P1 | **F-R2** orphaned heading | Heading, evidence label and first following block start on one page | page of heading = page of "Figure 1" | FAIL: page 1 vs 2 | spec-only (FAIL) |
| P1 | **F-R7** furniture < 8 pt | Every readable run ≥ 8 pt (header, footer, notes, notation notices) | min `Tf` size in content streams | FAIL: 7 pt footer | spec-only (FAIL) |
| P2 | **F-R3** raw transcript notation | Maths transcript lines show x², √, −, never `^`, `sqrt(`, `*` | substrings absent | FAIL: all three present | PASS (Unicode text line) |
| P2 | **F-R5** title line = file title | Page 1 starts with a readable title; file pattern stays in the device title | first line ≠ `AI · … · p<n> · <date>` | FAIL | PASS (readable `title`) |
| P3 | **F-R4** repeated evidence label | ≤ 1 per page for a run of same-evidence sections; repeat after a page break | max occurrences per page | FAIL: 3 | PASS (label once per run) |
| P3 | **F-R6** prose minus spacing | Equal visible space each side of a minus (ink gaps differ ≤ 1 pt at 300 dpi between upright digits) | ink-gap measurement on a 300 dpi raster at the `pdftotext -bbox` positions | FAIL: 4.8 / 3.1 pt | PASS (typeset maths: 3.4 / 3.8 pt) |

16 / 16 results were as expected (0 unexpected). Nothing changed between `73e4584` and `a945a1b` for these findings (consistent with
Agent 2's own change list).

**Why P1:** Agent 3's new physics modules (`4b55ce1`) put ✓, ✗, v₁, v₂, Σ, μ and θ into verification detail strings. A "?" in place
of a check mark reads as doubt and inverts the meaning; F-R2 and F-R7 affect every multi-page and every document respectively.

## 3. Measurement notes (honest limits)
- F-R6 is invisible to plain text extraction (`pdftotext` and its word boxes report equal spacing). It was found by raster inspection
  and is measured by ink positions; italic and superscript neighbours bias the measurement by ~1 pt, so the fixture uses digits.
- F-R2 depends on page fill; the fixture reuses the advanced fixture m06, which triggers it today. A fix should also be checked on
  fixtures 05, 07 and b04.
- Glyph checks count "?" substitutions; they cannot see a wrong-but-valid glyph. Rasters remain the final judge, and device
  rendering is unverified (PHYSICAL-ACCEPTANCE-PACK-UX10.3).

## 4. Text alternatives where glyph support is uncertain (use now)
| Instead of | Write | Where |
|---|---|---|
| ✓ / ✗ | "Check passed:" / "Check failed:" | verification lines (WORDING-SYSTEM §1 rule 7) |
| F₁, v₀ in prose | maths block `F_1`, prose "F1 (force 1)", "v0 (starting speed)" | physics working |
| Σ, μ, θ in prose | maths block, or the word ("sum", "coefficient of friction μ" in maths) | detail strings |
| x^2 in transcript | x² (Unicode superscript two/three) or a maths block | "Your question (as read)" |
| repeated label | label once per run | composer |
| ●, ○, △ markers | the evidence words only | all tablet pages |

## 5. Acceptance procedure for Agent 2 (when a fix is ready)
1. Check out the fix in a scratch directory; run `check-remediation.mjs <checkout> <out>`.
2. Pass: every `-before` fixture of the fixed finding now PASSES; every `-after` text alternative still PASSES.
3. Re-run `render-fixtures.mjs` for the `renderer`, `renderer-advanced` and `renderer-protection` sets (69 fixtures) to confirm no regression.
4. Then the physical items in PHYSICAL-ACCEPTANCE-PACK-UX10.3 (no physical test is authorized by this document).

## 6. Re-run at Agent 2 `e4d0044` (P1f checkpoints 1–3, 15 Dec 2026)
Same procedure, Agent 2's newest head. **16 of 16 fixtures as expected, 0 unexpected:** every "before" fixture still fails,
so F-R1, R9-G02, F-R2, F-R3, F-R4, F-R5, F-R6 and F-R7 remain open; the "after" text alternatives still pass and rem03/rem08
remain specification-only. Identical measurements to `a945a1b` (rem07 worst ink-gap difference 1.68 pt before, 0.48 pt
after; smallest size 7 pt in the footer). The earlier sets also re-rendered at `e4d0044`: renderer 16/16, renderer-advanced
29/29, renderer-protection 52/52 as expected, no page-count changes, no errors.

### 6.1 New finding F-R8 (P1): command lines are neutralized only during composition
Agent 2 P1f adds `src/output/compose/commandSafety.ts` (S6-E07, E07b/c): a generated line or heading that reads as ANSWER,
LOCK AI or UNLOCK AI is rewritten ("Final answer", "the command word …"). It is applied in `composeResponse`, **not** in
`renderResponsePdf`, so blocks composed by any other producer (reference sheets, study materials, overlays) can still print a
standalone command line. Pair **rem09-command-line** measures it (`no-standalone-command-line`, layout text, letters-only upper
case): at `e4d0044` the before fixture prints "ANSWER" and "LOCK AI" as lines of their own (FAIL, expected); the text
alternative passes. Requirement: apply the same neutralization inside `renderResponsePdf`. With rem09 the set is 18 fixtures,
18 as expected. `validate.mjs --measured <remediation-report.json>` lists the measured open findings separately from the
validator's estimated typography warnings.

## 7. Re-run at Agent 2 `109d12a` (integration review, 15 Dec 2026)
Run in a scratch combined tree (A1 `8cc92cc`, A2 `109d12a`, A3 `bdbf998`, A4 `29175a8`, A5 `4a39405`, A9 `cc382e7`).
**F-R8 is fixed**: `rem09-command-line-before` now passes. The renderer checks what it drew (`renderChecked` in
`pdf/render.ts`), rebinds command words and otherwise withholds the block with a notice. F-R1, R9-G02 and F-R2…F-R7 are
still open, with unchanged measurements (rem07 worst ink-gap difference 1.68 pt before, 0.48 pt after; smallest text 7 pt).
The same defects seen through the real answer pipeline are in [RESPONSE-INTEGRATION.md](RESPONSE-INTEGRATION.md) §3.

## 8. Title and running header (F-R8 part 2, queue item #18), Agent 2 `60b7d9c` (16 Dec 2026)
Codex 2's audit §3 found that the render-boundary check from §7 covers body blocks only. The title is drawn on page 1 and
repeated as the running header on later pages (`renderResponsePdf` in `pdf/render.ts`) without that check. New pair
**rem10-command-title** measures it: a response titled "UNLOCK AI" with enough body for three pages.
`no-standalone-command-line` covers every layout line, and the new check `min-pages` (at least 2) confirms the header is
exercised. At A2 `60b7d9c` (read-only checkout, no tree), the before fixture prints "UNLOCK AI" as a line of its own three
times: the page-1 title and the headers on pages 2 and 3 (FAIL, expected). The text alternative ("Turning the AI back on")
passes. Requirement: apply the same command-line check to the title, once, so that the title and header agree. The set is
now 20 fixtures, with 1 unexpected result: `rem09-command-line-before` passes, because F-R8 part 1 is fixed (§7). The other
findings have the same measurements as in §7. This is A10's reviewer baseline for #18.
