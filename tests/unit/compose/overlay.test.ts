// P1e section G: overlay primitives for Agent 11's annotated-copy layout (synthetic; not wired to delivery).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { GENERATED_STYLE, measureText, overlayProblems, renderOverlayPdf } from '../../../src/output/compose/index.ts';
import type { OverlayPage } from '../../../src/output/compose/index.ts';
import { inspectPdf } from '../../fixtures/compose/pdfInspect.ts';

const RM2 = { width: 447.3, height: 596.4 }, PAPER_PRO = { width: 509.3, height: 679.0 }, A4 = { width: 595.3, height: 841.9 };
const page = (size: { width: number; height: number }, extra: OverlayPage['items'] = []): OverlayPage => ({
  ...size,
  footer: 'Annotated copy, original unchanged. Source p.1; request ann-synthetic',
  items: [
    { kind: 'rect', x: 40, y: 60, w: 200, h: 40, style: 'handwriting' },
    { kind: 'line', x1: 140, y1: 100, x2: 140, y2: 130, style: 'generated' },
    { kind: 'rect', x: 40, y: 130, w: 300, h: 60, style: 'generated' },
    { kind: 'text', x: 46, y: 136, text: 'Generated', size: 7, style: 'generated' },
    { kind: 'text', x: 46, y: 150, text: 'Divide both sides by 2.', size: 11, style: 'generated' },
    ...extra,
  ],
});

describe('overlay primitives (top-left origin, generated style token)', () => {
  test('rM2, Paper Pro and A4 pages: one PDF, per-page sizes, grayscale, deterministic', () => {
    const pdf = renderOverlayPdf([page(RM2), page(PAPER_PRO), page(A4)], 'Annotated copy (synthetic)');
    assert.deepEqual(pdf, renderOverlayPdf([page(RM2), page(PAPER_PRO), page(A4)], 'Annotated copy (synthetic)'));
    const pages = inspectPdf(pdf);
    assert.deepEqual(pages.map((p) => [p.width, p.height]), [[447.3, 596.4], [509.3, 679], [595.3, 841.9]]);
    for (const p of pages) {
      assert.deepEqual(p.colourOps, []);
      assert.ok(p.grays.has(GENERATED_STYLE.gray));
      assert.ok(p.ink!.minX >= 0 && p.ink!.maxX <= p.width && p.ink!.minY >= 0 && p.ink!.maxY <= p.height);
    }
    const s = Buffer.from(pdf).toString('latin1');
    assert.match(s, /\[3 2\] 0 d/, 'generated frames are dashed');
    assert.doesNotMatch(s, /\/(JavaScript|JS|URI|Launch|AA|OpenAction|EmbeddedFile|XObject)\b/, 'no actions, links or embedded objects');
  });

  test('top-left origin: a box at y = 60 is drawn near the top of the page', () => {
    const pdf = renderOverlayPdf([{ ...RM2, footer: 'f', items: [{ kind: 'rect', x: 40, y: 60, w: 100, h: 20, style: 'generated' }] }], 't');
    const ink = inspectPdf(pdf)[0]!.ink!;
    assert.ok(ink.maxY > 596.4 - 61 && ink.maxY < 596.4 - 59, String(ink.maxY));
  });

  test('geometry outside the page is refused, never clipped', () => {
    for (const bad of [
      { kind: 'rect', x: 400, y: 60, w: 100, h: 20, style: 'generated' },
      { kind: 'line', x1: 10, y1: 10, x2: 10, y2: 900, style: 'generated' },
      { kind: 'text', x: 300, y: 60, text: 'This line of generated text is far too long to fit', size: 11, style: 'generated' },
      { kind: 'text', x: 40, y: 60, text: 'two\nlines', size: 11, style: 'generated' },
      { kind: 'rect', x: Number.NaN, y: 60, w: 10, h: 10, style: 'generated' },
    ] as const) {
      assert.ok(overlayProblems(page(RM2, [bad])).length > 0, JSON.stringify(bad));
      assert.throws(() => renderOverlayPdf([page(RM2, [bad])], 't'), RangeError);
    }
    assert.throws(() => renderOverlayPdf([{ width: 100, height: 100, footer: '', items: [] }], 't'), RangeError, 'page size range');
    assert.ok(overlayProblems({ ...RM2, items: [], footer: 'x'.repeat(150) }).includes('footer is wider than the page'));
  });

  test('measureText uses the renderer metrics (not an estimate)', () => {
    assert.equal(measureText('iiii', 10), 4 * 2.22);
    assert.ok(measureText('WWWW', 10) > measureText('iiii', 10) * 4);
  });
});
