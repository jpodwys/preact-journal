# `ctx.state`

```js
ctx.state(init, key?) → store
```

Returns a store owned by the component instance: it is created on the first call and returned again on every later
render.

```jsx
const s = ctx.state({ editing: false, draft: '' });
const stats = ctx.state({ added: 0 }, 'stats');                // a second, independent slot needs a key
const big = ctx.state(() => ({ rows: parse(props.csv) }), 'rows'); // built once
```

## Parameters

- **`init`**: the initial state, an object, or a function that returns one. Used on the first call for this slot only;
  later calls ignore it. A function is called once, so prefer it when building the value costs something: an object
  literal is built on every render and thrown away.
- **`key`** (optional): a string or `Symbol` naming the slot. Without one, the call uses the component's default slot.

## Behavior

- **Same rules as [`store`](store.md):** shallow, assignment only, `Object.is` change detection, values returned
  unwrapped, deep-frozen on assignment in development.
- **Slots are found by key, not by call order.** Calling `ctx.state` conditionally, or in a different order, is fine.
- **A write schedules a render,** like any store write, **except** a write made by the component during its own render.
  That write is applied immediately and the rest of the body sees it, but it schedules nothing. This is what makes
  [deriving state from props](../concepts/state.md#derive-local-state-from-props) free.
- Writes to `ctx.state` never count toward the [render-loop check](errors.md#render-loop).
- **Lifetime:** the state lives as long as the instance. When the component is removed, it is discarded. A later write
  (from a timer or a late response) has no visible effect.
- [`watch`](watch.md) works on it like on any store.

## Development checks

- Claiming the same slot twice in one render throws:
  `ctx.state: slot already used this render (a second unkeyed ctx.state(), or the same key twice); pass a key`.
  Put all of a component's fields in one object, or give each extra slot a key.
- An initializer function may call `watch`: it runs once, so it does not count as being called during a render.

## Types

`ctx.state(init)` returns `Store<T>`, with `T` inferred from `init`. Fields complete in the editor and in-place mutation
is a type error.

See also: [Local state](../concepts/state.md#local-state) · [`store`](store.md)
