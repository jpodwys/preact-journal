# Dashboard: how far does kyvo stay smooth?

A simulated live stock dashboard, loaded until the page stops feeling smooth, and a small app screen to scroll, swipe and
tap. It uses this package's `core.js` and `helpers.js`, so it always tests the current kyvo.

## The short answer

- **A realistic screen is easy.** A virtualized list of 10,000 items scrolls at 60 fps on a Pixel 9, about 2 ms a render.
- **Without virtualizing, a few hundred live rows are still smooth** on that phone, and about a thousand on a computer.
- **Stress it far enough and it gives out,** at the sizes below. Your own data work is often the first thing to.
- **A virtualized spreadsheet is smooth too,** with recalculation rather than rendering as the main cost of an edit
  (see [below](#a-spreadsheet)).

## Run it

    PROD=1 node build.js app && open index.html   # try it; pick a view and turn the knobs
    node measure.js                               # time the four dashboards (add 4 for a 4x CPU slowdown)
    node measure.js app                           # scroll, swipe and tap the app screen
    node measure.js limits                        # find the limits below (about 10 minutes)
    node measure.js phone                         # the same on an Android phone over USB (phone limits for the limits)
    node measure.js memo limits                   # any of these with components that have not changed skipped

## An app screen

An inbox of 10,000 conversations: a header, a scrolling list of tappable 64px rows (avatar, two lines of text, badge,
star button), swipe to archive and a tab bar. Only the rows near the screen are rendered (about 16 to 23, 11 elements and
8 components each).

| | This computer | Pixel 9 |
|---|---|---|
| Scrolling the list | 60 fps, 1 ms per render | 60 fps, 2 ms per render (4 ms at the 95th percentile) |
| Swiping a row | 60 fps, 1 ms per render | 60 fps, 2 ms per render |
| Tap until the change is rendered | 27 ms | 20 ms |

Scrolling and swiping re-render the whole screen every frame, with plenty of room to spare.

## Smooth up to about

**Smooth** means a typical render takes under 16.7 ms (one frame at 60 fps), the page holds at least 58 fps and it keeps
up with its data.

| | This computer | 4x CPU slowdown | Pixel 9 |
|---|---|---|---|
| Table rows rendered, text only | 2,400 | 880 | 560 |
| Table rows rendered, each with a sparkline | 1,000 | 440 | 240 |
| Heatmap tiles rendered | 6,000 | 2,400 | 1,900 |
| Symbols in a live-sorted, scrolling grid | 50,000 | 27,000 | 13,000 |
| Store writes a second | 1,600,000 | 280,000 | 210,000 |

- Rows and tiles are measured on their own, with prices changing 10 times a second. All of them are rendered (no virtual
  scrolling), though only those that fit are visible at once.
- The sorted grid renders only the visible rows. Its market gets busier as it grows (0.8 price changes a second per symbol).
- Writes are one per price change with no batching, over 1,000 symbols.

## With `MEMO` on

Everything else on this page is kyvo as it comes. [`MEMO`](../../docs/design/render-ideas.md#7-memo-and-partial-renders-behind-a-flag-built-off-by-default),
a build option of about 205 B, skips components whose props and reads have not changed. The largest sizes whose typical render stays under
16.7 ms and that keep up with the data, two searches each:

| Rendered at once | off | on |
|---|---:|---:|
| Table rows, text only | 690 to 1,000 | 2,000 to 2,100 |
| Table rows, each with a sparkline | 310 to 500 | 1,000 to 1,100 |
| Heatmap tiles | 1,900 to 2,300 | 6,800 |
| Symbols in a live-sorted, scrolling grid | 38,000 | 45,000 |

**Compare off with on here, not with the table above:** these are from a slower cloud machine, and 58 fps was not required (it paints in
software; 6,800 tiles ran at about 41 fps). They have not been measured on the computer or the phone of the other tables.
Store writes a second showed no clear change. Scrolling the app screen went from 0.8 to 0.2 ms a render, at 60 fps both ways, and a tap is as quick as before.

It helps when few of the rows change at a time. The sorted grid gains little because it is already virtualized and its limit is the sort.

## The four dashboards

| Dashboard | What it adds | This computer | 4x CPU slowdown | Pixel 9 |
|---|---|---|---|---|
| 1 Board, 40 symbols | a plain table | 1 ms, 60 fps | 1 ms, 60 fps | 2 ms, 60 fps |
| 2 Market, 1,000 symbols | virtual scrolling, sparklines, sorting, filtering | 5 ms, 60 fps | 4 ms, 60 fps | 10 ms, 60 fps |
| 3 Dashboard, 5,000 symbols | stats, watchlist, movers, trade tape, order book | 9 ms, 60 fps | 9 ms, 60 fps | 16 ms, 60 fps |
| 4 Terminal, 25,000 symbols | a live-sorted 25k-row grid, 100 more rows, 600 tiles, 12 charts, a 300-row tape | 15 ms, 60 fps | 39 ms, 40 fps | 46 ms, 37 fps |

Times are a typical render. On a phone the panels stack in one column and the columns narrow; the same elements are
rendered.

## A spreadsheet

[examples/spreadsheet](../spreadsheet/README.md) is 10,000 rows by 100 columns with 40,000 formulas, virtualized both
ways.

| | This computer | Pixel 9 |
|---|---|---|
| Scrolling, a whole new screen a frame | 60 fps, 5 ms per render (95th percentile) | 60 fps, 9 ms |
| An edit that changes 10,000 cells, until rendered | 18 ms, 13 ms of it recalculating | 19 ms, 16 ms of it recalculating |
| Arrow key until rendered | 3 ms | 26 ms |

At a 4x CPU slowdown on the computer, the whole-new-screen case drops to 38 fps. On the phone, hard flings can move
past the extra cells rendered around the screen.

## What to know

- **kyvo's limit is what is rendered.** Every render re-runs and compares everything rendered. Virtual scrolling keeps
  that small however much data there is, which is why the app screen is so cheap.
- **Your own data work can run out first.** Sorting and totalling every symbol is plain JavaScript, and live data forces it
  to be redone. Here the sorted grid's limit comes from the sort. To go further, recompute less often (the `resort` knob)
  or work out only the rows you will show.
- **Writes are cheap.** However many arrive, kyvo renders at most once a frame. What can cost is the work around each
  write, such as copying a large array, so collect fast data and write it in batches.
- **Skipping is for one case:** long lists of rows that mostly don't change. It is off here unless you ask for it; see
  [With `MEMO` on](#with-memo-on).

---

Measured in production builds: headless Chrome on an M4 Mac mini, and Chrome on a Pixel 9 over USB. The 4x slowdown
imitates a slower processor and is not a phone. A render is kyvo's work plus layout; drawing pixels (paint) isn't counted.
The app screen is scrolled by code at 24px a frame, not by a flinging finger. Tap time includes waiting for the next
frame. Expect timings to vary by a few milliseconds between runs and limits by 10 to 40%; where runs differed, the limits
table shows the lower one.
