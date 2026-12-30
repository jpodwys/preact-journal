// Records which parts of kyvo the app needs while its tests run, and writes the ones none of them needed to
// kyvo-left-out.json, which the build reads.   npm run record:kyvo   (.githooks/pre-push runs it too)
// Then prints what each needed part costs, and which lines need it.
//
// The two runs go at once. Each only prints what it needed; this process alone writes the file.
const { spawn } = require('child_process');
const fs = require('fs');
const { SourceMap } = require('module');
const path = require('path');
const zlib = require('zlib');
const esbuild = require('esbuild');
const { minify } = require('terser');
const { esbuildOptions, terserOptions } = require('../build-options');
const { leaveOut } = require('../client/packages/kyvo/record');
const { SWITCHES } = require('../client/packages/kyvo/specialize');

const root = path.resolve(__dirname, '..');

// The innermost place outside kyvo, as { file, line }.
function source (map, dir, at) {
  for (const place of at.split(',')) {
    const [line, column] = place.split(':').map(Number);
    const { originalSource, originalLine } = map.findEntry(line - 1, column - 1);
    const file = originalSource && path.relative(root, path.resolve(dir, originalSource)).split(path.sep).join('/');
    if (file && !/packages\/kyvo\/|node_modules\//.test(file)) return { file, line: originalLine + 1 };
  }
}

const run = (label, suite) => new Promise((resolve, reject) => {
  const env = { ...process.env, KYVO: 'record' };
  delete env.SPECS; delete env.GREP; delete env.BOOT_ENTRY;   // each would record from less than, or other than, the app
  const child = spawn(process.execPath, [path.join(__dirname, 'run.js'), suite, 'dev'], { env });
  let out = '';
  child.stdout.on('data', d => { out += d; });
  child.stderr.on('data', d => { out += d; });
  child.on('error', reject);
  child.on('close', status => {
    if (status !== 0) { process.stdout.write(out); return reject(new Error(`record: the ${label} failed`)); }
    const dir = path.join(__dirname, '.build', suite + '-dev');
    const map = new SourceMap(JSON.parse(fs.readFileSync(path.join(dir, 'bundle.js.map'), 'utf8')));
    resolve([...out.matchAll(/KYVO_USED (\w+) ([^\n]*) @([\d:,]*)/g)]
      .map(([, name, why, at]) => ({ name, why, at: source(map, dir, at) })));
  });
});

// The app's JavaScript as it ships, without these parts of kyvo.
async function size (names) {
  const built = await esbuild.build({ ...esbuildOptions, entryPoints: [path.join(root, 'client/js/index.js')], write: false, plugins: [leaveOut(names)] });
  const { code } = await minify(built.outputFiles[0].text, terserOptions());
  return zlib.brotliCompressSync(code, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } }).length;
}

(async () => {
  const [boot, specs] = await Promise.all([run('boot tests', 'boot'), run('specs', 'specs')]);
  // Specs mount and unmount as they like, so ROOTS is taken from the boot tests alone: only they start the app as it ships.
  const needs = [...boot, ...specs.filter(n => n.name !== 'ROOTS')];
  const leftOut = SWITCHES.filter(name => !needs.some(n => n.name === name));
  const needed = SWITCHES.filter(name => !leftOut.includes(name));
  fs.writeFileSync(path.join(root, 'kyvo-left-out.json'), JSON.stringify(leftOut, null, 2) + '\n');

  const now = await size(leftOut), saves = {};
  await Promise.all(needed.map(async name => { saves[name] = now - await size([...leftOut, name]); }));
  console.log(`needed (${needed.length} of ${SWITCHES.length}), with what leaving out that one alone would save:`);
  for (const name of needed.sort((a, b) => saves[b] - saves[a])) {
    console.log(`\n${name}  ${saves[name]} B`);
    const places = new Map();
    for (const { name: n, why, at } of needs) if (n === name) {
      const place = at ? `${at.file}:${at.line}` : '(place unknown)';
      if (!places.has(place)) places.set(place, { at, why });
    }
    for (const [place, { at, why }] of places) {
      console.log(`  ${place}  ${why}`);
      if (at) console.log(`      ${fs.readFileSync(path.join(root, at.file), 'utf8').split('\n')[at.line - 1].trim().slice(0, 120)}`);
    }
  }
  console.log(`\nleft out (${leftOut.length}): ${leftOut.join(' ')}`);
  console.log('Only what the tests ran is counted: add tests for new code before trusting that a part is not needed.');
})().catch(e => { console.error(e.message); process.exitCode = 1; });
