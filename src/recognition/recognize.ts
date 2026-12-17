// Runs a recognition provider safely: validates the output against the shared contract,
// cleans untrusted text, orders blocks for reading, flags low-confidence blocks and fails
// closed on any provider error or malformed output (SPECIFICATION §4.3, ARCHITECTURE §2.6).
import type { NotebookPage, RecognitionResult, RecognizedBlock } from '../contracts/index.ts';
import { isRecognitionResult } from '../contracts/index.ts';
import type { RecognitionProvider, RecognitionProviderInfo } from './provider.ts';

export interface RecognitionOptions {
  /** Blocks below this confidence are kept but flagged as uncertain. */
  readonly lowConfidence?: number;
  /** Upper bound on blocks per page (defensive limit). */
  readonly maxBlocks?: number;
  /** Upper bound on characters per block. Longer blocks are rejected, not truncated. */
  readonly maxBlockChars?: number;
}

export type RecognitionFailure = 'cancelled' | 'provider-error' | 'invalid-output' | 'cloud-provider-refused';

export type RecognitionOutcome =
  | {
    readonly status: 'ok' | 'empty';
    readonly result: RecognitionResult;
    readonly provider: RecognitionProviderInfo;
    /** Indexes into result.blocks whose confidence is below the threshold. */
    readonly uncertain: readonly number[];
  }
  | { readonly status: 'failed'; readonly reason: RecognitionFailure; readonly provider: RecognitionProviderInfo };

export const DEFAULT_LOW_CONFIDENCE = 0.6;
const BLOCK_KEYS: readonly string[] = ['kind', 'content', 'confidence', 'bbox'];

// Control characters (except tab and newline), bidi overrides and zero-width characters
// are removed: they can hide text from a reader or disguise a command.
const UNSAFE_CHARS = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f​-‏‪-‮⁠-⁤⁦-⁩﻿]/g;

export function cleanRecognizedText(text: string): string {
  return text.replace(/\r\n?/g, '\n').replace(UNSAFE_CHARS, '').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim();
}

/** Reading order: top to bottom by line band, then left to right. */
export function readingOrder(blocks: readonly RecognizedBlock[]): RecognizedBlock[] {
  return [...blocks].sort((a, b) => {
    const band = Math.min(a.bbox.height, b.bbox.height) / 2;
    const ay = a.bbox.y + a.bbox.height / 2;
    const by = b.bbox.y + b.bbox.height / 2;
    if (Math.abs(ay - by) > band) return ay - by;
    return a.bbox.x - b.bbox.x;
  });
}

/** How far (page units) a block's box may reach past the page's right or bottom edge (strokes at the edge; D1). */
export const PAGE_EDGE_TOLERANCE = 4;

export async function recognizePage(
  provider: RecognitionProvider,
  page: NotebookPage,
  signal: AbortSignal,
  options: RecognitionOptions = {},
): Promise<RecognitionOutcome> {
  const info = provider.info;
  if (!info.local) return { status: 'failed', reason: 'cloud-provider-refused', provider: info };
  if (signal.aborted) return { status: 'failed', reason: 'cancelled', provider: info };
  let raw: unknown;
  try {
    raw = await provider.recognize(page, signal);
  } catch {
    // Raw provider error text is never propagated (it may echo notebook content).
    return { status: 'failed', reason: signal.aborted ? 'cancelled' : 'provider-error', provider: info };
  }
  if (signal.aborted) return { status: 'failed', reason: 'cancelled', provider: info };

  const maxBlocks = options.maxBlocks ?? 2_000;
  const maxChars = options.maxBlockChars ?? 4_000;
  if (!Array.isArray(raw) || raw.length > maxBlocks) return { status: 'failed', reason: 'invalid-output', provider: info };

  const blocks: RecognizedBlock[] = [];
  for (const b of raw as unknown[]) {
    if (typeof b !== 'object' || b === null || !Object.keys(b).every((k) => BLOCK_KEYS.includes(k))) {
      return { status: 'failed', reason: 'invalid-output', provider: info };
    }
    const { kind, content, confidence, bbox } = b as Record<string, unknown>;
    if (typeof content !== 'string' || content.length > maxChars) return { status: 'failed', reason: 'invalid-output', provider: info };
    const cleaned = cleanRecognizedText(content);
    if (cleaned.length === 0) continue; // nothing legible: dropped, never guessed
    blocks.push({ kind, content: cleaned, confidence, bbox } as RecognizedBlock);
  }
  const result: RecognitionResult = { snapshot: page.snapshot, pageIndex: page.pageIndex, blocks: readingOrder(blocks) };
  // The shared validator is the final gate (exact keys, kinds, confidence range, boxes).
  if (!isRecognitionResult(result)) return { status: 'failed', reason: 'invalid-output', provider: info };
  // Boxes must lie on the page (with a small tolerance for strokes at the edge).
  const tol = PAGE_EDGE_TOLERANCE;
  if (!result.blocks.every((x) => x.bbox.x + x.bbox.width <= page.width + tol && x.bbox.y + x.bbox.height <= page.height + tol)) {
    return { status: 'failed', reason: 'invalid-output', provider: info };
  }
  const threshold = options.lowConfidence ?? DEFAULT_LOW_CONFIDENCE;
  const uncertain = result.blocks.flatMap((x, i) => (x.confidence < threshold ? [i] : []));
  return { status: result.blocks.length === 0 ? 'empty' : 'ok', result, provider: info, uncertain };
}
