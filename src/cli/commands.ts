// `bridge list`, `bridge export`, `bridge experiment` (Stage 1C-6).
//
// ISOLATION:
//   - Production services (productionServices) use the production client
//     (GET /documents/ only), the physical experiment environment (sequence
//     bound, stage-gated) and production storage (disabled). Test services are
//     passed only by code that calls main() directly; no argument, option or
//     environment variable can select them.
//   - Arguments: strict per command; identifiers must be exact lowercase UUIDs
//     (never echoed back); unknown options, positionals and repeated scalar
//     options are refused. There is no option for a URL, host, port, path,
//     method, output path, storage root, budget or pre-confirmation.
//   - Gates: nested listing uses the promoted trailing-slash form (B1);
//     export needs a client with grant-gated download access (production has
//     none) and is refused before any file or tablet access; physical
//     experiments are refused after the plan is shown and before any
//     confirmation, policy use or request.
//   - Lifecycle (Part J): one command context per command (300 s deadline,
//     Ctrl+C), closed on every exit; the Ctrl+C handler is removed at the end.

import { parseArgs } from 'node:util';
import { closeCommandContext, commandRequestsUsed, createCommandContext } from '../device/commandContext.ts';
import type { CommandContext } from '../device/commandContext.ts';
import { evidenceEntries, evidenceSummary, resolveFolderPath } from '../device/discovery.ts';
import { parseExportAllowlistFile } from '../device/exportAuthorization.ts';
import type { ExportAllowlist } from '../device/exportAuthorization.ts';
import { documentIdValue, parseDocumentId } from '../device/identifiers.ts';
import type { DocumentId } from '../device/identifiers.ts';
import { retainedName } from '../device/privateListing.ts';
import type { ClientOptions, DownloadLimits, UsbWebClient } from '../device/usbWebClient.ts';
import { BridgeError, isBridgeError } from '../errors.ts';
import { assertExportCapable, exportPdf } from '../export/exportPdf.ts';
import { describePlan, confirmationCode, confirmationMatches, planExperiment } from '../experiment/experimentPlan.ts';
import { PHYSICAL_EXPERIMENT_ENVIRONMENT, discardExperimentPolicy, experimentPermitted, runExperiment } from '../experiment/runExperiment.ts';
import type { ExperimentEnvironment } from '../experiment/runExperiment.ts';
import { promotedFolderTemplate } from '../safety/networkGuard.ts';
import type { NetworkPolicy } from '../safety/networkGuard.ts';
import { openProductionNativeRoot, openProductionStore } from '../safety/productionGate.ts';
import { readExportAllowlistFile } from '../storage/snapshotStore.ts';
import type { NativeCaptureRoot, SnapshotStore } from '../storage/snapshotStore.ts';
import { EXIT, GENERIC_INTERNAL_MESSAGE, commandCancellation, failurePayload, printFailure, row, terminalSafe } from './common.ts';
import type { Terminal } from './common.ts';

export type CommandName = 'list' | 'export' | 'experiment';
export const COMMAND_NAMES: readonly CommandName[] = Object.freeze(['list', 'export', 'experiment']);

/** Everything a command needs from outside. Production values come from productionServices(). */
export interface CliServices {
  readonly clientFactory: (options: ClientOptions) => UsbWebClient;
  readonly experiments: ExperimentEnvironment;
  /** Production: safety/productionGate.openProductionStore (code location, then storage verification). */
  readonly openStore: (signal?: AbortSignal) => Promise<SnapshotStore>;
  readonly terminal: Terminal;
  /** Replaces the Ctrl+C wiring (tests). */
  readonly signal?: AbortSignal;
  /** May only lower the 300 s command deadline (tests). */
  readonly deadlineMs?: number;
  /** May only lower the approved download limits (tests). */
  readonly downloadLimits?: DownloadLimits;
  /** E3e: opens the native folder. Production: safety/productionGate.openProductionNativeRoot. */
  readonly openNativeRoot?: (signal?: AbortSignal) => Promise<NativeCaptureRoot>;
}

/** Confirmation time limit: the typed confirmation must arrive within 2 minutes. */
export const CONFIRMATION_TIMEOUT_MS = 120_000;
const MAX_LINE_BYTES = 256;

/** Reads one bounded line from the process's stdin; null at end, on overlength or after the time limit. */
function readStdinLine(signal: AbortSignal): Promise<string | null> {
  return new Promise((resolve) => {
    const stdin = process.stdin;
    let buffered = Buffer.alloc(0);
    let done = false;
    const finish = (value: string | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
      stdin.removeListener('data', onData);
      stdin.removeListener('end', onEnd);
      stdin.removeListener('error', onEnd);
      stdin.pause();
      resolve(value);
    };
    const onData = (chunk: Buffer) => {
      buffered = Buffer.concat([buffered, chunk]);
      const newline = buffered.indexOf(10);
      if (newline >= 0) finish(newline > MAX_LINE_BYTES ? null : buffered.subarray(0, newline).toString('utf8').replace(/\r$/, ''));
      else if (buffered.length > MAX_LINE_BYTES) finish(null);
    };
    const onEnd = () => finish(null);
    const onAbort = () => finish(null);
    const timer = setTimeout(() => finish(null), CONFIRMATION_TIMEOUT_MS);
    if (signal.aborted) return finish(null);
    signal.addEventListener('abort', onAbort, { once: true });
    stdin.on('data', onData);
    stdin.once('end', onEnd);
    stdin.once('error', onEnd);
    stdin.resume();
  });
}

/** The production services: production client, physical (gated) experiments, production storage (disabled). */
export function productionServices(
  out: (line: string) => void,
  err: (line: string) => void,
  clientFactory: (options: ClientOptions) => UsbWebClient,
): CliServices {
  return Object.freeze({
    clientFactory,
    experiments: PHYSICAL_EXPERIMENT_ENVIRONMENT,
    openStore: (signal) => openProductionStore(signal),
    openNativeRoot: (signal) => openProductionNativeRoot(signal),
    terminal: Object.freeze({
      out,
      err,
      outputIsTerminal: process.stdout.isTTY === true,
      inputIsTerminal: process.stdin.isTTY === true,
      readLine: readStdinLine,
    }),
  });
}

export const LIST_USAGE = `Usage: node src/cli/bridge.ts list [--folder <id>]... [--show-names] [--json] [--timeout <ms>]

  Lists the root of the tablet (one request), or the folder reached through
  the given folder identifiers (one listing per level, each folder looked up
  in the fresh listing of its parent). Default output: counts only.
  --folder <id>     Exact folder identifier (lowercase UUID); repeat per level.
                    Uses the trailing-slash folder listing (verified in B1
                    for one top-level folder).
  --show-names      Also display names and identifiers, in an interactive
                    terminal only (refused when output is redirected; never
                    with --json). Nothing is stored or logged.
  --json            Machine-readable output (counts only)
  --timeout <ms>    HTTP request timeout, 1000-30000 (default 5000)`;

export const EXPORT_USAGE = `Usage: node src/cli/bridge.ts export --id <document-id> [--json]

  Exports one allowlisted notebook as a PDF snapshot: exact identifier, the
  allowlisted folder path walked with fresh listings, single-use download
  grant, bounded streaming, basic PDF format validation, post-export check,
  atomic publication. Not enabled yet: no download endpoint has been verified
  and promoted, and production storage is disabled. Refused before any
  tablet or file access.`;

export const EXPERIMENT_USAGE = `Usage: node src/cli/bridge.ts experiment <name> --folder <id>... [--document <id>]

  Names: nested-listing-no-slash | nested-listing-trailing-slash | pdf-download
         | rmdoc-download (E3e: the native notebook archive, for local recognition)
  Shows the exact request plan, then asks for an interactive confirmation
  (type the experiment name and a one-time code). No retry, no fallback.
  Physical experiments are not enabled in this stage: refused after the plan
  is shown, before any confirmation or request.`;

function usageError(term: Terminal, message: string, usage: string): number {
  term.err(`Error: ${message}`);
  term.err(usage);
  return EXIT.INTERNAL;
}

/** Strict parse; returns null (after printing) on any argument error. */
function parse(term: Terminal, argv: readonly string[], usage: string, options: Parameters<typeof parseArgs>[0]['options'], positionals: number) {
  let parsed;
  try {
    parsed = parseArgs({ args: [...argv], allowPositionals: positionals > 0, strict: true, options, tokens: true });
  } catch {
    // Node's message may echo the offending argument; it is not printed.
    usageError(term, 'invalid arguments', usage);
    return null;
  }
  if (parsed.positionals.length > positionals) {
    usageError(term, 'unexpected argument', usage);
    return null;
  }
  // parseArgs keeps the last value of a repeated single-value option; refuse repeats instead.
  const seen = new Set<string>();
  for (const token of parsed.tokens ?? []) {
    if (token.kind !== 'option') continue;
    const multiple = (options as Record<string, { multiple?: boolean }> | undefined)?.[token.name]?.multiple === true;
    if (!multiple && seen.has(token.name)) {
      usageError(term, 'an option was given more than once', usage);
      return null;
    }
    seen.add(token.name);
  }
  return parsed;
}

/** Validates identifiers without ever echoing them. */
function ids(term: Terminal, values: readonly string[] | undefined, usage: string): DocumentId[] | null {
  try {
    return (values ?? []).map((v) => parseDocumentId(v));
  } catch {
    usageError(term, 'identifiers must be exact lowercase UUIDs (8-4-4-4-12 hex digits)', usage);
    return null;
  }
}

function timeoutOption(term: Terminal, value: string | undefined, usage: string): number | undefined | null {
  if (value === undefined) return undefined;
  const ms = Number(value);
  if (!/^[0-9]{4,5}$/.test(value) || !Number.isInteger(ms) || ms < 1000 || ms > 30_000) {
    usageError(term, '--timeout must be an integer between 1000 and 30000', usage);
    return null;
  }
  return ms;
}

function contextFor(signal: AbortSignal, deadlineMs: number | undefined, maxRequests?: number): CommandContext {
  return createCommandContext({
    signal,
    ...(deadlineMs === undefined ? {} : { deadlineMs }),
    ...(maxRequests === undefined ? {} : { maxRequests }),
  });
}

// ---- list --------------------------------------------------------------------

async function runList(argv: readonly string[], services: CliServices): Promise<number> {
  const term = services.terminal;
  const parsed = parse(term, argv, LIST_USAGE, {
    folder: { type: 'string', multiple: true },
    'show-names': { type: 'boolean' },
    json: { type: 'boolean' },
    timeout: { type: 'string' },
    help: { type: 'boolean', short: 'h' },
  }, 0);
  if (parsed === null) return EXIT.INTERNAL;
  const v = parsed.values as { folder?: string[]; 'show-names'?: boolean; json?: boolean; timeout?: string; help?: boolean };
  if (v.help === true) {
    term.out(LIST_USAGE);
    return EXIT.OK;
  }
  const folders = ids(term, v.folder, LIST_USAGE);
  if (folders === null) return EXIT.INTERNAL;
  const timeoutMs = timeoutOption(term, v.timeout, LIST_USAGE);
  if (timeoutMs === null) return EXIT.INTERNAL;
  const showNames = v['show-names'] === true;
  if (showNames && v.json === true) return usageError(term, '--show-names cannot be combined with --json', LIST_USAGE);
  if (showNames && !term.outputIsTerminal) {
    return usageError(term, '--show-names requires an interactive terminal (output is redirected); names are never written to files or pipes', LIST_USAGE);
  }

  const cancel = commandCancellation(services.signal);
  let ctx: CommandContext | null = null;
  try {
    const client = services.clientFactory(timeoutMs === undefined ? {} : { timeoutMs });
    ctx = contextFor(cancel.signal, services.deadlineMs);
    const evidence = await resolveFolderPath(ctx, client, folders, { includeNames: showNames });
    const s = evidenceSummary(evidence);
    const requests = commandRequestsUsed(ctx);
    if (v.json === true) {
      term.out(JSON.stringify({
        ok: true,
        exitCode: EXIT.OK,
        code: 'OK',
        depth: s.depth,
        entries: { total: s.entryCount, folders: s.folders, documents: s.documents, other: s.other, unusable: s.unusable, invalidIds: s.invalidIds, modifiedClientUnknown: s.modifiedClientUnknown },
        requests,
      }, null, 2));
      return EXIT.OK;
    }
    term.out('reMarkable AI Bridge - list (read-only)');
    row(term, 'Location', s.depth === 0 ? 'root' : `folder at depth ${s.depth}`);
    row(term, 'Entries', `${s.entryCount} (folders ${s.folders}, documents ${s.documents}, other ${s.other})`);
    row(term, 'Unusable', `${s.unusable} (invalid identifiers ${s.invalidIds})`);
    row(term, 'Requests', `${requests} (USB route verified before each)`);
    if (!showNames) {
      row(term, 'Privacy', 'Names and identifiers are not displayed or stored (use --show-names in a terminal).');
      return EXIT.OK;
    }
    term.out('');
    term.out('  Names and identifiers (displayed in this terminal only; not stored or logged):');
    for (const entry of evidenceEntries(ctx, evidence)) {
      const kind = entry.kind === 'folder' ? 'folder  ' : entry.kind === 'document' ? 'document' : 'other   ';
      const name = retainedName(entry);
      const id = entry.id === null ? '(invalid identifier)' : documentIdValue(entry.id);
      term.out(`    ${kind}  ${id}  ${name === null ? `(name ${entry.nameStatus})` : terminalSafe(name)}${entry.usable ? '' : '  [unusable]'}`);
    }
    return EXIT.OK;
  } catch (error) {
    return reportError(term, error, v.json === true, ctx);
  } finally {
    if (ctx !== null) closeCommandContext(ctx);
    cancel.dispose();
  }
}

function reportError(term: Terminal, error: unknown, json: boolean, ctx: CommandContext | null): number {
  let requests: number | null = null;
  try {
    if (ctx !== null) requests = commandRequestsUsed(ctx);
  } catch {
    requests = null;
  }
  if (json) {
    const payload = failurePayload(error);
    if (requests !== null) payload.requests = requests;
    term.out(JSON.stringify(payload, null, 2));
    return payload.exitCode as number;
  }
  const code = printFailure(term, error);
  if (requests !== null) row(term, 'Requests', String(requests));
  return code;
}

// ---- export ------------------------------------------------------------------

async function loadAllowlist(store: SnapshotStore): Promise<ExportAllowlist> {
  return parseExportAllowlistFile(await readExportAllowlistFile(store));
}

async function runExport(argv: readonly string[], services: CliServices): Promise<number> {
  const term = services.terminal;
  const parsed = parse(term, argv, EXPORT_USAGE, {
    id: { type: 'string' },
    json: { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
  }, 0);
  if (parsed === null) return EXIT.INTERNAL;
  const v = parsed.values as { id?: string; json?: boolean; help?: boolean };
  if (v.help === true) {
    term.out(EXPORT_USAGE);
    return EXIT.OK;
  }
  if (v.id === undefined) return usageError(term, '--id is required', EXPORT_USAGE);
  const docIds = ids(term, [v.id], EXPORT_USAGE);
  if (docIds === null) return EXIT.INTERNAL;
  const json = v.json === true;

  const cancel = commandCancellation(services.signal);
  let ctx: CommandContext | null = null;
  try {
    const client = services.clientFactory({});
    // Gate first (Part F): no download capability means no file and no tablet access at all.
    assertExportCapable(client);
    const store = await services.openStore(cancel.signal);
    const allowlist = await loadAllowlist(store);
    ctx = contextFor(cancel.signal, services.deadlineMs);
    const outcome = await exportPdf(ctx, client, allowlist, docIds[0]!, store, services.downloadLimits === undefined ? {} : { limits: services.downloadLimits });
    if (json) {
      term.out(JSON.stringify({
        ok: true, exitCode: EXIT.OK, code: 'OK', snapshotId: outcome.snapshotId, bytes: outcome.bytes,
        formatValidation: outcome.formatValidation.ok ? 'passed' : 'failed', pdfVersion: outcome.formatValidation.version,
        sourceMetadataEqual: outcome.sourceMetadataEqual, sameBytesAsEarlierSnapshot: outcome.sameBytesAs !== null,
        cancelledAfterPublication: outcome.cancelledAfterPublication, requests: outcome.requestsUsed,
      }, null, 2));
      return EXIT.OK;
    }
    term.out('reMarkable AI Bridge - export');
    row(term, 'Result', 'OK - snapshot published');
    row(term, 'Snapshot', outcome.snapshotId);
    row(term, 'Size', `${outcome.bytes} bytes; basic PDF format validation passed (PDF ${outcome.formatValidation.version ?? 'unknown'})`);
    row(term, 'Source', outcome.sourceMetadataEqual === true ? 'ModifiedClient unchanged during the export (not proof of identical content)' : 'ModifiedClient unknown before and after');
    row(term, 'Same bytes', outcome.sameBytesAs === null ? 'no earlier snapshot of this notebook has the same bytes' : 'identical to an earlier snapshot of this notebook');
    row(term, 'Requests', String(outcome.requestsUsed));
    if (outcome.cancelledAfterPublication) row(term, 'Note', 'Ctrl+C arrived during publication; the snapshot is complete.');
    return EXIT.OK;
  } catch (error) {
    return reportError(term, error, json, ctx);
  } finally {
    if (ctx !== null) closeCommandContext(ctx);
    cancel.dispose();
  }
}

// ---- experiment --------------------------------------------------------------

async function runExperimentCommand(argv: readonly string[], services: CliServices): Promise<number> {
  const term = services.terminal;
  const parsed = parse(term, argv, EXPERIMENT_USAGE, {
    folder: { type: 'string', multiple: true },
    document: { type: 'string' },
    help: { type: 'boolean', short: 'h' },
  }, 1);
  if (parsed === null) return EXIT.INTERNAL;
  const v = parsed.values as { folder?: string[]; document?: string; help?: boolean };
  if (v.help === true) {
    term.out(EXPERIMENT_USAGE);
    return EXIT.OK;
  }
  const name = parsed.positionals[0];
  if (name === undefined) return usageError(term, 'no experiment name given', EXPERIMENT_USAGE);
  const folders = ids(term, v.folder, EXPERIMENT_USAGE);
  if (folders === null) return EXIT.INTERNAL;
  const docs = v.document === undefined ? [] : ids(term, [v.document], EXPERIMENT_USAGE);
  if (docs === null) return EXIT.INTERNAL;

  let plan;
  try {
    plan = planExperiment(name, folders, docs[0] ?? null, promotedFolderTemplate());
  } catch (error) {
    if (isBridgeError(error) && error.details.reason === 'unknown experiment') return usageError(term, 'unknown experiment name', EXPERIMENT_USAGE);
    return printFailure(term, error);
  }

  term.out('reMarkable AI Bridge - experiment plan (nothing has been sent)');
  for (const line of describePlan(plan)) term.out(`  ${line}`);

  const cancel = commandCancellation(services.signal);
  let policy: NetworkPolicy | null = null;
  try {
    // Policy bound to the exact sequence; creating it sends nothing.
    policy = services.experiments.createPolicy(plan.experiment, plan.steps);
    if (!experimentPermitted(policy)) {
      // Stage gate: refused before any confirmation (confirmation never enables a disabled experiment).
      return printFailure(term, new BridgeError('POLICY_VIOLATION', 'Network policy violation: physical experiments are not enabled in this stage', {
        reason: 'physical experiments are not enabled in this stage',
      }));
    }
    if (!term.inputIsTerminal || !term.outputIsTerminal) {
      return printFailure(term, new BridgeError('SELECTION_REFUSED', 'Experiment refused: confirmation needs an interactive terminal', {
        reason: 'confirmation needs an interactive terminal',
      }));
    }
    let allowlist: ExportAllowlist | undefined;
    let store: SnapshotStore | undefined;
    let nativeRoot: NativeCaptureRoot | undefined;
    if (plan.kind !== 'nested-listing') {
      // Both download experiments read the allowlist from the verified data root.
      store = await services.openStore(cancel.signal);
      allowlist = await loadAllowlist(store);
      if (plan.kind === 'rmdoc-download') {
        if (services.openNativeRoot === undefined) {
          return printFailure(term, new BridgeError('STORAGE_REFUSED', 'Storage refused: the native folder is not available', { reason: 'the native folder is not available' }));
        }
        nativeRoot = await services.openNativeRoot(cancel.signal);
      }
    }
    const code = confirmationCode();
    term.out('');
    term.out(`  To run exactly this plan, type:  ${plan.experiment} ${code}`);
    term.out('  Anything else cancels. Nothing is sent before a correct confirmation.');
    const answer = await term.readLine(cancel.signal);
    if (cancel.signal.aborted) return printFailure(term, new BridgeError('CANCELLED', 'The command was cancelled; nothing further was sent', {}));
    if (!confirmationMatches(answer, plan.experiment, code)) {
      return printFailure(term, new BridgeError('SELECTION_REFUSED', 'Experiment refused: confirmation did not match; nothing was sent', {
        reason: 'confirmation did not match',
      }));
    }
    const report = await runExperiment(plan, policy, {
      signal: cancel.signal,
      ...(services.deadlineMs === undefined ? {} : { deadlineMs: services.deadlineMs }),
      ...(allowlist === undefined ? {} : { allowlist }),
      ...(store === undefined ? {} : { store }),
      ...(services.downloadLimits === undefined ? {} : { downloadLimits: services.downloadLimits }),
      ...(nativeRoot === undefined ? {} : { nativeRoot }),
    });
    term.out('');
    if (report.error !== null) {
      const exit = printFailure(term, report.error);
      row(term, 'Requests', `${report.requestsUsed} of ${report.sequenceLength} (the experiment stopped; no retry)`);
      return exit;
    }
    const result = report.result!;
    row(term, 'Result', 'OK - experiment completed as planned');
    if (result.kind === 'nested-listing') {
      row(term, 'Final folder', `depth ${result.depth}: ${result.entryCount} entries (folders ${result.folders}, documents ${result.documents}, other ${result.other}, unusable ${result.unusable})`);
    } else if (result.kind === 'pdf-download') {
      row(term, 'Snapshot', result.snapshotId);
      row(term, 'Size', `${result.bytes} bytes; basic PDF format validation passed`);
    } else {
      // Counts only: no identifiers, no names, no coordinates.
      const s = result.structure;
      row(term, 'Capture', result.captureId);
      row(term, 'Size', `${result.bytes} bytes; notebook archive structure validated, document identifier matched`);
      row(term, 'Content', `${s.pages} page(s), ${s.pagesWithInk} with ink; ${s.inkStrokes} pen strokes, ${s.points} points; ${s.erasedItems} erased item(s); point format ${s.pointVersions.length === 0 ? 'none' : s.pointVersions.join(',')}`);
      row(term, 'Pages', `${s.missingPages} missing, ${s.incompletePages} incomplete, ${s.blankPages} blank; every listed page read in full: ${s.complete ? 'yes' : 'NO'}`);
      row(term, 'Source', 'unchanged during the capture (ModifiedClient known before and after, and equal)');
      row(term, 'Protection', `archive and manifest read-only, verified: ${result.readOnlyApplied ? 'yes' : 'NO'}`);
    }
    row(term, 'Requests', `${report.requestsUsed} of ${report.sequenceLength}`);
    return EXIT.OK;
  } catch (error) {
    return printFailure(term, error);
  } finally {
    if (policy !== null) discardExperimentPolicy(policy); // the sequence ends with the command, whatever happened
    cancel.dispose();
  }
}

/** Runs one of the Stage 1C-6 commands. Never throws: unexpected errors become the generic message. */
export async function runCommand(command: CommandName, argv: readonly string[], services: CliServices): Promise<number> {
  try {
    if (command === 'list') return await runList(argv, services);
    if (command === 'export') return await runExport(argv, services);
    return await runExperimentCommand(argv, services);
  } catch {
    services.terminal.err(`Error: ${GENERIC_INTERNAL_MESSAGE}`);
    return EXIT.INTERNAL;
  }
}
