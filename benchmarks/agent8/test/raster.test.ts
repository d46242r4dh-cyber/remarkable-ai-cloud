// Agent 8 (R8.2 Part D): tests for the synthetic raster fixtures. No network, no binaries written to the repo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { inflateSync } from 'node:zlib';
import { RASTER_FIXTURES, rasterManifest } from '../strokes/rasterFixtures.ts';
import { blank, crop, crc32, drawStrokes, erase, fingerprint, rotate, stats, toPGM, toPNG, MAX_PIXELS } from '../strokes/raster.ts';
import { renderText } from '../strokes/render.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..', '..');
const byId = (id: string) => { const f = RASTER_FIXTURES.find((x) => x.id === id); assert.ok(f, id); return f; };

test('raster fixtures: ids are unique and every fixture is labelled synthetic in the manifest', () => {
  const ids = RASTER_FIXTURES.map((f) => f.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.length >= 20);
  const m = rasterManifest();
  assert.equal(m.meta['synthetic'], true);
  assert.match(String(m.meta['notice']), /SYNTHETIC/);
  assert.match(String(m.meta['notice']), /NOT human handwriting/);
});

test('raster fixtures: rendering is deterministic and matches the committed manifest', () => {
  const committed = JSON.parse(readFileSync(join(ROOT, 'tests/fixtures/agent8/raster-manifest.json'), 'utf8')) as { fixtures: { id: string; fingerprint: string }[] };
  const fresh = rasterManifest().fixtures;
  assert.deepEqual(committed.fixtures.map((f) => [f.id, f.fingerprint]), fresh.map((f) => [f.id, f.fingerprint]));
  for (const f of RASTER_FIXTURES.slice(0, 4)) assert.equal(fingerprint(f.build()), fingerprint(f.build()));
});

test('raster fixtures: every image has ink, and regions lie inside the page', () => {
  for (const f of RASTER_FIXTURES) {
    const img = f.build();
    assert.ok(img.width * img.height <= MAX_PIXELS);
    const s = stats(img, 230);
    assert.ok(s.minIntensity < 230, `${f.id} has no visible ink`);
    for (const r of f.regions) {
      assert.ok(r.box.width > 0 && r.box.height > 0, `${f.id}/${r.id}`);
      assert.ok(r.box.x >= 0 && r.box.y >= 0 && r.box.x + r.box.width <= 1404 && r.box.y + r.box.height <= 1872, `${f.id}/${r.id} outside page`);
    }
  }
});

test('raster fixtures: low contrast keeps all pixels light; thick ink darkens more than thin', () => {
  const low = stats(byId('rf-low-contrast').build());
  assert.ok(low.minIntensity >= 180, `min ${low.minIntensity}`);
  assert.equal(stats(byId('rf-low-contrast').build()).darkPixels, 0);
  assert.ok(stats(byId('rf-width-thick').build()).darkPixels > stats(byId('rf-width-thin').build()).darkPixels);
});

test('raster fixtures: partial erasure removes ink without touching the kept letters', () => {
  const erased = byId('rf-erased-partial').build();
  const lined = byId('rf-erased-partial');
  // Rebuild the unerased ink and the ink of the letters that must survive, with the same ink style.
  const full = blank(erased.width, erased.height);
  drawStrokes(full, renderText('LOCK AI', 120, 300, { capHeight: 48 }).strokes, lined.ink);
  const keep = blank(erased.width, erased.height);
  drawStrokes(keep, renderText('LOCK A', 120, 300, { capHeight: 48 }).strokes, lined.ink);
  const dark = (g: { data: Uint8Array }, i: number) => g.data[i]! < 128;
  let keptLost = 0, removed = 0;
  for (let i = 0; i < erased.data.length; i++) {
    if (dark(keep, i) && !dark(erased, i)) keptLost++;
    if (dark(full, i) && !dark(keep, i) && !dark(erased, i)) removed++;
  }
  assert.equal(keptLost, 0, 'eraser must not remove ink belonging to LOCK A');
  assert.ok(removed > 0);
  assert.equal(lined.commandEligible, false);
});

test('raster primitives: erase restores the template, rotate and crop behave', () => {
  const g = blank(40, 40);
  drawStrokes(g, [{ points: [{ x: 10, y: 40 }, { x: 70, y: 40 }] }], { width: 3, ink: 0, scale: 0.5 });
  assert.ok(stats(g).darkPixels > 0);
  erase(g, [{ points: [{ x: 0, y: 40 }, { x: 80, y: 40 }] }], { width: 8, ink: 0, scale: 0.5 }, { kind: 'none', spacing: 10, gray: 200 });
  assert.equal(stats(g).darkPixels, 0);
  assert.equal(stats(g).minIntensity, 255);
  const r = byId('rf-rotated-90').build();
  assert.notEqual(fingerprint(r), fingerprint(byId('rf-width-thin').build()));
  const c = crop(blank(30, 20), 5, 5, 10, 8);
  assert.equal(c.width, 10); assert.equal(c.height, 8);
  const r0 = rotate(g, 0);
  assert.equal(fingerprint(r0), fingerprint(g));
  assert.throws(() => blank(5000, 5000));
});

test('raster encoders: PNG structure, CRCs and pixel data are valid; PGM header carries the synthetic notice', () => {
  const img = byId('rf-mixed').build();
  const png = toPNG(img);
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  let off = 8; const types: string[] = []; const idat: Uint8Array[] = []; let text = '';
  while (off < png.length) {
    const len = view.getUint32(off); const type = String.fromCharCode(...png.subarray(off + 4, off + 8));
    const body = png.subarray(off + 8, off + 8 + len);
    assert.equal(view.getUint32(off + 8 + len), crc32(png.subarray(off + 4, off + 8 + len)), `CRC ${type}`);
    types.push(type);
    if (type === 'IDAT') idat.push(body);
    if (type === 'tEXt') text += Buffer.from(body).toString('latin1');
    off += 12 + len;
  }
  assert.equal(types[0], 'IHDR'); assert.equal(types.at(-1), 'IEND');
  assert.match(text, /SYNTHETIC/);
  const raw = inflateSync(Buffer.concat(idat));
  assert.equal(raw.length, img.height * (img.width + 1));
  for (let y = 0; y < img.height; y += 97) {
    assert.equal(raw[y * (img.width + 1)], 0);
    assert.deepEqual([...raw.subarray(y * (img.width + 1) + 1, (y + 1) * (img.width + 1))], [...img.data.subarray(y * img.width, (y + 1) * img.width)]);
  }
  const pgm = Buffer.from(toPGM(img));
  const header = pgm.subarray(0, 200).toString('latin1');
  assert.match(header, /^P5\n# SYNTHETIC/);
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
});

test('raster export: refuses a directory inside the repository and writes outside it', () => {
  const script = join(ROOT, 'benchmarks/agent8/raster-export.ts');
  const inside = spawnSync(process.execPath, [script, join(ROOT, 'tmp-raster-should-not-exist')], { encoding: 'utf8' });
  assert.equal(inside.status, 1);
  assert.match(inside.stderr, /refusing/);
  const dir = mkdtempSync(join(tmpdir(), 'agent8-raster-'));
  try {
    const ok = spawnSync(process.execPath, [script, dir, '--pgm'], { encoding: 'utf8' });
    assert.equal(ok.status, 0, ok.stderr);
    assert.equal(readdirSync(dir).filter((n) => n.endsWith('.pgm')).length, RASTER_FIXTURES.length);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
