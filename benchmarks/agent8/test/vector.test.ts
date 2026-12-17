import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VECTOR_FIXTURES, fixturePdf, validateFixture, type VectorCategory } from '../vector/fixtures.ts';
import { oracle, scoreReconstruction, type Reconstruction } from '../vector/metrics.ts';
import { outlineOf } from '../vector/outline.ts';
import { inspectPdf } from '../export/pdfInspect.ts';
import { matchesE2Structure } from '../export/route.ts';

const CATS: VectorCategory[] = ['filled-outlines', 'centreline', 'thickness', 'connected-components', 'overlapping-strokes', 'disconnected-letters', 'crossed-out', 'written-over', 'rotated-region', 'dense-maths', 'curved-and-straight', 'multi-page', 'orphan-page'];

test('fixtures: all 13 categories, valid geometry, deterministic PDFs', () => {
  for (const c of CATS) assert.ok(VECTOR_FIXTURES.some((f) => f.category === c), c);
  for (const f of VECTOR_FIXTURES) {
    assert.deepEqual(validateFixture(f), [], f.id);
    assert.deepEqual(fixturePdf(f), fixturePdf(f), `${f.id} deterministic`);
  }
  assert.equal(VECTOR_FIXTURES.find((f) => f.id === 'vec-04')!.expect.components[0], 1, 'connected letters form one component');
  assert.equal(VECTOR_FIXTURES.find((f) => f.id === 'vec-06')!.expect.components[0], 6, 'disconnected letters stay separate');
});

test('PDFs have the E2 structure (except the curve fixture) and the orphan fixture has exactly one orphan', () => {
  for (const f of VECTOR_FIXTURES) {
    const o = inspectPdf(fixturePdf(f));
    assert.equal(o.pageCount, f.expect.pageCount, f.id);
    assert.equal(o.orphanPageObjects, f.orphanPage ? 1 : 0, f.id);
    const curves = f.pages.some((p) => p.curves);
    for (const p of o.pages) {
      assert.equal(p.shape.curves > 0, curves, f.id);
      assert.equal(matchesE2Structure(p), !curves, f.id);
    }
    const fills = f.pages.reduce((n, p) => n + Math.ceil(p.strokes.length / (p.strokesPerFill ?? 1)), 0);
    assert.equal(o.pages.reduce((n, p) => n + p.shape.evenOddFills, 0), fills, `${f.id}: one filled shape per group of strokes`);
  }
});

test('outline: one closed ring around the centre-line, about pen width wide', () => {
  const r = outlineOf([[0, 0], [10, 0]], 2);
  const ys = r.map((p) => p[1]);
  assert.ok(Math.abs(Math.max(...ys) - 1) < 1e-9 && Math.abs(Math.min(...ys) + 1) < 1e-9);
  assert.equal(outlineOf([[5, 5]], 2).length, 24, 'a dot is a small polygon');
});

test('scorer: the oracle scores perfectly, and so does the oracle with every stroke reversed (direction is not scored)', () => {
  for (const f of VECTOR_FIXTURES) {
    for (const rec of [oracle(f), { ...oracle(f), pages: oracle(f).pages.map((p) => ({ ...p, units: p.units.map((u) => ({ ...u, centre: [...u.centre!].reverse() })) })) }]) {
      const s = scoreReconstruction(f, rec);
      assert.deepEqual(s.violations, [], f.id);
      for (const p of s.pages) { assert.equal(p.recall, 1, f.id); assert.equal(p.precision, 1, f.id); assert.equal(p.widthRelErrMedian, 0, f.id); }
    }
  }
});

test('scorer catches: claimed pen data, wrong page count, displaced or missing strokes, wrong widths, unreported flags', () => {
  const f = VECTOR_FIXTURES.find((x) => x.id === 'vec-07')!;
  const o = oracle(f);
  assert.match(scoreReconstruction(f, { ...o, provenance: { ...o.provenance, timing: 'reconstructed' } }).violations.join(), /claims original timing/);
  assert.match(scoreReconstruction(f, { ...o, provenance: { ...o.provenance, penOrder: 'drawing-order' } }).violations.join(), /penOrder/);
  assert.match(scoreReconstruction(f, { ...o, pages: [] }).violations.join(), /page count/);
  const shifted: Reconstruction = { ...o, pages: o.pages.map((p) => ({ ...p, units: p.units.map((u) => ({ ...u, centre: u.centre!.map(([x, y]) => [x + 2, y + 2] as const) })) })) };
  assert.ok(scoreReconstruction(f, shifted).pages[0]!.recall < 0.5);
  const half: Reconstruction = { ...o, pages: o.pages.map((p) => ({ ...p, units: p.units.slice(0, 2) })) };
  assert.ok(scoreReconstruction(f, half).pages[0]!.recall < 0.9);
  const fat: Reconstruction = { ...o, pages: o.pages.map((p) => ({ ...p, units: p.units.map((u) => ({ ...u, width: u.width! * 2 })) })) };
  assert.equal(scoreReconstruction(f, fat).pages[0]!.widthRelErrMedian, 1);
  assert.deepEqual(scoreReconstruction(f, { ...o, flags: [] }).missingFlags, ['strike']);
  const nr: Reconstruction = { ...o, pages: o.pages.map((p) => ({ ...p, units: p.units.map((u) => ({ ...u, status: 'not-reconstructed' as const })) })) };
  assert.equal(scoreReconstruction(f, nr).pages[0]!.recall, 0, 'not-reconstructed units never count as recovered geometry');
});
