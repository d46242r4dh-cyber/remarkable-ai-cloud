# Cloud bridge: AI answers without the laptop

The live bridge (docs/LIVE-BRIDGE.md) needs the laptop on and the tablet plugged in by USB.
The cloud bridge does the same job with no laptop: it runs for free on GitHub's servers and
reaches the tablet through the reMarkable cloud. The tablet only needs Wi-Fi.

Same commands as the live bridge: write a question, then `ANSWER` (or HINT, CHECK, EXPLAIN,
TUTOR), `SEARCH`, `SUMMARIZE`, `STUDY GUIDE`, `FLASHCARDS`, `PRACTICE EXAM`, `ANSWER KEY`,
`LOCK AI` / `UNLOCK AI`.

The reply appears inside the same notebook, as a typed page right after the page with your
question. A reply with a graph or figure cannot be typed, so it arrives as a new PDF in the
tablet's main folder instead (also the fallback if writing into the notebook fails). To always
get PDFs, set the repository variable `BRIDGE_REPLY` to `pdf`.

## How it works

1. You write on the tablet. When it syncs (it does so by itself on Wi-Fi), the notebook goes to
   the reMarkable cloud.
2. A GitHub Actions run reads the changed notebook from the cloud, draws its pages into a PDF
   and sends it to Gemini (free tier), exactly as the live bridge does.
3. The reply is added to the notebook in your reMarkable account (or as a PDF), and the tablet
   downloads it at its next sync.

Cost: nothing. reMarkable's free plan syncs every notebook you used in the last 50 days, which
covers the notebook you are writing in. Gemini's free tier and GitHub Actions are free, and no
card is on file, so nothing can be charged.

How fast:
- **Public repository**: GitHub Actions is unlimited, so the bridge checks every 30 seconds.
  A reply usually arrives 1 to 3 minutes after you stop writing (tablet sync + AI time).
- **Private repository**: off by default. With the repository variable `CLOUD_BRIDGE` set to
  `on` it checks once an hour (the free plan has about 2,000 minutes a month), so a reply can
  take up to an hour.

Making the repository public shows the code to anyone. Your notes, your keys and your
reMarkable connection are never in the code: keys are GitHub secrets, and the saved connection
is encrypted. The run logs (which are public in a public repository) never show notebook
names, questions or answers.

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

The bridge then starts by itself (every 20 minutes GitHub starts a run if none is going). It
only answers writing that is new after its first run.

## Everyday use, and stopping it

- Lock and unlock by writing `LOCK AI` / `UNLOCK AI` on the tablet, as with the live bridge.
- To switch the cloud bridge off: Settings, Secrets and variables, Actions, Variables, New
  repository variable `CLOUD_BRIDGE` with value `off`. Delete it to switch back on.
- Do not run the laptop bridge and the cloud bridge at the same time, or a question can get two replies.
- Optional variable `BRIDGE_TZ` (for example `Europe/London` or `America/Toronto`) makes the
  time in reply titles your local time.
- If you change the `GEMINI_API_KEY` secret, pair again (step 2): the saved connection is
  locked with that key. (Or set a separate secret `BRIDGE_SECRET` before pairing.)
- GitHub pauses scheduled runs in a repository with no activity for 60 days; pressing
  "Enable workflow" on the Actions page turns it back on.

## Limits to know

- Unofficial access: reMarkable has no public API. The bridge uses rmapi-js, an open-source
  library that talks to the cloud the way reMarkable's own apps do. If reMarkable changes its
  cloud, the bridge can stop until the library is updated (the laptop bridge keeps working).
- Notebooks not opened for 50 days stop syncing on the free plan, so they are not read.
- Typed text (keyboard) is not read yet, only handwriting.
