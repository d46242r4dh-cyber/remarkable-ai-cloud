// E3b: the Windows ink recognizer (WinRT InkRecognizerContainer) as a HandwritingEngine.
// Development tooling (starts a process): see winrtBridge.ts. One PowerShell process per
// recognize() call; all jobs of the call run sequentially inside it. No retries.
import { runWinRt } from './winrtBridge.ts';
import type { EngineOutput, HandwritingEngine } from '../../src/recognition/inkRecognition.ts';

export interface EngineRunStats {
  readonly jobs: number;
  readonly recognizer: string;
  readonly inkMs: number;
  readonly processMs: number;
  readonly wallMs: number;
  readonly peakWorkingSetMb: number;
  readonly minAvailableMb: number;
  readonly exit: string;
}

export function windowsInkEngine(opts: { readonly prefer?: string; readonly timeoutMs?: number } = {}): HandwritingEngine & { readonly runs: EngineRunStats[] } {
  const runs: EngineRunStats[] = [];
  return {
    runs,
    async recognize(jobs): Promise<EngineOutput> {
      if (jobs.length === 0) return new Map();
      const run = await runWinRt({ ink: { prefer: opts.prefer, jobs } }, { timeoutMs: opts.timeoutMs ?? 300_000 });
      const o = run.result;
      if (!o.ok) throw new Error(`Windows ink recognition failed (${o.stage}): ${o.error}`);
      runs.push({ jobs: jobs.length, recognizer: o.ink.recognizer, inkMs: o.ink.ms, processMs: o.totalMs, wallMs: run.wallMs, peakWorkingSetMb: o.peakWorkingSetMB, minAvailableMb: run.minAvailableMb, exit: run.exit });
      return new Map((o.ink.jobs as Array<{ id: string; words: Array<{ candidates: string[]; strokes: number[] }> }>).map((j) => [
        j.id,
        j.words.map((w) => ({ candidates: [...w.candidates], strokes: [...w.strokes] })),
      ]));
    },
  };
}
