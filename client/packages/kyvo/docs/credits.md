# Credits

kyvo owes the most to [Preact](https://github.com/preactjs/preact), by Jason Miller and contributors.

- **The renderer descends from it.** kyvo's began as a from-scratch replacement for Preact 8, written for the journal
  app: `h()`, `render()` and a keyed virtual DOM diff.
- **Some code is adapted from Preact 11:** the per-key `style` diff, including `setStyle`. Its license is in
  [`THIRD-PARTY-NOTICES.md`](../THIRD-PARTY-NOTICES.md); keep it with any copy of `core.js`.
- **Techniques taken from Preact 11 and written for kyvo:** one lasting listener per event with the current handler in
  a table, applying `value` and `checked` after the children, setting `list` and `form` as attributes, repositioning
  with `moveBefore`, and trying a child's old position before building a key map. Details:
  [Ideas from Preact 11](design/preact11-ideas.md).

From [React](https://react.dev), which Preact itself follows: function components and `props`, JSX, keys, callback
refs, a setup function that returns its cleanup, dependency lists in `ctx.effect`, and `lazy()`.
