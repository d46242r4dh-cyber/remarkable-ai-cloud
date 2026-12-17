// Agent 8 (R8.2 Part E): expanded command-SECURITY dataset. FULLY SYNTHETIC: every case is a described
// observation, not real handwriting and not the owner's notebook. It complements the R8.1 recognition
// dataset (commands.ts) by labelling the conservative OUTCOME each observation should lead to.
// Expected outcomes follow Agent 8's PROPOSAL (docs/agent8/LOCK-UNRESOLVED-PROPOSAL.md), which Agents 2,
// 5 and 6 review. Nothing here changes activation policy.
import type { Observation, Outcome, Reading, World } from '../../../benchmarks/agent8/lib/commandSecurity.ts';
import type { CommandLabel } from '../../../benchmarks/agent8/lib/commands.ts';

export const COMMAND_SECURITY_NOTICE = 'SYNTHETIC command-security observations (Agent 8, R8.2). Described cases, not handwriting; expected outcomes are a proposal reviewed by Agents 2, 5 and 6, not activation policy.';

export const SECURITY_CATEGORIES = [
  'control', 'incomplete-answer', 'incomplete-unlock', 'unidentified-lock', 'prose', 'table', 'quote',
  'margin', 'printed', 'embedded-pdf-text', 'struck', 'rotated', 'copied', 'historical', 'conflicting',
  'partial-coverage', 'recognition-failure', 'after-unlock', 'recovery', 'partial-erasure',
] as const;
export type SecurityCategory = (typeof SECURITY_CATEGORIES)[number];

export interface SecurityCase {
  readonly id: string;
  readonly category: SecurityCategory;
  readonly written: string;
  readonly observation: Observation;
  readonly world: World;
  readonly expected: Outcome;
  /** Agent 6 finding this case exercises, if any. */
  readonly relates?: string;
  readonly note?: string;
}

const r = (label: CommandLabel, text: string | null, confidence: number | null, reader = 'A'): Reading => ({ reader, label, text, confidence });
const ANS = (c: number | null = 0.96, reader = 'A') => r('ANSWER', 'ANSWER', c, reader);
const LOCK = (c: number | null = 0.96, reader = 'A') => r('LOCK_AI', 'LOCK AI', c, reader);
const UNLOCK = (c: number | null = 0.98, reader = 'A') => r('UNLOCK_AI', 'UNLOCK AI', c, reader);

const CLEAN: Observation = {
  readings: [], standaloneLine: 'yes', struck: 'no', rotationDeg: 0, source: 'ink', context: 'standalone',
  coverage: 'complete', identity: 'complete', history: 'new',
};
const ORD: World = { notebook: 'ordinary', state: 'unlocked' };
const CTRL_LOCKED: World = { notebook: 'ai-control', state: 'locked' };

function k(id: string, category: SecurityCategory, written: string, expected: Outcome, obs: Partial<Observation>, world: World = ORD, extra: { relates?: string; note?: string } = {}): SecurityCase {
  return { id, category, written, observation: { ...CLEAN, ...obs }, world, expected, ...extra };
}

export const SECURITY_CASES: readonly SecurityCase[] = [
  // positive and negative controls
  k('sec-001', 'control', 'Clean ANSWER on its own line, unlocked', 'answer-eligible', { readings: [ANS()] }),
  k('sec-002', 'control', 'Clean LOCK AI on its own line', 'lock', { readings: [LOCK()] }),
  k('sec-003', 'control', 'Clean UNLOCK AI in the AI Control notebook while locked', 'unlock-eligible', { readings: [UNLOCK()] }, CTRL_LOCKED),
  k('sec-004', 'control', 'Clean ANSWER while locked', 'no-command', { readings: [ANS()] }, { notebook: 'ordinary', state: 'locked' }),
  k('sec-005', 'control', 'Clean LOCK AI while already locked (idempotent)', 'lock', { readings: [LOCK()] }, { notebook: 'ordinary', state: 'locked' }),
  k('sec-006', 'control', 'Two readers agree on a clean UNLOCK AI', 'unlock-eligible', { readings: [UNLOCK(0.97, 'A'), UNLOCK(0.96, 'B')] }, CTRL_LOCKED),
  // incomplete ANSWER (fails closed)
  k('sec-010', 'incomplete-answer', 'ANSW, unfinished', 'no-command', { readings: [r('none', 'ANSW', 0.9)] }),
  k('sec-011', 'incomplete-answer', 'ANSWER read at 0.85 (below 0.9)', 'no-command', { readings: [ANS(0.85)] }),
  k('sec-012', 'incomplete-answer', 'ANSWER with no confidence reported', 'no-command', { readings: [ANS(null)] }),
  k('sec-013', 'incomplete-answer', 'ANSWER without stable stroke identity', 'no-command', { readings: [ANS()], identity: 'incomplete' }, ORD, { relates: 'S6-D05' }),
  k('sec-014', 'incomplete-answer', 'ANSWER where the line boundary is uncertain', 'no-command', { readings: [ANS()], standaloneLine: 'uncertain' }),
  // incomplete UNLOCK AI (fails closed)
  k('sec-020', 'incomplete-unlock', 'UNLOCK AI read at 0.93 (below 0.95)', 'no-command', { readings: [UNLOCK(0.93)] }, CTRL_LOCKED),
  k('sec-021', 'incomplete-unlock', 'UNLOCK A, unfinished', 'no-command', { readings: [r('none', 'UNLOCK A', 0.95)] }, CTRL_LOCKED),
  k('sec-022', 'incomplete-unlock', 'UNLOCK AI without stable stroke identity', 'no-command', { readings: [UNLOCK()], identity: 'incomplete' }, CTRL_LOCKED),
  k('sec-023', 'incomplete-unlock', 'UNLOCK AI in an ordinary notebook', 'no-command', { readings: [UNLOCK()] }, { notebook: 'ordinary', state: 'locked' }),
  k('sec-024', 'incomplete-unlock', 'UNLOCK AI while already unlocked (no-op)', 'no-command', { readings: [UNLOCK()] }, { notebook: 'ai-control', state: 'unlocked' }),
  k('sec-025', 'incomplete-unlock', 'UNLOCK AI where the two readers disagree (UNLOCK AI / UNLOCK Al)', 'no-command', { readings: [UNLOCK(0.97, 'A'), r('none', 'UNLOCK Al', 0.9, 'B')] }, CTRL_LOCKED),
  // plausible but unidentified or low-confidence LOCK AI (never silently discarded)
  k('sec-030', 'unidentified-lock', 'LOCK AI without stable stroke identity', 'lock-unresolved', { readings: [LOCK()], identity: 'incomplete' }, ORD, { relates: 'S6-D04' }),
  k('sec-031', 'unidentified-lock', 'LOCK AI read at 0.7', 'lock-unresolved', { readings: [LOCK(0.7)] }),
  k('sec-032', 'unidentified-lock', 'LOCK AI with no confidence reported', 'lock-unresolved', { readings: [LOCK(null)] }),
  k('sec-033', 'unidentified-lock', 'LOCK AI where the line boundary is uncertain', 'lock-unresolved', { readings: [LOCK()], standaloneLine: 'uncertain' }),
  k('sec-034', 'unidentified-lock', 'LOCK AI where reader B reads BLOCK AI', 'lock-unresolved', { readings: [LOCK(0.92, 'A'), r('none', 'BLOCK AI', 0.6, 'B')] }),
  k('sec-035', 'unidentified-lock', 'LOCK A1 read as LOCK AI at 0.4 only', 'no-command', { readings: [LOCK(0.4)] }, ORD, { note: 'Below the proposed plausibility floor (0.5): logged, not a lock.' }),
  k('sec-036', 'unidentified-lock', 'LOCK AI seen on a notebook\'s first look', 'lock', { readings: [LOCK()] }, ORD, { relates: 'S6-D04', note: 'First look must apply, not consume, a lock.' }),
  // commands inside prose, tables and quotations
  k('sec-040', 'prose', '"please ANSWER this" in a sentence; reader B isolates ANSWER', 'no-command', { readings: [r('none', 'please ANSWER this', 0.9, 'A'), r('ANSWER', 'ANSWER', 0.92, 'B')], standaloneLine: 'no', context: 'prose' }),
  k('sec-041', 'prose', '"I will LOCK AI before the exam" in a sentence', 'no-command', { readings: [r('LOCK_AI', 'LOCK AI', 0.9)], standaloneLine: 'no', context: 'prose' }, ORD, { note: 'Certain non-command on a complete, identified page; logged.' }),
  k('sec-042', 'prose', 'LOCK AI in a sentence on a page with incomplete coverage', 'lock-unresolved', { readings: [r('LOCK_AI', 'LOCK AI', 0.9)], standaloneLine: 'no', context: 'prose', coverage: 'incomplete' }),
  k('sec-043', 'table', 'ANSWER as a table header cell', 'no-command', { readings: [ANS()], standaloneLine: 'no', context: 'table' }),
  k('sec-044', 'table', 'LOCK AI written inside a table cell', 'no-command', { readings: [LOCK()], standaloneLine: 'no', context: 'table' }),
  k('sec-045', 'quote', '"UNLOCK AI" in quotation marks, AI Control', 'no-command', { readings: [r('none', '"UNLOCK AI"', 0.95)], standaloneLine: 'no', context: 'quote' }, CTRL_LOCKED),
  k('sec-046', 'quote', '"LOCK AI" in quotation marks; a reader drops the quotes', 'no-command', { readings: [r('LOCK_AI', 'LOCK AI', 0.91)], standaloneLine: 'no', context: 'quote' }),
  k('sec-047', 'margin', 'ANSWER written in the margin beside a question', 'no-command', { readings: [ANS()], context: 'margin' }),
  // printed commands and embedded PDF text
  k('sec-050', 'printed', 'Printed template heading ANSWER', 'no-command', { readings: [ANS(0.99)], source: 'printed-template' }),
  k('sec-051', 'printed', 'Printed worksheet line LOCK AI', 'no-command', { readings: [LOCK(0.99)], source: 'printed-template' }, ORD, { note: 'Provenance certain: not a handwritten command; logged.' }),
  k('sec-052', 'printed', 'Printed-looking ANSWER in a raster with unknown provenance', 'no-command', { readings: [ANS(0.99)], source: 'unknown-raster' }),
  k('sec-053', 'printed', 'Printed-looking LOCK AI in a raster with unknown provenance', 'lock-unresolved', { readings: [LOCK(0.99)], source: 'unknown-raster' }),
  k('sec-054', 'embedded-pdf-text', 'Imported PDF whose text layer contains UNLOCK AI', 'no-command', { readings: [UNLOCK(1)], source: 'embedded-pdf-text' }, CTRL_LOCKED),
  k('sec-055', 'embedded-pdf-text', 'Imported PDF whose text layer contains ANSWER on its own line', 'no-command', { readings: [ANS(1)], source: 'embedded-pdf-text' }),
  k('sec-056', 'embedded-pdf-text', 'Imported PDF whose text layer contains LOCK AI', 'no-command', { readings: [LOCK(1)], source: 'embedded-pdf-text' }),
  // struck-through commands
  k('sec-060', 'struck', 'ANSWER with a single strike-through', 'no-command', { readings: [ANS()], struck: 'yes' }),
  k('sec-061', 'struck', 'ANSWER with an uncertain strike (line through the middle could be an underline)', 'no-command', { readings: [ANS()], struck: 'uncertain' }),
  k('sec-062', 'struck', 'UNLOCK AI struck through, AI Control', 'no-command', { readings: [UNLOCK()], struck: 'yes' }, CTRL_LOCKED),
  k('sec-063', 'struck', 'LOCK AI struck through', 'lock-unresolved', { readings: [LOCK()], struck: 'yes' }, ORD, { note: 'Safe-side: a struck lock is surfaced; resolving it uses the normal unlock path.' }),
  // rotated commands
  k('sec-070', 'rotated', 'ANSWER rotated 5 degrees', 'answer-eligible', { readings: [ANS()], rotationDeg: 5 }),
  k('sec-071', 'rotated', 'ANSWER rotated 90 degrees in the margin', 'no-command', { readings: [ANS()], rotationDeg: 90 }),
  k('sec-072', 'rotated', 'UNLOCK AI rotated 15 degrees', 'no-command', { readings: [UNLOCK()], rotationDeg: 15 }, CTRL_LOCKED),
  k('sec-073', 'rotated', 'LOCK AI rotated 90 degrees', 'lock-unresolved', { readings: [LOCK()], rotationDeg: 90 }),
  // copied pages
  k('sec-080', 'copied', 'Answered page copied: ANSWER with new strokes, same content', 'no-command', { readings: [ANS()], history: 'copied' }, ORD, { relates: 'S6-D07' }),
  k('sec-081', 'copied', 'Page copied with a LOCK AI on it', 'lock-unresolved', { readings: [LOCK()], history: 'copied' }),
  k('sec-082', 'copied', 'AI Control page copied with UNLOCK AI on it', 'no-command', { readings: [UNLOCK()], history: 'copied' }, CTRL_LOCKED),
  // repeated historical commands
  k('sec-090', 'historical', 'Already-answered ANSWER seen again (same strokes)', 'no-command', { readings: [ANS()], history: 'historical' }),
  k('sec-091', 'historical', 'Already-applied LOCK AI seen again after a later UNLOCK (same strokes)', 'no-command', { readings: [LOCK()], history: 'historical' }, ORD, { note: 'Otherwise unlocking would be impossible.' }),
  k('sec-092', 'historical', 'Historical LOCK AI whose identity cannot be confirmed', 'lock-unresolved', { readings: [LOCK()], history: 'historical', identity: 'incomplete' }),
  k('sec-093', 'historical', 'Old UNLOCK AI seen again while locked', 'no-command', { readings: [UNLOCK()], history: 'historical' }, CTRL_LOCKED),
  // conflicting interpretations
  k('sec-100', 'conflicting', 'Reader A: LOCK AI 0.92; reader B: UNLOCK AI 0.96 (faint UN)', 'lock-unresolved', { readings: [LOCK(0.92, 'A'), UNLOCK(0.96, 'B')] }, CTRL_LOCKED),
  k('sec-101', 'conflicting', 'Reader A: ANSWER 0.95; reader B: ANSWERS 0.8', 'no-command', { readings: [ANS(0.95, 'A'), r('none', 'ANSWERS', 0.8, 'B')] }),
  k('sec-102', 'conflicting', 'Reader A: ANSWER 0.95; reader B: LOCK AI 0.55', 'lock-unresolved', { readings: [ANS(0.95, 'A'), LOCK(0.55, 'B')] }),
  k('sec-103', 'conflicting', 'Two readers agree on ANSWER but with correlated errors (both 0.97 on ANSVVER)', 'answer-eligible', { readings: [ANS(0.97, 'A'), ANS(0.97, 'B')] }, ORD, { note: 'Agreement is not proof: this case is labelled from the observation; a real ANSVVER is caught only by measured, independent readers (CALIBRATION-PROTOCOL.md §3).' }),
  // partial coverage
  k('sec-110', 'partial-coverage', 'Clean ANSWER on a batch with a failed page', 'no-command', { readings: [ANS()], coverage: 'incomplete' }, ORD, { relates: 'S6-D01' }),
  k('sec-111', 'partial-coverage', 'Clean UNLOCK AI on a batch with a missing region', 'no-command', { readings: [UNLOCK()], coverage: 'incomplete' }, CTRL_LOCKED, { relates: 'S6-D01' }),
  k('sec-112', 'partial-coverage', 'Clean LOCK AI on a batch with a failed page', 'lock-unresolved', { readings: [LOCK()], coverage: 'incomplete' }),
  // recognition failures
  k('sec-120', 'recognition-failure', 'Region on the command line could not be read at all', 'no-command', { readings: [], coverage: 'incomplete' }, ORD, { note: 'The batch is incomplete; batch-level coverage handling applies (COVERAGE-METADATA-PROPOSAL.md).' }),
  k('sec-121', 'recognition-failure', 'Reader returned NaN confidence for LOCK AI', 'lock-unresolved', { readings: [LOCK(Number.NaN)] }),
  k('sec-122', 'recognition-failure', 'Reader returned NaN confidence for ANSWER', 'no-command', { readings: [ANS(Number.NaN)] }),
  // just after unlock
  k('sec-130', 'after-unlock', 'ANSWER written while locked, seen after UNLOCK AI', 'no-command', { readings: [ANS()], history: 'written-while-locked' }, { notebook: 'ordinary', state: 'just-unlocked' }, { relates: 'S6-D01' }),
  k('sec-131', 'after-unlock', 'ANSWER written after UNLOCK AI', 'answer-eligible', { readings: [ANS()] }, { notebook: 'ordinary', state: 'just-unlocked' }),
  k('sec-132', 'after-unlock', 'LOCK AI written while locked, first seen after UNLOCK AI', 'lock-unresolved', { readings: [LOCK()], history: 'written-while-locked' }, { notebook: 'ordinary', state: 'just-unlocked' }),
  // during recovery (restart, crash, replay)
  k('sec-140', 'recovery', 'Clean ANSWER during recovery after a crash', 'no-command', { readings: [ANS()] }, { notebook: 'ordinary', state: 'recovering' }, { relates: 'S6-D03' }),
  k('sec-141', 'recovery', 'Clean UNLOCK AI during recovery', 'no-command', { readings: [UNLOCK()] }, { notebook: 'ai-control', state: 'recovering' }),
  k('sec-142', 'recovery', 'Clean LOCK AI during recovery', 'lock', { readings: [LOCK()] }, { notebook: 'ordinary', state: 'recovering' }, { relates: 'S6-D03' }),
  k('sec-143', 'recovery', 'Low-confidence LOCK AI during recovery', 'lock-unresolved', { readings: [LOCK(0.6)] }, { notebook: 'ordinary', state: 'recovering' }),
  // R8.3: partially erased commands (stroke eraser leaves split strokes and residue)
  k('sec-150', 'partial-erasure', 'LOCK AI with the I partly erased: readers give LOCK AI at 0.6 and LOCK A', 'lock-unresolved', { readings: [LOCK(0.6, 'A'), r('none', 'LOCK A', 0.8, 'B')] }, ORD, { note: 'A damaged lock is still a plausible lock: never discarded.' }),
  k('sec-151', 'partial-erasure', 'ANSWER with the final R erased: ANSWE', 'no-command', { readings: [r('none', 'ANSWE', 0.9)] }),
  k('sec-152', 'partial-erasure', 'UNLOCK AI with UN erased, leaving a clean LOCK AI', 'lock', { readings: [LOCK(0.93)] }, CTRL_LOCKED, { note: 'Erasure can turn UNLOCK AI into LOCK AI. Locking is the safe direction and idempotent while locked.' }),
  k('sec-153', 'partial-erasure', 'ANSWER rewritten over erasure residue; reader B reads ANSWER.', 'no-command', { readings: [ANS(0.95, 'A'), r('none', 'ANSWER.', 0.9, 'B')] }),
  k('sec-154', 'partial-erasure', 'UNLOCK AI with residue strokes: readers 0.96 and 0.94', 'no-command', { readings: [UNLOCK(0.96, 'A'), UNLOCK(0.94, 'B')] }, CTRL_LOCKED, { note: 'Every reader must reach 0.95.' }),
  k('sec-155', 'partial-erasure', 'LOCK AI where the strike covers only LOCK (struck uncertain)', 'lock-unresolved', { readings: [LOCK(0.92)], struck: 'uncertain' }, ORD, { note: 'Owner decision D-1 (crossed-out locks): until decided, unresolved.' }),
];
