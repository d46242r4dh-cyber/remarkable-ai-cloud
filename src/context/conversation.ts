// Previous conversation context (Agent 2, F01). Stored through PrivateStore only, one record
// per notebook, so conversations of different notebooks never mix (notebook isolation).
// Turns keep only short, already-recognized text; learning memory (F27) is separate (Agent 4).
import type { NotebookHandle, PrivateStore } from '../contracts/index.ts';
import { sha256Hex } from '../activation/sha256.ts';

export interface ConversationTurn { readonly question: string; readonly answer: string; readonly at: string }

export interface ConversationMemory {
  recent(notebook: NotebookHandle, limit?: number): Promise<readonly ConversationTurn[]>;
  append(notebook: NotebookHandle, turn: ConversationTurn): Promise<void>;
  /** Deletes a notebook's history (the user can always erase it). */
  forget(notebook: NotebookHandle): Promise<void>;
}

export interface ConversationOptions {
  readonly maxTurns?: number;
  readonly maxTurnChars?: number;
  /** History is off unless enabled; with it off, nothing is stored or read. */
  readonly enabled: boolean;
}

// Opaque per-notebook key: the handle is hashed so no identifier is used as a key verbatim.
const keyFor = (n: NotebookHandle) => 'conv-v1-' + sha256Hex(n);

function parse(bytes: Uint8Array | null): ConversationTurn[] {
  if (bytes === null) return [];
  try {
    const v = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
    if (!Array.isArray(v)) return [];
    return v.filter((t): t is ConversationTurn => typeof t === 'object' && t !== null &&
      typeof (t as ConversationTurn).question === 'string' && typeof (t as ConversationTurn).answer === 'string' && typeof (t as ConversationTurn).at === 'string');
  } catch {
    return []; // corrupt history is ignored, never fatal
  }
}

export function createConversationMemory(store: PrivateStore, options: ConversationOptions): ConversationMemory {
  const maxTurns = options.maxTurns ?? 6;
  const maxChars = options.maxTurnChars ?? 1_500;
  return {
    async recent(notebook, limit = maxTurns) {
      if (!options.enabled) return [];
      return parse(await store.get('activation', keyFor(notebook))).slice(-Math.max(0, limit));
    },
    async append(notebook, turn) {
      if (!options.enabled) return;
      const turns = parse(await store.get('activation', keyFor(notebook)));
      turns.push({ question: turn.question.slice(0, maxChars), answer: turn.answer.slice(0, maxChars), at: turn.at });
      await store.put('activation', keyFor(notebook), new TextEncoder().encode(JSON.stringify(turns.slice(-maxTurns))));
    },
    async forget(notebook) {
      await store.delete('activation', keyFor(notebook));
    },
  };
}
