// Agent 11 native-format acceptance checks (for the controlled tablet retrieval, E3e).
// Part 1 (always): the checks pass on a SIMULATED protocol export and each fault fails exactly the check it should.
// Part 2 (skipped unless A11_NATIVE_ACCEPTANCE_DIR is set, on the owner-approved retrieval machine only): reads
// export1.rmdoc [export2.rmdoc] [page1-units.json] [template.rmdoc + template.sha256] from that directory, prints the
// numbers-only report and writes nothing. The retrieved files are synthetic protocol files and are never committed.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readNativeDocument } from '../../../prototypes/agent11/nativeDocument.ts';
import { evaluateNativeAcceptance, type AcceptanceInput } from '../../../prototypes/agent11/nativeAcceptance.ts';
import { assessNativeDocument } from '../../../prototypes/agent11/nativeActivation.ts';
import { templateRegionsOnNativePage, type RegisteredTemplate } from '../../../prototypes/agent11/nativeTemplates.ts';
import { buildTemplate3 } from '../../../prototypes/agent11/templatesV3.ts';
import { nodeInflate, PLACEHOLDER_PDF, SYN_DOC } from '../../fixtures/agent11/rmdocWriter.ts';
import { protocolExport, templateExport, PROTOCOL_FRAME, type ProtocolFaults } from '../../fixtures/agent11/nativeProtocol.ts';

const read = (d: { bytes: Uint8Array; documentId: string }) => readNativeDocument(d.bytes, { documentId: d.documentId, inflate: nodeInflate });
const units = (f: ProtocolFaults = {}, shift = 0) => assessNativeDocument(read(protocolExport(f)), PROTOCOL_FRAME).pages[0]!.ink!.strokes.map((s) => ({ bbox: [s.bbox[0] + shift, s.bbox[1], s.bbox[2] + shift, s.bbox[3]] as [number, number, number, number] }));
const TPL = buildTemplate3({ kind: 'math-working' });
const REG: RegisteredTemplate[] = [{ pdfSha256: createHash('sha256').update(PLACEHOLDER_PDF).digest('hex'), template: TPL }];
const BOX = templateRegionsOnNativePage(TPL.pages[0]!, PROTOCOL_FRAME).regions.find((r) => r.role === 'write')!;
function run(f: ProtocolFaults = {}, extra: Partial<AcceptanceInput> = {}, second: ProtocolFaults = f) {
  return evaluateNativeAcceptance({ exports: [read(protocolExport(f)), read(protocolExport(second))], frame: PROTOCOL_FRAME, pdfUnitsPage1: units(f),
    templateDocument: { doc: read(templateExport(BOX)), registry: REG }, ...extra });
}
const status = (r: ReturnType<typeof run>) => Object.fromEntries(r.checks.map((c) => [c.id, c.status]));

describe('native acceptance checks on a simulated protocol export', () => {
  test('all 16 checks pass when the export behaves as documented', () => {
    const r = run();
    assert.deepEqual([r.passed, r.failed, r.notRun], [16, 0, 0], JSON.stringify(r.checks.filter((c) => c.status !== 'pass')));
  });
  test('A16 records how the empty page is stored, and the O-N1 consequence of each answer', () => {
    const none = run().checks.find((c) => c.id === 'A16')!;
    assert.deepEqual([none.status, none.values.emptyPageRepresentation, none.values.page4Status, none.values.page4Blank, none.values.answer], ['pass', 'no-page-file', 'missing', false, 'suspended']);
    const file = run({ emptyPageFile: true }).checks.find((c) => c.id === 'A16')!;
    assert.deepEqual([file.status, file.values.emptyPageRepresentation, file.values.page4Status, file.values.page4Blank], ['pass', 'blank-page-file', 'complete', true]);
    assert.equal(file.values.answer, 'suspended', 'page 3 typed text still suspends: only the page-4 reason differs');
    assert.deepEqual(Object.entries(status(run({ emptyPageFile: true }))).filter(([, s]) => s === 'fail'), []);
  });
  test('the report carries numbers, booleans and fixed codes only (no ids, no coordinates)', () => {
    const text = JSON.stringify(run().checks);
    assert.ok(!text.includes(SYN_DOC) && !/[0-9a-f]{8}-[0-9a-f]{4}/.test(text) && !/[0-9a-f]{32}/.test(text));
  });
  const faults: [string, ProtocolFaults, ProtocolFaults | undefined, string[]][] = [
    ['stored order is not writing order', { reverseOrder: true }, undefined, ['A6']],
    ['direction lost', { reverseDirection: true }, undefined, ['A7']],
    ['template ink inside the strokes', { templateInk: true }, undefined, ['A5', 'A9', 'A10']],
    ['erased ink still present', { erasedKept: true }, undefined, ['A5', 'A9', 'A10']],
    ['typed text not detected', { noTypedText: true }, undefined, ['A11']],
    ['legacy .content (field names differ)', { legacyContent: true }, undefined, ['A3', 'A10']],
    ['ink differs between two exports', {}, { changeInk: true }, ['A12']],
    ['ink on the page meant to stay empty', { inkOnPage4: true }, undefined, ['A4', 'A16']],
    ['stroke order has a concurrent-insert tie', { concurrentInsert: true }, undefined, ['A6']],
  ];
  for (const [name, f, second, expected] of faults) {
    test(`fault "${name}" fails ${expected.join(', ')} and nothing else`, () => {
      const r = run(f, {}, second ?? f);
      assert.deepEqual(Object.entries(status(r)).filter(([, s]) => s === 'fail').map(([id]) => id), expected);
    });
  }
  test('frame misalignment and wrong template geometry are caught; missing inputs are not-run, not pass', () => {
    assert.equal(status(run({}, { pdfUnitsPage1: units({}, 3) })).A13, 'fail');
    assert.equal(status(run({}, { templateDocument: { doc: read(templateExport(BOX, 40)), registry: REG } })).A14, 'fail');
    assert.equal(status(run({}, { templateDocument: { doc: read(templateExport(BOX)), registry: [] } })).A14, 'fail');
    const r = evaluateNativeAcceptance({ exports: [read(protocolExport())], frame: PROTOCOL_FRAME });
    assert.deepEqual(['A12', 'A13', 'A14'].map((id) => status(r)[id]), ['not-run', 'not-run', 'not-run']);
  });
});

const DIR = process.env.A11_NATIVE_ACCEPTANCE_DIR;
describe('native acceptance on the controlled retrieval (owner-approved machine only)', () => {
  test('numbers-only report', { skip: DIR === undefined ? 'A11_NATIVE_ACCEPTANCE_DIR is not set (no retrieved protocol files here)' : false }, async () => {
    const { readFileSync, existsSync } = await import('node:fs');
    const { join } = await import('node:path');
    const id = readFileSync(join(DIR!, 'document-id.txt'), 'utf8').trim();
    const open = (n: string, docId = id) => readNativeDocument(new Uint8Array(readFileSync(join(DIR!, n))), { documentId: docId, inflate: nodeInflate });
    const exports = ['export1.rmdoc', 'export2.rmdoc'].filter((n) => existsSync(join(DIR!, n))).map((n) => open(n));
    const unitsFile = join(DIR!, 'page1-units.json');
    const tplOk = existsSync(join(DIR!, 'template.rmdoc')) && existsSync(join(DIR!, 'template-id.txt')) && existsSync(join(DIR!, 'template.sha256'));
    const r = evaluateNativeAcceptance({
      exports, frame: PROTOCOL_FRAME,
      ...(existsSync(unitsFile) ? { pdfUnitsPage1: JSON.parse(readFileSync(unitsFile, 'utf8')) } : {}),
      ...(tplOk ? { templateDocument: { doc: open('template.rmdoc', readFileSync(join(DIR!, 'template-id.txt'), 'utf8').trim()), registry: [{ pdfSha256: readFileSync(join(DIR!, 'template.sha256'), 'utf8').trim(), template: TPL }] } } : {}),
    });
    console.log(JSON.stringify({ passed: r.passed, failed: r.failed, notRun: r.notRun, checks: r.checks }, null, 1));
  });
});
