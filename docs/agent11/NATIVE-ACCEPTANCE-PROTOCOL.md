# Native format acceptance protocol (for the controlled retrieval, E3e)

**Use:** run once, with the owner's approval, by Agent 1, who owns retrieval.
**Content:** synthetic only. Write no private content; the notebook holds only bars and one typed word.
**Checks:** `prototypes/agent11/nativeAcceptance.ts` (A1–A16), driven by `tests/research/agent11/nativeAcceptance.test.ts`.
On a simulated export all 16 checks pass, and each planted fault fails exactly its check.

## 1. Notebook to create on the tablet

Create a new notebook and use the fineliner.

| Page | Template | Write |
|---|---|---|
| 1 | Blank | 5 vertical bars, **left to right**, each drawn **top to bottom**, in the upper half. Then **one horizontal bar drawn right to left** below them |
| 2 | Lined | 3 vertical bars, left to right. Then **erase the middle bar completely** with the eraser |
| 3 | Blank | **Type one word** with the keyboard (typed text). Then draw one vertical bar |
| 4 | Blank | Nothing |

**Optional template document (A14):** import a bridge-generated `math-working` template PDF and record its SHA-256
before import. On page 1, draw one stroke from the **top-left to the bottom-right corner** of the first write box.

## 2. Retrieval (Agent 1)

1. Export the notebook as `.rmdoc` **twice**, with no change in between. Save the files as `export1.rmdoc` and
   `export2.rmdoc`.
2. Export the notebook once as PDF. Run E3a on page 1 and save its unit boxes as `page1-units.json`, in the form
   `[{ "bbox": [x0, y0, x1, y1] }, …]` in points.
3. Write the document's UUID (from the device listing) to `document-id.txt`.
4. Optional (A14): save `template.rmdoc`, `template-id.txt` and `template.sha256`.
5. Keep everything in one private folder and never commit it.

Then run:

```
A11_NATIVE_ACCEPTANCE_DIR=<folder> node --test tests/research/agent11/nativeAcceptance.test.ts
```

The report holds numbers, booleans and fixed codes only, so it can be shared.

## 3. What each check settles

| Check | Assumption it verifies or refutes |
|---|---|
| A1 | The strict reader accepts the real archive: the entry-name allowlist and the ZIP layout (flags, data descriptors) |
| A2 | Every page is `.rm` v6; v1/v2 point layout counted |
| A3 | `.content` uses `cPages` with `idx` ordering; field names as assumed |
| A4 | Page count; an empty page has no ink |
| A5 | Stroke counts: no hidden or split strokes |
| A6 | **Stored sequence order = writing order** |
| A7 | **Pen direction is kept** |
| A8 | Pressure is present and varies |
| A9 | Erased ink is absent; eraser strokes are not ink |
| A10 | The template is named in `.content`, and its ink is **not** among the strokes |
| A11 | Completeness: typed text marks a page incomplete; plain pages are complete |
| A12 | Document id, page ids and ink are stable across two exports (archive bytes may differ) |
| A13 | The native frame aligns with the PDF export (x + 702, k = page width / 1404) |
| A14 | A bridge template is identified by its PDF hash and page link; fit-width geometry holds |
| A15 | No ink outside the default frame |
| A16 | **How an empty page is stored** (no page file, or a page file with no ink). This is the evidence for reconsidering O-N1. Until then, a missing page file suspends ANSWER (the check verifies that), and a blank page file does not |

Any failure is reported to the owner as numbers only. The reader, the adapters or this document are then corrected, by
Agent 11 or the owning agent, before integration.

## 4. O-N1: why page 4 stays empty

Page 4 is left empty on purpose. The bridge currently treats a page that `.content` lists without its page file as
**missing** (content unknown): ANSWER is suspended and UNLOCK AI is refused for that document, while LOCK AI is
unaffected. This is the owner's conservative decision.
- A16 reports `emptyPageRepresentation` as either `no-page-file` or `blank-page-file`.
- Only that result, from this controlled retrieval, may justify reconsidering the rule, and the owner decides.
- If the result is `no-page-file`, the options for the owner include:
  - keeping the rule;
  - treating a missing file as blank only when other evidence agrees, for example the page's own metadata or the PDF
    export.

  Neither changes before that decision.
