// Provider-independent page readings (Agent 2): frame conversion, calibration policy, alternatives,
// missing symbols, exclusions and the strict command reading. Synthetic data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { NotebookPage } from '../../../src/contracts/index.ts';
import { detectCommands } from '../../../src/activation/index.ts';
import type { PageReading, ReadingLine } from '../../../src/recognition/index.ts';
import { CONFLICT_CONFIDENCE, ReadingFormatError, UNREADABLE, UNSCORED_CONFIDENCE, createReadingProvider, readingToBlocks, recognizePage } from '../../../src/recognition/index.ts';
import { PT_PER_PX } from '../../fixtures/recognition/pageReader.ts';

const PAGE = { width: 1404, height: 1872 };
const FRAME = { width: 1404 * PT_PER_PX, height: 1872 * PT_PER_PX };
const box = (row: number) => ({ x: 25, y: 30 + row * 20, width: 120, height: 14 });
const line = (row: number, content: string, extra: Partial<ReadingLine> = {}, score?: number): ReadingLine => ({
  kind: 'text', bbox: box(row), candidates: [{ content, ...(score === undefined ? {} : { score }) }], ...extra,
});
const read = (lines: readonly ReadingLine[], calibrated = true, options = {}) => readingToBlocks({ frame: FRAME, lines }, PAGE, calibrated, options);
const pageOf = (reading: PageReading | (() => never)): { page: NotebookPage; provider: ReturnType<typeof createReadingProvider> } => ({
  page: { snapshot: 'snap-1', notebook: 'nb' as NotebookPage['notebook'], pageIndex: 0, width: 1404, height: 1872, strokes: [] },
  provider: createReadingProvider({ info: { name: 'mock-reader', mock: true, input: 'fixture', local: true, calibrated: true }, read: async () => (typeof reading === 'function' ? reading() : reading) }),
});

describe('page readings: coordinate frame', () => {
  test('bboxes are scaled from the reading frame (PDF points) to the page frame (device pixels)', () => {
    const { blocks } = read([line(0, 'Photosynthesis', {}, 0.95)]);
    const b = blocks[0]!.bbox;
    for (const [got, want] of [[b.x, 25 / PT_PER_PX], [b.y, 30 / PT_PER_PX], [b.width, 120 / PT_PER_PX], [b.height, 14 / PT_PER_PX]] as const) assert.ok(Math.abs(got - want) < 1e-9);
  });

  test('a frame with another aspect ratio is refused, and recognition fails closed', async () => {
    assert.throws(() => readingToBlocks({ frame: { width: 595, height: 842 }, lines: [line(0, 'x', {}, 0.9)] }, PAGE, true), ReadingFormatError);
    const { page, provider } = pageOf({ frame: { width: 595, height: 842 }, lines: [line(0, 'ANSWER', {}, 0.99)] });
    const out = await recognizePage(provider, page, new AbortController().signal);
    assert.equal(out.status, 'failed');
  });

  test('a box outside the page fails closed in recognizePage', async () => {
    const { page, provider } = pageOf({ frame: FRAME, lines: [{ kind: 'text', bbox: { x: FRAME.width - 5, y: 10, width: 50, height: 10 }, candidates: [{ content: 'x', score: 0.9 }] }] });
    assert.deepEqual(await recognizePage(provider, page, new AbortController().signal).then((o) => o.status), 'failed');
  });
});

describe('page readings: confidence policy', () => {
  test('an uncalibrated score is never used: the line is unscored (below the uncertain and command thresholds)', () => {
    const { blocks, notes } = read([line(0, 'ANSWER', {}, 0.99)], false);
    assert.equal(blocks[0]!.confidence, UNSCORED_CONFIDENCE);
    assert.ok(notes.some((n) => n.note === 'unscored'));
    assert.equal(detectCommands({ snapshot: 's', pageIndex: 0, blocks }).commands.length, 0);
    assert.equal(detectCommands({ snapshot: 's', pageIndex: 0, blocks }).rejections[0]!.reason, 'low-confidence');
  });

  test('a calibration map turns raw scores into calibrated probabilities', () => {
    const { blocks } = read([line(0, 'Explain osmosis', {}, 0.8)], false, { calibration: [[0, 0], [0.8, 0.95], [1, 0.99]] });
    assert.ok(Math.abs(blocks[0]!.confidence - 0.95) < 1e-9);
  });

  test('a calibrated source keeps its score; a line without a score is unscored', () => {
    const { blocks } = read([line(0, 'Explain osmosis', {}, 0.93), line(1, 'Define diffusion')]);
    assert.deepEqual(blocks.map((b) => b.confidence), [0.93, UNSCORED_CONFIDENCE]);
  });

  test('a close alternative that differs materially caps the line; an immaterial or distant one does not', () => {
    const alt = (content: string, score: number) => ({ content, score });
    const { blocks } = read([
      { kind: 'math', bbox: box(0), candidates: [alt('2x + 3 = 11', 0.8), alt('2x + 8 = 11', 0.72)] },
      { kind: 'math', bbox: box(1), candidates: [alt('2x + 3 = 11', 0.8), alt('2x+3=11', 0.79)] },
      { kind: 'math', bbox: box(2), candidates: [alt('2x + 3 = 11', 0.9), alt('2x + 8 = 11', 0.4)] },
    ]);
    assert.deepEqual(blocks.map((b) => b.confidence), [CONFLICT_CONFIDENCE, 0.8, 0.9]);
  });

  test('a command must be read exactly: any close alternative caps it', () => {
    const { blocks } = read([{ kind: 'text', bbox: box(0), candidates: [{ content: 'ANSWER', score: 0.93 }, { content: 'ANSWERS', score: 0.85 }] }]);
    assert.equal(blocks[0]!.confidence, CONFLICT_CONFIDENCE);
    assert.equal(detectCommands({ snapshot: 's', pageIndex: 0, blocks }).commands.length, 0);
  });
});

describe('page readings: the strict command reading', () => {
  test('a context selection cannot create a command: the strict top-1 is kept and capped', () => {
    const { blocks, notes } = read([line(0, 'ANSWER', { words: [['ANSWFR', 'ANSWER']] }, 0.97)]);
    assert.equal(blocks[0]!.content, 'ANSWFR');
    assert.ok(notes.some((n) => n.note === 'strict-command-reading' && n.changed));
    assert.deepEqual(detectCommands({ snapshot: 's', pageIndex: 0, blocks }), { commands: [], rejections: [] });
  });

  test('a strict command under a different delivered reading reaches the detector, capped', () => {
    const { blocks } = read([line(0, 'answer', { words: [['ANSWER']] }, 0.97)]);
    assert.equal(blocks[0]!.content, 'ANSWER');
    assert.equal(blocks[0]!.confidence, CONFLICT_CONFIDENCE);
    assert.equal(detectCommands({ snapshot: 's', pageIndex: 0, blocks }).rejections[0]!.reason, 'low-confidence');
  });

  test('an exact, calibrated, standalone command is a command', () => {
    const { blocks } = read([line(0, 'Solve 2x = 8', {}, 0.95), line(1, 'ANSWER', { words: [['ANSWER', 'ANSWERS']] }, 0.97)]);
    assert.equal(detectCommands({ snapshot: 's', pageIndex: 0, blocks }).commands[0]!.kind, 'ANSWER');
  });

  test('crossed-out or written-over commands never activate', () => {
    const { blocks } = read([line(0, 'ANSWER', { struck: true }, 0.99), line(2, 'LOCK AI', { excluded: { writtenOver: 1 } }, 0.99)]);
    assert.equal(blocks[0]!.content, '~~ANSWER~~');
    const d = detectCommands({ snapshot: 's', pageIndex: 0, blocks });
    assert.equal(d.commands.length, 0);
    assert.deepEqual(d.rejections.map((r) => r.reason).sort(), ['decorated', 'low-confidence']);
  });
});

describe('page readings: missing symbols and exclusions', () => {
  test('unread words, unrecognized ink and replacement characters become [unreadable] and cap the line', () => {
    const { blocks } = read([
      line(0, 'x + y = 3', { words: [['x'], ['+'], [], ['='], ['3']] }, 0.95),
      line(1, 'v = 3 m/s', { excluded: { unrecognized: 2 } }, 0.95),
      { kind: 'math', bbox: box(2), candidates: [{ content: 'x^{2} + � = 0', score: 0.9 }] },
    ]);
    assert.ok(blocks.every((b) => b.content.includes(UNREADABLE) && b.confidence === CONFLICT_CONFIDENCE));
    assert.equal(blocks[2]!.content, 'x^{2} + [unreadable] = 0');
    const own = read([line(0, 'v = [unreadable] m/s', {}, 0.97)]).blocks[0]!;
    assert.deepEqual([own.content, own.confidence], ['v = [unreadable] m/s', CONFLICT_CONFIDENCE], "an engine's own placeholder caps the line too");
  });

  test('ink with no reading at all is [unreadable] with confidence 0; an empty diagram is a [diagram]', () => {
    const { blocks } = read([
      { kind: 'text', bbox: box(0), candidates: [], words: [[], []] },
      { kind: 'diagram', bbox: box(3), candidates: [] },
      { kind: 'text', bbox: box(6), candidates: [] },
    ]);
    assert.deepEqual(blocks.map((b) => [b.content, b.confidence]), [[UNREADABLE, 0], ['[diagram]', UNSCORED_CONFIDENCE]]);
  });

  test('crossed-out words inside a line cap it; a crossed-out line is marked struck', () => {
    const { blocks } = read([line(0, 'm = 2 kg', { excluded: { crossedOut: 1 } }, 0.95), line(1, 'm = 3 kg', { struck: true }, 0.95)]);
    assert.equal(blocks[0]!.confidence, CONFLICT_CONFIDENCE);
    assert.equal(blocks[1]!.content, '~~m = 3 kg~~');
  });
});

describe('page readings: untrusted input', () => {
  for (const [name, reading] of [
    ['not an object', 'ANSWER'],
    ['lines missing', { frame: FRAME }],
    ['an unknown line field (a confidence the converter would ignore)', { frame: FRAME, lines: [{ ...line(0, 'x'), confidence: 0.99 }] }],
    ['a score out of range', { frame: FRAME, lines: [line(0, 'x', {}, 1.5)] }],
    ['a negative box', { frame: FRAME, lines: [{ ...line(0, 'x', {}, 0.9), bbox: { x: 1, y: 1, width: -3, height: 4 } }] }],
    ['a zero frame', { frame: { width: 0, height: 0 }, lines: [] }],
    ['too many candidates', { frame: FRAME, lines: [{ ...line(0, 'x'), candidates: Array.from({ length: 17 }, () => ({ content: 'x' })) }] }],
    ['a non-integer exclusion count', { frame: FRAME, lines: [line(0, 'x', { excluded: { crossedOut: 0.5 } })] }],
  ] as const) {
    test(`refused: ${name}`, () => assert.throws(() => readingToBlocks(reading, PAGE, true), ReadingFormatError));
  }

  test('a reader error or a cancelled read fails closed', async () => {
    const { page, provider } = pageOf(() => { throw new Error('engine crashed'); });
    assert.deepEqual(await recognizePage(provider, page, new AbortController().signal), { status: 'failed', reason: 'provider-error', provider: provider.info });
    const ac = new AbortController();
    ac.abort();
    assert.equal((await recognizePage(pageOf({ frame: FRAME, lines: [] }).provider, page, ac.signal)).status, 'failed');
  });
});
