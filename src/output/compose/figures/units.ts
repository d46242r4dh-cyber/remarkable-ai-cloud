// Unit parsing for figure validation (Agent 2, P1c section D). Pure and dependency-free.
// Only checks dimensions (length, mass, time, current, temperature, amount); never converts values.

/** Exponents of [m, kg, s, A, K, mol]. */
export type Dimension = readonly [number, number, number, number, number, number];

const D = (m = 0, kg = 0, s = 0, A = 0, K = 0, mol = 0): Dimension => [m, kg, s, A, K, mol];

export const DIMENSIONLESS = D();
export const LENGTH = D(1);
export const MASS = D(0, 1);
export const TIME = D(0, 0, 1);
export const VELOCITY = D(1, 0, -1);
export const ACCELERATION = D(1, 0, -2);
export const FORCE = D(1, 1, -2);
export const ENERGY = D(2, 1, -2);
export const POWER = D(2, 1, -3);
export const CURRENT = D(0, 0, 0, 1);
export const CHARGE = D(0, 0, 1, 1);
export const VOLTAGE = D(2, 1, -3, -1);
export const RESISTANCE = D(2, 1, -3, -2);
export const CAPACITANCE = D(-2, -1, 4, 2);

const UNITS: Readonly<Record<string, Dimension>> = {
  m: LENGTH, g: MASS, s: TIME, A: CURRENT, K: D(0, 0, 0, 0, 1), mol: D(0, 0, 0, 0, 0, 1),
  N: FORCE, J: ENERGY, W: POWER, Pa: D(-1, 1, -2), V: VOLTAGE, 'Ω': RESISTANCE, ohm: RESISTANCE, C: CHARGE, F: CAPACITANCE, Hz: D(0, 0, -1),
  min: TIME, h: TIME, L: D(3), l: D(3), '°C': D(0, 0, 0, 0, 1), degC: D(0, 0, 0, 0, 1), eV: ENERGY, t: MASS,
};
const PREFIXES = ['G', 'M', 'k', 'h', 'd', 'c', 'm', 'µ', 'μ', 'u', 'n', 'p'];
const SUPERSCRIPTS: Readonly<Record<string, string>> = { '⁻': '-', '¹': '1', '²': '2', '³': '3', '⁴': '4' };

function base(sym: string): Dimension | null {
  if (sym in UNITS) return UNITS[sym]!;
  for (const p of PREFIXES) if (sym.length > p.length && sym.startsWith(p) && sym.slice(p.length) in UNITS && sym.slice(p.length) !== 'min' && sym.slice(p.length) !== 'h') return UNITS[sym.slice(p.length)]!;
  return null;
}

const add = (a: Dimension, b: Dimension, k: number): Dimension => a.map((x, i) => x + k * b[i]!) as unknown as Dimension;

/**
 * Parses a unit such as `m/s^2`, `m s^-2`, `kg·m/s`, `kΩ`, `m s⁻¹` or `N`. Returns null when the unit
 * is not recognized (callers then refuse to check rather than guess). '' and '1' are dimensionless.
 */
export function parseUnit(unit: string): Dimension | null {
  let s = String(unit).trim();
  if (s.length > 40) return null;
  if (s === '' || s === '1' || s === '%') return DIMENSIONLESS;
  s = s.replace(/[⁻¹²³⁴]/g, (c) => SUPERSCRIPTS[c]!).replace(/\\Omega|\\ohm/g, 'Ω').replace(/\\mu/g, 'µ').replace(/[{}\\]/g, '');
  let dim: Dimension = DIMENSIONLESS;
  let sign = 1;
  const tokens = s.match(/\/|[^\s·*./]+/g);
  if (tokens === null) return null;
  for (const tok of tokens) {
    if (tok === '/') { if (sign === -1) return null; sign = -1; continue; }
    const m = /^([A-Za-zΩµμ°]+)(?:\^?\(?(-?\d)\)?)?$/.exec(tok);
    if (m === null) return null;
    const b = base(m[1]!);
    if (b === null) return null;
    dim = add(dim, b, sign * (m[2] === undefined ? 1 : Number(m[2])));
  }
  return dim;
}

export function sameDimension(a: Dimension, b: Dimension): boolean { return a.every((x, i) => x === b[i]); }

/** True when `unit` parses and has dimension `dim`. */
export function unitHas(unit: string, dim: Dimension): boolean {
  const d = parseUnit(unit);
  return d !== null && sameDimension(d, dim);
}
