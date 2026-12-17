// Agent 3: renders a ScientificResult into the shared SolverResult contract, applying the
// study mode (F26) and hints-first policy. Section headings are stable so the composer
// (Agent 2) can rely on them; see src/subjects/math/README.md §Output.
import type { AnswerDetail, AnswerSection, SolverResult, StudyMode } from '../../../contracts/index.ts';
import type { ErrorFinding, ScientificResult, Step } from './result.ts';
import { describeDiagram } from './graphs.ts';
import { diagramSpec, graphSpec } from './visual.ts';
import { LIMITS, clip } from './limits.ts';
import { evidenceOf, wordingOnly } from './evidence.ts';
import { shownHints } from './learning.ts';
import type { Evidence } from './evidence.ts';

export interface RenderOptions { readonly mode: StudyMode; readonly detail: AnswerDetail; readonly hintsFirst: boolean }

/** Stable section headings. */
export const HEADINGS = Object.freeze({
  interpretation: 'Interpreted question',
  answer: 'Answer',
  steps: 'Solution steps',
  firstStep: 'First step',
  verification: 'Verification',
  hints: 'Hints',
  concepts: 'Key concepts',
  alternative: 'Alternative method',
  check: 'Check of your work',
  graph: 'Graph',
  diagram: 'Diagram',
  notes: 'Notes',
  examTips: 'Exam tips',
  unsupported: 'Not supported',
  ambiguous: 'Needs clarification',
  undefined: 'Undefined',
  about: 'About this answer',
});

type Policy = {
  answer: boolean; steps: 'all' | 'first' | 'none'; verification: boolean; hints: boolean; concepts: boolean;
  alternatives: boolean; graphs: boolean; diagrams: boolean; examTips: boolean; corrections: boolean;
};

function policyFor(r: ScientificResult, o: RenderOptions): Policy {
  const full: Policy = { answer: true, steps: 'all', verification: true, hints: false, concepts: true, alternatives: true, graphs: true, diagrams: true, examTips: false, corrections: !o.hintsFirst };
  const hasWork = r.work !== undefined;
  switch (o.mode) {
    case 'instant': return { ...full, steps: 'none', verification: false, concepts: false, alternatives: false, diagrams: false };
    case 'full-explanation': return { ...full, corrections: true };
    case 'tutor': return { answer: false, steps: 'first', verification: false, hints: true, concepts: true, alternatives: false, graphs: false, diagrams: true, examTips: false, corrections: false };
    case 'hint': return { answer: false, steps: 'none', verification: false, hints: true, concepts: false, alternatives: false, graphs: false, diagrams: false, examTips: false, corrections: false };
    case 'check-my-work': return hasWork
      ? { answer: !o.hintsFirst, steps: o.hintsFirst ? 'none' : 'all', verification: !o.hintsFirst, hints: o.hintsFirst, concepts: false, alternatives: false, graphs: false, diagrams: false, examTips: false, corrections: !o.hintsFirst }
      : { answer: false, steps: 'none', verification: false, hints: true, concepts: false, alternatives: false, graphs: false, diagrams: false, examTips: false, corrections: false };
    case 'exam-preparation': return { ...full, alternatives: false, examTips: true, corrections: true };
    case 'adaptive': default: {
      if (hasWork && (r.work!.findings.length > 0)) return { answer: !o.hintsFirst, steps: o.hintsFirst ? 'none' : 'all', verification: false, hints: o.hintsFirst, concepts: true, alternatives: false, graphs: false, diagrams: false, examTips: false, corrections: !o.hintsFirst };
      if (o.detail === 'concise') return { ...full, steps: r.steps.length <= 4 ? 'all' : 'none', concepts: false, alternatives: false, diagrams: false };
      if (o.detail === 'detailed') return full;
      return { ...full, alternatives: r.steps.length > 3 };
    }
  }
}

function stepsText(steps: readonly Step[]): string {
  return steps.slice(0, LIMITS.maxSteps).map((s, i) => `${i + 1}. ${s.text}${s.math === undefined ? '' : `\n   ${s.math}`}`).join('\n');
}

function section(heading: string, text: string, source: AnswerSection['source'], extra: Partial<AnswerSection> = {}): AnswerSection {
  return Object.freeze({ heading, text: clip(text), source, ...extra });
}

function aboutText(r: ScientificResult): string {
  if (r.provenance === 'deterministic-engine' && r.subject === 'physics') return 'Calculated by the deterministic physics engine from a fixed formula library (no AI-generated content). Values are computed in SI units and rounded to the stated significant figures; assumptions are listed.';
  // R3 (Agent 10 INT-03): the rounding sentence only when a value is rounded; Agent 2 marks any section
  // that mentions rounding as "rounded or approximate", which was wrong for an exact answer such as x = 4.
  if (r.provenance === 'deterministic-engine') return `Calculated by the deterministic science engine (exact arithmetic, no AI-generated content).${r.answer?.approximate !== undefined || /≈/.test(r.answer?.text ?? '') ? ' Results marked as approximations are rounded.' : ''}`;
  if (r.provenance === 'curated-knowledge') return 'From a small curated reference written for this project (general knowledge, not your course material and not AI-generated). Coverage is limited; check against your course notes.';
  return 'AI-generated explanation.';
}

/** Notices that would reveal the answer (approximate roots, complex roots). */
function revealsAnswer(n: string, r: ScientificResult): boolean {
  return /approximately|complex solutions|≈/.test(n) || (r.answer !== undefined && n.includes(r.answer.text));
}

/** Distinctive pieces of the answer ("R = 35 m", "1/4", "1.2 A"), excluding values already in the question. */
function answerFragments(r: ScientificResult): string[] {
  if (r.answer === undefined) return [];
  const given = r.interpretation ?? '';
  const out = new Set<string>();
  for (const m of r.answer.text.matchAll(/([A-Za-zθ_₀-₉ⁿ∥]+(?:\([^)]*\))?)\s*=\s*([^;,()]+)/g)) {
    const v = m[2]!.trim(); if (!/\d/.test(v)) continue;
    out.add(`${m[1]!.trim()} = ${v}`);
    if (v.length >= 3 && !given.includes(v)) out.add(v);
  }
  for (const m of r.answer.text.matchAll(/\b\d+\/\d+\b|\d+(?:\.\d+)?\s?(?:%|[A-Za-zΩ°²/·]+)/g)) if (m[0].length >= 3 && !given.includes(m[0])) out.add(m[0]);
  return [...out];
}
const reveals = (text: string, frags: readonly string[]) => frags.some((f) => text.includes(f));

/**
 * Values in a withheld correction (or the withheld answer) that the student did not write and
 * the question does not give (Agent 5 D-06). In hints-first output they are replaced by "…" in
 * the issue, "why" and hint, so the explanation describes the mistake without stating the
 * corrected value. This is defence in depth, not proof of non-disclosure.
 */
function withheldTokens(f: ErrorFinding, r: ScientificResult): string[] {
  const seen = `${f.stepText}\n${r.interpretation ?? ''}`;
  const src = `${f.correction} ${r.answer?.text ?? ''}`;
  const out = new Set<string>();
  for (const m of src.matchAll(/-?\d+(?:\.\d+)?(?:\/\d+)?(?:[a-zA-Z](?:\^\d+)?)?/g)) {
    const t = m[0].replace(/^-/, '');
    if (!new RegExp(`(?<![\\w.])${esc(t)}(?![\\w.])`).test(seen)) out.add(t);
  }
  return [...out].sort((a, b) => b.length - a.length);
}
const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
function redact(text: string, tokens: readonly string[]): string {
  let t = text;
  for (const k of tokens) t = t.replace(new RegExp(`(?<![\\w.])-?${esc(k)}(?![\\w.])`, 'g'), '…');
  return t;
}

/** The contract SolverResult plus the machine-readable evidence (an additive, non-contract field pending Agent 5 P5). */
export type RenderedResult = SolverResult & { readonly evidence: Evidence };

/**
 * R9-L02 (defence in depth): when the answer is withheld, the machine-readable evidence keeps its
 * label, kinds and pass/fail results but no longer states the answer or the check's worked values.
 */
function withheldEvidence(e: Evidence, r: ScientificResult): Evidence {
  const frags = answerFragments(r);
  const states = (t: string) => revealsAnswer(t, r) || reveals(t, frags);
  const checks = e.checks.map((c) => {
    const ofAnswer = c.what.startsWith('the answer');
    if (!ofAnswer && !states(c.what) && !states(c.detail)) return c;
    return Object.freeze({ ...c, what: ofAnswer || states(c.what) ? 'the answer (withheld in this mode)' : c.what, detail: 'Withheld in this mode because it states the answer; it is given with the full solution.' });
  });
  return Object.freeze({ ...e, checks: Object.freeze(checks), assumptions: Object.freeze(e.assumptions.filter((a) => !states(a))) });
}

const GENERAL_HINT = 'Write down the relationship that links what is given to what is asked, then apply it carefully.';

export function renderResult(r: ScientificResult, o: RenderOptions, warnings0: readonly string[] = []): RenderedResult {
  let evidence = r.evidence ?? evidenceOf(r);
  const warnings = [...warnings0];
  const src: AnswerSection['source'] = r.provenance === 'curated-knowledge' ? 'general-knowledge' : 'engine';
  const out: AnswerSection[] = [];
  if (r.interpretation !== undefined) out.push(section(HEADINGS.interpretation, r.interpretation, src));

  if (r.status === 'unsupported' || r.status === 'ambiguous') {
    out.push(section(r.status === 'unsupported' ? HEADINGS.unsupported : HEADINGS.ambiguous, r.reason ?? 'This request could not be handled reliably.', src));
    out.push(section(HEADINGS.about, r.provenance === 'curated-knowledge' ? 'No answer was invented: the biology reference only answers what its small curated content covers.' : 'No answer was invented: the deterministic engine only answers what it can calculate or look up reliably.', src));
    return Object.freeze({ sections: Object.freeze(out), verified: false, warnings: Object.freeze([...warnings]), evidence });
  }
  if (r.status === 'undefined') {
    out.push(section(HEADINGS.undefined, r.reason ?? 'This operation is undefined.', src));
    const hints = shownHints(r);
    if (hints.length > 0 && (o.mode === 'hint' || o.mode === 'tutor')) out.push(section(HEADINGS.hints, hints.join('\n'), src));
    out.push(section(HEADINGS.about, aboutText(r), src));
    return Object.freeze({ sections: Object.freeze(out), verified: false, warnings: Object.freeze([...warnings]), evidence });
  }

  const p = policyFor(r, o);
  if (!p.answer && r.answer !== undefined) evidence = withheldEvidence(evidence, r);
  if (r.work !== undefined) {
    const w = r.work;
    const lines: string[] = [];
    lines.push(w.status === 'correct' ? (w.condition === undefined ? 'Your work is correct. ✓' : `Your work is correct for ${w.condition} (see the note). ✓`) : w.status === 'incorrect' ? 'There is a mistake in your work.' : 'Your work could not be fully verified (see the notes); nothing has been marked wrong without proof.');
    w.checkedSteps.forEach((s, i) => lines.push(`Line ${i + 1}: ${s.ok === true ? '✓' : s.ok === false ? '✗' : '–'} ${s.line}`));
    for (const f of w.findings) {
      lines.push('');
      lines.push(`Step ${f.step === 0 ? '(whole answer)' : f.step}: ${f.stepText}`);
      lines.push(wordingOnly(f, r) ? 'Status: suspected — the wording matches a known pattern; check it against your course notes.' : f.confidence === 'certain' ? 'Status: verified error — proven by exact calculation or checking.' : 'Status: verified error, suspected cause — the step is wrong; the explanation is the most likely one.');
      const hide = p.corrections ? [] : withheldTokens(f, r);
      if (o.mode !== 'hint') {
        lines.push(`What looks wrong: ${redact(f.issue, hide)}`);
        lines.push(`Why: ${redact(f.why, hide)}`);
      }
      lines.push(`Hint: ${redact(f.hint, hide)}`);
      lines.push(p.corrections ? `Suggested correction: ${f.correction}` : 'Suggested correction: withheld for now (hints first). Ask for the full solution to see it.');
      if (f.kind === 'misconception' && wordingOnly(f, r)) lines.push('(This statement matches a common misconception in the curated list; check the wording against your course notes.)');
      else if (f.confidence === 'likely') lines.push('(The step is definitely wrong; the explanation of the cause is the most likely one.)');
    }
    out.push(section(HEADINGS.check, lines.join('\n'), src));
  }
  if (p.answer && r.answer !== undefined) {
    // S6-F04b: an answer whose own check failed is labelled where it is shown.
    const failed = r.verification?.passed === false;
    if (failed) warnings.push('The engine’s own check failed for this answer; it is shown for reference only and is NOT verified.');
    // S6-F14: only a textual approximation is shown, never a raw flag. R5: an exact decimal is not
    // called approximate, and a value rounded to significant figures says what it was rounded from
    // ("Approximately: unrounded: 8.25 m/s" before). Agent 2 reads "Approximately" and "rounded".
    const { approximate, decimal } = r.answer;
    const approx = typeof decimal === 'string' && decimal.length > 0 ? `\nAs a decimal: ${decimal}`
      : typeof approximate !== 'string' || approximate.length === 0 ? ''
        : approximate.startsWith('unrounded: ') ? `\nRounded from: ${approximate.slice('unrounded: '.length)}` : `\nApproximately: ${approximate}`;
    out.push(section(HEADINGS.answer, `${failed ? 'NOT VERIFIED (the check below failed): ' : ''}${r.answer.text}${approx}`, src));
  }
  if (p.steps === 'all' && r.steps.length > 0) out.push(section(HEADINGS.steps, stepsText(r.steps), src));
  if (p.steps === 'first' && r.steps.length > 0) out.push(section(HEADINGS.firstStep, `${stepsText(r.steps.slice(0, 1))}\nNow try the next step yourself, then write ANSWER again with your work to have it checked.`, src));
  if (p.verification && r.verification !== undefined) out.push(section(HEADINGS.verification, `${r.verification.passed ? '✓' : '✗'} ${r.verification.method}: ${r.verification.detail}`, src));
  // P3: the hints shown while the answer is withheld never state a value of it (see shownHints).
  // When every hint would state the answer, a general hint with no values is shown instead of none.
  const screened = p.hints ? shownHints(r) : [];
  const hints = screened.length === 0 && p.hints && r.hints.length > 0 ? [GENERAL_HINT] : screened;
  if (hints.length > 0) out.push(section(HEADINGS.hints, hints.slice(0, 4).map((h, i) => `Hint ${i + 1}: ${h}`).join('\n'), src));
  if (p.concepts && r.concepts.length > 0) out.push(section(HEADINGS.concepts, r.concepts.map((c) => `${c.name}: ${c.text}`).join('\n\n'), src));
  if (p.alternatives) for (const a of r.alternatives.slice(0, 3)) out.push(section(`${HEADINGS.alternative}: ${a.method}`, stepsText(a.steps), src));
  // When the answer is hidden, a graph or diagram that shows it is hidden too.
  const frags = p.answer ? [] : answerFragments(r);
  let withheld = 0;
  if (p.graphs) for (const g of r.graphs.slice(0, LIMITS.maxGraphSeries)) {
    const gText = `Text description: ${graphSpec(g).accessibility.description}`;
    if (reveals(gText, frags)) { withheld++; continue; }
    out.push(section(HEADINGS.graph, gText, src, {
      plots: Object.freeze([{ title: g.title, series: g.series.map((s) => ({ label: s.label, points: s.points.map(([x, y]) => [x, y] as [number, number]) })) }]),
    }));
  }
  if (p.diagrams) for (const d of r.diagrams.slice(0, 4)) {
    const dText = `${diagramSpec(d).accessibility.summary}\n${describeDiagram(d)}`;
    if (reveals(dText, frags)) { withheld++; continue; }
    out.push(section(`${HEADINGS.diagram}: ${d.title}`, dText, src));
  }
  if (withheld > 0) out.push(section(HEADINGS.notes, `${withheld} diagram${withheld === 1 ? ' is' : 's are'} hidden for now because ${withheld === 1 ? 'it shows' : 'they show'} the answer. Ask for the full solution to see ${withheld === 1 ? 'it' : 'them'}.`, src));
  if (p.examTips && r.examTips.length > 0) out.push(section(HEADINGS.examTips, r.examTips.map((t) => `• ${t}`).join('\n'), src));
  const notices = p.answer ? r.notices : r.notices.filter((n) => !revealsAnswer(n, r));
  const workNotes = r.work === undefined ? [] : [];
  if (notices.length + workNotes.length > 0) out.push(section(HEADINGS.notes, [...notices, ...workNotes].map((n) => `• ${n}`).join('\n'), src));
  out.push(section(HEADINGS.about, aboutText(r), src));
  const verified = r.provenance === 'deterministic-engine' && (r.status === 'solved' || r.status === 'checked') &&
    r.verification?.passed !== false && !(r.work !== undefined && r.work.status === 'unverifiable') && evidence.verified;
  return Object.freeze({ sections: Object.freeze(out), verified, warnings: Object.freeze([...warnings]), evidence });
}
