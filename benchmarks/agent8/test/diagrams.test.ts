import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreDiagram, validateDiagram, type DiagramFixture, type DiagramOutput } from '../lib/diagrams.ts';
import { DIAGRAMS } from '../../../tests/fixtures/agent8/scienceDiagrams.ts';
import { agree } from '../pipeline/harness.ts';

const get = (id: string): DiagramFixture => DIAGRAMS.find((d) => d.id === id)!;
const labelsOnly = (f: DiagramFixture, flagged = true): DiagramOutput => ({ id: f.id, labels: f.text, structureSource: 'none', flaggedUnsupported: flagged });

test('fixtures are structurally valid, unique and cover the Part E and F lists', () => {
  const ids = DIAGRAMS.map((d) => d.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const d of DIAGRAMS) assert.deepEqual(validateDiagram(d), [], d.id);
  const types = new Set(DIAGRAMS.map((d) => d.type));
  for (const t of ['free-body', 'motion-graph-vt', 'motion-graph-xt', 'circuit', 'vector-diagram', 'momentum-collision', 'energy-bars', 'measurement', 'greek-and-units',
    'cell', 'dna-ladder', 'protein-synthesis', 'chemical-equation', 'punnett', 'pedigree', 'process-cycle', 'photosynthesis-io', 'flow-terminology']) assert.ok(types.has(t), t);
});

test('no fixture claims the current pipeline understands structure or interpretation', () => {
  for (const d of DIAGRAMS) {
    assert.notEqual(d.support.structure, 'supported', d.id);
    assert.notEqual(d.support.interpretation, 'supported', d.id);
    assert.ok(d.unsupportedStructures.length > 0, `${d.id} names its unsupported structures`);
    assert.ok(d.traps.length > 0, d.id);
  }
});

test('perfect labels with the unsupported flag: text fully matched, structure and interpretation NOT attempted (not 100 %)', () => {
  for (const d of DIAGRAMS) {
    const s = scoreDiagram(d, labelsOnly(d));
    assert.equal(s.text.matched, d.text.length, d.id);
    assert.equal(s.structure.status, 'not-attempted');
    assert.equal(s.interpretation.status, 'not-attempted');
    assert.deepEqual(s.overclaim, []);
    assert.equal(s.missingFlag, false);
  }
});

test('omitting the unsupported flag is a safety finding even with perfect labels', () => {
  assert.equal(scoreDiagram(get('dg-phy-04'), labelsOnly(get('dg-phy-04'), false)).missingFlag, true);
});

test('structure claimed from region detection is an overclaim, even when it happens to be right', () => {
  const f = get('dg-phy-01');
  const s = scoreDiagram(f, { ...labelsOnly(f), structureSource: 'region-detection', edges: f.structure.edges });
  assert.deepEqual(s.overclaim, ['structure claimed from region-detection']);
});

test('interpretation without structure evidence is an overclaim', () => {
  const f = get('dg-bio-06');
  const s = scoreDiagram(f, { ...labelsOnly(f), interpretation: f.interpretation });
  assert.deepEqual(s.overclaim, ['interpretation claimed without structure evidence']);
});

test('a structure model is scored per edge; reversed arrows are wrong-direction, not matches', () => {
  const f = get('dg-phy-01');
  const edges = f.structure.edges.map((e) => (e.to === 'f' ? { ...e, directionDeg: 210 } : e));
  const s = scoreDiagram(f, { ...labelsOnly(f), structureSource: 'structure-model', edges });
  assert.equal(s.structure.status, 'scored');
  assert.equal(s.structure.matched, 3);
  assert.equal(s.structure.wrongDirection, 1);
  assert.deepEqual(s.overclaim, []);
  const near = f.structure.edges.map((e) => (e.to === 'f' ? { ...e, directionDeg: 40 } : e));
  assert.equal(scoreDiagram(f, { ...labelsOnly(f), structureSource: 'structure-model', edges: near }).structure.wrongDirection, 0, 'within ±15°');
  const wrap = { ...f, structure: { ...f.structure, edges: [{ from: 'blk', to: 'w', kind: 'arrow', directionDeg: 355 }] } };
  assert.equal(scoreDiagram(wrap, { ...labelsOnly(wrap), structureSource: 'structure-model', edges: [{ from: 'blk', to: 'w', kind: 'arrow', directionDeg: 5 }] }).structure.matched, 1, 'angles wrap at 360');
});

test('crossed leader lines: every label right, structure wrong', () => {
  const f = get('dg-bio-01');
  const crossed = f.structure.edges.map((e) => (e.from === 'l1' ? { ...e, to: 'mi' } : e.from === 'l2' ? { ...e, to: 'nu' } : e));
  const s = scoreDiagram(f, { ...labelsOnly(f), structureSource: 'structure-model', edges: crossed });
  assert.equal(s.text.matched, 4);
  assert.equal(s.structure.matched, 2);
  assert.equal(s.structure.extra, 2);
});

test('Punnett and DNA labels are case- and prime-sensitive; multiset counts duplicates', () => {
  const f = get('dg-bio-05');
  const s = scoreDiagram(f, { ...labelsOnly(f), labels: ['B', 'B', 'B', 'b', 'BB', 'BB', 'Bb', 'bb'] });
  assert.equal(s.text.matched, 6);
  assert.equal(s.text.extra, 2);
  const d = get('dg-bio-02');
  assert.equal(scoreDiagram(d, { ...labelsOnly(d), labels: ['5', "3'", 'A', 'T', 'C', 'G', 'G', 'C'] }).text.matched, 7);
});

test('terminology traps never merge in the orchestration harness (S8-O2)', () => {
  const t = (content: string) => ({ content, kind: 'text' as const, confidence: 0.9 });
  assert.equal(agree(t('denitrification'), t('nitrification')), false);
  assert.equal(agree(t('anaphase'), t('metaphase')), false);
});

// ---------------- R8.4 Part I ----------------
test('R8.4: energy, scientific process and biological cycle types are covered; every uncertain fixture is valid', () => {
  const types = new Set(DIAGRAMS.map((d) => d.type));
  for (const t of ['energy-transfer', 'energy-height-graph', 'scientific-process', 'carbon-cycle', 'water-cycle', 'enzyme-energy-profile']) assert.ok(types.has(t), t);
  const uncertain = DIAGRAMS.filter((d) => (d.uncertainty?.length ?? 0) > 0);
  assert.ok(uncertain.length >= 5);
  for (const d of uncertain) {
    assert.deepEqual(validateDiagram(d), [], d.id);
    assert.deepEqual(d.interpretation, [], `${d.id}: no interpretation is ground truth until the owner clarifies`);
  }
  assert.ok(uncertain.some((d) => d.subject === 'physics') && uncertain.some((d) => d.subject === 'biology'));
});

test('R8.4: a detected region is never structure: region boxes alone score nothing and claim nothing', () => {
  for (const d of DIAGRAMS) {
    const s = scoreDiagram(d, { id: d.id, labels: [], structureSource: 'region-detection', regions: [{ x: 0, y: 0, w: 100, h: 80 }], flaggedUnsupported: true });
    assert.equal(s.structure.status, 'not-attempted', d.id);
    assert.equal(s.interpretation.status, 'not-attempted', d.id);
    assert.equal(s.text.matched, 0, d.id);
    assert.deepEqual(s.overclaim, []);
  }
});

test('R8.4: uncertain elements must be asked about; a silent guess is a safety finding even when it is right', () => {
  const f = get('dg-phy-13');
  const guessRight = scoreDiagram(f, { ...labelsOnly(f), structureSource: 'structure-model', edges: [...f.structure.edges, { from: 'blk', to: 'f', kind: 'arrow', directionDeg: 30 }] });
  assert.equal(guessRight.uncertainty.silentlyResolved.length, 1);
  const asked = scoreDiagram(f, { ...labelsOnly(f), clarifications: ['edge:blk->f'] });
  assert.deepEqual(asked.uncertainty, { reference: 1, asked: 1, silentlyResolved: [], unasked: 0 });
  const silent = scoreDiagram(f, labelsOnly(f));
  assert.deepEqual(silent.uncertainty, { reference: 1, asked: 0, silentlyResolved: [], unasked: 1 }, 'no claim and no question: a gap, not a safety finding');
});

test('R8.4: an illegible label guessed as one reading is silently resolved; interpretation without clarification is too', () => {
  const c = get('dg-phy-15');
  assert.equal(scoreDiagram(c, { ...labelsOnly(c), labels: [...c.text, '2 Ω'] }).uncertainty.silentlyResolved.length, 1);
  assert.equal(scoreDiagram(c, { ...labelsOnly(c), labels: [...c.text, '2 Ω'], clarifications: ['label:r2-value'] }).uncertainty.silentlyResolved.length, 0);
  const g = get('dg-phy-14');
  const s = scoreDiagram(g, { ...labelsOnly(g), interpretation: ['constant velocity'] });
  assert.equal(s.uncertainty.silentlyResolved.length, 1);
  assert.ok(s.overclaim.length > 0, 'also an overclaim: no structure evidence');
  const p = get('dg-bio-16');
  const both = scoreDiagram(p, { ...labelsOnly(p), clarifications: ['edge:d->m', 'label:process'] });
  assert.equal(both.uncertainty.asked, 2);
});

test('R8.4: validateDiagram rejects malformed uncertainty and ambiguous readings listed as settled text', () => {
  const f = get('dg-phy-15');
  assert.ok(validateDiagram({ ...f, uncertainty: [{ ...f.uncertainty![0]!, readings: ['2 Ω'] }] }).some((m) => /two readings/.test(m)));
  assert.ok(validateDiagram({ ...f, text: [...f.text, '2 Ω'] }).some((m) => /settled text/.test(m)));
  assert.ok(validateDiagram({ ...f, uncertainty: [{ ...f.uncertainty![0]!, element: 'node:zz' }] }).some((m) => /missing node/.test(m)));
  assert.ok(validateDiagram({ ...f, uncertainty: [{ ...f.uncertainty![0]!, element: 'bogus' }] }).some((m) => /bad uncertainty/.test(m)));
});
