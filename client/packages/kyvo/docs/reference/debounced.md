# `debounced`

```js
import { debounced } from './kyvo/helpers.js';

debounced(ctx, fn, ms, key?) → trigger
```

Returns a function that, when called, waits until it has not been called for `ms` milliseconds, then calls the
**latest** `fn` with the **most recent** call's arguments.

```jsx
const search = debounced(ctx, e => { app.query = e.target.value; }, 200);
<input type="search" oninput={search} />
```

## Parameters

- **`ctx`**: the component's `ctx`.
- **`fn`**: the function to call. It may be a new function every render; the latest one is called.
- **`ms`**: the delay in milliseconds. It is read when the key is first used; changing it later has no effect.
- **`key`** (optional): names an independent timer. A second `debounced` in one component needs a key. A key may change
  between renders (an item id): each key has its own timer and pending call.

## Behavior

- **The trigger is stable:** the same function on every render for the same key, so it can be passed as a handler or
  prop without changing.
- **State lives on `ctx`, not in `ctx.state`:** the timer firing never causes a render by itself (though `fn` may write
  state).
- **A pending call is never lost.** When the component is removed, every key's pending call runs once, immediately, with
  its latest arguments. That makes it safe for saves: an edit made just before navigating away is still saved.
- There is no public flush or cancel.
- Each call to `debounced` registers one [`ctx.effect`](ctx-effect.md) (the unmount flush), so it counts for effect
  ordering: call it unconditionally, at the top level of the body.

## Per-item saves

Give a save the id it belongs to as its key, so switching items can never let one item's pending save replace
another's:

```jsx
const save = debounced(ctx, saveEntry, 500, String(entry.id));   // one timer per entry
<div contenteditable oninput={e => save(e.currentTarget.innerText, entry.id)} />
```

## Events

A debounced handler runs after the event has finished dispatching, when `e.currentTarget` is `null`. Use `e.target`, or
read the value synchronously and pass that instead of the event.

## Development checks

Using one key twice in one render throws:
`debounced: used twice with the key "" in one component, so the second would take over the first; give each its own key`.

## Size

About 120 B (brotli) in a bundle that imports it.

See also: [Forms: debouncing input](../guides/forms.md#debouncing-input) · [Autosave](../guides/forms.md#autosave)
