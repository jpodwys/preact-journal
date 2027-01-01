# Rules and footguns

Every rule kyvo asks you to follow, what happens if you break it, and whether anything tells you.

| Rule | If you break it | Caught? |
|---|---|---|
| [Replace store values](../concepts/state.md#replace-dont-mutate); never change them in place | The change isn't detected, so nothing re-renders | Development: values are deep-frozen, so the change throws a `TypeError` at the line. Types: store reads are `readonly`. Production: silent |
| In long-lived callbacks (effects, timers, listeners, promise callbacks), [read `props.x`](../concepts/effects.md#stale-props), not destructured names | The callback acts on the value from the render that created it, possibly forever | Effects and `listen` handlers: development [warns](errors.md#stale-prop-warning) once the prop changes. Elsewhere: no |
| In effects, timers and listeners, read `s.x` from `state`; don't use a name copied out with `const { x } = s` | The callback acts on that render's copy, possibly forever | Effects and `listen` handlers, common cases: development [warns](errors.md#stale-state-copy-warning). Elsewhere: no |
| [Call `effect`, `listen` and `debounced` unconditionally](../concepts/effects.md#effect-order), in the same order, before any early return | A skipped or extra call shifts the others onto the wrong effect: wrong cleanup, spurious reruns | Development: throws when a render calls a different number than the first, or swaps two |
| Put in an effect's `deps` [every value that should restart the work](../concepts/effects.md#dependencies) (or key the component by it) | The effect keeps working with the old value, for example the old id | No |
| Don't put values in `deps` that should not restart the work | Needless restarts: a socket reconnects on every render | No |
| One unkeyed `state` and one unkeyed `ref` per component; extra slots need a key | The second call would share the first's slot or object | Development: throws |
| Call `state`, `effect` and `ref` only [during a render](errors.md#called-outside-a-component-render) | There is no component for them to belong to | Development: throws. Types: no. Production: fails with an unrelated error |
| [In a handler, recompute derived values](../concepts/state.md#reading-in-handlers); don't use one computed during render | It can be a keystroke behind: an `input`, `change`, `blur` or pointer event can arrive before the next frame | No |
| Give list items [stable, unique keys](../guides/lists-and-keys.md#stable-keys) | State, focus and effects move to the wrong row when the list changes | Duplicates: development throws. Unstable or missing keys: no |
| [Key unkeyed siblings of a list](../guides/lists-and-keys.md#mixed-children), or wrap the list in its own element | A sibling after a list that changes length loses its state | No |
| A component returns one element, a string, a number or nothing | It renders nothing | Development: throws, naming the component and what it returned |
| Children are elements, strings and numbers | An object child is dropped; a function child of an element is drawn as its source text | Development: throws |
| [Numeric style values need units](../guides/elements.md#styles) | The browser ignores `top: 40` | Development: throws, naming the property |
| Call `watch` once, outside components | A listener is added on every render | Development: throws |
| Don't write to a store while rendering (other than a component's own `state`) | Each render schedules another: a render loop | Development: throws after 25 in a row |
| [Don't spread data you don't control](../guides/elements.md#props) onto elements | It can set `href`, `style` and other props | No (`innerHTML` is always ignored) |
| A child that [`Exit`](helpers.md#exit) animates out must be drawable from its last props | It renders with data that's gone | No |
| [After an `await` in an action](../concepts/state.md#actions), read the store again | You act on state that has since changed | No |

The silent ones are the ones to learn: stale destructured names outside effects, missing restart values, values computed during render
used in handlers, and unstable keys.

See also: [Dev errors](errors.md)
