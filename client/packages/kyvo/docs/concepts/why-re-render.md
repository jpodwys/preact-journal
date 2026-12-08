# Why re-render everything

Most UI frameworks spend much of their code, and much of what they ask you to learn, on one question: *when this piece
of state changes, which parts of the screen need to update?* Subscriptions, selectors, context providers, `memo`,
`useCallback`, dependency arrays, signals and compilers are all different answers to it.

kyvo does not ask the question. **Any change to any state re-renders the whole app**, from the root, on the next
animation frame. A keyed virtual DOM diff then compares the new tree with the last one and touches only the DOM that
actually differs. It is brute force, chosen on purpose: the work it saves you is worth more than the work it costs the
browser, as long as screens render what is visible rather than everything.

## What that removes

Because every component runs on every render, a component can read whatever it likes, from wherever it likes, and
always see the current value. That removes:

- **Subscriptions and selectors.** Reading a store is a plain property read. Nothing records it.
- **Context and providers.** Shared state is a module you import.
- **`memo`, `useMemo`, `useCallback`.** Nothing is skipped, so nothing can be skipped wrongly, and there is no identity
  to preserve.
- **Stale-closure bookkeeping in effects.** Props are one live object per component, so `props.x` is always current.
  An effect's dependency list is only there to say when to *restart*.
- **Per-component scheduling.** There is one render at a time, always from the root, so there is no ordering between
  parent and child updates to get wrong, and no "tearing" between two components that read the same state.

What remains is five things to learn: [`render`](../reference/render.md), [`store`](../reference/store.md),
[`watch`](../reference/watch.md), and two methods on each component's `ctx`: [`ctx.state`](../reference/ctx-state.md)
and [`ctx.effect`](../reference/ctx-effect.md). The whole core is about 340 lines and 1.7 KB brotli.

## What it costs

Re-running everything is not free. A render costs roughly one function call per component and one comparison per
element on screen, whether or not anything there changed. So the cost of a render follows **how much is rendered**,
not how much data there is or how much changed.

That turns out to be the right thing to optimize for. A phone screen shows a few dozen rows; a virtualized list of
10,000 items renders about the same few dozen. Measured on a Pixel 9:

- a virtualized list of 10,000 items scrolls and swipes at 60 fps, about 2 ms per render;
- a million-cell spreadsheet with 40,000 formulas scrolls at 60 fps, and an edit that changes 10,000 cells is on screen
  in about 20 ms, most of it recalculating formulas rather than rendering;
- a few hundred live rows that are *not* virtualized (240 with a sparkline each, 560 of plain text) still render within
  a frame.

Where it stops: a screen that keeps **thousands of elements mounted** and updates them many times a second. There,
frameworks that update only what changed (memoization, signals, fine-grained reactivity) go much further. The numbers
are in [Performance](../guides/performance.md).

## The rule kyvo follows

> A performance feature earns its place only if someone using a realistic screen would notice it.

kyvo has built and measured several ways to render less: hand-written `memo`, automatic memo by recording store
reads, re-rendering only the component whose local state changed, and a version of kyvo rewritten on signals. Each
one helped large, unvirtualized screens. Each one also brought back a way for the UI to show stale data silently, and
the cases it helped are better served by virtualizing. None of them is in the core. The
[design notes](../design/README.md) keep the measurements, and the recipes, in case that ever changes.

## Why the rest of the design follows from it

Several of kyvo's choices exist because it re-renders everything, not alongside it:

- **Rendering is never synchronous with a write.** A click that changes ten values produces one render, on the next
  frame. (See [The mental model](mental-model.md).)
- **Values are replaced, never mutated.** kyvo notices assignments to a store, not changes inside a value. That keeps
  the store a plain proxy with one trap, makes values safe to compare with `===`, and lets development builds freeze
  them to catch mistakes.
- **The DOM is compared with the last render, never read back.** If kyvo compared with the live page, re-rendering
  everything would keep reverting what the user is typing. Comparing with its own previous output means unrelated
  re-renders leave typing, focus and selection alone.
- **Effects are the one place you describe change.** Displaying state needs no description of what changed. Starting
  and stopping work (a timer, a socket, a fetch) does, so that is the one thing you declare.
