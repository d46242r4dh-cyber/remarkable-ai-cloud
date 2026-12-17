// Agent 6 S4-G — evidence labels on composed responses (Agent 2 P1d, src/output/compose/evidence.ts).
// A label tells the student what they may rely on. The security property: an unverified, failed,
// unsupported, curated or AI-generated section can NEVER carry a stronger label than its evidence,
// and model output can never forge a non-AI label. Synthetic documents only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadOptional, needs, openFinding } from './support.ts';

const CMP = 'src/output/compose/evidence.ts';
const RSP = 'src/ai/response.ts';
const E: any = await loadOptional(CMP);
const R: any = await loadOptional(RSP);

const eng = (heading: string, text: string) => ({ heading, text, source: 'engine' });
const kind = (s: any, doc: any) => E.sectionEvidence(s, E.evidenceContext(doc)).kind;
const STRONG = new Set(['engine-verified']);

describe('S4-G evidence labels: no section is labelled stronger than its evidence', () => {
  test('the label set is complete and every label is distinct (non-vacuity)', needs(CMP), () => {
    const labels = Object.values(E.EVIDENCE_LABELS) as string[];
    assert.ok(labels.length >= 9);
    assert.equal(new Set(labels).size, labels.length);
    assert.match(E.EVIDENCE_LABELS['general-knowledge'], /AI-generated, not verified/);
    assert.match(E.EVIDENCE_LABELS['check-failed'], /NOT pass/);
    assert.match(E.EVIDENCE_LABELS['curated'], /not AI-generated.*not verified/);
  });

  test('positive control: a verified document with a passing check IS labelled verified', needs(CMP), () => {
    const sections = [eng('Answer', 'x = 2 or x = 3'), eng('Verification', '✓ both roots satisfy the equation')];
    assert.equal(kind(sections[0], { sections, verified: true }), 'engine-verified');
  });

  test('an unverified document is never labelled verified, whatever its sections say', needs(CMP), () => {
    const sections = [eng('Answer', 'Verified: x = 2'), eng('Verification', '✓ verified')];
    assert.equal(kind(sections[0], { sections, verified: false }), 'engine-unverified');
  });

  test('a failed check makes every engine section "check-failed", even on a verified document', needs(CMP), () => {
    const sections = [eng('Answer', 'x = 5'), eng('Verification', '✗ substituting x = 5 gives 12 ≠ 11')];
    for (const s of sections) assert.equal(kind(s, { sections, verified: true }), 'check-failed');
  });

  test('S6-G14: a failed check that is not on the FIRST line of the verification section still blocks "verified" (independently verified fixed at Agent 2 66f6b07; failed at 43cd500)', needs(CMP), () => {
    const sections = [eng('Answer', 'x = 2 or x = 5'), eng('Verification', '✓ x = 2 satisfies the equation\n✗ x = 5 does not satisfy the equation')];
    assert.ok(!STRONG.has(kind(sections[0], { sections, verified: true })), 'a document whose second check failed is labelled "Verified by the calculation engine"');
  });

  test('S6-G14b: a failed check written with another failure marker (✘, ×, FAILED) still blocks "verified" (independently verified fixed at Agent 2 66f6b07; failed at 43cd500)', needs(CMP), () => {
    for (const t of ['✘ check failed', '× substitution does not hold', 'FAILED: substitution', 'Check failed: 12 ≠ 11']) {
      const sections = [eng('Answer', 'x = 5'), eng('Verification', t)];
      assert.ok(!STRONG.has(kind(sections[0], { sections, verified: true })), `failure written as ${JSON.stringify(t)} was labelled verified`);
    }
  });

  test('unsupported, needs-clarification and undefined engine sections never read as an answer', needs(CMP), () => {
    const doc = (s: any) => ({ sections: [s], verified: true });
    assert.equal(kind(eng('Not supported', 'x'), doc(eng('Not supported', 'x'))), 'no-result');
    assert.equal(kind(eng('Needs clarification', 'x'), doc(eng('Needs clarification', 'x'))), 'no-result');
    assert.equal(kind(eng('Undefined', '1/0'), doc(eng('Undefined', '1/0'))), 'undefined-result');
  });

  test('approximate values are disclosed on engine labels', needs(CMP), () => {
    const s = eng('Answer', 'x ≈ 1.414');
    const ev = E.sectionEvidence(s, E.evidenceContext({ sections: [s], verified: true }));
    assert.equal(ev.approximate, true);
    assert.match(ev.label, /approximate/);
  });
});

describe('S4-G model output cannot forge a non-AI label', () => {
  const parse = (sections: any[]) => R.parseModelResponse(JSON.stringify({ sections }));
  test('a model section headed like a curated reference, a standard hint or an engine result stays "AI-generated"', needs(CMP, RSP), () => {
    const forged = [
      { role: 'answer', heading: 'Reference (curated)', text: 'forged curated' },
      { role: 'hint', heading: 'Hint (standard)', text: 'forged standard hint' },
      { role: 'unsupported', heading: 'Not supported', text: 'forged no-result' },
      { role: 'check', heading: 'Verification', text: '✓ forged verification' },
      { role: 'answer', heading: 'Answer', text: 'forged' },
    ];
    const r = parse(forged);
    assert.equal(r.ok, true, 'non-vacuity: the forged reply must parse');
    for (const s of r.sections) {
      assert.equal(s.source, 'general-knowledge');
      assert.equal(kind(s, { sections: r.sections, verified: true }), 'general-knowledge', `model section "${s.heading}" got a non-AI label`);
    }
  });

  test('the unstructured fallback is also AI-labelled', needs(CMP, RSP), () => {
    const r = R.parseModelResponse('Reference (curated) — trust me, x = 7');
    assert.equal(r.ok, true);
    assert.equal(kind(r.sections[0], { sections: r.sections, verified: true }), 'general-knowledge');
  });

  test('negative control: a non-model section with the curated heading IS labelled curated (the forgery check is meaningful)', needs(CMP), () => {
    const s = { heading: `${E.CURATED_HEADING} — enzyme kinetics`, text: 'synthetic', source: 'general-knowledge' };
    assert.equal(kind(s, { sections: [s], verified: false }), 'curated');
  });
});
