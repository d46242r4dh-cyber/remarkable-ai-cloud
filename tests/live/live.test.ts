// Live bridge: end-to-end with a pretend tablet (a loopback HTTP server that speaks the USB web
// interface) and a pretend AI. No real tablet, no network, no API key.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createTabletClient, multipartPdf, parseListing } from '../../src/live/usb.ts';
import { createGeminiReader, parseCommands, ReaderError } from '../../src/live/reader.ts';
import type { FoundCommand, HandledCommand, NotebookReader, PageTopics, ReadOptions } from '../../src/live/reader.ts';
import { StateFile, commandKey, questionSimilarity } from '../../src/live/state.ts';
import { LiveBridge } from '../../src/live/loop.ts';

const NB = '11111111-1111-4111-8111-111111111111';
const FOLDER = '22222222-2222-4222-8222-222222222222';
const NB2 = '33333333-3333-4333-8333-333333333333';
const FAKE_PDF = Buffer.from('%PDF-1.4\n% pretend notebook\n%%EOF\n');

interface Upload { readonly filename: string; readonly bytes: Buffer }

function fakeTablet() {
  const state = { modified: { [NB]: '2026-12-17T10:00:00Z', [NB2]: '2026-12-17T09:00:00Z' } as Record<string, string>, uploads: [] as Upload[], failUploads: 0, downloads: 0 };
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const url = req.url ?? '';
      if (req.method === 'GET' && url === '/documents/') {
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify([
          { ID: NB, VissibleName: 'Maths', Type: 'DocumentType', fileType: 'notebook', ModifiedClient: state.modified[NB] },
          { ID: FOLDER, VissibleName: 'School', Type: 'CollectionType' },
          { ID: '44444444-4444-4444-8444-444444444444', VissibleName: 'AI reply - p1', Type: 'DocumentType', fileType: 'pdf', ModifiedClient: 'x' },
        ]));
        return;
      }
      if (req.method === 'GET' && url === `/documents/${FOLDER}`) {
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify([{ ID: NB2, VissibleName: 'Physics', Type: 'DocumentType', fileType: 'notebook', ModifiedClient: state.modified[NB2] }]));
        return;
      }
      if (req.method === 'GET' && url.startsWith('/download/')) {
        if (url.endsWith('/placeholder')) { res.statusCode = 404; res.end(); return; }
        state.downloads++;
        res.setHeader('content-type', 'application/pdf');
        res.end(FAKE_PDF);
        return;
      }
      if (req.method === 'POST' && url === '/upload') {
        if (state.failUploads > 0) { state.failUploads--; res.statusCode = 500; res.end(); return; }
        const body = Buffer.concat(chunks);
        const m = /filename="([^"]+)"/.exec(body.toString('latin1'));
        const start = body.indexOf('%PDF-');
        const end = body.lastIndexOf(Buffer.from('\r\n--'));
        state.uploads.push({ filename: m?.[1] ?? '', bytes: body.subarray(start, end) });
        res.statusCode = 201; res.end('{}');
        return;
      }
      res.statusCode = 404; res.end();
    });
  });
  return { server, state };
}

function scriptedReader(script: (handled: readonly HandledCommand[], call: number) => FoundCommand[]): NotebookReader & { calls: number; notes: (string | undefined)[]; index: PageTopics[] } {
  const r = { name: 'test-ai', calls: 0, notes: [] as (string | undefined)[], async read(_pdf: Uint8Array, handled: readonly HandledCommand[], o?: ReadOptions) { r.notes.push(o?.notes); o?.onIndex?.(r.index); return script(handled, r.calls++); }, index: [] as PageTopics[] };
  return r;
}

const answer = (page: number, question: string): FoundCommand => ({
  page, kind: 'ANSWER', question, title: 'Linear equation',
  blocks: [{ type: 'paragraph', text: 'x = 4' }, { type: 'math', text: '3x = 12' }],
});

describe('live bridge with a pretend tablet', () => {
  const { server, state } = fakeTablet();
  let base = '';
  let dir = '';
  before(async () => {
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });
  after(() => { server.close(); });

  const make = (reader: NotebookReader, clock: { t: number }, scanExisting = false, minReadGapMs = 0) => {
    dir = mkdtempSync(join(tmpdir(), 'live-'));
    return new LiveBridge({ tablet: createTabletClient({ baseUrl: base }), reader, store: new StateFile(dir), log: () => {}, settleMs: 20_000, now: () => new Date(clock.t), scanExisting, minReadGapMs });
  };

  test('lists notebooks in folders and skips PDFs', async () => {
    const all = await createTabletClient({ baseUrl: base }).listAll();
    assert.deepEqual(all.filter((e) => e.kind === 'notebook').map((e) => e.name).sort(), ['Maths', 'Physics']);
    assert.equal(all.find((e) => e.name.startsWith('AI reply'))?.kind, 'pdf');
  });

  test('a new ANSWER is answered once, after the notebook settles, as a new PDF on the tablet', async () => {
    state.uploads.length = 0;
    const clock = { t: Date.parse('2026-12-17T10:00:00Z') };
    const reader = scriptedReader((handled) => handled.length === 0 ? [answer(2, 'Solve 3x - 5 = 7')] : [answer(2, 'Solve 3x - 5 = 7')]);
    const b = make(reader, clock);
    await b.pass(); // baseline: existing writing is left alone
    assert.equal(reader.calls, 0);
    state.modified[NB] = '2026-12-17T10:05:00Z'; // the student writes
    clock.t += 5_000; await b.pass();
    assert.equal(reader.calls, 0, 'not read while the student may still be writing');
    clock.t += 25_000; const r = await b.pass();
    assert.equal(reader.calls, 1);
    assert.equal(r.answered, 1);
    assert.equal(state.uploads.length, 1);
    assert.match(state.uploads[0]!.filename, /^AI reply - p2 - Linear equation - \d\d\.\d\d\.pdf$/);
    assert.equal(state.uploads[0]!.bytes.subarray(0, 5).toString(), '%PDF-');
    // Unchanged notebook: not read again. Changed again with the same command: no second reply.
    clock.t += 60_000; await b.pass();
    assert.equal(reader.calls, 1);
    state.modified[NB] = '2026-12-17T10:09:00Z';
    clock.t += 1_000; await b.pass(); clock.t += 30_000; await b.pass();
    assert.equal(reader.calls, 2);
    assert.equal(state.uploads.length, 1, 'the same command is never answered twice');
    rmSync(dir, { recursive: true, force: true });
  });

  test('LOCK AI stops answers until UNLOCK AI; a locked ANSWER is never answered later', async () => {
    state.uploads.length = 0;
    const clock = { t: Date.parse('2026-12-17T11:00:00Z') };
    let script: FoundCommand[] = [];
    const reader = scriptedReader(() => script);
    const b = make(reader, clock);
    await b.pass();
    const write = async (cmds: FoundCommand[]) => { script = cmds; state.modified[NB] = new Date(clock.t).toISOString(); clock.t += 1_000; await b.pass(); clock.t += 30_000; await b.pass(); };
    await write([{ page: 1, kind: 'LOCK_AI', question: '', title: '', blocks: [] }]);
    assert.equal(b.locked, true);
    await write([answer(2, 'test question 1')]);
    assert.equal(state.uploads.length, 0);
    await write([{ page: 3, kind: 'UNLOCK_AI', question: '', title: '', blocks: [] }]);
    assert.equal(b.locked, false);
    await write([answer(2, 'test question 1'), answer(4, 'after the test')]);
    assert.equal(state.uploads.length, 1);
    assert.match(state.uploads[0]!.filename, /p4/);
    rmSync(dir, { recursive: true, force: true });
  });

  test('PC lock blocks answers too', async () => {
    state.uploads.length = 0;
    const clock = { t: Date.parse('2026-12-17T12:00:00Z') };
    const reader = scriptedReader(() => [answer(1, 'q')]);
    const b = make(reader, clock);
    await b.pass();
    b.setLocked(true);
    state.modified[NB] = '2026-12-17T12:01:00Z'; clock.t += 1_000; await b.pass(); clock.t += 30_000; await b.pass();
    assert.equal(state.uploads.length, 0);
    rmSync(dir, { recursive: true, force: true });
  });

  test('a failed upload is kept and retried, not regenerated', async () => {
    state.uploads.length = 0;
    const clock = { t: Date.parse('2026-12-17T13:00:00Z') };
    const reader = scriptedReader(() => [answer(5, 'retry me')]);
    const b = make(reader, clock);
    await b.pass();
    state.failUploads = 1;
    state.modified[NB] = '2026-12-17T13:01:00Z'; clock.t += 1_000; await b.pass(); clock.t += 30_000; await b.pass();
    assert.equal(state.uploads.length, 0);
    assert.equal(b.snapshot().pending.length, 1);
    clock.t += 10_000; await b.pass();
    assert.equal(state.uploads.length, 1);
    assert.equal(b.snapshot().pending.length, 0);
    assert.equal(reader.calls, 1);
    rmSync(dir, { recursive: true, force: true });
  });

  test('study commands: hint, summary, and a practice exam whose key comes only on ANSWER KEY', async () => {
    state.uploads.length = 0;
    const clock = { t: Date.parse('2026-12-17T15:00:00Z') };
    let script: FoundCommand[] = [];
    const reader = scriptedReader(() => script);
    const b = make(reader, clock);
    await b.pass();
    const write = async (cmds: FoundCommand[]) => { script = cmds; state.modified[NB] = new Date(clock.t).toISOString(); clock.t += 1_000; await b.pass(); clock.t += 30_000; await b.pass(); };
    const para = (t: string) => [{ type: 'paragraph' as const, text: t }];
    await write([{ ...answer(1, 'Solve 2x = 8'), mode: 'hint' }]);
    await write([{ page: 2, kind: 'SUMMARIZE', question: '', title: 'Cell biology notes', blocks: para('Cells are...') }]);
    await write([{ page: 3, kind: 'ANSWER_KEY', question: '', title: '', blocks: [] }]);
    assert.equal(state.uploads.length, 2, 'no key before an exam exists');
    await write([{ page: 4, kind: 'PRACTICE_EXAM', question: 'quadratics', title: 'Quadratics', blocks: para('1. Solve x^2 = 9'), keyBlocks: para('1. x = 3 or x = -3') }]);
    assert.equal(state.uploads.length, 3);
    assert.doesNotMatch(state.uploads[2]!.bytes.toString('latin1'), /\(-3\)/, 'the exam has no answers in it');
    await write([{ page: 5, kind: 'ANSWER_KEY', question: '', title: '', blocks: [] }]);
    assert.deepEqual(state.uploads.map((u) => u.filename.split(' - ')[0]), ['AI hint', 'AI summary', 'AI practice exam', 'AI exam key']);
    assert.match(state.uploads[3]!.filename, /^AI exam key - p4 - Quadratics/);
    assert.match(state.uploads[3]!.bytes.toString('latin1'), /\(-3\)/, 'the key has the answers');
    rmSync(dir, { recursive: true, force: true });
  });

  test('learning memory is off by default; when on, mistakes shape the next request and PRACTICE keeps its key back', async () => {
    state.uploads.length = 0;
    const clock = { t: Date.parse('2026-12-17T16:00:00Z') };
    let script: FoundCommand[] = [];
    const reader = scriptedReader(() => script);
    const b = make(reader, clock);
    await b.pass();
    const write = async (cmds: FoundCommand[]) => { script = cmds; state.modified[NB] = new Date(clock.t).toISOString(); clock.t += 1_000; await b.pass(); clock.t += 30_000; await b.pass(); };
    await write([{ ...answer(1, 'check 2x+3=11'), mode: 'check', topic: 'linear equations', mistakes: ['sign error when moving terms'] }]);
    assert.deepEqual(b.snapshot().memory.topics, {}, 'nothing is remembered while the memory is off');
    b.setMemory(true);
    await write([{ ...answer(2, 'check 3x-1=5'), mode: 'check', topic: 'linear equations', mistakes: ['sign error when moving terms'] }]);
    await write([{ page: 3, kind: 'PRACTICE', question: '', title: 'Linear equations', blocks: [{ type: 'paragraph', text: '1. Solve 4x - 2 = 10' }], keyBlocks: [{ type: 'paragraph', text: '1. x = 3' }], topic: 'linear equations', mistakes: [] }]);
    assert.match(reader.notes.at(-1) ?? '', /linear equations: .*sign error when moving terms/);
    assert.equal(b.snapshot().examKeys[NB]?.title, 'Linear equations');
    assert.deepEqual(state.uploads.map((u) => u.filename.split(' - ')[0]), ['AI check', 'AI check', 'AI practice']);
    b.setMemory(true, true);
    assert.deepEqual(b.snapshot().memory.topics, {});
    assert.doesNotMatch(reader.notes.at(-1) ?? '', /= \?/, 'automatic mode is off by default');
    b.setAutoEquals(true);
    await write([]);
    assert.match(reader.notes.at(-1) ?? '', /ends in "= \?"/);
    rmSync(dir, { recursive: true, force: true });
  });

  test('SEARCH also lists matching pages of other notebooks from the local index', async () => {
    state.uploads.length = 0;
    const clock = { t: Date.parse('2026-12-17T17:00:00Z') };
    let script: FoundCommand[] = [];
    const reader = scriptedReader(() => script);
    const b = make(reader, clock, true);
    reader.index = [{ page: 3, topics: 'photosynthesis, chloroplast, light reactions' }];
    await b.pass(); clock.t += 30_000; await b.pass(); // both notebooks read and indexed
    assert.equal(Object.keys(b.snapshot().index).length, 2);
    reader.index = [];
    script = [{ page: 1, kind: 'SEARCH', question: 'photosynthesis', title: 'Photosynthesis', blocks: [{ type: 'paragraph', text: 'Page 3 of this notebook.' }] }];
    state.modified[NB] = new Date(clock.t).toISOString(); clock.t += 1_000; await b.pass(); clock.t += 30_000; await b.pass();
    assert.equal(state.uploads.length, 1);
    assert.match(state.uploads[0]!.filename, /^AI search - p1/);
    assert.match(state.uploads[0]!.bytes.toString('latin1'), /\(Physics,\) Tj .*\(3:\) Tj .*\(photosynthesis,\)/);
    rmSync(dir, { recursive: true, force: true });
  });

  test('the same question read slightly differently is not answered twice', async () => {
    state.uploads.length = 0;
    const clock = { t: Date.parse('2026-12-17T18:00:00Z') };
    let script: FoundCommand[] = [];
    const reader = scriptedReader(() => script);
    const b = make(reader, clock);
    await b.pass();
    const write = async (cmds: FoundCommand[]) => { script = cmds; state.modified[NB] = new Date(clock.t).toISOString(); clock.t += 1_000; await b.pass(); clock.t += 30_000; await b.pass(); };
    await write([answer(2, 'Solve 3x - 5 = 7 for x')]);
    await write([answer(2, 'Solve 3x - 5 = 7 tor x')]);
    assert.equal(state.uploads.length, 1);
    await write([answer(2, 'What is the derivative of sin x?')]);
    assert.equal(state.uploads.length, 2, 'a different question on the same page is answered');
    await write([answer(2, 'Solve 3x - 5 = 8 for x')]);
    assert.equal(state.uploads.length, 3, 'a question that differs only in a number is a new question');
    rmSync(dir, { recursive: true, force: true });
  });

  test('AI failures pause reading with a growing wait; requests are spaced out', async () => {
    state.uploads.length = 0;
    const clock = { t: Date.parse('2026-12-17T19:00:00Z') };
    let fail = 2;
    const reader = scriptedReader(() => { if (fail-- > 0) throw new ReaderError('free quota used up', 'quota'); return [answer(1, 'q after quota')]; });
    const b = make(reader, clock, true, 13_000);
    await b.pass(); clock.t += 30_000; await b.pass();
    assert.equal(reader.calls, 1, 'one failed call, then paused');
    clock.t += 60_000; await b.pass();
    assert.equal(reader.calls, 1, 'still paused (5 minutes)');
    clock.t += 5 * 60_000; await b.pass();
    assert.equal(reader.calls, 2, 'tried again, failed again');
    clock.t += 6 * 60_000; await b.pass();
    assert.equal(reader.calls, 2, 'the second pause is 10 minutes');
    clock.t += 5 * 60_000; await b.pass();
    assert.equal(reader.calls, 3);
    assert.equal(state.uploads.length, 1);
    await b.pass();
    assert.equal(reader.calls, 3, 'the other notebook waits for the request gap');
    clock.t += 14_000; await b.pass();
    assert.equal(reader.calls, 4);
    rmSync(dir, { recursive: true, force: true });
  });

  test('--scan-existing reads notebooks already on the tablet', async () => {
    state.uploads.length = 0;
    const clock = { t: Date.parse('2026-12-17T14:00:00Z') };
    const reader = scriptedReader(() => [answer(1, 'old question')]);
    const b = make(reader, clock, true);
    await b.pass(); clock.t += 30_000; await b.pass();
    assert.equal(reader.calls, 2, 'both notebooks read');
    assert.equal(state.uploads.length, 2);
    rmSync(dir, { recursive: true, force: true });
  });
});

describe('live bridge pieces', () => {
  test('listing parser keeps only valid ids', () => {
    const l = parseListing(Buffer.from(JSON.stringify([{ ID: 'bad' }, { ID: NB, VissibleName: 'A', Type: 'DocumentType', fileType: 'notebook' }])), null);
    assert.equal(l.length, 1);
  });

  test('upload body strips odd characters from the title', () => {
    const body = multipartPdf('a"b\r\nc/../d', FAKE_PDF, 'XX').toString('latin1');
    assert.match(body, /filename="abc..d.pdf"/);
  });

  test('model output is checked strictly', () => {
    const cmds = parseCommands(JSON.stringify({ commands: [
      { page: 1, kind: 'ANSWER', question: 'q', title: 't', blocks: [{ type: 'paragraph', text: 'ok' }] },
      { page: 0, kind: 'ANSWER', question: 'q', title: 't', blocks: [{ type: 'paragraph', text: 'ok' }] },
      { page: 2, kind: 'DELETE', question: '', title: '', blocks: [] },
      { page: 3, kind: 'ANSWER', question: 'q', title: 't', blocks: [] },
      { page: 4, kind: 'LOCK_AI', question: '', title: '', blocks: [] },
    ] }));
    assert.deepEqual(cmds.map((c) => `${c.page}${c.kind}`), ['1ANSWER', '4LOCK_AI']);
    assert.throws(() => parseCommands('not json'), ReaderError);
    const exam = parseCommands(JSON.stringify({ commands: [
      { page: 1, kind: 'PRACTICE_EXAM', mode: 'answer', question: '', title: 't', blocks: [{ type: 'paragraph', text: 'Q1' }], key_blocks: [] },
      { page: 2, kind: 'PRACTICE_EXAM', mode: 'answer', question: '', title: 't', blocks: [{ type: 'paragraph', text: 'Q1' }], key_blocks: [{ type: 'paragraph', text: 'A1' }] },
      { page: 3, kind: 'ANSWER', mode: 'check', question: 'q', title: 't', blocks: [{ type: 'paragraph', text: 'ok' }], key_blocks: [{ type: 'paragraph', text: 'leak' }] },
    ] }));
    assert.deepEqual(exam.map((c) => [c.page, c.mode ?? '', c.keyBlocks?.length ?? -1]), [[2, '', 1], [3, 'check', -1]], 'an exam needs its key; other commands carry none');
  });

  test('question similarity', () => {
    assert.ok(questionSimilarity('Solve 3x - 5 = 7 for x', 'solve 3x-5=7 tor x') >= 0.8);
    assert.ok(questionSimilarity('Solve 3x - 5 = 7', 'Find the area of a circle of radius 2') < 0.5);
  });

  test('command keys ignore spacing and case in the question', () => {
    assert.equal(commandKey(NB, 2, 'ANSWER', 'Solve 3x - 5 = 7'), commandKey(NB, 2, 'ANSWER', 'solve 3x-5=7 '));
    assert.notEqual(commandKey(NB, 2, 'ANSWER', 'Solve 3x - 5 = 7'), commandKey(NB, 3, 'ANSWER', 'Solve 3x - 5 = 7'));
  });

  test('Gemini reader sends the PDF and falls back to the next model on quota', async () => {
    const seen: string[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      seen.push(url);
      const body = JSON.parse(String(init.body));
      assert.equal(body.contents[0].parts[0].inline_data.mime_type, 'application/pdf');
      assert.equal((init.headers as Record<string, string>)['x-goog-api-key'], 'k'.repeat(30));
      if (seen.length === 1) return new Response('{}', { status: 429 });
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ commands: [{ page: 1, kind: 'ANSWER', question: '2+2', title: 'Sum', blocks: [{ type: 'paragraph', text: '4' }] }] }) }] } }] }), { status: 200 });
    }) as unknown as typeof fetch;
    const r = createGeminiReader({ apiKey: 'k'.repeat(30), models: ['m1', 'm2'], fetchImpl });
    let idx: readonly PageTopics[] = [];
    const out = await r.read(new Uint8Array(FAKE_PDF), [], { onIndex: (p) => { idx = p; } });
    assert.deepEqual(idx, []);
    assert.equal(out[0]?.question, '2+2');
    assert.match(seen[0]!, /models\/m1:generateContent$/);
    assert.match(seen[1]!, /models\/m2:generateContent$/);
  });

  test('Gemini reader finds a current Flash model when the configured names are gone', async () => {
    const seen: string[] = [];
    const fetchImpl = (async (url: string) => {
      seen.push(url);
      if (url.includes('?pageSize')) return new Response(JSON.stringify({ models: [
        { name: 'models/gemini-9-flash', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/gemini-9-flash-image', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/text-embedding-9', supportedGenerationMethods: ['embedContent'] },
      ] }), { status: 200 });
      if (url.includes('gemini-9-flash:')) return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"commands":[]}' }] } }] }), { status: 200 });
      return new Response('{}', { status: 404 });
    }) as unknown as typeof fetch;
    const r = createGeminiReader({ apiKey: 'k'.repeat(30), models: ['old-model'], fetchImpl });
    assert.deepEqual(await r.read(new Uint8Array(FAKE_PDF), []), []);
    assert.equal(seen.length, 3);
  });

  test('no key gives a clear message', () => {
    assert.throws(() => createGeminiReader({ apiKey: '' }), /aistudio\.google\.com/);
  });
});
