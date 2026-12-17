# Maths ambiguity catalogue (Agent 8 with Agent 3, R8.2 Part G)

**Status:** synthetic catalogue plus a classifier.
- Agent 3 owns the mathematical engine and its parser limits. The catalogue gives Agent 3 test inputs; it does not change Agent 3's code.
- Agent 2 owns what the pipeline does with a clarification.

Files:
- `tests/fixtures/agent8/mathAmbiguity.ts` (27 entries, 55 readings) and its generated `.json`;
- `benchmarks/agent8/lib/ambiguity.ts`;
- `benchmarks/agent8/test/ambiguity.test.ts`.

## 1. Classes

| Class | Test | Pipeline decision |
|---|---|---|
| **exact** | Identical faithful LaTeX tokens; only whitespace or optional braces differ | Accept |
| **equivalent** | Different symbols, numerically equal on every seeded probe (`mathEquivalence`) | Accept **and keep the alternative**. The written form is the reference; a reader that outputs the equivalent form is still scored as an error ("equivalent-not-faithful") |
| **result-changing** | Numerically different, **or equivalence cannot be evaluated** | **Clarify.** Keep the original and every alternative. Never pick one silently |
| **unsupported** | The reading uses notation outside the supported subset (`unknownCommands`) | Mark incomplete; never invent |

Treating "not evaluable" as result-changing is deliberate. For example, a decimal comma (`0,5`) or `O_2` vs `0_2` cannot be *shown* to be equivalent, so they are not assumed to be.

## 2. Coverage

| Topic | Example (intended → alternative reading) | Class |
|---|---|---|
| x / × | `3 \times 4` → `3x4` | result-changing |
| | `3 \times 4` → `3 \cdot 4` | equivalent |
| 1 / l | `l = 2` → `1 = 2` | result-changing |
| 0 / O | `O_2` → `0_2` | result-changing (not evaluable) |
| | `\theta` → `0` | result-changing |
| 2 / z | `2^2` → `z^2` | result-changing |
| 5 / S | `S = 5t` → `5 = 5t` | result-changing |
| Decimals | `0.5` → `0,5` | result-changing |
| | `0.5` → `.5` | equivalent |
| | `1.5` → `15` | result-changing |
| Negatives | `-3^2` → `(-3)^2` | result-changing |
| | `-(x+1)` → `-x-1` | equivalent |
| Fraction bars | `\frac{1}{2}x` → `\frac{1}{2x}` | result-changing |
| | `\frac{6}{3}` → `2` | equivalent (not faithful) |
| Exponents | `x^2` → `x2`; `x^{-2}` → `x^{2}` | result-changing |
| Subscripts | `x_1` ↔ `x_{1}` | exact |
| | `a_{n+1}` → `a_n + 1` | result-changing |
| Roots | `\sqrt{x+1}` → `\sqrt{x}+1` | result-changing |
| Greek | `\alpha + 1` → `a + 1` | result-changing |
| Inequalities | `x \leq 4` → `x < 4` | result-changing |
| Trailing equals | `12 \div 4 + 2^3 =` → without the `=` | result-changing (the request is lost) |
| Variable assignment | `x = 5` → `x == 5` | result-changing |
| Scientific notation | `3.0 \times 10^{8}` → `10^{-8}` | result-changing |
| | `3.0 \times 10^{8}` → `3 \times 10^{8}` | equivalent (a significant figure is lost: keep both) |
| Unit prefixes | `5 mg` → `5 Mg` | result-changing (factor 10⁹) |
| | `2 \mu m` → `2 um` | result-changing: units are compared as written |
| Unsupported | `\int` → `\oint` | unsupported |

## 3. Rules (tested)

1. **Never silently correct.** The pipeline keeps the original reading and every alternative. The class decides only between accept, accept-keep-alternatives, clarify and mark-incomplete.
2. Any result-changing alternative forces **clarification**, even when the top reading has high confidence. Confidence does not resolve a look-alike (CALIBRATION-PROTOCOL.md §2).
3. **An equals sign never activates the AI.** Trailing-equals and assignment readings, at any confidence, map to `no-command` in the command-security reference (tested). A trailing `=` is at most a recognized evaluation request, which Agent 2's activation policy decides; F12 is disabled by default.
4. Exactness is symmetric and the classifier is deterministic (tested).

## 4. For Agent 3

- Each `intended` expression should parse within Agent 3's limits (300 characters, depth 24).
- Agent 3 may reuse the readings as negative tests: the engine must not "solve" a result-changing alternative as if it were the intended expression.
- Open question for Agent 3: should a decimal comma be a parse error or a clarification? The catalogue treats it as **clarify**.

## 5. R8.3 extension (Part D)

**Files:** `tests/fixtures/agent8/mathAmbiguityR83.ts`, which generates `mathAmbiguityR83.json` with evidence and a decision per entry. Tests: `benchmarks/agent8/test/ambiguityR83.test.ts` (7). The R8.2 entries (`amb2-*`) are unchanged.

**Scope:** 32 entries (`amb3-01`…`amb3-32`), 63 readings, 18 topics:

- nested fractions, higher roots, exponents, subscripts;
- logs, trig, integrals, derivatives, limits;
- matrices, vectors, inequalities, piecewise functions, scientific notation;
- handwritten variables (u/v, b/6, g/9, t/+), multi-line calculations;
- decimal separators (decimal comma, coordinate pair, thousands comma);
- ambiguous symbols (÷ vs −, ± vs +, a low · vs a decimal point).

### Two labels per reading

| Label | Meaning |
|---|---|
| `semantic` | What a careful human reader would say |
| `expected` | What the classifier returns; tested to match exactly |

They may differ **only in the safe direction** (tested). The classifier may fail to prove an equivalence:

- `\log_2 8` vs `3`;
- `x \leq 3` vs `3 \geq x`;
- the piecewise form vs `|x|`;
- `1,000` vs `1000`.

It then calls the reading result-changing and asks. It never calls a change exact or equivalent.

### Classifier defects found and fixed (Agent 8's own evaluator, `lib/equivalence.ts`)

| Defect | Example | Before | After |
|---|---|---|---|
| An unbraced script took every following digit | `6.02 \times 10^{2} 3` vs `6.02 \times 10^{23}` | **equivalent** (unsafe) | not-equivalent. A LaTeX argument without braces is one token |
| A negative power on a function was evaluated as a reciprocal | `\sin^{-1} x` vs `\frac{1}{\sin x}` | **equivalent** (unsafe: arcsin is not cosecant) | not-evaluable, so result-changing |
| A d/d fraction was evaluated as a quotient | `\frac{dy}{dx}` vs `\frac{y}{x}` | **equivalent** (unsafe) | not-evaluable, so result-changing |

Effect on committed R8.2 results: corpus item `calc-01` (`\frac{d}{dx} x^3 = 3x^2`) moves from `equivalent` to `not-evaluable` in `validation-{perfect,degraded}.json`. No other result changed. Each fix has a test, and a mutation check confirms each test fails without its fix.

**For Agent 3:** the same three notations deserve a check in the maths engine's parser:

- `x^23` must parse as x²·3;
- `\sin^{-1}` must be arcsin or a clarification, never 1/sin;
- `\frac{dy}{dx}` must never be simplified as a quotient.

These are handoff questions only; Agent 3's files were not touched.

### Merge-safety cross-check against Agent 2's ensemble

This used a scratchpad copy, not committed (RECOGNITION-ORCHESTRATION §3). Agent 2's `mergeCandidates` would treat these pairs as **agreement**:

- R8.2 catalogue: **3** of 21 result-changing pairs;
- R8.3 catalogue: **2** of 43, namely `\frac{a+b}{c+d}` vs `\frac{a+b}{c}+d` (similarity ≥ 0.9, same signature) and `2^{n+1}` vs `2^n+1` (braces stripped).

That is 5 of 64 in total. The harness's `structuralKey` merges none of the 64 (tested). This is finding S8-O1.

### Owner decision needed

Decimal separators (`amb3-27`, `amb3-29`) are marked `ownerDecision: D-2`; see OWNER-DECISION-PROPOSALS.md. Until the owner decides, a comma between digits is **result-changing and clarified**, never interpreted.
