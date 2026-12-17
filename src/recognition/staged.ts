// Staged, sequential recognition (Agent 2, P1f section I). Synthetic-ready interfaces; no
// streaming claim, no model execution.
//
// - Per-page fingerprints bind exactly what a provider reads (strokes and/or image bytes, page
//   geometry, notebook and page index) plus the recognizer's identity and options. A page without
//   the input its provider reads has no fingerprint and is never cached.
// - The cache is bounded (entries and characters), in memory only (no competing storage), and
//   invalidated explicitly per notebook, on a recognizer change and whenever the processing scope
//   changes (lock or unlock).
// - A cached result is MARKED (`cached: true`). The activation engine never establishes or extends
//   a baseline from a batch containing a cached page (engine.ts coverage(); S6-D01d): the cache can
//   never replace full recognition for a new unlock baseline. Baseline passes do not consult it.
// - The executor is sequential with a bounded queue. Pages beyond the bound are DEFERRED and
//   reported (never silently dropped); any deferred, failed or cancelled page makes the run
//   incomplete. Changed pages are recognized before unchanged ones, so a fresh command (a LOCK AI
//   included) is never queued behind cache hits. Command detection happens later, on every
//   recognized result, cached or not: the cache never removes a lock candidate.
import type { NotebookPage, RecognitionResult } from '../contracts/index.ts';
import { sha256, sha256Hex } from '../activation/sha256.ts';
import type { RecognitionProvider } from './provider.ts';
import type { RecognitionFailure, RecognitionOptions } from './recognize.ts';
import { recognizePage } from './recognize.ts';

/** Identity of the recognizer configuration a cached result belongs to. */
export function recognizerIdentity(provider: RecognitionProvider, options: RecognitionOptions = {}, version = ''): string {
  const i = provider.info;
  return JSON.stringify([i.name, i.input, i.mock, i.local, version, options.lowConfidence ?? null, options.maxBlocks ?? null, options.maxBlockChars ?? null]);
}

/** Fingerprint of one page for one recognizer identity, or null when the page cannot be cached. */
export function pageFingerprint(page: NotebookPage, identity: string, input: 'fixture' | 'image' | 'strokes'): string | null {
  const needsStrokes = input === 'strokes' || input === 'fixture';
  const needsImage = input === 'image';
  if (needsStrokes && page.strokes === undefined) return null;
  if (needsImage && page.image === undefined) return null;
  const parts = [identity, String(page.notebook), page.pageIndex, page.width, page.height,
    page.strokes === undefined ? null : JSON.stringify(page.strokes.map((s) => s.points.map((p) => [p.x, p.y, p.pressure ?? null]))),
    page.image === undefined ? null : Array.from(sha256(page.image), (b) => b.toString(16).padStart(2, '0')).join('')];
  return sha256Hex(JSON.stringify(parts));
}

export interface RecognitionCacheLimits { readonly maxEntries: number; readonly maxChars: number }
export const DEFAULT_CACHE_LIMITS: RecognitionCacheLimits = Object.freeze({ maxEntries: 256, maxChars: 2_000_000 });

export interface RecognitionCache {
  get(fp: string, scope: string): RecognitionResult | null;
  put(fp: string, scope: string, notebook: string, result: RecognitionResult): void;
  invalidate(notebook: string): void;
  clear(): void;
  readonly size: number;
  readonly chars: number;
}

export function createRecognitionCache(limits: Partial<RecognitionCacheLimits> = {}): RecognitionCache {
  const maxEntries = Math.max(0, Math.floor(limits.maxEntries ?? DEFAULT_CACHE_LIMITS.maxEntries));
  const maxChars = Math.max(0, Math.floor(limits.maxChars ?? DEFAULT_CACHE_LIMITS.maxChars));
  const entries = new Map<string, { notebook: string; result: RecognitionResult; chars: number }>();
  let chars = 0;
  let boundScope: string | null = null;
  const sizeOf = (r: RecognitionResult) => r.blocks.reduce((n, b) => n + b.content.length, 0);
  function drop(fp: string) { const e = entries.get(fp); if (e) { chars -= e.chars; entries.delete(fp); } }
  function bind(scope: string) { if (boundScope !== scope) { entries.clear(); chars = 0; boundScope = scope; } }
  return {
    get(fp, scope) {
      bind(scope);
      const e = entries.get(fp);
      if (e === undefined) return null;
      entries.delete(fp); entries.set(fp, e); // most recently used last
      return e.result;
    },
    put(fp, scope, notebook, result) {
      bind(scope);
      const c = sizeOf(result);
      drop(fp);
      if (c > maxChars || maxEntries === 0) return; // too large to cache: simply not cached
      entries.set(fp, { notebook, result, chars: c }); chars += c;
      while (entries.size > maxEntries || chars > maxChars) drop(entries.keys().next().value!);
    },
    invalidate(notebook) { for (const [fp, e] of entries) if (e.notebook === notebook) drop(fp); },
    clear() { entries.clear(); chars = 0; },
    get size() { return entries.size; },
    get chars() { return chars; },
  };
}

export interface StagedPage {
  readonly page: NotebookPage;
  readonly result: RecognitionResult;
  /** True when served from the cache (never usable for a baseline). */
  readonly cached: boolean;
}
export interface StagedRun {
  /** Recognized pages in page order. */
  readonly pages: readonly StagedPage[];
  readonly failures: readonly { readonly pageIndex: number; readonly reason: RecognitionFailure }[];
  /** Pages not attempted in this run (queue bound or stop); the caller must recognize them later. */
  readonly deferred: readonly number[];
  /** Why the run stopped early, if it did. */
  readonly stopped: 'cancelled' | 'scope-changed' | null;
  /** True only when every page was recognized; cached pages still count as recognized here. */
  readonly complete: boolean;
}
export interface StagedOptions {
  /** 'baseline' never reads or uses the cache. */
  readonly mode: 'baseline' | 'incremental';
  readonly cache?: RecognitionCache;
  /** Opaque processing scope (for example the lock scope); a change invalidates the cache. */
  readonly scope: string;
  /** At most this many pages are recognized per run; the rest are deferred (default 500). */
  readonly maxPages?: number;
  readonly recognition?: RecognitionOptions;
  readonly recognizerVersion?: string;
  /** Checked between pages; false stops the run (for example a lock arrived). */
  readonly stillAllowed?: () => Promise<boolean>;
}

export async function recognizeStaged(provider: RecognitionProvider, pages: readonly NotebookPage[], signal: AbortSignal, opts: StagedOptions): Promise<StagedRun> {
  const identity = recognizerIdentity(provider, opts.recognition, opts.recognizerVersion);
  const useCache = opts.mode === 'incremental' && opts.cache !== undefined;
  const maxPages = Math.max(1, Math.floor(opts.maxPages ?? 500));
  const fps = pages.map((p) => pageFingerprint(p, identity, provider.info.input));
  // Changed (uncached) pages first, then cache hits; stable within each group.
  const order = pages.map((_, i) => i).sort((a, b) => {
    const ha = useCache && fps[a] !== null && opts.cache!.get(fps[a]!, opts.scope) !== null ? 1 : 0;
    const hb = useCache && fps[b] !== null && opts.cache!.get(fps[b]!, opts.scope) !== null ? 1 : 0;
    return ha - hb || a - b;
  });
  const done: StagedPage[] = [];
  const failures: { pageIndex: number; reason: RecognitionFailure }[] = [];
  const deferred: number[] = [];
  let stopped: StagedRun['stopped'] = null;
  let attempted = 0;
  for (const i of order) {
    const page = pages[i]!;
    if (stopped !== null || attempted >= maxPages) { deferred.push(page.pageIndex); continue; }
    if (signal.aborted) { stopped = 'cancelled'; deferred.push(page.pageIndex); continue; }
    if (opts.stillAllowed !== undefined && !(await opts.stillAllowed().catch(() => false))) { stopped = 'scope-changed'; deferred.push(page.pageIndex); continue; }
    attempted++;
    const fp = fps[i]!;
    const hit = useCache && fp !== null ? opts.cache!.get(fp, opts.scope) : null;
    if (hit !== null) { done.push({ page, result: { ...hit, snapshot: page.snapshot, pageIndex: page.pageIndex }, cached: true }); continue; }
    const outcome = await recognizePage(provider, page, signal, opts.recognition);
    if (outcome.status === 'failed') { failures.push({ pageIndex: page.pageIndex, reason: outcome.reason }); continue; }
    done.push({ page, result: outcome.result, cached: false });
    if (opts.cache !== undefined && fp !== null) opts.cache.put(fp, opts.scope, String(page.notebook), outcome.result);
  }
  done.sort((a, b) => a.page.pageIndex - b.page.pageIndex);
  deferred.sort((a, b) => a - b);
  return { pages: done, failures, deferred, stopped, complete: failures.length === 0 && deferred.length === 0 && done.length === pages.length };
}
