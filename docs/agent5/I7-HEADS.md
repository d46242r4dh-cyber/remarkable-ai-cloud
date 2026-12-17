# I7: reviewed heads and review cutoff (Part A)

**I7 review cutoff:** the heads in table 1. Every finding in the I7 documents refers to these
commits. Commits found after the cutoff are listed separately in table 2. They are not reviewed, and
no finding depends on them.

The I6 cutoff (`I6-READINESS-REPORT.md` item 1) and its registers are preserved unchanged.

## 1. Cutoff heads

| Agent | Branch | I6 cutoff | I7 cutoff (full) | Commits since I6 |
|---|---|---|---|---|
| main | `main` | `ed69d20` | `ed69d20b5e7b30c51cff6b55499d39675a03b780` | 0 |
| 1 | `agent1/b1-b2-preparation` | `be2bd55` | `31604ef94d3fdaf7d8792f239216472d7617ea03` | 6 |
| 2 | `claude/hopeful-hypatia-airb3y` | `1793905` | `73e45847fb44c1d1ac284d9f980bb5b7c0f31df5` | 4 |
| 3 | `claude/gracious-franklin-mu1roc` | `dfdd3f8` | `81bf1bb052986d7f81a5c4f7116581c70048c32c` | 8 |
| 4 | `claude/cool-johnson-gv6yvt` | `4e74927` | `47ec426ff5a9db5e51b344bf3df88b5435c3ab68` | 6 |
| 5 | `claude/laughing-carson-w2zon4` | `e56ebfd` (I6 end) | I7 checkpoints, `I7-READINESS-REPORT.md` item 16 | n/a |
| 6 | `claude/gracious-ptolemy-diqzze` | `e00c4ad` | `3057d025aacc8eba93aac98357269c28c5a32757` | 6 |
| 7 | `claude/beautiful-hawking-43ub15` | `2f9dbc7` | `ffd5964da61e96108fe11c60d5fb88386ea915c0` | 3 |
| 8 | `claude/eloquent-feynman-1tsz2b` | `90d80f0` | `c305a6a5677011d934826e608b02d7c286684724` | 10 |
| 9 | `claude/eager-meitner-t259yf` | `0a87d1e` | `1bb8b664fd54571275cfb0aac5ca67f6da7a1147` | 7 |
| 10 | `claude/friendly-fermi-u5mlzi` | `7564e67` | `54828a805a7ff4814db29ea762fdd2f7f12c2103` | 4 |
| 11 | `claude/upbeat-ritchie-i1tds2` | `59772f5` | `2f8deefe0c189cb3e95c76fb943840c212e8141d` | 8 |

**Shared contracts:** `src/contracts/`, `tests/mocks/` and `package.json` are unchanged on every
branch between the I6 and I7 cutoffs. Checked with `git diff --stat` for each range.

## 2. Post-cutoff developments (recorded, not reviewed)

These were found when the branches were fetched for the final check. None touches `src/contracts/`,
`tests/mocks/`, `package.json` or an Agent 5 path. They are inputs for I8.

| Agent | Commits after the cutoff | Subject | Relevance for Agent 5 (to check in I8) |
|---|---|---|---|
| 1 | `8ba73ce`, `874e50e` | E3a checkpoints 2 and 3: vector analysis and **stroke reconstruction**; experimental rasterization | RC-5: reconstructed strokes must be labelled reconstructed |
| 2 | `a945a1b` | P1e checkpoint 4: conformance kit, integration readiness | Stage 3–9 entry criteria |
| 3 | `db1d9ab` | Batch 4 (E): connected objects, angled forces, collisions, oscillators | D-29 scope (new physics models) |
| 8 | `9295b15`, `c3641a2` | Resource guard follows the owner's corrected rules; export routing updated with the E2 evidence | Part I laptop constraints (S6-H02 retry); page-tree routing |
| 9 | `98d3557` | R9.3 checkpoint 5: Agent 11 prototypes, endurance to 5,000 requests | Reliability gate inputs |
| 10 | `98b4452` | UX10.2 checkpoint 5: late branch refresh, handoffs | A5-1..A5-6 |
| 11 | `25e4a2c`, `45a0e18`, `3c78ea3` | F11.3 E–J: context permissions v3, delivery v3, page-copy planning | Context permissions (RC-8), delivery |

Agents 4, 6 and 7 have no commits after the cutoff. `main` is unchanged at `ed69d20`.

## 3. How each finding is classified

Every finding in `DEFECT-REGISTER.md` §I7 carries exactly one of these classes:

| Class | Meaning |
|---|---|
| **R** reproduced at the cutoff | An Agent 5 test or probe still fails at the I7 cutoff head |
| **C** corrected since I6 | It failed at the I6 cutoff and passes at the I7 cutoff, by the same test |
| **N** new in I7 | First recorded in I7, with its reproduction |
| **P** post-cutoff | Mentioned in a commit after the cutoff; not verified |
| **V** awaiting independent verification | The owning agent or Agent 5 reports a fix or a model result, and the independent verifier (Agent 6 for security, Agent 9 for reliability) has not yet confirmed it at a named head |

A correction counts as **C** only when Agent 5's own test or probe passes. A statement in another
agent's document is recorded, but it is not enough.
