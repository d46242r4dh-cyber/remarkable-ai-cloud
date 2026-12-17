// EXPERIMENTAL — Agent 11 simulated retrieval of the SYNTHETIC native acceptance protocol notebook (test fixture).
// Builds, in memory, what the tablet is expected to export when the owner follows NATIVE_ACCEPTANCE_PROTOCOL, with
// switches that break one expectation at a time. Never a real export; no file is written.
import { buildRmdoc, PLACEHOLDER_PDF } from './rmdocWriter.ts';
import type { WLine, WPage } from './rmV6Writer.ts';

export const PROTOCOL_FRAME = { widthPt: 445, heightPt: 594 };
const k = 1404 / PROTOCOL_FRAME.widthPt;
const pt = (x: number, y: number, pressure = 0.5) => ({ x: x * k - 702, y: y * k, pressure });
/** A pen stroke through page points, pressure rising along it. */
export const penLine = (pts: readonly (readonly [number, number])[]): WLine => ({ points: pts.map(([x, y], i) => pt(x, y, 0.3 + (0.4 * i) / Math.max(1, pts.length - 1))) });
const bar = (x: number, y0 = 80, y1 = 180) => penLine([[x, y0], [x, (y0 + y1) / 2], [x, y1]]);

export interface ProtocolFaults { reverseOrder?: boolean; reverseDirection?: boolean; templateInk?: boolean; erasedKept?: boolean; noTypedText?: boolean; legacyContent?: boolean; documentId?: string; changeInk?: boolean;
  /** The tablet writes a page file with no ink for the empty page 4 (the alternative to no file at all, O-N1). */ emptyPageFile?: boolean; inkOnPage4?: boolean;
  /** The horizontal bar is stored as a concurrent insert (same left neighbour as bar 5): a tie in the stroke order. */ concurrentInsert?: boolean }

export function protocolPages(f: ProtocolFaults = {}): { ink?: WPage; template?: string }[] {
  let bars = [60, 120, 180, 240, 300].map((x) => (f.reverseDirection === true ? penLine([[x, 180], [x, 80]]) : bar(x)));
  if (f.reverseOrder === true) bars = [...bars].reverse();
  const horizontal: WLine = { ...penLine([[300, 220], [180, 222], [60 + (f.changeInk === true ? 5 : 0), 220]]), ...(f.concurrentInsert === true ? { seqLeft: 3 } : {}) };
  const page2: WLine[] = [bar(60), { ...bar(120), deleted: f.erasedKept !== true }, bar(180)];
  if (f.templateInk === true) for (let y = 100; y < 560; y += 30) page2.push(penLine([[20, y], [425, y]]));
  return [
    { template: 'Blank', ink: { layers: [{ lines: [...bars, horizontal] }] } },
    { template: 'Lined', ink: { layers: [{ lines: page2 }] } },
    { template: 'Blank', ink: { layers: [{ lines: [bar(60)] }], typedText: f.noTypedText !== true } },
    f.inkOnPage4 === true ? { template: 'Blank', ink: { layers: [{ lines: [bar(60)] }] } } : f.emptyPageFile === true ? { template: 'Blank', ink: { layers: [{ lines: [] }] } } : { template: 'Blank' },
  ];
}
export function protocolExport(f: ProtocolFaults = {}) {
  return buildRmdoc({ documentId: f.documentId, pages: protocolPages(f), legacy: f.legacyContent });
}
/** The template document: a bridge template PDF (here a placeholder, hashed) with one corner-to-corner stroke. */
export function templateExport(box: { x: number; y: number; width: number; height: number }, offset = 0) {
  return buildRmdoc({ documentId: '00000000-0000-4000-8000-0000000000d2', backgroundPdf: PLACEHOLDER_PDF,
    pages: [{ sourcePdfPage: 0, ink: { layers: [{ lines: [penLine([[box.x + offset, box.y], [box.x + box.width + offset, box.y + box.height]])] }] } }] });
}
