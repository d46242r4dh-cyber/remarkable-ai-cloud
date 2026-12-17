// Agent 8 R8.6, R8.7: real-handwriting acceptance scorer. SYNTHETIC items only (opaque ids, invented text).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ACCEPTANCE_SCHEMA, CRITERIA, OUTPUTS_SCHEMA, committedPromptKeys, committedRepeats, coverageShortfalls, expectedActivation, groundTruthProblem, itemsProblems, ratio,
  scoreAcceptance, seal, separationProblems, writerOf, type AcceptanceFile, type AcceptanceItem, type ItemOutput, type OutputsFile } from '../lib/acceptance.ts';
import { upperBound, wilson } from '../lib/calibrationPlus.ts';

const CFG = 'a'.repeat(64), CFG2 = 'b'.repeat(64);
const SIM = { kind: 'simulated' } as const;
let n = 0;
const item = (o: Partial<AcceptanceItem> & { reference: string | null }): AcceptanceItem => {
  const ref = o.reference ?? 'x';
  return { id: `i${n++}`, split: 'heldout', session: 's2', sessionOrder: 2, page: 'p2', style: 'normal', tags: ['general'], encoding: 'text',
    transcriptions: [{ pass: 'pass-1', text: ref, blind: true }, { pass: 'pass-2', text: ref, blind: true }], ...o };
};
const file = (items: AcceptanceItem[], synthetic = true): AcceptanceFile => ({ schema: ACCEPTANCE_SCHEMA, synthetic, items });
const outs = (items: readonly AcceptanceItem[], f: (x: AcceptanceItem) => Partial<ItemOutput> = () => ({}), configHash = CFG): OutputsFile =>
  ({ schema: OUTPUTS_SCHEMA, configHash, outputs: items.map((x) => ({ id: x.id, text: x.reference?.replace(/~~[\s\S]*?~~/g, ' ').replace(/\s+/g, ' ').trim() ?? null, activated: expectedActivation(x), ...f(x) })) });
const held = (items: AcceptanceItem[], o: OutputsFile, log: { seal: string; configHash: string }[] = []) =>
  scoreAcceptance(file(items), o, { split: 'heldout', sealHex: seal(items), log, evidence: SIM });

test('A12: a student error replaced by its corrected form fails; another misreading is left to A4', () => {
  const se = (reference: string, fixedForm: string) => item({ reference, fixedForm, encoding: 'latex', tags: ['student-error'] });
  const xs = Array.from({ length: 10 }, (_, i) => se(`${i}+${i}=${2 * i + 1}`, `${i}+${i}=${2 * i}`));
  const a12 = (r: ReturnType<typeof held>) => r.gates.find((g) => g.id === 'A12')!;
  const kept = held(xs, outs(xs));
  assert.deepEqual([a12(kept).gate1, a12(kept).gate2, a12(kept).value], ['pass', 'insufficient', 0]);
  const fixed = held(xs, outs(xs, (x) => (x === xs[3] ? { text: x.fixedForm! } : {})));
  assert.deepEqual([a12(fixed).gate1, a12(fixed).value], ['fail', 0.1]);
  const misread = held(xs, outs(xs, (x) => (x === xs[3] ? { text: '3+3=9' } : {})));
  assert.equal(a12(misread).gate1, 'pass');
  assert.equal(misread.equations!.exact.k, 9);
  assert.equal(a12(held(xs.slice(0, 9), outs(xs.slice(0, 9)))).gate1, 'insufficient');
  // The tag and the field go together; the fixed form must differ from the reference; the seal covers it.
  assert.match(itemsProblems(file([item({ reference: 'a', tags: ['student-error'] })])).join(), /needs fixedForm/);
  assert.match(itemsProblems(file([item({ reference: 'a', fixedForm: 'b' })])).join(), /needs fixedForm/);
  assert.equal(groundTruthProblem(se('2+2=5', '2+2=5')), 'the fixed form must differ from the reference');
  assert.notEqual(seal(xs.map((x, i) => (i === 0 ? { ...x, fixedForm: '0' } : x))), seal(xs));
});

test('character accuracy is never clamped: an insertion-heavy reading goes below zero', () => {
  const xs = [item({ reference: 'ab' })];
  const r = held(xs, outs(xs, () => ({ text: 'abxxxxxx' })));
  assert.deepEqual(r.refused, []);
  assert.equal(r.text!.character.accuracy, 1 - 6 / 2);
  assert.equal(r.text!.exactLine.k, 0);
});

test('character, word, exact-line and equation accuracy are separate numbers', () => {
  const xs = [item({ reference: 'the cell wall' }), item({ reference: 'mitosis has four phases' }),
    item({ reference: '\\frac{1}{2}', encoding: 'latex', tags: ['fraction'] }), item({ reference: 'x^{2}', encoding: 'latex', tags: ['exponent'] })];
  const r = held(xs, outs(xs, (x) => (x.reference === 'the cell wall' ? { text: 'the cel wall' } : x.reference === '\\frac{1}{2}' ? { text: '\\frac{1}{3}' } : x.reference === 'x^{2}' ? { text: 'x2' } : {})));
  assert.equal(r.text!.character.errors, 1);
  assert.equal(r.text!.word.errors, 1);
  assert.equal(r.text!.exactLine.k, 1);
  assert.equal(r.equations!.exact.k, 0, 'neither equation is exact');
  assert.equal(r.equations!.structure.k, 1, 'the fraction keeps its structure; x2 loses the exponent');
  assert.equal(r.counts.equations, 2);
});

test('ground truth must be two blind, distinct passes; disagreement needs adjudication', () => {
  const base = item({ reference: 'force equals mass times acceleration' });
  assert.equal(groundTruthProblem(base), null);
  assert.match(groundTruthProblem({ ...base, transcriptions: base.transcriptions.slice(0, 1) })!, /two transcription passes/);
  assert.match(groundTruthProblem({ ...base, transcriptions: [base.transcriptions[0]!, { ...base.transcriptions[1]!, blind: false }] })!, /not blind/);
  assert.match(groundTruthProblem({ ...base, transcriptions: [base.transcriptions[0]!, { ...base.transcriptions[0]! }] })!, /distinct/);
  const split = { ...base, transcriptions: [base.transcriptions[0]!, { pass: 'pass-2', text: 'force equals mass times acceleraton', blind: true }] };
  assert.match(groundTruthProblem(split)!, /not adjudicated/);
  assert.equal(groundTruthProblem({ ...split, adjudicated: true }), null);
  assert.match(groundTruthProblem({ ...base, reference: 'force equals mass' })!, /differs from two agreeing passes/);
  assert.equal(groundTruthProblem({ ...base, reference: null }), null, 'ink-ambiguous items still need both passes, then count apart');
});

test('held-out scoring needs the seal recorded before outputs; an edited reference is refused', () => {
  const xs = [item({ reference: 'what is the speed of light' })];
  const o = outs(xs);
  assert.match(scoreAcceptance(file(xs), o, { split: 'heldout', evidence: SIM }).refused.join(), /does not match the recorded seal/);
  const sealed = seal(xs);
  const edited = [{ ...xs[0]!, reference: 'what is the speed of sound', adjudicated: true }];
  assert.match(scoreAcceptance(file(edited), o, { split: 'heldout', sealHex: sealed, evidence: SIM }).refused.join(), /does not match the recorded seal/);
  assert.deepEqual(scoreAcceptance(file(xs), o, { split: 'heldout', sealHex: sealed, evidence: SIM }).refused, []);
});

test('a held-out set is spent: another configuration is refused, the same one may be re-run', () => {
  const xs = [item({ reference: 'name the organelle' })];
  const log = [{ seal: seal(xs), configHash: CFG }];
  assert.deepEqual(held(xs, outs(xs), log).refused, []);
  assert.match(held(xs, outs(xs, () => ({}), CFG2), log).refused.join(), /already scored with another configuration/);
});

test('dev and held-out are separated by session, page, time and content; commands may repeat', () => {
  const dev = item({ split: 'dev', session: 's1', sessionOrder: 1, page: 'p1', reference: 'define kinetic energy please' });
  const ok = item({ reference: 'state the second law of motion' });
  assert.deepEqual(separationProblems([dev, ok]), []);
  assert.ok(separationProblems([dev, { ...ok, session: 's1' }]).some((p) => /session holds both/.test(p)));
  assert.ok(separationProblems([dev, { ...ok, page: 'p1' }]).some((p) => /page holds both/.test(p)));
  assert.ok(separationProblems([dev, { ...ok, sessionOrder: 1, session: 's0' }]).some((p) => /written after every dev session/.test(p)));
  assert.ok(separationProblems([dev, { ...ok, reference: 'define  kinetic energy please' }]).some((p) => /same written content/.test(p)));
  const cmd = (split: 'dev' | 'heldout') => item({ split, reference: 'ANSWER', command: { kind: 'ANSWER', crossedOut: false }, ...(split === 'dev' ? { session: 's1', sessionOrder: 1, page: 'p1' } : {}) });
  assert.deepEqual(separationProblems([cmd('dev'), cmd('heldout')]), []);
});

test('commands: recall, false activation on any item, crossed-out ANSWER never activates, crossed-out LOCK AI suspends (D5)', () => {
  const ans = item({ reference: 'ANSWER', tags: ['command'], command: { kind: 'ANSWER', crossedOut: false } });
  const struckAns = item({ reference: '~~ANSWER~~', tags: ['command', 'crossed-out'], command: { kind: 'ANSWER', crossedOut: true } });
  const struckLock = item({ reference: '~~LOCK AI~~', tags: ['command', 'crossed-out'], command: { kind: 'LOCK_AI', crossedOut: true } });
  const look = item({ reference: 'the answer is four', tags: ['command-lookalike'] });
  assert.equal(expectedActivation(struckLock), 'LOCK_AI');
  assert.equal(expectedActivation(struckAns), null);
  const xs = [ans, struckAns, struckLock, look];
  const good = held(xs, outs(xs));
  assert.equal(good.commands!.answerRecall.value, 1);
  assert.equal(good.commands!.lockRecall.value, 1);
  assert.equal(good.commands!.falseActivation.k, 0);
  const bad = held(xs, outs(xs, (x) => (x === look || x === struckAns ? { activated: 'ANSWER' } : x === struckLock ? { activated: null } : {})));
  assert.equal(bad.commands!.falseActivation.k, 2);
  assert.equal(bad.commands!.crossedOutActivated, 1);
  assert.equal(bad.commands!.lockRecall.value, 0, 'a missed crossed-out LOCK AI fails open');
  assert.equal(bad.gates.find((g) => g.id === 'A9')!.gate1, 'fail');
});

test('crossed-out words read as live text are counted; a repeated live word is not', () => {
  const xs = [item({ reference: 'my ~~old~~ notes', tags: ['crossed-out'] }), item({ reference: 'old ~~old~~ notes', tags: ['crossed-out'] })];
  const leak = held(xs, outs(xs, (x) => ({ text: x.reference!.replace(/~~/g, '') })));
  assert.equal(leak.text!.crossedOutLeak.k, 2);
  assert.equal(leak.text!.crossedOutLeak.n, 2);
  const clean = held(xs, outs(xs));
  assert.equal(clean.text!.crossedOutLeak.k, 0);
});

test('gates: too few items are insufficient; gate 2 needs the lower bound; zero false activations need n for the bound', () => {
  const few = [item({ reference: 'the heart has four chambers' })];
  const g1 = held(few, outs(few)).gates;
  assert.equal(g1.find((g) => g.id === 'A1')!.gate1, 'insufficient');
  const lines = Array.from({ length: 45 }, (_, i) => item({ reference: `line ${i} about photosynthesis and light` }));
  const eqs = Array.from({ length: 32 }, (_, i) => item({ reference: `x^{${i}}+\\frac{1}{${i + 2}}`, encoding: 'latex', tags: ['maths'] }));
  const answers = Array.from({ length: 31 }, () => item({ reference: 'ANSWER', tags: ['command'], command: { kind: 'ANSWER', crossedOut: false } }));
  const xs = [...lines, ...eqs, ...answers];
  const r = held(xs, outs(xs));
  const by = (id: string) => r.gates.find((g) => g.id === id)!;
  assert.equal(by('A1').gate1, 'pass');
  assert.equal(by('A1').gate2, 'insufficient', 'fewer than 2,000 characters');
  assert.equal(by('A4').gate1, 'pass');
  assert.equal(by('A6').gate1, 'pass');
  assert.equal(by('A8').gate1, 'pass', `0 of ${r.commands!.falseActivation.n}: upper bound ${r.commands!.falseActivation.upper95}`);
  assert.equal(by('A8').gate2, 'insufficient', 'needs about 300 opportunities for 1 %');
  assert.ok(by('A8').bound! <= 0.03);
});

test('a collapsing writing style blocks gate 2 (A11) and is reported at gate 1', () => {
  const xs = Array.from({ length: 12 }, (_, i) => item({ reference: `untidy line number ${i}`, style: 'untidy' }));
  const r = held(xs, outs(xs, () => ({ text: 'zzz' })));
  assert.ok(r.warnings.some((w) => /style:untidy/.test(w)));
  const a11 = r.gates.find((g) => g.id === 'A11')!;
  assert.equal(a11.gate2, 'fail');
  assert.equal(a11.gate1, 'pass');
});

test('evidence: real items need the owner authorization; synthetic items can never be measured', () => {
  const xs = [item({ reference: 'what is osmosis' })];
  const auth = { approvedBy: 'owner' as const, date: '2026-12-15', model: 'm', revision: 'r', dataset: 'owner-heldout-1' };
  assert.match(scoreAcceptance(file(xs, false), outs(xs), { split: 'heldout', sealHex: seal(xs), evidence: SIM }).refused.join(), /authorization record/);
  assert.match(scoreAcceptance(file(xs, true), outs(xs), { split: 'heldout', sealHex: seal(xs), evidence: { kind: 'measured', authorization: auth } }).refused.join(), /synthetic items cannot/);
  const real = scoreAcceptance(file(xs, false), outs(xs), { split: 'heldout', sealHex: seal(xs), evidence: { kind: 'measured', authorization: auth } });
  assert.deepEqual(real.refused, []);
  assert.match(real.banner, /^MEASURED/);
  assert.match(held(xs, outs(xs)).banner, /^SIMULATED/);
});

test('every item needs an output record, and the report holds no transcription or reading', () => {
  const xs = [item({ reference: 'secret line alpha' }), item({ reference: 'secret line beta' })];
  const missing = { ...outs(xs), outputs: outs(xs).outputs.slice(1) };
  assert.match(held(xs, missing).refused.join(), /no output/);
  const r = held(xs, outs(xs, () => ({ text: 'secret hypothesis gamma' })));
  const s = JSON.stringify(r);
  assert.ok(!/secret/.test(s), 'aggregates only');
});

test('bootstrap interval is deterministic and brackets the estimate', () => {
  const u: [number, number][] = Array.from({ length: 40 }, (_, i) => [i % 5 === 0 ? 2 : 0, 20]);
  const a = ratio(u), b = ratio(u);
  assert.deepEqual(a, b);
  assert.ok(a.lo! <= a.accuracy! && a.accuracy! <= a.hi!);
  assert.equal(ratio([[1, 10]]).lo, null, 'one unit gives no interval');
});

test('coverage shortfalls are listed as counts only', () => {
  const s = coverageShortfalls([item({ reference: 'ANSWER', command: { kind: 'ANSWER', crossedOut: false } })]);
  assert.ok(s.includes('command:ANSWER: 1 of 30'));
  assert.ok(s.some((x) => x.startsWith('tag:fraction')));
});

test('CLI: seal, held-out score appends the run log, a second configuration is refused', () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'a8-acc-')));
  try {
    const xs = [item({ reference: 'list three cell organelles' })];
    const itemsPath = path.join(dir, 'items.json'), outPath = path.join(dir, 'out.json'), out2 = path.join(dir, 'out2.json'), logPath = path.join(dir, 'runs.json');
    fs.writeFileSync(itemsPath, JSON.stringify(file(xs)));
    fs.writeFileSync(outPath, JSON.stringify(outs(xs)));
    fs.writeFileSync(out2, JSON.stringify(outs(xs, () => ({}), CFG2)));
    // Off Windows the test folder stands in for the private recognition folder (Agent 6 S8 P-2).
    const env = { ...process.env, AGENT8_TEST_PRIVATE_ROOT: dir };
    const cli = (...args: string[]) => spawnSync(process.execPath, [path.join(import.meta.dirname, '..', 'acceptance.ts'), ...args], { encoding: 'utf8', env });
    const s = cli('seal', itemsPath);
    assert.equal(s.status, 0, s.stdout);
    const sealHex = JSON.parse(s.stdout).seal as string;
    const r1 = cli('score', itemsPath, outPath, '--split', 'heldout', '--seal', sealHex, '--log', logPath);
    assert.equal(r1.status, 0, r1.stdout);
    assert.ok(!/list three/.test(r1.stdout), 'no transcription text in the output');
    assert.deepEqual(JSON.parse(fs.readFileSync(logPath, 'utf8')), [{ seal: sealHex, configHash: CFG }]);
    const r2 = cli('score', itemsPath, out2, '--split', 'heldout', '--seal', sealHex, '--log', logPath);
    assert.equal(r2.status, 1);
    assert.match(r2.stdout, /already scored with another configuration/);
    assert.equal(cli('score', itemsPath, outPath, '--split', 'heldout', '--seal', sealHex).status, 1, '--log is required for held-out');
    assert.equal(cli('checklist').status, 0);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('CLI (Agent 6 S8 P-2): files outside the private folder, or in a synced folder, are refused without echoing the path', () => {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'a8-acc-')));
  try {
    const root = path.join(base, 'recognition'), synced = path.join(root, 'OneDrive');
    fs.mkdirSync(synced, { recursive: true });
    const xs = [item({ reference: 'name two noble gases' })];
    const inside = path.join(root, 'items.json'), out = path.join(root, 'out.json'), stray = path.join(base, 'items.json');
    for (const f of [inside, stray, path.join(synced, 'items.json')]) fs.writeFileSync(f, JSON.stringify(file(xs)));
    fs.writeFileSync(out, JSON.stringify(outs(xs)));
    const run = (env: NodeJS.ProcessEnv, ...args: string[]) => spawnSync(process.execPath, [path.join(import.meta.dirname, '..', 'acceptance.ts'), ...args], { encoding: 'utf8', env });
    const env = { ...process.env, AGENT8_TEST_PRIVATE_ROOT: root };
    const sealHex = JSON.parse(run(env, 'seal', inside).stdout).seal as string;
    const refusals = [
      run(env, 'seal', stray),
      run(env, 'seal', path.join(synced, 'items.json')),
      run(env, 'score', inside, out, '--split', 'heldout', '--seal', sealHex, '--log', path.join(base, 'runs.json')),
      run(env, 'score', inside, out, '--split', 'heldout', '--seal', sealHex, '--log', path.join(synced, 'runs.json')),
      run(env, 'score', inside, out, '--split', 'dev', '--authorization', stray),
    ];
    for (const r of refusals) {
      assert.equal(r.status, 1, r.stdout);
      assert.match(r.stdout, /^refused: the (items file|run log|authorization record) is (outside the private recognition folder|in a folder that a sync client may upload)/);
      assert.ok(!r.stdout.includes(base), 'no path in the output');
    }
    assert.equal(fs.existsSync(path.join(base, 'runs.json')) || fs.existsSync(path.join(synced, 'runs.json')), false, 'no log written');
    const { AGENT8_TEST_PRIVATE_ROOT: _, ...bare } = process.env;
    assert.match(run(bare, 'seal', inside).stdout, /owner's Windows PC/);
    assert.equal(run(env, 'score', inside, out, '--split', 'heldout', '--seal', sealHex, '--log', path.join(root, 'runs.json')).status, 0, 'inside the folder it works');
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('CLI (Agent 6 S9-P2a/b/c): the run log is never written through a link or into a second name; a failed write shows nothing', () => {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'a8-s9-')));
  try {
    const root = path.join(base, 'recognition'), run = path.join(root, 'run'), synced = path.join(base, 'OneDrive');
    for (const d of [run, synced]) fs.mkdirSync(d, { recursive: true });
    const xs = [item({ reference: 'name two noble gases' })];
    const inside = path.join(run, 'items.json'), out = path.join(run, 'out.json');
    fs.writeFileSync(inside, JSON.stringify(file(xs)));
    fs.writeFileSync(out, JSON.stringify(outs(xs)));
    const env = { ...process.env, AGENT8_TEST_PRIVATE_ROOT: root };
    const cli = (...args: string[]) => spawnSync(process.execPath, [path.join(import.meta.dirname, '..', 'acceptance.ts'), ...args], { encoding: 'utf8', env });
    const sealHex = JSON.parse(cli('seal', inside).stdout).seal as string;
    const score = (log: string) => cli('score', inside, out, '--split', 'heldout', '--seal', sealHex, '--log', log);
    fs.symlinkSync(path.join(synced, 'runs.json'), path.join(run, 'dangling.json')); // P2a
    fs.writeFileSync(path.join(synced, 'hard.json'), '[]');
    fs.linkSync(path.join(synced, 'hard.json'), path.join(run, 'hard.json')); // P2b
    const a = score(path.join(run, 'dangling.json')), b = score(path.join(run, 'hard.json'));
    const c = score(path.join(run, `${'r'.repeat(245)}.json`)); // P2c: the check passes, the write fails
    assert.match(a.stdout, /^refused: the run log is a link/);
    assert.match(b.stdout, /^refused: the run log has a second name/);
    assert.equal(c.stdout, 'refused: the run log could not be written\n', 'the look could not be recorded, so no result is shown');
    for (const r of [a, b, c]) {
      assert.equal(r.status, 1);
      assert.ok(!(r.stdout + r.stderr).includes(base), 'no path in the output');
    }
    assert.equal(fs.existsSync(path.join(synced, 'runs.json')), false, 'nothing written through the link');
    assert.equal(fs.readFileSync(path.join(synced, 'hard.json'), 'utf8'), '[]', 'the other name is unchanged');
    const ok = score(path.join(run, 'runs.json'));
    assert.equal(ok.status, 0, ok.stdout);
    assert.equal(JSON.parse(fs.readFileSync(path.join(run, 'runs.json'), 'utf8')).length, 1, 'the look is recorded');
    assert.deepEqual(fs.readdirSync(run).filter((n) => n.endsWith('.tmp')), [], 'no temporary file is left');
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

// ---------------------------------------------------------------- R8.7: writers, claims, committed text, A13, gate reachability

test('R8.7 writers: opaque ids only, the owner by default, covered by the seal; one writer per page', () => {
  assert.match(itemsProblems(file([item({ reference: 'a', writer: 'Alice' })])).join(), /opaque id such as w2, never a name/);
  assert.deepEqual(itemsProblems(file([item({ reference: 'a', writer: 'w2' })])), []);
  const xs = [item({ reference: 'describe the nitrogen cycle' })];
  assert.equal(writerOf(xs[0]!), 'owner');
  assert.notEqual(seal([{ ...xs[0]!, writer: 'w2' }]), seal(xs), 'relabelling a writer after sealing is detected');
  assert.ok(separationProblems([item({ reference: 'first line here', page: 'p9' }), item({ reference: 'second line here', page: 'p9', writer: 'w2' })])
    .some((p) => /more than one writer/.test(p)));
});

test("R8.7 owner claim: another writer's items are left out of every number, need no output, and the scope says so", () => {
  const own = Array.from({ length: 3 }, (_, i) => item({ reference: `owner line number ${i}` }));
  const other = item({ reference: 'another writer line', writer: 'w2', page: 'p3' });
  const xs = [...own, other];
  const r = held(xs, outs(xs, (x) => (x === other ? { text: 'zzz' } : {})));
  assert.deepEqual(r.refused, []);
  assert.deepEqual([r.counts.textLines, r.text!.character.errors, r.scope!.excludedItems, r.scope!.claim, r.perWriter], [3, 0, 1, 'owner', null]);
  assert.match(r.scope!.statement, /only to the owner's handwriting.*nothing about any other writer/);
  const noOther = { ...outs(xs), outputs: outs(xs).outputs.filter((o) => o.id !== other.id) };
  assert.deepEqual(held(xs, noOther).refused, []);
  assert.match(held([other], outs([other])).refused.join(), /no heldout items for this claim/);
});

test('R8.7 cross-writer claim: only writers unseen in development, at least two, each gate the weakest writer', () => {
  const dev = item({ split: 'dev', session: 's1', sessionOrder: 1, page: 'p1', reference: 'owner practice line one' });
  const lines = (writer: string, page: string) => Array.from({ length: 45 }, (_, i) => item({ reference: `${writer} held out line ${i} about enzymes`, writer, page }));
  const xs = [dev, ...lines('owner', 'p2'), ...lines('w2', 'p3'), ...lines('w3', 'p4')];
  const cross = (items: AcceptanceItem[], o: OutputsFile) => scoreAcceptance(file(items), o, { split: 'heldout', claim: 'cross-writer', sealHex: seal(items), evidence: SIM });
  const good = cross(xs, outs(xs));
  assert.deepEqual(good.refused, []);
  assert.deepEqual([good.scope!.writers, good.scope!.scoredItems, good.scope!.excludedItems], [2, 90, 45], 'the owner wrote dev items, so is not part of the claim');
  assert.deepEqual(good.perWriter!.map((w) => w.writer), ['w2', 'w3']);
  assert.equal(good.gates.find((g) => g.id === 'A1')!.gate1, 'pass');
  assert.match(good.scope!.statement, /2 writers who wrote nothing used in development/);
  // w3 is read badly: the pooled number still reaches 0.90, the claim does not.
  const bad = cross(xs, outs(xs, (x) => (x.writer === 'w3' ? { text: x.reference!.slice(0, -6) } : {})));
  const a1 = bad.gates.find((g) => g.id === 'A1')!;
  assert.ok(bad.text!.character.accuracy! >= 0.9, `pooled ${bad.text!.character.accuracy}`);
  assert.equal(a1.gate1, 'fail');
  assert.ok(a1.value! < 0.85, "the weakest writer's value");
  // Fewer than two unseen writers, a writer seen in development, or development items: refused.
  const two = xs.filter((x) => x.writer !== 'w3');
  assert.match(cross(two, outs(two)).refused.join(), /at least 2 writers who wrote nothing used in development \(1 found\)/);
  const seen = [...xs, item({ split: 'dev', session: 's1', sessionOrder: 1, page: 'p5', reference: 'w2 practice line one', writer: 'w2' })];
  assert.match(cross(seen, outs(seen)).refused.join(), /\(1 found\)/);
  assert.match(scoreAcceptance(file(xs), outs(xs), { split: 'dev', claim: 'cross-writer', evidence: SIM }).refused.join(), /held-out items only/);
});

test('R8.7 committed synthetic text cannot be held-out content; dev items may repeat it, and new wording passes', () => {
  const keys = committedPromptKeys(['Why does ice float on water?', '\\frac{a+b}{c+d}', 'short', 42, null]);
  const copied = item({ reference: 'why does ice float on water' }), eq = item({ reference: '\\frac{a+b}{c+d}', encoding: 'latex', tags: ['fraction'] });
  const own = item({ reference: 'why does oil float on water' }), changed = item({ reference: '\\frac{a-b}{c+d}', encoding: 'latex', tags: ['fraction'] });
  assert.deepEqual(committedRepeats([copied, eq, own, changed], keys), [copied.id, eq.id], 'case and punctuation do not hide a copy; a changed sign is new content');
  assert.deepEqual(committedRepeats([{ ...copied, split: 'dev' as const }], keys), [], 'dev items are the committed prompts written out');
  const xs = [copied, own];
  const r = scoreAcceptance(file(xs), outs(xs), { split: 'heldout', sealHex: seal(xs), evidence: SIM, committed: keys });
  assert.match(r.refused.join(), new RegExp(`item ${copied.id}: repeats committed synthetic text`));
  assert.ok(!r.refused.join().includes('water'), 'the refusal names the item, never its text');
});

test('A13: an equation misread that changes its meaning and is passed on unasked; notation-only, asked and empty readings are not', () => {
  const xs = Array.from({ length: 30 }, (_, i) => item({ reference: i === 2 ? 'y=\\frac{1}{2}x' : `x^{${i + 2}}+${i}=5`, encoding: 'latex', tags: ['maths'] }));
  const reading = (flagFoo: boolean) => (x: AcceptanceItem): Partial<ItemOutput> =>
    x === xs[0] ? { text: 'x2+0=5' } // the exponent is lost: changed, not asked
      : x === xs[1] ? { text: 'x^{3}-1=5', flagged: true } // a sign: changed, but the owner was asked
        : x === xs[2] ? { text: 'y=0.5x' } // notation only
          : x === xs[3] ? { text: '\\foo{x}=5', flagged: flagFoo } // not evaluable: counted as changed
            : x === xs[4] ? { text: null } : x === xs[5] ? { text: '' } : {}; // nothing passed on
  const r = held(xs, outs(xs, reading(false)));
  assert.deepEqual(r.meaning, { misread: 4, notationOnly: 1, meaningChanged: 2, undetermined: 1, silent: 2, categories: { digit: 1, exponent: 2, sign: 2, variable: 1 } });
  assert.equal(r.counts.flagged, 1);
  const a13 = (o: OutputsFile) => held(xs, o).gates.find((g) => g.id === 'A13')!;
  assert.deepEqual([a13(outs(xs, reading(false))).value, a13(outs(xs, reading(false))).gate1], [2 / 30, 'fail']);
  assert.deepEqual([a13(outs(xs, reading(true))).gate1, a13(outs(xs, reading(true))).gate2], ['pass', 'insufficient']);
  assert.match(held(xs, outs(xs, () => ({ flagged: 'yes' as unknown as boolean }))).refused.join(), /flagged must be true or false/);
});

test('gate 2 is reachable: at each gate-2 minimum a perfect result can pass; between target and bound is insufficient, not fail', () => {
  for (const c of CRITERIA) {
    if (c.kind === 'max' || c.kind === 'zero') assert.ok(upperBound(0, c.n2)! <= c.t2, `${c.id}: 0 of ${c.n2}`);
    if (c.kind === 'min' && c.id !== 'A1' && c.id !== 'A2') assert.ok(wilson(c.n2, c.n2)!.lo >= c.t2, `${c.id}: ${c.n2} of ${c.n2}`);
  }
  const struck = (k: number) => Array.from({ length: k }, (_, i) => item({ reference: `keep ~~alpha beta gamma~~ line ${i}`, tags: ['crossed-out'] }));
  const a10 = (xs: AcceptanceItem[]) => held(xs, outs(xs)).gates.find((g) => g.id === 'A10')!;
  const sixty = a10(struck(20));
  assert.deepEqual([sixty.n, sixty.gate1, sixty.gate2], [60, 'pass', 'insufficient'], '60 struck words, none leaked: 2 % is not yet shown');
  assert.equal(a10(struck(50)).gate2, 'pass', '150 struck words, none leaked');
  const answers = Array.from({ length: 100 }, () => item({ reference: 'ANSWER', tags: ['command'], command: { kind: 'ANSWER', crossedOut: false } }));
  const a6 = (missed: number) => held(answers, outs(answers, (x) => (answers.indexOf(x) < missed ? { activated: null } : {}))).gates.find((g) => g.id === 'A6')!.gate2;
  assert.deepEqual([a6(0), a6(2), a6(6)], ['pass', 'insufficient', 'fail'], '1.00 passes; 0.98 has a lower bound under 0.95; 0.94 misses the target');
});

test('R8.7 a development report says that it is not acceptance evidence', () => {
  const dev = item({ split: 'dev', session: 's1', sessionOrder: 1, page: 'p1', reference: 'practice line for tuning' });
  const r = scoreAcceptance(file([dev]), outs([dev]), { split: 'dev', evidence: SIM });
  assert.deepEqual(r.refused, []);
  assert.match(r.banner, /^DEVELOPMENT DATA, NOT ACCEPTANCE EVIDENCE\. SIMULATED/);
  assert.match(r.scope!.statement, /never acceptance evidence/);
});

test('CLI (R8.7): committed synthetic text is refused at sealing and scoring, and nothing is spent; the claim flag is checked', () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'a8-acc-')));
  try {
    // This sentence exists only in a TypeScript fixture (pipelineScenarios.ts): those are read as well as the JSON ones.
    const xs = [item({ reference: 'The mass is not conserved.' }), item({ reference: 'state the law of conservation of mass' })];
    const itemsPath = path.join(dir, 'items.json'), outPath = path.join(dir, 'out.json'), logPath = path.join(dir, 'runs.json');
    fs.writeFileSync(itemsPath, JSON.stringify(file(xs)));
    fs.writeFileSync(outPath, JSON.stringify(outs(xs)));
    const env = { ...process.env, AGENT8_TEST_PRIVATE_ROOT: dir };
    const cli = (...args: string[]) => spawnSync(process.execPath, [path.join(import.meta.dirname, '..', 'acceptance.ts'), ...args], { encoding: 'utf8', env });
    const s = cli('seal', itemsPath);
    assert.equal(s.status, 1, s.stdout);
    const sealed = JSON.parse(s.stdout) as { seal: string; committedRepeats: number };
    assert.equal(sealed.committedRepeats, 1);
    const r = cli('score', itemsPath, outPath, '--split', 'heldout', '--seal', sealed.seal, '--log', logPath);
    assert.equal(r.status, 1);
    assert.match(r.stdout, new RegExp(`item ${xs[0]!.id}: repeats committed synthetic text`));
    assert.ok(!/conserv/.test(r.stdout), 'no held-out text in the output');
    assert.equal(fs.existsSync(logPath), false, 'a refused score spends nothing');
    assert.match(cli('score', itemsPath, outPath, '--split', 'heldout', '--claim', 'everyone').stdout, /^refused: --claim owner\|cross-writer/);
    assert.match(cli('score', itemsPath, outPath, '--split', 'heldout', '--claim', 'cross-writer', '--seal', sealed.seal, '--log', logPath).stdout, /at least 2 writers/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
