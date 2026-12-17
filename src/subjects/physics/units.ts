// Agent 3: SI units and dimensions for physics. A fixed table (no arbitrary prefixes on
// arbitrary symbols); compound units are parsed with a tiny bounded grammar.
import { UnsupportedError } from '../math/shared/limits.ts';

/** Exponents of [length, mass, time, current, temperature]. */
export type Dim = readonly [number, number, number, number, number];

export const DIM = Object.freeze({
  none: [0, 0, 0, 0, 0] as Dim,
  length: [1, 0, 0, 0, 0] as Dim,
  mass: [0, 1, 0, 0, 0] as Dim,
  time: [0, 0, 1, 0, 0] as Dim,
  current: [0, 0, 0, 1, 0] as Dim,
  temperature: [0, 0, 0, 0, 1] as Dim,
  velocity: [1, 0, -1, 0, 0] as Dim,
  acceleration: [1, 0, -2, 0, 0] as Dim,
  force: [1, 1, -2, 0, 0] as Dim,
  energy: [2, 1, -2, 0, 0] as Dim,
  power: [2, 1, -3, 0, 0] as Dim,
  momentum: [1, 1, -1, 0, 0] as Dim,
  charge: [0, 0, 1, 1, 0] as Dim,
  voltage: [2, 1, -3, -1, 0] as Dim,
  resistance: [2, 1, -3, -2, 0] as Dim,
  frequency: [0, 0, -1, 0, 0] as Dim,
  pressure: [-1, 1, -2, 0, 0] as Dim,
  specificHeat: [2, 0, -2, 0, -1] as Dim,
  specificLatent: [2, 0, -2, 0, 0] as Dim,
  efield: [1, 1, -3, -1, 0] as Dim,
  springConstant: [0, 1, -2, 0, 0] as Dim,
});

export interface Unit { readonly factor: number; readonly dim: Dim; readonly text: string }

const U = (factor: number, dim: Dim) => ({ factor, dim });
const TABLE: Readonly<Record<string, { factor: number; dim: Dim }>> = {
  m: U(1, DIM.length), km: U(1000, DIM.length), cm: U(0.01, DIM.length), mm: U(0.001, DIM.length), um: U(1e-6, DIM.length), 'µm': U(1e-6, DIM.length), nm: U(1e-9, DIM.length),
  kg: U(1, DIM.mass), g: U(0.001, DIM.mass), mg: U(1e-6, DIM.mass),
  s: U(1, DIM.time), ms: U(0.001, DIM.time), min: U(60, DIM.time), h: U(3600, DIM.time), hr: U(3600, DIM.time), hrs: U(3600, DIM.time), hour: U(3600, DIM.time), hours: U(3600, DIM.time), minute: U(60, DIM.time), minutes: U(60, DIM.time), mins: U(60, DIM.time), second: U(1, DIM.time), seconds: U(1, DIM.time), sec: U(1, DIM.time), secs: U(1, DIM.time),
  A: U(1, DIM.current), mA: U(0.001, DIM.current), K: U(1, DIM.temperature),
  N: U(1, DIM.force), kN: U(1000, DIM.force),
  J: U(1, DIM.energy), kJ: U(1000, DIM.energy), MJ: U(1e6, DIM.energy), Wh: U(3600, DIM.energy), kWh: U(3.6e6, DIM.energy),
  W: U(1, DIM.power), kW: U(1000, DIM.power), MW: U(1e6, DIM.power),
  V: U(1, DIM.voltage), kV: U(1000, DIM.voltage), mV: U(0.001, DIM.voltage),
  'Ω': U(1, DIM.resistance), ohm: U(1, DIM.resistance), ohms: U(1, DIM.resistance), 'kΩ': U(1000, DIM.resistance), kohm: U(1000, DIM.resistance),
  C: U(1, DIM.charge), mC: U(0.001, DIM.charge), 'µC': U(1e-6, DIM.charge), 'μC': U(1e-6, DIM.charge), uC: U(1e-6, DIM.charge), nC: U(1e-9, DIM.charge),
  // Temperature differences only: a change of 1 °C equals a change of 1 K (absolute °C values are not converted).
  '°C': U(1, DIM.temperature), degC: U(1, DIM.temperature),
  rad: U(1, DIM.none), rpm: U((2 * Math.PI) / 60, DIM.frequency),
  Hz: U(1, DIM.frequency), kHz: U(1000, DIM.frequency), MHz: U(1e6, DIM.frequency),
  Pa: U(1, DIM.pressure), kPa: U(1000, DIM.pressure),
};

export function sameDim(a: Dim, b: Dim): boolean { return a.every((x, i) => x === b[i]); }
export function mulDim(a: Dim, b: Dim): Dim { return a.map((x, i) => x + b[i]!) as unknown as Dim; }
export function divDim(a: Dim, b: Dim): Dim { return a.map((x, i) => x - b[i]!) as unknown as Dim; }
export function powDim(a: Dim, k: number): Dim { return a.map((x) => x * k) as unknown as Dim; }

const SUP: Readonly<Record<string, string>> = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '.': '·' };
const sup = (n: number) => [...String(n)].map((c) => SUP[c] ?? c).join('');

/** "kg·m²·s⁻²" (mass first, as in common usage). */
export function formatDim(d: Dim): string {
  const names: [number, string][] = [[1, 'kg'], [0, 'm'], [2, 's'], [3, 'A'], [4, 'K']];
  const parts = names.filter(([i]) => d[i] !== 0).map(([i, n]) => (d[i] === 1 ? n : `${n}${sup(d[i]!)}`));
  return parts.length === 0 ? 'dimensionless' : parts.join('·');
}

/** Parse a unit such as "m/s^2", "kg·m/s", "N*s", "km/h". Throws UnsupportedError otherwise. */
export function parseUnit(text: string): Unit {
  const t = text.trim().replace(/²/g, '^2').replace(/³/g, '^3').replace(/⁻¹/g, '^-1').replace(/⁻²/g, '^-2').replace(/\/\s*\(([^()]*)\)\s*$/, '/$1');
  if (t.length === 0 || t.length > 24) throw new UnsupportedError('unsupported', 'Unrecognized unit.');
  const slash = t.split('/');
  if (slash.length > 2 || slash.some((p) => p.trim().length === 0)) throw new UnsupportedError('unsupported', `Unrecognized unit "${t.slice(0, 24)}".`);
  let factor = 1; let dim: Dim = DIM.none;
  slash.forEach((part, side) => {
    for (const f of part.split(/[*·.\s]+/).filter((x) => x.length > 0)) {
      const m = /^(°?[A-Za-zΩµμ]+)(?:\^(-?\d))?$/.exec(f);
      if (m === null) throw new UnsupportedError('unsupported', `Unrecognized unit "${t.slice(0, 24)}".`);
      const base = TABLE[m[1]!];
      if (base === undefined) throw new UnsupportedError('unsupported', `Unrecognized unit "${m[1]!.slice(0, 12)}".`);
      const k = (m[2] === undefined ? 1 : Number(m[2])) * (side === 1 ? -1 : 1);
      factor *= base.factor ** k;
      dim = mulDim(dim, powDim(base.dim, k));
    }
  });
  return Object.freeze({ factor, dim, text: t });
}

export function isUnit(text: string): boolean { try { parseUnit(text); return true; } catch { return false; } }

/** Preferred SI display unit for a dimension. */
/**
 * The SI unit shown for a quantity. The dimension alone is ambiguous for two quantities: angular
 * velocity is in rad/s (1/s, but not hertz: 120 rpm is 2 Hz) and torque in N·m (not joules).
 */
export function siUnitOf(q: { readonly symbol: string; readonly dim: Dim }): string {
  return q.symbol === 'omega' ? 'rad/s' : q.symbol === 'tau' ? 'N·m' : siUnitFor(q.dim);
}

export function siUnitFor(d: Dim): string {
  const known: [Dim, string][] = [[DIM.length, 'm'], [DIM.mass, 'kg'], [DIM.time, 's'], [DIM.velocity, 'm/s'], [DIM.acceleration, 'm/s²'], [DIM.force, 'N'], [DIM.energy, 'J'], [DIM.power, 'W'], [DIM.momentum, 'kg·m/s'], [DIM.charge, 'C'], [DIM.voltage, 'V'], [DIM.resistance, 'Ω'], [DIM.frequency, 'Hz'], [DIM.current, 'A'], [DIM.none, ''], [DIM.pressure, 'Pa'], [DIM.temperature, 'K'], [DIM.specificHeat, 'J/(kg·K)'], [DIM.specificLatent, 'J/kg'], [DIM.efield, 'N/C'], [DIM.springConstant, 'N/m']];
  return known.find(([k]) => sameDim(k, d))?.[1] ?? formatDim(d);
}
