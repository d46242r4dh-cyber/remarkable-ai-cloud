# F06 Intelligent Notebook Search — Research (Agent 11, PART B)

**Status:** Research + isolated prototype · **Created:** 2026-12-15
**Prototype:** [`prototypes/agent11/notebookSearch.ts`](../../prototypes/agent11/notebookSearch.ts) · tests [`tests/research/agent11/notebookSearch.test.ts`](../../tests/research/agent11/notebookSearch.test.ts)
**Classification:** class 3 for keyword / topic / formula search on synthetic records; class 5 for semantic search; physically unverified (depends on export B2 and recognition).

## 1. What search needs that does not exist yet

| Prerequisite | Owner | State |
|---|---|---|
| Export of every notebook the user opts into | A1 (B2) | Unverified |
| Stable page identity across exports (not `pageIndex`) | A1 proposal A1-001 `pageKey` | Proposed; S6-B02 notes deleted pages are not reported today |
| Full-page recognition with confidence | A2 / A8 | No recognizer run |
| Persistent private index | A1 (storage, SQLite approval) | Not approved |
| Topic vocabulary | A4 `curriculum.ts` `identifyTopics` | Isolated |

**Main finding:** the expensive part of search is not the index — it is **recognizing every page** that should be searchable. Index structures are cheap (see §4). Recognition of hundreds of pages on the owner's laptop is bounded by Agent 7's estimates (CPU recognizer 0.6–2.0 GB RAM [E]; no local timing). Search must therefore be **incremental, opt-in per notebook, and scheduled as low-priority sequential work** behind the request mutex.

## 2. Capabilities and how each would work

| Capability | Mechanism | Prototype |
|---|---|---|
| Keyword search over handwriting | Recognized text → tokens → inverted index, BM25 ranking | Yes |
| Mathematical expression / formula search | Normalized formula tokens (`F=ma`, `F = m \cdot a` share a relation token `f:rel:F|a,m`) | Yes |
| Subject-based search | Metadata filter (`subject` from F18 classification) | Yes |
| Topic search | Fixed topic lexicon (later: Agent 4 curriculum graph) expands topics to terms + `topic:` tokens | Yes |
| Semantic search | Local sentence-embedding model + vector similarity (hybrid with keyword) | No — needs a model download (not authorized) |
| Across notebooks | Explicit scope list per query | Yes (empty scope = nothing) |
| Historical AI responses | `source: 'ai-response'` records indexed from **our own composed text** (no recognition needed) | Yes |
| Finding previous explanations | Search restricted to `ai-response` + topic | Yes |
| Class notes | `source: 'class-note'` (owner-supplied material, F30) | Yes |
| Related study materials | Topic search over Agent 4 study artefacts (C6) | Design only |

AI responses are the cheapest and most reliable content to index: the bridge produced the text itself, so there is no recognition uncertainty. **Recommendation:** index responses first (R3a), then opted-in notebooks (R3b).

## 3. Architecture comparison

| Option | Memory | Storage | Index time | Query latency | Incremental | Dependencies | Verdict |
|---|---|---|---|---|---|---|---|
| Linear scan of recognized text | ~text size | text only | none | grows linearly (Agent 7 F6: 980 ms at 30k entries) | trivial | none | Only for < 100 pages |
| In-memory inverted index (prototype) | ≈ 12 kB/page synthetic [cloud M] | rebuildable from stored recognition | ~0.15 ms/page [cloud M] | ms–100s of ms | yes (upsert/remove) | none | **R3 default**; rebuild at start-up |
| Persisted inverted index (JSON per notebook via `PrivateStore`) | load per scope | small | as above | as above | per-notebook rewrite | none | Good interim before SQLite; values ≤ 64 KiB per record (A5 I2) → shard |
| SQLite FTS5 | low (paged) | compact | fast | fast | native | `node:sqlite` (Node built-in, availability on Node 26 Windows to verify) or `better-sqlite3` (npm, approval) | **R3+ target** once SQLite is approved (ARCHITECTURE §8) |
| Local embeddings + vector scan | model 100–500 MB RAM [E, unverified]; vectors 384 floats × 4 B ≈ 1.5 kB/chunk | moderate | model-bound (seconds per page on CPU [E]) | ~ms for brute force ≤ 50k chunks | yes | model download (needs authorization) | R5 research only |
| Hybrid keyword + semantic | sum of above | sum | model-bound | sum | yes | as above | Long-term target for "search by meaning" |
| Metadata-only filtering | negligible | negligible | none | instant | yes | none | Always applied first (scope, subject, source, date) |

Cloud measurements of the prototype (Linux container, 4 vCPU, Node 24, synthetic pages of 240 words, deliberately tiny 20-word vocabulary = worst case for posting-list length) — **[cloud M] not the owner's laptop**:

| Pages | Build | Heap | Query (avg of 50) | Single-page update |
|---|---|---|---|---|
| 500 | 0.12 s | +11 MB | 14 ms | 3 ms |
| 2,000 | 0.33 s | +32 MB | 55 ms | 13 ms |
| 5,000 | 0.72 s | +63 MB | 155 ms | 42 ms |

Conclusion: an in-memory index for a student's realistic corpus (hundreds to a few thousand pages) fits easily inside Agent 7's application budget (≈ 3.7 GB usable [E]); it can be co-resident with the LLM. Semantic embeddings cannot be co-resident with the LLM on 4 GB VRAM and should run CPU-side, sequentially, if ever approved.

## 4. Engineering issues and answers

| Issue | Design answer |
|---|---|
| Incremental indexing | Upsert keyed by `(notebookKey, pageKey)` + content digest; unchanged digest = no-op (prototype). Trigger only after a successful export of an opted-in notebook; never export *for* search without the owner's opt-in. |
| Notebook identity stability | Use A1-001 stable `NotebookHandle` (HMAC) and `pageKey`; never `pageIndex` (insertions renumber pages). Until `pageKey` exists, index entries are keyed by snapshot and rebuilt per export (correct but slower). |
| Deleted pages | `reconcileNotebook(notebook, livePageKeys)` removes pages absent from an **authoritative** list; an unknown/failed listing must never be treated as "all deleted" (S6-B03 pattern). Prototype proves no posting survives deletion. |
| Deleted notebooks | `removeNotebook` when the listing confirms deletion **or** when the user removes the notebook from search scope. |
| Duplicate content | Content digest (whitespace/case-folded); duplicates collapse to one hit with `duplicateOf` (copied pages are common, S6-D07). |
| Recognition uncertainty | Blocks < 0.6 confidence are excluded by default and flagged `uncertain` when the user asks to include them; stored readings never "corrected". Future: index Agent 8 `alternatives?` readings with reduced weight. |
| Source attribution | Every hit carries notebook key, page key/index, block indexes and source kind; display names stay in memory only (main SECURITY: names never persisted). |
| Privacy | The index is C2/C5-class private data: private data root only; per-notebook opt-in; included in "delete everything" and per-notebook deletion; nothing synchronized. |
| Learning-memory separation | Search indexes notebook text; learning memory (Agent 4) stores topic ids and outcomes only. Search must not read learning memory, and enabling learning memory must not enable search (separate settings). |
| Query surface | PC companion first (Agent 10: PC search box). On-tablet search would need a new handwritten command (e.g. `SEARCH:`) — an owner decision and an Agent 2 activation change; results would arrive as a generated PDF. |

## 5. Scope and permission boundaries (mandatory)

1. **Search scope ≠ AI scope.** A search hit carries `aiProcessingAuthorized: false`. Sending a found page to the model requires the same explicit activation as any request, plus a per-request context grant naming that notebook ([ADVANCED-CONTEXT-ARCHITECTURE.md](ADVANCED-CONTEXT-ARCHITECTURE.md)).
2. **Index scope is opt-in per notebook.** Default: only AI responses are indexed; notebooks are added explicitly by the owner on the PC. The AI Control notebook is never indexed.
3. **Query scope is explicit.** Every query names notebook keys; an empty scope returns nothing (fail closed). Locked state: search of notebook content is refused (LOCK AI forbids handwriting processing beyond unlock detection, SPEC §4.1); exam lock: refused.
4. **No export for indexing while locked**, and indexing never bypasses the export allowlist (main SECURITY §2 export authorization).
5. **Results never leave the PC** except as a user-requested result PDF.

## 6. Recommendation

- **R3a:** index AI responses (no recognition) with the in-memory prototype design, persisted per notebook via `PrivateStore` shards.
- **R3b:** opt-in notebooks, incremental after normal exports; keyword + formula + topic.
- **R3c:** SQLite FTS5 when the owner approves SQLite; the prototype's data model maps 1:1 to an FTS5 table (`notebook, pageKey, block, source, subject, text, confidence`) plus a postings-free formula table.
- **R5:** semantic search research only after a separate model authorization and Agent 7 measurement on the laptop.

Not built here: any production database, any change to Agent 1's storage.
