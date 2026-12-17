# Agent 3 contract proposals — compatibility matrix (Batch 3, section K)

**Scope.** This document is a design only. Nothing in `src/contracts` was changed. The contract owner is Agent 5; Agent 6 signs off on security gates.

**Sources compared:**
- Agent 3's seven proposals (`CONTRACT_PROPOSALS.md`, Batch 2);
- Agent 2 proposals P-1 to P-13;
- Agent 5 I4-CONTRACT-FINAL (`claude/laughing-carson-w2zon4` @ `33c3a1f`), parts P1 to P7;
- Agent 6 security acceptance gates (S2, `e94df87`);
- Agent 9 R9.1 findings (`85cd06e`).

**Rule for every row:** an optional field may add information, but it must never weaken a guarantee. If a field is absent, consumers behave exactly as they do today: they treat the result as unverified and keep the answer withheld where it is withheld now.

## 1. Matrix

| Agent 3 proposal | Agent 2 | Agent 5 (I4) | Agent 6 gates | Agent 9 | Conflict / decision needed | Recommended resolution |
|---|---|---|---|---|---|---|
| **§1 Provenance per section** (`deterministic-engine`, `curated-knowledge`, `course-material`, `llm-generated`) | P-11 `provenance.origin`: `engine`, `course-material`, `general-knowledge`, `standard-hint`, `study-service`. **No curated value.** P-1 treats `source: 'engine'` as an answer | I4 dropped the I3 provenance list. P1 has section roles and Disclosure, not origin | §2.13 evidence `curated` must be distinguishable | **R9-I01**: curated biology dropped at integration | Is curated reference content a distinct origin? | Add `curated-reference` to P-11 `origin`, or a boolean `curated` on the section. Never map curated to `engine`. Fixes R9-I01 |
| **§2 Visualization** `visual?` | P-5 `figures?: Figure[]`, max 6, Agent 2 owns `validateFigure` | P1 limits: ≤ 2000 points per series, document ≤ 64 KiB | Graph labels and accessibility text are data, never markup | — | Who owns the figure schema | Adopt Agent 2's P-5 as the shape. Agent 3's `visual.ts` emits it through an adapter in Agent 3's directory. Add `accessibility{summary, description}` (required, as `visual.ts` already emits) and `unit` per axis to P-5 |
| **§3 Error findings** `findings` | No proposal | P5 `studentWork?{correct, firstErrorLine?}` | Findings must not reveal withheld corrections (D-06) | R9-M01 (never "correct" with an unchecked line) | P5 has only one line and a boolean | Keep P5 as the minimum. Add an optional `findings[]{kind, line, confidence, issue, correction?}`, where `correction` obeys Disclosure. `correct: true` is allowed only when every line was checked |
| **§4 Verification** `{method, passed, detail, kind}` | P-9 `verification{method, checks[]}`, `AnswerSection.verified?` | **P5 labels:** `verified-exact`, `verified-symbolic`, `numerically-consistent`, `approximate`, `failed`, `unverified`. **P5 check kinds:** `exact-arithmetic`, `independent-symbolic`, `numerical-consistency`, `domain`, `units`, `approximate`. `verified === true` only for `verified-exact` and `verified-symbolic` | §2.7: verified only when an independent check ran and agreed. §2.13: `checked`, `rule`, `curated`, `approximate`, `unchecked`. F04b: label any unchecked number | S6-F15 | **Physics.** An independent forward or energy check agrees to 1e-9 but is floating-point, so P5 calls it `numerically-consistent` and `verified: false`. Agent 3 currently sets `verified: true` for such checks | **Decision for Agent 5:** either accept a `verified-checked` label (independent recomputation by a different method, tolerance stated), or accept that physics results show "numerically consistent", not "verified". Agent 3 supports both: `evidence.label` already emits `verified-checked`, and `isVerifiedLabel()` can be switched to P5's strict rule in one place |
| **§5 Confidence and uncertainty** | P-10 recognition `alternatives` (≤ 3), `struck`, `region` | P1 Disclosure `unknown` counts as disclosing | Uncertainty must fail closed | — | none | Agent 3's `prepareRecognized` reads P-10 fields directly. `resolveReadings` (Batch 3) separates uncertainty that changes the answer from uncertainty that does not. No contract field is needed beyond P-10 |
| **§6 Learning signals** | No proposal | P6: one authorization, owned by Agent 4 | Learning data stays transient here; Agent 4 owns memory | — | none | Agent 4 imports `learningSignal()` (v2) from Agent 3's directory. If it becomes a contract, add it as `SolverResult.learning?`, with `difficultyBasis: 'rule-based'` required |
| **§7 Hint and solution authorization** (`hints-only`, `first-step`, `full`) | P-12 `solution: allowed \| withheld` ("withheld always wins") | P1 Disclosure `none`, `intermediate`, `protected`, `unknown`; P6 single authorization (Agent 4) | D-06 (hints-first leak) must stay closed | A5 hints-first finding | **Name clash:** Agent 3's "Disclosure" ≠ Agent 5's Disclosure | **Withdraw** Agent 3's §7 name and adopt Agent 5's P1 Disclosure plus P6. Agent 3 maps internally: `hintsFirst` → every answer or correction item `protected`; worked solution → `intermediate` |

## 2. Field mapping from Agent 3's results (no contract change needed today)

| Agent 3 `ScientificResult` / rendered result | Contract today (`AnswerSection`, `SolverResult`) | I4 P5 target |
|---|---|---|
| `answer.text` | section with `source: 'engine'` | `finalAnswer` (exact values as `{n, d}` when exact) |
| `answer.approximate` (string) | text line "Approximately: …" ("Rounded from: …" for a physics value given to significant figures) | check kind `approximate` |
| `answer.decimal` (string, R5) | text line "As a decimal: …" (exact, 1/2 = 0.5; not an approximation) | none |
| `verification{method, passed, detail}` | `verified` (boolean) plus a text section | `verification{label, checks[]}` |
| `evidence{category, label, checks[]}` (Batch 3) | extra field on the rendered result (ignored by current consumers) | `label` maps 1:1. `checks[].kind` uses P5's kinds |
| `work{status, findings}` | sections | `studentWork{correct, firstErrorLine}`; findings optional |
| `provenance` | `source` (`engine`, `general-knowledge`) | P-11 `origin` (with the curated value above) |
| `graphs`, `diagrams` | `plots?` | P-5 `figures?` |
| `hints` | sections (role hint) | P1 role `hint` with Disclosure |

## 3. Migration order (proposed)

This follows Agent 5's order: P3 → P2 → P4 → P1 → P5 → P6 → P7.

1. **P1 (Agent 5).** Agent 3 emits roles and Disclosure in its renderer. No behaviour change.
2. **P5 (owned by Agent 3).**
   - Add `verification{label, checks}`, `finalAnswer` and `studentWork` beside the current fields.
   - Keep `verified` computed as `label ∈ {verified-exact, verified-symbolic}`, plus `verified-checked` if Agent 5 accepts it.
   - Remove nothing in this step.
3. **R9-I01 (Agents 5 and 2).** Add the curated provenance value. Agent 2 keeps curated sections and labels them "Curated reference (not verified, not AI)".
4. **P6 (Agent 4).** Agent 3 reads the single authorization instead of `hintsFirst`, and keeps the redaction in `render.ts` as defence in depth.
5. **Figures.** Adopt P-5 and move `visual.ts` behind an adapter.
6. **Remove** the duplicated text-only verification section after all consumers read P5.

## 4. Acceptance criteria

| # | Criterion | Test that proves it (Agent 3 side) |
|---|---|---|
| A1 | No result with a failed check is `verified` or shown without "NOT VERIFIED" | `verification.test.ts` S6-F04b |
| A2 | Curated content is never `verified` and never `source: 'engine'` | `verification.test.ts` S6-F15; `biology/remediation.test.ts` |
| A3 | An approximation is a value string, never a boolean | `verification.test.ts` S6-F14; `advanced2.test.ts` |
| A4 | Withheld corrections and answers appear in no other field (hints, issue text, verification detail, learning hint ladder) | `math/remediation.test.ts` (hints-first), `adapters.test.ts` (hint ladder), `limits.test.ts` (hint mode) |
| A5 | `studentWork.correct` is true only if every line was checked | `math/remediation.test.ts` R9-M01; `physics/remediation.test.ts` (`workStatus`) |
| A6 | Absent optional fields leave behaviour unchanged | consumers' own tests (Agents 2 and 5); Agent 3 keeps every current field |
| A7 | Every value in a figure has a unit, a label and accessibility text | `adapters.test.ts` (visual specs) |
| A8 | Each label in `evidence.label` maps to exactly one P5 label, or to the pending `verified-checked` | `verification.test.ts` (evidence categories) |

## 5. Batch 4 additions (no shared contract changed)

All Batch 4 changes are additive fields on Agent 3's own types or new pure functions. Nothing in
`src/contracts/` was changed. Adopting any of them in a shared contract needs Agent 5 and the
project owner.

### 5.1 The nine evidence categories (`contractCategory()` in `shared/evidence.ts`)

| Batch 4 category | Derived from (Agent 3) | `verified` | Rule enforced (tested in `evidenceContract.test.ts`) |
|---|---|---|---|
| `exact` | evidence `exact` or `rule-based` | true when the exact check passed | — |
| `symbolic` | label `verified-symbolic` | true | Reserved: no engine path emits it today. Numerical agreement is never mapped here |
| `independent-numerical` | evidence `checked` or `numerical-evidence` | true only for `verified-checked` (physics, independent relationship, tolerance stated) | Sampled identities and central-difference derivatives are `verified: false`, note "not a proof" |
| `approximation` | evidence `approximate`, or an unchecked answer written with ≈ | false | — |
| `curated` | evidence `curated` or `suspected` | false | Curated biology (including Batch 4 relationships) is never verified |
| `failed` | evidence `failed` | false | A failed check is never shown as verified |
| `undefined` | status `undefined` | false | — |
| `unsupported` | status `unsupported` | false | — |
| `ambiguity` | status `ambiguous` | false | Distinct from `unsupported` (it asks for clarification) |
| *(gap)* `unverified` | an answer produced with no independent check (for example plain graph data) | false | **Decision for Agent 5:** none of the nine fits honestly. Proposed tenth category; it is never mapped to `unsupported` |

**Agent 2 (curated survival, R9-I01):** curated content must keep `curated` after composition.
`contractCategory()` gives the value to carry; mapping it to an engine/verified label is the
defect R9-I01 describes.

### 5.2 Additive fields and new tasks

| Item | Where | Consumers affected | Notes |
|---|---|---|---|
| `ErrorFinding.pattern?` | `shared/result.ts` | none required | Named mistake patterns (distribution, exponent rule, invalid cancellation, term moved without sign change, incorrect differentiation/integration) |
| `GraphData.guides?` | `shared/graphs.ts` | composer may draw dashed lines | Vertical, horizontal and oblique asymptotes; validated (finite, ≤ 10); listed in the accessible description |
| Tasks `connected-objects`, `angled-force`, `collision`, `oscillation` | physics | Agent 4 taxonomy falls into existing topics | Free-body diagrams use the existing `force-diagram` kind |
| Task `relationship` | biology | curated | 20 curated concept links; uncovered pairs refused |
| `analyzeVariables()`, `proposeRecalculation()` | `math/variables.ts`, `math/recalculation.ts` | Agent 11 (proposal workflow), Agent 2 (recognition input) | Pure; `activation: 'none'`; proposals never modify, deliver or activate |
| Hint ladder leak filter | `shared/learning.ts` | Agent 4 (`hintLadder`) | Same type; fewer hints only when a hint states the answer in an equivalent form |

### 5.3 Coordination requests (Batch 4)

| To | Request |
|---|---|
| Agent 5 | Decide whether the nine categories (plus the `unverified` gap) become a contract field; decide `verified-checked` (section 1, §4) and the default angle unit (R9-M08) |
| Agent 2 | Carry `curated` through composition (R9-I01, F15b); pass recognised variable lines with line id, page and confidence to `analyzeVariables`; draw `GraphData.guides` dashed |
| Agent 11 | Review `proposeRecalculation()` against the live-recalculation architecture; the proposal fields `modifiesNotebook/delivers/activates` are always false |
| Agent 4 | Confirm the stricter hint-ladder filter suits the adaptive layer; difficulty stays rule-based and never infers ability |
| Agent 9 | Re-verify all Batch 3 and Batch 4 fixes independently; confirm bar notation `|x - 2|` stays refused (guidance: write `abs(…)`) or agree a change |
| Agent 6 | Re-verify S6-F07r, F12, F16 and F17 fixes and the new modules' input bounds |
| Agent 10 | A dedicated pulley/connected-objects diagram kind (today: `force-diagram` with notes) |
