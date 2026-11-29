// How long things take, with a production build, in headless Chrome. Every number in README.md comes from here.
//   node measure.js              everything, at this computer's speed (about 15 minutes)
//   node measure.js 4            the same with a 4x CPU slowdown (a slower processor; not a real phone)
//   node measure.js commit 4     one part: scroll, keys, commit, memo or cells
//   node measure.js phone        on an Android phone over USB (phone fling, phone keys ...); see ../dashboard/targets.js
// A "render" is a kyvo flush plus a forced style and layout (see instrument.js). Paint is not included.
// "Until rendered" runs from the key reaching the page to the end of the render that shows the change, so it also holds
// the recalculation and the wait for the next frame. Each figure is the middle one of three runs, each in a new browser.
// Nothing is recorded unless what is measured is on screen; screenshots of that go to dist/shots (or $SHOTS).
const fs = require('fs'), os = require('os'), path = require('path');
const { buildApp } = require('./build.js');
const { withPage, sleep } = require('./browser.js');
const { phone } = require('../dashboard/targets.js');

const SHOTS = process.env.SHOTS || path.join(__dirname, 'dist/shots');
const SCREEN = { width: 1600, height: 1000 };
const args = process.argv.slice(2), onPhone = args.includes('phone');
const throttle = +args.find(a => +a) || 1, only = args.find(a => !+a && a !== 'phone');
const label = onPhone ? 'device' : `${throttle}x`;
let site, device;

// Runs in the page. `arm(signature)` notes what a part of the screen says; the next key is timed until a render
// leaves it saying something else.
const HARNESS = `(() => {
  const g = () => document.querySelector('.grid');
  const onScreen = e => { if (!e) return false; const r = e.getBoundingClientRect(), v = g().getBoundingClientRect(); return r.width > 0 && r.bottom > v.top + 24 && r.top < v.bottom && r.right > v.left + 48 && r.left < v.right; };
  let signature = null, before, from = 0;
  const m = window.__m = {
    onScreen, renders: [], samples: [],
    cell: id => document.querySelector('.cell[data-id="' + id + '"]'),
    arm(fn) { signature = fn; before = fn(); from = 0; },
    waiting: () => !!signature,
    // a stretch of the grid with no rendered cell in it
    holes() {
      const v = g().getBoundingClientRect(); let n = 0;
      for (let y = v.top + 25; y < v.top + g().clientHeight - 20; y += 23) for (let x = v.left + 49; x < v.left + g().clientWidth - 20; x += 80) if (!document.elementFromPoint(x, y)?.closest('.cell, .editor')) n++;
      return n;
    }
  };
  addEventListener('keydown', e => { if (signature) from = e.timeStamp; }, true);
  window.__onRender = r => {
    m.renders.push(r.js + r.layout);
    if (signature && from && signature() !== before) {
      m.samples.push({ total: r.end - from, js: r.js, layout: r.layout, recalc: __spreadsheet.sheet.last.ms, cells: __spreadsheet.sheet.last.cells.length });
      signature = null;
    }
    if (m.after) m.after();
  };
})()`;

const page = (options, fn) => withPage(site, { ...SCREEN, throttle, device, ...options }, async b => {
  await b.run(HARNESS);
  await sleep(500);
  if ((await b.run('document.visibilityState')) !== 'visible') throw new Error('INVALID: the page is not visible (screen off, locked or another app in front?)');
  if (await b.run('document.documentElement.scrollWidth > Math.round(visualViewport.width) + 1')) throw new Error('INVALID: the page is wider than the screen');
  if (await b.run('__m.holes()')) throw new Error('INVALID: the grid is not full of cells');
  // a phone's tab keeps localStorage between runs, so each run leaves no saved edits behind
  try { return await fn(b); } finally { if (device) await b.run('__spreadsheet.reset()'); }
});

const sorted = a => a.slice().sort((x, y) => x - y);
const pct = (a, p) => sorted(a)[Math.min(a.length - 1, Math.floor(p * a.length))];
const median = a => pct(a, 0.5);
async function middle(run, by) {
  const runs = [];
  for (let k = 0; k < 3; k++) runs.push(await run(k));
  const m = runs.slice().sort((a, b) => by(a) - by(b))[1];
  return { ...m, runs: runs.map(r => by(r).toFixed(1)).join(', ') };
}
const ms = v => v.toFixed(1);
function table(title, head, rows) {
  const widths = head.map((h, k) => Math.max(h.length, ...rows.map(r => String(r[k]).length)));
  console.log(`\n${title}`);
  for (const r of [head, ...rows]) console.log(r.map((c, k) => (k ? String(c).padStart(widths[k]) : String(c).padEnd(widths[k]))).join('  '));
}

// ---------------------------------------------------------------- scrolling
// The next scroll step is taken after each render, so there is one step and one render a frame, and each render
// can be checked before the grid moves on.
const DRIVE = (dy, dx, check) => `(() => {
  const g = document.querySelector('.grid'); let sy = 1, sx = 1;
  const seen = __m.seen = { holes: 0, added: 0, renders: 0 };
  const count = new MutationObserver(() => {});
  if (${check}) count.observe(document.querySelector('.cells'), { childList: true, subtree: true });
  const step = () => {
    if (g.scrollTop >= g.scrollHeight - g.clientHeight - 1) sy = -1; else if (g.scrollTop <= 0) sy = 1;
    if (g.scrollLeft >= g.scrollWidth - g.clientWidth - 1) sx = -1; else if (g.scrollLeft <= 0) sx = 1;
    g.scrollBy(sx * ${dx}, sy * ${dy});
  };
  __m.after = () => {
    if (${check}) {
      seen.renders++;
      seen.holes += __m.holes();
      for (const r of count.takeRecords()) for (const n of r.addedNodes) {
        if (n.className === 'row') seen.added += n.children.length; else if (n.nodeType === 1) seen.added++;
      }
    }
    step();
  };
  step();
})()`;

const SPEEDS = [['1 row and 1/4 column a frame', 24, 22], ['5 rows and 1 column a frame', 120, 88], ['a whole screen a frame', 960, 1600]];
let watchRow = 29;          // a row that stays on screen while its cell is edited

async function scrollRun(dy, dx, options = {}) {
  // first, untimed: is every frame full of cells, and how many are new each time?
  const check = await page(options, async ({ run, screenshot }) => {
    await run(DRIVE(dy, dx, true));
    // by count, not time: checking every frame is slow on a large window
    for (let k = 0; k < 600 && (await run('__m.seen.renders')) < 30; k++) await sleep(100);
    const seen = await run('__m.seen');
    await run('__m.after = null');
    if (seen.renders < 30 || seen.holes) throw new Error(`INVALID scroll: ${JSON.stringify(seen)}`);
    if (options.shot) await screenshot(path.join(SHOTS, options.shot));
    return { created: Math.round(seen.added / seen.renders), cells: await run(`document.querySelectorAll('.cell').length`) };
  });
  const timed = await page(options, async ({ run }) => {
    await run(DRIVE(dy, dx, false));
    await sleep(500);
    return run(`new Promise(done => {
      let frames = 0; const start = performance.now(); __m.renders = [];
      const frame = () => { frames++; if (performance.now() - start < 5000) __raf(frame); else done({ renders: __m.renders, secs: (performance.now() - start) / 1000, frames }); };
      __raf(frame);
    })`, true);
  });
  return { ...check, p50: median(timed.renders), p95: pct(timed.renders, 0.95), max: Math.max(...timed.renders), fps: timed.frames / timed.secs, perSec: timed.renders.length / timed.secs };
}

async function scrolling() {
  const rows = [];
  for (const [name, dy, dx] of SPEEDS) {
    const m = await middle(k => scrollRun(dy, dx, { shot: !k && dy === 120 ? `scroll-${label}.png` : undefined }), r => r.p95);
    rows.push([name, m.cells, m.created, ms(m.p50), ms(m.p95), ms(m.max), m.fps.toFixed(0), m.perSec.toFixed(0), m.runs]);
  }
  table('Scrolling diagonally (render in ms)', ['speed', 'cells', 'new/frame', 'p50', 'p95', 'worst', 'fps', 'renders/s', 'runs, p95'], rows);
}

// ---------------------------------------------------------------- keys
// the change has been rendered (or, after 5 seconds, is not going to be: the count of samples then fails the run)
const rendered = async b => { for (let k = 0; k < 100 && (await b.run('__m.waiting()')); k++) await sleep(50); };

// Real key presses, 300 ms apart (the processor idles in between, as between a person's keys).
async function timeKeys(b, keys, signature) {
  await b.run('__m.samples = []');
  for (const k of keys) {
    await b.run(`__m.arm(() => ${signature})`);
    await b.key(k, { wait: false });
    await sleep(300);
    await rendered(b);
  }
  const samples = await b.run('__m.samples');
  if (samples.length !== keys.length) throw new Error(`INVALID: ${samples.length} changes seen for ${keys.length} keys (${signature})`);
  if (!(await b.run(`__m.onScreen(document.querySelector('.editor'))`))) throw new Error('INVALID: the active cell is not on screen');
  return samples;
}
const summary = samples => {
  const total = samples.map(s => s.total);
  return { total: median(total), p95: pct(total, 0.95), max: Math.max(...total), render: median(samples.map(s => s.js + s.layout)) };
};

const SELECTION = `document.querySelector('.namebox').value + document.querySelector('.editor').style.cssText`;
const times = (n, ...keys) => Array.from({ length: n }, (_, k) => keys[k % keys.length]);

async function keys() {
  const cases = [
    ['arrow keys, no scrolling', SELECTION, times(20, 'ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowRight'), async () => {}],
    ['arrow down at the bottom edge (scrolls)', SELECTION, times(20, 'ArrowDown'), async b => { for (let k = 0; k < 40; k++) await b.key('ArrowDown'); }],
    ['Page Down (every cell new)', SELECTION, times(20, 'PageDown'), async () => {}],
    ['typing into a cell', `document.querySelector('.bar').value`, 'abcdefghijklmnopqrst'.split(''), async b => { await b.key('ArrowRight'); await b.key('='); }]
  ];
  const rows = [];
  for (const [name, signature, list, prepare] of cases) {
    const m = await middle(() => page({}, async b => {
      await prepare(b);
      return summary(await timeKeys(b, list, signature));
    }), r => r.total);
    rows.push([name, ms(m.total), ms(m.p95), ms(m.max), ms(m.render), m.runs]);
  }
  table('Key until rendered (ms), 20 keys', ['', 'median', '19th of 20', 'worst', 'render', 'runs, median'], rows);
}

// ---------------------------------------------------------------- committing an edit
// Types into `cell` and presses Enter, seven times; only Enter is timed. `watch` is a visible cell that must change.
// `column` is where the dependents are, to count how many values really changed.
const COMMITS = [
  { name: 'long chain (A1)', right: 0, texts: ['5', '8'], watch: () => watchRow * 100, column: 0 },
  { name: 'fan-out (B1)', right: 1, texts: ['5', '8'], watch: () => watchRow * 100 + 2, column: 2 },
  { name: 'large range sums (G1)', right: 6, texts: ['5', '8'], watch: () => 3, column: 3 },
  { name: 'make / break a 10,000-cell cycle', right: 0, texts: ['=A10000', '1'], watch: () => watchRow * 100, column: 0 }
];

async function commitRun(c, options) {
  return page(options, async b => {
    for (let k = 0; k < c.right; k++) await b.key('ArrowRight');
    const column = `Array.from({ length: __spreadsheet.sheet.rows }, (_, r) => { const v = __spreadsheet.sheet.value(r * 100 + ${c.column}); return v?.error ?? v; })`;
    await b.run('__m.samples = []');
    let changed;
    for (let k = 0; k < 7; k++) {
      await b.type(c.texts[k % 2]);
      if (!k) await b.run(`__m.was = ${column}`);
      await b.run(`__m.arm(() => __m.cell(${c.watch()})?.textContent)`);
      await b.key('Enter', { wait: false });
      await sleep(600);
      await rendered(b);
      if (!(await b.run(`__m.onScreen(__m.cell(${c.watch()}))`))) throw new Error('INVALID: the changed cell is not on screen');
      if (!k) {
        changed = await b.run(`(() => { const now = ${column}; return now.filter((v, r) => v !== __m.was[r]).length; })()`);
        if (options.shot) await b.screenshot(path.join(SHOTS, options.shot));
      }
      await b.key('ArrowUp');
    }
    const s = await b.run('__m.samples');
    if (s.length !== 7) throw new Error(`INVALID: ${s.length} changes seen for 7 commits (${c.name})`);
    return { changed, recalculated: s[0].cells, total: median(s.map(x => x.total)), max: Math.max(...s.map(x => x.total)), recalc: median(s.map(x => x.recalc)), js: median(s.map(x => x.js)), layout: median(s.map(x => x.layout)) };
  });
}

async function commits() {
  const rows = [];
  for (const c of COMMITS) {
    const shot = k => (!k ? `commit-${c.right}-${c.texts[0].length > 1 ? 'cycle' : 'edit'}-${label}.png` : undefined);
    const m = await middle(k => commitRun(c, { shot: shot(k) }), r => r.total);
    rows.push([c.name, m.recalculated.toLocaleString('en-US'), m.changed.toLocaleString('en-US'), ms(m.recalc), ms(m.js), ms(m.layout), ms(m.total), ms(m.max), m.runs]);
  }
  table('Enter until rendered (ms), median of 7 commits', ['edit', 'recalculated', 'values changed*', 'recalc', 'kyvo', 'layout', 'total', 'worst', 'runs, total'], rows);
  console.log('* values that changed in the column that depends on the edit');
  const full = await middle(() => page({}, async ({ run }) => ({ t: await run(`(() => { const t = performance.now(); __spreadsheet.sheet.recalculateAll(); return performance.now() - t; })()`) })), r => r.t);
  console.log(`Recalculating every formula from scratch, with no dependency tracking to narrow it: ${ms(full.t)} ms (runs ${full.runs})`);
}

// ---------------------------------------------------------------- memo off
const PLACES = [['top left: 40 large summaries in view', null], ['row 9,990: a 10,000-deep chain in view', 'A9990'], ['column BA: no formulas in view', 'BA100']];

async function goTo(b, name) {
  if (!name) return;
  await b.run(`document.querySelector('.namebox').focus()`);
  await b.type(name);
  await b.key('Enter');
  await sleep(500);
}

async function memo() {
  const rows = [];
  for (const [name, to] of PLACES) {
    const line = [name];
    for (const on of [1, 0]) {
      const m = await middle(() => page({ query: `memo=${on}` }, async b => {
        await goTo(b, to);
        return summary(await timeKeys(b, times(10, 'ArrowRight', 'ArrowLeft'), SELECTION));
      }), r => r.total);
      line.push(ms(m.render), ms(m.total));
    }
    rows.push(line);
  }
  table('Moving the selection, memo on and off (ms)', ['view', 'on: render', 'until rendered', 'off: render', 'until rendered'], rows);
  const line = [];
  for (const on of [1, 0]) {
    const m = await middle(() => commitRun(COMMITS[0], { query: `memo=${on}` }), r => r.total);
    line.push([on ? 'on' : 'off', ms(m.recalc), ms(m.js), ms(m.layout), ms(m.total)]);
  }
  table('Committing the chain edit, memo on and off (ms)', ['memo', 'recalc', 'kyvo', 'layout', 'total'], line);
}

// ---------------------------------------------------------------- what a screenful of cells costs
const SIZES = [[411, 800], [1280, 800], [1600, 1000], [2560, 1440]];

async function cells() {
  const rows = [];
  // a phone is one size: its own
  for (const [width, height] of onPhone ? [[0, 0]] : SIZES) {
    const line = [onPhone ? 'this phone' : `${width} x ${height}`];
    for (const components of [1, 0]) {
      const options = { ...(!onPhone && { width, height, mobile: width < 500 }), query: `components=${components}` };
      // a re-render in which almost nothing differs: what running and comparing everything costs
      const still = await middle(() => page(options, async b => {
        const count = await b.run(`document.querySelectorAll('.cell').length`);
        if (!onPhone && width < 500 && components && throttle === 1) await b.screenshot(path.join(SHOTS, 'phone-width.png'));
        return { count, ...summary(await timeKeys(b, times(20, 'ArrowDown', 'ArrowUp'), SELECTION)) };
      }), r => r.render);
      const scroll = await middle(() => scrollRun(120, 88, options), r => r.p95);
      if (components) line.push(still.count);
      line.push(ms(still.render), ms(scroll.p50), ms(scroll.p95), scroll.fps.toFixed(0));
    }
    rows.push(line);
  }
  table('A component per cell, or plain elements (render in ms; scrolling 5 rows and 1 column a frame)',
    ['window', 'cells at rest', 'components: still', 'scroll p50', 'p95', 'fps', 'plain: still', 'scroll p50', 'p95', 'fps'], rows);
}

// ---------------------------------------------------------------- flinging with a finger (phone)
// A touch fling through the browser's input pipeline. The browser scrolls ahead of the page's own rendering, so what
// matters is how far the grid moved between two renders: more than the extra cells rendered beyond each edge (4 rows,
// 2 columns) means a strip without cells may have shown. That is worked out from positions, not seen.
async function flings() {
  const rows = [];
  for (const [name, dx, dy, speed] of [['down, gentle', 0, 1, 2000], ['down, hard', 0, 1, 8000], ['across, hard', 1, 0, 8000], ['diagonal, hard', 1, 1, 8000]]) {
    const m = await middle(k => page({}, async ({ page: tab, run, screenshot }) => {
      const at = await run(`(() => { const r = document.querySelector('.grid').getBoundingClientRect(); return { x: Math.round(r.left + r.width * 0.75), y: Math.round(r.top + r.height * 0.8) }; })()`);
      await run(`(() => { const g = document.querySelector('.grid'); const f = __m.fling = { ms: [], dy: [], dx: [] }; let top = g.scrollTop, left = g.scrollLeft;
        __m.after = () => { f.ms.push(__m.renders.at(-1)); f.dy.push(Math.abs(g.scrollTop - top)); f.dx.push(Math.abs(g.scrollLeft - left)); top = g.scrollTop; left = g.scrollLeft; }; })()`);
      for (let n = 0; n < 4; n++) {
        await tab.send('Input.synthesizeScrollGesture', { x: at.x, y: at.y, xDistance: -dx * 250, yDistance: -dy * 450, speed, gestureSourceType: 'touch', preventFling: false });
        await sleep(speed > 4000 ? 150 : 400);
      }
      await sleep(2500);
      const f = await run('__m.fling'), end = await run(`(() => { const g = document.querySelector('.grid'); return { top: g.scrollTop, left: g.scrollLeft }; })()`);
      if (!f.ms.length || (dy && !end.top) || (dx && !end.left)) throw new Error(`INVALID fling: nothing scrolled (${name})`);
      if (await run('__m.holes()')) throw new Error('INVALID fling: the grid did not fill in after stopping');
      if (!k && name === 'diagonal, hard') await screenshot(path.join(SHOTS, `fling-${label}.png`));
      return { renders: f.ms.length, p50: median(f.ms), p95: pct(f.ms, 0.95), dy: Math.max(...f.dy), dx: Math.max(...f.dx), past: f.ms.filter((_, i) => f.dy[i] > 96 || f.dx[i] > 176).length, end };
    }), r => r.p95);
    rows.push([name, m.renders, ms(m.p50), ms(m.p95), m.dy.toFixed(0), m.dx.toFixed(0), m.past, `${m.end.top.toFixed(0)}, ${m.end.left.toFixed(0)}`, m.runs]);
  }
  table('Flinging (render in ms; px moved between two renders)', ['fling', 'renders', 'p50', 'p95', 'most down', 'most across', 'renders past the margin', 'ended at', 'runs, p95'], rows);
}

(async () => {
  site = fs.mkdtempSync(path.join(os.tmpdir(), 'kyvo-spreadsheet-'));
  try {
    await buildApp({ prod: true, outdir: site });
    fs.mkdirSync(SHOTS, { recursive: true });
    if (onPhone) {
      device = await phone(site);
      console.log(`${device.name}, battery ${device.temperature()} C`);
    } else console.log(`${os.cpus()[0].model}, headless Chrome, ${SCREEN.width}x${SCREEN.height}${throttle > 1 ? `, ${throttle}x CPU slowdown` : ''}`);
    await page({}, async ({ run }) => {
      console.log(await run(`document.querySelector('.status').textContent`));
      if (!onPhone) return;
      const g = await run(`(() => { const g = document.querySelector('.grid'); return { w: g.clientWidth, h: g.clientHeight, vw: innerWidth, vh: innerHeight, cells: document.querySelectorAll('.cell').length }; })()`);
      console.log(`screen ${g.vw}x${g.vh}, grid ${g.w}x${g.h}, ${g.cells} cells rendered`);
      SPEEDS[2] = ['a whole screen a frame', g.h - 24, g.w - 48];
      watchRow = 9;
    });
    for (const [name, part] of [['scroll', scrolling], ['fling', onPhone && flings], ['keys', keys], ['commit', commits], ['memo', memo], ['cells', cells]]) {
      if (part && (!only || only === name)) await part();
    }
    if (onPhone) console.log(`\nbattery ${device.temperature()} C`);
    console.log(`\nscreenshots: ${SHOTS}`);
  } finally {
    if (device) await device.close();
    fs.rmSync(site, { recursive: true, force: true });
  }
})().catch(e => { console.error(e.message); process.exitCode = 1; });
