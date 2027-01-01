# Not included

kyvo leaves these out on purpose. The guiding rule is to solve problems real apps have, and to add a feature only when
someone would notice its absence on a realistic screen.

| Not included | Instead |
|---|---|
| Fragments and array returns | Wrap siblings in one element. |
| Context | Import a store. Every component sees current values without subscribing. |
| `memo`, `shouldUpdate`, selectors | Virtualize long lists. `memo` was built, measured and removed; [the recipe](../design/memo.md) puts it back. A build option [skips unchanged components](../guides/performance.md#skipping-what-has-not-changed) for you. |
| Subscriptions, read tracking, signals | Not needed: everything re-renders. See [How kyvo works](../concepts/how-kyvo-works.md). |
| Deep reactivity | Replace values; development builds freeze them so in-place changes throw. |
| Portals | Render a modal at the end of the app's root element and position it with CSS. |
| Error boundaries | A component that throws keeps its last output; the error is rethrown after the render. |
| Suspense | [`lazy`](helpers.md#lazy) with a `Loading` component; data loading in [effects](../concepts/effects.md#fetching-data). |
| Server rendering and hydration | None. kyvo renders in the browser. |
| Synthetic events | The browser's own events. |
| `className` and `htmlFor` aliases | Write `class` and `for`. |
| Object refs (`createRef`, `useRef`) | Callback refs; keep the element in a [`ref`](core.md#refinit-key) object. |
| `dangerouslySetInnerHTML` | Set `innerHTML` yourself in a ref, for HTML you trust. |
| An unsubscribe for `watch` | Call `watch` once per store, at module level. |
| An exported `update()` to force a render | Write to a store, or call `render()`. |
| Automatic units on numeric styles | Write `'40px'`. |
| Developer tools, a lint plugin | Development builds throw with a named cause for the mistakes they can detect. |
| A router | About 40 lines of app code; see `examples/splitting/src/router.js` and the gallery's mail reader. |
| A virtual list | A short component; see [Performance](../guides/performance.md#virtualizing-a-list). |

Some of these could be added later at no cost to apps that don't use them. [Opt-in features](../design/opt-in-features.md)
describes how, and which ones fit.
