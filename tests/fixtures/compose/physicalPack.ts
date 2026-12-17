/**
 * Synthetic physical-rendering acceptance pack (P1d, section H).
 *
 * Each item is a fully synthetic ComposedResponse plus the checks a person makes
 * when viewing its PDF on the tablet. Nothing here comes from a notebook. Agent 1
 * (or the owner) renders these with `writePhysicalPack.ts` and inspects them on
 * the device; this cloud session never contacts the tablet.
 */
import type { ComposedBlock, ComposedResponse } from '../../../src/output/compose/index.ts';
import { composePracticePaper, composeResponse, validateFigure } from '../../../src/output/compose/index.ts';
import { applyStudyPolicy } from '../../../src/ai/study.ts';
import type { AnswerDocument, AnswerSection, StudyMode } from '../../../src/contracts/index.ts';

const L = String.raw;

export interface PackItem {
  /** Stable id, also the output file stem. */
  readonly id: string;
  readonly subject: 'mathematics' | 'physics' | 'biology' | 'diagrams' | 'graphs' | 'long' | 'typography' | 'tutoring' | 'stress';
  readonly purpose: string;
  /** What the viewer must confirm on the device (each item is a yes/no check). */
  readonly checks: readonly string[];
  /** Expected page count, as rendered here (a different count on the device is itself a finding). */
  readonly pages: number;
  readonly response: ComposedResponse;
}

function response(id: string, blocks: ComposedBlock[]): ComposedResponse {
  return {
    v: 1,
    requestKey: `act-v2-pack-${id}`,
    title: `AI response · acceptance ${id} · 2026-12-15 1000`,
    style: 'detailed',
    blocks,
    warnings: [],
    provenance: { recognizer: 'synthetic-fixture', recognition: 'mock', llm: 'stub', verified: false },
  };
}
const h = (text: string): ComposedBlock => ({ type: 'heading', text });
const p = (text: string): ComposedBlock => ({ type: 'paragraph', text });
const m = (latex: string): ComposedBlock => ({ type: 'latex', latex });
const fig = (spec: unknown): ComposedBlock => ({ type: 'figure', figure: validateFigure(spec) });
const src = (source: 'engine' | 'course-material' | 'general-knowledge', label: string): ComposedBlock => ({ type: 'source', source, label });

const longDerivation = Array.from({ length: 14 }, (_, i) => `${i === 0 ? '' : '&= '}${i + 2}x^{${i + 1}} + \\frac{${i + 1}}{${i + 3}}`).join(' \\\\ ');


// ---------------------------------------------------------------------------------------------
// P1e (section G) additions. Tutoring items go through the REAL study policy and composer, so the
// device check sees exactly what a student would receive in that mode.
const P1E_NOW = new Date(Date.UTC(2026, 11, 15, 10, 0, 0));
function tutored(id: string, mode: StudyMode, question: string, sections: AnswerSection[]): ComposedResponse {
  const doc: AnswerDocument = {
    request: { notebook: 'nb-pack' as never, snapshot: 'snap-pack' as never, pageIndex: 0, question: [{ kind: 'math', content: question, confidence: 0.95, bbox: { x: 0, y: 0, width: 300, height: 30 } }], context: [], subject: 'mathematics', mode, detail: 'adaptive', hintsFirst: true },
    sections, verified: false, warnings: [],
  };
  const guarded = applyStudyPolicy(doc, { locked: false, examActive: false }).doc;
  const r = composeResponse(guarded, { requestKey: `act-v2-pack-${id}`, recognizer: { name: 'synthetic-fixture', mock: true }, llmName: 'stub', now: P1E_NOW });
  return { ...r, title: `AI response · acceptance ${id} · 2026-12-15 100000` };
}
const gk = (heading: string, text: string, latex?: string[]): AnswerSection => ({ heading, text, source: 'general-knowledge', ...(latex === undefined ? {} : { latex }) });
const eng = (heading: string, text: string, latex?: string[]): AnswerSection => ({ heading, text, source: 'engine', ...(latex === undefined ? {} : { latex }) });
const LONG_DERIVATION = String.raw`\begin{aligned} ` + Array.from({ length: 34 }, (_, i) => `y_{${i + 1}} &= \frac{${i + 1}}{${i + 2}} y_{${i}} + ${i + 1}x^{${(i % 4) + 1}}`).join(String.raw` \\ `) + String.raw` \end{aligned}`;

export const PHYSICAL_PACK: readonly PackItem[] = [
  {
    id: 'm1-structures',
    subject: 'mathematics',
    purpose: 'Stacked fractions, radicals, scripts, big operators and matrices.',
    checks: [
      'Fraction bars are straight and the numerator and denominator are centred over them.',
      'The radical sign reaches over its whole radicand; the cube-root index is readable.',
      'Superscripts and subscripts are readable at 70% size and do not touch the base.',
      'Integral and sum limits sit above and below the operator, not on top of it.',
      'Matrix brackets enclose every row; cells are centred in columns.',
      'The minus sign is a dash (–), not a hyphen, and ± is clear.',
    ],
    pages: 1,
    response: response('m1', [
      h('Mathematics: structures'),
      p('Quadratic formula and a nested fraction:'),
      m(L`x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}`),
      m(L`\frac{1}{1 + \frac{1}{1 + \frac{1}{x}}} = \frac{2x + 1}{3x + 2}`),
      p('Roots and scripts:'),
      m(L`\sqrt[3]{27} = 3, \quad \sqrt{x_1^2 + x_2^2}, \quad e^{-x^2/2}, \quad a_{n+1} = a_n^2`),
      p('Big operators with limits:'),
      m(L`\int_0^{\pi} \sin x \, dx = 2, \quad \sum_{k=1}^{n} k = \frac{n(n+1)}{2}, \quad \lim_{x \to 0} \frac{\sin x}{x} = 1`),
      p('Matrices:'),
      m(L`A = \begin{pmatrix} 1 & -2 & 3 \\ 0 & 4 & -5 \\ 6 & 0 & 7 \end{pmatrix}, \quad \det\begin{vmatrix} a & b \\ c & d \end{vmatrix} = ad - bc`),
      m(L`\begin{cases} 2x + y = 5 \\ x - y = 1 \end{cases} \Rightarrow x = 2, y = 1`),
    ]),
  },
  {
    id: 'm2-alignment',
    subject: 'mathematics',
    purpose: 'Multi-line aligned working and a long expression that must wrap.',
    checks: [
      'The = signs of the aligned working line up vertically.',
      'Each step is on its own line with even spacing.',
      'The long sum wraps before a + or = sign and stays inside the right margin.',
      'No line is clipped at the page edge.',
    ],
    pages: 1,
    response: response('m2', [
      h('Mathematics: aligned working'),
      m(L`\begin{aligned} 3(x - 2) + 4 &= 2x + 7 \\ 3x - 6 + 4 &= 2x + 7 \\ 3x - 2 &= 2x + 7 \\ x &= 9 \end{aligned}`),
      p('A long expression:'),
      m(Array.from({ length: 12 }, (_, i) => `\\frac{${i}}{${i + 1}}x_{${i}}`).join(' + ') + ' = ' + Array.from({ length: 8 }, (_, i) => `${i}y`).join(' + ')),
    ]),
  },
  {
    id: 'p1-units-greek',
    subject: 'physics',
    purpose: 'Greek letters, Δ, units with powers and vectors in physics working.',
    checks: [
      'Δ appears as a triangle wherever it is used (prose and maths), never as a blank or a "D".',
      'Every Greek letter in the list is distinct and readable: α β γ δ ε θ λ μ π ρ σ τ φ ω Ω.',
      'Units are upright and separated from numbers by a small space (5 m/s², 9.81 N/kg).',
      'Vector arrows sit over F and a; the hat and bar accents are visible.',
      'The degree sign and the ohm sign are clear.',
    ],
    pages: 1,
    response: response('p1', [
      h('Physics: units and Greek'),
      src('engine', 'Verified by the calculation engine'),
      p('Change in velocity Δv over Δt, at 30° to the horizontal.'),
      m(L`\Delta v = a\Delta t = (2\,\mathrm{m/s^2})(5\,\mathrm{s}) = 10\,\mathrm{m/s}`),
      m(L`\vec{F} = m\vec{a}, \quad \hat{n}, \quad \bar{x}`),
      m(L`\alpha\ \beta\ \gamma\ \delta\ \varepsilon\ \theta\ \lambda\ \mu\ \pi\ \rho\ \sigma\ \tau\ \varphi\ \omega\ \Omega\ \Delta\ \Sigma\ \Phi`),
      m(L`R = 12\,\Omega, \quad \theta = 30^{\circ}, \quad g = 9.81\,\mathrm{N/kg}, \quad \lambda = 5.0 \times 10^{-7}\,\mathrm{m}`),
    ]),
  },
  {
    id: 'p2-diagrams',
    subject: 'diagrams',
    purpose: 'Free-body diagram, vector addition and a circuit.',
    checks: [
      'Force arrows start on the object and their heads are visible.',
      'Every force label sits next to its arrow and does not overlap another label.',
      'The resultant vector is drawn and labelled as computed.',
      'Circuit symbols (cell, resistor, lamp, ammeter, voltmeter, switch) are recognizable.',
      'Parallel branches are joined at both ends; no wire is left open.',
      'Each figure has its text description underneath.',
    ],
    pages: 3,
    response: response('p2', [
      h('Diagrams: forces, vectors and circuits'),
      fig({ kind: 'free-body', title: 'Block on a slope', object: 'block', forces: [
        { label: 'W', direction: 'down', magnitude: 49, unit: 'N' },
        { label: 'N', direction: 60, magnitude: 42, unit: 'N' },
        { label: 'f', direction: 150, magnitude: 12, unit: 'N' },
      ] }),
      fig({ kind: 'vectors', title: 'Adding two displacements', unit: 'm', vectors: [{ label: 'a', x: 3, y: 0 }, { label: 'b', x: 0, y: 4 }], resultant: { label: 'a + b' } }),
      fig({ kind: 'circuit', title: 'Series and parallel', elements: [
        { type: 'cell', label: 'E', value: 6, unit: 'V' },
        { type: 'switch-closed', label: 'S' },
        { type: 'ammeter', label: 'A' },
        { parallel: [[{ type: 'resistor', label: 'R1', value: 4, unit: 'Ω' }], [{ type: 'lamp', label: 'L' }], [{ type: 'voltmeter', label: 'V' }]] },
      ] }),
    ]),
  },
  {
    id: 'g1-graphs',
    subject: 'graphs',
    purpose: 'Axes, ticks, units, legends, four dash styles and marked points.',
    checks: [
      'Axis labels include their units in brackets.',
      'Tick numbers are readable and do not collide with each other or the axis label.',
      'The four series are distinguishable by dash pattern alone (no colour on e-ink).',
      'The legend names each series with its dash sample.',
      'Marked points are drawn on the curve with their labels.',
      'Negative values are shown below the x axis, which crosses at zero.',
      'The motion graph is labelled velocity against time.',
    ],
    pages: 2,
    response: response('g1', [
      h('Graphs: axes and legends'),
      fig({ kind: 'graph', title: 'Four curves', x: { label: 'x', unit: 'm', min: -3, max: 3 }, y: { label: 'y', unit: 'm', min: -10, max: 10 }, series: [
        { label: 'x²', points: Array.from({ length: 25 }, (_, i) => { const x = -3 + i / 4; return [x, x * x] as const; }) },
        { label: '2x + 1', points: [[-3, -5], [3, 7]] },
        { label: '−x³/3', points: Array.from({ length: 25 }, (_, i) => { const x = -3 + i / 4; return [x, -(x ** 3) / 3] as const; }) },
        { label: 'samples', points: [[-2, 3], [-1, 1.5], [0, 0.5], [1, 2], [2, 4.5]], style: 'points' },
      ], marks: [{ x: 1, y: 1, label: 'P (1, 1)' }, { x: -1, y: 1, label: 'Q' }] }),
      fig({ kind: 'motion-graph', title: 'Accelerating then constant', quantity: 'velocity', timeUnit: 's', valueUnit: 'm/s', points: [[0, 0], [4, 8], [10, 8]] }),
    ]),
  },
  {
    id: 'b1-biology',
    subject: 'biology',
    purpose: 'Punnett square, a process cycle and a data table.',
    checks: [
      'The Punnett square has parent gametes on the edges and every offspring cell filled.',
      'Allele case is distinguishable (Aa vs aA ordering is consistent, capitals clear).',
      'Process steps are boxed and joined by arrows in order; the cycle returns to the start.',
      'Table columns line up; headers are distinct from rows; nothing is cut off.',
    ],
    pages: 2,
    response: response('b1', [
      h('Biology: genetics, processes and data'),
      src('course-material', 'From your course material'),
      fig({ kind: 'punnett', title: 'Monohybrid cross Aa × Aa', parent1: { label: 'Aa', gametes: ['A', 'a'] }, parent2: { label: 'Aa', gametes: ['A', 'a'] } }),
      p('Expected ratio 3 : 1 dominant to recessive phenotype.'),
      fig({ kind: 'process', title: 'Cell cycle', cycle: true, steps: [
        { label: 'G1', detail: 'cell grows' }, { label: 'S', detail: 'DNA replicates' }, { label: 'G2', detail: 'prepares to divide' }, { label: 'Mitosis', detail: 'nucleus divides' }, { label: 'Cytokinesis', detail: 'cytoplasm divides' },
      ] }),
      fig({ kind: 'table', title: 'Rate of photosynthesis', columns: ['Light distance (cm)', 'Bubbles per minute'], rows: [['10', '48'], ['20', '23'], ['30', '11'], ['40', '6']] }),
    ]),
  },
  {
    id: 'l1-long-answer',
    subject: 'long',
    purpose: 'A long answer that spans several pages, with a derivation crossing a page boundary.',
    checks: [
      'Page numbers read "Page n of N" and N matches the number of pages shown.',
      'No line of text or maths is split across the bottom of a page.',
      'A heading is never left alone at the bottom of a page.',
      'The 14-line derivation is either on one page or continues cleanly on the next.',
      'The footer notice is on every page.',
    ],
    pages: 3,
    response: response('l1', [
      h('Long answer'),
      ...Array.from({ length: 6 }, (_, i) => [
        h(`Part ${i + 1}`),
        p(`Paragraph ${i + 1}. This synthetic paragraph is long enough to wrap over several lines so that the reader can check line spacing, margins and justification across a page boundary. It contains no notebook content and exists only to fill the page with ordinary prose.`),
        m(L`E_k = \frac{1}{2}mv^2 = \frac{1}{2}(2\,\mathrm{kg})(3\,\mathrm{m/s})^2 = 9\,\mathrm{J}`),
      ]).flat(),
      h('Derivation'),
      m(`\\begin{aligned} y &= ${longDerivation} \\end{aligned}`),
      p('End of the long answer.'),
    ]),
  },
  {
    id: 't1-typography',
    subject: 'typography',
    purpose: 'Headings, source labels, notices, transcripts with uncertain lines, and wrapping.',
    checks: [
      'Headings are clearly larger or bolder than body text.',
      'Source labels ("Verified by…", "General knowledge (AI-generated, not verified)") are visibly distinct.',
      'Uncertain transcript lines are marked as uncertain.',
      'A very long word wraps or breaks without running off the page.',
      'Text selection on the device (if supported) highlights whole lines in reading order.',
    ],
    pages: 1,
    response: response('t1', [
      h('Typography and labels'),
      src('general-knowledge', 'General knowledge (AI-generated, not verified)'),
      p('Body text at the normal size. Supercalifragilisticexpialidociouspneumonoultramicroscopicsilicovolcanoconiosis is a long word that must wrap.'),
      { type: 'notice', text: 'This is a notice block: the AI response is interim and your original notes are unchanged.' },
      { type: 'transcript', lines: [
        { kind: 'question', text: 'Q3 Find x when 2x + 3 = 11', uncertain: false },
        { kind: 'text', text: 'working: 2x = 8', uncertain: true },
      ] },
    ]),
  },
  {
    id: 't2-fallbacks',
    subject: 'typography',
    purpose: 'Unsupported notation and a rejected figure are shown with an explanation, never dropped.',
    checks: [
      'The unsupported \\overbrace is shown as text with a "Notation … typeset" note under it.',
      'The rejected figure shows its title and the reasons it was not drawn, not a guessed picture.',
    ],
    pages: 1,
    response: response('t2', [
      h('Fallbacks'),
      m(L`\overbrace{a + b}^{n} = \cancel{c}`),
      fig({ kind: 'graph', title: 'Impossible axes', x: { label: 'x', min: 5, max: 1 }, y: { label: 'y' }, series: [{ label: 's', points: [[1, 1]] }] }),
    ]),
  },
  {
    id: 'm3-dense',
    subject: 'mathematics',
    purpose: 'Dense notation: matrices, a determinant, piecewise functions, nested fractions and scientific notation.',
    checks: [
      'Matrix brackets enclose every row and the entries line up in columns.',
      'The piecewise function shows a single left brace with each case on its own line.',
      'Nested fractions are readable: the main bar is longer than the inner bars.',
      'Powers of ten show the exponent raised and smaller (6.02 × 10^23).',
      'Nothing is clipped at the right margin.',
    ],
    pages: 1,
    response: response('m3', [
      h('Mathematics: dense notation'),
      m(L`A = \begin{pmatrix} 1 & \frac{1}{2} & 0 \\ -3 & 4 & \frac{2}{3} \\ 0 & 5 & -1 \end{pmatrix}, \quad \det\begin{vmatrix} a & b \\ c & d \end{vmatrix} = ad - bc`),
      m(L`f(x) = \begin{cases} x^2 & x < 0 \\ 2x + 1 & 0 \le x \le 3 \\ \frac{7}{x - 2} & x > 3 \end{cases}`),
      m(L`\frac{1}{1 + \frac{1}{1 + \frac{1}{x}}} = \frac{x + 1}{2x + 1}`),
      p('Scientific notation in text: N_A = 6.02 × 10^23 per mol, h = 6.63 × 10^-34 J s, c = 3.0 × 10^8 m/s.'),
      m(L`N_A = 6.02 \times 10^{23}\,\mathrm{mol^{-1}}, \quad h = 6.63 \times 10^{-34}\,\mathrm{J\,s}, \quad e = 1.6 \times 10^{-19}\,\mathrm{C}`),
    ]),
  },
  {
    id: 'm4-long-derivation',
    subject: 'long',
    purpose: 'A 34-line aligned derivation that must continue across pages without splitting or clipping a line.',
    checks: [
      'Every line y_1 … y_34 is present exactly once, in order.',
      'No line is cut by a page break; the = signs stay aligned on each page.',
      'Page numbers or continuation are clear; the footer does not overlap the maths.',
    ],
    pages: 2,
    response: response('m4', [h('Mathematics: a long derivation'), p('Each line follows from the one before.'), m(LONG_DERIVATION), p('End of derivation.')]),
  },
  {
    id: 's1-guided-tutoring',
    subject: 'tutoring',
    purpose: 'Hint mode as a student receives it: the answer is withheld by the real study policy.',
    checks: [
      'Only hints are shown; the value x = 9 appears nowhere on the page.',
      'Each hint is labelled as AI-generated general knowledge (or as a standard hint).',
      'The interim notice and the mock-recognition label are visible.',
    ],
    pages: 1,
    response: tutored('s1', 'hint', '3(x - 2) + 4 = 2x + 7', [
      gk('Hint — Expand first', 'Multiply out the bracket on the left-hand side.'),
      gk('Hint — Collect terms', 'Move every term with x to one side and the numbers to the other.'),
      eng('Answer', 'x = 9', ['x = 9']),
    ]),
  },
  {
    id: 's2-check-my-work',
    subject: 'tutoring',
    purpose: 'Check-my-work feedback: where the working goes wrong, without the corrected final answer.',
    checks: [
      'The feedback points to the line with the mistake.',
      'The corrected final value is not shown.',
      'Labels distinguish AI feedback from engine results.',
    ],
    pages: 1,
    response: tutored('s2', 'check-my-work', '3(x - 2) + 4 = 2x + 7; student: 3x - 2 + 4 = 2x + 7', [
      gk('Check — line 2', 'In line 2 the bracket was expanded as 3x - 2; multiply both terms in the bracket by 3.'),
      gk('Check — method', 'Your method of collecting terms afterwards is correct.'),
      eng('Answer', 'x = 9', ['x = 9']),
    ]),
  },
  {
    id: 's3-practice-paper',
    subject: 'tutoring',
    purpose: 'A practice paper: prompts only, numbered, with marks space; the answer key is a separate document.',
    checks: [
      'Questions are numbered 1–6 and none shows an answer.',
      'The notice says the answer key is separate.',
      'Equations in prompts are typeset and readable.',
    ],
    pages: 1,
    response: { ...composePracticePaper('Practice paper: linear equations and kinematics', [
      { prompt: 'Solve 3(x - 2) + 4 = 2x + 7.', topic: 'linear equations', difficulty: 1 },
      { prompt: 'Solve 5 - 2y = 11.', topic: 'linear equations', difficulty: 1 },
      { prompt: 'A car accelerates from rest at 2 m/s^2 for 6 s. Find its final speed.', topic: 'kinematics', difficulty: 2 },
      { prompt: 'Find the distance travelled in question 3.', topic: 'kinematics', difficulty: 2 },
      { prompt: 'Solve the simultaneous equations x + y = 7 and x - y = 1.', topic: 'simultaneous equations', difficulty: 2 },
      { prompt: 'A ball is dropped from 20 m. Taking g = 10 m/s^2, find the time to reach the ground.', topic: 'kinematics', difficulty: 3 },
    ], { requestKey: 'act-v2-pack-s3', recognizer: { name: 'synthetic-fixture', mock: true }, llmName: 'stub', now: P1E_NOW, pageIndex: 0 }), title: 'Practice paper · acceptance s3 · 2026-12-15 100000' },
  },
  {
    id: 'b2-dihybrid',
    subject: 'biology',
    purpose: 'A 4 × 4 dihybrid Punnett square and a long process with many steps.',
    checks: [
      'All 16 cells of the square are filled and readable.',
      'Gamete labels (AB, Ab, aB, ab) head every row and column.',
      'The process arrows connect consecutive steps without overlapping text.',
    ],
    pages: 2,
    response: response('b2', [
      h('Biology: dihybrid cross'),
      fig({ kind: 'punnett', title: 'Dihybrid cross AaBb × AaBb', parent1: { label: 'AaBb', gametes: ['AB', 'Ab', 'aB', 'ab'] }, parent2: { label: 'AaBb', gametes: ['AB', 'Ab', 'aB', 'ab'] } }),
      p('Expected phenotype ratio 9 : 3 : 3 : 1.'),
      fig({ kind: 'process', title: 'Protein synthesis', cycle: false, steps: [
        { label: 'Transcription in the nucleus' }, { label: 'mRNA leaves through a nuclear pore' }, { label: 'Ribosome binds mRNA' },
        { label: 'tRNA brings amino acids' }, { label: 'Peptide bonds form' }, { label: 'Polypeptide folds' },
      ] }),
    ]),
  },
  {
    id: 'x1-overflow',
    subject: 'stress',
    purpose: 'Overflow stress: an unbroken 300-character token, a long unbreakable product, a wide table and a long table.',
    checks: [
      'The long token is broken across lines and nothing runs off the page.',
      'The unbreakable product wraps or is shown as written within the margins.',
      'Wide table text stays inside its cells; the 24-row table is complete and readable.',
    ],
    pages: 2,
    response: response('x1', [
      h('Stress: overflow'),
      p('Token: ' + 'abcdefghij'.repeat(30)),
      m(Array.from({ length: 40 }, (_, i) => `x_{${i}}`).join('')),
      fig({ kind: 'table', title: 'Wide table', columns: ['Quantity measured in the experiment', 'Symbol', 'Value recorded by the student', 'Unit', 'Uncertainty'], rows: [['Length of the pendulum string', 'L', '0.85', 'm', '±0.005'], ['Period of oscillation over ten swings', 'T', '1.85', 's', '±0.05']] }),
      fig({ kind: 'table', title: 'Long table', columns: ['Trial', 'Time (s)'], rows: Array.from({ length: 24 }, (_, i) => [String(i + 1), (1.8 + (i % 5) * 0.01).toFixed(2)]) }),
    ]),
  },
];
