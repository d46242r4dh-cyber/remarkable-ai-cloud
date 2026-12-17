// Agent 9 SYNTHETIC fixtures. Invented questions only; no real notebook content, names or paths.
import type { AnswerRequest, NotebookHandle, RecognizedBlock, SnapshotRef, StudyMode, Subject } from '../../../src/contracts/index.ts';

const bbox = { x: 20, y: 20, width: 500, height: 40 };

export function block(content: string, kind: RecognizedBlock['kind'] = 'text', confidence = 0.97): RecognizedBlock {
  return { kind, content, confidence, bbox };
}

/** One recognized block per line. A line prefixed with '$' is a 'math' block. */
export function ask(lines: readonly string[], o: { subject?: Subject; mode?: StudyMode; hintsFirst?: boolean; confidence?: number } = {}): AnswerRequest {
  return {
    notebook: 'r9-synthetic-notebook' as NotebookHandle,
    snapshot: 'r9-synthetic-snapshot' as SnapshotRef,
    pageIndex: 0,
    question: lines.map((l) => (l.startsWith('$') ? block(l.slice(1), 'math', o.confidence) : block(l, 'text', o.confidence))),
    context: [],
    subject: o.subject ?? 'mathematics',
    mode: o.mode ?? 'adaptive',
    detail: 'adaptive',
    hintsFirst: o.hintsFirst ?? true,
  };
}
