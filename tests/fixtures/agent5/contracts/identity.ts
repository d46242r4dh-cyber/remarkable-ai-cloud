// Agent 5 (I4) reference fixture for package P3 (stable identity) and owner decision D3
// (copied notebooks). Test-only: this is a specification aid, not production code.
import { createHash } from 'node:crypto';

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const OPAQUE = /^[A-Za-z0-9_.:-]{1,128}$/;

export type IdentityEvidence = 'stable' | 'weak' | 'absent' | 'conflicting';
export interface ObservedNotebook {
  /** Tablet document id, when the export provides one. Opaque. */
  readonly documentId: string | null;
  /** Whether Agent 1's physical evidence proved this id stable across exports and renames. */
  readonly idProvenStable: boolean;
  /** The document this one was copied from, when the device reports it. */
  readonly copiedFrom?: string | null;
}
export interface ObservedPage { readonly pageId: string | null; readonly pageIndex: number }

export function evidenceOf(nb: ObservedNotebook): IdentityEvidence {
  if (nb.documentId === null) return 'absent';
  if (!OPAQUE.test(nb.documentId)) return 'conflicting';
  return nb.idProvenStable ? 'stable' : 'weak';
}

/** Command identity. null = unidentified: never authorizes ANSWER or UNLOCK; LOCK still locks (P4). */
export function commandIdentity(nb: ObservedNotebook, page: ObservedPage, strokeDigest: string | null): string | null {
  if (evidenceOf(nb) !== 'stable' || strokeDigest === null || !/^[0-9a-f]{64}$/.test(strokeDigest)) return null;
  const pagePart = page.pageId !== null && OPAQUE.test(page.pageId) ? `p:${page.pageId}` : null;
  if (pagePart === null) return null; // a page index alone moves when pages are inserted: not stable
  return sha(`cmd-v1|${nb.documentId}|${pagePart}|${strokeDigest}`);
}

export function ledgerKey(commandId: string, command: 'ANSWER' | 'LOCK' | 'UNLOCK'): string {
  return 'act-' + sha(`ledger-v1|${command}|${commandId}`).slice(0, 32);
}
export function responseId(key: string): string {
  return 'rsp_' + sha('response-v1|' + key).slice(0, 32);
}

/**
 * D3: a copied notebook is a new notebook. It needs its own complete baseline; commands copied
 * into it are part of that baseline and never become eligible; ambiguous identity fails closed.
 */
export type CopyDecision = 'independent-needs-baseline' | 'fail-closed-ambiguous' | 'same-notebook';
export function classifyNotebook(nb: ObservedNotebook, known: ReadonlySet<string>): CopyDecision {
  const ev = evidenceOf(nb);
  if (ev !== 'stable') return 'fail-closed-ambiguous';
  if (known.has(nb.documentId!)) return 'same-notebook';
  return 'independent-needs-baseline';
}
