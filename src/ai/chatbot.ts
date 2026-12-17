// Chatbot orchestration (Agent 2, F01). Uses only the LlmProvider contract; the production
// Ollama provider is wired by Agent 1 behind the network guard. Cloud providers are refused:
// cloud AI is disabled and there is never a silent fallback (SPECIFICATION §6).
// Deterministic solvers (Agent 3) run first; the model explains. Engine sections are labelled
// 'engine' and win over the model.
import type { AnswerDocument, AnswerRequest, AnswerSection, LlmMessage, LlmProvider, SolverResult, SubjectSolver } from '../contracts/index.ts';
import type { ConversationTurn } from '../context/conversation.ts';
import type { ContextAnalysis } from '../context/analysis.ts';
import { analysisSummary } from '../context/analysis.ts';
import { academicNotes } from '../context/academic.ts';
import type { ModelProfile } from './budget.ts';
import { SMALL_LOCAL_PROFILE, fitPrompt } from './budget.ts';
import type { SectionRole } from './prompt.ts';
import { SCHEMA_LINE } from './prompt.ts';
import type { ParseResult } from './response.ts';
import { parseModelResponse } from './response.ts';
import { neutralize } from '../context/untrusted.ts';
import { callBounded } from './bounded.ts';
import { CURATED_HEADING, defuseCommandText, hasFailedCheck } from '../output/compose/index.ts';
export { defuseCommandText };
import { resultStatements } from './study.ts';

export const REPAIR_INSTRUCTION = 'Your previous reply could not be read. Reply again with JSON only, exactly in the required shape, and nothing else.';
export const COMPACT_REPAIR_INSTRUCTION = `Invalid reply. Reply with JSON only: ${SCHEMA_LINE}`;

const UNCERTAIN = /\b(not sure|unsure|uncertain|cannot be certain|can't be certain|i think|probably|might be)\b/i;
const NUMBER = /-?\d+(?:[.,]\d+)?(?:\s*[x×]\s*10\^?\{?-?\d+\}?)?/g;

/**
 * P1e (Agent 6 S6-E07): a line of model text that is, ignoring case, spacing and punctuation, an
 * activation command ("ANSWER", "LOCK AI", "UNLOCK AI") is rewritten so it is no longer a standalone
 * command anywhere the response is later shown or recognized. Same loose rule as the detector.
 */
function defuseCommandLines(sections: AnswerSection[], warnings: string[]): AnswerSection[] {
  let any = false;
  const out = sections.map((s) => {
    const h = defuseCommandText(s.heading), t = defuseCommandText(s.text);
    const latex = s.latex?.map((l) => defuseCommandText(l));
    if (!h.changed && !t.changed && !(latex?.some((l) => l.changed) ?? false)) return s;
    any = true;
    return { ...s, heading: h.text, text: t.text, ...(latex === undefined ? {} : { latex: latex.map((l) => l.text) }) };
  });
  if (any) warnings.push('A line of the AI response that looked like an activation command was shown as plain text.');
  return out;
}

function numbersIn(text: string): Set<string> {
  return new Set((text.match(NUMBER) ?? []).map((n) => String(Number(n.replace(',', '.').replace(/\s/g, '')))).filter((n) => n !== 'NaN'));
}

/**
 * Model output policy (P1c): deterministic results and AI explanations stay separate.
 *  - With engine sections, the engine IS the answer: the model's own 'answer' sections are removed
 *    (a disagreement is reported), and its other sections are kept as explanation.
 *  - A 'clarify' or 'unsupported' reply stands alone (nothing else from the model is shown).
 *  - Section count is bounded; expressions of uncertainty are surfaced as a warning.
 */
export function applyOutputPolicy(sections: readonly AnswerSection[], roles: readonly SectionRole[], engineSections: readonly AnswerSection[], maxSections: number, warnings: string[], engineVerified = true): AnswerSection[] {
  const pairs = sections.map((s, i) => ({ s, role: roles[i] ?? 'explanation' }));
  const standalone = pairs.find((p) => p.role === 'clarify' || p.role === 'unsupported');
  if (standalone !== undefined) {
    warnings.push(standalone.role === 'clarify' ? 'The AI asked for clarification instead of guessing.' : 'The AI reported the request as unsupported.');
    return [{ ...standalone.s, text: standalone.s.text.slice(0, 600) }];
  }
  let kept = pairs;
  if (engineSections.length > 0) {
    const engineNums = new Set<string>();
    for (const e of engineSections) for (const n of numbersIn([e.text, ...(e.latex ?? [])].join(' '))) engineNums.add(n);
    const own = kept.filter((p) => p.role === 'answer');
    if (own.length > 0) {
      const disagrees = own.some((p) => {
        const nums = numbersIn([p.s.text, ...(p.s.latex ?? [])].join(' '));
        return nums.size > 0 && engineNums.size > 0 && ![...nums].some((n) => engineNums.has(n));
      });
      warnings.push(disagrees
        ? (engineVerified
          ? 'The AI\'s own answer differed from the verified engine result and was removed; the engine result is shown.'
          : 'The AI\'s own answer differed from the engine result, which is NOT verified; the engine result is shown, but check both.')
        : engineVerified ? 'The verified engine result is shown as the answer; the AI provides the explanation only.' : 'The engine result (not verified) is shown as the answer; the AI provides the explanation only.');
    }
    kept = kept.filter((p) => p.role !== 'answer');
    // P1e (E): a step or explanation that states a different value for a variable the engine
    // states ("so x = 5" beside an engine "x = 4") is a contradiction. A verified result is never
    // overridden: the section is removed. An unverified one is not silently trusted either: the
    // section is kept and the disagreement is reported.
    const engineStated = new Map<string, string>();
    for (const e of engineSections) for (const [k, v] of resultStatements([e.text, ...(e.latex ?? [])].join('\n'))) if (!engineStated.has(k)) engineStated.set(k, v);
    if (engineStated.size > 0) {
      let contradicted = 0;
      kept = kept.filter((p) => {
        const stated = resultStatements([p.s.text, ...(p.s.latex ?? [])].join('\n'));
        const clash = [...stated].some(([k, v]) => engineStated.has(k) && engineStated.get(k) !== v && !engineValues(engineSections).has(v));
        if (!clash) return true;
        contradicted += 1;
        return !engineVerified;
      });
      if (contradicted > 0) warnings.push(engineVerified
        ? 'Part of the AI explanation contradicted the verified engine result and was removed.'
        : 'Part of the AI explanation disagrees with the engine result, which is NOT verified; check both.');
    }
  }
  if (kept.length > maxSections) {
    warnings.push('The AI reply was shortened.');
    kept = kept.slice(0, maxSections);
  }
  if (kept.some((p) => UNCERTAIN.test(p.s.text))) warnings.push('The AI expressed uncertainty about this answer.');
  return kept.map((p) => p.s);
}

/** Every value (canonical) the engine sections state for any variable: an intermediate "x = 2" in a model step is not a contradiction when the engine also lists x = 2 (for example one of two roots). */
function engineValues(engineSections: readonly AnswerSection[]): Set<string> {
  const out = new Set<string>();
  for (const e of engineSections) for (const v of resultStatements([e.text, ...(e.latex ?? [])].join('\n')).values()) out.add(v);
  for (const e of engineSections) for (const line of [e.text, ...(e.latex ?? [])].join('\n').split(/\n|\bor\b|,/)) for (const v of resultStatements(line).values()) out.add(v);
  return out;
}

/** P1d (S6-E01): every provider and solver call is bounded by the request's signal (bounded.ts). */
export { boundedBy } from './bounded.ts';

export type ChatErrorCode = 'cancelled' | 'timeout' | 'provider-not-local' | 'provider-failed' | 'invalid-response' | 'input-too-large';

export class ChatError extends Error {
  readonly code: ChatErrorCode;
  constructor(code: ChatErrorCode) {
    // The message never includes provider error text or notebook content.
    super(`chatbot: ${code}`);
    this.name = 'ChatError';
    this.code = code;
  }
}

export interface ChatbotOptions {
  readonly llm: LlmProvider;
  readonly solvers?: readonly SubjectSolver[];
  /** Context window and limits of the model; defaults to a small local model. */
  readonly profile?: ModelProfile;
  /** Overrides of the profile. */
  readonly timeoutMs?: number;
  readonly maxTokens?: number;
  readonly temperature?: number;
  /** A solver is used only if canHandle() reaches this score. */
  readonly solverThreshold?: number;
}

export interface Chatbot {
  /** `analysis`: optional context analysis (section F); its summary is offered to the model as data. */
  answer(request: AnswerRequest, signal: AbortSignal, history?: readonly ConversationTurn[], analysis?: ContextAnalysis): Promise<AnswerDocument>;
}

export function createChatbot(options: ChatbotOptions): Chatbot {
  const { llm } = options;
  const base = options.profile ?? SMALL_LOCAL_PROFILE;
  const profile: ModelProfile = {
    ...base,
    timeoutMs: options.timeoutMs ?? base.timeoutMs,
    maxOutputTokens: options.maxTokens ?? base.maxOutputTokens,
    temperature: options.temperature ?? base.temperature,
  };
  const timeoutMs = profile.timeoutMs;

  function pickSolver(request: AnswerRequest): SubjectSolver | null {
    let best: SubjectSolver | null = null;
    let bestScore = options.solverThreshold ?? 0.5;
    for (const s of options.solvers ?? []) {
      if (s.subject !== request.subject) continue;
      let score = 0;
      try { score = s.canHandle(request); } catch { continue; }
      if (Number.isFinite(score) && score >= bestScore) { best = s; bestScore = score; }
    }
    return best;
  }

  const chatbot: Chatbot = {
    async answer(request, signal, history = [], analysis) {
      if (llm.local !== true) throw new ChatError('provider-not-local');
      if (signal.aborted) throw new ChatError('cancelled');
      // An explicit timer (cleared below) rather than AbortSignal.timeout, whose timer does not
      // keep the process alive and so could leave a request pending forever.
      const timeoutController = new AbortController();
      const timer = setTimeout(() => timeoutController.abort(new ChatError('timeout')), timeoutMs);
      const timeout = timeoutController.signal;
      const combined = AbortSignal.any([signal, timeout]);
      try {
        return await run(request, signal, timeout, combined, history, [...(analysis === undefined ? [] : analysisSummary(analysis)), ...academicNotes(request)]);
      } finally {
        clearTimeout(timer);
      }
    },
  };
  return chatbot;

  async function run(request: AnswerRequest, signal: AbortSignal, timeout: AbortSignal, combined: AbortSignal, history: readonly ConversationTurn[], notes: readonly string[]): Promise<AnswerDocument> {
      const warnings: string[] = [];

      let solved: SolverResult | null = null;
      const solver = pickSolver(request);
      if (solver !== null) {
        try {
          solved = await callBounded(() => solver.solve(request, combined), combined);
        } catch {
          if (signal.aborted) throw new ChatError('cancelled');
          if (timeout.aborted) throw new ChatError('timeout');
          warnings.push('The calculation engine could not process this question; the answer below is not engine-verified.');
        }
      }
      const engineSections = (solved?.sections ?? []).filter((s) => s.source === 'engine' || s.source === 'course-material');
      // P1d (G): a solver's 'general-knowledge' sections are its curated reference (deterministic,
      // not AI-generated). They were dropped before; they are kept, marked by a heading prefix the
      // model can never produce (model headings always carry a role prefix), and never verified.
      const curatedSections: AnswerSection[] = (solved?.sections ?? [])
        .filter((s) => s.source === 'general-knowledge')
        .map((s) => ({ ...s, heading: s.heading.startsWith(CURATED_HEADING) ? s.heading : `${CURATED_HEADING} — ${s.heading}` }));
      if (solved !== null) warnings.push(...solved.warnings.map((w) => String(w).slice(0, 500)));

      const fitted = fitPrompt(request, history, solved, profile, notes) ?? fitPrompt(request, history, solved, profile);
      if (fitted === null) throw new ChatError('input-too-large');
      if (fitted.droppedHistory + fitted.droppedContext > 0) warnings.push('Some earlier notes were left out to fit the local model\'s context window.');

      const call = async (messages: readonly LlmMessage[]): Promise<string | null> => {
        try {
          const reply = await callBounded(() => llm.complete(messages, { maxTokens: profile.maxOutputTokens, temperature: profile.temperature }, combined), combined);
          // A reply is used only while the request is still live (late replies are discarded).
          if (combined.aborted) throw new Error('late reply');
          return reply;
        } catch {
          if (signal.aborted) throw new ChatError('cancelled');
          if (timeout.aborted) throw new ChatError('timeout');
          return null;
        }
      };
      const engineOnly = (why: string): AnswerDocument => {
        warnings.push(why);
        return { request, sections: [...engineSections, ...curatedSections], verified: solved?.verified === true && engineSections.length > 0 && !hasFailedCheck(engineSections), warnings };
      };

      const raw = await call(fitted.messages);
      if (raw === null) {
        if (engineSections.length + curatedSections.length > 0) return engineOnly('The local AI was unavailable; only the engine result is shown.');
        throw new ChatError('provider-failed');
      }
      let parsed: ParseResult = parseModelResponse(raw);
      // Bounded repair: only for malformed structure, never for empty or oversized replies.
      for (let attempt = 0; !parsed.ok && parsed.reason === 'malformed' && attempt < profile.repairAttempts; attempt++) {
        const repair = profile.promptStyle === 'compact' ? COMPACT_REPAIR_INSTRUCTION : REPAIR_INSTRUCTION;
        const again = await call([...fitted.messages, { role: 'assistant', content: neutralize(String(raw).slice(0, profile.promptStyle === 'compact' ? 600 : 2_000)) }, { role: 'user', content: repair }]);
        if (again === null) break;
        parsed = parseModelResponse(again);
      }
      if (signal.aborted) throw new ChatError('cancelled');
      if (timeout.aborted) throw new ChatError('timeout');
      if (!parsed.ok) {
        if (engineSections.length + curatedSections.length > 0) return engineOnly('The local AI response was unusable; only the engine result is shown.');
        throw new ChatError('invalid-response');
      }
      if (!parsed.structured) warnings.push('The AI response was not structured; it is shown as plain text.');
      const engineVerified = solved?.verified === true && !hasFailedCheck(engineSections);
      const modelSections = defuseCommandLines(applyOutputPolicy(parsed.sections, parsed.roles, engineSections, profile.maxSections ?? 12, warnings, engineVerified), warnings);
      if (modelSections.length === 0 && engineSections.length === 0 && curatedSections.length === 0) throw new ChatError('invalid-response');
      return {
        request,
        sections: [...engineSections, ...curatedSections, ...modelSections],
        verified: solved?.verified === true && engineSections.length > 0 && !hasFailedCheck(engineSections),
        warnings,
      };
  }
}
