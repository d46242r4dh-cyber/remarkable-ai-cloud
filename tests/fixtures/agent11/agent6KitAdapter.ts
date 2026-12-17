// EXPERIMENTAL — adapter that lets Agent 6's S8 native retrieval kit (tests/security/agent6/s8NativeKit.test.ts on
// Agent 6's branch) test Agent 11's reader: A6_NATIVE_ADAPTER=<path to this file>. Synthetic data only, in memory.
import { readNativeDocument, RMDOC_LIMITS } from '../../../prototypes/agent11/nativeDocument.ts';
import { parseRmV6, RM_LIMITS } from '../../../prototypes/agent11/nativeNotebook.ts';
import { buildRmdoc, nodeInflate } from './rmdocWriter.ts';
import { writeRmV6, type WPage } from './rmV6Writer.ts';

const PAGE: WPage = { layers: [{ lines: [{ points: [{ x: -100, y: 100 }, { x: -50, y: 120 }, { x: 0, y: 140 }] }, { points: [{ x: 10, y: 300 }, { x: 10, y: 200 }] }] }] };

export const kitAdapter = Object.freeze({
  readDocument(bytes: Uint8Array, opts: { documentId: string }) {
    const d = readNativeDocument(bytes, { documentId: opts.documentId, inflate: nodeInflate });
    return { documentId: d.documentId, sha256: d.sha256, pages: d.pages.filter((p) => p.rm !== null).map((p) => ({ pageId: p.pageId, rm: p.rm })) };
  },
  parsePage(rm: Uint8Array) {
    const p = parseRmV6(rm);
    return { complete: p.integrity.complete, strokes: p.lines.map((l) => ({ points: l.points.map((q) => ({ x: q.x, y: q.y })) })) };
  },
  syntheticDocument() {
    const d = buildRmdoc({ pages: [{ ink: PAGE, template: 'Blank' }, { template: 'Lined' }, { ink: PAGE }] });
    return { documentId: d.documentId, bytes: d.bytes };
  },
  syntheticPage: () => writeRmV6(PAGE),
  limits: Object.freeze({ maxArchiveBytes: RMDOC_LIMITS.maxArchiveBytes, maxEntries: RMDOC_LIMITS.maxEntries, maxEntryBytes: RMDOC_LIMITS.maxEntryBytes,
    maxTotalBytes: RMDOC_LIMITS.maxTotalBytes, maxPointsPerPage: RM_LIMITS.maxPoints }),
});
