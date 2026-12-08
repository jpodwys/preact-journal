# Effects

Displaying state needs no effects: every render re-runs every component. Effects are for **work that lives alongside a
component**: a timer, a socket, a subscription, a fetch, a listener on `window`, another library's widget. Such work has
to start when the component appears, stop when it goes, and sometimes restart when a value changes.
[`ctx.effect`](../reference/ctx-effect.md) is how you say that.

```jsx
ctx.effect(() => {
  const t = setInterval(() => props.onTick(), 1000);   // start
  return () => clearInterval(t);                       // stop
});
```

## The two forms

**Once.** With no second argument, the effect runs once, after the component's first render. Its cleanup runs when the
component is removed.

```jsx
ctx.effect(() => {
  const socket = connect();
  socket.onmessage = m => props.onMessage(m);
  return () => socket.close();
});
```

**Restart when values change.** With a list, it also runs again after any render where a value in the list changed
(compared with `Object.is`). The previous run's cleanup runs first.

```jsx
ctx.effect(() => {
  const socket = connect(props.roomId);
  socket.onmessage = m => props.onMessage(m);
  return () => socket.close();
}, [props.roomId]);
```

There is no "after every render" form. Work that should happen on every render belongs in the body of the component.

## What goes in the list

**Only the values that should restart the work.** Not every value the effect reads.

This is where kyvo differs most from React. `props` is one live object, and stores are read when you read them, so
`props.onMessage` and `app.userId` inside an effect are always the current values, even from a run that started long
ago. Nothing needs to be listed to stay fresh. In the example above, a new `onMessage` callback on every render does
not reconnect the socket; a new `roomId` does.

The flip side: **a value that should restart the work and is missing from the list fails silently.** The effect keeps
working with the old room. Nothing warns you. When you write an effect, ask what should make it start over, and list
exactly that.

| Value used inside the effect | Should a change restart the work? | List it? |
|---|---|---|
| `props.roomId` (which room to connect to) | yes | yes |
| `props.onMessage` (what to do with a message) | no: read `props.onMessage` when a message arrives | no |
| `app.userId` (connect as whom) | yes | yes |
| `app.theme` (only used to format a message) | no: read it when needed | no |

## Destructured names are snapshots

The effect's function is a closure over the render that ran it. `props.x` and store reads are live; a destructured
prop or a local variable is that render's value:

```jsx
function Room({ roomId, onMessage }, ctx) {
  ctx.effect(() => {
    const socket = connect(roomId);                  // fine: roomId is in the list, so a change re-runs this
    socket.onmessage = m => onMessage(m);            // STALE: the first render's onMessage, forever
    return () => socket.close();
  }, [roomId]);
}
```

Read `props.onMessage` inside long-lived callbacks. Values in the list are safe to use destructured, because a change
re-runs the effect with the new ones.

## Call effects unconditionally

kyvo tells a component's effects apart by the order in which they are called, like React's hooks. Call them at the top
level of the component, in the same order every render: never inside an `if`, a loop, or after an early return.

```jsx
function Panel(props, ctx) {
  ctx.effect(() => { ... });                     // 1
  listen(ctx, window, 'keydown', onKey);          // 2 (listen and debounced are built on ctx.effect, so they count)
  if (!props.open) return null;                   // early returns go after every effect
  return <div>...</div>;
}
```

A development build throws when a render calls a different number of effects than the first render did, or when the
effect at a position has different code than the one the first render put there.

To run work only some of the time, render a component only some of the time:

```jsx
{props.running && <Ticker onTick={tick} />}     // Ticker's effect starts the interval; removing Ticker stops it
```

## Timing

An effect runs **after the render's changes are on the page, before the browser paints**. Within one commit:

1. every new ref runs, in tree order;
2. then every effect that is due, in tree order: parent before child.

So an effect can use an element its own component captured with a ref (`ctx.el`), and a parent's effect can see its
children's elements.

Because an effect runs before paint, an effect that writes state causes a second render on the next frame, and the
screen shows the old value for one frame in between. For state that should follow a prop, compute it during render
instead (see [Derive local state from props](state.md#derive-local-state-from-props)), or reset the component with a
key.

## Cleanups

A function returned from the effect runs before the next run and when the component is removed. Anything else returned
is ignored, so an `async` function works, but it cannot return a cleanup (it returns a promise). Use a flag instead:

```jsx
ctx.effect(() => {
  let alive = true;
  api.notes(props.id).then(notes => { if (alive) s.notes = notes; });
  return () => { alive = false; };   // a late response for an old id is ignored
}, [props.id]);
```

When a component is removed, its descendants are removed with it, and cleanups run parent first.

## Fetching data

Loading data for a value (an id) is the most common effect. There are two ways to restart it, and they differ in what
they keep.

```jsx
// 1. Restart only the work. State is kept, so the old data stays up until the new data arrives.
function Notes(props, ctx) {
  const s = ctx.state({ notes: null, error: null });
  ctx.effect(() => {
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

Use the key when the state belongs to the id (one task's notes must never show under another task, not even for a
moment), and the list when it does not (a refresh that should keep the screen steady). Either way, the cleanup stops a
stale response.

The trap: an effect with no list keeps the first render's id. Without a key, it silently shows the wrong item's data.

## Listening to the window or document

The [`listen`](../reference/listen.md) helper is a ready-made effect that adds a listener when the component appears and
removes it when it goes:

```jsx
import { listen } from './kyvo/helpers.js';

function Dialog(props, ctx) {
  listen(ctx, document, 'keydown', e => { if (e.key === 'Escape') props.onClose(); });
  return <div role="dialog">...</div>;
}
```

The listener is the first render's function, so read `props.onClose`, not a destructured name.

## Errors

An error thrown by one effect or cleanup does not stop the others. After all of them have run, the first error is
rethrown. A failed run still counts as having run, so the effect does not run again until its list changes.

## Effects or `watch`?

- **`ctx.effect`** is for work tied to a component's lifetime: it exists while the component does.
- **[`watch`](state.md#watching-writes)** is for work tied to a value, whoever changes it, for the whole life of the
  app: saving to storage, syncing a class on `<body>`.

If you find an effect that copies one piece of state into another, it probably wants to be derived data or a `watch`.

Related: [`ctx.effect` reference](../reference/ctx-effect.md) · [`listen`](../reference/listen.md) ·
[Coming from React](../coming-from-react.md#effects)
