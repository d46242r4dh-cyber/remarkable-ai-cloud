# Cross-Agent Handoffs from Agent 11 — F11.2 (PART J)

**Created:** 2026-12-15 · The F11.1 handoffs ([`CROSS-AGENT-HANDOFFS.md`](CROSS-AGENT-HANDOFFS.md)) are preserved. This file adds what F11.2 produced and what each agent's current branch shows ([`BRANCH-REFRESH-F11.2.md`](../../research/agent11/BRANCH-REFRESH-F11.2.md)).
**Rules:**
- Agent 11 changed no other agent's files, production code or shared contracts.
- Every item below is a proposal.
- Recommendations for Agent 1 go **through ChatGPT and the owner only**.

## Agent 1 — export format evidence and physical feasibility (via ChatGPT and the owner)

1. **Export format is now the main blocker** for annotated copies (F15), template-aware recognition (F07) and search over real pages (F06). Wanted from the already-prepared E2 (only if the owner authorizes it):
   - page size in points;
   - vector vs raster;
   - whether template ink is included and distinguishable;
   - whether annotations on imported PDFs are flattened (official evidence was not found, C9).
2. Upload path (B3) gates delivery of templates, response PDFs and annotated copies.
3. Storage: search v2 would need a private index location owned by Agent 1's storage module. `node:sqlite` plus FTS5 availability on the owner's Node 26 for Windows is **unverified** ([SQLite proposal §3.1](SEARCH-V2-AND-SQLITE-PROPOSAL.md)).
4. Corrections for the record:
   - The official SDK examples show an rM 2 (the SDK is not Paper-Pro-only).
   - "USB web interface works only over the cable" is not officially confirmed.
   - No source mentions firmware 3.30.

## Agent 2 — rendering, recognition and context

- **Rendering:**
  - `templatesV2.toPdfContent()` emits content-stream operators only, so it fits the fonts-only writer. Agent 2 should decide whether templates are composed through `writePdf`.
  - Check the font names `/F1` and `/F2` against Agent 2's F1–F5.
- **Annotated copies:**
  - The layout input/output shape is in [`ANNOTATED-PAGE-COPIES.md`](ANNOTATED-PAGE-COPIES.md).
  - Decisions needed: PDF page background import (a Form XObject, which is not supported today), and a "generated" style token (gray 0.35, dashed frame).
- **Recognition:** printed template text must not trigger commands. Templates avoid command words, but the activation detector should also ignore known template text and footer ids (finding T-1).
- **Context:**
  - `ContextGrant`, retrieval and `revalidate()` before submission ([`CONTEXT-AND-INTEGRATIONS-V2.md`](CONTEXT-AND-INTEGRATIONS-V2.md)).
  - The prompt section marks excerpts as untrusted data, with citations and conflict notes.
- **Variables:** `reportToContext()` lines carry numbers only for usable values. The prose guard complements `untrusted.ts`.

## Agent 3 — variables and mathematical interpretation

- There is still no exported variable-environment API. `buildVariableReport()` is a candidate input shape: status, value only when usable, dimension, provenance, alternatives.
- The prototype's `demoEvaluator` is a stand-in; production must call Agent 3's engine.
- Requested:
  1. A pure function that evaluates an expression given an environment of (value, SI dimension).
  2. A dimension-mismatch error code.
  3. Agreement on Greek and subscript canonical names (`theta`, `v_0`); Agent 11 found and fixed a left/right normalization mismatch in its own prototype.
- Equals: Agent 3's D-07 `stripTrailingEquals` agrees with classifier v2 (`= =` refused; `repeated-equals` category). Chemistry lines (`2H2 + O2 =`) should not reach the arithmetic engine.

## Agent 4 — templates and study tools

- Twelve academic templates ([`ACADEMIC-TEMPLATES-V2.md`](ACADEMIC-TEMPLATES-V2.md)): exam revision tracker, practice paper with marking key, flashcards with duplex backs, daily planner, formula sheet. These are candidates for Agent 4's planner and practice outputs (blank layouts; Agent 4 owns content).
- Search v2 source and date filters could serve class-note awareness (F30) once storage exists.

## Agent 5 — integration contracts

| Proposal | Contract package |
|---|---|
| `TemplateDocument` fields: kind, version, templateId, params, page regions, recognitionHints | P1 |
| Search index as a namespace keyed by `pageId`, with tombstones and the opt-in registry | P2/P3 |
| Form `annotated-v1` placements in provenance; recalculation delivery uses `responseId(ledgerKey + '|form:annotated-v1')` | I5 |
| Variable report as the optional `variables` list | P5 |
| `ContextGrant` with expiry, uses and lock epoch | P7 |
| Recalculation as a new activation source needing owner approval; `EQUALS` kind and namespace kept separate from ANSWER | P4 |
| Integrations: no contract work until the owner sets scope; the v2 gateway documents what such a contract would need | — |

- **Identity:** Agent 5 recommended the P3 identity fixture instead of FNV-1a. Agent 11 prototypes still use FNV-1a for synthetic ids. Adopting Agent 5's fixture is a follow-up, so a merge does not import a competing identity scheme.

## Agent 6 — privacy and security

New findings for review:
1. **T-1:** printed command words on templates.
2. **Prose guard:** instruction-like lines were becoming variable names in context.
3. **FTS query-syntax injection:** the SQLite proposal requires bridge-side tokenization and re-quoting.
4. **Integration snapshots** fail closed on corruption.
5. **Wider-context grants:** no wildcard; revocation before submission.
6. The search index is a private asset deleted by opt-out and by "delete all learning data".

Agent 11 tooling complies with S3 (no network, no shell). The benchmark uses `node:crypto` only for digests.

## Agent 7 — resources

- Benchmark script `research/agent11/bench/searchBenchmark.ts` is deterministic (seed 11, digests recorded) and follows Agent 7's labels and noise rule. **Requested:** run it on the Windows laptop when authorized. The heap was about 1.9× the engineering estimate [M-cloud].
- Annotated-copy layout takes about 2–4 ms per page [M-cloud]; template generation is sub-millisecond to a few milliseconds.

## Agent 8 — recognition research

Addressed: per-class thresholds (as **provisional placeholders** awaiting calibration), `ambiguityClass`, result-changing alternatives never substituted, `derivedComplete` coverage, template id on every page, light grid ink with recognition hints, operator ambiguity forcing `ambiguous` for `=`.

Still open:
- Calibrated values.
- `tests/fixtures/agent8/mathAmbiguity.json` (not on Agent 11's branch, so not copied).
- Indexing recognition alternatives as secondary search terms (designed, not implemented).

## Agent 9 — independent reliability verification

Please verify independently:
1. Search v2 determinism digests at 100 to 10,000 pages.
2. That no recalculation path reaches `delivered` without `approve()`.
3. That no inbound envelope activates anything.
4. Annotated-copy non-overlap under random ink layouts (a property test with `R9_SEED`).
5. That grant revocation between retrieval and submission discards context.

## Agent 10 — existing responsibilities

- Visual tokens are used as proposed (gray levels, margins, 8 pt minimum text).
- Needed from Agent 10: a "generated content" style (dashed frame, gray 0.35, "Generated" tag), delivery-form setting text (response / annotated copy / both), and a review of the 14 template SVGs and 6 annotated-copy SVGs.

## Agent 8 and Agent 10 continue their existing responsibilities. No direction is given to Agent 1.
