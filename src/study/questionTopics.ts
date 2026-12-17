// Curriculum topics for questions whose words name none (Agent 4, production readiness batch).
//
// A question needs a curriculum topic before anything about it can count as learning evidence: a session attempt is
// recorded only under a topic, and a solver signal becomes evidence only with a topic id. Three sources, in order:
//   question-keywords  the question's own words, as `Curriculum.identifyTopics` reads them;
//   question-form      the form of a bare equation, expression or physics formula ("3x + 2 = 14" is a linear
//                      equation, "V = IR" is Ohm's law), read from tokens; nothing is evaluated;
//   solver-topic       the topic and subtopic of Agent 3's learning signal. Its practice topics name what to practise
//                      next, not what the question is about, and are not used.
// The question's words win when they match; a tie between keywords keeps the earlier rule (the first topic in id
// order). Otherwise the form and the signal must agree, or only one of them may give a topic. When they disagree, when
// the signal is for another subject, or when the form or the signal gives a tie, there is no topic: nothing is
// recorded under a guessed topic (fail safe). Forms are read only for mathematics and physics requests. A
// General request takes its topic from its words only: there is no subject to check a signal against, and a General
// request's keywords are read in every subject.
// The signal only names the topic. Whether the student knows it is decided elsewhere, from the student's own work
// (`evidenceFromSolverSignal` refuses 'solved' and 'suspected'), never here.
// Pure and bounded: no I/O, no clock.

import type { Subject } from '../contracts/index.ts';
import type { Curriculum } from './curriculum.ts';
import { invalid } from './errors.ts';
import { LIMITS } from './limits.ts';
import { validateSolverSignal } from './subjectIntelligence.ts';

export type TopicSource = 'question-keywords' | 'question-form' | 'solver-topic';

export interface TopicResolution {
  /** null when no topic can be named with confidence; nothing is then recorded against a topic. */
  readonly topicId: string | null;
  readonly title: string | null;
  /** Where the topic came from. Empty when there is no topic. */
  readonly sources: readonly TopicSource[];
  /** 'ambiguous': the sources disagreed, the signal is for another subject, or a source gave a tie. */
  readonly reason: 'matched' | 'no-match' | 'ambiguous';
}

export interface QuestionForm {
  readonly subject: 'mathematics' | 'physics';
  /** For example 'linear-equation', 'quadratic', 'arithmetic', 'trigonometry', 'ohms-law', 'units'. */
  readonly form: string;
  /** Curriculum wording for the form, matched against topic keywords. */
  readonly phrase: string;
}

/** Characters of a question read for its form. */
const FORM_CHARS = 2_000;

// ---------------------------------------------------------------- mathematics

type Kind = 'num' | 'var' | 'fn' | 'op' | 'eq' | 'open' | 'close' | 'deg' | 'root' | 'break';
interface Tok { readonly kind: Kind; readonly text: string }

const SUPERSCRIPT: Readonly<Record<string, string>> = { '⁰': '^0', '¹': '^1', '²': '^2', '³': '^3', '⁴': '^4', '⁵': '^5', '⁶': '^6', '⁷': '^7', '⁸': '^8', '⁹': '^9' };
const TRIG = new Set(['sin', 'cos', 'tan']);
const OTHER_FUNCTIONS = new Set(['log', 'ln', 'sqrt', 'exp']);

function mathText(text: string): string {
  return text.slice(0, FORM_CHARS).replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, (c) => SUPERSCRIPT[c]!).normalize('NFKC')
    .replace(/[−–]/g, '-').replace(/[×·⋅]/g, '*').replace(/÷/g, '/').replace(/\*\*/g, '^');
}

function tokenize(text: string): Tok[] {
  const out: Tok[] = [];
  const re = /(\d+(?:\.\d+)?)|([A-Za-z]+)|([+\-*/^])|(=)|([([])|([)\]])|(°)|(√)|(\s+)|([\s\S])/g;
  for (const m of mathText(text).matchAll(re)) {
    if (m[1] !== undefined) out.push({ kind: 'num', text: m[1] });
    else if (m[2] !== undefined) {
      const w = m[2].toLowerCase();
      if (TRIG.has(w) || OTHER_FUNCTIONS.has(w)) out.push({ kind: 'fn', text: w });
      else out.push(m[2].length === 1 ? { kind: 'var', text: w } : { kind: 'break', text: w });
    } else if (m[3] !== undefined) out.push({ kind: 'op', text: m[3] });
    else if (m[4] !== undefined) out.push({ kind: 'eq', text: '=' });
    else if (m[5] !== undefined) out.push({ kind: 'open', text: '(' });
    else if (m[6] !== undefined) out.push({ kind: 'close', text: ')' });
    else if (m[7] !== undefined) out.push({ kind: 'deg', text: '°' });
    else if (m[8] !== undefined) out.push({ kind: 'root', text: '√' });
    else if (m[9] === undefined) out.push({ kind: 'break', text: m[10]! });
  }
  return out;
}

interface Run {
  readonly equations: number;
  readonly vars: ReadonlySet<string>;
  /** Highest power of a variable; null when the form is not a plain polynomial (a product of two variable factors, a variable in a denominator, a root, a logarithm). */
  readonly degree: number | null;
  readonly trig: boolean;
  readonly fraction: boolean;
}

/** Maximal runs of mathematical tokens; words and punctuation other than brackets end a run. */
function runsOf(tokens: readonly Tok[]): Run[] {
  const runs: Tok[][] = [];
  let cur: Tok[] = [];
  for (const t of tokens) {
    if (t.kind === 'break') { if (cur.length > 0) runs.push(cur); cur = []; } else cur.push(t);
  }
  if (cur.length > 0) runs.push(cur);
  return runs.map(analyse).filter((r): r is Run => r !== null);
}

function analyse(toks: readonly Tok[]): Run | null {
  const operands = toks.filter((t) => t.kind === 'num' || t.kind === 'var').length;
  const ops = toks.filter((t) => t.kind === 'op' || t.kind === 'eq').length;
  const fns = toks.filter((t) => t.kind === 'fn' || t.kind === 'root');
  // Not mathematics: a lone number or letter ("question 3", "find x").
  if (fns.length === 0 && (operands < 2 || ops === 0)) return null;
  const vars = new Set(toks.filter((t) => t.kind === 'var').map((t) => t.text));
  let degree: number | null = vars.size === 0 ? 0 : 1;
  let depth = 0;
  const groupHasVar: boolean[] = [];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i]!, next = toks[i + 1], after = toks[i + 2];
    if (t.kind === 'open') { depth++; groupHasVar.push(false); continue; }
    if (t.kind === 'close') {
      const had = groupHasVar.pop() ?? false;
      depth = Math.max(0, depth - 1);
      if (groupHasVar.length > 0 && had) groupHasVar[groupHasVar.length - 1] = true;
      // "(x + 1)(x - 2)" or "(x + 1)x": a product of two variable factors.
      if (had && (next?.kind === 'open' || next?.kind === 'var' || (next?.text === '*' && (after?.kind === 'open' || after?.kind === 'var')))) degree = null;
      continue;
    }
    if (t.kind === 'var') {
      if (groupHasVar.length > 0) groupHasVar[groupHasVar.length - 1] = true;
      if (next?.text === '^') {
        const e = after?.kind === 'num' && /^\d+$/.test(after.text) ? Number(after.text) : NaN;
        if (!Number.isFinite(e)) degree = null;
        else if (degree !== null) degree = Math.max(degree, e);
      }
      // "x(x + 1)", "x*x", "xy" written as "x y", "x*(x - 1)".
      if (next?.kind === 'var' || next?.kind === 'open' || (next?.text === '*' && (after?.kind === 'var' || after?.kind === 'open'))) degree = null;
    }
    // A variable in a denominator: "1/x", "3/(x + 1)".
    if (t.text === '/' && (next?.kind === 'var' || next?.kind === 'open')) {
      if (next.kind === 'var') degree = null;
      else {
        let d = 0;
        for (let j = i + 1; j < toks.length; j++) {
          if (toks[j]!.kind === 'open') d++;
          else if (toks[j]!.kind === 'close' && --d === 0) break;
          else if (toks[j]!.kind === 'var') { degree = null; break; }
        }
      }
    }
  }
  if (fns.some((f) => f.kind === 'root' || OTHER_FUNCTIONS.has(f.text)) && vars.size > 0) degree = null;
  const fraction = toks.some((t, i) => t.kind === 'num' && toks[i + 1]?.text === '/' && toks[i + 2]?.kind === 'num');
  return { equations: toks.filter((t) => t.kind === 'eq').length, vars, degree, trig: fns.some((f) => TRIG.has(f.text)), fraction };
}

function mathForms(text: string): QuestionForm[] {
  const runs = runsOf(tokenize(text));
  if (runs.length === 0) return [];
  const form = (name: string, phrase: string): QuestionForm[] => [{ subject: 'mathematics', form: name, phrase }];
  if (runs.some((r) => r.trig)) return form('trigonometry', 'trigonometry');
  if (runs.some((r) => r.degree === null)) return [];
  const vars = new Set(runs.flatMap((r) => [...r.vars]));
  const degree = Math.max(...runs.map((r) => r.degree!));
  const equations = runs.reduce((a, r) => a + r.equations, 0);
  if (vars.size === 0) return form('arithmetic', runs.some((r) => r.fraction) ? 'arithmetic fraction' : 'arithmetic');
  if (degree === 2 && vars.size === 1) return form('quadratic', 'quadratic');
  if (degree === 1 && equations > 0 && (vars.size === 1 || equations >= vars.size)) return form('linear-equation', 'linear equation');
  // Higher powers, several variables in one equation ("y = 2x + 3") and expressions such as "3x + 2x": no form.
  return [];
}

// ---------------------------------------------------------------- physics

const FORMULAS: readonly (readonly [RegExp, string, string])[] = [
  [/(?:^|[^a-z])f=m\*?a(?![a-z])/, 'newtons-second-law', 'force'],
  [/(?:^|[^a-z])(?:v=u\+a\*?t|s=u\*?t\+|v\^2=u\^2\+2\*?a\*?s|a=\(v-u\)\/t)(?![a-z])/, 'equation-of-motion', 'acceleration velocity'],
  [/(?:^|[^a-z])(?:v=i\*?r|i=v\/r|r=v\/i)(?![a-z])/, 'ohms-law', 'current voltage resistance'],
  [/(?:^|[^a-z])(?:ek|ke|e_k)=(?:1\/2|0\.5)\*?m\*?v\^2/, 'kinetic-energy', 'kinetic energy'],
  [/(?:^|[^a-z])(?:ep|pe|gpe|e_p)=m\*?g\*?h(?![a-z])/, 'potential-energy', 'potential energy'],
  [/(?:^|[^a-z])w=f\*?[ds](?![a-z])/, 'work-done', 'work energy'],
];
/** Units after a number. Case matters for single-letter units (N, J, V, A), so "a = 2" is not an ampere. */
const UNITS: readonly (readonly [RegExp, string])[] = [
  [/\d\s*m\s*\/\s*s\s*\^\s*2|\d\s*m\s*s\s*\^\s*-\s*2/, 'acceleration'],
  [/\d\s*m\s*\/\s*s(?!\s*\^)/, 'velocity'],
  [/\d\s*kg(?![A-Za-z])/, 'mass'],
  [/\d\s*N(?![A-Za-z])/, 'force'],
  [/\d\s*k?J(?![A-Za-z])/, 'joule'],
  [/\d\s*(?:Ω|ohms?(?![A-Za-z]))/, 'resistance'],
  [/\d\s*V(?![A-Za-z])/, 'voltage'],
  [/\d\s*A(?![A-Za-z])/, 'current'],
];

function physicsForms(text: string): QuestionForm[] {
  const t = mathText(text);
  const compact = t.toLowerCase().replace(/\s+/g, '');
  const formulas = FORMULAS.filter(([re]) => re.test(compact)).map(([, form, phrase]): QuestionForm => ({ subject: 'physics', form, phrase }));
  if (formulas.length > 0) return formulas;
  const units = UNITS.filter(([re]) => re.test(t)).map(([, phrase]) => phrase);
  return units.length === 0 ? [] : [{ subject: 'physics', form: 'units', phrase: units.join(' ') }];
}

/** The forms a question is written in, for the subject of the request. Mathematics and physics only. */
export function questionForms(text: string, subject: Subject): QuestionForm[] {
  if (typeof text !== 'string') return [];
  if (subject === 'mathematics') return mathForms(text);
  if (subject === 'physics') return physicsForms(text);
  return [];
}

// ---------------------------------------------------------------- resolution

type Pick = { readonly topicId: string } | 'tie' | null;

/** The single best topic for a phrase, a tie, or nothing. */
function pick(curriculum: Curriculum, phrase: string, subject: Subject): Pick {
  if (phrase.trim().length === 0) return null;
  const [first, second] = curriculum.identifyTopics(phrase, subject, 2);
  if (first === undefined) return null;
  return second !== undefined && second.score === first.score ? 'tie' : { topicId: first.topicId };
}

/** The topic of Agent 3's signal: its topic and subtopic only. A signal for another subject conflicts. */
function signalTopic(curriculum: Curriculum, signal: unknown, subject: Subject): Pick | 'conflict' {
  let s: { readonly subject: Subject };
  try { s = validateSolverSignal(signal); } catch { return null; }
  if (s.subject !== subject) return 'conflict';
  const r = signal as { readonly topic?: unknown; readonly subtopic?: unknown };
  const parts = [r.topic, r.subtopic].filter((p): p is string => typeof p === 'string' && p.length > 0 && p.length <= 200);
  return pick(curriculum, parts.join(' ').replace(/[-_]/g, ' '), subject);
}

/**
 * The curriculum topic of a question (see the top of this file). `solverSignal` is Agent 3's learning signal for the
 * same question, if the caller has it (named apart from the AbortSignal `signal` of the engine's other options); a
 * malformed signal is ignored.
 */
export function resolveQuestionTopic(curriculum: Curriculum, text: string, subject: Subject, options: { readonly solverSignal?: unknown } = {}): TopicResolution {
  if (typeof text !== 'string') throw invalid('question');
  const bounded = text.slice(0, LIMITS.noteChars);
  const found = (topicId: string, sources: readonly TopicSource[]): TopicResolution => ({ topicId, title: curriculum.topic(topicId)?.topic.title ?? null, sources, reason: 'matched' });
  const none = (reason: 'no-match' | 'ambiguous'): TopicResolution => ({ topicId: null, title: null, sources: [], reason });
  const byWords = curriculum.identifyTopics(bounded, subject, 1)[0];
  if (byWords !== undefined) return found(byWords.topicId, ['question-keywords']);
  if (subject === 'general') return none('no-match');
  const byForm = pick(curriculum, questionForms(bounded, subject).map((f) => f.phrase).join(' '), subject);
  const bySignal = options.solverSignal === undefined ? null : signalTopic(curriculum, options.solverSignal, subject);
  if (byForm === 'tie' || bySignal === 'tie' || bySignal === 'conflict') return none('ambiguous');
  if (byForm !== null && bySignal !== null) return byForm.topicId === bySignal.topicId ? found(byForm.topicId, ['question-form', 'solver-topic']) : none('ambiguous');
  if (byForm !== null) return found(byForm.topicId, ['question-form']);
  if (bySignal !== null) return found(bySignal.topicId, ['solver-topic']);
  return none('no-match');
}
