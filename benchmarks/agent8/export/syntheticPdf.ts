// Agent 8 (R8.3 Part I): builds SYNTHETIC PDFs in memory for tests. Nothing is written to disk or committed.
// The PDFs contain only invented strokes, rectangles, a 2x2 grey image and the placeholder text "SYNTHETIC".
// They are structural test inputs, not imitations of any device's export.

import { deflateSync } from 'node:zlib';

export interface SynthPage {
  readonly content: string;
  readonly mediaBox?: readonly number[] | string;
  readonly rotate?: number | string;
  readonly image?: boolean;
  readonly deflate?: boolean;
  /** Omit the /Contents entry. */
  readonly noContents?: boolean;
}

export interface SynthPdfOptions {
  readonly countOverride?: number;
  readonly brokenKidRef?: boolean;
  readonly cycle?: boolean;
  readonly truncateAt?: number;
  readonly inheritMediaBox?: readonly number[];
  readonly inheritRotate?: number;
  readonly unsupportedFilter?: boolean;
  readonly corruptDeflate?: boolean;
  /** R8.4: add one /Type /Page object (100 x 100) that no /Kids array references, as observed in E2. */
  readonly orphanPage?: boolean;
  /** R8.4: emit the font and image objects as empty dictionaries (E2 had no fonts and no images). */
  readonly noFontOrImage?: boolean;
}

/** R8.4: page size observed in E2 (one synthetic one-page notebook). Other notebook types are NOT assumed to match. */
export const E2_PAGE: readonly number[] = [0, 0, 445, 594];

/**
 * R8.4: content made of filled outline polygons in the E2 style (q, colour, m/l ... h, f*, Q per shape), straight
 * segments only. Each ring is a closed polygon in PDF points. Invented geometry only.
 */
export function filledOutlineContent(shapes: readonly (readonly (readonly [number, number])[][])[], evenOdd = true): string {
  const f = (v: number) => (Math.round(v * 1000) / 1000).toString();
  return shapes.map((rings) => `q 0 0 0 RG 0 0 0 rg ${rings.map((r) => `${r.map(([x, y], i) => `${f(x)} ${f(y)} ${i === 0 ? 'm' : 'l'}`).join(' ')} h`).join(' ')} ${evenOdd ? 'f*' : 'f'} Q`).join('\n');
}

export const VECTOR = '0.2 w 100 700 m 140 720 l 180 690 l S 100 650 m 160 650 l S';
export const TEXT = 'BT /F1 12 Tf 72 720 Td (SYNTHETIC) Tj ET';
export const IMAGE = 'q 200 0 0 200 100 400 cm /Im1 Do Q';

/** reMarkable-like page aspect (1404 x 1872 px at 226 dpi is about 447 x 596 pt). Used only as a plausible size. */
export const RM_LIKE: readonly number[] = [0, 0, 447.3, 596.4];

export function buildPdf(pages: readonly SynthPage[], opt: SynthPdfOptions = {}): Uint8Array {
  const parts: (string | Uint8Array)[] = [];
  const offsets: number[] = [];
  let pos = 0;
  const emit = (x: string | Uint8Array) => { parts.push(x); pos += typeof x === 'string' ? Buffer.byteLength(x, 'latin1') : x.length; };
  const obj = (n: number, body: string, stream?: Uint8Array) => {
    offsets[n] = pos;
    if (stream === undefined) { emit(`${n} 0 obj\n${body}\nendobj\n`); return; }
    emit(`${n} 0 obj\n${body}\nstream\n`); emit(stream); emit('\nendstream\nendobj\n');
  };
  emit('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n');
  // 1 catalog, 2 pages root, 3 font, 4 image, then per page: page obj, content obj
  const kids = pages.map((_, i) => 5 + i * 2);
  const kidRefs = kids.map((k) => `${k} 0 R`);
  if (opt.brokenKidRef) kidRefs.push('999 0 R');
  if (opt.cycle) kidRefs.push('2 0 R');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  const inh = `${opt.inheritMediaBox ? ` /MediaBox [${opt.inheritMediaBox.join(' ')}]` : ''}${opt.inheritRotate !== undefined ? ` /Rotate ${opt.inheritRotate}` : ''}`;
  obj(2, `<< /Type /Pages /Kids [${kidRefs.join(' ')}] /Count ${opt.countOverride ?? pages.length}${inh} >>`);
  if (opt.noFontOrImage) { obj(3, '<< >>'); obj(4, '<< >>'); } else {
    obj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
    const img = new Uint8Array([0x40, 0x80, 0xc0, 0xff]);
    obj(4, `<< /Type /XObject /Subtype /Image /Width 2 /Height 2 /ColorSpace /DeviceGray /BitsPerComponent 8 /Length ${img.length} >>`, img);
  }
  pages.forEach((p, i) => {
    const n = kids[i]!;
    const mb = p.mediaBox === undefined ? (opt.inheritMediaBox ? '' : ` /MediaBox [${RM_LIKE.join(' ')}]`) : typeof p.mediaBox === 'string' ? ` /MediaBox ${p.mediaBox}` : ` /MediaBox [${p.mediaBox.join(' ')}]`;
    const rot = p.rotate === undefined ? '' : ` /Rotate ${p.rotate}`;
    const res = opt.noFontOrImage ? ' /Resources << >>' : ` /Resources << /Font << /F1 3 0 R >>${p.image ? ' /XObject << /Im1 4 0 R >>' : ''} >>`;
    obj(n, `<< /Type /Page /Parent 2 0 R${mb}${rot}${res}${p.noContents ? '' : ` /Contents ${n + 1} 0 R`} >>`);
    let data: Uint8Array = Buffer.from(p.content, 'latin1');
    let filter = '';
    if (opt.unsupportedFilter) filter = ' /Filter /LZWDecode';
    else if (p.deflate) { data = opt.corruptDeflate ? Buffer.from('not deflate data', 'latin1') : deflateSync(data); filter = ' /Filter /FlateDecode'; }
    obj(n + 1, `<< /Length ${data.length}${filter} >>`, data);
  });
  let count = 5 + pages.length * 2;
  if (opt.orphanPage) obj(count++, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] >>');
  const xref = pos;
  let table = `xref\n0 ${count}\n0000000000 65535 f \n`;
  for (let i = 1; i < count; i++) table += `${String(offsets[i] ?? 0).padStart(10, '0')} 00000 n \n`;
  emit(`${table}trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const all = Buffer.concat(parts.map((x) => (typeof x === 'string' ? Buffer.from(x, 'latin1') : Buffer.from(x))));
  return opt.truncateAt !== undefined ? all.subarray(0, opt.truncateAt) : all;
}
