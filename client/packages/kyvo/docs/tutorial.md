# Tutorial: a reading list

This builds a small app one step at a time: a list of books you can add, mark as read, rename, filter and remove, with
an undo toast. It is saved in `localStorage`, and rows animate out. Along the way it uses every part of kyvo's API.

It assumes the setup from [Getting started](getting-started.md): `core.js` and `helpers.js` in `src/kyvo/`, and a build
that turns `src/main.js` into `dist/app.js`. The finished code is [at the end](#the-finished-app).

## Step 1: render something

```jsx
// src/app.js

export function App() {
  return (
    <main>
      <h1>Reading list</h1>
    </main>
  );
}
```

```jsx
// src/main.js
import { render } from './kyvo/core.js';
import { App } from './app.js';

render(<App />, document.body);
```

`render` mounts the app and records it as **the root**. From now on, any state change re-renders it from here. Call it
once.

## Step 2: state the whole app shares

The list of books is read by several components, so it goes in a **store**: a plain object behind a proxy that notices
assignments.

```jsx
// src/store.js
import { store } from './kyvo/core.js';

export const app = store({ books: [], query: '', removed: null });
```

Changes go through **actions**: plain functions that import the store and assign to it. There is no dispatcher; an
action is just a function.

```jsx
// src/actions.js
import { app } from './store.js';

const nextId = () => Math.max(0, ...app.books.map(b => b.id)) + 1;

export function addBook(title) {
  app.books = [...app.books, { id: nextId(), title, read: false }];
}

export function toggleRead(id) {
  app.books = app.books.map(b => b.id === id ? { ...b, read: !b.read } : b);
}
```

Each action builds a **new** array rather than changing the old one. kyvo notices `app.books = ...`, an assignment to the
store. It cannot notice `app.books.push(...)`, which changes the array without touching the store. In a development
build, stored values are frozen, so a `push` throws at the line that did it instead of failing silently.

## Step 3: show a list

```jsx
// src/app.js
import { app } from './store.js';
import { toggleRead } from './actions.js';

function Book({ book }) {
  return (
    <li class={book.read ? 'book read' : 'book'}>
      <input type="checkbox" checked={book.read} onchange={() => toggleRead(book.id)} />
      <span class="title">{book.title}</span>
    </li>
  );
}

export function App() {
  const unread = app.books.filter(b => !b.read).length;
  return (
    <main>
      <h1>Reading list</h1>
      <ul class="books">
        {app.books.map(book => <Book key={book.id} book={book} />)}
      </ul>
      <p>{unread} left to read</p>
    </main>
  );
}
```

- `App` reads `app.books` directly. There is no subscription: every render runs every component, so it always sees
  the current list.
- `unread` is **derived data**: computed from the store during render, not stored separately. A stored copy could go
  out of date; a computed one cannot.
- `key={book.id}` lets kyvo match each row to its previous self when the list changes, so a row's DOM and its state
  follow the book rather than the position. Always key list items with something stable.

## Step 4: a form with local state

The text being typed into the "add" field belongs to one component and nobody else reads it, so it goes in that
component's **local state**, `ctx.state`:

```jsx
import { addBook, toggleRead } from './actions.js';

function AddBook(props, ctx) {
  const s = ctx.state({ title: '' });

  const submit = e => {
    e.preventDefault();
    const title = s.title.trim();
    if (!title) return;
    addBook(title);
    s.title = '';
  };

  return (
    <form class="add" onsubmit={submit}>
      <input placeholder="Title" value={s.title} oninput={e => { s.title = e.currentTarget.value; }} />
      <button>Add</button>
    </form>
  );
}
```

Add `<AddBook />` under the heading in `App`.

- A component is `(props, ctx) => element`. `ctx` is the same object on every render of this instance, and
  `ctx.state({ title: '' })` returns the same state each time; the object you pass is only used the first time.
- `s.title = ''` after adding clears the field. kyvo compares `value` with what it rendered last time, never with the
  live input, so a re-render for some other reason leaves your typing alone.
- A write is visible straight away (`s.title` is the new value on the next line), but the screen changes on the next
  animation frame. Ten writes in one click still mean one render.

## Step 5: save to `localStorage`

Saving should happen on *every* change to the books, whichever action made it. That is what `watch` is for: it calls a
function after every changed write to a store.

```jsx
// src/store.js
import { store, watch } from './kyvo/core.js';

const saved = JSON.parse(localStorage.getItem('books') || '[]');

export const app = store({ books: saved, query: '', removed: null });

watch(app, (key, next) => {
  if (key === 'books') localStorage.setItem('books', JSON.stringify(next));
});
```

Call `watch` once, at module level. It has no unsubscribe, and calling it inside a component would add a listener on
every render (a development build throws if you try).

Because values are replaced, never mutated, `next` is safe to store, compare with `===`, or hand to IndexedDB as it is.

## Step 6: per-row state that follows the row

Now let each book be renamed. Whether a row is being edited belongs to that row, so it is local state on `Book`:

```jsx
import { addBook, toggleRead, renameBook } from './actions.js';

function Book({ book }, ctx) {
  const s = ctx.state({ editing: false, draft: '' });
  const edit = () => Object.assign(s, { editing: true, draft: book.title });
  const save = e => {
    e.preventDefault();
    if (s.draft.trim()) renameBook(book.id, s.draft.trim());
    s.editing = false;
  };

  return (
    <li class={book.read ? 'book read' : 'book'}>
      {s.editing ? (
        <form onsubmit={save}>
          <input ref={el => el && el.focus()} value={s.draft} oninput={e => { s.draft = e.currentTarget.value; }} />
          <button>Save</button>
        </form>
      ) : (
        <span>
          <input type="checkbox" checked={book.read} onchange={() => toggleRead(book.id)} />
          <span class="title" ondblclick={edit}>{book.title}</span>
          <button onclick={edit}>Rename</button>
        </span>
      )}
    </li>
  );
}
```

```jsx
// src/actions.js
export function renameBook(id, title) {
  app.books = app.books.map(b => b.id === id ? { ...b, title } : b);
}
```

- **`ref`** is called with the element once it is on the page, so `el.focus()` works. It runs when the element is
  created and again (with `null`) when it is removed, not on every render, so an inline function is fine.
- **Keys keep state with its row.** Because rows are keyed by `book.id`, a row being edited stays in edit mode if the
  books above it are removed or reordered.
- **`Object.assign(s, {...})`** sets several fields at once. Each goes through the store, and they still share one
  render.
- **Destructuring `{ book }` is fine here.** The handlers are created again on every render, so they always see the
  current `book`. Destructured names only go stale in code that outlives a render: timers, listeners and effects. That
  comes up in step 8.

## Step 7: filter, with a debounce

The filter text goes in the store (`app.query`), and the visible list is derived from it:

```jsx
// src/actions.js
export function visibleBooks() {
  const q = app.query.trim().toLowerCase();
  return q ? app.books.filter(b => b.title.toLowerCase().includes(q)) : app.books;
}
```

The search box waits until typing pauses before it filters, using the `debounced` helper:

```jsx
import { debounced } from './kyvo/helpers.js';
import { app } from './store.js';

function Search(props, ctx) {
  const setQuery = debounced(ctx, e => { app.query = e.target.value; }, 150);
  return <input type="search" placeholder="Filter" oninput={setQuery} />;
}
```

In `App`, render `visibleBooks()` instead of `app.books`, and say when nothing matches:

```jsx
export function App() {
  const books = visibleBooks();
  const unread = app.books.filter(b => !b.read).length;
  return (
    <main>
      <h1>Reading list</h1>
      <AddBook />
      <Search />
      <ul class="books">
        {books.map(book => <Book key={book.id} book={book} />)}
      </ul>
      {books.length === 0 && <p class="empty">Nothing here yet.</p>}
      <p>{unread} left to read</p>
    </main>
  );
}
```

- `debounced(ctx, fn, ms)` returns the same function on every render, which always calls your latest `fn`. Its timer
  lives on `ctx`, so it never causes a render by itself. If the component goes away with a call still waiting, the call
  runs immediately rather than being lost.
- The search input has no `value` prop: kyvo leaves it to the browser. That is fine whenever nothing but the user sets
  the field.
- `{books.length === 0 && <p>...</p>}` renders nothing when the condition is false, but keeps its place among the
  siblings, so the `<p>` after it is never mistaken for it.

## Step 8: remove, with an undo toast

Removing a book remembers it (and where it was) so it can be put back:

```jsx
// src/actions.js
export function removeBook(id) {
  const at = app.books.findIndex(b => b.id === id);
  app.removed = { book: app.books[at], at };
  app.books = app.books.filter(b => b.id !== id);
}

export function undoRemove() {
  const { book, at } = app.removed;
  app.books = [...app.books.slice(0, at), book, ...app.books.slice(at)];
  app.removed = null;
}
```

Add `<button onclick={() => removeBook(book.id)}>Remove</button>` to the row.

The toast should disappear by itself after five seconds. A timer is work that starts with a component and must be
cleaned up after it, which is what **`ctx.effect`** is for:

```jsx
import { removeBook, undoRemove } from './actions.js';

function UndoToast({ removed }, ctx) {
  ctx.effect(() => {
    const t = setTimeout(() => { app.removed = null; }, 5000);
    return () => clearTimeout(t);
  }, [removed]);

  return (
    <div class="toast" role="status">
      Removed {removed.book.title}. <button onclick={undoRemove}>Undo</button>
    </div>
  );
}
```

And in `App`, after the count: `{app.removed && <UndoToast removed={app.removed} />}`.

- The effect runs after the toast is on the page. The function it returns, the **cleanup**, runs when the toast goes
  away, so an undone or replaced toast never fires a stale timer.
- **`[removed]` is the restart list.** Removing a second book while the toast is up keeps the same toast but gives it a
  new `removed`, so the effect cleans up the old timer and starts a fresh five seconds. Without the list, an effect runs
  once.
- **Only things that should restart the work go in the list.** Unlike React, `props.x` and store reads are always
  current, so a value the effect merely uses does not belong there. A destructured name like `removed` is the value
  from the render that ran the effect: fine here, since the list restarts the effect when it changes.
- **Call effects unconditionally**, at the top of the component, in the same order every render. kyvo tells them apart
  by position; a development build throws if a render calls a different number of them, or swaps two.

The toast is a component that exists only while there is something to undo, so its timer exists only then too. That
is the usual way to run work "only while something is true": render a component only while it is, and let its effect
start and stop the work.

## Step 9: animate rows out

`Exit`, from the helpers, lets removed children animate out. Swap the `<ul>` for an `Exit` with `tag="ul"`, and wrap the
toast in one too, giving it a key:

```jsx
import { debounced, Exit } from './kyvo/helpers.js';

<Exit tag="ul" class="books">
  {books.map(book => <Book key={book.id} book={book} />)}
</Exit>

<Exit>
  {app.removed && <UndoToast key="undo" removed={app.removed} />}
</Exit>
```

```css
[data-exit] { animation: fade-out .2s forwards }
@keyframes fade-out { to { opacity: 0; transform: translateX(-1rem) } }
@media (prefers-reduced-motion: reduce) { [data-exit] { animation: none } }
```

When a keyed child disappears, `Exit` keeps it on the page, marks it `data-exit` (and `inert`, so it cannot be clicked),
and removes it once its animation has finished. With no animation, it goes on the next frame.

This is also why `UndoToast` takes `removed` as a prop instead of reading `app.removed` itself: while it animates out,
`app.removed` is already `null`, and `Exit` draws the leaving toast with its last props.

## The finished app

```jsx
// src/store.js
import { store, watch } from './kyvo/core.js';

const saved = JSON.parse(localStorage.getItem('books') || '[]');

export const app = store({ books: saved, query: '', removed: null });

watch(app, (key, next) => {
  if (key === 'books') localStorage.setItem('books', JSON.stringify(next));
});
```

```jsx
// src/actions.js
import { app } from './store.js';

const nextId = () => Math.max(0, ...app.books.map(b => b.id)) + 1;

export function addBook(title) {
  app.books = [...app.books, { id: nextId(), title, read: false }];
}

export function toggleRead(id) {
  app.books = app.books.map(b => b.id === id ? { ...b, read: !b.read } : b);
}

export function renameBook(id, title) {
  app.books = app.books.map(b => b.id === id ? { ...b, title } : b);
}

export function removeBook(id) {
  const at = app.books.findIndex(b => b.id === id);
  app.removed = { book: app.books[at], at };
  app.books = app.books.filter(b => b.id !== id);
}

export function undoRemove() {
  const { book, at } = app.removed;
  app.books = [...app.books.slice(0, at), book, ...app.books.slice(at)];
  app.removed = null;
}

export function visibleBooks() {
  const q = app.query.trim().toLowerCase();
  return q ? app.books.filter(b => b.title.toLowerCase().includes(q)) : app.books;
}
```

```jsx
// src/app.js
import { debounced, Exit } from './kyvo/helpers.js';
import { app } from './store.js';
import { addBook, toggleRead, renameBook, removeBook, undoRemove, visibleBooks } from './actions.js';

function AddBook(props, ctx) {
  const s = ctx.state({ title: '' });
  const submit = e => {
    e.preventDefault();
    const title = s.title.trim();
    if (!title) return;
    addBook(title);
    s.title = '';
  };
  return (
    <form class="add" onsubmit={submit}>
      <input placeholder="Title" value={s.title} oninput={e => { s.title = e.currentTarget.value; }} />
      <button>Add</button>
    </form>
  );
}

function Book({ book }, ctx) {
  const s = ctx.state({ editing: false, draft: '' });
  const edit = () => Object.assign(s, { editing: true, draft: book.title });
  const save = e => {
    e.preventDefault();
    if (s.draft.trim()) renameBook(book.id, s.draft.trim());
    s.editing = false;
  };

  return (
    <li class={book.read ? 'book read' : 'book'}>
      {s.editing ? (
        <form onsubmit={save}>
          <input ref={el => el && el.focus()} value={s.draft} oninput={e => { s.draft = e.currentTarget.value; }} />
          <button>Save</button>
        </form>
      ) : (
        <span>
          <input type="checkbox" checked={book.read} onchange={() => toggleRead(book.id)} />
          <span class="title" ondblclick={edit}>{book.title}</span>
          <button onclick={edit}>Rename</button>
          <button onclick={() => removeBook(book.id)}>Remove</button>
        </span>
      )}
    </li>
  );
}

function Search(props, ctx) {
  const setQuery = debounced(ctx, e => { app.query = e.target.value; }, 150);
  return <input type="search" placeholder="Filter" oninput={setQuery} />;
}

function UndoToast({ removed }, ctx) {
  ctx.effect(() => {
    const t = setTimeout(() => { app.removed = null; }, 5000);
    return () => clearTimeout(t);
  }, [removed]);

  return (
    <div class="toast" role="status">
      Removed {removed.book.title}. <button onclick={undoRemove}>Undo</button>
    </div>
  );
}

export function App() {
  const books = visibleBooks();
  const unread = app.books.filter(b => !b.read).length;

  return (
    <main>
      <h1>Reading list</h1>
      <AddBook />
      <Search />
      <Exit tag="ul" class="books">
        {books.map(book => <Book key={book.id} book={book} />)}
      </Exit>
      {books.length === 0 && <p class="empty">Nothing here yet.</p>}
      <p>{unread} left to read</p>
      <Exit>
        {app.removed && <UndoToast key="undo" removed={app.removed} />}
      </Exit>
    </main>
  );
}
```

```jsx
// src/main.js
import { render } from './kyvo/core.js';
import { App } from './app.js';

render(<App />, document.body);
```

## What you used

| Piece | For | Read more |
|---|---|---|
| `store` | state several components read | [State](concepts/state.md) |
| `ctx.state` | state one component owns | [State](concepts/state.md#local-state) |
| `watch` | work that must follow every write (saving) | [`watch`](reference/watch.md) |
| actions | plain functions that change state | [State](concepts/state.md#actions) |
| derived data | values computed from state during render | [State](concepts/state.md#derived-data) |
| keys | rows (and their state) following their data | [Lists and keys](guides/lists-and-keys.md) |
| `ref` | reaching the real element | [Elements](guides/elements.md#refs) |
| `debounced` | waiting for typing to pause | [`debounced`](reference/debounced.md) |
| `ctx.effect` | work that starts, stops and restarts with a component | [Effects](concepts/effects.md) |
| `Exit` | animating children out | [Animations](guides/animations.md) |
