// Agent 8 (R8.7): a SYNTHETIC recognition helper for tests of the process runner and the adapters. It reads no ink:
// it answers each request id with the reading its scenario file gives (an oracle), or misbehaves on purpose. It is
// not a recognizer and measures nothing.
//   node benchmarks/agent8/adapter/syntheticEngine.ts <scenario.json>
// Scenario: { "mode": Mode, "sleepMs"?: number, "stderrText"?: string (written to stderr),
//             "pidFile"?: string (its process id is written there), "ignoreTerm"?: boolean (SIGTERM is ignored),
//             "termDelayMs"?: number (on SIGTERM it exits that much later: a slow termination),
//             "replies": { "<id>": { "candidates": [...] } | { "error": "<code>" } } }
import { readFileSync, writeFileSync } from 'node:fs';

type Mode = 'ok' | 'sleep' | 'flood' | 'garbage' | 'wrong-id' | 'extra-line' | 'crash' | 'stderr' | 'stderr-flood' | 'partial' | 'nonzero-after-ok' | 'env' | 'cwd' | 'echo-strokes' | 'reverse-order';
interface Scenario {
  readonly mode: Mode; readonly sleepMs?: number; readonly stderrText?: string; readonly pidFile?: string; readonly ignoreTerm?: boolean; readonly termDelayMs?: number;
  readonly replies?: Readonly<Record<string, { readonly candidates?: readonly unknown[]; readonly error?: string }>>;
}

const scenario = JSON.parse(readFileSync(process.argv[2]!, 'utf8')) as Scenario;
if (scenario.pidFile !== undefined) writeFileSync(scenario.pidFile, String(process.pid));
if (scenario.termDelayMs !== undefined) process.on('SIGTERM', () => { setTimeout(() => process.exit(0), scenario.termDelayMs); });
else if (scenario.ignoreTerm === true) process.on('SIGTERM', () => { /* ignored on purpose: only SIGKILL ends this helper */ });
const stderrText = scenario.stderrText ?? 'synthetic stderr text';
const input = await new Promise<string>((resolve) => { let s = ''; process.stdin.setEncoding('utf8'); process.stdin.on('data', (d) => { s += d; }); process.stdin.on('end', () => resolve(s)); });
const requests = input.split('\n').filter((l) => l !== '').map((l) => JSON.parse(l) as { id: string; input?: { strokes?: number[][][] } });
const reply = (r: { id: string; input?: { strokes?: number[][][] } }) => {
  if (scenario.mode === 'env') return { v: 1, id: r.id, status: 'ok', candidates: [{ content: Object.keys(process.env).sort().join(','), kind: 'text', confidence: 0.5 }] };
  if (scenario.mode === 'cwd') return { v: 1, id: r.id, status: 'ok', candidates: [{ content: process.cwd(), kind: 'text', confidence: 0.5 }] };
  if (scenario.mode === 'echo-strokes') return { v: 1, id: r.id, status: 'ok', candidates: [{ content: JSON.stringify((r.input?.strokes ?? []).map((s) => s[0])), kind: 'text', confidence: 0.5 }] };
  const rep = scenario.replies?.[r.id];
  if (rep === undefined) return { v: 1, id: r.id, status: 'error', error: { code: 'unsupported-input', retryable: false } };
  if (rep.error !== undefined) return { v: 1, id: r.id, status: 'error', error: { code: rep.error, retryable: false } };
  return { v: 1, id: r.id, status: 'ok', candidates: rep.candidates ?? [], usage: { ms: 1 } };
};
const out = (s: string) => new Promise<void>((resolve) => { if (process.stdout.write(s)) resolve(); else process.stdout.once('drain', () => resolve()); });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

switch (scenario.mode) {
  case 'sleep': await sleep(scenario.sleepMs ?? 10_000); for (const r of requests) await out(`${JSON.stringify(reply(r))}\n`); break;
  case 'flood': for (let i = 0; i < 64; i++) await out('x'.repeat(256 * 1024)); break;
  case 'garbage': for (const _ of requests) await out('not json\n'); break;
  case 'wrong-id': for (const r of requests) await out(`${JSON.stringify({ ...reply(r), id: `${r.id}x` })}\n`); break;
  case 'extra-line': for (const r of requests) await out(`${JSON.stringify(reply(r))}\n`); await out(`${JSON.stringify(reply(requests[0]!))}\n`); break;
  case 'crash': process.stderr.write(stderrText); await out(`${JSON.stringify(reply(requests[0]!))}\n`); process.exit(3); break;
  case 'stderr': process.stderr.write(stderrText.repeat(2_000)); for (const r of requests) await out(`${JSON.stringify(reply(r))}\n`); break;
  case 'stderr-flood': { const b = Buffer.alloc(65_536, 66); for (;;) if (!process.stderr.write(b)) await new Promise((r) => process.stderr.once('drain', r)); }
  case 'partial': await out(JSON.stringify(reply(requests[0]!))); break;
  case 'nonzero-after-ok': for (const r of requests) await out(`${JSON.stringify(reply(r))}\n`); process.exit(1); break;
  case 'reverse-order': for (const r of [...requests].reverse()) await out(`${JSON.stringify(reply(r))}\n`); break;
  default: for (const r of requests) await out(`${JSON.stringify(reply(r))}\n`);
}
