// EXPERIMENTAL — Agent 11 isolated research prototype for F06, second iteration (F11.2 PART A).
// NOT production code. Synthetic records only. In-memory, bounded, deterministic. The F11.1
// prototype (notebookSearch.ts) is preserved unchanged; this module extends the design with:
//   * phrase search (positional postings), keyword, formula, scientific-term and variable-name search;
//   * notebook / page / date / subject / source filters applied before scoring;
//   * relevant excerpts (bounded, never more than one block) with full provenance;
//   * explicit per-notebook opt-in: records of notebooks that are not opted in are refused;
//   * opt-out = immediate deletion of that notebook's entries;
//   * index deletion (clear) and deterministic rebuild from an authoritative record source;
//   * bounded memory: a posting budget; exceeding it refuses the write (fail closed, index unchanged).
// Search results never authorize AI processing (`aiProcessingAuthorized: false`).

import { compareStrings, fail, fnv1a, isOpaqueId } from './common.ts';
import { tokenizeFormula, tokenizeText } from './notebookSearch.ts';

export const SEARCH2_LIMITS = Object.freeze({
  maxRecords: 20_000,
  maxBlocksPerRecord: 500,
  maxCharsPerRecord: 200_000,
  maxPostings: 6_000_000,       // posting budget (≈ bounded memory); see estimateBytes()
  maxQueryChars: 256,
  maxQueryTerms: 16,
  maxPhraseTerms: 8,
  maxResults: 50,
  excerptChars: 160,
  maxOptedInNotebooks: 500,
});

export type SourceKind = 'note' | 'ai-response' | 'class-note' | 'study-material';
export type Subject = 'mathematics' | 'physics' | 'biology' | 'chemistry' | 'general';

export interface Block2 {
  readonly kind: 'text' | 'math';
  readonly content: string;      // UNTRUSTED recognized content (data only)
  readonly confidence: number;
  /**
   * Native-integration extension: this block is an ALTERNATIVE reading of the earlier primary block with this index
   * (Agent 8: alternatives travel with content). It is searchable, but a hit on it always shows the PRIMARY block's
   * text and is flagged viaAlternative and uncertain: an alternative is never presented as what was written.
   */
  readonly alternativeOf?: number;
}

export interface Record2 {
  readonly notebook: string;     // opaque stable notebook key
  readonly pageKey: string;      // opaque stable page key
  readonly pageIndex: number;    // display only
  readonly snapshot: string;     // opaque snapshot reference the text was recognized from
  readonly date: string;         // YYYY-MM-DD the page was last modified (from metadata)
  readonly source: SourceKind;
  readonly subject: Subject;
  readonly topics: readonly string[];
  readonly blocks: readonly Block2[];
}

export interface Filters {
  readonly notebooks: readonly string[];          // required; empty → nothing
  readonly pageKeys?: readonly string[];
  readonly pageRange?: { readonly from: number; readonly to: number };
  readonly dateFrom?: string;                      // inclusive YYYY-MM-DD
  readonly dateTo?: string;
  readonly subjects?: readonly Subject[];
  readonly sources?: readonly SourceKind[];
  readonly includeUncertain?: boolean;
}

/** 'raw' (F11.3): pre-computed index terms such as `fq:<digest>` from an extension; not for user text. */
export type QueryMode = 'keyword' | 'phrase' | 'formula' | 'term' | 'variable' | 'raw';

export interface Provenance {
  readonly notebook: string;
  readonly pageKey: string;
  readonly pageIndex: number;
  readonly snapshot: string;
  readonly date: string;
  readonly source: SourceKind;
  readonly block: number;
  readonly confidence: number;
}

export interface Hit2 {
  readonly score: number;
  readonly matchedTerms: readonly string[];
  readonly excerpt: string;
  readonly provenance: Provenance;
  readonly uncertain: boolean;
  readonly duplicates: readonly string[];   // other `${notebook}/${pageKey}` with identical content
  readonly aiProcessingAuthorized: false;
  /** Present (true) only when the best match was an alternative reading (see Block2.alternativeOf). */
  readonly viaAlternative?: true;
}

/** Curated scientific synonyms (synthetic): query term → canonical term tokens. */
export const SCIENCE_TERMS: Readonly<Record<string, readonly string[]>> = Object.freeze({
  atp: ['atp', 'adenosine', 'triphosphate'],
  dna: ['dna', 'deoxyribonucleic'],
  photosynthesis: ['photosynthesis', 'chloroplast', 'chlorophyll'],
  momentum: ['momentum', 'impulse'],
  acceleration: ['acceleration', 'deceleration'],
  enzyme: ['enzyme', 'catalyst', 'substrate'],
  mitosis: ['mitosis', 'cytokinesis'],
  ohm: ['ohm', 'resistance', 'resistor'],
});

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Variable-name tokens from a math block: identifiers with subscripts and Greek names. */
export function variableTokens(expr: string): string[] {
  const s = expr.replace(/\\(alpha|beta|gamma|delta|Delta|theta|lambda|mu|pi|rho|sigma|tau|phi|omega|Omega)/g, ' $1 ')
    .replace(/[α]/g, ' alpha ').replace(/[β]/g, ' beta ').replace(/[θ]/g, ' theta ').replace(/[λ]/g, ' lambda ')
    .replace(/[μ]/g, ' mu ').replace(/[ω]/g, ' omega ').replace(/[Δ]/g, ' Delta ').replace(/_\{([A-Za-z0-9]+)\}/g, '_$1');
  const out: string[] = [];
  for (const m of s.matchAll(/[A-Za-z]+(?:_[A-Za-z0-9]+)?/g)) {
    if (/^(frac|cdot|times|sqrt|sin|cos|tan|log|ln|exp|left|right)$/.test(m[0])) continue;
    out.push(`v:${m[0]}`);
  }
  return out;
}

interface DocEntry {
  readonly record: Record2;
  readonly digest: string;
  readonly contentDigest: string;
  readonly terms: readonly string[];
  readonly length: number;
  readonly postings: number;
}

/** term → docId → packed positions (block * 65536 + position). */
type PostingMap = Map<string, Map<string, number[]>>;

export class SearchIndexV2 {
  private readonly docs = new Map<string, DocEntry>();
  private readonly postings: PostingMap = new Map();
  private readonly byContent = new Map<string, Set<string>>();
  private readonly optedIn = new Set<string>();
  private totalLength = 0;
  private postingCount = 0;
  generation = 0;
  private readonly maxPostings: number;
  private readonly extraMathTerms: ((content: string) => readonly string[]) | null;

  /**
   * `maxPostings` may only lower the default budget (used to test the memory bound).
   * `extraMathTerms` (F11.3 extension point): extra index terms for math blocks, e.g. formula-equivalence
   * signatures; each term must look like `xx:token` so it can never collide with words.
   */
  constructor(opts: { readonly maxPostings?: number; readonly extraMathTerms?: (content: string) => readonly string[] } = {}) {
    const m = opts.maxPostings ?? SEARCH2_LIMITS.maxPostings;
    if (!Number.isSafeInteger(m) || m < 1 || m > SEARCH2_LIMITS.maxPostings) fail('INVALID_INPUT', 'maxPostings must be 1..default');
    this.maxPostings = m;
    this.extraMathTerms = opts.extraMathTerms ?? null;
  }

  /** F11.3: the indexed records of one notebook (or all), for re-keying and snapshots. Read-only copies. */
  records(notebook?: string): Record2[] {
    const out: Record2[] = [];
    for (const d of this.docs.values()) if (notebook === undefined || d.record.notebook === notebook) out.push(d.record);
    return out.sort((a, b) => compareStrings(`${a.notebook}/${a.pageKey}`, `${b.notebook}/${b.pageKey}`));
  }

  optedInNotebooks(): string[] { return [...this.optedIn].sort(compareStrings); }

  /** F11.3: digest of the page version indexed for a key, for stale-index detection. */
  indexedSnapshot(notebook: string, pageKey: string): string | null { return this.docs.get(`${notebook}/${pageKey}`)?.record.snapshot ?? null; }

  // ---- opt-in ------------------------------------------------------------------------------

  /** Explicit owner opt-in of one notebook. Nothing of a notebook is indexed before this. */
  optIn(notebook: string): void {
    if (!isOpaqueId(notebook)) fail('INVALID_INPUT', 'notebook must be an opaque identifier');
    if (!this.optedIn.has(notebook) && this.optedIn.size >= SEARCH2_LIMITS.maxOptedInNotebooks) fail('LIMIT_EXCEEDED', 'too many opted-in notebooks');
    this.optedIn.add(notebook);
  }

  /** Opt-out removes every entry of the notebook immediately. Returns pages removed. */
  optOut(notebook: string): number {
    this.optedIn.delete(notebook);
    let n = 0;
    for (const [id, d] of [...this.docs]) if (d.record.notebook === notebook) { this.removeId(id); n++; }
    if (n > 0) this.generation++;
    return n;
  }

  isOptedIn(notebook: string): boolean { return this.optedIn.has(notebook); }

  // ---- writes ------------------------------------------------------------------------------

  upsert(r: Record2): 'added' | 'updated' | 'unchanged' {
    validate(r);
    if (!this.optedIn.has(r.notebook)) fail('NOT_OPTED_IN', 'notebook is not opted in to search');
    const id = `${r.notebook}/${r.pageKey}`;
    const digest = fnv1a(JSON.stringify([r.snapshot, r.date, r.source, r.subject, r.topics, r.blocks]));
    const existing = this.docs.get(id);
    if (existing !== undefined && existing.digest === digest) return 'unchanged';
    if (existing === undefined && this.docs.size >= SEARCH2_LIMITS.maxRecords) fail('INDEX_FULL', 'record limit reached');

    // Build the new postings first so a budget refusal leaves the index unchanged.
    const local = new Map<string, number[]>();
    let length = 0;
    r.blocks.forEach((b, bi) => {
      const words = tokenizeText(b.content);
      words.forEach((w, pos) => push(local, w, bi * 65536 + Math.min(pos, 65535)));
      length += words.length;
      if (b.kind === 'math') {
        for (const t of tokenizeFormula(b.content)) push(local, t, bi * 65536);
        for (const t of variableTokens(b.content)) push(local, t, bi * 65536);
        if (this.extraMathTerms !== null) for (const t of this.extraMathTerms(b.content)) {
          if (!/^[a-z]{1,4}:[A-Za-z0-9_.-]{1,64}$/.test(t)) fail('INVALID_INPUT', 'extension terms must be namespaced tokens');
          push(local, t, bi * 65536);
        }
      }
    });
    for (const t of r.topics) push(local, `topic:${t.toLowerCase()}`, -1);
    let added = 0;
    for (const list of local.values()) added += list.length;
    const freed = existing?.postings ?? 0;
    if (this.postingCount - freed + added > this.maxPostings) fail('INDEX_FULL', 'posting budget exceeded; index unchanged');

    if (existing !== undefined) this.removeId(id);
    for (const [t, list] of local) {
      let m = this.postings.get(t);
      if (m === undefined) { m = new Map(); this.postings.set(t, m); }
      m.set(id, list);
    }
    const cd = fnv1a(r.blocks.map((b) => b.content.replace(/\s+/g, ' ').trim().toLowerCase()).join('\n'));
    let set = this.byContent.get(cd);
    if (set === undefined) { set = new Set(); this.byContent.set(cd, set); }
    set.add(id);
    this.docs.set(id, { record: r, digest, contentDigest: cd, terms: [...local.keys()], length, postings: added });
    this.postingCount += added;
    this.totalLength += length;
    this.generation++;
    return existing === undefined ? 'added' : 'updated';
  }

  removePage(notebook: string, pageKey: string): boolean {
    const ok = this.removeId(`${notebook}/${pageKey}`);
    if (ok) this.generation++;
    return ok;
  }

  /** Authoritative live page list for one notebook: missing pages are removed. Never call with an unknown listing. */
  reconcile(notebook: string, livePageKeys: readonly string[]): number {
    const live = new Set(livePageKeys);
    let n = 0;
    for (const [id, d] of [...this.docs]) if (d.record.notebook === notebook && !live.has(d.record.pageKey)) { this.removeId(id); n++; }
    if (n > 0) this.generation++;
    return n;
  }

  /** Delete the whole index (e.g. "delete everything"). Opt-ins are kept unless `forgetOptIns`. */
  clear(forgetOptIns = false): void {
    this.docs.clear(); this.postings.clear(); this.byContent.clear();
    this.postingCount = 0; this.totalLength = 0; this.generation++;
    if (forgetOptIns) this.optedIn.clear();
  }

  /**
   * Deterministic rebuild from an authoritative source (e.g. stored recognition results).
   * Records of notebooks not opted in are skipped and counted, never indexed.
   */
  rebuild(source: Iterable<Record2>): { readonly indexed: number; readonly skippedNotOptedIn: number } {
    this.clear(false);
    let indexed = 0, skipped = 0;
    for (const r of source) {
      if (!this.optedIn.has(r.notebook)) { skipped++; continue; }
      this.upsert(r); indexed++;
    }
    return { indexed, skippedNotOptedIn: skipped };
  }

  private removeId(id: string): boolean {
    const d = this.docs.get(id);
    if (d === undefined) return false;
    for (const t of d.terms) {
      const m = this.postings.get(t);
      if (m === undefined) continue;
      m.delete(id);
      if (m.size === 0) this.postings.delete(t);
    }
    const set = this.byContent.get(d.contentDigest);
    set?.delete(id);
    if (set !== undefined && set.size === 0) this.byContent.delete(d.contentDigest);
    this.docs.delete(id);
    this.postingCount -= d.postings;
    this.totalLength -= d.length;
    return true;
  }

  // ---- stats -------------------------------------------------------------------------------

  stats(): { readonly records: number; readonly terms: number; readonly postings: number; readonly estimatedBytes: number } {
    return { records: this.docs.size, terms: this.postings.size, postings: this.postingCount, estimatedBytes: this.estimateBytes() };
  }

  /** Rough engineering estimate: 8 B per position + 64 B per (term, doc) entry + 2 B/char of stored text. */
  estimateBytes(): number {
    let entries = 0;
    for (const m of this.postings.values()) entries += m.size;
    let chars = 0;
    for (const d of this.docs.values()) for (const b of d.record.blocks) chars += b.content.length;
    return this.postingCount * 8 + entries * 64 + chars * 2;
  }

  // ---- queries -----------------------------------------------------------------------------

  search(query: string, filters: Filters, mode: QueryMode = 'keyword'): Hit2[] {
    if (typeof query !== 'string' || query.length === 0 || query.length > SEARCH2_LIMITS.maxQueryChars) fail('INVALID_QUERY', 'query must be 1..256 characters');
    validateFilters(filters);
    const allowed = new Set(filters.notebooks.filter((n) => this.optedIn.has(n)));
    if (allowed.size === 0) return [];
    const terms = queryTerms(query, mode);
    if (terms.length === 0) return [];

    const candidate = (id: string): DocEntry | null => {
      const d = this.docs.get(id);
      if (d === undefined) return null;
      const r = d.record;
      if (!allowed.has(r.notebook)) return null;
      if (filters.pageKeys !== undefined && !filters.pageKeys.includes(r.pageKey)) return null;
      if (filters.pageRange !== undefined && (r.pageIndex < filters.pageRange.from || r.pageIndex > filters.pageRange.to)) return null;
      if (filters.dateFrom !== undefined && r.date < filters.dateFrom) return null;
      if (filters.dateTo !== undefined && r.date > filters.dateTo) return null;
      if (filters.subjects !== undefined && !filters.subjects.includes(r.subject)) return null;
      if (filters.sources !== undefined && !filters.sources.includes(r.source)) return null;
      return d;
    };

    const n = Math.max(1, this.docs.size);
    const avgLen = this.docs.size === 0 ? 1 : Math.max(1, this.totalLength / this.docs.size);
    const acc = new Map<string, { score: number; terms: Set<string>; blocks: Map<number, number> }>();

    if (mode === 'phrase') {
      for (const [id, blocks] of this.phraseMatches(terms)) {
        const d = candidate(id);
        if (d === null) continue;
        const usable = [...blocks].filter((bi) => filters.includeUncertain === true || d.record.blocks[bi]!.confidence >= 0.6);
        if (usable.length === 0) continue;
        acc.set(id, { score: usable.length * terms.length, terms: new Set(terms), blocks: new Map(usable.map((b) => [b, terms.length])) });
      }
    } else {
      for (const t of terms) {
        const m = this.postings.get(t);
        if (m === undefined) continue;
        const idf = Math.log(1 + (n - m.size + 0.5) / (m.size + 0.5));
        for (const [id, positions] of m) {
          const d = candidate(id);
          if (d === null) continue;
          const perBlock = new Map<number, number>();
          for (const p of positions) {
            const bi = p < 0 ? -1 : Math.floor(p / 65536);
            if (bi >= 0 && filters.includeUncertain !== true && d.record.blocks[bi]!.confidence < 0.6) continue;
            perBlock.set(bi, (perBlock.get(bi) ?? 0) + 1);
          }
          if (perBlock.size === 0) continue;
          let tf = 0;
          for (const c of perBlock.values()) tf += c;
          const k1 = 1.2, b = 0.75;
          const norm = (tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * d.length) / avgLen));
          const e = acc.get(id) ?? { score: 0, terms: new Set<string>(), blocks: new Map<number, number>() };
          e.score += idf * norm;
          e.terms.add(t);
          for (const [bi, c] of perBlock) if (bi >= 0) e.blocks.set(bi, (e.blocks.get(bi) ?? 0) + c);
          acc.set(id, e);
        }
      }
    }

    const hits: Hit2[] = [];
    const seenContent = new Set<string>();
    const ranked = [...acc].sort((a, b) => b[1].score - a[1].score || compareStrings(a[0], b[0]));
    for (const [id, e] of ranked) {
      const d = this.docs.get(id)!;
      if (seenContent.has(d.contentDigest)) continue;          // collapse duplicates to the best-ranked copy
      seenContent.add(d.contentDigest);
      const matched = [...e.blocks].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? 0;
      const alt = d.record.blocks[matched]?.alternativeOf;
      const bestBlock = alt ?? matched;
      const blk = d.record.blocks[bestBlock] ?? d.record.blocks[0]!;
      const dupes = [...(this.byContent.get(d.contentDigest) ?? [])].filter((x) => x !== id && candidate(x) !== null).sort(compareStrings);
      hits.push({
        score: Math.round(e.score * 1e6) / 1e6,
        matchedTerms: [...e.terms].sort(compareStrings),
        excerpt: excerpt(blk?.content ?? '', [...e.terms]),
        provenance: { notebook: d.record.notebook, pageKey: d.record.pageKey, pageIndex: d.record.pageIndex, snapshot: d.record.snapshot, date: d.record.date, source: d.record.source, block: bestBlock, confidence: blk?.confidence ?? 0 },
        uncertain: alt !== undefined || (blk?.confidence ?? 0) < 0.6,
        duplicates: dupes,
        aiProcessingAuthorized: false,
        ...(alt !== undefined ? { viaAlternative: true as const } : {}),
      });
      if (hits.length >= SEARCH2_LIMITS.maxResults) break;
    }
    return hits;
  }

  /** Documents and blocks where all phrase terms occur consecutively within one block. */
  private phraseMatches(terms: readonly string[]): Map<string, Set<number>> {
    const out = new Map<string, Set<number>>();
    const first = this.postings.get(terms[0]!);
    if (first === undefined) return out;
    const lists = terms.map((t) => this.postings.get(t));
    if (lists.some((l) => l === undefined)) return out;
    for (const [id, positions] of first) {
      const others = lists.slice(1).map((m) => new Set(m!.get(id) ?? []));
      if (others.some((s) => s.size === 0)) continue;
      for (const p of positions) {
        if (others.every((s, i) => s.has(p + i + 1))) {
          let set = out.get(id);
          if (set === undefined) { set = new Set(); out.set(id, set); }
          set.add(Math.floor(p / 65536));
        }
      }
    }
    return out;
  }
}

function push(m: Map<string, number[]>, t: string, p: number): void {
  const l = m.get(t);
  if (l === undefined) m.set(t, [p]); else l.push(p);
}

function queryTerms(query: string, mode: QueryMode): string[] {
  let terms: string[];
  switch (mode) {
    case 'formula': terms = tokenizeFormula(query); break;
    case 'variable': terms = variableTokens(query); break;
    case 'term': {
      terms = [];
      for (const w of tokenizeText(query)) terms.push(...(SCIENCE_TERMS[w] ?? [w]).flatMap((x) => tokenizeText(x)));
      break;
    }
    case 'phrase': terms = tokenizeText(query).slice(0, SEARCH2_LIMITS.maxPhraseTerms); return terms;
    case 'raw': terms = query.split(/\s+/).filter((t) => /^[a-z]{1,4}:[A-Za-z0-9_.-]{1,64}$/.test(t)); break;
    default: terms = tokenizeText(query);
  }
  return [...new Set(terms)].slice(0, SEARCH2_LIMITS.maxQueryTerms);
}

/** Bounded excerpt around the first matched word; content is shown as data, never interpreted. */
export function excerpt(text: string, terms: readonly string[]): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  const max = SEARCH2_LIMITS.excerptChars;
  if (flat.length <= max) return flat;
  const lower = flat.toLowerCase();
  let at = -1;
  for (const t of terms) {
    const word = t.replace(/^(f:|v:|topic:)/, '').toLowerCase();
    if (word.length < 2) continue;
    const i = lower.indexOf(word);
    if (i >= 0 && (at < 0 || i < at)) at = i;
  }
  const start = Math.max(0, Math.min(flat.length - max, (at < 0 ? 0 : at) - Math.floor(max / 3)));
  return `${start > 0 ? '…' : ''}${flat.slice(start, start + max)}${start + max < flat.length ? '…' : ''}`;
}

function validate(r: Record2): void {
  if (!isOpaqueId(r.notebook) || !isOpaqueId(r.pageKey) || !isOpaqueId(r.snapshot)) fail('INVALID_INPUT', 'notebook, pageKey and snapshot must be opaque identifiers');
  if (!Number.isSafeInteger(r.pageIndex) || r.pageIndex < 0) fail('INVALID_INPUT', 'pageIndex must be a non-negative integer');
  if (!DATE.test(r.date)) fail('INVALID_INPUT', 'date must be YYYY-MM-DD');
  if (r.blocks.length > SEARCH2_LIMITS.maxBlocksPerRecord) fail('LIMIT_EXCEEDED', 'too many blocks');
  let chars = 0;
  r.blocks.forEach((b, i) => {
    if (typeof b.content !== 'string' || !(b.confidence >= 0 && b.confidence <= 1)) fail('INVALID_INPUT', 'invalid block');
    if (b.alternativeOf !== undefined && !(Number.isSafeInteger(b.alternativeOf) && b.alternativeOf >= 0 && b.alternativeOf < i && r.blocks[b.alternativeOf]!.alternativeOf === undefined)) fail('INVALID_INPUT', 'alternativeOf must name an earlier primary block');
    chars += b.content.length;
  });
  if (chars > SEARCH2_LIMITS.maxCharsPerRecord) fail('LIMIT_EXCEEDED', 'record too large');
}

function validateFilters(f: Filters): void {
  if (!Array.isArray(f.notebooks) || !f.notebooks.every((n) => isOpaqueId(n))) fail('INVALID_SCOPE', 'notebooks must be opaque identifiers');
  for (const d of [f.dateFrom, f.dateTo]) if (d !== undefined && !DATE.test(d)) fail('INVALID_SCOPE', 'dates must be YYYY-MM-DD');
  if (f.pageRange !== undefined && !(Number.isSafeInteger(f.pageRange.from) && Number.isSafeInteger(f.pageRange.to) && f.pageRange.from <= f.pageRange.to)) fail('INVALID_SCOPE', 'invalid page range');
}
