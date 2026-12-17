# F12 Handwritten Equals-Sign Detection — Research (Agent 11, PART F)

**Status:** Research + isolated prototype · **Created:** 2026-12-15
**Prototype:** [`prototypes/agent11/equalsClassifier.ts`](../../prototypes/agent11/equalsClassifier.ts) · tests in [`mathIntelligence.test.ts`](../../tests/research/agent11/mathIntelligence.test.ts)
**Classification:** manual (via `ANSWER`) 4 · classifier 3 · automatic mode 5 and policy-gated (disabled by default; never enabled without explicit approval, SPEC §4.3).

## 1. Three separate responsibilities

| Step | Question | Owner | Output in prototype |
|---|---|---|---|
| 1 Recognize | Is this glyph an `=` (and not `-`, `≈`, `≡`, two stray strokes)? | Agent 8 research, Agent 2 recognition | `hasEquals` + `ambiguous` when confidence < 0.85 or alternatives exist |
| 2 Interpret | Is the line a complete expression awaiting a value, or an assignment, equation, intermediate step, chain, query? | Agent 2 / Agent 3 | `category` |
| 3 Authorize | May the system compute and deliver a result? | Activation policy (Agent 2), lock state, owner | `decideEqualsAssistance()` |

**Rule enforced by the prototype:** step 1 and 2 never authorize. `classifyLine().activates` is the literal `false`. Under the current policy, step 3 succeeds **only** when an explicit `ANSWER` event already exists for the region, the AI is unlocked, exam mode is off, recognition coverage is complete and a ledger key is reserved.

## 2. Categories (prototype)

| Category | Examples | Meaning for assistance |
|---|---|---|
| `trailing-complete` | `3 + 4 =`, `\frac{1}{2} + \frac{1}{3} =`, `6.02e23 * 2 =` | Only category ever eligible for a future automatic mode |
| `trailing-incomplete` | `(2 + 5 =`, `3 + =` | Never computed; clarification if `ANSWER` |
| `assignment` | `m = 5 kg`, `F = ma` | F14 definition, not a request |
| `equation` | `2x + 3 = 7`, relations with `≤ ≠ ≈` | Solve only with `ANSWER` (Agent 3) |
| `intermediate-step` | `= 4 + 3` | Part of worked steps (F20) |
| `chain` | `2 + 3 = 5 = 10/2` | Step checking (F19/F20), not a request |
| `query` | `x = ?`, `v =` | Asks for a symbol's value; still needs `ANSWER` |
| `ambiguous` | low confidence; `=` with `-` alternative | Fail closed |
| `no-equals` | `x + 2` | — |

Covered situations from the assignment: simple arithmetic, fractions, algebra, equations, scientific notation (`e` notation; `×10^` via normalization), physics calculations (with units on assignments), multi-line expressions (continuation lines classified as `intermediate-step`), equals signs inside ordinary equations, incomplete expressions, ambiguous handwriting.

## 3. Hard problems (research items)

1. **`=` vs `-` and stroke pairs.** Two short horizontal strokes are an `=` only with consistent length and spacing; Agent 8's ambiguity set should add an `=`/`-`/`≈` pair with synthetic stroke variants. Geometry features (two near-parallel strokes, vertical gap < 0.6 × length) are cheap to compute **if strokes are available** (export format unknown, X1).
2. **Trailing position.** "Nothing to the right" must be established on the page geometry, not on the recognized string (a recognizer may drop a faint digit). Requirement: the region to the right of `=` (up to the line end or margin) contains no ink above a threshold.
3. **Multi-line expressions.** A trailing `=` on a line that continues on the next line is common; require the next line not to start with an operator.
4. **Completed answers.** `3 + 4 = 7` is not a request; automatic mode must never "check" it unprompted (that would be an unsolicited correction, forbidden by SPEC §4).
5. **Identity.** A future automatic trigger needs its own stable identity (stroke digest of the expression + `=`), distinct from `ANSWER` ledger keys, so editing the expression later creates a new identity and the old one is never re-answered (A5 P3 `CommandIdentity`).

## 4. Future opt-in automatic mode (not authorized)

Minimum conditions, all required (implemented as a decision function, not as behaviour):
- `smartMath.autoEqualsSign = true` **and** separate owner approval of the feature (`ownerApprovedAutomaticMode`);
- category `trailing-complete` with confidence ≥ 0.85 and no alternatives;
- unlocked, no exam lock, same lock epoch from detection to delivery;
- complete batch recognition (S6-D01);
- ledger reservation for the expression identity;
- engine-verified result only (no model-generated numbers);
- per-notebook enablement (e.g. only in a designated "Maths scratch" notebook) — recommended to Agent 10/owner;
- delivery still as a new document (no inline result until F15 native exists).

## 5. Recommendations

- Agent 2: keep `ANSWER` authoritative; treat a trailing `=` directly above `ANSWER` as the question boundary marker (improves question extraction).
- Agent 3: accept `trailing-complete` expressions as "evaluate LHS" (resolves A5 D-07 "trailing `=` refused") — calculation logic stays with Agent 3.
- Agent 8: add `=`-vs-`-` and trailing-ink tests to the recognition trial.
- Owner: decide later whether automatic mode is wanted at all; the prototype shows it can be fenced, not that it should be enabled.
