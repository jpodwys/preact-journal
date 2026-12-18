# Coming from React

kyvo looks like React and mostly reads like it, down to `state`, `effect` and `ref` being called inside the component
body. They look like hooks but behave differently, and this page lists how, so you can learn it once. The
ones marked **silent** produce no error when you get them wrong.

## State: assign to it

There's no setter. Local state is an object, and you assign to its fields:

```jsx
import { state } from './kyvo/core.js';

function Counter() {
  const s = state({ count: 0 });
  return <button onclick={() => s.count++}>{s.count}</button>;
}
```

- A write is readable at once: after `s.count++`, `s.count` is the new value. The screen follows on the next animation
  frame.
- As in React, **replace** arrays and objects (`s.items = [...s.items, item]`). `push` isn't noticed; development
  builds throw on it.
- `state` returns a live object, not `[value, setValue]`, so there's no stale-closure problem: a callback that outlives
  the render reads the current value. It's matched by key, not call order, so it may be called conditionally. Put all
  fields in one object; a second slot needs a key.
- The calls must happen during a component's render (development builds throw otherwise). There's no `use` prefix and
  no lint rule, and you can call them from a function of your own.
- Shared state is a `store()` any component imports. There's no context or provider.
- Any write re-renders the whole app. There's no `memo`, `useMemo` or `useCallback`, and nothing to keep stable
  ([How kyvo works](concepts/how-kyvo-works.md)).

## Live props

`props` is **one object per instance, updated in place** on every render. In a long-lived callback (an effect, a timer,
a listener), `props.x` is the current value. A destructured name stays what it was when the callback was made.
(**Caught in effects and `listen`**: development builds warn. Silent elsewhere.) See
[Stale props](concepts/effects.md#stale-props).

```jsx
import { effect } from './kyvo/core.js';

function Ticker(props) {
  effect(() => {
    // not a destructured `step`
    const t = setInterval(() => props.onTick(props.step), 1000);
    return () => clearInterval(t);
  });
  return null;
}
```

A value computed during render can be a keystroke behind by the time a handler runs. Compute it in the handler.
(**Silent.**) See [Reading in handlers](concepts/state.md#reading-in-handlers).

## Effects

| React | kyvo |
|---|---|
| `useEffect(fn, [])` | `effect(fn)` |
| `useEffect(fn, [a, b])` | `effect(fn, [a, b])` |
| `useEffect(fn)` (after every render) | no equivalent: do the work in the component body |
| `useLayoutEffect` | `effect`, which already runs before paint |
| remount with `key` | the same |

- **`effect(fn)` with no list runs once**, like React's `[]`, not after every render like React's no-array form.
  Leaving the list off "to run every time" does nothing here. (**Silent.**)
- **The list says only when to restart.** Because `props` is live and store reads are current, `props.x` inside an
  effect is the latest value, not the render's. React needs an exhaustive-dependencies lint because its closures see
  the render's props; kyvo doesn't. But a value that *should* restart the work and is missing from the list fails
  silently. (**Silent.**)
- **Effects are matched by call order, as with hooks:** never inside an `if` or after an early return. `listen` and
  `debounced` count too. Development builds throw if you get it wrong.
- **Timing and order differ.** Effects run right after the commit, before paint (React's `useEffect` runs after paint),
  and parent before child (React runs a child's effects first). An effect that resets state shows the old value for one
  frame; to start over for a new id, use `key`.
- **No strict-mode double run.** Effects run once per mount in development too.

## Refs

`ref={el => ...}` runs when the element is created and, with `null`, when it's removed. An inline function does
**not** run again on later renders. The `ref` *function* is different from React's `useRef`: it returns the object
itself, not `{ current }`, and any `ref` holds fields. Keep what you need on it (`r.input = el`); it persists and never
re-renders. On a component, `ref` is an ordinary prop, so forwarding needs no `forwardRef`.

## Elements and events

- **Events are the browser's own.** `oninput` fires on every keystroke; `onchange` fires when a field is committed
  (React's `onChange` behaves like `oninput`). Names are lowercased, so `onClick` works, but use the browser's names:
  `ondblclick`, not `onDoubleClick`. There's no event pooling or synthetic event.
- **Inputs aren't forced back to their `value`.** kyvo compares with what it last rendered, so text your handler
  rejects stays on screen unless you set the input yourself. (**Silent.**)
- Write **`class`** and **`for`**. `className` and `htmlFor` aren't translated.
- **Style values need units**: `top: '40px'`, not `top: 40`. Development builds throw.
- `innerHTML` is ignored, and there's no `dangerouslySetInnerHTML`. Set trusted HTML through a ref.

## Children

- A component returns **one** element. There are no fragments or array returns. Development builds throw.
- `{false}`, `{null}` and `{undefined}` arrive in `props.children` as `''`, which holds their position. When mapping over
  children, skip them in place: `props.children.map(c => c && <li>{c}</li>)`.
- `props.children` is always a flat array.

## What's missing

Context, portals, Suspense, error boundaries, server rendering, `forwardRef`, `useReducer` and developer tools are left
out on purpose; [Not included](reference/not-included.md) gives the alternative for each. Development builds throw for
most mistakes ([Dev errors](reference/errors.md)). The ones they can't catch are marked **silent** above;
[Rules and footguns](reference/rules.md) lists every rule.
