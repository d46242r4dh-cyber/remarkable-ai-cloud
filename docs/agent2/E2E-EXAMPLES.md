# Synthetic end-to-end examples (Agent 2, P1c)

Every example runs as a test, entirely in memory, with:

- a mock tablet (`tests/mocks/mockDevice.ts`);
- the memory store;
- the LLM stub;
- synthetic "handwriting" (generated strokes plus a fixture recognizer labelled MOCK).

There is no device, network, model or file access. The shared harness is `tests/fixtures/ai/flowHarness.ts`.

| Example | Test | Path exercised |
|---|---|---|
| Linear equation, full explanation | `tests/integration/ai/e2eExamples.test.ts` | ANSWER → activation → **stand-in solver** (engine steps, aligned working, answer, graph figure) → chatbot explanation → numbered steps → typeset PDF → delivery → `validatePdfFormat` |
| Same question, hint-only | same | the solver's steps, answer and graph are withheld; only the model's hint is delivered; no figure is drawn |
| Force on a mass, instant | same | unit calculation with `\mathrm{m/s^2}` superscripts, and a free-body diagram with a `$F_{net}$` label |
| Invalid figure | same | a circuit with a resistor in volts is reported as "Figure not drawn", never drawn |
| Quadratic, hint-only | `tests/integration/ai/studyFlow.test.ts` | no answer in the response, its JSON, the delivered PDF bytes, the title or the conversation memory |
| Leaking AI hint | same | a hint that states `x = 3` is replaced by the standard hint |
| Practice paper | same | exam-preparation through a mock `StudyService`: the paper is delivered without answers; no answer key |
| Exam lock | same | nothing is read, generated or delivered; the `StudyService` is not called |
| Activation and delivery | `tests/integration/ai/answerFlow.test.ts` | locks, baselines, crash recovery, ambiguous uploads and reconciliation (`ACTIVATION-SAFETY.md`) |

**Stand-in solvers** implement Agent 3's `SubjectSolver` contract with fixed sections for one fixed question each. They contain no science and are not competing solvers. They only show how real solver output (including P-5 `figures`) flows through Agent 2.

## Producing sample PDFs for physical checks (Agent 1)

- **Where it runs:** on the PC, outside the cloud, with Agent 1's approved file output.
- **How:** take any `ComposedResponse` from these tests (for example `r.responses[0]`) and write `renderResponsePdf(response)` to a file. Then upload it to the tablet with the normal upload path.
- **What to check:** the checklist in `PDF-RENDERING.md` ("Physical verification required").
- **Determinism:** rendering is deterministic, so the same test always gives the same bytes.
