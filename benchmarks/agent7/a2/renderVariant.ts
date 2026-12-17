// Agent 7 runtime task 6: an EXACT fast path for Agent 2's command-line check (S6-E07 family), produced as a
// runtime patch of a copy of Agent 2's checkout (nothing of Agent 2's is modified or copied into this repository).
//
// Profile (cloud [M], a7070af, 400-paragraph response): commandSkeleton is the largest self-time item of
// renderResponsePdf, because the wrap guard and the drawn-baseline read-back (S6-E07f/g/h) call commandLine on
// every candidate and drawn line, and each call runs slice → replace → NFKC → replace → NFKD → replace → loop.
//
// The patch adds a branch for lines that are entirely ASCII and computes the SAME skeleton without the Unicode
// passes. Exactness for an ASCII string s:
//   - INVISIBLE matches no ASCII code point (its smallest member is U+00AD; the tag range is a surrogate pair);
//   - NFKC and NFKD map every ASCII code point to itself, and \p{M} matches none;
//   - the LOOKALIKE keys that are ASCII are | 0 1 5 $ @ 4 3 (each maps to one Latin capital); every other key is
//     non-ASCII and cannot occur;
//   - toUpperCase on ASCII maps a–z to A–Z only; the final filter keeps A–Z.
// Non-ASCII lines take Agent 2's original path unchanged. No check is removed or skipped: every line that was
// judged is still judged, with an identical result (differential tests in test/renderVariant.test.ts).
import { cpSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const FILE = join('src', 'output', 'compose', 'commandSafety.ts');
const ANCHOR = `export function commandSkeleton(line: string): string {
  const s = String(line).slice(0, 400).replace(INVISIBLE, '')`;
const PATCHED = `/** Agent 7 variant: exact skeleton of an all-ASCII line (see benchmarks/agent7/a2/renderVariant.ts). */
const ASCII_ONLY = /^[\\x00-\\x7F]*$/;
const ASCII_LOOKALIKE: Readonly<Record<string, string>> = { '|': 'I', '0': 'O', '1': 'I', '5': 'S', '$': 'S', '@': 'A', '4': 'A', '3': 'E' };
function asciiSkeleton(s: string): string {
  const t = s.replace(/\\\\[A-Za-z]+/g, ' ');
  let out = '';
  for (let i = 0; i < t.length; i++) {
    const ch = t[i]!;
    const c = ch.charCodeAt(0);
    if (c >= 65 && c <= 90) out += ch;
    else if (c >= 97 && c <= 122) out += String.fromCharCode(c - 32);
    else { const m = ASCII_LOOKALIKE[ch]; if (m !== undefined) out += m; }
  }
  return out;
}
export function commandSkeleton(line: string): string {
  const s0 = String(line).slice(0, 400);
  if (ASCII_ONLY.test(s0)) return asciiSkeleton(s0);
  const s = s0.replace(INVISIBLE, '')`;
/** The ASCII keys of Agent 2's LOOKALIKE table must be exactly the ones the fast path maps. */
const EXPECTED_ASCII_KEYS = '$01345@|';

export interface Built { root: string; sourceSha256: string }

/** Copies the checkout (without .git and node_modules) and patches commandSafety.ts. Fails loudly on drift. */
export function buildRenderVariant(a2Root: string): Built {
  const src = readFileSync(join(a2Root, FILE), 'utf8');
  const sourceSha256 = createHash('sha256').update(src).digest('hex');
  const n = src.split(ANCHOR).length - 1;
  if (n !== 1) throw new Error(`anchor found ${n} times in Agent 2's commandSafety.ts: the variant must be re-derived`);
  const table = src.slice(src.indexOf('const LOOKALIKE'), src.indexOf('const COMMANDS'));
  const asciiKeys = [...table.matchAll(/'((?:\\.|[^'\\])+)': '[A-Z]+'/g)].map((m) => m[1]!).filter((k) => /^[\x00-\x7F]$/.test(k)).sort().join('');
  if (asciiKeys !== EXPECTED_ASCII_KEYS) throw new Error(`LOOKALIKE ASCII keys changed (${asciiKeys}): the variant must be re-derived`);
  const root = join(tmpdir(), `agent7-a2-render-${sourceSha256.slice(0, 12)}`);
  if (!existsSync(join(root, FILE))) {
    mkdirSync(root, { recursive: true });
    cpSync(a2Root, root, { recursive: true, filter: (p) => !/[\\/](\.git|node_modules)$/.test(p) });
  }
  writeFileSync(join(root, FILE), src.replace(ANCHOR, () => PATCHED)); // a function: PATCHED contains $' (a replacement pattern)
  return { root, sourceSha256 };
}

export const urlOf = (root: string, rel: string) => pathToFileURL(join(root, rel)).href;
