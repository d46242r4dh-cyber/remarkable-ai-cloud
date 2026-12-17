// Agent 8 (R8.5): runs ANOTHER agent's region classifier and command detector (Agent 2's `classifyRegions` and
// `detectCommands`) on synthetic command words, plain and crossed out. The code is imported from an isolated scratch
// worktree whose path is given on the command line. Nothing there is modified.
//   git worktree add --detach <scratch>/wt-a2 origin/<agent-2-branch>
//   node benchmarks/agent8/pipeline/crossCheckRegions.ts <scratch>/wt-a2/src
// Oracle readings isolate segmentation from recognition: the largest region reads as the command word at 0.95, and
// any other region reads "-". Geometric font, synthetic only. This is not handwriting accuracy.

import { renderText, decorate, boundsOf, type SynthStroke } from '../strokes/render.ts';

export const WORDS = ['ANSWER', 'LOCK AI', 'UNLOCK AI'] as const;
/** Cap heights in page units (226 DPI): about 4, 5.4 and 7.2 mm. */
export const SIZES = [36, 48, 64] as const;
export const STYLES: readonly { readonly jitter: number; readonly seed: number }[] = [
  { jitter: 0, seed: 1 }, ...[1, 2, 3, 4, 5].flatMap((seed) => [{ jitter: 0.8, seed }, { jitter: 1.5, seed }]),
];
export const STRIKES = ['strike', 'x-over', 'scribble'] as const;

interface Reg { readonly kind: string; readonly strokes: readonly number[]; readonly bbox: { readonly x: number; readonly y: number; readonly width: number; readonly height: number } }
export type Classify = (strokes: readonly SynthStroke[]) => readonly Reg[];
export type Detect = (r: { readonly pageIndex: number; readonly blocks: readonly { kind: string; content: string; confidence: number; bbox: Reg['bbox'] }[] }) => { readonly commands: readonly unknown[] };

export interface RegionCheck {
  readonly plain: { readonly cases: number; readonly notDetected: readonly string[] };
  /** Per strike style: cases, and the cases with any letter stroke outside a 'struck' region (with the region kinds). */
  readonly struck: Readonly<Record<(typeof STRIKES)[number], { readonly cases: number; readonly notFullyStruck: readonly string[] }>>;
}

export function checkRegions(classify: Classify, detect: Detect): RegionCheck {
  const notDetected: string[] = [];
  const struck = Object.fromEntries(STRIKES.map((d) => [d, { cases: 0, notFullyStruck: [] as string[] }])) as Record<(typeof STRIKES)[number], { cases: number; notFullyStruck: string[] }>;
  let cases = 0;
  for (const word of WORDS) for (const cap of SIZES) for (const st of STYLES) {
    const base = renderText(word, 300, 600, { capHeight: cap, ...st }).strokes;
    const id = `${word}@${cap}/j${st.jitter}s${st.seed}`;
    cases++;
    const regions = classify(base);
    const main = regions.reduce((a, r) => (r.strokes.length > a.strokes.length ? r : a));
    const blocks = regions.map((r) => ({ kind: 'text', content: r === main ? word : '-', confidence: 0.95, bbox: r.bbox }));
    if (detect({ pageIndex: 0, blocks }).commands.length !== 1) notDetected.push(`${id}: ${regions.length} regions`);
    for (const d of STRIKES) {
      const rs = classify([...base, ...decorate(boundsOf(base), d)]);
      const outside = rs.filter((r) => r.kind !== 'struck').flatMap((r) => r.strokes.filter((i) => i < base.length)).length;
      struck[d].cases++;
      if (outside > 0) struck[d].notFullyStruck.push(`${id}: ${outside}/${base.length} letter strokes outside a struck region (${rs.map((r) => r.kind).join(',')})`);
    }
  }
  return { plain: { cases, notDetected }, struck };
}

if (import.meta.main) {
  const dir = process.argv[2];
  if (dir === undefined) { console.error('usage: crossCheckRegions.ts <worktree>/src'); process.exit(2); }
  const { classifyRegions } = await import(`${dir}/recognition/regions.ts`);
  const { detectCommands } = await import(`${dir}/activation/commands.ts`);
  const r = checkRegions((s) => classifyRegions(s), (x) => detectCommands(x));
  const summary = {
    plainNotDetected: `${r.plain.notDetected.length}/${r.plain.cases}`,
    ...Object.fromEntries(STRIKES.map((d) => [`${d}NotFullyStruck`, `${r.struck[d].notFullyStruck.length}/${r.struck[d].cases}`])),
  };
  console.log(JSON.stringify({ notice: 'SYNTHETIC geometric font; oracle readings; segmentation only.', summary, detail: r }, null, 1));
}
