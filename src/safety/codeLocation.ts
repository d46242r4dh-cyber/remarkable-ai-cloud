// Source-code location self-check (Agent 1; batch B2 precondition).
//
// Before the bridge handles real notebook data (production storage, export,
// upload), it must run from a folder that no other local account can change,
// replace or redirect. This module evaluates the read-only code-location query
// (device/windowsRouteQuery.ts) for the folder the code itself runs from
// (derived from this module's location, never from input or environment).
//
// It is read-only and creates nothing. It protects against other local
// accounts only: administrators and malicious processes of the same user are
// out of scope (L19e). Results carry fixed reason tokens and counts, never paths.

import { BridgeError } from '../errors.ts';
import { productionProjectRoot } from '../storage/snapshotStore.ts';
import { hasKnownSyncComponent } from '../storage/storagePaths.ts';
import { queryWindowsCodeLocation } from '../device/windowsRouteQuery.ts';
import type { CodeLocationReport, QueryOptions } from '../device/windowsRouteQuery.ts';

export type CodeLocationQuery = (target: string, options: QueryOptions) => Promise<CodeLocationReport>;

export interface CodeLocationDeps {
  /** Replaces the fixed Windows query (tests). */
  readonly query?: CodeLocationQuery;
  /** Replaces the code root derived from this module's location (tests only). */
  readonly codeRoot?: string;
  readonly signal?: AbortSignal;
}

export interface CodeLocationVerification {
  readonly verdict: 'protected' | 'exposed';
  /** Fixed tokens, sorted; empty when protected. */
  readonly reasons: readonly string[];
  readonly report: CodeLocationReport | null;
}

/** Pure evaluation of a code-location report. */
export function evaluateCodeLocation(report: CodeLocationReport | null, codeRoot: string): CodeLocationVerification {
  const reasons = new Set<string>();
  if (hasKnownSyncComponent(codeRoot)) reasons.add('known-sync-folder-name');
  if (report === null) {
    reasons.add('location-unverified');
  } else {
    if (report.driveType !== 'Fixed') reasons.add('not-fixed-drive');
    if (!report.ready) reasons.add('drive-not-ready');
    if (report.fileSystem !== 'NTFS') reasons.add('not-ntfs');
    if (report.reparsePoints > 0) reasons.add('reparse-point-in-path');
    if (!report.ownerIsCurrentUser) reasons.add('owner-not-current-user');
    if (report.targetWriteRules > 0) reasons.add('code-folder-writable-by-others');
    if (report.ancestorReplaceRules > 0) reasons.add('ancestor-replaceable-by-others');
    if (report.ancestorUntrustedOwners > 0) reasons.add('ancestor-owned-by-others');
    if (report.treeTruncated) reasons.add('code-tree-too-large');
    if (report.treeReparsePoints > 0) reasons.add('reparse-point-in-code-tree');
    if (report.treeWritableItems > 0) reasons.add('code-files-writable-by-others');
  }
  return Object.freeze({
    verdict: reasons.size === 0 ? 'protected' as const : 'exposed' as const,
    reasons: Object.freeze([...reasons].sort()),
    report,
  });
}

/** Read-only verification of the folder the bridge runs from. Never throws for an exposed location. */
export async function verifyCodeLocation(deps: CodeLocationDeps = {}): Promise<CodeLocationVerification> {
  const root = deps.codeRoot ?? productionProjectRoot();
  let report: CodeLocationReport | null = null;
  try {
    report = await (deps.query ?? queryWindowsCodeLocation)(root, deps.signal === undefined ? {} : { signal: deps.signal });
  } catch (err) {
    if (err instanceof BridgeError && (err.code === 'CANCELLED' || err.code === 'TIMEOUT')) throw err;
  }
  return evaluateCodeLocation(report, root);
}

/** Gate for operations on real notebook data (wired in batch B2). Throws STORAGE_REFUSED unless protected. */
export async function assertCodeLocationProtected(deps: CodeLocationDeps = {}): Promise<void> {
  const result = await verifyCodeLocation(deps);
  if (result.verdict !== 'protected') {
    throw new BridgeError('STORAGE_REFUSED', 'Refused: the bridge runs from a folder that other local accounts could change', {
      reason: 'code location not protected',
      reasons: result.reasons,
    });
  }
}
