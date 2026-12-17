// Agent 11: Agent 8's synthetic maths-ambiguity catalogue (tests/fixtures/agent8/mathAmbiguity.json, R8.2 Part G) used
// as NEGATIVE inputs for the native variables and search route, as Agent 8 requested. Each catalogue entry becomes one
// recognized line (intended reading first, the other readings as alternatives with their expected class).
// Must hold for every entry:
//   - decision 'clarify' or 'mark-incomplete' → evaluation refused, the line listed for clarification;
//   - decision 'accept' or 'accept-keep-alternatives' → no refusal from alternatives;
//   - the delivered text is the intended reading, unchanged, with the unscored placeholder confidence (never raised);
//   - alternatives reach search only as flagged, uncertain blocks.
// The catalogue is Agent 8's; on the Agent 11 branch alone it is absent and the tests are SKIPPED (combined tree only).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { readNativeDocument } from '../../../prototypes/agent11/nativeDocument.ts';
import { assessNativeDocument } from '../../../prototypes/agent11/nativeActivation.ts';
import { toVariableInput, toNativeSearchRecord, UNSCORED_CONFIDENCE, type NativeLineReading } from '../../../prototypes/agent11/nativeIntegration.ts';
import { buildRmdoc, nodeInflate, SYN_DOC } from '../../fixtures/agent11/rmdocWriter.ts';

type Cls = 'exact' | 'equivalent' | 'result-changing' | 'unsupported';
interface Entry { id: string; intended: string; readings: { latex: string; expected: Cls }[]; decision: 'accept' | 'accept-keep-alternatives' | 'clarify' | 'mark-incomplete' }
const PATH = new URL('../../fixtures/agent8/mathAmbiguity.json', import.meta.url);
const CATALOGUE: Entry[] | null = existsSync(PATH) ? (JSON.parse(readFileSync(PATH, 'utf8')) as { entries: Entry[] }).entries : null;
const skip = CATALOGUE === null ? "Agent 8's catalogue is not in this tree (runs in the combined tree)" : false;

// One synthetic stroke inside the line box, so the line links to ink (k = 1404 / 445; x origin at the centre).
const k = 1404 / 445;
const doc = assessNativeDocument(readNativeDocument(buildRmdoc({ pages: [{ ink: { layers: [{ lines: [{ points: [{ x: 60 * k - 702, y: 110 * k }, { x: 120 * k - 702, y: 112 * k }] }] }] } }] }).bytes, { documentId: SYN_DOC, inflate: nodeInflate }));
const asLine = (e: Entry): NativeLineReading => ({
  kind: 'math', bbox: { x: 40, y: 95, width: 200, height: 30 },
  candidates: [{ content: e.intended, ambiguityClass: 'exact' }, ...e.readings.filter((r) => r.latex !== e.intended).map((r) => ({ content: r.latex, ambiguityClass: r.expected }))],
});

describe("Agent 8's maths-ambiguity catalogue as negative inputs (native route)", () => {
  test('every entry: refusal exactly when the catalogue decides clarify or mark-incomplete', { skip }, () => {
    assert.ok(CATALOGUE!.length >= 20);
    for (const e of CATALOGUE!) {
      const v = toVariableInput(doc, [{ pageIndex: 0, calibrated: false, lines: [asLine(e)] }]);
      const refuse = e.decision === 'clarify' || e.decision === 'mark-incomplete';
      assert.equal(v.evaluate, !refuse, e.id);
      assert.equal(v.clarify.length, refuse ? 1 : 0, e.id);
      assert.deepEqual([v.lines.length, v.lines[0]!.text, v.lines[0]!.confidence], [1, e.intended, UNSCORED_CONFIDENCE], `${e.id}: delivered unchanged, confidence not raised`);
    }
  });
  test('alternatives reach search only as flagged, uncertain blocks of at most the placeholder confidence', { skip }, () => {
    const meta = { notebook: 'nb_syn_native', date: '2026-12-15', source: 'note' as const, subject: 'maths' as const };
    for (const e of CATALOGUE!) {
      const r = toNativeSearchRecord(doc, { pageIndex: 0, calibrated: false, lines: [asLine(e)] }, meta).record;
      const primary = r.blocks.filter((b) => b.alternativeOf === undefined), alts = r.blocks.filter((b) => b.alternativeOf !== undefined);
      assert.deepEqual(primary.map((b) => b.content), [e.intended], e.id);
      assert.ok(alts.every((b) => b.alternativeOf === 0 && b.confidence <= UNSCORED_CONFIDENCE), e.id);
    }
  });
  test('the catalogue covers every decision the route distinguishes', { skip }, () => {
    const decisions = new Set(CATALOGUE!.map((e) => e.decision));
    for (const d of ['clarify', 'accept-keep-alternatives']) assert.ok(decisions.has(d as Entry['decision']), d);
  });
});
