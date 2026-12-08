# Builds and size

kyvo ships as source. Your bundler compiles it with your app, so the same build settings apply to both.

## What a build needs

| Setting | Why | esbuild |
|---|---|---|
| JSX factory `h` | JSX compiles to `h(...)` calls | `jsx: 'transform', jsxFactory: 'h'` (plus `loader: { '.js': 'jsx' }` for JSX in `.js` files) |
| `import { h }` added to files that use JSX | so no file has to import it | `inject: ['src/kyvo/jsx.js']`, a file containing `export { h } from './core.js';` |
| `__DEV__` | `false` removes every development check | `define: { __DEV__: 'false' }` for production |
| `mangleProps: /^_/` (optional) | renames kyvo's internal `_` fields: about 30 B smaller | `mangleProps: /^_/` |

## `__DEV__`

Every development check in kyvo is written as:

```js
if (typeof __DEV__ === 'undefined' || __DEV__) { ... }
```

- **Production:** define `__DEV__` as `false`. The minifier removes the checks entirely.
- **Development:** define it as `true`, or leave it undefined. Code run without a bundler (a test runner, a plain ES
  module in a browser) does not throw a `ReferenceError`, because of the `typeof` guard; it simply runs with every check
  on.

What development builds add, all removed in production:

- deep-freezing of values assigned to stores and `ctx.state`;
- the `ctx.state` duplicate-slot check;
- the effect-order checks (count and swap);
- the duplicate-key check;
- the checks on what a component returns and what may be a child;
- the style check;
- the `watch`-during-render check;
- the render-loop guard;
- the `debounced` duplicate-key check.

Every message is listed in [Dev errors](errors.md).

Run your test suite against both a development and a production build. Code that works only with the checks in place
(or only without them) is a bug in one of the two.

## `mangleProps`

kyvo's internal fields start with `_`. Mangling them shortens the bundle slightly. The names must agree across every
file that touches them, so when code splitting, mangle only in a single build that produces every chunk; never mangle
chunks in separate builds. Avoid `_`-prefixed names of your own on objects kyvo owns (`ctx`, vnodes).

## Code splitting

Use one build with `splitting: true`, `format: 'esm'` and an `outdir`. See [Code splitting](../guides/code-splitting.md#the-build).

## Size

Production (minified, `__DEV__` false), brotli at quality 11, measured by `node test/size.js`:

| Bundle | Brotli |
|---|---:|
| Core: `render`, `store`, `watch`, `ctx.state`, `ctx.effect` (and `h`, for JSX) | 1,756 B |
| Core, `_` fields mangled | 1,729 B |
| Core and every helper, mangled | 2,404 B |

What each helper adds to the mangled core, when imported:

| Helper | Adds |
|---|---:|
| `listen` | about 40 B |
| `debounced` | about 120 B |
| `lazy` | about 160 B |
| `Exit` | about 420 B |

A helper that is not imported adds nothing. These are kyvo's own sizes; inside an app's bundle, compression across the
whole file usually shaves a little more.

The `.d.ts` files are never bundled.

See also: [Getting started](../getting-started.md#2-configure-the-build) · [Dev errors](errors.md)
