// Agent 9 R9.1 G: independent functional reliability of Agent 3's physics engine.
// Expected values are computed here from first principles (SI, g = 9.81 m/s²), never taken from the
// engine. Synthetic problems only. Requires Agent 3 (claude/gracious-franklin-mu1roc @ fd1e42a).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { ask } from '../../fixtures/agent9/requests.ts';
import { close, defect, gen, live, load, needs, present, prng } from './support.ts';

const SOLVER = 'src/subjects/physics/solver.ts';
const mod = await load(SOLVER);
const solver = mod?.createPhysicsSolver();
type R = { status: string; task: string; answer?: { text: string; approximate?: string }; reason?: string; verification?: { passed: boolean }; notices?: string[] };
const analyze = (lines: string[]): Promise<R> => solver.analyze(ask(lines, { subject: 'physics' }), live());

/** Reads the numeric value of an answer like "F = 6.0 N", "v = 1.0 × 10^2 m/s" or its unrounded form. */
function value(r: R): number {
  const src = r.answer?.approximate?.match(/unrounded: (-?[\d.]+(?:e[+-]?\d+)?)/)?.[1] ?? r.answer?.text ?? '';
  const m = /(-?[\d.]+)(?:\s*×\s*10\^(-?\d+))?/.exec(src.replace(/^[^=]*=\s*/, ''));
  if (m === null) throw new Error(`no number in answer: ${r.answer?.text}`);
  return Number(m[1]) * 10 ** Number(m[2] ?? 0);
}
const unitOf = (r: R) => (r.answer?.text ?? '').replace(/\s*\(.*\)$/, '').trim().split(/\s+/).at(-1);

describe('R9 physics: generated problems against first-principles values', needs(SOLVER), () => {
  test('Newton’s second law F = m·a over generated masses and accelerations', async () => {
    const rnd = prng(11);
    const g = gen.tuple(gen.int(1, 50), gen.int(1, 40));
    for (let i = 0; i < 30; i++) {
      const [m, a] = g.sample(rnd);
      const r = await analyze([`A ${m}.0 kg cart accelerates at ${a}.0 m/s^2. What is the net force?`]);
      assert.equal(r.status, 'solved', r.reason);
      assert.ok(close(value(r), m * a, 0.05), `m=${m} a=${a}: ${r.answer?.text}`);
      assert.equal(unitOf(r), 'N');
    }
  });

  test('kinematics v = u + at with a sign: deceleration is negative', async () => {
    const rnd = prng(12);
    const g = gen.tuple(gen.int(0, 30), gen.int(0, 30), gen.int(1, 9));
    for (let i = 0; i < 25; i++) {
      const [u, v, t] = g.sample(rnd);
      const r = await analyze([`u = ${u} m/s, v = ${v} m/s, t = ${t}.0 s, a = ?`]);
      assert.equal(r.status, 'solved', r.reason);
      const want = (v - u) / t;
      assert.ok(close(value(r), want, 0.06, 0.06), `u=${u} v=${v} t=${t}: ${r.answer?.text} want ${want}`);
      if (want < 0) assert.match(r.answer!.text, /-/);
    }
  });

  test('momentum, kinetic energy, potential energy, Ohm’s law, wave speed and power', async () => {
    const cases: [string, number, string][] = [
      ['A 2.0 kg ball moves at 3.0 m/s. What is its momentum?', 6, 'kg·m/s'],
      ['A 2.0 kg ball moves at 3.0 m/s. What is its kinetic energy?', 9, 'J'],
      ['A 4.0 kg mass is lifted 2.5 m. What is its gravitational potential energy?', 4 * 9.81 * 2.5, 'J'],
      ['A 12 V battery drives a current of 2.0 A. What is the resistance?', 6, 'Ω'],
      ['A wave has frequency 50 Hz and wavelength 2.0 m. What is its speed?', 100, 'm/s'],
      ['A 1500 W kettle runs for 120 s. How much energy does it use?', 180000, 'J'],
      ['A car travels 100 m in 20 s. What is its average speed?', 5, 'm/s'],
      ['A ball is dropped from rest and falls for 3.0 s. How far does it fall?', 0.5 * 9.81 * 9, 'm'],
      ['A car travelling at 72 km/h brakes and comes to rest in 4.0 s. What is its acceleration?', -5, 'm/s²'],
    ];
    for (const [q, want, unit] of cases) {
      const r = await analyze([q]);
      assert.equal(r.status, 'solved', `${q}: ${r.reason}`);
      assert.ok(close(value(r), want, 0.06), `${q}: ${r.answer?.text} want ${want}`);
      assert.equal(unitOf(r), unit, q);
      assert.equal(r.verification?.passed, true);
    }
  });

  test('significant figures follow the least precise given value (2 s.f. in, 2 s.f. out)', async () => {
    const r = await analyze(['A 2.00 kg mass accelerates at 3.0 m/s^2. Find the force.']);
    assert.equal(r.answer?.text, 'F = 6.0 N');
  });
});

describe('R9 physics: missing information and unsupported problems fail closed', needs(SOLVER), () => {
  test('a missing quantity is named and no number is invented', async () => {
    const r = await analyze(['A car accelerates at 2 m/s^2. What is the force?']);
    assert.equal(r.status, 'ambiguous');
    assert.match(r.reason ?? '', /missing mass/);
    assert.equal(r.answer, undefined);
  });

  test('a value written without a unit is not used as if it had one', async () => {
    const r = await analyze(['A force of 10 acts on a 2 kg mass. What is the acceleration?']);
    assert.notEqual(r.status, 'solved');
    assert.equal(r.answer, undefined);
  });

  test('topics outside the formula set are refused, never answered', async () => {
    // R9.2: projectile range left this list because Agent 3 added projectiles at 8cf7f09 (scope change,
    // verified independently below); replaced with topics that remain outside the formula set.
    for (const q of ['What is the speed of light in a vacuum?', 'A photon has a wavelength of 500 nm. What is its energy?', 'Calculate the time dilation for a clock moving at 0.8c.', 'Rearrange v = u + at for t']) {
      const r = await analyze([q]);
      assert.notEqual(r.status, 'solved', q);
      assert.equal(r.answer, undefined, q);
    }
  });

  test('projectile range on level ground matches R = v²·sin(2θ)/g and states its assumptions (new at A3 8cf7f09)', { skip: present('src/subjects/physics/advanced/projectile.ts') ? undefined : 'projectile module absent' }, async () => {
    for (const [v, deg] of [[20, 30], [15, 45], [30, 60], [12, 20]] as const) {
      const r = await analyze([`A projectile is launched at ${v} m/s at ${deg} degrees. What is its range?`]);
      const expected = (v * v * Math.sin((2 * deg * Math.PI) / 180)) / 9.81;
      assert.equal(r.status, 'solved', r.reason);
      assert.ok(close(value(r), expected, 0.05), `${v} m/s at ${deg}°: ${r.answer?.text}, expected ${expected.toFixed(2)}`);
      assert.ok((r.notices ?? []).some((n) => /air resistance/i.test(n)) && (r.notices ?? []).some((n) => /level/i.test(n)), 'assumptions stated');
    }
  });

  test('repeated analysis is deterministic', async () => {
    const q = ['A 5.0 kg cart accelerates at 2.0 m/s^2. What is the net force?'];
    assert.equal(JSON.stringify(await analyze(q)), JSON.stringify(await analyze(q)));
  });
});

describe('R9 physics: confirmed defects (TODO until fixed by Agent 3)', needs(SOLVER), () => {
  // R9.2 CP6: verified FIXED at A2 43cd500 / A3 d4ac3ea / A4 eedd9f5 (identical test, formerly a todo; fails on older heads).
  test('R9-P01: "change in momentum" is Δp = m(v − u), not the final momentum', needs(SOLVER), async () => {
    // Independent value: 0.50 kg × (−3.0 − 4.0) m/s = −3.5 kg·m/s (magnitude 3.5).
    const r = await analyze(['A 0.50 kg ball hits a wall at 4.0 m/s and rebounds at 3.0 m/s. What is the change in momentum?']);
    assert.ok(r.status !== 'solved' || close(Math.abs(value(r)), 3.5, 0.05), `verified answer ${r.answer?.text} is the final momentum, not the change`);
  });

  // R9.2 CP6: verified FIXED at A2 43cd500 / A3 d4ac3ea / A4 eedd9f5 (identical test, formerly a todo; fails on older heads).
  test('R9-P01b: "change in momentum" from 4 m/s to 6 m/s for 2 kg is 4 kg·m/s', needs(SOLVER), async () => {
    const r = await analyze(['An object moves at 4 m/s then 6 m/s. Mass 2 kg. What is the change in momentum?']);
    assert.ok(r.status !== 'solved' || close(value(r), 4, 0.05), `got ${r.answer?.text}`);
  });

  // R9.2 CP6: verified FIXED at A2 43cd500 / A3 d4ac3ea / A4 eedd9f5 (identical test, formerly a todo; fails on older heads).
  test('R9-P01c: "change in kinetic energy when it stops" is −9 J, not 0 J', needs(SOLVER), async () => {
    const r = await analyze(['A 2 kg ball at 3 m/s. What is the change in kinetic energy when it stops?']);
    assert.ok(r.status !== 'solved' || close(value(r), -9, 0.05), `got ${r.answer?.text}`);
  });


  // R9.2 CP6: verified FIXED at A2 43cd500 / A3 d4ac3ea / A4 eedd9f5 (identical test, formerly a todo; fails on older heads).
  test('R9-P03: a time given in minutes is converted, not reported as missing', needs(SOLVER), async () => {
    const r = await analyze(['A 1500 W kettle runs for 2 minutes. How much energy does it use?']);
    assert.ok(r.status === 'solved' ? close(value(r), 180000, 0.06) : !/missing time/.test(r.reason ?? ''), `${r.status}: ${r.reason ?? r.answer?.text}`);
  });

  // R9.2 CP6: verified FIXED at A2 43cd500 / A3 d4ac3ea / A4 eedd9f5 (identical test, formerly a todo; fails on older heads).
  test('R9-P04: distance from a constant speed and a time (d = v·t) is solved or the given speed is acknowledged', needs(SOLVER), async () => {
    const r = await analyze(['A car moves at 20 m/s for 15 s. How far does it travel?']);
    assert.ok(r.status === 'solved' ? close(value(r), 300, 0.05) : !/missing average speed/.test(r.reason ?? ''), `${r.status}: ${r.reason ?? r.answer?.text}`);
  });

  // R9.2 CP6: verified FIXED at A2 43cd500 / A3 d4ac3ea / A4 eedd9f5 (identical test, formerly a todo; fails on older heads).
  test('R9-P05: a requested unit that is dimensionally wrong (acceleration "in km/h") is flagged', needs(SOLVER), async () => {
    const r = await analyze(['A 3 kg object has a force of 12 N. Find the acceleration in km/h.']);
    assert.ok(r.status !== 'solved' || (r.notices ?? []).some((n) => /km\/h|requested unit/i.test(n)), 'the impossible requested unit is silently ignored');
  });
});

// R9-P02: open at A3 fd1e42a (R9.1, "missing final velocity"), verified FIXED at A3 8cf7f09 (R9.2).
describe('R9 physics: verified corrections (permanent invariants)', needs(SOLVER), () => {
  test('R9-P02 (fixed): a symbol assignment followed by ". Find …" keeps its value', async () => {
    const r = await analyze(['m = 0.50 kg, v = 3.0 m/s. Find the momentum.']);
    assert.equal(r.status, 'solved', `${r.reason}`);
    assert.ok(close(value(r), 1.5, 0.05));
  });

  test('R9-P02 adjacent: other assignment lists ending in ". Find the …" keep their values', async () => {
    const cases: [string, number][] = [['m = 2.0 kg, a = 3.0 m/s^2. Find the force.', 6], ['m = 4.0 kg, v = 2.0 m/s. Find the kinetic energy.', 8], ['V = 12 V, R = 4.0 ohm. Find the current.', 3]];
    for (const [q, want] of cases) {
      const r = await analyze([q]);
      assert.equal(r.status, 'solved', `${q}: ${r.reason}`);
      assert.ok(close(value(r), want, 0.05), `${q}: ${r.answer?.text}`);
    }
  });

  test('a bare symbol target ("Find p.") never yields a guessed answer', async () => {
    for (const q of ['v = 3.0 m/s. m = 0.50 kg. Find p.', 'F = 12 N, m = 4.0 kg. Find a.']) {
      const r = await analyze([q]);
      assert.ok(r.status !== 'solved' || r.answer !== undefined, q);
      if (r.status === 'solved') assert.ok(close(value(r), q.includes('Find p') ? 1.5 : 3, 0.05), `${q}: ${r.answer?.text}`);
    }
  });
});
