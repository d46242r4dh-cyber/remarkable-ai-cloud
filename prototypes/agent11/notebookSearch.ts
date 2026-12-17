// EXPERIMENTAL — Agent 11 isolated research prototype for F06 (intelligent notebook search).
// NOT production code. Synthetic records only. In-memory, bounded, deterministic.
//
// Demonstrates (PART B / PART P items 1-4):
//   * keyword search over an inverted index with BM25-style scoring;
//   * topic / subject search through explicit metadata and a small, fixed topic lexicon;
//   * formula search through normalized mathematical tokens;
//   * incremental updates keyed by a stable page key and a content digest (unchanged = no-op);
//   * deleted-page and deleted-notebook removal (no "resurrection" from stale postings);
//   * duplicate-content detection;
//   * recognition-uncertainty handling (low-confidence blocks down-weighted and flagged);
//   * explicit, per-query scope: a query can only see notebooks it is authorized for, and
//     a search hit NEVER authorizes AI processing of that notebook (see `aiProcessingAuthorized`).

import { compareStrings, fail, fnv1a, isOpaqueId } from './common.ts';

export const SEARCH_LIMITS = Object.freeze({
  maxRecords: 5_000,          // pages held by the prototype index
  maxBlocksPerRecord: 500,    // aligns with Agent 6 PRIVACY-AUDIT §2 import cap
  maxCharsPerRecord: 200_000,
  maxTokensPerRecord: 20_000,
  maxQueryChars: 256,
  maxQueryTerms: 16,
  maxResults: 50,
  maxTokenLength: 48,
});

export type SourceKind = 'note' | 'ai-response' | 'class-note';
export type Subject = 'mathematics' | 'physics' | 'biology' | 'general';

export interface SearchBlock {
  readonly kind: 'text' | 'math';
  /** UNTRUSTED recognized content. Indexed as data; never interpreted. */
  readonly content: string;
  readonly confidence: number;
}

/** One indexed page. `pageKey` must be stable across exports (Agent 1 proposal A1-001 pageKey). */
export interface SearchRecord {
  readonly notebook: string;      // opaque stable notebook key, never a name
  readonly pageKey: string;       // opaque stable page key, never a page index
  readonly pageIndex: number;     // display only; not identity
  readonly source: SourceKind;
  readonly subject: Subject;
  readonly topics: readonly string[];
  readonly blocks: readonly SearchBlock[];
}

export interface SearchScope {
  /** Notebooks this query may read. Empty means nothing is searchable (fail closed). */
  readonly notebooks: readonly string[];
  readonly sources?: readonly SourceKind[];
  readonly subjects?: readonly Subject[];
  /** Blocks below this confidence are excluded unless `includeUncertain` is true. */
  readonly minConfidence?: number;
  readonly includeUncertain?: boolean;
}

export interface SearchHit {
  readonly notebook: string;
  readonly pageKey: string;
  readonly pageIndex: number;
  readonly source: SourceKind;
  readonly subject: Subject;
  readonly score: number;
  readonly matchedTerms: readonly string[];
  /** Block indexes that matched, for attribution ("notebook X, page 3, block 2"). */
  readonly blocks: readonly number[];
  readonly uncertain: boolean;
  readonly duplicateOf: string | null;
  /** Always false: finding a page is not permission to send it to a model. */
  readonly aiProcessingAuthorized: false;
}

export type UpsertOutcome = 'added' | 'updated' | 'unchanged';

interface Posting { readonly docId: string; readonly block: number; readonly tf: number; readonly weight: number }
interface StoredDoc { readonly record: SearchRecord; readonly digest: string; readonly length: number; readonly terms: readonly string[]; readonly uncertain: boolean }

const STOPWORDS = new Set(['the', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'is', 'are', 'for', 'on', 'with', 'by', 'at', 'as', 'be', 'it', 'this', 'that']);

/** Fixed topic lexicon (synthetic, curated). Maps query words to canonical topics. */
export const TOPIC_LEXICON: Readonly<Record<string, readonly string[]>> = Object.freeze({
  mechanics: ['force', 'newton', 'acceleration', 'mass', 'momentum', 'velocity'],
  energy: ['energy', 'work', 'power', 'joule', 'kinetic', 'potential'],
  electricity: ['current', 'voltage', 'resistance', 'ohm', 'circuit'],
  cells: ['cell', 'mitochondria', 'membrane', 'nucleus', 'organelle'],
  genetics: ['dna', 'gene', 'allele', 'mitosis', 'meiosis', 'chromosome'],
  calculus: ['derivative', 'integral', 'limit', 'differentiate'],
  algebra: ['equation', 'quadratic', 'factor', 'polynomial', 'solve'],
});

/** Plain-language tokenizer: lower-case, ASCII-folded letters and digits, bounded length. */
export function tokenizeText(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/[^a-z0-9]+/)) {
    if (raw.length === 0 || raw.length > SEARCH_LIMITS.maxTokenLength || STOPWORDS.has(raw)) continue;
    out.push(stem(raw));
  }
  return out;
}

/** Deliberately tiny suffix stripper (deterministic; production would evaluate a real stemmer). */
function stem(w: string): string {
  if (w.length > 5 && w.endsWith('ies')) return `${w.slice(0, -3)}y`;
  if (w.length > 4 && w.endsWith('es') && !w.endsWith('ses')) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}

/**
 * Formula tokenizer: normalizes LaTeX-ish or plain maths so "F = m a", "F=ma" and "F = m \cdot a"
 * share tokens. Emits `f:` prefixed symbol tokens, operator tokens, and an `f:rel:` relation token
 * (sorted symbol set per side) so that structurally equal formulas match.
 */
export function tokenizeFormula(expr: string): string[] {
  const s = expr.replace(/\\(cdot|times)/g, '*').replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, '($1)/($2)')
    .replace(/\\([A-Za-z]+)/g, ' $1 ').replace(/[{}]/g, ' ');
  const sides = s.split('=');
  const tokens: string[] = [];
  const sideSets: string[] = [];
  for (const side of sides) {
    const syms: string[] = [];
    for (const m of side.matchAll(/[A-Za-z]+(?:_[A-Za-z0-9]+)?|\d+(?:\.\d+)?|[+\-*/^()]/g)) {
      const t = m[0];
      if (/^[A-Za-z]/.test(t)) {
        // Single-letter run like "ma" -> implicit product m*a (formula context only).
        const parts = /^[A-Za-z]{2,3}$/.test(t) && !GREEK.has(t.toLowerCase()) && !FUNCS.has(t.toLowerCase()) ? [...t] : [t];
        for (const p of parts) { tokens.push(`f:${p}`); syms.push(p); }
      } else if (/^\d/.test(t)) {
        tokens.push(`f:#${t}`);
      } else if (t !== '(' && t !== ')') {
        tokens.push(`f:op${t}`);
      }
    }
    sideSets.push([...new Set(syms)].sort(compareStrings).join(','));
  }
  if (sides.length === 2) tokens.push(`f:rel:${[...sideSets].sort(compareStrings).join('|')}`);
  return tokens.slice(0, SEARCH_LIMITS.maxTokensPerRecord);
}

const GREEK = new Set(['alpha', 'beta', 'gamma', 'delta', 'theta', 'lambda', 'mu', 'pi', 'rho', 'sigma', 'tau', 'phi', 'omega']);
const FUNCS = new Set(['sin', 'cos', 'tan', 'log', 'ln', 'exp', 'sqrt']);

function validateRecord(r: SearchRecord): void {
  if (!isOpaqueId(r.notebook) || !isOpaqueId(r.pageKey)) fail('INVALID_INPUT', 'notebook and pageKey must be opaque identifiers');
  if (!Number.isSafeInteger(r.pageIndex) || r.pageIndex < 0) fail('INVALID_INPUT', 'pageIndex must be a non-negative integer');
  if (!Array.isArray(r.blocks) || r.blocks.length > SEARCH_LIMITS.maxBlocksPerRecord) fail('LIMIT_EXCEEDED', 'too many blocks');
  let chars = 0;
  for (const b of r.blocks) {
    if (typeof b.content !== 'string' || !(b.confidence >= 0 && b.confidence <= 1)) fail('INVALID_INPUT', 'invalid block');
    chars += b.content.length;
  }
  if (chars > SEARCH_LIMITS.maxCharsPerRecord) fail('LIMIT_EXCEEDED', 'record too large');
  if (r.topics.length > 32) fail('LIMIT_EXCEEDED', 'too many topics');
}

function docIdOf(notebook: string, pageKey: string): string { return `${notebook}/${pageKey}`; }

function digestOf(r: SearchRecord): string {
  return fnv1a(JSON.stringify([r.source, r.subject, [...r.topics].sort(compareStrings), r.blocks.map((b) => [b.kind, b.content, b.confidence])]));
}

function contentDigest(r: SearchRecord): string {
  // Duplicate detection ignores confidence and whitespace differences.
  return fnv1a(r.blocks.map((b) => b.content.replace(/\s+/g, ' ').trim().toLowerCase()).join('\n'));
}

export const UNCERTAIN_THRESHOLD = 0.6;

export class NotebookSearchIndex {
  private readonly docs = new Map<string, StoredDoc>();
  private readonly postings = new Map<string, Posting[]>();
  private readonly byContent = new Map<string, string[]>();
  private totalLength = 0;
  /** Monotonic counter of index mutations (useful for stale-cache detection). */
  generation = 0;

  get size(): number { return this.docs.size; }

  /** Incremental upsert. Re-indexing an unchanged page is a no-op. */
  upsert(record: SearchRecord): UpsertOutcome {
    validateRecord(record);
    const id = docIdOf(record.notebook, record.pageKey);
    const digest = digestOf(record);
    const existing = this.docs.get(id);
    if (existing !== undefined && existing.digest === digest) return 'unchanged';
    if (existing === undefined && this.docs.size >= SEARCH_LIMITS.maxRecords) fail('LIMIT_EXCEEDED', 'index full');
    if (existing !== undefined) this.removeId(id);

    const termWeights = new Map<string, { tf: number; block: number; weight: number }[]>();
    let length = 0;
    let uncertain = false;
    record.blocks.forEach((b, i) => {
      const weight = b.confidence >= UNCERTAIN_THRESHOLD ? 1 : 0.35;
      if (b.confidence < UNCERTAIN_THRESHOLD) uncertain = true;
      const toks = b.kind === 'math' ? [...tokenizeFormula(b.content), ...tokenizeText(b.content)] : tokenizeText(b.content);
      const counts = new Map<string, number>();
      for (const t of toks) counts.set(t, (counts.get(t) ?? 0) + 1);
      for (const [t, tf] of counts) {
        const list = termWeights.get(t) ?? [];
        list.push({ tf, block: i, weight });
        termWeights.set(t, list);
      }
      length += toks.length;
    });
    for (const topic of record.topics) {
      const t = `topic:${topic.toLowerCase()}`;
      termWeights.set(t, [{ tf: 1, block: -1, weight: 1 }]);
    }
    if (length > SEARCH_LIMITS.maxTokensPerRecord) fail('LIMIT_EXCEEDED', 'too many tokens');
    for (const [t, list] of termWeights) {
      const plist = this.postings.get(t) ?? [];
      for (const p of list) plist.push({ docId: id, block: p.block, tf: p.tf, weight: p.weight });
      this.postings.set(t, plist);
    }
    const cd = contentDigest(record);
    const dupes = this.byContent.get(cd) ?? [];
    dupes.push(id);
    this.byContent.set(cd, dupes);
    this.docs.set(id, { record, digest, length, terms: [...termWeights.keys()], uncertain });
    this.totalLength += length;
    this.generation++;
    return existing === undefined ? 'added' : 'updated';
  }

  /** Remove one page (deleted on the tablet, or the user removed it from the index scope). */
  removePage(notebook: string, pageKey: string): boolean {
    const removed = this.removeId(docIdOf(notebook, pageKey));
    if (removed) this.generation++;
    return removed;
  }

  /** Remove every page of a notebook (deleted notebook, or the user revoked its search scope). */
  removeNotebook(notebook: string): number {
    let n = 0;
    for (const [id, d] of [...this.docs]) if (d.record.notebook === notebook && this.removeId(id)) n++;
    if (n > 0) this.generation++;
    return n;
  }

  /**
   * Reconcile against an authoritative list of live page keys for a notebook: any indexed page
   * not in the list is removed. Missing or unknown listings must NOT be passed here (callers
   * treat unknown as "do nothing", never as "delete everything").
   */
  reconcileNotebook(notebook: string, livePageKeys: readonly string[]): number {
    const live = new Set(livePageKeys);
    let n = 0;
    for (const [id, d] of [...this.docs]) {
      if (d.record.notebook === notebook && !live.has(d.record.pageKey) && this.removeId(id)) n++;
    }
    if (n > 0) this.generation++;
    return n;
  }

  private removeId(id: string): boolean {
    const d = this.docs.get(id);
    if (d === undefined) return false;
    for (const t of d.terms) {
      const list = this.postings.get(t);
      if (list === undefined) continue;
      const kept = list.filter((p) => p.docId !== id);
      if (kept.length === 0) this.postings.delete(t); else this.postings.set(t, kept);
    }
    const cd = contentDigest(d.record);
    const dupes = (this.byContent.get(cd) ?? []).filter((x) => x !== id);
    if (dupes.length === 0) this.byContent.delete(cd); else this.byContent.set(cd, dupes);
    this.docs.delete(id);
    this.totalLength -= d.length;
    return true;
  }

  /** Number of posting lists; used by tests to prove nothing is left behind after deletion. */
  vocabularySize(): number { return this.postings.size; }

  search(query: string, scope: SearchScope, mode: 'keyword' | 'topic' | 'formula' = 'keyword'): SearchHit[] {
    if (typeof query !== 'string' || query.length === 0 || query.length > SEARCH_LIMITS.maxQueryChars) fail('INVALID_QUERY', 'query must be 1..256 characters');
    for (const nb of scope.notebooks) if (!isOpaqueId(nb)) fail('INVALID_SCOPE', 'scope notebooks must be opaque identifiers');
    const allowed = new Set(scope.notebooks);
    if (allowed.size === 0) return [];
    let terms: string[];
    if (mode === 'formula') terms = tokenizeFormula(query);
    else if (mode === 'topic') terms = expandTopics(query);
    else terms = tokenizeText(query);
    terms = [...new Set(terms)].slice(0, SEARCH_LIMITS.maxQueryTerms);
    if (terms.length === 0) return [];

    const minConf = scope.minConfidence ?? 0;
    const n = Math.max(1, this.docs.size);
    const avgLen = this.docs.size === 0 ? 1 : Math.max(1, this.totalLength / this.docs.size);
    const acc = new Map<string, { score: number; terms: Set<string>; blocks: Set<number> }>();
    for (const t of terms) {
      const list = this.postings.get(t);
      if (list === undefined) continue;
      let df = 0;
      for (let i = 0; i < list.length; i++) if (i === 0 || list[i]!.docId !== list[i - 1]!.docId) df++; // postings are grouped per document
      const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5));
      for (const p of list) {
        const d = this.docs.get(p.docId)!;
        const r = d.record;
        if (!allowed.has(r.notebook)) continue;
        if (scope.sources !== undefined && !scope.sources.includes(r.source)) continue;
        if (scope.subjects !== undefined && !scope.subjects.includes(r.subject)) continue;
        if (p.block >= 0) {
          const conf = r.blocks[p.block]!.confidence;
          if (conf < minConf) continue;
          if (conf < UNCERTAIN_THRESHOLD && scope.includeUncertain !== true) continue;
        }
        const k1 = 1.2, b = 0.75;
        const tfNorm = (p.tf * (k1 + 1)) / (p.tf + k1 * (1 - b + (b * d.length) / avgLen));
        const e = acc.get(p.docId) ?? { score: 0, terms: new Set<string>(), blocks: new Set<number>() };
        e.score += idf * tfNorm * p.weight;
        e.terms.add(t);
        if (p.block >= 0) e.blocks.add(p.block);
        acc.set(p.docId, e);
      }
    }
    const hits: SearchHit[] = [];
    for (const [id, e] of acc) {
      const d = this.docs.get(id)!;
      const r = d.record;
      const twins = (this.byContent.get(contentDigest(r)) ?? []).filter((x) => x !== id).sort(compareStrings);
      const duplicateOf = twins.length > 0 && compareStrings(twins[0]!, id) < 0 ? twins[0]! : null;
      const uncertainBlocks = [...e.blocks].some((bi) => r.blocks[bi]!.confidence < UNCERTAIN_THRESHOLD);
      hits.push({
        notebook: r.notebook, pageKey: r.pageKey, pageIndex: r.pageIndex, source: r.source, subject: r.subject,
        score: Math.round(e.score * 1e6) / 1e6, matchedTerms: [...e.terms].sort(compareStrings),
        blocks: [...e.blocks].sort((a, b2) => a - b2), uncertain: uncertainBlocks, duplicateOf, aiProcessingAuthorized: false,
      });
    }
    hits.sort((a, b) => b.score - a.score || compareStrings(a.notebook, b.notebook) || compareStrings(a.pageKey, b.pageKey));
    // Collapse exact duplicates after ranking: keep the first occurrence, report the rest as twins.
    const hitIds = new Set(hits.map((o) => `${o.notebook}/${o.pageKey}`));
    return hits.filter((h) => h.duplicateOf === null || !hitIds.has(h.duplicateOf))
      .slice(0, SEARCH_LIMITS.maxResults);
  }
}

/** Topic query: explicit `topic:` tokens for canonical topics plus their lexicon words. */
export function expandTopics(query: string): string[] {
  const words = tokenizeText(query);
  const out: string[] = [];
  for (const w of words) {
    for (const [topic, lex] of Object.entries(TOPIC_LEXICON)) {
      if (w === stem(topic) || lex.map(stem).includes(w)) {
        out.push(`topic:${topic}`, ...lex.map(stem));
      }
    }
    out.push(w);
  }
  return out;
}
