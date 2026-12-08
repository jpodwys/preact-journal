# kyvo

**A tiny UI framework with almost nothing to learn.**

Five functions. State is a plain object; any change redraws the app. 1.7 KB.

| You learn | For |
|---|---|
| [`render`](reference/render.md) | putting the app on the page, once |
| [`store`](reference/store.md) | state the whole app shares |
| [`ctx.state`](reference/ctx-state.md) | state one component owns |
| [`ctx.effect`](reference/ctx-effect.md) | work that starts, stops or restarts with a component |
| [`watch`](reference/watch.md) | work that follows every change to a value, such as saving it |

There are no subscriptions, selectors, context providers, `memo`, `useCallback` or dependency tracking to learn,
because kyvo re-renders the whole app whenever state changes: nothing you display needs to know *what* changed. A small
keyed diff keeps that cheap, and all the changes in one frame share one render.

```jsx
import { render, store } from './kyvo/core.js';

const app = store({ count: 0 });                    // state shared by the whole app: a plain object

function Counter(props, ctx) {
  const s = ctx.state({ clicks: 0 });               // state owned by this component: also a plain object
  return (
    <button onclick={() => { app.count++; s.clicks++; }}>
      {props.label}: {app.count} in total, {s.clicks} from this button
    </button>
  );
}

render(<Counter label="Clicks" />, document.body);
```

Assigning to `app.count` or `s.clicks` is all it takes to update the screen. JSX needs no import: the build adds it (see
[Getting started](getting-started.md#2-configure-the-build)).

"Almost" is honest: there are a few rules to keep, such as replacing values rather than changing them in place, and
they all fit on one page: [Rules and footguns](reference/rules.md).

## At a glance

- **Small.** 1.7 KB brotli for the core; 2.4 KB with every helper. Helpers you do not import cost nothing. See
  [Builds and size](reference/build.md).
- **Two files, no dependencies, no build step of its own.** Copy `core.js` and `helpers.js` into your project and
  bundle them with your app.
- **Fast enough for real screens.** On a Pixel 9 it scrolls a 10,000-item list and a million-cell spreadsheet at 60 fps.
  It also says plainly where it stops. See [Performance](guides/performance.md).
- **Loud in development, silent in production.** Development builds throw, with a message naming the problem, for the
  mistakes that would otherwise fail silently. Production builds strip every check. See [Dev errors](reference/errors.md).
- **Typed without a build step.** Hand-written `.d.ts` files give plain JavaScript autocomplete and checking, including
  "replace, don't mutate" as a type error. See [TypeScript](guides/typescript.md).

## Is it for you?

kyvo suits apps where a screen shows hundreds, not tens of thousands, of live elements at once, which is nearly
every app once long lists are virtualized. It does not have server rendering, hydration, fragments, context, portals,
error boundaries or developer tools ([Not included](reference/not-included.md) lists everything and why).
If a screen must keep thousands of elements mounted and update them many times a second, a framework with memoization
or fine-grained updates will go further.

## Read in this order

1. [Getting started](getting-started.md): the files, a build, and a first component.
2. [Tutorial](tutorial.md): build a small app step by step, using every part of the API.
3. [Why re-render everything](concepts/why-re-render.md) and [The mental model](concepts/mental-model.md): how kyvo thinks.
4. The rest of the core concepts, then the other pages as you need them.

Coming from React? Read [Coming from React](coming-from-react.md) first: it is short, and it covers the few
places where a React habit silently does the wrong thing.

## All pages

**Introduction**

- [What is kyvo?](README.md)
- [Getting started](getting-started.md)
- [Tutorial: a reading list](tutorial.md)
- [Coming from React](coming-from-react.md)

**Core concepts**

- [Why re-render everything](concepts/why-re-render.md)
- [The mental model](concepts/mental-model.md)
- [State](concepts/state.md)
- [Components](concepts/components.md)
- [Effects](concepts/effects.md)

**Working with the DOM**

- [Elements](guides/elements.md)
- [Lists and keys](guides/lists-and-keys.md)
- [Forms and editable text](guides/forms.md)
- [Animations](guides/animations.md)
- [Other libraries' widgets](guides/other-libraries.md)

**Building apps**

- [Code splitting](guides/code-splitting.md)
- [Performance](guides/performance.md)
- [Testing](guides/testing.md)
- [TypeScript](guides/typescript.md)

**API: core**

- [API index](reference/README.md)
- [`render`](reference/render.md)
- [`store`](reference/store.md)
- [`watch`](reference/watch.md)
- [Components and `ctx`](reference/components.md)
- [`ctx.state`](reference/ctx-state.md)
- [`ctx.effect`](reference/ctx-effect.md)
- [Elements and the diff](reference/elements.md)
- [How JSX works (`h`)](reference/h.md)

**API: helpers**

- [`listen`](reference/listen.md)
- [`debounced`](reference/debounced.md)
- [`lazy`](reference/lazy.md)
- [`Exit`](reference/exit.md)

**Rules and errors**

- [Rules and footguns](reference/rules.md)
- [Dev errors](reference/errors.md)
- [Builds and size](reference/build.md)
- [Not included](reference/not-included.md)

**Project**

- [Examples](examples.md)
- [Design notes](design/README.md)
- [Working on kyvo](contributing.md)
- [Credits](credits.md)
