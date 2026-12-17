// Agent 3: the biology engine. Answers only from the curated reference (definitions,
// processes, comparisons, structures, cause–effect) or by deterministic calculation
// (Punnett crosses); detects listed misconceptions; reports everything else as unsupported.
import type { Budget } from '../math/shared/limits.ts';
import { validateDiagram } from '../math/shared/graphs.ts';
import { baseResult, unsupportedResult } from '../math/shared/result.ts';
import type { Concept, ScientificResult } from '../math/shared/result.ts';
import { ENTRIES, ENTRY_BY_ID, EVIDENCE, TOPIC_NAMES } from './knowledge.ts';
import type { Entry } from './knowledge.ts';
import { CAUSE_EFFECT, COMPARISONS, PROCESSES, RELATIONSHIPS, STRUCTURES, processDiagram } from './processes.ts';
import { detectMisconceptions } from './misconceptions.ts';
import { analyzeInheritance } from './inheritance.ts';

type Mutable = ReturnType<typeof baseResult>;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordRe = (alias: string) => new RegExp(`(^|[^a-z0-9])${escape(alias)}(?=$|[^a-z0-9])`);
/** A curated term or table cell inside a sentence: first letter in lower case, except acronyms
 * (DNA, ATP, "B cells", "A, T, G, C") and proper names (Punnett, Golgi, Krebs). */
const KEEP_CASE = /^(?:[A-Z]{2,}|[B-Z](?![a-z])|A(?=,)|(?:Punnett|Golgi|Krebs)\b)/;
const lowerTerm = (s: string) => (KEEP_CASE.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));
/** An alias as the student wrote it ("mRNA", not "mrna"), when the lower-cased text lines up. */
function asWritten(text: string, lower: string, alias: string): string {
  const m = wordRe(alias).exec(lower);
  return m === null || text.length !== lower.length ? alias : text.slice(m.index + m[1]!.length, m.index + m[1]!.length + alias.length);
}

/** Entries mentioned in the text, longest alias first, without overlaps. */
export function findEntries(text: string, budget?: Budget): Entry[] {
  const t = text.toLowerCase();
  const hits: { entry: Entry; index: number; len: number }[] = [];
  for (const entry of ENTRIES) {
    budget?.spend(entry.aliases.length + 1);
    for (const alias of [entry.term.toLowerCase(), ...entry.aliases]) {
      const m = wordRe(alias).exec(t);
      if (m !== null) hits.push({ entry, index: m.index + m[1]!.length, len: alias.length });
    }
  }
  hits.sort((a, b) => b.len - a.len || a.index - b.index);
  const taken: [number, number][] = []; const out: Entry[] = [];
  for (const h of hits) {
    if (taken.some(([s, e]) => h.index < e && h.index + h.len > s)) continue;
    taken.push([h.index, h.index + h.len]);
    if (!out.includes(h.entry)) out.push(h.entry);
  }
  return out.sort((a, b) => t.search(wordRe(a.term.toLowerCase())) - t.search(wordRe(b.term.toLowerCase())));
}


const COMPOUND_HEADS = /^(?:sequencing|fingerprinting|profiling|interference|methylation|microarrays?|barcoding|testing|editing|technology|therapy|splicing|primers?|probes?|origami|libraries|library|hybridi[sz]ation|amplification)$/;
const NOT_ENZYMES = new Set(['base', 'bases', 'case', 'phase', 'phases', 'increase', 'decrease', 'release', 'disease', 'diseases', 'phrase', 'chase', 'please', 'ease', 'purchase', 'database', 'erase']);

/**
 * A compound term such as "DNA polymerase" or "DNA sequencing" whose first word is a curated
 * entry but which is not itself covered (R9-B01). Answering it with the first word's definition
 * would answer a different question, so it is refused instead.
 */
export function uncoveredCompound(text: string): string | null {
  const t = text.toLowerCase();
  const aliases = ENTRIES.flatMap((e) => [e.term.toLowerCase(), ...e.aliases]);
  for (const alias of aliases) {
    const re = new RegExp(`(^|[^a-z0-9])${escape(alias)}\\s+([a-z]+)`, 'g');
    for (const m of t.matchAll(re)) {
      const next = m[2]!;
      const compound = `${alias} ${next}`;
      if (aliases.some((a) => a === compound || a.startsWith(`${compound} `) || a === next)) continue;
      if ((/ase$/.test(next) && !NOT_ENZYMES.has(next)) || COMPOUND_HEADS.test(next)) return compound;
    }
  }
  return null;
}

/**
 * Whether the alias asked is the entry's own term (a spelling variant, plural or shortening of
 * it), not a narrower term filed under it ("point mutation" under Mutation, "mRNA" under RNA)
 * or a different word with a shared prefix ("antigen"/"antibody") (A3-B4-04).
 */
function isOwnTerm(entry: Entry, asked: string): boolean {
  const head = entry.term.toLowerCase();
  let shared = 0; while (shared < Math.min(asked.length, head.length) && asked[shared] === head[shared]) shared++;
  return head.includes(asked) || (asked.startsWith(head) && /^(s|es)$/.test(asked.slice(head.length))) || (shared >= 6 && shared >= Math.min(asked.length, head.length) - 3);
}
/** The entry's curated sentence about a narrower term filed under it, if it has one. */
const pointAbout = (entry: Entry, asked: string) => entry.points.find((p) => wordRe(asked).test(p.toLowerCase()) || wordRe(`${asked}s`).test(p.toLowerCase()));

/** One side of a comparison: a curated entry and the curated text that describes the term asked. */
interface Side { readonly entry: Entry; readonly name: string; readonly text: string }
/**
 * A compared term written exactly as one curated term (its own term, an alias or a plural), or as
 * a narrower term that has its own curated sentence ("mRNA"). Anything else (a phrase, a term in
 * two entries, an uncovered term) gives null, and the comparison is not answered.
 */
function sideFor(written: string): Side | null {
  const w = written.toLowerCase().replace(/\s+/g, ' ').trim();
  const names = (e: Entry) => [e.term.toLowerCase(), ...e.aliases];
  const owners = ENTRIES.filter((e) => names(e).some((a) => a === w || `${a}s` === w || `${a}es` === w));
  if (owners.length !== 1) return null;
  const entry = owners[0]!;
  const asked = names(entry).find((a) => a === w || `${a}s` === w || `${a}es` === w)!;
  if (isOwnTerm(entry, asked)) return { entry, name: entry.term, text: entry.definition };
  const point = pointAbout(entry, asked);
  return point === undefined ? null : { entry, name: written.trim(), text: `${point} (from the curated entry on ${entry.term})` };
}
const ART = String.raw`(?:(?:a|an|the)\s+)?`;
const NP = String.raw`([a-z][a-z\- ]{0,40}?)`;
const END = String.raw`(?=\s*(?:[?.!,;:]|$))`;
/** "The difference between X and Y", "Compare X and Y", "Is X the same as Y?" and similar forms. */
const PAIR_FORMS: readonly RegExp[] = [
  String.raw`\b(?:differences?|distinction)\s+(?:and\s+similarities\s+)?between\s+${ART}${NP}\s+and\s+${ART}${NP}${END}`,
  String.raw`\b(?:compare(?:\s+and\s+contrast)?|contrast|differentiate\s+between|distinguish\s+between)\s+${ART}${NP}\s+(?:and|with|to|from)\s+${ART}${NP}${END}`,
  String.raw`\bhow\s+(?:does|do|is|are)\s+${ART}${NP}\s+(?:differ|different)\s+from\s+${ART}${NP}${END}`,
  String.raw`\bhow\s+(?:does|do)\s+${ART}${NP}\s+and\s+${ART}${NP}\s+differ${END}`,
  String.raw`\b(?:is|are)\s+${ART}${NP}\s+the\s+same\s+(?:thing\s+)?as\s+${ART}${NP}${END}`,
  String.raw`\b(?:is|are)\s+${ART}${NP}\s+and\s+${ART}${NP}\s+the\s+same(?:\s+thing)?${END}`,
  String.raw`(?:^|\n)\s*${ART}${NP}\s+(?:vs\.?|versus)\s+${ART}${NP}${END}`,
].map((s) => new RegExp(s, 'i'));
/** The two different curated terms a comparison question names, or null (R9-B05). */
function comparedPair(text: string): [Side, Side] | null {
  for (const form of PAIR_FORMS) {
    const m = form.exec(text);
    if (m === null) continue;
    const a = sideFor(m[1]!); const b = sideFor(m[2]!);
    if (a !== null && b !== null && a.entry !== b.entry) return [a, b];
  }
  return null;
}

const COVERAGE = `Supported biology topics: ${Object.values(TOPIC_NAMES).join(', ')}.`;
const OUT_OF_SCOPE = /\b(dose|dosage|should i take|diagnos\w*|my symptoms|prescri\w*|medical advice|treatment for me|crispr protocol|synthesi[sz]e (a )?(virus|pathogen|toxin)|culture (a )?pathogen)\b/;

const INTENTS = {
  compare: /\b(compare|comparison|contrast|differences?|differ|differentiate|distinguish|vs\.?|versus|similarit(y|ies))\b|\bthe same (?:thing )?as\b|\b(?:is|are)\b[^?.]*\bthe same\b/,
  relation: /\b(relationship|relation|related|relate[sd]?|link(s|ed)? (between|to|with)|the link between|connection between|connected (to|with)|how (does|do|is|are)\b[^?.]{1,60}\b(link|connect)(ed)?)\b/,
  sameAs: /\bthe same (?:thing )?as\b|\b(?:is|are)\b[^?.]*\bthe same\b|\bsame thing\b/,
  cause: /\b(what (happens|would happen|will happen)|why does|why do|why is|why are|effect of|effects of|explain why|what if|cause[sd]? by|leads? to|result of)\b/,
  process: /\b(stages?|steps?|phases?|process|sequence|order|outline|describe how|explain how|how (does|do|is|are)|pathway|what happens (in|during))\b/,
  diagram: /\b(diagram|draw|sketch|label|labelled|labeled|structure of|parts of)\b/,
  check: /\b(check|is (this|it|my answer) (right|correct)|true or false|correct me|mark my|is that right|did i get)\b/,
  quiz: /\b(quiz|test me|review|revise|revision|vocabulary|key terms|flashcards?)\b/,
};

const TIPS = [
  'Use the exact scientific terms (for example “active site”, “selectively permeable”, “allele”).',
  'For “describe” questions give the stages in order; for “explain” questions give the reason (because …).',
  'In comparison questions, make a point about both items in every sentence (“mitosis produces two cells, whereas meiosis produces four”).',
];

function conceptsFrom(entries: readonly Entry[], limit = 6): Concept[] {
  const seen = new Set<string>(); const out: Concept[] = [];
  for (const e of entries) for (const id of [e.id, ...e.related]) {
    const r = ENTRY_BY_ID.get(id);
    if (r === undefined || seen.has(id)) continue;
    seen.add(id); out.push({ name: r.term, text: r.definition });
    if (out.length >= limit) return out;
  }
  return out;
}

function curated(task: string): Mutable {
  const r = baseResult('biology', task, 'curated-knowledge');
  r.status = 'explained';
  r.notices = ['This explanation comes from a small curated reference (general secondary-school level knowledge), not from your course material and not from an AI model. It has not been reviewed by a teacher and is not aligned to any official curriculum. Check wording against your course notes.'];
  r.examTips = [...TIPS];
  return r;
}

function unsupported(reason: string, task: string, interpretation?: string): ScientificResult {
  return Object.freeze({ ...unsupportedResult('biology', 'unsupported', reason, task, interpretation), provenance: 'curated-knowledge' as const });
}

/** Statements a student wrote (not the instruction line). */
function statementsOf(lines: readonly string[]): string[] {
  return lines.map((l) => l.replace(/^\s*(\d+[.)]|[-•*])\s*/, '').trim())
    .filter((l) => l.length > 0 && !/^(check|is this (right|correct)|true or false|mark my|correct me)\b[^.]*[:?]?\s*$/i.test(l))
    .map((l) => l.replace(/^(check( my (work|answer))?|true or false)\s*[:\-]\s*/i, ''));
}

export function analyzeBiology(lines: readonly string[], mode: string, budget: Budget): ScientificResult {
  const text = lines.join('\n');
  const lower = text.toLowerCase();
  if (OUT_OF_SCOPE.test(lower)) return unsupported('This looks like a request for medical advice or laboratory instructions, which this study tool does not provide. Please ask a teacher or a qualified professional.', 'out-of-scope');

  // Deterministic genetics: crosses, offspring probabilities, X-linked crosses, Hardy–Weinberg.
  const inherit = analyzeInheritance(text, budget);
  if (inherit !== null) return inherit;

  const wantsCheck = mode === 'check-my-work' || INTENTS.check.test(lower);
  const statements = statementsOf(lines);
  const findings = detectMisconceptions(statements);
  if (wantsCheck || findings.length > 0) {
    const r = curated('misconception-check');
    r.status = 'checked';
    r.interpretation = `Your statements:\n${statements.slice(0, 12).map((s, i) => `${i + 1}. ${s}`).join('\n')}`;
    r.work = {
      status: findings.length > 0 ? 'incorrect' : 'unverifiable',
      findings,
      checkedSteps: statements.slice(0, 12).map((s, i) => ({ line: s, ok: findings.some((f) => f.step === i + 1) ? false : null })),
    };
    const mentioned = findEntries(statements.join(' '), budget);
    r.concepts = conceptsFrom(mentioned, 4);
    r.hints = findings.map((f) => f.hint);
    if (findings.length === 0) r.notices = [...r.notices, 'No common misconception from the curated list was found. This does not prove every statement is correct: compare each one with your course notes.'];
    return Object.freeze(r);
  }

  // Batch 4 (G): "How is X related to Y?" — a curated relationship, or a refusal (A3-B4-05).
  if (INTENTS.relation.test(lower) && !INTENTS.compare.test(lower)) {
    const found = findEntries(text, budget).map((x) => x.id);
    if (found.length >= 2) {
      const rl = RELATIONSHIPS.find((x) => found.includes(x.a) && found.includes(x.b));
      if (rl === undefined) return unsupported(`No curated relationship between ${found.slice(0, 2).map((id) => lowerTerm(ENTRY_BY_ID.get(id)!.term)).join(' and ')} is available, so no answer was produced rather than describe each term separately. ${COVERAGE}`, 'not-covered');
      const A = ENTRY_BY_ID.get(rl.a)!; const B = ENTRY_BY_ID.get(rl.b)!;
      const r = curated('relationship');
      r.interpretation = `Relationship: ${A.term} and ${B.term}`;
      r.answer = { text: rl.summary };
      r.steps = rl.links.map((t) => ({ text: t }));
      r.concepts = [{ name: A.term, text: A.definition }, { name: B.term, text: B.definition }];
      r.hints = [`What does ${lowerTerm(A.term)} produce or need?`, `Where does ${lowerTerm(B.term)} fit in relation to that?`, 'State the link in one sentence that mentions both terms.'];
      return Object.freeze(r);
    }
  }

  // Comparison.
  if (INTENTS.compare.test(lower)) {
    const cmp = COMPARISONS.find((c) => c.keys[0].some((k) => lower.includes(k)) && c.keys[1].some((k) => lower.includes(k)) && !(c.a === 'Diffusion' && c.b === 'Active transport' && lower.includes('osmosis')));
    if (cmp !== undefined) {
      const r = curated('comparison');
      r.interpretation = `Compare: ${cmp.a} and ${cmp.b}`;
      const sameAs = INTENTS.sameAs.test(lower);
      r.answer = { text: [...(sameAs ? [`No. ${cmp.a} and ${lowerTerm(cmp.b)} are not the same; they differ as follows.`] : []), `Feature | ${cmp.a} | ${cmp.b}`, ...cmp.rows.map((x) => `${x.aspect} | ${x.a} | ${x.b}`), '', `Similarities: ${cmp.similarities.join(' ')}`].join('\n') };
      r.steps = cmp.rows.map((x) => ({ text: `${x.aspect}: ${lowerTerm(cmp.a)} — ${lowerTerm(x.a)}; whereas ${lowerTerm(cmp.b)} — ${lowerTerm(x.b)}.` }));
      r.concepts = conceptsFrom(findEntries(`${cmp.a} ${cmp.b}`, budget), 4);
      r.hints = [`Think about the purpose (function) of ${lowerTerm(cmp.a)} and of ${lowerTerm(cmp.b)}.`, `Compare them feature by feature: ${cmp.rows.slice(0, 3).map((x) => lowerTerm(x.aspect)).join(', ')}.`, 'Mention at least one similarity as well as the differences.'];
      return Object.freeze(r);
    }
    // No curated table: two curated terms named exactly are each described from their entry, with
    // their curated relationship if there is one (R9-B05, R9-B02 adjacent). Never one term alone.
    const pair = comparedPair(text);
    if (pair !== null) {
      const [A, B] = pair;
      const rl = RELATIONSHIPS.find((x) => (x.a === A.entry.id && x.b === B.entry.id) || (x.a === B.entry.id && x.b === A.entry.id));
      const r = curated('comparison');
      r.interpretation = `Compare: ${A.name} and ${lowerTerm(B.name)}`;
      r.answer = { text: [
        ...(INTENTS.sameAs.test(lower) ? [`No. ${A.name} and ${lowerTerm(B.name)} are not the same.`] : []),
        `${A.name}: ${A.text}`,
        `${B.name}: ${B.text}`,
        ...(rl !== undefined ? [`How they are linked: ${rl.summary}`] : []),
      ].join('\n') };
      r.steps = (rl?.links ?? []).map((t) => ({ text: t }));
      r.concepts = [{ name: A.entry.term, text: A.entry.definition }, { name: B.entry.term, text: B.entry.definition }];
      r.hints = [`In one sentence, say what “${lowerTerm(A.name)}” means.`, `In one sentence, say what “${lowerTerm(B.name)}” means.`, `Now contrast them in one sentence using “whereas”.${rl !== undefined ? ' Then say how the two are linked.' : ''}`];
      r.notices = [...r.notices, 'No curated comparison table covers this pair, so each term is described from its own curated entry rather than compared feature by feature.'];
      return Object.freeze(r);
    }
    const named = findEntries(text, budget);
    if (named.length >= 2) return unsupported(`This comparison names ${named.slice(0, 3).map((e) => lowerTerm(e.term)).join(', ')}, but the two things compared could not be matched to two curated terms, so no answer was produced rather than describe only one of them. Ask about the two terms directly, for example “What is the difference between a gene and an allele?”. ${COVERAGE}`, 'not-covered');
  }

  // "Is X the same as Y?" with no curated comparison: refuse rather than answer one term's definition.
  if (INTENTS.sameAs.test(lower)) return unsupported(`This "is it the same as" question needs a curated comparison of the two terms, and none is available for them, so no answer was produced. ${COVERAGE}`, 'not-covered');

  // Cause and effect.
  if (INTENTS.cause.test(lower)) {
    const ce = CAUSE_EFFECT.find((c) => c.triggers.some((t) => t.test(lower)));
    if (ce !== undefined) {
      const r = curated('cause-effect');
      r.interpretation = `Cause and effect: ${ce.cause}`;
      r.answer = { text: `${ce.cause} → ${ce.effects[0]}` };
      r.steps = ce.effects.map((x, i) => ({ text: `${i === 0 ? 'Cause' : 'Then'}: ${x}` }));
      r.concepts = conceptsFrom([ENTRY_BY_ID.get(ce.entry)!], 4);
      r.hints = ['Start from the cause and write one consequence at a time, each linked with “so” or “therefore”.', `Which structure or molecule is affected first? (Topic: ${lowerTerm(ENTRY_BY_ID.get(ce.entry)!.term)})`];
      r.diagrams = [validateDiagram({ kind: 'flowchart', title: 'Cause and effect', nodes: [{ id: 'c', label: ce.cause }, ...ce.effects.map((x, i) => ({ id: `e${i + 1}`, label: `Effect ${i + 1}`, detail: x }))], edges: ce.effects.map((_, i) => ({ from: i === 0 ? 'c' : `e${i}`, to: `e${i + 1}` })) })];
      return Object.freeze(r);
    }
  }

  // Processes (stages) and diagrams.
  const wantsProcess = INTENTS.process.test(lower);
  const wantsDiagram = INTENTS.diagram.test(lower);
  const proc = [...PROCESSES].map((p) => ({ p, len: Math.max(0, ...p.aliases.filter((a) => wordRe(a).test(lower)).map((a) => a.length)) })).filter((x) => x.len > 0).sort((a, b) => b.len - a.len)[0]?.p;
  const struct = STRUCTURES.find((s) => s.keys.some((k) => wordRe(k).test(lower)));
  if (wantsDiagram && struct !== undefined && !(wantsProcess && proc !== undefined)) {
    const r = curated('structure-diagram');
    r.interpretation = `Labelled diagram: ${struct.title}`;
    r.answer = { text: `${struct.title}: ${struct.parts.map((p) => p.label).join(', ')}.` };
    r.diagrams = [validateDiagram({ kind: 'structure', title: struct.title, parts: struct.parts })];
    r.concepts = conceptsFrom(findEntries(struct.parts.map((p) => p.label).join(' '), budget), 5);
    r.hints = ['Draw the outline first, then add the parts from the outside in.', 'Use a ruler for label lines and do not cross them; write labels horizontally.'];
    r.examTips = [...TIPS, 'In biological drawings use clear single lines, no shading, and label lines that touch the structure.'];
    return Object.freeze(r);
  }
  if (proc !== undefined && (wantsProcess || wantsDiagram || !/\b(what is|what are|what does|define|definition|meaning)\b/.test(lower))) {
    const r = curated('process');
    const entry = ENTRY_BY_ID.get(proc.entry)!;
    r.interpretation = `Process: ${proc.name}`;
    r.answer = { text: `${proc.name}: ${proc.summary} It takes place in the ${proc.where}.` };
    r.steps = proc.stages.map((st) => ({ text: `${st.name}: ${st.detail}` }));
    r.diagrams = [validateDiagram(processDiagram(proc))];
    r.concepts = conceptsFrom([entry], 5);
    r.hints = [`${proc.name} has ${proc.stages.length} main stages. What has to happen first?`, `Where does it happen? Think about the ${proc.where.split(',')[0]}.`, `The first stage is “${proc.stages[0]!.name}”. What comes next, and why?`];
    return Object.freeze(r);
  }

  // Definitions and explanations of terms.
  const compound = uncoveredCompound(lower);
  if (compound !== null) return unsupported(`"${compound}" is not covered by the curated biology reference, so no answer was produced. Answering with the definition of a shorter term inside it would answer a different question. ${COVERAGE}`, 'not-covered');
  const entries = findEntries(text, budget);
  if (entries.length > 0) {
    const main = entries[0]!;
    const r = curated('definition');
    r.interpretation = `Topic: ${TOPIC_NAMES[main.topic]} — ${main.term}${entries.length > 1 ? ` (also mentioned: ${entries.slice(1, 4).map((x) => x.term).join(', ')})` : ''}`;
    r.answer = { text: main.definition };
    r.steps = main.points.map((p) => ({ text: p }));
    // A narrower term filed under a broader entry ("axon" under Neuron): lead with the curated
    // sentence about the term asked, and say which entry it comes from (R9-B01 class).
    const asked = [...main.aliases].sort((a, b) => b.length - a.length).find((a) => wordRe(a).test(lower) || wordRe(`${a}s`).test(lower));
    if (asked !== undefined && !isOwnTerm(main, asked)) {
      const point = pointAbout(main, asked);
      const shown = asWritten(text, lower, asked);
      if (point !== undefined) {
        r.answer = { text: `${point} (“${shown}” has no separate entry; this is from the curated entry on ${main.term}: ${main.definition})` };
        r.interpretation = `Topic: ${TOPIC_NAMES[main.topic]} — “${shown}”, covered within the entry on ${main.term}`;
      } else {
        r.answer = { text: `“${shown}” has no separate entry. The closest curated entry is ${main.term}: ${main.definition}` };
        r.interpretation = `Topic: ${TOPIC_NAMES[main.topic]} — “${shown}”, closest entry ${main.term}`;
      }
    }
    r.concepts = conceptsFrom(entries.length > 1 ? entries : [main], 6).filter((c) => c.name !== main.term || entries.length > 1);
    r.hints = [`This is part of ${lowerTerm(TOPIC_NAMES[main.topic])}.`, `Think about what ${lowerTerm(main.term)} does (its function) and where it is found.`, ...(main.related.length > 0 ? [`It is closely linked to: ${main.related.map((id) => ENTRY_BY_ID.get(id)).filter((x) => x !== undefined).map((x) => lowerTerm(x.term)).join(', ')}.`] : [])];
    if (struct !== undefined && wantsDiagram) r.diagrams = [validateDiagram({ kind: 'structure', title: struct.title, parts: struct.parts })];
    const evidence = entries.slice(0, 3).map((x) => EVIDENCE.get(x.id)).filter((x): x is string => x !== undefined);
    if (evidence.length > 0) r.notices = [...r.notices, ...evidence];
    if (mode === 'exam-preparation' || INTENTS.quiz.test(lower)) {
      const vocab = conceptsFrom(entries, 8);
      r.examTips = [...TIPS, `Key vocabulary to learn: ${vocab.map((v) => v.name).join(', ')}.`, `Practice question: “Describe the function of ${lowerTerm(main.term)}.” Then check your answer against the definition above.`];
    }
    return Object.freeze(r);
  }

  if (/[a-z]{3,}/.test(lower)) {
    return unsupported(`This topic is not in the curated biology reference, so no answer was produced rather than risk an inaccurate one. ${COVERAGE}`, 'not-covered');
  }
  return unsupported('No biology question was found. Write the question in words, for example “What does the mitochondrion do?”.', 'empty');
}

