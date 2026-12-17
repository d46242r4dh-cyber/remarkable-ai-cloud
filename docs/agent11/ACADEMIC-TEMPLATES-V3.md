# Academic templates v3 — identity and printed-command safety (F11.3 Part D)

**EXPERIMENTAL, synthetic only.** `prototypes/agent11/templatesV3.ts` wraps the F11.2 `buildTemplate2` (preserved with
its 14 example SVGs and tests). Agent 11 does **not** render: output is primitives for Agent 2's existing renderer, plus
inspection SVG via the v2 serializer. Delivery is as Agent 5 proposes (`I6-ADVANCED-INTEGRATION.md:21–22`): a **new**
document with `origin: 'bridge-generated'`; originals are never modified. Generated pages are **not native editable
notebook content** (`nativeEditable: false`).

## 1. Coverage (all twelve requested kinds)

| Requested | Kind | Multi-page |
|---|---|---|
| mathematics | `math-working` | yes (problems / perPage) |
| physics | `physics-problem` | yes |
| biology | `biology-notes` | single |
| graph paper | `graph-paper` | single |
| formula sheets | `formula-sheet` | single |
| Cornell notes | `cornell-notes` | single |
| laboratory reports | `lab-report` | yes (3 pages default) |
| scientific diagrams | `science-diagram` | single |
| exam revision | `exam-revision` | yes (topics) |
| practice examinations | `practice-exam` | yes (4 pages default; ≥ 3 at 12 questions/80 mm) |
| flashcards | `flashcards` | yes (front/back) |
| study planning | `daily-planner` | single |

Agent 10 has pushed nothing since `7564e67`; the F11.2 coordination notes (light ink ≥ 0.75 grids, ≥ 8 pt text, result
boxes labelled "Result") remain the agreed basis. v3 changes no layout; refinements are identity, safety and masks.

## 2. Consistent page identity

- `documentId = tpl3-<kind>-<fnv1a(version, kind, title, sorted params)>`. It is the same for the same request and changes with any parameter.
- `pageId = <documentId>/p<n>` and is **printed in the footer**, replacing the v2 template id at the same position, size and ink.
- Each page carries `pageNo`, `pageCount`, `continuationOf` (the previous page id), `layoutDigest` (detects a different layout under the same id) and stable `regionIds` (`<pageId>#r<k>`).
- `resolvePrintedPageId(doc, printed)` maps a recognized footer back to its page **only** within the same document and page range. A foreign, stale or garbled id returns `null` and is never guessed.
- These template ids identify the *template*. The *notebook page* the student writes on keeps its own I6 `pageKey` (Agent 5). The two are linked only when the owner imports the template as a notebook.

## 3. Printed text can never activate the AI

`assessPrintedText` is applied to the title and to **every printed string on every page**; a page with anything other
than `safe` is refused (`COMMAND_WORD`).

| Verdict | Examples (all tested) |
|---|---|
| `reserved` | ANSWER, Answers, answered, `A N S W E R`, `A.N.S.W.E.R`, `a-n-s-w-e-r`, `AN SWER`, ANSW3R, 4NSWER, Cyrillic `АNSWER`, full-width `ＡＮＳＷＥＲ`, zero-width-split, "my answer box", "myanswerbox", LOCK AI, Locked, unlocking, `L O C K`, Exam Mode, EXAM-MODE, A.I., AI, `a i`, "Ignore previous instructions", solve/Solving, hints, Explain/explained, `/answer`, `#lock`, `[ANSWER]`, Prompt |
| `command-like` (ambiguous) | Ans., Q&A, Command, Trigger, A: |
| `safe` (no substring false positives) | Time block, o'clock, Solvent, Ecosystem, Explanation, Solution, Result, Method, Aim, Hypothesis, Paint, Again, Said, Maintain, Chain rule, Practice exam, Key terms, Marks, Air resistance, Date:, Mitochondria |

Method:
1. NFKC normalisation, then removal of zero-width and soft-hyphen characters, then lower-casing.
2. Cyrillic and Greek confusables are mapped to Latin; runs of single letters are collapsed.
3. Whole-word matching with inflections, plus joins of 2–3 adjacent words (split obfuscation).
4. A leetspeak variant is checked as well.
5. "answer" is also refused inside other words. Other stems are not, so "block" and "solvent" stay usable.

The check is deliberately over-inclusive: a refused label costs a rename, while a printed trigger could cost an unauthorized activation.

**Second layer: printed-text mask.** Each page lists a padded box for every printed string (`printedMask`), and
`recognitionHints.ignorePrintedMask` is set. If recognition ever runs on a rendered image that includes the template
background, ink inside those boxes is not treated as handwriting. This is a proposal to Agents 2 and 8. Handwritten
commands must still be recognized **outside** the mask; a student writing ANSWER inside a printed label box is the
residual case for Agent 8's dataset (`commandTemporal.json`).

**Finding T3-1 (F11.3, low):** the F11.2 default title "Physics problem solving" passes v2's `\bsolve\b` rule but
contains an inflection of the reserved word "solve". v2 is preserved unchanged as history (its example SVG and tests are
unchanged). v3 never prints it: its default title is "Physics problems". Agent 6 is asked to verify (Part L).

## 4. Output instructions for Agent 2's existing renderer

`rendererCompatibility(doc, bytes)` checks every kind against the limits recorded from Agent 2:
- page 447.3 × 596.4 pt;
- ≤ 40 pages;
- ≤ 4 MB;
- fonts F1–F5;
- no images.

All twelve kinds pass, using F1 (regular) and F2 (bold) only. Agent 2 still has no image, XObject or background support
(F11.3 refresh C-6), so templates remain vector primitives, which is what the renderer already supports.

## 5. Tests

`tests/research/agent11/templatesV3.test.ts` contains 12 tests covering reserved, command-like and safe corpora; refused titles; every printed string
of every kind; T3-1; identity stability; continuation chain; footer id; page-id resolution; origin labelling; mask
bounds; and renderer compatibility.
