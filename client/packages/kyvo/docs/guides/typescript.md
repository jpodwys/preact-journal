# TypeScript

kyvo is plain JavaScript with hand-written declarations, `core.d.ts` and `helpers.d.ts`, next to the `.js` files.
TypeScript and editors such as VS Code pick them up automatically for relative imports. There's no build step, and they
add nothing to the bundle. They need TypeScript 5.1 or newer.

You don't have to convert anything. A plain JavaScript app opts in to checking per file with `// @ts-check`, or for the
whole project with a `tsconfig.json`:

```json
{
  "compilerOptions": {
    "allowJs": true,
    "checkJs": true,
    "noEmit": true,
    "strict": true,
    "jsx": "react",
    "jsxFactory": "h",
    "target": "es2022",
    "module": "esnext",
    "moduleResolution": "bundler",
    "lib": ["es2022", "dom", "dom.iterable"]
  },
  "include": ["src"]
}
```

Even without checking turned on, editors use the declarations for autocomplete.

## What you get

- **Autocomplete for `state`, `ref`, stores, helpers and JSX:** state and store fields, element attributes and events, typed
  handler events (`e.currentTarget.value`, `e.key`), event names in `listen`, and CSS properties in style objects.
- **"Replace, don't mutate" at compile time.** Values read from a store are deeply `readonly`, so `app.items.push(x)`
  is an error in the editor, while `app.items = [...app.items, x]` is fine. It's the compile-time twin of the
  development build's freezing.
- **Typos and wrong types:** a misspelled hook name (`statee` is an unknown name), a misspelled state or store field, `app.dark = 'yes'` when `dark` is a
  boolean, an unknown tag or attribute, `value={5}` on an input, an event name that doesn't exist, and unitless style
  numbers (`top: 40` is an error; write `'40px'`).
- **Returning an array or `true` from a component** is a type error.
- **`watch` narrows by key:** in `watch(app, (key, next) => { if (key === 'dark') ... })`, `next` is a boolean inside the
  `if`.

## Plain JavaScript

`state`, `effect` and `ref` are typed exports of `core.js`, so a plain JavaScript component gets types from its
`import` alone. There's no per-component annotation to add, and nothing to declare:

```js
import { state, effect } from './kyvo/core.js';

export default function List({ items, rowHeight }) {
  const s = state({ top: 0 });
  s.top = 'x'; // error: a string is not a number
  ...
}
```

Props are the one thing a plain JavaScript component can leave untyped (`props => ...` makes them `any`). A JSDoc
`@param` on a component whose props matter adds the checks:

```js
/** @param {{ items: readonly Item[], rowHeight: number }} props */
export default function List({ items, rowHeight }) { ... }
```

In TypeScript:

```tsx
import { type Component, type WithChildren } from './kyvo/core';

const Card: Component<WithChildren<{ title: string }>> = props => (
  <section><h2>{props.title}</h2>{props.children}</section>
);
```

Declare `children` (or use `WithChildren`) only on components that take children.

## One-time setup

```ts
// app-types.d.ts
import './kyvo/core';   // makes this file a module, which `declare global` needs

declare global {
  // the build adds `import { h }`; this tells TypeScript it is there
  const h: typeof import('./kyvo/core').h;
  // props a parent consumes (a router's `path`)
  namespace JSX { interface IntrinsicAttributes { path?: string } }
}
```

The global `h` is needed because TypeScript, like the build, expects the JSX factory to be in scope in every file that
uses JSX. If your files import `h` themselves, leave it out.

## Typing stores

A store's type comes from its initial value. A field that starts empty needs its eventual type stated:

```js
export const app = store({
  user: /** @type {User | null} */ (null),
  items: /** @type {readonly Item[]} */ ([]),
});
```

Or type the whole initial object: `store(/** @type {State} */ (initial))`.

Because store reads are `readonly`, data passed down through props should be declared `readonly Item[]`, not `Item[]`.

## Typing refs

A [`ref`](../reference/core.md#refinit-key) holds whatever fields you give it, so state its shape with a type
argument, as `useState<T>(value)` does:

```tsx
import { ref, effect } from './kyvo/core';

function Search(props: { onFound(): void }) {
  const r = ref<{ el?: HTMLInputElement | null; timer?: number }>(() => ({}));
  effect(() => { r.el?.focus(); return () => clearTimeout(r.timer); });
  return <input ref={el => { r.el = el; }} type="search" />;
}
```

Plain JavaScript has no type argument, so it takes one inline cast where the ref holds fields:

```js
const r = ref(() => /** @type {{ el?: HTMLInputElement | null, timer?: number }} */ ({}));
```

A ref that only ever holds what its initializer shows needs neither: `ref(() => ({ count: 0 }))` is inferred.

## Limits

- **Some rules need running code to check.** A destructured name going stale inside an effect, effects being matched by
  call order, a second unkeyed `state`, and calling a hook outside a render are caught by development builds (or not at all), not by types.
- **An untyped helper erases types.** `const set = delta => Object.assign(app, delta)` accepts anything; type its
  parameter.
- **JavaScript destructured parameters are inferred as required**, so optional props need a JSDoc type.

The declarations are tested: on the real journal app with no annotations at all, 7 of 8 seeded authoring mistakes are
caught in plain JavaScript (a typo such as `statee` is an unknown name, a wrong field type on `state` is an error).
Besides that, [valid code](../../types-test/positive.tsx) must compile cleanly,
[about 50 deliberate mistakes](../../types-test/negative.tsx) must each be an error, and
[editor behavior](../../types-test/editor.js) (completions, hovers, errors) is checked at specific cursor positions. See
[Working on kyvo](../contributing.md).
