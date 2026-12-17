# Math intelligence v3 — variables, equals, recalculation (F11.3 Parts E, F, G)

**EXPERIMENTAL, synthetic only.** New modules:
- `prototypes/agent11/mathIntelligenceV3.ts` (E, F);
- `prototypes/agent11/recalcV3.ts` (G).

All F11.1 and F11.2 modules are preserved unchanged; v3 wraps them. Agent 3's academic engine stays authoritative for
calculation. v3 is a pre-engine layer that prepares definitions, provenance and clarifications. Its output maps onto
Agent 5's `AnswerRequest.definitions?: {symbol, meaning, source}[]` (I6 §4) and is never a competing engine.
`authorizesAnswer: false` everywhere.

## Part E — handwritten variable intelligence

### E.1 Gaps found in the F11.2 reader (probed [S], kept as history; fixed in v3 by pre-normalisation)

| Input | v2 behaviour | v3 |
|---|---|---|
| `c = 3.0 \times 10^8 m/s`, `3.0 × 10^{8}`, `6.02 x 10^23` | unit read as variables `m`, `s` (missing) | `3.0e8` etc.; tagged `scientific-notation` |
| `θ_0 = 0.5` | normalised to ` theta _0` → **line silently dropped** | `theta_0` |
| `\vec{F} = 5 N`, `\hat{n} = 1` | unparsed → **silently dropped** | reported `unsupported-notation`; never evaluated as a magnitude; blocks only targets that depend on it |
| `\Delta t = 2 s` | `Delta` and `t` missing | `Delta_t` |
| `f = 50 Hz` | blocked (unit) | `s^-1` |
| `ω = 2 π f` | read as constant 2 with unit "pi f" | coefficient product; π as a **disclosed** built-in constant (unless the owner defines `pi`) |
| `x0 = 3 m` (left side) | read as an equation | `x_0` (subscript by convention) |
| `E = m c2` (right side) | — | **clarification**: `c_2`, `c^2` or `c × 2`? Never chosen silently |
| `x + y = 10`, `x - y = 2` | x, y "missing" | an **equation system** for Agent 3 (R9-X02), not missing or conflicting definitions |
| `x > 0`, `0 < p ≤ 1`, `y \neq 0` | unparsed | domain restrictions, checked against values |

### E.2 Guarantees
- **Every input line is accounted for:** `accounting[]` has one entry per input line, with disposition `used`, `prose`, `struck`, `unsupported-notation`, `domain-declaration`, `ambiguous-token`, `equation-system` or `unparsed`.
- **Never a silent choice:**
  - Conflicting definitions produce a `conflicting-definitions` clarification listing **every** candidate (value, unit, line id, page, line), unranked.
  - Only an explicit written correction (`correction: m = 5 kg`) resolves a conflict.
- **Material vs non-material uncertainty** is always judged relative to the target:
  - **Material:** some recognition reading changes the target. The target is blocked and a `material-uncertainty` clarification lists each reading with the target value it would produce. This follows Agent 8 S8-O1.
  - **Non-material:** the target does not depend on the uncertain symbol, or every reading gives the same target. The value may be used, **always with a disclosure**.
  - **Unknown** (no target): treated as material.
- **Also covered:** derived variables, explicit corrections, cross-page definitions (provenance keeps notebook, page and line), circular dependencies, missing values and dimensional inconsistency (which blocks the target). These come from the preserved v2 report and are now surfaced as clarifications.
- **Thresholds remain provisional:** Agent 8 confirms no calibrated values exist (refresh C-5). v3 adds no new thresholds; materiality is computed rather than thresholded.

## Part F — equals detection

- **`classifyDerivation`** groups multi-line derivations: a line beginning with `=` or `≈` continues the previous expression.
  - It reports the steps, the final expression and whether the derivation ends with an open `=` (trailing equals).
  - It never evaluates or activates anything.
- **`decideEqualsV3`** keeps recognition (`recognizedAs`) separate from authorization (`decision`):
  - **Printed, imported and generated** lines are recognized, but `requestEligible: false`. They can never be the request, **even under ANSWER**; they may only be context.
  - **Historical** ink (`inkEpoch` < current activation epoch) is never eligible for automatic help.
  - Comparisons, approximations, chemical equations, struck lines and repeated equals are never automatic (v2 rule, retested).
  - **Under the current policy only ANSWER authorizes.** No automatic equals activation is enabled; the hypothetical approved mode exists only in tests, to prove the extra refusals.

## Part G — recalculation proposals

`RecalculationWorkflowV3` (state machine: propose → preview → owner approval → delivery plan):

| Requirement | Implementation |
|---|---|
| multiple dependent variables | transitive dependents recomputed (example: m → F and p, on another page) |
| changed units / corrected definitions / changed assumptions / formula change / added / removed | `Change.kind` |
| invalidated results | written results that became stale are listed (`invalidated`), never overwritten |
| cross-page, circular, missing information | cross-page sources are included; circular or missing dependents are `blocked` with clarifications and are never delivered |
| **approval binding** | `Approval3 = {proposalId, sourceRevision, activationEpoch, approvedBy:'owner'}`; `sourceRevision` digests exactly the **relevant** lines (defining lines of every changed or affected symbol and their inputs, domain lines, removed lines) |
| invalidate on relevant change | every preview, approval and delivery recomputes the revision from the live lines. A relevant edit → `SOURCE_CHANGED`, the proposal is superseded. An **unrelated edit does not** invalidate (tested) |
| concurrent edits | the same check at each step; an edit between approval and delivery stops delivery |
| duplicate / expired / cancelled | proposal id from scope + revision + changes; an open duplicate returns the same record, a terminal duplicate is refused; 15-minute TTL; cancel releases the reservation |
| lock / unlock / exam lock | `onEpochChange('LOCKED' \| 'EXAM_MODE' \| 'UNLOCKED')` ends every open proposal; a new epoch never revives an old approval |
| restart recovery | `snapshot()` / `restore()`: approvals do **not** survive (approved → previewed, re-approval required); delivered ledger keys **do** (no duplicate delivery). A corrupt snapshot fails closed: delivery is refused (`LEDGER_UNVERIFIED`) until `confirmLedger()` receives the authoritative keys (Agent 5 ledger) |
| never automatic | no path to delivery without preview plus owner approval; delivery returns a **plan** for a **new** annotated copy (`annotated-v1`, `modifiesOriginal: false`) containing only recomputed items; blocked items are listed as excluded |

## Tests

`tests/research/agent11/mathIntelligenceV3.test.ts` contains 27 tests: notation 4, definitions 6, uncertainty 4, equals 5,
recalculation 8.

## Coordination

| Agent | Request |
|---|---|
| 3 | `definitions?` handoff format; equation-system solving; the dimension API remains Agent 3's (refresh C-7) |
| 2 | v3's `accounting` dispositions as a context-assembly input; printed/imported origin marking on lines (needed by `decideEqualsV3`) |
| 8 | dataset items for `c2`-type tokens, vector notation, Greek+subscript, scientific notation variants; materiality as a calibration target in place of raw thresholds |
| 5 | `sourceRevision` and `activationEpoch` as the approval-binding fields of `recalculationProposal` (I6 :24 currently says request key + input digest) |
| 6 | independent tests (Part L) |
