import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  PRODUCTION_POLICY,
  assertNoProxyConfiguration,
  assertRequestAllowed,
  createLoopbackTestPolicy,
  isApprovedPolicy,
  loopbackTestHooks,
  USB_LINK,
} from '../../src/safety/networkGuard.ts';
import type { NetworkPolicy } from '../../src/safety/networkGuard.ts';
import { BridgeError } from '../../src/errors.ts';

function rejects(url: string, method = 'GET', policy: NetworkPolicy = PRODUCTION_POLICY, reason?: RegExp): void {
  assert.throws(
    () => assertRequestAllowed(url, method, policy),
    (err: unknown) => {
      assert.ok(err instanceof BridgeError, 'expected BridgeError');
      assert.equal(err.code, 'POLICY_VIOLATION');
      if (reason) assert.match(err.message, reason);
      return true;
    },
    `${method} ${url} should be rejected`,
  );
}

describe('production policy', () => {
  test('permits exactly GET http://10.11.99.1/documents/', () => {
    assert.equal(assertRequestAllowed('http://10.11.99.1/documents/', 'GET', PRODUCTION_POLICY).href, 'http://10.11.99.1/documents/');
    assert.equal(assertRequestAllowed('http://10.11.99.1:80/documents/', 'GET', PRODUCTION_POLICY).href, 'http://10.11.99.1/documents/');
  });

  test('is frozen and cannot be widened', () => {
    assert.ok(Object.isFrozen(PRODUCTION_POLICY));
    assert.ok(Object.isFrozen(PRODUCTION_POLICY.methods));
    assert.ok(Object.isFrozen(PRODUCTION_POLICY.paths));
    assert.throws(() => { (PRODUCTION_POLICY as { hostname: string }).hostname = 'example.com'; }, TypeError);
    assert.throws(() => { (PRODUCTION_POLICY.methods as string[]).push('POST'); }, TypeError);
    assert.throws(() => { (PRODUCTION_POLICY.paths as string[]).push('/upload'); }, TypeError);
  });

  test('rejects disallowed hosts', () => {
    for (const url of [
      'http://10.11.99.2/documents/',
      'http://127.0.0.1/documents/',
      'http://localhost/documents/',
      'http://example.com/documents/',
      'http://10.11.99.1.example.com/documents/',
      'http://[::1]/documents/',
      'http://0.0.0.0/documents/',
    ]) rejects(url, 'GET', PRODUCTION_POLICY, /host not permitted/);
  });

  test('rejects Ollama and other local services (no AI access in Stage 1B)', () => {
    rejects('http://localhost:11434/api/generate');
    rejects('http://127.0.0.1:11434/documents/');
    rejects('http://10.11.99.1:11434/documents/', 'GET', PRODUCTION_POLICY, /port not permitted/);
  });

  test('rejects disallowed protocols', () => {
    for (const url of [
      'https://10.11.99.1/documents/',
      'ftp://10.11.99.1/documents/',
      'ws://10.11.99.1/documents/',
      'file:///documents/',
      'data:text/plain,hello',
    ]) rejects(url, 'GET', PRODUCTION_POLICY, /protocol not permitted/);
  });

  test('rejects disallowed ports', () => {
    for (const port of [81, 443, 8080, 8000, 22]) {
      rejects(`http://10.11.99.1:${port}/documents/`, 'GET', PRODUCTION_POLICY, /port not permitted/);
    }
  });

  test('rejects disallowed request methods', () => {
    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH', 'HEAD', 'OPTIONS', 'CONNECT', 'TRACE', 'get', 'Get', '']) {
      rejects('http://10.11.99.1/documents/', method, PRODUCTION_POLICY, /method not permitted/);
    }
  });

  test('rejects disallowed paths, including upload, download and traversal', () => {
    for (const url of [
      'http://10.11.99.1/',
      'http://10.11.99.1/documents',
      'http://10.11.99.1/DOCUMENTS/',
      'http://10.11.99.1/documents/00000000-0000-4000-8000-000000000001',
      'http://10.11.99.1/upload',
      'http://10.11.99.1/download/00000000-0000-4000-8000-000000000001/placeholder',
      'http://10.11.99.1/documents/../upload',
      'http://10.11.99.1/documents/%2e%2e/upload',
      'http://10.11.99.1/documents//',
    ]) rejects(url, 'GET', PRODUCTION_POLICY, /path not permitted/);
  });

  test('rejects query strings and fragments', () => {
    rejects('http://10.11.99.1/documents/?id=1', 'GET', PRODUCTION_POLICY, /query strings and fragments/);
    rejects('http://10.11.99.1/documents/#x', 'GET', PRODUCTION_POLICY, /query strings and fragments/);
  });

  test('rejects URL credentials', () => {
    for (const url of [
      'http://user:pass@10.11.99.1/documents/',
      'http://user@10.11.99.1/documents/',
      'http://:secret@10.11.99.1/documents/',
    ]) rejects(url, 'GET', PRODUCTION_POLICY, /credentials not permitted/);
    // Host-confusion form: the real host here is example.com.
    rejects('http://10.11.99.1@example.com/documents/');
  });

  test('rejects malformed URLs', () => {
    rejects('not a url', 'GET', PRODUCTION_POLICY, /malformed URL/);
    rejects('', 'GET', PRODUCTION_POLICY, /malformed URL/);
    rejects(undefined as unknown as string, 'GET', PRODUCTION_POLICY, /malformed URL/);
  });

  test('rejects look-alike policy objects that were not created by the guard', () => {
    const forged = { ...PRODUCTION_POLICY } as NetworkPolicy;
    assert.equal(isApprovedPolicy(forged), false);
    rejects('http://10.11.99.1/documents/', 'GET', forged, /unapproved network policy/);
    const widened = { ...PRODUCTION_POLICY, hostname: 'example.com', methods: ['GET', 'POST'] } as NetworkPolicy;
    rejects('http://example.com/documents/', 'POST', widened, /unapproved network policy/);
  });
});

describe('loopback test policy', () => {
  test('reaches 127.0.0.1 only, with the same method and path restrictions', () => {
    const policy = createLoopbackTestPolicy(50123);
    assert.ok(isApprovedPolicy(policy));
    assert.equal(assertRequestAllowed('http://127.0.0.1:50123/documents/', 'GET', policy).host, '127.0.0.1:50123');
    rejects('http://10.11.99.1/documents/', 'GET', policy, /host not permitted/);
    rejects('http://localhost:50123/documents/', 'GET', policy, /host not permitted/);
    rejects('http://127.0.0.1:50124/documents/', 'GET', policy, /port not permitted/);
    rejects('http://127.0.0.1:50123/upload', 'GET', policy, /path not permitted/);
    rejects('http://127.0.0.1:50123/documents/', 'POST', policy, /method not permitted/);
  });

  test('rejects privileged or invalid ports', () => {
    for (const port of [0, 80, 1023, 65536, 1.5, Number.NaN]) {
      assert.throws(() => createLoopbackTestPolicy(port), BridgeError);
    }
  });

  test('cannot be created outside the Node.js test runner', () => {
    const saved = process.env.NODE_TEST_CONTEXT;
    assert.ok(saved, 'tests must run under node --test');
    try {
      delete process.env.NODE_TEST_CONTEXT;
      assert.throws(() => createLoopbackTestPolicy(50123), /only available inside the Node.js test runner/);
    } finally {
      process.env.NODE_TEST_CONTEXT = saved;
    }
  });
});

describe('production isolation from the test-only loopback policy', () => {
  test('the production policy still rejects loopback inside the test runner', () => {
    assert.ok(process.env.NODE_TEST_CONTEXT, 'tests must run under node --test');
    rejects('http://127.0.0.1:50123/documents/', 'GET', PRODUCTION_POLICY, /host not permitted/);
    rejects('http://127.0.0.1/documents/', 'GET', PRODUCTION_POLICY, /host not permitted/);
  });

  test('creating a loopback policy does not change the production policy', () => {
    const before = JSON.stringify(PRODUCTION_POLICY);
    createLoopbackTestPolicy(50125);
    assert.equal(JSON.stringify(PRODUCTION_POLICY), before);
    assert.equal(PRODUCTION_POLICY.hostname, '10.11.99.1');
    assert.equal(PRODUCTION_POLICY.port, 80);
  });
});


describe('proxy configuration refusal', () => {
  test('passes with no proxy routing configured', () => {
    assert.doesNotThrow(() => assertNoProxyConfiguration({}, []));
    assert.doesNotThrow(() => assertNoProxyConfiguration({ NODE_USE_ENV_PROXY: '0' }, []));
    assert.doesNotThrow(() => assertNoProxyConfiguration({ NODE_USE_ENV_PROXY: '' }, []));
    assert.doesNotThrow(() => assertNoProxyConfiguration({ NODE_USE_ENV_PROXY: '  ' }, []));
    // Inert without proxy routing switched on (documented in networkGuard.ts).
    assert.doesNotThrow(() => assertNoProxyConfiguration({ HTTP_PROXY: 'http://proxy.invalid', HTTPS_PROXY: 'http://proxy.invalid' }, []));
    assert.doesNotThrow(() => assertNoProxyConfiguration({ NODE_OPTIONS: '--no-use-env-proxy --max-old-space-size=256' }, []));
  });

  test('refuses NODE_USE_ENV_PROXY in any enabling form', () => {
    for (const value of ['1', ' 1 ', 'true', 'yes']) {
      assert.throws(() => assertNoProxyConfiguration({ NODE_USE_ENV_PROXY: value }, []), /NODE_USE_ENV_PROXY/, value);
    }
  });

  test('refuses --use-env-proxy in alternate argument forms', () => {
    for (const arg of ['--use-env-proxy', '--use-env-proxy=1', '--use-env-proxy=true', '--use_env_proxy', '--USE-ENV-PROXY']) {
      assert.throws(() => assertNoProxyConfiguration({}, [arg]), /--use-env-proxy/, arg);
    }
    for (const nodeOptions of [
      '--max-old-space-size=256 --use-env-proxy',
      '--use-env-proxy=1',
      '"--use-env-proxy"',
      "'--use_env_proxy'",
      '  --use-env-proxy  ',
    ]) {
      assert.throws(() => assertNoProxyConfiguration({ NODE_OPTIONS: nodeOptions }, []), /--use-env-proxy/, nodeOptions);
    }
  });

  test('the check depends only on environment and arguments, not on Node internals', () => {
    const src = readFileSync(new URL('../../src/safety/networkGuard.ts', import.meta.url), 'utf8');
    assert.doesNotMatch(src, /globalDispatcher|Symbol\.for\(/, 'Node internal dispatcher inspection must be gone');
    assert.equal(assertNoProxyConfiguration.length, 0, 'both parameters have defaults');
  });
});

describe('test hooks are confined to the loopback policy', () => {
  test('production and look-alike policies have no test hooks', () => {
    const fail = (err: unknown) => err instanceof BridgeError && err.code === 'POLICY_VIOLATION';
    assert.throws(() => loopbackTestHooks(PRODUCTION_POLICY), fail);
    assert.throws(() => loopbackTestHooks({ ...PRODUCTION_POLICY, name: 'loopback-test', hostname: '127.0.0.1' } as NetworkPolicy), fail);
    const policy = createLoopbackTestPolicy(50126, { bindAddressOverride: '127.0.0.2' });
    assert.equal(loopbackTestHooks(policy).bindAddressOverride, '127.0.0.2');
    assert.ok(Object.isFrozen(loopbackTestHooks(policy)));
  });

  test('the USB link constants match the production policy', () => {
    assert.equal(USB_LINK.tabletAddress, PRODUCTION_POLICY.hostname);
    assert.equal(USB_LINK.prefixLength, 29);
    assert.equal(USB_LINK.netmask, '255.255.255.248');
    assert.ok(Object.isFrozen(USB_LINK));
  });
});
