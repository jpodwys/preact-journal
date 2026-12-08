# `ctx.effect`

```js
ctx.effect(fn, deps?) → undefined
```

Runs `fn` after a render is committed, with the DOM attached: once after the component's first render, and again after
any render in which a value in `deps` changed. A function that `fn` returns is its cleanup.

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

## Parameters

- **`fn`**: the work. It may return a cleanup function. Any other return value is ignored, so an `async` function is
  allowed (but it cannot return a cleanup).
- **`deps`** (optional): an array of values. The effect runs again after a render where the array has a different length
  or any element differs (`Object.is`) from the array of its last run. Without `deps`, the effect runs once.

## When it runs

- **After the commit, before paint.** After a render pass has updated the DOM, every new ref runs first (in tree order),
  then every due effect, in tree order (parent before child). An effect can use an element a ref in the same component
  captured, and a parent's effect sees its children's refs already set. This holds for components mounted by a
  scheduled render too.
- **A rerun is part of the same render call.** There is no microtask. Several synchronous `render()` calls in a row run
  a due effect once per call.
- **There is no "after every render" form.** Work that should happen on every render belongs in the component body.

## Cleanup

The returned function runs before the next run of the same effect, and when the component is removed. Descendants are
removed with their ancestors, parent first.

## Closures and `deps`

`fn` is a closure over the render that queued it. `props.x` and store reads inside it are always current, because
`props` is one live object and stores are read when read. Destructured props and local variables are that render's
values. So `deps` says only **when to restart**: a value the effect merely uses does not belong in it, and a value that
should restart the work but is missing fails silently.

## Identity is position

A component's effects are matched by the order in which they are called, including those made by [`listen`](listen.md)
and [`debounced`](debounced.md), which are built on `ctx.effect`. Call them unconditionally, at the top level of the
body, in the same order on every render. There is no key.

## Development checks

- A render that calls more effects than the first successful render did throws:
  `ctx.effect: registered after the first render (a conditional ctx.effect or listen); register unconditionally`.
  Calling `ctx.effect` outside a render (in a handler, say) is the same error.
- A render that calls fewer throws:
  `ctx.effect: this render called fewer effects than the first (a conditional ctx.effect, or an early return before one); call them unconditionally and in the same order`.
- An effect at a position whose source code differs from the one the first render put there (two swapped) throws:
  `ctx.effect: the effect at this position is not the one the first render registered (a conditional ctx.effect, or two swapped); call them unconditionally and in the same order`.
  Two effects with identical code swapped cannot be told apart, and that is harmless.

In production, once a component's first render has succeeded, a call **without** `deps` returns immediately (a
run-once effect that has run), so a late one is ignored. A call with `deps` is always compared.

## Errors

- An error thrown by one effect or cleanup does not stop the others. After all have run, the first error is rethrown.
  If a cleanup throws, the new run still happens.
- A run that threw still counts as having run: the effect is not retried until `deps` change.
- If the component throws while rendering, the effects it queued in that render are dropped and run after its next
  successful render.

## Known limits

- An effect that synchronously unmounts its own tree can leave a sibling's already-queued effect running after that
  sibling was unmounted.
- A `render()` called from inside a ref while effects are being run can run an older effect after a newer one; the next
  render corrects it.

See also: [Effects guide](../concepts/effects.md) · [`listen`](listen.md) · [Coming from React](../coming-from-react.md#effects)
