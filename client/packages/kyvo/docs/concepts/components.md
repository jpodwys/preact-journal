# Components

A component is a function that takes `props` and `ctx` and returns what to show:

```jsx
function Avatar(props, ctx) {
  return <img class="avatar" src={props.user.photo} alt={props.user.name} />;
}

<Avatar user={app.user} />
```

It runs on every render of the app, so its body should only compute what to show. Side effects go in event handlers,
[effects](effects.md) and [actions](state.md#actions).

## What a component returns

One element, a string, a number, or nothing (`null`, `undefined` or `false`):

```jsx
const Badge = ({ count }) => count > 0 && <span class="badge">{count}</span>;
```

There are no fragments: to return siblings, wrap them in one element. A development build throws, naming the component,
if it returns anything else.

## Props

`props` is one object per instance, refilled on every render; `children` and `key` are in it. Destructuring is fine
everywhere except in code that outlives a render (effects, timers, listeners), which should read `props.x`; see
[Destructured names are snapshots](effects.md#destructured-names-are-snapshots).

`ref` on a component is an ordinary prop, so forwarding it is just passing it on:

```jsx
const Field = props => <input class="field" ref={props.ref} value={props.value} oninput={props.oninput} />;
```

## `ctx`

`ctx` is the component instance: one plain object, the same on every render, discarded when the component is removed.
It has [`ctx.state`](../reference/core.md#ctxstate) and [`ctx.effect`](../reference/core.md#ctxeffect), and you can
put your own fields on it. They persist across renders and never cause one:

```jsx
function Canvas(props, ctx) {
  ctx.effect(() => draw(ctx.el, props.points), [props.points]);
  return <canvas ref={el => { ctx.el = el; }} width="300" height="150" />;
}
```

Avoid the names `state` and `effect`, and names beginning with `_`.

## Children

What is written between a component's tags arrives as `props.children`, always a flat array:

```jsx
const Card = props => (
  <section class="card">
    <h2>{props.title}</h2>
    {props.children}
  </section>
);
```

`null`, `undefined`, `true` and `false` arrive as empty strings rather than disappearing, so each child keeps its
position. A component that walks its children should skip them in place, not filter them out, or later children shift
and lose their state:

```jsx
const Steps = props => <ol>{props.children.map(c => c && <li>{c}</li>)}</ol>;
```

A function as a child of a component is allowed (a "render prop"):

```jsx
const Hover = (props, ctx) => {
  const s = ctx.state({ on: false });
  return (
    <div onmouseenter={() => { s.on = true; }} onmouseleave={() => { s.on = false; }}>
      {props.children[0](s.on)}
    </div>
  );
};

<Hover>{on => <span>{on ? 'Hovering' : 'Not hovering'}</span>}</Hover>
```

## Two patterns worth knowing

**Show a component only while it is needed.** Its effects start and stop with it, so this is how work runs only some
of the time:

```jsx
{app.dialog && <Confirm message={app.dialog.message} />}   // its Escape listener exists only while it is shown
```

**Start over with a key.** A different `key` replaces the instance, so its state and effects begin again. See
[Lists and keys](../guides/lists-and-keys.md#starting-over-with-a-key).

Reusable building blocks (tabs, accordions, menus) keep their UI state in `ctx.state` and report choices through
callback props: see the gallery's [tabs and accordion](../../examples/gallery/src/scenarios/tabs.js).

If a component throws while rendering, the rest of the app still renders and the component keeps what it showed
before. The details are in the [reference](../reference/core.md#errors-in-a-component).
