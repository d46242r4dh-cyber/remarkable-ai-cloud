// Agent 3: short, curated concept explanations, exam tips and common mistakes for the
// supported mathematics tasks. Written for this project and reviewed; deterministic text.
import type { Concept } from './shared/result.ts';

export type MathTask =
  | 'arithmetic' | 'percent' | 'simplify' | 'factor' | 'linear-equation' | 'quadratic-equation' | 'polynomial-equation'
  | 'literal-equation' | 'system' | 'polynomial-division' | 'function-evaluation' | 'line-features' | 'two-point-slope'
  | 'quadratic-features' | 'graph' | 'check-work' | 'trigonometry';

const C: Readonly<Record<string, Concept>> = {
  order: { name: 'Order of operations', text: 'Brackets first, then exponents (powers and roots), then multiplication and division from left to right, then addition and subtraction from left to right (BEDMAS / PEMDAS).' },
  fractions: { name: 'Fractions', text: 'To add or subtract fractions, rewrite them with a common denominator. To multiply, multiply numerators and denominators. To divide, multiply by the reciprocal. Always simplify by dividing numerator and denominator by their greatest common factor.' },
  negatives: { name: 'Negative numbers', text: 'Multiplying or dividing two numbers with the same sign gives a positive result; different signs give a negative result. Subtracting a negative number is the same as adding its opposite.' },
  percent: { name: 'Percentages', text: 'Per cent means "out of 100": p% of n = (p/100) × n.' },
  exponents: { name: 'Exponents', text: 'aᵐ × aⁿ = aᵐ⁺ⁿ, (aᵐ)ⁿ = aᵐⁿ, a⁰ = 1 (a ≠ 0) and a⁻ⁿ = 1/aⁿ. 0⁰ and 0 raised to a negative power are undefined.' },
  roots: { name: 'Square roots', text: '√a is the non-negative number whose square is a, defined for a ≥ 0 in the real numbers. Simplify by taking out square factors: √12 = √(4·3) = 2√3.' },
  likeTerms: { name: 'Like terms', text: 'Terms are "like" when they have exactly the same variables raised to the same powers (3x² and -5x² are like terms; 3x² and 3x are not). Only like terms can be added or subtracted.' },
  distributive: { name: 'Distributive property', text: 'a(b + c) = ab + ac: the factor outside the brackets multiplies every term inside.' },
  factoring: { name: 'Factoring', text: 'Factoring writes a polynomial as a product. Always take out the greatest common factor first, then look for special patterns (difference of squares a² - b² = (a - b)(a + b), perfect squares) or factor trinomials. A value r is a root exactly when (x - r) is a factor.' },
  balance: { name: 'Solving equations', text: 'An equation is a balance: doing the same operation to both sides keeps it true. Undo operations in reverse order to isolate the variable, then check by substituting the answer into the original equation.' },
  quadratic: { name: 'Quadratic equations', text: 'Write the equation as ax² + bx + c = 0. Factor if possible (zero product property), otherwise use x = (-b ± √(b² - 4ac)) / (2a). The discriminant b² - 4ac tells you how many real solutions there are: positive → two, zero → one, negative → none.' },
  literal: { name: 'Rearranging formulas', text: 'Treat the other letters like numbers and isolate the requested variable using inverse operations. Dividing by an expression is only allowed when that expression is not zero.' },
  systems: { name: 'Systems of linear equations', text: 'A solution must satisfy every equation at once. Elimination adds multiples of equations to remove a variable; substitution replaces a variable using another equation. Two lines can meet once (one solution), be parallel (no solution) or be the same line (infinitely many).' },
  polydiv: { name: 'Polynomial division', text: 'Long division of polynomials works like numerical long division: divide the leading terms, multiply, subtract and repeat. Dividend = divisor × quotient + remainder.' },
  functions: { name: 'Functions', text: 'A function assigns exactly one output to each input. f(3) means: substitute 3 for the variable in the rule of f.' },
  slope: { name: 'Slope and intercepts', text: 'The slope m = rise/run = (y₂ - y₁)/(x₂ - x₁) measures steepness. In y = mx + b, b is the y-intercept (where x = 0). The x-intercept is where y = 0. Vertical lines have undefined slope; horizontal lines have slope 0.' },
  parabola: { name: 'Quadratic functions', text: 'The graph of y = ax² + bx + c is a parabola with axis of symmetry x = -b/(2a). It opens upward when a > 0 (vertex is a minimum) and downward when a < 0 (vertex is a maximum).' },
  trig: { name: 'Trigonometry', text: 'In a right triangle, sin θ = opposite/hypotenuse, cos θ = adjacent/hypotenuse, tan θ = opposite/adjacent (SOH CAH TOA). Special angles: sin 30° = 1/2, sin 45° = √2/2, sin 60° = √3/2. tan is undefined where cos θ = 0 (for example 90°).' },
  domain: { name: 'Undefined operations', text: 'Division by zero, square roots of negative numbers and logarithms of zero or negative numbers are undefined in the real numbers.' },
};

export function conceptsFor(task: MathTask, extras: readonly string[] = []): Concept[] {
  const keys: Record<MathTask, string[]> = {
    arithmetic: ['order'], percent: ['percent'], simplify: ['likeTerms', 'distributive'], factor: ['factoring'],
    'linear-equation': ['balance'], 'quadratic-equation': ['quadratic', 'factoring'], 'polynomial-equation': ['factoring', 'quadratic'],
    'literal-equation': ['literal'], system: ['systems'], 'polynomial-division': ['polydiv'], 'function-evaluation': ['functions'],
    'line-features': ['slope'], 'two-point-slope': ['slope'], 'quadratic-features': ['parabola'], graph: ['functions'],
    'check-work': ['balance'], trigonometry: ['trig'],
  };
  return [...new Set([...keys[task], ...extras])].map((k) => C[k]!).filter((c) => c !== undefined);
}

export const EXAM_TIPS: Readonly<Record<MathTask, readonly string[]>> = {
  arithmetic: ['Write one operation per line so a slip is easy to find.', 'Estimate first: a rough answer catches large mistakes.'],
  percent: ['Convert the percentage to a fraction or decimal before multiplying.'],
  simplify: ['Underline like terms before combining them.', 'Watch the sign in front of each bracket when expanding.'],
  factor: ['Always look for a common factor first.', 'Check a factorization by expanding it again.'],
  'linear-equation': ['Do the same operation to both sides and write each step on a new line.', 'Substitute your answer into the original equation to check it.'],
  'quadratic-equation': ['Set the equation equal to zero before factoring.', 'Compute the discriminant first to know how many solutions to expect.', 'Never divide both sides by x: you may lose the solution x = 0.'],
  'polynomial-equation': ['Use the rational root test: try factors of the constant divided by factors of the leading coefficient.'],
  'literal-equation': ['Circle the variable you are solving for and move everything else away from it.'],
  system: ['Label your equations (1), (2), … and state which ones you combine.', 'Check the solution in every original equation.'],
  'polynomial-division': ['Write missing powers with a 0 coefficient (for example x³ + 0x² + 0x - 1).'],
  'function-evaluation': ['Put the input in brackets when you substitute, especially negative numbers.'],
  'line-features': ['Rearrange to y = mx + b before reading the slope.'],
  'two-point-slope': ['Keep the same point order in the numerator and denominator.'],
  'quadratic-features': ['The vertex x-coordinate is -b/(2a); substitute it to get the y-coordinate.'],
  graph: ['Label axes, intercepts and the vertex or asymptotes on your sketch.'],
  'check-work': ['Check each line against the previous one, not only the final answer.'],
  trigonometry: ['Check whether your calculator is in degrees or radians.', 'Memorize the special-angle values for 30°, 45° and 60°.'],
};
