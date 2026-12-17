# Biology curated content: human review checklist (R9.2 E)

**Prepared by:** Agent 9 (reliability). **Reviewer:** a qualified biology teacher, still to be named. **Not reviewed yet.**

**Scope:** the curated biology content in Agent 3's branch at commit `8cf7f09`. The files are `src/subjects/biology/knowledge.ts`, `processes.ts`, `misconceptions.ts`, `genetics.ts` and `inheritance.ts`.

Agent 9's automated tests check **behaviour**:
- the right entry answers the question;
- comparison rows are anchored;
- answers stay consistent across repeated calls;
- curated content stays authoritative in the integrated flow.

They **do not** establish educational accuracy. Agent 3's own header says the content is "NOT aligned to an official curriculum, NOT teacher-reviewed". Nothing in Agent 9's reports should be read as a claim of teacher-reviewed accuracy. This checklist exists so that a human can do that review.

## How to use

For each item, record:
- **OK**;
- **Change**, with the exact wording proposed;
- **Out of scope**, for example when the item is beyond the target level.

Each finding goes to Agent 3 through ChatGPT and the user. Agent 9 will then turn every accepted change into a regression test.

Record the curriculum or level the review is against (for example a national secondary-school specification). Without it, "correct" is undefined.

## 1. Inventory to review

| Area | Curated items at `8cf7f09` |
|---|---|
| Cells | Cell, Cell membrane, Nucleus, Mitochondrion, Chloroplast, Ribosome, Endoplasmic reticulum, Golgi apparatus, Lysosome, Vacuole, Cell wall, Cytoplasm, Prokaryotic cell, Eukaryotic cell |
| Transport | Diffusion, Osmosis, Facilitated diffusion, Active transport, Endocytosis and exocytosis, Transport in plants |
| Molecular genetics | DNA, RNA, DNA replication, Gene, Chromosome, Transcription, Translation, Protein synthesis, Mutation |
| Genetics | Allele, Genotype, Phenotype, Dominant and recessive alleles, Punnett square, Sex-linked inheritance, Hardy–Weinberg (`inheritance.ts`) |
| Cell division | Cell cycle, Mitosis, Meiosis |
| Energy | ATP, Cellular respiration, Anaerobic respiration (fermentation), Photosynthesis, Leaf structure |
| Enzymes | Enzyme, Active site, Denaturation |
| Homeostasis | Homeostasis, Negative feedback, Kidney, Thermoregulation |
| Nervous and endocrine | Neuron, Synapse, Reflex arc, Brain, Hormone, Insulin and glucagon |
| Circulatory and respiratory | Heart, Artery, Vein, Capillary, Blood, Gas exchange in the lungs |
| Digestive and immune | Digestion, Liver, Pathogen, White blood cells, Antibody, Immune response, Vaccination |
| Evolution and ecology | Evolution, Natural selection, Adaptation, Speciation, Ecosystem, Food chains and webs, Carbon cycle, Population ecology |
| Processes (ordered stages) | Mitosis, Meiosis, Protein synthesis, DNA replication, Aerobic respiration, Photosynthesis, Natural selection, Blood glucose regulation, Reflex arc, Blood flow through the heart, Digestion, Specific immune response, Carbon cycle |
| Labelled diagrams | Animal cell, Plant cell, Bacterial cell, Motor neuron, Human heart, Nephron, Leaf cross-section |
| Misconception patterns (33) | plants-dont-respire, respiration-is-breathing, mitochondria-make-energy, plant-mass-from-soil, mitosis-gametes, meiosis-identical, mitosis-four, individuals-evolve, need-causes-variation, humans-from-chimps, fittest-strongest, antibiotics-viruses, enzymes-killed, enzymes-used-up, dominant-common, blue-blood, arteries-always-oxygenated, diffusion-needs-energy, osmosis-solute, cell-wall-controls, animal-cell-wall, bacteria-nucleus, genes-alleles-same, energy-recycled, food-chain-arrows, osmosis-solutes, sister-chromosomes, wrong-monomer, substrate-active-site, transcription-translation-swap, wall-controls-entry, organelle-swap, exhale-only-co2 |

## 2. Per-entry checks (apply to every definition entry)

- [ ] The definition is correct at the target level and not oversimplified into an error.
- [ ] Each key point is a correct, complete sentence. No point contradicts another entry, for example the description of osmosis in Transport compared with the one in Plant transport.
- [ ] Each alias really names the same concept. A wrong alias makes the wrong entry answer. This is what happened in R9-B01, where "DNA polymerase" was answered as "DNA".
- [ ] The related-entry links are appropriate.
- [ ] The terminology matches the target curriculum, for example "ventilation" versus "breathing", or "tissue fluid".

## 3. Paired-concept checks (the confusable pairs named in R9.2 E)

For each pair, confirm that both definitions are correct and that a comparison would state the difference correctly.

- [ ] DNA vs DNA polymerase: the enzyme is not described as the molecule. R9-B01 is open.
- [ ] RNA vs RNA polymerase: the same check.
- [ ] Mitosis vs meiosis:
  - one division vs two;
  - two daughter cells vs four;
  - diploid vs haploid;
  - genetically identical vs varied;
  - growth and repair vs gametes.
- [ ] Transcription vs translation: location (nucleus vs ribosome), template and product.
- [ ] Respiration vs breathing: the misconception is addressed when a student asks. R9-B02 is open.
- [ ] Osmosis vs diffusion: water across a partially permeable membrane, and the direction stated in terms of water potential or solute concentration, consistently.
- [ ] Genotype vs phenotype: environmental influence on phenotype is stated if the curriculum requires it.
- [ ] Dominant vs recessive: "dominant" does not mean "more common". This is the `dominant-common` misconception.
- [ ] Enzyme vs substrate: the active site and lock-and-key or induced-fit wording follows the curriculum.

## 4. Process (ordered-stage) checks

- [ ] The stage order is correct for each process. Agent 9 tests the order only for mitosis and meiosis.
- [ ] Mitosis and meiosis: the treatment of interphase (whether it is a stage of mitosis) matches the curriculum. Cytokinesis is placed correctly.
- [ ] Protein synthesis: codons, anticodons, tRNA and the start and stop codons are at the right depth.
- [ ] Aerobic respiration: the equation and its balancing are checked. The ATP yield is stated only if the curriculum states it.
- [ ] Photosynthesis: the word and symbol equations are checked. Limiting factors are covered if they are curated.
- [ ] Blood flow through the heart: the chamber, valve and vessel order is checked in both circuits.
- [ ] Blood glucose regulation: insulin and glucagon have the correct targets and directions.
- [ ] Carbon cycle: the processes have the correct arrow directions.

## 5. Diagram checks (labelled figures)

- [ ] Every label names a structure that is present in that cell or organ type. For example, a plant cell has a cell wall and an animal cell does not.
- [ ] No label is missing that the curriculum requires.
- [ ] The heart diagram's left and right sides follow the convention used by the curriculum: the patient's left, drawn on the viewer's right.
- [ ] Genetic crosses (Punnett squares) and Hardy–Weinberg tables: the notation (capital letter for the dominant allele, X^A for sex-linked alleles) follows the curriculum. The ratios are correct. Agent 9 checks these ratios independently in `biology.test.ts`, which is a behaviour check only.

## 6. Misconception-pattern checks

For each of the 33 patterns:

- [ ] The issue, why, correction and hint texts are accurate.
- [ ] The hint does not give away the answer in hint-only mode.
- [ ] Look for false positives: a correct student statement that would still be flagged. The `unless` lists are the main safeguard. Please suggest correct statements that should not be flagged.
- [ ] Look for false negatives: common wordings of the misconception that are missed. For example, `respiration-is-breathing` only matches "respiration is / means breathing", so "breathing is respiration" or "we respire through our lungs" are not caught.

## 7. Wording and presentation

- [ ] The reading level fits the target age.
- [ ] Nothing is phrased as medical advice. The immune, vaccination and kidney entries need particular care here.
- [ ] The UK or US spelling is consistent with the course (for example "photosynthesise").
- [ ] No content would be unsuitable for the target age.

## 8. Behaviour issues Agent 9 has already found (for context, not part of the content review)

| ID | Question | Problem |
|---|---|---|
| R9-B01 | "What does DNA polymerase do?" | Answered with the DNA entry |
| R9-B02 | "Is breathing the same as respiration?" | The misconception is not addressed |
| R9-B03 | "What happens to red blood cells in pure water?" | Answered with the definition of blood |
| R9-B04 | "What does the circulatory system do?", "How do enzymes and substrates interact?" | Answered with one component's definition |
| R9-I01 | Any curated question in the integrated flow | Curated sections are dropped by the composer (A2 versus A3 labelling) |

## 9. R9.3 addendum: Biology 12 and foundational topics (added 2026-12-15, A3 @ `97f58d7`)

**Status of this section:**
- These items are **for a qualified human reviewer**. Agent 9 claims no teacher review and no curriculum alignment.
- "Agent 9 automated" lists only the behaviour checked by `context3.test.ts`, `biology.test.ts` and `biology2.test.ts`: the right term and the right shape of answer. It is **not** a check of content accuracy.

| Area | Reviewer checks (content accuracy and level) | Common misconception to look for | Agent 9 automated (behaviour only) |
|---|---|---|---|
| Compound and similar terms | DNA vs RNA polymerase; ATP vs ATP synthase; mRNA, tRNA and rRNA; gene vs allele; chromatid vs chromosome | A compound term answered with its shorter component | DNA and RNA polymerase distinguished; ATP synthase refused; **R9-B06: mRNA answered as RNA (open)**; **R9-B05: gene vs allele defines only gene (open)** |
| Definitions | Precise, age-appropriate, no circularity | "Osmosis is the diffusion of water" with no membrane | — |
| Comparisons | Both items addressed with parallel features | One-sided comparison | DNA/RNA, mitosis/meiosis, diffusion/osmosis and genotype/phenotype give two-column tables |
| Cellular processes | Respiration (aerobic and anaerobic), photosynthesis, membrane transport | "Plants photosynthesise instead of respiring" | "Do plants respire?" is **refused as not covered** (honest, but a common misconception goes unanswered) |
| Genetics | Monohybrid crosses, codominance, incomplete dominance, sex linkage | Dominant means more common | Aa × Aa gives 1:2:1 and 3:1 (engine count check). R9-R01: routing in the integrated flow (open, A2) |
| DNA, RNA and protein synthesis | Base pairing, transcription in the nucleus, translation at the ribosome, the codon and anticodon | "DNA leaves the nucleus" | Transcription mentions mRNA; translation mentions the ribosome |
| Enzymes | Active site, specificity, denaturation vs inactivation at low temperature | "Enzymes are killed by heat" | A cause-and-effect answer is given for denaturation |
| Human body systems | Gas exchange (alveoli), liver, kidney, circulatory, nervous, endocrine | "Arteries carry oxygenated blood" (pulmonary exception) | The alveoli answer comes from a related entry and is labelled as such |
| Ecology | Food chains and webs, energy transfer (about 10%), cycles | "Energy is recycled" | — |
| Evolution | Natural selection as a mechanism of evolution; variation, selection pressure, inheritance | "Evolution and natural selection are the same"; "individuals evolve" | **"Is evolution the same as natural selection?" does not state that they differ (open, R9-B02 adjacent)** |
| Scientific diagrams | Labels, scale and conventions of cell, heart and Punnett diagrams | — | No diagram producer exists (R9-G01). Diagrams are text only |
| Provenance | Curated content labelled as curated, not AI-generated | — | R9-I01 label aspect **open** (A2 and A3) |

**Reviewer sign-off for §9:** not started.

## Sign-off

| Field | Value |
|---|---|
| Reviewer and qualification | |
| Curriculum and level | |
| Date and commit reviewed | |
| Result | not started |
