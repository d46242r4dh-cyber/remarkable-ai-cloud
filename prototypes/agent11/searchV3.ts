// EXPERIMENTAL — Agent 11 isolated research prototype for F06 v3 (F11.3 PART B): resource-efficient search service.
// NOT production code. Synthetic data only. Wraps F11.2 `SearchIndexV2` (preserved) with:
//   * caller permissions: results only from notebooks the caller may see (opt-in ∩ permission); never names others;
//   * a configurable memory budget (bytes → posting budget, from the F11.2 cloud measurement ≈ 100 B/posting);
//   * a bounded LRU query cache keyed by index generation (mutations invalidate implicitly);
//   * formula-equivalence search (`fq:`/`fe:` signatures from formulaEquivalence.ts);
//   * notebook movement (folder move = no re-index; identity change = atomic re-key) and deletion with tombstones;
//   * restart recovery: snapshot (records + opt-ins, digest) + append-only journal (per-entry checksum),
//     replayed in order; a corrupt snapshot fails CLOSED (empty index, rebuild required); a torn journal tail
//     is discarded and reported;
//   * interruptible rebuilds into a SHADOW index, resumable from a checkpoint, swapped only on completion;
//   * source citations and stale-index detection.
// Persistence is by strings handed to the caller (the storage owner, Agent 1); this module touches no files.

import { compareStrings, fail, fnv1a, isOpaqueId } from './common.ts';
import { type Filters, type Hit2, type QueryMode, type Record2, SearchIndexV2, SEARCH2_LIMITS } from './searchV2.ts';
import { formulaQueryTerms, formulaSignatures } from './formulaEquivalence.ts';

/**
 * Bytes of heap per posting, conservative. F11.2 [M-cloud]: ≈ 98 B; Agent 7 P7.2 [M-cloud]: ≈ 80 B and
 * `estimateBytes` ≈ 2× low; F11.3 v3 with formula signatures [M-cloud]: 113–118 B (59.1 MB / 524,216 postings
 * overshot a 50 MiB budget at 100 B). 120 B keeps the budget an upper bound. Not a Windows measurement.
 */
export const BYTES_PER_POSTING_MEASURED = 120;
/** Default budget follows Agent 7 J-1 (≤ 50 MB for the in-memory index, ≈ 3,700 pages); beyond it → disk-backed design. */
export const DEFAULT_BUDGET_BYTES = 50 * (1 << 20);
export const SEARCH3_LIMITS = Object.freeze({ minBudgetBytes: 1 << 20, maxBudgetBytes: 600 * (1 << 20), cacheEntries: 64, journalMax: 50_000, tombstones: 10_000 });

export interface SearchPermission { readonly principal: string; readonly notebooks: readonly string[] }
export type Mode3 = QueryMode | 'formula-equivalent';
export interface Hit3 extends Hit2 { readonly citation: string }

type JournalOp = { readonly op: 'optIn' | 'optOut'; readonly notebook: string } | { readonly op: 'upsert'; readonly record: Record2 }
  | { readonly op: 'remove'; readonly notebook: string; readonly pageKey: string } | { readonly op: 'rekey'; readonly from: string; readonly to: string };
export interface RecoveryReport { readonly snapshotOk: boolean; readonly replayed: number; readonly discarded: number; readonly rebuildRequired: boolean }
export interface RebuildCheckpoint { readonly rebuildId: string; readonly cursor: number; readonly total: number }

export function citation(h: Hit2): string {
  const p = h.provenance;
  return `notebook ${p.notebook}, page ${p.pageIndex + 1}, block ${p.block}, ${p.date} (${p.source}; snapshot ${p.snapshot})`;
}

export class SearchServiceV3 {
  private index: SearchIndexV2;
  private readonly budgetBytes: number;
  private readonly cache = new Map<string, Hit3[]>();
  private cacheHits = 0;
  private cacheMisses = 0;
  private journal: string[] = [];
  private seq = 0;
  private readonly tombstones: string[] = [];
  private shadow: { readonly id: string; readonly index: SearchIndexV2; readonly source: readonly Record2[]; cursor: number } | null = null;

  constructor(opts: { readonly memoryBudgetBytes?: number } = {}) {
    const b = opts.memoryBudgetBytes ?? DEFAULT_BUDGET_BYTES;
    if (!Number.isSafeInteger(b) || b < SEARCH3_LIMITS.minBudgetBytes || b > SEARCH3_LIMITS.maxBudgetBytes) fail('INVALID_INPUT', 'memory budget must be 1 MiB..600 MiB');
    this.budgetBytes = b;
    this.index = this.newIndex();
  }

  private newIndex(): SearchIndexV2 {
    return new SearchIndexV2({ maxPostings: Math.min(SEARCH2_LIMITS.maxPostings, Math.floor(this.budgetBytes / BYTES_PER_POSTING_MEASURED)), extraMathTerms: formulaSignatures });
  }

  private log(op: JournalOp): void {
    const body = JSON.stringify({ seq: ++this.seq, ...op });
    this.journal.push(`${fnv1a(body)} ${body}`);
    if (this.journal.length > SEARCH3_LIMITS.journalMax) fail('JOURNAL_FULL', 'compact with snapshot() before continuing');
  }

  // ---- writes (journaled) ----
  optIn(notebook: string): void { this.index.optIn(notebook); this.log({ op: 'optIn', notebook }); }
  /** Deletion of a notebook from search: entries removed now, opt-in withdrawn, tombstone kept (content-free). */
  deleteNotebook(notebook: string): number {
    const n = this.index.optOut(notebook);
    this.tombstones.push(`nb:${fnv1a(notebook)}`);
    if (this.tombstones.length > SEARCH3_LIMITS.tombstones) this.tombstones.shift();
    this.log({ op: 'optOut', notebook });
    this.cache.clear();
    return n;
  }
  upsert(r: Record2): 'added' | 'updated' | 'unchanged' {
    const res = this.index.upsert(r);
    if (res !== 'unchanged') this.log({ op: 'upsert', record: r });
    return res;
  }
  removePage(notebook: string, pageKey: string): boolean { const ok = this.index.removePage(notebook, pageKey); if (ok) this.log({ op: 'remove', notebook, pageKey }); return ok; }

  /** A folder move keeps the notebook's identity: nothing to re-index (folders are not indexed). */
  moveToFolder(_notebook: string, _folderRef: string): 'no-reindex-needed' { return 'no-reindex-needed'; }

  /**
   * Identity change (e.g. a notebook re-imported under a new key): atomic re-key of every page and of the
   * opt-in. Permissions naming the old key are NOT transferred (fail closed: the owner re-grants).
   */
  rekeyNotebook(from: string, to: string): number {
    if (!isOpaqueId(from) || !isOpaqueId(to) || from === to) fail('INVALID_INPUT', 'two distinct opaque keys required');
    if (!this.index.isOptedIn(from)) fail('NOT_OPTED_IN', 'source notebook is not opted in');
    if (this.index.isOptedIn(to) || this.index.records(to).length > 0) fail('CONFLICT', 'target key already in use');
    const records = this.index.records(from);
    const trial = this.newIndex();                  // all-or-nothing: build the result first
    for (const n of this.index.optedInNotebooks()) if (n !== from) trial.optIn(n);
    trial.optIn(to);
    for (const r of this.index.records()) trial.upsert(r.notebook === from ? { ...r, notebook: to } : r);
    this.index = trial;
    this.log({ op: 'rekey', from, to });
    this.cache.clear();
    return records.length;
  }

  // ---- queries ----
  search(query: string, filters: Omit<Filters, 'notebooks'> & { readonly notebooks?: readonly string[] }, perm: SearchPermission, mode: Mode3 = 'keyword'): Hit3[] {
    if (!isOpaqueId(perm.principal) || !perm.notebooks.every((n) => isOpaqueId(n))) fail('INVALID_PERMISSION', 'permission must name opaque notebooks');
    const permitted = new Set(perm.notebooks);
    const scope = (filters.notebooks ?? perm.notebooks).filter((n) => permitted.has(n)).sort(compareStrings);
    const f: Filters = { ...filters, notebooks: scope };
    const cacheKey = JSON.stringify([this.index.generation, mode, query, f]);
    const cached = this.cache.get(cacheKey);
    if (cached !== undefined) { this.cacheHits++; this.cache.delete(cacheKey); this.cache.set(cacheKey, cached); return [...cached]; }
    this.cacheMisses++;
    let hits: Hit2[];
    if (mode === 'formula-equivalent') {
      const terms = formulaQueryTerms(query);
      hits = terms.length === 0 ? [] : this.index.search(terms.join(' '), f, 'raw');
    } else hits = this.index.search(query, f, mode);
    const out = hits.map((h) => ({ ...h, citation: citation(h) }));
    for (const h of out) if (!permitted.has(h.provenance.notebook)) fail('SCOPE_VIOLATION', 'hit outside permission'); // defence in depth
    this.cache.set(cacheKey, [...out]);
    while (this.cache.size > SEARCH3_LIMITS.cacheEntries) this.cache.delete(this.cache.keys().next().value!);
    return out;
  }

  /** True when the indexed page version differs from the live snapshot (index must be refreshed before use). */
  isStale(notebook: string, pageKey: string, liveSnapshot: string): boolean { return this.index.indexedSnapshot(notebook, pageKey) !== liveSnapshot; }

  stats(): { readonly records: number; readonly postings: number; readonly budgetPostings: number; readonly pressure: number; readonly cacheEntries: number; readonly cacheHits: number; readonly cacheMisses: number; readonly journalEntries: number } {
    const s = this.index.stats();
    const budget = Math.min(SEARCH2_LIMITS.maxPostings, Math.floor(this.budgetBytes / BYTES_PER_POSTING_MEASURED));
    return { records: s.records, postings: s.postings, budgetPostings: budget, pressure: Math.round((s.postings / budget) * 1000) / 1000, cacheEntries: this.cache.size, cacheHits: this.cacheHits, cacheMisses: this.cacheMisses, journalEntries: this.journal.length };
  }

  // ---- persistence: snapshot + journal (strings for the storage owner) ----
  /** Compacts: returns a snapshot of records and opt-ins and empties the journal. */
  snapshot(): string {
    const body = JSON.stringify({ v: 1, seq: this.seq, optIns: this.index.optedInNotebooks(), records: this.index.records() });
    this.journal = [];
    return `${fnv1a(body)} ${body}`;
  }
  journalEntries(): readonly string[] { return [...this.journal]; }

  /**
   * Restart recovery. Snapshot digest wrong or shape invalid → empty index, `rebuildRequired` (fail closed:
   * never serve a partially trusted index). Journal entries are replayed while checksum and sequence are
   * valid; the first bad entry and everything after it is discarded (torn write) and counted.
   */
  static recover(snapshot: string | null, journal: readonly string[], opts: { readonly memoryBudgetBytes?: number } = {}): { readonly service: SearchServiceV3; readonly report: RecoveryReport } {
    const svc = new SearchServiceV3(opts);
    let snapshotOk = snapshot === null;
    if (snapshot !== null) {
      try {
        const i = snapshot.indexOf(' ');
        const digest = snapshot.slice(0, i), body = snapshot.slice(i + 1);
        if (i <= 0 || fnv1a(body) !== digest) throw new Error('digest');
        const b = JSON.parse(body) as { v: number; seq: number; optIns: string[]; records: Record2[] };
        if (b.v !== 1 || !Array.isArray(b.optIns) || !Array.isArray(b.records) || !Number.isSafeInteger(b.seq)) throw new Error('shape');
        for (const n of b.optIns) svc.index.optIn(n);
        for (const r of b.records) svc.index.upsert(r);
        svc.seq = b.seq; snapshotOk = true;
      } catch {
        return { service: new SearchServiceV3(opts), report: { snapshotOk: false, replayed: 0, discarded: journal.length, rebuildRequired: true } };
      }
    }
    let replayed = 0;
    for (let k = 0; k < journal.length; k++) {
      const line = journal[k]!;
      const i = line.indexOf(' ');
      let op: (JournalOp & { seq: number }) | null = null;
      try { if (i > 0 && fnv1a(line.slice(i + 1)) === line.slice(0, i)) op = JSON.parse(line.slice(i + 1)) as JournalOp & { seq: number }; } catch { op = null; }
      if (op === null || op.seq !== svc.seq + 1) return { service: svc, report: { snapshotOk, replayed, discarded: journal.length - k, rebuildRequired: false } };
      try {
        if (op.op === 'optIn') svc.index.optIn(op.notebook);
        else if (op.op === 'optOut') svc.index.optOut(op.notebook);
        else if (op.op === 'upsert') svc.index.upsert(op.record);
        else if (op.op === 'remove') svc.index.removePage(op.notebook, op.pageKey);
        else { svc.seq = op.seq - 1; svc.rekeyNotebook(op.from, op.to); svc.journal.pop(); }
      } catch {
        return { service: svc, report: { snapshotOk, replayed, discarded: journal.length - k, rebuildRequired: true } };
      }
      svc.seq = op.seq; svc.journal.push(line); replayed++;
    }
    return { service: svc, report: { snapshotOk, replayed, discarded: 0, rebuildRequired: false } };
  }

  // ---- interruptible rebuild into a shadow index ----
  /** Starts a rebuild from authoritative records. The live index keeps serving until `commit`. */
  startRebuild(source: readonly Record2[]): RebuildCheckpoint {
    const id = `rb-${fnv1a(`${this.seq}|${source.length}|${this.index.generation}`)}`;
    const shadow = this.newIndex();
    for (const n of this.index.optedInNotebooks()) shadow.optIn(n);
    this.shadow = { id, index: shadow, source: [...source], cursor: 0 };
    return { rebuildId: id, cursor: 0, total: source.length };
  }
  /** Processes up to `batch` records; an exception or abandonment leaves the live index untouched. */
  stepRebuild(batch: number): RebuildCheckpoint {
    const s = this.shadow;
    if (s === null) fail('NO_REBUILD', 'no rebuild in progress');
    const end = Math.min(s.source.length, s.cursor + Math.max(1, batch));
    for (; s.cursor < end; s.cursor++) { const r = s.source[s.cursor]!; if (s.index.isOptedIn(r.notebook)) s.index.upsert(r); }
    return { rebuildId: s.id, cursor: s.cursor, total: s.source.length };
  }
  /**
   * Resume after a restart. The shadow index is memory-only, so resuming deterministically re-applies the
   * first `cursor` records of the same source (validated against the checkpoint) and continues from there.
   */
  resumeRebuild(source: readonly Record2[], cp: RebuildCheckpoint): RebuildCheckpoint {
    if (cp.total !== source.length || !Number.isSafeInteger(cp.cursor) || cp.cursor < 0 || cp.cursor > source.length) fail('INVALID_CHECKPOINT', 'checkpoint does not match the source');
    const started = this.startRebuild(source);
    return cp.cursor === 0 ? started : this.stepRebuild(cp.cursor);
  }
  /** Swaps the shadow in and returns a fresh snapshot (the journal restarts from it), so durability holds. */
  commitRebuild(): { readonly records: number; readonly snapshot: string } {
    const s = this.shadow;
    if (s === null || s.cursor < s.source.length) fail('REBUILD_INCOMPLETE', 'rebuild has not processed every record');
    this.index = s.index; this.shadow = null; this.cache.clear();
    return { records: this.index.stats().records, snapshot: this.snapshot() };
  }
  rebuildInProgress(): boolean { return this.shadow !== null; }
  abandonRebuild(): void { this.shadow = null; }
}
