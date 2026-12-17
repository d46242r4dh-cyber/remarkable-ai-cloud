// Agent 5 (I4) reference fixture for package P6 and owner decision D5: STRUCTURED response
// authorization. The primary mechanism is the producer's structured classification of every
// content item; the value screen below is defence in depth and regression coverage only.
// Test-only specification aid.

export type Field =
  | 'text' | 'formula' | 'equation' | 'graph' | 'plot-label' | 'table'
  | 'corrected-value' | 'diagram-label' | 'metadata' | 'alternative';
/** Producer's classification. 'unknown' is treated as disclosing. */
export type Disclosure = 'none' | 'intermediate' | 'protected' | 'unknown';
export type Role = 'answer' | 'step' | 'explanation' | 'hint' | 'concept' | 'clarification' | 'mistake-type' | 'meta';
export type Level = 'hint-only' | 'step' | 'full';

export interface Item {
  readonly field: Field;
  readonly value: string | readonly (readonly [number, number])[] | readonly (readonly string[])[];
  readonly disclosure: Disclosure;
  /** For 'intermediate' items: which intermediate value this is (authorized per request). */
  readonly intermediateId?: string;
}
export interface Section { readonly role?: Role; readonly items: readonly Item[] }

/** Protected final answers as exact values (numerator/denominator) and symbolic strings. */
export interface Protected { readonly values: readonly { readonly n: number; readonly d: number }[]; readonly symbols: readonly string[] }

export const GENERIC_GUIDANCE: Section = Object.freeze({
  role: 'hint',
  items: [{ field: 'text', value: 'Write down what is given and what is asked, then choose the rule that connects them.', disclosure: 'none' }],
}) as Section;

const HINT_ROLES: ReadonlySet<Role> = new Set(['hint', 'concept', 'clarification', 'mistake-type']);
const STEP_ROLES: ReadonlySet<Role> = new Set(['hint', 'concept', 'clarification', 'mistake-type', 'step']);
const HINT_FIELDS: ReadonlySet<Field> = new Set(['text', 'formula']);
const STEP_FIELDS: ReadonlySet<Field> = new Set(['text', 'formula', 'equation']);

/** Every numeric quantity in a string as an exact rational: integers, decimals, a/b, \frac{a}{b}. */
export function quantities(s: string): { n: number; d: number }[] {
  const out: { n: number; d: number }[] = [];
  // I5: scientific notation first (3.2e5, 3.2E-4, 9.0 × 10^5, 9.0 \times 10^{5}, 9 * 10^5, 9·10^5);
  // each match is consumed so its mantissa and exponent are not read again as separate numbers.
  const SCI = /(-?\d+(?:\.\d+)?)\s*(?:[eE]([+-]?\d+)|(?:×|\\times|\*|·|\\cdot)\s*10\s*\^\s*\{?\s*([+-−]?\d+)\s*\}?)/g;
  const rest = s.replace(SCI, (_m, mant: string, e1?: string, e2?: string) => {
    const exp = Number(String(e1 ?? e2).replace('−', '-'));
    const places = mant.includes('.') ? mant.split('.')[1]!.length : 0;
    let n = Math.round(Number(mant) * 10 ** places); let d = 10 ** places;
    if (exp >= 0) n *= 10 ** exp; else d *= 10 ** -exp;
    out.push({ n, d });
    return ' ';
  });
  const t = rest.replace(/\\frac\{(-?\d+)\}\{(-?\d+)\}/g, '$1/$2').replace(/\\dfrac\{(-?\d+)\}\{(-?\d+)\}/g, '$1/$2');
  const re = /(-?\d+(?:\.\d+)?)(?:\s*\/\s*(\d+))?/g;
  for (const m of t.matchAll(re)) {
    const a = m[1]!; const b = m[2];
    if (b !== undefined) { out.push({ n: Number(a), d: Number(b) }); continue; }
    if (a.includes('.')) { const places = a.split('.')[1]!.length; out.push({ n: Math.round(Number(a) * 10 ** places), d: 10 ** places }); }
    else out.push({ n: Number(a), d: 1 });
  }
  return out;
}
const same = (a: { n: number; d: number }, b: { n: number; d: number }) => a.n * b.d === b.n * a.d;

function itemText(i: Item): string[] {
  if (typeof i.value === 'string') return [i.value];
  return (i.value as readonly (readonly unknown[])[]).map((row) => row.join(' '));
}

/** Defence-in-depth screen: does any part of the item state a protected value or symbol? */
export function revealsProtected(i: Item, p: Protected): boolean {
  for (const s of itemText(i)) {
    const norm = s.replace(/\s+/g, '').toLowerCase();
    if (p.symbols.some((sym) => sym.length > 0 && norm.includes(sym.replace(/\s+/g, '').toLowerCase()))) return true;
    if (quantities(s).some((q) => p.values.some((v) => same(q, v)))) return true;
  }
  return false;
}

export interface Decision { readonly sections: readonly Section[]; readonly withheld: number; readonly generic: boolean }

export function authorize(sections: readonly Section[], level: Level, protectedAnswer: Protected | null, authorizedIntermediates: ReadonlySet<string> = new Set()): Decision {
  if (level === 'full') return { sections, withheld: 0, generic: false };
  // D5: no reliable protected values → conservative generic guidance only.
  if (protectedAnswer === null) return { sections: [GENERIC_GUIDANCE], withheld: sections.length, generic: true };
  const roles = level === 'step' ? STEP_ROLES : HINT_ROLES;
  const fields = level === 'step' ? STEP_FIELDS : HINT_FIELDS;
  let withheld = 0;
  const out: Section[] = [];
  for (const s of sections) {
    const role: Role = s.role ?? 'answer'; // missing role = answer (fail closed)
    if (!roles.has(role)) { withheld += 1; continue; }
    const items = s.items.filter((i) => {
      const allowedDisclosure = i.disclosure === 'none'
        || (level === 'step' && i.disclosure === 'intermediate' && i.intermediateId !== undefined && authorizedIntermediates.has(i.intermediateId));
      const ok = fields.has(i.field) && allowedDisclosure && !revealsProtected(i, protectedAnswer);
      if (!ok) withheld += 1;
      return ok;
    });
    if (items.length > 0) out.push({ role, items });
  }
  if (out.length === 0) return { sections: [GENERIC_GUIDANCE], withheld, generic: true };
  return { sections: out, withheld, generic: false };
}
