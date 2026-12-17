// Agent 9 R9.2 G: an INDEPENDENT minimal reader for the uncompressed PDFs Agent 2 writes. It does not
// import Agent 2's code; the encodings below come from the published WinAnsi (cp1252) and Adobe
// Symbol tables. It answers three narrow questions:
//   - structure: is the file self-consistent (xref offsets, /Count, stream lengths)?
//   - text: which characters can a text extractor recover, page by page?
//   - bounds: does every drawn point and every text origin fall inside its page's MediaBox?
// It is NOT a renderer: it says nothing about visual readability or tablet behaviour.
import assert from 'node:assert/strict';

export const latin1 = (b: Uint8Array) => new TextDecoder('latin1').decode(b);

/** cp1252 differs from latin1 only in 0x80–0x9F. */
const CP1252: Record<number, string> = {
  0x80: '€', 0x82: '‚', 0x83: 'ƒ', 0x84: '„', 0x85: '…', 0x86: '†', 0x87: '‡', 0x88: 'ˆ', 0x89: '‰', 0x8a: 'Š', 0x8b: '‹', 0x8c: 'Œ', 0x8e: 'Ž',
  0x91: '‘', 0x92: '’', 0x93: '“', 0x94: '”', 0x95: '•', 0x96: '–', 0x97: '—', 0x98: '˜', 0x99: '™', 0x9a: 'š', 0x9b: '›', 0x9c: 'œ', 0x9e: 'ž', 0x9f: 'Ÿ',
};
/** Adobe Symbol encoding: the subset a secondary-school document can need. */
const SYMBOL: Record<number, string> = {
  0x41: 'Α', 0x42: 'Β', 0x43: 'Χ', 0x44: 'Δ', 0x45: 'Ε', 0x46: 'Φ', 0x47: 'Γ', 0x48: 'Η', 0x49: 'Ι', 0x4b: 'Κ', 0x4c: 'Λ', 0x4d: 'Μ', 0x4e: 'Ν', 0x4f: 'Ο',
  0x50: 'Π', 0x51: 'Θ', 0x52: 'Ρ', 0x53: 'Σ', 0x54: 'Τ', 0x55: 'Υ', 0x57: 'Ω', 0x58: 'Ξ', 0x59: 'Ψ', 0x5a: 'Ζ',
  0x61: 'α', 0x62: 'β', 0x63: 'χ', 0x64: 'δ', 0x65: 'ε', 0x66: 'φ', 0x67: 'γ', 0x68: 'η', 0x69: 'ι', 0x6a: 'ϕ', 0x6b: 'κ', 0x6c: 'λ', 0x6d: 'μ', 0x6e: 'ν', 0x6f: 'ο',
  0x70: 'π', 0x71: 'θ', 0x72: 'ρ', 0x73: 'σ', 0x74: 'τ', 0x75: 'υ', 0x76: 'ϖ', 0x77: 'ω', 0x78: 'ξ', 0x79: 'ψ', 0x7a: 'ζ',
  0x20: ' ', 0x21: '!', 0x23: '#', 0x25: '%', 0x26: '&', 0x2a: '∗', 0x30: '0', 0x31: '1', 0x32: '2', 0x33: '3', 0x34: '4', 0x35: '5', 0x36: '6', 0x37: '7', 0x38: '8', 0x39: '9', 0x3a: ':', 0x3b: ';', 0x3f: '?',
  0x2b: '+', 0x3d: '=', 0x28: '(', 0x29: ')', 0x5b: '[', 0x5d: ']', 0x7b: '{', 0x7d: '}', 0x7c: '|', 0x2f: '/', 0x3c: '<', 0x3e: '>', 0x2d: '−', 0x2e: '.', 0x2c: ',',
  0xa3: '≤', 0xa5: '∞', 0xae: '→', 0xb0: '°', 0xb1: '±', 0xb3: '≥', 0xb4: '×', 0xb6: '∂', 0xb7: '•', 0xb8: '÷', 0xb9: '≠', 0xba: '≡', 0xbb: '≈',
  0xce: '∈', 0xd0: '∠', 0xd6: '√', 0xd7: '·', 0xe5: '∑', 0xf2: '∫', 0x22: '∀', 0x24: '∃', 0x27: '∋', 0x5e: '⊥', 0xc5: '⊕', 0xc6: '∅', 0xc7: '∩', 0xc8: '∪',
  // Arrows, primes, logic and set relations.
  0xa2: '′', 0xb2: '″', 0xab: '↔', 0xac: '←', 0xad: '↑', 0xaf: '↓', 0xdb: '⇔', 0xdc: '⇐', 0xdd: '⇑', 0xde: '⇒', 0xdf: '⇓', 0xb5: '∝', 0xbc: '…',
  0xc4: '⊗', 0xc9: '⊃', 0xca: '⊇', 0xcb: '⊄', 0xcc: '⊂', 0xcd: '⊆', 0xcf: '∉', 0xd1: '∇', 0xd8: '¬', 0xd9: '∧', 0xda: '∨', 0x5c: '∴', 0x7e: '∼', 0x40: '≅',
};

/** Unescape a PDF literal string body to byte codes. */
function bytesOf(lit: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < lit.length; i++) {
    const c = lit[i]!;
    if (c !== '\\') { out.push(c.charCodeAt(0)); continue; }
    const n = lit[++i]!;
    if (/[0-7]/.test(n)) { let o = n; while (o.length < 3 && /[0-7]/.test(lit[i + 1] ?? '')) o += lit[++i]; out.push(parseInt(o, 8)); }
    else out.push(({ n: 10, r: 13, t: 9, b: 8, f: 12 } as Record<string, number>)[n] ?? n.charCodeAt(0));
  }
  return out;
}
const decode = (codes: number[], symbol: boolean) => codes.map((c) => (symbol ? SYMBOL[c] ?? '�' : CP1252[c] ?? String.fromCharCode(c))).join('');

export interface Page { readonly media: readonly [number, number, number, number]; readonly content: string }

/** The pages in /Kids order, each with its MediaBox and (uncompressed) content stream. */
export function pages(bytes: Uint8Array): Page[] {
  const t = latin1(bytes);
  const obj = (n: number) => new RegExp(`(?:^|\\n)${n} 0 obj\\n?([\\s\\S]*?)\\nendobj`).exec(t)?.[1] ?? '';
  const kids = /\/Type \/Pages \/Kids \[([^\]]*)\]/.exec(t)?.[1] ?? '';
  return [...kids.matchAll(/(\d+) 0 R/g)].map((k) => {
    const p = obj(Number(k[1]));
    const mb = /\/MediaBox \[([^\]]+)\]/.exec(p)![1]!.trim().split(/\s+/).map(Number) as [number, number, number, number];
    const c = obj(Number(/\/Contents (\d+) 0 R/.exec(p)![1]));
    assert.doesNotMatch(c, /\/Filter/, 'content streams are uncompressed (reader limitation)');
    return { media: mb, content: /stream\n([\s\S]*)\nendstream/.exec(c)![1]! };
  });
}

type M = [number, number, number, number, number, number];
const mul = (a: M, b: M): M => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
const apply = (m: M, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

function tokens(s: string): string[] {
  const out: string[] = [];
  const re = /\((?:[^\\()]|\\[\s\S])*\)|\[|\]|<<|>>|\/[^\s/\[\]()<>]+|[^\s/\[\]()<>]+/g;
  for (const m of s.matchAll(re)) out.push(m[0]);
  return out;
}

export interface PageScan {
  /** Text per BT…ET object, in stream order. */
  readonly lines: string[];
  /** Points (after the CTM) that fall outside the MediaBox by more than `tol`. */
  readonly outside: { op: string; x: number; y: number }[];
  /** Characters that this reader could not decode (Symbol codes outside the table). */
  readonly unknown: number;
}

/** Interpret one page: q/Q/cm, path construction (m l c v y re), text objects (BT Td Tf Tj ET). */
export function scan(page: Page, tol = 0.5): PageScan {
  const [x0, y0, x1, y1] = page.media;
  const lines: string[] = [];
  const outside: PageScan['outside'] = [];
  let ctm: M = [1, 0, 0, 1, 0, 0];
  const stack: M[] = [];
  let tlm: M = [1, 0, 0, 1, 0, 0];
  let font = '';
  let cur = '';
  let unknown = 0;
  const check = (op: string, x: number, y: number) => {
    const [px, py] = apply(ctm, x, y);
    if (px < x0 - tol || px > x1 + tol || py < y0 - tol || py > y1 + tol) outside.push({ op, x: +px.toFixed(2), y: +py.toFixed(2) });
  };
  const args: string[] = [];
  for (const tok of tokens(page.content)) {
    if (/^[-+]?(\d+\.?\d*|\.\d+)$/.test(tok) || tok.startsWith('(') || tok.startsWith('/') || tok === '[' || tok === ']') { args.push(tok); continue; }
    const n = (i: number) => Number(args[args.length - i]);
    switch (tok) {
      case 'q': stack.push(ctm); break;
      case 'Q': ctm = stack.pop() ?? [1, 0, 0, 1, 0, 0]; break;
      case 'cm': ctm = mul([n(6), n(5), n(4), n(3), n(2), n(1)], ctm); break;
      case 'm': case 'l': check(tok, n(2), n(1)); break;
      case 'c': check(tok, n(6), n(5)); check(tok, n(4), n(3)); check(tok, n(2), n(1)); break;
      case 'v': case 'y': check(tok, n(4), n(3)); check(tok, n(2), n(1)); break;
      case 're': check(tok, n(4), n(3)); check(tok, n(4) + n(2), n(3) + n(1)); break;
      case 'BT': tlm = [1, 0, 0, 1, 0, 0]; cur = ''; break;
      case 'ET': lines.push(cur); break;
      case 'Td': tlm = mul([1, 0, 0, 1, n(2), n(1)], tlm); check('Td', tlm[4], tlm[5]); break;
      case 'Tm': tlm = [n(6), n(5), n(4), n(3), n(2), n(1)]; check('Tm', tlm[4], tlm[5]); break;
      case 'Tf': font = args[args.length - 2] ?? ''; break;
      case 'Tj': {
        const lit = args[args.length - 1]!;
        const codes = bytesOf(lit.slice(1, -1));
        const sym = font === '/F5';
        const s = decode(codes, sym);
        unknown += [...s].filter((ch) => ch === '�').length;
        cur += s;
        break;
      }
      default: break;
    }
    args.length = 0;
  }
  return { lines, outside, unknown };
}

/** Text a straightforward extractor would recover, page by page (lines joined with newlines). */
export function extractText(bytes: Uint8Array): string[] {
  return pages(bytes).map((p) => scan(p).lines.join('\n'));
}

/** Independent structural check (same rules as R9.1 compose.test.ts). */
export function inspectPdf(bytes: Uint8Array): { pages: number; objects: number } {
  const t = latin1(bytes);
  assert.ok(t.startsWith('%PDF-1.'), 'header');
  assert.match(t.slice(-32), /%%EOF\s*$/, 'EOF marker');
  const sx = Number(/startxref\s+(\d+)\s+%%EOF\s*$/.exec(t)?.[1]);
  assert.ok(Number.isSafeInteger(sx) && t.startsWith('xref', sx), 'startxref points at the xref table');
  const head = /xref\s+0 (\d+)\s+/.exec(t.slice(sx))!;
  const n = Number(head[1]);
  const rows = t.slice(sx + head[0].length).split(/\r?\n/).slice(0, n);
  rows.slice(1).forEach((row, i) => assert.ok(t.startsWith(`${i + 1} 0 obj`, Number(row.slice(0, 10))), `object ${i + 1} offset`));
  const pageObjs = (t.match(/\/Type\s*\/Page\b/g) ?? []).length;
  assert.equal(Number(/\/Type\s*\/Pages[^>]*\/Count (\d+)/.exec(t)?.[1]), pageObjs, '/Count equals the page objects');
  for (const m of t.matchAll(/<< \/Length (\d+) >>\s*stream\n/g)) {
    const end = m.index! + m[0].length + Number(m[1]);
    assert.ok(t.startsWith('\nendstream', end) || t.startsWith('endstream', end), 'stream /Length');
  }
  return { pages: pageObjs, objects: n - 1 };
}

const SYMBOL_CHARS = new Set(Object.values(SYMBOL));
const CP1252_CHARS = new Set(Object.values(CP1252));
/** Characters drawn as vector shapes by design (not extractable as text). Agent 2: Δ (Symbol 0x44). */
export const DRAWN_NOT_TEXT = new Set(['Δ']);
/** Can a character be written with the document's fonts (WinAnsi text fonts or Symbol)? */
export function encodable(ch: string): boolean {
  const c = ch.codePointAt(0)!;
  return (c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff) || CP1252_CHARS.has(ch) || SYMBOL_CHARS.has(ch);
}
