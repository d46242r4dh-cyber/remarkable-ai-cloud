// Agent 7 probe: Agent 4 study code (flashcards, dedupe, revision planner, learning memory, exams), READ-ONLY.
// In-memory PrivateStore mock from the same checkout. Synthetic data only.

import type { Scenario } from '../scenarios/model.ts';
import { importFrom } from './index.ts';

// deno-lint-ignore no-explicit-any
type M = Record<string, any>;

const NOW = '2026-12-14T10:00:00Z';

export async function a4Probes(root: string): Promise<Scenario[]> {
  const st = await importFrom<M>(root, 'src/study/index.ts');
  const mem = await importFrom<M>(root, 'tests/mocks/memoryStore.ts');
  for (const n of ['createDeck', 'consolidateDuplicates', 'planRevision', 'createLearningMemory', 'fixedClock', 'utcDay', 'buildExam', 'createQuestionBank', 'saveDeck', 'loadDeck']) {
    if (typeof st[n] !== 'function') throw new Error(`a4 export missing: ${n}`);
  }
  const today = st.utcDay(new Date(NOW));
  const deckOf = (n: number): M => {
    const d = st.createDeck();
    let added = 0;
    for (let i = 0; added < n && i < n * 3; i++) {
      const r = d.add({ kind: 'qa', front: `Question ${i} about item${i} and value${i * 7}`, back: `answer ${i}`, source: 'notes', topicId: `math.t${i % 40}` }, today);
      if (r.status === 'added') added++;
    }
    return d;
  };
  return [
    {
      id: 'p-a4-deck-build', title: 'A4 deck.add (near-duplicate check per add)', kind: 'probe',
      sizes: [100, 500, 2000], sizeUnit: 'cards added', iterations: 3,
      setup(n) { return () => deckOf(n).due(today + 400, { limit: 200 }).length; },
    },
    {
      id: 'p-a4-review-due', title: 'A4 review 200 cards then due(limit 200)', kind: 'probe',
      sizes: [100, 500, 2000], sizeUnit: 'cards in deck', iterations: 5,
      setup(n) {
        return () => {
          const d = deckOf(n);
          const due = d.due(today, { limit: 200 });
          for (const c of due) d.review(c.id, 'good', today);
          return d.due(today + 3, { limit: 200 }).length;
        };
      },
    },
    {
      id: 'p-a4-dedupe', title: 'A4 consolidateDuplicates (pairwise similarity)', kind: 'probe',
      sizes: [100, 500, 2000], sizeUnit: 'cards in deck', iterations: 3,
      setup(n) { const d = deckOf(n); return () => JSON.stringify(st.consolidateDuplicates(d, { max: 200 })).length; },
    },
    {
      id: 'p-a4-deck-persist', title: 'A4 saveDeck + loadDeck round trip (whole-record rewrite)', kind: 'probe',
      sizes: [100, 500, 2000], sizeUnit: 'cards in deck', iterations: 5,
      async setup(n) {
        const d = deckOf(n);
        const store = mem.createMemoryStore();
        return async () => { await st.saveDeck(store, 'scope-a', d); const back = await st.loadDeck(store, 'scope-a'); const raw = await store.get('study', (await store.keys('study'))[0]); return { bytes: raw?.byteLength ?? back.due(today + 999).length }; };
      },
    },
    {
      id: 'p-a4-revision-plan', title: 'A4 planRevision exam countdown (60 days)', kind: 'probe',
      sizes: [4, 40], sizeUnit: 'topics', iterations: 10,
      setup(n) {
        const topics = Array.from({ length: n }, (_, i) => ({ topicId: `math.t${i}`, subject: 'mathematics', title: `t${i}`, mastery: (i % 10) / 10, evidence: 'sufficient', weakness: ((i * 3) % 10) / 10 }));
        return () => JSON.stringify(st.planRevision(topics, [], { kind: 'exam-countdown', today, examDay: today + 60, minutesPerDay: 480, maxBlocksPerDay: 12 })).length;
      },
    },
    {
      id: 'p-a4-memory-record', title: 'A4 learning memory: 50 records appended to a prefilled scope (whole-scope rewrite)', kind: 'probe',
      sizes: [100, 1000, 2000], sizeUnit: 'events already in scope (cap 2000)', iterations: 3,
      async setup(n) {
        const ev = (i: number): M => ({ topicId: `math.t${i % 50}`, subject: 'mathematics', activity: 'practice', outcome: i % 3 === 0 ? 'incorrect' : 'correct', mistake: i % 3 === 0 ? 'conceptual' : undefined, at: new Date(Date.parse(NOW) - (n + 60 - i) * 60_000).toISOString().replace(/\.\d{3}Z$/, 'Z') });
        const clock = st.fixedClock(NOW);
        const store = mem.createMemoryStore();
        const m = st.createLearningMemory(store, clock);
        await m.enable();
        for (let i = 0; i < n; i++) { const r = await m.record('scope-a', clean(ev(i))); if (i === 0 && r !== 'recorded' && typeof r === 'string' && r !== 'ok') throw new Error(`record refused: ${r}`); }
        let k = n;
        return async () => { for (let i = 0; i < 50; i++) await m.record('scope-a', clean(ev(k++))); const raw = await store.get('learning-memory', (await store.keys('learning-memory')).find((x: string) => x.startsWith('scope.')) ?? 'scope.scope-a'); return { bytes: raw?.byteLength ?? 0 }; };
      },
    },
    {
      id: 'p-a4-memory-disabled', title: 'A4 learning memory disabled: 50 record calls (expect zero writes)', kind: 'probe',
      sizes: [50], sizeUnit: 'record calls', iterations: 5,
      async setup(n) {
        const store = mem.createMemoryStore();
        const m = st.createLearningMemory(store, st.fixedClock(NOW));
        return async () => {
          for (let i = 0; i < n; i++) await m.record('scope-a', { topicId: 'math.t1', subject: 'mathematics', activity: 'practice', outcome: 'correct', at: '2026-12-14T09:00:00Z' });
          const keys = await store.keys('learning-memory');
          if (keys.length !== 0) throw new Error(`memory disabled but ${keys.length} keys written`);
          return 0;
        };
      },
    },
    {
      id: 'p-a4-exam-build', title: 'A4 buildExam from a cloned synthetic bank (single topic worst case)', kind: 'probe',
      sizes: [500, 5000], sizeUnit: 'bank questions', iterations: 5,
      setup(n) {
        const base = st.SYNTHETIC_QUESTIONS as M[];
        const qs = Array.from({ length: n }, (_, i) => ({ ...base[i % base.length], id: `q-${i}`, topicId: base[0]!.topicId }));
        const bank = st.createQuestionBank(qs);
        return () => JSON.stringify(st.buildExam(bank, { count: 100, seed: 's' })).length;
      },
    },
  ];
}

function clean(e: M): M { const o: M = {}; for (const [k, v] of Object.entries(e)) if (v !== undefined) o[k] = v; return o; }
