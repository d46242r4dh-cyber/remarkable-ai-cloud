// Agent 6 RESEARCH-ONLY privacy detection rules (not a test file, not shared tooling, not a boundary).
//
// Purpose: show, with synthetic negative controls, which shapes the shared scan (scripts/privacyScan.ts,
// owner Agent 1) misses, and give Agent 1 candidate rules to adopt. These rules are NOT wired into any
// hook and must not be described as protection. Regex scanning is never a complete privacy boundary.
//
// DOCUMENTED FALSE NEGATIVES (asserted as still missed in s4Privacy.test.ts, so the list stays honest):
//   FN-1  a user name that is split across lines, concatenated at runtime or base64-encoded;
//   FN-2  a profile path written with environment variables expanded later (%USERPROFILE%, $HOME, ~);
//   FN-3  personal names, course codes, school names and notebook titles (no generic shape: only the
//         owner's local denylist can find them, and it is intentionally unavailable in the cloud);
//   FN-4  tokens without a recognizable prefix or structure (random opaque strings);
//   FN-5  private hosts named by an ordinary-looking public domain;
//   FN-6  identifiers inside binary files, images or PDFs (the shared scan refuses those by name only).
// FALSE POSITIVES are tolerated only for the documented placeholders below.

export interface ResearchFinding { readonly line: number; readonly rule: string }

const PLACEHOLDER_USERS = new Set(['a', 'synthetic', '<owner>', '<user>', 'public', 'user', 'username', 'runner', 'root', 'node', 'zzsynthetic0']);
const user = (m: string, i: number) => m.split(/[\\/]+/)[i]?.toLowerCase() ?? '';

export const RESEARCH_RULES: readonly { readonly rule: string; readonly re: RegExp; readonly ok?: (m: string) => boolean }[] = [
  // Case-insensitive drive letter AND folder name, either slash, single or doubled backslashes.
  { rule: 'windows profile path (any case)', re: /\b[a-z]:(?:\\{1,2}|\/)users(?:\\{1,2}|\/)[^\\/'"`\s<>]+/gi, ok: (m) => PLACEHOLDER_USERS.has(user(m, 2)) },
  { rule: 'linux home path', re: /(?<![\w.])\/home\/[^/'"`\s<>]+/g, ok: (m) => PLACEHOLDER_USERS.has(user(m, 2)) },
  { rule: 'macos user path', re: /(?<![\w.])\/Users\/[^/'"`\s<>]+/g, ok: (m) => PLACEHOLDER_USERS.has(user(m, 2)) },
  { rule: 'JSON web token', re: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{16,}/g },
  { rule: 'bearer credential', re: /\bBearer\s+[A-Za-z0-9._~+/-]{20,}=*/g },
  { rule: 'private-network URL', re: /\bhttps?:\/\/(?:10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}|[a-z0-9-]+\.(?:local|lan|internal|home\.arpa))(?::\d+)?/gi, ok: (m) => /\/\/10\.11\.99\.\d{1,3}\b/.test(m) },
  { rule: 'device serial shape', re: /\bRM\d{3}-\d{3}-\d{5}\b/g },
  { rule: 'machine metadata (OS release / CPU model)', re: /"(?:osRelease|cpu|cpuModel|hostname)"\s*:\s*"[^"]{3,}"/g },
  { rule: 'unredacted child-process error with a path', re: /\b(?:ENOENT|EACCES|EPERM)\b[^\n]{0,80}?(?:[a-z]:\\|\/home\/|\/Users\/)/gi },
];

/** Research scan of one text: rule names and line numbers only, never the matched text. */
export function researchScan(text: string): ResearchFinding[] {
  const out: ResearchFinding[] = [];
  text.split(/\r?\n/).forEach((l, i) => {
    for (const { rule, re, ok } of RESEARCH_RULES) for (const m of l.matchAll(re)) if (ok === undefined || !ok(m[0])) out.push({ line: i + 1, rule });
  });
  return out;
}
