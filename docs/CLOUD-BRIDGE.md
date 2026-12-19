# Cloud bridge: AI answers without the laptop

The live bridge (docs/LIVE-BRIDGE.md) needs the laptop on and the tablet plugged in by USB.
The cloud bridge does the same job with no laptop: it runs for free on GitHub's servers and
reaches the tablet through the reMarkable cloud. The tablet only needs Wi-Fi.

Same commands as the live bridge: write a question, then `ANSWER` (or HINT, CHECK, EXPLAIN,
TUTOR), `SEARCH`, `SUMMARIZE`, `STUDY GUIDE`, `FLASHCARDS`, `PRACTICE EXAM`, `ANSWER KEY`,
`LOCK AI` / `UNLOCK AI`.

The reply arrives as a new PDF in the tablet's main folder, named "AI reply" with the page, the
topic and the time. Once your tablet has passed a short test (see "Answers inside the notebook"
below), the reply is a new page right after your question instead.

## How it works

1. You write on the tablet. When it syncs (it does so by itself on Wi-Fi), the notebook goes to
   the reMarkable cloud.
2. A GitHub Actions run reads the changed notebook from the cloud, draws its pages into a PDF
   and sends it to Gemini (free tier), exactly as the live bridge does.
3. The reply is added to your reMarkable account as a PDF, and the tablet downloads it at its
   next sync.

Cost: nothing. reMarkable's free plan syncs every notebook you used in the last 50 days, which
covers the notebook you are writing in. Gemini's free tier and GitHub Actions are free, and no
card is on file, so nothing can be charged.

How fast:
- **Public repository**: the bridge checks the cloud every 20 seconds (and again 6 seconds after
  it sees a change). A reply usually arrives 1 to 3 minutes after you stop writing: most of
  that is the tablet syncing and the AI thinking.
- **Private repository**: nothing runs by itself, because the free plan's 2,000 minutes a month
  would be gone in a few days. "Run workflow" makes one quick check.

Making the repository public shows the code to anyone. Your notes, your keys and your
reMarkable connection are never in the code: keys are GitHub secrets, and the saved connection
is encrypted. The run logs (public in a public repository) never show notebook names,
questions or answers. They do show at what time something was read or answered; the
repository variable `BRIDGE_LOG` = `quiet` leaves only problems and totals in the log.

## One-time setup (about 5 minutes, works from a phone)

1. **Gemini key as a secret.** On github.com open the repository, then Settings, Secrets and
   variables, Actions, New repository secret. Name: `GEMINI_API_KEY`. Value: your key from
   https://aistudio.google.com/apikey.
2. **Pair with the reMarkable cloud.** Open https://my.remarkable.com/device/browser/connect and
   sign in. It shows an 8-letter code (it only works for a few minutes). Then in the repository
   open Actions, "Cloud bridge (no laptop)", Run workflow, choose action `connect`, paste the
   code, and press Run workflow. The run should end with "Connected to the reMarkable cloud".
3. **Tablet**: make sure it is on Wi-Fi and signed in to your reMarkable account (Settings,
   then Account). That's all.

After pairing the bridge starts by itself. It only answers writing that is new after its first
run.

## How it keeps running

In the list of runs (Actions tab) you will see these names:

- **Bridge**: the bridge itself. One run watches your account for almost 6 hours (GitHub's
  limit for a run), then starts the next one, which carries on from the saved state.
- **Check that the bridge is on**: twice an hour GitHub looks whether a bridge run is going.
  If one is, this check ends in a few seconds (its bridge part shows as skipped). If none is,
  it becomes the bridge. This is the safety net when a run ends unexpectedly. GitHub often
  skips these checks, so do not count on them (see Limits to know).
- **Status** and **Pair with reMarkable**: the things you can start by hand (below).

Only one bridge runs at a time, so a question never gets two replies from it.

**Hours.** The bridge is on day and night: each run starts the next one itself, so nothing
depends on GitHub's schedule. It can be limited to some days and hours at the top of the
workflow file (see Settings). The last run of the day then ends at the closing hour and starts
no other, and only the twice-hourly check can start the bridge again in the morning. That is
the weak point: GitHub runs those checks late or not at all, so with hours set the bridge can
come on hours late, and the way to start it then is Run workflow with action `run`. Hours from
7:00 to 22:00 were live for one day (2026-12-18) and taken back for that reason: GitHub ran 5
of about 46 checks that day, and the bridge came on at 8:43 instead of 6:00.

## Everyday use

- Lock and unlock by writing `LOCK AI` / `UNLOCK AI` on the tablet, as with the live bridge.
- Do not run the laptop bridge and the cloud bridge at the same time, or a question can get two replies.
- **A reply does not come?** First look at the tablet: is the Wi-Fi symbol on, and does the
  notebook show as synced? The bridge can only read what has reached the reMarkable cloud.
  Is a run called Bridge going (Actions tab)? If none is, start it: Run workflow with action
  `run`. Then start a status run: Actions, "Cloud bridge (no laptop)", Run workflow, action `status`.
  It does not disturb the bridge. Its log shows when each of the newest notebooks last changed
  in the cloud, whether the bridge has read that version, and what it did with it.
- **A deeper look**: action `check` reads every file of the documents changed in the last three
  days, as the cloud stores them, and prints sizes, checksums and page structure (never a name
  or anything written on a page). It changes nothing. It is for finding out why a tablet will
  not sync or will not show a page.
- **Restart the bridge**: Run workflow with action `run`. The run that is going notices within
  about a minute, saves its state and lets the new one take over. Nothing is lost or answered
  twice.
- **Switch it off**: Settings, Secrets and variables, Actions, Variables, New repository
  variable `CLOUD_BRIDGE` with value `off`, then cancel the Bridge run that is going. Delete the
  variable to switch it back on. If it stays off for more than 7 days GitHub deletes the saved
  connection, and you pair again (setup step 2).
- If you change the `GEMINI_API_KEY` secret, pair again (step 2): the saved connection is
  locked with that key. (Or set a separate secret `BRIDGE_SECRET` before pairing.)
- If the reMarkable account refuses the saved connection (for example after the bridge was
  removed under "Devices" in the account), the Bridge run fails with "Pair again": do setup
  step 2 once more.

## Answers inside the notebook

A reply can be a typed page right after the page you asked on, so that you do not have to
leave the notebook. This stays off until your tablet has shown that it opens the pages the
bridge writes, because the pages an earlier version wrote could not be opened ("Unable to view
page"). The test takes about two minutes:

1. On the tablet, make a new notebook and name it `Bridge test`.
2. Keep Wi-Fi on and wait a minute or two. Six pages appear after your first page, marked A to
   F. Each is written a little differently.
3. Draw a tick on every page you can read. Page E has no typed text: it shows the words PAGE E
   drawn with a pen. Leave a page that says "Unable to view page" as it is.

The bridge sees the ticks at the tablet's next sync. Ink on a page proves that the tablet
opened that page and could save it again. Page B is written exactly as a reply is, and page D
is a long reply with maths signs. Once both carry a tick, replies go into the notebook they
were asked in from then on. The bridge's log says so, and action `status` shows where the test
stands.

- A reply with a graph or a figure still comes as a PDF, and so does a reply whose page could
  not be added for any reason.
- The bridge never reads or answers a notebook named `Bridge test` (capital letters, spaces
  and digits in the name do not matter). Delete it when the test is done.
- To go back to PDFs for every reply, set the repository variable `BRIDGE_REPLY` to `pdf`.

## Settings

At the top of `.github/workflows/cloud-bridge.yml`:

- `ACTIVE_DAYS`, `ACTIVE_FROM`, `ACTIVE_TO`: when the bridge keeps itself running. Now
  `ACTIVE_DAYS` is empty, which means day and night (the other two are then not used). With
  `'1234567'`, `'6'` and `'22'` it would be on every day from 6:00 until 22:00; days are
  1 = Monday to 7 = Sunday, so `'12345'` would be Monday to Friday. Outside the hours "Run
  workflow" with action `run` still starts it for one run of almost 6 hours. Read Hours above
  before setting them: the start in the morning is then not dependable.
- `UTC_OFFSET`: your local time as hours from UTC (`'-7'` is seven hours behind UTC). Used for the active
  hours and for the time in reply titles.
- `RUN_MINUTES`: how long one run watches (340).

As repository variables (Settings, Secrets and variables, Actions, Variables):

- `BRIDGE_LOG` = `quiet`: see above.
- `BRIDGE_TZ` (for example `America/Toronto`): a named time zone for reply titles, instead of
  `UTC_OFFSET`.
- `BRIDGE_MODELS`: a comma-separated list of Gemini models to use instead of the built-in list.
- `BRIDGE_REPLY` = `pdf`: every reply is a separate PDF, and the notebook named `Bridge test`
  is left alone. `notebook`: replies go into notebooks without waiting for the test (only when
  you have seen the test pages open on the tablet yourself). Not set: replies go into notebooks
  once the test is passed.

## Limits to know

- Unofficial access: reMarkable has no public API. The bridge uses rmapi-js, an open-source
  library that talks to the cloud the way reMarkable's own apps do. If reMarkable changes its
  cloud, the bridge can stop until the library is updated (the laptop bridge keeps working).
- GitHub's rules: GitHub Actions is free for public repositories, but its terms say the free
  machines are meant for building and testing a repository's software, not for running a
  service around the clock. Small always-on jobs like this one are common, and GitHub may still
  decide to switch the workflow off. Limiting the hours with `ACTIVE_DAYS` makes the use
  smaller, at the price of a start in the morning that cannot be counted on (next point). If
  GitHub ever stops it, the same code can run on any computer that stays on
  (`src/cloud/main.ts` lists its settings at the top).
- GitHub's schedule cannot be counted on: the twice-hourly check often comes late or not at
  all (5 of about 46 ran on 2026-12-18, and others report the same in 2026), and after
  the workflow file changes it can take hours before the checks start again. Day and night the
  bridge does not need the schedule. If a Bridge run ever ends with an error and none follows,
  Run workflow with action `run` starts it at once.
- GitHub pauses scheduled runs in a repository with no changes for 60 days; pressing
  "Enable workflow" on the Actions page turns them back on.
- Notebooks not opened for 50 days stop syncing on the free plan, so they are not read. The
  tablet shows a "not syncing" notice on those; it does not affect the notebook you write in.
- Gemini's free tier allows a limited number of requests a day. When it is used up the bridge
  waits and tries again, so a reply can be late.
- Typed text (keyboard) is not read yet, only handwriting.
- A reply typed onto a new page inside the notebook was first tried on 2026-12-17: the tablet
  (software 3.30) could not open the page the cloud library wrote ("Unable to view page"),
  although the library itself and a second reader read it back without a problem. Compared
  byte for byte with pages the tablet writes, that page differed in its writer number (the
  library used 223; tablets number the writers of a page 1, 2, 3) and in the text counts of
  the page (left at 0). The likely cause is the writer number: a number of 128 or more takes
  a second byte if the tablet reads it as a variable-length number. Pages are now written
  under writer number 1 with the counts filled in, and the test above shows on your own
  tablet whether that is enough, before any reply goes into a notebook.
- The action `repair` removes the pages of that first try: it marks deleted, the way the
  tablet does, every page that the bridge wrote alone under a writer number of 128 or more and
  that holds only typed text. Handwriting, pages anyone else wrote on, and pages written the
  new way are never touched.
