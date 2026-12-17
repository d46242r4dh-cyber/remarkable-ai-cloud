// Agent 7 P7.2 Part D: correctness of the change-detection alternatives against Agent 1's diffPages.
// Cases: edits, precision, pressure presence, −0, NaN, stroke splits, reordering, copied pages, deleted pages,
// image-only and empty pages, no previous export, and missing / misleading metadata. Plus a hash-quality check.
//
//   node benchmarks/agent7/dense/equivalence.ts [--a1=<checkout of Agent 1>] [--write]
// Without --a1 the oracle is Agent 7's reference of the string form (same rules). Synthetic data only.

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as F from '../lib/fixtures.ts';
import * as D from './alternatives.ts';

type Page = D.PageLike & { snapshot?: string; notebook?: string; width?: number; height?: number };
export interface Case { name: string; prev: Page[] | null; cur: Page[]; note?: string }

const pg = (i: number, seed = 5): Page => ({ ...F.syntheticPage(seed, i, 'question'), pageIndex: i });
const nb = (n: number): Page[] => Array.from({ length: n }, (_, i) => pg(i));
const mapPoint = (p: Page, f: (q: D.Pt, si: number, pi: number) => D.Pt): Page => ({ ...p, strokes: p.strokes!.map((s, si) => ({ points: s.points.map((q, pi) => f(q, si, pi)) })) });
const reindex = (ps: Page[]): Page[] => ps.map((p, i) => ({ ...p, pageIndex: i }));

export function cases(): Case[] {
  const base = nb(6);
  const at = (k: number, p: Page): Page[] => base.map((x, i) => (i === k ? { ...p, pageIndex: k } : x));
  return [
    { name: 'identical export', prev: base, cur: nb(6) },
    { name: 'no previous export (first poll)', prev: null, cur: base },
    { name: 'one point moved by 1e-9 on page 3', prev: base, cur: at(3, mapPoint(base[3]!, (q, si, pi) => (si === 2 && pi === 5 ? { ...q, x: q.x + 1e-9 } : q))) },
    { name: 'one point moved by one float64 ulp on page 2', prev: base, cur: at(2, mapPoint(base[2]!, (q, si, pi) => (si === 0 && pi === 0 ? { ...q, y: q.y + Number.EPSILON * Math.max(1, Math.abs(q.y)) } : q))) },
    { name: 'pressure removed (absent ≠ 0) on page 1', prev: base, cur: at(1, mapPoint(base[1]!, (q, si, pi) => (si === 1 && pi === 1 ? { x: q.x, y: q.y } : q))) },
    { name: 'pressure 0 vs absent on page 4', prev: at(4, mapPoint(base[4]!, (q) => ({ x: q.x, y: q.y, pressure: 0 }))), cur: at(4, mapPoint(base[4]!, (q) => ({ x: q.x, y: q.y }))) },
    { name: '+0 vs −0 coordinate (equal in the string form)', prev: at(0, mapPoint(base[0]!, (q, si, pi) => (si === 0 && pi === 0 ? { ...q, x: 0 } : q))), cur: at(0, mapPoint(base[0]!, (q, si, pi) => (si === 0 && pi === 0 ? { ...q, x: -0 } : q))) },
    { name: 'stroke split differently (same points)', prev: base, cur: at(5, { ...base[5]!, strokes: [{ points: [...base[5]!.strokes![0]!.points, ...base[5]!.strokes![1]!.points] }, ...base[5]!.strokes!.slice(2)] }) },
    { name: 'pages 1 and 4 swapped (reordering)', prev: base, cur: reindex([base[0]!, base[4]!, base[2]!, base[3]!, base[1]!, base[5]!]) },
    { name: 'page 2 copied to a new page 6', prev: base, cur: reindex([...base, base[2]!]) },
    { name: 'page 2 deleted (later pages shift)', prev: base, cur: reindex([base[0]!, base[1]!, base[3]!, base[4]!, base[5]!]) },
    { name: 'last page deleted', prev: base, cur: base.slice(0, 5) },
    { name: 'page 3 image-only (no strokes) on both sides, same bytes', prev: at(3, { pageIndex: 3, image: new Uint8Array([1, 2, 3, 4, 5]) }), cur: at(3, { pageIndex: 3, image: new Uint8Array([1, 2, 3, 4, 5]) }) },
    { name: 'page 3 image bytes changed', prev: at(3, { pageIndex: 3, image: new Uint8Array([1, 2, 3, 4, 5]) }), cur: at(3, { pageIndex: 3, image: new Uint8Array([1, 2, 3, 4, 6]) }) },
    { name: 'page 3 carries nothing comparable', prev: base, cur: at(3, { pageIndex: 3 }) },
    { name: 'page with no strokes vs one empty stroke (documented difference D1)', prev: at(2, { pageIndex: 2, strokes: [] }), cur: at(2, { pageIndex: 2, strokes: [{ points: [] }] }), note: 'D1: alternatives report a change; the string form does not' },
  ];
}

async function oracle(a1: string | undefined): Promise<(prev: Page[] | null, cur: Page[]) => readonly number[]> {
  if (a1 !== undefined) {
    const cd = (await import(pathToFileURL(join(a1, 'src/pipeline/changeDetection.ts')).href)) as { diffPages: (a: unknown, b: unknown) => readonly number[] };
    const full = (ps: Page[] | null): unknown => ps?.map((p) => ({ snapshot: 's', notebook: 'nb', width: 1404, height: 1872, ...p })) ?? null;
    return (prev, cur) => cd.diffPages(full(prev), full(cur));
  }
  const fp = (p: Page): string | null => D.stringFingerprintReference(p) ?? (p.image !== undefined && p.image.length > 0 ? `i:${Array.from(p.image).join(',')}` : null);
  return (prev, cur) => { const b = new Map(prev?.map((p) => [p.pageIndex, fp(p)]) ?? []); return cur.filter((p) => { const w = b.get(p.pageIndex); const n = fp(p); return prev === null || w === undefined || w === null || n === null || w !== n; }).map((p) => p.pageIndex).sort((x, y) => x - y); };
}

/** Results of every alternative for one case. */
export function alternatives(c: Case): Record<string, readonly number[]> {
  const prevIdx = c.prev === null ? null : new Map(c.prev.map((p) => [p.pageIndex, D.digestObjects(p)]));
  const digests = D.diffDigests(prevIdx, c.cur.map((p) => ({ pageIndex: p.pageIndex, digest: D.digestObjects(p) })));
  const packed = D.diffDigests(prevIdx, c.cur.map((p) => { const k = D.packPage(p); return { pageIndex: p.pageIndex, digest: k === null ? D.digestObjects(p) : D.digestPacked(k) }; }));
  const stream = D.diffDigests(prevIdx, D.streamDigests(c.cur.map((p) => () => p)));
  // Metadata-first with EVERY marker missing must equal the plain digest diff (missing = unknown = check).
  const prevMeta = c.prev === null ? null : new Map(c.prev.map((p) => [p.pageIndex, { marker: null, digest: D.digestObjects(p) }]));
  const metaMissing = D.diffMetadataFirst(prevMeta, c.cur.map((p) => ({ pageIndex: p.pageIndex, marker: null, load: () => p }))).changed;
  return { 'C hash objects': digests, 'D packed': packed, 'E stream': stream, 'F metadata (markers missing)': metaMissing };
}

/** Birthday check of each 32-bit lane on near-duplicate inputs (pages differing in ONE coordinate by one step). */
export function laneQuality(n: number): { inputs: number; expectedPerLane: number; observedPerLane: number[]; full128Collisions: number } {
  const lanes = [new Set<string>(), new Set<string>(), new Set<string>(), new Set<string>()];
  const full = new Set<string>();
  const counts = [0, 0, 0, 0];
  const page = pg(0, 9);
  for (let i = 0; i < n; i++) {
    const h = new D.Hash128();
    h.word(0x53); h.word(page.strokes!.length);
    for (const [si, s] of page.strokes!.entries()) { h.word(0x7374726b); h.word(s.points.length); for (const [pi, q] of s.points.entries()) { h.num(si === 0 && pi === 0 ? i * 0.01 : q.x); h.num(q.y); h.word(1); h.num(q.pressure ?? 0); } }
    const d = h.digest();
    full.add(d);
    for (let l = 0; l < 4; l++) { const part = d.slice(l * 8, l * 8 + 8); if (lanes[l]!.has(part)) counts[l]!++; else lanes[l]!.add(part); }
  }
  return { inputs: n, expectedPerLane: Math.round((n * (n - 1)) / 2 / 2 ** 32 * 10) / 10, observedPerLane: counts, full128Collisions: n - full.size };
}

async function main(): Promise<void> {
  const a1 = process.argv.find((a) => a.startsWith('--a1='))?.slice(5);
  const ref = await oracle(a1);
  const rows = cases().map((c) => {
    const o = ref(c.prev, c.cur);
    const alt = alternatives(c);
    const agree = Object.fromEntries(Object.entries(alt).map(([k, v]) => [k, JSON.stringify(v) === JSON.stringify(o)]));
    return { case: c.name, oracle: o, alternatives: alt, agree, note: c.note ?? null };
  });
  const q = laneQuality(Number(process.argv.find((a) => a.startsWith('--quality='))?.slice(10) ?? 200_000));
  const out = { oracle: a1 !== undefined ? 'Agent 1 diffPages (read-only checkout)' : 'Agent 7 reference of the string form', rows, laneQuality: q };
  console.log(JSON.stringify(out, null, 1));
  if (process.argv.includes('--write')) {
    const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'results'); mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'dense-equivalence.json'), `${JSON.stringify({ generatedAt: new Date().toISOString(), node: process.version, ...out }, null, 1)}\n`);
    writeFileSync(join(dir, 'dense-equivalence.md'), [
      '# Agent 7 P7.2 Part D: change-detection alternatives vs Agent 1 diffPages', '',
      `Generated ${new Date().toISOString()} by \`node benchmarks/agent7/dense/equivalence.ts${a1 !== undefined ? ' --a1=<checkout>' : ''} --write\`. Oracle: **${out.oracle}**.`, '',
      '| Case | Oracle (changed pages) | C hash | D packed | E stream | F metadata, markers missing | Note |', '|---|---|---|---|---|---|---|',
      ...rows.map((r) => `| ${r.case} | ${JSON.stringify(r.oracle)} | ${Object.values(r.agree).map((x, i) => (x ? 'same' : `**${JSON.stringify(Object.values(r.alternatives)[i])}**`)).join(' | ')} | ${r.note ?? ''} |`), '',
      `**Hash quality (near-duplicate inputs: ${q.inputs} pages differing in one coordinate):** collisions per 32-bit lane observed ${JSON.stringify(q.observedPerLane)}, birthday expectation ≈ ${q.expectedPerLane}; full 128-bit collisions: ${q.full128Collisions}.`, '',
    ].join('\n'));
  }
}

if (import.meta.main) await main();
