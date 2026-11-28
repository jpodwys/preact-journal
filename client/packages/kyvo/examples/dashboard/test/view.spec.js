// The sorted view starts each sort from its last result. It must still equal a sort from scratch.
//   node --test test/view.spec.js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const esbuild = require('esbuild');

test('the view equals a fresh filter and sort, through price changes, new sort columns and new filters', async () => {
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'kyvo-view-')), 'data.js');
  await esbuild.build({ entryPoints: [path.join(__dirname, '../src/shared/data.js')], outfile: out, bundle: true, format: 'cjs', logLevel: 'error' });
  global.requestAnimationFrame = () => {};       // store writes ask for a render; there is nothing to render here
  const { app, U, init, view } = require(out);
  init({ N: 400 });
  const data = require(out);
  let seed = 7;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const fresh = () => {
    const key = app.sortKey, dir = app.sortDir, text = app.filter.toLowerCase();
    const ids = data.U.map((u, i) => i).filter(i => {
      const u = data.U[i];
      return (!app.sector || u.sector === app.sector) && (!text || u.symL.includes(text) || u.nameL.includes(text));
    });
    return ids.sort((a, b) => ['sym', 'name', 'sector'].includes(key)
      ? (data.U[a][key] < data.U[b][key] ? -dir : data.U[a][key] > data.U[b][key] ? dir : a - b)
      : (app.quotes[b][key] - app.quotes[a][key]) * -dir || a - b);
  };
  for (let step = 0; step < 200; step++) {
    // a few prices move, rounded coarsely so that ties happen
    app.quotes = app.quotes.map(q => (random() < 0.1 ? { ...q, pct: Math.round(random() * 5), vol: Math.round(random() * 5) } : q));
    app.rev++;
    if (step % 9 === 0) app.sortKey = ['pct', 'vol', 'sector', 'name', 'sym'][(random() * 5) | 0];
    if (step % 13 === 0) app.sortDir = -app.sortDir;
    if (step % 31 === 0) app.filter = ['', 'a', 'sys', 'zz'][(random() * 4) | 0];
    assert.deepEqual(view(), fresh(), `step ${step}, by ${app.sortKey}`);
  }
});
