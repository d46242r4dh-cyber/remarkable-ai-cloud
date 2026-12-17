// Secure USB transport (TRANSPORT-REVIEW §2) against loopback servers only.
// Route verification is replaced by test stand-ins through the loopback policy's
// private hooks; the real Windows query and the tablet are never used here.

import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createClientForPolicy, createUsbWebClient } from '../../src/device/usbWebClient.ts';
import { createLoopbackTestPolicy, loopbackTestHooks, PRODUCTION_POLICY } from '../../src/safety/networkGuard.ts';
import type { LoopbackTestHooks } from '../../src/safety/networkGuard.ts';
import { BridgeError } from '../../src/errors.ts';
import { SENTINEL_NAME, syntheticListing } from '../fixtures/synthetic.ts';
import { json, noOpenServers, silent, stallAfterHeaders, startMockTablet, withMockTablet } from '../helpers/mockTablet.ts';
import type { MockTablet } from '../helpers/mockTablet.ts';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const CLIENT_URL = pathToFileURL(fileURLToPath(new URL('../../src/device/usbWebClient.ts', import.meta.url))).href;
const GUARD_URL = pathToFileURL(fileURLToPath(new URL('../../src/safety/networkGuard.ts', import.meta.url))).href;

after(() => assert.ok(noOpenServers(), 'a mock server was left open'));

function clientWith(mock: MockTablet, hooks: LoopbackTestHooks, timeoutMs = 2000) {
  return createClientForPolicy(createLoopbackTestPolicy(mock.port, hooks), { timeoutMs });
}

async function expectCode(promise: Promise<unknown>, code: string): Promise<BridgeError> {
  let caught: unknown;
  await assert.rejects(promise, (err: unknown) => {
    caught = err;
    return err instanceof BridgeError && err.code === code;
  });
  const err = caught as BridgeError;
  const text = `${err.message} ${JSON.stringify(err.details)}`;
  assert.doesNotMatch(text, /\d+\.\d+\.\d+\.\d+/, 'an address leaked into the error');
  assert.ok(!text.includes(SENTINEL_NAME));
  return err;
}

/** Waits until no TCP socket handle is open in this process (servers excluded). */
async function noClientSockets(limitMs = 1000): Promise<boolean> {
  const deadline = performance.now() + limitMs;
  const open = () => process.getActiveResourcesInfo().filter((r) => r === 'TCPSocketWrap').length;
  while (open() > 0 && performance.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 10));
  return open() === 0;
}

describe('route verification gates every request', { timeout: 20_000 }, () => {
  for (const code of ['USB_NOT_CONNECTED', 'ROUTE_REJECTED', 'ROUTE_UNVERIFIED'] as const) {
    test(`${code}: no socket is created and nothing reaches the network`, async () => {
      await withMockTablet(json(syntheticListing()), async (mock) => {
        let sockets = 0;
        const client = clientWith(mock, {
          verifyRoute: async () => { throw new BridgeError(code, 'synthetic', { check: 'synthetic' }); },
          connect: (o) => { sockets++; return net.createConnection(o); },
        });
        await expectCode(client.listRoot(), code);
        assert.equal(sockets, 0);
        assert.equal(mock.connectionsSeen(), 0);
      });
    });
  }

  test('verification runs before every request (nothing is cached)', async () => {
    await withMockTablet(json([]), async (mock) => {
      let checks = 0;
      const client = clientWith(mock, { verifyRoute: async () => { checks++; return { localAddress: '127.0.0.1' }; } });
      await client.listRoot();
      await client.listRoot();
      await client.listRoot();
      assert.equal(checks, 3);
    });
  });

  test('the route check time is reported separately', async () => {
    await withMockTablet(json([]), async (mock) => {
      const client = clientWith(mock, { verifyRoute: async () => { await new Promise((r) => setTimeout(r, 60)); return { localAddress: '127.0.0.1' }; } });
      const result = await client.listRoot();
      assert.ok(result.routeCheckMs >= 50, String(result.routeCheckMs));
    });
  });
});

describe('socket verification before any request byte (Layer 4)', { timeout: 20_000 }, () => {
  test('a socket bound to an address other than the verified one is destroyed before HTTP sees it', async () => {
    await withMockTablet(json(syntheticListing()), async (mock) => {
      const client = clientWith(mock, { bindAddressOverride: '127.0.0.2' }); // verified address stays 127.0.0.1
      const err = await expectCode(client.listRoot(), 'ROUTE_REJECTED');
      assert.equal(err.details.check, 'socket-local-address-mismatch');
      await new Promise((resolve) => setTimeout(resolve, 100));
      assert.equal(mock.connectionsSeen(), 1, 'positive control: the TCP connection itself was made');
      assert.equal(mock.bytesReceived(), 0, 'request bytes were transmitted before verification');
      assert.equal(mock.requests.length, 0);
    });
  });

  test('a socket connected to an unexpected endpoint is destroyed before any request byte', async () => {
    await withMockTablet(json([]), async (expected) => {
      await withMockTablet(json(syntheticListing()), async (decoy) => {
        const client = clientWith(expected, { connect: (o) => net.createConnection({ ...o, port: decoy.port }) });
        const err = await expectCode(client.listRoot(), 'ROUTE_REJECTED');
        assert.equal(err.details.check, 'socket-remote-address-mismatch');
        await new Promise((resolve) => setTimeout(resolve, 100));
        assert.equal(decoy.connectionsSeen(), 1);
        assert.equal(decoy.bytesReceived(), 0, 'request bytes reached the decoy');
        assert.equal(expected.connectionsSeen(), 0);
      });
    });
  });

  test('the HTTP layer never gets a socket that has not passed the connect-time check', async () => {
    // A socket that is already connected never emits 'connect' again, so it never
    // passes the check: the request must time out with zero bytes sent, rather
    // than being written straight away.
    await withMockTablet(json([]), async (mock) => {
      const ready = net.createConnection({ host: '127.0.0.1', port: mock.port, localAddress: '127.0.0.1' });
      await new Promise((resolve) => ready.once('connect', resolve));
      const client = clientWith(mock, { connect: () => ready }, 300);
      await expectCode(client.listRoot(), 'TIMEOUT');
      await new Promise((resolve) => setTimeout(resolve, 50));
      assert.equal(mock.bytesReceived(), 0, 'request bytes were written to an unverified socket');
      assert.ok(ready.destroyed);
    });
  });

  test('positive control: a matching socket does carry the request', async () => {
    await withMockTablet(json([]), async (mock) => {
      await clientWith(mock, {}).listRoot();
      assert.ok(mock.bytesReceived() > 0);
      assert.equal(mock.requests.length, 1);
    });
  });
});

describe('route changes between verification and connection', { timeout: 20_000 }, () => {
  test('the verified address vanished: binding fails, nothing is sent anywhere (USB_CONNECTION_LOST)', async () => {
    await withMockTablet(json([]), async (mock) => {
      // 192.0.2.10 (TEST-NET-1) is not assigned to this PC: like a USB adapter removed after verification.
      const client = clientWith(mock, { verifyRoute: async () => ({ localAddress: '192.0.2.10' }) });
      const err = await expectCode(client.listRoot(), 'USB_CONNECTION_LOST');
      assert.equal(err.details.networkCode, 'EADDRNOTAVAIL');
      assert.equal(mock.connectionsSeen(), 0);
    });
  });

  test('the connection is always bound to the verified address, never left to the OS to choose', async () => {
    await withMockTablet(json([]), async (mock) => {
      const seen: (string | undefined)[] = [];
      const client = clientWith(mock, { connect: (o) => { seen.push(o.localAddress); return net.createConnection(o); } });
      await client.listRoot();
      assert.deepEqual(seen, ['127.0.0.1']);
    });
  });
});

describe('cancellation and cleanup', { timeout: 20_000 }, () => {
  test('a connection that never completes is cancelled at the timeout and its socket destroyed', async () => {
    const pending: net.Socket[] = [];
    const policy = createLoopbackTestPolicy(50999, { connect: () => { const s = new net.Socket(); pending.push(s); return s; } });
    const started = performance.now();
    await expectCode(createClientForPolicy(policy, { timeoutMs: 300 }).listRoot(), 'TIMEOUT');
    const elapsed = performance.now() - started;
    assert.ok(elapsed >= 290 && elapsed < 1500, `took ${Math.round(elapsed)} ms`);
    assert.equal(pending.length, 1);
    assert.ok(pending[0]!.destroyed, 'the pending socket was not destroyed');
  });

  for (const [label, handler] of [['no answer after connecting', silent], ['body stalls after the headers', stallAfterHeaders]] as const) {
    test(`timeout with ${label}: both ends of the connection are closed`, async () => {
      await withMockTablet(handler, async (mock) => {
        await expectCode(clientWith(mock, {}, 300).listRoot(), 'TIMEOUT');
        assert.ok(await noClientSockets(), 'a client socket was left open');
        const deadline = performance.now() + 1000;
        while (mock.openSockets() > 0 && performance.now() < deadline) await new Promise((r) => setTimeout(r, 10));
        assert.equal(mock.openSockets(), 0, 'the server still sees an open connection');
      });
    });
  }

  test('the server resetting the connection mid-body gives UNAVAILABLE promptly and cleans up', async () => {
    await withMockTablet((req, res) => {
      res.writeHead(200, { 'content-type': 'application/json', 'content-length': 1000 });
      res.write('[');
      setTimeout(() => req.socket.destroy(), 20);
    }, async (mock) => {
      const started = performance.now();
      await expectCode(clientWith(mock, {}, 5000).listRoot(), 'UNAVAILABLE');
      assert.ok(performance.now() - started < 1000);
      assert.ok(await noClientSockets());
    });
  });

  test('refused, redirected, oversized and successful requests leave no socket or timer behind', async () => {
    const timersBefore = process.getActiveResourcesInfo().filter((r) => r === 'Timeout').length;
    await withMockTablet(json([]), async (mock) => { await clientWith(mock, {}).listRoot(); });
    await withMockTablet((_q, s) => { s.writeHead(302, { location: '/x', 'content-length': 0 }); s.end(); }, async (mock) => {
      await expectCode(clientWith(mock, {}).listRoot(), 'REDIRECT_REJECTED');
    });
    await withMockTablet(json(syntheticListing()), async (mock) => {
      await expectCode(createClientForPolicy(createLoopbackTestPolicy(mock.port), { maxBytes: 10 }).listRoot(), 'TOO_LARGE');
    });
    const closed = await startMockTablet(json([]));
    const port = closed.port;
    await closed.close();
    await expectCode(createClientForPolicy(createLoopbackTestPolicy(port)).listRoot(), 'CONNECTION_REFUSED');
    assert.ok(await noClientSockets(), 'a client socket was left open');
    assert.equal(process.getActiveResourcesInfo().filter((r) => r === 'Timeout').length, timersBefore, 'a timer was left running');
  });
});

describe('normal process termination after a timeout (child processes, no forced exit)', { timeout: 20_000 }, () => {
  // The child reports the timeout, then simply returns; the 'exit' event fires
  // only once the event loop is empty, so its delay measures leftover resources.
  const CHILD = `
const { createLoopbackTestPolicy } = await import(${JSON.stringify(GUARD_URL)});
const { createClientForPolicy } = await import(${JSON.stringify(CLIENT_URL)});
const net = await import('node:net');
const [mode, port] = process.argv.slice(-2);
const hooks = mode === 'pending' ? { connect: () => new net.Socket() } : {};
let reportedAt = 0;
process.on('exit', () => process.stderr.write(JSON.stringify({ exitDelayMs: Math.round(performance.now() - reportedAt) })));
try {
  await createClientForPolicy(createLoopbackTestPolicy(Number(port), hooks), { timeoutMs: 300 }).listRoot();
  console.log('UNEXPECTED-SUCCESS');
} catch (e) {
  reportedAt = performance.now();
  console.log(e.code);
}
`;

  function runChild(mode: string, port: number): Promise<{ code: string; exitDelayMs: number; status: number | null }> {
    return new Promise((resolve, reject) => {
      const env = { ...process.env, NODE_TEST_CONTEXT: 'child-v8' };
      for (const key of ['NODE_OPTIONS', 'NODE_USE_ENV_PROXY']) delete env[key];
      const child = spawn(process.execPath, ['--input-type=module', '-e', CHILD, mode, String(port)], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
      let out = '';
      let err = '';
      child.stdout.on('data', (d) => { out += d; });
      child.stderr.on('data', (d) => { err += d; });
      const guard = setTimeout(() => { child.kill(); reject(new Error('child did not exit within 15 s')); }, 15_000);
      child.on('close', (status) => {
        clearTimeout(guard);
        try {
          resolve({ code: out.trim(), exitDelayMs: JSON.parse(err.trim().split('\n').at(-1)!).exitDelayMs, status });
        } catch {
          reject(new Error(`unexpected child output: ${out} ${err}`));
        }
      });
    });
  }

  test('pending connection: process exits within 500 ms after reporting TIMEOUT', async () => {
    const r = await runChild('pending', 50998);
    assert.equal(r.code, 'TIMEOUT');
    assert.equal(r.status, 0);
    assert.ok(r.exitDelayMs < 500, `exit ${r.exitDelayMs} ms after reporting`);
  });

  for (const [mode, handler] of [['silent', silent], ['stalled-body', stallAfterHeaders]] as const) {
    test(`${mode} server in another process: exits within 500 ms after reporting TIMEOUT`, async () => {
      await withMockTablet(handler, async (mock) => {
        const r = await runChild(mode, mock.port);
        assert.equal(r.code, 'TIMEOUT');
        assert.equal(r.status, 0);
        assert.ok(r.exitDelayMs < 500, `exit ${r.exitDelayMs} ms after reporting`);
      });
    });
  }
});

describe('production isolation from test-only mechanisms', { timeout: 20_000 }, () => {
  test('the production policy has no test hooks and the production client cannot be redirected', () => {
    assert.throws(() => loopbackTestHooks(PRODUCTION_POLICY), (e: unknown) => e instanceof BridgeError && e.code === 'POLICY_VIOLATION');
    const client = createUsbWebClient();
    assert.equal(client.target, 'http://10.11.99.1/documents/');
    assert.deepEqual(Object.keys(client).sort(), ['listRoot', 'target']);
  });

  test('the loopback policy and its hooks cannot be created outside the test runner', async () => {
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    const code = `const { createLoopbackTestPolicy } = await import(${JSON.stringify(GUARD_URL)});
try { createLoopbackTestPolicy(50000, { verifyRoute: async () => ({ localAddress: '127.0.0.1' }) }); console.log('CREATED'); }
catch (e) { console.log(e.code); }`;
    const out = await new Promise<string>((resolve, reject) => {
      const child = spawn(process.execPath, ['--input-type=module', '-e', code], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'ignore'] });
      let text = '';
      // Bounded: kill only this child if it does not finish.
      const guard = setTimeout(() => { child.kill(); reject(new Error('child did not exit within 15 s')); }, 15_000);
      child.stdout.on('data', (d) => { text += d; });
      child.on('close', () => { clearTimeout(guard); resolve(text.trim()); });
    });
    assert.equal(out, 'POLICY_VIOLATION');
  });
});
