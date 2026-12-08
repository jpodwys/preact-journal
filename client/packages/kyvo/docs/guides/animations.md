# Animations

Animation in kyvo is CSS. Entering is CSS alone; leaving needs one helper, `Exit`, because an element that has left the
render would otherwise be gone before it could animate.

## Entering

A newly created element can animate in with a plain CSS animation, or with `@starting-style` for a transition:

```css
.toast { animation: slide-in .2s ease-out }
@keyframes slide-in { from { opacity: 0; transform: translateY(1rem) } }

/* or */
.panel { transition: opacity .2s }
@starting-style { .panel { opacity: 0 } }
```

kyvo creates an element once and keeps it across renders, so the animation plays once, when the element is created,
and is not restarted by later re-renders. Moving an element within its parent keeps a running animation going in
browsers with `moveBefore`.

## Leaving: `Exit`

```jsx
import { Exit } from './kyvo/helpers.js';

<Exit tag="ul" class="toasts">
  {app.toasts.map(t => <Toast key={t.id} toast={t} />)}
</Exit>
```

```css
.toasts [data-exit] { animation: slide-out .25s forwards }
@keyframes slide-out { to { opacity: 0; transform: translateX(100%) } }
@media (prefers-reduced-motion: reduce) { [data-exit] { animation: none } }
```

`Exit` renders a wrapper element (`tag`, a `div` by default; its other props go to the wrapper) around its children. When
a keyed child disappears from the children:

1. `Exit` keeps rendering it, in the place it was.
2. It sets `data-exit` on the child's element, so your stylesheet can start an animation or transition, and makes the
   element `inert`, so it cannot be clicked, focused or read by a screen reader while it leaves.
3. When every animation and transition on that element has finished, it removes the child.

With no `[data-exit]` rule, or one turned off for reduced motion, the child goes on the next frame. Nothing extra is
needed to respect `prefers-reduced-motion` beyond turning the animation off.

A child that comes back (the same key reappears) while leaving keeps its element and state, and its exit is cancelled.

### A single child that comes and goes

```jsx
<Exit>
  {s.open && <section key="panel" class="panel">...</section>}
</Exit>
```

Each child that should animate out needs a key, even when there is only one.

### Leaving children are drawn with their last props

While it leaves, a child is rendered with the props it last had. That matters for components that look their data up:

```jsx
// Breaks while leaving: the toast is no longer in the store, so this finds nothing.
const Toast = ({ id }) => <li>{app.toasts.find(t => t.id === id).text}</li>;

// Works: the data comes in as props, and the last props are kept.
const Toast = ({ toast }) => <li>{toast.text}</li>;
```

Pass the data a leaving child needs as props.

### Rules

- Each child of `Exit` must render exactly **one element** (it can be a component that returns one).
- Nothing else may add nodes to the wrapper element: `Exit` matches its children to the wrapper's nodes by position.
- A transition needs the element to have been on screen for at least one frame. One removed in the same frame it was
  created simply goes.
- `Exit` only handles leaving. Use CSS for entering, as above.

`Exit` adds about 420 B (brotli) to a bundle that imports it. Full details: [`Exit` reference](../reference/exit.md).

## Animating values

For values that change continuously (a progress bar, a chart), let CSS transitions animate between the values you render:

```jsx
<div class="bar" style={{ width: pct + '%' }} />      /* .bar { transition: width .3s } */
```

For animation driven frame by frame from JavaScript (a game loop, a physics simulation), write the value to state on each
`requestAnimationFrame` from an effect, and stop in the cleanup. Every write in a frame shares one render.

```jsx
ctx.effect(() => {
  let id;
  const tick = t => { s.angle = (t / 10) % 360; id = requestAnimationFrame(tick); };
  id = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(id);
});
```

Related: gallery scenario "Exit animations" ([Examples](../examples.md)) · the tasks example, where deleted and
filtered-out rows fade out
