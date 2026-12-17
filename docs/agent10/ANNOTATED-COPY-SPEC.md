# Annotated copy: visual specification (UX10.3 · section P)

Status: **proposed visual specification only.** Background import of the original page is **not authorized** for
implementation or physical testing; nothing here asks for it. Agent 11's annotated copies v3 (`25e4a2c`, synthetic, 11 tests)
provide the layout model (keep-out regions, continuation pages, `BackgroundImportRequest` proposal, fallback
`response-pages`). Agent 2's experimental `overlay.ts` has the primitives (grey 0.35 dashed frames) without background import.
Prototypes (synthetic original drawn as simulated handwriting): `prototypes/agent10/tablet/H01-annotated-maths.svg`,
`H02-annotated-crowded-p1.svg`, `H02-annotated-crowded-p2.svg`, `H03-annotated-physics-biology.svg`.

## 1. Non-negotiable rules
1. An annotated copy is a **new, separate document**. The original page is never overwritten, modified, recoloured, covered
   or redrawn. The original notebook stays where it is.
2. Every generated mark is distinguishable from the user's writing **without colour**: grey ink 0.35 + dashed [6 2] +
   the word "GENERATED". The user's ink is reproduced in black exactly as exported.
3. Generated marks never sit on top of ink: Agent 11 keep-out (6 pt around ink; 12 pt more around diagrams and unread regions).
4. A copy is never a source of input: copies live in `AI Annotated/`, which is never allow-listed, and the reproduced page must
   not be readable as handwriting (request to Agents 2 and 8: the background is not ink; `textLayer` stays `present-not-ink`).
   Command lines reproduced from the original therefore cannot trigger anything.
5. Protection rules apply to annotations exactly as to responses (VISUAL-ANSWER-PROTECTION §7, V26).
6. Without an authorized background import, the fallback is ordinary response pages (`response-pages`), never a fake
   redrawing of the user's handwriting.

## 2. Page anatomy (447.3 × 596.4 pt)
| Element | Specification |
|---|---|
| Identity band | y 18–36, full content width, fill ink 0.90; "ANNOTATED COPY · ORIGINAL PAGE UNCHANGED" 8.5 pt bold, "Page i of n" right |
| Meta line | 8.5 pt ink 0.35: "Copy of page 3 · made 15 Dec 2026, 14:32 · grey dashed marks are generated; black is your writing" |
| Reproduced page | uniform scale into the content area (aspect preserved, letterboxed); 0.5 pt ink 0.60 frame; "copy of your page" 8 pt italic inside the lower right corner |
| Generated note | dashed [6 2] 1.0 pt frame ink 0.35; tag "GENERATED" (or "GENERATED · RESULT", "GENERATED · [n] LINE k") 8 pt bold; text 9–10.5 pt ink 0.35 |
| Leader line | 0.5 pt ink 0.35 from the note frame to a 1.4 pt dot next to (not on) the ink it refers to |
| Region mark | dashed [6 2] frame around a line or step of the original, 3 pt outside its ink |
| Suggested drawing | dashed [6 2] ink 0.35 with its own label "Suggested: …"; never completes or alters the user's drawing |
| Unread region | black dashed [3 2] frame + "Not read: this part could not be read and was not used." **8.5 pt** (Agent 11 uses "Generated: not read" at 7 pt; request: ≥ 8 pt and this wording) |
| Footer | "Annotated copy <copyId>/o<n> · generated · your notebook is unchanged · Page i of n" (8 pt ink 0.35) |

## 3. Annotation types
| Type | How it looks | Example (prototypes) |
|---|---|---|
| Maths correction | region mark on the step + margin note naming the first problem; result in a separate "GENERATED · RESULT" frame with its evidence words | H01 |
| Margin explanation | note in free space beside the line, leader to it | H01 |
| Physics annotation | suggested missing force drawn dashed grey with a label; given values never redrawn | H03 |
| Biology annotation | label suggestion with the source class (curated reference) | H03 |
| Uncertainty marker | black [3 2] frame + "Not read" sentence; content not used | H03 |
| Check result per line | words "check passed / problem / not checked" in notes, never ✓/✗ (F-R1) | H02 p2 |

## 4. Crowded pages, overflow, multi-page
- If no free area ≥ 120 × 40 pt exists beside the referenced ink, place a **marker** "[n]" (dashed frame 22 × 14 pt, 8.5 pt
  bold) in the nearest gap and move the note to a continuation page "Notes for the copy of page 5 (continued)" (H02).
- Notes never shrink below 9 pt to fit; overflow always goes to continuation pages (Agent 11 `kind: 'continuation'`).
- Each source page gets its own copy page; continuation pages follow the page they belong to; numbering "Page i of n" covers
  the whole copy.
- A single note too long for a page is split at sentence boundaries with "(continued)".

## 5. Naming and identity
Title `Annotated copy · p3 · 2026-12-15 1432 · ref <10 hex>` (DOCUMENT-IDENTITY §3); folder `AI Annotated/`.

## 6. Physical checks needed later (not authorized now)
Legibility of ink 0.35 dashed frames against reproduced handwriting; whether the reproduced page stays sharp; band contrast.
These are listed in PHYSICAL-ACCEPTANCE-PACK-UX10.3 as blocked until background import is authorized.
