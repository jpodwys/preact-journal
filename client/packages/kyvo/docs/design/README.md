# Design notes

These pages record decisions: what was built, measured, adopted or left out, and why. They are an archive, not part of
the guide: background, not instructions. Figures are from when each was measured, often on older versions of kyvo, and patches in them may not
apply to today's `core.js`. Several refer to the journal app, the first app built on kyvo.

| Note | What it covers |
|---|---|
| [History](history.md) | Render optimizations tried and not adopted, how one `effect` came to replace `ctx.mount`, and the port of the journal app from Preact 8, with the bugs it found |
| [Render ideas](render-ideas.md) | Every idea for rendering less: hand-written memo, automatic memo by read recording, component-level re-render, subscriptions, a signals rewrite, compiled memo and direct calls. Data, patches, and how to put each back |
| [The memo recipe](memo.md) | How to add `memo` back: three framework edits, the app edit, the tests, and how to tell whether you need it |
| [Ideas from Preact 11](preact11-ideas.md) | Which techniques from Preact 11's diff were adopted (handler table, per-key style diff, `moveBefore`, `value` after children, `list` and `form`), which were not, and their measurements |
| [Opt-in features](opt-in-features.md) | A design, not built, for core features that cost nothing unless an app turns them on |
| [Blur on removal](blur-on-removal.md) | A handler that still runs as its element is removed, and the few bytes that would stop it |
| [Spread safety](spread-safety.md) | What spreading untrusted data into props can do, how other frameworks compare, and a proposal |

## Principles

The decisions above follow a few rules:

- **Re-render everything first.** Any write re-renders the whole app. A way of rendering less must earn its bytes and its new ways to
  go wrong on a realistic screen. ([How kyvo works](../concepts/how-kyvo-works.md))
- **Fail loudly in development, cost nothing in production.** A mistake that would fail silently gets a development
  check, removed by `__DEV__`.
- **Measure, and keep the measurement.** Sizes are brotli q11 of a minified production build; performance claims name the
  device. Ideas that were not adopted keep their data here so nobody has to redo the work.
- **Helpers before core.** Anything that can be a tree-shakeable helper built on `state`, `effect` and `ref` lives in `helpers.js`.

## Open questions

Undecided points in the current design:

- Whether `listen` should call the first render's `fn` (as now) or the latest.
- The render-loop threshold (25) and its message wording.
- Batched store writes: `Object.assign(store, {...})` runs watchers after each key, so a watcher can see half-applied
  state. A `patch(store, delta)` that defers watchers until every key is applied is proposed in
  [Opt-in features](opt-in-features.md#recommendations), as a default rather than an option.
