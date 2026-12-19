// Cloud bridge: takes back the typed reply pages an earlier version added inside notebooks.
// A tablet on software 3.30 cannot open those pages ("Unable to view page"), so each one is
// marked deleted in the notebook's page list, the way deleting a page on the tablet marks it.
// Only a page this bridge wrote alone, the old way, is touched: its author table names the
// bridge and nobody else, under a writer number of 128 or more (pages written since carry a
// tablet's number, see typedPage.ts, and are left alone), and it holds typed text and not a
// single stroke. Handwriting is never removed.
import { randomUUID } from 'node:crypto';
import type { Client, ClientDocumentContent, DocumentRef } from 'rmapi-js';
import { describePage } from './check.ts';

export interface RepairOptions {
  /** Notebooks changed within this many days are looked at. */
  readonly days: number;
  readonly now: number;
  /** Only report what would be removed. */
  readonly dry: boolean;
}

export interface RepairResult { readonly found: number; readonly removed: number; readonly notebooks: number }

/** The blocks a page with nothing but typed text is made of (7 is the text itself). */
const TYPED_ONLY = new Set([0, 1, 2, 4, 7, 9, 10, 13]);

const short = (id: string): string => id.slice(0, 4);

/** The id this client writes pages as, in the form a page's author table stores it (hex). */
export function ownAuthorKey(client: Client, anyDocument: DocumentRef): string {
  const page = client.blankPage(anyDocument, randomUUID(), 'RM110');
  try {
    page.edit().textOrCreate('RM110').insert(0, 'x');
    const key = describePage(page.toBytes()).authorKeys[0];
    if (!key) throw new Error('the cloud library did not name its author');
    return key;
  } finally {
    (page as unknown as { [Symbol.dispose]?: () => void })[Symbol.dispose]?.();
  }
}

/** Writer numbers from here up are the cloud library's own: no tablet numbers a writer that high. */
export const OLD_WAY_FROM = 128;

/** True for a page that holds typed text only and was written by `author` alone, the old way. */
export function isOwnTypedPage(bytes: Uint8Array, author: string): boolean {
  const d = describePage(bytes);
  return !d.problem && d.authorKeys.length === 1 && d.authorKeys[0] === author && (d.authors[0] ?? 0) >= OLD_WAY_FROM
    && d.types.includes(7) && d.types.every((t) => TYPED_ONLY.has(t));
}

/**
 * Takes the trial's test pages back out of one notebook (trial.ts): marks deleted every page
 * this client wrote alone, typed or drawn. A page anyone else wrote on stays, and so does the
 * notebook's last page. Returns how many such pages there were and how many went.
 */
export async function takeBackOwnPages(client: Client, ref: DocumentRef, dry: boolean): Promise<{ found: number; removed: number }> {
  const content = await client.content(ref) as ClientDocumentContent;
  const order = content.pageOrder();
  const files = (await client.raw().itemIndex(ref)).files();
  const mine = ownAuthorKey(client, ref);
  const own: string[] = [];
  for (const pid of order) {
    const file = files.find((f) => f.name.type === 'page' && f.name.page === pid);
    if (!file) continue; // a page nobody has written on has no file
    const d = describePage(await client.raw().blob(file));
    if (!d.problem && d.authorKeys.length === 1 && d.authorKeys[0] === mine) own.push(pid);
  }
  if (own.length === 0 || own.length === order.length || dry) return { found: own.length, removed: 0 };
  for (const pid of own) content.deletePage(pid);
  await content.push('merge');
  const after = (await client.content(content.item) as ClientDocumentContent).pageOrder();
  return { found: own.length, removed: own.filter((pid) => !after.includes(pid)).length };
}

/** Finds the bridge's own typed pages in recently changed notebooks and marks them deleted. */
export async function removeOwnTypedPages(client: Client, say: (line: string) => void, o: RepairOptions): Promise<RepairResult> {
  const raw = client.raw();
  const listing = await client.listItemsWithContent();
  const since = o.now - o.days * 86_400_000;
  const notebooks = [...listing.items].filter((li) => {
    const type = (li.content as { fileType?: string } | undefined)?.fileType ?? 'notebook';
    return li.item.kind === 'document' && (type === 'notebook' || type === '')
      && !li.metadata.deleted && li.metadata.parent !== 'trash' && li.metadata.lastModified.getTime() >= since;
  });
  let found = 0, removed = 0, changed = 0;
  const first = notebooks[0];
  if (!first) { say(`No notebook changed in the last ${o.days} days: nothing to look at.`); return { found, removed, notebooks: changed }; }
  const mine = ownAuthorKey(client, first.item as DocumentRef);

  for (const li of notebooks) {
    const ref = li.item as DocumentRef;
    const id = short(ref.id);
    try {
      const content = await client.content(ref) as ClientDocumentContent;
      const order = content.pageOrder();
      if (order.length < 2) continue; // a notebook always keeps at least one page
      const files = (await raw.itemIndex(ref)).files();
      const own: string[] = [];
      for (const pid of order) {
        const file = files.find((f) => f.name.type === 'page' && f.name.page === pid);
        if (!file) continue; // a page nobody has written on has no file
        if (isOwnTypedPage(await raw.blob(file), mine)) own.push(pid);
      }
      if (own.length === 0) continue;
      if (own.length === order.length) { say(`Notebook ${id}: every page is a typed page of the bridge; left as it is.`); continue; }
      found += own.length;
      const places = own.map((pid) => `page ${order.indexOf(pid) + 1} of ${order.length}`).join(', ');
      if (o.dry) { say(`Notebook ${id}: would remove the typed page the bridge added (${places}).`); continue; }
      for (const pid of own) content.deletePage(pid);
      await content.push('merge');
      const after = (await client.content(content.item) as ClientDocumentContent).pageOrder();
      const gone = own.filter((pid) => !after.includes(pid)).length;
      removed += gone;
      changed++;
      say(`Notebook ${id}: removed the typed page the bridge added (${places}); ${after.length} page(s) left${gone === own.length ? '' : ' (NOT all of them went: look again)'}.`);
    } catch (e) {
      say(`Could not repair notebook ${id} (${(e as Error).name}: ${(e as Error).message.slice(0, 100)}). Nothing was changed in it.`);
    }
  }
  say(o.dry
    ? `Found ${found} typed page(s) of the bridge in ${notebooks.length} notebooks changed in the last ${o.days} days. Nothing was changed.`
    : `Removed ${removed} of ${found} typed page(s) of the bridge.`);
  return { found, removed, notebooks: changed };
}
