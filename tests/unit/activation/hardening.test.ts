// P1c activation hardening (Agent 2): moved and copied commands, export changes, baseline
// coverage, interrupted sweeps, corrupted state and conservative suppression. Synthetic only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { IdentitySource } from '../../../src/activation/index.ts';
import { commandIdentities, createActivationEngine, createLockController, sha256Hex, shapeHash, strokeClaimId, strokeHash } from '../../../src/activation/index.ts';
import type { NotebookHandle, PrivateStore, Stroke } from '../../../src/contracts/index.ts';
import type { SyntheticLine } from '../../../src/recognition/index.ts';
import { lineToBlock } from '../../../src/recognition/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';
import { NB, NB2, result } from '../../fixtures/recognition/synthetic.ts';

const nbKey = async (n: NotebookHandle) => `stable-key-${n}`;
const WITH_PAGES: IdentitySource = { notebookKey: nbKey, pageKey: async (n, _s, i) => `page-key-${n}-${i}` };
const STROKES_ONLY: IdentitySource = { notebookKey: nbKey, pageKey: async () => null };

async function setup(identity: IdentitySource, opts: { sweep?: boolean; store?: PrivateStore; pages?: number } = {}) {
  const store = opts.store ?? createMemoryStore();
  const lock = createLockController(store);
  await lock.pcUnlock();
  const engine = createActivationEngine(store, lock, { aiControlNotebook: null, identity });
  const l = await lock.read();
  // P1d (S6-D02): notebooks are baselined explicitly (empty: nothing written yet), then listed.
  if (opts.sweep !== false && !l.locked) {
    // Identity-less setups cannot baseline (and cannot activate anything either).
  // P1f (S6-D01d): the baseline covers `pages` pages; a page first seen later is baselined on first sight.
  for (const n of [NB, NB2]) await engine.baseline({ notebook: n, pages: Array.from({ length: opts.pages ?? 1 }, (_, i) => ({ result: result([], i) })) });
    await engine.completeBaselineSweep(l.epoch, [NB, NB2]);
  }
  return { store, lock, engine, epoch: l.locked ? '' : l.epoch };
}

function strokesFor(lines: readonly SyntheticLine[], salt = 0, dx = 0, dy = 0): Stroke[] {
  return lines.map((l, i) => {
    const b = lineToBlock(l, i).bbox;
    const h = sha256Hex(`${l.text}|${l.line ?? i}|${salt}`);
    return { points: [0, 1, 2, 3, 4, 5].map((k) => ({ x: b.x + dx + 5 + k * 7 + (parseInt(h[k]!, 16) % 5), y: b.y + dy + 6 + parseInt(h[k + 6]!, 16) * 2 })) };
  });
}
/** A page whose recognized boxes and strokes are shifted together (a lasso move). */
function movedPage(lines: readonly SyntheticLine[], dx: number, dy: number, pageIndex = 0, strokesFrom: readonly SyntheticLine[] = lines) {
  const r = result(lines, pageIndex);
  return {
    result: { ...r, blocks: r.blocks.map((b) => ({ ...b, bbox: { ...b.bbox, x: b.bbox.x + dx, y: b.bbox.y + dy } })) },
    strokes: strokesFor(strokesFrom, 0, dx, dy),
  };
}
const sPage = (lines: readonly SyntheticLine[], pageIndex = 0, salt = 0) => ({ result: result(lines, pageIndex), strokes: strokesFor(lines, salt) });
const iPage = (lines: readonly SyntheticLine[], pageIndex = 0) => ({ result: result(lines, pageIndex) });
const Q = [{ text: 'What is a vector?', line: 0 }, { text: 'ANSWER', line: 1 }];

describe('stroke shape identity', () => {
  test('shape hashes ignore translation; tiny marks have none', () => {
    const s: Stroke = { points: [{ x: 10, y: 10 }, { x: 14, y: 18 }, { x: 22, y: 19 }, { x: 30, y: 12 }] };
    const moved: Stroke = { points: s.points.map((p) => ({ x: p.x + 200.2, y: p.y - 40.1 })) };
    assert.equal(shapeHash(s), shapeHash(moved));
    assert.notEqual(strokeHash(s), strokeHash(moved), 'positional hashes differ');
    assert.equal(shapeHash({ points: [{ x: 1, y: 1 }, { x: 2, y: 2 }] }), null, 'too few points');
    assert.equal(shapeHash({ points: [{ x: 1, y: 1 }, { x: 2, y: 2 }, { x: 1, y: 2 }, { x: 2, y: 1 }] }), null, 'too small');
    const dot: Stroke = { points: [{ x: 5, y: 5 }] };
    assert.equal(strokeClaimId(dot), strokeHash(dot), 'weak strokes fall back to their position');
  });

  test('both identities are computed when strokes and a page key exist', () => {
    const lines = [{ text: 'ANSWER', line: 1 }];
    const ids = commandIdentities('stable-key-x', 'ANSWER', lineToBlock(lines[0]!, 0).bbox, strokesFor(lines), 'page-key-abcdef');
    assert.equal(ids?.primary.mode, 'strokes');
    assert.ok(ids?.strokes !== null && ids?.cell !== null);
    assert.equal(commandIdentities('stable-key-x', 'ANSWER', lineToBlock(lines[0]!, 0).bbox, undefined, null), null);
  });
});

describe('no duplicate answers after movement, copying or export changes', () => {
  test('moving an answered ANSWER with the lasso does not answer it again', async () => {
    const { engine } = await setup(STROKES_ONLY);
    assert.equal((await engine.processBatch({ notebook: NB, pages: [sPage(Q)] })).answers.length, 1);
    const d = await engine.processBatch({ notebook: NB, pages: [movedPage(Q, 37, 211)] });
    assert.equal(d.answers.length, 0);
    assert.ok(d.notes.some((n) => n.type === 'duplicate'));
  });

  test('a copied page (same strokes on another page) does not answer again', async () => {
    const { engine } = await setup(WITH_PAGES);
    assert.equal((await engine.processBatch({ notebook: NB, pages: [sPage(Q, 0)] })).answers.length, 1);
    const d = await engine.processBatch({ notebook: NB, pages: [sPage(Q, 0), sPage(Q, 1)] });
    assert.equal(d.answers.length, 0, 'the copy on a new page key is caught by its stroke shapes');
  });

  test('stroke additions and partial deletions around an answered ANSWER do not re-trigger', async () => {
    const { engine } = await setup(STROKES_ONLY);
    const strokes = strokesFor(Q);
    assert.equal((await engine.processBatch({ notebook: NB, pages: [{ result: result(Q), strokes }] })).answers.length, 1);
    const box = lineToBlock(Q[1]!, 1).bbox;
    const underline: Stroke = { points: [0, 1, 2, 3, 4, 5, 6].map((k) => ({ x: box.x + k * 9, y: box.y + box.height - 2 + (k % 2) })) };
    assert.equal((await engine.processBatch({ notebook: NB, pages: [{ result: result(Q), strokes: [...strokes, underline] }] })).answers.length, 0, 'added stroke');
    const extra: Stroke = { points: [0, 1, 2, 3, 4].map((k) => ({ x: box.x + 30 + k * 5, y: box.y + 10 + k * 3 })) };
    // Part of the old command rewritten: still shares claimed strokes, so it stays consumed.
    assert.equal((await engine.processBatch({ notebook: NB, pages: [{ result: result(Q), strokes: [strokes[0]!, strokes[1]!, extra] }] })).answers.length, 0);
  });

  test('an answered command later exported WITHOUT strokes is caught by its page-cell claim', async () => {
    const { engine } = await setup(WITH_PAGES);
    assert.equal((await engine.processBatch({ notebook: NB, pages: [sPage(Q)] })).answers.length, 1);
    const d = await engine.processBatch({ notebook: NB, pages: [iPage(Q)] });
    assert.equal(d.answers.length, 0);
    assert.ok(d.notes.some((n) => n.type === 'duplicate'));
  });

  test('an answered command exported first without strokes, later with them, is caught too', async () => {
    const { engine } = await setup(WITH_PAGES);
    assert.equal((await engine.processBatch({ notebook: NB, pages: [iPage(Q)] })).answers.length, 1);
    assert.equal((await engine.processBatch({ notebook: NB, pages: [sPage(Q)] })).answers.length, 0);
  });

  test('page reordering with both identities available does not re-trigger', async () => {
    const keys = new Map<number, string>([[0, 'page-key-first'], [1, 'page-key-second']]);
    const id: IdentitySource = { notebookKey: nbKey, pageKey: async (_n, _s, i) => keys.get(i) ?? null };
    const { engine } = await setup(id, { pages: 2 });
    const other = [{ text: 'Define osmosis.', line: 0 }, { text: 'ANSWER', line: 1 }];
    assert.equal((await engine.processBatch({ notebook: NB, pages: [sPage(Q, 0), sPage(other, 1, 7)] })).answers.length, 2);
    keys.set(0, 'page-key-second'); keys.set(1, 'page-key-first');
    assert.equal((await engine.processBatch({ notebook: NB, pages: [sPage(other, 0, 7), sPage(Q, 1)] })).answers.length, 0);
    assert.equal((await engine.processBatch({ notebook: NB, pages: [iPage(other, 0), iPage(Q, 1)] })).answers.length, 0);
  });

  test('two ANSWERs in one batch that share a mark are both answered only once', async () => {
    const { engine } = await setup(STROKES_ONLY);
    const two = [{ text: 'q1', line: 0 }, { text: 'ANSWER', line: 1 }, { text: 'q2', line: 4 }, { text: 'ANSWER', line: 5 }];
    const d = await engine.processBatch({ notebook: NB, pages: [sPage(two)] });
    assert.equal(d.answers.length, 2);
    assert.equal((await engine.processBatch({ notebook: NB, pages: [sPage(two)] })).answers.length, 0);
  });
});

describe('epoch baseline completeness (an old ANSWER never activates after unlocking)', () => {
  test('baseline from strokes + page keys; later export without strokes: the old ANSWER stays consumed', async () => {
    const { engine } = await setup(WITH_PAGES, { sweep: false });
    assert.equal(await engine.baseline({ notebook: NB, pages: [sPage(Q)] }), 'established');
    const d = await engine.processBatch({ notebook: NB, pages: [iPage(Q)] });
    assert.equal(d.answers.length, 0);
    assert.ok(d.notes.some((n) => n.type === 'duplicate' || n.type === 'pre-existing'));
  });

  test('baseline that could not see strokes or page keys: later commands are consumed, never answered (fail closed)', async () => {
    let pk: string | null = null;
    const id: IdentitySource = { notebookKey: nbKey, pageKey: async () => pk };
    const { engine } = await setup(id, { sweep: false });
    // Image-only export without page keys: the baseline cannot cover anything.
    assert.equal(await engine.baseline({ notebook: NB, pages: [iPage(Q)] }), 'established');
    pk = 'page-key-now-known';
    const d = await engine.processBatch({ notebook: NB, pages: [sPage(Q)] });
    assert.equal(d.answers.length, 0);
    assert.ok(d.notes.some((n) => n.type === 'baseline-incomplete'));
  });

  test('baseline with strokes but no page keys; a later export with only page keys is not covered', async () => {
    let pk: string | null = null;
    const id: IdentitySource = { notebookKey: nbKey, pageKey: async () => pk };
    const { engine } = await setup(id, { sweep: false });
    assert.equal(await engine.baseline({ notebook: NB, pages: [sPage([{ text: 'notes', line: 0 }])] }), 'established');
    pk = 'page-key-later';
    const later = [{ text: 'notes', line: 0 }, { text: 'ANSWER', line: 3 }];
    const d = await engine.processBatch({ notebook: NB, pages: [iPage(later)] });
    assert.equal(d.answers.length, 0, 'conservative: the baseline could not have seen this command in page-cell mode');
    assert.ok(d.notes.some((n) => n.type === 'baseline-incomplete'));
    // Through the covered mode (strokes), genuinely new writing is answered normally.
    assert.equal((await engine.processBatch({ notebook: NB, pages: [sPage([{ text: 'notes', line: 0 }, { text: 'ANSWER', line: 6 }], 0, 5)] })).answers.length, 1);
  });

  test('page-cell baselines: an old ANSWER the baseline recognizer missed is still consumed when read later', async () => {
    const { engine } = await setup(WITH_PAGES, { sweep: false });
    // At baseline time, recognition read the old command too poorly to count as a command.
    assert.equal(await engine.baseline({ notebook: NB, pages: [iPage([{ text: 'old q', line: 0 }, { text: 'ANSWER', line: 1, confidence: 0.4 }])] }), 'established');
    const d = await engine.processBatch({ notebook: NB, pages: [iPage([{ text: 'old q', line: 0 }, { text: 'ANSWER', line: 1 }])] });
    assert.equal(d.answers.length, 0);
    assert.ok(d.notes.some((n) => n.type === 'pre-existing'));
    // A new command in empty space on the same page activates.
    assert.equal((await engine.processBatch({ notebook: NB, pages: [iPage([{ text: 'old q', line: 0 }, { text: 'ANSWER', line: 1 }, { text: 'new q', line: 6 }, { text: 'ANSWER', line: 7 }])] })).answers.length, 1);
  });

  test('an old ANSWER moved to a new place after the unlock is still pre-existing', async () => {
    const { engine } = await setup(STROKES_ONLY, { sweep: false });
    assert.equal(await engine.baseline({ notebook: NB, pages: [sPage(Q)] }), 'established');
    assert.equal((await engine.processBatch({ notebook: NB, pages: [movedPage(Q, 0, 400)] })).answers.length, 0);
  });

  test('a sweep naming a notebook without a baseline for this epoch is refused (interrupted sweep)', async () => {
    const { engine, epoch } = await setup(STROKES_ONLY, { sweep: false });
    assert.equal(await engine.baseline({ notebook: NB, pages: [sPage(Q)] }), 'established');
    // The sweep was interrupted before NB2 was baselined.
    assert.equal(await engine.completeBaselineSweepChecked(epoch, [NB, NB2]), 'missing-baselines');
    assert.equal(await engine.completeBaselineSweep(epoch, [NB, NB2]), false);
    // NB2 is therefore not armed: its first look is a baseline, its old ANSWER never fires.
    const d = await engine.processBatch({ notebook: NB2, pages: [sPage(Q)] });
    assert.equal(d.answers.length, 0);
    assert.ok(d.notes.some((n) => n.type === 'baseline-established'));
    assert.equal(await engine.completeBaselineSweepChecked(epoch, [NB, NB2]), 'complete');
  });

  test('a sweep naming a notebook without trusted identity is refused', async () => {
    const id: IdentitySource = { notebookKey: async (n) => (n === NB2 ? null : `stable-key-${n}`), pageKey: async () => null };
    const { engine, epoch } = await setup(id, { sweep: false });
    assert.equal(await engine.baseline({ notebook: NB, pages: [sPage(Q)] }), 'established');
    assert.equal(await engine.completeBaselineSweepChecked(epoch, [NB, NB2]), 'identity-unavailable');
  });

  test('a baseline from a previous epoch does not count for the new one', async () => {
    const { engine, lock } = await setup(STROKES_ONLY, { sweep: false });
    assert.equal(await engine.baseline({ notebook: NB, pages: [sPage([{ text: 'notes', line: 0 }])] }), 'established');
    await lock.pcLock(); await lock.pcUnlock();
    const l = await lock.read();
    assert.equal(l.locked, false);
    if (!l.locked) assert.equal(await engine.completeBaselineSweepChecked(l.epoch, [NB]), 'missing-baselines');
  });

  test('a crash in the middle of establishing a baseline leaves no record: the next batch is a baseline again', async () => {
    const store = createMemoryStore();
    let failPut = false;
    const flaky: PrivateStore = { ...store, put: async (ns, k, v) => { if (failPut && k.startsWith('base-')) throw new Error('crash'); return store.put(ns, k, v); } };
    const { engine } = await setup(STROKES_ONLY, { sweep: false, store: flaky });
    failPut = true;
    await assert.rejects(engine.baseline({ notebook: NB, pages: [sPage(Q)] }));
    failPut = false;
    const d = await engine.processBatch({ notebook: NB, pages: [sPage(Q)] });
    assert.equal(d.answers.length, 0);
    assert.ok(d.notes.some((n) => n.type === 'baseline-established' || n.type === 'pre-existing'));
  });

  test('corrupt or old-format baseline records are treated as absent (fail closed)', async () => {
    for (const bad of ['{nope', JSON.stringify({ v: 1, epoch: 'x', fps: [] }), JSON.stringify({ v: 2, epoch: 'x', fps: [], occ: [], cover: 'yes' })]) {
      const { engine, store, epoch } = await setup(STROKES_ONLY, { sweep: false });
      const value = bad.replace('"x"', JSON.stringify(epoch));
      await store.put('activation', 'base-' + sha256Hex('stable-key-' + NB), new TextEncoder().encode(value));
      const d = await engine.processBatch({ notebook: NB, pages: [sPage(Q)] });
      assert.equal(d.answers.length, 0, bad);
      assert.ok(d.notes.some((n) => n.type === 'baseline-established'), bad);
    }
  });
});

describe('locks and identity', () => {
  test('a genuinely new LOCK AI is honoured even without any identity, and wins over ANSWER', async () => {
    const id: IdentitySource = { notebookKey: async () => null, pageKey: async () => null };
    const { engine, lock } = await setup(id);
    const d = await engine.processBatch({ notebook: NB, pages: [iPage([{ text: 'q', line: 0 }, { text: 'ANSWER', line: 1 }, { text: 'LOCK AI', line: 3 }])] });
    assert.equal(d.answers.length, 0);
    assert.ok(d.notes.some((n) => n.type === 'lock-applied'));
    assert.equal((await lock.read()).locked, true);
  });

  test('a baseline-incomplete LOCK AI is still consumed without unlocking anything', async () => {
    const id: IdentitySource = { notebookKey: nbKey, pageKey: async () => null };
    const { engine, lock } = await setup(id, { sweep: false });
    assert.equal(await engine.baseline({ notebook: NB, pages: [iPage([{ text: 'notes', line: 0 }])] }), 'established');
    await engine.processBatch({ notebook: NB, pages: [sPage([{ text: 'notes', line: 0 }, { text: 'LOCK AI', line: 3 }])] });
    assert.equal((await lock.read()).locked, false, 'documented: an uncovered LOCK AI is treated as pre-existing (see ACTIVATION-SAFETY.md)');
  });
});

describe('conservative suppression (documented)', () => {
  test('a new command whose strokes are shape-identical to a claimed one is suppressed', async () => {
    // Real handwriting is never point-for-point identical; a pasted copy is. Suppression is the
    // safe direction: the student writes ANSWER again by hand.
    const { engine } = await setup(STROKES_ONLY);
    assert.equal((await engine.processBatch({ notebook: NB, pages: [sPage(Q)] })).answers.length, 1);
    const pasted = [...Q, { text: 'q2', line: 5 }];
    const page2 = { result: result([...pasted, { text: 'ANSWER', line: 6 }]), strokes: [...strokesFor(pasted), ...strokesFor([{ text: 'ANSWER', line: 1 }]).map((s) => ({ points: s.points.map((p) => ({ x: p.x, y: p.y + 300 })) }))] };
    const d = await engine.processBatch({ notebook: NB, pages: [page2] });
    assert.equal(d.answers.length, 0);
  });

  test('tiny marks (dots) shared by two different commands do not suppress the second', async () => {
    const { engine } = await setup(STROKES_ONLY);
    const a = [{ text: 'ANSWER', line: 1 }];
    const b = [{ text: 'ANSWER', line: 6 }];
    const dot = (y: number): Stroke => ({ points: [{ x: 90, y }] });
    const p1 = { result: result(a), strokes: [...strokesFor(a), dot(100 + 60 + 20)] };
    assert.equal((await engine.processBatch({ notebook: NB, pages: [p1] })).answers.length, 1);
    const p2 = { result: result([...a, ...b]), strokes: [...p1.strokes, ...strokesFor(b, 2), dot(100 + 6 * 60 + 20)] };
    assert.equal((await engine.processBatch({ notebook: NB, pages: [p2] })).answers.length, 1);
  });
});
