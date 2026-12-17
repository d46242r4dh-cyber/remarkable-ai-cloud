// Agent 6 S4-I — repository privacy negative controls (S6-K05, S6-K06) and exit-code preservation.
// Every sample below is SYNTHETIC and assembled at runtime from fragments, so neither the shared scan
// nor the research rules match this source file itself. No real path, token or identifier is used.
// Regex scanning is never a complete privacy boundary (S3-CAPABILITY-BOUNDARY §2, privacyRules.ts FN-1..6).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, release, tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadOptional, needs, openFinding, present, repoPath } from './support.ts';
import { researchScan } from './privacyRules.ts';

const SCAN = 'scripts/privacyScan.ts';
const P: any = await loadOptional(SCAN);
const RPM: any = await loadOptional('benchmarks/agent7/lib/resourcePolicy.ts');
const bs = '\\';
const NAME = 'zz' + 'synth' + 'etic' + '7';                       // a synthetic, non-placeholder user name
const SAMPLES: Record<string, string> = {
  'windows lower-case': 'c:' + bs + 'users' + bs + NAME + bs + 'notes',
  'windows doubled backslashes': 'C:' + bs + bs + 'Users' + bs + bs + NAME,
  'windows mixed case forward slash': 'c:/USERS/' + NAME + '/x',
  'linux home': '/ho' + 'me/' + NAME + '/project',
  'macos user': '/Us' + 'ers/' + NAME + '/project',
  'jwt': 'ey' + 'JhbGciOiJIUzI1NiJ9.' + 'ey' + 'JzdWIiOiIxIn0.' + 'x'.repeat(43),
  'bearer': 'Authorization: Bear' + 'er ' + 'Z'.repeat(40),
  'private url': 'http' + '://192.' + '168.7.7:8080/api',
  'private host': 'https' + '://nas.' + 'lan/share',
  'device serial': 'R' + 'M110-' + '123-' + '45678',
  'benchmark metadata': '"os' + 'Release": "6.1.0-synthetic", "cp' + 'u": "Synthetic CPU @ 1.00GHz"',
  'child error with path': 'Error: spawn x EN' + 'OENT /ho' + 'me/' + NAME + '/bin/x',
};
const PLACEHOLDERS = ['C:' + bs + 'Users' + bs + '<user>' + bs + 'x', '/ho' + 'me/user/project', '/Us' + 'ers/<owner>/x', 'http' + '://10.11.99.1/documents/', 'see the /home/ directory'];

describe('S4-I research rules: synthetic negative controls (research only, not a boundary)', () => {
  test('every synthetic sample is detected by the research rules (non-vacuity of the rules)', () => {
    for (const [name, s] of Object.entries(SAMPLES)) assert.ok(researchScan(s).length > 0, `${name} not detected`);
  });

  test('documented placeholders are allowed (no false positive on the project\'s own conventions)', () => {
    for (const s of PLACEHOLDERS) assert.deepEqual(researchScan(s), [], s);
  });

  test('findings never contain the matched text', () => {
    const f = researchScan('x\n' + SAMPLES['bearer']);
    assert.equal(f.length, 1);
    assert.deepEqual(Object.keys(f[0]!).sort(), ['line', 'rule']);
    assert.ok(!JSON.stringify(f).includes('Z'.repeat(20)));
  });

  test('documented false negatives are still missed (the limits stay honest: FN-1, FN-2, FN-4)', () => {
    const missed = [
      '"C:' + bs + bs + 'Us" + "ers' + bs + bs + NAME + '"',             // FN-1 split by concatenation
      '%USERPROFILE%' + bs + 'notes',                                    // FN-2 environment variable
      '$HOME/project', '~/project',                                      // FN-2
      'token=' + 'q'.repeat(10) + '9'.repeat(10) + 'w'.repeat(12),       // FN-4 opaque token without a prefix
    ];
    for (const s of missed) assert.deepEqual(researchScan(s), [], `a documented false negative is now detected; update FN list: ${s.slice(0, 12)}`);
  });

  test('Agent 6\'s own directories are clean under the research rules', () => {
    for (const dir of ['tests/security/agent6', 'docs/agent6']) {
      if (!present(dir)) continue;
      for (const f of readdirSync(repoPath(dir))) {
        if (!/\.(ts|md)$/.test(f)) continue;
        const hits = researchScan(readFileSync(repoPath(`${dir}/${f}`), 'utf8'));
        assert.deepEqual(hits, [], `${dir}/${f}: ${JSON.stringify(hits)}`);
      }
    }
  });
});

describe('S4-I shared scan (Agent 1 scripts/privacyScan.ts): coverage gaps and exit codes', () => {
  test('S6-K06: the shared scan detects case-variant Windows, Linux and macOS profile paths, JWTs and bearer credentials', openFinding('S6-K06', SCAN), () => {
    const names = ['windows lower-case', 'windows mixed case forward slash', 'linux home', 'macos user', 'jwt', 'bearer'];
    assert.deepEqual(names.filter((n) => P.scanText('f.ts', SAMPLES[n]!).length === 0), []);
  });

  test('S6-K06b: the shared scan detects private-network URLs, device serial shapes and machine metadata', openFinding('S6-K06', SCAN), () => {
    const names = ['private url', 'private host', 'device serial', 'benchmark metadata', 'child error with path'];
    assert.deepEqual(names.filter((n) => P.scanText('f.ts', SAMPLES[n]!).length === 0), []);
  });

  test('control: the shared scan DOES detect the shapes it documents (so the K06 gaps are real gaps)', needs(SCAN), () => {
    assert.ok(P.scanText('f.ts', 'C:' + bs + 'Users' + bs + NAME + bs + 'x').length > 0);
    assert.ok(P.scanText('f.ts', 'gh' + 'p_' + 'B'.repeat(36)).length > 0);
  });

  function tempRepo(content: string | null) {
    const dir = mkdtempSync(join(tmpdir(), 'a6-scan-'));
    spawnSync('git', ['init', '-q'], { cwd: dir, shell: false });
    writeFileSync(join(dir, 'notes.ts'), content ?? 'export const clean = 1;\n');
    return dir;
  }
  const runScan = (cwd: string) => spawnSync(process.execPath, [repoPath(SCAN)], { cwd, encoding: 'utf8', shell: false });

  test('the scan exits non-zero on a finding and zero on a clean tree (exit code is the gate)', needs(SCAN), () => {
    const bad = tempRepo('const p = "C:' + bs + bs + 'Users' + bs + bs + NAME + '";\n');
    const good = tempRepo(null);
    try {
      const rb = runScan(bad); const rg = runScan(good);
      assert.equal(rb.status, 1, `finding must exit 1 (got ${rb.status}): ${rb.stdout}`);
      assert.equal(rg.status, 0, `clean tree must exit 0 (got ${rg.status}): ${rg.stdout}${rg.stderr}`);
      assert.ok(!rb.stderr.includes(NAME), 'the scan output must not echo the matched text');
    } finally { rmSync(bad, { recursive: true, force: true }); rmSync(good, { recursive: true, force: true }); }
  });

  test('a pipeline masks the scan\'s exit code unless pipefail is set (the S3 incident, reproduced)', needs(SCAN), () => {
    const bad = tempRepo('const p = "C:' + bs + bs + 'Users' + bs + bs + NAME + '";\n');
    try {
      const cmd = `"${process.execPath}" "${repoPath(SCAN)}" 2>&1 | tail -1`;
      const masked = spawnSync('bash', ['-c', cmd], { cwd: bad, encoding: 'utf8' });
      const kept = spawnSync('bash', ['-c', `set -o pipefail; ${cmd}`], { cwd: bad, encoding: 'utf8' });
      assert.equal(masked.status, 0, 'control: without pipefail the failing scan is hidden by tail');
      assert.equal(kept.status, 1, 'with pipefail the failing scan must stop the checkpoint');
    } finally { rmSync(bad, { recursive: true, force: true }); }
  });
});

describe('S4-I benchmark metadata (S6-K05, Agent 7 benchmarks)', () => {
  const RUN = 'benchmarks/agent7/run.ts';
  // Every Agent 7 runner that writes committed result files.
  const WRITERS = [RUN, 'benchmarks/agent7/resilience/run.ts', 'benchmarks/agent7/e3a/extraction.ts', 'benchmarks/agent7/advanced/a11.ts'];
  const writers = () => WRITERS.filter((f) => present(f)).map((f) => ({ f, src: readFileSync(repoPath(f), 'utf8') }));
  test('S6-K05: benchmark result records do not store the exact OS release or CPU model string (independently verified fixed at Agent 7 1447ae0; failed at a154b5d)', needs(RUN), () => {
    for (const { f, src } of writers()) {
      assert.ok(!/os\.release\(\)/.test(src), `${f}: the exact OS release is recorded in committed results`);
      assert.ok(!/cpus\(\)\[0\]/.test(src), `${f}: the exact CPU model is recorded in committed results`);
    }
    const src = readFileSync(repoPath(RUN), 'utf8');
    assert.ok(/envLabel\(|os\.(cpus|totalmem)\(\)/.test(src), 'non-vacuity: the runner must record machine information at all');
    if (typeof RPM?.envLabel === 'function') {
      const label = JSON.stringify(RPM.envLabel());
      assert.ok(!label.includes(release()), 'envLabel records the exact OS release');
      const model = cpus()[0]?.model;
      if (model) assert.ok(!label.includes(model), 'envLabel records the CPU model');
    }
  });

  test('S6-K05b: a child process stderr is not copied into committed results (independently verified fixed at Agent 7 1447ae0; failed at a154b5d)', needs(RUN), () => {
    for (const { f, src } of writers()) {
      assert.ok(!/stderr\s*:\s*\(?\s*r\.stderr|\$\{[^}]*r\.stderr/.test(src), `${f}: raw stderr text (which can hold local paths) is stored in results`);
    }
  });
});

describe('S5-I notebook identifiers (control)', () => {
  test('a non-synthetic UUID (notebook/document id shape) is detected; the documented synthetic UUID forms are allowed', needs(SCAN), () => {
    // S5 correction of an Agent 6 assumption: the shared scan DOES flag UUIDs outside its synthetic list.
    const uuid = ['3f2a', '9c41'].join('') + '-' + '7b1e-4d2a-9f00-' + '0123456789ab';
    assert.ok(P.scanText('f.ts', `const doc = "${uuid}";`).length > 0, 'a notebook-shaped UUID was not detected');
    assert.equal(P.scanText('f.ts', 'const doc = "' + '00000000-0000-4000-8000-' + '000000000001";').length, 0, 'control: synthetic placeholder');
  });
});
