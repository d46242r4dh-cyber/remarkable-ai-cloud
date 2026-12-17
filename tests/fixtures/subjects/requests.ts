// SYNTHETIC scientific questions only (Agent 3). No real notebook content.
import type { AnswerRequest, NotebookHandle, RecognizedBlock, SnapshotRef, StudyMode, Subject, AnswerDetail, SolverResult } from '../../../src/contracts/index.ts';

const bbox = { x: 10, y: 10, width: 400, height: 40 };

export function block(content: string, kind: RecognizedBlock['kind'] = 'text', confidence = 0.95): RecognizedBlock {
  return { kind, content, confidence, bbox };
}

export interface RequestOptions {
  readonly mode?: StudyMode;
  readonly detail?: AnswerDetail;
  readonly hintsFirst?: boolean;
  readonly subject?: Subject;
  readonly context?: readonly string[];
  readonly confidence?: number;
}

/** A synthetic request: each string becomes one recognized block ('math' when it starts with '$'). */
export function request(lines: readonly string[], o: RequestOptions = {}): AnswerRequest {
  return {
    notebook: 'synthetic-notebook' as NotebookHandle,
    snapshot: 'synthetic-snapshot' as SnapshotRef,
    pageIndex: 0,
    question: lines.map((l) => (l.startsWith('$') ? block(l.slice(1), 'math', o.confidence ?? 0.95) : block(l, 'text', o.confidence ?? 0.95))),
    context: (o.context ?? []).map((c) => ({ source: 'page' as const, block: block(c) })),
    subject: o.subject ?? 'mathematics',
    mode: o.mode ?? 'adaptive',
    detail: o.detail ?? 'adaptive',
    hintsFirst: o.hintsFirst ?? true,
  };
}

export function sectionText(r: SolverResult, heading: string): string | undefined {
  return r.sections.find((s) => s.heading === heading || s.heading.startsWith(`${heading}:`))?.text;
}

export function allText(r: SolverResult): string {
  return r.sections.map((s) => `${s.heading}\n${s.text}`).join('\n\n');
}

export const signal = (): AbortSignal => new AbortController().signal;
