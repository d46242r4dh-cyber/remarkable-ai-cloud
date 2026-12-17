# Cross-Agent Handoffs — F11.3 (Agent 11)

**Created:** 2026-12-15 · Earlier handoffs preserved ([F11.1](CROSS-AGENT-HANDOFFS.md), [F11.2](CROSS-AGENT-HANDOFFS-F11.2.md)). All handoffs go through ChatGPT and the owner. No shared contract or other agent's file was modified. Branch heads reviewed are in [`BRANCH-REFRESH-F11.3.md`](../../research/agent11/BRANCH-REFRESH-F11.3.md).

## Agent 1 (recommendations to the owner only; no direction given)
- No B2 export evidence found at `be2bd55`. F01–F30 physical columns stay blocked on export/upload authorisation.
- Search, recalculation and annotated copies need a stable notebook/page identity from export; Agent 5's HMAC `pageKey` is assumed.
- Storage: a single SQLite file per installation is proposed (SQLITE-ARCHITECTURE-F11.3); Agent 1 production storage is not touched.

## Agent 2 — renderer, recognition, context
- **Background-page import proposal** `bg-import-0.1-proposal` (ANNOTATED-PAGE-COPIES-V3): dimensions, crop → rotation → fit transform, clipping, source identity, fail closed on revision mismatch.
- Templates v3 fit renderer limits (447.3×596.4 pt, 40 pages, 4 MB); please confirm printed-mask and page-id footer handling.
- No context-grant API exists (C-6); `finalizeForSubmission` shows the gate a submission path needs.

## Agent 3 — academic engine (authoritative)
- Request a variable-environment export (C-7) so v3 analysis can defer to the engine.
- Review v3 unit table, `classifyDerivation`, domain checks. Simultaneous equations are systems, not conflicts (R9-X02 adopted).

## Agent 4 — learning and storage
- Unified storage strategy: search index, learning memory and ledgers in one store with namespaces and per-namespace limits; please confirm.

## Agent 5 — contracts (proposals only)
- Search index P2 namespace keyed by `pageKey` (OD-12) with tombstones; schema v1 in SQLITE-ARCHITECTURE-F11.3.
- Recalculation approval record `{proposalId, sourceRevision, activationEpoch, approvedBy}`; delivery as `annotated-v1`.
- Context grant v3 fields (expiry, uses, epoch, revocation intent); integration gateway v3 states and write-ahead revocation.
- Background import request shape for Agent 2.

## Agent 6 and Agent 9
- See [VERIFICATION-REQUESTS-F11.3](VERIFICATION-REQUESTS-F11.3.md): twelve areas, none resolved.

## Agent 7 — resources
- Run `research/agent11/bench/searchBenchmarkV3.ts` (100–10,000 pages, 50 MiB budget) and `sqliteComparison.ts` on Windows. Cloud numbers are not Windows numbers. `BYTES_PER_POSTING_MEASURED = 120` should be re-measured.

## Agent 8 — recognition datasets
- Replace raw per-class thresholds (C-5); add Greek/subscript, scientific-notation and biology-term samples.

## Agent 10 — experience designs
- Twelve v3 template kinds and T3-1 (title "Physics problems") for design review; printed text must pass `assessPrintedText`.
