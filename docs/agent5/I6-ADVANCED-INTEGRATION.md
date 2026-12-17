# I6: advanced feature contract plans (Part K)

Agent 11 head reviewed: `59772f5` (F11.2 checkpoint A, search v2). The review is read-only. No other
application repository was accessed. Nothing here enables wireless contact or native notebook
modification.

## 1. Review of Agent 11 `59772f5`

| Item | Finding |
|---|---|
| Search v2 prototype (`prototypes/agent11/searchV2.ts`) | Phrase, `v:` variable tokens, synonyms, filters, excerpts ≤ 160 characters, provenance, incremental indexing and reconcile, duplicate collapse, per-notebook opt-in with immediate delete on opt-out, deterministic rebuild, `INDEX_FULL` memory bound, `aiProcessingAuthorized: false` on every result. 18 tests |
| Benchmark | 10k pages ≈ 165 MB heap. Material next to the 300 MB owner start threshold when combined with recognition or a model; see §3 |
| SQLite FTS5 proposal | Not implemented. Owned by Agent 1 storage; WAL with `synchronous=FULL`; cap 256 MB or 20,000 pages; raw FTS syntax not exposed. A new dependency would need approval: **not approved** |
| Open question to Agent 5 (SEARCH-V2 §4) | Index records as a P2 namespace keyed by P3 `pageId`. Answer: yes, keyed by the I6 `pageKey` (per installation), learning class (OD-12) |

## 2. Contract-level plans

| Feature | Contract plan | Depends on | Security conditions |
|---|---|---|---|
| Notebook search (F06/F11) | Namespace `search-index`, class `learning`; key = `pageKey`; value = tokens + excerpt ≤ 160 + provenance. Opt-in per notebook; opt-out and delete-all remove the namespace entries (ST-4/ST-5) | P2 store (ST-1..ST-11), I6 identity (`pageKey`) | Results are never sent to a model unless the owner asks (`aiProcessingAuthorized: false`). Excerpts never cross notebooks without permission (R-3) |
| Academic templates | Template = a printed PDF uploaded through the normal delivery journal (J-1..J-5) as a **new** document; `origin: 'bridge-generated'` | delivery contract, I6-ACTIVATION §3 | Printed template text is never a command |
| Annotated page copies | A rendered **copy** uploaded as a new document; the original is never modified (no native writes) | delivery contract | Same as templates; the copy's own commands are excluded (bridge-generated) |
| Handwritten variables | `AnswerRequest.definitions?` (I6-CONTRACT-RECOGNITION-CONTEXT §4) | recognition alternatives, R-6 | Conflicts → clarification |
| Recalculation | `recalculationProposal` (R-7); identity = request key + input digest; delivered as a new response | delivery, R-7 | Never automatic; owner acceptance or a new ANSWER |
| Wider context | Sources `previous-response`, `other-notebook`, `learning-memory` with attribution (A11→A5-1) | R-3, R-4 | Explicit permissions; shown text only |
| AI Command Centre / JARVIS / AI Second Brain | Integration envelope v0.1 (A11 proposal): **outbound read-only export** of owner-selected, already-shown responses and search results, as files in a local folder the owner chooses. No inbound commands, no network service, no access to other applications' repositories or data | P2 export, owner selection | Disabled by default. Each export is an explicit owner action. No credentials. Nothing from another application can trigger activation |

## 3. Resource note

The owner threshold for laptop testing is to start only with ≥ 300 MB available RAM (handoff §7).

- Agent 7's thresholds (start ≥ 1,000 MB, stop < 500 MB) are stricter and stay in force for model
  runs.
- A 165 MB search index in the same process as recognition or a model must be included in Agent 7's
  admission estimate.

Recommendation: the index is built only when no model is resident, and is capped by `INDEX_FULL`.

## 4. Not authorized

The following are not authorized here:

- any implementation in production paths;
- the SQLite dependency;
- network listeners;
- contact with other AI projects;
- wireless device contact;
- firmware changes;
- native document writes.
