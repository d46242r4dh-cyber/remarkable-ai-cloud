// Live bridge entry point.
//
//   node src/live/main.ts setup      save your free Gemini API key (asked once)
//   node src/live/main.ts check      check the tablet connection and the key
//   node src/live/main.ts            run: watch the tablet and answer (Ctrl+C to stop)
//   node src/live/main.ts lock       turn answering off from the PC (exams)
//   node src/live/main.ts unlock     turn it back on
//   node src/live/main.ts status     show lock state and recent replies
//   node src/live/main.ts memory on|off|clear|show   optional learning memory (off by default)
//   node src/live/main.ts auto on|off   answer lines ending in "= ?" without writing ANSWER (off by default)
//   node src/live/main.ts try notebook.pdf   test the AI on an exported PDF, without the tablet
//
// Options: --scan-existing (also answer commands already on the tablet at the first start),
//          --tablet http://10.11.99.1, --interval 10 (seconds between checks).
import { createInterface } from 'node:readline/promises';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createTabletClient, DEFAULT_BASE_URL } from './usb.ts';
import { createGeminiReader, DEFAULT_MODELS } from './reader.ts';
import { StateFile, defaultDataDir } from './state.ts';
import { LiveBridge } from './loop.ts';
import { renderReply } from './render.ts';

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const opt = (name: string) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
const command = args.find((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1]!.startsWith('--') && ['tablet', 'interval'].includes(args[i - 1]!.slice(2)))) ?? 'run';

const store = new StateFile(defaultDataDir());
const keyFile = join(store.dir, 'gemini-key.txt');
const time = () => new Date().toLocaleTimeString();
const log = (l: string) => console.log(`[${time()}] ${l}`);

function apiKey(): string {
  if (process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY.trim();
  if (existsSync(keyFile)) return readFileSync(keyFile, 'utf8').trim();
  return '';
}
const models = () => (process.env.BRIDGE_MODELS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const tablet = () => createTabletClient({ baseUrl: opt('tablet') ?? DEFAULT_BASE_URL });

async function main(): Promise<number> {
  switch (command) {
    case 'setup': {
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      console.log('Get a free key at https://aistudio.google.com/apikey (sign in with Google, "Create API key").');
      const key = (await rl.question('Paste your Gemini API key here: ')).trim();
      rl.close();
      if (key.length < 20) { console.log('That does not look like a key. Nothing saved.'); return 1; }
      writeFileSync(keyFile, key, { mode: 0o600 });
      console.log(`Saved. Next: connect the tablet by USB and run "npm run live -- check".`);
      return 0;
    }
    case 'check': {
      let ok = true;
      try {
        const all = await tablet().listAll();
        console.log(`Tablet: OK, ${all.filter((e) => e.kind === 'notebook').length} notebooks found.`);
      } catch (e) { ok = false; console.log(`Tablet: NOT reachable. ${(e as Error).message}`); }
      console.log(apiKey() ? 'AI key: saved.' : 'AI key: missing. Run "npm run live -- setup".');
      return ok && apiKey() ? 0 : 1;
    }
    case 'lock': case 'unlock': {
      const b = new LiveBridge({ tablet: tablet(), reader: { name: 'none', read: async () => [] }, store });
      b.setLocked(command === 'lock');
      console.log(command === 'lock' ? 'AI locked: nothing will be answered until you unlock it.' : 'AI unlocked.');
      return 0;
    }
    case 'try': {
      // Reads a notebook PDF from disk and writes the replies next to it: tests the AI key without the tablet.
      const file = args[args.indexOf('try') + 1];
      if (!file || !existsSync(file)) { console.log('Usage: npm run live -- try <exported notebook.pdf>'); return 1; }
      const reader = createGeminiReader({ apiKey: apiKey(), models: models().length ? models() : DEFAULT_MODELS });
      const found = await reader.read(new Uint8Array(readFileSync(file)), [], { onIndex: (pages) => console.log(`Indexed ${pages.length} page(s).`) });
      if (found.length === 0) console.log('No commands found. Write a question with ANSWER under it, export the page as PDF, and try again.');
      const now = new Date();
      found.forEach((cmd, i) => {
        const out = `${file.replace(/\.pdf$/i, '')}.reply-${i + 1}.pdf`;
        if (cmd.kind === 'LOCK_AI' || cmd.kind === 'UNLOCK_AI' || cmd.kind === 'ANSWER_KEY') { console.log(`p${cmd.page}: ${cmd.kind}`); return; }
        writeFileSync(out, renderReply(cmd, `try-${i}`, now, reader.name));
        console.log(`p${cmd.page}: ${cmd.kind}${cmd.mode ? ` ${cmd.mode}` : ''} "${cmd.question.slice(0, 60)}" -> ${out}`);
      });
      return 0;
    }
    case 'auto': {
      const sub = args[args.indexOf('auto') + 1];
      const b = new LiveBridge({ tablet: tablet(), reader: { name: 'none', read: async () => [] }, store, log });
      if (sub === 'on' || sub === 'off') b.setAutoEquals(sub === 'on');
      console.log(`Automatic "= ?" answers are ${b.snapshot().autoEquals ? 'ON' : 'OFF'}.${sub ? '' : ' Use "auto on" or "auto off".'}`);
      return 0;
    }
    case 'memory': {
      const sub = args[args.indexOf('memory') + 1] ?? 'show';
      const b = new LiveBridge({ tablet: tablet(), reader: { name: 'none', read: async () => [] }, store, log });
      if (sub === 'on') { b.setMemory(true); console.log('Learning memory is ON. It is kept only on this laptop.'); return 0; }
      if (sub === 'off') { b.setMemory(false); console.log('Learning memory is OFF (what it learned is kept; "memory clear" deletes it).'); return 0; }
      if (sub === 'clear') { b.setMemory(b.snapshot().memory.enabled, true); console.log('Learning memory deleted.'); return 0; }
      const m = b.snapshot().memory;
      console.log(`Learning memory is ${m.enabled ? 'ON' : 'OFF'}.`);
      for (const [name, t] of Object.entries(m.topics)) console.log(`  ${name}: asked ${t.asked}, checks ${t.checks}${t.mistakes.length ? `, mistakes: ${t.mistakes.join('; ')}` : ''}`);
      return 0;
    }
    case 'status': {
      const s = store.load();
      console.log(`AI is ${s.locked ? 'LOCKED' : 'on'}. Replies waiting to upload: ${s.pending.length}.`);
      const recent = Object.values(s.handled).flat().sort((a, b) => b.at.localeCompare(a.at)).slice(0, 10);
      for (const r of recent) console.log(`  ${r.at}  p${r.page}  ${r.kind}  ${r.outcome}${r.question ? `  "${r.question.slice(0, 60)}"` : ''}`);
      return 0;
    }
    case 'run': {
      const reader = createGeminiReader({ apiKey: apiKey(), models: models().length ? models() : DEFAULT_MODELS });
      const bridge = new LiveBridge({ tablet: tablet(), reader, store, log, scanExisting: flag('scan-existing') });
      const intervalMs = Math.max(5, Number(opt('interval') ?? 10)) * 1000;
      const ctl = new AbortController();
      process.on('SIGINT', () => { log('Stopping...'); ctl.abort(); });
      log(`reMarkable AI bridge running. AI is ${bridge.locked ? 'LOCKED' : 'on'}. Write a question, then ANSWER under it. Ctrl+C to stop.`);
      let offline = false;
      while (!ctl.signal.aborted) {
        try {
          await bridge.pass(ctl.signal);
          if (offline) { log('Tablet connected again.'); offline = false; }
        } catch (e) {
          if (ctl.signal.aborted) break;
          if (!offline) log(`Waiting for the tablet: ${(e as Error).message}`);
          offline = true;
        }
        await new Promise((r) => { const t = setTimeout(r, intervalMs); ctl.signal.addEventListener('abort', () => { clearTimeout(t); r(null); }, { once: true }); });
      }
      return 0;
    }
    default:
      console.log(`Unknown command "${command}". Use: setup, check, run, lock, unlock, status, memory, auto, try.`);
      return 1;
  }
}

process.exitCode = await main().catch((e) => { console.error((e as Error).message); return 1; });
