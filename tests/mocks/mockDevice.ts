// Mock tablet for cloud development (all agents). No network, no filesystem, synthetic data only.
import type { ChangeEvent, DeviceClient, FolderEntry, NotebookHandle, NotebookPage, SnapshotRef, Stroke, UploadRequest, UploadResult } from '../../src/contracts/index.ts';

export interface SyntheticNotebook {
  readonly name: string;                     // synthetic names only
  readonly folder: string | null;            // synthetic folder name, null = top level
  pages: (readonly Stroke[])[];
}

export interface MockDevice extends DeviceClient {
  /** Simulate handwriting: replace a page's strokes; the next pollChanges reports it. */
  write(notebook: string, pageIndex: number, strokes: readonly Stroke[]): void;
  readonly uploads: readonly UploadRequest[];
  /** Make the next call of a method fail (simulates an unplugged cable). */
  failNext(method: 'listFolder' | 'exportPages' | 'uploadPdf' | 'pollChanges'): void;
}

const handle = (s: string) => s as NotebookHandle;
const snap = (s: string) => s as SnapshotRef;

export function createMockDevice(notebooks: readonly SyntheticNotebook[]): MockDevice {
  const books = new Map(notebooks.map((n, i) => [`nb-${i + 1}`, { ...n, pages: n.pages.map((p) => [...p]), version: 1, seen: 1, snapshots: [] as string[], changed: new Set<number>() }]));
  const folders = [...new Set(notebooks.map((n) => n.folder).filter((f): f is string => f !== null))];
  const folderHandles = new Map(folders.map((f, i) => [`folder-${i + 1}`, f]));
  const uploads: UploadRequest[] = [];
  const keys = new Set<string>();
  const failing = new Set<string>();
  let counter = 0;

  function check(method: string, signal?: AbortSignal): void {
    signal?.throwIfAborted();
    if (failing.delete(method)) throw Object.assign(new Error('mock device unavailable'), { code: 'UNAVAILABLE' });
  }
  function book(h: string) {
    const b = books.get(h);
    if (b === undefined) throw Object.assign(new Error('unknown notebook'), { code: 'NOT_FOUND' });
    return b;
  }
  function snapshotOf(h: string): SnapshotRef {
    const b = book(h);
    const s = `snap-${h}-v${b.version}`;
    if (!b.snapshots.includes(s)) b.snapshots.push(s);
    return snap(s);
  }

  return {
    uploads,
    async listFolder(folder, signal) {
      check('listFolder', signal);
      const name = folder === null ? null : folderHandles.get(folder);
      if (folder !== null && name === undefined) throw Object.assign(new Error('unknown folder'), { code: 'NOT_FOUND' });
      const out: FolderEntry[] = [];
      if (folder === null) for (const [h, f] of folderHandles) out.push({ handle: handle(h), kind: 'folder', displayName: f });
      for (const [h, b] of books) if (b.folder === name) out.push({ handle: handle(h), kind: 'notebook', displayName: b.name });
      return out;
    },
    async exportPages(notebook, signal) {
      check('exportPages', signal);
      const b = book(notebook);
      const s = snapshotOf(notebook);
      return b.pages.map((strokes, pageIndex): NotebookPage => ({ snapshot: s, notebook, pageIndex, width: 1404, height: 1872, strokes }));
    },
    async uploadPdf(request, signal): Promise<UploadResult> {
      check('uploadPdf', signal);
      if (request.pdf.length < 8 || new TextDecoder().decode(request.pdf.subarray(0, 5)) !== '%PDF-') {
        throw Object.assign(new Error('not a PDF'), { code: 'INVALID_DOCUMENT' });
      }
      if (keys.has(request.requestKey)) return { status: 'already-present', requestKey: request.requestKey };
      keys.add(request.requestKey);
      uploads.push(request);
      return { status: 'uploaded', requestKey: request.requestKey };
    },
    async pollChanges(signal) {
      check('pollChanges', signal);
      const events: ChangeEvent[] = [];
      for (const [h, b] of books) {
        if (b.version === b.seen) continue;
        const previous = b.snapshots.length > 0 ? snap(b.snapshots[b.snapshots.length - 1]!) : null;
        events.push({ notebook: handle(h), snapshot: snapshotOf(h), previousSnapshot: previous, changedPages: [...b.changed].sort((x, y) => x - y), detectedAt: new Date(Date.UTC(2026, 0, 1, 0, 0, ++counter)).toISOString() });
        b.seen = b.version;
        b.changed.clear();
      }
      return events;
    },
    write(notebook, pageIndex, strokes) {
      const entry = [...books].find(([, b]) => b.name === notebook);
      if (entry === undefined) throw new Error('unknown synthetic notebook');
      const b = entry[1];
      while (b.pages.length <= pageIndex) b.pages.push([]);
      b.pages[pageIndex] = [...strokes];
      b.version++;
      b.changed.add(pageIndex);
    },
    failNext(method) { failing.add(method); },
  };
}

/** A synthetic straight-line stroke, handy for tests. */
export function line(x1: number, y1: number, x2: number, y2: number, steps = 8): Stroke {
  return { points: Array.from({ length: steps + 1 }, (_, i) => ({ x: x1 + ((x2 - x1) * i) / steps, y: y1 + ((y2 - y1) * i) / steps })) };
}
