# Agent 3 — Batch 3 report: scientific correctness, advanced intelligence and integration

- **Branch:** `claude/gracious-franklin-mu1roc`
- **Start:** `8cf7f09`
- **Ownership:** `src/subjects/{math,physics,biology}` and their tests.

No file in `src/contracts`, activation, locking or storage was changed. No other agent's module or test was committed.

## 1. Defects reproduced and corrected

Full record: `BATCH3_REMEDIATION.md`, with commits, tests and the reviewer test state.

- **Agent 9 R9.1.** Reproduced at `8cf7f09` with Agent 9's own tests:
  - R9-P01 (release-blocking), P03, P04, P05;
  - M01–M06;
  - the A5 hints-first leak (D-06);
  - the trailing-"=" request (D-07);
  - B01.

  Every one is now corrected, and Agent 9's own TODO tests print `ok … # TODO`. R9-P02 was already fixed in Batch 2; a regression test was added.
- **Agent 6 S2.** Corrected:
  - S6-F03, F04, F04b, F05, F06, F08, F10, F14 and F15: their TODO tests now pass;
  - S6-F07, F09, F11, F12 and F13: plan items with no reviewer test. Agent 3 regression tests were added; the F11 test was shown to fail before its fix.

  The independently verified S6-F01 correction is unchanged and Agent 6's invariant still passes.

## 2. Findings awaiting independent verification

All of the findings above. **None is marked independently resolved.**

- **Requests to Agent 9:** re-run R9.1; convert the passing TODOs into invariants; update the projectile-range example (X-I4-1), which expects a refusal of a question that Batch 2 answers correctly (R = 35.3 m).
- **Requests to Agent 6:** re-run `science.test.ts`; check F07, F09, F11, F12 and F13.

## 3. Remaining blockers

- **R9-I01** (curated biology dropped when Agents 2 and 3 are combined) needs Agent 5 to decide:
  - add a curated provenance value to the contract (recommended); or
  - Agent 2 keeps every solver section and labels it.

  Agent 3 already marks curated content (`provenance`, `evidence.category`) and never labels it `engine`.
- **P5 strictness for physics** (Agent 5 decision): independent floating-point checks are either `verified-checked`, as Agent 3 proposes, or `numerically-consistent` with `verified: false`, which is I4 as written. See `COMPATIBILITY_MATRIX.md`.
- **One Agent 9 physics test fails** by design (X-I4-1), as above.
- **S6-F12** is bounded at 2 s of wall time and by the operation budget. The engines stay synchronous, so true preemption remains Agent 1's worker or timeout wrapper.

## 4. Capabilities and limitations

**Mathematics:**
- **Instruction understanding:**
  - answer lines with root sets ("x = 2 or x = 3", "x = 2, 3", ±) are checked by exact substitution;
  - wrong, missing or extra roots are reported;
  - "Simplify A = B" is checked, not solved;
  - trailing "=" is an evaluation request; it activates nothing;
  - unreadable or unchecked lines make the work "unverifiable", never "correct".
- **Limits (new):** grammar and methods are in `README.md`.
  - Exact for rational functions: substitution, factor-and-cancel, one-sided and infinite limits, ±∞ by degrees.
  - A seven-entry standard-limit table.
  - Continuity for other expressions.
  - Refused: oscillating limits, L'Hôpital beyond the table, |x|/x.
  - A non-existent limit gets no number.
- **Calculus:**
  - divergent definite integrals are refused before any number is computed;
  - a Simpson disagreement refuses;
  - derivative checks sample inside the domain;
  - overflow is "too large", not "undefined";
  - the magnitude limit now applies.
- **Exact cube roots and rational powers** of positive bases (denominator ≤ 12) are exact.
- **Linear algebra:** claims are compared by value, and every check is a real, different method.
- **Not done in Batch 3** (remain from Batch 2 or unsupported):
  - absolute-value equations (Agent 9's invariant expects `|x − 2| = 5` to be refused);
  - asymptote-only questions in natural language;
  - partial derivatives and differential equations;
  - proofs.

**Physics:**
- change quantities (Δp, ΔE_k, impulse);
- inverse projectiles (speed from the angle; every angle from the speed, including from a height);
- one applied force parallel to an incline, with static and kinetic friction;
- internal resistance (forward, and r from the terminal p.d.; impossible circuits refused);
- requested-unit dimension check;
- time words;
- constant-speed d = v·t;
- whole-number significant figures (at least 2).

Still refused: landing above the launch point, angled or horizontal forces on a slope, pulleys and connected objects, several sources, capacitors.

**Biology:**
- 86 curated entries, 9 of them new in Batch 3. The question is always answered about the term asked:
  - uncovered compound terms are refused;
  - sub-terms lead with their own sentence and name the entry they come from.
- Deterministic genetics is unchanged and is `rule-based` (`verified-exact`). Curated content is `curated` and never verified.
- **Content-review checklist:** `../../biology/CONTENT_REVIEW_CHECKLIST.md`. It has not been carried out: no teacher review or curriculum alignment is claimed.

## 5. Verification evidence (section F)

`shared/evidence.ts` attaches `evidence{category, label, verified, checks[], assumptions, uncertainty}` to every result, including the rendered one.

- **Categories:** exact, checked, approximate, numerical-evidence, rule-based, domain-undefined, curated, suspected, failed, unverified, unsupported.
- **Labels** map to Agent 5's P5, plus the proposed `verified-checked`.
- **A failed check** is prefixed "NOT VERIFIED (the check below failed)" and adds a warning.
- **An approximation** is always a value string.
- The rendered `verified` is ANDed with `evidence.verified`.

## 6. Visualization

Unchanged from Batch 2 (`shared/visual.ts`): every graph and diagram has labels, units, assumptions and accessibility text, and answer-revealing figures are withheld in hint and tutor modes.

New figures:
- an incline free-body diagram with the applied force and the direction of friction;
- an internal-resistance circuit (one loop, r drawn inside the source).

A plotting-range limit drops only the graph (S6-F10). No PDF infrastructure was touched.

## 7. Recognition adapters (section I)

`resolveReadings` separates the two kinds of uncertain reading:
- **readings that change the answer:** no result is chosen, and a clarification question names the readings, never the answers;
- **readings that do not:** one result, plus a notice.

Batch 2's `prepareRecognized` still handles crossed-out work, definitions, confusable symbols, lost notation and conditional readings. No handwriting model is used.

## 8. Learning adapters (section J)

Learning signal v2 keeps every v1 field and adds:
- `evidenceCategory`;
- `errorClasses` (reasoning, calculation, terminology, misconception);
- `difficultyBasis: 'rule-based'`;
- `learnerAbility: 'not-measured'`;
- `hintLadder`, which drops any hint that states a value from the final answer.

There is no persistence, and no change to memory, privacy or deletion.

## 9. Contract dependencies

See `COMPATIBILITY_MATRIX.md`. It maps Agent 3's seven proposals against Agent 2 P-1 to P-13, Agent 5 I4 (P1, P5, P6), Agent 6's gates and Agent 9's findings, and gives a migration order and acceptance criteria A1–A8.

Agent 3 withdraws its §7 "Disclosure" name in favour of Agent 5's P1 Disclosure plus P6.

## 10. Test results

- **Subject suite** (`tests/unit/subjects/**`, `tests/integration/subjects/*`, `tests/unit/boundaries.test.ts`): 593 tests, 593 pass. This includes the new hand-computed suites:
  - `math/limits.test.ts` (26);
  - `physics/batch3.test.ts` (18);
  - Batch 3 additions to `verification.test.ts`, `adapters.test.ts` and `biology/remediation.test.ts`.
- **Reviewer suites** (run in a separate worktree, not committed):

  | Suite | Pass | Fail | TODO now passing |
  |---|---|---|---|
  | Agent 9 math | 18 | 0 | 7 |
  | Agent 9 physics | 7 | 1 (X-I4-1) | 7 |
  | Agent 9 biology | 7 | 0 | 1 |
  | Agent 6 `science.test.ts` | 11 | 0 | 9 |

- **Full `npm test`, run twice:** 1334 tests; 1222 pass, 100 fail, 12 skipped, in both runs.
  - The failing set is identical by test identity (117 names, including suite lines) to the Batch 2 baseline, in both runs.
  - **No new failures, and no flaky differences between runs.**
  - The 100 failures are the pre-existing Agent 1 storage, export and lifecycle suites on Node 22. The full suite therefore does **not** pass.

## 11. Privacy and ownership

- `node scripts/privacyScan.ts`: 0 findings before every commit (181 files at the end).
- Synthetic questions only.
- Subject modules use no network, filesystem, subprocess or eval. The only new `Date.now()` is the wall-time bound in `Budget`.
- No new dependencies.

## 12. Checkpoint commits (all pushed)

| Commit | Content |
|---|---|
| `708098b` | Physics remediation: R9-P01, P03, P04, P05 |
| `73596a9` | Math remediation: R9-M01..M06, D-06, D-07 |
| `76b478c` | R9-B01: compound biological terms |
| `03a3231` | S6-F03..F08, F10, F14, F15; evidence framework |
| `b2346b2` | Limits, inverse projectiles, applied-force inclines, internal resistance |
| `567b28c` | Biology terms answered about themselves |
| `40e50b3` | Learning signal v2; reading-impact resolution |
| `dfdd3f8` | S6-F09, F11, F12, F13 |
| (docs) | Remediation record, compatibility matrix, checklist, READMEs, this report |

**Remote verification:** after each push, `git rev-parse HEAD` equals `origin/claude/gracious-franklin-mu1roc`.

## 13. Recommended next batch

1. **Independent verification** by Agents 6 and 9; convert the TODOs into invariants.
2. **Agent 5 decisions:** the curated provenance value (R9-I01) and the physics P5 label. Then implement P5 in Agent 3's renderer.
3. **Mathematics:** absolute-value equations and inequalities, coordinated with Agent 9's notation invariant; natural-language asymptote questions; L'Hôpital for quotients of supported derivatives, with the same numerical check.
4. **Physics:**
   - connected objects and pulleys (Atwood, a block on a table with a hanging mass);
   - forces at an angle on a slope;
   - landing above the launch point;
   - multi-loop Kirchhoff with one source.
5. **Biology:** carry out the content-review checklist with a qualified reviewer chosen by the owner, then extend coverage.
