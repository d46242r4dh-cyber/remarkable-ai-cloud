// Agent 3: curated physics formula library. Every formula carries explicit rearrangements
// for each variable (hand-written, no symbolic guessing), a residual used to verify answers,
// its assumptions, and the dimension of each variable (checked by tests).
import { DIM } from './units.ts';
import type { Dim } from './units.ts';

export type Topic = 'kinematics' | 'dynamics' | 'momentum' | 'energy' | 'power' | 'electricity' | 'waves' | 'friction' | 'circular' | 'gravitation' | 'electrostatics' | 'rotation' | 'optics' | 'thermal';

export interface QuantityInfo {
  readonly symbol: string;          // internal symbol, parseable by the maths parser
  readonly display: string;         // shown to students
  readonly name: string;
  readonly dim: Dim;
  readonly vector: boolean;
  /** 'positive': must be > 0; 'non-negative': ≥ 0. */
  readonly constraint?: 'positive' | 'non-negative';
}

const Q = (symbol: string, display: string, name: string, dim: Dim, vector: boolean, constraint?: 'positive' | 'non-negative'): QuantityInfo =>
  Object.freeze({ symbol, display, name, dim, vector, ...(constraint === undefined ? {} : { constraint }) });

export const QUANTITIES: Readonly<Record<string, QuantityInfo>> = Object.freeze({
  m: Q('m', 'm', 'mass', DIM.mass, false, 'positive'),
  m_1: Q('m_1', 'm₁', 'mass of object 1', DIM.mass, false, 'positive'),
  m_2: Q('m_2', 'm₂', 'mass of object 2', DIM.mass, false, 'positive'),
  t: Q('t', 't', 'time interval', DIM.time, false, 'positive'),
  d: Q('d', 'd', 'distance', DIM.length, false, 'non-negative'),
  s: Q('s', 's', 'displacement', DIM.length, true),
  h: Q('h', 'h', 'height', DIM.length, false, 'non-negative'),
  u: Q('u', 'u', 'initial velocity', DIM.velocity, true),
  v: Q('v', 'v', 'final velocity (or speed)', DIM.velocity, true),
  u_1: Q('u_1', 'u₁', 'initial velocity of object 1', DIM.velocity, true),
  u_2: Q('u_2', 'u₂', 'initial velocity of object 2', DIM.velocity, true),
  v_av: Q('v_av', 'v_avg', 'average speed', DIM.velocity, false, 'non-negative'),
  a: Q('a', 'a', 'acceleration', DIM.acceleration, true),
  g: Q('g', 'g', 'gravitational field strength', DIM.acceleration, true, 'positive'),
  F: Q('F', 'F', 'net force', DIM.force, true),
  F_g: Q('F_g', 'F_g', 'weight (force of gravity)', DIM.force, true, 'non-negative'),
  p: Q('p', 'p', 'momentum', DIM.momentum, true),
  J: Q('J', 'J', 'impulse', DIM.momentum, true),
  W: Q('W', 'W', 'work done', DIM.energy, false),
  E_k: Q('E_k', 'E_k', 'kinetic energy', DIM.energy, false, 'non-negative'),
  E_p: Q('E_p', 'E_p', 'gravitational potential energy', DIM.energy, false),
  E: Q('E', 'E', 'energy transferred', DIM.energy, false),
  P: Q('P', 'P', 'power', DIM.power, false),
  V: Q('V', 'V', 'potential difference (voltage)', DIM.voltage, false),
  I: Q('I', 'I', 'electric current', DIM.current, false),
  R: Q('R', 'R', 'resistance', DIM.resistance, false, 'positive'),
  q: Q('q', 'Q', 'electric charge', DIM.charge, false),
  f: Q('f', 'f', 'frequency', DIM.frequency, false, 'positive'),
  lambda: Q('lambda', 'λ', 'wavelength', DIM.length, false, 'positive'),
  T: Q('T', 'T', 'period', DIM.time, false, 'positive'),
  theta: Q('theta', 'θ', 'angle between force and displacement (degrees)', DIM.none, false),
  // Batch 2
  mu: Q('mu', 'μ', 'coefficient of friction', DIM.none, false, 'non-negative'),
  F_f: Q('F_f', 'F_f', 'friction force', DIM.force, false, 'non-negative'),
  F_N: Q('F_N', 'F_N', 'normal force', DIM.force, false, 'non-negative'),
  F_a: Q('F_a', 'F_app', 'applied force', DIM.force, false),
  r: Q('r', 'r', 'radius (or separation)', DIM.length, false, 'positive'),
  omega: Q('omega', 'ω', 'angular velocity', DIM.frequency, false),
  a_c: Q('a_c', 'a_c', 'centripetal acceleration', DIM.acceleration, false, 'non-negative'),
  F_c: Q('F_c', 'F_c', 'centripetal force', DIM.force, false, 'non-negative'),
  M: Q('M', 'M', 'mass of the central body', DIM.mass, false, 'positive'),
  q_1: Q('q_1', 'q₁', 'charge 1', DIM.charge, false),
  q_2: Q('q_2', 'q₂', 'charge 2', DIM.charge, false),
  E_f: Q('E_f', 'E', 'electric field strength', DIM.efield, false, 'non-negative'),
  tau: Q('tau', 'τ', 'torque (moment)', DIM.energy, false),
  n: Q('n', 'n', 'refractive index', DIM.none, false, 'positive'),
  n_1: Q('n_1', 'n₁', 'refractive index of the first medium', DIM.none, false, 'positive'),
  n_2: Q('n_2', 'n₂', 'refractive index of the second medium', DIM.none, false, 'positive'),
  theta_1: Q('theta_1', 'θ₁', 'angle of incidence (degrees, from the normal)', DIM.none, false, 'non-negative'),
  theta_2: Q('theta_2', 'θ₂', 'angle of refraction (degrees, from the normal)', DIM.none, false, 'non-negative'),
  theta_c: Q('theta_c', 'θ_c', 'critical angle (degrees)', DIM.none, false, 'positive'),
  f_l: Q('f_l', 'f', 'focal length (positive for a converging lens)', DIM.length, false),
  d_o: Q('d_o', 'd_o', 'object distance', DIM.length, false, 'positive'),
  d_i: Q('d_i', 'd_i', 'image distance (positive: real image; negative: virtual image)', DIM.length, false),
  M_l: Q('M_l', 'M', 'magnification (negative: inverted image)', DIM.none, false),
  Q_h: Q('Q_h', 'Q', 'heat energy transferred', DIM.energy, false),
  c_s: Q('c_s', 'c', 'specific heat capacity', DIM.specificHeat, false, 'positive'),
  T_ch: Q('T_ch', 'ΔT', 'temperature change', DIM.temperature, false),
  L_h: Q('L_h', 'L', 'specific latent heat', DIM.specificLatent, false, 'positive'),
  k_s: Q('k_s', 'k', 'spring constant', DIM.springConstant, false, 'positive'),
  x: Q('x', 'x', 'extension (or compression) of the spring', DIM.length, false),
  E_e: Q('E_e', 'E_e', 'elastic potential energy', DIM.energy, false, 'non-negative'),
  eta: Q('eta', 'η', 'efficiency (as a fraction)', DIM.none, false, 'non-negative'),
  E_in: Q('E_in', 'E_in', 'total energy input', DIM.energy, false, 'positive'),
  E_out: Q('E_out', 'E_out', 'useful energy output', DIM.energy, false, 'non-negative'),
});

/** Physical constants used by the library (values stated in every answer that uses them). */
export const CONSTANTS = Object.freeze({ G: 6.674e-11, k: 8.99e9, c: 3.0e8 });

export type Values = Readonly<Record<string, number>>;
/** A computed value, or a reason the data admits no (unique) physical answer. */
export type SolveOutcome = number | { readonly impossible: string } | { readonly ambiguous: string };

export interface Rearrangement { readonly expr: string; readonly f: (k: Values) => SolveOutcome; readonly note?: string }

export interface Formula {
  readonly id: string;
  readonly name: string;
  readonly topic: Topic;
  /** Display form, also parseable (internal symbols) for dimensional checks. */
  readonly equation: string;
  readonly vars: readonly string[];
  readonly solve: Readonly<Record<string, Rearrangement>>;
  /** lhs − rhs; ≈ 0 for consistent values. */
  readonly residual: (k: Values) => number;
  /** Magnitude scale for the residual tolerance. */
  readonly scale: (k: Values) => number;
  readonly assumptions: readonly string[];
  readonly explanation: string;
}

const nz = (x: number, what: string): SolveOutcome | null => (x === 0 ? { impossible: `${what} is zero, so the formula cannot be rearranged this way (division by zero).` } : null);
const div = (a: number, b: number, what: string): SolveOutcome => nz(b, what) ?? a / b;
const sqrtNN = (x: number, what: string): SolveOutcome => (x < -1e-12 ? { impossible: `${what} would be negative, so the given values are physically inconsistent.` } : Math.sqrt(Math.max(0, x)));
const deg = (x: number) => (x * Math.PI) / 180;
const abs = Math.abs;

function F(def: Formula): Formula { return Object.freeze(def); }

export const FORMULAS: readonly Formula[] = Object.freeze([
  F({ id: 'average-speed', name: 'Average speed', topic: 'kinematics', equation: 'v_av = d/t', vars: ['v_av', 'd', 't'],
    solve: { v_av: { expr: 'd/t', f: (k) => div(k.d!, k.t!, 'The time') }, d: { expr: 'v_av × t', f: (k) => k.v_av! * k.t! }, t: { expr: 'd/v_av', f: (k) => div(k.d!, k.v_av!, 'The speed') } },
    residual: (k) => k.v_av! - k.d! / k.t!, scale: (k) => abs(k.v_av!) + abs(k.d! / k.t!), assumptions: [],
    explanation: 'Average speed is the total distance travelled divided by the time taken. Speed is a scalar (no direction).' }),
  F({ id: 'acceleration', name: 'Definition of acceleration (v = u + at)', topic: 'kinematics', equation: 'v = u + a*t', vars: ['v', 'u', 'a', 't'],
    solve: { v: { expr: 'u + a·t', f: (k) => k.u! + k.a! * k.t! }, u: { expr: 'v − a·t', f: (k) => k.v! - k.a! * k.t! }, a: { expr: '(v − u)/t', f: (k) => div(k.v! - k.u!, k.t!, 'The time') }, t: { expr: '(v − u)/a', f: (k) => div(k.v! - k.u!, k.a!, 'The acceleration') } },
    residual: (k) => k.v! - (k.u! + k.a! * k.t!), scale: (k) => abs(k.v!) + abs(k.u!) + abs(k.a! * k.t!), assumptions: ['The acceleration is constant.', 'Motion is along a straight line.'],
    explanation: 'Acceleration is the rate of change of velocity: a = (v − u)/t. Velocity and acceleration are vectors, so their signs show direction.' }),
  F({ id: 'displacement-time', name: 'Displacement with constant acceleration', topic: 'kinematics', equation: 's = u*t + 1/2*a*t^2', vars: ['s', 'u', 'a', 't'],
    solve: {
      s: { expr: 'u·t + ½·a·t²', f: (k) => k.u! * k.t! + 0.5 * k.a! * k.t! ** 2 },
      u: { expr: '(s − ½·a·t²)/t', f: (k) => div(k.s! - 0.5 * k.a! * k.t! ** 2, k.t!, 'The time') },
      a: { expr: '2(s − u·t)/t²', f: (k) => div(2 * (k.s! - k.u! * k.t!), k.t! ** 2, 'The time') },
      t: { expr: 't = (−u ± √(u² + 2·a·s))/a (positive root)', note: 'This is a quadratic in t; only a non-negative root is physical.', f: (k) => {
        const { u = 0, a = 0, s = 0 } = k;
        if (a === 0) return u === 0 ? { impossible: 'With zero initial velocity and zero acceleration the object never moves.' } : div(s, u, 'The initial velocity');
        const disc = u * u + 2 * a * s;
        if (disc < 0) return { impossible: 'The object never reaches that displacement with these values.' };
        const roots = [(-u + Math.sqrt(disc)) / a, (-u - Math.sqrt(disc)) / a].filter((r) => r >= -1e-12);
        const uniq = [...new Set(roots.map((r) => Number(r.toPrecision(12))))];
        if (uniq.length === 0) return { impossible: 'Only negative times satisfy the equation, so this does not happen after the start.' };
        if (uniq.length > 1) return { ambiguous: `Two times satisfy the equation (${uniq.map((r) => Number(r.toPrecision(4))).join(' s and ')} s), for example on the way up and on the way down. Say which one is wanted.` };
        return uniq[0]!;
      } },
    },
    residual: (k) => k.s! - (k.u! * k.t! + 0.5 * k.a! * k.t! ** 2), scale: (k) => abs(k.s!) + abs(k.u! * k.t!) + abs(0.5 * k.a! * k.t! ** 2), assumptions: ['The acceleration is constant.', 'Motion is along a straight line.'],
    explanation: 'For constant acceleration, displacement grows with time as s = ut + ½at².' }),
  F({ id: 'velocity-displacement', name: 'Velocity–displacement relation (v² = u² + 2as)', topic: 'kinematics', equation: 'v^2 = u^2 + 2*a*s', vars: ['v', 'u', 'a', 's'],
    solve: {
      v: { expr: '√(u² + 2·a·s)', note: 'The square root gives the speed; the direction must come from the situation.', f: (k) => sqrtNN(k.u! ** 2 + 2 * k.a! * k.s!, 'u² + 2as') },
      u: { expr: '√(v² − 2·a·s)', note: 'The square root gives the initial speed; the direction must come from the situation.', f: (k) => sqrtNN(k.v! ** 2 - 2 * k.a! * k.s!, 'v² − 2as') },
      a: { expr: '(v² − u²)/(2s)', f: (k) => div(k.v! ** 2 - k.u! ** 2, 2 * k.s!, 'The displacement') },
      s: { expr: '(v² − u²)/(2a)', f: (k) => div(k.v! ** 2 - k.u! ** 2, 2 * k.a!, 'The acceleration') },
    },
    residual: (k) => k.v! ** 2 - (k.u! ** 2 + 2 * k.a! * k.s!), scale: (k) => k.v! ** 2 + k.u! ** 2 + abs(2 * k.a! * k.s!), assumptions: ['The acceleration is constant.', 'Motion is along a straight line.'],
    explanation: 'v² = u² + 2as links velocities and displacement without needing the time.' }),
  F({ id: 'average-velocity', name: 'Displacement from average velocity', topic: 'kinematics', equation: 's = (u + v)/2*t', vars: ['s', 'u', 'v', 't'],
    solve: { s: { expr: '(u + v)/2 · t', f: (k) => ((k.u! + k.v!) / 2) * k.t! }, t: { expr: '2s/(u + v)', f: (k) => div(2 * k.s!, k.u! + k.v!, 'u + v') }, u: { expr: '2s/t − v', f: (k) => div(2 * k.s!, k.t!, 'The time') as number - k.v! }, v: { expr: '2s/t − u', f: (k) => div(2 * k.s!, k.t!, 'The time') as number - k.u! } },
    residual: (k) => k.s! - ((k.u! + k.v!) / 2) * k.t!, scale: (k) => abs(k.s!) + abs(((k.u! + k.v!) / 2) * k.t!), assumptions: ['The acceleration is constant.'],
    explanation: 'With constant acceleration the average velocity is (u + v)/2.' }),
  F({ id: 'newton-second', name: "Newton's second law", topic: 'dynamics', equation: 'F = m*a', vars: ['F', 'm', 'a'],
    solve: { F: { expr: 'm·a', f: (k) => k.m! * k.a! }, m: { expr: 'F/a', f: (k) => div(k.F!, k.a!, 'The acceleration') }, a: { expr: 'F/m', f: (k) => div(k.F!, k.m!, 'The mass') } },
    residual: (k) => k.F! - k.m! * k.a!, scale: (k) => abs(k.F!) + abs(k.m! * k.a!), assumptions: ['F is the net (resultant) force on the object.', 'The mass is constant.'],
    explanation: "Newton's second law: the net force equals mass times acceleration, and the acceleration is in the direction of the net force." }),
  F({ id: 'weight', name: 'Weight', topic: 'dynamics', equation: 'F_g = m*g', vars: ['F_g', 'm', 'g'],
    solve: { F_g: { expr: 'm·g', f: (k) => k.m! * k.g! }, m: { expr: 'F_g/g', f: (k) => div(k.F_g!, k.g!, 'g') }, g: { expr: 'F_g/m', f: (k) => div(k.F_g!, k.m!, 'The mass') } },
    residual: (k) => k.F_g! - k.m! * k.g!, scale: (k) => abs(k.F_g!) + abs(k.m! * k.g!), assumptions: ['Weight acts vertically downward.'],
    explanation: 'Weight is the gravitational force on a mass: F_g = mg. Mass (kg) is not the same as weight (N).' }),
  F({ id: 'momentum', name: 'Momentum', topic: 'momentum', equation: 'p = m*v', vars: ['p', 'm', 'v'],
    solve: { p: { expr: 'm·v', f: (k) => k.m! * k.v! }, m: { expr: 'p/v', f: (k) => div(k.p!, k.v!, 'The velocity') }, v: { expr: 'p/m', f: (k) => div(k.p!, k.m!, 'The mass') } },
    residual: (k) => k.p! - k.m! * k.v!, scale: (k) => abs(k.p!) + abs(k.m! * k.v!), assumptions: [],
    explanation: 'Momentum is mass times velocity. It is a vector with the same direction as the velocity.' }),
  F({ id: 'impulse-force', name: 'Impulse from force and time', topic: 'momentum', equation: 'J = F*t', vars: ['J', 'F', 't'],
    solve: { J: { expr: 'F·Δt', f: (k) => k.F! * k.t! }, F: { expr: 'J/Δt', f: (k) => div(k.J!, k.t!, 'The time') }, t: { expr: 'J/F', f: (k) => div(k.J!, k.F!, 'The force') } },
    residual: (k) => k.J! - k.F! * k.t!, scale: (k) => abs(k.J!) + abs(k.F! * k.t!), assumptions: ['The force is constant (or F is the average force) during Δt.'],
    explanation: 'Impulse is force multiplied by the time it acts, and it equals the change in momentum.' }),
  F({ id: 'impulse-momentum', name: 'Impulse–momentum theorem', topic: 'momentum', equation: 'J = m*(v - u)', vars: ['J', 'm', 'v', 'u'],
    solve: { J: { expr: 'm(v − u)', f: (k) => k.m! * (k.v! - k.u!) }, m: { expr: 'J/(v − u)', f: (k) => div(k.J!, k.v! - k.u!, 'The change in velocity') }, v: { expr: 'u + J/m', f: (k) => k.u! + (div(k.J!, k.m!, 'The mass') as number) }, u: { expr: 'v − J/m', f: (k) => k.v! - (div(k.J!, k.m!, 'The mass') as number) } },
    residual: (k) => k.J! - k.m! * (k.v! - k.u!), scale: (k) => abs(k.J!) + abs(k.m! * k.v!) + abs(k.m! * k.u!), assumptions: [],
    explanation: 'The impulse on an object equals its change in momentum: J = Δp = m(v − u).' }),
  F({ id: 'momentum-conservation-inelastic', name: 'Conservation of momentum (objects stick together)', topic: 'momentum', equation: 'm_1*u_1 + m_2*u_2 = (m_1 + m_2)*v', vars: ['m_1', 'u_1', 'm_2', 'u_2', 'v'],
    solve: { v: { expr: '(m₁u₁ + m₂u₂)/(m₁ + m₂)', f: (k) => div(k.m_1! * k.u_1! + k.m_2! * k.u_2!, k.m_1! + k.m_2!, 'The total mass') }, u_1: { expr: '((m₁ + m₂)v − m₂u₂)/m₁', f: (k) => div((k.m_1! + k.m_2!) * k.v! - k.m_2! * k.u_2!, k.m_1!, 'm₁') }, u_2: { expr: '((m₁ + m₂)v − m₁u₁)/m₂', f: (k) => div((k.m_1! + k.m_2!) * k.v! - k.m_1! * k.u_1!, k.m_2!, 'm₂') } },
    residual: (k) => k.m_1! * k.u_1! + k.m_2! * k.u_2! - (k.m_1! + k.m_2!) * k.v!, scale: (k) => abs(k.m_1! * k.u_1!) + abs(k.m_2! * k.u_2!) + abs((k.m_1! + k.m_2!) * k.v!), assumptions: ['The system is isolated (no external net force).', 'The objects move together after the collision (perfectly inelastic).', 'One direction is chosen as positive; velocities in the other direction are negative.'],
    explanation: 'In an isolated system total momentum before a collision equals total momentum after it.' }),
  F({ id: 'work', name: 'Work done by a force along the displacement', topic: 'energy', equation: 'W = F*d', vars: ['W', 'F', 'd'],
    solve: { W: { expr: 'F·d', f: (k) => k.F! * k.d! }, F: { expr: 'W/d', f: (k) => div(k.W!, k.d!, 'The distance') }, d: { expr: 'W/F', f: (k) => div(k.W!, k.F!, 'The force') } },
    residual: (k) => k.W! - k.F! * k.d!, scale: (k) => abs(k.W!) + abs(k.F! * k.d!), assumptions: ['The force is constant and acts along the direction of motion (θ = 0).'],
    explanation: 'Work is the energy transferred by a force: W = Fd when the force is along the displacement. Work is a scalar measured in joules.' }),
  F({ id: 'work-angle', name: 'Work done by a force at an angle', topic: 'energy', equation: 'W = F*d*cos(theta°)', vars: ['W', 'F', 'd', 'theta'],
    solve: { W: { expr: 'F·d·cos θ', f: (k) => k.F! * k.d! * Math.cos(deg(k.theta!)) }, F: { expr: 'W/(d·cos θ)', f: (k) => div(k.W!, k.d! * Math.cos(deg(k.theta!)), 'd·cos θ') }, d: { expr: 'W/(F·cos θ)', f: (k) => div(k.W!, k.F! * Math.cos(deg(k.theta!)), 'F·cos θ') } },
    residual: (k) => k.W! - k.F! * k.d! * Math.cos(deg(k.theta!)), scale: (k) => abs(k.W!) + abs(k.F! * k.d!), assumptions: ['The force is constant.', 'θ is the angle between the force and the displacement.'],
    explanation: 'Only the component of the force along the displacement does work: W = Fd cos θ.' }),
  F({ id: 'kinetic-energy', name: 'Kinetic energy', topic: 'energy', equation: 'E_k = 1/2*m*v^2', vars: ['E_k', 'm', 'v'],
    solve: { E_k: { expr: '½·m·v²', f: (k) => 0.5 * k.m! * k.v! ** 2 }, m: { expr: '2E_k/v²', f: (k) => div(2 * k.E_k!, k.v! ** 2, 'The speed') }, v: { expr: '√(2E_k/m)', note: 'The square root gives the speed (magnitude).', f: (k) => sqrtNN(div(2 * k.E_k!, k.m!, 'The mass') as number, '2E_k/m') } },
    residual: (k) => k.E_k! - 0.5 * k.m! * k.v! ** 2, scale: (k) => abs(k.E_k!) + 0.5 * abs(k.m!) * k.v! ** 2, assumptions: [],
    explanation: 'Kinetic energy is the energy of motion, ½mv². It depends on the square of the speed, so doubling the speed quadruples it.' }),
  F({ id: 'potential-energy', name: 'Gravitational potential energy', topic: 'energy', equation: 'E_p = m*g*h', vars: ['E_p', 'm', 'g', 'h'],
    solve: { E_p: { expr: 'm·g·h', f: (k) => k.m! * k.g! * k.h! }, m: { expr: 'E_p/(g·h)', f: (k) => div(k.E_p!, k.g! * k.h!, 'g·h') }, h: { expr: 'E_p/(m·g)', f: (k) => div(k.E_p!, k.m! * k.g!, 'm·g') }, g: { expr: 'E_p/(m·h)', f: (k) => div(k.E_p!, k.m! * k.h!, 'm·h') } },
    residual: (k) => k.E_p! - k.m! * k.g! * k.h!, scale: (k) => abs(k.E_p!) + abs(k.m! * k.g! * k.h!), assumptions: ['g is uniform (close to Earth’s surface).', 'h is measured from the chosen zero level.'],
    explanation: 'Gravitational potential energy change near Earth’s surface is mgh.' }),
  F({ id: 'free-fall-energy', name: 'Conservation of energy (falling from rest)', topic: 'energy', equation: 'v = sqrt(2*g*h)', vars: ['v', 'g', 'h'],
    solve: { v: { expr: '√(2·g·h)', f: (k) => sqrtNN(2 * k.g! * k.h!, '2gh') }, h: { expr: 'v²/(2g)', f: (k) => div(k.v! ** 2, 2 * k.g!, 'g') } },
    residual: (k) => k.v! ** 2 - 2 * k.g! * k.h!, scale: (k) => k.v! ** 2 + abs(2 * k.g! * k.h!), assumptions: ['The object starts from rest.', 'Air resistance is negligible, so mechanical energy is conserved (mgh = ½mv²).'],
    explanation: 'Without air resistance, the potential energy lost equals the kinetic energy gained: mgh = ½mv², so v = √(2gh), independent of mass.' }),
  F({ id: 'power-work', name: 'Power (work per time)', topic: 'power', equation: 'P = W/t', vars: ['P', 'W', 't'],
    solve: { P: { expr: 'W/t', f: (k) => div(k.W!, k.t!, 'The time') }, W: { expr: 'P·t', f: (k) => k.P! * k.t! }, t: { expr: 'W/P', f: (k) => div(k.W!, k.P!, 'The power') } },
    residual: (k) => k.P! - k.W! / k.t!, scale: (k) => abs(k.P!) + abs(k.W! / k.t!), assumptions: ['Average power over the interval.'],
    explanation: 'Power is the rate of doing work or transferring energy, measured in watts (1 W = 1 J/s).' }),
  F({ id: 'power-energy', name: 'Power (energy per time)', topic: 'power', equation: 'P = E/t', vars: ['P', 'E', 't'],
    solve: { P: { expr: 'E/t', f: (k) => div(k.E!, k.t!, 'The time') }, E: { expr: 'P·t', f: (k) => k.P! * k.t! }, t: { expr: 'E/P', f: (k) => div(k.E!, k.P!, 'The power') } },
    residual: (k) => k.P! - k.E! / k.t!, scale: (k) => abs(k.P!) + abs(k.E! / k.t!), assumptions: ['Average power over the interval.'],
    explanation: 'Energy transferred = power × time. A kilowatt-hour is 3.6 × 10⁶ J.' }),
  // R9-P07: lifting against gravity at steady speed: the work done is the potential energy gained.
  F({ id: 'power-lift', name: 'Power to raise a mass (P = mgh/t)', topic: 'power', equation: 'P = m*g*h/t', vars: ['P', 'm', 'g', 'h', 't'],
    solve: { P: { expr: 'm·g·h/t', f: (k) => div(k.m! * k.g! * k.h!, k.t!, 'The time') }, t: { expr: 'm·g·h/P', f: (k) => div(k.m! * k.g! * k.h!, k.P!, 'The power') }, h: { expr: 'P·t/(m·g)', f: (k) => div(k.P! * k.t!, k.m! * k.g!, 'm·g') }, m: { expr: 'P·t/(g·h)', f: (k) => div(k.P! * k.t!, k.g! * k.h!, 'g·h') } },
    residual: (k) => k.P! - (k.m! * k.g! * k.h!) / k.t!, scale: (k) => abs(k.P!) + abs((k.m! * k.g! * k.h!) / k.t!), assumptions: ['The mass is raised at a steady speed, so the useful work done equals the potential energy gained (mgh); other losses are ignored.', 'Average power over the interval.'],
    explanation: 'Raising a mass m through a height h needs work mgh; dividing by the time gives the average power.' }),
  F({ id: 'power-force', name: 'Power from force and velocity', topic: 'power', equation: 'P = F*v', vars: ['P', 'F', 'v'],
    solve: { P: { expr: 'F·v', f: (k) => k.F! * k.v! }, F: { expr: 'P/v', f: (k) => div(k.P!, k.v!, 'The velocity') }, v: { expr: 'P/F', f: (k) => div(k.P!, k.F!, 'The force') } },
    residual: (k) => k.P! - k.F! * k.v!, scale: (k) => abs(k.P!) + abs(k.F! * k.v!), assumptions: ['The force acts along the velocity.'],
    explanation: 'When a force moves an object at constant speed in its direction, the power is P = Fv.' }),
  F({ id: 'ohm', name: "Ohm's law", topic: 'electricity', equation: 'V = I*R', vars: ['V', 'I', 'R'],
    solve: { V: { expr: 'I·R', f: (k) => k.I! * k.R! }, I: { expr: 'V/R', f: (k) => div(k.V!, k.R!, 'The resistance') }, R: { expr: 'V/I', f: (k) => div(k.V!, k.I!, 'The current') } },
    residual: (k) => k.V! - k.I! * k.R!, scale: (k) => abs(k.V!) + abs(k.I! * k.R!), assumptions: ['The resistor is ohmic (constant resistance at constant temperature).'],
    explanation: "Ohm's law: the potential difference across a resistor equals current times resistance." }),
  F({ id: 'electric-power-vi', name: 'Electrical power (P = VI)', topic: 'electricity', equation: 'P = V*I', vars: ['P', 'V', 'I'],
    solve: { P: { expr: 'V·I', f: (k) => k.V! * k.I! }, V: { expr: 'P/I', f: (k) => div(k.P!, k.I!, 'The current') }, I: { expr: 'P/V', f: (k) => div(k.P!, k.V!, 'The voltage') } },
    residual: (k) => k.P! - k.V! * k.I!, scale: (k) => abs(k.P!) + abs(k.V! * k.I!), assumptions: [],
    explanation: 'Electrical power is the rate of energy transfer: P = VI.' }),
  F({ id: 'electric-power-i2r', name: 'Electrical power (P = I²R)', topic: 'electricity', equation: 'P = I^2*R', vars: ['P', 'I', 'R'],
    solve: { P: { expr: 'I²·R', f: (k) => k.I! ** 2 * k.R! }, R: { expr: 'P/I²', f: (k) => div(k.P!, k.I! ** 2, 'The current') }, I: { expr: '√(P/R)', note: 'The square root gives the size of the current.', f: (k) => sqrtNN(div(k.P!, k.R!, 'The resistance') as number, 'P/R') } },
    residual: (k) => k.P! - k.I! ** 2 * k.R!, scale: (k) => abs(k.P!) + abs(k.I! ** 2 * k.R!), assumptions: ['The resistor is ohmic.'],
    explanation: 'Combining P = VI with V = IR gives P = I²R (heating in a resistor).' }),
  F({ id: 'electric-power-v2r', name: 'Electrical power (P = V²/R)', topic: 'electricity', equation: 'P = V^2/R', vars: ['P', 'V', 'R'],
    solve: { P: { expr: 'V²/R', f: (k) => div(k.V! ** 2, k.R!, 'The resistance') }, R: { expr: 'V²/P', f: (k) => div(k.V! ** 2, k.P!, 'The power') }, V: { expr: '√(P·R)', note: 'The square root gives the size of the voltage.', f: (k) => sqrtNN(k.P! * k.R!, 'P·R') } },
    residual: (k) => k.P! - k.V! ** 2 / k.R!, scale: (k) => abs(k.P!) + abs(k.V! ** 2 / k.R!), assumptions: ['The resistor is ohmic.'],
    explanation: 'Combining P = VI with I = V/R gives P = V²/R.' }),
  F({ id: 'charge', name: 'Charge and current', topic: 'electricity', equation: 'q = I*t', vars: ['q', 'I', 't'],
    solve: { q: { expr: 'I·t', f: (k) => k.I! * k.t! }, I: { expr: 'Q/t', f: (k) => div(k.q!, k.t!, 'The time') }, t: { expr: 'Q/I', f: (k) => div(k.q!, k.I!, 'The current') } },
    residual: (k) => k.q! - k.I! * k.t!, scale: (k) => abs(k.q!) + abs(k.I! * k.t!), assumptions: ['The current is constant.'],
    explanation: 'Current is the rate of flow of charge: I = Q/t (1 A = 1 C/s).' }),
  F({ id: 'wave-speed', name: 'Wave equation', topic: 'waves', equation: 'v = f*lambda', vars: ['v', 'f', 'lambda'],
    solve: { v: { expr: 'f·λ', f: (k) => k.f! * k.lambda! }, f: { expr: 'v/λ', f: (k) => div(k.v!, k.lambda!, 'The wavelength') }, lambda: { expr: 'v/f', f: (k) => div(k.v!, k.f!, 'The frequency') } },
    residual: (k) => k.v! - k.f! * k.lambda!, scale: (k) => abs(k.v!) + abs(k.f! * k.lambda!), assumptions: ['v is the speed of the wave in the medium.'],
    explanation: 'For any periodic wave, speed = frequency × wavelength.' }),
  // ---------- Batch 2 ----------
  F({ id: 'friction', name: 'Friction force (F_f = μF_N)', topic: 'friction', equation: 'F_f = mu*F_N', vars: ['F_f', 'mu', 'F_N'],
    solve: { F_f: { expr: 'μ·F_N', f: (k) => k.mu! * k.F_N! }, mu: { expr: 'F_f/F_N', f: (k) => div(k.F_f!, k.F_N!, 'The normal force') }, F_N: { expr: 'F_f/μ', f: (k) => div(k.F_f!, k.mu!, 'The coefficient of friction') } },
    residual: (k) => k.F_f! - k.mu! * k.F_N!, scale: (k) => abs(k.F_f!) + abs(k.mu! * k.F_N!), assumptions: ['Sliding (kinetic) friction, or the maximum static friction, is μ times the normal force.'],
    explanation: 'Friction opposes the (attempted) motion. Its maximum size is μF_N; μ has no unit.' }),
  F({ id: 'normal-flat', name: 'Normal force on a horizontal surface', topic: 'friction', equation: 'F_N = m*g', vars: ['F_N', 'm', 'g'],
    solve: { F_N: { expr: 'm·g', f: (k) => k.m! * k.g! }, m: { expr: 'F_N/g', f: (k) => div(k.F_N!, k.g!, 'g') } },
    residual: (k) => k.F_N! - k.m! * k.g!, scale: (k) => abs(k.F_N!) + abs(k.m! * k.g!), assumptions: ['The surface is horizontal and no other vertical forces act, so the normal force balances the weight.'],
    explanation: 'On a horizontal surface with no other vertical forces, the normal force equals the weight (vertical forces balance).' }),
  F({ id: 'net-force-friction', name: 'Net force with friction', topic: 'friction', equation: 'F = F_a - F_f', vars: ['F', 'F_a', 'F_f'],
    solve: { F: { expr: 'F_app − F_f', f: (k) => k.F_a! - k.F_f! }, F_a: { expr: 'F + F_f', f: (k) => k.F! + k.F_f! }, F_f: { expr: 'F_app − F', f: (k) => k.F_a! - k.F! } },
    residual: (k) => k.F! - (k.F_a! - k.F_f!), scale: (k) => abs(k.F!) + abs(k.F_a!) + abs(k.F_f!), assumptions: ['The applied force is horizontal, along the motion; friction acts against the motion.', 'The object is sliding (kinetic friction).'],
    explanation: 'The net force is the applied force minus the friction force opposing the motion.' }),
  F({ id: 'circular-speed', name: 'Speed in a circle (v = 2πr/T)', topic: 'circular', equation: 'v = 2*pi*r/T', vars: ['v', 'r', 'T'],
    solve: { v: { expr: '2πr/T', f: (k) => div(2 * Math.PI * k.r!, k.T!, 'The period') }, r: { expr: 'vT/(2π)', f: (k) => (k.v! * k.T!) / (2 * Math.PI) }, T: { expr: '2πr/v', f: (k) => div(2 * Math.PI * k.r!, k.v!, 'The speed') } },
    residual: (k) => k.v! - (2 * Math.PI * k.r!) / k.T!, scale: (k) => abs(k.v!) + abs((2 * Math.PI * k.r!) / k.T!), assumptions: ['Uniform circular motion (constant speed).'],
    explanation: 'In one period the object travels one circumference, 2πr.' }),
  F({ id: 'angular-velocity-period', name: 'Angular velocity (ω = 2π/T)', topic: 'circular', equation: 'omega = 2*pi/T', vars: ['omega', 'T'],
    solve: { omega: { expr: '2π/T', f: (k) => div(2 * Math.PI, k.T!, 'The period') }, T: { expr: '2π/ω', f: (k) => div(2 * Math.PI, k.omega!, 'The angular velocity') } },
    residual: (k) => k.omega! - (2 * Math.PI) / k.T!, scale: (k) => abs(k.omega!) + abs((2 * Math.PI) / k.T!), assumptions: ['Uniform circular motion.'],
    explanation: 'Angular velocity is the angle turned per second, in rad/s; one full turn is 2π rad.' }),
  F({ id: 'linear-angular', name: 'Linear and angular speed (v = ωr)', topic: 'circular', equation: 'v = omega*r', vars: ['v', 'omega', 'r'],
    solve: { v: { expr: 'ω·r', f: (k) => k.omega! * k.r! }, omega: { expr: 'v/r', f: (k) => div(k.v!, k.r!, 'The radius') }, r: { expr: 'v/ω', f: (k) => div(k.v!, k.omega!, 'The angular velocity') } },
    residual: (k) => k.v! - k.omega! * k.r!, scale: (k) => abs(k.v!) + abs(k.omega! * k.r!), assumptions: ['ω in rad/s.'],
    explanation: 'Points further from the centre move faster: v = ωr.' }),
  F({ id: 'centripetal-acceleration', name: 'Centripetal acceleration (a_c = v²/r)', topic: 'circular', equation: 'a_c = v^2/r', vars: ['a_c', 'v', 'r'],
    solve: { a_c: { expr: 'v²/r', f: (k) => div(k.v! ** 2, k.r!, 'The radius') }, v: { expr: '√(a_c·r)', f: (k) => sqrtNN(k.a_c! * k.r!, 'a_c·r') }, r: { expr: 'v²/a_c', f: (k) => div(k.v! ** 2, k.a_c!, 'The centripetal acceleration') } },
    residual: (k) => k.a_c! - k.v! ** 2 / k.r!, scale: (k) => abs(k.a_c!) + abs(k.v! ** 2 / k.r!), assumptions: ['Uniform circular motion.'],
    explanation: 'An object moving in a circle at constant speed accelerates towards the centre: a_c = v²/r.' }),
  F({ id: 'centripetal-force', name: 'Centripetal force (F_c = mv²/r)', topic: 'circular', equation: 'F_c = m*v^2/r', vars: ['F_c', 'm', 'v', 'r'],
    solve: { F_c: { expr: 'm·v²/r', f: (k) => div(k.m! * k.v! ** 2, k.r!, 'The radius') }, m: { expr: 'F_c·r/v²', f: (k) => div(k.F_c! * k.r!, k.v! ** 2, 'The speed') }, v: { expr: '√(F_c·r/m)', f: (k) => sqrtNN(div(k.F_c! * k.r!, k.m!, 'The mass') as number, 'F_c·r/m') }, r: { expr: 'm·v²/F_c', f: (k) => div(k.m! * k.v! ** 2, k.F_c!, 'The centripetal force') } },
    residual: (k) => k.F_c! - (k.m! * k.v! ** 2) / k.r!, scale: (k) => abs(k.F_c!) + abs((k.m! * k.v! ** 2) / k.r!), assumptions: ['Uniform circular motion; F_c is the net force towards the centre (provided by tension, friction, gravity, …).'],
    explanation: 'Centripetal force is not a new force: it is the net inward force that some real force provides.' }),
  F({ id: 'gravitation', name: "Newton's law of gravitation", topic: 'gravitation', equation: 'F = G*m_1*m_2/r^2', vars: ['F', 'm_1', 'm_2', 'r'],
    solve: { F: { expr: 'G·m₁·m₂/r²', f: (k) => div(CONSTANTS.G * k.m_1! * k.m_2!, k.r! ** 2, 'The separation') }, r: { expr: '√(G·m₁·m₂/F)', f: (k) => sqrtNN(div(CONSTANTS.G * k.m_1! * k.m_2!, k.F!, 'The force') as number, 'G·m₁·m₂/F') }, m_1: { expr: 'F·r²/(G·m₂)', f: (k) => div(k.F! * k.r! ** 2, CONSTANTS.G * k.m_2!, 'm₂') }, m_2: { expr: 'F·r²/(G·m₁)', f: (k) => div(k.F! * k.r! ** 2, CONSTANTS.G * k.m_1!, 'm₁') } },
    residual: (k) => k.F! - (CONSTANTS.G * k.m_1! * k.m_2!) / k.r! ** 2, scale: (k) => abs(k.F!) + abs((CONSTANTS.G * k.m_1! * k.m_2!) / k.r! ** 2), assumptions: [`G = ${CONSTANTS.G} N·m²/kg².`, 'The masses are point masses or spheres; r is measured between their centres.', 'The force is attractive.'],
    explanation: 'Every two masses attract with a force proportional to the product of the masses and inversely proportional to the square of the distance between their centres.' }),
  F({ id: 'field-strength-gravity', name: 'Gravitational field strength (g = GM/r²)', topic: 'gravitation', equation: 'g = G*M/r^2', vars: ['g', 'M', 'r'],
    solve: { g: { expr: 'G·M/r²', f: (k) => div(CONSTANTS.G * k.M!, k.r! ** 2, 'The radius') }, M: { expr: 'g·r²/G', f: (k) => (k.g! * k.r! ** 2) / CONSTANTS.G }, r: { expr: '√(G·M/g)', f: (k) => sqrtNN(div(CONSTANTS.G * k.M!, k.g!, 'g') as number, 'G·M/g') } },
    residual: (k) => k.g! - (CONSTANTS.G * k.M!) / k.r! ** 2, scale: (k) => abs(k.g!) + abs((CONSTANTS.G * k.M!) / k.r! ** 2), assumptions: [`G = ${CONSTANTS.G} N·m²/kg².`, 'The central body is spherical; r is measured from its centre.'],
    explanation: 'The gravitational field strength at distance r from a mass M is GM/r².' }),
  F({ id: 'orbital-speed', name: 'Orbital speed (v = √(GM/r))', topic: 'gravitation', equation: 'v = sqrt(G*M/r)', vars: ['v', 'M', 'r'],
    solve: { v: { expr: '√(G·M/r)', f: (k) => sqrtNN(div(CONSTANTS.G * k.M!, k.r!, 'The orbital radius') as number, 'G·M/r') }, r: { expr: 'G·M/v²', f: (k) => div(CONSTANTS.G * k.M!, k.v! ** 2, 'The speed') }, M: { expr: 'v²·r/G', f: (k) => (k.v! ** 2 * k.r!) / CONSTANTS.G } },
    residual: (k) => k.v! ** 2 - (CONSTANTS.G * k.M!) / k.r!, scale: (k) => k.v! ** 2 + abs((CONSTANTS.G * k.M!) / k.r!), assumptions: [`G = ${CONSTANTS.G} N·m²/kg².`, 'Circular orbit; gravity provides the centripetal force; the orbiting mass is much smaller than M.'],
    explanation: 'For a circular orbit gravity provides the centripetal force: GMm/r² = mv²/r, so v = √(GM/r).' }),
  F({ id: 'coulomb', name: "Coulomb's law (size of the force)", topic: 'electrostatics', equation: 'F = k*q_1*q_2/r^2', vars: ['F', 'q_1', 'q_2', 'r'],
    solve: { F: { expr: 'k·|q₁·q₂|/r²', note: 'Like charges repel and unlike charges attract; the formula gives the size of the force.', f: (k) => div(CONSTANTS.k * abs(k.q_1! * k.q_2!), k.r! ** 2, 'The separation') }, r: { expr: '√(k·|q₁·q₂|/F)', f: (k) => sqrtNN(div(CONSTANTS.k * abs(k.q_1! * k.q_2!), k.F!, 'The force') as number, 'k·q₁q₂/F') } },
    residual: (k) => abs(k.F!) - (CONSTANTS.k * abs(k.q_1! * k.q_2!)) / k.r! ** 2, scale: (k) => abs(k.F!) + abs((CONSTANTS.k * k.q_1! * k.q_2!) / k.r! ** 2), assumptions: [`k = ${CONSTANTS.k} N·m²/C².`, 'Point charges in air (or vacuum).'],
    explanation: 'The electrostatic force between point charges is proportional to the product of the charges and inversely proportional to the square of their separation.' }),
  F({ id: 'efield-force', name: 'Electric field strength (E = F/q)', topic: 'electrostatics', equation: 'E_f = F/q', vars: ['E_f', 'F', 'q'],
    solve: { E_f: { expr: 'F/q', f: (k) => abs(div(k.F!, k.q!, 'The charge') as number) }, F: { expr: 'q·E', f: (k) => abs(k.q! * k.E_f!) }, q: { expr: 'F/E', f: (k) => div(k.F!, k.E_f!, 'The field strength') } },
    residual: (k) => k.E_f! - abs(k.F! / k.q!), scale: (k) => abs(k.E_f!) + abs(k.F! / k.q!), assumptions: ['The field is uniform where the charge is; sizes only (a positive charge is pushed along the field, a negative charge against it).'],
    explanation: 'Electric field strength is the force per unit charge, in N/C (equivalently V/m).' }),
  F({ id: 'efield-point', name: 'Field of a point charge (E = kq/r²)', topic: 'electrostatics', equation: 'E_f = k*q/r^2', vars: ['E_f', 'q', 'r'],
    solve: { E_f: { expr: 'k·|q|/r²', f: (k) => div(CONSTANTS.k * abs(k.q!), k.r! ** 2, 'The distance') }, r: { expr: '√(k·|q|/E)', f: (k) => sqrtNN(div(CONSTANTS.k * abs(k.q!), k.E_f!, 'The field strength') as number, 'k·q/E') } },
    residual: (k) => k.E_f! - (CONSTANTS.k * abs(k.q!)) / k.r! ** 2, scale: (k) => abs(k.E_f!) + abs((CONSTANTS.k * k.q!) / k.r! ** 2), assumptions: [`k = ${CONSTANTS.k} N·m²/C².`, 'Point charge in air (or vacuum).'],
    explanation: 'The field of a point charge points away from a positive charge and towards a negative one, and weakens with the square of the distance.' }),
  F({ id: 'torque', name: 'Torque (perpendicular force)', topic: 'rotation', equation: 'tau = F*r', vars: ['tau', 'F', 'r'],
    solve: { tau: { expr: 'F·r', f: (k) => k.F! * k.r! }, F: { expr: 'τ/r', f: (k) => div(k.tau!, k.r!, 'The distance') }, r: { expr: 'τ/F', f: (k) => div(k.tau!, k.F!, 'The force') } },
    residual: (k) => k.tau! - k.F! * k.r!, scale: (k) => abs(k.tau!) + abs(k.F! * k.r!), assumptions: ['The force is perpendicular to the lever arm; r is the distance from the pivot.'],
    explanation: 'The turning effect (moment) of a force is force × perpendicular distance from the pivot, in N·m.' }),
  F({ id: 'torque-angle', name: 'Torque (force at an angle)', topic: 'rotation', equation: 'tau = F*r*sin(theta°)', vars: ['tau', 'F', 'r', 'theta'],
    solve: { tau: { expr: 'F·r·sin θ', f: (k) => k.F! * k.r! * Math.sin(deg(k.theta!)) }, F: { expr: 'τ/(r·sin θ)', f: (k) => div(k.tau!, k.r! * Math.sin(deg(k.theta!)), 'r·sin θ') } },
    residual: (k) => k.tau! - k.F! * k.r! * Math.sin(deg(k.theta!)), scale: (k) => abs(k.tau!) + abs(k.F! * k.r!), assumptions: ['θ is the angle between the force and the lever arm.'],
    explanation: 'Only the component of the force perpendicular to the lever arm turns the object: τ = Fr sin θ.' }),
  F({ id: 'snell', name: "Snell's law", topic: 'optics', equation: 'n_1*sin(theta_1°) = n_2*sin(theta_2°)', vars: ['n_1', 'theta_1', 'n_2', 'theta_2'],
    solve: {
      theta_2: { expr: 'sin⁻¹(n₁·sin θ₁ / n₂)', f: (k) => { const s = (k.n_1! * Math.sin(deg(k.theta_1!))) / k.n_2!; return s > 1 + 1e-12 ? { impossible: `n₁·sin θ₁ / n₂ = ${s.toPrecision(3)} > 1: there is no refracted ray. The light is totally internally reflected (the angle of incidence is larger than the critical angle).` } : (Math.asin(Math.min(1, s)) * 180) / Math.PI; } },
      theta_1: { expr: 'sin⁻¹(n₂·sin θ₂ / n₁)', f: (k) => { const s = (k.n_2! * Math.sin(deg(k.theta_2!))) / k.n_1!; return s > 1 + 1e-12 ? { impossible: 'No angle of incidence gives this angle of refraction.' } : (Math.asin(Math.min(1, s)) * 180) / Math.PI; } },
      n_2: { expr: 'n₁·sin θ₁ / sin θ₂', f: (k) => div(k.n_1! * Math.sin(deg(k.theta_1!)), Math.sin(deg(k.theta_2!)), 'sin θ₂') },
      n_1: { expr: 'n₂·sin θ₂ / sin θ₁', f: (k) => div(k.n_2! * Math.sin(deg(k.theta_2!)), Math.sin(deg(k.theta_1!)), 'sin θ₁') },
    },
    residual: (k) => k.n_1! * Math.sin(deg(k.theta_1!)) - k.n_2! * Math.sin(deg(k.theta_2!)), scale: (k) => abs(k.n_1!) + abs(k.n_2!), assumptions: ['Angles are measured from the normal to the surface.'],
    explanation: 'Light bends towards the normal when it slows down (enters a medium with a larger refractive index).' }),
  F({ id: 'critical-angle', name: 'Critical angle (sin θ_c = n₂/n₁)', topic: 'optics', equation: 'sin(theta_c°) = n_2/n_1', vars: ['theta_c', 'n_1', 'n_2'],
    solve: { theta_c: { expr: 'sin⁻¹(n₂/n₁)', f: (k) => (k.n_2! >= k.n_1! ? { impossible: 'Total internal reflection needs light travelling into a medium with a smaller refractive index (n₁ > n₂), so there is no critical angle here.' } : (Math.asin(k.n_2! / k.n_1!) * 180) / Math.PI) }, n_1: { expr: 'n₂/sin θ_c', f: (k) => div(k.n_2!, Math.sin(deg(k.theta_c!)), 'sin θ_c') } },
    residual: (k) => Math.sin(deg(k.theta_c!)) - k.n_2! / k.n_1!, scale: () => 1, assumptions: ['Light travels from the denser medium (n₁) towards the less dense medium (n₂).'],
    explanation: 'Beyond the critical angle all the light is reflected back into the denser medium (total internal reflection).' }),
  F({ id: 'refractive-index', name: 'Refractive index (n = c/v)', topic: 'optics', equation: 'n = c/v', vars: ['n', 'v'],
    solve: { n: { expr: 'c/v', f: (k) => div(CONSTANTS.c, k.v!, 'The speed') }, v: { expr: 'c/n', f: (k) => div(CONSTANTS.c, k.n!, 'The refractive index') } },
    residual: (k) => k.n! - CONSTANTS.c / k.v!, scale: (k) => abs(k.n!), assumptions: [`c = ${CONSTANTS.c} m/s (speed of light in vacuum).`],
    explanation: 'The refractive index tells how many times slower light travels in the medium than in vacuum.' }),
  F({ id: 'thin-lens', name: 'Thin lens equation', topic: 'optics', equation: '1/f_l = 1/d_o + 1/d_i', vars: ['f_l', 'd_o', 'd_i'],
    solve: {
      d_i: { expr: '1/(1/f − 1/d_o)', f: (k) => { const x = 1 / k.f_l! - 1 / k.d_o!; return abs(x) < 1e-15 ? { impossible: 'The object is at the focal point, so the rays emerge parallel and no image forms (it is “at infinity”).' } : 1 / x; } },
      d_o: { expr: '1/(1/f − 1/d_i)', f: (k) => { const x = 1 / k.f_l! - 1 / k.d_i!; return abs(x) < 1e-15 ? { impossible: 'No finite object distance gives this image.' } : 1 / x; } },
      f_l: { expr: '1/(1/d_o + 1/d_i)', f: (k) => { const x = 1 / k.d_o! + 1 / k.d_i!; return abs(x) < 1e-15 ? { impossible: 'These distances do not correspond to a lens with finite focal length.' } : 1 / x; } },
    },
    residual: (k) => 1 / k.f_l! - (1 / k.d_o! + 1 / k.d_i!), scale: (k) => abs(1 / k.f_l!) + abs(1 / k.d_o!) + abs(1 / k.d_i!), assumptions: ['Thin lens; “real is positive” sign convention (converging lens f > 0, diverging lens f < 0; a negative image distance means a virtual image on the same side as the object).'],
    explanation: '1/f = 1/d_o + 1/d_i links the focal length to the object and image distances.' }),
  F({ id: 'magnification', name: 'Magnification (M = −d_i/d_o)', topic: 'optics', equation: 'M_l = -d_i/d_o', vars: ['M_l', 'd_i', 'd_o'],
    solve: { M_l: { expr: '−d_i/d_o', f: (k) => -(div(k.d_i!, k.d_o!, 'The object distance') as number) }, d_i: { expr: '−M·d_o', f: (k) => -k.M_l! * k.d_o! } },
    residual: (k) => k.M_l! + k.d_i! / k.d_o!, scale: (k) => abs(k.M_l!) + abs(k.d_i! / k.d_o!), assumptions: ['“Real is positive” convention: a negative magnification means an inverted image.'],
    explanation: 'Magnification compares image size with object size; |M| > 1 is enlarged, M < 0 is inverted.' }),
  F({ id: 'specific-heat', name: 'Specific heat capacity (Q = mcΔT)', topic: 'thermal', equation: 'Q_h = m*c_s*T_ch', vars: ['Q_h', 'm', 'c_s', 'T_ch'],
    solve: { Q_h: { expr: 'm·c·ΔT', f: (k) => k.m! * k.c_s! * k.T_ch! }, m: { expr: 'Q/(c·ΔT)', f: (k) => div(k.Q_h!, k.c_s! * k.T_ch!, 'c·ΔT') }, c_s: { expr: 'Q/(m·ΔT)', f: (k) => div(k.Q_h!, k.m! * k.T_ch!, 'm·ΔT') }, T_ch: { expr: 'Q/(m·c)', f: (k) => div(k.Q_h!, k.m! * k.c_s!, 'm·c') } },
    residual: (k) => k.Q_h! - k.m! * k.c_s! * k.T_ch!, scale: (k) => abs(k.Q_h!) + abs(k.m! * k.c_s! * k.T_ch!), assumptions: ['No change of state during the heating.', 'No energy is lost to the surroundings.', 'A temperature change in °C equals the same change in K.'],
    explanation: 'The energy needed to change the temperature of a substance is mass × specific heat capacity × temperature change.' }),
  F({ id: 'latent-heat', name: 'Specific latent heat (Q = mL)', topic: 'thermal', equation: 'Q_h = m*L_h', vars: ['Q_h', 'm', 'L_h'],
    solve: { Q_h: { expr: 'm·L', f: (k) => k.m! * k.L_h! }, m: { expr: 'Q/L', f: (k) => div(k.Q_h!, k.L_h!, 'L') }, L_h: { expr: 'Q/m', f: (k) => div(k.Q_h!, k.m!, 'The mass') } },
    residual: (k) => k.Q_h! - k.m! * k.L_h!, scale: (k) => abs(k.Q_h!) + abs(k.m! * k.L_h!), assumptions: ['The substance is already at its melting or boiling point; the temperature stays constant during the change of state.'],
    explanation: 'During a change of state energy is transferred without a temperature change: Q = mL.' }),
  F({ id: 'hooke', name: "Hooke's law (F = kx)", topic: 'energy', equation: 'F = k_s*x', vars: ['F', 'k_s', 'x'],
    solve: { F: { expr: 'k·x', f: (k) => k.k_s! * k.x! }, k_s: { expr: 'F/x', f: (k) => div(k.F!, k.x!, 'The extension') }, x: { expr: 'F/k', f: (k) => div(k.F!, k.k_s!, 'The spring constant') } },
    residual: (k) => k.F! - k.k_s! * k.x!, scale: (k) => abs(k.F!) + abs(k.k_s! * k.x!), assumptions: ['The spring obeys Hooke’s law (within its limit of proportionality); F is the force stretching it.'],
    explanation: 'The extension of a spring is proportional to the force applied, up to the limit of proportionality.' }),
  F({ id: 'elastic-energy', name: 'Elastic potential energy (E = ½kx²)', topic: 'energy', equation: 'E_e = 1/2*k_s*x^2', vars: ['E_e', 'k_s', 'x'],
    solve: { E_e: { expr: '½·k·x²', f: (k) => 0.5 * k.k_s! * k.x! ** 2 }, k_s: { expr: '2E_e/x²', f: (k) => div(2 * k.E_e!, k.x! ** 2, 'The extension') }, x: { expr: '√(2E_e/k)', f: (k) => sqrtNN(div(2 * k.E_e!, k.k_s!, 'The spring constant') as number, '2E_e/k') } },
    residual: (k) => k.E_e! - 0.5 * k.k_s! * k.x! ** 2, scale: (k) => abs(k.E_e!) + abs(0.5 * k.k_s! * k.x! ** 2), assumptions: ['The spring obeys Hooke’s law.'],
    explanation: 'The energy stored in a stretched spring is ½kx² (the area under the force–extension graph).' }),
  F({ id: 'efficiency', name: 'Efficiency', topic: 'energy', equation: 'eta = E_out/E_in', vars: ['eta', 'E_out', 'E_in'],
    solve: { eta: { expr: 'E_out/E_in', f: (k) => { const e = div(k.E_out!, k.E_in!, 'The input energy') as number; return e > 1 + 1e-9 ? { impossible: 'The useful output is larger than the input: an efficiency above 100 % is impossible. Check which value is the input.' } : e; } }, E_out: { expr: 'η·E_in', f: (k) => k.eta! * k.E_in! }, E_in: { expr: 'E_out/η', f: (k) => div(k.E_out!, k.eta!, 'The efficiency') } },
    residual: (k) => k.eta! - k.E_out! / k.E_in!, scale: (k) => abs(k.eta!) + abs(k.E_out! / k.E_in!), assumptions: ['Efficiency is given as a fraction (multiply by 100 for a percentage).'],
    explanation: 'Efficiency = useful energy output / total energy input; it can never exceed 1 (100 %).' }),
  F({ id: 'period', name: 'Period and frequency', topic: 'waves', equation: 'f = 1/T', vars: ['f', 'T'],
    solve: { f: { expr: '1/T', f: (k) => div(1, k.T!, 'The period') }, T: { expr: '1/f', f: (k) => div(1, k.f!, 'The frequency') } },
    residual: (k) => k.f! - 1 / k.T!, scale: (k) => abs(k.f!) + abs(1 / k.T!), assumptions: [],
    explanation: 'The period is the time for one complete cycle; frequency is the number of cycles per second.' }),
]);

/** Standard gravitational field strength used when the question implies Earth and gives no value. */
export const G_EARTH = 9.81;

export function dimsTable(): Record<string, Dim> {
  return { ...Object.fromEntries(Object.values(QUANTITIES).map((q) => [q.symbol, q.dim])), ...CONSTANT_DIMS };
}

/** Dimensions of the constants appearing in formula equations (G, k, c). */
const CONSTANT_DIMS: Readonly<Record<string, Dim>> = Object.freeze({ G: [3, -1, -2, 0, 0] as Dim, k: [3, 1, -4, -2, 0] as Dim, c: DIM.velocity });
