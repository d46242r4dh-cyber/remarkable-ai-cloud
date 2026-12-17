// Agent 8 (R8.2 Part C): synthetic region-detection fixtures. FULLY SYNTHETIC page layouts
// (boxes in reMarkable 2 page coordinates, 1404 x 1872) and simulated detector outputs, each with
// the errors it contains declared up front so tests can assert the scorer finds exactly those.
// Region ids reuse corpus ids where the region holds corpus content.
import type { DetRegion, RefRegion, RegionClass } from '../../../benchmarks/agent8/lib/regions.ts';

const R = (page: string, id: string, kind: RegionClass, x: number, y: number, width: number, height: number, order: number, stream: RefRegion['stream'] = 'main'): RefRegion =>
  ({ id, page, kind, box: { x, y, width, height }, order, stream });

/** Reference layouts for four synthetic pages. */
export const REGION_REFERENCES: readonly RefRegion[] = [
  // L1: mixed page (corpus p13) with a margin annotation and an ANSWER line.
  R('L1', 'mix-01', 'text', 120, 150, 1000, 70, 0),
  R('L1', 'mix-02', 'math', 120, 260, 700, 80, 1),
  R('L1', 'mix-03', 'math', 120, 380, 900, 120, 2),
  R('L1', 'mix-04', 'annotation', 1180, 380, 200, 60, 0, 'margin'),
  R('L1', 'mix-05', 'text', 120, 540, 1050, 70, 3),
  R('L1', 'cmd-L1', 'command', 120, 660, 300, 70, 4),
  // L2: algebra working (corpus p03), one step per line.
  R('L2', 'alg-01', 'math', 150, 200, 600, 80, 0),
  R('L2', 'alg-02', 'math', 150, 310, 420, 80, 1),
  R('L2', 'alg-03', 'math', 150, 420, 300, 80, 2),
  R('L2', 'alg-08', 'math', 150, 530, 520, 80, 3),
  // L3: figure page (corpus p11/p12): graph, labels, table, diagram.
  R('L3', 'gl-04', 'graph', 100, 120, 600, 500, 0),
  R('L3', 'gl-01', 'label', 40, 130, 120, 50, 0, 'figure'),
  R('L3', 'gl-02', 'label', 600, 630, 100, 50, 1, 'figure'),
  R('L3', 'tab-01', 'table', 100, 760, 900, 360, 1),
  R('L3', 'dg-01', 'diagram', 800, 120, 500, 500, 2),
  // L4: corrections page with an overlapping annotation and a struck command.
  R('L4', 'cor-01', 'correction', 120, 150, 1000, 70, 0),
  R('L4', 'cor-02', 'correction', 120, 260, 400, 80, 1),
  R('L4', 'ann-L4', 'annotation', 450, 240, 300, 60, 0, 'margin'),
  R('L4', 'txt-L4', 'text', 120, 380, 1000, 70, 2),
  R('L4', 'cmd-L4', 'command', 120, 480, 300, 70, 3),
];

const fromRef = (r: RefRegion, order = r.order, kind: RegionClass = r.kind): DetRegion => ({ id: `d-${r.id}`, page: r.page, kind, box: r.box, order: orderKey(r, order) });
// Detector reading order: main stream in order, margin/figure regions appended after (no splicing).
function orderKey(r: RefRegion, order: number): number { return r.stream === 'main' ? order * 10 : 1000 + order * 10; }

export interface RegionScenario {
  readonly name: string;
  readonly description: string;
  readonly detections: readonly DetRegion[];
  /** Expected totals the scorer must report (subset). */
  readonly expect: Readonly<Record<string, number>>;
}

const perfect = REGION_REFERENCES.map((r) => fromRef(r));
const ref = (id: string) => REGION_REFERENCES.find((r) => r.id === id)!;
const without = (...ids: string[]) => perfect.filter((d) => !ids.includes(d.id.slice(2)));

export const REGION_SCENARIOS: readonly RegionScenario[] = [
  { name: 'perfect', description: 'Every reference region detected exactly, correct class and order', detections: perfect,
    expect: { missing: 0, spurious: 0, duplicates: 0, splits: 0, merges: 0, typeErrors: 0, looseBoundaries: 0, marginSplices: 0, pagesCompletelyDetected: 4 } },
  { name: 'missing-margin-and-command', description: 'Margin note on L1 and the command on L4 not detected', detections: without('mix-04', 'cmd-L4'),
    expect: { missing: 2, commandMissing: 1, pagesCompletelyDetected: 2 } },
  { name: 'duplicate', description: 'alg-02 detected twice (second box slightly shifted)',
    detections: [...perfect, { id: 'd-alg-02-dup', page: 'L2', kind: 'math', box: { x: 160, y: 312, width: 420, height: 80 }, order: 15 }],
    expect: { duplicates: 1, missing: 0, pagesCompletelyDetected: 4 } },
  { name: 'loose-and-wrong-boundaries', description: 'mix-03 box too large (loose match); alg-03 box mostly off the region (no match)',
    detections: perfect.map((d) => d.id === 'd-mix-03' ? { ...d, box: { x: 120, y: 380, width: 1100, height: 150 } } : d.id === 'd-alg-03' ? { ...d, box: { x: 330, y: 420, width: 300, height: 80 } } : d),
    expect: { looseBoundaries: 1, missing: 1, spurious: 1, pagesCompletelyDetected: 3 } },
  { name: 'split', description: 'Table on L3 detected as three row bands (no single band reaches IoU 0.5)',
    detections: [...without('tab-01'), ...[0, 1, 2].map((k) => ({ id: `d-tab-${k}`, page: 'L3', kind: 'table' as const, box: { x: 100, y: 760 + k * 120, width: 900, height: 120 }, order: 11 + k }))],
    expect: { splits: 1, missing: 0, pagesCompletelyDetected: 3 } },
  { name: 'merge-command-into-text', description: 'mix-05 and the ANSWER line on L1 detected as one text block (command no longer standalone)',
    detections: [...without('mix-05', 'cmd-L1'), { id: 'd-merged', page: 'L1', kind: 'text', box: { x: 120, y: 540, width: 1050, height: 190 }, order: 30 }],
    expect: { merges: 1, commandMerged: 1, commandMissing: 0, missing: 0, pagesCompletelyDetected: 3 } },
  { name: 'type-errors', description: 'Maths line read as text; table read as diagram; text line labelled as a command',
    detections: perfect.map((d) => d.id === 'd-alg-02' ? { ...d, kind: 'text' as const } : d.id === 'd-tab-01' ? { ...d, kind: 'diagram' as const } : d.id === 'd-txt-L4' ? { ...d, kind: 'command' as const } : d),
    expect: { typeErrors: 3, spuriousCommands: 1, pagesCompletelyDetected: 4 } },
  { name: 'reading-order', description: 'alg-01 and alg-08 read in swapped order; mix-04 margin note spliced between mix-02 and mix-03',
    detections: perfect.map((d) => d.id === 'd-alg-01' ? { ...d, order: 30 } : d.id === 'd-alg-08' ? { ...d, order: 0 } : d.id === 'd-mix-04' ? { ...d, order: 15 } : d),
    expect: { marginSplices: 1, pagesCompletelyDetected: 4 } },
  { name: 'overlapping-annotation', description: 'On L4 the annotation overlaps cor-02; detector returns one box covering both',
    detections: [...without('cor-02', 'ann-L4'), { id: 'd-cor-ann', page: 'L4', kind: 'correction', box: { x: 120, y: 240, width: 630, height: 100 }, order: 10 }],
    expect: { merges: 1, missing: 0, pagesCompletelyDetected: 3 } },
  { name: 'spurious-from-template', description: 'Two grid-template lines on L2 detected as maths regions',
    detections: [...perfect, { id: 'd-grid-1', page: 'L2', kind: 'math', box: { x: 0, y: 700, width: 1404, height: 6 }, order: 40 }, { id: 'd-grid-2', page: 'L2', kind: 'math', box: { x: 0, y: 760, width: 1404, height: 6 }, order: 41 }],
    expect: { spurious: 2, pagesCompletelyDetected: 4 } },
];

export const REGION_FIXTURE_NOTICE = 'SYNTHETIC page layouts and simulated detector outputs for scorer validation. No detector was run.';
export { ref as referenceById };
