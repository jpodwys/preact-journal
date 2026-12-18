# Components

A component is a function that takes `props` and returns what to show:

```jsx
function Avatar(props) {
  return <img class="avatar" src={props.user.photo} alt={props.user.name} />;
}

<Avatar user={app.user} />
```

It runs on every render of the app, so its body should only compute what to show. Side effects go in event handlers,
[effects](effects.md) and [actions](state.md#actions).

## Return values

One element, a string, a number, or nothing (`null`, `undefined` or `false`):

```jsx
const Badge = ({ count }) => count > 0 && <span class="badge">{count}</span>;
```

There are no fragments: to return siblings, wrap them in one element. A development build throws, naming the component,
if it returns anything else.

## Props

`props` is one object per instance, refilled on every render; `children` and `key` are in it. Destructuring is fine
everywhere except in code that outlives a render (effects, timers, listeners), which should read `props.x`; see
[Stale props](effects.md#stale-props).

`ref` on a component is an ordinary prop, so forwarding it's just passing it on:

```jsx
const Field = props => <input class="field" ref={props.ref} value={props.value} oninput={props.oninput} />;
```

## Per-instance values

A component gets nothing but `props`. What it keeps between renders comes from three functions you import from
`core.js` and call while the component renders: [`state`](../reference/core.md#stateinit-key) for values that should
re-render when they change, [`effect`](../reference/core.md#effectfn-deps) for work that starts and stops with the
component, and [`ref`](../reference/core.md#refinit-key) for everything else. `ref` returns one plain object, the same
on every render and discarded when the component is removed. Fields on it persist across renders and never cause one:

```jsx
import { effect, ref } from './kyvo/core.js';

function Canvas(props) {
  const r = ref(() => /** @type {{ el?: HTMLCanvasElement | null }} */ ({}));
  effect(() => draw(r.el, props.points), [props.points]);
  return <canvas ref={el => { r.el = el; }} width="300" height="150" />;
}
```

These calls work only during a component's render: a development build throws if one runs anywhere else. They're plain
functions, so a helper of your own can call them too. See [Effects](effects.md#hooks-of-your-own).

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
const Hover = props => {
  const s = state({ on: false });
  return (
    <div onmouseenter={() => { s.on = true; }} onmouseleave={() => { s.on = false; }}>
      {props.children[0](s.on)}
    </div>
  );
};

<Hover>{on => <span>{on ? 'Hovering' : 'Not hovering'}</span>}</Hover>
```

## Two patterns

**Show a component only while it's needed.** Its effects start and stop with it, so this is how work runs only some
of the time:

```jsx
// its Escape listener exists only while it is shown
{app.dialog && <Confirm message={app.dialog.message} />}
```

**Start over with a key.** A different `key` replaces the instance, so its state and effects begin again. See
[Lists and keys](../guides/lists-and-keys.md#resetting-state).

Reusable building blocks (tabs, accordions, menus) keep their UI state in `state` and report choices through
callback props: see the gallery's [tabs and accordion](../../examples/gallery/src/scenarios/tabs.js).

If a component throws while rendering, the rest of the app still renders and the component keeps what it showed
before. The details are in the [reference](../reference/core.md#component-errors).
