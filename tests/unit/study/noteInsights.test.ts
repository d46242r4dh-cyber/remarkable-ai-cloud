// Note insights (batch 4 part J). Synthetic notes only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createCurriculum, extractNotes, noteInsights, SYNTHETIC_COURSES } from '../../../src/study/index.ts';
import { biologyNotes, block, page } from '../../fixtures/study/notes.ts';

const cur = createCurriculum(SYNTHETIC_COURSES);
const physicsPages = () => [
  page('snap-syn-phys', 0, [
    block('Kinematics:'),
    block('v = u + a t'),
    block('where v is the final velocity and u is the initial velocity'),
    block('Example: a car accelerates from rest for 5 s, so v = 0 + 2 × 5 = 10'),
    block('Example: F = 3 × 4 = 12 N'),
    block('See the diagram below for the forces on the block'),
    block('Momentum: p = m v'),
    block('m is the mass in kg and p is the momentum'),
  ]),
  page('snap-syn-phys', 1, [
    block('Forces:'),
    block('free-body sketch of a box', 'diagram'),
    block('Look at the diagram above showing friction'),
    block('The graph below shows velocity against time'),
  ]),
];
const deepFreeze = <T>(o: T): T => { if (o !== null && typeof o === 'object') { Object.freeze(o); for (const v of Object.values(o)) deepFreeze(v); } return o; };

describe('physics checks', () => {
  test('a result without a unit is found; one with a unit is not', () => {
    const x = extractNotes(physicsPages(), { curriculum: cur });
    const r = noteInsights(x, { curriculum: cur });
    const units = r.insights.filter((i) => i.kind === 'missing-unit');
    assert.equal(units.length, 1);
    assert.match(units[0]!.found!.quote, /= 10$/);
    assert.equal(units[0]!.subject, 'physics');
    assert.ok(units[0]!.region !== undefined, 'region attribution kept');
  });

  test('unexplained variables are named; explained ones are not', () => {
    const r = noteInsights(extractNotes(physicsPages(), { curriculum: cur }), { curriculum: cur });
    const vars = r.insights.filter((i) => i.kind === 'unexplained-variable');
    assert.equal(vars.length, 1, JSON.stringify(vars));
    assert.match(vars[0]!.found!.quote, /v = u \+ a t/);
    assert.match(vars[0]!.suggestion.text, /^Say what a, t stand for/);
  });
});

describe('diagrams', () => {
  test('a referenced diagram that is absent is found; a present one is not; content of diagram blocks is never read', () => {
    const pages = physicsPages();
    const r = noteInsights(extractNotes(pages, { curriculum: cur }), { curriculum: cur, recognition: pages });
    const missing = r.insights.filter((i) => i.kind === 'missing-diagram').map((i) => i.found!.quote);
    assert.deepEqual(missing, ['See the diagram below for the forces on the block', 'The graph below shows velocity against time']);
    assert.ok(!JSON.stringify(r).includes('free-body sketch'), 'diagram descriptions are not used');
    const without = noteInsights(extractNotes(pages, { curriculum: cur }), { curriculum: cur });
    assert.equal(without.counts['missing-diagram'], undefined, 'no recognition results: no claim either way');
  });
});

describe('source versus inferred, and notes are never modified', () => {
  test('every insight quotes the source or is explicitly inferred; suggestions are always labelled', () => {
    const r = noteInsights(extractNotes(biologyNotes(), { curriculum: cur }), { curriculum: cur });
    assert.ok(r.insights.length > 0);
    for (const i of r.insights) {
      assert.equal(i.suggestion.basis, 'inferred');
      if (i.found !== null) assert.equal(i.found.basis, 'source');
      if (i.kind === 'related-topic' || i.kind === 'revision-opportunity') assert.equal(i.found, null);
    }
    assert.ok(r.counts['related-topic']! > 0);
    assert.ok(r.counts['revision-opportunity']! > 0);
    assert.match(r.notice, /Nothing in your notes was changed/);
  });

  test('the extracted notes are not changed (frozen input works and stays equal)', () => {
    const x = extractNotes(physicsPages(), { curriculum: cur });
    const copy = JSON.parse(JSON.stringify(x));
    deepFreeze(x);
    noteInsights(x, { curriculum: cur, recognition: physicsPages() });
    assert.deepEqual(JSON.parse(JSON.stringify(x)), copy);
  });

  test('unanswered questions, incomplete explanations and contradictions are reported with their place', () => {
    const pages = [page('snap-syn-mix', 0, [
      block('Enzymes:'),
      block('Enzyme: a protein that speeds up reactions'),
      block('Enzyme: a sugar that stores energy'),
      block('Q: Why does pH change enzyme activity?'),
      block('Active site: the region where the'),
      block('Catalase breaks down hydrogen peroxide', 'text', 0.7),
    ])];
    const r = noteInsights(extractNotes(pages, { curriculum: cur }), { curriculum: cur });
    for (const k of ['contradiction', 'unanswered-question', 'incomplete-explanation', 'uncertain-recognition'] as const) {
      const hit = r.insights.find((i) => i.kind === k);
      assert.ok(hit, k);
      assert.ok(hit.refs.length > 0 && hit.refs[0]!.snapshot === 'snap-syn-mix');
    }
  });

  test('invalid input fails closed', () => {
    assert.throws(() => noteInsights(null as never));
  });
});

describe('regression: objective labels (batch 4 finding)', () => {
  test('ordinary sentences starting with "Lo…" or "I cannot" are not objectives and keep their first letters', () => {
    for (const t of ['Look at the diagram above showing friction', 'Lots of energy is lost as heat', 'I cannot see the board']) {
      const x = extractNotes([page('s-obj', 0, [block(t)])], { subject: 'biology' });
      assert.deepEqual(x.items.map((i) => [i.kind, i.text]), [['statement', t]]);
    }
    for (const [t, text] of [['LO1: Describe enzyme action', 'Describe enzyme action'], ['I can balance equations', 'balance equations'], ['SWBAT explain diffusion', 'explain diffusion']] as const) {
      const x = extractNotes([page('s-obj', 0, [block(t)])], { subject: 'biology' });
      assert.deepEqual(x.items.map((i) => [i.kind, i.text]), [['objective', text]]);
    }
  });
});
