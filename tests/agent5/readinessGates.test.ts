// Agent 5 (I4 Part E): structural checks of the machine-readable readiness matrix.
// Objective evidence rule: a 'passed' gate must cite at least one existing evidence file;
// a 'blocked' gate must name what blocks it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const m = JSON.parse(readFileSync(path.join(root, 'docs/agent5/readiness-gates.json'), 'utf8')) as {
  statusValues: string[]; gates: { id: string; area: string; status: string; acceptance: string; evidence: string[]; blockedBy?: string[] }[];
};
const AREAS = ['contract', 'component', 'security', 'reliability', 'scientific', 'privacy', 'windows', 'resource', 'physical', 'owner-decision'];

test('every gate has a unique id, a known area and status, and acceptance criteria', () => {
  const ids = new Set<string>();
  for (const g of m.gates) {
    assert.ok(!ids.has(g.id), g.id); ids.add(g.id);
    assert.ok(AREAS.includes(g.area), g.id);
    assert.ok(m.statusValues.includes(g.status), g.id);
    assert.ok(g.acceptance.trim().length > 10, g.id);
  }
  for (const a of AREAS) assert.ok(m.gates.some((g) => g.area === a), `area ${a} covered`);
});

test('passed gates cite existing evidence; blocked gates name their blockers', () => {
  for (const g of m.gates) {
    for (const e of g.evidence) assert.ok(existsSync(path.join(root, e)), `${g.id}: ${e}`);
    if (g.status === 'passed') assert.ok(g.evidence.length > 0, `${g.id} passed without evidence`);
    if (g.status === 'blocked') assert.ok((g.blockedBy ?? []).length > 0, `${g.id} blocked without a blocker`);
  }
});

// I7: the first Agent 1 report exists (E2). A physical or Windows gate may be passed only when it cites that
// report at the reviewed Agent 1 head and the owner verified it. Every other physical or Windows gate stays unpassed.
const heads = (JSON.parse(readFileSync(path.join(root, 'docs/agent5/readiness-gates.json'), 'utf8')) as { heads: Record<string, string> }).heads;
type Report = { commit: string; documents: string[]; ownerVerified: boolean };
test('no physical or Windows gate is passed without an owner-verified Agent 1 report at the reviewed Agent 1 head', () => {
  for (const g of m.gates.filter((x) => x.area === 'physical' || x.area === 'windows')) {
    if (g.status !== 'passed') continue;
    const r = (g as { agent1Report?: Report }).agent1Report;
    assert.ok(r !== undefined, `${g.id}: passed without an Agent 1 report`);
    assert.equal(r.commit, heads.A1, `${g.id}: report must be at the reviewed Agent 1 head`);
    assert.equal(r.ownerVerified, true, `${g.id}: owner verification required`);
    assert.ok(r.documents.length > 0, g.id);
  }
});

test('I7: only the E2 export gate is passed among physical and Windows gates; Windows suite, upload, identity, multi-page and recognition stay unpassed', () => {
  const passed = m.gates.filter((x) => (x.area === 'physical' || x.area === 'windows') && x.status === 'passed').map((x) => x.id);
  assert.deepEqual(passed, ['E2-export']);
  for (const id of ['W-suite', 'W-storage', 'W-publish', 'H-identity', 'H-upload', 'H-multipage', 'H-recognition', 'H-first-answer']) {
    assert.notEqual(m.gates.find((g) => g.id === id)?.status, 'passed', id);
  }
});
