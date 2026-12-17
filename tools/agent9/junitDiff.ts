// Agent 9 tool: summarize and compare node:test JUnit reports by TEST IDENTITY, not by counts.
// Dependency-free. Reads only the XML files named on the command line; writes to stdout.
//
//   node tools/agent9/junitDiff.ts summary <report.xml>
//   node tools/agent9/junitDiff.ts diff <base.xml> <head.xml>
//   node tools/agent9/junitDiff.ts diff-names <base.xml> <head.xml>   (across Node versions)
//
// Identity = repository-relative file + suite (classname) + test name. Absolute worktree paths are
// reduced to their `tests/...` suffix so reports from different checkouts compare cleanly.
import { readFileSync } from 'node:fs';

export type Outcome = 'pass' | 'fail' | 'skip' | 'todo';
export interface Case { readonly id: string; readonly file: string; readonly outcome: Outcome; readonly message: string }

const unescape = (s: string) => s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const attr = (tag: string, name: string) => { const m = new RegExp(`\\s${name}="([^"]*)"`).exec(tag); return m === null ? '' : unescape(m[1]!); };

export function parseJunit(xml: string): Case[] {
  const out: Case[] = [];
  const chunks = xml.split('<testcase ').slice(1);
  for (const chunk of chunks) {
    const end = chunk.indexOf('>');
    const selfClosing = chunk[end - 1] === '/';
    const head = ' ' + chunk.slice(0, selfClosing ? end - 1 : end);
    const close = chunk.indexOf('</testcase>');
    const body = selfClosing ? '' : chunk.slice(end + 1, close < 0 ? undefined : close);
    const rawFile = attr(head, 'file');
    const i = rawFile.lastIndexOf('/tests/');
    const file = i >= 0 ? rawFile.slice(i + 1) : rawFile;
    const id = `${file} :: ${attr(head, 'classname')} :: ${attr(head, 'name')}`;
    let outcome: Outcome = 'pass';
    if (/<skipped\b[^>]*message="TODO/i.test(body) || /<skipped\b[^>]*type="todo"/i.test(body) || /# TODO/.test(body)) outcome = 'todo';
    else if (/<skipped\b/.test(body)) outcome = 'skip';
    else if (/<failure\b/.test(body)) outcome = 'fail';
    const fm = /<failure\b[^>]*message="([^"]*)"/.exec(body);
    out.push({ id, file, outcome, message: fm === null ? '' : unescape(fm[1]!).split('\n')[0]!.slice(0, 160) });
  }
  return out;
}

function tally(cases: readonly Case[]) {
  const t = { tests: cases.length, pass: 0, fail: 0, skip: 0, todo: 0 };
  for (const c of cases) t[c.outcome]++;
  return t;
}

function byFile(cases: readonly Case[], outcome: Outcome): Map<string, number> {
  const m = new Map<string, number>();
  for (const c of cases) if (c.outcome === outcome) m.set(c.file, (m.get(c.file) ?? 0) + 1);
  return new Map([...m].sort((a, b) => b[1] - a[1]));
}

function main(argv: readonly string[]): number {
  const [cmd, a, b] = argv;
  if (cmd === 'summary' && a !== undefined) {
    const cases = parseJunit(readFileSync(a, 'utf8'));
    console.log(JSON.stringify(tally(cases)));
    for (const [f, n] of byFile(cases, 'fail')) console.log(`fail ${n}\t${f}`);
    for (const [f, n] of byFile(cases, 'skip')) console.log(`skip ${n}\t${f}`);
    return 0;
  }
  if ((cmd === 'diff' || cmd === 'diff-names') && a !== undefined && b !== undefined) {
    // diff-names: identity = test name + occurrence number. Use it across Node versions whose
    // JUnit reporters differ (Node 22 omits the file attribute and uses classname "test").
    let dupes = 0;
    const key = (cases: Case[]) => {
      if (cmd === 'diff') {
        // Several cases can share one identity (e.g. a test reported without a file attribute).
        // Collapsing them would hide tests, and numbering them in report order would make a
        // randomized run look like a change. Number duplicates after sorting by outcome instead,
        // so they compare as a multiset of outcomes.
        const groups = new Map<string, Case[]>();
        for (const c of cases) groups.set(c.id, [...(groups.get(c.id) ?? []), c]);
        const out = new Map<string, Case>();
        for (const [id, g] of groups) {
          if (g.length === 1) { out.set(id, g[0]!); continue; }
          dupes += g.length;
          [...g].sort((x, y) => x.outcome.localeCompare(y.outcome) || x.message.localeCompare(y.message)).forEach((c, i) => out.set(`${id} #${i + 1}`, c));
        }
        return out;
      }
      const seen = new Map<string, number>();
      return new Map(cases.map((c) => { const n = c.id.split(' :: ').at(-1)!; const k = `${n} #${(seen.get(n) ?? 0) + 1}`; seen.set(n, (seen.get(n) ?? 0) + 1); return [k, c]; }));
    };
    const base = key(parseJunit(readFileSync(a, 'utf8')));
    const head = key(parseJunit(readFileSync(b, 'utf8')));
    console.log('base', JSON.stringify(tally([...base.values()])), 'head', JSON.stringify(tally([...head.values()])));
    const lines: string[] = [];
    for (const [id, h] of head) {
      const o = base.get(id);
      if (o === undefined) { if (h.outcome !== 'pass') lines.push(`NEW-${h.outcome.toUpperCase()}\t${id}\t${h.message}`); }
      else if (o.outcome !== h.outcome) lines.push(`${o.outcome.toUpperCase()}->${h.outcome.toUpperCase()}\t${id}\t${h.message}`);
    }
    for (const id of base.keys()) if (!head.has(id)) lines.push(`REMOVED\t${id}`);
    const added = [...head.keys()].filter((id) => !base.has(id)).length;
    console.log(`added tests: ${added}; changed/new non-pass/removed: ${lines.length}${dupes > 0 ? `; cases sharing an identity, base+head (compared as outcome multisets): ${dupes}` : ''}`);
    for (const l of lines.sort()) console.log(l);
    return 0;
  }
  console.error('usage: junitDiff.ts summary <report.xml> | diff|diff-names <base.xml> <head.xml>');
  return 2;
}

if (import.meta.url === `file://${process.argv[1]}`) process.exitCode = main(process.argv.slice(2));
