// usage: node build.js app          dev build -> dist/app.js (then open index.html)
//        PROD=1 node build.js app   minified, __DEV__ false
//        node build.js test         the specs -> test/bundle.spec.js, for karma (PROD=1 for the minified bundle)
//        MEMO=1 ...                 with kyvo's MEMO on: components that have not changed are skipped
const esbuild = require('esbuild'), path = require('path'), specialize = require('../../specialize');
const [mode] = process.argv.slice(2), prod = process.env.PROD === '1';

// Production builds leave out what the app does not use of kyvo (a dev build is not touched). The specs get the core the app ships with.
const trim = specialize({ entryPoints: [path.join(__dirname, 'src/main.js')], memo: process.env.MEMO === '1' });

const entry = mode === 'test'
  ? { entryPoints: [path.join(__dirname, 'test/todomvc.spec.js')], outfile: path.join(__dirname, 'test/bundle.spec.js') }
  : { entryPoints: [path.join(__dirname, 'src/main.js')], outfile: path.join(__dirname, 'dist/app.js') };

esbuild.build({
  // Dev builds are strict, as ES modules are: without it a write to a frozen object is silently ignored instead of throwing.
  ...(prod ? {} : { banner: { js: '"use strict";' } }),
  ...entry, bundle: true, format: 'iife', loader: { '.js': 'jsx' }, jsx: 'transform', jsxFactory: 'h', inject: [path.join(__dirname, '../jsx.js')], plugins: [trim],
  // `kyvo/core` and `kyvo/helpers` are this package's own files, so the example always runs the current kyvo.
  alias: { kyvo: path.join(__dirname, '../..') },
  define: { __DEV__: prod ? 'false' : 'true' }, ...(prod && { minify: true, mangleProps: /^_/ })
}).catch(() => process.exit(1));
