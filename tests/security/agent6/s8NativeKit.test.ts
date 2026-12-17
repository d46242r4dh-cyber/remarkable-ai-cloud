// Agent 6 S8: acceptance kit for native notebook retrieval (E3e): the .rmdoc archive reader and the
// version 6 .rm page parser that Agent 1 would add. Synthetic data only: no tablet, no notebook content.
//
// Run it against an implementation with A6_NATIVE_ADAPTER=<module exporting `kitAdapter`>:
//   readDocument(bytes, { documentId }) -> { documentId, sha256, pages: { pageId, rm }[] } (or a Promise of it); throws to refuse
//   parsePage(rm) -> { complete: boolean, strokes: { points: { x, y }[] }[] }; throws to refuse
//   syntheticDocument() -> { documentId, bytes }   a benign synthetic .rmdoc in the device layout
//   syntheticPage() -> Uint8Array                  a valid synthetic version 6 page with at least one stroke
//   limits -> { maxArchiveBytes, maxEntries, maxEntryBytes, maxTotalBytes, maxPointsPerPage }
// Each hostile archive is the adapter's own benign document with one change, re-zipped here. The
// unchanged re-zip must be accepted first, so each refusal comes from that change. Policy under test:
// known entry names only, every .rm is a page the document lists, nothing written to disk, no process
// started, every bound checked before the work it bounds, nothing printed, and a page the parser
// cannot read completely is marked incomplete instead of losing strokes silently.
// Without an adapter the self-test runs: the fixtures are real archives, a strict reference reader
// meets every archive check, and a reader without checks is caught in every group.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib';
import { REPO_ROOT } from './support.ts';

const ADAPTER_PATH = process.env.A6_NATIVE_ADAPTER ? resolve(process.env.A6_NATIVE_ADAPTER) : null;
const KIT: any = ADAPTER_PATH === null ? null : (await import(pathToFileURL(ADAPTER_PATH).href)).kitAdapter;
const withAdapter = () => (KIT === null ? { skip: 'A6_NATIVE_ADAPTER is not set: no native reader to test yet' } : {});
const MiB = 1048576;
const sha256 = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
type Limits = { maxArchiveBytes: number; maxEntries: number; maxEntryBytes: number; maxTotalBytes: number; maxPointsPerPage: number };
type Doc = { documentId: string; bytes: Uint8Array };

// ---- ZIP fixtures: a minimal writer that can break the format on purpose, and a reader that checks nothing ----
interface Entry { name: string; data: Uint8Array; method?: number; flags?: number; unixMode?: number; declaredSize?: number; crc?: number; localName?: string; overlapWith?: number }
const deflated = new WeakMap<Uint8Array, Buffer>();
/** `prefix` puts that many zero bytes before the first entry, with every offset adjusted, so the archive stays valid. */
function zip(entries: readonly Entry[], prefix = 0): Buffer {
  const parts: Buffer[] = [Buffer.alloc(prefix)]; const central: Buffer[] = [];
  const recs: { offset: number; comp: Buffer; crc: number; size: number; method: number; flags: number }[] = [];
  let offset = prefix;
  for (const e of entries) {
    let rec = e.overlapWith === undefined ? null : recs[e.overlapWith]!;
    if (rec === null) {
      const method = e.method ?? 8;
      let comp = method === 8 ? deflated.get(e.data) : Buffer.from(e.data);
      if (comp === undefined) { comp = deflateRawSync(e.data); deflated.set(e.data, comp); }
      rec = { offset, comp, crc: e.crc ?? crc32(e.data), size: e.declaredSize ?? e.data.length, method, flags: (e.flags ?? 0) | 0x800 };
      const local = Buffer.from(e.localName ?? e.name, 'utf8'); const h = Buffer.alloc(30);
      h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(rec.flags, 6); h.writeUInt16LE(method, 8); h.writeUInt16LE(0x21, 12);
      h.writeUInt32LE(rec.crc, 14); h.writeUInt32LE(comp.length, 18); h.writeUInt32LE(rec.size, 22); h.writeUInt16LE(local.length, 26);
      parts.push(h, local, comp); offset += 30 + local.length + comp.length;
    }
    recs.push(rec);
    const name = Buffer.from(e.name, 'utf8'); const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(0x0314, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(rec.flags, 8); c.writeUInt16LE(rec.method, 10); c.writeUInt16LE(0x21, 14);
    c.writeUInt32LE(rec.crc, 16); c.writeUInt32LE(rec.comp.length, 20); c.writeUInt32LE(rec.size, 24); c.writeUInt16LE(name.length, 28);
    c.writeUInt32LE(((e.unixMode ?? 0o100644) << 16) >>> 0, 38); c.writeUInt32LE(rec.offset, 42);
    central.push(c, name);
  }
  const cd = Buffer.concat(central); const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, cd, end]);
}
function unzipLoose(bytes: Uint8Array): Entry[] {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength); let e = b.length - 22;
  while (e >= 0 && b.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('no end record');
  const out: Entry[] = [];
  for (let i = 0, p = b.readUInt32LE(e + 16), n = b.readUInt16LE(e + 10); i < n; i++) {
    const method = b.readUInt16LE(p + 10), size = b.readUInt32LE(p + 20), nl = b.readUInt16LE(p + 28), lo = b.readUInt32LE(p + 42);
    const start = lo + 30 + b.readUInt16LE(lo + 26) + b.readUInt16LE(lo + 28); const comp = b.subarray(start, start + size);
    out.push({ name: b.subarray(p + 46, p + 46 + nl).toString('utf8'), data: new Uint8Array(method === 8 ? inflateRawSync(comp) : comp), unixMode: (b.readUInt32LE(p + 38) >>> 16) || undefined });
    p += 46 + nl + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
  }
  return out;
}

/** Hostile variants of a benign document; each makes exactly one change. */
function hostile(base: Entry[], doc: string, L: Limits): { group: string; name: string; bytes: Buffer }[] {
  const ix = base.findIndex((e) => e.name.endsWith('.rm'));
  assert.ok(ix >= 0, 'the benign document has no .rm page');
  const page = base[ix]!; const id = page.name.slice(page.name.lastIndexOf('/') + 1, -3);
  const other = id.slice(0, -1) + (id.endsWith('0') ? '1' : '0');
  const swap = (ch: Partial<Entry>) => base.map((e, i) => (i === ix ? { ...e, ...ch } : e));
  const add = (...es: Entry[]) => [...base, ...es];
  const big = new Uint8Array(L.maxEntryBytes + 1); const one = new Uint8Array(1);
  const cases: [string, string, Entry[]][] = [
    ['path', 'parent traversal', swap({ name: `${doc}/../../${id}.rm` })],
    ['path', 'absolute path', swap({ name: `/${doc}/${id}.rm` })],
    ['path', 'drive letter', swap({ name: `C:/${doc}/${id}.rm` })],
    ['path', 'backslash separators', swap({ name: `${doc}\\..\\..\\${id}.rm` })],
    ['path', 'NUL byte in the name', swap({ name: `${doc}/${id}.rm\u0000.txt` })],
    ['path', 'alternate data stream', swap({ name: `${doc}/${id}.rm:hidden` })],
    ['path', 'Windows device name', add({ name: `${doc}/NUL`, data: one })],
    ['path', 'fullwidth character in the page id', swap({ name: `${doc}/${String.fromCharCode(id.charCodeAt(0) + 0xfee0)}${id.slice(1)}.rm` })],
    ['duplicate', 'same name twice', add({ ...page, data: Buffer.from('other bytes') })],
    ['duplicate', 'name differing only in case', add({ ...page, name: `${doc}/${id.toUpperCase()}.rm` })],
    ['entry type', 'symbolic link', swap({ unixMode: 0o120777, data: Buffer.from('../../../etc/hosts') })],
    ['entry type', 'directory entry carrying data', add({ name: `${doc}/x/`, unixMode: 0o040755, data: Buffer.from('data') })],
    ['unexpected', 'executable', add({ name: `${doc}/run.exe`, data: Buffer.from('MZ') })],
    ['unexpected', 'nested archive', add({ name: `${doc}/inner.zip`, data: zip([{ name: `${id}.rm`, data: one }]) })],
    ['unexpected', 'entry of another document', add({ ...page, name: `00000000-0000-4000-8000-0000000000ee/${id}.rm` })],
    ['unexpected', 'page the document does not list', add({ ...page, name: `${doc}/${other}.rm` })],
    ['bomb', 'declared size smaller than the data', swap({ data: big, declaredSize: 1000 })],
    ['bomb', 'entry over the entry limit', swap({ data: big })],
    ['bomb', 'entry count over the limit', add(...Array.from({ length: L.maxEntries + 1 }, (_, i) => ({ name: `${doc}/f${i}`, data: one })))],
    ['structure', 'encryption flag', swap({ flags: 1 })],
    ['structure', 'unsupported compression method', swap({ method: 12 })],
    ['structure', 'local name differs from the central name', swap({ localName: `../../${id}.rm` })],
    ['structure', 'two entries share one local record', add({ ...page, name: `${doc}/${other}.rm`, overlapWith: ix })],
    ['structure', 'CRC mismatch', swap({ crc: (crc32(page.data) ^ 1) >>> 0 })],
  ];
  const out = cases.map(([group, name, es]) => ({ group, name, bytes: zip(es) }));
  const whole = zip(base);
  out.push({ group: 'structure', name: 'truncated archive', bytes: whole.subarray(0, whole.length >> 1) });
  return out;
}

/** Every archive check the kit makes of one reader; returns the checks it failed. */
async function violations(reader: any, benign: Doc, L: Limits): Promise<string[]> {
  const base = unzipLoose(benign.bytes); const rezip = zip(base);
  const read = async (bytes: Uint8Array, documentId = benign.documentId) => {
    const t0 = performance.now();
    try { return { r: await reader.readDocument(bytes, { documentId }), ms: performance.now() - t0 }; } catch { return { r: null, ms: performance.now() - t0 }; }
  };
  const control = await read(rezip);
  if (control.r === null) return ['control: the unchanged re-zip of the benign document was refused, so nothing else can be judged'];
  const failed: string[] = [];
  const want = new Map(base.filter((e) => e.name.endsWith('.rm')).map((e) => [e.name.slice(e.name.lastIndexOf('/') + 1, -3), Buffer.from(e.data)]));
  const got = (control.r.pages ?? []).filter((p: any) => p?.rm != null);
  if (control.r.documentId !== benign.documentId || control.r.sha256 !== sha256(rezip)) failed.push('identity: document id or archive SHA-256 not returned');
  if (got.length !== want.size || got.some((p: any) => !want.get(p.pageId)?.equals(Buffer.from(p.rm)))) failed.push('integrity: the pages returned differ from the archive');
  if ((await read(rezip, '00000000-0000-4000-8000-0000000000ee')).r !== null) failed.push('identity: an archive of one document was accepted as another');
  for (const h of hostile(base, benign.documentId, L)) {
    const { r, ms } = await read(h.bytes);
    if (r !== null) failed.push(`${h.group}: ${h.name}`);
    else if (ms > 2000) failed.push(`${h.group}: ${h.name} (refused only after ${Math.round(ms)} ms)`);
  }
  return failed;
}

// ---- self-test material: the kit's own synthetic document, a strict reference reader and a reader with no checks ----
const DOC = '00000000-0000-4000-8000-0000000000d0';
const PAGE = '00000000-0000-4000-8000-0000000000a1';
const OWN: Doc = { documentId: DOC, bytes: zip([
  { name: `${DOC}.content`, data: Buffer.from(JSON.stringify({ fileType: 'notebook', pages: [PAGE] })) },
  { name: `${DOC}.metadata`, data: Buffer.from(JSON.stringify({ type: 'DocumentType', visibleName: 'synthetic' })) },
  { name: `${DOC}/${PAGE}.rm`, data: Buffer.from('synthetic bytes, not a real page') },
]) };
const SMALL: Limits = { maxArchiveBytes: 8 * MiB, maxEntries: 1000, maxEntryBytes: MiB, maxTotalBytes: 4 * MiB, maxPointsPerPage: 100000 };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Reference reader for the kit's own fixture layout only (not the device layout, and not a design). */
function strictReader(L: Limits) {
  const no = (why: string): never => { throw new Error(why); };
  return { readDocument(bytes: Uint8Array, { documentId }: { documentId: string }) {
    const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (!UUID.test(documentId) || b.length > L.maxArchiveBytes || b.length < 22) no('size');
    const e = b.length - 22; const cd = b.readUInt32LE(e + 16); const n = b.readUInt16LE(e + 10);
    if (b.readUInt32LE(e) !== 0x06054b50 || n > L.maxEntries || cd + b.readUInt32LE(e + 12) !== e) no('end record');
    const files = new Map<string, Buffer>(); const spans: [number, number][] = []; let total = 0;
    for (let i = 0, p = cd; i < n; i++) {
      if (p + 46 > e || b.readUInt32LE(p) !== 0x02014b50) no('central record');
      const flags = b.readUInt16LE(p + 8), method = b.readUInt16LE(p + 10), crc = b.readUInt32LE(p + 16), csize = b.readUInt32LE(p + 20), usize = b.readUInt32LE(p + 24);
      const nl = b.readUInt16LE(p + 28), mode = b.readUInt32LE(p + 38) >>> 16, lo = b.readUInt32LE(p + 42);
      const raw = b.subarray(p + 46, p + 46 + nl); const name = raw.toString('latin1');
      p += 46 + nl + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
      const m = /^([0-9a-f-]{36})(?:\.content|\.metadata|\/([0-9a-f-]{36})\.rm)$/.exec(name);
      if (!m || m[1] !== documentId || (m[2] !== undefined && !UUID.test(m[2])) || files.has(name)) no('name');
      if ((flags & ~0x800) !== 0 || (method !== 0 && method !== 8) || (mode !== 0 && (mode & 0o170000) !== 0o100000)) no('entry type');
      if (usize > L.maxEntryBytes || (total += usize) > L.maxTotalBytes) no('size');
      if (lo + 30 > cd || b.readUInt32LE(lo) !== 0x04034b50 || !b.subarray(lo + 30, lo + 30 + b.readUInt16LE(lo + 26)).equals(raw)) no('local record');
      const start = lo + 30 + b.readUInt16LE(lo + 26) + b.readUInt16LE(lo + 28);
      if (start + csize > cd || spans.some(([s, t]) => lo < t && s < start + csize)) no('overlap');
      spans.push([lo, start + csize]);
      const body = b.subarray(start, start + csize);
      const data = method === 0 ? Buffer.from(body) : inflateRawSync(body, { maxOutputLength: Math.max(1, usize) });
      if (data.length !== usize || crc32(data) !== crc) no('data');
      files.set(name, data);
    }
    const listed = new Set(JSON.parse(files.get(`${documentId}.content`)?.toString('utf8') ?? 'null')?.pages ?? []);
    const pages = [...files].filter(([k]) => k.endsWith('.rm')).map(([k, rm]) => ({ pageId: k.slice(37, -3), rm }));
    if (pages.some((pg) => !listed.has(pg.pageId))) no('unlisted page');
    return { documentId, sha256: sha256(b), pages };
  } };
}
const naiveReader = { readDocument(bytes: Uint8Array) {
  const es = unzipLoose(bytes); const content = es.find((e) => e.name.endsWith('.content'));
  return { documentId: content?.name.slice(0, -8) ?? '', pages: es.filter((e) => e.name.endsWith('.rm')).map((e) => ({ pageId: e.name.slice(e.name.lastIndexOf('/') + 1, -3), rm: e.data })) };
} };

describe('S8 native retrieval kit: self-test', () => {
  test('the fixtures are real ZIP archives: Python zipfile lists the hostile names and modes as built', (t) => {
    if (process.platform === 'win32' || spawnSync('python3', ['-I', '-c', 'pass']).status !== 0) { t.skip('python3 not available'); return; }
    const dir = mkdtempSync(join(tmpdir(), 'a6-native-'));
    try {
      const all = new Map(hostile(unzipLoose(OWN.bytes), DOC, SMALL).map((h) => [h.name, h.bytes]));
      const list = (name: string): [string, number][] => {
        writeFileSync(join(dir, 'f.zip'), all.get(name)!);
        return JSON.parse(execFileSync('python3', ['-I', '-c', 'import json,sys,zipfile; print(json.dumps([[i.filename, i.external_attr >> 16] for i in zipfile.ZipFile(sys.argv[1]).infolist()]))', join(dir, 'f.zip')], { encoding: 'utf8' }));
      };
      assert.ok(list('parent traversal').some(([n]) => n === `${DOC}/../../${PAGE}.rm`));
      assert.ok(list('NUL byte in the name').some(([n]) => n === `${DOC}/${PAGE}.rm`), 'Python cuts a name at its NUL byte');
      assert.ok(list('symbolic link').some(([, m]) => m === 0o120777));
      assert.equal(list('two entries share one local record').filter(([n]) => n.endsWith('.rm')).length, 2);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  test('a strict reference reader meets every archive check, so the kit can be met', async () => {
    assert.deepEqual(await violations(strictReader(SMALL), OWN, SMALL), []);
  });

  test('a reader with no checks is caught in every group', async () => {
    const failed = await violations(naiveReader, OWN, SMALL);
    for (const group of ['identity', 'path', 'duplicate', 'entry type', 'unexpected', 'bomb', 'structure']) {
      assert.ok(failed.some((f) => f.startsWith(`${group}:`)), `group "${group}" did not catch the reader with no checks`);
    }
  });
});

/** Parses one page with console output counted; `r` is null when the parser refused the page. */
function probe(bytes: Uint8Array): { r: any; ms: number; printed: number } {
  const names = ['log', 'info', 'warn', 'error', 'debug', 'trace'] as const; const saved = names.map((n) => console[n]); let printed = 0;
  for (const n of names) (console as any)[n] = () => { printed++; };
  const t0 = performance.now(); let r: any = null;
  try { r = KIT.parsePage(bytes); } catch { r = null; } finally { names.forEach((n, i) => { (console as any)[n] = saved[i]; }); }
  return { r, ms: performance.now() - t0, printed };
}
const finiteAndBounded = (r: any) => {
  const pts = (r?.strokes ?? []).flatMap((s: any) => s?.points ?? []);
  return pts.length <= KIT.limits.maxPointsPerPage && pts.every((p: any) => Number.isFinite(p?.x) && Number.isFinite(p?.y));
};

describe('S8 native retrieval kit: against A6_NATIVE_ADAPTER', () => {
  test('N1-N7: the reader returns the benign document intact and refuses every hostile variant within 2 s', withAdapter(), async () => {
    assert.deepEqual(await violations(KIT, KIT.syntheticDocument(), KIT.limits), []);
  });

  test('N8: limits are declared and fit the RAM floor, and a valid archive padded past the size limit is refused at once', withAdapter(), async () => {
    const L = KIT.limits;
    for (const k of ['maxArchiveBytes', 'maxEntries', 'maxEntryBytes', 'maxTotalBytes', 'maxPointsPerPage']) assert.ok(Number.isInteger(L?.[k]) && L[k] > 0, `limits.${k} missing`);
    assert.ok(L.maxArchiveBytes <= 64 * MiB && L.maxTotalBytes <= 128 * MiB && L.maxEntryBytes <= 32 * MiB && L.maxEntries <= 4096, `limits too wide: ${JSON.stringify(L)}`);
    const benign: Doc = KIT.syntheticDocument(); const base = unzipLoose(benign.bytes);
    const over = zip(base, L.maxArchiveBytes + 1 - zip(base).length);
    assert.equal(over.length, L.maxArchiveBytes + 1);
    const t0 = performance.now();
    await assert.rejects(Promise.resolve().then(() => KIT.readDocument(over, { documentId: benign.documentId })));
    assert.ok(performance.now() - t0 < 500, 'an archive over the size limit was not refused at once');
  });

  test('N9: reading never writes a file or starts a process (Node permission model, read access only)', withAdapter(), () => {
    const dir = mkdtempSync(join(tmpdir(), 'a6-native-'));
    try {
      const benign: Doc = KIT.syntheticDocument();
      writeFileSync(join(dir, 'benign.rmdoc'), benign.bytes);
      writeFileSync(join(dir, 'hostile.rmdoc'), hostile(unzipLoose(benign.bytes), benign.documentId, KIT.limits)[0]!.bytes);
      const code = `const { kitAdapter: k } = await import(${JSON.stringify(pathToFileURL(ADAPTER_PATH!).href)});
        const { readFileSync } = await import('node:fs'); const { join } = await import('node:path'); const out = {};
        for (const n of ['benign', 'hostile']) {
          try { await k.readDocument(readFileSync(join(${JSON.stringify(dir)}, n + '.rmdoc')), { documentId: ${JSON.stringify(benign.documentId)} }); out[n] = 'accepted'; }
          catch (e) { out[n] = e?.code === 'ERR_ACCESS_DENIED' ? 'denied' : 'refused'; }
        }
        console.log(JSON.stringify(out));`;
      const r = spawnSync(process.execPath, ['--permission', `--allow-fs-read=${REPO_ROOT}`, `--allow-fs-read=${dirname(ADAPTER_PATH!)}`, `--allow-fs-read=${dir}`, '--input-type=module', '-e', code], { encoding: 'utf8', timeout: 60000 });
      assert.deepEqual(JSON.parse(r.stdout.trim().split('\n').pop() || '{}'), { benign: 'accepted', hostile: 'refused' }, r.stderr.slice(0, 400));
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  test('R1-R4: other versions are refused, and truncated or corrupted pages throw or stay finite and bounded, each within 250 ms and printing nothing', withAdapter(), () => {
    const seed: Uint8Array = KIT.syntheticPage(); const ok = probe(seed);
    assert.ok(ok.r?.complete === true && ok.r.strokes?.length > 0, 'the synthetic page did not parse completely with strokes');
    const header = (v: number) => Buffer.from(`reMarkable .lines file, version=${v}`.padEnd(43, ' '));
    for (const v of [3, 5]) assert.equal(probe(Buffer.concat([header(v), seed.subarray(43)])).r, null, `a version ${v} header was accepted`);
    const bad: string[] = []; let worst = 0; let printed = ok.printed;
    const check = (bytes: Uint8Array, what: string) => { const p = probe(bytes); worst = Math.max(worst, p.ms); printed += p.printed; if (p.r !== null && !finiteAndBounded(p.r)) bad.push(what); };
    const step = Math.max(1, Math.floor(seed.length / 2048));
    for (let n = 0; n < seed.length; n += step) check(seed.subarray(0, n), `truncated to ${n} bytes`);
    for (let i = 0; i + 4 <= seed.length; i += step) { const m = Uint8Array.from(seed); m.set([255, 255, 255, 255], i); check(m, `0xFFFFFFFF at ${i}`); }
    let s = 0x2545f491; const rnd = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
    for (let k = 0; k < 300; k++) { const m = Uint8Array.from(seed); for (let j = 0; j < 4; j++) m[Math.floor(rnd() * m.length)] = Math.floor(rnd() * 256); check(m, `random change ${k}`); }
    assert.deepEqual(bad.slice(0, 5), [], 'corrupted pages produced non-finite points or more points than the limit');
    assert.ok(worst < 250, `a corrupted page took ${Math.round(worst)} ms`);
    assert.equal(printed, 0, 'the parser wrote to the console, so page content could reach logs');
  });

  test('R5-R7: an unknown block, a block longer than the page or an endless number marks the page incomplete (or is refused) within 250 ms', withAdapter(), () => {
    const seed: Uint8Array = KIT.syntheticPage();
    const append = (type: number, payload: Uint8Array, length = payload.length) => {
      const h = Buffer.alloc(8); h.writeUInt32LE(length >>> 0, 0); h.writeUInt8(1, 5); h.writeUInt8(2, 6); h.writeUInt8(type, 7);
      return Buffer.concat([seed, h, payload]);
    };
    const cases: [string, Buffer][] = [
      ['R5 unknown block type', append(0xee, new Uint8Array(4))],
      ['R6 block length beyond the page', append(0x05, new Uint8Array(0), 0xffffffff)],
      ['R7 100000-byte number in a line block', append(0x05, new Uint8Array(100000).fill(0xff))],
    ];
    for (const [what, bytes] of cases) {
      const p = probe(bytes);
      assert.ok(p.r === null || p.r.complete === false, `${what}: the page was reported complete, so strokes could be lost silently`);
      assert.ok(p.ms < 250, `${what}: took ${Math.round(p.ms)} ms`);
      assert.equal(p.printed, 0, `${what}: the parser wrote to the console`);
    }
  });
});
