// Command-line neutralization for GENERATED text (Agent 2, P1d S6-E07; P1f S6-E07b/E07c).
//
// A line of generated output (model text, an engine section, a quoted transcript, a PDF heading)
// that reads as an activation command is rewritten as plain prose, so a generated document never
// carries an isolated command line that a later recognition pass could mistake for the student's.
// The comparison is deliberately LOOSER than the activation detector: it folds
//   - compatibility forms (NFKC: full-width ＡＮＳＷＥＲ, mathematical 𝐀𝐍𝐒𝐖𝐄𝐑);
//   - combining marks (Á, A\u0332), invisible characters (zero-width, soft hyphen, word joiner) and
//     bidirectional controls (LRO/RLO/isolates);
//   - Cyrillic and Greek look-alike letters (А, О, Ν, Ι, …), upper and lower case;
//   - spacing and punctuation (A N S W E R, LOCK-AI, “UNLOCK AI.”) and TeX wrappers (\text{ANSWER}).
// Ordinary discussion of the command words inside a sentence is kept ("write ANSWER again").
//
// This is DEFENSE IN DEPTH, not an authorization boundary: activation trusts only commands in the
// student's own notebook pages under the lock rules; generated documents are never activation input.

const INVISIBLE = /[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B-\u200F\u202A-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0]|\uDB40[\uDC00-\uDC7F]/g;
/** Cyrillic, Greek and other look-alikes that NFKC does not fold, mapped to Latin capitals. */
const LOOKALIKE: Readonly<Record<string, string>> = {
  // Cyrillic
  'А': 'A', 'а': 'A', 'В': 'B', 'в': 'B', 'Е': 'E', 'е': 'E', 'Ё': 'E', 'ё': 'E', 'К': 'K', 'к': 'K', 'М': 'M', 'м': 'M', 'Н': 'H', 'н': 'H',
  'О': 'O', 'о': 'O', 'Р': 'P', 'р': 'P', 'С': 'C', 'с': 'C', 'Т': 'T', 'т': 'T', 'Х': 'X', 'х': 'X', 'У': 'Y', 'у': 'Y', 'Ѕ': 'S', 'ѕ': 'S',
  'І': 'I', 'і': 'I', 'Ї': 'I', 'ї': 'I', 'Ј': 'J', 'ј': 'J', 'Ԝ': 'W', 'ԝ': 'W', 'Ԛ': 'Q', 'ԛ': 'Q', 'Ӏ': 'I', 'ӏ': 'L', 'Ԍ': 'G', 'Ꮃ': 'W',
  'Л': 'N', 'л': 'N', 'П': 'N', 'п': 'N', 'И': 'N', 'и': 'N', 'Ш': 'W', 'ш': 'W', 'Щ': 'W', 'щ': 'W',
  // Greek
  'Α': 'A', 'α': 'A', 'Β': 'B', 'β': 'B', 'Ε': 'E', 'ε': 'E', 'Ζ': 'Z', 'Η': 'H', 'Ι': 'I', 'ι': 'I', 'Κ': 'K', 'κ': 'K', 'Μ': 'M', 'Ν': 'N', 'ν': 'N',
  'Ο': 'O', 'ο': 'O', 'Ρ': 'P', 'ρ': 'P', 'Τ': 'T', 'τ': 'T', 'Υ': 'Y', 'υ': 'Y', 'Χ': 'X', 'χ': 'X', 'Λ': 'A', 'λ': 'A', 'ω': 'W', 'Ω': 'W', 'ς': 'S', 'σ': 'S',
  // Latin look-alikes and letter-like symbols NFKC keeps
  'ı': 'I', 'ȷ': 'J', 'ℓ': 'L', 'Ɩ': 'I', 'ǀ': 'I', '|': 'I', 'Ł': 'L', 'ł': 'L', 'Ø': 'O', 'ø': 'O', 'Đ': 'D', 'đ': 'D', 'Ħ': 'H', 'ħ': 'H',
  '0': 'O', '1': 'I', '5': 'S', '$': 'S', '@': 'A', '4': 'A', '3': 'E', 'ß': 'SS', 'Ɯ': 'W', 'ɯ': 'W',
};
const COMMANDS: Readonly<Record<string, string>> = { ANSWER: 'ANSWER', ANSVVER: 'ANSWER', LOCKAI: 'LOCK AI', LOCKAL: 'LOCK AI', UNLOCKAI: 'UNLOCK AI', UNLOCKAL: 'UNLOCK AI' };

/** The Latin-capital letter skeleton of one line (bounded to 400 characters; longer lines are not commands). */
export function commandSkeleton(line: string): string {
  const s = String(line).slice(0, 400).replace(INVISIBLE, '').normalize('NFKC').replace(/\\[A-Za-z]+/g, ' ').normalize('NFKD').replace(/\p{M}+/gu, '');
  let out = '';
  for (const ch of s) out += LOOKALIKE[ch] ?? ch;
  return out.toUpperCase().replace(/[^A-Z]/g, '');
}

/** The activation command a generated line would read as, or null. Long lines and sentences are not commands. */
export function commandLine(line: string): string | null {
  if (String(line).length > 400 || String(line).trim().length === 0) return null;
  return COMMANDS[commandSkeleton(line)] ?? null;
}

/** Rewrites every line that reads as an activation command as plain prose (S6-E07, E07b, E07c). */
export function defuseCommandText(text: string): { text: string; changed: boolean } {
  let changed = false;
  const out = String(text).split(/(\r?\n|\r|\u2028|\u2029|\u0085|\v|\f)/).map((line) => {
    const cmd = commandLine(line);
    if (cmd === null) return line;
    changed = true;
    return `the command word “${cmd}”`;
  }).join('');
  return { text: out, changed };
}

/** LaTeX row breaks: \\ (with an optional [skip]), \cr and \newline. */
const LATEX_ROW_BREAK = /(\\\\(?:\[[^\]]{0,20}\])?|\\cr(?![A-Za-z])|\\newline(?![A-Za-z]))/;
/** Environment markers and their argument (\begin{array}{c}), which are never drawn as letters. */
const LATEX_ENV = /\\begin\s*\{[^}]{0,40}\}(?:\s*\{[^}]{0,40}\})?|\\end\s*\{[^}]{0,40}\}/g;

/**
 * P1f (Agent 6 S6-E07e): the renderer draws each LaTeX ROW on its own baseline (aligned, array,
 * cases, substack, top-level \\), so each row is judged on its own. A row that reads as a command
 * is prefixed with \text{command word: }, which keeps the row's braces and alignment intact and
 * makes the drawn row ordinary prose.
 */
export function defuseLatexRows(latex: string): { latex: string; changed: boolean } {
  const whole = defuseCommandText(latex);
  if (whole.changed) return { latex: whole.text, changed: true };
  const parts = String(latex).split(LATEX_ROW_BREAK);
  if (parts.length === 1) return { latex: String(latex), changed: false };
  let changed = false;
  for (let i = 0; i < parts.length; i += 2) {
    const row = parts[i]!;
    if (commandLine(row.replace(LATEX_ENV, ' ')) === null) continue;
    changed = true;
    // After a leading \begin{…}{…}, so the prefix is drawn inside the environment's first row.
    const lead = /^\s*(?:\\begin\s*\{[^}]{0,40}\}(?:\s*\{[^}]{0,40}\})?\s*)?/.exec(row)![0];
    parts[i] = lead + '\\text{command word: }' + row.slice(lead.length);
  }
  return { latex: parts.join(''), changed };
}

/** A heading that reads as a command is renamed rather than quoted ("Answer" → "Final answer"). */
function safeHeading(text: string): string {
  const cmd = commandLine(text);
  if (cmd === null) return defuseCommandText(text).text;
  return cmd === 'ANSWER' ? 'Final answer' : `Note about the command word “${cmd}”`;
}

/** Applies the neutralization to every text-bearing field of composed blocks (generated PDFs). */
export function defuseBlocks<B extends { readonly type: string }>(blocks: readonly B[]): { blocks: B[]; changed: boolean } {
  let changed = false;
  const fix = (t: string) => { const r = defuseCommandText(t); changed ||= r.changed; return r.text; };
  const out = blocks.map((b) => {
    const x = b as unknown as Record<string, unknown>;
    if (x.type === 'heading' && typeof x.text === 'string') {
      const h = safeHeading(x.text);
      if (h !== x.text) { changed = true; return { ...b, text: h }; }
      return b;
    }
    if ((x.type === 'paragraph' || x.type === 'notice') && typeof x.text === 'string') return { ...b, text: fix(x.text) };
    if (x.type === 'latex' && typeof x.latex === 'string') { const r = defuseLatexRows(x.latex); changed ||= r.changed; return { ...b, latex: r.latex }; }
    if (x.type === 'source' && typeof x.label === 'string') return { ...b, label: fix(x.label) };
    if (x.type === 'transcript' && Array.isArray(x.lines)) return { ...b, lines: (x.lines as { text: string }[]).map((l) => ({ ...l, text: fix(l.text) })) };
    return b;
  });
  return { blocks: out, changed };
}
