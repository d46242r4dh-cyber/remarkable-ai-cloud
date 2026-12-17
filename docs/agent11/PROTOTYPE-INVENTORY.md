# Synthetic Prototype Inventory and Test Results (Agent 11, PART P)

**Status:** EXPERIMENTAL research code · **Created:** 2026-12-15
All prototypes are isolated in `prototypes/agent11/`, dependency-free, deterministic, bounded, synthetic-only. They import nothing from `src/` and nothing in `src/` imports them (tested). They perform no network, filesystem, device or model access. **They are not production modules and do not compete with any agent's implementation.**

## 1. Inventory

| # | Requested demonstration | File | Key API | Bounds |
|---|---|---|---|---|
| 1 | Notebook keyword search | `notebookSearch.ts` | `NotebookSearchIndex.search(q, scope, 'keyword')` | 5,000 records, 500 blocks/record, 200k chars, query 256 chars/16 terms, 50 results |
| 2 | Notebook topic search | `notebookSearch.ts` | `search(q, scope, 'topic')`, `TOPIC_LEXICON`, formula mode | as above |
| 3 | Incremental index updates | `notebookSearch.ts` | `upsert()` → added/updated/unchanged | as above |
| 4 | Deleted-page index removal | `notebookSearch.ts` | `removePage`, `removeNotebook`, `reconcileNotebook` | — |
| 5 | Template parameter validation | `templates.ts` | `validateTemplateRequest`, `layoutTemplate` | 20 pages, 600 primitives/page, title 60 chars |
| 6 | Equals-sign classification | `equalsClassifier.ts` | `classifyLine`, `decideEqualsAssistance` | 300 chars/line |
| 7 | Scoped variable tracking | `variables.ts` (+ `expression.ts`) | `SymbolTable.build(notebook, lines, 'page'|'notebook')` | 400 lines, 200 symbols, 16 versions; expr 300 chars, depth 24, 400 nodes |
| 8 | Expression dependency graphs | `dependencyGraph.ts` | `buildGraph`, `evaluateAll` | 200 nodes, 1,000 edges |
| 9 | Circular dependency detection | `dependencyGraph.ts` | `findCycles` (Tarjan) | — |
| 10 | Bounded incremental recalculation | `dependencyGraph.ts` | `proposeRecalculation`, `decideRecalculation` | 64 recomputed nodes, 20,000 operations |
| 11 | Context selection with attribution | `contextSelection.ts` | `selectContext(question, candidates, grant)` | 500 candidates, 24 selected, 6,000 chars |
| 12 | External interface validation | `integrationEnvelope.ts` | `validateEnvelope`, `IntegrationGateway` | payload 8,000 chars, 50 items, grant ≤ 30 days, 10,000 dedupe keys |
| — | Shared helpers | `common.ts` | `PrototypeError`, `fnv1a` (non-cryptographic, duplicate detection only) | — |

Fixtures: `tests/fixtures/agent11/syntheticNotebooks.ts` (invented notebooks `nb_syn_*`, pages `pg_syn_*`, the `m = 5 kg / a = 3 m/s² / F = ma / F = 15 N` example, context candidates including an injection attempt and an unauthorized notebook).

## 2. Test results

Command: `node --test --test-concurrency=1 "tests/research/agent11/*.test.ts"`

| Runtime | Tests | Pass | Fail |
|---|---|---|---|
| Node 24.22.3 (cloud container) | 49 | 49 | 0 |
| Node 22.23.5 (cloud container default) | 49 | 49 | 0 |
| Node 26 (project target) | not available in the cloud image — **not run** | — | — |

Suites: F06 keyword (5), topic/formula (3), incremental/deletion (3), bounds (3); F12 (3); F14 (8); F16 (6); context (7); F07 (3); integrations (6); isolation (2) — 49 tests including invalid-input, bound and fail-closed cases.

Full repository suite in this container (for context, not caused by Agent 11): 743 baseline tests on `main` with 100 pre-existing failures in Agent 1's Windows-specific storage/export tests; the Agent 11 tests add 49 passing tests and change no existing file.

## 3. Cloud measurements (search prototype) — not laptop figures

| Pages | Build | Heap | Query avg | Single-page update |
|---|---|---|---|---|
| 500 | 0.12 s | +11 MB | 14 ms | 3 ms |
| 2,000 | 0.33 s | +32 MB | 55 ms | 13 ms |
| 5,000 | 0.72 s | +63 MB | 155 ms | 42 ms |

Worst-case synthetic corpus (20-word vocabulary → very long posting lists). Script kept out of the repository (scratch only); reproducible from the description.

## 4. Known prototype limitations

- Tokenizer/stemmer are deliberately tiny (English only, suffix stripping).
- Formula normalization covers a LaTeX subset; implicit multiplication heuristic applies to 2–3-letter runs.
- `x1` tokenizes as `x·1`; subscripts must be written `x_1` (handwriting recognizers typically emit subscripts explicitly).
- Unit table is a synthetic subset; production must use Agent 3's units.
- Demo evaluator is floating point; production must use Agent 3's exact engine.
- Injection patterns are heuristic (S6-E02 shows such lists are incomplete); isolation, not detection, is the real defence.
- `fnv1a` is not a security hash.

## 5. F11.2 additions (2026-12-15)

Sections 1–4 above are F11.1 history and are preserved. All F11.1 prototypes remain. Two small fixes were made to them and are recorded in [`MATH-INTELLIGENCE-V2.md`](MATH-INTELLIGENCE-V2.md): left-side Greek/subscript normalization in `variables.ts`, and LaTeX `v_{0}` in `expression.ts`.

| Part | File | Key API | Bounds | Tests |
|---|---|---|---|---|
| A search | `searchV2.ts` (+ `tests/fixtures/agent11/syntheticCorpus.ts`, `research/agent11/bench/searchBenchmark.ts`) | `SearchIndexV2.optIn/upsert/removePage/reconcile/clear/rebuild/search(q, filters, mode)` | 20,000 records, 6,000,000 postings (lowerable), 500 opted-in notebooks, query 256 chars / 16 terms / 8 phrase terms, 50 results, 160-char excerpts | `searchV2.test.ts` 18 |
| B templates | `templatesV2.ts` | `buildTemplate2`, `validateTemplate2`, `toSvg`, `toPdfContent`, `contentBytes` | 20 pages, 2,500 primitives/page, title 60 chars ASCII, no command words | `templatesV2.test.ts` 9 |
| C variables | `variableIntelligence.ts` | `buildVariableReport`, `reportToContext`, `looksLikeProse`, `PROVISIONAL_THRESHOLDS` | inherits 400 lines / 200 symbols; ≤ 3 alternatives per line | `mathIntelligenceV2.test.ts` 6 |
| D equals | `equalsClassifierV2.ts` | `classifyLineV2`, `decideEqualsAssistanceV2`, `NEVER_AUTOMATIC` | 300 chars/line | `mathIntelligenceV2.test.ts` 5 |
| E recalculation | `recalcWorkflow.ts` | `RecalculationWorkflow.detect/preview/approve/deliver/cancel/onLock` | 32 open proposals, 15-min TTL, 1,000 audit entries | `mathIntelligenceV2.test.ts` 4 |
| F annotated copies | `annotatedCopy.ts` (+ `tests/fixtures/agent11/annotatedPages.ts`) | `layoutAnnotatedCopy`, `annotatedToSvg`, `wrap` | 2,000 ink boxes, 40 items, 6,000 chars, 8 continuation pages, page 200–1200 × 200–1600 pt | `annotatedCopy.test.ts` 6 |
| G context | `contextGrantsV2.ts` | `GrantRegistry`, `retrieveWiderContext`, `revalidate`, `contextToPromptSection` | ≤ 5 extra notebooks, TTL ≤ 30 min, ≤ 5 uses, 12 items / 3,000 chars | `contextGrantsV2.test.ts` 5 |
| H integrations | `integrationGatewayV2.ts` | `IntegrationGatewayV2.grant/draft/approveItem/release/flush/receive/snapshot/restore`, `negotiateVersion` | 50 draft items, 100 outbox, 5 attempts, 24 h envelope TTL, 10,000 seen keys | `integrationGatewayV2.test.ts` 7 |

**Visual examples:** `docs/agent11/examples/templates/` (14 SVG) and `docs/agent11/examples/annotated/` (6 SVG). Tests check that the committed files equal regenerated output. They were generated by a throw-away script outside the repository, because Agent 11 areas hold no file-writing code.

### F11.2 test results

| Runtime | Tests | Pass | Fail |
|---|---|---|---|
| Node 24.22.3 (cloud container) | 109 (49 F11.1 + 60 F11.2) | 109 | 0 |
| Node 22.23.5 (cloud container default) | 109 | 109 | 0 |
| Node 26 (project target) | not available — **not run** | — | — |
| Full repository suite, Node 24 | 852 | 740 | 100 (pre-existing Agent 1 Windows storage/export tests; same as baseline 743/631/100/12 plus Agent 11's 109) |

### F11.2 cloud measurements [M-cloud] (4 vCPU, Node 24) — not laptop figures

Search v2 at 10,000 pages:
- build 1.9 s; heap 165 MB;
- keyword query 11/13 ms (median/p95); phrase 1.7/2.4 ms; formula 14/16 ms;
- single-page update 1.0 ms; rebuild 1.6 s.

Full table: [`research/agent11/results/search-benchmark-2026-12-15.md`](../../research/agent11/results/search-benchmark-2026-12-15.md). The F11.1 search (section 3) averaged 155 ms per query at 5,000 pages; search v2 measures 6.5 ms median on a different synthetic corpus, so the comparison is indicative only.

Annotated-copy layout takes 1–4 ms per page.

## 6. F11.3 additions (2026-12-15)

Sections 1–5 are preserved. `searchV2.ts` gained backward-compatible extensions (`raw` mode, `extraMathTerms`, `records`, `optedInNotebooks`, `indexedSnapshot`); all F11.2 tests still pass.

| Part | File | Key API | Tests |
|---|---|---|---|
| B search | `formulaEquivalence.ts`, `searchV3.ts`; benches `searchBenchmarkV3.ts`, `sqliteComparison.ts` | `SearchServiceV3.search/moveToFolder/rekeyNotebook/deleteNotebook/snapshot/recover/startRebuild/stepRebuild/resumeRebuild/commitRebuild`; memory budget (default 50 MiB, 120 B/posting), 64-entry LRU | `searchV3.test.ts` 21 |
| D templates | `templatesV3.ts` | `assessPrintedText`, `buildTemplate3`, `resolvePrintedPageId`, `rendererCompatibility` | `templatesV3.test.ts` 12 |
| E–F variables, equals | `mathIntelligenceV3.ts` | `normalizeNotationV3`, `analyzeVariablesV3`, `classifyDerivation`, `decideEqualsV3` | `mathIntelligenceV3.test.ts` 27 (shared with G) |
| G recalculation | `recalcV3.ts` | `RecalculationWorkflowV3.propose/preview/approve/deliver/cancel/onEpochChange/snapshot/restore` | (in the 27 above) |
| H annotated copies | `annotatedCopyV3.ts` | `pageTransform`, `planAnnotatedCopyV3`, `BackgroundImportRequest` | `annotatedCopyV3.test.ts` 11 |
| I context | `contextGrantsV3.ts` | `GrantRegistryV3`, `retrieveContextV3`, `finalizeForSubmission` | `contextIntegrationV3.test.ts` 19 (shared with J) |
| J integrations | `integrationGatewayV3.ts` | gateway v3 states, write-ahead revocation, ambiguous-delivery probes | (in the 19 above) |

### F11.3 test results

| Runtime | Tests | Pass | Fail |
|---|---|---|---|
| Node 24.22.3 (cloud) | 199 (109 earlier + 90 F11.3) | 199 | 0 |
| Node 22.23.5 (cloud) | 199 | 199 | 0 |
| Node 26 (target) | not available — **not run** | — | — |
| Full repository suite, Node 24 | 942 | 830 | 100 — identities identical to `main` (743/631/100/12); pre-existing Agent 1 Windows-dependent tests |

Cloud measurements: [search-benchmark-v3](../../research/agent11/results/search-benchmark-v3-2026-12-15.md). None are Windows measurements.
