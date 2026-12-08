# `listen`

```js
import { listen } from './kyvo/helpers.js';

listen(ctx, target, event, fn, opts?) → undefined
```

Adds an event listener to `target` after the component's first render, and removes it when the component is removed.

```jsx
function Dialog(props, ctx) {
  listen(ctx, document, 'keydown', e => { if (e.key === 'Escape') props.onClose(); });
  listen(ctx, window, 'resize', () => props.onResize(innerWidth), { passive: true });
  return <div role="dialog">...</div>;
}
```

## Parameters

- **`ctx`**: the component's `ctx`.
- **`target`**: any `EventTarget`: `window`, `document`, an element, a `MediaQueryList`, a `BroadcastChannel`...
- **`event`**: the event type.
- **`fn`**: the listener.
- **`opts`** (optional): passed to both `addEventListener` and `removeEventListener`, e.g. `{ passive: true, capture: true }`.

## Behavior

- It is a [`ctx.effect`](ctx-effect.md) with no `deps`: added once, after the first commit; removed on unmount.
- **`fn` is the first render's function**, kept for the component's whole life. Read `props.x` inside it, not
  destructured names, and read stores directly.
- `target`, `event` and `opts` are also the first render's. To listen to a target that changes, render a component per
  target (or key the component by it).
- It counts as an effect for ordering: call it unconditionally, at the top level of the body.

## Listening only some of the time

Render a component only while the listener should exist:

```jsx
{app.modal && <Confirm id={app.modal.id} />}   // Confirm's listen exists only while the dialog is open
```

## Types

With `helpers.d.ts`, the event name completes for `window`, `document` and elements, and `fn` receives the matching event
type (`KeyboardEvent` for `'keydown'`).

## Size

About 40 B (brotli) in a bundle that imports it.

See also: [Effects](../concepts/effects.md#listening-to-the-window-or-document)
