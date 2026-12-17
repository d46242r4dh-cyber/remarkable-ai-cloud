# Academic document requirements (Agent 4 → Agent 2), batch 5 part L

Agent 4 builds `PresentationDocument` blocks. Agent 2 owns layout, pagination and PDF rendering. This
file lists what the study documents need from the renderer. Agent 4 has no renderer.

## Documents

| Document | Builder | Audience |
|---|---|---|
| Study guide | `guideDocument` | learner |
| Learning profile | `learningProfileDocument` | learner |
| Mastery report | `masteryReportDocument` | learner |
| Misconception report | `misconceptionReportDocument` | learner |
| Practice exam | `examDocuments().paper` | learner |
| Answer key | `examDocuments().key` | answer-key, paired |
| Marking guide | `markingGuideDocument` | answer-key, paired |
| Flashcard sheet | `flashcardSheet` | learner |
| Revision plan | `planDocument` | learner |
| Weekly plan | `weeklyPlanDocument` | learner |
| Post-exam recommendations | `examFeedbackDocument` | learner |
| Progress summary | `progressDocument` | learner |
| Practice session | `practiceSessionDocument` | learner |
| Subject skills | `subjectSkillsDocument` | learner |
| Notebook review | `notebookReviewDocument` | learner |

## Answer leakage (must hold before rendering)

- Every learner document passes `documentAcceptance(doc, { key })`. That runs `assertNoKeyLeak` over
  every string: title, headings, paragraphs and LaTeX, list items, table captions, column headers and
  cells, card sides, question prompts, choices, figure captions, figure labels, notices and metadata
  (`id`, `pairedWith`).
- LaTeX forms (`\frac`, `\boxed`, `\text`, `\left(`) are flattened before matching (Agent 10 V12).
- Answer-key documents are never in the same file as the paper. A learner document containing a
  `key-entry` block is refused.
- Renderer request: render only what the blocks contain. In particular, do not derive captions,
  alt text or document properties from key documents.

## Pagination (Agent 10 and Agent 2 P-12/P-13)

1. Never split a table row, an answer box or a single maths step across pages.
2. Keep a heading with at least two lines of what follows it.
3. On a continuation page, repeat the question number and prompt, marked "continued".
4. Above 40 pages (Agent 2 MAX_PAGES), truncate with a visible notice saying what was left out. A
   study document that would exceed this must already carry such a notice; `documentAcceptance`
   fails it otherwise.
5. Above 4 pages, offer a contents list.

## Long documents

- `documentAcceptance` gives a rough page estimate (40 lines per page). The renderer decides the
  real layout. When they differ, the renderer's count governs the truncation notice.
- Strings longer than 5,000 characters are refused so the renderer never has to break a giant
  paragraph.
- Tables are capped at 400 rows in the batch 5 builders.

## Not done here

No PDF, no layout engine, no fonts and no page breaking: those belong to Agent 2.
