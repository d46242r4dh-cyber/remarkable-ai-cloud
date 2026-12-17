// NetworkGuard: the single gate for every network request the application makes.
//
// Stage 1B production policy (PRODUCTION_POLICY below) permits exactly one
// request shape: method GET, protocol HTTP, the tablet's USB address, port 80,
// path /documents/. Any other host, port, protocol, method, path, query, fragment or URL credential
// is rejected before a request is made. Ollama is NOT permitted in Stage 1B.
//
// Policies are only honoured if they were created by this module (tracked in a
// private WeakSet), so a look-alike object cannot widen access.
//
// The loopback test policy exists only for automated tests. It can reach
// 127.0.0.1 only, keeps the same method and path restrictions, can only be
// created inside the Node.js test runner, and is never used by the CLI. Its
// optional test hooks (route verification stand-ins) are stored privately and
// are only ever returned for an approved loopback policy, never for production.
//
// Stage 1C (STAGE-1C-TECHNICAL-PLAN.md §4.3) adds EXPERIMENT policies for
// candidate endpoint templates. An experiment policy is a code-defined, frozen
// policy that permits the root listing plus exactly ONE candidate template,
// under a fixed request budget enforced here. Experiment names come only from
// the fixed EXPERIMENT_DEFINITIONS table; each physical experiment policy can be
// created at most once per process, so its budget cannot be reset by creating
// it again. The production policy is unchanged and permits no candidate. The
// existence of an experiment policy is not an authorization to send anything:
// every physical experiment needs the owner's separate approval.
//
// Stage 1C-6 (Part G): a PHYSICAL experiment policy is bound to an immutable,
// exact request SEQUENCE (request n must be template t with identifier x); a
// request count alone no longer suffices. Any refused request, a request while
// another is in flight, a failed or cancelled request, or the end of the
// command stops the sequence for good. Physical experiment requests are not
// authorized at all in this stage (PHYSICAL_EXPERIMENTS_ENABLED is false); the
// `bridge experiment` command checks the same gate before asking for
// confirmation.

import { BridgeError } from '../errors.ts';
import { endpointRequest, isDownloadTemplate, isTemplateName, resolveEndpointRequest } from '../device/endpoints.ts';
import type { EndpointRequest, TemplateName } from '../device/endpoints.ts';
import type { DocumentId } from '../device/identifiers.ts';

export interface NetworkPolicy {
  readonly name: 'production' | 'loopback-test' | 'experiment' | 'loopback-experiment' | 'loopback-export-test';
  readonly protocol: 'http:';
  readonly hostname: string;
  readonly port: number;
  readonly methods: readonly string[];
  readonly paths: readonly string[];
  /** Endpoint templates this policy permits (production: the root listing only). */
  readonly templates: readonly TemplateName[];
  /** Experiment name, for experiment policies only. */
  readonly experiment?: ExperimentName;
}

const approvedPolicies = new WeakSet<object>();
/** Policies whose requests use the real (production) USB transport. */
const physicalPolicies = new WeakSet<object>();

/**
 * Production policy: the root listing and, since batch B1 (owner-authorized
 * promotion, 2026-12-14), exactly ONE nested-listing form: the trailing-slash
 * form `GET /documents/<id>/`. Experiment E1 verified it on the tablet for one
 * empty top-level folder only. Deeper nesting and non-empty folders are NOT
 * physically verified: they rely on the same per-response checks (parent
 * consistency, cycles, depth and request limits) as everything else. The
 * no-slash form is never permitted next to it, and the template keeps its
 * original name so that the history of the experiment stays traceable.
 * Downloads, uploads and every other operation remain impossible here.
 */
export const PRODUCTION_POLICY: NetworkPolicy = Object.freeze({
  name: 'production',
  protocol: 'http:',
  hostname: '10.11.99.1',
  port: 80,
  methods: Object.freeze(['GET']),
  paths: Object.freeze(['/documents/']),
  templates: Object.freeze(['listRoot', 'listFolderCandidateTrailingSlash'] as TemplateName[]),
});
approvedPolicies.add(PRODUCTION_POLICY);
physicalPolicies.add(PRODUCTION_POLICY);

/** The nested-listing form promoted into production (B1: the trailing-slash form), or null. */
export function promotedFolderTemplate(): 'listFolderCandidateNoSlash' | 'listFolderCandidateTrailingSlash' | null {
  return PRODUCTION_POLICY.templates.find((t): t is 'listFolderCandidateNoSlash' | 'listFolderCandidateTrailingSlash' =>
    t === 'listFolderCandidateNoSlash' || t === 'listFolderCandidateTrailingSlash') ?? null;
}

/**
 * Fixed experiment definitions: each names exactly one candidate template and
 * the largest request budget it may ever be given (STAGE-1C-TECHNICAL-PLAN.md
 * §13: at most 10 requests per command). The nested-listing form to use is not
 * chosen yet (decision D-H2 deferred); both forms are defined only as separate,
 * mutually exclusive experiments. E3e adds `rmdoc-download`: the same sequence as
 * `pdf-download`, with the native notebook archive (.rmdoc) as its download form.
 */
export const EXPERIMENT_DEFINITIONS = Object.freeze({
  'nested-listing-no-slash': Object.freeze({ candidate: 'listFolderCandidateNoSlash' as TemplateName, maxRequests: 9 }),
  'nested-listing-trailing-slash': Object.freeze({ candidate: 'listFolderCandidateTrailingSlash' as TemplateName, maxRequests: 9 }),
  'pdf-download': Object.freeze({ candidate: 'downloadPdfCandidate' as TemplateName, maxRequests: 10 }),
  'rmdoc-download': Object.freeze({ candidate: 'downloadRmdocCandidate' as TemplateName, maxRequests: 10 }),
});

export type ExperimentName = keyof typeof EXPERIMENT_DEFINITIONS;

/** Remaining request budget of each experiment policy (private; never reset). */
const budgets = new WeakMap<object, { remaining: number }>();
/** Physical experiments already created in this process (one policy per experiment). */
const createdExperiments = new Set<string>();

/**
 * The tablet's USB network link, as observed in Stage 1B (TESTING.md §8): the
 * tablet is 10.11.99.1 on 10.11.99.0/29 and the PC gets an address in that
 * subnet on a Remote NDIS adapter, with no gateway.
 */
export const USB_LINK = Object.freeze({
  tabletAddress: PRODUCTION_POLICY.hostname,
  networkAddress: '10.11.99.0',
  prefixLength: 29,
  netmask: '255.255.255.248',
  /** Heuristic adapter identification (not device authentication). */
  adapterDescriptionPattern: /Remote NDIS/i,
});

function violation(reason: string): BridgeError {
  return new BridgeError('POLICY_VIOLATION', `Network policy violation: ${reason}`, { reason });
}

export function isApprovedPolicy(policy: unknown): policy is NetworkPolicy {
  return typeof policy === 'object' && policy !== null && approvedPolicies.has(policy);
}

/** True only inside the Node.js test runner (gate for test-only mechanisms, also used by the storage boundary). */
export function isTestRunnerContext(): boolean {
  const ctx = process.env.NODE_TEST_CONTEXT;
  return typeof ctx === 'string' && ctx.length > 0;
}

/** A verified local route, as produced by the USB route verification (or a test stand-in). */
export interface VerifiedRoute {
  /** Local source address the connection must be bound to and must actually use. */
  readonly localAddress: string;
}

/** Test-only hooks for the loopback policy. */
export interface LoopbackTestHooks {
  /** Replaces USB route verification. Default: localAddress 127.0.0.1. */
  readonly verifyRoute?: (signal?: AbortSignal) => Promise<VerifiedRoute>;
  /** Binds the socket to this address instead of the verified one (to test the post-connect check). */
  readonly bindAddressOverride?: string;
  /** Replaces the socket factory (must return a node:net Socket), e.g. one that never connects. */
  readonly connect?: (options: { host: string; port: number; localAddress: string }) => unknown;
}

const loopbackHooks = new WeakMap<object, LoopbackTestHooks>();

/** Test-only: loopback mock-tablet policy. Throws outside the Node.js test runner. */
export function createLoopbackTestPolicy(port: number, hooks: LoopbackTestHooks = {}): NetworkPolicy {
  if (!isTestRunnerContext()) {
    throw violation('loopback test policy is only available inside the Node.js test runner');
  }
  checkLoopbackPort(port);
  const policy: NetworkPolicy = Object.freeze({
    name: 'loopback-test',
    protocol: 'http:',
    hostname: '127.0.0.1',
    port,
    methods: PRODUCTION_POLICY.methods,
    paths: PRODUCTION_POLICY.paths,
    templates: PRODUCTION_POLICY.templates,
  });
  approvedPolicies.add(policy);
  loopbackHooks.set(policy, Object.freeze({ ...hooks }));
  return policy;
}

function checkLoopbackPort(port: number): void {
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw violation('loopback test port must be an integer between 1024 and 65535');
  }
}

function experimentDefinition(experiment: unknown, maxRequests: unknown) {
  if (typeof experiment !== 'string' || !Object.hasOwn(EXPERIMENT_DEFINITIONS, experiment)) {
    throw violation('unknown experiment');
  }
  const definition = EXPERIMENT_DEFINITIONS[experiment as ExperimentName];
  if (!isTemplateName(definition.candidate)) throw violation('unknown experiment');
  if (typeof maxRequests !== 'number' || !Number.isInteger(maxRequests) || maxRequests < 1 || maxRequests > definition.maxRequests) {
    throw violation('experiment request budget out of range');
  }
  return definition;
}

function experimentPolicy(
  name: 'experiment' | 'loopback-experiment',
  hostname: string,
  port: number,
  experiment: ExperimentName,
  candidate: TemplateName,
): NetworkPolicy {
  return Object.freeze({
    name,
    protocol: 'http:',
    hostname,
    port,
    methods: PRODUCTION_POLICY.methods,
    paths: PRODUCTION_POLICY.paths,
    templates: Object.freeze(['listRoot', candidate] as TemplateName[]),
    experiment,
  });
}

// ---- exact request sequences (Stage 1C-6) -----------------------------------

/**
 * STAGE GATE: no physical experiment request is authorized in Stage 1C-6. Each
 * physical experiment needs the owner's separate authorization and a reviewed
 * change that opens this gate for it. Loopback policies are not affected.
 */
export const PHYSICAL_EXPERIMENTS_ENABLED: boolean = false;

/** One authorized request of an experiment sequence: a template and, where the template needs one, an identifier. */
export interface ExperimentStep {
  readonly template: TemplateName;
  readonly id: DocumentId | null;
}

interface FrozenStep {
  readonly template: TemplateName;
  readonly idValue: string | null;
}

interface SequenceState {
  readonly steps: readonly FrozenStep[];
  /** Index of the next step; advanced when a request is authorized (never refunded). */
  position: number;
  /** A request has been authorized and has not been settled yet. */
  inFlight: boolean;
  /** Stopped for good (refusal, failure, cancellation, concurrent attempt or command end). */
  halted: boolean;
}

/** Sequence state of sequence-bound experiment policies (private; never reset). */
const sequences = new WeakMap<object, SequenceState>();

/** Templates of an experiment policy: the root listing, any PROMOTED nested-listing form (download experiments only), the candidate. */
function sequenceTemplates(definition: { candidate: TemplateName }, promoted: TemplateName | null): TemplateName[] {
  const templates: TemplateName[] = ['listRoot'];
  if (isDownloadTemplate(definition.candidate) && promoted !== null) templates.push(promoted);
  templates.push(definition.candidate);
  return templates;
}

/**
 * Validates and copies a sequence: 1..definition maximum steps, the first is
 * the root listing, every step uses a template of the policy with exactly the
 * identifier it needs, and the candidate is requested at least once. The copy
 * holds identifier strings, so later changes to the caller's objects have no
 * effect.
 */
function freezeSequence(sequence: unknown, maxRequests: number, templates: readonly TemplateName[], candidate: TemplateName): readonly FrozenStep[] {
  if (!Array.isArray(sequence)) throw violation('experiment sequence required');
  if (sequence.length < 1 || sequence.length > maxRequests) throw violation('experiment sequence length out of range');
  const steps = sequence.map((step: unknown) => {
    if (typeof step !== 'object' || step === null) throw violation('invalid experiment sequence');
    const { template, id } = step as { template?: unknown; id?: unknown };
    if (!isTemplateName(template) || !templates.includes(template)) throw violation('invalid experiment sequence');
    let request: EndpointRequest;
    try {
      request = id === null || id === undefined ? endpointRequest(template) : endpointRequest(template, id as DocumentId);
    } catch {
      throw violation('invalid experiment sequence');
    }
    const resolved = resolveEndpointRequest(request);
    return Object.freeze({ template: resolved.template, idValue: resolved.idValue });
  });
  if (steps[0]!.template !== 'listRoot') throw violation('experiment sequence must start with the root listing');
  if (!steps.some((s) => s.template === candidate)) throw violation('experiment sequence does not use its candidate');
  return Object.freeze(steps);
}

function halt(state: SequenceState, budget: { remaining: number } | undefined): void {
  state.halted = true;
  state.inFlight = false;
  if (budget !== undefined) budget.remaining = 0;
}

/**
 * Physical experiment policy for the tablet (production transport, full route
 * verification), bound to an exact request sequence (Stage 1C-6). At most one
 * per experiment per process. Creating it sends nothing and authorizes
 * nothing: while PHYSICAL_EXPERIMENTS_ENABLED is false every request under it
 * is refused, and each physical experiment needs the owner's separate approval.
 */
export function createExperimentPolicy(experiment: ExperimentName, sequence: readonly ExperimentStep[]): NetworkPolicy {
  if (typeof experiment !== 'string' || !Object.hasOwn(EXPERIMENT_DEFINITIONS, experiment)) throw violation('unknown experiment');
  const definition = EXPERIMENT_DEFINITIONS[experiment];
  const promoted = promotedFolderTemplate();
  // B1 promotion: once a nested-listing form is in production, no nested-listing
  // experiment may run any more (the other form must never be tried beside it,
  // and the promoted one needs no experiment).
  if (promoted !== null && !isDownloadTemplate(definition.candidate)) {
    throw violation('nested-listing experiments are closed: a nested-listing form is already promoted');
  }
  const templates = sequenceTemplates(definition, promoted);
  const steps = freezeSequence(sequence, definition.maxRequests, templates, definition.candidate);
  if (createdExperiments.has(experiment)) throw violation('experiment policy already created in this process');
  createdExperiments.add(experiment);
  const policy: NetworkPolicy = Object.freeze({
    ...experimentPolicy('experiment', PRODUCTION_POLICY.hostname, PRODUCTION_POLICY.port, experiment, definition.candidate),
    templates: Object.freeze(templates),
  });
  approvedPolicies.add(policy);
  physicalPolicies.add(policy);
  budgets.set(policy, { remaining: steps.length });
  sequences.set(policy, { steps, position: 0, inFlight: false, halted: false });
  return policy;
}

/**
 * Test-only: loopback experiment policy bound to an exact sequence, with the
 * same enforcement as a physical one (but not subject to the physical stage
 * gate). `promotedFolderTemplate` simulates a promoted nested-listing form for
 * download experiments. Throws outside the Node.js test runner.
 */
export function createLoopbackSequenceExperimentPolicy(
  port: number,
  experiment: ExperimentName,
  sequence: readonly ExperimentStep[],
  options: { readonly hooks?: LoopbackTestHooks; readonly promotedFolderTemplate?: 'listFolderCandidateNoSlash' | 'listFolderCandidateTrailingSlash' } = {},
): NetworkPolicy {
  if (!isTestRunnerContext()) {
    throw violation('loopback test policy is only available inside the Node.js test runner');
  }
  checkLoopbackPort(port);
  if (typeof experiment !== 'string' || !Object.hasOwn(EXPERIMENT_DEFINITIONS, experiment)) throw violation('unknown experiment');
  const definition = EXPERIMENT_DEFINITIONS[experiment];
  const templates = sequenceTemplates(definition, options.promotedFolderTemplate ?? null);
  const steps = freezeSequence(sequence, definition.maxRequests, templates, definition.candidate);
  const policy: NetworkPolicy = Object.freeze({
    ...experimentPolicy('loopback-experiment', '127.0.0.1', port, experiment, definition.candidate),
    templates: Object.freeze(templates),
  });
  approvedPolicies.add(policy);
  budgets.set(policy, { remaining: steps.length });
  sequences.set(policy, { steps, position: 0, inFlight: false, halted: false });
  loopbackHooks.set(policy, Object.freeze({ ...(options.hooks ?? {}) }));
  return policy;
}

/** True when requests under this approved experiment policy may be executed in this stage (loopback always; physical only when the gate is open). */
export function experimentExecutionPermitted(policy: NetworkPolicy): boolean {
  if (!isApprovedPolicy(policy) || !budgets.has(policy)) return false;
  return !physicalPolicies.has(policy) || PHYSICAL_EXPERIMENTS_ENABLED;
}

/**
 * Settles the request most recently authorized under a sequence-bound policy:
 * ok = the response was received and accepted; otherwise the sequence stops
 * for good. No effect for other policies. For the client module only
 * (statically enforced).
 */
export function settleEndpointRequest(policy: NetworkPolicy, ok: boolean): void {
  const state = isApprovedPolicy(policy) ? sequences.get(policy) : undefined;
  if (state === undefined) return;
  if (!state.inFlight || !ok) {
    halt(state, budgets.get(policy));
    return;
  }
  state.inFlight = false;
}

/** Stops a sequence-bound policy for good (end of the command, whatever its outcome). No effect for other policies. */
export function closeExperimentSequence(policy: NetworkPolicy): void {
  const state = isApprovedPolicy(policy) ? sequences.get(policy) : undefined;
  if (state !== undefined) halt(state, budgets.get(policy));
}

/** Progress of a sequence-bound policy (counts only), or null for other policies. */
export function experimentSequenceStatus(policy: NetworkPolicy): { readonly length: number; readonly position: number; readonly inFlight: boolean; readonly halted: boolean } | null {
  if (!isApprovedPolicy(policy)) throw violation('unapproved network policy');
  const state = sequences.get(policy);
  if (state === undefined) return null;
  return Object.freeze({ length: state.steps.length, position: state.position, inFlight: state.inFlight, halted: state.halted });
}

/**
 * Stage 1C-7A: exact policy-to-plan comparison. True only when `policy` is an
 * approved, sequence-bound experiment policy of `experiment` that has not been
 * used (position 0, nothing in flight, not stopped, full budget) and whose
 * frozen sequence equals `steps` step by step: same templates and the same
 * identifiers, in the same order. Returns a boolean only; the frozen steps and
 * identifiers are never revealed.
 */
export function experimentSequenceMatches(policy: NetworkPolicy, experiment: ExperimentName, steps: readonly ExperimentStep[]): boolean {
  if (!isApprovedPolicy(policy)) return false;
  const state = sequences.get(policy);
  const budget = budgets.get(policy);
  if (state === undefined || budget === undefined || policy.experiment !== experiment) return false;
  if (state.position !== 0 || state.inFlight || state.halted || budget.remaining !== state.steps.length) return false;
  if (!Array.isArray(steps) || steps.length !== state.steps.length) return false;
  for (let i = 0; i < steps.length; i++) {
    const step: unknown = steps[i];
    if (typeof step !== 'object' || step === null) return false;
    const { template, id } = step as { template?: unknown; id?: unknown };
    if (!isTemplateName(template)) return false;
    let resolved;
    try {
      resolved = resolveEndpointRequest(id === null || id === undefined ? endpointRequest(template) : endpointRequest(template, id as DocumentId));
    } catch {
      return false;
    }
    const frozen = state.steps[i]!;
    if (resolved.template !== frozen.template || resolved.idValue !== frozen.idValue) return false;
  }
  return true;
}

/** Test-only: loopback experiment policy with the same rules and budget enforcement. Throws outside the test runner. */
export function createLoopbackExperimentPolicy(
  port: number,
  experiment: ExperimentName,
  maxRequests: number,
  hooks: LoopbackTestHooks = {},
): NetworkPolicy {
  if (!isTestRunnerContext()) {
    throw violation('loopback test policy is only available inside the Node.js test runner');
  }
  checkLoopbackPort(port);
  const definition = experimentDefinition(experiment, maxRequests);
  const policy = experimentPolicy('loopback-experiment', '127.0.0.1', port, experiment, definition.candidate);
  approvedPolicies.add(policy);
  budgets.set(policy, { remaining: maxRequests });
  loopbackHooks.set(policy, Object.freeze({ ...hooks }));
  return policy;
}

/**
 * Test-only (Stage 1C-5): loopback policy for synthetic export tests. Permits
 * the root listing, at most one nested-listing form and the download
 * template, with a request budget like an experiment. Never physical: no such
 * policy exists for the tablet (promotion of candidate endpoints is a later,
 * separately approved step). Throws outside the Node.js test runner.
 */
export function createLoopbackExportTestPolicy(
  port: number,
  folderTemplate: 'listFolderCandidateNoSlash' | 'listFolderCandidateTrailingSlash' | null,
  maxRequests: number,
  hooks: LoopbackTestHooks = {},
): NetworkPolicy {
  if (!isTestRunnerContext()) {
    throw violation('loopback test policy is only available inside the Node.js test runner');
  }
  checkLoopbackPort(port);
  if (!Number.isInteger(maxRequests) || maxRequests < 1 || maxRequests > 20) {
    throw violation('invalid experiment budget');
  }
  const templates: TemplateName[] = ['listRoot'];
  if (folderTemplate !== null) templates.push(folderTemplate);
  templates.push('downloadPdfCandidate');
  const policy: NetworkPolicy = Object.freeze({
    name: 'loopback-export-test',
    protocol: 'http:',
    hostname: '127.0.0.1',
    port,
    methods: PRODUCTION_POLICY.methods,
    paths: PRODUCTION_POLICY.paths,
    templates: Object.freeze(templates),
  });
  approvedPolicies.add(policy);
  budgets.set(policy, { remaining: maxRequests });
  loopbackHooks.set(policy, Object.freeze({ ...hooks }));
  return policy;
}


/** True for approved experiment policies (physical or loopback). */
export function isExperimentPolicy(policy: unknown): boolean {
  return isApprovedPolicy(policy) && budgets.has(policy);
}

/** Requests an experiment policy may still authorize (null for non-experiment policies). */
export function experimentBudgetRemaining(policy: NetworkPolicy): number | null {
  if (!isApprovedPolicy(policy)) throw violation('unapproved network policy');
  return budgets.get(policy)?.remaining ?? null;
}

/** True when requests under this policy must use the real USB transport (production and physical experiments). */
export function usesProductionTransport(policy: NetworkPolicy): boolean {
  return isApprovedPolicy(policy) && physicalPolicies.has(policy);
}

/** Returns the test hooks of an approved loopback policy. Throws for any other policy, including production. */
export function loopbackTestHooks(policy: NetworkPolicy): LoopbackTestHooks {
  const hooks = isApprovedPolicy(policy) && !physicalPolicies.has(policy) ? loopbackHooks.get(policy) : undefined;
  if (hooks === undefined) throw violation('test hooks are only available for the loopback test policy');
  return hooks;
}

function defaultPort(protocol: string): number {
  if (protocol === 'http:') return 80;
  if (protocol === 'https:') return 443;
  return Number.NaN;
}

/** Printable ASCII without space: anything else (control, whitespace, Unicode) is refused in a raw URL. */
const RAW_URL_CHARACTERS = /^[\x21-\x7e]+$/;

/**
 * Shared URL checks. The order of the Stage 1B checks (and therefore their
 * reasons) is unchanged; the Stage 1C raw-string checks run last, so they only
 * refuse URLs that the Stage 1B checks would have accepted after normalization.
 */
function checkUrl(rawUrl: unknown, method: unknown, policy: NetworkPolicy, pathAllowed: (pathname: string) => boolean): URL {
  if (!isApprovedPolicy(policy)) throw violation('unapproved network policy');
  if (typeof method !== 'string' || !policy.methods.includes(method)) {
    throw violation('request method not permitted');
  }
  if (typeof rawUrl !== 'string') throw violation('malformed URL');

  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw violation('malformed URL');
  }

  if (url.protocol !== policy.protocol) throw violation('protocol not permitted');
  if (url.username !== '' || url.password !== '') throw violation('URL credentials not permitted');
  if (url.hostname !== policy.hostname) throw violation('host not permitted');
  const port = url.port === '' ? defaultPort(url.protocol) : Number(url.port);
  if (port !== policy.port) throw violation('port not permitted');
  if (!pathAllowed(url.pathname)) throw violation('path not permitted');
  if (url.search !== '' || url.hash !== '') throw violation('query strings and fragments not permitted');

  // Stage 1C raw-string checks: the WHATWG parser silently normalizes dot
  // segments, backslashes, case, tabs and newlines, so the raw text must
  // already be canonical. The only accepted variant is an explicit default
  // port such as ":80" (Stage 1B compatibility for the root listing).
  if (!RAW_URL_CHARACTERS.test(rawUrl)) throw violation('non-canonical URL characters not permitted');
  if (rawUrl.includes('?') || rawUrl.includes('#')) throw violation('query strings and fragments not permitted');
  if (rawUrl.includes('%')) throw violation('percent-encoding not permitted');
  if (rawUrl.includes('\\')) throw violation('backslashes not permitted');
  const explicitDefaultPort = `${url.protocol}//${url.hostname}:${defaultPort(url.protocol)}${url.pathname}`;
  if (rawUrl !== url.href && !(url.port === '' && rawUrl === explicitDefaultPort)) {
    throw violation('non-canonical URL not permitted');
  }

  return url;
}

/**
 * Validates a raw URL against an approved static policy (Stage 1B interface).
 * Only the policy's fixed paths are reachable this way; templated paths and
 * experiment policies require authorizeEndpointRequest().
 */
export function assertRequestAllowed(rawUrl: string, method: string, policy: NetworkPolicy): URL {
  if (isApprovedPolicy(policy) && budgets.has(policy)) {
    throw violation('experiment policies accept only endpoint requests');
  }
  return checkUrl(rawUrl, method, policy, (pathname) => policy.paths.includes(pathname));
}

function originOf(policy: NetworkPolicy): string {
  return `${policy.protocol}//${policy.hostname}${policy.port === defaultPort(policy.protocol) ? '' : `:${policy.port}`}`;
}

/**
 * Authorizes one endpoint request under a policy and returns its URL. The
 * request must have been built by endpointRequest() with a validated
 * identifier, its template must be permitted by the policy, and the resulting
 * URL must pass every check above with an exact template match.
 *
 * BUDGET: for an experiment policy, a successful authorization consumes one
 * request from the budget immediately (synchronously, before route
 * verification or any network activity). It is never refunded, whatever
 * happens afterwards (route refusal, connection failure, timeout, abort, HTTP
 * error), so failed attempts cannot become retries. A request refused here
 * consumes nothing and never reaches the transport.
 */
export function authorizeEndpointRequest(request: EndpointRequest, policy: NetworkPolicy): URL {
  if (!isApprovedPolicy(policy)) throw violation('unapproved network policy');
  // Stage gate (1C-6): no physical experiment request in this stage. Checked
  // first, so a refusal here neither consumes nor stops the sequence.
  if (physicalPolicies.has(policy) && budgets.has(policy) && !PHYSICAL_EXPERIMENTS_ENABLED) {
    throw violation('physical experiments are not enabled in this stage');
  }
  const sequence = sequences.get(policy);
  const budget = budgets.get(policy);
  try {
    const endpoint = resolveEndpointRequest(request);
    if (!policy.templates.includes(endpoint.template)) throw violation('endpoint not permitted by this policy');
    const url = checkUrl(originOf(policy) + endpoint.path, endpoint.method, policy, (pathname) => {
      if (pathname !== endpoint.path) return false;
      const match = endpoint.pattern.exec(pathname);
      if (match === null) return false;
      return endpoint.idValue === null ? match[1] === undefined : match[1] === endpoint.idValue;
    });
    if (sequence !== undefined) {
      // Exact sequence (1C-6): the request must be the next step, with the same
      // template and identifier, and no other request may be in flight.
      if (sequence.halted) throw violation('experiment sequence stopped');
      if (sequence.inFlight) throw violation('experiment request already in progress');
      if (sequence.position >= sequence.steps.length) throw violation('experiment sequence complete');
      const expected = sequence.steps[sequence.position]!;
      if (expected.template !== endpoint.template || expected.idValue !== endpoint.idValue) {
        throw violation('request does not match the authorized experiment sequence');
      }
    }
    if (budget !== undefined) {
      if (budget.remaining <= 0) throw violation('experiment request budget exhausted');
      budget.remaining -= 1;
    }
    if (sequence !== undefined) {
      sequence.position += 1;
      sequence.inFlight = true;
    }
    return url;
  } catch (err) {
    // Any refusal stops a sequence-bound policy for good: no unauthorized continuation.
    if (sequence !== undefined) halt(sequence, budget);
    throw err;
  }
}

/** True for --use-env-proxy in any spelling Node.js accepts: `_` for `-`, `=value`, quoted. */
function isProxyFlag(token: string): boolean {
  const unquoted = token.replace(/^["']+|["']+$/g, '');
  const name = unquoted.split('=')[0]!.replaceAll('_', '-').toLowerCase();
  return name === '--use-env-proxy';
}

/**
 * Refuses to run when Node.js proxy routing is switched on. The transport uses a
 * private http.Agent, which ignores proxy settings (verified, TESTING.md §9), so
 * this is a second layer that also keeps the policy explicit. It no longer
 * inspects Node's internal fetch dispatcher: the application does not use fetch.
 *
 * HTTP_PROXY, HTTPS_PROXY and NO_PROXY are not refused on their own: Node.js
 * ignores them unless proxy routing is switched on, which is refused here.
 */
export function assertNoProxyConfiguration(
  env: Record<string, string | undefined> = process.env,
  execArgv: readonly string[] = process.execArgv,
): void {
  const flag = env.NODE_USE_ENV_PROXY?.trim();
  if (flag !== undefined && flag !== '' && flag !== '0') {
    throw violation('environment proxy routing (NODE_USE_ENV_PROXY) is not permitted');
  }
  const nodeOptions = (env.NODE_OPTIONS ?? '').split(/\s+/).filter((t) => t !== '');
  if ([...execArgv, ...nodeOptions].some(isProxyFlag)) {
    throw violation('environment proxy routing (--use-env-proxy) is not permitted');
  }
}
