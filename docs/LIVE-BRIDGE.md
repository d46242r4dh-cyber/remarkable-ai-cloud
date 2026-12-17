# reMarkable AI bridge: live mode

Write a question in any notebook, write **ANSWER** under it, and within about a minute a new
document called "AI reply - p<page> - <topic> - <time>" appears on your tablet with the answer.

## How it works

1. Your laptop checks the tablet over the USB cable every 10 seconds.
2. When a notebook changes and you stop writing for 20 seconds, the laptop downloads it as a PDF.
3. The PDF goes to Google's Gemini AI (free tier), which reads your handwriting, finds new
   ANSWER, LOCK AI and UNLOCK AI commands and writes the answers.
4. The laptop turns each answer into a PDF and uploads it to the tablet as a new document.
   Your notebook itself is never changed.

It uses very little memory on the laptop: no AI runs there.

## One-time setup

1. Install Node.js (the LTS version) from https://nodejs.org. Any version from 22.18 works.
2. Get a free Gemini API key: go to https://aistudio.google.com/apikey, sign in with Google,
   click "Create API key" and copy it. No card is needed.
3. On the tablet: Settings > Storage > turn on **USB web interface**. Connect the USB cable.
4. Download the project: while signed in to GitHub, open
   https://github.com/d46242r4dh-cyber/remarkable-ai-bridge/archive/refs/heads/claude/project-thread-amb1sh.zip
   (after the merge: `.../archive/refs/heads/main.zip`), right-click the ZIP, choose "Extract All".
5. In the extracted folder, double-click `start-bridge.cmd`. The first time, it asks for the key
   (right-click in the window to paste). It then checks the tablet and starts watching.
6. Test it: in any notebook write `2 + 3 x 4`, under it write `ANSWER`, then stop writing. Within about a
   minute, a document called "AI reply - p1 - ..." appears on the tablet.

If Windows shows "Windows protected your PC", click "More info", then "Run anyway" (the file only runs
the commands you can read in it).

## Every day

Connect the tablet, double-click `start-bridge.cmd`, and keep the window open.

Write a command on its own line:

| Write | You get |
|---|---|
| **ANSWER** under a question | the answer first, then the steps and a quick check |
| **ANSWER HINT** | one or two hints, no final result |
| **ANSWER CHECK** under your own working | which steps are right, and where the first mistake is |
| **ANSWER EXPLAIN** | the idea behind the question, explained, then solved |
| **ANSWER TUTOR** | one guiding question and a first step |
| **SEARCH** words | where they appear in this notebook, plus matching pages of the other notebooks read so far |
| **SUMMARIZE** (optionally "SUMMARIZE PAGES 1-4") | a summary of the notes |
| **STUDY GUIDE** | key ideas, definitions, formulas, a worked example, common mistakes |
| **FLASHCARDS** | 8 to 15 question-and-answer cards |
| **PRACTICE EXAM** next to the topics | a practice exam with no answers in it |
| **PRACTICE** | targeted practice on your weak topics (uses the learning memory, if on); key held back |
| **ANSWER KEY** | the answer key of the last practice exam or practice set in that notebook |
| **ANSWER** under "graph y = x^2 - 4" (or any request to draw) | a graph whose points the laptop computes itself, or a diagram: free-body, vectors, circuit, Punnett square, process, table |
| **LOCK AI** | nothing is answered (for tests); anything asked while locked is never answered later |
| **UNLOCK AI** | answering is on again |

- Automatic answers (off by default): `npm run live -- auto on` answers any line ending in "= ?" without
  writing ANSWER. `auto off` turns it off. LOCK AI still blocks it.
- Test the AI key without the tablet: export a page as PDF and run `npm run live -- try page.pdf`.
- From the laptop: `npm run live -- lock`, `npm run live -- unlock`, `npm run live -- status`.
- Learning memory (off by default, kept only on the laptop): `npm run live -- memory on`, `memory show`,
  `memory off`, `memory clear`. When on, the bridge remembers topics and the mistakes ANSWER CHECK finds,
  and uses them to adapt explanations and for PRACTICE. Only those short notes are sent with a request.

At the first start the bridge only watches for **new** writing. To also answer commands already
in your notebooks, run `node src/live/main.ts run --scan-existing`.

## Limits of the free tier

- Google's free tier allows a limited number of requests per day (about 20 for the best Flash
  model, several hundred for Flash-Lite). When the first model's quota is used up the bridge
  switches to the next one automatically. Choose models with `BRIDGE_MODELS=model1,model2`.
- On the free tier Google may use what you send to improve its products, and people may review
  it. Only notebooks that change while the bridge runs are sent. Do not write private
  information in notebooks while the bridge is running.

## Settings

| Setting | Default |
|---|---|
| `GEMINI_API_KEY` | read from the key saved by setup |
| `BRIDGE_MODELS` | `gemini-3-flash-preview,gemini-flash-latest,gemini-2.5-flash` (falls back to any Flash model your key has) |
| `BRIDGE_DATA_DIR` | `%LOCALAPPDATA%\remarkable-ai-bridge\live` |
| `--tablet` | `http://10.11.99.1` |
| `--interval` | 10 seconds |
