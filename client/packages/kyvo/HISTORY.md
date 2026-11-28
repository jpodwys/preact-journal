# History: experiments and the original port

Background kept for the record. The performance ideas here were built or considered and **not adopted**; the
[Performance](README.md#performance) section of the README says why. Figures are from when each was measured, on older
versions of kyvo.

## Render optimization ideas we tried

None of these is in `core.js`; [RENDER-IDEAS.md](RENDER-IDEAS.md) has the full data, the patches, and how to re-implement each one that was built.
They only matter once an app renders thousands of elements at once (about 1,000 plain rows on a fast desktop, about 300 on a phone-speed CPU).
Virtualize first (about 60 rows), then `memo` the rows.

| Idea | Status | Size | What it bought | Risk |
|---|---|---:|---|---|
| Hand-written `memo(C)` | built, removed; recipe in [MEMO.md](MEMO.md) | about +100 B | 1.0 to 4.7x on big lists of pure rows | stale UI if the component reads a store or `ctx.state` |
| **Automatic memo** (record store reads, skip when props and reads are unchanged) | **built and measured, not adopted** | +232 B | matches hand memo with no app changes | stale UI if a component reads a non-prop, non-store value |
| Component-level re-render for `ctx.state` | built and measured, not adopted | +110 B | 1 of 1,000 stateful rows: 4.4 to 0.1 ms; scroll work 4.3 to 1.5 ms | other components no longer refreshed by a local write |
| Subscription tracking | **never built as one thing** (its two halves are the two rows above) | est. +300 to 450 B | O(changed) per update | unsubscribe, ordering, read-tracking hazard |
| Kyvo rewritten on signals | prototype and journal port, not adopted | framework +20% | 2 to 3x less main-thread time on big stable grids | silent staleness without thunks |
| Selector memo, build-time auto memo | designed only | est. +130 to 170 B | | missing selector entries; conservative analysis |

**Automatic memo, the data.** Journalize: 388 of 388 unit tests pass (dev build), 383 of 386 prod (the 3 failures count calls of a probe component).
kyvo's own suite: 130 of 134 prod, and all 4 failures assert brute-force re-running. Benchmark (js-framework-benchmark, median ms, geometric mean over
9 operations): plain 49.5, hand memo 37.1, auto 39.1; no regression on create or replace. Dashboard, 12,000 tiles, work per frame: plain 38.7 ms
(36 fps), hand memo 24.1 ms (50 fps), auto 19.7 ms (52 fps); at 4x slowdown 168.8, 100.7 and 82.9 ms. The journal gains nothing from any of
them (its root render is about 0.5 ms).

**To bring automatic memo back,** apply the patch in [RENDER-IDEAS.md](RENDER-IDEAS.md#how-to-put-it-back) to `core.js`, mark the components that
read non-store data `Component.fresh = 1`, and change the handful of tests that assert brute-force re-running (the same section lists them).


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

Since then the renderer took the ideas in `PREACT11-IDEAS.md` (handler table, per-key style diff, `moveBefore`, `value`/`checked`
after children, `list`/`form` as attributes): fixes for `<select value>`, range inputs, CSS custom properties, `<input list>` and
focus on a moved row. (Lazy positional child matching was adopted, measured at a 10-15% gain on large plain lists, and removed
again: +102 B for something virtualization and `memo` already cover.) Sizes are in `node test/size.js`.

### Real bugs the port found (several exist in the original app too)

- A pending debounced save wrote into whichever entry was on screen when it fired (type, then Next within 500 ms).
- Replaying a queued offline delete at boot navigated the user to /entries.
- A boot replay of a queued create replaced the entry on screen.
- Framework: removing a string `style` did not clear it; a stale detached text node could be re-inserted
  after a contenteditable edit; falsy `0` was read as a key; unitless numeric styles are ignored (VirtualScroll needed `px`).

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
