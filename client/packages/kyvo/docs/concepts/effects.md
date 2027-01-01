# Effects

Displaying state needs no effects: every render re-runs every component. Effects are for **work that lives alongside a
component**: a timer, a socket, a subscription, a fetch, a listener on `window`, another library's widget. Such work has
to start when the component appears, stop when it goes, and sometimes restart when a value changes.
[`effect`](../reference/core.md#effectfn-deps) is how you say that. Import it from `core.js` and call it while a
component renders.

```jsx
import { effect } from './kyvo/core.js';

effect(() => {
  // start
  const t = setInterval(() => props.onTick(), 1000);
  // stop
  return () => clearInterval(t);
});
```

## The two forms

**Once.** With no second argument, the effect runs once, after the component's first render. Its cleanup runs when the
component is removed.

```jsx
effect(() => {
  const socket = connect();
  socket.onmessage = m => props.onMessage(m);
  return () => socket.close();
});
```

**Restart when values change.** With a list, it also runs again after any render where a value in the list changed
(compared with `Object.is`). The previous run's cleanup runs first.

```jsx
effect(() => {
  const socket = connect(props.roomId);
  socket.onmessage = m => props.onMessage(m);
  return () => socket.close();
}, [props.roomId]);
```

There's no "after every render" form. Work that should happen on every render belongs in the body of the component.

## Dependencies

**Only the values that should restart the work.** Not every value the effect reads.

This is where kyvo differs most from React. `props` is one live object and stores are read when you read them, so
`props.onMessage` and `app.userId` inside an effect are always current, even in a run that started long ago. In the
example above, a new `onMessage` on every render doesn't reconnect the socket; a new `roomId` does.

The flip side: **a value that should restart the work and is missing from the list fails silently.** Ask what should
make the work start over, and list exactly that.

| Value used inside the effect | Should a change restart the work? | List it? |
|---|---|---|
| `props.roomId` (which room to connect to) | yes | yes |
| `props.onMessage` (what to do with a message) | no: read `props.onMessage` when a message arrives | no |
| `app.userId` (connect as whom) | yes | yes |
| `app.theme` (only used to format a message) | no: read it when needed | no |

List values that stay the same until something changes. An object, array or function made during the render is new every time, so
the work restarts whenever the component runs: after every render, or less often in a build that
[skips components that have not changed](../guides/setup.md#skipping-components-that-have-not-changed).

## Stale props

This is the one place the rule is explained; other pages link here. An effect's function is a closure over the render
that ran it. `props.x` and store reads are live; a destructured prop or a local variable is that render's value:

```jsx
function Room({ roomId, onMessage }) {
  effect(() => {
    // fine: roomId is in the list, so a change re-runs this
    const socket = connect(roomId);
    // STALE: the first render's onMessage, forever
    socket.onmessage = m => onMessage(m);
    return () => socket.close();
  }, [roomId]);
}
```

Read `props.x` in anything that outlives a render: effects, timers, listeners, `.then` callbacks. Values in the list
are safe to use destructured, because a change re-runs the effect with the new ones. Handlers written inline in JSX are
created on every render, so destructured names are fine there.

The same goes for a name copied out of `state`: `const { count } = s` is that render's number, so an effect reads `s.count`.

Development builds [warn](../reference/errors.md#stale-prop-warning) when an effect or a `listen` handler uses a
destructured prop (or [a name destructured from `state`](../reference/errors.md#stale-state-copy-warning)) that has changed
since it was created. Timers and `.then` callbacks made outside an effect aren't checked, so the rule still applies to them.

## Effect order

kyvo tells a component's effects apart by the order in which they're called, the way React's hooks are matched. Call them at the top
level of the component, in the same order every render: never inside an `if`, a loop, or after an early return.

```jsx
function Panel(props) {
  // 1
  effect(() => { ... });
  // 2 (listen and debounced are built on effect, so they count)
  listen(window, 'keydown', onKey);
  // early returns go after every effect
  if (!props.open) return null;
  return <div>...</div>;
}
```

A development build throws when a render calls a different number of effects than the first, or swaps two.

To run work only some of the time, render a component only some of the time:

```jsx
// Ticker's effect starts the interval; removing Ticker stops it
{props.running && <Ticker onTick={tick} />}
```

## Timing

An effect runs **after the render's changes are on the page, before the browser paints**. Within one commit:

1. every new ref runs, in tree order;
2. then every effect that's due, in tree order: parent before child.

So an effect can use an element its component captured with a ref (kept in a [`ref`](../reference/core.md#refinit-key)). An effect that writes state causes a
second render on the next frame, so the screen shows the old value for a frame; for state that should follow a prop,
[derive it during render](state.md#state-from-props) or reset the component with a key.

## Hooks of your own

`effect`, `state`, `ref`, `listen` and `debounced` are plain functions that act on the component being rendered, so a
function of yours that calls them can be shared between components. There is nothing to name it or register: call it from
the component body, at the same place in the order every render.

```jsx
import { effect } from './kyvo/core.js';
import { listen } from './kyvo/helpers.js';

// reports the current path once on mount, then on back/forward
const useNavigation = onChange => {
  listen(window, 'popstate', () => onChange(location.pathname));
  effect(() => { onChange(location.pathname); });
};

function Page(props) {
  useNavigation(path => props.onNavigate(path));
  return <main>{props.children}</main>;
}
```

Like the built-ins, it works only during a render. A development build throws if one of them runs anywhere else.

## Cleanups

A function returned from the effect runs before the next run and when the component is removed. Anything else returned
is ignored, so an `async` function works, but it can't return a cleanup (it returns a promise). Use a flag instead:

```jsx
effect(() => {
  let alive = true;
  api.notes(props.id).then(notes => { if (alive) s.notes = notes; });
  // a late response for an old id is ignored
  return () => { alive = false; };
}, [props.id]);
```


## Fetching data

Loading data for a value (an id) is the most common effect. There are two ways to restart it, and they differ in what
they keep.

```jsx
// 1. Restart only the work. State is kept, so the old data stays up until the new data arrives.
function Notes(props) {
  const s = state({ notes: null, error: null });
  effect(() => {
    let alive = true;
    api.notes(props.id).then(
      notes => { if (alive) Object.assign(s, { notes, error: null }); },
      error => { if (alive) s.error = error; }
    );
    return () => { alive = false; };
  }, [props.id]);
  ...
}

// 2. Reset the whole component: key it by the id. State, effects and cleanups all start over.
<Notes key={task.id} id={task.id} />
```

Use the key when the state belongs to the id (one task's notes must never show under another, even for a moment), and
the list when it doesn't (a refresh that should keep the screen steady). The tasks example's
[`Detail`](../../examples/tasks/src/components.js) is the keyed form. The trap: an effect with no list keeps the first
render's id.

## Global events

[`listen(target, event, fn)`](../reference/helpers.md#listen) is a ready-made effect: it adds a listener when the
component appears and removes it when it goes. Its `fn` is the first render's, so read `props.x` inside it.

## Effects or `watch`?

- **`effect`** is for work tied to a component's lifetime: it exists while the component does.
- **[`watch`](state.md#watching-writes)** is for work tied to a value, whoever changes it, for the whole life of the
  app: saving to storage, syncing a class on `<body>`.

If you find an effect that copies one piece of state into another, it probably wants to be derived data or a `watch`.

Examples: the gallery's [stopwatch](../../examples/gallery/src/scenarios/stopwatch.js) (an interval reading live props)
and [profile by id](../../examples/gallery/src/scenarios/profile.js) (fetching by key). Reference:
[`effect`](../reference/core.md#effectfn-deps), including what happens when an effect throws.
