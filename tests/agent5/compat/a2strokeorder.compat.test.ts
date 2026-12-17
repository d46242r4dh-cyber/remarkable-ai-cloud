// Agent 5 (I9): what an online (stroke) recognizer receives on route H (owner decision D3: the
// Windows ink engine runs as the helper behind Agent 2's HelperTransport, model 'stroke-native').
//
// Why it matters now: Agent 1's E3c and E3c-R (docs/E3C-REAL-RECOGNITION.md at 8cc92cc) showed that
// the Windows ink recognizer is an online recognizer that depends on the pen's path and writing
// order, and that PDF exports carry neither. The owner put native pen strokes (E3e) first. Native
// strokes carry the true writing order, so route H must pass it to the helper unchanged.
//
// Synthetic strokes only. Each stroke has a unique point count, so the helper side can identify it.
// Runs against Agent 2's implementation named by A5_IMPL_A2 (a checkout or the combined tree);
// skipped otherwise.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Any } from './a2rig.ts';
import { loadImpl } from './a2rig.ts';
import { skipReason } from './harness.ts';

type P = { x: number; y: number };
const stroke = (x0: number, y0: number, x1: number, y1: number, n: number) =>
  ({ points: Array.from({ length: n }, (_, i): P => ({ x: x0 + (x1 - x0) * i / (n - 1), y: y0 + (y1 - y0) * i / (n - 1) })) });

/**
 * One handwritten-like line in WRITING order: three glyphs of two strokes each, left to right, then
 * a late stroke across the first glyph (like the cross of a t, written after the word).
 * Point counts 10..15 and 6 make every stroke identifiable.
 */
const WRITTEN = [
  stroke(200, 300, 230, 360, 10), stroke(230, 360, 260, 300, 11),
  stroke(300, 300, 300, 360, 12), stroke(300, 330, 340, 330, 13),
  stroke(380, 300, 410, 360, 14), stroke(410, 360, 440, 300, 15),
  stroke(205, 335, 255, 335, 6),
];

/** Runs Agent 2's ensemble with one 'stroke-native' helper and returns what the helper received. */
async function helperReceives(impl: Any, strokes: readonly { points: P[] }[]) {
  const requests: Any[] = [];
  const transport = {
    async exchange(line: string, signal: AbortSignal): Promise<string> {
      signal.throwIfAborted();
      const req = JSON.parse(line);
      assert.equal(impl.recognition.requestProblem(req), null, 'Agent 2 sent a request that fails its own protocol check');
      requests.push(req);
      return JSON.stringify({ v: 1, id: req.id, status: 'ok', candidates: [{ content: 'synthetic', kind: 'text', confidence: 0.5 }] });
    },
  };
  const rec = impl.recognition.createEnsembleRecognizer({
    recognizers: [impl.recognition.createHelperRegionRecognizer({ transport, model: impl.recognition.MODEL_DESCRIPTORS['stroke-native'], mock: true })],
  });
  const page = { snapshot: 'snap-a5-order', notebook: 'nb-a5-order', pageIndex: 0, width: 1404, height: 1872, strokes };
  await rec.recognize(page, new AbortController().signal);
  const stroked = requests.filter((r) => r.input.kind === 'strokes');
  assert.equal(stroked.length, 1, 'the synthetic line is one region and one helper request');
  const received: number[][][] = stroked[0].input.strokes;
  const order = received.map((s) => strokes.findIndex((w) => w.points.length === s.length));
  return { received, order };
}

async function implOrSkip(t: Any): Promise<Any | null> {
  const impl = await loadImpl();
  if (impl === null) t.skip(skipReason('A2', 'missing-interface', 'Agent 2 recognition modules not available'));
  return impl;
}

describe('A2 compat (I9): stroke order and direction on route H (D3, E3e)', () => {
  test('[I9-R1 control] the helper receives every stroke of the region, each with its points in pen order', async (t) => {
    const impl = await implOrSkip(t);
    if (impl === null) return;
    const { received, order } = await helperReceives(impl, WRITTEN);
    assert.deepEqual([...order].sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 6], 'every stroke, once');
    for (let k = 0; k < received.length; k++) {
      const src = WRITTEN[order[k]!]!.points;
      const got = received[k]!;
      const dx = (a: readonly number[], b: readonly number[]) => Math.sign(b[0]! - a[0]!);
      const dy = (a: readonly number[], b: readonly number[]) => Math.sign(b[1]! - a[1]!);
      assert.equal(dx(got[0]!, got.at(-1)!), Math.sign(src.at(-1)!.x - src[0]!.x), `stroke ${order[k]}: x direction kept`);
      assert.equal(dy(got[0]!, got.at(-1)!), Math.sign(src.at(-1)!.y - src[0]!.y), `stroke ${order[k]}: y direction kept`);
    }
  });

  // I9-R1 (#6), formerly a failing todo: before A2 6aacb39, regions.ts ordered a line's strokes by left edge, so the
  // helper got [0,6,1,2,3,4,5]. Fixed at A2 6aacb39 (A8's PASS on #6, 7757926434). A plain test from §12.21.
  test('[I9-R1] the helper receives the strokes of a region in the order they were written', async (t) => {
    const impl = await implOrSkip(t);
    if (impl === null) return;
    const { order } = await helperReceives(impl, WRITTEN);
    assert.deepEqual(order, [0, 1, 2, 3, 4, 5, 6]);
  });

  // R9.5 D as restated on #6 (A8 7757926434, A9 7757942702): the helper receives the producer's order unchanged.
  // A2 has only the page's order, so a newest-first page reaches the helper newest first (that residual is for
  // A1, A8 and the owner: D3 or E3e evidence). Each stroke still has a unique point count, so order[k] is its page index.
  test('[I9-R1, any page order] the helper receives a region\'s strokes in the page\'s order, whatever that order is', async (t) => {
    const impl = await implOrSkip(t);
    if (impl === null) return;
    const PERMUTATIONS: Record<string, number[]> = {
      'newest first (reversed)': [6, 5, 4, 3, 2, 1, 0],
      'late stroke first': [6, 0, 1, 2, 3, 4, 5],
      'right glyph, left glyph, middle glyph, late stroke': [4, 5, 0, 1, 2, 3, 6],
    };
    for (const [name, perm] of Object.entries(PERMUTATIONS)) {
      const { order } = await helperReceives(impl, perm.map((i) => WRITTEN[i]!));
      assert.deepEqual(order, [0, 1, 2, 3, 4, 5, 6], `${name}: the helper did not receive the page's order`);
    }
  });
});
