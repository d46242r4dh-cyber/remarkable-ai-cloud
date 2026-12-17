# F14 Handwritten Variable Intelligence — Research (Agent 11, PART G)

**Status:** Research + isolated prototype · **Created:** 2026-12-15
**Prototypes:** [`expression.ts`](../../prototypes/agent11/expression.ts) (bounded reader + prototype unit table), [`variables.ts`](../../prototypes/agent11/variables.ts) (scoped symbol table) · tests in [`mathIntelligence.test.ts`](../../tests/research/agent11/mathIntelligence.test.ts)
**Classification:** class 3 (software, synthetic) · class 4 for real handwriting (recognition unverified). **Not a solver:** Agent 3 owns calculation.

## 1. Current state in the project

- Agent 3: variables exist **per request only** (`EvalContext.vars` filled from Agent 2 context lines matching `VAR_DEF`); no persistent or named scopes; units only in the physics module (`Dim` 5-tuple).
- Agent 2: `analyzeContext` extracts up to 40 `symbol = value [unit]` definitions from the same export with provenance and flags conflicting redefinitions for clarification; units not checked dimensionally.
- Agent 8: proposes a page symbol table used only to raise flags, never to rewrite readings.
- Agent 10: "Your variables" block showing provenance ("m = 2 kg (page 2)").

The gap: a **scoped, versioned, provenance-carrying symbol table** that persists across requests on the same notebook and relates expressions to each other.

## 2. Synthetic example

```
m = 5 kg          constant      m  [kg]          line ln_0_1
a = 3 m/s²        constant      a  [m·s^-2]      line ln_0_2
F = ma            formula       F  ← {a, m}      line ln_0_3   note: read "ma" as m·a (both defined)
F = 15 N          stated result F  [kg·m·s^-2]   line ln_0_4   (a written result of F's formula)
```

The prototype recognizes that `F = ma` depends on `m` and `a`, that `ma` is a product only because both letters are defined (and reports this reading), and that `F = 15 N` is a *written result* of the formula, not a redefinition.

## 3. Design elements (all demonstrated)

| Element | Prototype behaviour | Production note |
|---|---|---|
| Statement kinds | constant, formula, stated-result, query, equation, expression, unparsed | Agent 2/3 vocabulary to align |
| Symbols | Latin letters, subscripts `v_0`, Greek (`ω` → `omega`), multi-letter names when not decomposable | Agent 8 Greek/Latin ambiguity pairs apply |
| Implicit multiplication | `ma` → `m·a` only if `ma` undefined and each letter defined; note recorded | Never silent (Agent 8) |
| Unit vs symbol ambiguity | `2 m` with `m` defined → product, noted; otherwise metre | Genuinely ambiguous: Agent 10 clarification UX |
| Units | SI dimension vectors (kg, m, s, A, K) with prefixes for a tiny synthetic table | **Use Agent 3 `units.ts`** in production |
| Scope | `page` (default) or `notebook` (opt-in); never cross-notebook; supplying another notebook's line throws | Matches Agent 2 same-export isolation |
| Ordering | No forward references: a use before a definition is an `undefined-reference` issue | |
| Versions / provenance | Every binding records line id, page, version; full history kept | Line ids from stable region identity (A5 P3) |
| Conflicts | Different redefinition → `conflict` (latest-wins never assumed); explicit `correction:` / `I meant` / `should be` supersedes | Same rule as Agent 2 |
| Uncertainty | confidence < 0.6 → `uncertain` issue; such bindings cannot feed a delivered result | |
| Bounds | 400 lines, 200 symbols, 16 versions/symbol; expression 300 chars, depth 24, 400 nodes | Mirrors A6 §F |

## 4. Scoping model (proposal)

1. **Page scope (default):** definitions are visible to later lines of the same page.
2. **Notebook scope (opt-in per notebook, owner setting):** definitions on earlier pages are visible on later pages; the latest *non-conflicting* definition wins; conflicts across pages require clarification.
3. **Explicit constants:** a future written form ("Given: g = 9.8 m/s²" or a "Constants" page) could mark notebook-wide constants without enabling full notebook scope (Agent 10 decision).
4. **Never cross-notebook** without the per-request context grant of [ADVANCED-CONTEXT-ARCHITECTURE.md](ADVANCED-CONTEXT-ARCHITECTURE.md).
5. **Stale definitions:** a definition from an older snapshot whose line no longer exists in the newest export is removed (deleted-page handling as in search).

## 5. Persistence and privacy

A persistent symbol table contains notebook content (values, symbol names) → private storage only, per notebook, deleted with the notebook's learning/conversation data (C5/C7 deletion scopes), off unless the feature is enabled. Store line identities and values, not page images.

## 6. Recommendations

- **Agent 3:** offer a `Scope`/`Environment` input type (bindings with units and provenance) to `analyzeMath`, replacing ad-hoc `VAR_DEF` parsing; keep evaluation, unit algebra and solving in Agent 3. Unit-aware values are needed in the maths engine, not only physics.
- **Agent 2:** pass definitions with provenance and confidence (already extracted) as structured context rather than text lines.
- **Agent 8:** symbol-level confidence and alternatives (Greek/Latin, `x`/`×`, `1`/`l`) for variable names — variable intelligence is only as good as symbol recognition.
- **Agent 5:** additive contract field, e.g. `AnswerRequest.definitions?: readonly { symbol, valueLatex, unit?, source, confidence, version }[]` (proposal only).
