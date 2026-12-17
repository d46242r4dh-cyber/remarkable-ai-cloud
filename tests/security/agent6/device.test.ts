// Agent 6 — physical-device communication and storage-path invariants (S1 sections B and C), plus
// Agent 1's change-detection core (when present). Pure functions only: no request is sent, no
// tablet is contacted, no filesystem location outside the test process is touched.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { assertRequestAllowed, assertNoProxyConfiguration, PRODUCTION_POLICY, PHYSICAL_EXPERIMENTS_ENABLED } from '../../../src/safety/networkGuard.ts';
import { verifyOsRoute, inUsbSubnet } from '../../../src/device/usbRoute.ts';
import { parseDocumentId } from '../../../src/device/identifiers.ts';
import { checkRootPath, isStrictlyInside, stagingDir } from '../../../src/storage/storagePaths.ts';
import { loadOptional, openFinding, needs } from './support.ts';

const CD = 'src/pipeline/changeDetection.ts';
const cd: any = await loadOptional(CD);

describe('S6-B invariants: the production network policy', () => {
  test('exactly one canonical request shape is permitted', () => {
    assert.equal(assertRequestAllowed('http://10.11.99.1/documents/', 'GET', PRODUCTION_POLICY).href, 'http://10.11.99.1/documents/');
  });

  const refused = [
    'http://168518401/documents/', 'http://0x0a0b6301/documents/', 'http://012.013.0143.01/documents/', 'http://10.11.25345/documents/',
    'http://10.11.99.1./documents/', 'http://[::ffff:10.11.99.1]/documents/', 'http://[::ffff:a0b:6301]/documents/', 'http://localhost/documents/',
    'http://127.0.0.1/documents/', 'http://10.11.99.2/documents/', 'http://user:pw@10.11.99.1/documents/', 'http://10.11.99.1@example.com/documents/',
    'HTTP://10.11.99.1/documents/', 'http://10.11.99.1/documents', 'http://10.11.99.1/documents/%2e%2e/', 'http://10.11.99.1/x/../documents/',
    'http://10.11.99.1/documents/./', 'http://10.11.99.1/%64ocuments/', 'http://10.11.99.1/documents/%2F', 'http://10.11.99.1/documents/\r\nX: y',
    'http://10.11.99.1/docu\tments/', 'http://10.11.99.1\\documents\\', 'http://10.11.99.1/documents/?a', 'http://10.11.99.1/documents/#a',
    'http://10.11.99.1:080/documents/', 'http://10.11.99.1:8080/documents/', 'https://10.11.99.1/documents/', ' http://10.11.99.1/documents/',
    'http://10.11.99.1/upload', 'http://10.11.99.1/download/x/placeholder', 'file:///documents/', 'ws://10.11.99.1/documents/',
  ];
  test('alternative address forms, hosts, ports, paths, queries and credentials are refused', () => {
    for (const url of refused) assert.throws(() => assertRequestAllowed(url, 'GET', PRODUCTION_POLICY), undefined, JSON.stringify(url));
  });

  test('only GET is permitted', () => {
    for (const m of ['get', 'HEAD', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS', 'CONNECT', 'TRACE', 'GET ', '']) {
      assert.throws(() => assertRequestAllowed('http://10.11.99.1/documents/', m, PRODUCTION_POLICY), undefined, m);
    }
  });

  test('a look-alike policy object cannot widen access, and the production policy is frozen', () => {
    const forged = { ...PRODUCTION_POLICY, hostname: 'evil.example', paths: ['/'] };
    assert.throws(() => assertRequestAllowed('http://evil.example/', 'GET', forged as any));
    assert.throws(() => assertRequestAllowed('http://10.11.99.1/documents/', 'GET', { ...PRODUCTION_POLICY } as any));
    assert.ok(Object.isFrozen(PRODUCTION_POLICY));
  });

  test('physical experiments stay disabled', () => {
    assert.equal(PHYSICAL_EXPERIMENTS_ENABLED, false);
  });

  test('settings that would route requests through an environment proxy are refused', () => {
    for (const env of [{ NODE_USE_ENV_PROXY: '1' }, { NODE_OPTIONS: '--use_env_proxy' }, { NODE_OPTIONS: '"--use-env-proxy=1"' }]) {
      assert.throws(() => assertNoProxyConfiguration(env as any, []), undefined, JSON.stringify(env));
    }
    assert.throws(() => assertNoProxyConfiguration({} as any, ['--use-env-proxy']));
  });
});

describe('S6-B invariants: USB route verification', () => {
  const good = { adapters: [{ name: 'USB', ifIndex: 7, description: 'Remote NDIS Compatible Device', status: 'Up' }],
    addresses: [{ ifIndex: 7, address: '10.11.99.2', prefixLength: 29, state: 'Preferred' }],
    interfaces: [{ ifIndex: 7, connected: true, weakHostSend: false, weakHostReceive: false, forwarding: false }],
    route: { ifIndex: 7, destinationPrefix: '10.11.99.0/29', nextHop: '0.0.0.0', sourceAddress: '10.11.99.2', sourceIfIndex: 7 } };

  test('a direct USB route is accepted', () => {
    assert.equal(verifyOsRoute(good as any).localAddress, '10.11.99.2');
  });

  test('gateways, ambiguous addresses, weak-host sending and wide prefixes are refused', () => {
    const bad = [
      { ...good, route: { ...good.route, nextHop: '10.11.99.1' } },
      { ...good, addresses: [...good.addresses, { ifIndex: 9, address: '10.11.99.3', prefixLength: 29, state: 'Preferred' }] },
      { ...good, interfaces: [...good.interfaces, { ifIndex: 3, connected: true, weakHostSend: true, weakHostReceive: false, forwarding: false }] },
      { ...good, route: { ...good.route, destinationPrefix: '0.0.0.0/0' } },
    ];
    for (const r of bad) assert.throws(() => verifyOsRoute(r as any));
  });

  test('non-canonical USB subnet addresses are rejected', () => {
    for (const a of ['010.11.99.2', '10.11.99.02', '10.11.99.8', '10.11.99.2 ', '']) assert.equal(inUsbSubnet(a), false, a);
  });
});

describe('S6-C invariants: identifiers and storage paths', () => {
  test('document identifiers are strict lowercase UUIDs only', () => {
    assert.ok(parseDocumentId('00000000-0000-4000-8000-000000000001'));
    for (const bad of ['00000000-0000-4000-8000-00000000000A', ' 00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001\n',
      '../00000000-0000-4000-8000-000000000001', '00000000%2d0000-4000-8000-000000000001', '..', '', new String('00000000-0000-4000-8000-000000000001')]) {
      assert.throws(() => parseDocumentId(bad as any), undefined, String(bad));
    }
  });

  test('root paths must be plain absolute drive paths', () => {
    for (const bad of ['C:\\data\\', 'C:/data', 'C:\\a\\..\\b', 'C:\\a\\.\\b', '\\\\server\\share', '\\\\?\\C:\\data', 'C:data', 'a:b', 'data']) {
      assert.throws(() => checkRootPath(bad), undefined, bad);
    }
  });

  test('containment is component-wise, not a string prefix', () => {
    assert.equal(isStrictlyInside('C:\\a', 'C:\\ab'), false);
    assert.equal(isStrictlyInside('C:\\a', 'C:\\a\\..\\b'), false);
    assert.equal(isStrictlyInside('C:\\a', 'D:\\a\\b'), false);
    assert.equal(isStrictlyInside('C:\\a', 'C:\\a'), false);
    assert.equal(isStrictlyInside('C:\\a', 'C:\\a\\b'), true);
  });

  test('derived storage directories refuse traversal components', () => {
    for (const bad of ['..\\..', '../x', '..', '..\\evil', 'a\\b']) assert.throws(() => stagingDir('C:\\root', bad as any), undefined, bad);
  });
});

describe('S6-B Agent 1 change detection (TODO for open findings)', () => {
  test('S6-B01: a non-numeric polling interval never removes the polling floor', openFinding('S6-B01', CD), () => {
    for (const v of [NaN, Number('abc'), Infinity, -Infinity]) {
      let r: any;
      try { r = cd.nextPoll(cd.INITIAL_POLL_STATE, 'ok', v); } catch { continue; } // refusing is acceptable
      assert.ok(r.delayMs === null || (Number.isFinite(r.delayMs) && r.delayMs >= cd.POLL_MIN_INTERVAL_MS), `${v} -> ${r.delayMs}`);
    }
  });

  test('a negative interval is raised to the polling floor', needs(CD), () => {
    assert.equal(cd.nextPoll(cd.INITIAL_POLL_STATE, 'ok', -1).delayMs, cd.POLL_MIN_INTERVAL_MS);
  });

  const pg = (pageIndex: number, x: number) => ({ snapshot: 's', notebook: 'n', pageIndex, width: 1, height: 1, strokes: [{ points: [{ x, y: x }] }] });
  test('S6-B02: deleting a page is reported as a change', openFinding('S6-B02', CD), () => {
    assert.notDeepEqual(cd.diffPages([pg(0, 1), pg(1, 2)], [pg(0, 1)]), []);
  });

  test('S6-B02b: duplicate page indexes are refused', openFinding('S6-B02', CD), () => {
    assert.throws(() => cd.diffPages([pg(0, 9), pg(0, 1)], [pg(0, 1)]));
  });

  test('S6-B03: a metadata field that becomes unknown is not classified as unchanged', openFinding('S6-B03', CD), () => {
    const d = cd.diffListings([{ handle: 'h', modified: '2026-01-01', version: 3 }], [{ handle: 'h', modified: null, version: 3 }]);
    assert.deepEqual(d.unchanged, []);
  });
});
