# Core API

```js
import { render, store, watch, state, effect, ref } from './kyvo/core.js';
```

| | Signature | What it does |
|---|---|---|
| [`render`](#render) | `render(vnode, host)` | Mounts or updates a tree, and makes it the root that state changes re-render. |
| [`store`](#store) | `store(obj)` | A proxy over `obj`: a changed assignment schedules a render. |
| [`watch`](#watch) | `watch(store, (key, next, prev) => {})` | Calls a function after every changed write to a store. |
| [`state`](#stateinit-key) | `state(init, key?)` | A store owned by one component instance. |
| [`effect`](#effectfn-deps) | `effect(fn, deps?)` | Work that starts after the commit, restarts when `deps` change, and is cleaned up on removal. |
| [`ref`](#refinit-key) | `ref(init, key?)` | Per-instance storage that never renders: the same object on every render. |

`state`, `effect` and `ref` are separate imports and tree-shake individually: an app that only uses stores leaves them
out. They are plain functions that act on the component being rendered, so they work only [during a render](errors.md#called-outside-a-component-render),
whether you call them in a component body, in a helper, or in your own custom hook.

Every behavior below is a contract that kyvo's tests check. The guides explain how to use each part; this page is the
exact behavior, edge cases included.

## `render`

```js
render(vnode, host) → undefined
```

Makes the contents of `host` (an existing element) match `vnode`, and records them as **the root**: the tree every
state change re-renders.

- **The first call for a host mounts**; later calls diff against what is there.
- **It's synchronous.** When it returns, the DOM is updated and refs and due effects have run. Tests use this to force
  a render.
- **One root at a time:** the most recent `render` with a non-null `vnode`. A store write schedules a render of it on
  the next animation frame, or before the next click, Enter or submit if that comes first. Before the first `render`, writes render nothing.
- **Other content of `host` is left alone.** kyvo adds its tree after children it didn't create (a `<script>` in
  `document.body`) and never removes them.
- **`render(null, host)` unmounts**, running every cleanup and `ref(null)`. If it was the root, writes render nothing
  until the next `render`.
- A changed `key` on the root vnode replaces the whole tree.
- A component that throws doesn't stop the render; see [Component errors](#component-errors). Nor does an
  attribute value the browser refuses (`size={0}`): the error is thrown once the render has finished. Any other
  error (an invalid tag name, say) is thrown at once, and the refs and effects that render queued are dropped.

## `store`

```js
store(obj) → proxy
```

```js
export const app = store({ view: '/', entries: [] });

// schedules a render
app.view = '/search';
// replace values: schedules a render
app.entries = [...app.entries, entry];
// NOT detected (and throws in a development build)
app.entries.push(entry);
// each key goes through the proxy; still one render
Object.assign(app, { view: '/', filter: '' });
```

`obj` is the initial state, a plain object; keep no other reference to it.

- **Reads are plain reads.** Nothing is tracked; values come back as they are, never wrapped, so they're safe for
  `structuredClone`, IndexedDB, `JSON.stringify` and `===`. `JSON.stringify(app)` works on the store itself.
- **Shallow, assignment only.** Changes inside a value (`app.list.push(x)`) and `delete app.field` aren't detected. To
  clear a field, assign `undefined` or `null`. Any field name may be assigned, including new ones.
- **An unchanged write** (`Object.is`-equal) does nothing: no render, no watchers.
- **A changed write** stores the value, schedules one render on the next animation frame unless one is pending (every
  write in the same tick, to any store, shares it; a click, Enter or a submit runs it early), then calls the store's watchers, synchronously.
- **Development builds deep-freeze values**, initial and assigned (plain objects and arrays only, cycles handled), so an
  in-place change throws a `TypeError` at the line. Your own reference to such a value is frozen too.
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
- **There's no unsubscribe.** Call it once, at module level. A development build throws if it's called during a
  render (inside a `state` initializer function is allowed: that runs once).
- With `Object.assign(store, {...})`, watchers run after each changed key, while the later keys still hold their old
  values.
- **Types:** narrows by key: inside `if (key === 'dark')`, `next` has the type of `dark`.

## Components

```js
function Component(props) { return vnode; }
```

A component returns one vnode, a string or number (rendered as text), or `null`, `undefined` or `false` (nothing: an
empty text node holds the place). Anything else (an array, `true`, a function, an object `h` didn't build) renders
nothing in production and throws in a development build, naming the component.

- **`props`** is one object per instance. On every render kyvo copies the new props into it and deletes keys that were
  not passed, so `props.x` read in a callback that outlives a render is current; a destructured name is a snapshot. It
  includes `children` (always a flat array) and `key`. `ref` on a component is an ordinary prop kyvo never calls.
- **Per-instance data** lives in the hooks you call in the body: [`state`](#stateinit-key) (reactive),
  [`effect`](#effectfn-deps) (work after the commit) and [`ref`](#refinit-key) (non-reactive). Helpers such as `listen`
  and `debounced` are built from them. There is no second argument: a component is called with `props` only.
- **Lifetime.** An instance is created when a vnode of its type first appears at a position (or key) where none
  matched, and removed when that position or key has no match, or the type or key changes. On removal its cleanups
  run, then everything it rendered is unmounted the same way, top down, then its DOM is removed. Writes to a removed
  instance's state have no visible effect.
- **Types:** `Component<P> = (props: P) => Result`; `WithChildren<P>` adds `children`.

### Component errors

If a component throws while rendering, the rest of the tree still renders and its refs and effects run. A component
already on the page keeps what it showed, and its state; a new one shows nothing. Effects it queued in that render are
dropped and run after its next successful render. The first error is then thrown: from `render`, or for a scheduled
render as an uncaught error. A throwing cleanup or ref is treated the same way. There are no error boundaries.

## `state(init, key?)`

```js
state(init, key?) → store
```

```jsx
const s = state({ editing: false, draft: '' });
// a second slot needs a key
const stats = state({ added: 0 }, 'stats');
// built once
const big = state(() => ({ rows: parse(props.csv) }), 'rows');
```

A store owned by the instance: created on the first call and returned on every later render.

- **`init`**: an object, or a function returning one, used on the first call only. A function is called once, so use
  one when building the value costs something.
- **`key`**: a string or `Symbol` naming the slot; without one, the default slot. **Slots are found by key, not call
  order**, so a conditional `state` is fine.
- **Same rules as [`store`](#store)**, with one exception: a write made by the component **during its own render** is
  applied at once and schedules nothing. That's what makes
  [deriving state from props](../concepts/state.md#state-from-props) free. Writes to `state` never
  count toward the [render-loop check](errors.md#render-loop).
- It lives as long as the instance; [`watch`](#watch) works on it.
- **It is a live object, not a `[value, setValue]` pair:** assign to a field to change it, and read it whenever you
  like. Reads are always current, so a callback that outlives a render sees the latest value.
- **Only during a render.** Called anywhere else (a handler, a timer, module level) a development build throws
  ([message](errors.md#called-outside-a-component-render)).
- **Development builds** throw when one render claims a slot twice (a second unkeyed call, or a key used twice).

## `effect(fn, deps?)`

```js
effect(fn, deps?) → undefined
```

```jsx
// once
effect(() => {
  const t = setInterval(() => props.onTick(), 1000);
  return () => clearInterval(t);
});

// again when the room or the user changes
effect(() => {
  const socket = open(props.roomId);
  // current without being listed
  socket.on('message', m => props.onMessage(m));
  return () => socket.close();
}, [props.roomId, app.userId]);
```

- **`fn`** runs after the commit: once after the component's first render, and again after any render in which `deps`
  has a different length or any element differs (`Object.is`) from its last run. A function it returns is its
  **cleanup**, run before the next run and on removal (parent first). Any other return value is ignored, so an `async`
  `fn` is allowed but can't return a cleanup.
- **Without `deps`** it runs once. There's no "after every render" form: that work belongs in the body.
- **Timing.** After a render updates the DOM, every new ref runs (in tree order), then every due effect, parent before
  child, all before paint. A rerun is part of the same `render` call; there's no microtask.
- **`deps` says only when to restart.** `fn` is a closure over the render that queued it, but `props.x` and store reads
  are live, so a value the effect only uses doesn't belong in `deps`. A value that should restart it and is missing
  fails silently.
- **Identity is position.** Effects, including those made by `listen` and `debounced`, are matched by call order. Call
  them unconditionally, at the top of the body, in the same order every render. Development builds throw on more, fewer
  or swapped effects than the first render ([messages](errors.md#effect-registered-after-the-first-render)).
  Production ignores a late effect without `deps`.
- **Errors.** One effect or cleanup throwing doesn't stop the others; the first error is rethrown after all have run.
  A run that threw counts as run, so it's not retried until `deps` change.
- **Known limits.** An effect that synchronously unmounts its own tree can leave a sibling's already-queued effect to
  run after that sibling was unmounted. A `render()` called from a ref while effects run can run an older effect after
  a newer one; the next render corrects it.

## `ref(init, key?)`

```js
ref(init, key?) → object
```

```jsx
// no render when these change
const r = ref(() => ({ timer: 0 }));
effect(() => {
  r.timer = setTimeout(save, 500);
  return () => clearTimeout(r.timer);
});
// a second ref needs a key
const seen = ref({ ids: new Set() }, 'seen');
```

Per-instance storage that **never renders**: created by `init` on the first call, and the same object on every later
render. Use it for what a component needs to remember that the screen doesn't show: a timer id, a DOM element, a
pending request, a cache.

- **`init`**: an object, or a function returning one, used on the first call only. A function is called once, so use
  one when building the value costs something, or when each instance needs its own object (a plain object would be
  built again, then discarded, on every render).
- **`init` must be, or make, an object.** A primitive, `null` or `undefined` would not be remembered between renders, so
  a development build throws ([message](errors.md#ref-init-must-be-or-make-an-object)).
- **Writing to it never renders.** Fields can hold anything and be assigned freely. If the screen should follow a
  change, it belongs in [`state`](#stateinit-key).
- **`key`**: a string or `Symbol` naming the slot; without one, the default slot. One unkeyed `ref` per component; a
  second needs a key, and a development build throws on a second unkeyed call in one render
  ([message](errors.md#ref-a-second-unkeyed-ref-in-one-render)). Slots are found by key, not call order.
- **Not React's `useRef`.** It returns the object itself, not `{ current }`, and any `ref` can hold several fields.
- **Only during a render**, like `state` and `effect`.
- **Lifetime.** It lives as long as the instance; nothing is cleaned up for you (clear timers in an
  [`effect`](#effectfn-deps) cleanup).
- **Types:** pass the shape as a type argument: `ref<{ el?: HTMLElement | null }>(() => ({}))`
  ([Typing refs](../guides/typescript.md#typing-refs)).

## Testing hooks

`renderHook(fn, props?)` from `kyvo/testing` runs `fn(props)` as the body of a throwaway component, so `state`,
`effect`, `ref` and the helpers built on them can be tested without writing a component around them. See
[Testing](../guides/testing.md#testing-hooks-and-helpers).
