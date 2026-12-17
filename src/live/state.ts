// Live bridge: what the bridge remembers between runs, in one small JSON file in the data folder.
// Written atomically (temporary file, then rename) so a crash never leaves half a file.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { AnswerBlock, CommandKind, HandledCommand } from './reader.ts';

export interface HandledRecord extends HandledCommand {
  readonly key: string;
  readonly outcome: 'answered' | 'skipped-locked' | 'locked' | 'unlocked' | 'no-exam';
  readonly at: string;
}

export interface DocState {
  /** Last modification time seen in the listing, and when it was first seen. */
  seen: string;
  seenAt: number;
  /** Modification time of the last version that was read. */
  processed: string;
  /** When the bridge itself last added a reply page to this notebook (cloud bridge only). */
  selfWriteAt?: number;
}

export interface PendingUpload { readonly key: string; readonly title: string; readonly file: string }

/** A practice exam's answer key, kept until the student writes ANSWER KEY. */
export interface ExamKey { readonly page: number; readonly title: string; readonly blocks: readonly AnswerBlock[]; readonly at: string }

/** Optional learning memory (F27): off until the student turns it on; viewable and deletable. */
export interface TopicMemory { asked: number; checks: number; mistakes: string[]; lastAt: string }
export interface LearningMemory { enabled: boolean; topics: Record<string, TopicMemory> }

export interface LiveState {
  v: 1;
  locked: boolean;
  docs: Record<string, DocState>;
  handled: Record<string, HandledRecord[]>;
  pending: PendingUpload[];
  /** Latest practice exam key per notebook. */
  examKeys: Record<string, ExamKey>;
  memory: LearningMemory;
  /** Page keywords per notebook, for SEARCH (kept on the laptop only). */
  index: Record<string, { name: string; pages: { page: number; topics: string }[] }>;
  /** Optional automatic mode (F12, off by default): a line ending in "= ?" is answered without ANSWER. */
  autoEquals: boolean;
  baselineDone: boolean;
}

export function emptyState(): LiveState {
  return { v: 1, locked: false, docs: {}, handled: {}, pending: [], examKeys: {}, memory: { enabled: false, topics: {} }, index: {}, autoEquals: false, baselineDone: false };
}

export function defaultDataDir(): string {
  if (process.env.BRIDGE_DATA_DIR) return process.env.BRIDGE_DATA_DIR;
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) return join(process.env.LOCALAPPDATA, 'remarkable-ai-bridge', 'live');
  return join(homedir(), '.remarkable-ai-bridge', 'live');
}

export function normalizeQuestion(q: string): string {
  return q.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '');
}

/** Stable key of one command: the same handwritten command never gets two replies. */
export function commandKey(docId: string, page: number, kind: CommandKind, question: string): string {
  return createHash('sha256').update(`${docId}|${page}|${kind}|${kind === 'LOCK_AI' || kind === 'UNLOCK_AI' ? '' : normalizeQuestion(question)}`).digest('hex').slice(0, 32);
}

export class StateFile {
  readonly path: string;
  readonly dir: string;
  constructor(dir: string) {
    this.dir = dir;
    mkdirSync(dir, { recursive: true });
    mkdirSync(join(dir, 'outbox'), { recursive: true });
    this.path = join(dir, 'state.json');
  }

  load(): LiveState {
    if (!existsSync(this.path)) return emptyState();
    const raw = JSON.parse(readFileSync(this.path, 'utf8')) as Partial<LiveState>;
    if (raw.v !== 1) throw new Error(`unknown state file version in ${this.path}`);
    return { ...emptyState(), ...raw } as LiveState;
  }

  save(state: LiveState): void {
    const tmp = `${this.path}.tmp`;
    writeFileSync(tmp, JSON.stringify(state, null, 1));
    renameSync(tmp, this.path);
  }

  outboxPath(key: string): string { return join(this.dir, 'outbox', `${key}.pdf`); }
}

/** Records what a command shows about the student's learning (only when the memory is on). */
export function remember(memory: LearningMemory, topic: string | undefined, mistakes: readonly string[] | undefined, checked: boolean, at: string): void {
  if (!memory.enabled || !topic) return;
  const t = memory.topics[topic] ??= { asked: 0, checks: 0, mistakes: [], lastAt: at };
  t.asked++;
  if (checked) t.checks++;
  for (const m of mistakes ?? []) t.mistakes.push(m);
  t.mistakes = t.mistakes.slice(-10);
  t.lastAt = at;
  const names = Object.keys(memory.topics);
  if (names.length > 200) {
    names.sort((a, b) => memory.topics[a]!.lastAt.localeCompare(memory.topics[b]!.lastAt));
    for (const n of names.slice(0, names.length - 200)) delete memory.topics[n];
  }
}

/** The learning notes given to the AI: weakest topics first. Empty when the memory is off or empty. */
export function memoryNotes(memory: LearningMemory): string {
  if (!memory.enabled) return '';
  const rows = Object.entries(memory.topics)
    .sort(([, a], [, b]) => b.mistakes.length - a.mistakes.length || b.asked - a.asked)
    .slice(0, 15);
  if (rows.length === 0) return '';
  return 'Learning notes about this student (use them to adapt explanations and for PRACTICE):\n' + rows
    .map(([name, t]) => `- ${name}: asked ${t.asked} time(s)${t.mistakes.length ? `; recent mistakes: ${[...new Set(t.mistakes)].slice(-5).join('; ')}` : ''}`).join('\n');
}

/** Local search over the page keywords of every notebook read so far. */
export function searchIndex(index: LiveState['index'], query: string, limit = 15): { notebook: string; page: number; topics: string }[] {
  const words = query.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1);
  if (words.length === 0) return [];
  const hits: { notebook: string; page: number; topics: string; score: number }[] = [];
  for (const nb of Object.values(index)) {
    for (const p of nb.pages) {
      const t = p.topics.toLowerCase();
      const score = words.filter((w) => t.includes(w)).length;
      if (score > 0) hits.push({ notebook: nb.name, page: p.page, topics: p.topics, score });
    }
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit).map(({ score: _s, ...h }) => h);
}

/** Similarity of two questions as read (0..1, Dice coefficient on letter pairs), robust to small reading differences. */
export function questionSimilarity(a: string, b: string): number {
  const x = normalizeQuestion(a), y = normalizeQuestion(b);
  if (x === y) return 1;
  if (x.length < 2 || y.length < 2) return 0;
  const pairs = (s: string) => { const m = new Map<string, number>(); for (let i = 0; i < s.length - 1; i++) { const k = s.slice(i, i + 2); m.set(k, (m.get(k) ?? 0) + 1); } return m; };
  const px = pairs(x), py = pairs(y);
  let common = 0;
  for (const [k, n] of px) common += Math.min(n, py.get(k) ?? 0);
  return (2 * common) / (x.length - 1 + y.length - 1);
}

/** True when this command was already handled, allowing for the AI reading the same handwriting slightly differently. */
export function alreadyHandled(handled: readonly HandledRecord[], key: string, page: number, kind: CommandKind, question: string): boolean {
  const digits = (q: string) => q.replace(/[^0-9]/g, '');
  return handled.some((h) => h.key === key || (h.page === page && h.kind === kind && (kind === 'LOCK_AI' || kind === 'UNLOCK_AI'
    // Numbers must match exactly: "Solve 2x = 4" and "Solve 2x = 6" are different questions.
    || (digits(h.question) === digits(question) && questionSimilarity(h.question, question) >= 0.8))));
}
