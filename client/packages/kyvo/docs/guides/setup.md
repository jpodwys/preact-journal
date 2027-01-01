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
  record.js      optional esbuild plugins for smaller production builds (below), never bundled
  specialize.js  used by record.js to switch parts of the core off, never bundled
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

**It is only as reliable as your tests are thorough.** A part of the core is left out when no test needed it. Code your tests never run,
or data they never give it, is not counted, and can behave wrongly in production without an error.

[`record.js`](../../record.js) has two esbuild plugins. `record()` goes in a test build: the whole core, which logs the parts that run
needs. `leaveOut(names)` goes in the build you ship. They need `acorn`. The app's code doesn't change.

### 1. Record

Build your tests with `__DEV__` defined as `true` and `plugins: [record()]`, and run them. The first time a line needs a part, the page
logs `KYVO_USED <SWITCH> <why> @<where>`. Collect the runner's output and write down the parts that never appeared:

```js
const { SWITCHES } = require('./src/kyvo/specialize');
const used = new Set([...output.matchAll(/KYVO_USED (\w+)/g)].map(m => m[1]));
fs.writeFileSync('kyvo-left-out.json', JSON.stringify(SWITCHES.filter(n => !used.has(n)), null, 2) + '\n');
```

`<where>` is a list of `line:column` places in the test bundle. With a source map it tells you which line of your app needs a part, as
[`test/record.js`](https://github.com/jpodwys/preact-journal/blob/master/test/record.js) does for the journal. If you change that line to
need less, add tests for the new code first: a part is only known to be unneeded where a test ran.

Take `ROOTS` only from a test that starts the app the way it ships: specs that mount and unmount always need it.

### 2. Build

```js
plugins: [require('./src/kyvo/record').leaveOut(require('./kyvo-left-out.json'))],
```

Commit the file. A change in what you ship then shows up in a diff, and the machine that builds needs no browser.

### 3. Test what you ship

Give your ordinary test builds `leaveOut` too (without `ROOTS`, if specs mount and unmount). In a development build each part left out
has a check, and a test that needs one throws:

```
kyvo: watch is called, but this build leaves out WATCH, which that needs. ...
```

Record again when that happens. To save having to remember, record before each push (from a git `pre-push` hook) or in CI, and fail if
the file changes.

| Left out when no test | Switch in `core.js` |
|---|---|
| gives an effect deps | `EFFECT_DEPS` |
| uses a string style, or a custom property in a style object | `ANY_STYLE` |
| sets a `value` or `checked` that may depend on the order it is applied in | `LATE_VALUES` |
| sets `list`, `form`, `innerHTML` or `outerHTML`, or gives an HTML element's `width`, `height`, `spellcheck`, `draggable` or `translate` a string | `SPECIAL_ATTRS` |
| gives an element that is already there its first style object, takes one or part of one off, or has a `null` in one | `LOOSE_STYLES` |
| moves a keyed child, or replaces several children at once in a way that could be noticed | `MOVES` |
| passes `state` a function or `ref` a plain value | `INITS` |
| renders an `<svg>` | `SVG` |
| calls `watch` | `WATCH` |
| calls `render` with nothing, or with a second element | `ROOTS` |
| takes a ref off an element that stays | `REF_CHANGES` |
| gives a key that is `null` or `NaN` | `ODD_KEYS` |
| has other code reorder an element's children, or add or take out nodes where kyvo then adds or replaces one | `STRAYS` |
| takes an attribute or handler off an element that stays, or gives one that is `null`, `undefined` or `false` | `UNSET` |
| calls `watch` twice on one store | `WATCHERS` |

### What to watch

- **`MOVES`, `LATE_VALUES` and `LOOSE_STYLES` are kept when in doubt.** Whether they matter can depend on the browser, so only what is known
  to be harmless counts as not needing them: replacing plain elements that hold no focus, for one, or the value of an ordinary text input. A
  `<select>` or a component with an effect among several keyed siblings that change together keeps `MOVES` in.
- **A few things are not seen at all:** a component, or a cleanup, that looks through the page during an update (how much of it is already
  updated can differ), and an element changed with `Reflect` (it is
  frozen in development, which `Reflect` does not report).
- **Some parts depend on data.** `ODD_KEYS` (a key from saved or fetched data that is `null`) and `LOOSE_STYLES` (a style value that is
  sometimes `null`) are needed only if a test supplies such data. When unsure, delete the name from the file and keep it deleted.
- **`STRAYS` depends on code that is not in your tests:** a browser extension, say. Without it kyvo leaves children that such code reordered
  as they are, and may add a new child after a node it does not know. If your page has a drag and drop library or an editor that kyvo
  renders into, test that they work together, or keep it.
- **It saves little, and not always anything.** A few hundred bytes at most, and compression can move the result by some tens of bytes
  either way.
- **The whole app must be in the test run's reach.** Code that arrives separately, from a script tag say, has to be exercised too.

### Why tests, and not tree shaking?

kyvo uses both. Tree shaking drops what you never import, so a helper you don't use costs nothing. But it works on whole functions, and
most of what's left of kyvo is one function calling another on every render. The code that moves a keyed child sits inside the code that
updates any children. Every app calls that, so a bundler has to keep all of it.

We could have made each part something you import or switch on. Then you'd have to know which parts your app needs, and forgetting one
would be a bug.

So the build works it out. We found static analysis too unreliable for this, and landed on a test-driven approach. Your tests already run
your app, so kyvo watches them and keeps the parts they needed. The catch is that it only knows what your tests show it, which is why
development builds throw when a part you left out turns out to be needed.

## Skipping components that have not changed

Off by default, and it adds nothing to the bundle while it is. `specialize({ memo: true })` or `leaveOut(names, { memo: true })` turns it on, for about
215 B: a component then runs only when its props or a store or `state` value it read has changed. Use it in development as well, where a
component that depends on anything else [throws](../reference/errors.md#skipped-but-would-have-changed). It pays off with many hundreds of components on screen; read
[what it asks of an app](../design/render-ideas.md#7-memo-and-partial-renders-behind-a-flag-built-off-by-default) first.

## Size

Production (minified, `__DEV__` false), brotli at quality 11, measured by [`test/size.js`](../../test/size.js):

| Bundle | Brotli |
|---|---:|
| Core: `render`, `store`, `watch`, `state`, `effect` | 1,765 B |
| Core, `_` fields mangled | 1,735 B |
| Core and every helper, mangled | 2,448 B |

| Helper | Adds |
|---|---:|
| `classes` | about 30 B |
| `listen` | about 40 B |
| `debounced` | about 120 B |
| `lazy` | about 150 B |
| `Exit` | about 500 B |

`state`, `effect` and `ref` are separate imports and tree-shake individually, so an app that only uses stores leaves them out (about 155 B less), and `ref` adds about 15 B to the core when it is used. A helper that's not imported adds nothing. Inside an app's bundle, compression across the whole file usually shaves a
little more.

### The smallest apps

How much of kyvo each app ships, not counting the app's own code, once the build
[leaves out what the app does not use](#leaving-out-what-an-app-does-not-use). The whole core is 1,810 B, measured the same way (`_` fields
mangled). The more an app uses, the less is left out:

| App | kyvo you ship | Left out of the core |
|---|---:|---:|
| A static `<h1>` | 1,007 B | 803 B |
| A counter with `store` | **1,109 B** | 701 B |
| A counter with `state` | 1,140 B | 670 B |
| `store`, `state`, `effect` and `ref` together | 1,236 B | 574 B |

Without the recording step, tree shaking alone gets these apps to between 1.5 and 1.8 KB.

These apps need none of the optional parts, so this is as small as kyvo gets for what they use. A larger app keeps the parts it needs: a
keyed list whose items move, for one, needs the code that moves them.
