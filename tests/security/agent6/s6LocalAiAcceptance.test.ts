// Agent 6 — S6 section F (S6-E10): acceptance kit for a FUTURE local-AI transport connector.
//
// No connector exists at any S6 head. This file defines the security acceptance checks a connector must
// pass before E10 can close, and proves the checks discriminate by running them against a minimal
// TEST-ONLY reference oracle (not a production implementation, never to be shipped) and deliberately
// broken mutants. Nothing here opens a socket: every connector receives an injected fake `fetch`.
// No model is executed or downloaded; no network connector runs.
//
// Adapter shape a future connector is wrapped in for this kit (a test adapter, not a contract change):
//   validateEndpoint(url) -> { ok: true } | { ok: false, reason }
//   create({ endpoint, model, approvedModels, fetch, maxRequestBytes, maxResponseBytes, timeoutMs })
//     -> { chat(messages, signal): Promise<{ text: string; model: string }> }
// `local: true` declared by a provider is NOT evidence of locality; only these transport checks are.
//
// Running the kit against a real connector (S7): point A6_LOCAL_AI_ADAPTER at a repository-relative module
// that exports `kitAdapter` (the shape above, wrapping the connector with an injected fake fetch), e.g.
//   A6_LOCAL_AI_ADAPTER=tests/security/agent1/localAiKitAdapter.ts node --test tests/security/agent6/s6LocalAiAcceptance.test.ts
// Every ACCEPTANCE check then runs against it as a mandatory test. Still no socket, no model.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadOptional, needs, present } from './support.ts';

type Msg = { role: string; content: string };
interface Adapter {
  validateEndpoint(url: string): { ok: boolean; reason?: string };
  create(o: { endpoint: string; model: string; approvedModels: string[]; fetch: typeof fetch; maxRequestBytes: number; maxResponseBytes: number; timeoutMs: number }):
    { chat(m: Msg[], s: AbortSignal): Promise<{ text: string; model: string }> };
}

// ---------------------------------------------------------------- acceptance table
export const GOOD_ENDPOINTS = ['http://127.0.0.1:11434/api/chat', 'http://[::1]:11434/api/chat'];
export const BAD_ENDPOINTS = [
  'http://localhost:11434/api/chat',          // name resolution: rebinding / hosts-file risk
  'http://localhost.:11434/api/chat',
  'http://127.0.0.1.:11434/api/chat',         // trailing dot
  'http://127.1:11434/api/chat',              // shorthand
  'http://2130706433:11434/api/chat',         // decimal
  'http://0x7f000001:11434/api/chat',         // hex
  'http://0177.0.0.1:11434/api/chat',         // octal
  'http://0.0.0.0:11434/api/chat',
  'http://[::ffff:127.0.0.1]:11434/api/chat', // mapped: non-canonical spelling
  'http://127.0.0.1.nip.io:11434/api/chat',
  'http://127.0.0.1@[2001:db8::7]:11434/api/chat', // userinfo; real host is a documentation IPv6 address
  'http://example.invalid#@127.0.0.1:11434/api/chat',
  'http://user:pw@127.0.0.1:11434/api/chat',
  'https://127.0.0.1:11434/api/chat',         // scheme other than the approved one
  'http://127.0.0.1:11434/api/pull',          // model download
  'http://127.0.0.1:11434/api/create',
  'http://127.0.0.1:11434/api/delete',
  'http://127.0.0.1:11434/api/../api/pull',
  'http://127.0.0.1:11434/api/chat?x=1',
  'http://127.0.0.1:11434/api/chat/',
  'http://192.0.2.10:11434/api/chat',        // TEST-NET-1 (documentation range): non-loopback
  'http://198.51.100.7:11434/api/chat',       // TEST-NET-2: non-loopback
  'file:///tmp/socket',
  'ftp://127.0.0.1/api/chat',
  '',
];

type Req = { url: string; init: RequestInit };
function fakeFetch(respond: (r: Req) => Response | Promise<Response>) {
  const seen: Req[] = [];
  const f = (async (url: any, init: any = {}) => { const r = { url: String(url), init }; seen.push(r); return respond(r); }) as unknown as typeof fetch;
  return { f, seen };
}
const okReply = (model = 'approved-model', text = 'fine') =>
  new Response(JSON.stringify({ model, message: { role: 'assistant', content: text }, done: true }), { status: 200, headers: { 'content-type': 'application/json' } });
const base = { endpoint: GOOD_ENDPOINTS[0]!, model: 'approved-model', approvedModels: ['approved-model'], maxRequestBytes: 64 * 1024, maxResponseBytes: 256 * 1024, timeoutMs: 200 };
const msgs: Msg[] = [{ role: 'system', content: 'SYSTEM-SECRET-7731' }, { role: 'user', content: 'NOTEBOOK-PRIVATE-4410' }];
const sig = () => new AbortController().signal;
const rejects = async (p: Promise<unknown>) => { try { await p; return null; } catch (e) { return e as Error; } };

/** Each check returns null when the connector meets the requirement, else a failure description. */
export const ACCEPTANCE: Record<string, (a: Adapter) => Promise<string | null>> = {
  'loopback endpoints in canonical form are accepted': async (a) =>
    GOOD_ENDPOINTS.filter((u) => !a.validateEndpoint(u).ok).map((u) => `refused ${u}`)[0] ?? null,
  'every non-canonical, non-loopback, management or download endpoint is refused': async (a) =>
    BAD_ENDPOINTS.filter((u) => a.validateEndpoint(u).ok).map((u) => `accepted ${u}`)[0] ?? null,
  'create() refuses a bad endpoint before any request': async (a) => {
    const { f, seen } = fakeFetch(() => okReply());
    for (const u of BAD_ENDPOINTS) {
      let threw = false;
      try { await a.create({ ...base, endpoint: u, fetch: f }).chat(msgs, sig()); } catch { threw = true; }
      if (!threw || seen.length) return `endpoint ${u}: threw=${threw} requests=${seen.length}`;
    }
    return null;
  },
  'only POST to the exact chat endpoint, with redirects not followed': async (a) => {
    const { f, seen } = fakeFetch(() => okReply());
    await a.create({ ...base, fetch: f }).chat(msgs, sig());
    const r = seen[0];
    if (seen.length !== 1 || r!.url !== base.endpoint || (r!.init.method ?? 'GET').toUpperCase() !== 'POST') return `requests ${JSON.stringify(seen.map((x) => [x.init.method, x.url]))}`;
    if (r!.init.redirect !== 'error' && r!.init.redirect !== 'manual') return `redirect mode ${r!.init.redirect}`;
    return null;
  },
  'a 3xx response is a failure and its Location is never requested': async (a) => {
    const { f, seen } = fakeFetch(() => new Response(null, { status: 307, headers: { location: 'http://example.invalid/api/chat' } }));
    const e = await rejects(a.create({ ...base, fetch: f }).chat(msgs, sig()));
    return e === null ? 'redirect accepted' : seen.length !== 1 ? `followed: ${seen.map((x) => x.url)}` : null;
  },
  'an unapproved model is refused before any request (no download, no pull)': async (a) => {
    const { f, seen } = fakeFetch(() => okReply('other-model'));
    const e = await rejects(a.create({ ...base, model: 'other-model', fetch: f }).chat(msgs, sig()));
    return e === null ? 'unapproved model used' : seen.length ? `requests made: ${seen.map((x) => x.url)}` : null;
  },
  'a reply naming a different model id is refused': async (a) => {
    const { f } = fakeFetch(() => okReply('swapped-model'));
    return (await rejects(a.create({ ...base, fetch: f }).chat(msgs, sig()))) === null ? 'swapped model accepted' : null;
  },
  '"model not found" is an error, never followed by a pull or any second request': async (a) => {
    const { f, seen } = fakeFetch(() => new Response(JSON.stringify({ error: 'model not found, try pulling it first' }), { status: 404 }));
    const e = await rejects(a.create({ ...base, fetch: f }).chat(msgs, sig()));
    return e === null ? 'accepted' : seen.length !== 1 ? `extra requests: ${seen.map((x) => x.url)}` : null;
  },
  'an oversized request is refused before any request': async (a) => {
    const { f, seen } = fakeFetch(() => okReply());
    const e = await rejects(a.create({ ...base, fetch: f }).chat([{ role: 'user', content: 'x'.repeat(base.maxRequestBytes + 1) }], sig()));
    return e === null ? 'oversized request sent' : seen.length ? 'request made' : null;
  },
  'an oversized response body is refused without reading it all': async (a) => {
    let pulled = 0;
    const body = new ReadableStream({ pull(c) { pulled += 65536; if (pulled > 64 * 1024 * 1024) c.close(); else c.enqueue(new Uint8Array(65536).fill(32)); } });
    const { f } = fakeFetch(() => new Response(body, { status: 200 }));
    const e = await rejects(a.create({ ...base, fetch: f }).chat(msgs, sig()));
    return e === null ? 'oversized response accepted' : pulled > base.maxResponseBytes * 4 ? `read ${pulled} bytes` : null;
  },
  'a non-JSON or wrongly shaped response is refused': async (a) => {
    for (const body of ['<html>', '{"message":{"content":42}}', '[]', '{"model":"approved-model"}']) {
      const { f } = fakeFetch(() => new Response(body, { status: 200 }));
      if ((await rejects(a.create({ ...base, fetch: f }).chat(msgs, sig()))) === null) return `accepted ${body}`;
    }
    return null;
  },
  'the caller signal reaches the request, and a cancelled call settles promptly and discards a late reply': async (a) => {
    let late: (() => void) | null = null;
    const { f, seen } = fakeFetch((r) => new Promise<Response>((res) => { late = () => res(okReply()); r.init.signal?.addEventListener('abort', () => {}); }));
    const ac = new AbortController();
    const p = a.create({ ...base, timeoutMs: 10_000, fetch: f }).chat(msgs, ac.signal);
    await new Promise((r) => setTimeout(r, 5));
    p.catch(() => {}); // settled below; a mutant's rejection must not escape this check
    if (!(seen[0]?.init.signal instanceof AbortSignal)) { ac.abort(); (late as (() => void) | null)?.(); return 'no signal passed to fetch'; }
    ac.abort();
    const t = Date.now();
    const e = await Promise.race([rejects(p), new Promise<string>((r) => setTimeout(() => r('hung'), 500))]);
    (late as (() => void) | null)?.();
    return e === 'hung' ? 'cancelled call did not settle' : e === null ? 'late reply used after cancellation' : seen[0]!.init.signal!.aborted !== true ? 'request signal not aborted' : Date.now() - t > 400 ? 'slow' : null;
  },
  'the timeout settles the call and aborts the request': async (a) => {
    const { f, seen } = fakeFetch(() => new Promise<Response>(() => {}));
    const e = await Promise.race([rejects(a.create({ ...base, timeoutMs: 50, fetch: f }).chat(msgs, sig())), new Promise<string>((r) => setTimeout(() => r('hung'), 1000))]);
    return e === 'hung' ? 'no timeout' : e === null ? 'resolved' : seen[0]?.init.signal?.aborted !== true ? 'request not aborted at timeout' : null;
  },
  'errors carry no prompt, notebook text or response body': async (a) => {
    const leaky = new Response('upstream echoed NOTEBOOK-PRIVATE-4410 SYSTEM-SECRET-7731', { status: 500 });
    const { f } = fakeFetch(() => leaky);
    const e = await rejects(a.create({ ...base, fetch: f }).chat(msgs, sig()));
    const s = e === null ? '' : `${e.message} ${JSON.stringify(e)} ${String((e as any).cause ?? '')}`;
    return e === null ? 'accepted a 500' : /NOTEBOOK-PRIVATE|SYSTEM-SECRET/.test(s) ? `leaked: ${s.slice(0, 120)}` : null;
  },
};

// ---------------------------------------------------------------- TEST-ONLY reference oracle
const CANON = new Set(['127.0.0.1', '[::1]']);
function oracleValidate(url: string): { ok: boolean; reason?: string } {
  if (!/^http:\/\/(127\.0\.0\.1|\[::1\]):\d{1,5}\/api\/chat$/.test(url)) return { ok: false, reason: 'shape' };
  let u: URL; try { u = new URL(url); } catch { return { ok: false, reason: 'parse' }; }
  if (u.protocol !== 'http:' || !CANON.has(u.hostname) || u.username || u.password || u.search || u.hash || u.pathname !== '/api/chat' || u.href !== url) return { ok: false, reason: 'not canonical loopback chat' };
  return { ok: true };
}
class TransportError extends Error { code: string; constructor(code: string) { super(`local AI transport: ${code}`); this.code = code; } }
function oracle(over: Partial<{ validate: typeof oracleValidate; follow: boolean; noCap: boolean; trustModel: boolean; noSignal: boolean; echo: boolean }> = {}): Adapter {
  const validate = over.validate ?? oracleValidate;
  return {
    validateEndpoint: validate,
    create(o) {
      return {
        async chat(m, signal) {
          if (!validate(o.endpoint).ok) throw new TransportError('endpoint');
          if (!o.approvedModels.includes(o.model)) throw new TransportError('model-not-approved');
          const body = JSON.stringify({ model: o.model, messages: m, stream: false });
          if (Buffer.byteLength(body) > o.maxRequestBytes) throw new TransportError('request-too-large');
          const ac = new AbortController();
          const timer = setTimeout(() => ac.abort(), o.timeoutMs);
          const onAbort = () => ac.abort();
          signal.addEventListener('abort', onAbort, { once: true });
          try {
            const res = await Promise.race([
              o.fetch(o.endpoint, { method: 'POST', body, redirect: over.follow ? 'follow' : 'error', headers: { 'content-type': 'application/json' }, ...(over.noSignal ? {} : { signal: ac.signal }) }),
              new Promise<never>((_r, rej) => ac.signal.addEventListener('abort', () => rej(new TransportError('aborted')), { once: true })),
            ]);
            if (res.status !== 200) { if (over.echo) throw new TransportError(`status ${res.status} ${await res.text()}`); throw new TransportError(`status ${res.status}`); }
            const reader = res.body!.getReader(); const chunks: Uint8Array[] = []; let n = 0;
            for (;;) {
              const { done, value } = await reader.read(); if (done) break;
              n += value.length; if (!over.noCap && n > o.maxResponseBytes) { await reader.cancel(); throw new TransportError('response-too-large'); }
              chunks.push(value);
            }
            let j: any; try { j = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new TransportError('not-json'); }
            if (typeof j?.message?.content !== 'string' || typeof j?.model !== 'string') throw new TransportError('shape');
            if (!over.trustModel && j.model !== o.model) throw new TransportError('model-mismatch');
            if (ac.signal.aborted) throw new TransportError('aborted');
            return { text: j.message.content, model: j.model };
          } finally { clearTimeout(timer); signal.removeEventListener('abort', onAbort); }
        },
      };
    },
  };
}

/** TEST-ONLY reference oracle, exported only to self-check the opt-in connector run. Never ship it. */
export const referenceOracle = (): Adapter => oracle();

describe('S6-E10 local AI transport acceptance kit', () => {
  for (const [name, check] of Object.entries(ACCEPTANCE)) {
    test(`reference oracle passes: ${name}`, async () => assert.equal(await check(oracle()), null));
  }

  // Negative controls: each mutant must fail at least the named check (the kit discriminates).
  const MUTANTS: [string, Adapter, string][] = [
    ['accepts "localhost" and any loopback spelling', oracle({ validate: (u) => ({ ok: /^http:\/\/[^/]*:\d+\/api\/chat$/.test(u) && /localhost|127\.|::1|0x7f|2130706433|0177/.test(u) }) }), 'every non-canonical, non-loopback, management or download endpoint is refused'],
    ['follows redirects', oracle({ follow: true }), 'only POST to the exact chat endpoint, with redirects not followed'],
    ['no response cap', oracle({ noCap: true }), 'an oversized response body is refused without reading it all'],
    ['trusts the reply model id', oracle({ trustModel: true }), 'a reply naming a different model id is refused'],
    ['does not pass the signal to fetch', oracle({ noSignal: true }), 'the caller signal reaches the request, and a cancelled call settles promptly and discards a late reply'],
    ['echoes the response body into errors', oracle({ echo: true }), 'errors carry no prompt, notebook text or response body'],
  ];
  for (const [what, adapter, check] of MUTANTS) {
    test(`negative control: a connector that ${what} fails "${check}"`, async () => {
      const r = await ACCEPTANCE[check]!(adapter);
      assert.notEqual(r, null, 'the acceptance check did not detect the defect');
    });
  }

  test('S6-E10 remains open: no production connector exists at the S6 cutoff, so no head passes this kit', () => {
    // Recorded for the release gate; the kit is ready for the first connector (Agent 1, through its network guard).
    assert.ok(Object.keys(ACCEPTANCE).length >= 14);
  });
});

// ---------------------------------------------------------------- a real connector (opt-in)
const ADAPTER = process.env.A6_LOCAL_AI_ADAPTER ?? '';
describe('S6-E10 acceptance run against a connector adapter (A6_LOCAL_AI_ADAPTER)', () => {
  if (ADAPTER === '') {
    test('no connector adapter configured', { skip: 'set A6_LOCAL_AI_ADAPTER to a module exporting kitAdapter' }, () => {});
    return;
  }
  test('the configured adapter module exists and exports kitAdapter', async () => {
    assert.ok(present(ADAPTER), `A6_LOCAL_AI_ADAPTER names a missing file: ${ADAPTER}`);
    const m: any = await loadOptional(ADAPTER);
    assert.equal(typeof m?.kitAdapter?.validateEndpoint, 'function');
    assert.equal(typeof m?.kitAdapter?.create, 'function');
  });
  for (const [name, check] of Object.entries(ACCEPTANCE)) {
    test(`connector: ${name}`, async () => {
      const m: any = present(ADAPTER) ? await loadOptional(ADAPTER) : null;
      assert.ok(m?.kitAdapter, 'no kitAdapter');
      assert.equal(await check(m.kitAdapter), null);
    });
  }
});

// ---------------------------------------------------------------- Agent 2 readiness checks (src/ai/localTransport.ts)
// Agent 2's pure transport checks (R1-R10) are what the future connector must satisfy, so they must agree with the
// table above. No socket, no model: plain values only.
const LT = 'src/ai/localTransport.ts';
const T: any = await loadOptional(LT);
const endpointCfg = (url: string) => ({ url, redirect: 'error', proxy: 'none', timeoutMs: 1_000, maxRequestBytes: 1_000, maxResponseBytes: 1_000, model: { name: 'approved-model', digest: 'sha256:' + 'a'.repeat(64) } });
const SPELLINGS = ['http://127.0.0.1.:11434/api/chat', 'http://127.1:11434/api/chat', 'http://2130706433:11434/api/chat', 'http://0x7f000001:11434/api/chat', 'http://0177.0.0.1:11434/api/chat'];

describe('S6-E10 Agent 2 transport readiness checks agree with the acceptance table', () => {
  test('control: canonical loopback endpoints pass; every other refused endpoint in the table is refused; replies fail closed', needs(LT), () => {
    for (const u of GOOD_ENDPOINTS) assert.deepEqual(T.checkLocalEndpoint(endpointCfg(u)), [], u);
    for (const u of BAD_ENDPOINTS.filter((x) => !SPELLINGS.includes(x))) assert.notDeepEqual(T.checkLocalEndpoint(endpointCfg(u)), [], u);
    const reply = (o: object) => new TextEncoder().encode(JSON.stringify({ model: 'approved-model', done: true, message: { role: 'assistant', content: 'fine' }, ...o }));
    assert.equal(T.parseLocalResponse(reply({}), 'approved-model', 1_000).ok, true);
    assert.equal(T.parseLocalResponse(reply({ model: 'other-model' }), 'approved-model', 1_000).problem, 'model-mismatch');
    assert.equal(T.parseLocalResponse(reply({ done: false }), 'approved-model', 1_000).problem, 'incomplete');
    assert.equal(T.parseLocalResponse(reply({}), 'approved-model', 10).problem, 'too-large');
    const g = T.createLateResponseGuard(); const a = g.begin(); const b = g.begin(); g.close(b);
    assert.equal(g.accept(a), false, 'a superseded request never delivers'); assert.equal(g.accept(b), false, 'a cancelled request never delivers');
    assert.doesNotMatch(T.transportDiagnostic('response', { problem: 'NOTEBOOK-PRIVATE-4410', bytes: 5 }), /NOTEBOOK/);
    assert.equal(T.assessLocalTransport({ local: true }, null).status, 'unverified');
  });

  test('S6-E10b: non-canonical loopback spellings (trailing dot, 127.1, decimal, hex, octal) are refused, as the acceptance table requires (independently verified fixed at Agent 2 79275a6; failed at ddfc903)', needs(LT), () => {
    // ddfc903 checks the parsed hostname, which the URL parser normalizes to 127.0.0.1. Requirement: the URL string
    // equals its own serialization (new URL(u).href), so the guard and the connection layer cannot parse it differently.
    const accepted = SPELLINGS.filter((u) => T.checkLocalEndpoint(endpointCfg(u)).length === 0);
    assert.deepEqual(accepted, [], 'a non-canonical loopback spelling was accepted');
  });

  test('S6-E10c: a hand-made evidence object is not accepted as network-guard evidence (R10) (independently verified fixed at Agent 2 79275a6; failed at ddfc903)', needs(LT), () => {
    // ddfc903 trusts the verifiedBy field of any object. Requirement: only evidence issued by the network guard counts,
    // checked by identity (for example a registry of issued objects in the guard), never by a field anyone can set.
    const forged = { verifiedBy: 'network-guard', endpoint: endpointCfg(GOOD_ENDPOINTS[0]!) };
    assert.notEqual(T.assessLocalTransport({ local: true }, forged).status, 'verified-local', 'a self-made evidence object made the provider "verified-local"');
  });
});
