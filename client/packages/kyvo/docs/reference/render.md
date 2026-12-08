# `render`

```js
render(vnode, host) → undefined
```

Makes the contents of `host` match `vnode`, and records `(vnode, host)` as **the root**: the tree that every state
change re-renders.

## Parameters

- **`vnode`**: what to render (usually `<App />`), or `null` to unmount.
- **`host`**: an existing DOM element, such as `document.body`.

## Behavior

- **The first call for a host mounts**; later calls with the same host diff against what is there.
- **It is synchronous.** When it returns, the DOM is updated, refs have run, and due effects have run. Tests use this to
  force a render.
- **The root.** The most recent `render(vnode, host)` with a non-null `vnode` becomes the root. A store write schedules a
  render of the root on the next animation frame; there is one root at a time. Before the first `render`, writes
  render nothing.
- **Other content of `host` is left alone.** kyvo adds its tree after children it did not create (such as a `<script>`
  in `document.body`) and never removes them.
- **`render(null, host)` unmounts** everything kyvo rendered in `host`, running every cleanup and `ref(null)`. If `host`
  was the root's host, there is no longer a root, and writes render nothing.
- A changed `key` on the root vnode replaces the whole tree, like a changed key anywhere else.

## Errors

- A component that throws does not stop the render. The rest of the tree renders and its refs and effects run; then the
  first error is thrown from `render` (for a scheduled render, as an uncaught error). See
  [Components and `ctx`](components.md#errors).
- A throwing cleanup or ref is treated the same way.
- Any other error during a render (an invalid tag name, say) is not contained: it is thrown immediately, and refs and
  effects queued by that render are dropped.

## Example

```jsx
import { render } from './kyvo/core.js';
import { App } from './app.js';

render(<App />, document.body);
```

See also: [The mental model](../concepts/mental-model.md#the-life-of-a-write) · [Testing](../guides/testing.md)
