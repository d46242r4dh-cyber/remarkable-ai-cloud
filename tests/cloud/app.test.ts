// Cloud bridge commands, end to end against rmapi-js's simulated reMarkable cloud:
// pairing, a watching session that answers and hands over, restart from the saved state,
// cancellation, a refused pairing, and the status report. Those tests are skipped when rmapi-js
// is not installed; the ones that need no cloud always run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { askNewerRunWaiting, newerBridgeWaiting, redact, runCommand, AUTH_RETRY_MS, BRIDGE_RUN_TITLE, type AppDeps, type WorkflowRun } from '../../src/cloud/app.ts';
import { open } from '../../src/cloud/vault.ts';
import type { FoundCommand } from '../../src/live/reader.ts';
import type { LiveState } from '../../src/live/state.ts';

const KEY = 'test-gemini-key-long-enough';
const NOTEBOOK = 'Private Maths Notes';
const QUESTION = 'what is the secret of 2+2';

async function world(t: { skip: (why: string) => void }) {
  let rm: typeof import('rmapi-js');
  let testing: typeof import('rmapi-js/testing');
  let CloudTablet: typeof import('../../src/cloud/cloudTablet.ts').CloudTablet;
  try {
    rm = await import('rmapi-js');
    testing = await import('rmapi-js/testing');
    ({ CloudTablet } = await import('../../src/cloud/cloudTablet.ts'));
  } catch {
    t.skip('rmapi-js is not installed (npm install --no-save rmapi-js)');
    return null;
  }
  const page = rm.Page.blank('RM110');
  page.editAs('00000000-0000-4000-8000-000000000011').drawingLayer()
    .addStroke({ pen: rm.Pen.Fineliner, color: 0, points: new Float32Array([-300, 200, 0, 0, 2, 0.5, -100, 260, 0, 0, 2, 0.5]) });
  /** A new reMarkable account with one handwritten notebook. */
  const account = () => {
    const cloud = new testing.FakeCloud();
    const notebook = cloud.newItemId();
    cloud.seeding().notebook(notebook, NOTEBOOK, [{ id: cloud.newPageId(), rm: page.toBytes() }]).put();
    return { cloud, notebook };
  };

  const dir = mkdtempSync(join(tmpdir(), 'cloud-app-'));
  const w = {
    ...account(), dir,
    /** Signs the bridge's device out for good and starts over with another account (as pairing again does). */
    newAccount() { Object.assign(w, account()); },
    clock: Date.parse('2026-12-17T10:00:00Z'),
    settings: { GEMINI_API_KEY: KEY, BRIDGE_MINUTES: '2' } as Record<string, string>,
    lines: [] as string[],
    outputs: {} as Record<string, string>,
    reads: 0,
    found: [{ page: 1, kind: 'ANSWER', mode: 'answer', question: QUESTION, title: 'Secret sums', blocks: [{ type: 'paragraph', text: 'Four.' }] }] as FoundCommand[],
    stop: new AbortController(),
    /** The network between the bridge and the reMarkable cloud is down. */
    offline: false,
    /** A newer run of the workflow is waiting to take over. */
    newerRun: false,
    /** The cloud client is stuck: every listing fails at once, with something that is not a refusal. */
    stuck: false,
    /** Runs between two passes, with the number of waits so far (1 = after the first pass). */
    between: (async () => {}) as (waits: number) => Promise<void> | void,
    waits: 0,
    /** The tablet syncs new writing in the notebook. */
    tabletWrites() { w.cloud.metadataEdit(w.notebook)!.setLastModified(new Date(w.clock)).put(); },
    /** The cloud library, and the account as another program sees it (the tablet, for the tests). */
    rm,
    asTablet: () => new rm.Client(rm.DeviceToken.parse(w.cloud.deviceToken), { fetch: w.cloud.fetch, ...testing.testHosts(), name: 'tablet' }),
    blankPage: () => rm.Page.blank('RM110').toBytes(),
    replies: () => w.cloud.items().filter((i) => (w.cloud.metadata(i.id)?.name ?? '').startsWith('AI reply')),
    vault: () => open(readFileSync(join(dir, 'vault.bin')), KEY),
    state: () => JSON.parse(Buffer.from(w.vault().files['state.json']!, 'base64').toString('utf8')) as LiveState,
    run: (command: string) => runCommand(command, deps),
    dispose: () => rmSync(dir, { recursive: true, force: true }),
  };
  const deps: AppDeps = {
    env: (name) => w.settings[name] ?? '',
    say: (line) => w.lines.push(redact(line)),
    dir,
    register: async (code) => { if (code !== 'abcdefgh') throw new Error('wrong code'); return rm.DeviceToken.parse(w.cloud.deviceToken); },
    parseToken: (text) => rm.DeviceToken.parse(text),
    makeClient: (token) => w.stuck ? { listItemsWithContent: async () => { throw new Error('unreachable executed'); } } as unknown as InstanceType<typeof rm.Client> : new rm.Client(token, {
      fetch: ((...a: Parameters<typeof fetch>) => (w.offline ? Promise.reject(new TypeError('fetch failed')) : w.cloud.fetch(...a))) as typeof fetch,
      ...testing.testHosts(),
    }),
    makeReader: () => ({ name: 'fake', read: async () => { w.reads++; return w.found; } }),
    makeTablet: (client) => new CloudTablet(client),
    isAuthError: (e) => e instanceof rm.UnauthorizedError,
    get signal() { return w.stop.signal; },
    output: (name, value) => { w.outputs[name] = value; },
    newerRunWaiting: async () => w.newerRun,
    now: () => w.clock,
    sleep: async (ms) => { w.clock += ms; w.waits++; await w.between(w.waits); },
  };
  return w;
}

test('before pairing: a manual run fails with the instruction, a scheduled one ends quietly', async (t) => {
  const w = await world(t); if (!w) return;
  try {
    assert.equal(await w.run('run'), 1);
    assert.match(w.lines.at(-1)!, /Not connected yet/);
    w.settings.BRIDGE_EVENT = 'schedule';
    assert.equal(await w.run('run'), 0);
    delete w.settings.GEMINI_API_KEY;
    assert.equal(await w.run('run'), 1);
    assert.match(w.lines.at(-1)!, /GEMINI_API_KEY secret is missing/);
  } finally { w.dispose(); }
});

test('connect, then a session that sees new writing, answers it and hands over; the next run carries on', async (t) => {
  const w = await world(t); if (!w) return;
  try {
    w.settings.REMARKABLE_CODE = 'abc';
    assert.equal(await w.run('connect'), 1);
    assert.match(w.lines.at(-1)!, /Paste the 8-letter code/);
    w.settings.REMARKABLE_CODE = 'wrongone';
    assert.equal(await w.run('connect'), 1);
    assert.match(w.lines.at(-1)!, /did not accept the code \(wrong code\)/);
    w.settings.REMARKABLE_CODE = 'abcd efgh';
    assert.equal(await w.run('connect'), 0);
    assert.match(w.lines.at(-1)!, /Connected to the reMarkable cloud: 1 items visible/);
    // The saved connection is encrypted.
    assert.ok(!readFileSync(join(w.dir, 'vault.bin')).includes(Buffer.from(w.cloud.deviceToken)));
    assert.equal(w.vault().deviceToken, w.cloud.deviceToken);

    // The tablet syncs a question after the first check.
    w.between = (waits) => { if (waits === 1) w.tabletWrites(); };
    assert.equal(await w.run('run'), 0);
    assert.equal(w.reads, 1);
    assert.equal(w.replies().length, 1);
    assert.equal(w.outputs.chain, 'true');
    const log = w.lines.join('\n');
    assert.match(log, /Found 1 notebooks/);
    assert.match(log, /New writing seen in "…"/);
    assert.match(log, /Read "…": 1 command\(s\) seen, 1 new/);
    assert.match(log, /Answered "…" p1$/m);
    assert.match(log, /Done \(time\): \d+ checks, 0 failed checks, 1 notebook reads, 1 replies sent, 0 problems\./);
    // Nothing private in the log: no notebook name, question, or reply title.
    assert.ok(!log.includes(NOTEBOOK) && !log.includes('secret') && !log.includes('Secret sums'));
    // The change was read on the check right after it was seen (6 s later, not 20).
    assert.equal(w.state().handled[w.notebook]!.length, 1);

    // The next run starts from the saved state: no new baseline, nothing read or answered twice.
    w.lines.length = 0; w.outputs = {}; w.between = () => {};
    assert.equal(await w.run('run'), 0);
    assert.equal(w.reads, 1);
    assert.equal(w.replies().length, 1);
    assert.ok(!w.lines.join('\n').includes('Found 1 notebooks'));
    assert.equal(w.outputs.chain, 'true');

    // Status changes nothing and names no notebook.
    w.lines.length = 0;
    const before = w.cloud.rootHash;
    assert.equal(await w.run('status'), 0);
    assert.equal(w.cloud.rootHash, before);
    const status = w.lines.join('\n');
    assert.match(status, new RegExp(`Notebook ${w.notebook.slice(0, 4)}: 1 page\\(s\\), changed .*; read at this version; handled 1 \\(last ANSWER p1 answered `));
    assert.match(status, /Cloud: 1 notebooks, 2 items; newest other document changed 2026-/);
    assert.ok(!status.includes(NOTEBOOK));

    // The deeper check reads the newest documents file by file. It changes nothing and names nothing.
    w.lines.length = 0;
    assert.equal(await w.run('check'), 0);
    assert.equal(w.cloud.rootHash, before);
    const check = w.lines.join('\n');
    assert.match(check, /^Cloud: index format 4, .* 2 items, 0 lines that are not items, 0 items that cannot be read\.$/m);
    assert.match(check, /pdf: \d+ bytes, checksum [0-9a-f]{8}/);
    assert.match(check, /^Check done: no problems found in what the cloud holds\.$/m);
    assert.match(check, /Nothing was changed\.$/m);
    assert.ok(!check.includes(NOTEBOOK) && !check.includes('Secret sums'));

    // Repair has nothing to take back here: replies are PDFs until the tablet has proven itself.
    w.lines.length = 0;
    assert.equal(await w.run('repair'), 0);
    assert.equal(w.cloud.rootHash, before);
    assert.match(w.lines.join('\n'), /Removed 0 of 0 typed page\(s\) of the bridge\.|nothing to look at\./);
    w.clock += 60_000; w.tabletWrites();
    w.found = [{ ...w.found[0]!, question: 'another question' }];
    w.lines.length = 0; w.between = () => {};
    assert.equal(await w.run('run'), 0);
    assert.equal(w.replies().length, 2, 'the reply is a PDF');
    assert.match(w.lines.join('\n'), /Replies: separate PDF\./);
    assert.equal(w.vault().trial?.provenAt, undefined);
  } finally { w.dispose(); }
});

test('the trial: test pages go into the notebook named Bridge test, and ticks on pages B and D put replies into notebooks', async (t) => {
  const w = await world(t); if (!w) return;
  try {
    const { writerNumbers } = await import('../../src/cloud/typedPage.ts');
    w.settings.REMARKABLE_CODE = 'abcdefgh';
    assert.equal(await w.run('connect'), 0);
    assert.equal(await w.run('run'), 0);
    assert.ok(!w.lines.join('\n').includes('Test notebook'));

    // The owner makes the notebook for the test. It gets the six pages once, and the AI never reads it.
    const book = w.cloud.newItemId();
    w.cloud.seeding().notebook(book, ' bridge  Test', [{ id: w.cloud.newPageId(), rm: w.blankPage() }]).put();
    w.lines.length = 0;
    assert.equal(await w.run('run'), 0);
    assert.equal(w.lines.filter((l) => l === 'Test notebook: 6 test pages added (A, B, C, D, E, F).').length, 1);
    assert.equal(w.reads, 0);
    const pages = w.vault().trial!.notebooks[book]!.pages;
    assert.deepEqual(pages.map((p) => [p.kind, p.strokes > 0]), [['plain', false], ['reply', false], ['library', false], ['long', false], ['drawn', true], ['older', false]]);
    const tablet = w.asTablet();
    const bookRef = async () => [...(await tablet.listItems()).items].find((li) => li.item.id === book)!.item as import('rmapi-js').DocumentRef;
    const order = (await tablet.content(await bookRef()) as import('rmapi-js').ClientDocumentContent).pageOrder();
    assert.deepEqual(order.slice(1), pages.map((p) => p.id), 'after the owner\'s own page, in order');
    for (const p of pages) {
      const page = (await tablet.page(await bookRef(), p.id))!;
      assert.deepEqual(writerNumbers(page), [p.kind === 'library' ? 2 : 1], `page ${p.kind} is written under a tablet's writer number`);
      assert.equal(page.text() !== undefined, p.kind !== 'drawn');
      page[Symbol.dispose]();
    }
    assert.ok(w.cloud.isWhole(), 'every file the account names is stored');

    // The tablet draws on a page, as a tick does.
    const tick = async (kind: string) => {
      const page = (await tablet.page(await bookRef(), pages.find((p) => p.kind === kind)!.id))!;
      page.edit().drawingLayer().addStroke({ pen: w.rm.Pen.Fineliner2, color: 0, points: new Float32Array([-300, 200, 0, 16, 0, 200, -100, 260, 0, 16, 0, 200]) });
      await page.push('merge');
      page[Symbol.dispose]();
    };
    // A tick on page B alone is not the proof yet: a question is still answered with a PDF.
    await tick('reply');
    w.clock += 60_000; w.lines.length = 0; w.waits = 0;
    w.between = (waits) => { if (waits === 1) w.tabletWrites(); };
    assert.equal(await w.run('run'), 0);
    assert.match(w.lines.join('\n'), /^Test notebook: ink seen on test page\(s\) B\.$/m);
    assert.equal(w.vault().trial!.provenAt, undefined);
    assert.equal(w.replies().length, 1, 'the reply is a PDF');
    assert.equal(w.reads, 1, 'only the question was read');

    // Page D as well: from then on a reply is a page of the notebook it was asked in.
    await tick('long');
    w.clock += 60_000; w.lines.length = 0; w.waits = 0;
    w.found = [{ ...w.found[0]!, question: 'another question' }];
    assert.equal(await w.run('run'), 0);
    const log = w.lines.join('\n');
    assert.match(log, /^Test notebook: ink seen on test page\(s\) B, D\.$/m);
    assert.match(log, /^The tablet opens the pages the bridge writes: replies now go into the notebook they were asked in\.$/m);
    assert.match(w.vault().trial!.provenAt!, /^2026-12-17T/);
    assert.equal(w.replies().length, 1, 'no second PDF');
    const asked = [...(await tablet.listItems()).items].find((li) => li.item.id === w.notebook)!.item as import('rmapi-js').DocumentRef;
    const askedPages = (await tablet.content(asked) as import('rmapi-js').ClientDocumentContent).pageOrder();
    assert.equal(askedPages.length, 2);
    const reply = (await tablet.page(asked, askedPages[1]!))!;
    assert.deepEqual(writerNumbers(reply), [1]);
    assert.match(JSON.stringify(reply.text()), /AI reply/);
    reply[Symbol.dispose]();
    assert.ok(!log.includes(NOTEBOOK) && !/bridge\s+test/i.test(log), 'no notebook name in the log');

    // The status report says where the trial stands; the next run starts with replies inside notebooks.
    w.lines.length = 0;
    assert.equal(await w.run('status'), 0);
    assert.match(w.lines.join('\n'), /^Trial of pages inside notebooks: test pages added 2026-12-17T.* in 1 notebook\(s\); ink on page\(s\) B, D; proven 2026-12-17T/m);
    w.lines.length = 0; w.between = () => {};
    assert.equal(await w.run('run'), 0);
    assert.match(w.lines.join('\n'), /Replies: inside the notebook \(a separate PDF when there is a graph\)\./);

    // BRIDGE_REPLY=pdf keeps every reply a PDF, whatever the trial showed.
    w.settings.BRIDGE_REPLY = 'pdf';
    w.clock += 60_000; w.lines.length = 0; w.waits = 0;
    w.found = [{ ...w.found[0]!, page: 1, question: 'a third question' }];
    w.between = (waits) => { if (waits === 1) w.tabletWrites(); };
    assert.equal(await w.run('run'), 0);
    assert.match(w.lines.join('\n'), /Replies: separate PDF\./);
    assert.equal(w.replies().length, 2);
  } finally { w.dispose(); }
});

test('the trial: test pages nobody ticks are taken back out after an hour, come back when the notebook is opened, and repair removes them at once', async (t) => {
  const w = await world(t); if (!w) return;
  try {
    w.settings.REMARKABLE_CODE = 'abcdefgh';
    assert.equal(await w.run('connect'), 0);
    const book = w.cloud.newItemId();
    const first = w.cloud.newPageId();
    w.cloud.seeding().notebook(book, 'Bridge test', [{ id: first, rm: w.blankPage() }]).put();
    const tablet = w.asTablet();
    const entry = async () => [...(await tablet.listItems()).items].find((li) => li.item.id === book)!;
    const pageCount = async () => (await tablet.content((await entry()).item as import('rmapi-js').DocumentRef) as import('rmapi-js').ClientDocumentContent).pageOrder().length;
    assert.equal(await w.run('run'), 0);
    assert.equal(await pageCount(), 7);

    // The check counts them and changes nothing.
    w.lines.length = 0;
    const before = w.cloud.rootHash;
    assert.equal(await w.run('check'), 0);
    assert.equal(w.cloud.rootHash, before);
    assert.match(w.lines.join('\n'), new RegExp(`^Test notebook ${book.slice(0, 4)}: 6 test page\\(s\\) nobody else wrote on\\. Nothing was changed\\.$`, 'm'));

    // An hour later nobody has drawn on them: the bridge takes them back out, the owner's page stays.
    w.clock += 58 * 60_000; w.lines.length = 0;
    assert.equal(await w.run('run'), 0);
    assert.match(w.lines.join('\n'), /^Test notebook: no ink on the test pages after an hour, so 6 of 6 were taken back out\. Opening the notebook again puts them back\.$/m);
    assert.deepEqual((await tablet.content((await entry()).item as import('rmapi-js').DocumentRef) as import('rmapi-js').ClientDocumentContent).pageOrder(), [first]);
    assert.ok(w.cloud.isWhole());
    w.lines.length = 0;
    assert.equal(await w.run('run'), 0);
    assert.ok(!w.lines.join('\n').includes('Test notebook'), 'nothing more happens by itself');

    // The owner opens the notebook again: the pages come back.
    const li = await entry();
    await tablet.putMetadata(li.item, li.metadata.setLastOpened(new Date(w.clock)));
    w.clock += 60_000; w.lines.length = 0;
    assert.equal(await w.run('run'), 0);
    assert.match(w.lines.join('\n'), /^Test notebook: opened again, 6 test pages added again \(time 2 of 3\)\.$/m);
    assert.equal(await pageCount(), 7);

    // Repair takes them out at once.
    w.lines.length = 0;
    assert.equal(await w.run('repair'), 0);
    assert.match(w.lines.join('\n'), new RegExp(`^Test notebook ${book.slice(0, 4)}: 6 of 6 test page\\(s\\) taken back out\\.$`, 'm'));
    assert.equal(await pageCount(), 1);
    assert.ok(w.cloud.isWhole());
    assert.ok(!w.lines.join('\n').includes('Bridge test'));
  } finally { w.dispose(); }
});

test('quiet log: activity is counted, not printed', async (t) => {
  const w = await world(t); if (!w) return;
  try {
    w.settings.REMARKABLE_CODE = 'abcdefgh';
    await w.run('connect');
    w.settings.BRIDGE_LOG = 'quiet';
    w.lines.length = 0;
    w.between = (waits) => { if (waits === 1) w.tabletWrites(); };
    assert.equal(await w.run('run'), 0);
    const log = w.lines.join('\n');
    assert.equal(w.replies().length, 1);
    assert.ok(!/Answered|New writing|Read /.test(log));
    assert.match(log, /1 replies sent, 0 problems, \d+ activity lines not printed/);
  } finally { w.dispose(); }
});

test('a cancelled run stops at once, keeps what it did and does not ask for another run', async (t) => {
  const w = await world(t); if (!w) return;
  try {
    w.settings.REMARKABLE_CODE = 'abcdefgh';
    await w.run('connect');
    w.settings.BRIDGE_MINUTES = '340';
    // Cancelled during the wait right after the reply went out.
    w.between = (waits) => { if (waits === 1) w.tabletWrites(); if (w.replies().length === 1) w.stop.abort(); };
    assert.equal(await w.run('run'), 0);
    assert.match(w.lines.at(-1)!, /Done \(stopped\)/);
    assert.equal(w.outputs.chain, undefined);
    assert.equal(w.state().handled[w.notebook]!.length, 1);
    assert.ok(w.waits < 10, 'did not keep running');

    // The next run does not answer the same question again.
    w.stop = new AbortController(); w.between = () => {}; w.settings.BRIDGE_MINUTES = '1';
    assert.equal(await w.run('run'), 0);
    assert.equal(w.reads, 1);
    assert.equal(w.replies().length, 1);
  } finally { w.dispose(); }
});

test('a pairing the cloud refuses: the run fails once, scheduled runs then wait, pairing again clears it', async (t) => {
  const w = await world(t); if (!w) return;
  try {
    w.settings.REMARKABLE_CODE = 'abcdefgh';
    await w.run('connect');
    w.settings.BRIDGE_MINUTES = '340';
    w.cloud.revokeDevice();
    w.cloud.expireAllSessions();
    const started = w.clock;
    assert.equal(await w.run('run'), 1);
    assert.match(w.lines.join('\n'), /Done \(auth\)/);
    assert.match(w.lines.at(-1)!, /no longer accepts the saved pairing/);
    assert.equal(w.outputs.chain, undefined);
    assert.ok(w.clock - started < 10 * 60_000, 'gave up within minutes, not hours');
    assert.ok(w.vault().authFailedAt);
    assert.equal(w.vault().deviceToken, w.cloud.deviceToken, 'the pairing is kept in case the refusal was a mistake');

    // Scheduled runs wait without touching the cloud...
    w.settings.BRIDGE_EVENT = 'schedule';
    w.cloud.resetTraffic();
    w.lines.length = 0;
    assert.equal(await w.run('run'), 0);
    assert.match(w.lines.at(-1)!, /Waiting for a new pairing/);
    assert.equal(w.cloud.traffic().requests, 0);
    // ...until the retry time has passed.
    w.clock += AUTH_RETRY_MS + 1;
    assert.equal(await w.run('run'), 1);
    assert.ok(w.cloud.traffic().requests > 0);

    // Pairing again (a new device token) clears the mark, and the bridge works again.
    w.newAccount();
    assert.equal(await w.run('connect'), 0);
    assert.equal(w.vault().authFailedAt, undefined);
    assert.equal(w.vault().deviceToken, w.cloud.deviceToken);
    w.settings.BRIDGE_MINUTES = '1';
    assert.equal(await w.run('run'), 0);
  } finally { w.dispose(); }
});

test('a newer run waiting: this run saves, ends cleanly and leaves the next start to it', async (t) => {
  const w = await world(t); if (!w) return;
  try {
    w.settings.REMARKABLE_CODE = 'abcdefgh';
    await w.run('connect');
    w.settings.BRIDGE_MINUTES = '340';
    // A question is answered, and then somebody presses "Run workflow" again.
    w.between = (waits) => { if (waits === 1) w.tabletWrites(); if (w.replies().length === 1) w.newerRun = true; };
    assert.equal(await w.run('run'), 0);
    const log = w.lines.join('\n');
    assert.match(log, /Done \(handover\)/);
    assert.match(w.lines.at(-1)!, /A newer run is waiting/);
    assert.equal(w.outputs.chain, undefined, 'the waiting run takes over: no second start');
    assert.ok(w.waits < 12, 'ended within about a minute of the newer run appearing');
    assert.equal(w.state().handled[w.notebook]!.length, 1);

    // The run that takes over does not answer the same question again.
    w.newerRun = false; w.between = () => {}; w.settings.BRIDGE_MINUTES = '1';
    assert.equal(await w.run('run'), 0);
    assert.equal(w.reads, 1);
    assert.equal(w.replies().length, 1);
  } finally { w.dispose(); }
});

test('a run that never reaches the reMarkable cloud is shown as failed, and the next run still starts', async (t) => {
  const w = await world(t); if (!w) return;
  try {
    w.settings.REMARKABLE_CODE = 'abcdefgh';
    await w.run('connect');
    w.offline = true;
    w.lines.length = 0;
    assert.equal(await w.run('run'), 1);
    const log = w.lines.join('\n');
    assert.equal(log.match(/reMarkable cloud not reachable/g)?.length, 1, 'said once, not on every check');
    assert.match(log, /Done \(time\): 0 checks, \d+ failed checks/);
    assert.match(w.lines.at(-1)!, /No check reached the reMarkable cloud/);
    assert.equal(w.outputs.chain, 'true');
    assert.equal(w.vault().authFailedAt, undefined, 'a network problem is not a refused pairing');

    // Back online: the next run works and says nothing about failures.
    w.offline = false; w.lines.length = 0; w.outputs = {};
    assert.equal(await w.run('run'), 0);
    assert.match(w.lines.join('\n'), /0 failed checks/);
  } finally { w.dispose(); }
});

test('a bridge that stays stuck gives up after half an hour: the run fails and a fresh one starts', async (t) => {
  const w = await world(t); if (!w) return;
  try {
    w.settings.REMARKABLE_CODE = 'abcdefgh';
    await w.run('connect');
    w.settings.BRIDGE_MINUTES = '340';
    w.stuck = true;
    w.lines.length = 0;
    const started = w.clock;
    assert.equal(await w.run('run'), 1);
    assert.match(w.lines.join('\n'), /Every check has failed for 30 minutes: starting fresh\.\n.*Done \(restart\): 0 checks/);
    assert.equal(w.outputs.chain, 'true');
    assert.ok(w.clock - started < 35 * 60_000, 'after half an hour, not at the end of the run');
    assert.equal(w.vault().authFailedAt, undefined);
    assert.equal(w.vault().deviceToken, w.cloud.deviceToken, 'the pairing is kept');

    // The fresh run works again.
    w.stuck = false; w.outputs = {}; w.settings.BRIDGE_MINUTES = '1';
    assert.equal(await w.run('run'), 0);
    assert.equal(w.outputs.chain, 'true');
  } finally { w.dispose(); }
});

test('newer run waiting: only a newer, unfinished bridge run started by hand or by the run before counts', async () => {
  const run = (over: Partial<WorkflowRun>): WorkflowRun => ({ id: 200, status: 'pending', event: 'workflow_dispatch', display_title: BRIDGE_RUN_TITLE, ...over });
  assert.equal(newerBridgeWaiting([run({})], 100), true);
  assert.equal(newerBridgeWaiting([run({ status: 'queued' })], 100), true);
  assert.equal(newerBridgeWaiting([run({ status: 'completed' })], 100), false);
  assert.equal(newerBridgeWaiting([run({ id: 50 })], 100), false, 'an older run');
  assert.equal(newerBridgeWaiting([run({ id: 100 })], 100), false, 'this run itself');
  assert.equal(newerBridgeWaiting([run({ event: 'schedule', display_title: 'Check that the bridge is on' })], 100), false, 'a scheduled check');
  assert.equal(newerBridgeWaiting([run({ display_title: 'Status' })], 100), false, 'a status run');
  assert.equal(newerBridgeWaiting([run({ display_title: 'Pair with reMarkable' })], 100), false);
  assert.equal(newerBridgeWaiting([], 100), false);
  // The workflow gives its runs these names, and its own checks look for the same one.
  const workflow = readFileSync(new URL('../../.github/workflows/cloud-bridge.yml', import.meta.url), 'utf8');
  assert.match(workflow, new RegExp(`run-name:[^]*\\|\\| '${BRIDGE_RUN_TITLE}' \\}\\}`));
  assert.equal(workflow.match(new RegExp(`display_title == \\\\"${BRIDGE_RUN_TITLE}\\\\"`, 'g'))?.length, 2, 'the schedule check and the next-run step');
});

test('asking GitHub about a newer run: the right question, and no handover when GitHub does not answer well', async () => {
  const me = { api: 'http://github.test/api', repo: 'owner/name', workflow: 'cloud-bridge.yml', runId: 100, token: 'synthetic-token' };
  const calls: { url: string; headers: Record<string, string> }[] = [];
  let reply: () => Response = () => Response.json({ workflow_runs: [{ id: 101, status: 'pending', event: 'workflow_dispatch', display_title: BRIDGE_RUN_TITLE }] });
  const fakeFetch = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), headers: init?.headers as Record<string, string> });
    return reply();
  }) as typeof fetch;
  const never = new AbortController().signal;
  assert.equal(await askNewerRunWaiting(me, never, fakeFetch), true);
  assert.equal(calls[0]!.url, 'http://github.test/api/repos/owner/name/actions/workflows/cloud-bridge.yml/runs?per_page=20');
  assert.equal(calls[0]!.headers.authorization, 'Bearer synthetic-token');
  reply = () => Response.json({ workflow_runs: [{ id: 99, status: 'in_progress', event: 'workflow_dispatch', display_title: BRIDGE_RUN_TITLE }] });
  assert.equal(await askNewerRunWaiting(me, never, fakeFetch), false, 'only an older run');
  reply = () => Response.json({ message: 'Bad credentials' }, { status: 401 });
  assert.equal(await askNewerRunWaiting(me, never, fakeFetch), false, 'GitHub refuses: carry on');
  reply = () => Response.json({});
  assert.equal(await askNewerRunWaiting(me, never, fakeFetch), false, 'an answer without runs');
});

test('redact: quoted text and reply titles never reach the log', () => {
  assert.equal(redact('Answered "My Notes" p3: AI reply - p3 - Photosynthesis - 14.05'), 'Answered "…" p3');
  assert.equal(redact('Sent the exam key in "Bio": AI exam key - p2 - Cells - 09.10'), 'Sent the exam key in "…"');
  assert.equal(redact('Could not handle "Bio" (Gemini error HTTP 400: {"error":"bad"}); trying again in 1 min.'), 'Could not handle "…" (Gemini error HTTP 400: {"…":"…"}); trying again in 1 min.');
  assert.equal(redact('Upload of "AI reply - p1 - Topic - 10.00" failed (timeout); will retry.'), 'Upload of "…" failed (timeout); will retry.');
});
