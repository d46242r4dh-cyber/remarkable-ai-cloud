// Agent 10 functional interface component.
// Agent 10 · demonstration page bootstrap: the companion over the SYNTHETIC bridge. Nothing here reaches the
// application, a tablet or a model. The simulation panel changes the synthetic bridge only; press "Check again" in the
// companion to read it (the companion never re-reads or retries on its own).
import { createCompanionModel } from './companion-model.mjs';
import { createSyntheticBridge } from './adapters/synthetic.mjs';
import { mountCompanion } from './view.mjs';

const sim = createSyntheticBridge({ ttlMs: 15 * 60_000 });
const model = createCompanionModel({ port: sim.port });
mountCompanion(document.getElementById('companion'), model);
// Expiry is re-evaluated from the clock locally (no call to the bridge).
setInterval(() => model.tick(), 15_000);
model.refresh();

const MUTATING = ['pcLock', 'pcUnlock', 'confirm', 'decline', 'pcLiftSuspension', 'cancel', 'ownerRestart'];
let releases = [];
const log = document.getElementById('sim-log');
const say = (t) => { log.textContent = t; };
const firstHeld = () => [...sim.state.held.keys()][0];

const ACTIONS = {
  'fail-next': () => { for (const m of MUTATING) sim.failNext(m); say('The bridge will fail the next action of each kind.'); },
  'hold': () => { releases.push(...MUTATING.map((m) => sim.hold(m))); say('The bridge holds its answers until you release them.'); },
  'release': () => { for (const r of releases) r(); releases = []; say('Held answers released.'); },
  'disconnect': () => { sim.disconnect(); say('Bridge disconnected.'); },
  'reconnect': () => { sim.reconnect(); say('Bridge reconnected.'); },
  'change-source': () => { const r = firstHeld(); if (r) { sim.changeSource(r); say('The first waiting question was edited on the tablet.'); } else say('Nothing is waiting.'); },
  'expire': () => { const r = firstHeld(); if (r) { sim.expire(r); model.tick(); say('The first waiting question reached its time limit.'); } else say('Nothing is waiting.'); },
  'new-held': () => { sim.addHeld({ page: 7, question: ['Simplify 3(x + 2) - x'] }); say('A new question is waiting for confirmation.'); },
  'suspend': () => { sim.suspend('uncertain', 5); say('An unclear LOCK AI was written on page 5.'); },
  'handwritten-unlock': () => { say(`Handwritten UNLOCK AI: ${sim.handwrittenUnlock()}. It never lifts a suspension.`); },
  'resource-stop': () => { sim.resourceStop('below-owner-floor'); say('Free memory fell below the safe level.'); },
};
for (const b of document.querySelectorAll('[data-sim]')) b.addEventListener('click', () => ACTIONS[b.dataset.sim]?.());

// For the browser tests only: the page is a simulation, so exposing it reveals nothing.
globalThis.agent10Simulation = { sim, model };
