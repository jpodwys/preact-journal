# kyvo

> **The documentation has moved to [`docs/`](docs/README.md):** a tutorial, guides and the API reference. It is also
> published as a website, [jpodwys.github.io/preact-journal](https://jpodwys.github.io/preact-journal/). This README is the older single-page reference and will be
> retired.

A tiny UI framework (from 1.1 KB brotli, and 1.9 KB for the whole core; see [Size](#size)) built on one idea: **brute force**. Any
write to a store schedules one re-render of the whole tree from the root on the next animation frame (or before the next
click, Enter or submit, if that comes first), and a small keyed
vdom diff keeps that cheap. There are no subscriptions, no context, no per-component scheduling and no `memo`, because
nothing you display needs to know *what* changed. The one thing you do say is when work must restart:
[`effect`](#effectfn-deps).

```jsx
import { h, render, store, state } from './ui/core';

const app = store({ count: 0 });                      // global state: a plain object

const Counter = props => {
  const s = state({ clicks: 0 });                     // local state: also a plain object
  return (
    <button onclick={() => { app.count++; s.clicks++; }}>
      {props.label}: {app.count} total, {s.clicks} from here
    </button>
  );
};

render(<Counter label="Clicks" />, document.body);
```

Coming from React? Read [DIFFERENCES-FROM-REACT.md](DIFFERENCES-FROM-REACT.md) first.

[SPEC.md](SPEC.md) is the normative contract (every edge case); this README is the guide. For a worked
example see the journal app in `client/`, and for a second, different app see `examples/tasks/`.

## Contents

[Performance](#performance) · [Setup](#setup) · [Mental model](#mental-model) · [API](#api) · [Patterns](#patterns) · [Rules and footguns](#rules-and-footguns) ·
[Dev vs production](#dev-vs-production) · [Types](#types) · [Testing](#testing) · [Not included](#not-included) · [Repository and tests](#repository-and-tests) · [Credits](#credits)

## Performance

**Fast enough for real screens, and no more machinery than that takes.** kyvo re-renders everything and asks you to learn
nothing about it: no `memo`, selectors or subscriptions. On a phone it scrolls a 10,000-item list and a million-cell
spreadsheet at 60 fps. The work that matters is the ordinary kind you should follow regardless of which framework you
select:

- **Virtualize long lists.** What costs is what is rendered, not how much data there is.
- **Batch fast data** (write it every 100 ms, not per message) and **debounce typing**.
- Watch your own work on large data. Sorting or totalling everything on each update often runs out before rendering does.

A performance feature earns its place in kyvo only if someone using a realistic screen would notice it.

### What the examples prove

We load-tested kyvo to find where it breaks, on an M4 Mac mini and a Pixel 9.

| Example | What it proves |
|---|---|
| [`dashboard`](examples/dashboard/README.md), app screen | An everyday mobile screen has room to spare: a virtualized list of 10,000 items scrolls and swipes at 60 fps, about 2 ms a render on the phone. |
| [`dashboard`](examples/dashboard/README.md), live data | Heavy live data holds up: a 5,000-symbol dashboard stays at about 60 fps on the phone and a 25,000-symbol one on the computer. The phone took 210,000 store writes a second. |
| [`spreadsheet`](examples/spreadsheet/README.md) | Demanding interactive UI works: 1,000,000 cells with 40,000 formulas scroll at 60 fps on the phone, and an edit that changes 10,000 cells is on screen in about 20 ms. Plain app code does the memoizing. |
| [`splitting`](examples/splitting/README.md) | Apps can grow without loading everything up front: routes and their state load on demand, checked in a real browser. |
| [`gallery`](examples/gallery/README.md) | The small API covers a wide range: 32 scenarios, from a first component to small apps, each with its source. |
| [`todomvc`](examples/todomvc/README.md) | A familiar yardstick: the standard TodoMVC app with its official stylesheets. |
| [`tasks`](examples/tasks/README.md) | The fiddly parts behave: row state through reorders, timers, debounced search, dialogs and cancelled fetches. |

The journal app in `client/` is a whole app built on it.

### Where it stops

Without virtualization, a few hundred live rows (240 with a sparkline, 560 of plain text) still render within a frame on
the phone, and about a thousand or more on the computer. Our largest dashboard, 25,000 symbols with hundreds of extra
rows, tiles and charts, held 60 fps on the computer but dropped to 37 on the phone. If a screen must keep thousands of
elements mounted and update them often, frameworks with memoization or fine-grained updates go much further.

## Setup

The framework is two plain ES modules, `core.js` and `helpers.js` in this folder (copy them into your
tree; `testing.js` is only for tests). JSX needs the `h` factory in scope and no fragment support (see [Not included](#not-included)).

esbuild:

```js
esbuild.build({
  entryPoints: ['src/index.js'], bundle: true, minify: true, outfile: 'dist/bundle.js',
  loader: { '.js': 'jsx' }, jsx: 'transform', jsxFactory: 'h',
  define: { __DEV__: 'false' },   // production: strips every dev-only check (see below)
});
```

Leave `__DEV__` undefined while developing and tests run with all dev checks on. Build those in strict mode
(`banner: { js: '"use strict";' }` for `iife` output), or an in-place change to a stored value is ignored instead of throwing. Every dev check is guarded by
`typeof __DEV__ === 'undefined' || __DEV__`.

### Size

`node test/size.js` (from this folder) bundles with esbuild, minified, `__DEV__` false, and prints brotli q11 bytes. Core alone
(`h`, `render`, `store`, `watch`, `state`, `effect`, and `ref`, about 15 B more) is 1.9 KB, a little less when `_`-prefixed internal fields are mangled with esbuild's
`mangleProps: /^_/`; with every helper (`classes`, `listen`, `debounced`, `lazy`, `Exit`) it is 2.7 KB mangled.
`Exit` is the largest helper, about 500 B, and `lazy` about 150 B; each costs nothing in a bundle that does not import it, and neither do `state`, `effect` and `ref`, which tree-shake individually (an app that only uses stores leaves them out: about 155 B less). These are the library's own sizes; an app's build may shave a little more.

A production build can also [leave out the parts of the core](docs/guides/setup.md#leaving-out-what-an-app-does-not-use) that none of
your tests needed. It is only as reliable as your tests are thorough. This is how
much of kyvo a small app then ships, and how much of the whole core (1,902 B, measured the same way) that leaves out:

| App | kyvo you ship | Left out of the core |
|---|---:|---:|
| A static `<h1>` | 1,130 B | 772 B |
| A counter with `store` | **1,202 B** | 700 B |
| A counter with `state` | 1,232 B | 670 B |
| `store`, `state`, `effect` and `ref` together | 1,333 B | 569 B |

Without the recording step, tree shaking alone gets these apps to between 1.5 and 1.9 KB.

## Mental model

1. **State lives in plain objects.** `store(obj)` and `state(obj)` return a proxy over `obj`. Read it as normal;
   assign a field to change it.
2. **A changed assignment schedules one render.** Assigning a value that is not `Object.is`-equal to the current
   one marks the app dirty; the first write in a tick requests an animation frame, later writes share it.
   Assigning an equal value does nothing.
3. **A render re-runs everything.** From the root, every component function runs again (reading whatever stores it
   likes) and a keyed diff updates only the DOM that actually changed.
4. **Components are re-run, so they are plain functions.** `props => vnode`. Anything that must survive a
   render lives in `state`, a store, or a `ref`.

**Where does it go?**

| You have | Put it in | A write |
|---|---|---|
| Data many components read (the signed-in user, the entries) | a `store()` you import | schedules a render |
| Data one component owns (an open flag, a draft) | `state({...})` | schedules a render |
| A value one component must keep but nobody displays (a timer id, an element, a socket) | a [`ref`](#refinit-key) (`const r = ref(() => ({}))`, then `r.timer = id`) | does nothing |
| Work that starts with a component or must restart when a value changes | `effect` | n/a |
| Something computed from state | a plain function of the store, called in the component | n/a |

Consequences worth internalizing: reads need no subscription (any component can read any store by importing it);
writes are synchronous but rendering never is (a write does not change the DOM until the next frame, or the next click, Enter or submit); and
renders are cheap because the diff touches only what changed, but they are not free (see [Performance](#performance)).

## API

### `h(type, props, ...children)`

The JSX factory. Returns `{ type, props: { ...props, children }, key }`. `children` is flattened;
`null`, `undefined`, `true` and `false` become `''` (an empty text node), so `{cond && <X/>}` holds its position and the
siblings after it are left alone. `0` is kept. A component that reads its children's props has to skip those slots, and
should skip rather than filter them out, or the later children shift: `props.children.map(c => c && <li>{c}</li>)`.

### `render(vnode, hostElement)`

Mounts `vnode` into `hostElement`, or diffs it against what is there on later calls. It also records
`(vnode, hostElement)` as **the root** that store writes re-render, so call it once for your app. Existing
children of the host that the framework did not create are left alone (the app renders into `document.body`).
`render(null, host)` unmounts everything, running cleanups. It is synchronous, which is also how tests force a
render.

### `store(obj)`

Returns a proxy over `obj`. Shallow: only direct assignments are detected. Reads return the stored value itself
(never a wrapper), so values are safe to hand to IndexedDB, `structuredClone`, or `===` comparisons.

```js
export const app = store({ view: '/', entries: [] });
app.view = '/search';                          // schedules a render
app.entries = [...app.entries, entry];         // replace values, never mutate them
app.entries.push(entry);                       // NOT detected (and throws in dev: values are frozen)
Object.assign(app, { view: '/', filter: '' }); // each key goes through the proxy; still one render
```

### `watch(store, (key, next, prev) => {})`

Calls the function synchronously after every changed write, with the store already holding the new value.
Use it for derived state, persistence, and side effects that should happen on every write no matter who made it:

```js
watch(app, (key, next) => {
  if (key === 'entries') idbSet('entries_' + app.userId, next);
  if (key === 'dark') document.body.classList.toggle('dark', next);
});
```

A listener may write to the store; the loop ends when a write is unchanged. There is no unsubscribe, so call `watch`
once, outside components: a development build throws if it is called during a render.

### Components

```jsx
const Entry = ({ entry, onSave }) => <div>...</div>;
```

A component is a function `props => vnode`. It runs again on every render, so it must be cheap and free of
side effects other than reading. Return `null`/`false`/`undefined` for nothing. A component returns **one** vnode
(wrap siblings in an element). Returning anything else (an array, `true`, a function, a plain object) is a mistake: a development
build throws and names it, and production renders nothing.

- **`props`** is one **live** object per instance: the framework copies the incoming props into the same object on
  every render and deletes keys that disappeared. So a callback that outlives a render (a timer, a listener)
  can read `props.x` and always sees the current value. Destructuring copies the value, so a destructured name
  inside such a callback is a stale snapshot (see [Rules](#rules-and-footguns)). `children` and `key` are in `props`.

`state`, `effect` and `ref` (below) are plain functions you import and call in the body. They act on the component being
rendered, so they work from your own helper functions too, and only during a render: anywhere else a development build throws
(`state: called outside a component render`). They look like React's hooks but differ in ways that matter, listed in
[DIFFERENCES-FROM-REACT.md](DIFFERENCES-FROM-REACT.md). A custom hook is just a function that calls them:

```jsx
const useNavigation = onChange => {
  listen(window, 'popstate', () => onChange(location.pathname));
  effect(() => { onChange(location.pathname); });
};
```

### `state(init, key?)`

Returns a persistent per-instance store (same rules as `store`, including frozen assigned values in dev). `init` is an object, or a
function returning one. It is used on the first call only; later renders get the same store and ignore `init`. Pass a function when
building the initial value costs something (`state(() => ({ rows: parse(props.csv) }))`): the component re-runs on every render,
so a plain object would be built every time and then thrown away, where a function is called once.

```jsx
import { state } from './ui/core';

const s = state({ editing: false, draft: '' });
const stats = state({ added: 0 }, 'stats');   // a second, independent slot needs a key (string or Symbol)
```

Put all of a component's fields in one object. A second unkeyed call in the same render throws in dev. Slots are
found by key, not by call order, so conditional calls are fine. There is no setter: assign to a field, and reads are always current, so a long-lived callback sees the latest value. Writes schedule a render, except a write to a
component's own state *during its own render* (so the derive-from-props pattern costs no extra render).

### `effect(fn, deps?)`

Runs `fn` after a render commits and the DOM is attached. Use it for work that starts with a component or must restart when a
value changes: a timer, a socket, a subscription, a fetch.

```jsx
import { effect } from './ui/core';

effect(() => {                                      // once
  const t = setInterval(() => props.onTick(), 1000);
  return () => clearInterval(t);
});

effect(() => {                                      // again when the room or the user changes
  const socket = open(props.roomId);
  socket.on('message', m => props.onMessage(m));   // current without being listed
  return () => socket.close();
}, [props.roomId, app.userId]);
```

- **When it runs.** Once after the first render; with `deps`, also after any render in which a value in `deps` changed (`Object.is`;
  a different length counts as changed). A rerun happens right after the commit, in the same call as the render, so the DOM already
  shows the new values. The browser has not painted yet, so state an effect writes can show its old value for one frame: for state
  copied from props, use the [pattern below](#patterns) instead.
- **Cleanup.** A returned function runs before the next run and when the component unmounts (descendants unmount with their
  ancestors, parent first). Anything else it returns is ignored, so an `async` function is fine.
- **No `deps` means once**, like React's `useEffect(fn, [])`, not like React's `useEffect(fn)`, which runs after every render. There is no "after every render" form; do that work in the body.
- **`deps` says only when to restart.** `props.x` and store reads are always current, so a value you merely use does not belong in it;
  a value that should restart the work and is missing fails silently. `fn` closes over the render that ran it, so a destructured
  name is that render's value: read `props.x` in work that outlives a render. Dev builds warn when such a prop has changed
  and the effect did not re-run.
- **Order is identity.** Effects (`effect`, and `listen` and `debounced`, which are built on it) are matched by their position
  among the component's calls, so call them unconditionally and in the same order on every render: never inside an `if`, never after an
  early return. Dev builds throw when a render calls a different number of them than the first render did, or when the effect at a
  position has different code than the one the first render put there (a swap). Production ignores a late call without `deps`.
- **Errors.** An exception in one effect or cleanup does not stop the others; the first is rethrown after the render. A component
  that throws while rendering keeps what it showed before (nothing, if it is new), its effects from that render do not run (they run
  after its next good render), and the error is thrown afterwards.
- **After each commit** every ref runs first, then every effect, each group in tree order (parent first). So an effect can use an
  element that a ref in the same component captured (`r.el`, below), and a parent's effect sees its children's refs already set.

### `ref(init, key?)`

Non-reactive per-instance storage. It returns the same object on every render: the one `init` is, or, when `init` is a function,
the one it makes the first time. Writing to it never renders. Use it for a value one component must keep but nobody displays: a
timer id, an element, a socket, a pending call.

```jsx
import { ref, effect } from './ui/core';

const r = ref(() => ({ timer: 0 }));   // the same object every render
r.timer = setTimeout(save, 500);       // writing never renders
```

- **It returns the object itself, not `{ current }`.** It is not React's `useRef`: any `ref` holds fields, not one value.
- **`init` must be, or make, an object.** A primitive or `null` would not be remembered between renders, so a dev build throws
  (`ref: init must be, or make, an object`). Pass a function when making it costs something: it is called once, where an object
  literal is built on every render and thrown away.
- **One unkeyed `ref` per component; extra ones take a key** (a string or Symbol). A second unkeyed one in a render throws in dev
  (`ref: a second unkeyed ref() in one render would share the first one's object; pass a key`). Helpers pass their own key.
- It is not the element `ref=` prop below; the two meet in one idiom, capturing an element for later:

```jsx
const r = ref(() => ({}));
effect(() => { r.input.focus(); });
return <input ref={el => { r.input = el; }} />;
```

### Refs

`ref={el => ...}` on an element. Called after commit (so the element is attached and `el.focus()` works) with the
element when it is created, and with `null` when it is removed. All refs of a commit run before any `effect`.
It does **not** run again on later renders, even though an inline arrow is a new function each time, so inline is fine:

```jsx
<input ref={el => { r.input = el; }} />              // once per element, `r` from `ref(...)` above
```

Swapping one ref function for another on the same element does nothing; give the element a new `key` to start over.
(A ref added to, or taken off, an element that is already there does run.)

On a *component*, `ref` is an ordinary prop (the framework never calls it), so forwarding is free:
`const Field = props => <input ref={props.ref} />`.

### Attributes, events and styles

- Names matching `on*` are events (lowercased, so `onclick` and `onClick` both work); a changed handler is replaced,
  never duplicated; `null` removes it.
- For other names, a DOM **property** is set when the element has one (`value`, `checked`, `disabled`, `href`, `id`, ...),
  otherwise an attribute (`class`, `aria-*`, `contenteditable`, SVG attributes). `null`/`false` removes the attribute.
- `innerHTML` and `outerHTML` are ignored, so data spread into props cannot create markup. To set HTML you trust, use a
  `ref`. Spreading untrusted data is still unsafe (it can choose `href`, `style` and any other prop): pass the fields
  you want by name. [SPREAD-SAFETY.md](SPREAD-SAFETY.md) has the gaps and a proposal.
- `style` is a string or an object. Object values are used as-is, so numbers need units (`top: '40px'`, not `top: 40`). A development build throws when the browser
  ignores a value (a missing unit, an invalid colour) or does not know a property name (a typo).
- SVG subtrees are created in the SVG namespace automatically.
- **Text and attributes are compared with the previous vnode, never the live DOM.** Text a user typed into a
  `contenteditable`, or a value typed into an input, is left alone by unrelated re-renders and replaced only when the
  vnode's own value changes.

### Keys

Children match by `key` (any string or number; `0` is a valid key, `1` and `'1'` are different keys). An unkeyed
child matches by position. Give list items stable keys. Position is counted after arrays are flattened, so a list that
grows or shrinks shifts the unkeyed siblings after it: key them, or wrap the list in its own element.

A changed `key` always replaces: the old instance's cleanups run and a new one starts. That holds for a list item, for a
component's own result (`return <Detail key={id}/>`) and for the root. A missing, `null` and `undefined` key are the same.

### `classes(...names)` (helpers)

Joins the class names that apply, skipping falsy values: `classes('row', selected && 'selected')`.

### `listen(target, event, fn, opts?)` (helpers)

Adds `fn` as a listener on mount and removes it on unmount (`opts` goes to both calls, e.g. `{ passive: true, capture: true }`).
Call it unconditionally at the top of the body. `fn` is the first render's closure: read `props.x`. Dev builds warn when
`fn` uses a destructured prop that has since changed.

### `lazy(load, Loading?, Failed?)` (helpers)

A component whose code is fetched the first time it renders. `load` returns a promise of the component, or of a module whose
default export it is, so a route's page is one line, and the bundler (esbuild `splitting: true`) turns the `import()` into its own file:

```jsx
const Stats = lazy(() => import('./pages/stats.js'), Loading, Failed);   // Loading and Failed are ordinary components
<Stats range="week" />                                                    // same props and children as the real page
```

It loads once however many instances there are. While loading it renders `Loading` (nothing if you pass none). If the load fails
it renders `Failed` with `{ error, retry }`; `retry()` tries again, and a failure is never retried on its own. `Stats.preload()`
starts the load early (on hover, say) and returns the promise. The type of a lazy component is exactly the type of the one it loads.
Costs about 150 B brotli in a bundle that uses it, nothing in one that does not.

### `debounced(fn, ms, key?)` (helpers)

Returns a stable trigger that debounces calls to the **latest** `fn`, passing it the most recent call's arguments.
The timer lives in a `ref` (non-reactive: firing it never renders by itself). A second use in one component passes a `key`.

```jsx
const search = debounced(e => setQuery(e.target.value), 100);
<input oninput={search} />
```

A second use with the same key in one render throws in a development build.

**A pending call is never lost:** if the component unmounts, it runs once, immediately, with the latest arguments. That is what
makes it safe for saves: an edit made just before navigating away still gets saved. Each `key` has its own timer and pending call
(a changing key works too), so give a save the id it belongs to and switching items can never replace another item's pending save:

```jsx
const save = debounced(saveEntry, 500, String(entry.id));   // one timer per entry
<div contenteditable oninput={e => save(e, entry)} />
```

### `Exit` (helpers)

A wrapper element that lets removed children animate out. Each child that should animate needs a key; it can be an element
or a component. When a keyed child disappears, `Exit` keeps it where it was, makes it `inert` (no clicks, focus or screen
reader) and sets `data-exit` on its element, so the stylesheet can animate it. Once the element's animations and transitions
have finished, it goes:

```jsx
<Exit tag="ul" class="toasts">{toasts.map(t => <Toast key={t.id} toast={t} />)}</Exit>
<Exit>{open && <section key="panel">...</section>}</Exit>
```
```css
.toasts [data-exit] { animation: slide-out .25s forwards }   /* or a transition: .toast[data-exit] { opacity: 0 } */
@media (prefers-reduced-motion: reduce) { [data-exit] { animation: none } }
```

- With no `[data-exit]` rule (or one turned off), a child goes on the next frame, so reduced motion needs nothing more.
- A key that comes back while leaving keeps its element and state; the exit is cancelled.
- A leaving child is drawn with its **last props**. A component that looks its item up in a store by id will find it gone:
  pass the data as props.
- `tag` is the wrapper element (default `div`); other props go to it. Nothing else may add nodes to it.
- An enter animation is plain CSS (an `animation` on the element, or `@starting-style`); `Exit` is only for leaving.
- A transition needs the element to have been drawn once before it leaves (one in the same frame as its creation just goes).

Costs about 500 B brotli in a bundle that uses it. See the gallery's "Exit animations" and the tasks example.

## Patterns

**Derive local state from props** (instead of an effect that copies props into state, or `getDerivedStateFromProps`): plain code in the body,
which costs no extra render. Use `effect` with deps for *work* that should restart when a prop changes (a fetch, a subscription), not for state.

```jsx
const s = state({ id: undefined, text: '' });
if (s.id !== props.entry.id) Object.assign(s, { id: props.entry.id, text: props.entry.text });
```

**Run work only while something exists**: render a small component only
while the work should run; its `effect` starts it and the cleanup stops it.

```jsx
{running && <Ticker onTick={tick} />}               // Ticker's effect sets the interval; its cleanup clears it
{modal && <Confirm id={modal.id} />}                // Confirm's `listen` exists only while the dialog is open
```

**Restart work when an id changes.** There are two ways, and they differ in what they keep.

```jsx
// 1. Restart only the work: the id goes in `deps`. State is kept, so old data stays up until the new data arrives.
effect(() => {
  let alive = true;
  api.notes(props.id).then(n => { if (alive) s.notes = n; });
  return () => { alive = false; };           // the cleanup runs first, so a late response is ignored
}, [props.id]);

// 2. Reset the whole component: key it by the id. A new key is a new instance, so state, effects and cleanups all start over.
<Detail key={task.id} id={task.id} />
```

Use the key when the component's state belongs to the id (the details of one task must not show another's notes for a moment),
and `deps` when it does not (a refresh that should keep the screen steady). Either way the old cleanup cancels stale work, which fixes
races for free. An effect with no `deps` keeps the first render's `id` in its closure, so without a key it silently shows the wrong
task. Nothing warns you.

**Actions are plain functions** that import the store and write to it. There is no `dispatch`, `fire` or context. Keep
side effects that must accompany *every* write (persistence, computed fields) in a `watch`, so no action can forget them.

```js
export function toggleFavorite({ id }) {
  app.entries = app.entries.map(e => e.id === id ? { ...e, favorited: !e.favorited } : e);
}
```

After an `await`, read the store again; never use a value captured before it.

**Derived data** is a function of the store (`const visible = () => app.entries.filter(...)`) computed in the
component. If it is expensive and read in many places, memoize the function on its inputs (the journal app's `viewEntries()` does) rather than storing
the result in a field: a stored derived field can be assigned, and then it is silently wrong until an input next changes.

**Code splitting** needs two things kyvo already has and one it deliberately leaves to the app.

- *Routes.* A router picks a component; it does not care whether that component is `lazy()`. Wrap each route's page in `lazy(() => import(...))`
  and the router is unchanged. See `examples/splitting/`.
- *State.* There is no store registry to register a lazily loaded feature with: a `store()` is just an object, and a write to any store schedules
  the one whole-tree render. So a feature's code creates its own store when it loads, and components read it. Two things are left to the app:
  hydrate the store when it is created (a `watch` attached later misses earlier writes), and give "sign out" a way to reach slices
  whose code never loaded in this session (their saved data is still in storage). The example's `slice()` does both in about ten lines.
- *Build.* One esbuild call with `splitting: true`, `format: 'esm'` and an `outdir`. `mangleProps` and `define: { __DEV__ }` stay consistent across chunks only
  because they come from that one build. Splitting is not free: every chunk is a request, a chunk imported by the entry adds a second round trip
  (use `<link rel="modulepreload">` for it), and an offline-capable app has to precache its chunks.

**Contenteditable and uncontrolled DOM**: keep a local `state` copy seeded when the item's id changes and render
that, so re-renders never touch the text the user is typing; key the editable element by the item's id.

**Another library's widget** (a map, a chart, an editor): render an element with no children, take it with a ref, create
the library in an `effect` with no `deps` and destroy it in the cleanup, and pass prop changes in with a second effect
that lists them in `deps`. kyvo compares its own renders, never the page, so it never looks inside that element.

```jsx
function Map(props) {
  const r = ref(() => ({}));
  effect(() => { r.map = createMap(r.el, { onMove: c => props.onMove(c) }); return () => r.map.destroy(); });
  effect(() => r.map.setCenter(props.center), [props.center]);   // refs run before effects, so r.el is set
  return <div class="map" ref={el => { r.el = el; }} />;
}
```

Nodes a library adds beside kyvo's own children stay too, and an element it moves elsewhere (a tooltip to `body`) stays
there and is still updated. What is not left alone: when kyvo's own `class` on the element changes it sets the whole
attribute, so classes the library added go, and so does a `style` string (a `style` object writes only the keys it
names). The gallery's "Another library" scenario runs this.

## Rules and footguns

| Rule | If you break it | Caught? |
|---|---|---|
| Replace store values; never mutate them in place | The change is not detected, so nothing re-renders | Dev: values are deep-frozen, so it throws a `TypeError` at the line. Production: silent |
| In long-lived callbacks (effects, timers, listeners) read `props.x`, not destructured names | You act on the value from the render that ran it, possibly forever | Dev: warns once per prop when an effect that did not re-run, or a `listen` handler, uses a destructured prop that has since changed (names written in its own source only). Timers and other callbacks are not checked |
| In long-lived callbacks (effects, timers, listeners) read `s.x` from `state`, not a name copied out with `const { x } = s` | You act on the value from the render that ran it, possibly forever | Dev: warns once per name when an effect that did not re-run, or a `listen` handler, uses a name copied from `state` that has since changed. It warns only when it can be sure: a `const` destructure in the component, a name nothing else in the component binds, and a name the effect does not bind itself. Otherwise silent. Production: silent |
| `effect`/`listen`/`debounced` are matched by call order; do not call them conditionally or after an early return | A late or skipped call shifts the others onto the wrong effect: wrong cleanup, spurious reruns | Dev: throws when a render calls a different number than the first did, or when the effect at a position has different code than on the first render |
| One unkeyed `state` and one unkeyed `ref` per component; extra slots need a key | The second call throws | Dev only |
| Call `state`, `effect`, `ref`, `listen` and `debounced` only while a component renders | There is no component for them to belong to | Dev: throws `called outside a component render`. Production: undefined behaviour |
| Give work that depends on a value that value in `deps` (or key the component by it) | An effect with no `deps` keeps the first render's value: it shows the old id | No |
| In a handler, recompute from state; do not use a value computed during render | It can be a keystroke behind: an `input`, `change`, `blur` or pointer event can arrive before the next frame. Make it a function (`const errors = () => check(s)`) and call it where needed | No |
| Numeric style values need units | The browser ignores `top: 40` | Dev: throws, naming the property (and any value the browser ignores, or a name it does not know) |
| A component returns one element, a string, a number or null; no fragments | It renders nothing | Dev: throws, naming what it returned (an array, `true`, a function, a plain object) |
| Children are strings, numbers and elements, not objects | An object or `Date` child is dropped; a function child of an element is drawn as its source | Dev: throws, naming it (a function child of a *component* is allowed: render props) |

## Dev vs production

Define `__DEV__` as `false` for production and these are removed from the bundle entirely: deep-freezing of
assigned store values, the duplicate-slot, outside-a-render and effect-order checks, the stale-destructured-prop warning, the duplicate-key check, the checks on what a component returns and what may be a child, the style check and the render-loop guard. The
**render-loop guard**, for example: if 25 consecutive renders were each caused by a store write made *during* a render, the next
one throws `render loop: "<key>" was written during render 25 times in a row`, naming the key. A component writing its own
`state` during its own render never counts.

Specs that assert a dev-only behavior should skip themselves in a production-shaped bundle (see `devOnly` in
`test/mount.js` at the repo root).

## Types

`core.d.ts` and `helpers.d.ts` sit next to the JS files, so TypeScript and editors (VS Code etc.) pick them up automatically
for relative imports, with no build step and zero bytes added to the bundle (they are never bundled). They need TypeScript
5.1 or newer. You do not have to convert anything: the app can stay plain JS and opt in with `// @ts-check` per file or
`"checkJs": true` in a `tsconfig.json` (`"allowJs": true, "jsx": "react", "jsxFactory": "h", "noEmit": true`).

What they give you while authoring:

- **Autocomplete and checking for `state`, `effect`, `ref`, stores, helpers and JSX.** The imports are typed, so a plain-JS
  component needs no annotation; local state and store
  fields complete from their initial objects; `<input ` offers its real attributes and `oninput`/`onInput`; event
  handlers get a typed event (`e.currentTarget.value` on an input, `e.key` on `keydown`); `listen(window, '` completes
  window event names; style objects complete CSS properties.
- **The "replace, don't mutate" rule at compile time.** Store reads are deeply `readonly`, so `app.entries.push(x)` and
  `app.entries[0].text = 'y'` are type errors in the editor (the dev-mode freeze catches them only at runtime and production not at all).
  Top-level assignment (`app.entries = [...app.entries, x]`) and copying methods (`slice`, `map`, spread) still type-check.
- **Typos and wrong types:** a hook typo (`statee` is an unknown name), `s.edting`, a misspelled store field, `app.dark = 'yes'`, an unknown tag or
  attribute, `value={5}`, an event name that does not exist, and numeric styles (`top: 40` is an error: write `'40px'`).
- **Returning an array or `true` from a component** is a type error (a development build also throws at runtime; production renders nothing).
- **`watch` narrows by key:** `watch(app, (key, next) => { if (key === 'dark') next /* boolean */ })`.

Things you set up once:

```ts
// app-types.d.ts
import './ui/core';
declare global {
  namespace JSX { interface IntrinsicAttributes { path?: string } }   // props a parent consumes (Router's `path`)
}
```

There is no `Ctx` interface to augment and no per-component annotation: `state`, `effect` and `ref` are typed exports, so
plain JS gets types from the import alone. A `ref` that holds fields takes a type argument, or in plain JS one inline cast:

```ts
const r = ref<{ el?: HTMLElement | null }>(() => ({}));
```
```js
const r = ref(() => /** @type {{ el?: HTMLElement | null }} */ ({}));
```

Calling a hook outside a render is not caught by types (it is a development-build error at runtime). `Component<P>` is
`(props: P) => Result`.

Because store reads are `readonly`, data you pass down through props must be declared `readonly Entry[]`, not `Entry[]`.
For a store the initial value shapes the type, so `store({ entry: undefined })` types `entry` as `undefined`: write
`store(/** @type {State} */ (initial))` or `store({ entry: /** @type {Entry | undefined} */ (undefined) })` when a field starts empty.

**Limits:** types cannot express the runtime rules that need execution (a destructured name in an effect is stale, effects are matched by call
order, a missing `key` on a second `state` slot), so those still rely on the dev checks and this README. A
local helper that takes an untyped argument (`const set = delta => Object.assign(app, delta)`) erases the store's typing at that boundary.
JS destructured parameters are inferred as *required*, so optional props need JSDoc (or TypeScript).

**How this was verified** (`npm run test:types` from the repo root; `TS_PATH` points it at a different TypeScript install):
(1) `positive.tsx` must compile cleanly and every `@ts-expect-error` line in `negative.tsx` (about 50 mistakes) must be a real error;
(2) TypeScript's language service, the engine behind editor autocomplete, is driven at cursor positions (21 assertions on
completions, hovers and diagnostics); (3) the real journal app is type-checked unannotated, then with seeded mistakes: **7 of 8
seeded mistakes are caught in plain JS with no annotations** (the 8th goes through an untyped helper; before the hooks API
it was 4 of 8 unannotated, and 7 of 8 with one JSDoc line on each of the 3 components that used `ctx`). The first runs found real bugs in the declarations themselves, now fixed:
two-parameter `watch` listeners did not type-check, `{cond && <X/>}` was rejected as a child, every untyped component demanded
`children`, `HTMLFormElement`'s index signature turned all attributes into `any`, and a catch-all SVG type hid typos.

## Testing

Mount into a detached `div`, drive it with real events, and assert on the DOM, the store, and fetch.

- Renders are deferred to `requestAnimationFrame`. Wait with a helper (a microtask plus two frames): `await settle()`.
- `render(vnode, host)` is synchronous. A harness can dispatch a real event and then re-render every mounted root so a
  spec can assert immediately after a click. Timers, promises, and direct store writes from a spec still need `await settle()`.
- The store is a module singleton: reset it per test (the journal app has `resetState()`), and unmount in `afterEach`.
- Faking timers with sinon: pass `toFake: ['setTimeout', 'clearTimeout']` (or `setInterval`/`clearInterval`) and do **not**
  fake `requestAnimationFrame`, or the framework's scheduler can get stuck.
- Chrome silently drops `history.replaceState/pushState` after about 200 calls in 10 seconds; a long suite needs
  `--disable-ipc-flooding-protection`.
- A re-render after the test finished can leak into the next test: let the frame drain in `afterEach`.
- To test a hook or helper (`state`, `effect`, `ref`, `listen`, `debounced`, or one of your own) without writing a component
  around it, use `renderHook` from `testing.js` (a test utility: nothing in an app imports it, so it is never bundled).
  `renderHook(fn, props?)` runs `fn(props)` as the body of a throwaway component and returns `{ result, rerender(props?), unmount() }`;
  `result` is what `fn` returned on the latest render, `rerender` renders again in the same instance, and `unmount` runs the
  cleanups. Several hooks may be live at once, and everything still mounted when a test ends is unmounted. Do not also
  `render()` an app in the same test: kyvo has one root.

```js
import { renderHook } from './kyvo/testing.js';
const hook = renderHook(props => debounced(() => save(props.id), 100), { id: 1 });
hook.result();            // result is the debounced trigger: call it
hook.unmount();           // the pending call runs now
```

## Not included

On purpose, in the spirit of "ignore problems we don't have": fragments and array returns, portals, context, suspense/hydration,
error boundaries, synthetic events, `className`/`htmlFor` aliases, object refs, deep reactivity, read tracking,
an unsubscribe for `watch`, and an exported `update()`. `memo` was built, measured, and removed; [MEMO.md](MEMO.md) is the recipe to add it back (and [OPT-IN-FEATURES.md](OPT-IN-FEATURES.md) is a design for core-level features, `memo` among them, that would cost nothing unless an app turns them on), and
[HISTORY.md](HISTORY.md) summarizes the render optimizations we built or considered. There is no
server rendering story.

## Repository and tests

- `core.js`, `helpers.js`, `core.d.ts`, `helpers.d.ts`: the framework and its TypeScript declarations (this folder); `testing.js` and `testing.d.ts` are the test utility (`renderHook`).
- `test/`: the framework's specs (including a seeded keyed-diff fuzz) plus the build, karma config and size script that run them.
- `types-test/`: the type tests (`positive.tsx`, `negative.tsx`, an editor-behavior check and a seeded-mistakes run over the journal app).
- `examples/tasks/`: a second, different app on kyvo.
- `examples/todomvc/`: the standard TodoMVC app with its official stylesheets (vendored, with their licenses).
- `examples/gallery/`: thirty-two scenarios from a first component to small apps, each with its explanation, live demo and source.
- `examples/dashboard/`: a live stock dashboard in four sizes and a scrolling app screen, used to measure performance on a computer and a phone (with tests and a measurement script).
- `examples/spreadsheet/`: a 10,000 by 100 spreadsheet with formulas, virtualized on both axes, used to measure recalculation against rendering (with tests and a measurement script).
- `examples/splitting/`: route-based code splitting with `lazy()`, lazily loaded store slices, and a real-browser check of which files are fetched (with a break-it-on-purpose check).
- The journal app in `client/` is the main consumer, with the app's own test infrastructure in `test/` at the repo root.
- [HISTORY.md](HISTORY.md): optimizations that were tried and not adopted, how `effect` came to be, and notes from porting the journal app.

### Run

From the repo root: `npm run test:kyvo` (the framework's specs in dev, minified and mangled modes), `npm run test:examples`
(the example apps), `npm run test:types` (set `TS_PATH` to try another TypeScript >= 5.1 install),
and `npm test` / `npm run test:all` for the journal app. Framework size: `node client/packages/kyvo/test/size.js`.

`SPECS=components/entry,js/utils npm test` runs a subset of the app's specs (paths under `client/`).

## Credits

kyvo owes the most to [Preact](https://github.com/preactjs/preact), by Jason Miller and contributors.

- **The renderer descends from it.** kyvo's began as a from-scratch replacement for Preact 8, written for the journal
  app: `h()`, `render()` and a keyed virtual DOM diff.
- **Some code is adapted from Preact 11:** the per-key `style` diff, including `setStyle`. The license is in
  [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md); keep it with any copy of `core.js`.
- **Techniques taken from Preact 11 and written for kyvo:** one lasting listener per event with the current handler in a
  table, applying `value` and `checked` after the children, setting `list` and `form` as attributes, repositioning with
  `moveBefore`, and trying a child's old position before building a key map. Details:
  [PREACT11-IDEAS.md](PREACT11-IDEAS.md).

From [React](https://react.dev), which Preact itself follows: function components and `props`, JSX, keys, callback refs,
a setup function that returns its cleanup, dependency lists in `effect`, and `lazy()`.
