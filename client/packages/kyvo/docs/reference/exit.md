# `Exit`

```jsx
import { Exit } from './kyvo/helpers.js';

<Exit tag="ul" class="toasts">{toasts.map(t => <Toast key={t.id} toast={t} />)}</Exit>
<Exit>{open && <section key="panel">...</section>}</Exit>
```

A component that renders a wrapper element around its children and keeps a keyed child that has left the children on
the page until its exit animation finishes.

## Props

- **`tag`** (optional): the wrapper element's tag. Defaults to `'div'`.
- **`ref`** (optional): called with the wrapper element, as on an element.
- **`children`**: the children. Those that should animate out need a `key`. Each may be an element or a component, and
  each must render exactly one DOM node.
- Every other prop (`class`, `style`, `role`, ...) goes to the wrapper element.

## Behavior

When a keyed child is no longer among `children`:

1. `Exit` keeps rendering it, with its **last props**, in its old place: after the nearest earlier sibling that is still
   shown (or first, if none is).
2. After the commit, it sets `data-exit` on that child's element (the value is the key, as a string) and sets `inert`
   on it, so it receives no clicks or focus and is hidden from assistive technology.
3. It waits for every animation and transition running on that element (`element.getAnimations()`) to finish, then
   removes the child on the next render.

- **No animation** (no `[data-exit]` rule, or one turned off for reduced motion): the child goes on the next frame.
- **A key that comes back** while leaving keeps its element and state: `data-exit` and `inert` are removed, which
  cancels the animation.
- **Unkeyed children** are rendered normally and removed at once.
- An enter animation is ordinary CSS (an `animation` on the element, or `@starting-style`). `Exit` handles only leaving.
- A transition needs the element to have been drawn once. An element created and removed in the same frame just goes.

## Requirements

- Each child renders one DOM node, and **nothing else adds nodes to the wrapper**: `Exit` matches its children to the
  wrapper's `childNodes` by position.
- A leaving child must be drawable from its last props. A component that looks its data up in a store by id will find
  it gone: pass the data as props.

## CSS

```css
.toasts [data-exit] { animation: slide-out .25s forwards }   /* or a transition: .toast[data-exit] { opacity: 0 } */
@media (prefers-reduced-motion: reduce) { [data-exit] { animation: none } }
```

`forwards` keeps the final frame until the element is removed, so it does not flash back.

## Size

About 420 B (brotli) in a bundle that imports it, the largest helper.

See also: [Animations](../guides/animations.md)
