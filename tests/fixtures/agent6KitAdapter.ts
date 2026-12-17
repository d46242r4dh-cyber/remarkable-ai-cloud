// Agent 6 S8 kit adapter for Agent 1's native reader (src/extraction/nativeNotebook.ts), so the
// reviewer can run the kit against this tree:
//   A6_NATIVE_ADAPTER=tests/fixtures/agent6KitAdapter.ts node --test tests/security/agent6/s8NativeKit.test.ts
// It mirrors the capture's policy (src/export/exportPdf.ts): the archive must be this document
// and complete (every listed page read in full, the notebook's own page order); anything else is
// refused. Synthetic data only.
import { createHash } from 'node:crypto';
import { NATIVE_LIMITS, parseRmV6, readNativeNotebook, readZipDirectory, readZipEntry } from '../../src/extraction/nativeNotebook.ts';
import { rmV6, rmdoc } from './syntheticRmdoc.ts';

const DOC = '00000000-0000-4000-8000-0000000000d1';
const PAGE = '00000000-0000-4000-8000-0000000000a1';
const strokes = Array.from({ length: 3 }, (_, i) => ({ points: Array.from({ length: 4 }, (_, k) => ({ x: 10 * i + k, y: k, pressure: 60 })) }));

export const kitAdapter = Object.freeze({
  readDocument(bytes: Uint8Array, opts: { documentId: string }) {
    const nb = readNativeNotebook(bytes);
    if (nb.documentId !== opts.documentId) throw new Error('refused: another document');
    if (!nb.complete) throw new Error('refused: not a complete notebook');
    const files = new Map(readZipDirectory(bytes).map((e) => [e.name, e]));
    return {
      documentId: nb.documentId,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      pages: nb.pages.map((p) => ({ pageId: p.id, rm: readZipEntry(bytes, files.get(`${nb.documentId}/${p.id}.rm`)!) })),
    };
  },
  parsePage(rm: Uint8Array) {
    const page = parseRmV6(rm);
    const xy = (s: { xy: Float64Array }) => Array.from({ length: s.xy.length / 2 }, (_, i) => ({ x: s.xy[2 * i]!, y: s.xy[2 * i + 1]! }));
    return { complete: page.stats.textBlocks === 0 && page.stats.unknownBlocks === 0, strokes: page.strokes.map((s) => ({ points: xy(s) })) };
  },
  syntheticDocument: () => ({ documentId: DOC, bytes: rmdoc(DOC, [{ id: PAGE, strokes }]) }),
  syntheticPage: () => rmV6(strokes),
  limits: Object.freeze({
    maxArchiveBytes: NATIVE_LIMITS.maxArchiveBytes,
    maxEntries: NATIVE_LIMITS.maxEntries,
    maxEntryBytes: NATIVE_LIMITS.maxEntryBytes,
    maxTotalBytes: NATIVE_LIMITS.maxTotalBytes,
    maxPointsPerPage: NATIVE_LIMITS.maxTotalPoints,
  }),
});
