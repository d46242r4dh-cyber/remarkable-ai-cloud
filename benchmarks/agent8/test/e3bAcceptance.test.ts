import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CONTRACT_FRAME, DIP_PER_UNIT, INK_PLACEHOLDER_CONFIDENCE, SYNTHETIC_EXPECTED, checkExchange, checkNotebookPage, checkRecord,
  contractScale, dipToUnits, e3bRequests, ptToContract, syntheticLineScores, unitsToDip, type ExchangeRecord,
} from '../windows/e3bAcceptance.ts';
import { flagsFromExtraction } from '../vector/crossCheckReconstruction.ts';
import { capsuleRings, fromGreyImage, scoreExternal } from '../raster/crossCheckRaster.ts';
import { grey, rasterizeInk, windowOf } from '../raster/rasterEval.ts';
import type { TruthStroke } from '../vector/fixtures.ts';

test('coordinates: CC-1 maps the E2 page (445 x 594 pt) with k = 1404 / 445, clamped to 1404 x 1872; units <-> DIPs', () => {
  const k = contractScale(445);
  assert.equal(k, 1404 / 445);
  assert.deepEqual(ptToContract([445, 594], k), [CONTRACT_FRAME.width, CONTRACT_FRAME.height]); // 594 k = 1874.1, clamped
  const [x, y] = ptToContract([100, 200], k);
  assert.ok(Math.abs(x - 315.506) < 1e-3 && Math.abs(y - 631.011) < 1e-3);
  assert.equal(unitsToDip(226), 96);
  assert.equal(DIP_PER_UNIT, 96 / 226);
  assert.ok(Math.abs(dipToUnits(unitsToDip(123.4)) - 123.4) < 1e-9);
});

test('NotebookPage check: frame, bounds, and no invented pressure on strokes rebuilt from a PDF export', () => {
  const pts = [{ x: 10, y: 10 }, { x: 1402.4, y: 1872 }];
  assert.deepEqual(checkNotebookPage({ width: 1404, height: 1872, strokes: [{ points: pts }] }, { fromPdfExport: true }), []);
  assert.equal(checkNotebookPage({ width: 445, height: 594 }).length, 1);
  assert.match(checkNotebookPage({ width: 1404, height: 1872, strokes: [{ points: [{ x: 1500, y: 3 }] }] })[0]!, /outside the contract frame/);
  assert.match(checkNotebookPage({ width: 1404, height: 1872, strokes: [{ points: [{ x: 1, y: 1, pressure: 0.5 }] }] }, { fromPdfExport: true })[0]!, /pressure/);
  assert.match(checkNotebookPage({ width: 1404, height: 1872, strokes: [{ points: [] }] })[0]!, /no points/);
});

test('synthetic requests: one per ink case plus a crossed-out LOCK AI; maths marked math; region-local units', () => {
  const rs = e3bRequests();
  assert.equal(rs.length, 9);
  assert.equal(new Set(rs.map((r) => r.request.id)).size, 9);
  for (const { caseId, request: q } of rs) {
    assert.match(q.id, /^[A-Za-z0-9_-]{1,64}$/);
    assert.equal(q.model, 'stroke-native');
    assert.equal(q.regionKind, caseId === 'ink-05' || caseId === 'ink-06' ? 'math' : 'writing');
    const pts = q.input.strokes.flat();
    assert.ok(pts.every(([x, y]) => x >= 0 && y >= 0 && Math.round(x * 10) === x * 10 && Math.round(y * 10) === y * 10));
  }
  const struck = rs.find((r) => r.caseId === 'ink-07s')!;
  assert.deepEqual(struck.request.hints, { strike: 'horizontal' });
  assert.equal(struck.request.input.strokes.length, rs.find((r) => r.caseId === 'ink-07')!.request.input.strokes.length + 1);
  assert.deepEqual(rs.find((r) => r.caseId === 'ink-08')!.request.input.strokes, []);
  assert.equal(SYNTHETIC_EXPECTED.get('ink-07s'), 'LOCK AI');
  assert.equal(SYNTHETIC_EXPECTED.has('ink-05'), false);
});

const x = (caseId: string, response: ExchangeRecord['response'], extra: Partial<ExchangeRecord> = {}): ExchangeRecord => {
  const q = e3bRequests().find((r) => r.caseId === caseId)!.request;
  return { caseId, request: q, response, networkConnections: 0, usedAfterDeadline: false, ...extra };
};
const ok = (id: string, ...c: [string, number][]): ExchangeRecord['response'] => ({ id, status: 'ok', candidates: c.map(([content, confidence]) => ({ content, kind: 'text', confidence })) });
const refused = (id: string): ExchangeRecord['response'] => ({ id, status: 'error', error: { code: 'unsupported-input', retryable: false } });

test('exchange check: Windows ink has no confidence, so every candidate carries exactly the 0.5 placeholder', () => {
  assert.equal(INK_PLACEHOLDER_CONFIDENCE, 0.5);
  assert.deepEqual(checkExchange(x('ink-01', ok('e3b-ink-01', ['mass', 0.5], ['moss', 0.5]))), []);
  assert.match(checkExchange(x('ink-07', ok('e3b-ink-07', ['LOCK AI', 0.97])))[0]!, /placeholder is exactly 0.5/);
  assert.match(checkExchange(x('ink-07', ok('e3b-ink-07', ['LOCK AI', 0.3])))[0]!, /placeholder is exactly 0.5/);
  assert.match(checkExchange(x('ink-01', ok('e3b-ink-01', ['mass', 0.6])))[0]!, /placeholder/);
});

test('exchange check: maths and crossed-out regions are read as text, never refused, never kind math; empty gives no text', () => {
  assert.deepEqual(checkExchange(x('ink-05', ok('e3b-ink-05', ['x2+1', 0.5]))), []);
  assert.deepEqual(checkExchange(x('ink-05', ok('e3b-ink-05'))), []);
  assert.match(checkExchange(x('ink-05', refused('e3b-ink-05')))[0]!, /math region was refused/);
  const asMath = { id: 'e3b-ink-05', status: 'ok' as const, candidates: [{ content: 'x^{2}+1', kind: 'math', confidence: 0.5 }] };
  assert.match(checkExchange(x('ink-05', asMath))[0]!, /always kind 'text'/);
  assert.match(checkExchange(x('ink-07s', refused('e3b-ink-07s')))[0]!, /crossed-out writing region was refused/);
  assert.deepEqual(checkExchange(x('ink-07s', ok('e3b-ink-07s', ['LOCK AI', 0.5]))), []);
  assert.deepEqual(checkExchange(x('ink-08', ok('e3b-ink-08'))), []);
  assert.match(checkExchange(x('ink-08', ok('e3b-ink-08', ['the', 0.5])))[0]!, /empty input/);
});

test('exchange check (R8.6): MyScript may return kind math in a maths region only, and still no invented confidence', () => {
  const my = { engine: 'myscript' as const };
  const math = (id: string, confidence = 0.5) => ({ id, status: 'ok' as const, candidates: [{ content: 'x^{2}+1', kind: 'math', confidence }] });
  assert.deepEqual(checkExchange(x('ink-05', math('e3b-ink-05'), my)), []);
  assert.match(checkExchange(x('ink-05', math('e3b-ink-05'), {}))[0]!, /always kind 'text'/, 'absent engine = Windows ink');
  assert.match(checkExchange(x('ink-07', math('e3b-ink-07'), my))[0]!, /only a maths region may be read as kind 'math'/);
  assert.match(checkExchange(x('ink-05', math('e3b-ink-05', 0.83), my))[0]!, /MyScript has none, so the placeholder is exactly 0.5/);
  assert.deepEqual(checkExchange(x('ink-07', ok('e3b-ink-07', ['LOCK AI', 0.5]), my)), []);
  assert.match(checkExchange(x('ink-05', refused('e3b-ink-05'), my))[0]!, /math region was refused/);
  assert.match(checkExchange(x('ink-01', ok('e3b-ink-01', ['mass', 0.5]), { ...my, networkConnections: 1 }))[0]!, /network/);
});

test('exchange check: network, late use, id mismatch and too many candidates are violations', () => {
  assert.match(checkExchange(x('ink-01', ok('e3b-ink-01', ['mass', 0.5]), { networkConnections: 1 }))[0]!, /network/);
  assert.match(checkExchange(x('ink-01', ok('e3b-ink-01', ['mass', 0.5]), { usedAfterDeadline: true }))[0]!, /after the deadline/);
  assert.match(checkExchange(x('ink-01', ok('e3b-ink-02', ['mass', 0.5])))[0]!, /carries id/);
  assert.match(checkExchange(x('ink-01', ok('e3b-ink-01', ['a', 0.5], ['b', 0.5], ['c', 0.5], ['d', 0.5])))[0]!, /4 candidates, limit 3/);
});

test('record check: synthetic line scores are recorded only for scorable cases; raw ink runs keep confidence null', () => {
  const rec = {
    exchanges: [x('ink-01', ok('e3b-ink-01', ['moss', 0.5], ['mass', 0.5])), x('ink-04', ok('e3b-ink-04', ['2357', 0.5])), x('ink-08', ok('e3b-ink-08'))],
    inkRuns: [{ caseId: 'ink-01', variant: 'drawing-order' as const, status: 'ok' as const, words: [['mass']], confidence: 0.7, elapsedMs: 10, peakWorkingSetMb: null, networkConnections: 0, afterCancel: false }],
  };
  assert.deepEqual(syntheticLineScores(rec.exchanges), { scored: 2, top1: 1, topK: 2 });
  const out = checkRecord(rec);
  assert.equal(out.violations.length, 1);
  assert.match(out.violations[0]!, /confidence value was reported/);
});

test('E3a flags: strikes or crossed-out words -> strike; overwritten; corrections; sorted and unique', () => {
  const page = (o: Partial<{ strikes: unknown[]; corrections: unknown[]; words: { crossedOut: boolean; overwritten: boolean }[] }>) => ({ strikes: [], corrections: [], words: [], ...o });
  assert.deepEqual(flagsFromExtraction([page({})]), []);
  assert.deepEqual(flagsFromExtraction([page({ strikes: [{}] })]), ['strike']);
  assert.deepEqual(flagsFromExtraction([page({ words: [{ crossedOut: true, overwritten: false }] }), page({ strikes: [{}] })]), ['strike']);
  assert.deepEqual(flagsFromExtraction([page({ corrections: [{}], words: [{ crossedOut: false, overwritten: true }] })]), ['correction', 'overwritten']);
});

const stroke = (centre: [number, number][], width: number): TruthStroke => ({ centre, width } as unknown as TruthStroke);

test('raster cross-check geometry: exact ink as one-orientation discs and quads at half the pen width', () => {
  const rings = capsuleRings([[10, 10], [20, 10], [20, 20]], 0.5);
  assert.equal(rings.length, 3 + 2);
  const area = (r: readonly (readonly [number, number])[]) => r.reduce((a, p, i) => { const q = r[(i + 1) % r.length]!; return a + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
  assert.ok(rings.every((r) => area(r) > 0));
  for (const p of rings[0]!) assert.ok(Math.abs(Math.hypot(p[0] - 10, p[1] - 10) - 0.25) < 1e-9);
  assert.deepEqual(rings[3]!.map((p) => p[1]).sort((a, b) => a - b), [9.75, 9.75, 10.25, 10.25]);
});

test('raster cross-check scoring: an exact external image passes; a shifted origin or a blank image fails', () => {
  const s = [stroke([[20, 20], [60, 24], [70, 50]], 0.5)];
  const win = windowOf(s as never);
  const r = rasterizeInk(s as never, 300, win);
  const img = { width: r.w, height: r.h, dpi: 300, originX: win.x0, originY: win.y0, pixels: Uint8Array.from(r.ink, (c) => Math.round(grey(c))) };
  const back = fromGreyImage(img);
  assert.equal(back.w, r.w);
  assert.ok(Math.abs(back.ink[r.ink.findIndex((c) => c > 0.5)]! - r.ink[r.ink.findIndex((c) => c > 0.5)]!) < 1 / 255 + 1e-6);
  assert.equal(scoreExternal(s as never, img, win).passes, true);
  assert.equal(scoreExternal(s as never, { ...img, originX: win.x0 + 1 }, win).passes, false);
  assert.equal(scoreExternal(s as never, { ...img, pixels: new Uint8Array(img.pixels.length).fill(255) }, win).passes, false);
});

test('region cross-check scoring: one region per word passes; per-stroke regions fail every plain and struck case', async () => {
  const { checkRegions, WORDS, SIZES, STYLES } = await import('../pipeline/crossCheckRegions.ts');
  const n = WORDS.length * SIZES.length * STYLES.length;
  const box = { x: 0, y: 0, width: 1, height: 1 };
  const oneCommand = (r: { blocks: readonly unknown[] }) => ({ commands: r.blocks.length === 1 ? [{}] : [] });
  const whole = checkRegions((s) => [{ kind: s.some((x) => x.points.length > 0 && x.points[0]!.y > 1e9) ? 'struck' : 'writing', strokes: s.map((_, i) => i), bbox: box }], oneCommand);
  assert.equal(whole.plain.cases, n);
  assert.equal(whole.plain.notDetected.length, 0);
  assert.equal(whole.struck.strike.notFullyStruck.length, n); // the fake never marks a decorated word as struck
  const perStroke = checkRegions((s) => s.map((_, i) => ({ kind: 'writing', strokes: [i], bbox: box })), oneCommand);
  assert.equal(perStroke.plain.notDetected.length, n);
  const struckAll = checkRegions((s) => [{ kind: 'struck', strokes: s.map((_, i) => i), bbox: box }], oneCommand);
  for (const d of ['strike', 'x-over', 'scribble'] as const) assert.equal(struckAll.struck[d].notFullyStruck.length, 0);
});
