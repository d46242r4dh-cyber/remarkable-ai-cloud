// Store key encoding (Agent 4). Moved here from contractAdapters.ts unchanged, so the storage
// modules (revisionedStore.ts, storeLayout.ts) can use it without importing contractAdapters.ts,
// which imports memory.ts. contractAdapters.ts re-exports everything here.

import { invalid } from './errors.ts';

/**
 * Store key rule proposed for the shared contract (Agent 5 ST-10 / C-S3-2, OD-2 / H-40, S6-C05d):
 * lowercase letters, digits, '_' and '-', starting with a letter or digit, at most 128 characters.
 * Study code keeps its readable dotted LOGICAL keys and encodes them at the store boundary with
 * `encodeStoreKey` (reversible, injective), so every key it writes satisfies this rule.
 */
export const PROPOSED_KEY_PATTERN = /^[a-z0-9][a-z0-9_-]{0,127}$/;
/** Batch 4 pattern (dotted, mixed case), kept only to recognise logical keys. */
export const LOGICAL_KEY_PATTERN = /^[A-Za-z0-9_.-]{1,128}$/;

/** ST-10: names Windows reserves for devices are refused. */
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/;
const KEY_ESCAPES: Readonly<Record<string, string>> = { '.': '-p', '-': '-m', '_': '-u' };
const KEY_UNESCAPES: Readonly<Record<string, string>> = { p: '.', m: '-', u: '_' };

/** Logical key → store key: '.' → "-p", '-' → "-m", '_' → "-u", 'A' → "-ca". Throws when the result breaks the rule. */
export function encodeStoreKey(logical: string): string {
  if (typeof logical !== 'string' || !LOGICAL_KEY_PATTERN.test(logical) || !/^[a-z0-9]/.test(logical)) throw invalid('store key');
  let out = '';
  for (const ch of logical) out += /[a-z0-9]/.test(ch) ? ch : /[A-Z]/.test(ch) ? `-c${ch.toLowerCase()}` : KEY_ESCAPES[ch]!;
  if (!PROPOSED_KEY_PATTERN.test(out)) throw invalid('store key (too long once encoded)');
  if (WINDOWS_RESERVED.test(out)) throw invalid('store key (reserved name)');
  return out;
}
/** Store key → logical key; null for keys this encoding never produces (foreign or malformed). */
export function decodeStoreKey(stored: string): string | null {
  if (typeof stored !== 'string' || !PROPOSED_KEY_PATTERN.test(stored) || stored.includes('_')) return null;
  let out = '';
  for (let i = 0; i < stored.length; i++) {
    const ch = stored[i]!;
    if (ch !== '-') { out += ch; continue; }
    const n = stored[++i];
    if (n === 'c' && i + 1 < stored.length && /[a-z]/.test(stored[i + 1]!)) { out += stored[++i]!.toUpperCase(); continue; }
    if (n === undefined || !Object.hasOwn(KEY_UNESCAPES, n)) return null;
    out += KEY_UNESCAPES[n]!;
  }
  return out;
}
