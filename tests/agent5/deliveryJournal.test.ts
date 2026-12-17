// Agent 5 (I6) reference tests for the delivery journal (I6-CONTRACT-DELIVERY.md). Synthetic only.
// Includes the X-I5-1 and X-I5-2 replacement behaviour with positive and negative controls.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  compose, render, storeRendered, ClaimTable, attempt, recoverRecord, reconcile, regenerate, ownerReplace, ownerAbandon,
  titleFor, sha, J_TERMINAL, J_STATES, JournalError, type Port, type PortOutcome, type Record_,
} from './models/deliveryJournal.ts';

class ScriptedPort implements Port {
  readonly guarantees = { idempotentUploads: true };     // self-declared: must be ignored (J-3)
  readonly stored: Uint8Array[] = [];
  readonly calls: number[] = [];
  readonly script: ('ok' | 'not-sent' | 'lost' | 'wrong-sha' | 'malformed' | 'crash')[];
  constructor(script: ('ok' | 'not-sent' | 'lost' | 'wrong-sha' | 'malformed' | 'crash')[]) { this.script = script; }
  upload(title: string, bytes: Uint8Array): PortOutcome {
    this.calls.push(bytes.length);
    const s = this.script.shift() ?? 'ok';
    if (s === 'not-sent') return { kind: 'not-sent' };
    if (s === 'crash') throw new Error('process died mid-upload');
    this.stored.push(bytes.slice());
    if (s === 'lost') return { kind: 'lost-confirmation' };
    if (s === 'malformed') return { kind: 'malformed' };
    return { kind: 'ok', documentTitle: title, byteLength: bytes.length, sha256: s === 'wrong-sha' ? sha('other') : sha(bytes) };
  }
}

const COMPOSED = '{"v":1,"title":"Synthetic answer","blocks":["x = 4"]}';
function ready(key = 'req-1'): Record_ { const r = compose(key, COMPOSED); storeRendered(r, render(r)); return r; }
function run(r: Record_, port: Port, table = new ClaimTable(), opts: Parameters<typeof attempt>[4] = {}) {
  assert.equal(table.claim(r, 'proc-a', 0), true);
  attempt(r, table, 'proc-a', port, opts);
  return table;
}

test('[I6 delivery] positive control: a confirmed upload with matching identity is delivered once', () => {
  const r = ready(); const port = new ScriptedPort(['ok']);
  run(r, port);
  assert.equal(r.state, 'delivered');
  assert.equal(port.stored.length, 1);
  assert.ok(J_TERMINAL.includes(r.state));
});

test('[I6 delivery] D-16 vocabulary: four terminal states; needs-owner and uncertain are never terminal', () => {
  assert.deepEqual([...J_TERMINAL].sort(), ['abandoned', 'delivered', 'failed', 'superseded']);
  for (const s of ['needs-owner', 'uncertain'] as const) assert.ok(J_STATES.includes(s) && !J_TERMINAL.includes(s));
});

test('[I6 delivery] checksum bound at first render: different bytes for the same record are refused (S6-I04b)', () => {
  const r = ready();
  assert.throws(() => storeRendered(r, render(r, 'different')), JournalError);
  storeRendered(r, render(r));                                  // identical bytes: no-op (control)
  assert.equal(r.pdfSha, sha(render(r)));
});

test('[I6 delivery] response identity derives from the request key only, not from the bytes', () => {
  const a = compose('req-x', COMPOSED); const b = compose('req-x', COMPOSED + ' ');
  assert.equal(a.responseId, b.responseId);
  assert.notEqual(a.compositionSha, b.compositionSha);
  assert.notEqual(compose('req-y', COMPOSED).responseId, a.responseId);
});

test('[I6 delivery] upload results are validated: a mismatched or malformed confirmation is uncertain', () => {
  for (const s of ['wrong-sha', 'malformed', 'lost'] as const) {
    const r = ready(); run(r, new ScriptedPort([s]));
    assert.equal(r.state, 'uncertain', s);
  }
});

test('[I6 delivery] self-declared idempotency is ignored: an uncertain record is never retried (S6-I05c)', () => {
  const r = ready(); const port = new ScriptedPort(['lost', 'ok']); const table = run(r, port);
  assert.equal(table.claim(r, 'proc-a', 1), false);
  assert.equal(port.calls.length, 1);
});

test('[I6 delivery] single ownership: a second process cannot claim while the lease is live', () => {
  const r = ready(); const table = new ClaimTable();
  assert.equal(table.claim(r, 'proc-a', 0), true);
  assert.equal(table.claim(r, 'proc-b', 10), false);
  assert.throws(() => attempt(r, table, 'proc-b', new ScriptedPort(['ok'])), JournalError);
});

test('[I6 delivery] expired lease before upload: another process may take over (control)', () => {
  const r = ready(); const table = new ClaimTable();
  table.claim(r, 'proc-a', 0);
  assert.equal(table.claim(r, 'proc-b', 60_000), true);
  const port = new ScriptedPort(['ok']);
  attempt(r, table, 'proc-b', port);
  assert.equal(r.state, 'delivered');
  assert.equal(port.stored.length, 1);
});

test('[I6 delivery] expired lease during upload: uncertain, never re-claimed', () => {
  const r = ready(); const table = new ClaimTable();
  table.claim(r, 'proc-a', 0);
  const port = new ScriptedPort(['crash']);
  assert.throws(() => attempt(r, table, 'proc-a', port));
  // the process died inside the transport: its claim record is still on disk
  table.claims.set(r.requestKey, { holder: 'proc-a', expires: 30_000 });
  assert.equal(r.state, 'uploading');
  assert.equal(table.claim(r, 'proc-b', 60_000), false);
  assert.equal(r.state, 'uncertain');
  assert.equal(table.claim(r, 'proc-b', 60_001), false);
});

test('[I6 delivery] restart: in-flight upload becomes uncertain; a claim without upload is released (control)', () => {
  const a = ready('req-a'); const b = ready('req-b'); const table = new ClaimTable();
  table.claim(a, 'proc-a', 0); table.claim(b, 'proc-a', 0);
  a.state = 'uploading'; a.history.push('uploading'); a.uploadsStarted = 1;
  recoverRecord(a, table); recoverRecord(b, table);
  assert.equal(a.state, 'uncertain');
  assert.equal(b.state, 'rendered');
});

test('[I6 delivery] cancellation before the transport: abandoned, nothing sent; cancellation with not-sent: abandoned (D-23)', () => {
  const ac = new AbortController(); ac.abort();
  const r = ready(); const port = new ScriptedPort(['ok']);
  run(r, port, new ClaimTable(), { signal: ac.signal });
  assert.equal(r.state, 'abandoned');
  assert.equal(port.calls.length, 0);
  const r2 = ready('req-2'); const ac2 = new AbortController();
  const port2: Port = { upload: () => { ac2.abort(); return { kind: 'not-sent' }; } };
  run(r2, port2, new ClaimTable(), { signal: ac2.signal });
  assert.equal(r2.state, 'abandoned');
  assert.equal(r2.reason, 'cancelled-not-sent');
});

test('[I6 delivery] cancellation with an unknown outcome stays uncertain (not abandoned, not retried)', () => {
  const r = ready(); const ac = new AbortController();
  const port: Port = { upload: () => { ac.abort(); return { kind: 'lost-confirmation' }; } };
  run(r, port, new ClaimTable(), { signal: ac.signal });
  assert.equal(r.state, 'uncertain');
});

test('[I6 delivery] definitive not-sent may retry (control), up to a limit', () => {
  const r = ready(); const port = new ScriptedPort(['not-sent', 'not-sent', 'ok']); const table = new ClaimTable();
  for (let i = 0; i < 3 && r.state === 'rendered'; i++) { table.claim(r, 'proc-a', i * 100_000); attempt(r, table, 'proc-a', port); }
  assert.equal(r.state, 'delivered');
  const f = ready('req-f'); const p2 = new ScriptedPort(['not-sent', 'not-sent', 'not-sent', 'ok']);
  for (let i = 0; i < 4 && f.state === 'rendered'; i++) { table.claim(f, 'proc-a', i * 100_000); attempt(f, table, 'proc-a', p2); }
  assert.equal(f.state, 'failed');
  assert.equal(p2.stored.length, 0);
});

test('[I6 X-I5-1] reconcile "absent" never re-uploads: needs-owner; a positive identity match delivers (control)', () => {
  const r = ready(); const port = new ScriptedPort(['lost', 'ok']); const table = run(r, port);
  reconcile(r, { kind: 'absent' });
  assert.equal(r.state, 'needs-owner');
  assert.equal(table.claim(r, 'proc-a', 100_000), false);
  assert.equal(port.calls.length, 1);
  const c = ready('req-c'); run(c, new ScriptedPort(['lost']));
  reconcile(c, { kind: 'present', requestKey: 'req-c', sha256: c.pdfSha!, byteLength: c.byteLength! });
  assert.equal(c.state, 'delivered');
});

test('[I6 X-I5-1] "present" by title alone is not enough: a mismatched size or checksum goes to the owner (S6-I08)', () => {
  const r = ready(); run(r, new ScriptedPort(['lost']));
  reconcile(r, { kind: 'present', requestKey: r.requestKey, sha256: r.pdfSha!, byteLength: r.byteLength! + 1 });
  assert.equal(r.state, 'needs-owner');
  const u = ready('req-u'); run(u, new ScriptedPort(['lost']));
  reconcile(u, { kind: 'unknown' });
  assert.equal(u.state, 'uncertain', 'unknown evidence changes nothing');
});

test('[I6 X-I5-1] the owner may replace after absent only by accepting the duplicate risk; the original is superseded', () => {
  const r = ready(); run(r, new ScriptedPort(['lost'])); reconcile(r, { kind: 'absent' });
  assert.throws(() => ownerReplace(r, 'owner-auth-0001', COMPOSED), JournalError);
  assert.throws(() => ownerReplace(r, 'x', COMPOSED, true), JournalError);
  const rep = ownerReplace(r, 'owner-auth-0001', COMPOSED, true);
  assert.equal(r.state, 'superseded');
  assert.equal(rep.replaces, r.requestKey);
  assert.notEqual(rep.responseId, r.responseId);
  storeRendered(rep, render(rep));
  const port = new ScriptedPort(['ok']); run(rep, port);
  assert.equal(rep.state, 'delivered');
});

test('[I6 X-I5-2] corrupted bytes before any attempt: exact-checksum regeneration is allowed (positive control)', () => {
  const r = ready(); const good = r.bytes!.slice();
  r.bytes![r.bytes!.length - 1] ^= 1;
  assert.equal(regenerate(r, render), 'regenerated');
  assert.deepEqual(r.bytes, good);
  const port = new ScriptedPort(['ok']); run(r, port);
  assert.equal(r.state, 'delivered');
  assert.deepEqual(port.stored[0], good, 'the SAME bytes are uploaded');
});

test('[I6 X-I5-2] regeneration with a different checksum is refused and goes to the owner', () => {
  const r = ready(); r.bytes![0] ^= 1;
  assert.equal(regenerate(r, (x) => render(x, 'non-deterministic')), 'refused-checksum');
  assert.equal(r.state, 'needs-owner');
  // same length, different content: the checksum alone must refuse it
  const s2 = ready('req-same-length'); s2.bytes![0] ^= 1;
  assert.equal(regenerate(s2, (x) => { const b = render(x); b[1] ^= 1; return b; }), 'refused-checksum');
  assert.equal(s2.state, 'needs-owner');
});

test('[I6 X-I5-2] regeneration is refused while delivery is uncertain, or once any upload started', () => {
  const r = ready(); run(r, new ScriptedPort(['lost']));
  r.bytes![0] ^= 1;
  assert.equal(regenerate(r, render), 'refused-uncertain');
  reconcile(r, { kind: 'absent' });
  assert.equal(regenerate(r, render), 'refused-uncertain', 'still refused after an absent listing');
  assert.equal(r.state, 'needs-owner');
});

test('[I6 X-I5-2] damaged bytes discovered at attempt time: no upload, needs-owner; definitive not-sent then exact regeneration delivers', () => {
  const r = ready(); r.bytes![3] ^= 1; const port = new ScriptedPort(['ok']);
  run(r, port);
  assert.equal(r.state, 'needs-owner');
  assert.equal(port.calls.length, 0);
  assert.equal(regenerate(r, render), 'regenerated');
  assert.equal(r.state, 'rendered');
  run(r, port, new ClaimTable());
  assert.equal(r.state, 'delivered');
  assert.equal(port.stored.length, 1);
});

test('[I6 delivery] owner abandon of an uncertain record passes through needs-owner and is terminal', () => {
  const r = ready(); run(r, new ScriptedPort(['lost']));
  ownerAbandon(r, 'owner-auth-0003');
  assert.deepEqual(r.history.slice(-2), ['needs-owner', 'abandoned']);
  assert.equal(new ClaimTable().claim(r, 'proc-a', 0), false);
});

test('[I6 delivery] a lock at attempt time abandons the record without uploading', () => {
  const r = ready(); const port = new ScriptedPort(['ok']);
  run(r, port, new ClaimTable(), { lock: { locked: true } });
  assert.equal(r.state, 'abandoned');
  assert.equal(port.calls.length, 0);
  assert.equal(titleFor(r).startsWith('AI response '), true);
});
