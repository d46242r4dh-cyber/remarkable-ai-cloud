// Agent 3: converts the LaTeX subset produced by handwriting recognition, plus common
// Unicode maths symbols, into the plain syntax read by parser.ts. A strict allowlist:
// any other LaTeX command is refused, never silently dropped.
import { LIMITS, LimitError, UnsupportedError } from './shared/limits.ts';

const SYMBOLS: Readonly<Record<string, string>> = {
  cdot: '*', times: '*', div: '/', pi: 'pi', theta: 'theta', alpha: 'alpha', beta: 'beta', lambda: 'lambda',
  sin: 'sin', cos: 'cos', tan: 'tan', arcsin: 'asin', arccos: 'acos', arctan: 'atan', ln: 'ln', log: 'log',
  circ: '°', degree: '°', left: '', right: '', cdotp: '*', ast: '*', ',': ' ', ';': ' ', '!': '', ' ': ' ', quad: ' ',
  qquad: ' ', mid: '|', vert: '|', '%': '%', textasciicircum: '^',
};
const UNICODE: Readonly<Record<string, string>> = {
  '−': '-', '–': '-', '×': '*', '·': '*', '⋅': '*', '÷': '/', '∕': '/', 'π': 'pi', '√': 'sqrt ',
  'θ': 'theta', 'α': 'alpha', 'β': 'beta', 'λ': 'lambda', '（': '(', '）': ')', '＝': '=', ' ': ' ',
};
const SUPERSCRIPTS: Readonly<Record<string, string>> = {
  '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁺': '+', '⁻': '-',
};

/** Normalize recognized maths text into the restricted plain syntax. */
export function normalizeMathText(input: string): string {
  if (input.length > LIMITS.maxExpressionChars * 2) throw new LimitError('maxExpressionChars', 'This expression is longer than the supported limit.');
  let s = '';
  // Superscript characters written together are ONE exponent: 2²³ is 2^(23), never 2^2^3.
  let run = '';
  const flush = () => { if (run !== '') s += run.length === 1 ? `^${run}` : `^(${run})`; run = ''; };
  for (const ch of input) {
    const sup = SUPERSCRIPTS[ch];
    if (sup !== undefined) { run += sup; continue; }
    flush();
    s += UNICODE[ch] ?? ch;
  }
  flush();
  const out = convert(s, 0);
  return out.replace(/\^\s*\(?°\)?/g, '°');
}

function convert(s: string, depth: number): string {
  if (depth > LIMITS.maxDepth) throw new LimitError('maxDepth', 'The expression is nested more deeply than the supported limit.');
  let out = '';
  let i = 0;
  while (i < s.length) {
    const ch = s[i]!;
    if (ch === '\\') {
      const m = /^\\([A-Za-z]+|[,;! %])/.exec(s.slice(i));
      if (m === null) throw new UnsupportedError('unsupported', 'Unrecognized LaTeX command.');
      const name = m[1]!;
      i += m[0].length;
      if (name === 'frac' || name === 'dfrac' || name === 'tfrac') {
        const a = readGroup(s, i); i = a.end;
        const b = readGroup(s, i); i = b.end;
        out += `((${convert(a.body, depth + 1)})/(${convert(b.body, depth + 1)}))`;
      } else if (name === 'sqrt') {
        if (s[skipSpaces(s, i)] === '[') throw new UnsupportedError('unsupported', 'Roots other than square roots are not supported yet.');
        const a = readGroup(s, i); i = a.end;
        out += `sqrt(${convert(a.body, depth + 1)})`;
      } else if (name === 'text' || name === 'mathrm' || name === 'operatorname') {
        const a = readGroup(s, i); i = a.end;
        out += a.body;
      } else if (Object.hasOwn(SYMBOLS, name)) {
        out += SYMBOLS[name];
        if (s.startsWith('{}', i)) i += 2; // "\textasciicircum{}": an empty group only ends the command name
      } else {
        throw new UnsupportedError('unsupported', `The LaTeX command "\\${name.slice(0, 20)}" is not supported.`);
      }
    } else if (ch === '{') {
      const g = readGroup(s, i); i = g.end;
      out += `(${convert(g.body, depth + 1)})`;
    } else if (ch === '}') {
      throw new UnsupportedError('unsupported', 'Unbalanced braces.');
    } else if (ch === '_') {
      // Subscripts become part of a variable name: x_{1} -> x_1. Braces end the subscript, so what
      // follows them is never merged into the name: x_{1}2 is x_1 followed by 2, not x_12.
      const braced = s[skipSpaces(s, i + 1)] === '{';
      const g = readGroup(s, i + 1); i = g.end;
      if (!/^[A-Za-z0-9]{1,4}$/.test(g.body)) throw new UnsupportedError('unsupported', 'Only short letter or number subscripts are supported.');
      out += `_${g.body}${braced && /^[A-Za-z0-9]/.test(s.slice(i, i + 1)) ? ' ' : ''}`;
    } else {
      out += ch;
      i++;
    }
  }
  return out;
}

/**
 * A recognized LaTeX line (a 'math' block), before it is read. In LaTeX only ONE character after ^
 * or _ is raised or lowered: 2^23 is 2²3. A recogniser that leaves out the braces makes that
 * reading differ from the plain one (2^23), so a multi-digit exponent or subscript without braces
 * is asked about, never chosen silently. A one-character subscript followed by a letter is read
 * as LaTeX writes it (v_0t is v_0 times t). Plain-text lines never come here: in "2^23" typed
 * with a caret the whole number is the exponent.
 */
export function readLatexLine(text: string): string {
  const sup = /(\d[\d.]{0,7}|[A-Za-z])?\^\s*(\d[\d.]*\d)/.exec(text);
  if (sup !== null) {
    const base = sup[1] ?? '';
    const run = sup[2]!.slice(0, 12);
    throw new UnsupportedError('ambiguous', `The exponent in "${base}^${run}" is unclear: it could be ${base}^{${run}} or ${base}^{${run[0]}} followed by ${run.slice(1)}. Please write the whole exponent clearly raised, or in brackets, and write ANSWER again.`);
  }
  const sub = /([A-Za-z]{0,8})(?<!\\)_\s*([A-Za-z0-9])(\d{1,12})/.exec(text);
  if (sub !== null) {
    const base = sub[1]!, first = sub[2]!, rest = sub[3]!;
    throw new UnsupportedError('ambiguous', `The subscript in "${base}_${first}${rest}" is unclear: it could be ${base}_{${first}${rest}} or ${base}_{${first}} followed by ${rest}. Please write the whole subscript clearly lowered, or in brackets, and write ANSWER again.`);
  }
  return text.replace(/(?<!\\)_\s*([A-Za-z0-9])(?=[A-Za-z])/g, '_{$1}');
}

/** Row environments a recogniser uses for a system of equations; anything else stays refused. */
const ENVIRONMENT = /(?:\\left\s*(?:\\\{|\.)\s*)?\\begin\{(cases|aligned|align\*?|gathered|array|split)\}(?:\{[a-z|]{0,20}\})?([\s\S]{0,4000}?)\\end\{\1\}(?:\s*\\right\s*(?:\\\}|\.))?/g;

/** A 'math' block's rows (\\begin{cases}…, aligned, array) become one line each; & alignment marks are dropped. */
export function expandEnvironments(content: string): string {
  return content.replace(ENVIRONMENT, (_m, _env: string, body: string) => `\n${body.split('\\\\').map((r) => r.replace(/&/g, ' ').trim()).filter((r) => r.length > 0).join('\n')}\n`);
}

function skipSpaces(s: string, i: number): number { while (s[i] === ' ') i++; return i; }

/** A brace group {…} or a single character after optional spaces. */
function readGroup(s: string, start: number): { body: string; end: number } {
  let i = skipSpaces(s, start);
  if (i >= s.length) throw new UnsupportedError('unsupported', 'A LaTeX command is missing its argument.');
  if (s[i] !== '{') return { body: s[i]!, end: i + 1 };
  let level = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === '{') level++;
    else if (s[j] === '}') { level--; if (level === 0) return { body: s.slice(i + 1, j), end: j + 1 }; }
  }
  throw new UnsupportedError('unsupported', 'Unbalanced braces.');
}
