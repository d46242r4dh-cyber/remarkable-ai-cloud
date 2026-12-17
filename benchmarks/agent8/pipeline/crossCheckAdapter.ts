// Agent 8 (R8.7): runs Agent 8's adapters against ANOTHER agent's real code: Agent 2's classifyRegions (regions.ts),
// readingToBlocks and createReadingProvider (reading.ts). Imported from an isolated scratch worktree given on the command
// line; nothing there is modified. The engine is an in-memory stand-in runner that answers every request (no process,
// no recognition): this checks routing, ordering and format compatibility, not accuracy.
//   git worktree add --detach <scratch>/wt-a2 origin/<agent-2-branch>
//   node benchmarks/agent8/pipeline/crossCheckAdapter.ts <scratch>/wt-a2/src
import { renderText, decorate, boundsOf, type SynthStroke } from '../strokes/render.ts';
import { mathLine, textLine } from '../adapter/engines.ts';
import { planPage, type RegionIn } from '../adapter/router.ts';
import { createAdapterSource, type PageIn } from '../adapter/source.ts';
import type { PageReading } from '../adapter/pageReading.ts';
import type { Runner } from '../adapter/processRunner.ts';

const BOX = { x: 100, y: 100, width: 400, height: 60 };

/** Synthetic page: two written lines and a crossed-out LOCK AI (geometric font). */
export function syntheticPage(): PageIn {
  const a = renderText('Solve for x', 150, 300).strokes, b = renderText('Show your steps', 150, 450).strokes;
  const lock = renderText('LOCK AI', 150, 650).strokes;
  const strokes: SynthStroke[] = [...a, ...b, ...lock, ...decorate(boundsOf(lock), 'strike')];
  return { width: 1404, height: 1872, strokes };
}

/** Every adapter output shape, for Agent 2's readingToBlocks. */
export function adapterReading(): PageReading {
  return {
    frame: { width: 1404, height: 1872 },
    lines: [
      textLine([{ label: 'Solve', candidates: ['Salve'] }, { label: ' ' }, { label: 'for' }, { label: 'x' }], BOX).line,
      textLine([{ label: 'LOOK', candidates: ['LOCK'] }, { label: 'AI' }], BOX, { struck: true }).line,
      textLine([{ label: 'ANSWER' }], BOX).line,
      mathLine([{ latex: 'x²+1=5' }, { latex: 'x2+1=5' }], BOX, { scored: false }).line,
      mathLine([{ latex: '\\frac{1}{' }], BOX, { scored: false }).line,
      mathLine([{ latex: '9.8\\text{ m s}^{-2}', score: 0.8 }], BOX, { scored: true }).line,
      { kind: 'diagram', bbox: BOX, candidates: [] },
    ],
  };
}

/** A runner that answers every request in memory with the given text (no helper process). */
export function standInRunner(content: string): Runner {
  return {
    busy: false,
    async run(_spec, lines) {
      return { status: 'ok', ms: 0, lines: lines.map((l) => JSON.stringify({ v: 1, id: (JSON.parse(l) as { id: string }).id, status: 'ok', candidates: [{ content, kind: 'text', confidence: 0.5 }] })) };
    },
  };
}

if (import.meta.main) {
  const dir = process.argv[2];
  if (dir === undefined) { console.error('usage: crossCheckAdapter.ts <worktree>/src'); process.exit(2); }
  const { classifyRegions } = await import(`${dir}/recognition/regions.ts`);
  const { readingToBlocks, createReadingProvider } = await import(`${dir}/recognition/reading.ts`);
  const page = syntheticPage();
  const regions = classifyRegions(page.strokes) as RegionIn[];
  const plan = planPage(regions, { text: ['windows-ink'], math: [] });
  const reordered = regions.filter((r, i) => r.strokes.join() !== plan[i]!.strokes.join()).length;
  console.log(JSON.stringify({ regions: regions.map((r) => r.kind), regionsNotInDrawingOrder: reordered, sameStrokeSets: regions.every((r, i) => [...r.strokes].sort((x, y) => x - y).join() === plan[i]!.strokes.join()) }));
  const out = readingToBlocks(adapterReading(), page, false);
  for (const b of out.blocks) console.log(`BLOCK ${b.kind.padEnd(7)} ${String(b.confidence).padEnd(4)} ${JSON.stringify(b.content)}`);
  console.log(`NOTES ${JSON.stringify(out.notes)}`);
  const source = createAdapterSource({ name: 'agent8-cross-check', classify: (s) => classifyRegions(s), engines: [{ id: 'windows-ink', spec: { command: 'unused' }, model: 'stroke-native', scored: false, timeoutMs: 5_000 }], runner: standInRunner('Solve for x') });
  const provider = createReadingProvider(source);
  const blocks = await provider.recognize(page, AbortSignal.timeout(10_000));
  console.log(`PROVIDER ${JSON.stringify(provider.info)} ${blocks.length} blocks: ${blocks.map((b: { content: string; confidence: number }) => `${JSON.stringify(b.content)}@${b.confidence}`).join(' ')}`);
}
