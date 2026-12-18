// The read-only check of what the cloud holds: what it prints about a page, a .content and a
// .metadata file (never a name), and a run against rmapi-js's simulated cloud, whole and with
// a file that cannot be read. The cloud part is skipped when rmapi-js is not installed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkAccount, describeContent, describeMetadata, describePage } from '../../src/cloud/check.ts';

const HEADER = 'reMarkable .lines file, version=6          ';

/** A page file: the header, an author table naming one author, and one more block. */
function pageBytes(author: number, cut = 0): Uint8Array {
  const uuid = Array.from({ length: 16 }, (_, i) => i + 1);
  const table = [1, 0x0c, 19, 0, 0, 0, 16, ...uuid, author & 0xff, author >> 8];
  const other = [0x1f, 1, 1, 0x21, 1];
  const block = (type: number, body: number[]) => [body.length, 0, 0, 0, 0, 1, 1, type, ...body];
  const all = [...new TextEncoder().encode(HEADER), ...block(9, table), ...block(0, other)];
  return new Uint8Array(all.slice(0, all.length - cut));
}

test('a page is described by its blocks and author numbers', () => {
  assert.deepEqual(describePage(pageBytes(187)), { blocks: ['9:1:1:25', '0:1:1:5'], authors: [187] });
  assert.deepEqual(describePage(pageBytes(300)).authors, [300]);
  assert.match(describePage(pageBytes(1, 2)).problem ?? '', /runs past the end/);
  assert.match(describePage(new TextEncoder().encode('reMarkable .lines file, version=5          ')).problem ?? '', /not a version 6 page/);
});

test('a .content and a .metadata are described without names', () => {
  const content = describeContent({
    fileType: 'notebook', formatVersion: 2, pageCount: 2,
    cPages: {
      lastOpened: { timestamp: '1:1', value: 'cccccccc-0000-4000-8000-000000000001' },
      pages: [
        { id: 'cccccccc-0000-4000-8000-000000000001', idx: { timestamp: '1:2', value: 'ba' }, template: { timestamp: '1:1', value: 'Blank' } },
        { id: 'dddddddd-0000-4000-8000-000000000002', idx: { timestamp: '187:3', value: 'bb' }, template: { timestamp: '187:3', value: 'Blank' }, deleted: { timestamp: '1:9', value: 1 }, surprise: 1 },
      ],
      uuids: [{ first: 'eeeeeeee-0000-4000-8000-000000000003', second: 187 }, { first: 'ffffffff-0000-4000-8000-000000000004', second: 1 }],
    },
  });
  assert.match(content, /type notebook, format 2, pageCount 2; authors \[eeee=187, ffff=1\]; last opened page cccc at 1:1/);
  assert.match(content, /cccc\(idx ba at 1:2, template at 1:1\) dddd\(idx bb at 187:3, template at 187:3, deleted 1 at 1:9, also surprise\)/);

  const metadata = describeMetadata({ visibleName: 'Private Maths Notes', parent: '', type: 'DocumentType', lastModified: '1797556768270', pinned: false, version: 1, tagsOfMine: [], source: 'com.example.drive.private-file-id' });
  assert.equal(metadata, 'in top; type=DocumentType lastModified=1797556768270 pinned=false version=1 source=set; also tagsOfMine');
  assert.match(describeMetadata({ parent: '', source: '' }), /source=none$/);
  assert.match(describeMetadata({ parent: 'trash' }), /^in trash/);
  assert.match(describeMetadata({ parent: 'abcdef12-0000-4000-8000-000000000005' }), /^in folder abcd/);
});

test('the check reads every file of the newest documents and reports one that cannot be read', async (t) => {
  let rm: typeof import('rmapi-js');
  let testing: typeof import('rmapi-js/testing');
  let CloudTablet: typeof import('../../src/cloud/cloudTablet.ts').CloudTablet;
  try {
    rm = await import('rmapi-js');
    testing = await import('rmapi-js/testing');
    ({ CloudTablet } = await import('../../src/cloud/cloudTablet.ts'));
  } catch {
    t.skip('rmapi-js is not installed (npm install --no-save rmapi-js)');
    return;
  }
  const cloud = new testing.FakeCloud();
  const notebook = cloud.newItemId();
  const firstPage = cloud.newPageId();
  cloud.seeding().notebook(notebook, 'Private Maths Notes', [{ id: firstPage, rm: rm.Page.blank('RM110').toBytes() }]).put();
  const client = new rm.Client(rm.DeviceToken.parse(cloud.deviceToken), { fetch: cloud.fetch, ...testing.testHosts() });
  const tablet = new CloudTablet(client);
  await tablet.listAll();
  await tablet.appendTextPage(notebook, 1, [{ text: 'Private answer', style: 'heading' }]);
  await tablet.uploadPdf('Private reply title', new TextEncoder().encode('%PDF-1.4\n%%EOF\n'));

  const lines: string[] = [];
  const before = cloud.rootHash;
  assert.equal(await checkAccount(client, (l) => lines.push(l), { days: 3, most: 16, now: Date.now() }), 0);
  assert.equal(cloud.rootHash, before, 'the check changes nothing');
  const report = lines.join('\n');
  assert.match(report, /^Cloud: index format 4, written \d+ times, 2 items, 0 lines that are not items, 0 items that cannot be read\.$/m);
  assert.match(report, new RegExp(`^Item ${notebook.slice(0, 4)} \\(document\\), changed 20.*: 4 files, \\d+ bytes\\.$`, 'm'));
  assert.match(report, /content: \d+ bytes, checksum [0-9a-f]{8}, stored as [0-9a-f]{8}; type notebook, format 2, pageCount 2; authors \[/);
  assert.match(report, /page [0-9a-f]{4}: \d+ bytes, checksum [0-9a-f]{8}, stored as [0-9a-f]{8}; authors \[\d+\]; blocks 9:1:1:25 /);
  assert.match(report, /pdf: 15 bytes/);
  assert.match(report, /^Check done: no problems found in what the cloud holds\.$/m);
  assert.ok(!/Private/.test(report), 'no name, title or text in the report');

  // One file of the notebook cannot be read from the cloud any more.
  const added = cloud.fileNames(notebook).find((n) => n.endsWith('.rm') && !n.includes(firstPage))!;
  const listing = await client.listItems();
  const ref = [...listing.items].find((li) => li.item.id === notebook)!.item;
  const file = (await client.raw().itemIndex(ref)).files().find((f) => f.name.type === 'page' && added.includes(f.name.page))!;
  cloud.refuseReadsOf(file.hash);
  client.raw().clearCache();
  lines.length = 0;
  assert.equal(await checkAccount(client, (l) => lines.push(l), { days: 3, most: 16, now: Date.now() }), 1);
  assert.match(lines.join('\n'), new RegExp(`^PROBLEM: item ${notebook.slice(0, 4)}, page ${file.name.type === 'page' ? file.name.page.slice(0, 4) : ''}: the file cannot be read from the cloud`, 'm'));
  assert.match(lines.join('\n'), /^Check done: 1 problem\(s\)\.$/m);
});
