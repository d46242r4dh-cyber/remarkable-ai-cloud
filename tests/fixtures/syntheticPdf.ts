// Synthetic PDF byte fixtures (Stage 1C-5). Small, generated, contain no real
// content. They are structurally minimal PDFs for the basic format checks only;
// nothing here is rendered or opened.

import type { IncomingMessage, ServerResponse } from 'node:http';

export interface SyntheticPdfOptions {
  readonly version?: string;
  /** Approximate number of padding bytes (comment lines) before the cross-reference data. */
  readonly padBytes?: number;
  /** Use a cross-reference stream object instead of an xref table. */
  readonly xrefStream?: boolean;
  /** Bytes after %%EOF (default "\n"). */
  readonly trailing?: string;
  /** Override the startxref value (default: the real offset). */
  readonly startxref?: string;
}

/** A minimal synthetic PDF. Latin-1 string -> bytes, one byte per character. */
export function syntheticPdf(options: SyntheticPdfOptions = {}): Buffer {
  const version = options.version ?? '1.7';
  let text = `%PDF-${version}\n%âãÏÓ\n`;
  text += '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n';
  text += '2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n';
  const pad = options.padBytes ?? 0;
  const line = `%${'s'.repeat(62)}\n`; // 64 bytes, a PDF comment
  for (let n = 0; n < pad; n += line.length) text += line;
  const offset = text.length;
  text += options.xrefStream === true
    ? '3 0 obj\n<< /Type /XRef /Size 4 /W [1 1 1] /Length 0 >>\nstream\n\nendstream\nendobj\n'
    : 'xref\n0 3\n0000000000 65535 f \n0000000015 00000 n \n0000000064 00000 n \ntrailer\n<< /Size 3 /Root 1 0 R >>\n';
  text += `startxref\n${options.startxref ?? String(offset)}\n%%EOF${options.trailing ?? '\n'}`;
  return Buffer.from(text, 'latin1');
}

/** Mock-tablet handler serving bytes as a PDF, optionally in several chunks. */
export function pdfHandler(
  bytes: Uint8Array,
  options: { headers?: Record<string, string | number>; chunks?: number; status?: number; delayMs?: number } = {},
): (req: IncomingMessage, res: ServerResponse) => void {
  return (_req, res) => {
    res.writeHead(options.status ?? 200, {
      'content-type': 'application/pdf',
      'content-length': bytes.byteLength,
      ...(options.headers ?? {}),
    });
    const parts = Math.max(1, options.chunks ?? 1);
    const size = Math.ceil(bytes.byteLength / parts);
    let index = 0;
    const next = () => {
      if (res.destroyed) return;
      if (index >= bytes.byteLength) {
        res.end();
        return;
      }
      const chunk = bytes.subarray(index, index + size);
      index += size;
      res.write(chunk);
      if (options.delayMs !== undefined) setTimeout(next, options.delayMs);
      else setImmediate(next);
    };
    next();
  };
}
