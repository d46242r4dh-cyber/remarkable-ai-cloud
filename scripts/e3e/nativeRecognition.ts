// E3e: native stroke recognition of the E2 test notebook, run once after an approved capture
// (`bridge experiment rmdoc-download`, owner-run). Everything stays on this PC.
//
//   node scripts/e3e/nativeRecognition.ts <E3c reference run folder> <transcription.json>
//
// Inputs, all read-only: the single E2 PDF snapshot, the single native capture (checked
// against its manifest and matched to the same document), the E3c reference run (the
// transcribed line keys) and the owner's unchanged transcription.
// One Windows ink recognizer process, after a 30 s stability check. No tablet contact.
// Terminal: numbers, method names and yes/no only. Recognized text goes only to a private
// folder (%LOCALAPPDATA%\reMarkableAIBridge\recognition\e3e-<stamp>).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BridgeError } from '../../src/errors.ts';
import { PHYSICAL_EXPERIMENTS_ENABLED } from '../../src/safety/networkGuard.ts';
import { assertProductionPrivateFolder, productionDataRoot, productionNativeRoot } from '../../src/storage/snapshotStore.ts';
import { assertProductionDataAccess } from '../../src/safety/productionGate.ts';
import { isStrictlyInside, samePath } from '../../src/storage/storagePaths.ts';
import { readNativeNotebook } from '../../src/extraction/nativeNotebook.ts';
import { windowsInkEngine } from '../e3b/windowsInkEngine.ts';
import { MEMORY_FLOOR_MB, nodePeakMb, observeStability } from '../e3b/winrtBridge.ts';
import { Stop, folderState, readTranscription, snapshotInput } from '../e3c/privateInput.ts';
import { REVIEW_DATA_MAX_BYTES, readPlainJsonIn, selectNativeCapture } from './captureInput.ts';
import { MIN_HIT_RATE, ValidationStop, validateNative, type RefLine } from './nativeValidation.ts';

const say = (s: string) => console.log(s);
const availableMb = () => os.freemem() / 1048576;
const pct = (x: number) => (Number.isNaN(x) ? '   n/a' : `${(100 * x).toFixed(1).padStart(5)}%`);
const tau = (x: number | null) => (x === null ? 'n/a' : `${x >= 0 ? '+' : ''}${x.toFixed(2)}`);
const TARGET = 0.9;

/**
 * The single valid native capture (scripts/e3e/captureInput.ts: both files plain and read-only,
 * matching each other, refused-run remnants excluded), matched to the snapshot's document.
 */
function captureInput(docId: string): { bytes: Uint8Array; captureId: string; excluded: number } {
  const c = selectNativeCapture(productionNativeRoot(), docId);
  // C6: the archive's own document identifier, bound again here (not only the manifest's).
  if (readNativeNotebook(c.bytes).documentId !== docId) throw new Stop('input: the native archive is not the E2 notebook (document identifiers differ; not shown)');
  return { bytes: c.bytes, captureId: c.captureId, excluded: c.excluded };
}

async function main(): Promise<void> {
  const tStart = performance.now();
  let stage = 'checks';
  let partial: string | null = null;
  try {
    const [refDir, trFile] = process.argv.slice(2);
    if (refDir === undefined || trFile === undefined) throw new Stop('usage: node scripts/e3e/nativeRecognition.ts <E3c reference run folder> <transcription.json>');
    say('E3e native stroke recognition: the E2 notebook\'s original pen strokes, on this PC only; numbers only');
    if (PHYSICAL_EXPERIMENTS_ENABLED) throw new Stop('the tablet gate is open; close it before processing');
    if (availableMb() < MEMORY_FLOOR_MB) throw new Stop(`available memory ${availableMb().toFixed(0)} MB is below the ${MEMORY_FLOOR_MB} MB floor; nothing processed`);
    const dataRoot = productionDataRoot();
    const nativeRoot = productionNativeRoot();
    // S9-ST2 / C6: before anything is listed or read, the gate (code location, verified data
    // root) and the Windows location query on every other folder read here: the native folder
    // and the recognition folder. The reference run must be a run folder directly inside the
    // recognition folder and the transcription a file inside that run folder.
    await assertProductionDataAccess();
    const recognitionRoot = path.win32.join(path.win32.dirname(dataRoot), 'recognition');
    await assertProductionPrivateFolder(nativeRoot);
    await assertProductionPrivateFolder(recognitionRoot);
    const runDir = path.win32.resolve(refDir), trPath = path.win32.resolve(trFile);
    if (!isStrictlyInside(recognitionRoot, runDir) || !samePath(path.win32.dirname(runDir), recognitionRoot)) throw new Stop('reference run: must be a run folder directly inside the private recognition folder');
    if (!isStrictlyInside(runDir, trPath) || !samePath(path.win32.dirname(trPath), runDir)) throw new Stop('transcription: must be a file inside the reference run folder');
    for (const p of [runDir, trPath]) {
      const st = fs.lstatSync(p);
      if (st.isSymbolicLink() || (p === runDir ? !st.isDirectory() : !st.isFile())) throw new Stop('reference run or transcription: not a plain folder or file');
      if (!samePath(fs.realpathSync.native(p), p)) throw new Stop('reference run or transcription: redirected path');
    }
    const before = folderState(dataRoot);
    const input = snapshotInput();
    const capture = captureInput(input.docId);
    const nativeBefore = folderState(nativeRoot);
    const tr = readTranscription(trPath, input.sha256);
    let ref: { inputSha256: string; run: string; lines: RefLine[] };
    // Plain file, not redirected, bounded, read from the object checked (C1 / A6 nit).
    ref = readPlainJsonIn(runDir, 'review-data.json', REVIEW_DATA_MAX_BYTES, 'reference run: review-data.json') as typeof ref;
    if (ref === null || typeof ref !== 'object' || !Array.isArray(ref.lines)) throw new Stop('reference run: review-data.json has no line list');
    if (ref.inputSha256 !== input.sha256) throw new Stop('reference run: made from a different PDF');
    if (tr.run !== ref.run) throw new Stop('transcription: made for a different run than the reference');
    say(`input: PDF snapshot valid; native capture valid (${capture.bytes.length} bytes; ${capture.excluded} refused-run folder(s) excluded), same notebook as the PDF: yes; transcription: ${Object.keys(tr.lines).length} lines (contents not shown)`);

    stage = 'ink recognition';
    const s1 = await observeStability(30);
    say(`stability 30 s before processing: ${s1.minMb.toFixed(0)}-${s1.maxMb.toFixed(0)} MB available, timer lag ${s1.maxLagMs.toFixed(0)} ms`);
    if (s1.minMb < MEMORY_FLOOR_MB) throw new Stop('available memory fell below the floor during the stability check; nothing processed');
    const engine = windowsInkEngine({ prefer: 'English (US)', timeoutMs: 300_000 });
    const v = await validateNative({ pdf: input.bytes, archive: capture.bytes, ref, tr }, engine);
    const er = engine.runs[0];

    const ev = v.evidence;
    say(`native file: ${ev.pages.native} page(s) (order from ${ev.pages.order}); PDF ${ev.pages.pdf} page(s); point format ${ev.pointVersions.join(',') || 'none'}; ${ev.points} pen points, all finite: ${ev.finite ? 'yes' : 'NO'}`);
    ev.perPage.forEach((p, i) => {
      say(`page ${i + 1}: placement ${p.placement}, ${pct(p.hitRate).trim()} of pen points inside the PDF ink (next best ${pct(p.runnerUp).trim()}; scored only at ${(100 * MIN_HIT_RATE).toFixed(0)}% or more); ink strokes ${p.inkStrokes}, linked to a PDF ink unit ${p.matched}; PDF units covered ${p.unitsCovered} of ${p.units}`);
      say(`page ${i + 1}: Kendall tau of pen order vs reading order ${tau(p.tauReading)}; vs the PDF's drawing order ${tau(p.tauPdfDrawing)}`);
    });
    say(`pressure varies within ${ev.strokesWithPressureVariation} stroke(s) (mean ${Number.isNaN(ev.meanPressure) ? 'n/a' : ev.meanPressure.toFixed(0)} of 255); non-zero speed values ${ev.speedNonZero}, non-zero direction values ${ev.directionNonZero}; timestamps: none in the format`);
    say(`corrections: ${ev.erasedItems} erased item(s), ${ev.eraserStrokes} eraser stroke(s), ${ev.highlighterStrokes} highlighter stroke(s); PDF lines identical across reconstructions: ${ev.sameLines ? 'yes' : 'NO (PDF variants skipped)'}`);
    if (er !== undefined) say(`ink recognition: ${er.jobs} jobs in one process; wall ${er.wallMs.toFixed(0)} ms, recognizer ${er.inkMs.toFixed(0)} ms; peak working set ${er.peakWorkingSetMb.toFixed(1)} MB; min available ${er.minAvailableMb.toFixed(0)} MB; exit ${er.exit}`);
    say('');
    say(`${'variant'.padEnd(68)}  chars   words  lines   text    maths   per line (chars)`);
    for (const r of v.variants) say(`${r.name.padEnd(68)} ${pct(r.chars)} ${pct(r.words)}  ${r.linesExact}/${r.lines}  ${pct(r.textChars)} ${pct(r.mathChars)}   ${r.perLine.map((x) => pct(x).trim()).join(' | ')}`);
    const native = v.variants.find((r) => r.name.startsWith('native | whole line | pen order'))!;
    say('');
    say(`target ${(100 * TARGET).toFixed(0)}% character accuracy (transcription unchanged): ${native.chars >= TARGET ? 'MET' : 'not met'} by native pen-order recognition (${pct(native.chars).trim()})`);

    stage = 'outputs';
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
    const run = `e3e-${stamp}`;
    partial = path.win32.join(input.outRoot, `${run}.partial`);
    fs.mkdirSync(partial);
    const write = (name: string, value: unknown) => fs.writeFileSync(path.win32.join(partial!, name), JSON.stringify(value, null, 1), { flag: 'wx' });
    write('native-recognition.json', { schema: 'e3e-native-recognition-1', referenceRun: ref.run, inputSha256: input.sha256, captureId: capture.captureId, note: 'PRIVATE: recognized text of every variant. Never share, upload or sync.', texts: v.texts });
    write('metrics.json', { schema: 'e3e-metrics-1', captureId: capture.captureId, evidence: ev, variants: v.variants, jobs: v.jobs, ink: er ?? null, stability: s1, nodePeakMb: nodePeakMb() });
    fs.renameSync(partial, path.win32.join(input.outRoot, run));
    partial = null;
    say(`private outputs: 2 files in %LOCALAPPDATA%\\reMarkableAIBridge\\recognition\\${run}`);
    say(`private data folder unchanged: ${folderState(dataRoot) === before ? 'yes' : 'NO'}; native folder unchanged: ${folderState(nativeRoot) === nativeBefore ? 'yes' : 'NO'}; node peak RSS ${nodePeakMb().toFixed(0)} MB; total wall ${((performance.now() - tStart) / 1000).toFixed(1)} s`);
  } catch (e) {
    const detail = e instanceof BridgeError ? `${e.code}: ${e.message} ${JSON.stringify(e.details)}`
      : e instanceof Stop || e instanceof ValidationStop ? e.message : `${(e as Error)?.name ?? 'error'} (details not shown)`;
    say(`STOPPED at ${stage}: ${detail}`);
    if (partial !== null) { try { fs.writeFileSync(path.win32.join(partial, 'error.txt'), `${stage}\n${(e as Error)?.stack ?? ''}`); } catch { /* best effort */ } }
    process.exitCode = 1;
  }
}

await main();
