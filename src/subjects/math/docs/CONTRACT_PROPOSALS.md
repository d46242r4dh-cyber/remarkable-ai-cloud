# Shared contract proposals — Agent 3 (Batch 2)

**Status: design proposals only.** Nothing in `src/contracts/` has been changed. Every type
below already exists *locally* in Agent 3's modules, so it can be reviewed against working
code and tests. Adopting any proposal needs project-owner approval and coordination with
the agents named under *Dependencies*.

Principles behind all seven proposals:

* **Additive and optional.** Every new field is optional, so current producers and
  consumers of `AnswerRequest` / `SolverResult` keep working unchanged (migration step 0).
* **Versioned.** Each structured payload carries a small integer version.
* **Bounded.** Each has explicit size limits that a validator enforces.
* **No behaviour change for students** until a consumer opts in.

---

## 1. Provenance per section

**Problem.** `AnswerSection.source` has three values (`engine`, `course-material`,
`general-knowledge`). It cannot say whether text came from a deterministic calculation, a
curated reference, or an AI model, or whether the content was verified.

**Proposal.**

```ts
export type Provenance = 'deterministic-engine' | 'curated-knowledge' | 'course-material' | 'llm-generated';
export interface AnswerSection {
  // existing fields unchanged …
  readonly provenance?: Provenance;      // new, optional
  readonly verified?: boolean;           // new, optional: this section's content was checked
}
```

**Migration example.**

```ts
// before
{ heading: 'Answer', text: 'x = 4', source: 'engine' }
// after (producers fill both; old consumers ignore the new fields)
{ heading: 'Answer', text: 'x = 4', source: 'engine', provenance: 'deterministic-engine', verified: true }
```

**Validation.**
* `provenance` must be one of the four values.
* `verified: true` is allowed only with `deterministic-engine`.
* `llm-generated` sections must never set `verified`.

**Dependencies.** Agent 2 sets `llm-generated` and `course-material`; the composer shows a
label for each. Local model: `ScientificResult.provenance` in `math/shared/result.ts`.

---

## 2. Visualization data

**Problem.** `AnswerSection.plots` carries point series only. Diagrams (free-body, circuit,
Punnett square, vector, structure, process, table) reach the composer as text, and no
accessible description travels with them.

**Proposal.** Add an optional `visual` field holding the `VisualSpec` from
`math/shared/visual.ts`:

```ts
export interface VisualSpec {
  specVersion: 1;
  family: 'graph' | 'diagram';
  kind: string;                 // 'trajectory', 'force-diagram', 'circuit', 'punnett-square', …
  title: string;
  labels: string[];
  units: Record<string, string>;
  coordinates: { system: 'cartesian' | 'grid' | 'none'; points: { label: string; x: number; y: number }[]; xRange?: [number, number]; yRange?: [number, number] };
  relationships: { from: string; to: string; relation: string }[];
  assumptions: string[];
  accessibility: { summary: string; description: string };
  data: GraphData | DiagramData; // the validated payload (math/shared/graphs.ts)
}
// AnswerSection: readonly visual?: VisualSpec
```

**Migration example.** A `Diagram: Free-body diagram on a 30° incline` section keeps its
text and gains `visual: { family: 'diagram', kind: 'force-diagram', … }`. Renderers that do
not draw diagrams keep printing the text, which already begins with the accessibility
summary.

**Validation** (implemented today by `validateGraph`, `validateDiagram` and `visualSpecs`):
* at most 6 specs per answer and 40 labels per spec;
* descriptions of at most 2000 characters;
* finite numbers no larger than 10¹² in magnitude;
* the `data` payload must pass its kind's validator;
* `accessibility.summary` is required and non-empty.

**Dependencies.** Agent 2 (PDF and tablet rendering) draws from `data`; Agent 1 is not
affected.

---

## 3. Error findings

**Problem.** Findings reach the student as text in the `Check of your work` section.
Neither Agent 4 nor the composer can read the kind, the step or the confidence.

**Proposal.**

```ts
export interface ErrorFinding {
  kind: 'arithmetic' | 'order-of-operations' | 'sign' | 'algebraic-transformation' | 'one-sided-operation'
      | 'invalid-operation' | 'formula' | 'unit' | 'missing-variable' | 'final-answer' | 'misconception'
      | 'significant-figures' | 'missing-step' | 'domain' | 'terminology' | 'inconsistent-data';
  step: number;               // 1-based; 0 = whole answer
  stepText: string;
  issue: string; why: string; hint: string;
  correction?: string;        // omitted entirely when withheld (see §7)
  status: 'verified' | 'verified-suspected-cause' | 'suspected';
}
// SolverResult: readonly findings?: ErrorFinding[]
```

`status` corresponds to the labels shown today:
* `confidence: 'certain'` → `verified`;
* `confidence: 'likely'` → `verified-suspected-cause`;
* misconception or terminology pattern matches → `suspected`.

**Migration example.** Today's `confidence: 'likely'` finding for "time to the top only"
becomes `status: 'verified-suspected-cause'` (the value is proven wrong; the cause is the
best explanation).

**Validation.**
* At most 12 findings.
* Text fields are limited to 400 characters.
* `correction` must be absent when hints are being withheld (enforced in §7).

**Dependencies.** Agent 4 (learning), the composer (layout). Local model:
`math/shared/result.ts`.

---

## 4. Verification

**Proposal.**

```ts
export interface Verification { method: string; passed: boolean; detail: string; kind: 'substitution' | 'dimensional' | 'conservation' | 'count' | 'numerical-evidence' | 'kirchhoff' | 'other' }
// SolverResult: readonly verification?: Verification   (in addition to the existing boolean `verified`)
```

`numerical-evidence` marks checks that are not proofs (for example trigonometric identities
sampled at many points). Consumers must not present those as proven.

**Migration.** `verified` (boolean) stays as it is. It remains true only when the provenance
is deterministic and `passed` is true.

**Validation.**
* `kind: 'numerical-evidence'` implies `verified === false` for identity claims.
* `detail` is at most 600 characters.

---

## 5. Confidence and uncertainty

**Proposal.**

```ts
export interface Uncertainty { line: number; kind: 'low-confidence' | 'confusable-symbol' | 'missing-notation' | 'unreadable-diagram' | 'missing-context'; detail: string; readings: string[] }
// AnswerRequest (from Agent 2):  readonly lineAlternatives?: { line: number; text: string; confidence: number }[]
//                                readonly crossedOut?: number[]          // indices of struck lines
//                                readonly diagramFacts?: { label: string; value?: string; unit?: string; confidence?: number }[]
// SolverResult:                  readonly uncertainties?: Uncertainty[]
//                                readonly conditional?: { assumption: string; sectionsFrom: number }[]
```

**Behaviour** (implemented in `math/shared/recognition.ts`):
* Crossed-out work is ignored.
* Exactly one line with two close readings leads to two labelled answers ("If line 2 reads
  …").
* Anything else that is uncertain leads to a clarification question.
* At most 2 branches, 60 lines and 400 characters per line.

**Migration example.** Agent 2 currently sends `RecognizedBlock.confidence` only. It can
send `lineAlternatives` when it has them; without them the adapter behaves exactly as
before.

**Dependencies.** Agent 2 (recognition output).

---

## 6. Subject and topic metadata

**Proposal.** The `LearningSignal` from `math/shared/learning.ts`:

```ts
// SolverResult: readonly learning?: {
//   signalVersion: 1; subject: Subject; topic: string; subtopic: string;
//   difficulty: 'introductory' | 'core' | 'advanced'; prerequisites: string[];
//   verifiedResult: boolean; outcome: 'solved' | 'work-correct' | 'work-incorrect' | 'work-unverifiable' | 'explained' | 'not-answered';
//   misconceptions: { issue: string; confidence: 'certain' | 'likely' }[];
//   reasoningErrors: { kind: ErrorKind; step: number; confidence: 'certain' | 'likely'; verified: boolean }[];
//   practiceTopics: string[]; hintsAvailable: number; confidence: 'high' | 'medium' | 'low'; limitations: string[] }
```

The signal contains no student identifiers, no notebook content and no history. It is
computed per answer, and Agent 4 decides whether and how to store it.

**Validation.**
* At most 6 practice topics and 12 errors.
* `confidence: 'high'` requires deterministic provenance and no `likely` findings.

**Dependencies.** Agent 4 (adaptive learning).

---

## 7. Hint and solution authorization

**Problem.** Hint-only modes are enforced inside each renderer. A single explicit field
would let every producer, including Agent 2's AI text, honour the same rule.

**Proposal.**

```ts
export type Disclosure = 'hints-only' | 'first-step' | 'full';
// AnswerRequest: readonly disclosure?: Disclosure     // derived from mode + hintsFirst when absent
// SolverResult:  readonly disclosure: Disclosure        // what was actually shown
```

Rules (enforced today in `math/shared/render.ts`, tested in `batch2Sweep.test.ts`):

| Content | `hints-only` | `first-step` | `full` |
|---|---|---|---|
| Final answer, full steps, verification | never | never | yes |
| Error corrections | never | never | yes |
| Graphs and diagrams that show the answer | never | never | yes |
| Hints, concepts | yes | yes | yes |

**Validation.**
* With `hints-only` and `first-step`, no section may contain a fragment of the answer
  (`name = value`, fractions, or values with units that were not in the question).
* A producer-side check rejects the result if one does.

**Migration.** When `disclosure` is absent it is derived from `mode` and `hintsFirst`
exactly as today, so behaviour does not change.

**Dependencies.** Agent 2 (AI-generated sections must honour it), composer, Agent 4
(practice mode).

---

## 8. Withheld results for leak screening (R9-L02 residuals, closure)

**Problem.** In guided modes the engine withholds its result from every section, because
Agent 2 puts all solver sections into the model prompt. Agent 2's hint guard therefore cannot
recognise a model hint that states the withheld value in other words. At A2 `79275a6` with A3
`fa50c34`, "10 newtons", "It works out to 10 N", "Multiply 5 by 2 to get 10." and "180° = π rad"
are still shown in hint, tutor and check-my-work modes. With the result known (adaptive
mode) the guard replaces the physics forms, so the missing input is the withheld value itself.

**Proposal (optional, additive).**

```ts
// SolverResult:
readonly withheld?: readonly string[];   // forms of a result the producer withheld in this mode
```

* Present only when a result was withheld. At most 16 entries of at most 120 characters each,
  for example "F = 10 N", "10 N", "x = 4", "π rad".
* Consumers use it **only** to screen generated text. It is never rendered, never put in a
  model prompt, never stored in a response record and never logged.
* Validator: no section of the same result contains an entry.

**Interim with no contract change.** Agent 2 calls `solve` a second time with mode
`full-explanation` and `hintsFirst: false`, and uses its Answer section only for screening.

**Migration.** Absent means today's behaviour.

---

## 9. Recognition integration (R5): proposals for Agent 5, none implemented

Each has an interim that needs no contract change, so Agent 2 can integrate now.
Evidence: `tests/integration/subjects/recognition.test.ts` (this branch) and
`tests/integration/subjects/agent2Chatbot.test.ts` (combined tree with Agent 2 a7070af).

| # | Need | Proposal (optional fields) | Interim, no contract change |
|---|---|---|---|
| 9.1 | A running computation cannot see an abort: the engine is synchronous, so Agent 2's timer cannot interrupt it (Agent 7 F-1). | `SubjectSolver.solve(request, signal, options?: { deadlineMs?: number })`, a per-call deadline. **Superseded by §10** once its host module is approved: in a thread, the caller's own abort ends the calculation. | Agent 2 builds `createScienceSolvers({ timeLimitMs })` with its own time budget (≤ 2000 ms; the default safety limit is 2 s). |
| 9.2 | Two readings that would change the question (Agent 8; Agent 10 INT-09). | `RecognizedBlock.alternatives?: readonly { content: string; confidence: number }[]`. | The in-text marker `[unclear: a \| b]`, which Agent 3 already turns into a question naming both readings. |
| 9.3 | ✓ / ✗ in verification and work-check text print as "?" on the device font (Agent 10 INT-04, OD-G2). | `AnswerSection.checks?: readonly { line: string; ok: boolean \| null }[]`. | Agent 2 maps ✓, ✗ and – to its own glyphs when it renders. Agent 4's tutor parses `Line N: ✓\|✗`, so the characters stay. |
| 9.4 | Concept, note and about sections are labelled "Verified by the calculation engine" (Agent 10 INT-03). | §1 (`provenance`, `verified` per section). | Agent 2 treats Agent 3's fixed headings (Key concepts, Notes, About this answer, Exam tips, Common mistakes) as not calculated. |
| 9.5 | Values given with units and their source (Agent 11). | `AnswerRequest.givens?: readonly { name: string; value: string; unit?: string; source: 'question' \| 'student' \| 'earlier-page' }[]`. | Values written in the question ("when x = 4", or on their own lines) are substituted now; a missing, unused or repeated value is asked about. |

---

## 10. Isolated execution (P1): one host module may start solver threads (Agents 1, 5, 6; not made)

On this branch, with no policy change: `src/subjects/math/shared/isolation.ts`. It exports
`createIsolatedSolvers({ spawn, timeLimitMs?, maxThreads?, idleMs?, startAttempts? })`, which returns
`{ solvers, warm(), stats(), close() }` (the unchanged `SubjectSolver` contract), and `threadMain(port)`,
the thread side. It uses no Node built-ins: it ends the thread handles that the host's `spawn` returns.
`createScienceSolvers()` (in-process) is unchanged. It also exports `SOLVER_THREAD_LIMITS`, the
`resourceLimits` a host passes when it starts a thread: old generation 64 MB, young generation 48 MB and
stack 4 MB (Agent 6's OD-T1 condition 3, as Agent 5's decision register records it at `fcffe28`).
The tests are `tests/integration/subjects/isolation.test.ts` (20 tests) and `isolationLimits.test.ts`
(4 tests). They use real worker threads through the test-only entry `solverThread.ts`, started with
`SOLVER_THREAD_LIMITS`. The measurements come from `tests/integration/subjects/isolationMeasure.ts`.

| Measured with `SOLVER_THREAD_LIMITS` (Node 22.23.5, cloud container, heap flag removed) | Result |
|---|---|
| Thread start, engines loaded | about 190 ms (once; the thread is kept and reused) |
| One call, warm thread vs in-process | median 1.1–1.4 ms vs 0.6 ms |
| Abort during a 2 s calculation → call settled / thread exited | under 1 ms / about 3–5 ms (in-process: not until the 2 s limit) |
| Thread heap limit / heap used (Agent 7's hostile inputs) / process RSS per thread | 112 MB (64 + 48) / at most 22 MB / about +53 to +58 MB |
| A thread that allocates without end | refused for memory after 80–110 ms; the thread is ended |

**Proposed controlled change.** Production code may not import `node:worker_threads` today
(`productionSafety.test.ts`, `boundaries.test.ts`, Agent 6 S6-K). Three steps:

1. Make one module the only importer, for example `src/cli/solverThreads.ts` (Agent 1's area):
   ```ts
   import { Worker, isMainThread, parentPort } from 'node:worker_threads';
   import { SOLVER_THREAD_LIMITS, threadMain } from '../subjects/math/shared/isolation.ts';
   export const spawnSolverThread = () => new Worker(new URL(import.meta.url), { resourceLimits: SOLVER_THREAD_LIMITS });
   if (!isMainThread && parentPort !== null) threadMain(parentPort);
   ```
2. Add it to `ALLOWED_IMPORTS`: `worker_threads: ['cli/solverThreads.ts']`. The agent-area rules stay as
   they are, so the engines never start threads themselves.
3. In the composition root, once Agent 7's governor is ready, run Agent 7's start-up check first:
   `requireSolverLimits(await startupChecks({ gov, solverLimits: SOLVER_THREAD_LIMITS }))` (Agent 6
   OD-T1-L). If it throws, no solver thread is started and there is no override. Then pass
   `createIsolatedSolvers({ spawn: spawnSolverThread, startAttempts: 1 }).solvers` to `createChatbot`,
   and call `close()` at shutdown. No `.unref` is needed. `close()` waits for every thread to exit; the
   governed root bounds that wait and treats a thread still live as not released (Agent 7 I-3).
   On the 8 GB laptop, Agent 7 recommends `idleMs: 0` (or `close()` after the reasoning stage), so no
   idle thread holds about 23 MB while the model runs; a new thread then costs 160–200 ms per question.

Agent 2's own timer then stops the calculation, so no per-call deadline field is needed (§9.1).

Three limits to keep in mind:

- `resourceLimits` caps the JavaScript heap only; typed-array storage is outside it (the engines use none).
- `--max-old-space-size` (or `--max_old_space_size`, or `--max-heap-size`), on the command line or in
  `NODE_OPTIONS`, overrides every thread's old-generation limit (Agent 5 §11.3.1, confirmed here). This cloud
  environment sets 8192: a thread then reports a heap limit of 8,240 MB, and only the time limit bounds a
  call. `--max-semi-space-size` likewise overrides the young generation: at 128 a thread with these limits
  reads 448 MB (Agent 6 OD-T1-Y). The production process must set none of them; Agent 7's start-up check
  (step 3) refuses solver threads when the limits are not in force. The two heap-limit tests skip under the
  flag and say why; run them with `NODE_OPTIONS=`.
- A thread that exhausts its heap can spend seconds in garbage collection before it fails. The time limit
  bounds it, because the supervisor ends the thread at the deadline.

How `isolation.ts` meets the other OD-T1 conditions on its side:

- `maxThreads` is 1 by default.
- A call whose thread fails while calculating (memory limit, crash) is refused, never retried; the next call
  starts a new thread.
- A thread that fails before it is ready for lack of memory (`ERR_WORKER_OUT_OF_MEMORY`,
  `ERR_WORKER_INIT_FAILED`) is never started again for that call; the call is refused (Agent 6 OD-T1-R).
  Any other start failure is tried again up to `startAttempts` times (1 to 3, default 3; 1 on the laptop).
- Later starts are the root's to allow: its `spawn` refuses (throws) after a failed start until the
  governor allows starts again (Agent 7's spawn gate, I-8), and the pool then refuses the call honestly.
- A thread's error reply carries a fixed message, so no error text, which can quote the question, crosses
  the thread boundary (S9-WK1). The caller only ever sees a fixed refusal.

---

## Rollout order (suggested)

1. §7 disclosure, §1 provenance: smallest, with the highest safety value.
2. §3 findings, §4 verification: needed by Agent 4.
3. §6 learning metadata.
4. §2 visual specs, §5 uncertainty: need Agent 2 rendering and recognition work.

Each step is a minor contract version with optional fields and a validator test.
