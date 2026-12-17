// Agent 3 Batch 4 (K): academic diagram data. Asymptotes are carried as guide lines in the
// graph data (an optional, additive field); the new physics modules carry free-body diagrams
// with units and assumptions. Rendering stays with the composer (no PDF renderer here).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeMath } from '../../../src/subjects/math/engine.ts';
import { analyzePhysics } from '../../../src/subjects/physics/engine.ts';
import { Budget } from '../../../src/subjects/math/shared/limits.ts';
import { validateGraph } from '../../../src/subjects/math/shared/graphs.ts';
import { graphSpec, diagramSpec } from '../../../src/subjects/math/shared/visual.ts';

const math = (q: string) => analyzeMath({ lines: [{ text: q, confidence: 0.97 }], context: [], mode: 'full-explanation' }, new Budget());
const phys = (q: string) => analyzePhysics([q], new Budget());

describe('asymptotes as guide lines in graph data', () => {
  test('(2x+1)/(x-3): vertical x = 3 and horizontal y = 2', () => {
    const g = math('Find the asymptotes of y = (2x+1)/(x-3)').graphs[0]!;
    assert.ok(g.guides?.some((x) => x.kind === 'vertical-asymptote' && x.x === 3), JSON.stringify(g.guides));
    assert.ok(g.guides?.some((x) => x.kind === 'horizontal-asymptote' && x.intercept === 2), JSON.stringify(g.guides));
  });
  test('1/(x^2-4): vertical x = −2 and x = 2, horizontal y = 0', () => {
    const g = math('Find the key features of y = 1/(x^2-4)').graphs[0]!;
    const xs = g.guides!.filter((x) => x.kind === 'vertical-asymptote').map((x) => x.x).sort((a, b) => a! - b!);
    assert.deepEqual(xs, [-2, 2]);
    assert.ok(g.guides!.some((x) => x.kind === 'horizontal-asymptote' && x.intercept === 0));
  });
  test('(x^2+1)/(x-1): oblique y = x + 1', () => {
    const g = math('Find the key features of y = (x^2+1)/(x-1)').graphs[0]!;
    assert.ok(g.guides?.some((x) => x.kind === 'oblique-asymptote' && x.slope === 1 && x.intercept === 1), JSON.stringify(g.guides));
  });
  test('the accessible description names the asymptotes', () => {
    const g = math('Find the asymptotes of y = (2x+1)/(x-3)').graphs[0]!;
    assert.match(graphSpec(g).accessibility.description, /asymptote x = 3/);
    assert.match(graphSpec(g).accessibility.description, /asymptote y = 2/);
  });
  test('a polynomial graph has no guides', () => {
    const g = math('Find the key features of y = x^2 - 4').graphs[0];
    assert.ok(g === undefined || g.guides === undefined || g.guides.length === 0);
  });
  test('invalid guides are rejected by validation', () => {
    const base = { kind: 'function' as const, title: 't', x: { label: 'x', min: -1, max: 1 }, y: { label: 'y', min: -1, max: 1 }, series: [{ label: 's', points: [[0, 0]] as [number, number][] }], keyPoints: [] };
    assert.throws(() => validateGraph({ ...base, guides: [{ kind: 'vertical-asymptote', label: 'x = ?' }] }));
    assert.throws(() => validateGraph({ ...base, guides: [{ kind: 'horizontal-asymptote', label: 'y', intercept: Number.NaN }] }));
    assert.throws(() => validateGraph({ ...base, guides: Array.from({ length: 11 }, () => ({ kind: 'vertical-asymptote' as const, label: 'x = 0', x: 0 })) }));
  });
});

describe('free-body diagrams for the Batch 4 physics modules keep units, labels and assumptions', () => {
  test('Atwood machine: both tensions equal, weights correct, units N', () => {
    const r = phys('An Atwood machine has masses of 3.0 kg and 5.0 kg. Find the acceleration and the tension.');
    const d = r.diagrams[0]!;
    assert.equal(d.kind, 'force-diagram');
    if (d.kind !== 'force-diagram') return;
    const t = d.forces.filter((f) => /tension/.test(f.label)).map((f) => f.magnitude!);
    assert.equal(t.length, 2); assert.ok(Math.abs(t[0]! - t[1]!) < 1e-12);
    assert.ok(d.forces.some((f) => /weight of 5\.0 kg/.test(f.label) && Math.abs(f.magnitude! - 5 * 9.81) < 1e-9));
    const spec = diagramSpec(d, r.notices);
    assert.ok(Object.values(spec.units).every((u) => u === 'N'));
    assert.ok(spec.assumptions.some((a) => /light|frictionless/.test(a)));
  });
  test('angled pull: normal force is m·g − F·sin θ in the diagram (19.43 N)', () => {
    const r = phys('A 3.0 kg box is pulled with a force of 20 N at 30° above the horizontal along a floor. The coefficient of kinetic friction is 0.20. Find the acceleration.');
    const d = r.diagrams[0]!;
    if (d.kind !== 'force-diagram') return assert.fail(d.kind);
    const n = d.forces.find((f) => /normal/.test(f.label))!;
    assert.ok(Math.abs(n.magnitude! - (3 * 9.81 - 20 * Math.sin(Math.PI / 6))) < 1e-9);
    const a = d.forces.find((f) => /applied/.test(f.label))!;
    assert.equal(a.directionDeg, 30);
  });
});
