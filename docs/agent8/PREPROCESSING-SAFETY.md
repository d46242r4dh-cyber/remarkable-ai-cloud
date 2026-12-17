# Secure preprocessing research (Agent 8, R8.2 Part I)

**Status:** research with a tested reference (`benchmarks/agent8/strokes/preprocess.ts`, `benchmarks/agent8/test/preprocess.test.ts`).
- It is **not** production recognition code and does not propose shipping these heuristics.
- All evaluation uses synthetic stroke and raster fixtures.

## 1. Rules

| # | Rule | How it is tested |
|---|---|---|
| S1 | **Never remove or modify marks in a way that changes their meaning.** Template removal touches only known template positions whose value is no darker than the template; ink over the template is kept | Template-aware removal removes ruled-line pixels and **zero ink pixels** (`rf-template-lined`) |
| S2 | **Strike-through stays available for command eligibility.** Strike, scribble and cross-out are classified before any cleanup. The evidence is computed on the original as well as on the processed image | Stroke-level classifier (strike, scribble and cross are deletions; underline, double underline and box are not; a line low in the letters is **uncertain**). Raster strike evidence survives template-aware removal on `rf-struck-command` |
| S3 | **Immutable original plus provenance.** Every step works on a copy and records its operation, its parameters and an output fingerprint (FNV-1a 64). The original's fingerprint heads the chain | The original's fingerprint is unchanged after a pipeline; steps are recorded in order |
| S4 | **Preprocessing never makes an ineligible command eligible.** Eligibility is `eligible(original) AND eligible(processed) AND no step rotated the region by more than ±10°` | Swept over 6 pipelines × every ineligible fixture. A deskewed 90° command stays ineligible even if the original rotation estimate is lost, because the provenance records the turn |
| S5 | **Evaluate on adversarial fixtures.** | `rf-struck-command`, `rf-rotated-90`, `rf-erased-partial`, the template fixtures, and the stroke decorations of the R8.1 command fixtures |

## 2. Findings

1. **Naive line removal violates S2 and S4.** A common cleanup, "delete long horizontal runs" (ruled lines), also deletes the strike-through on `rf-struck-command`. Processed-only evidence then reports "not struck", so a struck ANSWER would look eligible. The AND rule in S4 blocks it. **Any line or template removal must be template-aware, and eligibility must never be computed on processed pixels alone.**
2. **Deskew is a silent eligibility change.** Rotating a 90° margin command upright makes it look like a normal command. Rotation applied by preprocessing must be carried in provenance and must count against eligibility.
3. **Contrast stretching amplifies eraser residue.** On `rf-erased-partial` (LOCK AI with the I erased), stretching darkens the residue dots, which a reader could take for an I. This is a **content** risk that geometry cannot detect.
   - If the export carries eraser or deletion information (vector exports), it must win over pixels.
   - Otherwise stage R4 must measure readers on erased fixtures before and after any contrast step.
   - Stretching is fine for low-contrast pages (`rf-low-contrast`), so the decision is per step, not a ban.
4. **Underline versus strike is geometric, and the border is uncertain.** A line through the lower tenth of the letters is neither clearly an underline nor clearly a strike. It is classified **uncertain**, which makes a command ineligible (fail closed). Rotated or slanted writing moves this border; stage R4 must test it.
5. **Region extraction and cropping must keep margins.** A crop that cuts the strike's overhang or a box outline loses the evidence. Crops should extend at least one cap height beyond the text box (region fixtures `rf-cropped`, and the merge and split scenarios in `regions.ts`).
6. **Stroke grouping:** a strike drawn later than the word, in a separate stroke, belongs to the word. Grouping by time alone would separate them, so grouping must be spatial as well as temporal (stroke-level classifier input: the word box plus nearby strokes).
7. **Noise removal:** a median or morphological filter can delete a thin strike drawn with light pressure. The same S4 rule applies. `rf-noise` (eligible) and `rf-width-thin` stay eligible under template-aware removal (tested: no needless loss).

## 3. Recommended order (proposal for Agent 2's helper, if it preprocesses at all)

1. Keep the original (vector strokes if exported; otherwise the raster) with its fingerprint.
2. Compute **deletion evidence** (strike, scribble, cross, eraser) and **rotation** on the original.
3. Run only template-aware, recorded steps (template removal, contrast) on a copy.
4. Recognize the copy.
5. Combine: command eligibility = original evidence AND processed evidence AND provenance rotation check. Any `uncertain` means ineligible.

None of these steps runs on device or in production as part of R8.2.
