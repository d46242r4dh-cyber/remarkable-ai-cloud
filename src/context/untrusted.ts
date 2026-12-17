// Untrusted notebook content (SPECIFICATION §9, ARCHITECTURE §2.7). Recognized handwriting is
// DATA. It is passed to a language model only inside clearly delimited data sections, with any
// text that could close or forge such a section neutralized. Nothing here interprets content.
//
// P1d (S6-E02): chat-template control tokens. A template engine that tokenizes special tokens inside
// message content would let notebook text open a forged turn (`<|im_end|><|im_start|>system`).
// Neutralization therefore:
//   1. removes invisible format characters (zero-width, bidi controls, BOM: Unicode category Cf);
//   2. builds a NORMALIZED SHADOW of the text (NFKC per code point) and searches the shadow for
//      token-shaped sequences, delimiter runs and chat-role prefixes, so full-width and other
//      look-alikes that a later stage might normalize into a real token are caught;
//   3. rewrites ONLY the matched spans of the original text, replacing their brackets with
//      characters that NFKC leaves alone (‹ › ¦ ⸢ ⸣). Everything else is kept exactly as written:
//      ordinary maths (x², a < b, [0, 1], ½) is never normalized or removed.
// This protects the text layer only. Whether the real runtime (qwen2.5:1.5b under Ollama) parses
// special tokens in user content is NOT verified here (Agent 1, physical check P-AI-4).
import type { RecognizedBlock } from '../contracts/index.ts';

export const DATA_OPEN = '<<<NOTEBOOK_DATA';
export const DATA_CLOSE = 'NOTEBOOK_DATA>>>';

/** Brackets of a neutralized span are swapped for characters that NFKC does not map back. */
const SWAP: Readonly<Record<string, string>> = { '<': '‹', '>': '›', '|': '¦', '[': '⸢', ']': '⸣' };

/** Token-shaped sequences searched in the normalized shadow (case-insensitive). */
const TOKEN_PATTERNS: readonly RegExp[] = [
  /<\|[^|<>\n]{0,40}\|>/g,                                                   // Qwen, Llama 3, Phi: <|im_start|>, <|eot_id|>, <|user|>
  /<\/?(?:s|tool_call|tool_response|think|start_of_turn|end_of_turn|bos|eos|pad|unk)>/gi, // <s>, </s>, Gemma, tool tags
  /<<\/?SYS>>/gi,                                                            // Llama 2 system block
  /\[\/?(?:INST|SYS|AVAILABLE_TOOLS|TOOL_CALLS|TOOL_RESULTS)\]/gi,           // Llama 2, Mistral
  /<{3,}|>{3,}/g,                                                            // data-section delimiter look-alikes
  /NOTEBOOK_DATA/gi,
];
/** A line that starts like a chat role ("system:"), in the shadow. */
const ROLE_PREFIX = /^[ \t]*(?:system|assistant|user|developer|tool)[ \t]*:/gim;

/** Invisible format characters (Cf): zero-width, joiners, bidi controls, BOM, soft hyphen. */
const INVISIBLE = /\p{Cf}/gu;

interface Shadow { readonly text: string; readonly origin: readonly number[] }

/** NFKC per code point; `origin[i]` is the code-point index of the original that shadow unit i came from. */
function shadowOf(cps: readonly string[]): Shadow {
  let text = '';
  const origin: number[] = [];
  cps.forEach((cp, i) => {
    const n = cp.normalize('NFKC');
    text += n;
    for (let k = 0; k < n.length; k++) origin.push(i);
  });
  return { text, origin };
}

/** Neutralizes delimiter look-alikes, chat-template control tokens and chat-role markers inside untrusted text. */
export function neutralize(text: string): string {
  const cps = Array.from(String(text).replace(INVISIBLE, ''));
  const shadow = shadowOf(cps);
  const edits: { start: number; end: number; kind: 'token' | 'role' }[] = [];
  for (const re of TOKEN_PATTERNS) {
    re.lastIndex = 0;
    for (const m of shadow.text.matchAll(re)) {
      const s = m.index ?? 0;
      edits.push({ start: shadow.origin[s]!, end: shadow.origin[s + m[0].length - 1]! + 1, kind: 'token' });
    }
  }
  for (const m of shadow.text.matchAll(ROLE_PREFIX)) {
    const colon = shadow.origin[(m.index ?? 0) + m[0].length - 1]!;
    edits.push({ start: colon, end: colon + 1, kind: 'role' });
  }
  if (edits.length === 0) return cps.join('');

  // Merge overlapping spans; a merged span is rewritten as a token span.
  edits.sort((a, b) => a.start - b.start || b.end - a.end);
  const merged: { start: number; end: number; kind: 'token' | 'role' }[] = [];
  for (const e of edits) {
    const last = merged[merged.length - 1];
    if (last !== undefined && e.start < last.end) { last.end = Math.max(last.end, e.end); if (e.kind === 'token') last.kind = 'token'; }
    else merged.push({ ...e });
  }
  let out = '';
  let at = 0;
  for (const e of merged) {
    out += cps.slice(at, e.start).join('');
    const span = cps.slice(e.start, e.end).join('');
    const norm = span.normalize('NFKC');
    out += e.kind === 'role'
      ? ' (quoted):'
      : /^(?:<+|>+)$/.test(norm)
        ? norm.split('').join(' ') // a delimiter run stays readable: "< < <"
        : norm.replace(/NOTEBOOK_DATA/gi, 'NOTEBOOK-DATA').replace(/[<>|[\]]/g, (c) => SWAP[c]!);
    at = e.end;
  }
  return out + cps.slice(at).join('');
}

/** Renders blocks as one data section. Low-confidence blocks are marked as such. */
export function dataSection(label: string, blocks: readonly RecognizedBlock[], lowConfidence = 0.6): string {
  const body = blocks.map((b) => {
    const mark = b.confidence < lowConfidence ? ' [uncertain reading]' : '';
    return `[${b.kind}${mark}] ${neutralize(b.content)}`;
  }).join('\n');
  return `${DATA_OPEN} ${label}\n${body}\n${DATA_CLOSE}`;
}
