// usage: node build.js app          dev build -> dist/app.js (then open index.html)
//        PROD=1 node build.js app   minified, __DEV__ false (use this to look at performance)
//        MEMO=1 ...                 with kyvo's MEMO on: components that have not changed are skipped
const esbuild = require('esbuild'), fs = require('fs'), path = require('path'), specialize = require('../../specialize');

// `outdir` gets a whole runnable copy of the page, for the test and the measurement script.
function buildApp({ prod = false, outdir, memo = false } = {}) {
  const site = outdir || __dirname;
  if (outdir) for (const f of ['index.html', 'instrument.js', 'theme.css']) fs.copyFileSync(path.join(__dirname, f), path.join(outdir, f));
  return esbuild.build({
    // Dev builds are strict, as ES modules are: without it a write to a frozen object is silently ignored instead of throwing.
    ...(prod ? {} : { banner: { js: '"use strict";' } }),
    entryPoints: [path.join(__dirname, 'src/main.js')], outfile: path.join(site, 'dist/app.js'), bundle: true, format: 'iife',
    loader: { '.js': 'jsx' }, jsx: 'transform', jsxFactory: 'h', inject: [path.join(__dirname, '../jsx.js')], define: { __DEV__: prod ? 'false' : 'true' }, minify: prod, logLevel: 'error',
    plugins: [specialize({ memo })]   // leaves out what the app does not use of kyvo
  });
}

module.exports = { buildApp };

if (require.main === module) buildApp({ prod: process.env.PROD === '1', memo: process.env.MEMO === '1' }).catch(() => process.exit(1));
