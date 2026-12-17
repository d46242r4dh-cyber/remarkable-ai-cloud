// Guarded, read-only client for the reMarkable USB web interface.
//
// Built only on Node.js built-ins (node:http, node:net). No fetch and no global
// agent, so Node's internal fetch dispatcher is not involved (L13 resolved).
// Safeguards, in order (TRANSPORT-REVIEW §2):
//   1. environment proxy routing is refused
//   2. the request is validated by NetworkGuard (host, port, protocol, method, path)
//   3. the USB route is verified (Windows query + in-process re-check), every
//      request, no caching. Production only; nothing is sent if it fails.
//   4. the TCP connection is bound to the verified USB source address and made
//      through a private, single-use http.Agent (keepAlive off; ignores proxy
//      settings; destroyed afterwards)
//   5. the connected socket's local and remote addresses are checked BEFORE it
//      is handed to the HTTP layer: until then the HTTP layer has no socket and
//      cannot write request bytes. A mismatch destroys the socket.
//   6. redirects are never followed (node:http never follows; any 3xx is rejected)
//   7. one whole-request timer covers connect, headers and body
//   8. the body is read with a hard byte limit; the content type is checked first
//   9. every exit path clears the timer and destroys the request, response,
//      socket (including a still-connecting one) and agent, so nothing keeps
//      the process alive (D-2). No forced process exit is used.
//  10. network error codes are reduced to a safe token before being reported
// The client surface is listRoot() only (experiment clients add a metadata-only
// probe that refuses the PDF download template, C-29 resolved in 1C-6); it
// cannot upload or delete. Every authorized request is settled with the guard
// (sequence-bound experiments stop at the first refusal or failure). Stage 1C-5 adds a PRIVATE streaming
// download path (downloadAccessFor), reachable only with a single-use download
// grant issued by a redeemed export authorization, only for policies that permit
// the download template, and in this stage only for loopback test policies.
// It uses the same safeguards 1-6 and 9-10, plus phase timers (first byte,
// idle, total transfer), the command signal, exact Content-Length framing,
// no decoding, and a sink with backpressure instead of an in-memory body.

import http from 'node:http';
import type { ClientRequest, IncomingMessage } from 'node:http';
import net from 'node:net';
import type { Socket } from 'node:net';
import { ENDPOINTS } from './endpoints.ts';
import { endpointRequest, isDownloadTemplate, resolveEndpointRequest } from './endpoints.ts';
import type { EndpointRequest } from './endpoints.ts';
import {
  PRODUCTION_POLICY,
  assertNoProxyConfiguration,
  authorizeEndpointRequest,
  experimentExecutionPermitted,
  isExperimentPolicy,
  isApprovedPolicy,
  loopbackTestHooks,
  settleEndpointRequest,
  usesProductionTransport,
} from '../safety/networkGuard.ts';
import type { NetworkPolicy, VerifiedRoute } from '../safety/networkGuard.ts';
import { BridgeError, abortError } from '../errors.ts';
import { parseListingBody, validateListing } from './listing.ts';
import { consumeCommandRequest, commandSignal } from './commandContext.ts';
import type { CommandContext } from './commandContext.ts';
import { checkDownloadGrant, consumeDownloadGrant } from './downloadGrant.ts';
import type { DownloadGrant } from './downloadGrant.ts';
import type { DocumentId } from './identifiers.ts';
import { PDF_MIN_BYTES } from '../export/pdfFormat.ts';
import type { ValidatedListing } from './listing.ts';
import { verifyUsbRoute } from './usbRoute.ts';

export const DEFAULT_TIMEOUT_MS = 5000;
export const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;
const MIN_TIMEOUT_MS = 100;
const MAX_TIMEOUT_MS = 60_000;
const MAX_MAX_BYTES = 50 * 1024 * 1024;

const LINK_LOST_CODES = new Set(['EADDRNOTAVAIL', 'ENETUNREACH', 'EHOSTUNREACH', 'ENETDOWN', 'EHOSTDOWN']);
const UNAVAILABLE_CODES = new Set(['ETIMEDOUT', 'ECONNRESET', 'EPIPE', 'ECONNABORTED', 'ENOTFOUND']);

export interface ClientOptions {
  timeoutMs?: number;
  maxBytes?: number;
}

/**
 * Result of the content-type check:
 *   json                  application/json, text/json or application/<x>+json
 *   tolerated-missing     no Content-Type header (body must still be valid JSON)
 *   tolerated-text-plain  text/plain (body must still be valid JSON)
 * Anything else (text/html, application/octet-stream, malformed headers ...) is
 * rejected before the body is read. The tablet was observed to send
 * application/json (TESTING.md §8); the two tolerated cases exist only so a
 * firmware that omits or simplifies the header is not wrongly reported as broken.
 */
export type ContentTypeCheck = 'json' | 'tolerated-missing' | 'tolerated-text-plain';

export interface ListingResult extends ValidatedListing {
  readonly status: number;
  readonly bytes: number;
  readonly durationMs: number;
  /** Time spent verifying the USB route before connecting. */
  readonly routeCheckMs: number;
  readonly contentType: string | null;
  readonly contentTypeCheck: ContentTypeCheck;
  readonly target: string;
}

export interface UsbWebClient {
  readonly target: string;
  listRoot(): Promise<ListingResult>;
  /** Present only on clients for experiment policies; never on the production client. */
  requestEndpoint?(request: EndpointRequest): Promise<EndpointProbeResult>;
}

/** Metadata of one experiment endpoint request; the body itself is not returned. */
export interface EndpointProbeResult {
  readonly status: number;
  readonly bytes: number;
  readonly durationMs: number;
  readonly routeCheckMs: number;
  readonly contentType: string | null;
}

interface RawResponse {
  status: number;
  body: Uint8Array;
  contentType: string | null;
  contentTypeCheck: ContentTypeCheck;
  durationMs: number;
  routeCheckMs: number;
}

/** How a client verifies its route and opens its socket (fixed per policy, never caller-supplied). */
interface Transport {
  verifyRoute(signal?: AbortSignal): Promise<VerifiedRoute>;
  bindAddress(route: VerifiedRoute): string;
  connect(options: net.NetConnectOpts): Socket;
}

const PRODUCTION_TRANSPORT: Transport = Object.freeze({
  verifyRoute: (signal?: AbortSignal) => verifyUsbRoute(undefined, signal),
  bindAddress: (route: VerifiedRoute) => route.localAddress,
  connect: (options: net.NetConnectOpts) => net.createConnection(options),
});

function transportFor(policy: NetworkPolicy): Transport {
  if (usesProductionTransport(policy)) return PRODUCTION_TRANSPORT; // production and physical experiments
  const hooks = loopbackTestHooks(policy); // throws for anything but an approved loopback policy
  return Object.freeze({
    verifyRoute: hooks.verifyRoute ?? (async (signal?: AbortSignal) => {
      if (signal?.aborted === true) throw abortError(signal);
      return { localAddress: '127.0.0.1' };
    }),
    bindAddress: (route: VerifiedRoute) => hooks.bindAddressOverride ?? route.localAddress,
    connect: hooks.connect !== undefined
      ? (options: net.NetConnectOpts) => hooks.connect!(options as { host: string; port: number; localAddress: string }) as Socket
      : (options: net.NetConnectOpts) => net.createConnection(options),
  });
}

/** Production client, bound to PRODUCTION_POLICY (GET /documents/ on the tablet, over verified USB only). */
export function createUsbWebClient(options: ClientOptions = {}): UsbWebClient {
  return createClientForPolicy(PRODUCTION_POLICY, options);
}

function checkRange(name: string, value: number, min: number, max: number): number {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(`${name} must be an integer between ${min} and ${max}`);
  }
  return value;
}

const SAFE_NETWORK_CODE = /^[A-Z][A-Z0-9_]{1,39}$/;

/** Returns the network error code only if it looks like a system error code token; never free text. */
export function safeNetworkCode(err: unknown): string | undefined {
  const e = err as { code?: unknown; cause?: { code?: unknown } } | null;
  const code = e?.cause?.code ?? e?.code;
  return typeof code === 'string' && SAFE_NETWORK_CODE.test(code) ? code : undefined;
}

/** Maps a thrown value to a BridgeError built from fixed templates only (exported for tests). */
export function classifyNetworkError(err: unknown, timeoutMs: number): BridgeError {
  if (err instanceof BridgeError) return err;
  const name = (err as { name?: unknown } | null)?.name;
  if (name === 'TimeoutError' || name === 'AbortError') {
    return new BridgeError('TIMEOUT', `No complete response within ${timeoutMs} ms`, { timeoutMs });
  }
  const code = safeNetworkCode(err);
  if (code === 'ECONNREFUSED') {
    return new BridgeError('CONNECTION_REFUSED', 'The tablet refused the connection', { networkCode: code });
  }
  if (code !== undefined && LINK_LOST_CODES.has(code)) {
    return new BridgeError('USB_CONNECTION_LOST', 'The USB connection to the tablet was lost', { networkCode: code });
  }
  if (code !== undefined && UNAVAILABLE_CODES.has(code)) {
    return new BridgeError('UNAVAILABLE', 'The connection to the tablet was interrupted', { networkCode: code });
  }
  return new BridgeError('UNAVAILABLE', 'Request to the tablet failed', { networkCode: code ?? 'unknown' });
}

const MEDIA_TYPE = /^[a-z0-9!#$&^_.+-]{1,64}\/[a-z0-9!#$&^_.+-]{1,64}$/;
const JSON_MEDIA_TYPE = /^(application\/json|text\/json|application\/[a-z0-9!#$&^_.-]+\+json)$/;

/** Normalized media type: null when absent or empty, 'invalid' when not a well-formed type/subtype token. */
export function mediaType(header: string | null): string | null {
  if (header === null) return null;
  const type = header.split(';')[0]?.trim().toLowerCase() ?? '';
  if (type === '') return null;
  return MEDIA_TYPE.test(type) ? type : 'invalid';
}

export function checkContentType(type: string | null): ContentTypeCheck {
  if (type === null) return 'tolerated-missing';
  if (JSON_MEDIA_TYPE.test(type)) return 'json';
  if (type === 'text/plain') return 'tolerated-text-plain';
  throw new BridgeError('UNEXPECTED_CONTENT_TYPE', 'Listing response does not have a JSON content type', {
    contentType: type,
  });
}

function headerText(value: string | string[] | undefined): string | null {
  if (value === undefined) return null;
  return Array.isArray(value) ? value.join(', ') : value;
}

function socketMismatch(check: string): BridgeError {
  return new BridgeError('ROUTE_REJECTED', 'The connection did not use the verified USB route; nothing was sent', { check });
}

interface ExchangeHooks {
  /** True once the exchange has settled (no further work). */
  settled(): boolean;
  /** The connected socket, recorded for cleanup. */
  onSocket(socket: Socket): void;
  fail(err: unknown): void;
  reject(err: BridgeError): void;
}

/**
 * Makes the private agent open exactly one connection: bound to the verified
 * source address, and handed to the HTTP layer only after its local and remote
 * addresses have been checked (callback form: returning undefined defers).
 * Shared by listings and downloads, so both use the identical socket checks.
 */
function installVerifiedConnection(
  agent: http.Agent,
  policy: NetworkPolicy,
  transport: Transport,
  route: VerifiedRoute,
  hooks: ExchangeHooks,
): void {
  const bindAddress = transport.bindAddress(route);
  agent.createConnection = ((_opts: unknown, oncreate: (err: Error | null, socket?: Socket) => void) => {
    let socket: Socket;
    try {
      socket = transport.connect({ host: policy.hostname, port: policy.port, localAddress: bindAddress });
    } catch (err) {
      hooks.fail(err);
      return undefined;
    }
    hooks.onSocket(socket);
    socket.on('error', (err) => hooks.fail(err));
    socket.once('connect', () => {
      if (hooks.settled()) return;
      if (socket.localAddress !== route.localAddress) return hooks.reject(socketMismatch('socket-local-address-mismatch'));
      if (socket.remoteAddress !== policy.hostname || socket.remotePort !== policy.port) {
        return hooks.reject(socketMismatch('socket-remote-address-mismatch'));
      }
      oncreate(null, socket);
    });
    return undefined;
  }) as unknown as typeof agent.createConnection;
}

/**
 * Sends one GET over a fresh, bound, verified connection. Resolves or rejects
 * exactly once, and only after every resource it created has been released.
 * The optional command signal (1C-5) stops it like the timer does.
 */
function requestOnce(
  policy: NetworkPolicy,
  transport: Transport,
  route: VerifiedRoute,
  path: string,
  method: string,
  timeoutMs: number,
  maxBytes: number,
  signal: AbortSignal | null = null,
): Promise<Omit<RawResponse, 'routeCheckMs'>> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted === true) {
      reject(abortError(signal)); // nothing created, nothing sent
      return;
    }
    const started = performance.now();
    const agent = new http.Agent({ keepAlive: false, maxSockets: 1 });
    let rawSocket: Socket | null = null;
    let req: ClientRequest | null = null;
    let res: IncomingMessage | null = null;
    let settled = false;

    const finish = (err: BridgeError | null, value?: Omit<RawResponse, 'routeCheckMs'>) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      // req.destroy() and rawSocket.destroy() are what release the connection
      // (tested). res.destroy() and agent.destroy() are deliberate defence in
      // depth: today they find nothing left to release (a single-use agent
      // without keep-alive; the response ends with its socket), but they keep
      // cleanup complete if Node's internals or this code change.
      res?.destroy();
      req?.destroy();
      rawSocket?.destroy();
      agent.destroy();
      if (err) reject(err);
      else resolve(value!);
    };
    const fail = (err: unknown) => finish(classifyNetworkError(err, timeoutMs));

    const timer = setTimeout(
      () => finish(new BridgeError('TIMEOUT', `No complete response within ${timeoutMs} ms`, { timeoutMs })),
      timeoutMs,
    );
    const onAbort = () => finish(abortError(signal!));
    signal?.addEventListener('abort', onAbort, { once: true });

    installVerifiedConnection(agent, policy, transport, route, {
      settled: () => settled,
      onSocket: (socket) => { rawSocket = socket; },
      fail,
      reject: (err) => finish(err),
    });

    try {
      req = http.request({
        host: policy.hostname,
        port: policy.port,
        method,
        path,
        agent,
        headers: { accept: 'application/json', connection: 'close' },
      });
    } catch (err) {
      fail(err);
      return;
    }
    req.on('error', (err) => fail(err));
    req.on('response', (response) => {
      res = response;
      response.on('error', (err) => fail(err));
      response.on('aborted', () => fail(Object.assign(new Error('aborted'), { code: 'ECONNRESET' })));
      if (settled) return;
      const status = response.statusCode ?? 0;
      try {
        if (status >= 300 && status < 400) {
          throw new BridgeError('REDIRECT_REJECTED', `Redirect (HTTP ${status}) rejected; redirects are never followed`, { status });
        }
        if (status < 200 || status >= 300) {
          throw new BridgeError('HTTP_ERROR', `Tablet returned HTTP ${status}`, { status });
        }
        const contentType = mediaType(headerText(response.headers['content-type']));
        const contentTypeCheck = checkContentType(contentType);
        const declared = headerText(response.headers['content-length']);
        if (declared !== null && Number(declared) > maxBytes) {
          throw new BridgeError('TOO_LARGE', `Response exceeded the ${maxBytes}-byte limit`, { maxBytes });
        }
        const chunks: Buffer[] = [];
        let total = 0;
        response.on('data', (chunk: Buffer) => {
          if (settled) return;
          total += chunk.byteLength;
          if (total > maxBytes) {
            finish(new BridgeError('TOO_LARGE', `Response exceeded the ${maxBytes}-byte limit`, { maxBytes }));
            return;
          }
          chunks.push(chunk);
        });
        response.on('end', () => {
          // Defence in depth: Node normally reports a truncated body through
          // 'aborted'/'error' instead of 'end', so this is not expected to fire.
          if (!response.complete) return fail(Object.assign(new Error('incomplete'), { code: 'ECONNRESET' }));
          finish(null, {
            status,
            body: new Uint8Array(Buffer.concat(chunks, total)),
            contentType,
            contentTypeCheck,
            durationMs: Math.round(performance.now() - started),
          });
        });
      } catch (err) {
        fail(err);
      }
    });
    // The 'error' listeners on req, res and the socket stay attached for the
    // whole lifetime of the request, so errors emitted after settling (e.g. by
    // destroy()) are absorbed by fail(), which is a no-op once settled.
    req.end();
  });
}

// ---- streaming PDF download (Stage 1C-5) ------------------------------------

/** Download limits (plan §7.1, approved). Callers may lower them, never raise them. */
export const DOWNLOAD_DEFAULT_MAX_BYTES = 64 * 1024 * 1024;
export const DOWNLOAD_MAX_MAX_BYTES = 256 * 1024 * 1024;
export const DOWNLOAD_FIRST_BYTE_TIMEOUT_MS = 30_000;
export const DOWNLOAD_IDLE_TIMEOUT_MS = 15_000;
export const DOWNLOAD_TRANSFER_TIMEOUT_MS = 120_000;

/**
 * Receives the PDF bytes, one chunk at a time. The transport waits for each
 * write to settle before reading more (backpressure: at most one chunk is in
 * flight, so memory stays bounded whatever the file size). A rejected write
 * stops the download. Provided by the storage boundary.
 */
export interface DownloadSink {
  write(chunk: Uint8Array): Promise<void>;
}

export interface DownloadLimits {
  /** Size cap in bytes (1..DOWNLOAD_MAX_MAX_BYTES). Default DOWNLOAD_DEFAULT_MAX_BYTES. */
  readonly maxBytes?: number;
  /** May only lower the approved values (minimum 100 ms). */
  readonly firstByteTimeoutMs?: number;
  readonly idleTimeoutMs?: number;
  readonly transferTimeoutMs?: number;
}

export interface DownloadResult {
  readonly status: number;
  /** Bytes received and accepted by the sink; equals declaredLength. */
  readonly bytes: number;
  readonly declaredLength: number;
  readonly contentType: string;
  /** From the request being initiated to the last byte accepted by the sink. */
  readonly durationMs: number;
  /** From the request being initiated to the response headers. */
  readonly firstByteMs: number;
  readonly routeCheckMs: number;
}

interface StreamLimits {
  readonly maxBytes: number;
  readonly firstByteTimeoutMs: number;
  readonly idleTimeoutMs: number;
  readonly transferTimeoutMs: number;
}

const DECIMAL_LENGTH = /^[0-9]{1,15}$/;

function phaseTimeout(phase: string, timeoutMs: number): BridgeError {
  return new BridgeError('TIMEOUT', `Download stopped: ${phase} timeout (${timeoutMs} ms)`, { timeoutMs, phase });
}

function incomplete(reason: string, extra: Record<string, string | number> = {}): BridgeError {
  return new BridgeError('DOWNLOAD_INCOMPLETE', `Download incomplete: ${reason}; nothing is kept`, { reason, ...extra });
}

function lengthInvalid(reason: string): BridgeError {
  return new BridgeError('CONTENT_LENGTH_INVALID', `Download refused: ${reason}`, { reason });
}

/** What a download delivers: the PDF export, or the native notebook archive (E3e). */
export type DownloadFormat = 'pdf' | 'rmdoc';

/**
 * Media types accepted for the native notebook archive. Not verified on this tablet: the
 * archive is a ZIP file, and its structure is validated in full after the download, so this
 * closed list is a first filter only (an HTML or JSON error page is refused here).
 */
export const RMDOC_MEDIA_TYPES: readonly string[] = Object.freeze(['application/zip', 'application/x-zip-compressed', 'application/x-zip', 'application/octet-stream']);

/** Smallest possible archive: one ZIP end-of-directory record. */
export const RMDOC_MIN_BYTES = 22;

const MEDIA_TOKEN = /^[a-z0-9][a-z0-9.+-]{0,40}\/[a-z0-9][a-z0-9.+-]{0,40}$/;

/**
 * Checks the response head of a download. Everything is decided before a
 * single body byte is read. Exported for tests.
 */
export function checkDownloadHead(
  status: number,
  headers: IncomingMessage['headers'],
  maxBytes: number,
  format: DownloadFormat = 'pdf',
): { readonly contentType: string; readonly declaredLength: number } {
  if (status >= 300 && status < 400) {
    throw new BridgeError('REDIRECT_REJECTED', `Redirect (HTTP ${status}) rejected; redirects are never followed`, { status });
  }
  if (status !== 200) throw new BridgeError('HTTP_ERROR', `Tablet returned HTTP ${status}`, { status });
  // No automatic decompression exists on this path; an encoded body is refused
  // rather than stored or decoded ("identity" means not encoded).
  const encoding = headerText(rawHeader(headers, 'content-encoding'));
  if (encoding !== null && encoding.trim().toLowerCase() !== 'identity') {
    throw new BridgeError('UNEXPECTED_CONTENT_TYPE', 'Encoded response (Content-Encoding) refused; nothing is decoded', {
      check: 'content-encoding',
    });
  }
  const contentType = mediaType(headerText(rawHeader(headers, 'content-type')));
  if (format === 'rmdoc') {
    if (contentType === null || !RMDOC_MEDIA_TYPES.includes(contentType)) {
      // The refused media type is a server header, not notebook content: reported so a
      // separately approved later attempt can be corrected without guessing.
      throw new BridgeError('UNEXPECTED_CONTENT_TYPE', 'Response is not a notebook archive (Content-Type); nothing is kept', {
        check: 'content-type',
        observed: contentType !== null && MEDIA_TOKEN.test(contentType) ? contentType : 'unrecognized',
      });
    }
  } else if (contentType !== 'application/pdf') {
    throw new BridgeError('UNEXPECTED_CONTENT_TYPE', 'Response is not a PDF (Content-Type); nothing is kept', {
      check: 'content-type',
    });
  }
  // Exact framing is required: a declared length, and no chunked transfer.
  if (rawHeader(headers, 'transfer-encoding') !== undefined) throw lengthInvalid('transfer-encoding present');
  const declaredText = rawHeader(headers, 'content-length');
  if (declaredText === undefined) throw lengthInvalid('content-length missing');
  if (typeof declaredText !== 'string' || !DECIMAL_LENGTH.test(declaredText)) throw lengthInvalid('content-length malformed');
  const declaredLength = Number(declaredText);
  if (declaredLength > maxBytes) {
    throw new BridgeError('TOO_LARGE', `Response exceeded the ${maxBytes}-byte limit`, { maxBytes });
  }
  if (format === 'rmdoc') {
    if (declaredLength < RMDOC_MIN_BYTES) {
      throw new BridgeError('UNEXPECTED_STRUCTURE', `Declared length is below the ${RMDOC_MIN_BYTES}-byte archive minimum`, { check: 'minimum-size' });
    }
  } else if (declaredLength < PDF_MIN_BYTES) {
    throw new BridgeError('PDF_INVALID', `Declared length is below the ${PDF_MIN_BYTES}-byte PDF minimum`, { check: 'minimum-size' });
  }
  return { contentType, declaredLength };
}

function rawHeader(headers: IncomingMessage['headers'], name: string): string | string[] | undefined {
  return headers[name];
}

/**
 * Streams one GET response into a sink over a fresh, bound, verified
 * connection. Timers (plan §7.4, all cleared on every exit):
 *   first-byte  starts when the request is initiated (connect included) and
 *               stops when the response head arrives
 *   idle        starts when the head arrives; restarts each time reading
 *               resumes after a chunk was accepted by the sink; paused while a
 *               sink write is pending (disk time is not network idleness)
 *   transfer    starts when the request is initiated and stops when the last
 *               byte has been accepted by the sink
 *   signal      the command signal (cancellation and the overall deadline)
 * Resolves only after every resource it created has been released.
 */
function streamOnce(
  policy: NetworkPolicy,
  transport: Transport,
  route: VerifiedRoute,
  path: string,
  limits: StreamLimits,
  sink: DownloadSink,
  signal: AbortSignal,
  format: DownloadFormat,
): Promise<Omit<DownloadResult, 'routeCheckMs'>> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(abortError(signal));
      return;
    }
    const started = performance.now();
    const agent = new http.Agent({ keepAlive: false, maxSockets: 1 });
    let rawSocket: Socket | null = null;
    let req: ClientRequest | null = null;
    let res: IncomingMessage | null = null;
    let settled = false;
    let idleTimer: NodeJS.Timeout | undefined;

    const finish = (err: BridgeError | null, value?: Omit<DownloadResult, 'routeCheckMs'>) => {
      if (settled) return;
      settled = true;
      clearTimeout(firstByteTimer);
      clearTimeout(transferTimer);
      clearTimeout(idleTimer);
      signal.removeEventListener('abort', onAbort);
      res?.destroy();
      req?.destroy();
      rawSocket?.destroy();
      agent.destroy();
      if (err) reject(err);
      else resolve(value!);
    };
    // Before the head: the usual network classification. After it, any
    // connection failure means the body is incomplete.
    const fail = (err: unknown) => {
      if (err instanceof BridgeError) return finish(err);
      if (res !== null) {
        const code = safeNetworkCode(err);
        return finish(incomplete('connection ended early', code === undefined ? {} : { networkCode: code }));
      }
      finish(classifyNetworkError(err, limits.firstByteTimeoutMs));
    };

    const firstByteTimer = setTimeout(() => finish(phaseTimeout('first-byte', limits.firstByteTimeoutMs)), limits.firstByteTimeoutMs);
    const transferTimer = setTimeout(() => finish(phaseTimeout('transfer', limits.transferTimeoutMs)), limits.transferTimeoutMs);
    const armIdle = () => {
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => finish(phaseTimeout('idle', limits.idleTimeoutMs)), limits.idleTimeoutMs);
    };
    const onAbort = () => finish(abortError(signal));
    signal.addEventListener('abort', onAbort, { once: true });

    installVerifiedConnection(agent, policy, transport, route, {
      settled: () => settled,
      onSocket: (socket) => { rawSocket = socket; },
      fail,
      reject: (err) => finish(err),
    });

    try {
      req = http.request({
        host: policy.hostname,
        port: policy.port,
        method: 'GET',
        path,
        agent,
        headers: { accept: format === 'pdf' ? 'application/pdf' : '*/*', 'accept-encoding': 'identity', connection: 'close' },
      });
    } catch (err) {
      fail(err);
      return;
    }
    req.on('error', (err) => fail(err));
    req.on('response', (response) => {
      res = response;
      response.on('error', (err) => fail(err));
      response.on('aborted', () => fail(Object.assign(new Error('aborted'), { code: 'ECONNRESET' })));
      if (settled) return;
      clearTimeout(firstByteTimer);
      const firstByteMs = Math.round(performance.now() - started);
      let head: { contentType: string; declaredLength: number };
      try {
        head = checkDownloadHead(response.statusCode ?? 0, response.headers, limits.maxBytes, format);
      } catch (err) {
        fail(err);
        return;
      }
      let total = 0;
      let writing = false;
      let ended = false;
      const complete = () => {
        if (total !== head.declaredLength) {
          return finish(incomplete('fewer bytes than declared', { received: total, declared: head.declaredLength }));
        }
        finish(null, {
          status: 200,
          bytes: total,
          declaredLength: head.declaredLength,
          contentType: head.contentType,
          durationMs: Math.round(performance.now() - started),
          firstByteMs,
        });
      };
      armIdle();
      response.on('data', (chunk: Buffer) => {
        if (settled) return;
        total += chunk.byteLength;
        // The parser stops at Content-Length, so these are defence in depth.
        if (total > head.declaredLength) return finish(incomplete('more bytes than declared'));
        if (total > limits.maxBytes) {
          return finish(new BridgeError('TOO_LARGE', `Response exceeded the ${limits.maxBytes}-byte limit`, { maxBytes: limits.maxBytes }));
        }
        response.pause();
        clearTimeout(idleTimer);
        writing = true;
        let accepted: Promise<void>;
        try {
          accepted = sink.write(new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength));
        } catch (err) {
          accepted = Promise.reject(err);
        }
        accepted.then(
          () => {
            writing = false;
            if (settled) return;
            if (ended) return complete();
            armIdle();
            response.resume();
          },
          (err: unknown) => {
            writing = false;
            finish(err instanceof BridgeError ? err : new BridgeError('STORAGE_ERROR', 'Writing the download failed; nothing is kept', { phase: 'write' }));
          },
        );
      });
      response.on('end', () => {
        if (settled) return;
        if (!response.complete) return fail(Object.assign(new Error('incomplete'), { code: 'ECONNRESET' }));
        ended = true;
        clearTimeout(idleTimer);
        if (!writing) complete();
      });
    });
    req.end();
  });
}

/**
 * Creates a client bound to an approved policy (production, or the test-only
 * loopback policy). Unapproved policy objects are refused.
 */
export function createClientForPolicy(policy: NetworkPolicy, options: ClientOptions = {}): UsbWebClient {
  if (!isApprovedPolicy(policy)) {
    throw new BridgeError('POLICY_VIOLATION', 'Network policy violation: unapproved network policy', {
      reason: 'unapproved network policy',
    });
  }
  const transport = transportFor(policy);
  const timeoutMs = checkRange('timeoutMs', options.timeoutMs ?? DEFAULT_TIMEOUT_MS, MIN_TIMEOUT_MS, MAX_TIMEOUT_MS);
  const maxBytes = checkRange('maxBytes', options.maxBytes ?? DEFAULT_MAX_BYTES, 1, MAX_MAX_BYTES);
  const origin = `${policy.protocol}//${policy.hostname}${policy.port === 80 ? '' : `:${policy.port}`}`;

  // Every request: proxy refusal, then guard authorization (which also consumes
  // an experiment budget and, for a sequence-bound experiment, the next
  // sequence position), then full route verification, then the exchange. The
  // authorized request is always settled with the guard (1C-6): accepted, or
  // failed (which stops a sequence-bound experiment for good). There is no
  // other request path.
  async function guarded<T>(
    request: EndpointRequest,
    signal: AbortSignal | null,
    exchange: (url: URL, route: VerifiedRoute, routeCheckMs: number) => Promise<T>,
  ): Promise<T> {
    assertNoProxyConfiguration();
    const url = authorizeEndpointRequest(request, policy);
    let accepted = false;
    try {
      const routeStarted = performance.now();
      const route = await transport.verifyRoute(signal ?? undefined);
      const routeCheckMs = Math.round(performance.now() - routeStarted);
      const result = await exchange(url, route, routeCheckMs);
      accepted = true;
      return result;
    } finally {
      settleEndpointRequest(policy, accepted);
    }
  }

  /** One GET with the in-memory body, validated by `accept` before the request counts as accepted. */
  function guardedGet<T>(
    request: EndpointRequest,
    byteLimit: number,
    signal: AbortSignal | null,
    accept: (raw: RawResponse) => T,
  ): Promise<T> {
    return guarded(request, signal, async (url, route, routeCheckMs) => {
      const raw = await requestOnce(policy, transport, route, url.pathname, 'GET', timeoutMs, byteLimit, signal);
      return accept({ ...raw, routeCheckMs });
    });
  }

  const target = origin + ENDPOINTS.listRoot.path;

  const listRoot = (): Promise<ListingResult> =>
    guardedGet(endpointRequest('listRoot'), maxBytes, null, (raw) => {
      const validated = validateListing(parseListingBody(raw.body));
      return Object.freeze({
        ...validated,
        status: raw.status,
        bytes: raw.body.byteLength,
        durationMs: raw.durationMs,
        routeCheckMs: raw.routeCheckMs,
        contentType: raw.contentType,
        contentTypeCheck: raw.contentTypeCheck,
        target,
      });
    });

  // Private listing access for discovery (Stage 1C-4). Not a client method: the
  // client surface is unchanged. Each fetch is one endpoint request through the
  // same guarded path, capped at the listing limit (5 MiB) even if the client
  // allows more, and returns the parsed JSON for the private metadata model.
  const folderTemplates = policy.templates.filter(
    (t): t is FolderListingTemplate => t === 'listFolderCandidateNoSlash' || t === 'listFolderCandidateTrailingSlash',
  );
  if (folderTemplates.length > 1) {
    throw new BridgeError('POLICY_VIOLATION', 'Network policy violation: policy permits both nested-listing forms', {
      reason: 'policy permits both nested-listing forms',
    });
  }
  const listingAccess: ListingAccess = Object.freeze({
    folderTemplate: folderTemplates[0] ?? null,
    async getListing(request: EndpointRequest, signal?: AbortSignal): Promise<unknown> {
      // Listing templates only (1C-6 review): this path can never carry a download request.
      const template = resolveEndpointRequest(request).template;
      if (template !== 'listRoot' && template !== 'listFolderCandidateNoSlash' && template !== 'listFolderCandidateTrailingSlash') {
        throw new BridgeError('POLICY_VIOLATION', 'Network policy violation: not a listing request', { reason: 'not a listing request' });
      }
      return guardedGet(request, Math.min(maxBytes, LISTING_MAX_BYTES), signal ?? null, (raw) => parseListingBody(raw.body));
    },
  });

  // Private download access (Stage 1C-5). Not a client method, and only for a
  // policy that permits the download template. The ONLY path that delivers PDF
  // bytes: it requires a single-use download grant (issued only when a valid
  // export authorization is redeemed) for exactly this document in this
  // command. Order: every check that needs no request, then the command request
  // count and the grant are consumed (never refunded), then the usual guarded
  // path (proxy refusal, guard authorization and budget, route verification),
  // then the streaming exchange.
  //
  // B2 preparation (owner-authorized, controlled E2 path only): enabled for
  // loopback test policies, and for a PHYSICAL policy only when it is the
  // sequence-bound `pdf-download` experiment policy AND the physical stage gate
  // is open (experimentExecutionPermitted). The production policy has no
  // download template, so the ordinary export command can never download from
  // the tablet; promotion after a successful E2 is a separate approval.
  // E3e: the sequence-bound `rmdoc-download` experiment policy is handled the
  // same way, with the native archive form; a policy may name one download form.
  const downloadEnabled = !usesProductionTransport(policy)
    || (policy.name === 'experiment' && (policy.experiment === 'pdf-download' || policy.experiment === 'rmdoc-download') && experimentExecutionPermitted(policy));
  const downloadTemplates = policy.templates.filter(isDownloadTemplate);
  if (downloadTemplates.length > 1) {
    throw new BridgeError('POLICY_VIOLATION', 'Network policy violation: policy permits more than one download form', {
      reason: 'policy permits more than one download form',
    });
  }
  const downloadTemplate = downloadTemplates[0] ?? null;
  let downloadAccess: DownloadAccess | null = null;
  if (downloadTemplate !== null) {
    const format: DownloadFormat = downloadTemplate === 'downloadRmdocCandidate' ? 'rmdoc' : 'pdf';
    downloadAccess = Object.freeze({
      enabled: downloadEnabled,
      format,
      async download(
        ctx: CommandContext,
        grant: DownloadGrant,
        docId: DocumentId,
        sink: DownloadSink,
        limits: DownloadLimits = {},
      ): Promise<DownloadResult> {
        if (!downloadEnabled) {
          throw new BridgeError('POLICY_VIOLATION', 'Network policy violation: physical downloads are not enabled in this stage', {
            reason: 'physical downloads are not enabled in this stage',
          });
        }
        const resolved = downloadLimits(limits);
        if (typeof sink !== 'object' || sink === null || typeof sink.write !== 'function') {
          throw new TypeError('sink must provide write()');
        }
        checkDownloadGrant(ctx, grant, docId); // genuine, same command, unused, same document
        const request = endpointRequest(downloadTemplate, docId); // bound to the granted identifier
        consumeCommandRequest(ctx);
        consumeDownloadGrant(ctx, grant, docId);
        const signal = commandSignal(ctx);
        return guarded(request, signal, async (url, route, routeCheckMs) => {
          const result = await streamOnce(policy, transport, route, url.pathname, resolved, sink, signal, format);
          return Object.freeze({ ...result, routeCheckMs });
        });
      },
    });
  }

  let client: UsbWebClient;
  if (isExperimentPolicy(policy)) {
    // Experiment clients only (never the production client): one endpoint
    // request permitted by the experiment policy, through the same secure path.
    // Returns metadata only; the response body is discarded.
    //
    // C-29 RESOLVED (1C-6): this generic probe refuses the PDF download
    // template outright, before the guard, the budget, the route check or any
    // connection. PDF bytes are reachable only through the grant-gated
    // download access above (export authorization + single-use grant).
    client = Object.freeze({
      target,
      listRoot,
      async requestEndpoint(request: EndpointRequest): Promise<EndpointProbeResult> {
        const probed = resolveEndpointRequest(request).template;
        if (probed === 'downloadPdfCandidate') {
          throw new BridgeError('POLICY_VIOLATION', 'Network policy violation: PDF downloads require an export authorization and a download grant', {
            reason: 'PDF downloads require an export authorization and a download grant',
          });
        }
        if (isDownloadTemplate(probed)) {
          throw new BridgeError('POLICY_VIOLATION', 'Network policy violation: notebook archive downloads require an export authorization and a download grant', {
            reason: 'notebook archive downloads require an export authorization and a download grant',
          });
        }
        return guardedGet(request, maxBytes, null, (raw) => Object.freeze({
          status: raw.status,
          bytes: raw.body.byteLength,
          durationMs: raw.durationMs,
          routeCheckMs: raw.routeCheckMs,
          contentType: raw.contentType,
        }));
      },
    });
  } else {
    client = Object.freeze({ target, listRoot });
  }
  listingAccessByClient.set(client, listingAccess);
  if (downloadAccess !== null) downloadAccessByClient.set(client, downloadAccess);
  return client;
}

/**
 * Client for an approved experiment policy only (physical sequence-bound or
 * test-only loopback). For the experiment runner (statically enforced); every
 * other caller uses the production client.
 */
export function createExperimentClient(policy: NetworkPolicy, options: ClientOptions = {}): UsbWebClient {
  if (!isExperimentPolicy(policy)) {
    throw new BridgeError('POLICY_VIOLATION', 'Network policy violation: not an experiment policy', { reason: 'not an experiment policy' });
  }
  return createClientForPolicy(policy, options);
}

/** The nested-listing template a client's policy permits (at most one), or null. */
export type FolderListingTemplate = 'listFolderCandidateNoSlash' | 'listFolderCandidateTrailingSlash';

/** Private listing access of a client, for the discovery module only. */
export interface ListingAccess {
  readonly folderTemplate: FolderListingTemplate | null;
  getListing(request: EndpointRequest, signal?: AbortSignal): Promise<unknown>;
}

/** Listing limit for discovery (plan §5): 5 MiB, the Stage 1B default. */
export const LISTING_MAX_BYTES = DEFAULT_MAX_BYTES;

const listingAccessByClient = new WeakMap<object, ListingAccess>();

/** Returns the private listing access of a client created here. Throws for anything else. */
export function listingAccessFor(client: UsbWebClient): ListingAccess {
  const access = typeof client === 'object' && client !== null ? listingAccessByClient.get(client) : undefined;
  if (access === undefined) {
    throw new BridgeError('POLICY_VIOLATION', 'Network policy violation: unknown client', { reason: 'unknown client' });
  }
  return access;
}

/** Private download access of a client, for the export module only. */
export interface DownloadAccess {
  /** False for physical policies: physical downloads are not enabled in this stage. */
  readonly enabled: boolean;
  /** The one download form of the client's policy. */
  readonly format: DownloadFormat;
  download(
    ctx: CommandContext,
    grant: DownloadGrant,
    docId: DocumentId,
    sink: DownloadSink,
    limits?: DownloadLimits,
  ): Promise<DownloadResult>;
}

const downloadAccessByClient = new WeakMap<object, DownloadAccess>();

/** Returns the private download access of a client whose policy permits downloads. Throws otherwise. */
export function downloadAccessFor(client: UsbWebClient): DownloadAccess {
  listingAccessFor(client); // unknown clients are refused the same way
  const access = downloadAccessByClient.get(client);
  if (access === undefined) {
    throw new BridgeError('POLICY_VIOLATION', 'Network policy violation: downloads not permitted by this policy', {
      reason: 'downloads not permitted by this policy',
    });
  }
  return access;
}

const MIN_DOWNLOAD_TIMEOUT_MS = 100;

/** Resolves download limits: defaults are the approved values; callers may only lower them. */
export function downloadLimits(limits: DownloadLimits = {}): StreamLimits {
  return Object.freeze({
    maxBytes: checkRange('maxBytes', limits.maxBytes ?? DOWNLOAD_DEFAULT_MAX_BYTES, 1, DOWNLOAD_MAX_MAX_BYTES),
    firstByteTimeoutMs: checkRange('firstByteTimeoutMs', limits.firstByteTimeoutMs ?? DOWNLOAD_FIRST_BYTE_TIMEOUT_MS, MIN_DOWNLOAD_TIMEOUT_MS, DOWNLOAD_FIRST_BYTE_TIMEOUT_MS),
    idleTimeoutMs: checkRange('idleTimeoutMs', limits.idleTimeoutMs ?? DOWNLOAD_IDLE_TIMEOUT_MS, MIN_DOWNLOAD_TIMEOUT_MS, DOWNLOAD_IDLE_TIMEOUT_MS),
    transferTimeoutMs: checkRange('transferTimeoutMs', limits.transferTimeoutMs ?? DOWNLOAD_TRANSFER_TIMEOUT_MS, MIN_DOWNLOAD_TIMEOUT_MS, DOWNLOAD_TRANSFER_TIMEOUT_MS),
  });
}
