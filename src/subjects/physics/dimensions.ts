// Agent 3: dimensional analysis of formula expressions (parsed with the restricted
// mathematics parser). Used to verify formulas and to check student-written formulas.
import { UnsupportedError } from '../math/shared/limits.ts';
import type { Node } from '../math/parser.ts';
import { DIM, sameDim, mulDim, divDim, powDim, formatDim } from './units.ts';
import type { Dim } from './units.ts';

export class DimensionError extends UnsupportedError {
  constructor(message: string) { super('unsupported', message); this.name = 'DimensionError'; }
}

/** The dimension of an expression, given the dimension of each variable. Throws DimensionError when inconsistent. */
export function dimensionOf(n: Node, dims: Readonly<Record<string, Dim>>): Dim {
  switch (n.t) {
    case 'num': case 'const': return DIM.none;
    case 'var': {
      const d = dims[n.name];
      if (d === undefined) throw new UnsupportedError('unsupported', `Unknown quantity ${n.name}.`);
      return d;
    }
    case 'neg': case 'pct': return dimensionOf(n.a, dims);
    case 'deg': return DIM.none;
    case 'call': throw new UnsupportedError('unsupported', 'Function calls are not supported in formulas.');
    case 'fn': {
      const a = dimensionOf(n.a, dims);
      if (n.name === 'sqrt') {
        if (a.some((x) => x % 2 !== 0)) throw new DimensionError(`The square root of a quantity with dimension ${formatDim(a)} has no valid dimension.`);
        return powDim(a, 0.5);
      }
      if (n.name === 'abs') return a;
      if (!sameDim(a, DIM.none)) throw new DimensionError(`${n.name}() needs a dimensionless argument, but got ${formatDim(a)}.`);
      return DIM.none;
    }
    case 'bin': {
      const a = dimensionOf(n.a, dims);
      if (n.op === '^') {
        if (n.b.t !== 'num') { if (sameDim(a, DIM.none)) return DIM.none; throw new DimensionError('A dimensional quantity can only be raised to a fixed number.'); }
        return powDim(a, Number(n.b.v.n) / Number(n.b.v.d));
      }
      const b = dimensionOf(n.b, dims);
      if (n.op === '*') return mulDim(a, b);
      if (n.op === '/') return divDim(a, b);
      if (!sameDim(a, b)) throw new DimensionError(`Cannot ${n.op === '+' ? 'add' : 'subtract'} quantities with different dimensions (${formatDim(a)} and ${formatDim(b)}).`);
      return a;
    }
  }
}
