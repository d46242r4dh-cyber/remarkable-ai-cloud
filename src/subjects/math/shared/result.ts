// Agent 3: the rich, structured result produced by every scientific engine before it is
// rendered into the shared SolverResult contract (see render.ts). Pure types and helpers.
import type { Subject } from '../../../contracts/index.ts';
import type { DiagramData, GraphData } from './graphs.ts';
import type { Evidence } from './evidence.ts';

/** Where a piece of content comes from. 'llm-generated' is reserved for Agent 2 explanations. */
export type Provenance = 'deterministic-engine' | 'curated-knowledge' | 'llm-generated';

export interface Step {
  readonly text: string;
  /** The expression or equation after this step, in readable form. */
  readonly math?: string;
  /** True when this step's result was re-checked by the engine. */
  readonly checked?: boolean;
}

export interface Alternative { readonly method: string; readonly steps: readonly Step[] }

export type ErrorKind =
  | 'arithmetic' | 'order-of-operations' | 'sign' | 'algebraic-transformation' | 'one-sided-operation'
  | 'invalid-operation' | 'formula' | 'unit' | 'missing-variable' | 'final-answer' | 'misconception'
  | 'significant-figures' | 'missing-step' | 'domain' | 'terminology' | 'inconsistent-data';

/** One detected mistake. Fields follow the five required parts of an error report. */
export interface ErrorFinding {
  readonly kind: ErrorKind;
  /** 1-based index of the student's line or step; 0 when the finding concerns the whole answer. */
  readonly step: number;
  readonly stepText: string;
  /** What appears incorrect. */
  readonly issue: string;
  /** Why it is incorrect. */
  readonly why: string;
  /** A suggested correction (withheld from the student when hints come first). */
  readonly correction: string;
  /** A hint that helps the student find the mistake themselves. */
  readonly hint: string;
  /** 'certain': proven by exact calculation; 'likely': the diagnosis of the cause is a best explanation. */
  readonly confidence: 'certain' | 'likely';
  /** Batch 4 (D): the specific mistake model that explains the error, when one matched exactly. */
  readonly pattern?: string;
}

export type ResultStatus =
  | 'solved'        // a deterministic answer was computed and verified
  | 'checked'       // student work was checked
  | 'explained'     // curated explanation (no calculation)
  | 'undefined'     // the requested operation is mathematically undefined
  | 'unsupported'   // outside the supported subset
  | 'ambiguous';    // the input could be read in more than one way, or recognition was too uncertain

export interface Concept { readonly name: string; readonly text: string }

export interface ScientificResult {
  readonly subject: Subject;
  readonly status: ResultStatus;
  /** A short machine-readable task label, for example 'linear-equation' or 'kinematics'. */
  readonly task: string;
  readonly provenance: Provenance;
  /** The interpreted question, shown so the student can confirm the transcript. */
  readonly interpretation?: string;
  /**
   * `approximate`: a rounded or truncated value shown beside the answer ("unrounded: …" for a physics
   * value given to significant figures). `decimal`: the same value as an exact decimal (1/2 = 0.5),
   * which is not an approximation.
   */
  readonly answer?: { readonly text: string; readonly approximate?: string; readonly decimal?: string };
  readonly steps: readonly Step[];
  readonly hints: readonly string[];
  readonly concepts: readonly Concept[];
  readonly alternatives: readonly Alternative[];
  readonly verification?: { readonly method: string; readonly passed: boolean; readonly detail: string };
  /** Present only when student work was checked. */
  readonly work?: {
    readonly status: 'correct' | 'incorrect' | 'unverifiable'; readonly findings: readonly ErrorFinding[]; readonly checkedSteps: readonly { readonly line: string; readonly ok: boolean | null }[];
    /** S6-F24: the work is correct only under this condition (for example "x ≠ 1" after cancelling a factor). */
    readonly condition?: string;
  };
  readonly graphs: readonly GraphData[];
  readonly diagrams: readonly DiagramData[];
  /** Approximations, assumptions, domain restrictions. Always shown. */
  readonly notices: readonly string[];
  readonly examTips: readonly string[];
  /** Why the request was unsupported, ambiguous or undefined. */
  readonly reason?: string;
  /** Structured verification evidence (attached by the solve pipeline; see evidence.ts). */
  readonly evidence?: Evidence;
}

export function baseResult(subject: Subject, task: string, provenance: Provenance = 'deterministic-engine'): {
  -readonly [K in keyof ScientificResult]: ScientificResult[K]
} {
  return { subject, status: 'solved', task, provenance, steps: [], hints: [], concepts: [], alternatives: [], graphs: [], diagrams: [], notices: [], examTips: [] };
}

export function unsupportedResult(subject: Subject, kind: 'unsupported' | 'ambiguous' | 'undefined', reason: string, task = 'none', interpretation?: string): ScientificResult {
  return { ...baseResult(subject, task), status: kind, reason, ...(interpretation === undefined ? {} : { interpretation }) };
}
