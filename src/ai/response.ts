// Parsing and validation of language model output (Agent 2). Model output is untrusted too:
// it is size-limited, cleaned, and can only ever produce 'general-knowledge' sections. It can
// never claim to be engine-verified or course material.
import type { AnswerSection } from '../contracts/index.ts';
import { cleanRecognizedText } from '../recognition/recognize.ts';
import type { SectionRole } from './prompt.ts';
import { SECTION_ROLES } from './prompt.ts';

export const ROLE_PREFIX: Readonly<Record<SectionRole, string>> = {
  answer: 'Answer', hint: 'Hint', step: 'Step', explanation: 'Explanation', check: 'Check', note: 'Note',
  clarify: 'Clarification needed', unsupported: 'Not supported',
};

export type ParseResult =
  | { readonly ok: true; readonly sections: readonly AnswerSection[]; readonly roles: readonly SectionRole[]; readonly structured: boolean }
  | { readonly ok: false; readonly reason: 'empty' | 'too-long' | 'malformed' };

const LIMITS = { raw: 40_000, sections: 12, heading: 120, text: 8_000, latex: 20, latexChars: 500 };

/** Model output may echo the data delimiters (prompt injection echo): they are removed. */
function stripMarkers(s: string): string {
  return s.replace(/<{3,}\s*NOTEBOOK_DATA|NOTEBOOK_DATA\s*>{3,}/gi, '').replace(/NOTEBOOK_DATA/gi, 'notebook data').trim();
}

function stripFence(s: string): string {
  const m = /^```(?:json)?\s*\n([\s\S]*?)\n```\s*$/.exec(s.trim());
  return m === null ? s.trim() : m[1]!.trim();
}

/** Heading as composed: "<Role> — <model heading>", so the composer can tell hints apart. */
export function roleHeading(role: SectionRole, heading: string): string {
  const h = cleanRecognizedText(heading).replace(/\n/g, ' ').slice(0, LIMITS.heading);
  const prefix = ROLE_PREFIX[role];
  return h.length === 0 || h.toLowerCase() === prefix.toLowerCase() ? prefix : `${prefix} — ${h}`;
}

export function parseModelResponse(raw: unknown): ParseResult {
  if (typeof raw !== 'string') return { ok: false, reason: 'malformed' };
  if (raw.length > LIMITS.raw) return { ok: false, reason: 'too-long' };
  let body = stripFence(raw);
  if (body.length === 0) return { ok: false, reason: 'empty' };
  // Small local models often wrap the JSON in prose: use the outermost object if it is there.
  if (!body.startsWith('{') && /\{\s*"sections"/.test(body)) body = body.slice(body.indexOf('{'), body.lastIndexOf('}') + 1);

  if (body.startsWith('{')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(body);
    } catch {
      // One tolerant pass: trailing commas are a common small-model error.
      try { parsed = JSON.parse(body.replace(/,\s*([}\]])/g, '$1')); } catch { return { ok: false, reason: 'malformed' }; }
    }
    const list = (parsed as { sections?: unknown } | null)?.sections;
    if (!Array.isArray(list) || list.length === 0 || list.length > LIMITS.sections) return { ok: false, reason: 'malformed' };
    const sections: AnswerSection[] = [];
    const roles: SectionRole[] = [];
    for (const s of list as unknown[]) {
      if (typeof s !== 'object' || s === null) return { ok: false, reason: 'malformed' };
      const { role, heading, text, latex } = s as Record<string, unknown>;
      if (typeof text !== 'string' || typeof heading !== 'string') return { ok: false, reason: 'malformed' };
      const r: SectionRole = (SECTION_ROLES as readonly string[]).includes(role as string) ? role as SectionRole : 'explanation';
      const cleaned = stripMarkers(cleanRecognizedText(text));
      if (cleaned.length === 0) continue;
      if (cleaned.length > LIMITS.text) return { ok: false, reason: 'too-long' };
      let lx: string[] | undefined;
      if (latex !== undefined) {
        if (!Array.isArray(latex) || latex.length > LIMITS.latex || !latex.every((x) => typeof x === 'string' && x.length <= LIMITS.latexChars)) {
          return { ok: false, reason: 'malformed' };
        }
        lx = (latex as string[]).map((x) => stripMarkers(cleanRecognizedText(x))).filter((x) => x.length > 0);
      }
      roles.push(r);
      sections.push({ heading: roleHeading(r, stripMarkers(heading)), text: cleaned, ...(lx !== undefined && lx.length > 0 ? { latex: lx } : {}), source: 'general-knowledge' });
    }
    return sections.length === 0 ? { ok: false, reason: 'empty' } : { ok: true, sections, roles, structured: true };
  }

  // Unstructured fallback: plain prose is accepted as a single answer section, with a warning.
  const text = stripMarkers(cleanRecognizedText(body));
  if (text.length === 0) return { ok: false, reason: 'empty' };
  if (text.length > LIMITS.text) return { ok: false, reason: 'too-long' };
  return { ok: true, sections: [{ heading: 'Answer', text, source: 'general-knowledge' }], roles: ['answer'], structured: false };
}
