// Agent 8 (R8.2 Part D): write the SYNTHETIC raster fixtures as image files for local use.
// Usage: node benchmarks/agent8/raster-export.ts <output-dir> [--pgm]
// The output directory must be OUTSIDE this repository: images are binary and are never
// committed (the privacy scan rejects binary files). No network access.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RASTER_FIXTURES } from './strokes/rasterFixtures.ts';
import { toPGM, toPNG } from './strokes/raster.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

if (import.meta.main) {
  const dir = process.argv[2];
  const pgm = process.argv.includes('--pgm');
  if (dir === undefined) { console.error('usage: raster-export.ts <output-dir outside the repository> [--pgm]'); process.exitCode = 2; }
  else {
    const out = resolve(dir);
    const rel = relative(ROOT, out);
    if (rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))) { console.error('refusing: output directory is inside the repository'); process.exitCode = 1; }
    else {
      mkdirSync(out, { recursive: true });
      for (const f of RASTER_FIXTURES) {
        const img = f.build();
        writeFileSync(join(out, `${f.id}.${pgm ? 'pgm' : 'png'}`), pgm ? toPGM(img) : toPNG(img));
      }
      console.log(`wrote ${RASTER_FIXTURES.length} synthetic images to ${out}`);
    }
  }
}
