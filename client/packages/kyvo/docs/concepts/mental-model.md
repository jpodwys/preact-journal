# The mental model

Four sentences cover most of kyvo:

1. **State lives in plain objects.** `store(obj)` and `ctx.state(obj)` return a proxy over `obj`. Read it normally;
   assign a field to change it.
2. **A changed assignment schedules one render.** Assigning a value that is not `Object.is`-equal to the current one
   marks the app dirty. The first such write requests an animation frame; later writes share it. Assigning an equal
   value does nothing.
3. **A render re-runs everything.** From the root, every component function runs again, reading whatever state it
   likes, and a keyed diff updates only the DOM that differs from the last render.
4. **So components are plain functions.** `(props, ctx) => element`. Anything that must survive from one render to the
   next lives in `ctx.state`, in a store, or as a field on `ctx`.

## The life of a write

Take a click handler that does `app.count++`:

1. **The write.** The store compares the new value with the old one (`Object.is`). They differ, so it stores the value
   and asks for a render on the next animation frame, unless one is already pending.
2. **Watchers.** Any [`watch`](../reference/watch.md) listeners on that store run *now*, synchronously, with the new
   value already stored. They can save it, update a `<body>` class, or write further state.
3. **The rest of the handler.** `app.count` already reads as the new value. More writes, to this store or any other,
   share the same pending render. The DOM has not changed yet.
4. **The frame.** Before the browser paints, kyvo re-renders from the root: every component runs and the diff touches
   only the DOM that changed.
5. **After the commit.** New refs run, then effects that are new or whose restart list changed, in tree order (parent
   first). The DOM is complete and attached, but not yet painted.
6. **Paint.** The browser draws the result.

A write made during step 4 or 5 (by a component while it renders, or by an effect) schedules another render on the next
frame. If components keep writing to a store *while rendering*, 25 renders in a row, a development build throws
`render loop: ...`, naming the key. (A component writing its own `ctx.state` during its own render is allowed and
does not count; see [Derive local state from props](state.md#derive-local-state-from-props).) Writes from
effects are not counted, so an effect whose own write changes its restart list loops without a warning.

Consequences worth keeping in mind:

- **Reads need no subscription.** Any component can import any store and read it.
- **Writes are synchronous; rendering is not.** After a write, the DOM is still the old DOM until the next frame. Tests
  wait for it (see [Testing](../guides/testing.md)); [`render`](../reference/render.md) itself is synchronous if you need
  to force one.
- **Renders are cheap, but not free.** The diff touches only what changed, but every component on screen runs. See
  [Performance](../guides/performance.md).

## Where does it go?

| You have | Put it in | A write |
|---|---|---|
| Data many components read (the signed-in user, the list of items) | a [`store()`](../reference/store.md) you import | schedules a render |
| Data one component owns (an open flag, a draft, the selected tab) | [`ctx.state({...})`](../reference/ctx-state.md) | schedules a render |
| A value one component must keep but nothing displays (a timer id, an element, a socket) | a field on `ctx` (`ctx.timer = id`) | does nothing |
| Something computed from state (a filtered list, a count) | a plain function of the state, called during render | n/a |
| Work that must happen on every change to a value, whoever made it (saving, syncing a class) | a [`watch`](../reference/watch.md) on the store | n/a |
| Work that starts with a component, or restarts when a value changes (a timer, a socket, a fetch) | [`ctx.effect`](../reference/ctx-effect.md) | n/a |
| Logic that changes state (validating, fetching, several fields together) | an action: a plain function that imports the store | n/a |

## Three objects to keep apart

Every component instance has three things that persist between renders. Knowing which is which explains most of kyvo's
rules.

- **`props`** is one object per instance, refilled in place on every render. Because it is the same object,
  `props.x` read inside a timer or listener is always the current value. A destructured name
  (`({ x }) => ...`) is a copy taken during one render, and goes stale in anything that outlives that render.
- **`ctx`** is one plain object per instance, the same on every render. Fields you put on it persist, and writing them
  never renders. It carries the `state` and `effect` methods.
- **`ctx.state(...)`** returns a store owned by the instance. It persists like `ctx`, but a write to it schedules a
  render.

All three are created when the component first appears and discarded when it is removed. A component appears or is
removed when its position or `key` changes, or when its type changes. Changing the `key` is the way to start a
component over: see [Lists and keys](../guides/lists-and-keys.md).
