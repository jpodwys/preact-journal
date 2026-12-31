// The part of the fuzzer that runs in the page, loaded before the app (see run.js). A seed decides everything: what is
// saved, what the server answers and when, and every step. The clock, animation frames, the network, the database and the
// history are all fakes that move only when a step says so, so a seed gives the same run every time.
{
  const query = new URLSearchParams(location.search), seed = +query.get('seed'), STEPS = +query.get('steps');
  // Even seeds do only what a user and a server can. Odd ones also set the app's state directly, to get to places a user may not.
  const anything = seed % 2 === 1;

  // mulberry32
  let state = seed * 0x9E3779B1 >>> 0;
  const random = () => {
    let t = state = state + 0x6D2B79F5 | 0;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
  const below = n => Math.floor(random() * n), pick = list => list[below(list.length)], chance = p => random() < p;
  const times = (n, make) => Array.from({ length: n }, make);

  // ---- time and frames
  const RealDate = Date, { port1, port2 } = new MessageChannel();
  let now = 0, nextId = 1, timers = new Map(), frames = [];
  const clock = () => 1.7e12 + now + nextId++;   // no two calls give the same time: a new entry's id is one
  window.Date = class extends RealDate {
    constructor (...args) { args.length ? super(...args) : super(clock()); }
    static now () { return clock(); }
  };
  window.setTimeout = (fn, ms = 0) => { timers.set(++nextId, { fn, at: now + ms }); return nextId; };
  window.clearTimeout = id => { timers.delete(id); };
  window.requestAnimationFrame = fn => frames.push(fn);
  const advance = ms => {
    for(const end = now + ms; ; ) {
      const [id, timer] = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0] || [];
      if(!timer) { now = end; return; }
      timers.delete(id);
      now = timer.at;
      attempt(timer.fn);
    }
  };
  // The browser sends this one when it likes; settle() sends its own.
  addEventListener('scroll', e => { if(e.isTrusted) e.stopImmediatePropagation(); }, true);
  // Every promise that can settle has. (A message, because the browser makes a chain of setTimeouts wait 4 ms each.)
  const idle = () => new Promise(r => { port1.onmessage = r; port2.postMessage(0); });
  const settle = async () => {
    for(let i = 0; i < 2; i++) {
      await idle();
      for(let n = 0; frames.length; n++) {
        if(n > 50) throw new Error('the app never stops rendering');
        const due = frames;
        frames = [];
        due.forEach(attempt);
        await idle();
      }
      window.dispatchEvent(new Event('scroll'));   // a list that got shorter may have moved the page
    }
  };

  // ---- what went wrong, and which parts of kyvo were needed (the recording build logs them)
  let errors = [], step = 'boot';
  const needs = {}, log = console.log;
  const attempt = fn => { try { fn(); } catch(e) { errors.push(e.message); } };
  addEventListener('error', e => { errors.push(e.message); e.preventDefault(); });
  addEventListener('unhandledrejection', e => { errors.push('rejected: ' + (e.reason && e.reason.message || e.reason)); e.preventDefault(); });
  console.log = (...args) => {
    const [, name, why] = /^KYVO_USED (\w+) (.*)/.exec(args[0]) || [];
    name ? needs[name] = { why, step } : log(...args);
  };

  // ---- the server. A request is answered on a later step, or never.
  let serverId = 1000, waiting = [];
  const TEXTS = ['', 'hello world', 'foo\nbar', 'x'.repeat(90) + ' foo', 'a <b>', '0', ' '];
  const date = () => `20${10 + below(15)}-${pick(['11-14', '0' + (1 + below(9)) + '-1' + below(10)])}`;
  const serverEntry = () => ({ id: ++serverId, date: date(), text: pick(TEXTS), favorited: pick([true, false, 0, 1, null]), deleted: pick([false, false, 0, null]) });
  // An entry this device has, as another device left it. The server knows nothing of the fields the client adds.
  const changedElsewhere = ({ id }) => ({ ...serverEntry(), id, deleted: chance(.3) });
  const known = () => window.fuzzApp.app.entries.filter(e => !e.newEntry);
  window.fetch = async (url, { method = 'GET' } = {}) => {
    await new Promise(r => waiting.push(r));
    if(chance(.2)) throw new TypeError('offline');
    if(chance(.03)) return { status: 401 };
    const json = body => ({ status: 200, json: async () => body });
    if(url.includes('/sync/')) return json({ timestamp: ++serverId, entries: times(below(4), () => known().length && chance(.5) ? changedElsewhere(pick(known())) : serverEntry()) });
    if(url.endsWith('/login')) { const id = 1 + below(3); return json({ id, username: 'user ' + id }); }
    if(url.endsWith('/entries')) return json({ timestamp: ++serverId, entries: times(below(6), serverEntry) });
    if(method === 'POST' && url.endsWith('/entry')) return json({ id: ++serverId });
    return { status: 204 };
  };
  const answer = () => {
    const asked = waiting;
    waiting = [];
    asked.forEach(r => chance(.5) ? r() : waiting.push(r));
  };

  // ---- the browser's history: back is immediate, and never leaves the app
  const { replaceState } = history, urls = [];
  const show = url => replaceState.call(history, null, null, url);
  history.pushState = (a, b, url) => { urls.push(url); show(url); };
  history.replaceState = (a, b, url) => { urls[urls.length - 1] = url; show(url); };
  history.back = () => {
    if(urls.length < 2) return;
    urls.pop();
    show(urls[urls.length - 1]);
    window.dispatchEvent(new PopStateEvent('popstate'));
  };

  // ---- where the seed starts
  Object.defineProperty(navigator, 'share', { configurable: true, value: chance(.5) ? async () => {} : undefined });
  if(navigator.serviceWorker) navigator.serviceWorker.register = async () => {};
  const saved = times(pick([0, 1, 5, 120]), serverEntry);
  window.fuzzDb = new Map([['entries_1', saved]]);
  localStorage.clear();
  if(chance(.9)) localStorage.setItem('accounts', JSON.stringify([{ id: 1, username: 'user 1', active: true }, ...chance(.5) ? [{ id: 2, username: 'user 2' }] : []]));
  if(chance(.7)) localStorage.setItem('timestamp_1', '5');
  if(chance(.3)) localStorage.setItem('dark', 'true');
  urls.push(pick(['/', '/entries', '/entries', '/search', '/entry/new', '/entry/' + (saved.length ? pick(saved).id : 1)]));
  show(urls[0]);

  // ---- the steps. Each returns what it did, or nothing when it could not be done.
  const $ = id => document.getElementById(id);
  const send = (el, event) => { el.dispatchEvent(event); };
  const input = (el, change) => { el.focus(); change(); send(el, new Event('input', { bubbles: true })); };
  const click = () => {
    const targets = [...document.body.querySelectorAll('a, button, li, svg[role=button], .modal-overlay')].filter(el => !/^Logout$/.test(el.textContent.trim()) || chance(.3));
    if(!targets.length) return;
    const el = pick(targets);
    // A click takes the focus away from where it was, and gives it only to what can have it.
    document.activeElement.blur();
    const focusable = el.closest('a, button');
    if(focusable) focusable.focus({ preventScroll: true });
    send(el, new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    return 'click ' + (el.getAttribute('aria-label') || el.textContent.trim().slice(0, 20) || el.className);
  };
  const write = () => {
    const el = $(pick(['et', 'et', 'ed']));
    if(!el) return;
    input(el, () => { el.textContent = pick(['typed', '', 'x y', '2020-11-14']) + pick(['', below(99)]); });
    return 'write in ' + el.id;
  };
  const search = () => {
    const el = $('fi');
    if(!el) return;
    input(el, () => { el.value = pick(['foo', '2', 'zzz', '', 'HELLO', '<']); });
    return `search for "${el.value}"`;
  };
  const submit = () => {
    const form = document.querySelector('form');
    if(!form) return;
    send(form, new Event('submit', { bubbles: true, cancelable: true }));
    return 'submit';
  };
  const arrow = () => {
    const keyCode = pick([37, 39]);
    send(document.activeElement || document, new KeyboardEvent('keydown', { keyCode, bubbles: true }));
    return keyCode === 37 ? 'left arrow' : 'right arrow';
  };
  const scroll = () => { const y = below(9000); window.scrollTo(0, y); return 'scroll to ' + y; };
  const back = () => { history.back(); return 'back to ' + location.pathname; };
  const USER = [click, click, click, click, write, write, search, submit, arrow, scroll, back];

  const anyId = () => { const { entries } = window.fuzzApp.app; return entries.length ? pick(entries).id : 1; };
  const ANYTHING = [
    () => { const url = pick(['/', '/entries', '/search', '/switch', '/entry/new', '/nowhere', '/entry/' + anyId()]); window.fuzzApp.route(url, chance(.3)); return 'go to ' + url; },
    () => { window.fuzzApp.getEntries(); return 'fetch'; },
    () => { const to = { filter: pick(['', 'favorites']), filterText: pick(['', 'foo', '1']) }; window.fuzzApp.set(to); return 'set ' + JSON.stringify(to); },
    () => { const mode = pick(['', 'menu', 'delete', 'logout']); window.fuzzApp.app.dialogMode = mode; return `dialog "${mode}"`; },
    () => { const id = anyId(); if($('et')) $('et').focus(); window.fuzzApp.app.entryId = id; return 'entry ' + id + ' while writing'; },
    () => {
      const { app } = window.fuzzApp;
      app.entries = app.entries.map(e => chance(.2) ? { ...e, favorited: pick([true, false, null, undefined]), deleted: chance(.2) } : e);
      return 'change entries';
    }
  ];

  // ---- what is on screen: the HTML, and what it leaves out. An element that was made again where it should have been moved looks the
  // same, but it has lost its focus and typed text, and its animation starts over: so each one's age counts too.
  const firstSeen = new WeakMap();
  const age = el => { if(!firstSeen.has(el)) firstSeen.set(el, step); return firstSeen.get(el); };
  const screen = () => {
    const at = document.activeElement;
    return [
      document.body.innerHTML,
      'values: ' + [...document.querySelectorAll('input')].map(i => i.value).join(' | '),
      'focus: ' + (at && at !== document.body ? at.id || at.getAttribute('aria-label') || at.tagName : 'none'),
      'svg elements: ' + [...document.body.querySelectorAll('*')].filter(e => e.namespaceURI.endsWith('/svg')).length,
      'on screen since step: ' + [...document.body.querySelectorAll('*')].map(age).join(' '),
      'errors: ' + errors.join(' | ')
    ].join('\n');
  };

  // Called by run.js once the app's script has run.
  window.fuzz = async () => {
    document.querySelectorAll('body > script').forEach(s => s.remove());
    const trace = [], note = did => { trace.push({ did, screen: screen() }); errors = []; };
    await settle();
    note('boot');
    const steps = anything ? USER.concat(ANYTHING) : USER;
    for(let n = 1; n <= STEPS; n++) {
      step = n;
      let did;
      for(let tries = 0; !did && tries < 20; tries++) attempt(() => { did = pick(steps)(); });
      answer();
      await idle();
      advance(pick([0, 20, 120, 600]));
      await settle();
      note(did || 'nothing');
    }
    return { trace, needs };
  };
}
