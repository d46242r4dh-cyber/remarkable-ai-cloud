// Agent 6 — S6 section K: adversarial review of Agent 1's E3a bounded PDF extraction (synthetic PDFs only).
//
// Every PDF here is assembled in memory from synthetic objects. The private physical PDF, its identifiers
// and its contents are never requested or accessed. These tests check what the page list may be trusted
// for: page-tree order only, never /Count, never page objects outside the tree, never stable identity.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadOptional, needs, openFinding } from './support.ts';

const DOC = 'src/extraction/pdfDocument.ts';
const VEC = 'src/extraction/vectorContent.ts';
const FIX = 'tests/fixtures/syntheticHandwriting.ts';
const P: any = await loadOptional(DOC);
const V: any = await loadOptional(VEC);
const F: any = await loadOptional(FIX);
const NEED = [DOC, VEC, FIX];

const BOX = '/MediaBox [0 0 100 100]';
const INK = new TextEncoder().encode('0 0 0 rg 10 10 m 20 10 l 20 20 l h f');
/** A minimal synthetic document: catalog 1, page tree 2, pages 3.. with one filled path each. */
function doc(opts: { kids?: number[]; count?: number | null; extra?: any[]; pages?: number; tree?: string } = {}) {
  const n = opts.pages ?? 2;
  const objs: any[] = [{ num: 1, body: '<< /Type /Catalog /Pages 2 0 R >>' }];
  const kids = opts.kids ?? Array.from({ length: n }, (_, i) => 3 + 2 * i);
  const count = opts.count === undefined ? kids.length : opts.count;
  objs.push({ num: 2, body: opts.tree ?? `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}]${count === null ? '' : ` /Count ${count}`} ${BOX} >>` });
  for (let i = 0; i < n; i++) {
    objs.push({ num: 3 + 2 * i, body: `<< /Type /Page /Parent 2 0 R /Contents ${4 + 2 * i} 0 R >>` });
    objs.push({ num: 4 + 2 * i, body: '<< >>', stream: INK });
  }
  for (const o of opts.extra ?? []) objs.push(o);
  return F.assemblePdf(objs, '<< /Root 1 0 R >>') as Uint8Array;
}
const code = (fn: () => unknown) => { try { fn(); return 'opened'; } catch (e: any) { return `${e?.code ?? e?.message ?? e}:${JSON.stringify(e?.details ?? e?.context ?? {})}`; } };

test('K control: a well-formed synthetic two-page document opens with two pages in tree order', needs(...NEED), () => {
  const d = P.openPdf(doc());
  assert.equal(d.pages.length, 2);
  assert.deepEqual(d.pages.map((p: any) => p.index), [0, 1]);
  assert.equal(d.declaredPageCount, 2);
  assert.equal(d.orphanPageObjects, 0);
  assert.ok(!d.warnings.includes('page-count-mismatch'));
  assert.ok(V.extractPageVectors(d, d.pages[0]).shapes.length > 0, 'non-vacuity: page ink is extracted');
});

test('K: a page object outside the page tree is counted as an orphan and never becomes a page', needs(...NEED), () => {
  const d = P.openPdf(doc({ extra: [{ num: 90, body: '<< /Type /Page /Parent 2 0 R /Contents 4 0 R >>' }] }));
  assert.equal(d.pages.length, 2);
  assert.equal(d.orphanPageObjects, 1);
});

test('K: /Count is reported but never trusted — a /Count larger or smaller than the tree is flagged', needs(...NEED), () => {
  for (const count of [3, 1, 0, 500]) {
    const d = P.openPdf(doc({ count }));
    assert.equal(d.pages.length, 2, `/Count ${count} did not change the page list`);
    assert.equal(d.declaredPageCount, count);
    assert.ok(d.warnings.includes('page-count-mismatch'), `/Count ${count} mismatch not flagged`);
  }
  // A missing page (dropped from /Kids, /Count left at 2) is visible only through the same untrusted file:
  const d = P.openPdf(doc({ kids: [3], count: 2 }));
  assert.equal(d.pages.length, 1);
  assert.ok(d.warnings.includes('page-count-mismatch'));
  // ...and a consistent truncation (both /Kids and /Count edited) is undetectable from the file alone.
  const t = P.openPdf(doc({ kids: [3], count: 1 }));
  assert.equal(t.pages.length, 1);
  assert.ok(!t.warnings.includes('page-count-mismatch'), 'documented limit: /Count is not independent provenance (D01d)');
});

test('K: a page listed twice in /Kids (duplicate page) and a page-tree cycle are refused', needs(...NEED), () => {
  assert.match(code(() => P.openPdf(doc({ kids: [3, 3], count: 2 }))), /invalid|cycle/i);
  const cyc = doc({ tree: `<< /Type /Pages /Kids [2 0 R] /Count 1 ${BOX} >>` });
  assert.match(code(() => P.openPdf(cyc)), /invalid|cycle/i);
});

test('K: malformed and unsupported documents fail closed (no partial page list)', needs(...NEED), () => {
  const good = Buffer.from(doc());
  const cases: [string, Uint8Array][] = [
    ['no header', good.subarray(9)],
    ['truncated mid-stream', good.subarray(0, Math.floor(good.length * 0.6))],
    ['no trailer', Buffer.from(good.toString('latin1').replace(/trailer[\s\S]*$/, ''), 'latin1')],
    ['encrypted', Buffer.from(good.toString('latin1').replace('<< /Root 1 0 R >>', '<< /Root 1 0 R /Encrypt 99 0 R >>'), 'latin1')],
    ['bad stream length', Buffer.from(good.toString('latin1').replace(/\/Length (\d+)/, (_m, n) => `/Length ${Number(n) + 50}`), 'latin1')],
    ['kid not a reference', doc({ tree: `<< /Type /Pages /Kids [<< /Type /Page >>] /Count 1 ${BOX} >>` })],
    ['no page tree', doc({ tree: '<< /Type /Catalog >>' })],
  ];
  for (const [name, bytes] of cases) assert.notEqual(code(() => P.openPdf(bytes)), 'opened', `${name} opened`);
});

test('K: a deep page tree and an excessive page count hit bounded limits rather than exhausting resources', needs(...NEED), () => {
  // 40 nested /Pages nodes: deeper than maxPageTreeDepth (16).
  const objs: any[] = [{ num: 1, body: '<< /Type /Catalog /Pages 2 0 R >>' }];
  for (let i = 0; i < 40; i++) objs.push({ num: 2 + i, body: `<< /Type /Pages /Kids [${3 + i} 0 R] /Count 1 ${BOX} >>` });
  objs.push({ num: 42, body: '<< /Type /Page >>' });
  assert.match(code(() => P.openPdf(F.assemblePdf(objs, '<< /Root 1 0 R >>'))), /TOO_LARGE.*page-tree-depth/);
  assert.match(code(() => P.openPdf(doc({ pages: 6 }), { limits: { maxPages: 5 } })), /limit|pages/i);
  // Callers may lower limits but never raise them.
  assert.equal(P.effectiveLimits({ maxPages: 10_000 }).maxPages, P.PDF_LIMITS.maxPages);
});

test('K: a page with no content stream yields no ink — it is not evidence that the page is unchanged or blank on paper', needs(...NEED), () => {
  const objs: any[] = [
    { num: 1, body: '<< /Type /Catalog /Pages 2 0 R >>' },
    { num: 2, body: `<< /Type /Pages /Kids [3 0 R] /Count 1 ${BOX} >>` },
    { num: 3, body: '<< /Type /Page /Parent 2 0 R >>' },
  ];
  const d = P.openPdf(F.assemblePdf(objs, '<< /Root 1 0 R >>'));
  assert.equal(d.pages.length, 1);
  assert.equal(V.extractPageVectors(d, d.pages[0]).shapes.length, 0);
});

test('K: the page list carries no stable native page identifier (identity must come from elsewhere)', needs(...NEED), () => {
  const d = P.openPdf(doc());
  const keys = Object.keys(d.pages[0]);
  assert.ok(!keys.some((k) => /id|uuid|guid/i.test(k)), `page exposes ${keys.join(',')}`);
});

test('S6-K07 (TODO): a duplicate object definition that shadows a page\'s content is reported, not silently resolved',
  openFinding('S6-K07', ...NEED), () => {
    // Object 4 (page 0 content) defined twice: the later, empty definition silently replaces the ink.
    const d = P.openPdf(doc({ extra: [{ num: 4, body: '<< >>', stream: new TextEncoder().encode('') }] }));
    assert.equal(V.extractPageVectors(d, d.pages[0]).shapes.length > 0 || d.warnings.some((w: string) => /duplicate|shadow|increment/i.test(w)), true,
      `page 0 ink silently replaced by a later duplicate object; warnings=${JSON.stringify(d.warnings)}`);
  });
