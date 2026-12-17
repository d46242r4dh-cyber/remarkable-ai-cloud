// Cloud bridge: the live bridge's TabletClient, served by the reMarkable cloud instead of the
// USB cable. Reads notebooks the tablet has synced, and adds each reply as a new PDF, which the
// tablet downloads at its next sync. Nothing is ever deleted, and a notebook is only changed
// when replies inside the notebook are switched on (appendTextPage adds one page to it).
//
// Uses rmapi-js (MIT, https://github.com/hafacc/rmapi), installed only where the cloud bridge runs.
import { displayRgb, isEraser, isHighlighter, ParagraphStyle, penTool, TextWidth } from 'rmapi-js';
import type { Client, ClientDocumentContent, DocumentRef, TypedRef } from 'rmapi-js';
import type { TabletClient, TabletEntry, TextParagraph } from '../live/usb.ts';
import { inkPdf, type InkPage, type InkStroke } from './strokesPdf.ts';

/** The reMarkable 2 screen, for a page with nothing drawn on it. */
const BLANK = { width: 1404, height: 1872 } as const;

/** What the cloud says about a notebook besides its name (for the status report). */
export interface NotebookDetails {
  readonly pages?: number;
  /** When the tablet last had it open (ISO time), and at which page (from 1). */
  readonly opened?: string;
  readonly openPage?: number;
}

export class CloudTablet implements TabletClient {
  private readonly client: Client;
  private refs = new Map<string, TypedRef>();
  private info = new Map<string, NotebookDetails>();

  constructor(client: Client) { this.client = client; }

  async listAll(): Promise<TabletEntry[]> {
    const listing = await this.client.listItemsWithContent();
    const refs = new Map<string, TypedRef>();
    const info = new Map<string, NotebookDetails>();
    const out: TabletEntry[] = [];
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
      out.push({ id: ref.id, name: m.name, kind, modified: m.lastModified.toISOString(), parent: m.parent === '' ? null : m.parent });
    }
    this.refs = refs;
    this.info = info;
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
      for (const p of pages.values()) (p as unknown as { [Symbol.dispose]?: () => void })[Symbol.dispose]?.();
    }
    return inkPdf(ink);
  }

  async uploadPdf(title: string, pdf: Uint8Array): Promise<void> {
    await this.client.createDocument(title, { kind: 'pdf', body: pdf });
  }

  /** Adds a typed page right after page `afterPage`, merged with anything the tablet wrote meanwhile. */
  async appendTextPage(id: string, afterPage: number, paragraphs: readonly TextParagraph[]): Promise<void> {
    await this.listAll(); // the newest reference: the tablet may have synced since the notebook was read
    const ref = this.refs.get(id);
    if (!ref || ref.kind !== 'document') throw new Error('notebook not found in the cloud');
    const doc = ref as DocumentRef;
    const content = await this.client.content(doc) as ClientDocumentContent;
    const order = content.pageOrder();
    const after = order[Math.min(afterPage, order.length) - 1];
    const pageId = content.addPage(after ? { after } : 'end');
    const page = this.client.blankPage(doc, pageId, 'RM110');
    try {
      const text = page.edit().textOrCreate('RM110');
      text.setWidth(TextWidth.Wide);
      const body = paragraphs.map((p) => p.text.replace(/\n/g, ' ')).join('\n');
      text.insert(0, body);
      let at = 0;
      for (const p of paragraphs) {
        const style = p.style === 'heading' ? ParagraphStyle.Heading : p.style === 'bold' ? ParagraphStyle.Bold : ParagraphStyle.Plain;
        text.setParagraphStyle(at, style);
        at += p.text.length + 1;
      }
      await this.client.batch().add(content).add(page).push('merge');
    } finally {
      (page as unknown as { [Symbol.dispose]?: () => void })[Symbol.dispose]?.();
    }
  }
}
