# Advanced Notebook Context — Architecture Research (Agent 11, PART I)

**Status:** Research + isolated prototype · **Created:** 2026-12-15
**Prototype:** [`prototypes/agent11/contextSelection.ts`](../../prototypes/agent11/contextSelection.ts) · tests in [`contextTemplatesIntegration.test.ts`](../../tests/research/agent11/contextTemplatesIntegration.test.ts)
**Relation to production:** Agent 2 owns context (`src/context/`), which today allows only the same export (rest of page + ≤ 2 earlier pages, 60 blocks / 6,000 chars; `ContextIsolationError` otherwise). This research does **not** propose relaxing that default. It describes how a wider context could later be added behind explicit grants.

## 1. Context sources considered

| Source | Value | Risk | Default |
|---|---|---|---|
| Same page above `ANSWER` (question) | essential | — | on (Agent 2) |
| Rest of page, earlier pages (same export) | high | low | on (Agent 2) |
| Previous AI responses in the notebook | continuity ("as explained before") | model output re-enters the prompt (self-reinforcing errors, hint leakage S6-E06) | **off**; per-notebook setting |
| Relevant definitions (F14 symbol table) | high for maths/physics | stale/conflicting values | on within page scope; notebook scope opt-in |
| Earlier mathematical work, formulas | medium | volume | via search (F06) when granted |
| Biology terminology / class notes (F30) | high | must be labelled course material | per-course opt-in |
| Cross-notebook references | medium | unrelated private information | **off**; per-request grant naming notebooks |
| Learning memory (Agent 4) | tutoring strategy only (topic ids, outcomes) | profiling | only when learning memory is enabled; never raw text |
| Long-running projects | high | volume, staleness | future: project = explicit set of notebooks |

## 2. Selection pipeline (prototype)

1. **Scope filter first** (before any scoring): drop every candidate the grant does not cover. Exam mode → same page only. Counts of excluded items are reported; content is never inspected.
2. **Quarantine** instruction-like text (patterns for "ignore previous instructions", role/tool tokens such as `<|…|>`, `[INST]`, export/unlock requests). Quarantined blocks are **not** sent; they are reported to the user as "text that looks like an instruction was not used". The list is heuristic — the real defence is that notebook text is wrapped as data and has no path to tools or policy (A2 `<<<NOTEBOOK_DATA…>>>`, A6 §E).
3. **Flags:** `uncertain` (confidence < 0.6, down-weighted ×0.3), `conflicting-definition`, `stale-definition` (older of conflicting values, ×0.5).
4. **Relevance score:** source weight × (1 + query-term overlap + 2 × "defines a symbol used in the question"). Candidates with no overlap from other pages are dropped.
5. **Budget:** ≤ 24 items, ≤ 6,000 chars total, ≤ 1,500 per item (aligned with Agent 2's qwen profile and A5 budgets); deterministic tie-breaking.
6. **Attribution:** every item carries "notebook <key>, page <n> (<source>)"; the composer must show course material vs general knowledge (F30, A5 P1 `Provenance`).

## 3. Grant model

```
ContextGrant {
  requestNotebook            // always the notebook containing ANSWER
  extraNotebooks[]           // explicit, per request (default empty)
  allowPreviousResponses     // per-notebook setting (default false)
  allowClassNotes            // per-course setting (default false)
  learningMemoryEnabled      // mirrors Agent 4 opt-in (default false)
  examMode                   // from lock state
}
```

How a user would grant cross-notebook context (UX for Agent 10/owner): a PC-side "linked notebooks" setting per notebook, or a future handwritten reference recognized by Agent 2 (e.g. "see Physics notebook p.3") that produces a **clarification**, never an automatic grant.

## 4. Evaluation against the assignment criteria

| Criterion | Treatment |
|---|---|
| Relevance | lexical overlap + definition use; semantic relevance only with F06 R5 embeddings |
| Source attribution | mandatory per item |
| Context size | hard char/item caps; model context 4,096 tokens (A2 profile) |
| Privacy | scope filter before scoring; ungranted notebooks never read |
| Notebook permissions | per-request grant; search hits do not grant |
| Learning-memory settings | separate switch; memory provides topic ids, not text |
| Recognition confidence | flags and down-weighting; uncertain material in the question → Agent 2 clarification |
| Stale information | stale flag for superseded definitions; previous responses older than the question's edits should be marked |
| Conflicting information | flagged; Agent 2 clarification rule ("latest wins" never assumed) |
| Prompt injection | quarantine + data wrapping + no tools (defence in depth; A6 S6-E02 shows token lists are incomplete) |

## 5. Recommendations

- Agent 2: keep same-export isolation as the default; consider an additive `ContextGrant` input later; extend `neutralize` per S6-E02 and quarantine (not just neutralize) instruction-like blocks from other pages.
- Agent 4: expose learning memory to context only as topic ids/mastery levels; never question text.
- Agent 5: contract proposal for `AnswerRequest.context[].source` to add `'previous-response' | 'other-notebook' | 'learning-memory'` and an attribution field (additive).
- Agent 6: review the grant model and quarantine behaviour (new requirement CR-1..CR-5 in [ADVANCED-SECURITY-REQUIREMENTS.md](ADVANCED-SECURITY-REQUIREMENTS.md)).
