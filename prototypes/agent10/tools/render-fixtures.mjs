// Agent 10 design tooling (UX10.2 section C). Not production code; not part of `npm test`.
// Renders Agent 10's synthetic renderer fixtures with AGENT 2's OWN renderer, from a separate
// read-only checkout of Agent 2's branch. Agent 10 does not build or modify a renderer.
//
//   node prototypes/agent10/tools/render-fixtures.mjs <agent2-checkout> <output-dir> [fixture-set]
//   fixture-set: 'renderer' (default, prototypes 01-15), 'renderer-advanced' (UX10.2 D/E/F)
//   or 'renderer-protection' (UX10.2 H: paired unsafe/safe visual-protection cases)
//
// For each tests/fixtures/agent10/renderer/*.json it:
//   1. validates every figure spec with Agent 2's validateFigure;
//   2. renders the response with renderResponsePdf into <output-dir> (never into the repository:
//      PDFs are forbidden by the privacy scan);
//   3. checks the protected-content list against every string in the response blocks;
//   4. writes <output-dir>/report.json (figure problems, page count, bytes, leaks).
// PDF-level text checks (e.g. glyphs that become "?") are done afterwards with pdftotext.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const [checkout, outArg, set = 'renderer'] = process.argv.slice(2);
if (!/^renderer(-advanced|-protection)?$/.test(set)) { console.error('fixture-set must be renderer, renderer-advanced or renderer-protection'); process.exit(2); }
if (!checkout || !outArg) { console.error('usage: render-fixtures.mjs <agent2-checkout> <output-dir>'); process.exit(2); }
const out = resolve(outArg);
if (out.startsWith(resolve(fileURLToPath(new URL('../../..', import.meta.url))))) { console.error('refusing to write inside the repository'); process.exit(2); }
const compose = await import(pathToFileURL(join(resolve(checkout), 'src/output/compose/index.ts')).href);
const FIX = fileURLToPath(new URL(`../../../tests/fixtures/agent10/${set}/`, import.meta.url));
mkdirSync(out, { recursive: true });

// LaTeX is flattened before matching, so "5 \times 0.40 = 2.0\,\mathrm{m/s}" is seen as "5 × 0.40 = 2.0 m/s"
// (UX10.2 H finding: the first run missed a leak inside a latex block).
const flat = (s) => s.replace(/\\(?:mathrm|text|mathbf|operatorname)\{([^}]*)\}/g, '$1').replace(/\\d?frac\{([^}]*)\}\{([^}]*)\}/g, '$1/$2')
  .replace(/\\times/g, '×').replace(/\\cdot/g, '·').replace(/\\(?:left|right|Big|big)/g, '').replace(/\\[,;:! ]/g, ' ').replace(/[{}]/g, '');
const norm = (s) => flat(s).normalize('NFKC').replace(/[−–]/g, '-').replace(/\s+/g, ' ').toLowerCase();
function strings(v, acc = []) {
  if (typeof v === 'string') acc.push(v);
  else if (Array.isArray(v)) v.forEach((x) => strings(x, acc));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => strings(x, acc));
  return acc;
}

// Visual channels (UX10.2 H, VISUAL-ANSWER-PROTECTION.md). Figure data are numbers, so the text check above
// cannot see them. `numeric` = protected numbers; `graphAllowed: false` = any graph/motion-graph is a leak.
// Heuristic only: it finds values printed or plotted in figure data; it cannot judge meaning.
function visualLeaks(p, blocks) {
  const found = [];
  const nums = (p.numeric ?? []).map(Number);
  const tol = p.tolerance ?? 0.05;
  const hit = (v) => typeof v === 'number' && nums.some((n) => Math.abs(v - n) <= tol);
  for (const b of blocks) {
    if (b.type !== 'figure') continue;
    const f = b.spec;
    if (p.graphAllowed === false && (f.kind === 'graph' || f.kind === 'motion-graph')) found.push(`figure:${f.kind} shown while graphs are withheld`);
    if (f.kind === 'graph') {
      for (const m of f.marks ?? []) if (hit(m.x) || hit(m.y)) found.push(`graph mark at (${m.x}, ${m.y})`);
      for (const s of f.series ?? []) {
        const pts = s.points ?? [];
        for (let i = 1; i < pts.length; i++) {
          const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
          if (y0 === 0 && hit(x0)) found.push(`series "${s.label}" passes through root x=${x0}`);
          else if (y0 * y1 < 0) { const xr = x0 - (y0 * (x1 - x0)) / (y1 - y0); if (hit(xr)) found.push(`series "${s.label}" crosses zero at x≈${xr.toFixed(2)}`); }
        }
      }
      if ((f.series ?? []).length >= 2 && p.intersections) {
        const [a, c] = f.series; const ys = new Map(c.points.map(([x, y]) => [x, y]));
        for (let i = 1; i < a.points.length; i++) {
          const [x0, y0] = a.points[i - 1], [x1, y1] = a.points[i];
          if (!ys.has(x0) || !ys.has(x1)) continue;
          const d0 = y0 - ys.get(x0), d1 = y1 - ys.get(x1);
          if (d0 === 0 && hit(x0)) found.push(`series intersect at x=${x0}`);
          else if (d0 * d1 < 0) { const xr = x0 - (d0 * (x1 - x0)) / (d1 - d0); if (hit(xr)) found.push(`series intersect at x≈${xr.toFixed(2)}`); }
        }
      }
    }
    if (f.kind === 'free-body') for (const fo of f.forces ?? []) if (hit(fo.magnitude)) found.push(`force ${fo.label} magnitude ${fo.magnitude}`);
    if (f.kind === 'vectors') for (const v of f.vectors ?? []) if (hit(Math.hypot(v.x, v.y))) found.push(`vector ${v.label} length`);
    if (f.kind === 'circuit') for (const e of JSON.stringify(f.elements).matchAll(/"value":(-?[0-9.]+)/g)) if (hit(Number(e[1]))) found.push(`circuit value ${e[1]}`);
    if (f.kind === 'punnett' && p.punnettWithheld) found.push('filled Punnett grid shown while the grid is withheld');
    if (f.kind === 'table') for (const row of f.rows ?? []) for (const cell of row) { const v = Number(String(cell).replace(/[^0-9.\-]/g, '')); if (/[0-9]/.test(String(cell)) && hit(v)) found.push(`table cell "${cell}"`); }
  }
  return found;
}

// UX10.3 K: opt-in equivalent forms of protected values (heuristic; a fixed small table, not a maths engine).
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const FRACTION_WORDS = { 0.5: ['a half', 'one half'], 0.25: ['a quarter', 'one quarter', 'one in four'], 0.75: ['three quarters'], 0.375: ['three eighths', 'three in eight'] };
const UNIT_FACTORS = { 'm/s': [[100, 'cm/s'], [3.6, 'km/h']], N: [[0.001, 'kN']], kg: [[1000, 'g']], m: [[100, 'cm'], [0.001, 'km']], J: [[0.001, 'kJ']] };
const fmt = (v) => String(Math.round(v * 1e6) / 1e6);
function equivalents(p) {
  const want = new Set(p.equivalents ?? []);
  const out = [];
  for (const n of p.numeric ?? []) {
    if (want.has('words') && Number.isInteger(n) && n >= 0 && n < WORDS.length) out.push(WORDS[n]);
    if (want.has('words') || want.has('percent')) out.push(...(FRACTION_WORDS[n] ?? []));
    if (want.has('percent') && n > 0 && n < 1) out.push(`${fmt(n * 100)} %`, `${fmt(n * 100)}%`, `${fmt(n * 100)} percent`, `${fmt(n * 100)} per cent`, fmt(n));
  }
  if (want.has('units')) for (const { value, unit } of p.units ?? []) for (const [k, u] of UNIT_FACTORS[unit] ?? []) out.push(`${fmt(value * k)} ${u}`);
  if (want.has('radical') && p.radical) {
    const r = Math.sqrt(p.radical.of);
    out.push(r.toFixed(1), r.toFixed(2), r.toFixed(3), `root ${p.radical.of}`, `square root of ${p.radical.of}`, `sqrt(${p.radical.of})`);
  }
  if (want.has('letters') && p.letter) for (const f of ['option ', 'answer ', 'choice ', '(']) out.push(`${f}${p.letter}${f === '(' ? ')' : ''}`);
  return out;
}

const report = [];
for (const file of readdirSync(FIX).filter((f) => f.endsWith('.json')).sort()) {
  const fx = JSON.parse(readFileSync(join(FIX, file), 'utf8'));
  const figureProblems = [];
  const blocks = fx.response.blocks.map((b) => {
    if (b.type !== 'figure') return b;
    const check = compose.validateFigure(b.spec);
    if (!check.ok) figureProblems.push({ title: check.title, problems: check.problems });
    else if (check.notes.length) figureProblems.push({ title: check.figure.title, notes: check.notes });
    return { type: 'figure', figure: check };
  });
  const response = { ...fx.response, blocks };
  let pages = null, bytes = null, error = null;
  try {
    const pdf = compose.renderResponsePdf(response);
    bytes = pdf.length;
    const text = Buffer.from(pdf).toString('latin1');
    pages = (text.match(/\/Type \/Page\b/g) ?? []).length;
    writeFileSync(join(out, `${fx.id}.pdf`), pdf);
  } catch (e) { error = String(e?.message ?? e); }
  const leaks = [];
  if (fx.protected) {
    // Optional scope: only blocks from the heading starting with `scopeHeading` up to the next heading.
    let scoped = fx.response.blocks;
    if (fx.protected.scopeHeading) {
      const i = scoped.findIndex((b) => b.type === 'heading' && b.text.startsWith(fx.protected.scopeHeading));
      const j = scoped.findIndex((b, k) => k > i && b.type === 'heading');
      scoped = i < 0 ? [] : scoped.slice(i, j < 0 ? undefined : j);
    }
    const meta = fx.protected.scopeHeading ? [] : [fx.response.title, fx.design.kicker ?? '', fx.design.docTitle ?? '', fx.design.meta ?? '', ...(fx.design.annotations ?? [])];
    const all = norm(strings([meta, scoped]).join(' \u0000 '));
    const esc = (v) => norm(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // Whole-token match: a protected value must not be followed or preceded by a letter or digit.
    for (const v of [...fx.protected.values, ...equivalents(fx.protected)]) if (new RegExp(`(^|[^a-z0-9])${esc(v)}($|[^a-z0-9])`).test(all)) leaks.push(v);
    leaks.push(...visualLeaks(fx.protected, scoped));
  }
  const expectLeak = fx.expect?.leak === true;   // negative controls are built to leak
  const verdict = expectLeak ? (leaks.length ? 'pass (leak detected as expected)' : 'FAIL (unsafe control not detected)') : (leaks.length ? 'FAIL (leak)' : 'pass');
  report.push({ id: fx.id, expectedPages: fx.expect?.pages ?? null, pages, bytes, figureProblems, leaks, verdict: fx.protected ? verdict : null, protectedScope: fx.protected?.scope ?? null, error });
}
writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2));
for (const r of report) console.log(`${r.id.padEnd(32)} pages ${r.pages}/${r.expectedPages}  figures ${r.figureProblems.length ? JSON.stringify(r.figureProblems) : 'ok'}  leaks ${r.leaks.length ? r.leaks.join(' | ') : 'none'}${r.verdict ? '  [' + r.verdict + ']' : ''}${r.error ? '  ERROR ' + r.error : ''}`);
