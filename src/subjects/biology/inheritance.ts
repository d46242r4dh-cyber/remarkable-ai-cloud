// Agent 3: deterministic inheritance calculations: autosomal crosses (complete, incomplete or
// co-dominance) with exact offspring probabilities and expected counts, X-linked crosses
// (X^H X^h × X^h Y), and Hardy–Weinberg allele and genotype frequencies. Every probability is
// an exact fraction; decimals from square roots are labelled approximate. A student's ratio
// or probability is checked against the exact result.
import type { Budget } from '../math/shared/limits.ts';
import type { ErrorFinding, ScientificResult, Step } from '../math/shared/result.ts';
import { baseResult, unsupportedResult } from '../math/shared/result.ts';
import { validateDiagram } from '../math/shared/graphs.ts';
import { findCross, punnett } from './genetics.ts';

type Mutable = ReturnType<typeof baseResult>;
const gcd = (a: number, b: number): number => (b === 0 ? Math.abs(a) : gcd(b, a % b));
interface Frac { readonly n: number; readonly d: number }
const frac = (n: number, d: number): Frac => { const g = gcd(n, d) || 1; return { n: n / g, d: d / g }; };
const fracText = (f: Frac) => (f.n === 0 ? '0' : f.n === f.d ? '1' : `${f.n}/${f.d}`);
const pct = (f: Frac) => `${Number(((100 * f.n) / f.d).toPrecision(4))}%`;
const ratioText = (counts: readonly number[]) => { const g = counts.reduce((a, b) => gcd(a, b), 0) || 1; return counts.map((c) => c / g).join(' : '); };

const ASSUMPTIONS_CROSS = 'Assumes Mendelian inheritance: each gamete receives one allele of each gene, all gametes are equally likely, fertilisation is random, and genes are unlinked. Ratios are probabilities for each offspring, not exact counts.';
const NOT_REVIEWED = 'Calculated deterministically from the genotypes given. The genetics model (dominance, linkage) is the standard textbook model; real inheritance can differ.';

// ---------- student answers ----------
function studentAnswer(text: string): string | null {
  const m = /(?:\bmy answer(?: is)?\s*[:=]?|\bi got|\banswer\s*[:=])\s*([^\n]+)/i.exec(text);
  return m === null ? null : m[1]!.trim().slice(0, 80);
}
function readRatio(s: string): number[] | null {
  const m = /(\d+(?:\s*:\s*\d+){1,8})/.exec(s);
  return m === null ? null : m[1]!.split(':').map((x) => Number(x.trim()));
}
function readProbability(s: string): number | null {
  let m = /(\d+)\s*\/\s*(\d+)/.exec(s); if (m !== null && Number(m[2]) > 0) return Number(m[1]) / Number(m[2]);
  m = /(\d+(?:\.\d+)?)\s*%/.exec(s); if (m !== null) return Number(m[1]) / 100;
  m = /\b(0?\.\d+|1(?:\.0+)?|0)\b/.exec(s); if (m !== null) return Number(m[1]);
  return null;
}
const sameRatio = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((x, i) => x * b[0]! === b[i]! * a[0]!);

// ---------- autosomal crosses ----------
type Dominance = 'complete' | 'incomplete' | 'codominance';

function phenotypeOf(geno: string, dom: Dominance): string {
  const parts = geno.length === 2 ? [geno] : [geno.slice(0, 2), geno.slice(2)];
  return parts.map((p) => {
    const L = p[0]!.toUpperCase(); const caps = [...p].filter((c) => c !== c.toLowerCase()).length;
    if (dom === 'complete') return caps > 0 ? `dominant ${L}` : `recessive ${L.toLowerCase()}`;
    if (caps === 1) return dom === 'incomplete' ? `intermediate (${L}${L.toLowerCase()})` : `both ${L} and ${L.toLowerCase()} traits (${L}${L.toLowerCase()})`;
    return caps === 2 ? `homozygous ${L}${L} phenotype` : `homozygous ${L.toLowerCase()}${L.toLowerCase()} phenotype`;
  }).join(', ');
}

function autosomal(text: string, p1: string, p2: string): ScientificResult {
  const lower = text.toLowerCase();
  const dom: Dominance = /incomplete dominance|incompletely dominant|blend/.test(lower) ? 'incomplete' : /co-?dominan/.test(lower) ? 'codominance' : 'complete';
  if (dom !== 'complete' && p1.length !== 2) return unsupportedResult('biology', 'unsupported', 'Incomplete dominance and codominance are supported for one gene (monohybrid crosses) only.', 'genetics');
  const c = punnett(p1, p2);
  const geno = c.genotypes; const total = c.total;
  const phenMap = new Map<string, number>();
  for (const g of geno) phenMap.set(phenotypeOf(g.genotype, dom), (phenMap.get(phenotypeOf(g.genotype, dom)) ?? 0) + g.count);
  const phen = [...phenMap].map(([phenotype, count]) => ({ phenotype, count }));
  if (dom === 'complete') phen.sort((a, b) => b.count - a.count || a.phenotype.localeCompare(b.phenotype));
  const r: Mutable = baseResult('biology', 'punnett-cross', 'deterministic-engine');
  r.interpretation = `Genetic cross: ${p1} × ${p2}${dom === 'complete' ? '' : ` (${dom === 'incomplete' ? 'incomplete dominance' : 'codominance'})`}`;
  const steps: Step[] = [...c.steps.slice(0, 4)];
  steps.push({ text: `Work out the phenotypes (${dom === 'complete' ? 'complete dominance: one dominant allele is enough' : dom === 'incomplete' ? 'incomplete dominance: the heterozygote has an intermediate phenotype' : 'codominance: the heterozygote shows both traits'}).`, math: phen.map((x) => `${x.count} ${x.phenotype}`).join(' : '), checked: true });
  const labelled = (xs: readonly { count: number; name: string }[]) => { const g = xs.reduce((a, x) => gcd(a, x.count), 0) || 1; return xs.map((x) => `${x.count / g} ${x.name}`).join(' : '); };
  let answer = `Genotype ratio ${labelled(geno.map((x) => ({ count: x.count, name: x.genotype })))}; phenotype ratio ${labelled(phen.map((x) => ({ count: x.count, name: x.phenotype })))}`;
  // A specific offspring probability.
  const probQ = /\b(probability|chance|likelihood|fraction|proportion|percentage|what percent|how many|expected number)\b/.test(lower);
  let target: { label: string; f: Frac } | null = null;
  if (probQ) {
    const after = lower.slice(Math.max(0, lower.search(/probability|chance|likelihood|fraction|proportion|percentage|percent|how many|expected number/)));
    const tok = /\b([a-z]{2}|[a-z]{4})\b/gi;
    const crossRe = new RegExp(`${p1}\\s*(?:x|×|\\*|crossed with)\\s*${p2}`, 'g');
    const named = [...text.slice(text.length - after.length).replace(crossRe, ' ').matchAll(tok)].map((m) => m[1]!).find((t) => geno.some((g) => g.genotype === sortGeno(t)) || (t.length === p1.length && isGenotype(t, p1)));
    if (named !== undefined) { const k = sortGeno(named); const n = geno.find((g) => g.genotype === k)?.count ?? 0; target = { label: `genotype ${k}`, f: frac(n, total) }; }
    else if (/heterozygous|hybrid|carrier/.test(after) && p1.length === 2) target = { label: 'heterozygous', f: frac(geno.filter((g) => g.genotype[0] !== g.genotype[1]).reduce((s, g) => s + g.count, 0), total) };
    else if (/homozygous recessive/.test(after) && p1.length === 2) target = { label: 'homozygous recessive', f: frac(geno.filter((g) => g.genotype === g.genotype.toLowerCase()).reduce((s, g) => s + g.count, 0), total) };
    else if (/homozygous dominant/.test(after) && p1.length === 2) target = { label: 'homozygous dominant', f: frac(geno.filter((g) => g.genotype === g.genotype.toUpperCase()).reduce((s, g) => s + g.count, 0), total) };
    else if (/recessive (phenotype|trait|characteristic|for both)|show(s)? the recessive|both recessive/.test(after) && dom === 'complete') target = { label: 'recessive phenotype' + (p1.length === 4 ? ' for both genes' : ''), f: frac(geno.filter((g) => g.genotype === g.genotype.toLowerCase()).reduce((s, g) => s + g.count, 0), total) };
    else if (/dominant (phenotype|trait|characteristic|for both)|show(s)? the dominant|both dominant/.test(after) && dom === 'complete') target = { label: 'dominant phenotype' + (p1.length === 4 ? ' for both genes' : ''), f: frac(geno.filter((g) => (g.genotype.length === 2 ? [g.genotype] : [g.genotype.slice(0, 2), g.genotype.slice(2)]).every((p) => p !== p.toLowerCase())).reduce((s, g) => s + g.count, 0), total) };
    if (target === null) return unsupportedResult('biology', 'ambiguous', `The cross ${p1} × ${p2} was found, but not which offspring the probability is about. Name a genotype (for example "aa") or a phenotype ("shows the recessive trait").`, 'genetics', r.interpretation);
    steps.push({ text: `Count the boxes with ${target.label} and divide by the ${total} boxes.`, math: `P(${target.label}) = ${fracText(target.f)} = ${pct(target.f)}`, checked: true });
    answer = `P(${target.label}) = ${fracText(target.f)} (${pct(target.f)})`;
    const nM = /(?:out of|of|from)\s+(\d{1,6})\s+(?:offspring|seeds|plants|puppies|kittens|children|individuals|mice|flies)|(\d{1,6})\s+(?:offspring|seeds|plants|puppies|kittens|children|individuals|mice|flies)\s+(?:are|were) (?:produced|born)/.exec(lower);
    if (nM !== null) {
      const N = Number(nM[1] ?? nM[2]);
      const expected = (N * target.f.n) / target.f.d;
      steps.push({ text: 'Expected number = probability × number of offspring (an expectation, not a guarantee: real counts vary by chance).', math: `${fracText(target.f)} × ${N} = ${Number(expected.toPrecision(6))}`, checked: true });
      answer += `; expected about ${Number(expected.toPrecision(6))} of ${N}`;
    }
  }
  r.answer = { text: answer };
  r.steps = steps;
  const countOk = geno.reduce((s, x) => s + x.count, 0) === total && phen.reduce((s, x) => s + x.count, 0) === total;
  r.verification = { method: 'Count check', passed: countOk, detail: `all ${total} combinations of gametes are counted exactly once, for genotypes and for phenotypes ${countOk ? '✓' : '✗'}` };
  r.notices = [ASSUMPTIONS_CROSS, NOT_REVIEWED];
  r.hints = ['Split each parent’s genotype into the gametes it can make (one allele of each gene per gamete).', 'Put one parent’s gametes along the top and the other’s down the side, then fill in each box.', 'Count each genotype, then decide which phenotype each shows.'];
  r.concepts = [
    { name: 'Genotype and phenotype', text: 'The genotype is the pair of alleles (for example Bb); the phenotype is the observable characteristic it produces.' },
    { name: dom === 'complete' ? 'Complete dominance' : dom === 'incomplete' ? 'Incomplete dominance' : 'Codominance', text: dom === 'complete' ? 'One dominant allele is enough to show the dominant phenotype; the recessive phenotype needs two recessive alleles.' : dom === 'incomplete' ? 'Neither allele is fully dominant: the heterozygote has an intermediate phenotype (for example pink flowers from red × white).' : 'Both alleles are fully expressed in the heterozygote (for example AB blood group).' },
  ];
  r.examTips = ['Show the parental genotypes, the gametes, the Punnett square and the ratio — each usually earns a mark.', 'Give probabilities as fractions, decimals or percentages, and say which offspring they refer to.'];
  r.diagrams = [validateDiagram({ kind: 'punnett-square', title: `Punnett square: ${p1} × ${p2}`, top: c.gametes[1], side: c.gametes[0], cells: c.grid }),
    validateDiagram({ kind: 'table', title: 'Offspring', columns: ['genotype', 'fraction', 'phenotype'], rows: geno.map((g) => [g.genotype, fracText(frac(g.count, total)), phenotypeOf(g.genotype, dom)]) })];
  // Student answer.
  const sa = studentAnswer(text);
  if (sa !== null) {
    const findings: ErrorFinding[] = [];
    const ratio = readRatio(sa);
    const base = { step: 0, stepText: sa } as const;
    if (target !== null) {
      const p = ratio === null ? readProbability(sa) : null;
      const want = target.f.n / target.f.d;
      if (p === null) findings.push({ ...base, kind: 'final-answer', confidence: 'certain', issue: 'The answer could not be read as a probability.', why: 'A probability is a fraction, a decimal between 0 and 1, or a percentage.', correction: answer, hint: 'Write the probability as a fraction of the boxes in the Punnett square.' });
      else if (Math.abs(p - want) > 1e-6) {
        const others = geno.map((g) => g.count / total);
        const dominantShare = phen.find((x) => x.phenotype.startsWith('dominant'))?.count;
        if (target.label === 'recessive phenotype' && dominantShare !== undefined && Math.abs(p - dominantShare / total) < 1e-6) findings.push({ ...base, kind: 'misconception', confidence: 'likely', issue: 'This is the probability of the dominant phenotype, not the recessive one.', why: 'The recessive phenotype needs two recessive alleles; any dominant allele gives the dominant phenotype.', correction: answer, hint: 'Which boxes contain no dominant allele?' });
        else if (others.some((o) => Math.abs(o - p) < 1e-6)) findings.push({ ...base, kind: 'final-answer', confidence: 'likely', issue: `${sa} is the probability of a different genotype in this cross.`, why: `The question asks about ${target.label}.`, correction: answer, hint: `Which boxes contain ${target.label}?` });
        else findings.push({ ...base, kind: 'final-answer', confidence: 'certain', issue: `${sa} does not match the probability from the Punnett square.`, why: `${target.label} appears in ${target.f.n * (total / target.f.d)} of the ${total} equally likely boxes.`, correction: answer, hint: 'Count the boxes again and divide by the total number of boxes.' });
      }
    } else if (ratio !== null) {
      const askedGeno = /genotyp/.test(lower) && !/phenotyp/.test(lower);
      const genoR = geno.map((x) => x.count); const phenR = phen.map((x) => x.count);
      const ok = askedGeno ? sameRatio(ratio, genoR) : sameRatio(ratio, phenR) || sameRatio(ratio, genoR) && !/phenotyp/.test(lower);
      if (!ok) {
        if (!askedGeno && sameRatio(ratio, genoR)) findings.push({ ...base, kind: 'misconception', confidence: 'likely', issue: 'This is the genotype ratio, but the question asks for the phenotype ratio.', why: dom === 'complete' ? 'With complete dominance, homozygous dominant and heterozygous offspring look the same, so their numbers combine.' : 'Phenotypes group genotypes that look alike.', correction: answer, hint: 'Which genotypes produce the same phenotype?' });
        else if (askedGeno && sameRatio(ratio, phenR)) findings.push({ ...base, kind: 'misconception', confidence: 'likely', issue: 'This is the phenotype ratio, but the question asks for the genotype ratio.', why: 'Different genotypes (for example BB and Bb) can have the same phenotype; the genotype ratio counts them separately.', correction: answer, hint: 'List each genotype separately before grouping.' });
        else findings.push({ ...base, kind: 'final-answer', confidence: 'certain', issue: `The ratio ${ratio.join(':')} does not match the Punnett square.`, why: `The square gives genotypes ${ratioText(genoR)} and phenotypes ${ratioText(phenR)}.`, correction: answer, hint: 'Check the gametes of each parent, then count the boxes again.' });
      }
    }
    r.status = 'checked';
    r.work = { status: findings.length > 0 ? 'incorrect' : 'correct', findings, checkedSteps: [{ line: sa, ok: findings.length === 0 }] };
    if (findings.length > 0) r.hints = [...findings.map((f) => f.hint), ...r.hints];
  }
  return Object.freeze(r);
}
function sortGeno(t: string): string {
  const pairs = t.length === 2 ? [t] : [t.slice(0, 2), t.slice(2)];
  return pairs.map((p) => [...p].sort((x, y) => (x.toLowerCase() === y.toLowerCase() ? (x < y ? -1 : 1) : x.toLowerCase() < y.toLowerCase() ? -1 : 1)).join('')).join('');
}
function isGenotype(t: string, like: string): boolean {
  const L = (s: string) => (s.length === 2 ? [s] : [s.slice(0, 2), s.slice(2)]).map((p) => p[0]!.toLowerCase()).join('');
  return (t.length === 2 ? [t] : [t.slice(0, 2), t.slice(2)]).every((p) => p[0]!.toLowerCase() === p[1]!.toLowerCase()) && L(t) === L(like);
}

// ---------- X-linked crosses ----------
const XG = String.raw`X\s*\^?\s*\{?\s*([A-Za-z])\s*\}?`;
const FEMALE = new RegExp(`${XG}\\s*${XG}`);
const MALE = new RegExp(`${XG}\\s*Y\\b`);
const XCROSS = new RegExp(`(${XG}\\s*(?:${XG}|Y\\b))\\s*(?:x|×|\\*|crossed with)\\s*(${XG}\\s*(?:${XG}|Y\\b))`);

function xLinked(text: string): ScientificResult | null {
  const m = XCROSS.exec(text);
  if (m === null) return null;
  const sides = [m[1]!, m[4]!];
  const f = sides.map((s) => FEMALE.exec(s)).find((x) => x !== null && !/Y/.test(x[0]));
  const ma = sides.map((s) => MALE.exec(s)).find((x) => x !== null);
  if (f === undefined || f === null || ma === undefined || ma === null) return unsupportedResult('biology', 'ambiguous', 'An X-linked cross needs one female (two X chromosomes, for example X^H X^h) and one male (X^H Y).', 'genetics');
  const a1 = f[1]!; const a2 = f[2]!; const am = ma[1]!;
  if (a1.toLowerCase() !== a2.toLowerCase() || a1.toLowerCase() !== am.toLowerCase()) return unsupportedResult('biology', 'ambiguous', 'All X-linked alleles in the cross should be the same gene (the same letter in upper or lower case).', 'genetics');
  const L = a1.toUpperCase(); const l = a1.toLowerCase();
  const xs = (a: string) => `X^${a}`;
  const femaleG = [a1, a2].sort((x, y) => (x === L ? -1 : y === L ? 1 : 0));
  const kids: { sex: 'female' | 'male'; geno: string; status: string }[] = [];
  for (const egg of [a1, a2]) {
    const pair = [egg, am].sort((x, y) => (x === L ? -1 : y === L ? 1 : 0));
    kids.push({ sex: 'female', geno: `${xs(pair[0]!)} ${xs(pair[1]!)}`, status: pair.every((p) => p === l) ? 'affected (shows the recessive trait)' : pair.some((p) => p === l) ? 'unaffected carrier' : 'unaffected, not a carrier' });
    kids.push({ sex: 'male', geno: `${xs(egg)} Y`, status: egg === l ? 'affected (shows the recessive trait)' : 'unaffected' });
  }
  const r: Mutable = baseResult('biology', 'x-linked-cross', 'deterministic-engine');
  const mother = `${xs(femaleG[0]!)} ${xs(femaleG[1]!)}`; const father = `${xs(am)} Y`;
  r.interpretation = `X-linked cross: mother ${mother} × father ${father} (the recessive allele ${l} is on the X chromosome)`;
  const steps: Step[] = [
    { text: 'Write the parents’ genotypes; a male has one X chromosome, so a single recessive allele shows in males.', math: `mother ${mother} × father ${father}` },
    { text: 'Gametes: the mother gives one of her X chromosomes; the father gives his X (to daughters) or his Y (to sons).', math: `eggs: ${xs(a1)}, ${xs(a2)}; sperm: ${xs(am)}, Y` },
    { text: 'Combine in a Punnett square (4 equally likely boxes).', math: kids.map((k) => `${k.geno} (${k.sex}, ${k.status})`).join('; '), checked: true },
  ];
  const lower = text.toLowerCase();
  const count = (pred: (k: typeof kids[number]) => boolean, among: (k: typeof kids[number]) => boolean = () => true) => frac(kids.filter((k) => among(k) && pred(k)).length, kids.filter(among).length);
  const affected = (k: typeof kids[number]) => k.status.startsWith('affected');
  const carrier = (k: typeof kids[number]) => k.status === 'unaffected carrier';
  const sons = (k: typeof kids[number]) => k.sex === 'male'; const daughters = (k: typeof kids[number]) => k.sex === 'female';
  let answer = `Daughters: ${[...new Set(kids.filter(daughters).map((k) => k.status))].map((s) => `${fracText(count((k) => k.status === s, daughters))} ${s}`).join(', ')}. Sons: ${[...new Set(kids.filter(sons).map((k) => k.status))].map((s) => `${fracText(count((k) => k.status === s, sons))} ${s}`).join(', ')}.`;
  if (/\b(probability|chance|likelihood|fraction|proportion|percentage|percent)\b/.test(lower)) {
    const trait = /carrier/.test(lower) ? { name: 'a carrier', pred: carrier } : /(un ?affected|normal|healthy|not (be )?affected)/.test(lower) ? { name: 'unaffected', pred: (k: typeof kids[number]) => !affected(k) } : { name: 'affected', pred: affected };
    const conditional = /\b(son|boy|daughter|girl)s?\b\s*(will be|is|would be|being|has|have|of the (sons|daughters))|\b(sons|daughters)\b.*\b(probability|chance|proportion|fraction)|(probability|chance|proportion|fraction)[^.?]*\b(of|that) (a |their |the )?(son|boy|daughter|girl)\b(?! (who|that) is)/.test(lower);
    const maleWord = /\b(son|boy|male)s?\b/.test(lower); const femaleWord = /\b(daughter|girl|female)s?\b/.test(lower);
    let f: Frac; let label: string;
    if (maleWord && !femaleWord) { f = conditional ? count(trait.pred, sons) : count((k) => sons(k) && trait.pred(k)); label = conditional ? `a son is ${trait.name}` : `a child is a son who is ${trait.name}`; }
    else if (femaleWord && !maleWord) { f = conditional ? count(trait.pred, daughters) : count((k) => daughters(k) && trait.pred(k)); label = conditional ? `a daughter is ${trait.name}` : `a child is a daughter who is ${trait.name}`; }
    else { f = count(trait.pred); label = `a child is ${trait.name}`; }
    steps.push({ text: conditional ? 'Only the boxes of the stated sex count (the sex is already known).' : 'Count the matching boxes out of all 4.', math: `P(${label}) = ${fracText(f)} = ${pct(f)}`, checked: true });
    answer = `P(${label}) = ${fracText(f)} (${pct(f)})`;
    const sa = studentAnswer(text);
    if (sa !== null) {
      const p = readProbability(sa); const want = f.n / f.d;
      const findings: ErrorFinding[] = [];
      const other = conditional ? count((k) => (maleWord ? sons(k) : daughters(k)) && trait.pred(k)) : count(trait.pred, maleWord ? sons : daughters);
      if (p === null) findings.push({ kind: 'final-answer', step: 0, stepText: sa, confidence: 'certain', issue: 'The answer could not be read as a probability.', why: 'A probability is a fraction, a decimal between 0 and 1, or a percentage.', correction: answer, hint: 'Count the matching boxes in the Punnett square.' });
      else if (Math.abs(p - want) > 1e-6) {
        if ((maleWord || femaleWord) && Math.abs(p - other.n / other.d) < 1e-6) findings.push({ kind: 'misconception', step: 0, stepText: sa, confidence: 'likely', issue: conditional ? 'All four children were counted, but the sex is already known.' : 'Only one sex was counted, but the question asks about any child.', why: conditional ? '“A son is affected” means: out of the sons only.' : '“A child who is an affected son” counts out of all children.', correction: answer, hint: 'Out of which group of boxes is the probability taken?' });
        else findings.push({ kind: 'final-answer', step: 0, stepText: sa, confidence: 'certain', issue: `${sa} does not match the Punnett square.`, why: `The matching boxes give ${fracText(f)}.`, correction: answer, hint: 'Write the gametes with their X and Y chromosomes, then count again.' });
      }
      r.status = 'checked';
      r.work = { status: findings.length > 0 ? 'incorrect' : 'correct', findings, checkedSteps: [{ line: sa, ok: findings.length === 0 }] };
    }
  }
  r.answer = { text: answer };
  r.steps = steps;
  // Label audit: both stated facts are computed, not asserted.
  const males = kids.filter((k) => sons(k)).length;
  const sizeOk = kids.length === 4 && males === 2 && kids.filter((k) => daughters(k)).length === 2;
  r.verification = { method: 'Count check', passed: sizeOk, detail: `each of the 2 × 2 gamete combinations is counted once (${kids.length} boxes), and ${males} of them are sons ${sizeOk ? '✓' : '✗'}` };
  r.notices = ['Assumes the gene is on the X chromosome with no copy on the Y, the trait is recessive, and sons and daughters are equally likely.', NOT_REVIEWED];
  r.hints = ['Write each X chromosome with its allele as a superscript, and the Y chromosome on its own.', 'Sons get their X from their mother; daughters get one X from each parent.', 'Is the probability out of all children, or only out of the sons (or daughters)?'];
  r.concepts = [{ name: 'Sex-linked (X-linked) inheritance', text: 'Genes on the X chromosome: males have one X, so one recessive allele shows; females need two. Carrier females pass the allele to half their sons on average.' }];
  r.examTips = ['Always show the sex chromosomes in X-linked genotypes (X^H X^h, X^h Y).', 'Read whether the probability is “of a son” (sons only) or “of an affected son” (all children).'];
  r.diagrams = [validateDiagram({ kind: 'punnett-square', title: `X-linked cross: ${mother} × ${father}`, top: [xs(am), 'Y'], side: [xs(a1), xs(a2)], cells: [a1, a2].map((egg) => [`${xs(egg)} ${xs(am)}`, `${xs(egg)} Y`]) })];
  return Object.freeze(r);
}

// ---------- Hardy–Weinberg ----------
function hardyWeinberg(text: string): ScientificResult | null {
  const lower = text.toLowerCase();
  if (!/hardy|weinberg|allele frequenc|frequency of (the )?(recessive|dominant) allele|carrier frequenc|p\s*\^?\s*2\s*\+\s*2\s*p\s*q/.test(lower)) return null;
  const val = (re: RegExp): number | null => { const m = re.exec(lower); if (m === null) return null; const g = m.slice(1).find((x) => x !== undefined); if (g === undefined) return null; const v = Number(g); return new RegExp(`${g.replace('.', '\\.')}\\s*%`).test(m[0]) ? v / 100 : v; };
  const NUM = String.raw`(\d*\.?\d+)\s*%?`;
  const q2 = val(new RegExp(String.raw`(?:q\s*(?:\^\s*2|²)\s*=\s*${NUM}|${NUM}\s*(?:of (?:the )?(?:population|individuals|people|plants|animals))?[^.]{0,40}?(?:homozygous recessive|show(?:s)? the recessive|have the recessive|are affected|has the (?:condition|disease|recessive))|frequency of (?:the )?(?:recessive phenotype|homozygous recessive(?: genotype)?|affected individuals)\s*(?:is|=|of)\s*${NUM})`));
  const q2b = /(?:1|one) in (\d{1,9})\b[^.]{0,40}(affected|homozygous recessive|recessive phenotype|has the|have the|born with)/.exec(lower);
  const p = val(new RegExp(String.raw`(?:\bp\s*=\s*${NUM}|frequency of (?:the )?dominant allele\s*(?:is|=|of)\s*${NUM})`));
  const q = val(new RegExp(String.raw`(?:\bq\s*=\s*${NUM}|frequency of (?:the )?recessive allele\s*(?:is|=|of)\s*${NUM})`));
  const p2 = val(new RegExp(String.raw`p\s*(?:\^\s*2|²)\s*=\s*${NUM}`));
  const given: { name: string; v: number }[] = [];
  const q2v = q2 ?? (q2b !== null ? 1 / Number(q2b[1]) : null);
  if (q2v !== null) given.push({ name: 'q²', v: q2v });
  if (p !== null) given.push({ name: 'p', v: p });
  if (q !== null) given.push({ name: 'q', v: q });
  if (p2 !== null) given.push({ name: 'p²', v: p2 });
  const amb = (why: string) => unsupportedResult('biology', 'ambiguous', why, 'hardy-weinberg');
  if (given.length === 0) return amb('No allele or genotype frequency was found. Give one, for example "q² = 0.09", "9% show the recessive phenotype" or "p = 0.7".');
  if (given.some((g) => !(g.v >= 0 && g.v <= 1))) return amb('Frequencies must be between 0 and 1 (0% to 100%).');
  let qv: number; let exact = true;
  const first = given[0]!;
  if (first.name === 'q') qv = first.v; else if (first.name === 'p') qv = 1 - first.v;
  else if (first.name === 'q²') { qv = Math.sqrt(first.v); exact = Math.abs(qv * 1e4 - Math.round(qv * 1e4)) < 1e-6; }
  else { const pv = Math.sqrt(first.v); qv = 1 - pv; exact = Math.abs(pv * 1e4 - Math.round(pv * 1e4)) < 1e-6; }
  const pv = 1 - qv;
  // Consistency of extra data.
  for (const g of given.slice(1)) {
    const expect = g.name === 'q' ? qv : g.name === 'p' ? pv : g.name === 'q²' ? qv * qv : pv * pv;
    if (Math.abs(expect - g.v) > 0.005) return Object.freeze({ ...amb(`The frequencies given do not agree: from ${first.name} = ${first.v} the value of ${g.name} should be ${Number(expect.toPrecision(4))}, but ${g.v} was given (p + q must equal 1).`), work: { status: 'incorrect' as const, checkedSteps: [], findings: [{ kind: 'inconsistent-data' as const, step: 0, stepText: `${first.name} = ${first.v}, ${g.name} = ${g.v}`, confidence: 'certain' as const, issue: `${g.name} = ${g.v} does not agree with ${first.name} = ${first.v}.`, why: 'Allele frequencies of a gene with two alleles add to 1, and genotype frequencies are p², 2pq and q².', correction: `${g.name} = ${Number(expect.toPrecision(4))}`, hint: 'Check p + q = 1 with the values given.' }] } });
  }
  const show = (x: number) => (exact ? String(Number(x.toPrecision(10))) : `≈ ${Number(x.toPrecision(4))}`);
  const r: Mutable = baseResult('biology', 'hardy-weinberg', 'deterministic-engine');
  r.interpretation = `Hardy–Weinberg: given ${given.map((g) => `${g.name} = ${Number(g.v.toPrecision(6))}`).join(', ')}`;
  const steps: Step[] = [
    { text: 'Let p = frequency of the dominant allele and q = frequency of the recessive allele; p + q = 1 and p² + 2pq + q² = 1.' },
    first.name === 'q²' ? { text: 'Only homozygous recessive individuals show the recessive phenotype, so their frequency is q². Take the square root.', math: `q = √${Number(first.v.toPrecision(6))} ${exact ? '=' : ''} ${show(qv)}`, checked: true }
      : first.name === 'p²' ? { text: 'Take the square root of p².', math: `p = √${Number(first.v.toPrecision(6))} ${exact ? '=' : ''} ${show(pv)}`, checked: true }
        : { text: `Use p + q = 1.`, math: `p = ${show(pv)}, q = ${show(qv)}`, checked: true },
    { text: 'Genotype frequencies.', math: `p² (homozygous dominant) = ${show(pv * pv)}; 2pq (heterozygous, carriers) = ${show(2 * pv * qv)}; q² (homozygous recessive) = ${show(qv * qv)}`, checked: true },
  ];
  let answer = `p = ${show(pv)}, q = ${show(qv)}; p² = ${show(pv * pv)}, 2pq = ${show(2 * pv * qv)}, q² = ${show(qv * qv)}`;
  const nM = /(?:population|sample|group|town|herd) of (\d{1,9})/.exec(lower) ?? /(\d{1,9}) (?:people|individuals|plants|animals|students)(?! (?:are|is|has|have) )/.exec(lower.replace(/(?:1|one) in \d+[^.]*/, ''));
  if (nM !== null && /carrier|heterozygous|how many/.test(lower)) {
    const N = Number(nM[1]);
    const what = /carrier|heterozygous/.test(lower) ? { name: 'heterozygous (carriers)', f: 2 * pv * qv } : /homozygous dominant/.test(lower) ? { name: 'homozygous dominant', f: pv * pv } : { name: 'homozygous recessive', f: qv * qv };
    steps.push({ text: 'Expected number = frequency × population size (an estimate: a real population varies).', math: `${what.name}: ${Number(what.f.toPrecision(6))} × ${N} ≈ ${Math.round(what.f * N)}`, checked: true });
    answer += `; expected ${what.name}: about ${Math.round(what.f * N)} of ${N}`;
  } else if (/carrier|heterozygous/.test(lower)) answer = `carrier (heterozygous) frequency 2pq = ${show(2 * pv * qv)} (${Number((200 * pv * qv).toPrecision(3))}%); ${answer}`;
  const tidy = (t: string) => t.replace(/=\s*≈/g, '≈').replace(/\s{2,}/g, ' ');
  answer = tidy(answer);
  r.answer = { text: answer, ...(exact ? {} : { approximate: 'square roots are rounded to 4 significant figures' }) };
  r.steps = steps.map((st) => (st.math === undefined ? st : { ...st, math: tidy(st.math) }));
  const sum = pv * pv + 2 * pv * qv + qv * qv;
  r.verification = { method: 'Sum check', passed: Math.abs(pv + qv - 1) < 1e-12 && Math.abs(sum - 1) < 1e-12, detail: `p + q = ${Number((pv + qv).toPrecision(12))}; p² + 2pq + q² = ${Number(sum.toPrecision(12))} ✓` };
  r.notices = ['Hardy–Weinberg assumes a large population with random mating and no mutation, migration or natural selection affecting this gene. Real populations only approximate this, so results are estimates.', NOT_REVIEWED];
  r.hints = ['Start from the homozygous recessive frequency: that is q², the only genotype you can identify from the phenotype.', 'Remember that p and q are the frequencies of the only two alleles, so together they make up all of the alleles.', 'Carriers are heterozygous: 2pq.'];
  r.concepts = [{ name: 'Hardy–Weinberg equilibrium', text: 'Allele frequencies stay constant from generation to generation when no evolutionary forces act; genotype frequencies are then p², 2pq and q².' }];
  r.examTips = ['A common mistake is to take the frequency of the recessive phenotype as q instead of q².', 'Show p + q = 1 and p² + 2pq + q² = 1 in your working.'];
  r.diagrams = [validateDiagram({ kind: 'table', title: 'Hardy–Weinberg frequencies', columns: ['genotype', 'expression', 'frequency'], rows: [['homozygous dominant', 'p²', show(pv * pv)], ['heterozygous', '2pq', show(2 * pv * qv)], ['homozygous recessive', 'q²', show(qv * qv)]] })];
  const sa = studentAnswer(text);
  if (sa !== null) {
    const v = readProbability(sa); const findings: ErrorFinding[] = [];
    const wantCarrier = /carrier|heterozygous/.test(lower); const want = wantCarrier ? 2 * pv * qv : qv;
    const tolOf = (x: number) => Math.max(0.0005, 0.025 * Math.abs(x));
    if (v !== null && Math.abs(v - want) > tolOf(want)) {
      if (first.name === 'q²' && wantCarrier && Math.abs(v - 2 * (1 - first.v) * first.v) < tolOf(v)) findings.push({ kind: 'misconception', step: 0, stepText: sa, confidence: 'likely', issue: 'The recessive phenotype frequency was used as q instead of q².', why: 'Only homozygous recessive individuals show the recessive phenotype, so their frequency is q²; q is its square root.', correction: answer, hint: 'Which genotype frequency is the percentage that shows the recessive trait?' });
      else if (wantCarrier && Math.abs(v - qv) < tolOf(v)) findings.push({ kind: 'missing-step', step: 0, stepText: sa, confidence: 'likely', issue: 'This is q, the frequency of the recessive allele, not the carrier frequency.', why: 'Carriers are heterozygous; their frequency is 2pq.', correction: answer, hint: 'After finding q, find p = 1 − q and then 2pq.' });
      else if (first.name === 'q²' && !wantCarrier && Math.abs(v - first.v) < tolOf(v)) findings.push({ kind: 'misconception', step: 0, stepText: sa, confidence: 'likely', issue: 'q² was given as q.', why: 'The proportion showing the recessive phenotype is q²; take the square root to get q.', correction: answer, hint: 'What is the relationship between the recessive phenotype frequency and q?' });
      else findings.push({ kind: 'final-answer', step: 0, stepText: sa, confidence: 'certain', issue: `${sa} does not match the calculated ${wantCarrier ? 'carrier frequency' : 'q'}.`, why: 'Working from the given frequency with p + q = 1 gives a different value.', correction: answer, hint: 'Find q first, then p = 1 − q, then 2pq.' });
    }
    r.status = 'checked';
    r.work = { status: v === null ? 'unverifiable' : findings.length > 0 ? 'incorrect' : 'correct', findings, checkedSteps: [{ line: sa, ok: v === null ? null : findings.length === 0 }] };
  }
  return Object.freeze(r);
}

/** Inheritance calculations; null when the text is not one of these. */
export function analyzeInheritance(text: string, budget: Budget): ScientificResult | null {
  budget.spend(text.length / 50 + 1);
  const hw = hardyWeinberg(text);
  if (hw !== null) return hw;
  const x = xLinked(text);
  if (x !== null) return x;
  const cross = findCross(text);
  if (cross !== null) return autosomal(text, cross[0], cross[1]);
  if (/\b(x-linked|sex-linked|colou?r[- ]blind\w*|ha?emophilia)\b/.test(text.toLowerCase()) && /\b(probability|chance|cross|offspring|children|ratio|sons?|daughters?)\b/.test(text.toLowerCase())) {
    return unsupportedResult('biology', 'ambiguous', 'For an X-linked cross, write both parents’ genotypes with their sex chromosomes, for example "X^H X^h × X^H Y" (H = normal allele, h = recessive allele). The genotypes are not guessed from a description.', 'genetics');
  }
  return null;
}
