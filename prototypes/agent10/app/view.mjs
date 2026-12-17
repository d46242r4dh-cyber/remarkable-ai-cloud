// Agent 10 functional interface component.
// Agent 10 · PC companion DOM view. Plain DOM, no framework, no inline handlers, no network of its own: it renders
// model snapshots (companion-model.mjs) and sends every control to model.perform(). Accessibility rules:
//   - every control is a native <button type="button"> whose accessible name is its visible text; a control that would
//     reach a simulated bridge says "(simulated)" in its name, one that reaches the application says nothing extra;
//   - an unavailable control is aria-disabled (it keeps focus and its place in the tab order) and names its reason
//     through aria-describedby; a click on it does nothing;
//   - each card is an <article> named by its heading; a card waiting for the bridge has aria-busy="true";
//   - outcomes are announced once in a polite live region; the unreachable banner is an alert;
//   - focus is kept on re-render by a stable key; when the focused control disappears (an outcome replaced it), focus
//     moves to that card's heading, never to the top of the page.

const KIND_SUFFIX = { simulated: ' (simulated)' };
const idFor = (key) => `a10-${key.replace(/[^A-Za-z0-9_-]/g, '-')}`;

function el(doc, tag, attrs = {}, ...children) {
  const e = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'text') e.textContent = v; else e.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children.flat(Infinity)) if (c) e.append(c);
  return e;
}

export function mountCompanion(root, model, { doc = root.ownerDocument, now = () => new Date() } = {}) {
  const live = el(doc, 'div', { class: 'live', 'aria-live': 'polite', 'aria-atomic': 'true' });
  const body = el(doc, 'div', { class: 'companion-body' });
  root.replaceChildren(live, body);
  const lastIds = new Map();
  let firstRender = true;
  let pendingFocus = null;

  function button(a, key, ctx) {
    const describedBy = a.disabled && a.reason ? `${idFor(key)}-why` : null;
    const b = el(doc, 'button', {
      type: 'button', class: `ctl ${a.style ?? 'secondary'}`, 'data-key': key, 'data-effect': a.effect,
      'aria-disabled': a.disabled ? 'true' : null, 'aria-describedby': describedBy,
    }, a.label + (KIND_SUFFIX[a.kind] ?? ''));
    b.addEventListener('click', () => {
      if (b.getAttribute('aria-disabled') === 'true') return;
      pendingFocus = key;
      model.perform(a.effect, ctx).catch(() => {}).finally(() => { if (pendingFocus === key) pendingFocus = null; });
    });
    const why = describedBy ? el(doc, 'span', { id: describedBy, class: 'why' }, a.reason) : null;
    return [b, why];
  }

  function card(view, key, ctx = {}, { busy = false, headingLevel = 'h3' } = {}) {
    if (!view) return null;
    const hid = `${idFor(key)}-h`;
    const title = view.title || view.cls;
    const head = el(doc, headingLevel, { id: hid, tabindex: '-1', 'data-key': `${key}:heading` },
      view.marker ? el(doc, 'span', { class: 'state', 'aria-hidden': 'true' }, view.marker) : null,
      el(doc, 'span', { class: 'state-text' }, title));
    const lines = view.lines.map((l) => el(doc, 'p', {}, l));
    const actions = view.actions.length ? el(doc, 'div', { class: 'actions' }, view.actions.map((a) => button(a, `${key}:${a.effect}`, ctx))) : null;
    const note = view.source === 'requirement' ? el(doc, 'p', { class: 'meta' }, 'Approved owner decision; the application does not provide it yet.') : null;
    return el(doc, 'article', { class: `card cls-${view.cls.replace(/\s+/g, '-').toLowerCase()}`, 'aria-labelledby': hid, 'aria-busy': busy ? 'true' : null, 'data-view': view.id, 'data-key': key },
      head, lines, actions, note);
  }

  function announce(snapshot) {
    const items = [];
    if (snapshot.lock?.view) items.push(['lock', snapshot.lock.view]);
    if (snapshot.suspension?.view) items.push(['d5', snapshot.suspension.view]);
    for (const h of snapshot.held ?? []) items.push([`d4:${h.ref}`, h.view]);
    for (const r of snapshot.requests ?? []) if (r.result) items.push([`req:${r.ref}:result`, r.result]);
    if (snapshot.resource?.view) items.push(['resource', snapshot.resource.view]);
    if (snapshot.banner) items.push(['banner', snapshot.banner]);
    const changed = [];
    for (const [k, v] of items) {
      if (lastIds.get(k) !== v.id && !firstRender) changed.push(`${v.title || v.cls}. ${v.lines[0] ?? ''}`.trim());
      lastIds.set(k, v.id);
    }
    if (changed.length) live.textContent = changed.join(' ');
    firstRender = false;
  }

  function render(s) {
    const focused = doc.activeElement?.closest?.('[data-key]')?.getAttribute('data-key') ?? null;
    const sections = [];
    const top = el(doc, 'div', { class: 'toolbar' },
      el(doc, 'p', { class: 'meta' }, s.simulatedOnly ? 'Every action on this page goes to a simulated bridge, not to the application.' : 'Controls marked "(simulated)" do not reach the application.'),
      button({ label: s.refreshing ? 'Checking…' : 'Check again', effect: 'refresh', style: 'secondary', disabled: s.refreshing, reason: 'Already checking.', kind: 'read' }, 'refresh', {}));
    sections.push(top);
    if (s.banner) sections.push(el(doc, 'div', { role: 'alert', class: 'alert' }, card(s.banner, 'banner', {}, { headingLevel: 'h2' })));

    const status = el(doc, 'section', { 'aria-labelledby': 'sec-status' }, el(doc, 'h2', { id: 'sec-status' }, 'AI status'));
    if (s.lock) status.append(s.lock.view ? card(s.lock.view, 'lock', {}, { busy: s.lock.busy }) : el(doc, 'p', { class: 'meta' }, 'Reading the lock state…'));
    if (s.suspension?.view) status.append(card(s.suspension.view, 'd5', { notice: s.suspension.noticeId }, { busy: s.suspension.busy }));
    sections.push(status);

    if (s.notices.length) {
      sections.push(el(doc, 'section', { 'aria-labelledby': 'sec-notices' }, el(doc, 'h2', { id: 'sec-notices' }, 'Notices'),
        el(doc, 'ul', { class: 'plain' }, s.notices.map((n) => el(doc, 'li', {}, el(doc, 'p', {}, `${n.view.title || n.view.cls}: ${n.view.lines[0] ?? ''}`),
          button({ label: 'Dismiss', effect: 'dismiss', style: 'secondary', kind: 'local' }, `notice:${n.id}:dismiss`, { notice: n.id }))))));
    }

    if (s.held) {
      const sec = el(doc, 'section', { 'aria-labelledby': 'sec-held' }, el(doc, 'h2', { id: 'sec-held' }, 'Waiting for your confirmation'));
      if (s.held.length === 0) sec.append(el(doc, 'p', { class: 'meta' }, 'Nothing is waiting for your confirmation.'));
      for (const h of s.held) sec.append(card(h.view, `d4:${h.ref}`, { ref: h.ref, version: h.version }, { busy: h.busy }));
      sections.push(sec);
    }

    if (s.requests) {
      const sec = el(doc, 'section', { 'aria-labelledby': 'sec-requests' }, el(doc, 'h2', { id: 'sec-requests' }, 'Requests'));
      if (s.requests.length === 0) sec.append(el(doc, 'p', { class: 'meta' }, 'No request is in progress.'));
      for (const r of s.requests) {
        const c = card(r.view, `req:${r.ref}`, { ref: r.ref }, { busy: r.busy });
        if (r.result) c.append(card(r.result, `req:${r.ref}:result`, {}, { headingLevel: 'h4' }));
        sec.append(c);
      }
      sections.push(sec);
    }

    if (s.resource) {
      const sec = el(doc, 'section', { 'aria-labelledby': 'sec-resource' }, el(doc, 'h2', { id: 'sec-resource' }, 'Resources'));
      sec.append(s.resource.view ? card(s.resource.view, 'resource', {}, { busy: s.resource.busy }) : el(doc, 'p', { class: 'meta' }, 'No resource limit is in effect.'));
      sections.push(sec);
    }

    body.replaceChildren(...sections);
    announce(s);
    // Focus: the control the owner used (or had focused) if it still exists; else that card's heading.
    const want = focused ?? pendingFocus;
    if (want) {
      const sel = (k) => body.querySelector(`[data-key="${CSS.escape(k)}"]`);
      const target = sel(want) ?? sel(`${want.split(':').slice(0, -1).join(':')}:heading`) ?? sel(`${want.split(':').slice(0, 2).join(':')}:heading`);
      if (target && doc.activeElement !== target) target.focus();
    }
  }

  const unsubscribe = model.subscribe(render);
  render(model.snapshot());
  return { unmount() { unsubscribe(); root.replaceChildren(); } };
}
