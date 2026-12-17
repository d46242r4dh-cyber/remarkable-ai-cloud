// Study-area boundaries (Agent 4). Complements Agent 1's tests/unit/boundaries.test.ts with
// stricter rules for src/study: contracts-only imports, no built-ins at all, no ambient
// randomness or time, no timers (no reminders or notifications), no dynamic code, no
// process or global access.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const STUDY = fileURLToPath(new URL('../../../src/study/', import.meta.url));
const files = (readdirSync(STUDY, { recursive: true }) as string[]).filter((p) => p.endsWith('.ts'))
  .map((p) => ({ path: p.split('\\').join('/'), text: readFileSync(join(STUDY, p), 'utf8') }));
// Comments are stripped so documentation may mention forbidden things by name.
const code = (t: string) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

describe('study area boundaries', () => {
  test('the study area exists and has its modules', () => {
    assert.ok(files.length >= 15);
  });

  test('imports only sibling study modules and src/contracts', () => {
    for (const { path, text } of files) {
      for (const m of text.matchAll(/from\s+['"]([^'"]+)['"]/g)) {
        const spec = m[1]!;
        assert.ok(/^\.\/[A-Za-z.]+\.ts$/.test(spec) || /^\.\.\/contracts\/[A-Za-z]+\.ts$/.test(spec), `${path} imports ${spec}`);
      }
    }
  });

  test('no Node built-ins, network, filesystem, subprocesses or dynamic code', () => {
    for (const { path, text } of files) {
      const c = code(text);
      assert.doesNotMatch(c, /['"]node:/, path);
      assert.doesNotMatch(c, /\bfetch\s*\(|\brequire\s*\(|\bimport\s*\(|\beval\s*\(|\bnew\s+Function\s*\(|\bWebSocket\b|\bXMLHttpRequest\b/, path);
      assert.doesNotMatch(c, /\bprocess\.|\bglobalThis\b|\bDeno\b|\bBun\b/, path);
    }
  });

  test('deterministic: no ambient randomness or wall-clock reads outside the injectable clock', () => {
    for (const { path, text } of files) {
      const c = code(text);
      assert.doesNotMatch(c, /Math\.random|crypto\.getRandomValues|performance\.now/, path);
      assert.doesNotMatch(c, /Date\.now\s*\(/, path);
      if (path !== 'clock.ts') assert.doesNotMatch(c, /new Date\(\s*\)/, path);
    }
  });

  test('no timers: no reminders, notifications or background work', () => {
    for (const { path, text } of files) assert.doesNotMatch(code(text), /\bset(Timeout|Interval|Immediate)\s*\(|queueMicrotask|Notification\b/, path);
  });

  test('never touches activation, locks or other agents\' areas', () => {
    for (const { path, text } of files) {
      const c = code(text);
      assert.doesNotMatch(c, /from\s+['"][^'"]*(device|safety|storage|export|experiment|cli|recognition|activation|ai|subjects|output)\//, path);
      assert.doesNotMatch(c, /\b(putIfAbsent)\b|['"](ledger|lock|activation)['"]/, path);
    }
  });

  test('persistence uses only the study and learning-memory namespaces', () => {
    for (const { path, text } of files) {
      for (const m of code(text).matchAll(/store\.(?:get|put|delete|keys)\(\s*['"]([a-z-]+)['"]/g)) {
        assert.ok(['study', 'learning-memory'].includes(m[1]!), `${path} uses namespace ${m[1]}`);
      }
    }
  });
});
