# Dashboard: how far does brute force go?

A simulated real-time stock dashboard in four iterations of increasing size, used to find where kyvo's re-render-everything
design stops being enough. It imports `core.js` and `helpers.js` from this package, so it always runs the current framework.

    PROD=1 node build.js app && open index.html   # then pick an iteration; every knob is in the URL
    node measure.js                               # render times for all four (node measure.js 4: 4x CPU slowdown)
    npm run test:dashboard                        # from the repo root: every iteration boots and updates

| Iteration | Symbols | What it adds |
|---|---|---|
| 1 Board | 40 | a plain table, every row rendered |
| 2 Market | 1,000 | virtual scrolling, sparklines, sortable live columns, debounced filter, throttled ingest |
| 3 Dashboard | 5,000 | stats bar, watchlist cards, movers, trade tape, order book, sector bars |
| 4 Terminal | 25,000 | a live-sorted 25k-row grid, a 100-row table that is not virtualized, a 600-tile heatmap, 12 charts, a 300-row tape |

## What the load test found

The four iterations as built, measured with `node measure.js` on an M4 Mac mini in headless Chrome:

| Iteration | 1 | 2 | 3 | 4 |
|---|---|---|---|---|
| Median render, full speed (ms) | 1.2 | 4.6 | 6.4 | 15.5 |
| Frames per second, full speed | 60 | 60 | 60 | 60 |
| Median render, 4x CPU slowdown (ms) | 0.8 | 4.8 | 9.9 | 43.3 |
| Frames per second, 4x CPU slowdown | 60 | 60 | 60 | 39 |

Frames per second can stay high while a render overruns a frame: from iteration 2 on, data arrives every 100 ms, so only
some frames have a render in them. Render time shows the cost sooner.

The findings below come from loading the dashboard harder, on the same machine.

- **Write rate is not the problem:** kyvo renders at most once per animation frame, however many writes arrive. What
  costs is the work around each write, such as copying a large array. Iteration 3 with 25,000 symbols and 100,000 ticks
  a second was 72% busy at 58 fps writing the store on every tick, and 16% busy at 60 fps collecting ticks and writing every
  100 ms.
- **The app's own O(N) derived data breaks first.** Derived data here means what the app computes from the symbols before
  anything can be drawn: the filtered and sorted grid, the market totals, the top movers and the sector averages. Each
  looks at every symbol, so its cost grows with the data even though the number of rows on screen does not. It is plain
  JavaScript that would cost the same under any rendering library.
  - It is already cached until its inputs change. With live prices they change on every batch, so it is redone each time.
  - The sort of 25,000 rows is the largest piece. It starts from its previous result, which is far cheaper than sorting
    from scratch while little moves.
  - In iteration 4, derived data is still roughly a quarter to a third of a render. The rest is components, diffing and
    DOM writes, then the browser's style and layout.
  - An app that needs more room can recompute less often (the `resort` setting re-sorts at most every so often; frames
    that do sort are still slow), or find only the rows it will show instead of sorting them all.
- **kyvo's own limit is rendered DOM nodes.** Every render re-runs every component on screen and compares every element,
  so the cost follows what is rendered, not how much data there is. Measured with the live grid and the other panels
  switched off, here is about the most that still renders within one 60 fps frame (16.7 ms, typical render):

  | | Full speed | 4x CPU slowdown |
  |---|---|---|
  | Table rows, each with a sparkline (about 11 elements) | 1,000 (16 ms, 60 fps) | 300 (14 ms, 60 fps) |
  | Heatmap tiles (about 3 elements) | 6,000 (16 ms, 57 fps) | 2,000 (16 ms, 59 fps) |

  Past that the page still works, with renders that take more than a frame: 3,000 rows took 32 ms (50 fps) at full speed and
  123 ms (13 fps) at 4x. The figures include the components' own work and the browser's style and layout, not only kyvo's
  diffing. To repeat them, open iteration 4 with
  `N=10000&rate=5000&market=0&stats=0&movers=0&sectors=0&book=0&charts=0&tapeRows=0` and set `pinned` (rows) or `tiles`.
- **`memo` helps only large lists of pure rows that mostly do not change,** and does nothing for derived data. This copy of
  the dashboard has none; [MEMO.md](../../MEMO.md) has the recipe and its measurements.

Not measured: paint, real phones, parsing real network data.
