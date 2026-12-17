# I5: unified structured hint policy (Part D) and academic correctness (Part E)

Agent 5, 2026-12-15. Package P6; defects D-06, D-19, D-24, D-25 and D-28 (new).

**Implementations tested read-only:**

| Agent | Head | Component |
|---|---|---|
| A2 | `6f586fc` | Composition-time policy `src/ai/study.ts`, and the real answer flow |
| A4 | `839c16f` | Hint-only guard (session and `tutor()`) |
| A3 | `8cf7f09` | Deterministic hint mode |

**Position (OD-5, D5).** Structured authorization is the primary mechanism: the producer classifies every item, and anything unclassified counts as disclosing. Text matching is defence in depth only. **No implementation, and not this document, claims complete semantic prevention.** Hints must be useful and non-empty.

## 1. Agent 4's fixes are preserved and kept separate from Agent 2's defects

| Agent 4 case | `06c240d` (before) | `3c1cffb` (I4) | `839c16f` (I5) |
|---|---|---|---|
| 6: LaTeX carries the answer | fail | pass | pass |
| 7: plot discloses the root | fail | pass | pass |
| 8: no final answer known (D-19) | fail | pass | pass |
| Non-vacuity probe (generic hints present) | — | 18 "Hint" lines | 18 "Hint" lines |

Agent 4's closures of D-05 and D-19 apply **to Agent 4 only**. The same classes are still open in Agent 2's composition policy, which is a separate implementation on the delivered path (D-19 ×2 in `a2study.compat`).

## 2. Leak-class matrix

Key: **P** = passes; **F** = fails (defect); **n/t** = not tested for that implementation; **L** = documented limitation, not asserted.

| Leak class | A2 policy / flow | A4 guard | A3 hint mode | Reference (`contracts.test.ts` P6) | Test |
|---|---|---|---|---|---|
| Equivalent numbers (`4.0`, reversed `4 = x`) | F (4.0, D-25); P (reversed) | n/t | P | P | `a2study` ext |
| Fractions and decimals (`1/2`, `0.5`, `\frac`) | **F** D-25 ×2 | n/t | P (`3/4 + 1/6`) | P | `a2study`; `hintpolicy` [a3] |
| Scientific notation (`9.0 × 10^5`, `9.0e5`, `900000`) | **F** D-25 ×2 | P | P (kinetic energy) | P (I5 fixture extension) | `hintpolicy` |
| Value coinciding with a question number, or 0/1 | **F** D-28 ×2 | P | P | P (conservative generic) | `hintpolicy` |
| Corrected student answers | P (#16) / **F** (#16c, D-06) | n/t | **F** (`authorization.compat` 1, D-06) | P | `a2study`, `authorization.compat` |
| Clarification sections | **F** D-24 (policy and flow) | n/t | P (its clarifications carry no result) | P (screened like hints) | `a2study`, `hintpolicy` [flow] |
| Unsupported-answer sections | **F** D-24 | n/t | P | P | `a2study` |
| Graphs and diagrams (plot points, labels) | P | P | n/t (A3 `render.ts` diagram guard at `8cf7f09`; no adapter yet) | P | `a2study` #15, `hintpolicy` plot label |
| Tables and labels | P | P | n/t | P (table is never a hint field) | `hintpolicy` |
| Metadata (title, warnings, provenance, notices) | P | n/t | n/t | P | `hintpolicy` [flow] metadata |
| Conversation memory | P (only shown text is remembered) / **F** through D-24 (the leaked clarification is remembered) | P (memory off by default) | — | P | `hintpolicy` [flow] |
| Indirect hints ("one less than five") | **L** (delivered; reported by diagnostic) | n/t | — | P only by classification (`unknown` is withheld) | `hintpolicy`, `contracts.test.ts` |
| No final answer known | **F** D-19 ×2 | P | — | P (generic) | `a2study`, `authorization.compat` 8 |
| Useful non-empty hints | P | P | P | P (property test) | `hintpolicy` |

**Counts with all three implementations set:**

| File | Tests | Pass | Fail |
|---|---|---|---|
| `hintpolicy.compat` | 21 | 16 | 5 |
| `a2study.compat` | 22 | 14 | 8 |
| `authorization.compat` | 10 | 8 | 2 |

`hintpolicy.compat` failures: D-25 ×2, D-28 ×2, D-24 (flow).

**Historical check:** at Agent 2 `de97539`, the commit that introduced `study.ts`, `hintpolicy.compat` gives identical results, so D-28 and the scientific-notation form of D-25 are original.

## 3. Requirements for the unified policy (advisory, for Agents 2, 3 and 4)

1. **One implementation** (A4 owner), called by A2 and A3 (I4 P6 migration). Agent 2's own screen stays only as a second layer.
2. **Structure first.**
   - Every item carries `disclosure`.
   - LLM free text is `unknown` unless a deterministic producer classified it.
   - `clarification` and `unsupported` sections are screened like hints. **There is no exemption** (D-24).
3. **Protected values come from the engine** (`finalAnswer`, P5). A protected value is not dropped because it also appears in the question or because it is 0 or 1 (D-28). When it collides with a question number, the item is withheld and generic guidance is shown, not the leak.
4. **Value comparison is exact and rational.** It covers integers, decimals, fractions, `\frac` and scientific notation (`e`, `× 10^`, `\times 10^{}`). The reference is `quantities()` in `tests/fixtures/agent5/contracts/structuredAuthorization.ts`. Its known limitation: a bare power such as `10^5`, with no mantissa, is not parsed.
5. **Memory** stores only authorized, shown text. This already holds in Agent 2's flow; it fails only through D-24 upstream.
6. **Never empty.** If everything is withheld, show a generic hint. Agent 2's `standardHint`, Agent 4's generic hints and the reference `GENERIC_GUIDANCE` all satisfy this.
7. **Indirect hints:** handled only by classification. Do not claim prevention.

## 4. Academic correctness (Part E; Agent 3 with Agent 9)

| Item | Status at A3 `8cf7f09` | Evidence | Required |
|---|---|---|---|
| D-06: check-my-work states the corrected value ("should be 4") under hints-first | Open at `8cf7f09`; **corrected at `73596a9`** (Agent 3 part; Agent 2 #16c still open) | `authorization.compat` 1 | The corrected value is `disclosure: 'protected'` (P1, A4 C3) |
| D-07: trailing "=" refused (A9 R9-M06, `parser.ts:188`) | Open at `8cf7f09`; **corrected at `73596a9`** | `authorization.compat` 4 | Accept a trailing "=" inside an authorized ANSWER request as an evaluation request |
| Explicit ANSWER activation preserved | Holds | `a2.compat`, `a2polling` | A trailing "=" never activates by itself. Automatic equals activation is a separate future feature (A11) with its own identity kind. |
| Curated scientific answers stay authoritative | Open in the A2+A3 combination (A9 R9-I01: curated content dropped) | Agent 9 | P1 provenance `curated-knowledge` |
| Verification semantics | Proposed | I5-CONTRACT-REMAINING P5 | Distinguish `checked`, `exact`, `approximate`, `rule`, `curated` and `unchecked` |
| A9 R9-M01: a wrong final line is skipped and the work is marked correct | Open (A9) | Agent 9 | `studentWork` separate (P5) |

Agent 3's hint mode at `8cf7f09` is safe and non-empty for every case probed:
- linear equations, including a value coinciding with a question number;
- fraction arithmetic;
- kinetic energy (9.0 × 10^5 J);
- net force (15 N).

Physics questions select the physics solver only when `subject: 'physics'` is set. With `subject: 'mathematics'` they are reported as not supported, which is correct and does not fail closed in an unsafe way.

## 5. Update at the refreshed heads (A2 `3157df8`, A3 `03a3231`, A4 `0b4ae66`)

| File | Tests | Pass | Fail | Change from the I5 start |
|---|---|---|---|---|
| `hintpolicy.compat` | 21 | 16 | 5 | Unchanged. Agent 2's `study.ts` is not yet remediated. |
| `a2study.compat` | 22 | 14 | 8 | Unchanged |
| `authorization.compat` | 10 | **10** | **0** | D-06 (A3) and D-07 corrected at `73596a9` |

Agent 4 at `0b4ae66` and Agent 3 at `03a3231` still pass every hint class.
