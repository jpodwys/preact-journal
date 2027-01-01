// The one build for the app's browser tests: esbuild, in one of two modes.
//   dev   unminified, __DEV__ true (the store freezes what is assigned to it), strict mode
//   prod  the shipped JavaScript build: build-options.js, then terser and class name shortening (minify-like-production.js)
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');
const { esbuildOptions } = require('../build-options');
const minifyLikeProduction = require('./minify-like-production');
const { record, leaveOut } = require('../client/packages/kyvo/record');

const root = path.resolve(__dirname, '..');
const client = path.join(root, 'client');
const outRoot = path.join(__dirname, '.build');

const walk = p => fs.statSync(p).isDirectory()
  ? fs.readdirSync(p).sort().flatMap(n => n === 'packages' ? [] : walk(path.join(p, n)))   // kyvo has its own runner
  : /\.spec\.js$/.test(p) ? [p] : [];

// SPECS=components/entry,js/utils runs only the spec files under those paths (relative to client/; a path may also be
// one .spec.js file). Unset = all.
function specEntry (outDir) {
  const paths = process.env.SPECS ? process.env.SPECS.split(',').map(s => s.trim()) : ['.'];
  const files = paths.flatMap(s => walk(path.join(client, s)));
  const entry = path.join(outDir, 'entry.js');
  fs.writeFileSync(entry, ['../../fetch-setup.js', ...files].map(f => `import ${JSON.stringify(f)};`).join('\n') + '\n');
  return entry;
}

// Both modes get kyvo cut down as the app ships it; in dev it carries checks that throw if a part left out is needed. One
// difference: ROOTS stays on here, since specs mount and unmount.
const appKyvo = leaveOut(require('../kyvo-left-out.json').filter(name => name !== 'ROOTS'));

// BOOT_ENTRY=<abs path> swaps the app's entry module for another (used to prove the boot test can fail).
const bootEntry = {
  name: 'boot-entry',
  setup (build) {
    if(!process.env.BOOT_ENTRY) return;
    build.onResolve({ filter: /client[\\/]js[\\/]index\.js$/ }, () => ({ path: path.resolve(process.env.BOOT_ENTRY) }));
  }
};

// suite: 'specs' (every spec) or 'boot' (test/boot.spec.js). Returns the bundle's path.
module.exports = async function build (suite, mode) {
  const outDir = path.join(outRoot, suite + '-' + mode);
  fs.mkdirSync(outDir, { recursive: true });
  const outfile = path.join(outDir, 'bundle.js');
  const prod = mode === 'prod';
  const sw = fs.readFileSync(path.join(client, 'js/sw.js'), 'utf8');
  const shipped = prod ? esbuildOptions : {
    ...esbuildOptions,
    minifyWhitespace: false,
    minifySyntax: false,
    mangleProps: undefined,
    define: { __DEV__: 'true' },
    banner: { js: '"use strict";' }   // as ES modules are: a write to a frozen object throws instead of being ignored
  };

  await esbuild.build({
    ...shipped,
    entryPoints: [suite === 'boot' ? path.join(__dirname, 'boot.spec.js') : specEntry(outDir)],
    outfile,
    define: { ...shipped.define, SW_SOURCE: JSON.stringify(sw) },
    reserveProps: /^__karma__$/,   // boot.spec.js reads window.__karma__, which karma itself defines
    plugins: [bootEntry, process.env.KYVO === 'record' ? record() : appKyvo],
    sourcemap: process.env.KYVO === 'record' && 'external',   // test/record.js says which lines need a part
    logLevel: 'warning'
  });
  if(prod) await minifyLikeProduction(outfile);
  return outfile;
};
