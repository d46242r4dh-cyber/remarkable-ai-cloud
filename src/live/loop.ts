// Live bridge: the polling loop. Watches the tablet's notebooks, reads a notebook once the
// student stops writing in it, answers new ANSWER commands and uploads each reply as a new PDF.
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { TabletClient } from './usb.ts';
import type { AnswerBlock, FoundCommand, NotebookReader } from './reader.ts';
import { ReaderError } from './reader.ts';
import type { HandledRecord, LiveState, StateFile } from './state.ts';
import { alreadyHandled, commandKey, memoryNotes, remember, searchIndex } from './state.ts';
import { fitsTextPage, renderDocument, renderReply, replyLabel, replyParagraphs, replyTitle } from './render.ts';

export interface LoopOptions {
  readonly tablet: TabletClient;
  readonly reader: NotebookReader;
  readonly store: StateFile;
  readonly log?: (line: string) => void;
  /** A notebook must stay unchanged this long before it is read (the student has stopped writing). */
  readonly settleMs?: number;
  /** Answer what is already on the tablet at the first start, instead of only new writing. */
  readonly scanExisting?: boolean;
  readonly now?: () => Date;
  /** Least time between two AI requests (the free tier allows about 5 a minute). */
  readonly minReadGapMs?: number;
  /** false: never write into the notebook, always send a PDF (default: write when the tablet client can). */
  readonly inNotebook?: boolean;
}

/** Sent with each request only while the optional automatic mode is on. */
export const AUTO_EQUALS_NOTE = 'Automatic calculation is ON: a handwritten line that ends in "= ?" (an expression or equation followed by an equals sign and a question mark) also counts as an ANSWER command for that line, with mode "answer". Report it as kind ANSWER on its page, with the line as the question. Keep the reply short: the result, then at most three steps.';

export interface PassReport {
  readonly read: number; readonly answered: number; readonly errors: number;
  /** Notebooks with a change that is still waiting to be read (settling, or spaced out after another read). */
  readonly pending: number;
}

export class LiveBridge {
  private state: LiveState;
  private readonly log: (line: string) => void;
  private readonly settleMs: number;
  private readonly now: () => Date;
  private lastReadAt = -Infinity;
  /** After an AI or download failure, reading pauses until this time; the pause doubles each time, up to 30 minutes. */
  private pausedUntil = -Infinity;
  private pauseMs = 0;

  private readonly o: LoopOptions;
  /** Reply pages added to the notebook being processed (cloud bridge). */
  private insertedPages = 0;

  constructor(o: LoopOptions) {
    this.o = o;
    this.state = o.store.load();
    this.log = o.log ?? ((l) => console.log(l));
    this.settleMs = o.settleMs ?? 20_000;
    this.now = o.now ?? (() => new Date());
  }

  get locked(): boolean { return this.state.locked; }
  snapshot(): LiveState { return structuredClone(this.state); }

  setAutoEquals(on: boolean): void {
    this.state.autoEquals = on;
    this.o.store.save(this.state);
  }

  setMemory(enabled: boolean, clear = false): void {
    this.state.memory.enabled = enabled;
    if (clear) this.state.memory.topics = {};
    this.o.store.save(this.state);
  }

  setLocked(locked: boolean): void {
    this.state.locked = locked;
    this.o.store.save(this.state);
  }

  /** One pass: retry pending uploads, list the tablet, read every settled changed notebook. */
  async pass(signal?: AbortSignal): Promise<PassReport> {
    let read = 0, answered = 0, errors = 0, pending = 0;
    answered += await this.flushOutbox(signal);
    const entries = await this.o.tablet.listAll(signal);
    const notebooks = entries.filter((e) => e.kind === 'notebook');
    const t = this.now().getTime();

    if (!this.state.baselineDone) {
      for (const n of notebooks) {
        this.state.docs[n.id] = { seen: n.modified, seenAt: t, processed: this.o.scanExisting ? '' : n.modified };
      }
      this.state.baselineDone = true;
      this.o.store.save(this.state);
      this.log(this.o.scanExisting
        ? `Found ${notebooks.length} notebooks. Reading each once it is settled.`
        : `Found ${notebooks.length} notebooks. Watching for new writing (existing pages are left alone).`);
      if (!this.o.scanExisting) return { read, answered, errors, pending };
    }

    for (const n of notebooks) {
      const d = this.state.docs[n.id] ??= { seen: n.modified, seenAt: t, processed: '' };
      if (d.seen !== n.modified) {
        // The change right after the bridge added its own reply page is that page arriving, not new writing.
        const own = d.selfWriteAt !== undefined && t - d.selfWriteAt < 90_000;
        // Said once per burst of writing: only when the version before this one had been read.
        if (own) this.log(`The reply page arrived in "${n.name}".`);
        else if (d.processed === d.seen) this.log(`New writing seen in "${n.name}".`);
        if (own) d.processed = n.modified; else pending++;
        delete d.selfWriteAt;
        d.seen = n.modified; d.seenAt = t; this.o.store.save(this.state); continue;
      }
      if (d.processed === n.modified) continue;
      if (t - d.seenAt < this.settleMs) { pending++; continue; }
      if (t < this.pausedUntil) break;
      if (t - this.lastReadAt < (this.o.minReadGapMs ?? 13_000)) { pending++; break; } // the rest waits for the next pass
      this.lastReadAt = t;
      try {
        read++;
        this.insertedPages = 0;
        answered += await this.processNotebook(n.id, n.name, signal);
        d.processed = n.modified;
        if (this.insertedPages > 0) d.selfWriteAt = this.now().getTime();
        this.o.store.save(this.state);
        this.pauseMs = 0;
      } catch (e) {
        errors++;
        if (signal?.aborted) throw e;
        if (e instanceof ReaderError && (e.code === 'too-large' || e.code === 'bad-output' || e.code === 'no-key')) {
          this.log(`Could not handle "${n.name}": ${(e as Error).message}`);
          d.processed = n.modified; // do not retry the same version forever
          this.o.store.save(this.state);
          continue;
        }
        // Quota, network or tablet trouble: wait, then try again (1, 2, 4 ... 30 minutes; quota starts at 5).
        const quota = e instanceof ReaderError && e.code === 'quota';
        this.pauseMs = Math.min(30 * 60_000, Math.max(quota ? 5 * 60_000 : 60_000, this.pauseMs * 2));
        this.pausedUntil = t + this.pauseMs;
        this.log(quota
          ? `Free AI quota used up for now; trying "${n.name}" again in ${Math.round(this.pauseMs / 60_000)} min.`
          : `Could not handle "${n.name}" (${(e as Error).message}); trying again in ${Math.round(this.pauseMs / 60_000)} min.`);
        break;
      }
    }
    return { read, answered, errors, pending };
  }

  private async processNotebook(id: string, name: string, signal?: AbortSignal): Promise<number> {
    const pdf = await this.o.tablet.downloadPdf(id, signal);
    const handled = this.state.handled[id] ?? [];
    const found = await this.o.reader.read(pdf, handled, {
      notes: [memoryNotes(this.state.memory), this.state.autoEquals ? AUTO_EQUALS_NOTE : ''].filter(Boolean).join('\n\n') || undefined,
      signal,
      onIndex: (pages) => { if (pages.length > 0) this.state.index[id] = { name, pages: [...pages] }; },
    });
    found.sort((a, b) => a.page - b.page);
    let answered = 0;
    let fresh = 0;
    for (const read of found) {
      // Reply pages added earlier in this pass moved the later pages down.
      const cmd = this.insertedPages > 0 ? { ...read, page: read.page + this.insertedPages } : read;
      const key = commandKey(id, cmd.page, cmd.kind, cmd.question);
      if (alreadyHandled(handled, key, cmd.page, cmd.kind, cmd.question)) continue;
      fresh++;
      const outcome = await this.apply(id, name, cmd, key, signal);
      if (outcome === 'answered') answered++;
      (this.state.handled[id] ??= []).push({ key, page: cmd.page, kind: cmd.kind, question: cmd.question.slice(0, 300), outcome, at: this.now().toISOString() });
      this.o.store.save(this.state);
    }
    this.log(`Read "${name}": ${found.length} command(s) seen, ${fresh} new.`);
    return answered;
  }

  private async apply(id: string, name: string, cmd: FoundCommand, key: string, signal?: AbortSignal): Promise<HandledRecord['outcome']> {
    if (cmd.kind === 'LOCK_AI') { this.state.locked = true; this.log(`LOCK AI seen in "${name}" p${cmd.page}: answering is off.`); return 'locked'; }
    if (cmd.kind === 'UNLOCK_AI') { this.state.locked = false; this.log(`UNLOCK AI seen in "${name}" p${cmd.page}: answering is on.`); return 'unlocked'; }
    if (this.state.locked) { this.log(`${cmd.kind.replace('_', ' ')} in "${name}" p${cmd.page} ignored: the AI is locked.`); return 'skipped-locked'; }
    const now = this.now();
    if (cmd.kind === 'ANSWER_KEY') {
      const exam = this.state.examKeys[id];
      if (!exam) { this.log(`ANSWER KEY in "${name}" p${cmd.page}: no practice exam from this notebook yet.`); return 'no-exam'; }
      const title = replyTitle({ kind: 'ANSWER_KEY', page: exam.page, title: exam.title }, now, true);
      if (await this.writeIntoNotebook(id, name, cmd.page, replyLabel(cmd, true), '', exam.blocks, signal)) return 'answered';
      await this.queue(key, title, renderDocument({ title, question: '', questionLabel: '', blocks: exam.blocks }, key, this.o.reader.name), signal);
      this.log(`Sent the exam key in "${name}": ${title}`);
      return 'answered';
    }
    const title = replyTitle(cmd, now);
    let reply = cmd;
    if (cmd.kind === 'SEARCH') {
      const others = searchIndex(Object.fromEntries(Object.entries(this.state.index).filter(([k]) => k !== id)), cmd.question);
      reply = { ...cmd, blocks: [...cmd.blocks, { type: 'heading', text: 'In your other notebooks' },
        ...(others.length === 0
          ? [{ type: 'paragraph' as const, text: 'No matches in the other notebooks read so far.' }]
          : others.map((h) => ({ type: 'paragraph' as const, text: `${h.notebook}, page ${h.page}: ${h.topics}` })))] };
    }
    if (!await this.writeIntoNotebook(id, name, cmd.page, replyLabel(cmd), cmd.question, reply.blocks, signal)) {
      await this.queue(key, title, renderReply(reply, key, now, this.o.reader.name), signal);
    }
    remember(this.state.memory, cmd.topic, cmd.mistakes, cmd.mode === 'check', now.toISOString());
    if ((cmd.kind === 'PRACTICE_EXAM' || cmd.kind === 'PRACTICE') && cmd.keyBlocks) {
      this.state.examKeys[id] = { page: cmd.page, title: cmd.title, blocks: cmd.keyBlocks, at: now.toISOString() };
      this.o.store.save(this.state);
    }
    this.log(`Answered "${name}" p${cmd.page}: ${title}`);
    return 'answered';
  }

  /**
   * Cloud bridge: adds the reply as a typed page right after the question's page. Returns false
   * (so the reply goes out as a PDF instead) when the tablet client cannot, the reply has a
   * graph or figure, or the write fails.
   */
  private async writeIntoNotebook(id: string, name: string, page: number, label: string, question: string, blocks: readonly AnswerBlock[], signal?: AbortSignal): Promise<boolean> {
    if (!this.o.tablet.appendTextPage || this.o.inNotebook === false || !fitsTextPage(blocks)) return false;
    try {
      await this.o.tablet.appendTextPage(id, page, replyParagraphs(label, question, blocks), signal);
    } catch (e) {
      if (signal?.aborted) throw e;
      this.log(`Could not add the reply page to "${name}" (${(e as Error).message}); sending a PDF instead.`);
      return false;
    }
    // Pages after the new one moved down by one: keep the records of handled commands on their pages.
    for (const h of this.state.handled[id] ?? []) {
      if (h.page > page) { (h as { page: number }).page = h.page + 1; (h as { key: string }).key = commandKey(id, h.page, h.kind, h.question); }
    }
    const exam = this.state.examKeys[id];
    if (exam && exam.page > page) this.state.examKeys[id] = { ...exam, page: exam.page + 1 };
    const idx = this.state.index[id];
    if (idx) this.state.index[id] = { ...idx, pages: idx.pages.map((p) => (p.page > page ? { ...p, page: p.page + 1 } : p)) };
    this.insertedPages++;
    this.o.store.save(this.state);
    return true;
  }

  private async queue(key: string, title: string, pdf: Uint8Array, signal?: AbortSignal): Promise<void> {
    const file = this.o.store.outboxPath(key);
    writeFileSync(file, pdf);
    this.state.pending.push({ key, title, file });
    this.o.store.save(this.state);
    await this.flushOutbox(signal);
  }

  /** Uploads replies waiting in the outbox. A failed upload stays there and is retried next pass. */
  private async flushOutbox(signal?: AbortSignal): Promise<number> {
    let sent = 0;
    while (this.state.pending.length > 0) {
      const p = this.state.pending[0]!;
      try {
        await this.o.tablet.uploadPdf(p.title, readFileSync(p.file), signal);
      } catch (e) {
        if (signal?.aborted) throw e;
        this.log(`Upload of "${p.title}" failed (${(e as Error).message}); will retry.`);
        return sent;
      }
      this.state.pending.shift();
      this.o.store.save(this.state);
      rmSync(p.file, { force: true });
      sent++;
    }
    return sent;
  }
}
