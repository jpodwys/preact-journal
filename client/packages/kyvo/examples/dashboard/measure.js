// How long a render takes, with a production build, in headless Chrome here or in Chrome on an Android phone.
//   node measure.js          the four dashboards at this computer's speed (the middle of three runs each)
//   node measure.js 4        the same with a 4x CPU slowdown (a slower processor; not a real phone)
//   node measure.js app      the app screen: scrolling, swiping a row and tapping (add 4 for the slowdown)
//   node measure.js limits   how far each thing can be pushed while the page stays smooth, here and at 4x (10 minutes)
//                            (add part of a row's name to run only that row: node measure.js limits tiles)
//   node measure.js phone    the dashboards and the app screen on a phone over USB (phone app, phone limits [name])
//   node measure.js memory   whether memory grows in a long session: dashboard 4 live, then the app screen scrolling
//                            (add minutes for the live run, default 20; the scrolling run is a quarter of that)
//   node measure.js memo ... any of these with kyvo's MEMO on (measure.js memo limits, measure.js memo phone limits)
// Smooth: a typical render under 16.7 ms, at least 58 frames a second, and the page keeping up with the data it is sent.
// A "render" is a kyvo flush plus a forced layout (see instrument.js); paint is not included.
// Nothing is recorded unless what is being measured is visible.
const fs = require('fs'), os = require('os'), path = require('path');
const { buildApp } = require('./build.js');
const { desktop, phone, sleep } = require('./targets.js');

const smooth = (m, rate) => !!m && m.work.p50 <= 16.7 && m.fps >= 58 && m.ticksPerSec >= rate * 0.95;

// What is visible, and whether anything is wider than the screen.
const LOOK = `(() => {
  const v = visualViewport, seen = s => [...document.querySelectorAll(s)].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < v.height && r.right > 0 && r.left < v.width; }).length;
  return { screen: Math.round(v.width), page: Math.max(innerWidth, document.documentElement.scrollWidth), rows: seen('.row:not(.head), .board tbody tr'), tiles: seen('.tile'), items: seen('.item') };
})()`;

async function ready(run, query, target) {
  const start = Date.now();
  while (!(await run('window.__ready === true'))) { if (Date.now() - start > 30000) return false; await sleep(100); }
  await sleep(2500);
  if (target.phone && (await run('document.visibilityState')) !== 'visible') throw new Error('PHONE: the test tab is not in front (screen off, locked or another app)');
  const q = new URLSearchParams(query), seen = await run(LOOK);
  const want = q.get('iter') === '5' ? 'items' : +q.get('tiles') > 0 && q.get('market') === '0' && !+q.get('pinned') ? 'tiles' : 'rows';
  if (target.phone && seen.page > seen.screen + 1) throw new Error(`INVALID: the page is ${seen.page}px wide on a ${seen.screen}px screen (${query})`);
  if (!seen[want]) throw new Error(`INVALID: no ${want} visible (${query})`);
  return true;
}

// One page load. Null when the page is too busy to answer.
async function measure(target, query, ms) {
  let timer;
  const work = target.use(query, async (page, run) => ((await ready(run, query, target)) ? run(`window.__measure(${ms})`, true) : null));
  try {
    return await Promise.race([work, new Promise(resolve => { timer = setTimeout(resolve, 60000, null); })]);
  } finally { clearTimeout(timer); }
}

const middle = (runs, by) => runs.slice().sort((a, b) => by(a) - by(b))[runs.length >> 1];

async function dashboards(target) {
  console.log(`${target.name}\niteration   render p50   p95 (ms)   fps   DOM nodes   (runs, p50)`);
  for (const iter of [1, 2, 3, 4]) {
    // single runs vary by several milliseconds, so report the middle one of three
    const runs = [];
    for (let k = 0; k < 3; k++) runs.push(await measure(target, `iter=${iter}`, 6000));
    const m = middle(runs, r => r.work.p50);
    console.log([String(iter).padEnd(9), m.work.p50.toFixed(1).padStart(12), m.work.p95.toFixed(1).padStart(10), String(m.fps).padStart(7), String(m.domNodes).padStart(10), '  ' + runs.map(r => r.work.p50.toFixed(1)).join(', ')].join(' '));
  }
}

// ---- the app screen (iteration 5) ----
// A touch at (x, y), through the browser's real input pipeline.
const touch = (page, type, x, y) => page.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
const centre = (run, selector) => run(`(() => { const r = [...document.querySelectorAll('${selector}')][3].getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);

// Scrolls the list 24px a frame, up and down. Includes: kyvo re-rendering the whole screen on each scroll, and layout.
async function scroll(target) {
  const query = 'iter=5';
  return target.use(query, async (page, run) => {
    if (!(await ready(run, query, target))) return null;
    // first, check that it really scrolls and that rows are there in every frame
    const check = await run(`new Promise(done => {
      const el = document.querySelector('.grid-scroll'); let min = 99, far = 0, n = 0; window.__scrollDrive(24);
      const look = () => { const box = el.getBoundingClientRect(); min = Math.min(min, [...el.querySelectorAll('.item')].filter(i => { const r = i.getBoundingClientRect(); return r.bottom > box.top && r.top < box.bottom; }).length); far = Math.max(far, el.scrollTop);
        if (++n < 90) requestAnimationFrame(look); else done({ min, far, need: Math.floor(box.height / 64) }); };
      window.__raf(look);
    })`, true);
    if (check.far < 1000 || check.min < check.need) throw new Error('INVALID scroll: ' + JSON.stringify(check));
    return { ...(await run('window.__measure(6000)', true)), check };
  });
}

// A finger dragging one row from side to side, one move a frame: the row's offset is state, so each move is a render.
// Moves are dispatched in the page, so the pace does not depend on the cable. A real touch is checked first.
async function swipe(target) {
  const query = 'iter=5&updateMs=0';
  return target.use(query, async (page, run) => {
    if (!(await ready(run, query, target))) return null;
    const p = await centre(run, '.item .mid');
    const offset = () => run(`Math.max(0, ...[...document.querySelectorAll('.item')].map(i => new DOMMatrix(getComputedStyle(i).transform).m41))`);
    await touch(page, 'touchStart', p.x - 40, p.y);
    for (let k = 1; k <= 8; k++) { await touch(page, 'touchMove', p.x - 40 + k * 12, p.y); await sleep(20); }
    const moved = await offset();
    await touch(page, 'touchEnd'); await sleep(300);
    if (moved < 30) throw new Error(`INVALID swipe: a real touch moved the row ${moved}px`);
    await run(`(() => {
      const row = [...document.querySelectorAll('.item')][3], r = row.getBoundingClientRect(), x = r.x + 60, y = r.y + 30;
      const send = (type, dx) => row.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, pointerType: 'touch', clientX: x + dx, clientY: y }));
      let k = 0; window.__swiped = 0; send('pointerdown', 0);
      const step = () => { const dx = Math.round(120 * Math.sin(++k / 12)); send('pointermove', dx); window.__swiped = Math.max(window.__swiped, Math.abs(dx)); window.__raf(step); };
      window.__raf(step);
    })()`);
    await sleep(500);
    const m = await run('window.__measure(6000)', true);
    if (m.flushPerSec < 20 || (await run('window.__swiped')) < 100) throw new Error('INVALID swipe: the row did not follow');
    return { ...m, moved };
  });
}

// 20 taps on star buttons, 0.7 s apart, as a person taps: the processor has gone idle in between. Time from the finger
// lifting to the end of the render that shows the change (waiting for the next frame, rendering, layout; not paint).
async function tap(target) {
  const query = 'iter=5&updateMs=0';
  return target.use(query, async (page, run) => {
    if (!(await ready(run, query, target))) return null;
    // The clock stops at the first render after which the star has actually changed, not merely the first render.
    await run(`(() => {
      const state = () => [...document.querySelectorAll('.star')].map(s => s.getAttribute('aria-pressed')).join();
      let up = 0, was = ''; window.__delays = [];
      addEventListener('pointerdown', () => { was = state(); }, true);
      addEventListener('pointerup', e => { up = e.timeStamp; }, true);
      window.__rendered = end => { if (up && state() !== was) { window.__delays.push(end - up); up = 0; } };
    })()`);
    const stars = () => run(`[...document.querySelectorAll('.star')].map(s => s.getAttribute('aria-pressed')).join()`);
    for (let k = 0; k < 20; k++) {
      const p = await centre(run, '.star'), before = await stars();
      await touch(page, 'touchStart', p.x, p.y); await sleep(40); await touch(page, 'touchEnd');
      await sleep(700);
      if ((await stars()) === before) throw new Error('INVALID tap: the star did not change');
    }
    const d = (await run('window.__delays')).sort((a, b) => a - b);
    if (d.length !== 20) throw new Error(`INVALID tap: ${d.length} renders recorded for 20 taps`);
    return { median: d[10], p95: d[18], max: d[19] };
  });
}

async function appScreen(target) {
  const shape = await target.use('iter=5', async (page, run) => {
    if (!(await ready(run, 'iter=5', target))) return null;
    return run(`({ rendered: document.querySelectorAll('.item').length, perRow: document.querySelector('.item').getElementsByTagName('*').length + 1, nodes: document.querySelectorAll('#app *').length })`);
  });
  console.log(`${target.name}\napp screen: ${shape.rendered} rows rendered, ${shape.perRow} elements a row, ${shape.nodes} elements in all`);
  for (const [name, fn] of [['scroll', scroll], ['swipe', swipe]]) {
    const runs = [];
    for (let k = 0; k < 3; k++) runs.push(await fn(target));
    const m = middle(runs, r => r.work.p50);
    console.log(`${name.padEnd(7)} render p50 ${m.work.p50.toFixed(1)} ms  p95 ${m.work.p95.toFixed(1)}  fps ${m.fps}  renders/s ${m.flushPerSec}  slow frames ${m.dropped}%   (runs p50 ${runs.map(r => r.work.p50.toFixed(1)).join(', ')}; fps ${runs.map(r => r.fps).join(', ')})`);
  }
  const runs = [];
  for (let k = 0; k < 3; k++) runs.push(await tap(target));
  const t = middle(runs, r => r.median);
  console.log(`tap     to rendered: median ${t.median.toFixed(0)} ms  19th of 20 ${t.p95.toFixed(0)}  worst ${t.max.toFixed(0)}   (runs median ${runs.map(r => r.median.toFixed(0)).join(', ')})`);
}

// ---- limits ----
// Rows and tiles are measured with every other panel off, so their cost is not mixed with the live grid's sort.
const ALONE = 'iter=4&rate=5000&applyMs=100&market=0&stats=0&movers=0&sectors=0&book=0&charts=0&tapeRows=0';
const symbols = n => Math.max(10000, n);
const LIMITS = [
  ['Table rows, text only', n => `${ALONE}&N=${symbols(n)}&tiles=0&spark=0&pinned=${n}`, 500, 40000],
  ['Table rows with a sparkline', n => `${ALONE}&N=${symbols(n)}&tiles=0&pinned=${n}`, 500, 40000],
  ['Heatmap tiles', n => `${ALONE}&N=${symbols(n)}&pinned=0&tiles=${n}`, 2000, 80000],
  // The grid alone, sorted by price change. The market gets busier as it grows: 0.8 updates a second per symbol.
  ['Symbols in a live-sorted grid', n => `iter=4&applyMs=100&pinned=0&tiles=0&charts=0&tapeRows=0&stats=0&movers=0&sectors=0&book=0&N=${n}&rate=${Math.round(n * 0.8)}`, 25000, 400000],
  // One store write per price update, 1,000 symbols.
  ['Store writes a second, unbatched', n => `iter=2&N=1000&applyMs=0&rate=${n}`, 50000, 3200000]
];

// The largest size that is still smooth, to within about 10%: double or halve until it flips, then close in.
async function limit(target, query, start, max) {
  const ok = async n => smooth(await measure(target, query(n), 4000), +new URLSearchParams(query(n)).get('rate'));
  let good = 0, bad = 0, n = start;
  while (!good || !bad) {
    if (await ok(n)) { good = n; if (n >= max) return `at least ${max.toLocaleString('en-US')}`; n = Math.min(max, n * 2); }
    else { bad = n; n = Math.floor(n / 2); if (n < 10) return 'under 10'; }
    if (good && bad) break;
  }
  while (bad - good > good * 0.1) {
    const mid = Math.round((good + bad) / 2);
    if (await ok(mid)) good = mid; else bad = mid;
  }
  return Number(good.toPrecision(2)).toLocaleString('en-US');
}

async function limits(targets, only) {
  console.log('smooth up to'.padEnd(36) + targets.map(t => t.name.slice(0, 28).padStart(30)).join(''));
  for (const [name, query, start, max] of LIMITS.filter(l => l[0].toLowerCase().includes(only))) {
    let line = name.padEnd(36);
    for (const target of targets) {
      if (target.phone) await sleep(30000);      // let the phone cool between searches
      const from = target.phone && target.temperature();
      line += (await limit(target, query, start, max)).padStart(30);
      if (from) line += `   (battery ${from} -> ${target.temperature()} C)`;
    }
    console.log(line);
  }
}

// ---- memory ----
// What is still reachable after a forced garbage collection: the JavaScript heap, DOM nodes (attached or not) and
// listeners. A leak shows as a count that keeps climbing after the first minutes, not as a high one.
async function heap(page) {
  await page.send('HeapProfiler.collectGarbage');
  const { usedSize } = await page.send('Runtime.getHeapUsage'), c = await page.send('Memory.getDOMCounters');
  return { mb: usedSize / 1048576, nodes: c.nodes, listeners: c.jsEventListeners };
}

// A browser call that has not answered in a minute fails the run, rather than leaving it waiting with nothing printed.
const answer = (what, p) => Promise.race([p, sleep(60000).then(() => { throw new Error('no answer from the browser: ' + what); })]);
const row = s => `${s.min.toFixed(1).padStart(6)} ${s.mb.toFixed(2).padStart(9)} ${String(s.nodes).padStart(11)} ${String(s.listeners).padStart(11)}`;

// Prints each sample as it is taken, so a long run shows its progress.
async function session(target, name, query, minutes, start) {
  return target.use(query, async (page, run) => {
    if (!(await ready(run, query, target))) throw new Error('INVALID: the page did not start (' + query + ')');
    if (start) await run(start);
    console.log(`\n${name}\nminute   heap MB   DOM nodes   listeners`);
    const samples = [], t0 = Date.now(), every = minutes * 60000 / 20;
    for (;;) {
      const s = { min: (Date.now() - t0) / 60000, ...(await answer('heap', heap(page))) };
      samples.push(s);
      console.log(row(s));
      if (Date.now() - t0 >= minutes * 60000) break;
      await sleep(every);
    }
    // Still rendering at the end, or the flat line would mean nothing.
    return { samples, end: await answer('a last measurement', run('window.__measure(3000)', true)) };
  });
}

function report({ samples, end }) {
  // A sample can land mid-update, so single samples swing. A leak raises the floor: compare the lowest reading in the
  // quarter after warming up (the second quarter) with the lowest in the last quarter.
  const q = Math.floor(samples.length / 4), floor = (from, to, k) => Math.min(...samples.slice(from, to).map(s => s[k]));
  const early = k => floor(q, 2 * q, k), late = k => floor(samples.length - q, samples.length, k);
  const hours = (samples[samples.length - 1].min - samples[q].min) / 60, sign = x => (x >= 0 ? '+' : '') + x;
  const d = k => late(k) - early(k);
  console.log(`lowest after warm-up -> lowest at the end: heap ${early('mb').toFixed(2)} -> ${late('mb').toFixed(2)} MB (${sign(d('mb').toFixed(2))}, about ${sign((d('mb') / hours).toFixed(1))} MB an hour), nodes ${early('nodes')} -> ${late('nodes')}, listeners ${early('listeners')} -> ${late('listeners')}`);
  console.log(`rendering at the end: ${end.flushPerSec} renders/s, ${end.fps} fps, render p50 ${end.work.p50.toFixed(1)} ms`);
}

async function memory(target, minutes) {
  console.log(`${target.name}, ${new Date().toISOString().slice(0, 16)}`);
  report(await session(target, `Dashboard 4, live, ${minutes} minutes (prices change continuously; rows enter and leave the sorted grid)`, 'iter=4', minutes));
  const scroll = Math.max(1, minutes / 4);
  report(await session(target, `App screen, scrolling end to end for ${scroll} minutes (rows mounted and removed every frame)`, 'iter=5', scroll, 'window.__scrollDrive(24)'));
}

(async () => {
  const all = process.argv.slice(2), args = all.filter(a => a !== 'memo'), memo = args.length < all.length, onPhone = args[0] === 'phone';
  if (onPhone) args.shift();
  const [mode = '', extra = ''] = args;
  const site = fs.mkdtempSync(path.join(os.tmpdir(), 'kyvo-dashboard-'));
  let device;
  try {
    await buildApp({ prod: true, outdir: site, memo });
    console.log(`MEMO ${memo ? 'on' : 'off'}`);
    if (onPhone) device = await phone(site);
    if (mode === 'limits') await limits(device ? [device] : [desktop(site), desktop(site, 4)], extra.toLowerCase());
    else if (mode === 'app') await appScreen(device || desktop(site, +extra || 1));
    else if (mode === 'memory') await memory(device || desktop(site), +extra || 20);
    else {
      const target = device || desktop(site, +mode || 1);
      if (device) console.log(`battery ${device.temperature()} C`);
      await dashboards(target);
      if (device) { await appScreen(device); console.log(`battery ${device.temperature()} C`); }
    }
  } finally {
    if (device) await device.close();
    fs.rmSync(site, { recursive: true, force: true });
  }
})().catch(e => { console.error(e.message); process.exitCode = 1; });
