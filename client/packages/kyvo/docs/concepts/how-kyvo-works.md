# How kyvo works

Most UI frameworks spend much of their code, and much of what they ask you to learn, on one question: *when this state
changes, which parts of the screen need to update?* Subscriptions, selectors, context providers, `memo`, `useCallback`,
signals and compilers all exist to answer this question.

kyvo never asks this question. **Any change to any state re-renders the whole app**, from the root, on the next
animation frame, and a keyed diff touches only the DOM that differs. Doing it this way is brute force, and it's on
purpose: it's [cheap enough](../guides/performance.md#measurements) as long as a screen renders what is visible rather than everything.

## What that removes

Every component runs on every render, so a component can read any state, from anywhere, and always see the current
value. That removes:

- **Subscriptions and selectors.** Reading a store is a plain property read.
- **Context and providers.** Shared state is a module you import.
- **`memo`, `useMemo`, `useCallback`.** Nothing is skipped, so nothing can be skipped wrongly, and there's no identity
  to keep stable.
- **Stale-closure bookkeeping.** `props` is one live object per component, so `props.x` is always current, and an
  effect's list only says when to *restart* it.
- **Update ordering.** There's one render at a time, always from the root, so two components can never disagree about
  the same state.

What remains is [six functions](../reference/core.md), and the whole core is [432 lines](../../core.js).

## The life of a write

Take a click handler that does `app.count++`:

1. **The write.** The store compares the new value with the old one (`Object.is`). They differ, so it stores the value
   and asks for a render on the next animation frame, unless one is already pending.
2. **Watchers.** Any [`watch`](../reference/core.md#watch) listeners on that store run *now*, with the new value stored.
3. **The rest of the handler.** `app.count` already reads as the new value. More writes, to any store, share the same
   pending render. The DOM hasn't changed yet.
4. **The frame.** kyvo re-renders from the root: every component runs, and the diff writes only what changed.
5. **After the commit.** New refs run, then effects that are new or whose restart list changed, parent first. Then the
   browser paints.

A write made while rendering, or by an effect, schedules another render on the next frame. A development build throws
if components keep writing to a store while rendering, 25 renders in a row ([render loop](../reference/errors.md#render-loop)).

## Three objects

Every component instance has three things that last between renders. Knowing which is which explains most of kyvo's
rules. A component is just `props => element`; `state` and `ref` are plain functions that find the instance being
rendered, which is why they work only during a render.

- **`props`** is one object, refilled in place on every render. `props.x` read inside a timer or listener is always
  current; a destructured name (`({ x }) => ...`) is a copy from one render.
- **`ref(...)`** is one plain object, the same on every render. Fields you put on it persist and never cause a render.
- **`state(...)`** is a store owned by the instance. It persists like a `ref`, and a write to it schedules a render.

All three are created when the component first appears and discarded when it's removed. Changing a component's `key`
starts it over ([Lists and keys](../guides/lists-and-keys.md#resetting-state)).

## What it costs

A render costs roughly one function call per component and one comparison per element on screen, whether or not
anything there changed. So its cost follows **how much is rendered**, not how much data there is. A phone shows a few
dozen rows, and a virtualized list of 10,000 items renders about the same few dozen. Measured on a Pixel 9:

- a [virtualized list of 10,000 items](../../examples/dashboard/README.md#an-app-screen) scrolls and swipes at 60 fps,
  about 2 ms a render;
- a [million-cell spreadsheet](../../examples/spreadsheet/README.md) with 40,000 formulas scrolls at 60 fps, and an
  edit that changes 10,000 cells is on screen in about 20 ms, mostly recalculation;
- [without virtualizing](../../examples/dashboard/README.md#smooth-up-to-about), a few hundred live rows still render
  within a frame.

It stops being enough when a screen keeps **thousands of elements mounted** and updates them many times a second. There,
frameworks that update only what changed go further. kyvo has built and measured memo, read tracking, per-component
re-rendering and signals ([Render ideas](../design/render-ideas.md)); each helped only large unvirtualized screens and
brought back stale UI, so kyvo as it comes has none of them. A build can
[turn on skipping](../guides/setup.md#skipping-components-that-have-not-changed) for such a screen: components whose props
and reads have not changed then do not run, and in return they may depend on nothing else. See
[Performance](../guides/performance.md).

## Why the rest follows

- **Rendering is never synchronous with a write**, so ten writes in a click produce one render.
- **Values are replaced, never mutated.** kyvo sees assignments, not changes inside a value, so stores stay one small
  proxy, values compare safely with `===`, and development builds can freeze them to catch mistakes.
- **The DOM is compared with the last render, never read back**, so unrelated re-renders leave typing, focus and
  selection alone.
- **Effects are the one place you describe change.** Displaying state needs no description of what changed; starting
  and stopping work does.
