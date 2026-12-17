// Experiment plans (Stage 1C-6, plan §13 and §19, D-037). Pure: no I/O.
//
// A plan turns a FIXED experiment name plus owner-supplied validated
// identifiers (folder path, and for the download experiment the document)
// into the EXACT request sequence the experiment policy will be bound to.
// Nothing here sends anything or authorizes anything: the sequence is enforced
// by the network guard, physical execution is gated there, and each physical
// experiment needs the owner's separate authorization.
//
// Approved budgets (d = folder depth of the target; plan §13):
//   P0 0 · P1 1 (root listing, production `list`) · E1 1 + d · E2 d + 3 ·
//   P4 four separately authorized export commands of d + 3 each · P5 d + 3.
// Budgets are per command and per process: they are not cross-run limits
// (D-035, D-037). The confirmation code is an accidental-execution safeguard,
// not an authorization boundary.

import { BridgeError } from '../errors.ts';
import { documentIdValue, isDocumentId } from '../device/identifiers.ts';
import type { DocumentId } from '../device/identifiers.ts';
import { isDownloadTemplate } from '../device/endpoints.ts';
import type { TemplateName } from '../device/endpoints.ts';
import { EXPERIMENT_DEFINITIONS } from '../safety/networkGuard.ts';
import type { ExperimentName, ExperimentStep } from '../safety/networkGuard.ts';

/** Deepest folder for a nested-listing experiment: 1 + d <= 9 (the definition maximum). */
export const E1_MAX_DEPTH = 8;
/** Deepest folder for an export: d + 3 <= 10 (plan §13). */
export const EXPORT_MAX_DEPTH = 7;

function badDepth(): never {
  throw new RangeError('folder depth out of range');
}

function depthIn(d: number, min: number, max: number): number {
  if (!Number.isInteger(d) || d < min || d > max) badDepth();
  return d;
}

/** The approved request budgets of the physical test plan (plan §13). */
export const PHYSICAL_TEST_BUDGETS = Object.freeze({
  /** Owner notes only; no request. */
  P0: (): number => 0,
  /** One root listing under the production policy. */
  P1: (): number => 1,
  /** Root listing plus one nested listing per level. */
  E1: (d: number): number => 1 + depthIn(d, 1, E1_MAX_DEPTH),
  /** Root listing, d nested listings, one download, one post-export listing. */
  E2: (d: number): number => depthIn(d, 0, EXPORT_MAX_DEPTH) + 3,
  /** Four separately authorized export commands, each as E2. */
  P4: (d: number): { readonly commands: number; readonly requestsPerCommand: number } =>
    Object.freeze({ commands: 4, requestsPerCommand: depthIn(d, 0, EXPORT_MAX_DEPTH) + 3 }),
  /** One export command (interrupted on purpose), as E2. */
  P5: (d: number): number => depthIn(d, 0, EXPORT_MAX_DEPTH) + 3,
  /** E3e: one native archive capture, the same sequence as E2 with the archive form. */
  E3e: (d: number): number => depthIn(d, 0, EXPORT_MAX_DEPTH) + 3,
});

export type ExperimentKind = 'nested-listing' | 'pdf-download' | 'rmdoc-download';

export interface ExperimentPlan {
  readonly experiment: ExperimentName;
  readonly kind: ExperimentKind;
  /** Folder depth d of the target. */
  readonly depth: number;
  /** The exact, ordered request sequence (length = budget). */
  readonly steps: readonly ExperimentStep[];
  readonly folderPath: readonly DocumentId[];
  readonly docId: DocumentId | null;
}

function refused(reason: string): BridgeError {
  return new BridgeError('SELECTION_REFUSED', `Experiment refused: ${reason}`, { reason });
}

export function isExperimentName(value: unknown): value is ExperimentName {
  return typeof value === 'string' && Object.hasOwn(EXPERIMENT_DEFINITIONS, value);
}

/**
 * Builds the exact plan. `promotedFolderTemplate` is the nested-listing form
 * promoted to production (none in Stage 1C-6), which a download experiment
 * below the root would need.
 */
export function planExperiment(
  experiment: unknown,
  folderPath: readonly DocumentId[],
  docId: DocumentId | null,
  promotedFolderTemplate: TemplateName | null = null,
): ExperimentPlan {
  if (!isExperimentName(experiment)) throw refused('unknown experiment');
  if (!Array.isArray(folderPath) || !folderPath.every((id) => isDocumentId(id))) throw refused('invalid folder path');
  const values = folderPath.map((id) => documentIdValue(id));
  if (new Set(values).size !== values.length) throw refused('folder path repeats an identifier');
  const definition = EXPERIMENT_DEFINITIONS[experiment];
  const d = folderPath.length;
  const steps: ExperimentStep[] = [{ template: 'listRoot', id: null }];

  if (isDownloadTemplate(definition.candidate)) {
    const kind = definition.candidate === 'downloadRmdocCandidate' ? 'rmdoc-download' : 'pdf-download';
    if (docId === null || !isDocumentId(docId)) throw refused('a download experiment needs the document identifier');
    if (values.includes(documentIdValue(docId))) throw refused('folder path repeats an identifier');
    if (d > EXPORT_MAX_DEPTH) throw refused('folder too deep for an export');
    if (d > 0 && promotedFolderTemplate === null) throw refused('nested listing has not been verified and promoted');
    for (const id of folderPath) steps.push({ template: promotedFolderTemplate!, id });
    steps.push({ template: definition.candidate, id: docId });
    steps.push(d === 0 ? { template: 'listRoot', id: null } : { template: promotedFolderTemplate!, id: folderPath[d - 1]! });
    if (steps.length !== (kind === 'rmdoc-download' ? PHYSICAL_TEST_BUDGETS.E3e(d) : PHYSICAL_TEST_BUDGETS.E2(d))) throw refused('sequence does not match the approved budget');
    return Object.freeze({ experiment, kind, depth: d, steps: Object.freeze(steps.map((s) => Object.freeze(s))), folderPath: Object.freeze([...folderPath]), docId });
  }

  if (docId !== null) throw refused('a listing experiment takes no document');
  if (d < 1) throw refused('a listing experiment needs at least one folder');
  if (d > E1_MAX_DEPTH) throw refused('folder too deep for a listing experiment');
  for (const id of folderPath) steps.push({ template: definition.candidate, id });
  if (steps.length !== PHYSICAL_TEST_BUDGETS.E1(d)) throw refused('sequence does not match the approved budget');
  return Object.freeze({ experiment, kind: 'nested-listing', depth: d, steps: Object.freeze(steps.map((s) => Object.freeze(s))), folderPath: Object.freeze([...folderPath]), docId: null });
}

const STEP_TEXT: Readonly<Record<TemplateName, string>> = Object.freeze({
  listRoot: 'root listing',
  listFolderCandidateNoSlash: 'folder listing (form without trailing slash)',
  listFolderCandidateTrailingSlash: 'folder listing (form with trailing slash)',
  downloadPdfCandidate: 'PDF download of the allowlisted document',
  downloadRmdocCandidate: 'native notebook archive (.rmdoc) download of the allowlisted document',
});

/** Privacy-safe description of a plan: request kinds, order and counts only (no identifiers, no names). */
export function describePlan(plan: ExperimentPlan): readonly string[] {
  const lines = [
    `Experiment      ${plan.experiment}`,
    `Folder depth    ${plan.depth}`,
    `Requests        exactly ${plan.steps.length}, in this order (each after its own USB route check):`,
  ];
  plan.steps.forEach((step, i) => {
    const last = plan.kind !== 'nested-listing' && i === plan.steps.length - 1;
    lines.push(`  ${String(i + 1).padStart(2)}. ${last ? 'post-export listing of the parent folder' : STEP_TEXT[step.template]}`);
  });
  lines.push('Rules           no retry, no fallback to another form; stops at the first failure or refusal');
  lines.push(plan.kind === 'pdf-download'
    ? 'Stored          one snapshot in the data folder, only if every check passes; nothing else'
    : plan.kind === 'rmdoc-download'
      ? 'Stored          one notebook archive in the private native folder, only if every check passes; nothing else'
      : 'Stored          nothing (listings stay in memory and are discarded)');
  lines.push('Displayed       counts, status and error codes only; no names, no identifiers');
  return Object.freeze(lines);
}

/** Unambiguous upper-case letters and digits (32 symbols: unbiased with one random byte each). */
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 6;

/** A fresh per-run confirmation code from the Web Crypto random source. */
export function confirmationCode(random: (length: number) => Uint8Array = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n))): string {
  const bytes = random(CODE_LENGTH);
  if (!(bytes instanceof Uint8Array) || bytes.length !== CODE_LENGTH) throw new TypeError('random source');
  return [...bytes].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}

/** The exact text the owner must type: "<experiment name> <code>" (no trimming apart from a line ending, no case folding). */
export function confirmationMatches(input: string | null, experiment: ExperimentName, code: string): boolean {
  return typeof input === 'string' && input === `${experiment} ${code}`;
}
