// Agent 5 (I3) SYNTHETIC fixtures for the mock end-to-end readiness test. Test-only.
// No real handwriting: each synthetic "line" is one stroke whose first point carries a
// fixture text id in its pressure value; the fixture recognizer maps it back. This is a
// stand-in for Agent 2's recognition, clearly labelled as such in every result.
import { createHash } from 'node:crypto';
import type { AnswerDocument, AnswerRequest, NotebookHandle, RecognizedBlock, SnapshotRef, Stroke } from '../../../src/contracts/index.ts';
import { validatePdfFormat } from '../../../src/export/pdfFormat.ts';

export const TEXTS = ['', 'ANSWER', 'LOCK AI', 'UNLOCK AI', '2 + 3', '7 + 5', 'Notes about cells', '12 + 30', '2 + 3 =', '3/4 + 1/6 =', 'Solve 2x + 3 = 11'] as const;
export type FixtureText = typeof TEXTS[number];

/** One synthetic line at vertical position y (page coordinates). */
export function line(text: FixtureText, y: number, x = 100): Stroke {
  const id = TEXTS.indexOf(text);
  if (id <= 0) throw new Error('unknown fixture text');
  return { points: [{ x, y, pressure: id / 1000 }, { x: x + 40 * text.length, y: y + 30, pressure: 0.5 }] };
}

export const strokeIdentity = (s: Stroke) => createHash('sha256').update(JSON.stringify(s.points)).digest('hex').slice(0, 24);

/** Fixture recognizer: deterministic, can be told to fail on given page indexes. */
export function recognizeStrokes(strokes: readonly Stroke[]): RecognizedBlock[] {
  return strokes.map((s) => {
    const p0 = s.points[0]!;
    const text = TEXTS[Math.round((p0.pressure ?? 0) * 1000)] ?? '';
    return { kind: /^[0-9 +/=]+$/.test(text) ? 'math' : 'text', content: text, confidence: 0.98, bbox: { x: p0.x, y: p0.y, width: 40 * text.length, height: 30 } };
  });
}

/** Reference arithmetic stand-in used ONLY when Agent 3's solver is not supplied (A5_IMPL_A3). */
export function referenceArithmetic(request: AnswerRequest): { text: string; value: string } | null {
  const q = request.question.map((b) => b.content).join(' ').trim();
  const m = /^(\d{1,6})\s*\+\s*(\d{1,6})$/.exec(q);
  if (m === null) return null;
  const v = String(Number(m[1]) + Number(m[2]));
  return { text: `${m[1]} + ${m[2]} = ${v}`, value: v };
}

export function syntheticRequest(question: RecognizedBlock[], pageIndex: number): AnswerRequest {
  return {
    notebook: 'nb-1' as NotebookHandle, snapshot: 'snap-synthetic' as SnapshotRef, pageIndex, question, context: [],
    subject: 'mathematics', mode: 'instant', detail: 'concise', hintsFirst: false,
  };
}

/** Minimal valid PDF (test-only reference writer), used only when Agent 2's renderer is not supplied. */
export function referencePdf(doc: AnswerDocument): Uint8Array {
  const text = doc.sections.map((s) => `${s.heading}: ${s.text}`).join(' | ').replace(/[^\x20-\x7e]/g, '?').replace(/[()\\]/g, '\\$&');
  const stream = `BT /F1 12 Tf 40 760 Td (${text}) Tj ET`;
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objs.forEach((o, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}

/** Agent 1's real PDF format validator (src/export/pdfFormat.ts on main) applied to whole bytes. */
export function pdfIsValid(bytes: Uint8Array): boolean {
  const text = new TextDecoder('latin1').decode(bytes);
  const sx = /startxref\s+(\d+)/.exec(text.slice(-2048));
  const off = sx === null ? -1 : Number(sx[1]);
  return validatePdfFormat({
    size: bytes.length, head: bytes.subarray(0, 1024), tail: bytes.subarray(Math.max(0, bytes.length - 2048)),
    xref: off >= 0 && off < bytes.length ? bytes.subarray(off, off + 64) : null, maxBytes: 4 * 1024 * 1024,
  }).ok;
}
