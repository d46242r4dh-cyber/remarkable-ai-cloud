// Figure adapter (Agent 2, P1c section D): turns what an answer section carries into checked
// figures, WITHOUT changing the shared contract.
//
// Today a section can carry `plots` (in the contract). Agent 3 can additionally attach structured
// figure specs as `figures` on a section object (contract proposal P-5: an optional
// `figures?: readonly unknown[]` on AnswerSection). Until that is approved, the field is read
// defensively as untrusted data and validated here; nothing else in the contract changes.
import type { AnswerSection } from '../../../contracts/index.ts';
import type { FigureCheck } from './spec.ts';
import { FIGURE_LIMITS, MAX_FIGURE_MAGNITUDE, validateFigure } from './spec.ts';

export const MAX_FIGURES_PER_SECTION = 6;

type Plot = NonNullable<AnswerSection['plots']>[number];

/** A contract plot as a graph figure: non-finite points are dropped and the drop is noted. */
export function plotAsFigure(plot: Plot): FigureCheck {
  const notes: string[] = [];
  let dropped = 0, truncated = false;
  const series = (Array.isArray(plot?.series) ? plot.series : []).slice(0, FIGURE_LIMITS.series).map((s) => {
    const all = Array.isArray(s?.points) ? s.points : [];
    if (all.length > FIGURE_LIMITS.points) truncated = true;
    const pts = all.slice(0, FIGURE_LIMITS.points).filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) <= MAX_FIGURE_MAGNITUDE && Math.abs(p[1]) <= MAX_FIGURE_MAGNITUDE);
    dropped += Math.min(all.length, FIGURE_LIMITS.points) - pts.length;
    return { label: typeof s?.label === 'string' && s.label.trim() !== '' ? s.label : 'series', points: pts };
  }).filter((s) => s.points.length > 0);
  if (dropped > 0) notes.push(`${dropped} point${dropped === 1 ? ' was' : 's were'} not finite or too large to draw and ${dropped === 1 ? 'is' : 'are'} not drawn.`);
  if (truncated) notes.push(`Only the first ${FIGURE_LIMITS.points} points of a series are drawn.`);
  if ((plot?.series?.length ?? 0) > FIGURE_LIMITS.series) notes.push(`Only the first ${FIGURE_LIMITS.series} series are drawn.`);
  const check = validateFigure({ kind: 'graph', title: plot?.title, x: { label: 'x' }, y: { label: 'y' }, series });
  return check.ok ? { ...check, notes: [...notes, ...check.notes] } : check;
}

/** All figures of a section: its plots first, then any structured figures (P-5), each validated. */
export function figuresFromSection(section: AnswerSection): FigureCheck[] {
  const out: FigureCheck[] = [];
  for (const p of section.plots ?? []) out.push(plotAsFigure(p));
  const extra = (section as { readonly figures?: unknown }).figures;
  if (extra !== undefined) {
    if (!Array.isArray(extra)) out.push({ ok: false, kind: 'unknown', title: 'Figure', problems: ['figures must be a list'] });
    else {
      for (const f of extra.slice(0, MAX_FIGURES_PER_SECTION)) out.push(validateFigure(f));
      if (extra.length > MAX_FIGURES_PER_SECTION) out.push({ ok: false, kind: 'unknown', title: 'Further figures', problems: [`only ${MAX_FIGURES_PER_SECTION} figures per section are drawn`] });
    }
  }
  return out;
}
