// Owner-run, read-only: reports whether the bridge runs from a folder other local
// accounts cannot change, replace or redirect. Prints fixed tokens and counts only.
// Usage: node scripts/checkCodeLocation.ts      (exit 0 = protected, 1 = exposed)
import { verifyCodeLocation } from '../src/safety/codeLocation.ts';

const result = await verifyCodeLocation();
const r = result.report;
console.log(`Code location: ${result.verdict}`);
if (result.reasons.length > 0) console.log(`Reasons: ${result.reasons.join(', ')}`);
if (r !== null) console.log(`Checked: ${r.components} folders up to the drive root, ${r.treeItems} items below`);
process.exitCode = result.verdict === 'protected' ? 0 : 1;
