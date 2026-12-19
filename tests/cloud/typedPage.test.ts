// Pages the bridge writes into a notebook are finished the way a tablet writes its own: the one
// writer is numbered 1, the text counts are filled in, and a drawn line carries a time stamp.
// And the trial that decides whether replies go into notebooks: which notebook it uses, and
// what counts as proof. The tests of the pages are skipped when rmapi-js is not installed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isTrialName, trialStep, trialSummary, type TrialPageRecord, type TrialState, type TrialTablet } from '../../src/cloud/trial.ts';

const INSTALL = '00000000-0000-4000-8000-000000000012';
const OTHER = '00000000-0000-4000-8000-000000000011';

async function load(t: { skip: (why: string) => void }) {
  try {
    return { rm: await import('rmapi-js'), typed: await import('../../src/cloud/typedPage.ts'), trialPages: await import('../../src/cloud/trialPages.ts') };
  } catch {
    t.skip('rmapi-js is not installed (npm install --no-save rmapi-js)');
    return null;
  }
}

/** Every writer number used by an id anywhere in the page's blocks. */
function idWriters(value: unknown, into = new Set<number>()): Set<number> {
  if (Array.isArray(value)) { for (const v of value) idWriters(v, into); return into; }
  if (value === null || typeof value !== 'object' || ArrayBuffer.isView(value)) return into;
  const o = value as Record<string, unknown>;
  if (typeof o['author'] === 'number' && typeof o['counter'] === 'bigint') into.add(o['author']);
  for (const v of Object.values(o)) idWriters(v, into);
  return into;
}

test('a typed page is finished as a tablet writes it: writer 1 in every id, and the text counts', async (t) => {
  const lib = await load(t); if (!lib) return;
  const { rm, typed } = lib;
  const page = rm.Page.blank('RM110');
  const body = typed.typeParagraphs(page.editAs(INSTALL), [
    { style: 'heading', text: 'AI reply' },
    { style: 'bold', text: 'Steps' },
    { style: 'text', text: 'x² − 4 = 0,\nso x = ±2' },
  ]);
  assert.equal(body, 'AI reply\nSteps\nx² − 4 = 0, so x = ±2');
  const libraryNumber = typed.writerNumbers(page)[0]!;
  assert.ok(libraryNumber >= 2, 'the library numbers its writers from 2');
  assert.ok(idWriters(page.toBlocks().blocks).has(libraryNumber));

  const out = typed.asTabletPage(page, { text: body });
  assert.deepEqual(typed.writerNumbers(out), [1]);
  assert.deepEqual(out.authors(), [INSTALL], 'still the same writer, under a tablet\'s number');
  assert.deepEqual([...idWriters(out.toBlocks().blocks)].sort(), [0, 1], 'no id keeps the library\'s number');
  const info = out.toBlocks().blocks.find((b) => b.body.type === 'pageInfo')!.body;
  assert.ok(info.type === 'pageInfo');
  assert.equal(info.value.textCharsCount, body.length + 1);
  assert.equal(info.value.textLinesCount, 3);
  assert.equal(JSON.stringify(out.text()), JSON.stringify(page.text()), 'the text and its styles are the same');
  // The page still reads from its bytes, and the page it was made from is as it was.
  assert.deepEqual(typed.writerNumbers(rm.Page.parse(out.toBytes())), [1]);
  assert.deepEqual(typed.writerNumbers(page), [libraryNumber]);
  // The tablet's own software can write on it: another writer joins under the next number.
  out.editAs(OTHER).drawingLayer().addStroke({ pen: rm.Pen.Fineliner2, color: 0, points: new Float32Array([0, 0, 0, 16, 0, 200, 9, 9, 0, 16, 0, 200]) });
  assert.equal(out.authors().length, 2);
  assert.equal(out.damage, undefined);

  // The other ways the trial writes a page.
  assert.deepEqual(typed.writerNumbers(typed.asTabletPage(page, { writer: 2 })), [2]);
  const older = typed.asTabletPage(page, { text: body, plainWidth: true }).toBlocks().blocks.find((b) => b.body.type === 'rootText')!.body;
  assert.ok(older.type === 'rootText' && older.value.stampedWidth === undefined && older.value.width > 0);
});

test('a page that is not the bridge\'s alone, or a number no tablet uses, is refused', async (t) => {
  const lib = await load(t); if (!lib) return;
  const { rm, typed } = lib;
  const page = rm.Page.blank('RM110');
  typed.typeParagraphs(page.editAs(INSTALL), [{ style: 'text', text: 'one' }]);
  assert.throws(() => typed.asTabletPage(page, { writer: 128 }), /from 1 to 127/);
  assert.throws(() => typed.asTabletPage(page, { writer: 0 }), /from 1 to 127/);
  assert.throws(() => typed.asTabletPage(rm.Page.blank('RM110')), /exactly one writer/, 'a page nobody wrote on');
  page.editAs(OTHER).drawingLayer().addStroke({ pen: rm.Pen.Fineliner2, color: 0, points: new Float32Array([0, 0, 0, 16, 0, 200, 9, 9, 0, 16, 0, 200]) });
  assert.throws(() => typed.asTabletPage(page), /exactly one writer/);
});

test('a drawn line is stored as a tablet stores one, with its time stamp', async (t) => {
  const lib = await load(t); if (!lib) return;
  const { rm, typed, trialPages } = lib;
  const lines = trialPages.wordLines('PAGE E +', -480, 300, 22);
  assert.equal(lines.length, 9);
  for (const line of lines) {
    assert.ok(line.every((p, i) => i === 0 || Math.hypot(p[0] - line[i - 1]![0], p[1] - line[i - 1]![1]) <= 8.001), 'a point at least every 8 pixels');
  }
  // The trial's drawn page.
  const page = rm.Page.blank('RM110');
  const out = typed.asTabletPage(page, trialPages.TRIAL_PAGES.find((p) => p.kind === 'drawn')!.write(page.editAs(INSTALL)));
  for (const st of out.layers().flatMap((l) => l.strokes())) {
    assert.ok(st.points().every((p) => Math.abs(p.x) < 650 && p.y > 100 && p.y < 1800), 'on the page, away from its edges');
  }
  const strokes = out.toBlocks().blocks.flatMap((b) => (b.body.type === 'stroke' && b.body.value.item.value ? [b.body.value.item.value] : []));
  assert.equal(strokes.length, 9);
  for (const st of strokes) {
    assert.deepEqual(st.timestampId, { author: 0, counter: 1n });
    assert.equal(st.pen, rm.Pen.Fineliner2);
    assert.equal(st.thicknessScale, 2);
  }
  assert.deepEqual(typed.writerNumbers(out), [1]);
  assert.equal(out.layers().flatMap((l) => l.strokes()).length, 9);
});

test('the six test pages: B is a reply as the bridge writes one, each page says its letter', async (t) => {
  const lib = await load(t); if (!lib) return;
  const { rm, typed, trialPages } = lib;
  assert.deepEqual(trialPages.TRIAL_PAGES.map((p) => p.kind), ['plain', 'reply', 'library', 'long', 'drawn', 'older']);
  const texts = trialPages.TRIAL_PAGES.map((spec) => {
    const page = rm.Page.blank('RM110');
    const out = typed.asTabletPage(page, spec.write(page.editAs(INSTALL)));
    return out.text() === undefined ? '' : JSON.stringify(out.text());
  });
  for (const [i, letter] of ['A', 'B', 'C', 'D', '', 'F'].entries()) {
    if (letter) assert.match(texts[i]!, new RegExp(`Test page ${letter}`));
    else assert.equal(texts[i], '', 'page E is drawn, not typed');
  }
  assert.match(texts[1]!, /You asked \(as read\): 35x \+ 45 = 0/);
  assert.match(texts[3]!, /x² − 5x \+ 6 = 0/);
});

test('only a notebook named Bridge test is the trial\'s', () => {
  for (const name of ['Bridge test', 'bridge test', ' BRIDGE  TEST ', 'Bridge-test', 'Bridge test 2']) assert.equal(isTrialName(name), true, name);
  for (const name of ['Test', 'Maths test', 'Bridge', 'Bridge tests', 'My bridge test notes', '']) assert.equal(isTrialName(name), false, name);
});

test('the trial: pages are added once, ink is looked for only when the notebook changed, and B and D together are the proof', async () => {
  const pages: TrialPageRecord[] = [
    { id: 'a', kind: 'plain', strokes: 0 }, { id: 'b', kind: 'reply', strokes: 0 }, { id: 'c', kind: 'library', strokes: 0 },
    { id: 'd', kind: 'long', strokes: 0 }, { id: 'e', kind: 'drawn', strokes: 9 }, { id: 'f', kind: 'older', strokes: 0 },
  ];
  const fake = { hash: 'h0', added: 0, looks: 0, counts: new Map<string, number>([['e', 9]]), fail: false };
  const tablet: TrialTablet = {
    trialNotebooks: () => [{ id: 'nb', hash: fake.hash }],
    addTrialPages: async () => { if (fake.fail) throw new Error('offline'); fake.added++; return pages; },
    strokeCounts: async () => { fake.looks++; return fake.counts; },
    takeBackTrialPages: async () => { throw new Error('pages with ink are never taken back'); },
  };
  const state: TrialState = { notebooks: {} };
  const lines: string[] = [];
  const step = (at: string) => trialStep(tablet, state, new Date(at), (l) => lines.push(l));
  assert.match(trialSummary(state), /not started/);

  // A failed write leaves nothing recorded, so the next look tries again.
  fake.fail = true;
  await assert.rejects(step('2026-12-19T03:00:00Z'), /offline/);
  assert.deepEqual(state.notebooks, {});
  fake.fail = false;
  assert.equal(await step('2026-12-19T03:01:00Z'), true);
  assert.deepEqual(lines, ['Test notebook: 6 test pages added (A, B, C, D, E, F).']);
  fake.hash = 'h1'; // the bridge's own write
  assert.equal(await step('2026-12-19T03:01:20Z'), true);
  assert.equal(await step('2026-12-19T03:01:40Z'), false, 'nothing changed: the pages are not read again');
  assert.deepEqual([fake.added, fake.looks, lines.length], [1, 1, 1]);
  assert.match(trialSummary(state), /ink on none yet; not proven yet\.$/);

  // The bridge's own lines on page E are not the owner's ink; one more line there is.
  fake.hash = 'h2'; fake.counts = new Map([['e', 10], ['b', 1]]);
  await step('2026-12-19T03:05:00Z');
  assert.equal(lines.at(-1), 'Test notebook: ink seen on test page(s) B, E.');
  assert.equal(state.provenAt, undefined);
  // Ink that was erased again still counts: the page was opened.
  fake.hash = 'h3'; fake.counts = new Map([['e', 9], ['d', 2]]);
  await step('2026-12-19T03:06:00Z');
  assert.deepEqual(lines.slice(-2), ['Test notebook: ink seen on test page(s) B, D, E.', 'The tablet opens the pages the bridge writes: replies now go into the notebook they were asked in.']);
  assert.equal(state.provenAt, '2026-12-19T03:06:00.000Z');
  assert.match(trialSummary(state), /ink on page\(s\) B, D, E; proven 2026-12-19T03:06:00\.000Z\.$/);
  // Said once. And pages that carry ink stay, however long ago they were added.
  fake.hash = 'h4';
  await step('2026-12-20T03:07:00Z');
  assert.equal(lines.length, 4);
  assert.equal(state.provenAt, '2026-12-19T03:06:00.000Z');
});

test('the trial takes pages without ink back out after an hour, and puts them back when the notebook is opened again', async () => {
  const pages: TrialPageRecord[] = [{ id: 'a', kind: 'plain', strokes: 0 }, { id: 'b', kind: 'reply', strokes: 0 }];
  const fake = { hash: 'h0', opened: '2026-12-19T02:59:00.000Z' as string | undefined, added: 0, back: 0, counts: new Map<string, number>() };
  const tablet: TrialTablet = {
    trialNotebooks: () => [{ id: 'nb', hash: fake.hash, ...(fake.opened ? { opened: fake.opened } : {}) }],
    addTrialPages: async () => { fake.added++; return pages; },
    strokeCounts: async () => fake.counts,
    takeBackTrialPages: async () => { fake.back++; return { found: 2, removed: 2 }; },
  };
  const state: TrialState = { notebooks: {} };
  const lines: string[] = [];
  const step = (at: string) => trialStep(tablet, state, new Date(at), (l) => lines.push(l));
  await step('2026-12-19T03:00:00Z');
  fake.hash = 'h1';
  await step('2026-12-19T03:59:59Z');
  assert.deepEqual([fake.added, fake.back], [1, 0], 'not yet');
  assert.equal(await step('2026-12-19T04:00:00Z'), true);
  assert.deepEqual([fake.added, fake.back], [1, 1]);
  assert.equal(lines.at(-1), 'Test notebook: no ink on the test pages after an hour, so 2 of 2 were taken back out. Opening the notebook again puts them back.');
  assert.equal(state.notebooks['nb']!.takenBackAt, '2026-12-19T04:00:00.000Z');
  assert.match(trialSummary(state), /\(taken back out of 1\); ink on none yet; not proven yet\.$/);

  // The tablet syncing the change is not the owner coming back; an opening from before is not either.
  fake.hash = 'h2';
  assert.equal(await step('2026-12-19T04:01:00Z'), false);
  fake.opened = '2026-12-19T03:30:00.000Z';
  assert.equal(await step('2026-12-19T04:02:00Z'), false);
  assert.deepEqual([fake.added, fake.back], [1, 1]);
  // The owner opens the notebook again: the pages go back in, and a tick now keeps them there.
  fake.opened = '2026-12-19T06:00:00.000Z';
  assert.equal(await step('2026-12-19T06:00:30Z'), true);
  assert.equal(lines.at(-1), 'Test notebook: opened again, 2 test pages added again (time 2 of 3).');
  fake.hash = 'h3'; fake.counts = new Map([['a', 1]]);
  await step('2026-12-19T06:05:00Z');
  await step('2026-12-19T09:00:00Z');
  assert.deepEqual([fake.added, fake.back], [2, 1]);
  assert.deepEqual(state.notebooks['nb']!.inked, ['plain']);

  // Without ink the pages go in three times at most.
  const again: TrialState = { notebooks: {} };
  const lines2: string[] = [];
  fake.added = 0; fake.back = 0; fake.counts = new Map(); fake.opened = undefined;
  let clock = Date.parse('2026-12-19T10:00:00Z');
  for (let round = 0; round < 6; round++) {
    await trialStep(tablet, again, new Date(clock), (l) => lines2.push(l)); // added, or added again
    clock += 61 * 60_000;
    await trialStep(tablet, again, new Date(clock), (l) => lines2.push(l)); // taken back out
    clock += 60_000;
    fake.opened = new Date(clock).toISOString(); // the owner opens it again
    clock += 60_000;
  }
  assert.deepEqual([fake.added, fake.back], [3, 3]);
});
