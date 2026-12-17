// Deterministic synthetic notebook corpus for Agent 11 search research (F11.2).
// Invented academic vocabulary with a Zipf-like frequency distribution; no real notes.
import type { Record2, Subject } from '../../../prototypes/agent11/searchV2.ts';

/** mulberry32: small deterministic PRNG (seeded; reproducible across runs and machines). */
export function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SUBJECT_WORDS: Readonly<Record<Exclude<Subject, 'general'>, readonly string[]>> = {
  physics: ['force', 'mass', 'acceleration', 'velocity', 'momentum', 'energy', 'kinetic', 'potential', 'friction', 'gravity', 'impulse', 'torque', 'power', 'work', 'voltage', 'current', 'resistance', 'circuit', 'wave', 'frequency', 'wavelength', 'projectile', 'vector', 'displacement', 'newton', 'joule', 'watt', 'ohm', 'inertia', 'equilibrium'],
  biology: ['cell', 'membrane', 'nucleus', 'mitochondria', 'atp', 'enzyme', 'substrate', 'protein', 'dna', 'gene', 'allele', 'chromosome', 'mitosis', 'meiosis', 'photosynthesis', 'chloroplast', 'respiration', 'glucose', 'osmosis', 'diffusion', 'homeostasis', 'hormone', 'neuron', 'ecosystem', 'population', 'evolution', 'selection', 'mutation', 'ribosome', 'transcription'],
  mathematics: ['equation', 'function', 'derivative', 'integral', 'limit', 'quadratic', 'polynomial', 'factor', 'root', 'slope', 'intercept', 'matrix', 'vector', 'probability', 'variance', 'sequence', 'series', 'logarithm', 'exponent', 'sine', 'cosine', 'angle', 'triangle', 'theorem', 'proof', 'inequality', 'domain', 'range', 'asymptote', 'parabola'],
  chemistry: ['mole', 'molar', 'reaction', 'reactant', 'product', 'catalyst', 'equilibrium', 'acid', 'base', 'ph', 'oxidation', 'reduction', 'electron', 'ion', 'bond', 'covalent', 'ionic', 'enthalpy', 'entropy', 'titration', 'solution', 'concentration', 'isotope', 'periodic', 'valence', 'compound', 'element', 'molecule', 'gas', 'pressure'],
};
const COMMON = ['the', 'and', 'is', 'of', 'to', 'in', 'we', 'find', 'given', 'so', 'then', 'therefore', 'because', 'example', 'note', 'question', 'answer', 'step', 'remember', 'definition', 'units', 'value', 'result', 'check', 'graph', 'table', 'diagram', 'label', 'compare', 'explain'];

/** Filler vocabulary (pseudo-words) gives a realistic long tail of rare terms. */
function filler(rand: () => number, n: number): string[] {
  const syl = ['ka', 'lo', 'mi', 'ne', 'ra', 'tu', 'vi', 'so', 'pe', 'da', 'ri', 'xo', 'be', 'fu'];
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    let w = '';
    const len = 2 + Math.floor(rand() * 3);
    for (let j = 0; j < len; j++) w += syl[Math.floor(rand() * syl.length)];
    out.push(w);
  }
  return out;
}

const FORMULAS: Readonly<Record<Exclude<Subject, 'general'>, readonly string[]>> = {
  physics: ['F = m a', 'E_k = \\frac{1}{2} m v^2', 'p = m v', 'V = I R', 'W = F d', 'v = v_0 + a t', 'P = \\frac{W}{t}', '\\omega = 2 \\pi f'],
  biology: ['N_t = N_0 e^{r t}', 'p^2 + 2 p q + q^2 = 1', 'R = \\frac{O_2}{CO_2}'],
  mathematics: ['x^2 - 5 x + 6 = 0', 'y = m x + b', '\\frac{d}{dx} x^n = n x^{n-1}', 'a^2 + b^2 = c^2', '\\sin^2 \\theta + \\cos^2 \\theta = 1'],
  chemistry: ['n = \\frac{m}{M}', 'c = \\frac{n}{V}', 'P V = n R T', 'pH = -\\log c'],
};

export interface CorpusOptions { readonly pages: number; readonly notebooks: number; readonly seed?: number; readonly wordsPerPage?: number }

/** Builds `pages` synthetic records spread over `notebooks`, ≈ wordsPerPage words in ~8 blocks. */
export function syntheticCorpus(o: CorpusOptions): Record2[] {
  const rand = prng(o.seed ?? 11);
  const tail = filler(rand, 4000);
  const subjects: Exclude<Subject, 'general'>[] = ['physics', 'biology', 'mathematics', 'chemistry'];
  const zipf = (n: number): number => Math.min(n - 1, Math.floor(n * rand() ** 2.2));
  const words = o.wordsPerPage ?? 160;
  const out: Record2[] = [];
  for (let i = 0; i < o.pages; i++) {
    const nb = i % o.notebooks;
    const subject = subjects[nb % subjects.length]!;
    const lex = SUBJECT_WORDS[subject];
    const blocks: { kind: 'text' | 'math'; content: string; confidence: number }[] = [];
    let remaining = words;
    while (remaining > 0) {
      const len = Math.min(remaining, 12 + Math.floor(rand() * 16));
      const ws: string[] = [];
      for (let k = 0; k < len; k++) {
        const r = rand();
        ws.push(r < 0.45 ? COMMON[zipf(COMMON.length)]! : r < 0.85 ? lex[zipf(lex.length)]! : tail[zipf(tail.length)]!);
      }
      blocks.push({ kind: 'text', content: ws.join(' '), confidence: rand() < 0.08 ? 0.45 : 0.75 + rand() * 0.25 });
      remaining -= len;
      if (rand() < 0.3) blocks.push({ kind: 'math', content: FORMULAS[subject][Math.floor(rand() * FORMULAS[subject].length)]!, confidence: 0.7 + rand() * 0.3 });
    }
    const day = 1 + (i % 28);
    const month = 1 + (Math.floor(i / 28) % 12);
    out.push({
      notebook: `nb_syn_${nb}`, pageKey: `pg_syn_${i}`, pageIndex: Math.floor(i / o.notebooks), snapshot: `snap_syn_${nb}_1`,
      date: `2026-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      source: rand() < 0.1 ? 'ai-response' : rand() < 0.1 ? 'class-note' : 'note', subject, topics: [], blocks,
    });
  }
  return out;
}
