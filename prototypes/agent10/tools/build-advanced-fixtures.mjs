// Agent 10 design tooling (UX10.2 sections D, E, F). Not production code; not part of `npm test`.
// Writes synthetic advanced maths / physics / biology response fixtures to
// tests/fixtures/agent10/renderer-advanced/*.json (same format as build-renderer-fixtures.mjs).
// Values are synthetic worked examples written for design review. They are NOT engine output and
// carry no claim of Agent 3 support; `capability` records what Agent 3 reported at d4ac3ea.
//
//   node prototypes/agent10/tools/build-advanced-fixtures.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const OUT = fileURLToPath(new URL('../../../tests/fixtures/agent10/renderer-advanced/', import.meta.url));
const L = String.raw;
const h = (text) => ({ type: 'heading', text });
const p = (text) => ({ type: 'paragraph', text });
const m = (latex) => ({ type: 'latex', latex });
const n = (text) => ({ type: 'notice', text });
const fig = (spec) => ({ type: 'figure', spec });
const LBL = {
  ver: ['engine', 'Verified by the calculation engine'],
  approx: ['engine', 'Verified by the calculation engine · includes rounded or approximate values'],
  unver: ['engine', "Calculated by the engine's rules; not verified"],
  failed: ['engine', "The engine's check did NOT pass: this result is not confirmed"],
  none: ['engine', 'Calculation engine: no result (nothing was invented)'],
  undef: ['engine', 'Calculation engine: undefined (no value exists)'],
  curated: ['general-knowledge', 'Curated reference (not AI-generated, not your course material, not verified)'],
  ai: ['general-knowledge', 'General knowledge (AI-generated, not verified)'],
};
const s = (k) => ({ type: 'source', source: LBL[k][0], label: LBL[k][1] });
const q = (...lines) => ({ type: 'transcript', lines: lines.map((t) => ({ kind: /[=^]/.test(t) ? 'math' : 'text', text: t, uncertain: false })) });
const INTERIM = n('Interim response document. Your original page is unchanged; native inline answers are a planned future feature.');
const range = (a, b, k) => Array.from({ length: k + 1 }, (_, i) => a + ((b - a) * i) / k);
const r4 = (v) => Math.round(v * 1e4) / 1e4;

const out = [];
function add(id, area, title, capability, blocks, opts = {}) {
  out.push({
    $comment: 'Agent 10 synthetic advanced response fixture (UX10.2 D/E/F). Synthetic worked example for design review; not engine output.',
    synthetic: true, id, area, capability,
    expect: { pages: opts.pages ?? 1, ...(opts.expect ?? {}) },
    response: { v: 1, requestKey: `agent10-adv-${id}`, title, style: 'detailed', blocks: [INTERIM, ...blocks], warnings: [],
      provenance: { recognizer: 'synthetic-fixture', recognition: 'mock', llm: null, verified: opts.verified ?? true } },
    design: { kicker: opts.kicker, docTitle: opts.docTitle, answerBoxes: opts.answers ?? [], proposals: opts.proposals ?? ['P-KICKER', 'P-ANSWER-BOX'], notes: opts.notes ?? [] },
    ...(opts.protected ? { protected: opts.protected } : {}),
  });
}

// ───────────── D. Mathematics ─────────────
add('m01-solution-set', 'math', 'AI · Math · Solution · p3 · 2026-12-15 1500', 'supported (polynomial ≤ degree 8, rational roots)', [
  h('Your question (as read)'), q('x^3 - 6x^2 + 11x - 6 = 0'),
  h('Solution'), s('ver'),
  m(L`\begin{aligned} x^3 - 6x^2 + 11x - 6 &= 0 \\ (x - 1)(x^2 - 5x + 6) &= 0 \\ (x - 1)(x - 2)(x - 3) &= 0 \end{aligned}`),
  p('x = 1 is a root because 1 − 6 + 11 − 6 = 0, so (x − 1) is a factor. The quadratic that remains factors as (x − 2)(x − 3).'),
  h('Answer: all solutions'), s('ver'), m(L`x \in \{1,\ 2,\ 3\}`),
  h('Verification'), s('ver'), p('Check passed for each root: x = 1 gives 0; x = 2 gives 8 − 24 + 22 − 6 = 0; x = 3 gives 27 − 54 + 33 − 6 = 0. A cubic has at most three roots, so none is missing.'),
], { kicker: 'SMART MATH · SOLUTION', docTitle: 'Solving a cubic equation', answers: ['x = 1, x = 2 or x = 3 (three solutions)'] });

add('m02-extraneous', 'math', 'AI · Math · Solution · p3 · 2026-12-15 1505', 'supported (extraneous roots rejected and listed)', [
  h('Your question (as read)'), q('sqrt(x + 2) = x'),
  h('Solution'), s('ver'),
  m(L`\begin{aligned} \sqrt{x + 2} &= x \\ x + 2 &= x^2 \\ x^2 - x - 2 &= 0 \\ (x - 2)(x + 1) &= 0 \end{aligned}`),
  h('Check each candidate'), s('ver'),
  p('x = 2: √4 = 2. Check passed, so x = 2 is a solution.'),
  p('x = −1: √1 = 1, but the right side is −1. Check failed, so x = −1 is rejected. Squaring both sides can add solutions that do not fit the original equation.'),
  h('Answer'), s('ver'), m(L`x = 2 \quad (\text{only solution; } x = -1 \text{ rejected})`),
], { kicker: 'SMART MATH · SOLUTION', docTitle: 'An equation with a square root', answers: ['x = 2'], notes: ['Rejected candidates are shown with the word "rejected" and the reason, never silently dropped.'] });

add('m03-missing-solution', 'math', 'AI · Math · Check · p4 · 2026-12-15 1510', 'supported (lost roots detected)', [
  h('Your work (as read)'), q('x^2 = 3x', 'x = 3'),
  h('Check of your work'), s('ver'),
  p('Line 1: x² = 3x. Your starting equation.'),
  p('Line 2: x = 3. Check failed: a solution is missing. You divided both sides by x, but x could be 0.'),
  h('What to look at'), s('ver'),
  p('Instead of dividing by x, move everything to one side and factor. How many values make the product zero?'),
  n('Hints first: the full correction is held back. Write "show the correction" above a new ANSWER to see it.'),
], { kicker: 'SMART MATH · CHECK MY WORK', docTitle: 'Checking a solution', answers: [], verified: true, protected: { mode: 'check-my-work', values: ['x = 0', 'x(x - 3)', 'x(x − 3)', '0 or 3'] } });

add('m04-incorrect-step', 'math', 'AI · Math · Check · p4 · 2026-12-15 1512', 'supported (line-by-line check)', [
  h('Your work (as read)'), q('2(x + 3) = 14', '2x + 3 = 14', '2x = 11', 'x = 5.5'),
  h('Check of your work'), s('ver'),
  p('Line 1: check passed (your starting equation).'),
  p('Line 2: check failed. When you expanded 2(x + 3), only the x was multiplied by 2.'),
  p('Lines 3–4: not checked after the first error.'),
  h('What to look at'), s('ver'), p('Multiply both terms inside the bracket by 2, then solve again.'),
], { kicker: 'SMART MATH · CHECK MY WORK', docTitle: 'Checking a linear equation', protected: { mode: 'check-my-work', values: ['2x + 6 = 14', 'x = 4'] } });

add('m05-functions-trig', 'math', 'AI · Math · Explanation · p5 · 2026-12-15 1520', 'supported (special angles; degrees/radians notice)', [
  h('Your question (as read)'), q('sin 30 = ? and sketch y = 2 sin x for 0 to 360'),
  h('Exact value'), s('ver'), m(L`\sin 30^\circ = \frac{1}{2}`),
  n('Assumed degrees, because the question uses 360. If you meant radians, write "in radians" above a new ANSWER.'),
  h('Graph'), s('approx'),
  fig({ kind: 'graph', title: 'Figure 1 · y = 2 sin x, x in degrees', x: { label: 'x', unit: '°', min: 0, max: 360 }, y: { label: 'y', min: -2.5, max: 2.5 },
    series: [{ label: 'y = 2 sin x', points: range(0, 360, 36).map((x) => [x, r4(2 * Math.sin((x * Math.PI) / 180))]) }, { label: 'y = sin x', points: range(0, 360, 36).map((x) => [x, r4(Math.sin((x * Math.PI) / 180))]) }],
    marks: [{ x: 90, y: 2, label: 'maximum (90°, 2)' }, { x: 270, y: -2, label: 'minimum (270°, −2)' }] }),
  p('Amplitude 2 (twice that of sin x); period 360°.'),
], { kicker: 'SMART MATH · EXPLANATION', docTitle: 'A sine value and graph', answers: ['sin 30° = 1/2'], notes: ['Agent 9 R9-M07: sin 30 evaluated in radians was shown as verified. The unit assumption must always be stated next to the result.'] });

add('m06-calculus', 'math', 'AI · Math · Solution · p6 · 2026-12-15 1530', 'supported (limits of rational functions, derivatives, basic integrals)', [
  h('Your question (as read)'), q('(a) lim x->1 (x^2 - 1)/(x - 1)', '(b) stationary points of y = x^3 - 3x', '(c) integral from 0 to 2 of 3x^2'),
  h('Part (a): limit'), s('ver'),
  m(L`\lim_{x \to 1} \frac{x^2 - 1}{x - 1} = \lim_{x \to 1} \frac{(x - 1)(x + 1)}{x - 1} = \lim_{x \to 1} (x + 1) = 2`),
  p('Direct substitution gives 0/0, which is undefined, so factor and cancel first (allowed because x ≠ 1 while approaching).'),
  h('Part (b): derivative and stationary points'), s('ver'),
  m(L`\frac{dy}{dx} = 3x^2 - 3 = 0 \;\Rightarrow\; x = \pm 1`),
  p('At x = −1, y = 2 (maximum). At x = 1, y = −2 (minimum).'),
  h('Part (c): definite integral'), s('ver'),
  m(L`\int_0^2 3x^2 \, dx = \Big[ x^3 \Big]_0^2 = 8 - 0 = 8`),
  h('Graph for part (b)'), s('ver'),
  fig({ kind: 'graph', title: 'Figure 1 · y = x³ − 3x', x: { label: 'x', min: -2.5, max: 2.5 }, y: { label: 'y', min: -8, max: 8 },
    series: [{ label: 'y = x³ − 3x', points: range(-2.4, 2.4, 48).map((x) => [r4(x), r4(x ** 3 - 3 * x)]) }],
    marks: [{ x: -1, y: 2, label: 'max (−1, 2)' }, { x: 1, y: -2, label: 'min (1, −2)' }] }),
], { kicker: 'SMART MATH · SOLUTION', docTitle: 'A limit, a derivative and an integral', pages: 2, answers: ['(a) 2', '(b) max (−1, 2), min (1, −2)', '(c) 8'], expect: { designTarget: 2, finding: 'F-R2 orphaned heading before the graph', pagination: 'each part heading stays with its first maths line' } });

add('m07-matrices-vectors', 'math', 'AI · Math · Solution · p7 · 2026-12-15 1540', 'supported (matrices ≤ 4×4, 2D/3D vectors)', [
  h('Your question (as read)'), q('inverse of A = [[2,1],[5,3]]; angle between a = (3,4) and b = (4,0)'),
  h('Inverse matrix'), s('ver'),
  m(L`A = \begin{pmatrix} 2 & 1 \\ 5 & 3 \end{pmatrix}, \quad \det A = 6 - 5 = 1, \quad A^{-1} = \begin{pmatrix} 3 & -1 \\ -5 & 2 \end{pmatrix}`),
  p('Check passed: A × A⁻¹ = I, the identity matrix.'),
  h('Angle between vectors'), s('approx'),
  m(L`\cos\theta = \frac{\vec a \cdot \vec b}{|\vec a|\,|\vec b|} = \frac{12}{5 \times 4} = 0.6, \quad \theta \approx 53.1^\circ`),
  fig({ kind: 'vectors', title: 'Figure 1 · Vectors a and b (equal scale)', vectors: [{ label: 'a', x: 3, y: 4 }, { label: 'b', x: 4, y: 0 }] }),
], { kicker: 'SMART MATH · SOLUTION', docTitle: 'An inverse matrix and an angle between vectors', pages: 2, answers: ['A⁻¹ = (3 −1; −5 2)', 'θ ≈ 53.1°'] });

add('m08-scientific-notation', 'math', 'AI · Math · Answer · p7 · 2026-12-15 1545', 'GAP: no dedicated engine capability (Agent 3 d4ac3ea); Agent 6 F16 (1e3 misread) open. Shown as unverified AI text.', [
  h('Your question (as read)'), q('(3.0 x 10^8)(2.0 x 10^-3)'),
  h('Working'), s('ai'),
  m(L`(3.0 \times 10^{8})(2.0 \times 10^{-3}) = (3.0 \times 2.0) \times 10^{8 + (-3)} = 6.0 \times 10^{5}`),
  n('Generated by the local AI and not checked by the calculator. Check important results.'),
], { kicker: 'SMART MATH · ANSWER', docTitle: 'Multiplying in scientific notation', verified: false, answers: ['6.0 × 10⁵ (not checked)'], notes: ['An answer box for unverified content carries the words "not checked" inside the box.'] });

add('m09-undefined', 'math', 'AI · Math · Answer · p8 · 2026-12-15 1550', 'supported (undefined status)', [
  h('Your question (as read)'), q('f(x) = 1/(x - 2). f(2) = ?'),
  h('Result'), s('undef'),
  p('f(2) is undefined: substituting x = 2 gives division by zero. No value exists, so none is shown.'),
  h('What this means'), s('ver'),
  m(L`f(x) = \frac{1}{x - 2} \quad \text{is defined for all } x \ne 2`),
  p('The graph has a vertical asymptote at x = 2.'),
], { kicker: 'SMART MATH · ANSWER', docTitle: 'Evaluating a function where it is undefined', answers: ['Undefined: no value exists (no number in the box)'] });

add('m10-unsupported', 'math', 'AI · Math · Not supported · p8 · 2026-12-15 1555', 'refused by engine (partial derivatives)', [
  h('Your question (as read)'), q('partial derivative of x^2 y with respect to y'),
  h('Not supported yet'), s('none'),
  p('Partial derivatives can\'t be calculated yet. Nothing was calculated or invented.'),
  p('What I can do: derivatives of one-variable functions (power, product, quotient and chain rules), limits of rational functions and basic integrals.'),
], { kicker: 'SMART MATH · NOT SUPPORTED YET', docTitle: 'A partial derivative', verified: false, answers: [] });

const longSteps = [
  L`ax^2 + bx + c &= 0`, L`x^2 + \frac{b}{a}x &= -\frac{c}{a}`, L`x^2 + \frac{b}{a}x + \frac{b^2}{4a^2} &= \frac{b^2}{4a^2} - \frac{c}{a}`,
  L`\left(x + \frac{b}{2a}\right)^2 &= \frac{b^2 - 4ac}{4a^2}`, L`x + \frac{b}{2a} &= \pm\frac{\sqrt{b^2 - 4ac}}{2a}`, L`x &= \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}`,
];
add('m11-long-derivation', 'math', 'AI · Math · Explanation · p9 · 2026-12-15 1600', 'design specimen for long multi-page explanations', [
  h('Your question (as read)'), q('Explain fully where the quadratic formula comes from, with examples'),
  h('1 The idea: completing the square'), s('ai'),
  p('Any quadratic can be rewritten as a perfect square plus a constant. Once it is a square, taking the square root solves it.'),
  h('2 The derivation, step by step'), s('ver'),
  m(`\\begin{aligned} ${longSteps.join(' \\\\ ')} \\end{aligned}`),
  p('Each line does one thing: divide by a; add the square of half the x-coefficient to both sides; write the left side as a square; take square roots; subtract b/(2a).'),
  h('3 The discriminant'), s('ver'),
  m(L`\Delta = b^2 - 4ac`),
  p('If Δ > 0 there are two real solutions; if Δ = 0 there is one (repeated); if Δ < 0 there are no real solutions.'),
  ...['2x^2 + 3x - 2 = 0', 'x^2 - 6x + 9 = 0', 'x^2 + x + 1 = 0'].flatMap((eq, i) => [
    h(`${4 + i} Example ${i + 1}: ${eq.replace('^2', '²').replace(/ - /g, ' − ')}`), s('ver'),
    m([L`x = \frac{-3 \pm \sqrt{9 + 16}}{4} = \frac{-3 \pm 5}{4} \Rightarrow x = \frac{1}{2} \text{ or } x = -2`, L`\Delta = 36 - 36 = 0 \Rightarrow x = 3 \text{ (repeated)}`, L`\Delta = 1 - 4 = -3 < 0 \Rightarrow \text{no real solutions}`][i]),
    p(['Two real solutions.', 'One repeated solution: the graph touches the x-axis at x = 3.', 'No real solutions: the graph never meets the x-axis. (Complex solutions are not covered here.)'][i]),
  ]),
  h('7 Summary'), s('ai'), p('Completing the square turns every quadratic into a square, and the quadratic formula is that process done once in general. The discriminant tells you how many real solutions to expect before you calculate.'),
], { kicker: 'SMART MATH · FULL EXPLANATION', docTitle: 'Where the quadratic formula comes from', pages: 2, verified: false,
  expect: { pagination: 'section numbers continue across pages; running header repeats the kicker; aligned block kept whole', overflow: 'over 4 pages → split by request ("ask about one part at a time")' } });

// ───────────── E. Physics ─────────────
add('p01-incline', 'physics', 'AI · Physics · Diagram · p10 · 2026-12-15 1610', 'supported (incline with friction); slope surface drawing is a renderer gap', [
  h('Your question (as read)'), q('5.0 kg block at rest on a 30 degree slope. Draw the forces.'),
  h('Free-body diagram'), s('approx'),
  fig({ kind: 'free-body', title: 'Figure 1 · Forces on a block on a 30° slope', object: '5.0 kg block', forces: [
    { label: '$W$', direction: 270, magnitude: 49.1, unit: 'N' }, { label: '$F_N$', direction: 120, magnitude: 42.5, unit: 'N' }, { label: '$f$', direction: 30, magnitude: 24.5, unit: 'N' }] }),
  p('Directions: weight straight down; normal force perpendicular to the slope (120°); friction up the slope (30°). Friction balances the weight component along the slope, 49.1 N × sin 30° = 24.5 N.'),
  n('Assumptions: g = 9.81 m/s²; the block is at rest.'),
], { kicker: 'SMART PHYSICS · DIAGRAM', docTitle: 'Forces on a block on a slope', notes: ['Renderer draws forces at true angles but not the slope line or angle arc: geometry spec SMART-PHYSICS-ADVANCED-DESIGN §2.2 and SVG prototype prototypes/agent10/advanced-subjects/E01-incline.svg'] });

add('p02-pulley-unsupported', 'physics', 'AI · Physics · Not supported · p10 · 2026-12-15 1615', 'refused by engine (pulleys and connected bodies)', [
  h('Your question (as read)'), q('Two masses 3 kg and 2 kg over a pulley. Find the acceleration.'),
  h('Not supported yet'), s('none'),
  p('Pulley systems with connected masses can\'t be solved yet. Nothing was calculated or invented.'),
  p('What I can do: one object with forces along a line or on a slope, projectiles, circuits, momentum and energy.'),
], { kicker: 'SMART PHYSICS · NOT SUPPORTED YET', docTitle: 'A pulley system', verified: false, notes: ['Pulley geometry is specified for the future (SMART-PHYSICS-ADVANCED-DESIGN §2.3, SVG E02).'] });

const u = 20, ang = Math.PI / 6, g = 9.81, T = (2 * u * Math.sin(ang)) / g;
add('p03-projectile', 'physics', 'AI · Physics · Solution · p11 · 2026-12-15 1620', 'supported (projectile, landing at launch height)', [
  h('Your question (as read)'), q('Ball launched at 20 m/s, 30 degrees above horizontal. Range and maximum height?'),
  h('Results'), s('approx'),
  m(L`t = \frac{2u\sin\theta}{g} \approx 2.04\,\mathrm{s}, \quad R = u\cos\theta \cdot t \approx 35.3\,\mathrm{m}, \quad H = \frac{u^2\sin^2\theta}{2g} \approx 5.10\,\mathrm{m}`),
  h('Trajectory'), s('approx'),
  fig({ kind: 'graph', title: 'Figure 1 · Path of the ball (equal scale not used)', x: { label: 'horizontal distance', unit: 'm', min: 0, max: 40 }, y: { label: 'height', unit: 'm', min: 0, max: 8 },
    series: [{ label: 'path', points: range(0, T, 24).map((t) => [r4(u * Math.cos(ang) * t), r4(Math.max(0, u * Math.sin(ang) * t - 0.5 * g * t * t))]) }],
    marks: [{ x: 0, y: 0, label: 'launch' }, { x: 17.65, y: 5.1, label: 'peak (17.7 m, 5.10 m)' }, { x: 35.31, y: 0, label: 'lands (35.3 m)' }] }),
  n('Assumptions: no air resistance; lands at launch height; g = 9.81 m/s².'),
], { kicker: 'SMART PHYSICS · SOLUTION', docTitle: 'Range and height of a projectile', answers: ['R ≈ 35.3 m', 'H ≈ 5.10 m'] });

add('p04-vectors', 'physics', 'AI · Physics · Diagram · p11 · 2026-12-15 1625', 'supported (vector sum)', [
  h('Your question (as read)'), q('Add forces 3 N east and 4 N north'),
  h('Vector diagram'), s('approx'),
  fig({ kind: 'vectors', title: 'Figure 1 · Adding two forces (equal scale)', unit: 'N', vectors: [{ label: '$F_1$', x: 3, y: 0 }, { label: '$F_2$', x: 0, y: 4, from: [3, 0] }], resultant: { label: '$R$' } }),
  m(L`|R| = \sqrt{3^2 + 4^2} = 5\,\mathrm{N}, \quad \theta = \tan^{-1}\frac{4}{3} \approx 53.1^\circ \text{ north of east}`),
], { kicker: 'SMART PHYSICS · DIAGRAM', docTitle: 'Adding two force vectors', answers: ['R = 5 N at 53.1° north of east'] });

add('p05-motion-graphs', 'physics', 'AI · Physics · Explanation · p12 · 2026-12-15 1630', 'supported (motion graphs)', [
  h('Your question (as read)'), q('Sketch v-t and s-t: accelerate 2 m/s^2 for 5 s, then constant speed for 5 s'),
  h('Velocity against time'), s('ver'),
  fig({ kind: 'motion-graph', title: 'Figure 1 · v–t', quantity: 'velocity', timeUnit: 's', valueUnit: 'm/s', points: [[0, 0], [5, 10], [10, 10]] }),
  p('Slope of the v–t graph = acceleration (2 m/s², then 0). Area under it = displacement.'),
  h('Displacement against time'), s('ver'),
  fig({ kind: 'motion-graph', title: 'Figure 2 · s–t', quantity: 'displacement', timeUnit: 's', valueUnit: 'm', points: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((t) => [t, t <= 5 ? t * t : 25 + 10 * (t - 5)]) }),
  p('Curved while accelerating, then a straight line (constant speed). Total displacement 75 m.'),
], { kicker: 'SMART PHYSICS · EXPLANATION', docTitle: 'Motion graphs for one journey', pages: 2 });

add('p06-energy', 'physics', 'AI · Physics · Solution · p12 · 2026-12-15 1635', 'supported (energy); energy bar charts are a renderer gap (table used)', [
  h('Your question (as read)'), q('2.0 kg ball dropped from 5.0 m. Energy at top, middle, bottom?'),
  h('Energy stores'), s('approx'),
  fig({ kind: 'table', title: 'Energy of the ball (no air resistance)', columns: ['Position', 'Height (m)', 'Gravitational potential energy (J)', 'Kinetic energy (J)'], rows: [['Top', '5.0', '98', '0'], ['Middle', '2.5', '49', '49'], ['Bottom', '0', '0', '98']] }),
  p('The total stays 98 J: energy moves from the gravitational store to the kinetic store.'),
], { kicker: 'SMART PHYSICS · SOLUTION', docTitle: 'Energy of a falling ball', notes: ['Energy bar chart with hatch patterns: SMART-PHYSICS-ADVANCED-DESIGN §2.7 (proposal P-BAR-CHART).'] });

add('p07-momentum', 'physics', 'AI · Physics · Solution · p13 · 2026-12-15 1640', 'supported (inelastic collisions, Δp)', [
  h('Your question (as read)'), q('1.0 kg trolley at 4.0 m/s hits a 3.0 kg trolley at rest; they stick. Final speed?'),
  h('Before and after'), s('ver'),
  fig({ kind: 'table', title: 'Momentum (to the right positive)', columns: ['Object', 'Mass (kg)', 'Velocity (m/s)', 'Momentum (kg·m/s)'], rows: [['Trolley A before', '1.0', '4.0', '4.0'], ['Trolley B before', '3.0', '0', '0'], ['Together after', '4.0', '1.0', '4.0']] }),
  m(L`v = \frac{m_A u_A + m_B u_B}{m_A + m_B} = \frac{4.0}{4.0} = 1.0\,\mathrm{m/s}`),
  p('Check passed: total momentum 4.0 kg·m/s before and after.'),
], { kicker: 'SMART PHYSICS · SOLUTION', docTitle: 'A collision where trolleys stick', answers: ['v = 1.0 m/s to the right'] });

add('p08-circuit', 'physics', 'AI · Physics · Diagram · p13 · 2026-12-15 1645', 'supported (series and parallel)', [
  h('Your question (as read)'), q('6 V cell, 4 ohm resistor in series with two 6 ohm lamps in parallel. Draw it.'),
  h('Circuit diagram'), s('ver'),
  fig({ kind: 'circuit', title: 'Figure 1 · Series resistor with two lamps in parallel', elements: [
    { type: 'cell', label: 'cell', value: 6, unit: 'V' }, { type: 'resistor', label: '$R_1$', value: 4, unit: 'Ω' },
    { parallel: [[{ type: 'lamp', label: '$L_1$', value: 6, unit: 'Ω' }], [{ type: 'lamp', label: '$L_2$', value: 6, unit: 'Ω' }]] }, { type: 'ammeter', label: 'A' }] }),
  m(L`R_{total} = 4 + \frac{6 \times 6}{6 + 6} = 7\,\Omega, \quad I = \frac{6\,\mathrm{V}}{7\,\Omega} \approx 0.857\,\mathrm{A}`),
], { kicker: 'SMART PHYSICS · DIAGRAM', docTitle: 'A series–parallel circuit', answers: ['I ≈ 0.857 A'] });

add('p09-waves', 'physics', 'AI · Physics · Explanation · p14 · 2026-12-15 1650', 'formulas only (Agent 3); wave graph drawn from given data', [
  h('Your question (as read)'), q('Wave: amplitude 3 cm, wavelength 40 cm. Sketch and find speed if f = 5 Hz.'),
  h('Wave diagram'), s('ver'),
  fig({ kind: 'graph', title: 'Figure 1 · Displacement against position', x: { label: 'position', unit: 'cm', min: 0, max: 80 }, y: { label: 'displacement', unit: 'cm', min: -4, max: 4 },
    series: [{ label: 'wave', points: range(0, 80, 64).map((x) => [r4(x), r4(3 * Math.sin((2 * Math.PI * x) / 40))]) }],
    marks: [{ x: 10, y: 3, label: 'crest: amplitude 3 cm' }, { x: 50, y: 3, label: 'next crest: one wavelength (40 cm) later' }] }),
  m(L`v = f\lambda = 5\,\mathrm{Hz} \times 0.40\,\mathrm{m} = 2.0\,\mathrm{m/s}`),
], { kicker: 'SMART PHYSICS · EXPLANATION', docTitle: 'Wavelength, amplitude and wave speed', answers: ['v = 2.0 m/s'], notes: ['Dimension lines for λ and A are a renderer gap (P-DIMENSION-LINE); marks are the fallback.'] });

add('p10-dense-fbd', 'physics', 'AI · Physics · Diagram · p14 · 2026-12-15 1655', 'stress test: 8 forces (renderer maximum)', [
  h('Your question (as read)'), q('Draw all forces on the crate (stress test of label density)'),
  h('Free-body diagram'), s('unver'),
  fig({ kind: 'free-body', title: 'Figure 1 · Eight forces (dense label test)', object: 'crate', forces: [
    { label: '$W$', direction: 'down', magnitude: 200, unit: 'N' }, { label: '$F_N$', direction: 'up', magnitude: 200, unit: 'N' },
    { label: '$F_1$', direction: 'right', magnitude: 60, unit: 'N' }, { label: '$f$', direction: 'left', magnitude: 40, unit: 'N' },
    { label: '$T_1$', direction: 45, magnitude: 50, unit: 'N' }, { label: '$T_2$', direction: 135, magnitude: 50, unit: 'N' },
    { label: '$P_1$', direction: 225, magnitude: 30, unit: 'N' }, { label: '$P_2$', direction: 315, magnitude: 30, unit: 'N' }] }),
], { kicker: 'SMART PHYSICS · DIAGRAM', docTitle: 'A crowded free-body diagram', verified: false });

// ───────────── F. Biology ─────────────
add('b01-cell-structures', 'biology', 'AI · Biology · Explanation · p15 · 2026-12-15 1700', 'curated (labelled structures exist in Agent 3 data); cell drawing is a renderer gap', [
  h('Your question (as read)'), q('Organelles of an animal cell and what they do'),
  h('Reference (curated): organelles'), s('curated'),
  fig({ kind: 'table', title: 'Animal cell organelles', columns: ['Organelle', 'Function'], rows: [
    ['Nucleus', 'holds DNA; controls the cell'], ['Mitochondrion', 'aerobic respiration releases energy'], ['Ribosome', 'protein synthesis'],
    ['Rough endoplasmic reticulum', 'transports proteins made on its ribosomes'], ['Golgi apparatus', 'modifies and packages proteins'], ['Cell membrane', 'controls what enters and leaves'], ['Cytoplasm', 'site of many reactions']] }),
  n('A labelled cell drawing is not available in documents yet; see the planned layout in the design prototype.'),
], { kicker: 'SMART BIOLOGY · EXPLANATION', docTitle: 'Organelles of an animal cell', verified: false, notes: ['SVG prototype prototypes/agent10/advanced-subjects/F01-animal-cell.svg shows the target labelled diagram (P-STRUCTURE).'] });

add('b02-dna-replication', 'biology', 'AI · Biology · Explanation · p15 · 2026-12-15 1705', 'curated process', [
  h('Your question (as read)'), q('Explain DNA replication'),
  h('Reference (curated): DNA replication'), s('curated'),
  fig({ kind: 'process', title: 'Figure 1 · DNA replication (semi-conservative)', steps: [
    { label: 'Unwinding', detail: 'helicase separates the two strands' }, { label: 'Pairing', detail: 'free nucleotides pair with exposed bases (A–T, C–G)' },
    { label: 'Joining', detail: 'DNA polymerase links nucleotides into a new strand' }, { label: 'Result', detail: 'two molecules, each one old and one new strand' }] }),
], { kicker: 'SMART BIOLOGY · EXPLANATION', docTitle: 'DNA replication', verified: false });

add('b03-protein-synthesis', 'biology', 'AI · Biology · Explanation · p16 · 2026-12-15 1710', 'curated process', [
  h('Your question (as read)'), q('Protein synthesis: transcription and translation'),
  h('Reference (curated): transcription'), s('curated'),
  fig({ kind: 'process', title: 'Figure 1 · Transcription (in the nucleus)', steps: [{ label: 'DNA unzips at the gene' }, { label: 'mRNA is built', detail: 'complementary to the template strand' }, { label: 'mRNA leaves the nucleus' }] }),
  h('Reference (curated): translation'), s('curated'),
  fig({ kind: 'process', title: 'Figure 2 · Translation (at a ribosome)', steps: [{ label: 'Ribosome reads codons', detail: 'three bases at a time' }, { label: 'tRNA brings amino acids', detail: 'anticodon matches codon' }, { label: 'Amino acids join', detail: 'into a polypeptide chain' }] }),
], { kicker: 'SMART BIOLOGY · EXPLANATION', docTitle: 'Protein synthesis', verified: false });

add('b04-meiosis', 'biology', 'AI · Biology · Explanation · p16 · 2026-12-15 1715', 'curated process (8 stages, near renderer maximum of 10)', [
  h('Your question (as read)'), q('Stages of meiosis'),
  h('Reference (curated): meiosis'), s('curated'),
  fig({ kind: 'process', title: 'Figure 1 · Meiosis I and II', steps: ['Prophase I: homologous pairs, crossing over', 'Metaphase I: pairs line up', 'Anaphase I: pairs separate', 'Telophase I: two cells', 'Prophase II', 'Metaphase II: chromosomes line up', 'Anaphase II: chromatids separate', 'Telophase II: four haploid cells'].map((t) => { const [label, detail] = t.split(': '); return detail ? { label, detail } : { label }; }) }),
], { kicker: 'SMART BIOLOGY · EXPLANATION', docTitle: 'Stages of meiosis', pages: 2, expect: { designTarget: 1, finding: 'F-R2 orphaned heading' }, verified: false });

add('b05-dihybrid', 'biology', 'AI · Biology · Solution · p17 · 2026-12-15 1720', 'supported (dihybrid cross, deterministic)', [
  h('Your question (as read)'), q('BbRr x BbRr'),
  h('Punnett square'), s('ver'),
  fig({ kind: 'punnett', title: 'Figure 1 · BbRr × BbRr', parent1: { label: 'BbRr', gametes: ['BR', 'Br', 'bR', 'br'] }, parent2: { label: 'BbRr', gametes: ['BR', 'Br', 'bR', 'br'] } }),
  p('Phenotype ratio 9 : 3 : 3 : 1 (dominant for both : dominant B only : dominant R only : recessive for both), assuming complete dominance and unlinked genes.'),
], { kicker: 'SMART BIOLOGY · SOLUTION', docTitle: 'A dihybrid cross', answers: ['9 : 3 : 3 : 1'] });

add('b06-body-system', 'biology', 'AI · Biology · Explanation · p17 · 2026-12-15 1725', 'curated process (cycle)', [
  h('Your question (as read)'), q('Route of blood through the heart and body'),
  h('Reference (curated): double circulation'), s('curated'),
  fig({ kind: 'process', title: 'Figure 1 · Double circulation', cycle: true, steps: [{ label: 'Right atrium', detail: 'deoxygenated blood from the body' }, { label: 'Right ventricle' }, { label: 'Lungs', detail: 'oxygen in, carbon dioxide out' }, { label: 'Left atrium' }, { label: 'Left ventricle', detail: 'thickest wall' }, { label: 'Body', detail: 'via the aorta' }] }),
], { kicker: 'SMART BIOLOGY · EXPLANATION', docTitle: 'Blood flow through the heart', verified: false });

add('b07-ecology', 'biology', 'AI · Biology · Explanation · p18 · 2026-12-15 1730', 'curated', [
  h('Your question (as read)'), q('Food chain and energy transfer'),
  h('Reference (curated): a food chain'), s('curated'),
  fig({ kind: 'process', title: 'Figure 1 · Food chain (arrows show energy flow)', steps: [{ label: 'Grass', detail: 'producer' }, { label: 'Rabbit', detail: 'primary consumer' }, { label: 'Fox', detail: 'secondary consumer' }] }),
  fig({ kind: 'table', title: 'Energy at each level (synthetic example, about 10 % passed on)', columns: ['Level', 'Energy (kJ)'], rows: [['Grass', '10 000'], ['Rabbit', '1 000'], ['Fox', '100']] }),
], { kicker: 'SMART BIOLOGY · EXPLANATION', docTitle: 'A food chain and energy transfer', verified: false });

add('b08-carbon-cycle', 'biology', 'AI · Biology · Explanation · p18 · 2026-12-15 1735', 'curated process (cycle)', [
  h('Your question (as read)'), q('The carbon cycle'),
  h('Reference (curated): the carbon cycle'), s('curated'),
  fig({ kind: 'process', title: 'Figure 1 · The carbon cycle', cycle: true, steps: [{ label: 'Carbon dioxide in the air' }, { label: 'Photosynthesis', detail: 'plants take in CO₂' }, { label: 'Feeding', detail: 'carbon passes to animals' }, { label: 'Respiration', detail: 'releases CO₂' }, { label: 'Decomposition', detail: 'microorganisms release CO₂' }] }),
], { kicker: 'SMART BIOLOGY · EXPLANATION', docTitle: 'The carbon cycle', verified: false });

mkdirSync(OUT, { recursive: true });
for (const f of out) writeFileSync(`${OUT}${f.id}.json`, JSON.stringify(f, null, 2) + '\n');
console.log(`wrote ${out.length} advanced fixtures`);
