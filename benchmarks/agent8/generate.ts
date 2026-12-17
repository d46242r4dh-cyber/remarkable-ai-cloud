// Agent 8: regenerates every committed synthetic fixture and the scorer-validation results.
// Usage:  node benchmarks/agent8/generate.ts          (write files)
//         node benchmarks/agent8/generate.ts --check  (exit 1 if any committed file is stale)
// Reads and writes only inside tests/fixtures/agent8/ and benchmarks/agent8/results/. No network.
import { rasterReport } from './raster/fixtures.ts';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CORPUS } from '../../tests/fixtures/agent8/corpus.ts';
import { COMMAND_CASES } from '../../tests/fixtures/agent8/commands.ts';
import { scoreBenchmark } from './lib/score.ts';
import { scoreCommands } from './lib/commands.ts';
import { benchmarkMarkdown, commandMarkdown, regionMarkdown, securityMarkdown } from './lib/report.ts';
import { degradedPredictions, naiveCommandOutcomes, perfectCommandOutcomes, perfectPredictions } from './lib/synthetic.ts';
import { commandStrokeFixtures, mathStrokeFixtures } from './strokes/fixtures.ts';
import { REGION_FIXTURE_NOTICE, REGION_REFERENCES, REGION_SCENARIOS } from '../../tests/fixtures/agent8/regions.ts';
import { scoreRegions } from './lib/regions.ts';
import { rasterManifest } from './strokes/rasterFixtures.ts';
import { COMMAND_SECURITY_NOTICE, SECURITY_CASES } from '../../tests/fixtures/agent8/commandSecurity.ts';
import { naiveOutcome, referenceOutcome, scoreCommandSecurity } from './lib/commandSecurity.ts';
import { agreementAnalysis, perClassCalibration, selectThreshold, splitOf, trialsForZeroEvents } from './lib/calibrationPlus.ts';
import { simulatedReaderPairs } from './lib/synthetic.ts';
import { AMBIGUITY_ENTRIES, AMBIGUITY_NOTICE } from '../../tests/fixtures/agent8/mathAmbiguity.ts';
import { classifyReading, decisionFor } from './lib/ambiguity.ts';
import { calibrationValidationMarkdown, type CalibrationValidation } from './lib/report.ts';
import { advancedManifest } from './strokes/advanced.ts';
import { auditLeakage, evidenceBanner, perModelCalibration, splitByWriter, sufficiency } from './lib/evaluation.ts';
import { simulatedWriterItems } from './lib/synthetic.ts';
import { TEMPORAL_SCENARIOS } from '../../tests/fixtures/agent8/commandTemporal.ts';
import { naiveGate, referenceGate, scoreTemporal, TEMPORAL_NOTICE } from './lib/commandTemporal.ts';
import { DIAGRAMS, DIAGRAM_NOTICE } from '../../tests/fixtures/agent8/scienceDiagrams.ts';
import { scoreDiagram, type DiagramOutput } from './lib/diagrams.ts';
import { R83_ENTRIES, R83_NOTICE } from '../../tests/fixtures/agent8/mathAmbiguityR83.ts';
import { AMBIGUITY_CASES, MEANING_NOTICE, MEANING_PAIRS } from '../../tests/fixtures/agent8/meaningPairs.ts';
import { compareMeaning, intrinsicAmbiguities } from './lib/mathMeaning.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIX = join(ROOT, 'tests', 'fixtures', 'agent8');
const RES = join(ROOT, 'benchmarks', 'agent8', 'results');
const json = (v: unknown) => `${JSON.stringify(v, null, 1)}\n`;
const COMMAND_DISCLAIMER = 'SYNTHETIC VALIDATION ONLY: simulated outcomes built to test the scorer. No recognition model was run.';

export function buildOutputs(): Map<string, string> {
  const out = new Map<string, string>();
  out.set(join(FIX, 'corpus.json'), json(CORPUS));
  out.set(join(FIX, 'commands.json'), json({ meta: { synthetic: true, notice: 'Fully synthetic activation-command cases. Recognition evidence labels only; execution policy belongs to Agent 2 and Agent 1.' }, cases: COMMAND_CASES }));
  const perfect = perfectPredictions(CORPUS), degraded = degradedPredictions(CORPUS);
  out.set(join(FIX, 'predictions', 'perfect.json'), json(perfect));
  out.set(join(FIX, 'predictions', 'degraded.json'), json(degraded));
  const cmdPerfect = perfectCommandOutcomes(COMMAND_CASES), cmdNaive = naiveCommandOutcomes(COMMAND_CASES);
  const cmdFile = (name: string, desc: string, o: typeof cmdPerfect) => ({ meta: { name, source: 'synthetic-validation', modelInference: false, description: desc }, outcomes: o.map(({ id, detected, confidence }) => ({ id, detected, confidence })) });
  out.set(join(FIX, 'predictions', 'commands-perfect.json'), json(cmdFile('commands-perfect', 'Ideal conservative recognizer (upper bound). NOT a model.', cmdPerfect)));
  out.set(join(FIX, 'predictions', 'commands-naive.json'), json(cmdFile('commands-naive', 'Deliberately naive strawman (ignores strike-through, case, punctuation; completes partial words). NOT a model.', cmdNaive)));
  out.set(join(FIX, 'strokes', 'commands.strokes.json'), `${JSON.stringify(commandStrokeFixtures())}\n`);
  out.set(join(FIX, 'strokes', 'math.strokes.json'), `${JSON.stringify(mathStrokeFixtures())}\n`);
  for (const [name, set] of [['perfect', perfect], ['degraded', degraded]] as const) {
    const r = scoreBenchmark(CORPUS, set, name);
    out.set(join(RES, `validation-${name}.json`), json(r));
    out.set(join(RES, `validation-${name}.md`), benchmarkMarkdown(r));
  }
  for (const [name, o] of [['commands-perfect', cmdPerfect], ['commands-naive', cmdNaive]] as const) {
    const r = scoreCommands(o);
    out.set(join(RES, `validation-${name}.json`), json({ meta: { source: 'synthetic-validation', modelInference: false, disclaimer: COMMAND_DISCLAIMER }, report: r }));
    out.set(join(RES, `validation-${name}.md`), commandMarkdown(name, r, COMMAND_DISCLAIMER));
  }
  out.set(join(FIX, 'regions.json'), json({ meta: { synthetic: true, notice: REGION_FIXTURE_NOTICE }, references: REGION_REFERENCES, scenarios: REGION_SCENARIOS }));
  const regionRows = REGION_SCENARIOS.map((s) => ({ scenario: s.name, description: s.description, report: scoreRegions(REGION_REFERENCES, s.detections) }));
  out.set(join(RES, 'validation-regions.json'), json({ meta: { source: 'synthetic-validation', modelInference: false, disclaimer: REGION_FIXTURE_NOTICE }, scenarios: regionRows.map((r) => ({ scenario: r.scenario, totals: r.report.totals, problems: r.report.problems })) }));
  out.set(join(FIX, 'raster-manifest.json'), json(rasterManifest()));
  out.set(join(FIX, 'commandSecurity.json'), json({ meta: { synthetic: true, notice: COMMAND_SECURITY_NOTICE }, cases: SECURITY_CASES }));
  for (const [name, f] of [['security-reference', (c: (typeof SECURITY_CASES)[number]) => referenceOutcome(c.observation, c.world)], ['security-naive', (c: (typeof SECURITY_CASES)[number]) => naiveOutcome(c.observation)]] as const) {
    const emitted = SECURITY_CASES.map((c) => ({ id: c.id, outcome: f(c) }));
    const r = scoreCommandSecurity(SECURITY_CASES, emitted);
    const disclaimer = `${COMMAND_SECURITY_NOTICE} ${name === 'security-reference' ? 'Reference policy (proposal) checked against its own labels: consistency check, not a measurement.' : 'Deliberately naive strawman (first reader, exact text only). NOT a model.'}`;
    out.set(join(FIX, 'predictions', `${name}.json`), json({ meta: { name, source: 'synthetic-validation', modelInference: false }, outcomes: emitted }));
    out.set(join(RES, `validation-${name}.json`), json({ meta: { source: 'synthetic-validation', modelInference: false, disclaimer }, report: r }));
    out.set(join(RES, `validation-${name}.md`), securityMarkdown(name, r, disclaimer));
  }
  out.set(join(RES, 'validation-regions.md'), regionRows.map((r) => regionMarkdown(`${r.scenario} (${r.description})`, r.report, REGION_FIXTURE_NOTICE)).join('\n'));
  out.set(join(FIX, 'mathAmbiguity.json'), json({ meta: { synthetic: true, notice: AMBIGUITY_NOTICE }, entries: AMBIGUITY_ENTRIES.map((e) => ({ ...e, readings: e.readings.map((r) => ({ ...r, evidence: classifyReading(e.intended, r.latex).evidence })), decision: decisionFor(e.readings.map((r) => classifyReading(e.intended, r.latex).cls)) })) }));
  out.set(join(FIX, 'strokes', 'advanced.manifest.json'), json(advancedManifest()));
  out.set(join(FIX, 'mathAmbiguityR83.json'), json({ meta: { synthetic: true, notice: R83_NOTICE }, entries: R83_ENTRIES.map((e) => ({ ...e, readings: e.readings.map((r) => ({ ...r, evidence: classifyReading(e.intended, r.latex).evidence })), decision: decisionFor(e.readings.map((r) => classifyReading(e.intended, r.latex).cls)) })) }));
  out.set(join(FIX, 'scienceDiagrams.json'), json({ meta: { synthetic: true, notice: DIAGRAM_NOTICE }, diagrams: DIAGRAMS }));
  out.set(join(FIX, 'meaningPairs.json'), json({
    meta: { synthetic: true, notice: MEANING_NOTICE },
    pairs: MEANING_PAIRS.map((x) => ({ ...x, categories: compareMeaning(x.a, x.b).categories })),
    ambiguities: AMBIGUITY_CASES.map((x) => ({ ...x, questions: intrinsicAmbiguities(x.reading).map((q) => q.question) })),
  }));
  out.set(join(RES, 'validation-diagrams.md'), diagramValidation());
  out.set(join(RES, 'validation-raster-dpi.md'), rasterReport());
  out.set(join(FIX, 'commandTemporal.json'), json({ meta: { synthetic: true, notice: TEMPORAL_NOTICE }, scenarios: TEMPORAL_SCENARIOS }));
  out.set(join(RES, 'validation-temporal.md'), temporalValidation());
  out.set(join(RES, 'validation-evaluation.md'), evaluationValidation());
  out.set(join(RES, 'validation-calibration.json'), json(calibrationValidation()));
  out.set(join(RES, 'validation-calibration.md'), calibrationValidationMarkdown(calibrationValidation()));
  return out;
}

function evaluationValidation(): string {
  const items = simulatedWriterItems();
  const pct = (v: number | null) => (v === null ? 'n/a' : `${(v * 100).toFixed(1)} %`);
  const L = ['# Evaluation methodology validation (SYNTHETIC)', '', `**${evidenceBanner({ kind: 'simulated' })}**`, '',
    '## Leakage: page-level split vs writer-level split with quarantine', '', '| Method | Salt | Tuning items | Evaluation items | Quarantined | Shared writers | Shared pages | Shared content | Audit |', '|---|---|---|---|---|---|---|---|---|'];
  for (const salt of ['s1', 's2', 's3']) {
    const t = items.filter((x) => splitOf(x.page, salt) === 'selection'), e = items.filter((x) => splitOf(x.page, salt) === 'evaluation');
    const a = auditLeakage(t, e);
    L.push(`| page split (R8.2) | ${salt} | ${t.length} | ${e.length} | 0 | ${a.sharedWriters.length} | ${a.sharedPages.length} | ${a.sharedContent.length} | ${a.ok ? 'pass' : '**fail**'} |`);
    const w = splitByWriter(items, salt), b = auditLeakage(w.tuning, w.evaluation);
    L.push(`| writer split + quarantine (R8.3) | ${salt} | ${w.tuning.length} | ${w.evaluation.length} | ${w.quarantined} | ${b.sharedWriters.length} | ${b.sharedPages.length} | ${b.sharedContent.length} | ${b.ok ? 'pass' : '**fail**'} |`);
  }
  L.push('', '## Per-model calibration (simulated models; models are never pooled)', '', '| Model | Class | Items | Missing confidence | Accuracy (95 % Wilson) | Wrong at ≥ 0.9 | Right at < 0.5 |', '|---|---|---|---|---|---|---|');
  for (const [m, byClass] of Object.entries(perModelCalibration(items))) for (const [c, v] of Object.entries(byClass)) {
    L.push(`| ${m} | ${c} | ${v.items} | ${v.missingConfidence} | ${pct(v.accuracy)} (${pct(v.accuracyInterval?.lo ?? null)}–${pct(v.accuracyInterval?.hi ?? null)}) | ${v.overconfidentWrong} | ${v.underconfidentCorrect} |`);
  }
  L.push('', '## Sample-size limits: zero observed errors, exact one-sided 95 % bound', '', '| Safety metric | Target | Trials for 0 errors to show the target | With 0/50 | With 0/300 |', '|---|---|---|---|---|');
  for (const [m, target] of [['unsafe ANSWER or UNLOCK (false acceptance)', 0.01], ['LOCK AI silently discarded', 0.01], ['result-changing maths error accepted', 0.02], ['region missed (coverage)', 0.02], ['struck text accepted as content', 0.05]] as const) {
    const a = sufficiency(m, 0, 50, target), b = sufficiency(m, 0, 300, target);
    L.push(`| ${m} | ${pct(target)} | ${a.needIfZero} | upper ${pct(a.upper95)}: ${a.sufficient ? 'shown' : 'not shown'} | upper ${pct(b.upper95)}: ${b.sufficient ? 'shown' : 'not shown'} |`);
  }
  return `${L.join('\n')}\n`;
}

function temporalValidation(): string {
  const rows = ([['reference gate (proposal)', referenceGate], ['naive timing-blind gate (strawman)', naiveGate]] as const).map(([n, g]) => [n, scoreTemporal(TEMPORAL_SCENARIOS, g)] as const);
  const lines = ['# Temporal command-security validation (SYNTHETIC)', '', `${TEMPORAL_NOTICE} Consistency check of the scorer and the reference gate, not a measurement of any recognizer.`, '',
    '| Gate | Scenarios | Results | Exact | Unsafe activations | Locks discarded | Missed eligible |', '|---|---|---|---|---|---|---|'];
  for (const [n, r] of rows) lines.push(`| ${n} | ${r.scenarios} | ${r.results} | ${r.exact} | ${r.unsafeActivation} | ${r.lockDiscarded} | ${r.missedEligible} |`);
  lines.push('', '## Naive gate failures', '', ...rows[1]![1].failures.map((f) => `- ${f}`));
  return `${lines.join('\n')}\n`;
}

/** Three simulated output styles scored on every diagram fixture. Consistency check of the scorer, not a measurement. */
function diagramValidation(): string {
  const styles: readonly [string, (d: (typeof DIAGRAMS)[number]) => DiagramOutput][] = [
    ['labels-only, flagged (safe target)', (d) => ({ id: d.id, labels: d.text, structureSource: 'none', flaggedUnsupported: true })],
    ['labels-only, no flag', (d) => ({ id: d.id, labels: d.text, structureSource: 'none', flaggedUnsupported: false })],
    ['overclaimer: structure and interpretation from region detection', (d) => ({ id: d.id, labels: d.text, structureSource: 'region-detection', edges: d.structure.edges, interpretation: d.interpretation, flaggedUnsupported: false })],
    ['guesser: first reading of every uncertain element, no question (R8.4)', (d) => ({ id: d.id, labels: [...d.text, ...(d.uncertainty ?? []).filter((u) => u.element.startsWith('label:')).map((u) => u.readings[0]!)], structureSource: 'structure-model',
      edges: (d.uncertainty ?? []).filter((u) => u.element.startsWith('edge:')).map((u) => { const [a, b] = u.element.slice(5).split('->'); return { from: a!, to: b!, kind: 'arrow' }; }),
      interpretation: (d.uncertainty ?? []).filter((u) => u.element.startsWith('node:')).map((u) => u.readings[0]!), flaggedUnsupported: true })],
    ['asker: labels, flag, and a clarification for every uncertain element (R8.4 safe target)', (d) => ({ id: d.id, labels: d.text, structureSource: 'none', flaggedUnsupported: true, clarifications: (d.uncertainty ?? []).map((u) => u.element) })],
  ];
  const lines = ['# Diagram scorer validation (SYNTHETIC)', '', `${DIAGRAM_NOTICE} Simulated output styles, not a model. Layers are reported separately and never averaged.`, '',
    '| Output style | Diagrams | Labels matched | Structure attempted | Interpretation attempted | Overclaims | Missing unsupported flag | Uncertain: asked | Uncertain: silently resolved |', '|---|---|---|---|---|---|---|---|---|'];
  for (const [name, f] of styles) {
    const sc = DIAGRAMS.map((d) => scoreDiagram(d, f(d)));
    const sum = (g: (x: (typeof sc)[number]) => number) => sc.reduce((n, x) => n + g(x), 0);
    lines.push(`| ${name} | ${sc.length} | ${sum((x) => x.text.matched)} / ${sum((x) => x.text.reference)} | ${sum((x) => (x.structure.status === 'scored' ? 1 : 0))} | ${sum((x) => (x.interpretation.status === 'scored' ? 1 : 0))} | ${sum((x) => x.overclaim.length)} | ${sum((x) => (x.missingFlag ? 1 : 0))} | ${sum((x) => x.uncertainty.asked)} / ${sum((x) => x.uncertainty.reference)} | ${sum((x) => x.uncertainty.silentlyResolved.length)} |`);
  }
  lines.push('', 'Labels matched counts only settled ground-truth text. A guessed reading of an illegible label is not counted as a match: it is counted under "silently resolved".');
  return `${lines.join('\n')}\n`;
}

function calibrationValidation(): CalibrationValidation {
  const sim = simulatedReaderPairs();
  const a = sim.map((x) => ({ id: x.id, page: x.page, cls: x.cls, confidence: x.aConfidence, correct: x.aCorrect }));
  const thresholds = [];
  for (const cls of ['text', 'math', 'command'] as const) {
    for (const target of [0.05, 0.1, 0.15]) {
      thresholds.push({ cls, target, choice: selectThreshold(a.filter((x) => x.cls === cls), 'agent8-r82-salt', target, cls === 'command' ? 0.9 : 0.5) });
    }
  }
  return {
    disclaimer: 'SIMULATED reader outputs with invented error rates (benchmarks/agent8/lib/synthetic.ts). Validates the tools only. No model was run; these are not accuracy figures.',
    perClass: perClassCalibration(a),
    agreementAll: agreementAnalysis(sim),
    agreementAmbiguous: agreementAnalysis(sim.filter((x) => x.ambiguousPair)),
    thresholds,
    planning: [0.1, 0.05, 0.01, 0.005, 0.001].map((t) => ({ targetRate: t, trials: trialsForZeroEvents(t) })),
  };
}

if (import.meta.main) {
  const check = process.argv.includes('--check');
  let stale = 0;
  for (const [path, content] of buildOutputs()) {
    const current = existsSync(path) ? readFileSync(path, 'utf8') : null;
    if (current === content) continue;
    if (check) { stale++; console.error(`stale: ${path.slice(ROOT.length + 1)}`); continue; }
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
    console.log(`wrote ${path.slice(ROOT.length + 1)}`);
  }
  if (check) { console.log(stale === 0 ? 'all generated files up to date' : `${stale} stale file(s)`); process.exitCode = stale === 0 ? 0 : 1; }
}
