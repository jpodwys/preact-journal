# Render optimization ideas for kyvo: built, measured, and not built

> Written when components took a `ctx` argument (`ctx.state`, `ctx.effect`); those are now the imported `state` and `effect`, and `ref` replaced fields on ctx.

**The patches here are against an older core**, with separate `createDom` and `diffInternal` functions; both are now
one `diff`. Treat them as a description of each idea, not as something that will apply.

kyvo re-renders the whole tree on every store write and diffs. That is the design, and it is fast enough for the journal (a
root render is about 0.5 ms with 20,000 entries because `VirtualScroll` renders about 60 rows). This file records every
idea we explored for making renders cheaper, what each cost, what it bought, and, for the ones we built, **how to put them back**.
None of them is in `core.js`, except the one in section 7, which is off unless a build asks for it. Nothing here is a recommendation to add one; it is so the next person does not redo the work.

All measurements except those in sections 6 and 7: Apple M4 Mac mini, headless Chrome 157, one run at a time. `x4` = Chrome CPU throttling rate 4 (a rough
stand-in for a mid-range phone). Sizes are brotli q11. Medians unless noted. Single runs differ by about 5%.

## Summary

| Idea | Status | Size | What it buys | Main risk |
|---|---|---:|---|---|
| **Hand-written `memo(C)`** | built, measured, removed; recipe in [the memo recipe](memo.md) | about +100 B | 1.0 to 4.7x on big lists of pure rows | stale UI if the component reads a store or `ctx.state` |
| **Automatic memo by runtime read recording** | built, measured, not adopted (section 2) | **+232 B** | matches hand memo with no app code changes; handles store-aware components | stale UI if a component reads something that is not a prop or store value |
| **Component-level re-render for `ctx.state`** | built, measured, not adopted (section 3) | **+110 B** | a local write stops re-rendering the whole app: 1 of 1,000 stateful rows 4.4 to 0.1 ms | other components are no longer refreshed by an unrelated local write |
| **Subscription tracking** (store write re-renders only its readers) | **never built as one thing** (section 4) | estimate +300 to 450 B | O(changed) instead of O(rows) per update | needs unsubscribe, ordering, and the read-tracking footgun |
| **Kyvo rewritten on signals** (no vdom) | built as a prototype and a full journal port, not adopted (section 4) | framework +20% | 2 to 3x less main-thread time on big stable grids | silent staleness without `() =>` thunks and more |
| **Selector memo** `memo(C, select)` | design only (section 5) | estimate +130 to 170 B | store-aware memo, you list the dependencies | a forgotten dependency means stale UI |
| **Compiled memo** (a build step caches JSX) | prototype, not adopted (section 6) | +78 B (rows only) to +275 B in the journal | about 10x when little changes in 1,000 rows; half the time in the journal | a compiler mistake shows stale UI |
| **Calling components directly** (a build step) | prototype, not adopted (section 6) | **-9 B** | 10 to 20% on lists | an error in a component takes its parent down |
| **Small changes to `core.js`** | measured, not adopted (section 6) | -1 to +22 B each | at most 8 to 9% on large lists | |
| **Memo and partial renders behind a flag** (`MEMO`) | in `core.js`, **off by default** (section 7) | 0 B off, about **+200 B** on | 1,000 rows: 78 to 97% less script when little changes, about the same when everything does | a component may depend only on props, stores and `state` |

Rule of thumb from all of it: none of these matter until an app **renders thousands of elements at once** (about 1,000 plain rows on
a fast desktop, about 300 on a phone-speed CPU). Virtualize first (it caps a list at about 60 rows), then `memo` the rows. Everything
below is for the case where you still need more.

## 1. Hand-written memo (built, removed)

`memo(Component)` skips running the component and its subtree when its props are shallow-equal. It is a userland helper plus a
two-line skip check in `diffInternal`. [the memo recipe](memo.md) is the complete recipe, including the tests to add.

- **Load test** (full numbers in the load-test `REPORT.md`, section 6): 1.0x to 4.7x. It only pays for large lists of pure rows where
  most rows are unchanged per update, and it leaves an O(rows) floor (a cheap check per row).
- **Micro:** 1,000 pure rows with one changed: 17 ms plain, 1.5 ms memo; 3,000 rows: 50 ms to 4.5 ms.
- **Size:** about +90 to +110 B.
- **Hazard (pinned by a test in the recipe):** a memoized component must not read a store, hold `ctx.state`, or take `children`, or it goes stale.

## 2. Automatic memo by runtime read recording (built, measured, not adopted)

**Idea.** No `memo` calls and no dependency lists. The store records which keys each component reads while it renders (a version per
key, a `get` trap), and a component is skipped when its props are shallow-equal and every key it read still has the version it was
read at. It is still brute force: the root renders on every store write and each component decides locally. There are no
subscriptions and no dirty set.

**Two details that are easy to get wrong**
- A skipped component's descendants are skipped too, so a component's dependency list must include its **whole subtree's** reads. The
  diff collects each child's reads and passes them up to the enclosing component (`acc`, `done()` in the patch below). This also covers
  `ctx.state` (a store like any other), so a memoized parent can contain stateful children.
- A render that throws must never be skipped next time, so `i._d = 0` before a re-render and it is only set after success.

**Never skipped:** a component with `children` (new vnodes every render), or one that receives a function prop (an inline handler is a new
function each render; ignoring it would run a stale closure).

**Hazard.** A component that reads anything that is not a prop or a store value (a module variable, `Date.now()`, `location`, a `ctx`
field, the DOM) goes stale, because brute force used to hide that by re-running everything. Safety nets in the patch: a dev-only `verify()`
that renders a skipped component anyway and warns if the output differs (stripped from production), and a `Component.fresh = 1`
opt-out. (We did not separately confirm in the suite that the warning fired.)

### Results

**Size.** Core 1,707 to 1,939 B (+232 B, this measurement method, production build, dev verification stripped). Benchmark app bundle
(esbuild only): plain 2,343 B, hand memo 2,470 B, auto 2,575 B. An app that already ships the memo recipe nets about +130 B.

**Tests (against the committed core).**
- kyvo suite, prod and mangled: **130 of 134 pass.** The 4 failures all assert brute-force behavior: "re-runs every component on a
  render, even with identical props"; "ctx is one persistent object across renders" (it reads a non-store `ctx.counter` and expects a
  re-render on identical props: the hazard itself); "debounced: a trigger keeps the same identity across renders"; "a state write right
  after a failed render still renders" (the last two render twice with identical props and expect two calls).
- kyvo suite, dev: 144 of 145 (the dev verification re-runs the skipped component, which masks three of those four).
- Journalize, dev build: **388 of 388.** Prod build: **383 of 386**; the 3 failures are render-count assertions in
  `components/app/scheduling.spec.js`, which count calls of a pass-through probe component.
- Dashboard DOM identical to plain kyvo in all four iterations (`harness/parity.js`), and 30 of 30 sampled rows update under live data
  (`harness/liveness.js`).

**js-framework-benchmark** (krausest; 1,000 and 10,000 keyed rows; median total ms, includes paint; 10 iterations; headless). The app code is
the same for plain and auto; memo wraps `Row` by hand. Entries rebuilt on the committed core.

| | plain | hand memo | auto |
|---|---:|---:|---:|
| create 1,000 rows | 35.7 | 36.0 | 36.1 |
| replace 1,000 rows | 39.3 | 37.5 | 37.9 |
| update every 10th row | 44.1 | 21.9 | 27.1 |
| select row | 25.1 | 7.5 | 7.2 |
| swap rows | 107.4 | 95.8 | 94.9 |
| remove row | 60.0 | 48.9 | 47.5 |
| create 10,000 rows | 256.2 | 267.7 | 261.9 |
| append 1,000 rows | 37.8 | 34.4 | 37.3 |
| clear | 18.4 | 13.8 | 18.3 |
| **geometric mean** | **49.5** | **37.1** | **39.1** |

Auto costs nothing when nothing can be skipped (create, replace and create-10k are within 4% of plain). It trails hand memo on update
(+24%), clear (+32%) and append (+9%). Swap and remove are slow in every column: they are cursor-move cost, not render cost (see the
note on the longest-increasing-subsequence pass in [Ideas from Preact 11](preact11-ideas.md)).

**Dashboard** (load-test iteration 4, live data; work per frame p50, then fps):

| | plain | hand memo | auto |
|---|---:|---:|---:|
| 1,000 plain rows, x1 | 19.2 ms | 13.7 ms | 13.4 ms |
| 12,000 tiles, x1 | 38.7 ms, 36 fps | 24.1 ms, 50 fps | 19.7 ms, 52 fps |
| 1,000 plain rows, x4 | 57.6 ms, 28 fps | 30.9 ms, 49 fps | 29.8 ms, 50 fps |
| 12,000 tiles, x4 | 168.8 ms, 7 fps | 100.7 ms, 11 fps | 82.9 ms, 13 fps |

**Verdict.** It met the bar we set before building (within about 10% of hand memo on the dashboard and most benchmark rows, no regression
when nothing is skippable, size under +320 B, every test failure explained). It was not adopted because the journal gains nothing (its
root render is about 0.5 ms) and the cost is the hazard above plus a new thing to learn. It is the most attractive of the options if an
app ever needs more.

### How to put it back

Start from the committed core (the version the patch below was made against is the one with `diffChildren` using a `Map`).

1. **Apply the patch** to `core.js` (full diff below). It adds: version-per-key and a `get` trap in `store()`, read recording in `run()`,
   subtree collection in `createDom()` and `diffInternal()`, the `skip()` check, `done()`, the dev-only `verify()`, and a reset of `acc` at
   the start of `render()`.
2. **Change the tests that assert brute force.** In `test/core.spec.js`, `test/helpers.spec.js` and `test/robustness.spec.js`, the four tests above
   must either mark their component `fresh = 1` or stop asserting re-run counts. In the journal, give the probe in
   `components/app/scheduling.spec.js` `fresh = 1` (or count DOM changes, not calls).
3. **Add tests:** skips when props and reads are unchanged; re-runs when a store key it read changes; a child that reads the store under a
   skipped parent still updates; a child's `ctx.state` under a skipped parent still updates; never skips with `children` or an inline function
   prop; `fresh = 1` opts out; a component whose render threw is re-rendered next time; (dev) a component that reads a module variable warns.
4. **Docs:** README "Mental model" item 3 ("A render re-runs everything") becomes "a component is skipped when its props and everything it
   read are unchanged"; add the rule about reading only props and stores, and `fresh`. Add `memo` to "Not included" as unnecessary.
5. **Re-measure** (all scripts are in the load-test folder, see "Where the raw data lives"): `node harness/parity.js`, `node harness/liveness.js`,
   `node harness/sweep.js V4` for the dashboard, and the `kyvo-auto` entry in `js-framework-benchmark/frameworks/keyed/`.

If it is ever combined with the component-level re-render in section 3: `rerender(i)` must go through the same `done(i, outer)` bookkeeping
and set `i._d = 0` before it runs. That combination was not tried.

<details><summary>Full patch (against core.js at commit 014e3fa)</summary>

```diff
--- core.head.js	2026-11-23 18:47:30
+++ core.auto.js	2026-11-23 18:47:53
@@ -11,6 +11,8 @@
 
 // ---------------------------------------------------------------- scheduling
 let root, rendering, scheduled, wrote, chain = 0, mountQueue = [], refQueue = [];
+let cur, acc = [];          // cur: reads recorded by the component function that is running; acc: reads of the subtree being diffed
+const NONE = [];
 
 function schedule() {
   if (!scheduled) { scheduled = 1; requestAnimationFrame(flush); }
@@ -36,13 +38,19 @@
 // Shallow, set-trap-only proxy. `notify(key)` is called after every changed write.
 export function store(obj, notify) {
   let fns;
+  const ver = {};
   return new Proxy(obj, {
+    get(t, k) {
+      if (cur && typeof k == 'string') cur.push(ver, k, ver[k] | 0);
+      return t[k];
+    },
     set(t, k, v) {
       if (k === W) { (fns || (fns = [])).push(v); return true; }
       const prev = t[k];
       if (Object.is(prev, v)) return true;
       if (typeof __DEV__ === 'undefined' || __DEV__) freeze(v);
       t[k] = v;
+      ver[k] = (ver[k] | 0) + 1;
       if (notify) notify(k);
       else {
         if ((typeof __DEV__ === 'undefined' || __DEV__) && rendering) wrote = { k };
@@ -136,7 +144,10 @@
     const i = Object.create(proto);
     i._vnode = vnode;
     i._props = {};
+    const outer = acc;
+    acc = [];
     i._c = createDom(run(i), svg);
+    done(i, outer);
     return i;
   }
   const s = svg || vnode.type == 'svg';
@@ -163,8 +174,11 @@
   Object.assign(p, next);
   if (typeof __DEV__ === 'undefined' || __DEV__) { i._n = 0; i._u = 0; }
   let out;
+  const own = [], outer = cur;
+  cur = own;
   i._r = 1;
-  try { out = i._vnode.type(p, i); } finally { i._r = 0; }
+  try { out = i._vnode.type(p, i); } finally { i._r = 0; cur = outer; }
+  i._o = own;
   if (!i._ok) { i._ok = 1; i._n0 = i._n; }
   return out || out === 0 ? out : '';
 }
@@ -187,6 +201,40 @@
   return before;
 }
 
+// Same props (children must be empty) and every store key this subtree read still has the version it was read at.
+function skip(i, old, vnode) {
+  const a = old.props, b = vnode.props, d = i._d;
+  if (!d || vnode.type.fresh || a.children.length || b.children.length) return;
+  for (const k in a) if (k != 'children' && a[k] !== b[k]) return;
+  for (const k in b) if (!(k in a)) return;
+  for (let j = 0; j < d.length; j += 3) if ((d[j][d[j + 1]] | 0) !== d[j + 2]) return;
+  return 1;
+}
+// Dev only: render the skipped component anyway and warn if its output would differ, i.e. it reads something that is neither a prop
+// nor a store value (a module variable, Date.now(), a ctx field, the DOM). Functions compare by source text.
+const deq = (a, b) => {
+  if (a === b) return true;
+  if (typeof a == 'function' && typeof b == 'function') return String(a) == String(b);
+  if (!a || !b || typeof a != 'object' || typeof b != 'object') return false;
+  const ka = Object.keys(a), kb = Object.keys(b);
+  return ka.length == kb.length && ka.every(k => deq(a[k], b[k]));
+};
+function verify(i, vnode) {
+  const before = i._c._vnode, outer = acc, d = i._d;
+  const out = run(i);
+  acc = outer;
+  i._d = d;                                  // keep the dependency list of the skipped render
+  if (!deq(out, before)) {
+    (window.__autoMemoWarnings || (window.__autoMemoWarnings = [])).push(vnode.type.name || 'anonymous');
+    console.warn(`kyvo: ${vnode.type.name || 'a component'} was skipped but would render differently; it reads something that is not a prop or store value. Mark it with ${vnode.type.name || 'Component'}.fresh = 1.`);
+  }
+}
+// i's dependencies are its own reads plus everything below it; pass them up to the enclosing component
+function done(i, outer) {
+  i._d = i._o.length || acc.length ? i._o.concat(acc) : NONE;
+  acc = outer.concat(i._d);
+}
+
 function diffInternal(i, vnode, parent, before, svg) {
   const old = i && i._vnode;
   if (typeof vnode != 'object') {
@@ -200,8 +248,16 @@
   } else if (old && old.type === vnode.type) {
     i._vnode = vnode;
     if (typeof vnode.type == 'function') {
-      const dom = rootDom(i);
+      if (skip(i, old, vnode)) {
+        if (typeof __DEV__ === 'undefined' || __DEV__) verify(i, vnode);
+        acc = acc.concat(i._d);
+        return i;
+      }
+      const outer = acc, dom = rootDom(i);
+      i._d = 0;                      // a render that throws must never be skipped next time
+      acc = [];
       i._c = diffInternal(i._c, run(i), dom.parentNode, dom.nextSibling, svg);
+      done(i, outer);
     } else {
       const s = svg || vnode.type == 'svg', o = old.props.ref, n = vnode.props.ref;
       if (o !== n) { if (o) o(null); if (n) refQueue.push(() => n(i._dom)); }
@@ -257,6 +313,7 @@
 }
 
 export function render(vnode, el) {
+  acc = [];
   if (typeof __DEV__ === 'undefined' || __DEV__) rendering = 1;
   try { el._t = diffInternal(el._t, vnode || '', el); }
   catch (e) { mountQueue = []; refQueue = []; throw e; }
```

</details>

## 3. Component-level re-render for `ctx.state` (built, measured, not adopted)

**Idea.** A `ctx.state` write marks only its component dirty and re-renders just that component (with the props of its last render). A
`store` write still re-renders the whole app. It would also lift the rule that a memoized component cannot hold state.

**Implementation** (about 40 changed lines): a `dirty` set; `ctx.state`'s `notify` becomes `() => this._r || (dirty.add(this), schedule())`;
a store write sets an `all` flag; `flush` renders the whole app if `all`, then re-renders each still-dirty, still-mounted component
(`rerender(i)`, which reuses a new `commit()` shared with `render()`); `run()` clears the instance from `dirty`; `unmount()` sets `_dead`;
createDom records `_svg` so a re-rendered component knows whether it is inside an `<svg>`. One failing component must not stop the others
(`guard`). **Gotcha we hit:** the SVG flag was first named `_s`, which `ctx.state` already uses for its slots; the new tests caught it.

**Size.** Core 1,580 to 1,690 B (+110 B); journal page 9,905 to 10,021 B (+116 B, back over 10 KB). 11 new tests (156 dev, 145 prod and mangled).

**Micro-benchmark** (a clock with local state next to N plain rows of five elements each; median flush ms, 3 runs):

| Scenario | before | after |
|---|---:|---:|
| local write, N = 60 / 1,000 / 5,000, x1 | 0.8 / 3.7 / 10.9 | about 0.1 / 0.1 / 0 |
| local write, N = 60 / 1,000 / 5,000, x4 | 0.4 / 8.2 / 38.9 | about 0 |
| 1 of 1,000 stateful rows updates, x1 / x4 | 4.4 / 6.4 | 0.1 / 0 |
| all 1,000 rows update in one frame, x1 / x4 | 4.2 / 12.5 | 3.9 / 12.3 |
| **control:** the same tick as a global store write, N = 60 / 1,000 / 5,000, x1 | 0.8 / 4.4 / 10.5 | 1.0 / 5.2 / 11.1 |

The global-write control got slightly slower (about +0.6 to +0.8 ms at 1,000 to 5,000 rows, x1; none at x4 for 1,000 rows). We ruled out
the `dirty.delete` call and the shared `commit()` wrapper as the cause and did not find it.

**Dashboard** (iteration 4, scroll 24 px/frame; the grid keeps its scroll offset in `ctx.state`; work per frame p50):

| | before | after |
|---|---:|---:|
| scroll, x1 | 4.3 ms, busy 38% | 1.5 ms, busy 26% |
| 1,000 plain rows, scroll, x1 | 9.7 ms, busy 63% | 1.5 ms, busy 30% |
| scroll, x4 | 26.5 ms, 84% dropped frames | 11.1 ms, 57% dropped |
| 1,000 plain rows, scroll, x4 | 45.2 ms, 15 fps | 8.1 ms, 25 fps |
| control, no scroll, x1 / x4 | 19.3 / 55.8 ms | 20.0 / 56.6 ms |

The slowest frames (p95) do not change: those are the frames where live data lands, which are global writes and still render everything.
Savings per second = local writes per second times the cost of the rest of the tree, so it matters at about 1,000 un-memoized rows (x4) or
3,000 to 5,000 rows (x1), and only when the local value changes every frame (scroll, drag). Journalize saves about 0.7 ms per scroll write.

**Verdict.** Works, DOM identical to the control in all four iterations. Not adopted: it only helps apps that already render thousands of
elements, which virtualization and memo cover, and it costs +110 B and a second update path. The patch and tests are archived
(`local-rerender/local-rerender.patch`, `local-rerender/local.spec.js` in the load-test folder).

## 4. Subscription tracking, and the signals rewrite

**Subscription tracking was never built as one thing.** The design: record reads (a `get` trap), keep a set of subscribers per store key,
and on a store write re-render only the components that read that key (a dirty set plus `rerender(i)`), with the section-2 skip check on
cascades. Its two halves were each built and measured in sections 2 and 3, but never combined. Estimated +300 to 450 B on the committed
core. It would make an update O(changed components) instead of O(rows). Costs: unsubscribe on unmount, render order (parents before
children), and the same read-tracking hazard as section 2.

**The closest thing we built is the signals rewrite** (`kyvo-signals/`, no vdom, signals as the only reactivity; the journal was ported on
a branch and archived in `journal-kyvo-signals/`). Outcome: framework 2,078 B vs 1,729 B (+20%); the tasks example app +9.6%; the journal
page +3.4% (10,371 B vs 10,028 B at the time); 2 to 3x less main-thread time than kyvo on large stable grids; about a tie with Preact +
signals. Footguns: silent staleness without `() =>` thunks, frozen props, rows receive a signal, ambient ownership, SVG tag sniffing. We
leaned no and stayed on vdom kyvo.

## 5. Designed, not built

- **Selector memo**, `memo(C, select)` where `select(props)` returns the store-derived values to compare, in the style of zustand's
  selectors: `memo(Row, ({ row }) => [app.selected === row.id])`. Brute force, no proxy tracking, store-aware. Estimated +130 to 170 B
  (the old memo plus a selector parameter). The footgun is a store read missing from the selector; a dev-only "render anyway and compare"
  check (as in section 2's `verify`) would catch it.
- **Build-time auto memo**: this was designed here as a compiler that writes the selector. A version that caches JSX instead was later
  built as a prototype: section 6.

## 6. At build time (prototypes, December 2026, not adopted)

Three compilers over the app's code, and a set of small changes to `core.js`. What was adopted from the same work is
[`specialize.js`](../guides/setup.md), which changes neither the app's code nor how kyvo renders.

**How it was measured.** Headless Chrome on a shared cloud machine, not a phone; mostly script time only, without layout and paint.
Differences under about 5% are noise. Page sizes are the journal's served page, 8,707 B at the time. In every variant the DOM matched
the control in scripted checks. The prototypes are not kept; the descriptions here are enough to build them again.

### Caching JSX (compiled memo)

A Babel pass finds each JSX subtree made only of elements and pure components, collects what it reads, and keeps it in a slot of the
component's instance. The component itself still runs, so its store reads are checked on every render:

```js
// <EntryPreview entry={e} selected={app.id === e.id}/> becomes, with `c` the instance's slots:
c[0] && c[1] === e && c[2] === (app.id === e.id) ? c[0] : (c[0] = mark(h(...)), c[1] = e, c[2] = app.id === e.id, c[0])
// and at the top of diff():
if (i && i._vnode === vnode && vnode._memo) return i;
```

A subtree that reads nothing moves out of the component altogether. What a handler
inside it closes over counts as read, except stores and `state`, which are the same object every time.

| Script time in ms, 4x CPU slowdown | Plain | Compiled |
|---|---:|---:|
| Journal list, nothing changed | 1.48 | 0.69 |
| Journal list, toggle a favorite | 2.96 | 2.04 |
| 1,000 journal rows, one changed | 38.6 | 2.9 |
| 1,000 table rows, move the selection | 21.8 | 1.7 |
| 1,000 table rows, all changed | 24.4 | 26.0 |
| Journal list, first render | 10.4 | 10.0 |

| What is compiled | Journal page |
|---|---:|
| Everything | +275 B |
| Only the list row | +78 B (nothing changed: 0.76 ms) |
| Only subtrees that read nothing, moved out of the components | +107 B, no gain in the journal |

**Verdict.** The only thing here that gives 10x, and only on large lists that are not virtualized. Unlike hand-written `memo` it is safe
in a component that reads a store. Not adopted: the journal does not need it, it adds bytes, and a mistake in the compiler shows stale UI.
The prototype was told by hand which components and functions are pure and which objects are stores; proving that is most of the work
that is left. If it is ever built: rows only by default, and the line in `diff()` behind a build flag.

### Calling components directly

`<Icon icon="menu"/>` becomes `Icon({ icon: 'menu' })` for components without hooks. That saves the instance, the props copy and one level
of `diff`. The page gets **9 B smaller**, and list renders were 10 to 20% faster at full speed (7 to 13% at 4x slowdown).

**Verdict.** Not adopted, because it changes behavior:
- an error in the component takes its parent down too, where kyvo now contains it;
- two components with the same root tag that take turns update one element instead of replacing it, so an entrance animation does not
  run and what was typed in an input stays;
- a component with a `key` needs a wrapper that puts the key on the result.

A real plugin also has to detect hooks, including those reached through helpers.

### Small changes to `core.js`

| Idea | Size | Result |
|---|---:|---|
| Every instance gets the same fields, in the same order | +13 B | 8 to 9% faster list updates, nothing in the journal. The one to take if large lists matter: `const make = (_dom, _kids, _props) => ({ _dom, _kids, _props, _vnode: 0, _c: 0, _k: 0 })`, used in the three places where `diff()` makes an instance |
| Do not check a child's position while no key has moved | +9 B | 3 to 7% faster, but kyvo no longer puts back what other code (a drag and drop library) reordered. (Since then it is moved only if it comes before its previous sibling, not because of nodes in between that are not kyvo's: +15 B on the journal's page, and it fixed a bug, see [history](history.md). A build whose tests never have other code reorder anything can leave it out: `STRAYS`) |
| Numbers instead of `'#' + j` as the keys of unkeyed children | -1 B | no clear gain |
| `value` and `checked` in a loop of their own; a `for` loop in `diffChildren`; skipping unchanged text early | +8 to +22 B each | no clear gain |
| Flattening children by hand instead of `flat(Infinity).map()` | +22 B | slower first render and journal |
| No copy of the props in `h()` | +19 B | slower journal renders |

### What `specialize.js` leaves in, and why

Measured by deleting the code by hand; brotli bytes of the journal's page, each alone. Everything the plugin does leave out is listed in
[setup](../guides/setup.md).

| Part of the core | Size | Why it stays |
|---|---:|---|
| Putting a child back that something else moved, and the `moveBefore` that keeps its focus | 52 B | only code outside kyvo (a drag and drop library, `contenteditable`, an extension) makes it necessary, and the plugin cannot see that |
| Clearing a component's props that are no longer given | 10 B | needs every pair of call sites that can take each other's place; possible |
| Clearing an element's attributes that are no longer given | 7 B | the same |
| `state` slots by key | 4 B | too little |
| `toLowerCase` on event names, the check for a removed handler, nested arrays, attributes that are `true` | 1 to 2 B each | too little |

## 7. Memo and partial renders behind a flag (built, off by default)

Sections 2, 3 and 4 answer one question three ways: which components need to run? `MEMO` in `core.js` answers it once, for `state`, stores and props.

- While a component runs, each store or `state` value it reads is written down with it (`i.u`). `state` is a store, so it needs nothing of its own.
  For a getter of a store, the values it used are written down, not its result.
- A render still starts at the root and walks the tree. A component runs only if a prop differs or a value it read is no longer the one it
  read. Otherwise its last output stands and the walk goes on below it. Elements that are the same object as last time are not compared.
- There are no subscriptions, so nothing to unsubscribe and no order to get right.
- `render()` called directly runs everything, and so does the first render after one that was cut short. A component that threw runs again next time, and one that was handed another's whole `props` object always runs.

Turn it on in the build, for development too: `specialize({ memo: true })`, or `leaveOut(names, { memo: true })`. Without it the code is dropped
and the bundle is the same, byte for byte.

**What changes for an app.** A component may depend only on its props, stores and `state`. `s.n++` renders nothing if no component reads
`s.n`. A component that shows data kept outside a store has to read a value that changes with it (see `shown` in the spreadsheet example). Best is for a parent to do so and pass the values on as props, so that only the children whose value changed run.
A store's keys cannot be listed, or looked for with `hasOwn`, during a render (development throws; use `in`). An element that other code moved is put back only when its parent runs
again. An effect whose deps hold an object, array or function made during the render used to run after every render; now it runs only when its component
does, and development does not report it. In development every skipped component is run anyway, and one that would show something else, or run an effect again, throws.

**What still runs.** A component given children, or an object or function made during the render, has a new prop every time. Rows written
straight into a list's own JSX are part of the list.

Script ms per update, production build, 1,000 rows, headless Chrome 159 on a cloud machine, median of 6 pages:

| Update | off | on | off, x4 | on, x4 |
|---|---:|---:|---:|---:|
| a store value one small component reads | 2.9 | 0.2 | 18.7 | 0.9 |
| `state` in one row | 3.2 | 0.1 | 18.8 | 0.8 |
| select a row | 3.0 | 0.4 | 18.4 | 1.6 |
| change one row | 3.2 | 0.3 | 18.0 | 1.8 |
| change every 10th row | 3.1 | 0.5 | 18.3 | 4.1 |
| change every row | 3.2 | 3.3 | 18.7 | 19.5 |
| select, each row given an inline handler | 3.3 | 3.4 | 19.3 | 19.8 |

Dashboard, iteration 4 with live data (script plus layout per frame, p50, median of 3 runs, x1): 1,000 pinned rows 19.6 to 16.1 ms, 12,000 tiles
95.4 to 29.9 ms, the default settings 27.2 to 24.0 ms. Layout is not affected, and it is half or more of the first.

### What it costs when it does not help

2,000 tiny components (one element each), script ms per update and heap per component, same machine, median of 4 pages (heap: lowest of 2). Real components do more, so the
check is a smaller share of them.

| Each component | every one changes: off / on | none changes: off / on | heap: off / on |
|---|---:|---:|---:|
| takes 1 prop | 1.9 / 2.0 | 1.2 / 0.2 | 417 / 419 B |
| takes 20 props | 4.1 / 5.7 | 3.4 / 1.5 | 1,269 / 1,271 B |
| reads 1 store value | 1.8 / 1.8 | 1.6 / 0.2 | 402 / 511 B |
| reads 6 store values | 1.7 / 2.8 | 1.4 / 0.4 | 403 / 693 B |
| gets an inline handler | 1.5 / 1.7 | 1.3 / 0.2 | 568 / 586 B |

The worst case is well under 1 µs a component, and it takes components that read or take a lot, do almost nothing and nearly all change. A list that reads a store value once per item inside
its own loop records every read; reading it once before the loop avoids that. Tried and left out: recording reads in one flat array (about 200 B less per component with 6 reads, no clear
difference in time, 8 to 11 B more to download) and comparing props in one pass. Giving up on components that change every time was not tried: it could save no more than the above.

The journal shows no clear difference, so it leaves the flag off. `test/memo-random.js` compares random apps with the flag on and off.

## Where the raw data lives

All of it is in the untracked sibling folder `kyvo-load-test/` (not in git): `auto-memo/` (the patch, the scratch cores, `V4.log`),
`local-rerender/` (`PLAN.md`, the benchmark, results, patch), `js-framework-benchmark/` (clone of krausest's benchmark with `kyvo`,
`kyvo-memo` and `kyvo-auto` entries, `KYVO-RESULTS.md`), `kyvo-signals/`, `journal-kyvo-signals/`, `REPORT.md` and `FINDINGS.md` (the load
test), `results/V3.log` and `results/V4.log` (dashboard A/Bs), and `README.md` (an index of all of it).
