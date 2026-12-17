// Agent 3: a small, bounded, curated biology reference for secondary-school level questions.
// Every entry was written for this project as general textbook knowledge. It is NOT course
// material, NOT aligned to an official curriculum, NOT teacher-reviewed, and NOT generated at
// runtime. Content changes should be reviewed by a teacher.
// Coverage is deliberately limited: anything not listed here is reported as unsupported.

export type Topic =
  | 'cells' | 'transport' | 'molecular-genetics' | 'genetics' | 'cell-division' | 'energy'
  | 'enzymes' | 'homeostasis' | 'nervous' | 'endocrine' | 'circulatory' | 'respiratory'
  | 'digestive' | 'immune' | 'evolution' | 'ecology' | 'biomolecules';

export const TOPIC_NAMES: Readonly<Record<Topic, string>> = Object.freeze({
  cells: 'Cells and organelles', transport: 'Transport across membranes', 'molecular-genetics': 'DNA, RNA and protein synthesis',
  genetics: 'Genetics and inheritance', 'cell-division': 'Mitosis and meiosis', energy: 'Cellular respiration and photosynthesis',
  enzymes: 'Enzymes', homeostasis: 'Homeostasis', nervous: 'Nervous system', endocrine: 'Endocrine system',
  circulatory: 'Circulatory system', respiratory: 'Respiratory system', digestive: 'Digestive system',
  immune: 'Immune system', evolution: 'Evolution and natural selection', ecology: 'Ecology', biomolecules: 'Biological molecules',
});

export interface Entry {
  readonly id: string;
  readonly term: string;
  /** Other names matched in questions (lower case). */
  readonly aliases: readonly string[];
  readonly topic: Topic;
  readonly definition: string;
  /** Key facts, each a complete sentence. */
  readonly points: readonly string[];
  /** Ids of related entries (vocabulary links). */
  readonly related: readonly string[];
}

const e = (id: string, term: string, topic: Topic, aliases: string[], definition: string, points: string[], related: string[] = []): Entry =>
  Object.freeze({ id, term, topic, aliases: Object.freeze(aliases), definition, points: Object.freeze(points), related: Object.freeze(related) });

export const ENTRIES: readonly Entry[] = Object.freeze([
  // Cells and organelles
  e('cell', 'Cell', 'cells', ['cells', 'cell theory'], 'The cell is the smallest unit of life that can carry out all life processes.', [
    'Cell theory: all living things are made of one or more cells, the cell is the basic unit of life, and all cells come from pre-existing cells.',
    'Cells are either prokaryotic (no nucleus) or eukaryotic (with a nucleus and membrane-bound organelles).'], ['prokaryotic-cell', 'eukaryotic-cell', 'cell-membrane']),
  e('cell-membrane', 'Cell membrane', 'cells', ['plasma membrane', 'cell membrane', 'membrane', 'phospholipid bilayer', 'fluid mosaic model'], 'The cell membrane is a thin, selectively permeable phospholipid bilayer with embedded proteins that surrounds every cell and controls what enters and leaves.', [
    'Phospholipids have hydrophilic (water-attracting) heads facing outward and hydrophobic (water-repelling) tails facing inward.',
    'Membrane proteins act as channels, carriers, receptors and markers; the fluid mosaic model describes these proteins moving within the fluid lipid layer.',
    'Small non-polar molecules such as O₂ and CO₂ cross easily; ions and large polar molecules need proteins.'], ['diffusion', 'osmosis', 'active-transport']),
  e('nucleus', 'Nucleus', 'cells', ['nucleus', 'nuclei', 'nuclear envelope', 'nucleolus'], 'The nucleus is the membrane-bound organelle in eukaryotic cells that contains the DNA and controls the cell’s activities.', [
    'It is surrounded by a double membrane, the nuclear envelope, with nuclear pores that let mRNA leave.',
    'The nucleolus inside the nucleus makes ribosomal RNA and assembles ribosome subunits.',
    'Transcription (DNA → mRNA) happens in the nucleus.'], ['dna', 'transcription', 'chromosome']),
  e('mitochondrion', 'Mitochondrion', 'cells', ['mitochondria', 'mitochondrion', 'powerhouse of the cell'], 'The mitochondrion is the double-membraned organelle where aerobic cellular respiration releases energy from glucose and stores it in ATP.', [
    'The Krebs cycle takes place in the matrix and the electron transport chain on the folded inner membrane (cristae).',
    'Mitochondria contain their own small circular DNA and ribosomes.',
    'Both plant and animal cells have mitochondria.'], ['cellular-respiration', 'atp']),
  e('chloroplast', 'Chloroplast', 'cells', ['chloroplasts', 'chloroplast', 'thylakoid', 'stroma', 'grana'], 'The chloroplast is the double-membraned organelle in plant and algal cells where photosynthesis converts light energy into chemical energy in glucose.', [
    'Chlorophyll in the thylakoid membranes absorbs light for the light-dependent reactions.',
    'The Calvin cycle (light-independent reactions) takes place in the stroma.',
    'Chloroplasts contain their own DNA and ribosomes.'], ['photosynthesis']),
  e('ribosome', 'Ribosome', 'cells', ['ribosomes', 'ribosome'], 'A ribosome is a small structure made of rRNA and protein that builds proteins by translating mRNA.', [
    'Ribosomes are found free in the cytoplasm or attached to the rough endoplasmic reticulum.',
    'Ribosomes are not surrounded by a membrane, so prokaryotes have them too (smaller ones).'], ['translation', 'rough-er']),
  e('rough-er', 'Endoplasmic reticulum', 'cells', ['endoplasmic reticulum', 'rough er', 'smooth er', 'rough endoplasmic reticulum', 'smooth endoplasmic reticulum'], 'The endoplasmic reticulum (ER) is a network of membranes in the cytoplasm: rough ER carries ribosomes and processes proteins; smooth ER makes lipids and detoxifies.', [
    'Proteins made on rough ER are folded there and sent in vesicles to the Golgi apparatus.',
    'Smooth ER has no ribosomes; it makes lipids such as phospholipids and steroids.'], ['ribosome', 'golgi']),
  e('golgi', 'Golgi apparatus', 'cells', ['golgi apparatus', 'golgi body', 'golgi'], 'The Golgi apparatus modifies, sorts and packages proteins and lipids into vesicles for transport inside the cell or secretion.', [
    'Vesicles from the rough ER fuse with the Golgi; finished products leave in new vesicles.',
    'Secretory vesicles release their contents by exocytosis.'], ['rough-er', 'lysosome']),
  e('lysosome', 'Lysosome', 'cells', ['lysosomes', 'lysosome'], 'A lysosome is a membrane-bound vesicle containing digestive enzymes that break down worn-out organelles, food particles and engulfed microbes.', [
    'Lysosomes are made by the Golgi apparatus.',
    'They are common in animal cells and are important in phagocytes.'], ['golgi', 'phagocyte']),
  e('vacuole', 'Vacuole', 'cells', ['vacuole', 'vacuoles', 'central vacuole'], 'A vacuole is a membrane-bound sac that stores water, ions and other substances; plant cells have a large central vacuole.', [
    'The central vacuole keeps plant cells firm (turgid) by pushing the cytoplasm against the cell wall.',
    'Animal cells have small, temporary vacuoles.'], ['osmosis', 'cell-wall']),
  e('cell-wall', 'Cell wall', 'cells', ['cell wall', 'cell walls', 'cellulose'], 'The cell wall is a rigid layer outside the cell membrane of plants, fungi and most bacteria that supports and protects the cell.', [
    'Plant cell walls are made of cellulose; fungal walls of chitin; bacterial walls of peptidoglycan.',
    'The wall is fully permeable; the cell membrane, not the wall, controls what enters the cell.',
    'Animal cells have no cell wall.'], ['cell-membrane', 'vacuole']),
  e('cytoplasm', 'Cytoplasm', 'cells', ['cytoplasm', 'cytosol', 'cytoskeleton'], 'The cytoplasm is everything inside the cell membrane except the nucleus: the fluid cytosol, the organelles and the cytoskeleton.', [
    'Glycolysis, the first stage of cellular respiration, happens in the cytosol.',
    'The cytoskeleton of protein fibres gives the cell its shape and moves organelles.'], ['cellular-respiration']),
  e('prokaryotic-cell', 'Prokaryotic cell', 'cells', ['prokaryote', 'prokaryotes', 'prokaryotic', 'bacteria', 'bacterium', 'bacterial cell'], 'A prokaryotic cell has no nucleus and no membrane-bound organelles; its DNA is a single circular chromosome in the cytoplasm.', [
    'Bacteria and archaea are prokaryotes.',
    'They have ribosomes, a cell membrane, cytoplasm and usually a cell wall; many have plasmids, flagella and pili.',
    'They divide by binary fission, not by mitosis.'], ['eukaryotic-cell', 'ribosome']),
  e('eukaryotic-cell', 'Eukaryotic cell', 'cells', ['eukaryote', 'eukaryotes', 'eukaryotic'], 'A eukaryotic cell has a nucleus and membrane-bound organelles; animals, plants, fungi and protists are eukaryotes.', [
    'Eukaryotic DNA is linear and arranged in several chromosomes inside the nucleus.',
    'Eukaryotic cells are usually much larger than prokaryotic cells.'], ['prokaryotic-cell', 'nucleus']),

  // Transport
  e('diffusion', 'Diffusion', 'transport', ['diffusion', 'simple diffusion', 'concentration gradient'], 'Diffusion is the net movement of particles from a region of higher concentration to a region of lower concentration, down a concentration gradient.', [
    'Diffusion is passive: it uses the particles’ own kinetic energy, not ATP.',
    'It is faster with a steeper gradient, a higher temperature, a larger surface area and a shorter distance.'], ['osmosis', 'facilitated-diffusion', 'active-transport']),
  e('osmosis', 'Osmosis', 'transport', ['osmosis', 'hypotonic', 'hypertonic', 'isotonic', 'water potential'], 'Osmosis is the net movement of water molecules across a selectively permeable membrane from a dilute solution (more free water) to a more concentrated solution.', [
    'Osmosis is passive diffusion of water; it needs no ATP.',
    'In a hypotonic solution an animal cell gains water and may burst; a plant cell becomes turgid because the cell wall resists.',
    'In a hypertonic solution cells lose water; plant cells become plasmolysed.'], ['diffusion', 'cell-membrane', 'vacuole']),
  e('facilitated-diffusion', 'Facilitated diffusion', 'transport', ['facilitated diffusion', 'channel protein', 'carrier protein'], 'Facilitated diffusion is the passive movement of molecules down their concentration gradient through channel or carrier proteins in the membrane.', [
    'It is used by ions and polar molecules such as glucose that cannot cross the lipid bilayer directly.',
    'It needs no ATP because the movement is down the gradient.'], ['diffusion', 'active-transport']),
  e('active-transport', 'Active transport', 'transport', ['active transport', 'sodium-potassium pump', 'protein pump'], 'Active transport moves substances against their concentration gradient (from low to high concentration) using carrier proteins and energy from ATP.', [
    'Examples: the sodium–potassium pump in neurons and the uptake of mineral ions by root hair cells.',
    'Cells that do a lot of active transport have many mitochondria.'], ['diffusion', 'atp']),
  e('bulk-transport', 'Endocytosis and exocytosis', 'transport', ['endocytosis', 'exocytosis', 'phagocytosis', 'bulk transport'], 'Endocytosis takes large particles into a cell by folding the membrane around them into a vesicle; exocytosis releases substances when a vesicle fuses with the membrane.', [
    'Phagocytosis (“cell eating”) is endocytosis of large particles such as bacteria.',
    'Both processes need energy from ATP.'], ['phagocyte', 'golgi']),

  // Molecular genetics
  e('dna', 'DNA', 'molecular-genetics', ['dna', 'deoxyribonucleic acid', 'double helix', 'nucleotide', 'nucleotides', 'base pairing'], 'DNA (deoxyribonucleic acid) is the double-stranded molecule that stores genetic information as a sequence of bases.', [
    'Each nucleotide has a phosphate, the sugar deoxyribose and one base: adenine (A), thymine (T), guanine (G) or cytosine (C).',
    'Complementary bases pair by hydrogen bonds: A with T and G with C; the two strands are antiparallel and twist into a double helix.',
    'DNA is copied by semi-conservative replication before a cell divides.'], ['rna', 'gene', 'chromosome', 'dna-replication']),
  e('rna', 'RNA', 'molecular-genetics', ['rna', 'ribonucleic acid', 'mrna', 'rrna', 'messenger rna'], 'RNA (ribonucleic acid) is a usually single-stranded nucleic acid that carries out the instructions in DNA, mainly in protein synthesis.', [
    'RNA contains the sugar ribose and the base uracil (U) instead of thymine.',
    'mRNA carries the code from DNA to the ribosome; tRNA brings amino acids; rRNA forms part of ribosomes.'], ['dna', 'transcription', 'translation']),
  e('dna-replication', 'DNA replication', 'molecular-genetics', ['dna replication', 'replication', 'semi-conservative'], 'DNA replication is the copying of DNA before cell division, producing two identical DNA molecules, each with one old and one new strand (semi-conservative).', [
    'Helicase unwinds the helix; DNA polymerase adds complementary nucleotides; ligase joins fragments.',
    'It happens in the S phase of interphase.'], ['dna', 'cell-cycle']),
  e('dna-polymerase', 'DNA polymerase', 'molecular-genetics', ['dna polymerase'], 'DNA polymerase is the enzyme that builds a new DNA strand during DNA replication, adding nucleotides one at a time that are complementary to the template strand (A pairs with T, C pairs with G).', [
    'It joins each new nucleotide to the growing strand, forming the sugar–phosphate backbone.',
    'It can only add nucleotides in one direction along the new strand.',
    'It checks (proofreads) many of the bases it adds, which keeps copying errors rare.'], ['dna-replication', 'dna', 'enzyme', 'dna-helicase']),
  e('rna-polymerase', 'RNA polymerase', 'molecular-genetics', ['rna polymerase'], 'RNA polymerase is the enzyme that carries out transcription: it binds to DNA at the start of a gene, separates the two strands and builds a complementary mRNA strand from RNA nucleotides.', [
    'It uses one DNA strand (the template strand) and pairs U, not T, with A.',
    'In eukaryotic cells it works in the nucleus.',
    'Unlike DNA polymerase, it makes RNA, not DNA, and copies one gene rather than the whole chromosome.'], ['transcription', 'rna', 'enzyme', 'dna-polymerase']),
  e('dna-helicase', 'DNA helicase', 'molecular-genetics', ['dna helicase', 'helicase'], 'DNA helicase is the enzyme that unwinds the DNA double helix and separates the two strands by breaking the hydrogen bonds between complementary bases, so each strand can act as a template during replication.', [
    'It acts at the start of DNA replication, before DNA polymerase adds new nucleotides.',
    'Only the weak hydrogen bonds between bases are broken; the sugar–phosphate backbones stay intact.'], ['dna-replication', 'dna-polymerase', 'enzyme']),
  e('dna-ligase', 'DNA ligase', 'molecular-genetics', ['dna ligase', 'ligase'], 'DNA ligase is the enzyme that joins pieces of DNA by forming bonds in the sugar–phosphate backbone, for example joining the short fragments made during replication.', [
    'In genetic engineering it is used to join a gene into a plasmid (vector).',
    'It seals gaps in the backbone; it does not add new bases.'], ['dna-replication', 'dna-polymerase', 'enzyme']),
  e('gene', 'Gene', 'molecular-genetics', ['gene', 'genes', 'genome'], 'A gene is a section of DNA at a particular position (locus) on a chromosome that codes for a protein or functional RNA.', [
    'Different versions of the same gene are called alleles.',
    'The genome is all of an organism’s genetic material.'], ['allele', 'chromosome', 'protein-synthesis']),
  e('chromosome', 'Chromosome', 'molecular-genetics', ['chromosome', 'chromosomes', 'chromatid', 'chromatids', 'karyotype', 'diploid', 'haploid'], 'A chromosome is one long DNA molecule wound around proteins (histones); it carries many genes.', [
    'Human body cells are diploid (2n = 46, 23 homologous pairs); gametes are haploid (n = 23).',
    'After replication a chromosome consists of two identical sister chromatids joined at the centromere.',
    'Homologous chromosomes carry the same genes at the same loci, but possibly different alleles.'], ['gene', 'mitosis', 'meiosis']),
  e('transcription', 'Transcription', 'molecular-genetics', ['transcription'], 'Transcription is the first stage of protein synthesis, in which RNA polymerase copies the base sequence of a gene into a strand of mRNA in the nucleus.', [
    'The mRNA is complementary to the template strand of DNA, with U in place of T.',
    'In eukaryotes the mRNA is processed (introns removed) and leaves through a nuclear pore.'], ['translation', 'rna', 'protein-synthesis']),
  e('translation', 'Translation', 'molecular-genetics', ['translation'], 'Translation is the second stage of protein synthesis, in which a ribosome reads mRNA codons and tRNA molecules bring the matching amino acids to build a polypeptide.', [
    'A codon is three mRNA bases that code for one amino acid; the tRNA anticodon is complementary to it.',
    'Translation starts at the start codon AUG and ends at a stop codon.'], ['transcription', 'ribosome', 'protein-synthesis']),
  e('codon', 'Codon', 'molecular-genetics', ['codon', 'codons', 'genetic code', 'triplet code', 'start codon', 'stop codon'], 'A codon is a sequence of three bases in mRNA that codes for one amino acid (or is a start or stop signal).', [
    'The genetic code is read in non-overlapping triplets; most amino acids are coded by more than one codon (the code is degenerate).',
    'AUG is the usual start codon; UAA, UAG and UGA are stop codons, which code for no amino acid.',
    'During translation each codon pairs with the complementary anticodon of a tRNA molecule.'], ['translation', 'mutation']),
  e('protein-synthesis', 'Protein synthesis', 'molecular-genetics', ['protein synthesis', 'gene expression', 'central dogma'], 'Protein synthesis is the making of a protein from the code in a gene, by transcription (DNA → mRNA) and translation (mRNA → protein).', [
    'The sequence of bases in DNA determines the sequence of amino acids, which determines how the protein folds and works.'], ['transcription', 'translation', 'mutation']),
  e('mutation', 'Mutation', 'molecular-genetics', ['mutation', 'mutations', 'substitution', 'mutagen'], 'A mutation is a change in the base sequence of DNA.', [
    'Substitutions change one base and may change one amino acid (or none, because the code is redundant).',
    'Insertions and deletions cause frameshifts that usually change every following codon.',
    'Mutations are random; they are the original source of new alleles and genetic variation. Mutagens such as UV light and some chemicals increase the rate.'], ['gene', 'allele', 'natural-selection']),

  // Genetics
  e('allele', 'Allele', 'genetics', ['allele', 'alleles'], 'An allele is one of the different versions of a gene.', [
    'Diploid organisms have two alleles for each gene, one from each parent.'], ['gene', 'dominant', 'genotype']),
  e('genotype', 'Genotype', 'genetics', ['genotype', 'genotypes'], 'The genotype is the combination of alleles an organism has for a gene, for example Bb.', [
    'Homozygous means two identical alleles (BB or bb); heterozygous means two different alleles (Bb).'], ['phenotype', 'allele']),
  e('phenotype', 'Phenotype', 'genetics', ['phenotype', 'phenotypes'], 'The phenotype is the observable characteristic of an organism, produced by its genotype and its environment.', [], ['genotype']),
  e('dominant', 'Dominant and recessive alleles', 'genetics', ['dominant', 'recessive', 'dominant allele', 'recessive allele', 'homozygous', 'heterozygous', 'codominance', 'incomplete dominance'], 'A dominant allele is expressed in the phenotype when at least one copy is present; a recessive allele is expressed only when two copies are present.', [
    'Dominance describes how alleles are expressed, not how common they are in a population.',
    'In codominance both alleles are fully expressed (for example AB blood group); in incomplete dominance the heterozygote shows a blend.'], ['allele', 'punnett-square']),
  e('punnett-square', 'Punnett square', 'genetics', ['punnett square', 'monohybrid cross', 'dihybrid cross', 'test cross'], 'A Punnett square is a grid that shows the possible combinations of parental alleles in offspring and their expected ratios.', [
    'A monohybrid cross of two heterozygotes (Bb × Bb) gives a 1 : 2 : 1 genotype ratio and a 3 : 1 phenotype ratio.',
    'Ratios are probabilities for each offspring, not exact counts.',
    'A test cross with a homozygous recessive individual reveals an unknown genotype.'], ['dominant', 'genotype']),
  e('sex-linked', 'Sex-linked inheritance', 'genetics', ['sex-linked', 'sex linked', 'x-linked', 'x linked'], 'Sex-linked genes are carried on a sex chromosome, usually the X chromosome, so their inheritance pattern differs between males and females.', [
    'Males (XY) have only one X, so a single recessive X-linked allele is expressed; this is why red–green colour blindness is more common in males.'], ['chromosome', 'dominant']),

  // Cell division
  e('cell-cycle', 'Cell cycle', 'cell-division', ['cell cycle', 'interphase'], 'The cell cycle is the sequence of growth, DNA replication and division in a eukaryotic cell: interphase (G1, S, G2), mitosis and cytokinesis.', [
    'DNA is replicated in the S phase of interphase.',
    'Checkpoints control the cycle; uncontrolled division can lead to cancer.'], ['mitosis', 'dna-replication']),
  e('mitosis', 'Mitosis', 'cell-division', ['mitosis', 'mitotic'], 'Mitosis is nuclear division that produces two genetically identical diploid daughter cells; it is used for growth, repair and asexual reproduction.', [
    'Stages: prophase, metaphase, anaphase, telophase, followed by cytokinesis.',
    'Sister chromatids are separated, so each daughter cell gets a full identical set of chromosomes.'], ['meiosis', 'cell-cycle', 'chromosome']),
  e('meiosis', 'Meiosis', 'cell-division', ['meiosis', 'meiotic', 'independent assortment'], 'Meiosis is a two-stage nuclear division that produces four genetically different haploid cells (gametes in animals).', [
    'Meiosis I separates homologous chromosomes (halving the chromosome number); meiosis II separates sister chromatids.',
    'Crossing over in prophase I and independent assortment in metaphase I create genetic variation.',
    'Errors such as non-disjunction can give gametes with an extra or a missing chromosome.'], ['mitosis', 'chromosome', 'allele']),

  // Energy
  e('atp', 'ATP', 'energy', ['atp', 'adenosine triphosphate', 'adp'], 'ATP (adenosine triphosphate) is the molecule cells use to transfer energy to the reactions and processes that need it.', [
    'Removing a phosphate (ATP → ADP + phosphate) releases energy; cellular respiration regenerates ATP.'], ['cellular-respiration', 'active-transport']),
  e('cellular-respiration', 'Cellular respiration', 'energy', ['cellular respiration', 'aerobic respiration', 'respiration'], 'Cellular respiration is the chemical process in all living cells that releases energy from glucose to make ATP: C₆H₁₂O₆ + 6O₂ → 6CO₂ + 6H₂O + energy (ATP).', [
    'Stages: glycolysis (cytoplasm), Krebs cycle (mitochondrial matrix) and the electron transport chain (inner mitochondrial membrane).',
    'Aerobic respiration yields about 30–38 ATP per glucose; oxygen is the final electron acceptor.',
    'Respiration happens in plant cells as well as animal cells, day and night.'], ['mitochondrion', 'atp', 'fermentation', 'photosynthesis']),
  e('fermentation', 'Anaerobic respiration (fermentation)', 'energy', ['anaerobic respiration', 'fermentation', 'lactic acid fermentation', 'alcoholic fermentation', 'lactic acid'], 'Anaerobic respiration releases energy from glucose without oxygen, producing only 2 ATP per glucose by glycolysis.', [
    'In muscle cells pyruvate becomes lactic acid; in yeast it becomes ethanol and carbon dioxide.'], ['cellular-respiration']),
  e('photosynthesis', 'Photosynthesis', 'energy', ['photosynthesis', 'photosynthesise', 'photosynthesize', 'calvin cycle', 'light-dependent reactions', 'light dependent reactions', 'chlorophyll'], 'Photosynthesis is the process in which plants, algae and some bacteria use light energy to make glucose from carbon dioxide and water: 6CO₂ + 6H₂O → C₆H₁₂O₆ + 6O₂ (light, chlorophyll).', [
    'Light-dependent reactions in the thylakoids split water, release O₂ and make ATP and NADPH.',
    'The Calvin cycle in the stroma uses ATP and NADPH to fix CO₂ into sugar.',
    'Rate is limited by light intensity, CO₂ concentration and temperature.',
    'Most of a plant’s dry mass comes from carbon dioxide in the air, not from the soil.'], ['chloroplast', 'cellular-respiration']),

  // Enzymes
  e('enzyme', 'Enzyme', 'enzymes', ['enzyme', 'enzymes', 'catalyst', 'substrate', 'lock and key', 'induced fit', 'activation energy'], 'An enzyme is a biological catalyst, usually a protein, that speeds up a specific reaction by lowering its activation energy, without being used up.', [
    'The substrate binds to the complementary active site (lock-and-key and induced-fit models).',
    'Each enzyme has an optimum temperature and pH; far from them the rate falls.',
    'Inhibitors reduce activity: competitive inhibitors block the active site; non-competitive inhibitors bind elsewhere and change its shape.'], ['denaturation', 'active-site']),
  e('active-site', 'Active site', 'enzymes', ['active site'], 'The active site is the region of an enzyme with a specific shape where the substrate binds and the reaction is catalysed.', [], ['enzyme', 'denaturation']),
  e('denaturation', 'Denaturation', 'enzymes', ['denaturation', 'denatured', 'denature'], 'Denaturation is a change in the shape of a protein, including an enzyme’s active site, caused by high temperature or extreme pH, so that it no longer works.', [
    'Denaturation breaks the bonds that hold the folded shape; it is usually permanent.',
    'Enzymes are molecules, not living things, so they are denatured, not killed.'], ['enzyme', 'active-site']),

  // Homeostasis and endocrine
  e('homeostasis', 'Homeostasis', 'homeostasis', ['homeostasis', 'internal environment'], 'Homeostasis is the maintenance of a stable internal environment (for example body temperature, blood glucose and water balance) despite changes outside.', [
    'Most homeostatic control uses negative feedback with a receptor, a control centre and an effector.'], ['negative-feedback', 'insulin']),
  e('negative-feedback', 'Negative feedback', 'homeostasis', ['negative feedback', 'positive feedback', 'feedback loop'], 'Negative feedback is a control mechanism in which a change from the set point triggers a response that reverses the change.', [
    'Example: when body temperature rises, sweating and vasodilation lower it; when it falls, shivering and vasoconstriction raise it.',
    'Positive feedback amplifies a change instead (for example oxytocin during childbirth) and is less common.'], ['homeostasis', 'insulin']),
  e('hormone', 'Hormone', 'endocrine', ['hormone', 'hormones', 'endocrine', 'endocrine system', 'gland', 'glands', 'pituitary', 'thyroxine'], 'A hormone is a chemical messenger secreted by an endocrine gland into the blood, which carries it to target cells with matching receptors.', [
    'Hormonal responses are slower and longer-lasting than nervous responses.',
    'The pituitary gland controls many other glands; the adrenal glands release adrenaline; the thyroid releases thyroxine.'], ['insulin', 'neuron']),
  e('insulin', 'Insulin and glucagon', 'endocrine', ['insulin', 'glucagon', 'blood glucose', 'blood sugar', 'pancreas', 'diabetes'], 'Insulin and glucagon are hormones from the pancreas that control blood glucose by negative feedback.', [
    'When blood glucose rises, insulin makes liver and muscle cells take up glucose and store it as glycogen.',
    'When blood glucose falls, glucagon makes the liver break glycogen down into glucose.',
    'In type 1 diabetes the pancreas makes too little insulin; in type 2 cells respond poorly to insulin.'], ['negative-feedback', 'hormone']),

  // Nervous system
  e('neuron', 'Neuron', 'nervous', ['neuron', 'neurons', 'neurone', 'nerve cell', 'axon', 'dendrite', 'myelin', 'sensory neuron', 'motor neuron', 'interneuron', 'action potential', 'nerve impulse'], 'A neuron is a nerve cell specialised to carry electrical impulses (action potentials).', [
    'Dendrites receive signals, the axon carries the impulse away from the cell body, and the myelin sheath speeds it up.',
    'Sensory neurons carry impulses from receptors to the central nervous system (CNS); motor neurons carry them to effectors; interneurons connect them in the CNS.'], ['synapse', 'reflex-arc']),
  e('nervous-system', 'Nervous system', 'nervous', ['nervous system', 'peripheral nervous system', 'pns'], 'The nervous system detects stimuli and coordinates fast responses by carrying electrical impulses along neurons.', [
    'The central nervous system (CNS) is the brain and spinal cord; the peripheral nervous system is the nerves that connect it to receptors and effectors.',
    'Pathway: stimulus → receptor → sensory neuron → CNS → motor neuron → effector (muscle or gland) → response.',
    'Compared with the endocrine (hormone) system, nervous responses are faster, shorter-lived and more localised.'], ['neuron', 'synapse', 'reflex-arc', 'brain']),
  e('synapse', 'Synapse', 'nervous', ['synapse', 'synapses'], 'A synapse is the junction between two neurons, where a chemical neurotransmitter carries the signal across a small gap.', [
    'An impulse causes release of neurotransmitter, which diffuses across the gap and binds to receptors on the next neuron.',
    'Synapses make transmission one-way.'], ['neuron']),
  e('reflex-arc', 'Reflex arc', 'nervous', ['reflex', 'reflexes', 'reflex arc', 'reflex action'], 'A reflex is a rapid, automatic response to a stimulus; the reflex arc is its nerve pathway: receptor → sensory neuron → interneuron (spinal cord) → motor neuron → effector.', [
    'Reflexes are fast because the impulse does not have to go through the conscious brain.'], ['neuron']),

  // Circulatory system
  e('heart', 'Heart', 'circulatory', ['heart', 'atrium', 'atria', 'ventricle', 'ventricles', 'valves', 'heart valves', 'double circulation'], 'The heart is a muscular pump with four chambers that moves blood through a double circulation: to the lungs and to the rest of the body.', [
    'The right side pumps deoxygenated blood to the lungs; the left side pumps oxygenated blood to the body.',
    'The left ventricle has the thickest wall because it pumps blood around the whole body.',
    'Valves prevent backflow of blood.'], ['artery', 'vein', 'capillary']),
  // Batch 4 (R9-B04): the system as a whole, not one of its organs.
  e('circulatory-system', 'Circulatory system', 'circulatory', ['circulatory system', 'circulation', 'cardiovascular system', 'blood circulation'], 'The circulatory system transports substances around the body: the heart pumps blood through a network of blood vessels (arteries, capillaries and veins).', [
    'Blood carries oxygen and glucose to cells and carries carbon dioxide and urea away from them.',
    'Arteries carry blood away from the heart, capillaries exchange substances with the tissues, and veins return blood to the heart.',
    'Mammals have a double circulation: one circuit to the lungs and one to the rest of the body.',
    'It also transports hormones, antibodies and heat around the body.'], ['heart', 'artery', 'vein', 'capillary', 'blood']),
  e('artery', 'Artery', 'circulatory', ['artery', 'arteries', 'aorta', 'pulmonary artery'], 'An artery carries blood away from the heart under high pressure; it has a thick, muscular, elastic wall and a narrow lumen.', [
    'Most arteries carry oxygenated blood, but the pulmonary artery carries deoxygenated blood to the lungs.'], ['vein', 'capillary', 'heart']),
  e('vein', 'Vein', 'circulatory', ['vein', 'veins', 'vena cava', 'pulmonary vein'], 'A vein carries blood towards the heart at low pressure; it has a thin wall, a wide lumen and valves to prevent backflow.', [
    'Most veins carry deoxygenated blood, but the pulmonary vein carries oxygenated blood from the lungs.',
    'Deoxygenated blood is dark red, not blue.'], ['artery', 'capillary', 'heart']),
  e('capillary', 'Capillary', 'circulatory', ['capillary', 'capillaries'], 'A capillary is a tiny blood vessel with a wall one cell thick, where substances are exchanged between the blood and the tissues.', [], ['artery', 'vein']),
  e('blood', 'Blood', 'circulatory', ['blood', 'red blood cell', 'red blood cells', 'haemoglobin', 'hemoglobin', 'plasma', 'platelets'], 'Blood is a tissue made of plasma, red blood cells, white blood cells and platelets.', [
    'Red blood cells carry oxygen bound to haemoglobin; they have no nucleus, leaving more room for haemoglobin.',
    'Plasma carries dissolved glucose, CO₂, hormones and urea; platelets help blood clot.'], ['heart', 'phagocyte']),

  // Respiratory system
  e('gas-exchange', 'Gas exchange in the lungs', 'respiratory', ['alveoli', 'alveolus', 'lungs', 'lung', 'gas exchange', 'breathing', 'ventilation', 'diaphragm', 'trachea', 'bronchi', 'respiratory system'], 'Gas exchange in the lungs is the diffusion of oxygen from the air in the alveoli into the blood and of carbon dioxide from the blood into the alveoli.', [
    'Alveoli have a huge surface area, walls one cell thick, a moist lining and a rich capillary supply, keeping diffusion fast.',
    'Breathing (ventilation) moves air in and out: the diaphragm contracts and flattens to increase chest volume and lower pressure, so air flows in.',
    'Breathing is not the same as cellular respiration.'], ['diffusion', 'cellular-respiration']),

  // Digestive system
  e('digestion', 'Digestion', 'digestive', ['digestion', 'digestive system', 'stomach', 'small intestine', 'large intestine', 'villi', 'villus', 'amylase', 'protease', 'lipase', 'bile', 'absorption'], 'Digestion is the breakdown of large insoluble food molecules into small soluble ones that can be absorbed into the blood.', [
    'Mechanical digestion (chewing, churning) increases surface area; chemical digestion uses enzymes.',
    'Amylase breaks starch into sugars, proteases break proteins into amino acids, and lipases break lipids into fatty acids and glycerol.',
    'Villi and microvilli in the small intestine give a large surface area for absorption; the large intestine absorbs water.'], ['enzyme']),

  // Immune system
  e('pathogen', 'Pathogen', 'immune', ['pathogen', 'pathogens', 'virus', 'viruses', 'germ', 'germs', 'infection'], 'A pathogen is a microorganism that causes disease, such as a bacterium, virus, fungus or protist.', [
    'Viruses are not cells; they reproduce only inside host cells.',
    'Antibiotics act on bacteria and do not work against viruses.'], ['antibody', 'phagocyte', 'vaccine']),
  e('phagocyte', 'White blood cells', 'immune', ['white blood cell', 'white blood cells', 'phagocyte', 'phagocytes', 'lymphocyte', 'lymphocytes', 'b cell', 't cell', 'b cells', 't cells', 'macrophage'], 'White blood cells defend the body: phagocytes engulf and digest pathogens, and lymphocytes (B and T cells) produce the specific immune response.', [
    'B cells produce antibodies; T cells help coordinate the response and kill infected cells.',
    'Memory cells remain after an infection and allow a faster response next time.'], ['antibody', 'immune-response']),
  e('antibody', 'Antibody', 'immune', ['antibody', 'antibodies'], 'An antibody is a Y-shaped protein made by B lymphocytes that binds specifically to one antigen, a molecule (often on a pathogen’s surface) recognised as foreign.', [
    'Antibodies clump pathogens together, neutralise toxins and mark pathogens for phagocytes.'], ['phagocyte', 'vaccine']),
  e('immune-response', 'Immune response', 'immune', ['immune response', 'immune system', 'immunity', 'innate immunity', 'adaptive immunity', 'specific immune response', 'inflammation'], 'The immune response is the body’s defence against pathogens: barriers and non-specific (innate) defences, then a specific (adaptive) response by lymphocytes.', [
    'Innate defences include skin, mucus, stomach acid, inflammation and phagocytes.',
    'The adaptive response targets a specific antigen and creates memory cells.'], ['antibody', 'phagocyte', 'vaccine']),
  e('vaccine', 'Vaccination', 'immune', ['vaccine', 'vaccines', 'vaccination', 'immunisation', 'immunization', 'herd immunity'], 'A vaccine contains harmless antigens (from a dead or weakened pathogen, or parts or instructions for them) that trigger an immune response and the production of memory cells.', [
    'If the real pathogen enters later, memory cells produce antibodies quickly, before illness develops.',
    'When many people are immune, spread is reduced (herd immunity).'], ['antibody', 'immune-response']),

  // Evolution
  e('evolution', 'Evolution', 'evolution', ['evolution', 'evolve', 'evolved', 'common ancestor', 'evidence for evolution', 'fossils', 'homologous structures'], 'Evolution is the change in the inherited characteristics of a population over many generations.', [
    'Evidence includes fossils, homologous structures, DNA and protein sequence comparisons, and observed changes such as antibiotic resistance.',
    'Populations evolve; individual organisms do not evolve during their lifetime.',
    'Humans and other apes share a common ancestor; humans did not evolve from modern chimpanzees.'], ['natural-selection', 'speciation']),
  e('natural-selection', 'Natural selection', 'evolution', ['natural selection', 'survival of the fittest', 'fitness', 'selection pressure', 'antibiotic resistance'], 'Natural selection is the process in which individuals with inherited variations better suited to their environment survive and reproduce more, so those alleles become more common in the population.', [
    'It needs variation (from mutation and sexual reproduction), inheritance, overproduction and competition, and a selection pressure.',
    '“Fittest” means best at surviving and reproducing in that environment, not strongest.',
    'Variations arise randomly; they are not produced because the organism needs them.'], ['evolution', 'adaptation', 'mutation']),
  e('adaptation', 'Adaptation', 'evolution', ['adaptation', 'adaptations', 'adapted'], 'An adaptation is an inherited feature that increases an organism’s chance of surviving and reproducing in its environment.', [
    'Adaptations can be structural, behavioural or physiological.',
    'Adaptations arise over generations by natural selection, not within one individual’s lifetime.'], ['natural-selection']),
  e('speciation', 'Speciation', 'evolution', ['speciation', 'species', 'reproductive isolation', 'geographic isolation'], 'Speciation is the formation of new species, usually when populations become reproductively isolated and evolve differently until they can no longer interbreed to produce fertile offspring.', [
    'A species is a group of organisms that can interbreed to produce fertile offspring.'], ['natural-selection', 'evolution']),

  // Ecology
  e('ecosystem', 'Ecosystem', 'ecology', ['ecosystem', 'ecosystems', 'community', 'habitat', 'biotic', 'abiotic', 'niche'], 'An ecosystem is a community of living organisms (biotic factors) interacting with each other and with their non-living environment (abiotic factors).', [
    'A population is all the individuals of one species in an area; a community is all the populations in an area.',
    'Abiotic factors include light, temperature, water and nutrients.'], ['food-chain', 'population']),
  e('food-chain', 'Food chains and webs', 'ecology', ['food chain', 'food chains', 'producer', 'producers', 'consumer', 'consumers', 'herbivore', 'carnivore'], 'A food chain shows how energy passes from producers to consumers by feeding; a food web shows many linked food chains.', [
    'Producers (plants, algae) make their own food by photosynthesis; consumers eat other organisms; decomposers break down dead matter and recycle nutrients.',
    'Only about 10% of the energy at one trophic level passes to the next; the rest is lost mainly as heat from respiration, so food chains are short.',
    'Arrows in a food chain point in the direction energy flows (from the organism eaten to the eater).'], ['ecosystem', 'carbon-cycle']),
  e('food-web', 'Food web', 'ecology', ['food web', 'food webs'], 'A food web is a set of linked food chains showing all the feeding relationships in an ecosystem.', [
    'Most organisms eat, or are eaten by, more than one species, so a web describes an ecosystem better than a single chain.',
    'A change in one population can affect many others through the web.'], ['food-chain', 'trophic-level']),
  e('trophic-level', 'Trophic level', 'ecology', ['trophic level', 'trophic levels', 'energy pyramid', 'pyramid of energy', 'pyramid of biomass'], 'A trophic level is the position an organism occupies in a food chain: producers are the first trophic level, primary consumers the second, and so on.', [
    'Only about 10% of the energy at one trophic level is passed to the next (the figure varies between ecosystems); most is lost as heat from respiration and in waste.',
    'Pyramids of energy (and usually of biomass) get narrower at each higher trophic level.'], ['food-chain', 'food-web']),
  e('nitrogen-cycle', 'Nitrogen cycle', 'ecology', ['nitrogen cycle', 'nitrogen fixation', 'nitrification', 'denitrification'], 'The nitrogen cycle is the movement of nitrogen between the atmosphere, soil and living things.', [
    'Nitrogen-fixing bacteria (free-living or in root nodules of legumes) convert nitrogen gas into ammonium compounds; lightning also fixes some nitrogen.',
    'Decomposers turn proteins in dead matter and waste into ammonium; nitrifying bacteria convert ammonium to nitrites and then nitrates, which plants absorb.',
    'Denitrifying bacteria in waterlogged (low-oxygen) soil convert nitrates back to nitrogen gas.'], ['carbon-cycle', 'food-chain']),
  e('carbon-cycle', 'Carbon cycle', 'ecology', ['carbon cycle'], 'The carbon cycle is the movement of carbon between the atmosphere, living things, oceans and rocks.', [
    'Photosynthesis removes CO₂ from the air; respiration, decomposition and combustion return it.',
    'Burning fossil fuels releases carbon that was stored for millions of years, raising atmospheric CO₂.',
    'Matter cycles in ecosystems, while energy flows through them and is lost as heat.'], ['photosynthesis', 'cellular-respiration', 'food-chain']),
  e('population', 'Population ecology', 'ecology', ['population', 'populations', 'carrying capacity', 'predator', 'prey', 'competition', 'biodiversity'], 'Population ecology studies how the size of a population changes through births, deaths and migration, and what limits it.', [
    'Carrying capacity is the largest population an environment can support with its resources.',
    'Predator and prey populations often rise and fall in linked cycles, with the predator peak after the prey peak.',
    'Biodiversity is the variety of species, genes and ecosystems; high biodiversity makes ecosystems more stable.'], ['ecosystem', 'food-chain']),

  // Anatomy and physiology (Batch 2 additions)
  e('kidney', 'Kidney', 'homeostasis', ['kidney', 'kidneys', 'nephron', 'nephrons', 'urine', 'excretion', 'urea', 'filtration', 'reabsorption'], 'The kidneys filter the blood, removing urea and excess water and salts as urine, and so control the water and salt balance of the body (osmoregulation).', [
    'Each kidney contains about a million nephrons: blood is filtered under pressure at the glomerulus into Bowman’s capsule.',
    'Useful substances such as all the glucose and most of the water are reabsorbed back into the blood along the nephron.',
    'ADH from the pituitary gland makes the collecting duct more permeable, so more water is reabsorbed when the body is short of water (negative feedback).'], ['homeostasis', 'negative-feedback', 'hormone']),
  e('liver', 'Liver', 'digestive', ['liver', 'deamination', 'glycogen store'], 'The liver is a large organ that processes absorbed food molecules, stores glycogen, makes bile, breaks down excess amino acids into urea, and detoxifies substances such as alcohol.', [
    'Insulin causes the liver to convert glucose into glycogen for storage; glucagon causes glycogen to be broken down into glucose.',
    'Deamination of excess amino acids produces urea, which the kidneys excrete.',
    'Bile made in the liver emulsifies fats, increasing their surface area for lipase.'], ['insulin', 'digestion', 'kidney']),
  e('leaf', 'Leaf structure', 'energy', ['leaf', 'leaves', 'stomata', 'stoma', 'guard cells', 'palisade', 'palisade mesophyll', 'spongy mesophyll', 'mesophyll'], 'The leaf is the main organ of photosynthesis: it is thin and flat to absorb light and let gases diffuse quickly.', [
    'Palisade mesophyll cells near the upper surface are packed with chloroplasts.',
    'Air spaces in the spongy mesophyll let CO₂ diffuse to the cells; stomata (opened and closed by guard cells) let gases in and out.',
    'A waxy cuticle reduces water loss; veins contain xylem (water) and phloem (sugars).'], ['photosynthesis', 'chloroplast', 'plant-transport']),
  e('plant-transport', 'Transport in plants', 'transport', ['xylem', 'phloem', 'transpiration', 'translocation', 'root hair', 'root hair cells'], 'Plants transport water and minerals upward in xylem and dissolved sugars in both directions in phloem.', [
    'Transpiration is the evaporation of water from leaves through stomata; it pulls water up the xylem.',
    'Xylem is made of dead, hollow cells strengthened with lignin; phloem is living tissue (sieve tubes and companion cells).',
    'Translocation is the movement of sugars (mainly sucrose) in the phloem from sources to sinks; root hair cells take up water by osmosis.'], ['osmosis', 'leaf']),
  e('brain', 'Brain', 'nervous', ['brain', 'cerebrum', 'cerebral cortex', 'cerebellum', 'medulla', 'brain stem', 'central nervous system', 'cns'], 'The brain, with the spinal cord, forms the central nervous system, which receives information from receptors, coordinates it, and sends impulses to effectors.', [
    'The cerebrum (cerebral cortex) controls conscious thought, memory, language and voluntary movement.',
    'The cerebellum coordinates balance and smooth movement.',
    'The medulla controls unconscious activities such as heart rate and breathing rate.'], ['neuron', 'reflex-arc']),
  e('thermoregulation', 'Thermoregulation', 'homeostasis', ['thermoregulation', 'body temperature', 'sweating', 'shivering', 'vasodilation', 'vasoconstriction'], 'Thermoregulation is the control of body temperature by negative feedback, coordinated by the hypothalamus.', [
    'When too hot: sweating (evaporation removes heat) and vasodilation (more blood flows near the skin surface, so more heat is lost).',
    'When too cold: shivering (respiration in muscles releases heat) and vasoconstriction (less blood flows near the skin surface).',
    'Blood vessels do not move up or down in the skin; they widen or narrow.'], ['homeostasis', 'negative-feedback']),
  // Batch 4 (G): narrower terms that previously borrowed a sentence from a broader entry, and
  // biological molecules, the water cycle and succession. General reference text written for
  // this project; not teacher-reviewed.
  e('gamete', 'Gamete', 'cell-division', ['gamete', 'gametes', 'sex cell', 'sex cells', 'egg cell', 'sperm cell'], 'A gamete is a haploid sex cell (an egg or a sperm in animals; an egg cell or pollen nucleus in plants) that fuses with another gamete at fertilisation.', [
    'Gametes are made by meiosis, so they have half the chromosome number of body cells (n instead of 2n).',
    'Fertilisation joins two gametes to form a diploid zygote, restoring the full chromosome number.',
    'Each gamete carries one allele of each gene.'], ['meiosis', 'allele', 'chromosome']),
  e('homologous-chromosomes', 'Homologous chromosomes', 'cell-division', ['homologous chromosomes', 'homologous chromosome', 'homologous pair', 'homologous pairs', 'homologues'], 'Homologous chromosomes are a matching pair of chromosomes, one inherited from each parent, that carry the same genes at the same positions (loci) but may carry different alleles.', [
    'Diploid cells contain homologous pairs; in humans there are 23 pairs.',
    'In meiosis I homologous chromosomes pair up and then separate into different cells.',
    'Homologous chromosomes are not identical copies; the two chromatids of one chromosome are.'], ['chromosome', 'meiosis', 'allele']),
  e('crossing-over', 'Crossing over', 'cell-division', ['crossing over', 'crossing-over', 'chiasma', 'chiasmata', 'recombination'], 'Crossing over is the exchange of sections of DNA between the chromatids of a homologous pair during prophase I of meiosis.', [
    'It produces new combinations of alleles on each chromosome (recombination).',
    'Together with independent assortment it makes every gamete genetically different.',
    'The points where chromatids cross are called chiasmata.'], ['meiosis', 'homologous-chromosomes', 'gamete']),
  e('trna', 'Transfer RNA (tRNA)', 'molecular-genetics', ['trna', 'transfer rna', 'anticodon', 'anticodons'], 'Transfer RNA (tRNA) is a small folded RNA molecule that carries a specific amino acid to the ribosome during translation.', [
    'Each tRNA has an anticodon of three bases that pairs with a complementary codon on the mRNA.',
    'The amino acid attached to a tRNA matches its anticodon, so the codon sequence decides the amino acid sequence.'], ['translation', 'codon', 'rna']),
  e('point-mutation', 'Point mutation', 'molecular-genetics', ['point mutation', 'point mutations', 'substitution mutation', 'base substitution', 'frameshift mutation', 'frameshift', 'insertion mutation', 'deletion mutation'], 'A point mutation is a change to a single base in DNA: a substitution, an insertion or a deletion.', [
    'A substitution swaps one base for another; it can change one amino acid, change none (because the code is degenerate), or create a stop codon.',
    'An insertion or deletion of one base causes a frameshift mutation: every codon after it is read differently, usually changing many amino acids.'], ['mutation', 'codon', 'protein-synthesis']),
  e('antigen', 'Antigen', 'immune', ['antigen', 'antigens'], 'An antigen is a molecule, usually a protein on the surface of a cell or pathogen, that the immune system recognises and that triggers the production of specific antibodies.', [
    'Each antibody has a binding site complementary in shape to one particular antigen.',
    'Your own cells carry “self” antigens that the immune system normally does not attack.',
    'Vaccines contain antigens (for example from a weakened or inactivated pathogen) so that memory cells are made without disease.'], ['antibody', 'pathogen', 'vaccine']),
  e('adrenaline', 'Adrenaline', 'endocrine', ['adrenaline', 'epinephrine', 'fight or flight', 'adrenal gland', 'adrenal glands'], 'Adrenaline is a hormone released by the adrenal glands in response to stress or danger that prepares the body for “fight or flight”.', [
    'It increases heart rate and breathing rate, so more oxygen and glucose reach the muscles.',
    'It causes the liver to break down glycogen into glucose.',
    'Its effects are fast and short-lived compared with most hormones.'], ['hormone', 'heart', 'liver']),
  e('adh', 'ADH (antidiuretic hormone)', 'endocrine', ['adh', 'antidiuretic hormone', 'anti-diuretic hormone', 'vasopressin'], 'ADH (antidiuretic hormone) is a hormone released by the pituitary gland that makes the kidney collecting ducts more permeable to water, so more water is reabsorbed into the blood.', [
    'When the blood is too concentrated, more ADH is released and a small volume of concentrated urine is produced.',
    'When the blood is too dilute, less ADH is released and more dilute urine is produced; this is negative feedback.'], ['kidney', 'hormone', 'negative-feedback']),
  e('neurotransmitter', 'Neurotransmitter', 'nervous', ['neurotransmitter', 'neurotransmitters', 'acetylcholine'], 'A neurotransmitter is a chemical released from the end of one neuron that diffuses across a synapse and binds to receptors on the next cell, passing the signal on.', [
    'It is released when an impulse arrives at the end of the neuron.',
    'It is then broken down or taken back up, so the signal stops.',
    'Synapses make nerve signals travel in one direction only, because only one side releases the neurotransmitter.'], ['synapse', 'neuron']),
  e('glycolysis', 'Glycolysis', 'energy', ['glycolysis'], 'Glycolysis is the first stage of respiration, in the cytoplasm, in which one glucose molecule is split into two molecules of pyruvate, giving a small net gain of ATP (2 per glucose).', [
    'It does not need oxygen, so it happens in both aerobic and anaerobic respiration.',
    'With oxygen, pyruvate enters the mitochondria for the Krebs cycle; without oxygen it is converted to lactate (animals) or ethanol and CO₂ (yeast).'], ['cellular-respiration', 'fermentation', 'atp']),
  e('krebs-cycle', 'Krebs cycle', 'energy', ['krebs cycle', 'citric acid cycle', 'tca cycle', 'link reaction'], 'The Krebs cycle is the stage of aerobic respiration in the mitochondrial matrix in which carbon from pyruvate is released as CO₂ and hydrogen is passed to carrier molecules.', [
    'Pyruvate is first converted (link reaction) into a two-carbon compound that enters the cycle.',
    'The hydrogen carriers take electrons to the electron transport chain, where most ATP is made.'], ['cellular-respiration', 'mitochondrion', 'electron-transport-chain']),
  e('electron-transport-chain', 'Electron transport chain', 'energy', ['electron transport chain', 'oxidative phosphorylation'], 'The electron transport chain is the final stage of aerobic respiration, on the inner mitochondrial membrane, where electrons from hydrogen carriers pass along proteins and most of the ATP is made.', [
    'Oxygen is the final electron acceptor and combines with hydrogen to form water.',
    'Without oxygen the chain stops, which is why aerobic respiration needs oxygen.'], ['cellular-respiration', 'mitochondrion', 'atp']),
  e('decomposer', 'Decomposer', 'ecology', ['decomposer', 'decomposers', 'decomposition', 'saprophyte', 'saprotroph', 'saprotrophs'], 'A decomposer is an organism, such as a bacterium or fungus, that breaks down dead organisms and waste and returns nutrients to the soil and CO₂ to the air.', [
    'Decomposers release enzymes onto dead material and absorb the products (saprotrophic nutrition).',
    'Without decomposers, nutrients such as nitrogen and carbon would stay locked in dead material.'], ['carbon-cycle', 'nitrogen-cycle', 'food-chain']),
  e('water-cycle', 'Water cycle', 'ecology', ['water cycle', 'hydrological cycle', 'evaporation and condensation'], 'The water cycle is the continuous movement of water between the oceans, the air, the land and living things by evaporation, condensation, precipitation and run-off.', [
    'Heat from the Sun evaporates water from seas and lakes; plants add water vapour by transpiration.',
    'Water vapour cools and condenses into clouds, then falls as precipitation (rain or snow).',
    'Water runs off the land or soaks into the soil and eventually returns to the sea.'], ['plant-transport', 'carbon-cycle']),
  e('succession', 'Ecological succession', 'ecology', ['ecological succession', 'succession', 'pioneer species', 'climax community', 'primary succession', 'secondary succession'], 'Ecological succession is the gradual change in the species that make up a community over time, from pioneer species to a stable climax community.', [
    'Primary succession starts on bare ground with no soil (for example new rock); pioneer species such as lichens begin forming soil.',
    'Secondary succession happens where soil remains after a disturbance such as a fire.',
    'Each stage changes the conditions (soil depth, shade), allowing new species to replace earlier ones.'], ['ecosystem', 'population']),
  e('carbohydrate', 'Carbohydrate', 'biomolecules', ['carbohydrate', 'carbohydrates', 'monosaccharide', 'disaccharide', 'polysaccharide', 'starch', 'glycogen'], 'A carbohydrate is a molecule made of carbon, hydrogen and oxygen, such as a sugar or a chain of sugars, used mainly as an energy source and for structure.', [
    'Monosaccharides (for example glucose) are single sugars; disaccharides are two joined together; polysaccharides are long chains.',
    'Starch (plants) and glycogen (animals) store glucose; cellulose forms plant cell walls.'], ['photosynthesis', 'cellular-respiration', 'protein']),
  e('protein', 'Protein', 'biomolecules', ['protein', 'proteins', 'amino acid', 'amino acids', 'polypeptide', 'peptide bond'], 'A protein is a large molecule made of one or more chains of amino acids folded into a specific three-dimensional shape that determines its function.', [
    'There are 20 common amino acids; their order is set by the base sequence of a gene.',
    'Proteins act as enzymes, antibodies, hormones (for example insulin), transport and structural molecules.',
    'Heat or extreme pH can change the shape of a protein (denaturation), which stops it working.'], ['protein-synthesis', 'enzyme', 'denaturation']),
  e('lipid', 'Lipid', 'biomolecules', ['lipid', 'lipids', 'triglyceride', 'triglycerides', 'fatty acid', 'fatty acids', 'phospholipid', 'phospholipids'], 'A lipid is a fat, oil or related molecule that does not dissolve in water; lipids store energy, insulate and form cell membranes.', [
    'A triglyceride is made of glycerol joined to three fatty acids.',
    'Phospholipids form the bilayer of cell membranes.',
    'Lipids release about twice as much energy per gram as carbohydrates.'], ['cell-membrane', 'digestion', 'carbohydrate']),
]);

/** Evidence and uncertainty notes shown with curated answers on these entries. */
export const EVIDENCE: ReadonlyMap<string, string> = new Map([
  ['evolution', 'Evidence: evolution is supported by several independent lines of evidence (fossils, comparative anatomy, DNA and protein similarities, observed changes such as antibiotic resistance). Details of particular lineages are still being researched.'],
  ['natural-selection', 'Evidence: natural selection has been observed directly (for example antibiotic resistance and changes in beak size). Whether a particular trait is an adaptation is a hypothesis that needs its own evidence.'],
  ['speciation', 'Uncertainty: the point at which two populations count as separate species is not always clear-cut; definitions based on interbreeding do not work for asexual organisms or fossils.'],
  ['cell', 'Uncertainty: viruses are not made of cells, and whether they are “living” is debated; cell theory applies to cellular organisms.'],
  ['mutation', 'Evidence: most mutations have no effect or a harmful effect; only a few are beneficial in a particular environment.'],
  ['population', 'Uncertainty: population models (such as carrying capacity) are simplifications; real populations are affected by many interacting factors.'],
  ['vaccine', 'Evidence: vaccine effectiveness and safety are measured in large clinical trials and monitoring. This tool does not give medical advice.'],
  ['carbon-cycle', 'Evidence: the rise in atmospheric CO₂ is measured directly (for example continuous measurements since the 1950s) and is linked to fossil-fuel combustion by isotope evidence.'],
]);

export const ENTRY_BY_ID: ReadonlyMap<string, Entry> = new Map(ENTRIES.map((x) => [x.id, x]));
