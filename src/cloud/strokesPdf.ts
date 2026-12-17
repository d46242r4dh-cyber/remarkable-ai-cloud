// Cloud bridge: draws handwritten pages (strokes read from the reMarkable cloud) as a small
// vector PDF, the same kind of file the tablet's USB export gives the live bridge's reader.
// Pure: no network, no rmapi-js. Only node:zlib.
import { deflateSync } from 'node:zlib';

export interface InkStroke {
  /** Points in page pixels, from the top left corner. */
  readonly points: readonly (readonly [number, number])[];
  /** Line width in page pixels. */
  readonly width: number;
  /** 0xRRGGBB */
  readonly rgb: number;
  /** Highlighter: drawn light and see-through under the ink. */
  readonly highlight?: boolean;
}

export interface InkPage {
  /** Page size in pixels (the reMarkable 2 screen is 1404 x 1872 at 226 dpi). */
  readonly width: number;
  readonly height: number;
  readonly strokes: readonly InkStroke[];
}

/** reMarkable screens are 226 pixels to the inch; PDF has 72 points to the inch. */
export const PX_TO_PT = 72 / 226;

const num = (n: number) => (Math.round(n * 100) / 100).toString();

function pageStream(page: InkPage): string {
  const s = PX_TO_PT;
  const h = page.height * s;
  const out: string[] = ['1 J 1 j'];
  // Highlights first, so the ink stays on top.
  const ordered = [...page.strokes.filter((k) => k.highlight), ...page.strokes.filter((k) => !k.highlight)];
  for (const k of ordered) {
    if (k.points.length === 0) continue;
    const r = ((k.rgb >> 16) & 255) / 255, g = ((k.rgb >> 8) & 255) / 255, b = (k.rgb & 255) / 255;
    // A highlight is drawn pale (mixed with white) since a plain PDF has no see-through without extra objects.
    const mix = (c: number) => num(k.highlight ? 1 - (1 - c) * 0.35 : c);
    out.push(`${mix(r)} ${mix(g)} ${mix(b)} RG ${num(Math.max(0.3, k.width * s))} w`);
    const [x0, y0] = k.points[0]!;
    const path = [`${num(x0 * s)} ${num(h - y0 * s)} m`];
    if (k.points.length === 1) path.push(`${num(x0 * s + 0.01)} ${num(h - y0 * s)} l`);
    for (let i = 1; i < k.points.length; i++) {
      const [x, y] = k.points[i]!;
      path.push(`${num(x * s)} ${num(h - y * s)} l`);
    }
    out.push(path.join(' '), 'S');
  }
  return out.join('\n');
}

/** A PDF with one page per InkPage, strokes as vector lines, streams compressed. */
export function inkPdf(pages: readonly InkPage[]): Uint8Array {
  const list = pages.length > 0 ? pages : [{ width: 1404, height: 1872, strokes: [] }];
  const chunks: Buffer[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (b: Buffer) => { chunks.push(b); length += b.length; };
  const obj = (n: number, body: Buffer | string, stream?: Buffer) => {
    offsets[n] = length;
    push(Buffer.from(`${n} 0 obj\n`));
    push(typeof body === 'string' ? Buffer.from(body) : body);
    if (stream) { push(Buffer.from('\nstream\n')); push(stream); push(Buffer.from('\nendstream')); }
    push(Buffer.from('\nendobj\n'));
  };
  push(Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'latin1'));
  const pageIds = list.map((_, i) => 3 + i * 2);
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Count ${list.length} /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] >>`);
  list.forEach((p, i) => {
    const id = pageIds[i]!;
    const w = num(p.width * PX_TO_PT), h = num(p.height * PX_TO_PT);
    obj(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << >> /Contents ${id + 1} 0 R >>`);
    const data = deflateSync(Buffer.from(pageStream(p), 'latin1'));
    obj(id + 1, `<< /Length ${data.length} /Filter /FlateDecode >>`, data);
  });
  const count = 3 + list.length * 2;
  const xref = length;
  const rows = ['xref', `0 ${count}`, '0000000000 65535 f '];
  for (let n = 1; n < count; n++) rows.push(`${String(offsets[n]).padStart(10, '0')} 00000 n `);
  push(Buffer.from(`${rows.join('\n')}\ntrailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`));
  return new Uint8Array(Buffer.concat(chunks));
}
