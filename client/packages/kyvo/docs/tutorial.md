# Tutorial: a reading list

This builds a small app one step at a time: a list of books you can add, mark as read, rename, filter and remove, with
an undo toast. It's saved in `localStorage`, and rows animate out. It uses every part of kyvo's API, in about 130
lines. The finished, tested app is in [`examples/reading-list`](../examples/reading-list/README.md).

## Setup

1. Copy `core.js` and `helpers.js` into `src/kyvo/`, and add `src/kyvo/jsx.js` containing
   `export { h } from './core.js';`.
2. Build with esbuild:

   ```sh
   npx esbuild src/main.js --bundle --outfile=dist/app.js --loader:.js=jsx --jsx-factory=h --inject:src/kyvo/jsx.js --banner:js='"use strict";'
   ```

3. Load it from a page: `<body><script src="dist/app.js"></script></body>`.

[Setup and builds](guides/setup.md) explains each flag and the production build.

## Step 1: first render

```jsx
// src/app.js
export function App() {
  return <main><h1>Reading list</h1></main>;
}
```

```jsx
// src/main.js
import { render } from './kyvo/core.js';
import { App } from './app.js';

render(<App />, document.body);
```

`render` mounts the app and makes it **the root**: from now on, any state change re-renders it from here.

## Step 2: shared state

The list of books is read by several components, so it goes in a **store**. Changes go through **actions**: plain
functions that assign to the store.

```jsx
// src/store.js
import { store } from './kyvo/core.js';

export const app = store({ books: [], query: '', removed: null });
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
```

Each action assigns a **new** array. kyvo notices `app.books = ...`; it can't notice `app.books.push(...)`, and a
development build throws at a `push` so the mistake can't go unseen.

## Step 3: a list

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

- `App` reads `app.books` directly. Nothing subscribes: every render runs every component.
- `unread` is **derived**: computed during render, never stored, so it can't go out of date.
- `key={book.id}` keeps each row's DOM and state with its book when the list changes.

## Step 4: local state

The text being typed belongs to one component, so it goes in that component's **local state**:

```jsx
import { state } from './kyvo/core.js';
import { addBook } from './actions.js';

function AddBook() {
  const s = state({ title: '' });

  const submit = e => {
    e.preventDefault();
    const title = s.title.trim();
    if (!title) return;
    addBook(title);
    e.currentTarget.reset();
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

Add `<AddBook />` under the heading in `App`. From here on, each step's `import` lists only the names it adds to
`app.js`.

- A component is `props => element`. `state({ title: '' })` is called while the component renders and returns the same
  state on every render; the object you pass is used only the first time.
- A write is readable at once (`s.title` is the new value on the next line); the screen follows on the next frame, and
  several writes share one render.
- `reset()` empties the field itself. [Clearing a field](guides/forms.md#clearing-a-field-after-submit) says why setting the
  state is not always enough.

## Step 5: saving

Where should saving happen? For a single action that sets a single value, such as a `toggleDarkMode` that flips a
boolean, it's fine for the action to write to `localStorage` itself. Here, though, every action replaces `app.books`
(add and toggle now, rename and remove later), and each would need to save. `watch` puts that in one place: it runs after every
changed write to a store, whoever made it, including writes that don't go through an action, such as an undo.

```jsx
// src/store.js
import { store, watch } from './kyvo/core.js';

const saved = JSON.parse(localStorage.getItem('books') || '[]');

export const app = store({ books: saved, query: '', removed: null });

watch(app, (key, next) => {
  if (key === 'books') localStorage.setItem('books', JSON.stringify(next));
});
```

Call `watch` once, at module level, next to the store. The same goes for any other side effect that must follow a value.

## Step 6: per-row state

Whether a row is being renamed belongs to that row:

```jsx
import { state } from './kyvo/core.js';
import { renameBook } from './actions.js';

function Book({ book }) {
  const s = state({ editing: false, draft: '' });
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

- A **`ref`** is called with the element once it's on the page, so `el.focus()` works. It's not called again on
  later renders, so an inline function is fine.
- Because rows are keyed, a row being renamed stays in edit mode when the books above it change.

## Step 7: filtering

The filtered list is **derived** from the store, so it's a function next to the store rather than an action: actions
change state, and this only reads it.

```jsx
// src/store.js
export function visibleBooks() {
  const q = app.query.trim().toLowerCase();
  return q ? app.books.filter(b => b.title.toLowerCase().includes(q)) : app.books;
}
```

```jsx
import { visibleBooks } from './store.js';
import { debounced } from './kyvo/helpers.js';

function Search() {
  const setQuery = debounced(e => { app.query = e.target.value; }, 150);
  return <input type="search" placeholder="Filter" oninput={setQuery} />;
}
```

In `App`, add `<Search />`, render `visibleBooks()` instead of `app.books`, and say when nothing matches:

```jsx
const books = visibleBooks();
...
<ul class="books">{books.map(book => <Book key={book.id} book={book} />)}</ul>
{books.length === 0 && <p class="empty">Nothing here yet.</p>}
```

`debounced` returns the same function on every render and calls your latest `fn` once typing pauses. The search input
has no `value`: nothing but the user sets it, so the browser can keep it.

## Step 8: undo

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

Add `<button onclick={() => removeBook(book.id)}>Remove</button>` to the row. The toast hides itself after five
seconds: a timer that starts with a component and must stop with it, which is what **`effect`** is for.

```jsx
import { effect } from './kyvo/core.js';
import { removeBook, undoRemove } from './actions.js';

function UndoToast({ removed }) {
  effect(() => {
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

In `App`: `{app.removed && <UndoToast removed={app.removed} />}`.

- The effect runs once the toast is on the page; the function it returns runs when the toast goes, so a stale timer
  never fires.
- `[removed]` says when to **restart**: removing a second book gives the toast a new `removed`, and the timer starts
  over.
- The toast exists only while there's something to undo, so its timer does too. Rendering a component only while
  something is true is how kyvo runs work only some of the time.

## Step 9: animation

`Exit` keeps a removed child on the page until its animation finishes. Swap the `<ul>` for one, and wrap the toast,
giving it a key:

```jsx
import { Exit } from './kyvo/helpers.js';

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

A leaving child is drawn with its last props, which is why `UndoToast` takes `removed` as a prop: by then
`app.removed` is already `null`.

## The finished app

[`examples/reading-list/src`](../examples/reading-list/src/app.js) has the complete code, four files, with specs that
run it in development and production builds.

| You used | For | Read more |
|---|---|---|
| `store`, actions | state several components read, and the functions that change it | [State](concepts/state.md) |
| `state` | state one component owns | [State](concepts/state.md#local-state) |
| `watch` | work that follows every write (saving) | [State](concepts/state.md#watching-writes) |
| derived data | values computed during render | [State](concepts/state.md#derived-data) |
| keys | rows and their state following their data | [Lists and keys](guides/lists-and-keys.md) |
| `ref` attribute | reaching the real element | [Elements](guides/elements.md#refs) |
| `debounced` | waiting for typing to pause | [Helpers](reference/helpers.md#debounced) |
| `effect` | work that starts, stops and restarts with a component | [Effects](concepts/effects.md) |
| `Exit` | animating children out | [Animations](guides/animations.md) |
