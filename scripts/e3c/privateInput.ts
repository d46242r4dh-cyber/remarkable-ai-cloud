// E3c / E3c-R: the ONE authorized stored PDF and the owner's saved transcription, read-only.
// Shared by realRecognition.ts and investigate.ts. Development tooling.
//
// Privacy: nothing here prints. Stop messages are fixed text and counts. Recognized text,
// transcriptions, coordinates and identifiers are never part of an error message.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { productionDataRoot } from '../../src/storage/snapshotStore.ts';
import { DOC_KEY, MANIFEST_FILE, PDF_FILE, SNAPSHOTS_DIR, SNAPSHOT_ID } from '../../src/storage/storagePaths.ts';
import { parseManifest } from '../../src/storage/manifest.ts';

export const MAX_PDF_BYTES = 50 * 1048576;

/** A planned stop: its message is fixed text and counts, safe to print. */
export class Stop extends Error {}

export const sha256 = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

export interface SnapshotInput {
  readonly bytes: Uint8Array;
  readonly sha256: string;
  readonly snapshot: string;
  /** The snapshot's document identifier. Private: compared, never printed. */
  readonly docId: string;
  readonly pdfHref: string;
  /** <LocalAppData>\reMarkableAIBridge\recognition (created if missing). */
  readonly outRoot: string;
}

/** Names, kinds, sizes and modification times below a folder (contents are not opened). */
export function folderState(root: string): string {
  const out: string[] = [];
  const walk = (dir: string, rel: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(dir, e.name);
      const st = fs.lstatSync(full);
      out.push(`${rel}/${e.name}|${e.isDirectory() ? 'd' : e.isFile() ? 'f' : 'x'}|${st.size}|${st.mtimeMs}`);
      if (e.isDirectory() && !e.isSymbolicLink()) walk(full, `${rel}/${e.name}`);
    }
  };
  walk(root, '');
  return `${out.length}:${createHash('sha256').update(out.join('\n')).digest('hex')}`;
}

/** The single snapshot (the E2 PDF), read-only and checked against its manifest. */
export function snapshotInput(): SnapshotInput {
  const root = productionDataRoot();
  const snapRoot = path.win32.join(root, SNAPSHOTS_DIR);
  if (!fs.existsSync(snapRoot)) throw new Stop('input: the private data folder has no snapshots');
  const found: string[] = [];
  for (const key of fs.readdirSync(snapRoot)) {
    const kd = path.win32.join(snapRoot, key);
    const ks = fs.lstatSync(kd);
    if (!DOC_KEY.test(key) || !ks.isDirectory() || ks.isSymbolicLink()) continue;
    for (const sid of fs.readdirSync(kd)) {
      const sd = path.win32.join(kd, sid);
      const ss = fs.lstatSync(sd);
      if (SNAPSHOT_ID.test(sid) && ss.isDirectory() && !ss.isSymbolicLink()) found.push(sd);
    }
  }
  if (found.length !== 1) throw new Stop(`input: expected exactly one snapshot (the authorized E2 PDF), found ${found.length}; nothing processed`);
  const dir = found[0]!;
  const pdfPath = path.win32.join(dir, PDF_FILE);
  const st = fs.lstatSync(pdfPath);
  if (!st.isFile() || st.isSymbolicLink() || st.size > MAX_PDF_BYTES) throw new Stop('input: the snapshot PDF is missing, not a plain file or too large');
  const manifest = parseManifest(fs.readFileSync(path.win32.join(dir, MANIFEST_FILE)));
  if (manifest === null) throw new Stop('input: the snapshot manifest is invalid');
  const bytes = fs.readFileSync(pdfPath);
  const digest = sha256(bytes);
  if (bytes.length !== manifest.bytes || digest !== manifest.sha256) throw new Stop('input: the snapshot PDF does not match its manifest (size or SHA-256)');
  const outRoot = path.win32.join(path.win32.dirname(root), 'recognition');
  fs.mkdirSync(outRoot, { recursive: true });
  return { bytes, sha256: digest, snapshot: manifest.snapshotId, docId: manifest.docId, pdfHref: pathToFileURL(pdfPath).href, outRoot };
}

export interface Transcription {
  readonly schema: 'e3c-transcription-1';
  readonly run: string;
  readonly inputSha256: string;
  readonly lines: Readonly<Record<string, { readonly truth?: unknown; readonly category?: unknown; readonly box?: unknown }>>;
}

/**
 * The owner's saved transcription (ground truth), read-only, checked against the input PDF.
 * It is never modified and never printed.
 */
export function readTranscription(file: string, inputSha256: string): Transcription {
  let tr: Transcription;
  try { tr = JSON.parse(fs.readFileSync(file, 'utf8')) as Transcription; } catch { throw new Stop('transcription: not readable as JSON'); }
  if (tr?.schema !== 'e3c-transcription-1' || typeof tr.lines !== 'object' || tr.lines === null) throw new Stop('transcription: not an E3c transcription');
  if (tr.inputSha256 !== inputSha256) throw new Stop('transcription: made for a different PDF (SHA-256 differs)');
  return tr;
}
