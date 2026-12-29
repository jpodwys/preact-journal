# Performance

kyvo re-renders everything and asks you to learn nothing about it: no `memo`, selectors or subscriptions. The cost of a
render follows **what is rendered**: roughly one function call per component and one comparison per element on screen.
It doesn't depend on how much data there's or how much changed.

The things that keep an app fast are the ordinary ones, whichever framework you use:

- **Virtualize long lists.** Render the rows near the screen, not the whole list. This is the one that matters most.
- **Batch fast data.** Write a live feed to the store every 100 ms, not on every message.
- **Debounce typing** that triggers expensive work.
- **Watch your own work on large data.** Sorting, filtering or totalling everything on every render often runs out of
  time before rendering does. Memoize those functions on their inputs (see
  [Derived data](../concepts/state.md#derived-data)).

## Measurements

Load tests on an M4 Mac mini and a Pixel 9, using production builds. Each example's README has the full numbers and the
script that measures them (`node measure.js`).

| Example | What it shows |
|---|---|
| [Dashboard, app screen](../../examples/dashboard/README.md#an-app-screen) | A virtualized list of 10,000 items scrolls and swipes at 60 fps on the phone, about 2 ms a render. A tap is on screen in about 20 ms. |
| [Dashboard, live data](../../examples/dashboard/README.md#the-four-dashboards) | A 5,000-symbol dashboard with stats, watchlist, movers and order book holds about 60 fps on the phone; a 25,000-symbol one on the computer. The phone took [210,000 unbatched store writes a second](../../examples/dashboard/README.md#smooth-up-to-about). |
| [Spreadsheet](../../examples/spreadsheet/README.md) | 1,000,000 cells with 40,000 formulas scroll at 60 fps on the phone. An edit that changes 10,000 cells is on screen in about 20 ms, most of it recalculation. Plain app code does the memoizing. |

## Where it stops

Without virtualization, how many live rows fit in one frame (prices changing 10 times a second, everything rendered;
[details](../../examples/dashboard/README.md#smooth-up-to-about)):

| | Computer | 4x CPU slowdown | Pixel 9 |
|---|---|---|---|
| Table rows, text only | 2,400 | 880 | 560 |
| Table rows, each with a sparkline | 1,000 | 440 | 240 |
| Heatmap tiles | 6,000 | 2,400 | 1,900 |

The largest dashboard, 25,000 symbols with hundreds of extra rows, tiles and charts, held 60 fps on the computer and
dropped to 37 fps on the phone.

So: if a screen must keep **thousands of elements mounted and update them often**, kyvo as it comes is the wrong tool, and
frameworks with memoization or fine-grained updates go much further. Below that, it has room to spare. The next section moves
that limit.

## Skipping what has not changed

`MEMO` is a build option, off by default, that adds nothing to a bundle without it and about 205 B with it. A component then runs only when its
props or a store or `state` value it read has changed ([how to turn it on](setup.md#skipping-components-that-have-not-changed)).
How many fit in one frame, on a cloud machine slower than the ones above, so compare the columns with each other only
([details](../../examples/dashboard/README.md#with-memo-on)):

| Rendered at once | off | on |
|---|---:|---:|
| Table rows, text only | 690 to 1,000 | 2,000 to 2,100 |
| Table rows, each with a sparkline | 310 to 500 | 1,000 to 1,100 |
| Heatmap tiles | 1,900 to 2,300 | 6,800 |
| Symbols in a live-sorted, scrolling grid | 38,000 | 45,000 |

- **It helps** when many components are on screen and few change at a time.
- **It does not help** when every row changes, when each row is given a new function, object or children on every render, or when the list
  is virtualized already. The journal showed no clear difference.
- **It costs a little when nothing can be skipped.** Checking is cheap next to running a component, except for tiny ones that take many props
  or read many store values and change every time ([figures](../design/render-ideas.md#what-it-costs-when-it-does-not-help)).
- **It asks for one thing:** a component may depend only on its props, stores and `state`. In development, [one that does not throws](../reference/errors.md#skipped-but-would-have-changed).

### Giving rows a handler

A function made during the render is new every time, so a component that is given one always runs. On a plain element
(`<li onclick={() => …}>`) an inline function is fine, and so it is for a handful of components. For a long list with skipping on:

```jsx
// every row runs, on every render of the list
<Row item={item} onSelect={() => select(item.id)} />

// the row makes its own handler; `select` is a module function that writes to a store
const Row = ({ item }) => <li onclick={() => select(item.id)}>{item.name}</li>;
<Row item={item} />

// a row that should not know what a click does: a shared function, and what to call it with
const Row = ({ id, onSelect }) => <li onclick={() => onSelect(id)}>{id}</li>;
<Row id={item.id} onSelect={select} />

// the handler needs the parent's own state or props: make it once, in a ref
const List = props => {
  const s = state({ open: null });
  const act = ref(() => ({ open: id => { s.open = id; props.onOpen(id); } }));
  return <ul>{props.items.map(x => <Row key={x.id} id={x.id} onSelect={act.open} />)}</ul>;
};
```

The last one has no list of dependencies because `s` and `props` are the same objects on every render. Read `props.onOpen` inside the
handler: a name destructured from `props` would keep its first value.

The same goes for an object or array prop: make it once, or pass the values in it. In development, kyvo
[warns](../reference/errors.md#ran-again-for-nothing-warning) when 50 or more of a component run again for such a prop alone.

## Virtualizing a list

A virtual list renders a tall, empty spacer the height of the whole list, and only the rows that are visible (plus a few
either side) positioned inside it. The scroll position is the only state:

```jsx
function VirtualList({ items, rowHeight, height, Row }) {
  const s = state({ top: 0 });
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

Every scroll event writes `s.top`; all writes in a frame share one render. Fuller versions: the journal's
[`virtual-scroll`](../../../../components/virtual-scroll/index.js) (window scrolling) and the spreadsheet's
[grid](../../examples/spreadsheet/src/grid.js) (both axes).

## Measuring

- **Time a render** in the browser's performance panel: kyvo's render is one `requestAnimationFrame` callback.
- **Force a render** in a benchmark with `render(vnode, host)`, which is synchronous.
- **Use a production build** (`__DEV__` false). Development builds freeze stored values and run checks on every
  render, so their timings overstate the cost.
- **Test on a phone**, or with CPU throttling. A fast computer hides a lot.

## Not done

kyvo has no hand-written `memo`, and skips nothing unless the build asks for it (above). Hand-written `memo` (1.0 to 4.7x faster on large
lists of pure rows), per-component re-rendering and a signals rewrite were all built and measured; each
helped only large unvirtualized screens and made stale UI possible again. [Render ideas](../design/render-ideas.md) has
the measurements, and [the memo recipe](../design/memo.md) puts `memo` back if you need it.
