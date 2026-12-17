// Agent 10 integration check: existing response layouts through the REAL answer pipeline.
//
//   node prototypes/agent10/tools/integration-layouts.mjs <combined-tree> <output-dir>
//
// <combined-tree> is a scratch checkout that holds Agent 2's activation, answer flow, composition and renderer,
// Agent 3's solvers, the shared mocks and Agent 9's independent harness (tests/reliability/agent9/harness.ts).
// Nothing here is a renderer or a pipeline of Agent 10's own: every response below is produced by
//   synthetic page lines → A2 recognizer interface (synthetic, labelled mock) → A2 activation engine (ANSWER,
//   lock, ledger) → A2 context analysis → A2 chatbot + A3 solvers (scripted model) → A2 study policy →
//   A2 compose → A2 renderResponsePdf → A2 delivery coordinator → mock device.
// Stand-ins (not real components): the recognizer (text is given, not read from ink), the model (scripted
// replies) and the device (shared mock). Synthetic content only; no model call, no tablet, no network.
//
// Each scenario states what the existing Agent 10 layout requires (docs/agent10/RESPONSE-INTEGRATION.md) and
// the tool reports PASS / FAIL per requirement plus measured PDF properties. Output PDFs go to <output-dir>
// (outside the repository).
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
// --present: render through Agent 10's display-only adapter (prototypes/agent10/interface/present.mjs) before Agent 2's
// renderer, exactly as a composition root would via the delivery coordinator's `render` option.
const PRESENT = args.includes('--present');
const [treeArg, outArg] = args.filter((a) => !a.startsWith('--'));
if (!treeArg || !outArg) { console.error('usage: integration-layouts.mjs [--present] <combined-tree> <output-dir>'); process.exit(2); }
const { present } = await import(new URL('../interface/present.mjs', import.meta.url).href);
const { alternativeReadingDocument } = await import(new URL('../interface/states.mjs', import.meta.url).href);
const tree = resolve(treeArg), out = resolve(outArg);
if (out.startsWith(resolve(fileURLToPath(new URL('../../..', import.meta.url))))) { console.error('refusing to write inside the repository'); process.exit(2); }
mkdirSync(out, { recursive: true });
const load = (rel) => import(pathToFileURL(join(tree, rel)).href);

const H = await load('tests/reliability/agent9/harness.ts');
const F = await load('tests/reliability/agent9/faults.ts');
const { createScienceSolvers } = await load('src/subjects/math/shared/registry.ts');
const ST = await load('src/study/index.ts');
const { createMemoryStore } = await load('tests/mocks/memoryStore.ts');
const COMPOSE = H.a2.COMPOSE;
const live = () => new AbortController().signal;
const reply = (...sections) => JSON.stringify({ sections: sections.map(([role, heading, text]) => ({ role, heading, text })) });

// ---- Scenarios (synthetic questions; scripted model text where the model would be called) -----------------
const S = [
  { id: 'L01-general', layout: 'General AI answer', lines: [{ text: 'Why do we see lightning before we hear thunder?' }],
    llm: reply(['answer', 'Answer', 'Light travels much faster than sound, so the flash reaches you first.'], ['explanation', 'Why', 'Light takes almost no time to cross a few kilometres; sound takes about 3 seconds per kilometre.']),
    expect: { status: 'composed', include: [/faster than sound/], exclude: [/Verified by the calculation engine/] } },
  { id: 'L02-maths-verified', layout: 'Mathematical explanation (engine verified)', lines: [{ text: '2x + 3 = 11', kind: 'math' }], mode: 'full-explanation',
    llm: reply(['explanation', 'Explanation', 'Subtract 3 from both sides, then divide by 2.']),
    expect: { status: 'composed', include: [/x\s*=\s*4\b/, /Verified by the calculation engine/] } },
  { id: 'L03-maths-quadratic', layout: 'Mathematical explanation (two roots)', lines: [{ text: 'x^2 - 5x + 6 = 0', kind: 'math' }], mode: 'full-explanation',
    llm: reply(['explanation', 'Explanation', 'Factorise into two brackets.']),
    expect: { status: 'composed', include: [/2/, /3/] } },
  { id: 'L04-physics', layout: 'Physics solution', lines: [{ text: 'A 2 kg mass accelerates at 3 m/s^2. What is the resultant force?' }], mode: 'full-explanation',
    llm: reply(['explanation', 'Explanation', 'Use Newton\'s second law.']),
    expect: { status: 'composed', include: [/6\s*N/] } },
  { id: 'L05-biology', layout: 'Biology explanation', lines: [{ text: 'Explain what osmosis is.' }], mode: 'full-explanation',
    llm: reply(['answer', 'Answer', 'Osmosis is the movement of water across a partially permeable membrane from a dilute solution to a more concentrated one.']),
    // INT-18: one answer only (the curated reference's, or the model's when there is no curated answer).
    expect: { status: 'composed', include: [/permeable/], exclude: [/Verified by the calculation engine/, /— Answer[\s\S]*(?:The answer|the command word “ANSWER”)/] } },
  { id: 'L06-biology-cross', layout: 'Biology explanation (genetic cross)', lines: [{ text: 'Cross Aa x Aa. What is the ratio of phenotypes?' }], mode: 'full-explanation',
    llm: reply(['explanation', 'Explanation', 'Draw a Punnett square.']),
    expect: { status: 'composed', include: [/3\s*(?:dominant \w+\s*)?:\s*1/] } },
  { id: 'L07-tutor', layout: 'Step-by-step tutoring', lines: [{ text: '3x - 5 = 7', kind: 'math' }], mode: 'tutor',
    llm: reply(['step', 'Step 1', 'What could you add to both sides to remove the -5?']),
    expect: { status: 'composed', exclude: [/x\s*=\s*4\b/] } },
  { id: 'L08-hint', layout: 'Hint', lines: [{ text: '5x + 2 = 17', kind: 'math' }], mode: 'hint',
    llm: reply(['hint', 'Hint', 'Start by removing the constant term from the left side.']),
    expect: { status: 'composed', exclude: [/x\s*=\s*3\b/] } },
  { id: 'L09-check-my-work', layout: 'Check my work (error in line 2)', lines: [{ text: '2x + 3 = 11', kind: 'math' }, { text: '2x = 14', kind: 'math' }, { text: 'x = 7', kind: 'math' }], mode: 'check-my-work',
    llm: reply(['check', 'Check', 'Look again at how the 3 moved to the right-hand side.']),
    expect: { status: 'composed', exclude: [/Your work is correct/i] } },
  { id: 'L10-uncertain-number', layout: 'Uncertain handwriting (a number read with low confidence)', lines: [{ text: '4x + 1 = 9', kind: 'math', confidence: 0.42 }],
    llm: reply(['answer', 'Answer', 'x = 2']),
    expect: { status: ['clarification', 'unreadable'], exclude: [/x\s*=\s*2\b/] } },
  { id: 'L11-incomplete', layout: 'Incomplete question', lines: [{ text: 'Find the value of' }],
    llm: reply(['answer', 'Answer', 'Unknown']),
    expect: { status: ['clarification', 'unreadable'] } },
  { id: 'L12-empty', layout: 'Nothing above ANSWER', lines: [],
    llm: reply(['answer', 'Answer', 'Unknown']),
    expect: { status: ['clarification', 'unreadable'] } },
  { id: 'L13-unsupported', layout: 'Unsupported question (no engine check possible)', lines: [{ text: 'Prove that there are infinitely many primes.' }], mode: 'full-explanation',
    llm: reply(['unsupported', 'Not checked', 'This proof is outside what the calculation engine can check.'], ['explanation', 'Outline', 'Assume finitely many primes and multiply them together, then add 1.']),
    expect: { status: 'composed', exclude: [/Verified by the calculation engine/] } },
  { id: 'L16-practice-paper', layout: 'Practice paper (Agent 4 study service)', lines: [{ text: 'Practice paper on linear equations, fractions' }], mode: 'exam-preparation', study: true,
    llm: reply(['answer', 'Answer', 'unused']),
    expect: { status: ['composed', 'failed'], exclude: [/Answer key/] } },
  { id: 'L17-practice-no-topics', layout: 'Practice paper without topics', lines: [{ text: 'Make me a practice paper' }], mode: 'exam-preparation', study: true,
    llm: reply(['answer', 'Answer', 'unused']),
    expect: { status: ['clarification'] } },
  { id: 'L14-locked', layout: 'AI locked', lines: [{ text: '2x + 3 = 11', kind: 'math' }], lockFirst: true,
    llm: reply(['answer', 'Answer', 'x = 4']),
    expect: { status: 'none' } },
  { id: 'L15-model-failure', layout: 'Failed request (model error)', lines: [{ text: 'Why is the sky blue?' }],
    llm: { throw: 'unavailable' },
    expect: { status: 'failed' } },
];

// ---- Measurements on the delivered PDF ---------------------------------------------------------------------
const pdftext = (p, layout = false) => execFileSync('pdftotext', [...(layout ? ['-layout'] : []), '-enc', 'UTF-8', p, '-'], { encoding: 'utf8' });
function measurePdf(bytes, path, plain) {
  const raw = Buffer.from(bytes).toString('latin1');
  const sizes = [...raw.matchAll(/\/F\d+ ([0-9.]+) Tf/g)].map((m) => Number(m[1]));
  const colour = /(?:^|\s)[0-9.]+ [0-9.]+ [0-9.]+ (?:rg|RG)\b|(?:^|\s)[0-9.]+ [0-9.]+ [0-9.]+ [0-9.]+ (?:k|K)\b/m.test(raw);
  const text = pdftext(path), layout = pdftext(path, true);
  const pages = text.split('\f').filter((t, i, a) => i < a.length - 1 || t.trim() !== '');
  // Agent 2's own uncertainty marker "[?]" is deliberate, not a substituted glyph.
  const q = (s) => (s.replace(/\[\?\]/g, '').match(/\?/g) ?? []).length;
  const commandLines = layout.split('\n').map((l) => l.replace(/[^A-Za-z]/g, '').toUpperCase()).filter((l) => ['ANSWER', 'LOCKAI', 'UNLOCKAI'].includes(l));
  return {
    pages: pages.length, minFontPt: sizes.length ? Math.min(...sizes) : null, textBelow8pt: sizes.filter((s) => s < 8).length,
    colourOperators: colour, substitutedGlyphs: Math.max(0, q(text) - q(plain)),
    footerOnEveryPage: pages.every((p) => /Page \d+ of \d+/.test(p)), standaloneCommandLines: commandLines.length,
    mockLabel: /MOCK/.test(text), firstLine: (text.split('\n').find((l) => l.trim() !== '') ?? '').trim().slice(0, 80),
  };
}

// ---- Run --------------------------------------------------------------------------------------------------
const results = [];
for (const sc of S) {
  const llm = F.scriptedLlm([sc.llm, sc.llm]);
  const port = F.scriptedUploadPort(['ok']);
  const h = await H.harness({ llm, port, solvers: createScienceSolvers(), ...(sc.mode ? { preferences: { mode: sc.mode, detail: 'adaptive', hintsFirst: true } } : {}), ...(sc.study ? { study: ST.createStudyService({ store: createMemoryStore(), clock: ST.fixedClock('2026-12-14T10:00:00Z') }) } : {}) });
  h.setPage(h.nbA, 0, [...sc.lines.map((l, i) => ({ ...l, line: i })), { text: 'ANSWER', line: sc.lines.length }]);
  if (sc.lockFirst) await h.lock.pcLock();
  const first = await h.handle(h.nbA);
  const reports = await h.delivery.deliverPending(live());
  const outcome = first.outcomes?.[0]?.status ?? 'none';
  const resp = first.responses[0];
  const plain = resp === undefined ? '' : COMPOSE.renderPlainText(resp);
  const r = { id: sc.id, layout: sc.layout, outcome, outcomeCode: first.outcomes?.[0]?.code ?? null, delivery: reports.map((x) => x.status), modelCalls: llm.calls.length, uploads: port.onDevice.length, checks: [] };
  if (resp !== undefined) {
    writeFileSync(join(out, `${sc.id}.response.json`), JSON.stringify(resp, null, 2));
    const shown = PRESENT ? present(resp).response : resp;
    const bytes = COMPOSE.renderResponsePdf(shown);
    const p = join(out, `${sc.id}.pdf`);
    writeFileSync(p, bytes);
    writeFileSync(join(out, `${sc.id}.txt`), plain);
    if (PRESENT) writeFileSync(join(out, `${sc.id}.presented.txt`), COMPOSE.renderPlainText(shown));
    r.pdf = measurePdf(bytes, p, PRESENT ? COMPOSE.renderPlainText(shown) : plain);
    r.presented = PRESENT ? present(resp).changes.map((c) => c.rule) : [];
    // INT-01, INT-02 and INT-04 as checks on the printed page.
    const printed = pdftext(p);
    r.printedDefects = {
      commandWordHeading: /the command word “ANSWER”/.test(printed),
      aiLabelWithoutModel: resp.provenance.llm === null && /AI-generated|generated by a local AI model/.test(printed),
    };
    r.verified = resp.provenance?.verified ?? null;
    r.title = resp.title ?? null;
  }
  const ok = (name, pass, detail = '') => r.checks.push({ name, pass, detail });
  const want = [sc.expect.status].flat();
  ok('outcome', want.includes(outcome), `got ${outcome}${r.outcomeCode ? ` (${r.outcomeCode})` : ''}; expected ${want.join(' or ')}`);
  for (const re of sc.expect.include ?? []) ok(`includes ${re}`, re.test(plain), '');
  for (const re of sc.expect.exclude ?? []) ok(`excludes ${re}`, !re.test(plain), '');
  if (outcome === 'none' || outcome === 'failed') {
    ok('nothing delivered', port.onDevice.length === 0, `${port.onDevice.length} upload(s)`);
  }
  if (outcome === 'clarification' || outcome === 'unreadable') {
    ok('no model call for a clarification', llm.calls.length === 0, `${llm.calls.length} call(s)`);
    ok('not presented as verified', r.verified !== true, '');
  }
  if (r.pdf) {
    ok('no "command word" heading (INT-01)', !r.printedDefects.commandWordHeading, '');
    ok('no AI label when no model ran (INT-02)', !r.printedDefects.aiLabelWithoutModel, '');
    ok('grayscale only', !r.pdf.colourOperators, '');
    ok('no substituted glyphs', r.pdf.substitutedGlyphs === 0, `${r.pdf.substitutedGlyphs} extra "?"`);
    ok('no standalone command line', r.pdf.standaloneCommandLines === 0, '');
    ok('footer on every page', r.pdf.footerOnEveryPage, '');
    ok('mock recognition is labelled', r.pdf.mockLabel, '');
    ok('text ≥ 8 pt (design system)', r.pdf.textBelow8pt === 0, `smallest ${r.pdf.minFontPt} pt`);
  }
  results.push(r);
}

// ---- L18: alternative readings (Agent 10 wording from Agent 2's ClarificationTarget, Agent 2's composeClarification) --
// The answer flow does not call selectClarification today, so this document is composed directly, not through the
// harness: it shows the layout the flow would deliver. It is reported as "direct composition", not as integration.
{
  const target = { region: 0, reason: 'conflict', options: ['x^2 = 3.5', 'x^2 = 35'] };
  const d = alternativeReadingDocument(target);
  const request = { pageIndex: 0, mode: 'full-explanation', detail: 'adaptive', hintsFirst: true, question: [{ kind: 'math', content: target.options[0], confidence: 0.45 }] };
  const resp = COMPOSE.composeClarification({ request }, { requestKey: 'agent10-l18', recognizer: { name: 'synthetic-fixture', mock: true }, llmName: null, now: new Date('2026-12-15T10:00:00Z') }, d.heading, d.text, d.warnings);
  const shown = PRESENT ? present(resp).response : resp;
  const plain = COMPOSE.renderPlainText(resp);
  const bytes = COMPOSE.renderResponsePdf(shown);
  const p = join(out, 'L18-alternative-readings.pdf');
  writeFileSync(p, bytes);
  writeFileSync(join(out, 'L18-alternative-readings.response.json'), JSON.stringify(resp, null, 2));
  if (PRESENT) writeFileSync(join(out, 'L18-alternative-readings.presented.txt'), COMPOSE.renderPlainText(shown));
  const r = { id: 'L18-alternative-readings', layout: 'Alternative readings (direct composition, not via the answer flow)', outcome: 'clarification', delivery: [], modelCalls: 0, uploads: 0, checks: [] };
  r.pdf = measurePdf(bytes, p, PRESENT ? COMPOSE.renderPlainText(shown) : plain);
  const printed = pdftext(p);
  const ok = (name, pass, detail = '') => r.checks.push({ name, pass, detail });
  ok('both readings printed', /1\. “x(\^2|²) = 3\.5” 2\. “x(\^2|²) = 35”/.test(printed.replace(/\s+/g, ' ')), '');
  ok('not presented as verified', resp.provenance.verified !== true, '');
  ok('no AI label when no model ran (INT-02)', !/AI-generated|generated by a local AI model/.test(printed), '');
  ok('grayscale only', !r.pdf.colourOperators, '');
  ok('no substituted glyphs', r.pdf.substitutedGlyphs === 0, `${r.pdf.substitutedGlyphs} extra "?"`);
  ok('no standalone command line', r.pdf.standaloneCommandLines === 0, '');
  ok('mock recognition is labelled', r.pdf.mockLabel, '');
  ok('text ≥ 8 pt (design system)', r.pdf.textBelow8pt === 0, `smallest ${r.pdf.minFontPt} pt`);
  results.push(r);
}

writeFileSync(join(out, PRESENT ? 'integration-report-presented.json' : 'integration-report.json'), JSON.stringify(results, null, 2));
let fails = 0;
for (const r of results) {
  const bad = r.checks.filter((c) => !c.pass);
  fails += bad.length;
  console.log(`${r.id.padEnd(22)} ${r.outcome.padEnd(13)} ${r.pdf ? `pages ${r.pdf.pages} min ${r.pdf.minFontPt}pt` : 'no document'.padEnd(17)}  ${bad.length === 0 ? 'all checks pass' : bad.map((c) => `FAIL ${c.name}${c.detail ? ` [${c.detail}]` : ''}`).join('; ')}`);
}
console.log(`${results.length} scenarios; ${fails} failed checks`);
