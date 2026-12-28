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
  specialize.js  an optional esbuild plugin for smaller production builds (below), never bundled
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

## Leaving out what an app does not use

**Experimental.** The plugin decides from your source what your app can need, and that is a best guess: more than one review has found
programs where it left out something it should not have. Run your tests against a [development build](#development-with-the-plugin),
and remove the plugin if anything behaves differently with it.

[`specialize.js`](../../specialize.js) is an optional esbuild plugin that makes builds smaller. It reads the
whole app and drops the parts of the core the app cannot reach. The app's code doesn't change. It needs `acorn`:

```js
plugins: [require('./src/kyvo/specialize')()],
```

| Left out when the app never | Switch in `core.js` |
|---|---|
| gives an effect deps | `EFFECT_DEPS` |
| uses a style that isn't an object literal of plain properties | `ANY_STYLE` |
| sets `checked`, or `value` on anything but a plain text input or button input | `LATE_VALUES` |
| sets `list`, `form`, `innerHTML` or `outerHTML` | `SPECIAL_ATTRS` |
| has an element whose style can go away, lose a key or hold `null` | `LOOSE_STYLES` |
| has a keyed child that can change position (as in any keyed list), or keyed siblings with refs or effects | `MOVES` |
| passes `state` a function or `ref` a plain value | `INITS` |
| has an `<svg>` | `SVG` |
| calls `watch` | `WATCH` |
| calls `render` in more than one place, or with anything but one fixed element (`render(null, el)` to unmount, say) | `ROOTS` |
| has an element whose ref can go away while the element stays | `REF_CHANGES` |
| has a key that is, or could be, `null` or `NaN` (as `key={item.id}` could) | `ODD_KEYS` |

Each part goes only when the plugin concludes that it's unused. Code it can't follow, such as a spread of parsed data or a
component looked up in a table, keeps the part in. It can follow props through your own components, `Exit` and `lazy`. To see what was kept and why, pass `specialize({ log: console.log })`.

The plugin follows changes made to props by name (`props.style.top = x`), not through another name for part of them
(`const s = props.style; s.top = x`, or the same with an element's `.props`). Don't change props that way. A development build
freezes each element's props and style, so there such a write throws in strict code (ES modules), and is ignored in other code.

To read the app it builds it once more, with your other plugins. Their `onStart`, `onResolve` and `onLoad` run in that pass too; `onEnd` and `onDispose` don't.

One visible difference: a styled element whose values are all `null` has no `style` attribute, where the full core leaves an
empty one. Only a CSS selector such as `[style]` could tell.

`test/specialize-random.js` checks all of this by running random apps on both cores and comparing what they do.

How you write the markup should not matter: wrapping, unwrapping, conditions, variables, arrays of fixed length and components
of your own are all followed, and `test/specialize-edits.js` checks that. One thing does matter. A bare `{value}` in front of
an element with a key could be an array, which would shift that element, so the code that moves keys stays in. If it is text,
say so: `` {`${value}`} ``.

It reads the whole app on every build. For generated apps on a cloud machine that took about 0.1 s more at 100 components
and 0.3 to 0.7 s at 1,000. What a large app saves is another matter: one use anywhere keeps a part in, so expect less as an app
grows. Spreading unknown data onto an element, `<div {...data}>`, keeps the most (seven parts), and that includes a component library's.

### Development with the plugin

A development build (`__DEV__` defined as `true`) gets the same core as production, with a check for each part left out. If the app turns
out to need one, it throws:

```
kyvo: the element with key "2" moves, but specialize.js left out MOVES, which that needs. ...
```

A check only sees code that runs. The check for keyed reordering is also incomplete: it sees an element change position, but not every
case where the order of effects, cleanups or browser events differs, so some of those change behaviour without an error.

The plugin decides from the app as production builds it, so code that only exists in development can't bring a part back; if only such
code needs it, it throws too. Without a `__DEV__` definition nothing is left out.

A test bundle should get the core the app ships with, so pass the app's entry: `specialize({ entryPoints: ['src/main.js'] })`. The plugin
needs esbuild's `build` or `context`; `buildSync` has no plugins. If your code isn't bundled in one build (a component arrives from a
script tag, say), don't use it: it can only see what esbuild bundles.

## Size

Production (minified, `__DEV__` false), brotli at quality 11, measured by [`test/size.js`](../../test/size.js):

| Bundle | Brotli |
|---|---:|
| Core: `render`, `store`, `watch`, `state`, `effect` | 1,738 B |
| Core, `_` fields mangled | 1,715 B |
| Core and every helper, mangled | 2,420 B |

| Helper | Adds |
|---|---:|
| `classes` | about 30 B |
| `listen` | about 40 B |
| `debounced` | about 120 B |
| `lazy` | about 150 B |
| `Exit` | about 400 B |

`state`, `effect` and `ref` are separate imports and tree-shake individually, so an app that only uses stores leaves them out (about 155 B less), and `ref` adds about 15 B to the core when it is used. A helper that's not imported adds nothing. Inside an app's bundle, compression across the whole file usually shaves a
little more.

### The smallest apps

How much of an app is kyvo, not counting the app's own code (`_` fields mangled). The last column is with
[`specialize.js`](#leaving-out-what-an-app-does-not-use):

| App | kyvo alone | With the plugin |
|---|---:|---:|
| A static `<h1>` | 1,409 B | 1,085 B |
| A counter with `store` | 1,528 B | **1,182 B** |
| A counter with `state` | 1,564 B | 1,206 B |
| `store`, `state`, `effect` and `ref` together | 1,697 B | 1,306 B |

These apps need none of the parts the plugin can leave out, so this is as small as kyvo gets. A larger app keeps the parts it uses: a
keyed list, for one, needs the code that moves keyed children.
