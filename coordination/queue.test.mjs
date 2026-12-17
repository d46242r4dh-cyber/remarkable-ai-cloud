import test from 'node:test';
import assert from 'node:assert/strict';
import {project,report,verifyPull} from './queue.mjs';
import {clock,demo,issue,event,claim,saved,submitted,reviewed,h1,h2,h3} from './demo.mjs';

const snapshot = (...issues) => project(issues,clock);
const run = (...events) => snapshot(issue(1,{events}))[0];
test('synthetic queue routes handoffs and separates decisions from triage', () => {
  const rows = snapshot(...demo);
  assert.deepEqual(rows.map(t=>t.state),['done','review','waiting','waiting','ready','decision','working','triage']);
  assert.match(report(rows),/review \| A9 .*comment 502/);
  assert.equal(rows[6].stale,true);
  assert.equal(report(rows),report(snapshot(...demo.toReversed())));
});
test('invalid issue data is not echoed', () => {
  assert.throws(()=>snapshot({number:1,body:'sensitive'}),/^Error: #1 invalid task JSON$/);
  assert.throws(()=>snapshot(issue(1,{paths:['../escape']})),/scope/);
  assert.throws(()=>snapshot(issue(1,{owner:'A12'})),/reviewer/);
});
test('duplicate issue, work key, and PR refused', () => {
  assert.throws(()=>snapshot(issue(1),issue(1)),/duplicate/);
  assert.throws(()=>snapshot(issue(1),issue(2,{key:'mock-1'})),/duplicate/);
  assert.throws(()=>snapshot(demo[1],issue(9,{events:[claim,saved,submitted]})),/duplicate PR/);
});
test('dependency graph includes closed tasks and rejects early work', () => {
  assert.throws(()=>snapshot(issue(1,{needs:[2]})),/missing/);
  assert.throws(()=>snapshot(issue(1,{needs:[2]}),issue(2,{needs:[1]})),/cycle/);
  assert.throws(()=>snapshot(demo[0],issue(2,{needs:[1],events:[event(-21,'claim','C3')]})),/premature/);
  assert.throws(()=>snapshot(issue(1),issue(2,{needs:[1],events:[claim]})),/premature/);
});
test('overlapping reservations and second assignment rejected, including stale locks', () => {
  const active = issue(1,{events:[claim]});
  assert.throws(()=>snapshot(active,issue(2,{paths:['synthetic/other'],events:[claim]})),/conflicting/);
  assert.throws(()=>snapshot(active,issue(2,{owner:'C2',paths:['Synthetic'],events:[claim]})),/conflicting/);
  assert.equal(snapshot(active,issue(2,{owner:'C2',paths:['synthetic/recognition2']}))[1].state,'ready');
  assert.equal(snapshot(demo[6],issue(8,{owner:'C2',paths:['synthetic/fixture']}))[1].state,'waiting');
});
test('only coordinator records claim, only owner saves, time moves forward', () => {
  assert.throws(()=>run(event(-5,'claim','A2')),/actor/);
  assert.throws(()=>run(claim,event(-5,'save','C1',h1)),/actor/);
  assert.throws(()=>run(claim,claim),/chronology/);
  assert.throws(()=>run(event(1,'claim','C3')),/chronology/);
});
test('handoff, tests and independent current review mandatory', () => {
  assert.throws(()=>snapshot(issue(1,{reviewer:'A2'})),/reviewer/);
  assert.throws(()=>run(claim,saved,event(-8,'submit','A2',h1,101,'pending',500)),/evidence/);
  assert.throws(()=>run(claim,saved,submitted,event(-7,'approve','A2',h1)),/actor/);
  assert.throws(()=>run(claim,saved,submitted,event(-7,'approve','A9',h2)),/stale/);
  assert.equal(run(claim,saved,submitted,reviewed).state,'integration');
});
test('changed head requires fresh tests and review, repeated failures stop', () => {
  const events = [claim,saved,submitted,reviewed,event(-6,'withdraw','A2',h1)];
  assert.throws(()=>run(...events,event(-5,'retry','A2',h1)),/unchanged/);
  events.push(event(-5,'retry','A2',h2));
  assert.throws(()=>run(...events,event(-4,'approve','A9',h1)),/transition/);
  events.push(event(-4,'submit','A2',h2,101,'tests-and-privacy-pass',503),event(-3,'changes','A9',h2));
  assert.equal(run(...events).state,'triage');
  assert.throws(()=>run(...events,event(-2,'retry','A2',h3)),/transition/);
});
test('technical failures cannot escalate as owner decisions', () => {
  assert.throws(()=>run(claim,event(-8,'escalate','C3','flaky')),/technical/);
  const request = event(-8,'escalate','C3','cost');
  assert.throws(()=>run(claim,request,event(-7,'resolve','A1',510)),/actor/);
  assert.equal(run(claim,request,event(-7,'resolve','owner',510)).state,'working');
});
test('closed issue alone cannot unblock a dependent', () => {
  assert.throws(()=>snapshot(issue(1,{},'closed')),/closure/);
  assert.throws(()=>run(claim,saved,submitted,reviewed,event(-6,'merged','A1',h1,h2,0)),/approval/);
  assert.throws(()=>run(claim,saved,submitted,reviewed,event(-6,'merged','A1',h1,h2,555)),/closure/);
});
test('GitHub head, changed files, rename source and merge are checked', () => {
  const rows = snapshot(...demo);
  const pr = {number:101,head:{sha:h1},state:'open',draft:false,changed_files:1};
  const files = [{filename:'synthetic/recognition/example.ts'}];
  verifyPull(rows[1],pr,files);
  assert.throws(()=>verifyPull(rows[1],{...pr,head:{sha:h2}},files),/head mismatch/);
  assert.throws(()=>verifyPull(rows[1],pr,[]),/incomplete/);
  assert.throws(()=>verifyPull(rows[1],pr,[{...files[0],previous_filename:'outside/file'}]),/scope/);
  const merged = {number:100,head:{sha:h2},merged:true,merge_commit_sha:h3,base:{ref:'main'},changed_files:1};
  verifyPull(rows[0],merged,[{filename:'synthetic/types/mock.ts'}]);
  assert.throws(()=>verifyPull(rows[0],{...merged,merged:false},files),/merge/);
});
test('only one additional attempt after a documented A5 diagnosis', () => {
  const t = JSON.parse(demo[7].body);
  t.events.push(event(-5,'diagnosed','A5',504),event(-4,'retry','A7',h3),event(-3,'fail','A7',h3));
  assert.equal(snapshot(issue(8,t))[0].state,'triage');
  t.events.push(event(-2,'diagnosed','A5',505));
  assert.throws(()=>snapshot(issue(8,t)),/stop/);
});
test('pilot evidence needs a distinct review on the saved head and cannot unlock production', () => {
  const evidence = event(-8,'evidence','A2',h1,800);
  const verified = event(-7,'verified','A9',h1,801);
  const t = {mode:'pilot',priority:'P0',events:[claim,saved,evidence]};
  assert.equal(snapshot(issue(1,t))[0].state,'checking');
  const finish = e => issue(1,{...t,events:[...t.events,e]},'closed');
  assert.throws(()=>snapshot(finish(event(-7,'verified','A2',h1,801))),/actor/);
  assert.throws(()=>snapshot(finish(event(-7,'verified','A9',h2,801))),/verification/);
  assert.throws(()=>snapshot(finish(event(-7,'verified','A9',h1,800))),/verification/);
  const rows = snapshot(finish(verified),issue(2,{needs:[1],mode:'pilot'}),issue(3,{needs:[1]}));
  assert.deepEqual(rows.map(t=>t.state),['checked','ready','waiting']);
  assert.match(report(rows),/1 pilot checks complete .* 0 merged/);
  assert.throws(()=>snapshot(issue(1,{...t,events:[claim,saved,submitted]})),/pilot cannot/);
  assert.throws(()=>run(claim,saved,evidence),/pilot handoff/);
});
test('pilot revisions clear evidence and enforce bounded retries', () => {
  const events = [claim,saved,event(-8,'evidence','A2',h1,800),event(-7,'changes','A9',h1)];
  const row = snapshot(issue(1,{mode:'pilot',events}))[0];
  assert.equal(row.state,'revise');
  assert.equal(row.evidence,undefined);
});
