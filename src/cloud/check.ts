// Cloud bridge: a read-only look at how the reMarkable cloud stores the newest documents, for
// finding out why a tablet refuses to sync or to show a page. It reads every file of each
// recently changed document (the cloud library checks each against its hash) and prints sizes,
// counts, checksums and the first letters of ids. Never a name, and never anything written on a page.
import { crc32 } from 'node:zlib';
import type { Client } from 'rmapi-js';

export interface CheckOptions {
  /** Documents changed within this many days are looked at file by file. */
  readonly days: number;
  /** At most this many documents, newest first. */
  readonly most: number;
  readonly now: number;
}

type Json = Record<string, unknown>;

const short = (id: unknown): string => String(id ?? '?').slice(0, 4);
const stamp = (v: unknown): string => {
  const t = v as { timestamp?: unknown; value?: unknown } | undefined;
  return t && typeof t === 'object' ? String(t.timestamp ?? '?') : '-';
};

/** What describePage finds in a page file. */
export interface PageDescription {
  /** Every block as type:oldest-version:version:length. */
  blocks: string[];
  /** The block types, in file order (5 = a stroke, 7 = the typed text). */
  types: number[];
  /** The author numbers of the page's author table, and each author's id as the file stores it (hex). */
  authors: number[];
  authorKeys: string[];
  problem?: string;
}

/** A page file's blocks and the authors its author table names. */
export function describePage(bytes: Uint8Array): PageDescription {
  const blocks: string[] = [];
  const types: number[] = [];
  const authors: number[] = [];
  const authorKeys: string[] = [];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 43));
  const found = (problem?: string): PageDescription => ({ blocks, types, authors, authorKeys, ...(problem ? { problem } : {}) });
  if (!head.startsWith('reMarkable .lines file, version=6')) return found(`not a version 6 page (${head.slice(0, 40).trim()})`);
  let at = 43;
  while (at < bytes.length) {
    if (at + 8 > bytes.length) return found(`cut off inside a block header at byte ${at}`);
    const length = view.getUint32(at, true);
    const type = bytes[at + 7]!;
    blocks.push(`${type}:${bytes[at + 5]}:${bytes[at + 6]}:${length}`);
    types.push(type);
    const body = at + 8;
    if (body + length > bytes.length) return found(`block at byte ${at} runs past the end of the file`);
    if (type === 9) {
      // The author table: a count, then per author a sub-block holding a 16-byte uuid and a 2-byte number.
      let p = body + 1;
      for (let i = 0; i < bytes[body]! && p + 24 <= body + length; i++) {
        const inner = view.getUint32(p + 1, true);
        authors.push(view.getUint16(p + 5 + inner - 2, true));
        authorKeys.push(Buffer.from(bytes.subarray(p + 6, p + 22)).toString('hex'));
        p += 5 + inner;
      }
    }
    at = body + length;
  }
  return found();
}

/** What a .content file says about its pages and authors (no names). */
export function describeContent(c: Json): string {
  const cp = (c.cPages ?? {}) as Json;
  const uuids = Array.isArray(cp.uuids) ? (cp.uuids as Json[]).map((u) => `${short(u.first)}=${String(u.second)}`) : [];
  const pages = Array.isArray(cp.pages) ? (cp.pages as Json[]).map((p) => {
    const known = new Set(['id', 'idx', 'template', 'deleted', 'modifed', 'scrollTime', 'verticalScroll', 'redir']);
    const extra = Object.keys(p).filter((k) => !known.has(k));
    const idx = p.idx as { value?: unknown } | undefined;
    const del = p.deleted as { value?: unknown } | undefined;
    return `${short(p.id)}(idx ${String(idx?.value ?? '?')} at ${stamp(p.idx)}, template at ${stamp(p.template)}`
      + `${p.deleted ? `, deleted ${String(del?.value)} at ${stamp(p.deleted)}` : ''}${extra.length ? `, also ${extra.join('+')}` : ''})`;
  }) : [];
  const last = cp.lastOpened as { value?: unknown } | undefined;
  return `type ${String(c.fileType ?? '?')}, format ${String(c.formatVersion ?? '?')}, pageCount ${String(c.pageCount ?? '?')}; `
    + `authors [${uuids.join(', ')}]; last opened page ${short(last?.value)} at ${stamp(cp.lastOpened)}; pages: ${pages.join(' ') || 'none listed'}`;
}

/** What a .metadata file says, without the name. */
export function describeMetadata(m: Json): string {
  const parent = m.parent === '' ? 'top' : m.parent === 'trash' ? 'trash' : `folder ${short(m.parent)}`;
  // Only fields whose values say nothing private: times, counters and flags. "source" can hold the
  // id of a file in the owner's cloud drive, so only whether it is set is shown.
  const shown = ['type', 'lastModified', 'lastOpened', 'lastOpenedPage', 'createdTime', 'new', 'deleted', 'pinned', 'version', 'modified', 'metadatamodified', 'synced'];
  const fields = shown.filter((k) => k in m).map((k) => `${k}=${String(m[k])}`);
  if ('source' in m) fields.push(`source=${m.source ? 'set' : 'none'}`);
  const other = Object.keys(m).filter((k) => !shown.includes(k) && k !== 'visibleName' && k !== 'parent' && k !== 'source');
  return `in ${parent}; ${fields.join(' ')}${other.length ? `; also ${other.join('+')}` : ''}`;
}

/** Prints the report. Returns how many problems it found. */
export async function checkAccount(client: Client, say: (line: string) => void, o: CheckOptions): Promise<number> {
  let problems = 0;
  const problem = (line: string) => { problems++; say(`PROBLEM: ${line}`); };
  const raw = client.raw();
  const root = await raw.root();
  const rootIndex = await raw.rootIndex(root.hash);
  const listing = await client.listItems();
  const unreadable = listing.unreadable();
  say(`Cloud: index format ${root.schemaVersion}, written ${root.generation} times, ${rootIndex.items().length} items, ${rootIndex.other().length} lines that are not items, ${unreadable.length} items that cannot be read.`);
  for (const [ref, error] of unreadable) problem(`item ${short(ref.id)} cannot be read (${error.name}).`);

  const since = o.now - o.days * 86_400_000;
  const recent = [...listing.items]
    .filter((li) => li.metadata.lastModified.getTime() >= since)
    .sort((a, b) => b.metadata.lastModified.getTime() - a.metadata.lastModified.getTime())
    .slice(0, o.most);
  say(`Looking at the ${recent.length} newest items changed in the last ${o.days} days, file by file.`);

  for (const li of recent) {
    const ref = li.item;
    const id = short(ref.id);
    try {
      const index = await raw.itemIndex(ref);
      const files = index.files();
      const entry = rootIndex.get(ref.id);
      const bytesListed = files.reduce((a, f) => a + f.size, 0n);
      const other = index.other().length;
      say(`Item ${id} (${ref.kind}), changed ${li.metadata.lastModified.toISOString()}: ${files.length} files, ${bytesListed} bytes${other ? `, ${other} other lines` : ''}.`);
      if (!entry) problem(`item ${id} is listed but the top index does not name it.`);
      else if (entry.hash !== ref.hash) say(`  (the item changed while it was being read)`);
      else if (entry.subfiles !== files.length + other || entry.size !== bytesListed) {
        problem(`item ${id}: the top index says ${entry.subfiles} files and ${entry.size} bytes, its own index has ${files.length + other} and ${bytesListed}.`);
      }
      for (const f of files) {
        const name = f.name.type === 'page' || f.name.type === 'pageMetadata' || f.name.type === 'highlights'
          ? `${f.name.type} ${short(f.name.page)}`
          : f.name.type === 'other' ? `other (${f.name.name.split('.').pop() ?? '?'})` : f.name.type;
        let bytes: Uint8Array;
        try {
          bytes = await raw.blob(f);
        } catch (e) {
          problem(`item ${id}, ${name}: the file cannot be read from the cloud (${(e as Error).name}: ${(e as Error).message.slice(0, 80)}).`);
          continue;
        }
        if (BigInt(bytes.length) !== f.size) problem(`item ${id}, ${name}: listed as ${f.size} bytes, is ${bytes.length}.`);
        const sum = (crc32(bytes) >>> 0).toString(16).padStart(8, '0');
        const base = `  ${name}: ${bytes.length} bytes, checksum ${sum}, stored as ${f.hash.slice(0, 8)}`;
        try {
          if (f.name.type === 'content') say(`${base}; ${describeContent(JSON.parse(new TextDecoder().decode(bytes)) as Json)}`);
          else if (f.name.type === 'metadata') say(`${base}; ${describeMetadata(JSON.parse(new TextDecoder().decode(bytes)) as Json)}`);
          else if (f.name.type === 'page') {
            const d = describePage(bytes);
            say(`${base}; authors [${d.authors.join(', ')}]; blocks ${d.blocks.join(' ')}`);
            if (d.problem) problem(`item ${id}, ${name}: ${d.problem}.`);
          } else say(base);
        } catch (e) {
          problem(`item ${id}, ${name}: cannot be understood (${(e as Error).name}).`);
        }
      }
    } catch (e) {
      problem(`item ${id}: its index cannot be read (${(e as Error).name}: ${(e as Error).message.slice(0, 80)}).`);
    }
  }
  say(problems ? `Check done: ${problems} problem(s).` : 'Check done: no problems found in what the cloud holds.');
  return problems;
}
