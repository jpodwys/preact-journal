# `store`

```js
store(obj) → proxy
```

Wraps a plain object so that assigning a changed value to one of its fields schedules a render.

```js
export const app = store({ view: '/', entries: [] });

app.view = '/search';                            // schedules a render
app.entries = [...app.entries, entry];           // replace values: schedules a render
app.entries.push(entry);                         // NOT detected (and throws in a development build)
Object.assign(app, { view: '/', filter: '' });   // each key goes through the proxy; still one render
```

## Parameters

- **`obj`**: the initial state, a plain object. The proxy reads and writes this object; keep no other reference to it.

(The function takes a second parameter, used internally by `ctx.state`. It is not part of the API.)

## Behavior

- **Reads are plain reads.** Nothing is tracked, and values come back as they are, never wrapped. They are safe to pass
  to `structuredClone`, IndexedDB, `JSON.stringify` or compare with `===`. `JSON.stringify(app)` works on the store
  itself.
- **Shallow, assignment only.** Only assignments to the store's own fields are detected. Changing something inside a
  value (`app.list.push(x)`, `app.user.name = 'x'`) and `delete app.field` are not. To clear a field, assign
  `undefined` or `null`.
- **An unchanged write does nothing.** If the new value is `Object.is`-equal to the current one, nothing happens: no
  render, no watchers.
- **A changed write**, in order:
  1. stores the value;
  2. schedules one render of the root on the next animation frame, unless one is already pending (every write in the
     same tick, to any store, shares it);
  3. calls the store's [`watch`](watch.md) listeners, synchronously.
- **Rendering is never synchronous with a write.** The DOM changes on the next frame.
- Any field name may be assigned, including ones not in the initial object.

## Development builds

- **Assigned values are deep-frozen.** Every plain object and array assigned to a store is frozen, recursively, so an
  in-place mutation throws a `TypeError` at the line that made it. Only plain objects and arrays are frozen (never
  `Date`, `Map`, `Set`, class instances or DOM nodes). Cyclic structures are handled. The initial object passed to
  `store` is not frozen; values are frozen when assigned.
- Freezing applies to the value itself, so your own reference to an assigned object is frozen too. Code that keeps a
  reference and changes it later throws in development (and silently does nothing useful in production).
- A write made during a render counts toward the [render-loop check](errors.md#render-loop).

Production builds do none of this.

## Types

With `core.d.ts`, `store(obj)` returns `Store<T>`: fields are assignable, and what you read from them is deeply
`readonly`, so in-place mutation is a type error. A field's type comes from its initial value; see
[Typing stores](../guides/typescript.md#typing-stores).

See also: [State](../concepts/state.md) · [`watch`](watch.md) · [`ctx.state`](ctx-state.md)
