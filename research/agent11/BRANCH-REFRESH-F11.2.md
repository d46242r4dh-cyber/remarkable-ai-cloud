# Branch inventory refresh — F11.2 (2026-12-15)

Read-only review (`git log`/`git show`) of changes since the F11.1 review ([REVIEWED-BRANCHES.md](REVIEWED-BRANCHES.md), preserved). Condensed; the cited files are authoritative.

| Agent | Branch | F11.1 head → F11.2 head |
|---|---|---|
| 1 | `agent1/b1-b2-preparation` | `eb15e33` → `be2bd55` |
| 2 | `claude/hopeful-hypatia-airb3y` | `de97539` → `3157df8` |
| 3 | `claude/gracious-franklin-mu1roc` | `bbc0087` → `03a3231` |
| 4 | `claude/cool-johnson-gv6yvt` | `06c240d` → `0b4ae66` |
| 5 | `claude/laughing-carson-w2zon4` | `79499b5` → `3821dcb` |
| 6 | `claude/gracious-ptolemy-diqzze` | `4145f5e` → `fee2c9f` |
| 7 | `claude/beautiful-hawking-43ub15` | `c4dfe51` → `ed7ca0b` |
| 8 | `claude/eloquent-feynman-1tsz2b` | `88bef2d` → `f6d0940` |
| 9 | `claude/eager-meitner-t259yf` | `5377714` → `a6ec2e0` |
| 10 | `claude/friendly-fermi-u5mlzi` | `7564e67` (unchanged) |
| `main` | | `ed69d20` (unchanged) |

## Physical evidence (Agent 1) — the only physical results in the project
- **B1 completed 2026-12-14**, 4 of 4 requests: root listing, identifier lookup, E1 `nested-listing-trailing-slash` (verified for one empty top-level folder, depth 1). Firmware and counts are kept in Agent 1's ignored local notes only.
- Network guard production templates: `listRoot`, `listFolderCandidateTrailingSlash`; `PHYSICAL_EXPERIMENTS_ENABLED = false`; download enabled only for the gated `pdf-download` experiment policy; no upload endpoint.
- E2 (PDF download, 6 requests) prepared in `docs/E2-PROCEDURE.md`, **not authorized**. `PRODUCTION_STORAGE_ENABLED = false`.
- **Export-format evidence: none yet.** No PDF has been downloaded programmatically.

## Agent 2
- Renderer API (`src/output/compose/index.ts`): `renderResponsePdf(ComposedResponse)`, `writePdf(contents, title)`, `pdfString`, `PAGE_WIDTH = 447.3`, `PAGE_HEIGHT = 596.4`, `MAX_PAGES = 40`; `MAX_PDF_BYTES = 4_000_000` in render.ts. Page resources hold fonts F1–F5 only — **no image/XObject embedding**. `num()` now clamps ±1e6 (S6-H01).
- Context P1d: `QuestionType`; `earlier-page` provenance on values; `correction:` resolves a conflict; `ambiguous-symbol` clarification (`m_1`/`m_2`); `unitIssue` for simple products/quotients; no grant/selection API, no cross-notebook context.
- `untrusted.ts`: invisible-character stripping, NFKC shadow, `TOKEN_PATTERNS`, `ROLE_PREFIX`, bracket swapping (S6-E02).
- Contract proposals P-1…P-13; P-10 recognition `alternatives` (≤ 3) + `struck`, `region`, `recognizer`.
- `src/recognition/regions.ts` detects `=` pairs and fraction bars.

## Agent 3
- **D-07 fixed:** `stripTrailingEquals(t)` (`src/subjects/math/engine.ts`) removes one final `=` (optionally `?`); `=`, `= =`, `1 + =` refused.
- `parseFinalAnswer`/`checkFinalAnswer`; `shared/evidence.ts` (`EvidenceLabel` incl. `verified-exact`), `shared/recognition.ts` (`prepareRecognized`, confusable list incl. `-`/`=`), `shared/visual.ts` (`graphSpec`, `diagramSpec`, `VISUAL_SPEC_VERSION`).
- **No exported variable-environment/binding API** yet. Units remain in physics (`normalizeUnits`, `analyzeChange`).

## Agent 4
- Batch 3: `authorization.ts`, `courses.ts`, `mastery.ts`, `planner.ts`, `practiceSets.ts`, `presentation.ts`, `contractAdapters.ts`; `fitContextBudget` refuses `input-too-large`. No search/grant work.

## Agent 5 (mentions Agent 11)
- `docs/agent5/I4-AGENT11-ASSESSMENT.md` reviewed Agent 11 at `4f42e75`: no Agent 11 area blocks the first arithmetic prototype; search needs P3 `pageId` and a P2 namespace; templates → proposed P1 extension `TemplateDocument`; variables → P5 optional source-tagged `variables` list on `AnswerRequest`; recalculation → new activation source (P4 extension + owner approval); integrations → no contract work until the owner sets scope; recommends adopting the P3 identity fixture `tests/fixtures/agent5/contracts/identity.ts` instead of FNV hashes.
- `I5-CONTRACT-P3-P2.md`: delivery forms `responseId(ledgerKey + '|form:' + form)` (e.g. `annotated-v1`, from A11 ND-4); automatic equals trigger has its own `kind: 'EQUALS'` and never shares ledger keys with ANSWER; `requestKey = responseId` from `ledgerKey` only.
- Owner decisions OD-1…OD-6 (OD-6: `num_ctx` 4096, input budget 3,520 tokens, over-budget refused).
- None of `ContextGrant`, `definitions?`, integration envelope has been adopted.

## Agent 6
- `S3-CAPABILITY-BOUNDARY.md`: Agent 11 paths `prototypes/agent11`, `research/agent11` — **no network, no shell** (enforced by `tests/security/agent6/repository.test.ts`). Agent 11 benchmark uses `node:crypto` only (hashing), no network/shell/filesystem writes.
- New: S6-K06 (privacy scan gaps: lower-case/Linux home paths, JWT/Bearer tokens); Ollama review O-01…O-44. No search/context/integration gate yet.

## Agent 7
- `benchmarks/agent7/compare.ts` (noise rule ≥ 25 % and ≥ 1 ms; output digests); resilience suites with retained-memory thresholds; `lib.ts` helpers (`liveBytes`, `median`, …). Reported "no remote branch found" for Agent 11 at its review time.

## Agent 8 (requests to Agent 11, `ADVANCED-RECOGNITION-REQUIREMENTS.md`)
- Replace raw thresholds (0.6, 0.85) with per-class calibrated thresholds; add `ambiguityClass` to line inputs and block bindings on result-changing alternatives (1/l, 5/S, 0/O, m/M); reuse `tests/fixtures/agent8/mathAmbiguity.json` as negative inputs (not on Agent 11's branch — referenced, not copied); index alternatives as secondary search terms; template id travels with the page (grid lines misread as minus/fraction bars); cross-page references need `derivedComplete` coverage; context never carries command eligibility; native notebooks never modified.

## Agent 9
- Harness APIs: `support.ts` (`prng`, `property`, seed `R9_SEED`), `oracle.ts`, `faults.ts` (`faultyStore`, `scriptedUploadPort`, `scriptedLlm`). Baseline row "A11 | 792 | 680 | 100 | 12 | 0 new failures".
