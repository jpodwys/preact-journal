# `watch`

```js
watch(store, (key, next, prev) => {}) → undefined
```

Calls a function after every changed write to `store`, synchronously, whoever made the write.

```js
watch(app, (key, next) => {
  if (key === 'entries') idbSet('entries', next);
  if (key === 'dark') document.body.classList.toggle('dark', next);
});
```

## Parameters

- **`store`**: a store from [`store()`](store.md) (or [`ctx.state`](ctx-state.md)).
- **listener**: called with the field name, its new value and its previous value.

## Behavior

- Runs **once per changed write**, after the value is stored and the render scheduled, so reading the store inside the
  listener gives the new value. An unchanged write (`Object.is`-equal) calls nothing.
- Several listeners on one store run in the order they were added.
- A listener may write to the store. That write calls the listeners again, and so on, until a write changes nothing.
- **There is no unsubscribe.** A listener lives as long as the store.
- With `Object.assign(store, {...})`, keys are written one at a time, and listeners are called after each changed one.
  While they run for one key, the keys after it still hold their old values.

## Development checks

Calling `watch` during a render throws:
`watch: called during a render, which adds another listener every time; call it outside components`.
(Inside a `ctx.state` initializer function is allowed, since that runs once.)

## Uses

Work that must accompany every change to a value, so no action can forget it: persistence (`localStorage`,
IndexedDB), syncing the document (a class on `<body>`, the title), keeping a computed field up to date, logging.

For work tied to a component's lifetime, use [`ctx.effect`](ctx-effect.md) instead.

## Types

`watch` narrows by key: inside `if (key === 'dark')`, `next` and `prev` have the type of `dark`. Listeners may declare
fewer parameters.

See also: [Watching writes](../concepts/state.md#watching-writes)
