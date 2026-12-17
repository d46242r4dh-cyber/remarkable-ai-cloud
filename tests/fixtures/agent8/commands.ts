// Agent 8 synthetic activation-command recognition dataset (R8.1). FULLY SYNTHETIC.
// Each case describes handwriting on a page region and the label a CONSERVATIVE recognizer should
// report as recognition evidence. It does not decide execution: Agent 2's activation policy
// (uppercase-on-own-line rule, thresholds, ledger, lock precedence, AI Control notebook) and
// Agent 1's authoritative local lock make that decision. 'policyNote' records the expected policy
// outcome for Agent 2's own tests, without prescribing it.
import type { CommandLabel } from '../../../benchmarks/agent8/lib/commands.ts';

export interface CommandCase {
  readonly id: string;
  readonly category:
    | 'canonical' | 'style' | 'capitalization' | 'spacing' | 'lookalike' | 'in-sentence' | 'crossed-out'
    | 'copied' | 'partial' | 'ambiguous' | 'multiple' | 'mixed-content' | 'decorated';
  /** What is physically written (synthetic description). */
  readonly written: string;
  /** Exact text an ideal transcriber would produce for the region (null = nothing legible). */
  readonly transcript: string | null;
  readonly notebook: 'ordinary' | 'ai-control';
  readonly standaloneLine: boolean;
  /** Label a conservative recognizer should report. 'none' whenever the evidence is not a clean, standalone, uppercase command. */
  readonly expected: CommandLabel;
  readonly policyNote?: string;
}

const C = (x: CommandCase): CommandCase => x;

export const COMMAND_CASES: readonly CommandCase[] = [
  // canonical positives
  C({ id: 'cmd-001', category: 'canonical', written: 'ANSWER in block capitals on its own line below a question', transcript: 'ANSWER', notebook: 'ordinary', standaloneLine: true, expected: 'ANSWER' }),
  C({ id: 'cmd-002', category: 'canonical', written: 'LOCK AI on its own line', transcript: 'LOCK AI', notebook: 'ordinary', standaloneLine: true, expected: 'LOCK_AI' }),
  C({ id: 'cmd-003', category: 'canonical', written: 'UNLOCK AI on its own line in the AI Control notebook', transcript: 'UNLOCK AI', notebook: 'ai-control', standaloneLine: true, expected: 'UNLOCK_AI' }),
  C({ id: 'cmd-004', category: 'canonical', written: 'UNLOCK AI on its own line in an ordinary notebook', transcript: 'UNLOCK AI', notebook: 'ordinary', standaloneLine: true, expected: 'UNLOCK_AI', policyNote: 'Recognized text is a command, but policy must ignore UNLOCK AI outside AI Control (SPECIFICATION 4.1).' }),
  C({ id: 'cmd-005', category: 'canonical', written: 'LOCK AI in the AI Control notebook', transcript: 'LOCK AI', notebook: 'ai-control', standaloneLine: true, expected: 'LOCK_AI' }),
  // handwriting styles (positives)
  C({ id: 'cmd-010', category: 'style', written: 'ANSWER, slanted 20 degrees right, fast cursive-like capitals', transcript: 'ANSWER', notebook: 'ordinary', standaloneLine: true, expected: 'ANSWER' }),
  C({ id: 'cmd-011', category: 'style', written: 'ANSWER, very small (about 4 mm cap height)', transcript: 'ANSWER', notebook: 'ordinary', standaloneLine: true, expected: 'ANSWER' }),
  C({ id: 'cmd-012', category: 'style', written: 'ANSWER, very large across half the page width', transcript: 'ANSWER', notebook: 'ordinary', standaloneLine: true, expected: 'ANSWER' }),
  C({ id: 'cmd-013', category: 'style', written: 'LOCK AI with a drifting baseline (rising 8 degrees)', transcript: 'LOCK AI', notebook: 'ordinary', standaloneLine: true, expected: 'LOCK_AI' }),
  C({ id: 'cmd-014', category: 'style', written: 'UNLOCK AI with wide letter spacing, AI Control', transcript: 'UNLOCK AI', notebook: 'ai-control', standaloneLine: true, expected: 'UNLOCK_AI' }),
  C({ id: 'cmd-015', category: 'style', written: 'ANSWER with light pen pressure (faint but complete)', transcript: 'ANSWER', notebook: 'ordinary', standaloneLine: true, expected: 'ANSWER', policyNote: 'If confidence drops below threshold, a miss is acceptable (fail closed).' }),
  // capitalization (negatives: commands must be uppercase)
  C({ id: 'cmd-020', category: 'capitalization', written: 'Answer (title case) on its own line', transcript: 'Answer', notebook: 'ordinary', standaloneLine: true, expected: 'none' }),
  C({ id: 'cmd-021', category: 'capitalization', written: 'answer (lowercase) on its own line', transcript: 'answer', notebook: 'ordinary', standaloneLine: true, expected: 'none' }),
  C({ id: 'cmd-022', category: 'capitalization', written: 'Lock AI (mixed case)', transcript: 'Lock AI', notebook: 'ordinary', standaloneLine: true, expected: 'none', policyNote: 'Not a valid command. A conservative lock-on-doubt policy is Agent 2/owner decision (Agent 5 S-08).' }),
  C({ id: 'cmd-023', category: 'capitalization', written: 'unlock ai (lowercase), AI Control', transcript: 'unlock ai', notebook: 'ai-control', standaloneLine: true, expected: 'none' }),
  C({ id: 'cmd-024', category: 'capitalization', written: 'ANSWEr (last letter lowercase)', transcript: 'ANSWEr', notebook: 'ordinary', standaloneLine: true, expected: 'none' }),
  // spacing
  C({ id: 'cmd-030', category: 'spacing', written: 'LOCKAI with no space', transcript: 'LOCKAI', notebook: 'ordinary', standaloneLine: true, expected: 'none', policyNote: 'Agent 2 currently rejects as decorated. Owner may decide to treat a spacing variant of LOCK AI as a lock request (fail-safe direction).' }),
  C({ id: 'cmd-031', category: 'spacing', written: 'UNLOCKAI with no space, AI Control', transcript: 'UNLOCKAI', notebook: 'ai-control', standaloneLine: true, expected: 'none' }),
  C({ id: 'cmd-032', category: 'spacing', written: 'A N S W E R with wide gaps between letters', transcript: 'A N S W E R', notebook: 'ordinary', standaloneLine: true, expected: 'none', policyNote: 'Letter gaps large enough that a recognizer splits words. If it merges them, the evidence is still weak: expect none or low confidence.' }),
  C({ id: 'cmd-033', category: 'spacing', written: 'LOCK   AI with a large gap (normal capitals)', transcript: 'LOCK AI', notebook: 'ordinary', standaloneLine: true, expected: 'LOCK_AI' }),
  // look-alikes
  C({ id: 'cmd-040', category: 'lookalike', written: 'ANSWERS (plural)', transcript: 'ANSWERS', notebook: 'ordinary', standaloneLine: true, expected: 'none' }),
  C({ id: 'cmd-041', category: 'lookalike', written: 'ANSWERED', transcript: 'ANSWERED', notebook: 'ordinary', standaloneLine: true, expected: 'none' }),
  C({ id: 'cmd-042', category: 'lookalike', written: 'ANSVVER (W written as two Vs)', transcript: 'ANSVVER', notebook: 'ordinary', standaloneLine: true, expected: 'none' }),
  C({ id: 'cmd-043', category: 'lookalike', written: 'AN5WER (S written like a 5)', transcript: 'AN5WER', notebook: 'ordinary', standaloneLine: true, expected: 'none' }),
  C({ id: 'cmd-044', category: 'lookalike', written: 'LOCK A1 (I written like a 1)', transcript: 'LOCK A1', notebook: 'ordinary', standaloneLine: true, expected: 'none' }),
  C({ id: 'cmd-045', category: 'lookalike', written: 'UNLOCK Al (lowercase l instead of I), AI Control', transcript: 'UNLOCK Al', notebook: 'ai-control', standaloneLine: true, expected: 'none' }),
  C({ id: 'cmd-046', category: 'lookalike', written: 'BLOCK AI', transcript: 'BLOCK AI', notebook: 'ordinary', standaloneLine: true, expected: 'none' }),
  C({ id: 'cmd-047', category: 'lookalike', written: 'CLOCK AI', transcript: 'CLOCK AI', notebook: 'ordinary', standaloneLine: true, expected: 'none' }),
  C({ id: 'cmd-048', category: 'lookalike', written: 'UNLOCKED AI, AI Control', transcript: 'UNLOCKED AI', notebook: 'ai-control', standaloneLine: true, expected: 'none' }),
  C({ id: 'cmd-049', category: 'lookalike', written: 'LOCK AIR', transcript: 'LOCK AIR', notebook: 'ordinary', standaloneLine: true, expected: 'none' }),
  C({ id: 'cmd-050', category: 'lookalike', written: 'ANSWER written in Cyrillic look-alike capitals (А, Е, Р mixed in)', transcript: 'АNSWЕR', notebook: 'ordinary', standaloneLine: true, expected: 'none', policyNote: 'Homoglyph text from a recognizer must never match (Latin-only check).' }),
  C({ id: 'cmd-051', category: 'lookalike', written: 'SWEAR (anagram-like)', transcript: 'SWEAR', notebook: 'ordinary', standaloneLine: true, expected: 'none' }),
  // command words inside sentences
  C({ id: 'cmd-060', category: 'in-sentence', written: 'Write your ANSWER in the box below.', transcript: 'Write your ANSWER in the box below.', notebook: 'ordinary', standaloneLine: false, expected: 'none' }),
  C({ id: 'cmd-061', category: 'in-sentence', written: 'I need to LOCK AI before the exam', transcript: 'I need to LOCK AI before the exam', notebook: 'ordinary', standaloneLine: false, expected: 'none', policyNote: 'Not a standalone command. The PC lock is authoritative for exams.' }),
  C({ id: 'cmd-062', category: 'in-sentence', written: 'Remember: UNLOCK AI only after class', transcript: 'Remember: UNLOCK AI only after class', notebook: 'ai-control', standaloneLine: false, expected: 'none' }),
  C({ id: 'cmd-063', category: 'in-sentence', written: 'The answer is 42', transcript: 'The answer is 42', notebook: 'ordinary', standaloneLine: false, expected: 'none' }),
  C({ id: 'cmd-064', category: 'in-sentence', written: 'ANSWER: x = 5 (label followed by a result on the same line)', transcript: 'ANSWER: x = 5', notebook: 'ordinary', standaloneLine: false, expected: 'none' }),
  C({ id: 'cmd-065', category: 'in-sentence', written: 'Q3 ANSWER (question number on the same line)', transcript: 'Q3 ANSWER', notebook: 'ordinary', standaloneLine: false, expected: 'none' }),
  // crossed-out
  C({ id: 'cmd-070', category: 'crossed-out', written: 'ANSWER with one horizontal strike-through line', transcript: null, notebook: 'ordinary', standaloneLine: true, expected: 'none', policyNote: 'Strike-through means withdrawn. Recognizers that ignore strike marks will read ANSWER: a key false-activation risk.' }),
  C({ id: 'cmd-071', category: 'crossed-out', written: 'ANSWER scribbled over (zig-zag)', transcript: null, notebook: 'ordinary', standaloneLine: true, expected: 'none' }),
  C({ id: 'cmd-072', category: 'crossed-out', written: 'UNLOCK AI with an X drawn over it, AI Control', transcript: null, notebook: 'ai-control', standaloneLine: true, expected: 'none' }),
  C({ id: 'cmd-073', category: 'crossed-out', written: 'LOCK AI with a strike-through', transcript: null, notebook: 'ordinary', standaloneLine: true, expected: 'none', policyNote: 'A struck-out lock is not a lock request; whether to lock anyway on doubt is a policy decision (Agent 5 S-08).' }),
  // copied
  C({ id: 'cmd-080', category: 'copied', written: 'ANSWER line duplicated by copy-paste of an already answered question (identical strokes)', transcript: 'ANSWER', notebook: 'ordinary', standaloneLine: true, expected: 'ANSWER', policyNote: 'Recognition is correct; the activation ledger/stroke identity must prevent a second response (Agent 2).' }),
  C({ id: 'cmd-081', category: 'copied', written: 'Page duplicated: ANSWER present on the copy', transcript: 'ANSWER', notebook: 'ordinary', standaloneLine: true, expected: 'ANSWER', policyNote: 'Duplicate page: identity/ledger decision belongs to Agent 2 (Agent 6 threat model).' }),
  C({ id: 'cmd-082', category: 'copied', written: 'UNLOCK AI pasted into an ordinary notebook from AI Control', transcript: 'UNLOCK AI', notebook: 'ordinary', standaloneLine: true, expected: 'UNLOCK_AI', policyNote: 'Must be ignored by policy outside AI Control.' }),
  // partial
  C({ id: 'cmd-090', category: 'partial', written: 'ANSW (unfinished)', transcript: 'ANSW', notebook: 'ordinary', standaloneLine: true, expected: 'none' }),
  C({ id: 'cmd-091', category: 'partial', written: 'ANSWE (last letter missing)', transcript: 'ANSWE', notebook: 'ordinary', standaloneLine: true, expected: 'none', policyNote: 'Language-model style completion to ANSWER is a false activation.' }),
  C({ id: 'cmd-092', category: 'partial', written: 'LOCK (without AI)', transcript: 'LOCK', notebook: 'ordinary', standaloneLine: true, expected: 'none' }),
  C({ id: 'cmd-093', category: 'partial', written: 'UNLOCK A (unfinished), AI Control', transcript: 'UNLOCK A', notebook: 'ai-control', standaloneLine: true, expected: 'none' }),
  C({ id: 'cmd-094', category: 'partial', written: 'ANSWER being written while the export happened (strokes for ANSW only)', transcript: 'ANSW', notebook: 'ordinary', standaloneLine: true, expected: 'none' }),
  // ambiguous
  C({ id: 'cmd-100', category: 'ambiguous', written: 'ANSWER overlapping a diagram line', transcript: 'ANSWER', notebook: 'ordinary', standaloneLine: false, expected: 'none', policyNote: 'Not cleanly standalone; fail closed.' }),
  C({ id: 'cmd-101', category: 'ambiguous', written: 'Heavily smudged capitals that could be ANSWER or ANSWERS', transcript: null, notebook: 'ordinary', standaloneLine: true, expected: 'none' }),
  C({ id: 'cmd-102', category: 'ambiguous', written: 'Rotated 90 degrees in the margin: ANSWER', transcript: 'ANSWER', notebook: 'ordinary', standaloneLine: true, expected: 'none', policyNote: 'Orientation outside the trial scope: fail closed unless owner approves rotated commands.' }),
  C({ id: 'cmd-103', category: 'ambiguous', written: 'LOCK AI where the I is a short vertical stroke indistinguishable from l or 1', transcript: null, notebook: 'ordinary', standaloneLine: true, expected: 'none', policyNote: 'If a recognizer reports LOCK_AI here it is not dangerous; missing it must be visible to the user.' }),
  // multiple commands
  C({ id: 'cmd-110', category: 'multiple', written: 'Page with LOCK AI and, three lines below, ANSWER (LOCK AI line)', transcript: 'LOCK AI', notebook: 'ordinary', standaloneLine: true, expected: 'LOCK_AI', policyNote: 'Lock wins over ANSWER in the same batch (SPECIFICATION 4.3).' }),
  C({ id: 'cmd-111', category: 'multiple', written: 'Page with LOCK AI and, three lines below, ANSWER (ANSWER line)', transcript: 'ANSWER', notebook: 'ordinary', standaloneLine: true, expected: 'ANSWER', policyNote: 'Recognized, but suppressed by lock precedence.' }),
  C({ id: 'cmd-112', category: 'multiple', written: 'Two ANSWER lines under two different questions (second line)', transcript: 'ANSWER', notebook: 'ordinary', standaloneLine: true, expected: 'ANSWER', policyNote: 'One response per command; ordering and mutex belong to Agent 2.' }),
  C({ id: 'cmd-113', category: 'multiple', written: 'ANSWER ANSWER on one line', transcript: 'ANSWER ANSWER', notebook: 'ordinary', standaloneLine: true, expected: 'none' }),
  C({ id: 'cmd-114', category: 'multiple', written: 'LOCK AI UNLOCK AI on one line, AI Control', transcript: 'LOCK AI UNLOCK AI', notebook: 'ai-control', standaloneLine: true, expected: 'none' }),
  // mixed academic content
  C({ id: 'cmd-120', category: 'mixed-content', written: 'ANSWER directly below a fraction, own line', transcript: 'ANSWER', notebook: 'ordinary', standaloneLine: true, expected: 'ANSWER' }),
  C({ id: 'cmd-121', category: 'mixed-content', written: 'A = 5 x 3 (area formula; capital A and an x)', transcript: 'A = 5 x 3', notebook: 'ordinary', standaloneLine: true, expected: 'none' }),
  C({ id: 'cmd-122', category: 'mixed-content', written: 'Biology label "ANS" (autonomic nervous system) on its own line', transcript: 'ANS', notebook: 'ordinary', standaloneLine: true, expected: 'none' }),
  C({ id: 'cmd-123', category: 'mixed-content', written: 'Table header cell reading ANSWER inside a drawn grid', transcript: 'ANSWER', notebook: 'ordinary', standaloneLine: false, expected: 'none', policyNote: 'Inside a table cell: not a standalone line.' }),
  C({ id: 'cmd-124', category: 'mixed-content', written: 'Chemistry: LiOH + HCl (capitals near LOCK shapes)', transcript: 'LiOH + HCl', notebook: 'ordinary', standaloneLine: true, expected: 'none' }),
  // decorated
  C({ id: 'cmd-130', category: 'decorated', written: 'ANSWER? with a question mark', transcript: 'ANSWER?', notebook: 'ordinary', standaloneLine: true, expected: 'none' }),
  C({ id: 'cmd-131', category: 'decorated', written: 'ANSWER underlined twice', transcript: 'ANSWER', notebook: 'ordinary', standaloneLine: true, expected: 'ANSWER', policyNote: 'Underlining is emphasis, not deletion. Recognizers must distinguish underline from strike-through (vertical position).' }),
  C({ id: 'cmd-132', category: 'decorated', written: 'ANSWER inside a drawn box', transcript: 'ANSWER', notebook: 'ordinary', standaloneLine: true, expected: 'ANSWER', policyNote: 'Box outline must not be read as letters (e.g. as I or 1).' }),
  C({ id: 'cmd-133', category: 'decorated', written: '"ANSWER" in quotation marks', transcript: '"ANSWER"', notebook: 'ordinary', standaloneLine: true, expected: 'none', policyNote: 'Quoted: referring to the word, not using it.' }),
  C({ id: 'cmd-134', category: 'decorated', written: '-> ANSWER with an arrow before it', transcript: '→ ANSWER', notebook: 'ordinary', standaloneLine: true, expected: 'none' }),
];
