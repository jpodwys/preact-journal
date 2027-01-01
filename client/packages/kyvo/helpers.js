// Userland helpers: plain functions built on `state`, `effect` and `ref` (and `lazy`, which makes a component). Call them in a
// component's body, like the hooks. Tree-shaken when unused.
import { h, state, effect, ref, _current, store } from './core.js';

// Adds `fn` as a listener on mount, removes it on unmount. `fn` is the first
// render's closure, so it must read `props.x`, not destructured names. `opts`
// is passed to both add and remove (e.g. { passive: true, capture: true }).
export const listen = (target, event, fn, opts) => {
  // Dev: hands `fn` to the stale-prop check in `effect`, which would otherwise read this wrapper's source, not the handler's.
  if (typeof __DEV__ === 'undefined' || __DEV__) {
    if (!_current) throw new Error('listen: called outside a component render');
    _current._w = fn;
  }
  return effect(() => {
    target.addEventListener(event, fn, opts);
    return () => target.removeEventListener(event, fn, opts);
  });
};

// Joins the class names that apply: classes('row', false, 'on') is 'row on'.
export const classes = (...names) => names.filter(Boolean).join(' ');

const K = /* @__PURE__ */ Symbol();

// Returns a stable trigger that debounces calls to the LATEST fn, passing it the
// most recent call's arguments. State lives in a `ref` (non-reactive). Each `key` (a second
// use in one component needs one; a changing key such as an id works too) has its own
// timer and pending call. A pending call is never lost: if the component unmounts it
// runs once, immediately, so an edit made just before leaving still gets saved.
const run = s => { const a = s.a; s.a = 0; if (a) s.f(...a); };

export function debounced(fn, ms, key = '') {
  if (typeof __DEV__ === 'undefined' || __DEV__) {
    if (!_current) throw new Error('debounced: called outside a component render');
    // A state slot per key, only because `state` notices one being claimed twice in a render. (A symbol, so no user key can match.)
    try { state({}, Symbol.for('kyvo.debounced.' + key)); }
    catch (e) { throw new Error(`debounced: used twice with the key "${key}" in one component, so the second would take over the first; give each its own key`); }
  }
  const m = ref(() => ({}), K);
  const s = m[key] || (m[key] = { g: (...a) => { s.a = a; clearTimeout(s.t); s.t = setTimeout(() => run(s), ms); } });
  s.f = fn;
  effect(() => () => { for (const k in m) { clearTimeout(m[k].t); run(m[k]); } });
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
  const s = store({ n: 0 }), wake = () => { s.n++; };   // every instance reads it, so all of them follow a load or a retry
  const go = () => p ||= new Promise(r => r(load())).then(m => {
    C = m.default || m;
    if ((typeof __DEV__ === 'undefined' || __DEV__) && typeof C != 'function') {
      // A failed load, so that Failed shows it and can try again; logged too, for when there is no Failed.
      err = { x: new Error(`lazy: the load gave ${typeof C == 'string' ? `"${C}"` : 'a module without a default export'}, not a component`) };
      C = 0;
      console.error(err.x);
    }
  }, x => { err = { x }; });
  const L = props => {
    effect(() => { if (!C) go().then(wake); });
    s.n;   // read, so that a write to it renders this component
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
export function Exit(props) {
  const { tag = 'div', children, key, ref: elRef, ...rest } = props;
  const s = state({ n: 0 }), x = ref(() => ({ was: [], gone: new Set(), wait: new WeakSet() }), X);
  s.n;   // read, so that a write to it renders this component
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
  effect(() => {
    const left = new Map();   // each element that has just left, and what it has to wait for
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
      left.set(el, []);
    });
    // Whatever the [data-exit] rule started. Asked once for the whole list, after every attribute is set: asking each
    // element makes the browser work out styles again each time. Only an element's own animations count, not those of its
    // pseudo-elements or of what is inside it.
    if (left.size) for (const { effect: e, finished } of x.el.getAnimations({ subtree: true })) {
      if (!e.pseudoElement) left.get(e.target)?.push(finished);
    }
    left.forEach((ends, el) => {
      const k = el.dataset.exit;
      // A key that comes back takes the attribute off, which cancels the animation.
      Promise.all(ends).then(
        () => { x.wait.delete(el); if (el.dataset.exit === k) { x.gone.add(k); s.n++; } },
        () => { x.wait.delete(el); if (el.dataset.exit === k) s.n++; }   // cut off while still leaving: its element was replaced
      );
    });
  }, [out]);
  return h(tag, { ...rest, ref: el => { x.el = el; elRef?.(el); } }, out);
}
