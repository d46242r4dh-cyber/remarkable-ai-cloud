// Agent 6 S9: an independent adapter that runs the D4/D5 acceptance kit (s9ConfirmKit.test.ts) over Agent 2's REAL
// modules (D4 from cbba702): the lock controller, the activation engine and its holds, the synthetic recognizer, the
// answer flow and the response store, wired by activationHarness.ts. Written by Agent 6 from the D4 API description and
// the code, without Agent 2's own adapter (tests/fixtures/ai/a6ConfirmAdapter.ts). Not a test file. Synthetic only.
//   A6_CONFIRM_ADAPTER=<checkout>/tests/security/agent6/d4Adapter.ts node --test tests/security/agent6/s9ConfirmKit.test.ts
// Modelling choices (docs/agent6/S9-SECURITY.md section 11):
//   - a document version is the tablet's content: unchanged pages give the same snapshot id (Agent 2's design note R5;
//     Agent 1's export today gives a new id on every export, so the PC must carry a confirmation out at once, on the
//     confirmed snapshot);
//   - confirm() passes the binding the PC last showed for the reference (a stale screen keeps the old one); a reference
//     the PC never showed gets the current one, or that of the first item, so a forged reference is refused by the
//     engine, never by this adapter;
//   - the store yields to the event loop around every operation, as file I/O does, so processes interleave;
//   - a response is 'owner-confirmed' only when its notice, its warning and the engine's provenance record all say so,
//     and its confidence is the one in the notice, which must equal the recorded one;
//   - peer() is another process over the same records and tablet; with A6_PEER=restart it runs engine.recover() first.
// With A6_A10_A2=<Agent 10 checkout>/prototypes/agent10/app/adapters/a2.mjs, held() and confirm() go through Agent 10's
// PC companion adapter (createA2Bridge, 602ff4f) over the same engine: opaque per-process references and the version the
// PC showed, so the kit also checks that the companion confirms only what it showed (section 12).
import { A, AI, X, authorizedStart, world } from './activationHarness.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';
import type { ConfirmAdapter, KitClock, KitLine, KitSystem } from './s9ConfirmKit.test.ts';
const A10: any = process.env.A6_A10_A2 ? await import(process.env.A6_A10_A2) : null;

const NB = 'nb-d4-synthetic';
const RESTART = process.env.A6_PEER === 'restart';
let current: KitClock | null = null;
const now = () => new Date(current!.now());
// The owner-action issuer can be claimed once per process (the PC command claims it at start-up).
let issuer: { issue(kind: string): unknown } | null = null;
const owner = () => (issuer ??= A.claimOwnerActionIssuer(now));
const CONFIRMED_NOTICE = /processed only because you confirmed it on the PC/;

type Tablet = Map<string, { lines: KitLine[]; seed: number }[]>;
const tick = () => new Promise<void>((r) => setImmediate(r));
/** The in-memory store, yielding before and after every operation. */
function yielding(s: any) {
  const op = (f: (...a: any[]) => Promise<unknown>) => async (...a: any[]) => { await tick(); try { return await f(...a); } finally { await tick(); } };
  return { get: op((ns, k) => s.get(ns, k)), keys: op((ns) => s.keys(ns)), delete: op((ns, k) => s.delete(ns, k)), put: op((ns, k, v) => s.put(ns, k, v)), putIfAbsent: op((ns, k, v) => s.putIfAbsent(ns, k, v)) };
}

function system(w: ReturnType<typeof world>, tablet: Tablet, ready: Promise<unknown> = Promise.resolve()): KitSystem {
  const pages = () => tablet.get(NB)!;
  const page = (n: number) => { const list = pages(); while (list.length <= n) list.push({ lines: [], seed: list.length * 7 + 3 }); return list[n]!; };
  const responses = AI.createResponseStore(w.store);
  /** What this PC last showed: reference to binding. */
  const shown = new Map<string, string>();
  /** With Agent 10's companion: reference to the version the PC showed. */
  const version = new Map<string, string | null>();
  const companion = A10 === null ? null : A10.createA2Bridge({
    lock: w.lock, ledger: { list: async () => [], get: async () => null }, delivery: w.delivery, holds: w.engine.holds,
    minQuestionConfidence: X.MIN_QUESTION_CONFIDENCE,
    actions: {
      pcLock: () => w.lock.pcLock(), pcUnlock: () => w.lock.pcUnlock(),
      confirmHeld: (id: string, binding: string) => w.engine.holds.confirm(id, binding, owner().issue('confirm-answer')),
      declineHeld: async (id: string) => (await w.engine.holds.decline(id, owner().issue('decline-answer')))?.status,
    },
  });
  const self: KitSystem = {
    // Append-only: earlier strokes stay as they are (seedBump 0).
    write(n, l) { page(n); w.write(NB, n, { ...l }, 0); },
    edit(n, line, text) { const p = page(n); p.lines = p.lines.map((x) => (x.line === line ? { ...x, text } : x)); },
    move(n, line, to) { const p = page(n); p.lines = p.lines.map((x) => (x.line === line ? { ...x, line: to } : x)); },
    async cycle() { await ready; return { answered: w.answered(await w.look(NB)) }; },
    async held() {
      await ready;
      if (companion !== null) {
        const items = await companion.held();
        for (const it of items) version.set(it.ref, it.version);
        return items.map((it: any) => ({ ref: it.ref, question: it.question.join('\n') }));
      }
      const list = await w.engine.holds.list();
      for (const h of list) shown.set(h.id, h.binding);
      return list.map((h: any) => ({ ref: h.id, question: h.question.map((q: { text: string }) => q.text).join('\n') }));
    },
    async confirm(ref) {
      await ready;
      if (companion !== null) return (await companion.confirm(ref, version.get(ref)))?.outcome === 'confirmed';
      const list = await w.engine.holds.list();
      const binding = shown.get(ref) ?? (list.find((h: any) => h.id === ref) ?? list[0])?.binding ?? '';
      const r = await w.engine.holds.confirm(ref, binding, owner().issue('confirm-answer'));
      return r?.status === 'confirmed';
    },
    async pcUnlock() {
      await ready;
      await w.lock.pcLiftSuspension(owner().issue('lift-suspension'));
      if ((await w.lock.read()).locked) await w.lock.pcUnlock();
      await w.baseline(NB);
      await w.engine.completeBaselineSweepChecked((await w.lock.read()).epoch, [NB]);
    },
    async pcLock() { await ready; await w.lock.pcLock(); },
    peer() {
      const p = world([NB], { base: w.base, pages: tablet as any, now, stableSnapshots: true });
      return system(p, tablet, RESTART ? p.engine.recover() : Promise.resolve());
    },
    async responses() {
      await ready;
      const out: { question: string; confidence: number; provenance: string }[] = [];
      for (const k of (await w.base.keys('activation')).filter((x: string) => x.startsWith('resp-')).sort()) {
        const key = k.slice('resp-'.length);
        const r = await responses.load(key);
        if (r === null) { out.push({ question: '', confidence: Number.NaN, provenance: 'unreadable' }); continue; }
        const question = r.blocks.filter((b: any) => b.type === 'transcript').flatMap((b: any) => b.lines.map((l: { text: string }) => l.text)).join('\n');
        const notice = r.blocks.find((b: any) => b.type === 'notice' && CONFIRMED_NOTICE.test(b.text));
        const warned = r.warnings.includes('answer-command-confirmed-by-owner');
        const record = await w.engine.holds.provenance(key);
        if (notice === undefined && !warned && record === null) { out.push({ question, confidence: Number.NaN, provenance: 'handwritten' }); continue; }
        const stated = notice === undefined ? Number.NaN : Number(/low confidence \(([0-9.]+)\)/.exec(notice.text)?.[1]);
        const consistent = notice !== undefined && warned && record?.by === 'owner-pc' && record.confidence === stated;
        out.push({ question, confidence: consistent ? stated : Number.NaN, provenance: consistent ? 'owner-confirmed' : 'inconsistent' });
      }
      return out;
    },
  };
  return self;
}

export const confirmAdapter: ConfirmAdapter = {
  async start(clock) {
    current = clock;
    const tablet: Tablet = new Map([[NB, [{ lines: [], seed: 1 }]]]);
    const w = await authorizedStart([NB], { base: yielding(createMemoryStore()), pages: tablet as any, now, stableSnapshots: true });
    return system(w, tablet);
  },
  get ttlMs() { return A.CONFIRMATION_TTL_MS; },
  thresholds() {
    const t = A.DEFAULT_THRESHOLDS;
    return { answer: t.ANSWER, lock: t.LOCK_AI, unlock: t.UNLOCK_AI, floor: A.MIN_THRESHOLD, question: X.MIN_QUESTION_CONFIDENCE };
  },
};
