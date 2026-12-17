// Agent 7 P7.3 Part O: compare test failures by exact identity (suite path > test name), not by count.
//
//   node --test --test-concurrency=1 --test-reporter=tap > before.tap   (in checkout A; likewise after.tap in B)
//   node benchmarks/agent7/tools/test-identity.ts before.tap after.tap [--json=out.json] [--before=<id>] [--after=<id>]
//
// Only leaf failures are compared (a failing suite whose children failed is not counted twice).
import { readFileSync, writeFileSync } from 'node:fs';

export function leafFailures(tap: string): Set<string> {
  const stack: string[] = [];
  const out = new Set<string>();
  for (const line of tap.split('\n')) {
    let m = /^(\s*)# Subtest: (.*)$/.exec(line);
    if (m) { const d = m[1]!.length / 4; stack.length = d; stack[d] = m[2]!.trim(); continue; }
    m = /^(\s*)not ok \d+ - (.*?)(?: # .*)?$/.exec(line);
    if (m) { const d = m[1]!.length / 4; out.add([...stack.slice(0, d), m[2]!.trim()].join(' > ')); }
  }
  return new Set([...out].filter((f) => ![...out].some((o) => o !== f && o.startsWith(`${f} > `))));
}

export function compareFailures(before: Set<string>, after: Set<string>): { fixed: string[]; introduced: string[]; persisting: number } {
  return {
    fixed: [...before].filter((x) => !after.has(x)).sort(),
    introduced: [...after].filter((x) => !before.has(x)).sort(),
    persisting: [...before].filter((x) => after.has(x)).length,
  };
}

if (import.meta.main) {
  const [a, b] = process.argv.slice(2).filter((x) => !x.startsWith('--'));
  if (a === undefined || b === undefined) { console.error('usage: test-identity.ts before.tap after.tap [--json=out.json]'); process.exit(2); }
  const opt = (n: string) => process.argv.find((x) => x.startsWith(`--${n}=`))?.slice(n.length + 3);
  const tapA = readFileSync(a, 'utf8'), tapB = readFileSync(b, 'utf8');
  const count = (t: string, k: string) => Number(new RegExp(`^# ${k} (\\d+)$`, 'm').exec(t)?.[1] ?? NaN);
  const before = leafFailures(tapA), after = leafFailures(tapB);
  const r = { before: { id: opt('before') ?? null, tests: count(tapA, 'tests'), fail: count(tapA, 'fail'), leafFailures: before.size },
    after: { id: opt('after') ?? null, tests: count(tapB, 'tests'), fail: count(tapB, 'fail'), leafFailures: after.size }, ...compareFailures(before, after) };
  console.log(JSON.stringify(r, null, 1));
  const out = opt('json');
  if (out !== undefined) writeFileSync(out, `${JSON.stringify({ generatedAt: new Date().toISOString(), node: process.version, platform: process.platform, ...r }, null, 1)}\n`);
}
