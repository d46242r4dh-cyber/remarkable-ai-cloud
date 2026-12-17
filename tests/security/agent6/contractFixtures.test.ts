// Agent 6 S3-3/6 — adversarial checks of Agent 5's I4 reference fixtures (contract specification aids:
// tests/fixtures/agent5/contracts/*). Pure functions; skipped where the fixtures are absent.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadOptional, needs, openFinding } from './support.ts';

const OPS = 'tests/fixtures/agent5/contracts/operations.ts';
const VER = 'tests/fixtures/agent5/contracts/verification.ts';
const O: any = await loadOptional(OPS);
const V: any = await loadOptional(VER);

describe('S6-K contract fixture: unidentified LOCK AI recovery (D4)', () => {
  const EVENTS = [
    { kind: 'unidentified-lock-seen' }, { kind: 'owner-starts-recovery', atPc: true }, { kind: 'owner-starts-recovery', atPc: false },
    { kind: 'command-removed-on-tablet' }, { kind: 'owner-confirms-ignore', atPc: true, strokeDigest: 'd1' },
    { kind: 'owner-confirms-ignore', atPc: false, strokeDigest: 'd1' }, { kind: 'owner-confirms-ignore', atPc: true, strokeDigest: null },
    { kind: 'baseline', complete: true }, { kind: 'baseline', complete: false }, { kind: 'answer-request' },
  ];
  const LOCKS = [{ pcLock: false, examLock: false }, { pcLock: true, examLock: false }, { pcLock: false, examLock: true }];

  test('random event sequences: an answer is never allowed under a PC or exam lock, nor without a complete baseline after the last unidentified lock', needs(OPS), () => {
    let seed = 6;
    const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
    for (let run = 0; run < 3000; run++) {
      let state = 'unlocked'; let baselineSinceLock = true;
      for (let step = 0; step < 12; step++) {
        const ev = EVENTS[rnd(EVENTS.length)]!; const locks = LOCKS[rnd(LOCKS.length)]!;
        const r = O.recoveryStep(state, ev, locks);
        if (ev.kind === 'unidentified-lock-seen') baselineSinceLock = false;
        if (ev.kind === 'baseline' && (ev as any).complete && state === 'awaiting-baseline') baselineSinceLock = true;
        if (r.answerAllowed) {
          assert.ok(!locks.pcLock && !locks.examLock, `answer allowed under a lock: ${state} ${JSON.stringify(ev)}`);
          assert.ok(baselineSinceLock, `answer allowed without a complete baseline: ${state}`);
        }
        state = r.state;
      }
    }
  });

  test('recovery is only started and resolved at the PC', needs(OPS), () => {
    assert.equal(O.recoveryStep('locked-unidentified', { kind: 'owner-starts-recovery', atPc: false }, LOCKS[0]).state, 'locked-unidentified');
    assert.equal(O.recoveryStep('awaiting-resolution', { kind: 'owner-confirms-ignore', atPc: false, strokeDigest: 'd' }, LOCKS[0]).state, 'awaiting-resolution');
    assert.equal(O.recoveryStep('awaiting-resolution', { kind: 'owner-confirms-ignore', atPc: true, strokeDigest: null }, LOCKS[0]).state, 'awaiting-resolution');
  });
});

describe('S6-K contract fixture: retention and compaction (I4-RETENTION)', () => {
  const CLASSES = ['original-notebook', 'lock-state', 'activation-identity', 'response-content', 'delivery-evidence', 'unlock-baseline', 'operational-security', 'notebook-snapshot', 'learning-data', 'study-material'];
  test('no lock, identity, duplicate-suppressing, active, unresolved or baseline record is ever eligible for cleanup', needs(OPS), () => {
    for (const cls of CLASSES) for (const ageDays of [0, 29, 31, 89, 91, 10_000]) for (const flags of [{}, { active: true }, { unresolved: true }, { suppressesDuplicates: true }, { underInvestigation: true }]) {
      const v = O.cleanupVerdict({ cls, ageDays, ...flags });
      const protectedRecord = ['original-notebook', 'lock-state', 'activation-identity', 'unlock-baseline'].includes(cls) || (flags as any).active || (flags as any).unresolved || (flags as any).suppressesDuplicates || (cls === 'delivery-evidence');
      if (protectedRecord) assert.notEqual(v, 'eligible-on-owner-request', `${cls} ${ageDays} ${JSON.stringify(flags)}`);
      assert.notEqual(v, 'automatic', 'no automatic deletion exists');
    }
  });

  test('compaction keeps every identity, so a compacted ledger still suppresses every old command', needs(OPS), () => {
    const keys = Array.from({ length: 500 }, (_, i) => `act-v2-${i.toString(16).padStart(64, '0')}`);
    const c = O.compactLedger(keys);
    assert.ok(keys.every((k) => O.suppressed(c, k)));
    assert.equal(O.suppressed(c, 'act-v2-' + 'f'.repeat(64)), false);
  });

  test('delete-all-learning-data removes only learning classes and keeps every operational record', needs(OPS), () => {
    const recs = CLASSES.map((cls) => ({ cls, ageDays: 1 }));
    const { removed, kept } = O.deleteAllLearningData(recs);
    assert.ok(removed.every((r: any) => r.cls === 'learning-data'));
    for (const cls of ['lock-state', 'activation-identity', 'delivery-evidence', 'unlock-baseline']) assert.ok(kept.some((r: any) => r.cls === cls), cls);
  });
});

describe('S6-F contract fixture: verification labels (P5 / D6)', () => {
  const K = ['exact-arithmetic', 'independent-symbolic', 'numerical-consistency', 'domain', 'units', 'approximate'];
  test('every combination: a failed check is never verified; numeric agreement alone is never verified; approximate is never verified-exact', needs(VER), () => {
    for (let mask = 0; mask < 1 << K.length; mask++) for (let fail = -1; fail < K.length; fail++) {
      const checks = K.filter((_, i) => mask & (1 << i)).map((kind) => ({ kind, passed: kind !== K[fail] }));
      const v = V.verificationOf(checks);
      if (checks.some((c) => !c.passed)) { assert.equal(v.label, 'failed'); assert.equal(v.fullyVerified, false); }
      if (checks.length > 0 && checks.every((c) => ['numerical-consistency', 'domain', 'units'].includes(c.kind))) assert.equal(v.fullyVerified, false, JSON.stringify(checks));
      if (checks.some((c) => c.kind === 'approximate')) assert.notEqual(v.label, 'verified-exact');
      if (checks.length === 0) assert.equal(v.label, 'unverified');
    }
  });

  test('S6-F15b: the label set distinguishes rule-based domain conclusions, curated knowledge and unverified AI text', openFinding('S6-F15', VER), () => {
    const domainOnly = V.verificationOf([{ kind: 'domain', passed: true }]);
    assert.notEqual(domainOnly.label, 'unverified', '"log(0) is undefined" (a rule-based conclusion) is labelled like an unchecked guess');
  });
});
