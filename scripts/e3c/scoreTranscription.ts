// E3c: scores the owner's saved transcription against a run's strict and recommended results.
// Usage: node scripts/e3c/scoreTranscription.ts <run folder> <transcription.json>
//
// Uses the review page's own scoring code (SCORING_JS), so the numbers match the page.
// Prints aggregate numbers only: no recognized text, no transcription text. Reads two
// local files and writes nothing.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { SCORING_JS } from './reviewPage.ts';

const [runDir, file] = process.argv.slice(2);
const fail = (msg: string): never => { console.log(`refused: ${msg}`); process.exit(1); };
if (runDir === undefined || file === undefined) fail('usage: node scripts/e3c/scoreTranscription.ts <run folder> <transcription.json>');
// JSON.parse error messages can quote the input, so they are never printed.
const readJson = (p: string, what: string): any => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fail(`${what} could not be read as JSON`); } };
const data = readJson(path.join(runDir!, 'review-data.json'), 'the run folder\'s review-data.json');
const tr = readJson(file!, 'the transcription');
if (data?.schema !== 'e3c-review-1' || !Array.isArray(data.lines)) fail('not an E3c run folder');
if (tr?.schema !== 'e3c-transcription-1' || typeof tr.lines !== 'object' || tr.lines === null) fail('not an E3c transcription');
const E3C = vm.runInNewContext(`${SCORING_JS}\nE3C`, Object.create(null), { timeout: 10_000 });
const res = E3C.scoreRun(data, tr);
const pct = (v: number) => (Number.isNaN(v) ? '   -  ' : `${(100 * v).toFixed(1).padStart(5)}%`);

console.log(`run ${data.run}${data.synthetic ? ' (SYNTHETIC)' : ''}; transcription for ${tr.run === data.run && tr.inputSha256 === data.inputSha256 ? 'this run' : 'ANOTHER run or input (matching line keys only)'}`);
console.log(`lines: ${res.scored} scored of ${res.total}; not transcribed ${res.notTranscribed}; drawings ${res.drawings}; no writing ${res.noWriting}; line boxes that cut or merge writing ${res.boxProblems}`);
console.log('category                  | lines | strict: exact  chars  words | recommended: exact  chars  words');
for (const [key, label] of [['ALL', 'all scored lines'], ...E3C.CATEGORIES.map((c: [string, string]) => [c[0], c[1]])] as Array<[string, string]>) {
  const a = res.runs.strict.tallies[key];
  const b = res.runs.recommended.tallies[key];
  if (a === undefined) continue;
  console.log(`${label.padEnd(25)} | ${String(a.lines).padStart(5)} | ${String(a.linesExact).padStart(13)} ${pct(E3C.charAccuracy(a))} ${pct(E3C.wordAccuracy(a))} | ${String(b.linesExact).padStart(18)} ${pct(E3C.charAccuracy(b))} ${pct(E3C.wordAccuracy(b))}`);
}
for (const m of ['strict', 'recommended']) {
  const a = res.runs[m].answer;
  console.log(`${m} ANSWER: detected ${a.detected}/${a.lines}; only among alternatives ${a.onlyAmongAlternatives}; missed ${a.missed}; false triggers ${a.falseTriggers}`);
}
console.log(`crossed-out words: marked ${res.crossed.marked}, detected ${res.crossed.detected}; counts agree on ${res.crossed.linesAgree}/${res.crossed.linesCompared} scored lines`);
