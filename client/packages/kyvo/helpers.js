// Userland helpers: plain functions that take ctx (and `lazy`, which makes a component). Tree-shaken when unused.
import { h } from './core.js';

const K = /* @__PURE__ */ Symbol(), L = /* @__PURE__ */ Symbol();

// Adds a listener on mount and removes it on unmount. The listener added is a stable wrapper that calls the latest
// committed `fn`, so a handler that uses destructured props or other values from the body sees the current render's.
// `fn` may be a function (called with `this` as the element, as addEventListener would) or a `{ handleEvent }` object.
// `target`, `event` and `opts` are the first render's. `opts` is passed to both add and remove (e.g. { passive: true }).
// The handler is swapped by an effect, so it changes only when a render commits: a render that throws leaves the
// screen's handler in place. Each call's record is found by its effect position (`ctx._i`, kyvo's own count).
export function listen(ctx, target, event, fn, opts) {
  const r = (ctx[L] ||= [])[ctx._i] ||= { h(e) { const f = r.f; return f.call ? f.call(this, e) : f.handleEvent(e); } };
  ctx.effect(() => { r.f = fn; }, [fn]);
  ctx.effect(() => {
    target.addEventListener(event, r.h, opts);
    return () => target.removeEventListener(event, r.h, opts);
  });
}

// Returns a stable trigger that debounces calls to the LATEST fn, passing it the
// most recent call's arguments. State lives on ctx (non-reactive). Each `key` (a second
// use in one component needs one; a changing key such as an id works too) has its own
// timer and pending call. A pending call is never lost: if the component unmounts it
// runs once, immediately, so an edit made just before leaving still gets saved.
const run = s => { const a = s.a; s.a = 0; if (a) s.f(...a); };

export function debounced(ctx, fn, ms, key = '') {
  if (typeof __DEV__ === 'undefined' || __DEV__) {
    // A state slot per key, only because ctx.state notices one being claimed twice in a render.
    try { ctx.state({}, 'debounced ' + key); }
    catch (e) { throw new Error(`debounced: used twice with the key "${key}" in one component, so the second would take over the first; give each its own key`); }
  }
  const m = ctx[K] ||= {};
  const s = m[key] || (m[key] = { g: (...a) => { s.a = a; clearTimeout(s.t); s.t = setTimeout(() => run(s), ms); } });
  s.f = fn;
  ctx.effect(() => () => { for (const k in m) { clearTimeout(m[k].t); run(m[k]); } });
  return s.g;
}

// A component whose code arrives on first render. `load` returns a promise of the component, or of a module whose
// default export is it: `lazy(() => import('./stats.js'))`. The bundler turns that `import()` into a separate file
// (esbuild `splitting`), so this is how a route's code is kept out of the first download.
//
// The code loads once, however many instances there are. While it loads the component renders `Loading` (nothing when
// omitted); if it fails it renders `Failed` with `{ error, retry }`, and `retry()` tries again. Once loaded it renders
// the real component with the same props and children. `L.preload()` starts the load early (on hover, say) and
// returns the promise. A write is what triggers a render, so each instance writes to its own state when the load settles.
export function lazy(load, Loading, Failed) {
  let C, err, p;
  const go = () => p ||= new Promise(r => r(load())).then(m => { C = m.default || m; }, x => { err = { x }; });
  const L = (props, ctx) => {
    const s = ctx.state({ n: 0 }), wake = () => { s.n++; };
    ctx.effect(() => { if (!C) go().then(wake); });
    if (C) return h(C, props, ...props.children);
    if (err) return Failed ? h(Failed, { error: err.x, retry: () => { err = p = 0; go().then(wake); wake(); } }) : null;
    go();
    return Loading ? h(Loading) : null;
  };
  L.preload = go;
  return L;
}

const X = /* @__PURE__ */ Symbol();

// A wrapper element that keeps a removed child on the page until its exit animation has finished. Each child that
// should animate out needs a key; it can be an element or a component. When a keyed child disappears from `children`,
// Exit keeps rendering it where it was, with its last props, makes it inert, and sets `data-exit` on its element for
// the stylesheet to animate (`[data-exit] { animation: fade-out .2s forwards }`, or a transition). It drops the child once that element's
// animations and transitions have finished; with none (no exit rule, or one turned off for reduced motion) it goes on
// the next frame. A key that comes back while leaving keeps its element. `tag` is the wrapper (default 'div'); other
// props go to it. Exit counts its children's positions, so nothing else may add nodes to the wrapper.
export function Exit(props, ctx) {
  const { tag = 'div', children, key, ref, ...rest } = props;
  const s = ctx.state({ n: 0 }), x = ctx[X] ||= { was: [], gone: new Set(), wait: new WeakSet() };
  const gone = x.gone, shown = new Set(), away = new Set(), out = children.slice(), id = v => String(v.key);
  x.gone = new Set();
  for (const c of out) if (c?.key != null) shown.add(id(c));
  // Each child that has left goes back in after the nearest earlier sibling that is still shown.
  x.was.forEach((v, j, was) => {
    const k = id(v);
    if (shown.has(k) || gone.has(k)) return;
    let p = j;
    while (p-- && !shown.has(id(was[p])));
    out.splice(p < 0 ? 0 : out.findIndex(c => c?.key === was[p].key) + 1, 0, v);
    shown.add(k);
    away.add(v);
  });
  x.was = out.filter(c => c?.key != null);
  // After the commit: each child is one node, in order, so the node for out[i] is childNodes[i].
  ctx.effect(() => {
    out.forEach((v, i) => {
      const el = x.el.childNodes[i], k = v?.key != null && id(v);
      if (!el?.dataset) return;
      if (!away.has(v)) {
        if (k !== false && el.dataset.exit != null) { el.removeAttribute('data-exit'); el.inert = false; }
        return;
      }
      if (x.wait.has(el)) return;
      x.wait.add(el);
      el.dataset.exit = k;
      el.inert = true;   // on its way out: no clicks, focus or screen reader
      // Whatever the [data-exit] rule started. A key that comes back takes the attribute off, which cancels it.
      Promise.all(el.getAnimations().map(a => a.finished)).then(
        () => { x.wait.delete(el); if (el.dataset.exit === k) { x.gone.add(k); s.n++; } },
        () => x.wait.delete(el)
      );
    });
  }, [out]);
  return h(tag, { ...rest, ref: el => { x.el = el; ref?.(el); } }, out);
}
