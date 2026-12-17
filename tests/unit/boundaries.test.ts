// Dependency boundaries between agent areas (docs/AGENTS.md §4). Owner: Agent 1.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = fileURLToPath(new URL('../../src/', import.meta.url));
const AGENT_AREAS = ['recognition', 'context', 'activation', 'ai', 'output/compose', 'subjects', 'study'];
const DEVICE_INTERNALS = ['device', 'safety', 'storage', 'export', 'experiment', 'cli'];

function filesIn(dir: string): { path: string; text: string }[] {
  const root = join(SRC, dir);
  if (!existsSync(root)) return [];
  return (readdirSync(root, { recursive: true }) as string[]).filter((p) => p.endsWith('.ts'))
    .map((p) => ({ path: `${dir}/${p.split('\\').join('/')}`, text: readFileSync(join(root, p), 'utf8') }));
}

describe('agent dependency boundaries', () => {
  test('contracts are pure: no Node built-ins and no imports outside src/contracts', () => {
    for (const { path, text } of filesIn('contracts')) {
      for (const m of text.matchAll(/from\s+['"]([^'"]+)['"]/g)) {
        assert.ok(m[1]!.startsWith('./') && !m[1]!.includes('..'), `${path} imports ${m[1]}`);
      }
    }
  });

  test('agent areas use no network, process or filesystem built-ins and no device internals', () => {
    for (const area of AGENT_AREAS) {
      for (const { path, text } of filesIn(area)) {
        assert.doesNotMatch(text, /from\s+['"]node:(http|https|net|tls|dgram|http2|child_process|fs|fs\/promises|worker_threads|cluster|vm)['"]/, path);
        assert.doesNotMatch(text, /\bfetch\s*\(|\brequire\s*\(|import\s*\(/, path);
        for (const internal of DEVICE_INTERNALS) {
          assert.doesNotMatch(text, new RegExp(`from\\s+['"](\\.\\./)+${internal}/`), `${path} imports src/${internal}`);
        }
      }
    }
  });
});
