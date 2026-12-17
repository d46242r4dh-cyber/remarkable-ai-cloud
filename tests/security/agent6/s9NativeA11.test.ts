// Agent 6 S9: Agent 11's prototype native reader (readNativeDocument + assessNativeDocument) against hostile but
// well-formed archives. Synthetic data only, built by Agent 6's own writer (nativeSynth.ts); inflated with Node's
// zlib under the reader's own output bound. Each archive is read in a child process so memory and time are measured
// without disturbing this test process.
//
// Requirement (S9-NR2, S9-NR2b, S9-NR2c, S9-NR2d): any archive under the download cap is refused, or read and assessed within
// 300 MB of memory and in seconds; a page over a budget is unreadable (ANSWER suspended), never read in part.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadOptional, needs, repoPath } from './support.ts';
import { SYN_DOC, sparseBytes, synPage, synRmdoc } from './nativeSynth.ts';

const DOC_MOD = 'prototypes/agent11/nativeDocument.ts';
const ASSESS_MOD = 'prototypes/agent11/nativeActivation.ts';
const FILES = [DOC_MOD, ASSESS_MOD];
const MiB = 1048576;
const DOWNLOAD_CAP = 32 * MiB;
const FLOOR_MB = 300;

interface Run { refused?: string; pages?: { status: string; strokes: number; reasons: string[] }[]; complete?: boolean; growthMb?: number; ms?: number; killed?: boolean }

/** Reads and assesses `bytes` with Agent 11's reader in a child process; `limitMs` kills it. */
function readInChild(bytes: Uint8Array, limitMs: number): Run {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'a6-a11-'));
  try {
    const file = path.join(dir, 'hostile.rmdoc');
    fs.writeFileSync(file, bytes);
    const script = `import fs from 'node:fs'; import zlib from 'node:zlib';
      import { readNativeDocument } from ${JSON.stringify(repoPath(DOC_MOD))};
      import { assessNativeDocument } from ${JSON.stringify(repoPath(ASSESS_MOD))};
      const inflate = (d, max) => new Uint8Array(zlib.inflateRawSync(d, { maxOutputLength: max }));
      const b = new Uint8Array(fs.readFileSync(${JSON.stringify(file)}));
      const base = process.memoryUsage().rss, t0 = performance.now(); let r;
      try {
        const doc = readNativeDocument(b, { documentId: ${JSON.stringify(SYN_DOC)}, inflate });
        const a = assessNativeDocument(doc); globalThis.keep = [doc, a];
        r = { pages: a.pages.map((p) => ({ status: p.status, strokes: p.strokes, reasons: [...p.reasons] })), complete: a.complete };
      } catch (e) { r = { refused: String(e?.code ?? e?.name) }; }
      r.ms = Math.round(performance.now() - t0);
      r.growthMb = Math.round((process.resourceUsage().maxRSS * 1024 - base) / 1048576);
      console.log(JSON.stringify(r));`;
    const out = spawnSync(process.execPath, ['--max-old-space-size=4096', '--input-type=module', '-e', script], { encoding: 'utf8', timeout: limitMs });
    if (out.status === null) return { killed: true };
    const last = out.stdout.trim().split('\n').pop() ?? '';
    assert.ok(last.startsWith('{'), `the reader's child process failed: ${out.stderr.slice(-400)}`);
    return JSON.parse(last) as Run;
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

/** Refused outright, or every page that was not read completely is unreadable (never cut short) and the document is incomplete. */
function failsClosedOrReadsWhole(r: Run, strokesPerPage: number) {
  if (r.refused !== undefined) return;
  for (const p of r.pages!) {
    if (p.status === 'unreadable' || p.status === 'missing') continue;
    assert.equal(p.strokes, strokesPerPage, `a page was read in part: ${p.strokes} of ${strokesPerPage} strokes`);
  }
  if (r.pages!.some((p) => p.status === 'unreadable')) assert.equal(r.complete, false, 'a document with an unreadable page must be incomplete (ANSWER suspended)');
}

const DOC: any = await loadOptional(DOC_MOD);
const RM: any = await loadOptional('prototypes/agent11/nativeNotebook.ts');
const LIMITS: any = DOC?.RMDOC_LIMITS ?? null;
/** Blocks nativeSynth.ts writes on every page before its content (0x09, 0x00, 0x0a, 0x01, 0x02, 0x04). */
const HEADER_BLOCKS = 6;
/**
 * The worst archive the reader accepts under its published limits: the stroke and point budgets on one page, the rest
 * of the block budget as deleted-item markers (split at the per-page block limit), the page-byte budget filled with
 * padding pages, then a background PDF and thumbnails at the entry cap up to the total cap.
 */
function atPublishedBudgets(): { bytes: Uint8Array; pages: number } {
  const L = LIMITS!, perPageBlocks = RM.RM_LIMITS.maxBlocks - HEADER_BLOCKS - 16;
  const strokes = L.maxDocumentLines, points = Math.floor(Math.min(L.maxDocumentPoints, RM.RM_LIMITS.maxPoints) / strokes);
  const pages = [synPage({ strokes, points })];
  let markers = L.maxDocumentBlocks - (HEADER_BLOCKS + strokes) - 100;   // 100 blocks kept for the padding pages
  while (markers > HEADER_BLOCKS + 16) { const n = Math.min(perPageBlocks, markers - HEADER_BLOCKS); pages.push(synPage({ tombstones: n })); markers -= n + HEADER_BLOCKS; }
  let left = L.maxDocumentPageBytes - pages.reduce((n, p) => n + p.length, 0) - 256 * 1024;
  while (left > 64 * 1024) { const n = Math.min(left, L.maxPageBytes - MiB); pages.push(synPage({ unknownBytes: n })); left -= n + 1024; }
  const extras: { name: string; data: Uint8Array }[] = [];
  let room = L.maxTotalBytes - L.maxDocumentPageBytes - 2 * MiB;
  for (const [i, name] of ['{doc}.pdf', '{doc}.thumbnails/00000000-0000-4000-8000-0000000000f1.png', '{doc}.thumbnails/00000000-0000-4000-8000-0000000000f2.png'].entries()) {
    const n = Math.min(L.maxEntryBytes, room);
    if (n < MiB) break;
    extras.push({ name, data: sparseBytes(n, 200, 3 + i) }); room -= n;
  }
  return { bytes: synRmdoc(pages, extras), pages: pages.length };
}

describe('S9 native reader (Agent 11 prototype): memory and time on hostile, well-formed archives', () => {
  const shapes = [
    ['8 pages of 50,000 one-point strokes', 8, 50_000, 1],
    ['8 pages of 25,000 one-point strokes (each page at the per-document stroke budget)', 8, 25_000, 1],
    ['4 pages of 475 strokes of 1,000 points (1.9 million points, under the earlier 2 million cap)', 4, 475, 1_000],
  ] as const;
  for (const [label, count, strokes, points] of shapes) {
    test(`S9-NR2b: ${label} is refused, or read within 300 MB and never in part (independently verified fixed at Agent 11 0419e1b; failed at 17570f8)`, needs(...FILES), () => {
      const bytes = synRmdoc(Array.from({ length: count }, () => synPage({ strokes, points })));
      assert.ok(bytes.length < DOWNLOAD_CAP);
      const r = readInChild(bytes, 120_000);
      assert.ok(r.killed !== true, 'the reader did not finish within 120 s');
      assert.ok(r.refused !== undefined || r.growthMb! <= FLOOR_MB, `accepted, and reading took ${r.growthMb} MB (the 300 MB floor cannot be kept)`);
      failsClosedOrReadsWhole(r, strokes);
    });
  }

  // S9-NR2d and S9-NR2c are built from the reader's own published limits (RMDOC_LIMITS, RM_LIMITS), so they test the
  // worst archive it accepts at every version: a lower budget must not let either test pass by refusing everything.
  test('S9-NR2d: the worst archive inside every published per-document budget (all pages read, a background PDF and thumbnails up to the total cap) is read within 300 MB (independently verified fixed at Agent 11 ed3462d; failed at 6a7e16b)', needs(...FILES), () => {
    // At 6a7e16b (25,000 strokes, 500,000 points, 250,000 blocks, 48 MiB of pages; every entry held): +420 MB.
    // At ed3462d (12,000 strokes of 33 points, 27,888 markers, 24 MiB of pages, 96 MiB of PDF and thumbnails released
    // one at a time; a 2.6 MB download): +181 MB in 1.3 s. Mutations caught: the old budgets (+379 MB), the old block
    // budget alone (+354 MB). Each alone within the floor: the old line and point budgets (+198 MB), every entry kept
    // (+222 MB), the old page-byte budget (+236 MB).
    const { bytes, pages } = atPublishedBudgets();
    assert.ok(bytes.length < DOWNLOAD_CAP, `the archive is ${bytes.length} bytes`);
    const r = readInChild(bytes, 120_000);
    assert.ok(r.killed !== true, 'the reader did not finish within 120 s');
    assert.equal(r.refused, undefined, `an archive inside every published budget was refused (${r.refused}): the case is vacuous`);
    assert.equal(r.pages!.length, pages, 'pages were lost');
    assert.ok(r.pages!.every((p) => p.status !== 'unreadable' && p.status !== 'missing'), `a page inside the budgets was not read: ${JSON.stringify(r.pages!.map((p) => p.status))}`);
    assert.ok(r.growthMb! <= FLOOR_MB, `reading an archive inside the published budgets took ${r.growthMb} MB (the 300 MB floor cannot be kept)`);
  });

  test('S9-NR2c: a page of concurrent deleted-item markers (50,000, or as many as the block budget allows) is read within 10 s (independently verified fixed at Agent 11 ed3462d; failed at 6a7e16b)', needs(...FILES), () => {
    // Every marker names the sequence start as its left neighbour, so all are ready at once. Ordering re-filtered the
    // whole waiting heap at every step: quadratic. Measured at 6a7e16b: 32,000 markers 25 s, 64,000 markers 141 s;
    // 25,000 concurrent strokes (a 60 KB download): 17 s. At ed3462d (a count of known ids in the heap): 39,984 markers
    // in 0.14 s. Mutation caught: the per-step heap filter restored (still ordering at 10 s).
    const markers = Math.min(50_000, LIMITS!.maxDocumentBlocks - 16);
    const bytes = synRmdoc([synPage({ tombstones: markers, concurrent: true })]);
    assert.ok(bytes.length < 256 * 1024);
    const r = readInChild(bytes, 10_000);
    assert.ok(r.killed !== true, `still ordering one ${Math.round(bytes.length / 1024)} KB page of ${markers} markers after 10 s`);
    assert.equal(r.refused, undefined, `refused (${r.refused}): the ordering was not exercised`);
    assert.notEqual(r.pages![0]!.status, 'unreadable', 'the page was not read: the ordering was not exercised');
  });
});
