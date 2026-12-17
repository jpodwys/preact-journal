import { app } from './store.js';

const nextId = () => Math.max(0, ...app.todos.map(t => t.id)) + 1;
const patch = (id, fields) => { app.todos = app.todos.map(t => (t.id === id ? { ...t, ...fields } : t)); };

export function addTodo(text) {
  const title = text.trim();
  if (title) app.todos = [...app.todos, { id: nextId(), title, completed: false }];
}

export function removeTodo(id) {
  app.todos = app.todos.filter(t => t.id !== id);
}

// An edit that leaves nothing removes the todo.
export function renameTodo(id, text) {
  const title = text.trim();
  if (title) patch(id, { title });
  else removeTodo(id);
}

export function setCompleted(id, completed) {
  patch(id, { completed });
}

export function setAllCompleted(completed) {
  app.todos = app.todos.map(t => ({ ...t, completed }));
}

export function clearCompleted() {
  app.todos = app.todos.filter(t => !t.completed);
}
