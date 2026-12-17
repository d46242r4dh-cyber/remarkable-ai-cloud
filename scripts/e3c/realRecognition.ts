// E3c: the existing recognition pipeline on the ONE authorized E2 PDF (owner authorization,
// 2026-12-15), or a dry run on synthetic handwriting.
//
//   node scripts/e3c/realRecognition.ts                   the single snapshot in the private data folder
//   node scripts/e3c/realRecognition.ts --synthetic <dir> dry run: synthetic corpus, outputs in <dir>
//
// Pipeline: PDF -> vector extraction -> stroke reconstruction -> segmentation -> Windows ink
// recognition. Recognition runs twice, strict and then recommended, each in its own
// PowerShell process after a 30 s stability check. No retries; the run stops below 300 MB
// of available memory. The tablet gate must be closed; nothing contacts the tablet.
//
// Privacy:
// - The snapshot is only read, and must match its manifest (size and SHA-256). The data
//   folder's listing is compared before and after the run.
// - Results go ONLY to the private recognition folder
//   <LocalAppData>\reMarkableAIBridge\recognition\<run>\. That folder is beside the data
//   folder, not inside it, because the snapshot store treats unknown entries in the data
//   folder as anomalies.
// - The terminal shows counts, timings and memory only: no recognized text, coordinates or
//   identifiers. Error details are written to the private run folder, never printed.
// - Nothing is sent anywhere. ANSWER commands are listed, never activated.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { BridgeError } from '../../src/errors.ts';
import { PHYSICAL_EXPERIMENTS_ENABLED } from '../../src/safety/networkGuard.ts';
import { productionDataRoot, productionProjectRoot } from '../../src/storage/snapshotStore.ts';
import { isStrictlyInside } from '../../src/storage/storagePaths.ts';
import { extractNotebook, type ExtractionStage, type PageExtraction } from '../../src/extraction/pageExtraction.ts';
import { openPdf } from '../../src/extraction/pdfDocument.ts';
import { extractPageVectors } from '../../src/extraction/vectorContent.ts';
import { composeRecognition, jobStrokes, planRecognition, type ComposedPage, type EngineOutput, type RecognitionPlan } from '../../src/recognition/inkRecognition.ts';
import { windowsInkEngine, type EngineRunStats } from '../e3b/windowsInkEngine.ts';
import { MEMORY_FLOOR_MB, nodePeakMb, observeStability } from '../e3b/winrtBridge.ts';
import { Stop, folderState, sha256, snapshotInput, type SnapshotInput } from './privateInput.ts';
import { buildComparisonPage, reviewData, reviewLines, reviewPageView, type CategoryKey, type KnownTruth, type ReviewInput } from './reviewPage.ts';
import { WRITERS, corpusPdf, type Category } from '../../tests/fixtures/syntheticCorpus.ts';
import { E3B_REVISED_GLYPHS, PageBuilder, buildHandwritingPdf, type PageTruth } from '../../tests/fixtures/syntheticHandwriting.ts';

const RECOGNIZER = 'English (US)';
type Mode = 'strict' | 'recommended';
const MODES: readonly Mode[] = ['strict', 'recommended'];

const say = (s: string) => console.log(s);
const availableMb = () => os.freemem() / 1048576;
const ms = (v: number) => `${v.toFixed(v < 10 ? 1 : 0)} ms`;

interface Input extends SnapshotInput {
  /** Synthetic only: the generator truth per page. */
  readonly truth: ReadonlyArray<{ readonly truth: PageTruth; readonly lines: ReadonlyArray<{ readonly truthLine: number; readonly truth: string; readonly category: CategoryKey }> }> | null;
}

const CORPUS_CATEGORY: Readonly<Record<Category, CategoryKey>> = {
  'letters-words': 'words', numbers: 'numbers', questions: 'words', equations: 'equation',
  fractions: 'fraction', exponents: 'script', symbols: 'symbols', 'answer-command': 'answer',
};

/** Dry run: the neat synthetic writer's eight category pages plus a page with a crossed-out word. */
function syntheticInput(dir: string): Input {
  const outRoot = path.resolve(dir);
  const appDir = path.win32.dirname(productionDataRoot());
  for (const forbidden of [productionProjectRoot(), appDir]) {
    if (outRoot.toLowerCase() === forbidden.toLowerCase() || isStrictlyInside(forbidden, outRoot)) throw new Stop('input: the dry-run folder must be outside the repository and the private app folder');
  }
  fs.mkdirSync(outRoot, { recursive: true });
  const { pages } = corpusPdf(WRITERS[0]!, 0);
  const extra = new PageBuilder(445, 594, E3B_REVISED_GLYPHS);
  const region = extra.region('text');
  const line = extra.newLine();
  const size = 22;
  const base = 60;
  let x = extra.text('my', 30, base, size, region, { line, seed: 1 }) + size * 0.45;
  const x0 = x;
  x = extra.text('old', x, base, size, region, { line, seed: 2 });
  extra.free([[x0 - 3, base - size * 0.3], [x + 2, base - size * 0.33]], size * 0.07, 'strike', region, line);
  extra.text('homework', x + size * 0.45, base, size, region, { line, seed: 3 });
  const bytes = buildHandwritingPdf([...pages.map((p) => ({ builder: p.builder })), { builder: extra }]).pdf;
  const pdfPath = path.join(outRoot, 'synthetic-input.pdf');
  fs.writeFileSync(pdfPath, bytes);
  const truth = [
    ...pages.map((p) => ({ truth: p.builder.truth, lines: p.lines.map((l) => ({ truthLine: l.truthLine, truth: l.truth, category: l.line.command === true ? 'answer' as const : CORPUS_CATEGORY[p.category] === 'answer' ? 'words' as const : CORPUS_CATEGORY[p.category] })) })),
    { truth: extra.truth, lines: [{ truthLine: line, truth: 'my ~~old~~ homework', category: 'words' as const }] },
  ];
  return { bytes, sha256: sha256(bytes), snapshot: 'synthetic', pdfHref: pathToFileURL(pdfPath).href, outRoot, truth };
}

/** Synthetic only: each plan line gets the generator truth of the line most of its ink belongs to. */
function knownTruth(input: Input, extracted: readonly PageExtraction[], plans: readonly RecognitionPlan[]): Record<string, KnownTruth> {
  const out: Record<string, KnownTruth> = {};
  extracted.forEach((page, pi) => {
    const t = input.truth![pi]!;
    const unitById = new Map(page.units.map((u) => [u.id, u]));
    const used = new Set<number>();
    const lineWords = new Map(page.regions.flatMap((r) => r.lines.map((l) => [l.id, l.words] as const)));
    for (const lp of plans[pi]!.lines) {
      const units = (lineWords.get(lp.line) ?? []).flatMap((w) => page.words[w]!.groups.flatMap((g) => page.groups[g]!.units));
      const votes = new Map<number, number>();
      for (const u of units) { const tl = t.truth.strokes[unitById.get(u)!.source.shape]!.line; votes.set(tl, (votes.get(tl) ?? 0) + 1); }
      const [best, n] = [...votes].sort((a, b) => b[1] - a[1])[0] ?? [-1, 0];
      const tl = t.lines.find((l) => l.truthLine === best);
      const key = `p${page.pageIndex}-l${lp.line}`;
      if (tl === undefined || n * 2 <= units.length || used.has(best)) out[key] = { truth: '', category: 'other', box: 'cuts-or-merges' };
      else { used.add(best); out[key] = { truth: tl.truth, category: tl.category, box: 'ok' }; }
    }
  });
  return out;
}

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { synthetic: { type: 'string' } } });
  const synthetic = values.synthetic !== undefined;
  const tStart = performance.now();
  let stage = 'start';
  let partial: string | null = null;
  try {
    say(`E3c recognition run: ${synthetic ? 'SYNTHETIC dry run' : 'the single authorized E2 PDF, on this PC only'}`);
    if (PHYSICAL_EXPERIMENTS_ENABLED) throw new Stop('the tablet gate is open; E3c needs it closed');
    say('tablet gate: closed (no tablet contact in this run)');
    if (availableMb() < MEMORY_FLOOR_MB) throw new Stop(`available memory ${availableMb().toFixed(0)} MB is below ${MEMORY_FLOOR_MB} MB`);
    say(`available memory: ${availableMb().toFixed(0)} MB (floor ${MEMORY_FLOOR_MB} MB)`);

    stage = 'input';
    const dataRoot = productionDataRoot();
    const dataBefore = !synthetic && fs.existsSync(dataRoot) ? folderState(dataRoot) : null;
    const input: Input = synthetic ? syntheticInput(values.synthetic!) : { ...snapshotInput(), truth: null };
    say(synthetic ? `input: synthetic PDF, ${input.bytes.length} bytes` : 'input: 1 snapshot; manifest valid; size and SHA-256 match (identifiers not shown)');
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
    const run = `e3c-${synthetic ? 'synthetic-' : ''}${stamp}`;
    partial = path.join(input.outRoot, `${run}.partial`);
    fs.mkdirSync(partial);

    // 1. extraction, reconstruction, segmentation (timed separately)
    stage = 'extraction';
    const stageMs: Record<ExtractionStage, number> = { pdf: 0, vectors: 0, reconstruction: 0, segmentation: 0, output: 0 };
    const extracted: PageExtraction[] = [];
    const tx = performance.now();
    const notebook = extractNotebook(input.bytes, (p) => extracted.push(p), { onStage: (s, _p, t) => { stageMs[s] += t; } });
    const extractionWallMs = performance.now() - tx;

    // 2. plans and engine input
    stage = 'planning';
    const tp = performance.now();
    const plans: Record<Mode, RecognitionPlan[]> = {
      strict: extracted.map((p) => planRecognition(p, { wordFallback: false })),
      recommended: extracted.map((p) => planRecognition(p, { wordFallback: true })),
    };
    const jobs = Object.fromEntries(MODES.map((m) => [m, extracted.flatMap((page, i) => plans[m][i]!.jobs.filter((j) => j.units.length > 0).map((j) => ({ id: j.id, strokes: jobStrokes(page, j) })))])) as Record<Mode, Array<{ id: string; strokes: number[][] }>>;
    const planMs = performance.now() - tp;

    // 3. recognition: one PowerShell process per mode, each after a 30 s stability check
    const engine = windowsInkEngine({ prefer: RECOGNIZER, timeoutMs: 120_000 });
    const outputs = {} as Record<Mode, EngineOutput>;
    const runs = {} as Record<Mode, EngineRunStats | null>;
    let minAvailable = availableMb();
    for (const m of MODES) {
      stage = `stability check before ${m} recognition`;
      const s = await observeStability(30);
      minAvailable = Math.min(minAvailable, s.minMb);
      say(`stability 30 s before ${m}: ${s.minMb.toFixed(0)}-${s.maxMb.toFixed(0)} MB available, timer lag ${s.maxLagMs.toFixed(0)} ms`);
      stage = `${m} recognition`;
      const before = engine.runs.length;
      outputs[m] = await engine.recognize(jobs[m]);
      runs[m] = engine.runs.length > before ? engine.runs[engine.runs.length - 1]! : null;
      if (runs[m] !== null) minAvailable = Math.min(minAvailable, runs[m]!.minAvailableMb);
    }

    // 4. composition: strict = top-1, no splitting; recommended = merged words split + math-context
    stage = 'composition';
    const composeMs = {} as Record<Mode, number>;
    const composed = {} as Record<Mode, ComposedPage[]>;
    for (const m of MODES) {
      const t = performance.now();
      composed[m] = extracted.map((p, i) => composeRecognition(p, plans[m][i]!, outputs[m], m === 'strict'
        ? { snapshot: input.snapshot, selection: 'top1', splitMerged: false }
        : { snapshot: input.snapshot, selection: 'math-context', splitMerged: true }));
      composeMs[m] = performance.now() - t;
    }

    // 5. repeatability: whole-line / script / fraction jobs exist in both plans
    let compared = 0;
    let identical = 0;
    extracted.forEach((_, pi) => {
      plans.strict[pi]!.lines.forEach((la, li) => {
        const lb = plans.recommended[pi]!.lines[li]!;
        la.parts.forEach((pa, k) => {
          const pb = lb.parts[k]!;
          const pairs = pa.kind === 'fraction' && pb.kind === 'fraction' ? [[pa.numerator, pb.numerator], [pa.denominator, pb.denominator]]
            : pa.kind !== 'fraction' && pb.kind !== 'fraction' ? [[pa.job, pb.job]] : [];
          for (const [a, b] of pairs) {
            compared++;
            if (JSON.stringify(outputs.strict.get(a!) ?? []) === JSON.stringify(outputs.recommended.get(b!) ?? [])) identical++;
          }
        });
      });
    });

    // 6. review page (display only; the PDF is parsed again for the original outlines)
    stage = 'review page';
    const tr = performance.now();
    const doc = openPdf(input.bytes);
    const views = extracted.map((p, i) => reviewPageView(p, extractPageVectors(doc, doc.pages[i]!), plans.recommended[i]!));
    const lines = reviewLines(extracted, plans.recommended, composed.strict, composed.recommended);
    const review: ReviewInput = {
      run, inputSha256: input.sha256, synthetic, pdfHref: input.pdfHref, recognizer: `Windows ink (${runs.recommended?.recognizer ?? runs.strict?.recognizer ?? RECOGNIZER})`,
      pages: views, lines, ...(input.truth !== null ? { knownTruth: knownTruth(input, extracted, plans.recommended) } : {}),
    };
    const html = buildComparisonPage(review);
    const reviewMs = performance.now() - tr;

    // 7. counts (no text)
    const all = <T,>(f: (p: PageExtraction) => readonly T[]) => extracted.flatMap(f);
    const units = all((p) => p.units);
    const groups = all((p) => p.groups);
    const planLines = plans.recommended.flatMap((p) => p.lines);
    const noteTokens = new Map<string, number>();
    for (const n of all((p) => p.notes)) { const k = /^[a-z0-9-]+$/.test(n) ? n : 'other'; noteTokens.set(k, (noteTokens.get(k) ?? 0) + 1); }
    const regionKinds = new Map<string, number>();
    for (const r of all((p) => p.regions)) regionKinds.set(r.kind, (regionKinds.get(r.kind) ?? 0) + 1);
    const counts = {
      pages: extracted.length,
      pageStatus: { ok: extracted.filter((p) => p.status === 'ok').length, partial: extracted.filter((p) => p.status === 'partial').length, unsupported: extracted.filter((p) => p.status === 'unsupported').length },
      unsupportedFeatures: [...new Set(all((p) => p.unsupported))].sort(),
      documentWarnings: notebook.warnings.length,
      orphanPageObjects: notebook.orphanPageObjects,
      inkUnits: units.length,
      unitsWithStrokes: units.filter((u) => u.centreline !== null).length,
      unitsUncertain: units.filter((u) => u.reconstruction === 'uncertain').length,
      dots: units.filter((u) => u.kind === 'dot').length,
      regions: Object.fromEntries(regionKinds),
      lines: { total: planLines.length, textLayout: planLines.filter((l) => l.mode === 'text').length, mathLayout: planLines.filter((l) => l.mode === 'math').length },
      words: all((p) => p.words).length,
      fractions: groups.filter((g) => g.structure === 'fraction').length,
      raisedOrLowered: groups.filter((g) => g.role === 'superscript' || g.role === 'subscript').length,
      crossedOutWords: all((p) => p.words).filter((w) => w.crossedOut).length,
      strikes: all((p) => p.strikes).length,
      writtenOverCorrections: all((p) => p.corrections).length,
      segmentationNotes: Object.fromEntries(noteTokens),
      drawings: plans.recommended.reduce((n, p) => n + p.diagrams.length, 0),
      jobs: { strict: jobs.strict.length, recommended: jobs.recommended.length },
    };
    const resultCounts = (m: Mode) => {
      const ls = composed[m].flatMap((c) => c.lines);
      const notes = ls.flatMap((l) => l.notes);
      return {
        lines: ls.length,
        linesWithText: ls.filter((l) => l.content !== '').length,
        linesWithNotes: ls.filter((l) => l.notes.length > 0).length,
        emptyEngineParts: notes.filter((n) => n.startsWith('engine returned nothing')).length,
        answerDetected: composed[m].reduce((n, c) => n + c.commands.length, 0),
        answerOnlyAmongAlternatives: ls.filter((l) => l.possibleCommand).length,
        selectionsR1: notes.filter((n) => n.startsWith('math-context R1')).length,
        selectionsR2: notes.filter((n) => n.startsWith('math-context R2')).length,
        mergedWordSplits: notes.filter((n) => n.startsWith('engine read')).length,
        splitsRecoveringSymbols: notes.filter((n) => n.startsWith('engine read') && n.includes('dropped symbol')).length,
        blocks: composed[m].reduce((n, c) => n + c.result.blocks.length, 0),
      };
    };
    const results = { strict: resultCounts('strict'), recommended: resultCounts('recommended') };
    const differing = composed.strict.reduce((n, c, pi) => n + c.lines.filter((l, li) => { const r = composed.recommended[pi]!.lines[li]!; return l.content !== r.content || l.command !== r.command; }).length, 0);

    // 8. outputs: private folder only, published by renaming the finished folder
    stage = 'writing outputs';
    const selections = composed.recommended.flatMap((c, pi) => c.lines.flatMap((l) => l.notes
      .filter((n) => n.startsWith('math-context') || n.startsWith('engine read'))
      .map((note) => ({ line: `p${extracted[pi]!.pageIndex}-l${l.line}`, rule: note.startsWith('math-context R1') ? 'R1' : note.startsWith('math-context R2') ? 'R2' : 'split-merged-words', note }))));
    const pipelineMs = stageMs.pdf + stageMs.vectors + stageMs.reconstruction + stageMs.segmentation + stageMs.output + planMs
      + (runs.strict?.wallMs ?? 0) + (runs.recommended?.wallMs ?? 0) + composeMs.strict + composeMs.recommended;
    const metrics = {
      schema: 'e3c-metrics-1', run, synthetic, recognizer: runs.recommended?.recognizer ?? null,
      timingsMs: {
        extraction: { parse: stageMs.pdf, vectors: stageMs.vectors }, reconstruction: stageMs.reconstruction, segmentation: stageMs.segmentation,
        extractionOutput: stageMs.output, extractionWall: extractionWallMs, planning: planMs,
        recognition: { strict: runs.strict, recommended: runs.recommended }, composition: composeMs, reviewPage: reviewMs,
        pipelineTotalExcludingStabilityChecks: pipelineMs,
      },
      memory: { nodePeakRssMb: nodePeakMb(), recognizerPeakWorkingSetMb: { strict: runs.strict?.peakWorkingSetMb ?? null, recommended: runs.recommended?.peakWorkingSetMb ?? null }, minAvailableMb: minAvailable },
      counts, results, linesWhereRecommendedDiffers: differing, repeatability: { compared, identical },
    };
    const files: Array<[string, unknown]> = [
      ['extraction.json', { schema: 'e3c-extraction-1', run, notebook, pages: extracted }],
      ...MODES.map((m): [string, unknown] => [`${m}.json`, {
        schema: 'e3c-recognition-1', run, mode: m,
        options: m === 'strict' ? { wordFallback: false, selection: 'top1', splitMerged: false } : { wordFallback: true, selection: 'math-context', splitMerged: true },
        engine: runs[m], plans: plans[m], engineOutput: Object.fromEntries(outputs[m]), composed: composed[m],
      }]),
      ['selections.json', { schema: 'e3c-selections-1', run, about: 'Every place where the recommended result differs from the engine\'s first candidate, as noted by composeRecognition. Strict changes nothing.', selections }],
      ['metrics.json', metrics],
      ['review-data.json', reviewData(review)],
      ['comparison.html', html],
    ];
    let written = 0;
    for (const [name, value] of files) {
      const text = typeof value === 'string' ? value : JSON.stringify(value, null, 1);
      fs.writeFileSync(path.join(partial, name), text, { encoding: 'utf8', flag: 'wx' });
      written += Buffer.byteLength(text);
    }
    const finalDir = path.join(input.outRoot, run);
    fs.renameSync(partial, finalDir);
    partial = null;
    const dataAfter = dataBefore === null ? null : folderState(dataRoot);

    // 9. terminal summary: counts, timings, memory only
    stage = 'summary';
    const n = (o: Record<string, number>) => Object.entries(o).map(([k, v]) => `${k} ${v}`).join(', ') || 'none';
    say(`extraction: parse ${ms(stageMs.pdf)}, vectors ${ms(stageMs.vectors)}; reconstruction ${ms(stageMs.reconstruction)}; segmentation ${ms(stageMs.segmentation)}; result objects ${ms(stageMs.output)} (wall ${ms(extractionWallMs)})`);
    say(`planning and engine input: ${ms(planMs)}; jobs strict ${counts.jobs.strict}, recommended ${counts.jobs.recommended} (word fallback adds ${counts.jobs.recommended - counts.jobs.strict})`);
    const orders: Record<string, number> = {};
    for (const p of plans.strict) { const k = `${p.strokeOrder.used}${p.strokeOrder.tau === null ? '' : ` (tau ${p.strokeOrder.tau.toFixed(2)})`}`; orders[k] = (orders[k] ?? 0) + 1; }
    say(`stroke order given to the recognizer (estimated from geometry): ${Object.entries(orders).map(([k, v]) => `${v} page${v === 1 ? '' : 's'} ${k}`).join('; ')}`);
    for (const m of MODES) {
      const r = runs[m];
      say(r === null ? `${m} recognition: no jobs (no ink with strokes)` : `${m} recognition: ${r.jobs} jobs in one process; wall ${ms(r.wallMs)}, recognizer ${ms(r.inkMs)} (${(r.inkMs / r.jobs).toFixed(1)} ms/job), process start-up and transfer ${ms(r.wallMs - r.inkMs)}; peak working set ${r.peakWorkingSetMb} MB; min available ${r.minAvailableMb.toFixed(0)} MB; exit ${r.exit}; recognizer ${r.recognizer}`);
    }
    say(`composition: strict ${ms(composeMs.strict)}, recommended ${ms(composeMs.recommended)}; review page ${ms(reviewMs)}`);
    say(`pipeline total (excluding the two 30 s stability checks): ${ms(pipelineMs)}; node peak RSS ${nodePeakMb().toFixed(0)} MB; lowest available memory ${minAvailable.toFixed(0)} MB`);
    say(`document: pages ${counts.pages} (ok ${counts.pageStatus.ok}, partial ${counts.pageStatus.partial}, unsupported ${counts.pageStatus.unsupported}); unsupported features: ${counts.unsupportedFeatures.join(', ') || 'none'}; warnings ${counts.documentWarnings}; orphan page objects ${counts.orphanPageObjects}`);
    say(`ink: units ${counts.inkUnits} (with strokes ${counts.unitsWithStrokes}, uncertain ${counts.unitsUncertain}, dots ${counts.dots}; without a centre-line, so not sent to the recognizer: ${counts.inkUnits - counts.unitsWithStrokes})`);
    say(`layout: regions (${n(counts.regions)}); lines ${counts.lines.total} (text layout ${counts.lines.textLayout}, math layout ${counts.lines.mathLayout}); words ${counts.words}; drawings ${counts.drawings}`);
    say(`structure: fractions ${counts.fractions}, raised or lowered parts ${counts.raisedOrLowered}, crossed-out words ${counts.crossedOutWords} (strikes ${counts.strikes}), written-over corrections ${counts.writtenOverCorrections}; segmentation notes (${n(counts.segmentationNotes)})`);
    for (const m of MODES) {
      const r = results[m];
      say(`${m} results (counts only): lines with text ${r.linesWithText}/${r.lines}; lines with notes ${r.linesWithNotes}; parts with no engine answer ${r.emptyEngineParts}; ANSWER detected ${r.answerDetected} (only among alternatives ${r.answerOnlyAmongAlternatives}); blocks ${r.blocks}` +
        (m === 'recommended' ? `; alternative selections R1 ${r.selectionsR1}, R2 ${r.selectionsR2}; merged-word splits ${r.mergedWordSplits} (recovering symbols ${r.splitsRecoveringSymbols})` : ''));
    }
    say(`recommended differs from strict on ${differing} line(s); repeatability: ${identical}/${compared} shared jobs gave identical engine answers in both processes`);
    say(`outputs: ${files.length} files, ${(written / 1024).toFixed(0)} KB, in ${synthetic ? 'the dry-run folder' : '%LOCALAPPDATA%\\reMarkableAIBridge\\recognition'}\\${run}`);
    if (dataBefore !== null) say(`private data folder unchanged: ${dataBefore === dataAfter ? 'yes' : 'NO'} (${dataBefore.split(':')[0]} entries)`);
    say(`total wall time ${((performance.now() - tStart) / 1000).toFixed(1)} s`);
  } catch (e) {
    const planned = e instanceof Stop || (e instanceof Error && e.message.startsWith('stop:'));
    // BridgeError messages and details are fixed templates and tokens by rule (src/errors.ts): safe to print.
    const detail = e instanceof BridgeError ? `${e.code}: ${e.message} ${JSON.stringify(e.details)}`
      : planned ? (e as Error).message.split(';')[0] : `${(e as Error)?.name ?? 'error'} (details in the private run folder)`;
    say(`STOPPED at ${stage}: ${detail}`);
    if (partial !== null) {
      try { fs.writeFileSync(path.join(partial, 'error.txt'), `${stage}\n${(e as Error)?.stack ?? String(e)}\n`, { flag: 'wx' }); } catch { /* nothing more to do */ }
    }
    process.exitCode = 1;
  }
}

await main();
