import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { renderResponsePdf } from '../../../src/output/compose/index.ts';
import { HEAD_WINDOW, TAIL_WINDOW, XREF_WINDOW, parseStartxref, validatePdfFormat } from '../../../src/export/pdfFormat.ts';
import { PHYSICAL_PACK } from '../../fixtures/compose/physicalPack.ts';

const latin1 = (b: Uint8Array) => { let s = ''; for (const x of b) s += String.fromCharCode(x); return s; };
function valid(pdf: Uint8Array): boolean {
  const tail = pdf.subarray(Math.max(0, pdf.length - TAIL_WINDOW));
  const off = parseStartxref(tail, pdf.length);
  return validatePdfFormat({ size: pdf.length, head: pdf.subarray(0, HEAD_WINDOW), tail, xref: off === null ? null : pdf.subarray(off, off + XREF_WINDOW), maxBytes: 10_000_000 }).ok;
}

describe('physical-rendering acceptance pack (synthetic)', () => {
  test('covers every area the device check needs', () => {
    const subjects = new Set(PHYSICAL_PACK.map((i) => i.subject));
    for (const s of ['mathematics', 'physics', 'biology', 'diagrams', 'graphs', 'long', 'typography'] as const) assert.ok(subjects.has(s), s);
    assert.ok(PHYSICAL_PACK.some((i) => i.pages > 1), 'at least one item crosses a page boundary');
  });

  test('ids are unique file-safe stems and every item has a checklist', () => {
    const ids = PHYSICAL_PACK.map((i) => i.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const i of PHYSICAL_PACK) {
      assert.match(i.id, /^[a-z0-9-]{3,40}$/);
      assert.ok(i.checks.length >= 2, i.id);
      assert.equal(i.response.provenance.recognition, 'mock', 'synthetic only');
    }
  });

  for (const item of PHYSICAL_PACK) {
    test(`${item.id}: renders a valid, deterministic PDF with the expected page count`, () => {
      const a = renderResponsePdf(item.response), b = renderResponsePdf(item.response);
      assert.ok(valid(a));
      assert.deepEqual(a, b, 'identical bytes on re-render');
      const s = latin1(a);
      assert.equal((s.match(/\/Type \/Page\b/g) ?? []).length, item.pages);
      assert.match(s, new RegExp(`Page 1 of ${item.pages}`));
    });
  }

  test('figures in the pack validate, except the one that demonstrates rejection', () => {
    for (const item of PHYSICAL_PACK) {
      for (const b of item.response.blocks) {
        if (b.type !== 'figure') continue;
        assert.equal(b.figure.ok, item.id !== 't2-fallbacks', `${item.id}: ${b.figure.ok ? '' : b.figure.problems.join('; ')}`);
      }
    }
  });
});

describe('P1e section G: clipping, overflow, grayscale and extraction (measured, no viewer needed)', async () => {
  const { inspectPdf } = await import('../../fixtures/compose/pdfInspect.ts');
  const { execFileSync } = await import('node:child_process');
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const MARGIN = 20; // every mark keeps at least this distance from the page edge

  test('the pack covers the P1e areas', () => {
    const subjects = new Set(PHYSICAL_PACK.map((i) => i.subject));
    for (const s of ['tutoring', 'stress'] as const) assert.ok(subjects.has(s), s);
    for (const id of ['m3-dense', 'm4-long-derivation', 's1-guided-tutoring', 's2-check-my-work', 's3-practice-paper', 'b2-dihybrid', 'x1-overflow']) assert.ok(PHYSICAL_PACK.some((i) => i.id === id), id);
  });

  for (const item of PHYSICAL_PACK) {
    test(`${item.id}: no clipping (all ink ≥ ${MARGIN} pt inside the page), grayscale only, no invalid operators`, () => {
      const pages = inspectPdf(renderResponsePdf(item.response));
      assert.equal(pages.length, item.pages);
      for (const [i, pg] of pages.entries()) {
        assert.ok(pg.ink !== null && pg.textRuns > 0, `${item.id} p${i + 1}: page has content`);
        assert.ok(pg.ink!.minX >= MARGIN && pg.ink!.maxX <= pg.width - MARGIN, `${item.id} p${i + 1}: x ${pg.ink!.minX.toFixed(1)}..${pg.ink!.maxX.toFixed(1)} of ${pg.width}`);
        assert.ok(pg.ink!.minY >= MARGIN && pg.ink!.maxY <= pg.height - MARGIN, `${item.id} p${i + 1}: y ${pg.ink!.minY.toFixed(1)}..${pg.ink!.maxY.toFixed(1)} of ${pg.height}`);
        assert.deepEqual(pg.colourOps, [], 'DeviceGray only (e-ink)');
        assert.ok([...pg.grays].every((g) => g >= 0 && g <= 1));
        assert.deepEqual(pg.invalid, []);
      }
    });
  }

  test('overflow stress: an unbroken token and an unbreakable product stay inside the margins', () => {
    const r = PHYSICAL_PACK.find((i) => i.id === 'x1-overflow')!.response;
    for (const b of r.blocks) {
      const pg = inspectPdf(renderResponsePdf({ ...r, blocks: [b] }))[0]!;
      assert.ok(pg.ink!.maxX <= pg.width - MARGIN, `${b.type}: ${pg.ink!.maxX.toFixed(1)}`);
    }
  });

  let pdftotext = true;
  try { execFileSync('pdftotext', ['-v'], { stdio: 'ignore' }); } catch { pdftotext = false; }
  test('text extraction (pdftotext): tutoring pages never extract the withheld answer; the long derivation is complete', { skip: pdftotext ? false : 'pdftotext not installed' }, () => {
    const dir = mkdtempSync(join(tmpdir(), 'a2-pack-'));
    try {
      const text = (id: string) => {
        const f = join(dir, `${id}.pdf`);
        writeFileSync(f, renderResponsePdf(PHYSICAL_PACK.find((i) => i.id === id)!.response));
        return execFileSync('pdftotext', ['-layout', f, '-'], { encoding: 'utf8' });
      };
      for (const id of ['s1-guided-tutoring', 's2-check-my-work']) {
        const t = text(id);
        assert.doesNotMatch(t.replace(/\s+/g, ''), /x=9/, `${id}: withheld answer extracted`);
        assert.match(t, /General knowledge \(AI-generated, not verified\)/);
      }
      const d = text('m4-long-derivation');
      assert.match(d, /Each line follows/);
      assert.match(d, /End of derivation\./);
      assert.match(d, /Page 2 of 2/);
      const paper = text('s3-practice-paper');
      for (const n of [1, 2, 3, 4, 5, 6]) assert.match(paper, new RegExp(`Question ${n}\\b`), `question ${n}`);
      assert.match(paper, /answer key is a separate document/);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
