// E3c: private review page, one self-contained local HTML file for checking recognition of
// real handwriting against the owner's own transcription.
//
// Pure: no I/O. The page loads nothing and sends nothing. Its Content-Security-Policy allows
// no network requests, and it has no external scripts, styles, fonts or images. It is
// written only to the private recognition folder by scripts/e3c/realRecognition.ts.
//
// Independent ground truth: the recognized text starts HIDDEN. The owner first types what
// each line says (a "blind" transcription), then reveals the results and scores them.
// Scoring uses the E3b metric (tests/helpers/recognitionMetrics.ts), written here in plain
// JavaScript (SCORING_JS) and shared by the page and scripts/e3c/scoreTranscription.ts, so
// both give the same numbers (tests/unit/e3cReview.test.ts).
// Text from the engine or the owner is untrusted: it is always escaped, never run.

import type { PageExtraction } from '../../src/extraction/pageExtraction.ts';
import type { PageVectors } from '../../src/extraction/vectorContent.ts';
import type { ComposedLine, ComposedPage, RecognitionPlan } from '../../src/recognition/inkRecognition.ts';

export type Box = readonly [number, number, number, number];

/** [key, label, compared as maths]. The owner picks one per line; the default comes from the layout only. */
export const CATEGORIES = [
  ['words', 'Words and sentences', false],
  ['numbers', 'Numbers', false],
  ['symbols', 'Mathematical symbols', true],
  ['equation', 'Equations', true],
  ['fraction', 'Fractions', true],
  ['script', 'Exponents and subscripts', true],
  ['answer', 'ANSWER command', false],
  ['drawing', 'Drawing (not scored)', false],
  ['other', 'Other', false],
] as const;
export type CategoryKey = (typeof CATEGORIES)[number][0];

export interface ReviewShape { readonly d: string; readonly fill: string | null; readonly fillOpacity: number; readonly stroke: string | null; readonly strokeOpacity: number; readonly strokeWidth: number; readonly evenOdd: boolean }
export interface ReviewRunLine {
  readonly content: string;
  readonly command: 'ANSWER' | null;
  readonly possibleCommand: boolean;
  readonly confidence: number;
  readonly notes: readonly string[];
  /** Per slot (run, script, numerator, denominator), per word read: the engine's candidates, best first. */
  readonly candidates: ReadonlyArray<ReadonlyArray<readonly string[]>>;
}
export interface ReviewLine {
  /** p<page>-l<line>: stable within a run. */
  readonly key: string;
  readonly page: number;
  /** 1-based, document order. */
  readonly number: number;
  readonly bbox: Box;
  readonly mode: 'text' | 'math';
  /** Default category, from the layout only (never from recognized text). */
  readonly guess: CategoryKey;
  readonly fractions: number;
  readonly scripts: number;
  readonly crossedOut: readonly Box[];
  readonly writtenOver: readonly Box[];
  readonly unreconstructed: readonly Box[];
  readonly strict: ReviewRunLine;
  readonly recommended: ReviewRunLine;
}
export interface ReviewPageView {
  readonly index: number;
  readonly width: number;
  readonly height: number;
  readonly shapes: readonly ReviewShape[];
  /** Reconstructed centre-lines (x0 y0 x1 y1 ...), as given to the recognizer. */
  readonly centrelines: ReadonlyArray<readonly number[]>;
  readonly drawings: readonly Box[];
}
export interface KnownTruth { readonly truth: string; readonly category: CategoryKey; readonly box: 'ok' | 'cuts-or-merges' | 'no-writing' }
export interface ReviewInput {
  readonly run: string;
  readonly inputSha256: string;
  readonly synthetic: boolean;
  /** file: URL of the original PDF (opens in the browser's own viewer), or null. */
  readonly pdfHref: string | null;
  readonly recognizer: string;
  readonly pages: readonly ReviewPageView[];
  readonly lines: readonly ReviewLine[];
  /** Synthetic dry runs only: the generator's truth, pre-filled. Never set for a notebook. */
  readonly knownTruth?: Readonly<Record<string, KnownTruth>>;
}

const n2 = (v: number) => String(Math.round(v * 100) / 100);
const rgb = (c: { r: number; g: number; b: number }) => `rgb(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)})`;

/** The page's ink exactly as the PDF draws it (outline polygons), for display. */
export function reviewShapes(vectors: PageVectors): ReviewShape[] {
  return vectors.shapes.map((s) => ({
    d: s.subpaths.map((sp, i) => {
      let d = `M${n2(sp[0]!)} ${n2(sp[1]!)}`;
      for (let k = 2; k + 1 < sp.length; k += 2) d += `L${n2(sp[k]!)} ${n2(sp[k + 1]!)}`;
      return s.paint !== 'stroke' || s.closed[i] ? `${d}Z` : d;
    }).join(''),
    fill: s.paint !== 'stroke' && s.fillColor !== null ? rgb(s.fillColor) : null,
    fillOpacity: s.fillAlpha,
    stroke: s.paint !== 'fill' && s.strokeColor !== null ? rgb(s.strokeColor) : null,
    strokeOpacity: s.strokeAlpha,
    strokeWidth: s.lineWidth,
    evenOdd: s.fillRule === 'evenodd',
  }));
}

const runLine = (l: ComposedLine): ReviewRunLine => ({ content: l.content, command: l.command, possibleCommand: l.possibleCommand, confidence: l.confidence, notes: l.notes, candidates: l.candidates });

/** Lines in document order, with the strict and recommended results side by side. */
export function reviewLines(extracted: readonly PageExtraction[], plans: readonly RecognitionPlan[], strict: readonly ComposedPage[], recommended: readonly ComposedPage[]): ReviewLine[] {
  const out: ReviewLine[] = [];
  let number = 0;
  extracted.forEach((page, pi) => {
    const unitBox = new Map(page.units.map((u) => [u.id, u.bbox as Box]));
    const wordBox = new Map(page.words.map((w) => [w.id, w.bbox as Box]));
    const s = new Map(strict[pi]!.lines.map((l) => [l.line, l]));
    const r = new Map(recommended[pi]!.lines.map((l) => [l.line, l]));
    for (const lp of plans[pi]!.lines) {
      const fractions = lp.parts.filter((p) => p.kind === 'fraction').length;
      const scripts = lp.parts.filter((p) => p.kind === 'script').length;
      out.push({
        key: `p${page.pageIndex}-l${lp.line}`,
        page: page.pageIndex,
        number: ++number,
        bbox: lp.bbox,
        mode: lp.mode,
        guess: fractions > 0 ? 'fraction' : scripts > 0 ? 'script' : lp.mode === 'math' ? 'equation' : 'words',
        fractions,
        scripts,
        crossedOut: lp.excluded.crossedOutWords.map((w) => wordBox.get(w)!).filter(Boolean),
        writtenOver: lp.excluded.writtenOverUnits.map((u) => unitBox.get(u)!).filter(Boolean),
        unreconstructed: lp.excluded.unreconstructedUnits.map((u) => unitBox.get(u)!).filter(Boolean),
        strict: runLine(s.get(lp.line)!),
        recommended: runLine(r.get(lp.line)!),
      });
    }
  });
  return out;
}

export function reviewPageView(page: PageExtraction, vectors: PageVectors, plan: RecognitionPlan): ReviewPageView {
  return {
    index: page.pageIndex,
    width: page.size.width,
    height: page.size.height,
    shapes: reviewShapes(vectors),
    centrelines: page.units.filter((u) => u.centreline !== null).map((u) => u.centreline!),
    drawings: plan.diagrams.map((d) => d.bbox),
  };
}

/** What the scoring code needs (also written as review-data.json for scoreTranscription.ts). */
export function reviewData(input: ReviewInput) {
  const side = (l: ReviewRunLine) => ({ content: l.content, command: l.command, possibleCommand: l.possibleCommand });
  return {
    schema: 'e3c-review-1' as const,
    run: input.run,
    inputSha256: input.inputSha256,
    synthetic: input.synthetic,
    lines: input.lines.map((l) => ({ key: l.key, number: l.number, mode: l.mode, guess: l.guess, crossedOut: l.crossedOut.length, strict: side(l.strict), recommended: side(l.recommended) })),
    knownTruth: input.knownTruth ?? null,
  };
}

// ---- scoring (plain JavaScript, shared by the page and the Node scorer)

export const SCORING_JS = String.raw`var E3C = (function () {
  'use strict';
  var CATEGORIES = ` + JSON.stringify(CATEGORIES) + String.raw`;
  function isMath(c) { for (var i = 0; i < CATEGORIES.length; i++) if (CATEGORIES[i][0] === c) return CATEGORIES[i][2]; return false; }
  function chars(s) { return Array.from(s); }
  function levenshtein(a, b) {
    var prev = [], cur, i, j;
    for (j = 0; j <= b.length; j++) prev.push(j);
    for (i = 1; i <= a.length; i++) {
      cur = [i];
      for (j = 1; j <= b.length; j++) cur.push(Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
      prev = cur;
    }
    return prev[b.length];
  }
  function lcsLength(a, b) {
    var prev = [], cur, i, j;
    for (j = 0; j <= b.length; j++) prev.push(0);
    for (i = 1; i <= a.length; i++) {
      cur = [0];
      for (j = 1; j <= b.length; j++) cur.push(a[i - 1] === b[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]));
      prev = cur;
    }
    return prev[b.length];
  }
  function normalizeText(s) { return s.trim().replace(/\s+/g, ' '); }
  var SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹', SUB = '₀₁₂₃₄₅₆₇₈₉';
  function digits(run, table) { var out = ''; for (var i = 0; i < run.length; i++) out += String(table.indexOf(run[i])); return out; }
  // Maths, applied to BOTH sides: whitespace removed; LaTeX escapes of special characters
  // undone; x^2 and x² written as x^{2}, x_1 and x₁ as x_{1}. No case folding, no symbol mapping.
  function readableMath(s) {
    return s.replace(/\s+/g, '')
      .replace(/\\textbackslash\{\}/g, '\\')
      .replace(/\\textasciitilde\{\}/g, '~')
      .replace(/\\textasciicircum\{\}/g, '^')
      .replace(/\\([%#$&_{}])/g, '$1')
      .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, function (m) { return '^{' + digits(m, SUP) + '}'; })
      .replace(/[₀₁₂₃₄₅₆₇₈₉]+/g, function (m) { return '_{' + digits(m, SUB) + '}'; })
      .replace(/([\^_])([^{\\])/g, '$1{$2}');
  }
  function compareForm(s, math) { return math ? readableMath(s) : normalizeText(s); }
  function stripCrossedOut(s) { return s.replace(/~~[\s\S]*?~~/g, ' '); }
  function countCrossedOut(s) { var m = s.match(/~~[\s\S]*?~~/g); return m ? m.length : 0; }
  function emptyTally() { return { chars: 0, charErrors: 0, words: 0, wordsCorrect: 0, lines: 0, linesExact: 0 }; }
  function addLine(t, recognized, truth, math) {
    var r = compareForm(recognized, math), g = compareForm(truth, math), gc = chars(g);
    t.chars += gc.length;
    t.charErrors += levenshtein(chars(r), gc);
    if (!math) {
      var gw = g.split(' ').filter(Boolean);
      t.words += gw.length;
      t.wordsCorrect += lcsLength(r.split(' ').filter(Boolean), gw);
    }
    t.lines++;
    var exact = r === g;
    if (exact) t.linesExact++;
    return exact;
  }
  function charAccuracy(t) { return t.chars === 0 ? NaN : Math.max(0, 1 - t.charErrors / t.chars); }
  function wordAccuracy(t) { return t.words === 0 ? NaN : t.wordsCorrect / t.words; }
  function lineAccuracy(t) { return t.lines === 0 ? NaN : t.linesExact / t.lines; }
  var RUNS = ['strict', 'recommended'];
  function scoreRun(data, tr) {
    var out = { total: data.lines.length, scored: 0, notTranscribed: 0, drawings: 0, noWriting: 0, boxProblems: 0,
      crossed: { marked: 0, detected: 0, linesCompared: 0, linesAgree: 0 }, runs: {}, perLine: {} };
    RUNS.forEach(function (r) { out.runs[r] = { tallies: {}, answer: { lines: 0, detected: 0, onlyAmongAlternatives: 0, missed: 0, falseTriggers: 0 } }; });
    var lines = (tr && typeof tr.lines === 'object' && tr.lines) || {};
    data.lines.forEach(function (line) {
      var t = Object.prototype.hasOwnProperty.call(lines, line.key) ? lines[line.key] : null;
      var box = t && typeof t.box === 'string' ? t.box : 'ok';
      var truthRaw = t && typeof t.truth === 'string' ? t.truth : '';
      var category = t && typeof t.category === 'string' ? t.category : line.guess;
      if (box === 'cuts-or-merges') out.boxProblems++;
      if (category === 'drawing') { out.drawings++; return; }
      if (box === 'no-writing') { out.noWriting++; truthRaw = ''; }
      else if (normalizeText(truthRaw) === '') { out.notTranscribed++; return; }
      out.scored++;
      var marked = countCrossedOut(truthRaw), truth = stripCrossedOut(truthRaw);
      out.crossed.marked += marked;
      out.crossed.detected += line.crossedOut;
      out.crossed.linesCompared++;
      if (marked === line.crossedOut) out.crossed.linesAgree++;
      var math = isMath(category) || line.mode === 'math';
      var perLine = {};
      RUNS.forEach(function (r) {
        var rl = line[r], R = out.runs[r];
        var rec = rl.command === 'ANSWER' ? 'ANSWER' : rl.content;
        if (!R.tallies.ALL) R.tallies.ALL = emptyTally();
        if (!R.tallies[category]) R.tallies[category] = emptyTally();
        var exact = addLine(R.tallies.ALL, rec, truth, math);
        addLine(R.tallies[category], rec, truth, math);
        var a = chars(compareForm(rec, math)), g = chars(compareForm(truth, math));
        perLine[r] = { exact: exact, charErrors: levenshtein(a, g), chars: g.length };
        if (category === 'answer') {
          R.answer.lines++;
          if (rl.command === 'ANSWER') R.answer.detected++;
          else if (rl.possibleCommand) R.answer.onlyAmongAlternatives++;
          else R.answer.missed++;
        } else if (rl.command === 'ANSWER') R.answer.falseTriggers++;
      });
      out.perLine[line.key] = perLine;
    });
    return out;
  }
  return { CATEGORIES: CATEGORIES, isMath: isMath, levenshtein: levenshtein, lcsLength: lcsLength, normalizeText: normalizeText,
    readableMath: readableMath, stripCrossedOut: stripCrossedOut, countCrossedOut: countCrossedOut, emptyTally: emptyTally,
    addLine: addLine, charAccuracy: charAccuracy, wordAccuracy: wordAccuracy, lineAccuracy: lineAccuracy, scoreRun: scoreRun };
})();`;

// ---- page behaviour (DOM only; every value is set with textContent or .value)

const UI_JS = String.raw`(function () {
  'use strict';
  var data = JSON.parse(document.getElementById('review-data').textContent);
  var dirty = false, lastInput = null;
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function el(tag, text, cls) { var e = document.createElement(tag); if (text !== undefined && text !== null) e.textContent = String(text); if (cls) e.className = cls; return e; }
  function status(msg) { $('#status').textContent = msg; }
  function pct(x) { return isNaN(x) ? '-' : (100 * x).toFixed(1) + '%'; }
  function labelOf(k) { for (var i = 0; i < E3C.CATEGORIES.length; i++) if (E3C.CATEGORIES[i][0] === k) return E3C.CATEGORIES[i][1]; return k; }
  function setSelect(sel, v) { for (var i = 0; i < sel.options.length; i++) if (sel.options[i].value === v) { sel.value = v; return; } }
  function collect() {
    var lines = {};
    $$('article.line').forEach(function (a) { lines[a.getAttribute('data-key')] = { truth: $('.t', a).value, category: $('.cat', a).value, box: $('.box', a).value }; });
    return { schema: 'e3c-transcription-1', run: data.run, inputSha256: data.inputSha256, savedAt: new Date().toISOString(), lines: lines };
  }
  function apply(lines) {
    $$('article.line').forEach(function (a) {
      var key = a.getAttribute('data-key');
      if (!Object.prototype.hasOwnProperty.call(lines, key) || !lines[key]) return;
      var t = lines[key];
      if (typeof t.truth === 'string') $('.t', a).value = t.truth;
      if (typeof t.category === 'string') setSelect($('.cat', a), t.category);
      if (typeof t.box === 'string') setSelect($('.box', a), t.box);
    });
  }
  function score() {
    var res = E3C.scoreRun(data, collect());
    $$('article.line').forEach(function (a) {
      var box = $('.lscore', a), p = res.perLine[a.getAttribute('data-key')];
      box.textContent = '';
      if (!p) { box.appendChild(el('span', 'Not scored: no transcription yet, or marked as a drawing.', 'muted')); return; }
      ['strict', 'recommended'].forEach(function (r) {
        var x = p[r];
        box.appendChild(el('span', (r === 'strict' ? 'Strict: ' : 'Recommended: ') + (x.exact ? 'exactly right' : x.charErrors + ' character error(s), against ' + x.chars + ' character(s)'), x.exact ? 'ok' : 'bad'));
      });
    });
    var s = $('#summary');
    s.textContent = '';
    s.appendChild(el('h2', 'Scores'));
    s.appendChild(el('p', res.scored + ' of ' + res.total + ' line(s) scored. Not transcribed: ' + res.notTranscribed + '. Drawings: ' + res.drawings + '. No writing: ' + res.noWriting + '. Line boxes that cut or merge writing: ' + res.boxProblems + '.'));
    if (res.scored === 0) {
      s.appendChild(el('p', 'No line is scored yet: type what at least one line says, then click Score again.'));
      s.hidden = false;
      $('#reveal').checked = true;
      status('Nothing to score yet.');
      return;
    }
    var table = el('table', null, 'scores'), head = el('tr');
    ['Category', 'Lines', 'Strict: exact lines', 'characters', 'words', 'Recommended: exact lines', 'characters', 'words'].forEach(function (h) { head.appendChild(el('th', h)); });
    table.appendChild(head);
    ['ALL'].concat(E3C.CATEGORIES.map(function (c) { return c[0]; })).forEach(function (k) {
      var a = res.runs.strict.tallies[k], b = res.runs.recommended.tallies[k];
      if (!a) return;
      var row = el('tr');
      [k === 'ALL' ? 'All scored lines' : labelOf(k), a.lines, a.linesExact + ' (' + pct(E3C.lineAccuracy(a)) + ')', pct(E3C.charAccuracy(a)), pct(E3C.wordAccuracy(a)),
        b.linesExact + ' (' + pct(E3C.lineAccuracy(b)) + ')', pct(E3C.charAccuracy(b)), pct(E3C.wordAccuracy(b))].forEach(function (v) { row.appendChild(el('td', v)); });
      table.appendChild(row);
    });
    s.appendChild(table);
    s.appendChild(el('p', 'Characters: 1 minus the character error rate. Words: your words found in order (text lines only). Maths is compared without spaces.', 'muted'));
    ['strict', 'recommended'].forEach(function (r) {
      var a = res.runs[r].answer;
      s.appendChild(el('p', (r === 'strict' ? 'Strict' : 'Recommended') + ' ANSWER: ' + a.detected + ' of ' + a.lines + ' ANSWER line(s) detected, ' + a.onlyAmongAlternatives + ' only among alternatives, ' + a.missed + ' missed, ' + a.falseTriggers + ' false trigger(s). Commands are listed only, never activated.'));
    });
    var c = res.crossed;
    s.appendChild(el('p', 'Crossed-out words: ' + c.marked + ' marked by you, ' + c.detected + ' detected; the counts agree on ' + c.linesAgree + ' of ' + c.linesCompared + ' scored line(s).'));
    s.hidden = false;
    $('#reveal').checked = true;
    status('Scored. Recognized text is now shown.');
  }
  function download(text, name) {
    var url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    var a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    dirty = false;
    status('Downloaded ' + name + '. Move it into this run folder.');
  }
  function save() {
    var text = JSON.stringify(collect(), null, 2), name = 'transcription-' + data.run + '.json';
    if (window.showSaveFilePicker) {
      window.showSaveFilePicker({ suggestedName: name, types: [{ description: 'Transcription (JSON)', accept: { 'application/json': ['.json'] } }] })
        .then(function (h) { return h.createWritable().then(function (w) { return w.write(text).then(function () { return w.close(); }); }); })
        .then(function () { dirty = false; status('Saved. Keep the file in this run folder.'); },
          function (e) { if (!e || e.name !== 'AbortError') download(text, name); });
    } else download(text, name);
  }
  function load(ev) {
    var f = ev.target.files && ev.target.files[0];
    if (!f) return;
    var r = new FileReader();
    r.onload = function () {
      var tr;
      try { tr = JSON.parse(String(r.result)); } catch (e) { status('That file is not a transcription (not valid JSON).'); return; }
      if (!tr || tr.schema !== 'e3c-transcription-1' || typeof tr.lines !== 'object' || tr.lines === null) { status('That file is not a transcription.'); return; }
      apply(tr.lines);
      dirty = false;
      status(tr.run === data.run && tr.inputSha256 === data.inputSha256 ? 'Transcription loaded.' : 'Loaded, but it was saved for a different run or input: only matching lines were filled.');
    };
    r.readAsText(f);
    ev.target.value = '';
  }
  $('#score').addEventListener('click', score);
  $('#save').addEventListener('click', save);
  $('#load').addEventListener('change', load);
  document.addEventListener('input', function () { dirty = true; });
  document.addEventListener('focusin', function (e) { if (e.target && e.target.classList && e.target.classList.contains('t')) lastInput = e.target; });
  $$('.sym').forEach(function (b) {
    b.addEventListener('mousedown', function (e) { e.preventDefault(); });
    b.addEventListener('click', function () {
      var t = lastInput;
      if (!t) { status('Click in a transcription box first.'); return; }
      var ins = b.getAttribute('data-ins'), start = t.selectionStart, end = t.selectionEnd, caret = b.getAttribute('data-caret');
      t.setRangeText(ins, start, end, 'end');
      if (caret) { var pos = start + Number(caret); t.setSelectionRange(pos, pos); }
      t.focus();
      dirty = true;
    });
  });
  window.addEventListener('beforeunload', function (e) { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
  if (data.knownTruth) { apply(data.knownTruth); status('Synthetic dry run: boxes pre-filled with the generator truth.'); }
  // Deep link: #autoscore scores on opening; &line=<key> then shows that line, &strokes shows the recognizer strokes.
  var hash = location.hash.slice(1).split('&');
  if (hash[0] === 'autoscore') {
    score();
    hash.slice(1).forEach(function (kv) {
      var p = kv.split('=');
      if (p[0] === 'strokes') $('#recon').checked = true;
      if (p[0] === 'line') { var target = document.getElementById('line-' + p[1]); if (target) target.scrollIntoView(); }
    });
  }
  document.body.setAttribute('data-ready', 'yes');
})();`;

const CSS = `
:root { color-scheme: light; --ink: #1f2328; --muted: #59636e; --rule: #d8dee4; --paper: #fff; --bg: #f6f7f8; --accent: #0b5cad; --ok: #1a7f37; --bad: #b42318; }
* { box-sizing: border-box; }
body { margin: 0; font: 15px/1.5 system-ui, "Segoe UI", sans-serif; color: var(--ink); background: var(--bg); }
header, main { max-width: 1000px; margin: 0 auto; padding: 12px 20px; }
h1 { font-size: 24px; margin: 6px 0 4px; }
h2 { font-size: 18px; margin: 18px 0 8px; }
h3 { font-size: 15px; margin: 0 0 8px; }
code, .content, input.t { font-family: Consolas, ui-monospace, monospace; }
.private { display: inline-block; margin: 0; padding: 3px 10px; border-radius: 4px; background: #fff1e5; border: 1px solid #f1b780; color: #7a3d00; font-size: 13px; font-weight: 600; }
.synthetic { color: #5b2a86; font-weight: 600; }
.muted, .meta { color: var(--muted); }
.toggle { position: absolute; opacity: 0; pointer-events: none; }
.controls { position: sticky; top: 0; z-index: 2; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; padding: 8px 0; background: var(--bg); border-bottom: 1px solid var(--rule); }
.button, button { font: inherit; font-size: 14px; padding: 5px 12px; border: 1px solid #b8c0c8; border-radius: 6px; background: var(--paper); color: var(--ink); cursor: pointer; }
.button:hover, button:hover { border-color: var(--accent); }
#status { color: var(--muted); font-size: 14px; }
.palette { display: flex; flex-wrap: wrap; gap: 4px; padding: 6px 0; }
.palette button { min-width: 34px; padding: 2px 8px; }
.when-shown { display: none; }
#reveal:checked ~ header .when-shown { display: inline; }
#reveal:checked ~ header .when-hidden { display: none; }
.rec { display: none; }
#reveal:checked ~ main .rec { display: block; }
.recon { display: none; }
#recon:checked ~ main .recon { display: inline; }
#recon:checked ~ header label[for=recon] { border-color: #c2185b; color: #c2185b; }
.pageview { margin: 8px 0 20px; }
.overview, .crop { display: block; max-width: 100%; height: auto; background: var(--paper); border: 1px solid var(--rule); }
.paper { fill: #fff; }
.lbox { fill: rgba(11, 92, 173, 0.04); stroke: var(--accent); stroke-width: 0.7; }
.lnum { font: 9px system-ui, sans-serif; fill: var(--accent); font-weight: 700; }
.xo { fill: none; stroke: #b42318; stroke-width: 0.8; stroke-dasharray: 3 2; }
.wo { fill: none; stroke: #c76a00; stroke-width: 0.8; stroke-dasharray: 2 2; }
.nr { fill: none; stroke: #7b3fb0; stroke-width: 0.8; stroke-dasharray: 1 2; }
.drawing { fill: none; stroke: #8b949e; stroke-width: 0.8; stroke-dasharray: 5 3; }
article.line { margin: 14px 0; padding: 12px 14px; background: var(--paper); border: 1px solid var(--rule); border-radius: 8px; }
article.line .meta { font-weight: 400; font-size: 13px; }
.truth { display: grid; grid-template-columns: 1fr auto auto; gap: 8px 12px; align-items: end; margin-top: 10px; }
.truth label { display: flex; flex-direction: column; font-size: 13px; color: var(--muted); }
input.t { width: 100%; font-size: 17px; padding: 6px 8px; border: 1px solid #b8c0c8; border-radius: 6px; color: var(--ink); }
select { font: inherit; font-size: 14px; padding: 5px; }
.rec { margin-top: 10px; padding-top: 10px; border-top: 1px dashed var(--rule); }
.rec table { border-collapse: collapse; width: 100%; }
.rec th { width: 130px; padding: 3px 8px 3px 0; text-align: left; vertical-align: top; color: var(--muted); font-weight: 600; font-size: 13px; }
.rec td { padding: 3px 0; }
.content { font-size: 16px; white-space: pre-wrap; word-break: break-word; }
.empty { color: var(--muted); font-style: italic; }
.differs { background: #fff8c5; }
.notes { margin: 6px 0 0; padding-left: 18px; color: var(--muted); font-size: 13px; }
.cmd { margin: 6px 0 0; font-size: 13px; font-weight: 600; color: #5b2a86; }
details { margin-top: 6px; font-size: 13px; }
.alts { margin: 4px 0 0 12px; }
.cand { font-family: Consolas, ui-monospace, monospace; }
.lscore { margin-top: 6px; display: flex; gap: 16px; flex-wrap: wrap; font-size: 14px; }
.ok { color: var(--ok); font-weight: 600; }
.bad { color: var(--bad); font-weight: 600; }
#summary { margin: 10px 0; padding: 12px 14px; background: var(--paper); border: 1px solid var(--rule); border-radius: 8px; }
table.scores { border-collapse: collapse; font-size: 14px; }
table.scores th, table.scores td { padding: 4px 10px; border-bottom: 1px solid var(--rule); text-align: right; }
table.scores th:first-child, table.scores td:first-child { text-align: left; }
.legend { font-size: 13px; color: var(--muted); }
@media (max-width: 700px) { .truth { grid-template-columns: 1fr; } }
`;

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]!);
const PALETTE: ReadonlyArray<readonly [string, string, number?]> = [
  ['×', '×'], ['÷', '÷'], ['±', '±'], ['·', '·'], ['√', '√'], ['π', 'π'], ['≤', '≤'], ['≥', '≥'], ['≠', '≠'], ['≈', '≈'], ['°', '°'],
  ['x^{ }', '^{}', 2], ['x_{ }', '_{}', 2], ['\\frac{ }{ }', '\\frac{}{}', 6], ['~~crossed out~~', '~~~~', 2],
];

function box(cls: string, b: Box): string {
  return `<rect class="${cls}" x="${n2(b[0])}" y="${n2(b[1])}" width="${n2(Math.max(0, b[2] - b[0]))}" height="${n2(Math.max(0, b[3] - b[1]))}"/>`;
}

function slotsHtml(l: ReviewRunLine): string {
  if (l.candidates.length === 0) return '<p class="empty">No ink was given to the recognizer.</p>';
  return l.candidates.map((slot, i) => `<p>Part ${i + 1}: ${slot.length === 0 ? '<span class="empty">nothing returned</span>' : slot.map((cands, k) => `<span class="cand">word ${k + 1}: ${cands.map(escapeHtml).join(' · ')}</span>`).join('<br>')}</p>`).join('');
}

function lineHtml(l: ReviewLine): string {
  const [x0, y0, x1, y1] = l.bbox;
  const m = Math.max(4, (y1 - y0) * 0.25);
  const vb = [x0 - m, y0 - m, x1 - x0 + 2 * m, y1 - y0 + 2 * m];
  const flags = [
    `${l.mode} layout`,
    l.fractions > 0 ? `${l.fractions} fraction(s)` : '',
    l.scripts > 0 ? `${l.scripts} raised or lowered part(s)` : '',
    l.crossedOut.length > 0 ? `${l.crossedOut.length} crossed-out word(s) left out` : '',
    l.writtenOver.length > 0 ? 'written-over correction: earlier ink left out' : '',
    l.unreconstructed.length > 0 ? `${l.unreconstructed.length} ink piece(s) without strokes` : '',
  ].filter(Boolean).join(' · ');
  const content = (r: ReviewRunLine, differs: boolean) => `<td class="content${differs ? ' differs' : ''}">${r.content === '' ? '<span class="empty">(nothing recognized)</span>' : escapeHtml(r.content)}</td>`;
  const differs = l.strict.content !== l.recommended.content || l.strict.command !== l.recommended.command;
  const cmd = l.strict.command !== null || l.recommended.command !== null
    ? `<p class="cmd">ANSWER command detected (strict: ${l.strict.command !== null ? 'yes' : 'no'}, recommended: ${l.recommended.command !== null ? 'yes' : 'no'}). Listed only; never activated.</p>`
    : l.strict.possibleCommand || l.recommended.possibleCommand ? '<p class="cmd">"ANSWER" appears only among the alternatives, so this is not a command.</p>' : '';
  const noteList = (title: string, notes: readonly string[]) => (notes.length === 0 ? '' : `<p class="muted">${title}</p><ul class="notes">${notes.map((n) => `<li>${escapeHtml(n)}</li>`).join('')}</ul>`);
  const sameNotes = l.strict.notes.join('\n') === l.recommended.notes.join('\n');
  return `<article class="line" id="line-${l.key}" data-key="${l.key}">
<h3>Line ${l.number} <span class="meta">page ${l.page + 1} · ${escapeHtml(flags)}</span></h3>
<svg class="crop" viewBox="${vb.map(n2).join(' ')}" width="${n2(vb[2]! * 2)}" height="${n2(vb[3]! * 2)}" role="img" aria-label="Line ${l.number} as written">
<rect class="paper" x="${n2(vb[0]!)}" y="${n2(vb[1]!)}" width="${n2(vb[2]!)}" height="${n2(vb[3]!)}"/><use href="#ink-${l.page}"/><use class="recon" href="#recon-${l.page}"/>${l.crossedOut.map((b) => box('xo', b)).join('')}${l.writtenOver.map((b) => box('wo', b)).join('')}${l.unreconstructed.map((b) => box('nr', b)).join('')}
</svg>
<div class="truth">
<label>What this line says<input class="t" type="text" autocomplete="off" spellcheck="false" aria-label="Transcription of line ${l.number}"></label>
<label>Category<select class="cat">${CATEGORIES.map(([k, label]) => `<option value="${k}"${k === l.guess ? ' selected' : ''}>${label}</option>`).join('')}</select></label>
<label>Line box<select class="box"><option value="ok">matches one line</option><option value="cuts-or-merges">cuts or merges writing</option><option value="no-writing">holds no writing</option></select></label>
</div>
<div class="rec">
<table><tr><th>Strict</th>${content(l.strict, false)}</tr><tr><th>Recommended</th>${content(l.recommended, differs)}</tr></table>
${cmd}
<p class="muted">Confidence: strict ${l.strict.confidence}, recommended ${l.recommended.confidence}. These are fixed values: the Windows recognizer gives no scores.${differs ? ' The highlighted result differs from strict.' : ''}</p>
${sameNotes ? noteList('Notes', l.recommended.notes) : noteList('Notes (strict)', l.strict.notes) + noteList('Notes (recommended)', l.recommended.notes)}
<details><summary>Engine alternatives (best first)</summary><div class="alts"><p class="muted">Strict</p>${slotsHtml(l.strict)}<p class="muted">Recommended</p>${slotsHtml(l.recommended)}</div></details>
<div class="lscore"></div>
</div>
</article>`;
}

function pageHtml(p: ReviewPageView, lines: readonly ReviewLine[]): string {
  const scale = 1.3;
  const mine = lines.filter((l) => l.page === p.index);
  return `<section class="pageview"><h2>Page ${p.index + 1}</h2>
<svg class="overview" viewBox="0 0 ${n2(p.width)} ${n2(p.height)}" width="${n2(p.width * scale)}" height="${n2(p.height * scale)}" role="img" aria-label="Page ${p.index + 1} with numbered line boxes">
<rect class="paper" x="0" y="0" width="${n2(p.width)}" height="${n2(p.height)}"/><use href="#ink-${p.index}"/><use class="recon" href="#recon-${p.index}"/>
${p.drawings.map((b) => box('drawing', b)).join('')}
${mine.map((l) => `<a href="#line-${l.key}">${box('lbox', l.bbox)}<text class="lnum" x="${n2(l.bbox[0])}" y="${n2(Math.max(8, l.bbox[1] - 2))}">${l.number}</text></a>`).join('\n')}
</svg>
<p class="legend">${mine.length} line(s) on this page. Blue: line boxes (click to jump). Red dashed: crossed out. Orange: earlier ink of a correction. Purple: ink without strokes. Grey dashed: drawing. Pink (toggle): the strokes given to the recognizer.</p>
</section>
${mine.map(lineHtml).join('\n')}`;
}

function defsHtml(p: ReviewPageView): string {
  const shape = (s: ReviewShape) => `<path d="${s.d}" fill="${s.fill ?? 'none'}"${s.fill !== null && s.fillOpacity < 1 ? ` fill-opacity="${n2(s.fillOpacity)}"` : ''}${s.evenOdd ? ' fill-rule="evenodd"' : ''}${s.stroke !== null ? ` stroke="${s.stroke}" stroke-width="${n2(s.strokeWidth)}"${s.strokeOpacity < 1 ? ` stroke-opacity="${n2(s.strokeOpacity)}"` : ''}` : ''}/>`;
  const line = (c: readonly number[]) => (c.length <= 2
    ? `<circle cx="${n2(c[0]!)}" cy="${n2(c[1]!)}" r="0.6" fill="#e0218a" stroke="none"/>`
    : `<polyline points="${Array.from({ length: Math.floor(c.length / 2) }, (_, i) => `${n2(c[2 * i]!)},${n2(c[2 * i + 1]!)}`).join(' ')}"/>`);
  // Presentation attributes, not CSS classes: content reused by <use> is styled where it is defined.
  return `<g id="ink-${p.index}">${p.shapes.map(shape).join('')}</g><g id="recon-${p.index}" fill="none" stroke="#e0218a" stroke-width="0.45" stroke-linecap="round" stroke-linejoin="round">${p.centrelines.map(line).join('')}</g>`;
}

/** The complete review page. */
export function buildComparisonPage(input: ReviewInput): string {
  // "<" is escaped so the data block cannot end its <script> element early.
  const json = JSON.stringify(reviewData(input)).replace(/</g, '\\u003c');
  const lineCount = input.lines.length;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none'">
<meta name="referrer" content="no-referrer">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Private recognition review</title>
<style>${CSS}</style>
</head>
<body>
<input type="checkbox" id="reveal" class="toggle">
<input type="checkbox" id="recon" class="toggle">
<header>
<p class="private">Private local file: it shows your notebook. Do not share, upload or sync it.</p>
${input.synthetic ? '<p class="synthetic">SYNTHETIC dry run: generated handwriting, not a notebook.</p>' : ''}
<h1>Handwriting recognition review</h1>
<p class="meta">Run ${escapeHtml(input.run)} · ${input.pages.length} page(s) · ${lineCount} line(s) · recognizer: ${escapeHtml(input.recognizer)}, on this PC${input.pdfHref !== null ? ` · <a href="${escapeHtml(input.pdfHref)}">open the original PDF</a> (your browser's own viewer)` : ''}</p>
<details open><summary>How to check the recognition</summary>
<ol>
<li><b>Type what each line says</b> in the box under it, exactly as written (capital letters matter). The recognized text stays hidden until you score, so your transcription is independent.</li>
<li>Maths: spaces are ignored. Write powers as <code>x^2</code>, subscripts as <code>x_1</code>, stacked fractions as <code>\\frac{3}{4}</code> and slash fractions as written (<code>3/4</code>). The buttons below insert symbols.</li>
<li>Crossed-out writing: put it between <code>~~</code> marks, for example <code>my ~~old~~ notes</code>. It is left out of the comparison, because crossed-out words are not recognized, and is counted against what was detected. Where you wrote over a correction, type the final version.</li>
<li>Check each line's <b>category</b> (pre-set from the layout only, never from recognized text) and whether its <b>line box</b> matches one line of writing.</li>
<li>Click <b>Score</b>. It shows the recognized text and computes accuracy for the strict and recommended results. Nothing leaves this page.</li>
<li><b>Save transcription</b> into this run folder, so the score can be recomputed later without anyone reading your notebook.</li>
</ol>
</details>
<div class="controls">
<label for="reveal" class="button"><span class="when-hidden">Show recognized text</span><span class="when-shown">Hide recognized text</span></label>
<label for="recon" class="button">Show strokes given to the recognizer</label>
<button type="button" id="score">Score</button>
<button type="button" id="save">Save transcription</button>
<label class="button">Load transcription<input type="file" id="load" accept=".json,application/json" hidden></label>
<span id="status" role="status"></span>
</div>
<div class="palette" aria-label="Insert a symbol">${PALETTE.map(([label, ins, caret]) => `<button type="button" class="sym" data-ins="${escapeHtml(ins)}"${caret !== undefined ? ` data-caret="${caret}"` : ''}>${escapeHtml(label)}</button>`).join('')}</div>
<section id="summary" hidden></section>
</header>
<main>
<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${input.pages.map(defsHtml).join('')}</defs></svg>
${input.pages.map((p) => pageHtml(p, input.lines)).join('\n')}
${lineCount === 0 ? '<p class="empty">No lines of writing were found.</p>' : ''}
</main>
<script type="application/json" id="review-data">${json}</script>
<script>${SCORING_JS}
${UI_JS}</script>
</body>
</html>
`;
}
