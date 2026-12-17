// Experiment execution (Stage 1C-6, D-H4, plan §19). Runs ONE planned
// experiment under a policy bound to its exact request sequence.
//
//   - The policy comes from the experiment environment: physical
//     (createExperimentPolicy, real USB transport) in production, loopback in
//     tests. Physical execution is refused while the stage gate is closed
//     (PHYSICAL_EXPERIMENTS_ENABLED), before any request; the guard refuses
//     every physical experiment request as a second layer.
//   - The command context's request limit equals the sequence length; the
//     guard additionally enforces the exact order, templates and identifiers.
//   - Listing experiments use bounded discovery (nothing is stored); the
//     download experiment is the normal export (allowlist, fresh listings,
//     grant-gated download, validation, atomic publication).
//   - No retry, no fallback: the first failure ends the experiment. The
//     context and the sequence are closed on every exit.

import { BridgeError } from '../errors.ts';
import { closeCommandContext, commandRequestsUsed, createCommandContext } from '../device/commandContext.ts';
import { evidenceSummary, resolveFolderPath } from '../device/discovery.ts';
import type { ExportAllowlist } from '../device/exportAuthorization.ts';
import { createExperimentClient } from '../device/usbWebClient.ts';
import type { DownloadLimits } from '../device/usbWebClient.ts';
import {
  closeExperimentSequence,
  createExperimentPolicy,
  experimentExecutionPermitted,
  experimentSequenceMatches,
} from '../safety/networkGuard.ts';
import type { ExperimentName, ExperimentStep, NetworkPolicy } from '../safety/networkGuard.ts';
import { captureNativeNotebook, exportPdf } from '../export/exportPdf.ts';
import type { ExportOutcome, NativeCaptureOutcome } from '../export/exportPdf.ts';
import type { NativeCaptureRoot, SnapshotStore } from '../storage/snapshotStore.ts';
import type { ExperimentPlan } from './experimentPlan.ts';

/** Creates the sequence-bound policy for a plan. */
export interface ExperimentEnvironment {
  createPolicy(experiment: ExperimentName, steps: readonly ExperimentStep[]): NetworkPolicy;
}

/** Production: physical experiment policies (one per experiment per process; gated). */
export const PHYSICAL_EXPERIMENT_ENVIRONMENT: ExperimentEnvironment = Object.freeze({
  createPolicy: (experiment: ExperimentName, steps: readonly ExperimentStep[]) => createExperimentPolicy(experiment, steps),
});

export interface ExperimentRunOptions {
  readonly signal?: AbortSignal;
  /** May only lower the 300 s command deadline. */
  readonly deadlineMs?: number;
  /** Listing request timeout (client option). */
  readonly timeoutMs?: number;
  /** Download experiment only. */
  readonly allowlist?: ExportAllowlist;
  readonly store?: SnapshotStore;
  readonly downloadLimits?: DownloadLimits;
  /** Native archive experiment (E3e): the opened native folder (production: through the production gate). */
  readonly nativeRoot?: NativeCaptureRoot;
}

export interface ListingExperimentResult {
  readonly kind: 'nested-listing';
  readonly depth: number;
  readonly entryCount: number;
  readonly folders: number;
  readonly documents: number;
  readonly other: number;
  readonly unusable: number;
}

export interface ExperimentReport {
  /** Null when the experiment failed. */
  readonly result: ListingExperimentResult | (ExportOutcome & { readonly kind: 'pdf-download' }) | (NativeCaptureOutcome & { readonly kind: 'rmdoc-download' }) | null;
  readonly error: BridgeError | null;
  /** Requests attempted (every authorized request counts, including failed ones). */
  readonly requestsUsed: number;
  readonly sequenceLength: number;
}

function gateClosed(): BridgeError {
  return new BridgeError('POLICY_VIOLATION', 'Network policy violation: physical experiments are not enabled in this stage', {
    reason: 'physical experiments are not enabled in this stage',
  });
}

/** True when this policy's experiment may run in this stage (loopback, or physical with the gate open). */
export function experimentPermitted(policy: NetworkPolicy): boolean {
  return experimentExecutionPermitted(policy);
}

/**
 * Runs the plan under its sequence-bound policy. Never throws for an
 * experiment failure: the report carries the BridgeError and the number of
 * requests attempted. Non-BridgeError failures are rethrown (internal errors).
 */
export async function runExperiment(plan: ExperimentPlan, policy: NetworkPolicy, options: ExperimentRunOptions = {}): Promise<ExperimentReport> {
  // Stage 1C-7A: exact comparison (experiment, unused state, every template and
  // identifier in order), not only the length. A mismatching policy is stopped.
  if (!experimentSequenceMatches(policy, plan.experiment, plan.steps)) {
    closeExperimentSequence(policy);
    throw new BridgeError('POLICY_VIOLATION', 'Network policy violation: policy does not match the experiment plan', {
      reason: 'policy does not match the experiment plan',
    });
  }
  if (!experimentExecutionPermitted(policy)) {
    closeExperimentSequence(policy);
    throw gateClosed();
  }
  const ctx = createCommandContext({
    maxRequests: plan.steps.length,
    ...(options.signal === undefined ? {} : { signal: options.signal }),
    ...(options.deadlineMs === undefined ? {} : { deadlineMs: options.deadlineMs }),
  });
  try {
    const client = createExperimentClient(policy, options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs });
    if (plan.kind === 'nested-listing') {
      const evidence = await resolveFolderPath(ctx, client, plan.folderPath);
      const s = evidenceSummary(evidence);
      return Object.freeze({
        result: Object.freeze({ kind: 'nested-listing' as const, depth: s.depth, entryCount: s.entryCount, folders: s.folders, documents: s.documents, other: s.other, unusable: s.unusable }),
        error: null,
        requestsUsed: commandRequestsUsed(ctx),
        sequenceLength: plan.steps.length,
      });
    }
    if (plan.kind === 'rmdoc-download') {
      if (options.allowlist === undefined || options.nativeRoot === undefined || plan.docId === null) {
        throw new BridgeError('SELECTION_REFUSED', 'Experiment refused: the archive experiment needs the allowlist and the native folder', {
          reason: 'the archive experiment needs the allowlist and the native folder',
        });
      }
      const captured = await captureNativeNotebook(ctx, client, options.allowlist, plan.docId, options.nativeRoot, options.downloadLimits === undefined ? {} : { limits: options.downloadLimits });
      return Object.freeze({ result: Object.freeze({ ...captured, kind: 'rmdoc-download' as const }), error: null, requestsUsed: commandRequestsUsed(ctx), sequenceLength: plan.steps.length });
    }
    if (options.allowlist === undefined || options.store === undefined || plan.docId === null) {
      throw new BridgeError('SELECTION_REFUSED', 'Experiment refused: the download experiment needs the allowlist and the store', {
        reason: 'the download experiment needs the allowlist and the store',
      });
    }
    const outcome = await exportPdf(ctx, client, options.allowlist, plan.docId, options.store, options.downloadLimits === undefined ? {} : { limits: options.downloadLimits });
    return Object.freeze({ result: Object.freeze({ ...outcome, kind: 'pdf-download' as const }), error: null, requestsUsed: commandRequestsUsed(ctx), sequenceLength: plan.steps.length });
  } catch (err) {
    if (!(err instanceof BridgeError)) throw err;
    return Object.freeze({ result: null, error: err, requestsUsed: commandRequestsUsed(ctx), sequenceLength: plan.steps.length });
  } finally {
    closeCommandContext(ctx);
    closeExperimentSequence(policy);
  }
}

/** Stops a policy that will not be run (refused confirmation, gate, terminal); idempotent. */
export function discardExperimentPolicy(policy: NetworkPolicy): void {
  closeExperimentSequence(policy);
}
