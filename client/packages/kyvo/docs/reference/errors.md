# Dev errors

Every error a development build throws, and its warnings: what causes each and how to fix it. Production builds remove these checks, and
the mistake then fails silently, as noted under each. Errors thrown while rendering are rethrown after the render
finishes: from `render()`, or for a scheduled render, as an uncaught error in the console.

## Left out of the build

```
kyvo: <what the app did>, but this build leaves out <SWITCH>, which that needs. ...
```

**Cause:** the build [leaves out parts of the core](../guides/setup.md#leaving-out-what-an-app-does-not-use), and the running code needs
one of them: nothing recorded it.
**Fix:** record again, so the part comes back. If only a test does this, make the test match what the app does.

## Skipped, but would have changed

```
<Component>: it was not rendered again, because its props and what it read from stores and state are the same, but it would now
show something else. ...
```

Only in a build that [skips components that have not changed](../guides/setup.md#skipping-components-that-have-not-changed), and once per component.

**Cause:** the component depends on something that is not a prop, a store or `state`: a variable outside it, the page, the
time, or a store value that is written but never read (`s.n++` to force a render). "Would now run an effect again" is the same, for an effect's deps.
**Fix:** take the value as a prop, or read it from a store. For data kept outside a store, read a number in a store that changes with it, and pass
the values on as props (the [spreadsheet](../../examples/spreadsheet/README.md) does). In production the screen stays old.

## Changing an element

```
TypeError: Cannot assign to read only property 'type' of object '#<Object>'
```

**Cause:** an element, its props or its style was changed after `h()` made it (`el.key = x`, `el.props.title = x`).
**Fix:** make a new element. In production the write is not stopped.

## Mutating a stored value

```
TypeError: Cannot add property 3, object is not extensible
TypeError: Cannot assign to read only property 'name' of object '#<Object>'
```

**Cause:** an object or array that a store or `state` holds was changed in place (`app.items.push(x)`,
`app.user.name = 'x'`, `app.items.sort()`). The wording is the browser's. In production, no render follows.
**Fix:** assign a new value: `app.items = [...app.items, x]`, `app.user = { ...app.user, name }`. The object you
passed in is frozen too, so a reference you kept to it throws as well.
**No error?** Code outside strict mode ignores the write silently: see [strict mode](../guides/setup.md#strict-mode).

## computed by a getter

```
"<name>" of a store or state is computed by a getter, so it cannot be assigned; assign what it is computed from
```

**Cause:** the store has `get <name>() { ... }` and no setter, and something assigned to it.
**Fix:** assign the fields the getter reads. In production the write is ignored or throws the browser's own error, depending on
[strict mode](../guides/setup.md#strict-mode); where it is ignored, a render follows and watchers are told of a change.

## render loop

```
render loop: "<key>" was written during render 25 times in a row
```

**Cause:** a component writes to a store while rendering, which schedules another render, which writes again. kyvo
stops after 25 and keeps working. Writes to `state`, from effects and from handlers never count.
**Fix:** compute the value instead, or move the write to an action, a handler or a `watch`. To keep local state in step
with props, [derive it](../concepts/state.md#state-from-props).

## watch: called during a render

```
watch: called during a render, which adds another listener every time; call it outside components
```

**Cause:** `watch` inside a component body adds a listener on every render, and there's no unsubscribe.
**Fix:** call it once, at module level. For work tied to a component, use `effect`.

## called outside a component render

```
state: called outside a component render
effect: called outside a component render
ref: called outside a component render
listen: called outside a component render
debounced: called outside a component render
```

**Cause:** `state`, `effect`, `ref`, `listen` or `debounced` was called when no component was rendering: in an event
handler, a timer, a promise callback, an effect, or at module level. They act on the component being rendered, so they
only work during its render (in the body, or in a helper or custom hook the body calls). Production has no check, and
the call fails with an unrelated error.
**Fix:** call it at the top of the component body. Keep the value in `state` or `ref` and use it from the callback.
To test a hook or helper on its own, use [`renderHook`](../guides/testing.md#testing-hooks-and-helpers).

## state: slot already used this render

```
state: slot already used this render (a second unkeyed state(), or the same key twice); pass a key
```

**Cause:** two `state` calls in one render without a key, or with the same key; the second would get the first's
state.
**Fix:** put all fields in one object, or give each extra slot a key: `state({ ... }, 'stats')`.

## ref: a second unkeyed ref() in one render

```
ref: a second unkeyed ref() in one render would share the first one's object; pass a key
```

**Cause:** two `ref` calls in one render without a key; both would get the same object.
**Fix:** put all the fields in one object, or give each extra ref a key: `ref(() => ({}), 'pending')`.

## ref: init must be, or make, an object

```
ref: init must be, or make, an object (a primitive or null would not be remembered between renders)
```

**Cause:** `ref(0)`, `ref(null)` or a function that returns a primitive, `null` or `undefined`. Only an object keeps
its identity from render to render, so the value could not be remembered. Production remembers nothing.
**Fix:** pass an object, or a function that makes one: `ref(() => ({ timer: 0 }))`. Fields of it may hold anything.

## effect: registered after the first render

```
effect: registered after the first render (a conditional effect or listen); register unconditionally
```

**Cause:** a render called more effects (`effect`, `listen` or `debounced`) than the first did, usually one inside
an `if`. Production ignores a late effect that has no `deps`; one with `deps` still runs.
**Fix:** call every effect at the top of the body. Put the condition inside the effect, or render a component only
while the work should run.

## effect: this render called fewer effects than the first

```
effect: this render called fewer effects than the first (a conditional effect, or an early return before one); call them unconditionally and in the same order
```

**Cause:** an early `return` or a condition skipped an effect, so later effects would get the wrong records.
**Fix:** move early returns below every effect.

## effect: the effect at this position isn't the one the first render registered

```
effect: the effect at this position is not the one the first render registered (a conditional effect, or two swapped); call them unconditionally and in the same order
```

**Cause:** the count matched, but two effects swapped places, or one conditional effect replaced another. kyvo compares
each effect's source text.
**Fix:** call effects unconditionally, in the same order.

## style: the browser doesn't know the property

```
style: the browser does not know the property backgroundColour
```

**Cause:** a `style` key the browser doesn't know, usually a typo. Production ignores it.
**Fix:** use the DOM's camelCase name (`backgroundColor`); custom properties start with `--`.

## style: the browser ignored

```
style: the browser ignored top: 40 (numbers need units: write "40px")
style: the browser ignored color: "nope"
```

**Cause:** the browser rejected a value, most often a number without a unit. Production ignores it.
**Fix:** give lengths units (`top: y + 'px'`).

## h(): ... was passed as a child

```
h(): Date was passed as a child of <p>; objects are not rendered. Pass a string, a number or an element.
```

**Cause:** an object `h` didn't build (a `Date`, a plain object, parsed JSON) used as a child. Production renders
nothing.
**Fix:** convert it to text (`{date.toLocaleDateString()}`), or render its fields.

## h(): a function was passed as a child

```
h(): a function was passed as a child of <div>; call it, or pass it as a prop.
```

**Cause:** a function among an element's children: `{renderRows}` instead of `{renderRows()}`, or `{Row}` instead of
`<Row />`. Production draws its source text. (A function child of a *component* is fine: a render prop.)
**Fix:** call it, or render it as a component.

## ... returned ...

```
List returned an array; return one element, a string, a number or null. kyvo has no fragments or array returns.
```

**Cause:** a component returned an array, `true` (from `return isOpen || <Closed />`), a function or a foreign object.
Production renders nothing.
**Fix:** wrap siblings in one element; return `null` for nothing.

## duplicate key

```
duplicate key "7" among one element's children; keys must be unique
```

**Cause:** two children of one element share a key, so one of them would be recreated on every render.
**Fix:** use each item's id; if an item appears twice on purpose, combine the id with something that tells the copies
apart.

## debounced: used twice with the key

```
debounced: used twice with the key "" in one component, so the second would take over the first; give each its own key
```

**Cause:** two `debounced` calls in one render with the same key, or both without one.
**Fix:** give each its own key: `debounced(save, 500, 'save')`.

## Ran again for nothing warning

```
Row: 50 or more of these ran again in one render though nothing in what they are given seems to have changed, because
"onSelect" is a new function on every render. Create the handler inside Row, or pass a shared function and an id.
```

Only in a build that [skips components that have not changed](../guides/setup.md#skipping-components-that-have-not-changed), and once per component. Nothing is wrong
on screen, but these components cannot be skipped.

**Cause:** a function, object or array made during the parent's render is passed as a prop. It holds the same as last time, but it is a new one.
**Fix:** see [giving rows a handler](../guides/performance.md#giving-rows-a-handler).
**Limits:** functions are compared by their source, so one that uses another value inside looks the same. It says nothing about fewer than 50, about a single slow
component, or about components with children, which are new on every render anyway.

## Stale prop warning

```
Room: an effect uses "onMessage" from an earlier render, but props.onMessage has changed since. Read props.onMessage inside the effect, or add it to the effect's deps.
Panel: a listen handler uses "onClose" from the first render, but props.onClose has changed since. Read props.onClose inside the handler.
```

A `console.warn`, not an error: the app keeps running.
**Cause:** a component destructures its props, and an effect or `listen` handler that hasn't re-run still holds a
value from the render that created it, while the prop has changed since. Each prop warns once per effect. Effects
inside `debounced`, timers and callbacks made outside an effect, and names that appear only in strings aren't checked;
nor is minified code. Production: silent.
**Fix:** read `props.x` inside it, or add the value to the effect's deps. See
[Stale props](../concepts/effects.md#stale-props).

## Stale state copy warning

```
Counter: an effect uses "count", a copy of s.count taken in an earlier render, and s.count has changed since. Read s.count inside the effect, or add it to the effect's deps.
Panel: a listen handler uses "open", a copy of s.open taken in an earlier render, and s.open has changed since. Read s.open inside the handler.
```

A `console.warn`. **Cause:** a component copies a value out of its `state` (`const { count } = s`, or `const { count } = state({...})`),
and an effect or `listen` handler that hasn't re-run still holds the copy from the render that created it, while the
state has changed since. Each name warns once per effect.
**Fix:** read `s.count` inside the effect, or add the value to the effect's deps.

It warns only when it can be sure the name is that copy, so it stays quiet in cases it cannot read: a `let` or `var`
destructure, a slot key that is not a string literal, a name the component declares a second time (a parameter, a callback's
argument, a pattern), a name the effect binds itself, and the same limits as the stale prop warning above (effects
inside `debounced`, timers outside an effect, destructures from a `store` declared elsewhere). A miss is silent, so the rule
still applies. Production: silent.

See also: [Rules and footguns](rules.md) · [`__DEV__`](../guides/setup.md#__dev__)
