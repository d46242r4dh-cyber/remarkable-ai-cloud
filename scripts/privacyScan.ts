// Privacy scan for the cloud repository (pre-commit and pre-push hooks; owner: Agent 1).
// Usage: node scripts/privacyScan.ts        (scans every tracked and untracked, non-ignored file)
// Prints only file, line and rule name, never the matched text. Exit 1 on any finding.
// Optional local denylist (never committed): .git/info/privacy-denylist.txt, one term per line.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

export interface Finding { readonly file: string; readonly line: number; readonly rule: string }

/** Synthetic identifiers used by the tests (generated patterns, not device data). */
const SYNTHETIC_UUID = /^(00000000-0000-[04]000-[08]000-[0-9a-f]{12}|30000000-0000-4000-8000-0000000000\d\d|abcdef01-2345-6789-abcd-ef012345678[9f]|ffffffff-ffff-ffff-ffff-ffffffffffff)$/i;
const ALLOWED_USERS = new Set(['a', 'synthetic', '<owner>', '<user>', 'public']);

const RULES: readonly { readonly rule: string; readonly re: RegExp; readonly ok?: (m: string) => boolean }[] = [
  { rule: 'non-synthetic identifier (UUID)', re: /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, ok: (m) => SYNTHETIC_UUID.test(m) },
  { rule: 'e-mail address', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g, ok: (m) => /@example\.(com|org|net)$/i.test(m) },
  { rule: 'Windows user profile path', re: /\b[A-Za-z]:(\\\\?|\/)Users(\\\\?|\/)([^\\/'"`\s]+)/g, ok: (m) => ALLOWED_USERS.has(m.split(/\\\\?|\//)[2]!.toLowerCase()) },
  { rule: 'Unix-style user profile path', re: /\/c\/Users\/([^/'"`\s]+)/gi, ok: (m) => ALLOWED_USERS.has(m.split('/')[3]!.toLowerCase()) },
  { rule: 'Windows account SID', re: /\bS-1-5-21-\d+-\d+-\d+/g },
  { rule: 'MAC address', re: /\b([0-9A-F]{2}[:-]){5}[0-9A-F]{2}\b/gi },
  { rule: 'private key', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g },
  { rule: 'access token format', re: /\b(gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|sk-[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,}|xox[abprs]-[A-Za-z0-9-]{10,})/g },
  { rule: 'credential assignment', re: /\b(api[_-]?key|secret|password|passwd|auth[_-]?token)\s*[:=]\s*['"][^'"\s]{8,}['"]/gi },
];

/** Files that must never be in the cloud repository, whatever their content. */
const FORBIDDEN_FILES: readonly RegExp[] = [
  /(^|\/)Master-Specification[^/]*$/i, /(^|\/)Stage-0B-Technical-Plan[^/]*$/i, /(^|\/)CHECKPOINTS\.md$/i,
  /(^|\/)HARDWARE\.md$/i, /\.(rmdoc|rm|zip|bundle|db|sqlite3?|pem|key|pfx|p12)$/i, /(^|\/)\.env(\.|$)/i,
  /^data\//, /(^|\/)tests\/fixtures\/private\//, /\.pdf$/i,
];

export function scanText(file: string, text: string, denylist: readonly string[] = []): Finding[] {
  const out: Finding[] = [];
  const lines = text.split(/\r?\n/);
  const deny = denylist.map((d) => d.trim().toLowerCase()).filter((d) => d.length >= 3);
  lines.forEach((lineText, i) => {
    for (const { rule, re, ok } of RULES) {
      for (const m of lineText.matchAll(re)) if (ok === undefined || !ok(m[0])) out.push({ file, line: i + 1, rule });
    }
    const lower = lineText.toLowerCase();
    if (deny.some((d) => lower.includes(d))) out.push({ file, line: i + 1, rule: 'local denylist term' });
  });
  return out;
}

export function forbiddenFile(file: string): boolean {
  return FORBIDDEN_FILES.some((re) => re.test(file));
}

function main(): number {
  const listed = spawnSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8', shell: false });
  if (listed.status !== 0) { console.error('privacy scan: git ls-files failed'); return 1; }
  const files = listed.stdout.split('\0').filter((f) => f.length > 0);
  const denyPath = '.git/info/privacy-denylist.txt';
  const denylist = existsSync(denyPath) ? readFileSync(denyPath, 'utf8').split(/\r?\n/) : [];
  const findings: Finding[] = [];
  for (const file of files) {
    if (forbiddenFile(file)) { findings.push({ file, line: 0, rule: 'forbidden file' }); continue; }
    if (!existsSync(file)) continue;
    const bytes = readFileSync(file);
    if (bytes.includes(0)) { findings.push({ file, line: 0, rule: 'binary file (review manually)' }); continue; }
    findings.push(...scanText(file, bytes.toString('utf8'), denylist));
  }
  for (const f of findings) console.error(`privacy scan: ${f.file}:${f.line} ${f.rule}`);
  console.log(`privacy scan: ${files.length} files, ${findings.length} findings, local denylist ${denylist.length > 0 ? 'used' : 'not present'}`);
  return findings.length === 0 ? 0 : 1;
}

if (import.meta.main) process.exitCode = main();
