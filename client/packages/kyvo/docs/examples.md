# Examples

Seven apps in `examples/` run against kyvo's own `core.js` and `helpers.js`, so they always test the current version.
Each README says how to run it and what it found. **Every performance number in these docs comes from one of them**,
measured by a script you can run.

| Example | What it is | What it shows |
|---|---|---|
| [`reading-list`](../examples/reading-list/README.md) | The [tutorial](tutorial.md)'s finished app | Every part of the API in about 130 lines |
| [`todomvc`](../examples/todomvc/README.md) | The standard [TodoMVC](https://todomvc.com) app with its official stylesheets | A familiar app to compare with other frameworks |
| [`gallery`](../examples/gallery/README.md) ([live](https://jpodwys.github.io/preact-journal/gallery/)) | 32 scenarios, from a first component to two small apps, each with an explanation, a live demo and its source | That the small API covers a wide range |
| [`tasks`](../examples/tasks/README.md) | A task manager: per-row state through reorders, validation, debounced search, timers, a dialog, cancelled fetches, rows that animate out | That the fiddly parts behave |
| [`splitting`](../examples/splitting/README.md) | Three routes, each its own file, with state that loads with its route | Code splitting with `lazy`, checked in a real browser |
| [`dashboard`](../examples/dashboard/README.md) | A live stock dashboard in four sizes, and a scrolling, swipeable inbox screen | How far kyvo stays smooth on a computer and a phone |
| [`spreadsheet`](../examples/spreadsheet/README.md) | 10,000 rows by 100 columns, 40,000 formulas, virtualized both ways | That recalculation, not rendering, is the cost of a big edit |

The journal app this repository was built for ([`client/`](../../../../client)) is a complete app on kyvo: offline,
with IndexedDB caching, sync and multiple accounts.

## Gallery scenarios

**[Open the live gallery](https://jpodwys.github.io/preact-journal/gallery/)** to try them in the browser. They are listed in order of difficulty, and each
name below links to its source. Run it locally with `node build.js app && open index.html` in
`examples/gallery`.

- **Basics:** [Hello](../examples/gallery/src/scenarios/hello.js), [Props](../examples/gallery/src/scenarios/props.js), [Children](../examples/gallery/src/scenarios/children.js), [Lists](../examples/gallery/src/scenarios/lists.js)
- **State:** [Counter](../examples/gallery/src/scenarios/counter.js), [Events](../examples/gallery/src/scenarios/events.js), [Show and hide](../examples/gallery/src/scenarios/conditional.js), [Text input](../examples/gallery/src/scenarios/text-input.js), [Shared cart](../examples/gallery/src/scenarios/cart.js), [Todo list](../examples/gallery/src/scenarios/todos.js)
- **Forms and data:** [Settings form](../examples/gallery/src/scenarios/settings.js), [Search a list](../examples/gallery/src/scenarios/search.js), [Saved preferences](../examples/gallery/src/scenarios/preferences.js)
- **Lifecycle:** [Stopwatch](../examples/gallery/src/scenarios/stopwatch.js), [Modal](../examples/gallery/src/scenarios/modal.js), [Profile by id](../examples/gallery/src/scenarios/profile.js), [Metronome](../examples/gallery/src/scenarios/metronome.js), [Autosaving notes](../examples/gallery/src/scenarios/notes.js), [Another library](../examples/gallery/src/scenarios/widget/index.js)
- **Building blocks:** [Tabs and accordion](../examples/gallery/src/scenarios/tabs.js), [Sign-up form](../examples/gallery/src/scenarios/signup.js), [Data table](../examples/gallery/src/scenarios/table.js), [Markdown editor](../examples/gallery/src/scenarios/markdown/index.js), [Styled upload queue](../examples/gallery/src/scenarios/uploads/index.js)
- **Interaction and time:** [Undo and redo](../examples/gallery/src/scenarios/undo.js), [Drag to reorder](../examples/gallery/src/scenarios/reorder.js), [Live chart](../examples/gallery/src/scenarios/chart.js), [Exit animations](../examples/gallery/src/scenarios/exit.js)
- **Async and sync:** [Optimistic favorites](../examples/gallery/src/scenarios/favorites.js), [Chat rooms](../examples/gallery/src/scenarios/chat.js)
- **Whole apps:** [Mail reader](../examples/gallery/src/scenarios/mail/index.js), [Kanban board](../examples/gallery/src/scenarios/kanban/index.js)
