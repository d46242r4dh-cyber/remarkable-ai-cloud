// Stage 1C-6 (Parts D-G, J, K): the list, export and experiment commands,
// exercised through main() with injected services: loopback clients against
// mock tablets, temporary store roots, and an in-memory terminal. The physical
// tablet is never contacted; the production client is created only where a
// gate refuses before any request (and then only to show that refusal).

import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { main } from '../../src/cli/bridge.ts';
import { COMMAND_NAMES, EXPERIMENT_USAGE, EXPORT_USAGE, LIST_USAGE, runCommand } from '../../src/cli/commands.ts';
import type { CliServices, CommandName } from '../../src/cli/commands.ts';
import { EXIT, terminalSafe } from '../../src/cli/common.ts';
import type { Terminal } from '../../src/cli/common.ts';
import { createClientForPolicy, createUsbWebClient } from '../../src/device/usbWebClient.ts';
import type { ClientOptions, UsbWebClient } from '../../src/device/usbWebClient.ts';
import {
  PRODUCTION_POLICY,
  createLoopbackExportTestPolicy,
  createLoopbackSequenceExperimentPolicy,
  createLoopbackTestPolicy,
} from '../../src/safety/networkGuard.ts';
import type { NetworkPolicy } from '../../src/safety/networkGuard.ts';
import { PHYSICAL_EXPERIMENT_ENVIRONMENT } from '../../src/experiment/runExperiment.ts';
import type { ExperimentEnvironment } from '../../src/experiment/runExperiment.ts';
import { openSnapshotStore } from '../../src/storage/snapshotStore.ts';
import type { SnapshotStore } from '../../src/storage/snapshotStore.ts';
import { chainTree, doc, folder, sid } from '../fixtures/syntheticTree.ts';
import type { Raw, Tree } from '../fixtures/syntheticTree.ts';
import { SENTINEL_ERROR_TEXT, SENTINEL_NAME } from '../fixtures/synthetic.ts';
import { syntheticPdf } from '../fixtures/syntheticPdf.ts';
import { noOpenServers, withMockTablet } from '../helpers/mockTablet.ts';
import type { MockTablet } from '../helpers/mockTablet.ts';
import { allTempRootsRemoved, listFiles, makeTempRoot, removeTempRoot } from '../helpers/tempDir.ts';

after(() => {
  assert.ok(noOpenServers(), 'a mock server was left open');
  assert.ok(allTempRootsRemoved(), 'a temporary directory was left behind');
});

const PDF = syntheticPdf({ padBytes: 4096 });
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

// ---- helpers -------------------------------------------------------------------

interface Term extends Terminal {
  readonly lines: string[];
  readonly errors: string[];
  readonly text: () => string;
  reads: number;
}

function terminal(options: { tty?: boolean; inputTty?: boolean; answer?: (prompt: string, signal: AbortSignal) => string | null | Promise<string | null> } = {}): Term {
  const lines: string[] = [];
  const errors: string[] = [];
  const term: Term = {
    lines,
    errors,
    text: () => [...lines, ...errors].join('\n'),
    reads: 0,
    out: (l) => lines.push(l),
    err: (l) => errors.push(l),
    outputIsTerminal: options.tty ?? false,
    inputIsTerminal: options.inputTty ?? options.tty ?? false,
    readLine: async (signal) => {
      term.reads++;
      return options.answer === undefined ? null : options.answer(lines.at(-2) ?? '', signal);
    },
  };
  return term;
}

/** The typed confirmation the prompt asks for. */
const typed = (prompt: string) => prompt.replace(/^.*type:\s+/, '').trim();

interface Spy {
  factoryCalls: number;
  storeOpens: number;
}

function services(term: Term, parts: {
  client?: (options: ClientOptions) => UsbWebClient;
  experiments?: ExperimentEnvironment;
  openStore?: () => Promise<SnapshotStore>;
  signal?: AbortSignal;
  deadlineMs?: number;
} = {}, spy: Spy = { factoryCalls: 0, storeOpens: 0 }): CliServices {
  return {
    clientFactory: (o) => {
      spy.factoryCalls++;
      if (parts.client === undefined) throw new Error('no client in this test');
      return parts.client(o);
    },
    experiments: parts.experiments ?? { createPolicy: () => { throw new Error('no experiments in this test'); } },
    openStore: async () => {
      spy.storeOpens++;
      if (parts.openStore === undefined) throw new Error('no store in this test');
      return parts.openStore();
    },
    terminal: term,
    signal: parts.signal ?? new AbortController().signal,
    ...(parts.deadlineMs === undefined ? {} : { deadlineMs: parts.deadlineMs }),
  };
}

function run(argv: string[], svc: CliServices): Promise<number> {
  return main(argv, svc.terminal.out, svc.terminal.err, () => { throw new Error('doctor factory'); }, svc);
}

const ROOT_ENTRIES: Raw[] = [folder(1, null, `${SENTINEL_NAME}-F`), doc(1000, null, `${SENTINEL_NAME}-D`), doc(1001, null, 'Synthetic\u001b[31m\u202eNotebook')];

function tabletHandler(tree: Tree, onRequest?: (url: string, res: ServerResponse) => boolean) {
  return (req: IncomingMessage, res: ServerResponse) => {
    const url = req.url ?? '';
    if (onRequest?.(url, res) === true) return;
    if (/^\/download\/[0-9a-f-]{36}\/placeholder$/.test(url)) {
      res.writeHead(200, { 'content-type': 'application/pdf', 'content-length': PDF.byteLength });
      res.end(PDF);
      return;
    }
    for (const [key, entries] of tree) {
      if (url === (key === null ? '/documents/' : `/documents/${sid(key)}/`)) {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify(entries));
        return;
      }
    }
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end('[]');
  };
}

const rootTree = (): Tree => new Map([[null, ROOT_ENTRIES]]);
const listingClient = (mock: MockTablet, policy?: NetworkPolicy) => (o: ClientOptions) => createClientForPolicy(policy ?? createLoopbackTestPolicy(mock.port), o);

function assertNoPrivateData(text: string): void {
  assert.ok(!text.includes(SENTINEL_NAME), 'a name leaked');
  assert.ok(!text.includes(SENTINEL_ERROR_TEXT), 'raw error text leaked');
  assert.doesNotMatch(text, UUID, 'an identifier leaked');
  assert.doesNotMatch(text, /[A-Za-z]:\\/, 'an absolute path leaked');
  assert.doesNotMatch(text, /127\.0\.0\.1|10\.11\.99/, 'an address leaked');
}

async function withStoreRoot<T>(fn: (root: string, open: () => Promise<SnapshotStore>) => Promise<T>, allowlist?: unknown): Promise<T> {
  const root = makeTempRoot();
  try {
    if (allowlist !== undefined) {
      fs.mkdirSync(path.join(root, 'config'));
      fs.writeFileSync(path.join(root, 'config', 'export-allowlist.json'), JSON.stringify(allowlist));
    }
    return await fn(root, () => openSnapshotStore({ testRoot: root, testHooks: { freeBytes: 100 * 1024 ** 3 } }));
  } finally {
    removeTempRoot(root);
  }
}

// ---- argument validation and routing ---------------------------------------------

describe('command routing and strict arguments', () => {
  test('main routes list, export and experiment; --help prints usage and exits 0 without a client', async () => {
    const usages: Record<CommandName, string> = { list: LIST_USAGE, export: EXPORT_USAGE, experiment: EXPERIMENT_USAGE };
    for (const command of COMMAND_NAMES) {
      for (const flag of ['--help', '-h']) {
        const term = terminal();
        const spy = { factoryCalls: 0, storeOpens: 0 };
        assert.equal(await run([command, flag], services(term, {}, spy)), EXIT.OK);
        assert.equal(term.lines.join('\n'), usages[command]);
        assert.deepEqual(spy, { factoryCalls: 0, storeOpens: 0 });
      }
    }
  });

  test('the overall usage lists the commands and the new exit codes', async () => {
    const lines: string[] = [];
    assert.equal(await main(['--help'], (l) => lines.push(l), () => {}), EXIT.OK);
    const text = lines.join('\n');
    for (const name of ['doctor', 'list', 'export', 'experiment']) assert.match(text, new RegExp(`\\b${name}\\b`));
    assert.match(text, /5\s+.*refused/i);
    assert.match(text, /6\s+.*(cancel|stopped)/i);
  });

  const invalid: [string, string[]][] = [
    ['an unknown option', ['list', '--url', 'http://example.invalid/']],
    ['an unknown short option', ['list', '-x']],
    ['a host option', ['list', '--host', '10.11.99.1']],
    ['a positional argument', ['list', 'documents']],
    ['a repeated --json', ['list', '--json', '--json']],
    ['a repeated --timeout', ['list', '--timeout', '2000', '--timeout', '3000']],
    ['a timeout below range', ['list', '--timeout', '999']],
    ['a timeout above range', ['list', '--timeout', '30001']],
    ['a non-numeric timeout', ['list', '--timeout', '1e4']],
    ['a malformed folder identifier', ['list', '--folder', `${SENTINEL_ERROR_TEXT}`]],
    ['an uppercase folder identifier', ['list', '--folder', sid(0xabc).toUpperCase()]],
    ['--show-names with --json', ['list', '--show-names', '--json']],
    ['export without --id', ['export']],
    ['export with a repeated --id', ['export', '--id', sid(1000), '--id', sid(1001)]],
    ['export with a malformed id', ['export', '--id', SENTINEL_ERROR_TEXT]],
    ['export with an output option', ['export', '--id', sid(1000), '--output', 'C:\\x']],
    ['export with a storage root option', ['export', '--id', sid(1000), '--root', 'C:\\x']],
    ['export with a positional', ['export', sid(1000)]],
    ['experiment without a name', ['experiment']],
    ['experiment with an unknown name', ['experiment', 'nested-listing', '--folder', sid(1)]],
    ['experiment with two names', ['experiment', 'nested-listing-no-slash', 'pdf-download']],
    ['experiment with a pre-confirmation option', ['experiment', 'nested-listing-no-slash', '--folder', sid(1), '--yes']],
    ['experiment with a budget option', ['experiment', 'nested-listing-no-slash', '--folder', sid(1), '--budget', '9']],
    ['experiment with a repeated --document', ['experiment', 'pdf-download', '--document', sid(1000), '--document', sid(1001)]],
  ];
  for (const [name, argv] of invalid) {
    test(`refuses ${name}: exit 1, usage, no client, no store, nothing echoed`, async () => {
      const term = terminal({ tty: true });
      const spy = { factoryCalls: 0, storeOpens: 0 };
      assert.equal(await run(argv, services(term, {}, spy)), EXIT.INTERNAL);
      assert.deepEqual(spy, { factoryCalls: 0, storeOpens: 0 });
      assert.match(term.errors[0] ?? '', /^Error: /);
      assert.match(term.errors.join('\n'), /Usage: node src\/cli\/bridge\.ts/);
      const errorLine = term.errors[0]!;
      assert.ok(!errorLine.includes(SENTINEL_ERROR_TEXT), 'input echoed');
      assert.doesNotMatch(errorLine, UUID, 'identifier echoed');
      assert.ok(!errorLine.includes('example.invalid') && !errorLine.includes('C:\\x'), 'input echoed');
    });
  }

  test('runCommand never throws: an unexpected failure gives the generic message and exit 1', async () => {
    const term = terminal();
    const svc: CliServices = { ...services(term), clientFactory: () => { throw new TypeError(SENTINEL_ERROR_TEXT); } };
    assert.equal(await runCommand('list', [], svc), EXIT.INTERNAL);
    assert.ok(!term.text().includes(SENTINEL_ERROR_TEXT));
  });

  test('environment variables cannot select a target, root, policy or confirmation', async () => {
    const keys = ['BRIDGE_HOST', 'BRIDGE_URL', 'BRIDGE_DATA_ROOT', 'BRIDGE_CONFIRM', 'BRIDGE_ALLOW_DOWNLOAD', 'RMB_STORAGE_TARGET'];
    try {
      for (const k of keys) process.env[k] = '1';
      const term = terminal();
      const spy = { factoryCalls: 0, storeOpens: 0 };
      // Production-shaped export services: the gate still refuses before any store access.
      const svc = services(term, { client: (o) => createUsbWebClient(o) }, spy);
      assert.equal(await run(['export', '--id', sid(1000)], svc), EXIT.POLICY);
      assert.equal(spy.storeOpens, 0);
    } finally {
      for (const k of keys) delete process.env[k];
    }
  });
});

// ---- list ------------------------------------------------------------------------

describe('list', () => {
  test('default output: counts only, one request, no names, identifiers, paths or addresses', async () => {
    await withMockTablet(tabletHandler(rootTree()), async (mock) => {
      const term = terminal({ tty: true });
      assert.equal(await run(['list'], services(term, { client: listingClient(mock) })), EXIT.OK);
      assert.equal(mock.requests.length, 1);
      const text = term.text();
      assert.match(text, /Entries\s+3 \(folders 1, documents 2, other 0\)/);
      assert.match(text, /Requests\s+1 \(USB route verified before each\)/);
      assertNoPrivateData(text);
    });
  });

  test('--json output: counts only', async () => {
    await withMockTablet(tabletHandler(rootTree()), async (mock) => {
      const term = terminal();
      assert.equal(await run(['list', '--json'], services(term, { client: listingClient(mock) })), EXIT.OK);
      const payload = JSON.parse(term.lines.join('\n'));
      assert.deepEqual(Object.keys(payload).sort(), ['code', 'depth', 'entries', 'exitCode', 'ok', 'requests']);
      assert.equal(payload.entries.total, 3);
      assertNoPrivateData(term.text());
    });
  });

  test('--show-names displays names and identifiers in a terminal only, clearly separated and sanitized', async () => {
    await withMockTablet(tabletHandler(rootTree()), async (mock) => {
      const term = terminal({ tty: true });
      assert.equal(await run(['list', '--show-names'], services(term, { client: listingClient(mock) })), EXIT.OK);
      const text = term.text();
      const marker = term.lines.findIndex((l) => l.includes('Names and identifiers (displayed in this terminal only; not stored or logged)'));
      assert.ok(marker > 0, 'separated section');
      assert.ok(term.lines.slice(0, marker).every((l) => !l.includes(SENTINEL_NAME) && !UUID.test(l)), 'names only in the separated section');
      assert.ok(text.includes(`${SENTINEL_NAME}-F`) && text.includes(sid(1000)));
      assert.ok(!text.includes('\u001b') && !text.includes('\u202e'), 'terminal control characters are neutralized');
      assert.equal(mock.requests.length, 1);
    });
  });

  test('--show-names is refused when output is redirected, before any client or request', async () => {
    await withMockTablet(tabletHandler(rootTree()), async (mock) => {
      const term = terminal({ tty: false });
      const spy = { factoryCalls: 0, storeOpens: 0 };
      assert.equal(await run(['list', '--show-names'], services(term, { client: listingClient(mock) }, spy)), EXIT.INTERNAL);
      assert.equal(spy.factoryCalls, 0);
      assert.equal(mock.connectionsSeen(), 0);
    });
  });

  test('a nested path is refused under a policy without a nested form before any request', async () => {
    await withMockTablet(tabletHandler(rootTree()), async (mock) => {
      const term = terminal({ tty: true });
      assert.equal(await run(['list', '--folder', sid(1)], services(term, { client: listingClient(mock, createLoopbackExportTestPolicy(mock.port, null, 5)) })), EXIT.POLICY);
      assert.equal(mock.connectionsSeen(), 0);
      assert.match(term.text(), /nested listing not permitted|not permitted/);
      assertNoPrivateData(term.text());
    });
  });

  test('B1 promotion: list --folder under the production mirror uses exactly the trailing-slash form (1 + d requests)', async () => {
    await withMockTablet(tabletHandler(chainTree(1)), async (mock) => {
      const term = terminal();
      assert.deepEqual([...PRODUCTION_POLICY.templates], ['listRoot', 'listFolderCandidateTrailingSlash']);
      assert.equal(await run(['list', '--folder', sid(1), '--json'], services(term, { client: listingClient(mock) })), EXIT.OK);
      assert.deepEqual(mock.requests.map((r) => r.url), ['/documents/', `/documents/${sid(1)}/`]);
      assertNoPrivateData(term.text());
    });
  });

  test('explicit folder navigation (simulated promoted form): one listing per level, exact identifiers only', async () => {
    await withMockTablet(tabletHandler(chainTree(2)), async (mock) => {
      const policy = createLoopbackExportTestPolicy(mock.port, 'listFolderCandidateTrailingSlash', 10);
      const term = terminal();
      assert.equal(await run(['list', '--folder', sid(1), '--folder', sid(2), '--json'], services(term, { client: listingClient(mock, policy) })), EXIT.OK);
      assert.deepEqual(mock.requests.map((r) => r.url), ['/documents/', `/documents/${sid(1)}/`, `/documents/${sid(2)}/`]);
      assert.equal(JSON.parse(term.lines.join('\n')).depth, 2);
      // An identifier not in the parent listing is refused (no fuzzy or prefix match).
      const term2 = terminal();
      assert.equal(await run(['list', '--folder', sid(2)], services(term2, { client: listingClient(mock, policy) })), 5);
      assertNoPrivateData(term2.text());
    });
  });

  test('the command deadline stops a stalled listing (exit 6) and nothing is left running', async () => {
    await withMockTablet(tabletHandler(rootTree(), () => true), async (mock) => {
      const term = terminal();
      const started = Date.now();
      assert.equal(await run(['list', '--json'], services(term, { client: listingClient(mock), deadlineMs: 300 })), 6);
      assert.ok(Date.now() - started < 5000);
      const payload = JSON.parse(term.lines.join('\n'));
      assert.equal(payload.code, 'TIMEOUT');
      assert.equal(payload.details.phase, 'command-deadline');
    });
  });

  test('cancellation (Ctrl+C) during a listing exits 6 with a fixed message', async () => {
    const controller = new AbortController();
    await withMockTablet(tabletHandler(rootTree(), () => { controller.abort(); return true; }), async (mock) => {
      const term = terminal();
      assert.equal(await run(['list'], services(term, { client: listingClient(mock), signal: controller.signal })), 6);
      assert.match(term.text(), /CANCELLED/);
      assertNoPrivateData(term.text());
    });
  });

  test('the production Ctrl+C handler is removed when the command ends', async () => {
    await withMockTablet(tabletHandler(rootTree()), async (mock) => {
      const before = process.listenerCount('SIGINT');
      const term = terminal();
      const svc: CliServices = { ...services(term, { client: listingClient(mock) }) };
      delete (svc as { signal?: AbortSignal }).signal; // production wiring: process SIGINT
      assert.equal(await run(['list'], svc), EXIT.OK);
      assert.equal(process.listenerCount('SIGINT'), before);
      const failing: CliServices = { ...svc, clientFactory: () => { throw new Error('x'); } };
      await run(['list'], failing);
      assert.equal(process.listenerCount('SIGINT'), before, 'also after a failure');
    });
  });

  test('nothing is written to disk by list (no logs, no caches)', async () => {
    const project = path.resolve(import.meta.dirname, '..', '..');
    const before = fs.readdirSync(project).sort();
    await withMockTablet(tabletHandler(rootTree()), async (mock) => {
      const term = terminal({ tty: true });
      await run(['list', '--show-names'], services(term, { client: listingClient(mock) }));
    });
    assert.deepEqual(fs.readdirSync(project).sort(), before);
    assert.equal(fs.existsSync(path.join(project, 'data')), false);
  });
});

// ---- export ------------------------------------------------------------------------

describe('export', () => {
  test('production gate (real production client): refused, exit 4, before any store, file or tablet access', async () => {
    const term = terminal();
    const spy = { factoryCalls: 0, storeOpens: 0 };
    assert.equal(await run(['export', '--id', sid(1000), '--json'], services(term, { client: (o) => createUsbWebClient(o) }, spy)), EXIT.POLICY);
    assert.equal(spy.factoryCalls, 1);
    assert.equal(spy.storeOpens, 0);
    const payload = JSON.parse(term.lines.join('\n'));
    assert.equal(payload.details.reason, 'PDF export from the tablet is not enabled in this stage');
  });

  test('a listing-only loopback client is also refused before any request', async () => {
    await withMockTablet(tabletHandler(rootTree()), async (mock) => {
      const term = terminal();
      const spy = { factoryCalls: 0, storeOpens: 0 };
      assert.equal(await run(['export', '--id', sid(1000)], services(term, { client: listingClient(mock) }, spy)), EXIT.POLICY);
      assert.equal(spy.storeOpens, 0);
      assert.equal(mock.connectionsSeen(), 0);
    });
  });

  test('loopback export (all gates satisfied synthetically): exact request sequence, one snapshot, private output', async () => {
    await withMockTablet(tabletHandler(rootTree()), async (mock) => {
      await withStoreRoot(async (root, open) => {
        const policy = createLoopbackExportTestPolicy(mock.port, null, 10);
        const term = terminal();
        assert.equal(await run(['export', '--id', sid(1000)], services(term, { client: listingClient(mock, policy), openStore: open })), EXIT.OK);
        assert.deepEqual(mock.requests.map((r) => r.url), ['/documents/', `/download/${sid(1000)}/placeholder`, '/documents/']);
        assert.equal(listFiles(path.join(root, 'snapshots')).filter((f) => f.endsWith('export.pdf')).length, 1);
        assert.match(term.text(), /OK - snapshot published/);
        assertNoPrivateData(term.text());
      }, { schema: 1, entries: [{ docId: sid(1000), folderPath: [] }] });
    });
  });

  test('a document that is not allowlisted is refused before any request; nothing is published', async () => {
    await withMockTablet(tabletHandler(rootTree()), async (mock) => {
      await withStoreRoot(async (root, open) => {
        const policy = createLoopbackExportTestPolicy(mock.port, null, 10);
        const term = terminal();
        assert.equal(await run(['export', '--id', sid(1001)], services(term, { client: listingClient(mock, policy), openStore: open })), 5);
        assert.equal(mock.connectionsSeen(), 0);
        assert.deepEqual(listFiles(root).filter((f) => !f.startsWith('config')), []);
      }, { schema: 1, entries: [{ docId: sid(1000), folderPath: [] }] });
    });
  });

  test('a missing or invalid allowlist file is CONFIG_INVALID (exit 5); nothing is created or sent', async () => {
    await withMockTablet(tabletHandler(rootTree()), async (mock) => {
      for (const allowlist of [undefined, { schema: 1, entries: [{ docId: sid(1000), folderPath: [], extra: true }] }, { schema: 2, entries: [] }]) {
        await withStoreRoot(async (root, open) => {
          const policy = createLoopbackExportTestPolicy(mock.port, null, 10);
          const term = terminal();
          const before = listFiles(root);
          assert.equal(await run(['export', '--id', sid(1000), '--json'], services(term, { client: listingClient(mock, policy), openStore: open })), 5);
          assert.equal(JSON.parse(term.lines.join('\n')).code, 'CONFIG_INVALID');
          assert.deepEqual(listFiles(root), before);
          assertNoPrivateData(term.text());
        }, allowlist);
      }
      assert.equal(mock.connectionsSeen(), 0);
    });
  });
});

// ---- experiment ---------------------------------------------------------------------

describe('experiment', () => {
  test('physical gate: the plan is shown, then refused (exit 4) before confirmation, store or request', async () => {
    // B1: nested-listing experiments are closed by the promotion; E2 (download through
    // the promoted folder form) is planned with exactly 4 requests and refused by the gate.
    const cases: [string[], RegExp][] = [
      [['experiment', 'nested-listing-no-slash', '--folder', sid(1), '--folder', sid(2)], /nested-listing experiments are closed/],
      [['experiment', 'nested-listing-trailing-slash', '--folder', sid(1)], /nested-listing experiments are closed/],
      [['experiment', 'pdf-download', '--folder', sid(1), '--document', sid(1000)], /physical experiments are not enabled in this stage/],
    ];
    for (const [argv, refusal] of cases) {
      const term = terminal({ tty: true, answer: (p) => typed(p) });
      const spy = { factoryCalls: 0, storeOpens: 0 };
      assert.equal(await run(argv, services(term, { experiments: PHYSICAL_EXPERIMENT_ENVIRONMENT }, spy)), EXIT.POLICY);
      const text = term.text();
      assert.match(text, /experiment plan \(nothing has been sent\)/);
      assert.match(text, refusal);
      if (argv[1] === 'pdf-download') {
        assert.match(text, /exactly 4, in this order/);
        assert.match(text, /folder listing \(form with trailing slash\)|folder listing/);
      }
      assert.equal(term.reads, 0, 'no confirmation was requested');
      assert.deepEqual(spy, { factoryCalls: 0, storeOpens: 0 });
      assertNoPrivateData(text);
    }
  });

  test('the plan shows request kinds and counts, never identifiers', async () => {
    const term = terminal({ tty: true });
    await run(['experiment', 'nested-listing-trailing-slash', '--folder', sid(1), '--folder', sid(2), '--folder', sid(3)], services(term, {
      experiments: { createPolicy: () => { throw new Error('stop after plan'); } },
    }));
    assert.match(term.text(), /exactly 4, in this order/);
    assert.doesNotMatch(term.text(), UUID);
  });

  test('plans outside the approved design are refused before any policy (e.g. too deep listing or download)', async () => {
    const tooDeep = ['experiment', 'nested-listing-no-slash', ...Array.from({ length: 9 }, (_, i) => ['--folder', sid(i + 1)]).flat()];
    const tooDeepDownload = ['experiment', 'pdf-download', ...Array.from({ length: 8 }, (_, i) => ['--folder', sid(i + 1)]).flat(), '--document', sid(1000)];
    for (const argv of [tooDeep, tooDeepDownload]) {
      let created = 0;
      const term = terminal({ tty: true });
      assert.equal(await run(argv, services(term, { experiments: { createPolicy: () => { created++; throw new Error('x'); } } })), 5);
      assert.equal(created, 0);
    }
  });

  async function loopbackExperiment(mock: MockTablet, argv: string[], answer: (prompt: string, signal: AbortSignal) => string | null, extra: Partial<Parameters<typeof services>[1]> = {}, tty = true) {
    const term = terminal({ tty, answer });
    const env: ExperimentEnvironment = { createPolicy: (experiment, steps) => createLoopbackSequenceExperimentPolicy(mock.port, experiment, steps) };
    const code = await run(argv, services(term, { experiments: env, ...extra }));
    return { code, term };
  }

  test('loopback E1: exact confirmation, then exactly 1 + d requests in order', async () => {
    await withMockTablet(tabletHandler(chainTree(2), (url, res) => {
      if (!/^\/documents\/[0-9a-f-]{36}$/.test(url)) return false;
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(url.endsWith(sid(1)) ? chainTree(2).get(1) : chainTree(2).get(2)));
      return true;
    }), async (mock) => {
      const { code, term } = await loopbackExperiment(mock, ['experiment', 'nested-listing-no-slash', '--folder', sid(1), '--folder', sid(2)], (p) => typed(p));
      assert.equal(code, EXIT.OK, term.text());
      assert.equal(term.reads, 1);
      assert.deepEqual(mock.requests.map((r) => r.url), ['/documents/', `/documents/${sid(1)}`, `/documents/${sid(2)}`]);
      assert.match(term.text(), /Requests\s+3 of 3/);
      // The code shown is per run: the confirmation line contains the name and a 6-character code.
      assert.match(term.text(), /type:\s+nested-listing-no-slash [A-HJ-NP-Z2-9]{6}/);
      assertNoPrivateData(term.text());
    });
  });

  test('a wrong, partial or missing confirmation sends nothing (exit 5)', async () => {
    await withMockTablet(tabletHandler(chainTree(1)), async (mock) => {
      for (const answer of [() => 'nested-listing-no-slash AAAAAA', () => 'yes', () => '', () => null, (p: string) => typed(p).toLowerCase(), (p: string) => `${typed(p)} `]) {
        const { code, term } = await loopbackExperiment(mock, ['experiment', 'nested-listing-no-slash', '--folder', sid(1)], answer);
        assert.equal(code, 5, term.text());
        assert.match(term.text(), /confirmation did not match; nothing was sent/);
      }
      assert.equal(mock.connectionsSeen(), 0);
    });
  });

  test('the policy of a refused or cancelled run is discarded: its sequence is stopped when the command ends', async () => {
    const { experimentSequenceStatus } = await import('../../src/safety/networkGuard.ts');
    await withMockTablet(tabletHandler(chainTree(1)), async (mock) => {
      for (const [tty, answer] of [[true, () => 'wrong'], [false, () => null]] as const) {
        const created: NetworkPolicy[] = [];
        const env: ExperimentEnvironment = { createPolicy: (e, s) => { const p = createLoopbackSequenceExperimentPolicy(mock.port, e, s); created.push(p); return p; } };
        const term = terminal({ tty, answer });
        assert.equal(await run(['experiment', 'nested-listing-no-slash', '--folder', sid(1)], services(term, { experiments: env })), 5);
        assert.equal(created.length, 1);
        assert.equal(experimentSequenceStatus(created[0]!)!.halted, true);
      }
      assert.equal(mock.connectionsSeen(), 0);
    });
  });

  test('the code differs between runs; a code from an earlier run does not confirm a later one', async () => {
    await withMockTablet(tabletHandler(chainTree(1)), async (mock) => {
      let first = '';
      await loopbackExperiment(mock, ['experiment', 'nested-listing-no-slash', '--folder', sid(1)], (p) => { first = typed(p); return null; });
      let reused = 0;
      for (let i = 0; i < 3; i++) {
        const { code } = await loopbackExperiment(mock, ['experiment', 'nested-listing-no-slash', '--folder', sid(1)], () => first);
        if (code === EXIT.OK) reused++;
      }
      assert.ok(reused <= 1, 'an old code kept confirming');
    });
  });

  test('confirmation is refused without an interactive terminal (no pre-confirmation), before any request', async () => {
    await withMockTablet(tabletHandler(chainTree(1)), async (mock) => {
      for (const [tty, inputTty] of [[false, false], [true, false], [false, true]] as const) {
        const term = terminal({ tty, inputTty, answer: (p) => typed(p) });
        const env: ExperimentEnvironment = { createPolicy: (e, s) => createLoopbackSequenceExperimentPolicy(mock.port, e, s) };
        assert.equal(await run(['experiment', 'nested-listing-no-slash', '--folder', sid(1)], services(term, { experiments: env })), 5);
        assert.equal(term.reads, 0);
        assert.match(term.text(), /confirmation needs an interactive terminal/);
      }
      assert.equal(mock.connectionsSeen(), 0);
    });
  });

  test('Ctrl+C at the confirmation prompt cancels (exit 6); nothing is sent', async () => {
    await withMockTablet(tabletHandler(chainTree(1)), async (mock) => {
      const controller = new AbortController();
      const { code, term } = await loopbackExperiment(mock, ['experiment', 'nested-listing-no-slash', '--folder', sid(1)], () => { controller.abort(); return null; }, { signal: controller.signal });
      assert.equal(code, 6);
      assert.match(term.text(), /CANCELLED/);
      assert.equal(mock.connectionsSeen(), 0);
    });
  });

  test('a failing request stops the experiment: no retry, no fallback, requests reported', async () => {
    await withMockTablet(tabletHandler(chainTree(2), (url, res) => {
      if (url === '/documents/') return false;
      res.writeHead(500, { 'content-type': 'text/plain' });
      res.end(SENTINEL_ERROR_TEXT);
      return true;
    }), async (mock) => {
      const { code, term } = await loopbackExperiment(mock, ['experiment', 'nested-listing-trailing-slash', '--folder', sid(1), '--folder', sid(2)], (p) => typed(p));
      assert.equal(code, EXIT.INVALID_RESPONSE, 'HTTP_ERROR');
      assert.equal(mock.requests.length, 2);
      assert.match(term.text(), /Requests\s+2 of 3 \(the experiment stopped; no retry\)/);
      assertNoPrivateData(term.text());
    });
  });

  test('loopback E2 at d = 0: confirmation, then root listing, download, root listing; one snapshot', async () => {
    await withMockTablet(tabletHandler(rootTree()), async (mock) => {
      await withStoreRoot(async (root, open) => {
        const { code, term } = await loopbackExperiment(mock, ['experiment', 'pdf-download', '--document', sid(1000)], (p) => typed(p), { openStore: open });
        assert.equal(code, EXIT.OK, term.text());
        assert.deepEqual(mock.requests.map((r) => r.url), ['/documents/', `/download/${sid(1000)}/placeholder`, '/documents/']);
        assert.equal(listFiles(path.join(root, 'snapshots')).filter((f) => f.endsWith('export.pdf')).length, 1);
        assertNoPrivateData(term.text());
      }, { schema: 1, entries: [{ docId: sid(1000), folderPath: [] }] });
    });
  });

  test('E2 as planned for B2 (d = 1, promoted form) through the CLI: exactly 4 requests, one snapshot, no identifiers shown', async () => {
    await withMockTablet(tabletHandler(chainTree(1)), async (mock) => {
      await withStoreRoot(async (root, open) => {
        const term = terminal({ tty: true, answer: (p) => typed(p) });
        const env: ExperimentEnvironment = {
          createPolicy: (experiment, steps) => createLoopbackSequenceExperimentPolicy(mock.port, experiment, steps, { promotedFolderTemplate: 'listFolderCandidateTrailingSlash' }),
        };
        const code = await run(['experiment', 'pdf-download', '--folder', sid(1), '--document', sid(1001)], services(term, { experiments: env, openStore: open }));
        assert.equal(code, EXIT.OK, term.text());
        assert.deepEqual(mock.requests.map((r) => r.url), ['/documents/', `/documents/${sid(1)}/`, `/download/${sid(1001)}/placeholder`, `/documents/${sid(1)}/`]);
        assert.match(term.text(), /exactly 4, in this order/);
        assert.match(term.text(), /Requests\s+4 of 4/);
        assert.equal(listFiles(path.join(root, 'snapshots')).filter((f) => f.endsWith('export.pdf')).length, 1);
        assert.doesNotMatch(term.text(), UUID);
        assertNoPrivateData(term.text());
      }, { schema: 1, entries: [{ docId: sid(1001), folderPath: [sid(1)] }] });
    });
  });

  test('E2 needs the allowlist: refused before confirmation and request when the file is missing', async () => {
    await withMockTablet(tabletHandler(rootTree()), async (mock) => {
      await withStoreRoot(async (_root, open) => {
        const { code, term } = await loopbackExperiment(mock, ['experiment', 'pdf-download', '--document', sid(1000)], (p) => typed(p), { openStore: open });
        assert.equal(code, 5);
        assert.equal(term.reads, 0);
        assert.equal(mock.connectionsSeen(), 0);
      });
    });
  });
});

describe('terminal output safety', () => {
  test('terminalSafe neutralizes control, escape and bidirectional characters and bounds length', () => {
    assert.equal(terminalSafe('a\u001b[2Jb\u0007c\u202ed\u2066e\u0085f\u007f'), 'a?[2Jb?c?d?e?f?');
    assert.equal(terminalSafe('x'.repeat(500)), `${'x'.repeat(200)}...`);
    assert.equal(terminalSafe('Synthetic Notebook'), 'Synthetic Notebook');
  });
});

describe('lifecycle: nothing outlives a command', () => {
  test('no sockets, timers or child processes remain after list, export and experiment runs', async () => {
    const interesting = (r: string) => /TCP|Timeout|Process|Pipe|FSReq|FileHandle/.test(r);
    const count = () => process.getActiveResourcesInfo().filter(interesting).length;
    await withMockTablet(tabletHandler(rootTree()), async (mock) => {
      const baseline = count();
      await withStoreRoot(async (_root, open) => {
        const policy = createLoopbackExportTestPolicy(mock.port, null, 10);
        await run(['list'], services(terminal(), { client: listingClient(mock) }));
        await run(['export', '--id', sid(1000)], services(terminal(), { client: listingClient(mock, policy), openStore: open }));
        const env: ExperimentEnvironment = { createPolicy: (e, s) => createLoopbackSequenceExperimentPolicy(mock.port, e, s) };
        await run(['experiment', 'pdf-download', '--document', sid(1000)], services(terminal({ tty: true, answer: (p) => typed(p) }), { experiments: env, openStore: open }));
      }, { schema: 1, entries: [{ docId: sid(1000), folderPath: [] }] });
      await new Promise((r) => setImmediate(r));
      assert.ok(count() <= baseline, `resources left: ${process.getActiveResourcesInfo().filter(interesting).join(', ')}`);
    });
  });

  test('the export lock is released after success and after failure', async () => {
    await withMockTablet(tabletHandler(rootTree(), (url, res) => {
      if (!url.startsWith('/download/')) return false;
      res.writeHead(500, { 'content-type': 'text/plain' });
      res.end('x');
      return true;
    }), async (mock) => {
      await withStoreRoot(async (root, open) => {
        const policy = createLoopbackExportTestPolicy(mock.port, null, 10);
        assert.equal(await run(['export', '--id', sid(1000)], services(terminal(), { client: listingClient(mock, policy), openStore: open })), EXIT.INVALID_RESPONSE);
        assert.ok(!listFiles(root).some((f) => /lock/i.test(f)), 'a lock was left behind');
      }, { schema: 1, entries: [{ docId: sid(1000), folderPath: [] }] });
    });
  });
});
