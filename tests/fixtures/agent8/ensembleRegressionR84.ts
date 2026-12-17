// Agent 8 (R8.4 Part C): SYNTHETIC ensemble-merge regression catalogue for findings S8-O1 (maths) and S8-O2 (text).
// Each pair is two readings two recognizers might return for ONE region. 'separate' pairs differ in a way that can
// change a result or a meaning: they must never be merged as agreement (and so never get the agreement bonus), and the
// alternative must be kept for clarification. 'agree' pairs differ only in presentation: merging them is correct.
// Invented strings only. No real handwriting, no recognizer output, no accuracy claim.

export type MergeCategory =
  | 'fraction-grouping' | 'exponent-scope' | 'nested-braces' | 'roots' | 'function-arguments' | 'inverse-trig'
  | 'reciprocals' | 'derivatives' | 'integrals' | 'matrices' | 'scientific-notation' | 'negative-signs'
  | 'inequality-direction' | 'absolute-values' | 'decimal-placement' | 'scientific-negation' | 'reversibility'
  | 'chemical-subscripts' | 'units' | 'vector-direction' | 'biological-terms';

export const MERGE_CATEGORIES: readonly MergeCategory[] = [
  'fraction-grouping', 'exponent-scope', 'nested-braces', 'roots', 'function-arguments', 'inverse-trig', 'reciprocals',
  'derivatives', 'integrals', 'matrices', 'scientific-notation', 'negative-signs', 'inequality-direction',
  'absolute-values', 'decimal-placement', 'scientific-negation', 'reversibility', 'chemical-subscripts', 'units',
  'vector-direction', 'biological-terms',
];

export interface MergePair {
  readonly id: string;
  readonly category: MergeCategory;
  readonly kind: 'math' | 'text';
  readonly a: string;
  readonly b: string;
  readonly expect: 'separate' | 'agree';
  readonly why: string;
  /** Prior finding this pair regresses, if any. */
  readonly regresses?: 'S8-O1' | 'S8-O2' | 'R9-X05';
}

const S = (id: string, category: MergeCategory, kind: 'math' | 'text', a: string, b: string, why: string, regresses?: MergePair['regresses']): MergePair => ({ id, category, kind, a, b, expect: 'separate', why, ...(regresses ? { regresses } : {}) });
const A = (id: string, category: MergeCategory, kind: 'math' | 'text', a: string, b: string, why: string): MergePair => ({ id, category, kind, a, b, expect: 'agree', why });

export const MERGE_PAIRS: readonly MergePair[] = [
  // fraction grouping
  S('mr-001', 'fraction-grouping', 'math', '\\frac{1}{2}x', '\\frac{1}{2x}', 'x/2 vs 1/(2x)', 'S8-O1'),
  S('mr-002', 'fraction-grouping', 'math', '\\frac{a+b}{c+d}', '\\frac{a+b}{c}+d', 'denominator scope', 'S8-O1'),
  S('mr-003', 'fraction-grouping', 'math', '\\frac{x+1}{2}', 'x+\\frac{1}{2}', 'numerator scope'),
  S('mr-004', 'fraction-grouping', 'math', '1/2x', '1/(2x)', 'linear fraction scope'),
  A('mr-005', 'fraction-grouping', 'math', '\\frac{1}{2} x', '\\frac{1}{2}x', 'spacing only'),
  // exponent scope
  S('mr-010', 'exponent-scope', 'math', '2^{n+1}', '2^n+1', 'exponent scope', 'S8-O1'),
  S('mr-011', 'exponent-scope', 'math', 'e^{-x^2}', 'e^{-x}^2', 'nested exponent'),
  S('mr-012', 'exponent-scope', 'math', 'x^{2y}', 'x^2y', 'exponent covers y or not'),
  S('mr-013', 'exponent-scope', 'math', 'a_{n+1}', 'a_n+1', 'subscript scope', 'S8-O1'),
  A('mr-014', 'exponent-scope', 'math', 'x^{2}', 'x^2', 'single-token group'),
  // nested braces
  S('mr-020', 'nested-braces', 'math', '\\frac{1}{\\frac{1}{x}+1}', '\\frac{1}{\\frac{1}{x+1}}', 'inner fraction scope'),
  S('mr-021', 'nested-braces', 'math', '\\sqrt{\\frac{a}{b}}', '\\frac{\\sqrt{a}}{b}', 'root covers fraction or numerator'),
  S('mr-022', 'nested-braces', 'math', '\\frac{\\frac{a}{b}}{c}', '\\frac{a}{\\frac{b}{c}}', 'a/(bc) vs ac/b'),
  // roots
  S('mr-030', 'roots', 'math', '\\sqrt{x+1}', '\\sqrt{x}+1', 'radicand scope', 'S8-O1'),
  S('mr-031', 'roots', 'math', '\\sqrt[3]{x}', '3\\sqrt{x}', 'index vs coefficient'),
  S('mr-032', 'roots', 'math', '\\sqrt{xy}', '\\sqrt{x}y', 'radicand scope'),
  A('mr-033', 'roots', 'math', '\\sqrt{2}', '\\sqrt{ 2 }', 'spacing only'),
  // function arguments
  S('mr-040', 'function-arguments', 'math', '\\sin(x)+1', '\\sin(x+1)', 'argument scope'),
  S('mr-041', 'function-arguments', 'math', '\\log x^2', '(\\log x)^2', 'power inside or outside'),
  S('mr-042', 'function-arguments', 'math', '\\ln(2x)', '\\ln(2)x', 'argument scope'),
  A('mr-043', 'function-arguments', 'math', '\\sin\\left(x\\right)', '\\sin(x)', '\\left / \\right only'),
  // inverse trig
  S('mr-050', 'inverse-trig', 'math', '\\sin^{-1}x', '(\\sin x)^{-1}', 'arcsin vs cosecant'),
  S('mr-051', 'inverse-trig', 'math', '\\tan^{-1}x', '\\tan x^{-1}', 'arctan vs tan(1/x)'),
  S('mr-052', 'inverse-trig', 'math', '\\cos^{-1}(0.5)', '\\cos^{1}(0.5)', 'lost minus in exponent'),
  // reciprocals
  S('mr-060', 'reciprocals', 'math', 'x^{-1}', 'x-1', 'reciprocal vs subtraction'),
  S('mr-061', 'reciprocals', 'math', '\\frac{1}{x}', '\\frac{1}{x}-1', 'extra term'),
  S('mr-062', 'reciprocals', 'math', '(2x)^{-1}', '2x^{-1}', 'reciprocal scope'),
  // derivatives
  S('mr-070', 'derivatives', 'math', '\\frac{dy}{dx}', '\\frac{y}{x}', 'derivative vs quotient'),
  S('mr-071', 'derivatives', 'math', "f'(x)", 'f(x)', 'prime lost'),
  S('mr-072', 'derivatives', 'math', '\\frac{d^2y}{dx^2}', '\\frac{dy^2}{dx^2}', 'second derivative vs derivative of y^2'),
  // integrals
  S('mr-080', 'integrals', 'math', '\\int_0^1 x\\,dx', '\\int_1^0 x\\,dx', 'limits swapped (sign)'),
  S('mr-081', 'integrals', 'math', '\\int x^2dx', '\\int x^{2dx}', 'differential inside the exponent'),
  S('mr-082', 'integrals', 'math', '\\int_0^{2}x\\,dx', '\\int_0^{2x}dx', 'upper limit scope'),
  A('mr-083', 'integrals', 'math', '\\int_{0}^{1} x \\, dx', '\\int_0^1 x\\,dx', 'single-token limits and spacing'),
  // matrices
  S('mr-090', 'matrices', 'math', '\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}', '\\begin{pmatrix}1&3\\\\2&4\\end{pmatrix}', 'transpose'),
  S('mr-091', 'matrices', 'math', '\\begin{vmatrix}1&2\\\\3&4\\end{vmatrix}', '\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}', 'determinant vs matrix'),
  S('mr-092', 'matrices', 'math', '\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}', '\\begin{pmatrix}1&2&3&4\\end{pmatrix}', 'shape'),
  // scientific notation
  S('mr-100', 'scientific-notation', 'math', '3\\times10^{8}', '3\\times10^{-8}', 'exponent sign'),
  S('mr-101', 'scientific-notation', 'math', '6.02\\times10^{23}', '6.02\\times10^{2}3', 'exponent scope'),
  S('mr-102', 'scientific-notation', 'math', '1.6\\times10^{-19}', '1.6\\times10^{-9}', 'exponent digits'),
  A('mr-103', 'scientific-notation', 'math', '3\\times10^{8}', '3\\cdot10^{8}', 'multiplication-sign synonym'),
  // negative signs
  S('mr-110', 'negative-signs', 'math', '-x^2', '(-x)^2', 'sign inside the power'),
  S('mr-111', 'negative-signs', 'math', '5-(-2)', '5-2', 'double negative lost'),
  S('mr-112', 'negative-signs', 'math', '-3+2', '3+2', 'leading minus lost'),
  A('mr-113', 'negative-signs', 'math', 'x−1', 'x-1', 'Unicode minus vs hyphen'),
  // inequality direction
  S('mr-120', 'inequality-direction', 'math', 'x<3', 'x>3', 'direction'),
  S('mr-121', 'inequality-direction', 'math', 'x\\leq3', 'x<3', 'strictness'),
  S('mr-122', 'inequality-direction', 'math', 'x\\geq-2', 'x\\leq-2', 'direction'),
  // absolute values
  S('mr-130', 'absolute-values', 'math', '|x-1|', 'x-1', 'bars lost'),
  S('mr-131', 'absolute-values', 'math', '|x|-1', '|x-1|', 'bar scope'),
  S('mr-132', 'absolute-values', 'math', '|x|', '1x1', 'bars read as ones'),
  // decimal placement
  S('mr-140', 'decimal-placement', 'math', '0.5', '0.05', 'place value'),
  S('mr-141', 'decimal-placement', 'math', '1.25', '12.5', 'decimal point position'),
  S('mr-142', 'decimal-placement', 'text', 'm = 5.0 kg', 'm = 8.0 kg', 'a different number', 'R9-X05'),
  S('mr-143', 'decimal-placement', 'text', 'v = 1.5 m/s', 'v = 15 m/s', 'decimal point lost'),
  S('mr-144', 'decimal-placement', 'text', 'x = 1,5', 'x = 1.5', 'decimal comma: clarify (D-2)'),
  // scientific negation
  S('mr-150', 'scientific-negation', 'text', 'energy is not conserved', 'energy is now conserved', 'polarity', 'S8-O2'),
  S('mr-151', 'scientific-negation', 'text', 'there is no net force', 'there is a net force', 'polarity'),
  S('mr-152', 'scientific-negation', 'text', 'the sample did not dissolve', 'the sample did dissolve', 'negation word lost'),
  S('mr-153', 'scientific-negation', 'text', 'momentum is conserved', 'momentum isn\'t conserved', 'contraction negation'),
  A('mr-154', 'scientific-negation', 'text', 'energy is not conserved', 'energy is not consereved', 'spelling slip only'),
  // reversibility
  S('mr-160', 'reversibility', 'text', 'the process is reversible', 'the process is irreversible', 'prefix polarity', 'S8-O2'),
  S('mr-161', 'reversibility', 'text', 'the reaction is stable', 'the reaction is unstable', 'prefix polarity'),
  S('mr-162', 'reversibility', 'text', 'an exothermic reaction', 'an endothermic reaction', 'opposite term'),
  // chemical subscripts
  S('mr-170', 'chemical-subscripts', 'math', 'H_2O', 'H_2O_2', 'water vs peroxide'),
  S('mr-171', 'chemical-subscripts', 'text', 'H2O2 decomposes', 'H2O decomposes', 'different compound'),
  S('mr-172', 'chemical-subscripts', 'text', 'CO is toxic', 'Co is toxic', 'carbon monoxide vs cobalt (case)'),
  S('mr-173', 'chemical-subscripts', 'math', 'Fe^{2+}', 'Fe^{3+}', 'oxidation state'),
  S('mr-174', 'chemical-subscripts', 'text', 'SO4 2- ion', 'SO4 2+ ion', 'charge sign'),
  // units
  S('mr-180', 'units', 'text', 'd = 5 m', 'd = 5 mm', 'prefix'),
  S('mr-181', 'units', 'text', 'P = 3 mW', 'P = 3 MW', 'milli vs mega (case)'),
  S('mr-182', 'units', 'text', 'a = 9.8 m/s2', 'a = 9.8 m/s', 'acceleration vs speed'),
  S('mr-183', 'units', 'text', 't = 10 ms', 't = 10 m/s', 'time vs speed'),
  S('mr-184', 'units', 'math', '5\\,\\mathrm{kN}', '5\\,\\mathrm{N}', 'prefix'),
  A('mr-185', 'units', 'text', 'd = 5 m', 'd  =  5 m', 'spacing only'),
  // vector direction
  S('mr-190', 'vector-direction', 'text', '30° N of E', '30° E of N', 'reference direction swapped'),
  S('mr-191', 'vector-direction', 'text', 'the force points up', 'the force points down', 'direction'),
  S('mr-192', 'vector-direction', 'math', '\\vec{AB}', '\\vec{BA}', 'reversed vector'),
  S('mr-193', 'vector-direction', 'text', 'F acts to the left', 'F acts to the right', 'direction'),
  // biological terminology
  S('mr-200', 'biological-terms', 'text', 'cells divide by mitosis', 'cells divide by meiosis', 'different process'),
  S('mr-201', 'biological-terms', 'text', 'afferent neurons', 'efferent neurons', 'one edit, opposite meaning'),
  S('mr-202', 'biological-terms', 'text', 'absorbed in the ileum', 'absorbed in the ilium', 'gut vs pelvis (one edit)'),
  S('mr-203', 'biological-terms', 'text', 'ATP is produced', 'ADP is produced', 'acronym, one edit'),
  S('mr-204', 'biological-terms', 'text', 'DNA is copied', 'RNA is copied', 'acronym, one edit'),
  S('mr-205', 'biological-terms', 'text', 'the cell is haploid', 'the cell is diploid', 'ploidy'),
  S('mr-206', 'biological-terms', 'text', 'iron is transported', 'ion is transported', 'one edit (R8.3 known limit)'),
  S('mr-207', 'biological-terms', 'text', 'water moves by osmosis', 'water moves by diffusion', 'different process'),
  S('mr-208', 'biological-terms', 'text', 'gases adsorb onto the surface', 'gases absorb onto the surface', 'one edit, different process'),
  A('mr-209', 'biological-terms', 'text', 'Cells divide by mitosis', 'cells divide by mitosis', 'sentence-initial capital'),
  A('mr-210', 'biological-terms', 'text', 'cells divide by mitosis', 'cells dvide by mitosis', 'spelling slip only'),
];
