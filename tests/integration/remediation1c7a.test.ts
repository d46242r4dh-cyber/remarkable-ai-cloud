// Stage 1C-7A remediation tests:
//   A1  direct test of the test-root gate (earlier surviving mutation S06 of 1C-5);
//   A2  exact policy-to-plan comparison in the experiment runner;
//   A3  the test-environment marker NODE_TEST_CONTEXT cannot enable any physical
//       or production capability.
// No tablet request: physical policies are refused by the closed gate before
// any network activity, and child processes run only commands that are refused
// before any device or file access.

import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { endpointRequest } from '../../src/device/endpoints.ts';
import { parseDocumentId } from '../../src/device/identifiers.ts';
import type { DocumentId } from '../../src/device/identifiers.ts';
import { createExperimentClient, createUsbWebClient, downloadAccessFor } from '../../src/device/usbWebClient.ts';
import {
  PHYSICAL_EXPERIMENTS_ENABLED,
  PRODUCTION_POLICY,
  authorizeEndpointRequest,
  createExperimentPolicy,
  createLoopbackExperimentPolicy,
  createLoopbackSequenceExperimentPolicy,
  createLoopbackTestPolicy,
  experimentSequenceMatches,
  experimentSequenceStatus,
  isTestRunnerContext,
  settleEndpointRequest,
} from '../../src/safety/networkGuard.ts';
import type { ExperimentStep, NetworkPolicy } from '../../src/safety/networkGuard.ts';
import { planExperiment } from '../../src/experiment/experimentPlan.ts';
import { runExperiment } from '../../src/experiment/runExperiment.ts';
import { openSnapshotStore, productionDataRoot, productionProjectRoot, verifyTestStorageRoot } from '../../src/storage/snapshotStore.ts';
import { BridgeError } from '../../src/errors.ts';
import { chainTree, sid } from '../fixtures/syntheticTree.ts';
import { noOpenServers, withMockTablet } from '../helpers/mockTablet.ts';
import { realAppFolderState } from '../helpers/realDataState.ts';
import { allTempRootsRemoved, listFiles, makeTempRoot, removeTempRoot } from '../helpers/tempDir.ts';

after(() => {
  assert.ok(noOpenServers(), 'a mock server was left open');
  assert.ok(allTempRootsRemoved(), 'a temporary directory was left behind');
});

const id = (n: number): DocumentId => parseDocumentId(sid(n));
const ROOT: ExperimentStep = { template: 'listRoot', id: null };
const fold = (n: number): ExperimentStep => ({ template: 'listFolderCandidateTrailingSlash', id: id(n) });
let nextPort = 52000;
// One physical policy per experiment per process: shared by the tests below (never sent; the gate is closed).
let physicalPdf: NetworkPolicy | null = null;
const physicalPdfPolicy = () => (physicalPdf ??= createExperimentPolicy('pdf-download', [ROOT, { template: 'downloadPdfCandidate', id: id(1000) }, ROOT]));

function withoutTestMarker<T>(fn: () => T): T {
  const saved = process.env.NODE_TEST_CONTEXT;
  delete process.env.NODE_TEST_CONTEXT;
  try {
    return fn();
  } finally {
    process.env.NODE_TEST_CONTEXT = saved;
  }
}

describe('A1: direct test of the test-root gate (S06 of 1C-5)', () => {
  test('outside the test runner a test root is refused by the test-root gate itself, before any file access', async () => {
    const root = makeTempRoot();
    try {
      const before = listFiles(root);
      const saved = process.env.NODE_TEST_CONTEXT;
      delete process.env.NODE_TEST_CONTEXT;
      let pending: Promise<unknown>;
      try {
        assert.equal(isTestRunnerContext(), false);
        pending = openSnapshotStore({ testRoot: root });
      } finally {
        process.env.NODE_TEST_CONTEXT = saved;
      }
      await assert.rejects(pending, (err: unknown) =>
        err instanceof BridgeError && err.code === 'STORAGE_REFUSED' && err.details.reason === 'test storage roots are only available to the test runner');
      assert.deepEqual(listFiles(root), before);
    } finally {
      removeTempRoot(root);
    }
  });

  test('the same root is accepted inside the test runner (the gate is the only difference)', async () => {
    const root = makeTempRoot();
    try {
      await openSnapshotStore({ testRoot: root });
    } finally {
      removeTempRoot(root);
    }
  });

  test('a test root never overlaps the real project, even if the temporary directory pointed there', async () => {
    const realBefore = realAppFolderState();
    const project = productionProjectRoot();
    const saved = { TEMP: process.env.TEMP, TMP: process.env.TMP };
    try {
      process.env.TEMP = path.dirname(project);
      process.env.TMP = path.dirname(project);
      await assert.rejects(openSnapshotStore({ testRoot: project }), /must not overlap the project directory/);
      await assert.rejects(openSnapshotStore({ testRoot: path.join(project, 'tests') }), /must not overlap the project directory/);
      await assert.rejects(verifyTestStorageRoot(project), /must not overlap the project directory/);
    } finally {
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
    assert.deepEqual(realAppFolderState(), realBefore, 'the real data folder is unchanged');
  });
});

describe('A2: exact policy-to-plan comparison', () => {
  const plan = planExperiment('nested-listing-trailing-slash', [id(1), id(2)], null);
  const policyFor = (steps: readonly ExperimentStep[], experiment: 'nested-listing-trailing-slash' | 'pdf-download' = 'nested-listing-trailing-slash', port = nextPort++) =>
    createLoopbackSequenceExperimentPolicy(port, experiment, steps, experiment === 'pdf-download' ? { promotedFolderTemplate: 'listFolderCandidateTrailingSlash' } : {});

  test('an unused policy created from the same steps matches', () => {
    assert.equal(experimentSequenceMatches(policyFor(plan.steps), plan.experiment, plan.steps), true);
  });

  test('same length, different identifiers or order: no match', () => {
    assert.equal(experimentSequenceMatches(policyFor([ROOT, fold(1), fold(3)]), plan.experiment, plan.steps), false);
    assert.equal(experimentSequenceMatches(policyFor([ROOT, fold(2), fold(1)]), plan.experiment, plan.steps), false);
  });

  test('same length and identifiers, different template: no match', () => {
    const steps = [ROOT, fold(1), { template: 'downloadPdfCandidate', id: id(2) }] as ExperimentStep[];
    const other = [ROOT, fold(1), fold(2)];
    assert.equal(experimentSequenceMatches(policyFor(steps, 'pdf-download'), 'pdf-download', other), false);
  });

  test('another experiment, a used, stopped or count-based policy, or a forged one: no match', () => {
    const noSlash = planExperiment('nested-listing-no-slash', [id(1), id(2)], null);
    const p1 = createLoopbackSequenceExperimentPolicy(nextPort++, 'nested-listing-no-slash', noSlash.steps);
    assert.equal(experimentSequenceMatches(p1, plan.experiment, plan.steps), false);

    const used = policyFor(plan.steps);
    authorizeEndpointRequest(endpointRequest('listRoot'), used);
    settleEndpointRequest(used, true);
    assert.equal(experimentSequenceMatches(used, plan.experiment, plan.steps), false);

    const inFlight = policyFor(plan.steps);
    authorizeEndpointRequest(endpointRequest('listRoot'), inFlight);
    assert.equal(experimentSequenceMatches(inFlight, plan.experiment, plan.steps), false);

    const counted = createLoopbackExperimentPolicy(nextPort++, 'nested-listing-trailing-slash', 3);
    assert.equal(experimentSequenceMatches(counted, plan.experiment, plan.steps), false);

    const good = policyFor(plan.steps);
    for (const forged of [{ ...good }, Object.create(good), JSON.parse(JSON.stringify(good))]) {
      assert.equal(experimentSequenceMatches(forged as NetworkPolicy, plan.experiment, plan.steps), false);
    }
    assert.equal(experimentSequenceMatches(PRODUCTION_POLICY, plan.experiment, plan.steps), false);
  });

  test('malformed plan steps never match (raw strings, forged tokens, extra or missing steps)', () => {
    const policy = policyFor(plan.steps);
    const bad: unknown[] = [
      [ROOT, { template: 'listFolderCandidateTrailingSlash', id: sid(1) }, fold(2)],
      [ROOT, { template: 'listFolderCandidateTrailingSlash', id: Object.freeze(Object.create(null)) }, fold(2)],
      [ROOT, fold(1)],
      [ROOT, fold(1), fold(2), fold(3)],
      [ROOT, fold(1), { template: 'upload', id: id(2) }],
      [ROOT, fold(1), null],
      'steps',
    ];
    for (const steps of bad) assert.equal(experimentSequenceMatches(policy, plan.experiment, steps as ExperimentStep[]), false);
    assert.deepEqual(experimentSequenceStatus(policy), { length: 3, position: 0, inFlight: false, halted: false }, 'comparison changes nothing');
  });

  test('runExperiment refuses a same-length policy for other identifiers before any request, and stops it', async () => {
    await withMockTablet((_req, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end('[]'); }, async (mock) => {
      const wrong = createLoopbackSequenceExperimentPolicy(mock.port, plan.experiment, [ROOT, fold(1), fold(3)]);
      await assert.rejects(runExperiment(plan, wrong), (err: unknown) =>
        err instanceof BridgeError && err.details.reason === 'policy does not match the experiment plan' && !err.message.includes(sid(3)) && !JSON.stringify(err.details).includes(sid(3)));
      assert.equal(mock.connectionsSeen(), 0);
      assert.equal(experimentSequenceStatus(wrong)!.halted, true);
    });
  });

  test('runExperiment accepts the exact policy and runs it', async () => {
    const tree = chainTree(2);
    await withMockTablet((req, res) => {
      const url = req.url ?? '';
      const key = url === '/documents/' ? null : url === `/documents/${sid(1)}/` ? 1 : url === `/documents/${sid(2)}/` ? 2 : undefined;
      res.writeHead(key === undefined ? 404 : 200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(key === undefined ? [] : tree.get(key)));
    }, async (mock) => {
      const exact = createLoopbackSequenceExperimentPolicy(mock.port, plan.experiment, plan.steps);
      const report = await runExperiment(plan, exact);
      assert.equal(report.error, null);
      assert.equal(report.requestsUsed, 3);
    });
  });
});

describe('A3: NODE_TEST_CONTEXT is a test-environment marker, not a capability', () => {
  test('with the marker set, physical experiments stay refused by the closed gate', () => {
    assert.equal(isTestRunnerContext(), true, 'the marker is set in this process');
    assert.equal(PHYSICAL_EXPERIMENTS_ENABLED, false);
    // B1: nested-listing experiments are closed; the shared physical download policy shows the closed gate.
    assert.throws(() => createExperimentPolicy('nested-listing-trailing-slash', [ROOT, fold(1)]), /nested-listing experiments are closed/);
    assert.throws(() => authorizeEndpointRequest(endpointRequest('listRoot'), physicalPdfPolicy()), /physical experiments are not enabled in this stage/);
  });

  test('with the marker set, physical downloads stay disabled', () => {
    const policy = physicalPdfPolicy();
    assert.equal(downloadAccessFor(createExperimentClient(policy)).enabled, false);
    assert.throws(() => downloadAccessFor(createUsbWebClient()), /downloads not permitted by this policy/);
  });

  test('with the marker set, production storage stays disabled and test roots stay confined', async () => {
    const realBefore = realAppFolderState();
    await assert.rejects(openSnapshotStore(), /production storage is not enabled in this stage/);
    await assert.rejects(openSnapshotStore({ testRoot: 'C:\\Windows' }), /inside the temporary directory/);
    await assert.rejects(openSnapshotStore({ testRoot: productionDataRoot() }), /inside the temporary directory|must not overlap/);
    assert.deepEqual(realAppFolderState(), realBefore, 'the real data folder is unchanged');
  });

  test('with the marker set, the production policy is unchanged and frozen', () => {
    assert.deepEqual([...PRODUCTION_POLICY.templates], ['listRoot', 'listFolderCandidateTrailingSlash'], 'root listing plus the B1-promoted folder form only');
    assert.deepEqual([...PRODUCTION_POLICY.paths], ['/documents/']);
    assert.deepEqual([...PRODUCTION_POLICY.methods], ['GET']);
    assert.equal(PRODUCTION_POLICY.hostname, '10.11.99.1');
    assert.ok(Object.isFrozen(PRODUCTION_POLICY) && Object.isFrozen(PRODUCTION_POLICY.templates));
    assert.throws(() => { (PRODUCTION_POLICY.templates as string[]).push('downloadPdfCandidate'); });
  });

  test('with the marker set, test policies reach only 127.0.0.1 on an unprivileged port', () => {
    const policy = createLoopbackTestPolicy(nextPort++);
    assert.equal(policy.hostname, '127.0.0.1');
    for (const port of [80, 443, 0, 1023, 65536, 1.5]) assert.throws(() => createLoopbackTestPolicy(port), /port must be/);
    assert.throws(() => authorizeEndpointRequest(endpointRequest('listRoot'), { ...policy, hostname: '10.11.99.1' } as NetworkPolicy), /unapproved network policy/);
  });

  test('without the marker, every test-only factory is refused', () => {
    withoutTestMarker(() => {
      assert.throws(() => createLoopbackTestPolicy(nextPort++), /only available inside the Node.js test runner/);
      assert.throws(() => createLoopbackSequenceExperimentPolicy(nextPort++, 'nested-listing-trailing-slash', [ROOT, fold(1)]), /only available inside/);
      assert.throws(() => createLoopbackExperimentPolicy(nextPort++, 'nested-listing-trailing-slash', 2), /only available inside/);
    });
  });

  test('the CLI run as a separate process with the marker set still refuses export and physical experiments (exit 4, nothing created)', () => {
    const project = productionProjectRoot();
    const bridge = path.join(project, 'src', 'cli', 'bridge.ts');
    const env = { ...process.env, NODE_TEST_CONTEXT: 'child-v8' };
    const before = fs.readdirSync(project).sort();
    const realBefore = realAppFolderState();
    const runs = [
      ['export', '--id', sid(1000)],
      ['experiment', 'nested-listing-trailing-slash', '--folder', sid(1)],
      ['experiment', 'pdf-download', '--document', sid(1000)],
    ];
    for (const args of runs) {
      const r = spawnSync(process.execPath, [bridge, ...args], { env, encoding: 'utf8', timeout: 30_000, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      assert.equal(r.status, 4, `${args[0]}: ${r.stdout}${r.stderr}`);
      assert.match(r.stdout, args[1] === 'nested-listing-trailing-slash' ? /nested-listing experiments are closed/ : /not enabled in this stage/);
      assert.doesNotMatch(`${r.stdout}${r.stderr}`, /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}/);
    }
    assert.deepEqual(fs.readdirSync(project).sort(), before);
    assert.deepEqual(realAppFolderState(), realBefore, 'the real data folder is unchanged');
  });
});

describe('A4: name display exists only on list', () => {
  test('export and experiment refuse --show-names (exit 1) without creating a client or reading anything', async () => {
    const { runCommand } = await import('../../src/cli/commands.ts');
    for (const [command, argv] of [['export', ['--id', sid(1000), '--show-names']], ['experiment', ['nested-listing-trailing-slash', '--folder', sid(1), '--show-names']]] as const) {
      const lines: string[] = [];
      let created = 0;
      const code = await runCommand(command, argv, {
        clientFactory: () => { created++; throw new Error('x'); },
        experiments: { createPolicy: () => { created++; throw new Error('x'); } },
        openStore: async () => { created++; throw new Error('x'); },
        terminal: { out: (l) => lines.push(l), err: (l) => lines.push(l), outputIsTerminal: true, inputIsTerminal: true, readLine: async () => null },
        signal: new AbortController().signal,
      });
      assert.equal(code, 1);
      assert.equal(created, 0);
      assert.doesNotMatch(lines.join('\n'), /[0-9a-f]{8}-[0-9a-f]{4}/);
    }
  });
});

describe('A6: a disabled download path is refused before the first listing (1C-7B hazard)', () => {
  test('exportPdf with a physical download experiment client refuses before any request or authorization', async () => {
    const { exportPdf } = await import('../../src/export/exportPdf.ts');
    const { createCommandContext, commandRequestsUsed } = await import('../../src/device/commandContext.ts');
    const { createExportAllowlist } = await import('../../src/device/exportAuthorization.ts');
    const policy = physicalPdfPolicy();
    const root = makeTempRoot();
    try {
      const store = await openSnapshotStore({ testRoot: root });
      const ctx = createCommandContext();
      await assert.rejects(
        exportPdf(ctx, createExperimentClient(policy), createExportAllowlist([{ docId: sid(1000), folderPath: [] }]), id(1000), store),
        /PDF export from the tablet is not enabled in this stage/,
      );
      assert.equal(commandRequestsUsed(ctx), 0);
      assert.deepEqual(experimentSequenceStatus(policy), { length: 3, position: 0, inFlight: false, halted: false }, 'no request was authorized');
      assert.deepEqual(listFiles(root), []);
    } finally {
      removeTempRoot(root);
    }
  });
});
