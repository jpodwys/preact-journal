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
