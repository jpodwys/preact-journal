# State

kyvo has two kinds of state, and they behave the same way: a **store**, which any module can import, and **local
state**, which belongs to one component instance. Both are plain objects behind a proxy that notices assignments.
Assigning a changed value schedules one render of the whole app.

| You have | Put it in | A write |
|---|---|---|
| Data several components read (the user, the items) | a [store](#stores) you import | renders |
| Data one component owns (an open flag, a draft) | [`ctx.state`](#local-state) | renders |
| A value one component keeps but does not show (a timer id, an element) | a field on `ctx` (`ctx.timer = id`) | does nothing |
| A value computed from other state (a filtered list, a count) | a [function](#derived-data), called during render | n/a |
| Work that must follow every change to a value (saving) | [`watch`](#watching-writes) | n/a |
| Logic that changes state (fetching, validating) | an [action](#actions): a plain function | n/a |

## Stores

```js
// state.js
import { store } from './kyvo/core.js';

export const app = store({ user: null, items: [], filter: 'all' });
```

```jsx
import { app } from './state.js';

const Count = () => <p>{app.items.length} items</p>;
```

Read it like any object: reads are not tracked, and values come back as they are, never wrapped, so they are safe to
pass to IndexedDB, `JSON.stringify` or `===`. Assign a field to change it; assigning an equal value does nothing. Use
as many stores as reads naturally (`session`, `entries`, `ui`); a write to any of them renders the same way.

### Replace, don't mutate

Only assignments to a store's own fields are seen, so arrays and objects are replaced, never changed in place:

```js
app.items = [...app.items, item];                                      // add
app.items = app.items.filter(i => i.id !== id);                        // remove
app.items = app.items.map(i => i.id === id ? { ...i, done: true } : i); // update one
app.user = { ...app.user, name };                                      // update a field of an object

app.items.push(item);          // NOT seen
app.user.name = name;          // NOT seen
```

You do not have to remember this alone: development builds freeze assigned values, so an in-place change throws at the
line that made it, and with the [type declarations](../guides/typescript.md) `app.items.push(x)` is an error in your
editor.

### Several fields at once

```js
Object.assign(app, { view: 'list', filter: '' });
```

Each changed key is a separate write, but they share one render.

## Local state

```jsx
function Disclosure(props, ctx) {
  const s = ctx.state({ open: false });
  return (
    <section>
      <button aria-expanded={String(s.open)} onclick={() => { s.open = !s.open; }}>{props.title}</button>
      {s.open && <div>{props.children}</div>}
    </section>
  );
}
```

`ctx.state(init)` returns a store owned by this component instance, with the same rules as `store`. It is created on
the first render and returned on every later one (`init` is used once), and it goes away with the component.

- **Put all of a component's fields in one object.** A second slot needs a key: `ctx.state({...}, 'name')`.
- **Pass a function when the initial value is expensive:** `ctx.state(() => ({ rows: parse(props.csv) }))` runs once.
- A value the component keeps but does not show (a timer id, an element) can be a plain field on `ctx`; writing it never
  renders.

### Derive local state from props

Local state that starts from a prop and resets when the prop changes (a draft of the item being edited) is set in the
body:

```jsx
function Editor(props, ctx) {
  const s = ctx.state({ id: undefined, text: '' });
  if (s.id !== props.item.id) Object.assign(s, { id: props.item.id, text: props.item.text });

  return <textarea value={s.text} oninput={e => { s.text = e.currentTarget.value; }} />;
}
```

A component writing its *own* state while it renders schedules nothing; the rest of the body sees the new values. (Doing
it in an effect would show the old value for a frame.) Or give the component a
[`key`](../guides/lists-and-keys.md#starting-over-with-a-key), which starts it over when the id changes.

## Actions

An action is a plain function that changes state. There is no dispatcher, reducer or action type: import the store
and assign.

```js
// actions.js
import { app } from './state.js';
import * as api from './api.js';

export function toggleDone(id) {
  app.items = app.items.map(i => i.id === id ? { ...i, done: !i.done } : i);
}

export async function rename(id, name) {
  const saved = await api.rename(id, name);
  app.items = app.items.map(i => i.id === id ? saved : i);   // read app.items again after the await
}
```

- **Put logic in actions:** fetching, validating, anything that changes several fields together. A component can still
  write a plain UI flag directly (`app.menuOpen = true`).
- **After an `await`, read the store again,** and check that the response still applies (the user may have switched
  items) before writing it.

## Watching writes

```js
import { watch } from './kyvo/core.js';

watch(app, (key, next, prev) => {
  if (key === 'items') localStorage.setItem('items', JSON.stringify(next));
  if (key === 'theme') document.body.classList.toggle('dark', next === 'dark');
});
```

[`watch`](../reference/core.md#watch) calls a function synchronously after every changed write to a store, whoever
made it, so no action can forget to save. Call it once, at module level, next to the store.

**Caution with `Object.assign`.** Watchers run after *each* key, so a watcher that reads two fields can see one new and
one old. Assign the field the watcher keys off last, or have it read only the value it was given.

## Derived data

Values computed from state are functions, called during render, never stored: a stored copy can be wrong until an input
next changes, and a function cannot.

```js
export const visible = () =>
  app.filter === 'all' ? app.items : app.items.filter(i => i.done === (app.filter === 'done'));
```

```jsx
const List = () => <ul>{visible().map(i => <Item key={i.id} item={i} />)}</ul>;
```

If one is expensive, memoize it on its inputs. Values are replaced, never mutated, so `===` on the inputs is a correct
test:

```js
let last = {};
export function visible() {
  if (last.items !== app.items || last.filter !== app.filter) {
    last = { items: app.items, filter: app.filter, out: compute(app.items, app.filter) };
  }
  return last.out;
}
```

### In handlers, compute again

A value computed during render can be a keystroke behind by the time a handler runs, since two events can arrive before
the next frame. Call the function in the handler instead:

```jsx
const errors = () => validate(s);            // a function, not a value
<form onsubmit={e => { e.preventDefault(); if (!errors().length) submit(s); }}>
```

Examples: the gallery's [shared cart](../../examples/gallery/src/scenarios/cart.js) and
[saved preferences](../../examples/gallery/src/scenarios/preferences.js). Reference: [`store`](../reference/core.md#store) ·
[`ctx.state`](../reference/core.md#ctxstate) · [`watch`](../reference/core.md#watch). Stores that load with a route:
[Code splitting](../guides/code-splitting.md#state-that-loads-later).
