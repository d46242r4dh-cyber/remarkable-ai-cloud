// Stage 1C-5: basic PDF format validation (pure). Synthetic bytes only.

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  HEAD_WINDOW,
  PDF_MIN_BYTES,
  TAIL_WINDOW,
  XREF_WINDOW,
  parseStartxref,
  validatePdfFormat,
} from '../../src/export/pdfFormat.ts';
import type { PdfFormatResult } from '../../src/export/pdfFormat.ts';
import { syntheticPdf } from '../fixtures/syntheticPdf.ts';

const CAP = 64 * 1024 * 1024;

/** Mirrors the storage module: bounded windows of a whole byte array. */
function check(bytes: Uint8Array, maxBytes = CAP): PdfFormatResult {
  const size = bytes.byteLength;
  const head = bytes.subarray(0, Math.min(size, HEAD_WINDOW));
  const tail = bytes.subarray(size - Math.min(size, TAIL_WINDOW));
  const offset = parseStartxref(tail, size);
  const xref = offset === null ? null : bytes.subarray(offset, Math.min(size, offset + XREF_WINDOW));
  return validatePdfFormat({ size, head, tail, xref, maxBytes });
}

function latin1(text: string): Buffer {
  return Buffer.from(text, 'latin1');
}

describe('basic PDF format validation: accepted', () => {
  test('a minimal PDF with an xref table passes every check', () => {
    const result = check(syntheticPdf());
    assert.equal(result.ok, true);
    assert.equal(result.version, '1.7');
    assert.equal(result.failure, null);
    assert.deepEqual({ ...result.checks }, {
      header: 'pass', noMarkupSignature: 'pass', size: 'pass', eofMarker: 'pass', startxref: 'pass', xrefTarget: 'pass',
    });
    assert.ok(Object.isFrozen(result) && Object.isFrozen(result.checks));
  });

  test('every header version 1.0 to 1.7 and 2.0 is accepted', () => {
    for (const version of ['1.0', '1.1', '1.2', '1.3', '1.4', '1.5', '1.6', '1.7', '2.0']) {
      const result = check(syntheticPdf({ version }));
      assert.equal(result.ok, true, version);
      assert.equal(result.version, version);
    }
  });

  test('a cross-reference stream object at the startxref offset is accepted', () => {
    assert.equal(check(syntheticPdf({ xrefStream: true })).ok, true);
  });

  test('trailing whitespace after %%EOF is accepted', () => {
    for (const trailing of ['', '\n', '\r\n', '\r\n  \t\n', '\x00\x00']) {
      assert.equal(check(syntheticPdf({ trailing })).ok, true, JSON.stringify(trailing));
    }
  });

  test('a file larger than both windows is checked through the windows only', () => {
    const bytes = syntheticPdf({ padBytes: 64 * 1024 });
    assert.ok(bytes.byteLength > HEAD_WINDOW + TAIL_WINDOW);
    assert.equal(check(bytes).ok, true);
  });

  test('a header after leading bytes but inside the first 1,024 bytes is accepted', () => {
    const bytes = Buffer.concat([latin1('\x00'.repeat(10)), syntheticPdf()]);
    // the startxref offset now points 10 bytes early: a correct file would shift it too
    const shifted = latin1(bytes.toString('latin1').replace(/startxref\n(\d+)/, (_m, n: string) => `startxref\n${Number(n) + 10}`));
    assert.equal(check(shifted).ok, true);
  });
});

describe('basic PDF format validation: refused', () => {
  test('a missing or unsupported header fails', () => {
    const noHeader = latin1(syntheticPdf().toString('latin1').replace('%PDF-1.7', '%XYZ-1.7'));
    assert.equal(check(noHeader).failure, 'header');
    for (const version of ['1.8', '1.70', '3.0', '0.9', '2.1']) {
      assert.equal(check(syntheticPdf({ version })).checks.header, 'fail', version);
    }
  });

  test('a header beyond the first 1,024 bytes fails', () => {
    const late = Buffer.concat([latin1(' '.repeat(HEAD_WINDOW)), syntheticPdf()]);
    assert.equal(check(late).checks.header, 'fail');
  });

  test('HTML and JSON bodies are refused even with plausible markers', () => {
    const html = latin1(`<!DOCTYPE html><html><body>%PDF-1.7 error</body></html>${' '.repeat(200)}`);
    const json = latin1(`{"error":"%PDF-1.7 not found","pad":"${'x'.repeat(200)}"}`);
    const array = latin1(`[ "%PDF-1.7" ${' '.repeat(200)}]`);
    for (const bytes of [html, json, array]) {
      const result = check(bytes);
      assert.equal(result.ok, false);
      assert.equal(result.checks.noMarkupSignature, 'fail');
    }
    const leadingSpaceHtml = latin1(`  \n<html>${'x'.repeat(200)}`);
    assert.equal(check(leadingSpaceHtml).checks.noMarkupSignature, 'fail');
  });

  test('any body starting with "<" is refused, even without a known markup tag', () => {
    const xmlish = latin1(`<error code="500">%PDF-1.7 ${'x'.repeat(200)}</error>`);
    assert.equal(check(xmlish).checks.noMarkupSignature, 'fail');
  });


  test('a PDF with an HTML error page appended fails (contradictory markers)', () => {
    const bytes = Buffer.concat([syntheticPdf(), latin1('<html><body>Error</body></html>\n')]);
    const result = check(bytes);
    assert.equal(result.ok, false);
    assert.equal(result.checks.noMarkupSignature, 'fail');
  });

  test('markup only in the tail (before a valid trailer) fails: contradictory markers', () => {
    const line = `%${'s'.repeat(62)}\n`;
    const markup = `%<html><body>Error</body></html>${' '.repeat(31)}\n`;
    const text = syntheticPdf({ padBytes: 4096 }).toString('latin1');
    const at = text.lastIndexOf(line);
    const bytes = latin1(text.slice(0, at) + markup + text.slice(at + line.length));
    assert.equal(markup.length, line.length, 'offsets unchanged');
    const result = check(bytes);
    assert.equal(result.checks.eofMarker, 'pass');
    assert.equal(result.checks.startxref, 'pass');
    assert.equal(result.checks.noMarkupSignature, 'fail');
  });


  test('size below the minimum or above the cap fails', () => {
    const tiny = latin1('%PDF-1.7\nstartxref\n1\n%%EOF\n');
    assert.ok(tiny.byteLength < PDF_MIN_BYTES);
    assert.equal(check(tiny).failure, 'size');
    const bytes = syntheticPdf();
    assert.equal(check(bytes, bytes.byteLength).ok, true);
    assert.equal(check(bytes, bytes.byteLength - 1).failure, 'size');
  });

  test('windows that do not match the declared size fail (never trusted)', () => {
    const bytes = syntheticPdf();
    const result = validatePdfFormat({ size: bytes.byteLength + 5, head: bytes, tail: bytes, xref: null, maxBytes: CAP });
    assert.equal(result.checks.size, 'fail');
    assert.equal(result.ok, false);
  });

  test('a missing %%EOF or data after it fails', () => {
    const noEof = latin1(syntheticPdf().toString('latin1').replace('%%EOF', '%%EOX'));
    assert.equal(check(noEof).checks.eofMarker, 'fail');
    const junk = syntheticPdf({ trailing: '\nGARBAGE\n' });
    assert.equal(check(junk).checks.eofMarker, 'fail');
  });

  test('truncated files fail (tail cut at several points)', () => {
    const bytes = syntheticPdf({ padBytes: 4096 });
    // cut 1 would only remove the optional newline after %%EOF (still a valid file)
    for (const cut of [2, 6, 20, 60, 200, 2000]) {
      const truncated = bytes.subarray(0, bytes.byteLength - cut);
      assert.equal(check(truncated).ok, false, `cut ${cut}`);
    }
  });

  test('startxref missing, non-numeric, zero, too long, or not before the keyword fails', () => {
    const missing = latin1(syntheticPdf().toString('latin1').replace('startxref', 'startxrfe'));
    assert.equal(check(missing).checks.startxref, 'fail');
    for (const startxref of ['abc', '0', '-5', '1e3', '1234567890123456', '99999999']) {
      assert.equal(check(syntheticPdf({ startxref })).checks.startxref, 'fail', startxref);
    }
    const bytes = syntheticPdf();
    const keyword = bytes.toString('latin1').lastIndexOf('startxref');
    assert.equal(check(syntheticPdf({ startxref: String(keyword) })).checks.startxref, 'fail', 'offset at the keyword');
  });

  test('an offset that does not point at xref or an object fails', () => {
    const result = check(syntheticPdf({ startxref: '20' }));
    assert.equal(result.checks.startxref, 'pass');
    assert.equal(result.checks.xrefTarget, 'fail');
    assert.equal(result.failure, 'xref-target');
  });

  test('an accepted offset without its window fails (the window is required)', () => {
    const bytes = syntheticPdf();
    const result = validatePdfFormat({ size: bytes.byteLength, head: bytes, tail: bytes, xref: null, maxBytes: CAP });
    assert.equal(result.checks.xrefTarget, 'fail');
    assert.equal(result.ok, false);
  });

  test('parseStartxref refuses impossible sizes', () => {
    const bytes = syntheticPdf();
    assert.equal(parseStartxref(bytes, 0), null);
    assert.equal(parseStartxref(bytes, bytes.byteLength - 1), null, 'tail longer than the file');
    assert.equal(parseStartxref(bytes, Number.MAX_SAFE_INTEGER + 2), null);
  });

  test('never throws for arbitrary bytes (deterministic pseudo-random inputs)', () => {
    let seed = 0x7f3a;
    const rand = () => (seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32;
    for (let i = 0; i < 300; i++) {
      const size = Math.floor(rand() * 600);
      const bytes = new Uint8Array(size);
      for (let j = 0; j < size; j++) bytes[j] = Math.floor(rand() * 256);
      if (i % 3 === 0 && size > 20) bytes.set(latin1('%PDF-1.4\n'), 0);
      const result = check(bytes);
      assert.equal(typeof result.ok, 'boolean');
    }
  });
});
