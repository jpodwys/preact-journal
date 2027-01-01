# Spreadsheet: does kyvo handle one?

A spreadsheet of 10,000 rows by 100 columns (1,000,000 cells, 40,000 formulas), virtualized both ways, with a formula
bar, keyboard editing, a dependency graph and cycle detection. It uses this package's `core.js` and `helpers.js`.

## The short answers

1. **When thousands of cells cascade, recalculation is the cost, not rendering.** Changing 10,000 cells on a Pixel 9:
   16 ms working out values, 2 ms rendering. Only the cells on screen are rendered, however many changed.
2. **Memoizing in plain code is enough.** An array of computed values and a dependency graph; nothing added to kyvo.
   With the cache off, one render of the same screen goes from 14 ms to as much as 125 ms on the phone.
3. **A component per cell is cheap.** On a computer, 1,800 cells re-render in 5 ms, about 1 ms of that for the
   components.
4. **Scrolling both ways holds 60 fps** on a computer and on the phone, at up to a whole screen of new cells each frame.
   At a 4x CPU slowdown on the computer that most extreme case does not: 38 fps. A hard fling on the phone can outrun
   the extra cells rendered around the screen (see [flinging](#flinging-on-a-phone)).
5. **Typing and moving the selection feel instant:** on screen in about 4 ms on the computer, 10 to 32 ms on the phone.
6. **The awkward part was text inputs and focus,** not data or speed. See [rough edges](#rough-edges).

| Pass mark (set before building) | Computer | Computer, 4x slowdown | Pixel 9 |
|---|---|---|---|
| Scrolling renders under 16.7 ms, at 60 fps | met: 6.4 ms at worst | **not met in the two heaviest cases:** a whole new screen a frame (17.5 ms, 38 fps) and a 2560×1440 window (46 fps) | met: 9.2 ms at the 95th percentile (one render of 17.3 ms), 60 fps |
| Typing and selection on screen within 50 ms | met: 17 ms at worst | met: 19 ms at worst | met: 40 ms at worst |
| A 10,000-cell edit on screen within 100 ms | met: 18 ms (22 at worst) | met: 33 ms (37 at worst) | met: 21 ms (27 at worst) |

## Run it

    PROD=1 node build.js app && open index.html   # try it; the buttons trigger each cascade
    node measure.js                               # every number here (about 15 minutes; add 4 for a 4x slowdown)
    node measure.js commit                        # one part: scroll, keys, commit, memo or cells
    node measure.js phone                         # on an Android phone over USB, flinging included
    npm run test:spreadsheet                      # from the repo root

`?memo=0` turns the cache off, `?components=0` draws cells without a component each. Edits are saved in localStorage.

## What is in the sheet

| Column | Content | Changing it |
|---|---|---|
| A | a chain: each cell is the one above + 1 | A1: 10,000 cells |
| B, C | C = B × `$B$1` | B1: 10,001 cells |
| D | 40 sums, averages and so on over 10,000 to 940,000 cells | G1: 8 cells, but large ranges to add up again |
| E, F | total and average of the row's G to P | |
| G on | numbers | |

## Committing an edit

| Edit | Computer: recalculation / kyvo / layout | Enter until rendered | Pixel 9: recalculation / kyvo / layout | Enter until rendered |
|---|---|---|---|---|
| Chain, 10,000 cells change | 13 / 1.1 / 1.0 ms | 18 ms (4x: 33) | 16 / 1.1 / 0.7 ms | 19 ms |
| Fan-out, 9,897 change | 11 / 1.4 / 0.7 ms | 18 ms (4x: 29) | 18 / 1.0 / 0.6 ms | 21 ms |
| Large range sums, 8 recalculated | 7 / 1.4 / 0.3 ms | 17 ms (4x: 19) | 11 / 1.3 / 0.7 ms | 15 ms |
| Make or break a 10,000-cell cycle | 8 / 1.4 / 1.1 ms | 19 ms (4x: 22) | 10 / 1.1 / 0.8 ms | 15 ms |

Working out all 40,000 formulas from scratch takes 54 ms on the computer (4x: about 200) and 115 ms on the phone, so it
is the dependency graph, not just the cache, that leaves room to spare. Loading the sheet takes about 160 ms and 400 ms.

## Without memoization

One re-render (moving the selection):

| What is on screen | Computer: cache on / off | Pixel 9: cache on / off |
|---|---|---|
| The 40 large summaries (top left) | 4 / 87 ms (4x off: 253) | 14 / 125 ms |
| The end of the 10,000-deep chain | 4 / 19 ms (4x off: 25) | 14 / 27 ms |
| No formulas | 4 / 5 ms | 15 / 13 ms |

With the cache off, values are worked out when drawn and kept only for that render. The chain edit then costs nothing
to commit and much more to render: 62 ms on the computer, 99 ms on the phone. A scroll frame is the same kind of render,
so over the summaries scrolling could not hold 60 fps (worked out from the render time; not timed).

## Scrolling and screen size

Diagonally, scrolled by code. The computer is 1600×1000 (about 1,000 cells), the phone 411×777 (about 300).

| Each frame | Computer: render, 95th percentile | fps | 4x | Pixel 9: render, 95th percentile | fps |
|---|---|---|---|---|---|
| 1 row, 1/4 column | 2.9 ms | 60 | 5.7 ms, 60 fps | 6.5 ms | 60 |
| 5 rows, 1 column | 2.5 ms | 60 | 7.4 ms, 60 fps | 5.9 ms | 60 |
| a whole screen | 4.6 ms | 60 | 17.5 ms, 38 fps | 9.2 ms | 60 |

| Screen | Cells at rest | Re-render: components / plain | Scrolling 5 rows a frame |
|---|---|---|---|
| Pixel 9 | 210 | 13.5 / 11.9 ms | 60 fps |
| 411×800 on the computer | 217 | 1.8 / 1.5 ms | 4x: 60 fps |
| 1280×800 | 528 | 2.7 / 2.2 ms | 4x: 60 fps |
| 1600×1000 | 820 | 3.6 / 2.7 ms | 4x: 60 fps |
| 2560×1440 | 1,829 | 4.7 / 3.6 ms | 4x: 46 fps (plain elements: 48) |

## Flinging on a phone

Touch flings sent through the browser's input pipeline on the Pixel 9, four in a row. The grid renders 4 extra rows
(96px) and 2 extra columns (176px) beyond each edge. The browser can scroll further than that between two renders.

| Fling | Render, 95th percentile | Most moved between renders: down / across | Renders that moved past the margin |
|---|---|---|---|
| Down, gentle | 4.4 ms | 56 / 0 px | 0 of 269 |
| Down, hard | 6.9 ms | 516 / 0 px | 173 of 567 |
| Across, hard | 6.6 ms | 0 / 397 px | 3 of 124 |
| Diagonal, hard | 7.1 ms | 238 / 132 px | 114 of 534 |

So gentle flings stay covered, and hard ones may flash a blank strip at the leading edge. That is worked out from scroll
positions; nobody saw or captured it. Renders were quick, so the likely remedy is more extra rows, not faster rendering.

## Keys

20 real key presses, 0.3 s apart, median until rendered (worst):

| | Computer | Pixel 9 |
|---|---|---|
| Arrow keys | 3.4 ms (7) | 26 ms (34) |
| Arrow down at the bottom edge (scrolls) | 4.0 ms (17) | 24 ms (30) |
| Page Down (every cell new) | 12 ms (15) | 32 ms (40) |
| Typing | 3.5 ms (17) | 10 ms (14) |

## How it is built

- `src/sheet.js`, `formula.js`: the engine, with no kyvo in it. A formula compiles to a closure (no `eval`). Small ranges
  are graph edges; large ones are kept as rectangles. An edit recalculates what depends on it, precedents first; what
  never becomes ready is circular.
- The sheet is mutable and outside kyvo. One number in a store (`rev`) says it changed.
  Rows read it and pass each cell its value, so with kyvo's [`MEMO`](../../docs/guides/setup.md#skipping-components-that-have-not-changed) on (`MEMO=1`) an edit runs only the cells
  that show something else. On a cloud machine, script per render went from 1.6 to 0.8 ms for an edit and to 0.5 ms for moving the selection.
  The recalculation (5 to 10 ms there) is the same.
- `src/grid.js`: only cells near the viewport exist. Headers are sticky. The scroller and one editor stay mounted, so
  scrolling the active cell away loses neither focus nor a half-typed edit.
- Only saving is debounced. Recalculation and rendering happen at once.

## Rough edges

No kyvo bug turned up, and nothing needed a change to `core.js` or `helpers.js`.

- **An input's `value` is compared with the last render, not with the input.** Text typed and discarded between two frames
  stays in the box. The editor, formula bar and name box set `el.value` themselves. Without that, the spec for fast
  keys finds `312` in a cell where `3` was typed.
- **A store write renders on the next frame, so you cannot focus what that write will create.** An editor created when
  editing starts, and focused by its `ref`, gets only the `a` of an `abcd` typed within one frame. (`render()` is
  synchronous, but an action does not have the root's vnode.) Hence the editor that is always there.
- **Removing a focused element fires `blur` in the middle of the render** (Chrome does this). An editor inside its cell
  would run its commit handler, store writes and all, when scrolled away. The always-mounted editor avoids it.
- **Mutable data needs a hand-kept signal.** Forget `app.rev++` after changing the sheet and the screen is silently old.
- **`debounced()` belongs to a component.** Saving belongs to an action, so `persist.js` has its own timer and flushes
  on `pagehide`.
- Stale values in handlers did not bite: handlers read the store when the event arrives.

## What this does not show

Measured in production builds: headless Chrome on an M4 Mac mini, and Chrome on a Pixel 9 over USB. A render is kyvo's
work plus layout; **paint isn't counted** (it is the likely reason the 4x whole-screen case drops to 38 fps with 14 ms
typical renders). The 4x slowdown is not a phone, and it barely slowed single, isolated key presses, so treat those 4x
figures with care. Phone keys were sent over USB, not typed on the on-screen keyboard. Single renders on the phone are
slower when keys are far apart than while scrolling, probably because the processor slows down in between. Recalculation
times ranged from about 7 to 18 ms for 10,000 cells. No Safari or Firefox, no input methods, no screen reader, no copy
and paste, range selection, undo or inserting rows.
