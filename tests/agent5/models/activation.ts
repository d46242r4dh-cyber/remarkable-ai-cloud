// Agent 5 (I2) REFERENCE MODEL, test-only. K-7 unlock baseline and handwritten locking.
// Not Agent 2's engine and not a contract: it fixes the required observable rules so the
// real engine can be checked against the same scenarios (Agent 2 owns the implementation).

export type Kind = 'ANSWER' | 'LOCK_AI' | 'UNLOCK_AI';
export interface Command { readonly kind: Kind; readonly confidence: number; readonly identity: string | null }
export interface Page { readonly index: number; readonly recognized: boolean; readonly commands: readonly Command[] }
export interface Batch { readonly notebook: string; readonly expectedPages: number; readonly pages: readonly Page[] }

export interface Lock { locked: boolean; source: 'pc' | 'handwritten' | 'exam' | 'fail-closed' | 'none'; epoch: string }
export type Note =
  | 'locked-scope' | 'lock-applied' | 'lock-old' | 'lock-unidentifiable-needs-user' | 'identity-missing'
  | 'baseline-established' | 'baseline-incomplete' | 'pre-existing' | 'unlock-not-ai-control' | 'unlock-refused' | 'unlock-applied';

export const THRESHOLD: Readonly<Record<Kind, number>> = { ANSWER: 0.9, LOCK_AI: 0.9, UNLOCK_AI: 0.95 };

export class ActivationModel {
  lock: Lock = { locked: true, source: 'fail-closed', epoch: 'e0' };   // missing state = locked
  private epochCounter = 0;
  private readonly baselines = new Map<string, Set<string>>();      // `${epoch}|${notebook}` -> identities
  private readonly consumed = new Set<string>();                    // identities already acted on (ledger)
  readonly aiControl: string;
  constructor(aiControl: string) { this.aiControl = aiControl; }

  private newEpoch(): string { return `e${++this.epochCounter}`; }

  pcLock(): void { this.lock = { locked: true, source: 'pc', epoch: this.lock.epoch }; }
  examLock(): void { this.lock = { locked: true, source: 'exam', epoch: this.lock.epoch }; }
  pcUnlock(): void { if (this.lock.source !== 'exam') this.lock = { locked: false, source: 'none', epoch: this.newEpoch() }; }

  /** Is an answer reserved under `epoch` still authorized now? */
  stillAuthorized(epoch: string): boolean { return !this.lock.locked && this.lock.epoch === epoch; }

  // I8 (S6-D01e): every index must also lie in 0..expectedPages-1, so [0, 5] of 2 pages is incomplete.
  private complete(b: Batch): boolean {
    return Number.isSafeInteger(b.expectedPages) && b.pages.length === b.expectedPages && b.pages.every((p) => p.recognized)
      && b.pages.every((p) => Number.isSafeInteger(p.index) && p.index >= 0 && p.index < b.expectedPages)
      && new Set(b.pages.map((p) => p.index)).size === b.expectedPages;
  }

  process(b: Batch): { answers: { identity: string; epoch: string }[]; notes: Note[] } {
    const notes: Note[] = [];
    const answers: { identity: string; epoch: string }[] = [];
    // 0. While locked, nothing outside the AI Control notebook is read at all (SPECIFICATION §4.2).
    if (this.lock.locked && b.notebook !== this.aiControl) { notes.push('locked-scope'); return { answers, notes }; }
    const cmds = b.pages.filter((p) => p.recognized).flatMap((p) => p.commands).filter((c) => c.confidence >= THRESHOLD[c.kind]);

    // 1. Lock commands first, in every state: a confident LOCK AI always locks, identity or not.
    for (const c of cmds.filter((x) => x.kind === 'LOCK_AI')) {
      if (c.identity !== null && this.consumed.has(c.identity)) { notes.push('lock-old'); continue; }
      if (c.identity === null) notes.push('lock-unidentifiable-needs-user');
      else this.consumed.add(c.identity);
      if (!this.lock.locked) this.lock = { locked: true, source: 'handwritten', epoch: this.lock.epoch };
      notes.push('lock-applied');
    }

    // 2. While locked, only UNLOCK AI in the AI Control notebook is considered.
    if (this.lock.locked) {
      for (const c of cmds.filter((x) => x.kind === 'UNLOCK_AI')) {
        if (c.identity === null) { notes.push('identity-missing'); continue; }
        if (this.consumed.has(c.identity)) continue;
        this.consumed.add(c.identity);
        if (this.lock.source !== 'handwritten') { notes.push('unlock-refused'); continue; }   // PC, exam, fail-closed locks need the PC
        this.lock = { locked: false, source: 'none', epoch: this.newEpoch() };
        notes.push('unlock-applied');
      }
      notes.push('locked-scope');
      return { answers, notes };
    }

    // UNLOCK AI outside a locked AI Control context is ignored.
    if (cmds.some((c) => c.kind === 'UNLOCK_AI') && b.notebook !== this.aiControl) notes.push('unlock-not-ai-control');

    // 3. Unlocked: the first look in this epoch must be a COMPLETE baseline; it answers nothing.
    const key = `${this.lock.epoch}|${b.notebook}`;
    const base = this.baselines.get(key);
    if (base === undefined) {
      if (!this.complete(b)) { notes.push('baseline-incomplete'); return { answers, notes }; }
      this.baselines.set(key, new Set(cmds.map((c) => c.identity).filter((x): x is string => x !== null)));
      notes.push('baseline-established');
      return { answers, notes };
    }

    // 4. New ANSWER commands only: identity required, not in the baseline, not consumed.
    for (const c of cmds.filter((x) => x.kind === 'ANSWER')) {
      if (c.identity === null) { notes.push('identity-missing'); continue; }
      if (base.has(c.identity) || this.consumed.has(c.identity)) { notes.push('pre-existing'); continue; }
      this.consumed.add(c.identity);
      answers.push({ identity: c.identity, epoch: this.lock.epoch });
    }
    return { answers, notes };
  }
}
