# Performance

kyvo re-renders everything and asks you to learn nothing about it: no `memo`, selectors or subscriptions. The cost of a
render follows **what is rendered**: roughly one function call per component and one comparison per element on screen.
It does not depend on how much data there is or how much changed.

The things that keep an app fast are the ordinary ones, whichever framework you use:

- **Virtualize long lists.** Render the rows near the screen, not the whole list. This is the one that matters most.
- **Batch fast data.** Write a live feed to the store every 100 ms, not on every message.
- **Debounce typing** that triggers expensive work.
- **Watch your own work on large data.** Sorting, filtering or totalling everything on every render often runs out of
  time before rendering does. Memoize those functions on their inputs (see
  [Derived data](../concepts/state.md#derived-data)).

## What has been measured

Load tests on an M4 Mac mini and a Pixel 9, using production builds:

| Example | What it shows |
|---|---|
| Dashboard, app screen | A virtualized list of 10,000 items scrolls and swipes at 60 fps on the phone, about 2 ms a render. A tap is on screen in about 20 ms. |
| Dashboard, live data | A 5,000-symbol dashboard with stats, watchlist, movers and order book holds about 60 fps on the phone; a 25,000-symbol one on the computer. The phone took 210,000 unbatched store writes a second. |
| Spreadsheet | 1,000,000 cells with 40,000 formulas scroll at 60 fps on the phone. An edit that changes 10,000 cells is on screen in about 20 ms, most of it recalculation. Plain app code does the memoizing. |

## Where it stops

Without virtualization, how many live rows fit in one frame (prices changing 10 times a second, everything rendered):

| | Computer | 4x CPU slowdown | Pixel 9 |
|---|---|---|---|
| Table rows, text only | 2,400 | 880 | 560 |
| Table rows, each with a sparkline | 1,000 | 440 | 240 |
| Heatmap tiles | 6,000 | 2,400 | 1,900 |

The largest dashboard, 25,000 symbols with hundreds of extra rows, tiles and charts, held 60 fps on the computer and
dropped to 37 fps on the phone.

So: if a screen must keep **thousands of elements mounted and update them often**, kyvo is the wrong tool, and
frameworks with memoization or fine-grained updates go much further. Below that, it has room to spare.

## Virtualizing a list

A virtual list renders a tall, empty spacer the height of the whole list, and only the rows that are visible (plus a few
either side) positioned inside it. The scroll position is the only state:

```jsx
function VirtualList({ items, rowHeight, height, Row }, ctx) {
  const s = ctx.state({ top: 0 });
  const first = Math.max(0, Math.floor(s.top / rowHeight) - 5);
  const last = Math.min(items.length, Math.ceil((s.top + height) / rowHeight) + 5);

  return (
    <div style={{ height: height + 'px', overflowY: 'auto' }} onscroll={e => { s.top = e.currentTarget.scrollTop; }}>
      <div style={{ height: items.length * rowHeight + 'px', position: 'relative' }}>
        {items.slice(first, last).map((item, i) => (
          <div key={item.id} style={{ position: 'absolute', top: (first + i) * rowHeight + 'px', height: rowHeight + 'px', width: '100%' }}>
            <Row item={item} />
          </div>
        ))}
      </div>
    </div>
  );
}
```

Every scroll event writes `s.top`; all writes in a frame share one render. The dashboard and spreadsheet examples have
fuller versions (variable viewport, both axes).

## Measuring

- **Time a render** in the browser's performance panel: kyvo's render is one `requestAnimationFrame` callback.
- **Force a render** in a benchmark with `render(vnode, host)`, which is synchronous.
- **Use a production build** (`__DEV__` false). Development builds freeze stored values and run checks on every
  render, so their timings overstate the cost.
- **Test on a phone**, or with CPU throttling. A fast computer hides a lot.

## What kyvo does not do, and why

kyvo has no `memo` and no automatic skipping of unchanged components. Several approaches were built and measured:
hand-written `memo` (1.0 to 4.7x faster on large lists of pure rows), automatic memo by recording store reads,
re-rendering only the component whose local state changed, and a rewrite on signals. Each helped large unvirtualized
screens, and each made stale UI possible again. None is in the core, because virtualizing serves the same cases without
that risk. The measurements, and recipes to add each one back, are in the [design notes](../design/README.md),
starting with [the memo recipe](../design/memo.md).
