# Components

A component is a function that takes `props` and `ctx` and returns what to show:

```jsx
function Avatar(props, ctx) {
  return <img class="avatar" src={props.user.photo} alt={props.user.name} />;
}

<Avatar user={app.user} />
```

It runs again on every render of the app, so its body should do nothing but compute what to show. Side effects go in
event handlers, [effects](effects.md) and [actions](state.md#actions).

## What a component returns

One element, a string, a number, or nothing (`null`, `undefined` or `false`):

```jsx
const Badge = ({ count }) => count > 0 && <span class="badge">{count}</span>;
```

There are no fragments and no array returns. To return siblings, wrap them in one element. Returning anything else (an
array, `true`, a function, an object) renders nothing in production, and a development build throws, naming the
component and what it returned.

## Props

`props` is one object per component instance. On every render kyvo copies the new props into it and deletes props that
were not passed this time. `children` is in it, and so is `key`.

That is what makes the difference between `props.x` and a destructured name:

```jsx
function Ticker(props, ctx) {
  ctx.effect(() => {
    const t = setInterval(() => props.onTick(props.step), 1000);   // always the current values
    return () => clearInterval(t);
  });
  return null;
}
```

Inside the interval, `props.step` is read when the timer fires, from the live object, so it is always current. Had the
component been written `({ onTick, step }, ctx) => ...`, the interval would keep the values from the first render
forever.

**The rule:** in code that outlives a render (effects, timers, listeners, `.then` callbacks), read `props.x`.
Destructuring is fine everywhere else, including event handlers written inline, which are created afresh on every
render.

`ref` on a component is an ordinary prop: kyvo never calls it. That makes forwarding trivial:

```jsx
const Field = props => <input class="field" ref={props.ref} value={props.value} oninput={props.oninput} />;
```

## `ctx`

`ctx` is the component instance: one plain object, the same on every render, created when the component appears and
discarded when it is removed. It has two methods:

- [`ctx.state(init, key?)`](../reference/ctx-state.md): local state that persists and renders when written.
- [`ctx.effect(fn, deps?)`](../reference/ctx-effect.md): work that starts after the component is on the page, may
  restart, and is cleaned up when it leaves.

You can also put your own fields on it. They persist across renders and never cause one:

```jsx
function Canvas(props, ctx) {
  ctx.effect(() => draw(ctx.el, props.points), [props.points]);
  return <canvas ref={el => { ctx.el = el; }} width="300" height="150" />;
}
```

Avoid the names `state` and `effect`, and names beginning with `_`, which kyvo uses internally.

## Children

What is written between a component's tags arrives as `props.children`, always a flat array:

```jsx
const Card = props => (
  <section class="card">
    <h2>{props.title}</h2>
    {props.children}
  </section>
);

<Card title="Account">
  <p>Signed in as {app.user.name}.</p>
  {app.user.admin && <AdminLink />}
</Card>
```

Nested arrays are flattened, and `null`, `undefined`, `true` and `false` become empty strings rather than disappearing,
so each child keeps its position. (`0` is kept as `0`.) A component that walks its children should skip those empty
slots in place rather than filtering them out, or later children shift position and lose their state:

```jsx
const Steps = props => <ol>{props.children.map(c => c && <li>{c}</li>)}</ol>;
```

A function passed as a child of a *component* is allowed (a "render prop"):

```jsx
const Hover = (props, ctx) => {
  const s = ctx.state({ on: false });
  return (
    <div onmouseenter={() => { s.on = true; }} onmouseleave={() => { s.on = false; }}>
      {props.children[0](../guides/s.on)}
    </div>
  );
};

<Hover>{on => <span>{on ? 'Hovering' : 'Not hovering'}</span>}</Hover>
```

As a child of an *element*, a function would be drawn as its source code, and a development build throws. So does an
object that is not an element (a `Date`, parsed JSON): convert it to a string first.

## Composition

Components compose the way functions do. A few patterns come up often:

**Pass data down, call actions up.** A child that changes shared state either calls an action itself or gets a
callback from its parent. Both are fine; there is no context to thread through.

**Show a component only while it is needed.** A component that exists only while a condition holds has its effects
start and stop with it:

```jsx
{app.dialog && <Confirm message={app.dialog.message} />}   // its Escape listener exists only while it is shown
```

**Start over with a key.** Giving a component a different `key` replaces the instance, so its state and effects begin
again. See [Lists and keys](../guides/lists-and-keys.md#starting-over-with-a-key).

**Reusable building blocks** (tabs, accordions, menus) keep their own UI state in `ctx.state`, take content through
`children` or props, and report choices through callback props. The gallery's "Tabs and accordion" scenario is one; see
[Examples](../examples.md).

## Errors in a component

If a component throws while rendering, the rest of the app still renders. A component that was already on the page
keeps showing what it showed before (and keeps its state); a new one shows nothing. Its effects from that render do not
run; they run after its next successful render. The error is then rethrown, from `render()` or, for a scheduled
render, as an uncaught error. There are no error boundaries.

Related: [Components and `ctx` reference](../reference/components.md) · [State](state.md) · [Effects](effects.md)
