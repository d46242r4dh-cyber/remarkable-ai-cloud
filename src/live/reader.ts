// Live bridge: reads a notebook PDF with Google's Gemini API (free tier) and answers new commands.
//
// One request per changed notebook. The model gets the notebook's PDF export and the list of
// commands already handled, and returns only NEW commands, each with its answer. Free-tier use:
// Google may use the content to improve its products, so the bridge sends only notebooks that
// change while it runs, never the whole library.

export type CommandKind =
  | 'ANSWER' | 'SEARCH' | 'SUMMARIZE' | 'STUDY_GUIDE' | 'FLASHCARDS' | 'PRACTICE_EXAM' | 'PRACTICE' | 'ANSWER_KEY'
  | 'LOCK_AI' | 'UNLOCK_AI';
export const COMMAND_KINDS: readonly CommandKind[] = ['ANSWER', 'SEARCH', 'SUMMARIZE', 'STUDY_GUIDE', 'FLASHCARDS', 'PRACTICE_EXAM', 'PRACTICE', 'ANSWER_KEY', 'LOCK_AI', 'UNLOCK_AI'];
/** Commands that produce help and are therefore blocked while the AI is locked. */
export const ASSIST_KINDS: readonly CommandKind[] = ['ANSWER', 'SEARCH', 'SUMMARIZE', 'STUDY_GUIDE', 'FLASHCARDS', 'PRACTICE_EXAM', 'PRACTICE', 'ANSWER_KEY'];
/** Commands whose answers are kept back until ANSWER KEY. */
export const KEYED_KINDS: readonly CommandKind[] = ['PRACTICE_EXAM', 'PRACTICE'];

/** How an ANSWER is given. */
export type AnswerMode = 'answer' | 'hint' | 'check' | 'explain' | 'tutor';
export const ANSWER_MODES: readonly AnswerMode[] = ['answer', 'hint', 'check', 'explain', 'tutor'];

export type BlockType = 'heading' | 'paragraph' | 'math' | 'graph' | 'figure';
export const BLOCK_TYPES: readonly BlockType[] = ['heading', 'paragraph', 'math', 'graph', 'figure'];
export interface AnswerBlock { readonly type: BlockType; readonly text: string }

export interface FoundCommand {
  /** 1-based page number in the notebook. */
  readonly page: number;
  readonly kind: CommandKind;
  /** ANSWER only: how to answer (from words written after ANSWER, e.g. "ANSWER HINT"). */
  readonly mode?: AnswerMode;
  /** The handwritten question or instruction as read (empty for LOCK AI / UNLOCK AI). */
  readonly question: string;
  readonly title: string;
  readonly blocks: readonly AnswerBlock[];
  /** PRACTICE_EXAM and PRACTICE only: the answer key, kept back until the student writes ANSWER KEY. */
  readonly keyBlocks?: readonly AnswerBlock[];
  /** For the optional learning memory: the topic, and any mistakes the student made (ANSWER CHECK). */
  readonly topic?: string;
  readonly mistakes?: readonly string[];
}

export interface HandledCommand { readonly page: number; readonly kind: CommandKind; readonly question: string }

/** A few keywords per page, kept on the laptop for SEARCH. */
export interface PageTopics { readonly page: number; readonly topics: string }

export interface ReadOptions {
  /** Extra context from the bridge (the learning memory, when it is on). */
  readonly notes?: string;
  readonly signal?: AbortSignal;
  /** Receives the page index the model returns with the commands. */
  readonly onIndex?: (pages: readonly PageTopics[]) => void;
}

export interface NotebookReader {
  readonly name: string;
  read(pdf: Uint8Array, handled: readonly HandledCommand[], options?: ReadOptions): Promise<FoundCommand[]>;
}

export class ReaderError extends Error {
  readonly code: 'no-key' | 'quota' | 'http' | 'bad-output' | 'too-large';
  constructor(message: string, code: ReaderError['code']) {
    super(message);
    this.code = code;
    this.name = 'ReaderError';
  }
}

export const DEFAULT_MODELS: readonly string[] = ['gemini-3-flash-preview', 'gemini-flash-latest', 'gemini-2.5-flash'];
const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';
const MAX_PDF_BYTES = 14 * 1024 * 1024; // inline request limit is 20 MB after base64

export const SYSTEM_PROMPT = `You are a patient tutor connected to a student's reMarkable tablet. You receive the PDF export of one handwritten notebook.

The student controls you by writing commands by hand, each on its own line, as an instruction (not inside a sentence like "my answer was 4"):
- ANSWER: answer the question just above it on the same page. The student may add a mode word after it:
  ANSWER HINT (mode "hint": one or two hints, never the final result),
  ANSWER CHECK (mode "check": check the student's own working above, say whether each step is right, point to the first mistake and why, without giving the full solution),
  ANSWER EXPLAIN (mode "explain": explain the idea behind the question in depth, then solve),
  ANSWER TUTOR (mode "tutor": ask one guiding question and give a first step only),
  plain ANSWER (mode "answer": final result first, then clear numbered steps, then a one-line check).
- SEARCH followed by words: find where in this notebook those words or that topic appear; answer with a list of page numbers and one line each. (Pages of other notebooks are searched by the bridge.)
- SUMMARIZE: summarize the notes on this page (or the pages named next to it, e.g. "SUMMARIZE PAGES 1-4"), with the key points and formulas.
- STUDY GUIDE: an organized study guide from the notes on this page (or the named pages): key ideas, definitions, formulas, worked example, common mistakes.
- FLASHCARDS: 8 to 15 flashcards from the notes (or the topic written next to it), each as a "Q:" paragraph followed by an "A:" paragraph.
- PRACTICE EXAM: a practice exam on the topics written next to or above it (or this page's notes): 6 to 10 numbered questions, mixed difficulty, NO answers in "blocks". Put the full worked answers in "key_blocks".
- PRACTICE: 5 to 8 targeted practice questions on the student's weak topics and repeated mistakes (listed in the learning notes you get, if any; otherwise on this page's notes), easiest first, NO answers in "blocks"; full worked answers in "key_blocks".
- ANSWER KEY: the student asks for the answer key of the most recent practice exam or practice set. Report it with empty blocks; the bridge has the key.
- LOCK AI: from now on nothing is answered (used during tests). UNLOCK AI: answering is allowed again.

You also get the list of commands already handled. Report ONLY commands that are not in that list. If nothing new is there, return an empty list.

For each new command:
- "page": the 1-based page number in the PDF where the command is written.
- "question": transcribe exactly the handwritten question or instruction it refers to (for ANSWER, the question; for the others, any topic or page range written with it; empty if none).
- "mode": for ANSWER, one of answer, hint, check, explain, tutor; for other commands, "answer".
- "title": 2 to 6 words naming the topic, e.g. "Solving a linear equation". Never use the words ANSWER, LOCK or UNLOCK in it.
- "blocks": the document to give the student. Use "heading" for section titles, "paragraph" for text and "math" for formulas in simple LaTeX (fractions, powers, roots, Greek letters, subscripts; no tables, no \\begin environments). Keep an answer to one or two pages.
  To draw a graph of functions, add a "graph" block whose text lists the functions of x and the range, e.g. "y = x^2 - 4; y = 2x + 1; x from -5 to 5" (use * for multiplication, ^ for powers, sqrt, sin, cos, tan, ln, log, abs, pi). The bridge computes the points; never list points yourself.
  For a diagram, add a "figure" block whose text is ONE JSON object of one of these kinds:
   {"kind":"free-body","title":"...","object":"block","forces":[{"label":"Weight","direction":"down","magnitude":20,"unit":"N"}]} (direction: up, down, left, right or an angle in degrees);
   {"kind":"vectors","title":"...","unit":"N","vectors":[{"label":"A","x":3,"y":0}],"resultant":{"label":"R"}};
   {"kind":"circuit","title":"...","elements":[{"type":"battery","value":9,"unit":"V"},{"type":"resistor","label":"R1","value":4,"unit":"ohm"},{"parallel":[[{"type":"lamp"}],[{"type":"resistor","value":6,"unit":"ohm"}]]}]} (types: cell, battery, resistor, variable-resistor, lamp, switch-open, switch-closed, ammeter, voltmeter, capacitor, diode);
   {"kind":"punnett","title":"...","parent1":{"label":"Aa","gametes":["A","a"]},"parent2":{"label":"Aa","gametes":["A","a"]}};
   {"kind":"process","title":"...","steps":[{"label":"Glycolysis","detail":"in the cytoplasm"}],"cycle":false};
   {"kind":"table","title":"...","columns":["x","y"],"rows":[["1","2"]]};
   {"kind":"motion-graph","title":"...","quantity":"velocity","timeUnit":"s","valueUnit":"m/s","points":[[0,0],[5,10]]}.
  Only draw when it helps. Never write the words ANSWER, LOCK AI or UNLOCK AI on a line of their own.
- "key_blocks": only for PRACTICE EXAM and PRACTICE; empty for everything else.
- "topic": the school topic in 1 to 4 words (e.g. "quadratic equations", "cell respiration"); empty for LOCK_AI and UNLOCK_AI.
- "mistakes": for ANSWER CHECK, each distinct mistake the student made, in a few words (e.g. "sign error when moving terms"); otherwise empty.
- If the handwriting is unclear, say what you read and work from that, noting the uncertainty in the first paragraph.
For LOCK_AI, UNLOCK_AI and ANSWER_KEY use an empty title and no blocks.
Also return "pages": for EVERY page of the PDF, its number and 3 to 12 keywords naming what is on it (topics, terms, formulas), so the student can search later. Use "" for a blank page.
Use the student's other notes in this notebook as context (definitions, variables, the course), and say when you go beyond them.`;

const BLOCKS_SCHEMA = {
  type: 'ARRAY',
  items: {
    type: 'OBJECT',
    properties: { type: { type: 'STRING', enum: [...BLOCK_TYPES] }, text: { type: 'STRING' } },
    required: ['type', 'text'],
  },
} as const;

export const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    commands: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          page: { type: 'INTEGER' },
          kind: { type: 'STRING', enum: [...COMMAND_KINDS] },
          mode: { type: 'STRING', enum: [...ANSWER_MODES] },
          question: { type: 'STRING' },
          title: { type: 'STRING' },
          blocks: BLOCKS_SCHEMA,
          key_blocks: BLOCKS_SCHEMA,
          topic: { type: 'STRING' },
          mistakes: { type: 'ARRAY', items: { type: 'STRING' } },
        },
        required: ['page', 'kind', 'mode', 'question', 'title', 'blocks', 'key_blocks', 'topic', 'mistakes'],
      },
    },
    pages: {
      type: 'ARRAY',
      items: { type: 'OBJECT', properties: { page: { type: 'INTEGER' }, topics: { type: 'STRING' } }, required: ['page', 'topics'] },
    },
  },
  required: ['commands', 'pages'],
} as const;

export function handledText(handled: readonly HandledCommand[]): string {
  if (handled.length === 0) return 'Commands already handled: none.';
  return 'Commands already handled (do not report these again):\n' + handled
    .map((h) => `- page ${h.page}: ${h.kind}${h.question ? ` (question: ${JSON.stringify(h.question.slice(0, 200))})` : ''}`).join('\n');
}

function parseBlocks(v: unknown): AnswerBlock[] {
  const blocks: AnswerBlock[] = [];
  if (!Array.isArray(v)) return blocks;
  for (const b of v.slice(0, 150)) {
    const bb = b as Record<string, unknown>;
    if (BLOCK_TYPES.includes(bb?.type as BlockType) && typeof bb.text === 'string' && bb.text.trim() !== '') {
      blocks.push({ type: bb.type as BlockType, text: bb.text.slice(0, 8000) });
    }
  }
  return blocks;
}

export function parsePages(text: string): PageTopics[] {
  let data: unknown;
  try { data = JSON.parse(text); } catch { return []; }
  const pages = (data as { pages?: unknown })?.pages;
  if (!Array.isArray(pages)) return [];
  return pages.slice(0, 1000).flatMap((p) => {
    const r = p as Record<string, unknown>;
    return Number.isSafeInteger(r?.page) && (r.page as number) >= 1 && typeof r.topics === 'string' && r.topics.trim() !== ''
      ? [{ page: r.page as number, topics: r.topics.trim().slice(0, 300) }] : [];
  });
}

/** Strict check of the model's JSON. Anything malformed is dropped, never guessed. */
export function parseCommands(text: string, pageCount = Infinity): FoundCommand[] {
  let data: unknown;
  try { data = JSON.parse(text); } catch { throw new ReaderError('the model did not return JSON', 'bad-output'); }
  const list = (data as { commands?: unknown })?.commands;
  if (!Array.isArray(list)) throw new ReaderError('the model returned no command list', 'bad-output');
  const out: FoundCommand[] = [];
  for (const c of list.slice(0, 50)) {
    if (typeof c !== 'object' || c === null) continue;
    const r = c as Record<string, unknown>;
    const page = r.page;
    if (!Number.isSafeInteger(page) || (page as number) < 1 || (page as number) > pageCount) continue;
    if (!COMMAND_KINDS.includes(r.kind as CommandKind)) continue;
    const kind = r.kind as CommandKind;
    const blocks = parseBlocks(r.blocks);
    const keyBlocks = parseBlocks(r.key_blocks);
    const needsBlocks = kind !== 'LOCK_AI' && kind !== 'UNLOCK_AI' && kind !== 'ANSWER_KEY';
    if (needsBlocks && blocks.length === 0) continue;
    if (KEYED_KINDS.includes(kind) && keyBlocks.length === 0) continue;
    const mode = kind === 'ANSWER' && ANSWER_MODES.includes(r.mode as AnswerMode) ? r.mode as AnswerMode : undefined;
    out.push({
      page: page as number,
      kind,
      ...(mode ? { mode } : {}),
      question: typeof r.question === 'string' ? r.question.slice(0, 2000) : '',
      title: typeof r.title === 'string' ? r.title.slice(0, 80) : '',
      blocks: needsBlocks ? blocks : [],
      ...(KEYED_KINDS.includes(kind) ? { keyBlocks } : {}),
      ...(typeof r.topic === 'string' && r.topic.trim() !== '' ? { topic: r.topic.trim().toLowerCase().slice(0, 60) } : {}),
      ...(Array.isArray(r.mistakes) ? { mistakes: r.mistakes.filter((m): m is string => typeof m === 'string' && m.trim() !== '').map((m) => m.trim().slice(0, 120)).slice(0, 8) } : {}),
    });
  }
  return out;
}

/** Flash models this key can use for generateContent, newest-looking names first. */
export async function discoverFlashModels(doFetch: typeof fetch, apiKey: string): Promise<string[]> {
  const res = await doFetch(`${ENDPOINT}?pageSize=200`, { headers: { 'x-goog-api-key': apiKey }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) return [];
  const json = await res.json() as { models?: { name?: string; supportedGenerationMethods?: string[] }[] };
  return (json.models ?? [])
    .filter((m) => (m.supportedGenerationMethods ?? []).includes('generateContent'))
    .map((m) => String(m.name ?? '').replace(/^models\//, ''))
    .filter((n) => /flash/.test(n) && !/(image|tts|audio|live|embedding|thinking-exp)/.test(n))
    .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
    .slice(0, 4);
}

export interface GeminiOptions {
  readonly apiKey: string;
  readonly models?: readonly string[];
  readonly fetchImpl?: typeof fetch;
  readonly timeoutMs?: number;
}

export function createGeminiReader(options: GeminiOptions): NotebookReader {
  if (!options.apiKey) throw new ReaderError('No Gemini API key. Get a free one at https://aistudio.google.com/apikey and put it in the GEMINI_API_KEY setting.', 'no-key');
  const models = options.models && options.models.length > 0 ? options.models : DEFAULT_MODELS;
  const doFetch = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 180_000;

  return {
    name: `gemini (${models.join(', ')})`,
    async read(pdf, handled, readOptions = {}) {
      const { notes, signal, onIndex } = readOptions;
      if (pdf.length > MAX_PDF_BYTES) throw new ReaderError('this notebook is too large to send in one request; move older pages into another notebook', 'too-large');
      const body = JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [{
          role: 'user',
          parts: [
            { inline_data: { mime_type: 'application/pdf', data: Buffer.from(pdf).toString('base64') } },
            { text: handledText(handled) + (notes ? `\n\n${notes}` : '') },
          ],
        }],
        generationConfig: { responseMimeType: 'application/json', responseSchema: RESPONSE_SCHEMA, temperature: 0.2, maxOutputTokens: 32768 },
      });
      let lastError: ReaderError | null = null;
      let tryList = [...models];
      let discovered = false;
      for (let i = 0; i < tryList.length; i++) {
        const model = tryList[i]!;
        const ctl = AbortSignal.any([AbortSignal.timeout(timeoutMs), ...(signal ? [signal] : [])]);
        let res: Response;
        try {
          res = await doFetch(`${ENDPOINT}/${encodeURIComponent(model)}:generateContent`, {
            method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': options.apiKey }, body, signal: ctl,
          });
        } catch (e) {
          if (signal?.aborted) throw e;
          lastError = new ReaderError(`could not reach Gemini (${(e as Error).name})`, 'http');
          continue;
        }
        if (res.status === 429) { lastError = new ReaderError(`free quota used up for ${model}`, 'quota'); continue; }
        if (res.status >= 500) { lastError = new ReaderError(`Gemini busy (HTTP ${res.status}) for ${model}`, 'http'); continue; }
        if (res.status === 404) {
          lastError = new ReaderError(`model ${model} is not available`, 'http');
          // Model names change over time: when every configured name is gone, ask Google which Flash models exist.
          if (i === tryList.length - 1 && !discovered) {
            discovered = true;
            tryList = tryList.concat(await discoverFlashModels(doFetch, options.apiKey).catch(() => []));
          }
          continue;
        }
        if (!res.ok) {
          const detail = (await res.text().catch(() => '')).slice(0, 300);
          throw new ReaderError(`Gemini error HTTP ${res.status}: ${detail}`, 'http');
        }
        const json = await res.json() as { candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[] };
        const cand = json.candidates?.[0];
        if (!cand) throw new ReaderError('Gemini returned no answer (the request may have been blocked)', 'bad-output');
        if (cand.finishReason === 'MAX_TOKENS') throw new ReaderError('Gemini stopped before finishing (reply too long)', 'bad-output');
        const text = (cand.content?.parts ?? []).filter((p) => p.thought !== true).map((p) => p.text ?? '').join('');
        const commands = parseCommands(text);
        onIndex?.(parsePages(text));
        return commands;
      }
      throw lastError ?? new ReaderError('no model configured', 'http');
    },
  };
}
