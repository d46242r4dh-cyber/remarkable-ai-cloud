// USB route verification (TRANSPORT-REVIEW §2, Layers 1 and 2).
//
// Fails closed: a request may be sent only if ALL of the following hold.
// Layer 1 (Windows query, verifyOsRoute):
//   - exactly one IPv4 address on this PC lies in the tablet's /29 USB subnet,
//     it is "Preferred", has prefix length 29, and is a host address (not the
//     tablet, network or broadcast address)
//   - it belongs to an adapter that is Up and whose description looks like the
//     tablet's USB network device (Remote NDIS). HEURISTIC, not authentication.
//   - Windows' route to the tablet uses that adapter, is on-link (next hop
//     0.0.0.0, no gateway), its destination prefix lies inside the /29, and its
//     source address is that same address
//   - strong host model: WeakHostSend, WeakHostReceive and Forwarding are disabled on every
//     connected interface, so a socket bound to the USB address can only send
//     through the USB adapter
// Layer 2 (in-process, immediately before connecting, verifyLocalRoute):
//   - Node's interface list shows exactly one non-internal IPv4 address in the
//     /29, on the same adapter name, with the same address and /29 netmask
//   - a UDP route lookup (connect() only; never send(), so no packet leaves
//     the PC, verified in TRANSPORT-REVIEW §1.2) selects that same source address
// Nothing is cached: every request re-runs both layers (Stage 1B rule).
//
// PRIVACY: errors carry fixed check names only, never addresses or adapter names.

import dgram from 'node:dgram';
import os from 'node:os';
import { BridgeError, abortError } from '../errors.ts';
import { USB_LINK } from '../safety/networkGuard.ts';
import type { VerifiedRoute } from '../safety/networkGuard.ts';
import { queryWindowsRoute } from './windowsRouteQuery.ts';
import type { OsRouteReport } from './windowsRouteQuery.ts';

export interface UsbRoute extends VerifiedRoute {
  readonly localAddress: string;
  readonly adapterName: string;
}

export interface LocalInterfaceAddress {
  readonly address: string;
  readonly netmask: string;
  readonly family: string | number;
  readonly internal: boolean;
}

export interface RouteDeps {
  readonly queryOs: (signal?: AbortSignal) => Promise<OsRouteReport>;
  readonly networkInterfaces: () => Record<string, readonly LocalInterfaceAddress[] | undefined>;
  /** Source address the OS would use to reach host:port. Must not transmit anything. */
  readonly routeSource: (host: string, port: number, signal?: AbortSignal) => Promise<string>;
}

const UDP_LOOKUP_TIMEOUT_MS = 1000;

function notConnected(check: string): BridgeError {
  return new BridgeError('USB_NOT_CONNECTED', 'No reMarkable USB network connection was found; nothing was sent', { check });
}
function rejected(check: string): BridgeError {
  return new BridgeError('ROUTE_REJECTED', 'The route to the tablet does not go directly through its USB connection; nothing was sent', { check });
}
function unverified(check: string): BridgeError {
  return new BridgeError('ROUTE_UNVERIFIED', 'The USB route could not be verified, so nothing was sent', { check });
}

// ---- IPv4 helpers ---------------------------------------------------------

/** Dotted-quad to unsigned 32-bit integer; null if not a canonical IPv4 address. */
export function ipv4ToInt(text: string): number | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(text);
  if (!m) return null;
  let n = 0;
  for (let i = 1; i <= 4; i++) {
    const part = m[i]!;
    if (part.length > 1 && part.startsWith('0')) return null;
    const v = Number(part);
    if (v > 255) return null;
    n = n * 256 + v;
  }
  return n;
}

const SUBNET_MASK = (0xffffffff << (32 - USB_LINK.prefixLength)) >>> 0;
const SUBNET_BASE = ipv4ToInt(USB_LINK.networkAddress)!;
const TABLET = ipv4ToInt(USB_LINK.tabletAddress)!;
const BROADCAST = (SUBNET_BASE | (~SUBNET_MASK >>> 0)) >>> 0;

export function inUsbSubnet(address: string): boolean {
  const n = ipv4ToInt(address);
  return n !== null && ((n & SUBNET_MASK) >>> 0) === SUBNET_BASE;
}

/** A usable PC-side host address in the subnet (not network, broadcast or the tablet). */
function isUsableHostAddress(address: string): boolean {
  const n = ipv4ToInt(address);
  return n !== null && inUsbSubnet(address) && n !== SUBNET_BASE && n !== BROADCAST && n !== TABLET;
}

/** "a.b.c.d/n" with n >= 29 whose network lies inside the USB subnet. */
function prefixInsideUsbSubnet(prefix: string): boolean {
  const m = /^([\d.]+)\/(\d{1,2})$/.exec(prefix);
  if (!m) return false;
  const len = Number(m[2]);
  return len >= USB_LINK.prefixLength && len <= 32 && inUsbSubnet(m[1]!);
}

// ---- Layer 1 ----------------------------------------------------------------

/** Validates the Windows report. Returns the verified USB address and adapter name, or throws. */
export function verifyOsRoute(report: OsRouteReport): UsbRoute {
  const inSubnet = report.addresses.filter((a) => inUsbSubnet(a.address));
  if (inSubnet.length === 0) throw notConnected('no-usb-address');
  if (inSubnet.length > 1) throw rejected('ambiguous-usb-addresses');
  const addr = inSubnet[0]!;

  const adapters = report.adapters.filter((a) => a.ifIndex === addr.ifIndex);
  if (adapters.length !== 1) throw unverified('adapter-missing-from-report');
  const adapter = adapters[0]!;
  if (!USB_LINK.adapterDescriptionPattern.test(adapter.description)) throw rejected('unexpected-adapter-type');
  if (adapter.status !== 'Up') throw notConnected('usb-adapter-not-up');
  if (addr.state !== 'Preferred') throw notConnected('usb-address-not-ready');
  if (addr.prefixLength !== USB_LINK.prefixLength) throw rejected('unexpected-prefix-length');
  if (!isUsableHostAddress(addr.address)) throw rejected('unexpected-usb-address');

  // Ambiguity (a second adapter of any type with an address in the USB subnet)
  // is already refused above: every such address is counted in `inSubnet`.

  // Strong host model (send AND receive) and no forwarding on every connected
  // interface and on the USB one. A disconnected interface carries no traffic
  // and is ignored.
  const usbIf = report.interfaces.filter((i) => i.ifIndex === adapter.ifIndex);
  if (usbIf.length !== 1) throw unverified('interface-missing-from-report');
  for (const i of report.interfaces) {
    if (!i.connected && i.ifIndex !== adapter.ifIndex) continue;
    if (i.weakHostSend) throw rejected('weak-host-send-enabled');
    if (i.weakHostReceive) throw rejected('weak-host-receive-enabled');
    if (i.forwarding) throw rejected('forwarding-enabled');
  }

  const route = report.route;
  if (route === null) throw unverified('route-missing');
  if (route.ifIndex !== adapter.ifIndex || route.sourceIfIndex !== adapter.ifIndex) throw rejected('route-not-via-usb-adapter');
  if (route.nextHop !== '0.0.0.0') throw rejected('route-has-gateway');
  if (!prefixInsideUsbSubnet(route.destinationPrefix)) throw rejected('route-prefix-outside-usb-subnet');
  if (route.sourceAddress !== addr.address) throw rejected('route-source-mismatch');

  return Object.freeze({ localAddress: addr.address, adapterName: adapter.name });
}

// ---- Layer 2 ----------------------------------------------------------------

/** Re-checks, in-process and immediately before connecting, that nothing changed since Layer 1. */
export async function verifyLocalRoute(expected: UsbRoute, deps: Pick<RouteDeps, 'networkInterfaces' | 'routeSource'>, signal?: AbortSignal): Promise<UsbRoute> {
  const candidates: { name: string; address: LocalInterfaceAddress }[] = [];
  for (const [name, addrs] of Object.entries(deps.networkInterfaces())) {
    for (const address of addrs ?? []) {
      const v4 = address.family === 'IPv4' || address.family === 4;
      if (v4 && !address.internal && inUsbSubnet(address.address)) candidates.push({ name, address });
    }
  }
  if (candidates.length === 0) throw notConnected('usb-address-disappeared');
  if (candidates.length > 1) throw rejected('ambiguous-usb-addresses');
  const c = candidates[0]!;
  if (c.name !== expected.adapterName || c.address.address !== expected.localAddress) throw rejected('route-changed');
  if (c.address.netmask !== USB_LINK.netmask) throw rejected('unexpected-prefix-length');

  let source: string;
  try {
    source = await deps.routeSource(USB_LINK.tabletAddress, 80, signal);
  } catch {
    if (signal?.aborted === true) throw abortError(signal);
    throw unverified('route-lookup-failed');
  }
  if (source !== expected.localAddress) throw rejected('route-changed');
  return expected;
}

/**
 * Asks the OS which source address it would use for host:port by connecting
 * a UDP socket. connect() on a datagram socket only selects the route; it
 * never transmits. The socket is closed on every path.
 */
export function udpRouteSource(host: string, port: number, timeoutMs = UDP_LOOKUP_TIMEOUT_MS, signal?: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    // IPv4 literals only: a host name would cause a DNS lookup (network traffic).
    if (ipv4ToInt(host) === null) {
      reject(new Error('route lookup needs an IPv4 address'));
      return;
    }
    if (signal?.aborted === true) {
      reject(abortError(signal));
      return;
    }
    const socket = dgram.createSocket('udp4');
    let done = false;
    const finish = (err: Error | null, value?: string) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      try { socket.close(); } catch { /* already closed */ }
      if (err) reject(err);
      else resolve(value!);
    };
    const timer = setTimeout(() => finish(new Error('route lookup timed out')), timeoutMs);
    const onAbort = () => finish(abortError(signal!));
    signal?.addEventListener('abort', onAbort, { once: true });
    socket.on('error', (err) => finish(err));
    try {
      socket.connect(port, host, () => {
        try {
          finish(null, socket.address().address);
        } catch (err) {
          finish(err as Error);
        }
      });
    } catch (err) {
      finish(err as Error); // e.g. invalid port: still close the socket and clear the timer
    }
  });
}

const PRODUCTION_DEPS: RouteDeps = Object.freeze({
  queryOs: (signal?: AbortSignal) => queryWindowsRoute(signal === undefined ? {} : { signal }),
  networkInterfaces: () => os.networkInterfaces() as Record<string, readonly LocalInterfaceAddress[] | undefined>,
  routeSource: (host: string, port: number, signal?: AbortSignal) => udpRouteSource(host, port, UDP_LOOKUP_TIMEOUT_MS, signal),
});

/** Full verification, run before every request (no caching). */
export async function verifyUsbRoute(deps: RouteDeps = PRODUCTION_DEPS, signal?: AbortSignal): Promise<UsbRoute> {
  if (signal?.aborted === true) throw abortError(signal);
  const route = verifyOsRoute(await deps.queryOs(signal));
  if (signal?.aborted === true) throw abortError(signal);
  return verifyLocalRoute(route, deps, signal);
}
