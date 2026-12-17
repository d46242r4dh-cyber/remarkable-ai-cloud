// Stage 1C-5: command deadline (D-H3) and cancellation through route
// verification (PowerShell query stand-in, UDP route lookup). No network
// traffic: the UDP lookup only selects a route; the query is a Node.js stand-in.

import { afterEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { commandCancellation as productionCancellation } from '../../src/cli/common.ts';
import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import {
  COMMAND_DEADLINE_MS,
  assertContextActive,
  closeCommandContext,
  commandSignal,
  createCommandContext,
} from '../../src/device/commandContext.ts';
import { runRouteQuery } from '../../src/device/windowsRouteQuery.ts';
import { udpRouteSource, verifyLocalRoute, verifyUsbRoute } from '../../src/device/usbRoute.ts';
import type { RouteDeps, UsbRoute } from '../../src/device/usbRoute.ts';
import type { OsRouteReport } from '../../src/device/windowsRouteQuery.ts';
import { BridgeError, abortError } from '../../src/errors.ts';

const started: ChildProcess[] = [];
const exited = (c: ChildProcess) => c.exitCode !== null || c.signalCode !== null;

afterEach(async () => {
  const running = started.splice(0).filter((c) => !exited(c));
  for (const child of running) child.kill();
  await Promise.all(running.map((c) => (exited(c) ? undefined : new Promise((r) => c.once('exit', r)))));
});

function hangingQuery(spawned: ChildProcess[]) {
  return () => {
    const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    spawned.push(child);
    started.push(child);
    return child;
  };
}

/** Minimal valid synthetic OS report (USB adapter only), same shape as in usbRoute.test.ts. */
function validReport(): OsRouteReport {
  return {
    adapters: [{ name: 'Synthetic USB', ifIndex: 17, description: 'Synthetic USB Remote NDIS Network Device', status: 'Up' }],
    addresses: [{ ifIndex: 17, address: '10.11.99.2', prefixLength: 29, state: 'Preferred' }],
    interfaces: [{ ifIndex: 17, connected: true, weakHostSend: false, weakHostReceive: false, forwarding: false }],
    route: { ifIndex: 17, destinationPrefix: '10.11.99.0/29', nextHop: '0.0.0.0', sourceAddress: '10.11.99.2', sourceIfIndex: 17 },
  } as OsRouteReport;
}

function code(expected: string, phase?: string) {
  return (err: unknown) => err instanceof BridgeError && err.code === expected && (phase === undefined || err.details.phase === phase);
}

describe('command deadline (D-H3)', () => {
  test('the default deadline is 300 s; it can be lowered, never raised', () => {
    assert.equal(COMMAND_DEADLINE_MS, 300_000);
    for (const deadlineMs of [0, -1, 1.5, COMMAND_DEADLINE_MS + 1, Number.NaN]) {
      assert.throws(() => createCommandContext({ deadlineMs }), RangeError, String(deadlineMs));
    }
    const ctx = createCommandContext({ deadlineMs: COMMAND_DEADLINE_MS });
    assert.equal(commandSignal(ctx).aborted, false);
    closeCommandContext(ctx);
  });

  test('when the deadline passes the context reports TIMEOUT (command-deadline), not cancellation', async () => {
    const ctx = createCommandContext({ deadlineMs: 50 });
    await new Promise((r) => setTimeout(r, 120));
    assert.equal(commandSignal(ctx).aborted, true);
    assert.throws(() => assertContextActive(ctx), code('TIMEOUT', 'command-deadline'));
  });

  test('with a caller signal, the deadline still applies (combined signal)', async () => {
    const controller = new AbortController();
    const ctx = createCommandContext({ signal: controller.signal, deadlineMs: 50 });
    await new Promise((r) => setTimeout(r, 120));
    assert.equal(controller.signal.aborted, false);
    assert.throws(() => assertContextActive(ctx), code('TIMEOUT', 'command-deadline'));
  });


  test('a caller abort is CANCELLED, and the combined signal fires', () => {
    const controller = new AbortController();
    const ctx = createCommandContext({ signal: controller.signal });
    controller.abort();
    assert.equal(commandSignal(ctx).aborted, true);
    assert.throws(() => assertContextActive(ctx), code('CANCELLED'));
  });

  test('abortError never exposes the abort reason text', () => {
    const controller = new AbortController();
    controller.abort(new Error('SYNTHETIC-RAW-ERROR-TEXT-7f3a'));
    const err = abortError(controller.signal);
    assert.equal(err.code, 'CANCELLED');
    assert.doesNotMatch(`${err.message} ${JSON.stringify(err.details)}`, /SYNTHETIC/);
    const own = new BridgeError('TIMEOUT', 'x', { phase: 'first-byte' });
    const c2 = new AbortController();
    c2.abort(own);
    assert.equal(abortError(c2.signal), own, 'a BridgeError reason is passed through');
  });
});

describe('cancellation of route verification', () => {
  test('an already-aborted signal starts no query process', async () => {
    const spawned: ChildProcess[] = [];
    const controller = new AbortController();
    controller.abort();
    await assert.rejects(runRouteQuery({ spawnProcess: hangingQuery(spawned), signal: controller.signal }), code('CANCELLED'));
    assert.equal(spawned.length, 0);
  });

  test('aborting kills the query process and waits for it to exit', async () => {
    const spawned: ChildProcess[] = [];
    const controller = new AbortController();
    const t0 = performance.now();
    const pending = runRouteQuery({ spawnProcess: hangingQuery(spawned), signal: controller.signal, timeoutMs: 20_000 });
    setTimeout(() => controller.abort(), 150);
    await assert.rejects(pending, code('CANCELLED'));
    assert.ok(performance.now() - t0 < 5000);
    assert.equal(spawned.length, 1);
    assert.ok(exited(spawned[0]!), 'the query process was still running');
  });

  test('a deadline signal stops the query with TIMEOUT (command-deadline)', async () => {
    const spawned: ChildProcess[] = [];
    const ctx = createCommandContext({ deadlineMs: 150 });
    await assert.rejects(
      runRouteQuery({ spawnProcess: hangingQuery(spawned), signal: commandSignal(ctx), timeoutMs: 20_000 }),
      code('TIMEOUT', 'command-deadline'),
    );
    assert.ok(exited(spawned[0]!));
  });

  test('the UDP route lookup refuses to start after an abort (no socket)', async () => {
    const controller = new AbortController();
    controller.abort();
    await assert.rejects(udpRouteSource('127.0.0.1', 80, 1000, controller.signal), code('CANCELLED'));
  });

  test('the UDP route lookup completes normally with a live signal', async () => {
    const controller = new AbortController();
    assert.equal(await udpRouteSource('127.0.0.1', 80, 1000, controller.signal), '127.0.0.1');
  });

  const ROUTE: UsbRoute = Object.freeze({ localAddress: '10.11.99.2', adapterName: 'Synthetic USB' });
  const INTERFACES = () => ({ 'Synthetic USB': [{ address: '10.11.99.2', netmask: '255.255.255.248', family: 'IPv4', internal: false }] });

  test('a cancelled route lookup is reported as cancellation, not as a route failure', async () => {
    const controller = new AbortController();
    const deps: Pick<RouteDeps, 'networkInterfaces' | 'routeSource'> = {
      networkInterfaces: INTERFACES,
      routeSource: (_h, _p, signal) => new Promise((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(abortError(signal)), { once: true });
      }),
    };
    const pending = verifyLocalRoute(ROUTE, deps, controller.signal);
    controller.abort();
    await assert.rejects(pending, code('CANCELLED'));
  });

  test('verifyUsbRoute passes the signal to the OS query and stops between steps', async () => {
    const controller = new AbortController();
    let querySignal: AbortSignal | undefined;
    let lookups = 0;
    const deps: RouteDeps = {
      queryOs: async (signal) => {
        querySignal = signal;
        controller.abort();
        return validReport();
      },
      networkInterfaces: INTERFACES,
      routeSource: async () => { lookups++; return '10.11.99.2'; },
    };
    await assert.rejects(verifyUsbRoute(deps, controller.signal), code('CANCELLED'));
    assert.equal(querySignal, controller.signal);
    assert.equal(lookups, 0, 'no route lookup after the abort');
  });
});

// Agent 1 (export recovery review): Ctrl+C handling of the production wiring.

describe('Ctrl+C: the first press cancels, the second is absorbed during cleanup', () => {
  test('two presses abort once and keep the process alive; a third would reach the default handler', () => {
    const baseline = process.listenerCount('SIGINT');
    const c = productionCancellation(undefined);
    try {
      assert.equal(process.listenerCount('SIGINT'), baseline + 1);
      process.emit('SIGINT');
      assert.equal(c.signal.aborted, true);
      assert.equal(process.listenerCount('SIGINT'), baseline + 1, 'still absorbing during cleanup');
      process.emit('SIGINT');
      assert.equal(process.listenerCount('SIGINT'), baseline, 'third press falls through to the default');
    } finally {
      c.dispose();
    }
    assert.equal(process.listenerCount('SIGINT'), baseline);
  });

  test('dispose removes the handler when the command ends without any press', () => {
    const baseline = process.listenerCount('SIGINT');
    const c = productionCancellation(undefined);
    c.dispose();
    assert.equal(process.listenerCount('SIGINT'), baseline);
    assert.equal(c.signal.aborted, false);
  });

  test('an external signal is used as is and installs no handler', () => {
    const baseline = process.listenerCount('SIGINT');
    const controller = new AbortController();
    const c = productionCancellation(controller.signal);
    assert.equal(c.signal, controller.signal);
    assert.equal(process.listenerCount('SIGINT'), baseline);
  });
});
