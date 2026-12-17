// Stage 1C-6 (Part G): exact request-sequence authorization in the network
// guard, the physical stage gate, and experiment plans/budgets. No request is
// sent in this file: only authorization decisions are exercised. SYNTHETIC
// identifiers only.

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { endpointRequest } from '../../src/device/endpoints.ts';
import type { EndpointRequest } from '../../src/device/endpoints.ts';
import { parseDocumentId } from '../../src/device/identifiers.ts';
import type { DocumentId } from '../../src/device/identifiers.ts';
import {
  PHYSICAL_EXPERIMENTS_ENABLED,
  PRODUCTION_POLICY,
  authorizeEndpointRequest,
  closeExperimentSequence,
  createExperimentPolicy,
  createLoopbackExperimentPolicy,
  createLoopbackSequenceExperimentPolicy,
  createLoopbackTestPolicy,
  experimentBudgetRemaining,
  experimentExecutionPermitted,
  experimentSequenceStatus,
  isApprovedPolicy,
  settleEndpointRequest,
  usesProductionTransport,
} from '../../src/safety/networkGuard.ts';
import type { ExperimentStep, NetworkPolicy } from '../../src/safety/networkGuard.ts';
import {
  CODE_ALPHABET,
  CODE_LENGTH,
  E1_MAX_DEPTH,
  EXPORT_MAX_DEPTH,
  PHYSICAL_TEST_BUDGETS,
  confirmationCode,
  confirmationMatches,
  describePlan,
  planExperiment,
} from '../../src/experiment/experimentPlan.ts';
import { BridgeError } from '../../src/errors.ts';
import { sid } from '../fixtures/syntheticTree.ts';

const id = (n: number): DocumentId => parseDocumentId(sid(n));
const ROOT: ExperimentStep = Object.freeze({ template: 'listRoot', id: null });
const folderStep = (n: number): ExperimentStep => ({ template: 'listFolderCandidateTrailingSlash', id: id(n) });
let nextPort = 51000;

function sequencePolicy(steps: readonly ExperimentStep[] = [ROOT, folderStep(1), folderStep(2)]): NetworkPolicy {
  return createLoopbackSequenceExperimentPolicy(nextPort++, 'nested-listing-trailing-slash', steps);
}

function refused(fn: () => unknown, reason: RegExp): void {
  assert.throws(fn, (err: unknown) => {
    assert.ok(err instanceof BridgeError, String(err));
    assert.equal(err.code, 'POLICY_VIOLATION');
    assert.match(err.message, reason);
    return true;
  });
}

const req = (step: ExperimentStep): EndpointRequest => (step.id === null ? endpointRequest(step.template) : endpointRequest(step.template, step.id));

/** Authorizes and settles one step successfully. */
function run(policy: NetworkPolicy, step: ExperimentStep): void {
  authorizeEndpointRequest(req(step), policy);
  settleEndpointRequest(policy, true);
}

describe('exact sequence authorization', () => {
  test('the exact sequence is authorized in order, once; then every request is refused', () => {
    const policy = sequencePolicy();
    assert.deepEqual(experimentSequenceStatus(policy), { length: 3, position: 0, inFlight: false, halted: false });
    assert.equal(authorizeEndpointRequest(req(ROOT), policy).pathname, '/documents/');
    assert.deepEqual(experimentSequenceStatus(policy), { length: 3, position: 1, inFlight: true, halted: false });
    settleEndpointRequest(policy, true);
    run(policy, folderStep(1));
    run(policy, folderStep(2));
    assert.equal(experimentBudgetRemaining(policy), 0);
    refused(() => authorizeEndpointRequest(req(ROOT), policy), /sequence complete|budget/);
    refused(() => authorizeEndpointRequest(req(folderStep(2)), policy), /sequence stopped/);
  });

  test('a request out of order is refused and stops the sequence for good', () => {
    const policy = sequencePolicy();
    refused(() => authorizeEndpointRequest(req(folderStep(1)), policy), /does not match the authorized experiment sequence/);
    assert.equal(experimentSequenceStatus(policy)!.halted, true);
    refused(() => authorizeEndpointRequest(req(ROOT), policy), /sequence stopped/);
    assert.equal(experimentBudgetRemaining(policy), 0);
  });

  test('a request with another identifier is refused (same template, right position)', () => {
    const policy = sequencePolicy();
    run(policy, ROOT);
    refused(() => authorizeEndpointRequest(req(folderStep(9)), policy), /does not match/);
    refused(() => authorizeEndpointRequest(req(folderStep(1)), policy), /sequence stopped/);
  });

  test('the right identifier with another permitted template at that position is refused (template is compared)', () => {
    const steps = [ROOT, folderStep(1), { template: 'downloadPdfCandidate', id: id(5) }, folderStep(1)] as ExperimentStep[];
    const policy = createLoopbackSequenceExperimentPolicy(nextPort++, 'pdf-download', steps, { promotedFolderTemplate: 'listFolderCandidateTrailingSlash' });
    run(policy, ROOT);
    // Position 1 expects the folder listing of 1; a download of 1 has the same identifier and a permitted template.
    refused(() => authorizeEndpointRequest(endpointRequest('downloadPdfCandidate', id(1)), policy), /does not match/);
    assert.equal(experimentSequenceStatus(policy)!.halted, true);
  });

  test('a repeated request that is not part of the sequence is refused', () => {
    const policy = sequencePolicy();
    run(policy, ROOT);
    refused(() => authorizeEndpointRequest(req(ROOT), policy), /does not match/);
  });

  test('a repeated request that IS part of the sequence is authorized at its position', () => {
    const policy = createLoopbackSequenceExperimentPolicy(nextPort++, 'pdf-download', [ROOT, { template: 'downloadPdfCandidate', id: id(5) }, ROOT]);
    run(policy, ROOT);
    run(policy, { template: 'downloadPdfCandidate', id: id(5) });
    run(policy, ROOT);
    assert.deepEqual(experimentSequenceStatus(policy), { length: 3, position: 3, inFlight: false, halted: false });
  });

  test('an extra request after the last step is refused', () => {
    const policy = sequencePolicy([ROOT, folderStep(1)]);
    run(policy, ROOT);
    run(policy, folderStep(1));
    refused(() => authorizeEndpointRequest(req(folderStep(1)), policy), /sequence complete|budget/);
  });

  test('a template the policy does not permit is refused and stops the sequence', () => {
    const policy = sequencePolicy();
    refused(() => authorizeEndpointRequest(endpointRequest('listFolderCandidateNoSlash', id(1)), policy), /endpoint not permitted/);
    refused(() => authorizeEndpointRequest(req(ROOT), policy), /sequence stopped/);
  });

  test('a failed authorized request consumes its position and stops the sequence', () => {
    const policy = sequencePolicy();
    authorizeEndpointRequest(req(ROOT), policy);
    settleEndpointRequest(policy, false);
    assert.deepEqual(experimentSequenceStatus(policy), { length: 3, position: 1, inFlight: false, halted: true });
    refused(() => authorizeEndpointRequest(req(folderStep(1)), policy), /sequence stopped/);
  });

  test('a second request while one is in flight is refused and stops the sequence (no concurrent bypass)', () => {
    const policy = sequencePolicy();
    authorizeEndpointRequest(req(ROOT), policy);
    refused(() => authorizeEndpointRequest(req(folderStep(1)), policy), /already in progress/);
    settleEndpointRequest(policy, true); // a late success cannot revive it
    assert.equal(experimentSequenceStatus(policy)!.halted, true);
    refused(() => authorizeEndpointRequest(req(folderStep(1)), policy), /sequence stopped/);
  });

  test('many synchronous concurrent attempts authorize at most the single next step', () => {
    const policy = sequencePolicy();
    const results = Array.from({ length: 6 }, () => {
      try {
        authorizeEndpointRequest(req(ROOT), policy);
        return 'ok';
      } catch {
        return 'refused';
      }
    });
    assert.deepEqual(results, ['ok', 'refused', 'refused', 'refused', 'refused', 'refused']);
    assert.equal(experimentSequenceStatus(policy)!.halted, true);
  });

  test('a settle without an authorized request stops the sequence', () => {
    const policy = sequencePolicy();
    settleEndpointRequest(policy, true);
    assert.equal(experimentSequenceStatus(policy)!.halted, true);
  });

  test('closing the sequence (end of command) refuses everything afterwards', () => {
    const policy = sequencePolicy();
    run(policy, ROOT);
    closeExperimentSequence(policy);
    refused(() => authorizeEndpointRequest(req(folderStep(1)), policy), /sequence stopped/);
    assert.equal(experimentBudgetRemaining(policy), 0);
  });

  test('new request objects and new identifier tokens do not reset the position', () => {
    const policy = sequencePolicy([ROOT, folderStep(1)]);
    authorizeEndpointRequest(endpointRequest('listRoot'), policy);
    settleEndpointRequest(policy, true);
    authorizeEndpointRequest(endpointRequest('listFolderCandidateTrailingSlash', parseDocumentId(sid(1))), policy);
    settleEndpointRequest(policy, true);
    refused(() => authorizeEndpointRequest(endpointRequest('listFolderCandidateTrailingSlash', parseDocumentId(sid(1))), policy), /complete|budget/);
  });

  test('copied, spread or prototype-derived policies authorize nothing and leave the original untouched', () => {
    const policy = sequencePolicy();
    for (const forged of [{ ...policy }, Object.create(policy), JSON.parse(JSON.stringify(policy))]) {
      assert.equal(isApprovedPolicy(forged), false);
      refused(() => authorizeEndpointRequest(req(ROOT), forged as NetworkPolicy), /unapproved network policy/);
      settleEndpointRequest(forged as NetworkPolicy, true); // ignored
      closeExperimentSequence(forged as NetworkPolicy); // ignored
    }
    assert.deepEqual(experimentSequenceStatus(policy), { length: 3, position: 0, inFlight: false, halted: false });
  });

  test('the sequence is copied at creation: later changes to the caller objects have no effect', () => {
    const steps: ExperimentStep[] = [{ ...ROOT }, folderStep(1)];
    const policy = sequencePolicy(steps);
    steps.push(folderStep(2));
    (steps[1] as { id: DocumentId | null }).id = id(7);
    run(policy, ROOT);
    refused(() => authorizeEndpointRequest(req(folderStep(7)), policy), /does not match/);
    assert.equal(experimentSequenceStatus(policy)!.length, 2);
    assert.ok(Object.isFrozen(policy) && Object.isFrozen(policy.templates));
  });
});

describe('sequence validation at creation', () => {
  const invalid: [string, unknown, RegExp][] = [
    ['a count instead of a sequence', 3, /sequence required/],
    ['empty', [], /length out of range/],
    ['longer than the definition maximum (9)', [ROOT, ...Array.from({ length: 9 }, (_, i) => folderStep(i + 1))], /length out of range/],
    ['not starting at the root', [folderStep(1)], /must start with the root listing/],
    ['without the candidate', [ROOT, ROOT], /does not use its candidate/],
    ['an unknown template', [ROOT, { template: 'upload', id: id(1) }], /invalid experiment sequence/],
    ['a template outside the experiment', [ROOT, { template: 'listFolderCandidateNoSlash', id: id(1) }], /invalid experiment sequence/],
    ['a missing identifier', [ROOT, { template: 'listFolderCandidateTrailingSlash', id: null }], /invalid experiment sequence/],
    ['an identifier where none is needed', [{ template: 'listRoot', id: id(1) }, folderStep(1)], /invalid experiment sequence/],
    ['a forged identifier', [ROOT, { template: 'listFolderCandidateTrailingSlash', id: Object.freeze(Object.create(null)) }], /invalid experiment sequence/],
    ['a raw identifier string', [ROOT, { template: 'listFolderCandidateTrailingSlash', id: sid(1) }], /invalid experiment sequence/],
    ['a non-object step', [ROOT, 'listFolderCandidateTrailingSlash'], /invalid experiment sequence/],
  ];
  for (const [name, steps, reason] of invalid) {
    test(`refuses ${name}`, () => {
      refused(() => createLoopbackSequenceExperimentPolicy(nextPort++, 'nested-listing-trailing-slash', steps as ExperimentStep[]), reason);
    });
  }

  test('a download experiment below the root needs a promoted nested-listing form', () => {
    const steps = [ROOT, folderStep(1), { template: 'downloadPdfCandidate', id: id(5) }, folderStep(1)] as ExperimentStep[];
    refused(() => createLoopbackSequenceExperimentPolicy(nextPort++, 'pdf-download', steps), /invalid experiment sequence/);
    const promoted = createLoopbackSequenceExperimentPolicy(nextPort++, 'pdf-download', steps, { promotedFolderTemplate: 'listFolderCandidateTrailingSlash' });
    assert.deepEqual([...promoted.templates], ['listRoot', 'listFolderCandidateTrailingSlash', 'downloadPdfCandidate']);
  });

  test('loopback sequence policies exist only inside the test runner', () => {
    const saved = process.env.NODE_TEST_CONTEXT;
    try {
      delete process.env.NODE_TEST_CONTEXT;
      refused(() => createLoopbackSequenceExperimentPolicy(nextPort++, 'nested-listing-trailing-slash', [ROOT, folderStep(1)]), /only available inside the Node.js test runner/);
    } finally {
      process.env.NODE_TEST_CONTEXT = saved;
    }
  });
});

// B1 promotion: nested-listing experiments are closed, so the physical example
// is the download experiment (one policy per experiment per process: shared).
const DOWNLOAD = (n: number): ExperimentStep => ({ template: 'downloadPdfCandidate', id: id(n) });
const PHYSICAL_SEQUENCE: readonly ExperimentStep[] = [ROOT, folderStep(1), DOWNLOAD(2), folderStep(1)];
let physicalPolicy: ReturnType<typeof createExperimentPolicy> | null = null;
const physical = () => (physicalPolicy ??= createExperimentPolicy('pdf-download', PHYSICAL_SEQUENCE));

describe('physical stage gate', () => {
  test('the gate is closed; physical experiment requests are refused before the sequence and the budget', () => {
    assert.equal(PHYSICAL_EXPERIMENTS_ENABLED, false);
    const policy = physical();
    assert.equal(usesProductionTransport(policy), true);
    assert.equal(experimentExecutionPermitted(policy), false);
    for (const step of [ROOT, folderStep(1), DOWNLOAD(2), folderStep(2)]) {
      refused(() => authorizeEndpointRequest(req(step), policy), /physical experiments are not enabled in this stage/);
    }
    assert.deepEqual(experimentSequenceStatus(policy), { length: 4, position: 0, inFlight: false, halted: false });
    assert.equal(experimentBudgetRemaining(policy), 4);
    refused(() => createExperimentPolicy('nested-listing-trailing-slash', [ROOT, folderStep(1)]), /nested-listing experiments are closed/);
  });

  test('loopback experiments are permitted; production and plain test policies are not experiments', () => {
    assert.equal(experimentExecutionPermitted(sequencePolicy()), true);
    assert.equal(experimentExecutionPermitted(createLoopbackExperimentPolicy(nextPort++, 'nested-listing-no-slash', 2)), true);
    assert.equal(experimentExecutionPermitted(PRODUCTION_POLICY), false);
    assert.equal(experimentExecutionPermitted(createLoopbackTestPolicy(nextPort++)), false);
    assert.equal(experimentSequenceStatus(PRODUCTION_POLICY), null);
  });

  test('environment variables do not open the gate', () => {
    const keys = ['BRIDGE_PHYSICAL_EXPERIMENTS', 'PHYSICAL_EXPERIMENTS_ENABLED', 'BRIDGE_CONFIRM'];
    try {
      for (const k of keys) process.env[k] = '1';
      refused(() => createExperimentPolicy('nested-listing-no-slash', [ROOT, { template: 'listFolderCandidateNoSlash', id: id(1) }]), /nested-listing experiments are closed/);
      refused(() => authorizeEndpointRequest(req(ROOT), physical()), /not enabled in this stage/);
    } finally {
      for (const k of keys) delete process.env[k];
    }
  });
});

describe('experiment plans and the approved budgets', () => {
  test('budget table: P0 0, P1 1, E1 1 + d, E2 d + 3, P4 4 commands of d + 3, P5 d + 3', () => {
    assert.equal(PHYSICAL_TEST_BUDGETS.P0(), 0);
    assert.equal(PHYSICAL_TEST_BUDGETS.P1(), 1);
    for (let d = 1; d <= E1_MAX_DEPTH; d++) assert.equal(PHYSICAL_TEST_BUDGETS.E1(d), 1 + d);
    for (let d = 0; d <= EXPORT_MAX_DEPTH; d++) {
      assert.equal(PHYSICAL_TEST_BUDGETS.E2(d), d + 3);
      assert.deepEqual(PHYSICAL_TEST_BUDGETS.P4(d), { commands: 4, requestsPerCommand: d + 3 });
      assert.equal(PHYSICAL_TEST_BUDGETS.P5(d), d + 3);
    }
    for (const bad of [-1, 1.5, Number.NaN, 8]) assert.throws(() => PHYSICAL_TEST_BUDGETS.E2(bad), RangeError);
    for (const bad of [0, 9]) assert.throws(() => PHYSICAL_TEST_BUDGETS.E1(bad), RangeError);
    assert.equal(PHYSICAL_TEST_BUDGETS.E2(7), 10, 'the deepest export fits the 10-request command limit');
  });

  test('E1 plans: root listing, then the experiment form once per level, exactly 1 + d requests', () => {
    for (let d = 1; d <= E1_MAX_DEPTH; d++) {
      const path = Array.from({ length: d }, (_, i) => id(i + 1));
      const plan = planExperiment('nested-listing-no-slash', path, null);
      assert.equal(plan.steps.length, 1 + d);
      assert.deepEqual(plan.steps[0], ROOT);
      plan.steps.slice(1).forEach((s, i) => {
        assert.equal(s.template, 'listFolderCandidateNoSlash');
        assert.equal(s.id, path[i]);
      });
      // The plan is accepted by a policy of the same experiment, unchanged.
      createLoopbackSequenceExperimentPolicy(nextPort++, 'nested-listing-no-slash', plan.steps);
    }
  });

  test('E2 plans: root listing, d promoted listings, the download, the post-export listing (d + 3)', () => {
    const at0 = planExperiment('pdf-download', [], id(500));
    assert.deepEqual(at0.steps.map((s) => s.template), ['listRoot', 'downloadPdfCandidate', 'listRoot']);
    for (let d = 1; d <= EXPORT_MAX_DEPTH; d++) {
      const path = Array.from({ length: d }, (_, i) => id(i + 1));
      const plan = planExperiment('pdf-download', path, id(500), 'listFolderCandidateTrailingSlash');
      assert.equal(plan.steps.length, d + 3);
      assert.deepEqual(plan.steps.at(-1), { template: 'listFolderCandidateTrailingSlash', id: path[d - 1] });
      assert.deepEqual(plan.steps.at(-2), { template: 'downloadPdfCandidate', id: id(500) });
    }
  });

  test('plans refuse what the approved design excludes', () => {
    const cases: [() => unknown, RegExp][] = [
      [() => planExperiment('nested-listing', [id(1)], null), /unknown experiment/],
      [() => planExperiment('__proto__', [id(1)], null), /unknown experiment/],
      [() => planExperiment('nested-listing-no-slash', [], null), /at least one folder/],
      [() => planExperiment('nested-listing-no-slash', Array.from({ length: 9 }, (_, i) => id(i + 1)), null), /too deep/],
      [() => planExperiment('nested-listing-no-slash', [id(1)], id(2)), /takes no document/],
      [() => planExperiment('nested-listing-no-slash', [id(1), id(1)], null), /repeats an identifier/],
      [() => planExperiment('pdf-download', [], null), /needs the document identifier/],
      [() => planExperiment('pdf-download', [id(1)], id(2)), /not been verified and promoted/],
      [() => planExperiment('pdf-download', Array.from({ length: 8 }, (_, i) => id(i + 1)), id(99), 'listFolderCandidateNoSlash'), /too deep/],
      [() => planExperiment('pdf-download', [id(1)], id(1), 'listFolderCandidateNoSlash'), /repeats an identifier/],
      [() => planExperiment('nested-listing-no-slash', [sid(1) as unknown as DocumentId], null), /invalid folder path/],
    ];
    for (const [fn, reason] of cases) {
      assert.throws(fn, (err: unknown) => err instanceof BridgeError && err.code === 'SELECTION_REFUSED' && reason.test(err.message), String(reason));
    }
  });

  test('plan descriptions list request kinds and counts only, never identifiers', () => {
    const plan = planExperiment('pdf-download', [id(1), id(2)], id(500), 'listFolderCandidateNoSlash');
    const text = describePlan(plan).join('\n');
    assert.match(text, /exactly 5, in this order/);
    assert.match(text, /PDF download/);
    assert.match(text, /post-export listing/);
    assert.match(text, /no retry, no fallback/);
    for (const n of [1, 2, 500]) assert.ok(!text.includes(sid(n)), 'identifier in plan text');
    assert.doesNotMatch(text, /[0-9a-f]{8}-[0-9a-f]{4}/);
  });
});

describe('confirmation codes', () => {
  test('codes have the fixed length and alphabet and come from the random source', () => {
    for (let i = 0; i < 50; i++) {
      const code = confirmationCode();
      assert.equal(code.length, CODE_LENGTH);
      for (const c of code) assert.ok(CODE_ALPHABET.includes(c), c);
    }
    assert.equal(confirmationCode(() => new Uint8Array([0, 1, 2, 31, 32, 255])), 'ABC9A9');
    assert.throws(() => confirmationCode(() => new Uint8Array(3)), TypeError);
    const seen = new Set(Array.from({ length: 20 }, () => confirmationCode()));
    assert.ok(seen.size >= 19, 'codes differ between runs');
  });

  test('only the exact text "<name> <code>" confirms', () => {
    const code = 'K7MP2Q';
    assert.equal(confirmationMatches('nested-listing-no-slash K7MP2Q', 'nested-listing-no-slash', code), true);
    for (const wrong of [
      null, '', 'K7MP2Q', 'nested-listing-no-slash', 'nested-listing-no-slash k7mp2q', 'NESTED-LISTING-NO-SLASH K7MP2Q',
      ' nested-listing-no-slash K7MP2Q', 'nested-listing-no-slash K7MP2Q ', 'nested-listing-no-slash  K7MP2Q',
      'nested-listing-trailing-slash K7MP2Q', 'yes', 'y', 'nested-listing-no-slash K7MP2Q\n',
    ]) {
      assert.equal(confirmationMatches(wrong, 'nested-listing-no-slash', code), false, String(wrong));
    }
  });
});
