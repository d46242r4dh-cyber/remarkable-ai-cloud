// Agent 8 (R8.7): engine results to ReadingLines. Pure. Every engine output is UNTRUSTED and parsed strictly.
//   - Word engines (MyScript text JIIX words, Windows ink GetTextCandidates per word): textLine().
//   - LaTeX engines (MyScript maths LaTeX export, a dedicated maths model): mathLine().
// Confidence is never invented: a candidate carries `score` only when its engine produces real probabilities
// (`scored`), and never the 0.5 placeholder that the E3b helper must send today. Nothing is corrected or chosen.
import { layout, unknownCommands } from '../lib/latex.ts';
import { meaningKey, prepareMath } from '../lib/mathMeaning.ts';
import { READING_LIMITS, type BBox, type ReadingCandidate, type ReadingLine } from './pageReading.ts';

export interface WordResult { readonly label: string; readonly candidates?: readonly string[] }
export interface LatexResult { readonly latex: string; readonly score?: number }
export interface Refusal { readonly content: string; readonly reason: string }
export interface Converted { readonly line: ReadingLine; readonly refused: readonly Refusal[] }

/** Agent 2's helper protocol limit for one candidate (HELPER_LIMITS.maxContentChars). */
export const MAX_CANDIDATE_CHARS = 2_000;
export const DEFAULT_MAX_CANDIDATES = 5;
/** Symbols engines print for ink they could not read. */
const UNREAD = /[�□]/;
/** Commands no handwriting produces. A reading containing one is refused, never shown or rendered. */
const UNSAFE = /\\(?:href|url|include|includegraphics|input|write|immediate|openout|read|catcode|def|edef|gdef|let|newcommand|renewcommand|providecommand|csname|expandafter|html[A-Za-z]*|special)(?![A-Za-z])/;

const unreadLine = (kind: ReadingLine['kind'], bbox: BBox, extra: Partial<ReadingLine> = {}): ReadingLine =>
  ({ kind, bbox, candidates: [], excluded: { unrecognized: 1 }, ...extra });

/**
 * Words in reading order to a text line. A word's first candidate is its label (the engine's best reading). Separator
 * words (" ", "\n", "") are skipped; an unreadable word becomes an empty list, which Agent 2 shows as [unreadable].
 * Line alternatives swap one word for its second candidate, first words first, up to `maxCandidates` lines in all.
 */
export function textLine(words: readonly WordResult[], bbox: BBox, opts: { readonly struck?: boolean; readonly maxCandidates?: number } = {}): Converted {
  const refused: Refusal[] = [];
  const lists: string[][] = [];
  for (const w of words) {
    if (typeof w.label !== 'string') { lists.push([]); continue; }
    if (w.label.trim() === '' && (w.candidates ?? []).length === 0) continue; // separator
    const all = [w.label, ...(w.candidates ?? []).filter((c) => typeof c === 'string' && c !== w.label)];
    const kept = all.filter((c) => c.trim() !== '' && !UNREAD.test(c) && c.length <= READING_LIMITS.wordChars);
    for (const c of all) if (!kept.includes(c) && c.trim() !== '') refused.push({ content: c.slice(0, 40), reason: c.length > READING_LIMITS.wordChars ? 'word too long' : 'unread symbol' });
    lists.push(kept[0] === w.label ? kept.slice(0, READING_LIMITS.wordCandidates) : []);
  }
  if (lists.length > READING_LIMITS.words) return { line: unreadLine('text', bbox, opts.struck === true ? { struck: true } : {}), refused: [{ content: '', reason: 'too many words' }] };
  const top = lists.map((l) => l[0] ?? '').filter((w) => w !== '');
  const candidates: ReadingCandidate[] = [];
  if (top.length > 0) {
    candidates.push({ content: top.join(' ') });
    const max = opts.maxCandidates ?? DEFAULT_MAX_CANDIDATES;
    for (let i = 0; i < lists.length && candidates.length < max; i++) {
      if ((lists[i]!.length) < 2) continue;
      const alt = lists.map((l, j) => (j === i ? l[1]! : l[0] ?? '')).filter((w) => w !== '').join(' ');
      if (!candidates.some((c) => c.content === alt)) candidates.push({ content: alt });
    }
  }
  const unread = lists.filter((l) => l.length === 0).length;
  const line: ReadingLine = {
    kind: 'text', bbox, candidates: candidates.filter((c) => c.content.length <= READING_LIMITS.chars), words: lists,
    ...(opts.struck === true ? { struck: true } : {}),
    ...(top.length === 0 ? { excluded: { unrecognized: Math.max(1, unread) } } : {}),
  };
  return { line, refused };
}

/**
 * LaTeX candidates to a maths line. Unicode scripts are written out (2ˣ is delivered as 2^{x}: Agent 2's NFKC key would
 * fold it into 2x). Refused, with the reason: empty, too long, unparseable, an unread symbol, an unsafe command. Unknown
 * but harmless notation is kept; the review marks it as not checkable. Duplicates (same expression) are merged.
 * With no candidate left the line is unread: Agent 2 shows [unreadable] and asks; nothing is guessed.
 */
export function mathLine(results: readonly LatexResult[], bbox: BBox, opts: { readonly scored: boolean; readonly maxCandidates?: number }): Converted {
  const refused: Refusal[] = [];
  const candidates: ReadingCandidate[] = [];
  const keys = new Set<string>();
  for (const r of results) {
    const raw = typeof r.latex === 'string' ? r.latex.trim() : '';
    const refuse = (reason: string) => { refused.push({ content: raw.slice(0, 80), reason }); };
    if (raw === '') { refuse('empty'); continue; }
    if (raw.length > MAX_CANDIDATE_CHARS) { refuse('too long'); continue; }
    if (UNREAD.test(raw)) { refuse('unread symbol'); continue; }
    if (UNSAFE.test(raw)) { refuse('unsafe command'); continue; }
    const content = prepareMath(raw);
    if (layout(content) === null) { refuse('not parseable'); continue; }
    if (opts.scored && r.score !== undefined && !(typeof r.score === 'number' && Number.isFinite(r.score) && r.score >= 0 && r.score <= 1)) { refuse('invalid score'); continue; }
    const key = meaningKey(content);
    if (keys.has(key)) continue;
    keys.add(key);
    candidates.push(opts.scored && r.score !== undefined ? { content, score: r.score } : { content });
    if (candidates.length >= (opts.maxCandidates ?? DEFAULT_MAX_CANDIDATES)) break;
  }
  return { line: candidates.length === 0 ? unreadLine('math', bbox) : { kind: 'math', bbox, candidates }, refused };
}

/** Notation in a delivered maths reading that the meaning checks cannot read (kept, flagged in the review). */
export const uncheckedNotation = (latex: string): string[] => unknownCommands(latex);

/**
 * Words from the text subset of MyScript's JIIX export (type "Text": words[] with label and candidates). The JIIX
 * field names are third-party knowledge [3P], to be confirmed in acceptance stage A; any other shape returns null
 * (the line is then unread), never a guess. Other JIIX fields are ignored.
 */
export function jiixWords(jiix: unknown): WordResult[] | null {
  if (typeof jiix !== 'object' || jiix === null || Array.isArray(jiix)) return null;
  const o = jiix as Record<string, unknown>;
  if (o.type !== 'Text' || !Array.isArray(o.words) || o.words.length > 4 * READING_LIMITS.words) return null;
  const out: WordResult[] = [];
  for (const w of o.words as unknown[]) {
    if (typeof w !== 'object' || w === null || Array.isArray(w)) return null;
    const { label, candidates } = w as Record<string, unknown>;
    if (typeof label !== 'string') return null;
    if (candidates !== undefined && !(Array.isArray(candidates) && candidates.length <= 64 && candidates.every((c) => typeof c === 'string'))) return null;
    out.push(candidates === undefined ? { label } : { label, candidates: candidates as string[] });
  }
  return out;
}
