// esbuild options for every production-shaped test mode in this directory: the shipped options (build-options.js at the
// repo root) plus what the test bundles alone need: the Buffer inject and the `global` define (fetch-mock's bundled
// whatwg-url needs them; webpack 4 polyfilled them implicitly), the SW_SOURCE define, and `__karma__` reserved from
// property mangling (boot.spec.js reads window.__karma__, which karma itself defines). fetch-mock's global polyfills are
// left out: the app ships without them, and `unsafe_arrows` makes core-js take the native Promise for a broken one and
// replace it, so the specs would not run on what production runs on.
const path = require('path');
const fs = require('fs');
const esbuild = require('esbuild');
const { esbuildOptions } = require('../build-options');

const root = path.resolve(__dirname, '..');

const noPolyfills = {
  name: 'no-global-polyfills',
  setup (build) {
    build.onResolve({ filter: /^core-js\/modules\// }, a => ({ path: a.path, namespace: 'empty' }));
    build.onLoad({ filter: /.*/, namespace: 'empty' }, () => ({ contents: '' }));
  }
};

// outDir: where generated helper files (the Buffer shim) are written.
function baseOptions (outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  const bufferShim = path.join(outDir, 'buffer-shim.js');
  fs.writeFileSync(bufferShim, "export { Buffer } from 'buffer';\n");
  const swSource = fs.readFileSync(path.join(root, 'client/js/sw.js'), 'utf8');
  return {
    ...esbuildOptions,
    inject: [bufferShim],
    plugins: [noPolyfills],
    define: { ...esbuildOptions.define, SW_SOURCE: JSON.stringify(swSource), global: 'globalThis' },
    reserveProps: /^__karma__$/,
    metafile: true,
    logLevel: 'warning'
  };
}

module.exports = { root, baseOptions, esbuild };
