// Agent 5 (I6) REFERENCE MODEL, test-only. Notebook, page and snapshot identity (I6-CONTRACT-IDENTITY.md).
// Not production code and not a contract. Agent 1 owns device identifiers and the export, Agent 2
// owns activation. Agent 1 has NOT yet verified that the physical export carries page ids, so the
// model treats device page ids as OPTIONAL input and fails closed when they are missing.
//
// Rules fixed here:
//   I-1 Keys are per installation: HMAC(installationSecret, device id). The same device id gives a
//       different key on another installation, and nothing in a key reveals the device id.
//   I-2 A notebook move (same device notebook id, different folder or name) keeps its key; the
//       folder and name are never part of identity.
//   I-3 A notebook copy (new device notebook id) is a NEW notebook: baseline required, no answers on
//       first sight, even though its content matches a known notebook.
//   I-4 Page identity is the device page id. Reordering pages changes nothing; the index is not identity.
//   I-5 A missing page id makes the page 'unidentified'; duplicate page ids in one snapshot make the
//       whole notebook 'identity-conflict'. Both fail closed for answers; a LOCK still applies.
//   I-6 Eligibility needs complete recognition coverage of the page.
//   I-7 Content fingerprints may only SUPPRESS (a command whose strokes were already claimed anywhere,
//       for example on a copied page, is not executed). A fingerprint never makes a page eligible and
//       never establishes identity.
//   I-8 The snapshot id binds notebook key, ordered page keys, per-page content digests and the
//       exporter version, so a response is tied to exactly what was read.
//   I-9 After a restart the same secret gives the same keys; a lost secret means a new installation:
//       every notebook needs a new baseline and nothing is answered automatically.
import { createHmac, createHash } from 'node:crypto';

export interface DevicePage { pageId: string | null; content: string; coverage: number; command: 'ANSWER' | 'LOCK' | null; commandStrokes: string | null }
export interface DeviceNotebook { notebookId: string | null; folder: string; name: string; pages: DevicePage[] }

export type PageStatus =
  | 'eligible'               // a new, unclaimed ANSWER on a known, identified, fully covered page
  | 'no-command'
  | 'baseline-required'      // the notebook is new to this installation
  | 'suppressed-claimed'     // the command strokes were already claimed (copy or re-read)
  | 'unidentified'
  | 'identity-conflict'
  | 'incomplete-coverage';

export interface PageDecision { index: number; pageKey: string | null; status: PageStatus }
export interface Evaluation { notebookKey: string | null; snapshotId: string | null; lock: boolean; pages: PageDecision[] }

const hex = (s: string) => createHash('sha256').update(s).digest('hex');

export class IdentityModel {
  private readonly secret: string;
  readonly exporterVersion: string;
  /** Durable state: baselined notebooks, and claimed command fingerprints (never content). */
  readonly baselined = new Set<string>();
  readonly claimed = new Set<string>();

  constructor(installationSecret: string, exporterVersion = 'export-v1') {
    if (installationSecret.length < 16) throw new Error('installation secret too short');
    this.secret = installationSecret; this.exporterVersion = exporterVersion;
  }
  private key(kind: string, id: string): string { return `${kind}_${createHmac('sha256', this.secret).update(`${kind}|${id}`).digest('hex').slice(0, 32)}`; }
  notebookKey(nb: DeviceNotebook): string | null { return nb.notebookId === null ? null : this.key('nb', nb.notebookId); }
  pageKey(nb: DeviceNotebook, p: DevicePage): string | null { return nb.notebookId === null || p.pageId === null ? null : this.key('pg', `${nb.notebookId}|${p.pageId}`); }
  /** Fingerprints are keyed too, so they reveal nothing outside this installation. */
  fingerprint(strokes: string): string { return this.key('fp', strokes); }

  snapshotId(nb: DeviceNotebook): string | null {
    const nk = this.notebookKey(nb);
    if (nk === null) return null;
    const parts = nb.pages.map((p) => `${this.pageKey(nb, p) ?? 'unidentified'}:${hex(p.content)}`);
    return `snap_${hex(`${nk}|${this.exporterVersion}|${parts.join(',')}`).slice(0, 32)}`;
  }

  /** Read-only evaluation of a snapshot. claim() records what was actually executed. */
  evaluate(nb: DeviceNotebook): Evaluation {
    const nk = this.notebookKey(nb);
    const lock = nb.pages.some((p) => p.command === 'LOCK');      // a LOCK applies whatever the identity state
    const ids = nb.pages.map((p) => p.pageId).filter((x): x is string => x !== null);
    const conflict = nk === null || new Set(ids).size !== ids.length;
    const pages = nb.pages.map((p, index): PageDecision => {
      const pageKey = this.pageKey(nb, p);
      const status: PageStatus = (() => {
        if (conflict) return nk === null ? 'unidentified' : 'identity-conflict';
        if (pageKey === null) return 'unidentified';
        if (p.coverage < 1) return 'incomplete-coverage';
        if (!this.baselined.has(nk!)) return 'baseline-required';
        if (p.command !== 'ANSWER' || p.commandStrokes === null) return 'no-command';
        if (this.claimed.has(this.fingerprint(p.commandStrokes))) return 'suppressed-claimed';
        return 'eligible';
      })();
      return { index, pageKey, status };
    });
    return { notebookKey: nk, snapshotId: conflict ? null : this.snapshotId(nb), lock, pages };
  }

  /** Baseline: every visible command is claimed (never executed); a LOCK is still applied by the caller. */
  baseline(nb: DeviceNotebook): boolean {
    const ev = this.evaluate(nb);
    if (ev.notebookKey === null || ev.snapshotId === null) return false;
    if (ev.pages.some((p) => p.status === 'unidentified' || p.status === 'incomplete-coverage')) return false;   // incomplete baseline: not committed
    for (const p of nb.pages) if (p.commandStrokes !== null) this.claimed.add(this.fingerprint(p.commandStrokes));
    this.baselined.add(ev.notebookKey);
    return true;
  }

  claim(strokes: string): void { this.claimed.add(this.fingerprint(strokes)); }
}
