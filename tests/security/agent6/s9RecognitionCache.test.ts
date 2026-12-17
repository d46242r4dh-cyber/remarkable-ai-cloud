// Agent 6 S9: Agent 2's recognition cache (src/recognition/staged.ts), which Agent 5's reference root now enables by
// default (I-1). A cached reading must never stand in for a page whose content changed: a stale reading could keep a
// crossed-out command alive or hide a newly written LOCK AI. Synthetic pages and a counting local recognizer only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadOptional, needs } from './support.ts';

const ST = 'src/recognition/staged.ts';
const R: any = await loadOptional(ST);
const ready = typeof R?.createRecognitionCache === 'function' && typeof R?.recognizeStaged === 'function'
  ? needs(ST) : { skip: 'no recognition cache on this branch' };

type Pt = { x: number; y: number; pressure?: number };
const stroke = (x0: number, y0: number): { points: Pt[] } => ({ points: [0, 1, 2, 3].map((i) => ({ x: x0 + 5 * i, y: y0 + (i % 2), pressure: 0.5 })) });
const page = (strokes: { points: Pt[] }[], snapshot = 'snap-a6-1', pageIndex = 0) =>
  ({ snapshot, notebook: 'nb-a6-cache', pageIndex, width: 1404, height: 1872, strokes });

/** A local recognizer that reads the strokes it is given (so a stale reading shows), and counts its calls. */
function counting() {
  const calls: number[] = [];
  const provider = {
    info: { name: 'a6-counting', mock: false, input: 'strokes', local: true },
    async recognize(p: ReturnType<typeof page>) {
      calls.push(p.pageIndex);
      const sig = p.strokes.map((s) => s.points.map((q) => `${q.x},${q.y},${q.pressure ?? '-'}`).join(';')).join('|');
      return [{ kind: 'text', content: `strokes ${p.strokes.length} sig ${sig}`, confidence: 0.99, bbox: { x: 10, y: 10, width: 100, height: 40 } }];
    },
  };
  return { provider, calls };
}
async function run(provider: unknown, pages: unknown[], cache: unknown, scope = 'epoch-1', mode: 'incremental' | 'baseline' = 'incremental') {
  const r = await R.recognizeStaged(provider, pages, new AbortController().signal, { mode, cache, scope });
  assert.equal(r.complete, true, 'the synthetic run did not complete');
  return r.pages as { cached: boolean; result: { snapshot: string; pageIndex: number; blocks: { content: string }[] } }[];
}

describe('S9 recognition cache (Agent 2 staged.ts): a changed page is always read again', () => {
  test('control: an unchanged page is served from the cache in incremental mode, so the cache is in use', ready, async () => {
    const { provider, calls } = counting();
    const cache = R.createRecognitionCache();
    const p = [page([stroke(100, 200), stroke(300, 400)])];
    await run(provider, p, cache);
    const second = await run(provider, p, cache);
    assert.equal(calls.length, 1);
    assert.equal(second[0]!.cached, true);
  });

  const edits: [string, (s: { points: Pt[] }[]) => { points: Pt[] }[]][] = [
    ['one point moved across', (s) => [{ points: s[0]!.points.map((q, i) => (i === 2 ? { ...q, x: q.x + 1 } : q)) }, ...s.slice(1)]],
    ['one point moved down', (s) => [{ points: s[0]!.points.map((q, i) => (i === 2 ? { ...q, y: q.y + 1 } : q)) }, ...s.slice(1)]],
    ['one point pressed harder', (s) => [{ points: s[0]!.points.map((q, i) => (i === 2 ? { ...q, pressure: 0.9 } : q)) }, ...s.slice(1)]],
    ['one stroke added (a crossing-out line)', (s) => [...s, stroke(90, 205)]],
    ['one stroke removed (erased)', (s) => s.slice(0, 1)],
    ['the strokes in another order', (s) => [...s].reverse()],
  ];
  for (const [what, edit] of edits) {
    test(`invariant: ${what}: the page is recognized again, never served from the cache`, ready, async () => {
      const { provider, calls } = counting();
      const cache = R.createRecognitionCache();
      const before = [stroke(100, 200), stroke(300, 400)];
      await run(provider, [page(before)], cache);
      const after = await run(provider, [page(edit(before))], cache);
      assert.equal(calls.length, 2, 'the changed page was not recognized again');
      assert.equal(after[0]!.cached, false);
      const fresh = await run(counting().provider, [page(edit(before))], R.createRecognitionCache());
      assert.equal(after[0]!.result.blocks[0]!.content, fresh[0]!.result.blocks[0]!.content, 'the reading is not that of the changed page');
    });
  }

  test('invariant: a new processing scope (for example a new lock epoch) never reuses a reading from the old one', ready, async () => {
    const { provider, calls } = counting();
    const cache = R.createRecognitionCache();
    const p = [page([stroke(100, 200)])];
    await run(provider, p, cache, 'epoch-1');
    const second = await run(provider, p, cache, 'epoch-2');
    assert.equal(calls.length, 2);
    assert.equal(second[0]!.cached, false);
  });

  test('invariant: a baseline never reads the cache', ready, async () => {
    const { provider, calls } = counting();
    const cache = R.createRecognitionCache();
    const p = [page([stroke(100, 200)])];
    await run(provider, p, cache);
    const base = await run(provider, p, cache, 'epoch-1', 'baseline');
    assert.equal(calls.length, 2);
    assert.equal(base[0]!.cached, false);
  });

  test('invariant: a cached reading carries the current snapshot and page, never the old ones', ready, async () => {
    const { provider } = counting();
    const cache = R.createRecognitionCache();
    await run(provider, [page([stroke(100, 200)], 'snap-a6-1')], cache);
    const later = await run(provider, [page([stroke(100, 200)], 'snap-a6-2')], cache);
    assert.equal(later[0]!.cached, true);
    assert.equal(later[0]!.result.snapshot, 'snap-a6-2');
    assert.equal(later[0]!.result.pageIndex, 0);
  });

  test('invariant: the cache stays within its entry and character bounds (handwriting held in memory only, bounded)', ready, async () => {
    const cache = R.createRecognitionCache({ maxEntries: 3, maxChars: 100 });
    const block = (n: number) => ({ snapshot: 's', pageIndex: 0, blocks: [{ kind: 'text', content: 'x'.repeat(n), confidence: 0.9, bbox: { x: 0, y: 0, width: 1, height: 1 } }] });
    for (let i = 0; i < 10; i++) {
      cache.put(`fp-${i}`, 'epoch-1', 'nb', block(30));
      assert.ok(cache.size <= 3 && cache.chars <= 100, `size ${cache.size}, chars ${cache.chars}`);
    }
    cache.put('fp-big', 'epoch-1', 'nb', block(101));
    assert.equal(cache.get('fp-big', 'epoch-1'), null, 'an entry over the character bound was kept');
  });
});
