# Code splitting

Splitting an app so each route's code loads when it is first visited needs three things: a way to load a component
on demand, a plan for state that lives in code that has not loaded, and a build that produces the files.

Before you split: every chunk is an extra request, a chunk the entry imports adds a round trip, and an app that works
offline must precache every chunk. For a small app, one file is often faster. The splitting example measured its own
case: the first download was 21% smaller, but visiting every page cost 737 more bytes in total.

## Routes: `lazy`

```jsx
import { lazy } from './kyvo/helpers.js';

const Loading = () => <p class="loading">Loading…</p>;
const Failed = ({ error, retry }) => <p>Could not load this page. <button onclick={retry}>Try again</button></p>;

export const Stats = lazy(() => import('./pages/stats.js'), Loading, Failed);
```

`Stats` is an ordinary component with the same props and children as the page it loads. A router renders it without
knowing it is lazy:

```jsx
const routes = { '/': Notes, '/stats': Stats };
const Page = routes[app.route] || NotFound;
return <Page params={app.params} />;
```

- The bundler turns `import('./pages/stats.js')` into a separate file; `lazy` fetches it the first time `Stats` renders.
- It loads once, however many instances render. While loading it shows `Loading` (nothing, if you pass none).
- If the load fails it shows `Failed` with `{ error, retry }`. A failure is never retried automatically; `retry()`
  tries again.
- `Stats.preload()` starts the load early and returns the promise. Call it on hover or focus of a link:

  ```jsx
  <a href="#/stats" onmouseenter={Stats.preload} onfocus={Stats.preload}>Stats</a>
  ```

`load` may return the component itself or a module whose default export it is. `lazy` adds about 160 B (brotli) to a
bundle that uses it.

## State that loads later

kyvo has no store registry. A `store()` is just an object, and a write to any store re-renders the app. So a route's
code can create its own store when it loads, and its components read it:

```js
// pages/stats.js (loaded on demand)
import { store } from '../kyvo/core.js';
export const stats = store({ range: 'week', ... });
```

Two things are left to the app:

- **Load saved data when the store is created.** A `watch` added later misses earlier writes, so read from storage as
  part of creating the store, then add the watch that saves it.
- **Reaching stores whose code never loaded.** A "sign out" or "reset" action must clear data for every feature,
  including ones not loaded this session, whose saved data is still in storage. Give every feature's storage key a
  common prefix and have the reset remove every key with that prefix.

The splitting example does both in a `slice()` helper of about ten lines (`examples/splitting/src/session.js`):

```js
const PREFIX = 'app:';
const resets = [];

export function slice(name, init) {
  const key = PREFIX + name;
  let saved;
  try { saved = JSON.parse(localStorage.getItem(key)); } catch (e) { /* unreadable: start fresh */ }
  const state = store({ ...init(), ...saved });                         // load saved data as it is created
  watch(state, () => localStorage.setItem(key, JSON.stringify(state)));  // then save every write
  resets.push(() => Object.assign(state, init()));
  return state;
}

export function resetAll() {
  resets.forEach(reset => reset());                                      // slices that loaded
  Object.keys(localStorage).filter(k => k.startsWith(PREFIX))           // and the saved data of those that did not
    .forEach(k => localStorage.removeItem(k));
}
```

A page then creates its state with `export const stats = slice('stats', () => ({ range: 'week' }));`.

## The build

One esbuild call with splitting turned on:

```js
require('esbuild').build({
  entryPoints: ['src/main.js'],
  outdir: 'dist',
  bundle: true,
  splitting: true,
  format: 'esm',                       // splitting needs ES modules
  loader: { '.js': 'jsx' }, jsx: 'transform', jsxFactory: 'h',
  inject: ['src/kyvo/jsx.js'],
  define: { __DEV__: 'false' },
  minify: true,
  mangleProps: /^_/,
});
```

- Load the entry with `<script type="module" src="dist/main.js">`. ES module chunks do not load from `file://`; serve
  the folder over HTTP.
- `mangleProps` and `define` stay consistent across chunks only because they come from one build. Never build chunks
  separately.
- The framework ends up in a chunk shared by the entry and the pages, so the first load is two round trips. Add
  `<link rel="modulepreload">` for the shared chunk to fetch both at once.

Related: [`lazy` reference](../reference/lazy.md) · `examples/splitting/` ([Examples](../examples.md)), which checks in
a real browser which files each step fetches
