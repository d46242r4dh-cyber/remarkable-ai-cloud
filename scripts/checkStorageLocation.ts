// Owner-run, read-only: verifies the private data folder location
// (<LocalAppData>\reMarkableAIBridge\data) with the real Windows storage query.
// Creates nothing and changes nothing. Prints fixed tokens and counts only (no paths).
// Usage: node scripts/checkStorageLocation.ts
//   exit 0 = location ok AND data folder present
//   exit 1 = refused, or the data folder does not exist yet
import { verifyProductionStorageRoot } from '../src/storage/snapshotStore.ts';

const result = await verifyProductionStorageRoot();
console.log(`Storage location: ${result.verdict}`);
console.log(`Data folder: ${result.dataRoot}`);
if (result.reasons.length > 0) console.log(`Reasons: ${result.reasons.join(', ')}`);
const l = result.location;
if (l !== null) {
  console.log(`Checked: ${l.driveType} ${l.fileSystem}, owner is you: ${l.ownerIsCurrentUser}, write rules for others: ${l.broadWriteRules + l.otherWriteRules}, matches Windows LocalAppData: ${l.belowLocalAppData >= 0}`);
}
process.exitCode = result.verdict === 'ok' && result.dataRoot === 'present' ? 0 : 1;
