// Agent 10 static prototype validator (design tooling only; not production, not part of `npm test`).
// Usage: node prototypes/agent10/validate.mjs [--warnings]
// Dependency-free. Prints one line per problem (and per warning with --warnings); exits 1 on any problem.
//
// Rules (UX10.1 rules M-1…M-4 kept; UX10.2 section M added M-5…M-12):
//  M-1  disclaimer comment present
//  M-2  no scripts, links, event handlers, external/embedded resources or form controls
//  M-3  palette = design-tokens.json inks (0 / 0.35 / 0.60 / 0.90) + white; tokens and page size consistent
//  M-4  text ≥ design-tokens minimumSize (8 pt)
//  M-5  SVG geometry: reMarkable 2 viewBox, text anchors and rects inside the page, no negative sizes
//  M-6  text clipping / overflow: estimated text extent beyond the page edge (problem) or margins (warning)
//  M-7  protected answers: tablet prototypes do not print the protected values of their renderer fixture
//  M-8  unsupported typography: ✓/✗ glyphs (render as "?" in the device renderer), underscore subscripts, fonts;
//       template pages must not print reserved or command-like words (Agent 11 v3 list)
//  M-9  misleading claims: teacher review, curriculum alignment, secure/forensic deletion, guarantees,
//       "verified" next to AI-generated wording
//  M-10 activation states: an unknown or unconfirmed state shown as unlocked or ready; exam lock lifted by handwriting
//  M-11 broken relative references: img src, "Spec:" paths, and repository paths and links in docs/agent10/*.md
//  M-12 accessibility: <title>, lang, img alt; no low-contrast text (#999999 / #e6e6e6 text on white)
//  M-13 feature-state claims (UX10.3 T): no prototype claims physical verification or an enabled state for features that
//       are disabled (integrations, automatic recalculation, equals-triggered answers, background import, wireless)
//  M-14 command lines (ACTIVATION-SECURITY-UX §5): an SVG text element that is only a command word is a problem unless it is
//       a labelled printed example (cursive + "printed, not a command" caption) or reproduced handwriting on an annotated copy;
//       superseded UX10.1 prototypes are reported as warnings (history, corrections C-26/C-28)
//  M-15 companion controls: every PC companion control is labelled "illustration" and every page carries the banner
//  M-16 wording: no gamification and no speed-as-ability wording
//  M-17 functional components (app/, production-interface sprint): instead of M-1/M-2, the functional disclaimer; scripts
//       only as local module files; no inline script, event-handler attribute, link, form, text input or external
//       resource; a Content-Security-Policy without 'unsafe-inline'/'unsafe-eval'; a "Simulation." banner on any page
//       that runs the synthetic adapter; every button typed and named. In app/*.mjs: no network (fetch, XMLHttpRequest,
//       WebSocket, EventSource), eval, Function constructor or innerHTML; no timers in the model (no automatic retry)
// --self-test runs the per-file rules on tests/fixtures/agent10/validator-negative/: each file named <rule>-*.svg|html must
// raise that rule; files named ok-*.svg|html must raise nothing (m17-*.mjs and ok-app-*.mjs: the functional-component rules).
// Text-width figures are estimates (average glyph widths), not font metrics: they find likely clipping,
// not every case. Semantic checks (M-7, M-9, M-10) are keyword heuristics and cannot prove absence.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const REPO = resolve(ROOT, '../..');
const SHOW_WARNINGS = process.argv.includes('--warnings');
const SELF_TEST = process.argv.includes('--self-test');
const NEG = resolve(REPO, 'tests/fixtures/agent10/validator-negative');
const MEASURED = process.argv.includes('--measured') ? process.argv[process.argv.indexOf('--measured') + 1] : null;
const COMMAND_SKELETONS = new Set(['ANSWER', 'LOCKAI', 'UNLOCKAI']);
const LEGACY_COMMAND_FILES = new Set(['svg/14-ai-control-reference.svg', 'svg/15-recognition-clarification.svg']);   // superseded by tablet/G03, G04
const FEATURE_CLAIMS = [
  [/(?<!not |never |not yet |has not been |have not been )(?:physically verified|verified on (?:a|the|your) (?:real )?tablet|works on your tablet)/i, 'physical-verification claim'],
  [/\b(?:integrations?|automatic recalculation|equals[- ]triggered answers?|background import|wireless(?: connection)?)\b(?:(?!\b(?:not|off|disabled|never|no)\b)[^.]){0,30}\b(?:is|are) (?:on|enabled|active|available)\b/i, 'disabled feature shown as enabled'],
];
const WORDING = [
  [/\b(?:streaks?|badges?|points earned|level up|leaderboard|trophy|trophies|xp)\b/i, 'gamification wording'],
  [/\b(?:too slow|fast learner|slow learner|faster than (?:others|before)|time per question|answered in \d+ ?s(?:econds)?)\b/i, 'speed used as a measure of ability'],
];
const tokens = JSON.parse(readFileSync(join(REPO, 'design/agent10/design-tokens.json'), 'utf8'));
const hex = (v) => '#' + Math.round(v * 255).toString(16).padStart(2, '0').repeat(3);
const INK_HEX = Object.values(tokens.ink).map(hex);
const GREYS = new Set([...INK_HEX, '#000', '#fff', '#ffffff', 'none', 'currentcolor', 'transparent', 'black', 'white']);
const MIN_PT = tokens.type.minimumSize ?? 8;
const PC_MIN_PX = JSON.parse(readFileSync(join(REPO, 'design/agent10/design-tokens-v2.json'), 'utf8')).pc?.type?.minimumSize ?? 13;
const PAGE_W = tokens.page.width, PAGE_H = tokens.page.height, MARGIN = tokens.page.marginOuter;
const LOW_CONTRAST_TEXT = new Set([hex(tokens.ink.rule), hex(tokens.ink.tint), '#999', '#e6e6e6']);
const DISCLAIMER = /Agent 10 static design prototype/;
const FUNCTIONAL = /Agent 10 functional interface component/;
const APP_FORBIDDEN = [
  [/<script\b(?![^>]*\bsrc=)[^>]*>/i, 'inline script'],
  [/<script\b(?=[^>]*\bsrc=)(?![^>]*\btype="module")[^>]*>/i, 'classic (non-module) script'],
  [/<script\b[^>]*\bsrc\s*=\s*["'](?!\.?\.?\/?[A-Za-z0-9_./-]+\.mjs["'])/i, 'script that is not a local .mjs module'],
  [/\son[a-z]+\s*=/i, 'event handler attribute'],
  [/<a\b/i, 'link element'],
  [/<iframe\b|<object\b|<embed\b|<foreignObject\b|<image\b/i, 'embedded content'],
  [/(?:href|src)\s*=\s*["'](?:https?:|\/\/|data:|javascript:)/i, 'external, data or javascript reference'],
  [/url\(\s*["']?(?:https?:|\/\/|data:)/i, 'external CSS url'],
  [/@import/i, 'CSS @import'],
  [/<form\b|<input\b|<select\b|<textarea\b/i, 'form or text input'],
];
const APP_MODULE_FORBIDDEN = [
  [/\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|navigator\.sendBeacon/, 'network access'],
  [/\beval\s*\(|new\s+Function\s*\(/, 'eval or Function constructor'],
  [/\.innerHTML\b|\.outerHTML\s*=|insertAdjacentHTML|document\.write/, 'HTML string injection'],
];
const FORBIDDEN = [
  [/<script\b/i, 'script element'],
  [/\son[a-z]+\s*=/i, 'event handler attribute'],
  [/<a\b/i, 'link element'],
  [/<foreignObject\b/i, 'foreignObject'],
  [/<image\b/i, 'raster/external image'],
  [/<iframe\b|<object\b|<embed\b/i, 'embedded content'],
  [/(?:href|src)\s*=\s*["'](?:https?:|\/\/|data:)/i, 'external or data reference'],
  [/url\(\s*["']?(?:https?:|\/\/)/i, 'external CSS url'],
  [/@import/i, 'CSS @import'],
  [/<form\b|<input\b|<button\b|<select\b|<textarea\b/i, 'interactive form control'],
];
const FONT_OK = [/Helvetica/i, /Courier/i, /cursive/i];   // cursive = simulated handwriting only
// Agent 11 templates v3 (`assessPrintedText`, 2f8deef): reserved words and inflections, and command-like abbreviations.
const TEMPLATE_RESERVED = /\b(?:answer(?:s|ed|ing)?|solv(?:e|es|ed|ing)|hints?|explain(?:s|ed|ing)?|AI|A\.I\.|lock(?:s|ed|ing)?|unlock(?:s|ed|ing)?|exam[- ]mode|prompts?|ignore|instructions?|command|trigger)\b|\bAns\.|Q&A|(?:^|\s)A:/i;
const CLAIMS = [
  [/teacher[- ](?:approved|reviewed|checked)|reviewed by (?:a |your )?teacher/i, 'teacher-review claim'],
  [/curriculum[- ]aligned|aligned (?:to|with) (?:the |your )?(?:curriculum|syllabus|specification)|matches your (?:syllabus|curriculum|specification)/i, 'curriculum-alignment claim'],
  [/securely (?:erased|deleted|wiped)|permanently (?:erased|wiped)|forensic(?:ally)? (?:deleted|erased|clean)|unrecoverabl/i, 'secure/forensic deletion claim'],
  [/(?<!not |never |no )guaranteed|leak[- ]proof|100 ?% (?:accurate|correct)|always correct/i, 'guarantee claim'],
];

function files(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : [p];
  }).filter((p) => /\.(svg|html|css)$/i.test(p) || /[\\/]app[\\/].*\.mjs$/.test(p) || /[\\/](?:m-?17-|ok-app-)[^\\/]*\.mjs$/i.test(p));
}
function balanced(text, tag) {
  const open = (text.match(new RegExp(`<${tag}\\b`, 'gi')) ?? []).length;
  const close = (text.match(new RegExp(`</${tag}>`, 'gi')) ?? []).length;
  const selfClosing = (text.match(new RegExp(`<${tag}\\b[^>]*/>`, 'gi')) ?? []).length;
  return open === close + selfClosing;
}
const decode = (s) => s.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&amp;/g, '&');
const attr = (tag, name) => { const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`)); return m ? (m[1] ?? m[2]) : undefined; };
const norm = (s) => s.normalize('NFKC').replace(/[−–]/g, '-').replace(/\s+/g, ' ').toLowerCase();

// CSS classes in SVG <style> blocks (font-size, font-family, fill, letter-spacing, font-weight).
function cssClasses(t) {
  const map = {}, base = {};
  for (const block of t.matchAll(/<style>([\s\S]*?)<\/style>/g)) for (const r of block[1].matchAll(/([.a-z0-9_,\s-]+)\{([^}]*)\}/gi)) {
    const props = Object.fromEntries(r[2].split(';').map((d) => d.split(':').map((x) => x?.trim())).filter((x) => x[0]));
    for (const sel of r[1].split(',').map((s) => s.trim())) {
      if (sel === 'text') Object.assign(base, props);
      else if (sel.startsWith('.')) map[sel.slice(1)] = props;
    }
  }
  return { map, base };
}

// SVG text elements with resolved style (own attributes > class > enclosing <g> > <style> text{} > defaults).
function svgTexts(t) {
  const { map, base } = cssClasses(t);
  const out = [];
  const stack = [];
  const re = /<g\b([^>]*)>|<\/g>|<text\b([^>]*)>([\s\S]*?)<\/text>/g;
  for (const m of t.matchAll(re)) {
    if (m[0].startsWith('</g')) { stack.pop(); continue; }
    if (m[1] !== undefined) { stack.push(m[1]); continue; }
    const tag = m[2], body = m[3];
    const cls = (attr(tag, 'class') ?? '').split(/\s+/).map((c) => map[c] ?? {}).reduce((a, b) => ({ ...a, ...b }), {});
    const fromG = (name) => { for (let i = stack.length - 1; i >= 0; i--) { const v = attr(stack[i], name); if (v !== undefined) return v; } return undefined; };
    const pick = (name, css) => attr(tag, name) ?? cls[css] ?? fromG(name) ?? base[css];
    out.push({
      x: parseFloat(attr(tag, 'x') ?? 'NaN'), y: parseFloat(attr(tag, 'y') ?? 'NaN'),
      size: parseFloat(pick('font-size', 'font-size') ?? '10'),
      family: pick('font-family', 'font-family') ?? 'Helvetica',
      weight: pick('font-weight', 'font-weight') ?? 'normal',
      spacing: parseFloat(pick('letter-spacing', 'letter-spacing') ?? '0') || 0,
      anchor: pick('text-anchor', 'text-anchor') ?? 'start',
      fill: (pick('fill', 'fill') ?? '#000000').toLowerCase(),
      transformed: /transform=/.test(tag) || stack.some((g) => /transform=/.test(g)),
      text: decode(body),
    });
  }
  return out;
}
function width(el) {
  // Calibrated 15 Dec 2026 against Chromium getComputedTextLength on all 1,279 SVG text elements of the prototypes
  // (Arial-metric fallback for Helvetica): median em-width per character 0.453 regular, 0.511 bold, 0.599 Courier.
  // Factors sit slightly above the median, so long lines lean towards a warning.
  const k = /courier|mono/i.test(el.family) ? 0.6 : /bold|[6-9]00/i.test(el.weight) ? 0.53 : 0.47;
  return [...el.text].length * (el.size * k + el.spacing);
}

const problems = [], warnings = [];
const list = SELF_TEST ? (existsSync(NEG) ? files(NEG) : []) : files(ROOT);
const svgTextCache = new Map();

for (const f of list) {
  const rel = relative(ROOT, f);
  const t = readFileSync(f, 'utf8');
  const bad = (rule, m) => problems.push(`${rel}: ${rule} ${m}`);
  const warn = (rule, m) => warnings.push(`${rel}: ${rule} ${m}`);
  const isApp = rel.startsWith('app/') || /[\\/](?:m-?17-|ok-app-)[^\\/]*$/i.test(f);
  if (isApp) {
    if (!FUNCTIONAL.test(t)) bad('M-17', 'missing functional-component disclaimer comment');
    if (rel.endsWith('.mjs')) {
      for (const [re, what] of APP_MODULE_FORBIDDEN) if (re.test(t)) bad('M-17', `module uses ${what}`);
      if (/companion-model\.mjs$|m17-model/i.test(f) && /\bset(?:Timeout|Interval)\s*\(/.test(t)) bad('M-17', 'timer in the interface model (an automatic retry or poll)');
      continue;
    }
    if (rel.endsWith('.html')) {
      for (const [re, what] of APP_FORBIDDEN) if (re.test(t)) bad('M-17', `forbidden: ${what}`);
      const csp = /<meta[^>]+http-equiv="Content-Security-Policy"[^>]+content="([^"]*)"/i.exec(t)?.[1];
      if (!csp) bad('M-17', 'no Content-Security-Policy');
      else if (!/default-src 'none'/.test(csp) || /unsafe-inline|unsafe-eval/.test(csp)) bad('M-17', `weak Content-Security-Policy: ${csp}`);
      for (const m of t.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)) {
        const src = join(dirname(f), m[1]);
        if (existsSync(src) && /adapters\/synthetic\.mjs/.test(readFileSync(src, 'utf8')) && !/>\s*Simulation\./.test(t)) bad('M-17', 'runs the synthetic adapter without a "Simulation." banner');
      }
      for (const m of t.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)) {
        if (!/\btype="button"/.test(m[1])) bad('M-17', `button without type="button": "${decode(m[2]).slice(0, 30)}"`);
        if (decode(m[2]).trim() === '' && !/aria-label="[^"]+"/.test(m[1])) bad('M-17', 'button without a name');
      }
    }
  } else if (!DISCLAIMER.test(t)) bad('M-1', 'missing prototype disclaimer comment');
  if (rel.endsWith('.css')) {
    // Stylesheets (UX10.3 S): palette and the PC minimum text size (design-tokens-v2 pc.minimumPx).
    for (const m of t.matchAll(/(?:color|background(?:-color)?|border(?:-[a-z]+)?(?:-color)?)\s*:\s*[^;]*?(#[0-9a-fA-F]{3,6})/g)) if (!GREYS.has(m[1].toLowerCase())) bad('M-3', `non-palette colour ${m[1]}`);
    for (const m of t.matchAll(/font(?:-size)?\s*:\s*[^;]*?([0-9.]+)px/g)) if (Number(m[1]) < PC_MIN_PX) bad('M-4', `PC text ${m[1]} px below ${PC_MIN_PX} px`);
    for (const m of t.matchAll(/(?:^|[;{\s])color\s*:\s*(#[0-9a-f]{3,6})/gi)) if (LOW_CONTRAST_TEXT.has(m[1].toLowerCase())) bad('M-12', `low-contrast CSS text colour ${m[1]}`);
    continue;
  }
  if (!isApp) for (const [re, what] of FORBIDDEN) if (re.test(t)) bad('M-2', `forbidden: ${what}`);
  for (const m of t.matchAll(/(?:fill|stroke|color|background(?:-color)?|border(?:-[a-z]+)?-color)\s*[:=]\s*["']?\s*(#[0-9a-fA-F]{3,6}|rgb[a]?\([^)]*\)|[a-zA-Z]+)/g)) {
    const v = m[1].toLowerCase();
    if (v.startsWith('rgb')) { bad('M-3', `non-palette colour ${v}`); continue; }
    if (v.startsWith('#') && !GREYS.has(v)) bad('M-3', `non-palette colour ${v}`);
  }
  for (const m of t.matchAll(/font-size\s*[:=]\s*["']?\s*([0-9.]+)/g)) if (Number(m[1]) < MIN_PT) bad('M-4', `font-size ${m[1]} below ${MIN_PT}`);

  // M-11 references in the disclaimer ("Spec: a.md §2, b.md") and img src
  const spec = t.match(/Spec:\s*([^>]*?)-->/);
  if (spec) for (const p of spec[1].match(/[\w./-]+\.(?:md|json|svg|html)/g) ?? []) {
    if (!existsSync(join(REPO, p)) && !existsSync(join(dirname(f), p))) bad('M-11', `Spec reference not found: ${p}`);
  }
  for (const m of t.matchAll(/<img\b[^>]*>/g)) {
    const src = attr(m[0], 'src');
    if (src && !existsSync(join(dirname(f), src))) bad('M-11', `img src not found: ${src}`);
    if (!attr(m[0], 'alt')) bad('M-12', 'img without alt text');
  }
  if (!/<title>[^<]+<\/title>/.test(t)) bad('M-12', 'missing <title>');

  // Font families (M-8) wherever declared
  for (const m of t.matchAll(/font-family\s*[:=]\s*["]?([^";>]+)/g)) if (!FONT_OK.some((r) => r.test(m[1]))) bad('M-8', `unsupported font family ${m[1].trim()}`);

  let texts;
  if (rel.endsWith('.svg')) {
    if (!new RegExp(`viewBox="0 0 ${PAGE_W} ${PAGE_H}"`.replace(/\./g, '\\.')).test(t)) bad('M-5', `SVG page must use viewBox="0 0 ${PAGE_W} ${PAGE_H}"`);
    for (const tag of ['svg', 'g', 'text', 'tspan']) if (!balanced(t, tag)) bad('M-5', `unbalanced <${tag}>`);
    const gStack = [];
    for (const m of t.matchAll(/<g\b[^>]*>|<\/g>|<rect\b[^>]*>/g)) {
      if (m[0].startsWith('</g')) { gStack.pop(); continue; }
      if (m[0].startsWith('<g')) { gStack.push(/transform=/.test(m[0])); continue; }
      const [x, y, w, h] = ['x', 'y', 'width', 'height'].map((a) => parseFloat(attr(m[0], a) ?? '0'));
      if (w < 0 || h < 0) bad('M-5', `negative rect size at (${x}, ${y})`);
      if (!/transform=/.test(m[0]) && !gStack.includes(true) && (x < -0.5 || y < -0.5 || x + w > PAGE_W + 0.5 || y + h > PAGE_H + 0.5)) bad('M-5', `rect outside page at (${x}, ${y})`);
    }
    texts = svgTexts(t);
    svgTextCache.set(rel, texts);
    for (const el of texts) {
      if (el.size < MIN_PT) bad('M-4', `text "${el.text.slice(0, 30)}" at ${el.size} pt`);
      if (LOW_CONTRAST_TEXT.has(el.fill)) bad('M-12', `low-contrast text fill ${el.fill}: "${el.text.slice(0, 30)}"`);
      if (el.transformed || Number.isNaN(el.x)) continue;
      if (el.y < 0 || el.y > PAGE_H) bad('M-5', `text baseline outside page: "${el.text.slice(0, 30)}"`);
      const w = width(el);
      const [l, r] = el.anchor === 'middle' ? [el.x - w / 2, el.x + w / 2] : el.anchor === 'end' ? [el.x - w, el.x] : [el.x, el.x + w];
      if (l < 0 || r > PAGE_W) bad('M-6', `text likely clipped at page edge (est. ${l.toFixed(0)}–${r.toFixed(0)} pt): "${el.text.slice(0, 40)}"`);
      else if (l < MARGIN - 2 || r > PAGE_W - MARGIN + 2) warn('M-6', `text extends into margin (est. ${l.toFixed(0)}–${r.toFixed(0)} pt): "${el.text.slice(0, 40)}"`);
    }
  } else {
    for (const tag of ['html', 'body', 'section', 'div', 'table']) if (!balanced(t, tag)) bad('M-5', `unbalanced <${tag}>`);
    if (!/<html\b[^>]*\blang=/.test(t)) bad('M-12', 'html without lang');
    for (const m of t.matchAll(/(?:^|[;{\s])color\s*:\s*(#[0-9a-f]{3,6})/gi)) if (LOW_CONTRAST_TEXT.has(m[1].toLowerCase())) bad('M-12', `low-contrast CSS text colour ${m[1]}`);
    const body = t.replace(/<style>[\s\S]*?<\/style>/g, '').replace(/<!--[\s\S]*?-->/g, '');
    texts = body.split(/<(?:p|li|td|th|h[1-6]|div|span|figcaption|dt|dd)\b[^>]*>/).map((s) => ({ text: decode(s) }));
  }

  // M-14 command lines in SVG prototypes.
  if (rel.endsWith('.svg')) {
    const labelledExample = /printed, not a command/i.test(t);
    const annotatedCopy = /ANNOTATED COPY|annotated copy/i.test(t);
    for (const el of texts) {
      if (!COMMAND_SKELETONS.has(el.text.normalize('NFKC').toUpperCase().replace(/[^A-Z]/g, ''))) continue;
      const cursive = /cursive/i.test(el.family);
      if (cursive && (labelledExample || annotatedCopy)) continue;
      const msg = `standalone command line "${el.text}"${cursive ? ' in an unlabelled handwriting example' : ''}`;
      if (LEGACY_COMMAND_FILES.has(rel)) warn('M-14', `${msg} (superseded prototype kept as history)`); else bad('M-14', msg);
    }
  }
  // M-15 PC companion pages: banner and labelled controls.
  if (rel.endsWith('.html') && (rel.startsWith('companion') || /class="ctl/.test(t))) {
    if (rel.startsWith('companion') && !/Nothing on this page works/.test(t)) bad('M-15', 'companion page without the non-functional banner');
    for (const m of t.matchAll(/<span class="ctl[^"]*">([\s\S]*?)<\/span>\s*(?=<|$)/g)) if (!/illustration/i.test(m[0]) && !/::after[^}]*illustration/.test(t)) bad('M-15', `control without "illustration" label: "${decode(m[1]).slice(0, 30)}"`);
  }

  // Text-content rules on each text element / HTML block.
  for (const { text } of texts) {
    if (rel.startsWith('templates') && TEMPLATE_RESERVED.test(text)) bad('M-8', `template prints a reserved or command-like word (Agent 11 v3 list): "${text.slice(0, 50)}"`);
    if (/[✓✗✔✘]/.test(text)) bad('M-8', `check/cross glyph (renders as "?" in the device renderer; use words): "${text.slice(0, 40)}"`);
    if (/\b[A-Za-z]_[A-Za-z0-9{]/.test(text)) bad('M-8', `underscore subscript in visible text: "${text.slice(0, 40)}"`);
    for (const [re, what] of CLAIMS) if (re.test(text)) bad('M-9', `${what}: "${text.slice(0, 60)}"`);
    for (const [re, what] of FEATURE_CLAIMS) if (re.test(text)) bad('M-13', `${what}: "${text.slice(0, 60)}"`);
    for (const [re, what] of WORDING) if (re.test(text)) bad('M-16', `${what}: "${text.slice(0, 60)}"`);
    if (/\bverified\b/i.test(text) && /AI-generated|general knowledge/i.test(text) && !/not verified|unverified/i.test(text)) bad('M-9', `"verified" beside AI-generated content: "${text.slice(0, 60)}"`);
    if (/\b(?:unlocked|AI help is on|ready to answer|answers are on)\b/i.test(text) && /\b(?:unknown|could not be confirmed|unconfirmed|not sure)\b/i.test(text)) bad('M-10', `permissive state shown while the state is unknown: "${text.slice(0, 60)}"`);
    if (/exam lock/i.test(text) && /(?:write|writing) UNLOCK AI/i.test(text) && !/\b(?:cannot|can't|can not|does not|doesn't|won't|will not|never|no effect|only)\b/i.test(text)) bad('M-10', `exam lock appears liftable by handwriting: "${text.slice(0, 60)}"`);
  }
}

// M-7 protected answers in the tablet prototypes that renderer fixtures reproduce.
const FIXDIR = SELF_TEST ? '/nonexistent' : join(REPO, 'tests/fixtures/agent10/renderer');
let m7checked = 0;
if (existsSync(FIXDIR)) for (const fn of readdirSync(FIXDIR).filter((n) => n.endsWith('.json'))) {
  const fx = JSON.parse(readFileSync(join(FIXDIR, fn), 'utf8'));
  if (!fx.protected?.values?.length || !Array.isArray(fx.svg)) continue;
  let lines = fx.svg.flatMap((s) => (svgTextCache.get(`svg/${s}`) ?? []).map((e) => e.text));
  // A fixture may name SVG-specific values/scope when the static prototype's wording differs from the fixture.
  const values = fx.protected.svgValues ?? fx.protected.values;
  const scope = fx.protected.svgScopeHeading ?? fx.protected.scopeHeading;
  if (scope) {
    const i = lines.findIndex((l) => norm(l).startsWith(norm(scope)));
    if (i < 0) { problems.push(`svg/${fx.svg[0]}: M-7 scope heading "${scope}" not found`); continue; }
    const j = lines.findIndex((l, k) => k > i && /^\d+\s+[A-Z]/.test(l.trim()));   // next numbered section
    lines = lines.slice(i, j < 0 ? undefined : j);
  }
  const all = norm(lines.join(' \u0000 '));
  const esc = (v) => norm(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  for (const v of values) if (new RegExp(`(^|[^a-z0-9])${esc(v)}($|[^a-z0-9])`).test(all)) problems.push(`svg/${fx.svg.join(', svg/')}: M-7 protected value printed: "${v}"`);
  m7checked++;
}

// M-11 references inside Agent 10 documents.
const DOCS = join(REPO, 'docs/agent10');
let docRefs = 0;
for (const fn of SELF_TEST ? [] : readdirSync(DOCS).filter((n) => n.endsWith('.md'))) {
  const t = readFileSync(join(DOCS, fn), 'utf8');
  for (const m of t.matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)) {
    if (/^[a-z]+:/i.test(m[1])) continue;
    docRefs++;
    if (!existsSync(join(DOCS, m[1]))) problems.push(`docs/agent10/${fn}: M-11 broken link ${m[1]}`);
  }
  for (const m of t.matchAll(/`((?:docs|prototypes|tests\/fixtures|design)\/agent10\/[\w./-]+?)`/g)) {
    if (/[*<>…]/.test(m[1])) continue;
    docRefs++;
    if (!existsSync(join(REPO, m[1]))) problems.push(`docs/agent10/${fn}: M-11 path not found ${m[1]}`);
  }
}

if (SELF_TEST) {
  let failures = 0;
  for (const f of list) {
    const rel = relative(ROOT, f), name = f.split('/').pop();
    const mine = problems.filter((p) => p.startsWith(`${rel}:`));
    const want = name.match(/^(m-?\d+)-/i)?.[1].toUpperCase().replace(/^M-?/, 'M-');
    const ok = want ? mine.some((p) => p.includes(` ${want} `)) : mine.length === 0;
    if (!ok) failures++;
    console.log(`${ok ? 'pass' : 'FAIL'}  ${name}  expected ${want ?? 'no problems'}; got ${mine.length ? mine.map((p) => p.slice(rel.length + 2, rel.length + 60)).join(' | ') : 'none'}`);
  }
  console.log(`validator self-test: ${list.length} files, ${failures} unexpected`);
  process.exit(failures === 0 && list.length > 0 ? 0 : 1);
}
for (const p of problems) console.log(p);
if (SHOW_WARNINGS) for (const w of warnings) console.log(`warning ${w}`);
const est = warnings.filter((w) => / M-6 /.test(w)).length;
console.log(`agent10 prototypes: ${list.length} files, ${problems.length} problems, ${warnings.length} warnings (M-7: ${m7checked} protected fixtures checked; M-11: ${docRefs} document references checked)`);
console.log(`  estimated typography warnings (M-6, average glyph widths, not font metrics): ${est}; other warnings: ${warnings.length - est}`);
if (MEASURED) {
  // Measured renderer defects come from check-remediation.mjs (pdftotext, content streams, 300 dpi ink), not from estimates.
  const rep = JSON.parse(readFileSync(MEASURED, 'utf8'));
  const open = rep.filter((r) => r.id.endsWith('-before') && !r.pass).map((r) => r.finding);
  console.log(`  measured renderer defects still open (remediation report): ${open.length} — ${[...new Set(open)].join('; ')}`);
}
process.exit(problems.length === 0 ? 0 : 1);
