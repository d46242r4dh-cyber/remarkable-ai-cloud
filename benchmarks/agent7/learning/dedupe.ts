// Agent 7 P7.2 Part G: isolated alternatives to Agent 4's consolidateDuplicates (research models; Agent 4 owns the code).
// Both alternatives keep Agent 4's semantics BY CONSTRUCTION: same id-ordered greedy loop, same `gone` set, same
// keep rule (longer history), same deck.merge, and the final decision is still Agent 4's own isDuplicate(a, b).
// They differ only in which pairs reach isDuplicate:
//   cached   every pair, but token sets computed once per card (Agent 4 re-tokenizes both texts for every pair)
//   prefix   only pairs that can reach front Jaccard ≥ 0.85: an EXACT prefix filter (PPJoin rule): two sets with
//            J(x, y) ≥ t share at least one token among the first |x| − ⌈t·|x|⌉ + 1 tokens of x under one global
//            token order. Cards whose front has NO tokens are all candidates of each other (J(∅, ∅) = 1).
//
//   node benchmarks/agent7/learning/dedupe.ts --a4=<checkout> [--write]

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const TAG = ((t) => { if (t !== undefined && !/^[a-z0-9-]{1,32}$/.test(t)) throw new Error('invalid --tag'); return t ? `-${t}` : ''; })(process.argv.find((a) => a.startsWith('--tag='))?.slice(6));

type M = Record<string, any>;
const FRONT_T = 0.85;

export function candidatesPrefix(cards: readonly M[], tokens: (s: string) => string[]): Map<number, number[]> {
  const sets = cards.map((c) => [...new Set(tokens(c.front))]);
  const freq = new Map<string, number>();
  for (const s of sets) for (const t of s) freq.set(t, (freq.get(t) ?? 0) + 1);
  const order = (a: string, b: string): number => (freq.get(a)! - freq.get(b)!) || (a < b ? -1 : a > b ? 1 : 0); // rare tokens first
  const index = new Map<string, number[]>();
  const empty: number[] = [];
  const out = new Map<number, number[]>();
  sets.forEach((s, i) => {
    if (s.length === 0) { empty.push(i); return; }
    s.sort(order);
    const prefix = s.length - Math.ceil(FRONT_T * s.length) + 1;
    for (let k = 0; k < prefix; k++) { const l = index.get(s[k]!); if (l === undefined) index.set(s[k]!, [i]); else l.push(i); }
  });
  for (const posting of index.values()) for (let x = 0; x < posting.length; x++) for (let y = x + 1; y < posting.length; y++) {
    const a = Math.min(posting[x]!, posting[y]!), b = Math.max(posting[x]!, posting[y]!);
    const l = out.get(a); if (l === undefined) out.set(a, [b]); else l.push(b);
  }
  for (let x = 0; x < empty.length; x++) for (let y = x + 1; y < empty.length; y++) { const l = out.get(empty[x]!); if (l === undefined) out.set(empty[x]!, [empty[y]!]); else l.push(empty[y]!); }
  for (const [k, v] of out) out.set(k, [...new Set(v)].sort((p, q) => p - q));
  return out;
}

/** Agent 4's loop with a candidate list per card (null = every later card). */
export function consolidate(st: M, deck: M, cand: Map<number, number[]> | null, dup: (a: M, b: M) => boolean, max = 200): { merged: { kept: string; removed: string }[]; remaining: number; pairsChecked: number } {
  const merged: { kept: string; removed: string }[] = [];
  const cards = [...deck.cards()].sort((a: M, b: M) => (a.id < b.id ? -1 : 1));
  const gone = new Set<string>();
  let pairs = 0;
  for (let i = 0; i < cards.length && merged.length < max; i++) {
    const a = cards[i]!;
    if (gone.has(a.id)) continue;
    const js = cand === null ? null : cand.get(i) ?? [];
    const n = js === null ? cards.length - i - 1 : js.length;
    for (let k = 0; k < n && merged.length < max; k++) {
      const j = js === null ? i + 1 + k : js[k]!;
      const b = cards[j]!;
      if (gone.has(b.id) || a.kind !== b.kind) continue;
      pairs++;
      if (!dup(a, b)) continue;
      const current = deck.get(a.id)!;
      const keep = current.history.length >= b.history.length ? current.id : b.id;
      const removed = keep === a.id ? b.id : a.id;
      deck.merge(keep, removed);
      merged.push({ kept: keep, removed });
      gone.add(removed);
      if (removed === a.id) break;
    }
  }
  void st;
  return { merged, remaining: deck.size, pairsChecked: pairs };
}

async function main(): Promise<void> {
  const root = process.argv.find((a) => a.startsWith('--a4='))?.slice(5);
  if (root === undefined) throw new Error('--a4=<checkout> required');
  const st = await import(pathToFileURL(join(root, 'src/study/index.ts')).href) as M;
  const today = st.utcDay(new Date('2026-12-15T10:00:00Z'));
  // Deck with near-duplicates: every 10th card rewords card k−5 (front +1 token → Jaccard 6/7 ≈ 0.857, just above 0.85;
  // back case-changed → 1.0) (added via createDeck(initial)
  // so deck.add's own duplicate rejection does not remove them first).
  const build = (n: number): M => {
    const base = st.createDeck();
    let added = 0;
    for (let i = 0; added < n && i < n * 3; i++) {
      const r = base.add({ kind: 'qa', front: `Question ${i} about item${i} and value${i * 7} in topic${i % 40}`, back: `answer ${i} because rule${i % 13}`, source: 'notes', topicId: `math.t${i % 40}` }, today);
      if (r.status === 'added') added++;
    }
    const cards = base.cards().map((c: M, k: number) => (k % 10 === 9 ? { ...c, front: `${base.cards()[k - 5].front} indeed ?`, back: base.cards()[k - 5].back.toUpperCase() } : c));
    return st.createDeck(cards);
  };
  const tokens = (await import(pathToFileURL(join(root, 'src/study/text.ts')).href) as M).tokens as (s: string) => string[]; // A4's exact tokenizer (not re-exported)
  const cache = new Map<string, Set<string>>();
  const tok = (s: string): Set<string> => { let v = cache.get(s); if (v === undefined) { v = new Set(tokens(s)); cache.set(s, v); } return v; };
  const jac = (a: Set<string>, b: Set<string>): number => { if (a.size === 0 && b.size === 0) return 1; let x = 0; for (const t of a) if (b.has(t)) x++; return x / (a.size + b.size - x); };
  const dupCached = (a: M, b: M): boolean => a.id === b.id || (jac(tok(a.front), tok(b.front)) >= 0.85 && jac(tok(a.back), tok(b.back)) >= 0.8);
  const rows: M[] = [];
  for (const n of [100, 500, 2000]) {
    const time = (f: () => M): { ms: number; r: M } => { const s = performance.now(); const r = f(); return { ms: Math.round((performance.now() - s) * 10) / 10, r }; };
    const a4 = time(() => { const d = build(n); return { ...st.consolidateDuplicates(d, { max: 200 }), size: d.size }; });
    const ref = time(() => consolidate(st, build(n), null, st.isDuplicate));
    cache.clear();
    const cached = time(() => consolidate(st, build(n), null, dupCached));
    cache.clear();
    const prefix = time(() => { const d = build(n); const cards = [...d.cards()].sort((a: M, b: M) => (a.id < b.id ? -1 : 1)); return consolidate(st, d, candidatesPrefix(cards, tokens), st.isDuplicate); });
    const sizeStore = { m: new Map<string, Uint8Array>(), async get(_n: string, k: string) { return this.m.get(k) ?? null; }, async put(_n: string, k: string, v: Uint8Array) { this.m.set(k, v); }, async putIfAbsent() { return false; }, async delete() {}, async keys() { return []; } };
    const deckRecordBytes = typeof st.saveDeck === 'function' ? (await st.saveDeck(sizeStore, 'nb-synthetic', build(n)), [...sizeStore.m.values()][0]!.byteLength) : null;
    const same = (x: M): boolean => JSON.stringify(x.merged) === JSON.stringify(a4.r.merged);
    rows.push({ cards: n, deckRecordBytes, merges: a4.r.merged.length, a4ConsolidateMs: a4.ms, agent7LoopWithA4IsDuplicateMs: ref.ms, cachedTokensMs: cached.ms, prefixFilterMs: prefix.ms, pairsChecked: { all: ref.r.pairsChecked, prefix: prefix.r.pairsChecked }, identicalMerges: { loop: same(ref.r), cached: same(cached.r), prefix: same(prefix.r) } });
    console.log(JSON.stringify(rows[rows.length - 1]));
  }
  if (process.argv.includes('--write')) {
    const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'results'); mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `a4-dedupe${TAG}.json`), `${JSON.stringify({ generatedAt: new Date().toISOString(), node: process.version, rows }, null, 1)}\n`);
    writeFileSync(join(dir, `a4-dedupe${TAG}.md`), ['# Agent 7 P7.2 Part G: duplicate-detection alternatives vs Agent 4 consolidateDuplicates', '',
      `Generated ${new Date().toISOString()} by \`node benchmarks/agent7/learning/dedupe.ts --a4=<checkout> --write\` (cloud). Deck: synthetic, every 10th card rewords card k−5 with front Jaccard 6/7 ≈ 0.857 (just above the 0.85 threshold). Times include building the deck.`, '',
      '| Cards | Deck record bytes | Merges | A4 consolidateDuplicates ms | Same loop, A4 isDuplicate ms | Cached token sets ms | Exact prefix filter ms | Pairs checked (all / prefix) | Merges identical to A4 (loop / cached / prefix) |', '|---:|---:|---:|---:|---:|---:|---:|---|---|',
      ...rows.map((r) => `| ${r.cards} | ${r.deckRecordBytes} | ${r.merges} | ${r.a4ConsolidateMs} | ${r.agent7LoopWithA4IsDuplicateMs} | ${r.cachedTokensMs} | ${r.prefixFilterMs} | ${r.pairsChecked.all} / ${r.pairsChecked.prefix} | ${r.identicalMerges.loop} / ${r.identicalMerges.cached} / ${r.identicalMerges.prefix} |`), ''].join('\n'));
  }
}

if (import.meta.main) await main();
