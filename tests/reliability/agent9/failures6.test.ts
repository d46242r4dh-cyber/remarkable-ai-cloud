// R9.6 C: failure scenarios not covered before R9.6 (storage exhaustion with a restart inside the window;
// an unreadable ledger record of an undelivered answer). Covered elsewhere and not repeated: repeated
// requests (e2e, concurrency2), cancellation (faultInjection, learning3), restart recovery (recovery),
// duplicate delivery (concurrency2 R9-J01, faultInjection), single storage faults (faultInjection),
// low memory (integration5 C), transition-token retention (retention6). Stale confirmations need D4's
// confirmation API (decisions6, R96-RELIABILITY.md §3).
// REAL: A2 activation, ledger, flow, delivery. MOCK: synthetic recognizer, device, model, upload port,
// in-memory store with injected faults. Synthetic data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { live, needs } from './support.ts';
import { scriptedUploadPort } from './faults.ts';
import { A2_MODULES, Q, harness } from './harness.ts';

const NEEDS = [...A2_MODULES, 'tests/mocks/memoryStore.ts', 'tests/mocks/mockDevice.ts'];

describe('R9.6 C: storage exhaustion and corrupt ledger records', needs(...NEEDS), () => {
  test('storage full for 8 of 24 requests, with a restart inside the window: coded refusal, nothing delivered meanwhile; afterwards every command answered and delivered exactly once', async () => {
    const port = scriptedUploadPort(['ok']);
    const h = await harness({ port });
    const errors = new Set<string>();
    // Each request APPENDS a question and its ANSWER to page 0 or 1, so no command is overwritten. (New pages
    // are not used: without trusted page-count evidence A2 baselines a new page late, by design, D8.)
    const pages: any[][] = [[], []];
    for (let i = 0; i < 24; i++) {
      const full = i >= 8 && i < 16;
      h.store.readOnly(full);
      const p = pages[i % 2]!;
      p.push({ text: `Storage question ${i}?`, line: p.length }, { text: 'ANSWER', line: p.length + 1 });
      h.setPage(h.nbA, i % 2, p);
      const before = port.onDevice.length;
      try { await h.handle(h.nbA); } catch (e: any) { errors.add(String(e?.code ?? e?.message)); }
      try { await h.delivery.deliverPending(live()); } catch (e: any) { errors.add(String(e?.code ?? e?.message)); }
      if (full) assert.equal(port.onDevice.length, before, `request ${i}: delivered while storage was full`);
      if (i === 12) h.restart();
    }
    h.store.readOnly(false);
    for (let k = 0; k < 3; k++) { await h.handle(h.nbA); await h.delivery.deliverPending(live()); }
    assert.deepEqual([...errors], ['STORAGE_REJECTED'], 'the refusal is not a coded storage error');
    const copies = new Map<string, number>();
    for (const d of port.onDevice) copies.set(d.requestKey, (copies.get(d.requestKey) ?? 0) + 1);
    assert.equal(copies.size, 24, 'a command written while storage was full was lost');
    assert.ok([...copies.values()].every((c) => c === 1), 'a duplicate document');
  });

  for (const how of ['malformed', 'truncated'] as const) {
    test(`an unreadable (${how}) ledger record of an undelivered answer is never uploaded or regenerated`, async () => {
      const { port, again } = await corrupted(how);
      assert.equal(port.onDevice.length, 0);
      assert.equal(again.responses.length, 0);
    });

    // Verified FIXED at A2 02e8896 (fails at c1f86a6); promoted after A5's PASS (#9, 7791046687).
    test(`R9-F01: an unreadable (${how}) ledger record is quarantined and REPORTED to the owner, not skipped silently (A6 R-DEL-6)`, needs(...NEEDS), async () => {
      // A6 S3 R-DEL-6: "One unreadable ledger record quarantines only that request as failed-needs-owner.
      // Others proceed." A6's S6-I02 test verifies the second sentence. At A2 a7070af the first is not met:
      // no delivery report, no note (only "duplicate" after a restart); the student's answer disappears.
      const { key, reports, again } = await corrupted(how);
      const reported = reports.some((r: any) => r.requestKey === key && /owner|failed|quarantin/i.test(r.status))
        || again.notes.some((n: any) => /corrupt|unreadable|quarantin|owner/i.test(JSON.stringify(n)));
      assert.ok(reported, `silent: reports ${JSON.stringify(reports)}, notes ${JSON.stringify(again.notes)}`);
    });
  }
});

async function corrupted(how: 'malformed' | 'truncated') {
  const port = scriptedUploadPort(['ok']);
  const h = await harness({ port });
  h.setPage(h.nbA, 0, Q('A question whose ledger record is damaged?'), 'c');
  const key = (await h.handle(h.nbA)).responses[0].requestKey as string;
  const bytes = await h.store.get('ledger', key);
  await h.store.put('ledger', key, how === 'malformed' ? new TextEncoder().encode('{"v":2,"state":"??') : bytes!.slice(0, 10));
  const reports: any[] = [];
  for (let i = 0; i < 3; i++) reports.push(...await h.delivery.deliverPending(live()));
  h.restart();
  const again = await h.handle(h.nbA);
  for (let i = 0; i < 2; i++) reports.push(...await h.delivery.deliverPending(live()));
  return { key, port, reports, again };
}
