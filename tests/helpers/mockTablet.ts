// In-process loopback mock of the reMarkable USB web interface (tests only).
// Binds to 127.0.0.1 on an ephemeral port and is always shut down after use:
// open sockets are destroyed and the server is closed.

import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import type { Socket } from 'node:net';
import { createClientForPolicy } from '../../src/device/usbWebClient.ts';
import type { ClientOptions, UsbWebClient } from '../../src/device/usbWebClient.ts';
import { createLoopbackTestPolicy } from '../../src/safety/networkGuard.ts';

export type Handler = (req: IncomingMessage, res: ServerResponse) => void;

export interface RecordedRequest {
  method: string;
  url: string;
  accept: string | undefined;
}

export interface MockTablet {
  readonly port: number;
  readonly server: Server;
  readonly requests: RecordedRequest[];
  openSockets(): number;
  /** Total TCP connections ever accepted (proves "no network access" when 0). */
  connectionsSeen(): number;
  /** Total bytes received from clients on all connections (0 proves no request bytes arrived). */
  bytesReceived(): number;
  client(options?: ClientOptions): UsbWebClient;
  close(): Promise<void>;
}

const startedServers = new Set<Server>();

export async function startMockTablet(handler: Handler): Promise<MockTablet> {
  const sockets = new Set<Socket>();
  const requests: RecordedRequest[] = [];
  let connections = 0;
  let closedBytes = 0;
  const server = createServer((req, res) => {
    requests.push({ method: req.method ?? '', url: req.url ?? '', accept: req.headers.accept });
    handler(req, res);
  });
  startedServers.add(server);
  server.on('connection', (socket) => {
    connections++;
    sockets.add(socket);
    socket.on('close', () => {
      closedBytes += socket.bytesRead;
      sockets.delete(socket);
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('mock tablet has no TCP address');
  const port = address.port;

  let closed = false;
  return {
    port,
    server,
    requests,
    openSockets: () => sockets.size,
    connectionsSeen: () => connections,
    bytesReceived: () => closedBytes + [...sockets].reduce((n, s) => n + s.bytesRead, 0),
    client: (options: ClientOptions = {}) => createClientForPolicy(createLoopbackTestPolicy(port), options),
    async close() {
      if (closed) return;
      closed = true;
      // Wait for every socket's 'close' event, not just for destroy() to be called.
      // A socket still in the set has not emitted 'close' yet (it is removed on
      // 'close'), even if socket.closed is already true, so always wait for the event.
      const socketsClosed = [...sockets].map(
        (socket) => new Promise<void>((resolve) => socket.once('close', () => resolve())),
      );
      for (const socket of sockets) socket.destroy();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await Promise.all(socketsClosed);
    },
  };
}

export async function withMockTablet<T>(handler: Handler, fn: (mock: MockTablet) => Promise<T>): Promise<T> {
  const mock = await startMockTablet(handler);
  try {
    return await fn(mock);
  } finally {
    await mock.close();
  }
}

/** Replies with a JSON body. */
export function json(body: unknown, status = 200): Handler {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return (_req, res) => {
    res.writeHead(status, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(text) });
    res.end(text);
  };
}

/** Replies with a body and exactly the given headers (no Content-Type unless supplied). */
export function raw(body: string | Buffer, headers: Record<string, string | number> = {}, status = 200): Handler {
  const buf = typeof body === 'string' ? Buffer.from(body) : body;
  return (_req, res) => {
    res.writeHead(status, { ...headers, 'content-length': buf.byteLength });
    res.end(buf);
  };
}

/** Replies with a redirect to the given location and no body. */
export function redirect(status: number, location: string): Handler {
  return (_req, res) => {
    res.writeHead(status, { location, 'content-length': 0 });
    res.end();
  };
}

/** Streams `chunks` blocks of `chunkSize` bytes with chunked encoding (no Content-Length). */
export function chunked(chunks: number, chunkSize: number): Handler {
  return (_req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    for (let i = 0; i < chunks; i++) res.write(Buffer.alloc(chunkSize, 0x20));
    res.end();
  };
}

/** Sends headers and part of a body, then stalls (forces a timeout while reading the body). */
export const stallAfterHeaders: Handler = (_req, res) => {
  res.writeHead(200, { 'content-type': 'application/json' });
  res.write('[');
};

/** Never replies (forces a client timeout). */
export const silent: Handler = () => {};

/** Returns a loopback port with nothing listening on it (a server is bound, then closed). */
export async function closedLoopbackPort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const address = server.address();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  if (address === null || typeof address === 'string') throw new Error('no TCP address');
  return address.port;
}

/**
 * True when every mock server started in this process has stopped listening.
 * (process.getActiveResourcesInfo() was found unreliable for this on Node
 * v26.15.0: it still lists a TCPServerWrap after server.close() has completed.)
 */
export function noOpenServers(): boolean {
  for (const server of startedServers) if (server.listening) return false;
  return true;
}
