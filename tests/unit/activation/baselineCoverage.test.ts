// P1f section D (S6-D01d and related): a baseline must prove what it covered. Synthetic only.
//   - page indexes must be exactly 0..n-1 (missing first/middle pages and duplicates are refused);
//   - only TRUSTED page-count evidence (device metadata, never the export's own PDF page tree) can
//     prove the LAST page was seen; without it, a page first seen later is baselined on sight;
//   - cached recognition never establishes or extends a baseline.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { CommandProvenance, IdentitySource, PageCountEvidence } from '../../../src/activation/index.ts';
import { createActivationEngine, createLockController, sha256Hex, trustedPageCount } from '../../../src/activation/index.ts';
import type { Stroke } from '../../../src/contracts/index.ts';
import type { SyntheticLine } from '../../../src/recognition/index.ts';
import { lineToBlock } from '../../../src/recognition/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';
import { NB, result } from '../../fixtures/recognition/synthetic.ts';

const ID: IdentitySource = { notebookKey: async (n) => `stable-key-${n}`, pageKey: async (n, _s, i) => `page-key-${n}-${i}` };
function strokesFor(lines: readonly SyntheticLine[], salt = 0): Stroke[] {
  return lines.map((l, i) => {
    const b = lineToBlock(l, i).bbox;
    const h = sha256Hex(`${l.text}|${l.line ?? i}|${salt}`);
    return { points: [0, 1, 2, 3, 4, 5].map((k) => ({ x: b.x + 5 + k * 7 + (parseInt(h[k]!, 16) % 5), y: b.y + 6 + parseInt(h[k + 6]!, 16) * 2 })) };
  });
}
const sPage = (lines: readonly SyntheticLine[], pageIndex = 0, salt = 0, extra: { cached?: boolean } = {}) => ({ result: result(lines, pageIndex), strokes: strokesFor(lines, salt), ...extra });
const QUESTION: SyntheticLine[] = [{ text: 'What is a synthetic vector?', line: 0 }, { text: 'ANSWER', line: 1 }];
const NOTES: SyntheticLine[] = [{ text: 'Notes about forces', line: 0 }];
const NEW_Q: SyntheticLine[] = [{ text: 'Define a synthetic field', line: 4 }, { text: 'ANSWER', line: 5 }];

async function setup(opts: { pageCount?: PageCountEvidence; provenance?: CommandProvenance } = {}) {
  const store = createMemoryStore();
  const lock = createLockController(store);
  await lock.pcUnlock();
  const engine = createActivationEngine(store, lock, { aiControlNotebook: null, identity: ID, ...opts });
  return { store, lock, engine };
}
const counted = (n: () => number, source: string = 'device-metadata'): PageCountEvidence => ({ expectedPageCount: async () => ({ count: n(), source } as never) });
const types = (d: { notes: readonly { type: string }[] }) => d.notes.map((n) => n.type);

describe('S6-D01d: a missing LAST page (no trusted page count)', () => {
  test('the locked-period ANSWER on the page that reappears never runs; the page is baselined on first sight', async () => {
    const { engine } = await setup();
    const first = await engine.processBatch({ notebook: NB, pages: [sPage(NOTES, 0)] }); // the export lost page 1
    assert.ok(types(first).includes('baseline-established'));
    const later = await engine.processBatch({ notebook: NB, pages: [sPage(NOTES, 0), sPage(QUESTION, 1)] });
    assert.equal(later.answers.length, 0);
    assert.ok(later.notes.some((n) => n.type === 'pages-baselined-late' && n.pages.join() === '1'));
    assert.equal((await engine.processBatch({ notebook: NB, pages: [sPage(NOTES, 0), sPage(QUESTION, 1)] })).answers.length, 0, 'never on a later look either');
  });

  test('positive control: a NEW ANSWER written on that page afterwards is answered', async () => {
    const { engine } = await setup();
    await engine.processBatch({ notebook: NB, pages: [sPage(NOTES, 0)] });
    await engine.processBatch({ notebook: NB, pages: [sPage(NOTES, 0), sPage(QUESTION, 1)] });
    const d = await engine.processBatch({ notebook: NB, pages: [sPage(NOTES, 0), sPage([...QUESTION, ...NEW_Q], 1)] });
    assert.equal(d.answers.length, 1);
  });

  test('known cost (owner decision): without trusted evidence, a brand-new page whose question and ANSWER are first seen together is NOT answered', async () => {
    const { engine } = await setup();
    await engine.processBatch({ notebook: NB, pages: [sPage(NOTES, 0)] });
    const d = await engine.processBatch({ notebook: NB, pages: [sPage(NOTES, 0), sPage(NEW_Q, 1)] });
    assert.equal(d.answers.length, 0, 'indistinguishable from a page the first export missed: fail closed');
  });

  test('a LOCK AI on a late page is honoured (lock wins), with the owner asked to confirm its age', async () => {
    const { engine, lock } = await setup();
    await engine.processBatch({ notebook: NB, pages: [sPage(NOTES, 0)] });
    const d = await engine.processBatch({ notebook: NB, pages: [sPage(NOTES, 0), sPage([{ text: 'LOCK AI', line: 0 }, ...NEW_Q], 1)] });
    assert.equal(d.answers.length, 0);
    assert.equal((await lock.read()).locked, true);
    assert.ok(types(d).includes('lock-age-unknown'));
  });

  test('a LOCK AI on a late page proven older than the unlock is historical (never re-locks)', async () => {
    const provenance: CommandProvenance = { pageUnchangedSinceEpochStart: async () => true };
    const { engine, lock } = await setup({ provenance });
    await engine.processBatch({ notebook: NB, pages: [sPage(NOTES, 0)] });
    const d = await engine.processBatch({ notebook: NB, pages: [sPage(NOTES, 0), sPage([{ text: 'LOCK AI', line: 0 }], 1)] });
    assert.equal((await lock.read()).locked, false);
    assert.ok(types(d).includes('historical-lock-ignored'));
  });

  test('a copied page (same strokes on a new page) never activates twice', async () => {
    const { engine } = await setup({ pageCount: counted(() => 1) });
    await engine.processBatch({ notebook: NB, pages: [sPage(NOTES, 0)] });
    assert.equal((await engine.processBatch({ notebook: NB, pages: [sPage([...NOTES, ...NEW_Q], 0)] })).answers.length, 1);
    const copied = await engine.processBatch({ notebook: NB, pages: [sPage([...NOTES, ...NEW_Q], 0), sPage([...NOTES, ...NEW_Q], 1)] });
    assert.equal(copied.answers.length, 0);
    assert.ok(types(copied).includes('duplicate'));
  });
});

describe('trusted page-count evidence (adapter for Agent 1)', () => {
  test('a first export missing the last page is refused as a baseline (count mismatch); the complete one establishes it', async () => {
    let pages = 2;
    const { engine } = await setup({ pageCount: counted(() => pages) });
    const partial = await engine.processBatch({ notebook: NB, pages: [sPage(NOTES, 0)] });
    assert.ok(partial.notes.some((n) => n.type === 'baseline-deferred' && n.reason === 'page-count-mismatch'));
    const full = await engine.processBatch({ notebook: NB, pages: [sPage(NOTES, 0), sPage(QUESTION, 1)] });
    assert.ok(types(full).includes('baseline-established'));
    assert.equal(full.answers.length, 0, 'the locked-period ANSWER is baselined');
    pages = 3;
    const fresh = await engine.processBatch({ notebook: NB, pages: [sPage(NOTES, 0), sPage(QUESTION, 1), sPage(NEW_Q, 2)] });
    assert.equal(fresh.answers.length, 1, 'with a proven-complete baseline, a page added later is genuinely new');
  });

  test('untrusted or malformed evidence counts as unknown (never as proof)', () => {
    for (const v of [null, undefined, 3, {}, { count: 2, source: 'pdf-page-tree' }, { count: 2, source: 'export' }, { count: 0, source: 'device-metadata' },
      { count: -1, source: 'device-metadata' }, { count: 2.5, source: 'device-metadata' }, { count: Number.NaN, source: 'device-metadata' },
      { count: 1e9, source: 'device-metadata' }, { count: '2', source: 'device-metadata' }]) {
      assert.equal(trustedPageCount(v), null, JSON.stringify(v));
    }
    assert.equal(trustedPageCount({ count: 2, source: 'device-metadata' }), 2);
  });

  test('a PDF page-tree count is not trusted: the baseline stays unproven and a late page is baselined on sight', async () => {
    const { engine } = await setup({ pageCount: counted(() => 1, 'pdf-page-tree') });
    await engine.processBatch({ notebook: NB, pages: [sPage(NOTES, 0)] });
    assert.equal((await engine.processBatch({ notebook: NB, pages: [sPage(NOTES, 0), sPage(QUESTION, 1)] })).answers.length, 0);
  });

  test('evidence that throws counts as unknown (fail closed, nothing crashes)', async () => {
    const { engine } = await setup({ pageCount: { expectedPageCount: async () => { throw new Error('metadata unavailable'); } } });
    assert.ok(types(await engine.processBatch({ notebook: NB, pages: [sPage(NOTES, 0)] })).includes('baseline-established'));
    assert.equal((await engine.processBatch({ notebook: NB, pages: [sPage(NOTES, 0), sPage(QUESTION, 1)] })).answers.length, 0);
  });
});

describe('incomplete exports never establish a baseline', () => {
  test('missing FIRST page (indexes start at 1)', async () => {
    const { engine } = await setup();
    const d = await engine.processBatch({ notebook: NB, pages: [sPage(QUESTION, 1)] });
    assert.ok(d.notes.some((n) => n.type === 'baseline-deferred' && n.reason === 'index-gap'));
    assert.equal(d.answers.length, 0);
  });
  test('missing MIDDLE page (index gap)', async () => {
    const { engine } = await setup();
    const d = await engine.processBatch({ notebook: NB, pages: [sPage(NOTES, 0), sPage(QUESTION, 2)] });
    assert.ok(d.notes.some((n) => n.type === 'baseline-deferred' && n.reason === 'index-gap'));
  });
  test('duplicate page indexes are an invalid batch', async () => {
    const { engine } = await setup();
    assert.deepEqual(types(await engine.processBatch({ notebook: NB, pages: [sPage(NOTES, 0), sPage(QUESTION, 0)] })), ['invalid-batch']);
  });
  test('an export marked incomplete (a page failed recognition)', async () => {
    const { engine } = await setup();
    assert.ok(types(await engine.processBatch({ notebook: NB, pages: [sPage(QUESTION, 0)], complete: false })).includes('baseline-deferred-incomplete'));
  });
  test('explicit baseline(): gaps and count mismatches are refused', async () => {
    const { engine } = await setup({ pageCount: counted(() => 3) });
    assert.equal(await engine.baseline({ notebook: NB, pages: [sPage(NOTES, 0), sPage(NOTES, 1)] }), 'invalid-batch');
    assert.equal(await engine.baseline({ notebook: NB, pages: [sPage(NOTES, 0), sPage(NOTES, 2), sPage(NOTES, 3)] }), 'invalid-batch');
  });
});

describe('stale (cached) recognition never establishes or extends a baseline', () => {
  test('a batch served from cache cannot establish the first baseline', async () => {
    const { engine } = await setup();
    const d = await engine.processBatch({ notebook: NB, pages: [sPage(QUESTION, 0, 0, { cached: true })] });
    assert.ok(d.notes.some((n) => n.type === 'baseline-deferred' && n.reason === 'cached-recognition'));
    assert.equal(d.answers.length, 0);
    const fresh = await engine.processBatch({ notebook: NB, pages: [sPage(QUESTION, 0)] });
    assert.ok(types(fresh).includes('baseline-established'));
    assert.equal(fresh.answers.length, 0, 'the locked-period ANSWER is baselined by the fresh look');
  });
  test('a cached late page waits (not consumed, not answered) until it is recognized fresh', async () => {
    const { engine } = await setup();
    await engine.processBatch({ notebook: NB, pages: [sPage(NOTES, 0)] });
    const d = await engine.processBatch({ notebook: NB, pages: [sPage(NOTES, 0), sPage(QUESTION, 1, 0, { cached: true })] });
    assert.ok(d.notes.some((n) => n.type === 'baseline-deferred' && n.reason === 'cached-recognition'));
    assert.equal(d.answers.length, 0);
    const f = await engine.processBatch({ notebook: NB, pages: [sPage(NOTES, 0), sPage(QUESTION, 1)] });
    assert.ok(types(f).includes('pages-baselined-late'));
    assert.equal(f.answers.length, 0);
  });
  test('cached recognition MAY serve incremental work on covered pages', async () => {
    const { engine } = await setup();
    await engine.processBatch({ notebook: NB, pages: [sPage(NOTES, 0)] });
    const d = await engine.processBatch({ notebook: NB, pages: [sPage([...NOTES, ...NEW_Q], 0, 0, { cached: true })] });
    assert.equal(d.answers.length, 1);
  });
});

describe('restored and legacy baseline records', () => {
  test('a baseline record without page coverage (written before P1f) is treated as absent: re-established, nothing answered', async () => {
    const { engine, store } = await setup();
    await engine.processBatch({ notebook: NB, pages: [sPage(NOTES, 0)] });
    for (const k of await store.keys('activation')) if (k.startsWith('base-')) {
      const rec = JSON.parse(new TextDecoder().decode((await store.get('activation', k))!));
      delete rec.pages; delete rec.countTrusted;
      await store.put('activation', k, new TextEncoder().encode(JSON.stringify(rec)));
    }
    const d = await engine.processBatch({ notebook: NB, pages: [sPage(NOTES, 0), sPage(QUESTION, 1)] });
    assert.ok(types(d).includes('baseline-established'));
    assert.equal(d.answers.length, 0);
  });
  test('a baseline restored from an earlier epoch is ignored after a new unlock', async () => {
    const { engine, store, lock } = await setup();
    await engine.processBatch({ notebook: NB, pages: [sPage(NOTES, 0)] });
    const saved = new Map<string, Uint8Array>();
    for (const k of await store.keys('activation')) if (k.startsWith('base-')) saved.set(k, (await store.get('activation', k))!);
    await lock.pcLock(); await lock.pcUnlock();
    for (const [k, v] of saved) await store.put('activation', k, v);
    const d = await engine.processBatch({ notebook: NB, pages: [sPage(NOTES, 0), sPage(QUESTION, 1)] });
    assert.ok(types(d).includes('baseline-established'), 'the old-epoch record does not count');
    assert.equal(d.answers.length, 0);
  });
});
