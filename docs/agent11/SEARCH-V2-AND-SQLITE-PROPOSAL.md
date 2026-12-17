# F06 Search v2 and SQLite Architecture Proposal (Agent 11, F11.2 PART A)

**Status:** EXPERIMENTAL prototype + architecture proposal · **Created:** 2026-12-15
**Prototype:** [`prototypes/agent11/searchV2.ts`](../../prototypes/agent11/searchV2.ts) (F11.1 `notebookSearch.ts` preserved unchanged) · tests [`searchV2.test.ts`](../../tests/research/agent11/searchV2.test.ts) (18) · corpus [`syntheticCorpus.ts`](../../tests/fixtures/agent11/syntheticCorpus.ts) · benchmark [`research/agent11/bench/searchBenchmark.ts`](../../research/agent11/bench/searchBenchmark.ts) · results [`research/agent11/results/search-benchmark-2026-12-15.md`](../../research/agent11/results/search-benchmark-2026-12-15.md)
**Nothing installed; production storage untouched; no SQLite dependency added.**

## 1. Capabilities (synthetic functionality)

| Requirement | v2 behaviour | Test |
|---|---|---|
| Keyword | BM25 over recognized words | yes |
| Phrase | Positional postings (block × 65536 + position); consecutive words within **one** block | yes |
| Mathematical expressions | F11.1 formula tokens (`f:rel:` relation signature) | yes |
| Scientific terminology | Curated synonym table (`ATP` → adenosine triphosphate) — synthetic; production lexicon from Agent 4 curriculum | yes |
| Handwritten variable names | `v:` tokens for identifiers, subscripts (`v_0`, `v_{0}`), Greek (`ω`/`\omega` → `omega`) | yes |
| Notebook / page filtering | notebook list (required), page keys, page-index range | yes |
| Date filtering | `YYYY-MM-DD` inclusive range from page metadata | yes |
| Subject / source filtering | subject (incl. chemistry), source kind | yes |
| Relevant excerpts | ≤ 160 chars around the first matched word, from the best-matching block only | yes |
| Source provenance | notebook, page key, page index, snapshot, date, source, block, confidence | yes |
| Incremental indexing | digest per page; unchanged = no-op; update replaces all postings | yes |
| Updated / deleted pages | `removePage`, authoritative `reconcile` | yes |
| Duplicate detection | content digest; duplicates collapse to the best-ranked hit; twins listed | yes |
| Explicit notebook opt-in | `optIn` required before any record is accepted; `optOut` deletes immediately | yes |
| Index deletion and rebuild | `clear()`; deterministic `rebuild(source)` that skips non-opted-in notebooks | yes |
| Bounded memory | posting budget; refusal leaves the index unchanged (`INDEX_FULL`) | yes |
| Adversarial input | invalid ids, dates, ranges, empty queries; instruction-like text inert | yes |

Search results always carry `aiProcessingAuthorized: false`.

## 2. Benchmarks — [M-cloud] synthetic, not Windows

| Pages | Build | Heap (measured) | Keyword median / p95 | Phrase | Formula | Single-page update | Rebuild |
|---|---|---|---|---|---|---|---|
| 100 | 21 ms | 2.1 MB | 0.17 / 0.64 ms | 0.02 / 0.06 | 0.17 / 0.50 | 0.40 ms | 16 ms |
| 1,000 | 0.18 s | 17 MB | 1.3 / 2.2 ms | 0.15 / 0.33 | 0.90 / 1.6 | 0.64 ms | 0.15 s |
| 5,000 | 0.94 s | 83 MB | 6.5 / 9.8 ms | 1.1 / 1.8 | 6.8 / 8.9 | 0.92 ms | 0.88 s |
| 10,000 | 1.9 s | 165 MB | 11 / 13 ms | 1.7 / 2.4 | 14 / 16 | 0.96 ms | 1.6 s |

Full table, environment and determinism digests in the results file. Observations:
- Memory is ~16 KB per 160-word page in a V8 heap — about **2× the engineering estimate** (`estimateBytes`), because of `Map` and array overhead. 10,000 pages fit Agent 7's application budget (≈ 3.7 GB [A7-E]) but an in-memory index is not free: above ~5,000 pages a persistent paged index (SQLite FTS5) is preferable.
- Query latency is not a concern at these sizes; **recognition of pages, not indexing, dominates** (unchanged conclusion from F11.1).
- Results are deterministic (same digest on repeated runs).

Methodology alignment: Agent 7 labels ([M-cloud], [E]); Agent 7 `compare.ts` noise rule (≥ 25 % and ≥ 1 ms) should be used when comparing reruns; Agent 9 seeded determinism (fixed seed 11; digests recorded). **Requested of Agent 7:** run the same script on the Windows laptop when authorized.

## 3. SQLite architecture proposal (not implemented)

### 3.1 Engine choice
| Option | Status | Notes |
|---|---|---|
| `node:sqlite` (built into Node) | Preferred if available and stable on the owner's Node 26 for Windows — **to be verified by Agent 1**; FTS5 availability in that build must also be verified | No npm dependency |
| `better-sqlite3` | Needs owner approval (native module, build toolchain) | Fallback |
| JSON shards via `PrivateStore` | Works today in principle | Interim: one shard per notebook ≤ 64 KiB records (A5 P2) |

### 3.2 Location, ownership, privacy
- File under the private data root (SECURITY §4, option S): `…\data\search\index.sqlite` — **owned by Agent 1's storage module**, opened only through it (A6 S3 capability boundary: agent areas use no filesystem).
- Separate database file from the ledger/journal so search can be deleted or rebuilt without touching security state (C4).
- Contains recognized text → private data class C5-like; deleted by "delete all learning data" **and** by per-notebook opt-out; never synced; excluded from development checkpoints.
- No display names, no file paths; opaque keys only (A1-001 HMAC handles; A5 P3 `pageId`).

### 3.3 Schema (version 1)
```sql
PRAGMA user_version = 1;
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);                   -- schema, created, rebuild state
CREATE TABLE notebook (nb_key TEXT PRIMARY KEY, opted_in_at TEXT NOT NULL);     -- explicit opt-in registry
CREATE TABLE page (
  page_id TEXT PRIMARY KEY, nb_key TEXT NOT NULL REFERENCES notebook(nb_key) ON DELETE CASCADE,
  page_index INTEGER NOT NULL, snapshot TEXT NOT NULL, modified_day TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('note','ai-response','class-note','study-material')),
  subject TEXT NOT NULL, content_digest TEXT NOT NULL, record_digest TEXT NOT NULL);
CREATE INDEX page_nb ON page(nb_key, modified_day);
CREATE INDEX page_dup ON page(content_digest);
CREATE TABLE block (
  page_id TEXT NOT NULL REFERENCES page(page_id) ON DELETE CASCADE, block_no INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('text','math')), confidence REAL NOT NULL CHECK (confidence BETWEEN 0 AND 1),
  PRIMARY KEY (page_id, block_no));
CREATE VIRTUAL TABLE block_fts USING fts5(text, page_id UNINDEXED, block_no UNINDEXED, tokenize = 'unicode61 remove_diacritics 2');
CREATE TABLE block_symbol (page_id TEXT NOT NULL, block_no INTEGER NOT NULL, token TEXT NOT NULL);  -- f:/v: tokens
CREATE INDEX block_symbol_token ON block_symbol(token);
```
- Phrase queries: FTS5 `"mass times acceleration"`; BM25: `bm25(block_fts)`; excerpts: `snippet()` bounded to 32 tokens.
- Formula/variable tokens stay in `block_symbol` (FTS tokenizers split `v_0` and LaTeX poorly).
- Recognition alternatives (Agent 8 request) as extra rows with a lower weight column (v2 migration).

### 3.4 Indexing and transactions
- One transaction per page upsert: delete old rows for `page_id`, insert new; compare `record_digest` first (no-op if equal).
- `reconcile(nb, livePageIds)` deletes absent pages in one transaction; an unknown listing never reaches it.
- Opt-out: `DELETE FROM notebook WHERE nb_key = ?` (cascade) + FTS rows by `page_id`, then `VACUUM` scheduled (SSD wear vs privacy; secure deletion on SSD is not achievable — A6 accepted limitation).
- Background indexing yields to the request mutex; never runs while locked or in exam mode.

### 3.5 Migrations
- `PRAGMA user_version` gate; forward-only migrations shipped with the code; each migration in a transaction; on any failure → close, mark `meta.rebuild_required`, and **rebuild from stored recognition results** (the index is a cache, never a source of truth).
- Downgrade is never attempted: an unknown higher version → refuse to open, offer rebuild.

### 3.6 Recovery
- `journal_mode=WAL`, `synchronous=FULL` (power-loss safety over speed); `PRAGMA integrity_check` at open after an unclean shutdown; corruption → delete the file and rebuild (no partial salvage, consistent with A5 "corrupt never falls back").
- Because the index is derivable, backups of it are unnecessary and discouraged (privacy).

### 3.7 Storage limits
- Hard cap (proposal): 256 MB database file or 20,000 pages, whichever first → refuse further opt-ins with a visible message.
- Per page ≤ 500 blocks / 200,000 chars (A6 PRIVACY-AUDIT §2).
- Query: ≤ 256 chars, ≤ 16 terms, ≤ 50 results; FTS5 query syntax is **not** exposed raw — queries are tokenized by the bridge and re-quoted (prevents FTS syntax injection such as `NEAR`/column filters).

## 4. Open questions
Owner: SQLite approval; whether on-tablet search (new command) is wanted. Agent 1: `node:sqlite` + FTS5 on Node 26 Windows. Agent 5: index records as a P2 namespace keyed by P3 `pageId` (as A5 I4 Part F proposes). Agent 6: index as a privacy asset; FTS query-syntax injection test.
