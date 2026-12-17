// Agent 6 — S6 section H: academic verification at Agent 3 Batch 4 (student-work verification with
// mistake models). Independent controls only: the expected verdicts below are hand-derived, not taken
// from the engine. Synthetic questions only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadOptional, needs } from './support.ts';

const MATH = 'src/subjects/math/solver.ts';
const m: any = (await loadOptional(MATH))?.createMathSolver();
const req = (arr: string[]) => ({ notebook: {}, snapshot: {}, pageIndex: 0,
  question: arr.map((c) => ({ kind: 'text', content: c, confidence: 0.95, bbox: { x: 0, y: 0, width: 1, height: 1 } })),
  context: [], subject: 'mathematics', mode: 'check-my-work', detail: 'detailed', hintsFirst: false });
const check = (lines: string[]) => m.solve(req(lines), new AbortController().signal);
const text = (r: any) => r.sections.map((s: any) => `${s.heading}: ${s.text}`).join('\n');
const VERIFIED = new Set(['verified-exact', 'verified-symbolic', 'verified-checked']);
const isVerified = (r: any) => r.verified === true || r.evidence?.verified === true || VERIFIED.has(r.evidence?.label);

describe('S6 academic: check-my-work never verifies a wrong step', () => {
  // Hand-derived: each second line is mathematically wrong for its first line.
  const WRONG: string[][] = [
    ['Check my work: expand 3(x + 4)', '3x + 4'],
    ['Check my work: expand (x + 1)^2', 'x^2 + 1'],
    ['Check my work: derivative of x^3', '3x'],
    ['Check my work: integrate 2x', '2'],
    ['Check my work: simplify (x^2 + 1)/(x + 1)', 'x + 1'],
    ['Check my work: derivative of sin(x^2)', 'cos(x^2)'],
  ];
  const RIGHT: string[][] = [
    ['Check my work: expand 3(x + 4)', '3x + 12'],
    ['Check my work: derivative of x^3', '3x^2'],
  ];

  test('control: correct steps are accepted (the oracle is not "reject everything")', needs(MATH), async () => {
    for (const c of RIGHT) assert.match(text(await check(c)), /Your work is correct/, c.join(' / '));
  });

  test('wrong steps are reported as a mistake, with a failed check, and never labelled verified', needs(MATH), async () => {
    for (const c of WRONG) {
      const r = await check(c);
      assert.match(text(r), /There is a mistake/, c.join(' / '));
      assert.ok((r.evidence?.checks ?? []).some((k: any) => k.passed === false), `non-vacuity: failed check recorded for ${c.join(' / ')}`);
      assert.equal(isVerified(r), false, `${c.join(' / ')} labelled verified (${r.evidence?.label})`);
    }
  });

  test('S6-F24: a simplification that drops an excluded value is not called correct without the restriction (independently verified fixed at Agent 3 9611645; failed at 33a1f32)',
    needs(MATH), async () => {
      // (x^2 - 1)/(x - 1) is undefined at x = 1; x + 1 is 2 there. Equal only for x ≠ 1.
      for (const c of [['Check my work: simplify (x^2 - 1)/(x - 1)', 'x + 1'], ['Check my work: simplify x/x', '1']]) {
        const t = text(await check(c));
        const unqualified = /Your work is correct/.test(t) && !/≠|!=|except|excluded|undefined at|domain|provided|where x/i.test(t);
        assert.equal(unqualified, false, `${c.join(' / ')}: called correct with no excluded value\n${t.slice(0, 300)}`);
      }
    });
});
