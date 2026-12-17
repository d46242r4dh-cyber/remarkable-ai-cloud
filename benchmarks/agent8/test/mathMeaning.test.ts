// Agent 8 (R8.7): maths meaning-change classifier. Synthetic only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CATEGORY_PRIORITY, compareMeaning, intrinsicAmbiguities, meaningKey, prepareMath, sameExpression, scientificNumbers, unitExpressions, unitParses, type MeaningVerdict } from '../lib/mathMeaning.ts';
import { AMBIGUITY_CASES, MEANING_PAIRS, UNIT_CASE_TEXT } from '../../../tests/fixtures/agent8/meaningPairs.ts';
import { AMBIGUITY_ENTRIES } from '../../../tests/fixtures/agent8/mathAmbiguity.ts';
import { R83_ENTRIES } from '../../../tests/fixtures/agent8/mathAmbiguityR83.ts';
import { checkAgreement } from '../pipeline/crossCheckMeaning.ts';
import { mathEquivalence } from '../lib/equivalence.ts';
import { classifyReading, decisionFor } from '../lib/ambiguity.ts';

const RANK: Readonly<Record<MeaningVerdict, number>> = { identical: 0, 'notation-only': 1, 'meaning-changed': 2, undetermined: 2 };

test('every synthetic pair gets its verdict and primary category, symmetrically, never less cautious than a human', () => {
  assert.ok(MEANING_PAIRS.length >= 50);
  for (const topic of ['exponent', 'fraction', 'root', 'sign', 'scientific-notation', 'unit'] as const) {
    assert.ok(MEANING_PAIRS.filter((x) => x.topic === topic && x.verdict === 'meaning-changed').length >= 4, topic);
  }
  for (const x of MEANING_PAIRS) {
    const c = compareMeaning(x.a, x.b);
    assert.equal(c.verdict, x.verdict, `${x.id}: ${c.evidence}`);
    assert.ok(RANK[x.verdict] >= RANK[x.human], `${x.id}: the fixture may only be more cautious than the human label`);
    if (x.primary !== undefined) assert.equal(c.categories[0], x.primary, `${x.id}: ${c.categories.join(',')}`);
    assert.equal(c.verdict === 'identical', c.categories.length === 0, x.id);
    assert.deepEqual(c.categories, [...c.categories].sort((p, q) => CATEGORY_PRIORITY.indexOf(p) - CATEGORY_PRIORITY.indexOf(q)), x.id);
    const back = compareMeaning(x.b, x.a);
    assert.equal(back.verdict, c.verdict, `${x.id} is symmetric`);
    assert.deepEqual(back.categories, c.categories, `${x.id} categories are symmetric`);
    assert.equal(compareMeaning(x.a, x.a).verdict, 'identical', `${x.id} a`);
    assert.equal(compareMeaning(x.b, x.b).verdict, 'identical', `${x.id} b`);
    assert.equal(sameExpression(c), x.verdict === 'identical', x.id);
  }
});

test('agrees with every earlier catalogue reading (R8.2 and R8.3), in the safe direction', () => {
  const allowed: Readonly<Record<string, readonly MeaningVerdict[]>> = {
    exact: ['identical'], equivalent: ['identical', 'notation-only'], 'result-changing': ['meaning-changed', 'undetermined'], unsupported: ['undetermined'],
  };
  let n = 0;
  for (const e of [...AMBIGUITY_ENTRIES, ...R83_ENTRIES]) for (const r of e.readings) {
    n++;
    const c = compareMeaning(e.intended, r.latex);
    assert.ok(allowed[r.expected]!.includes(c.verdict), `${e.id} "${r.latex}": ${r.expected} → ${c.verdict} (${c.evidence})`);
  }
  assert.ok(n >= 110);
});

test('Unicode scripts and fractions are written out before NFKC, so nothing drops to the baseline', () => {
  const cases: [string, string][] = [
    ['2ˣ', '2^{x}'], ['aₙ', 'a_{n}'], ['x⁻¹', 'x^{-1}'], ['e⁻ˣ', 'e^{-x}'], ['x^²', 'x^{2}'], ['10⁻³', '10^{-3}'],
    ['½', '\\frac{1}{2}'], ['1½', '1\\frac{1}{2}'], ['℃', '^{\\circ}C'], ['30°', '30^{\\circ}'], ['３', '3'], ['30º', '30^{o}'],
    ['a∕b', 'a/b'], ['x−1', 'x-1'], ['2∙3', '2·3'],
  ];
  for (const [input, out] of cases) assert.equal(prepareMath(input), out, input);
  assert.notEqual(meaningKey('2ˣ'), meaningKey('2x'));
  assert.notEqual(meaningKey('aₙ'), meaningKey('an'));
  assert.equal(meaningKey('x²'), meaningKey('x^2'));
  assert.equal(meaningKey('\\sqrt{x}'), meaningKey('√x'));
  assert.equal(prepareMath('x'.repeat(5_000)).length, 4_000);
});

test('units are compared as written: spacing, case and prefixes matter; numbers alone do not make units', () => {
  assert.deepEqual(unitParses('ms'), [['m', 's'], ['ms']]);
  assert.deepEqual(unitParses('x'), []);
  assert.deepEqual(unitExpressions('9.8\\text{ m s}^{-2}').map((u) => u.canonical), ['m^1 s^-2']);
  assert.deepEqual(unitExpressions('9.8\\text{ ms}^{-2}').map((u) => u.canonical), ['ms^-2']);
  assert.deepEqual(unitExpressions('9.8\\mathrm{m}\\mathrm{s}^{-1}').map((u) => u.canonical), ['m^1 s^-1']);
  assert.deepEqual(unitExpressions('5 m/s').map((u) => u.canonical), ['m^1 s^-1']);
  assert.deepEqual(unitExpressions('8.31\\text{ J/(mol K)}').map((u) => u.canonical), ['J^1 K^-1 mol^-1']);
  assert.deepEqual(unitExpressions('25^{\\circ}C and 30^{\\circ}').map((u) => u.canonical), ['°C^1', '°^1']);
  assert.deepEqual(unitExpressions('6.02\\times10^{23}\\text{ mol}^{-1}').map((u) => u.canonical), ['mol^-1']);
  // Bare letters run together are a unit only as one (prefixed) symbol: 2gh is algebra, so a root-scope change stays a root.
  assert.deepEqual(unitExpressions('5ms^{-1} and 2kg').map((u) => u.canonical), ['ms^-1', 'kg^1']);
  assert.deepEqual(unitExpressions('v=\\sqrt{2gh}'), []);
  assert.deepEqual(unitExpressions('2\\text{ gh}').map((u) => u.canonical), ['gh^1'], 'written as text, it is read as a unit');
  assert.deepEqual(compareMeaning('v=\\sqrt{2gh}', 'v=\\sqrt{2}gh').categories, ['root']);
  assert.deepEqual(unitExpressions('2x + 3'), [], 'a variable after a number is not a unit');
  assert.deepEqual(unitExpressions('5m'), [], 'a single bare letter stays algebra');
  assert.deepEqual(unitExpressions('5\\,\\mathrm{m}').map((u) => u.canonical), ['m^1'], 'unless it is written as text');
  assert.deepEqual(scientificNumbers('3.0\\times10^{8} and 1.6 \\cdot 10^{-19} and 2E3'), ['3.0e8', '1.6e-19', '2e3']);
});

test('ambiguities inside one reading are found, with a question, and the controls stay clean', () => {
  for (const x of AMBIGUITY_CASES) {
    const found = intrinsicAmbiguities(x.reading);
    assert.deepEqual(found.map((a) => a.kind), x.kinds, `${x.id} "${x.reading}"`);
    for (const a of found) assert.ok(a.question.length > 10 && a.question.endsWith('?'), `${x.id} has a question`);
  }
  assert.ok(AMBIGUITY_CASES.filter((x) => x.kinds.length === 0).length >= 6, 'controls');
});

test('R8.7 fix: very small values are compared relatively (they were all equal below 1e-9)', () => {
  for (const [a, b] of [['1.6\\times10^{-19}', '1.6\\times10^{-18}'], ['1.6\\times10^{-19}', '9.1\\times10^{-31}'], ['6.63\\times10^{-34}', '6.63\\times10^{-43}'], ['3\\times10^{-10}', '0']]) {
    assert.equal(mathEquivalence(a!, b!), 'not-equivalent', `${a} vs ${b}`);
    assert.equal(decisionFor([classifyReading(a!, b!).cls]), 'clarify', `${a} vs ${b} is clarified, not accepted`);
  }
  assert.equal(mathEquivalence('1.6\\times10^{-19}', '16\\times10^{-20}'), 'equivalent');
  assert.equal(mathEquivalence('0', '0'), 'equivalent');
});

test('the cross-check reports merged meaning changes and needless conflicts (stub rules)', () => {
  // A rule that folds compatibility characters and spacing and ignores first-letter case, like the gaps found in R8.7.
  const fold = (s: string) => s.normalize('NFKC').replace(/\s+|\\[,;: ]/g, '').replace(/(^|[^A-Za-z])([A-Z])/g, (_m, p: string, c: string) => p + c.toLowerCase()).replace(/[!:?"]/g, '');
  const loose = checkAgreement((a, b) => a.kind === b.kind && fold(a.content) === fold(b.content));
  assert.ok(loose.merged.some((m) => m.startsWith('mp-09 math')));
  assert.ok(loose.merged.some((m) => m.startsWith('mp-42 math')));
  assert.ok(loose.merged.some((m) => m.startsWith('ut-01 text')));
  // The strict rule: agree only when this module says the expression is the same.
  const strict = checkAgreement((a, b) => a.kind === b.kind && (a.kind === 'math' ? compareMeaning(a.content, b.content).verdict === 'identical' : a.content === b.content));
  assert.deepEqual(strict.merged, []);
  assert.deepEqual(strict.mergedNotation, []);
  assert.ok(strict.checks >= MEANING_PAIRS.length + UNIT_CASE_TEXT.length);
});
