# Helpers API

```js
import { listen, debounced, lazy, Exit, classes } from './kyvo/helpers.js';
```

| | Signature | What it does | Adds |
|---|---|---|---:|
| [`classes`](#classes) | `classes(...names)` | Joins the class names that apply. | about 30 B |
| [`listen`](#listen) | `listen(ctx, target, event, fn, opts?)` | An event listener that exists while the component does. | about 40 B |
| [`debounced`](#debounced) | `debounced(ctx, fn, ms, key?)` | A stable, debounced trigger whose pending call is never lost. | about 120 B |
| [`lazy`](#lazy) | `lazy(load, Loading?, Failed?)` | A component whose code loads on first render. | about 160 B |
| [`Exit`](#exit) | `<Exit tag? ...>{children}</Exit>` | A wrapper that keeps removed keyed children until their exit animation ends. | about 420 B |

Each is plain code built on the core, and costs nothing in a bundle that doesn't import it (sizes are brotli; see
[Setup and builds](../guides/setup.md#size)). `listen`, `debounced` and `lazy` are built on
[`ctx.effect`](core.md#ctxeffect), so they count as effects: call them unconditionally, at the top of the body.

## `classes`

```js
classes(...names) → string
```

```jsx
<li class={classes('row', props.selected && 'selected', s.editing && 'editing')} />
```

Joins the names with spaces, skipping anything falsy, so a condition can be written inline with `&&`. It takes strings
only: there are no array or object forms.

## `listen`

```js
listen(ctx, target, event, fn, opts?) → undefined
```

```jsx
function Dialog(props, ctx) {
  listen(ctx, document, 'keydown', e => { if (e.key === 'Escape') props.onClose(); });
  listen(ctx, window, 'resize', () => props.onResize(innerWidth), { passive: true });
  return <div role="dialog">...</div>;
}
```

Adds `fn` as a listener on `target` (any `EventTarget`: `window`, `document`, an element, a `MediaQueryList`...) after
the component's first render, and removes it when the component is removed. `opts` goes to both calls.

- **`fn` is the first render's function**, kept for the component's whole life: read `props.x` inside it, not
  destructured names. `target`, `event` and `opts` are the first render's too; to follow a changing target, render a
  component per target or key it. A development build [warns](errors.md#stale-prop-warning) if `fn` uses a
  destructured prop that has since changed.
- To listen only some of the time, render a component only while the listener should exist:
  `{app.modal && <Confirm id={app.modal.id} />}`.
- **Types:** the event name completes for `window`, `document` and elements, and `fn` gets the matching event type.

## `debounced`

```js
debounced(ctx, fn, ms, key?) → trigger
```

```jsx
const search = debounced(ctx, e => { app.query = e.target.value; }, 200);
<input type="search" oninput={search} />
```

Returns a function that waits until it hasn't been called for `ms` milliseconds, then calls the **latest** `fn` with
the **most recent** call's arguments.

- **The trigger is stable:** the same function on every render, so it can be passed as a handler or prop.
- **A pending call is never lost.** When the component is removed, every pending call runs once, immediately. That
  makes it safe for saves: an edit made just before navigating away is still saved.
- **`key`** names an independent timer. A second `debounced` in one component needs one, and a development build throws
  if one is used twice in a render. A key may change between renders: give a save the id it belongs to
  (`String(entry.id)`) so one item's pending save never replaces another's.
- `ms` is read when a key is first used. The timer lives on `ctx`, so it never causes a render by itself. There's no
  public flush or cancel.
- **Events:** a debounced handler runs after dispatch, when `e.currentTarget` is `null`. Use `e.target`, or pass the
  value instead of the event.

## `lazy`

```js
lazy(load, Loading?, Failed?) → component
```

```jsx
const Stats = lazy(() => import('./pages/stats.js'), Loading, Failed);

// same props and children as the real page
<Stats range="week" />
<a href="#/stats" onmouseenter={Stats.preload}>Stats</a>
```

Returns a component whose code is loaded the first time it renders. With a bundler that splits on `import()`, that
keeps a route out of the first download ([Code splitting](../guides/code-splitting.md)).

- **`load`** returns a promise of the component, or of a module whose `default` export is it. A throw counts as a
  failed load.
- **`Loading`** is rendered (with no props) while loading; **`Failed`** with `{ error, retry }` if the load fails.
  Without them, nothing is rendered.
- **Loads once**, however many instances render. After a failure every instance renders `Failed`; nothing retries by
  itself, and `retry()` loads again.
- **`L.preload()`** starts the load early and returns its promise. Call it on hover or focus.
- **Types:** the component has the props of the one it loads; `Failed` receives `LazyFailure`.

## `Exit`

```jsx
<Exit tag="ul" class="toasts">{toasts.map(t => <Toast key={t.id} toast={t} />)}</Exit>
<Exit>{open && <section key="panel">...</section>}</Exit>
```

Renders a wrapper element (`tag`, default `'div'`; `ref` and every other prop go to it) and keeps a keyed child that
has left `children` on the page until its exit animation finishes. When a keyed child disappears:

1. `Exit` keeps rendering it with its **last props**, after the nearest earlier sibling still shown.
2. It sets `data-exit` (the key) and `inert` on the child's element, so the stylesheet can animate it and nothing can
   click, focus or read it.
3. Once every animation and transition on that element (`getAnimations()`) has finished, it removes the child.

- **No animation** (no `[data-exit]` rule, or reduced motion turning it off): the child goes on the next frame.
- **A key that comes back** while leaving keeps its element and state; its exit is cancelled.
- **Unkeyed children** are removed at once. An element created and removed in the same frame just goes.
- **Requirements:** each child renders exactly one DOM node, nothing else adds nodes to the wrapper (children are
  matched to its `childNodes` by position), and a leaving child must be drawable from its last props.

```css
/* forwards: no flash back before removal */
.toasts [data-exit] { animation: slide-out .25s forwards }
@media (prefers-reduced-motion: reduce) { [data-exit] { animation: none } }
```

Entering is plain CSS; see [Animations](../guides/animations.md).
