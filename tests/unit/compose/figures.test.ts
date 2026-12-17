import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { AnswerSection } from '../../../src/contracts/index.ts';
import type { ComposedResponse } from '../../../src/output/compose/index.ts';
import { renderPlainText, renderResponsePdf } from '../../../src/output/compose/index.ts';
import { composeResponse } from '../../../src/output/compose/compose.ts';
import { figuresFromSection, plotAsFigure } from '../../../src/output/compose/figures/adapter.ts';
import { describeFigure } from '../../../src/output/compose/figures/describe.ts';
import type { DrawItem, DrawnPart } from '../../../src/output/compose/figures/draw.ts';
import { MAX_PART_HEIGHT, axisScale, drawFigure, fmtValue, formatTick, genotypeCounts, measure, niceStep, punnettGrid } from '../../../src/output/compose/figures/draw.ts';
import type { Figure } from '../../../src/output/compose/figures/spec.ts';
import { FIGURE_KINDS, combineGametes, validateFigure } from '../../../src/output/compose/figures/spec.ts';
import { ACCELERATION, FORCE, RESISTANCE, VELOCITY, parseUnit, sameDimension, unitHas } from '../../../src/output/compose/figures/units.ts';
import { HEAD_WINDOW, TAIL_WINDOW, XREF_WINDOW, parseStartxref, validatePdfFormat } from '../../../src/export/pdfFormat.ts';

const W = 379.3;
const ok = (spec: unknown): Figure => {
  const c = validateFigure(spec);
  assert.ok(c.ok, `expected valid: ${c.ok ? '' : c.problems.join('; ')}`);
  return c.figure;
};
const bad = (spec: unknown, re: RegExp) => {
  const c = validateFigure(spec);
  assert.ok(!c.ok, 'expected invalid');
  assert.ok(c.problems.some((p) => re.test(p)), `no problem matched ${re}: ${c.problems.join('; ')}`);
};
const latin1 = (b: Uint8Array) => { let s = ''; for (const x of b) s += String.fromCharCode(x); return s; };
function validPdf(pdf: Uint8Array): boolean {
  const tail = pdf.subarray(Math.max(0, pdf.length - TAIL_WINDOW));
  const off = parseStartxref(tail, pdf.length);
  return validatePdfFormat({ size: pdf.length, head: pdf.subarray(0, HEAD_WINDOW), tail, xref: off === null ? null : pdf.subarray(off, off + XREF_WINDOW), maxBytes: 10_000_000 }).ok;
}
function response(blocks: ComposedResponse['blocks']): ComposedResponse {
  return { v: 1, requestKey: 'act-v2-x', title: 'AI response · p1 · 2026-12-15 1000', style: 'detailed', blocks, warnings: [], provenance: { recognizer: 'synthetic-fixture', recognition: 'mock', llm: 'stub', verified: false } };
}

/** Every primitive lies inside its part (text measured with the same metrics as the renderer). */
function inside(part: DrawnPart): string[] {
  const out: string[] = [];
  const check = (x: number, y: number, what: string) => { if (x < -0.5 || x > part.width + 0.5 || y < -0.5 || y > part.height + 0.5) out.push(`${what} at (${x.toFixed(1)}, ${y.toFixed(1)})`); };
  for (const it of part.items as DrawItem[]) {
    switch (it.k) {
      case 'path': it.pts.forEach(([x, y]) => check(x, y, 'path')); break;
      case 'circle': check(it.cx - it.r, it.cy - it.r, 'circle'); check(it.cx + it.r, it.cy + it.r, 'circle'); break;
      case 'text': check(it.x, it.y - 2, `text "${it.text}"`); check(it.x + measure(it.text, it.size, it.font), it.y + it.size * 0.75, `text "${it.text}"`); break;
      case 'math': check(it.x, it.y - 3, 'math'); check(it.x + measure(`$${it.latex}$`, it.size), it.y + it.size, 'math'); break;
    }
  }
  return out;
}

const SPECS: Readonly<Record<Figure['kind'], unknown>> = {
  graph: { kind: 'graph', title: 'y = x^2', x: { label: 'x' }, y: { label: 'y' }, series: [{ label: 'y', points: [[-2, 4], [0, 0], [2, 4]] }], marks: [{ x: 0, y: 0, label: 'vertex' }] },
  'motion-graph': { kind: 'motion-graph', title: 'v-t', quantity: 'velocity', timeUnit: 's', valueUnit: 'm/s', points: [[0, 0], [2, 4], [5, 4], [7, 0]] },
  'free-body': { kind: 'free-body', title: 'Block', object: 'block', forces: [{ label: '$F_g$', direction: 'down', magnitude: 19.6, unit: 'N' }, { label: 'push', direction: 30, magnitude: 5, unit: 'N' }] },
  vectors: { kind: 'vectors', title: 'Sum', unit: 'm', vectors: [{ label: 'a', x: 3, y: 0 }, { label: 'b', x: 0, y: 4, from: [3, 0] }], resultant: { label: 'R' } },
  circuit: { kind: 'circuit', title: 'Loop', elements: [{ type: 'cell', value: 1.5, unit: 'V' }, { type: 'resistor', label: 'R1', value: 10, unit: 'Ω' }, { parallel: [[{ type: 'lamp' }], [{ type: 'resistor', value: 2.2, unit: 'kΩ' }, { type: 'ammeter' }]] }] },
  punnett: { kind: 'punnett', title: 'Aa x Aa', parent1: { gametes: ['A', 'a'] }, parent2: { gametes: ['A', 'a'] } },
  process: { kind: 'process', title: 'Cycle', cycle: true, steps: [{ label: 'One', detail: 'first' }, { label: 'Two' }, { label: 'Three' }] },
  table: { kind: 'table', title: 'Compare', columns: ['Feature', 'A', 'B'], rows: [['size', 'big', 'small'], ['cost', '', '3']] },
};

describe('figures: units', () => {
  test('parses compound units and prefixes by dimension', () => {
    assert.ok(unitHas('m/s', VELOCITY) && unitHas('m s^-1', VELOCITY) && unitHas('m s⁻¹', VELOCITY) && unitHas('km/h', VELOCITY));
    assert.ok(unitHas('m/s^2', ACCELERATION) && unitHas('m s⁻²', ACCELERATION));
    assert.ok(unitHas('N', FORCE) && unitHas('kN', FORCE) && unitHas('kg·m/s^2', FORCE) && unitHas('kg m s^-2', FORCE));
    assert.ok(unitHas('Ω', RESISTANCE) && unitHas('kΩ', RESISTANCE) && unitHas('ohm', RESISTANCE) && unitHas('V/A', RESISTANCE));
    assert.ok(sameDimension(parseUnit('ms')!, parseUnit('min')!));
  });
  test('refuses what it cannot read instead of guessing', () => {
    for (const u of ['furlongs', 'm/s/s', 'm^x', '(m/s)', 'x'.repeat(50)]) assert.equal(parseUnit(u), null, u);
    assert.ok(!unitHas('kg', FORCE));
  });
});

describe('figures: validation never invents content', () => {
  for (const kind of FIGURE_KINDS) test(`a valid ${kind} spec passes`, () => { ok(SPECS[kind]); });

  test('rejects non-objects, unknown kinds and missing titles', () => {
    assert.equal(validateFigure(null).ok, false);
    bad({ kind: 'pie', title: 't' }, /kind must be one of/);
    bad({ ...(SPECS.graph as object), title: '' }, /title/);
  });

  test('graph: non-finite points and points outside a stated range are errors', () => {
    bad({ kind: 'graph', title: 't', x: { label: 'x' }, y: { label: 'y' }, series: [{ label: 's', points: [[0, Number.NaN]] }] }, /finite/);
    bad({ kind: 'graph', title: 't', x: { label: 'x', min: 0, max: 1 }, y: { label: 'y' }, series: [{ label: 's', points: [[2, 0]] }] }, /outside the stated axis range/);
    bad({ kind: 'graph', title: 't', x: { label: 'x', min: 3, max: 1 }, y: { label: 'y' }, series: [{ label: 's', points: [[2, 0]] }] }, /min must be less than max/);
  });

  test('motion graph: units must match the quantity; time must increase; distance cannot fall', () => {
    bad({ ...(SPECS['motion-graph'] as object), valueUnit: 'm' }, /not a unit of velocity/);
    bad({ ...(SPECS['motion-graph'] as object), timeUnit: 'm' }, /not a unit of time/);
    bad({ ...(SPECS['motion-graph'] as object), points: [[0, 0], [0, 1]] }, /time must increase/);
    bad({ kind: 'motion-graph', title: 't', quantity: 'distance', timeUnit: 's', valueUnit: 'm', points: [[0, 5], [1, 3]] }, /cannot decrease/);
    bad({ kind: 'motion-graph', title: 't', quantity: 'speed', timeUnit: 's', valueUnit: 'm/s', points: [[0, 1], [1, -3]] }, /cannot be negative/);
    ok({ kind: 'motion-graph', title: 't', quantity: 'velocity', timeUnit: 's', valueUnit: 'm/s', points: [[0, 1], [1, -3]] });
  });

  test('free body: force units, signs and consistent units are checked', () => {
    bad({ kind: 'free-body', title: 't', forces: [{ label: 'F', direction: 0, magnitude: 3, unit: 'kg' }] }, /not a unit of force/);
    bad({ kind: 'free-body', title: 't', forces: [{ label: 'F', direction: 0, magnitude: -3, unit: 'N' }] }, /must not be negative/);
    bad({ kind: 'free-body', title: 't', forces: [{ label: 'F', direction: 'sideways' }] }, /direction/);
    bad({ kind: 'free-body', title: 't', forces: [{ label: 'F', direction: 0, magnitude: 3, unit: 'N' }, { label: 'G', direction: 90, magnitude: 3, unit: 'kN' }] }, /same unit/);
    bad({ kind: 'free-body', title: 't', forces: [{ label: 'F', direction: 0, unit: 'N' }] }, /unit but no magnitude/);
    const c = validateFigure({ kind: 'free-body', title: 't', forces: [{ label: 'F', direction: 0 }] });
    assert.ok(c.ok && c.notes.some((n) => /not to scale/.test(n)));
  });

  test('circuit: component units by type, size bound, and unusual meters flagged', () => {
    bad({ kind: 'circuit', title: 't', elements: [{ type: 'resistor', value: 4, unit: 'V' }] }, /not a unit of resistance/);
    bad({ kind: 'circuit', title: 't', elements: [{ type: 'resistor', value: 4 }] }, /needs a unit/);
    bad({ kind: 'circuit', title: 't', elements: [{ type: 'switch-open', value: 1, unit: 'V' }] }, /takes no value/);
    bad({ kind: 'circuit', title: 't', elements: [{ type: 'transistor' }] }, /type must be one of/);
    bad({ kind: 'circuit', title: 't', elements: [{ parallel: [[{ type: 'lamp' }]] }] }, /2–3 entries/);
    bad({ kind: 'circuit', title: 't', elements: Array.from({ length: 8 }, () => ({ parallel: [[{ type: 'lamp' }, { type: 'lamp' }], [{ type: 'lamp' }]] })) }, /too large|1–9 entries/);
    const v = validateFigure({ kind: 'circuit', title: 't', elements: [{ type: 'lamp' }, { type: 'voltmeter' }] });
    assert.ok(v.ok && v.notes.some((n) => /voltmeter/.test(n)) && v.notes.some((n) => /no cell or battery/.test(n)));
  });

  test('punnett: gametes must be consistent and a given grid must match the cross', () => {
    bad({ kind: 'punnett', title: 't', parent1: { gametes: ['A', 'b'] }, parent2: { gametes: ['A'] } }, /different letters/);
    bad({ kind: 'punnett', title: 't', parent1: { gametes: ['AB', 'a'] }, parent2: { gametes: ['A'] } }, /same length/);
    bad({ kind: 'punnett', title: 't', parent1: { gametes: ['A1'] }, parent2: { gametes: ['A'] } }, /allele letters/);
    bad({ kind: 'punnett', title: 't', parent1: { gametes: ['A', 'a'] }, parent2: { gametes: ['A', 'a'] }, offspring: [['AA', 'Aa'], ['Aa', 'AA']] }, /gives aa/);
    ok({ kind: 'punnett', title: 't', parent1: { gametes: ['A', 'a'] }, parent2: { gametes: ['A', 'a'] }, offspring: [['AA', 'Aa'], ['aA', 'aa']] });
  });

  test('table: ragged rows are errors; empty cells are shown as a dash, never filled in', () => {
    bad({ kind: 'table', title: 't', columns: ['a', 'b'], rows: [['1']] }, /row 1/);
    const t = ok(SPECS.table);
    assert.ok(t.kind === 'table' && t.rows[1]![1] === '—');
  });

  test('text is cleaned: control and bidi characters removed, lengths bounded', () => {
    const f = ok({ kind: 'process', title: 'T‮itle\u0007', steps: [{ label: 'a\u0000b' }, { label: 'c' }] });
    assert.ok(f.kind === 'process' && f.title === 'T itle' && f.steps[0]!.label === 'a b');
    bad({ kind: 'process', title: 'x'.repeat(500), steps: [{ label: 'a' }, { label: 'b' }] }, /title/);
  });

  test('never throws on hostile input', () => {
    const hostile: unknown[] = [undefined, 1, 'graph', [], { kind: 'graph' }, { kind: 'graph', title: 't', x: 1, y: [], series: 'x' }, { kind: 'circuit', title: 't', elements: [null, 1, { parallel: 'x' }] }, { kind: 'punnett', title: 't', parent1: 3 }, { kind: 'vectors', title: 't', vectors: [{ label: 'v', x: 1e12, y: 0 }] }];
    for (const h of hostile) assert.doesNotThrow(() => validateFigure(h));
    for (const h of hostile) assert.equal(validateFigure(h).ok, false);
  });
});

describe('figures: derived content is arithmetic on given data only', () => {
  test('gametes combine dominant-first, locus by locus', () => {
    assert.equal(combineGametes('a', 'A'), 'Aa');
    assert.equal(combineGametes('Ab', 'aB'), 'AaBb');
    const grid = punnettGrid(ok(SPECS.punnett) as Extract<Figure, { kind: 'punnett' }>);
    assert.deepEqual(grid, [['AA', 'Aa'], ['Aa', 'aa']]);
    assert.deepEqual(genotypeCounts(grid), [['AA', 1], ['Aa', 2], ['aa', 1]]);
  });
  test('the resultant is the vector sum and is labelled as computed', () => {
    const v = ok(SPECS.vectors);
    const text = describeFigure(v).join('\n');
    assert.match(text, /R \(computed sum\) = \(3, 4\)/);
    const c = validateFigure(SPECS.vectors);
    assert.ok(c.ok && c.notes.some((n) => /vector sum/.test(n)));
  });
  test('ticks are nice numbers and formatted without float noise', () => {
    assert.deepEqual([0.7, 3, 12, 0.03].map((r) => niceStep(r)), [0.2, 1, 2.5, 0.01]);
    const s = axisScale(-0.31, 2.9);
    assert.ok(s.min <= -0.31 && s.max >= 2.9);
    assert.ok(s.ticks.every((t) => !/0000/.test(formatTick(t, s.step))));
    assert.equal(formatTick(0.30000000000000004, 0.1), '0.3');
    assert.equal(formatTick(-2, 1), '−2');
    assert.equal(fmtValue(0.0001), '0.0001');
    assert.equal(fmtValue(1 / 3), '0.333333');
  });
});

describe('figures: drawing stays inside its box', () => {
  for (const kind of FIGURE_KINDS) {
    test(`${kind}: every primitive is inside the part`, () => {
      const d = drawFigure(ok(SPECS[kind]), W);
      assert.ok(d.parts.length >= 1);
      for (const p of d.parts) assert.deepEqual(inside(p), []);
    });
  }

  test('long labels in a circuit move to a numbered key instead of overlapping', () => {
    const f = ok({ kind: 'circuit', title: 't', elements: [{ type: 'resistor', label: 'heating element', value: 1000, unit: 'Ω' }, { type: 'lamp', label: 'a' }, { type: 'lamp' }, { type: 'lamp' }, { type: 'lamp' }, { type: 'lamp' }, { type: 'lamp' }, { type: 'lamp' }, { type: 'cell' }] });
    const d = drawFigure(f, W);
    const texts = d.parts[0]!.items.filter((i) => i.k === 'text').map((i) => (i.k === 'text' ? i.text : ''));
    assert.ok(texts.includes('[1]'));
    assert.ok(texts.some((t) => t.startsWith('[1] resistor heating element, 1000 Ω')));
    assert.deepEqual(inside(d.parts[0]!), []);
  });

  test('long tables split into parts no taller than the limit, header repeated', () => {
    const rows = Array.from({ length: 24 }, (_, i) => [`row ${i}`, 'a long cell that wraps over several lines because it has many words in it', 'b']);
    const d = drawFigure(ok({ kind: 'table', title: 't', columns: ['k', 'v', 'w'], rows }), W);
    assert.ok(d.parts.length >= 2);
    for (const p of d.parts) {
      assert.ok(p.height <= MAX_PART_HEIGHT + 0.01);
      assert.ok(p.items.some((i) => i.k === 'text' && i.text === 'k' && i.font === 'bold'));
      assert.deepEqual(inside(p), []);
    }
  });

  test('free body: arrow lengths are proportional to magnitudes', () => {
    const d = drawFigure(ok({ kind: 'free-body', title: 't', forces: [{ label: 'A', direction: 0, magnitude: 10, unit: 'N' }, { label: 'B', direction: 180, magnitude: 5, unit: 'N' }] }), W);
    const shafts = d.parts[0]!.items.filter((i): i is Extract<DrawItem, { k: 'path' }> => i.k === 'path' && i.pts.length === 2 && i.width > 1);
    const len = (p: Extract<DrawItem, { k: 'path' }>) => Math.hypot(p.pts[1]![0] - p.pts[0]![0], p.pts[1]![1] - p.pts[0]![1]);
    const [a, b] = shafts.map(len);
    // Shafts stop at the arrowhead base (6 pt), so compare shaft + head.
    assert.ok(Math.abs((a! + 6) / (b! + 6) - 2) < 0.01, `${a} vs ${b}`);
  });

  test('graphs are monochrome: series differ by dash pattern, never by colour', () => {
    const d = drawFigure(ok({ kind: 'graph', title: 't', x: { label: 'x' }, y: { label: 'y' }, series: [0, 1, 2, 3].map((k) => ({ label: `s${k}`, points: [[0, k], [1, k + 1]] })) }), W);
    const dashes = new Set(d.parts[0]!.items.filter((i) => i.k === 'path' && i.width === 1.2).map((i) => (i.k === 'path' ? i.dash : '')));
    assert.equal(dashes.size, 4);
  });
});

describe('figures: composition and PDF', () => {
  test('contract plots become graph figures; non-finite points are dropped with a note', () => {
    const c = plotAsFigure({ title: 'p', series: [{ label: 'y', points: [[0, 1], [1, Number.NaN], [2, 3]] }] });
    assert.ok(c.ok && c.notes.some((n) => /1 point was not finite/.test(n)));
    assert.equal(plotAsFigure({ title: 'p', series: [{ label: 'y', points: [[Number.NaN, 1]] }] }).ok, false);
  });

  test('sections carry figures (P-5 extension) through validation', () => {
    const section = { heading: 'h', text: 't', source: 'engine', plots: [{ title: 'p', series: [{ label: 'y', points: [[0, 0], [1, 1]] }] }], figures: [SPECS.circuit, { kind: 'circuit', title: 'broken', elements: [{ type: 'resistor', value: 1, unit: 'kg' }] }] } as AnswerSection;
    const checks = figuresFromSection(section);
    assert.deepEqual(checks.map((c) => c.ok), [true, true, false]);
    assert.equal(figuresFromSection({ ...section, figures: 'x' } as AnswerSection).at(-1)!.ok, false);
    assert.equal(figuresFromSection({ ...section, figures: Array(9).fill(SPECS.table) } as AnswerSection).length, 1 + 6 + 1);
  });

  test('the composed response draws valid figures and explains rejected ones; plain text describes them', () => {
    const doc = { request: { question: [], pageIndex: 0, mode: 'instant', detail: 'detailed', hintsFirst: false } as never, verified: true, warnings: [], sections: [{ heading: 'Forces', text: 'See the diagram.', source: 'engine', figures: [SPECS['free-body'], { kind: 'free-body', title: 'Bad', forces: [{ label: 'F', direction: 0, magnitude: 3, unit: 'kg' }] }] } as AnswerSection] };
    const r = composeResponse(doc as never, { requestKey: 'act-v2-k', recognizer: { name: 'fixture', mock: true }, llmName: null, style: 'detailed', now: new Date(Date.UTC(2026, 11, 15, 10)) });
    const figs = r.blocks.filter((b) => b.type === 'figure');
    assert.equal(figs.length, 2);
    const text = renderPlainText(r);
    assert.match(text, /\[figure: Block\]/);
    assert.match(text, /\$F_g\$: down, 19\.6 N\./);
    assert.match(text, /\[figure not drawn: Bad: .*not a unit of force/);
    const pdf = renderResponsePdf(r);
    assert.ok(validPdf(pdf));
    assert.match(latin1(pdf), /\(Figure\) Tj.*\(not\) Tj.*\(drawn\) Tj/);
  });

  test('a page of every figure kind renders to a valid, deterministic PDF inside the page', () => {
    const blocks = FIGURE_KINDS.map((k) => ({ type: 'figure' as const, figure: validateFigure(SPECS[k]) }));
    const a = renderResponsePdf(response(blocks));
    assert.ok(validPdf(a));
    assert.deepEqual(a, renderResponsePdf(response(blocks)));
    // Every figure is placed with a scale ≤ 1 and an origin inside the page.
    for (const m of latin1(a).matchAll(/q ([\d.]+) 0 0 ([\d.]+) ([\d.-]+) ([\d.-]+) cm/g)) {
      assert.ok(Number(m[1]) <= 1 && Number(m[3]) >= 30 && Number(m[4]) >= 40, m[0]);
    }
  });

  test('hostile labels are escaped and stay inert in the PDF', () => {
    const f = { kind: 'process', title: 'x) Tj /JavaScript (y', steps: [{ label: '\\) ET BT (z' }, { label: '<< /S /Launch >>' }] };
    const pdf = latin1(renderResponsePdf(response([{ type: 'figure', figure: validateFigure(f) }])));
    assert.doesNotMatch(pdf, /\(x\) Tj \/JavaScript/);
    assert.match(pdf, /\(x\\\)\) Tj/);
    assert.match(pdf, /\(<< \/S \/Launch >>\) Tj/);
    assert.doesNotMatch(pdf, /^<< \/S \/Launch/m);
  });
});
