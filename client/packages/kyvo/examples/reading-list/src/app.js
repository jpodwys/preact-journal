import { state, effect } from './kyvo/core.js';
import { debounced, Exit } from './kyvo/helpers.js';
import { app, visibleBooks } from './store.js';
import { addBook, toggleRead, renameBook, removeBook, undoRemove } from './actions.js';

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
          <button onclick={() => removeBook(book.id)}>Remove</button>
        </span>
      )}
    </li>
  );
}

function Search() {
  const setQuery = debounced(e => { app.query = e.target.value; }, 150);
  return <input type="search" placeholder="Filter" oninput={setQuery} />;
}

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
