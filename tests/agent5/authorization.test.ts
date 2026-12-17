// Agent 5 (I2): solution authorization across EVERY section field (contract items 8, 11, 14).
// Reference filter, test-only. Reproduces the leak classes S-03 (Agent 4: latex/plots not
// screened) and S-04 (Agent 3: corrected value inside 'why') as rules any filter must meet.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

type Role = 'answer' | 'hint' | 'step' | 'explanation' | 'check' | 'finding' | 'note' | 'source';
type Level = 'hint-only' | 'hints-first' | 'full';
interface Finding { issue: string; hint: string; why?: string; correction?: string }
interface Section { role?: Role; heading: string; text: string; latex?: string[]; plots?: { points: [number, number][] }[]; findings?: Finding[] }

const SOLUTION_ROLES: readonly Role[] = ['answer', 'step', 'explanation'];

/** Reference rule: missing role = most restrictive ('answer'); every field screened against the protected values. */
function authorize(sections: readonly Section[], level: Level, protectedValues: readonly string[]): Section[] {
  if (level === 'full') return sections.map((s) => ({ ...s }));
  const leaks = (t: string) => protectedValues.some((v) => new RegExp(`(^|[^0-9.])${v.replace('.', '\\.')}([^0-9]|$)`).test(t));
  const out: Section[] = [];
  for (const s of sections) {
    const role = s.role ?? 'answer';
    if (SOLUTION_ROLES.includes(role)) continue;
    const findings = s.findings?.map((f) => ({ issue: f.issue, hint: f.hint }));   // why/correction are solution-bearing
    const fields = [s.text, ...(s.latex ?? []), ...(s.plots ?? []).flatMap((p) => p.points.flat().map(String)), ...(findings ?? []).flatMap((f) => [f.issue, f.hint])];
    if (fields.some(leaks)) continue;
    out.push({ role, heading: s.heading, text: s.text, ...(s.latex ? { latex: s.latex } : {}), ...(s.plots ? { plots: s.plots } : {}), ...(findings ? { findings } : {}) });
  }
  return out;
}

const serialized = (x: unknown) => JSON.stringify(x);

describe('solution authorization screens every field', () => {
  const protectedValues = ['4'];

  test('S-03 class: a hint whose LaTeX carries the answer is withheld in hint-only mode', () => {
    const out = authorize([{ role: 'hint', heading: 'Hint', text: 'Isolate x.', latex: ['x = 4'] }], 'hint-only', protectedValues);
    assert.deepEqual(out, []);
  });

  test('S-03 class: a hint whose plot points reveal the root is withheld', () => {
    const out = authorize([{ role: 'hint', heading: 'Hint', text: 'Look where the line crosses the axis.', plots: [{ points: [[4, 0], [0, -8]] }] }], 'hint-only', protectedValues);
    assert.deepEqual(out, []);
  });

  test('S-04 class: why/correction of a finding never leave under hints-first', () => {
    const out = authorize([{ role: 'finding', heading: 'Check of your work', text: 'There is a mistake in line 3.',
      findings: [{ issue: 'A number was calculated incorrectly.', hint: 'Redo the arithmetic.', why: 'the right side should be 4, not 3', correction: 'x = 4' }] }], 'hints-first', protectedValues);
    assert.equal(out.length, 1);
    assert.ok(!serialized(out).includes('should be 4'));
    assert.ok(!serialized(out).includes('x = 4'));
  });

  test('a section without a role is treated as an answer and withheld', () => {
    assert.deepEqual(authorize([{ heading: 'Result', text: 'Done.' }], 'hint-only', protectedValues), []);
  });

  test('a safe hint passes; full authorization passes everything', () => {
    const safe: Section = { role: 'hint', heading: 'Hint', text: 'Subtract the same number from both sides.' };
    assert.equal(authorize([safe], 'hint-only', protectedValues).length, 1);
    const all: Section[] = [safe, { role: 'answer', heading: 'Final answer', text: 'x = 4' }];
    assert.equal(authorize(all, 'full', protectedValues).length, 2);
  });

  test('numbers containing the protected value as a digit are not false positives', () => {
    assert.equal(authorize([{ role: 'hint', heading: 'Hint', text: 'Divide 14 by 7 first.' }], 'hint-only', protectedValues).length, 1);
  });
});
