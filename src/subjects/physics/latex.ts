// Agent 3: recognized physics lines → the plain text the physics parsers read. Recognition
// gives LaTeX for maths regions (src/contracts/recognition.ts), so values arrive as
// "m=5\,\mathrm{kg}", "a=2\text{ m s}^{-2}" or "R=4\,\Omega". This only rewrites notation; it
// never chooses between meanings. A line with any command outside the allowlist is left
// exactly as written, so it stays unreadable (and is never checked as if it were a formula).
// Pure module: no I/O.
import { LIMITS } from '../math/shared/limits.ts';
import { parseQuantity } from './quantities.ts';

const GREEK: Readonly<Record<string, string>> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', Delta: 'Δ', epsilon: 'ε', varepsilon: 'ε', eta: 'η', theta: 'θ', vartheta: 'θ',
  lambda: 'λ', mu: 'μ', nu: 'ν', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'φ', varphi: 'φ', omega: 'ω', Omega: 'Ω',
};
const SYMBOLS: Readonly<Record<string, string>> = {
  times: '×', cdot: '·', div: '/', circ: '°', degree: '°', pm: '±', approx: '≈', le: '≤', leq: '≤', ge: '≥', geq: '≥',
  left: '', right: '', quad: ' ', qquad: ' ', ',': ' ', ';': ' ', ':': ' ', ' ': ' ', '!': '', '%': '%',
};
const WRAPPERS = new Set(['text', 'textrm', 'mathrm', 'mathit', 'mathsf', 'operatorname', 'mbox', 'textit', 'mathbf', 'textbf']);
const SUPERSCRIPT: Readonly<Record<string, string>> = { '⁻': '-', '⁺': '+', '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9' };

class Unknown extends Error {}

/** One recognized line in plain physics notation (see the file comment). */
export function physicsPlainText(line: string): string {
  if (line.length > LIMITS.maxInputChars) return line;
  let s = line;
  if (/[\\{}]/.test(s)) {
    try { s = convert(s, 0); } catch (e) { if (e instanceof Unknown) return line; throw e; }
  }
  s = s.replace(/[⁻⁺]?[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (run) => `^${[...run].map((c) => SUPERSCRIPT[c]).join('')}`);
  return joinUnitProducts(s.replace(/[ \t]{2,}/g, ' '));
}

function convert(s: string, depth: number): string {
  if (depth > LIMITS.maxDepth) throw new Unknown();
  let out = '';
  let i = 0;
  while (i < s.length) {
    const ch = s[i]!;
    if (ch === '\\') {
      const m = /^\\([A-Za-z]+|[,;:! %])/.exec(s.slice(i));
      if (m === null) throw new Unknown();
      const name = m[1]!;
      i += m[0].length;
      if (/^[A-Za-z]/.test(name)) while (s[i] === ' ') i++; // a space after a control word only ends the word
      if (WRAPPERS.has(name)) { const g = group(s, i); i = g.end; out += convert(g.body, depth + 1); }
      else if (name === 'frac' || name === 'dfrac' || name === 'tfrac') {
        const a = group(s, i); const b = group(s, a.end); i = b.end;
        const num = convert(a.body, depth + 1).trim(); const den = convert(b.body, depth + 1).trim();
        // ½ stays one number before letters ("(1/2)mv^2", never 1/(2mv²)); a unit fraction reads as m/s.
        if (/^\d+(?:\.\d+)?$/.test(num) && /^\d+(?:\.\d+)?$/.test(den)) out += `(${num}/${den})`;
        else out += /^[\wΩμ.°^-]+$/u.test(num) && /^[\wΩμ.°^-]+$/u.test(den) ? `${num}/${den}` : `(${num})/(${den})`;
      } else if (name === 'sqrt') { const g = group(s, i); i = g.end; out += `√(${convert(g.body, depth + 1)})`; }
      else if (Object.hasOwn(GREEK, name)) out += GREEK[name];
      else if (Object.hasOwn(SYMBOLS, name)) out += SYMBOLS[name];
      else throw new Unknown();
    } else if (ch === '^' || ch === '_') {
      const g = group(s, i + 1); i = g.end;
      const body = convert(g.body, depth + 1).trim();
      if (ch === '^' && body === '°') out += '°';
      else out += /^[-+]?\w+$/u.test(body) ? `${ch}${body}` : `${ch}(${body})`;
    } else if (ch === '{') { const g = group(s, i); i = g.end; out += convert(g.body, depth + 1); }
    else if (ch === '}') throw new Unknown();
    else if (ch === '~') { out += ' '; i++; }
    else { out += ch; i++; }
  }
  return out;
}

/** A brace group {…} or a single character after optional spaces. */
function group(s: string, start: number): { body: string; end: number } {
  let i = start;
  while (s[i] === ' ') i++;
  if (i >= s.length) throw new Unknown();
  if (s[i] === '\\') { const m = /^\\[A-Za-z]+/.exec(s.slice(i)); if (m !== null) return { body: m[0], end: i + m[0].length }; }
  if (s[i] !== '{') return { body: s[i]!, end: i + 1 };
  let level = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === '{') level++;
    else if (s[j] === '}') { level--; if (level === 0) return { body: s.slice(i + 1, j), end: j + 1 }; }
  }
  throw new Unknown();
}

const reads = (t: string): boolean => { try { parseQuantity(t); return true; } catch { return false; } };
const UNIT = String.raw`[A-Za-zΩμ°]+(?:\^[-+]?\d+)?(?:/[A-Za-zΩμ]+(?:\^[-+]?\d+)?)?`;
const PRODUCT = new RegExp(String.raw`(\d(?:[\d.]*)(?:\s*[×*]\s*10\^[-+]?\d+)?)\s+(${UNIT}(?:\s+${UNIT}){1,3})`, 'gu');

/** "10 kg m/s" and "2 m s^-2" are one unit each: join the parts with "·" when only the joined form reads as a quantity. */
function joinUnitProducts(s: string): string {
  return s.replace(PRODUCT, (all: string, num: string, units: string) => {
    const parts = units.split(/\s+/);
    for (let n = parts.length; n >= 2; n--) {
      const head = parts.slice(0, n);
      if (reads(`${num} ${head.join('·')}`) && !reads(`${num} ${head.join(' ')}`)) return `${num} ${head.join('·')}${n < parts.length ? ` ${parts.slice(n).join(' ')}` : ''}`;
    }
    return all;
  });
}
