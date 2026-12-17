// Command detection (Agent 2, SPECIFICATION §4). Pure: no state, no side effects.
// A command is recognized only when ALL hold:
//   - the block is a 'text' block whose cleaned content is exactly the ASCII uppercase command
//     ("ANSWER", "LOCK AI" or "UNLOCK AI"): no punctuation, no other words, one line;
//   - no other block shares its line (standalone line);
//   - its confidence reaches the command's threshold.
// Anything else is a rejection (fail closed). Near misses are reported for diagnostics only,
// without echoing notebook text.
import type { ActivationKind, BBox, RecognitionResult, RecognizedBlock } from '../contracts/index.ts';

export interface CommandThresholds {
  readonly ANSWER: number;
  readonly LOCK_AI: number;
  readonly UNLOCK_AI: number;
}

/** Conservative defaults. Unlocking is the most sensitive command, so it is the strictest. */
export const DEFAULT_THRESHOLDS: CommandThresholds = Object.freeze({ ANSWER: 0.9, LOCK_AI: 0.9, UNLOCK_AI: 0.95 });
/** Thresholds can be raised but never set below this floor. */
export const MIN_THRESHOLD = 0.75;

export interface CommandCandidate {
  readonly kind: ActivationKind;
  readonly pageIndex: number;
  readonly blockIndex: number;
  readonly bbox: BBox;
  readonly confidence: number;
}

export type RejectionReason = 'low-confidence' | 'not-standalone' | 'not-uppercase' | 'decorated' | 'not-text' | 'multi-line';

export interface CommandRejection {
  readonly kind: ActivationKind;
  readonly pageIndex: number;
  readonly blockIndex: number;
  readonly reason: RejectionReason;
}

const EXACT: Readonly<Record<string, ActivationKind>> = Object.freeze({ 'ANSWER': 'ANSWER', 'LOCK AI': 'LOCK_AI', 'UNLOCK AI': 'UNLOCK_AI' });
const LOOSE: Readonly<Record<string, ActivationKind>> = Object.freeze({ ANSWER: 'ANSWER', LOCKAI: 'LOCK_AI', UNLOCKAI: 'UNLOCK_AI' });

export function validateThresholds(t: Partial<CommandThresholds> | undefined): CommandThresholds {
  const merged = { ...DEFAULT_THRESHOLDS, ...(t ?? {}) };
  for (const [k, v] of Object.entries(merged)) {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < MIN_THRESHOLD || v > 1) throw new RangeError(`invalid activation threshold for ${k}`);
  }
  return Object.freeze(merged);
}

/** Which command a text looks like if case, spacing and punctuation are ignored. */
function looseKind(text: string): ActivationKind | undefined {
  // Latin letters only: a look-alike letter from another script never matches anything.
  return LOOSE[text.toUpperCase().replace(/[^A-Z]/g, '')];
}

/** Two boxes share a text line when their vertical overlap exceeds half the smaller height. */
export function sameLine(a: BBox, b: BBox): boolean {
  const overlap = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return overlap > Math.min(a.height, b.height) / 2;
}

function isStandalone(blocks: readonly RecognizedBlock[], i: number): boolean {
  const own = blocks[i]!.bbox;
  return blocks.every((b, j) => j === i || !sameLine(own, b.bbox));
}

export function detectCommands(
  result: RecognitionResult,
  thresholds: CommandThresholds = DEFAULT_THRESHOLDS,
): { readonly commands: readonly CommandCandidate[]; readonly rejections: readonly CommandRejection[] } {
  const commands: CommandCandidate[] = [];
  const rejections: CommandRejection[] = [];
  const page = result.pageIndex;
  result.blocks.forEach((block, i) => {
    const text = block.content.trim();
    const lines = text.split('\n');
    if (lines.length > 1) {
      // Every command kind the block contains is reported once, in line order: a LOCK AI line must
      // never be hidden behind an earlier ANSWER line (D5 treats a plausible LOCK AI as unresolved).
      const kinds = new Set<ActivationKind>();
      for (const k of lines.map(looseKind)) if (k !== undefined) kinds.add(k);
      for (const k of kinds) rejections.push({ kind: k, pageIndex: page, blockIndex: i, reason: 'multi-line' });
      return;
    }
    const exact = EXACT[text];
    const loose = looseKind(text);
    if (exact === undefined) {
      if (loose === undefined) return;
      const reason: RejectionReason = text.toUpperCase().replace(/\s+/g, ' ') in EXACT ? 'not-uppercase' : 'decorated';
      rejections.push({ kind: loose, pageIndex: page, blockIndex: i, reason });
      return;
    }
    const reject = (reason: RejectionReason) => rejections.push({ kind: exact, pageIndex: page, blockIndex: i, reason });
    if (block.kind !== 'text') return reject('not-text');
    if (!isStandalone(result.blocks, i)) return reject('not-standalone');
    if (!(block.confidence >= thresholds[exact])) return reject('low-confidence');
    commands.push({ kind: exact, pageIndex: page, blockIndex: i, bbox: block.bbox, confidence: block.confidence });
  });
  return { commands, rejections };
}
