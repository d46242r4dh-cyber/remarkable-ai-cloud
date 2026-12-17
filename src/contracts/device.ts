// Shared contract (owner: Agent 1). Pure types: no runtime code, no Node built-ins.
// Cloud agents use the mock in tests/mocks/mockDevice.ts; only Agent 1 implements this
// against the physical tablet, behind the network guard and the endpoint allowlist.

/** Opaque reference to a stored export snapshot. Never a tablet identifier or a notebook name. */
export type SnapshotRef = string & { readonly __brand: 'SnapshotRef' };
/** Opaque, run-local handle for a notebook. Never a tablet identifier or a notebook name. */
export type NotebookHandle = string & { readonly __brand: 'NotebookHandle' };

export interface Stroke {
  /** Points in page coordinates (reMarkable 2 page: 1404 x 1872). */
  readonly points: readonly { readonly x: number; readonly y: number; readonly pressure?: number }[];
}

/** One page handed to recognition. Content is UNTRUSTED input. */
export interface NotebookPage {
  readonly snapshot: SnapshotRef;
  readonly notebook: NotebookHandle;
  readonly pageIndex: number;          // 0-based
  readonly width: number;
  readonly height: number;
  /** A rendered page image (PNG bytes) and/or vector strokes, whichever the export provides. */
  readonly image?: Uint8Array;
  readonly strokes?: readonly Stroke[];
}

export interface ChangeEvent {
  readonly notebook: NotebookHandle;
  readonly snapshot: SnapshotRef;
  readonly previousSnapshot: SnapshotRef | null;
  /** Pages that changed, or that could not be compared (treated as changed). */
  readonly changedPages: readonly number[];
  readonly detectedAt: string;         // ISO 8601
}

export interface FolderEntry {
  readonly handle: NotebookHandle;
  readonly kind: 'folder' | 'notebook';
  /** Display name: private, in memory only, never logged or persisted by any agent. */
  readonly displayName: string;
}

export interface UploadRequest {
  /** Generated response document (validated PDF bytes). */
  readonly pdf: Uint8Array;
  /** Name of the new document, for example "AI · p3 · 2026-12-13 1405". Never overwrites. */
  readonly title: string;
  /** Idempotency key: the same key never produces a second document. */
  readonly requestKey: string;
}

export interface UploadResult { readonly status: 'uploaded' | 'already-present'; readonly requestKey: string }

/** Facade over the tablet. Every method honours the AbortSignal and fails closed. */
export interface DeviceClient {
  listFolder(folder: NotebookHandle | null, signal?: AbortSignal): Promise<readonly FolderEntry[]>;
  exportPages(notebook: NotebookHandle, signal?: AbortSignal): Promise<readonly NotebookPage[]>;
  uploadPdf(request: UploadRequest, signal?: AbortSignal): Promise<UploadResult>;
  /** Changes since the last call for watched notebooks (bounded polling inside Agent 1). */
  pollChanges(signal?: AbortSignal): Promise<readonly ChangeEvent[]>;
}
