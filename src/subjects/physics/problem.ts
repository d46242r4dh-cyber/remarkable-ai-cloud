// Agent 3: reads knowns, the unknown and any student answer from a recognized physics
// question. Explicit assignments ("m = 5 kg", "a = ?") are preferred; values in sentences
// are mapped by their unit's dimension plus nearby keywords. Anything that cannot be
// assigned unambiguously is reported, never guessed.
import { LIMITS, UnsupportedError } from '../math/shared/limits.ts';
import { findQuantities, parseQuantity, countSigFigs } from './quantities.ts';
import type { Quantity } from './quantities.ts';
import { DIM, sameDim, siUnitOf } from './units.ts';
import { QUANTITIES } from './formulas.ts';

export interface Known {
  readonly symbol: string;
  /** Value in SI units. */
  readonly si: number;
  readonly sigFigs: number;
  /** Batch 4 (F): a whole number with no stated precision (its sigFigs is a working precision). */
  readonly unspecified?: boolean;
  /** How the value entered: written with a unit, stated in words ("from rest"), or assumed (g). */
  readonly source: 'given' | 'stated' | 'assumed';
  readonly text: string;
  /** Conversion explanation when the written unit was not SI. */
  readonly conversion?: string;
}

export interface StudentFormula { readonly line: string; readonly lhs: string; readonly rhs: string }

export interface PhysicsProblem {
  readonly knowns: ReadonlyMap<string, Known>;
  readonly target: string | null;
  readonly studentAnswer: { readonly symbol: string | null; readonly text: string; readonly quantity: Quantity | null; readonly unitless: number | null } | null;
  /** R9-P09: a value for the asked quantity stated in the question itself, before the question is asked. */
  readonly givenTarget: Quantity | null;
  readonly studentFormulas: readonly StudentFormula[];
  readonly notices: string[];
  readonly ambiguities: string[];
  readonly unitErrors: { readonly symbol: string; readonly text: string; readonly expected: string; readonly got: string }[];
  readonly flags: { readonly freeFall: boolean; readonly earth: boolean; readonly onSurface: boolean; readonly collision: boolean; readonly thermal: boolean; readonly optics: boolean; readonly circular: boolean; readonly friction: boolean; readonly incline: boolean; readonly electro: boolean; readonly pair: boolean; readonly central: boolean };
}

/** Written symbol → internal symbol. */
const ALIASES: Readonly<Record<string, string>> = {
  m: 'm', m1: 'm_1', m_1: 'm_1', 'm₁': 'm_1', m2: 'm_2', m_2: 'm_2', 'm₂': 'm_2', u1: 'u_1', u_1: 'u_1', 'u₁': 'u_1', u2: 'u_2', u_2: 'u_2', 'u₂': 'u_2',
  t: 't', d: 'd', s: 's', h: 'h', u: 'u', v: 'v', vi: 'u', v_i: 'u', v0: 'u', v_0: 'u', vf: 'v', v_f: 'v', a: 'a', g: 'g', F: 'F', Fnet: 'F', F_net: 'F', Fg: 'F_g', F_g: 'F_g',
  W: 'W', Ek: 'E_k', E_k: 'E_k', KE: 'E_k', Ep: 'E_p', E_p: 'E_p', PE: 'E_p', GPE: 'E_p', E: 'E', P: 'P', p: 'p', J: 'J', V: 'V', I: 'I', R: 'R', Q: 'q',
  f: 'f', 'λ': 'lambda', lambda: 'lambda', T: 'T', 'θ': 'theta', theta: 'theta', v_avg: 'v_av', vavg: 'v_av', v_av: 'v_av',
  q: 'q', mu: 'mu', 'μ': 'mu', Ff: 'F_f', F_f: 'F_f', FN: 'F_N', F_N: 'F_N', Fapp: 'F_a', F_app: 'F_a', F_a: 'F_a', r: 'r', 'ω': 'omega', omega: 'omega',
  ac: 'a_c', a_c: 'a_c', Fc: 'F_c', F_c: 'F_c', M: 'M', q1: 'q_1', q_1: 'q_1', 'q₁': 'q_1', q2: 'q_2', q_2: 'q_2', 'q₂': 'q_2', 'τ': 'tau', tau: 'tau',
  n: 'n', n1: 'n_1', n_1: 'n_1', 'n₁': 'n_1', n2: 'n_2', n_2: 'n_2', 'n₂': 'n_2', 'θ1': 'theta_1', 'θ_1': 'theta_1', 'θ₁': 'theta_1', theta_1: 'theta_1', 'θ2': 'theta_2', 'θ_2': 'theta_2', 'θ₂': 'theta_2', theta_2: 'theta_2',
  'θc': 'theta_c', 'θ_c': 'theta_c', theta_c: 'theta_c', d_o: 'd_o', do: 'd_o', d_i: 'd_i', di: 'd_i', c: 'c_s', 'ΔT': 'T_ch', T_ch: 'T_ch', delta_T: 'T_ch', L: 'L_h',
  k: 'k_s', x: 'x', Ee: 'E_e', E_e: 'E_e', 'η': 'eta', eta: 'eta', E_in: 'E_in', Ein: 'E_in', E_out: 'E_out', Eout: 'E_out', E_field: 'E_f',
};
/** Context remapping of letters that mean different quantities in different topics. */
function contextSymbol(symbol: string, flags: PhysicsProblem['flags']): string {
  if (flags.thermal && symbol === 'q') return 'Q_h';
  if (flags.optics && symbol === 'f') return 'f_l';
  if (flags.optics && symbol === 'M') return 'M_l';
  if (flags.electro && symbol === 'E') return 'E_f';
  return symbol;
}
/** When a written unit does not fit the alias, try the other quantity commonly written with that letter. */
// c with a speed unit is the speed of light (a wave speed v), not a specific heat capacity.
const SAME_LETTER: Readonly<Record<string, readonly string[]>> = { q: ['Q_h'], Q_h: ['q'], E: ['E_f'], f: ['f_l'], M: ['M_l'], d: ['d_o'], F: ['F_f', 'F_N', 'F_c'], c_s: ['v'] };
const SYMBOL_RE = Object.keys(ALIASES).sort((a, b) => b.length - a.length).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
const ASSIGN = new RegExp(`(?<![A-Za-z0-9_])(${SYMBOL_RE})\\s*=\\s*([^,;\\n=]+?)(?=\\s*(?:[,;\\n]|\\.(?:\\s|$)|$|\\band\\b))`, 'g');

// Case matters for the symbol (F force, f frequency), not for the verb.
const BARE_TARGET = new RegExp(`^(?:[Ff]ind|[Cc]alculate|[Dd]etermine|[Ww]ork out|[Ww]hat is|[Ww]hat's)\\s+(?:the value of\\s+)?(${SYMBOL_RE})(?=\\s*(?:[.?!,]|$|\\s+(?:in|if|when|given|using|for|at)\\b))`);

const TARGETS: readonly (readonly [RegExp, string])[] = [
  [/coefficient of (kinetic |static )?friction/, 'mu'], [/friction(al)? force|force of friction|\bfriction\b/, 'F_f'], [/normal (reaction )?force|reaction force/, 'F_N'],
  [/centripetal force/, 'F_c'], [/centripetal acceleration/, 'a_c'], [/angular (velocity|speed)/, 'omega'], [/orbital (speed|velocity)/, 'v'], [/orbital period|period of (the )?orbit/, 'T'], [/\bradius\b|orbital radius/, 'r'],
  [/gravitational field strength|acceleration due to gravity|value of g\b/, 'g'], [/gravitational force|force of (gravitational )?attraction|electrostatic force|electric force|coulomb force|force between/, 'F'],
  [/electric field|field strength/, 'E_f'], [/\btorque\b|\bmoment\b/, 'tau'],
  [/angle of refraction|refracted angle/, 'theta_2'], [/angle of incidence/, 'theta_1'], [/critical angle/, 'theta_c'], [/refractive index/, 'n'],
  [/focal length/, 'f_l'], [/image distance|(where|how far)[^.?]*image|position of the image/, 'd_i'], [/object distance/, 'd_o'], [/magnification/, 'M_l'],
  [/specific heat( capacity)?/, 'c_s'], [/(specific )?latent heat/, 'L_h'], [/temperature (change|rise|increase|decrease)|change in temperature|rise in temperature|by how much[^.?]*temperature/, 'T_ch'],
  [/\bheat\b|thermal energy|energy (is )?(needed|required|supplied|transferred|absorbed|released)[^.?]*(heat|warm|melt|boil|freez|cool|temperature)/, 'Q_h'],
  [/spring constant/, 'k_s'], [/extension|compression|stretch/, 'x'], [/elastic (potential )?energy|energy stored in the spring/, 'E_e'], [/efficiency/, 'eta'], [/useful (energy|output)/, 'E_out'], [/(total|input) energy|energy input/, 'E_in'],
  [/kinetic energy/, 'E_k'], [/(gravitational )?potential energy/, 'E_p'], [/work done|\bwork\b/, 'W'], [/net force|resultant force/, 'F'], [/\bweight\b/, 'F_g'],
  [/\bimpulse\b/, 'J'], [/\bmomentum\b/, 'p'], [/\bpower\b/, 'P'], [/\bcurrent\b/, 'I'], [/potential difference|voltage/, 'V'], [/resistance/, 'R'], [/\bcharge\b/, 'q'],
  [/wavelength/, 'lambda'], [/frequency/, 'f'], [/\bperiod\b/, 'T'], [/final (velocity|speed)/, 'v'], [/initial (velocity|speed)/, 'u'], [/average speed/, 'v_av'],
  [/acceleration|decelerat/, 'a'], [/\bforce\b/, 'F'], [/how fast|\bspeed\b|\bvelocity\b/, 'v'], [/how long|\btime\b/, 't'], [/how high|\bheight\b/, 'h'],
  [/displacement/, 's'], [/how far|distance/, 'd'], [/\bmass\b/, 'm'], [/\benergy\b/, 'E'],
];

function window(text: string, index: number, before = 48, after = 20): string { return text.slice(Math.max(0, index - before), index + after).toLowerCase(); }
/** The sentence before a value, from its start ("A box is pulled across a rough floor with a force of"). */
function sentenceBefore(text: string, index: number): string {
  let start = 0;
  for (const m of text.slice(0, index).matchAll(/[.?!](?=\s)|\n/g)) start = m.index + 1;
  return text.slice(start, index).toLowerCase();
}

function classify(q: Quantity, text: string, flags: PhysicsProblem['flags']): string | null {
  const d = q.u.dim; const w = window(text, q.index); const pre = window(text, q.index, 48, 0);
  const near = window(text, q.index, 28, 0);
  const after = text.slice(q.index + q.raw.length, q.index + q.raw.length + 28).toLowerCase();
  if (sameDim(d, DIM.mass)) return flags.central && /planet|earth|sun|star|moon|jupiter|mars|central/.test(near) && !/satellite|probe|astronaut|object|ball|rocket/.test(near) ? 'M' : 'm';
  if (sameDim(d, DIM.time)) return /period|orbit|revolution|rotation|one (full )?(turn|circle|lap)/.test(w) ? 'T' : 't';
  if (sameDim(d, DIM.specificHeat)) return 'c_s';
  if (sameDim(d, DIM.specificLatent)) return 'L_h';
  if (sameDim(d, DIM.efield)) return 'E_f';
  if (sameDim(d, DIM.springConstant)) return 'k_s';
  if (sameDim(d, DIM.length)) {
    if (/focal length/.test(near)) return 'f_l';
    if (flags.optics && /object|from the lens|in front of/.test(near)) return 'd_o';
    if (flags.optics && /image/.test(near)) return 'd_i';
    if (/extension|extends|stretch|compress/.test(w)) return 'x';
    if (/radius|orbit|separat|apart|between|from the (centre|center|pivot|hinge|axis)|lever|spanner|wrench|circle of/.test(near) || /^\s*(apart|from each other|from the (centre|center|pivot|hinge|axis)|(long )?(spanner|wrench|lever|bar|rod|door))/.test(after) || (flags.circular && /radius|circle/.test(w))) return 'r';
    if (/wavelength/.test(w)) return 'lambda';
    // R9-P07: "climbs 3.0 m of stairs", "a lift rises 12 m": a vertical height gained.
    if (/height|high|tall|above|dropped from|falls? from|lifted|raised|cliff|building|\bclimb(?:s|ed|ing)?\b|\bstairs\b|\bvertically\b|\brises?\b|\blifts?\b|\braises?\b|\bhoists?\b/.test(w)) return 'h';
    if (/displacement/.test(w)) return 's';
    return 'd';
  }
  if (sameDim(d, DIM.velocity)) {
    if (/average speed/.test(pre)) return 'v_av';
    // "moves at 20 m/s for 15 s": a single speed held for a time, with no acceleration described.
    if (/^\s*(?:for|during)\b/.test(after) && !/accelerat|decelerat|speeds? up|slows?|brakes?|from rest|reaches|increases|decreases|falls?|dropped|thrown|launched/.test(text.toLowerCase())) return 'v_av';
    // An explicit label written just before the value ("from u = 3 m/s to v = 7 m/s") decides.
    const label = /(?<![A-Za-z0-9_])(u|v|v_?0|v_?i|v_?f)\s*=\s*$/.exec(text.slice(Math.max(0, q.index - 8), q.index));
    if (label !== null) return /^(u|v_?0|v_?i)$/.test(label[1]!) ? 'u' : 'v';
    if (/from\s*$/.test(pre)) return flags.collision ? null : 'u';
    if (/\bto\s*$/.test(pre)) return 'v';
    // Otherwise the NEAREST cue word decides: "starts from rest and reaches 5 m/s" is the final velocity.
    const lastAt = (re: RegExp) => { let at = -1; for (const m of pre.matchAll(re)) at = m.index; return at; };
    const ini = lastAt(/initial|starts?|starting|initially|at first|launched|thrown/g);
    const fin = lastAt(/final|reach(?:es|ed|ing)?|until|ends?|after/g);
    if (ini > fin) return flags.collision ? null : 'u';
    if (fin >= 0) return 'v';
    return flags.collision ? null : 'v';
  }
  if (sameDim(d, DIM.acceleration)) return /gravit|free[- ]?fall|field strength/.test(w) ? 'g' : /centripetal/.test(w) ? 'a_c' : 'a';
  if (sameDim(d, DIM.force)) {
    if (/weight/.test(pre)) return 'F_g';
    if (/friction/.test(near)) return 'F_f';
    if (/normal/.test(near)) return 'F_N';
    if (/centripetal|tension in the string|towards the centre/.test(near)) return 'F_c';
    // Closure: with friction, a force named with its verb anywhere in its sentence is the applied
    // force ("pulled across a rough floor with a horizontal force of 40 N"), never the net force.
    if (flags.friction && !/\b(?:net|resultant|unbalanced)\b/.test(near) && /push|pull|applied|drag|tow|haul/.test(sentenceBefore(text, q.index))) return 'F_a';
    return 'F';
  }
  if (sameDim(d, DIM.energy)) {
    if (/n\s*[·*.]?\s*m\b/i.test(q.unit) || /torque|moment/.test(w)) return 'tau';
    if (/useful|output/.test(near) || /^\s*(of )?(useful|output)/.test(after)) return 'E_out';
    if (/input|supplied to|total energy/.test(near) || /^\s*(of )?(input|total|electrical energy (input|supplied))/.test(after)) return 'E_in';
    if (/elastic|stored in the spring/.test(w)) return 'E_e';
    if (flags.thermal) return 'Q_h';
    return /kinetic/.test(w) ? 'E_k' : /potential energy|gpe/.test(w) ? 'E_p' : /work/.test(w) ? 'W' : 'E';
  }
  if (sameDim(d, DIM.power)) return 'P';
  if (sameDim(d, DIM.momentum)) return /impulse/.test(w) ? 'J' : 'p';
  if (sameDim(d, DIM.voltage)) return 'V';
  if (sameDim(d, DIM.current)) return 'I';
  if (sameDim(d, DIM.resistance)) return 'R';
  if (sameDim(d, DIM.charge)) return 'q';
  if (sameDim(d, DIM.frequency)) return /rad|rpm/.test(q.unit) || /angular/.test(w) ? 'omega' : 'f';
  if (sameDim(d, DIM.temperature)) return 'T_ch';
  return null;
}

function conversionText(q: Quantity, symbol: string): string | undefined {
  const target = siUnitOf(QUANTITIES[symbol]!);
  if (q.u.factor === 1) return undefined;
  const f = q.u.factor;
  const how = f < 1 && Math.abs(1 / f - Math.round(1 / f * 1000) / 1000) < 1e-9 ? `${q.value} ÷ ${Math.round(1 / f * 1000) / 1000}` : `${q.value} × ${Number(f.toPrecision(10))}`;
  return `${q.raw} = ${how} ${target} = ${Number(q.si.toPrecision(10))} ${target}`;
}

function readsAsQuantity(text: string): boolean {
  try { parseQuantity(text); return true; } catch { return false; }
}

export function extractProblem(lines: readonly string[]): PhysicsProblem {
  const text = lines.join('\n');
  if (text.length > LIMITS.maxInputChars) throw new UnsupportedError('unsupported', 'The question is longer than the supported limit.');
  const lower = text.toLowerCase();
  const flags = {
    // R9-P07: "falls 5.0 m from rest", "falls a distance of 20 m" also describe free fall.
    freeFall: /\b(dropped|falls? freely|free[- ]?fall|released from rest|falls from)\b/.test(lower) || /\bfall(?:s|ing)?\s+(?:a\s+(?:distance|height)\s+of\s+|through\s+)?-?\d+(?:\.\d+)?\s*(?:m|cm|km)\b/.test(lower),
    earth: /\b(dropped|falls?|falling|height|weight|gravit|lifted|raised|thrown|earth|cliff|building|climbs?|climbed|stairs|lifts?|raises?|hoists?)\b/.test(lower),
    onSurface: /\b(rests? on|resting on|sits? on|on a (table|floor|surface|desk)|on the (table|floor|ground|surface))\b/.test(lower),
    collision: /\b(collide|collides|collision|stick together|sticks|couple|couples)\b/.test(lower),
    thermal: /\b(heat(ed|ing)?|temperature|°c|specific heat|latent|melt(s|ing)?|boil(s|ing)?|freez\w*|thermal|warm(ed)?|cool(ed)?)\b|°c/.test(lower),
    optics: /\b(lens|focal|refract\w*|refractive|snell|incidence|mirror|image|magnification|critical angle|total internal)\b/.test(lower),
    circular: /\b(circle|circular|centripetal|orbit\w*|revolution|rotat\w*|angular|rpm|spins?|merry-go-round|bend|loop)\b/.test(lower),
    friction: /\b(friction\w*|coefficient)\b|μ/.test(lower),
    incline: /\b(incline[ds]?|slope|ramp|inclined plane)\b/.test(lower),
    electro: /\b(charges?|coulomb|electric field|field strength|electrostatic|point charge|n\/c|µc|μc|nc)\b/.test(lower) && !/\bcurrent\b|\bresist/.test(lower),
    pair: /\b(between (the )?(two|them|their)|two (masses|objects|bodies|spheres|charges|point charges|planets|stars)|each other|apart|separated by)\b/.test(lower),
    central: /\b(planet|earth's|moon|sun|star|satellite|orbit\w*|jupiter|mars)\b/.test(lower),
  };
  if (flags.friction || flags.circular || /\bnormal force\b|\bon (a|the) (floor|table|ground|road)\b/.test(lower)) (flags as { earth: boolean }).earth = flags.earth || /\b(floor|table|ground|road|surface|box|block|crate|car|friction)\b/.test(lower);
  const knowns = new Map<string, Known>();
  const notices: string[] = []; const ambiguities: string[] = [];
  const unitErrors: PhysicsProblem['unitErrors'] = [];
  const studentFormulas: StudentFormula[] = [];
  let target: string | null = null;
  const assigned: { symbol: string; rhs: string; index: number; digits?: string }[] = [];
  const spans: [number, number][] = [];

  for (const m of text.matchAll(ASSIGN)) {
    let symbol = contextSymbol(ALIASES[m[1]!]!, flags); let rhs = m[2]!.trim();
    while (rhs.endsWith(')') && (rhs.match(/\(/g) ?? []).length < (rhs.match(/\)/g) ?? []).length) rhs = rhs.slice(0, -1).trim();
    { // Unit decides between quantities written with the same letter (Q heat vs charge, E field vs energy, …).
      let qd: Quantity | null = null; try { qd = parseQuantity(rhs); } catch { qd = null; }
      if (qd !== null && !sameDim(qd.u.dim, QUANTITIES[symbol]!.dim)) { const alt = (SAME_LETTER[symbol] ?? []).find((a) => sameDim(QUANTITIES[a]!.dim, qd!.u.dim)); if (alt !== undefined) symbol = alt; }
    }
    spans.push([m.index, m.index + m[0].length]);
    if (/^\?+$/.test(rhs)) { target = symbol; continue; }
    if (/[A-Za-zλθ]/.test(rhs) && !readsAsQuantity(rhs)) { studentFormulas.push({ line: m[0], lhs: symbol, rhs }); continue; }
    assigned.push({ symbol, rhs, index: m.index });
  }
  // Values in sentences (outside explicit assignments).
  let rest = '';
  let last = 0;
  for (const [a, b] of spans) { rest += text.slice(last, a) + ' '.repeat(b - a); last = b; }
  rest += text.slice(last);
  const DEG = /(-?\d+(?:\.\d+)?)\s*(?:°(?!\s*[CF]\b)|degrees?\b(?!\s*(?:celsius|c\b|fahrenheit)))/g;
  for (const dm of rest.matchAll(DEG)) {
    const w = rest.slice(Math.max(0, dm.index - 40), dm.index).toLowerCase();
    const sym = /incidence|incident|strikes|hits the/.test(w) ? 'theta_1' : /refract/.test(w) ? 'theta_2' : /critical/.test(w) ? 'theta_c' : 'theta';
    assigned.push({ symbol: sym, rhs: `${dm[1]}`, index: dm.index });
  }
  // Dimensionless values stated in words.
  const WORD_VALUES: readonly (readonly [RegExp, string])[] = [
    [/coefficient of (?:kinetic |static |sliding )?friction(?: between [^,.;]{1,40}?)?\s*(?:is|of|=|:)?\s*(\d*\.?\d+)/g, 'mu'],
    [/efficiency\s*(?:is|of|=|:)?\s*(\d*\.?\d+)\s*%/g, 'eta%'],
    [/efficiency\s*(?:is|of|=|:)\s*(0?\.\d+)(?!\s*%)/g, 'eta'],
    [/magnification\s*(?:is|of|=|:)\s*(-?\d*\.?\d+)/g, 'M_l'],
  ];
  for (const [re, sym] of WORD_VALUES) for (const wm of rest.toLowerCase().matchAll(re)) assigned.push({ symbol: sym === 'eta%' ? 'eta' : sym, rhs: sym === 'eta%' ? String(Number(wm[1]) / 100) : wm[1]!, index: wm.index!, digits: wm[1]! });
  const ri = [...rest.matchAll(/(?:refractive index(?: of)?|\bn\s*=)\s*(?:[a-z ]{0,20}?(?:is|of|=|:)\s*)?(\d+(?:\.\d+)?)/gi)];
  if (ri.length === 1 && !/into|from|to/.test(lower)) assigned.push({ symbol: 'n', rhs: ri[0]![1]!, index: ri[0]!.index });
  else ri.slice(0, 2).forEach((m, i) => assigned.push({ symbol: i === 0 ? 'n_1' : 'n_2', rhs: m[1]!, index: m.index }));
  if (ri.length === 1 && /into|from|to/.test(lower) && /\bair\b/.test(lower)) {
    // "from air into glass (n = 1.5)": air is n = 1.00 (stated as an assumption).
    const airFirst = lower.indexOf('air') < lower.indexOf('refractive') || /from air|in air/.test(lower);
    const other = assigned.pop()!;
    assigned.push({ symbol: airFirst ? 'n_2' : 'n_1', rhs: other.rhs, index: other.index });
    notices.push('The refractive index of air is taken as 1.00.');
    knowns.set(airFirst ? 'n_1' : 'n_2', { symbol: airFirst ? 'n_1' : 'n_2', si: 1, sigFigs: 99, source: 'assumed', text: `${airFirst ? 'n₁' : 'n₂'} = 1.00 (air)` });
  }
  const restNoDeg = rest.replace(DEG, (s) => ' '.repeat(s.length));

  // Target from the question sentence when not given as "X = ?".
  if (target === null) {
    const sentences = lower.split(/(?<=[.?!])\s+|\n/).map((s) => s.trim()).filter((s) => s.length > 0);
    const q = [...sentences].reverse().find((s) => s.includes('?') || /^(find|calculate|determine|what|how|work out|show)/.test(s));
    if (q !== undefined) {
      const hit = TARGETS.map(([re, sym]) => ({ sym, i: re.exec(q)?.index ?? -1 })).filter((h) => h.i >= 0).sort((x, y) => x.i - y.i)[0];
      if (hit !== undefined) target = hit.sym;
      else if (flags.circular && /\btension\b/.test(q)) target = 'F_c';
      else {
        // "Find F.", "What is I?", "Calculate v in m/s": a bare symbol (case kept) names the unknown.
        const original = text.split(/(?<=[.?!])\s+|\n/).map((x) => x.trim()).filter((x) => x.length > 0)[sentences.lastIndexOf(q)];
        const bare = original === undefined ? null : BARE_TARGET.exec(original);
        if (bare !== null && Object.hasOwn(ALIASES, bare[1]!)) target = contextSymbol(ALIASES[bare[1]!]!, flags);
      }
    }
  }

  const add = (symbol: string, k: Known) => {
    const prev = knowns.get(symbol);
    if (prev !== undefined && Math.abs(prev.si - k.si) > 1e-9 * Math.max(1, Math.abs(prev.si))) {
      ambiguities.push(`Two different values were found for ${QUANTITIES[symbol]!.name} (${prev.text} and ${k.text}). Label each value with its symbol, for example "u = 5 m/s".`);
      return;
    }
    knowns.set(symbol, k);
  };

  // P2: the line holding the question sentence; "F = …" (or "E = …") on a later line, under a question
  // for a named force (centripetal, friction, normal, applied) or energy (kinetic, potential, elastic,
  // work), is the student's answer for it. Before, it was taken as a given net force or energy and the
  // student's value was never checked.
  const askSentence = [...lower.split(/(?<=[.?!])\s+|\n/).map((x) => x.trim()).filter((x) => x.length > 0)].reverse().find((x) => x.includes('?') || /^(find|calculate|determine|what|how|work out|show)/.test(x));
  const askLine = askSentence === undefined ? -1 : lines.findIndex((l) => l.toLowerCase().includes(askSentence));
  const askEnd = askLine < 0 ? Infinity : lines.slice(0, askLine + 1).reduce((n, l) => n + l.length + 1, 0) - 1;
  // P2: likewise "v = …" under a question for the average speed and "a = …" under one for the centripetal acceleration.
  const GENERIC: Readonly<Record<string, RegExp>> = { F: /^F_[cfNa]$/, E: /^(?:E_k|E_p|E_e|W)$/, v: /^v_av$/, a: /^a_c$/ };
  const namedAnswer = (symbol: string, index: number) => target !== null && GENERIC[symbol]?.test(target) === true && index > askEnd;

  let studentAnswer: PhysicsProblem['studentAnswer'] = null;
  for (const a of assigned) {
    const info = QUANTITIES[a.symbol]!;
    let qty: Quantity | null = null;
    let plain: number | null = null;
    let plainDigits = '';
    try { qty = parseQuantity(a.rhs); } catch { const n = /^\s*(-?\d+(?:\.\d+)?(?:[eE]-?\d+)?)\s*$/.exec(a.rhs); if (n !== null) { plain = Number(n[1]); plainDigits = n[1]!.replace(/[eE].*$/, ''); } }
    // P2: the student's angle written in degrees ("θ_c = 41.8°") is read in degrees, as angles are
    // throughout; before, it could not be read and a wrong angle was shown with a tick.
    if (qty === null && plain === null && a.symbol === target && /^theta/.test(a.symbol)) {
      const d = /^\s*(-?\d+(?:\.\d+)?)\s*(?:°|degrees?|deg)\s*$/i.exec(a.rhs);
      if (d !== null) { plain = Number(d[1]); plainDigits = d[1]!; }
    }
    if (a.symbol === target || namedAnswer(a.symbol, a.index)) { studentAnswer = { symbol: target!, text: a.rhs, quantity: qty, unitless: plain }; continue; }
    if (qty === null && plain === null) { ambiguities.push(`The value "${a.rhs.slice(0, 30)}" for ${info.display} could not be read as a number with a unit.`); continue; }
    if (qty !== null) {
      if (!sameDim(qty.u.dim, info.dim)) { unitErrors.push({ symbol: a.symbol, text: `${info.display} = ${a.rhs}`, expected: siUnitOf(info), got: qty.unit }); continue; }
      add(a.symbol, { symbol: a.symbol, si: qty.si, sigFigs: qty.sigFigs, ...(qty.precision === 'unspecified' ? { unspecified: true } : {}), source: 'given', text: `${info.display} = ${qty.raw}`, ...(conversionText(qty, a.symbol) === undefined ? {} : { conversion: conversionText(qty, a.symbol)! }) });
    } else if (plain !== null) {
      if (!sameDim(info.dim, DIM.none)) notices.push(`No unit was written for ${info.display} = ${plain}; it was taken to be in SI units (${siUnitOf(info)}). Always write units.`);
      add(a.symbol, { symbol: a.symbol, si: plain, sigFigs: a.symbol === 'eta' && a.digits !== undefined ? countSigFigs(a.digits) : countSigFigs(plainDigits), source: 'given', text: `${info.display} = ${plainDigits || plain}${sameDim(info.dim, DIM.none) ? (a.symbol === 'theta' ? '°' : '') : ` ${siUnitOf(info)}`}` });
    }
  }

  const sentenceQs = findQuantities(restNoDeg);
  let givenTarget: Quantity | null = null;
  const askMatches = [...restNoDeg.matchAll(/\b(?:what|which|find|calculate|determine|work out|how (?:much|far|long|fast|many|high))\b[^?.\n]*\?|\b(?:find|calculate|determine|work out)\b[^.\n]*/gi)];
  const askAt = askMatches.length > 0 ? askMatches[askMatches.length - 1]!.index : -1;
  const collisionMasses: Quantity[] = []; const collisionVels: Quantity[] = [];
  const pairMasses: Quantity[] = []; const pairCharges: Quantity[] = []; const temps: Quantity[] = [];
  const isPair = flags.pair && !flags.collision;
  for (const q of sentenceQs) {
    // S6-F08: a bare "C" can be coulombs or a sloppy "°C". Near temperature words it is not taken
    // as a charge; the student is asked to write °C or coulombs instead of the engine guessing.
    if (q.unit === 'C' && sameDim(q.u.dim, DIM.charge) && /\b(kept|held|maintained|temperature|degrees?|warm|hot|cold|heated|cooled|room|celsius)\b|\bat\s*$/.test(window(restNoDeg, q.index, 30, 0)) && !/\b(charge|coulombs?)\b/.test(window(restNoDeg, q.index, 30, 0))) {
      ambiguities.push(`"${q.raw}" could mean ${q.value} coulombs or ${q.value} °C. Write "${q.value} °C" for a temperature or "Q = ${q.raw}" for a charge.`); continue;
    }
    if (isPair && sameDim(q.u.dim, DIM.mass) && /gravit|attract/.test(lower) && !(flags.central && /planet|earth|sun|star|moon/.test(window(restNoDeg, q.index, 28, 0)))) { pairMasses.push(q); continue; }
    if (sameDim(q.u.dim, DIM.charge) && (isPair || sentenceQs.filter((x) => sameDim(x.u.dim, DIM.charge)).length === 2) && /coulomb|electrostatic|force|attract|repel/.test(lower)) { pairCharges.push(q); continue; }
    if (sameDim(q.u.dim, DIM.temperature)) { temps.push(q); continue; }
    if (flags.collision && sameDim(q.u.dim, DIM.mass)) { collisionMasses.push(q); continue; }
    if (flags.collision && sameDim(q.u.dim, DIM.velocity) && !/final|after|together/.test(window(restNoDeg, q.index, 30, 0))) { collisionVels.push(q); continue; }
    if (target !== null && /\b(i got|my answer(?: is)?|answer\s*[:=]?)\s*$/.test(window(restNoDeg, q.index, 20, 0))) {
      // The student's own answer, whatever its unit (a wrong unit is reported by the check).
      studentAnswer = { symbol: target, text: q.raw, quantity: q, unitless: null }; continue;
    }
    const symbol = classify(q, restNoDeg, flags);
    if (symbol === null) { ambiguities.push(`It is unclear which quantity ${q.raw} is. Label it with a symbol (for example "u = ${q.raw}").`); continue; }
    if (namedAnswer(symbol, q.index)) { studentAnswer = { symbol: target!, text: q.raw, quantity: q, unitless: null }; continue; }
    if (symbol === target && !(symbol === 'omega' && /rpm/i.test(q.unit))) {
      // R9-P09: a value stated in the narrative BEFORE the question is asked is part of the given data
      // (redundant or contradictory), not the student's answer.
      if (askAt >= 0 && q.index < askAt && givenTarget === null) { givenTarget = q; continue; }
      studentAnswer = { symbol, text: q.raw, quantity: q, unitless: null }; continue;
    }
    if (sameDim(q.u.dim, DIM.velocity) && knowns.has(symbol) && symbol === 'v' && !knowns.has('u')) {
      // "from 5 m/s to 20 m/s": the earlier value is the initial velocity.
      const prev = knowns.get('v')!; knowns.delete('v');
      add('u', { ...prev, symbol: 'u', text: prev.text.replace(/^v /, 'u ') });
    }
    add(symbol, { symbol, si: q.si, sigFigs: q.sigFigs, ...(q.precision === 'unspecified' ? { unspecified: true } : {}), source: 'given', text: `${QUANTITIES[symbol]!.display} = ${q.raw}`, ...(conversionText(q, symbol) === undefined ? {} : { conversion: conversionText(q, symbol)! }) });
  }
  if (pairMasses.length === 2) pairMasses.forEach((q, i) => add(`m_${i + 1}`, { symbol: `m_${i + 1}`, si: q.si, sigFigs: q.sigFigs, source: 'given', text: `m${i === 0 ? '₁' : '₂'} = ${q.raw}` }));
  else if (pairMasses.length === 1) add('m', { symbol: 'm', si: pairMasses[0]!.si, sigFigs: pairMasses[0]!.sigFigs, source: 'given', text: `m = ${pairMasses[0]!.raw}` });
  else if (pairMasses.length > 2) ambiguities.push('More than two masses were found; label them m1 and m2.');
  if (pairCharges.length === 2) pairCharges.forEach((q, i) => add(`q_${i + 1}`, { symbol: `q_${i + 1}`, si: q.si, sigFigs: q.sigFigs, source: 'given', text: `q${i === 0 ? '₁' : '₂'} = ${q.raw}` }));
  else if (pairCharges.length === 1) add('q', { symbol: 'q', si: pairCharges[0]!.si, sigFigs: pairCharges[0]!.sigFigs, source: 'given', text: `q = ${pairCharges[0]!.raw}` });
  else if (pairCharges.length > 2) ambiguities.push('More than two charges were found; label them q1 and q2.');
  if (temps.length === 2) {
    const [t1, t2] = temps as [Quantity, Quantity];
    add('T_ch', { symbol: 'T_ch', si: t2.si - t1.si, sigFigs: Math.min(t1.sigFigs, t2.sigFigs), source: 'given', text: `ΔT = ${t2.raw} − ${t1.raw} = ${Number((t2.si - t1.si).toPrecision(10))} K` });
    notices.push(`The temperature change is ${t2.raw} − ${t1.raw}; a change of 1 °C is the same as a change of 1 K.`);
  } else if (temps.length === 1) {
    const t1 = temps[0]!;
    if (/\b(by|rise|rises|increase|increases|change|raised|drop|drops|falls|decrease)\b|Δ/.test(window(restNoDeg, t1.index, 30, 0)) || /\bk\b/i.test(t1.unit) && target !== 'T_ch') add('T_ch', { symbol: 'T_ch', si: t1.si, sigFigs: t1.sigFigs, source: 'given', text: `ΔT = ${t1.raw}` });
    else if (target !== 'T_ch') ambiguities.push(`${t1.raw} is a temperature, not a temperature change. Give the starting and final temperatures (or the change ΔT).`);
    else studentAnswer = studentAnswer ?? { symbol: 'T_ch', text: t1.raw, quantity: t1, unitless: null };
  } else if (temps.length > 2) ambiguities.push('More than two temperatures were found; give the starting and final temperatures only.');
  if (flags.collision) {
    if (collisionMasses.length === 2 && collisionVels.length >= 1) {
      collisionMasses.forEach((q, i) => add(`m_${i + 1}`, { symbol: `m_${i + 1}`, si: q.si, sigFigs: q.sigFigs, source: 'given', text: `m${i === 0 ? '₁' : '₂'} = ${q.raw}` }));
      collisionVels.slice(0, 2).forEach((q, i) => add(`u_${i + 1}`, { symbol: `u_${i + 1}`, si: q.si, sigFigs: q.sigFigs, source: 'given', text: `u${i === 0 ? '₁' : '₂'} = ${q.raw}` }));
      if (collisionVels.length === 1 && /\b(at rest|stationary)\b/.test(lower)) add('u_2', { symbol: 'u_2', si: 0, sigFigs: 99, source: 'stated', text: 'u₂ = 0 m/s (the second object is at rest)' });
      if (/towards each other|opposite direction/.test(lower) && collisionVels.every((q) => q.value > 0)) ambiguities.push('The objects move in opposite directions: write one velocity as negative (choose a positive direction) so momentum signs are clear.');
    } else if (collisionMasses.length > 0) ambiguities.push('For a collision, give both masses and velocities (for example m1 = 2 kg, u1 = 3 m/s, m2 = 1 kg, u2 = 0 m/s).');
  }
  // Words that state values.
  if (/\b(from rest|starts? (?:from|at) rest|initially at rest|released from rest|is dropped|dropped)\b/.test(lower) && !knowns.has('u') && target !== 'u' && !flags.collision) {
    knowns.set('u', { symbol: 'u', si: 0, sigFigs: 99, source: 'stated', text: 'u = 0 m/s (starts from rest)' });
  }
  if (knowns.get('v_av')?.source === 'given' && !/average speed/.test(lower)) notices.push('Assumption: constant speed for the whole time stated (no acceleration is described), so distance = speed × time.');
  const stops = /\b(comes? to (?:a )?(?:rest|stop)|stops|brought to rest|to a stop)\b/.test(lower);
  if (stops && knowns.has('v') && !knowns.has('u') && target !== 'u' && knowns.get('v')!.source === 'given') {
    // "travelling at 20 m/s ... comes to rest": the written speed is the initial velocity.
    const prev = knowns.get('v')!; knowns.delete('v');
    knowns.set('u', { ...prev, symbol: 'u', text: prev.text.replace(/^v /, 'u ') });
  }
  if (stops && !knowns.has('v') && target !== 'v') {
    knowns.set('v', { symbol: 'v', si: 0, sigFigs: 99, source: 'stated', text: 'v = 0 m/s (comes to rest)' });
  }
  if (/\bdecelerat/.test(lower) && knowns.get('a')?.si !== undefined && knowns.get('a')!.si > 0) {
    const a = knowns.get('a')!;
    knowns.set('a', { ...a, si: -a.si, text: `${a.text} (deceleration, so a = −${Math.abs(a.si)} m/s² with the direction of motion positive)` });
  }
  // R9-P01 (structural guard): momentum and kinetic energy belong to ONE state of motion. With an
  // initial and a final velocity, the state asked for decides which velocity is used. When the
  // question does not name it, it is a clarification: the final value is never used by default.
  // One velocity given with the other a stated rest ("from rest", "comes to rest") is the moving state.
  if ((target === 'p' || target === 'E_k') && knowns.has('u') && knowns.has('v') && !flags.collision) {
    const ask = (askAt >= 0 ? restNoDeg.slice(askAt) : restNoDeg).toLowerCase();
    const wantsFinal = /\b(final|finally|at the end|in the end|new|reach(?:es|ed)?|just before (?:it )?(?:hits?|lands?|strikes?|reach\w*)|on impact|at impact)\b/.test(ask);
    const wantsInitial = /\b(initial|initially|original|originally|at the start|at first|starting|at the beginning)\b/.test(ask);
    const u = knowns.get('u')!; const v = knowns.get('v')!;
    const name = target === 'p' ? 'momentum' : 'kinetic energy';
    let use: 'u' | 'v' | null = null;
    if (wantsFinal !== wantsInitial) use = wantsInitial ? 'u' : 'v';
    else if (!wantsFinal && u.source === 'stated' && u.si === 0 && v.source === 'given') use = 'v';
    else if (!wantsFinal && v.source === 'stated' && v.si === 0 && u.source === 'given') use = 'u';
    if (use === null) {
      ambiguities.push(`Two velocities are given (${u.text} and ${v.text}). Say which ${name} is wanted: the initial ${name}, the final ${name} or the change in ${name}.`);
    } else if (use === 'u') {
      knowns.delete('u');
      knowns.set('v', { ...u, symbol: 'v', text: `${u.text.replace(/^u /, 'v ')} (the initial velocity: the ${wantsInitial ? 'initial' : 'moving'} state is asked for)` });
    } else if (wantsFinal) {
      knowns.delete('u');
    }
  }
  return { knowns, target, studentAnswer, givenTarget, studentFormulas, notices, ambiguities, unitErrors, flags };
}
