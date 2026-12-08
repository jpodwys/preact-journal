# kyvo

**All of the UI, none of the ceremony.**

Five functions, 1.7 KB, zero bookkeeping.

| You learn | For |
|---|---|
| [`render`](reference/core.md#render) | putting the app on the page, once |
| [`store`](reference/core.md#store) | state the whole app shares |
| [`ctx.state`](reference/core.md#ctxstate) | state one component owns |
| [`ctx.effect`](reference/core.md#ctxeffect) | work that starts, stops or restarts with a component |
| [`watch`](reference/core.md#watch) | work that follows every change to a value, such as saving it |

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

Assigning to `app.count` or `s.clicks` is all it takes to update the screen. There are no subscriptions, selectors,
providers, `memo` or `useCallback`, because kyvo re-renders the whole app on every change and a small keyed diff
touches only what differs. [How kyvo works](concepts/how-kyvo-works.md) explains why that is enough.

- **Small enough to read.** The core is [341 lines](../core.js), 1.7 KB brotli; every helper together adds 0.7 KB, and
  ones you do not import cost nothing ([sizes](guides/setup.md#size)).
- **Fast where it counts.** On a Pixel 9, a [10,000-item list](../examples/dashboard/README.md#an-app-screen) and a
  [million-cell spreadsheet](../examples/spreadsheet/README.md) scroll at 60 fps.
- **Never in your way.** Re-renders leave typing, focus and selection alone, and a library can own any element kyvo
  renders empty ([Elements](guides/elements.md#what-kyvo-leaves-alone)).
- **Loud in development.** Mistakes that would fail silently throw with a message naming the cause
  ([Dev errors](reference/errors.md)); production builds strip every check.

The few rules there are fit on one page ([Rules and footguns](reference/rules.md)), and so does everything left out
on purpose ([Not included](reference/not-included.md)). kyvo suits screens of hundreds of live
elements, which is nearly every app once long lists are virtualized; for thousands of mounted elements updating many
times a second, see [Performance](guides/performance.md#where-it-stops).

**Start with the [tutorial](tutorial.md)**, or [Coming from React](coming-from-react.md) if that is where your habits
come from.
