// Checks kyvo-left-out.json with data nobody thought of.   npm run fuzz:kyvo
//
// record.js leaves out the parts of kyvo that no test needed, so a part can be missing because no test gave the app the data that
// needs it. This drives the whole app at random, once on all of kyvo and once on kyvo as it ships, and compares what is on
// // screen after every step. A difference fails. It also names any part that was needed but made no difference. It also names any part that was needed but made no difference.
//
//   SEEDS=100 STEPS=60    how much to run (these are the defaults)
//   SEED=26               only this seed, to repeat a failure: a seed always does the same
//   ALSO=SVG,WATCH        leaves out more, to try a part before removing it
const fs = require('fs');
const http = require('http');
const path = require('path');
const esbuild = require('esbuild');
const { esbuildOptions } = require('../../build-options');
const { record, leaveOut } = require('../../client/packages/kyvo/record');
const { launchChrome } = require('../artifact/cdp');

const root = path.resolve(__dirname, '../..');
const { SEED, ALSO } = process.env, SEEDS = +process.env.SEEDS || 100, STEPS = +process.env.STEPS || 60;
const seeds = SEED === undefined ? Array.from({ length: SEEDS }, (_, i) => i) : [+SEED];
const leftOut = require('../../kyvo-left-out.json').concat(ALSO ? ALSO.split(',') : []);
// With one of these gone the app visibly breaks. If that is not noticed, neither would anything else be.
const NEEDED = 'SVG', PROBE_SEEDS = [0, 1, 2, 3];

const fakeIdb = {
  name: 'fake-idb',
  setup (build) {
    const real = path.join(root, 'client/js/idb.js');
    build.onLoad({ filter: /[\\/]idb\.js$/ }, a => a.path === real ? { contents: fs.readFileSync(path.join(__dirname, 'idb.js'), 'utf8'), loader: 'js' } : undefined);
  }
};

// The shipped options, but readable, so that an error says something.
const bundle = async (plugins, dev) => (await esbuild.build({
  ...esbuildOptions,
  minifyWhitespace: false,
  minifySyntax: false,
  mangleProps: undefined,
  define: { __DEV__: String(dev) },
  plugins: [fakeIdb, ...plugins],
  entryPoints: [path.join(__dirname, 'app.js')],
  write: false,
  logLevel: 'warning'
})).outputFiles[0].text;

const firstDifference = (a, b) => a.trace.findIndex((s, i) => s.screen !== b.trace[i].screen);

function explain (seed, full, shipped) {
  const n = firstDifference(full, shipped), a = full.trace[n].screen, b = shipped.trace[n].screen;
  let at = 0;
  while(a[at] === b[at]) at++;
  const near = s => JSON.stringify(s.slice(Math.max(0, at - 100), at + 100));
  return `\nseed ${seed}: the screen differs after step ${n}\n`
    + full.trace.slice(Math.max(0, n - 5), n + 1).map((s, i) => `  ${Math.max(0, n - 5) + i}. ${s.did}`).join('\n')
    + `\n  all of kyvo:   ${near(a)}\n  as it ships:   ${near(b)}\n  again:         SEED=${seed} STEPS=${STEPS} npm run fuzz:kyvo`;
}

(async () => {
  const builds = {
    full: await bundle([], false),
    shipped: await bundle([leaveOut(leftOut)], false),
    recording: await bundle([record()], true),
    broken: await bundle([leaveOut([...new Set([...leftOut, NEEDED])])], false)
  };
  const server = http.createServer((req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost'), name = pathname.slice(1);
    const js = name === 'page.js' ? fs.readFileSync(path.join(__dirname, 'page.js')) : name.endsWith('.js') && builds[name.slice(0, -3)];
    res.setHeader('Content-Type', js ? 'text/javascript' : 'text/html');
    res.end(js || `<!doctype html><title>${name}</title><link rel="icon" href="data:,"><style>#et, #ed { min-height: 20px } svg { width: 24px; height: 24px }</style>
      <body><script src="/page.js"></script><script src="/${name}.js"></script></body>`);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const chrome = await launchChrome(), { page } = chrome;
  await page.send('Page.enable');
  let loaded = () => {};
  page.on('Page.loadEventFired', () => loaded());

  // A page per run, since the app keeps its state in its modules.
  const run = async (build, seed) => {
    const load = new Promise(r => { loaded = r; });
    const { errorText } = await page.send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/${build}?seed=${seed}&steps=${STEPS}` });
    if(errorText) throw new Error(`${build}: ${errorText}`);
    await load;
    const { result, exceptionDetails } = await page.send('Runtime.evaluate', { expression: 'fuzz()', awaitPromise: true, returnByValue: true });
    if(exceptionDetails) throw new Error(`${build}, seed ${seed}: ${exceptionDetails.exception.description || exceptionDetails.text}`);
    return result.value;
  };

  let failed = 0;
  const fail = message => { failed++; console.error(message); };
  try {
    const needs = {}, broke = {};
    for(const seed of seeds) {
      const full = await run('full', seed), shipped = await run('shipped', seed), recording = await run('recording', seed);
      if(firstDifference(full, shipped) >= 0) fail(explain(seed, full, shipped));
      for(const name in recording.needs) {
        const n = needs[name] ||= { seeds: 0, byUser: 0 }, byUser = seed % 2 === 0;
        n.seeds++;
        // The example to show is one a user can get to, if there is one.
        if(n.seeds === 1 || byUser && !n.byUser) Object.assign(n, recording.needs[name], { seed });
        if(byUser) n.byUser++;
      }
      full.trace.forEach((s, n) => { const e = s.screen.split('\nerrors: ')[1]; if(e) broke[e] ||= `seed ${seed}, step ${n} (${s.did})`; });
    }
    console.log(`${seeds.length} seeds of ${STEPS} steps: ${failed ? failed + ' differ' : 'the same on all of kyvo and on kyvo as it ships'}`);
    for(const e in broke) console.log(`the app threw, on both: ${e}\n  first in ${broke[e]}`);
    for(const name of leftOut) {
      const n = needs[name];
      if(n) console.log(`${name} is left out, and was needed in ${n.seeds} of ${seeds.length} seeds, ${n.byUser} of them with only what a user can do: ${n.why}\n  see seed ${n.seed}, step ${n.step}`);
    }
    if(SEED === undefined && !leftOut.includes(NEEDED)) {
      let seen = 0;
      for(const seed of PROBE_SEEDS) if(firstDifference(await run('full', seed), await run('broken', seed)) >= 0) seen++;
      if(!seen) fail(`Leaving out ${NEEDED} too made no difference, so this run proves nothing.`);
    }
  } finally {
    await chrome.close();
    server.close();
  }
  process.exitCode = failed ? 1 : 0;
})().catch(e => { console.error(e); process.exit(1); });
