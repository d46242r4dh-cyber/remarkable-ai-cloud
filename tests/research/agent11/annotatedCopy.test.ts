// Agent 11 F11.2 PART F — annotated page copies (synthetic layout only; no notebook is modified or uploaded).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { layoutAnnotatedCopy, annotatedToSvg, wrap, ANNOTATION_LIMITS, GENERATED_STYLE, type AnnotatedCopy, type Box, type SyntheticPage } from '../../../prototypes/agent11/annotatedCopy.ts';
import { PrototypeError } from '../../../prototypes/agent11/common.ts';
import { SPARSE_PAGE, CROWDED_PAGE, FULL_PAGE, SHORT_ANSWER, LONG_EXPLANATION, PAPER_PRO, A4, ANNOTATED_EXAMPLES } from '../../fixtures/agent11/annotatedPages.ts';

const code = (fn: () => unknown): string => { try { fn(); } catch (e) { if (e instanceof PrototypeError) return e.code; throw e; } return 'NO_ERROR'; };
const overlaps = (a: Box, b: Box, pad = 0): boolean => a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;

function invariants(page: SyntheticPage, a: AnnotatedCopy): void {
  assert.equal(a.originalModified, false);
  assert.equal(a.form, 'annotated-v1');
  for (const p of a.placements) {
    const b = p.box;
    assert.ok(b.x >= ANNOTATION_LIMITS.margin - 0.01 && b.x + b.w <= page.width - ANNOTATION_LIMITS.margin + 0.01, 'inside horizontal margins');
    assert.ok(b.y >= ANNOTATION_LIMITS.margin && b.y + b.h <= page.height - ANNOTATION_LIMITS.margin, 'inside vertical margins');
    if (p.page === 0) for (const ink of [...page.ink, page.question]) assert.equal(overlaps(b, ink, ANNOTATION_LIMITS.inkPadding - 0.01), false, 'generated content never covers handwriting');
    for (const o of a.placements) if (o !== p && o.page === p.page) assert.equal(overlaps(b, o.box), false, 'placements do not overlap');
  }
  // Reading order: items and parts appear in order across pages.
  const seq = a.placements.map((p) => p.item * 100 + p.part);
  assert.deepEqual(seq, [...seq].sort((x, y) => x - y));
  for (let i = 1; i < a.placements.length; i++) assert.ok(a.placements[i]!.page >= a.placements[i - 1]!.page);
  // Distinct style: every generated primitive is gray, dashed frames carry the "Generated" tag.
  for (const o of a.overlay) {
    const tags = o.filter((p) => p.t === 'text' && p.text.startsWith(GENERATED_STYLE.tag)).length;
    const frames = o.filter((p) => p.t === 'rect').length;
    assert.ok(tags >= frames - (a.markerPlaced ? 1 : 0));
    assert.ok(o.some((p) => p.t === 'text' && p.text.startsWith('Annotated copy, original unchanged')), 'provenance footer on every page');
    for (const p of o) if (p.t === 'rect') assert.equal(p.dash, true);
  }
}

describe('Annotated copies (PART F)', () => {
  test('short answer on a sparse page goes below the question, with a leader line and no continuation', () => {
    const a = layoutAnnotatedCopy(SPARSE_PAGE, SHORT_ANSWER, 'act-syn-1');
    invariants(SPARSE_PAGE, a);
    assert.equal(a.continuationPages, 0);
    assert.ok(a.placements.every((p) => p.page === 0 && p.box.y >= SPARSE_PAGE.question.y + SPARSE_PAGE.question.h));
    assert.ok(a.overlay[0]!.some((p) => p.t === 'line' && p.dash && p.x1 === SPARSE_PAGE.question.x + SPARSE_PAGE.question.w));
    assert.deepEqual(layoutAnnotatedCopy(SPARSE_PAGE, SHORT_ANSWER, 'act-syn-1'), a, 'deterministic');
  });

  test('a crowded page uses the free right column, then overflows to continuation pages with a marker', () => {
    const a = layoutAnnotatedCopy(CROWDED_PAGE, LONG_EXPLANATION, 'act-syn-2');
    invariants(CROWDED_PAGE, a);
    const first = a.placements[0]!;
    assert.equal(first.page, 0); assert.ok(first.box.x > 286, 'right of the handwriting column');
    assert.ok(a.continuationPages >= 1 && a.markerPlaced);
    const parts = a.placements.filter((p) => p.item === 0);
    assert.ok(parts.length >= 2, 'long explanation split by whole lines');
    const words = (s: string): string[] => s.split(/\s+/).filter((w) => w !== '');
    assert.deepEqual(parts.flatMap((p) => p.lines).flatMap(words), words((LONG_EXPLANATION[0] as { text: string }).text), 'no text lost or duplicated');
    for (const p of a.placements.filter((x) => x.item > 0)) assert.equal(a.placements.filter((x) => x.item === p.item).length, 1, 'equations, graphs and diagrams are atomic');
  });

  test('a full page sends everything to continuation pages and reports that no marker fits', () => {
    const a = layoutAnnotatedCopy(FULL_PAGE, SHORT_ANSWER, 'act-syn-3');
    invariants(FULL_PAGE, a);
    assert.ok(a.placements.every((p) => p.page >= 1));
    assert.equal(a.markerPlaced, false);
  });

  test('other page dimensions work; limits and bad input are refused', () => {
    for (const size of [PAPER_PRO, A4]) {
      const page = { ...CROWDED_PAGE, ...size };
      invariants(page, layoutAnnotatedCopy(page, LONG_EXPLANATION, 'act-syn-4'));
    }
    assert.equal(code(() => layoutAnnotatedCopy({ ...SPARSE_PAGE, width: 5000 }, SHORT_ANSWER, 'act-syn-5')), 'INVALID_INPUT');
    assert.equal(code(() => layoutAnnotatedCopy({ ...SPARSE_PAGE, question: { x: 400, y: 10, w: 200, h: 10 } }, SHORT_ANSWER, 'act-syn-5')), 'INVALID_INPUT');
    assert.equal(code(() => layoutAnnotatedCopy({ ...SPARSE_PAGE, notebook: 'C:\\x' }, SHORT_ANSWER, 'act-syn-5')), 'INVALID_INPUT');
    assert.equal(code(() => layoutAnnotatedCopy(SPARSE_PAGE, [], 'act-syn-5')), 'INVALID_INPUT');
    assert.equal(code(() => layoutAnnotatedCopy(SPARSE_PAGE, [{ kind: 'text', text: 'x'.repeat(6_001) }], 'act-syn-5')), 'LIMIT_EXCEEDED');
    assert.equal(code(() => layoutAnnotatedCopy(SPARSE_PAGE, [{ kind: 'equation', text: 'x'.repeat(90) }], 'act-syn-5')), 'INVALID_INPUT');
    const many = Array.from({ length: 40 }, () => ({ kind: 'graph' as const, title: 'synthetic' }));
    assert.equal(code(() => layoutAnnotatedCopy(FULL_PAGE, many, 'act-syn-5')), 'TOO_LONG');
  });

  test('wrapping keeps every character and respects the width', () => {
    const lines = wrap('alpha beta ' + 'y'.repeat(120) + ' gamma', 100);
    const max = Math.floor(100 / (ANNOTATION_LIMITS.textSize * 0.52));
    assert.ok(lines.every((l) => l.length <= max));
    assert.equal(lines.join('').replace(/\s/g, ''), ('alphabeta' + 'y'.repeat(120) + 'gamma'));
  });

  test('committed SVG examples match regenerated output and escape text', () => {
    const dir = fileURLToPath(new URL('../../../docs/agent11/examples/annotated/', import.meta.url));
    for (const ex of ANNOTATED_EXAMPLES) {
      const a = layoutAnnotatedCopy(ex.page, ex.items, 'act-syn-1');
      for (let p = 0; p <= a.continuationPages; p++) assert.equal(readFileSync(`${dir}${ex.name}-p${p}.svg`, 'utf8'), annotatedToSvg(ex.page, a, p), `${ex.name}-p${p}`);
    }
    const svg = annotatedToSvg(SPARSE_PAGE, layoutAnnotatedCopy(SPARSE_PAGE, [{ kind: 'text', text: '<script>x</script> & y' }], 'act-syn-6'), 0);
    assert.ok(!svg.includes('<script>') && svg.includes('&lt;script&gt;'));
  });
});
