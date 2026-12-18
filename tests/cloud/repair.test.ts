// Taking back the typed reply pages an earlier version of the bridge added inside notebooks:
// only a page the bridge wrote alone and that holds nothing but typed text is removed.
// Runs against rmapi-js's simulated cloud; skipped when rmapi-js is not installed.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const TABLET = '00000000-0000-4000-8000-000000000011';
const POINTS = [-300, 200, 0, 0, 2, 0.5, -100, 260, 0, 0, 2, 0.5];

test('repair removes the typed pages the bridge added and nothing else', async (t) => {
  let rm: typeof import('rmapi-js');
  let testing: typeof import('rmapi-js/testing');
  let CloudTablet: typeof import('../../src/cloud/cloudTablet.ts').CloudTablet;
  let repair: typeof import('../../src/cloud/repair.ts');
  try {
    rm = await import('rmapi-js');
    testing = await import('rmapi-js/testing');
    ({ CloudTablet } = await import('../../src/cloud/cloudTablet.ts'));
    repair = await import('../../src/cloud/repair.ts');
  } catch {
    t.skip('rmapi-js is not installed (npm install --no-save rmapi-js)');
    return;
  }
  const handwritten = () => {
    const page = rm.Page.blank('RM110');
    page.editAs(TABLET).drawingLayer().addStroke({ pen: rm.Pen.Fineliner, color: 0, points: new Float32Array(POINTS) });
    return page.toBytes();
  };
  const typedOnTablet = () => {
    const page = rm.Page.blank('RM110');
    page.editAs(TABLET).textOrCreate('RM110').insert(0, 'typed on the tablet');
    return page.toBytes();
  };
  const cloud = new testing.FakeCloud();
  // A: a question page, and (soon) the bridge's typed reply. B: the owner's own typed page and a
  // handwritten one. C: the bridge's typed reply, on which the owner then wrote.
  const [a, b, c] = [cloud.newItemId(), cloud.newItemId(), cloud.newItemId()];
  const aPage = cloud.newPageId();
  const seeding = cloud.seeding();
  seeding.notebook(a, 'Question one', [{ id: aPage, rm: handwritten() }]);
  seeding.notebook(b, 'Typed by me', [{ id: cloud.newPageId(), rm: typedOnTablet() }, { id: cloud.newPageId(), rm: handwritten() }]);
  seeding.notebook(c, 'Question two', [{ id: cloud.newPageId(), rm: handwritten() }]);
  seeding.put();

  const client = new rm.Client(rm.DeviceToken.parse(cloud.deviceToken), { fetch: cloud.fetch, ...testing.testHosts() });
  const tablet = new CloudTablet(client);
  await tablet.listAll();
  await tablet.appendTextPage(a, 1, [{ text: 'AI reply', style: 'heading' }, { text: 'x = 2', style: 'plain' }]);
  await tablet.appendTextPage(c, 1, [{ text: 'AI reply', style: 'heading' }]);
  // The owner writes on the bridge's page in C, as the tablet would sync it.
  const cReply = cloud.fileNames(c).filter((n) => n.endsWith('.rm')).find((n) => !repair.isOwnTypedPage(cloud.file(c, n)!, 'none') && rm.Page.parse(cloud.file(c, n)!).text() !== undefined)!;
  const drawnOn = rm.Page.parse(cloud.file(c, cReply)!);
  drawnOn.editAs(TABLET).drawingLayer().addStroke({ pen: rm.Pen.Fineliner, color: 0, points: new Float32Array(POINTS) });
  cloud.writeFile(c, cReply, drawnOn.toBytes());

  const pagesOf = async (id: string) => {
    const ref = [...(await client.listItems()).items].find((li) => li.item.id === id)!.item as import('rmapi-js').DocumentRef;
    return (await client.content(ref) as import('rmapi-js').ClientDocumentContent).pageOrder();
  };
  const everything = { days: 30_000, now: Date.now() };
  const lines: string[] = [];
  const say = (l: string) => lines.push(l);

  // Looking only: one page found, nothing changed.
  const before = cloud.rootHash;
  assert.deepEqual(await repair.removeOwnTypedPages(client, say, { ...everything, dry: true }), { found: 1, removed: 0, notebooks: 0 });
  assert.equal(cloud.rootHash, before);
  assert.match(lines.join('\n'), new RegExp(`^Notebook ${a.slice(0, 4)}: would remove the typed page the bridge added \\(page 2 of 2\\)\\.$`, 'm'));
  assert.ok(!/Question|Typed by me/.test(lines.join('\n')), 'no names in the report');

  // For real: the reply page in A goes, the question page stays, B and C are untouched.
  lines.length = 0;
  const bBefore = cloud.item(b)!, cBefore = cloud.item(c)!;
  assert.deepEqual(await repair.removeOwnTypedPages(client, say, { ...everything, dry: false }), { found: 1, removed: 1, notebooks: 1 });
  assert.deepEqual(await pagesOf(a), [aPage]);
  assert.equal((await pagesOf(b)).length, 2);
  assert.equal((await pagesOf(c)).length, 2);
  assert.deepEqual(cloud.item(b), bBefore);
  assert.deepEqual(cloud.item(c), cBefore);
  assert.match(lines.join('\n'), new RegExp(`^Notebook ${a.slice(0, 4)}: removed the typed page the bridge added \\(page 2 of 2\\); 1 page\\(s\\) left\\.$`, 'm'));
  assert.match(lines.join('\n'), /^Removed 1 of 1 typed page\(s\) of the bridge\.$/m);
  // The handwriting is still there.
  const ref = [...(await client.listItems()).items].find((li) => li.item.id === a)!.item as import('rmapi-js').DocumentRef;
  const first = (await client.page(ref, aPage))!;
  assert.equal(first.layers().flatMap((l) => l.strokes()).length, 1);
  first[Symbol.dispose]();
  assert.ok(cloud.isWhole(), 'every file the account names is stored');

  // A second run finds nothing left to do.
  lines.length = 0;
  assert.deepEqual(await repair.removeOwnTypedPages(client, say, { ...everything, dry: false }), { found: 0, removed: 0, notebooks: 0 });
});
