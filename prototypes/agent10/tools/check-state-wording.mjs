// Agent 10: checks design/agent10/state-wording.json against the application's REAL state definitions.
//
//   node prototypes/agent10/tools/check-state-wording.mjs <tree>
//
// For every type listed in the JSON, the string literals of its union are read from the source file in <tree>
// (read-only). Reports:
//   MISSING  a state the application can produce that has no wording (fails the check)
//   STALE    wording for a value the application no longer has (fails the check)
//   RULE     wording that breaks a rule: unknown shown as anything but Locked, "confirmed" for a sent document,
//            "deleted" for a cancellation, a promised automatic retry (fails the check)
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const tree = process.argv[2];
// A type owned by another branch (for example Agent 8's resource guard) is read from that tree when given:
//   --tree-A8=<path>
const extra = Object.fromEntries(process.argv.slice(3).filter((a) => a.startsWith('--tree-')).map((a) => { const [k, v] = a.slice(7).split('='); return [k, v]; }));
if (!tree) { console.error('usage: check-state-wording.mjs <tree> [--tree-A8=<path>]'); process.exit(2); }
const W = JSON.parse(readFileSync(fileURLToPath(new URL('../../../design/agent10/state-wording.json', import.meta.url)), 'utf8'));

/** String literals of `export type <name> = ...;` (or, for a typeExpr like FlowResult.status, of that field). */
function literals(raw, name, typeExpr, field) {
  const src = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  let body;
  if (typeExpr) {
    const [iface, field] = typeExpr.split('.');
    const block = new RegExp(`export interface ${iface}\\b[^{]*\\{([\\s\\S]*?)\\n\\}`).exec(src)?.[1] ?? '';
    body = new RegExp(`readonly ${field}\\s*:\\s*([^;]+);`).exec(block)?.[1];
  } else {
    // The union runs from "=" to the first ";" that ends a line outside any { } (object members contain ";").
    const start = new RegExp(`export type ${name}\\s*=`).exec(src);
    if (start !== null) {
      let depth = 0, i = start.index + start[0].length;
      for (; i < src.length; i++) {
        const c = src[i];
        if (c === '{') depth++; else if (c === '}') depth--;
        else if (c === ';' && depth === 0) break;
      }
      body = src.slice(start.index + start[0].length, i);
    }
  }
  if (body === undefined) return null;
  if (name === 'EventOutcome') return [...body.matchAll(/status:\s*([^;}]+)/g)].flatMap((m) => [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]));
  if (field) return [...body.matchAll(new RegExp(`${field}:\\s*'([^']+)'`, 'g'))].map((m) => m[1]);
  return [...body.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/'([^']+)'/g)].map((m) => m[1]);
}

let failures = 0;
const fail = (msg) => { failures++; console.log(msg); };
for (const [name, t] of Object.entries(W.types)) {
  const root = t.tree === undefined ? tree : extra[t.tree];
  if (root === undefined || !existsSync(join(resolve(root), t.file))) { console.log(`skip    ${name.padEnd(18)} (${t.file} not in the given tree${t.tree ? `; pass --tree-${t.tree}=` : ''})`); continue; }
  const src = readFileSync(join(resolve(root), t.file), 'utf8');
  const real = literals(src, name, t.typeExpr, t.field);
  if (real === null) { fail(`MISSING-TYPE ${name}: not found in ${t.file}`); continue; }
  const have = Object.keys(t.values);
  for (const v of real) if (!have.includes(v)) fail(`MISSING ${name} '${v}' (${t.file}) has no wording`);
  for (const v of have) if (!real.includes(v)) fail(`STALE   ${name} '${v}' is not a value of ${name} in ${t.file}`);
  for (const [v, w] of Object.entries(t.values)) {
    if (!(w.class in W.classes)) fail(`RULE    ${name} '${v}': unknown class '${w.class}'`);
    const text = `${w.pc ?? ''} ${w.tablet ?? ''}`;
    if (/confirm/i.test(text) && /deliver|sent|present/.test(v)) fail(`RULE    ${name} '${v}': a sent document is never "confirmed"`);
    if (/delet/i.test(text) && /cancel/.test(v)) fail(`RULE    ${name} '${v}': a cancellation is never "deleted"`);
    if (/will (try|retry) again|automatically/i.test(text)) fail(`RULE    ${name} '${v}': promises an automatic retry`);
    if ((v === 'none' || v === 'unlock-only' || v === 'locked') && w.class !== 'Locked') fail(`RULE    ${name} '${v}': must be shown as Locked`);
  }
  // A value worded per reason (D4 notes: { type: 'hold-ended'; ...; reason: 'gone' | ... }): every reason the source
  // names needs wording, and no worded reason may be stale.
  const plain = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  for (const [v, w] of Object.entries(t.values)) {
    if (!w.reasons) continue;
    const member = new RegExp(`${t.field ?? 'type'}:\\s*'${v}'[^}]*?reason:\\s*([^}]+)\\}`).exec(plain);
    if (member === null) { fail(`MISSING-TYPE ${name} '${v}': no reason field in ${t.file}`); continue; }
    const reasons = [...member[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
    for (const r of reasons) if (!(r in w.reasons)) fail(`MISSING ${name} '${v}' reason '${r}' has no wording`);
    for (const r of Object.keys(w.reasons)) if (!reasons.includes(r)) fail(`STALE   ${name} '${v}' reason '${r}' is not a reason in ${t.file}`);
    for (const [r, rw] of Object.entries(w.reasons)) if (rw.class !== undefined && !(rw.class in W.classes)) fail(`RULE    ${name} '${v}' reason '${r}': unknown class '${rw.class}'`);
  }
  console.log(`ok      ${name.padEnd(18)} ${real.length} application values, ${have.length} worded`);
}
console.log(failures === 0 ? 'state wording: every application state has existing wording' : `state wording: ${failures} problem(s)`);
process.exit(failures === 0 ? 0 : 1);
