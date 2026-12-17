// Agent 7 RH: recognition hardware feasibility model (pure; no model is downloaded or run).
//
// Separates three quantities that are often confused:
//   fileMB      - model file size on disk (weights at the stored precision);
//   hostPeakMB  - peak RAM of the process that runs the model (runtime + weights resident in RAM +
//                 activations + framework); with a GPU this is the HOST side only;
//   vramPeakMB  - peak GPU memory (weights + KV/activations + CUDA context), 0 for CPU-only.
// A file size is never used as a memory figure.
//
// Admission rule (owner policy, P7.3 Part B, unchanged):
//   start only if the LOWEST available reading in the 30 s window >= 300 MB floor + declared peak,
//   where declared peak = hostPeakMB(high end) + bridge transient. Passing the floor alone proves nothing.
//   GPU: vramPeakMB(high end) <= usable VRAM. One model process at a time.
//
// Evidence labels: [R] measured by another agent on the owner's laptop (cited); [P] published parameter count;
// [E] Agent 7 estimate (arithmetic from parameters and typical runtime overheads); [U] unknown.
// Every [E] must be confirmed by the Windows validation tests in docs/agent7/RH-RECOGNITION-HARDWARE.md.

export type Evidence = 'R' | 'P' | 'E' | 'U';
export interface Range { readonly lo: number; readonly hi: number }

export interface Candidate {
  readonly id: string;
  readonly label: string;
  readonly kind: 'native-strokes' | 'image-ocr' | 'text-line-model' | 'math-model' | 'vlm' | 'chat-llm';
  readonly mode: 'cpu' | 'gpu';
  readonly runtime: string;
  /** Needs software that is not installed today (Python, ONNX Runtime, Paddle, vLLM, a new Ollama model...). */
  readonly newDependency: boolean;
  /** Needs a model download (separate owner authorization). */
  readonly download: boolean;
  readonly fileMB: Range | null;
  readonly hostPeakMB: Range;
  readonly vramPeakMB: Range;
  /** Wall time per unit (line, formula or region) once loaded, and the load/start cost. */
  readonly perUnitMs: Range;
  readonly startMs: Range;
  readonly evidence: Evidence;
  readonly note: string;
}

const r = (lo: number, hi: number): Range => ({ lo, hi });

export const LAPTOP = Object.freeze({
  totalRamMB: 7_900,          // [R] about 7.7-8 GB installed (owner; Agent 1 E3-PLAN)
  availableMB: r(700, 1_200), // [R] owner: typical during development (Agent 1 E3c saw 689-1,700)
  floorMB: 300,               // owner policy
  bridgeTransientMB: 50,      // [M] one page in flight: raster ~17.5 MiB + JSON hand-off <= ~1 MB + margin
  vramTotalMB: 4_096,         // [R] RTX 3050 Laptop, 4 GB
  vramUsableMB: r(3_300, 3_700), // [E] after driver/WDDM reservation; depends on whether the display runs on the iGPU [U]
});

/** Candidate profiles. [R] values cite Agent 1 docs/E3B-RECOGNITION.md and docs/E3C-REAL-RECOGNITION.md (8cc92cc). */
export const CANDIDATES: readonly Candidate[] = [
  { id: 'win-ink', label: 'Windows ink recognizer (InkRecognizerContainer) on pen strokes', kind: 'native-strokes', mode: 'cpu', runtime: 'Windows PowerShell 5.1 + WinRT (OS component)', newDependency: false, download: false,
    fileMB: null, hostPeakMB: r(182, 187), vramPeakMB: r(0, 0), perUnitMs: r(11, 19), startMs: r(480, 1_090), evidence: 'R',
    note: 'Measured on the owner laptop: peak working set 182-187 MB, 11-19 ms per job, 0.5-1.1 s process start and transfer. Accuracy depends on true stroke order (native strokes, E3e).' },
  { id: 'win-ocr', label: 'Windows.Media.Ocr on rendered images', kind: 'image-ocr', mode: 'cpu', runtime: 'WinRT (OS component)', newDependency: false, download: false,
    fileMB: null, hostPeakMB: r(239, 458), vramPeakMB: r(0, 0), perUnitMs: r(50, 400), startMs: r(480, 1_090), evidence: 'R',
    note: 'Fits, but measured 0-3.7% on real handwriting (E3c-R): not a handwriting recognizer. 239-242 MB OCR alone; 446-458 MB with Windows PDF rendering.' },
  { id: 'trocr-small-onnx-int8', label: 'TrOCR-small (62 M), ONNX Runtime CPU, int8', kind: 'text-line-model', mode: 'cpu', runtime: 'ONNX Runtime (new)', newDependency: true, download: true,
    fileMB: r(60, 80), hostPeakMB: r(220, 380), vramPeakMB: r(0, 0), perUnitMs: r(150, 500), startMs: r(1_000, 3_000), evidence: 'E',
    note: 'Weights 62 MB int8 [P x 1 B]; runtime 80-150 MB; encoder activations for one 384x384 line and decoder state 50-120 MB; process baseline. Beam search raises time, not much memory.' },
  { id: 'trocr-small-onnx-fp32', label: 'TrOCR-small, ONNX Runtime CPU, fp32', kind: 'text-line-model', mode: 'cpu', runtime: 'ONNX Runtime (new)', newDependency: true, download: true,
    fileMB: r(240, 260), hostPeakMB: r(420, 620), vramPeakMB: r(0, 0), perUnitMs: r(250, 800), startMs: r(1_500, 4_000), evidence: 'E', note: 'Weights 248 MB fp32.' },
  { id: 'trocr-small-torch-gpu', label: 'TrOCR-small, PyTorch CUDA', kind: 'text-line-model', mode: 'gpu', runtime: 'Python + PyTorch CUDA (new)', newDependency: true, download: true,
    fileMB: r(240, 260), hostPeakMB: r(900, 1_600), vramPeakMB: r(350, 700), perUnitMs: r(40, 150), startMs: r(5_000, 15_000), evidence: 'E',
    note: 'The GPU path costs MORE host RAM than the CPU path: Python + torch + CUDA libraries and context alone take ~0.8-1.3 GB of host memory.' },
  { id: 'trocr-base-onnx-int8', label: 'TrOCR-base (334 M), ONNX Runtime CPU, int8', kind: 'text-line-model', mode: 'cpu', runtime: 'ONNX Runtime (new)', newDependency: true, download: true,
    fileMB: r(330, 360), hostPeakMB: r(550, 850), vramPeakMB: r(0, 0), perUnitMs: r(500, 1_800), startMs: r(2_000, 5_000), evidence: 'E', note: 'Weights 334 MB int8.' },
  { id: 'trocr-base-onnx-fp32', label: 'TrOCR-base, ONNX Runtime CPU, fp32', kind: 'text-line-model', mode: 'cpu', runtime: 'ONNX Runtime (new)', newDependency: true, download: true,
    fileMB: r(1_300, 1_400), hostPeakMB: r(1_500, 1_900), vramPeakMB: r(0, 0), perUnitMs: r(1_000, 3_000), startMs: r(3_000, 8_000), evidence: 'E', note: 'Weights 1.34 GB fp32.' },
  { id: 'hmer-small-onnx', label: 'Dedicated HMER, small encoder-decoder (BTTR/CoMER/TAMER class, 6-20 M)', kind: 'math-model', mode: 'cpu', runtime: 'ONNX Runtime or PyTorch CPU (new)', newDependency: true, download: true,
    fileMB: r(25, 80), hostPeakMB: r(200, 450), vramPeakMB: r(0, 0), perUnitMs: r(200, 1_500), startMs: r(1_000, 4_000), evidence: 'E',
    note: 'Small and CPU-friendly, but Agent 8 found weights/licence problems for this class (MODEL-RESEARCH.md); with PyTorch instead of ONNX add ~400-700 MB host.' },
  { id: 'hmer-vit-onnx-int8', label: 'Dedicated HMER, ViT encoder (TexTeller class, ~300 M)', kind: 'math-model', mode: 'cpu', runtime: 'ONNX Runtime (new)', newDependency: true, download: true,
    fileMB: r(300, 350), hostPeakMB: r(500, 900), vramPeakMB: r(0, 0), perUnitMs: r(500, 2_500), startMs: r(2_000, 6_000), evidence: 'E', note: 'Parameter count not published [U]; profiled as TrOCR-base class.' },
  { id: 'vlm-2b-ollama-gpu', label: 'Small VLM 2 B class (e.g. Qwen3-VL-2B, Uni-MuMER base) Q4, Ollama, full GPU offload', kind: 'vlm', mode: 'gpu', runtime: 'Ollama (installed) + new model', newDependency: false, download: true,
    fileMB: r(1_500, 2_300), hostPeakMB: r(450, 900), vramPeakMB: r(2_200, 3_200), perUnitMs: r(1_500, 6_000), startMs: r(4_000, 12_000), evidence: 'E',
    note: 'Q4 LM weights ~1.1-1.4 GB plus an fp16 vision projector 0.4-0.9 GB; image tokens enlarge the KV cache. Host side is the runner + CUDA context. Uni-MuMER itself documents vLLM (no Windows path) [Agent 8].' },
  { id: 'vlm-2b-ollama-cpu', label: 'Small VLM 2 B class Q4, CPU only', kind: 'vlm', mode: 'cpu', runtime: 'Ollama (installed) + new model', newDependency: false, download: true,
    fileMB: r(1_500, 2_300), hostPeakMB: r(2_200, 3_200), vramPeakMB: r(0, 0), perUnitMs: r(10_000, 40_000), startMs: r(4_000, 12_000), evidence: 'E', note: 'All weights and the image encoder in RAM.' },
  { id: 'vlm-moondream-gpu', label: 'moondream-class VLM (1.9 B) Q4, Ollama GPU', kind: 'vlm', mode: 'gpu', runtime: 'Ollama (installed) + new model', newDependency: false, download: true,
    fileMB: r(1_600, 1_800), hostPeakMB: r(450, 900), vramPeakMB: r(2_000, 2_800), perUnitMs: r(1_500, 5_000), startMs: r(4_000, 10_000), evidence: 'E', note: 'No handwriting evidence (Agent 8).' },
  { id: 'vlm-4b-ollama-gpu', label: 'VLM 3-4 B class (e.g. Qwen3-VL-4B, Qwen2.5-VL-3B) Q4, Ollama GPU', kind: 'vlm', mode: 'gpu', runtime: 'Ollama (installed) + new model', newDependency: false, download: true,
    fileMB: r(3_000, 3_600), hostPeakMB: r(500, 1_000), vramPeakMB: r(3_500, 4_800), perUnitMs: r(2_000, 8_000), startMs: r(6_000, 15_000), evidence: 'E',
    note: 'Does not fit 4 GB VRAM with image tokens; partial offload moves 1-2 GB to host RAM, which does not exist at typical availability.' },
  { id: 'vlm-7b-ollama', label: 'VLM 7-8 B class Q4 (partial offload)', kind: 'vlm', mode: 'gpu', runtime: 'Ollama (installed) + new model', newDependency: false, download: true,
    fileMB: r(5_000, 6_500), hostPeakMB: r(2_500, 4_500), vramPeakMB: r(3_300, 3_700), perUnitMs: r(8_000, 40_000), startMs: r(10_000, 30_000), evidence: 'E', note: 'Most layers on the CPU.' },
  { id: 'qwen25-15b-gpu', label: 'qwen2.5:1.5b chat (installed), Ollama GPU, 4k context', kind: 'chat-llm', mode: 'gpu', runtime: 'Ollama (installed)', newDependency: false, download: false,
    fileMB: r(950, 1_000), hostPeakMB: r(300, 800), vramPeakMB: r(1_300, 1_900), perUnitMs: r(2_000, 7_000), startMs: r(3_000, 10_000), evidence: 'E',
    note: 'P7.2/P7.3 estimate (L4 declares 900 MB host). Per unit = one answer explanation.' },
  { id: 'qwen25-15b-cpu', label: 'qwen2.5:1.5b chat, CPU only', kind: 'chat-llm', mode: 'cpu', runtime: 'Ollama (installed)', newDependency: false, download: false,
    fileMB: r(950, 1_000), hostPeakMB: r(1_300, 1_800), vramPeakMB: r(0, 0), perUnitMs: r(8_000, 30_000), startMs: r(3_000, 10_000), evidence: 'E', note: 'Weights + KV cache in RAM.' },
];

export type Verdict = 'fits' | 'marginal' | 'exceeds';
export interface Assessment {
  readonly id: string; readonly availableMB: number; readonly requiredMB: number; readonly vramNeedMB: number;
  readonly ram: Verdict; readonly vram: Verdict; readonly verdict: Verdict; readonly reason: string;
}

/**
 * Admission against one available-memory reading. RAM: fits if 300 + host(hi) + transient <= available;
 * marginal if only the low estimate fits; exceeds otherwise. VRAM likewise against usable VRAM (lo/hi).
 */
export function assess(c: Candidate, availableMB: number, vramUsableMB: Range = LAPTOP.vramUsableMB, floorMB = LAPTOP.floorMB): Assessment {
  const need = (h: number) => floorMB + h + LAPTOP.bridgeTransientMB;
  const ram: Verdict = need(c.hostPeakMB.hi) <= availableMB ? 'fits' : need(c.hostPeakMB.lo) <= availableMB ? 'marginal' : 'exceeds';
  const vram: Verdict = c.vramPeakMB.hi === 0 ? 'fits'
    : c.vramPeakMB.hi <= vramUsableMB.lo ? 'fits' : c.vramPeakMB.lo <= vramUsableMB.hi ? 'marginal' : 'exceeds';
  const order: Verdict[] = ['fits', 'marginal', 'exceeds'];
  const verdict = order[Math.max(order.indexOf(ram), order.indexOf(vram))]!;
  const reason = verdict === 'fits' ? 'ok'
    : [ram !== 'fits' ? `RAM: needs ${need(c.hostPeakMB.lo)}-${need(c.hostPeakMB.hi)} MB available, has ${availableMB}` : '',
       vram !== 'fits' ? `VRAM: needs ${c.vramPeakMB.lo}-${c.vramPeakMB.hi} MB, usable ${vramUsableMB.lo}-${vramUsableMB.hi}` : ''].filter(Boolean).join('; ');
  return { id: c.id, availableMB, requiredMB: need(c.hostPeakMB.hi), vramNeedMB: c.vramPeakMB.hi, ram, vram, verdict, reason };
}

/** Two models can only be co-resident if both fit together; the project rule is one model at a time anyway. */
export function coResident(a: Candidate, b: Candidate, availableMB: number, vramUsableMB: Range = LAPTOP.vramUsableMB): boolean {
  return LAPTOP.floorMB + a.hostPeakMB.hi + b.hostPeakMB.hi + LAPTOP.bridgeTransientMB <= availableMB
    && a.vramPeakMB.hi + b.vramPeakMB.hi <= vramUsableMB.lo;
}

/**
 * RAM upgrade scenarios [E]. Assumption: the owner's other software keeps using what it uses today
 * (installed 7.9 GB minus 0.7-1.2 GB available = 6.7-7.2 GB in use); extra RAM becomes available.
 * VRAM does not change with a RAM upgrade.
 */
export function upgradeAvailable(totalGB: number): Range {
  const inUse = r(LAPTOP.totalRamMB - LAPTOP.availableMB.hi, LAPTOP.totalRamMB - LAPTOP.availableMB.lo);
  const total = totalGB * 1024;
  return r(Math.max(0, Math.round(total - inUse.hi)), Math.round(total - inUse.lo));
}

export function table(availableReadingsMB: readonly number[] = [LAPTOP.availableMB.lo, 950, LAPTOP.availableMB.hi]): Assessment[][] {
  return CANDIDATES.map((c) => availableReadingsMB.map((a) => assess(c, a)));
}

if (import.meta.main) {
  const reads = [700, 950, 1_200, upgradeAvailable(16).lo, upgradeAvailable(32).lo, upgradeAvailable(64).lo];
  console.log(`available readings (MB): ${reads.join(', ')}  (8 GB typical low/mid/high; 16/32/64 GB conservative)`);
  for (const c of CANDIDATES) console.log(`${c.id.padEnd(24)} ${reads.map((a) => assess(c, a).verdict.padEnd(8)).join(' ')}  host ${c.hostPeakMB.lo}-${c.hostPeakMB.hi} MB  vram ${c.vramPeakMB.lo}-${c.vramPeakMB.hi} MB  file ${c.fileMB ? `${c.fileMB.lo}-${c.fileMB.hi}` : '-'} MB [${c.evidence}]`);
}
