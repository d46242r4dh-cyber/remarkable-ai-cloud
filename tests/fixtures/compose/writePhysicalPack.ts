/**
 * Writes the synthetic physical-rendering acceptance pack to a directory, for
 * Agent 1 or the owner to load on the tablet by the approved route.
 *
 *   node tests/fixtures/compose/writePhysicalPack.ts <output-directory>
 *
 * Test tooling only: it never contacts the tablet, never reads notebooks and
 * writes only into the directory given (which must not already hold pack files).
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { renderResponsePdf } from '../../../src/output/compose/index.ts';
import { PHYSICAL_PACK } from './physicalPack.ts';

const target = process.argv[2];
if (target === undefined || target.trim() === '') {
  console.error('usage: node tests/fixtures/compose/writePhysicalPack.ts <output-directory>');
  process.exitCode = 2;
} else {
  const dir = resolve(target);
  mkdirSync(dir, { recursive: true });
  const clash = PHYSICAL_PACK.map((i) => join(dir, `${i.id}.pdf`)).find((f) => existsSync(f));
  if (clash !== undefined) {
    console.error(`refusing to overwrite ${clash}`);
    process.exitCode = 1;
  } else {
    const lines = ['# Physical-rendering acceptance checklist (synthetic)', ''];
    for (const item of PHYSICAL_PACK) {
      writeFileSync(join(dir, `${item.id}.pdf`), renderResponsePdf(item.response), { flag: 'wx' });
      lines.push(`## ${item.id} (${item.subject}, ${item.pages} page${item.pages === 1 ? '' : 's'})`, '', item.purpose, '');
      for (const c of item.checks) lines.push(`- [ ] ${c}`);
      lines.push('');
    }
    writeFileSync(join(dir, 'CHECKLIST.md'), lines.join('\n'), { flag: 'wx' });
    console.log(`wrote ${PHYSICAL_PACK.length} PDFs and CHECKLIST.md to ${dir}`);
  }
}
