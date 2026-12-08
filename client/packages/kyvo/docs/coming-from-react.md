# Coming from React

kyvo looks like React and mostly reads like it. This page lists what behaves differently, so you can learn it once. The
ones marked **silent** produce no error when you get them wrong.

## State: assign to it

There is no setter. Local state is an object, and you assign to its fields:

```jsx
function Counter(props, ctx) {
  const s = ctx.state({ count: 0 });
  return <button onclick={() => s.count++}>{s.count}</button>;
}
```

- A write is readable at once: after `s.count++`, `s.count` is the new value. The screen follows on the next animation
  frame.
- As in React, **replace** arrays and objects (`s.items = [...s.items, item]`). `push` is not noticed; development
  builds throw on it.
- `ctx.state` is found by name, not call order, so it may be called conditionally. Put all fields in one object; a
  second slot needs a key.
- Shared state is a `store()` any component imports. There is no context or provider.
- Any write re-renders the whole app. There is no `memo`, `useMemo` or `useCallback`, and nothing to keep stable.

## Props are one live object

`props` is **one object per instance, updated in place** on every render. In a long-lived callback (an effect, a timer,
a listener), `props.x` is the current value. A destructured name stays what it was when the callback was made.
(**Silent.**)

```jsx
function Ticker(props, ctx) {
  ctx.effect(() => {
    const t = setInterval(() => props.onTick(props.step), 1000);   // not a destructured `step`
    return () => clearInterval(t);
  });
  return null;
}
```

A value computed during render can be a keystroke behind by the time a handler runs. Compute it in the handler.
(**Silent.**)

## Effects

| React | kyvo |
|---|---|
| `useEffect(fn, [])` | `ctx.effect(fn)` |
| `useEffect(fn, [a, b])` | `ctx.effect(fn, [a, b])` |
| `useEffect(fn)` (after every render) | no equivalent: do the work in the component body |
| `useLayoutEffect` | `ctx.effect`, which already runs before paint |
| remount with `key` | the same |

- **`ctx.effect(fn)` with no list runs once**, like React's `[]`, not after every render like React's no-array form.
  Leaving the list off "to run every time" does nothing here. (**Silent.**)
- **The list says only when to restart.** Because `props` is live and store reads are current, `props.x` inside an
  effect is the latest value, not the render's. React needs an exhaustive-dependencies lint because its closures see
  the render's props; kyvo does not. But a value that *should* restart the work and is missing from the list fails
  silently. (**Silent.**)
- **Effects are matched by call order, like hooks:** never inside an `if` or after an early return. `listen` and
  `debounced` count too. Development builds throw when a render calls a different number than the first, or swaps two.
- **Timing and order differ.** Effects run right after the commit, before paint (React's `useEffect` runs after paint),
  and parent before child (React runs a child's effects first). An effect that resets state shows the old value for one
  frame; to start over for a new id, use `key`.
- **No strict-mode double run.** Effects run once per mount in development too.

## Refs are callbacks only

`ref={el => ...}` runs when the element is created and, with `null`, when it is removed. An inline function does
**not** run again on later renders. There are no ref objects: keep what you need on `ctx` (`ctx.input = el`), which
persists and never re-renders. On a component, `ref` is an ordinary prop, so forwarding needs no `forwardRef`.

## Elements and events

- **Events are the browser's own.** `oninput` fires on every keystroke; `onchange` fires when a field is committed
  (React's `onChange` behaves like `oninput`). Names are lowercased, so `onClick` works, but use the browser's names:
  `ondblclick`, not `onDoubleClick`. There is no event pooling or synthetic event.
- **Inputs are not forced back to their `value`.** kyvo compares with what it last rendered, so text your handler
  rejects stays on screen unless you set the input yourself. (**Silent.**)
- Write **`class`** and **`for`**. `className` and `htmlFor` are not translated.
- **Style values need units**: `top: '40px'`, not `top: 40`. Development builds throw.
- `innerHTML` is ignored, and there is no `dangerouslySetInnerHTML`. Set trusted HTML through a ref.

## Children

- A component returns **one** element. There are no fragments or array returns. Development builds throw.
- `{false}`, `{null}` and `{undefined}` arrive in `props.children` as `''`, which holds their position. When mapping over
  children, skip them in place: `props.children.map(c => c && <li>{c}</li>)`.
- `props.children` is always a flat array.

## Not there

Context, portals, Suspense (use [`lazy`](reference/lazy.md) with a `Loading` component), error boundaries, server
rendering and hydration, `forwardRef`, `useReducer` (an action is a plain function), `useId`, concurrent rendering and
transitions, developer tools. See [Not included](reference/not-included.md).

## Fewer guard rails

Development builds throw for: in-place mutation of an assigned store value, duplicate keys, a second `ctx.state` or
`debounced` under one name, a render that adds, skips or swaps an effect, `watch` during a render, a render loop, a
component that returns an array or other non-element, an object as a child, and a style value the browser ignores. See
[Dev errors](reference/errors.md).

Other mistakes are silent, and there is no lint rule. The main ones: a destructured name gone stale in a callback, an
effect missing a value from its list, and a value computed during render used in a handler.
