// usage: node size.js   (from this folder)  ->  the framework's production size: minified, __DEV__ false, brotli q11.
// Named imports, like a real tree-shaken app (a namespace import would add esbuild's __export helper).
const esbuild = require('esbuild'), zlib = require('zlib'), path = require('path');
const br = b => zlib.brotliCompressSync(b, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } }).length;
const root = path.resolve(__dirname, '..');
function measure(label, code, extra = {}) {
  const r = esbuild.buildSync({
    stdin: { contents: code, resolveDir: root, loader: 'js' }, bundle: true, minify: true, format: 'iife',
    write: false, define: { __DEV__: 'false' }, logLevel: 'error', ...extra
  });
  const out = r.outputFiles[0].contents;
  console.log(label.padEnd(36), String(out.length).padStart(6), 'raw', String(br(Buffer.from(out))).padStart(6), 'brotli');
}
const keep = 'globalThis.__x = ';
const CORE = `import { h, render, store, watch, state, effect } from './core.js'; ${keep} [h, render, store, watch, state, effect];`;
const ALL = `import { h, render, store, watch, state, effect } from './core.js'; import { listen, debounced } from './helpers.js'; ${keep} [h, render, store, watch, state, effect, listen, debounced];`;
const EVERY = `import { h, render, store, watch, state, effect, ref } from './core.js'; import { classes, listen, debounced, lazy, Exit } from './helpers.js'; ${keep} [h, render, store, watch, state, effect, ref, classes, listen, debounced, lazy, Exit];`;
measure('kyvo core (h, render, store, watch, state, effect)', CORE);
measure('kyvo core + helpers', ALL);
measure('kyvo core, mangled _', CORE, { mangleProps: /^_/ });
measure('kyvo core + helpers, mangled _', ALL, { mangleProps: /^_/ });
measure('kyvo core + every helper, mangled _', EVERY, { mangleProps: /^_/ });
measure('kyvo core + ref()', `import { h, render, store, watch, state, effect, ref } from './core.js'; ${keep} [h, render, store, watch, state, effect, ref];`);
measure('kyvo core + classes()', `import { h, render, store, watch, state, effect } from './core.js'; import { classes } from './helpers.js'; ${keep} [h, render, store, watch, state, effect, classes];`);
measure('kyvo core + lazy()', `import { h, render, store, watch, state, effect } from './core.js'; import { lazy } from './helpers.js'; ${keep} [h, render, store, watch, state, effect, lazy];`);
measure('kyvo core + Exit()', `import { h, render, store, watch, state, effect } from './core.js'; import { Exit } from './helpers.js'; ${keep} [h, render, store, watch, state, effect, Exit];`);

// How much of kyvo the smallest apps ship, how much of the whole core that leaves out, and what they ship with tree shaking alone.
const fs = require('fs'), specialize = require('../specialize'), core = path.join(root, 'core.js');
const APPS = {
  'a static <h1>': ['h, render', `render(<h1>Hello</h1>, document.body);`],
  'a counter with store': ['h, render, store', `const s = store({ n: 0 }); const App = () => <button onclick={() => s.n++}>{s.n}</button>; render(<App/>, document.body);`],
  'a counter with state': ['h, render, state', `const App = () => { const s = state({ n: 0 }); return <button onclick={() => s.n++}>{s.n}</button>; }; render(<App/>, document.body);`],
  'store, state, effect and ref': ['h, render, store, state, effect, ref', `const g = store({ n: 0 }); const App = () => { const s = state({ n: 0 }), r = ref(() => ({})); effect(() => { r.a = 1; }); return <button onclick={() => s.n++}>{s.n + g.n}</button>; }; render(<App/>, document.body);`]
};
(async () => {
  const options = { bundle: true, minify: true, mangleProps: /^_/, format: 'esm', write: false, define: { __DEV__: 'false' }, jsxFactory: 'h', logLevel: 'error' };
  const source = fs.readFileSync(core, 'utf8');
  const size = async (names, contents) => {
    const only = { name: 'core', setup(b) { b.onLoad({ filter: /[\\/]core\.js$/ }, () => ({ contents, loader: 'js' })); } };
    const r = await esbuild.build({ ...options, stdin: { contents: `export { ${names} } from './core.js';`, resolveDir: root }, plugins: [only] });
    return br(Buffer.from(r.outputFiles[0].text.replace(/export\s*\{[^}]*\};?\s*$/, '')));   // the export list is not kyvo's
  };
  const whole = await size('h, render, store, watch, state, effect, ref', source);
  console.log(`\nThe whole core, mangled _: ${whole} brotli\n${'an app that is'.padEnd(32)}   ships   left out   (tree shaking alone ships)`);
  for (const [name, [names, app]] of Object.entries(APPS)) {
    let need;
    await esbuild.build({ ...options, stdin: { contents: `import { ${names} } from './core.js'; ${app}`, resolveDir: root, loader: 'jsx' }, plugins: [specialize({ log: n => { need = n; } })] });
    const ships = await size(names, specialize.specialized(source, { ...need, ...Object.fromEntries(specialize.RECORDED.map(k => [k, false])) }));
    console.log(name.padEnd(32), String(ships).padStart(7), String(whole - ships).padStart(10), String(await size(names, source)).padStart(12));
  }
})();
