# Coming from React

kyvo looks like React and mostly reads like it. This page lists what behaves differently, so you can learn it once.

## State

**Assign to it.** There is no setter, and state does not depend on call order.

```jsx
const Counter = (props, ctx) => {
  const s = ctx.state({ count: 0 });
  return <button onclick={() => s.count++}>{s.count}</button>;
};
```

- A write is readable at once: after `s.count++`, `s.count` is the new value. The screen follows on the next animation frame.
- As in React, **replace** arrays and objects: `s.items = [...s.items, item]`. `push` is not noticed.
- Slots are found by name, not call order, so `ctx.state` may be conditional. A second one needs a key.
- Shared state is a `store()` that any component imports. There is no context or provider.
- Any write re-renders the whole app. There is no `memo`, `useMemo` or `useCallback`.

## Props and callbacks

`props` is **one object that is updated in place**. A long-lived callback sees current values through `props.x`, but a
destructured name stays as it was.

```jsx
const Ticker = (props, ctx) => {
  ctx.effect(() => {
    const t = setInterval(() => props.onTick(props.step), 1000);   // not a destructured `step`
    return () => clearInterval(t);
  });
};
```

A value computed during render can be a keystroke behind by the time a handler runs. Compute it in the handler.

## Effects

| React | kyvo |
|---|---|
| `useEffect(fn, [])` | `ctx.effect(fn)` |
| `useEffect(fn, [a, b])` | `ctx.effect(fn, [a, b])` |
| `useEffect(fn)` (no array: after every render) | no equivalent: do the work in the component body |
| `useLayoutEffect` | `ctx.effect`, which already runs before paint |
| remount with `key` | the same |

- **`ctx.effect(fn)` with no list runs once, like React's `[]`, not after every render like React's no-array form.** A React
  habit of leaving the list off to "run every time" does nothing here.
- **The list says only when to restart.** `props` is one live object, so `props.x` inside an effect is the latest value, not
  the render's (React's closures see the render's props, which is why it needs an exhaustive-deps lint). Store reads are
  current too. A destructured name is still the render's value; dev builds warn when an effect that did not re-run uses one
  whose prop has since changed. (`listen` calls the latest handler, so it has no such problem.)
- **Effects are matched by call order, like hooks:** never call one inside an `if` or after an early return. No key is
  needed for a second one. Dev builds throw when a render calls a different number than the first did. `listen` and
  `debounced` are built on it and count too.
- **Timing and order differ.** The effect runs right after the commit, before paint (React's `useEffect` runs after paint).
  Effects run parent first, in tree order (React runs a child's effects before its parent's). So state an effect resets
  can show its old value for one frame; to start over for a new id, use `key`.
- **Errors do not reach an error boundary.** Every effect runs, then the first error is rethrown from `render()`. There is
  no strict-mode double run in development.

## Refs

`ref={el => ...}` runs when the element is created and, with `null`, when it is removed. An inline function does **not**
run again on later renders. There are no ref objects: keep what you need on `ctx` (`ctx.input = el`), which never
re-renders. On a component, `ref` is an ordinary prop.

## Elements and events

- Events are the browser's own. `oninput` fires on every keystroke; `onchange` fires when a field is committed. Names
  are lowercased, so `onClick` works, but use the browser's names: `ondblclick`, not `onDoubleClick`.
- Inputs are not forced back to their `value`. kyvo compares with what it last rendered, so text your handler rejects
  stays on screen.
- Write `class` and `for`.
- Style values need units: `top: '40px'`, not `top: 40`.
- `innerHTML` is ignored, and there is no `dangerouslySetInnerHTML`. Set trusted HTML through a `ref`.

## Children

- A component returns **one** element. There are no fragments or array returns.
- `{false}`, `{null}` and `{undefined}` arrive in `props.children` as `''`, which holds the position. When reading
  children, skip them in place: `props.children.map(c => c && <li>{c}</li>)`.

## Not there

Suspense, error boundaries, portals, server rendering, developer tools. `lazy()` covers code splitting.

## Fewer guard rails

Development builds throw for in-place mutation of an assigned store value, duplicate keys, a second `ctx.state`
or `debounced` under one name, a render that adds, skips or swaps a `ctx.effect`, `watch` during a render, a render loop, a
component that returns an array or other non-element, an object as a child, and a style value the browser ignores. Other
mistakes are silent, and there is no lint rule. The main ones: a destructured name that has gone stale in a callback (dev
builds warn for the common case, a name in an effect's own source), an effect
that is missing a value from its list, and a value computed during render used in a handler.
