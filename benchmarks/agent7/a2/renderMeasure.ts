// Agent 7 runtime task 6: differential check and benchmark of the exact ASCII fast path (renderVariant.ts) against
// Agent 2's original renderer, both loaded from the same checkout. Any difference fails the run (exit 1).
//
//   node --expose-gc benchmarks/agent7/a2/renderMeasure.ts --a2=<checkout> [--random=200000] [--write] [--tag=x]
//
// Differential corpus (synthetic): every ASCII string of length 1 and 2; seeded random ASCII strings weighted toward
// command letters, look-alike digits, spaces, punctuation and TeX macros; seeded random non-ASCII strings (look-alikes,
// full-width forms, combining marks, invisible and bidi characters); every string literal in Agent 2's command-safety
// tests. Compared: commandSkeleton, commandLine, defuseCommandText. Then renderResponsePdf bytes (sha256) for plain
// and command-trap responses. Cloud [M] only.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { buildRenderVariant, FILE } from './renderVariant.ts';
import { envLabel } from '../lib/resourcePolicy.ts';
import { createRng } from '../lib/prng.ts';

type M = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const HERE = dirname(fileURLToPath(import.meta.url));
const sha = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex');
const med = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return Math.round(s[s.length >> 1]! * 100) / 100; };

function corpus(randomN: number): { ascii: string[]; nonAscii: string[] } {
  const ascii: string[] = [];
  for (let a = 0; a < 128; a++) { ascii.push(String.fromCharCode(a)); for (let b = 0; b < 128; b++) ascii.push(String.fromCharCode(a, b)); }
  const rng = createRng(7); const rnd = rng.next;
  const pick = <T,>(xs: readonly T[]) => rng.pick(xs);
  const parts = ['A', 'N', 'S', 'W', 'E', 'R', 'V', 'L', 'O', 'C', 'K', 'U', 'I', 'a', 'n', 's', 'w', 'e', 'r', 'l', 'o', 'c', 'k', 'u', 'i',
    '0', '1', '3', '4', '5', '$', '@', '|', ' ', ' ', '.', '-', '_', '"', '\'', '{', '}', '\\', '\\text{', '\\mathrm{', '\\ ', '\t', '\n', 'x', 'q', 'Z'];
  for (let i = 0; i < randomN; i++) { let s = ''; const len = Math.floor(rnd() * 24); for (let j = 0; j < len; j++) s += pick(parts); ascii.push(s); }
  for (const w of ['ANSWER', 'ANSVVER', 'LOCK AI', 'UNLOCK AI', 'LOCKAL', 'UNL0CK A1', 'A N S W E R', '"Unlock AI."', '\\text{ANSWER}', 'answer', 'write ANSWER again'])
    ascii.push(w, w.toLowerCase(), ` ${w} `, `${w}.`, `-${w}-`);
  const uni = ['А', 'а', 'Ν', 'ν', 'Ι', 'Ο', 'Ш', 'ı', 'ℓ', 'ß', 'Ａ', 'Ｎ', 'Ｓ', '𝐀', '𝐍', '́', '̲', '​', '­', '⁠', '‮', '⁦', '﻿', 'é', 'Å', '·', '“', '”', '…', ' '];
  const nonAscii: string[] = [];
  for (let i = 0; i < Math.max(1000, randomN >> 2); i++) {
    let s = ''; const len = 1 + Math.floor(rnd() * 16);
    for (let j = 0; j < len; j++) s += rnd() < 0.35 ? pick(uni) : pick(parts);
    if (/^[\x00-\x7F]*$/.test(s)) s += pick(uni);
    nonAscii.push(s);
  }
  for (const w of ['АNSWER', 'ＡＮＳＷＥＲ', '𝐀𝐍𝐒𝐖𝐄𝐑', 'Ánswer', 'An\u200Bswer', 'A\u0332NSWER', 'UNLОCK AI', 'ʟOCK AI', '\u202EANSWER\u202C', 'unlock\u00A0ai', '“UNLOCK AI.”'])
    nonAscii.push(w, ` ${w} `, `${w}.`);
  return { ascii, nonAscii };
}

/** String literals of Agent 2's command-safety tests (read, never copied into this repository). */
function testLiterals(root: string): string[] {
  const out: string[] = [];
  for (const f of ['commandSafety.test.ts', 'commandRows.test.ts']) {
    let src = ''; try { src = readFileSync(join(root, 'tests', 'unit', 'compose', f), 'utf8'); } catch { continue; }
    for (const m of src.matchAll(/'((?:\\.|[^'\\\n])*)'|`((?:\\.|[^`\\$])*)`/g)) {
      const raw = m[1] ?? m[2] ?? '';
      try { out.push(JSON.parse('"' + raw.replace(/\\'/g, '\'').replace(/"/g, '\\"') + '"')); } catch { out.push(raw); }
    }
  }
  return out;
}

const response = (paragraphs: number, blocks: M[] = []): M => ({
  v: 1, requestKey: 'act-v2-bench', title: 'AI response · p1 · 2026-12-15 1000', style: 'detailed', warnings: [],
  provenance: { recognizer: 'synthetic-fixture', recognition: 'mock', llm: 'stub', verified: false },
  blocks: [{ type: 'notice', text: 'Interim response document.' }, { type: 'heading', text: 'Synthetic heading' }, ...blocks,
    ...Array.from({ length: paragraphs }, (_, i) => ({ type: 'paragraph', text: `Step ${i}: synthetic explanation sentence with several words to wrap across the line width of the page. `.repeat(3) }))],
});
/** Responses whose layout would draw a command word on a baseline of its own: they exercise the fallbacks. */
function traps(): M[] {
  const words = ['ANSWER', 'UNLOCK AI', 'LOCK AI', 'A N S W E R', 'UNL0CK A1', 'АNSWER', 'ＡＮＳＷＥＲ', 'An​swer', 'Ánswer'];
  const out: M[] = [];
  for (const w of words) {
    const filler = 'word '.repeat(13);
    out.push(response(2, [
      { type: 'paragraph', text: `${w}` }, { type: 'paragraph', text: `${filler}${w} and more text after it` },
      { type: 'heading', text: w }, { type: 'latex', latex: `\\begin{aligned} x &= 1 \\\\ \\text{${w}} \\end{aligned}` },
      { type: 'notice', text: `Write ${w} again on a new page.` },
      { type: 'transcript', lines: [{ text: w, confidence: 0.9 }, { text: `the line ${w}`, confidence: 0.8 }] },
      { type: 'source', label: w },
    ]));
  }
  return out;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const root = args.find((a) => a.startsWith('--a2='))?.slice(5);
  if (!root) throw new Error('--a2=<checkout> required');
  const tag = args.find((a) => a.startsWith('--tag='))?.slice(6) ?? '';
  if (tag && !/^[a-z0-9-]{1,32}$/.test(tag)) throw new Error('tag must match ^[a-z0-9-]{1,32}$');
  const randomN = Number(args.find((a) => a.startsWith('--random='))?.slice(9) ?? 200000);
  const built = buildRenderVariant(root);
  const imp = (r: string, rel: string) => import(pathToFileURL(join(r, rel)).href);
  const O = await imp(root, FILE), V = await imp(built.root, FILE);
  const OC = await imp(root, 'src/output/compose/index.ts'), VC = await imp(built.root, 'src/output/compose/index.ts');

  // ---- differential: functions
  const { ascii, nonAscii } = corpus(randomN);
  const lits = testLiterals(root);
  const mism: M[] = []; const fired = { ascii: 0, nonAscii: 0, literals: 0 };
  const check = (set: keyof typeof fired, s: string) => {
    const a = [O.commandSkeleton(s), O.commandLine(s), JSON.stringify(O.defuseCommandText(s))];
    const b = [V.commandSkeleton(s), V.commandLine(s), JSON.stringify(V.defuseCommandText(s))];
    if (a[1] !== null) fired[set]++;
    if (a[0] !== b[0] || a[1] !== b[1] || a[2] !== b[2]) mism.push({ set, input: JSON.stringify(s).slice(0, 80), original: a.map(String), variant: b.map(String) });
  };
  for (const s of ascii) check('ascii', s);
  for (const s of nonAscii) check('nonAscii', s);
  for (const s of lits) check('literals', s);

  // ---- differential: PDF bytes
  const pdfCases: M[] = [];
  for (const [name, r] of [['plain-5', response(5)], ['plain-100', response(100)], ['plain-400', response(400)], ...traps().map((t, i) => [`trap-${i}`, t] as const)] as const) {
    const a = OC.renderResponsePdf(r) as Uint8Array, a2 = OC.renderResponsePdf(r) as Uint8Array, b = VC.renderResponsePdf(r) as Uint8Array;
    const text = Buffer.from(a).toString('latin1');
    pdfCases.push({ name, bytes: a.length, deterministic: sha(a) === sha(a2), identical: sha(a) === sha(b), withheldNotice: text.includes('not shown: its layout') });
  }
  const pdfMismatch = pdfCases.filter((c) => !c.identical || !c.deterministic);

  // ---- benchmark (alternating, after warm-up)
  const timing: M[] = [];
  for (const n of [5, 100, 400]) {
    const r = response(n); const to: number[] = [], tv: number[] = [];
    for (let i = 0; i < 3; i++) { OC.renderResponsePdf(r); VC.renderResponsePdf(r); }
    for (let i = 0; i < 15; i++) {
      (globalThis as M).gc?.(); let t = performance.now(); OC.renderResponsePdf(r); to.push(performance.now() - t);
      (globalThis as M).gc?.(); t = performance.now(); VC.renderResponsePdf(r); tv.push(performance.now() - t);
    }
    timing.push({ paragraphs: n, originalMedianMs: med(to), variantMedianMs: med(tv), speedup: Math.round(med(to) / med(tv) * 100) / 100 });
  }
  const line = 'Step 12: synthetic explanation sentence with several words to wrap';
  const micro = (F: M) => { const t = performance.now(); for (let i = 0; i < 200000; i++) F.commandLine(line); return Math.round((performance.now() - t) / 200000 * 1e6); };
  micro(O); micro(V);
  const commandLineNs = { original: micro(O), variant: micro(V) };

  const head = execFileSync('git', ['-C', root, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
  const out = {
    generatedAt: new Date().toISOString(), evidence: 'M (cloud container)', a2: head, commandSafetySha256: built.sourceSha256, env: envLabel(),
    differential: { asciiInputs: ascii.length, nonAsciiInputs: nonAscii.length, testLiterals: lits.length, commandsDetected: fired, mismatches: mism.length, firstMismatches: mism.slice(0, 5) },
    pdf: { cases: pdfCases.length, withheldNotice: pdfCases.filter((c) => c.withheldNotice).length, mismatches: pdfMismatch.length, rows: pdfCases },
    timing, commandLineNsPerCall: commandLineNs,
  };
  console.log(JSON.stringify({ differential: out.differential, pdf: { cases: out.pdf.cases, withheldNotice: out.pdf.withheldNotice, mismatches: out.pdf.mismatches }, timing, commandLineNs }, null, 1));
  if (args.includes('--write')) {
    const dir = join(HERE, '..', 'results'); mkdirSync(dir, { recursive: true });
    const f = join(dir, `a2-render-variant${tag ? '-' + tag : ''}.json`);
    writeFileSync(f, JSON.stringify(out, null, 2) + '\n'); console.log('wrote', f.slice(f.indexOf('benchmarks')));
  }
  if (mism.length > 0 || pdfMismatch.length > 0) process.exitCode = 1;
}
await main();
