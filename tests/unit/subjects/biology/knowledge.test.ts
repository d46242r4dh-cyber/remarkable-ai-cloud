// Agent 3: integrity of the curated biology reference, misconception detection and crosses.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { ENTRIES, ENTRY_BY_ID, TOPIC_NAMES } from '../../../../src/subjects/biology/knowledge.ts';
import { PROCESSES, COMPARISONS, STRUCTURES, CAUSE_EFFECT, processDiagram } from '../../../../src/subjects/biology/processes.ts';
import { detectMisconceptions, MISCONCEPTIONS } from '../../../../src/subjects/biology/misconceptions.ts';
import { findCross, punnett } from '../../../../src/subjects/biology/genetics.ts';
import { findEntries } from '../../../../src/subjects/biology/engine.ts';
import { validateDiagram } from '../../../../src/subjects/math/shared/graphs.ts';

describe('curated reference integrity', () => {
  test('ids are unique and every link resolves', () => {
    assert.equal(new Set(ENTRIES.map((e) => e.id)).size, ENTRIES.length);
    for (const e of ENTRIES) for (const r of e.related) assert.ok(ENTRY_BY_ID.has(r), `${e.id} → ${r}`);
    for (const p of PROCESSES) assert.ok(ENTRY_BY_ID.has(p.entry), p.id);
    for (const c of CAUSE_EFFECT) assert.ok(ENTRY_BY_ID.has(c.entry), c.cause);
  });

  test('every topic area of the assignment is covered', () => {
    const topics = new Set(ENTRIES.map((e) => e.topic));
    for (const t of Object.keys(TOPIC_NAMES)) assert.ok(topics.has(t as never), t);
    assert.ok(ENTRIES.length >= 60);
  });

  test('every entry is complete and bounded', () => {
    for (const e of ENTRIES) {
      assert.ok(e.definition.length > 20 && e.definition.length < 400, e.id);
      assert.ok(e.aliases.every((a) => a === a.toLowerCase()), e.id);
    }
  });

  test('every process and structure is a valid bounded diagram', () => {
    for (const p of PROCESSES) assert.doesNotThrow(() => validateDiagram(processDiagram(p)), p.id);
    for (const s of STRUCTURES) assert.doesNotThrow(() => validateDiagram({ kind: 'structure', title: s.title, parts: s.parts }), s.id);
    for (const c of COMPARISONS) assert.ok(c.rows.length >= 2 && c.similarities.length >= 1, c.a);
  });

  test('every misconception has the five report parts', () => {
    for (const m of MISCONCEPTIONS) for (const k of ['issue', 'why', 'correction', 'hint'] as const) assert.ok(m[k].length > 10, `${m.id}.${k}`);
  });
});

describe('term lookup', () => {
  test('longest alias wins and overlaps are ignored', () => {
    assert.deepEqual(findEntries('What is the cell membrane?').map((e) => e.id), ['cell-membrane']);
    assert.deepEqual(findEntries('aerobic respiration in mitochondria').map((e) => e.id).sort(), ['cellular-respiration', 'mitochondrion']);
  });
  test('words inside other words do not match', () => {
    assert.deepEqual(findEntries('cancellation of the concert').map((e) => e.id), []);
  });
});

describe('misconception detection', () => {
  const kinds = (s: string[]) => detectMisconceptions(s).map((f) => f.issue);

  test('detects clear misconceptions with all five parts', () => {
    const f = detectMisconceptions(['Plants do not respire, they only photosynthesise.']);
    assert.equal(f.length, 1);
    assert.equal(f[0]!.kind, 'misconception');
    assert.equal(f[0]!.step, 1);
    assert.ok(f[0]!.issue && f[0]!.why && f[0]!.correction && f[0]!.hint);
    assert.equal(kinds(['Antibiotics kill viruses.']).length, 1);
    assert.equal(kinds(['Mitosis produces gametes.']).length, 1);
    assert.equal(kinds(['Enzymes are killed by heat.']).length, 1);
    assert.equal(kinds(['The giraffe evolved a long neck because it needed to.']).length, 1);
    assert.equal(kinds(['Deoxygenated blood is blue.']).length, 1);
    assert.equal(kinds(['Diffusion requires ATP.']).length, 1);
  });

  test('correct or negated statements are not flagged', () => {
    for (const s of [
      'Plants carry out respiration and photosynthesis.',
      'Antibiotics do not work against viruses.',
      'Mitosis produces two identical body cells.',
      'Enzymes are denatured at high temperature.',
      'It is a myth that blood is blue.',
      'Diffusion does not need ATP.',
      'Mitochondria release energy from glucose to make ATP.',
      'Meiosis produces four genetically different cells.',
    ]) assert.deepEqual(kinds([s]), [], s);
  });
});

describe('Punnett crosses (deterministic)', () => {
  test('monohybrid ratios', () => {
    const c = punnett('Bb', 'Bb');
    assert.deepEqual(c.genotypes.map((x) => [x.genotype, x.count]), [['BB', 1], ['Bb', 2], ['bb', 1]]);
    assert.deepEqual(c.phenotypes.map((x) => x.count), [3, 1]);
  });
  test('dihybrid 9 : 3 : 3 : 1', () => {
    const c = punnett('AaBb', 'AaBb');
    assert.equal(c.total, 16);
    assert.deepEqual(c.phenotypes.map((x) => x.count), [9, 3, 3, 1]);
  });
  test('test cross 1 : 1', () => {
    assert.deepEqual(punnett('Bb', 'bb').phenotypes.map((x) => x.count), [2, 2]);
  });
  test('only well-formed crosses are recognised', () => {
    assert.deepEqual(findCross('Cross Tt x tt'), ['Tt', 'tt']);
    assert.equal(findCross('Ab x Ab'), null);
    assert.equal(findCross('Bb x Tt'), null);
    assert.equal(findCross('AaBb x Bb'), null);
    assert.equal(findCross('an ox is'), null);
  });
});
