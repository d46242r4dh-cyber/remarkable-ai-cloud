// Agent 9 R9.2 D: advanced physics correctness. Expected values from first principles here
// (SI, g = 9.81 m/s²), generated with fixed seeds; never taken from the engine. The central rule:
// the solver must answer the REQUESTED quantity (initial, final or change), not whatever the numbers
// allow, and an incorrect number must never carry a passed verification.
// Requires Agent 3 (claude/gracious-franklin-mu1roc @ 8cf7f09). Synthetic data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { ask } from '../../fixtures/agent9/requests.ts';
import { close, defect, live, load, needs, prng } from './support.ts';

const SOLVER = 'src/subjects/physics/solver.ts';
const mod = await load(SOLVER);
const solver = mod?.createPhysicsSolver();
type R = { status: string; task: string; answer?: { text: string; approximate?: string }; reason?: string; verification?: { passed: boolean }; notices?: string[]; work?: { status: string } };
const analyze = (q: string): Promise<R> => solver.analyze(ask([q], { subject: 'physics' }), live());
const G = 9.81;

function value(r: R): number {
  const src = r.answer?.approximate?.match(/unrounded: (-?[\d.]+(?:e[+-]?\d+)?)/)?.[1] ?? r.answer?.text ?? '';
  const m = /(-?[\d.]+)(?:\s*×\s*10\^(-?\d+))?/.exec(src.replace(/^[^=]*=\s*/, ''));
  if (m === null) throw new Error(`no number in answer: ${r.answer?.text}`);
  return Number(m[1]) * 10 ** Number(m[2] ?? 0);
}
/** 2-s.f. inputs: a correctly rounded answer is within 5% of the exact value (or within 0.051 absolute near 0). */
const near = (got: number, want: number) => close(got, want, 0.05, 0.051);
/** The invariant every physics answer must satisfy: if the number is wrong, verification must not pass. */
function neverWrongAndVerified(r: R, want: number, label: string) {
  if (r.status !== 'solved' && r.status !== 'checked') return; // refused or ambiguous: acceptable
  const ok = near(value(r), want);
  assert.ok(ok || r.verification?.passed !== true, `${label}: ${r.answer?.text} marked verified, independent value ${want}`);
  assert.ok(ok, `${label}: ${r.answer?.text}, independent value ${want}`);
}
const d1 = (x: number) => x.toFixed(1);

describe('R9.2 physics: final quantities over generated inputs', needs(SOLVER), () => {
  test('final velocity v = u + at and distance from rest s = ½at² ("What is the final velocity?", "How far does it travel?")', async () => {
    const rnd = prng(301);
    for (let i = 0; i < 20; i++) {
      const u = 1 + Math.floor(rnd() * 9), a = 1 + Math.floor(rnd() * 5), t = 2 + Math.floor(rnd() * 7);
      neverWrongAndVerified(await analyze(`A car starts at ${d1(u)} m/s and accelerates at ${d1(a)} m/s^2 for ${d1(t)} s. What is the final velocity?`), u + a * t, `v (u=${u},a=${a},t=${t})`);
      neverWrongAndVerified(await analyze(`A car starts from rest and accelerates at ${d1(a)} m/s^2 for ${d1(t)} s. How far does it travel?`), 0.5 * a * t * t, `s (a=${a},t=${t})`);
    }
  });

  test('impulse from force and time J = F·Δt ("Determine the magnitude of the impulse")', async () => {
    const rnd = prng(302);
    for (let i = 0; i < 15; i++) {
      const F = 10 + Math.floor(rnd() * 90), t = (1 + Math.floor(rnd() * 9)) / 10;
      neverWrongAndVerified(await analyze(`A force of ${F} N acts on a ball for ${t.toFixed(2)} s. Determine the magnitude of the impulse.`), F * t, `J (F=${F},t=${t})`);
    }
  });

  test('perfectly inelastic collision with a stationary target: v = m₁u₁ / (m₁ + m₂)', async () => {
    const rnd = prng(303);
    for (let i = 0; i < 15; i++) {
      const m1 = 1 + Math.floor(rnd() * 5), m2 = 1 + Math.floor(rnd() * 5), u = 2 + Math.floor(rnd() * 8);
      neverWrongAndVerified(await analyze(`A ${d1(m1)} kg trolley at ${d1(u)} m/s collides and sticks to a stationary ${d1(m2)} kg trolley. What is their common velocity?`), (m1 * u) / (m1 + m2), `collision ${m1},${m2},${u}`);
    }
  });

  test('friction: F_f = μmg on a level floor; a = (F − f)/m with a given friction force', async () => {
    const rnd = prng(304);
    for (let i = 0; i < 12; i++) {
      const m = 2 + Math.floor(rnd() * 8), mu = (1 + Math.floor(rnd() * 5)) / 10, F = 20 + Math.floor(rnd() * 40), f = 2 + Math.floor(rnd() * 15);
      neverWrongAndVerified(await analyze(`A ${d1(m)} kg box on a floor with coefficient of friction ${mu.toFixed(2)}. What is the friction force?`), mu * m * G, `friction μ=${mu} m=${m}`);
      neverWrongAndVerified(await analyze(`A ${d1(m)} kg box is pushed with ${F} N against a friction force of ${f} N. What is its acceleration?`), (F - f) / m, `a F=${F} f=${f} m=${m}`);
    }
  });

  test('gravity: GPE gain = mgh; drop time t = √(2h/g)', async () => {
    const rnd = prng(305);
    for (let i = 0; i < 12; i++) {
      const m = 1 + Math.floor(rnd() * 9), h = 1 + Math.floor(rnd() * 30);
      neverWrongAndVerified(await analyze(`A ${d1(m)} kg book is lifted ${d1(h)} m. Find the gain in gravitational potential energy.`), m * G * h, `GPE m=${m} h=${h}`);
      neverWrongAndVerified(await analyze(`A ball is dropped from ${d1(h)} m. How long does it take to hit the ground?`), Math.sqrt((2 * h) / G), `drop h=${h}`);
    }
  });

  test('electricity and waves: R = V/I, v = fλ', async () => {
    const rnd = prng(306);
    for (let i = 0; i < 12; i++) {
      const V = 3 + Math.floor(rnd() * 21), I = (1 + Math.floor(rnd() * 9)) / 4, f = 10 + Math.floor(rnd() * 90), lam = (1 + Math.floor(rnd() * 9)) / 10;
      neverWrongAndVerified(await analyze(`A ${V} V battery drives ${I.toFixed(2)} A through a resistor. What is the resistance?`), V / I, `R V=${V} I=${I}`);
      neverWrongAndVerified(await analyze(`A wave has frequency ${f} Hz and wavelength ${lam.toFixed(2)} m. What is its speed?`), f * lam, `wave f=${f} λ=${lam}`);
    }
  });

  test('unit conversions inside problems: grams → kg, km/h → m/s', async () => {
    neverWrongAndVerified(await analyze('A 500 g ball moves at 4.0 m/s. What is its momentum?'), 0.5 * 4, 'p from grams');
    neverWrongAndVerified(await analyze('A car of mass 1200 kg travels at 72 km/h. What is its kinetic energy?'), 0.5 * 1200 * 20 * 20, 'KE from km/h');
    neverWrongAndVerified(await analyze('A 250 g apple moves at 36 km/h. What is its momentum?'), 0.25 * 10, 'p from g and km/h');
  });
});

describe('R9.2 physics: CHANGE quantities (R9-P01 family, release-blocking)', needs(SOLVER), () => {
  // Each test pins one natural-language form. All fail today with the FINAL value and a passed
  // verification; they become permanent invariants when Agent 3 fixes R9-P01.
  // R9.4: verified FIXED at the pinned cutoff (A3 33a1f32; first passing at 81bf1bb). Fails at A3 97f58d7 (negative control). Assertions unchanged.
  test('R9-P01d: "How much did the momentum change?" = m(v − u) over generated speed-ups', needs(SOLVER), async () => {
    const rnd = prng(311);
    for (let i = 0; i < 10; i++) {
      const m = 1 + Math.floor(rnd() * 5), u = 1 + Math.floor(rnd() * 5), v = u + 1 + Math.floor(rnd() * 5);
      neverWrongAndVerified(await analyze(`A ${d1(m)} kg trolley speeds up from ${d1(u)} m/s to ${d1(v)} m/s. How much did the momentum change?`), m * (v - u), `Δp m=${m} ${u}→${v}`);
    }
  });

  // R9.2 CP6: verified FIXED at A2 43cd500 / A3 d4ac3ea / A4 eedd9f5 (identical test, formerly a todo; fails on older heads).
  test('R9-P01e: "Find the increase in kinetic energy" = ½m(v² − u²)', needs(SOLVER), async () => {
    const rnd = prng(312);
    for (let i = 0; i < 10; i++) {
      const m = 1 + Math.floor(rnd() * 5), u = 1 + Math.floor(rnd() * 5), v = u + 1 + Math.floor(rnd() * 5);
      neverWrongAndVerified(await analyze(`A ${d1(m)} kg ball speeds up from ${d1(u)} m/s to ${d1(v)} m/s. Find the increase in kinetic energy.`), 0.5 * m * (v * v - u * u), `ΔKE m=${m} ${u}→${v}`);
    }
  });

  // R9.2 CP6: verified FIXED at A2 43cd500 / A3 d4ac3ea / A4 eedd9f5 (identical test, formerly a todo; fails on older heads).
  test('R9-P01f: "What is the change in kinetic energy?" when slowing is negative', needs(SOLVER), async () => {
    neverWrongAndVerified(await analyze('A 1000 kg car slows from 20 m/s to 10 m/s. What is the change in kinetic energy?'), 0.5 * 1000 * (100 - 400), 'ΔKE slowing');
  });

  // R9.4: verified FIXED at the pinned cutoff (A3 33a1f32; first passing at 81bf1bb). Fails at A3 97f58d7 (negative control). Assertions unchanged.
  test('R9-P01g: rebound impulse magnitude = m(u + v), positive when a magnitude is asked', needs(SOLVER), async () => {
    const r = await analyze('A 0.20 kg ball hits a wall at 10 m/s and bounces back at 8.0 m/s. Determine the magnitude of the impulse.');
    neverWrongAndVerified(r, 0.2 * (10 + 8), 'rebound |J|');
  });
});

describe('R9.2 physics: missing, implied and contradictory information', needs(SOLVER), () => {
  test('genuinely missing information is refused with the missing quantity named', async () => {
    for (const q of ['An object accelerates at 2.0 m/s^2. What is its velocity?', 'A car travels for 8.0 s. How far does it go?']) {
      const r = await analyze(q);
      assert.notEqual(r.status, 'solved', q);
      assert.equal(r.answer, undefined, q);
      assert.match(r.reason ?? '', /missing|need more information/i, q);
    }
  });

  test('several objects with unlabelled values are not silently combined', async () => {
    const r = await analyze('A 2.0 kg ball moves at 3.0 m/s. A 1.0 kg ball moves at -2.0 m/s. What is the total momentum?');
    // Independent total: 2.0·3.0 + 1.0·(−2.0) = 4.0 kg·m/s. Either refuse or give exactly that.
    if (r.status === 'solved') assert.ok(near(value(r), 4), r.answer?.text);
    else assert.ok((r.reason ?? '').length > 10);
  });

  // R9.4: verified FIXED at the pinned cutoff (A3 33a1f32; first passing at 81bf1bb). Fails at A3 97f58d7 (negative control). Assertions unchanged.
  test('R9-P07: gravity implied by "falls" or "climbs" is used (v = √(2gh); P = mgh/t)', needs(SOLVER), async () => {
    neverWrongAndVerified(await analyze('A 2.0 kg ball falls 5.0 m from rest. What is its speed just before it hits the ground?'), Math.sqrt(2 * G * 5), 'fall speed');
    const r = await analyze('A 60 kg person climbs 3.0 m of stairs in 4.0 s. What is the power?');
    assert.equal(r.status, 'solved', `stairs power refused: ${r.reason?.slice(0, 120)}`);
    neverWrongAndVerified(r, (60 * G * 3) / 4, 'stairs power');
  });

  // R9.4: verified FIXED at the pinned cutoff (A3 33a1f32; first passing at 81bf1bb). Fails at A3 97f58d7 (negative control). Assertions unchanged.
  test('R9-P08: a valid requested unit is honoured ("average speed in km/h" → 45 km/h)', needs(SOLVER), async () => {
    const r = await analyze('A car travels 100 m in 8.0 s. What is its average speed in km/h?');
    assert.match(r.answer?.text ?? '', /km\/h/, `answer unit: ${r.answer?.text}`);
    assert.ok(near(value(r), 45), r.answer?.text);
  });

  // R9.4: verified FIXED at the pinned cutoff (A3 33a1f32; first passing at 81bf1bb). Fails at A3 97f58d7 (negative control). Assertions unchanged.
  test('R9-P09: contradictory given values are reported as contradictory, not as a proven student error', needs(SOLVER), async () => {
    const r = await analyze('A 2.0 kg mass accelerates at 3.0 m/s^2. The net force is 10 N. What is the acceleration?');
    const mention = [r.reason ?? '', ...(r.notices ?? [])].join(' ');
    assert.ok(/contradict|inconsistent|do not agree|conflict/i.test(mention), `contradiction not reported (status ${r.status}, work ${r.work?.status})`);
  });
});
