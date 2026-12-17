// Shared contract (owner: Agent 2). Types plus a strict runtime validator.
import type { NotebookHandle, SnapshotRef } from './device.ts';

export interface BBox { readonly x: number; readonly y: number; readonly width: number; readonly height: number }

export type BlockKind = 'text' | 'math' | 'diagram';

export interface RecognizedBlock {
  readonly kind: BlockKind;
  /** Plain text for 'text', LaTeX for 'math', a short description for 'diagram'. UNTRUSTED. */
  readonly content: string;
  readonly confidence: number;         // 0..1
  readonly bbox: BBox;
}

export interface RecognitionResult {
  readonly snapshot: SnapshotRef;
  readonly pageIndex: number;
  readonly blocks: readonly RecognizedBlock[];
}

export type ActivationKind = 'ANSWER' | 'LOCK_AI' | 'UNLOCK_AI';

export interface ActivationEvent {
  readonly kind: ActivationKind;
  readonly notebook: NotebookHandle;
  readonly snapshot: SnapshotRef;
  readonly pageIndex: number;
  readonly bbox: BBox;
  readonly confidence: number;
  /** Stable ledger key (notebook, page, stroke geometry hash): one response per command, ever. */
  readonly ledgerKey: string;
}

const BLOCK_KINDS: readonly string[] = ['text', 'math', 'diagram'];
const ACTIVATION_KINDS: readonly string[] = ['ANSWER', 'LOCK_AI', 'UNLOCK_AI'];

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function exactKeys(v: Record<string, unknown>, keys: readonly string[]): boolean {
  const k = Object.keys(v);
  return k.length === keys.length && k.every((x) => keys.includes(x));
}
function isUnit(v: unknown): v is number { return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1; }
function isIndex(v: unknown): v is number { return Number.isSafeInteger(v) && (v as number) >= 0; }
function isText(v: unknown, max: number): v is string { return typeof v === 'string' && v.length > 0 && v.length <= max; }

export function isBBox(v: unknown): v is BBox {
  return isRecord(v) && exactKeys(v, ['x', 'y', 'width', 'height']) &&
    [v.x, v.y, v.width, v.height].every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0);
}

export function isRecognitionResult(v: unknown): v is RecognitionResult {
  if (!isRecord(v) || !exactKeys(v, ['snapshot', 'pageIndex', 'blocks'])) return false;
  if (!isText(v.snapshot, 128) || !isIndex(v.pageIndex) || !Array.isArray(v.blocks) || v.blocks.length > 10_000) return false;
  return v.blocks.every((b: unknown) => isRecord(b) && exactKeys(b, ['kind', 'content', 'confidence', 'bbox']) &&
    BLOCK_KINDS.includes(b.kind as string) && typeof b.content === 'string' && (b.content as string).length <= 100_000 &&
    isUnit(b.confidence) && isBBox(b.bbox));
}

export function isActivationEvent(v: unknown): v is ActivationEvent {
  return isRecord(v) && exactKeys(v, ['kind', 'notebook', 'snapshot', 'pageIndex', 'bbox', 'confidence', 'ledgerKey']) &&
    ACTIVATION_KINDS.includes(v.kind as string) && isText(v.notebook, 128) && isText(v.snapshot, 128) &&
    isIndex(v.pageIndex) && isBBox(v.bbox) && isUnit(v.confidence) && isText(v.ledgerKey, 256);
}
