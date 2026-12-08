# Examples

Five apps in `examples/` use kyvo's own `core.js` and `helpers.js`, so they always run against the current version.
Each has its own README with how to run it, what it measures and what it found.

| Example | What it is | What it shows |
|---|---|---|
| [`gallery`](../examples/gallery/README.md) | 30 scenarios in eight stages, from a first component to two small apps, each with an explanation, a live demo and its source | That the small API covers a wide range |
| [`tasks`](../examples/tasks/README.md) | A task manager: per-row state through reorders, several state slots, validation, debounced search, timers, a dialog, cancelled fetches, rows that animate out | That the fiddly parts behave |
| [`splitting`](../examples/splitting/README.md) | Notes, a note page and a stats page, each route its own file, with state that loads with its route | Code splitting with `lazy`, checked in a real browser |
| [`dashboard`](../examples/dashboard/README.md) | A live stock dashboard in four sizes, and a scrolling, swipeable inbox screen | How far kyvo stays smooth on a computer and a phone |
| [`spreadsheet`](../examples/spreadsheet/README.md) | 10,000 rows by 100 columns, 40,000 formulas, virtualized both ways | That recalculation, not rendering, is the cost of a big edit |

The journal app this repository was built for (`client/` at the repository root) is a complete app on kyvo:
offline-capable, with IndexedDB caching, sync and multiple accounts.

## The gallery's scenarios

Each teaches one or two ideas. In the gallery, every scenario shows its explanation, the running demo and its exact
source code.

| Stage | Scenario | Teaches |
|---|---|---|
| Basics | Hello | components, JSX |
| | Props | passing data down |
| | Children | composition |
| | Lists | `map`, `key` |
| State | Counter | `ctx.state` |
| | Events | handlers |
| | Show and hide | conditional rendering |
| | Text input | `value`, `oninput` |
| | Shared cart | `store` |
| | Todo list | keys, per-row state |
| Forms and data | Settings form | form controls, styles |
| | Search a list | derived data, `debounced` |
| | Saved preferences | `watch` |
| Lifecycle | Stopwatch | `ctx.effect`, live props |
| | Modal | `listen`, `ref`, conditional rendering |
| | Profile by id | `key`, loading and errors |
| | Metronome | effect |
| | Autosaving notes | keyed `debounced`, `key` |
| | Another library | `ref`, effect, DOM kyvo does not own |
| Building blocks | Tabs and accordion | reusable components |
| | Sign-up form | validation, async submit |
| | Data table | derived data |
| Interaction and time | Undo and redo | history, `listen` |
| | Drag to reorder | keys, drag events |
| | Live chart | effect, SVG |
| | Exit animations | `Exit` |
| Async and sync | Optimistic favorites | async actions, rollback |
| | Chat rooms | effect, drafts, autoscroll |
| Whole apps | Mail reader | routing, shared store, shortcuts |
| | Kanban board | everything together |

To run it:

```
cd examples/gallery
node build.js app && open index.html     # PROD=1 for a minified build
```
