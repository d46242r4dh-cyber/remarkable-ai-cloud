// Agent 11 F11.3 PART B tests (EXPERIMENTAL prototype; synthetic data only).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { SearchServiceV3, DEFAULT_BUDGET_BYTES, BYTES_PER_POSTING_MEASURED, citation, type SearchPermission } from '../../../prototypes/agent11/searchV3.ts';
import { canonicalExpression, canonicalFormula, formulaQueryTerms, formulaSignatures } from '../../../prototypes/agent11/formulaEquivalence.ts';
import { PrototypeError } from '../../../prototypes/agent11/common.ts';
import type { Record2 } from '../../../prototypes/agent11/searchV2.ts';
import { syntheticCorpus } from '../../fixtures/agent11/syntheticCorpus.ts';

const A = 'nb_syn_a', B = 'nb_syn_b', C = 'nb_syn_c';
const rec = (nb: string, key: string, idx: number, date: string, subject: Record2['subject'], blocks: Record2['blocks'], snapshot = `snap_${nb}_${key}`): Record2 =>
  ({ notebook: nb, pageKey: key, pageIndex: idx, snapshot, date, source: 'note', subject, topics: [], blocks });
const RECS: Record2[] = [
  rec(A, 'pg_1', 0, '2026-09-01', 'physics', [{ kind: 'text', content: 'Newton second law', confidence: 0.95 }, { kind: 'math', content: 'F = m a', confidence: 0.9 }]),
  rec(A, 'pg_2', 1, '2026-09-08', 'physics', [{ kind: 'math', content: 'E_k = \\frac{1}{2} m v^2', confidence: 0.9 }, { kind: 'math', content: 'v = v_{0} + a t', confidence: 0.9 }]),
  rec(A, 'pg_3', 2, '2026-10-02', 'mathematics', [{ kind: 'math', content: 'p = q - r', confidence: 0.9 }]),
  rec(B, 'pg_1', 0, '2026-09-03', 'biology', [{ kind: 'text', content: 'Mitochondria produce adenosine triphosphate', confidence: 0.93 }]),
  rec(B, 'pg_2', 1, '2026-09-04', 'biology', [{ kind: 'text', content: 'Mitochondria produce adenosine triphosphate', confidence: 0.9 }]),
  rec(C, 'pg_1', 0, '2026-09-01', 'physics', [{ kind: 'text', content: 'private mitochondria reflections', confidence: 0.95 }, { kind: 'math', content: 'F = a m', confidence: 0.9 }]),
];
const ALL: SearchPermission = { principal: 'owner', notebooks: [A, B, C] };
const AB: SearchPermission = { principal: 'session_1', notebooks: [A, B] };

function service(budget?: number): SearchServiceV3 {
  const s = new SearchServiceV3(budget === undefined ? {} : { memoryBudgetBytes: budget });
  for (const n of [A, B, C]) s.optIn(n);
  for (const r of RECS) s.upsert(r);
  return s;
}
const code = (fn: () => unknown, c: string): void => assert.throws(fn, (e: unknown) => e instanceof PrototypeError && e.code === c);

describe('F06 v3: formula equivalence', () => {
  test('commutative, \\cdot, \\frac, decimal and Greek variants canonicalize identically', () => {
    const same = (xs: string[]): void => { const k = xs.map(canonicalFormula); assert.ok(k[0] !== null); for (const x of k) assert.equal(x, k[0]); };
    same(['F = m a', 'F = a*m', 'm*a = F', 'F = m \\cdot a']);
    same(['E_k = 1/2 m v^2', 'E_k = m v^2 / 2', 'E_k = \\frac{1}{2} m v^2', 'E_k = 0.5 * m * v^2']);
    same(['x = θ + 2', 'x = \\theta + 2', 'x = theta + 2']);
    same(['v = v_{0} + a t', 'v = a t + v_0']);
    assert.equal(canonicalExpression('a - b'), canonicalExpression('-b + a'));
  });
  test('non-equivalent and deliberately unresolved forms stay distinct', () => {
    assert.notEqual(canonicalFormula('p = q - r'), canonicalFormula('p = r - q'));
    assert.notEqual(canonicalFormula('F = ma'), canonicalFormula('F = m a'));    // `ma` is one multi-letter variable
    assert.notEqual(canonicalFormula('a = F / m'), canonicalFormula('F = m a')); // no algebraic rearrangement (documented)
    assert.equal(canonicalFormula('a = b = c = d'), null);
    assert.deepEqual(formulaSignatures('just prose here'), []);
  });
  test('query terms are opaque digests, never user text', () => {
    for (const t of formulaQueryTerms('F = a m')) assert.match(t, /^f[qe]:[0-9a-f]+$/);
  });
  test('equivalent formula search finds commuted forms within permission only', () => {
    const s = service();
    const owner = s.search('F = a \\cdot m', {}, ALL, 'formula-equivalent').map((h) => `${h.provenance.notebook}/${h.provenance.pageKey}`).sort();
    assert.deepEqual(owner, [`${A}/pg_1`, `${C}/pg_1`]);
    const limited = s.search('m a = F', {}, AB, 'formula-equivalent');
    assert.deepEqual(limited.map((h) => h.provenance.notebook), [A]);
    assert.equal(s.search('E_k = m v^2 / 2', {}, AB, 'formula-equivalent')[0]?.provenance.pageKey, 'pg_2');
    assert.equal(s.search('p = r - q', {}, AB, 'formula-equivalent').length, 0);
  });
});

describe('F06 v3: permissions, filters, citations, duplicates', () => {
  test('hits, duplicates and citations never name notebooks outside the permission', () => {
    const s = service();
    const hits = s.search('mitochondria', {}, AB);
    assert.ok(hits.length > 0);
    const blob = JSON.stringify(hits);
    assert.ok(!blob.includes(C));
    // a filter naming an unpermitted notebook is intersected away, not honoured
    assert.deepEqual(s.search('mitochondria', { notebooks: [C] }, AB), []);
  });
  test('duplicates are collapsed and listed within scope', () => {
    const hits = service().search('adenosine triphosphate', {}, AB, 'phrase');
    assert.equal(hits.length, 1);
    assert.equal(hits[0]!.duplicates.length, 1);
  });
  test('subject and date filters apply', () => {
    const s = service();
    assert.deepEqual(s.search('F = m a', { subjects: ['biology'] }, ALL, 'formula-equivalent'), []);
    assert.equal(s.search('mitochondria', { dateFrom: '2026-09-04', dateTo: '2026-09-04' }, AB).length, 1);
  });
  test('citations carry notebook, 1-based page, block, date and snapshot', () => {
    const h = service().search('Newton', {}, AB)[0]!;
    assert.equal(h.citation, `notebook ${A}, page 1, block 0, 2026-09-01 (note; snapshot snap_${A}_pg_1)`);
    assert.equal(citation(h), h.citation);
    assert.equal(h.aiProcessingAuthorized, false);
  });
  test('invalid permission is refused', () => {
    code(() => service().search('x', {}, { principal: 'bad principal', notebooks: [A] }), 'INVALID_PERMISSION');
  });
});

describe('F06 v3: memory budget and bounded cache', () => {
  test('default budget is 50 MiB (Agent 7 J-1) and maps to a posting budget', () => {
    const st = new SearchServiceV3().stats();
    assert.equal(st.budgetPostings, Math.floor(DEFAULT_BUDGET_BYTES / BYTES_PER_POSTING_MEASURED));
    code(() => new SearchServiceV3({ memoryBudgetBytes: 1000 }), 'INVALID_INPUT');
  });
  test('a small budget refuses further pages atomically and reports pressure', () => {
    const s = new SearchServiceV3({ memoryBudgetBytes: 1 << 20 });   // ≈ 10,485 postings
    const corpus = syntheticCorpus({ pages: 400, notebooks: 2, seed: 5 });
    for (const n of new Set(corpus.map((r) => r.notebook))) s.optIn(n);
    let refused = 0;
    for (const r of corpus) { try { s.upsert(r); } catch (e) { assert.equal((e as PrototypeError).code, 'INDEX_FULL'); refused++; } }
    const st = s.stats();
    assert.ok(refused > 0);
    assert.ok(st.postings <= st.budgetPostings && st.pressure <= 1 && st.pressure > 0.9);
  });
  test('cache hits until a mutation changes the generation; cache is bounded', () => {
    const s = service();
    s.search('Newton', {}, AB); s.search('Newton', {}, AB);
    assert.equal(s.stats().cacheHits, 1);
    s.upsert(rec(A, 'pg_9', 8, '2026-11-01', 'physics', [{ kind: 'text', content: 'Newton third law', confidence: 0.9 }]));
    assert.equal(s.search('Newton', {}, AB).length, 2);                 // fresh, not the cached result
    for (let i = 0; i < 100; i++) s.search(`term${i}`, {}, AB);
    assert.ok(s.stats().cacheEntries <= 64);
  });
  test('cache never returns results across permission scopes', () => {
    const s = service();
    assert.equal(s.search('mitochondria', {}, ALL).length, 2);   // B copy + C
    assert.ok(!JSON.stringify(s.search('mitochondria', {}, AB)).includes(C));
  });
});

describe('F06 v3: movement, deletion, staleness', () => {
  test('folder move needs no re-index; re-key moves pages and opt-in atomically', () => {
    const s = service();
    assert.equal(s.moveToFolder(A, 'folder_x'), 'no-reindex-needed');
    assert.equal(s.rekeyNotebook(A, 'nb_syn_a2'), 3);
    assert.equal(s.search('Newton', {}, AB).length, 0);              // old grant does not follow the key
    assert.equal(s.search('Newton', {}, { principal: 'owner', notebooks: ['nb_syn_a2'] }).length, 1);
    code(() => s.rekeyNotebook(B, C), 'CONFLICT');
    assert.equal(s.search('mitochondria', {}, AB).length, 1);       // failed re-key left B intact
  });
  test('notebook deletion purges entries and cached results', () => {
    const s = service();
    assert.equal(s.search('mitochondria', {}, ALL).length, 2);
    assert.equal(s.deleteNotebook(B), 2);
    assert.ok(s.search('mitochondria', {}, ALL).every((h) => h.provenance.notebook !== B));
    code(() => s.upsert(RECS[3]!), 'NOT_OPTED_IN');
  });
  test('stale index detected from the live snapshot reference', () => {
    const s = service();
    assert.equal(s.isStale(A, 'pg_1', `snap_${A}_pg_1`), false);
    assert.equal(s.isStale(A, 'pg_1', 'snap_new'), true);
    assert.equal(s.isStale(A, 'pg_404', 'x'), true);
  });
});

describe('F06 v3: restart recovery and interrupted rebuilds', () => {
  test('snapshot + journal replays to the same results', () => {
    const s = service();
    const snap = s.snapshot();
    s.removePage(A, 'pg_3');
    s.upsert(rec(B, 'pg_7', 6, '2026-12-01', 'biology', [{ kind: 'text', content: 'ribosome translation', confidence: 0.9 }]));
    s.rekeyNotebook(C, 'nb_syn_c2');
    const { service: r, report } = SearchServiceV3.recover(snap, s.journalEntries());
    assert.deepEqual(report, { snapshotOk: true, replayed: 3, discarded: 0, rebuildRequired: false });
    const P: SearchPermission = { principal: 'owner', notebooks: [A, B, 'nb_syn_c2'] };
    for (const q of ['ribosome', 'mitochondria', 'Newton']) assert.deepEqual(r.search(q, {}, P), s.search(q, {}, P));
    assert.equal(r.search('p = q - r', {}, P, 'formula-equivalent').length, 0);
  });
  test('torn journal tail is discarded and reported', () => {
    const s = service();
    const snap = s.snapshot();
    s.upsert(rec(A, 'pg_8', 7, '2026-12-01', 'physics', [{ kind: 'text', content: 'momentum', confidence: 0.9 }]));
    s.upsert(rec(A, 'pg_9', 8, '2026-12-02', 'physics', [{ kind: 'text', content: 'impulse', confidence: 0.9 }]));
    const j = [...s.journalEntries()];
    j[1] = j[1]!.slice(0, j[1]!.length - 7);                       // torn write
    const { service: r, report } = SearchServiceV3.recover(snap, j);
    assert.deepEqual(report, { snapshotOk: true, replayed: 1, discarded: 1, rebuildRequired: false });
    assert.equal(r.search('momentum', {}, AB).length, 1);
    assert.equal(r.search('impulse', {}, AB).length, 0);
  });
  test('out-of-order journal entry stops replay', () => {
    const s = service();
    const snap = s.snapshot();
    s.removePage(A, 'pg_1'); s.removePage(A, 'pg_2');
    const j = [...s.journalEntries()].reverse();
    assert.equal(SearchServiceV3.recover(snap, j).report.replayed, 0);
  });
  test('corrupt snapshot fails closed: empty index, rebuild required', () => {
    const s = service();
    const snap = s.snapshot().replace('Newton', 'Newtom');
    const { service: r, report } = SearchServiceV3.recover(snap, []);
    assert.equal(report.rebuildRequired, true);
    assert.equal(report.snapshotOk, false);
    assert.equal(r.stats().records, 0);
  });
  test('interrupted rebuild keeps serving the live index and resumes deterministically', () => {
    const s = service();
    const before = s.search('mitochondria', {}, ALL);
    const source = RECS.filter((r) => r.notebook !== C);
    const cp = s.startRebuild(source);
    const mid = s.stepRebuild(2);
    assert.equal(mid.cursor, 2);
    assert.deepEqual(s.search('mitochondria', {}, ALL), before);     // live index unaffected
    code(() => s.commitRebuild(), 'REBUILD_INCOMPLETE');
    // simulated restart: shadow lost, resumed from the checkpoint with the same source
    const s2 = service();
    const resumed = s2.resumeRebuild(source, mid);
    assert.equal(resumed.cursor, 2);
    s2.stepRebuild(100);
    const { records, snapshot } = s2.commitRebuild();
    assert.equal(records, source.length);
    assert.equal(s2.search('private', {}, ALL).length, 0);           // C pages absent from the authoritative source
    assert.equal(SearchServiceV3.recover(snapshot, []).service.stats().records, source.length);
    code(() => s2.resumeRebuild(source, { ...cp, total: 99 }), 'INVALID_CHECKPOINT');
  });
});
