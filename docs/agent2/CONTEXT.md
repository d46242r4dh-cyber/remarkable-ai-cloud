# Context intelligence and uncertainty (Agent 2, P1c, section F)

Code: `src/context/extract.ts` (question region) and `src/context/analysis.ts` (analysis).
Everything is pure and bounded. All notebook text is untrusted data. Tested on synthetic
notes only.

## Question region
The question is the handwriting directly above ANSWER, back to the first of:
- an earlier command line;
- a `separator` diagram block;
- a vertical gap over 180 px;
- the top of the page.

The rest of the page and up to 2 earlier pages *of the same export* are context, nearest first:
at most 60 blocks and 6,000 characters (24 blocks for the qwen profile). Results from another
export or notebook are refused (`ContextIsolationError`). The boundary that ended the region is
reported for ambiguity checks.

## Analysis (`analyzeContext`)
| Feature | Behaviour |
|---|---|
| Definitions | `symbol = value [unit]` from the context (older first) and the question, with provenance (`question`, `page`, `earlier-page`) and confidence. Values are kept exactly as written: decimal commas and scientific notation are normalised only in spacing. At most 40. |
| Redefinitions | The same symbol with different values is a **conflict**, unless the student wrote an explicit correction (`correction:`, `should be`, `I meant`). A conflict asks which value to use. "Latest wins" is never assumed. |
| Working | Equation lines in the question region, in reading order (for check-my-work). |
| Crossed-out content | Blocks recognized as struck (`~~…~~` convention; proposal P-10, its `struck` flag) are removed from the question and context and never sent to the model. |
| Multiple parts | `(a)`, `(b)`, `1.`, `2)` are counted and the model is told to answer each part. |
| References | Previous page, diagram, earlier result or earlier question. An unresolved previous-page, diagram or earlier-result reference asks for clarification. |
| Mixed subjects | The question and context are classified separately; a difference is flagged to the model. |
| Ambiguous boundary | The question starts with a connective ("and", "then", "so"…) just below a separating gap (under 1.25 × the gap threshold): clarify. |
| Incomplete question | It ends with an operator, an ellipsis or a dangling word ("and", "of"…): clarify. A trailing `=` is a normal request for a value. |

## Material uncertainty
Recognition below 0.6 confidence is **material**, and gets the single approved clarification
(no model call), if any of these hold:
- the uncertain block is maths, or contains digits, operators or LaTeX;
- it mentions a symbol defined in the notes;
- more than a third of the question blocks are uncertain.

Otherwise (an uncertain ordinary word in a longer question) the question is answered. The block
is marked `[uncertain reading]` for the model and `(uncertain)` in the transcript, and a
warning is added.

## What reaches the model
A `notes analysis` data section (neutralized like all notebook data). It contains:
- the values as written, with provenance;
- the number of parts and of working lines;
- the number of ignored crossed-out lines;
- a mixed-subject note.

It never contains invented values. Clarification responses use fixed sentences. They quote at
most a short symbol name from the notes.

## P1d additions (section F)

Tests: `tests/unit/context/analysisAdvanced.test.ts`.

| Situation | Behaviour |
|---|---|
| Value defined on an earlier page | Carried with provenance (`earlier-page`) |
| Explicit correction that **writes** a value (`correction: m = 5 kg`) | Resolves that symbol's conflict. The summary shows the corrected value and the values it replaces |
| Correction that only names a symbol | Resolves nothing; still a conflict, so one clarification |
| Several objects (`m_1`, `m_2`) and a bare `m` in the question | Clarification `ambiguous-symbol` ("m could mean m_1 or m_2"); never picks one |
| Symbol in the question's formulas with no value anywhere | Listed as data ("never invent values"), not a clarification |
| Units through `d = v t = 36 m/s` | "Possible unit mismatch" (data for the model and check-my-work) |
| Process questions ("describe the stages of mitosis") | `questionType: 'process'`; the model is asked for ordered stages |
| Unrelated surrounding notes | Counted (`irrelevantContext`); the model is told to use them only if clearly relevant |

Only one focused clarification response is ever composed. When several reasons apply, they are
combined into at most four fixed sentences, as before.

## Limitations
- Definition extraction is pattern-based (`x = 3 m`). It misses prose definitions ("the mass
  is 2 kg"), so those stay as plain context. Units are never converted. P1d checks only the
  dimensions of simple products and quotients of defined symbols in a working line; everything
  else (sums, powers, functions) is skipped. Full dimensional analysis is Agent 3's solver territory.
- Question-type and relevance detection are English keyword heuristics.
- Reference detection is English-only and keyword-based.
- Crossed-out detection depends on the recognizer (see RECOGNITION-HELPER-PROTOCOL.md, region
  `struck`).
