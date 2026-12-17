// Agent 11 integration glue: search persistence on the shared PrivateStore (in-memory mock). Synthetic only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryStore } from '../../mocks/memoryStore.ts';
import { SearchServiceV3 } from '../../../prototypes/agent11/searchV3.ts';
import { loadSearch, saveSearch, SEARCH_NAMESPACE, SEARCH_PART_BYTES, type KvStore } from '../../../prototypes/agent11/searchStore.ts';

const KEY = /^[a-z0-9][a-z0-9_-]{0,127}$/;
function service(pages: number): SearchServiceV3 {
  const s = new SearchServiceV3();
  s.optIn('nb_phys');
  for (let i = 0; i < pages; i++) s.upsert({ notebook: 'nb_phys', pageKey: `pk_${i}`, pageIndex: i, snapshot: 'snap_1', date: '2026-12-01', source: 'note', subject: 'physics', topics: [], blocks: [{ kind: 'text', content: `synthetic page ${i} momentum impulse collision ${'word '.repeat(40)}`, confidence: 0.9 }, { kind: 'math', content: `p_${i} = m v`, confidence: 0.9 }] });
  return s;
}
const ALL = { principal: 'owner', notebooks: ['nb_phys'] };
const store = () => createMemoryStore() as unknown as KvStore;   // 'search' namespace is proposed (OD-12)

describe('search persistence on the private store', () => {
  test('round trip: multi-part save within the 64 KiB value limit, valid keys, identical results after load', async () => {
    const st = store(), s = service(400);
    const saved = await saveSearch(st, s);
    assert.ok(saved.parts > 1, `parts ${saved.parts}`);
    for (const k of await st.keys(SEARCH_NAMESPACE)) {
      assert.match(k, KEY);
      assert.ok((await st.get(SEARCH_NAMESPACE, k))!.length <= SEARCH_PART_BYTES);
    }
    const { service: r, report, saved: had } = await loadSearch(st);
    assert.deepEqual([had, report.snapshotOk, report.rebuildRequired], [true, true, false]);
    assert.deepEqual(r.search('collision', {}, ALL).map((h) => h.provenance.pageKey), s.search('collision', {}, ALL).map((h) => h.provenance.pageKey));
  });
  test('nothing saved → empty index and rebuild required', async () => {
    const { report, saved } = await loadSearch(store());
    assert.deepEqual([saved, report.rebuildRequired], [false, true]);
  });
  test('an altered or missing part fails closed (empty index, rebuild required)', async () => {
    for (const damage of ['alter', 'delete'] as const) {
      const st = store();
      await saveSearch(st, service(200));
      const part = (await st.keys(SEARCH_NAMESPACE)).find((k) => k.startsWith('search-part-'))!;
      if (damage === 'alter') { const v = (await st.get(SEARCH_NAMESPACE, part))!; v[10] = v[10]! ^ 1; await st.put(SEARCH_NAMESPACE, part, v); } else await st.delete(SEARCH_NAMESPACE, part);
      const { service: r, report } = await loadSearch(st);
      assert.deepEqual([report.snapshotOk, report.rebuildRequired, r.search('collision', {}, ALL).length], [false, true, 0], damage);
    }
  });
  test('a crash after writing new parts but before the manifest leaves the previous generation loadable; next save cleans up', async () => {
    const st = store();
    await saveSearch(st, service(50));
    const crashing: KvStore = { ...st, put: async (ns, k, v) => { if (k === 'search-manifest') throw new Error('crash'); return st.put(ns, k, v); } };
    await assert.rejects(saveSearch(crashing, service(120)));
    const { service: r } = await loadSearch(st);
    assert.equal(r.search('collision', {}, ALL).length > 0 && r.stats().records, 50);
    const after = await saveSearch(st, service(60));
    const parts = (await st.keys(SEARCH_NAMESPACE)).filter((k) => k.startsWith('search-part-'));
    assert.ok(parts.every((k) => k.startsWith(`search-part-${after.generation}-`)) && parts.length === after.parts);
  });
});
