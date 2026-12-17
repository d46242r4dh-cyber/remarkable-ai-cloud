import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {demo, clock} from './demo.mjs';
import {project, report, verifyPull} from './queue.mjs';

function readApi(endpoint, filter) {
  const path = 'repos/d46242r4dh-cyber/remarkable-ai-bridge/' + endpoint;
  // One JSON object per line, including on older gh versions without --slurp.
  const data = execFileSync('gh', ['api','--hostname','github.com','--paginate',path,'--jq',filter],
    {encoding:'utf8', stdio:['ignore','pipe','ignore'], timeout:30000}).trim();
  return data ? data.split('\n').map(line => JSON.parse(line)) : [];
}

function github() {
  const issues = readApi('issues?state=all&per_page=100',
    '.[] | select(.pull_request == null and (.title | startswith("[bridge] "))) | {number,state,body}');
  const rows = project(issues);
  for (const t of rows.filter(row => row.evidence)) {
    const ids = readApi('issues/' + t.number + '/comments?per_page=100', '.[] | .id');
    if (!ids.includes(t.evidence) || (t.verification && !ids.includes(t.verification))) {
      throw new Error('#' + t.number + ' missing pilot evidence');
    }
  }
  for (const t of rows.filter(row => row.handoff)) {
    const url = 'pulls/' + t.pr;
    const [pull] = readApi(url, '{number,head:{sha:.head.sha},base:{ref:.base.ref},state,draft,merged,merge_commit_sha,changed_files}');
    const files = readApi(url + '/files?per_page=100', '.[] | {status,filename,previous_filename}');
    verifyPull(t, pull, files);
  }
  return rows;
}

const mode = process.argv[2];
try {
  let rows;
  if (mode === 'demo') rows = project(demo, clock);
  else if (mode === 'github') rows = github();
  else if (mode === 'stdin') rows = project(JSON.parse(readFileSync(0,'utf8')));
  else throw new Error('Use demo, github or stdin');
  console.log(mode === 'demo' ? 'SYNTHETIC' : 'Advisory snapshot');
  console.log(report(rows));
} catch (error) {
  console.error('No valid report. Freeze new claims.',
    error instanceof SyntaxError || error.code || error.status !== undefined ? 'Check input and access.' : error.message);
  process.exitCode = 1;
}
