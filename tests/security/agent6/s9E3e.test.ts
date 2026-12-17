// Agent 6 S9: independent E3e security acceptance of Agent 1's native notebook capture (`rmdoc-download`; 507b6ed,
// rechecked at b235022 for #5).
//
// Loopback only: Agent 1's own mock tablet and synthetic archive builders drive the real plan, guard, client, runner
// and capture code, under sequence-bound loopback policies with a counted route-check stand-in. No tablet, no real
// notebook. The native folder is Windows-only (drive paths), so off Windows a stand-in handle is passed: a capture that
// passes every check reaches the store and is refused there ('invalid native folder'). That proves every earlier check
// passed, and that this test writes nothing. The store itself is verified by review and by the Windows procedures.
// Exception: the S9-ST1 and S9-ST2 tests at the end use a temporary folder (off Windows through a path façade).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import zlib from 'node:zlib';
import { loadOptional, needs, repoPath } from './support.ts';
import { synPage, synPageId, synRmdoc, synZip } from './nativeSynth.ts';

const EXP = 'src/export/exportPdf.ts', NB = 'src/extraction/nativeNotebook.ts', PLAN = 'src/experiment/experimentPlan.ts';
const RUN = 'src/experiment/runExperiment.ts', GUARD = 'src/safety/networkGuard.ts', CLIENT = 'src/device/usbWebClient.ts';
const ENDP = 'src/device/endpoints.ts', AUTH = 'src/device/exportAuthorization.ts', IDS = 'src/device/identifiers.ts';
const CTX = 'src/device/commandContext.ts', MOCK = 'tests/helpers/mockTablet.ts', TREE = 'tests/fixtures/syntheticTree.ts';
const RMDOC = 'tests/fixtures/syntheticRmdoc.ts';
const FILES = [EXP, NB, PLAN, RUN, GUARD, CLIENT, ENDP, AUTH, IDS, CTX, MOCK, TREE, RMDOC];
const X: any = await loadOptional(EXP);
const READY = typeof X?.captureNativeNotebook === 'function';
const req = (): { skip?: string } => (READY ? needs(...FILES) : { skip: 'Agent 1 E3e native capture absent here' });
const [P, R, G, C, AU, ID, CX, M, T, S, NR]: any[] = READY
  ? await Promise.all([PLAN, RUN, GUARD, CLIENT, AUTH, IDS, CTX, MOCK, TREE, RMDOC, NB].map((r) => loadOptional(r)))
  : [];

const FOLDER = 1, DOC = 1001, PAGE = '00000000-0000-4000-8000-0000000000a1';
const id = (n: number) => ID.parseDocumentId(T.sid(n));
const strokes = Array.from({ length: 3 }, (_, i) => ({ points: [{ x: i, y: 1 }, { x: i + 1, y: 2 }] }));
const archive = (doc = DOC): Uint8Array => S.rmdoc(T.sid(doc), [{ id: PAGE, strokes }]);
/** The E2 shape: the test notebook at folder depth 1, the only allowlisted document. */
const allowlist = () => AU.createExportAllowlist([{ docId: T.sid(DOC), folderPath: [T.sid(FOLDER)] }]);
const STANDIN = Object.freeze({}); // not an opened native folder: the store refuses it ('invalid native folder')
const ARCHIVE_URL = () => `/download/${T.sid(DOC)}/rmdoc`;

interface Serve {
  /** The archive served (built lazily: the fixtures exist only in Agent 1's tree). */
  readonly body?: () => Uint8Array;
  readonly headers?: Record<string, string | number | undefined>;
  readonly status?: number;
  /** Send this many body bytes, then cut the connection (an interrupted download). */
  readonly cutAfter?: number;
  /** Delay before the response head, or (with cutAfter undefined and stallBody) before the rest of the body. */
  readonly delayMs?: number;
  readonly stallBody?: boolean;
  /** Fields of the document entry changed in listings after the download. */
  readonly after?: Record<string, unknown>;
}

function tablet(serve: Serve = {}) {
  let downloaded = false;
  return (rq: any, res: any) => {
    const url: string = rq.url ?? '';
    if (url === ARCHIVE_URL()) {
      downloaded = true;
      const body = Buffer.from(serve.body?.() ?? archive());
      const answer = () => {
        if (serve.status !== undefined && serve.status >= 300 && serve.status < 400) {
          res.writeHead(serve.status, { location: ARCHIVE_URL(), 'content-length': 0 });
          res.end();
          return;
        }
        const headers: Record<string, string | number> = {};
        for (const [k, v] of Object.entries({ 'content-type': 'application/zip', 'content-length': body.byteLength, ...(serve.headers ?? {}) })) if (v !== undefined) headers[k] = v;
        res.writeHead(serve.status ?? 200, headers);
        if (serve.cutAfter !== undefined) { res.write(body.subarray(0, serve.cutAfter)); setTimeout(() => res.socket?.destroy(), 20); return; }
        if (serve.stallBody === true) { res.write(body.subarray(0, Math.floor(body.length / 2))); setTimeout(() => res.end(body.subarray(Math.floor(body.length / 2))), 1500); return; }
        res.end(body);
      };
      if (serve.delayMs !== undefined && serve.stallBody !== true) setTimeout(answer, serve.delayMs); else answer();
      return;
    }
    const listing = url === '/documents/' ? [T.folder(FOLDER, null)]
      : url === `/documents/${T.sid(FOLDER)}/` ? [{ ...T.doc(DOC, FOLDER), ...(downloaded ? serve.after ?? {} : {}) }] : null;
    if (listing === null) { res.writeHead(404, { 'content-type': 'application/json' }); res.end('[]'); return; }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(listing));
  };
}

const plan = () => P.planExperiment('rmdoc-download', [id(FOLDER)], id(DOC), G.promotedFolderTemplate());
function loopback(mock: any, p: any) {
  let routeChecks = 0;
  const policy = G.createLoopbackSequenceExperimentPolicy(mock.port, p.experiment, p.steps, {
    promotedFolderTemplate: G.promotedFolderTemplate(),
    hooks: { verifyRoute: async () => { routeChecks++; return { localAddress: '127.0.0.1' }; } },
  });
  return { policy, routeChecks: () => routeChecks };
}
const seen = (mock: any) => mock.requests.map((r: any) => `${r.method} ${r.url}`);

async function capture(serve: Serve = {}, downloadLimits?: Record<string, number>) {
  return M.withMockTablet(tablet(serve), async (mock: any) => {
    const p = plan();
    const { policy, routeChecks } = loopback(mock, p);
    const report = await R.runExperiment(p, policy, { allowlist: allowlist(), nativeRoot: STANDIN, ...(downloadLimits === undefined ? {} : { downloadLimits }) });
    return { report, requests: seen(mock), routeChecks: routeChecks() };
  });
}
/** The refusal of a run: a thrown error, or the error of its report. */
async function refusal(run: () => Promise<any>): Promise<any> {
  try { return (await run()).error; } catch (e) { return e; }
}
/** A plain deflated ZIP for large entries (the fixture's writer spreads arrays, which overflows the stack). */
function bigZip(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const parts: Buffer[] = [], central: Buffer[] = []; let off = 0;
  for (const f of files) {
    const body = zlib.deflateRawSync(f.data), name = Buffer.from(f.name), crc = zlib.crc32(f.data) >>> 0;
    const h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 8); h.writeUInt32LE(crc, 14); h.writeUInt32LE(body.length, 18); h.writeUInt32LE(f.data.length, 22); h.writeUInt16LE(name.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(8, 10); c.writeUInt32LE(crc, 16); c.writeUInt32LE(body.length, 20); c.writeUInt32LE(f.data.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(off, 42);
    parts.push(h, name, body); central.push(c, name); off += 30 + name.length + body.length;
  }
  const cd = Buffer.concat(central), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return new Uint8Array(Buffer.concat([...parts, cd, e]));
}
/** Parses an archive with Agent 1's reader in a child process (so this process stays small); reports peak memory growth
 *  and, for a refusal, its code and fixed limit or check token. The reader is imported by file URL (Windows ESM). */
function parseInChild(bytes: Uint8Array): { refused: boolean; code: string | null; limit: string | null; growthMb: number } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'a6-e3e-'));
  try {
    const file = path.join(dir, 'hostile.rmdoc');
    fs.writeFileSync(file, bytes);
    const script = `import fs from 'node:fs'; import { readNativeNotebook } from ${JSON.stringify(pathToFileURL(repoPath(NB)).href)};
      const b = new Uint8Array(fs.readFileSync(${JSON.stringify(file)})); const base = process.memoryUsage().rss;
      let refused = false, code = null, limit = null;
      try { globalThis.keep = readNativeNotebook(b); } catch (e) { refused = true; code = e?.code ?? null; limit = e?.details?.limit ?? e?.details?.check ?? null; }
      console.log(JSON.stringify({ refused, code, limit, growthMb: Math.round((process.resourceUsage().maxRSS * 1024 - base) / 1048576) }));`;
    const out = spawnSync(process.execPath, ['--max-old-space-size=4096', '--input-type=module', '-e', script], { encoding: 'utf8', timeout: 120000 });
    return JSON.parse(out.stdout.trim().split('\n').pop() ?? '{}');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
const reachedStore = (report: any) => report.error?.code === 'STORAGE_REFUSED' && /invalid native folder/.test(String(report.error?.message));

describe('S9 E3e: native notebook capture (rmdoc-download), independent acceptance (loopback, synthetic)', () => {
  test('pins: the two changed static-safety rules allow exactly the archive form; the committed gate is closed; GET only', req(), () => {
    const endpoints = fs.readFileSync(repoPath(ENDP), 'utf8'), client = fs.readFileSync(repoPath(CLIENT), 'utf8');
    assert.deepEqual([...endpoints.matchAll(/['"`](\/download[^'"`]*)['"`]/g)].map((m) => m[1]),
      ['/download/${id}/${DOWNLOAD_FILENAME_PLACEHOLDER}', '/download/${id}/rmdoc'], 'download paths in the endpoint templates');
    const line = client.match(/const downloadEnabled = [^;]*;/)![0].replace(/\s+/g, ' ');
    assert.equal(line, "const downloadEnabled = !usesProductionTransport(policy) || (policy.name === 'experiment' && (policy.experiment === 'pdf-download' || policy.experiment === 'rmdoc-download') && experimentExecutionPermitted(policy));");
    assert.equal(G.PHYSICAL_EXPERIMENTS_ENABLED, false, 'the physical gate is open in the committed code');
    assert.deepEqual([...G.PRODUCTION_POLICY.templates], ['listRoot', 'listFolderCandidateTrailingSlash'], 'production reaches a download form');
    for (const t of ['downloadPdfCandidate', 'downloadRmdocCandidate']) {
      assert.throws(() => G.assertRequestAllowed(`http://10.11.99.1${t === 'downloadRmdocCandidate' ? `/download/${T.sid(DOC)}/rmdoc` : `/download/${T.sid(DOC)}/placeholder`}`, 'GET', G.PRODUCTION_POLICY));
    }
    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) assert.throws(() => G.assertRequestAllowed('http://10.11.99.1/documents/', method, G.PRODUCTION_POLICY), `${method} allowed`);
    assert.deepEqual([...new Set([...client.matchAll(/method: '([A-Za-z]+)'/g)].map((m) => m[1]))], ['GET'], 'a request method other than GET');
  });

  test('plan at folder depth 1 (the E2 notebook): exactly 4 requests: root, folder, archive, folder; no identifier shown', req(), () => {
    const p = plan();
    assert.deepEqual(p.steps.map((s: any) => s.template), ['listRoot', 'listFolderCandidateTrailingSlash', 'downloadRmdocCandidate', 'listFolderCandidateTrailingSlash']);
    assert.equal(p.depth, 1);
    const text = P.describePlan(p).join('\n');
    assert.match(text, /exactly 4, in this order \(each after its own USB route check\)/);
    assert.ok(!text.includes(T.sid(DOC)) && !text.includes(T.sid(FOLDER)), 'the plan shows an identifier');
    for (const bad of [
      () => P.planExperiment('rmdoc-download', [id(FOLDER)], null, G.promotedFolderTemplate()),
      () => P.planExperiment('rmdoc-download', [id(DOC)], id(DOC), G.promotedFolderTemplate()),
      () => P.planExperiment('rmdoc-download', [id(FOLDER)], id(DOC), null),
      () => P.planExperiment('rmdoc-upload', [], id(DOC)),
    ]) assert.throws(bad);
  });

  test('capture: exactly the 4 planned GET requests, each after its own route check; every check passes and only then the store is reached', req(), async () => {
    const r = await capture();
    assert.deepEqual(r.requests, ['GET /documents/', `GET /documents/${T.sid(FOLDER)}/`, `GET ${ARCHIVE_URL()}`, `GET /documents/${T.sid(FOLDER)}/`]);
    assert.equal(r.routeChecks, 4);
    assert.equal(r.report.requestsUsed, 4);
    assert.ok(reachedStore(r.report), `stopped before the store: ${r.report.error?.code} ${r.report.error?.message}`);
  });

  test('single use: the same plan and policy never make a 5th request, by the runner or by a direct capture', req(), async () => {
    await M.withMockTablet(tablet(), async (mock: any) => {
      const p = plan();
      const { policy } = loopback(mock, p);
      await R.runExperiment(p, policy, { allowlist: allowlist(), nativeRoot: STANDIN });
      assert.equal(mock.requests.length, 4);
      const again = await refusal(() => R.runExperiment(p, policy, { allowlist: allowlist(), nativeRoot: STANDIN }));
      assert.equal(again?.code, 'POLICY_VIOLATION', 'a used policy ran again');
      await assert.rejects(X.captureNativeNotebook(CX.createCommandContext({ maxRequests: 10 }), C.createExperimentClient(policy), allowlist(), id(DOC), STANDIN));
      assert.equal(mock.requests.length, 4, 'a used policy made another request');
    });
  });

  test('allowlist and identity: a document that is not allowlisted, or is listed in another folder, is refused before the download', req(), async () => {
    await M.withMockTablet(tablet(), async (mock: any) => {
      const p = plan();
      const { policy } = loopback(mock, p);
      const other = AU.createExportAllowlist([{ docId: T.sid(DOC + 1), folderPath: [T.sid(FOLDER)] }]);
      const report = await R.runExperiment(p, policy, { allowlist: other, nativeRoot: STANDIN });
      assert.notEqual(report.error, null);
      assert.ok(!seen(mock).includes(`GET ${ARCHIVE_URL()}`), 'downloaded a document that is not allowlisted');
    });
    await M.withMockTablet(tablet(), async (mock: any) => {
      const p = plan();
      const { policy } = loopback(mock, p);
      const moved = AU.createExportAllowlist([{ docId: T.sid(DOC), folderPath: [] }]);
      const report = await R.runExperiment(p, policy, { allowlist: moved, nativeRoot: STANDIN });
      assert.notEqual(report.error, null);
      assert.ok(!seen(mock).includes(`GET ${ARCHIVE_URL()}`), 'downloaded although the allowlisted place differs from the plan');
    });
  });

  test('physical gate (committed, closed): the physical rmdoc-download policy is refused before any request', req(), async () => {
    const p = plan();
    const policy = G.createExperimentPolicy(p.experiment, p.steps);
    assert.equal(G.experimentExecutionPermitted(policy), false);
    const err = await refusal(() => R.runExperiment(p, policy, { allowlist: allowlist(), nativeRoot: STANDIN }));
    assert.equal(err?.code, 'POLICY_VIOLATION', err?.message);
    assert.match(String(err?.message), /physical experiments are not enabled/);
    const ctx = CX.createCommandContext({ maxRequests: 10 });
    await assert.rejects(X.captureNativeNotebook(ctx, C.createExperimentClient(policy), allowlist(), id(DOC), STANDIN), (e: any) => e?.code === 'POLICY_VIOLATION');
    assert.equal(CX.commandRequestsUsed(ctx), 0, "a request was made under the closed gate");
  });

  const failures: Array<[string, Serve, Record<string, number> | undefined, number]> = [
    ['a redirect', { status: 302 }, undefined, 3],
    ['a server error', { status: 500 }, undefined, 3],
    ['an interrupted download (connection cut mid-body)', { cutAfter: 100 }, undefined, 3],
    ['no declared length (chunked)', { headers: { 'content-length': undefined } }, undefined, 3],
    ['a declared length over the 32 MiB cap', { headers: { 'content-length': 33 * 1048576 }, cutAfter: 0 }, undefined, 3],
    ['a compressed transfer', { headers: { 'content-encoding': 'gzip' } }, undefined, 3],
    ['an HTML error page', { headers: { 'content-type': 'text/html' } }, undefined, 3],
    ['a stalled response head', { delayMs: 1500 }, { firstByteTimeoutMs: 200 }, 3],
    ['a stalled body', { stallBody: true }, { idleTimeoutMs: 200 }, 3],
    ['an archive of another document', { body: () => archive(DOC + 1) }, undefined, 3],
    ['a truncated archive', { body: () => archive().subarray(0, archive().length - 30) }, undefined, 3],
    ['the source changed during the download', { after: { ModifiedClient: '2026-02-02T00:00:00.000Z' } }, undefined, 4],
    ['the document moved during the download', { after: { Parent: '' } }, undefined, 4],
    ['the document was renamed to a folder during the download', { after: { Type: 'CollectionType' } }, undefined, 4],
  ];
  for (const [what, serve, limits, n] of failures) {
    test(`failure: ${what} is refused before the store, with no retry and no further request`, req(), async () => {
      const r = await capture(serve, limits);
      assert.notEqual(r.report.error, null, 'accepted');
      assert.ok(!reachedStore(r.report), 'reached the store');
      assert.equal(r.requests.filter((x: string) => x === `GET ${ARCHIVE_URL()}`).length, 1, 'the archive was requested again (retry)');
      assert.equal(r.requests.length, n, `requests: ${r.requests.join(', ')}`);
      assert.ok(r.requests.every((x: string) => x.startsWith('GET ')));
    });
  }

  // S9-NR3 (O-N1) at the capture: a notebook that is not complete is never kept, and the refusal gives counts only.
  const PAGE2 = '00000000-0000-4000-8000-0000000000a2';
  const enc = (x: string) => new TextEncoder().encode(x);
  const incomplete: Array<[string, () => Uint8Array, string[]]> = [
    ['an archive that lists a page it does not contain', () => synZip([
      { name: `${T.sid(DOC)}.content`, data: enc(JSON.stringify({ cPages: { pages: [PAGE, PAGE2].map((pid, i) => ({ id: pid, idx: { timestamp: '1:2', value: `a${i}` } })) } })) },
      { name: `${T.sid(DOC)}.metadata`, data: enc('{}') },
      { name: `${T.sid(DOC)}/${PAGE}.rm`, data: synPage({ strokes: 3, points: 2 }) },
    ]), [PAGE, PAGE2]],
    ['a page holding a block the reader does not interpret', () => synRmdoc([synPage({ strokes: 3, points: 2, unknownBytes: 64 })], [], T.sid(DOC)), [synPageId(0)]],
  ];
  for (const [what, body, pageIds] of incomplete) {
    test(`S9-NR3: ${what} is refused before the store (never kept as a capture), with counts only and no identifier (independently verified fixed at Agent 1 b235022; failed at 507b6ed)`, req(), async () => {
      const r = await capture({ body });
      assert.notEqual(r.report.error, null, 'accepted');
      assert.ok(!reachedStore(r.report), 'reached the store: an incomplete notebook would be kept as a capture');
      assert.equal(r.requests.filter((x: string) => x === `GET ${ARCHIVE_URL()}`).length, 1, 'the archive was requested again (retry)');
      const text = `${r.report.error?.message} ${JSON.stringify(r.report.error?.details ?? {})}`;
      for (const secret of [T.sid(DOC), ...pageIds]) assert.ok(!text.includes(secret), `the refusal shows an identifier: ${text}`);
    });
  }

  // Alternate-stream and device names were accepted at 507b6ed (S8 native kit N1, S9-NR1); at b235022 the kit's N1-N7
  // pass through Agent 1's adapter (section 26 of S9-SECURITY.md).
  test('archive validation: entry names that could leave a folder if ever extracted (traversal, absolute, drive, backslash) are refused', req(), () => {
    const content = { name: `${T.sid(DOC)}.content`, data: new TextEncoder().encode(JSON.stringify({ cPages: { pages: [] } })) };
    for (const name of ['../evil.rm', '../../x', '/abs.rm', 'C:\\x.rm', 'C:x.rm', 'a\\..\\b.rm', `${T.sid(DOC)}/../../x.rm`, 'a/./../x.rm']) {
      const zipBytes = S.zip([content, { name, data: new Uint8Array([1, 2, 3]) }]);
      assert.throws(() => NR.readNativeNotebook(zipBytes), (e: any) => e?.code === 'UNEXPECTED_STRUCTURE' || e?.code === 'TOO_LARGE', `entry name accepted: ${JSON.stringify(name)}`);
    }
  });

  test('archive validation: a 60 MiB zero-filled page (a 60 KiB download) is inflated within its declared size and refused', req(), () => {
    const zeros = new Uint8Array(60 * 1048576);
    const bomb = S.zip([{ name: `${T.sid(DOC)}.content`, data: new TextEncoder().encode('{}') }, { name: `${T.sid(DOC)}/${PAGE}.rm`, data: zeros }]);
    assert.ok(bomb.length < 1048576);
    assert.throws(() => NR.readNativeNotebook(bomb));
  });

  test('S9-NR2: a well-formed archive far below the 32 MiB download cap is refused by a budget, or parsed within 300 MB of memory (independently verified fixed at Agent 1 b235022; failed at 507b6ed)', READY ? needs(...FILES) : req(), () => {
    // 8 pages of 50,000 one-point strokes: a 2.8 MiB archive (31 MiB inflated) inside every reader limit of 507b6ed.
    // Measured at 507b6ed: ~720 MB of growth; 66 such pages (a 22.7 MiB archive, under the cap) reach 4.5 GB, and with a
    // 2 GB heap (about the default on an 8 GB PC) the process aborts. At b235022: refused by the page-byte budget (+1 MB).
    // Parsed in a child process so this test stays small.
    const page = S.rmV6(Array.from({ length: 50_000 }, (_, i) => ({ points: [{ x: i % 1000, y: 1 }] })));
    const ids = Array.from({ length: 8 }, (_, i) => `00000000-0000-4000-8000-${(0xb00000000000 + i).toString(16)}`);
    const contentJson = { cPages: { pages: ids.map((pid, i) => ({ id: pid, idx: { timestamp: '1:2', value: `b${i}` } })) } };
    // With its one `.metadata` (Agent 1's note on #5): the archive is well formed, so a refusal can only be a budget's.
    const bytes = bigZip([{ name: `${T.sid(DOC)}.content`, data: new TextEncoder().encode(JSON.stringify(contentJson)) },
      { name: `${T.sid(DOC)}.metadata`, data: new TextEncoder().encode('{}') },
      ...ids.map((pid) => ({ name: `${T.sid(DOC)}/${pid}.rm`, data: page }))]);
    assert.ok(bytes.length < 32 * 1048576);
    const m = parseInChild(bytes);
    assert.ok(m.refused === true || m.growthMb <= 300, `accepted, and parsing took ${m.growthMb} MB of memory (the 300 MB floor cannot be kept)`);
    if (m.refused) assert.equal(m.code, 'TOO_LARGE', `refused for another reason (${m.code}, ${m.limit}): the budget is not what was exercised`);
  });

  test('S9-NR2: 500,000 deleted-item markers (a 1.8 MiB archive with no strokes) are refused by a budget, or parsed within 300 MB (independently verified fixed at Agent 1 b235022; failed at 507b6ed)', READY ? needs(...FILES) : req(), () => {
    // Every sequence item costs memory whether or not it is drawn: about 900 bytes per marker. Measured at 507b6ed
    // (where 500,000 was the item limit): +351 to +407 MB. A stroke budget alone does not close S9-NR2; the item (or
    // block) budget must be priced as well. At b235022: refused by the block budget before any item is built (+28 to +34 MB).
    const bytes = synRmdoc([synPage({ tombstones: 249_990 }), synPage({ tombstones: 249_990 })]);
    assert.ok(bytes.length < 32 * 1048576);
    const m = parseInChild(bytes);
    assert.ok(m.refused === true || m.growthMb <= 300, `accepted, and parsing took ${m.growthMb} MB of memory (the 300 MB floor cannot be kept)`);
    if (m.refused) assert.equal(m.code, 'TOO_LARGE', `refused for another reason (${m.code}, ${m.limit}): the budget is not what was exercised`);
  });

  test('S9-NR2: the budget is the whole document\'s: 25 pages, each within every limit a page could meet alone, are refused together, or parsed within 300 MB (independently verified fixed at Agent 1 b235022; failed at 507b6ed)', READY ? needs(...FILES) : req(), () => {
    // 25 pages of 12,000 one-point strokes: a 2.2 MiB archive (under 24 MiB inflated); one such page alone is within
    // every limit. Measured: refused at b235022 (block budget, +8 MB); accepted at 507b6ed (+448 MB), and with a fresh
    // budget per page (a scratch mutation of b235022) accepted at +532 MB.
    const page = S.rmV6(Array.from({ length: 12_000 }, (_, i) => ({ points: [{ x: i % 1000, y: 1 }] })));
    const ids = Array.from({ length: 25 }, (_, i) => `00000000-0000-4000-8000-${(0xc00000000000 + i).toString(16)}`);
    const contentJson = { cPages: { pages: ids.map((pid, i) => ({ id: pid, idx: { timestamp: '1:2', value: `c${String(i).padStart(2, '0')}` } })) } };
    const bytes = bigZip([{ name: `${T.sid(DOC)}.content`, data: new TextEncoder().encode(JSON.stringify(contentJson)) },
      { name: `${T.sid(DOC)}.metadata`, data: new TextEncoder().encode('{}') },
      ...ids.map((pid) => ({ name: `${T.sid(DOC)}/${pid}.rm`, data: page }))]);
    assert.ok(bytes.length < 32 * 1048576);
    const m = parseInChild(bytes);
    assert.ok(m.refused === true || m.growthMb <= 300, `accepted, and parsing took ${m.growthMb} MB of memory (the 300 MB floor cannot be kept)`);
    if (m.refused) assert.equal(m.code, 'TOO_LARGE', `refused for another reason (${m.code}, ${m.limit}): the budget is not what was exercised`);
  });
});

// S9-ST1 (#5; C1's C2 on #2): the capture is published only when both of its files are read-only. At 507b6ed a failed
// read-only step only clears `readOnlyApplied`; the run is still published and the command prints OK without it.
// Agent 1's store accepts drive paths only, so off Windows a path façade maps one fake drive folder onto a fresh
// temporary folder for the duration of a test (path-taking fs functions, realpathSync.native and tmpdir). Any other
// path passes through, and on Windows nothing is mapped. Faults are injected by file name and mode only: every change
// of the archive (or manifest) to a mode without write bits fails, through fs.promises.chmod or fs.chmodSync. A fix that
// protects the files another way must be matched here before these tests can count (their non-vacuity checks fail).
const ST = 'src/storage/snapshotStore.ts';
const SS: any = READY ? await loadOptional(ST) : null;
const STORE = typeof SS?.openNativeCaptureRoot === 'function';
const storeReq = (): { skip?: string } => (STORE ? needs(...FILES, ST) : { skip: 'Agent 1 E3e native capture absent here' });
const ONE_PATH = ['access', 'appendFile', 'chmod', 'chown', 'lchown', 'lstat', 'lutimes', 'mkdir', 'open', 'opendir', 'readdir',
  'readFile', 'readlink', 'realpath', 'rm', 'rmdir', 'stat', 'statfs', 'truncate', 'unlink', 'utimes', 'writeFile'];
const TWO_PATHS = ['copyFile', 'cp', 'link', 'rename', 'symlink'];

interface StoreFault {
  /** Making this file of the capture read-only always fails. */
  readonly readOnlyFails?: 'archive' | 'manifest';
  /** Making this file read-only silently has no effect: the call succeeds and the file stays writable. */
  readonly readOnlyIgnored?: 'archive' | 'manifest';
  /** Removing a file or folder of the capture fails too (a failed cleanup). */
  readonly cleanupFails?: boolean;
}
/** The façade's path forms: `BASE` (a fake drive folder off Windows; the real folder on Windows) and the real folder. */
function facadePaths(real: string) {
  const win = process.platform === 'win32';
  const BASE = win ? real : 'C:\\a6-st1';
  const toReal = (p: unknown) => (!win && typeof p === 'string' && (p === BASE || p.startsWith(`${BASE}\\`)) ? real + p.slice(BASE.length).split('\\').join('/') : p);
  const toBase = (p: unknown) => (!win && typeof p === 'string' && (p === real || p.startsWith(`${real}/`)) ? BASE + p.slice(real.length).split('/').join('\\') : p);
  /** A path below the folder, in the store's own (drive path) form. */
  const at = (...parts: string[]) => (win ? path.join(real, ...parts) : [BASE, ...parts].join('\\'));
  return { win, BASE, real, toReal, toBase, at };
}
/** Installs the façade for one test (restored by t.mock.restoreAll); `hook` sees every wrapped call first, with its
 *  arguments as given, and may fail it with an error or answer it without doing anything (`{ result }`). */
type Hook = (name: string, a: unknown[]) => Error | { readonly result: unknown } | undefined;
function installFacade(t: any, fp: ReturnType<typeof facadePaths>, hook: Hook = () => undefined): void {
  const wrap = (obj: any, name: string, two: boolean, sync: boolean) => {
    const orig = obj[name];
    if (typeof orig !== 'function') return;
    t.mock.method(obj, name, function (this: unknown, ...a: any[]) {
      const answer = hook(name, a);
      if (answer instanceof Error) {
        if (sync) throw answer;
        return Promise.reject(answer);
      }
      if (answer !== undefined) return sync ? answer.result : Promise.resolve(answer.result);
      const mapped = a.map((v, i) => (i === 0 || (two && i === 1) ? fp.toReal(v) : v));
      const out = orig.apply(this, mapped);
      const back = name.startsWith('realpath') || name === 'native' || name.startsWith('mkdir');
      if (!back || mapped[0] === a[0]) return out;
      return sync ? fp.toBase(out) : Promise.resolve(out).then(fp.toBase);
    });
  };
  for (const n of ONE_PATH) wrap(fs.promises, n, false, false);
  for (const n of TWO_PATHS) wrap(fs.promises, n, true, false);
  if (!fp.win) {
    for (const n of ONE_PATH) wrap(fs, `${n}Sync`, false, true);
    for (const n of TWO_PATHS) wrap(fs, `${n}Sync`, true, true);
    wrap(fs, 'existsSync', false, true);
    wrap(fs.realpathSync, 'native', false, true);
    t.mock.method(os, 'tmpdir', () => fp.BASE);
  } else {
    wrap(fs, 'chmodSync', false, true);
    for (const n of ['unlinkSync', 'rmSync', 'rmdirSync']) wrap(fs, n, false, true);
  }
}
/** Removes a temporary folder of these tests, read-only files included (links are removed, never followed). */
function clearTemp(real: string): void {
  const clear = (p: string) => {
    const st = fs.lstatSync(p);
    if (st.isSymbolicLink()) return;
    if (st.isDirectory()) for (const n of fs.readdirSync(p)) clear(path.join(p, n)); else fs.chmodSync(p, 0o644);
  };
  clear(real);
  fs.rmSync(real, { recursive: true, force: true });
}
async function captureStored(t: any, fault: StoreFault = {}) {
  const fp = facadePaths(fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'a6-st1-'))));
  const real = fp.real;
  fs.mkdirSync(path.join(real, 'native'));
  const SEP = fp.win ? '\\' : '/';
  const inCapture = (p: unknown) => { const q = String(fp.toReal(p)); return q.startsWith(`${path.join(real, 'native')}${SEP}`); };
  const kind = (p: unknown) => (typeof p !== 'string' ? null : p.endsWith(SS.NATIVE_ARCHIVE_FILE) ? 'archive' : p.endsWith(SS.NATIVE_MANIFEST_FILE) ? 'manifest' : null);
  const eperm = () => Object.assign(new Error('operation not permitted (simulated)'), { code: 'EPERM' });
  let readOnlyFaults = 0, cleanupFaults = 0, readOnlyIgnored = 0;
  installFacade(t, fp, (name, a) => {
    const isChmod = name === 'chmod' || name === 'chmodSync';
    const isRemove = ['unlink', 'unlinkSync', 'rm', 'rmSync', 'rmdir', 'rmdirSync'].includes(name);
    if (isChmod && fault.readOnlyFails !== undefined && kind(a[0]) === fault.readOnlyFails && (Number(a[1]) & 0o222) === 0) {
      readOnlyFaults++;
      return eperm();
    }
    if (isChmod && fault.readOnlyIgnored !== undefined && kind(a[0]) === fault.readOnlyIgnored && (Number(a[1]) & 0o222) === 0) {
      readOnlyIgnored++;
      return { result: undefined };
    }
    if (isRemove && fault.cleanupFails === true && inCapture(a[0])) {
      cleanupFaults++;
      return eperm();
    }
    return undefined;
  });
  try {
    const handle = await SS.openNativeCaptureRoot({ testRoot: fp.at('native') });
    const report = await M.withMockTablet(tablet(), async (mock: any) => {
      const p = plan();
      const { policy } = loopback(mock, p);
      return R.runExperiment(p, policy, { allowlist: allowlist(), nativeRoot: handle });
    });
    t.mock.restoreAll();
    const files: string[] = [], writable: string[] = [];
    const walk = (dir: string, rel: string) => {
      for (const n of fs.readdirSync(dir).sort()) {
        const f = path.join(dir, n), st = fs.lstatSync(f), r = rel === '' ? n : `${rel}/${n}`;
        if (st.isDirectory()) { files.push(`${r}/`); walk(f, r); } else { files.push(r); if ((st.mode & 0o200) !== 0) writable.push(n); }
      }
    };
    walk(path.join(real, 'native'), '');
    return { report, files, writable, readOnlyFaults, cleanupFaults, readOnlyIgnored };
  } finally {
    t.mock.restoreAll();
    clearTemp(real);
  }
}
const files = (r: { files: string[] }) => r.files.map((f) => f.replace(/^[^/]+\//, '<capture>/')).sort();

describe('S9-ST1 (#5): the capture is published only with both files read-only (loopback, synthetic, temporary folder)', () => {
  test('S9-ST1 control: with nothing failing, the run is published with the archive and manifest kept read-only (non-vacuity for the façade and the tests below)', storeReq(), async (t) => {
    const r = await captureStored(t);
    assert.equal(r.report.error, null, `refused: ${r.report.error?.code} ${r.report.error?.message}`);
    assert.equal(r.report.result?.kind, 'rmdoc-download');
    assert.equal(r.report.result?.readOnlyApplied, true);
    assert.deepEqual(files(r), ['<capture>/', `<capture>/${SS.NATIVE_MANIFEST_FILE}`, `<capture>/${SS.NATIVE_ARCHIVE_FILE}`].sort());
    assert.deepEqual(r.writable, [], 'a kept file is writable');
    assert.equal(r.readOnlyFaults + r.cleanupFaults, 0);
  });

  const ST1_FIXED = '(independently verified fixed at Agent 1 b235022; failed at 507b6ed)';
  for (const which of ['archive', 'manifest'] as const) {
    test(`S9-ST1: when the ${which} cannot be made read-only, the run is refused (never published) and nothing of it is kept ${ST1_FIXED}`, storeReq(), async (t) => {
      const r = await captureStored(t, { readOnlyFails: which });
      assert.ok(r.readOnlyFaults > 0, `non-vacuity: the ${which} was never made read-only through chmod`);
      assert.notEqual(r.report.error, null, `published although the ${which} is writable: readOnlyApplied ${r.report.result?.readOnlyApplied}; writable: ${r.writable.join(', ')}`);
      assert.deepEqual(files(r), [], 'a file or folder of the refused run was kept');
    });

    test(`S9-ST1: when making the ${which} read-only silently has no effect (the call succeeds, the file stays writable), the run is refused and nothing of it is kept: protection is read back, not assumed ${ST1_FIXED}`, storeReq(), async (t) => {
      const r = await captureStored(t, { readOnlyIgnored: which });
      assert.ok(r.readOnlyIgnored > 0, `non-vacuity: the ${which} was never made read-only through chmod`);
      assert.notEqual(r.report.error, null, `published although the ${which} is writable: readOnlyApplied ${r.report.result?.readOnlyApplied}; writable: ${r.writable.join(', ')}`);
      assert.deepEqual(files(r), [], 'a file or folder of the refused run was kept');
    });
  }

  test(`S9-ST1: when the read-only step fails and removing the run's files fails too, the run is still refused and says that files of it may remain: residual files are never hidden behind success ${ST1_FIXED}`, storeReq(), async (t) => {
    const r = await captureStored(t, { readOnlyFails: 'archive', cleanupFails: true });
    assert.ok(r.readOnlyFaults > 0, 'non-vacuity: the archive was never made read-only through chmod');
    assert.notEqual(r.report.error, null, `published although the archive is writable: readOnlyApplied ${r.report.result?.readOnlyApplied}; writable: ${r.writable.join(', ')}`);
    assert.ok(r.cleanupFaults > 0, 'non-vacuity: the refused run never tried to remove its files');
    assert.equal(r.report.error?.details?.cleanup, 'incomplete', `the refusal does not say that files of the run may remain: ${r.report.error?.message}`);
  });
});

// S9-ST2 (#5; C1's C6): the native folder's own location is verified like the data root's before it is opened. In the
// test runner Agent 1's open takes a stand-in for the Windows storage query (`query`) and for LocalAppData
// (`testBase`); production always asks the real query. A clean report opens the folder. Each adverse fact alone
// refuses it, so no capture can be written there. The open reads and writes nothing, the query is asked about the
// native folder itself, and a refusal names fixed reasons, never a path. Off Windows through the same path façade.
const ERR: any = READY ? await loadOptional('src/errors.ts') : null;
const CLEAN = Object.freeze({ driveType: 'Fixed', ready: true, fileSystem: 'NTFS', components: 6, reparsePoints: 0, ownerIsCurrentUser: true, rules: 4, broadWriteRules: 0, otherWriteRules: 0, belowLocalAppData: 2 });
/** fs calls that read or change content (lstat, stat and realpath are allowed: they read no file). */
const TOUCH = /^(open|opendir|readdir|readFile|writeFile|appendFile|mkdir|mkdtemp|rm|rmdir|unlink|rename|copyFile|cp|chmod|chown|lchown|truncate|symlink|link|utimes|lutimes)/;
async function openAt(t: any, report: Record<string, unknown> | Error, linkedParent = false) {
  const fp = facadePaths(fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'a6-st2-'))));
  const app = path.join(fp.real, 'LocalAppData', 'reMarkableAIBridge');
  if (linkedParent) {
    fs.mkdirSync(path.join(fp.real, 'elsewhere', 'native'), { recursive: true });
    fs.mkdirSync(path.join(fp.real, 'LocalAppData'));
    fs.symlinkSync(path.join(fp.real, 'elsewhere'), app, 'junction');
  } else fs.mkdirSync(path.join(app, 'native'), { recursive: true });
  const tree = () => {
    const out: string[] = [];
    const walk = (d: string, rel: string) => {
      for (const n of fs.readdirSync(d).sort()) {
        const f = path.join(d, n), st = fs.lstatSync(f);
        out.push(`${rel}${n} ${st.isSymbolicLink() ? 'link' : st.isDirectory() ? 'dir' : 'file'} ${st.mode} ${st.mtimeMs}`);
        if (st.isDirectory() && !st.isSymbolicLink()) walk(f, `${rel}${n}/`);
      }
    };
    walk(fp.real, '');
    return out.join('\n');
  };
  const before = tree();
  const asked: string[] = [], touched: string[] = [];
  const base = fp.at('LocalAppData'), native = fp.at('LocalAppData', 'reMarkableAIBridge', 'native');
  const query = async (target: string) => {
    asked.push(target);
    if (report instanceof Error) throw report;
    return { ...report };
  };
  let handle: unknown = null, error: any = null;
  installFacade(t, fp, (name) => { if (TOUCH.test(name)) touched.push(name); return undefined; });
  try {
    handle = await SS.openNativeCaptureRoot({ testRoot: native, testBase: base, query });
  } catch (e) {
    error = e;
  } finally {
    t.mock.restoreAll();
  }
  try {
    const text = error === null ? '' : `${error.message} ${JSON.stringify(error.details ?? {})}`;
    return { handle, error, asked, native, touched, unchanged: tree() === before, pathShown: /a6-st2|[A-Za-z]:\\|\/tmp\//.test(text) };
  } finally {
    clearTemp(fp.real);
  }
}
const FIXED = '(independently verified fixed at Agent 1 b235022; failed at 507b6ed, where the query was never asked)';

describe('S9-ST2 (#5): the native folder\'s own location is verified before it is opened (query stand-in, temporary folder)', () => {
  test(`S9-ST2 control: a clean report opens the native folder; the query is asked once, about the native folder itself, and nothing is read or written ${FIXED}`, storeReq(), async (t) => {
    const r = await openAt(t, CLEAN);
    assert.equal(r.error, null, `refused: ${r.error?.code} ${r.error?.message} ${JSON.stringify(r.error?.details?.reasons)}`);
    assert.equal(typeof r.handle, 'object');
    assert.deepEqual(r.asked, [r.native], 'the location query was not asked exactly once about the native folder');
    assert.deepEqual(r.touched, [], 'the open read or changed content');
    assert.ok(r.unchanged, 'the open changed the folder tree');
  });

  const cases: Array<[string, Record<string, unknown> | Error, string]> = [
    ['with a reparse point on its path (a link, junction or cloud placeholder)', { reparsePoints: 1 }, 'reparse-point-in-path'],
    ['writable by a broad group (Everyone, Users and the like)', { broadWriteRules: 1 }, 'writable-by-broad-groups'],
    ['writable by another account', { otherWriteRules: 1 }, 'writable-by-other-accounts'],
    ['owned by another account', { ownerIsCurrentUser: false }, 'owner-not-current-user'],
    ['on a file system other than NTFS', { fileSystem: 'FAT32' }, 'not-ntfs'],
    ['on a removable drive', { driveType: 'Removable' }, 'not-fixed-drive'],
    ['on a network drive', { driveType: 'Network' }, 'not-fixed-drive'],
    ['on a drive that is not ready', { ready: false }, 'drive-not-ready'],
    ['outside the LocalAppData known folder (relocated or redirected)', { belowLocalAppData: -1 }, 'local-app-data-mismatch'],
    ['at another depth below LocalAppData than the derived path', { belowLocalAppData: 3 }, 'local-app-data-mismatch'],
    ['whose location cannot be verified (the query fails)', new Error('query failed (simulated)'), 'location-unverified'],
  ];
  for (const [label, over, reason] of cases) {
    test(`S9-ST2: a native folder ${label} is refused before anything is opened, with the fixed reason ${reason} and no path ${FIXED}`, storeReq(), async (t) => {
      const r = await openAt(t, over instanceof Error ? over : { ...CLEAN, ...over });
      assert.equal(r.handle, null, `opened although the location report says: ${over instanceof Error ? over.message : JSON.stringify(over)} (query asked ${r.asked.length} time(s))`);
      assert.equal(r.error?.code, 'STORAGE_REFUSED', `${r.error?.code} ${r.error?.message}`);
      assert.ok(Array.isArray(r.error?.details?.reasons) && r.error.details.reasons.includes(reason), `reasons: ${JSON.stringify(r.error?.details?.reasons)}`);
      assert.deepEqual(r.asked, [r.native], 'the location query was not asked exactly once about the native folder');
      assert.deepEqual(r.touched, [], 'the refused open read or changed content');
      assert.ok(r.unchanged, 'the refused open changed the folder tree');
      assert.equal(r.pathShown, false, `the refusal shows a path: ${r.error?.message}`);
    });
  }

  test(`S9-ST2: a cancelled location query refuses the open and is reported as a cancellation ${FIXED}`, storeReq(), async (t) => {
    const r = await openAt(t, new ERR.BridgeError('CANCELLED', 'cancelled (simulated)', {}));
    assert.equal(r.handle, null, `opened although the location query was cancelled (query asked ${r.asked.length} time(s))`);
    assert.equal(r.error?.code, 'CANCELLED');
    assert.deepEqual(r.asked, [r.native]);
    assert.ok(r.unchanged);
  });

  test('S9-ST2 pin: a junction or link between LocalAppData and the native folder refuses the open even with a clean report (refused at 507b6ed and at b235022)', storeReq(), async (t) => {
    const r = await openAt(t, CLEAN, true);
    assert.equal(r.handle, null, 'opened through a linked parent folder');
    assert.equal(r.error?.code, 'STORAGE_REFUSED', `${r.error?.code} ${r.error?.message}`);
    assert.ok(r.unchanged, 'the refused open changed the folder tree');
    assert.equal(r.pathShown, false, `the refusal shows a path: ${r.error?.message}`);
  });
});
