// Agent 7 P7.2 Part G: Agent 4's record checksum (`fingerprint` = two FNV-1a passes, the second over a
// concatenated copy) vs an exact fused single-loop equivalent. Research only; Agent 4 owns text.ts.
//   node benchmarks/agent7/learning/fingerprint.ts --a4=<checkout> [--write]
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const TAG = ((t) => { if (t !== undefined && !/^[a-z0-9-]{1,32}$/.test(t)) throw new Error('invalid --tag'); return t ? `-${t}` : ''; })(process.argv.find((a) => a.startsWith('--tag='))?.slice(6));

/** Bit-identical to fnv1a(text) + fnv1a('\u0001' + text): both lanes in one pass, no string copy. */
export function fingerprintFused(text: string): string {
  let h1 = 0x811c9dc5;
  let h2 = Math.imul(0x811c9dc5 ^ 1, 0x01000193) >>> 0; // the '\u0001' prefix of the second pass
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x01000193) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

async function main(): Promise<void> {
  const root = process.argv.find((a) => a.startsWith('--a4='))?.slice(5);
  if (root === undefined) throw new Error('--a4=<checkout> required');
  const { fingerprint } = await import(pathToFileURL(join(root, 'src/study/text.ts')).href) as { fingerprint(s: string): string };
  // Equality on adversarial strings: empty, surrogates, NUL, \u0001 prefixes, long JSON-like bodies.
  let seed = 11; const rnd = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 2 ** 32; };
  const samples = ['', '\u0001', '\u0000', '😀', 'a'.repeat(1000)];
  for (let i = 0; i < 2000; i++) samples.push(Array.from({ length: Math.floor(rnd() * 200) }, () => String.fromCharCode(Math.floor(rnd() * 0xffff))).join(''));
  const mismatches = samples.filter((s) => fingerprint(s) !== fingerprintFused(s)).length;
  const rows: Record<string, unknown>[] = [];
  for (const kb of [20, 80, 300, 720]) {
    const body = JSON.stringify(Array.from({ length: kb * 7 }, (_, k) => ({ topicId: `math.t${k % 7}`, subject: 'mathematics', activity: 'practice', outcome: 'correct', hintsUsed: 0, difficulty: 3, at: new Date(1.7e12 + k * 1000).toISOString() }))).slice(0, kb * 1024);
    const time = (f: (s: string) => string): number => { for (let w = 0; w < 3; w++) f(body); const t = performance.now(); for (let r = 0; r < 20; r++) f(body); return Math.round(((performance.now() - t) / 20) * 1000) / 1000; };
    rows.push({ kb, current: time(fingerprint), fused: time(fingerprintFused) });
  }
  const out = { generatedAt: new Date().toISOString(), node: process.version, equalitySamples: samples.length, mismatches, rows };
  console.log(JSON.stringify(out));
  if (process.argv.includes('--write')) {
    const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'results'); mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `a4-fingerprint${TAG}.json`), `${JSON.stringify(out, null, 1)}\n`);
    writeFileSync(join(dir, `a4-fingerprint${TAG}.md`), ['# Agent 7 P7.2 Part G: record checksum cost (Agent 4 `fingerprint`) vs fused exact equivalent', '',
      `Generated ${out.generatedAt} by \`node benchmarks/agent7/learning/fingerprint.ts --a4=<checkout> --write\` (cloud). Output equality: ${mismatches} mismatches in ${samples.length} samples (empty, NUL, surrogates, random UTF-16).`, '',
      '| Body KB | Current ms per call | Fused ms per call |', '|---:|---:|---:|', ...rows.map((r) => `| ${r.kb} | ${r.current} | ${r.fused} |`), '',
      'Each learning-memory record costs one encode (1 call) and one decode (1 call, after JSON.stringify of the parsed data) per read-modify-write.', ''].join('\n'));
  }
}
if (import.meta.main) await main();
