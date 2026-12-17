# Cross-agent handoffs: UX10.3

These are recommendations only. They go **through ChatGPT and the user**. Agent 10 does not direct any agent, edit other
agents' files, change shared contracts or decide policy.

The UX10.1 and UX10.2 handoff files are unchanged. Items here replace UX10.2 items only where they say so. Every item names
its evidence and the Agent 10 document that holds the detail.

Reviewed heads: main `ed69d20`, A1 `34d64f4`, A2 `e4d0044`, A3 `33a1f32`, A4 `959f9b6`, A5 `0c242fb`, A6 `820ed35`,
A7 `799f5c1`, A8 `28bd840`, A9 `cda66b4`, A11 `5c8549e` ([UX10.3-BRANCH-REVIEW.md](UX10.3-BRANCH-REVIEW.md) §4).

Priority: **P1** blocks a safe or truthful experience. **P2** blocks a good experience. **P3** is an improvement.

## H-U1 · Agent 1 (device and transport)

| # | Pri | Recommendation | Evidence / detail |
|---|---|---|---|
| H-U1-1 | P1 | When the owner authorizes physical sessions, use the consolidated pack: sessions A, B and C, checks R-01…R-36, each recorded as PASS, FAIL or INCONCLUSIVE. Never load `-unsafe` protection fixtures or `-before` remediation fixtures onto a tablet. | [PHYSICAL-ACCEPTANCE-PACK-UX10.3.md](PHYSICAL-ACCEPTANCE-PACK-UX10.3.md) |
| H-U1-2 | P2 | Report the measured free memory as words and a number, so the Resources page can choose (OD-N2). | [RESOURCE-EXPERIENCE.md](RESOURCE-EXPERIENCE.md) |
| H-U1-3 | P2 | Annotated copies stay unauthorized. Any later export evidence should confirm the original is never overwritten. | [ANNOTATED-COPY-SPEC.md](ANNOTATED-COPY-SPEC.md) |

## H-U2 · Agent 2 (recognition, composition, renderer)

| # | Pri | Recommendation | Evidence / detail |
|---|---|---|---|
| H-U2-1 | P1 | **F-R8**: apply command-line neutralization (`defuseBlocks`) at the render boundary as well as in `composeResponse`. `renderResponsePdf` called directly still prints a standalone "LOCK AI" line. (OD-E2) | Pair `rem09-command-line`; [RENDERER-REMEDIATION-SPEC.md](RENDERER-REMEDIATION-SPEC.md) §6.1 |
| H-U2-2 | P2 | F-R1…F-R7 remain open at `e4d0044`: ✓/✗ glyphs, keep-with-next, orphan headings, transcript notation, repeated labels, title line, prose minus. Each has a before/after pair and an automatic check. | 18 fixtures in `tests/fixtures/agent10/renderer-remediation/`; `check-remediation.mjs` |
| H-U2-3 | P2 | F-R7: page furniture (header, footer) at ≥ 8 pt; currently 7 pt. | rem08 |
| H-U2-4 | P2 | Convert Agent 3's ✓, ✗ and subscript characters in detail strings before printing (OD-G2). Never print "Your work is correct" with ✓ (S6-F24, C-32). | [ACADEMIC-EXPERIENCE-UX10.3.md](ACADEMIC-EXPERIENCE-UX10.3.md) §2 |
| H-U2-5 | P2 | Activation-note wording (`pages-baselined-late`, `baseline-deferred`, `lock-age-unknown`, `historical-lock-ignored`) and `needs-owner` reasons. | [UX10.3-BRANCH-REVIEW.md](UX10.3-BRANCH-REVIEW.md) §5 |
| H-U2-6 | P3 | Device title `· ref <10 hex>`: keep it (security and delivery need it), but place it last and in ink 0.35. | [DOCUMENT-IDENTITY.md](DOCUMENT-IDENTITY.md) |

## H-U3 · Agent 3 (calculation engine)

| # | Pri | Recommendation | Evidence / detail |
|---|---|---|---|
| H-U3-1 | P1 | Until R9-M10, R9-M11 and R9-P01 close, the affected results must reach the page as "unverified", never as verified. | Agent 9 R9.3 matrix; [FEATURE-EXPERIENCE-MAP-UX10.3.md](FEATURE-EXPERIENCE-MAP-UX10.3.md) |
| H-U3-2 | P2 | `verified-checked` label: Agent 10's wording is "Checked by an independent calculation (numerical, to a stated tolerance)", never "exact", until Agent 5 accepts the label (OD-G1). | ACADEMIC-EXPERIENCE §1 |
| H-U3-3 | P2 | Return ✓/✗ and subscripts as data, not as characters in detail strings (pairs with H-U2-4). | — |
| H-U3-4 | P3 | Pulley figure kind: proposed figure E02 is available as a design reference. | `prototypes/agent10/advanced-subjects/E02-pulley.svg` |

## H-U4 · Agent 4 (tutoring and adaptive learning)

| # | Pri | Recommendation | Evidence / detail |
|---|---|---|---|
| H-U4-1 | P2 | Plain-word names for MasteryDimension, DimensionStatus and the 10 ProfileAction kinds. "Estimated mastery" is never a grade. No speed as a measure of ability. | [ADAPTIVE-LEARNING-UX.md](ADAPTIVE-LEARNING-UX.md) |
| H-U4-2 | P2 | Every pathway change needs skip, restore, reorder and undo, and shows its evidence. | ADAPTIVE-LEARNING-UX; G10, G11 |
| H-U4-3 | P2 | Add the protection channels V13–V26 (axis labels, diagram labels, captions, footnotes, titles, marking guides, equivalent units, number words, radicals, percentages, option letters, annotations) to the answer-guard tests. | `tests/fixtures/agent10/renderer-protection/`; [VISUAL-ANSWER-PROTECTION.md](VISUAL-ANSWER-PROTECTION.md) §7 |
| H-U4-4 | P2 | OD-9: decks with storage off: "Learning storage is off; this deck will not be kept." | UX10.3-BRANCH-REVIEW §5 |

## H-U5 · Agent 5 (integration and journal)

| # | Pri | Recommendation | Evidence / detail |
|---|---|---|---|
| H-U5-1 | P1 | An absent or unknown lock record is shown as **Locked**. A fresh install starts locked; setup step 8 ends with an explicit owner unlock (C-29). | [ONBOARDING-UX.md](ONBOARDING-UX.md); [ACTIVATION-SECURITY-UX.md](ACTIVATION-SECURITY-UX.md) |
| H-U5-2 | P2 | Wording for OD-1, OD-4, OD-8, OD-9 and OD-10, and user-facing names for journal states (OD-E3). | UX10.3-BRANCH-REVIEW §5 |
| H-U5-3 | P2 | Document-identity tokens use the 10-hex ref and add `templatePageId` (C-27). | DOCUMENT-IDENTITY |

## H-U6 · Agent 6 (security review)

| # | Pri | Recommendation | Evidence / detail |
|---|---|---|---|
| H-U6-1 | P1 | Restore wording, and whether reauthorization after restore is needed (OD-E1). Agent 10 found a discrepancy about OD-1: Agent 5 lists it as unapproved, and Agent 6 calls it approved. This is flagged for the owner. | ACTIVATION-SECURITY-UX §3.10; UX10.3-BRANCH-REVIEW §5 |
| H-U6-2 | P2 | Review the proposed deletion policy (memory deletion keeps materials; OD-M1) and the scope of "Delete everything" (OD-M2). No forensic erasure is claimed. | [MEMORY-AND-DELETION-UX10.3.md](MEMORY-AND-DELETION-UX10.3.md) |

## H-U7 · Agent 7 (resources and local models)

| # | Pri | Recommendation | Evidence / detail |
|---|---|---|---|
| H-U7-1 | P2 | Show stop-rule outcomes in words: 300 MB available, 30 s of stable observation, one heavy operation and one model at a time, no automatic retries. Calculations-only fallback stays a proposal (OD-N1). | [RESOURCE-EXPERIENCE.md](RESOURCE-EXPERIENCE.md); `companion/resources.html`, `model.html` |

## H-U8 · Agent 8 (recognition review)

| # | Pri | Recommendation | Evidence / detail |
|---|---|---|---|
| H-U8-1 | P1 | D-1: a crossed-out LOCK AI holds answering and shows Locked until the owner decides. | UX10.3-BRANCH-REVIEW §5; [RECOGNITION-REVIEW-UX.md](RECOGNITION-REVIEW-UX.md) |
| H-U8-2 | P2 | D-2 decimal separator: show both readings with their meaning. Confidence in words: clear, unclear, not read (OD-F2). | RECOGNITION-REVIEW §2; G04, G05 |
| H-U8-3 | P3 | Diagram clarifications: one question per uncertain element, with the layer named in words. | RECOGNITION-REVIEW §4 |

## H-U9 · Agent 9 (verification)

| # | Pri | Recommendation | Evidence / detail |
|---|---|---|---|
| H-U9-1 | P2 | The remediation pairs (18), protection pairs (52), renderer and advanced fixtures (45) and validator negative controls (20) are available as regression inputs. All are synthetic. | `tests/fixtures/agent10/`; `prototypes/agent10/validate.mjs --self-test` |
| H-U9-2 | P3 | Agent 10 reports estimated measurements (margin estimate M-6) separately from measured ones (`--measured`). Please keep that distinction when citing them. | [ACCESSIBILITY-REVIEW-UX10.3.md](ACCESSIBILITY-REVIEW-UX10.3.md) |

## H-U11 · Agent 11 (advanced features and templates)

| # | Pri | Recommendation | Evidence / detail |
|---|---|---|---|
| H-U11-1 | P2 | The "Not read" label and the annotated-copy adapter footer are at 7 pt; request ≥ 8 pt (C-30). | ANNOTATED-COPY-SPEC §2 |
| H-U11-2 | P2 | Template page ids in ink 0.35, never removed (security and delivery). | DOCUMENT-IDENTITY |
| H-U11-3 | P2 | Agent 11 lists E2 export as "not authorised" for F01, while Agents 6 and 9 record it as performed once on one synthetic page; please align. Agent 10 maps Agent 11's classes to its own five (C-31); no feature is at WV, PV or PR. | [ADVANCED-FEATURES-UX10.3.md](ADVANCED-FEATURES-UX10.3.md) §5 |
| H-U11-4 | P3 | Template review of the 12 v3 kinds: T02 is already "Physics problems"; validator M-8 applies the reserved-word list. Owner notice for uncertain-after-revocation: yes (ADVANCED-FEATURES §3). | ADVANCED-FEATURES-UX10.3 |

## Integration review update (A2 `109d12a`, 15 Dec 2026)
The items above are kept unchanged. Status changes and new items from [RESPONSE-INTEGRATION.md](RESPONSE-INTEGRATION.md):
- **H-U2-1 (F-R8): fixed** at A2 `109d12a` (render-boundary check); verified with pair `rem09`.
- **H-U2-2…H-U2-4 (F-R1…F-R7, OD-G2): still open**; seen in the real pipeline as INT-04 and INT-10.
- **New P1 for Agent 2**:
  - INT-01: model "Answer" headings print as `the command word “ANSWER”`.
  - INT-02 (= Agent 5 I8-F2): clarifications are labelled as AI-generated, although no model ran.
  - INT-03 (with Agent 3): engine "verified" labels appear on concepts, assumptions and boilerplate.
- **New P2**:
  - INT-05: subject classification of genetics (A2).
  - INT-06: empty practice paper, R9-E01 (A2, A4).
  - INT-07: ambiguous root and sign notation (A3).
  - INT-08: no figure in physics answers, R9-G01.
  - INT-09: alternative readings cannot reach a clarification (A2; any contract change needs the owner and A5).
- The physical acceptance pack is unchanged and still not authorized.

## Production interface update (A2 `a7070af`, A3 `c6ecef8`, 15 Dec 2026)
The items above are kept unchanged. Full list: [PRODUCTION-INTERFACE-REQUIREMENTS.md](PRODUCTION-INTERFACE-REQUIREMENTS.md).
- **Agent 2:**
  - PI-1: print through the display-only adapter via the existing `render` option, or fix each rule at the source.
  - PI-3 and PI-4: D4/D5 inputs for the PC (W3).
  - PI-5: use `selectClarification` with the alternative-reading wording.
  - PI-7: pass `GuardResult` to the PC.
  - INT-17…INT-21: step indent, two answers in one biology response, footer ink, ink levels, "AI response" title on documents with no model.
  - INT-01 revised: keep the model heading "Answer", not "Final answer".
- **Agent 3:**
  - INT-07 and INT-13 are fixed at `c1ed6ee` and verified on printed pages.
  - INT-03 still needs the contract value proposed to Agent 5.
- **Agent 1:** the D4 PC command (confirm once and decline). The wording is in [INTERFACE-STATES.md](INTERFACE-STATES.md) §3.
- **Agent 5:** place or reject the D4/D5 requirement inputs (they are not contract fields). Decide on INT-03 and INT-09.
- **Agent 8:** `StopReason` wording is in `state-wording.json` v2 and checked against `155cff1`.
- **Agent 9:** scenario L18, `check-state-wording.mjs` and `readability-226.mjs` can become regression checks.
