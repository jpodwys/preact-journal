// kyvo core. See SPEC.md. Brute force: any write schedules ONE render of
// the whole tree from the root; a small keyed vdom diff keeps that cheap.
// Fields prefixed `_` are internal (mangled by esbuild's mangleProps /^_/).
// Dev-only code is guarded inline by `typeof __DEV__ === 'undefined' || __DEV__`
// so a build that defines __DEV__ as false drops it.

// Features an app may not use. They stay true here, and the minifier folds them away; specialize.js (the build plugin) sets one to
// false when it can prove the app never needs it, and the code behind it is then dropped.
//   EFFECT_DEPS    effect(fn, deps): without it an effect runs once
//   ANY_STYLE      a style that is a string, or has custom properties; without it every style is an object of plain properties
//   LATE_VALUES    `value` and `checked` are applied after the children and the other attributes
//   SPECIAL_ATTRS  list, form, innerHTML and outerHTML; width, height, spellcheck, draggable and translate given a string
//   LOOSE_STYLES   an element's style can go away, lose a key or hold null; without it each styled element always has the same keys
//   MOVES          a keyed child can change position; without it a child is only ever compared with the one that was in its place
//   INITS          state(() => ...) and ref({...}); without it state gets an object and ref a function
//   SVG            <svg> and what is in it
//   WATCH          watch(store, fn)
//   ROOTS          render() called in several places, with nothing (to unmount) or with different elements; without it, one call
//   REF_CHANGES    a ref that goes away while its element stays; without it a ref is there for as long as its element
//   STRAYS         other code (a drag and drop library, an extension) reorders an element's children, or leaves nodes of its own where
//                  kyvo adds one; without it kyvo does not put its own back, and without MOVES either it adds new ones at the end
//   UNSET          an attribute or handler that goes away while its element stays, or is null, undefined or false
//   WATCHERS       more than one watch() on a store
//   ODD_KEYS       a key that is null or NaN, or could be; without it every key is known to be a string or a number
const EFFECT_DEPS = true, ANY_STYLE = true, LATE_VALUES = true, SPECIAL_ATTRS = true, LOOSE_STYLES = true, MOVES = true, INITS = true,
  SVG = true, WATCH = true, ROOTS = true, REF_CHANGES = true, ODD_KEYS = true, STRAYS = true, UNSET = true, WATCHERS = true;

// The other way round: off, and dropped, unless the build turns it on (specialize.js: `memo`). A render still walks the whole tree from
// the root, but a component runs only when it was given different props or a store or `state` value it read is no longer the one it read.
// A component may then depend only on its props, stores and `state`. See docs/design/render-ideas.md, section 7.
const MEMO = false;
// On a component's record: `u`, what it read ([store, key, value], ...). On an element's: `d`, whether there is a component below it.
// Not `_u` and `_d`: esbuild counts even dropped `_` fields when it shortens names, so an app without MEMO would not come out the same.

// Marks what h() built. No other object is ever rendered as an element: data (parsed JSON, say) that turns up where text
// was expected cannot carry this symbol, so it cannot become markup. h() checks children; run() checks what a component returns.
// The same private symbol also keys a watcher's registration on a store and the default `state` slot.
const V = Symbol();

// What renders: an element h() built, a string or a number. Anything else, as a child or as a component's result, becomes ''.
const child = c => (typeof c == 'object' ? c && c[V] : c != null && c !== !!c) ? c : '';

// The children of an element that has none: one array, so that the props of two such elements can be equal.
const NONE = [];

export function h(type, props, ...children) {
  props = props || {};
  if (typeof __DEV__ === 'undefined' || __DEV__) for (const c of children.flat(Infinity)) checkChild(type, c);
  // Anything that renders nothing becomes '' (an empty text node) rather than being dropped, so that `{cond && <X/>}` keeps
  // its position and the unkeyed siblings after it still match their previous nodes.
  const el = { [V]: 1, type, props: { ...props, children: MEMO && !children.length ? NONE : children.flat(Infinity).map(child) }, key: props.key };
  // Dev: an element, its props and its style do not change once made. The build plugin counts on it, and cannot see every such write.
  if (typeof __DEV__ === 'undefined' || __DEV__) { freeze(el.props.style); if (MEMO) Object.freeze(NONE); Object.freeze(el.props); Object.freeze(el); }
  if (typeof __DEV__ === 'undefined' || __DEV__) if (!ODD_KEYS && (el.key === null || el.key !== el.key)) leftOut('ODD_KEYS', `an element has the key ${el.key}`);
  return el;
}

// Dev: what the build leaves out, the app must not need. These say so where the difference would only have shown in
// production, where none of this is.
const leftOut = (name, what) => { throw new Error(`kyvo: ${what}, but this build leaves out ${name}, which that needs. No test recorded it; record again, or remove it from the list of parts left out.`); };

// ---------------------------------------------------------------- scheduling
// MEMO: `quick` during a render that may skip components; `broken` after one that was cut short, so that the next one skips nothing.
let quick;
let checking;   // dev, MEMO: verify() is running a component; 2 when an effect of it would have run
let root, rendering, cur, scheduled, wrote, chain = 0, mountQueue = [], refQueue = [];

// An error from a component or a cleanup is thrown after the render has finished (drain throws the first), not from the middle
// of it: a render cut short would leave kyvo's records out of step with the page.
const later = e => mountQueue.push(() => { throw e; });

function schedule() {
  if (!scheduled) { scheduled = 1; requestAnimationFrame(flush); }
}

function flush() {
  scheduled = 0;
  if (typeof __DEV__ === 'undefined' || __DEV__) {
    const w = wrote;
    wrote = 0;
    if (w && ++chain >= 25) {
      chain = 0;
      throw new Error(`render loop: "${String(w.k)}" was written during render 25 times in a row`);
    }
    if (!w) chain = 0;
  }
  if (MEMO && (typeof __DEV__ === 'undefined' || __DEV__)) needed = new Map();
  if (root) { if (MEMO) quick = root[2]; render(...root); }
}

// ---------------------------------------------------------------- store
// Shallow, set-trap-only proxy. `notify(key)` is called after every changed write.
const stores = (typeof __DEV__ === 'undefined' || __DEV__) && new WeakSet();   // dev: every store, so that one is not frozen as another's initial value
export function store(obj, notify) {
  let fns;
  // The initial values too, or the first in-place change would go unnoticed. Not `obj` itself: assigning to its fields is what a store is for.
  if (typeof __DEV__ === 'undefined' || __DEV__) for (const k in obj) if (!stores.has(held(obj, k))) freeze(held(obj, k));
  const px = new Proxy(obj, {
    ...(MEMO ? READS : {}),
    set(t, k, v) {
      if (WATCH && k === V) {
        if (typeof __DEV__ === 'undefined' || __DEV__) if (!WATCHERS && fns) leftOut('WATCHERS', 'a store is watched twice');
        if (WATCHERS) (fns || (fns = [])).push(v); else fns = v;
        return true;
      }
      if (typeof __DEV__ === 'undefined' || __DEV__) {
        const own = Object.getOwnPropertyDescriptor(t, k);
        if (own?.get && !own.set) throw new Error(`"${String(k)}" of a store or state is computed by a getter, so it cannot be assigned; assign what it is computed from`);
      }
      const prev = t[k];
      if (Object.is(prev, v)) return true;
      if (typeof __DEV__ === 'undefined' || __DEV__) freeze(v);
      t[k] = v;
      if (notify) notify(k);
      else {
        if ((typeof __DEV__ === 'undefined' || __DEV__) && rendering) wrote = { k };
        schedule();
      }
      if (WATCH && fns) if (WATCHERS) for (const f of fns) f(k, v, prev); else fns(k, v, prev);
      return true;
    }
  });
  if (typeof __DEV__ === 'undefined' || __DEV__) stores.add(px);
  return px;
}

// MEMO: notes that the component being rendered read `v`, so that it can be asked later whether it still would. A value it then
// overwrote itself stays in the list: the component decided something on a value that is gone, so it has to run again.
// A getter reads through the store too, so what it used is noted instead of its result, which may be a new array every time.
function Props() {}
const READS = {
  get: (t, k, r) => {
    const n = cur && cur.u.length, v = Reflect.get(t, k, r);
    if (cur && cur.u.length == n) cur.u.push([t, k, v]);
    return v;
  },
  has: (t, k) => (READS.get(t, k, t), k in t)
};
if (typeof __DEV__ === 'undefined' || __DEV__) READS.ownKeys = t => {
  if (cur) throw new Error('the keys of a store or state are listed during a render (Object.keys, a spread, for...in), which does not see a key added later; read the values by name, or keep them in one object under a key');
  return Reflect.ownKeys(t);
}, READS.getOwnPropertyDescriptor = (t, k) => {
  if (cur) throw new Error(`"${String(k)}" of a store or state is looked for during a render with hasOwn, which does not see it added later; use \`in\`, or read it`);
  return Reflect.getOwnPropertyDescriptor(t, k);
};
// Whether a component has to run: `a` is what it last ran with, `b` its new props. The live props object of another component is always
// the same one, whatever is in it. A getter that throws counts as a change, so that it throws in the component that reads it.
const changed = ({ u, _props: a }, b) => {
  try {
    for (const k in a) if (!(k in b)) return 1;
    for (const k in b) if (a[k] !== b[k] || b[k] instanceof Props) return 1;
    return u.some(([t, k, v]) => t[k] !== v);
  } catch { return 1; }
};

export const watch = (px, fn) => {
  if (typeof __DEV__ === 'undefined' || __DEV__) if (!WATCH) leftOut('WATCH', 'watch is called');
  if ((typeof __DEV__ === 'undefined' || __DEV__) && rendering) throw new Error('watch: called during a render, which adds another listener every time; call it outside components');
  px[V] = fn;
};

// Dev: the value a field holds. A getter holds none, and is not run to find out: what it needs may not be there yet.
const held = (o, k) => Object.getOwnPropertyDescriptor(o, k)?.value;
function freeze(v) {
  if (v && typeof v == 'object' && !Object.isFrozen(v) && (Array.isArray(v) || Object.getPrototypeOf(v) == Object.prototype)) {
    Object.freeze(v);
    for (const k in v) freeze(held(v, k));
  }
}

// ---------------------------------------------------------------- hooks
// Queues one run of an effect after the commit (see `effect`). Kept out of `effect` so that calls that return early do not
// pay for creating its closure.
const queue = (s, fn, deps) => mountQueue.push(() => {
  s.d = deps;
  const u = s.u;
  s.u = 0;
  // A cleanup that throws still lets the new run happen; its error is rethrown once that has finished.
  try { if (u) u(); }
  finally {
    const r = fn();
    s.u = typeof r == 'function' && r;
  }
});
// The same without EFFECT_DEPS: it runs once, so there is nothing to clean up before it.
const once = (s, fn) => mountQueue.push(() => { const r = fn(); s.u = typeof r == 'function' && r; });
// Dev: runs a check without what it reads counting as read by the component.
const aside = f => { const i = cur; cur = 0; try { return f(i); } finally { cur = i; } };
// Dev: the hooks need a component to belong to.
const needInstance = name => { if (!cur) throw new Error(name + ': called outside a component render'); };
// Hooks. `cur` is the component being rendered (run() sets it), so `state`, `effect` and `ref` are plain functions: imported,
// destructured, or called from a helper. Outside a render they have no instance (dev builds throw). `_`-fields on the
// instance record are internal.
export function state(init, key = V) {
  if (typeof __DEV__ === 'undefined' || __DEV__) needInstance('state');
  if (typeof __DEV__ === 'undefined' || __DEV__) if (!INITS && typeof init == 'function') leftOut('INITS', 'state is given a function');
  const i = cur;
  if (typeof __DEV__ === 'undefined' || __DEV__) {
    const u = i._u || (i._u = new Set());
    if (u.has(key)) throw new Error('state: slot already used this render (a second unkeyed state(), or the same key twice); pass a key');
    u.add(key);
  }
  const s = i._s ||= {};
  if ((typeof __DEV__ === 'undefined' || __DEV__) && !s[key] && typeof init == 'function') {
    // An initializer runs once, so watch() is fine inside it: it does not count as being called during a render.
    const make = init, was = rendering;
    init = () => { rendering = 0; try { return make(); } finally { rendering = was; } };
  }
  return s[key] ||= store(INITS && typeof init == 'function' ? init() : init, () => cur == i || schedule());
}
// Runs `fn` after the commit of the render that first called it, and again after a render where a value in `deps`
// changed (Object.is; a different length counts as changed). Without `deps` it runs once. A function `fn` returns runs
// before the next run and on unmount. An effect is identified by its position among the component's calls, so call
// them unconditionally and in the same order every render, like `listen` and `debounced` (which are built on this).
export function effect(fn, deps) {
  if (typeof __DEV__ === 'undefined' || __DEV__) needInstance('effect');
  if (typeof __DEV__ === 'undefined' || __DEV__) if (!EFFECT_DEPS && deps) leftOut('EFFECT_DEPS', 'an effect has deps');
  const p = cur._i++;
  if (typeof __DEV__ === 'undefined' || __DEV__) {
    cur._l = cur._w; cur._w = 0;   // `listen`'s handler, if `listen` made this effect: the stale-prop check reads it
    if (cur._ok && p >= cur._n0) throw new Error('effect: registered after the first render (a conditional effect or listen); register unconditionally');
    // A same-count swap: the effect at this position has different code than the one the first render put there.
    const f = String(fn), was = (cur._f ||= [])[p];
    if (was === undefined) cur._f[p] = f;
    else if (was !== f) throw new Error('effect: the effect at this position is not the one the first render registered (a conditional effect, or two swapped); call them unconditionally and in the same order');
  }
  // Once the first render has succeeded, an effect without deps has nothing left to compare. (The closures live outside
  // this function: one created in here is paid for on every call, even one that returns early.)
  if (cur._ok && (!EFFECT_DEPS || !deps)) { if (typeof __DEV__ === 'undefined' || __DEV__) aside(i => stale(i, p)); return; }
  if (!EFFECT_DEPS) { once((cur._e ||= [])[p] = {}, fn); return; }
  const s = (cur._e ||= [])[p] ||= { d: 0 }, o = s.d;
  deps ||= [];
  if (o.length != deps.length || deps.some((d, i) => !Object.is(d, o[i]))) {
    if (MEMO && (typeof __DEV__ === 'undefined' || __DEV__) && checking) { if (!alike(deps, o)) checking = 2; return; }
    queue(s, fn, deps);
    if (typeof __DEV__ === 'undefined' || __DEV__) s.w = aside(i => captured(i, i._l || fn, !!i._l));
  }
  else if (typeof __DEV__ === 'undefined' || __DEV__) aside(i => stale(i, p));
}
// Non-reactive per-instance storage: the object `init` makes (or is) the first time, the same one on every render after. It must
// be an object: a falsy value would not be remembered, so dev builds throw. Two unkeyed calls in one render would share one
// object, which dev builds also catch (a helper passes its own key, so it never trips this).
export function ref(init, key = V) {
  if (typeof __DEV__ === 'undefined' || __DEV__) if (!INITS && typeof init != 'function') leftOut('INITS', 'ref is given something other than a function');
  if (typeof __DEV__ === 'undefined' || __DEV__) {
    needInstance('ref');
    if (key === V) {
      if (cur._v) throw new Error('ref: a second unkeyed ref() in one render would share the first one\'s object; pass a key');
      cur._v = 1;
    }
  }
  const v = (cur._m ||= {})[key] ||= !INITS || typeof init == 'function' ? init() : init;
  if ((typeof __DEV__ === 'undefined' || __DEV__) && (!v || typeof v != 'object' && typeof v != 'function')) {
    delete cur._m[key];
    throw new Error('ref: init must be, or make, an object (a primitive or null would not be remembered between renders)');
  }
  return v;
}
// Internal (marked @internal in core.d.ts): helpers' dev checks read the component being rendered (`listen` sets `_current._w`).
export { cur as _current };

// ---------------------------------------------------------------- renderer
// setStyle and the style diff in setAttr are adapted from Preact (MIT, Copyright (c) 2015-present Jason Miller):
// see THIRD-PARTY-NOTICES.md.
const setStyle = (st, k, v) => (typeof __DEV__ === 'undefined' || __DEV__) ? setStyleDev(st, k, v) : (ANY_STYLE && k[0] == '-' ? st.setProperty(k, v == null ? '' : v) : (st[k] = LOOSE_STYLES && v == null ? '' : v));
// Dev only: the browser drops a value it cannot parse (`top: 40` without a unit, a bad colour) and does not know a misspelled name
// (a write would just add a property to the object, so the name is checked first).
function setStyleDev(st, k, v) {
  const check = k[0] != '-' && v != null && v !== '';
  if (check && !(k in st)) throw new Error(`style: the browser does not know the property ${k}`);
  k[0] == '-' ? st.setProperty(k, v == null ? '' : v) : (st[k] = v == null ? '' : v);
  if (check && st[k] === '') throw new Error(`style: the browser ignored ${k}: ${JSON.stringify(v)}${typeof v == 'number' ? ' (numbers need units: write ' + JSON.stringify(v + 'px') + ')' : ''}`);
}
// Dev only. As setAttr reads a style, so inherited names count.
const customProperty = style => { for (const k in style) if (k[0] == '-') return true; };
function setAttr(dom, name, value, old, svg) {
  if (typeof __DEV__ === 'undefined' || __DEV__) {
    if (!ANY_STYLE && name == 'style' && value && (typeof value == 'string' || customProperty(value))) leftOut('ANY_STYLE', 'a style is a string or has a custom property');
    if (!SPECIAL_ATTRS && (/^(list|form|innerHTML|outerHTML)$/.test(name) || !svg && typeof value == 'string' && /^(width|height|spellcheck|draggable|translate)$/.test(name))) leftOut('SPECIAL_ATTRS', `an element has the attribute ${name}`);
  }
  if (name == 'style') {
    if (ANY_STYLE) {
      // A string, a missing style, or a switch between string and object starts from scratch (one cssText write, so no intermediate
      // style recalculation). Between two objects only the keys that changed are written, and removed keys are cleared.
      const str = typeof value == 'string', fresh = str || !value || !old || typeof old == 'string';
      if (fresh) dom.style.cssText = str ? value : '';
      else for (const k in old) if (!(k in value)) setStyle(dom.style, k, '');
      if (!str && value) for (const k in value) if (fresh || value[k] !== old[k]) setStyle(dom.style, k, value[k]);
    } else {
      // Both are objects, or missing (without LOOSE_STYLES the new one is there, with the keys the old one had).
      if (LOOSE_STYLES) {
        if (!value || !old) dom.style.cssText = '';   // also what others have set, as above
        value ||= {};
        for (const k in old) if (!(k in value)) setStyle(dom.style, k, '');
      }
      for (const k in value) if (!old || value[k] !== old[k]) setStyle(dom.style, k, value[k]);
    }
  } else if (name[0] == 'o' && name[1] == 'n') {
    const e = name.slice(2).toLowerCase();
    // One stable listener per event name; the current handler lives in a table, so a new inline function on every render is a
    // property write, not a removeEventListener + addEventListener.
    const l = dom._l ||= {};
    if (!(e in l)) dom.addEventListener(e, ev => (!UNSET || l[e]) && l[e](ev));
    l[e] = value;
  } else if (name != 'children' && name != 'key' && name != 'ref' && (!SPECIAL_ATTRS || name != 'innerHTML' && name != 'outerHTML')) {
    // innerHTML and outerHTML are skipped so that data spread into props cannot create markup. Set trusted HTML through a ref.
    // Property when the element has one (value, checked, disabled, href, ...), else attribute.
    // Attributes: list and form, whose properties are read-only, and these five when given a string, which their numeric or true/false
    // properties would misread ('100%' as 0, 'false' as true).
    const prop = !(SVG && svg) && name in dom && (!SPECIAL_ATTRS || name != 'list' && name != 'form' && !(typeof value == 'string' && /^(width|height|spellcheck|draggable|translate)$/.test(name)));
    // A true/false property is given false: taking its attribute away can mean true (spellcheck, or draggable on an <img>).
    const gone = UNSET && (value == null || value === false && !(prop && typeof dom[name] == 'boolean'));
    if (prop) dom[name] = gone ? '' : value;
    else if (!gone) dom.setAttribute(name, value === true ? '' : value);
    if (gone) dom.removeAttribute(name);
  }
}

// `value` and `checked` are applied after the children exist (a select needs its options) and after type/min/max (a range clamps).
const late = k => +(k == 'value' || k == 'checked');
// The browser refuses some values (`size={0}`). Like an error from a component, that is thrown once the render has finished.
const trySetAttr = (dom, k, v, old, svg) => { try { setAttr(dom, k, v, old, svg); } catch (e) { later(e); } };
function diffAttrs(dom, next, prev, svg, pass = 0) {
  if (UNSET) for (const k in prev) if (!(k in next) && (!LATE_VALUES || late(k) == pass)) trySetAttr(dom, k, null, prev[k], svg);
  for (const k in next) if (next[k] !== prev[k] && (!LATE_VALUES || late(k) == pass)) trySetAttr(dom, k, next[k], prev[k], svg);
}

// Dev only: does an element need UNSET? Only what differs from the last render is ever written.
const NOT_ATTR = ['children', 'key', 'ref'];
function unset(is, was) {
  for (const k in was) if (!(k in is) && !NOT_ATTR.includes(k)) return `loses ${k}`;
  for (const k in is) if (is[k] !== was[k] && k != 'style' && !NOT_ATTR.includes(k) && (is[k] == null || is[k] === false || !is[k] && /^on/.test(k))) return `has a ${k} that is ${is[k] || String(is[k])}`;
}

// Dev only: could it matter that LATE_VALUES applies `value` and `checked` last? Not for the value of an <input> of an ordinary text type
// that keeps its type and has only attributes known to have nothing to do with the value. Anything else counts as yes.
const PLAIN_TYPE = /^(text|search|password|email|tel|url|submit|reset|button|hidden)$/i;
const PLAIN_ATTR = /^(on.*|data-.*|aria-.*|class|classname|id|name|style|title|placeholder|disabled|readonly|required|autocomplete|autocorrect|autocapitalize|autofocus|maxlength|minlength|pattern|size|spellcheck|inputmode|enterkeyhint|tabindex|role|hidden|lang|dir|children|key|ref)$/i;
function orderMatters(dom, vnode, old) {
  const all = { ...old.props, ...vnode.props }, { type } = vnode.props;
  if (!('value' in all || 'checked' in all)) return false;
  return 'checked' in all || dom.nodeName != 'INPUT' || !PLAIN_TYPE.test(type ?? 'text') || /[\r\n]/.test(all.value)
    || !!old.type && old.props.type !== type || !Object.keys(all).every(k => k == 'type' || k == 'value' || PLAIN_ATTR.test(k));
}

const rootDom = i => i._c ? rootDom(i._c) : i._dom;
// Children match by key; an unkeyed child's key is its position.
const keyOf = (v, j) => v?.key ?? '#' + j;

// Runs a component function; props are one live object per instance. A null/false
// result (or an object h() did not build) becomes an empty text node. Returns undefined if the component threw.
function run(i) {
  const p = i._props, next = i._vnode.props;
  if (MEMO) {
    if (quick && i.u && !changed(i, next)) { if (typeof __DEV__ === 'undefined' || __DEV__) verify(i); return i._c._vnode; }
    if ((typeof __DEV__ === 'undefined' || __DEV__) && quick && i.u) needless(i, next);
    i.u = [];
  }
  for (const k in p) if (!(k in next)) delete p[k];
  Object.assign(p, next);
  if (typeof __DEV__ === 'undefined' || __DEV__) i._u = i._v = 0;
  i._i = 0;
  const queued = mountQueue.length;
  let out;
  const prev = cur;
  cur = i;
  try {
    out = i._vnode.type(p);
    if (typeof __DEV__ === 'undefined' || __DEV__) checkResult(i._vnode.type, out);
    // Effects are matched by position, so a render that calls fewer than the first did would hand the later ones the wrong records.
    if ((typeof __DEV__ === 'undefined' || __DEV__) && i._ok && i._i < i._n0) throw new Error('effect: this render called fewer effects than the first (a conditional effect, or an early return before one); call them unconditionally and in the same order');
  }
  catch (e) {
    if (MEMO) i.u = 0;   // it has not seen all it depends on: run it again next time
    mountQueue.length = queued;   // the effects it queued before throwing do not run; its records still say they have not
    later(e);
    return;
  }
  finally { cur = prev; }
  if (!i._ok) { i._ok = 1; if (typeof __DEV__ === 'undefined' || __DEV__) i._n0 = i._i; }
  return child(out);
}

function unmount(i) {
  if (i._e) for (const s of i._e) try { if (s?.u) s.u(); } catch (e) { later(e); }   // a skipped position leaves a hole
  if (i._kids) {
    try { i._vnode.props.ref?.(null); } catch (e) { later(e); }
    for (const k of i._kids) unmount(k);
  }
  if (i._c) unmount(i._c);
}

// Dev only: the parent, while children whose key is gone are taken out, all before the new ones come. Without MOVES each new child replaces an
// old one instead, where that is after its cleanups have run.
let swapping;
function remove(i) {
  if (typeof __DEV__ === 'undefined' || __DEV__) if (swapping) { swapping.up = rootDom(i).parentNode; swapping.was = [...swapping.dom.childNodes]; }
  unmount(i);
  if (typeof __DEV__ === 'undefined' || __DEV__) if (!MOVES && swapping && (swapping.up !== swapping.dom || swapping.was.length != swapping.dom.childNodes.length || swapping.was.some((n, m) => n !== swapping.dom.childNodes[m])))
    leftOut('MOVES', 'a child with a key is replaced that is no longer there, or its cleanup or ref takes it out or changes what is next to it');
  rootDom(i).remove(); // a no-op if a contenteditable edit already took the node out
}

// The one path for creating and updating. Returns the instance for `vnode`: `i` brought up to date, or, when `i` cannot
// become it, a new one that is first an empty shell and then updated like any other. A replaced node swaps the new one
// into its place; a brand new one is left for the caller to insert.
// `svg`: inside an <svg> subtree. It is passed down from the root on every render (components never re-render on their
// own), so no node needs to remember it.
function diff(i, vnode, svg) {
  const text = typeof vnode != 'object';
  let old = i && i._vnode, dead;
  // The key is compared here too: a component's result and the root have no parent list to match keys for them.
  if (!i || !(text ? typeof old != 'object' : old.type === vnode.type && (ODD_KEYS ? Object.is(old.key ?? null, vnode.key ?? null) : old.key === vnode.key))) {
    if (i) { unmount(i); dead = rootDom(i); }
    old = { props: {} };
    if (text) i = { _dom: document.createTextNode(vnode) }, old = vnode;
    else if (typeof vnode.type == 'function') i = { _props: MEMO ? new Props() : {} };
    else i = { _dom: SVG && (svg || vnode.type == 'svg') ? document.createElementNS('http://www.w3.org/2000/svg', vnode.type) : document.createElement(vnode.type), _kids: [] };
  }
  i._vnode = vnode;
  if (text) {
    // Compare with the previous VNODE, not the live DOM, so text a user has edited (contenteditable) is left alone
    // until the virtual text changes.
    if (old !== vnode) i._dom.nodeValue = vnode;
  } else if (typeof vnode.type == 'function') {
    const out = run(i);
    // a component that threw keeps what it was showing; a new one shows nothing
    if (out !== undefined || !i._c) i._c = diff(i._c, out ?? '', svg);
  } else if (MEMO && quick && old === vnode) {
    // Nothing here has changed, but a component below may have something to do.
    if (i.d) for (const k of i._kids) diff(k, k._vnode, SVG && (svg || vnode.type == 'svg'));
  } else {
    const s = SVG && (svg || vnode.type == 'svg'), o = old.props.ref, n = vnode.props.ref;
    if (typeof __DEV__ === 'undefined' || __DEV__) {
      if (!SVG && vnode.type == 'svg') leftOut('SVG', 'there is an <svg>', vnode);
      if (!REF_CHANGES && o && !n) leftOut('REF_CHANGES', `the ref of a <${vnode.type}> is taken away`, vnode);
      if (!LOOSE_STYLES) {
        const was = old.props.style, is = vnode.props.style;
        if (typeof was != 'string' && typeof is != 'string' && (is && Object.values(is).some(v => v == null) || was && Object.keys(was).some(k => !(is && k in is)) || is && !was && old.type)) leftOut('LOOSE_STYLES', `a <${vnode.type}> gets a style it did not have, or loses its style or part of it`, vnode);
      }
    }
    // A ref runs for the element's creation and removal, not because the function changed (an inline one always does).
    if (!REF_CHANGES) { if (n && !o) refQueue.push(() => n(i._dom)); }
    else if (!o !== !n) { if (o) o(null); else refQueue.push(() => n(i._dom)); }
    if (typeof __DEV__ === 'undefined' || __DEV__) if (!LATE_VALUES && orderMatters(i._dom, vnode, old)) leftOut('LATE_VALUES', `a <${vnode.type}> has a value or checked that may depend on its children or other attributes`, vnode);
    if (typeof __DEV__ === 'undefined' || __DEV__) {
      const why = !UNSET && unset(vnode.props, old.props);
      if (why) leftOut('UNSET', `a <${vnode.type}> ${why}`, vnode);
    }
    diffAttrs(i._dom, vnode.props, old.props, s);
    diffChildren(i, vnode.props.children, s && vnode.type != 'foreignObject');   // what is in a <foreignObject> is HTML
    if (LATE_VALUES) diffAttrs(i._dom, vnode.props, old.props, s, 1);
    if (MEMO) i.d = i._kids.some(k => k._c || k.d);
  }
  if (dead) dead.replaceWith(rootDom(i));
  return i;
}

// Dev only: runs a component that MEMO skips anyway, and throws (once per component) if it would now show something else or run an effect again: it depends on
// something that is not a prop or a store or `state` value it read, or on a value that is only written (`s.n++` to force a render).
// Functions are compared by their source. `strict`: what cannot be looked into (a Date, a Map, an element) is not alike.
const reported = new WeakSet();
const alike = (a, b, strict) => {
  if (Object.is(a, b)) return true;
  if (typeof a == 'function' && typeof b == 'function') return String(a) == String(b);
  if (!a || !b || typeof a != 'object' || typeof b != 'object' || Array.isArray(a) != Array.isArray(b)) return false;
  if (strict && !Array.isArray(a) && ![Object.prototype, null].includes(Object.getPrototypeOf(a))) return false;
  const ka = Object.keys(a);
  return ka.length == Object.keys(b).length && ka.every(k => k in b && alike(a[k], b[k], strict));
};
// Dev only, MEMO: warns (once per component) when MANY of a component run again in one render only because they are given functions, objects or
// arrays that are new but hold the same. Fewer are not worth a change to the app, and with new children the component would run anyway.
const MANY = 50, told = new WeakSet();
let needed = new Map();   // component -> how many ran for nothing in this render
function needless({ u, _props: a, _vnode: { type } }, b) {
  if (told.has(type)) return;
  try {
    const names = Object.keys(b).filter(k => a[k] !== b[k]);
    if (!names.length || names.includes('children') || Object.keys(a).some(k => !(k in b)) || Object.values(b).some(v => v instanceof Props)) return;
    if (u.some(([t, k, v]) => t[k] !== v) || !names.every(k => alike(a[k], b[k], 1))) return;
    const n = (needed.get(type) || 0) + 1, fns = names.filter(k => typeof b[k] == 'function'), name = type.name || 'the component';
    needed.set(type, n);
    if (n < MANY) return;
    told.add(type);
    console.warn(`${name}: ${n} or more of these ran again in one render though nothing in what they are given seems to have changed, because ${names.map(k => `"${k}" is a new ${typeof b[k] == 'function' ? 'function' : Array.isArray(b[k]) ? 'array' : 'object'}`).join(' and ')} on every render.`
      + (fns.length ? ` Create the handler inside ${name}, or pass a shared function and an id.` : '')
      + (fns.length < names.length ? ' Make the object or array once, or pass the values in it.' : ''));
  } catch { /* a getter that throws, or an object that contains itself: nothing to say */ }
}
function verify(i) {
  const { type } = i._vnode, { u } = i, queued = mountQueue.length;
  if (reported.has(type)) return;
  quick = 0;
  checking = 1;
  const out = run(i), missed = checking == 2;
  quick = 1;
  checking = 0;
  mountQueue.length = queued;
  i.u = u;
  const same = alike(out, i._c._vnode);
  if (same && !missed) return;
  reported.add(type);
  later(new Error(`${type.name || 'A component'}: it was not rendered again, because its props and what it read from stores and state are the same, but it would now ${same ? 'run an effect again' : 'show something else'}. It depends on something else: a variable, the page, the time, or a value it does not read during render. Read that value from a store or state while rendering, or take it as a prop.`));
}

// Dev only: what may be a child. Anything else would be dropped without a word (an object) or drawn as its source text (a function).
function checkChild(type, c) {
  if (c && typeof c == 'object' && !c[V]) throw new Error(`h(): ${c.constructor?.name || 'an object'} was passed as a child of ${typeof type == 'string' ? '<' + type + '>' : type.name || 'a component'}; objects are not rendered. Pass a string, a number or an element.`);
  if (typeof c == 'function' && typeof type == 'string') throw new Error(`h(): a function was passed as a child of <${type}>; call it, or pass it as a prop.`);
}

// Dev only: what a component may return. Anything else would render nothing, or its own source text.
function checkResult(type, out) {
  if (out == null || out === false || typeof out == 'string' || typeof out == 'number' || (typeof out == 'object' && out[V])) return;
  throw new Error(`${type.name || 'A component'} returned ${Array.isArray(out) ? 'an array' : out === true ? 'true' : typeof out == 'object' ? 'an object that h() did not build' : 'a ' + typeof out}; return one element, a string, a number or null. kyvo has no fragments or array returns.`);
}

// Dev only: stale destructured props in effects. A component written `({ roomId, onMessage }) => ...` copies each
// prop into a local name, and an effect that does not re-run keeps the copy from the render that ran it. When an effect
// is queued, `captured` records which destructured names its source mentions and the prop values they held; on each later
// render in which it does not re-run, `stale` warns (once per prop) if one of those props has changed. It sees only names
// written in the effect's own source, and only effects written in the component's own source (not the ones inside
// `listen` or `debounced`, whose own names mean nothing to the component). For `listen` it checks the handler instead,
// which `listen` hands over in `_current._w`. It stays off for a component whose props are
// renamed to one- or two-letter names (`{ roomId: e }`), which is what a minifier makes of them: there the short name
// would match unrelated variables.
//
// The same check covers a destructured `state`: `const { count } = s` (or `= state({...})`) copies the value out of the live
// object, so an effect that does not re-run keeps the copy. It only fires when it can prove the name is that copy: the
// destructure is a `const` in the component's own source, the effect's source reads the name, and nothing in the component
// binds the name a second time (a parameter, a declaration, a pattern, a method). Anything it cannot read with certainty
// (an unusual key, a pattern with defaults it cannot split, a name bound elsewhere) it leaves alone: it prefers to miss a
// stale copy than to warn about one that is not.
const params = new WeakMap();
function destructured(type) {
  let names = params.get(type);
  if (names) return names;
  params.set(type, names = []);
  const src = String(type), m = src.match(/^[^(=]*\(\s*\{/);   // `function X({` or `({`: a destructured first parameter
  if (!m) return names;
  let depth = 0, part = '', parts = [];
  for (const c of src.slice(m[0].length)) {
    if (c == '}' && !depth) { parts.push(part); break; }
    if ('{[('.includes(c)) depth++;
    if ('}])'.includes(c)) depth--;
    if (c == ',' && !depth) { parts.push(part); part = ''; } else part += c;
  }
  for (const p of parts) {
    const n = p.trim().match(/^([\w$]+)\s*(?::\s*([\w$]+))?\s*(?:=|$)/);   // `a`, `a = 1`, `a: b`, `a: b = 1`; not `...rest` or nested
    if (n) names.push([n[2] || n[1], n[1]]);
  }
  if (names.some(([local, prop]) => local != prop && local.length < 3)) names.length = 0;   // minified
  return names;
}
// What an effect sees of a destructured name: the value itself, or, when the source only ever reads fields of it
// (`task.id`), those fields. Values are replaced rather than changed, so an object prop gets a new identity whenever any
// field changes; comparing only the fields the effect reads keeps `fetch(task.id)` quiet while the task's title changes.
const seen = (v, fields) => fields ? fields.map(f => v?.[f]) : [v];
function captured(i, fn, listener) {
  const src = String(fn), w = [];
  if (!String(i._vnode.type).includes(src)) return 0;   // made elsewhere (a helper's own effect, a module-level handler)
  for (const [local, prop] of destructured(i._vnode.type)) {
    const uses = [...src.matchAll(new RegExp('(?<![\\w$.])' + local.replace(/\$/g, '\\$') + '(?![\\w$])(\\??\\.([\\w$]+))?', 'g'))];
    if (!uses.length) continue;
    const fields = uses.every(u => u[2]) && [...new Set(uses.map(u => u[2]))];
    w.push({ local, prop, fields, listener, was: seen(i._props[prop], fields) });
  }
  for (const e of stateNames(i._vnode.type)) {
    const uses = reads(src, e.local);
    if (!uses) continue;
    const fields = uses.every(Boolean) && [...new Set(uses)];
    w.push({ local: e.local, prop: e.prop, fields, listener, st: e, was: seen(i._s?.[e.key]?.[e.prop], fields) });
  }
  return w.length ? w : 0;
}
function stale(i, p) {
  const s = i._e && i._e[p];
  if (s && s.w) for (const x of s.w) {
    const now = seen(x.st ? i._s?.[x.st.key]?.[x.prop] : i._props[x.prop], x.fields), j = now.findIndex((v, k) => !Object.is(v, x.was[k]));
    const id = (x.st ? 'state.' : '') + x.prop;
    if (j < 0 || (s.k ||= new Set()).has(id)) continue;   // on the slot, so a re-run's fresh `s.w` does not warn again
    s.k.add(id);
    const used = x.fields ? x.local + '.' + x.fields[j] : x.local, latest = x.fields ? x.prop + '.' + x.fields[j] : x.prop;
    if (x.st) {
      const obj = x.st.handle || 'the state object';
      console.warn(`${i._vnode.type.name || 'A component'}: ${x.listener ? 'a listen handler' : 'an effect'} uses "${used}", a copy of ${obj}.${latest} taken in an earlier render, and ${obj}.${latest} has changed since. Read ${obj}.${latest} inside the ${x.listener ? 'handler' : 'effect'}${x.listener ? '.' : ', or add it to the effect\'s deps.'}`);
      continue;
    }
    console.warn(x.listener
      ? `${i._vnode.type.name || 'A component'}: a listen handler uses "${used}" from the first render, but props.${latest} has changed since. Read props.${latest} inside the handler.`
      : `${i._vnode.type.name || 'A component'}: an effect uses "${used}" from an earlier render, but props.${latest} has changed since. Read props.${latest} inside the effect, or add it to the effect's deps.`);
  }
}

// ---- Dev only: reading source text for the destructured-state check above. ----
// Comments are blanked, string contents are blanked (keeping their quotes), and a template literal keeps only its
// `${...}` code. Lengths are preserved, so an index in the result is an index in the original.
const bare = src => src.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g, t => {
  const q = t[0];
  if (q == '/') return t.replace(/[^\n]/g, ' ');
  if (q == '`') return t.replace(/\$\{[^}]*\}|[\s\S]/g, m => m.length > 1 || m == '\n' ? m : ' ');
  return q + ' '.repeat(t.length - 2) + q;
});
const PAIR = { '}': '{', ']': '[', ')': '(' };
const closeAt = (t, i) => { for (let d = 0, k = i; k < t.length; k++) { if ('{[('.includes(t[k])) d++; else if (PAIR[t[k]] && !--d) return k; } return -1; };
const openAt = (t, i) => { for (let d = 0, k = i; k >= 0; k--) { if (PAIR[t[k]]) d++; else if ('{[('.includes(t[k]) && !--d) return k; } return -1; };
const word = n => new RegExp('(?<![\\w$.])' + n.replace(/\$/g, '\\$') + '(?![\\w$])');
const KEYWORDS = /^(?:if|for|while|switch|catch|with|return|typeof|void|await|yield|new|delete|in|of|else|do|throw|case|instanceof)$/;
// True when `t` (bare source) may bind `local` anywhere: a declaration, a parameter list, a destructuring pattern, a
// catch clause, a method. Deliberately wider than necessary: a false "yes" only costs a missed warning.
function binds(t, local) {
  const has = word(local), id = local.replace(/\$/g, '\\$');
  if (new RegExp('\\b(?:const|let|var|function\\*?|class)\\s+' + id + '(?![\\w$])').test(t)) return true;
  if (new RegExp('(?<![\\w$.])' + id + '\\s*=>').test(t) || new RegExp('\\bcatch\\s*\\(\\s*' + id + '(?![\\w$])').test(t)) return true;
  // `const a = 1, local = 2`, `let a, local`: a later declarator. `local =` also covers any assignment to the name, which a
  // destructured const never has, so a hit means the name is some other variable. (A name inside an initializer of the same
  // statement counts too: a missed warning, never a false one.)
  if (new RegExp('(?<![\\w$.])' + id + '\\s*=(?![=>])').test(t) || new RegExp('\\b(?:const|let|var)\\s[^;]*?,\\s*' + id + '(?![\\w$])').test(t)) return true;
  for (const m of t.matchAll(/=>/g)) {                                            // `(a, b) =>`
    let k = m.index - 1;
    while (k >= 0 && /\s/.test(t[k])) k--;
    if (t[k] == ')') { const o = openAt(t, k); if (o < 0 || has.test(t.slice(o, k))) return true; }
  }
  for (const m of t.matchAll(/\bfunction\b\s*\*?\s*[\w$]*\s*\(/g)) {             // `function f(a, b)`
    const o = m.index + m[0].length - 1, c = closeAt(t, o);
    if (c < 0 || has.test(t.slice(o, c))) return true;
  }
  for (const m of t.matchAll(/(?<![\w$.])([\w$]+)\s*\(/g)) {                      // a method: `name(a, b) {`
    if (KEYWORDS.test(m[1])) continue;
    const o = m.index + m[0].length - 1, c = closeAt(t, o);
    if (c < 0 || (/^\s*\{/.test(t.slice(c + 1)) && has.test(t.slice(o, c)))) return true;
  }
  for (const m of t.matchAll(/\b(?:const|let|var)\s*[{[]/g)) {                    // `const { a, b: local } = ...`
    const o = m.index + m[0].length - 1, c = closeAt(t, o);
    if (c < 0 || has.test(t.slice(o, c))) return true;
  }
  return false;
}
// The reads of `local` in an effect's source: one entry per read, the field read (`local.id`) or undefined. null when
// there are none, or when the name may be bound inside the effect (so it is not the outer copy at all).
function reads(src, local) {
  const t = bare(src), id = local.replace(/\$/g, '\\$');
  if (!word(local).test(t) || binds(t, local)) return null;
  const out = [];
  for (const m of t.matchAll(new RegExp('(?<![\\w$.])' + id + '(?![\\w$])(\\??\\.([\\w$]+))?', 'g'))) {
    const before = t.slice(0, m.index).match(/(\S)\s*$/)?.[1], after = t.slice(m.index + local.length).match(/^\s*(\S)/)?.[1];
    if ((before == '{' || before == ',') && after == ':') continue;               // an object key, not a read
    out.push(m[2]);
  }
  return out.length ? out : null;
}
// Splits `a, b: c, d = 1` (the inside of a pattern or an argument list) on its top-level commas.
function split(t, from, to) {
  const parts = [];
  let d = 0, at = from;
  for (let k = from; k < to; k++) {
    if ('{[('.includes(t[k])) d++; else if (PAIR[t[k]]) d--;
    else if (t[k] == ',' && !d) { parts.push([at, k]); at = k + 1; }
  }
  parts.push([at, to]);
  return parts;
}
// `state(init, key?)`'s slot key, read from the call that starts at `open` (its parenthesis): the default key, a string
// literal, or undefined when it is anything else (a Symbol, a variable), which the check then leaves alone.
function slotKey(src, t, open) {
  const c = closeAt(t, open);
  if (c < 0) return;
  const parts = split(t, open + 1, c);
  if (parts.length < 2) return V;
  const k = src.slice(...parts[1]).trim().match(/^(['"])([^'"\\]*)\1$/);
  return k ? k[2] : undefined;
}
const stateParsed = new WeakMap();
// The names a component copies out of its `state`, as { local, prop, key, handle }: `const { a, b: c } = s` where `s` was
// made by `const s = state(...)`, or `const { a } = state(...)`. Only `const`, only simple names; a name the component binds
// anywhere else is dropped, and so is a minified rename.
function stateNames(type) {
  let out = stateParsed.get(type);
  if (out) return out;
  stateParsed.set(type, out = []);
  const src = String(type), t = bare(src), handles = {};
  for (const m of t.matchAll(/\b(?:const|let|var)\s+([\w$]+)\s*=\s*state\s*\(/g)) {
    const key = slotKey(src, t, m.index + m[0].length - 1);
    if (key !== undefined) handles[m[1]] = key;
  }
  for (const m of t.matchAll(/\bconst\s*\{/g)) {
    const o = m.index + m[0].length - 1, c = closeAt(t, o);
    if (c < 0) continue;
    const rhs = t.slice(c + 1).match(/^\s*=\s*(?:([\w$]+)(?![\w$(.[])|state\s*\()/);
    if (!rhs) continue;
    let key, handle, end = c + 1 + rhs[0].length;
    if (rhs[1]) { if (!(rhs[1] in handles)) continue; key = handles[rhs[1]]; handle = rhs[1]; }
    else { key = slotKey(src, t, end - 1); end = closeAt(t, end - 1) + 1; }
    if (key === undefined || end <= c + 1) continue;
    const blank = t.slice(0, m.index) + ' '.repeat(end - m.index) + t.slice(end);   // the component without this statement
    for (const [a, b] of split(t, o + 1, c)) {
      const n = t.slice(a, b).trim().match(/^([\w$]+)\s*(?::\s*([\w$]+))?\s*(?:=[^]*)?$/);   // `a`, `a: b`, `a = 1`, `a: b = 1`
      if (!n) continue;
      const prop = n[1], local = n[2] || n[1];
      if (local != prop && local.length < 3) continue;                              // minified
      if (!word(local).test(blank) || binds(blank, local)) continue;
      out.push({ local, prop, key, handle });
    }
  }
  return out;
}
export { reads as _reads, stateNames as _stateNames, binds as _binds, bare as _bare };

// Dev only: two children with one key cannot both be matched to a previous node, so the second would be created fresh every render.
function checkKeys(kids) {
  const seen = new Set();
  kids.forEach((v, j) => {
    const k = keyOf(v, j);
    if (seen.has(k)) throw new Error(`duplicate key "${String(k)}" among one element's children; keys must be unique`);
    seen.add(k);
  });
}

// Dev only: would this update go differently without MOVES? With it, from the first key that is not where it was, every child that is
// going away is taken out before any is rendered. Without it, children are replaced one at a time. So it matters if a child moves,
// or if taking one out can be noticed: a later one with a ref or an effect to clean up, or any that the browser may react to.
// Only elements known to be plain count as not noticed.
const PLAIN_TAG = /^(a|abbr|address|article|aside|b|blockquote|br|button|circle|cite|code|dd|defs|div|dl|dt|ellipse|em|figcaption|figure|footer|g|h[1-6]|header|hr|i|img|kbd|label|li|line|main|mark|nav|ol|p|path|polygon|polyline|pre|q|rect|s|section|small|span|strong|sub|sup|svg|table|tbody|td|tfoot|th|thead|time|title|tr|u|ul|use|var)$/;
const isTag = i => typeof i._vnode.type == 'string';
const inside = (i, test) => test(i) || (i._kids || []).some(k => inside(k, test)) || !!i._c && inside(i._c, test);
function reordered(was, kids, dom) {
  const at = new Map(was.map((x, m) => [keyOf(x._vnode, m), m])), now = new Map(kids.map((v, n) => [keyOf(v, n), n]));
  const first = kids.findIndex((v, n) => at.get(keyOf(v, n)) !== n);
  if (first < 0) return;
  for (let m = first; m < was.length; m++) {
    const x = was[m], n = now.get(keyOf(x._vnode, m));
    if (n === m) continue;
    // Its key somewhere else, on the same kind of element, is a move. On another kind it goes away too, only not up front.
    if (n !== undefined && kids[n].type === x._vnode.type) return `the element with key "${String(x._vnode.key)}" moves`;
    if ((m > first || n !== undefined) && [x, was[first]].some(z => inside(z, y => y._e || isTag(y) && y._vnode.props.ref))) return 'several children are replaced at once, and one has a ref or an effect';
    if (inside(x, y => isTag(y) && !PLAIN_TAG.test(y._vnode.type))) return `a child with a key is replaced, and has an element in it other than the plainest`;
    if (rootDom(x).contains(document.activeElement)) return 'a child with a key is replaced while it has the focus';
    if (dom.childNodes.length != was.length || was.some((y, i) => rootDom(y) !== dom.childNodes[i])) return 'a child with a key is replaced where other code has added, removed or moved nodes';
  }
}

function diffChildren(i, kids, svg) {
  if (typeof __DEV__ === 'undefined' || __DEV__) checkKeys(kids);
  const dom = i._dom, was = i._kids, next = [];
  if (typeof __DEV__ === 'undefined' || __DEV__) if (!MOVES && was.length) {
    const why = reordered(was, kids, dom);
    if (why) leftOut('MOVES', why, kids.find(v => v.key != null));
  }
  // No children yet (a new element, usually): create and append, with nothing to match or move. Worth its bytes: without
  // it, creating and replacing lists was 15 to 50% slower.
  if (!was.length) return void (i._kids = kids.map((v, j) => {
    const r = diff(0, v, svg);
    if (MOVES) r._k = keyOf(v, j);
    dom.appendChild(rootDom(r));
    return r;
  }));
  let prev, old;
  kids.forEach((v, j) => {
    const k = MOVES && keyOf(v, j);
    // The usual case: the old child for this key is at this position. At the first one that is not, map the rest by key;
    // every earlier position matched, so the unmatched old children are exactly those from here on.
    let o = was[j];
    if (MOVES && (old || !o || o._k !== k)) {
      if (!old) {
        old = new Map(was.slice(j).map(x => [x._k, x]));
        // Take out what is going away now: left in place, it would sit in front of every row after it and force each to move.
        const keep = new Set(kids.map(keyOf));
        // The instance's own list drops them too, so a child that throws below leaves it describing what is on the page.
        if (typeof __DEV__ === 'undefined' || __DEV__) swapping = { dom };
        i._kids = was.filter(x => keep.has(x._k) || (remove(x), old.delete(x._k), false));
        if (typeof __DEV__ === 'undefined' || __DEV__) swapping = 0;
      }
      o = old.get(k);
      old.delete(k);
    }
    const r = diff(o, v, svg), d = rootDom(r);
    if (MOVES) r._k = k;
    // `at` is read after the child is diffed, so a node that swapped itself into place is not moved again. A new node is
    // inserted; one that a user's edit (contenteditable) took out stays out. While no key has moved, one already here is moved only
    // if it comes before the previous one (other code reordered them), not because of what is between: pressing Enter in a
    // contenteditable adds nodes that are not kyvo's, and a move would scramble the text.
    // moveBefore keeps focus, selection and CSS animations that a remove + insert would reset.
    // Dev only, and here because a cleanup, a ref or a render that just ran can change the page too: would STRAYS do something else?
    if (typeof __DEV__ === 'undefined' || __DEV__) if (!STRAYS) {
      const last = next.length && rootDom(next[next.length - 1]), at = last ? last.nextSibling : dom.firstChild;
      if (o ? d.parentNode !== dom ? r !== o : last && last.compareDocumentPosition(d) == 2 : at && at !== d && !was.some(x => rootDom(x) === at))
        leftOut('STRAYS', 'the children of an element are not where kyvo left them (other code added, removed or moved nodes, or keys moved)');
    }
    if (MOVES || STRAYS) {
      const at = prev ? prev.nextSibling : dom.firstChild;
      if (d !== at && (!at || at.parentNode === dom) && (d.parentNode !== dom ? r !== o : MOVES && old || STRAYS && prev?.compareDocumentPosition(d) == 2)) d.parentNode === dom && dom.moveBefore ? dom.moveBefore(d, at) : dom.insertBefore(d, at);
      prev = d;
    }
    else if (!o) dom.appendChild(d);
    next.push(r);
  });
  for (const o of MOVES && old ? old.values() : was.slice(kids.length)) remove(o);
  i._kids = next;
}

function drain() {
  const q = refQueue.concat(mountQueue); // after commit: every ref first, then every effect
  let err, bad;
  mountQueue = [];
  refQueue = [];
  for (const f of q) try { f(); } catch (e) { if (!bad) { bad = 1; err = e; } }
  if (bad) throw err;
}

export function render(vnode, el) {
  if (typeof __DEV__ === 'undefined' || __DEV__) if (!ROOTS && (!vnode || root && root[1] != el)) leftOut('ROOTS', 'render is called with nothing, or with a second element');
  if (typeof __DEV__ === 'undefined' || __DEV__) rendering = 1;
  if (MEMO && root) root[2] = 0;   // until a render of it has finished, nothing may be skipped
  try {
    const t = el._t;
    el._t = diff(t, ROOTS ? vnode || '' : vnode);
    if (ROOTS ? el._t !== t && !rootDom(el._t).parentNode : !t) el.appendChild(rootDom(el._t));
  }
  catch (e) { mountQueue = []; refQueue = []; throw e; }
  finally { if (MEMO) quick = 0; if (typeof __DEV__ === 'undefined' || __DEV__) rendering = 0; }
  root = !ROOTS || vnode ? MEMO ? [vnode, el, 1] : [vnode, el] : root && root[1] == el ? 0 : root;
  drain();
}
