# Scientific Intelligence — biology (Agent 3)

`createBiologySolver()` (`solver.ts`) implements `SubjectSolver` for `biology`.

## Three kinds of content, kept apart

| Kind | Where | `source` / provenance | `verified` |
|---|---|---|---|
| Curated knowledge | `knowledge.ts`, `processes.ts`, `misconceptions.ts` | `general-knowledge` / `curated-knowledge` | always `false` |
| Deterministic calculation | `genetics.ts`, `inheritance.ts` (crosses, probabilities, X-linked, Hardy–Weinberg) | `engine` / `deterministic-engine` | `true` when the count check passes |
| Future LLM explanation | not implemented here (Agent 2) | would be `llm-generated` | — |

The curated reference was written for this project as general secondary-school level
knowledge. It is not course material, is **not aligned to any official curriculum**, has
**not been reviewed by a teacher**, and is not generated at runtime. **It should be
reviewed by a qualified teacher before release.** Anything not covered is reported as
**Not supported** with the list of covered topics; nothing is invented. Requests for
medical advice or laboratory protocols are refused.

## Coverage

* 105 entries (Batch 4 added circulatory system, gamete, homologous chromosomes, crossing
  over, tRNA, point mutation, antigen, adrenaline, ADH, neurotransmitter, glycolysis, Krebs
  cycle, electron transport chain, decomposer, water cycle, ecological succession,
  carbohydrate, protein and lipid, and the topic "biological molecules"; Batch 2 added kidney, liver, leaf, transport in plants, brain and
  thermoregulation; Batch 3 added DNA polymerase, RNA polymerase, DNA helicase, DNA ligase,
  codon, trophic level, food web, nervous system and nitrogen cycle) across: cells and organelles, membrane transport, DNA/RNA and protein
  synthesis, genetics, mitosis and meiosis, respiration and photosynthesis, enzymes,
  homeostasis, nervous, endocrine, circulatory, respiratory, digestive and immune
  systems, evolution and natural selection, ecology.
* 13 processes with ordered stages and flowchart/cycle diagrams (mitosis, meiosis, protein
  synthesis, DNA replication, respiration, photosynthesis, natural selection, blood
  glucose, reflex arc, blood flow, digestion, immune response, carbon cycle).
* 14 comparisons (table + similarities), 10 labelled structures (animal, plant and
  bacterial cells, neuron, heart, DNA, nephron, leaf cross-section, alveolus, villus),
  11 cause-and-effect chains.
* Evidence and uncertainty notes on evolution, natural selection, speciation, cells,
  mutation, populations, vaccines and the carbon cycle.
* 26 misconceptions and 7 terminology errors (wrong term for a right idea: osmosis for
  solutes, “sister chromosomes”, swapped transcription/translation, …), each with the five
  report parts. Patterns are narrow and skip negated
  or already-correct statements; statements that match nothing are reported as
  “not verified”, never as correct.
* Monohybrid and dihybrid crosses (complete, incomplete and co-dominance), exact offspring
  probabilities and expected counts; X-linked crosses written as `X^H X^h × X^h Y`, with
  conditional (“a son is…”) and joint (“an affected son”) probabilities; Hardy–Weinberg
  from q², p, q, p² or “1 in N”, with consistency checks. Punnett-square and table
  diagrams. Student ratios and probabilities are checked (genotype ratio given for
  phenotypes, q² taken as q, wrong denominator for sex-linked questions).
* Genotypes are never guessed from a description: the question must give them.
* **Batch 3 (R9-B01 class):** a question is always answered about the term asked. A
  compound term that is not covered ("DNA sequencing", an enzyme name ending in -ase) is
  refused rather than answered with a shorter term's definition. A narrower term filed
  under a broader entry ("axon" under Neuron) leads with the curated sentence about it and
  names the entry it comes from.
* **Batch 4 relationships** (`RELATIONSHIPS` in `processes.ts`): 20 curated links between two
  concepts ("How is transcription related to translation?"), each with a summary and linking
  statements. A pair with no curated relationship is refused, never answered with one term's
  definition (A3-B4-05).
* **Batch 4 (A3-B4-04):** a different word sharing a prefix ("antigen"/"antibody") or a narrower
  compound ("tRNA" under RNA) is no longer treated as a spelling variant. Narrower terms now
  have their own entries; any remaining one is labelled "has no separate entry; the closest
  curated entry is …". Every alias belongs to exactly one entry (tested).
* Curated content is labelled `evidence.category: 'curated'` and is never verified. No
  teacher review or curriculum alignment is claimed; `CONTENT_REVIEW_CHECKLIST.md` lists
  what a qualified reviewer would need to check before any such claim.

## Question types

Definition (“What is…”), comparison (“compare / difference between”), process
(“describe the stages / how does…”), labelled diagram (“draw / label”), cause and effect
(“what happens if / why”), relationship (“how is X related to Y”), check (“check my answer”, or the `check-my-work` mode), exam
preparation (vocabulary and a practice question), Punnett crosses (`Bb x bb`).
