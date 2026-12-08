# Components and `ctx`

```js
function Component(props, ctx) { return vnode; }
```

A component is a function of two arguments that returns what to render. It runs on every render of the app.

## Return value

One of:

- a vnode (an element or another component),
- a string or a number (rendered as text),
- `null`, `undefined` or `false` (nothing; an empty text node holds the place).

Anything else (an array, `true`, a function, an object `h` did not build) renders nothing in production. In a
development build it throws, naming the component and what it returned:
`List returned an array; return one element, a string, a number or null. kyvo has no fragments or array returns.`

## `props`

- **One object per instance.** On every render, kyvo copies the incoming props into the same object and deletes keys
  that were not passed this time. A callback that outlives a render reads current values through `props.x`; a
  destructured name is a snapshot.
- Includes `children` (always a flat array; see [`h`](h.md#children)) and `key` if one was given.
- `ref` on a component is an ordinary prop. kyvo never calls it.

## `ctx`

- **One plain object per instance**, the same on every render, created from a shared prototype when the component
  first renders and discarded when it is removed.
- Carries two methods: [`ctx.state(init, key?)`](ctx-state.md) and [`ctx.effect(fn, deps?)`](ctx-effect.md).
- **Your own fields** may be added (`ctx.el = el`). They persist across renders, and writing them never renders. Avoid
  `state`, `effect`, and names beginning with `_` (kyvo's internal fields, which production builds may rename).
  Helpers keep their private data on `ctx` under their own `Symbol`s.

## Lifetime

An instance is created when a vnode of its type first appears at a position (or with a key) where none matched, and
removed when that position or key no longer has a matching vnode, or when the vnode at its place has a different type
or key. On removal, its effects' cleanups run, then everything it rendered is unmounted the same way, top down (an
element's ref is called with `null` before its children are unmounted), and finally its DOM is removed from the page.

Writes to the state of a removed instance are harmless and have no visible effect.

## Errors

If a component throws while rendering:

- the rest of the tree still renders, and its refs and effects run;
- if the component was already on the page, it keeps what it showed (and its state); a new one shows nothing;
- effects it queued during that render are dropped, and its records still say they have not run, so they run after its
  next successful render;
- the first error is thrown after the render finishes: from [`render`](render.md), or for a scheduled render, as an
  uncaught error.

The failed render is still the current one: the next write renders again. There are no error boundaries.

## Types

```ts
type Component<P = {}> = (props: P, ctx: Ctx) => Result;
type WithChildren<P = {}> = P & { children: Child[] };
```

See also: [Components guide](../concepts/components.md) · [`ctx.state`](ctx-state.md) · [`ctx.effect`](ctx-effect.md)
