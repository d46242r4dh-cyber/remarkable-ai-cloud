// Typed errors for the study area (Agent 4).
//
// PRIVACY RULE: messages are fixed templates. They never contain notebook text, answers,
// topic labels supplied by the user or provider output. Details carry only field names,
// counts and limits.

export type StudyErrorCode =
  | 'INVALID_INPUT'
  | 'LIMIT_EXCEEDED'
  | 'CANCELLED'
  | 'MEMORY_DISABLED'
  | 'PROVIDER_OUTPUT_INVALID'
  | 'STORAGE_CORRUPT'
  | 'NOT_FOUND'
  | 'UNSUPPORTED'
  | 'CONFLICT'
  /** The question, or the reading of the student's answer, is not reliable enough to act on: ask the student to rewrite or confirm it. Nothing was judged or stored. */
  | 'NEEDS_CLARIFICATION';

export class StudyError extends Error {
  readonly code: StudyErrorCode;
  readonly field: string | undefined;
  readonly limit: number | undefined;
  constructor(code: StudyErrorCode, message: string, details: { field?: string; limit?: number } = {}) {
    super(message);
    this.name = 'StudyError';
    this.code = code;
    this.field = details.field;
    this.limit = details.limit;
  }
}

export function invalid(field: string): StudyError {
  return new StudyError('INVALID_INPUT', `invalid study input: ${field}`, { field });
}

/** A recognition reading that must be clarified before tutoring or assessment (fixed reason codes only, never the text). */
export function needsClarification(field: string, reason?: string): StudyError {
  return new StudyError('NEEDS_CLARIFICATION', `study input needs clarification: ${field}${reason === undefined ? '' : ` (${reason})`}`, { field });
}

export function tooMany(field: string, limit: number): StudyError {
  return new StudyError('LIMIT_EXCEEDED', `study limit exceeded: ${field} (max ${limit})`, { field, limit });
}

/** Throws a CANCELLED StudyError when the signal is aborted. */
export function checkSignal(signal: AbortSignal | undefined): void {
  if (signal?.aborted === true) throw new StudyError('CANCELLED', 'study operation cancelled');
}
