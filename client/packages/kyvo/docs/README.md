# kyvo

**All of the UI, none of the ceremony.**

Five functions, 1.7 KB, zero bookkeeping.

[Start the tutorial](tutorial.md) · [Coming from React](coming-from-react.md) · [GitHub](https://github.com/jpodwys/preact-journal/tree/master/client/packages/kyvo)

```jsx
import { render, store } from './kyvo/core.js';

const app = store({ count: 0 });       // state shared by the whole app

function Counter(props, ctx) {
  const s = ctx.state({ clicks: 0 });  // state owned by this component
  return (
    <button onclick={() => { app.count++; s.clicks++; }}>
      {props.label}: {app.count} in total, {s.clicks} from this button
    </button>
  );
}

render(<Counter label="Clicks" />, document.body);
```

Assign to state and the screen follows: kyvo re-renders the app, and a small keyed diff touches only what changed.
[How kyvo works](concepts/how-kyvo-works.md) explains why that is enough.

- **Small enough to read.** The whole core is [341 lines](../core.js) and 1.7 KB.
- **Fast where it counts.** A [10,000-item list](../examples/dashboard/README.md#an-app-screen) and a
  [million-cell spreadsheet](../examples/spreadsheet/README.md) scroll at 60 fps on a Pixel 9.
- **Never in your way.** Re-renders keep typing, focus and selection, and other libraries can
  [own any element](guides/elements.md#what-kyvo-leaves-alone) kyvo leaves empty.
- **Loud in development.** Mistakes that would fail silently [throw with a clear message](reference/errors.md), and
  production builds strip every check.

The whole API is [five functions](reference/core.md): `render`, `store`, `watch`, `ctx.state` and `ctx.effect`.
