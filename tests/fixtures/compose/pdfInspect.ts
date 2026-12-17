/**
 * Test-side inspector for PDFs produced by Agent 2's renderer (P1e, section G). The renderer writes
 * uncompressed ASCII content streams, so this reads them directly. It measures, per page:
 * the extent of every text run (with the renderer's own width tables), every path point after
 * the current transformation matrix, and every colour operator. Used to prove the absence of
 * clipping, overflow and non-grayscale output without a viewer. Not a general PDF parser.
 */
import { charWidth } from '../../../src/output/compose/pdf/fonts.ts';
import type { FontId } from '../../../src/output/compose/pdf/fonts.ts';

export interface InspectedPage {
  readonly width: number;
  readonly height: number;
  /** Bounding box of all ink (text extents and path points), or null for an empty page. */
  readonly ink: { minX: number; minY: number; maxX: number; maxY: number } | null;
  readonly textRuns: number;
  /** Colour operators other than DeviceGray (rg, RG, k, K, cs, CS, sc, scn, SC, SCN). */
  readonly colourOps: readonly string[];
  /** Gray levels used (g and G operands). */
  readonly grays: ReadonlySet<number>;
  /** Text shown with zero or negative font size, or NaN coordinates (renderer bugs). */
  readonly invalid: readonly string[];
}

const FONT_BY_RESOURCE: Readonly<Record<string, FontId>> = { F1: 'regular', F2: 'bold', F3: 'italic', F4: 'mono', F5: 'symbol' };

function unescape(s: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (c !== '\\') { out.push(c.charCodeAt(0)); continue; }
    const n = s[++i]!;
    if (/[0-7]/.test(n)) { let o = n; while (o.length < 3 && /[0-7]/.test(s[i + 1] ?? '')) o += s[++i]; out.push(parseInt(o, 8)); continue; }
    out.push(({ n: 10, r: 13, t: 9, b: 8, f: 12 } as Record<string, number>)[n] ?? n.charCodeAt(0));
  }
  return out;
}

type M = [number, number, number, number, number, number];
const mul = (a: M, b: M): M => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
const apply = (m: M, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

function inspectStream(stream: string, width: number, height: number): InspectedPage {
  let ctm: M = [1, 0, 0, 1, 0, 0];
  const stack: M[] = [];
  let tm: M = [1, 0, 0, 1, 0, 0];
  let tlm: M = [1, 0, 0, 1, 0, 0]; // text LINE matrix: Td is relative to it, not to advances
  let font: FontId = 'regular', size = 12, scale = 1, rise = 0;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const colourOps: string[] = [], invalid: string[] = [];
  const grays = new Set<number>();
  let runs = 0;
  const mark = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) { invalid.push('non-finite coordinate'); return; }
    minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  };
  const tokens = stream.match(/\((?:\\.|[^\\)])*\)|\[[^\]]*\]|\/[A-Za-z0-9]+|-?\d*\.?\d+(?:e-?\d+)?|[A-Za-z*'"]+/g) ?? [];
  const ops: string[] = [];
  for (const t of tokens) {
    if (/^[A-Za-z*'"]+$/.test(t) && !/^\//.test(t)) {
      const n = (k: number) => Number(ops[ops.length - k]);
      switch (t) {
        case 'q': stack.push(ctm); break;
        case 'Q': ctm = stack.pop() ?? [1, 0, 0, 1, 0, 0]; break;
        case 'cm': ctm = mul([n(6), n(5), n(4), n(3), n(2), n(1)], ctm); break;
        case 'BT': tm = [1, 0, 0, 1, 0, 0]; tlm = tm; break;
        case 'Td': tlm = mul([1, 0, 0, 1, n(2), n(1)], tlm); tm = tlm; break;
        case 'Tm': tlm = [n(6), n(5), n(4), n(3), n(2), n(1)]; tm = tlm; break;
        case 'Tf': { font = FONT_BY_RESOURCE[ops[ops.length - 2]!.slice(1)] ?? 'regular'; size = n(1); if (!(size > 0)) invalid.push(`font size ${size}`); break; }
        case 'Tz': scale = n(1) / 100; break;
        case 'Ts': rise = n(1); break;
        case 'Tj': {
          const lit = ops[ops.length - 1]!;
          const codes = unescape(lit.slice(1, -1));
          const w = codes.reduce((a, c) => a + charWidth(font, c), 0) / 1000 * size * scale;
          const m = mul(tm, ctm);
          mark(...apply(m, 0, rise - 0.25 * size));
          mark(...apply(m, w, rise + 0.8 * size));
          tm = mul([1, 0, 0, 1, w, 0], tm);
          runs++;
          break;
        }
        case 'm': case 'l': mark(...apply(ctm, n(2), n(1))); break;
        case 'c': mark(...apply(ctm, n(6), n(5))); mark(...apply(ctm, n(4), n(3))); mark(...apply(ctm, n(2), n(1))); break;
        case 're': { const [x, y, w, h] = [n(4), n(3), n(2), n(1)]; mark(...apply(ctm, x, y)); mark(...apply(ctm, x + w, y + h)); break; }
        case 'g': case 'G': grays.add(n(1)); break;
        case 'rg': case 'RG': case 'k': case 'K': case 'cs': case 'CS': case 'sc': case 'scn': case 'SC': case 'SCN': colourOps.push(t); break;
        default: break;
      }
      ops.length = 0;
    } else ops.push(t);
  }
  return { width, height, ink: minX === Infinity ? null : { minX, minY, maxX, maxY }, textRuns: runs, colourOps, grays, invalid };
}

/** Pages of a PDF from this renderer, in order. */
export function inspectPdf(bytes: Uint8Array): InspectedPage[] {
  const s = Buffer.from(bytes).toString('latin1');
  const objects = new Map<number, string>();
  for (const m of s.matchAll(/(\d+) 0 obj\s*([\s\S]*?)endobj/g)) objects.set(Number(m[1]), m[2]!);
  const kids = /\/Kids \[([^\]]*)\]/.exec(s)?.[1]?.match(/\d+(?= 0 R)/g)?.map(Number) ?? [];
  return kids.map((id) => {
    const page = objects.get(id) ?? '';
    const box = /\/MediaBox \[([^\]]*)\]/.exec(page)![1]!.trim().split(/\s+/).map(Number);
    const contents = Number(/\/Contents (\d+) 0 R/.exec(page)![1]);
    const obj = objects.get(contents) ?? '';
    const stream = obj.slice(obj.indexOf('stream') + 6, obj.lastIndexOf('endstream'));
    return inspectStream(stream, box[2]! - box[0]!, box[3]! - box[1]!);
  });
}
