# Dev errors

Every error a development build throws, what causes it, and how to fix it. Production builds (`__DEV__` false) remove
every one of these checks: the mistake then fails silently, as described under each.

Errors thrown while rendering a component are rethrown after the render finishes: from `render()`, or for a scheduled
render, as an uncaught error in the console.

## Mutating a stored value

```
TypeError: Cannot add property 3, object is not extensible
TypeError: Cannot assign to read only property 'name' of object '#<Object>'
```

(The exact wording is the browser's.)

**Cause.** Code changed an object or array in place after it was assigned to a store or to `ctx.state`:
`app.items.push(x)`, `app.user.name = 'x'`, `app.items.sort()`. Development builds freeze assigned values so the
mistake surfaces here. In production, the change happens but no render is scheduled, so the screen goes stale.

**Fix.** Build a new value and assign it: `app.items = [...app.items, x]`, `app.user = { ...app.user, name }`,
`app.items = [...app.items].sort()`. Note that the object you assigned is frozen too, so code that kept a reference and
changes it later also throws.

## `render loop`

```
render loop: "<key>" was written during render 25 times in a row
```

**Cause.** A component writes to a store while rendering, and that write schedules another render, which writes again.
After 25 consecutive renders each caused by such a write, kyvo throws, naming the last key written. Scheduling is reset
afterwards, so the app keeps working. Writes to `ctx.state` never count, and writes from effects and handlers do not
count either.

**Fix.** Do not write to stores in a component body. Compute the value instead (derived data), or move the write into
an action, a handler or a `watch`. To keep local state in step with props, use
[derive local state from props](../concepts/state.md#derive-local-state-from-props), which writes `ctx.state` and is
allowed.

## `watch: called during a render`

```
watch: called during a render, which adds another listener every time; call it outside components
```

**Cause.** `watch` was called inside a component body. Every render would add another listener, and there is no
unsubscribe.

**Fix.** Call `watch` once, at module level, next to the store. For work tied to a component's lifetime, use
`ctx.effect`. (Calling `watch` inside a `ctx.state` initializer function is allowed: it runs once.)

## `ctx.state: slot already used this render`

```
ctx.state: slot already used this render (a second unkeyed ctx.state(), or the same key twice); pass a key
```

**Cause.** A component called `ctx.state` twice in one render without a key, or twice with the same key. The second
call would return the first one's state and ignore its own `init`.

**Fix.** Put all fields in one object (`ctx.state({ open: false, draft: '' })`), or give each extra slot its own key
(`ctx.state({ ... }, 'stats')`).

## `ctx.effect: registered after the first render`

```
ctx.effect: registered after the first render (a conditional ctx.effect or listen); register unconditionally
```

**Cause.** A render called more effects (`ctx.effect`, `listen` or `debounced`) than the component's first successful
render did, usually because one is inside an `if` that was false the first time. Calling `ctx.effect` outside a render
(from a handler or a timer) causes it too. Effects are matched by position, so an extra one would be matched to the
wrong record. In production, a late effect without `deps` is ignored.

**Fix.** Call every effect unconditionally at the top of the body. Put the condition inside the effect, or render a
separate component only while the work should run.

## `ctx.effect: this render called fewer effects than the first`

```
ctx.effect: this render called fewer effects than the first (a conditional ctx.effect, or an early return before one); call them unconditionally and in the same order
```

**Cause.** A render skipped an effect the first render called: an early `return` before it, or a condition. Later
effects would shift onto the wrong records: the wrong cleanup, spurious reruns.

**Fix.** Move early returns below every effect, and call effects unconditionally.

## `ctx.effect: the effect at this position is not the one the first render registered`

```
ctx.effect: the effect at this position is not the one the first render registered (a conditional ctx.effect, or two swapped); call them unconditionally and in the same order
```

**Cause.** The number of effects matched, but the code at one position differs from the first render's: two effects
swapped places, or one conditional effect replaced another. kyvo compares the effect function's source text.

**Fix.** Call effects in the same order every render, unconditionally.

## `style: the browser does not know the property`

```
style: the browser does not know the property backgroundColour
```

**Cause.** A key in a `style` object is not a CSS property this browser knows: usually a typo. In production the value
is silently ignored.

**Fix.** Use the DOM's camelCase name (`backgroundColor`). For custom properties, start the name with `--`.

## `style: the browser ignored`

```
style: the browser ignored top: 40 (numbers need units: write "40px")
style: the browser ignored color: "nope"
```

**Cause.** The browser rejected a `style` value: most often a number where a length is needed, or an invalid value. In
production the value is silently ignored.

**Fix.** Give lengths units (`top: y + 'px'`) and check the value.

## `h(): ... was passed as a child`

```
h(): Date was passed as a child of <p>; objects are not rendered. Pass a string, a number or an element.
h(): Object was passed as a child of Card; objects are not rendered. Pass a string, a number or an element.
```

**Cause.** An object that `h` did not build (a `Date`, a plain object, parsed JSON, a `Map`) was used as a child. In
production it renders nothing.

**Fix.** Convert it to text (`{date.toLocaleDateString()}`, `{JSON.stringify(data)}`), or render its fields.

## `h(): a function was passed as a child`

```
h(): a function was passed as a child of <div>; call it, or pass it as a prop.
```

**Cause.** A function was placed among an element's children, usually a forgotten call (`{renderRows}` instead of
`{renderRows()}`) or a component written as `{Row}` instead of `<Row />`. In production it is drawn as its source text.
(A function child of a *component* is allowed, for render props.)

**Fix.** Call it, or render it as a component.

## `... returned ...`

```
List returned an array; return one element, a string, a number or null. kyvo has no fragments or array returns.
Toggle returned true; ...
Row returned an object that h() did not build; ...
```

**Cause.** A component returned something that is not one element, a string, a number or nothing. Common cases: an
array (kyvo has no fragments), and `true` from an expression like `return isOpen || <Closed />`. In production it
renders nothing.

**Fix.** Wrap siblings in one element; return `null` for nothing.

## `duplicate key`

```
duplicate key "7" among one element's children; keys must be unique
```

**Cause.** Two children of one element have the same key. Only one can be matched to a previous node; the other would
be recreated on every render, losing its state.

**Fix.** Make keys unique among siblings, typically by using the item's id. If the same item appears twice on purpose,
combine the id with something that tells the copies apart.

## `debounced: used twice with the key`

```
debounced: used twice with the key "" in one component, so the second would take over the first; give each its own key
```

**Cause.** A component called `debounced` twice in one render with the same key (or twice without one). The second
would take over the first's timer.

**Fix.** Give each use its own key: `debounced(ctx, save, 500, 'save')`, `debounced(ctx, search, 200, 'search')`.

See also: [Rules and footguns](rules.md) · [Builds and size](build.md)
