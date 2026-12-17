// Agent 11 F11.2 PART F — synthetic pages for annotated-copy layout (no real notebook content).
import type { ResponseItem, SyntheticPage } from '../../../prototypes/agent11/annotatedCopy.ts';

export const RM2 = { width: 447.3, height: 596.4 } as const;
export const PAPER_PRO = { width: 509.3, height: 679.0 } as const;   // 1620 × 2160 px at 229 ppi (documented display; synthetic use)
export const A4 = { width: 595.3, height: 841.9 } as const;

/** A sparse page: one written question near the top. */
export const SPARSE_PAGE: SyntheticPage = {
  notebook: 'nb_syn_physics', pageKey: 'pg_syn_ann1', pageIndex: 3, ...RM2,
  ink: [{ x: 40, y: 60, w: 300, h: 22 }, { x: 40, y: 90, w: 180, h: 20 }],
  question: { x: 40, y: 120, w: 260, h: 24 },
};

/** A crowded page: lines of working on the left two thirds, the question in the middle. */
export const CROWDED_PAGE: SyntheticPage = {
  notebook: 'nb_syn_physics', pageKey: 'pg_syn_ann2', pageIndex: 4, ...RM2,
  ink: Array.from({ length: 16 }, (_, i) => ({ x: 36, y: 44 + i * 32, w: 250, h: 22 })).filter((b) => b.y + b.h < 560),
  question: { x: 36, y: 250, w: 250, h: 20 },
};

/** A full page: handwriting everywhere. */
export const FULL_PAGE: SyntheticPage = {
  notebook: 'nb_syn_physics', pageKey: 'pg_syn_ann3', pageIndex: 5, ...RM2,
  ink: Array.from({ length: 17 }, (_, i) => ({ x: 30, y: 36 + i * 31, w: 388, h: 24 })).filter((b) => b.y + b.h < 580),
  question: { x: 30, y: 300, w: 200, h: 20 },
};

export const SHORT_ANSWER: readonly ResponseItem[] = [
  { kind: 'text', text: 'Using F = m a with m = 5 kg and a = 3 m/s^2 gives F = 15 N.' },
  { kind: 'equation', text: 'F = 5 kg x 3 m/s^2 = 15 N' },
];

export const LONG_EXPLANATION: readonly ResponseItem[] = [
  { kind: 'text', text: Array.from({ length: 14 }, (_, i) => `Step ${i + 1}: the synthetic explanation continues with a sentence about forces, mass and acceleration that is long enough to wrap across several lines.`).join(' ') },
  { kind: 'equation', text: 'v = v_0 + a t' },
  { kind: 'graph', title: 'velocity against time (synthetic)' },
  { kind: 'diagram', title: 'free-body diagram (synthetic)' },
];

/** The committed SVG examples in docs/agent11/examples/annotated/ (regenerated and compared by a test). */
export const ANNOTATED_EXAMPLES: readonly { readonly name: string; readonly page: SyntheticPage; readonly items: readonly ResponseItem[] }[] = [
  { name: 'sparse-short', page: SPARSE_PAGE, items: SHORT_ANSWER },
  { name: 'crowded-long', page: CROWDED_PAGE, items: LONG_EXPLANATION },
  { name: 'full-short', page: FULL_PAGE, items: SHORT_ANSWER },
];
