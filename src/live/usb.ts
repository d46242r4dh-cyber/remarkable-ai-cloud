// Live bridge: a small client for the reMarkable USB web interface (http://10.11.99.1).
//
// Turn on "USB web interface" in the tablet's Storage settings and connect the cable.
// Only these requests are ever sent:
//   GET  /documents/            root listing (also makes the root the upload folder)
//   GET  /documents/<id>        folder listing
//   GET  /download/<id>/...     PDF export of one notebook
//   POST /upload                one new PDF (the tablet never overwrites; it adds a document)
// Nothing is deleted or changed on the tablet. Built on node:http only.

import http from 'node:http';

export const DEFAULT_BASE_URL = 'http://10.11.99.1';
const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const LIST_MAX_BYTES = 5 * 1024 * 1024;
const PDF_MAX_BYTES = 100 * 1024 * 1024;

export interface TabletEntry {
  readonly id: string;
  readonly name: string;
  readonly kind: 'folder' | 'notebook' | 'pdf' | 'epub' | 'other';
  /** Last change time as reported by the tablet (ISO string), or '' when absent. */
  readonly modified: string;
  readonly parent: string | null;
}

export interface TabletClient {
  listAll(signal?: AbortSignal): Promise<TabletEntry[]>;
  downloadPdf(id: string, signal?: AbortSignal): Promise<Uint8Array>;
  uploadPdf(title: string, pdf: Uint8Array, signal?: AbortSignal): Promise<void>;
  /**
   * Optional: add a typed page to the notebook, right after page `afterPage` (1-based).
   * Only the cloud bridge can do this; the USB interface cannot write into a notebook.
   */
  appendTextPage?(id: string, afterPage: number, paragraphs: readonly TextParagraph[], signal?: AbortSignal): Promise<void>;
}

export interface TextParagraph { readonly style: 'heading' | 'bold' | 'text'; readonly text: string }

export interface TabletOptions {
  readonly baseUrl?: string;
  readonly timeoutMs?: number;
  /** Folder depth to walk when listing (the root is depth 0). */
  readonly maxDepth?: number;
}

export class TabletError extends Error {
  readonly code: 'unreachable' | 'http' | 'too-large' | 'bad-response' | 'timeout';
  constructor(message: string, code: TabletError['code']) {
    super(message);
    this.code = code;
    this.name = 'TabletError';
  }
}

interface RawResponse { readonly status: number; readonly type: string; readonly body: Buffer }

function request(base: URL, method: 'GET' | 'POST', path: string, opts: {
  readonly headers?: Record<string, string>; readonly body?: Buffer; readonly maxBytes: number;
  readonly timeoutMs: number; readonly signal?: AbortSignal;
}): Promise<RawResponse> {
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: base.hostname, port: base.port === '' ? 80 : Number(base.port), method, path,
      headers: { ...(opts.headers ?? {}), ...(opts.body ? { 'content-length': String(opts.body.length) } : {}) },
      agent: false, signal: opts.signal,
    }, (res) => {
      const chunks: Buffer[] = [];
      let size = 0;
      res.on('data', (c: Buffer) => {
        size += c.length;
        if (size > opts.maxBytes) { req.destroy(new TabletError('response too large', 'too-large')); return; }
        chunks.push(c);
      });
      res.on('end', () => { clearTimeout(timer); resolve({ status: res.statusCode ?? 0, type: String(res.headers['content-type'] ?? ''), body: Buffer.concat(chunks) }); });
      res.on('error', (e) => { clearTimeout(timer); reject(e); });
    });
    const timer = setTimeout(() => req.destroy(new TabletError(`no answer from the tablet within ${opts.timeoutMs} ms`, 'timeout')), opts.timeoutMs);
    req.on('error', (e) => {
      clearTimeout(timer);
      reject(e instanceof TabletError ? e : new TabletError(`cannot reach the tablet (${(e as NodeJS.ErrnoException).code ?? e.name}). Is the USB cable in and the USB web interface on?`, 'unreachable'));
    });
    if (opts.body) req.write(opts.body);
    req.end();
  });
}

function kindOf(item: Record<string, unknown>): TabletEntry['kind'] {
  const type = item.Type ?? item.type;
  if (type === 'CollectionType') return 'folder';
  const ft = String(item.fileType ?? item.FileType ?? '').toLowerCase();
  if (ft === 'notebook' || ft === '') return 'notebook';
  if (ft === 'pdf') return 'pdf';
  if (ft === 'epub') return 'epub';
  return 'other';
}

export function parseListing(body: Buffer, parent: string | null): TabletEntry[] {
  let data: unknown;
  try { data = JSON.parse(body.toString('utf8')); } catch { throw new TabletError('tablet listing is not JSON', 'bad-response'); }
  if (!Array.isArray(data)) throw new TabletError('tablet listing is not a list', 'bad-response');
  const out: TabletEntry[] = [];
  for (const raw of data) {
    if (typeof raw !== 'object' || raw === null) continue;
    const item = raw as Record<string, unknown>;
    const id = String(item.ID ?? item.id ?? '');
    if (!ID_PATTERN.test(id)) continue;
    out.push({
      id,
      name: String(item.VissibleName ?? item.VisibleName ?? item.visibleName ?? ''),
      kind: kindOf(item),
      modified: String(item.ModifiedClient ?? item.modifiedClient ?? item.LastModified ?? ''),
      parent,
    });
  }
  return out;
}

/** Builds a multipart/form-data body with one PDF file field, as the tablet's web page sends it. */
export function multipartPdf(title: string, pdf: Uint8Array, boundary: string): Buffer {
  const safe = title.replace(/[^\w .,()-]/g, '').trim().slice(0, 120) || 'AI reply';
  return Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${safe}.pdf"\r\nContent-Type: application/pdf\r\n\r\n`),
    Buffer.from(pdf),
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
}

export function createTabletClient(options: TabletOptions = {}): TabletClient {
  const base = new URL(options.baseUrl ?? DEFAULT_BASE_URL);
  if (base.protocol !== 'http:') throw new TabletError('the tablet address must be http://', 'bad-response');
  const timeoutMs = options.timeoutMs ?? 30_000;
  const maxDepth = options.maxDepth ?? 4;
  const origin = `${base.protocol}//${base.host}`;
  const headers = { accept: '*/*', origin, referer: `${origin}/` };

  async function list(folder: string | null, signal?: AbortSignal): Promise<TabletEntry[]> {
    const path = folder === null ? '/documents/' : `/documents/${folder}`;
    const r = await request(base, 'GET', path, { headers, maxBytes: LIST_MAX_BYTES, timeoutMs, signal });
    if (r.status !== 200) throw new TabletError(`listing failed (HTTP ${r.status})`, 'http');
    return parseListing(r.body, folder);
  }

  return {
    async listAll(signal) {
      const all: TabletEntry[] = [];
      const queue: { id: string | null; depth: number }[] = [{ id: null, depth: 0 }];
      while (queue.length > 0) {
        const { id, depth } = queue.shift()!;
        for (const e of await list(id, signal)) {
          all.push(e);
          if (e.kind === 'folder' && depth < maxDepth) queue.push({ id: e.id, depth: depth + 1 });
        }
      }
      return all;
    },

    async downloadPdf(id, signal) {
      if (!ID_PATTERN.test(id)) throw new TabletError('bad document id', 'bad-response');
      // Firmware differs: the export path ends in "pdf" (remarkable.guide) and "placeholder" was seen on the owner's firmware.
      let last = 0;
      for (const tail of ['pdf', 'placeholder']) {
        const r = await request(base, 'GET', `/download/${id}/${tail}`, { headers: { ...headers, accept: 'application/pdf' }, maxBytes: PDF_MAX_BYTES, timeoutMs: Math.max(timeoutMs, 120_000), signal });
        last = r.status;
        if (r.status === 404) continue;
        if (r.status !== 200) throw new TabletError(`download failed (HTTP ${r.status})`, 'http');
        if (r.body.subarray(0, 5).toString('latin1') !== '%PDF-') throw new TabletError('download is not a PDF', 'bad-response');
        return new Uint8Array(r.body);
      }
      throw new TabletError(`download failed (HTTP ${last})`, 'http');
    },

    async uploadPdf(title, pdf, signal) {
      if (Buffer.from(pdf.subarray(0, 5)).toString('latin1') !== '%PDF-') throw new TabletError('refusing to upload something that is not a PDF', 'bad-response');
      // The tablet uploads into the folder its web page last listed: list the root first.
      await list(null, signal);
      const boundary = `----bridge${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`;
      const body = multipartPdf(title, pdf, boundary);
      const r = await request(base, 'POST', '/upload', {
        headers: { ...headers, 'content-type': `multipart/form-data; boundary=${boundary}` },
        body, maxBytes: LIST_MAX_BYTES, timeoutMs: Math.max(timeoutMs, 120_000), signal,
      });
      if (r.status < 200 || r.status >= 300) throw new TabletError(`upload failed (HTTP ${r.status})`, 'http');
    },
  };
}
