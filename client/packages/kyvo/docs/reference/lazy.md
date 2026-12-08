# `lazy`

```js
import { lazy } from './kyvo/helpers.js';

lazy(load, Loading?, Failed?) → component
```

Returns a component whose code is loaded the first time it renders. With a bundler that splits on `import()`, that
keeps a route's code out of the first download.

```jsx
const Stats = lazy(() => import('./pages/stats.js'), Loading, Failed);

<Stats range="week" />                          // same props and children as the real page
<a href="#/stats" onmouseenter={Stats.preload}>Stats</a>
```

## Parameters

- **`load`**: a function returning a promise of the component, or of a module whose `default` export is the component.
  If it throws, that counts as a failed load.
- **`Loading`** (optional): a component rendered (with no props) while loading. Without it, nothing is rendered.
- **`Failed`** (optional): a component rendered with `{ error, retry }` if the load fails. Without it, nothing is
  rendered.

## Returns

A component `L` that renders the loaded component with its own props and children, and has one method:

- **`L.preload()`**: starts the load if it has not started, and returns its promise. Use it on hover or focus.

## Behavior

- **Loads once**, the first time any instance renders (or `preload()` is called), however many instances there are.
  Instances rendered later share the result.
- Each instance writes to its own `ctx.state` when the load settles, because a write is what schedules a render.
- **After a failure** every instance renders `Failed`. Nothing retries on its own. `retry()` clears the failure and loads
  again (calling `load` again).
- It uses one [`ctx.effect`](ctx-effect.md) per instance, so it follows the usual effect rules.

## Types

The returned component has exactly the props type of the component it loads, plus `preload()`. `Failed` receives
`LazyFailure`: `{ error: unknown; retry(): void }`.

## Size

About 160 B (brotli) in a bundle that imports it.

See also: [Code splitting](../guides/code-splitting.md)
