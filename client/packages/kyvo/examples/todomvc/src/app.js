import { state, effect, ref } from 'kyvo/core';
import { classes, listen } from 'kyvo/helpers';
import { app, activeCount, visibleTodos, filterFromHash } from './store.js';
import { addTodo, removeTodo, renameTodo, setCompleted, setAllCompleted, clearCompleted } from './actions.js';

// A ref runs with its element when that is put on the page, and with null when it is removed.
const focus = el => el && el.focus();

// While an input method is composing (Japanese, Chinese, Korean), Enter and Escape belong to it, not to the app.
// keyCode 229 covers browsers that report the confirming key without isComposing.
const composing = e => e.isComposing || e.keyCode === 229;

// The field is uncontrolled: only the user changes what is in it, so it is read and cleared on Enter.
function NewTodo() {
  const keydown = e => {
    if (e.key !== 'Enter' || composing(e)) return;
    addTodo(e.currentTarget.value);
    e.currentTarget.value = '';
  };
  return <input class="new-todo" placeholder="What needs to be done?" aria-label="New todo" ref={focus} onkeydown={keydown} />;
}

// Whether a row is being edited belongs to that row, so it is local state.
function TodoItem(props) {
  const { todo } = props;
  const s = state({ editing: false }), me = ref(() => ({}));
  // Saving once matters: in some browsers removing a focused input fires `blur`, which would call this a second time (and
  // would save an Escaped edit).
  const save = () => {
    if (!s.editing) return;
    s.editing = false;
    renameTodo(props.todo.id, me.input.value);
  };
  // Other browsers fire no `blur` then, so an edit still open when the row goes (a filter change) is saved here.
  effect(() => save);
  // Kept after the input is removed, so that `save` can still read what was typed.
  const editField = el => {
    if (!el) return;
    me.input = el;
    el.focus();
  };
  const keydown = e => {
    if (composing(e)) return;
    if (e.key === 'Enter') save();
    else if (e.key === 'Escape') s.editing = false;
  };
  return (
    <li class={classes(todo.completed && 'completed', s.editing && 'editing')}>
      <div class="view">
        <input class="toggle" type="checkbox" aria-label="Completed" checked={todo.completed}
          onchange={e => setCompleted(todo.id, e.currentTarget.checked)} />
        <label ondblclick={() => { s.editing = true; }}>{todo.title}</label>
        <button class="destroy" aria-label="Delete" onclick={() => removeTodo(todo.id)} />
      </div>
      {s.editing && <input class="edit" aria-label="Edit todo" value={todo.title} ref={editField} onkeydown={keydown} onblur={save} />}
    </li>
  );
}

function TodoList() {
  return (
    <section class="main">
      <input id="toggle-all" class="toggle-all" type="checkbox" checked={activeCount() === 0}
        onchange={e => setAllCompleted(e.currentTarget.checked)} />
      <label for="toggle-all">Mark all as complete</label>
      <ul class="todo-list">
        {visibleTodos().map(todo => <TodoItem key={todo.id} todo={todo} />)}
      </ul>
    </section>
  );
}

const FilterLink = ({ name, href, label }) => (
  <li><a href={href} class={app.filter === name ? 'selected' : ''}>{label}</a></li>
);

function Footer() {
  const left = activeCount();
  return (
    <footer class="footer">
      <span class="todo-count"><strong>{left}</strong> {left === 1 ? 'item' : 'items'} left</span>
      <ul class="filters">
        <FilterLink name="all" href="#/" label="All" />
        <FilterLink name="active" href="#/active" label="Active" />
        <FilterLink name="completed" href="#/completed" label="Completed" />
      </ul>
      {left < app.todos.length && <button class="clear-completed" onclick={clearCompleted}>Clear completed</button>}
    </footer>
  );
}

export function App() {
  listen(window, 'hashchange', () => { app.filter = filterFromHash(); });
  const any = app.todos.length > 0;
  return (
    <section class="todoapp">
      <header class="header">
        <h1>todos</h1>
        <NewTodo />
      </header>
      {any && <TodoList />}
      {any && <Footer />}
    </section>
  );
}
