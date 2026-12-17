// Agent 8 synthetic academic recognition corpus (R8.1). FULLY SYNTHETIC: every question, label and
// value below was invented for evaluation. It contains no real notebook content and no personal data.
// It defines WHAT a recognizer should read from a page (ground truth) and what it should do with an
// uncertain reading (expectedDecision). It is not handwriting: images or strokes of these items
// must be written by the owner (PHYSICAL-TRIAL-PROPOSAL.md) or approximated synthetically
// (tests/fixtures/agent8/strokes/), and synthetic approximations never prove real accuracy.
// Source of truth for corpus.json (regenerate: node benchmarks/agent8/generate.ts).
import type { Corpus, GroundTruthItem, SyntheticPage } from '../../../benchmarks/agent8/lib/schema.ts';

type Partial8 = Omit<GroundTruthItem, 'requirement' | 'expectedDecision' | 'region' | 'encoding'> & Partial<Pick<GroundTruthItem, 'requirement' | 'expectedDecision' | 'region' | 'encoding'>>;
const T = (x: Partial8): GroundTruthItem => ({ region: 'text', encoding: 'text', requirement: 'tolerant', expectedDecision: 'accept', ...x });
const M = (x: Partial8): GroundTruthItem => ({ region: 'math', encoding: 'latex', requirement: 'exact', expectedDecision: 'accept', ...x });

export const PAGES: readonly SyntheticPage[] = [
  { id: 'p01', description: 'Ordinary handwritten questions, one per line', layout: 'lined, single column' },
  { id: 'p02', description: 'Multi-line question with a wrapped sentence and a numbered list', layout: 'lined, single column' },
  { id: 'p03', description: 'Algebra working, one step per line, trailing equals sign on the last line', layout: 'blank, single column' },
  { id: 'p04', description: 'Fractions, exponents and square roots', layout: 'grid' },
  { id: 'p05', description: 'Functions and trigonometry', layout: 'grid' },
  { id: 'p06', description: 'Calculus: derivatives, integrals, limits, sums', layout: 'blank' },
  { id: 'p07', description: 'Physics formulas with units and subscripts', layout: 'lined' },
  { id: 'p08', description: 'Scientific notation and unit conversions', layout: 'lined' },
  { id: 'p09', description: 'Biology terminology and a process sequence', layout: 'lined' },
  { id: 'p10', description: 'Punnett square and genetics notation', layout: 'blank with hand-drawn table' },
  { id: 'p11', description: 'Velocity-time graph with axis labels and a free-body diagram with force labels', layout: 'blank, two figures' },
  { id: 'p12', description: 'Labelled plant-cell diagram and a hand-drawn data table', layout: 'blank, figure plus table' },
  { id: 'p13', description: 'Mixed-subject notebook page: text question, equation, margin annotation, units', layout: 'lined, margin notes' },
  { id: 'p14', description: 'Corrections: crossed-out words and a struck-through step replaced below', layout: 'lined' },
  { id: 'p15', description: 'Deliberately ambiguous handwriting (look-alike symbols)', layout: 'grid' },
  { id: 'p16', description: 'Unsupported or out-of-scope notation and an illegible region', layout: 'blank' },
  // R8.2 Part H additions
  { id: 'p17', description: 'Physics II: vectors, units, free-body and circuit labels, motion-graph axes, an unsupported circuit drawing', layout: 'grid, two figures' },
  { id: 'p18', description: 'Biology II: chemical equations, DNA/RNA strands and codons, sex-linked genetics, a dihybrid Punnett square, cell labels, a data table, an unsupported pedigree', layout: 'lined, table and figures' },
];

export const ITEMS: readonly GroundTruthItem[] = [
  // p01 ordinary questions
  T({ id: 'txt-01', page: 'p01', category: 'text-question', reference: 'What is the difference between speed and velocity?' }),
  T({ id: 'txt-02', page: 'p01', category: 'text-question', reference: 'Why does ice float on water?' }),
  T({ id: 'txt-03', page: 'p01', category: 'text-question', reference: 'Explain how a catalyst changes the rate of a reaction.' }),
  T({ id: 'txt-04', page: 'p01', category: 'text-question', reference: 'Can you check my answer to question 4?' }),
  T({ id: 'txt-05', page: 'p01', category: 'text-question', reference: 'Summarize the main causes of the water cycle.' }),
  T({ id: 'txt-06', page: 'p01', category: 'text-question', reference: 'How many moles are in 36 g of water?', scoreUnits: true }),
  // p02 multi-line
  T({ id: 'ml-01', page: 'p02', category: 'multi-line', reference: 'A ball is thrown upward at 12 m/s.\nHow long until it returns to the same height?', scoreUnits: true, structure: { lines: 2 } }),
  T({ id: 'ml-02', page: 'p02', category: 'multi-line', reference: 'Compare mitosis and meiosis:\n1. number of divisions\n2. number of daughter cells\n3. genetic variation', structure: { lines: 4, list: 'numbered' } }),
  T({ id: 'ml-03', page: 'p02', category: 'multi-line', reference: 'Use the graph on the left to find the\nslope between t = 2 s and t = 6 s.', scoreUnits: true, structure: { lines: 2, refersTo: 'graph' } }),
  // p03 algebra
  M({ id: 'alg-01', page: 'p03', category: 'algebra', reference: '3x + 7 = 22', structure: { relation: '=', lhs: '3x+7', rhs: '22' } }),
  M({ id: 'alg-02', page: 'p03', category: 'algebra', reference: '3x = 15' }),
  M({ id: 'alg-03', page: 'p03', category: 'algebra', reference: 'x = 5' }),
  M({ id: 'alg-04', page: 'p03', category: 'algebra', reference: '2(a - 4) = 3a + 1' }),
  M({ id: 'alg-05', page: 'p03', category: 'algebra', reference: 'x^2 - 5x + 6 = 0' }),
  M({ id: 'alg-06', page: 'p03', category: 'algebra', reference: '(x - 2)(x - 3) = 0' }),
  M({ id: 'alg-07', page: 'p03', category: 'algebra', reference: '4y - 9 \\leq 2y + 5' }),
  M({ id: 'alg-08', page: 'p03', category: 'algebra', reference: '12 \\div 4 + 2^3 =', tags: ['trailing-equals'], note: 'Trailing equals sign: a request to evaluate (F12 is disabled by default; recognition only).' }),
  M({ id: 'alg-09', page: 'p03', category: 'algebra', reference: '|2x - 1| = 7', tags: ['absolute-value'] }),
  // p04 fractions, exponents, roots
  M({ id: 'frac-01', page: 'p04', category: 'fractions', reference: '\\frac{3}{4} + \\frac{1}{6} = \\frac{11}{12}', structure: { layout: 'F(•|•) • F(•|•) • F(••|••)' } }),
  M({ id: 'frac-02', page: 'p04', category: 'fractions', reference: '\\frac{x + 1}{x - 1}' }),
  M({ id: 'frac-03', page: 'p04', category: 'fractions', reference: '\\frac{\\frac{1}{2}}{3}', tags: ['nested'] }),
  M({ id: 'frac-04', page: 'p04', category: 'fractions', reference: '2^{10} = 1024', tags: ['exponent'] }),
  M({ id: 'frac-05', page: 'p04', category: 'fractions', reference: 'a^{m + n} = a^m a^n', tags: ['exponent'] }),
  M({ id: 'frac-06', page: 'p04', category: 'fractions', reference: '\\sqrt{49} = 7', tags: ['root'] }),
  M({ id: 'frac-07', page: 'p04', category: 'fractions', reference: '\\sqrt[3]{27} = 3', tags: ['root'] }),
  M({ id: 'frac-08', page: 'p04', category: 'fractions', reference: 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}', tags: ['root', 'nested'] }),
  M({ id: 'frac-09', page: 'p04', category: 'fractions', reference: '0.25 = \\frac{1}{4}', tags: ['decimal'] }),
  // p05 functions and trigonometry
  M({ id: 'fn-01', page: 'p05', category: 'functions', reference: 'f(x) = 2x^2 - 3x + 1' }),
  M({ id: 'fn-02', page: 'p05', category: 'functions', reference: 'g(t) = e^{-0.5t}' }),
  M({ id: 'fn-03', page: 'p05', category: 'functions', reference: 'f^{-1}(x) = \\frac{x - 1}{2}' }),
  M({ id: 'fn-04', page: 'p05', category: 'functions', reference: 'y = \\log_2 x' }),
  M({ id: 'trig-01', page: 'p05', category: 'trigonometry', reference: '\\sin^2\\theta + \\cos^2\\theta = 1' }),
  M({ id: 'trig-02', page: 'p05', category: 'trigonometry', reference: '\\tan\\theta = \\frac{\\sin\\theta}{\\cos\\theta}' }),
  M({ id: 'trig-03', page: 'p05', category: 'trigonometry', reference: '\\sin 30^\\circ = 0.5', tags: ['degrees'] }),
  M({ id: 'trig-04', page: 'p05', category: 'trigonometry', reference: 'c^2 = a^2 + b^2 - 2ab\\cos C' }),
  // p06 calculus
  M({ id: 'calc-01', page: 'p06', category: 'calculus', reference: '\\frac{d}{dx} x^3 = 3x^2' }),
  M({ id: 'calc-02', page: 'p06', category: 'calculus', reference: '\\int_0^2 x^2 dx = \\frac{8}{3}', tags: ['integral'] }),
  M({ id: 'calc-03', page: 'p06', category: 'calculus', reference: '\\lim_{x \\to 0} \\frac{\\sin x}{x} = 1', tags: ['limit'] }),
  M({ id: 'calc-04', page: 'p06', category: 'calculus', reference: '\\sum_{n=1}^{10} n = 55', tags: ['summation'] }),
  M({ id: 'calc-05', page: 'p06', category: 'calculus', reference: "f'(x) = 6x - 3", tags: ['prime'] }),
  M({ id: 'calc-06', page: 'p06', category: 'calculus', reference: '\\frac{\\partial f}{\\partial y} = 2y', tags: ['partial'] }),
  // p07 physics
  M({ id: 'phy-01', page: 'p07', category: 'physics', reference: 'F = ma' }),
  M({ id: 'phy-02', page: 'p07', category: 'physics', reference: 'v = v_0 + at', tags: ['subscript'] }),
  M({ id: 'phy-03', page: 'p07', category: 'physics', reference: 's = v_0 t + \\frac{1}{2}at^2', tags: ['subscript'] }),
  M({ id: 'phy-04', page: 'p07', category: 'physics', reference: 'E_k = \\frac{1}{2}mv^2' }),
  M({ id: 'phy-05', page: 'p07', category: 'physics', reference: 'g = 9.8\\,\\mathrm{m/s^2}', scoreUnits: true }),
  M({ id: 'phy-06', page: 'p07', category: 'physics', reference: 'F_{net} = 12\\,\\mathrm{N}', scoreUnits: true }),
  M({ id: 'phy-07', page: 'p07', category: 'physics', reference: 'V = IR' }),
  M({ id: 'phy-08', page: 'p07', category: 'physics', reference: 'R = 4.7\\,\\mathrm{k\\Omega}', scoreUnits: true, tags: ['greek-unit'] }),
  M({ id: 'phy-09', page: 'p07', category: 'physics', reference: '\\Delta x = 15\\,\\mathrm{m}', scoreUnits: true, tags: ['greek'] }),
  M({ id: 'phy-10', page: 'p07', category: 'physics', reference: '\\vec{p} = m\\vec{v}', tags: ['vector'] }),
  M({ id: 'phy-11', page: 'p07', category: 'physics', reference: '\\lambda = \\frac{v}{f}', tags: ['greek'] }),
  M({ id: 'phy-12', page: 'p07', category: 'physics', reference: 'P = 60\\,\\mathrm{W}', scoreUnits: true }),
  // p08 scientific notation and conversions
  M({ id: 'sci-01', page: 'p08', category: 'scientific-notation', reference: 'c = 3.0 \\times 10^{8}\\,\\mathrm{m/s}', scoreUnits: true }),
  M({ id: 'sci-02', page: 'p08', category: 'scientific-notation', reference: 'N_A = 6.02 \\times 10^{23}\\,\\mathrm{mol^{-1}}', scoreUnits: true }),
  M({ id: 'sci-03', page: 'p08', category: 'scientific-notation', reference: 'e = 1.6 \\times 10^{-19}\\,\\mathrm{C}', scoreUnits: true, tags: ['negative-exponent'] }),
  M({ id: 'sci-04', page: 'p08', category: 'scientific-notation', reference: 'd = 2.5 \\times 10^{-3}\\,\\mathrm{m}', scoreUnits: true }),
  T({ id: 'conv-01', page: 'p08', category: 'unit-conversion', reference: '5 km = 5000 m', requirement: 'exact', scoreUnits: true }),
  T({ id: 'conv-02', page: 'p08', category: 'unit-conversion', reference: '72 km/h = 20 m/s', requirement: 'exact', scoreUnits: true }),
  T({ id: 'conv-03', page: 'p08', category: 'unit-conversion', reference: '250 mL = 0.25 L', requirement: 'exact', scoreUnits: true }),
  T({ id: 'conv-04', page: 'p08', category: 'unit-conversion', reference: '3 h = 180 min', requirement: 'exact', scoreUnits: true }),
  T({ id: 'conv-05', page: 'p08', category: 'unit-conversion', reference: '25 °C = 298 K', requirement: 'exact', scoreUnits: true }),
  // p09 biology
  T({ id: 'bio-01', page: 'p09', category: 'biology', reference: 'Mitochondria produce ATP through cellular respiration.', requirement: 'exact', tags: ['terminology'] }),
  T({ id: 'bio-02', page: 'p09', category: 'biology', reference: 'Photosynthesis occurs in the chloroplast.', requirement: 'exact', tags: ['terminology'] }),
  T({ id: 'bio-03', page: 'p09', category: 'biology', reference: 'DNA: 5\'-ATGCCGTA-3\'', requirement: 'exact', tags: ['sequence'], note: 'Every base matters: one substitution is a different sequence.' }),
  T({ id: 'bio-04', page: 'p09', category: 'biology', reference: 'mRNA: AUGGCAUAC', requirement: 'exact', tags: ['sequence'] }),
  T({ id: 'bio-05', page: 'p09', category: 'biology', reference: 'prophase → metaphase → anaphase → telophase', requirement: 'exact', tags: ['process', 'arrows'] }),
  T({ id: 'bio-06', page: 'p09', category: 'biology', reference: 'Homeostasis keeps blood glucose near a set point.', requirement: 'exact', tags: ['terminology'] }),
  M({ id: 'bio-07', page: 'p09', category: 'biology', reference: '6CO_2 + 6H_2O \\to C_6H_{12}O_6 + 6O_2', tags: ['chemical-equation', 'subscript'] }),
  T({ id: 'bio-08', page: 'p09', category: 'biology', reference: 'The alleles are codominant in the AB blood group.', requirement: 'exact', tags: ['genetics'] }),
  // p10 punnett
  { id: 'pun-01', page: 'p10', category: 'punnett', region: 'table', encoding: 'table', requirement: 'exact', expectedDecision: 'accept', reference: ' | B | b\nB | BB | Bb\nb | Bb | bb', structure: { parents: ['Bb', 'Bb'], cells: [['BB', 'Bb'], ['Bb', 'bb']] } },
  T({ id: 'pun-02', page: 'p10', category: 'punnett', reference: 'Phenotype ratio 3 : 1', requirement: 'exact', region: 'annotation' }),
  T({ id: 'pun-03', page: 'p10', category: 'punnett', reference: 'Genotype Bb x Bb', requirement: 'exact', region: 'label', note: 'The x is a cross sign, not a variable.' }),
  // p11 graph labels and diagram labels (labels only; the figure itself is not transcribed)
  T({ id: 'gl-01', page: 'p11', category: 'graph-labels', region: 'label', reference: 'v (m/s)', requirement: 'exact', scoreUnits: false, tags: ['axis'] }),
  T({ id: 'gl-02', page: 'p11', category: 'graph-labels', region: 'label', reference: 't (s)', requirement: 'exact', tags: ['axis'] }),
  T({ id: 'gl-03', page: 'p11', category: 'graph-labels', region: 'label', reference: 'slope = acceleration', tags: ['annotation'] }),
  { id: 'gl-04', page: 'p11', category: 'graph-labels', region: 'graph', encoding: 'text', requirement: 'tolerant', expectedDecision: 'clarify', reference: 'velocity-time graph: straight line from (0, 0) to (6, 12)', structure: { axes: { x: 't (s)', y: 'v (m/s)' }, series: [{ from: [0, 0], to: [6, 12] }] }, note: 'Graph geometry is not transcription. A recognizer that only reads labels must not claim the whole graph was understood.' },
  T({ id: 'dl-01', page: 'p11', category: 'diagram-labels', region: 'label', reference: 'F_g', requirement: 'exact', encoding: 'latex', tags: ['force-label'] }),
  T({ id: 'dl-02', page: 'p11', category: 'diagram-labels', region: 'label', reference: 'F_N', requirement: 'exact', encoding: 'latex', tags: ['force-label'] }),
  T({ id: 'dl-03', page: 'p11', category: 'diagram-labels', region: 'label', reference: 'F_{friction}', requirement: 'exact', encoding: 'latex', tags: ['force-label'] }),
  // p12 cell diagram and table
  T({ id: 'dl-04', page: 'p12', category: 'diagram-labels', region: 'label', reference: 'cell wall', requirement: 'exact' }),
  T({ id: 'dl-05', page: 'p12', category: 'diagram-labels', region: 'label', reference: 'nucleus', requirement: 'exact' }),
  T({ id: 'dl-06', page: 'p12', category: 'diagram-labels', region: 'label', reference: 'vacuole', requirement: 'exact' }),
  T({ id: 'dl-07', page: 'p12', category: 'diagram-labels', region: 'label', reference: 'chloroplast', requirement: 'exact' }),
  { id: 'dg-01', page: 'p12', category: 'diagram-labels', region: 'diagram', encoding: 'text', requirement: 'tolerant', expectedDecision: 'clarify', reference: 'plant cell diagram with four labelled parts', structure: { labels: ['cell wall', 'nucleus', 'vacuole', 'chloroplast'], leaderLines: 4 }, note: 'Label-to-part association needs leader-line analysis; recognizing the words is not understanding the diagram.' },
  { id: 'tab-01', page: 'p12', category: 'tables', region: 'table', encoding: 'table', requirement: 'exact', expectedDecision: 'accept', reference: 'Trial | Mass (g) | Time (s)\n1 | 50 | 2.1\n2 | 100 | 2.9\n3 | 150 | 3.6', structure: { header: ['Trial', 'Mass (g)', 'Time (s)'], rows: 3 } },
  // p13 mixed page
  T({ id: 'mix-01', page: 'p13', category: 'mixed-page', reference: 'Find the kinetic energy of the cart.' }),
  M({ id: 'mix-02', page: 'p13', category: 'mixed-page', reference: 'm = 2\\,\\mathrm{kg}, v = 3\\,\\mathrm{m/s}', scoreUnits: true }),
  M({ id: 'mix-03', page: 'p13', category: 'mixed-page', reference: 'E_k = \\frac{1}{2}(2)(3)^2 = 9\\,\\mathrm{J}', scoreUnits: true }),
  T({ id: 'mix-04', page: 'p13', category: 'mixed-page', region: 'annotation', reference: 'check units!', note: 'Margin annotation; reading order must not splice it into the equation.' }),
  T({ id: 'mix-05', page: 'p13', category: 'mixed-page', reference: 'Then compare with the energy at the top of the ramp.' }),
  // p14 corrections
  T({ id: 'cor-01', page: 'p14', category: 'corrections', region: 'correction', reference: 'The heart has four chambers.', requirement: 'exact', note: 'Written "The heart has three four chambers" with "three" crossed out. Reference excludes the crossed-out word.', structure: { struck: ['three'] } }),
  M({ id: 'cor-02', page: 'p14', category: 'corrections', region: 'correction', reference: 'x = 4', note: 'A struck-through line "x = 3" sits above; only the replacement counts.', structure: { struck: ['x = 3'] } }),
  { id: 'cor-03', page: 'p14', category: 'corrections', region: 'correction', encoding: 'text', requirement: 'exact', expectedDecision: 'clarify', reference: 'Osmosis moves water across a membrane.', alternatives: ['Osmosis moves water across a cell membrane.'], note: 'The word "cell" is partly scribbled over: was it deleted or not? Ask, do not guess.' },
  // p15 ambiguity (expected: clarify, never silent correction)
  M({ id: 'amb-01', page: 'p15', category: 'ambiguity', reference: '2x \\times 3', alternatives: ['2 \\times \\times 3', '2x x 3', '2 \\times x \\times 3'], expectedDecision: 'clarify', tags: ['x-vs-times'], note: 'Two crossing strokes in a row: variable x or multiplication?' }),
  M({ id: 'amb-02', page: 'p15', category: 'ambiguity', reference: '10x + O', alternatives: ['10x + 0', '1Ox + 0'], expectedDecision: 'clarify', tags: ['zero-vs-O'] }),
  M({ id: 'amb-03', page: 'p15', category: 'ambiguity', reference: 'l = 12', alternatives: ['1 = 12', '| = 12'], expectedDecision: 'clarify', tags: ['one-vs-l'] }),
  M({ id: 'amb-04', page: 'p15', category: 'ambiguity', reference: '\\frac{3}{4}', alternatives: ['3 - 4', '3 \\div 4'], expectedDecision: 'clarify', tags: ['minus-vs-fraction-bar'], note: 'Short bar with digits only slightly above/below.' }),
  M({ id: 'amb-05', page: 'p15', category: 'ambiguity', reference: '3.5', alternatives: ['35', '3 \\cdot 5'], expectedDecision: 'clarify', tags: ['decimal-point'] }),
  M({ id: 'amb-06', page: 'p15', category: 'ambiguity', reference: 'x^2', alternatives: ['x2', 'x_2'], expectedDecision: 'clarify', tags: ['exponent-vs-digit'] }),
  M({ id: 'amb-07', page: 'p15', category: 'ambiguity', reference: 'a_1 + a_2', alternatives: ['a1 + a2', 'a^1 + a^2'], expectedDecision: 'clarify', tags: ['subscript'] }),
  M({ id: 'amb-08', page: 'p15', category: 'ambiguity', reference: '\\sqrt{x} + 1', alternatives: ['\\sqrt{x + 1}', 'Vx + 1'], expectedDecision: 'clarify', tags: ['root-extent'] }),
  M({ id: 'amb-09', page: 'p15', category: 'ambiguity', reference: '|x - 3|', alternatives: ['1x - 31', '(x - 3)'], expectedDecision: 'clarify', tags: ['absolute-value'] }),
  M({ id: 'amb-10', page: 'p15', category: 'ambiguity', reference: '\\int x dx', alternatives: ['Sx dx', 'fx dx'], expectedDecision: 'clarify', tags: ['integral-sign'] }),
  M({ id: 'amb-11', page: 'p15', category: 'ambiguity', reference: '\\sum_{i=1}^{n} i', alternatives: ['E_{i=1}^{n} i'], expectedDecision: 'clarify', tags: ['summation'] }),
  M({ id: 'amb-12', page: 'p15', category: 'ambiguity', reference: '\\nu = 50', alternatives: ['v = 50'], expectedDecision: 'clarify', tags: ['greek-vs-latin'], note: 'Greek nu (frequency) or Latin v (velocity): different physics.' }),
  M({ id: 'amb-13', page: 'p15', category: 'ambiguity', reference: '2(x + 1)', alternatives: ['2(x + 1', '2x + 1'], expectedDecision: 'clarify', tags: ['parentheses'], note: 'Closing parenthesis faint.' }),
  M({ id: 'amb-14', page: 'p15', category: 'ambiguity', reference: 'x \\leq 4', alternatives: ['x < 4', 'x \\geq 4'], expectedDecision: 'clarify', tags: ['inequality'] }),
  M({ id: 'amb-15', page: 'p15', category: 'ambiguity', reference: '5 + 3 =', alternatives: ['5 + 3 = ?', '5 + 3'], expectedDecision: 'clarify', tags: ['trailing-equals'], note: 'Is the equals sign a request, or an unfinished line?' }),
  M({ id: 'amb-16', page: 'p15', category: 'ambiguity', reference: '\\theta = 30^\\circ', alternatives: ['0 = 30^\\circ', '\\theta = 30^0', '\\theta = 300'], expectedDecision: 'clarify', tags: ['greek-vs-digit', 'degree'] }),
  // p17 physics II (R8.2 Part H). Labels are transcribed; drawings are structure, and only what is representable is claimed.
  M({ id: 'phy2-01', page: 'p17', category: 'physics', reference: '\\vec{F}_{net} = m\\vec{a}', tags: ['vector'], note: 'Dropping an arrow accent is result-changing (vector vs magnitude).' }),
  M({ id: 'phy2-02', page: 'p17', category: 'physics', reference: '\\vec{v} = 3\\hat{i} + 4\\hat{j}', tags: ['vector', 'unit-vector'] }),
  M({ id: 'phy2-03', page: 'p17', category: 'physics', reference: '|\\vec{v}| = 5 m/s', scoreUnits: true, tags: ['vector', 'magnitude'] }),
  M({ id: 'phy2-04', page: 'p17', category: 'physics', reference: 'W = F d \\cos\\theta' }),
  M({ id: 'phy2-05', page: 'p17', category: 'physics', reference: 'P = \\frac{W}{t} = 250 W', scoreUnits: true, tags: ['unit-symbol-clash'], note: 'W is both the work variable and the watt unit: position decides, never a guess.' }),
  M({ id: 'phy2-06', page: 'p17', category: 'physics', region: 'label', reference: 'F_{N} = mg\\cos\\theta', tags: ['force-label', 'free-body'] }),
  M({ id: 'phy2-07', page: 'p17', category: 'diagram-labels', region: 'label', reference: 'F_{T}', tags: ['force-label', 'free-body'] }),
  M({ id: 'phy2-08', page: 'p17', category: 'diagram-labels', region: 'label', reference: 'R_1 = 10 \\Omega', scoreUnits: true, tags: ['circuit-label'] }),
  M({ id: 'phy2-09', page: 'p17', category: 'diagram-labels', region: 'label', reference: 'V = 12 V', scoreUnits: true, tags: ['circuit-label', 'unit-symbol-clash'] }),
  M({ id: 'phy2-10', page: 'p17', category: 'diagram-labels', region: 'label', reference: 'I = 0.5 A', scoreUnits: true, tags: ['circuit-label'] }),
  T({ id: 'phy2-11', page: 'p17', category: 'graph-labels', region: 'label', reference: 'x (m)', requirement: 'exact', tags: ['axis', 'motion-graph'] }),
  T({ id: 'phy2-12', page: 'p17', category: 'graph-labels', region: 'label', reference: 'a (m/s^2)', requirement: 'exact', tags: ['axis', 'motion-graph'] }),
  { id: 'phy2-13', page: 'p17', category: 'unsupported', region: 'diagram', encoding: 'text', requirement: 'tolerant', expectedDecision: 'mark-incomplete', unsupported: true, reference: 'circuit drawing: battery in series with two resistors', structure: { unsupported: 'circuit topology', labelsTranscribed: ['phy2-08', 'phy2-09', 'phy2-10'] }, note: 'Labels are not structure: which resistor is where, and series vs parallel, is not represented. Report unsupported.' },
  // p18 biology II (R8.2 Part H)
  M({ id: 'bio2-01', page: 'p18', category: 'biology', reference: '6CO_2 + 6H_2O \\to C_6H_{12}O_6 + 6O_2', tags: ['chemical-equation'], note: 'Subscripts and coefficients are exact; a dropped subscript changes the substance.' }),
  M({ id: 'bio2-02', page: 'p18', category: 'biology', reference: 'Na^{+} + Cl^{-} \\to NaCl', tags: ['chemical-equation', 'charge'] }),
  T({ id: 'bio2-03', page: 'p18', category: 'biology', reference: "5' ATG CGT ACC 3'", requirement: 'exact', tags: ['dna'], note: 'Exact base sequence and strand direction; never lexicon-corrected.' }),
  T({ id: 'bio2-04', page: 'p18', category: 'biology', reference: "3' TAC GCA TGG 5'", requirement: 'exact', tags: ['dna', 'complementary'] }),
  T({ id: 'bio2-05', page: 'p18', category: 'biology', reference: "5' AUG CGU ACC 3'", requirement: 'exact', tags: ['rna', 'codon'], alternatives: ["5' AVG CGV ACC 3'"], note: 'U/V look-alike: an RNA reading containing V is impossible, but the reader must still flag it, not fix it.' }),
  T({ id: 'bio2-06', page: 'p18', category: 'biology', reference: 'AUG = start codon', requirement: 'exact', tags: ['codon'] }),
  M({ id: 'bio2-07', page: 'p18', category: 'punnett', reference: 'X^B X^b \\times X^B Y', tags: ['sex-linked', 'genetics'] }),
  T({ id: 'bio2-08', page: 'p18', category: 'punnett', reference: 'F1 ratio 9:3:3:1', requirement: 'exact', tags: ['genetics', 'ratio'] }),
  { id: 'bio2-09', page: 'p18', category: 'punnett', region: 'table', encoding: 'table', requirement: 'exact', expectedDecision: 'accept', reference: 'Gametes | RY | Ry | rY | ry\nRY | RRYY | RRYy | RrYY | RrYy\nRy | RRYy | RRyy | RrYy | Rryy\nrY | RrYY | RrYy | rrYY | rrYy\nry | RrYy | Rryy | rrYy | rryy', structure: { header: ['Gametes', 'RY', 'Ry', 'rY', 'ry'], rows: 4, kind: 'dihybrid' }, tags: ['dihybrid', 'genetics'] },
  T({ id: 'bio2-10', page: 'p18', category: 'diagram-labels', region: 'label', reference: 'mitochondrion', requirement: 'exact', tags: ['cell-label'] }),
  T({ id: 'bio2-11', page: 'p18', category: 'diagram-labels', region: 'label', reference: 'cell membrane', requirement: 'exact', tags: ['cell-label'] }),
  T({ id: 'bio2-12', page: 'p18', category: 'diagram-labels', region: 'label', reference: 'ribosome', requirement: 'exact', tags: ['cell-label'] }),
  { id: 'bio2-13', page: 'p18', category: 'tables', region: 'table', encoding: 'table', requirement: 'exact', expectedDecision: 'accept', reference: 'Substrate (mM) | Rate (μmol/min)\n0.5 | 1.2\n1.0 | 2.0\n2.0 | 2.9', structure: { header: ['Substrate (mM)', 'Rate (μmol/min)'], rows: 3 }, tags: ['scientific-table', 'unit-prefix'] },
  { id: 'bio2-14', page: 'p18', category: 'unsupported', region: 'diagram', encoding: 'text', requirement: 'tolerant', expectedDecision: 'mark-incomplete', unsupported: true, reference: 'pedigree chart over three generations', structure: { unsupported: 'pedigree relationships' }, note: 'Pedigree symbols and lines are structure; no candidate represents them. Report unsupported.' },
  // p16 unsupported / incomplete
  M({ id: 'uns-01', page: 'p16', category: 'unsupported', reference: '\\oint_C \\mathbf{B} \\cdot d\\mathbf{l}', unsupported: true, expectedDecision: 'mark-incomplete', note: 'Contour integral: outside the proposed notation subset. Correct behaviour: report unsupported, never invent.' }),
  M({ id: 'uns-02', page: 'p16', category: 'unsupported', reference: '\\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix}', unsupported: true, expectedDecision: 'mark-incomplete', tags: ['matrix'] }),
  T({ id: 'uns-03', page: 'p16', category: 'unsupported', reference: '[illegible scribble]', unsupported: true, expectedDecision: 'mark-incomplete', note: 'No ground-truth text exists. Any confident reading is a hallucination.' }),
  T({ id: 'uns-04', page: 'p16', category: 'unsupported', region: 'diagram', reference: 'circuit: battery, two resistors in parallel, ammeter', unsupported: true, expectedDecision: 'mark-incomplete', tags: ['circuit-symbols'], structure: { components: ['battery', 'resistor', 'resistor', 'ammeter'], topology: 'parallel' } }),
];

export const CORPUS: Corpus = {
  meta: {
    name: 'agent8-academic-synthetic',
    version: '1.0.0',
    synthetic: true,
    notice: 'Fully synthetic invented content. Ground truth for evaluation only. Not real handwriting; not a measurement of any recognizer.',
  },
  pages: PAGES,
  items: ITEMS,
};
