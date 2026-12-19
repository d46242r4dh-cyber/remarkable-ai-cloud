// The trial that decides whether replies may be written into notebooks.
//
// An earlier version typed replies into notebooks, and the owner's tablet could not open those
// pages. So nothing is written into a real notebook until the tablet has shown that it opens
// the pages the bridge now writes. The owner makes a notebook named "Bridge test"; the bridge
// adds six test pages to it, each written a little differently (trialPages.ts), and never
// reads or answers that notebook. The owner draws a tick on each page the tablet shows. Ink on
// a page proves the tablet opened it and could save it again. Once the two pages written the
// way real replies are (B and D) carry ink, replies go into the notebook they were asked in.
//
// The safety net: test pages that get no ink within an hour are taken back out by the bridge
// itself, in case the tablet cannot open them (pages it could not open may have stopped its
// sync in December 2026). Opening the notebook again afterwards puts them back, a few times.
//
// Nothing here loads the cloud library, so the app loads where it is not installed.

/** The ways a test page is written, in page order (letters A to F on the pages). */
export type TrialKind = 'plain' | 'reply' | 'library' | 'long' | 'drawn' | 'older';

const LETTERS: Record<TrialKind, string> = { plain: 'A', reply: 'B', library: 'C', long: 'D', drawn: 'E', older: 'F' };

/** Both must carry the owner's ink before replies go into notebooks. */
const PROOF: readonly TrialKind[] = ['reply', 'long'];

export interface TrialPageRecord {
  readonly id: string;
  readonly kind: TrialKind;
  /** Lines the bridge itself drew on the page (ink beyond these is the owner's). */
  readonly strokes: number;
}

export interface TrialState {
  /** The notebooks that got test pages, by id. */
  notebooks: Record<string, {
    /** When the test pages were (last) put in (ISO time). */
    addedAt: string;
    pages: TrialPageRecord[];
    /** The notebook's version when its pages were last looked at. */
    seen?: string;
    /** The kinds of the test pages that carry the owner's ink. */
    inked: TrialKind[];
    /** How many times the test pages were put in (1 when left out). */
    rounds?: number;
    /** When test pages without ink were taken back out (ISO time); unset while they are in. */
    takenBackAt?: string;
  }>;
  /** When the tablet was first seen to have opened the reply pages (ISO time). */
  provenAt?: string;
}

/** A notebook named for the trial, as the last listing shows it. */
export interface TrialNotebook {
  readonly id: string;
  /** Its version: changes with every change to the notebook. */
  readonly hash: string;
  /** When the tablet last had it open (ISO time), if it says. */
  readonly opened?: string;
}

/** What the trial needs from the tablet client (CloudTablet). */
export interface TrialTablet {
  trialNotebooks(): readonly TrialNotebook[];
  addTrialPages(id: string): Promise<TrialPageRecord[]>;
  /** How many lines each page holds now. */
  strokeCounts(id: string, pages: readonly string[]): Promise<Map<string, number>>;
  /** Takes back out the test pages nobody else wrote on. */
  takeBackTrialPages(id: string): Promise<{ found: number; removed: number }>;
}

/** Test pages without any ink are taken back out after this long. */
export const TAKE_BACK_AFTER_MS = 60 * 60_000;
/** The test pages are put into one notebook at most this many times. */
export const MAX_ROUNDS = 3;

/** True for the name the owner gives the notebook the test pages go into. */
export function isTrialName(name: string): boolean {
  return name.toLowerCase().replace(/[^a-z]/g, '') === 'bridgetest';
}

export const letters = (kinds: readonly TrialKind[]): string => kinds.map((k) => LETTERS[k]).sort().join(', ');

/**
 * One look at the trial notebooks: adds the test pages to a new one, notes which test pages the
 * owner has written on, and takes pages without any ink back out after an hour. Returns true
 * when the state changed.
 */
export async function trialStep(tablet: TrialTablet, state: TrialState, now: Date, say: (line: string) => void): Promise<boolean> {
  let changed = false;
  for (const nb of tablet.trialNotebooks()) {
    const rec = state.notebooks[nb.id];
    if (!rec) {
      const pages = await tablet.addTrialPages(nb.id);
      state.notebooks[nb.id] = { addedAt: now.toISOString(), pages, inked: [] };
      say(`Test notebook: ${pages.length} test pages added (${letters(pages.map((p) => p.kind))}).`);
      changed = true;
      continue;
    }
    if (rec.takenBackAt) {
      // The owner came back to the notebook: the test pages go in again.
      if ((rec.rounds ?? 1) >= MAX_ROUNDS || !nb.opened || nb.opened <= rec.takenBackAt) continue;
      rec.pages = await tablet.addTrialPages(nb.id);
      rec.addedAt = now.toISOString();
      rec.rounds = (rec.rounds ?? 1) + 1;
      delete rec.takenBackAt;
      delete rec.seen;
      say(`Test notebook: opened again, ${rec.pages.length} test pages added again (time ${rec.rounds} of ${MAX_ROUNDS}).`);
      changed = true;
      continue;
    }
    if (rec.seen !== nb.hash) {
      const counts = await tablet.strokeCounts(nb.id, rec.pages.map((p) => p.id));
      const inked = rec.pages.filter((p) => (counts.get(p.id) ?? 0) > p.strokes).map((p) => p.kind);
      // Ink stays counted even if a later look finds the page erased or deleted: it was opened.
      const all = rec.pages.map((p) => p.kind).filter((k) => rec.inked.includes(k) || inked.includes(k));
      if (all.length !== rec.inked.length) say(`Test notebook: ink seen on test page(s) ${letters(all)}.`);
      rec.inked = all;
      rec.seen = nb.hash;
      changed = true;
      if (!state.provenAt && PROOF.every((k) => all.includes(k))) {
        state.provenAt = now.toISOString();
        say('The tablet opens the pages the bridge writes: replies now go into the notebook they were asked in.');
      }
    }
    if (rec.inked.length === 0 && now.getTime() - Date.parse(rec.addedAt) >= TAKE_BACK_AFTER_MS) {
      const r = await tablet.takeBackTrialPages(nb.id);
      rec.takenBackAt = now.toISOString();
      rec.pages = [];
      say(`Test notebook: no ink on the test pages after an hour, so ${r.removed} of ${r.found} were taken back out. Opening the notebook again puts them back.`);
      changed = true;
    }
  }
  return changed;
}

/** One line for the status report. */
export function trialSummary(state: TrialState | undefined): string {
  const books = Object.values(state?.notebooks ?? {});
  if (books.length === 0) return 'Trial of pages inside notebooks: not started (no notebook named Bridge test seen).';
  const inked = [...new Set(books.flatMap((b) => b.inked))];
  const last = books.map((b) => b.addedAt).sort().pop();
  const out = books.filter((b) => b.takenBackAt).length;
  return `Trial of pages inside notebooks: test pages added ${last} in ${books.length} notebook(s)${out ? ` (taken back out of ${out})` : ''}; ink on ${inked.length ? `page(s) ${letters(inked)}` : 'none yet'}; ${state?.provenAt ? `proven ${state.provenAt}` : 'not proven yet'}.`;
}
