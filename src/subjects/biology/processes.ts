// Agent 3: curated biological processes (ordered stages), comparisons, labelled structures
// and cause–effect relations. General textbook knowledge written for this project.
import type { DiagramData } from '../math/shared/graphs.ts';

export interface Stage { readonly name: string; readonly detail: string }
export interface Process {
  readonly id: string;
  readonly name: string;
  readonly aliases: readonly string[];
  readonly kind: 'flowchart' | 'cycle';
  readonly where: string;
  readonly summary: string;
  readonly stages: readonly Stage[];
  readonly entry: string;
}

const s = (name: string, detail: string): Stage => ({ name, detail });

export const PROCESSES: readonly Process[] = Object.freeze([
  { id: 'mitosis', name: 'Mitosis', aliases: ['mitosis', 'stages of mitosis', 'phases of mitosis'], kind: 'flowchart', where: 'nucleus of body (somatic) cells', entry: 'mitosis', summary: 'One diploid cell divides into two genetically identical diploid cells.', stages: [
    s('Interphase (before mitosis)', 'The cell grows and replicates its DNA, so each chromosome becomes two sister chromatids.'),
    s('Prophase', 'Chromosomes condense and become visible; the nuclear envelope breaks down; spindle fibres form.'),
    s('Metaphase', 'Chromosomes line up singly along the middle (equator) of the cell, attached to spindle fibres at their centromeres.'),
    s('Anaphase', 'Sister chromatids are pulled apart to opposite poles of the cell.'),
    s('Telophase', 'Two new nuclear envelopes form around the two identical sets of chromosomes.'),
    s('Cytokinesis', 'The cytoplasm divides, giving two genetically identical daughter cells.')] },
  { id: 'meiosis', name: 'Meiosis', aliases: ['meiosis', 'stages of meiosis', 'phases of meiosis', 'gamete formation'], kind: 'flowchart', where: 'reproductive organs (testes, ovaries, anthers, ovules)', entry: 'meiosis', summary: 'One diploid cell divides twice to give four genetically different haploid cells.', stages: [
    s('Interphase', 'DNA is replicated.'),
    s('Prophase I', 'Homologous chromosomes pair up and crossing over exchanges sections between them.'),
    s('Metaphase I', 'Homologous pairs line up at the equator; their orientation is random (independent assortment).'),
    s('Anaphase I', 'Homologous chromosomes are separated to opposite poles (chromatids stay together).'),
    s('Telophase I and cytokinesis', 'Two haploid cells form, each chromosome still made of two chromatids.'),
    s('Meiosis II', 'In each cell, chromosomes line up and sister chromatids separate, as in mitosis.'),
    s('Result', 'Four haploid cells, all genetically different.')] },
  { id: 'protein-synthesis', name: 'Protein synthesis', aliases: ['protein synthesis', 'how proteins are made', 'gene expression', 'transcription and translation'], kind: 'flowchart', where: 'nucleus (transcription) and ribosomes in the cytoplasm (translation)', entry: 'protein-synthesis', summary: 'The base sequence of a gene is used to build a protein with a specific amino acid sequence.', stages: [
    s('Unwinding', 'Part of the DNA double helix unwinds at the gene; one strand acts as the template.'),
    s('Transcription', 'RNA polymerase builds a complementary mRNA strand (U pairs with A).'),
    s('mRNA leaves the nucleus', 'In eukaryotes the mRNA is processed and leaves through a nuclear pore to a ribosome.'),
    s('Translation begins', 'The ribosome attaches to mRNA and starts at the start codon AUG.'),
    s('tRNA brings amino acids', 'Each tRNA anticodon pairs with a complementary mRNA codon and carries the matching amino acid.'),
    s('Chain elongation', 'Peptide bonds join the amino acids as the ribosome moves along the mRNA.'),
    s('Termination and folding', 'At a stop codon the polypeptide is released and folds into its functional shape.')] },
  { id: 'dna-replication', name: 'DNA replication', aliases: ['dna replication', 'replication of dna', 'how dna copies'], kind: 'flowchart', where: 'nucleus, during the S phase of interphase', entry: 'dna-replication', summary: 'A DNA molecule is copied into two identical molecules, each with one old and one new strand.', stages: [
    s('Unwinding', 'Helicase breaks the hydrogen bonds between bases and unzips the double helix.'),
    s('Base pairing', 'Free nucleotides pair with the exposed bases of each template strand (A–T, G–C).'),
    s('Joining', 'DNA polymerase joins the nucleotides into new strands; ligase seals gaps.'),
    s('Result', 'Two identical DNA molecules, each semi-conservative (one original and one new strand).')] },
  { id: 'cellular-respiration', name: 'Aerobic cellular respiration', aliases: ['cellular respiration', 'aerobic respiration', 'respiration', 'stages of respiration', 'stages of cellular respiration'], kind: 'flowchart', where: 'cytoplasm and mitochondria of all living cells', entry: 'cellular-respiration', summary: 'Glucose and oxygen are converted to carbon dioxide and water, releasing energy that is stored in ATP.', stages: [
    s('Glycolysis', 'In the cytoplasm, glucose is split into two pyruvate molecules, giving a small net gain of 2 ATP; no oxygen is needed.'),
    s('Link reaction', 'Pyruvate enters the mitochondrion and is converted to acetyl-CoA, releasing CO₂.'),
    s('Krebs cycle', 'In the mitochondrial matrix, acetyl-CoA is broken down, releasing CO₂ and producing carriers (NADH, FADH₂) and a little ATP.'),
    s('Electron transport chain', 'On the inner mitochondrial membrane, electrons from the carriers power the production of most of the ATP; oxygen accepts the electrons and forms water.')] },
  { id: 'photosynthesis', name: 'Photosynthesis', aliases: ['photosynthesis', 'stages of photosynthesis', 'how plants make food'], kind: 'flowchart', where: 'chloroplasts, mainly in leaf mesophyll cells', entry: 'photosynthesis', summary: 'Light energy is used to make glucose from carbon dioxide and water, releasing oxygen.', stages: [
    s('Light absorption', 'Chlorophyll in the thylakoid membranes absorbs light energy.'),
    s('Light-dependent reactions', 'Water is split (photolysis), releasing O₂; the energy makes ATP and NADPH.'),
    s('Calvin cycle (light-independent reactions)', 'In the stroma, CO₂ is fixed and reduced to sugar using ATP and NADPH.'),
    s('Use of glucose', 'Glucose is used in respiration or converted to starch, cellulose, proteins and lipids.')] },
  { id: 'natural-selection', name: 'Natural selection', aliases: ['natural selection', 'how natural selection works', 'evolution by natural selection', 'antibiotic resistance'], kind: 'flowchart', where: 'populations, over many generations', entry: 'natural-selection', summary: 'Inherited variations that improve survival and reproduction become more common over generations.', stages: [
    s('Variation', 'Individuals in a population differ, partly because of random mutations and sexual reproduction.'),
    s('Overproduction and competition', 'More offspring are produced than can survive; they compete for limited resources.'),
    s('Selection pressure', 'Individuals with variations better suited to the environment are more likely to survive.'),
    s('Reproduction', 'The survivors reproduce and pass on their alleles.'),
    s('Change over generations', 'The advantageous alleles become more common in the population.')] },
  { id: 'blood-glucose', name: 'Blood glucose regulation', aliases: ['blood glucose', 'blood sugar', 'insulin and glucagon', 'regulation of blood glucose', 'negative feedback'], kind: 'cycle', where: 'pancreas, liver and muscles', entry: 'insulin', summary: 'Negative feedback by insulin and glucagon keeps blood glucose near its set point.', stages: [
    s('Change detected', 'Cells in the pancreas detect that blood glucose is above or below the set point.'),
    s('Hormone released', 'High glucose → insulin is released; low glucose → glucagon is released.'),
    s('Effectors respond', 'Insulin: cells take up glucose and the liver stores it as glycogen. Glucagon: the liver breaks glycogen down to glucose.'),
    s('Return to set point', 'Blood glucose returns to normal and hormone release decreases (negative feedback).')] },
  { id: 'reflex-arc', name: 'Reflex arc', aliases: ['reflex arc', 'reflex action', 'reflex'], kind: 'flowchart', where: 'peripheral nerves and spinal cord', entry: 'reflex-arc', summary: 'A fast automatic response that does not need conscious thought.', stages: [
    s('Stimulus', 'For example a hot object touches the skin.'),
    s('Receptor', 'Sensory receptors detect the stimulus and start an impulse.'),
    s('Sensory neuron', 'Carries the impulse to the spinal cord.'),
    s('Interneuron (relay neuron)', 'Passes the impulse across the spinal cord to a motor neuron.'),
    s('Motor neuron', 'Carries the impulse to the effector.'),
    s('Effector', 'A muscle contracts (or a gland secretes) — the response, such as pulling the hand away.')] },
  { id: 'blood-flow', name: 'Blood flow through the heart', aliases: ['blood flow through the heart', 'blood flow', 'path of blood', 'double circulation', 'circulation'], kind: 'cycle', where: 'heart, lungs and body', entry: 'heart', summary: 'Blood passes through the heart twice in each complete circuit of the body (double circulation).', stages: [
    s('Vena cava → right atrium', 'Deoxygenated blood from the body enters the right atrium.'),
    s('Right ventricle', 'Blood passes through a valve into the right ventricle.'),
    s('Pulmonary artery → lungs', 'The right ventricle pumps blood to the lungs, where it picks up oxygen and loses CO₂.'),
    s('Pulmonary vein → left atrium', 'Oxygenated blood returns to the left atrium.'),
    s('Left ventricle', 'Blood passes through a valve into the thick-walled left ventricle.'),
    s('Aorta → body', 'The left ventricle pumps oxygenated blood to the body.')] },
  { id: 'digestion', name: 'Digestion of food', aliases: ['digestion', 'digestive process', 'path of food', 'digestive system'], kind: 'flowchart', where: 'the digestive tract', entry: 'digestion', summary: 'Large food molecules are broken down and absorbed.', stages: [
    s('Mouth', 'Chewing (mechanical digestion); salivary amylase starts digesting starch.'),
    s('Oesophagus', 'Peristalsis moves food to the stomach.'),
    s('Stomach', 'Churning, hydrochloric acid and protease (pepsin) start protein digestion.'),
    s('Small intestine', 'Enzymes from the pancreas and intestine finish digestion; bile emulsifies fats; villi absorb nutrients into the blood.'),
    s('Large intestine', 'Water is absorbed; the remaining waste forms faeces.')] },
  { id: 'immune-response', name: 'Specific immune response', aliases: ['immune response', 'specific immune response', 'how the immune system works', 'how vaccines work', 'vaccination'], kind: 'flowchart', where: 'blood and lymphatic system', entry: 'immune-response', summary: 'Lymphocytes recognise a specific antigen, destroy the pathogen and leave memory cells.', stages: [
    s('Pathogen enters', 'The pathogen carries antigens that the body recognises as foreign.'),
    s('Recognition', 'Phagocytes engulf pathogens and present antigens; matching lymphocytes are activated.'),
    s('Clonal expansion', 'The activated B and T cells divide rapidly.'),
    s('Antibody production', 'B cells (plasma cells) release antibodies specific to the antigen.'),
    s('Destruction', 'Antibodies clump and mark pathogens; phagocytes destroy them; T cells kill infected cells.'),
    s('Memory', 'Memory cells remain, giving a faster and stronger response on re-infection (the basis of vaccination).')] },
  { id: 'carbon-cycle', name: 'Carbon cycle', aliases: ['carbon cycle'], kind: 'cycle', where: 'atmosphere, living things, oceans and rocks', entry: 'carbon-cycle', summary: 'Carbon moves between the air, organisms and the environment.', stages: [
    s('CO₂ in the atmosphere', 'Carbon dioxide is a small part of the air.'),
    s('Photosynthesis', 'Producers take in CO₂ and make carbon compounds.'),
    s('Feeding', 'Carbon compounds pass to consumers along food chains.'),
    s('Death and decay', 'Decomposers break down dead organisms and waste.'),
    s('Respiration and combustion', 'Respiration by all organisms and burning of fuels return CO₂ to the atmosphere.')] },
]);

export interface ComparisonRow { readonly aspect: string; readonly a: string; readonly b: string }
export interface Comparison { readonly a: string; readonly b: string; readonly keys: readonly [readonly string[], readonly string[]]; readonly rows: readonly ComparisonRow[]; readonly similarities: readonly string[] }
const row = (aspect: string, a: string, b: string): ComparisonRow => ({ aspect, a, b });

export const COMPARISONS: readonly Comparison[] = Object.freeze([
  { a: 'Mitosis', b: 'Meiosis', keys: [['mitosis'], ['meiosis']], rows: [
    row('Purpose', 'Growth, repair, asexual reproduction', 'Production of gametes for sexual reproduction'),
    row('Number of divisions', 'One', 'Two'),
    row('Daughter cells', 'Two', 'Four'),
    row('Chromosome number', 'Diploid (2n), same as parent', 'Haploid (n), half of parent'),
    row('Genetic identity', 'Identical to parent and each other', 'All genetically different'),
    row('Crossing over', 'No', 'Yes, in prophase I'),
    row('Homologous pairs', 'Do not pair', 'Pair up in prophase I and separate in anaphase I')], similarities: ['Both are preceded by DNA replication in interphase.', 'Both use a spindle and have prophase, metaphase, anaphase and telophase stages.'] },
  { a: 'DNA', b: 'RNA', keys: [['dna'], ['rna', 'mrna']], rows: [
    row('Strands', 'Double-stranded helix', 'Usually single-stranded'),
    row('Sugar', 'Deoxyribose', 'Ribose'),
    row('Bases', 'A, T, G, C', 'A, U, G, C (uracil replaces thymine)'),
    row('Location (eukaryotes)', 'Mainly in the nucleus', 'Made in the nucleus; works in the cytoplasm'),
    row('Function', 'Long-term storage of genetic information', 'Protein synthesis (mRNA, tRNA, rRNA)')], similarities: ['Both are nucleic acids made of nucleotides (phosphate, sugar, base).', 'Both use complementary base pairing.'] },
  { a: 'Prokaryotic cell', b: 'Eukaryotic cell', keys: [['prokaryot', 'bacteri'], ['eukaryot']], rows: [
    row('Nucleus', 'None; DNA free in the cytoplasm', 'Present, enclosed by a nuclear envelope'),
    row('DNA', 'Single circular chromosome, often plasmids', 'Several linear chromosomes'),
    row('Membrane-bound organelles', 'None', 'Present (mitochondria, ER, Golgi, …)'),
    row('Ribosomes', 'Smaller (70S)', 'Larger (80S)'),
    row('Size', 'Usually 1–10 µm', 'Usually 10–100 µm'),
    row('Division', 'Binary fission', 'Mitosis or meiosis')], similarities: ['Both have a cell membrane, cytoplasm, ribosomes and DNA.'] },
  { a: 'Plant cell', b: 'Animal cell', keys: [['plant cell', 'plant cells'], ['animal cell', 'animal cells']], rows: [
    row('Cell wall', 'Cellulose cell wall', 'None'),
    row('Chloroplasts', 'Present in green tissues', 'None'),
    row('Vacuole', 'Large permanent central vacuole', 'Small temporary vacuoles, if any'),
    row('Shape', 'Fixed, often rectangular', 'Flexible, often rounded'),
    row('Energy storage', 'Starch', 'Glycogen')], similarities: ['Both have a nucleus, cell membrane, cytoplasm, mitochondria, ribosomes, ER and Golgi apparatus.', 'Both carry out cellular respiration.'] },
  { a: 'Photosynthesis', b: 'Cellular respiration', keys: [['photosynthesis'], ['respiration']], rows: [
    row('Organisms', 'Plants, algae, some bacteria', 'All living organisms (including plants)'),
    row('Organelle', 'Chloroplast', 'Mitochondrion (and cytoplasm)'),
    row('Reactants', 'Carbon dioxide and water (+ light energy)', 'Glucose and oxygen'),
    row('Products', 'Glucose and oxygen', 'Carbon dioxide, water and ATP'),
    row('Energy', 'Stores light energy in glucose', 'Releases energy from glucose into ATP'),
    row('When', 'Only in light', 'All the time')], similarities: ['Both involve electron transport chains and ATP production.', 'The products of each are the reactants of the other.'] },
  { a: 'Aerobic respiration', b: 'Anaerobic respiration', keys: [['aerobic'], ['anaerobic', 'fermentation']], rows: [
    row('Oxygen', 'Needed', 'Not needed'),
    row('ATP per glucose', 'About 30–38', '2'),
    row('Products', 'Carbon dioxide and water', 'Lactic acid (muscles) or ethanol and CO₂ (yeast)'),
    row('Location', 'Cytoplasm and mitochondria', 'Cytoplasm only')], similarities: ['Both start with glycolysis.', 'Both release energy from glucose.'] },
  { a: 'Diffusion', b: 'Active transport', keys: [['diffusion'], ['active transport']], rows: [
    row('Direction', 'Down the concentration gradient (high → low)', 'Against the concentration gradient (low → high)'),
    row('Energy (ATP)', 'Not needed (passive)', 'Needed'),
    row('Proteins', 'Not needed for simple diffusion', 'Carrier proteins (pumps) needed')], similarities: ['Both move substances across the cell membrane.'] },
  { a: 'Diffusion', b: 'Osmosis', keys: [['diffusion'], ['osmosis']], rows: [
    row('What moves', 'Any particles (gases, solutes)', 'Water molecules only'),
    row('Membrane', 'Not required', 'A selectively permeable membrane is required'),
    row('Direction', 'High to low concentration of the particle', 'Dilute solution to concentrated solution (high to low water potential)')], similarities: ['Both are passive and need no ATP.', 'Osmosis is a special case of diffusion.'] },
  { a: 'Nervous system', b: 'Endocrine system', keys: [['nervous'], ['endocrine', 'hormon']], rows: [
    row('Signal', 'Electrical impulses (and neurotransmitters at synapses)', 'Hormones (chemicals)'),
    row('Transmission', 'Along neurons', 'In the blood'),
    row('Speed', 'Very fast', 'Slower'),
    row('Duration', 'Short-lived', 'Longer-lasting'),
    row('Target', 'Specific muscles or glands', 'Any cells with matching receptors')], similarities: ['Both coordinate the body’s responses and help maintain homeostasis.'] },
  { a: 'Arteries', b: 'Veins', keys: [['arter'], ['vein']], rows: [
    row('Direction of blood', 'Away from the heart', 'Towards the heart'),
    row('Pressure', 'High', 'Low'),
    row('Wall', 'Thick, muscular and elastic', 'Thin'),
    row('Lumen', 'Narrow', 'Wide'),
    row('Valves', 'None (except at the heart exits)', 'Present, to prevent backflow')], similarities: ['Both are blood vessels lined with endothelium.'] },
  { a: 'Genotype', b: 'Phenotype', keys: [['genotype'], ['phenotype']], rows: [
    row('Meaning', 'The alleles an organism has', 'The observable characteristic'),
    row('Example', 'Bb', 'Brown eyes'),
    row('Affected by environment', 'No', 'Yes, together with the genotype')], similarities: ['Both describe the same gene or trait.'] },
  { a: 'Dominant allele', b: 'Recessive allele', keys: [['dominant'], ['recessive']], rows: [
    row('Expression', 'Expressed with one copy (heterozygote)', 'Expressed only with two copies (homozygous)'),
    row('Notation', 'Capital letter (B)', 'Lower-case letter (b)')], similarities: ['Both are versions (alleles) of the same gene.', 'Neither word says how common the allele is.'] },
  { a: 'Transcription', b: 'Translation', keys: [['transcription'], ['translation']], rows: [
    row('Location (eukaryotes)', 'Nucleus', 'Ribosomes in the cytoplasm'),
    row('Template', 'DNA', 'mRNA'),
    row('Product', 'mRNA', 'Polypeptide (protein)'),
    row('Main molecules', 'RNA polymerase', 'Ribosome, tRNA')], similarities: ['Both are stages of protein synthesis and use complementary base pairing.'] },
  { a: 'Innate immunity', b: 'Adaptive immunity', keys: [['innate', 'non-specific'], ['adaptive', 'specific immun']], rows: [
    row('Specificity', 'Non-specific', 'Specific to one antigen'),
    row('Speed', 'Immediate', 'Days on first exposure, faster later'),
    row('Memory', 'None', 'Memory cells'),
    row('Examples', 'Skin, mucus, inflammation, phagocytes', 'B cells, antibodies, T cells')], similarities: ['Both defend the body against pathogens and work together.'] },
  // Batch 4 (R9-B02): a common confusion.
  { a: 'Breathing (ventilation)', b: 'Cellular respiration', keys: [['breathing', 'ventilation', 'inhal', 'exhal'], ['respiration']], rows: [
    row('What it is', 'A physical process: muscle movements that move air into and out of the lungs', 'A chemical reaction that releases energy from glucose'),
    row('Where', 'Lungs and airways (organ-system level)', 'Inside every living cell (cytoplasm and mitochondria)'),
    row('Product', 'Exchanges air; no energy is released from food', 'Releases energy, stored as ATP; makes CO₂ and water (aerobic)'),
    row('Organisms', 'Animals with lungs or similar organs', 'All living organisms, including plants and bacteria')], similarities: ['Breathing supplies the oxygen that aerobic respiration in cells uses and removes the carbon dioxide it produces.'] },
]);

/**
 * Batch 4 (G): curated relationships between two concepts ("How is X related to Y?"). Each
 * names two existing entries (by id) and states how they are connected; questions about pairs
 * not listed here are refused rather than answered with one term's definition.
 */
export interface Relationship { readonly a: string; readonly b: string; readonly summary: string; readonly links: readonly string[] }
const rel = (a: string, b: string, summary: string, links: string[]): Relationship => Object.freeze({ a, b, summary, links: Object.freeze(links) });

export const RELATIONSHIPS: readonly Relationship[] = Object.freeze([
  rel('transcription', 'translation', 'Transcription and translation are the two stages of protein synthesis: transcription copies a gene into mRNA in the nucleus, and translation then uses that mRNA at a ribosome to build the protein.', [
    'Transcription comes first; its product, mRNA, is the template for translation.',
    'The mRNA leaves the nucleus through a nuclear pore and attaches to a ribosome.',
    'The base sequence copied in transcription decides the codon sequence read in translation, and so the amino acid sequence.']),
  rel('photosynthesis', 'cellular-respiration', 'Photosynthesis and respiration are linked because the products of one are the reactants of the other: photosynthesis uses carbon dioxide and water to make glucose and oxygen, and respiration uses glucose and oxygen to release energy, producing carbon dioxide and water.', [
    'Photosynthesis stores light energy in glucose; respiration releases that energy as ATP.',
    'Plants carry out both; respiration happens all the time, photosynthesis only in the light.',
    'Together they cycle carbon between the air and living things (the carbon cycle).']),
  rel('gene', 'chromosome', 'A chromosome is one long DNA molecule, and a gene is a short section of that DNA at a particular position (locus); each chromosome carries many genes.', [
    'Genes are arranged in a line along the chromosome.',
    'Homologous chromosomes carry the same genes at the same loci, possibly as different alleles.']),
  rel('dna', 'gene', 'A gene is a section of DNA: its base sequence codes for one protein (or functional RNA).', [
    'DNA is the molecule; genes are the coding units within it.',
    'Much DNA lies between genes and does not code for proteins.']),
  rel('gene', 'allele', 'An allele is a version of a gene: the gene is the position and the trait it affects, and alleles are the different base sequences that can be found there.', [
    'A diploid organism has two alleles of each gene, one on each homologous chromosome.',
    'Different alleles can give different phenotypes (for example different eye colours).']),
  rel('genotype', 'phenotype', 'The genotype (the alleles an organism has) together with the environment determines the phenotype (its observable characteristics).', [
    'Different genotypes can give the same phenotype when one allele is dominant (AA and Aa).',
    'Organisms with the same genotype can differ in phenotype because of their environment.']),
  rel('enzyme', 'active-site', 'The active site is the region of an enzyme where the substrate binds; its shape is complementary to the substrate, which is why each enzyme is specific.', [
    'The active site is formed by the enzyme’s folded protein structure.',
    'If the enzyme is denatured the active site changes shape and the substrate no longer fits.']),
  rel('antigen', 'antibody', 'Antibodies are proteins made by B lymphocytes that bind specifically to antigens: each antibody’s binding site is complementary in shape to one antigen.', [
    'A new antigen triggers the production of matching antibodies and memory cells.',
    'Antibodies binding to antigens mark pathogens for destruction by phagocytes or clump them together.']),
  rel('natural-selection', 'evolution', 'Natural selection is the main mechanism of evolution: individuals with advantageous variations survive and reproduce more, so over many generations the allele frequencies of the population change.', [
    'Evolution is the change; natural selection is one cause of it.',
    'Variation from mutation and sexual reproduction is the raw material that selection acts on.']),
  rel('mutation', 'natural-selection', 'Mutations create new alleles, providing the variation on which natural selection acts.', [
    'Most mutations are neutral or harmful; a beneficial one may increase in frequency through selection.',
    'Selection does not cause mutations; they arise randomly.']),
  rel('nervous-system', 'hormone', 'The nervous and endocrine systems both coordinate the body: nerves send fast, short-lived electrical impulses to specific places, while hormones travel in the blood and act more slowly and for longer.', [
    'Both use chemical signals: neurotransmitters at synapses, hormones in the blood.',
    'Some responses use both (for example adrenaline release is triggered by nerves).']),
  rel('heart', 'gas-exchange', 'The circulatory and respiratory systems work together: the lungs load oxygen into the blood and remove carbon dioxide, and the heart pumps that blood to the body’s cells.', [
    'The right side of the heart pumps deoxygenated blood to the lungs; the left side pumps oxygenated blood to the body.',
    'Gas exchange happens by diffusion between alveoli and capillaries.']),
  rel('homeostasis', 'negative-feedback', 'Negative feedback is the mechanism of homeostasis: a change away from the set point triggers a response that reverses the change.', [
    'Examples: blood glucose (insulin and glucagon), body temperature, water balance (ADH).',
    'Receptors detect the change, a coordination centre processes it, and effectors respond.']),
  rel('atp', 'cellular-respiration', 'Cellular respiration releases energy from glucose and uses it to make ATP, which cells then use as their immediate energy source.', [
    'Aerobic respiration makes much more ATP per glucose than anaerobic respiration.',
    'ATP is used for muscle contraction, active transport and building large molecules.']),
  rel('diffusion', 'osmosis', 'Osmosis is a special case of diffusion: the net movement of water molecules across a partially permeable membrane from a dilute solution to a more concentrated one.', [
    'Both are passive and need no energy from respiration.',
    'Diffusion applies to any particles; osmosis refers only to water across a membrane.']),
  rel('trophic-level', 'food-chain', 'Each feeding step in a food chain is a trophic level: producers are the first level, primary consumers the second, and so on.', [
    'Only about 10 % of the energy passes from one trophic level to the next, so food chains rarely have more than four or five levels.',
    'Energy is lost at each level mainly through respiration, movement and waste.']),
  rel('dna-replication', 'mitosis', 'DNA replication happens in interphase before mitosis, so that each of the two daughter cells receives a full, identical copy of every chromosome.', [
    'After replication each chromosome consists of two identical sister chromatids, which separate in anaphase.',
    'Without replication first, each daughter cell would receive only half of the DNA.']),
  rel('meiosis', 'gamete', 'Meiosis is the cell division that produces gametes: it halves the chromosome number so that fertilisation restores the diploid number.', [
    'Crossing over and independent assortment in meiosis make each gamete genetically different.',
    'Body cells are diploid (2n); gametes made by meiosis are haploid (n).']),
  rel('decomposer', 'carbon-cycle', 'Decomposers return carbon to the air: when they respire as they break down dead organisms and waste, carbon dioxide is released.', [
    'Without decomposers, carbon would remain locked in dead material.',
    'Where decomposition is slow (for example in waterlogged soil), carbon can build up as peat and eventually fossil fuels.']),
  rel('insulin', 'liver', 'Insulin acts on the liver to lower blood glucose: it causes liver cells to take up glucose and store it as glycogen.', [
    'Glucagon has the opposite effect, causing the liver to break glycogen down into glucose.',
    'Both hormones are released by the pancreas and act by negative feedback.']),
]);

export interface Structure { readonly id: string; readonly title: string; readonly keys: readonly string[]; readonly parts: readonly { readonly label: string; readonly description: string }[] }
const part = (label: string, description: string) => ({ label, description });

export const STRUCTURES: readonly Structure[] = Object.freeze([
  { id: 'animal-cell', title: 'Animal cell (labelled parts)', keys: ['animal cell'], parts: [
    part('Cell membrane', 'Controls what enters and leaves the cell.'), part('Cytoplasm', 'Jelly-like fluid where many reactions happen.'),
    part('Nucleus', 'Contains DNA; controls the cell.'), part('Mitochondria', 'Site of aerobic respiration (ATP production).'),
    part('Ribosomes', 'Make proteins.'), part('Rough ER', 'Membranes with ribosomes; processes proteins.'),
    part('Golgi apparatus', 'Modifies and packages proteins.'), part('Lysosomes', 'Contain digestive enzymes.')] },
  { id: 'plant-cell', title: 'Plant cell (labelled parts)', keys: ['plant cell', 'leaf cell'], parts: [
    part('Cell wall', 'Cellulose layer that supports the cell.'), part('Cell membrane', 'Controls what enters and leaves the cell.'),
    part('Cytoplasm', 'Site of many reactions.'), part('Nucleus', 'Contains DNA; controls the cell.'),
    part('Chloroplasts', 'Site of photosynthesis.'), part('Large central vacuole', 'Stores cell sap; keeps the cell turgid.'),
    part('Mitochondria', 'Site of aerobic respiration.'), part('Ribosomes', 'Make proteins.')] },
  { id: 'bacterial-cell', title: 'Bacterial (prokaryotic) cell (labelled parts)', keys: ['bacterial cell', 'bacterium', 'prokaryotic cell', 'bacteria'], parts: [
    part('Cell wall', 'Peptidoglycan wall that supports the cell.'), part('Cell membrane', 'Controls what enters and leaves.'),
    part('Cytoplasm', 'Site of reactions.'), part('Circular DNA (nucleoid)', 'Single chromosome, not in a nucleus.'),
    part('Plasmids', 'Small rings of DNA, often carrying antibiotic-resistance genes.'), part('Ribosomes (70S)', 'Make proteins.'),
    part('Flagellum (some)', 'Tail-like structure for movement.')] },
  { id: 'neuron', title: 'Motor neuron (labelled parts)', keys: ['neuron', 'neurone', 'nerve cell'], parts: [
    part('Dendrites', 'Receive impulses from other neurons.'), part('Cell body', 'Contains the nucleus.'),
    part('Axon', 'Carries the impulse away from the cell body.'), part('Myelin sheath', 'Insulates the axon and speeds up the impulse.'),
    part('Axon terminals', 'Release neurotransmitter at synapses.')] },
  { id: 'heart', title: 'Human heart (labelled parts)', keys: ['heart'], parts: [
    part('Right atrium', 'Receives deoxygenated blood from the body (vena cava).'), part('Right ventricle', 'Pumps blood to the lungs (pulmonary artery).'),
    part('Left atrium', 'Receives oxygenated blood from the lungs (pulmonary vein).'), part('Left ventricle', 'Thickest wall; pumps blood to the body (aorta).'),
    part('Valves', 'Prevent backflow of blood.'), part('Septum', 'Wall separating the left and right sides.')] },
  { id: 'nephron', title: 'Nephron (labelled parts)', keys: ['nephron', 'kidney tubule'], parts: [
    part('Glomerulus', 'Knot of capillaries where blood is filtered under high pressure.'), part('Bowman’s capsule', 'Cup that collects the filtrate.'),
    part('Proximal convoluted tubule', 'Reabsorbs all glucose and most water and salts into the blood.'), part('Loop of Henle', 'Sets up a salt gradient that helps water reabsorption.'),
    part('Collecting duct', 'Reabsorbs water under the control of ADH; carries urine to the ureter.')] },
  { id: 'leaf', title: 'Leaf cross-section (labelled parts)', keys: ['leaf', 'leaf cross-section', 'cross-section of a leaf'], parts: [
    part('Waxy cuticle', 'Reduces water loss.'), part('Upper epidermis', 'Transparent layer that lets light through.'),
    part('Palisade mesophyll', 'Tightly packed cells with many chloroplasts; main site of photosynthesis.'), part('Spongy mesophyll', 'Loosely packed cells with air spaces for gas diffusion.'),
    part('Vein (xylem and phloem)', 'Xylem brings water; phloem carries sugars away.'), part('Stoma and guard cells', 'Pore in the lower epidermis that lets CO₂ in and O₂ and water vapour out; guard cells open and close it.')] },
  { id: 'alveolus', title: 'Alveolus and capillary (labelled parts)', keys: ['alveolus', 'alveoli', 'air sac'], parts: [
    part('Alveolar wall', 'One cell thick: a short diffusion distance.'), part('Moist lining', 'Gases dissolve before diffusing.'),
    part('Capillary', 'Surrounds the alveolus; blood flow keeps the concentration gradient steep.'), part('Oxygen (O₂)', 'Diffuses from the air in the alveolus into the blood.'),
    part('Carbon dioxide (CO₂)', 'Diffuses from the blood into the alveolus.')] },
  { id: 'villus', title: 'Villus of the small intestine (labelled parts)', keys: ['villus', 'villi'], parts: [
    part('Microvilli', 'Folds of the cell membrane that increase the surface area further.'), part('Epithelium', 'One cell thick: a short diffusion distance.'),
    part('Capillary network', 'Absorbs glucose and amino acids into the blood.'), part('Lacteal', 'Lymph vessel that absorbs fatty acids and glycerol.')] },
  { id: 'dna', title: 'DNA structure (labelled parts)', keys: ['dna', 'double helix', 'nucleotide'], parts: [
    part('Sugar–phosphate backbone', 'Alternating deoxyribose and phosphate groups on each strand.'), part('Bases', 'A, T, G and C attached to the sugars.'),
    part('Complementary base pairs', 'A–T and G–C joined by hydrogen bonds.'), part('Double helix', 'Two antiparallel strands twisted together.')] },
]);

export interface CauseEffect { readonly triggers: readonly RegExp[]; readonly cause: string; readonly effects: readonly string[]; readonly entry: string }

export const CAUSE_EFFECT: readonly CauseEffect[] = Object.freeze([
  // Batch 4 (R9-B03): cells in solutions of different concentration (osmosis).
  { triggers: [/plant cells?\b.*\b(pure|distilled|fresh) water|(pure|distilled|fresh) water\b.*\bplant cells?/], entry: 'osmosis', cause: 'A plant cell placed in pure (distilled) water', effects: ['The water outside is more dilute than the cell contents, so water enters the cell by osmosis.', 'The vacuole and cytoplasm swell and push against the cell wall.', 'The strong cell wall resists further expansion, so the cell becomes turgid instead of bursting.'] },
  { triggers: [/plant cells?\b.*\b(concentrated|strong|salt|sugar)\w* (salt |sugar )?solution|(concentrated|strong) (salt|sugar) solution\b.*\bplant cells?/], entry: 'osmosis', cause: 'A plant cell placed in a concentrated solution', effects: ['The solution outside is more concentrated than the cell contents, so water leaves the cell by osmosis.', 'The vacuole shrinks and the cell becomes flaccid.', 'With enough water loss the membrane pulls away from the cell wall (plasmolysis).'] },
  { triggers: [/(red blood cells?|animal cells?|blood cells?|\bcells?)\b.*\b(pure|distilled) water|(pure|distilled) water\b.*\b(red blood cells?|animal cells?|cells?)\b/], entry: 'osmosis', cause: 'Red blood cells (animal cells) placed in pure (distilled) water', effects: ['The water outside is more dilute than the cytoplasm, so water enters the cells by osmosis.', 'The cells swell because animal cells have no cell wall to resist the pressure.', 'The membrane bursts (lysis; for red blood cells, haemolysis).'] },
  { triggers: [/(red blood cells?|animal cells?|blood cells?)\b.*\b(concentrated|strong|salt)\w* (salt |sugar )?solution|(concentrated|strong) (salt|sugar) solution\b.*\b(red blood cells?|animal cells?)/], entry: 'osmosis', cause: 'Red blood cells (animal cells) placed in a concentrated salt solution', effects: ['The solution outside is more concentrated than the cytoplasm, so water leaves the cells by osmosis.', 'The cells shrink and shrivel (crenation in red blood cells).'] },
  { triggers: [/enzymes?\b.*\b(temperature|heat|heated|hot|boil\w*)|\b(temperature|heat|heated|boil\w*)\b.*\benzymes?/], entry: 'denaturation', cause: 'Temperature far above an enzyme’s optimum', effects: ['Bonds holding the enzyme’s shape break.', 'The active site changes shape (denaturation).', 'The substrate no longer fits, so the reaction rate falls sharply.', 'Up to the optimum, a higher temperature increases the rate because particles collide more often.'] },
  { triggers: [/\bph\b.*\benzymes?|enzymes?\b.*\bph\b/], entry: 'denaturation', cause: 'pH far from an enzyme’s optimum', effects: ['Charges in the active site change and bonds holding its shape break.', 'The enzyme denatures, so the rate falls.'] },
  { triggers: [/(no|lack of|without|less|low) insulin|insulin.*(not|isn.t) (produced|made)|pancreas.*(stops|fails)/], entry: 'insulin', cause: 'Too little insulin', effects: ['Cells take up less glucose and the liver stores less glycogen.', 'Blood glucose stays high (hyperglycaemia), as in type 1 diabetes.'] },
  { triggers: [/(mutation|base).*(change|substitut|delet|insert).*(protein|amino)|effect of (a )?mutation|what happens if.*mutation/], entry: 'mutation', cause: 'A change in the DNA base sequence of a gene', effects: ['The mRNA codon(s) change.', 'A different amino acid may be inserted (or none, if the code is redundant; or the chain may stop early).', 'The protein may fold differently and lose or change its function.', 'An insertion or deletion shifts the reading frame and usually changes every following amino acid.'] },
  { triggers: [/non-?disjunction/], entry: 'meiosis', cause: 'Non-disjunction in meiosis', effects: ['Chromosomes fail to separate properly.', 'Some gametes have an extra chromosome and some a missing one.', 'Fertilisation can give an embryo with 47 or 45 chromosomes (for example trisomy 21, Down syndrome).'] },
  { triggers: [/(overuse|misuse).*antibiotic|antibiotic resistance|resistant bacteria/], entry: 'natural-selection', cause: 'Frequent or incomplete use of antibiotics', effects: ['A few bacteria already carry random mutations giving resistance.', 'The antibiotic kills the non-resistant bacteria (selection pressure).', 'Resistant bacteria survive, reproduce and pass on the resistance allele.', 'The population becomes mostly resistant.'] },
  { triggers: [/(less|low|reduced|no) (light|carbon dioxide|co2).*photosynth|photosynth.*(less|low|reduced|no) (light|carbon dioxide|co2)|stomata (close|closed)/], entry: 'photosynthesis', cause: 'A shortage of light or carbon dioxide', effects: ['The limiting factor slows the light-dependent reactions (light) or the Calvin cycle (CO₂).', 'Less glucose is made, so the plant grows more slowly.'] },
  { triggers: [/(no|lack of|without|less) oxygen.*(muscle|cell|respir)|exercise.*lactic|oxygen debt/], entry: 'fermentation', cause: 'Too little oxygen for muscle cells (for example during hard exercise)', effects: ['Muscle cells switch to anaerobic respiration.', 'Only 2 ATP per glucose are made and lactic acid builds up, causing fatigue.', 'Extra oxygen is needed afterwards to remove the lactic acid (oxygen debt).'] },
  { triggers: [/body temperature.*(rises|increase|too high)|overheat|(person|body|human|you) (is |gets? |becomes? )?too hot/], entry: 'negative-feedback', cause: 'A rise in body temperature', effects: ['Thermoreceptors detect the change; the hypothalamus responds.', 'Sweating increases (evaporation cools the skin) and skin arterioles dilate (vasodilation), so more heat is lost.', 'Temperature falls back to the set point (negative feedback).'] },
  { triggers: [/remov(e|al|ing) (of )?(a |the )?(predator|top predator)|predators? (are )?removed/], entry: 'population', cause: 'Removal of a predator from a food web', effects: ['The prey population increases.', 'The prey may then over-consume its food, so the producer population falls.', 'Eventually the prey population may crash from lack of food.'] },
  { triggers: [/deforestation|burning fossil fuels|cutting down (trees|forests)/], entry: 'carbon-cycle', cause: 'Deforestation and burning of fossil fuels', effects: ['Less CO₂ is removed by photosynthesis and more is released by combustion.', 'Atmospheric CO₂ rises, strengthening the greenhouse effect.', 'Habitats and biodiversity are also lost.'] },
]);

export function processDiagram(p: Process): DiagramData {
  const nodes = p.stages.map((st, i) => ({ id: `s${i + 1}`, label: st.name, detail: st.detail }));
  const edges = nodes.slice(1).map((n, i) => ({ from: nodes[i]!.id, to: n.id }));
  if (p.kind === 'cycle') edges.push({ from: nodes[nodes.length - 1]!.id, to: nodes[0]!.id });
  return { kind: p.kind, title: `${p.name} (${p.kind === 'cycle' ? 'cycle' : 'flowchart'})`, nodes, edges };
}
