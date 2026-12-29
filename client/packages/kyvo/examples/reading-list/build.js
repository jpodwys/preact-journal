// usage: node build.js test        bundle the specs (dev) -> test/bundle.spec.js
//        PROD=1 node build.js test minified, __DEV__=false
//        node build.js app         app bundle -> dist/app.js (open index.html)
//        MEMO=1 ...                 with kyvo's MEMO on: components that have not changed are skipped
// The source imports './kyvo/core.js' and './kyvo/helpers.js', as the tutorial does; here they resolve to this package's
// own files, so the example always runs the current kyvo.
const esbuild = require('esbuild'), path = require('path'), specialize = require('../../specialize');
const [mode] = process.argv.slice(2), prod = process.env.PROD === '1';
const kyvo = { name: 'kyvo', setup(b) {
  b.onResolve({ filter: /\/kyvo\/(core|helpers)\.js$/ }, a => ({ path: path.join(__dirname, '../..', path.basename(a.path)) }));
  b.onResolve({ filter: /^\.\/(core|helpers)\.js$/ }, a => a.importer.endsWith(path.join('kyvo', 'jsx.js')) ? { path: path.join(__dirname, '../..', path.basename(a.path)) } : undefined);
} };
// Builds leave out what the app does not use of kyvo; a dev build checks that nothing left out is needed. The specs get the app's core.
const trim = specialize({ entryPoints: [path.join(__dirname, 'src/main.js')], memo: process.env.MEMO === '1' });
// Dev builds are strict, as ES modules are: without it a write to a frozen object is silently ignored instead of throwing.
const common = { ...(prod ? {} : { banner: { js: '"use strict";' } }),
  bundle: true, format: 'iife', loader: { '.js': 'jsx' }, jsx: 'transform', jsxFactory: 'h',
  inject: [path.join(__dirname, 'src/kyvo/jsx.js')], plugins: [kyvo, trim],
  define: { __DEV__: prod ? 'false' : 'true' }, ...(prod ? { minify: true, mangleProps: /^_/ } : {}) };
const job = mode === 'app'
  ? { entryPoints: [path.join(__dirname, 'src/main.js')], outfile: path.join(__dirname, 'dist/app.js') }
  : { entryPoints: [path.join(__dirname, 'test/reading-list.spec.js')], outfile: path.join(__dirname, 'test/bundle.spec.js') };
esbuild.build({ ...common, ...job }).catch(() => process.exit(1));
