// usage: node build.js test        bundle the specs (dev) -> test/bundle.spec.js
//        PROD=1 node build.js test minified, __DEV__=false
//        node build.js app         dev app bundle -> dist/app.js (open index.html)
//        MEMO=1 ...                 with kyvo's MEMO on: components that have not changed are skipped
const esbuild = require('esbuild'), path = require('path'), specialize = require('../../specialize');
const [mode] = process.argv.slice(2), prod = process.env.PROD === '1';
// Production builds leave out what the app does not use of kyvo (a dev build is not touched). The specs get the core the app ships with.
const trim = specialize({ entryPoints: [path.join(__dirname, 'src/main.js')], memo: process.env.MEMO === '1' });
// Dev builds are strict, as ES modules are: without it a write to a frozen object is silently ignored instead of throwing.
const common = { ...(prod ? {} : { banner: { js: '"use strict";' } }),
  bundle: true, format: 'iife', loader: { '.js': 'jsx' }, jsx: 'transform', jsxFactory: 'h', inject: [path.join(__dirname, '../jsx.js')], plugins: [trim],
  define: { __DEV__: prod ? 'false' : 'true' }, ...(prod ? { minify: true } : {}) };
const job = mode === 'app'
  ? { entryPoints: [path.join(__dirname, 'src/main.js')], outfile: path.join(__dirname, 'dist/app.js') }
  : { entryPoints: [path.join(__dirname, 'test/tasks.spec.js')], outfile: path.join(__dirname, 'test/bundle.spec.js') };
esbuild.build({ ...common, ...job }).catch(() => process.exit(1));
