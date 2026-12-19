// Cloud bridge: the live bridge's TabletClient, served by the reMarkable cloud instead of the
// USB cable. Reads notebooks the tablet has synced, and adds each reply as a new PDF, which the
// tablet downloads at its next sync. Nothing is ever deleted. A notebook is only changed when
// replies inside the notebook are on (appendTextPage adds one page to it), and the notebook
// the owner names "Bridge test" gets the test pages of the trial (trial.ts).
//
// Uses rmapi-js (MIT, https://github.com/hafacc/rmapi), installed only where the cloud bridge runs.
import { displayRgb, isEraser, isHighlighter, penTool } from 'rmapi-js';
import type { Client, ClientDocumentContent, ClientPage, DocumentRef, Page, PageEditor, TypedRef } from 'rmapi-js';
import type { TabletClient, TabletEntry, TextParagraph } from '../live/usb.ts';
import { inkPdf, type InkPage, type InkStroke } from './strokesPdf.ts';
import { asTabletPage, MODEL, typeParagraphs, type TabletPageOptions } from './typedPage.ts';
import { isTrialName, type TrialNotebook, type TrialPageRecord, type TrialTablet } from './trial.ts';
import { takeBackOwnPages } from './repair.ts';
import { TRIAL_PAGES } from './trialPages.ts';

const dispose = (held: unknown): void => { (held as { [Symbol.dispose]?: () => void })[Symbol.dispose]?.(); };

/** The reMarkable 2 screen, for a page with nothing drawn on it. */
const BLANK = { width: 1404, height: 1872 } as const;

/** What the cloud says about a notebook besides its name (for the status report). */
export interface NotebookDetails {
  readonly pages?: number;
  /** When the tablet last had it open (ISO time), and at which page (from 1). */
  readonly opened?: string;
  readonly openPage?: number;
}

export class CloudTablet implements TabletClient, TrialTablet {
  private readonly client: Client;
  private refs = new Map<string, TypedRef>();
  private info = new Map<string, NotebookDetails>();
  private trials: TrialNotebook[] = [];

  constructor(client: Client) { this.client = client; }

  async listAll(): Promise<TabletEntry[]> {
    const listing = await this.client.listItemsWithContent();
    const refs = new Map<string, TypedRef>();
    const info = new Map<string, NotebookDetails>();
    const out: TabletEntry[] = [];
    const trials: TrialNotebook[] = [];
    for (const li of listing.items) {
      const m = li.metadata;
      if (m.deleted || m.parent === 'trash') continue;
      const ref = li.item;
      let kind: TabletEntry['kind'] = 'other';
      if (ref.kind === 'folder') kind = 'folder';
      else if (ref.kind === 'document') {
        const type = (li.content as { fileType?: string } | undefined)?.fileType ?? 'notebook';
        kind = type === 'notebook' || type === '' ? 'notebook' : type === 'pdf' ? 'pdf' : type === 'epub' ? 'epub' : 'other';
      }
      refs.set(ref.id, ref);
      if (kind === 'notebook') {
        let pages: number | undefined;
        try { pages = (li.content as unknown as { pageOrder(): string[] }).pageOrder().length; } catch { /* a notebook whose page list cannot be read */ }
        const opened = m.lastOpened;
        const openPage = m.lastOpenedPage;
        info.set(ref.id, {
          ...(pages !== undefined ? { pages } : {}),
          ...(opened && opened.getTime() > 0 ? { opened: opened.toISOString() } : {}),
          ...(openPage !== undefined ? { openPage: openPage + 1 } : {}),
        });
      }
      // The notebook for the trial is not the live bridge's to read or answer.
      if (kind === 'notebook' && isTrialName(m.name)) {
        const opened = info.get(ref.id)?.opened;
        trials.push({ id: ref.id, hash: ref.hash, ...(opened ? { opened } : {}) });
        continue;
      }
      out.push({ id: ref.id, name: m.name, kind, modified: m.lastModified.toISOString(), parent: m.parent === '' ? null : m.parent });
    }
    this.refs = refs;
    this.info = info;
    this.trials = trials;
    return out;
  }

  /** A notebook's details as of the last listing (for the status report). */
  details(id: string): NotebookDetails { return this.info.get(id) ?? {}; }

  /** Draws the notebook's pages from their strokes into a PDF. */
  async downloadPdf(id: string): Promise<Uint8Array> {
    let ref = this.refs.get(id);
    if (!ref) { await this.listAll(); ref = this.refs.get(id); }
    if (!ref || ref.kind !== 'document') throw new Error('notebook not found in the cloud');
    const doc = ref as DocumentRef;
    const content = await this.client.content(doc) as ClientDocumentContent;
    const orientation = content.orientation;
    const order = content.pageOrder();
    const pages = await this.client.allPages(doc);
    const ink: InkPage[] = [];
    try {
      for (const pid of order) {
        const page = pages.get(pid);
        if (!page) { ink.push({ ...BLANK, strokes: [] }); continue; }
        const size = page.geometry().size(orientation);
        const frame = page.frame(orientation, 'notebook');
        const strokes: InkStroke[] = [];
        if (frame) {
          for (const layer of page.layers()) {
            if (!layer.visible) continue;
            for (const st of layer.strokes()) {
              if (st.erased) continue;
              const tool = penTool(st.pen);
              if (tool !== undefined && isEraser(tool)) continue;
              const pts = st.points();
              if (pts.length === 0) continue;
              const width = pts.reduce((a, p) => a + frame.width(p.width), 0) / pts.length;
              strokes.push({
                points: pts.map((p) => frame.point(p.x, p.y)),
                width,
                rgb: displayRgb(st.color),
                highlight: tool !== undefined && isHighlighter(tool),
              });
            }
          }
        }
        ink.push({ width: size.width, height: Math.max(size.height, size.pageHeight), strokes });
      }
    } finally {
      for (const p of pages.values()) dispose(p);
    }
    return inkPdf(ink);
  }

  async uploadPdf(title: string, pdf: Uint8Array): Promise<void> {
    await this.client.createDocument(title, { kind: 'pdf', body: pdf });
  }

  /** Adds a typed page right after page `afterPage`, merged with anything the tablet wrote meanwhile. */
  async appendTextPage(id: string, afterPage: number, paragraphs: readonly TextParagraph[]): Promise<void> {
    await this.listAll(); // the newest reference: the tablet may have synced since the notebook was read
    const doc = this.document(id);
    const content = await this.client.content(doc) as ClientDocumentContent;
    const order = content.pageOrder();
    const after = order[Math.min(afterPage, order.length) - 1];
    const pageId = content.addPage(after ? { after } : 'end');
    const page = this.client.adopt(doc, pageId, this.newPage(doc, pageId, (editor) => ({ text: typeParagraphs(editor, paragraphs) })));
    try {
      await this.client.batch().add(content).add(page).push('merge');
    } finally {
      dispose(page);
    }
  }

  trialNotebooks(): readonly TrialNotebook[] { return this.trials; }

  /** Takes back out the test pages nobody else wrote on (dry: only counts them). */
  async takeBackTrialPages(id: string, dry = false): Promise<{ found: number; removed: number }> {
    return takeBackOwnPages(this.client, this.document(id), dry);
  }

  /** Adds the trial's test pages at the end of a notebook the owner made for them, in one write. */
  async addTrialPages(id: string): Promise<TrialPageRecord[]> {
    const doc = this.document(id);
    const content = await this.client.content(doc) as ClientDocumentContent;
    const held: ClientPage[] = [];
    const records: TrialPageRecord[] = [];
    try {
      for (const spec of TRIAL_PAGES) {
        const pageId = content.addPage('end');
        const page = this.newPage(doc, pageId, spec.write);
        records.push({ id: pageId, kind: spec.kind, strokes: countStrokes(page) });
        held.push(this.client.adopt(doc, pageId, page));
      }
      const batch = this.client.batch().add(content);
      for (const page of held) batch.add(page);
      await batch.push('merge');
    } finally {
      for (const page of held) dispose(page);
    }
    return records;
  }

  async strokeCounts(id: string, pages: readonly string[]): Promise<Map<string, number>> {
    const doc = this.document(id);
    const out = new Map<string, number>();
    for (const pid of pages) {
      const page = await this.client.page(doc, pid);
      if (!page) continue;
      try { out.set(pid, countStrokes(page)); } finally { dispose(page); }
    }
    return out;
  }

  /** The document as of the last listing. */
  private document(id: string): DocumentRef {
    const ref = this.refs.get(id);
    if (!ref || ref.kind !== 'document') throw new Error('notebook not found in the cloud');
    return ref as DocumentRef;
  }

  /**
   * A new page of a document: written with the library as this client, then finished the way a
   * tablet writes its own pages (typedPage.ts explains why).
   */
  private newPage(doc: DocumentRef, pageId: string, write: (editor: PageEditor) => TabletPageOptions): Page {
    const draft = this.client.blankPage(doc, pageId, MODEL);
    try {
      return asTabletPage(draft, write(draft.edit()));
    } finally {
      dispose(draft);
    }
  }
}

/** The lines on a page that are not erased. */
function countStrokes(page: { layers(): readonly { strokes(): readonly { erased: boolean }[] }[] }): number {
  return page.layers().reduce((n, layer) => n + layer.strokes().filter((st) => !st.erased).length, 0);
}
