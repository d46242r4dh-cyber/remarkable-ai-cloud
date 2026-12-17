// E3e: native strokes are placed on the PDF page of the same notebook by evidence, never by an
// assumed convention: each candidate placement is scored by the share of native points that
// land inside the PDF's own ink outlines. The synthetic native file is written with one device
// convention; the test checks that it is recovered, that a wrong convention scores low, and
// that strokes are linked to the right segmentation lines.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { extractNotebook, type PageExtraction } from '../../src/extraction/pageExtraction.ts';
import { openPdf } from '../../src/extraction/pdfDocument.ts';
import { extractPageVectors, type PageVectors } from '../../src/extraction/vectorContent.ts';
import { parseRmV6 } from '../../src/extraction/nativeNotebook.ts';
import { kendallTau, lineOfUnits, matchNativeStrokes, placeNativeStrokes } from '../../src/extraction/nativeAlignment.ts';
import { PageBuilder, buildHandwritingPdf } from '../fixtures/syntheticHandwriting.ts';
import { SIZE } from '../fixtures/syntheticLayouts.ts';
import { nativeFromTruth, rmV6 } from '../fixtures/syntheticRmdoc.ts';

function setup() {
  const b = new PageBuilder();
  const r = b.region('text');
  ['lent zoo', 'tax 47 vow'].forEach((t, i) => b.text(t, 40, 80 + i * 70, SIZE, r, { line: b.newLine() }));
  const { pdf } = buildHandwritingPdf([{ builder: b }]);
  const pages: PageExtraction[] = [];
  extractNotebook(pdf, (p) => pages.push(p));
  const doc = openPdf(pdf);
  const vectors: PageVectors = extractPageVectors(doc, doc.pages[0]!);
  const truth = b.truth.strokes;
  // Through the real parser: synthetic pen samples, plus one eraser stroke at the end.
  const synth = nativeFromTruth(truth, vectors.width);
  const native = parseRmV6(rmV6([...synth, { points: synth[0]!.points, tool: 6 }])).strokes;
  return { page: pages[0]!, vectors, truth, native };
}

describe('native stroke placement on the PDF page', () => {
  const { page, vectors, truth, native } = setup();

  test('the device convention used to write the file is recovered by evidence; a wrong one scores low', () => {
    const results = placeNativeStrokes(page, vectors, native);
    const by = new Map(results.map((r) => [r.placement.method, r.hitRate]));
    assert.equal(results[0]!.placement.method, 'device-centred-x');
    assert.ok(by.get('device-centred-x')! > 0.95, `centred ${by.get('device-centred-x')}`);
    assert.ok(by.get('ink-bounds')! > 0.8, `ink bounds ${by.get('ink-bounds')}`);
    assert.ok(by.get('device-left-x')! < 0.2, `left ${by.get('device-left-x')}`);
  });

  test('ink strokes are linked to the segmentation line of their written line; erasers are not matched', () => {
    const best = placeNativeStrokes(page, vectors, native)[0]!;
    assert.equal(best.matches.length, truth.length);
    const lineOf = lineOfUnits(page);
    const seen = new Map<number, Set<number>>();
    let matched = 0;
    for (const m of best.matches) {
      if (m.unit === null) continue;
      matched++;
      const seg = lineOf.get(m.unit);
      assert.ok(seg !== undefined);
      const t = truth[m.stroke]!.line;
      (seen.get(t) ?? seen.set(t, new Set()).get(t)!).add(seg);
    }
    assert.ok(matched >= truth.length * 0.95, `${matched} of ${truth.length}`);
    assert.equal(seen.size, 2);
    const segs = [...seen.values()];
    assert.ok(segs.every((s) => s.size === 1), 'one segmentation line per written line');
    assert.notDeepEqual([...segs[0]!], [...segs[1]!]);
  });

  test('a placement that misses the ink matches nothing', () => {
    const off = matchNativeStrokes(page, vectors, native, { method: 'ink-bounds', scale: 1, dx: -5000, dy: -5000 });
    assert.equal(off.hitRate, 0);
    assert.ok(off.matches.every((m) => m.unit === null));
  });
});

test('kendallTau', () => {
  assert.equal(kendallTau([1, 2, 3, 4], [10, 20, 30, 40]), 1);
  assert.equal(kendallTau([1, 2, 3, 4], [4, 3, 2, 1]), -1);
  assert.equal(kendallTau([1, 1], [1, 2]), null);
});
