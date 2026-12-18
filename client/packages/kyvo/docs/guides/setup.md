# Setup and builds

kyvo is two ES modules with no dependencies and nothing to install. You copy them into your project and your bundler
builds them with your code, so one build decides how both are minified.

## The files

```
src/kyvo/
  core.js        render, store, watch, state, effect, ref (h is the JSX factory)
  helpers.js     classes, listen, debounced, lazy, Exit (each costs nothing unless imported)
  jsx.js         export { h } from './core.js';   (one line you add, so JSX needs no import)
  core.d.ts      types: optional, never bundled
  helpers.d.ts
```

`core.js` carries code adapted from Preact: keep [`THIRD-PARTY-NOTICES.md`](../../THIRD-PARTY-NOTICES.md) with any copy
of it. The `.d.ts` files give editors autocomplete and checking, even in plain JavaScript ([TypeScript](typescript.md)).

## The build

kyvo needs three things from a bundler: JSX that calls kyvo's `h`, `import { h }` added to files that use JSX, and a
`__DEV__` constant. With esbuild, during development:

```sh
npx esbuild src/main.js --bundle --outfile=dist/app.js --loader:.js=jsx --jsx-factory=h --inject:src/kyvo/jsx.js --banner:js='"use strict";'
```

For production, add `--minify --define:__DEV__=false`, and optionally `--mangle-props=^_` (about 30 B smaller). As a
script:

```js
// build.js: `node build.js`, or `PROD=1 node build.js` for production
const prod = process.env.PROD === '1';

require('esbuild').build({
  entryPoints: ['src/main.js'],
  outfile: 'dist/app.js',
  bundle: true,
  loader: { '.js': 'jsx' },
  jsxFactory: 'h',
  inject: ['src/kyvo/jsx.js'],
  ...(!prod && { banner: { js: '"use strict";' } }),
  define: { __DEV__: prod ? 'false' : 'true' },
  minify: prod,
  ...(prod && { mangleProps: /^_/ }),
}).catch(() => process.exit(1));
```

Other bundlers work the same way: set the JSX factory to `h`, have the build add `import { h }` (Vite:
`esbuild: { jsxInject: "import { h } from '/src/kyvo/core.js'" }`), and define `__DEV__`. Without the injection, import
`h` yourself in each file that uses JSX.

## Strict mode

Make development builds strict. Development builds catch in-place changes by freezing what you assign, and outside strict mode the
browser ignores a write to a frozen object instead of throwing: `app.items[0].done = true` would do nothing at all.
ES modules are always strict, so ESM output (and Vite) needs nothing. esbuild's `iife` output, the default when it
bundles for a `<script>` tag, is not: add the `"use strict"` banner shown above. Production has no freeze, so it doesn't need it.

## How JSX works

JSX compiles to calls to `h`: `<div class="a">hi</div>` becomes `h('div', { class: 'a' }, 'hi')`. You never call it,
and with `inject` you never import it. There's no fragment factory, because kyvo has no fragments. Code that builds
elements without JSX can call `h(type, props, ...children)` directly. Only objects built by `h` are rendered as
elements, so data of the same shape (parsed JSON, say) can never be rendered as markup.

## `__DEV__`

Every development check is wrapped in `typeof __DEV__ === 'undefined' || __DEV__`:

- **Production:** define `__DEV__` as `false`, and the minifier deletes every check.
- **Development:** define it as `true`, or leave it undefined. Code run without a bundler (a plain ES module in a
  browser, a test runner) simply runs with every check on.

The checks are listed in [Dev errors](../reference/errors.md). Run your tests against both a development and a
production build: code that works only with the checks in place, or only without them, is a bug.

## `mangleProps`

kyvo's internal fields start with `_`; `mangleProps: /^_/` shortens them. The names must agree across every file, so
when code splitting, mangle only in the one build that produces every chunk. Avoid `_`-prefixed property names of your
own: the same pattern renames them too.

## Size

Production (minified, `__DEV__` false), brotli at quality 11, measured by [`test/size.js`](../../test/size.js):

| Bundle | Brotli |
|---|---:|
| Core: `render`, `store`, `watch`, `state`, `effect` | 1,749 B |
| Core, `_` fields mangled | 1,720 B |
| Core and every helper, mangled | 2,420 B |

| Helper | Adds |
|---|---:|
| `classes` | about 30 B |
| `listen` | about 40 B |
| `debounced` | about 120 B |
| `lazy` | about 160 B |
| `Exit` | about 420 B |

`state`, `effect` and `ref` are separate imports and tree-shake individually, so an app that only uses stores leaves them out (about 155 B less), and `ref` adds about 15 B to the core when it is used. A helper that's not imported adds nothing. Inside an app's bundle, compression across the whole file usually shaves a
little more.
