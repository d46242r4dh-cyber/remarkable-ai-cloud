// Agent 7 P7.2 (C-14 "corrupted records"): exhaustive single-bit-flip check of persisted records.
// For every byte of a stored record, flip its lowest bit, load it back through the owner's public loader,
// and classify: refused (corruption detected), identical (flip had no effect), or ALTERED (corrupted
// content accepted silently). Synthetic data only, in-memory store, deterministic, bounded by record size.
//
//   node benchmarks/agent7/resilience/integrity.ts --a2=<checkout> --a4=<checkout> [--write]

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { accountingStore, importFrom } from './lib.ts';

type M = Record<string, any>;
const HERE = dirname(fileURLToPath(import.meta.url));

async function flipAll(store: ReturnType<typeof accountingStore>, load: () => Promise<string | null>, ref: string): Promise<Record<string, number>> {
  const [key, v] = [...store.raw][0]!;
  const res: Record<string, number> = { bytes: v.length };
  for (let i = 0; i < v.length; i++) {
    const c = v.slice(); c[i]! ^= 0x01; store.raw.set(key, c);
    let o: string;
    try { const x = await load(); o = x === null ? 'refused (null)' : x === ref ? 'identical' : 'ALTERED'; } catch (e) { o = `refused (${(e as M).code ?? 'error'})`; }
    res[o] = (res[o] ?? 0) + 1;
  }
  store.raw.set(key, v);
  return res;
}

async function main(): Promise<void> {
  const opt = (n: string): string | undefined => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
  const out: Record<string, unknown> = {};
  const a2 = opt('a2'), a4 = opt('a4');
  if (a2 !== undefined) {
    const AI = await importFrom(a2, 'src/ai/index.ts');
    const s = accountingStore(); const rs = AI.createResponseStore(s);
    const resp = { v: 1, requestKey: 'r7-resp', title: 'AI response', style: 'detailed', warnings: [], provenance: { recognizer: 'synthetic-fixture', recognition: 'mock', llm: 'stub', verified: false }, blocks: [{ type: 'heading', text: 'Synthetic' }, { type: 'paragraph', text: 'A synthetic explanation of a synthetic answer.' }] };
    await rs.save(resp);
    out['a2-response-record'] = await flipAll(s, async () => { const x = await rs.load('r7-resp'); return x === null ? null : JSON.stringify(x); }, JSON.stringify(resp));
  }
  if (a4 !== undefined) {
    const st = await importFrom(a4, 'src/study/index.ts');
    const today = st.utcDay(new Date('2026-12-15T10:00:00Z'));
    const s = accountingStore();
    const deck = st.createDeck();
    for (let k = 0; k < 20; k++) deck.add({ kind: 'qa', front: `Question ${k} about item${k}`, back: `answer ${k}`, source: 'notes', topicId: `math.t${k % 5}` }, today);
    await st.saveDeck(s, 'scope-a', deck);
    const ref = JSON.stringify((await st.loadDeck(s, 'scope-a')).cards());
    out['a4-deck-record (saveDeck)'] = await flipAll(s, async () => JSON.stringify((await st.loadDeck(s, 'scope-a')).cards()), ref);
    const s2 = accountingStore();
    const m = st.createLearningMemory(s2, st.fixedClock('2026-12-15T10:00:00Z'));
    await m.enable();
    for (let i = 0; i < 20; i++) await m.record('scope-a', { topicId: `math.t${i % 5}`, subject: 'mathematics', activity: 'practice', outcome: i % 2 === 0 ? 'correct' : 'incorrect', at: new Date(Date.parse('2026-12-15T09:00:00Z') + i * 60_000).toISOString().replace(/\.\d{3}Z$/, 'Z') });
    for (const k of [...s2.raw.keys()]) if (!k.includes('scope.')) s2.raw.delete(k); // keep only the scope record (envelope with checksum)
    const ref2 = JSON.stringify(await m.events('scope-a'));
    out['a4-learning-memory scope record (plain JSON + schema validation)'] = await flipAll(s2, async () => JSON.stringify(await m.events('scope-a')), ref2);
    // Positive control: A4's checksummed envelope (writeRecord/readRecord: fingerprint over kind, rev and data).
    const s3 = accountingStore();
    const data = { items: Array.from({ length: 40 }, (_, k) => ({ topicId: `math.t${k % 5}`, n: k })) };
    await st.writeRecord(s3, 'study', 'r7-envelope', 'r7.kind', null, data);
    const ref3 = JSON.stringify((await st.readRecord(s3, 'study', 'r7-envelope', 'r7.kind')).data);
    out['a4 writeRecord envelope (control: checksummed)'] = await flipAll(s3, async () => JSON.stringify((await st.readRecord(s3, 'study', 'r7-envelope', 'r7.kind')).data), ref3);
  }
  console.log(JSON.stringify(out, null, 1));
  if (process.argv.includes('--write')) {
    const dir = join(HERE, '..', 'results'); mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'resilience-integrity.json'), `${JSON.stringify({ generatedAt: new Date().toISOString(), node: process.version, results: out }, null, 1)}\n`);
    writeFileSync(join(dir, 'resilience-integrity.md'), [
      '# Agent 7: single-bit-flip integrity check of persisted records (C-14 corrupted records)', '',
      `Generated ${new Date().toISOString()} by \`node benchmarks/agent7/resilience/integrity.ts --write\` (Node ${process.version}, synthetic records, in-memory store).`, '',
      'Every byte of the stored record had its lowest bit flipped once and the record was loaded through the owner\'s public loader. **ALTERED** = corrupted content accepted without detection.', '',
      '| Record | Bytes | Refused | Identical | ALTERED (silent) |', '|---|---:|---:|---:|---:|',
      ...Object.entries(out).map(([k, v]) => { const r = v as Record<string, number>; const refused = Object.entries(r).filter(([x]) => x.startsWith('refused')).reduce((a, [, n]) => a + n, 0); return `| ${k} | ${r.bytes} | ${refused} | ${r.identical ?? 0} | **${r.ALTERED ?? 0}** (${(((r.ALTERED ?? 0) / r.bytes!) * 100).toFixed(1)} %) |`; }), '',
          'A record refused as corrupt is the designed recovery path (the owner reports it; nothing garbled is used). ALTERED records reach the user or the learning model silently. Whether the production PrivateStore (Agent 1, not yet implemented on its branch) adds its own integrity check is unknown.', '',
    ].join('\n'));
  }
}

await main();
