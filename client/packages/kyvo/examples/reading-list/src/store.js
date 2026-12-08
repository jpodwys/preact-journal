import { store, watch } from './kyvo/core.js';

const saved = JSON.parse(localStorage.getItem('books') || '[]');

export const app = store({ books: saved, query: '', removed: null });

watch(app, (key, next) => {
  if (key === 'books') localStorage.setItem('books', JSON.stringify(next));
});

// Derived from the store: computed when called, never stored.
export function visibleBooks() {
  const q = app.query.trim().toLowerCase();
  return q ? app.books.filter(b => b.title.toLowerCase().includes(q)) : app.books;
}
