# Agent 7 synthetic benchmark framework

**Owner:** Agent 7 (performance engineering). **Scope:** synthetic data only. No tablet, network host, model or real notebook content. Dependency-free (Node built-ins only). Nothing here is production code, and nothing in `src/` may import it.

## Run

```
node benchmarks/agent7/run.ts                     # 13 workload models (+ variants), sequential
node benchmarks/agent7/run.ts --quick             # smoke run (about 40 s in the cloud container)
node benchmarks/agent7/run.ts --only=m05          # one family
node benchmarks/agent7/run.ts --write             # also write results/cloud-<suite>.json and .md
node --test --test-concurrency=1 "benchmarks/agent7/test/*.test.ts"   # framework validation (137 tests; 158 with AGENT7_TREE)
node benchmarks/agent7/run.ts --suite=probe ... --write --tag=p72    # results/cloud-probe-p72.* (tag: [a-z0-9-]{1,32})
node benchmarks/agent7/compare.ts results/A.json results/B.json --out=results/compare-x   # before/after diff incl. output digests
```

**Probes** measure the real code of other agents, imported **read-only** from a separate checkout:

```
git worktree add --detach <dir>/a3 origin/claude/gracious-franklin-mu1roc     # outside this repository
node benchmarks/agent7/run.ts --suite=probe --a1=<dir>/a1 --a2=<dir>/a2 --a3=<dir>/a3 --a4=<dir>/a4
```

A missing module or export is reported as `unavailable`, not as a crash. The results record each checkout's commit, never its path.

## Execution limits

- **One child process per scenario and size, run sequentially.** The scenario's peak RSS is the child's own peak.
- **Each child:**
  - `--max-old-space-size=512`;
  - `--expose-gc`, so a GC runs before every iteration;
  - a 120 s wall-clock timeout;
  - a 20 s iteration budget (5 s with `--quick`).
- **Resource policy (P7.3 Part B, `lib/resourcePolicy.ts`).** The owner's general laptop policy, applied in the cloud too:
  - observe available memory for 30 s before starting (`--settle=N` shortens it for smoke runs; the value is recorded in the results);
  - refuse to start if any sample is below 300 MB, below 300 MB + the child's declared peak (heap cap + 150 MB), or if paging occurred in the window;
  - before each sequential step, stop if available memory is below 300 MB or the next step would not fit;
  - never retry automatically after a resource failure.
  - This supersedes the general 1,000 MB start / 500 MB stop rules used in P7.1 and P7.2. Results from those checkpoints were produced under the older, stricter rules and remain valid.
- **Exceeding the heap cap is reported as a result,** for example `heap limit exceeded`. It is a finding.

## Layout

| Path | Content |
|---|---|
| `run.ts` | Sequential runner, preflight, results writer |
| `worker.ts` | Runs one scenario at one size in a child process |
| `lib/measure.ts` | Wall time (median/p95), CPU time, heap delta, RSS/external/arrayBuffers peaks, retained heap, output size, scaling exponent |
| `lib/prng.ts`, `lib/fixtures.ts` | Deterministic synthetic fixtures: pages and strokes at three densities, recognition results, decks, histories, topics, knowledge base |
| `lib/workloads.ts` | Reference workload **models** (not production): fingerprints, rasterization, command and context assembly, exact rationals, units, retrieval, graph sampling, reference PDF writer, SM-2, revision planning, history persistence |
| `scenarios/model.ts` | The 13 representative workloads and their variants |
| `probes/a1.ts` … `probes/a4.ts` | Read-only probes into Agents 1–4 |
| `compare.ts` | P7.2: compares two result files (verdict per scenario and size; noise rule ≥ 25 % and ≥ 1 ms; output size and SHA-256 digest) |
| `resilience/` | P7.2: C-13 stability and C-14 recovery suites (`run.ts`, `child.ts`, `workloads.ts`, `a2pipe.ts`, `lib.ts`) and the bit-flip integrity check (`integrity.ts`) |
| `dense/` | P7.2 Part D: dense-notebook change-detection alternatives (`alternatives.ts`) and the equivalence check against Agent 1 (`equivalence.ts`); scenarios d01–d08 run with `run.ts --suite=dense` |
| `a2/` | P7.2 checkpoint 6: exact pure-JS SHA-256 variant for Agent 2's baseline hashing (`sha256.ts`), verified against `node:crypto` as oracle. P7.3 Part D: ledger growth and compaction safety (`ledger.ts`, `ledgerVariant.ts`, a runtime patch of Agent 2's `ledger.ts`) and re-verification of H-1, S-4, U-1 (`remediation.ts`). RT: growth memory and list cost at 10k–100k answers (`growthMemory.ts`); exact ASCII fast path for the command check (`renderVariant.ts`, a runtime patch of a copy; `renderMeasure.ts`, differential check and timing) |
| `e3a/` | P7.3 Part C: Agent 1 E3a PDF extraction resources (`extraction.ts`, 12 experiments) and the exact ink-analysis variant (`inkVariant.ts`, a runtime patch of Agent 1's `strokes.ts`) |
| `tools/` | P7.3 Part O: `test-identity.ts` compares test failures by exact identity |
| `a3/` | P7.2 Part F: Agent 3 cancellation and hard-budget verification (`cancellation.ts`, worker `worker-solve.ts`) |
| `learning/` | P7.2 Part G: dedupe alternatives (`dedupe.ts`), segmented learning-memory model (`segmented.ts`), checksum cost (`fingerprint.ts`) |
| `advanced/` | P7.2 Part J: Agent 11 prototypes at their declared limits (`a11.ts`: search cap, index churn, graph, templates, context). P7.3 Part H: search v3 with dense class notes (`a11dense.ts`: capacity, churn, deletion, 10× limits) |
| `fallback/` | P7.3 Part K: reference model of the proposed Level 3 deterministic fallback (`level3.ts`), exhaustively tested in `test/level3.test.ts`. Proposal only, imported by no agent |
| `adversarial/` | P7.3 Part L: bounded 10× checks of Agent 2's helper protocol, Agent 4 decks, and repeated activation, cancellation and restart (`run.ts`) |
| `storage/` | P7.3 Part G: reference model of the proposed K-1 versioned store on the real file system; monolithic vs segmented records, crash matrix, CAS and deletion semantics (`sizing.ts`) |
| `llm/` | P7.2 Part I: offline analyzer for the qwen2.5:1.5b measurement plan (`analyze.ts`). Runs no model |
| `runtime/` | RT: shared-memory abort flag (`sharedAbort.ts`), cancellable worker (`cancellableWorker.ts`, `worker-entry.ts`), Agent 3 handler and measurement (`a3Handler.ts`, `a3Measure.ts`), memory monitor with the Windows `typeperf` parser (`memoryMonitor.ts`), workload sequencer (`sequencer.ts`), model lifecycle controls (`modelLifecycle.ts`). Reference implementations; imported by no agent. RT-I: resource governor (`governor.ts`), governed ports (`ports.ts`), governed bridge harness (`governedBridge.ts`), endurance runner (`endurance.ts`), Windows acceptance adapters (`acceptance.ts`), Agent 3 isolation verification (`a3IsolationVerify.ts`, `heapLimitProbe.ts`). `cancellableWorker.ts` is reference and cross-check only: Agent 3's isolation is the production worker |
| `results/` | Committed cloud results (`cloud-model.*`, `cloud-probe*.*`, `compare-*.*`, `resilience-*.*`) |

## C-13 / C-14 resilience suites (P7.2)

```
node benchmarks/agent7/resilience/run.ts --suite=stability --a1=<dir>/a1 --a2=<dir>/a2 --a3=<dir>/a3 --a4=<dir>/a4 --write --tag=p72
node benchmarks/agent7/resilience/run.ts --suite=recovery  --a2=<dir>/a2 --a3=<dir>/a3 --a4=<dir>/a4 --write --tag=p72
node benchmarks/agent7/resilience/integrity.ts --a2=<dir>/a2 --a4=<dir>/a4 --write
```

These run one child per workload or scenario, sequentially:
- **Child limits:** `--expose-gc`, 512 MB heap, 180 s timeout.
- **Stability:** 1,000 events per workload (at most 5,000), with a 90 s event budget.
- **Recovery:** 50 failure-and-valid cycles per scenario (at most 500).
- **Free-memory preflight:** the same Agent 1 thresholds as the main runner.
- **Controls:** `c-noop` must pass and `c-leak-16k` must fail. The suite reports any control that does not behave as expected.

For the definitions of memory terms (settled, peak, retained, store), see `docs/agent7/P72-STABILITY-RECOVERY.md`.

## Scientific and learning verification (P7.2 checkpoint 4)

```
node --max-old-space-size=512 benchmarks/agent7/a3/cancellation.ts --a3=<dir>/a3 --write
node --max-old-space-size=512 benchmarks/agent7/learning/dedupe.ts --a4=<dir>/a4 --write
node --max-old-space-size=512 benchmarks/agent7/learning/segmented.ts --a4=<dir>/a4 --write
node benchmarks/agent7/learning/fingerprint.ts --a4=<dir>/a4 --write
```

- **Cancellation:** each case is measured with no abort, with `AbortSignal.timeout(100)`, with a deadline read at each poll, and with a worker `terminate()`.
- **Learning tools:** they call Agent 4's own functions to check that results are identical.
- **Docs:** `docs/agent7/P72-SCIENTIFIC-VERIFICATION.md` and `P72-LEARNING-VERIFICATION.md`.

## Advanced features and LLM plan (P7.2 checkpoint 5)

```
node benchmarks/agent7/advanced/a11.ts --a11=<dir>/a11 --write    # sequential children, free-memory preflight
node benchmarks/agent7/llm/analyze.ts <records.jsonl> [--out=analysis.md]   # laptop records from Agent 1 (plan only)
```

## Final snapshot (P7.2 checkpoint 6)

```
node benchmarks/agent7/run.ts --suite=probe ... --write --tag=p72-final
node benchmarks/agent7/compare.ts results/cloud-probe-p72.json results/cloud-probe-p72-final.json --out=results/compare-p72-cp1-final
node benchmarks/agent7/resilience/run.ts --suite=stability --a1=<dir>/a1 --a2=<dir>/a2 --a3=<dir>/a3 --a4=<dir>/a4 --write --tag=p72-final
node benchmarks/agent7/resilience/run.ts --suite=recovery  --a2=<dir>/a2 --a3=<dir>/a3 --a4=<dir>/a4 --write --tag=p72-final
node benchmarks/agent7/a2/sha256.ts --a2=<dir>/a2 --write
```

- **Dashboard and report:** `docs/agent7/P72-DASHBOARD.md` and `docs/agent7/P72-FINAL-REPORT.md`.

**Interpretation:** see `docs/agent7/BENCHMARK-METHODOLOGY.md` and `docs/agent7/BENCHMARK-RESULTS.md`.

All numbers come from a **Linux cloud container (Node 22.23)**. They are **not** measurements of the Windows laptop. Use them for relative comparisons and scaling behaviour only.

## P7.3 (performance remediation and low-memory validation)

```
node benchmarks/agent7/run.ts --suite=probe ... --write --tag=p73
node benchmarks/agent7/compare.ts results/cloud-probe-p72-final.json results/cloud-probe-p73.json --out=results/compare-p72-final-p73
node benchmarks/agent7/e3a/extraction.ts --a1=<dir>/a1 --write --tag=p73          # about 20 min; one child per experiment
node benchmarks/agent7/tools/test-identity.ts before.tap after.tap --json=results/a1-test-identity-p73.json
node --expose-gc benchmarks/agent7/a2/ledger.ts --a2=<dir>/a2 --steps=3000 --write --tag=p73   # race, fuzz, crash points, mutants, growth
node --expose-gc benchmarks/agent7/a2/remediation.ts --a2=<dir>/a2 --write --tag=p73             # H-1 base64, S-4 abandoned generation, U-1 unchanged pages
node --max-old-space-size=512 benchmarks/agent7/a3/cancellation.ts --a3=<dir>/a3 --write --tag=p73  # 20 cases incl. Promise.race column
node benchmarks/agent7/learning/{fingerprint,dedupe,segmented}.ts --a4=<dir>/a4 --write --tag=p73    # one at a time
node benchmarks/agent7/storage/sizing.ts --write --tag=p73                                         # temp files only, removed
node --expose-gc benchmarks/agent7/advanced/a11dense.ts --a11=<dir>/a11 --write --tag=p73
node benchmarks/agent7/advanced/a11.ts --a11=<dir>/a11 --write --tag=p73
node --expose-gc benchmarks/agent7/adversarial/run.ts --a2=<dir>/a2 --a4=<dir>/a4 --write --tag=p73
node benchmarks/agent7/run.ts --suite=probe ... --quick --child-heap=192 --write --tag=p73-heap192   # laptop-sized L1 rehearsal
```

**Post-cutoff developments (checkpoint 7).** The same scripts, run against the newer heads with a `post-cutoff-<commit>` tag. Tags are limited to 32 characters (`[a-z0-9-]`); a longer tag is refused before anything runs.

```
node benchmarks/agent7/run.ts --suite=probe --only=p-a2 ... --a2=<dir>/a2-post --write --tag=post-cutoff-a2-<commit>
node benchmarks/agent7/run.ts --suite=probe --only=p-a4 ... --a4=<dir>/a4-post --write --tag=post-cutoff-a4-<commit>
node benchmarks/agent7/resilience/run.ts --suite=recovery --only=r10 ... --a2=<dir>/a2-post --write --tag=post-cutoff-r10-<commit>
node --expose-gc benchmarks/agent7/a2/ledger.ts --a2=<dir>/a2-post --write --tag=post-cutoff-<commit>
```

`a2/ledger.ts` counts ledger growth over the `ledger` namespace plus the `open-` and `cas-` keys in `activation`, because Agent 2 moved its tokens there after the cutoff. When the Agent 7 compaction variant cannot be applied to a newer head (its anchors no longer match), the runner records `variantUnavailable` and still runs the integrity suite against Agent 2's own code.

Documents: `docs/agent7/P73-*.md`.

## RH: recognition hardware feasibility

```
node benchmarks/agent7/recognition/feasibility.ts                                    # pure model; prints the fit table (no model runs)
node --expose-gc benchmarks/agent7/recognition/pipeline.ts --a1=<dir>/a1 --write --tag=a1-<commit>   # extraction/plan/hand-off/compose cost, truth engine, synthetic corpus
node benchmarks/agent7/e3a/extraction.ts --a1=<dir>/a1 --only=page-kinds --write --tag=rh-a1-<commit>
node benchmarks/agent7/run.ts --suite=probe --only=p-a2-render-pdf ... --write --tag=rh-a2-<commit>
```

Document: `docs/agent7/RH-RECOGNITION-HARDWARE.md`.

## RT: lightweight runtime

```
node --test --test-concurrency=1 benchmarks/agent7/test/cancellableWorker.test.ts benchmarks/agent7/test/runtime.test.ts
node benchmarks/agent7/runtime/a3Measure.ts --a3=<agent3 checkout> --write --tag=a3-<commit>           # 30 s preflight first
node --expose-gc benchmarks/agent7/a2/growthMemory.ts --a2=<agent2 checkout> --write --tag=a2-<commit>  # ledger growth, list time, transient heap
node --expose-gc benchmarks/agent7/a2/renderMeasure.ts --a2=<agent2 checkout> --write --tag=a2-<commit> # exact fast path: differential check, then timing
```

Documents: `docs/agent7/RT-RUNTIME.md`, `docs/agent7/RT-WINDOWS-ACCEPTANCE.md`.

## RT-I: production runtime integration

```
node --test --test-concurrency=1 benchmarks/agent7/test/governor.test.ts benchmarks/agent7/test/acceptance.test.ts
AGENT7_TREE=<combined tree> node --test benchmarks/agent7/test/integration.test.ts                       # 17 scenarios, real modules
node --expose-gc benchmarks/agent7/runtime/endurance.ts --tree=<combined tree> --cycles=36 [--cache] --write  # 30 s preflight first
env -u NODE_OPTIONS node benchmarks/agent7/runtime/a3IsolationVerify.ts --a3=<agent3 checkout> --write --tag=a3-<commit>
```

A combined tree is a local merge of the current agent heads (never pushed). Document: `docs/agent7/RT-INTEGRATION.md`.
