// USB route verification (Layers 1 and 2) with SYNTHETIC Windows and Node data.
// No OS query runs here; the only real socket is a UDP route lookup on 127.0.0.1.

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import dgram from 'node:dgram';
import {
  inUsbSubnet,
  ipv4ToInt,
  udpRouteSource,
  verifyLocalRoute,
  verifyOsRoute,
  verifyUsbRoute,
} from '../../src/device/usbRoute.ts';
import type { LocalInterfaceAddress, RouteDeps, UsbRoute } from '../../src/device/usbRoute.ts';
import type { OsRouteReport } from '../../src/device/windowsRouteQuery.ts';
import { BridgeError } from '../../src/errors.ts';

// Synthetic report shaped like a PC with the tablet on USB plus Wi-Fi.
const USB = 17;
const WIFI = 5;
const VPN = 30;
const USB_NAME = 'SYNTH-USB-ADAPTER';

function report(overrides: Partial<{ [K in keyof OsRouteReport]: OsRouteReport[K] }> = {}): OsRouteReport {
  return {
    adapters: [
      { name: USB_NAME, ifIndex: USB, description: 'Synthetic USB Remote NDIS Network Device', status: 'Up' },
      { name: 'SYNTH-WIFI', ifIndex: WIFI, description: 'Synthetic Wireless Adapter', status: 'Up' },
      { name: 'SYNTH-CABLE', ifIndex: 9, description: 'Synthetic Ethernet Controller', status: 'Disconnected' },
    ],
    addresses: [
      { ifIndex: USB, address: '10.11.99.2', prefixLength: 29, state: 'Preferred' },
      { ifIndex: WIFI, address: '192.168.50.20', prefixLength: 24, state: 'Preferred' },
      { ifIndex: 1, address: '127.0.0.1', prefixLength: 8, state: 'Preferred' },
    ],
    interfaces: [
      { ifIndex: USB, connected: true, weakHostSend: false, weakHostReceive: false, forwarding: false },
      { ifIndex: WIFI, connected: true, weakHostSend: false, weakHostReceive: false, forwarding: false },
      { ifIndex: 9, connected: false, weakHostSend: false, weakHostReceive: false, forwarding: false },
      { ifIndex: 1, connected: true, weakHostSend: false, weakHostReceive: false, forwarding: false },
    ],
    route: { ifIndex: USB, destinationPrefix: '10.11.99.0/29', nextHop: '0.0.0.0', sourceAddress: '10.11.99.2', sourceIfIndex: USB },
    ...overrides,
  };
}

const GOOD: UsbRoute = Object.freeze({ localAddress: '10.11.99.2', adapterName: USB_NAME });

function local(extra: Record<string, LocalInterfaceAddress[]> = {}, usb: LocalInterfaceAddress[] = [
  { address: '10.11.99.2', netmask: '255.255.255.248', family: 'IPv4', internal: false },
]) {
  return () => ({
    [USB_NAME]: usb,
    'SYNTH-WIFI': [{ address: '192.168.50.20', netmask: '255.255.255.0', family: 'IPv4', internal: false }],
    'Loopback': [{ address: '127.0.0.1', netmask: '255.0.0.0', family: 'IPv4', internal: true }],
    ...extra,
  });
}

function expectError(fn: () => unknown, code: string, check: string): void {
  assert.throws(fn, (err: unknown) => {
    assert.ok(err instanceof BridgeError, 'expected BridgeError');
    assert.equal(err.code, code);
    assert.equal(err.details.check, check);
    assertPrivacySafe(err);
    return true;
  });
}

async function expectRejection(promise: Promise<unknown>, code: string, check: string): Promise<void> {
  await assert.rejects(promise, (err: unknown) => {
    assert.ok(err instanceof BridgeError, 'expected BridgeError');
    assert.equal(err.code, code);
    assert.equal(err.details.check, check);
    assertPrivacySafe(err);
    return true;
  });
}

/** Route errors must never contain addresses, adapter names or descriptions. */
function assertPrivacySafe(err: BridgeError): void {
  const text = `${err.message} ${JSON.stringify(err.details)}`;
  assert.doesNotMatch(text, /\d+\.\d+\.\d+\.\d+/, 'an address leaked');
  assert.ok(!/SYNTH|Synthetic/.test(text), 'an adapter name leaked');
}

describe('IPv4 helpers', () => {
  test('parses canonical addresses only', () => {
    assert.equal(ipv4ToInt('10.11.99.1'), 0x0a0b6301);
    for (const bad of ['10.11.99', '10.11.99.256', '010.11.99.1', '10.11.99.1 ', 'a.b.c.d', '']) assert.equal(ipv4ToInt(bad), null, bad);
  });

  test('the USB subnet is exactly 10.11.99.0/29', () => {
    for (const a of ['10.11.99.0', '10.11.99.2', '10.11.99.7']) assert.ok(inUsbSubnet(a), a);
    for (const a of ['10.11.99.8', '10.11.98.2', '10.11.99.255', '192.168.50.20']) assert.ok(!inUsbSubnet(a), a);
  });
});

describe('Layer 1: Windows report', () => {
  test('accepts the expected direct USB configuration', () => {
    assert.deepEqual(verifyOsRoute(report()), GOOD);
  });

  test('missing USB adapter or address: USB_NOT_CONNECTED', () => {
    const r = report();
    expectError(() => verifyOsRoute({ ...r, addresses: r.addresses.filter((a) => a.ifIndex !== USB) }), 'USB_NOT_CONNECTED', 'no-usb-address');
    expectError(() => verifyOsRoute(report({ adapters: r.adapters.map((a) => (a.ifIndex === USB ? { ...a, status: 'Disconnected' } : a)) })), 'USB_NOT_CONNECTED', 'usb-adapter-not-up');
    expectError(() => verifyOsRoute(report({ addresses: r.addresses.map((a) => (a.ifIndex === USB ? { ...a, state: 'Tentative' } : a)) })), 'USB_NOT_CONNECTED', 'usb-address-not-ready');
  });

  test('a phone tethering adapter (Remote NDIS, different subnet) is not mistaken for the tablet', () => {
    const r = report();
    expectError(() => verifyOsRoute({
      ...r,
      adapters: [...r.adapters.filter((a) => a.ifIndex !== USB), { name: 'SYNTH-PHONE', ifIndex: 40, description: 'Remote NDIS based Internet Sharing Device', status: 'Up' }],
      addresses: [...r.addresses.filter((a) => a.ifIndex !== USB), { ifIndex: 40, address: '192.168.42.10', prefixLength: 24, state: 'Preferred' }],
      route: null,
    }), 'USB_NOT_CONNECTED', 'no-usb-address');
  });

  test('incorrect adapter: wrong type, wrong prefix length, unusable address', () => {
    const r = report();
    expectError(() => verifyOsRoute(report({ adapters: r.adapters.map((a) => (a.ifIndex === USB ? { ...a, description: 'Synthetic Ethernet Controller' } : a)) })), 'ROUTE_REJECTED', 'unexpected-adapter-type');
    expectError(() => verifyOsRoute(report({ addresses: r.addresses.map((a) => (a.ifIndex === USB ? { ...a, prefixLength: 24 } : a)) })), 'ROUTE_REJECTED', 'unexpected-prefix-length');
    for (const address of ['10.11.99.1', '10.11.99.0', '10.11.99.7']) {
      expectError(() => verifyOsRoute(report({
        addresses: r.addresses.map((a) => (a.ifIndex === USB ? { ...a, address } : a)),
        route: { ...r.route!, sourceAddress: address },
      })), 'ROUTE_REJECTED', 'unexpected-usb-address');
    }
  });

  test('ambiguous adapters: two addresses in the USB subnet are refused', () => {
    const r = report();
    expectError(() => verifyOsRoute(report({
      adapters: [...r.adapters, { name: 'SYNTH-USB-2', ifIndex: 18, description: 'Synthetic USB Remote NDIS Network Device #2', status: 'Up' }],
      addresses: [...r.addresses, { ifIndex: 18, address: '10.11.99.3', prefixLength: 29, state: 'Preferred' }],
    })), 'ROUTE_REJECTED', 'ambiguous-usb-addresses');
    // Even on another kind of adapter (e.g. a VPN handing out the same subnet).
    expectError(() => verifyOsRoute(report({
      addresses: [...r.addresses, { ifIndex: VPN, address: '10.11.99.4', prefixLength: 29, state: 'Preferred' }],
    })), 'ROUTE_REJECTED', 'ambiguous-usb-addresses');
  });

  test('incorrect routes: via Wi-Fi, via a VPN, through a gateway, outside the subnet, wrong source', () => {
    const route = report().route!;
    expectError(() => verifyOsRoute(report({ route: { ...route, ifIndex: WIFI, sourceIfIndex: WIFI, sourceAddress: '192.168.50.20', nextHop: '192.168.50.1', destinationPrefix: '0.0.0.0/0' } })), 'ROUTE_REJECTED', 'route-not-via-usb-adapter');
    expectError(() => verifyOsRoute(report({ route: { ...route, ifIndex: VPN, sourceIfIndex: VPN } })), 'ROUTE_REJECTED', 'route-not-via-usb-adapter');
    expectError(() => verifyOsRoute(report({ route: { ...route, sourceIfIndex: WIFI } })), 'ROUTE_REJECTED', 'route-not-via-usb-adapter');
    expectError(() => verifyOsRoute(report({ route: { ...route, nextHop: '10.11.99.3' } })), 'ROUTE_REJECTED', 'route-has-gateway');
    for (const destinationPrefix of ['0.0.0.0/0', '10.11.0.0/16', '10.11.99.0/24', '10.11.99.8/29', 'garbage']) {
      expectError(() => verifyOsRoute(report({ route: { ...route, destinationPrefix } })), 'ROUTE_REJECTED', 'route-prefix-outside-usb-subnet');
    }
    expectError(() => verifyOsRoute(report({ route: { ...route, sourceAddress: '10.11.99.3' } })), 'ROUTE_REJECTED', 'route-source-mismatch');
  });

  test('host routes inside the subnet (e.g. /32 to the tablet) are accepted', () => {
    assert.deepEqual(verifyOsRoute(report({ route: { ...report().route!, destinationPrefix: '10.11.99.1/32' } })), GOOD);
  });

  test('weak-host send or forwarding on any connected interface is refused', () => {
    const r = report();
    for (const ifIndex of [USB, WIFI, 1]) {
      expectError(() => verifyOsRoute(report({ interfaces: r.interfaces.map((i) => (i.ifIndex === ifIndex ? { ...i, weakHostSend: true } : i)) })), 'ROUTE_REJECTED', 'weak-host-send-enabled');
      expectError(() => verifyOsRoute(report({ interfaces: r.interfaces.map((i) => (i.ifIndex === ifIndex ? { ...i, forwarding: true } : i)) })), 'ROUTE_REJECTED', 'forwarding-enabled');
    }
    // A disconnected interface cannot carry traffic and is ignored.
    assert.deepEqual(verifyOsRoute(report({ interfaces: r.interfaces.map((i) => (i.ifIndex === 9 ? { ...i, weakHostSend: true, forwarding: true } : i)) })), GOOD);
  });

  test('weak-host receive on the USB, Wi-Fi or loopback interface is refused; a disconnected one is ignored', () => {
    const r = report();
    for (const ifIndex of [USB, WIFI, 1]) {
      expectError(
        () => verifyOsRoute(report({ interfaces: r.interfaces.map((i) => (i.ifIndex === ifIndex ? { ...i, weakHostReceive: true } : i)) })),
        'ROUTE_REJECTED', 'weak-host-receive-enabled',
      );
    }
    assert.deepEqual(verifyOsRoute(report({ interfaces: r.interfaces.map((i) => (i.ifIndex === 9 ? { ...i, weakHostReceive: true } : i)) })), GOOD);
    // The USB interface is checked even if Windows reports it as not connected.
    expectError(
      () => verifyOsRoute(report({ interfaces: r.interfaces.map((i) => (i.ifIndex === USB ? { ...i, connected: false, weakHostReceive: true } : i)) })),
      'ROUTE_REJECTED', 'weak-host-receive-enabled',
    );
  });

  test('a second adapter of any type in the USB subnet is refused by the single ambiguity check', () => {
    const r = report();
    // Second Remote NDIS adapter (the case the removed, unreachable check targeted).
    expectError(() => verifyOsRoute(report({
      adapters: [...r.adapters, { name: 'SYNTH-NDIS-2', ifIndex: 18, description: 'Synthetic Remote NDIS #2', status: 'Up' }],
      addresses: [...r.addresses, { ifIndex: 18, address: '10.11.99.4', prefixLength: 29, state: 'Preferred' }],
    })), 'ROUTE_REJECTED', 'ambiguous-usb-addresses');
    // Even when that second adapter is down or its address is not yet usable.
    expectError(() => verifyOsRoute(report({
      adapters: [...r.adapters, { name: 'SYNTH-NDIS-2', ifIndex: 18, description: 'Synthetic Remote NDIS #2', status: 'Disconnected' }],
      addresses: [...r.addresses, { ifIndex: 18, address: '10.11.99.4', prefixLength: 29, state: 'Tentative' }],
    })), 'ROUTE_REJECTED', 'ambiguous-usb-addresses');
  });

  test('missing or inconsistent information fails closed: ROUTE_UNVERIFIED', () => {
    const r = report();
    expectError(() => verifyOsRoute(report({ route: null })), 'ROUTE_UNVERIFIED', 'route-missing');
    expectError(() => verifyOsRoute(report({ adapters: r.adapters.filter((a) => a.ifIndex !== USB) })), 'ROUTE_UNVERIFIED', 'adapter-missing-from-report');
    expectError(() => verifyOsRoute(report({ interfaces: r.interfaces.filter((i) => i.ifIndex !== USB) })), 'ROUTE_UNVERIFIED', 'interface-missing-from-report');
  });
});

describe('Layer 2: in-process re-check just before connecting', () => {
  const sameSource = async () => '10.11.99.2';

  test('accepts when nothing changed', async () => {
    assert.deepEqual(await verifyLocalRoute(GOOD, { networkInterfaces: local(), routeSource: sameSource }), GOOD);
  });

  test('USB address disappeared since Layer 1: USB_NOT_CONNECTED', async () => {
    await expectRejection(verifyLocalRoute(GOOD, { networkInterfaces: local({}, []), routeSource: sameSource }), 'USB_NOT_CONNECTED', 'usb-address-disappeared');
  });

  test('a second interface appeared in the USB subnet: ambiguous', async () => {
    const extra = { 'SYNTH-OTHER': [{ address: '10.11.99.5', netmask: '255.255.255.248', family: 'IPv4', internal: false }] };
    await expectRejection(verifyLocalRoute(GOOD, { networkInterfaces: local(extra), routeSource: sameSource }), 'ROUTE_REJECTED', 'ambiguous-usb-addresses');
  });

  test('route change between Layer 1 and Layer 2 is refused', async () => {
    // Address moved to another adapter.
    await expectRejection(verifyLocalRoute(GOOD, {
      networkInterfaces: () => ({ 'SYNTH-OTHER': [{ address: '10.11.99.2', netmask: '255.255.255.248', family: 'IPv4', internal: false }] }),
      routeSource: sameSource,
    }), 'ROUTE_REJECTED', 'route-changed');
    // Address renumbered.
    await expectRejection(verifyLocalRoute(GOOD, {
      networkInterfaces: local({}, [{ address: '10.11.99.3', netmask: '255.255.255.248', family: 'IPv4', internal: false }]),
      routeSource: async () => '10.11.99.3',
    }), 'ROUTE_REJECTED', 'route-changed');
    // The OS now routes the tablet address via Wi-Fi.
    await expectRejection(verifyLocalRoute(GOOD, { networkInterfaces: local(), routeSource: async () => '192.168.50.20' }), 'ROUTE_REJECTED', 'route-changed');
    // Netmask changed.
    await expectRejection(verifyLocalRoute(GOOD, {
      networkInterfaces: local({}, [{ address: '10.11.99.2', netmask: '255.255.255.0', family: 'IPv4', internal: false }]),
      routeSource: sameSource,
    }), 'ROUTE_REJECTED', 'unexpected-prefix-length');
  });

  test('a failing route lookup fails closed', async () => {
    await expectRejection(verifyLocalRoute(GOOD, { networkInterfaces: local(), routeSource: async () => { throw new Error('10.11.99.2 SYNTH'); } }), 'ROUTE_UNVERIFIED', 'route-lookup-failed');
  });

  test('IPv6 and internal entries are ignored; numeric family is understood', async () => {
    const extra = {
      'SYNTH-V6': [{ address: 'fe80::1', netmask: 'ffff:ffff:ffff:ffff::', family: 'IPv6', internal: false }],
      'SYNTH-INTERNAL': [{ address: '10.11.99.6', netmask: '255.255.255.248', family: 'IPv4', internal: true }],
    };
    assert.deepEqual(await verifyLocalRoute(GOOD, { networkInterfaces: local(extra), routeSource: sameSource }), GOOD);
    assert.deepEqual(await verifyLocalRoute(GOOD, {
      networkInterfaces: local({}, [{ address: '10.11.99.2', netmask: '255.255.255.248', family: 4, internal: false }]),
      routeSource: sameSource,
    }), GOOD);
  });
});

describe('full verification sequence', () => {
  test('runs Layer 1 then Layer 2, every call (no caching)', async () => {
    const calls: string[] = [];
    const deps: RouteDeps = {
      queryOs: async () => { calls.push('os'); return report(); },
      networkInterfaces: () => { calls.push('if'); return local()(); },
      routeSource: async () => { calls.push('udp'); return '10.11.99.2'; },
    };
    assert.deepEqual(await verifyUsbRoute(deps), GOOD);
    assert.deepEqual(await verifyUsbRoute(deps), GOOD);
    assert.deepEqual(calls, ['os', 'if', 'udp', 'os', 'if', 'udp']);
  });

  test('a Layer 1 failure stops before Layer 2', async () => {
    let layer2 = 0;
    await expectRejection(verifyUsbRoute({
      queryOs: async () => report({ route: null }),
      networkInterfaces: () => { layer2++; return local()(); },
      routeSource: async () => { layer2++; return '10.11.99.2'; },
    }), 'ROUTE_UNVERIFIED', 'route-missing');
    assert.equal(layer2, 0);
  });
});

describe('UDP route lookup (loopback)', () => {
  test('reports the source address and transmits nothing', async () => {
    const listener = dgram.createSocket('udp4');
    let received = 0;
    listener.on('message', () => received++);
    await new Promise<void>((resolve) => listener.bind(0, '127.0.0.1', () => resolve()));
    const port = listener.address().port;
    try {
      assert.equal(await udpRouteSource('127.0.0.1', port), '127.0.0.1');
      assert.equal(await udpRouteSource('127.0.0.1', port), '127.0.0.1');
      await new Promise((resolve) => setTimeout(resolve, 150));
      assert.equal(received, 0, 'a datagram was transmitted');
      // Positive control: an explicit send is received, so the listener works.
      const sender = dgram.createSocket('udp4');
      await new Promise<void>((resolve) => sender.send(Buffer.from('x'), port, '127.0.0.1', () => resolve()));
      sender.close();
      await new Promise((resolve) => setTimeout(resolve, 150));
      assert.equal(received, 1);
    } finally {
      listener.close();
    }
  });

  test('closes its socket on success and on failure', async () => {
    await udpRouteSource('127.0.0.1', 9);
    await assert.rejects(udpRouteSource('127.0.0.1', 0)); // connect() throws synchronously
    await assert.rejects(udpRouteSource('127.0.0.1', 70000));
    // Host names are refused outright (no DNS lookup), before any socket exists.
    await assert.rejects(udpRouteSource('localhost', 9), /IPv4/);
    // close() releases the handle asynchronously: every UDP handle must be gone within 1 s.
    const udpHandles = () => process.getActiveResourcesInfo().filter((r) => r === 'UDPWrap').length;
    const deadline = performance.now() + 1000;
    while (udpHandles() > 0 && performance.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(udpHandles(), 0, 'a UDP socket was left open');
  });
});
