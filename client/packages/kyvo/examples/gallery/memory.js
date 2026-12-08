// Whether visiting scenarios over and over leaves anything behind: each visit mounts a scenario (its timers, listeners,
// effects, debounced saves, refs) and leaving removes it, so every cleanup path runs many times.
//   node memory.js          30 rounds of every scenario, in a production build in headless Chrome
//   node memory.js 100      100 rounds
// After each round it returns to the first scenario, forces a garbage collection and counts what is still reachable:
// the JavaScript heap, DOM nodes (attached or not) and listeners. A leak shows as a count that keeps climbing.
const path = require('path');
const { execFileSync } = require('child_process');
const { launchChrome } = require('../../../../../test/artifact/cdp.js');

const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const rounds = +process.argv[2] || 30;
  execFileSync('node', [path.join(__dirname, 'build.js'), 'app'], { env: { ...process.env, PROD: '1' }, stdio: 'inherit' });
  const chrome = await launchChrome(), page = chrome.page;
  const run = async expression => {
    const r = await page.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const errors = [];
  page.on('Runtime.exceptionThrown', p => errors.push(p.exceptionDetails.exception?.description || p.exceptionDetails.text));
  try {
    await page.send('Runtime.enable');
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
    await page.send('Page.navigate', { url: `file://${path.join(__dirname, 'index.html')}#/hello` });
    for (let t = 0; !(await run(`document.querySelectorAll('nav a').length > 0`)); t++) { if (t > 100) throw new Error('the gallery did not start'); await sleep(100); }
    const ids = await run(`[...document.querySelectorAll('nav a')].map(a => a.getAttribute('href').slice(2))`);
    // Long enough for a scenario's effects to run and its timers to tick a few times.
    const visit = id => run(`new Promise(done => { location.hash = '#/${id}'; setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(done)), 150); })`);
    const count = async () => {
      await page.send('HeapProfiler.collectGarbage');
      const { usedSize } = await page.send('Runtime.getHeapUsage'), c = await page.send('Memory.getDOMCounters');
      return { mb: usedSize / 1048576, nodes: c.nodes, listeners: c.jsEventListeners };
    };

    console.log(`${ids.length} scenarios, ${rounds} rounds (${ids.length * rounds} mounts and removals)\nround   heap MB   DOM nodes   listeners`);
    const rows = [];
    for (let k = 0; k <= rounds; k++) {
      if (k) for (const id of ids.slice(1).concat(ids[0])) await visit(id);
      const c = await count();
      rows.push(c);
      if (k < 3 || k % Math.max(1, Math.floor(rounds / 10)) === 0 || k === rounds) {
        console.log(`${String(k).padStart(5)} ${c.mb.toFixed(2).padStart(9)} ${String(c.nodes).padStart(11)} ${String(c.listeners).padStart(11)}`);
      }
    }
    // The first round loads what is only loaded once (lazy chunks, caches); compare from the end of the second.
    const a = rows[2], b = rows[rows.length - 1], n = rounds - 2;
    console.log(`round 2 -> ${rounds}: heap ${(b.mb - a.mb).toFixed(2)} MB (${((b.mb - a.mb) * 1024 / n).toFixed(1)} KB a round), nodes ${b.nodes - a.nodes}, listeners ${b.listeners - a.listeners}`);
    if (errors.length) console.log(`page errors: ${errors.length}\n  ${[...new Set(errors)].slice(0, 5).join('\n  ')}`);
  } finally { await chrome.close(); }
})().catch(e => { console.error(e.message); process.exitCode = 1; });
