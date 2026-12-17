// Proxy isolation against Node's REAL proxy support, in separate child processes.
// Each child starts two loopback servers, a "proxy" and a "target", and switches
// Node's environment proxy routing on. A positive control proves that Node's
// global HTTP agent really does go through the proxy in that process; the
// bridge's private transport must still connect directly. Everything stays on
// 127.0.0.1; the tablet and the internet are never contacted.

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const CLIENT_URL = pathToFileURL(fileURLToPath(new URL('../../src/device/usbWebClient.ts', import.meta.url))).href;
const GUARD_URL = pathToFileURL(fileURLToPath(new URL('../../src/safety/networkGuard.ts', import.meta.url))).href;
const BRIDGE = fileURLToPath(new URL('../../src/cli/bridge.ts', import.meta.url));

// The outer refusal layer (env/flag check) is deliberately switched off inside
// the child AFTER Node has configured its proxy support, to prove the private
// agent alone keeps traffic off the proxy (defence in depth).
const CHILD = `
import http from 'node:http';
const hits = { proxy: 0, target: 0 };
const listen = (s, port) => new Promise((r) => s.listen(port, '127.0.0.1', () => r(s.address().port)));
const proxy = http.createServer((q, s) => { hits.proxy++; s.writeHead(502, { 'content-length': 0 }); s.end(); });
const target = http.createServer((q, s) => { hits.target++; s.writeHead(200, { 'content-type': 'application/json', 'content-length': 2 }); s.end('[]'); });
await listen(proxy, Number(process.env.PROXY_PORT));
const targetPort = await listen(target, 0);
let status;
if (process.argv.at(-1) === 'control') {
  // Positive control: Node's own global agent in this process.
  status = await new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port: targetPort, path: '/documents/' }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
    req.on('error', (e) => resolve(e.code ?? 'error'));
  });
} else {
  delete process.env.NODE_USE_ENV_PROXY;
  process.execArgv.length = 0;
  const { createLoopbackTestPolicy } = await import(${JSON.stringify(GUARD_URL)});
  const { createClientForPolicy } = await import(${JSON.stringify(CLIENT_URL)});
  status = (await createClientForPolicy(createLoopbackTestPolicy(targetPort)).listRoot()).status;
}
proxy.close(); target.close();
console.log(JSON.stringify({ status, ...hits }));
`;

async function freeLoopbackPort(): Promise<number> {
  const { createServer } = await import('node:net');
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const port = (server.address() as { port: number }).port;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

function childEnv(extra: Record<string, string>): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, ...extra };
  for (const key of ['NODE_TEST_CONTEXT', 'NODE_USE_ENV_PROXY', 'NODE_OPTIONS', 'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'http_proxy', 'https_proxy', 'no_proxy']) {
    if (!(key in extra)) delete env[key];
  }
  return env;
}

function runChild(args: string[], extra: Record<string, string>) {
  const r = spawnSync(process.execPath, args, { cwd: ROOT, env: childEnv(extra), encoding: 'utf8', timeout: 20_000 });
  assert.equal(r.error, undefined, String(r.error));
  return r;
}

const PROXY_ENV = { NODE_USE_ENV_PROXY: '1', HTTP_PROXY: 'http://127.0.0.1:9', NO_PROXY: '' };

describe('private transport ignores Node proxy routing (real proxy support, child process)', { timeout: 20_000 }, () => {
  for (const [label, flags, extra] of [
    ['NODE_USE_ENV_PROXY=1', [], { NODE_USE_ENV_PROXY: '1' }],
    ['--use-env-proxy', ['--use-env-proxy'], {}],
  ] as const) {
    test(`${label}: positive control, Node's global agent goes through the proxy`, async () => {
      const port = await freeLoopbackPort();
      const r = runChild([...flags, '--input-type=module', '-e', CHILD, 'control'], { ...extra, PROXY_PORT: String(port), HTTP_PROXY: `http://127.0.0.1:${port}`, NO_PROXY: '' });
      assert.equal(r.status, 0, r.stderr);
      assert.deepEqual(JSON.parse(r.stdout.trim()), { status: 502, proxy: 1, target: 0 });
    });

    test(`${label}: the bridge's private transport connects directly, never via the proxy`, async () => {
      const port = await freeLoopbackPort();
      const r = runChild([...flags, '--input-type=module', '-e', CHILD, 'client'], { ...extra, PROXY_PORT: String(port), HTTP_PROXY: `http://127.0.0.1:${port}`, NO_PROXY: '', NODE_TEST_CONTEXT: 'child-v8' });
      assert.equal(r.status, 0, r.stderr);
      assert.deepEqual(JSON.parse(r.stdout.trim()), { status: 200, proxy: 0, target: 1 });
    });
  }
});

describe('production CLI refuses proxy routing before any request', { timeout: 20_000 }, () => {
  for (const [label, args, extra] of [
    ['NODE_USE_ENV_PROXY=1', [BRIDGE, 'doctor', '--json'], PROXY_ENV],
    ['--use-env-proxy', ['--use-env-proxy', BRIDGE, 'doctor', '--json'], { HTTP_PROXY: 'http://127.0.0.1:9', NO_PROXY: '' }],
    ['NODE_OPTIONS=--use-env-proxy', [BRIDGE, 'doctor', '--json'], { NODE_OPTIONS: '--use-env-proxy', HTTP_PROXY: 'http://127.0.0.1:9', NO_PROXY: '' }],
  ] as const) {
    test(`${label}: exit 4, POLICY_VIOLATION`, () => {
      const r = runChild([...args], { ...extra });
      assert.equal(r.status, 4, r.stdout + r.stderr);
      const payload = JSON.parse(r.stdout);
      assert.equal(payload.code, 'POLICY_VIOLATION');
      assert.match(payload.message, /proxy/);
    });
  }
});
