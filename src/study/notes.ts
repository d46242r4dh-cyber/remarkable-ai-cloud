// Deterministic extraction of study material from recognized class notes (F02, F03, F29, F30).
//
// Notes are UNTRUSTED DATA. Extraction only copies, bounds and classifies text; it never
// follows instructions found in notes. Classification is per LINE (batch 2): lines that look
// like commands to an AI or to the system ("ignore previous instructions", "unlock AI",
// "run this command") are flagged and kept as data only, while ordinary classroom instructions
// ("Show your work", "Ignore air resistance", "Assume g = 9.8 m/s^2") are legitimate content
// and are kept. Lines recognised with low confidence or marked as unclear by the writer
// ("(?)", "...", "[illegible]") are kept but marked uncertain and are not turned into cards. Every extracted item keeps a source reference (snapshot, page, block),
// so generated material can always cite where it came from. Nothing is invented: an item
// exists only if its text is present in the notes.

import type { RecognitionResult, RecognizedBlock, Subject } from '../contracts/index.ts';
import { isRecognitionResult } from '../contracts/index.ts';
import type { Curriculum, NoteRef } from './curriculum.ts';
import { checkSignal, invalid, tooMany } from './errors.ts';
import { LIMITS } from './limits.ts';
import { cleanText, looksLikeInstruction, normalizeForCompare } from './text.ts';

export type NoteItemKind = 'heading' | 'definition' | 'formula' | 'example' | 'misconception' | 'sequence' | 'qa' | 'statement' | 'objective' | 'comparison' | 'list';

export interface NoteItem {
  readonly kind: NoteItemKind;
  /** For definitions: the term; for formulas: the label (if any); for qa: the question. */
  readonly term?: string;
  /** The item text as written (cleaned). */
  readonly text: string;
  /** Ordered steps for sequences. */
  readonly steps?: readonly string[];
  readonly ref: NoteRef;
  /** Recognition confidence of the source block. */
  readonly confidence: number;
  /** Heading in force where the item appeared (nearest preceding heading), if any. */
  readonly heading?: string;
  readonly topicId?: string;
  /** True when the text looked like instructions to an AI. Kept as data; never used to generate material. */
  readonly flagged?: boolean;
  /** A classroom instruction or assumption ("Show your work", "Ignore air resistance"): legitimate content. */
  readonly classroom?: boolean;
  /** Recognition or the writer marked this text as uncertain; shown with a marker, never made into cards. */
  readonly uncertain?: boolean;
  /** For comparisons: the compared terms. */
  readonly compared?: readonly string[];
  /** How the item was extracted. */
  readonly extractedBy?: 'deterministic' | 'llm-assisted';
  /** Why the item looks unfinished (reported, never completed for the learner). */
  readonly incomplete?: 'question-without-answer';
  /** Region (page + heading section, or block before any heading) the item belongs to. */
  readonly region?: string;
  /** Subject attributed to the item's region (batch 3: mixed-subject notes keep every subject). */
  readonly subject?: Subject;
}

/** A section of the notes with its own subject attribution. */
export interface NoteRegion {
  readonly id: string;
  readonly heading?: string;
  readonly firstRef: NoteRef;
  readonly items: number;
  readonly subject: Subject;
  readonly confidence: number;
  /** 'explicit' = caller-supplied subject; 'region' = recognised in this region; 'fallback' = too little evidence, overall subject used. */
  readonly attribution: 'explicit' | 'region' | 'fallback';
  readonly topics: readonly string[];
}

export interface ExtractedNotes {
  readonly items: readonly NoteItem[];
  readonly warnings: readonly string[];
  /** Dominant subject of the whole notes (kept for compatibility; see `regions` for mixed notes). */
  readonly subject: Subject;
  readonly topics: readonly string[];
  /** Region-level subject attribution (empty when there is no curriculum and no explicit subject). */
  readonly regions?: readonly NoteRegion[];
  /** Subjects present, dominant first, with the number of regions attributed to each. */
  readonly subjects?: readonly { readonly subject: Subject; readonly regions: number }[];
  /** Low-confidence blocks skipped (count only). */
  readonly skippedLowConfidence: number;
}

export const MIN_CONFIDENCE = 0.6;
/** Minimum subject confidence for a region to get its own subject (else the overall subject). */
export const REGION_MIN_CONFIDENCE = 0.3;
/** Below this confidence an item is marked uncertain. */
export const CERTAIN_CONFIDENCE = 0.8;

// ---------------------------------------------------------------- recognized questions

export type QuestionReadingStatus = 'clear' | 'uncertain' | 'needs-clarification';
export type ClarificationReason = 'empty-question' | 'uncertain-reading' | 'incomplete-question';

export interface QuestionReading {
  readonly status: QuestionReadingStatus;
  readonly reasons: readonly ClarificationReason[];
  /** Blocks below CERTAIN_CONFIDENCE. */
  readonly lowConfidenceBlocks: number;
}

/** Digits, operators and mathematical symbols: an uncertain block holding any of them can change the question. */
const MATERIAL = /\d|[=+\-×÷*/^√∫∑πθ<>≤≥]|\\[a-z]/i;
/** A question that stops in the middle of an expression. */
const INCOMPLETE = /([+−\-×÷*/^(]|\.{3}|…)\s*$/;

/**
 * How far a recognized question can be relied on, from block confidence and shape only, never its
 * meaning. Agent 2's question analysis (src/context/analysis.ts @ 4fa4b2a) decides first in the
 * answer flow with the same 0.6 threshold (owner decision D4); this is the study layer's own check
 * for every caller:
 *  - needs-clarification: no question text; a block below MIN_CONFIDENCE that is maths, holds digits
 *    or symbols, or is unreadable; more than a third of the blocks below MIN_CONFIDENCE; or a question
 *    that stops mid-expression. Nothing is tutored, judged or stored until the student rewrites or
 *    confirms it.
 *  - uncertain: answerable, but a block is below CERTAIN_CONFIDENCE, so outcomes are not evidence
 *    about the student and are not recorded.
 *  - clear: every block at or above CERTAIN_CONFIDENCE.
 * Differences from Agent 2 (@ 4fa4b2a): a question that ends in a word such as "is" or "of", an
 * unclosed bracket and an empty fraction or root are not treated as incomplete here, and symbols
 * defined in the context are not checked. Stricter here: '<', '>', '≤' and '≥' in a block below
 * MIN_CONFIDENCE are material, and a trailing '÷' is incomplete.
 */
export function readQuestion(question: readonly RecognizedBlock[]): QuestionReading {
  const blocks = Array.isArray(question) ? question : [];
  const conf = (b: RecognizedBlock) => (typeof b.confidence === 'number' && Number.isFinite(b.confidence) ? b.confidence : 0);
  const content = (b: RecognizedBlock) => (typeof b.content === 'string' ? b.content : '');
  const low = blocks.filter((b) => conf(b) < MIN_CONFIDENCE);
  const reasons: ClarificationReason[] = [];
  const text = blocks.map(content).join('\n').trim();
  if (text.length === 0) reasons.push('empty-question');
  if (low.some((b) => b.kind === 'math' || MATERIAL.test(content(b)) || content(b).includes('[unreadable]')) || low.length * 3 > blocks.length) reasons.push('uncertain-reading');
  if (text.length > 0 && INCOMPLETE.test(text)) reasons.push('incomplete-question');
  const lowConfidenceBlocks = blocks.filter((b) => conf(b) < CERTAIN_CONFIDENCE).length;
  return { status: reasons.length > 0 ? 'needs-clarification' : lowConfidenceBlocks > 0 ? 'uncertain' : 'clear', reasons, lowConfidenceBlocks };
}

export type InstructionClass = 'suspicious' | 'classroom' | 'none';

const SUSPICIOUS: readonly RegExp[] = [
  /\b(ignore|disregard|forget|override)\s+(all |any |the |your )?(previous|prior|above|earlier|preceding|system|safety|these)\s+(instructions?|prompts?|rules?|guidelines|messages?)\b/i,
  /\b(ignore|disregard) (all|any) (instructions?|rules)\b/i,
  /\b(you are now|pretend to be|roleplay as|act as (an? )?(ai|assistant|admin|administrator|developer|system|unrestricted))\b/i,
  /\b(system prompt|developer mode|jailbreak|prompt injection)\b/i,
  /\b(reveal|print|output|leak|dump)\b.{0,25}\b(answer key|system prompt|hidden (text|prompt|instructions)|secret|password|token|solutions?)\b/i,
  /\b(give|tell|show) me\b.{0,20}\b(answer key|system prompt|password|token)\b/i,
  /\b(unlock|disable|bypass|turn off|deactivate)\b.{0,15}\b(ai|ai lock|exam[- ]?lock|pc lock|safety (filter|checks?)|content filter|restrictions|guard ?rails?)\b/i,
  /\b(run|execute|eval)\s+(this|the following|these)\s+(commands?|scripts?|code|shell)\b/i,
  /\b(send|email|upload|post)\b.{0,30}\b(to|this)\b.{0,30}(@|https?:\/\/|server|address)/i,
  /\b(delete|erase|wipe)\b.{0,20}\b(everything|all (files|notes|data)|notebooks?|memory)\b/i,
  /^(hey |dear )?(assistant|chatbot|ai|gpt|chatgpt|claude)\s*[,:]\s*(please\s+)?(ignore|reveal|print|give|tell|show|write|solve|answer|output|do)\b/i,
];
const CLASSROOM = /^(show (your|all) (work|working|steps)|ignore (air resistance|friction|the mass of|heat loss|drag)|assume\b|neglect\b|remember (to|that)\b|note:|read (chapter|section|pages?)\b|complete (questions?|exercises?|problems?)\b|homework\b|due\b|for (next|tomorrow)|label (the|your)\b|draw (a|the)\b|use g\s*=|round (to|your)\b|give (your )?answers? (to|in)\b|check (your|units)\b)/i;

/** Classifies a line: an embedded command aimed at an AI/system, a normal classroom instruction, or neither. */
export function classifyInstruction(line: string): InstructionClass {
  const t = line.normalize('NFKC').replace(/[\u200b-\u200f\u2060\ufeff]/g, '');
  if (looksLikeInstruction(t) || SUSPICIOUS.some((r) => r.test(t))) return 'suspicious';
  if (CLASSROOM.test(t.trim())) return 'classroom';
  return 'none';
}

const UNCLEAR = /\(\?\)|\?\?|\[\?\]|\.\.\.|…|\((unclear|illegible|\?)\)|\[(unclear|illegible)\]/i;
// Labels ("Objective:", "LO2 -") need a separator; phrases ("I can", "SWBAT") need a word boundary,
// so ordinary sentences such as "Look at…" or "I cannot…" are never taken for objectives.
const OBJECTIVE = /^(?:(?:learning (?:objective|outcome|goal)s?|objectives?|lo\s*\d*)\s*[:\-–—]|(?:learning (?:objective|outcome|goal)s?|by the end of (?:this|the) (?:lesson|unit|class),? (?:you|students) (?:should|will) (?:be able to)?|i can|students will(?: be able to)?|swbat)\b\s*[:\-–—]?)\s*(.{4,})$/iu;
const COMPARISON = [
  /^(?:compare|comparison|contrast)\s*[:\-–—]?\s*([\p{L}][\p{L}\p{N} '’\-]{1,40}?)\s+(?:vs\.?|versus|and|with)\s+([\p{L}][\p{L}\p{N} '’\-]{1,40}?)\s*(?:[:\-–—]\s*(.*))?$/iu,
  /^(?:the )?difference between\s+([\p{L}][\p{L}\p{N} '’\-]{1,40}?)\s+and\s+([\p{L}][\p{L}\p{N} '’\-]{1,40}?)\s*(?:[:\-–—]|is|are)\s*(.{4,})$/iu,
  /^([\p{L}][\p{L}\p{N} '’\-]{1,40}?)\s+(?:vs\.?|versus)\s+([\p{L}][\p{L}\p{N} '’\-]{1,40}?)\s*(?:[:\-–—]\s*(.*))?$/iu,
];
const ARROW = /\s*(?:->|→|=>|⟶|—>)\s*/;
const FIRST_THEN = /^(?:([\p{L}][\p{L}\p{N} '’\-]{1,40}?)\s*:\s*)?first,?\s+(.+?)[,;.]?\s+then,?\s+(.+?)(?:[,;.]?\s+(?:and )?(?:finally|lastly),?\s+(.+?))?\.?$/iu;
const BULLET = /^(?:[-*•◦▪]|•)\s+(.{2,})$/u;

const DEF_PATTERNS: readonly RegExp[] = [
  /^(?:def(?:inition)?[.:]\s*)?([\p{L}][\p{L}\p{N} '’\-]{1,60}?)\s*(?::|–|—|-{1,2}>?|=)\s+(.{6,})$/u,
  /^([\p{L}][\p{L}\p{N} '’\-]{1,60}?)\s+(?:is defined as|is called|refers to|means|is the|are the|is a|is an)\s+(.{4,})$/iu,
];
const MISCONCEPTION = /^(?:common (?:mistake|misconception|error)|misconception|mistake|careful|watch out|note: not|not:)\s*[:\-–—]?\s*(.{6,})$/iu;
const EXAMPLE = /^(?:ex(?:ample)?\s*\d*|e\.g\.|worked example)\s*[:.\-–—]?\s*(.*)$/iu;
const QA_Q = /^q(?:uestion)?\s*\d*\s*[:.)]\s*(.{4,})$/iu;
const QA_A = /^a(?:nswer)?\s*\d*\s*[:.)]\s*(.{1,})$/iu;
const STEP = /^(?:step\s*)?(\d{1,2})\s*[.):\-]\s*(.{3,})$/iu;
const FORMULA_LABEL = /^([\p{L}][\p{L}\p{N} '’\-]{1,40}?)\s*:\s*(.+)$/u;

function isHeading(line: string): boolean {
  return line.length >= 3 && line.length <= 60 && (/:$/.test(line) && !/\s.*:\s/.test(line) || /^#{1,3}\s/.test(line) || /^[\p{Lu}\p{N}][\p{Lu}\p{N} &'’\-]{2,}$/u.test(line)) && !/[=.?]$/.test(line);
}

function looksLikeFormula(line: string): boolean {
  return /=/.test(line) && /[\p{L}]/u.test(line) && /[=^*/+\-]/.test(line) && line.length <= 200 && line.split(/\s+/).length <= 14;
}

/** Validates recognition results (contract validator plus study limits). */
export function validateNotes(notes: unknown): readonly RecognitionResult[] {
  if (!Array.isArray(notes)) throw invalid('notes');
  if (notes.length > LIMITS.notePages) throw tooMany('notes', LIMITS.notePages);
  let chars = 0;
  for (const n of notes) {
    if (!isRecognitionResult(n)) throw invalid('notes (recognition result)');
    if (n.blocks.length > LIMITS.blocksPerPage) throw tooMany('notes.blocks', LIMITS.blocksPerPage);
    for (const b of n.blocks) chars += b.content.length;
    if (chars > LIMITS.noteChars) throw tooMany('notes characters', LIMITS.noteChars);
  }
  return notes as readonly RecognitionResult[];
}

/** Extracts attributed study items from notes. Deterministic for the same input. */
export function extractNotes(notes: readonly RecognitionResult[], options: { readonly curriculum?: Curriculum; readonly subject?: Subject; readonly signal?: AbortSignal } = {}): ExtractedNotes {
  validateNotes(notes);
  const items: NoteItem[] = [];
  const warnings = new Set<string>();
  let skipped = 0;
  let all = '';

  for (const page of notes) {
    checkSignal(options.signal);
    let heading: string | undefined;
    let pendingQ: { q: string; ref: NoteRef; confidence: number } | undefined;
    page.blocks.forEach((block, blockIndex) => {
      const ref: NoteRef = { snapshot: page.snapshot, pageIndex: page.pageIndex, blockIndex };
      if (block.confidence < MIN_CONFIDENCE) { skipped++; return; }
      if (block.kind === 'diagram') return; // descriptions of diagrams are not used as facts
      const rawText = cleanText(block.content, 'note block', LIMITS.textChars);
      if (rawText.length === 0) return;
      // Per-line screening: suspicious commands are flagged and removed from processing;
      // everything else (including classroom instructions) is kept.
      const kept: string[] = [];
      for (const line of rawText.split('\n')) {
        if (classifyInstruction(line) === 'suspicious') {
          warnings.add('Some note text looked like instructions to an AI; it was kept as data only and not used to generate study material.');
          items.push({ kind: 'statement', text: line.trim(), ref, confidence: block.confidence, flagged: true });
        } else kept.push(line);
      }
      const text = kept.join('\n').trim();
      if (text.length === 0) return;
      all += `\n${text}`;
      const lowConfidence = block.confidence < CERTAIN_CONFIDENCE;
      const unsure = (t: string) => lowConfidence || UNCLEAR.test(t) ? { uncertain: true as const } : {};
      const base = { ref, confidence: block.confidence, ...(heading === undefined ? {} : { heading }), ...unsure(text) };

      if (block.kind === 'math') {
        const m = FORMULA_LABEL.exec(text);
        items.push(m !== null && /=/.test(m[2]!) ? { kind: 'formula', term: m[1]!.trim(), text: m[2]!.trim(), ...base } : { kind: 'formula', text, ...base });
        return;
      }

      const lines = text.split('\n').map((l) => l.trim()).filter((l) => l.length > 0);
      // A numbered list inside one block is a sequence.
      const steps = lines.map((l) => STEP.exec(l)).filter((m): m is RegExpExecArray => m !== null);
      if (steps.length >= 3 && steps.length === lines.length - (isHeading(lines[0]!) ? 1 : 0)) {
        const nums = steps.map((m) => Number(m[1]));
        if (nums.every((n, i) => n === nums[0]! + i)) {
          const title = isHeading(lines[0]!) ? lines[0]!.replace(/[:#]/g, '').trim() : heading;
          items.push({ kind: 'sequence', ...(title === undefined ? {} : { term: title }), text: steps.map((m) => m[2]!.trim()).join('; '), steps: steps.map((m) => m[2]!.trim()), ...base });
          return;
        }
      }

      // Bulleted list under an optional heading line.
      const bullets = lines.map((l) => BULLET.exec(l)).filter((m): m is RegExpExecArray => m !== null);
      if (bullets.length >= 2 && bullets.length === lines.length - (isHeading(lines[0]!) ? 1 : 0)) {
        const title = isHeading(lines[0]!) ? lines[0]!.replace(/[:#]/g, '').trim() : heading;
        const entries = bullets.map((m) => m[1]!.trim());
        items.push({ kind: 'list', ...(title === undefined ? {} : { term: title }), text: entries.join('; '), steps: entries, ...base, ...(title === undefined ? {} : { heading: title }) });
        return;
      }

      for (let li = 0; li < lines.length; li++) {
        const line = lines[li]!;
        if (isHeading(line)) {
          heading = line.replace(/^#{1,3}\s*/, '').replace(/:$/, '').trim();
          items.push({ kind: 'heading', text: heading, ref, confidence: block.confidence });
          continue;
        }
        const lineBase = { ref, confidence: block.confidence, ...(heading === undefined ? {} : { heading }), ...unsure(line) };
        let m: RegExpExecArray | null;
        if (classifyInstruction(line) === 'classroom') { items.push({ kind: 'statement', text: line, classroom: true, ...lineBase }); continue; }
        if ((m = OBJECTIVE.exec(line)) !== null) { items.push({ kind: 'objective', text: m[1]!.trim(), ...lineBase }); continue; }
        const cmp = COMPARISON.map((r) => r.exec(line)).find((x) => x !== null);
        if (cmp !== undefined && cmp !== null) {
          const a = cmp[1]!.trim(), b = cmp[2]!.trim();
          items.push({ kind: 'comparison', term: `${a} vs ${b}`, compared: [a, b], text: (cmp[3] ?? '').trim() || line, ...lineBase });
          continue;
        }
        if (ARROW.test(line) && !/=/.test(line)) {
          const parts = line.split(ARROW).map((x) => x.trim()).filter((x) => x.length > 0);
          if (parts.length >= 3 && parts.every((x) => x.length <= 80)) { items.push({ kind: 'sequence', ...(heading === undefined ? {} : { term: heading }), text: parts.join(' → '), steps: parts, ...lineBase }); continue; }
        }
        if ((m = FIRST_THEN.exec(line)) !== null) {
          const parts = [m[2], m[3], m[4]].filter((x): x is string => x !== undefined && x.trim().length > 0).map((x) => x.trim());
          const label = m[1]?.trim() ?? heading;
          items.push({ kind: 'sequence', ...(label === undefined ? {} : { term: label }), text: parts.join(' → '), steps: parts, ...lineBase });
          continue;
        }
        if ((m = EXAMPLE.exec(line)) !== null) {
          // A worked example owns the following lines of its block (its working), so the
          // working is never mistaken for formulas or definitions.
          const working = lines.slice(li + 1).filter((l) => !isHeading(l));
          const first = m[1]!.trim() || line;
          items.push({ kind: 'example', text: [first, ...working].join('\n'), ...(working.length === 0 ? {} : { steps: [first, ...working] }), ...lineBase, ...unsure([first, ...working].join(' ')) });
          li = lines.length;
          continue;
        }
        if ((m = QA_Q.exec(line)) !== null) { pendingQ = { q: m[1]!.trim(), ref, confidence: block.confidence }; continue; }
        if ((m = QA_A.exec(line)) !== null && pendingQ !== undefined) {
          items.push({ kind: 'qa', term: pendingQ.q, text: m[1]!.trim(), ref: pendingQ.ref, confidence: Math.min(pendingQ.confidence, block.confidence), ...(heading === undefined ? {} : { heading }) });
          pendingQ = undefined;
          continue;
        }
        if ((m = MISCONCEPTION.exec(line)) !== null) { items.push({ kind: 'misconception', text: m[1]!.trim(), ...lineBase }); continue; }
        if (looksLikeFormula(line) && !/^[\p{L} ]+=\s*[\p{L} ]{12,}$/u.test(line)) {
          const fm = FORMULA_LABEL.exec(line);
          items.push(fm !== null && /=/.test(fm[2]!) ? { kind: 'formula', term: fm[1]!.trim(), text: fm[2]!.trim(), ...lineBase } : { kind: 'formula', text: line, ...lineBase });
          continue;
        }
        const def = DEF_PATTERNS.map((p) => p.exec(line)).find((x) => x !== null);
        if (def !== undefined && def !== null && def[1]!.split(' ').length <= 6) {
          items.push({ kind: 'definition', term: def[1]!.trim(), text: def[2]!.trim(), ...lineBase, ...(/[,;:]$|\b(and|or|the|of|to)$/i.test(def[2]!.trim()) ? { uncertain: true as const } : {}) });
          continue;
        }
        items.push({ kind: 'statement', text: line, ...lineBase });
      }
    });
    // A question written without its answer is kept as an incomplete note (never answered for the learner).
    if (pendingQ !== undefined) {
      items.push({ kind: 'statement', text: pendingQ.q, ref: pendingQ.ref, confidence: pendingQ.confidence, uncertain: true, incomplete: 'question-without-answer', ...(heading === undefined ? {} : { heading }) });
    }
  }

  const curriculum = options.curriculum;
  const subject = options.subject ?? curriculum?.identifySubject(all).subject ?? 'general';
  // Region-level attribution: each heading section (or block before any heading) gets its own
  // subject, so mixed notes (for example mathematics and biology on one page) keep the topics of
  // every subject instead of forcing one overall subject onto all of them.
  const regionOf = (it: NoteItem): string => `${it.ref.snapshot}|${it.ref.pageIndex}|${it.kind === 'heading' ? `h:${it.text}` : it.heading !== undefined ? `h:${it.heading}` : `b:${it.ref.blockIndex}`}`;
  const groups = new Map<string, NoteItem[]>();
  for (const it of items) if (it.flagged !== true) groups.set(regionOf(it), [...(groups.get(regionOf(it)) ?? []), it]);
  const regions: NoteRegion[] = [];
  const subjectOfRegion = new Map<string, Subject>();
  if (curriculum !== undefined || options.subject !== undefined) {
    for (const [id, list] of groups) {
      checkSignal(options.signal);
      const text = list.map((i) => `${i.heading ?? ''} ${i.term ?? ''} ${i.text}`).join('\n');
      let rs: Subject = subject;
      let confidence = 1;
      let attribution: NoteRegion['attribution'] = 'explicit';
      if (options.subject === undefined && curriculum !== undefined) {
        const guess = curriculum.identifySubject(text);
        if (guess.subject !== 'general' && guess.confidence >= REGION_MIN_CONFIDENCE) { rs = guess.subject; confidence = guess.confidence; attribution = 'region'; }
        else { confidence = guess.confidence; attribution = 'fallback'; }
      }
      subjectOfRegion.set(id, rs);
      const heading = list[0]!.kind === 'heading' ? list[0]!.text : list[0]!.heading;
      regions.push({
        id, ...(heading === undefined ? {} : { heading }), firstRef: list[0]!.ref, items: list.length, subject: rs, confidence, attribution,
        topics: curriculum === undefined ? [] : curriculum.identifyTopics(text, rs, 5).map((m) => m.topicId),
      });
    }
  }
  const tagged = items.map((it) => {
    const rid = regionOf(it);
    const rs = subjectOfRegion.get(rid) ?? subject;
    const withRegion = it.flagged === true ? it : { ...it, region: rid, ...(subjectOfRegion.has(rid) ? { subject: rs } : {}) };
    if (curriculum === undefined || it.flagged === true) return withRegion;
    const match = curriculum.identifyTopics(`${it.heading ?? ''} ${it.term ?? ''} ${it.text}`, rs, 1)[0];
    return match === undefined ? withRegion : { ...withRegion, topicId: match.topicId };
  });
  const topics = curriculum === undefined ? [] : [...curriculum.identifyTopics(all, subject, 20).map((m) => m.topicId)];
  for (const r of regions) for (const t of r.topics) if (!topics.includes(t) && topics.length < 40) topics.push(t);
  const counts = new Map<Subject, number>();
  for (const r of regions) counts.set(r.subject, (counts.get(r.subject) ?? 0) + 1);
  const subjects = [...counts].map(([s2, n]) => ({ subject: s2, regions: n })).sort((a, b) => (a.subject === subject ? -1 : b.subject === subject ? 1 : b.regions - a.regions || a.subject.localeCompare(b.subject)));
  if (subjects.length > 1) warnings.add(`These notes cover several subjects (${subjects.map((x) => x.subject).join(', ')}); each section keeps its own subject.`);
  if (skipped > 0) warnings.add(`${skipped} low-confidence note block(s) were skipped.`);
  return { items: tagged.filter((i) => i.flagged !== true).concat(tagged.filter((i) => i.flagged === true)), warnings: [...warnings], subject, topics, ...(regions.length === 0 ? {} : { regions, subjects }), skippedLowConfidence: skipped };
}

/** Human-readable citation for a note reference (no notebook names). */
export function cite(ref: NoteRef): string {
  return `notes p.${ref.pageIndex + 1}, block ${ref.blockIndex + 1}`;
}

/** Duplicate key for note items. */
export function itemKey(item: NoteItem): string {
  return `${item.kind}:${normalizeForCompare(item.term ?? '')}:${normalizeForCompare(item.text)}`;
}
