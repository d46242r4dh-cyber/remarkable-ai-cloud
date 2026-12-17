# Agent 11 — Integration Readiness (2026-12-15)

Working-software pass. No new features, no shared-contract change, no merge, no tablet, no dependency.
ANSWER remains the only trigger; automatic recalculation and external integrations stay disabled.

> **Update 2026-12-15:** the template ink mask is **blocked from production integration** (owner decision). It can
> hide or delete student ink, including a handwritten LOCK AI on a template page. See
> [handoffs/README.md](handoffs/README.md#template-ink-filter-blocked-from-production-integration). Statements below
> about the mask describe the state at `5c8549e`.

> **Update 2026-12-15 (native notebooks):** heads refreshed:
>
> | Agent | Head |
> |---|---|
> | 1 | `8cc92cc` (on top of E3c-R `8c838ea`) |
> | 2 | `4fa4b2a` (`PageReading` path) |
> | 3 | `1d53908` |
> | 5 | `4a39405` |
> | 6 | `9fa979a` |
> | 8 | `ee909b9` |
>
> E2 physical PDF retrieval succeeded. Recognition of real handwriting from the PDF reached only 44.4 % (outlines only,
> newest-first order). The working path is now **native pen strokes**: see
> [NATIVE-NOTEBOOK-COMPATIBILITY.md](NATIVE-NOTEBOOK-COMPATIBILITY.md). On that path the template-ink filter is not
> needed. The table below reflects the earlier heads.

## Heads used

| Agent | Branch | Head |
|---|---|---|
| 1 | `agent1/b1-b2-preparation` | `34d64f4` (E3a extraction, schema `a1-002-draft-1`) |
| 2 | `claude/hopeful-hypatia-airb3y` | `a945a1b` (P1e: overlay primitives, context, renderer) |
| 3 | `claude/gracious-franklin-mu1roc` | `2f434ef` (Batch 4: handwritten variables, recalculation proposals) |
| 4 | `claude/cool-johnson-gv6yvt` | `04e8bb6` |
| 5 | `claude/laughing-carson-w2zon4` | `4aec434` (I7 staged integration sequence) |
| 6 | `claude/gracious-ptolemy-diqzze` | `3057d02` (S5: no open finding against Agent 11) |
| 7 | `claude/beautiful-hawking-43ub15` | `ffd5964` |
| 8 | `claude/eloquent-feynman-1tsz2b` | `fbb4bd9` |
| 9 | `claude/eager-meitner-t259yf` | `98d3557` (31 tests on A11 v2: all pass, observations J-O1..J-O4, no defects) |
| 10 | `claude/friendly-fermi-u5mlzi` | `b46a97e` |
| main | `main` | `ed69d20` |

Shared contracts (`src/contracts`) and `src/errors.ts` are identical on main, A1, A2 and A3.

## What integrates now (adapter: `prototypes/agent11/integrationAdapters.ts`)

| Component | Connects to | Status in the combined tree |
|---|---|---|
| Templates v3 (F07, F05, F29…) | A2 `writePdf` (fonts F1/F2), read back by A1 `extractNotebook` | 12/12 kinds render within A2 limits; page count and size preserved |
| Template ink mask (`withoutTemplateInk`) | A1 `PageExtraction` | **Defect found and fixed:** A1 reads template rules, grids and boxes as ink (e.g. 441 units on a blank math page). After the mask every blank template has 0 units, regions, words; handwriting inside boxes or across rules is kept. **Blocked since 2026-12-15:** it deletes some student ink and damages words and regions (see handoffs) |
| Annotated copies v3 (F15 interim) | A1 extraction → A11 plan → A2 `renderOverlayPdf` | Accepted by A2 `overlayProblems` with A2 font metrics; A1 reads the result back. No background (A2 has none): source regions drawn as A2 handwriting placeholders |
| Question region | A2 `extractContext` (ANSWER event) | Question box from the ANSWER event's question blocks only |
| Search v3 (F06) | shared `RecognitionResult` (validated by `isRecognitionResult`) | Indexed with citations, permissions, opt-in; `unidentified` page keys and non-opted-in notebooks refused per page |
| Variables / equals / recalculation | **Agent 3** `analyzeVariables`, `proposeRecalculation` | Agent 11 engines are **not** integrated: Agent 3 now covers them. A3 meets the A11 requirements tested (conflicts kept, corrections with history, circular/missing block, Greek/subscripts, trailing `=` never delivered, recalculation is a non-delivering proposal) |

Not integrated (needs owner approval or another agent's change): wider context (A2 `extractContext` is single-export by design), integration gateway (disabled), search persistence (no `search` store namespace: OD-12), page backgrounds (A2).

## Minimum changes by others (requests, not done here)

1. **Agent 1 (blocked since 2026-12-15; do not do this until the conditions in the handoffs are met):** call `withoutTemplateInk` (or accept an equivalent ignore list in `ExtractionOptions`) when a page carries a bridge template page id; keep `size` in pt/top-left (the adapter refuses anything else).
2. **Agent 2:** a caller of `renderOverlayPdf` for annotated copies inside delivery (I7 stage 8); optionally a page-background import (owner decision).
3. **Agent 5:** OD-12 `search` namespace (or a derived-file class) so the index survives restarts; until then it is rebuilt from stored recognition results.
4. **Agent 1 CLI (owner-approved):** a `search` command calling `SearchServiceV3` over the indexed recognition results.

## Tests

- `tests/research/agent11/integrationAdapters.test.ts` (13): against main's shared contracts; run on this branch.
- `tests/research/agent11/integrationCombined.test.ts` (12): against the real A1/A2/A3 modules; **skipped** on this branch, run in a disposable tree:
  ```
  git worktree add --detach <scratch> claude/upbeat-ritchie-i1tds2
  cd <scratch>
  git checkout origin/claude/hopeful-hypatia-airb3y -- src
  git checkout origin/agent1/b1-b2-preparation -- src/extraction tests/fixtures
  git checkout origin/claude/gracious-franklin-mu1roc -- src/subjects
  node --test tests/research/agent11/integration*.test.ts     # nothing is committed from this tree
  ```
- Results (Node 24, cloud): combined tree 224/224 Agent 11 tests; branch 212 pass / 12 skipped (Node 24 and 22); full suite 967 / 843 / 100 / 24, failures identical by identity to main (Agent 1 Windows-dependent). Negative control: disabling the mask fails the combined template test.

## Shortest path to working functionality

1. **Annotated answer copies:** A1 export → A1 E3a → template mask (blocked; blank pages only until it is unblocked) → A2 recognition → A2 `extractContext` (ANSWER) → A3 solve → A11 plan → A2 `renderOverlayPdf` → A2 delivery. Only missing link: the A2 delivery call (I7 stage 8–9).
2. **Templates:** A11 `buildTemplate3` → A2 `writePdf` → owner imports the PDF. Rendering works today in the combined tree. Masking the printed ink at recognition is blocked, so pages written on a bridge template are not production-ready.
3. **Search:** A2 recognition results → `indexRecognition` → `SearchServiceV3`; needs only a CLI entry point (A1) and, for persistence, OD-12.

**Handoffs:** exact patches for Agents 1, 2 and 5 are in [handoffs/](handoffs/README.md).
