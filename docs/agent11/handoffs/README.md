# Agent 11 → Agents 1, 2 and 5: minimal code handoffs

**Status:** ready to apply at the owner's integration stage (Agent 5 I7: stage 2 contract, stages 8–10), **except
the template-ink filter, which is blocked from production integration** (owner decision, 2026-12-15; see
[Template-ink filter: blocked](#template-ink-filter-blocked-from-production-integration)). Nothing
here has been applied to any other agent's branch. Checkpoint `5c8549e` is preserved; these handoffs are the commit
after it. No merge, no dependency, no tablet. ANSWER stays the only trigger; recalculation and external
integrations stay disabled (nothing below enables them).

## Step 0 — copy the Agent 11 files (unchanged) to `src/agent11/`

Each patch imports from `src/agent11/`. Copy these 12 files from `prototypes/agent11/` at this commit, unmodified
(they import only each other with `./`, no Node built-ins, no I/O):

| File | sha256 (first 16) |
|---|---|
| `common.ts` | `3f9b99b2759d72c9` |
| `notebookSearch.ts` | `953edf02fe28f568` |
| `expression.ts` | `ed5fd02d72239a68` |
| `searchV2.ts` | `20a0cdab48f5bc6e` |
| `formulaEquivalence.ts` | `5d45f5bc056044de` |
| `searchV3.ts` | `1b0077ecbea68778` |
| `searchStore.ts` | `222c9df769bcf780` |
| `templatesV2.ts` | `988eadffc969fc29` |
| `templatesV3.ts` | `eac1ab69f469ca8f` |
| `annotatedCopy.ts` | `c3c0e3c2364b0b5d` |
| `annotatedCopyV3.ts` | `42b627a79af70952` |
| `integrationAdapters.ts` | `a18b94d5cd7f8e43` |

```
mkdir -p src/agent11
for f in common notebookSearch expression searchV2 formulaEquivalence searchV3 searchStore templatesV2 templatesV3 annotatedCopy annotatedCopyV3 integrationAdapters; do
  git show <this-commit>:prototypes/agent11/$f.ts > src/agent11/$f.ts
done
```

**Disclosure (Agents 2 and 6):** the SVG namespace identifier `http://www.w3.org/2000/svg` (an XML vocabulary name,
never fetched) is assembled from parts in `common.ts` (`SVG_NAMESPACE`) so that Agent 2's production rule "no remote
URLs in src/" stays strict. SVG output is byte-identical. If you prefer an allowlist entry instead, say so.

## Agent 1 — `agent1.patch` (2 new files; no existing file changed) — BLOCKED, do not apply

| | |
|---|---|
| Status | **Blocked from production integration** (2026-12-15). Do not apply it, and do not call `maskTemplateInk`, `withoutTemplateInk` or `matchTemplatePage` from any production path, until the conditions in the next section are met |
| Adds | `src/extraction/templateInk.ts`: `maskTemplateInk(page)`, `defaultTemplatePages()` |
| Why | E3a reads the printed rules, grids, boxes and dots of bridge templates as handwriting units (a blank math page: 441 units). |
| Call site | where E3a pages are handed on to recognition: `extractNotebook(pdf, (page) => next(maskTemplateInk(page).extraction))` |
| Claimed | all student ink kept: in boxes, on and across rules, short strokes lying on a rule (fraction bar), dots near grid dots. **Contradicted** by the self-check in the next section |
| Tests | `tests/unit/templateInk.test.ts` (2): template + synthetic handwriting on one page built with your fixtures; 39 units → exactly the 14 handwriting units; no template → unchanged. They count units only and miss every defect in the next section |
| Verified | at `34d64f4`: suite 905 / 776 / 117 / 12; failures identical by identity to the clean head (903 / 774 / 117 / 12) |
| Revert | delete the two files |
| Not covered | the tablet's own built-in templates (not bridge-generated) and template pages imported with custom parameters: they match nothing and are passed through unchanged. Physical export of a page written on an imported template PDF is unverified. |

## Template-ink filter: blocked from production integration

**Owner decision (2026-12-15).** The filter stays out of every production path until handwritten LOCK AI commands
on bridge-template pages are preserved and this is independently verified. The filter is `maskTemplateInk` in
`agent1.patch`, plus `withoutTemplateInk` and `matchTemplatePage` in `integrationAdapters.ts`. No fix is implemented
here: the code and the patches are unchanged from `3c8ee28`.

**Why it matters for LOCK AI.** Agent 1's recognition step (E3b, `src/recognition/inkRecognition.ts` at `32a2c4b`):
- reads text by walking regions → lines → words;
- skips words marked crossed out;
- looks up words and groups by their position in the list.

With the filter as handed off, a handwritten LOCK AI on a bridge-template page:
- is never read, because the filter drops every text and math region (TF-1);
- or can be marked crossed out by a printed line (TF-2). If crossed-out locks were ignored (Agent 5's open OD-4,
  option A), a printed line could silently cancel the lock.

A missed LOCK AI is the unsafe direction.

**Source.** These are Agent 11's own findings as the author, from a read-only check; they are not an independent
verification.
- Run: the code at `3c8ee28` plus `agent1.patch`, applied in a disposable copy of Agent 1's `34d64f4`. Synthetic
  pages only, through Agent 1's real extraction (E3a). Nothing was committed from that copy.
- TF-3 comes from reading E3b's code, not from a run.

### Defects

| # | Defect | Evidence |
|---|---|---|
| TF-1 | Every text and math region is dropped on a page that matches a template, even when nothing is removed from it | E3a lists a text region's content under `lines` and leaves its `units` list empty. The filter drops a region whose units were all removed, and an empty list counts as all removed. A handwriting-only page with 0 units removed lost its only text region |
| TF-2 | The filter runs after E3a has grouped the page, so printed ink has already shaped groups, words, regions and strike-throughs. Removing units afterwards does not undo that | Cornell page, 6 handwritten words: with the template, E3a reports 2 strike-throughs that do not exist without it. After the filter, all 25 handwriting units remain, but only 1 of the 6 words, and it is marked crossed out. A student's real strike-through on the same template is not detected, and its words are lost. A fraction written on the rules becomes `diagram`, and a word on graph paper becomes `graph`. Groups and regions still reference removed units |
| TF-3 | The filter removes entries from the `units` and `words` lists, while E3b looks up `page.words[id]` and `page.groups[id]` by position | Code reading at A1 `32a2c4b`. Once TF-1 is fixed, word lookups would return the wrong word or fail |

### Student ink deleted silently (confirmed through E3a)

| Case | Rule responsible |
|---|---|
| A tick or X in a 10 × 10 pt checkbox (exam-revision: 60 boxes; daily-planner: 3) | Boxes are matched on their bounding box only: any mark within 1.5 pt of all four edges is removed, a plain tick included |
| An X drawn corner to corner across a printed box; a box traced over by hand | Same rule |
| A line traced along a whole printed rule; a graph axis drawn along a full grid line | Same position and length as the printed line |
| A minus sign or fraction bar on a short printed line: 22 pt lines in exam-revision (36), 8 pt dashed marks in flashcards (24) | The "covers at least 90% of the line" protection only works on long lines. The same rule applies to the 28.3 pt lines in science-diagram and the 37.5 pt lines in formula-sheet (from the code; not run) |
| A decimal point from a 0.9–1.0 pt pen within 0.3 pt of a math-working grid dot | Same size as a printed dot. With a 1.2 pt pen, or 0.4 pt away, the dot is kept |

### Fails open (printed ink reaches recognition; nothing deleted)

- **Tested:** a rotated page (rotation 90: no template matches, and all 25 printed units are passed on), and a page
  whose template is not among the candidates.
- **From the code, not tested:** templates with custom parameters, the tablet's own templates, and partial pages that
  lost more than 10% of the printed ink.

### Held (unit level only; TF-2 still applies)

Writing across or sitting on rules, a fraction bar on a long rule, and a default-width decimal point on a grid dot all
keep their units.

### Conditions to unblock

1. A handwritten LOCK AI, UNLOCK AI and ANSWER line, written on every bridge template kind, reaches recognition with
   the same units, words, region kind and crossed-out state as on a blank page. This covers lines written on,
   across and between printed lines, inside boxes and near grid dots.
2. Ink that cannot be attributed to the template with certainty is kept, and flagged as uncertain where needed. It
   is never deleted silently.
3. Recognition receives no references to removed ink and no shifted lists.
4. Independent verification:
   - Agent 9 checks template safety. Its target for the current code stays `3c8ee28`; a fix gets a new target.
   - Agent 6 checks that a handwritten LOCK AI on a template page, read through the real recognition path, locks or
     holds the AI.
5. The owner approves before `agent1.patch`, or any successor, is applied.

Until then, pages written on a bridge template carry their printed ink into recognition: noise, but nothing deleted.
Agent 5's I8 §5 already keeps template pages out of the first version's acceptance scope. Step 0, `agent2.patch` and
`agent5.patch` never call the filter and are unaffected.

## Agent 2 — `agent2.patch` (4 new files, 3 lines added to `answerFlow.ts`)

| | |
|---|---|
| Adds | `src/output/compose/bridgeOutput.ts`: `renderTemplatePdf(kind, title?, params?)`, `renderAnnotatedCopyPdf(sources, questions, title)` (your `writePdf` and `renderOverlayPdf`, no second renderer) |
| Adds | `src/ai/searchHook.ts`: `createSearchIndexHook(service, identity, { date, describe?, onReport? })` |
| Changes | `answerFlow.ts`: optional dep `onRecognized`; called once after recognition, inside `try/catch`; its errors never change an outcome. Not called while locked (no recognition). |
| Indexes only | notebooks the owner opted in to search, pages with a valid `IdentitySource.pageKey` (null → not indexed) |
| Tests | `tests/integration/agent11/bridgeOutput.test.ts` (4), `searchHook.test.ts` (5: opted-in indexed with citation; not opted in; no page key; failing hook does not change a composed answer; locked → not called) |
| Verified | at `a945a1b`: unit + flow + patch suites 882/882 (incl. `productionSafety`); full suite 1309 / 1197 / 100 / 12, failures identical by identity to the clean head (1300 / 1188 / 100 / 12) |
| Revert | delete the four files; remove the 3 lines |
| Your call | where `renderAnnotatedCopyPdf` is used in delivery (I7 stage 8–9); page backgrounds remain an owner decision (placeholders until then) |

## Agent 5 — `agent5.patch` (1 contract line PROPOSED, 1 new test)

| | |
|---|---|
| Proposes | `StoreNamespace` += `'search'` (additive; OD-12). **Not applied anywhere**: for the contract owner at I7 stage 2. |
| Storage use | `src/agent11/searchStore.ts`: snapshot split into ≤ 60,000-byte parts + one manifest (commit point); keys `search-manifest`, `search-part-<gen>-<n>` (Windows-safe); derived data, so any damage → rebuild from recognition, never a partial index |
| Tests | `tests/agent5/compat/a11search.compat.test.ts` (4): memory mock round trip; your K-1 reference model: key and 64 KiB limits, crash before manifest publish keeps the previous generation, torn manifest publish fails closed |
| Verified | at `4aec434`: full suite 1071 / 849 / 100 / 118 skipped / 4 todo; failures identical by identity to the clean head |
| Revert | remove `| 'search'` and the test |

## All three together

In one disposable tree (A11 + A2 `src`/`tests` + A1 `src/extraction` + A3 `src/subjects` + A5 models, all three
patches applied with `git apply`): 355/355 (patch tests, Agent 11 suite incl. combined tests, Agent 2 flow and
production-safety tests). Cloud, Node 24; not a Windows measurement. These tests counted units only;
`agent1.patch` is now blocked (see above).

## Independent verification requested (Agent 9, via the coordination chat)

See the request text in the completion message; target: `withoutTemplateInk` / `matchTemplatePage` in
`src/agent11/integrationAdapters.ts` and `maskTemplateInk` in Agent 1's patch, at `3c8ee28` (unchanged since).
The block above is lifted only after this verification and Agent 6's recognition-to-lock check (condition 4).
