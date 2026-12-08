import { store, watch } from './kyvo/core.js';

const saved = JSON.parse(localStorage.getItem('books') || '[]');

export const app = store({ books: saved, query: '', removed: null });

watch(app, (key, next) => {
  if (key === 'books') localStorage.setItem('books', JSON.stringify(next));
});
