// Agent 10 design tooling (UX10.3 section B). Not production code; not part of `npm test`.
// Renders tests/fixtures/agent10/renderer-remediation/*.json with AGENT 2's OWN renderer (separate read-only checkout)
// and measures each acceptance requirement on the PDF:
//   no-new-question-marks    pdftotext output has no more "?" than the fixture's own strings (substituted glyphs)
//   same-page                the two strings start on the same page
//   not-contains             none of the strings occur in the extracted text
//   max-occurrences-per-page a string occurs at most N times on any page
//   first-line-not-matching  the first non-empty text line of page 1 does not match the pattern
//   layout-contains          pdftotext -layout output contains the string (spacing-sensitive)
//   minus-gap-balance        ink gaps (300 dpi raster) before and after each standalone minus differ by ≤ tol pt
//   min-font-size            every Tf size in the content streams is ≥ min (reports the smallest and where)
//   no-standalone-command-line  no layout line (title, running header and body included) is only a command word
//   min-pages                the PDF has at least min pages (so a running header is exercised)
// Uses the system pdftotext (poppler) already present for rasterising; no new dependency.
//
//   node prototypes/agent10/tools/check-remediation.mjs <agent2-checkout> <output-dir>
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const [checkout, outArg] = process.argv.slice(2);
if (!checkout || !outArg) { console.error('usage: check-remediation.mjs <agent2-checkout> <output-dir>'); process.exit(2); }
const out = resolve(outArg);
if (out.startsWith(resolve(fileURLToPath(new URL('../../..', import.meta.url))))) { console.error('refusing to write inside the repository'); process.exit(2); }
const compose = await import(pathToFileURL(join(resolve(checkout), 'src/output/compose/index.ts')).href);
const FIX = fileURLToPath(new URL('../../../tests/fixtures/agent10/renderer-remediation/', import.meta.url));
mkdirSync(out, { recursive: true });

const strings = (v, acc = []) => (typeof v === 'string' ? acc.push(v) : Array.isArray(v) ? v.forEach((x) => strings(x, acc)) : v && typeof v === 'object' ? Object.values(v).forEach((x) => strings(x, acc)) : 0, acc);
const text = (pdf, layout = false) => execFileSync('pdftotext', [...(layout ? ['-layout'] : []), '-enc', 'UTF-8', pdf, '-'], { encoding: 'utf8' });
const pages = (t) => t.split('\f');

function measure(check, pdfPath, pdfBytes, fx) {
  const raw = text(pdfPath);
  switch (check.check) {
    case 'no-standalone-command-line': {
      // Same idea as Agent 2 commandSkeleton, simplified: letters only, upper case, per layout line.
      const cmds = new Set(['ANSWER', 'LOCKAI', 'UNLOCKAI']);
      const hits = text(pdfPath, true).split('\n').map((l) => l.trim()).filter((l) => l && cmds.has(l.normalize('NFKC').toUpperCase().replace(/[^A-Z]/g, '')));
      return { pass: hits.length === 0, detail: hits.length ? `standalone command lines: ${hits.map((h) => JSON.stringify(h)).join(', ')}` : 'none' };
    }
    case 'min-pages': {
      const n = pages(raw).filter((t) => t.trim()).length;
      return { pass: n >= check.min, detail: `${n} pages` };
    }
    case 'no-new-question-marks': {
      const src = strings(fx.response.blocks).join(' ').split('?').length - 1;
      const got = raw.split('?').length - 1;
      return { pass: got <= src, detail: `"?" in PDF ${got}, in source ${src}` };
    }
    case 'same-page': {
      const pg = pages(raw);
      const a = pg.findIndex((p) => p.includes(check.first)), b = pg.findIndex((p) => p.includes(check.second));
      return { pass: a >= 0 && a === b, detail: `"${check.first}" on page ${a + 1}, "${check.second}" on page ${b + 1}` };
    }
    case 'not-contains': {
      const found = check.values.filter((v) => raw.includes(v));
      return { pass: found.length === 0, detail: found.length ? `found ${found.map((v) => JSON.stringify(v)).join(', ')}` : 'none found' };
    }
    case 'max-occurrences-per-page': {
      const counts = pages(raw).map((p) => p.split(check.value).length - 1);
      return { pass: Math.max(...counts) <= check.max, detail: `per page ${counts.filter((c, i) => i < counts.length - 1 || c).join(', ')}` };
    }
    case 'first-line-not-matching': {
      const first = raw.split('\n').map((s) => s.trim()).find(Boolean) ?? '';
      return { pass: !new RegExp(check.pattern).test(first), detail: `first line "${first}"` };
    }
    case 'layout-contains': {
      const lay = text(pdfPath, true).replace(/[ \t]+/g, ' ');
      const missing = check.values.filter((v) => !lay.includes(v));
      return { pass: missing.length === 0, detail: missing.length ? `not found with standard spacing: ${missing.join(', ')}` : 'found' };
    }
    case 'minus-gap-balance': {
      // Ink-based: rasterise page 1 at 300 dpi (pdftoppm, grayscale PGM), locate each standalone minus with pdftotext -bbox,
      // and measure the blank space between the ink of the previous word, the minus, and the next word.
      const xml = execFileSync('pdftotext', ['-bbox', '-f', '1', '-l', '1', pdfPath, '-'], { encoding: 'utf8' });
      const words = [...xml.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g)].map((m) => ({ x0: +m[1], y0: +m[2], x1: +m[3], y1: +m[4], w: m[5] }));
      const pgm = execFileSync('pdftoppm', ['-r', '300', '-gray', '-f', '1', '-l', '1', pdfPath], { maxBuffer: 64 * 1024 * 1024 });
      const hdr = pgm.toString('latin1', 0, 64).match(/^P5\s+(\d+)\s+(\d+)\s+(\d+)\s/);
      const W = +hdr[1], off = hdr[0].length, k = 300 / 72;
      const dark = (x, y0, y1) => { for (let y = Math.round(y0 * k); y <= Math.round(y1 * k); y++) if (pgm[off + y * W + x] < 128) return true; return false; };
      const inkEdges = (wd, y0, y1) => { let a = -1, b = -1; for (let x = Math.floor(wd.x0 * k); x <= Math.ceil(wd.x1 * k); x++) if (dark(x, y0, y1)) { if (a < 0) a = x; b = x; } return [a / k, b / k]; };
      const gaps = [];
      for (let i = 1; i < words.length - 1; i++) {
        const [p, c, nx] = [words[i - 1], words[i], words[i + 1]];
        if (!/^[−–]$/.test(c.w) || !/\d$/.test(p.w) || !/^\d/.test(nx.w) || Math.abs(p.y1 - c.y1) > 2 || Math.abs(nx.y1 - c.y1) > 2) continue;
        const y0 = Math.min(p.y0, nx.y0), y1 = Math.max(p.y1, nx.y1);
        const [, pr] = inkEdges(p, y0, y1), [cl, cr] = inkEdges(c, y0, y1), [nl] = inkEdges(nx, y0, y1);
        gaps.push({ before: cl - pr, after: nl - cr });
      }
      const worst = gaps.reduce((m, g) => Math.max(m, Math.abs(g.after - g.before)), 0);
      return { pass: gaps.length > 0 && worst <= (check.tol ?? 1), detail: `${gaps.length} minus signs; worst ink-gap difference ${worst.toFixed(2)} pt (before/after: ${gaps.map((g) => `${g.before.toFixed(1)}/${g.after.toFixed(1)}`).join(', ')})` };
    }
    case 'min-font-size': {
      const s = Buffer.from(pdfBytes).toString('latin1');
      const sizes = [...s.matchAll(/\/F\d+ ([0-9.]+) Tf\s*(\((?:\\.|[^\\)])*\))?/g)].map((m) => ({ size: Number(m[1]), sample: (m[2] ?? '').slice(1, 40) }));
      const small = sizes.filter((x) => x.size < check.min);
      const min = Math.min(...sizes.map((x) => x.size));
      const uniq = [...new Map(small.map((x) => [x.size + x.sample.slice(0, 12), x])).values()].slice(0, 4);
      return { pass: small.length === 0, detail: `smallest ${min} pt; ${small.length} runs below ${check.min} pt${uniq.length ? ' e.g. ' + uniq.map((x) => `${x.size} pt "${x.sample}"`).join('; ') : ''}` };
    }
    default: return { pass: false, detail: `unknown check ${check.check}` };
  }
}

const report = [];
for (const file of readdirSync(FIX).filter((f) => f.endsWith('.json')).sort()) {
  const fx = JSON.parse(readFileSync(join(FIX, file), 'utf8'));
  const blocks = fx.response.blocks.map((b) => (b.type === 'figure' ? { type: 'figure', figure: compose.validateFigure(b.spec) } : b));
  const pdf = compose.renderResponsePdf({ ...fx.response, blocks });
  const path = join(out, `${fx.id}.pdf`);
  writeFileSync(path, pdf);
  const results = fx.acceptance.map((c) => ({ check: c.check, ...measure(c, path, pdf, fx) }));
  const pass = results.every((r) => r.pass);
  const asExpected = fx.expect === 'pass-now' ? pass : !pass;
  report.push({ id: fx.id, finding: fx.finding, expect: fx.expect, pass, asExpected, results });
  console.log(`${fx.id.padEnd(34)} ${pass ? 'PASS' : 'FAIL'}  (expected ${fx.expect}${asExpected ? '' : ' — UNEXPECTED'})  ${results.map((r) => r.detail).join(' | ')}`);
}
writeFileSync(join(out, 'remediation-report.json'), JSON.stringify(report, null, 2));
const unexpected = report.filter((r) => !r.asExpected);
console.log(`${report.length} fixtures; ${unexpected.length} unexpected (an unexpected PASS on a "before" fixture means Agent 2 fixed the finding)`);
