// How long a render takes, in headless Chrome with a production build.
//   node measure.js          the four iterations at this machine's speed (the middle of three runs each)
//   node measure.js 4        the same with a 4x CPU slowdown, a rough stand-in for a mid-range phone
//   node measure.js limits   how far each thing can be pushed while the page stays smooth, at both speeds (about 10 minutes)
//                            (add part of a row's name to run only that row: node measure.js limits tiles)
// Smooth: a typical render under 16.7 ms, at least 58 frames a second, and the page keeping up with the data it is sent.
// A "render" is a kyvo flush plus a forced layout (see instrument.js); paint is not included.
const fs = require('fs'), os = require('os'), path = require('path');
const { buildApp } = require('./build.js');
const { launchChrome } = require('../../../../../test/artifact/cdp.js');

const sleep = ms => new Promise(r => setTimeout(r, ms));
const smooth = (m, rate) => !!m && m.work.p50 <= 16.7 && m.fps >= 58 && m.ticksPerSec >= rate * 0.95;

// One page load in a fresh browser. Null when the page is too busy to answer.
async function measure(site, query, throttle, ms) {
  const chrome = await launchChrome(), page = chrome.page;
  const run = async (expression, awaitPromise) => (await page.send('Runtime.evaluate', { expression, awaitPromise, returnByValue: true })).result.value;
  const work = async () => {
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
    if (throttle > 1) await page.send('Emulation.setCPUThrottlingRate', { rate: throttle });
    await page.send('Page.navigate', { url: `file://${site}/index.html?${query}` });
    while (!(await run('window.__ready === true'))) await sleep(100);
    await sleep(2500);
    return run(`window.__measure(${ms})`, true);
  };
  let timer;
  try {
    return await Promise.race([work(), new Promise(resolve => { timer = setTimeout(resolve, 60000, null); })]);
  } finally { clearTimeout(timer); await chrome.close(); }
}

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
async function limit(site, query, start, max, throttle) {
  const ok = async n => smooth(await measure(site, query(n), throttle, 4000), +new URLSearchParams(query(n)).get('rate'));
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

(async () => {
  const mode = process.argv[2];
  const site = fs.mkdtempSync(path.join(os.tmpdir(), 'kyvo-dashboard-'));
  try {
    await buildApp({ prod: true, outdir: site });
    if (mode === 'limits') {
      console.log('smooth up to'.padEnd(36) + 'full speed'.padStart(14) + '4x slowdown'.padStart(14));
      const only = (process.argv[3] || '').toLowerCase();
      for (const [name, query, start, max] of LIMITS.filter(l => l[0].toLowerCase().includes(only))) {
        const full = await limit(site, query, start, max, 1), slow = await limit(site, query, start, max, 4);
        console.log(name.padEnd(36) + full.padStart(14) + slow.padStart(14));
      }
      return;
    }
    const throttle = +mode || 1;
    console.log(`CPU slowdown ${throttle}x\niteration   render p50   p95 (ms)   fps   DOM nodes`);
    for (const iter of [1, 2, 3, 4]) {
      // single runs vary by several milliseconds, so report the middle one of three
      const runs = [];
      for (let k = 0; k < 3; k++) runs.push(await measure(site, `iter=${iter}`, throttle, 6000));
      const m = runs.sort((a, b) => a.work.p50 - b.work.p50)[1];
      console.log([String(iter).padEnd(9), m.work.p50.toFixed(1).padStart(12), m.work.p95.toFixed(1).padStart(10), String(m.fps).padStart(7), String(m.domNodes).padStart(10)].join(' '));
    }
  } finally { fs.rmSync(site, { recursive: true, force: true }); }
})();
