import { store, watch } from 'kyvo/core';

const KEY = 'todos-kyvo';

export function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

export const filterFromHash = () =>
  location.hash === '#/active' ? 'active' : location.hash === '#/completed' ? 'completed' : 'all';

export const app = store({ todos: load(), filter: filterFromHash() });

// Saves after every change, whichever action made it.
watch(app, (key, next) => {
  if (key !== 'todos') return;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Storage is full or blocked: the app carries on, and this change is not saved.
  }
});

// Derived from the store: computed when called, never stored.
export const activeCount = () => app.todos.filter(t => !t.completed).length;

export const visibleTodos = () =>
  app.filter === 'all' ? app.todos : app.todos.filter(t => t.completed === (app.filter === 'completed'));
