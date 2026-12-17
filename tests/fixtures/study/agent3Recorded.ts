// RECORDED Agent 3 output: NOT a mock and NOT live. Produced by Agent 3's own code, unmodified,
// on origin/claude/gracious-franklin-mu1roc @ bdbf998 (src/subjects: `createMathSolver`,
// `createPhysicsSolver`, `createBiologySolver`; `solve` through the SubjectSolver contract and
// `analyze` + `learningSignal` v2), run in a scratch tree outside this repository on synthetic
// questions only. Agent 4 does not import Agent 3's code (src/study/INTEGRATION.md), so these
// recordings are how the study pipeline tests consume real reasoning results. Re-record when Agent 3
// changes; a recording can drift from the live solver.
//
// Per case:
//   full     the contract SolverResult for `fullMode` with hintsFirst false (the full worked result
//            that callers pass to the study engine, which decides what is shown). The non-contract
//            `evidence` field was removed from it and is summarised in `evidence`.
//   hints    the "Hints" section of the same question solved in 'hint' mode (Agent 3 renders hints
//            only in hint-style modes, never together with the answer).
//   signal   learningSignal(analyze(...)) for `fullMode`, as JSON.
// Synthetic questions only; no notebook content.

export const AGENT3_COMMIT = 'bdbf998';

export interface RecordedSection { readonly heading: string; readonly text: string; readonly source: 'engine' | 'general-knowledge' }
export interface RecordedCase {
  readonly subject: 'mathematics' | 'physics' | 'biology';
  readonly lines: readonly string[];
  readonly fullMode: 'full-explanation' | 'check-my-work';
  readonly full: { readonly sections: readonly RecordedSection[]; readonly verified: boolean; readonly warnings: readonly string[] };
  readonly evidence: { readonly category: string; readonly label: string; readonly verified: boolean };
  readonly hints: RecordedSection | null;
  readonly signal: Readonly<Record<string, unknown>>;
}

export const AGENT3_RECORDED: Readonly<Record<'linear' | 'workWrong' | 'workRight' | 'cart' | 'resultantWrong' | 'punnett' | 'antibiotics', RecordedCase>> =
{
 "linear": {
  "subject": "mathematics",
  "lines": [
   "Solve 3x + 2 = 14"
  ],
  "fullMode": "full-explanation",
  "full": {
   "sections": [
    {
     "heading": "Interpreted question",
     "text": "Solve 3x + 2 = 14",
     "source": "engine"
    },
    {
     "heading": "Answer",
     "text": "x = 4",
     "source": "engine"
    },
    {
     "heading": "Solution steps",
     "text": "1. Subtract 2 from both sides.\n   3x = 12\n2. Divide both sides by 3.\n   x = 4",
     "source": "engine"
    },
    {
     "heading": "Verification",
     "text": "✓ Substitution into the original equation: Substitute into the original equation: x = 4: left side = 14, right side = 14 ✓",
     "source": "engine"
    },
    {
     "heading": "Key concepts",
     "text": "Solving equations: An equation is a balance: doing the same operation to both sides keeps it true. Undo operations in reverse order to isolate the variable, then check by substituting the answer into the original equation.",
     "source": "engine"
    },
    {
     "heading": "About this answer",
     "text": "Calculated by the deterministic science engine (exact arithmetic, no AI-generated content). Results marked as approximations are rounded.",
     "source": "engine"
    }
   ],
   "verified": true,
   "warnings": []
  },
  "evidence": {
   "category": "exact",
   "label": "verified-exact",
   "verified": true
  },
  "hints": {
   "heading": "Hints",
   "text": "Hint 1: Think of the equation as a balance: whatever you do to one side, do to the other.\nHint 2: Subtract 2 from both sides.\nHint 3: Divide both sides by 3.",
   "source": "engine"
  },
  "signal": {
   "signalVersion": 2,
   "subject": "mathematics",
   "topic": "Linear equations and systems",
   "subtopic": "linear-equation",
   "difficulty": "core",
   "prerequisites": [
    "algebraic manipulation"
   ],
   "verifiedResult": true,
   "outcome": "solved",
   "misconceptions": [],
   "reasoningErrors": [],
   "practiceTopics": [
    "solving linear equations",
    "substitution and elimination"
   ],
   "hintsAvailable": 3,
   "confidence": "high",
   "limitations": [
    "Difficulty is a rule-based estimate from the topic and the number of steps, not a calibrated measure."
   ],
   "evidenceCategory": "exact",
   "errorClasses": {
    "reasoning": 0,
    "calculation": 0,
    "terminology": 0,
    "misconception": 0
   },
   "difficultyBasis": "rule-based",
   "learnerAbility": "not-measured",
   "hintLadder": [
    {
     "level": 1,
     "text": "Think of the equation as a balance: whatever you do to one side, do to the other."
    },
    {
     "level": 2,
     "text": "Subtract 2 from both sides."
    },
    {
     "level": 3,
     "text": "Divide both sides by 3."
    }
   ]
  }
 },
 "workWrong": {
  "subject": "mathematics",
  "lines": [
   "Check my work: solve 2x + 3 = 11",
   "2x = 8",
   "x = 5"
  ],
  "fullMode": "check-my-work",
  "full": {
   "sections": [
    {
     "heading": "Interpreted question",
     "text": "Your work:\n2x + 3 = 11\n2x = 8\nx = 5",
     "source": "engine"
    },
    {
     "heading": "Check of your work",
     "text": "There is a mistake in your work.\nLine 1: ✓ 2x + 3 = 11\nLine 2: ✓ 2x = 8\nLine 3: ✗ x = 5\n\nStep 3: x = 5\nStatus: verified error — proven by exact calculation or checking.\nWhat looks wrong: A number in this step was calculated incorrectly.\nWhy: The variable part is consistent with the previous line, but the constant is not: the right side should be 4, not 5.\nHint: Redo the arithmetic on the numbers in this step.\nSuggested correction: x = 4",
     "source": "engine"
    },
    {
     "heading": "Answer",
     "text": "x = 4",
     "source": "engine"
    },
    {
     "heading": "Solution steps",
     "text": "1. Subtract 3 from both sides.\n   2x = 8\n2. Divide both sides by 2.\n   x = 4",
     "source": "engine"
    },
    {
     "heading": "Verification",
     "text": "✓ Substitution into the original equation: Substitute into the original equation: x = 4: left side = 11, right side = 11 ✓",
     "source": "engine"
    },
    {
     "heading": "About this answer",
     "text": "Calculated by the deterministic science engine (exact arithmetic, no AI-generated content). Results marked as approximations are rounded.",
     "source": "engine"
    }
   ],
   "verified": false,
   "warnings": []
  },
  "evidence": {
   "category": "failed",
   "label": "failed",
   "verified": false
  },
  "hints": {
   "heading": "Hints",
   "text": "Hint 1: Redo the arithmetic on the numbers in this step.",
   "source": "engine"
  },
  "signal": {
   "signalVersion": 2,
   "subject": "mathematics",
   "topic": "General",
   "subtopic": "check-work",
   "difficulty": "core",
   "prerequisites": [],
   "verifiedResult": true,
   "outcome": "work-incorrect",
   "misconceptions": [],
   "reasoningErrors": [
    {
     "kind": "arithmetic",
     "step": 3,
     "confidence": "certain",
     "verified": true
    }
   ],
   "practiceTopics": [
    "careful arithmetic and checking by estimation"
   ],
   "hintsAvailable": 1,
   "confidence": "high",
   "limitations": [
    "Difficulty is a rule-based estimate from the topic and the number of steps, not a calibrated measure."
   ],
   "evidenceCategory": "failed",
   "errorClasses": {
    "reasoning": 0,
    "calculation": 1,
    "terminology": 0,
    "misconception": 0
   },
   "difficultyBasis": "rule-based",
   "learnerAbility": "not-measured",
   "hintLadder": [
    {
     "level": 1,
     "text": "Redo the arithmetic on the numbers in this step."
    }
   ]
  }
 },
 "workRight": {
  "subject": "mathematics",
  "lines": [
   "Check my work: solve 2x + 3 = 11",
   "2x = 8",
   "x = 4"
  ],
  "fullMode": "check-my-work",
  "full": {
   "sections": [
    {
     "heading": "Interpreted question",
     "text": "Your work:\n2x + 3 = 11\n2x = 8\nx = 4",
     "source": "engine"
    },
    {
     "heading": "Check of your work",
     "text": "Your work is correct. ✓\nLine 1: ✓ 2x + 3 = 11\nLine 2: ✓ 2x = 8\nLine 3: ✓ x = 4",
     "source": "engine"
    },
    {
     "heading": "Answer",
     "text": "x = 4",
     "source": "engine"
    },
    {
     "heading": "Solution steps",
     "text": "1. Subtract 3 from both sides.\n   2x = 8\n2. Divide both sides by 2.\n   x = 4",
     "source": "engine"
    },
    {
     "heading": "Verification",
     "text": "✓ Substitution into the original equation: Substitute into the original equation: x = 4: left side = 11, right side = 11 ✓",
     "source": "engine"
    },
    {
     "heading": "About this answer",
     "text": "Calculated by the deterministic science engine (exact arithmetic, no AI-generated content). Results marked as approximations are rounded.",
     "source": "engine"
    }
   ],
   "verified": true,
   "warnings": []
  },
  "evidence": {
   "category": "exact",
   "label": "verified-exact",
   "verified": true
  },
  "hints": null,
  "signal": {
   "signalVersion": 2,
   "subject": "mathematics",
   "topic": "General",
   "subtopic": "check-work",
   "difficulty": "core",
   "prerequisites": [],
   "verifiedResult": true,
   "outcome": "work-correct",
   "misconceptions": [],
   "reasoningErrors": [],
   "practiceTopics": [],
   "hintsAvailable": 0,
   "confidence": "high",
   "limitations": [
    "Difficulty is a rule-based estimate from the topic and the number of steps, not a calibrated measure."
   ],
   "evidenceCategory": "exact",
   "errorClasses": {
    "reasoning": 0,
    "calculation": 0,
    "terminology": 0,
    "misconception": 0
   },
   "difficultyBasis": "rule-based",
   "learnerAbility": "not-measured",
   "hintLadder": []
  }
 },
 "cart": {
  "subject": "physics",
  "lines": [
   "A 5 kg cart accelerates at 2 m/s^2. Find the net force."
  ],
  "fullMode": "full-explanation",
  "full": {
   "sections": [
    {
     "heading": "Interpreted question",
     "text": "Known: m = 5 kg; a = 2 m/s^2\nUnknown: net force (F)",
     "source": "engine"
    },
    {
     "heading": "Answer",
     "text": "F = 10 N",
     "source": "engine"
    },
    {
     "heading": "Solution steps",
     "text": "1. Write down the known quantities.\n   m = 5 kg; a = 2 m/s^2\n2. Identify the unknown: net force (F), a vector quantity (it has a direction) measured in N.\n3. Choose the formula: Newton's second law, F = m·a. It contains F and only known quantities.\n4. Rearrange for F.\n   F = m·a\n5. Substitute the values in SI units.\n   m = 5 kg, a = 2 m/s²\n6. Calculate.\n   F = 10 N\n7. Round to 2 significant figures  (a working precision: some given whole numbers do not state their precision).\n   F = 10 N",
     "source": "engine"
    },
    {
     "heading": "Verification",
     "text": "✓ Substitution back into each formula used, and a dimension check: Newton's second law: satisfied by the result; every given unit matches its quantity and the answer is in N ✓",
     "source": "engine"
    },
    {
     "heading": "Key concepts",
     "text": "Newton's laws: 1st law: an object keeps its velocity unless a net force acts. 2nd law: F_net = ma. 3rd law: forces come in equal and opposite pairs acting on different objects. Weight F_g = mg acts downward; mass is measured in kg, weight in N.\n\nNewton's second law: Newton's second law: the net force equals mass times acceleration, and the acceleration is in the direction of the net force.\n\nScalars and vectors: Scalars have size only (mass, time, distance, speed, energy, power). Vectors have size and direction (displacement, velocity, acceleration, force, momentum, impulse); a negative sign means the opposite direction.\n\nSignificant figures: Round a calculated answer to the fewest significant figures in the measured data used (for multiplication and division). Keep extra digits in intermediate steps and round only at the end.",
     "source": "engine"
    },
    {
     "heading": "Diagram: Free-body diagram (net force)",
     "text": "Free-body diagram (net force): 1 force acting on the object.\nBody: object\n• net force F: 10 N, to the right\nOnly the net force is known; individual forces (weight, normal force, friction) are not given, so they are not drawn.\nThe positive direction is taken to the right.",
     "source": "engine"
    },
    {
     "heading": "Notes",
     "text": "• Assumption: F is the net (resultant) force on the object.\n• Assumption: The mass is constant.\n• Significant figures: \"5 kg\", \"2 m/s^2\" are whole numbers whose precision is not stated (no decimal point), so the number of significant figures in the data is not known. The answer is rounded to 2 significant figures as a working precision; this is an approximation choice, not a measured property of the data. Exact values from words such as \"from rest\" do not limit precision.",
     "source": "engine"
    },
    {
     "heading": "About this answer",
     "text": "Calculated by the deterministic physics engine from a fixed formula library (no AI-generated content). Values are computed in SI units and rounded to the stated significant figures; assumptions are listed.",
     "source": "engine"
    }
   ],
   "verified": true,
   "warnings": []
  },
  "evidence": {
   "category": "checked",
   "label": "verified-checked",
   "verified": true
  },
  "hints": {
   "heading": "Hints",
   "text": "Hint 1: List what you know (with units, converted to SI) and what you need: net force.\nHint 2: Find a formula that links F with quantities you already know.\nHint 3: Rearrange the formula for F before substituting numbers.",
   "source": "engine"
  },
  "signal": {
   "signalVersion": 2,
   "subject": "physics",
   "topic": "Forces and Newton’s laws",
   "subtopic": "dynamics",
   "difficulty": "core",
   "prerequisites": [
    "kinematics",
    "SI units"
   ],
   "verifiedResult": true,
   "outcome": "solved",
   "misconceptions": [],
   "reasoningErrors": [],
   "practiceTopics": [
    "free-body diagrams",
    "Newton’s second law"
   ],
   "hintsAvailable": 3,
   "confidence": "high",
   "limitations": [
    "Difficulty is a rule-based estimate from the topic and the number of steps, not a calibrated measure."
   ],
   "evidenceCategory": "checked",
   "errorClasses": {
    "reasoning": 0,
    "calculation": 0,
    "terminology": 0,
    "misconception": 0
   },
   "difficultyBasis": "rule-based",
   "learnerAbility": "not-measured",
   "hintLadder": [
    {
     "level": 1,
     "text": "List what you know (with units, converted to SI) and what you need: net force."
    },
    {
     "level": 2,
     "text": "Find a formula that links F with quantities you already know."
    },
    {
     "level": 3,
     "text": "Rearrange the formula for F before substituting numbers."
    }
   ]
  }
 },
 "resultantWrong": {
  "subject": "physics",
  "lines": [
   "Find the resultant of a 30 N force east and a 40 N force north. My answer is 70 N."
  ],
  "fullMode": "check-my-work",
  "full": {
   "sections": [
    {
     "heading": "Interpreted question",
     "text": "Vectors: 30 N east; 40 N north",
     "source": "engine"
    },
    {
     "heading": "Check of your work",
     "text": "There is a mistake in your work.\nLine 1: ✗ 70 N\n\nStep (whole answer): R = 70 N\nStatus: verified error, suspected cause — the step is wrong; the explanation is the most likely one.\nWhat looks wrong: The sizes of the vectors were added directly.\nWhy: Vectors in different directions do not add like numbers; only their components add.\nHint: Resolve each vector into components and add those.\nSuggested correction: R = 50 N\n(The step is definitely wrong; the explanation of the cause is the most likely one.)",
     "source": "engine"
    },
    {
     "heading": "Answer",
     "text": "resultant = 50 N 53° north of east (bearing 037°)",
     "source": "engine"
    },
    {
     "heading": "Solution steps",
     "text": "1. Write each vector with its direction as an angle θ measured anticlockwise from the positive x axis (x = east, y = north).\n   1: 30 N east → θ = 0°; 2: 40 N north → θ = 90.0000°\n2. Resolve each vector: x-component = size × cos θ, y-component = size × sin θ.\n   1: (30.0 N, 0 N); 2: (0 N, 40.0 N)\n3. Add the components.\n   Rₓ = 30.0 N; R_y = 40.0 N\n4. Magnitude by Pythagoras; direction from tan φ = R_y/Rₓ (check the quadrant from the signs).\n   R = √(Rₓ² + R_y²) = 50.0 N; φ = 53.1°\n5. Round to 2 significant figures.\n   resultant = 50 N 53° north of east (bearing 037°)",
     "source": "engine"
    },
    {
     "heading": "Verification",
     "text": "✓ Reconstruct the components from the magnitude and direction; triangle inequality: R cos φ = 30, R sin φ = 40 match the component sums; |R| ≤ sum of the sizes (70) ✓",
     "source": "engine"
    },
    {
     "heading": "Notes",
     "text": "• Axes: x = east, y = north. Angles are measured anticlockwise from the positive x axis.\n• Significant figures: rounded to 2.",
     "source": "engine"
    },
    {
     "heading": "About this answer",
     "text": "Calculated by the deterministic physics engine from a fixed formula library (no AI-generated content). Values are computed in SI units and rounded to the stated significant figures; assumptions are listed.",
     "source": "engine"
    }
   ],
   "verified": false,
   "warnings": []
  },
  "evidence": {
   "category": "failed",
   "label": "unverified",
   "verified": false
  },
  "hints": {
   "heading": "Hints",
   "text": "Hint 1: Resolve each vector into components and add those.\nHint 2: Resolve every vector into x- and y-components first.\nHint 3: Add all the x-components, then all the y-components.\nHint 4: Use the signs of Rₓ and R_y to decide which quadrant the resultant points into.",
   "source": "engine"
  },
  "signal": {
   "signalVersion": 2,
   "subject": "physics",
   "topic": "Vectors",
   "subtopic": "vector-resultant",
   "difficulty": "core",
   "prerequisites": [
    "trigonometry (sin, cos, tan)",
    "Pythagoras"
   ],
   "verifiedResult": true,
   "outcome": "work-incorrect",
   "misconceptions": [
    {
     "issue": "The sizes of the vectors were added directly.",
     "confidence": "likely"
    }
   ],
   "reasoningErrors": [],
   "practiceTopics": [
    "the underlying concept behind the misconception",
    "trigonometry (sin, cos, tan)",
    "Pythagoras",
    "resolving vectors",
    "resultants",
    "bearings"
   ],
   "hintsAvailable": 4,
   "confidence": "medium",
   "limitations": [
    "The cause of at least one error is a best explanation, not proven.",
    "Difficulty is a rule-based estimate from the topic and the number of steps, not a calibrated measure."
   ],
   "evidenceCategory": "failed",
   "errorClasses": {
    "reasoning": 0,
    "calculation": 0,
    "terminology": 0,
    "misconception": 1
   },
   "difficultyBasis": "rule-based",
   "learnerAbility": "not-measured",
   "hintLadder": [
    {
     "level": 1,
     "text": "Resolve each vector into components and add those."
    },
    {
     "level": 2,
     "text": "Resolve every vector into x- and y-components first."
    },
    {
     "level": 3,
     "text": "Add all the x-components, then all the y-components."
    },
    {
     "level": 4,
     "text": "Use the signs of Rₓ and R_y to decide which quadrant the resultant points into."
    }
   ]
  }
 },
 "punnett": {
  "subject": "biology",
  "lines": [
   "Aa x Aa. What proportion of the offspring are homozygous recessive?"
  ],
  "fullMode": "full-explanation",
  "full": {
   "sections": [
    {
     "heading": "Interpreted question",
     "text": "Genetic cross: Aa × Aa",
     "source": "engine"
    },
    {
     "heading": "Answer",
     "text": "P(homozygous recessive) = 1/4 (25%)",
     "source": "engine"
    },
    {
     "heading": "Solution steps",
     "text": "1. Write the parents’ genotypes: Aa × Aa.\n2. List the gametes each parent can make (each gamete gets one allele of each gene).\n   Aa: A, a   Aa: A, a\n3. Combine the gametes in a Punnett square.\n   A | AA  Aa\na | Aa  aa\n4. Count the genotypes.\n   1 AA : 2 Aa : 1 aa\n5. Work out the phenotypes (complete dominance: one dominant allele is enough).\n   3 dominant A : 1 recessive a\n6. Count the boxes with homozygous recessive and divide by the 4 boxes.\n   P(homozygous recessive) = 1/4 = 25%",
     "source": "engine"
    },
    {
     "heading": "Verification",
     "text": "✓ Count check: all 4 combinations of gametes are counted exactly once, for genotypes and for phenotypes ✓",
     "source": "engine"
    },
    {
     "heading": "Key concepts",
     "text": "Genotype and phenotype: The genotype is the pair of alleles (for example Bb); the phenotype is the observable characteristic it produces.\n\nComplete dominance: One dominant allele is enough to show the dominant phenotype; the recessive phenotype needs two recessive alleles.",
     "source": "engine"
    },
    {
     "heading": "Diagram: Punnett square: Aa × Aa",
     "text": "Punnett square: Aa × Aa: a 2 by 2 grid; gametes A, a down the side and A, a across the top.\n      A    a\nA     AA  Aa\na     Aa  aa",
     "source": "engine"
    },
    {
     "heading": "Diagram: Offspring",
     "text": "Offspring: a table with 3 rows and columns genotype, fraction, phenotype.\ngenotype | fraction | phenotype\n--- | --- | ---\nAA | 1/4 | dominant A\nAa | 1/2 | dominant A\naa | 1/4 | recessive a",
     "source": "engine"
    },
    {
     "heading": "Notes",
     "text": "• Assumes Mendelian inheritance: each gamete receives one allele of each gene, all gametes are equally likely, fertilisation is random, and genes are unlinked. Ratios are probabilities for each offspring, not exact counts.\n• Calculated deterministically from the genotypes given. The genetics model (dominance, linkage) is the standard textbook model; real inheritance can differ.",
     "source": "engine"
    },
    {
     "heading": "About this answer",
     "text": "Calculated by the deterministic science engine (exact arithmetic, no AI-generated content). Results marked as approximations are rounded.",
     "source": "engine"
    }
   ],
   "verified": true,
   "warnings": []
  },
  "evidence": {
   "category": "rule-based",
   "label": "verified-exact",
   "verified": true
  },
  "hints": {
   "heading": "Hints",
   "text": "Hint 1: Split each parent’s genotype into the gametes it can make (one allele of each gene per gamete).\nHint 2: Put one parent’s gametes along the top and the other’s down the side, then fill in each box.\nHint 3: Count each genotype, then decide which phenotype each shows.",
   "source": "engine"
  },
  "signal": {
   "signalVersion": 2,
   "subject": "biology",
   "topic": "Genetics and inheritance",
   "subtopic": "punnett-cross",
   "difficulty": "core",
   "prerequisites": [
    "meiosis",
    "genes and alleles",
    "fractions and probability"
   ],
   "verifiedResult": true,
   "outcome": "solved",
   "misconceptions": [],
   "reasoningErrors": [],
   "practiceTopics": [
    "Punnett squares",
    "sex-linked inheritance",
    "Hardy–Weinberg"
   ],
   "hintsAvailable": 3,
   "confidence": "high",
   "limitations": [
    "Difficulty is a rule-based estimate from the topic and the number of steps, not a calibrated measure."
   ],
   "evidenceCategory": "rule-based",
   "errorClasses": {
    "reasoning": 0,
    "calculation": 0,
    "terminology": 0,
    "misconception": 0
   },
   "difficultyBasis": "rule-based",
   "learnerAbility": "not-measured",
   "hintLadder": [
    {
     "level": 1,
     "text": "Split each parent’s genotype into the gametes it can make (one allele of each gene per gamete)."
    },
    {
     "level": 2,
     "text": "Put one parent’s gametes along the top and the other’s down the side, then fill in each box."
    },
    {
     "level": 3,
     "text": "Count each genotype, then decide which phenotype each shows."
    }
   ]
  }
 },
 "antibiotics": {
  "subject": "biology",
  "lines": [
   "Antibiotics kill viruses."
  ],
  "fullMode": "check-my-work",
  "full": {
   "sections": [
    {
     "heading": "Interpreted question",
     "text": "Your statements:\n1. Antibiotics kill viruses.",
     "source": "general-knowledge"
    },
    {
     "heading": "Check of your work",
     "text": "There is a mistake in your work.\nLine 1: ✗ Antibiotics kill viruses.\n\nStep 1: Antibiotics kill viruses.\nStatus: suspected — the wording matches a known pattern; check it against your course notes.\nWhat looks wrong: It says antibiotics work against viruses.\nWhy: Antibiotics target structures and processes of bacterial cells; viruses are not cells and reproduce inside host cells, so antibiotics have no effect on them.\nHint: What structures do bacteria have that viruses lack?\nSuggested correction: Antibiotics treat bacterial infections only; viral infections are prevented by vaccines and sometimes treated with antiviral drugs.\n(This statement matches a common misconception in the curated list; check the wording against your course notes.)",
     "source": "general-knowledge"
    },
    {
     "heading": "Notes",
     "text": "• This explanation comes from a small curated reference (general secondary-school level knowledge), not from your course material and not from an AI model. It has not been reviewed by a teacher and is not aligned to any official curriculum. Check wording against your course notes.",
     "source": "general-knowledge"
    },
    {
     "heading": "About this answer",
     "text": "From a small curated reference written for this project (general knowledge, not your course material and not AI-generated). Coverage is limited; check against your course notes.",
     "source": "general-knowledge"
    }
   ],
   "verified": false,
   "warnings": []
  },
  "evidence": {
   "category": "suspected",
   "label": "unverified",
   "verified": false
  },
  "hints": {
   "heading": "Hints",
   "text": "Hint 1: What structures do bacteria have that viruses lack?",
   "source": "general-knowledge"
  },
  "signal": {
   "signalVersion": 2,
   "subject": "biology",
   "topic": "Scientific explanations",
   "subtopic": "misconception-check",
   "difficulty": "core",
   "prerequisites": [
    "key terminology"
   ],
   "verifiedResult": false,
   "outcome": "work-incorrect",
   "misconceptions": [
    {
     "issue": "It says antibiotics work against viruses.",
     "confidence": "likely"
    }
   ],
   "reasoningErrors": [],
   "practiceTopics": [
    "the underlying concept behind the misconception",
    "key terminology",
    "correcting misconceptions",
    "precise scientific terms"
   ],
   "hintsAvailable": 1,
   "confidence": "medium",
   "limitations": [
    "Curated reference content: correct use of terms is checked only against a short list of known misconceptions.",
    "The cause of at least one error is a best explanation, not proven.",
    "Difficulty is a rule-based estimate from the topic and the number of steps, not a calibrated measure."
   ],
   "evidenceCategory": "suspected",
   "errorClasses": {
    "reasoning": 0,
    "calculation": 0,
    "terminology": 0,
    "misconception": 1
   },
   "difficultyBasis": "rule-based",
   "learnerAbility": "not-measured",
   "hintLadder": [
    {
     "level": 1,
     "text": "What structures do bacteria have that viruses lack?"
    }
   ]
  }
 }
}
;
