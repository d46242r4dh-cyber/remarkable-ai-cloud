// EXPERIMENTAL — Agent 11 synthetic .rmdoc writer (test fixture). Synthetic data only, built IN MEMORY; no archive is
// ever written to disk or committed. Layout per the community description (see nativeDocument.ts): <doc>.content
// (cPages or legacy pages), <doc>.metadata, <doc>/<page>.rm for pages with ink, optional page metadata, pagedata,
// thumbnails and background PDF. Options can break the format on purpose for refusal tests.
import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib';
import { writeRmV6, type WPage } from './rmV6Writer.ts';

export const SYN_DOC = '00000000-0000-4000-8000-0000000000d1';
/** Page ids 16 apart, so a one-digit change never lands on another listed page. */
export const synPage = (i: number) => `00000000-0000-4000-8000-0000000001${(i * 16).toString(16).padStart(2, '0')}`;

export interface ZEntry { name: string; data: Uint8Array; method?: 0 | 8; flags?: number; unixMode?: number; crc?: number; declaredSize?: number; localName?: string }

/** Minimal ZIP writer (central directory, no ZIP64). `prefix` zero bytes before the first entry, offsets adjusted. */
export function zipEntries(entries: readonly ZEntry[], prefix = 0): Uint8Array {
  const parts: Buffer[] = [Buffer.alloc(prefix)], central: Buffer[] = [];
  let offset = prefix;
  for (const e of entries) {
    const method = e.method ?? 8;
    const comp = method === 8 ? deflateRawSync(e.data) : Buffer.from(e.data);
    const crc = e.crc ?? crc32(e.data), size = e.declaredSize ?? e.data.length, flags = (e.flags ?? 0) | 0x800;
    const local = Buffer.from(e.localName ?? e.name, 'utf8'), name = Buffer.from(e.name, 'utf8');
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(flags, 6); h.writeUInt16LE(method, 8);
    h.writeUInt32LE(crc, 14); h.writeUInt32LE(comp.length, 18); h.writeUInt32LE(size, 22); h.writeUInt16LE(local.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(0x0314, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(flags, 8); c.writeUInt16LE(method, 10);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(size, 24); c.writeUInt16LE(name.length, 28);
    c.writeUInt32LE(((e.unixMode ?? 0o100644) << 16) >>> 0, 38); c.writeUInt32LE(offset, 42);
    parts.push(h, local, comp); central.push(c, name);
    offset += 30 + local.length + comp.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...parts, cd, end]));
}

export interface SynPageSpec { ink?: WPage; template?: string; deleted?: boolean; sourcePdfPage?: number }
export interface SynDocSpec { documentId?: string; pages: readonly SynPageSpec[]; legacy?: boolean; backgroundPdf?: boolean | Uint8Array; extras?: boolean; extraEntries?: readonly ZEntry[] }
export const PLACEHOLDER_PDF = new Uint8Array(Buffer.from('%PDF-1.7 synthetic placeholder'));

/** Builds a synthetic document. Page i has id synPage(i); page order in .content is the array order. */
export function buildRmdoc(spec: SynDocSpec): { documentId: string; bytes: Uint8Array; entries: ZEntry[] } {
  const doc = spec.documentId ?? SYN_DOC;
  const ids = spec.pages.map((_, i) => synPage(i));
  const content = spec.legacy === true
    ? { fileType: 'notebook', pages: ids.filter((_, i) => spec.pages[i]!.deleted !== true) }
    : { fileType: 'notebook', formatVersion: 2, cPages: { pages: spec.pages.map((p, i) => ({
        id: ids[i], idx: { timestamp: '1:2', value: `b${String.fromCharCode(97 + i)}` },
        ...(p.template !== undefined ? { template: { timestamp: '1:1', value: p.template } } : {}),
        ...(p.sourcePdfPage !== undefined ? { redir: { timestamp: '1:1', value: p.sourcePdfPage } } : {}),
        ...(p.deleted === true ? { deleted: { timestamp: '1:3', value: 1 } } : {}),
      })) } };
  const entries: ZEntry[] = [
    { name: `${doc}.content`, data: Buffer.from(JSON.stringify(content)) },
    { name: `${doc}.metadata`, data: Buffer.from(JSON.stringify({ type: 'DocumentType', visibleName: 'synthetic' })) },
  ];
  spec.pages.forEach((p, i) => { if (p.ink !== undefined) entries.push({ name: `${doc}/${ids[i]}.rm`, data: writeRmV6(p.ink) }); });
  if (spec.backgroundPdf !== undefined && spec.backgroundPdf !== false) entries.push({ name: `${doc}.pdf`, data: spec.backgroundPdf === true ? PLACEHOLDER_PDF : spec.backgroundPdf });
  if (spec.extras === true) {
    entries.push({ name: `${doc}.pagedata`, data: Buffer.from(spec.pages.map((p) => p.template ?? 'Blank').join('\n')) });
    entries.push({ name: `${doc}/${ids[0]}-metadata.json`, data: Buffer.from('{"layers":[{"name":"Layer 1"}]}') });
    entries.push({ name: `${doc}.thumbnails/${ids[0]}.png`, data: Buffer.from([0x89, 0x50, 0x4e, 0x47]) });
  }
  entries.push(...(spec.extraEntries ?? []));
  return { documentId: doc, bytes: zipEntries(entries), entries };
}

/** Node's raw inflate with an output limit, as the reader requires (test side only). */
export const nodeInflate = (data: Uint8Array, maxOutput: number): Uint8Array => new Uint8Array(inflateRawSync(data, { maxOutputLength: maxOutput }));
