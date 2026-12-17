// E3c-R: the planner gives the engine each job's strokes in estimated WRITING order.
// The reMarkable PDF export lists strokes newest first (on the real E2 page, Kendall tau of
// drawing order against reading order was -0.90), and an online recognizer reads stroke
// order: correcting it raised whole-line character accuracy on that page from 7.4% to 37.0%.
// The estimate uses page geometry only, never recognized or expected text.
// Synthetic pages, drawn in writing order, must be unchanged.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { extractNotebook, type PageExtraction } from '../../src/extraction/pageExtraction.ts';
import { WRITING_ORDER_MIN_TAU, estimateWritingOrder, jobStrokes, planRecognition, type RecognitionPlan } from '../../src/recognition/inkRecognition.ts';
import { PageBuilder, buildHandwritingPdf } from '../fixtures/syntheticHandwriting.ts';
import { SIZE } from '../fixtures/syntheticLayouts.ts';

const TEXTS = ['lent zoo', 'tax 47 vow'];
type DrawOrder = 'writing' | 'newest-first' | { seed: number };

/** The same handwriting each time; only the order in which the PDF draws its strokes changes. */
function written(order: DrawOrder = 'writing', texts: readonly string[] = TEXTS): PageExtraction {
  const b = new PageBuilder();
  const r = b.region('text');
  texts.forEach((t, i) => b.text(t, 40, 80 + i * 70, SIZE, r, { line: b.newLine() }));
  const strokes = b.truth.strokes;
  if (order === 'newest-first') strokes.reverse();
  else if (order !== 'writing') {
    let s = order.seed;
    for (let i = strokes.length - 1; i > 0; i--) { // seeded Fisher-Yates
      s = (s * 1103515245 + 12345) % 2147483648;
      const j = s % (i + 1);
      [strokes[i], strokes[j]] = [strokes[j]!, strokes[i]!];
    }
  }
  const pages: PageExtraction[] = [];
  extractNotebook(buildHandwritingPdf([{ builder: b }]).pdf, (p) => pages.push(p));
  return pages[0]!;
}
/** What the engine receives: every job's strokes, in order (DIPs, rounded to 0.01). */
const sequence = (page: PageExtraction, plan: RecognitionPlan) =>
  plan.jobs.map((j) => jobStrokes(page, j).map((s) => Array.from(s, (v) => Math.round(v * 100) / 100)));

describe('writing order: estimated from geometry, applied to every engine job', () => {
  test('a page drawn in writing order: tau near +1 and the drawing order is kept (synthetic pages unchanged)', () => {
    const page = written();
    const est = estimateWritingOrder(page);
    assert.ok(est.tau !== null && est.tau > 0.5, `tau ${est.tau}`);
    assert.equal(est.strokes, page.units.length);
    const auto = planRecognition(page);
    assert.deepEqual(auto.strokeOrder, { used: 'drawing', requested: 'auto', tau: est.tau, strokes: est.strokes });
    assert.deepEqual(auto.jobs, planRecognition(page, { strokeOrder: 'drawing' }).jobs);
  });

  test('the same page drawn newest first: tau strongly negative, so the engine still gets the strokes in writing order', () => {
    const inOrder = written(), newest = written('newest-first');
    const est = estimateWritingOrder(newest);
    assert.ok(est.tau !== null && est.tau < -0.5, `tau ${est.tau}`);
    const plan = planRecognition(newest);
    assert.equal(plan.strokeOrder.used, 'reverse-drawing');
    const expected = sequence(inOrder, planRecognition(inOrder));
    assert.ok(expected.length >= 2 && expected.every((j) => j.length >= 2));
    assert.deepEqual(sequence(newest, plan), expected);
    // The E3c behaviour (PDF drawing order) handed the engine every job backwards.
    assert.deepEqual(sequence(newest, planRecognition(newest, { strokeOrder: 'drawing' })), expected.map((j) => [...j].reverse()));
  });

  test('too few strokes to judge: no estimate, the drawing order is kept', () => {
    const page = written('newest-first', ['lo']);
    const plan = planRecognition(page);
    assert.equal(plan.strokeOrder.tau, null);
    assert.equal(plan.strokeOrder.used, 'drawing');
  });

  test('a shuffled drawing order is no evidence either way: the drawing order is kept, and tau is reported', () => {
    const page = written({ seed: 7 });
    const plan = planRecognition(page);
    const tau = plan.strokeOrder.tau;
    assert.ok(tau !== null && Math.abs(tau) < WRITING_ORDER_MIN_TAU, `tau ${tau}`);
    assert.equal(plan.strokeOrder.used, 'drawing');
  });

  test('explicit orders are honoured: reverse-drawing and left-to-right (units of one stroke keep their order)', () => {
    const page = written();
    const unit = new Map(page.units.map((u) => [u.id, u]));
    const rev = planRecognition(page, { strokeOrder: 'reverse-drawing' });
    assert.deepEqual(rev.strokeOrder, { used: 'reverse-drawing', requested: 'reverse-drawing', tau: null, strokes: 0 });
    for (const j of rev.jobs) for (let k = 1; k < j.units.length; k++) assert.ok(unit.get(j.units[k - 1]!)!.drawingOrder >= unit.get(j.units[k]!)!.drawingOrder);
    const ltr = planRecognition(page, { strokeOrder: 'left-to-right' });
    for (const j of ltr.jobs) for (let k = 1; k < j.units.length; k++) assert.ok(unit.get(j.units[k - 1]!)!.bbox[0] <= unit.get(j.units[k]!)!.bbox[0]);
    assert.ok(rev.jobs.some((j, i) => j.units.join() !== planRecognition(page).jobs[i]!.units.join()), 'the test page must have multi-stroke jobs');
  });
});
