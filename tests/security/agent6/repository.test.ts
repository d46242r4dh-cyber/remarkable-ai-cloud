// Agent 6 — repository and development security invariants (S1 section K). Synthetic data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, existsSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { tmpdir } from 'node:os';
import { join, posix, relative } from 'node:path';
import { REPO_ROOT, openFinding, repoPath } from './support.ts';
import { scanText, forbiddenFile } from '../../../scripts/privacyScan.ts';

const AGENT_AREAS = ['src/recognition', 'src/context', 'src/activation', 'src/ai', 'src/output/compose', 'src/subjects', 'src/study'];

function areaFiles(): { path: string; text: string }[] {
  const out: { path: string; text: string }[] = [];
  for (const area of AGENT_AREAS) {
    const root = repoPath(area);
    if (!existsSync(root)) continue;
    for (const p of readdirSync(root, { recursive: true }) as string[]) {
      if (!p.endsWith('.ts')) continue;
      out.push({ path: `${area}/${p.split('\\').join('/')}`, text: readFileSync(join(root, p), 'utf8') });
    }
  }
  return out;
}

/** Blanks the contents of single- and double-quoted string literals (template literals are kept, so
 *  `${...}` expressions stay visible). Used only for word rules that prose can trigger, e.g. "the process." */
function blankQuoted(code: string): string {
  return code.replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/g, (m) => m[0]! + ' '.repeat(m.length - 2) + m[0]!);
}

function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
}

describe('S6-K: agent-area capability boundary (stricter than tests/unit/boundaries.test.ts)', () => {
  // tests/unit/boundaries.test.ts only matches `from 'node:<name>'`, `fetch(`, `require(` and `import(`.
  // Finding S6-K01: bare specifiers ('fs'), process.getBuiltinModule, eval/new Function and indirect
  // fetch are not detected there. This invariant closes the gap for the code that exists today.
  const BUILTINS = 'http|https|net|tls|dgram|http2|child_process|fs|fs/promises|worker_threads|cluster|vm|dns|inspector|module|os|process|v8|repl|wasi';
  const FORBIDDEN: readonly [string, RegExp][] = [
    ['bare or node: built-in import', new RegExp(`from\\s+['"](node:)?(${BUILTINS})['"]`)],
    ['side-effect built-in import', new RegExp(`^\\s*import\\s+['"](node:)?(${BUILTINS})['"]`, 'm')],
    ['process.getBuiltinModule', /getBuiltinModule/],
    ['process.binding / dlopen', /process\s*\.\s*(binding|_linkedBinding|dlopen)/],
    ['eval', /(^|[^\w.])eval\s*\(/],
    ['new Function', /new\s+Function\s*\(|\bFunction\s*\(\s*['"`]/],
    ['fetch reference', /\bfetch\b\s*(\?\.)?\s*\(|globalThis\s*(\.|\[)\s*['"]?fetch/],
    ['dynamic import', /\bimport\s*\(/],
    ['require', /\brequire\s*\(/],
    ['environment access', /process\s*\.\s*env\b/],
    ['WebSocket / XMLHttpRequest / EventSource', /\b(WebSocket|XMLHttpRequest|EventSource)\b/],
    // S2-H: evasion forms that reach the same facilities without naming them directly.
    ['computed access on the global object', /\b(globalThis|global|self)\s*\[/],
    ['Reflect on the global object', /Reflect\s*\.\s*(get|apply|construct)\s*\(\s*(globalThis|global|self)\b/],
    ['Function via constructor chain', /\.\s*constructor\s*\.\s*constructor\b|\[\s*['"]constructor['"]\s*\]\s*\[\s*['"]constructor['"]\s*\]/],
  ];
  // Word rules checked with quoted-string contents blanked (S2 fix: "…for the process." in a
  // biology explanation string at Agent 3 b8cbdf6 was a false positive).
  const WORD_RULES: readonly [string, RegExp][] = [
    ['WebAssembly', /\bWebAssembly\b/],
    ['bare global process', /(^|[^\w.$])process\s*(\.|\[)/],
    // S3-7 additions, from the synthetic evasion probe (docs/agent6/S3-CAPABILITY-BOUNDARY.md §3).
    // Value use only ("(0, eval)", "= eval;"). A bare /eval\b/ hit a regex literal at Agent 4 852abc6 (false positive).
    ['eval reference without a call', /[,(=:?]\s*eval\s*[),;]/],
    ['constructor called directly', /\)\s*\.\s*constructor\s*(\(|\.|\[)|\bgetPrototypeOf\b[^;]*\.\s*constructor\b/],
    ['import.meta.resolve', /\bimport\s*\.\s*meta\s*\.\s*resolve\b/],
    ['Worker / SharedWorker', /\bnew\s+(Shared)?Worker\b/],
    ['string timer', /\bset(Timeout|Interval|Immediate)\s*\(\s*['"`]/],
    ['other runtimes', /\b(Deno|Bun)\s*\./],
    ['navigator / beacon', /\bnavigator\s*\.|\bsendBeacon\b/],
    ['alias of the global object', /=\s*(globalThis|global|self)\s*[;,)]|\(\s*(globalThis|global|self)\s+as\s+\w+\s*\)/],
  ];

  test('no agent-area source reaches network, process, filesystem or dynamic code facilities', () => {
    const files = areaFiles();
    const hits: string[] = [];
    for (const { path, text } of files) {
      const code = stripComments(text);
      for (const [rule, re] of FORBIDDEN) if (re.test(code)) hits.push(`${path}: ${rule}`);
      const unquoted = blankQuoted(code);
      for (const [rule, re] of WORD_RULES) if (re.test(unquoted)) hits.push(`${path}: ${rule}`);
    }
    assert.deepEqual(hits, []);
  });

  // S3-7 non-vacuity: each rule must catch a synthetic sample (assembled here, never executed), and
  // known regex false negatives stay listed so the limitation is visible (S3-CAPABILITY-BOUNDARY §3).
  test('every boundary rule catches its synthetic sample; listed false negatives are documented', () => {
    const E = 'ev' + 'al', G = 'global' + 'This';
    const samples: [string, string][] = [
      ['eval', `${E}('1')`], ['eval reference without a call', `const e = (0, ${E});`], ['new Function', `new Func` + `tion('x')`],
      ['constructor called directly', `Object.getPrototypeOf(async function () {}).constructor('x')`],
      ['import.meta.resolve', 'import.meta.res' + 'olve("x")'], ['Worker / SharedWorker', 'new Wor' + 'ker(u)'],
      ['string timer', `setTimeout('f()', 0)`], ['other runtimes', 'Den' + 'o.readTextFile("x")'],
      ['navigator / beacon', 'navig' + 'ator.sendBeacon(u)'], ['alias of the global object', `const g = ${G};`],
      ['dynamic import', 'await imp' + 'ort(x)'], ['fetch reference', 'fet' + 'ch(u)'],
    ];
    const all = [...FORBIDDEN, ...WORD_RULES];
    for (const [rule, code] of samples) {
      const re = all.find(([r]) => r === rule)?.[1];
      assert.ok(re !== undefined, `rule missing: ${rule}`);
      assert.ok(re.test(code), `rule ${rule} misses its sample`);
    }
    // Documented false negatives (regex is not a boundary): a constructor reached from an arrow
    // function held in a variable, and the global object reached through an array element.
    const knownMisses = ['const F = (() => {}).constr' + 'uctor; F("x")', `const h = [${G}][0]; h[k](u);`];
    for (const code of knownMisses) assert.equal(all.some(([, re]) => re.test(code)), false, `now caught: update S3-CAPABILITY-BOUNDARY §3 (${code})`);
  });

  // S2-H allowlist: rather than enumerate what is forbidden, require every import of agent-area code
  // to resolve inside the agent areas or the shared contracts. Device, network, storage, platform and
  // CLI modules are therefore unreachable even through a new built-in or a relative path.
  // S7: a whole-declaration type-only import or re-export ("import type { X }", "import type X",
  // "import type * as N", "export type { X }", "export type *") is erased by Node's type stripping and
  // loads nothing. "import { type X }", "export { type X }" and "import type from" DO load the module,
  // so they count as runtime imports. The next test checks both directions on the running Node.
  const ALLOWED_ROOTS = [...AGENT_AREAS, 'src/contracts'];
  const IMPORT_RE = /(?:^|[\s;}])(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]|^\s*import\s*['"]([^'"]+)['"]/gm;
  const TYPE_ONLY_RE = /^[\s;}]*(?:import|export)\s+type\s+(?:\{|\*|(?!from\b)[A-Za-z_$][\w$]*\s+from\b)/;
  function outsideImports(files: { path: string; text: string }[]): { hit: string; typeOnly: boolean }[] {
    const out: { hit: string; typeOnly: boolean }[] = [];
    for (const { path, text } of files) {
      for (const m of stripComments(text).matchAll(IMPORT_RE)) {
        const spec = m[1] ?? m[2]!;
        if (!spec.startsWith('.')) { out.push({ hit: `${path}: non-relative import ${spec}`, typeOnly: false }); continue; }
        const target = posix.normalize(posix.join(posix.dirname(path), spec));
        if (!ALLOWED_ROOTS.some((r) => target === r || target.startsWith(`${r}/`))) out.push({ hit: `${path}: ${spec} -> ${target}`, typeOnly: TYPE_ONLY_RE.test(m[0]) });
      }
    }
    return out;
  }

  test('agent-area runtime imports resolve only inside agent areas and src/contracts', () => {
    assert.deepEqual(outsideImports(areaFiles()).filter((h) => !h.typeOnly).map((h) => h.hit), []);
  });

  const hooks = typeof (nodeModule as any).registerHooks === 'function' ? {} : { skip: 'module.registerHooks is not available in this Node' };
  test('S7: the type-only exemption agrees with what the running Node loads (synthetic modules)', hooks, () => {
    const forms: Record<string, string> = {
      whole: "import type { P } from '../platform/p.ts';", multiline: "import type {\n  P,\n} from '../platform/p.ts';",
      defaultType: "import type Q from '../platform/p.ts';", namespaceType: "import type * as N from '../platform/p.ts';",
      reexportType: "export type { P } from '../platform/p.ts';", starType: "export type * from '../platform/p.ts';",
      inline: "import { type P } from '../platform/p.ts';", inlineReexport: "export { type P } from '../platform/p.ts';",
      defaultNamedType: "import type from '../platform/p.ts';", sideEffect: "import '../platform/p.ts';",
    };
    const dir = mkdtempSync(join(tmpdir(), 'a6-type-import-'));
    try {
      mkdirSync(join(dir, 'area')); mkdirSync(join(dir, 'platform'));
      writeFileSync(join(dir, 'platform', 'p.ts'), 'export interface P { a: number }\nexport default class Q {}\n');
      for (const [name, src] of Object.entries(forms)) writeFileSync(join(dir, 'area', `${name}.ts`), `${src}\nexport const x = 1;\n`);
      const probe = [
        "import { registerHooks } from 'node:module';", "import { pathToFileURL } from 'node:url';", 'const loads = {};',
        "registerHooks({ resolve(spec, ctx, next) { const r = next(spec, ctx); if (ctx.parentURL && r.url.endsWith('/platform/p.ts')) loads[ctx.parentURL.slice(ctx.parentURL.lastIndexOf('/') + 1, -3)] = true; return r; } });",
        'for (const f of process.argv.slice(1)) await import(pathToFileURL(f).href);', 'console.log(JSON.stringify(loads));',
      ].join('\n');
      const r = spawnSync(process.execPath, ['--input-type=module', '-e', probe, ...Object.keys(forms).map((n) => join(dir, 'area', `${n}.ts`))], { encoding: 'utf8', timeout: 30_000 });
      assert.equal(r.status, 0, `probe failed: ${r.stderr}`);
      const loads = JSON.parse(r.stdout.trim().split('\n').pop()!) as Record<string, boolean>;
      const typeOnly = Object.fromEntries(Object.entries(forms).map(([name, src]) => {
        const m = [...src.matchAll(IMPORT_RE)];
        assert.equal(m.length, 1, `${name}: the import scan does not see the declaration`);
        return [name, TYPE_ONLY_RE.test(m[0]![0])];
      }));
      for (const name of Object.keys(forms)) assert.equal(typeOnly[name], loads[name] !== true, `${name}: classified ${typeOnly[name] ? 'type-only' : 'runtime'} but Node ${loads[name] ? 'loads' : 'does not load'} the module`);
      assert.ok(Object.values(typeOnly).includes(true) && Object.values(typeOnly).includes(false), 'both directions exercised');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('S7: agent areas hold no executable module file the scans above skip (.js, .mjs, .cjs, .mts, .cts, .tsx, .jsx, .node, .wasm, or no extension)', () => {
    const skipped: string[] = [];
    for (const area of AGENT_AREAS) {
      const root = repoPath(area);
      if (!existsSync(root)) continue;
      for (const p of readdirSync(root, { recursive: true, withFileTypes: true })) {
        if (!p.isFile()) continue;
        if (/\.(m?js|cjs|mts|cts|tsx|jsx|node|wasm)$/i.test(p.name) || !p.name.includes('.')) skipped.push(relative(REPO_ROOT, join(p.parentPath, p.name)).split('\\').join('/'));
      }
    }
    assert.deepEqual(skipped, []);
  });

  test('S7-K08 (Info, TODO): cross-area types come from src/contracts or an agent area (docs/AGENTS.md §3), not by a type-only import from a platform module', openFinding('S7-K08', 'src/recognition/inkRecognition.ts'), () => {
    // At Agent 1 32a2c4b, src/recognition/inkRecognition.ts takes PageExtraction from src/extraction/ by a type-only
    // import. Node erases it (no runtime reach, checked above), but the type bypasses the shared contracts.
    assert.deepEqual(outsideImports(areaFiles()).filter((h) => h.typeOnly).map((h) => h.hit), []);
  });
});

describe('S6-K: tooling areas never reach the network (benchmarks/, tools/, prototypes/, research/, design/)', () => {
  // Benchmarks and tools legitimately read files and spawn local Node children; they must never open
  // a network connection. Results they write are covered by the privacy scan (S6-K05).
  const NET = /from\s+['"](node:)?(http|https|net|tls|dgram|http2|dns)['"]|\bfetch\s*\(|\b(WebSocket|EventSource|XMLHttpRequest)\b|shell\s*:\s*true/;
  test('no benchmark or tool imports a network module, calls fetch or spawns through a shell', () => {
    const hits: string[] = [];
    // S3-7: Agents 10 and 11 add prototypes/, research/ and design/ (11 agents); same rule applies.
    for (const top of ['benchmarks', 'tools', 'prototypes', 'research', 'design']) {
      const root = repoPath(top);
      if (!existsSync(root)) continue;
      for (const p of readdirSync(root, { recursive: true }) as string[]) {
        if (!/\.(ts|mjs|js)$/.test(p)) continue;
        if (NET.test(stripComments(readFileSync(join(root, p), 'utf8')))) hits.push(`${top}/${p}`);
      }
    }
    assert.deepEqual(hits, []);
  });
});

describe('S6-K: privacy scan behaviour (synthetic strings are assembled at runtime)', () => {
  const at = String.fromCharCode(64);
  test('detects token-, key-, e-mail- and profile-path-shaped text', () => {
    const samples: [string, string][] = [
      ['gh' + 'p_' + 'A'.repeat(36), 'access token format'],
      ['-----BEGIN ' + 'PRIVATE KEY-----', 'private key'],
      ['someone' + at + 'mail-host.io', 'e-mail address'],
      ['C:' + '\\Users\\' + 'zzsynthetic9\\notes', 'Windows user profile path'],
      ['api_key = "' + 'x'.repeat(12) + '"', 'credential assignment'],
    ];
    for (const [text, rule] of samples) {
      assert.ok(scanText('f.ts', text).some((f) => f.rule === rule), rule);
    }
  });

  // S3-7, S6-K06 (owner: Agent 1, shared tooling; Agent 6 does not change it). Synthetic shapes the
  // scan misses. Regex scanning is not a complete privacy boundary (S3-CAPABILITY-BOUNDARY §2).
  test('S6-K06: lower-case Windows, Linux and macOS profile paths and bearer-style tokens are detected', openFinding('S6-K06', 'scripts/privacyScan.ts'), () => {
    const bs = '\\';
    const samples = ['c:' + bs + 'users' + bs + 'zzsynthetic9' + bs + 'notes', '/ho' + 'me/zzsynthetic9/project', '/Us' + 'ers/zzsynthetic9/project',
      'ey' + 'JhbGciOiJIUzI1NiJ9.' + 'eyJzdWIiOiIxIn0.' + 'x'.repeat(43), 'Authorization: Bear' + 'er ' + 'Z'.repeat(40)];
    assert.deepEqual(samples.filter((t) => scanText('f.ts', t).length === 0), []);
  });

  test('allows the documented synthetic forms', () => {
    assert.deepEqual(scanText('f.ts', 'reader' + at + 'example.com C:\\Users\\<user>\\x'), []);
  });

  test('never reports matched text (only file, line and rule)', () => {
    const secret = 'gh' + 'p_' + 'B'.repeat(36);
    const findings = scanText('f.ts', `x\n${secret}`);
    assert.equal(findings.length, 1);
    assert.deepEqual(Object.keys(findings[0]!).sort(), ['file', 'line', 'rule']);
    assert.ok(!JSON.stringify(findings).includes(secret));
  });

  test('forbids tablet content, archives, databases, keys and PDFs by name', () => {
    for (const f of ['a/b.rmdoc', 'x.pdf', 'X.PDF', 'k.pem', 'backup.bundle', 'state.sqlite', '.env', '.env.local', 'data/x.json', 'tests/fixtures/private/a.txt']) {
      assert.equal(forbiddenFile(f), true, f);
    }
    assert.equal(forbiddenFile('tests/security/agent6/support.ts'), false);
  });
});

describe('S6-K: ignore rules keep private runtime data out of Git', () => {
  const probe = (paths: string[]) => spawnSync('git', ['check-ignore', '--no-index', '--stdin'], { cwd: REPO_ROOT, input: paths.join('\n'), encoding: 'utf8', shell: false });
  test('synthetic private paths are ignored', () => {
    const paths = ['data/x.json', 'staging/a.part', 'snapshots/s/manifest.json', 'export-allowlist.json', '.env', '.env.prod',
      'secrets/t.txt', 'credentials-local.json', 'n.rmdoc', 'r.pdf', 'tests/fixtures/private/a', 'b.bundle', 'm.db', 'logs/a.log', 'x.log',
      '.claude/settings.local.json', 'local/notes.md'];
    const r = probe(paths);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(r.stdout.split('\n').filter(Boolean).sort(), [...paths].sort());
  });
  test('Agent 6 sources are not ignored', () => {
    const r = probe(['tests/security/agent6/support.ts', 'docs/agent6/SECURITY-FINDINGS.md']);
    assert.equal(r.stdout.trim(), '');
  });
});
