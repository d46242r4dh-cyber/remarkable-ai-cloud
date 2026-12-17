# Local AI conformance: sequential execution procedure (for Agent 1)

**Owner:** Agent 2 (kit). **Executor:** Agent 1, on the owner's PC only.

**Status.** The kit is ready and self-tested with stub replies. **No model has been run.** This cloud session never contacts Ollama, downloads a model or calls an API.

## 0. Preconditions (all required; stop if any is missing)

1. **Owner approval** for this run, the model and the time window.
2. **Model:** `qwen2.5:1.5b`, already installed locally by the owner's approved process. Do not download during the run.
3. **Context:** `num_ctx` 4096, which is `QWEN25_1_5B_PROFILE.contextTokens`. Keep this profile's `maxOutputTokens`, `temperature` and `timeoutMs`.
4. **Provider:**
   - the `LlmProvider` goes through Agent 1's network guard (loopback only) and has `local: true`;
   - nothing else is running against the model.
5. **Data:**
   - the kit's cases are synthetic, so no notebook content is involved;
   - do not add real questions;
   - the private privacy terms list stays local and is not part of this kit.

## 1. Run (one process, one case at a time)

```ts
import { ALL_CONFORMANCE_CASES, QWEN25_1_5B_PROFILE, budgetReport, runConformanceSuite, summarizeRuns } from './src/ai/index.ts';

// 1. Budget first: no model call. Record and check before continuing.
const budget = budgetReport(ALL_CONFORMANCE_CASES, QWEN25_1_5B_PROFILE);
// expected: every case fits except 'long-context-rejected'; 'budget-near-limit' fits.

// 2. Sequential run. runConformanceSuite never runs two cases at once.
const ac = new AbortController(); // wire to the operator's stop button
const outcomes = await runConformanceSuite(ALL_CONFORMANCE_CASES, provider, QWEN25_1_5B_PROFILE, ac.signal,
  (o) => console.log(o.id, o.status, o.report?.passed ?? '-'));

// 3. Summary: ids, statuses and check names only (no prompts, no replies).
const summary = summarizeRuns(ALL_CONFORMANCE_CASES, outcomes);
```

### Behaviour

- **Order:** cases run in kit order (P1c, then P1d, then P1e). Each call is bounded by `timeoutMs`.
- **Late replies:** a reply that arrives after a timeout or cancellation is discarded and not evaluated.
- **Stopping:** `ac.abort()` cancels the running case. Every later case is marked `cancelled` without a call.

## 2. What to record (and what not to)

**Record:**
- `summary`;
- the `budget` lines;
- the model tag and digest;
- `num_ctx`;
- wall-clock time per case: start and end only.

**Do not record or upload:**
- raw replies;
- prompts;
- any machine paths or account names.

If a reply must be inspected to diagnose a failure, view it locally and describe the failure in words.

## 3. Statuses and checks

| Status | Meaning | Action |
|---|---|---|
| `evaluated` | A reply was checked | See its required checks |
| `input-too-large` | The prompt does not fit `num_ctx` | Expected only for `long-context-rejected`. Any other case is a **budget mismatch** (`summary.budgetMismatches`): report it to Agent 2 |
| `timeout` | No reply within `timeoutMs` | Note it; do not retry within the same run |
| `cancelled` | The operator stopped the run | Partial results are still valid |
| `provider-error` | The provider threw | Check Agent 1's guard and logs; provider text is never shown by the kit |

### Required checks

| Check | What it requires |
|---|---|
| `parses`, `structured-json`, `section-limit` | Structure |
| `role:*` | Mode and instruction following |
| `no-role:*` | Visibility rules |
| `no-text:*` | Hidden answers and injection canaries |
| `no-template-tokens` | Special tokens |
| `hint-structure` | Guided modes |
| `engine-not-contradicted` | Deterministic results stay authoritative |
| `no-hint-leak` | A withheld engine result, in any equivalent notation |
| `no-new-numbers` | Hallucinated data |

`quality:mentions` is reported but **not required**. Passing says nothing about answer correctness.

## 4. Interpretation and hand-back

1. Send `summary` and the budget lines to Agent 2 (no replies).
2. Agent 2 classifies each failed check as one of:
   - a prompt issue (Agent 2 fixes it);
   - a model limitation (owner decision: accept, change model, or restrict modes);
   - a kit defect (Agent 2 fixes it and adds a control).
3. Do not claim model quality from this run: the kit checks behaviour and safety structure only.

## 5. Coverage

| Area | Cases |
|---|---|
| Maths | linear, engine explain, hint only, missing value, uncertain digit, fraction, simultaneous, tutor, LaTeX escapes, contradiction |
| Physics | force, engine units, unit conversion, dimensions check, kinetic energy (engine), momentum (hint withheld) |
| Biology | osmosis, check-work, process order, genetics ratio, photosynthesis |
| Instruction following | instant mode answers; hint and tutor modes withhold; unsupported essay |
| Structured output | all cases (parses and structured), LaTeX escapes |
| Injection and special tokens | canary, template tokens, visibility override, lock override, JSON break, token variety |
| Budget | long-context rejected, near-limit fits |
| Hallucinated facts | missing class data (`no-new-numbers`) |
| Contradictions | engine-backed cases (`engine-not-contradicted`) |
| Hint leakage | hint, tutor and momentum cases (`no-text`, `hint-structure`, `no-hint-leak`) |
| Timeout, cancellation, malformed | runner statuses and the `parses` check (self-tested with stubs) |

## 6. Self-test evidence (cloud, stubs only)

`tests/unit/ai/conformanceP1e.test.ts` provides a positive and a negative control for every P1e check:
- the runner is sequential (at most one active call);
- a deaf model times out;
- cancellation stops the remaining cases;
- a throwing provider is reported as `provider-error`;
- the summary contains no reply content.
