# State

kyvo has two kinds of state, and they behave the same way: a **store**, which any module can import, and **local
state**, which belongs to one component instance. Both are plain objects behind a proxy that notices assignments.
Assigning a changed value schedules one render of the whole app.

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

- **Read it like any object.** Reads are not tracked and return the stored value itself, never a wrapper, so values are
  safe to pass to `structuredClone`, IndexedDB, `JSON.stringify` or `===`.
- **Assign to change it.** `app.filter = 'done'` schedules a render. Assigning a value that is `Object.is`-equal to the
  current one does nothing.
- **It is shallow.** Only assignments to the store's own fields are seen.

How many stores? As many as reads naturally: one `app` store is fine for a small app; a larger one might have
`session`, `entries` and `ui`. A write to any of them re-renders the same way.

### Replace, don't mutate

Because only assignments are seen, arrays and objects in a store are replaced, never changed in place:

```js
app.items = [...app.items, item];                                      // add
app.items = app.items.filter(i => i.id !== id);                        // remove
app.items = app.items.map(i => i.id === id ? { ...i, done: true } : i); // update one
app.user = { ...app.user, name };                                      // update a field of an object

app.items.push(item);          // NOT seen
app.user.name = name;          // NOT seen
```

You do not have to remember this alone:

- **Development builds freeze** every plain object and array you assign to a store, deeply. An in-place change throws a
  `TypeError` at the line that made it. (Only plain objects and arrays are frozen, never `Date`, `Map`, `Set`, class
  instances or DOM nodes.)
- **With the type declarations**, values read from a store are deeply `readonly`, so `app.items.push(x)` is an error in
  your editor. See [TypeScript](../guides/typescript.md).

### Several fields at once

```js
Object.assign(app, { view: 'list', filter: '' });
```

Each key goes through the store, so each changed one is a separate write, but they share one render. Watchers see them
one at a time, in the order given (see the caution under [Watching writes](#watching-writes)).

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

`ctx.state(init)` returns a store owned by this component instance, with the same rules as `store` (replace, don't
mutate; frozen in development). It is created on the first render and returned again on every later one; `init` is
ignored after the first. It goes away when the component is removed.

- **Put all of a component's fields in one object.** A second call needs a key, `ctx.state({...}, 'name')`, or a
  development build throws. Slots are found by key, not by call order, so calling `ctx.state` inside an `if` is fine.
- **Pass a function when the initial value is expensive:** `ctx.state(() => ({ rows: parse(props.csv) }))`. The
  component runs on every render, so an object literal is built every time and thrown away; a function is called once.
- **A write to a removed component's state does nothing visible**, so a late callback cannot break anything.

### Derive local state from props

A common need: local state that starts from a prop and resets when the prop changes to something else (a draft of the
item being edited, say). Do it in the body of the component:

```jsx
function Editor(props, ctx) {
  const s = ctx.state({ id: undefined, text: '' });
  if (s.id !== props.item.id) Object.assign(s, { id: props.item.id, text: props.item.text });

  return <textarea value={s.text} oninput={e => { s.text = e.currentTarget.value; }} />;
}
```

A component writing to its *own* state while it renders does not schedule another render; the rest of the body simply
sees the new values. This costs nothing, where copying props into state in an effect would show the old value for one
frame.

The alternative is to give the component a `key` (`<Editor key={item.id} item={item} />`), which starts a new instance,
with fresh state, whenever the id changes. See [Lists and keys](../guides/lists-and-keys.md#starting-over-with-a-key).

### Values that should not render

Not everything a component keeps is displayed. A timer id, an element, a socket or a cache can be a field on `ctx`
itself:

```jsx
ctx.input = el;           // persists across renders; writing it never renders
```

`ctx` is a plain object, the same one on every render of the instance. Avoid the names `state` and `effect`, and names
starting with `_`, which kyvo uses internally. Prefer `ctx.state` for anything shown on screen.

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

- **Put logic in actions, not components:** fetching, validating, anything that changes several fields together. A
  component can still write a plain UI flag directly (`app.menuOpen = true`).
- **After an `await`, read the store again.** A value read before the `await` may be out of date by the time it
  resolves; another action may have changed it.
- **Guard against responses for something that has changed.** If the user switches accounts or items while a request is
  in flight, check that the response still applies before writing it (compare an id you captured with the current
  one).

## Watching writes

```js
import { watch } from './kyvo/core.js';

watch(app, (key, next, prev) => {
  if (key === 'items') localStorage.setItem('items', JSON.stringify(next));
  if (key === 'theme') document.body.classList.toggle('dark', next === 'dark');
});
```

[`watch`](../reference/watch.md) calls a function synchronously after every changed write to a store, whoever made it.
Use it for work that must accompany *every* change to a value, so no action can forget it: saving, syncing the
document, keeping a computed field up to date.

- Call it once, at module level. There is no unsubscribe, and a development build throws if it is called during a
  render.
- A listener may write to the store, which calls the listeners again; it ends when a write changes nothing.
- **Caution with `Object.assign`.** Watchers run after *each* key. A watcher that reads two fields can see the first one
  new and the second one still old: `Object.assign(app, { items, userId })` calls the watcher with the new `items`
  while `app.userId` is still the previous user's. Assign the field the watcher keys off last, or have the watcher
  read only the value it was given.

## Derived data

Values computed from state are functions of the state, called during render. They are not stored.

```js
export const visible = () =>
  app.filter === 'all' ? app.items : app.items.filter(i => i.done === (app.filter === 'done'));
```

```jsx
const List = () => <ul>{visible().map(i => <Item key={i.id} item={i} />)}</ul>;
```

A stored derived value can be assigned by mistake, and then it is silently wrong until an input next changes. A
function cannot be.

If one is expensive and called in several places per render, memoize it on its inputs. Because values are replaced
rather than mutated, `===` on the inputs is a correct test:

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

A value computed during render can be a keystroke behind by the time a handler runs: two input events can arrive before
the next frame. When a handler needs derived data, call the function in the handler rather than using a value captured
during render:

```jsx
const errors = () => validate(s);            // a function, not a value
<form onsubmit={e => { e.preventDefault(); if (!errors().length) submit(s); }}>
```

## Choosing where state goes

| You have | Put it in |
|---|---|
| Data several components read | a `store` |
| Data one component owns and displays | `ctx.state` |
| A value one component keeps but does not display | a field on `ctx` |
| A value computed from other state | a function, called during render |
| Work that must follow every change to a value | `watch` |
| Logic that changes state | an action |

Related: [`store`](../reference/store.md) · [`ctx.state`](../reference/ctx-state.md) · [`watch`](../reference/watch.md) ·
[Code splitting](../guides/code-splitting.md#state-that-loads-later), for stores that load with a route.
