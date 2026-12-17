// EXPERIMENTAL — Agent 11 F11.3 PART B/C: in-memory index vs the PROPOSED disk-backed design, measured with the
// SQLite built into Node (`node:sqlite`, no dependency installed). Synthetic corpus only. Not a production database.
// Run:  node --expose-gc research/agent11/bench/sqliteComparison.ts 1000 [dbPath]
//   dbPath omitted → ':memory:'. A file path is accepted ONLY under /tmp scratch (never inside the repository; `.db`
//   files are forbidden by the privacy scan). The script has no filesystem import: the operator deletes the file.
// Labels: [M-cloud] Linux container; node:sqlite is experimental in Node 22 (warning) and stable-track in 24.
//   Windows and Node 26 are NOT measured.
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { syntheticCorpus } from '../../../tests/fixtures/agent11/syntheticCorpus.ts';
import { formulaQueryTerms, formulaSignatures } from '../../../prototypes/agent11/formulaEquivalence.ts';

const pages = Number(process.argv[2] ?? '1000');
const dbPath = process.argv[3] ?? ':memory:';
if (!Number.isSafeInteger(pages) || pages < 1 || pages > 40_000) throw new Error('pages must be 1..40000');
if (dbPath !== ':memory:' && (!dbPath.startsWith('/tmp/') || dbPath.includes('remarkable-ai-bridge'))) throw new Error('file databases only under /tmp scratch');
const gc = (globalThis as { gc?: () => void }).gc;
if (gc === undefined) throw new Error('run with --expose-gc');
const notebooks = Math.max(4, Math.min(40, Math.round(pages / 100)));
const ids = Array.from({ length: notebooks }, (_, i) => `nb_syn_${i}`);
const corpus = syntheticCorpus({ pages, notebooks, seed: 11 });

gc(); gc();
const rss0 = process.memoryUsage().rss, heap0 = process.memoryUsage().heapUsed;
const db = new DatabaseSync(dbPath);
db.exec(`
  PRAGMA journal_mode = ${dbPath === ':memory:' ? 'MEMORY' : 'WAL'};
  PRAGMA synchronous = NORMAL;
  PRAGMA cache_size = -8192;                 -- 8 MiB page cache: the bounded-memory knob
  PRAGMA foreign_keys = ON;
  CREATE TABLE notebook (nb_key TEXT PRIMARY KEY, opted_in INTEGER NOT NULL CHECK (opted_in IN (0,1))) STRICT;
  CREATE TABLE page (
    page_id INTEGER PRIMARY KEY, nb_key TEXT NOT NULL REFERENCES notebook(nb_key) ON DELETE CASCADE,
    page_key TEXT NOT NULL, page_index INTEGER NOT NULL, snapshot TEXT NOT NULL, date TEXT NOT NULL,
    subject TEXT NOT NULL, source TEXT NOT NULL, content_digest TEXT NOT NULL, UNIQUE (nb_key, page_key)) STRICT;
  CREATE INDEX page_filter ON page (nb_key, subject, date);
  CREATE INDEX page_dupe ON page (content_digest);
  -- schema v1 (design doc §3): block text in a rowid table; FTS5 external content keyed by block_id, kept in step by
  -- triggers, so page/notebook deletion (FK cascade fires the triggers) removes FTS rows by rowid, not by scan.
  CREATE TABLE block (block_id INTEGER PRIMARY KEY, page_id INTEGER NOT NULL REFERENCES page(page_id) ON DELETE CASCADE,
    block_no INTEGER NOT NULL, kind TEXT NOT NULL, confidence REAL NOT NULL, text TEXT NOT NULL, UNIQUE (page_id, block_no)) STRICT;
  CREATE VIRTUAL TABLE block_fts USING fts5(text, content = 'block', content_rowid = 'block_id', tokenize = 'unicode61 remove_diacritics 2');
  CREATE TRIGGER block_ai AFTER INSERT ON block BEGIN INSERT INTO block_fts(rowid, text) VALUES (new.block_id, new.text); END;
  CREATE TRIGGER block_ad AFTER DELETE ON block BEGIN INSERT INTO block_fts(block_fts, rowid, text) VALUES ('delete', old.block_id, old.text); END;
  CREATE TABLE formula_term (term TEXT NOT NULL, page_id INTEGER NOT NULL REFERENCES page(page_id) ON DELETE CASCADE,
    block_no INTEGER NOT NULL, PRIMARY KEY (term, page_id, block_no)) STRICT, WITHOUT ROWID;
  CREATE INDEX formula_term_page ON formula_term (page_id);   -- FK child index: cascade deletes without scans
`);
const insNb = db.prepare('INSERT INTO notebook VALUES (?, 1)');
for (const n of ids) insNb.run(n);
const insPage = db.prepare('INSERT INTO page (nb_key, page_key, page_index, snapshot, date, subject, source, content_digest) VALUES (?,?,?,?,?,?,?,?) RETURNING page_id');
const insBlock = db.prepare('INSERT INTO block (page_id, block_no, kind, confidence, text) VALUES (?,?,?,?,?)');
const insTerm = db.prepare('INSERT OR IGNORE INTO formula_term VALUES (?,?,?)');

let t = performance.now();
db.exec('BEGIN IMMEDIATE');
let n = 0;
for (const r of corpus) {
  const digest = createHash('sha256').update(r.blocks.map((b) => b.content).join('\n')).digest('hex').slice(0, 16);
  const { page_id } = insPage.get(r.notebook, r.pageKey, r.pageIndex, r.snapshot, r.date, r.subject, r.source, digest) as { page_id: number };
  r.blocks.forEach((b, i) => {
    insBlock.run(page_id, i, b.kind, b.confidence, b.content);
    if (b.kind === 'math') for (const term of formulaSignatures(b.content)) insTerm.run(term, page_id, i);
  });
  if (++n % 500 === 0) { db.exec('COMMIT'); db.exec('BEGIN IMMEDIATE'); }   // bounded transactions
}
db.exec('COMMIT');
const buildMs = performance.now() - t;
gc(); gc();
const rssMB = (process.memoryUsage().rss - rss0) / 1048576;
const heapMB = (process.memoryUsage().heapUsed - heap0) / 1048576;
const pc = db.prepare('PRAGMA page_count').get() as { page_count: number };
const ps = db.prepare('PRAGMA page_size').get() as { page_size: number };
const dbMB = (pc.page_count * ps.page_size) / 1048576;

const kw = db.prepare(`SELECT p.nb_key, p.page_key, bm25(block_fts) AS s FROM block_fts JOIN block b ON b.block_id = block_fts.rowid
  JOIN page p ON p.page_id = b.page_id
  WHERE block_fts MATCH ? AND p.nb_key IN (SELECT value FROM json_each(?)) AND b.confidence >= 0.6 ORDER BY s LIMIT 50`);
const ph = kw;
const fq = db.prepare(`SELECT DISTINCT p.nb_key, p.page_key FROM formula_term f JOIN page p ON p.page_id = f.page_id
  WHERE f.term = ? AND p.nb_key IN (SELECT value FROM json_each(?)) ORDER BY p.nb_key, p.page_key LIMIT 50`);
const filt = db.prepare(`SELECT p.nb_key, p.page_key FROM block_fts JOIN block b ON b.block_id = block_fts.rowid JOIN page p ON p.page_id = b.page_id
  WHERE block_fts MATCH ? AND p.nb_key IN (SELECT value FROM json_each(?)) AND p.subject = 'mathematics' AND p.date BETWEEN '2026-03-01' AND '2026-06-30' ORDER BY bm25(block_fts) LIMIT 50`);
const all = JSON.stringify(ids), two = JSON.stringify(ids.slice(0, 2));
const fqTerm = formulaQueryTerms('F = a \\cdot m')[0]!;
const cases: [string, () => unknown[]][] = [
  ['keyword', () => kw.all('force OR acceleration', all)],
  ['phrase', () => ph.all('"kinetic energy"', all)],
  ['formula≡', () => fq.all(fqTerm, all)],
  ['permitted-2', () => kw.all('force OR acceleration', two)],
  ['filtered', () => filt.all('equation OR root', JSON.stringify(ids.slice(2, 4)))],
];
const dg = createHash('sha256');
const timing: Record<string, { med: number; p95: number; hits: number }> = {};
for (const [name, fn] of cases) {
  for (let i = 0; i < 5; i++) fn();
  const xs: number[] = [];
  let hits = 0;
  for (let i = 0; i < 40; i++) { t = performance.now(); const r = fn(); xs.push(performance.now() - t); if (i === 0) { hits = r.length; dg.update(JSON.stringify(r)); } }
  xs.sort((a, b) => a - b);
  timing[name] = { med: xs[20]!, p95: xs[38]!, hits };
}
// Incremental update, notebook deletion (cascade), integrity check.
const sample = corpus[Math.floor(pages / 2)]!;
t = performance.now();
db.exec('BEGIN IMMEDIATE');
const pid = (db.prepare('SELECT page_id FROM page WHERE nb_key = ? AND page_key = ?').get(sample.notebook, sample.pageKey) as { page_id: number }).page_id;
db.prepare('DELETE FROM block WHERE page_id = ?').run(pid);                 // trigger removes FTS rows by rowid
db.prepare('DELETE FROM formula_term WHERE page_id = ?').run(pid);
insBlock.run(pid, 0, 'text', 0.9, 'edited synthetic line about momentum');
db.prepare('UPDATE page SET snapshot = ? WHERE page_id = ?').run('snap_syn_edit', pid);
db.exec('COMMIT');
const updateMs = performance.now() - t;
t = performance.now();
db.exec('BEGIN IMMEDIATE');
db.prepare('DELETE FROM notebook WHERE nb_key = ?').run(ids[0]!);   // cascades page → block (→ FTS trigger) and formula_term
const left = db.prepare("SELECT count(*) AS n FROM block_fts WHERE block_fts MATCH 'force' AND rowid NOT IN (SELECT block_id FROM block)").get() as { n: number };
if (left.n !== 0) throw new Error('orphan FTS rows after notebook deletion');
db.exec('COMMIT');
const deleteNbMs = performance.now() - t;
t = performance.now();
const ic = db.prepare('PRAGMA integrity_check').get() as { integrity_check: string };
db.exec(`INSERT INTO block_fts(block_fts) VALUES ('integrity-check')`);
const integrityMs = performance.now() - t;
db.close();

const f = (x: number): string => (x < 10 ? x.toFixed(2) : x.toFixed(0));
console.log(`| ${pages} | ${dbPath === ':memory:' ? 'memory' : 'file'} | ${f(buildMs)} | ${heapMB.toFixed(1)} | ${rssMB.toFixed(1)} | ${dbMB.toFixed(1)} | ` +
  cases.map(([nm]) => `${f(timing[nm]!.med)} / ${f(timing[nm]!.p95)}`).join(' | ') + ` | ${f(updateMs)} | ${f(deleteNbMs)} | ${f(integrityMs)} ${ic.integrity_check} |`);
console.log(`sqlite-digest ${pages}: ${dg.digest('hex').slice(0, 16)}  hits: ${cases.map(([nm]) => `${nm}=${timing[nm]!.hits}`).join(' ')}`);
