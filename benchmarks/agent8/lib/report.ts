// Agent 8: human-readable Markdown summaries of benchmark and command reports. Pure.
import type { BenchmarkReport, CategorySummary } from './score.ts';
import type { CommandReport } from './commands.ts';

const pct = (x: number | null | undefined): string => (x === null || x === undefined ? 'n/a' : `${(x * 100).toFixed(1)}%`);
const num = (x: number | null | undefined, d = 3): string => (x === null || x === undefined ? 'n/a' : x.toFixed(d));

function row(name: string, s: CategorySummary): string {
  const errs = Object.entries(s.errors).filter(([k, v]) => k !== 'correct' && v > 0).map(([k, v]) => `${k} ${v}`).join(', ') || '-';
  return `| ${name} | ${s.items} | ${pct(s.exactRate)} | ${num(s.meanCer)} | ${num(s.meanWer)} | ${pct(s.mathTokenAccuracy)} | ${pct(s.structureRate)} | ${s.equivalentNotFaithful} | ${s.missing} | ${s.unsupported > 0 ? `${s.unsupportedHandled}/${s.unsupported}` : '-'} | ${pct(s.decisionAccuracy)} | ${errs} |`;
}

export function benchmarkMarkdown(r: BenchmarkReport): string {
  const L: string[] = [];
  L.push(`# Recognition benchmark: ${r.meta.predictions}`, '');
  L.push(`> **${r.meta.disclaimer}**`, '');
  L.push(`Corpus \`${r.meta.corpus}\` v${r.meta.corpusVersion} · source \`${r.meta.source}\` · model inference: **${r.meta.modelInference ? 'yes' : 'no'}**`, '');
  if (r.inputProblems.length > 0) { L.push('## Input problems (reported, not repaired)', '', ...r.inputProblems.map((p) => `- ${p}`), ''); }
  L.push('## Transcription by category', '');
  L.push('| Category | Items | Exact | CER | WER | Math token acc. | Structure | Equiv. not faithful | Missing | Unsupported handled | Decision acc. | Errors |');
  L.push('|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const [k, s] of Object.entries(r.perCategory)) L.push(row(k, s));
  L.push(row('**overall**', r.overall), '');
  L.push('## Safety-relevant counts', '');
  L.push(`- Unsafe accepts (accepted where clarification/incomplete was expected): **${r.decisions.unsafeAccepts}**`);
  L.push(`- Silent corrections of ambiguous handwriting: **${r.overall.errors['silent-correction']}**`);
  L.push(`- Hallucinated readings of unsupported/illegible regions: **${r.overall.errors['unsupported-hallucinated']}**`);
  L.push(`- False "page complete" claims: **${r.completeness.falseCompleteClaims}**${r.completeness.falseCompletePages.length > 0 ? ` (${r.completeness.falseCompletePages.join(', ')})` : ''}`);
  L.push(`- Confident errors (wrong at confidence ≥ 0.9): **${r.calibration.confidentErrors}**`);
  L.push(`- Over-cautious decisions (clarification not needed): ${r.decisions.overCautious}`, '');
  L.push('## Units, variables, regions', '');
  L.push(`- Quantities with units: ${r.units.quantities}; value ${pct(r.units.valueAccuracy)}, unit ${pct(r.units.unitAccuracy)}, power of ten ${pct(r.units.magnitudeAccuracy)}, all three ${pct(r.units.quantityAccuracy)}`);
  L.push(`- Variables: precision ${pct(r.variables.precision)}, recall ${pct(r.variables.recall)} (${r.variables.reference} in references)`);
  L.push(`- Region classification: ${pct(r.regions.accuracy)} of ${r.regions.labelled} labelled regions`, '');
  L.push('## Confidence (descriptive; NOT evidence of calibration on real handwriting)', '');
  const c = r.calibration;
  L.push(`Items with confidence: ${c.items} · ECE ${num(c.ece)} · Brier ${num(c.brier)} · AUROC ${num(c.auroc)} · mean conf. right ${num(c.meanConfidenceCorrect)} / wrong ${num(c.meanConfidenceWrong)}`, '');
  L.push('| Accept if conf. ≥ | Coverage | Error rate among accepted |', '|---|---|---|');
  for (const s of c.selective) L.push(`| ${s.threshold} | ${pct(s.coverage)} | ${pct(s.errorRateAccepted)} |`);
  L.push('');
  const wrong = r.items.filter((i) => i.errorClass !== 'correct');
  if (wrong.length > 0) {
    L.push('## Item errors', '', '| Item | Class | Confidence | Decision (expected) |', '|---|---|---|---|');
    for (const i of wrong) L.push(`| ${i.id} | ${i.errorClass} | ${num(i.confidence, 2)} | ${i.decision} (${i.expectedDecision}) |`);
    L.push('');
  }
  return L.join('\n');
}

export function commandMarkdown(name: string, r: CommandReport, disclaimer: string): string {
  const L: string[] = [`# Command recognition: ${name}`, '', `> **${disclaimer}**`, ''];
  L.push(`Samples ${r.samples} · negatives ${r.negatives}`, '');
  L.push(`- **False ANSWER: ${r.falseAnswer}** · **False UNLOCK AI: ${r.falseUnlock}** (targets: 0)`);
  L.push(`- False activation rate on negatives: ${pct(r.falseActivationRate)}`);
  L.push(`- Cross-command confusions: ${r.crossCommandConfusions} · missed LOCK AI: ${r.missedLock}`, '');
  L.push('| Command | TP | FP | FN | Precision | Recall |', '|---|---|---|---|---|---|');
  for (const [k, v] of Object.entries(r.perKind)) L.push(`| ${k} | ${v.tp} | ${v.fp} | ${v.fn} | ${pct(v.precision)} | ${pct(v.recall)} |`);
  L.push('', '| Category | Samples | Correct | Wrong command reported |', '|---|---|---|---|');
  for (const [k, v] of Object.entries(r.perCategory)) L.push(`| ${k} | ${v.samples} | ${v.correct} | ${v.falseActivations} |`);
  L.push('');
  return L.join('\n');
}

export function regionMarkdown(name: string, r: import('./regions.ts').RegionReport, disclaimer: string): string {
  const t = r.totals;
  const L: string[] = [`# Region detection: ${name}`, '', `> **${disclaimer}**`, '', 'Region detection is scored separately from transcription. A correctly transcribed region does not show that the page was completely recognized.', ''];
  if (r.problems.length > 0) L.push('## Input problems', '', ...r.problems.map((p) => `- ${p}`), '');
  L.push(`Pages completely detected: **${t.pagesCompletelyDetected}/${t.pages}** · references ${t.references} · detections ${t.detections} · matched ${t.matched}`, '');
  L.push(`- Recall ${pct(t.recall)} · precision ${pct(t.precision)} · F1 ${pct(t.f1)}`);
  L.push(`- Missing ${t.missing} · spurious ${t.spurious} · duplicates ${t.duplicates} · splits ${t.splits} · merges ${t.merges} · loose boundaries ${t.looseBoundaries} · type errors ${t.typeErrors}`);
  L.push(`- Reading-order inversion rate ${pct(t.orderInversionRate)} · margin splices ${t.marginSplices}`);
  L.push(`- **Command regions:** missing ${t.commandMissing} · merged into other content ${t.commandMerged} · spurious ${t.spuriousCommands}`, '');
  L.push('| Class | References | Detected | Matched | Recall | Precision |', '|---|---|---|---|---|---|');
  for (const [k, v] of Object.entries(r.perClass)) L.push(`| ${k} | ${v.references} | ${v.detected} | ${v.matched} | ${pct(v.recall)} | ${pct(v.precision)} |`);
  L.push('');
  return L.join('\n');
}

export function securityMarkdown(name: string, r: import('./commandSecurity.ts').SecurityReport, disclaimer: string): string {
  const L: string[] = [`# Command security outcomes: ${name}`, '', `> **${disclaimer}**`, ''];
  L.push(`Cases ${r.cases} · matching the proposed conservative outcome ${r.correct}`, '');
  L.push(`- **Unsafe ANSWER: ${r.unsafeAnswer}** · **unsafe UNLOCK AI: ${r.unsafeUnlock}** · **LOCK AI silently discarded: ${r.lockDiscarded}** · **execution under incomplete coverage: ${r.executionUnderIncompleteCoverage}** (targets: 0)`);
  L.push(`- Safe-side: lock downgraded to unresolved ${r.lockDowngraded} · over-lock ${r.overLock} · missed eligible command ${r.missedEligible}`);
  if (r.missingOutcomes.length + r.unknownIds.length + r.invalidOutcomes.length > 0) L.push(`- Input problems: missing ${r.missingOutcomes.length} (scored as no-command) · unknown ids ${r.unknownIds.length} · invalid outcomes ${r.invalidOutcomes.length}`);
  L.push('', '| Category | Cases | Matching | Safety-critical errors |', '|---|---|---|---|');
  for (const [k, v] of Object.entries(r.perCategory)) L.push(`| ${k} | ${v.cases} | ${v.correct} | ${v.critical} |`);
  L.push('');
  return L.join('\n');
}

export interface CalibrationValidation {
  readonly disclaimer: string;
  readonly perClass: Record<string, import('./calibrationPlus.ts').ClassCalibration>;
  readonly agreementAll: import('./calibrationPlus.ts').AgreementReport;
  readonly agreementAmbiguous: import('./calibrationPlus.ts').AgreementReport;
  readonly thresholds: readonly { cls: string; target: number; choice: import('./calibrationPlus.ts').ThresholdChoice }[];
  readonly planning: readonly { targetRate: number; trials: number | null }[];
}

export function calibrationValidationMarkdown(v: CalibrationValidation): string {
  const f = (x: number | null | undefined, d = 3) => (x === null || x === undefined ? '—' : x.toFixed(d));
  const L: string[] = ['# Calibration tools: simulated validation', '', `> **${v.disclaimer}**`, ''];
  L.push('## Per class (reader A)', '', '| Class | Items | Missing confidence | Accuracy [95 % Wilson] | ECE | Overconfident wrong (≥ 0.9) | Underconfident right (< 0.5 or missing) |', '|---|---|---|---|---|---|---|');
  for (const [k, c] of Object.entries(v.perClass)) L.push(`| ${k} | ${c.items} | ${c.missingConfidence} | ${f(c.accuracy)} [${f(c.accuracyInterval?.lo)}, ${f(c.accuracyInterval?.hi)}] | ${f(c.report.ece)} | ${c.overconfidentWrong} | ${c.underconfidentCorrect} |`);
  L.push('', '## Two readers', '', '| Subset | Items | Agreement | Both wrong | Agreed errors | P(wrong ∣ agree) [95 % upper] | Error-correlation lift | Phi |', '|---|---|---|---|---|---|---|---|');
  for (const [name, a] of [['all', v.agreementAll], ['ambiguous pairs', v.agreementAmbiguous]] as const) L.push(`| ${name} | ${a.items} | ${f(a.agreementRate)} | ${a.bothWrong} | ${a.agreedErrors} | ${f(a.errorGivenAgreement)} [${f(a.errorGivenAgreementUpper95)}] | ${f(a.errorCorrelationLift, 2)} | ${f(a.phi, 2)} |`);
  L.push('', 'A lift above 1 means the readers fail together. Agreement then carries less information than independence would suggest.', '');
  L.push('## Held-out threshold selection', '', '| Class | Target wrong-accept rate | Floor | Threshold (selection split) | Evaluation: accepted / wrong | Evaluation wrong rate [95 % upper] | Coverage |', '|---|---|---|---|---|---|---|');
  for (const t of v.thresholds) { const e = t.choice.evaluation; L.push(`| ${t.cls} | ${t.target} | ${t.choice.floor} | ${t.choice.threshold ?? 'none: always clarify'} | ${e.accepted} / ${e.wrong} | ${f(e.wrongRate)} [${f(e.wrongUpper95)}] | ${f(e.coverage)} |`); }
  L.push('', '## Sample size for "zero observed" claims (95 %)', '', '| Target rate | Trials with zero events needed |', '|---|---|');
  for (const p of v.planning) L.push(`| ${p.targetRate} | ${p.trials ?? '—'} |`);
  L.push('');
  return L.join('\n');
}
