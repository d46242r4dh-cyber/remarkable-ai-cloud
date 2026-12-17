// Text descriptions of figures (Agent 2, P1c section D): used for plain-text output and as the
// accessible alternative. Built only from the validated spec, so a description never says more
// than the figure shows.
import { fmtValue, genotypeCounts, motionAsGraph, punnettGrid } from './draw.ts';
import type { Figure, GraphFigure } from './spec.ts';
import { NAMED_DIRECTIONS } from './spec.ts';

const unitOf = (u?: string) => (u === undefined || u === '' ? '' : ` (${u})`);
const MAX_POINTS_LISTED = 8;

function graphLines(g: GraphFigure): string[] {
  const out = [`Graph: ${g.y.label}${unitOf(g.y.unit)} against ${g.x.label}${unitOf(g.x.unit)}.`];
  for (const s of g.series) {
    const pts = s.points.slice(0, MAX_POINTS_LISTED).map(([x, y]) => `(${fmtValue(x)}, ${fmtValue(y)})`).join(', ');
    out.push(`${s.label}: ${s.points.length} point${s.points.length === 1 ? '' : 's'}${s.points.length > 0 ? `: ${pts}${s.points.length > MAX_POINTS_LISTED ? ', …' : ''}` : ''}`);
  }
  for (const m of g.marks ?? []) out.push(`Marked: ${m.label} at (${fmtValue(m.x)}, ${fmtValue(m.y)}).`);
  return out;
}

/** One line per fact, in reading order. */
export function describeFigure(f: Figure): string[] {
  switch (f.kind) {
    case 'graph': return graphLines(f);
    case 'motion-graph': return [`Motion graph of ${f.quantity}.`, ...graphLines(motionAsGraph(f)).slice(1)];
    case 'free-body': return [
      `Free-body diagram${f.object === undefined ? '' : ` of ${f.object}`}.`,
      ...f.forces.map((x) => {
        const deg = typeof x.direction === 'number' ? x.direction : NAMED_DIRECTIONS[x.direction]!;
        const dir = typeof x.direction === 'string' ? x.direction : `${fmtValue(deg)}° from the positive x direction`;
        return `${x.label}: ${dir}${x.magnitude === undefined ? '' : `, ${fmtValue(x.magnitude)}${x.unit === undefined ? '' : ` ${x.unit}`}`}.`;
      }),
    ];
    case 'vectors': {
      const out = [`Vector diagram${unitOf(f.unit)}.`, ...f.vectors.map((v) => `${v.label} = (${fmtValue(v.x)}, ${fmtValue(v.y)})${v.from === undefined ? '' : ` from (${fmtValue(v.from[0])}, ${fmtValue(v.from[1])})`}.`)];
      if (f.resultant !== undefined) out.push(`${f.resultant.label} (computed sum) = (${fmtValue(f.vectors.reduce((s, v) => s + v.x, 0))}, ${fmtValue(f.vectors.reduce((s, v) => s + v.y, 0))}).`);
      return out;
    }
    case 'circuit': return [
      'Circuit, one loop, in order:',
      ...f.elements.map((e, i) => {
        const one = (c: { type: string; label?: string; value?: number; unit?: string }) => `${c.type}${c.label === undefined ? '' : ` ${c.label}`}${c.value === undefined ? '' : ` ${fmtValue(c.value)} ${c.unit ?? ''}`.trimEnd()}`;
        return 'parallel' in e ? `${i + 1}. parallel: ${e.parallel.map((b) => b.map(one).join(' then ')).join(' | ')}` : `${i + 1}. ${one(e)}`;
      }),
    ];
    case 'punnett': {
      const grid = punnettGrid(f);
      return [
        `Punnett square: ${f.parent1.label ?? 'parent 1'} gametes ${f.parent1.gametes.join(', ')}; ${f.parent2.label ?? 'parent 2'} gametes ${f.parent2.gametes.join(', ')}.`,
        ...grid.map((row, i) => `${f.parent1.gametes[i]}: ${row.join(', ')}`),
        `Genotype counts: ${genotypeCounts(grid).map(([g, n]) => `${g} ${n}`).join(', ')}.`,
      ];
    }
    case 'process': return [`Process${f.cycle === true ? ' (cycle)' : ''}:`, ...f.steps.map((s, i) => `${i + 1}. ${s.label}${s.detail === undefined ? '' : `: ${s.detail}`}`)];
    case 'table': return [`Table: ${f.columns.join(' | ')}`, ...f.rows.map((r) => r.join(' | '))];
  }
}
