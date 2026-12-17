// Batch 5 part K: notebook review additions. Synthetic notes only; the notebook is never changed.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createCurriculum, extractNotes, notebookReview, SYNTHETIC_COURSES } from '../../../src/study/index.ts';
import { block, page } from '../../fixtures/study/notes.ts';

const cur = createCurriculum(SYNTHETIC_COURSES);
const pages = () => [
  page('snap-syn-k', 0, [
    block('Evolution:'),
    block('Individuals evolve during their lifetime when the environment changes'),
    block('Natural selection acts on variation in a population'),
  ]),
  page('snap-syn-k', 1, [
    block('Kinematics:'),
    block('v^2 = u^2 + 2 a s, so v = '),
    block('Individuals evolve during their lifetime', 'text', 0.7),
    block('free-body sketch of a box', 'diagram'),
    block('Margin: ask about drag'),
    block('Speed and velocity are the same quantity really'),
  ]),
];
const deepFreeze = <T>(o: T): T => { if (o !== null && typeof o === 'object') { Object.freeze(o); for (const v of Object.values(o)) deepFreeze(v); } return o; };

describe('notebook review (K)', () => {
  test('an incomplete derivation and a potential misconception are found with page provenance', () => {
    const x = extractNotes(pages(), { curriculum: cur });
    const r = notebookReview(x, { curriculum: cur, recognition: pages() });
    const deriv = r.insights.filter((i) => i.kind === 'incomplete-derivation');
    assert.equal(deriv.length, 1);
    assert.equal(deriv[0]!.refs[0]!.pageIndex, 1);
    assert.equal(deriv[0]!.found!.basis, 'source');
    assert.equal(deriv[0]!.suggestion.basis, 'inferred');
    const mis = r.insights.filter((i) => i.kind === 'potential-misconception');
    assert.ok(mis.length >= 1);
    assert.ok(mis.every((m) => /may reflect/.test(m.suggestion.text)), 'a possibility, never a verdict');
  });

  test('uncertain readings never become evidence of a mistake', () => {
    const x = extractNotes(pages(), { curriculum: cur });
    const r = notebookReview(x, { curriculum: cur });
    const fromUncertain = r.insights.filter((i) => i.kind === 'potential-misconception' && i.refs.some((ref) => ref.pageIndex === 1 && ref.blockIndex === 2));
    assert.deepEqual(fromUncertain, []);
  });

  test('a detected diagram is never described or interpreted', () => {
    const r = notebookReview(extractNotes(pages(), { curriculum: cur }), { recognition: pages() });
    const d = r.insights.filter((i) => i.kind === 'diagram-not-interpreted');
    assert.equal(d.length, 1);
    assert.equal(d[0]!.found, null);
    assert.doesNotMatch(d[0]!.suggestion.text, /free-body|box/);
    assert.match(d[0]!.suggestion.text, /not been interpreted/);
  });

  test('struck-out regions are never completed; margin notes are kept apart', () => {
    const x = extractNotes(pages(), { curriculum: cur });
    const deriv = x.items.find((i) => /v = $/.test(i.text) || /so v =/.test(i.text))!;
    const marginItem = x.items.find((i) => /ask about drag/.test(i.text))!;
    const r = notebookReview(x, { curriculum: cur, markings: [{ ref: deriv.ref, kind: 'struck' }, { ref: marginItem.ref, kind: 'margin' }] });
    assert.equal(r.insights.some((i) => i.kind === 'incomplete-derivation'), false);
    assert.ok(r.suppressedStruck >= 1);
    assert.equal(r.insights.filter((i) => i.kind === 'margin-note').length, 1);
    assert.equal(r.insights.filter((i) => i.kind === 'struck-region').length, 1);
  });

  test('the notes are never modified', () => {
    const x = deepFreeze(extractNotes(pages(), { curriculum: cur }));
    const before = JSON.stringify(x);
    notebookReview(x, { curriculum: cur, recognition: deepFreeze(pages()) });
    assert.equal(JSON.stringify(x), before);
    assert.throws(() => notebookReview(x, { markings: 'x' as never }));
  });
});
