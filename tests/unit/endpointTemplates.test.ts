// Stage 1C-3: endpoint templates, template authorization, canonical URL checks and
// experiment policies. Synthetic identifiers only; no request leaves the process.

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DOWNLOAD_FILENAME_PLACEHOLDER,
  ENDPOINTS,
  TEMPLATE_NAMES,
  endpointRequest,
  resolveEndpointRequest,
} from '../../src/device/endpoints.ts';
import type { EndpointRequest, TemplateName } from '../../src/device/endpoints.ts';
import { parseDocumentId } from '../../src/device/identifiers.ts';
import type { DocumentId } from '../../src/device/identifiers.ts';
import {
  EXPERIMENT_DEFINITIONS,
  PHYSICAL_EXPERIMENTS_ENABLED,
  PRODUCTION_POLICY,
  assertRequestAllowed,
  authorizeEndpointRequest,
  createExperimentPolicy,
  createLoopbackExperimentPolicy,
  createLoopbackTestPolicy,
  experimentBudgetRemaining,
  experimentExecutionPermitted,
  experimentSequenceStatus,
  isApprovedPolicy,
  isExperimentPolicy,
  loopbackTestHooks,
  usesProductionTransport,
  promotedFolderTemplate,
} from '../../src/safety/networkGuard.ts';
import type { ExperimentName, NetworkPolicy } from '../../src/safety/networkGuard.ts';
import { BridgeError } from '../../src/errors.ts';

const ID = parseDocumentId('00000000-0000-4000-8000-000000000001');
const ID_TEXT = '00000000-0000-4000-8000-000000000001';
const CANDIDATES = TEMPLATE_NAMES.filter((t) => t !== 'listRoot');
/** B1 promotion: production permits the root listing and exactly the trailing-slash folder listing. */
const PROMOTED = 'listFolderCandidateTrailingSlash' as const;
const NOT_PROMOTED = CANDIDATES.filter((t) => t !== PROMOTED);

function denied(fn: () => unknown, reason?: RegExp): void {
  assert.throws(fn, (err: unknown) => {
    assert.ok(err instanceof BridgeError, 'expected BridgeError');
    assert.equal(err.code, 'POLICY_VIOLATION');
    if (reason) assert.match(err.message, reason);
    return true;
  });
}

describe('endpoint templates', () => {
  test('the template set is exactly the root listing and four candidates', () => {
    assert.deepEqual([...TEMPLATE_NAMES], [
      'listRoot', 'listFolderCandidateNoSlash', 'listFolderCandidateTrailingSlash', 'downloadPdfCandidate', 'downloadRmdocCandidate',
    ]);
    assert.ok(Object.isFrozen(TEMPLATE_NAMES));
    assert.equal(DOWNLOAD_FILENAME_PLACEHOLDER, 'placeholder');
  });

  test('builders produce exact paths', () => {
    const paths = Object.fromEntries(TEMPLATE_NAMES.map((t) => [t, resolveEndpointRequest(t === 'listRoot' ? endpointRequest(t) : endpointRequest(t, ID)).path]));
    assert.deepEqual(paths, {
      listRoot: '/documents/',
      listFolderCandidateNoSlash: `/documents/${ID_TEXT}`,
      listFolderCandidateTrailingSlash: `/documents/${ID_TEXT}/`,
      downloadPdfCandidate: `/download/${ID_TEXT}/placeholder`,
      downloadRmdocCandidate: `/download/${ID_TEXT}/rmdoc`,
    });
  });

  test('the root listing is unchanged and takes no identifier', () => {
    assert.deepEqual({ ...ENDPOINTS.listRoot }, { method: 'GET', path: '/documents/' });
    denied(() => endpointRequest('listRoot', ID), /invalid endpoint request/);
  });

  test('candidate templates require a validated identifier token', () => {
    for (const t of CANDIDATES) {
      for (const bad of [undefined, ID_TEXT, {}, { ...ID }, Object.create(ID as object), JSON.parse(JSON.stringify(ID))]) {
        denied(() => endpointRequest(t, bad as DocumentId), /invalid endpoint request/);
      }
    }
  });

  test('unknown or inherited template names are refused', () => {
    for (const name of ['upload', 'delete', 'download', 'listroot', '__proto__', 'constructor', 'toString', '', 'listRoot ']) {
      denied(() => endpointRequest(name as TemplateName, ID), /invalid endpoint request/);
    }
  });

  test('request objects are opaque and cannot be forged, copied or mutated', () => {
    const real = endpointRequest('downloadPdfCandidate', ID);
    assert.ok(Object.isFrozen(real));
    assert.deepEqual(Reflect.ownKeys(real), []);
    for (const forged of [{}, { ...real }, Object.create(real as object), new Proxy(real as object, {}), { template: 'listRoot' }, JSON.parse(JSON.stringify(real))]) {
      denied(() => resolveEndpointRequest(forged as EndpointRequest), /invalid endpoint request/);
      denied(() => authorizeEndpointRequest(forged as EndpointRequest, PRODUCTION_POLICY), /invalid endpoint request/);
    }
  });
});

describe('production policy and templates', () => {
  test('production keeps exactly GET /documents/ and the promoted GET /documents/<id>/ (B1)', () => {
    assert.equal(PRODUCTION_POLICY.protocol, 'http:');
    assert.equal(PRODUCTION_POLICY.hostname, '10.11.99.1');
    assert.equal(PRODUCTION_POLICY.port, 80);
    assert.deepEqual([...PRODUCTION_POLICY.methods], ['GET']);
    assert.deepEqual([...PRODUCTION_POLICY.paths], ['/documents/']);
    assert.deepEqual([...PRODUCTION_POLICY.templates], ['listRoot', PROMOTED]);
    assert.ok(Object.isFrozen(PRODUCTION_POLICY.templates));
    assert.equal(PRODUCTION_POLICY.experiment, undefined);
    assert.equal(authorizeEndpointRequest(endpointRequest('listRoot'), PRODUCTION_POLICY).href, 'http://10.11.99.1/documents/');
    assert.equal(authorizeEndpointRequest(endpointRequest(PROMOTED, ID), PRODUCTION_POLICY).href, `http://10.11.99.1/documents/${ID_TEXT}/`);
  });

  test('production refuses every template it does not name (no-slash form, download), before any budget or transport logic', () => {
    assert.deepEqual(NOT_PROMOTED, ['listFolderCandidateNoSlash', 'downloadPdfCandidate', 'downloadRmdocCandidate']);
    for (const t of NOT_PROMOTED) denied(() => authorizeEndpointRequest(endpointRequest(t, ID), PRODUCTION_POLICY), /endpoint not permitted by this policy/);
  });

  test('production refuses candidate paths given as raw URLs', () => {
    for (const path of [`/documents/${ID_TEXT}`, `/documents/${ID_TEXT}/`, `/download/${ID_TEXT}/placeholder`, `/download/${ID_TEXT}/rmdoc`]) {
      denied(() => assertRequestAllowed(`http://10.11.99.1${path}`, 'GET', PRODUCTION_POLICY), /path not permitted/);
    }
  });

  test('production templates cannot be widened', () => {
    assert.throws(() => { (PRODUCTION_POLICY.templates as TemplateName[]).push('downloadPdfCandidate'); }, TypeError);
    assert.throws(() => { (PRODUCTION_POLICY as { templates: unknown }).templates = TEMPLATE_NAMES; }, TypeError);
    const widened = { ...PRODUCTION_POLICY, templates: [...TEMPLATE_NAMES] } as NetworkPolicy;
    denied(() => authorizeEndpointRequest(endpointRequest('downloadPdfCandidate', ID), widened), /unapproved network policy/);
  });

  test('production is not an experiment, has no budget and uses the real transport', () => {
    assert.equal(isExperimentPolicy(PRODUCTION_POLICY), false);
    assert.equal(experimentBudgetRemaining(PRODUCTION_POLICY), null);
    assert.equal(usesProductionTransport(PRODUCTION_POLICY), true);
  });
});

describe('canonical URL checks (shared by all policies)', () => {
  test('the two Stage 1B root forms remain accepted', () => {
    assert.equal(assertRequestAllowed('http://10.11.99.1/documents/', 'GET', PRODUCTION_POLICY).href, 'http://10.11.99.1/documents/');
    assert.equal(assertRequestAllowed('http://10.11.99.1:80/documents/', 'GET', PRODUCTION_POLICY).href, 'http://10.11.99.1/documents/');
  });

  test('normalization bypasses are refused even when they parse to the allowed URL', () => {
    const cases: [string, RegExp][] = [
      ['http://10.11.99.1/documents/.', /non-canonical URL/],
      ['http://10.11.99.1/documents/./', /non-canonical URL/],
      ['http://10.11.99.1/x/../documents/', /non-canonical URL/],
      ['HTTP://10.11.99.1/documents/', /non-canonical URL/],
      ['http://0x0a.11.99.1/documents/', /non-canonical URL/],
      ['http://10.11.99.1./documents/', /non-canonical URL/],
      ['http://10.11.99.1:080/documents/', /non-canonical URL/],
      ['http://10.11.99.1:0080/documents/', /non-canonical URL/],
      ['http:10.11.99.1/documents/', /non-canonical URL/],
      ['http:/10.11.99.1/documents/', /non-canonical URL/],
      ['http:///10.11.99.1/documents/', /non-canonical URL/],
      ['http://10.11.99.1/documents\\', /backslashes/],
      ['http://10.11.99.1\\documents/', /backslashes/],
      ['http://10.11.99.1/documents/%2e', /percent-encoding/],
      ['http://10.11.99.1/docu\tments/', /non-canonical URL characters/],
      ['http://10.11.99.1/documents/\n', /non-canonical URL characters/],
      [' http://10.11.99.1/documents/', /non-canonical URL characters/],
      ['http://10.11.99.1/documents/ ', /non-canonical URL characters/],
      ['http://10.11.99.1/documents/?', /query strings and fragments/],
      ['http://10.11.99.1/documents/#', /query strings and fragments/],
    ];
    for (const [url, reason] of cases) denied(() => assertRequestAllowed(url, 'GET', PRODUCTION_POLICY), reason);
  });

  test('alternate host spellings are refused', () => {
    for (const url of ['http://167447297/documents/', 'http://10.011.99.1/documents/', 'http://[::ffff:10.11.99.1]/documents/', 'http://localhost/documents/']) {
      denied(() => assertRequestAllowed(url, 'GET', PRODUCTION_POLICY));
    }
  });
});

describe('experiment definitions', () => {
  test('are fixed, frozen and each names exactly one candidate', () => {
    assert.ok(Object.isFrozen(EXPERIMENT_DEFINITIONS));
    assert.deepEqual(Object.keys(EXPERIMENT_DEFINITIONS), ['nested-listing-no-slash', 'nested-listing-trailing-slash', 'pdf-download', 'rmdoc-download']);
    for (const def of Object.values(EXPERIMENT_DEFINITIONS)) {
      assert.ok(Object.isFrozen(def));
      assert.ok(CANDIDATES.includes(def.candidate));
      assert.ok(def.maxRequests >= 1 && def.maxRequests <= 10);
    }
    assert.throws(() => { (EXPERIMENT_DEFINITIONS as Record<string, unknown>)['any-path'] = {}; }, TypeError);
  });

  test('no experiment may permit both nested-listing forms', () => {
    for (const [name, def] of Object.entries(EXPERIMENT_DEFINITIONS)) {
      const policy = createLoopbackExperimentPolicy(50200, name as ExperimentName, 1);
      const nested = policy.templates.filter((t) => t.startsWith('listFolderCandidate'));
      assert.ok(nested.length <= 1, name);
      assert.deepEqual([...policy.templates], ['listRoot', def.candidate]);
    }
  });
});

describe('experiment policy creation', () => {
  test('refuses unknown, inherited or malformed experiment names', () => {
    for (const name of ['', 'production', 'upload', 'nested-listing', 'Pdf-Download', 'pdf-download ', '__proto__', 'constructor', 'toString', 'hasOwnProperty', 42, null, undefined, {}]) {
      denied(() => createLoopbackExperimentPolicy(50201, name as ExperimentName, 1), /unknown experiment/);
      denied(() => createExperimentPolicy(name as ExperimentName, 1), /unknown experiment/);
    }
  });

  test('refuses budgets outside 1..definition maximum', () => {
    for (const budget of [0, -1, 10, 11, 1.5, Number.NaN, Number.POSITIVE_INFINITY, '3', null, undefined]) {
      denied(() => createLoopbackExperimentPolicy(50202, 'nested-listing-no-slash', budget as number), /budget out of range/);
    }
    denied(() => createLoopbackExperimentPolicy(50202, 'pdf-download', 11), /budget out of range/);
    assert.equal(experimentBudgetRemaining(createLoopbackExperimentPolicy(50202, 'pdf-download', 10)), 10);
  });

  test('loopback experiments exist only inside the test runner', () => {
    const saved = process.env.NODE_TEST_CONTEXT;
    assert.ok(saved);
    try {
      delete process.env.NODE_TEST_CONTEXT;
      denied(() => createLoopbackExperimentPolicy(50203, 'pdf-download', 1), /only available inside the Node.js test runner/);
    } finally {
      process.env.NODE_TEST_CONTEXT = saved;
    }
  });

  test('environment variables cannot change definitions, budgets or availability', () => {
    const keys = ['BRIDGE_EXPERIMENT', 'BRIDGE_EXPERIMENT_BUDGET', 'BRIDGE_ALLOW_CANDIDATES', 'BRIDGE_POLICY'];
    try {
      for (const k of keys) process.env[k] = 'downloadPdfCandidate';
      denied(() => authorizeEndpointRequest(endpointRequest('downloadPdfCandidate', ID), PRODUCTION_POLICY), /endpoint not permitted/);
      denied(() => createLoopbackExperimentPolicy(50204, 'pdf-download', 11), /budget out of range/);
    } finally {
      for (const k of keys) delete process.env[k];
    }
  });

  test('experiment policies are frozen and copies are unapproved', () => {
    const policy = createLoopbackExperimentPolicy(50205, 'nested-listing-no-slash', 2);
    assert.ok(Object.isFrozen(policy));
    assert.ok(Object.isFrozen(policy.templates));
    assert.throws(() => { (policy.templates as TemplateName[]).push('downloadPdfCandidate'); }, TypeError);
    assert.throws(() => { (policy as { experiment: string }).experiment = 'pdf-download'; }, TypeError);
    for (const forged of [{ ...policy }, { ...policy, templates: [...TEMPLATE_NAMES] }, Object.create(policy)]) {
      assert.equal(isApprovedPolicy(forged), false);
      denied(() => authorizeEndpointRequest(endpointRequest('listFolderCandidateNoSlash', ID), forged as NetworkPolicy), /unapproved network policy/);
    }
    assert.equal(experimentBudgetRemaining(policy), 2, 'forged copies consumed nothing');
  });
});

describe('experiment policy authorization', () => {
  test('permits only its own candidate and the root listing', () => {
    const policy = createLoopbackExperimentPolicy(50210, 'nested-listing-trailing-slash', 9);
    assert.equal(authorizeEndpointRequest(endpointRequest('listFolderCandidateTrailingSlash', ID), policy).href, `http://127.0.0.1:50210/documents/${ID_TEXT}/`);
    assert.equal(authorizeEndpointRequest(endpointRequest('listRoot'), policy).href, 'http://127.0.0.1:50210/documents/');
    denied(() => authorizeEndpointRequest(endpointRequest('listFolderCandidateNoSlash', ID), policy), /endpoint not permitted/);
    denied(() => authorizeEndpointRequest(endpointRequest('downloadPdfCandidate', ID), policy), /endpoint not permitted/);
    assert.equal(experimentBudgetRemaining(policy), 7, 'only the two permitted requests consumed budget');
  });

  test('experiment policies refuse raw URLs, even for their own candidate path', () => {
    const policy = createLoopbackExperimentPolicy(50211, 'pdf-download', 3);
    denied(() => assertRequestAllowed('http://127.0.0.1:50211/documents/', 'GET', policy), /accept only endpoint requests/);
    denied(() => assertRequestAllowed(`http://127.0.0.1:50211/download/${ID_TEXT}/placeholder`, 'GET', policy), /accept only endpoint requests/);
    assert.equal(experimentBudgetRemaining(policy), 3);
  });

  test('the plain loopback test policy mirrors production: root listing and the promoted folder form only', () => {
    const policy = createLoopbackTestPolicy(50212);
    assert.deepEqual([...policy.templates], ['listRoot', PROMOTED]);
    for (const t of NOT_PROMOTED) denied(() => authorizeEndpointRequest(endpointRequest(t, ID), policy), /endpoint not permitted/);
  });
});

describe('experiment budget', () => {
  test('each authorization consumes one request; exhaustion refuses further requests', () => {
    const policy = createLoopbackExperimentPolicy(50220, 'pdf-download', 3);
    const request = endpointRequest('downloadPdfCandidate', ID);
    for (let i = 3; i > 0; i--) {
      assert.equal(experimentBudgetRemaining(policy), i);
      authorizeEndpointRequest(request, policy);
    }
    assert.equal(experimentBudgetRemaining(policy), 0);
    denied(() => authorizeEndpointRequest(request, policy), /budget exhausted/);
    denied(() => authorizeEndpointRequest(endpointRequest('listRoot'), policy), /budget exhausted/);
    assert.equal(experimentBudgetRemaining(policy), 0);
  });

  test('recreating request objects or identifiers does not reset the budget', () => {
    const policy = createLoopbackExperimentPolicy(50221, 'nested-listing-no-slash', 2);
    authorizeEndpointRequest(endpointRequest('listFolderCandidateNoSlash', parseDocumentId(ID_TEXT)), policy);
    authorizeEndpointRequest(endpointRequest('listFolderCandidateNoSlash', parseDocumentId(ID_TEXT)), policy);
    denied(() => authorizeEndpointRequest(endpointRequest('listFolderCandidateNoSlash', parseDocumentId(ID_TEXT)), policy), /budget exhausted/);
    denied(() => authorizeEndpointRequest(endpointRequest('listRoot'), policy), /budget exhausted/);
  });

  test('refused requests consume no budget', () => {
    const policy = createLoopbackExperimentPolicy(50222, 'nested-listing-no-slash', 1);
    denied(() => authorizeEndpointRequest(endpointRequest('downloadPdfCandidate', ID), policy));
    denied(() => authorizeEndpointRequest({} as EndpointRequest, policy));
    assert.equal(experimentBudgetRemaining(policy), 1);
  });

  test('budgets are per policy and private', () => {
    const a = createLoopbackExperimentPolicy(50223, 'pdf-download', 1);
    const b = createLoopbackExperimentPolicy(50224, 'pdf-download', 1);
    authorizeEndpointRequest(endpointRequest('downloadPdfCandidate', ID), a);
    assert.equal(experimentBudgetRemaining(a), 0);
    assert.equal(experimentBudgetRemaining(b), 1);
    assert.equal(JSON.stringify(a).includes('remaining'), false);
    denied(() => experimentBudgetRemaining({ ...a } as NetworkPolicy), /unapproved network policy/);
  });
});

// Stage 1C-6 (controlled change, Part G): physical experiment policies are
// created from an exact request sequence (a count is refused), and no physical
// experiment request is authorized while the stage gate is closed.
const NESTED_SEQUENCE = [{ template: 'listRoot', id: null }, { template: 'listFolderCandidateNoSlash', id: ID }] as const;

describe('physical experiment policies (created only; nothing is sent)', () => {
  test('B1 promotion: nested-listing experiments are closed for both forms, and a refusal uses nothing up', () => {
    const trailing = [{ template: 'listRoot', id: null }, { template: PROMOTED, id: ID }] as const;
    for (let i = 0; i < 2; i++) {
      denied(() => createExperimentPolicy('nested-listing-no-slash', NESTED_SEQUENCE), /nested-listing experiments are closed/);
      denied(() => createExperimentPolicy('nested-listing-trailing-slash', trailing), /nested-listing experiments are closed/);
    }
    // A download experiment may walk folders only with the promoted form, never the no-slash one.
    const noSlashWalk = [
      { template: 'listRoot', id: null }, { template: 'listFolderCandidateNoSlash', id: ID },
      { template: 'downloadPdfCandidate', id: parseDocumentId('00000000-0000-4000-8000-000000000002') },
      { template: 'listFolderCandidateNoSlash', id: ID },
    ] as const;
    denied(() => createExperimentPolicy('pdf-download', noSlashWalk), /invalid experiment sequence/);
  });

  test('a refused creation does not use up the experiment; the closed gate refuses every request and consumes nothing', () => {
    denied(() => createExperimentPolicy('pdf-download', 0 as never), /experiment sequence required/);
    denied(() => createExperimentPolicy('pdf-download', [{ template: 'downloadPdfCandidate', id: ID }]), /must start with the root listing/);
    const sequence = [{ template: 'listRoot', id: null }, { template: 'downloadPdfCandidate', id: ID }, { template: 'listRoot', id: null }] as const;
    const policy = createExperimentPolicy('pdf-download', sequence);
    // Physical: the real transport, no test hooks, one per experiment per process.
    assert.equal(policy.name, 'experiment');
    assert.equal(policy.hostname, PRODUCTION_POLICY.hostname);
    assert.equal(policy.port, PRODUCTION_POLICY.port);
    assert.deepEqual([...policy.methods], ['GET']);
    assert.deepEqual([...policy.templates], ['listRoot', PROMOTED, 'downloadPdfCandidate'], 'the promoted folder form, never the other one');
    assert.equal(usesProductionTransport(policy), true);
    assert.equal(isExperimentPolicy(policy), true);
    denied(() => loopbackTestHooks(policy), /only available for the loopback test policy/);
    denied(() => createExperimentPolicy('pdf-download', sequence), /already created in this process/);
    assert.equal(PHYSICAL_EXPERIMENTS_ENABLED, false);
    for (let i = 0; i < 3; i++) {
      denied(() => authorizeEndpointRequest(endpointRequest('listRoot'), policy), /physical experiments are not enabled in this stage/);
    }
    denied(() => authorizeEndpointRequest(endpointRequest('downloadPdfCandidate', ID), policy), /physical experiments are not enabled in this stage/);
    assert.equal(experimentBudgetRemaining(policy), 3, 'nothing consumed');
    assert.deepEqual(experimentSequenceStatus(policy), { length: 3, position: 0, inFlight: false, halted: false });
    assert.equal(experimentExecutionPermitted(policy), false);
  });

  test('loopback experiment policies never use the real transport and production is unaffected', () => {
    const before = JSON.stringify(PRODUCTION_POLICY);
    const policy = createLoopbackExperimentPolicy(50230, 'pdf-download', 1);
    assert.equal(usesProductionTransport(policy), false);
    assert.equal(JSON.stringify(PRODUCTION_POLICY), before);
    denied(() => loopbackTestHooks(PRODUCTION_POLICY));
  });
});

// B1 promotion, adversarial: production reaches the folder listing ONLY as the
// exact trailing-slash path built from a validated identifier.
describe('promoted folder listing: adversarial', () => {
  test('raw URLs never reach the folder listing in production, in any spelling', () => {
    const variants = [
      `/documents/${ID_TEXT}/`, `/documents/${ID_TEXT}`, `/documents/${ID_TEXT}//`, `/documents//${ID_TEXT}/`,
      `/documents/${ID_TEXT.toUpperCase()}/`, `/documents/${ID_TEXT}/../`, `/documents/./${ID_TEXT}/`,
      `/documents/${ID_TEXT}/x`, `/documents/${ID_TEXT}%2F`, `/Documents/${ID_TEXT}/`,
    ];
    for (const path of variants) {
      denied(() => assertRequestAllowed(`http://10.11.99.1${path}`, 'GET', PRODUCTION_POLICY));
    }
  });

  test('the folder request is built only from a validated identifier', () => {
    for (const bad of [undefined, null, ID_TEXT, ID_TEXT.toUpperCase(), '../x', { value: ID_TEXT }]) {
      denied(() => endpointRequest(PROMOTED, bad as never), /invalid endpoint request/);
    }
    assert.equal(authorizeEndpointRequest(endpointRequest(PROMOTED, ID), PRODUCTION_POLICY).pathname, `/documents/${ID_TEXT}/`);
  });

  test('production stays root plus one folder form: the no-slash form and downloads remain refused', () => {
    denied(() => authorizeEndpointRequest(endpointRequest('listFolderCandidateNoSlash', ID), PRODUCTION_POLICY), /endpoint not permitted/);
    denied(() => authorizeEndpointRequest(endpointRequest('downloadPdfCandidate', ID), PRODUCTION_POLICY), /endpoint not permitted/);
    assert.equal(promotedFolderTemplate(), PROMOTED);
  });
});
