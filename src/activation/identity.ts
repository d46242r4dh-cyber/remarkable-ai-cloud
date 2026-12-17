// Stable activation identity (Agent 2, P1b). Answers the question "is this the same handwritten
// command I have already seen?" across restarts, page insertion, deletion and reordering, and
// recognition variation. Rules:
//   - a notebook needs a STABLE key from a trusted source (Agent 1); NotebookHandle is run-local
//     and is never used as identity. No stable key: nothing is activated (fail closed).
//   - preferred: the command's own vector strokes (page-relative coordinates do not change when a
//     page moves, and do not depend on the recognizer). Each stroke is claimed once; a command
//     sharing any claimed stroke is the same command (absorbs recognition box jitter).
//   - fallback: a stable page key from a trusted source plus a coarse position cell, with the
//     neighbouring cells checked (absorbs small box jitter).
//   - neither available: no identity, no activation.
import type { ActivationKind, BBox, NotebookHandle, SnapshotRef, Stroke } from '../contracts/index.ts';
import { sha256Hex } from './sha256.ts';

/**
 * Trusted identity information, implemented by Agent 1 from tablet metadata (for example, a
 * keyed hash of the document and page identifiers). Never derived from notebook content.
 * Proposed for promotion to src/contracts/ (docs/agent2/CONTRACT-PROPOSALS.md, P-2).
 */
export interface IdentitySource {
  /** Opaque key that stays the same for a notebook across restarts and exports, or null if unknown. */
  notebookKey(notebook: NotebookHandle): Promise<string | null>;
  /** Opaque key that follows a page when pages are inserted, deleted or reordered, or null. */
  pageKey(notebook: NotebookHandle, snapshot: SnapshotRef, pageIndex: number): Promise<string | null>;
}

const KEY_FORMAT = /^[A-Za-z0-9_-]{8,128}$/;
/** Accepts only well-formed opaque keys; anything else counts as unknown. */
export function validKey(k: unknown): k is string { return typeof k === 'string' && KEY_FORMAT.test(k); }

/** Identity source with no information: everything fails closed. */
export const NO_IDENTITY: IdentitySource = Object.freeze({ notebookKey: async () => null, pageKey: async () => null });

export const CELL_SIZE = 48;
const STROKE_MARGIN = 8;

/** Hash of one stroke's geometry (rounded coordinates; pressure ignored). */
export function strokeHash(s: Stroke): string {
  return sha256Hex(s.points.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).join(' '));
}

/**
 * Translation-invariant hash of one stroke's shape (points relative to the first point, rounded).
 * The same physical stroke keeps this hash when a box is moved with the lasso tool, or when a page
 * is copied, so a moved or copied old command is recognised as already claimed. Strokes too small
 * to be distinctive (fewer than MIN_SHAPE_POINTS points, or under 3 px across) have no shape hash:
 * their claims fall back to the positional hash, so that tiny marks never suppress unrelated commands.
 */
export const MIN_SHAPE_POINTS = 4;
export function shapeHash(s: Stroke): string | null {
  if (s.points.length < MIN_SHAPE_POINTS) return null;
  const x0 = s.points[0]!.x, y0 = s.points[0]!.y;
  let w = 0, h = 0;
  for (const p of s.points) { w = Math.max(w, Math.abs(p.x - x0)); h = Math.max(h, Math.abs(p.y - y0)); }
  if (Math.max(w, h) < 3) return null;
  return 'shp-' + sha256Hex(s.points.map((p) => `${Math.round(p.x - x0)},${Math.round(p.y - y0)}`).join(' '));
}
/** Claim identity of a stroke: its shape hash when distinctive, otherwise its positional hash. */
export function strokeClaimId(s: Stroke): string { return shapeHash(s) ?? strokeHash(s); }

/** Strokes whose centre lies inside the box (with a small margin). */
export function strokesInBox(bbox: BBox, strokes: readonly Stroke[]): Stroke[] {
  return strokes.filter((s) => {
    if (s.points.length === 0) return false;
    const cx = s.points.reduce((a, p) => a + p.x, 0) / s.points.length;
    const cy = s.points.reduce((a, p) => a + p.y, 0) / s.points.length;
    return cx >= bbox.x - STROKE_MARGIN && cx <= bbox.x + bbox.width + STROKE_MARGIN && cy >= bbox.y - STROKE_MARGIN && cy <= bbox.y + bbox.height + STROKE_MARGIN;
  });
}

export type CommandIdentity =
  | { readonly mode: 'strokes'; readonly key: string; readonly strokes: readonly string[] }
  | { readonly mode: 'page-cell'; readonly key: string; readonly cells: readonly string[]; readonly ownCell: string };

/**
 * Every identity a command can be recognised by (P1c hardening). `primary` names the ledger entry;
 * a command counts as already seen if ANY of its identities is claimed, and a processed command
 * claims ALL of them. This closes the gap where a command baselined through one identity (strokes)
 * was later seen through another (page cell, in an export without strokes) and activated.
 */
export interface CommandIdentities {
  readonly primary: CommandIdentity;
  readonly strokes: Extract<CommandIdentity, { mode: 'strokes' }> | null;
  readonly cell: Extract<CommandIdentity, { mode: 'page-cell' }> | null;
}

export function commandIdentities(notebookKey: string, kind: ActivationKind, bbox: BBox, strokes: readonly Stroke[] | undefined, pageKey: string | null): CommandIdentities | null {
  const s = commandIdentity(notebookKey, kind, bbox, strokes, null);
  const c = validKey(pageKey) ? commandIdentity(notebookKey, kind, bbox, undefined, pageKey) : null;
  const sId = s !== null && s.mode === 'strokes' ? s : null;
  const cId = c !== null && c.mode === 'page-cell' ? c : null;
  const primary = sId ?? cId;
  return primary === null ? null : { primary, strokes: sId, cell: cId };
}

/**
 * Identity of one command. `strokes` are the page's vector strokes (if exported), `pageKey`
 * the trusted stable page key (if any). Returns null when identity cannot be established.
 */
export function commandIdentity(notebookKey: string, kind: ActivationKind, bbox: BBox, strokes: readonly Stroke[] | undefined, pageKey: string | null): CommandIdentity | null {
  if (!validKey(notebookKey)) return null;
  if (strokes !== undefined && strokes.length > 0) {
    const inBox = strokesInBox(bbox, strokes);
    const own = inBox.map(strokeHash).sort();
    if (own.length > 0) {
      // The ledger key is positional; the claims are shape-based (they survive moves and copies).
      return { mode: 'strokes', key: 'act-v2-' + sha256Hex(JSON.stringify([notebookKey, kind, own])), strokes: [...new Set(inBox.map(strokeClaimId))].sort() };
    }
    // Strokes exist but none lies under the recognized command: recognizer and export disagree.
    // Fall through to the page key only if there is one; otherwise fail closed.
  }
  if (!validKey(pageKey)) return null;
  const cx = Math.floor((bbox.x + bbox.width / 2) / CELL_SIZE);
  const cy = Math.floor((bbox.y + bbox.height / 2) / CELL_SIZE);
  const cell = (x: number, y: number) => 'cel-' + sha256Hex(JSON.stringify([notebookKey, pageKey, kind, x, y]));
  const cells: string[] = [];
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) cells.push(cell(cx + dx, cy + dy));
  return { mode: 'page-cell', key: 'act-v2-' + sha256Hex(JSON.stringify([notebookKey, pageKey, kind, cx, cy])), cells, ownCell: cell(cx, cy) };
}

/** Store key of a stroke claim (one per stroke of every processed command). */
export function strokeClaimKey(notebookKey: string, stroke: string): string {
  return 'clm-' + sha256Hex(`${notebookKey}|${stroke}`);
}

/** Short stroke fingerprints used in baseline sets (collision risk only suppresses, never activates). */
export const fingerprint = (claimId: string) => claimId.slice(0, 24);

/** Occupancy key of one page cell (any content, any kind): used by page-cell baselines. */
export function occupancyKey(notebookKey: string, pageKey: string, x: number, y: number): string {
  return 'occ-' + sha256Hex(JSON.stringify([notebookKey, pageKey, x, y])).slice(0, 24);
}
/** Cells a box overlaps (bounded). */
export function cellsOf(bbox: BBox, max = 400): [number, number][] {
  const out: [number, number][] = [];
  const x0 = Math.floor(bbox.x / CELL_SIZE), x1 = Math.floor((bbox.x + bbox.width) / CELL_SIZE);
  const y0 = Math.floor(bbox.y / CELL_SIZE), y1 = Math.floor((bbox.y + bbox.height) / CELL_SIZE);
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { if (out.length >= max) return out; out.push([x, y]); }
  return out;
}
/** The cell that holds a box's centre. */
export function centreCell(bbox: BBox): [number, number] {
  return [Math.floor((bbox.x + bbox.width / 2) / CELL_SIZE), Math.floor((bbox.y + bbox.height / 2) / CELL_SIZE)];
}
