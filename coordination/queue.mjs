// A projection of coordinator-maintained issue bodies. No network or write access.
const agent = /^(A([1-9]|10|11)|C[123])$/;
const slug = /^[a-z][a-z0-9-]{1,59}$/;
const sha = /^[a-f0-9]{40}$/;
const scope = /^[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*(?:\/[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*)*$/;
const positive = n => Number.isSafeInteger(n) && n > 0;
const matches = (pattern, value) => typeof value === 'string' && pattern.test(value);
const unique = list => Array.isArray(list) && new Set(list).size === list.length;
const overlap = (a, b) => (a + '/').startsWith(b + '/') || (b + '/').startsWith(a + '/');
const day = 86400000;

function requireThat(ok, reason) {
  if (!ok) throw new Error(reason);
}

// [UTC time, action, logical actor, ...action-specific evidence]
function replay(task, now) {
  const {owner, reviewer, events} = task;
  const heads = new Set();
  let evidence, verification, merge, handoff, state = 'ready', last = 0, failures = 0, head, pr, reason;
  for (const event of events) {
    requireThat(Array.isArray(event), 'bad event');
    const [at, action, who, ...args] = event;
    const time = Date.parse(at);
    requireThat(matches(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/, at) &&
      time > last && time <= now && new Date(time).toISOString() === at.replace('Z', '.000Z'), 'bad chronology');
    last = time;
    const [ref, detail] = args;
    const check = (from, by, count) => requireThat(
      state === from && who === by && args.length === count, 'invalid transition or actor');
    switch (action) {
      case 'claim':
        check('ready', 'C3', 0);
        state = 'working';
        break;
      case 'evidence':
        check('working', owner, 2);
        requireThat(task.mode === 'pilot' && positive(detail) && ref === head && head, 'invalid pilot handoff');
        evidence = detail;
        state = 'checking';
        break;
      case 'verified':
        check('checking', reviewer, 2);
        requireThat(ref === head && positive(detail) && detail !== evidence, 'invalid pilot verification');
        verification = detail;
        state = 'checked';
        break;
      case 'save':
        check('working', owner, 1);
        requireThat(matches(sha, ref) && !heads.has(ref), 'need new checkpoint');
        heads.add(ref);
        head = ref;
        break;
      case 'submit':
        check('working', owner, 4);
        requireThat(!task.mode, 'pilot cannot authorize integration');
        requireThat(head && ref === head && positive(detail) && (!pr || pr === detail)
          && args[2] === 'tests-and-privacy-pass' && positive(args[3]), 'missing evidence');
        handoff = args[3];
        pr = detail;
        state = 'review';
        break;
      case 'fail':
      case 'withdraw':
      case 'changes':
        if (action === 'fail') check('working', owner, 1);
        else if (action === 'withdraw') {
          requireThat(['integration','review','checking'].includes(state), 'no submission');
          check(state, owner, 1);
        } else check(task.mode === 'pilot' ? 'checking' : 'review', reviewer, 1);
        evidence = undefined;
        requireThat(head && ref === head, 'stale failure');
        handoff = undefined;
        state = ++failures >= 2 ? 'triage' : 'revise';
        break;
      case 'diagnosed':
        check('triage', 'A5', 1);
        requireThat(failures === 2 && positive(ref), 'stop after supervised retry');
        state = 'revise';
        break;
      case 'retry':
        check('revise', owner, 1);
        requireThat(matches(sha, ref) && !heads.has(ref), 'unchanged retry');
        heads.add(ref);
        head = ref;
        state = 'working';
        break;
      case 'approve':
        check('review', reviewer, 1);
        requireThat(ref === head, 'stale review');
        state = 'integration';
        break;
      case 'escalate':
        check('working', 'C3', 1);
        requireThat(['safety','cost','scope','contract','physical'].includes(ref), 'technical triage first');
        reason = ref;
        state = 'decision';
        break;
      case 'resolve':
        check('decision', 'owner', 1);
        requireThat(positive(ref), 'decision comment required');
        reason = undefined;
        state = 'working';
        break;
      case 'merged':
        check('integration', 'A1', 3);
        requireThat(ref === head && matches(sha, detail) && positive(args[2]), 'merge SHA and owner approval reference required');
        merge = detail;
        state = 'done';
        break;
      default: throw new Error('unknown event');
    }
  }
  return {state, evidence, verification, head, merge, handoff, pr, reason, last, failures,
    stale: !['ready','done','checked'].includes(state) && now - last >= 2 * day};
}

export function project(issues, now = Date.now()) {
  const tasks = new Map(), keys = new Set(), prs = new Set();
  for (const {number, state, body} of issues) {
    requireThat(positive(number) && !tasks.has(number), 'duplicate or invalid issue');
    try {
      const t = JSON.parse(body);
      requireThat(matches(slug, t.key) && !keys.has(t.key), 'invalid or duplicate work key');
      keys.add(t.key);
      requireThat(matches(agent, t.owner) && matches(agent, t.reviewer) &&
        t.owner !== t.reviewer, 'independent reviewer required');
      requireThat(unique(t.needs) && t.needs.every(positive) && unique(t.paths) &&
        t.paths.length && t.paths.every(p => matches(scope, p)) && Array.isArray(t.events), 'invalid scope or dependencies');
      requireThat(t.mode === undefined || t.mode === 'pilot', 'invalid mode');
      requireThat(t.priority === undefined || matches(/^P[012]$/,t.priority), 'invalid priority');
      const result = replay(t, now);
      requireThat(state === (['done','checked'].includes(result.state) ? 'closed' : 'open'), 'issue closure mismatch');
      if (result.pr) {
        requireThat(!prs.has(result.pr), 'duplicate PR');
        prs.add(result.pr);
      }
      tasks.set(number, {...t, number, ...result});
    } catch (error) {
      // Do not echo arbitrary issue content or parser errors.
      throw new Error('#' + number + ' ' + (error instanceof SyntaxError || error instanceof TypeError ?
        'invalid task JSON' : error.message));
    }
  }

  const seen = new Set(), visiting = new Set();
  function visit(id) {
    if (seen.has(id)) return;
    requireThat(tasks.has(id), 'missing dependency #' + id);
    requireThat(!visiting.has(id), 'dependency cycle #' + id);
    visiting.add(id);
    tasks.get(id).needs.forEach(visit);
    visiting.delete(id);
    seen.add(id);
  }
  tasks.forEach(t => visit(t.number));
  const rows = [...tasks.values()].sort((a,b) => a.number - b.number);
  const active = rows.filter(t => !['ready','done','checked'].includes(t.state));
  for (const t of rows) {
    t.wait = t.needs.filter(id => {
      const predecessor = tasks.get(id);
      return predecessor.state !== 'done' && !(t.mode === 'pilot' && predecessor.state === 'checked');
    });
    if (t.events.length) {
      const start = Date.parse(t.events[0][0]);
      requireThat(!t.wait.length && t.needs.every(id => tasks.get(id).last <= start),
        'premature claim #' + t.number);
    }
    if (['done','checked'].includes(t.state)) continue;
    for (const other of active) {
      if (other === t) continue;
      if (other.owner === t.owner || other.paths.some(a =>
        t.paths.some(b => overlap(a.toLowerCase(), b.toLowerCase())))) {
        requireThat(t.state === 'ready', 'conflicting claims #' + t.number + ' and #' + other.number);
        if (!t.wait.includes(other.number)) t.wait.push(other.number);
      }
    }
    if (t.wait.length) t.state = 'waiting';
  }
  return rows;
}

// Check live review evidence against the PR currently on GitHub.
// Task JSON cannot select an arbitrary repository or command.
export function verifyPull(t, pull, files) {
  const check = (condition, reason) => requireThat(condition, '#' + t.number + ' ' + reason);
  check(pull.number === t.pr && pull.head.sha === t.head, 'PR head mismatch');
  if (t.state === 'done') {
    check(pull.merged && pull.merge_commit_sha === t.merge && pull.base.ref === 'main', 'merge mismatch');
  } else {
    check(pull.state === 'open' && !pull.draft, 'review requires open, ready PR');
  }
  const paths = files.flatMap(f => f.previous_filename ? [f.filename, f.previous_filename] : [f.filename]);
  check(files.length > 0 && files.length === pull.changed_files &&
    files.every(f => f.status !== 'renamed' || f.previous_filename) &&
    paths.every(path => typeof path === 'string' && t.paths.some(p => path === p || path.startsWith(p + '/'))),
    'incomplete or out-of-scope PR files');
}

export function report(rows) {
  const ids = list => list.map(n => '#' + n).join(', ');
  const lines = ['Bridge queue | ' + rows.length + ' tasks | ' +
    rows.filter(t => t.state === 'checked').length + ' pilot checks complete | ' +
    rows.filter(t => t.state === 'done').length + ' merged'];
  for (const t of rows) {
    const next = {ready:'C3 assign', waiting:'wait for ' + ids(t.wait), working:t.head ? t.owner : 'assigned, awaiting evidence',
      checking:t.reviewer, checked:'synthetic only',
      revise:t.owner, review:t.reviewer, integration:'A1 verify + owner merge approval',
      decision:'owner ' + t.reason, triage:'A5 stop and diagnose', done:'closed'}[t.state];
    lines.push(['#' + t.number, t.priority, t.key, t.owner, t.state, next,
      t.evidence && 'evidence ' + t.evidence, t.verification && 'verified ' + t.verification, t.pr && 'PR #' + t.pr,
      t.head && t.head.slice(0,12), t.handoff && 'comment ' + t.handoff, t.stale && 'STALE freeze for C3'].filter(Boolean).join(' | '));
  }
  return lines.join('\n');
}
