# History: experiments and the original port

> Written when components took a `ctx` argument (`ctx.state`, `ctx.effect`); those are now the imported `state` and `effect`, and `ref` replaced fields on ctx.

Background kept for the record. The performance ideas here were built or considered and **not adopted**; the
[Performance](../guides/performance.md) guide says why. Figures are from when each was measured, on older
versions of kyvo.

## Render optimization ideas we tried

None of these is in `core.js`; [Render ideas](render-ideas.md) has the full data, the patches, and how to re-implement each one that was built.
They only matter once an app renders thousands of elements at once (about 1,000 plain rows on a fast desktop, about 300 on a phone-speed CPU).
Virtualize first (about 60 rows), then `memo` the rows.

| Idea | Status | Size | What it bought | Risk |
|---|---|---:|---|---|
| Hand-written `memo(C)` | built, removed; recipe in [the memo recipe](memo.md) | about +100 B | 1.0 to 4.7x on big lists of pure rows | stale UI if the component reads a store or `ctx.state` |
| **Automatic memo** (record store reads, skip when props and reads are unchanged) | **built and measured, not adopted** | +232 B | matches hand memo with no app changes | stale UI if a component reads a non-prop, non-store value |
| Component-level re-render for `ctx.state` | built and measured, not adopted | +110 B | 1 of 1,000 stateful rows: 4.4 to 0.1 ms; scroll work 4.3 to 1.5 ms | other components no longer refreshed by a local write |
| Subscription tracking | **never built as one thing** (its two halves are the two rows above) | est. +300 to 450 B | O(changed) per update | unsubscribe, ordering, read-tracking hazard |
| Kyvo rewritten on signals | prototype and journal port, not adopted | framework +20% | 2 to 3x less main-thread time on big stable grids | silent staleness without thunks |
| Selector memo | designed only | est. +130 to 170 B | | missing selector entries |
| Compiled memo (a build step caches JSX) | prototype, not adopted | +78 to +275 B | about 10x when little changes in 1,000 rows; the journal's list 1.48 to 0.69 ms at 4x slowdown | stale UI from a compiler mistake |
| Calling components without hooks directly (a build step) | prototype, not adopted | -9 B | 10 to 20% on lists | an error takes the parent down too; components with one root tag share an element |
| Small changes to `core.js` (same fields on every instance, and six more) | measured, not adopted | -1 to +22 B each | 8 to 9% on large lists at best | |

**Automatic memo, the data.** Journalize: 388 of 388 unit tests pass (dev build), 383 of 386 prod (the 3 failures count calls of a probe component).
kyvo's own suite: 130 of 134 prod, and all 4 failures assert brute-force re-running. Benchmark (js-framework-benchmark, median ms, geometric mean over
9 operations): plain 49.5, hand memo 37.1, auto 39.1; no regression on create or replace. Dashboard, 12,000 tiles, work per frame: plain 38.7 ms
(36 fps), hand memo 24.1 ms (50 fps), auto 19.7 ms (52 fps); at 4x slowdown 168.8, 100.7 and 82.9 ms. The journal gains nothing from any of
them (its root render is about 0.5 ms).

**To bring automatic memo back,** apply the patch in [Render ideas](render-ideas.md#how-to-put-it-back) to `core.js`, mark the components that
read non-store data `Component.fresh = 1`, and change the handful of tests that assert brute-force re-running (the same section lists them).


## Effects: from `ctx.mount` and an `effect()` helper to one `ctx.effect`

kyvo first had `ctx.mount(fn)` in the core (run once, return a cleanup) and an `effect(ctx, fn, deps, key?)` helper on top of it that
added deps, reruns and keys, with its own flags and a microtask for reruns. They are now one core method, `ctx.effect(fn, deps?)`.
Sizes (esbuild only, brotli q11, `_` mangled): core 1,642 to 1,730 B; core with every helper 2,079 to 2,013 B; the journal page, which
never used the helper, 9,069 to 9,137 B.

What the design came down to, and what was measured on the way:

- **Position is the identity, so there is no key.** A key was only ever there to tell two effects in one component apart. Order does
  that, at the price of hooks' rule (call them unconditionally); a dev check now throws when a render calls more or fewer than the first.
  `ctx.state` and `debounced` keep their keys: state slots are deliberately findable by name (conditional calls are fine), and
  `debounced`'s key is also what gives each item its own pending save.
- **Every run goes through the post-commit queue**, so a rerun happens right after the commit in the same `render()` call. That dropped the
  microtask, the "has it mounted yet" flag and the "was it unmounted while waiting" flag, and errors are contained like a mount's.
- **A call that does nothing must not create closures.** The first version cost about 60 ns a call on a render that changed nothing, against
  about 20 ns for `ctx.mount`. Nothing in the method's logic was slow. The likely cause (stub versions and the fix point to it, but we did not
  inspect V8) is that V8 builds a context for the variables a function's inner closures capture on *every* call, even one that returns
  early, and the deps comparison made a closure per call. The fix was an early return for a call without
  deps once the first render has succeeded, and keeping the closure that queues a run in its own function. Measured, 20,000 components with two
  effects each, nothing changing (best of 7): plain 5.4 ms, `ctx.mount` 5.8, `ctx.effect` 6.4 (7.5 before the fix).
- **Rejected on the way:** keeping `effect` in helpers (the journal pays for the core anyway, and two concepts stay), a shared constant for the
  default deps (no clear gain), storing records directly on the instance (smaller in isolation, bigger in the real build).
- **Known and left alone:** an effect that synchronously unmounts its own tree leaves a sibling's queued effect running after unmount (the
  old `mount` did the same); a `render()` from inside a ref during the drain can run an older effect after a newer one, and the next
  render corrects it.

## The port from Preact 8

### Size (same gulp pipeline, `__DEV__` false, brotli q11, nothing mangled)

Measured when the app moved to kyvo. The Preact 8 front end it replaced is in this repo's git history, and mini-preact (the runner-up experiment, a Preact-8-compatible renderer)
is not part of the repo; its row is kept as a baseline.

| | `dist/index.html.br` | JS bundle br | framework alone br |
|---|---|---|---|
| Preact 8 front end (before) | 12,160 | 10,374 | 3,148 |
| mini-preact (experiment) | 10,701 | 8,911 | 1,748 |
| kyvo | **9,950** | **8,134** | **1,583** |

(Against the Preact 8 build that was actually deployed, the served page was 12,041 B, so the real saving was 2,087 B, 17.3%.)
Still one inlined `index.html` (single script, no `src`). With `mangleProps /^_/` (an experiment, not what ships)
the three are 12,065 / 10,631 / ~9,910. Performance: the journal app re-renders in about 0.5 ms with 20,000 entries (VirtualScroll caps the rows).

Since then the renderer took the ideas in [Ideas from Preact 11](preact11-ideas.md) (handler table, per-key style diff, `moveBefore`, `value`/`checked`
after children, `list`/`form` as attributes): fixes for `<select value>`, range inputs, CSS custom properties, `<input list>` and
focus on a moved row. (Lazy positional child matching was adopted, measured at a 10-15% gain on large plain lists, and removed
again: +102 B for something virtualization and `memo` already cover.) Sizes are in `node test/size.js`.

### Real bugs the port found (several exist in the original app too)

- A pending debounced save wrote into whichever entry was on screen when it fired (type, then Next within 500 ms).
- Replaying a queued offline delete at boot navigated the user to /entries.
- A boot replay of a queued create replaced the entry on screen.
- Framework: removing a string `style` did not clear it; a stale detached text node could be re-inserted
  after a contenteditable edit; falsy `0` was read as a key; unitless numeric styles are ignored (VirtualScroll needed `px`).

- Framework (found and fixed 2026-12-29, there since the port): pressing Enter in the middle of an entry splits its text node, and the
  render after the save moved the original one in front of what the browser had added. The entry was rearranged on screen, and
  saved that way at the next key. A child kyvo already has is now moved only if a key moved or it comes before its previous sibling.

### Known limits / not verified

- Entry shares one debounce timer between its date and text fields, so editing the date and then the text within 500 ms saves only
  the text (inherited from the original). Saves are no longer lost by leaving the entry or switching to another one within
  the window (the pending save runs on the way out, and each entry has its own timer; there are specs, including an end-to-end journey).
- Text typed while a create POST is pending is not sent (inherited from the original).
- Known bug (pre-existing, found while auditing, not fixed): typing in a brand-new entry and leaving within 500 ms loses it. The route
  handler discards the still-blank new entry before the Entry unmounts and runs its pending save, so the save has nothing to attach to
  (the same journey fails on the code from before the audit).
- A failed login shows the user nothing and leaves an unhandled promise rejection (pre-existing). The 401 worry is not reachable
  today: the server answers a bad password with 400 and rate limiting with 429, and only authenticated routes return 401; but
  no request opts out of 401 handling (the unused `skipAuth` option was removed), so a future 401 from login would expire the active account.
- Not run: the app test layers against a mangled bundle; any manual click-through on a real device.
