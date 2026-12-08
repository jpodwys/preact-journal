# Getting started

kyvo is two ES modules with no dependencies. You copy them into your project and your bundler builds them along with
your code. Nothing is pre-built, so your build decides how it is minified, and development checks are kept or removed in
the same pass as the rest of your app.

## 1. Add the files

Copy `core.js` and `helpers.js` into your source tree, side by side. These docs assume `src/kyvo/`:

```
src/
  kyvo/
    core.js        render, store, watch (and ctx.state, ctx.effect on every component)
    helpers.js     listen, debounced, lazy, Exit (each costs nothing unless imported)
    jsx.js         one line you add (step 2), so JSX needs no import
    core.d.ts      types: optional, never bundled
    helpers.d.ts
  main.js
index.html
```

`core.js` carries code adapted from Preact. Keep [`THIRD-PARTY-NOTICES.md`](../THIRD-PARTY-NOTICES.md) with any copy of it.

The `.d.ts` files are optional. With them next to the `.js` files, editors autocomplete and check kyvo code even in plain
JavaScript. See [TypeScript](guides/typescript.md).

## 2. Configure the build

kyvo needs three things from your bundler:

- **JSX that calls kyvo's `h`.** JSX compiles to calls to a function, and kyvo's is named `h`. You never call it
  yourself. kyvo has no fragments, so no fragment factory is needed.
- **`h` added to every file that uses JSX**, so you never have to import it. esbuild's `inject` option does this from a
  one-line file:

  ```js
  // src/kyvo/jsx.js
  export { h } from './core.js';
  ```

- **A `__DEV__` constant.** Every development check is wrapped in `typeof __DEV__ === 'undefined' || __DEV__`. Define
  it as `false` for production and the minifier deletes them. Leave it undefined (or `true`) while developing.

With esbuild:

```js
// build.js: `node build.js` for development, `PROD=1 node build.js` for production
const prod = process.env.PROD === '1';

require('esbuild').build({
  entryPoints: ['src/main.js'],
  outfile: 'dist/app.js',
  bundle: true,
  loader: { '.js': 'jsx' },        // JSX in .js files
  jsx: 'transform',
  jsxFactory: 'h',
  inject: ['src/kyvo/jsx.js'],      // adds `import { h }` to each file that uses JSX
  define: { __DEV__: prod ? 'false' : 'true' },
  minify: prod,
  ...(prod && { mangleProps: /^_/ }),   // optional: shortens kyvo's internal `_` fields, about 30 B
}).catch(() => process.exit(1));
```

`inject` adds the import only to files that use JSX, and the bundle is exactly the same size as with imports written by
hand.

Other bundlers work the same way: set the JSX factory to `h`, have the build add `import { h }` (Vite:
`esbuild: { jsxInject: "import { h } from '/src/kyvo/core.js'" }`), and define `__DEV__`. Without that, import `h` in
each file that uses JSX. If you use `mangleProps`, every
chunk must come from one build so the mangled names agree (see [Builds and size](reference/build.md)).

## 3. Write a component

```html
<!-- index.html -->
<!doctype html>
<meta charset="utf-8">
<title>Hello kyvo</title>
<body>
  <script src="dist/app.js"></script>
</body>
```

```jsx
// src/main.js
import { render } from './kyvo/core.js';

function Greeting(props, ctx) {
  const s = ctx.state({ name: '' });
  return (
    <div>
      <input placeholder="Your name" value={s.name} oninput={e => { s.name = e.currentTarget.value; }} />
      <p>Hello, {s.name || 'stranger'}.</p>
    </div>
  );
}

render(<Greeting />, document.body);
```

Build it and open `index.html`. Typing updates the greeting.

What happened:

- A component is a plain function `(props, ctx) => element`. It runs again on every render.
- `ctx.state({ name: '' })` returns this component's own state: a plain object that keeps its value across renders.
  The initial object is used on the first render only.
- Assigning `s.name` schedules a render on the next animation frame. kyvo re-runs every component from the root and
  changes only the parts of the page that differ.
- Event handlers use the browser's own names and events: `oninput`, `onclick`, `onsubmit`. `onInput` works too.

## 4. Share state between components

State that more than one component reads goes in a `store` that each of them imports:

```jsx
// src/state.js
import { store } from './kyvo/core.js';
export const app = store({ user: null, theme: 'light' });
```

```jsx
// anywhere
import { app } from './state.js';

const ThemeToggle = () => (
  <button onclick={() => { app.theme = app.theme === 'light' ? 'dark' : 'light'; }}>
    Theme: {app.theme}
  </button>
);
```

There is nothing to subscribe to and no provider to wrap the app in. Every render re-runs every component, so any
component that reads `app.theme` shows the current value.

The one rule to learn on day one: **replace values, never mutate them.** kyvo sees assignments, not changes inside an
object or array:

```js
app.items = [...app.items, item];   // seen: schedules a render
app.items.push(item);               // not seen (a development build throws here, because stored values are frozen)
```

## Next

- [Tutorial](tutorial.md): build a small app with lists, forms, persistence, effects and animations.
- [The mental model](concepts/mental-model.md): what happens between a write and the screen, and where each kind of
  state belongs.
- [Coming from React](coming-from-react.md), if that is where your habits come from.
