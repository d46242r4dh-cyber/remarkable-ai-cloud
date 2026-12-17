# Biology curated content — educational content-review checklist (Batch 3, extended in Batch 4)

**Status:**
- Nobody qualified has carried out this checklist on the curated content yet.
- The content has **not** been reviewed by a teacher or subject expert.
- It is **not** aligned to any named curriculum or exam board.
- The engine says this in every curated answer, and this checklist does not change that.

**Who should use it:** a qualified biology educator, appointed by the project owner, before any claim of review is made. Agent 3 prepared the checklist; Agent 3 cannot complete it.

**Scope:**
- the 105 entries in `knowledge.ts` (19 added in Batch 4: circulatory system, gamete, homologous chromosomes, crossing over, tRNA, point mutation, antigen, adrenaline, ADH, neurotransmitter, glycolysis, Krebs cycle, electron transport chain, decomposer, water cycle, ecological succession, carbohydrate, protein, lipid);
- the curated relationships (`RELATIONSHIPS` in `processes.ts`, added in Batch 4);
- the process sequences in `processes.ts`;
- the misconception list in `misconceptions.ts`;
- the evidence notes (`EVIDENCE` in `knowledge.ts`).

Deterministic genetics (`genetics.ts`, `inheritance.ts`) is checked by tests, not by this list. It is in scope only where it produces explanatory text.

## A. Per entry (repeat for every entry `id`)

| # | Check | Pass criterion | Record |
|---|---|---|---|
| A1 | **Definition is correct** | No factual error at the stated level. Qualifications ("usually", "most") are present where exceptions exist | pass / fix / reject |
| A2 | **Definition is about the term itself** | It defines this term, not a broader or narrower one (the R9-B01 class) | |
| A3 | **Aliases are true synonyms or plural forms** | An alias that is a different concept (e.g. "codon" under Translation, "nitrogen cycle" under Carbon cycle) is moved to its own entry or removed. The engine then answers it as "covered within the entry on …" | |
| A4 | **Points are accurate and non-contradictory** | Each point is true. No point contradicts another entry | |
| A5 | **Numbers carry uncertainty** | Figures such as "about 10 % energy transfer" are marked as approximate or as varying | |
| A6 | **Level is appropriate** | Wording fits the intended level (general secondary school). Advanced detail is flagged as such | |
| A7 | **Terminology is precise** | No anthropomorphism ("enzymes want to…"). No "killed" for enzymes (denatured). "Diffusion" vs "osmosis" used correctly | |
| A8 | **Related entries exist and are relevant** | Every id in `related` exists and the link is meaningful | |
| A9 | **Process stages in order** | (processes only) Stages are complete for the stated level, in the correct order, and the location is correct | |
| A10 | **Misconception corrections are themselves correct** | (misconceptions only) The correction is accurate, and the misconception is common (not invented) | |
| A11 | **Evidence notes are sourced** | (EVIDENCE only) The claim names the kind of evidence, and no study is cited that cannot be verified | |
| A12 | **No curriculum claim** | The entry does not say "required by" or "in the syllabus" | |
| A13 | **Relationship is a real link** | (relationships only, Batch 4) The summary states *how* the two concepts are connected (cause, sequence, part–whole, mechanism), not two separate definitions. Both entries exist | |
| A14 | **Relationship direction is right** | (relationships only) "X produces Y", "X is part of Y", "X happens before Y" are the right way round | |
| A15 | **Narrower term has its own entry or is labelled** | (Batch 4, A3-B4-04) A term with no entry of its own is answered only with a sentence about it, or with "has no separate entry; the closest curated entry is …". It is never shown as if a broader term's definition were its own | |

## B. Whole-reference checks

| # | Check | How |
|---|---|---|
| B1 | **Coverage list matches reality** | Compare `COVERAGE` (engine.ts) with the entries |
| B2 | **Uncovered compound terms are refused, not answered** | Spot-check 20 compound terms (enzyme names, techniques). The engine must refuse or answer the exact term (R9-B01 tests) |
| B3 | **Comparison tables are symmetric and correct** | Every row compares the same feature for both terms |
| B4 | **Diagrams** | Structure parts and process diagrams invent no part that is not in the entry |
| B5 | **Labels shown to students** | Every curated answer shows the "curated reference, not reviewed, not curriculum-aligned" notice. None is labelled "verified" (`evidence.category === 'curated'`) |
| B6 | **Deterministic vs curated** | Punnett squares, ratios, X-linked inheritance and Hardy–Weinberg are computed (rule-based, `verified-exact`). Explanations around them are curated. The two are never mixed in one claim of verification |
| B7 | **Inclusive, neutral language** | No stereotyping in examples (genetics of sex, disease, populations) |
| B9 | **Aliases are unique** | No alias belongs to two entries (tested in `relationships.test.ts`) |
| B10 | **Uncovered relationships are refused** | Spot-check 10 pairs with no curated relationship; the engine must refuse, not describe each term separately |
| B8 | **Sensitive topics** | Human genetics, disease and reproduction entries are factual and non-judgemental, with no medical advice |

## C. Sign-off record (to be filled in by the reviewer, not by Agent 3)

| Field | Value |
|---|---|
| Reviewer name and qualification | |
| Date | |
| Commit reviewed | |
| Entries passed / fixed / rejected | |
| Open issues (with entry ids) | |
| Level and curriculum the review was against | |

Until section C is filled in and the project owner approves it:
- the notice in every curated answer stays as it is;
- no document, UI text or contract field may describe the content as reviewed, verified or curriculum-aligned.
