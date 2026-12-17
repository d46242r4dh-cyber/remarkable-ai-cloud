# Annotated page copies v3 and the proposed background-page import interface (F11.3 Part H)

**EXPERIMENTAL planning prototype, synthetic only.** `prototypes/agent11/annotatedCopyV3.ts` wraps the preserved F11.2
`layoutAnnotatedCopy`.

**No physical export, no upload, no rendering, no file writes.** An annotated copy is a **new, bridge-generated
document** (`origin: 'bridge-generated'`, `nativeEditable: false`, `originalModified: false`, form `annotated-v1`). It
is never native editable notebook content, and the original page is never modified. Agent 5 I6 :21–22 records the same
rule.

## 1. Page situations covered (tests in `tests/research/agent11/annotatedCopyV3.test.ts`, 11 tests)

| Situation | Handling |
|---|---|
| crowded handwritten page | response overflows into shared continuation pages (`kind: 'continuation'`) |
| multi-column notes | `column` regions: the response stays in the question's column, and other columns are reserved |
| long mathematical derivations | many short equation items, flowed in order; a single equation wider than the page is refused (Agent 2 must break it, v2 rule) |
| physics / biology diagrams, graphs, tables | typed regions with **extra keep-out** (6 pt beyond v2's 6 pt ink padding); never covered (tested against padded boxes) |
| multiple questions | laid out in order; each question's placements become occupied space for the next. Tested non-overlapping; distinct request ids |
| corrections (struck ink) | occupied like any ink; never covered |
| continuation pages of the source (question on page N+1) | every source page in the plan is reproduced by reference; placements go on the question's page or on continuation pages |
| uncertain handwriting regions | 12 pt keep-out, a dashed generated outline and the label "Generated: not read". Listed in `unreadRegions`, so unread content is **never silently treated as read** (Agent 9 R9-X04) |
| existing imported PDF pages | `sourceKind: 'imported-pdf'`; the page geometry (size, rotation, crop) is transformed; imported content regions are keep-out |

## 2. Coordinates

- **`pageTransform(src, out)`** takes source units to output points, in order: crop (PDF CropBox) → clockwise rotation 0/90/180/270 → **uniform** scale to fit → centring (letterbox). The aspect ratio is always preserved and nothing is stretched.
- **`mapBox`** maps all four corners and **clips** to the visible area; a box entirely outside returns `null`. `invert` gives the inverse transform, for mapping output positions back to the source.
- **Units:** source units are whatever the exporter reports (`'pt' | 'px'`). Agent 11 does **not** assume device pixel dimensions. Physical export geometry is unverified until Agent 1's B2 run (refresh C-10).
- **Output:** the default is Agent 2's renderer page (447.3 × 596.4 pt). A4 and Paper Pro sizes are synthetic fixtures only.

## 3. Proposed background-page import interface for Agent 2 (`BackgroundImportRequest`)

```ts
interface BackgroundImportRequest {
  version: 'bg-import-0.1-proposal';
  source: { notebook; pageKey /* I6 HMAC */; pageIndex; revision; kind: 'native-strokes' | 'imported-pdf' };
  backgroundRef: string;          // digest(pageKey|revision): the renderer obtains the exported page itself
  geometry: { width; height; units: 'pt'|'px'; rotation: 0|90|180|270; crop? };
  output: { width; height };
  transform: Transform;           // source → output (crop, rotate, fit) — already computed
  clip: Box;                      // visible area in output space
  opacity: 1;                     // the background is reproduced faithfully; the overlay is what is marked "Generated"
  mustFailClosedIfRevisionDiffers: true;
}
```

**Design rules**
1. **Identity:** the request names the source by I6 `pageKey` and `revision`, never by notebook name. If the exported page's revision differs, the renderer refuses rather than composing an answer over a different page.
2. **The renderer fetches the background itself.** The request carries a reference, not page bytes, so no notebook content passes through Agent 11 code.
3. **The overlay is separate:** generated primitives, ink 0.35, dashed frames, "Generated" tags. The background is never altered.
4. **Clipping** prevents overlay or background from drawing outside the output page.

**Status:** Agent 2's renderer has **no** image, XObject or page-background support at `43cd500` (refresh C-6), so `rendererStatus: 'needs-background-support'`. Until that exists, the plan carries a **fallback**: response-only pages (`form: 'response-pages'`), with a citation of the source pages and questions. This is the F11.2 continuation style, and it needs no background.

**Questions for Agent 2:**
- Is a Form XObject from the exported page PDF acceptable within the 4 MB / 40-page limits?
- Should the background be rasterised?

**For Agent 1:** whether exported pages expose CropBox and Rotate (B2 evidence).

## 4. Identity

- `copyId = ac3-<fnv1a(source pageKeys+revisions, question ids+ledger keys)>`.
- Output page ids are `<copyId>/o<n>`, deterministic (tested).
- Per question, `requestId` follows Agent 5's pattern (`responseId(ledgerKey | form)`).
