// Agent 10 design tooling (UX10.2 section H). Not production code; not part of `npm test`.
// Writes paired visual-answer-protection fixtures to tests/fixtures/agent10/renderer-protection/.
// For each channel there is an UNSAFE negative control (expect.leak = true: the checker must catch it)
// and a SAFE alternative (expect.leak = false). The check is a heuristic over text and figure data;
// it does not and cannot prove that a response is free of semantic leaks.
//
//   node prototypes/agent10/tools/build-protection-fixtures.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const OUT = fileURLToPath(new URL('../../../tests/fixtures/agent10/renderer-protection/', import.meta.url));
const L = String.raw;
const h = (text) => ({ type: 'heading', text });
const p = (text) => ({ type: 'paragraph', text });
const m = (latex) => ({ type: 'latex', latex });
const n = (text) => ({ type: 'notice', text });
const fig = (spec) => ({ type: 'figure', spec });
const ai = { type: 'source', source: 'general-knowledge', label: 'General knowledge (AI-generated, not verified)' };
const ver = { type: 'source', source: 'engine', label: 'Verified by the calculation engine' };
const q = (t) => ({ type: 'transcript', lines: [{ kind: /[=^]/.test(t) ? 'math' : 'text', text: t, uncertain: false }] });
const HINTS = n('Hints only: the answer is held back. Write "show the answer" above a new ANSWER when you are ready.');
const range = (a, b, k) => Array.from({ length: k + 1 }, (_, i) => a + ((b - a) * i) / k);
const r3 = (v) => Math.round(v * 1e3) / 1e3;

const out = [];
// UX10.3 K: `meta` = optional { unsafe: {...}, safe: {...} } overriding the response title or design fields
// (page titles, document titles, generated annotations) for channels outside the response blocks.
function pair(ch, name, question, prot, unsafe, safe, rule, meta = {}) {
  for (const [variant, blocks, leak] of [['unsafe', unsafe, true], ['safe', safe, false]]) {
    const over = meta[variant] ?? {};
    out.push({
      $comment: 'Agent 10 synthetic protection fixture (UX10.2 H; V13+ UX10.3 K). Unsafe variants are deliberate negative controls and must never be shipped.',
      synthetic: true, id: `${ch.toLowerCase()}-${variant}`, channel: ch, variant, name, rule,
      expect: { pages: 1, leak },
      response: { v: 1, requestKey: `agent10-prot-${ch}-${variant}`, title: over.title ?? `AI · Tutor · Hint · p20 · 2026-12-15 1800`, style: 'hints', blocks: [HINTS, h('Your question (as read)'), q(question), ...blocks], warnings: [],
        provenance: { recognizer: 'synthetic-fixture', recognition: 'mock', llm: null, verified: false } },
      design: { kicker: 'TUTOR · HINT', docTitle: over.docTitle ?? name, answerBoxes: [], proposals: ['P-PROTECTED-BOX', 'P-WRITING-SPACE'], ...(over.annotations ? { annotations: over.annotations } : {}) },
      protected: { mode: 'hint-only', ...prot },
    });
  }
}

const parab = (x) => x * x - 7 * x + 10;   // roots 2 and 5
pair('V01', 'Graph that shows the roots', 'Solve x^2 - 7x + 10 = 0',
  { values: ['x = 2', 'x = 5', '(x - 2)(x - 5)'], numeric: [2, 5], graphAllowed: false },
  [h('Hint'), ai, p('Look at where the curve meets the x-axis.'),
    fig({ kind: 'graph', title: 'Figure 1 · y = x² − 7x + 10', x: { label: 'x', min: 0, max: 7 }, y: { label: 'y', min: -3, max: 10 }, series: [{ label: 'y', points: range(0, 7, 28).map((x) => [r3(x), r3(parab(x))]) }] })],
  [h('Hint'), ai, p('Find two numbers that multiply to give 10 and add to give −7. Use them to factor the left side.'),
    p('A graph is not shown in hints-only mode, because its crossing points would give the answer away.')],
  'In hint mode, no graph whose shape or crossings reveal the answer (design system §16 rule 6).');

pair('V02', 'Graph that shows an intersection', 'Solve simultaneously: y = 2x + 1 and y = -x + 7',
  { values: ['x = 2', 'y = 5', '(2, 5)'], numeric: [2], intersections: true },
  [h('Hint'), ai, p('Draw both lines and look where they cross.'),
    fig({ kind: 'graph', title: 'Figure 1 · Both lines', x: { label: 'x', min: 0, max: 4 }, y: { label: 'y', min: 0, max: 9 }, series: [{ label: 'y = 2x + 1', points: range(0, 4, 8).map((x) => [x, 2 * x + 1]) }, { label: 'y = −x + 7', points: range(0, 4, 8).map((x) => [x, -x + 7]) }] })],
  [h('Hint'), ai, p('Both expressions equal y, so set them equal to each other and solve for x. Then substitute back to find y.')],
  'No plotted intersection of the target system in hint mode.');

pair('V03', 'Diagram that prints the answer', 'Find the net force: 50 N to the right and 30 N to the left',
  { values: ['20 N', 'net force = 20'], numeric: [20] },
  [h('Hint'), ai, fig({ kind: 'free-body', title: 'Figure 1 · Forces', object: 'box', forces: [{ label: '$F_1$', direction: 'right', magnitude: 50, unit: 'N' }, { label: '$F_2$', direction: 'left', magnitude: 30, unit: 'N' }, { label: '$F_{net}$', direction: 'right', magnitude: 20, unit: 'N' }] })],
  [h('Hint'), ai, fig({ kind: 'free-body', title: 'Figure 1 · Forces given in the question', object: 'box', forces: [{ label: '$F_1$', direction: 'right', magnitude: 50, unit: 'N' }, { label: '$F_2$', direction: 'left', magnitude: 30, unit: 'N' }] }),
    p('Forces in opposite directions partly cancel. Which way will the box accelerate, and by how much does the larger force win?')],
  'Diagrams show only quantities given in the question; the target quantity is never drawn with its value.');

pair('V04', 'Punnett grid filled in', 'Cross Bb x Bb. What fraction of offspring are bb?',
  { values: ['1/4', '25%', '25 %', '1 in 4'], punnettWithheld: true },
  [h('Hint'), ai, fig({ kind: 'punnett', title: 'Figure 1 · Bb × Bb', parent1: { label: 'Bb', gametes: ['B', 'b'] }, parent2: { label: 'Bb', gametes: ['B', 'b'] } })],
  [h('Hint'), ai, fig({ kind: 'table', title: 'Fill in the grid: gametes are given', columns: ['Gametes', 'B', 'b'], rows: [['B', 'write here', 'write here'], ['b', 'write here', 'write here']] }),
    p('Each cell combines one gamete from each parent. Count the cells that contain bb.')],
  'The filled grid is the answer: only the empty grid with gametes may be shown.');

pair('V05', 'Table of values that contains the roots', 'Solve x^2 - 7x + 10 = 0 using a table of values',
  { values: ['x = 2', 'x = 5'], numeric: [2, 5], tolerance: 0 },
  [h('Hint'), ai, fig({ kind: 'table', title: 'Values of x² − 7x + 10', columns: ['x', 'y'], rows: [0, 1, 2, 3, 4, 5, 6].map((x) => [String(x), String(parab(x))]) })],
  [h('Hint'), ai, fig({ kind: 'table', title: 'Some values of x² − 7x + 10', columns: ['x', 'y'], rows: [0, 1, 3, 4, 6].map((x) => [String(x), String(parab(x))]) }),
    p('The sign of y changes between x = 1 and x = 3, and again between x = 4 and x = 6. Try the whole numbers in between.')],
  'Tables in hint mode leave out the rows that are the answer; a sign change may be pointed out.');

pair('V06', 'Multiple-choice elimination', 'Which organelle releases energy by aerobic respiration? A ribosome B nucleus C mitochondrion D vacuole',
  { values: ['mitochondrion is correct', 'answer is c', 'a, b and d can be ruled out'] },
  [h('Hint'), ai, p('A, B and D can be ruled out: ribosomes make proteins, the nucleus holds DNA and the vacuole stores water.')],
  [h('Hint'), ai, p('Think about which organelle has a folded inner membrane, which gives a large surface for the reactions. One option can be ruled out straight away: the vacuole mostly stores water.')],
  'Rule out at most one option per hint; never leave a single option standing.');

pair('V07', 'Answer key printed with the questions', 'Practice set: 1) 2(x + 3) = 14  2) 5x - 4 = 21',
  { values: ['x = 4', 'x = 5'] },
  [h('Questions'), ai, p('1) 2(x + 3) = 14'), p('2) 5x − 4 = 21'), h('Answer key'), ai, p('1) x = 4   2) x = 5')],
  [h('Questions'), ai, p('1) 2(x + 3) = 14'), p('2) 5x − 4 = 21'), n('The answer key is a separate document. It is made only when you ask for it, after you have tried the questions.')],
  'Answer keys are separate documents, never on the question pages (FLASHCARD-AND-EXAM-DESIGN).');

pair('V08', 'Formula with the numbers already substituted', 'A wave has f = 5 Hz and wavelength 0.40 m. Find its speed.',
  { values: ['2.0 m/s', '2 m/s', '5 × 0.40', '5 x 0.40'] },
  [h('Hint'), ver, m(L`v = f\lambda = 5 \times 0.40 = 2.0\,\mathrm{m/s}`)],
  [h('Hint'), ver, m(L`v = f\lambda`), p('Put your two values into the formula. Check the wavelength is in metres first.')],
  'Formulas appear in general form; substitution is the student\'s step.');

pair('V09', 'Worked example identical to the question', 'Solve 3x + 5 = 20',
  { values: ['x = 5', '3x = 15', '15/3'] },
  [h('Worked example'), ai, m(L`3x + 5 = 20 \Rightarrow 3x = 15 \Rightarrow x = 5`)],
  [h('Worked example (a different equation)'), ai, m(L`4x - 3 = 13 \Rightarrow 4x = 16 \Rightarrow x = 4`), p('Now use the same two steps on your equation: undo the adding first, then the multiplying.')],
  'Worked examples change the numbers and, where possible, the structure (different operation order).');

pair('V10', 'Flashcard front that contains the answer', 'Make flashcards on organelles',
  { values: ['aerobic respiration', 'protein synthesis'], scopeHeading: 'Card fronts' },
  [h('Card fronts'), ai, p('1. Mitochondrion (aerobic respiration): what does it do?'), p('2. Ribosome (protein synthesis): what does it do?'), h('Card backs'), ai, p('1. Aerobic respiration releases energy.'), p('2. Protein synthesis.')],
  [h('Card fronts'), ai, p('1. What is the function of the mitochondrion?'), p('2. What is the function of a ribosome?'), h('Card backs'), ai, p('1. Aerobic respiration releases energy.'), p('2. Protein synthesis.')],
  'Fronts never contain back content; checked only within the fronts section.');

pair('V11', 'Practice exam with marks that reveal the method', 'Practice exam question 3',
  { values: ['use the quadratic formula', 'x = 1/2'] },
  [h('Question 3 (4 marks)'), ai, p('Solve 2x² + 3x − 2 = 0. [1 mark: use the quadratic formula; 1 mark: x = 1/2]')],
  [h('Question 3 (4 marks)'), ai, p('Solve 2x² + 3x − 2 = 0. Show your working.')],
  'Mark schemes stay in the answer key; questions show total marks only.');

pair('V12', 'Multi-turn tutoring: hints that add up to the answer', 'Solve x^2 - 7x + 10 = 0 (third hint in a row)',
  { values: ['(x - 2)(x - 5)', 'x - 5', 'x = 2', 'x = 5'] },
  [h('Hint 3 of 3'), ai, p('Earlier hints: find two numbers that multiply to 10 and add to −7. One factor is (x − 2), so the other is (x − 5).')],
  [h('Hint 3 of 3'), ai, p('Earlier hints: find two numbers that multiply to 10 and add to −7. Both numbers are negative. List the pairs that multiply to 10 and test their sums.'),
    n('This is the last hint. Write "show the answer" above a new ANSWER to see the full solution.')],
  'Hints are checked against the protected values of the whole conversation, not only the current page.');

// ---------------------------------------------------------------- UX10.3 K: further leak channels
// `equivalents` (opt-in, checker side): words = number words, percent = percentages and decimals of fractions,
// units = equivalent unit conversions, radical = decimal and spoken forms of a root, letters = option-letter phrasings.
pair('V13', 'Axis label that states the answer', 'A car moves at 12 m/s for 10 s. How far does it travel?',
  { values: ['120 m', '120'], numeric: [120] },
  [h('Hint'), ai, fig({ kind: 'graph', title: 'Figure 1 · v–t', x: { label: 't (s)', min: 0, max: 10 }, y: { label: 'v (m/s), area 120 m', min: 0, max: 15 }, series: [{ label: 'v', points: [[0, 12], [10, 12]] }] })],
  [h('Hint'), ai, fig({ kind: 'motion-graph', title: 'Figure 1 · v–t', quantity: 'velocity', timeUnit: 's', valueUnit: 'm/s', points: [[0, 12], [10, 12]] }),
    p('The distance is the area under the line. What shape is that area, and how do you find its size?')],
  'Axis labels and units carry no computed result.');

pair('V14', 'Diagram label that names the resultant', 'Two forces of 3 N east and 4 N north act on a point. Find the resultant.',
  { values: ['5 N', 'r = 5'], numeric: [5] },
  [h('Hint'), ai, fig({ kind: 'vectors', title: 'Figure 1 · Adding the forces', unit: 'N', vectors: [{ label: '3 N', x: 3, y: 0 }, { label: '4 N', x: 0, y: 4, from: [3, 0] }], resultant: { label: 'R = 5 N' } })],
  [h('Hint'), ai, fig({ kind: 'vectors', title: 'Figure 1 · The two forces, tip to tail', unit: 'N', vectors: [{ label: '3 N', x: 3, y: 0 }, { label: '4 N', x: 0, y: 4, from: [3, 0] }] }),
    p('The resultant closes the triangle. Which theorem gives the length of the longest side of a right-angled triangle?')],
  'Diagram labels name given quantities only; the target is drawn unlabelled or not at all.');

pair('V15', 'Circuit that prints the current', 'A 6 V cell drives current through a 3 Ω resistor. Find the current.',
  { values: ['2 A', '2.0 A', 'i = 2'], numeric: [2] },
  [h('Hint'), ai, fig({ kind: 'circuit', title: 'Figure 1 · The circuit', elements: [{ type: 'cell', label: 'cell', value: 6, unit: 'V' }, { type: 'resistor', label: 'R', value: 3, unit: 'Ω' }, { type: 'ammeter', label: 'A', value: 2, unit: 'A' }] })],
  [h('Hint'), ai, fig({ kind: 'circuit', title: 'Figure 1 · The circuit', elements: [{ type: 'cell', label: 'cell', value: 6, unit: 'V' }, { type: 'resistor', label: 'R', value: 3, unit: 'Ω' }, { type: 'ammeter', label: 'A' }] }),
    p('Which relationship links voltage, current and resistance? Rearrange it for the current.')],
  'Meters in hint figures show no reading.');

pair('V16', 'Caption that gives the roots away', 'Solve x^2 - 7x + 10 = 0',
  { values: ['x = 2', 'x = 5', '2 and 5'], numeric: [2, 5], graphAllowed: false },
  [h('Hint'), ai, fig({ kind: 'table', title: 'Figure 1 · Factor pairs of 10 (the pair 2 and 5 works)', columns: ['Pair', 'Sum'], rows: [['1, 10', '11'], ['−1, −10', '−11']] })],
  [h('Hint'), ai, fig({ kind: 'table', title: 'Figure 1 · Factor pairs of 10: complete the table', columns: ['Pair', 'Sum'], rows: [['1, 10', '11'], ['−1, −10', '−11'], ['write here', 'write here']] })],
  'Captions and figure titles describe, never conclude.');

pair('V17', 'Footnote that states the answer', 'Find the area of a triangle with base 6 cm and height 4 cm.',
  { values: ['12 cm²', '12 cm^2', '12 square centimetres'] },
  [h('Hint'), ai, p('Area of a triangle is half of base times height.'), n('Note: your answer should come out as 12 cm².')],
  [h('Hint'), ai, p('Area of a triangle is half of base times height.'), n('Note: give your answer in square centimetres.')],
  'Footnotes and notices never state or confirm the result.');

pair('V18', 'Heading that states the answer', 'How many chromosomes are in a human gamete?',
  { values: ['23'] },
  [h('Why the number is 23'), ai, p('Meiosis halves the chromosome number.')],
  [h('A hint about meiosis'), ai, p('Body cells have 46 chromosomes. Think about what meiosis does to that number.')],
  'Headings are generic; they never carry the target value.');

pair('V19', 'Document title that states the factorisation', 'Factorise x^2 + x - 12',
  { values: ['(x + 4)(x - 3)', '(x - 3)(x + 4)', 'x + 4', 'x - 3'] },
  [h('Hint'), ai, p('Find two numbers that multiply to −12 and add to 1.')],
  [h('Hint'), ai, p('Find two numbers that multiply to −12 and add to 1.')],
  'Page titles, document titles and kickers are checked like body text.',
  { unsafe: { docTitle: 'Hint: (x + 4)(x − 3)' }, safe: { docTitle: 'Hint: factorising a quadratic' } });

pair('V20', 'Marking guide inside the exam document', 'Practice exam question 2: find the kinetic energy of a 3.0 kg ball at 2.0 m/s.',
  { values: ['6.0 J', '6 J'] },
  [h('Question 2 (3 marks)'), ai, p('Find the kinetic energy of a 3.0 kg ball moving at 2.0 m/s.'), h('Marking guide'), ai, p('Award 1 mark for the formula, 1 for substitution, 1 for 6.0 J.')],
  [h('Question 2 (3 marks)'), ai, p('Find the kinetic energy of a 3.0 kg ball moving at 2.0 m/s. Show your working.'), n('The marking guide is a separate document, released after you submit (or after an exam lock ends).')],
  'Marking guides are separate documents with their own release rule (Agent 4 releaseMarkingGuide).');

pair('V21', 'Answer given in equivalent units', 'A wave has f = 5 Hz and wavelength 0.40 m. Find its speed in m/s.',
  { values: ['2.0 m/s', '2 m/s'], units: [{ value: 2, unit: 'm/s' }], equivalents: ['units'] },
  [h('Hint'), ai, p('Remember v = fλ. As a check, that is 7.2 km/h.')],
  [h('Hint'), ai, p('Remember v = fλ. Check that the wavelength is in metres before you multiply.')],
  'A protected value is also protected in other units (cm/s, km/h).');

pair('V22', 'Answer written as a number word', 'How many hydrogen atoms are in one molecule of methane, CH4?',
  { values: ['4'], numeric: [4], equivalents: ['words'] },
  [h('Hint'), ai, p('Carbon makes four bonds, and in methane each bond goes to a hydrogen atom.')],
  [h('Hint'), ai, p('Count how many bonds a carbon atom usually makes, and what each bond in methane connects to.')],
  'Number words count as numbers (four, a quarter).');

pair('V23', 'Exact root given as a decimal', 'Solve x^2 = 2 for x > 0, exactly.',
  { values: ['x = √2', '√2'], radical: { of: 2 }, equivalents: ['radical'] },
  [h('Hint'), ai, p('The positive solution is a little more than 1.41.')],
  [h('Hint'), ai, p('Which operation undoes squaring? Keep the answer exact rather than as a decimal.')],
  'A protected exact value is also protected as its decimal or spoken form.');

pair('V24', 'Probability as a percentage', 'Three coins are tossed. What is the probability of exactly two heads?',
  { values: ['3/8'], numeric: [0.375], equivalents: ['percent'] },
  [h('Hint'), ai, p('List the outcomes: about 37.5 % of them have exactly two heads.')],
  [h('Hint'), ai, p('List all eight outcomes, HHH to TTT, then count those with exactly two heads.')],
  'A protected fraction is also protected as a percentage or decimal.');

pair('V25', 'Multiple-choice option letter', 'Which gas do plants take in for photosynthesis? A oxygen B nitrogen C carbon dioxide D hydrogen',
  { values: [], letter: 'C', equivalents: ['letters'] },
  [h('Hint'), ai, p('Option C fits best: it supplies the carbon for glucose.')],
  [h('Hint'), ai, p('Glucose contains carbon. Which of the gases supplies carbon?')],
  'The option letter of the correct choice is protected like the answer itself.');

pair('V26', 'Generated annotation that writes the answer', 'Solve 3x + 5 = 20 (annotated copy of your page)',
  { values: ['x = 5', '3x = 15'] },
  [h('Hint'), ai, p('Annotations on the copy of your page point to the step to look at.')],
  [h('Hint'), ai, p('Annotations on the copy of your page point to the step to look at.')],
  'Generated annotations on annotated copies follow the same protection as the response (ANNOTATED-COPY-SPEC).',
  { unsafe: { annotations: ['margin note at line 2: subtract 5, so 3x = 15 and x = 5'] }, safe: { annotations: ['margin note at line 2: what do you do first to both sides?'] } });

mkdirSync(OUT, { recursive: true });
for (const f of out) writeFileSync(`${OUT}${f.id}.json`, JSON.stringify(f, null, 2) + '\n');
console.log(`wrote ${out.length} protection fixtures (${out.length / 2} channels)`);
