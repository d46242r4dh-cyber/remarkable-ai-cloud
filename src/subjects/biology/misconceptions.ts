// Agent 3: curated detection of common biology misconceptions in a student's written
// statements. Each pattern is narrow on purpose: a statement is flagged only when it clearly
// matches a known misconception and is not negated; otherwise nothing is claimed.
import type { ErrorFinding } from '../math/shared/result.ts';

export interface Misconception {
  readonly id: string;
  /** All of these must match the (lower-case) statement. */
  readonly match: readonly RegExp[];
  /** If any of these match, the statement is not flagged (it already states the correct idea). */
  readonly unless?: readonly RegExp[];
  readonly issue: string;
  readonly why: string;
  readonly correction: string;
  readonly hint: string;
}

const m = (id: string, match: RegExp[], issue: string, why: string, correction: string, hint: string, unless: RegExp[] = []): Misconception =>
  Object.freeze({ id, match: Object.freeze(match), unless: Object.freeze(unless), issue, why, correction, hint });

export const MISCONCEPTIONS: readonly Misconception[] = Object.freeze([
  m('plants-dont-respire', [/plants?/, /(do not|don't|dont|never|cannot|can't) (carry out |do |perform )?(cellular )?respir|only (photosynthesi[sz]e|do photosynthesis)|instead of respir|photosynthesis instead of respiration/],
    'It says plants do not carry out respiration.', 'All living cells, including plant cells, carry out cellular respiration all the time to make ATP; plants photosynthesise as well, in the light.',
    'Plants carry out both photosynthesis (in the light) and cellular respiration (all the time).', 'Which organelle found in plant cells is the site of aerobic respiration?'),
  m('respiration-is-breathing', [/respiration (is|means) (just )?(breathing|inhaling|taking in air|breathing in)/],
    'It treats respiration as breathing.', 'Breathing (ventilation) moves air in and out of the lungs; cellular respiration is a chemical reaction in every cell that releases energy from glucose.',
    'Cellular respiration is the release of energy from glucose in cells; breathing is the movement of air that supplies oxygen for it.', 'Where in the body does cellular respiration take place?'),
  m('mitochondria-make-energy', [/mitochondri\w*/, /(make|makes|create|creates|produce|produces) energy/],
    'It says mitochondria make (create) energy.', 'Energy cannot be created; mitochondria release chemical energy stored in glucose and transfer it to ATP.',
    'Mitochondria release energy from glucose during aerobic respiration and store it in ATP.', 'What molecule do mitochondria produce, and where does its energy come from?', [/atp/]),
  m('plant-mass-from-soil', [/plants?/, /(mass|food|weight|grow\w*|biomass)/, /(from|out of) (the )?soil/],
    'It says a plant’s mass or food comes from the soil.', 'Most of a plant’s dry mass is built from carbon dioxide taken from the air during photosynthesis; the soil supplies water and small amounts of minerals.',
    'Plants make their food (glucose) by photosynthesis from carbon dioxide and water; most of their mass comes from CO₂ in the air.', 'Look at the photosynthesis equation: where does the carbon in glucose come from?', [/mineral/]),
  m('mitosis-gametes', [/mitosis/, /(gametes?|sperm|egg cells?|sex cells?)/, /(produce|make|form|create)/],
    'It says mitosis produces gametes.', 'Mitosis produces genetically identical diploid body cells; gametes are haploid and are produced by meiosis (in animals).',
    'Gametes are produced by meiosis; mitosis is used for growth, repair and asexual reproduction.', 'Compare the chromosome number of a gamete with that of a body cell.', [/not|n't/]),
  m('meiosis-identical', [/meiosis/, /identical/],
    'It says meiosis produces identical cells.', 'Crossing over and independent assortment make the four cells produced by meiosis genetically different.',
    'Meiosis produces four genetically different haploid cells.', 'What happens to homologous chromosomes in prophase I?', [/not identical|non-identical|different/]),
  m('mitosis-four', [/mitosis/, /(four|4) (daughter )?cells/],
    'It says mitosis produces four cells.', 'Mitosis is one division and produces two daughter cells; meiosis produces four.',
    'Mitosis produces two genetically identical daughter cells.', 'How many times does the cell divide in mitosis?'),
  m('individuals-evolve', [/(an? |the |each )?(individual|animal|giraffe|organism|it)s? (evolve|evolves|evolved|adapt|adapts|adapted|changed)/, /(during|in) (its|their|a single|one) (life|lifetime)|because (it|they) (need|needed|wanted|want|tried)|in order to survive/],
    'It says individual organisms evolve or adapt during their lifetime because they need to.', 'Variation arises randomly by mutation; natural selection changes how common inherited traits are in a population over generations. Individuals do not change their genes because they need to.',
    'Individuals with inherited variations that suit the environment survive and reproduce more, so those alleles become more common in the population over many generations.', 'Who evolves — an individual or a population? Over what time scale?'),
  m('need-causes-variation', [/(mutation|variation|trait)s? (happen|appear|arise|occur)s?/, /because (they|it|the organism) (need|needs|needed|want)|in order to (survive|adapt)/],
    'It says mutations or variations appear because they are needed.', 'Mutations are random changes in DNA; they are not caused by the organism’s needs. Selection only acts on variation that already exists.',
    'Variation arises randomly; natural selection then favours the variations that improve survival and reproduction.', 'Does the environment cause a mutation, or select among existing ones?'),
  m('humans-from-chimps', [/humans? (evolved|came|descended|evolve) from (chimpanzees|chimps|monkeys|apes|gorillas)/],
    'It says humans evolved from chimpanzees or monkeys.', 'Humans and modern chimpanzees share a common ancestor that lived millions of years ago; neither evolved from the other.',
    'Humans and other apes share a common ancestor.', 'What does a branching evolutionary tree show at the points where branches meet?'),
  m('fittest-strongest', [/(fittest|survival of the fittest)/, /(strong|strongest|biggest|fastest|largest)/],
    'It equates “fittest” with the strongest or biggest.', 'In evolution, fitness means success at surviving and reproducing in a particular environment, which may have nothing to do with strength.',
    '“Fittest” means best suited to survive and reproduce in that environment.', 'Could a small, well-camouflaged animal be “fitter” than a large one?'),
  m('antibiotics-viruses', [/antibiotics?/, /(kill|treat|cure|work against|works against|fight|destroy)\w* (the )?(virus|viruses|viral|flu|cold|covid)/],
    'It says antibiotics work against viruses.', 'Antibiotics target structures and processes of bacterial cells; viruses are not cells and reproduce inside host cells, so antibiotics have no effect on them.',
    'Antibiotics treat bacterial infections only; viral infections are prevented by vaccines and sometimes treated with antiviral drugs.', 'What structures do bacteria have that viruses lack?', [/(do not|don't|cannot|can't|never|no effect|not) /]),
  m('enzymes-killed', [/enzymes?/, /(killed|die|dies|died|dead)/],
    'It says enzymes are killed or die.', 'Enzymes are protein molecules, not living organisms; high temperature or extreme pH changes their shape (denaturation).',
    'At high temperature the enzyme is denatured: its active site changes shape so the substrate no longer fits.', 'What happens to the shape of the active site at high temperature?'),
  m('enzymes-used-up', [/enzymes?/, /(used up|get used|are consumed|is consumed|run out)/],
    'It says enzymes are used up in reactions.', 'Enzymes are catalysts: they are unchanged at the end of the reaction and can be used again.',
    'Enzymes speed up reactions without being used up.', 'What is the definition of a catalyst?', [/not used up|aren't used up|are not consumed/]),
  m('dominant-common', [/dominant/, /(more common|most common|more frequent|more likely to be passed|occur more often|majority)/],
    'It says dominant alleles are the more common ones.', 'Dominance describes how an allele is expressed in a heterozygote, not how frequent it is; some dominant alleles are rare.',
    'A dominant allele is expressed when one copy is present; its frequency depends on selection and chance, not on dominance.', 'Is there a link between being expressed in a heterozygote and being common?', [/not (necessarily )?(more )?common/]),
  m('blue-blood', [/blood/, /blue/],
    'It says deoxygenated blood is blue.', 'Blood is always red; deoxygenated blood is darker red. Veins look blue because of how light passes through skin.',
    'Deoxygenated blood is dark red.', 'What colour is blood taken from a vein in a blood test?', [/(is not|isn't|not) blue/]),
  m('arteries-always-oxygenated', [/(all|every|always)/, /arter\w*/, /oxygenated/],
    'It says all arteries carry oxygenated blood.', 'Arteries are defined by carrying blood away from the heart; the pulmonary artery carries deoxygenated blood to the lungs.',
    'Arteries carry blood away from the heart; most carry oxygenated blood, but the pulmonary artery carries deoxygenated blood.', 'Which vessel takes blood from the right ventricle to the lungs?', [/except|deoxygenated/]),
  m('exhale-only-co2', [/(breathe|breathing) out|exhale\w*|exhaled air/, /only (carbon dioxide|co2)|(no|zero) oxygen/],
    'It says exhaled air is only carbon dioxide (or has no oxygen).', 'Exhaled air still contains about 16% oxygen and only about 4% carbon dioxide; most of it is nitrogen.',
    'Exhaled air has less oxygen (about 16%) and more carbon dioxide (about 4%) than inhaled air.', 'Compare the composition of inhaled and exhaled air.'),
  m('diffusion-needs-energy', [/(diffusion|osmosis)/, /(needs?|requires?|uses?) (energy|atp)/],
    'It says diffusion or osmosis needs energy from ATP.', 'Diffusion and osmosis are passive: particles move down a gradient using their own kinetic energy, with no ATP.',
    'Diffusion and osmosis are passive; active transport is the process that uses ATP.', 'Which transport process moves substances against a concentration gradient?', [/(not|n't|no) (need|require|use)/]),
  m('osmosis-solute', [/osmosis/, /(salt|solute|sugar|particles?|ions?) (move|moves|moving|diffuse)/],
    'It says solutes move in osmosis.', 'In osmosis only water moves across the membrane; solutes stay on their side.',
    'Osmosis is the net movement of water across a selectively permeable membrane from a dilute to a concentrated solution.', 'Which molecules can pass through the membrane in an osmosis experiment?', [/water/]),
  m('cell-wall-controls', [/cell wall/, /(controls?|decides?|regulates?) (what|which)/],
    'It says the cell wall controls what enters the cell.', 'The cell wall is fully permeable; the cell membrane is selectively permeable and controls what enters and leaves.',
    'The cell membrane controls what enters and leaves; the cell wall gives support.', 'Which structure is selectively permeable?'),
  m('animal-cell-wall', [/animal cells?/, /(have|has|contain|contains) (a )?cell walls?/],
    'It says animal cells have a cell wall.', 'Animal cells have only a cell membrane; cell walls are found in plants, fungi and most bacteria.',
    'Animal cells have no cell wall.', 'Compare the outer layers of a plant cell and an animal cell.', [/(do not|don't|no|not|lack)/]),
  m('bacteria-nucleus', [/(bacteria|bacterium|bacterial cells?|prokaryot\w*)/, /(have|has|contain|contains) (a )?nucle(us|i)/],
    'It says bacteria (prokaryotes) have a nucleus.', 'Prokaryotic cells have no nucleus; their DNA lies free in the cytoplasm.',
    'Bacteria are prokaryotes with no nucleus; their DNA is a circular chromosome in the cytoplasm.', 'What does “prokaryotic” mean?', [/(do not|don't|no|not|lack|without)/]),
  m('genes-alleles-same', [/(genes? and alleles? are the same|alleles? (is|are) (just )?(another word for|the same as) genes?|genes? (is|are) the same as alleles?)/],
    'It says genes and alleles are the same thing.', 'A gene is a section of DNA coding for a characteristic; alleles are different versions of that gene.',
    'A gene codes for a characteristic; alleles are different forms of the same gene.', 'How many alleles of one gene does a diploid cell have?'),
  m('energy-recycled', [/energy/, /(recycled|cycles|is cycled|returns to (the )?(producers|plants|soil))/],
    'It says energy is recycled in ecosystems.', 'Matter (such as carbon and nitrogen) is recycled, but energy flows through ecosystems and is eventually lost as heat.',
    'Energy flows one way through a food chain and is lost as heat; nutrients are recycled.', 'At each trophic level, where does most of the energy go?', [/not recycled|isn't recycled/]),
  m('food-chain-arrows', [/arrows?/, /(food chain|food web)/, /(what eats|points? to (the )?(food|prey|what is eaten)|shows? who eats)/],
    'It says arrows in a food chain point to what is eaten.', 'By convention the arrows show the direction of energy flow, from the organism eaten to the organism that eats it.',
    'Arrows point from the food to the feeder (direction of energy flow).', 'Which way does energy move when a rabbit eats grass?', [/energy/]),
]);

/** Wrong scientific terms: the idea may be right, but the word used is not. */
export const TERMINOLOGY: readonly Misconception[] = Object.freeze([
  m('osmosis-solutes', [/osmosis/, /(of|moves?|moving|transports?) (the )?(glucose|salt|ions?|oxygen|sugars?|solutes?|carbon dioxide|minerals?|sodium)/],
    'It uses “osmosis” for the movement of a substance other than water.', 'Osmosis is the diffusion of water only, across a partially permeable membrane; solutes move by diffusion or active transport.',
    'Use “diffusion” (or active transport) for solutes; keep “osmosis” for water.', 'Which molecule moves in osmosis?', [/water (moves|diffuses|enters|leaves)/]),
  m('sister-chromosomes', [/sister chromosomes?/],
    'It says “sister chromosomes”.', 'The two identical copies joined at the centromere are sister chromatids; homologous chromosomes are a matching pair from the two parents.',
    'Use “sister chromatids” for the two copies of a replicated chromosome.', 'What is the name of each half of a replicated chromosome?'),
  m('wrong-monomer', [/(dna (is made|consists|is built) (up )?of amino acids|proteins? (are|is) (made|built) (up )?of nucleotides|starch (is made|consists) of amino acids)/],
    'It names the wrong building block (monomer).', 'DNA is a polymer of nucleotides; proteins are polymers of amino acids; starch is a polymer of glucose.',
    'DNA → nucleotides; protein → amino acids; starch → glucose.', 'What are the monomers of nucleic acids and of proteins?'),
  m('substrate-active-site', [/(active site of (the )?substrate|substrate'?s active site)/],
    'It gives the active site to the substrate.', 'The active site is part of the enzyme; the substrate binds to it.',
    'Write “the substrate binds to the enzyme’s active site”.', 'Which molecule has the active site?'),
  m('transcription-translation-swap', [/(transcription (makes|produces|forms|creates|builds) (a |the )?(proteins?|polypeptides?|amino acids?)|translation (makes|produces|forms|creates|copies) (the )?(m?rna|dna))/],
    'It swaps transcription and translation.', 'Transcription copies DNA into mRNA in the nucleus; translation uses mRNA at a ribosome to build a polypeptide.',
    'Transcription: DNA → mRNA. Translation: mRNA → protein.', 'Which process happens at the ribosome?'),
  m('wall-controls-entry', [/cell wall (controls|regulates|decides) what (enters|goes in|comes in|leaves)/],
    'It says the cell wall controls what enters the cell.', 'The cell wall is fully permeable and gives support; the selectively permeable cell membrane controls entry and exit.',
    'Use “cell membrane” for controlling what enters and leaves; the cell wall supports the cell.', 'Which structure is selectively permeable?'),
  m('organelle-swap', [/(photosynthesis (happens|takes place|occurs) in (the )?mitochondri|(aerobic |cellular )?respiration (happens|takes place|occurs) (only )?in (the )?chloroplast)/],
    'It names the wrong organelle for the process.', 'Photosynthesis takes place in chloroplasts; aerobic respiration takes place in mitochondria (plants have both).',
    'Photosynthesis → chloroplast; aerobic respiration → mitochondrion.', 'Which organelle contains chlorophyll?'),
]);

const NEGATION = /\b(it is (a )?misconception|it is wrong that|it is false that|is a myth|myth that|people wrongly think|some people think|not true that)\b/;

/** Detect misconceptions, then wrong terminology, in student statements. At most one finding per statement. */
export function detectMisconceptions(statements: readonly string[]): ErrorFinding[] {
  const out: ErrorFinding[] = [];
  statements.slice(0, 24).forEach((raw, i) => {
    const t = raw.toLowerCase().replace(/[’']/g, "'");
    if (NEGATION.test(t)) return;
    const misc = MISCONCEPTIONS.find((x) => x.match.every((r) => r.test(t)) && !(x.unless ?? []).some((r) => r.test(t)));
    const term = misc === undefined ? TERMINOLOGY.find((x) => x.match.every((r) => r.test(t)) && !(x.unless ?? []).some((r) => r.test(t))) : undefined;
    const hit = misc ?? term;
    if (hit === undefined) return;
    out.push({ kind: misc !== undefined ? 'misconception' : 'terminology', step: i + 1, stepText: raw.trim().slice(0, 300), issue: hit.issue, why: hit.why, correction: hit.correction, hint: hit.hint, confidence: 'likely' });
  });
  return out;
}
