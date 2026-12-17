#!/bin/sh
# Run in a trusted synthetic checkout. Stops on the first failure.
set -eu
cd "$(dirname "$0")/.."
node -e 'if (Number(process.versions.node.split(".")[0]) < 26) throw Error("Node 26+ required")'
node scripts/privacyScan.ts
node --test coordination/queue.test.mjs
node coordination/report.mjs demo
npm test
