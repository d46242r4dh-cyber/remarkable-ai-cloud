// Verifies that production code cannot upload or delete, and cannot download
// (the Stage 1C candidate download template is unreachable from production).

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ENDPOINTS, TEMPLATE_NAMES, endpointRequest } from '../../src/device/endpoints.ts';
import { parseDocumentId } from '../../src/device/identifiers.ts';
import { PRODUCTION_POLICY, authorizeEndpointRequest } from '../../src/safety/networkGuard.ts';
import { createUsbWebClient } from '../../src/device/usbWebClient.ts';

const SRC = fileURLToPath(new URL('../../src/', import.meta.url));

function sourceFiles(): { path: string; text: string }[] {
  return (readdirSync(SRC, { recursive: true }) as string[])
    .filter((p) => p.endsWith('.ts'))
    .map((p) => ({ path: relative(SRC, join(SRC, p)).split(sep).join('/'), text: readFileSync(join(SRC, p), 'utf8') }));
}

describe('endpoint allowlist', () => {
  test('contains only the read-only root listing', () => {
    assert.deepEqual(Object.keys(ENDPOINTS), ['listRoot']);
    assert.deepEqual({ ...ENDPOINTS.listRoot }, { method: 'GET', path: '/documents/' });
    assert.ok(Object.isFrozen(ENDPOINTS));
    assert.ok(Object.isFrozen(ENDPOINTS.listRoot));
  });
});

describe('production client surface', () => {
  test('exposes listRoot only and is frozen', () => {
    const client = createUsbWebClient();
    assert.deepEqual(Object.keys(client).sort(), ['listRoot', 'target']);
    assert.ok(Object.isFrozen(client));
    assert.equal(client.target, 'http://10.11.99.1/documents/');
  });
});

describe('static source scan', () => {
  const files = sourceFiles();

  test('finds the production sources', () => {
    assert.ok(files.length >= 6, `expected source files, found ${files.length}`);
  });

  // Stage 1B rule: no upload, download or delete path anywhere. Stage 1C-3
  // (controlled change, STAGE-1C-TECHNICAL-PLAN.md §4): upload and delete stay
  // forbidden everywhere; a download path may appear only as the single
  // candidate template in device/endpoints.ts, and the runtime tests below and
  // in networkGuard/endpointTemplates prove the production policy cannot reach it.
  // E3e (controlled change, 2026-12-15, pending Agent 6 review): a second candidate, the
  // native notebook archive form, beside the PDF form; still only in device/endpoints.ts and
  // reachable only through a sequence-bound experiment, a download grant and the stage gate.
  test('no upload or delete endpoints anywhere; download paths only as the two candidate templates', () => {
    for (const { path, text } of files) {
      assert.doesNotMatch(text, /['"`]\/(upload|delete)/i, path);
      const downloads = [...text.matchAll(/['"`]\/download/gi)].length;
      if (path === 'device/endpoints.ts') assert.equal(downloads, 2, `${path}: expected exactly the two candidate download templates (PDF, native archive)`);
      else assert.equal(downloads, 0, `${path} contains a download path`);
    }
  });

  // B1 (owner-authorized promotion, 2026-12-14): production permits the root
  // listing and exactly the trailing-slash folder listing; the no-slash form and
  // the download candidate stay refused, and both folder forms never coexist.
  test('the production policy permits the root listing and only the promoted folder form; every other template is refused', () => {
    assert.deepEqual([...PRODUCTION_POLICY.templates], ['listRoot', 'listFolderCandidateTrailingSlash']);
    assert.deepEqual([...PRODUCTION_POLICY.paths], ['/documents/']);
    const id = parseDocumentId('00000000-0000-4000-8000-000000000001');
    for (const template of TEMPLATE_NAMES.filter((t) => t !== 'listRoot' && t !== 'listFolderCandidateTrailingSlash')) {
      assert.throws(() => authorizeEndpointRequest(endpointRequest(template, id), PRODUCTION_POLICY), /endpoint not permitted by this policy/, template);
    }
    assert.equal(authorizeEndpointRequest(endpointRequest('listRoot'), PRODUCTION_POLICY).href, 'http://10.11.99.1/documents/');
    assert.equal(authorizeEndpointRequest(endpointRequest('listFolderCandidateTrailingSlash', id), PRODUCTION_POLICY).href, 'http://10.11.99.1/documents/00000000-0000-4000-8000-000000000001/');
    const guard = files.find((f) => f.path === 'safety/networkGuard.ts')!;
    assert.match(guard.text, /\n  templates: Object\.freeze\(\['listRoot', 'listFolderCandidateTrailingSlash'\] as TemplateName\[\]\),\n\}\);/, 'production templates pinned in source');
    assert.equal([...guard.text.matchAll(/'listFolderCandidateNoSlash'\]/g)].length, 0, 'no policy literal ends with the no-slash form');
  });

  // Stage 1C-6 (controlled change, Part D): the CLI is now wired to discovery,
  // export and experiments, but only through their public entry points. The
  // CLI must never reach selection or authorization internals, grants, raw
  // listing or download access, client or policy constructors, the generic
  // probe, test-only mechanisms or storage internals.
  test('Stage 1C-4 modules stay pure; the CLI uses only their public entry points', () => {
    const pure = ['device/privateListing.ts', 'device/commandContext.ts', 'device/discovery.ts', 'device/selection.ts', 'device/exportAuthorization.ts', 'experiment/experimentPlan.ts'];
    for (const path of pure) {
      const file = files.find((f) => f.path === path);
      assert.ok(file, `${path} exists`);
      assert.doesNotMatch(file.text, /from\s+['"]node:/, `${path} imports a Node.js built-in`);
    }
    const forbiddenInCli = [
      'selectById', 'selectByName', 'authorizeExport', 'redeemExportAuthorization', 'createExportAllowlist', 'allowlistedFolderPath',
      'issueDownloadGrant', 'consumeDownloadGrant', 'checkDownloadGrant', 'downloadAccessFor', 'listingAccessFor',
      'createClientForPolicy', 'createExperimentClient', 'createExperimentPolicy', 'createLoopback', 'requestEndpoint',
      'settleEndpointRequest', 'closeExperimentSequence', 'authorizeEndpointRequest', 'NODE_TEST_CONTEXT', 'testRoot', 'testHooks',
      'storagePaths', 'pdfFormat', 'manifest.ts', 'downloadGrant', 'windowsRouteQuery', '127.0.0.1',
    ];
    for (const { path, text } of files) {
      if (path.startsWith('cli/')) {
        for (const name of forbiddenInCli) assert.ok(!text.includes(name), `${path} references ${name}`);
      }
      // The data directory and allowlist file names exist only in the pure path module.
      if (path !== 'storage/storagePaths.ts') {
        assert.doesNotMatch(text, /allowlist\.json|['"`]data[\/\\]|['"`]\.\/data/, path);
      }
    }
  });

  test('experiment mechanisms are referenced only where they are defined and by the experiment runner', () => {
    const allowedBy: Record<string, readonly string[]> = {
      createExperimentPolicy: ['safety/networkGuard.ts', 'experiment/runExperiment.ts'],
      createLoopbackExperimentPolicy: ['safety/networkGuard.ts'],
      createLoopbackSequenceExperimentPolicy: ['safety/networkGuard.ts'],
      EXPERIMENT_DEFINITIONS: ['safety/networkGuard.ts', 'experiment/experimentPlan.ts'],
      requestEndpoint: ['device/usbWebClient.ts'],
      createExperimentClient: ['device/usbWebClient.ts', 'experiment/runExperiment.ts'],
      settleEndpointRequest: ['safety/networkGuard.ts', 'device/usbWebClient.ts'],
      closeExperimentSequence: ['safety/networkGuard.ts', 'experiment/runExperiment.ts'],
      experimentSequenceMatches: ['safety/networkGuard.ts', 'experiment/runExperiment.ts'],
      retainedName: ['device/privateListing.ts', 'cli/commands.ts'],
    };
    for (const { path, text } of files) {
      for (const [name, allowed] of Object.entries(allowedBy)) {
        if (!allowed.includes(path)) assert.ok(!text.includes(name), `${path} references ${name}`);
      }
    }
  });

  // B2 preparation (Agent 1): the only route to production storage is the
  // production gate (code location, then storage verification, then the store).
  test('production storage is reached only through the production gate', () => {
    for (const { path, text } of files) {
      if (path !== 'storage/snapshotStore.ts') assert.ok(!/\bopenSnapshotStore\b/.test(text), `${path} references openSnapshotStore`);
      if (path !== 'storage/snapshotStore.ts' && path !== 'safety/productionGate.ts') {
        assert.ok(!/\bopenProductionSnapshotStore\b/.test(text), `${path} references openProductionSnapshotStore`);
      }
    }
    // B2: production storage ACTIVATED (owner-authorized, 2026-12-14). It opens only
    // through the gate with a fresh verification made by the real query (no injected query).
    const storeSrc = files.find((f) => f.path === 'storage/snapshotStore.ts')!;
    assert.match(storeSrc.text, /^export const PRODUCTION_STORAGE_ENABLED: boolean = true;$/m);
    assert.equal([...storeSrc.text.matchAll(/PRODUCTION_STORAGE_ENABLED(: boolean)?\s*=(?!=)/g)].length, 1, 'assigned exactly once');
    assert.match(storeSrc.text, /if \(deps\.query === undefined && result\.verdict === 'ok' && result\.dataRoot === 'present'\) productionVerifications\.set\(result, Date\.now\(\)\);/);
    assert.match(storeSrc.text, /export async function openProductionSnapshotStore\(verification: StorageRootVerification\): Promise<SnapshotStore> \{\n  if \(!PRODUCTION_STORAGE_ENABLED\) throw refused\('production storage is not enabled in this stage'\);/);
    const commands = files.find((f) => f.path === 'cli/commands.ts')!;
    assert.match(commands.text, /openStore: \(signal\) => openProductionStore\(signal\),/);
    assert.equal([...commands.text.matchAll(/services\.openStore\(cancel\.signal\)/g)].length, 2, 'every store opening carries the cancellation signal');
    const gate = files.find((f) => f.path === 'safety/productionGate.ts')!;
    const body = gate.text.slice(gate.text.indexOf('export async function assertProductionDataAccess'));
    const order = ['assertCodeLocationProtected(', 'verifyProductionStorageRoot)(', "storage.verdict !== 'ok'", "storage.dataRoot !== 'present'"].map((s) => body.indexOf(s));
    assert.ok(order.every((i) => i > 0), 'all checks present');
    assert.deepEqual([...order].sort((a, b) => a - b), order, 'code location first, then storage, verdict, presence');
  });

  test('the physical stage gates are closed in source', () => {
    const guard = files.find((f) => f.path === 'safety/networkGuard.ts')!;
    assert.match(guard.text, /^export const PHYSICAL_EXPERIMENTS_ENABLED: boolean = false;$/m);
    assert.equal([...guard.text.matchAll(/PHYSICAL_EXPERIMENTS_ENABLED(: boolean)?\s*=(?!=)/g)].length, 1, 'assigned exactly once');
    const client = files.find((f) => f.path === 'device/usbWebClient.ts')!;
    // B2 preparation (owner-authorized): physical downloads only for the sequence-bound
    // pdf-download experiment policy while the stage gate is open; pinned exactly.
    // E3e (controlled change, pending Agent 6 review): or the sequence-bound rmdoc-download
    // experiment policy, under the same gate.
    assert.match(client.text, /const downloadEnabled = !usesProductionTransport\(policy\)\n    \|\| \(policy\.name === 'experiment' && \(policy\.experiment === 'pdf-download' \|\| policy\.experiment === 'rmdoc-download'\) && experimentExecutionPermitted\(policy\)\);/);
    assert.match(client.text, /if \(!downloadEnabled\) \{\n\s+throw new BridgeError\('POLICY_VIOLATION', 'Network policy violation: physical downloads are not enabled in this stage'/);
    assert.equal([...client.text.matchAll(/enabled: downloadEnabled,/g)].length, 1);
    const store = files.find((f) => f.path === 'storage/snapshotStore.ts')!;
    assert.match(store.text, /if \(options\.testRoot === undefined\) throw refused\('production storage is not enabled in this stage'\);/);
  });

  test('no source embeds a notebook identifier (no historical-ID fallback)', () => {
    for (const { path, text } of files) {
      assert.doesNotMatch(text, /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i, path);
    }
  });

  test('the command line reads no environment variable and offers no bypass options', () => {
    for (const { path, text } of files) {
      if (!path.startsWith('cli/')) continue;
      assert.doesNotMatch(text, /process\.env/, `${path} reads the environment`);
      const options = [...text.matchAll(/^\s+'?([a-z][a-z-]*)'?: \{ type: '(string|boolean)'/gm)].map((m) => m[1]!);
      for (const option of options) {
        assert.ok(['folder', 'show-names', 'json', 'timeout', 'help', 'id', 'document'].includes(option), `${path}: option --${option}`);
      }
    }
  });

  test('no modifying HTTP methods in production code', () => {
    for (const { path, text } of files) {
      assert.doesNotMatch(text, /method\s*:\s*['"`](POST|PUT|PATCH|DELETE)['"`]/i, path);
      assert.doesNotMatch(text, /['"`](POST|PUT|PATCH|DELETE)['"`]/, path);
    }
  });

  // Which production module may import which network/process/filesystem built-in (TRANSPORT-REVIEW §6).
  // Stage 1C-5 (controlled change, STAGE-1C-TECHNICAL-PLAN.md §9.1, DECISIONS D-037): the storage
  // boundary storage/snapshotStore.ts becomes the only importer of node:fs (snapshot files) and
  // node:crypto (SHA-256 and random identifiers), and may import node:os (temporary-directory
  // containment of test roots). Every other module stays free of filesystem access.
  const ALLOWED_IMPORTS: Record<string, readonly string[]> = {
    http: ['device/usbWebClient.ts'],
    net: ['device/usbWebClient.ts'],
    dgram: ['device/usbRoute.ts'],
    os: ['device/usbRoute.ts', 'cli/doctor.ts', 'storage/snapshotStore.ts'], // doctor: freemem/totalmem only (pre-existing)
    child_process: ['device/windowsRouteQuery.ts'],
    fs: ['storage/snapshotStore.ts'],
    crypto: ['storage/snapshotStore.ts'],
    https: [], tls: [], http2: [], 'fs/promises': [], worker_threads: [], cluster: [], inspector: [], vm: [], v8: [],
  };

  test('network access happens only through the guarded client: no fetch anywhere, no global agent', () => {
    for (const { path, text } of files) {
      assert.doesNotMatch(text, /\bfetch\s*\(/, path);
      assert.doesNotMatch(text, /globalAgent|globalDispatcher/, path);
      assert.doesNotMatch(text, /from\s+['"](undici|axios|node-fetch)['"]/, path);
    }
  });

  test('network, process and filesystem built-ins are imported only by their designated module', () => {
    for (const { path, text } of files) {
      for (const match of text.matchAll(/from\s+['"]node:([a-z_/0-9]+)['"]/g)) {
        const mod = match[1]!;
        if (mod in ALLOWED_IMPORTS) assert.ok(ALLOWED_IMPORTS[mod]!.includes(path), `${path} imports node:${mod}`);
      }
      assert.doesNotMatch(text, /\brequire\s*\(|import\s*\(/, `${path} uses a dynamic import or require`);
    }
  });

  test('no hard-coded remote URLs and no forced process exit in production code', () => {
    for (const { path, text } of files) {
      assert.doesNotMatch(text, /https?:\/\/[a-z0-9]/i, path);
      assert.doesNotMatch(text, /process\.exit\s*\(|process\.kill\s*\(|\.unref\s*\(/, path);
    }
  });

  test('the child process is started only with spawn, without a shell', () => {
    for (const { path, text } of files) {
      if (path !== 'device/windowsRouteQuery.ts') continue;
      assert.doesNotMatch(text, /\b(exec|execSync|execFile|execFileSync|spawnSync|fork)\s*\(/, path);
      assert.match(text, /shell:\s*false/, path);
    }
  });

  test('test-only network mechanisms are referenced only where they are defined', () => {
    for (const { path, text } of files) {
      if (path === 'safety/networkGuard.ts') continue;
      for (const name of ['createLoopbackTestPolicy', 'createLoopbackExperimentPolicy', 'createLoopbackExportTestPolicy', 'NODE_TEST_CONTEXT', 'loopback-test', 'loopback-export-test']) {
        assert.ok(!text.includes(name), `${path} references ${name}`);
      }
      if (path === 'device/usbWebClient.ts') continue;
      for (const name of ['loopbackTestHooks', 'bindAddressOverride']) assert.ok(!text.includes(name), `${path} references ${name}`);
    }
  });

  test('createClientForPolicy is used only by the client module itself', () => {
    for (const { path, text } of files) {
      if (path !== 'device/usbWebClient.ts') assert.ok(!text.includes('createClientForPolicy'), path);
    }
  });

  test('the tablet address appears only in the network guard and the fixed route query', () => {
    for (const { path, text } of files) {
      if (path !== 'safety/networkGuard.ts' && path !== 'device/windowsRouteQuery.ts') assert.ok(!text.includes('10.11.99.1'), path);
    }
  });

  // ---- Stage 1C-5 rules ----

  test('download grants are issued only by export authorization and consumed only by the client', () => {
    for (const { path, text } of files) {
      if (path !== 'device/downloadGrant.ts' && path !== 'device/exportAuthorization.ts') {
        assert.ok(!text.includes('issueDownloadGrant'), `${path} issues download grants`);
      }
      if (path !== 'device/downloadGrant.ts' && path !== 'device/usbWebClient.ts') {
        assert.ok(!text.includes('consumeDownloadGrant'), `${path} consumes download grants`);
      }
      if (path !== 'device/usbWebClient.ts' && path !== 'export/exportPdf.ts') {
        assert.ok(!text.includes('downloadAccessFor'), `${path} uses the download access`);
      }
    }
  });

  // Stage 1C-6 (controlled change): the CLI may call the export orchestration and the
  // store's public entry points (open, allowlist file); storage internals stay out of reach
  // (checked by the CLI rule above).
  test('only the store touches the filesystem; the pure modules import nothing', () => {
    for (const { path, text } of files) {
      if (path !== 'storage/snapshotStore.ts') {
        assert.doesNotMatch(text, /\b(rename|unlink|rmdir|mkdir|writeFile|appendFile|chmod|statfs|realpath)(Sync)?\s*\(/, path);
      }
    }
    for (const path of ['export/pdfFormat.ts', 'storage/manifest.ts']) {
      const file = files.find((f) => f.path === path);
      assert.ok(file, `${path} exists`);
      assert.doesNotMatch(file.text, /from\s+['"]node:/, `${path} imports a Node.js built-in`);
    }
    const paths = files.find((f) => f.path === 'storage/storagePaths.ts');
    assert.ok(paths);
    assert.deepEqual([...paths.text.matchAll(/from\s+['"]node:([a-z_/0-9]+)['"]/g)].map((m) => m[1]), ['path']);
  });

  test('the store never deletes recursively, never forces, and creates files only exclusively', () => {
    const store = files.find((f) => f.path === 'storage/snapshotStore.ts');
    assert.ok(store);
    assert.doesNotMatch(store.text, /recursive\s*:\s*true|force\s*:\s*true|\.rm\s*\(|rmSync|\bcp\s*\(|copyFile/, 'recursive or forced deletion/copy');
    const opens = [...store.text.matchAll(/fsp\.open\(/g)].length;
    const flags = [...store.text.matchAll(/fsp\.open\([^\n]*?, '([a-z+]+)'\)/g)].map((m) => m[1]!);
    assert.ok(opens >= 4, 'expected open calls');
    assert.equal(flags.length, opens, 'every open call names its flag literally');
    for (const flag of flags) assert.ok(flag === 'wx' || flag === 'r', `open flag ${flag}`);
    // Stage 1C-6 (controlled change): the project root is derived ONLY from the store's own
    // module location (one import.meta.url, in productionProjectRoot). B2 preparation
    // (option S): the data root is below LocalAppData, derived ONLY from the process token
    // through exactly one os.userInfo().homedir (GetUserProfileDirectory), never from
    // os.homedir() (USERPROFILE), the current directory or the environment; the storage
    // query cross-checks it against the Windows known folder.
    assert.doesNotMatch(store.text, /process\.cwd|os\.homedir|process\.env\.(?!OneDrive)/, 'production data root source');
    assert.equal([...store.text.matchAll(/homedir/g)].length, 1, 'exactly one profile-directory source');
    assert.match(store.text, /export function productionLocalAppData\(\): string \{\n  return localAppDataFor\(os\.userInfo\(\)\.homedir\);\n\}/);
    assert.equal([...store.text.matchAll(/import\.meta/g)].length, 1);
    assert.match(store.text, /export function productionProjectRoot\(\): string \{\n  const dir = path\.win32\.normalize\(fileURLToPath\(new URL\('\.\.\/\.\.\/', import\.meta\.url\)\)\);/);
    // Nothing creates the data root: the only mkdir calls are below an existing root.
    assert.doesNotMatch(store.text, /mkdir\(root|mkdirSync/, 'data root creation');
  });
});
