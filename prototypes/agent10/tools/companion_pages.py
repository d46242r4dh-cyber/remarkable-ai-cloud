"""Page bodies for the static PC companion prototype (see build-companion.py). Synthetic content only.

Each page function takes ctl(label, kind) and returns a dict with file, area, title, spec, body and optional
status, status_line and subnav ([(name, is_current), ...]).
"""
PAGES = []


def page(fn):
    PAGES.append(fn)
    return fn


# ------------------------------------------------------------------ Help & diagnostics · Setup (section D)
@page
def setup(ctl):
    steps = [
        ('Welcome', 'done', 'The AI Bridge reads notebooks you choose and puts its answers in new documents. It never changes your notes.', ''),
        ('Prepare the connection', 'done', 'You need the USB cable, the tablet awake and unlocked, and the USB web interface turned on in the tablet\'s storage settings.', ''),
        ('Connect with USB', 'done', 'Tablet found over USB.', ''),
        ('Check the tablet is available', 'done', 'Your tablet\'s documents can be listed.', '<p class="muted">This tablet software version has not been tested with the bridge before. You can continue; if a later step does not work, this page will say so.</p>'),
        ('Choose notebooks', 'done', 'You chose 2 notebooks the AI may read. It cannot see the others.', '<p class="muted">On the tablet you created the folder AI Bridge and the notebook AI Control.</p>'),
        ('Privacy', 'done', 'Everything runs on this computer. Your pages are not sent anywhere else. Learning memory is off until you turn it on.', ''),
        ('How the AI is started', 'done', 'Nothing happens until you write ANSWER on its own line under a question.', ''),
        ('How to stop it', 'done', 'Lock the AI on this PC at any time, or write LOCK AI on its own line in a notebook it reads. During an exam lock only this PC can unlock it.', '<p>You tried it: locked at 09:08, unlocked at 09:09 on this PC.</p>'),
        ('Your first question', 'current', 'Waiting for a new page. We look every 15 seconds or longer.', '<p>On the tablet, in one of your chosen notebooks, write: <span class="mono">What is 12 × 3?</span> and below it, on its own line, ANSWER.</p><p class="muted">This part has not yet been tested on a real tablet.</p>'),
        ('Check how it was read', '', 'You will see the question as it was read and can confirm or rewrite it.', ''),
        ('Your first response', '', 'A new document will be sent to the AI Responses folder. We will ask you whether it arrived.', '<p class="muted">Sending to the tablet has not yet been tested on a real tablet.</p>'),
        ('Choose how the AI helps', '', 'Adaptive help is the default. You can change it for each question.', ''),
        ('Learning memory (optional)', '', 'Off by default. Turn it on to get study suggestions based on your past questions.', ''),
        ('If something does not work', '', 'A short list of problems and what to check.', ''),
    ]
    items = []
    for i, (h, st, line, extra) in enumerate(steps, 1):
        cls = ' class="done"' if st == 'done' else ''
        tag = ' <span class="state">Done</span>' if st == 'done' else ' <span class="state">Working</span>' if st == 'current' else ' <span class="state quiet">Not started</span>'
        items.append(f'<li{cls}><h3>{h}{tag}</h3><p>{line}</p>{extra}</li>')
    body = f'''<h1>Set up the AI Bridge</h1>
<div class="meta">Step 9 of 14 · started 09:02 · nothing has been read from your notebooks yet</div>
<h2>Steps</h2>
<ol class="steps">
{chr(10).join(items)}
</ol>
<p>{ctl('Back')}{ctl('Decide later', 'secondary')}{ctl('Stop setup', 'secondary')}</p>

<h2>Other states of this page</h2>
<div class="grid2">
<div class="card"><p><span class="state">Not connected</span></p><p><b>Tablet not connected.</b> Connect it with the USB cable and make sure it is awake. Nothing has been read.</p><p>{ctl('Check again')}</p></div>
<div class="card"><p><span class="state">Locked</span></p><p><b>The AI is locked, so it will not read questions.</b> Unlock it on this PC to continue setup.</p><p>{ctl('Open Security')}</p></div>
<div class="card"><p><span class="state">Not done</span></p><p><b>The tablet answered, but its documents could not be listed.</b> Unlock the tablet screen and check again. The bridge does not retry on its own.</p><p>{ctl('Check again')}</p></div>
<div class="card"><p><span class="state">Needs your attention</span></p><p><b>This tablet version has not been tested with the bridge.</b> You can continue, but some steps may not work.</p><p>{ctl('Continue anyway')}{ctl('Stop setup', 'secondary')}</p></div>
<div class="card"><p><span class="state">Waiting</span></p><p><b>Not enough free memory to read handwriting safely</b> (less than 300 MB free). Close other programs. Nothing will be retried on its own.</p><p>{ctl('Check again')}</p></div>
<div class="card"><p><span class="state">Not done</span></p><p><b>The local AI model is not available</b>, so questions cannot be answered yet. Your setup is saved.</p><p>{ctl('Open Resources')}</p></div>
</div>'''
    return dict(file='setup.html', area='Help & diagnostics', title='Setup', spec='docs/agent10/ONBOARDING-UX.md', body=body,
                status='Ready', status_line='set up in progress · nothing read yet',
                subnav=[('Help', False), ('Setup', True), ('Diagnostics', False), ('Accessibility', False)])


# ------------------------------------------------------------------ Review (section F)
@page
def review(ctl):
    body = f'''<h1>Review</h1>
<div class="meta">How your handwriting was read · 1 question needs your choice · checked 16:05</div>
<h2>Needs your choice</h2>
<div class="card attention">
<p><span class="state">Needs your choice</span> &nbsp;Page 3 · written 16:03 · Smart Maths</p>
<h3>Picture of your writing (shown only on this computer)</h3>
<div class="crop" role="img" aria-label="Simulated handwriting: Simplify, then 1/2x + 1/x">Simplify<br>1/2x + 1/x</div>
<h3>As read</h3>
<table><tr><th>Line</th><th>Text as read</th><th>Read as</th></tr>
<tr><td>1</td><td class="mono">Simplify</td><td>a word</td></tr>
<tr><td>2</td><td class="mono"><span class="unclear">1/2x</span> + 1/x</td><td><b>unclear:</b> where the first fraction ends</td></tr></table>
<h3>Choose what you meant</h3>
<span class="choice"><b>Option 1</b> · (1/2)·x + 1/x · <span class="muted">one half of x, plus one over x</span></span>
<span class="choice selected"><b>Option 2</b> · 1/(2x) + 1/x · <span class="muted">one over two x, plus one over x</span> · <b>chosen (illustration)</b></span>
<span class="choice"><b>Neither</b> · I will rewrite it on the tablet</span>
<p>These readings look similar but mean different things. <b>Nothing is answered until you choose</b>, and choosing here does not answer anything by itself: write ANSWER again on the tablet.</p>
<p>{ctl('Use this reading')}{ctl('Rewrite on the tablet instead', 'secondary')}</p>
</div>

<h2>Read with notes</h2>
<div class="card quiet">
<p><span class="state quiet">Done</span> &nbsp;Page 5 · Smart Physics · answered 10:41</p>
<table><tr><th>Line</th><th>As read</th><th>How it was used</th></tr>
<tr><td>1</td><td class="mono">m = 2.0 kg</td><td>used</td></tr>
<tr><td>2</td><td class="mono"><s>v = 3.0 m/s</s></td><td>crossed out, ignored</td></tr>
<tr><td>3</td><td class="mono">v = 4.0 m/s</td><td>you corrected this; used</td></tr>
<tr><td>4</td><td class="mono">[not read]</td><td>part of the line could not be read; not used</td></tr>
<tr><td>5–9</td><td>[drawing]</td><td>drawing not read; not used</td></tr></table>
</div>

<h2>Other states</h2>
<div class="grid2">
<div class="card quiet"><p><span class="state quiet">Nothing here yet</span></p><p>Nothing to review. Questions that could not be read clearly appear here.</p></div>
<div class="card quiet"><p><span class="state quiet">Expired</span></p><p>Page 2 changed after it was read, so this reading is no longer used. Write ANSWER again if you still want an answer.</p></div>
</div>'''
    return dict(file='review.html', area='Review', title='Review', spec='docs/agent10/RECOGNITION-REVIEW-UX.md', body=body,
                status='Ready', status_line='manual · checked 16:05')


# ------------------------------------------------------------------ Security (section E)
@page
def security(ctl):
    rows = [
        ('Ready', 'Nothing happens until you write ANSWER.', 'Lock AI · Schedule exam lock'),
        ('Locked', 'Locked by you on this PC at 09:10.', 'Unlock…'),
        ('Locked', 'Locked by LOCK AI on page 4 at 09:12.', 'Unlock…'),
        ('Locked · exam', 'Exam lock until 11:30. It can only be ended on this PC.', 'End exam lock…'),
        ('Locked · exam ended', 'The exam time has passed. The AI stays locked until you unlock it here.', 'Unlock…'),
        ('Locked', 'Locked because data was restored on 15 Dec. Nothing will resume on its own.', 'Review and unlock…'),
        ('Locked', 'Status could not be confirmed, so the AI is treated as locked.', 'Check again'),
        ('Locked', 'Unlocking: checking notebooks so earlier ANSWER lines are not answered (3 of 7).', 'Cancel'),
        ('Locked for one notebook', 'Page 5 could not be read, so this notebook is paused.', 'Check again'),
    ]
    tr = '\n'.join(f'<tr><td><b>&#9632; {a}</b></td><td>{b}</td><td>{c}</td></tr>' if not a.startswith('Ready')
                   else f'<tr><td><b>&#9679; {a}</b></td><td>{b}</td><td>{c}</td></tr>' for a, b, c in rows)
    body = f'''<h1>Security</h1>
<div class="meta">AI status, exam lock and what happened to commands · checked 09:14</div>
<div class="card attention">
<p><span class="state">Locked</span> &nbsp;<b>The AI is locked.</b> Locked by you on this PC at 09:10. No notebook is read except AI Control, and nothing is sent.</p>
<p>{ctl('Unlock…')}{ctl('Schedule exam lock…', 'secondary')}</p>
</div>

<h2>Recent commands and what happened</h2>
<table><tr><th>Time</th><th>Where</th><th>What happened</th></tr>
<tr><td>09:12</td><td>page 4</td><td>LOCK AI: the AI was locked. 1 response in progress was cancelled and not sent.</td></tr>
<tr><td>09:13</td><td>page 7</td><td>ANSWER was written while the AI was locked, so it will not be answered, now or later. Write it again after unlocking.</td></tr>
<tr><td>09:13</td><td>page 2 of another notebook</td><td>UNLOCK AI was ignored. It only counts in the AI Control notebook.</td></tr>
<tr><td>09:14</td><td>page 3</td><td>A line might be ANSWER, but it could not be read clearly, so nothing was done.</td></tr>
<tr><td>09:14</td><td>page 6</td><td>Page 6 was missing when the notebook was read, so nothing on it was acted on.</td></tr>
</table>

<h2>Unlock (confirmation, illustration)</h2>
<div class="card">
<h3>Unlock the AI?</h3>
<p>The AI will read your chosen notebooks again. Questions with ANSWER written <b>before now</b> will not be answered. Only new ANSWER lines count.</p>
<p>{ctl('Unlock')}{ctl('Keep locked', 'secondary')}</p>
</div>

<h2>After restoring a backup (proposed; owner policy not yet approved)</h2>
<div class="card dashed">
<p><span class="state">Locked</span> &nbsp;<b>Data was restored.</b> The AI is locked and nothing will resume on its own. Restoring the whole data folder can bring back older settings, so check them before you unlock.</p>
<p>{ctl('Review settings')}{ctl('Unlock again…', 'secondary')}</p>
</div>

<h2>How each status is shown</h2>
<table><tr><th>Headline</th><th>Second line</th><th>Controls (illustration)</th></tr>
{tr}
</table>
<p class="muted">If the status cannot be confirmed, the stricter state is shown. Exam lock can never be ended from the tablet.</p>'''
    return dict(file='security.html', area='Security', title='Security', spec='docs/agent10/ACTIVATION-SECURITY-UX.md', body=body,
                subnav=[('Locks', True), ('Exam lock', False), ('Backup and recovery', False)])


# ------------------------------------------------------------------ Study (section J)
STUDY_SUB = ['Dashboard', 'Flashcards', 'Practice exams', 'Planner']


def study_sub(cur):
    return [(n, n == cur) for n in STUDY_SUB]


@page
def study(ctl):
    body = f'''<h1>Study</h1>
<div class="meta">Estimates from your answers, not grades · learning memory is on · updated 15 Dec, 16:20</div>
<div class="card quiet"><p>These estimates never use how long you took. Each one says how many answers it is based on.</p></div>

<h2>Quadratics · estimate based on 14 answers</h2>
<table><tr><th>Area</th><th>Estimate</th><th>Based on</th><th>Trend</th></tr>
<tr><td>Understanding the idea</td><td><b>Secure</b> (estimate)</td><td>6 of 7 right</td><td>about the same</td></tr>
<tr><td>Using the method</td><td><b>Developing</b></td><td>4 of 7 right</td><td>getting better</td></tr>
<tr><td>Calculating accurately</td><td><b>Needs work</b></td><td>slips in 3 of the last 5</td><td>about the same</td></tr>
<tr><td>Remembering over time</td><td><b>Not sure yet</b></td><td>fewer than 3 answers</td><td>—</td></tr>
<tr><td>Using it in new questions</td><td><b>Not sure yet</b></td><td>fewer than 3 answers</td><td>—</td></tr></table>

<h2>Suggestions (at most 3)</h2>
<div class="card"><h3>Fix a recurring mistake</h3><p class="muted">Why: sign error when moving terms, on page 3 (12 Dec) and page 7 (14 Dec). Happened more than once recently.</p><p>{ctl('Practise this')}{ctl('Skip', 'secondary')}</p></div>
<div class="card"><h3>Practise careful calculation</h3><p class="muted">Why: calculation slips in 3 of the last 5 answers.</p><p>{ctl('Practise this')}{ctl('Skip', 'secondary')}</p></div>
<div class="card"><h3>Answer a few more to get a clearer picture</h3><p class="muted">Why: only 2 answers on remembering over time.</p><p>{ctl('Add to plan')}{ctl('Skip', 'secondary')}</p></div>

<h2>Your pathway</h2>
<table><tr><th>Order</th><th>Step</th><th>Why</th><th>Controls (illustration)</th></tr>
<tr><td>1</td><td>Review before starting again</td><td>last practised 9 days ago</td><td>Skip · Move later</td></tr>
<tr><td>2</td><td>Fill a gap: factorising</td><td>needed before quadratics; needs work</td><td>Skip · Move later</td></tr>
<tr><td>3</td><td>Practise the method, getting harder</td><td>method: developing</td><td>Skip · Move earlier</td></tr>
<tr><td>—</td><td class="muted">Mixed revision (skipped by you on 14 Dec)</td><td class="muted">you can restore it</td><td>Restore</td></tr></table>
<p>{ctl('Undo last change', 'secondary')}{ctl('Reset pathway…', 'secondary')}</p>
<p class="muted">Reset pathway: your answers are kept; only the order of steps is reset.</p>

<h2>Confidence</h2>
<p>You were sure more often than your answers were right: sure on 6, right on 4. <span class="muted">This compares counts; it is not a judgement of you.</span></p>

<h2>Other states</h2>
<div class="grid2">
<div class="card quiet"><p><span class="state quiet">Learning memory is off</span></p><p>No estimates or suggestions are made. Your saved study materials are still available in Materials.</p><p>{ctl('Turn learning memory on…', 'secondary')}</p></div>
<div class="card quiet"><p><span class="state quiet">Not sure yet</span></p><p>Answer a few more questions on a topic to see estimates. Nothing is estimated from fewer than 3 answers.</p></div>
</div>'''
    return dict(file='study.html', area='Study', title='Study dashboard', spec='docs/agent10/ADAPTIVE-LEARNING-UX.md', body=body,
                status='Ready', status_line='manual · checked 16:20', subnav=study_sub('Dashboard'))


# ------------------------------------------------------------------ helpers for UX10.3 section L pages
def other_states(*cards):
    return '<h2>Other states</h2>\n<div class="grid2">\n' + '\n'.join(
        f'<div class="card quiet"><p><span class="state quiet">{s}</span></p><p>{t}</p></div>' for s, t in cards) + '\n</div>'


def table(head, rows):
    h = ''.join(f'<th>{x}</th>' for x in head)
    b = '\n'.join('<tr>' + ''.join(f'<td>{c}</td>' for c in r) + '</tr>' for r in rows)
    return f'<table><tr>{h}</tr>\n{b}</table>'


READY = dict(status='Ready', status_line='manual · checked 14:36')
SEC_SUB = lambda cur: [(n, n == cur) for n in ['Locks', 'Exam lock', 'Backup and recovery']]
PRIV_SUB = lambda cur: [(n, n == cur) for n in ['Overview', 'Learning memory', 'Delete']]
RES_SUB = lambda cur: [(n, n == cur) for n in ['Memory', 'Local model']]
HELP_SUB = lambda cur: [(n, n == cur) for n in ['Help', 'Setup', 'Diagnostics', 'Accessibility']]
ACT_SUB = lambda cur: [(n, n == cur) for n in ['All activity', 'Pending']]
POLICY = '<p class="muted"><b>Proposed rule, waiting for the owner\'s decision:</b> deleting learning memory keeps saved study materials; deleting materials is a separate action.</p>'


@page
def overview(ctl):
    body = f'''<h1>Overview</h1>
<div class="meta">reMarkable AI Bridge · last checked 14:36</div>
<div class="card attention"><p><span class="state">Ready</span> &nbsp;<b>Nothing happens until you write ANSWER.</b> Manual activation · unlocked by you at 08:55.</p>
<p>{ctl('Lock AI')}{ctl('Schedule exam lock…', 'secondary')}</p></div>
<h2>Needs your attention · 2 items</h2>
<div class="card"><p><span class="state">Needs your attention</span> &nbsp;<b>1 response</b> may or may not have arrived: AI · Math · Steps · p3 · 2026-12-15 1432 · waiting since 14:40</p><p>{ctl('Open Delivery')}</p></div>
<div class="card"><p><span class="state">Needs your choice</span> &nbsp;<b>1 question</b> could be read two ways (page 3)</p><p>{ctl('Open Review')}</p></div>
<h2>Today</h2>
{table(['', 'Count'], [['Questions answered', '4'], ['Waiting for free memory', '1 (will start only when you choose)'], ['Not answered', '1 (written while locked)'], ['Study materials saved', '1']])}
<h2>Tablet and computer</h2>
{table(['', 'Now'], [['Tablet', 'Connected over USB · documents listed at 14:35'], ['Free memory', '820 MB · steady'], ['Local AI model', 'Loaded · one model at a time']])}
{other_states(('Nothing here yet', 'No questions yet. Write ANSWER under a question in a notebook the AI may read.'), ('Not connected', 'Tablet not connected. Questions written meanwhile are read when it is connected again, if the AI is unlocked then.'))}'''
    return dict(file='overview.html', area='Overview', title='Overview', spec='docs/agent10/PC-COMPANION-UX10.3.md', body=body, **READY)


@page
def device(ctl):
    body = f'''<h1>Device</h1>
<div class="meta">Tablet connection · checked 14:35</div>
{table(['Check', 'Result', 'What it means'], [
        ['USB connection', '<b>Connected</b>', 'The tablet answers over the USB cable.'],
        ['Document listing', '<b>Works</b>', 'The bridge can see which documents exist. It reads only notebooks you allowed.'],
        ['Tablet software version', '3.x (synthetic example)', '<b>Not tested with the bridge.</b> Steps may fail; the page will say which.'],
        ['Sending documents', '<b>Not yet tested on a real tablet</b>', 'Responses are prepared; whether they arrive is checked with you.'],
        ['Last seen', '14:35', '']])}
<p>{ctl('Check again')}</p>
{other_states(('Not connected', 'Tablet not connected. Connect it with the USB cable and make sure it is awake. Nothing has been read since 13:10.'),
              ('Not done', 'The tablet answered, but its documents could not be listed. Unlock the tablet screen and check again. Nothing is retried on its own.'),
              ('Needs your attention', 'This tablet cannot be used with the bridge: the USB web interface is turned off. Turn it on in the storage settings of the tablet.'))}'''
    return dict(file='device.html', area='Device', title='Device', spec='docs/agent10/PC-COMPANION-UX10.3.md', body=body, **READY)


@page
def notebooks(ctl):
    body = f'''<h1>Notebooks</h1>
<div class="meta">The AI reads only the notebooks ticked here · names are shown only on this computer</div>
{table(['Notebook', 'AI may read', 'Status'], [
        ['AI Control', 'yes (required)', 'Identity confirmed · the only place UNLOCK AI counts'],
        ['Maths homework (synthetic)', 'yes', 'Read at 14:30 · page 3 waiting for your choice'],
        ['Physics notes (synthetic)', 'yes', '<b>Paused:</b> page 5 could not be read, so nothing in this notebook is answered'],
        ['Diary (synthetic)', 'no', 'Never read']])}
<p>{ctl('Change notebooks…')}{ctl('Check paused notebook again', 'secondary')}</p>
<p class="muted">Adding a notebook reads its current pages once so that ANSWER lines already written are not answered.</p>
{other_states(('Nothing here yet', 'No notebooks allowed yet. The AI cannot read anything until you choose at least one.'),
              ('Not done', 'AI Control could not be identified, so UNLOCK AI written by hand will not count. Lock and unlock still work on this computer.'))}'''
    return dict(file='notebooks.html', area='Notebooks', title='Notebooks', spec='docs/agent10/PC-COMPANION-UX10.3.md', body=body, **READY)


@page
def activity(ctl):
    body = f'''<h1>Activity</h1>
<div class="meta">Every request, newest first · times are when it started</div>
{table(['Started', 'Where', 'Stage', 'Outcome'], [
        ['14:32', 'page 3', 'reading · checking · writing · sending', '<b>Check needed</b>: may or may not have arrived'],
        ['14:20', 'page 2', 'reading', '<b>Waiting</b> for free memory · starts only when you choose'],
        ['13:58', 'page 1', 'all done', '<b>Sent</b> 14:01 · AI · Chat · Answer · p1'],
        ['09:13', 'page 7', '—', '<b>Not answered</b>: written while the AI was locked'],
        ['09:11', 'page 4', 'writing', '<b>Not sent</b>: the AI was locked while it was being prepared']])}
<h2>Working now</h2>
<div class="card"><p><span class="state">Working</span> &nbsp;Page 6 · reading handwriting (step 1 of 4) · since 14:36</p><p class="muted">No time estimate is shown until timings have been measured.</p></div>
{other_states(('Nothing here yet', 'No requests yet.'), ('Locked', 'The AI is locked, so no requests are processed. Earlier results stay listed.'))}'''
    return dict(file='activity.html', area='Activity', title='Activity', spec='docs/agent10/PC-COMPANION-UX10.3.md', body=body, subnav=ACT_SUB('All activity'), **READY)


@page
def pending(ctl):
    body = f'''<h1>Pending responses</h1>
<div class="meta">Responses that are not finished, and why</div>
<div class="card"><p><span class="state">Waiting</span> &nbsp;Page 2 · question from 14:20</p><p>Waiting for free memory (240 MB free, 300 MB needed). Nothing has started and nothing will start on its own.</p><p>{ctl('Try now')}{ctl('Cancel this request', 'secondary')}</p></div>
<div class="card"><p><span class="state">Needs your choice</span> &nbsp;Page 3 · question from 16:03</p><p>The question could be read two ways. Nothing is answered until you choose.</p><p>{ctl('Open Review')}</p></div>
<div class="card"><p><span class="state">Ready to send</span> &nbsp;Page 5 · response written 15:10</p><p>The tablet is not connected. It will be sent when the tablet is connected, if the AI is still unlocked then.</p><p>{ctl('Cancel this response', 'secondary')}</p></div>
{other_states(('Nothing here yet', 'Nothing is pending.'), ('Locked', 'Locking cancelled 1 pending response. It was not sent.'))}'''
    return dict(file='pending.html', area='Activity', title='Pending responses', spec='docs/agent10/PC-COMPANION-UX10.3.md', body=body, subnav=ACT_SUB('Pending'), **READY)


@page
def delivery(ctl):
    body = f'''<h1>Delivery</h1>
<div class="meta">What was sent to the tablet · checked 14:40</div>
<div class="card attention"><p><span class="state">Needs your attention</span> &nbsp;<b>We don't know whether this arrived:</b> AI · Math · Steps · p3 · 2026-12-15 1432</p>
<p>Look in the AI Responses folder on your tablet.</p>
<p>{ctl('I can see it')}{ctl("I can't see it — send again (may create a duplicate)", 'secondary')}</p>
<p class="muted">Nothing is sent again unless you choose. Not finding it in a listing is not proof that it did not arrive.</p></div>
<h2>History</h2>
{table(['Document', 'Result', 'When'], [
        ['AI · Chat · Answer · p1 · 2026-12-15 1358', 'Sent', '14:01'],
        ['AI · Math · Hint · p3 · 2026-12-15 1440', 'Sending', 'since 14:41'],
        ['AI · Physics · Solution · p4 · 2026-12-15 0911', 'Not sent: the AI was locked', '09:12'],
        ['AI · Math · Steps · p2 · 2026-12-14 1620', 'Not done: the saved response was damaged and will not be sent', '16:25']])}
{other_states(('Nothing here yet', 'Nothing has been sent yet.'), ('Not connected', 'Sending waits until the tablet is connected.'))}'''
    return dict(file='delivery.html', area='Delivery', title='Delivery', spec='docs/agent10/ACTIVATION-SECURITY-UX.md', body=body, **READY)


@page
def exam(ctl):
    body = f'''<h1>Exam lock</h1>
<div class="meta">Scheduled periods when the AI cannot help · only this computer can end them</div>
<div class="card attention"><p><span class="state">Locked · exam</span> &nbsp;<b>Exam lock until 11:30.</b> No questions are answered. Practice exams and marking guides are not shown until it ends.</p>
<p>{ctl('End exam lock…', 'danger')}</p>
<p class="muted">Handwriting cannot end an exam lock, also after 11:30. The AI then stays locked until you unlock it here.</p></div>
<h2>Schedule (illustration)</h2>
{table(['Date', 'From', 'Until', 'Note'], [['16 Dec', '09:00', '11:30', 'Maths mock'], ['18 Dec', '13:00', '15:00', 'Biology']])}
<p>{ctl('Add exam lock…')}</p>
<h2>End exam lock early (confirmation, illustration)</h2>
<div class="card"><h3>End the exam lock now?</h3><p>The AI stays locked after this. You can unlock it separately.</p><p>{ctl('End exam lock', 'danger')}{ctl('Keep exam lock', 'secondary')}</p></div>
{other_states(('Nothing here yet', 'No exam locks scheduled.'), ('Locked · exam ended', 'The exam time has passed. The AI stays locked until you unlock it on this computer.'))}'''
    return dict(file='exam.html', area='Security', title='Exam lock', spec='docs/agent10/ACTIVATION-SECURITY-UX.md', body=body,
                status='Locked · exam', status_line='until 11:30 · only this PC can end it', subnav=SEC_SUB('Exam lock'))


@page
def backup(ctl):
    body = f'''<h1>Backup and recovery</h1>
<div class="meta">What a restore does · proposed wording, waiting for the owner's decision</div>
<h2>What a restore does</h2>
<div class="card"><h3>Before you restore</h3><p>Restoring the whole data folder can bring back an older unlocked state and older learning memory. After any restore the AI starts locked and nothing resumes on its own.</p></div>
<div class="card dashed"><p><span class="state">Locked</span> &nbsp;<b>Data was restored on 15 Dec.</b> The AI is locked and nothing will resume on its own. Check these before unlocking:</p>
<ul><li>Allowed notebooks (restored list)</li><li>Learning memory (may be older)</li><li>Exam locks (restored schedule)</li><li>Responses that were not finished: they are not sent; ask again if you need them</li></ul>
<p>{ctl('Review settings')}{ctl('Unlock again…', 'secondary')}</p></div>
{other_states(('Not done', 'The restored data could not be read completely, so the AI stays locked. Nothing was sent.'), ('Nothing here yet', 'No restore has been made.'))}'''
    return dict(file='backup.html', area='Security', title='Backup and recovery', spec='docs/agent10/ACTIVATION-SECURITY-UX.md', body=body,
                status='Locked', status_line='after restore · 15 Dec · owner unlock needed', subnav=SEC_SUB('Backup and recovery'))


@page
def flashcards(ctl):
    body = f'''<h1>Flashcards</h1>
<div class="meta">Saved decks · cards and answers are separate documents on the tablet</div>
{table(['Deck', 'Cards', 'Due', 'Last changed'], [['Cell transport', '24', '3 likely to need review by Friday', '15 Dec'], ['Quadratics', '18', 'none due', '12 Dec']])}
<h2>Corrected cards</h2>
<div class="card"><p><b>Cell transport, card 2</b> was corrected on 15 Dec.</p><p>Before: "Diffusion needs energy." · Now: "Diffusion does not need energy from the cell."</p><p class="muted">Your earlier answer to this card is not counted against you.</p></div>
<p>{ctl('Make daily review')}{ctl('Export to tablet', 'secondary')}</p>
{other_states(('Nothing here yet', 'No saved decks. Ask for flashcards with ANSWER, then save them here.'), ('Locked · exam', 'Decks are kept; making new review documents waits until the exam lock ends.'))}'''
    return dict(file='flashcards.html', area='Study', title='Flashcards', spec='docs/agent10/ADAPTIVE-LEARNING-UX.md', body=body, subnav=study_sub('Flashcards'), **READY)


@page
def exams(ctl):
    body = f'''<h1>Practice exams</h1>
<div class="meta">Exams and their marking guides are separate documents</div>
{table(['Exam', 'Questions', 'Marking guide', 'After the exam'], [
        ['Kinematics', '6 (5 checked automatically, 1 needs a person)', '<b>Released</b>', 'Targeted revision: 2 topics'],
        ['Cell transport', '4 (3 automatic, 1 needs a person)', 'Submit your answers first', '—'],
        ['Quadratics mock', '8', 'Available after the exam lock ends', '—']])}
<p class="muted">Questions that need a person are not scored by the AI. Their marking guide lists points to look for.</p>
<h2>After the Kinematics exam</h2>
<div class="card"><p><b>Review a prerequisite first:</b> vectors. <span class="muted">Why: both mistakes used the wrong component of a velocity.</span></p><p>{ctl('Add to plan')}{ctl('Skip', 'secondary')}</p></div>
{other_states(('Nothing here yet', 'No practice exams saved.'), ('Locked · exam', 'Marking guides stay hidden until the exam lock ends.'))}'''
    return dict(file='exams.html', area='Study', title='Practice exams', spec='docs/agent10/ADAPTIVE-LEARNING-UX.md', body=body, subnav=study_sub('Practice exams'), **READY)


@page
def planner(ctl):
    body = f'''<h1>Planner</h1>
<div class="meta">Plans count days, never speed · you can change any item</div>
<h2>Exam countdown · Maths mock on 16 Dec (1 day)</h2>
{table(['Day', 'Plan', 'Why', 'Controls (illustration)'], [
        ['Today', 'Factorising practice (6 questions)', 'needed before quadratics', 'Skip · Move later'],
        ['Today', 'Daily review (6 cards)', '3 cards likely due by Friday', 'Skip'],
        ['16 Dec', 'Exam (exam lock 09:00–11:30)', '', '—']])}
<p>{ctl('Undo last change', 'secondary')}{ctl('Make a weekly plan instead', 'secondary')}</p>
{other_states(('Nothing here yet', 'No plan yet. A plan needs learning memory or a topic list you enter.'), ('Learning memory is off', 'Plans can still be made from topics you choose; no suggestions are added.'))}'''
    return dict(file='planner.html', area='Study', title='Planner', spec='docs/agent10/ADAPTIVE-LEARNING-UX.md', body=body, subnav=study_sub('Planner'), **READY)


@page
def materials(ctl):
    body = f'''<h1>Saved study materials</h1>
<div class="meta">Kept until you delete them · separate from learning memory</div>
{table(['Title', 'Type', 'On tablet'], [
        ['Study · Biology · Guide · Cell transport · 2026-12-15', 'Guide', 'sent'],
        ['Study · Biology · Cards · Cell transport · 2026-12-15', 'Flashcards', 'sent'],
        ['Study · Physics · Exam · Kinematics · 2026-12-15', 'Practice exam', 'sent'],
        ['Study · Physics · Marking guide · Kinematics · 2026-12-15', 'Marking guide', 'released'],
        ['Study · Plan · Week of 2026-12-14', 'Plan', 'not sent']])}
<p>{ctl('Delete selected materials…', 'secondary')}</p>
{POLICY}
{other_states(('Nothing here yet', 'No saved materials.'), ('Not done', 'The list could not be read. Your materials were not changed.'))}'''
    return dict(file='materials.html', area='Materials', title='Saved study materials', spec='docs/agent10/MEMORY-AND-DELETION-UX10.3.md', body=body, **READY)


@page
def privacy(ctl):
    body = f'''<h1>Privacy</h1>
<div class="meta">Everything stays on this computer · what is kept, and how to remove it</div>
{table(['Kind', 'Kept where', 'How long', 'Remove'], [
        ['Your notebooks', 'your tablet', 'yours', 'only you, on the tablet (the bridge never deletes them)'],
        ['Responses on the tablet', 'your tablet', 'yours', 'on the tablet'],
        ['Conversation context', "bridge's storage", 'short, for follow-ups', 'Clear conversation context'],
        ['Records that prevent duplicates', "bridge's storage", 'per retention rule', 'Delete everything'],
        ['Learning memory', "bridge's storage (only when on)", 'until you delete it', 'Learning memory'],
        ['Saved study materials', "bridge's storage and tablet", 'until you delete them', 'Materials']])}
<p>{ctl('Clear conversation context', 'secondary')}{ctl('Delete…', 'secondary')}</p>
<p class="muted">Nothing is sent to other computers or services. Integrations with other applications are turned off.</p>'''
    return dict(file='privacy.html', area='Privacy', title='Privacy', spec='docs/agent10/MEMORY-AND-DELETION-UX10.3.md', body=body, subnav=PRIV_SUB('Overview'), **READY)


@page
def memory(ctl):
    body = f'''<h1>Learning memory</h1>
<div class="meta">Off by default · used only for study estimates and suggestions</div>
<div class="card"><p><span class="state">On</span> &nbsp;Learning memory is on since 10 Dec. It keeps which answers were right or wrong, recurring mistakes and your confidence ratings. It never keeps how long you took.</p>
<p>{ctl('Turn off…', 'secondary')}{ctl('Delete learning memory…', 'secondary')}</p></div>
{POLICY}
<h2>Turning off (confirmation, illustration)</h2>
<div class="card"><h3>Turn off learning memory?</h3><p>New answers will not be recorded. What is already kept stays unless you also delete it.</p><p>{ctl('Turn off and keep')}{ctl('Turn off and delete…', 'secondary')}{ctl('Cancel', 'secondary')}</p></div>
{other_states(('Off', 'Learning memory is off. Turn it on to get study suggestions based on your answers. Nothing is ticked for you.'), ('Locked · exam', 'You can still turn memory off or delete it during an exam lock.'))}'''
    return dict(file='memory.html', area='Privacy', title='Learning memory', spec='docs/agent10/MEMORY-AND-DELETION-UX10.3.md', body=body, subnav=PRIV_SUB('Learning memory'), **READY)


@page
def delete(ctl):
    body = f'''<h1>Delete</h1>
<div class="meta">Each kind is deleted separately · documents on your tablet are never removed by the bridge</div>
<h2>Delete learning memory</h2>
<div class="card"><h3>1 · Confirm: delete learning memory?</h3>
<p>This removes the evidence used for study estimates from the bridge's storage. Saved study materials are kept.</p>
<p>Documents on your tablet are not affected. Copies in backups or other tools you use are not affected. Deleted study data cannot be restored by the bridge.</p>
<p>Type <span class="mono">DELETE</span> to confirm: <span class="typed mono">______</span> <span class="muted">(illustration)</span></p>
<p>{ctl('Delete learning memory', 'danger')}{ctl('Cancel', 'secondary')}</p>
{POLICY}</div>
<div class="card"><h3>2 · Working</h3><p><span class="state">Working</span> &nbsp;Removing learning memory from the bridge's storage…</p></div>
<div class="card"><h3>3a · Done</h3><p><span class="state">Done</span> &nbsp;Learning memory was removed from the bridge's storage. Study estimates now say Not sure yet. Your 5 saved materials were kept.</p></div>
<div class="card attention"><h3>3b · Partly done</h3><p><span class="state">Not done</span> &nbsp;Some learning records could not be removed: 3 of 412. Nothing else changed.</p><p>{ctl('Try again')}{ctl('Show which', 'secondary')}</p></div>
<h2>Delete everything the bridge stores</h2>
<div class="card dashed"><p>Removes learning memory, saved materials, conversation context and the records that prevent duplicate documents. A response whose delivery is uncertain could then be sent again, but only if you ask.</p><p>{ctl('Delete everything…', 'danger')}</p></div>'''
    return dict(file='delete.html', area='Privacy', title='Delete', spec='docs/agent10/MEMORY-AND-DELETION-UX10.3.md', body=body, subnav=PRIV_SUB('Delete'), **READY)


@page
def resources(ctl):
    body = f'''<h1>Resources</h1>
<div class="meta">Free memory on this computer · checked 14:36</div>
<div class="card"><p><span class="state">Ready</span> &nbsp;<b>820 MB free, steady for 30 seconds.</b> Heavy work can start; one task at a time.</p></div>
<h2>Rules</h2>
<ul><li>At least 300 MB free, steady for 30 seconds, before heavy work starts.</li><li>Work stops at once if free memory falls below 300 MB or keeps changing.</li><li>One heavy task and one AI model at a time.</li><li>Nothing is retried on its own after a stop: you choose.</li></ul>
<h2>Waiting and stopped</h2>
{table(['Page', 'State', 'Action (illustration)'], [
        ['page 2', 'Waiting: 240 MB was free at 14:20 (300 MB needed). Nothing started.', 'Try now'],
        ['page 4', 'Stopped at 13:05: free memory fell below 300 MB. Nothing was sent.', 'Try again'],
        ['page 6', 'Working: reading handwriting', '—']])}
<h2>Messages used</h2>
{table(['Situation', 'Message'], [
        ['Recognition unavailable', 'Handwriting recognition could not start because there was not enough free memory. Your question was not read.'],
        ['Model unavailable', 'The local AI model could not be loaded. Explanations cannot be written now. Nothing was sent.'],
        ['Unstable', 'Free memory was changing too much to start safely. Nothing has started.'],
        ['Higher requirement', 'This task needs about 900 MB free; 420 MB is free now.']])}
<p class="muted">Proposal, not approved: a calculation-only answer when the model is not available. It would still need ANSWER, the AI unlocked, the hint and exam rules, and your choice for each request.</p>'''
    return dict(file='resources.html', area='Resources', title='Resources', spec='docs/agent10/RESOURCE-EXPERIENCE.md', body=body, subnav=RES_SUB('Memory'), **READY)


@page
def model(ctl):
    body = f'''<h1>Local model</h1>
<div class="meta">The AI model runs on this computer · one at a time</div>
{table(['Model (synthetic name)', 'State', 'Measured need', 'Authorized by owner'], [
        ['example-model-small', 'Loaded', 'not yet measured', 'yes, 14 Dec'],
        ['example-model-large', 'Not loaded', 'not yet measured', 'no']])}
<p class="muted">300 MB free is the general rule for starting work. It does not show that a model fits: each model needs its own measured requirement and your authorization.</p>
<p>{ctl('Unload model', 'secondary')}</p>
{other_states(('Not done', 'No model is available, so explanations cannot be written. Calculations from the engine are not affected.'), ('Waiting', 'Another heavy task is running. The model will load only after it finishes and you choose to continue.'))}'''
    return dict(file='model.html', area='Resources', title='Local model', spec='docs/agent10/RESOURCE-EXPERIENCE.md', body=body, subnav=RES_SUB('Local model'), **READY)


@page
def help_page(ctl):
    rows = [['My tablet is not found', 'Cable, tablet awake, USB web interface on', 'Device → Check again'],
            ['My question was not picked up', 'ANSWER on its own line, in capitals, below the question, in an allowed notebook, AI unlocked', 'Activity'],
            ['No answer appeared', 'Activity says Working, Waiting, Not done (with the reason) or Check needed', 'Activity'],
            ['The question was read wrongly', 'Rewrite the line and write ANSWER again', 'Review'],
            ['I want everything to stop', 'Lock the AI on this computer; it always works', 'Security'],
            ['The AI is locked after a restore', 'Expected; check settings, then unlock', 'Security → Backup and recovery']]
    body = f'''<h1>Help</h1>
<div class="meta">Common problems and the one thing to check</div>
{table(['Problem', 'Check', 'Where'], rows)}'''
    return dict(file='help.html', area='Help & diagnostics', title='Help', spec='docs/agent10/ONBOARDING-UX.md', body=body, subnav=HELP_SUB('Help'), **READY)


@page
def diagnostics(ctl):
    body = f'''<h1>Diagnostics</h1>
<div class="meta">Plain checks · last run 14:30</div>
{table(['Check', 'Result'], [['Tablet listing', 'Works'], ['AI Control identity', 'Confirmed'], ['Stored status', 'Readable'],
                             ['Request records', 'Readable · 0 damaged'], ['Free memory', '820 MB, steady'], ['Model', 'Loaded']])}
<p>{ctl('Run checks')}{ctl('Copy a report', 'secondary')}</p>
<p class="muted">The report lists check results and versions only. It never includes notebook names, page content or your answers.</p>
{other_states(('Not done', 'Stored status could not be read, so the AI is treated as locked.'), ('Working', 'Running checks: 3 of 6.'))}'''
    return dict(file='diagnostics.html', area='Help & diagnostics', title='Diagnostics', spec='docs/agent10/PC-COMPANION-UX10.3.md', body=body, subnav=HELP_SUB('Diagnostics'), **READY)


@page
def accessibility(ctl):
    body = f'''<h1>Accessibility</h1>
<div class="meta">Settings for this window and for documents sent to the tablet (proposed)</div>
{table(['Setting', 'Options (illustration)', 'Applies to'], [
        ['Text size', 'Standard · Large · Larger', 'this window'],
        ['Line spacing', 'Standard · Wide', 'this window'],
        ['Strong outlines', 'Off · On (thicker borders and focus outline)', 'this window'],
        ['Document text size', 'Standard · Large (proposed renderer option; more pages)', 'tablet documents'],
        ['Writing column', 'Right · Left (for left-handed writing)', 'worksheets and templates'],
        ['Symbols', 'Words only (always on for the tablet)', 'tablet documents']])}
<p class="muted">Nothing in this product moves or flashes, so there is no motion setting. Every state is shown in words, never by colour or symbol alone.</p>'''
    return dict(file='accessibility.html', area='Help & diagnostics', title='Accessibility settings', spec='docs/agent10/ACCESSIBILITY-REVIEW-UX10.3.md', body=body, subnav=HELP_SUB('Accessibility'), **READY)
