# kyvo

**All of the UI, none of the ceremony, from 1.1 KB**

kyvo shrinks to fit your app: the build can [leave out what your tests never used](guides/setup.md#leaving-out-what-an-app-does-not-use),
so a counter ships with 1.2 KB of it. The whole core is 1.9 KB, and every helper brings it to 2.7 KB.

[Tutorial](tutorial.md) · [Gallery](https://jpodwys.github.io/preact-journal/gallery/) · [Coming from React](coming-from-react.md)

```jsx live=84
import { render, state } from './kyvo/core.js';

function Counter() {
  const s = state({ count: 0 });
  return <button onclick={() => s.count++}>Clicked {s.count} times</button>;
}

render(<Counter />, document.body);
```

No setter and no `[value, setValue]` pair: assign to state and the screen follows. Share state between components with a `store`:

```jsx live=84
import { render, store } from './kyvo/core.js';

const cart = store({ items: [] });

const Add = () => <button onclick={() => { cart.items = [...cart.items, 'tea']; }}>Add tea</button>;
const Badge = () => <span>{cart.items.length} items</span>;

render(<div><Add /><Badge /></div>, document.body);
```

[How kyvo works](concepts/how-kyvo-works.md) explains why that's enough.

- **Small enough to read.** The whole core is [one file](../core.js) of about 500 lines of code, and much of that is development checks that
  never ship. In production all of it is 1.9 KB.
- **Fast where it counts.** A [10,000-item list](../examples/dashboard/README.md#an-app-screen) and a
  [million-cell spreadsheet](../examples/spreadsheet/README.md) scroll at 60 fps on mobile.
- **Never in your way.** Re-renders maintain typing, focus and selection, and other libraries can
  [own any element](guides/elements.md#what-kyvo-leaves-alone) kyvo leaves empty.
- **Loud in development.** Mistakes [throw with a clear message](reference/errors.md), and
  production builds strip every check.

The whole API is [six functions](reference/core.md): `render`, `store`, `watch`, `state`, `effect` and `ref`.
