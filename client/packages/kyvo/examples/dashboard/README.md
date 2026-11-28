# Dashboard: how far does kyvo stay smooth?

A simulated live stock dashboard, loaded until the page stops feeling smooth. It uses this package's `core.js` and
`helpers.js`, so it always tests the current kyvo.

    PROD=1 node build.js app && open index.html   # try it; pick a dashboard and turn the knobs
    node measure.js                               # time the four dashboards (add 4 for a 4x CPU slowdown)
    node measure.js limits                        # find the limits below (about 10 minutes)

## Smooth up to about

**Smooth** means a typical render takes under 16.7 ms (one frame at 60 fps), the page holds at least 58 fps and it keeps
up with its data.

| | Full speed | 4x CPU slowdown |
|---|---|---|
| Table rows on screen, text only | 1,900 | 690 |
| Table rows on screen, each with a sparkline | 810 | 380 |
| Heatmap tiles on screen | 5,000 | 2,300 |
| Symbols in a live-sorted, scrolling grid | 88,000 | 25,000 |
| Store writes a second | 1,800,000 | 280,000 |

- Rows and tiles are all rendered (no virtual scrolling) and measured on their own, with prices changing 10 times a second.
- The sorted grid renders only the visible rows. Its market gets busier as it grows (0.8 price changes a second per symbol).
- Writes are one per price change with no batching, over 1,000 symbols.

## The four dashboards

| Dashboard | What it adds | Full speed | 4x CPU slowdown |
|---|---|---|---|
| 1 Board, 40 symbols | a plain table | 1 ms, 60 fps | 1 ms, 60 fps |
| 2 Market, 1,000 symbols | virtual scrolling, sparklines, sorting, filtering | 5 ms, 60 fps | 5 ms, 60 fps |
| 3 Dashboard, 5,000 symbols | stats, watchlist, movers, trade tape, order book | 5 ms, 60 fps | 10 ms, 60 fps |
| 4 Terminal, 25,000 symbols | a live-sorted 25k-row grid, 100 more rows, 600 tiles, 12 charts, a 300-row tape | 15 ms, 60 fps | 43 ms, 39 fps |

Times are a typical render.

## What to know

- **kyvo's limit is what's on screen.** Every render re-runs and compares everything rendered. Virtual scrolling keeps
  that small however much data there is.
- **Your own data work can run out first.** Sorting and totalling every symbol is plain JavaScript, and live data forces it
  to be redone. Here the sorted grid's limit comes from the sort. To go further, recompute less often (the `resort` knob)
  or work out only the rows you will show.
- **Writes are cheap.** However many arrive, kyvo renders at most once a frame. What can cost is the work around each
  write, such as copying a large array, so collect fast data and write it in batches.
- **`memo` is for one case:** long lists of rows that mostly don't change. It isn't used here; see
  [MEMO.md](../../MEMO.md).

---

Measured on an M4 Mac mini in headless Chrome with a production build. The 4x slowdown imitates a slower processor; it is
not a real phone. Drawing pixels (paint) isn't counted. Expect timings to vary by a few milliseconds between runs, and
limits by 10 to 20%.
