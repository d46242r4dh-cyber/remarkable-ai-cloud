// Extended synthetic curricula for batch 4 parts D–F (Agent 4). SYNTHETIC EXAMPLES written for
// development and testing; they are not aligned to any real syllabus and contain no real notes.
// Topic ids use the mx./px./bx. prefixes so they can be combined with SYNTHETIC_COURSES.

import type { Course, CurriculumTopic } from './curriculum.ts';

const NOTE = 'Synthetic example written for development (batch 4); not aligned to any real syllabus.';
const t = (id: string, title: string, prerequisites: string[], keywords: string[], objectives: string[], misconceptions: string[] = []): CurriculumTopic =>
  ({ id, title, objectives, prerequisites, keywords, ...(misconceptions.length === 0 ? {} : { misconceptions }) });

export const EXTENDED_SYNTHETIC_COURSES: readonly Course[] = [
  {
    id: 'syn-math-extended', subject: 'mathematics', title: 'Mathematics, extended (synthetic example)', level: 'grade-12', alignment: 'synthetic-example', sourceNote: NOTE,
    units: [
      { id: 'mx-algebra', title: 'Algebra', topics: [
        t('mx.algebra-basics', 'Expressions and equations', [], ['expression', 'simplify', 'expand', 'factorise'], ['Simplify, expand and factorise expressions'], ['Adding unlike terms']),
        t('mx.linear-systems', 'Linear systems', ['mx.algebra-basics'], ['simultaneous', 'system of equations', 'elimination', 'substitution'], ['Solve two linear equations together'], ['Applying an operation to one side of an equation only']),
      ] },
      { id: 'mx-functions', title: 'Functions', topics: [
        t('mx.functions', 'Functions and transformations', ['mx.algebra-basics'], ['function', 'domain', 'range', 'transformation', 'inverse'], ['Use function notation, domain, range and transformations'], ['Treating f(x + 2) as a shift to the right by -2']),
        t('mx.exponents-logs', 'Exponents and logarithms', ['mx.functions'], ['exponent', 'logarithm', 'log', 'exponential'], ['Apply exponent and logarithm laws'], ['Splitting log(a + b) into log a + log b']),
        t('mx.trigonometry', 'Trigonometry', ['mx.functions'], ['sine', 'cosine', 'tangent', 'radian', 'unit circle'], ['Use trigonometric ratios, identities and the unit circle'], ['Mixing degrees and radians']),
        t('mx.precalculus', 'Pre-calculus', ['mx.exponents-logs', 'mx.trigonometry'], ['limit', 'asymptote', 'rate of change', 'sequence'], ['Describe limits informally and average rates of change']),
      ] },
      { id: 'mx-geometry', title: 'Geometry', topics: [
        t('mx.geometry', 'Geometry and measurement', ['mx.algebra-basics'], ['angle', 'triangle', 'area', 'volume', 'similar', 'congruent'], ['Use angle facts, similarity, area and volume'], ['Scaling area by the length factor instead of its square']),
      ] },
      { id: 'mx-calculus', title: 'Calculus foundations', topics: [
        t('mx.differentiation', 'Differentiation', ['mx.precalculus'], ['derivative', 'differentiate', 'gradient', 'tangent line'], ['Differentiate polynomials and interpret the derivative'], ['Forgetting to multiply by the inner derivative']),
        t('mx.integration', 'Integration', ['mx.differentiation'], ['integral', 'integrate', 'antiderivative', 'area under'], ['Find antiderivatives and areas'], ['Omitting the constant of integration']),
      ] },
      { id: 'mx-statistics', title: 'Statistics and probability', topics: [
        t('mx.statistics', 'Statistics', ['mx.algebra-basics'], ['mean', 'median', 'standard deviation', 'distribution'], ['Summarise and compare data sets'], ['Treating the median as the mean']),
        t('mx.probability', 'Probability', ['mx.statistics'], ['probability', 'independent', 'conditional', 'tree diagram'], ['Combine independent and conditional probabilities'], ['Adding probabilities of independent events instead of multiplying']),
      ] },
      { id: 'mx-vectors-notation', title: 'Vectors and scientific notation', topics: [
        t('mx.vectors', 'Vectors', ['mx.trigonometry'], ['vector', 'magnitude', 'component', 'resultant', 'dot product'], ['Add vectors by components and find magnitudes and directions'], ['Adding vector magnitudes instead of components']),
        t('mx.scientific-notation', 'Scientific notation', ['mx.exponents-logs'], ['scientific notation', 'standard form', 'power of ten', 'order of magnitude'], ['Write and calculate with numbers in scientific notation'], ['Adding the exponents when adding numbers in scientific notation']),
      ] },
      { id: 'mx-reasoning', title: 'Multi-step reasoning', topics: [
        t('mx.multi-step', 'Multi-step problems', ['mx.linear-systems', 'mx.functions'], ['multi-step', 'problem solving', 'word problem', 'model'], ['Plan and carry out a multi-step solution, checking each step']),
        t('mx.proofs', 'Mathematical proof', ['mx.algebra-basics'], ['proof', 'prove', 'show that', 'hence', 'counterexample', 'induction'], ['Write a justified argument from stated assumptions'], ['Treating checked examples as a proof']),
        t('mx.derivations', 'Multi-step derivations', ['mx.algebra-basics', 'mx.functions'], ['derive', 'derivation', 'rearrange', 'substitute'], ['Derive a result step by step, stating each operation']),
        t('mx.word-problems', 'Word problems', ['mx.linear-systems'], ['word problem', 'context', 'let x be', 'model the situation'], ['Translate a situation into equations and interpret the answer'], ['Answering with a value that does not fit the context']),
      ] },
    ],
  },
  {
    id: 'syn-physics-extended', subject: 'physics', title: 'Physics, extended (synthetic example)', level: 'grade-12', alignment: 'synthetic-example', sourceNote: NOTE,
    units: [
      { id: 'px-foundations', title: 'Foundations', topics: [
        t('px.units', 'Units and dimensional analysis', [], ['unit', 'si', 'dimension', 'dimensional analysis', 'convert'], ['Convert units and check equations dimensionally'], ['Adding quantities with different units']),
        t('px.graphs', 'Graph interpretation', ['px.units'], ['graph', 'gradient', 'slope', 'area under the graph'], ['Read gradients and areas from motion graphs'], ['Reading the value of a graph instead of its gradient']),
        t('px.dimensional-analysis', 'Dimensional analysis', ['px.units'], ['dimensional analysis', 'dimensions', 'homogeneous', 'base units'], ['Check that both sides of an equation have the same dimensions'], ['Treating a dimensionally consistent equation as proven correct']),
        t('px.experimental', 'Experimental reasoning', ['px.units', 'px.graphs'], ['independent variable', 'dependent variable', 'control variable', 'uncertainty', 'repeat', 'fair test'], ['Plan a fair experiment and judge uncertainty'], ['Believing repeats remove systematic error']),
      ] },
      { id: 'px-mechanics', title: 'Mechanics', topics: [
        t('px.kinematics', 'Kinematics', ['px.units', 'px.graphs'], ['velocity', 'acceleration', 'displacement', 'suvat'], ['Use the constant-acceleration equations'], ['Confusing velocity with acceleration']),
        t('px.dynamics', 'Forces and dynamics', ['px.kinematics'], ['force', 'newton', 'net force', 'free body', 'friction'], ["Apply Newton's laws with free-body diagrams"], ['Believing a constant velocity needs a net force']),
        t('px.free-body', 'Free-body diagrams', ['px.dynamics'], ['free-body diagram', 'normal force', 'tension', 'weight', 'drag', 'air resistance'], ['Draw every force acting on one object, and only those forces'], ['Including forces the object exerts on other things']),
        t('px.energy', 'Work, energy and power', ['px.dynamics'], ['energy', 'work', 'power', 'kinetic', 'potential'], ['Apply conservation of energy'], ['Treating energy and power as the same quantity']),
        t('px.momentum', 'Momentum', ['px.dynamics'], ['momentum', 'impulse', 'collision'], ['Apply conservation of momentum'], ['Forgetting that momentum has direction']),
        t('px.circular', 'Circular motion', ['px.dynamics'], ['circular', 'centripetal', 'angular velocity'], ['Relate centripetal force to speed and radius'], ['Believing there is an outward centrifugal force on the object']),
      ] },
      { id: 'px-fields-waves', title: 'Electricity and waves', topics: [
        t('px.electricity', 'Electric circuits', ['px.units'], ['current', 'voltage', 'resistance', 'circuit', 'ohm'], ['Analyse series and parallel circuits'], ['Believing current is used up in a component']),
        t('px.circuits', 'Circuit analysis', ['px.electricity'], ['series', 'parallel', 'kirchhoff', 'potential divider', 'internal resistance'], ['Apply conservation of charge and energy to circuits'], ['Believing parallel branches share the same current']),
        t('px.waves', 'Waves', ['px.units', 'px.graphs'], ['wave', 'frequency', 'wavelength', 'amplitude'], ['Use the wave equation and describe wave behaviour'], ['Believing a larger amplitude means a higher frequency']),
      ] },
      { id: 'px-problems', title: 'Multi-step problems', topics: [
        t('px.multi-step', 'Multi-step physics problems', ['px.energy', 'px.momentum'], ['multi-step', 'combined', 'problem'], ['Combine principles across topics']),
      ] },
    ],
  },
  {
    id: 'syn-biology-extended', subject: 'biology', title: 'Biology, extended (synthetic example)', level: 'grade-12', alignment: 'synthetic-example', sourceNote: NOTE,
    units: [
      { id: 'bx-cells', title: 'Cells and molecules', topics: [
        t('bx.cell-biology', 'Cell biology', [], ['cell', 'organelle', 'membrane', 'mitochondria', 'nucleus'], ['Identify organelles and their functions'], ['Believing plant cells have no mitochondria']),
        t('bx.dna-rna', 'DNA and RNA', ['bx.cell-biology'], ['dna', 'rna', 'nucleotide', 'base pairing'], ['Compare DNA and RNA structure'], ['Pairing adenine with uracil in DNA']),
        t('bx.protein-synthesis', 'Protein synthesis', ['bx.dna-rna'], ['transcription', 'translation', 'codon', 'ribosome', 'mrna'], ['Sequence transcription and translation'], ['Placing translation in the nucleus']),
        t('bx.genetics', 'Genetics', ['bx.dna-rna'], ['allele', 'genotype', 'phenotype', 'dominant', 'recessive', 'punnett'], ['Predict inheritance with Punnett squares'], ['Believing dominant alleles are more common']),
        t('bx.mitosis', 'Mitosis and the cell cycle', ['bx.cell-biology'], ['mitosis', 'prophase', 'metaphase', 'anaphase', 'telophase', 'cell cycle'], ['Sequence the stages of mitosis and state their outcome'], ['Believing DNA replicates during prophase']),
        t('bx.meiosis', 'Meiosis', ['bx.mitosis', 'bx.genetics'], ['meiosis', 'crossing over', 'haploid', 'diploid', 'gamete'], ['Compare meiosis with mitosis and explain variation'], ['Believing meiosis produces two identical cells']),
      ] },
      { id: 'bx-energy', title: 'Energy in living things', topics: [
        t('bx.respiration', 'Cellular respiration', ['bx.cell-biology'], ['respiration', 'glycolysis', 'atp', 'aerobic', 'anaerobic'], ['Sequence the stages of respiration'], ['Believing plants do not respire']),
        t('bx.photosynthesis', 'Photosynthesis', ['bx.cell-biology'], ['photosynthesis', 'chlorophyll', 'light-dependent', 'calvin cycle'], ['Compare photosynthesis with respiration'], ['Believing plants get their mass from the soil']),
      ] },
      { id: 'bx-organisms', title: 'Organisms and ecosystems', topics: [
        t('bx.body-systems', 'Body systems', ['bx.cell-biology'], ['circulatory', 'digestive', 'respiratory system', 'nervous', 'organ'], ['Describe the structure and function of body systems'], ['Believing arteries always carry oxygenated blood']),
        t('bx.evolution', 'Evolution', ['bx.genetics'], ['evolution', 'natural selection', 'adaptation', 'variation'], ['Explain natural selection'], ['Believing individuals evolve during their lifetime']),
        t('bx.ecology', 'Ecology', ['bx.photosynthesis'], ['ecosystem', 'food web', 'population', 'trophic'], ['Interpret food webs and energy transfer'], ['Believing energy is recycled in an ecosystem']),
        t('bx.experimental', 'Experimental reasoning in biology', ['bx.cell-biology'], ['hypothesis', 'control group', 'sample size', 'variable', 'repeat', 'valid'], ['Design a controlled investigation and evaluate its validity'], ['Believing a single result proves a hypothesis']),
      ] },
    ],
  },
];
