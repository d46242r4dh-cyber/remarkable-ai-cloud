// SYNTHETIC EXAMPLE CURRICULA, written for development only.
//
// These are NOT official curricula and claim no alignment with any jurisdiction, school board
// or exam body. Course titles such as "Biology 12 (synthetic example)" mirror the owner's
// stated priorities so the data model can be exercised; the owner can later supply real course
// material, which is indexed locally and labelled 'owner-supplied-unverified' until verified.

import type { Course } from './curriculum.ts';

const NOTE = 'Synthetic example written for development; not an official curriculum.';

export const SYNTHETIC_COURSES: readonly Course[] = [
  {
    id: 'syn-math-secondary', subject: 'mathematics', title: 'Secondary Mathematics (synthetic example)', level: 'secondary',
    alignment: 'synthetic-example', sourceNote: NOTE,
    units: [
      { id: 'syn-math-algebra', title: 'Algebra', topics: [
        { id: 'math.arithmetic', title: 'Arithmetic and order of operations', objectives: ['Evaluate expressions using the order of operations'], prerequisites: [], keywords: ['order of operations', 'brackets', 'arithmetic', 'fraction', 'fractions'] },
        { id: 'math.linear-equations', title: 'Linear equations', objectives: ['Solve linear equations in one variable', 'Check a solution by substitution'], prerequisites: ['math.arithmetic'], keywords: ['linear equation', 'solve for x', 'isolate', 'linear'], misconceptions: ['Applying an operation to one side of an equation only'] },
        { id: 'math.quadratics', title: 'Quadratic equations', objectives: ['Solve quadratics by factoring and by the quadratic formula'], prerequisites: ['math.linear-equations'], keywords: ['quadratic', 'factoring', 'discriminant', 'quadratic formula', 'parabola'], misconceptions: ['Forgetting the negative square root'] },
      ] },
      { id: 'syn-math-functions', title: 'Functions', topics: [
        { id: 'math.functions', title: 'Functions and graphs', objectives: ['Interpret function notation', 'Sketch linear and quadratic graphs'], prerequisites: ['math.linear-equations'], keywords: ['function', 'domain', 'range', 'graph', 'slope', 'intercept'] },
        { id: 'math.trigonometry', title: 'Right-triangle trigonometry', objectives: ['Use sine, cosine and tangent ratios'], prerequisites: ['math.arithmetic'], keywords: ['sine', 'cosine', 'tangent', 'trigonometry', 'hypotenuse', 'sohcahtoa'] },
      ] },
    ],
  },
  {
    id: 'syn-physics-secondary', subject: 'physics', title: 'Secondary Physics (synthetic example)', level: 'secondary',
    alignment: 'synthetic-example', sourceNote: NOTE,
    units: [
      { id: 'syn-phys-mechanics', title: 'Mechanics', topics: [
        { id: 'physics.kinematics', title: 'Kinematics', objectives: ['Relate displacement, velocity and acceleration'], prerequisites: ['math.linear-equations'], keywords: ['velocity', 'acceleration', 'displacement', 'kinematics', 'speed'], misconceptions: ['Treating speed and velocity as the same quantity'] },
        { id: 'physics.forces', title: 'Forces and Newton’s laws', objectives: ['Apply F = ma', 'Draw free-body diagrams'], prerequisites: ['physics.kinematics'], keywords: ['force', 'newton', 'net force', 'friction', 'free body', 'mass'], misconceptions: ['Believing a moving object needs a net force to keep moving'] },
        { id: 'physics.energy', title: 'Work and energy', objectives: ['Use conservation of energy'], prerequisites: ['physics.forces'], keywords: ['energy', 'kinetic', 'potential', 'work', 'joule', 'conservation of energy'] },
      ] },
      { id: 'syn-phys-electricity', title: 'Electricity', topics: [
        { id: 'physics.circuits', title: 'Electric circuits', objectives: ['Apply Ohm’s law to series and parallel circuits'], prerequisites: ['math.linear-equations'], keywords: ['current', 'voltage', 'resistance', 'ohm', 'circuit', 'series', 'parallel'] },
      ] },
    ],
  },
  {
    id: 'syn-biology-11', subject: 'biology', title: 'Biology 11 (synthetic example)', level: 'grade-11',
    alignment: 'synthetic-example', sourceNote: NOTE,
    units: [
      { id: 'syn-bio11-cells', title: 'Cells', topics: [
        { id: 'bio11.cell-structure', title: 'Cell structure', objectives: ['Identify organelles and their functions'], prerequisites: [], keywords: ['cell', 'organelle', 'nucleus', 'mitochondria', 'ribosome', 'membrane'] },
        { id: 'bio11.classification', title: 'Classification of life', objectives: ['Use taxonomic ranks'], prerequisites: [], keywords: ['taxonomy', 'kingdom', 'species', 'classification', 'domain'] },
        { id: 'bio11.evolution', title: 'Evolution', objectives: ['Explain natural selection'], prerequisites: ['bio11.classification'], keywords: ['evolution', 'natural selection', 'adaptation', 'fitness', 'mutation'], misconceptions: ['Thinking individuals evolve during their lifetime'] },
      ] },
    ],
  },
  {
    id: 'syn-biology-12', subject: 'biology', title: 'Biology 12 (synthetic example)', level: 'grade-12',
    alignment: 'synthetic-example', sourceNote: NOTE,
    units: [
      { id: 'syn-bio12-molecular', title: 'Molecular biology', topics: [
        { id: 'bio12.dna-structure', title: 'DNA structure', objectives: ['Describe the double helix and base pairing'], prerequisites: ['bio11.cell-structure'], keywords: ['dna', 'nucleotide', 'double helix', 'base pairing', 'adenine', 'thymine'] },
        { id: 'bio12.dna-replication', title: 'DNA replication', objectives: ['Sequence the steps of semi-conservative replication'], prerequisites: ['bio12.dna-structure'], keywords: ['replication', 'helicase', 'polymerase', 'semi conservative', 'okazaki'] },
        { id: 'bio12.protein-synthesis', title: 'Protein synthesis', objectives: ['Distinguish transcription and translation'], prerequisites: ['bio12.dna-structure'], keywords: ['transcription', 'translation', 'mrna', 'codon', 'trna', 'protein synthesis'], misconceptions: ['Confusing transcription with translation'] },
      ] },
      { id: 'syn-bio12-physiology', title: 'Human physiology', topics: [
        { id: 'bio12.enzymes', title: 'Enzymes', objectives: ['Explain enzyme activity and factors affecting it'], prerequisites: ['bio11.cell-structure'], keywords: ['enzyme', 'substrate', 'active site', 'denature', 'catalyst'], misconceptions: ['Thinking enzymes are used up in reactions'] },
        { id: 'bio12.homeostasis', title: 'Homeostasis', objectives: ['Describe negative feedback'], prerequisites: ['bio12.enzymes'], keywords: ['homeostasis', 'negative feedback', 'hormone', 'regulation'] },
      ] },
    ],
  },
  {
    id: 'syn-general-study', subject: 'general', title: 'General Study Skills (synthetic example)', level: 'general',
    alignment: 'synthetic-example', sourceNote: NOTE,
    units: [
      { id: 'syn-gen-skills', title: 'Study skills', topics: [
        { id: 'general.note-taking', title: 'Note-taking', objectives: ['Organise notes by topic'], prerequisites: [], keywords: ['notes', 'summary', 'outline'] },
        { id: 'general.essay-structure', title: 'Essay structure', objectives: ['Plan an introduction, body and conclusion'], prerequisites: [], keywords: ['essay', 'thesis', 'paragraph', 'conclusion'] },
      ] },
    ],
  },
];
