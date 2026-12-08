# Core API

```js
import { render, store, watch } from './kyvo/core.js';
```

| | Signature | What it does |
|---|---|---|
| [`render`](#render) | `render(vnode, host)` | Mounts or updates a tree, and makes it the root that state changes re-render. |
| [`store`](#store) | `store(obj)` | A proxy over `obj`: a changed assignment schedules a render. |
| [`watch`](#watch) | `watch(store, (key, next, prev) => {})` | Calls a function after every changed write to a store. |
| [`ctx.state`](#ctxstate) | `ctx.state(init, key?)` | A store owned by one component instance. |
| [`ctx.effect`](#ctxeffect) | `ctx.effect(fn, deps?)` | Work that starts after the commit, restarts when `deps` change, and is cleaned up on removal. |

Every behavior below is a contract that kyvo's tests check. The guides explain how to use each part; this page is the
exact behavior, edge cases included.

## `render`

```js
render(vnode, host) → undefined
```

Makes the contents of `host` (an existing element) match `vnode`, and records them as **the root**: the tree every
state change re-renders.

- **The first call for a host mounts**; later calls diff against what is there.
- **It is synchronous.** When it returns, the DOM is updated and refs and due effects have run. Tests use this to force
  a render.
- **One root at a time:** the most recent `render` with a non-null `vnode`. A store write schedules a render of it on
  the next animation frame. Before the first `render`, writes render nothing.
- **Other content of `host` is left alone.** kyvo adds its tree after children it did not create (a `<script>` in
  `document.body`) and never removes them.
- **`render(null, host)` unmounts**, running every cleanup and `ref(null)`. If it was the root, writes render nothing
  until the next `render`.
- A changed `key` on the root vnode replaces the whole tree.
- A component that throws does not stop the render; see [Errors in a component](#errors-in-a-component). Any other
  error (an invalid tag name, say) is thrown at once, and the refs and effects that render queued are dropped.

## `store`

```js
store(obj) → proxy
```

```js
export const app = store({ view: '/', entries: [] });

app.view = '/search';                            // schedules a render
app.entries = [...app.entries, entry];           // replace values: schedules a render
app.entries.push(entry);                         // NOT detected (and throws in a development build)
Object.assign(app, { view: '/', filter: '' });   // each key goes through the proxy; still one render
```

`obj` is the initial state, a plain object; keep no other reference to it.

- **Reads are plain reads.** Nothing is tracked; values come back as they are, never wrapped, so they are safe for
  `structuredClone`, IndexedDB, `JSON.stringify` and `===`. `JSON.stringify(app)` works on the store itself.
- **Shallow, assignment only.** Changes inside a value (`app.list.push(x)`) and `delete app.field` are not detected. To
  clear a field, assign `undefined` or `null`. Any field name may be assigned, including new ones.
- **An unchanged write** (`Object.is`-equal) does nothing: no render, no watchers.
- **A changed write** stores the value, schedules one render on the next animation frame unless one is pending (every
  write in the same tick, to any store, shares it), then calls the store's watchers, synchronously.
- **Development builds deep-freeze assigned values** (plain objects and arrays only, cycles handled), so an in-place
  change throws a `TypeError` at the line. Your own reference to an assigned object is frozen too. The initial object
  is not frozen.
- **Types:** `Store<T>`, whose fields are assignable and whose reads are deeply `readonly`
  ([Typing stores](../guides/typescript.md#typing-stores)).

## `watch`

```js
watch(store, (key, next, prev) => {}) → undefined
```

```js
watch(app, (key, next) => {
  if (key === 'entries') idbSet('entries', next);
  if (key === 'dark') document.body.classList.toggle('dark', next);
});
```

- Runs **once per changed write**, after the value is stored and the render scheduled, so the store reads as the new
  value inside it. Several watchers run in the order they were added.
- A watcher may write to the store; that write calls the watchers again, until a write changes nothing.
- **There is no unsubscribe.** Call it once, at module level. A development build throws if it is called during a
  render (inside a `ctx.state` initializer function is allowed: that runs once).
- With `Object.assign(store, {...})`, watchers run after each changed key, while the later keys still hold their old
  values.
- **Types:** narrows by key: inside `if (key === 'dark')`, `next` has the type of `dark`.

## Components and `ctx`

```js
function Component(props, ctx) { return vnode; }
```

A component returns one vnode, a string or number (rendered as text), or `null`, `undefined` or `false` (nothing: an
empty text node holds the place). Anything else (an array, `true`, a function, an object `h` did not build) renders
nothing in production and throws in a development build, naming the component.

- **`props`** is one object per instance. On every render kyvo copies the new props into it and deletes keys that were
  not passed, so `props.x` read in a callback that outlives a render is current; a destructured name is a snapshot. It
  includes `children` (always a flat array) and `key`. `ref` on a component is an ordinary prop kyvo never calls.
- **`ctx`** is one plain object per instance, the same on every render. It has `state` and `effect`. Fields you add
  persist and never render; avoid `state`, `effect` and names starting with `_` (kyvo's, which production builds may
  rename). Helpers keep their data on `ctx` under their own `Symbol`s.
- **Lifetime.** An instance is created when a vnode of its type first appears at a position (or key) where none
  matched, and removed when that position or key has no match, or the type or key changes. On removal its cleanups
  run, then everything it rendered is unmounted the same way, top down, then its DOM is removed. Writes to a removed
  instance's state have no visible effect.
- **Types:** `Component<P> = (props: P, ctx: Ctx) => Result`; `WithChildren<P>` adds `children`.

### Errors in a component

If a component throws while rendering, the rest of the tree still renders and its refs and effects run. A component
already on the page keeps what it showed, and its state; a new one shows nothing. Effects it queued in that render are
dropped and run after its next successful render. The first error is then thrown: from `render`, or for a scheduled
render as an uncaught error. A throwing cleanup or ref is treated the same way. There are no error boundaries.

## `ctx.state`

```js
ctx.state(init, key?) → store
```

```jsx
const s = ctx.state({ editing: false, draft: '' });
const stats = ctx.state({ added: 0 }, 'stats');                     // a second slot needs a key
const big = ctx.state(() => ({ rows: parse(props.csv) }), 'rows');  // built once
```

A store owned by the instance: created on the first call and returned on every later render.

- **`init`**: an object, or a function returning one, used on the first call only. A function is called once, so use
  one when building the value costs something.
- **`key`**: a string or `Symbol` naming the slot; without one, the default slot. **Slots are found by key, not call
  order**, so a conditional `ctx.state` is fine.
- **Same rules as [`store`](#store)**, with one exception: a write made by the component **during its own render** is
  applied at once and schedules nothing. That is what makes
  [deriving state from props](../concepts/state.md#derive-local-state-from-props) free. Writes to `ctx.state` never
  count toward the [render-loop check](errors.md#render-loop).
- It lives as long as the instance; [`watch`](#watch) works on it.
- **Development builds** throw when one render claims a slot twice (a second unkeyed call, or a key used twice).

## `ctx.effect`

```js
ctx.effect(fn, deps?) → undefined
```

```jsx
ctx.effect(() => {                                   // once
  const t = setInterval(() => props.onTick(), 1000);
  return () => clearInterval(t);
});

ctx.effect(() => {                                   // again when the room or the user changes
  const socket = open(props.roomId);
  socket.on('message', m => props.onMessage(m));    // current without being listed
  return () => socket.close();
}, [props.roomId, app.userId]);
```

- **`fn`** runs after the commit: once after the component's first render, and again after any render in which `deps`
  has a different length or any element differs (`Object.is`) from its last run. A function it returns is its
  **cleanup**, run before the next run and on removal (parent first). Any other return value is ignored, so an `async`
  `fn` is allowed but cannot return a cleanup.
- **Without `deps`** it runs once. There is no "after every render" form: that work belongs in the body.
- **Timing.** After a render updates the DOM, every new ref runs (in tree order), then every due effect, parent before
  child, all before paint. A rerun is part of the same `render` call; there is no microtask.
- **`deps` says only when to restart.** `fn` is a closure over the render that queued it, but `props.x` and store reads
  are live, so a value the effect only uses does not belong in `deps`. A value that should restart it and is missing
  fails silently.
- **Identity is position.** Effects, including those made by `listen` and `debounced`, are matched by call order. Call
  them unconditionally, at the top of the body, in the same order every render. Development builds throw on more, fewer
  or swapped effects than the first render ([messages](errors.md#ctxeffect-registered-after-the-first-render)).
  Production ignores a late effect without `deps`.
- **Errors.** One effect or cleanup throwing does not stop the others; the first error is rethrown after all have run.
  A run that threw counts as run, so it is not retried until `deps` change.
- **Known limits.** An effect that synchronously unmounts its own tree can leave a sibling's already-queued effect to
  run after that sibling was unmounted. A `render()` called from a ref while effects run can run an older effect after
  a newer one; the next render corrects it.
