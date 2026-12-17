// Agent 7 benchmark framework: deterministic SYNTHETIC fixtures.
// No real notebook content, names or identifiers. Every string below is generated.
// Shapes follow the shared contracts on main (src/contracts/), read-only.

import { createRng, type Rng } from './prng.ts';

export const PAGE_W = 1404;   // reMarkable 2 page coordinates (src/contracts/device.ts)
export const PAGE_H = 1872;

export interface Pt { readonly x: number; readonly y: number; readonly pressure?: number }
export interface Stroke { readonly points: readonly Pt[] }
export interface Page { readonly pageIndex: number; readonly width: number; readonly height: number; readonly strokes: readonly Stroke[] }

/** Stroke density presets (theoretical; real density is a required physical measurement). */
export const DENSITY = {
  question: { strokes: 40, points: 60 },     // a short handwritten question + ANSWER
  typical: { strokes: 250, points: 70 },     // half-filled page of notes
  dense: { strokes: 700, points: 90 },       // full page of dense notes / worked maths
} as const;
export type Density = keyof typeof DENSITY;

function stroke(rng: Rng, nPoints: number, ox: number, oy: number): Stroke {
  const pts: Pt[] = [];
  let x = ox, y = oy;
  for (let i = 0; i < nPoints; i++) {
    x = Math.min(PAGE_W - 1, Math.max(0, x + (rng.next() - 0.3) * 6));
    y = Math.min(PAGE_H - 1, Math.max(0, y + (rng.next() - 0.5) * 6));
    pts.push({ x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, pressure: Math.round(rng.next() * 100) / 100 });
  }
  return { points: pts };
}

export function syntheticPage(seed: number, pageIndex: number, density: Density): Page {
  const rng = createRng(seed * 7919 + pageIndex);
  const d = DENSITY[density];
  const strokes: Stroke[] = [];
  const lines = Math.max(1, Math.ceil(d.strokes / 25));
  for (let i = 0; i < d.strokes; i++) {
    const line = i % lines;
    strokes.push(stroke(rng, d.points, 80 + ((i * 47) % (PAGE_W - 200)), 100 + line * ((PAGE_H - 200) / lines)));
  }
  return { pageIndex, width: PAGE_W, height: PAGE_H, strokes };
}

export function syntheticNotebook(seed: number, pages: number, density: Density): Page[] {
  return Array.from({ length: pages }, (_, i) => syntheticPage(seed, i, density));
}

export interface Block { readonly kind: 'text' | 'math' | 'diagram'; readonly content: string; readonly confidence: number; readonly bbox: { x: number; y: number; width: number; height: number } }

const WORDS = ['synthetic', 'value', 'find', 'explain', 'the', 'rate', 'of', 'change', 'when', 'given', 'show', 'that', 'model', 'term', 'process', 'energy', 'force', 'cell'];

export function syntheticText(rng: Rng, words: number): string {
  return Array.from({ length: words }, () => rng.pick(WORDS)).join(' ');
}

/** A recognition result for one page: question lines, optional math lines, then ANSWER on its own line. */
export function syntheticRecognition(seed: number, opts: { textLines: number; mathLines: number; contextLines: number }): { snapshot: string; pageIndex: number; blocks: Block[] } {
  const rng = createRng(seed);
  const blocks: Block[] = [];
  let y = 80;
  const push = (kind: Block['kind'], content: string, confidence = 0.97): void => {
    blocks.push({ kind, content, confidence, bbox: { x: 80, y, width: 1100, height: 60 } }); y += 70;
  };
  for (let i = 0; i < opts.contextLines; i++) push('text', syntheticText(rng, 9), 0.9);
  for (let i = 0; i < opts.textLines; i++) push('text', syntheticText(rng, 8));
  for (let i = 0; i < opts.mathLines; i++) push('math', `${rng.int(2, 9)}x^{2} + ${rng.int(1, 20)}x - ${rng.int(1, 30)} = ${rng.int(0, 9)}`);
  push('text', 'ANSWER', 0.98);
  return { snapshot: 'snapshot-synthetic-0001', pageIndex: 0, blocks };
}

export interface LearningRecord { readonly topic: string; readonly at: number; readonly outcome: 'correct' | 'incorrect' | 'hint'; readonly errorKind: string | null }

export function syntheticHistory(seed: number, n: number, topics = 60): LearningRecord[] {
  const rng = createRng(seed);
  const out: LearningRecord[] = [];
  let t = 1_700_000_000_000;
  for (let i = 0; i < n; i++) {
    t += rng.int(10_000, 3_600_000);
    out.push({ topic: `topic-${rng.int(1, topics)}`, at: t, outcome: rng.pick(['correct', 'correct', 'incorrect', 'hint'] as const), errorKind: rng.next() < 0.2 ? `error-kind-${rng.int(1, 8)}` : null });
  }
  return out;
}

export interface Card { readonly id: number; ease: number; interval: number; reps: number; due: number }

export function syntheticDeck(seed: number, n: number): Card[] {
  const rng = createRng(seed);
  return Array.from({ length: n }, (_, id) => ({ id, ease: 2.5, interval: rng.int(0, 60), reps: rng.int(0, 10), due: rng.int(-10, 60) }));
}

export interface Topic { readonly id: string; readonly weight: number; readonly mastery: number; readonly minutes: number }

export function syntheticTopics(seed: number, n: number): Topic[] {
  const rng = createRng(seed);
  return Array.from({ length: n }, (_, i) => ({ id: `topic-${i}`, weight: 1 + rng.int(0, 4), mastery: rng.next(), minutes: rng.int(10, 90) }));
}

export interface KbEntry { readonly term: string; readonly aliases: readonly string[]; readonly text: string }

export function syntheticKnowledgeBase(seed: number, n: number): KbEntry[] {
  const rng = createRng(seed);
  return Array.from({ length: n }, (_, i) => ({ term: `term${i}`, aliases: [`alias${i}a`, `alias${i}b`], text: syntheticText(rng, 40) }));
}
