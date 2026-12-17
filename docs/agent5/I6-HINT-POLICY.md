# I6: hint and tutoring policy (Part F)

Agents: 2 (composition policy), 3 (deterministic hints), 4 (study guard), 6 (verification).

Earlier work is kept: I5 `hintpolicy.compat` (21 cases) and `a2study.compat` (22 cases).

New file: `tests/agent5/compat/hintpolicy-i6.compat.test.ts` (8 cases).

## 1. Results at Agent 2 `1793905`

| Class | I5 → I6 | Note |
|---|---|---|
| Scientific notation (D-25) | fail → **pass** (2/2) | `hintProblem` new-value rule |
| Values 0/1 (D-28) | fail → **pass** | |
| Value coinciding with a question value, "x is 3" (D-28 remainder) | fail → **fail** | `ANNOUNCES` needs "so x is"; plain "then x is 3" passes |
| Clarification and unsupported sections (D-24) | fail → **fail** (3 cases) | exemption at `study.ts:257` unchanged |
| D-06 #16c (A2 part) | fail → fail | |
| D-19 (2 cases) | fail → **pass** | |
| Table cell, plot label, metadata, memory | pass → pass | |
| **Heading** states the answer (new) | **pass** | |
| **Correction in check text**, check-my-work mode (new) | **pass**, and the control check without the value is shown | |
| **Fraction and decimal** forms of 1/2 (new) | **pass** | |
| **Radical notation** `\sqrt{2}`, `√2`, `sqrt(2)` (new) | **fail: D-30** | 2 is structural, and the three forms are not normalised to one; the decimal 1.414 is caught |
| Intermediate value one trivial step away ("Divide 8 by 2.") (new) | delivered; **reported, not asserted** | values come from the question; text screening cannot tell method from answer |
| Useful hint with a new intermediate ("…to get 45 first") (new) | withheld; replaced by a non-empty standard hint | §3 |
| **Authorization before persistence** (new) | **pass**: in hint mode no store namespace and no memory record holds the withheld roots; the shown hint is persisted (non-vacuous) | |

Authorization ordering:

| Stage | Evidence | Result |
|---|---|---|
| Composition | `[flow]` metadata | pass |
| Rendering | the composed blocks are what is rendered | pass |
| Persistence | `[I6 persistence]` | pass |
| Memory | `[flow]` memory and next-prompt cases | pass |

## 2. Requirement: producer-side classification

Agent 2 classifies sections from their **heading** (`headingRole`) when the parser has not set a
role. Any role assigned on the consumer side, by heading text or by position, can be spoofed by the
model's own output.

Required, as a proposal for P6:

1. The producer (the chatbot parser, Agent 3's solver, Agent 4's tutor) emits an explicit `role`
   for every section, from a closed set:
   `answer | step | explanation | hint | concept | check | clarification | unsupported | mistake-type | note | meta`.
   This is Agent 4's I5 role map.
2. A section without a producer role is treated as `answer` (fail closed). Agent 4 already maps
   unknown roles to final-answer. Agent 2 maps to `explanation`, which is hidden in hint mode but
   shown in full mode.
3. `clarification`, `unsupported`, `concept` and `meta` are screened like hints (Agent 4's map; closes
   D-24).
4. Text screening (`findLeaks`, `hintProblem`) remains a second layer. It is **not** a guarantee: the
   indirect-prose and trivial-step cases show its limits.
5. Hints are never empty. When every section is withheld, the standard hint is shown (passes).

## 3. The structural rule trade-off (#19)

`a2study.compat` #19 ("Divide 14 by 7 first." must be shown) fails since `1793905`. Probe
`a2fp.ts`: `findLeaks` returns nothing, and `hintProblem` returns `new-value`.

Classification: **contract disagreement**, not a security defect. The historical assertion is kept.
OD-5 recommends:

- accept the structural rule as the safety floor now;
- relax it later only for producer-classified `step` values that the classifier shows are not the
  final answer and do not imply it.

## 4. Agents 3 and 4

The I5 cases still pass for Agent 4 `4e74927` and Agent 3 `dfdd3f8` (4/4 each). The D-28 fix in
Agent 4 is `d8713f6`. The I6 cases are not run against Agents 3 and 4. Their hint paths differ
(deterministic hints; guard on structured authorization). This is recorded as **not tested**, not as
passing.

## 5. Not claimed

The suite does not show complete leakage prevention. Indirect prose ("one less than five") and
trivial intermediate steps get through any text screen. The protection is structured authorization
(P6), together with producer roles.
