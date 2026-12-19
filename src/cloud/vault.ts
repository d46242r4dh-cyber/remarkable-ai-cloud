// Cloud bridge: keeps the reMarkable device token and the live bridge's state between runs as
// one encrypted file (AES-256-GCM). The file sits in the GitHub Actions cache, which is not
// secret, so nothing is stored there unencrypted. The key comes from a repository secret.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { TrialState } from './trial.ts';

export interface VaultContent {
  /** The reMarkable device token from the one-time pairing, or '' before pairing. */
  deviceToken: string;
  /** Files of the live bridge's data folder (state.json and the outbox), base64. */
  files: Record<string, string>;
  /** Set when the reMarkable cloud stopped accepting the pairing (ISO time); cleared when it works again. */
  authFailedAt?: string;
  /** The trial of pages written into notebooks: what was added, and what the tablet proved (trial.ts). */
  trial?: TrialState;
}

const MAGIC = Buffer.from('RMAIV1');

function key(secret: string): Buffer {
  if (secret.length < 16) throw new Error('the vault secret is too short');
  return createHash('sha256').update(`remarkable-ai-bridge vault|${secret}`).digest();
}

export function seal(content: VaultContent, secret: string): Buffer {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(secret), iv);
  const body = Buffer.concat([c.update(JSON.stringify(content), 'utf8'), c.final()]);
  return Buffer.concat([MAGIC, iv, c.getAuthTag(), body]);
}

export function open(data: Buffer, secret: string): VaultContent {
  if (data.length < MAGIC.length + 28 || !data.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error('not a bridge vault');
  const iv = data.subarray(6, 18), tag = data.subarray(18, 34), body = data.subarray(34);
  const d = createDecipheriv('aes-256-gcm', key(secret), iv);
  d.setAuthTag(tag);
  try {
    const json = Buffer.concat([d.update(body), d.final()]).toString('utf8');
    const v = JSON.parse(json) as Partial<VaultContent>;
    const trial = v.trial && typeof v.trial === 'object' && v.trial.notebooks && typeof v.trial.notebooks === 'object'
      ? { notebooks: v.trial.notebooks, ...(typeof v.trial.provenAt === 'string' ? { provenAt: v.trial.provenAt } : {}) }
      : undefined;
    return {
      deviceToken: v.deviceToken ?? '', files: v.files ?? {},
      ...(typeof v.authFailedAt === 'string' ? { authFailedAt: v.authFailedAt } : {}),
      ...(trial ? { trial } : {}),
    };
  } catch {
    throw new Error('the saved connection cannot be unlocked (was the GEMINI_API_KEY secret changed?). Pair again (run the workflow with action connect).');
  }
}

/** Reads the data folder's state.json and outbox/*.pdf into vault form. */
export function collectFiles(dir: string): Record<string, string> {
  const files: Record<string, string> = {};
  const state = join(dir, 'state.json');
  if (existsSync(state)) files['state.json'] = readFileSync(state).toString('base64');
  const outbox = join(dir, 'outbox');
  if (existsSync(outbox)) for (const f of readdirSync(outbox)) if (f.endsWith('.pdf')) files[`outbox/${f}`] = readFileSync(join(outbox, f)).toString('base64');
  return files;
}

/** Writes vault files back into an empty data folder. Names are checked so nothing lands outside it. */
export function restoreFiles(dir: string, files: Record<string, string>): void {
  rmSync(join(dir, 'outbox'), { recursive: true, force: true });
  mkdirSync(join(dir, 'outbox'), { recursive: true });
  for (const [name, b64] of Object.entries(files)) {
    if (name !== 'state.json' && !/^outbox\/[0-9a-f]{8,64}\.pdf$/.test(name)) continue;
    writeFileSync(join(dir, name), Buffer.from(b64, 'base64'));
  }
}
