// Agent 10 · the functional companion page in a real browser (Chromium through Playwright, when the environment
// provides it; no project dependency is added). Files are served from the repository by request routing: no server,
// no network. Everything on the page is simulated (synthetic bridge).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, existsSync } from 'node:fs';
import { join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const ORIGIN = 'http://agent10.test';
const ALLOWED = ['/prototypes/agent10/', '/design/agent10/'];
const TYPES = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css' };
let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* not available here */ }
const skip = chromium ? false : 'Playwright is not available in this environment';

let browser;
before(async () => { if (chromium) browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function open({ width = 1280, height = 900 } = {}) {
  const page = await browser.newPage({ viewport: { width, height } });
  const problems = [];
  const outside = [];
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    const path = normalize(decodeURIComponent(url.pathname));
    const file = join(REPO, path);
    if (url.origin !== ORIGIN || !ALLOWED.some((p) => path.startsWith(p)) || !existsSync(file)) { outside.push(url.href); return route.fulfill({ status: 404, body: '' }); }
    const ext = path.slice(path.lastIndexOf('.'));
    return route.fulfill({ status: 200, contentType: TYPES[ext] ?? 'application/octet-stream', body: readFileSync(file) });
  });
  await page.goto(`${ORIGIN}/prototypes/agent10/app/index.html`);
  await page.getByRole('heading', { name: 'Waiting for your confirmation' }).waitFor();
  await page.locator('[data-view="d4:held"]').first().waitFor();
  return { page, problems, outside };
}
const calls = (page, m) => page.evaluate((m) => agent10Simulation.sim.calls.filter((c) => c.method === m).length, m);
const firstHeld = (page) => page.locator('[data-view="d4:held"]').first();
const sim = (page, fn, ...args) => page.evaluate(([fn, args]) => agent10Simulation.sim[fn](...args), [fn, args]);
const checkAgain = (page) => page.locator('[data-key="refresh"]').click();

test('loads under its content security policy with no errors and no request outside the page\'s own files', { skip }, async () => {
  const { page, problems, outside } = await open();
  assert.deepEqual(problems, []);
  assert.deepEqual(outside, []);
  await page.getByRole('note').filter({ hasText: 'Simulation.' }).waitFor();
  await page.close();
});

test('every control is a button with an accessible name; simulated actions say so in their name', { skip }, async () => {
  const { page } = await open();
  const names = await page.$$eval('#companion button', (bs) => bs.map((b) => b.textContent.trim()));
  assert.ok(names.length >= 6);
  for (const n of names) assert.ok(n.length > 2, `unnamed control "${n}"`);
  for (const n of names.filter((x) => /Answer this question once|Do not answer|Lock now|Cancel/.test(x))) assert.match(n, /\(simulated\)$/);
  assert.ok(await page.getByRole('button', { name: 'Answer this question once (simulated)' }).isVisible());
  assert.equal(await page.getByRole('button', { name: /Answer this question once/ }).count(), 1, 'the uncertain question offers no confirm control');
  await page.close();
});

test('keyboard: every companion control is reachable with Tab, and Enter confirms; focus stays in the card', { skip }, async () => {
  const { page } = await open();
  const reached = new Set();
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    const k = await page.evaluate(() => document.activeElement?.getAttribute('data-key') ?? document.activeElement?.textContent?.trim());
    if (k) reached.add(k);
  }
  const all = await page.$$eval('#companion button', (bs) => bs.map((b) => b.getAttribute('data-key')));
  for (const k of all) assert.ok(reached.has(k), `not reachable by keyboard: ${k}`);
  const confirm = page.getByRole('button', { name: 'Answer this question once (simulated)' });
  const key = await confirm.getAttribute('data-key');
  await confirm.focus();
  const outline = await confirm.evaluate((b) => getComputedStyle(b).outlineStyle);
  assert.notEqual(outline, 'none', 'focus is visible');
  await page.keyboard.press('Enter');
  await page.locator('[data-view="d4:confirmed"]').waitFor();
  const focused = await page.evaluate(() => document.activeElement.getAttribute('data-key'));
  assert.equal(focused, key.replace(/:d4-confirm$/, ':heading'), 'focus moves to the card heading, not the top of the page');
  await page.close();
});

test('double click and rapid clicks send one confirmation; the card is busy and shows no success until the answer', { skip }, async () => {
  const { page } = await open();
  await page.evaluate(() => { globalThis.rel = agent10Simulation.sim.hold('confirm'); });
  const confirm = page.getByRole('button', { name: 'Answer this question once (simulated)' });
  await confirm.dblclick();
  await confirm.click({ force: true });          // a third click on the now-refusing control
  await checkAgain(page);
  const card = page.locator('article[aria-busy="true"]');
  await card.waitFor();
  assert.equal(await card.getAttribute('data-view'), 'd4:held');
  assert.equal(await page.locator('[data-view="d4:confirmed"]').count(), 0);
  assert.equal(await card.getByRole('button', { name: /Answer this question once/ }).getAttribute('aria-disabled'), 'true');
  await page.evaluate(() => globalThis.rel());
  await page.locator('[data-view="d4:confirmed"]').waitFor();
  assert.equal(await calls(page, 'confirm'), 1);
  assert.match(await page.locator('.live').textContent(), /Confirmed by you/);
  await page.close();
});

test('a question edited on the tablet makes the card stale: nothing can be confirmed until the owner looks again', { skip }, async () => {
  const { page } = await open();
  const ref = await page.evaluate(() => [...agent10Simulation.sim.state.held.keys()][0]);
  await sim(page, 'changeSource', ref);
  await checkAgain(page);
  const stale = page.locator('[data-view="d4:stale"]');
  await stale.waitFor();
  assert.equal(await stale.getByRole('button', { name: /Answer this question once/ }).count(), 0);
  await stale.getByRole('button', { name: 'Show the question again' }).click();
  await page.getByRole('button', { name: 'Answer this question once (simulated)' }).click();
  await page.locator('[data-view="d4:confirmed"]').waitFor();
  const sent = await page.evaluate(() => agent10Simulation.sim.calls.find((c) => c.method === 'confirm').args);
  assert.deepEqual(sent, [ref, 2], 'the confirmation carries the version the owner saw last');
  await page.close();
});

test('backend failure: "not known", only a re-read is offered, and nothing is sent again by itself', { skip }, async () => {
  const { page } = await open();
  await sim(page, 'failNext', 'confirm');
  await page.getByRole('button', { name: 'Answer this question once (simulated)' }).click();
  const unknown = page.locator('[data-view="d4:unknown"]');
  await unknown.waitFor();
  assert.deepEqual(await unknown.locator('button').allTextContents(), ['Check status']);
  const n = await page.evaluate(() => agent10Simulation.sim.calls.length);
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => agent10Simulation.sim.calls.length), n, 'no retry and no polling');
  await unknown.getByRole('button', { name: 'Check status' }).click();
  await page.locator('[data-view="d4:held"]').first().waitFor();
  assert.equal(await calls(page, 'confirm'), 1);
  await page.close();
});

test('disconnection: an alert, a fail-closed lock, and every changing control refuses with its reason', { skip }, async () => {
  const { page } = await open();
  await sim(page, 'disconnect');
  await checkAgain(page);
  await page.getByRole('alert').waitFor();
  assert.match(await page.getByRole('alert').textContent(), /Could not reach the bridge/);
  assert.ok(await page.locator('[data-view="lock:unknown"]').isVisible());
  assert.ok(await page.locator('[data-view="d5:unknown"]').isVisible());
  const confirm = page.getByRole('button', { name: 'Answer this question once (simulated)' });
  assert.equal(await confirm.getAttribute('aria-disabled'), 'true');
  const why = await confirm.getAttribute('aria-describedby');
  assert.equal(await page.locator(`#${why}`).textContent(), 'The bridge is not reachable.');
  const n = await page.evaluate(() => agent10Simulation.sim.calls.length);
  await confirm.click({ force: true });
  await page.waitForTimeout(100);
  assert.equal(await page.evaluate(() => agent10Simulation.sim.calls.length), n, 'a refused control sends nothing');
  await sim(page, 'reconnect');
  await page.getByRole('alert').getByRole('button', { name: 'Check again' }).click();
  await page.locator('[data-view="lock:unlocked"]').waitFor();
  assert.equal(await page.getByRole('alert').count(), 0);
  await page.close();
});

test('cancellation and resource limits: wording from the bridge\'s state; restart only on the owner\'s click', { skip }, async () => {
  const { page } = await open();
  const working = page.locator('article[data-view="request:processing"]');
  await working.getByRole('button', { name: 'Cancel (simulated)' }).click();
  await working.locator('[data-view="cancel:not-sent"]').waitFor();
  const unknown = page.locator('article[data-view="request:delivery-unknown"]');
  await unknown.getByRole('button', { name: 'Cancel (simulated)' }).click();
  await unknown.locator('[data-view="cancel:maybe-sent"]').waitFor();
  assert.equal(await page.locator('article[data-view="request:delivered"] button').count(), 0);
  await sim(page, 'resourceStop', 'below-owner-floor');
  await checkAgain(page);
  await page.locator('[data-view="resource:below-owner-floor"]').waitFor();
  assert.equal(await page.getByRole('heading', { name: 'Notices' }).count(), 1);
  await page.waitForTimeout(300);
  assert.equal(await calls(page, 'ownerRestart'), 0);
  await page.getByRole('button', { name: 'Start again (simulated)' }).click();
  await page.getByText('No resource limit is in effect.').waitFor();
  assert.equal(await calls(page, 'ownerRestart'), 1);
  await page.close();
});

test('suspension: handwriting does not lift it; the PC action does, and "Ready" appears only after the re-read', { skip }, async () => {
  const { page } = await open();
  await sim(page, 'suspend', 'crossed-out', 5);
  await checkAgain(page);
  await page.locator('[data-view="d5:suspended"]').waitFor();
  assert.equal(await sim(page, 'handwrittenUnlock'), 'refused');
  await checkAgain(page);
  await page.locator('[data-view="d5:suspended"]').waitFor();
  await page.evaluate(() => { globalThis.rel = agent10Simulation.sim.hold('suspension'); });
  await page.getByRole('button', { name: 'Unlock on this PC (simulated)' }).last().click();
  await page.waitForTimeout(100);
  assert.equal(await page.locator('[data-view="d5:lifted"]').count(), 0, 'not shown as lifted before the bridge is read again');
  await page.evaluate(() => globalThis.rel());
  await page.locator('[data-view="d5:lifted"]').waitFor();
  await page.close();
});

for (const width of [360, 768, 1280]) {
  test(`layout at ${width} px: no horizontal overflow, text at least 13 px, controls at least 44 px tall`, { skip }, async () => {
    const { page } = await open({ width });
    await sim(page, 'suspend', 'uncertain', 5);
    await sim(page, 'resourceStop', 'below-owner-floor');
    await checkAgain(page);
    await page.locator('[data-view="d5:suspended"]').waitFor();
    const m = await page.evaluate(() => {
      const visible = (e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
      const small = [...document.querySelectorAll('body *')].filter((e) => visible(e) && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
        .filter((e) => parseFloat(getComputedStyle(e).fontSize) < 13).map((e) => e.textContent.trim().slice(0, 30));
      const short = [...document.querySelectorAll('button')].filter(visible).filter((b) => b.getBoundingClientRect().height < 44).map((b) => b.textContent);
      return { overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, small, short };
    });
    assert.equal(m.overflow, 0);
    assert.deepEqual(m.small, []);
    assert.deepEqual(m.short, []);
    await page.close();
  });
}
