# TypeScript

kyvo is plain JavaScript with hand-written declarations, `core.d.ts` and `helpers.d.ts`, next to the `.js` files.
TypeScript and editors such as VS Code pick them up automatically for relative imports. There is no build step, and they
add nothing to the bundle. They need TypeScript 5.1 or newer.

You do not have to convert anything. A plain JavaScript app opts in to checking per file with `// @ts-check`, or for the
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

- **Autocomplete for `ctx`, stores, helpers and JSX.** `ctx.` offers `state` and `effect`. Fields of local state and
  stores complete from their initial objects. `<input ` offers its real attributes and events. Handlers get a typed
  event (`e.currentTarget.value` on an input, `e.key` on `keydown`). `listen(ctx, window, '` completes window event
  names. Style objects complete CSS properties.
- **"Replace, don't mutate" at compile time.** Values read from a store are deeply `readonly`, so `app.items.push(x)`
  and `app.items[0].text = 'y'` are errors in the editor. Assigning a field (`app.items = [...app.items, x]`) and
  copying methods (`slice`, `map`, spread) are fine. This is the compile-time twin of the development build's freezing,
  and it also covers production.
- **Typos and wrong types:** `ctx.statee`, a misspelled state or store field, `app.dark = 'yes'` when `dark` is a
  boolean, an unknown tag or attribute, `value={5}` on an input, an event name that does not exist, and unitless style
  numbers (`top: 40` is an error; write `'40px'`).
- **Returning an array or `true` from a component** is a type error.
- **`watch` narrows by key:** in `watch(app, (key, next) => { if (key === 'dark') ... })`, `next` is a boolean inside the
  `if`.

## Typing components in JavaScript

In plain JavaScript, `(props, ctx) => ...` leaves both parameters as `any`, so nothing inside is checked. One JSDoc
comment per component fixes that:

```js
/** @param {{ items: readonly Item[], rowHeight: number }} props
 *  @param {import('./kyvo/core').Ctx} ctx */
export default function List({ items, rowHeight }, ctx) { ... }
```

Components that use neither `ctx` nor non-trivial props often need nothing.

In TypeScript:

```tsx
import { type Component, type WithChildren } from './kyvo/core';

const Card: Component<WithChildren<{ title: string }>> = (props, ctx) => (
  <section><h2>{props.title}</h2>{props.children}</section>
);
```

Declare `children` (or use `WithChildren`) only on components that take children.

## Things to set up once

```ts
// app-types.d.ts
import './kyvo/core';

declare module './kyvo/core' {
  interface Ctx { el?: HTMLElement | null; timer?: number }   // fields your components keep on ctx
}

declare global {
  const h: typeof import('./kyvo/core').h;   // the build adds `import { h }`; this tells TypeScript it is there
  namespace JSX { interface IntrinsicAttributes { path?: string } }   // props a parent consumes (a router's `path`)
}
```

`ctx` is open at runtime (any field may be added) but closed in the types, so declare the fields you keep on it.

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

## Limits

- **Some rules need running code to check.** A destructured name going stale inside an effect, effects being matched by
  call order, and a second unkeyed `ctx.state` are caught by development builds (or not at all), not by types.
- **An untyped helper erases types.** `const set = delta => Object.assign(app, delta)` accepts anything; type its
  parameter.
- **JavaScript destructured parameters are inferred as required**, so optional props need a JSDoc type.

The declarations are tested: a file of valid code must compile cleanly, about 50 deliberate mistakes must each be an
error, and editor behavior (completions, hovers, errors) is checked at specific cursor positions. See
[Working on kyvo](../contributing.md).
