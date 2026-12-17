# SQLite architecture readiness — F06 search and derived learning data (F11.3 Part C)

**Status: PROPOSAL — integration-ready design, not approved.** No production database has been created, no dependency is
installed, no shared contract is changed. SQLite remains **not approved** (Agent 5 `I5-AGENT11-REVIEW.md:9`,
`I6-ADVANCED-INTEGRATION.md:13`; Agent 6; Agent 7 J-2 "with approval"). This document is what an owner decision would
approve or reject. It extends `SEARCH-V2-AND-SQLITE-PROPOSAL.md` (F11.2, preserved).

Evidence labels: **[M-cloud]** measured in this Linux container; **[Prop]** proposed; **[U]** unverified.

## 1. Is an appropriate SQLite capability built into the approved Node environment?

| Question | Finding | Label |
|---|---|---|
| Built-in module | `node:sqlite` is present in Node 22.23.5 and 24.22.3 here (no npm package, no native add-on to install) | [M-cloud] |
| Engine | SQLite 3.54.1; `ENABLE_FTS5`, `ENABLE_FTS3`, `ENABLE_MATH_FUNCTIONS`, JSON functions (`json_each` used), `THREADSAFE=1`, `DEFAULT_WAL_SYNCHRONOUS=2` | [M-cloud] |
| API (both) | `DatabaseSync` (`exec`, `prepare`, `function`, `aggregate`, `createSession`, `applyChangeset`, `loadExtension` refused unless enabled), `StatementSync` (`run`, `get`, `all`, `iterate`, `columns`, `setReadBigInts`, …), `backup()` (async online backup), `constants` | [M-cloud] |
| API (Node 24 only) | `Session`, `setAuthorizer`, `enableDefensive`, `serialize`/`deserialize`, `createTagStore`, `StatementSync.close` | [M-cloud] |
| Options verified | `enableForeignKeyConstraints: true`, `timeout` (busy timeout 2000 ms honoured), `readOnly: true` (write refused), extension loading refused by default | [M-cloud] |
| Stability | Node 22 prints `ExperimentalWarning: SQLite is an experimental feature`; Node 24 ran without it | [M-cloud] |
| **Node 26 (project target)** | not available here — **unverified** | [U] |
| **Windows** | not measured — **unverified** (file locking, path handling, antivirus interaction, WAL on the owner's disk) | [U] |

Conclusion: an appropriate capability very probably exists in the approved runtime **without any new dependency**, which
removes the main objection recorded in F11.1/F11.2 ("SQLite needs a dependency"). It does not remove the approval
requirement or the Windows/Node 26 verification requirement.

## 2. Scope and ownership (unified storage strategy)

| Concern | Owner | This design's position |
|---|---|---|
| Notebook/page **identity** (`pageKey`, notebook key) | Agent 5 I6 contract (`pageKey = HMAC(installationSecret, kind|deviceId)`), Agent 1 export | consumed as opaque keys; never derived here; `unidentified` pages are **not indexed** (fail closed) |
| Authoritative notebook content | the tablet / Agent 1 export | **never stored**; the index holds derived recognized text of opted-in pages only, rebuildable from source |
| Private key-value store (`PrivateStore`, `compareAndSet`, 64 KiB values, key pattern `^[a-z0-9][a-z0-9_-]{0,127}$`) | Agent 5 ST / Agent 1 storage | the search database is a **separate derived file** in the same private data directory; nothing in the KV store changes |
| Learning data (Agent 4 `casStorage`, decks, mastery) | Agent 4 | may later share the same engine (one file per concern, see §13), but not the same tables; Agent 4's dotted keys stay their concern (A5 ST-10 / A6 C05d) |
| Resource budgets | Agent 7 (W-2 ≤ 120 MB idle, J-1/J-3) | §11 limits are set to fit inside those budgets |
| Security review | Agent 6 | §10 permission enforcement and §8 corruption handling are listed for independent testing |

One rule unifies the three storage proposals: **authoritative state lives in Agent 5's `PrivateStore`; derived,
rebuildable state may live in an engine-specific file; every derived file can be deleted at any time and rebuilt from
authoritative state plus the source notebooks.** Opt-in flags and permission grants are authoritative (KV store); the
search index is derived (SQLite file).

## 3. Schema v1 [Prop] — measured in `research/agent11/bench/sqliteComparison.ts`

```sql
PRAGMA user_version = 1;                       -- schema version (§7)
CREATE TABLE meta (k TEXT PRIMARY KEY, v TEXT NOT NULL) STRICT;   -- installation binding, generation, rebuild state
CREATE TABLE notebook (
  nb_key    TEXT PRIMARY KEY,                  -- opaque I6 notebook key; never a visible name
  opted_in  INTEGER NOT NULL CHECK (opted_in IN (0,1)),
  epoch     INTEGER NOT NULL DEFAULT 0         -- bumped on opt-out/delete; stale writers are rejected (§6)
) STRICT;
CREATE TABLE page (
  page_id    INTEGER PRIMARY KEY,
  nb_key     TEXT NOT NULL REFERENCES notebook(nb_key) ON DELETE CASCADE,
  page_key   TEXT NOT NULL,                    -- I6 pageKey (HMAC); identity across moves/renames
  page_index INTEGER NOT NULL,                 -- display only
  snapshot   TEXT NOT NULL,                    -- source revision the text was recognized from (staleness, §5)
  date       TEXT NOT NULL, subject TEXT NOT NULL, source TEXT NOT NULL,
  content_digest TEXT NOT NULL,                -- duplicate detection
  UNIQUE (nb_key, page_key)) STRICT;
CREATE INDEX page_filter ON page (nb_key, subject, date);
CREATE INDEX page_dupe   ON page (content_digest);
CREATE TABLE block (
  block_id INTEGER PRIMARY KEY, page_id INTEGER NOT NULL REFERENCES page(page_id) ON DELETE CASCADE,
  block_no INTEGER NOT NULL, kind TEXT NOT NULL, confidence REAL NOT NULL, text TEXT NOT NULL,
  UNIQUE (page_id, block_no)) STRICT;
CREATE VIRTUAL TABLE block_fts USING fts5(text, content='block', content_rowid='block_id',
  tokenize='unicode61 remove_diacritics 2');
CREATE TRIGGER block_ai AFTER INSERT ON block BEGIN INSERT INTO block_fts(rowid,text) VALUES (new.block_id,new.text); END;
CREATE TRIGGER block_ad AFTER DELETE ON block BEGIN INSERT INTO block_fts(block_fts,rowid,text) VALUES ('delete',old.block_id,old.text); END;
CREATE TABLE formula_term (
  term TEXT NOT NULL, page_id INTEGER NOT NULL REFERENCES page(page_id) ON DELETE CASCADE, block_no INTEGER NOT NULL,
  PRIMARY KEY (term, page_id, block_no)) STRICT, WITHOUT ROWID;
CREATE INDEX formula_term_page ON formula_term (page_id);
CREATE TABLE variable_term (                  -- variable/Greek/subscript tokens (search 'variable' mode)
  term TEXT NOT NULL, page_id INTEGER NOT NULL REFERENCES page(page_id) ON DELETE CASCADE,
  PRIMARY KEY (term, page_id)) STRICT, WITHOUT ROWID;
CREATE INDEX variable_term_page ON variable_term (page_id);
```

Schema rules:
- **S-1** `STRICT` tables everywhere; no dynamic typing.
- **S-2** No content in keys or names (Agent 6 C-S3-3). Keys are opaque I6 identifiers; text only in `block.text`.
- **S-3** Every write runs with `foreign_keys = ON`, so deletion cascades.
- **S-4** Every FK child has an index leading with the parent key. Measured: without `formula_term_page`, notebook deletion took 501–568 ms at 10,000 pages; with it, 18–38 ms.
- **S-5** FTS uses **external content keyed by rowid**. The F11.2 v0 design located FTS rows by an UNINDEXED column, which forced scans: 493 ms per notebook deletion at 10,000 pages, 2.1 s at 20,000.
- **S-6** No visible notebook names, folder paths or user text anywhere except `block.text`.

## 4. Identity

- **Notebook identity:** the I6 opaque notebook key.
  - A **folder move** is metadata only and needs no index change. Folders are not stored. (Prototype: `SearchServiceV3.moveToFolder` → `no-reindex-needed`.)
  - A **re-key** happens when identity changes, e.g. re-import under a new key. It runs as one transaction: `UPDATE notebook SET nb_key=?` cascades through `ON UPDATE CASCADE`, which should be added to the FKs if re-key is approved. The prototype `rekeyNotebook` builds a trial index and swaps it all-or-nothing. **Permission grants naming the old key are not transferred** (fail closed; owner re-grants).
- **Page identity:** `(nb_key, page_key)`, where `page_key` is the I6 HMAC `pageKey`.
  - A page without an id is `unidentified` (I6) and **is not indexed**. There is no positional fallback: page order changes when pages are inserted, so positional identity would silently re-attribute content.
- **Installation binding:** `meta('installation')` holds a digest of the installation identity. A database file copied to another installation, or restored from another installation's backup, fails the check and triggers a rebuild (§8).

## 5. Text and mathematical expression indexing; incremental updates

- **Text:** FTS5 `unicode61 remove_diacritics 2`; BM25 ranking with `bm25(block_fts)`; `snippet()` gives excerpts, which are post-trimmed to ≤ 160 characters (A5 I6 :20).
  - The FTS tokenizer has no stemming. Scientific synonyms (`SCIENCE_TERMS`) are expanded **in the query** (`atp OR "adenosine triphosphate"`), never stored.
- **Formulae:** `formula_term` holds the `fq:`/`fe:` signatures from `prototypes/agent11/formulaEquivalence.ts`. Canonicalisation covers:
  - commutativity of `+`/`·`, `\cdot`/`\times`/`*`, `\frac{1}{2}` ≡ `1/2` ≡ `0.5`, Greek names ≡ symbols, `v_{0}` ≡ `v_0`, `a − b` ≡ `−b + a`.
  - It does **not** equate `ma` with `m a` (a multi-letter variable), rearrangements across `=`, or distributivity. These are documented non-goals: false equivalence is worse than a missed match.
- **Variables:** `variable_term` holds `variableTokens()` output: Greek-normalised names with subscripts, e.g. `v_0`, `theta`.
- **Incremental update** per page, in one transaction:
  1. Compare `snapshot` and `content_digest`. If unchanged, do nothing.
  2. Otherwise `DELETE FROM block WHERE page_id=?` (the trigger removes the FTS rows) and `DELETE FROM formula_term|variable_term WHERE page_id=?`.
  3. Insert the new rows and `UPDATE page SET snapshot=?, content_digest=?, date=?`.
  - Measured [M-cloud]: 0.26–0.76 ms per page at 10,000 pages.
- **Staleness:** the query layer compares `page.snapshot` with the live snapshot reference before using a hit as AI context. A mismatch excludes the hit from context and queues the page for re-index (`SearchServiceV3.isStale`).

## 6. Transactions and concurrent access

- **One writer, many readers:** WAL mode, with a single background indexing job holding the only write connection (Agent 7 J-3: background only, ≤ 20 ms per page, never during lock or exam, never while a model is resident, A5 I6 :37).
  - Writes run in `BEGIN IMMEDIATE`. Transactions are bounded, with ≤ 500 pages per batch in the benchmark, so a crash loses at most one batch. That batch is simply re-indexed.
- **Readers:** the request path opens with `readOnly: true` and a short busy timeout (`timeout`: 2,000 ms in the probe). A busy database returns *search temporarily unavailable*. It never blocks the answer path.
- **Epoch fencing:** opt-out or deletion bumps `notebook.epoch` in the same transaction that deletes rows. A writer that read the epoch before a revocation re-checks it inside its transaction and aborts on mismatch, so a slow indexing batch cannot resurrect a revoked notebook. This mirrors Agent 4's deletion-epoch protocol.
- **Permission scope pushed into the query:** `p.nb_key IN (SELECT value FROM json_each(?))` binds the scoped list as **one parameter**, never by string concatenation.
  - Measured cost: permitted-2 runs at 5.9 / 7.0 ms against 17 / 22 ms unscoped (10,000 pages).
  - A planned refinement adds a per-notebook FTS prefix column so the FTS step itself is restricted. Measure it before adopting.
- **Node 24 `setAuthorizer`** can deny every statement except SELECT on the four read tables for request-path connections (defence in depth). It is unavailable on Node 22, so it cannot be the only control.

## 7. Schema migration

- `PRAGMA user_version` carries the schema version, and migrations are forward-only, each in one transaction.
- The derived database has a cheap fallback: **if the version is unknown, newer than the code, or a migration fails, delete the file and rebuild** from authoritative state (§9). Derived data is never migrated at the risk of corrupting it.
- Downgrade means rebuild. A downgrade never reads a newer schema.

## 8. Corruption handling

| Detection | Action |
|---|---|
| Open fails, `SQLITE_CORRUPT`/`SQLITE_NOTADB`, or `PRAGMA quick_check` ≠ `ok` at start-up | close; quarantine the file (rename, never delete silently while it is still open); fall back to "search unavailable — rebuilding"; rebuild in the background |
| FTS inconsistency: `INSERT INTO block_fts(block_fts) VALUES('integrity-check')` fails | `INSERT INTO block_fts(block_fts) VALUES('rebuild')` (rebuilds FTS from the `block` table only) |
| `meta('installation')` or `meta('schema')` mismatch | rebuild |
| Torn last transaction | handled by SQLite's WAL/rollback; the uncommitted batch is re-indexed |
| Full `PRAGMA integrity_check` | maintenance job only (0.23 s at 10,000 pages [M-cloud]); never on the request path |

The prototype analogue is `SearchServiceV3.recover`, which is tested:
- A corrupt snapshot means an empty index with `rebuildRequired` (fail closed).
- A torn or out-of-order journal tail is discarded and reported.

## 9. Index rebuilding

- **Shadow rebuild:** build into `search.next` (a second file) while the live file keeps serving. Swap with an atomic rename once the build completes, then re-open the readers.
  - The checkpoint `(rebuildId, cursor, total, sourceDigest)` lives in `meta` of the shadow file. After a restart, resume from the cursor when `sourceDigest` matches; otherwise start again.
  - Prototype: `startRebuild` / `stepRebuild` / `resumeRebuild` / `commitRebuild`, tested with an interruption and a simulated restart.
- **Bounded steps:** each step indexes ≤ N pages within Agent 7's ≤ 20 ms-per-page budget, yields between steps, and **stops on LOCK AI or exam lock** (resumable).
- **Source:** the rebuild reads only opted-in notebooks with identified pages, from the export or recognition cache owned by Agents 1 and 2. It never reads notebooks that are not opted in.

## 10. Deletion, opt-out and backup restoration

- **Notebook deletion or opt-out:** one transaction that bumps `epoch` and runs `DELETE FROM notebook WHERE nb_key=?`; the cascade covers pages, blocks, FTS and terms. Then:
  - `INSERT INTO block_fts(block_fts) VALUES('optimize')` and an incremental `VACUUM` in the next maintenance window, so deleted text does not linger in free pages.
  - When the owner selects **delete all**, the whole file and its `-wal`/`-shm` are removed. Deleting the file is the strongest erasure available.
  - Residual risk: SQLite free pages and WAL frames may hold deleted text until a checkpoint or VACUUM. With `secure_delete` on, freed pages are overwritten at modest cost. **Recommend `PRAGMA secure_delete = ON`** for this file (measure first).
- **Backup restoration:** the search file is **excluded from backups**; it is derived and rebuildable.
  - If a backup containing one is restored, the installation binding and the opt-in set are compared with authoritative state. Any notebook no longer opted in, or deleted since the backup, is purged before the first query. If the binding differs, the file is rebuilt.
  - This prevents a restore from **resurrecting deleted notebooks' text**.
  - `node:sqlite` `backup()` exists [M-cloud] but is needed only if the owner chooses to back the index up.

## 11. Resource limits (fit inside Agent 7 budgets)

| Limit | Value [Prop] | Basis |
|---|---|---|
| page cache | `PRAGMA cache_size = -8192` (8 MiB) | measured RSS Δ 47.6 MiB at 10,000 pages (file) and ≈ 70 MiB at 20,000 (memory DB): flat |
| WAL size | `wal_autocheckpoint = 1000` (default), `journal_size_limit = 8 MiB` | bounded disk growth |
| file size ceiling | 256 MiB (≈ 100,000 synthetic pages at 25.5 MiB per 10,000), configurable; at ceiling → refuse new pages, keep serving | Agent 7 disk guidance pending |
| write batch | ≤ 500 pages or ≤ 250 ms per transaction | crash-loss bound and lock-hold bound |
| query | `LIMIT 50` results, query ≤ 256 characters, ≤ 16 expanded terms, FTS syntax escaped (user text is quoted per token; never raw MATCH syntax) | injection and cost bound |
| indexing | background only, ≤ 20 ms per page, not during lock, exam or resident model | Agent 7 J-3, A5 I6 :37 |

## 12. Windows compatibility (all [U] until measured on the owner's machine)

| Risk | Mitigation [Prop] | Verification needed |
|---|---|---|
| Mandatory file locking; antivirus holding the file | short busy timeout; retry with backoff in the background job; request path degrades to "unavailable" | Agent 7 laptop measurement (J-4) |
| WAL `-shm` on network or synced folders (OneDrive) | keep the database under the local private data directory only; refuse a path on a network/synced folder (Agent 1 path rules) | Agent 1 path policy |
| Path length or non-ASCII user names | rely on Agent 1's resolved data directory; never build paths from notebook names | Agent 1 |
| Rename-over-open-file during shadow swap | close readers before the swap; fall back to "rebuild on next start" if the rename fails | Windows test |
| Node 26 `node:sqlite` status and warnings | check `process.versions.sqlite` and the module at start-up; if unavailable, fall back to the in-memory `SearchServiceV3` under its 50 MiB budget | Node 26 run |
| Line endings and case-insensitive file system | file names are fixed ASCII lower-case | — |

## 13. Recommended decision path (owner decisions — not taken here)

1. **OD-SQL-1 — approve or reject** using built-in `node:sqlite` for **derived** search data only (no dependency). Alternative: the in-memory index under a 50 MiB budget (≈ 2,500 synthetic pages), with per-notebook shards beyond that (Agent 7 J-2).
2. **OD-SQL-2** — if approved, Agent 7 measures on the owner's Windows laptop with Node 26 (cold start, RSS, query latency, deletion, antivirus interaction) before integration.
3. **OD-SQL-3** — Agent 5 decides whether the derived search file is a P2 storage class beside `PrivateStore` (OD-12 says the index is a P2 namespace keyed by `pageKey`). If the index must live *inside* the KV store, the 64 KiB value limit requires sharding of posting lists; this design does not support that and would fall back to the in-memory budgeted mode.
4. **OD-SQL-4** — Agent 6 independently tests §6 (scope binding), §8 (corruption), §10 (deletion and restore) before any production use.
5. Agent 4's learning store may adopt the same engine **later** as a separate file. Mixing it into the search file is not recommended: different retention, deletion and backup rules.

## 14. What is deliberately not done

- No production database. No file under the repository. No `.db` committed: the privacy scan forbids it, and the benchmark refuses non-scratch paths.
- No dependency installed. No change to `src/`, shared contracts or Agent 1 storage.
- Search results stay `aiProcessingAuthorized: false`: sending any excerpt to a model still requires ANSWER plus a context grant (Part I).
