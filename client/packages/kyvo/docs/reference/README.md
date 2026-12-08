# API reference

The reference describes what kyvo does exactly, including edge cases. Every behavior here is a contract that kyvo's own
tests check. For how to use each part, start with the [guides](../README.md#all-pages).

```js
import { render, store, watch } from './kyvo/core.js';
import { listen, debounced, lazy, Exit } from './kyvo/helpers.js';
```

## Core (`core.js`)

| Export | Signature | Summary |
|---|---|---|
| [`render`](render.md) | `render(vnode, host)` | Mounts or updates a tree in `host`, and makes it the root that state changes re-render. |
| [`store`](store.md) | `store(obj)` | A shallow proxy over `obj`: a changed assignment schedules a render. |
| [`watch`](watch.md) | `watch(store, (key, next, prev) => {})` | Calls a function synchronously after every changed write to a store. |

Every component also receives a `ctx` ([Components and `ctx`](components.md)) with two methods:

| Method | Signature | Summary |
|---|---|---|
| [`ctx.state`](ctx-state.md) | `ctx.state(init, key?)` | A store owned by the component instance. |
| [`ctx.effect`](ctx-effect.md) | `ctx.effect(fn, deps?)` | Runs `fn` after the commit, once or whenever `deps` change; its returned cleanup runs before the next run and on unmount. |

How elements, attributes, events, styles, refs, keys and the diff behave: [Elements and the diff](elements.md).
What JSX compiles to, which you never call yourself: [`h`](h.md).

## Helpers (`helpers.js`)

Plain functions built on the core. Each is removed from a bundle that does not import it.

| Export | Signature | Summary |
|---|---|---|
| [`listen`](listen.md) | `listen(ctx, target, event, fn, opts?)` | Adds an event listener while the component is mounted. |
| [`debounced`](debounced.md) | `debounced(ctx, fn, ms, key?)` | A stable, debounced trigger whose pending call is never lost. |
| [`lazy`](lazy.md) | `lazy(load, Loading?, Failed?)` | A component whose code is loaded on first render. |
| [`Exit`](exit.md) | `<Exit tag? ...>{children}</Exit>` | A wrapper that keeps removed keyed children until their exit animation finishes. |

## Rules, errors and builds

- [Rules and footguns](rules.md): the rules, what happens if you break each one, and whether it is caught.
- [Dev errors](errors.md): every development-build error message, its cause and its fix.
- [Builds and size](build.md): `__DEV__`, `mangleProps`, what development builds add, and measured sizes.
- [Not included](not-included.md): what kyvo leaves out on purpose.

## Types

`core.js` also exports `h`, the JSX factory. `core.d.ts` and `helpers.d.ts` also export these types: `VNode`, `Child`, `Children`, `Result`, `Component<P>`,
`WithChildren<P>`, `Ctx`, `Store<T>`, `DeepReadonly<T>`, `Key`, `Ref<T>`, `StyleObject`, and (from helpers)
`LazyFailure`. See [TypeScript](../guides/typescript.md).
